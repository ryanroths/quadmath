// The Trick Trainer's own parts (sim-trick-trainer.js), its rep pack and what
// the page keeps off while it is up. No flight data: the packs here are made up.
// Node only.
//   node --test tools/test_sim_trick_trainer.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepDoorPad, doorPadLine } from '../sim-front-door.js';
import { JUDGED } from '../sim-trick-judge.js';
import { simBoxes } from '../sim-tricks.js';
import {
  LESSONS, TRAINER_KEY, PACK_KIND, PACK_V, loadProgress, saveProgress, noteTry, cleanOf, progressLine, stepStick,
  packClip, readPack, clipAt, viewFrom, createTrainer,
} from '../sim-trick-trainer.js';
import { mapOf } from './replay_trick_log.mjs';
import { packRow } from './build_rep_pack.mjs';
import { COLS } from '../sim-trick-log.js';
import { toScene } from '../sim-core-adapter.js';
import { outsideRepo, PRIVATE_DIR, REPO } from './private_files.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('sim.html');
const memory = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
// A made-up flight: straight and level at 7 units/s, one stick moving.
const rows = (n = 251) => Array.from({ length: n }, (_, i) => [i * 0.056, 3.5, 0, 0, Math.sin(i / 200), 0, Math.cos(i / 200), i / n, -0.5, 0, 0.4]);
const packText = (clips) => JSON.stringify({ kind: PACK_KIND, v: PACK_V, made: '2026-12-31', clips });
const clip = (l, over = {}) => packClip({ trick: l.id, map: l.map, geo: 'g', call: 1.5, camDeg: 30, ...over }, rows());

test('the lessons are the judge\'s tricks, and each faces its object from clear ground', async () => {
  assert.deepEqual(LESSONS.map((l) => l.id), ['matty', 'antimatty', 'halfmatty']);
  for (const l of LESSONS) {
    assert.ok(JUDGED[l.id], l.id);
    const c = (await mapOf({ map: l.map, key: 'a.b.c' })).colliders, g = simBoxes(c, 3.5, null);
    const B = c.map((_, i) => Array.from(g.subarray(i * 6, i * 6 + 6)));
    for (const t of l.target) assert.ok(B.some((b) => b.every((v, k) => Math.abs(v - t[k]) < 0.06)), l.id + ': its object is on the map');
    const [x, y] = l.spot, w = 0.4;
    assert.ok(!B.some((b) => x + w > b[0] && x - w < b[3] && y + w > b[1] && y - w < b[4] && b[5] > 0.05 && b[2] < 2.5), l.id + ': nothing on or just over its start');
    // Straight ahead is the object, 0.5 m or more in from its ends, and nothing up to 3 m high is within 0.3 m of the way there.
    const t = l.target[0], k = Math.abs(Math.cos(l.face * Math.PI / 180)) > 0.5 ? 0 : 1, to = (t[k] + t[k + 3]) / 2, across = l.spot[1 - k];
    assert.equal(((Math.atan2(k ? to - y : 0, k ? 0 : to - x) * 180 / Math.PI - l.face) % 360 + 360) % 360, 0, l.id + ': faces it');
    assert.ok(across - t[1 - k] >= 0.5 && t[4 - k] - across >= 0.5, l.id + ': in front of it');
    const from = Math.min(l.spot[k], to) + (to < l.spot[k] ? 0.5 : 0), end = Math.max(l.spot[k], to) - (to < l.spot[k] ? 0 : 0.5);
    assert.ok(!B.some((b) => b[k + 3] > from && b[k] < end && b[4 - k] > across - 0.3 && b[1 - k] < across + 0.3 && b[5] > 0.05 && b[2] < 3), l.id + ': nothing between');
  }
});

