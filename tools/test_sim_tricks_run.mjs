// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The freestyle run (sim-tricks.js RUN_S, beginRun): 60 s of sim time from
// takeoff, its counts started over; each trick pays three times a run
// (100, 75, 50 %), a Powerloop chain's loops count as repeats, Proximity
// pays once a surface, back to back halves a trick only inside one combo,
// an Orbit or Trippy round no object scores nothing. The run's best and its
// medal are kept per board key; a medal is never taken away.
// Tricks here are awarded through the test hook (_award), as the detector
// would call them; the flights that call them are in test_sim_tricks.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTricks, RUN_S, RUN_CLOSE_S, COMBO_WINDOW_S, STORE_VER, TRICKS_KEY, scoreTrick, varietyMul, proxFace,
  loadStore, saveStore, normalizeStore, runBest, recordRun, medalFor, recordMedal, makeDetector, resetDetector,
} from '../sim-tricks.js';

function memStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    keys: () => [...m.keys()],
  };
}

function mk(map, storage) {
  const tr = createTricks({ document: null, storage: storage || memStore(), muted: () => true, now: () => 1 });
  tr.setActive(true, map || 'rig');
  return tr;
}

// Plays a list of tricks [{ t, e, ...flags }] (t: seconds from takeoff) as
// one run from takeoff, then runs the clock to RUN_S; returns the result.
function playRun(events, opts) {
  const o = opts || {};
  const tr = o.tricks || mk(o.map || 'rig');
  tr.beginRun(o.key || 'rig.test');
  let t = 0;
  for (const ev of events) {
    const { t: at, e, ...flags } = ev;
    tr._award(e, { ...flags, dt: at - t });
    t = at;
  }
  if (tr.runState() === 'running') tr.step(null, RUN_S - t + 0.01);
  return { tr, result: tr.runResult() };
}

// The medal routes of the design report (notes/freestyle-board, section 6),
// as 60 s run totals on the indoor points column. The chains' gaps are the
// flown ones (Orbit then Yaw Spin 1.62 s, Yaw Spin then Proximity 1.94 s).
const chain = (k0, kind, period, n, faceBase = 0) => Array.from({ length: n }, (_, k) => {
  const b = k0 + k * period;
  const f = (i) => 'x+' + (faceBase + i);
  if (kind === 'yp') return [{ e: 'yawspin', t: b }, { e: 'prox', t: b + 1.94, face: f(k) }];
  if (kind === 'oyp') return [{ e: 'orbit', t: b + 4.52, pole: 1 }, { e: 'yawspin', t: b + 6.14 }, { e: 'prox', t: b + 8.08, face: f(k) }];
  if (kind === 'cyp') return [{ e: 'cradle', t: b + 5 }, { e: 'yawspin', t: b + 6.62 }, { e: 'prox', t: b + 8.56, face: f(k) }];
  if (kind === 'pyp') {
    return [{ e: 'prox', t: b, face: f(2 * k) }, { e: 'yawspin', t: b + 1.62 }, { e: 'prox', t: b + 3.56, face: f(2 * k + 1) }];
  }
  return [];
}).flat();
const byT = (a) => a.sort((x, y) => x.t - y.t);

