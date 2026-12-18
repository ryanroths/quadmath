// Trick debug's run log (sim-trick-log.js): a run flown on the real
// Betaflight core, saved in one tap, read back and flown again through a new
// detector, gets the same calls and the same score; with Trick debug off the
// tricks object does as it did and nothing is kept. Node only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTricks } from '../sim-tricks.js';
import { createBfCore, emptyState, WS } from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';
import { createTrickLog, packF32, unpackF32, replayLog, COLS, LOG_KIND } from '../sim-trick-log.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEY = 'f.rig.deadbeef.65.acro.p9';

// A page with the few parts the log's button takes.
function fakeDoc() {
  const made = [];
  const el = () => { const e = { className: '', textContent: '', blur() {} }; made.push(e); return e; };
  return { made, createElement: el, head: { appendChild() {} }, body: { appendChild() {} }, getElementById: () => null };
}
const button = (doc) => doc.made.find((e) => e.id === 'trickLogSave');

// Fly a 60 s run on the Air65 in open air: a trick every 2.4 s, with the
// page's calls between samples (a crash, a disarm's note), on tricks.
const wasm = await WebAssembly.compile(readFileSync(new URL('../vendor/sim-core/sim-core.wasm', import.meta.url)));
async function fly(tricks, o = {}) {
  const core = await createBfCore({
    SimCore, wasm,
    airframe: JSON.parse(read('vendor/sim-core/airframes/air65.json')),
    diff: read('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'),
    world: { floorZ: 0, boxes: [], triggers: [] },
  });
  core.respawn({ x: 0, y: 0, z: 0.02 }, { x: 0, y: 0, z: 0, w: 1 });
  core.setMode('acro');
  let wall = 0, stick = { r: 0, p: 0, y: 0, t: 0 }, t = 0, done = false, first = true;
  const st = emptyState(), sample = { ws: WS, colliders: null, gaps: null, frameW: 0.08, camDeg: 30, vfov: 90, aspect: 16 / 9 };
  const onSample = () => {
    const s = core.tickState(st), p = s.position, v = s.velocity, q = s.quaternion, w = s.omega;
    Object.assign(sample, {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: w.x, oy: w.y, oz: w.z, wx: -p.y * WS, wy: p.z * WS, wz: -p.x * WS, alt: p.z,
      vx: v.x, vy: v.y, vz: v.z, speed: Math.hypot(v.x, v.y, v.z), clearance: s.clearance, armed: s.armed,
      throttle: stick.t, sr: stick.r, sp: stick.p, sy: stick.y, contactFlags: s.contactFlags,
    });
    if (first) { tricks.resetDetector(sample); first = false; }
    tricks.step(sample, 0.004);
  };
  const poll = (on) => {
    const ts = core.stamp(wall);
    if (ts !== null) core.input(stick, ts);
    core.advance(4, true, () => {}, on);
    wall += 4; core.anchor(wall);
  };
  for (let i = 0; i < 100; i++) poll();
  core.setArm(true);
  for (let i = 0; i < 150 && !core.getState().armed; i++) poll();
  assert.ok(core.getState().armed, 'armed');
  core.teleport({ x: 0, y: 0, z: 60 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 3, y: 0, z: 0 });
  // 12 s of samples first: the log keeps the last 5 to 10 s of them.
  const SEQ = [['r', 1], ['p', 1], ['y', 1], ['p', -1], ['r', -1]];
  let k = 0, turned = 0, flying = false, rest = 0;
  for (let i = 0; i < 250 * 12; i++) { t += 0.004; hover(); poll(onSample); }
  function hover() {
    const s = core.getState(), q = s.quaternion;
    const lx = 2 * (q.x * q.z - q.w * q.y), ly = 2 * (q.y * q.z + q.w * q.x), uz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const c = (v) => Math.max(-1, Math.min(1, v));
    stick = { r: c(-2.2 * ly), p: c(2.2 * lx), y: 0, t: Math.max(0.05, Math.min(1, (0.39 + 0.12 * (60 - s.position.z) - 0.08 * s.velocity.z) / Math.max(0.5, uz))) };
  }
  assert.equal(tricks.beginRun(KEY, { core: 'bf' }), true);
  const t0 = t;
  while (!done && t - t0 < 70) {
    if (!flying) {
      hover();
      rest += 0.004;
      if (rest > 1.9) { flying = true; turned = 0; rest = 0; }
    } else {
      const [ax, s] = SEQ[k % SEQ.length];
      stick = { r: 0, p: 0, y: 0, t: ax === 'y' ? 0.39 : 0.12, [ax]: s };
      const w = core.getState().omega;
      turned += Math.abs(ax === 'r' ? w.x : ax === 'p' ? w.y : w.z) * 0.004 * 180 / Math.PI;
      if (turned > (ax === 'y' ? 380 : 345)) { flying = false; k++; }
    }
    poll(onSample);
    t += 0.004;
    if (o.crashAt && Math.abs(t - t0 - o.crashAt) < 0.002) tricks.noteCrash();
    if (o.noteAt && Math.abs(t - t0 - o.noteAt) < 0.002) tricks.noteDisarm('switch');
    if (o.endAt && t - t0 >= o.endAt) tricks.noteReset();
    done = tricks.runState() === 'done';
  }
  return tricks.runResult();
}
const make = (debug) => {
  let clock = 0;
  const tricks = createTricks({ document: null, storage: null, muted: () => true, now: () => (clock += 1e-4), runs: true, debug });
  tricks.setActive(true, 'rig');
  return tricks;
};

test('packed values come back as they were, NaN too', () => {
  const a = Float32Array.from({ length: 70000 }, (_, i) => Math.sin(i) * 1e3);
  a[5] = NaN;
  assert.deepEqual(unpackF32(packF32(a)), a);
});