test('progress: learned at 3 clean of the last 5, and stays so', () => {
  const p = {}, tries = (s) => [...s].map((c) => noteTry(p, 'matty', c === '1'));
  assert.equal(progressLine(p, 'matty'), 'Not tried yet');
  assert.deepEqual(tries('10100'), [false, false, false, false, false]);
  assert.equal(cleanOf(p, 'matty'), 2);
  assert.deepEqual(tries('0'), [false]);
  assert.deepEqual(tries('1111'), [false, false, true, false], 'said once');
  assert.equal(p.matty.last.length, 5);
  tries('00000');
  assert.equal(p.matty.learned, true);
  const s = memory();
  saveProgress(s, p);
  assert.deepEqual(Object.keys(s.m), [TRAINER_KEY]);
  assert.deepEqual(loadProgress(s), p);
  s.m[TRAINER_KEY] = '{broken';
  assert.deepEqual(loadProgress(s), {});
});

test('a push is one step, and one held as the screen opens is none', () => {
  let st = {};
  const go = (r, p) => { const o = stepStick(st, { r, p }); st = o.state; return o.push; };
  assert.equal(go(1, 0), null);
  assert.equal(go(0.1, 0), null);
  assert.equal(go(1, 0), 'right');
  assert.equal(go(1, 0), null);
  assert.equal(go(0.5, 0), null);
  assert.equal(go(1, 0), null, 'not back to the centre');
  go(0, 0); assert.equal(go(-0.9, 0.2), 'left');
  go(0, 0); assert.equal(go(0, 0.9), 'up');
  go(0, 0); assert.equal(go(0.3, -0.9), 'down');
});

test('a pack goes in and comes out the same, and anything else is refused in plain words', () => {
  const c = readPack(packText([clip(LESSONS[0])])).clips[0], want = rows();
  assert.equal(c.n, want.length);
  for (const i of [0, 7, 250]) {
    const p = clipAt(c, i / 125), w = want[i];
    [p.x, p.y, p.z].forEach((v, k) => assert.ok(Math.abs(v - w[k]) < 0.004));
    [p.qx, p.qy, p.qz, p.qw, p.r, p.p, p.yaw, p.t].forEach((v, k) => assert.ok(Math.abs(v - w[k + 3]) < 1e-3));
  }
  assert.ok(Math.abs(clipAt(c, 0.004).x - 0.028) < 0.004, 'between two rows');
  assert.equal(clipAt(c, 99).x, clipAt(c, 2).x);
  const v = viewFrom(c), p1 = clipAt(c, 1);
  assert.ok(v[0] < 0, 'the view is from behind');
  // A post between the ghost and that view: the view goes to the other side, still behind; under the ground, higher; boxed in, it still gives a view.
  const post = (x, y, z, w) => ({ min: { x: x - w, y: y - w, z: z - w }, max: { x: x + w, y: y + w, z: z + w } });
  const o = viewFrom(c, [post(p1.x + v[0] / 2, p1.y + v[1] / 2, p1.z + v[2] / 2, 0.1)]);
  assert.ok(o[0] < 0 && Math.sign(o[2]) === -Math.sign(v[2]), 'the other side: ' + o);
  assert.ok(viewFrom(c, [post(p1.x, p1.y, p1.z, 50)]).every(Number.isFinite));
  assert.throws(() => readPack('hello'), /not a rep pack/);
  assert.throws(() => readPack('{}'), /not a rep pack/);
  assert.throws(() => readPack(packText([])), /empty/);
  assert.throws(() => readPack(packText([{ ...clip(LESSONS[0]), n: 9 }])), /damaged/);
  assert.throws(() => readPack(packText([clip(LESSONS[0])]).replace('"v":1', '"v":2')), /another version/);
  assert.throws(() => packClip({}, [[0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], [999, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]]), /out of range/);
});