test('the medal routes score their designed 60 s totals (bronze 200, silver 500, gold 1,300 / House 1,100)', () => {
  const routes = [
    ['a Yaw Spin and a Proximity, not chained', [{ e: 'yawspin', t: 10 }, { e: 'prox', t: 25, face: 'x+1' }], 226],
    ['Yaw, Prox, Yaw, Prox, 15 s apart', [{ e: 'yawspin', t: 8 }, { e: 'prox', t: 23, face: 'x+1' }, { e: 'yawspin', t: 38 }, { e: 'prox', t: 53, face: 'x+2' }], 400],
    ['three lone Yaw Spins (back to back only inside a combo)', [{ e: 'yawspin', t: 10 }, { e: 'yawspin', t: 25 }, { e: 'yawspin', t: 40 }], 170],
    ['one Yaw Spin then Proximity chain', chain(10, 'yp', 15, 1), 302],
    ['Yaw Spin then Proximity, twice', chain(10, 'yp', 15, 2), 534],
    ['Yaw Spin then Proximity, three times', chain(8, 'yp', 15, 3), 691],
    ['Proximity, Yaw Spin, Proximity, twice', chain(8, 'pyp', 20, 2), 661],
    ['one Orbit (round a post) chain', chain(0, 'oyp', 20, 1), 575],
    ['one Cradle chain', chain(0, 'cyp', 20, 1), 601],
    ['two Orbit chains', chain(0, 'oyp', 20, 2), 1020],
    ['three Orbit chains', chain(0, 'oyp', 20, 3), 1326],
    ['three Cradle chains', chain(0, 'cyp', 20, 3), 1392],
    ['Cradle, Orbit, Cradle chains', [...chain(0, 'cyp', 20, 1), ...chain(20, 'oyp', 20, 1, 1), ...chain(40, 'cyp', 20, 1, 2)], 1441],
    ['two Orbit chains and a Cradle chain (the Rig: three walls)', [...chain(0, 'oyp', 20, 2), ...chain(40, 'cyp', 20, 1, 2)], 1420],
    ['four alternating Orbit and Cradle chains', byT([...chain(0, 'oyp', 30, 2), ...chain(15, 'cyp', 30, 2, 2)]), 1543],
    ['six alternating Proximity and Yaw Spins in one combo (House, no post)',
      [0, 1, 2, 3, 4, 5].map((k) => (k % 2 ? { e: 'yawspin', t: 10 + k * 1.9 } : { e: 'prox', t: 10 + k * 1.9, face: 'x+' + k })), 1014],
    // 1,136 until the Building Dive left Acro (2026-12-24): the dives pay nothing.
    ['two Dive chains + Yaw Spin then Proximity (House yard)', [
      { e: 'dive', t: 5 }, { e: 'yawspin', t: 6.9 }, { e: 'prox', t: 8.84, face: 'x+1' },
      { e: 'dive', t: 25 }, { e: 'yawspin', t: 26.9 }, { e: 'prox', t: 28.84, face: 'x+2' },
      { e: 'yawspin', t: 45 }, { e: 'prox', t: 46.94, face: 'x+3' }], 691],
    ['two Cradle chains + Yaw Spin then Proximity (House, one post)', [...chain(0, 'cyp', 20, 2), ...chain(45, 'yp', 15, 1, 5)], 1231],
  ];
  for (const [name, ev, want] of routes) {
    const { result } = playRun(ev);
    assert.equal(result.score, want, name);
    assert.equal(result.end, 'time', name);
  }
});

test('an Orbit with no object scores nothing and counts as nothing; round an object (a post or any box it circles) it scores', () => {
  const none = playRun([{ e: 'orbit', t: 4.5 }, { e: 'yawspin', t: 6.1 }, { e: 'prox', t: 8.1, face: 'x+1' }]).result.score;
  assert.equal(none, 302, 'the open-air Orbit is called, not scored: the Yaw Spin and Proximity chain alone');
  const round = playRun([{ e: 'orbit', t: 4.5, obj: 1 }, { e: 'yawspin', t: 6.1 }, { e: 'prox', t: 8.1, face: 'x+1' }]).result.score;
  assert.equal(round, 550);
  const post = playRun([{ e: 'orbit', t: 4.5, pole: 1 }, { e: 'yawspin', t: 6.1 }, { e: 'prox', t: 8.1, face: 'x+1' }]).result.score;
  assert.equal(post, 575, 'a post at the centre still earns the bonus');
  // Not a repeat: three open-air Orbits, then one round a post pays in full.
  const tr = mk('depot');
  tr.beginRun('depot.k');
  for (let i = 0; i < 3; i++) assert.equal(tr._award('orbit', { dt: 5 }), 0);
  const got = tr._award('orbit', { dt: 5, obj: 1 });
  assert.equal(got, scoreTrick('orbit', 0, 1, 1, { indoor: true, streak: 1 }));
  // The Trippy the same.
  assert.equal(tr._award('trippy', { dt: 5 }), 0);
  assert.ok(tr._award('trippy', { dt: 5, obj: 1 }) > 0);
});

test('each trick pays three times a run (100, 75, 50 %), then nothing; the counts start over with each run', () => {
  const tr = mk('rig');
  tr.beginRun('rig.k');
  const pays = [0, 1, 2, 3].map(() => tr._award('flip', { dt: 4 }));
  const base = scoreTrick('flip', 0, 1, 1, { indoor: true, streak: 1 });
  assert.equal(pays[0], base);
  assert.ok(pays[1] > 0 && pays[2] > 0 && pays[1] < pays[0] && pays[2] < pays[1], pays.join(','));
  assert.equal(pays[3], 0, 'a fourth pays nothing');
  tr.endRun('respawn');
  tr.runReady();
  tr.beginRun('rig.k');
  assert.ok(tr._award('flip', { dt: 4 }) >= base, 'a new run: the first Flip pays in full');
});

test('a Powerloop chain: each loop counts as one more Powerloop, so a chain pays at most what three would (2.25x)', () => {
  const tr = mk('depot');
  tr.beginRun('depot.k');
  const p22 = tr._award('powerloop', { loops: 22, dt: 2 });
  const max = scoreTrick('powerloop', 0, 1, 1, { indoor: true, streak: 1, bonus: varietyMul(0) + varietyMul(1) + varietyMul(2) });
  assert.equal(p22, max, '22 loops pay 100 + 75 + 50 %');
  assert.ok(p22 < 500, 'not 22 x 200: ' + p22);
  assert.equal(tr._award('powerloop', { loops: 2, dt: 4 }), 0, 'the run has had its three');
  // Two loops, then one more: 100 + 75, then 50.
  const t2 = mk('depot');
  t2.beginRun('depot.k');
  const two = t2._award('powerloop', { loops: 2, dt: 2 });
  assert.equal(two, scoreTrick('powerloop', 0, 1, 1, { indoor: true, streak: 1, bonus: 1.75 }));
  const one = t2._award('powerloop', { loops: 1, dt: 4 });
  assert.ok(one > 0 && one < two, 'the third loop of the run at 50 %: ' + one);
});

