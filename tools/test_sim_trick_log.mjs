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
import { createTrickLog, createRunStore, KEEP, packF32, unpackF32, replayLog, COLS, LOG_KIND } from '../sim-trick-log.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEY = 'f.rig.deadbeef.65.acro.p9';

// A page with the few parts the log's button takes.
function fakeDoc() {
  const made = [];
  const el = () => {
    const e = { className: '', textContent: '', style: {}, kids: [], blur() {}, appendChild(k) { e.kids.push(k); }, replaceChildren(...k) { e.kids = k; } };
    made.push(e);
    return e;
  };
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

// ---- the runs kept in the browser ----

// As much of IndexedDB as createRunStore uses, one database, its values copied in
// and out; a transaction that fails puts back what it changed. full: no room.
function fakeIdb() {
  const stores = new Map(), later = (f) => setImmediate(f), api = { full: false, stores };
  const db = {
    createObjectStore(name, o = {}) { stores.set(name, { auto: !!o.autoIncrement, next: 1, rows: new Map() }); },
    transaction(names) {
      const was = [].concat(names).map((n) => [stores.get(n), new Map(stores.get(n).rows)]);
      const tx = { error: null }; let open = 0, dead = false;
      const ask = (f) => {
        const q = {}; open++;
        later(() => {
          if (dead) return;
          try { q.result = f(); } catch (e) {
            dead = true; q.error = tx.error = e;
            for (const [s, rows] of was) s.rows = rows;
            if (q.onerror) q.onerror({ target: q });
            if (tx.onabort) tx.onabort();
            return;
          }
          if (q.onsuccess) q.onsuccess({ target: q });
          if (!--open) later(() => { if (!open && tx.oncomplete) tx.oncomplete(); });
        });
        return q;
      };
      tx.objectStore = (n) => {
        const s = stores.get(n), keys = () => [...s.rows.keys()].sort((a, b) => a - b);
        return {
          add(v, key) { const x = structuredClone(v); return ask(() => { if (api.full && !s.auto) throw new Error('QuotaExceededError'); const k = s.auto ? s.next++ : key; assert.ok(k != null && !s.rows.has(k)); s.rows.set(k, x); return k; }); },
          delete: (k) => ask(() => { s.rows.delete(k); }),
          get: (k) => ask(() => structuredClone(s.rows.get(k))),
          getAll: () => ask(() => keys().map((k) => structuredClone(s.rows.get(k)))),
          getAllKeys: () => ask(keys),
        };
      };
      return tx;
    },
    close() {},
  };
  api.open = () => {
    const q = { result: db };
    later(() => { if (!stores.size) q.onupgradeneeded({ target: q }); q.onsuccess({ target: q }); });
    return q;
  };
  return api;
}
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((ok) => setImmediate(ok)); };
const SAMPLE = { qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: 0, wy: 7, wz: 0, vx: 0, vy: 0, vz: 0, alt: 2, speed: 0, clearance: 2, throttle: 0.4, sr: 0, sp: 0, sy: 0, armed: true, contactFlags: null, colliders: null, gaps: null, ws: WS, frameW: 0.08, camDeg: 30, vfov: 90, aspect: 1.7 };
// Trick debug on a page of its own over the browser's store; run(k): a short run
// whose samples all have wx = k, begun, flown and ended.
function page(idb, o = {}) {
  const tricks = make(o.debug !== false), doc = fakeDoc(), files = [], under = [];
  let at = o.at || 0;
  const log = createTrickLog({
    document: doc, tricks, save: (text, name) => files.push({ L: JSON.parse(text), name }), date: () => new Date(2026, 11, 24, 10, at++, 0),
    store: idb ? createRunStore(idb) : null, row: { after: (e) => under.push(e) },
  });
  const begin = (k) => { tricks.runReady(); tricks.resetDetector(SAMPLE); assert.equal(tricks.beginRun(KEY, { core: 'bf' }), true); for (let i = 0; i < 50; i++) tricks.step({ ...SAMPLE, wx: k }, 0.004); };
  const run = async (k) => { begin(k); tricks.endRun('end'); await settle(); };
  const parts = () => ({ box: under[0], save: under[0].kids[0], pick: under[0].kids[1], note: under[0].kids[2].textContent });
  return { tricks, doc, files, log, begin, run, parts, under };
}
const flown = (f) => unpackF32(f.L.data)[(f.L.n - 1) * COLS.length + COLS.indexOf('wx')];