test('a log\'s row is turned into the scene as the page turns the core\'s state', () => {
  const core = { x: 0.1, y: -0.2, z: 0.9, w: Math.sqrt(1 - 0.86) }, want = toScene(core, { set(...v) { [this.x, this.y, this.z, this.w] = v; return this; } }), d = new Float32Array(COLS.length * 2), k = COLS.length;
  for (const [c, v] of Object.entries({ wx: 1, wy: 2, wz: 3, qx: core.x, qy: core.y, qz: core.z, qw: core.w, sr: 0.5, sp: -0.5, sy: 0.25, throttle: 0.75 })) d[k + COLS.indexOf(c)] = v;
  const r = packRow(d, k);
  [1, 2, 3, want.x, want.y, want.z, want.w, 0.5, -0.5, 0.25, 0.75].forEach((v, i) => assert.ok(Math.abs(r[i] - v) < 1e-6, String(i)));
});
test('the page: a trick paid before the trainer is no try, and a held key is one press', () => {
  assert.match(body('makeTrainer'), /freeFlight\(\);\n\s*tricks\.takePaid\(\);trainerPaid=\[\];/);
  assert.match(html, /if\(!e\.repeat&&trainer\.key\(e\.key\)\)/);
  assert.match(html, /if\(trainerUp\(\)&&!replayOn&&!\(feel&&feel\.promptOpen\)/);
});

// ---------- The screen, on a small stand-in for the page ----------
function dom() {
  const ids = {};
  const make = (tag) => {
    const cls = new Set();
    const el = { tag, style: {}, dataset: {}, children: [], textContent: '', files: [], listeners: {},
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); } },
      appendChild(c) { el.children.push(c); if (c.id) ids[c.id] = c; return c; }, addEventListener(n, f) { el.listeners[n] = f; }, blur() {}, clicks: 0, click() { el.clicks++; if (el.onclick) return el.onclick(); }, querySelector: () => make('canvas') };
    Object.defineProperty(el, 'innerHTML', { set(h) { for (const m of h.matchAll(/ id="(\w+)"/g)) ids[m[1]] = make('x'); if (/<span><\/span><small>/.test(h)) el.children = [make('span'), make('small')]; } });
    Object.defineProperty(el, 'id', { get: () => el._id, set(v) { el._id = v; ids[v] = el; } });
    return el;
  };
  const listeners = {};
  return { body: make('body'), createElement: make, getElementById: (i) => ids[i], listeners, addEventListener(n, f) { listeners[n] = f; } };
}
function screen(over = {}) {
  const log = [], document = dom(), storage = memory();
  const t = createTrainer({ document, storage, idb: null, now: () => 0, dpr: 1, geo: () => 'g', blocked: () => '', padWhy: () => '',
    place: (l) => { log.push('place ' + l.id); return true; }, respot: (l) => log.push('respot ' + l.id), fly: (h) => log.push('fly ' + h), home: () => log.push('home'), ...over });
  const push = (r, p) => { t.sticks({ r: 0, p: 0 }); t.sticks({ r, p }); };
  return { t, log, document, storage, push };
}
const file = (text) => ({ size: text.length, text: async () => text });