test('Proximity pays once a surface (stacked boxes in one wall are one surface); the same wall again is called, scores nothing', () => {
  const WS = 3.5;
  // Two boxes stacked in one wall (face at x = 2 m), a third wall at z = 4 m.
  const low = { min: { x: 2 * WS, y: 0, z: -3 * WS }, max: { x: 3 * WS, y: 1.5 * WS, z: 3 * WS } };
  const high = { min: { x: 2 * WS, y: 1.5 * WS, z: -3 * WS }, max: { x: 2.6 * WS, y: 3 * WS, z: 3 * WS } };
  const side = { min: { x: -3 * WS, y: 0, z: 4 * WS }, max: { x: 3 * WS, y: 3 * WS, z: 5 * WS } };
  const cols = [low, high, side];
  const a = proxFace(cols, 0, 1.7 * WS, 1.0 * WS, 0, WS);
  const b = proxFace(cols, 1, 1.7 * WS, 2.2 * WS, 1 * WS, WS);
  const c = proxFace(cols, 2, 0, 1.0 * WS, 3.7 * WS, WS);
  assert.equal(a, b, 'one wall: ' + a + ' / ' + b);
  assert.notEqual(a, c);
  assert.equal(proxFace(cols, -1, 0, 0, 0, WS), '');
  // Posts in a row, 1 m apart, one plane: one surface each.
  const post = (z) => ({ min: { x: 2 * WS, y: 0, z: z * WS }, max: { x: 2.3 * WS, y: 3 * WS, z: (z + 0.3) * WS } });
  const row = [post(0), post(1.3), post(2.6)];
  const keys = row.map((_, i) => proxFace(row, i, 1.7 * WS, 1 * WS, (i * 1.3 + 0.15) * WS, WS));
  assert.equal(new Set(keys).size, 3, 'posts apart: ' + keys.join(' '));
  // Boxes stacked in one wall, their faces a hair either side of a rounding
  // edge (2.45 m): one surface.
  const w1 = { min: { x: 2.449 * WS, y: 0, z: 0 }, max: { x: 3 * WS, y: 1 * WS, z: 2 * WS } };
  const w2 = { min: { x: 2.4501 * WS, y: 1 * WS, z: 0 }, max: { x: 3 * WS, y: 2 * WS, z: 2 * WS } };
  const w = [w1, w2];
  assert.equal(proxFace(w, 0, 2 * WS, 0.5 * WS, 1 * WS, WS), proxFace(w, 1, 2 * WS, 1.5 * WS, 1 * WS, WS), 'one wall across the edge');
  // A face 0.3 m back from the one below it: another surface.
  const w3 = { min: { x: 2.75 * WS, y: 2 * WS, z: 0 }, max: { x: 3 * WS, y: 3 * WS, z: 2 * WS } };
  const ws3 = [w1, w2, w3];
  assert.notEqual(proxFace(ws3, 2, 2 * WS, 2.5 * WS, 1 * WS, WS), proxFace(ws3, 0, 2 * WS, 0.5 * WS, 1 * WS, WS));
  // The same box, the same surface, whichever box was asked first.
  const fresh = [w1, w2].slice();
  const k1 = proxFace(fresh, 1, 2 * WS, 1.5 * WS, 1 * WS, WS);
  assert.equal(proxFace(fresh, 0, 2 * WS, 0.5 * WS, 1 * WS, WS), k1);
  const tr = mk('house');
  tr.beginRun('house.k');
  assert.ok(tr._award('prox', { face: a, dt: 3 }) > 0);
  assert.equal(tr._award('prox', { face: b, dt: 3 }), 0, 'the same wall');
  assert.ok(tr._award('prox', { face: c, dt: 3 }) > 0, 'another wall');
  // The same wall counted as nothing: a third new wall still pays (50 %),
  // a fourth is the run's fourth Proximity and pays nothing.
  assert.ok(tr._award('prox', { face: 'z+99', dt: 3 }) > 0, 'the third paid Proximity');
  assert.equal(tr._award('prox', { face: 'z-98', dt: 3 }), 0, 'the fourth');
});