test('every run is kept by itself, the last 10, with no button pressed; over a reload the last and the older ones can be saved', async () => {
  const idb = fakeIdb(), a = page(idb);
  await settle();
  for (let k = 1; k <= 13; k++) await a.run(k);
  assert.equal(a.files.length, 0, 'nothing downloaded unasked');
  assert.equal(KEEP, 10);
  for (const s of ['heads', 'data']) assert.equal(idb.stores.get(s).rows.size, 10, s);
  assert.match(a.parts().note, /^10 of the last 10 runs kept/);

  const b = page(idb);  // the page loaded again
  await b.log.loaded;
  assert.equal(button(b.doc).className, '', 'no button over the view before a run');
  assert.equal(b.parts().save.disabled, false);
  b.parts().save.onclick();
  await settle();
  assert.equal(flown(b.files[0]), 13, 'the last run');
  const { pick } = b.parts();
  assert.equal(pick.kids.length, 11, 'the prompt and ten runs');
  pick.value = pick.kids[10].value;
  pick.onchange();
  await settle();
  assert.equal(flown(b.files[1]), 4, 'the oldest kept');
  assert.equal(b.files[1].L.kind, LOG_KIND);
  assert.notEqual(b.files[0].name, b.files[1].name);
});

test('SAVE LAST RUN works while the next run flies, and saves the run before it, not the one in the air', async () => {
  const p = page(fakeIdb()), b = () => button(p.doc);
  await p.run(1);
  assert.equal(b().className, 'on');
  p.begin(2);
  assert.equal(b().className, 'on fly');
  assert.match(b().textContent, /^SAVE LAST RUN/);
  b().onclick();
  assert.equal(b().className, 'on saved fly');
  assert.equal(flown(p.files[0]), 1);
  p.parts().save.onclick();
  assert.equal(flown(p.files[1]), 1, 'the panel\'s button too');
  assert.equal(p.tricks.runState(), 'running', 'the run flies on');
  p.tricks.endRun('end');
  await settle();
  b().onclick();
  assert.equal(flown(p.files[2]), 2);
  p.begin(3);
  assert.equal(b().className, '', 'saved already: down');
  p.tricks.voidRun('menu');
  await settle();
  assert.equal(p.log.kept().length, 2, 'a voided run is not kept');
});

test('the button over the view: down out of freestyle, and not back for a run already saved', async () => {
  const p = page(fakeIdb()), b = () => button(p.doc);
  await p.run(1);
  p.begin(2);
  p.tricks.voidRun('track');
  p.tricks.setActive(false, 'rig');
  assert.equal(b().className, '', 'a race');
  b().className = 'on';
  p.tricks.setNamesOnly('');
  assert.equal(b().className, 'on');
  p.tricks.setNamesOnly('acro');
  assert.equal(b().className, '', 'Free Fly');
  p.tricks.setNamesOnly('');
  p.parts().save.onclick();
  assert.equal(b().className, '', 'saved from the panel: still down');
  assert.equal(flown(p.files[0]), 1);
  p.tricks.setActive(true, 'rig');
  for (const why of ['menu', 'menu']) {
    p.begin(3);
    assert.equal(b().className, '', 'saved already');
    p.tricks.voidRun(why);
  }
  await p.run(4);
  assert.equal(b().className, 'on');
});

test('a browser with no room or no store: the panel says so, the last run still saves, and the runs kept before stay whole', async () => {
  const idb = fakeIdb(), p = page(idb);
  await p.run(1);
  idb.full = true;
  await p.run(2);
  assert.match(p.parts().note, /did not keep the last run/);
  assert.match(p.parts().note, /Kept from before: 1/);
  assert.equal(await p.log.saveNewest(), true);
  assert.equal(flown(p.files[0]), 2);
  assert.deepEqual([idb.stores.get('heads').rows.size, idb.stores.get('data').rows.size], [1, 1], 'no head without its samples');
  const dead = { open: () => { const q = {}; setImmediate(() => { q.error = new Error('refused'); q.onerror(); }); return q; } };
  for (const x of [null, dead, { open() { throw new Error('refused'); } }]) {
    const n = page(x);
    await n.run(5);
    assert.match(n.parts().note, /did not keep the last run/);
    n.parts().save.onclick();
    assert.equal(flown(n.files[0]), 5);
  }
});

test('Trick debug turned off keeps no run and takes the panel\'s part away; turned on again the kept runs are there', async () => {
  const idb = fakeIdb(), p = page(idb);
  await p.run(1);
  p.tricks.setDebugOn(false);
  assert.equal(p.parts().box.style.display, 'none');
  await p.run(2);
  p.tricks.setDebugOn(true);
  await settle();
  assert.equal(p.parts().box.style.display, '');
  assert.equal(p.log.kept().length, 1);
  p.parts().save.onclick();
  await settle();
  assert.equal(flown(p.files[0]), 1);
});

test('a run pushed out by another tab since is said to be gone', async () => {
  const idb = fakeIdb(), a = page(idb), b = page(idb);
  await a.run(1);
  const key = a.log.kept()[0].key;
  for (let k = 2; k <= 12; k++) await b.run(k);
  assert.equal(await a.log.saveKept(key), false);
  assert.match(a.parts().note, /no longer kept/);
  assert.equal(a.log.kept().length, 10);
});