test('by radio alone: pick, watch, speed, view, fly, back to the start, watch again, next', async () => {
  const { t, log, push } = screen();
  await t.ready;
  t.open();
  assert.deepEqual([t.phase(), t.holds()], ['list', true]);
  await t.take(file(packText(LESSONS.map((l) => clip(l)))));
  push(0, -1); push(0, -1); push(0, -1);
  assert.equal(t.state().trick, 'halfmatty', 'it stops at the last');
  push(0, 1); push(1, 0);
  assert.deepEqual([t.phase(), t.holds(), t.state().clip.trick, log.at(-1)], ['watch', true, 'antimatty', 'place antimatty']);
  assert.equal(t.ghost(0.1).view, 'out');
  push(0, -1); push(0, -1); push(0, -1);
  assert.equal(t.state().speed, 0.25);
  const was = t.state().t; t.ghost(0.4);
  assert.ok(Math.abs(t.state().t - was - 0.1) < 1e-9, 'slow motion');
  push(0, 1); assert.equal(t.state().speed, 0.5);
  push(1, 0); assert.equal(t.ghost(0).view, 'fpv');
  for (let i = 0; i < 100; i++) t.ghost(0.1);
  assert.ok(t.state().t < 3, 'it flies again');
  t.armGo();
  assert.deepEqual([t.phase(), t.holds(), log.at(-1), t.ghost(0)], ['fly', false, 'fly arm', null]);
  t.live(true, 0.02); push(1, 0);
  assert.equal(t.phase(), 'fly', 'a stick in flight is a stick');
  assert.equal(t.key('ArrowLeft'), false);
  t.live(false, 0.02); t.live(false, 0.3);
  assert.notEqual(log.at(-1), 'respot antimatty');
  t.live(false, 0.4);
  assert.equal(log.at(-1), 'respot antimatty');
  const n = log.length; t.live(false, 5);
  assert.equal(log.length, n, 'once');
  push(-1, 0); assert.equal(t.phase(), 'watch');
  t.armGo(); push(1, 0);
  assert.equal(t.state().trick, 'halfmatty');
  push(-1, 0); push(-1, 0);
  assert.deepEqual([t.on(), log.at(-1)], [false, 'home']);
});

test('without a pack it all still runs, and says there is no ghost', async () => {
  const { t, document, push } = screen();
  await t.ready;
  t.open();
  assert.match(document.getElementById('trPack').textContent, /^No ghosts loaded\. Click here/);
  push(1, 0);
  assert.equal(t.ghost(0.1), null);
  assert.match(document.getElementById('trGhost').textContent, /^This one is flown/);
  t.armGo();
  assert.equal(t.phase(), 'fly');
});

test('a bad file keeps the pack there was; a full browser still flies it', async () => {
  const { t, document } = screen();
  t.open();
  await t.take(file(packText([clip(LESSONS[0])])));
  assert.match(document.getElementById('trPack').textContent, /for this visit/);
  await t.take(file('nope'));
  assert.equal(t.state().pack, 1);
  assert.match(document.getElementById('trPack').textContent, /^Not loaded: That is not a rep pack\. The ghost from before stayed loaded/);
  await document.getElementById('trClear').onclick();
  assert.equal(t.state().pack, 0);
});

test('a ghost from another version of the map says so', async () => {
  const { t, document, push } = screen({ geo: () => 'newer' });
  t.open();
  await t.take(file(packText([clip(LESSONS[0])])));
  push(1, 0);
  assert.match(document.getElementById('trGhost').textContent, /older version/);
});

test('a call is clean, also one a crash paid; other calls and blocked flights count for nothing', async () => {
  let why = '';
  const { t, push, storage } = screen({ blocked: () => why });
  t.open(); push(1, 0); t.armGo(); t.live(true, 0.02);
  t.sample({ inp: null }, [{ id: 'matty', name: 'Matty Flip' }]);
  assert.match(t.state().said, /^Clean! 1 of the last 1/);
  t.crashed([{ id: 'matty', name: 'Matty Flip' }]);
  t.crashed([{ id: 'flip', name: 'Flip' }]);
  t.sample({ inp: null }, [{ id: 'flip', name: 'Flip' }]);
  assert.equal(t.state().progress.matty.last.length, 2);
  why = 'Switch to Acro';
  t.sample({ inp: null }, [{ id: 'matty', name: 'Matty Flip' }]);
  assert.equal(t.state().progress.matty.last.length, 2);
  why = '';
  t.heard({ kind: 'miss', line: 'Flipped 230°, needs 250°' });
  assert.equal(t.state().said, 'Flipped 230°, needs 250°');
  t.heard({ kind: 'hint', line: 'x' });
  assert.deepEqual(JSON.parse(storage.m[TRAINER_KEY]).matty.last, [1, 1, 0]);
  t.heard({ kind: 'clean' });
  assert.match(t.state().said, /learned!/);
});