test('Proximity on a solid gate: its face is named by its gate and plane, so the same side flown past again is the same wall; faces a few cm apart (voxel cells) are one surface', () => {
  const WS = 3.5;
  // Two boxes of one gate's side, one plane (x = 2.05 m), and a map wall.
  const g1 = { min: { x: 2 * WS, y: 0, z: 0 }, max: { x: 2.05 * WS, y: 0.5 * WS, z: 0.05 * WS }, _tag: 'gate' };
  const g2 = { min: { x: 2 * WS, y: 0.5 * WS, z: 0 }, max: { x: 2.05 * WS, y: 1 * WS, z: 0.05 * WS }, _tag: 'gate' };
  const wall = { min: { x: 2 * WS, y: 0, z: 2 * WS }, max: { x: 2.05 * WS, y: 3 * WS, z: 4 * WS } };
  const cols = [g1, g2, wall];
  const k1 = proxFace(cols, 0, 2.3 * WS, 0.2 * WS, 0.02 * WS, WS);
  const k2 = proxFace(cols, 1, 2.3 * WS, 0.8 * WS, 0.02 * WS, WS);
  const kw = proxFace(cols, 2, 2.3 * WS, 1 * WS, 3 * WS, WS);
  assert.ok(k1 && k1[0] === 'g', 'a gate face: ' + k1);
  assert.equal(k1, k2, 'one gate side');
  assert.notEqual(k1, kw, 'never a map wall');
  assert.notEqual(proxFace(cols, 0, 1.7 * WS, 0.2 * WS, 0.02 * WS, WS), k1, 'its other side');
  // Another gate on the same plane, apart: another wall.
  const g3 = { min: { x: 2 * WS, y: 0, z: 1 * WS }, max: { x: 2.05 * WS, y: 0.5 * WS, z: 1.05 * WS }, _tag: 'gate' };
  const cols3 = [g1, g2, wall, g3];
  assert.equal(proxFace(cols3, 1, 2.3 * WS, 0.8 * WS, 0.02 * WS, WS), k2, 'its first gate as before');
  const k3 = proxFace(cols3, 3, 2.3 * WS, 0.2 * WS, 1.02 * WS, WS);
  assert.ok(k3 && k3[0] === 'g' && k3 !== k1, 'another gate, same plane: ' + k3 + ' vs ' + k1);
  const tr = mk('rig');
  tr.beginRun('rig.k');
  assert.ok(tr._award('prox', { face: k1, dt: 3 }) > 0);
  assert.equal(tr._award('prox', { face: k2, dt: 3 }), 0, 'the same gate side again');
  // Cells of one wall a few cm apart (the City tunnel: 3.8 cm), one plane:
  // one surface; 7 cm apart: two.
  const cell = (x0) => ({ min: { x: x0 * WS, y: 0, z: 2 * WS }, max: { x: (x0 + 0.3) * WS, y: 1 * WS, z: 2.3 * WS } });
  const near = [cell(0), cell(0.338)];
  assert.equal(proxFace(near, 0, 0.15 * WS, 0.5 * WS, 1.7 * WS, WS), proxFace(near, 1, 0.49 * WS, 0.5 * WS, 1.7 * WS, WS), '3.8 cm apart');
  const far = [cell(0), cell(0.37)];
  assert.notEqual(proxFace(far, 0, 0.15 * WS, 0.5 * WS, 1.7 * WS, WS), proxFace(far, 1, 0.52 * WS, 0.5 * WS, 1.7 * WS, WS), '7 cm apart');
});

test('Proximity on two builder gates of one height and size (sim.html addGate: 28 overlapping boxes a ring): each gate top is a wall of its own, one gate top again the same', () => {
  const WS = 3.5;
  // addGate's solid ring, verbatim but for addCollider (a centre and size).
  const ring = (cols, x, y, z, size, rot) => {
    const cosR = Math.cos(rot), sinR = Math.sin(rot), segs = 28;
    const spacing = 2 * Math.PI * size / segs, bs = Math.max(spacing * 1.5, size * 0.07 * 4);
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * Math.PI * 2, lx = size * Math.cos(t), ly = size * Math.sin(t);
      const cx = x + lx * cosR, cy = y + ly - bs / 2, cz = z - lx * sinR;
      cols.push({ min: { x: cx - bs / 2, y: cy - bs / 2, z: cz - bs / 2 }, max: { x: cx + bs / 2, y: cy + bs / 2, z: cz + bs / 2 }, _tag: 'gate' });
    }
  };
  const cols = [{ min: { x: -20 * WS, y: -1 * WS, z: -20 * WS }, max: { x: 20 * WS, y: 0, z: 20 * WS } }];
  // The builder's indoor defaults: y 2.3, size 1.8, ry 0; 11 m apart.
  ring(cols, -5.5 * WS, 2.3 * WS, 5.5 * WS, 1.8 * WS, 0);
  ring(cols, -4.5 * WS, 2.3 * WS, -5.5 * WS, 1.8 * WS, 0);
  const top = (g) => 1 + g * 28 + 7; // box 7: the top of the ring
  const over = (i) => { const b = cols[i]; return [(b.min.x + b.max.x) / 2, b.max.y + 0.15 * WS, (b.min.z + b.max.z) / 2]; };
  const kA = proxFace(cols, top(0), ...over(top(0)), WS);
  const kB = proxFace(cols, top(1), ...over(top(1)), WS);
  assert.ok(kA && kA[0] === 'g' && kA.includes('y+'), 'a gate top: ' + kA);
  assert.notEqual(kA, kB, 'two gates, one height and size');
  assert.equal(proxFace(cols, top(0), ...over(top(0)), WS), kA, 'one gate top again');
  // Each ring's 28 boxes are one gate: its x side keys share the gate.
  const gate = (k) => k.slice(0, k.search(/[xyz]/));
  const side0 = proxFace(cols, 1, cols[1].max.x + 0.1 * WS, (cols[1].min.y + cols[1].max.y) / 2, 5.5 * WS, WS);
  assert.equal(gate(side0), gate(kA), 'box 0 and box 7: one gate');
  assert.notEqual(gate(side0), gate(kB));
  const tr = mk('rig');
  tr.beginRun('rig.k');
  assert.ok(tr._award('prox', { face: kA, dt: 3 }) > 0);
  assert.ok(tr._award('prox', { face: kB, dt: 3 }) > 0, 'the second gate pays');
  assert.equal(tr._award('prox', { face: kA, dt: 3 }), 0, 'the first gate top again');
});