test('a run saved in one tap replays to the same calls and score', { timeout: 300000 }, async () => {
  const plain = await fly(make(false), { crashAt: 20.3, noteAt: 31 });
  const tricks = make(true), doc = fakeDoc(), files = [];
  const log = createTrickLog({ document: doc, tricks, save: (text, name) => files.push({ text, name }), info: () => ({ phys: 9, core: 'bf', quad: '65' }), date: () => new Date(2026, 11, 16, 21, 5, 9) });
  const r = await fly(tricks, { crashAt: 20.3, noteAt: 31 });
  assert.equal(r.end, 'time');
  assert.ok(r.score > 300, 'a run that scored: ' + r.score);
  assert.equal(r.score, plain.score, 'the log changes no score');
  const b = button(doc);
  assert.equal(b.className, 'on');
  assert.equal(b.textContent, 'SAVE TRICK LOG · RUN ' + Math.round(r.score));
  b.onclick();
  assert.equal(b.textContent, 'SAVED');
  assert.equal(files.length, 1, 'one tap, one file');
  assert.equal(files[0].name, `tricklog-rig-acro-${Math.round(r.score)}-20261216-210509.json`);
  assert.ok(files[0].text.length < 4e6, files[0].text.length + ' bytes');

  const L = JSON.parse(files[0].text);
  assert.equal(L.kind, LOG_KIND);
  assert.deepEqual([L.map, L.mode, L.key, L.phys, L.core, L.quad, L.over], ['rig', 'acro', KEY, 9, 'bf', '65', false]);
  assert.deepEqual(L.cols, [...COLS]);
  assert.equal(L.result.score, r.score);
  assert.ok(L.n >= 15000 + 1250 && L.n <= 16000 + 2500, 'the run and 5 to 10 s before it: ' + L.n);
  assert.ok(L.events.some((e) => e.f === 'noteCrash') && L.events.some((e) => e.f === 'noteDisarm' && e.a[0] === 'switch'));
  const named = L.calls.filter((c) => c.ev && c.ev !== 'land');
  assert.ok(named.length >= 15, 'calls: ' + named.length);
  assert.ok(Math.abs(L.calls.reduce((a, c) => a + c.pts, 0) - r.score) < 0.5, 'the calls\' points add up to the score');

  const again = make(false), calls = [];
  const r2 = replayLog(L, again, null, (s, dt, ev) => { if (ev && again.runTime() > 0) calls.push(ev); });
  assert.equal(r2.score, r.score, 'replayed to the same score');
  assert.deepEqual(calls, L.calls.filter((c) => c.ev).map((c) => c.ev));
  assert.equal(log.ready(), true);
});

test('a run ended early by a respawn is kept; a voided one is not; the next run takes the button down', { timeout: 300000 }, async () => {
  const tricks = make(true), doc = fakeDoc(), files = [];
  const log = createTrickLog({ document: doc, tricks, save: (text) => files.push(text) });
  const r = await fly(tricks, { endAt: 9 });
  assert.equal(r.end, 'respawn');
  assert.equal(log.save(), true);
  const L = JSON.parse(files[0]);
  assert.equal(L.result.end, 'respawn');
  assert.equal(replayLog(L, make(false), null).score, r.score);
  tricks.runReady();
  tricks.beginRun(KEY, { core: 'bf' });
  assert.equal(button(doc).className, '', 'down while a run flies');
  tricks.voidRun('menu');
  assert.equal(log.samples(), 0, 'a voided run is dropped');
  assert.equal(JSON.parse(log.text()).result.end, 'respawn', 'the last whole run is still there');
  tricks.setDebugOn(false);
  assert.equal(log.ready(), false);
});

test('Trick debug off: nothing kept, no button; a fault in the save is said', () => {
  const tricks = make(false), doc = fakeDoc();
  const log = createTrickLog({ document: doc, tricks, save: () => { throw new Error('no'); } });
  const s = { qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: 0, wy: 7, wz: 0, vx: 0, vy: 0, vz: 0, alt: 2, speed: 0, clearance: 2, throttle: 0.4, sr: 0, sp: 0, sy: 0, armed: true, contactFlags: null, colliders: null, gaps: null, ws: WS, frameW: 0.08, camDeg: 30, vfov: 90, aspect: 1.7 };
  const run = () => { tricks.resetDetector(s); tricks.beginRun(KEY, { core: 'bf' }); for (let i = 0; i < 50; i++) tricks.step(s, 0.004); tricks.endRun('end'); };
  run();
  assert.equal(log.ready(), false);
  assert.equal(log.samples(), 0);
  assert.equal(button(doc), undefined);
  tricks.setDebugOn(true);
  tricks.runReady();
  run();
  assert.equal(log.ready(), true);
  assert.equal(log.save(), false);
  assert.equal(button(doc).textContent, 'SAVE FAILED');
});

test('the page fetches it only with Trick debug on, and saves through its download', () => {
  const src = read('sim.html');
  assert.match(src, /function loadTrickLog\(\)\{\n\s*if\(trickLogAsked\|\|!tricks\|\|!tricks\.debugOn\(\)\)return;/);
  assert.equal((src.match(/sim-trick-log\.js\?v=/g) || []).length, 1);
  assert.match(src, /import\('\.\/sim-trick-log\.js\?v=[0-9a-f]{12}'\)/);
  assert.match(src, /trickDbgCb\.onchange=\(\)=>\{tricks\.setDebugOn\(!!trickDbgCb\.checked\);loadTrickLog\(\);\};/);
  assert.match(src, /save:\(text,name\)=>downloadBlob\(/);
  assert.match(read('scripts/ci/stamp_asset_cache.py'), /"sim-trick-log\.js",/);
});