test('by keys: arrows, Enter and Esc; no other key is its own', () => {
  const { t, log } = screen();
  t.open();
  assert.ok(t.key('ArrowDown') && t.key('Enter'));
  assert.equal(log.at(-1), 'place antimatty');
  assert.equal(t.key('v'), false);
  t.key(' ');
  assert.equal(log.at(-1), 'fly key');
  assert.equal(t.key(' '), false, 'Space arms, as ever');
  t.key('Escape'); assert.equal(t.phase(), 'list');
  t.key('Escape'); assert.equal(log.at(-1), 'home');
});

// ---------- Private ----------
test('it has no way to send anything, and the pack is written outside the repo only', () => {
  for (const f of ['sim-trick-trainer.js', 'sim-trick-judge.js']) assert.doesNotMatch(read(f), /fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeer|https?:|postMessage|\.src\s*=|location|navigator/, f);
  const a = html.indexOf('// ---------- The Trick Trainer (sim-trick-trainer.js)'), b = html.indexOf('// The name box: up once', a);
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(html.slice(a, b), /fetch\(|sendBeacon|createCountPings|ghosts\[|rivalGhost|lastRun/);
  assert.match(read('tools/build_rep_pack.mjs'), /outsideRepo\(resolve\(/);
  assert.throws(() => outsideRepo(REPO + '/x.json'));
  assert.doesNotThrow(() => outsideRepo(PRIVATE_DIR + '/rep-pack/x.json'));
});

// ---------- The page ----------
const body = (name) => { const a = html.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm')); assert.ok(a >= 0, name); const line = html.slice(a, html.indexOf('\n', a)); return line.endsWith('}') ? line : html.slice(a, html.indexOf('\n}\n', a) + 2); };
test('the page: counts, Gap Hunt, Sparks, the GIF and the race offer are off while it is up', () => {
  for (const f of ['gapHuntLive', 'secretsLive']) assert.match(body(f), /trainerUp\(\)/, f);
  assert.match(html, /if\(!trainerUp\(\)\)countFlight\(/);
  assert.match(body('raceOfferTrack'), /if\(fsRun\.free\)return null;/);
  assert.match(body('simPaused'), /trainerHolds\(\)/);
});
// makeTrainer itself, over stand-ins: what it wraps works as before unless the
// trainer is up, and then its calls go to the judge, the late ones too.
test('the page: its hooks pass everything through once it is left', () => {
  const log = [], env = { up: true, late: [] };
  const tricks = { step: () => 'flip', noteCrash: () => { env.late = ['matty']; }, takePaid: () => { const p = env.late; env.late = []; return p; }, detector: () => ({ lg: 'lg' }), lastDir: () => 0, lastLoops: () => 0 };
  const countPings = { note: (e) => log.push('count ' + e) }, gifCap = { afterRender: () => log.push('frame'), noteTrick: (n) => log.push('gif ' + n), skip: () => log.push('skip') };
  const trainer = { sample: (g, c) => log.push(g + ' ' + c.map((x) => x.name)), crashed: (c) => log.push('crash ' + c.map((x) => x.name)) };
  new Function('window', 'tricks', 'countPings', 'gifCap', 'trainer', 'trainerUp', 'TRICK_BY_ID', 'trickName', 'fsGeo', 'trainerBlocked', 'trainerSpot', 'let trainerPaid=[];' + body('makeTrainer') + ';makeTrainer({createTrainer:()=>null});')(
    {}, tricks, countPings, gifCap, trainer, () => env.up, { flip: 1, matty: 1 }, (id) => id);
  const all = () => { assert.equal(tricks.step({}, 0.004), 'flip'); tricks.noteCrash(); countPings.note('arm'); gifCap.afterRender(); gifCap.noteTrick('Flip'); };
  all();
  assert.deepEqual(log.splice(0), ['lg flip', 'crash matty', 'skip']);
  env.up = false; all();
  assert.deepEqual(log.splice(0), ['count arm', 'frame', 'gif Flip']);
  assert.deepEqual(tricks.takePaid(), ['matty'], 'the trick log reads its own');
});
test('the page: whatever else opens leaves it, and its flight is never scored after', () => {
  for (const f of ['setMap', 'setActiveTrack', 'openBuilder', 'openRoomCard', 'launchTutorial']) assert.match(body(f), /leaveTrainer\(\);/, f);
  assert.match(html, /on\('menuHome',\(\)=>\{if\(trainerUp\(\)\)\{hideMenuLayer\(\);trainer\.close\(true\);return;\}/);
  assert.match(body('leaveTrainer'), /fsRun\.free=false;/);
  assert.match(body('launchCoachDrill'), /setMap\(d\.map/);
});

test('the main screen: pull back lights the trainer, an arm opens it, and no roll habit changed', () => {
  const at = (s) => stepDoorPad({}, { t: 0, dt: 0.02, sw: -1, ...s }).pick;
  assert.equal(at({ p: -0.8 }), 'train');
  assert.equal(at({ p: 0.8 }), null);
  assert.equal(at({ p: -0.6, r: 0.9 }), 'free');
  assert.equal(at({ r: -0.9 }), 'run');
  assert.equal(doorPadLine({ hasSwitch: true, trainer: true }), 'Arm to fly · roll to switch, pull back for the trainer');
  assert.match(html, /id="menuTrain"/);
  assert.match(body('tickFrontDoor'), /doorMode==='train'\)\{openTrainer\(\);return;\}/);
});

test('the pack loads from every card, by its button, its line or a drop, and says how many ghosts', async () => {
  const { t, document, push } = screen(), at = (id) => document.getElementById(id), all = () => ['trPack', 'trPackW', 'trPackF'].map((id) => at(id).textContent);
  await t.ready;
  t.open();
  assert.match(at('trPick2').children[1].textContent, /^In the Warehouse · /, 'its map is named before it is picked');
  for (const id of ['trPack', 'trPackW', 'trPackF', 'trLoad', 'trLoadW', 'trLoadF']) { const n = at('trFile').clicks; at(id).click(); assert.equal(at('trFile').clicks, n + 1, id + ' opens the file picker'); }
  // On the trick's card with none: the button is there, and once loaded its ghost flies at once.
  push(1, 0);
  assert.deepEqual([t.phase(), t.ghost(0), at('trLoadW').style.display], ['watch', null, '']);
  const pack = packText(LESSONS.map((l) => clip(l)));
  await t.take(file(pack));
  for (const x of all()) assert.match(x, /^3 ghosts loaded/);
  assert.deepEqual([t.ghost(0.1).view, t.state().clip.trick, at('trLoadW').style.display], ['out', 'matty', 'none']);
  // A drop anywhere: taken on a card, only kept from opening in flight.
  let stopped = 0;
  const drop = (text) => document.listeners.drop({ preventDefault() { stopped++; }, dataTransfer: { files: [file(text)] } });
  await at('trClear').click();
  assert.match(all()[0], /cleared/);
  t.armGo();
  assert.equal(at('trLoadF').style.display, '');
  assert.match(at('trNext').textContent, /^Next: Anti Matty, on the Playground$/);
  t.live(true, 0.02); drop(pack); await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual([stopped, t.state().pack, at('trPackF').style.display], [1, 0, 'none']);
  t.live(false, 0.02); drop(pack); await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual([stopped, t.state().pack], [2, 3]);
});

test('a kept pack that cannot be opened or read says why', async () => {
  const idb = (get) => ({ open() { const q = {}; setTimeout(() => {
    if (!get) { q.error = new Error('no'); q.onerror(); return; }
    q.result = { close() {}, transaction() { const tx = { objectStore: () => ({ get: () => ({ result: get() }) }) }; setTimeout(() => tx.oncomplete(), 0); return tx; } }; q.onsuccess();
  }, 0); return q; } });
  for (const [db, says] of [[idb(null), /would not open its kept ghosts/], [idb(() => 'nope'), /could not be read: That is not a rep pack/], [idb(() => undefined), /^No ghosts loaded/], [idb(() => packText([clip(LESSONS[0])])), /^1 ghost loaded/]]) {
    const { t, document } = screen({ idb: db });
    t.open(); await t.ready;
    assert.match(document.getElementById('trPack').textContent, says);
  }
});

test('the ghost is a whoop: three draw calls, orange in front, dark with a yellow battery below, its class and tilt followed', async () => {
  const T = await import('../vendor/three.module.min.js'), { makeTrainerQuad, MM } = await import('../sim-trainer-quad.js');
  const q = makeTrainerQuad(T, { frame: 65, camDeg: 30 }), wide = () => new T.Box3().setFromObject(q.group.children[0]).getSize(new T.Vector3()).x / MM;
  assert.equal(q.group.children.length, 3);
  const w65 = wide(), body = q.group.children[0];
  // What a look from straight below, above and the front meets: the outermost corners facing that way.
  const mean = (g, axis, sign) => {
    const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, sum = [0, 0, 0]; let n = 0, far = -Infinity;
    for (let i = 0; i < P.count; i++) if (N.getComponent(i, axis) * sign > 0.9) far = Math.max(far, P.getComponent(i, axis) * sign);
    for (let i = 0; i < P.count; i++) if (N.getComponent(i, axis) * sign > 0.9 && P.getComponent(i, axis) * sign > far - 1) { for (let k = 0; k < 3; k++) sum[k] += K.getComponent(i, k); n++; }
    return sum.map((v) => v / n);
  };
  const [fr, , fb] = mean(body.geometry, 2, -1);
  assert.ok(fr > 0.8 && fb < 0.1, 'orange in front');
  q.set({ frame: 65, camDeg: 30 });
  assert.equal(q.group.children[0], body, 'the same again builds nothing');
  q.set({ frame: 75, camDeg: 40 });
  assert.ok(wide() > w65 * 1.1, 'the 75 is the bigger one');
  assert.equal(q.group.children.length, 3);
  const [br, bg, bb] = mean(q.group.children[0].geometry, 1, -1);
  assert.ok(br > 2 * bb && bg > 2 * bb || br + bg + bb < 0.3, 'the battery and its straps lowest: ' + [br, bg, bb]);
  // The blades turn, more with throttle, and stand still in no time.
  const props = q.group.children[2], m = new T.Matrix4(), at = () => { props.getMatrixAt(0, m); return m.elements.join(); }, was = at();
  q.spin(1, 0); assert.equal(at(), was);
  q.spin(0.5, 0.016); assert.notEqual(at(), was);
  for (const frame of [65, 75]) for (const u of [0.2, 0.5, 1]) for (const fps of [144, 60, 50, 30, 20]) {
    q.set({ frame, camDeg: 30 }); q.spin(u, 0);
    const p = q.group.children[2]; p.getMatrixAt(0, m); const a = Math.atan2(m.elements[8], m.elements[0]);
    q.spin(u, 1 / fps); p.getMatrixAt(0, m); const step = (Math.atan2(m.elements[8], m.elements[0]) - a + 4 * Math.PI) % (2 * Math.PI);
    assert.ok(step > 0 && step < Math.PI / 4, `${frame} at ${fps} fps: ${step}`);
  }
  q.spin(NaN, NaN); assert.ok(!at().includes('NaN'));
});

test('a clip carries the class it was flown on, when its log has one', () => {
  const of = (quad) => readPack(packText([{ ...clip(LESSONS[0]), quad }])).clips[0].frame;
  assert.deepEqual([of('whoop75'), of('whoop65'), of(undefined), of('x')], [75, 65, 0, 0]);
});