test('back to back halves a trick only inside one combo: lone repeats pay 100 / 75 / 50 %, chained repeats are halved and bank', () => {
  const tr = mk('rig');
  tr.beginRun('rig.k');
  const a = tr._award('yawspin', { dt: 5 });
  const b = tr._award('yawspin', { dt: 10 });
  assert.ok(b > a * 0.7 && b < a, 'a lone repeat pays 75 %, not halved: ' + a + ' / ' + b);
  const c = tr._award('yawspin', { dt: 1 });
  assert.ok(c > 0 && c < b, 'chained straight after: halved');
  assert.equal(tr.comboN(), 0, 'and banked');
});

test('the run: 60 s of sim time from beginRun; a live combo banks at its value at the time; a trick after is called, scores nothing', () => {
  const tr = mk('depot');
  assert.equal(tr.runState(), 'idle');
  assert.equal(tr.beginRun('depot.abc.65.angle'), true);
  assert.equal(tr.beginRun('depot.abc.65.angle'), false, 'one at a time');
  tr._award('yawspin', { dt: 58 });
  tr._award('flip', { dt: 1.5 });
  const live = tr.comboPoints();
  assert.ok(live > 0);
  assert.equal(tr.runScore(), live, 'the live combo counts in the run score');
  assert.ok(Math.abs(tr.runLeft() - (RUN_S - 59.5)) < 1e-9);
  // Time, inside the combo window: it banks at its value.
  tr._award('roll', { dt: 0.6 });
  assert.equal(tr.runState(), 'done');
  const r = tr.runResult();
  assert.equal(r.end, 'time');
  assert.equal(r.score, live);
  assert.equal(tr._award('roll', { dt: 0.1 }), 0, 'after the time: called only');
  assert.equal(tr.runScore(), live);
  assert.equal(r.isBest, true);
  assert.equal(r.best, live);
  assert.equal(tr.runBest('depot.abc.65.angle'), live);
  // Not again until the page says it is ready (landed or disarmed).
  assert.equal(tr.beginRun('depot.abc.65.angle'), false);
  assert.equal(tr.runReady(), 'idle');
  assert.equal(tr.beginRun('depot.abc.65.angle'), true);
});

test('the run on the sim clock: the wall clock moving on (a pause, the menu) neither ends the run nor a combo', () => {
  const clock = { t: 1 };
  const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock.t });
  tr.setActive(true, 'rig');
  tr.beginRun('rig.k');
  tr._award('flip', { dt: 10 });
  clock.t += 600;
  tr.frame();
  assert.equal(tr.runState(), 'running');
  assert.equal(tr.comboN(), 1);
  tr._award('roll', { dt: 1 });
  assert.equal(tr.comboN(), 2, 'still one combo');
  const live = tr.comboPoints();
  assert.equal(tr.runScore(), live);
  // The sim clock past the combo window: it banks, into the run.
  tr.step(null, COMBO_WINDOW_S + 0.1);
  assert.equal(tr.comboN(), 0, 'banked on the sim clock');
  assert.equal(tr.session(), live);
  assert.equal(tr.runScore(), live, 'into the run');
  assert.equal(tr.runState(), 'running');
});

test('early ends: a respawn (noteReset) ends the run with its score; a crash banks the combo and the run goes on; a map change or leaving freestyle voids it', () => {
  const tr = mk('rig');
  tr.beginRun('rig.k');
  tr._award('flip', { dt: 3 });
  const pts = tr.comboPoints();
  assert.equal(tr.noteCrash(), pts, 'the crash banks the combo');
  assert.equal(tr.runState(), 'running', 'the run goes on');
  tr._award('roll', { dt: 3 });
  tr.noteReset();
  assert.equal(tr.runState(), 'done');
  assert.equal(tr.runResult().end, 'respawn');
  assert.ok(tr.runResult().score > pts);
  tr.runReady();
  tr.beginRun('rig.k');
  tr._award('flip', { dt: 3 });
  tr._award('roll', { dt: 0.5 });
  const live = tr.comboPoints() + tr.session();
  tr.setMap('depot');
  assert.equal(tr.runState(), 'idle', 'a map change voids it');
  assert.equal(tr.runResult(), null);
  assert.equal(tr.bestFor('rig').bestSession, live, 'the live combo still banks to the session');
  tr.beginRun('depot.k');
  tr._award('flip', { dt: 3 });
  tr.voidRun('class');
  assert.equal(tr.runState(), 'idle');
  assert.equal(tr.runBest('depot.k'), 0, 'a void run keeps no best');
  tr.beginRun('depot.k');
  tr._award('flip', { dt: 3 });
  tr.setActive(false);
  assert.equal(tr.runState(), 'idle', 'leaving freestyle voids it');
});

test('run bests and medals per board key: a best is written at the run\'s end only; a medal is never lowered and survives a store version bump', () => {
  const storage = memStore();
  const tr = mk('house', storage);
  tr.beginRun('house.g1.75.angle');
  tr._award('yawspin', { dt: 3 });
  const mid = JSON.parse(storage.getItem(TRICKS_KEY) || '{}');
  assert.equal((mid.runs || {})['house.g1.75.angle'] || 0, 0, 'nothing written mid-run');
  tr.endRun('respawn');
  const saved = JSON.parse(storage.getItem(TRICKS_KEY));
  assert.equal(saved.v, STORE_VER);
  assert.ok(saved.runs['house.g1.75.angle'] > 0);
  assert.equal(tr.recordMedal('house.g1.75.angle', 2), true);
  assert.equal(tr.recordMedal('house.g1.75.angle', 1), false, 'never lowered');
  assert.equal(tr.medalFor('house.g1.75.angle'), 2);
  assert.equal(loadStore(storage).medals['house.g1.75.angle'], 2);
  // An older store version: bests and run bests go, medals stay.
  const old = normalizeStore({ ...JSON.parse(storage.getItem(TRICKS_KEY)), v: STORE_VER - 1 });
  assert.equal(runBest(old, 'house.g1.75.angle'), 0);
  assert.equal(medalFor(old, 'house.g1.75.angle'), 2);
  // Keys: letters, digits, dot, dash, underscore; junk refused.
  const st = normalizeStore(null);
  assert.equal(recordRun(st, 'a b', 5), false);
  assert.equal(recordMedal(st, 'ok.key', 4), false);
  assert.equal(recordMedal(st, 'ok.key', 3), true);
});

test('outside a run nothing changes: without beginRun the session scores as before (the page before the run lands)', () => {
  const tr = mk('rig');
  assert.ok(tr._award('flip', { dt: 3 }) > 0);
  assert.equal(tr.runState(), 'idle');
  tr.noteCrash();
  assert.ok(tr.session() > 0, 'banked to the session');
  assert.equal(tr.runScore(), 0, 'not to a run');
  tr.step(null, RUN_S + 1);
  assert.equal(tr.runResult(), null, 'no run to end');
});

test('the time with a call waiting: a trick flown before it is called and scores; one flown after scores nothing; the run ends once none waits, or RUN_CLOSE_S on', () => {
  const tr = mk('rig');
  tr.beginRun('rig.k');
  tr._award('yawspin', { dt: 50 });
  tr.step(null, 10);
  const banked = tr.runScore();
  assert.ok(banked > 0);
  tr.runReady();
  // A call waiting at the time (a Powerloop for its next loop: _pend).
  const t2 = mk('rig');
  t2.beginRun('rig.k2');
  t2._award('yawspin', { dt: 50 });
  t2._pend(true);
  t2.step(null, 10);
  assert.equal(t2.runState(), 'running', 'past the time, a call waiting');
  assert.equal(t2.runLeft(), 0);
  assert.equal(t2._award('roll', { dt: 0.1, late: 1 }), 0, 'flown after the time: called only');
  const got = t2._award('flip', { dt: 0.1 });
  assert.ok(got > 0, 'flown before it: scores');
  const live = t2.runScore();
  t2._pend(false);
  t2.step(null, 0.004);
  assert.equal(t2.runState(), 'done', 'none waiting: ended');
  const r = t2.runResult();
  assert.equal(r.end, 'time');
  assert.equal(r.t, RUN_S);
  assert.equal(r.score, live);
  // A call that never comes: ended RUN_CLOSE_S after the time.
  const t3 = mk('rig');
  t3.beginRun('rig.k3');
  t3._pend(true);
  t3.step(null, RUN_S + 0.1);
  assert.equal(t3.runState(), 'running');
  t3.step(null, RUN_CLOSE_S - 0.2);
  assert.equal(t3.runState(), 'running');
  t3.step(null, 0.2);
  assert.equal(t3.runState(), 'done');
  // A respawn or P past the time ends it by the time.
  const t4 = mk('rig');
  t4.beginRun('rig.k4');
  t4._pend(true);
  t4.step(null, RUN_S + 0.5);
  t4.noteReset();
  assert.equal(t4.runResult().end, 'time');
});

test('past the time with a call waiting, a map change, leaving freestyle or a void ends the run by the time, its score kept; before the time they void it', () => {
  // The close held open (_pend), a combo live: each action ends it 'time'.
  const close = (what, fn) => {
    const tr = mk('rig');
    tr.beginRun('rig.angle');
    tr._award('yawspin', { dt: 50 });
    tr._pend(true);
    tr.step(null, 10);
    assert.equal(tr.runState(), 'running', what + ': in the close');
    const live = tr.runScore();
    assert.ok(live > 0);
    fn(tr);
    const r = tr.runResult();
    assert.ok(r, what + ': a result');
    assert.equal(r.end, 'time', what);
    assert.equal(r.key, 'rig.angle', what);
    assert.equal(r.score, live, what + ': the score kept');
    assert.equal(tr.runBest('rig.angle'), live, what + ': the best');
  };
  close('another map', (tr) => tr.setMap('house'));
  close('leaving freestyle', (tr) => tr.setActive(false));
  close('a track', (tr) => assert.equal(tr.voidRun('track'), false, 'not voided'));
  close('a build', (tr) => assert.equal(tr.voidRun('build'), false, 'not voided'));
  // Before the time each voids it.
  const before = (what, fn) => {
    const tr = mk('rig');
    tr.beginRun('rig.angle');
    tr._award('yawspin', { dt: 2 });
    tr._pend(true);
    fn(tr);
    assert.equal(tr.runResult(), null, what + ': voided');
    assert.notEqual(tr.runState(), 'running', what);
    tr.step(null, RUN_S + RUN_CLOSE_S + 1);
    assert.equal(tr.runResult(), null, what);
    assert.equal(tr.runBest('rig.angle'), 0, what + ': no best');
  };
  before('another map', (tr) => tr.setMap('house'));
  before('leaving freestyle', (tr) => tr.setActive(false));
  before('a build', (tr) => assert.equal(tr.voidRun('build'), true));
});

test('two tabs: the end of a run reads the best the other tab saved first, so no NEW BEST under a higher one', () => {
  const storage = memStore();
  const b = mk('rig', storage);
  b.beginRun('rig.k');
  b._award('yawspin', { dt: 2 });
  b.endRun('respawn');
  const old = b.runBest('rig.k');
  b.runReady();
  // b's second run: its combo banks (and saves) before the other tab saves.
  b.beginRun('rig.k');
  b._award('flip', { dt: 1 });
  b._award('roll', { dt: 1 });
  b.step(null, COMBO_WINDOW_S + 1);
  const mine = b.runScore();
  assert.ok(mine > old, 'a best of its own: ' + mine + ' over ' + old);
  // The other tab, loaded now, flies a higher run on the same board.
  const a = mk('rig', storage);
  a.beginRun('rig.k');
  for (const e of ['flip', 'roll', 'yawspin', 'flip', 'roll']) a._award(e, { dt: 1 });
  a.endRun('respawn');
  const high = a.runBest('rig.k');
  assert.ok(high > mine, 'the other tab higher: ' + high + ' over ' + mine);
  // b ends with nothing live: its result is against the other tab's best.
  const r = b.endRun('respawn');
  assert.equal(r.score, mine);
  assert.equal(r.isBest, false, 'not a new best');
  assert.equal(r.best, high);
  assert.equal(r.prevBest, high);
  assert.equal(loadStore(storage).runs['rig.k'], high, 'the stored best');
  // A real new best still is one, and is saved.
  const c = mk('rig', storage);
  c.beginRun('rig.k');
  for (const e of ['flip', 'roll', 'yawspin', 'prox', 'flip', 'roll', 'yawspin']) c._award(e, { dt: 1, face: 'x+1' });
  const r2 = c.endRun('respawn');
  assert.ok(r2.score > high);
  assert.equal(r2.isBest, true);
  assert.equal(r2.prevBest, high);
  assert.equal(loadStore(storage).runs['rig.k'], r2.score);
});

test('a board key the store would not keep starts no run; a debug pop voids a run, its made-up combo never a best', () => {
  const tr = mk('rig');
  assert.equal(tr.beginRun('a b'), false, 'a space');
  assert.equal(tr.beginRun('x'.repeat(81)), false, 'too long');
  assert.equal(tr.runState(), 'idle');
  assert.equal(tr.beginRun('rig.ok'), true);
  tr._award('flip', { dt: 2 });
  tr.debugPop('Side Loop');
  assert.equal(tr.runState(), 'idle', 'voided');
  tr.step(null, RUN_S + 1);
  assert.equal(tr.runResult(), null);
  assert.equal(tr.runBest('rig.ok'), 0, 'no 1,250 best');
});

test('two tabs: a save keeps the other tab\'s run bests, medals and map bests (the higher of each)', () => {
  const storage = memStore();
  const a = mk('rig', storage);
  const b = mk('rig', storage);
  a.beginRun('rig.a');
  a._award('yawspin', { dt: 2 });
  a.endRun('respawn');
  const best = a.runBest('rig.a');
  assert.ok(best > 0);
  assert.equal(a.recordMedal('m.rig.angle', 2), true);
  // b loaded before a saved: its own store has none of that. A trick of its
  // own saves.
  assert.equal(b.runBest('rig.a'), 0);
  b._award('flip', { dt: 1 });
  const disk = loadStore(storage);
  assert.equal(disk.runs['rig.a'], best, 'a\'s run best kept');
  assert.equal(disk.medals['m.rig.angle'], 2, 'a\'s medal kept');
  assert.equal(b.runBest('rig.a'), best, 'and b knows it now');
  assert.equal(b.medalFor('m.rig.angle'), 2);
  // Never lowered by the merge.
  assert.equal(b.recordMedal('m.rig.angle', 3), true);
  a._award('roll', { dt: 1 });
  assert.equal(loadStore(storage).medals['m.rig.angle'], 3);
  // A store that will not parse: saved over, nothing thrown.
  storage.setItem(TRICKS_KEY, '{nope');
  assert.equal(saveStore(normalizeStore(null), storage), true);
});

test('stale flags: a reset clears a segment\'s sloppy and bump (Proximity and Dive set their own)', () => {
  const d = makeDetector();
  resetDetector(d, null);
  d.lastSloppy = 1;
  d.lastBump = 1;
  resetDetector(d, null);
  assert.equal(d.lastSloppy, 0);
  assert.equal(d.lastBump, 0);
});

// Free Fly (sim.html flyDoor): the tricks called by name, and nothing kept.
for (const mode of ['acro', 'angle']) {
  test(`setNamesOnly, ${mode}: names, no points, no combo, no run, nothing stored`, () => {
    const storage = memStore();
    const tr = mk('rig', storage);
    const before = storage.keys().map((k) => storage.getItem(k)).join();
    tr.setAngleMode(mode === 'angle');
    tr.setNamesOnly(mode);
    for (const [id, name] of [['roll', 'Roll'], ['roll', 'Roll'], ['powerloop', 'Powerloop'], ['prox', 'Proximity'], ['orbit', 'Orbit']]) {
      assert.equal(tr._award(id, { dt: 2, face: 'x+1' }), 0);
      assert.ok(tr.popQueue().some((p) => p.includes(name)), `${id}: ${tr.popQueue()}`);
      assert.ok(!/[+\d]|SAME|NO OBJECT/.test(tr.popQueue().join()), 'a name and no more: ' + tr.popQueue());
    }
    assert.deepEqual([tr.comboPoints(), tr.comboN(), tr.session(), tr.runScore(), tr.runHudLine()], [0, 0, 0, 0, '']);
    assert.equal(tr.beginRun('rig.g.c.bf.acro'), false, 'no run begins');
    tr.step(null, RUN_S + 1); tr.noteReset(); tr.noteCrash();
    assert.equal(tr.runResult(), null);
    assert.equal(storage.keys().map((k) => storage.getItem(k)).join(), before, 'the store as it was');
  });
}

test('setNamesOnly off again: the next run scores as one never through Free Fly', () => {
  const fly = [{ t: 2, e: 'roll' }, { t: 5, e: 'powerloop' }, { t: 9, e: 'yawspin' }];
  const tr = mk('rig');
  tr.setNamesOnly('acro');
  tr._award('roll', { dt: 1 }); tr._award('powerloop', { dt: 1 });
  tr.setNamesOnly('');
  assert.equal(tr.runState(), 'idle');
  const { result } = playRun(fly, { tricks: tr });
  assert.ok(result.score > 0);
  assert.equal(result.score, playRun(fly).result.score);
});

test('setNamesOnly with a run flying: that run is void, its live combo banked as on leaving', () => {
  const tr = mk('rig');
  tr.beginRun('rig.test'); tr._award('roll', { dt: 1 });
  tr.setNamesOnly('acro');
  assert.deepEqual([tr.runResult(), tr.comboN()], [null, 0]);
  tr.setNamesOnly(''); tr.setNamesOnly('');
  assert.equal(tr.runState(), 'idle');
});
