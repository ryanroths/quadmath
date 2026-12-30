// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Angle line (sim-angle-line.js; owner rulings 2026-12-10, round 4:
// notes/freestyle-board/angle-touch/round4-report.md, ledger/CHANGES.md).
// What an Angle run on the bf core scores: Gap (Thread), Under, Close Pass
// (Skim), Slide, Perch and Orbit, and of the old tricks only the Yaw Spin
// (once a run), the Cradle and the Dive. Node only.
//
// The ledger is checked two ways on the Playground's real colliders and gap
// volumes (buildMap), positions scripted (no flight physics), as the round-4
// kinematic checks flew it (round4/ledger/neg/kin.mjs): createAngleLine alone
// (mk), and through createTricks' own step (the detector finds the gaps). The
// expected numbers are the round-4 outputs (out/neg4 R_kin_v0, R_kin_f3,
// A_kin), which the port reproduced row for row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../sim-maps.js';
import { PLAYGROUND } from '../sim-playground.js';
import { HOUSE_YARD } from '../sim-house-yard.js';
import { freestyleStart } from '../sim-tracks.js';
import * as T from '../sim-tricks.js';
import * as L from '../sim-angle-line.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ws = 3.5, dt = 0.004;

// buildMap draws its decals on a canvas: a stand-in document for the build only.
const hadDoc = 'document' in globalThis;
if (!hadDoc) {
  globalThis.document = {
    createElement: () => {
      const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
}
const PG = buildMap(THREE, 'playground');
// The other maps, for the misfire checks (round4-report.md: Rig orbit, Warehouse faces, House ceiling, Bando roof).
const MAPS = { playground: PG };
for (const m of ['rig', 'depot', 'house', 'bando']) MAPS[m] = buildMap(THREE, m);
if (!hadDoc) delete globalThis.document;

const NEVER_LISTS = { playground: PLAYGROUND.boxes, house: HOUSE_YARD.boxes };
const startOf = (m) => { const q = freestyleStart(m); return q ? { x: q.x / ws, y: q.y / ws, z: q.z / ws } : null; };
// What the page hands createTricks (sim.html o.angle).
const ANGLE = { perches: PLAYGROUND.perches, start: startOf, underNever: NEVER_LISTS };

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
function nearAuthored(vols, x, y, z, m) {
  return (vols || []).some((v) => x >= v.min.x - m && x <= v.max.x + m && y >= v.min.y - m && y <= v.max.y + m && z >= v.min.z - m && z <= v.max.z + m) ? 1 : 0;
}

// The ledger alone on the Playground (round4/ledger/neg/kin.mjs), or on o.map: positions
// in metres, the detector's clearance scan for the Skim, a gap volume fed as
// angPassed where a check passes one (o.pass); clearance 'scan' reads the box top under the quad.
function mk(opt = {}) {
  const mapId = opt.map || 'playground', M = MAPS[mapId];
  const A = L.createAngleLine({
    proxFace: T.proxFace, nearAuthored, perches: opt.perches, start: () => null,
    underNever: opt.noNever ? null : (m) => L.underNeverBoxes(m, NEVER_LISTS), onPay: () => {}, free: !!opt.free,
    onAgain: (row) => { if (opt.again) opt.again.push(L.angleAgainPop(row)); },
  });
  if (opt.warm) A.warm(M.colliders, M.gaps, mapId, ws);
  let t = 0, prev = null;
  const clr = { up: 50, dn: 50, px: 50, nx: 50, pz: 50, nz: 50, near: 50, over: 50, nearI: -1 };
  const step = (x, y, z, o = {}) => {
    t += dt;
    const spd = o.spd != null ? o.spd : prev ? Math.hypot(x - prev[0], y - prev[1], z - prev[2]) / dt : 0;
    const vz = prev ? (y - prev[1]) / dt : 0;
    // opt.vel: the sample's velocity vector, from the positions (a hard hit reads its change at a contact).
    const vel = opt.vel ? (prev ? [(x - prev[0]) / dt, (y - prev[1]) / dt, (z - prev[2]) / dt] : [0, 0, 0]) : null;
    prev = [x, y, z];
    T.scanClearance(x * ws, y * ws, z * ws, M.colliders, clr);
    A.step({
      t, dt, running: o.running !== false, indoor: T.mapIsIndoor(mapId), ev: null, mapId,
      sample: {
        ws, wx: x * ws, wy: y * ws, wz: z * ws, vz, speed: spd, contactFlags: o.cf || 0, armed: o.armed !== false, disarmBy: o.by || '',
        ...(vel ? { vx: vel[0], vy: vel[2], vz: vel[1] } : {}),   // vz is vertical, as the page's sample
        colliders: M.colliders, clearance: o.clearance === 'scan' ? Math.max(0, Math.min(y, clr.over / ws) - 0.03) : o.clearance != null ? o.clearance : Math.max(0, y - 0.03), gaps: M.gaps, qx: o.q || 0, qy: 0, ox: 0, oy: 0, oz: 0,
      },
      det: { gapFace: [], clr, angPassed: o.pass || null },
    });
  };
  const path = (pts, v, o = {}) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (v * dt)));
      for (let i = 1; i <= n; i++) step(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n, Object.assign({ spd: v }, o));
    }
  };
  const circle = (cx, cy, cz, r, v, laps) => {
    const n = Math.ceil(laps * 2 * Math.PI * r / (v * dt));
    for (let i = 0; i <= n; i++) { const a = i / n * laps * 2 * Math.PI; step(cx + r * Math.cos(a), cy, cz + r * Math.sin(a), { spd: v }); }
  };
  const hold = (x, y, z, s, o = {}) => { const n = Math.ceil(s / dt); for (let i = 0; i < n; i++) step(x, y, z, Object.assign({ spd: 0 }, o)); };
  // An arc round (cx, cz) from angle a0 at radius r0 to a1 at r1 (radians; + turns x toward z), at v.
  const arc = (cx, cy, cz, r0, r1, a0, a1, v) => {
    const n = Math.ceil(Math.abs(a1 - a0) * Math.max(r0, r1) / (v * dt));
    for (let i = 1; i <= n; i++) { const f = i / n, a = a0 + (a1 - a0) * f, r = r0 + (r1 - r0) * f; step(cx + r * Math.cos(a), cy, cz + r * Math.sin(a), { spd: v }); }
  };
  return { A, step, path, circle, hold, arc };
}
const paid = (A, kind) => A.log().filter((r) => r.pts > 0 && (!kind || r.kind === kind));
const refused = (A, kind) => A.log().filter((r) => r.refused && (!kind || r.kind === kind));

// The bridge (x -3 .. -19.4 at z -9): fly x0 -> x1 at height y, feeding each
// pier's gap volume for the step the quad crosses its centre.
const pier = (n) => PG.gaps.find((g) => g.name === 'bridge-pier-' + n);
function bridge(R, x0, x1, y, v) {
  const n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / (v * dt)));
  let px = x0;
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n;
    let pass = null;
    for (let k = 1; k <= 4; k++) { const g = pier(k); const cx = (g.min.x + g.max.x) / 2 / ws; if ((px - cx) * (x - cx) <= 0 && px !== x) pass = g; }
    R.step(x, y, -9.0, { spd: v, pass });
    px = x;
  }
}

// createTricks as the page makes it, an Angle run begun on core (the page's core.kind).
function engine(mode = 'angle', core = 'bf', map = 'playground') {
  let clock = 0;
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: ANGLE });
  tr.setActive(true, map);
  const ok = tr.beginRun(T.runBoardKey(map, 'deadbeef', core === 'js' ? 85 : 65, mode, 9), { core });
  let prev = null;
  // One 4 ms sample through tricks.step, as the page's onTrickSample sends it.
  const S = (x, y, z, o = {}) => {
    clock += dt;
    const vz = prev ? (y - prev[1]) / dt : 0;
    prev = [x, y, z];
    tr.step({
      qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: x * ws, wy: y * ws, wz: z * ws, alt: y, speed: o.spd || 0, vx: 0, vy: 0, vz,
      clearance: Math.max(0, y - 0.03), throttle: 0.5, armed: true, colliders: PG.colliders, ws, gaps: PG.gaps, frameW: 0.1,
      camDeg: 30, vfov: 90, aspect: 2, contactFlags: core === 'js' ? null : 0, disarmBy: '',
    }, dt);
  };
  const path = (pts, v) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (v * dt)));
      for (let i = 1; i <= n; i++) S(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n, { spd: v });
    }
  };
  const hold = (x, y, z, s) => { const n = Math.ceil(s / dt); for (let i = 0; i < n; i++) S(x, y, z); };
  return { tr, ok, S, path, hold, tick: (s) => { clock += s; tr.step(null, s); }, get clock() { return clock; } };
}

test('the Angle line\'s rules are named constants: old tricks paid, the core, the Yaw Spin limit, the element values', () => {
  assert.deepEqual(Object.keys(L.ANGLE_OLD_PAY).sort(), ['cradle', 'dive', 'yawspin'], 'R1: only these old tricks pay on Angle');
  assert.equal(L.ANGLE_CORE, 'bf', 'R5');
  assert.equal(L.ANGLE_YAWSPIN_PER_RUN, 1, 'F1');
  assert.deepEqual([L.SLIDE_SIT, L.SLIDE_FLY, L.SLIDE_RIDE], [20, 40, 60], 'R6');
  assert.deepEqual([L.UNDER_PTS, L.SKIM_PTS, L.ORBIT_PTS, L.ORBIT_PTS_IN], [30, 50, 75, 100]);
  assert.deepEqual(L.THREAD_PTS.map((r) => r[1]), [50, 30, 20, 10]);
  assert.deepEqual([...L.PASS_ONCE_FAMILIES], ['bridge-pier'], 'F3: the bridge only, as ruled');
  assert.ok(Object.isFrozen(L.SHAPE) && Object.isFrozen(L.SHAPE.run.thread) && Object.isFrozen(L.PP), 'the tables are frozen');
  // This file imports nothing and reads no environment: the page hands it the maps' data.
  const src = read('sim-angle-line.js');
  assert.ok(!/^\s*import\s/m.test(src), 'no imports');
  assert.ok(!/process\.env/.test(src), 'no environment switches');
});

test('Gap (Thread): the bridge\'s four piers in one pass pay 30, 23, 15, 8 (family decay); the deck\'s Under that pass pays nothing (F3: the larger, once)', () => {
  const R = mk();
  bridge(R, -3.0, -19.4, 1.1, 3);
  R.hold(-19.4, 1.1, -6.5, 1.5);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.key, r.pts]), [
    ['thread', 'bridge-pier:bridge-pier-1', 30], ['thread', 'bridge-pier:bridge-pier-2', 23],
    ['thread', 'bridge-pier:bridge-pier-3', 15], ['thread', 'bridge-pier:bridge-pier-4', 8],
  ]);
  assert.ok(paid(R.A).every((r) => r.vols === 1), 'one volume a pass');
  assert.deepEqual(refused(R.A).map((r) => r.kind), ['under'], 'the deck: same pass as the threads');
  assert.equal(R.A.total(), 76);
});

test('F3: one bridge pass pays once, the larger of its threads and its Under; two passes 3 s apart pay apart', () => {
  // Pier 1 alone (30); 3 s later pier 3 under the deck: pier 3 (the family's
  // 2nd, 22.5) against the Under (30): the pass pays the Under.
  let R = mk();
  bridge(R, -4.5, -7.5, 0.8, 3); R.hold(-7.5, 1.3, -6.5, 3); bridge(R, -10.6, -15.4, 1.1, 3); R.hold(-15.4, 1.1, -6.5, 1.5);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.pts]), [['thread', 30], ['under', 36]], 'Under 30 x flow 1.2');
  assert.deepEqual(refused(R.A).map((r) => r.kind), ['thread']);
  assert.equal(R.A.total(), 66);
  // The same second pass alone: thread 30 = Under 30: one of them.
  R = mk();
  bridge(R, -10.6, -15.4, 1.1, 3); R.hold(-15.4, 1.1, -6.5, 1.5);
  assert.equal(R.A.total(), 30);
  assert.equal(paid(R.A).length, 1);
  // Piers 1 and 2, then 3 s later the deck alone: separate passes.
  R = mk();
  bridge(R, -4.5, -11.0, 0.8, 3); R.hold(-11, 1.3, -6.5, 3); bridge(R, -10.6, -13.6, 1.1, 3); R.hold(-13.6, 1.1, -6.5, 1.5);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.pts]), [['thread', 30], ['thread', 23], ['under', 36]]);
  assert.equal(R.A.total(), 89);
});

// The review's F3 misfire (review_al/bridge_cross.mjs): the deck's Under and its
// underside's Skim in one pass were cut twice (passOf, then sameObj) and the
// later refused, so the pass paid less than its larger element.
test('F3: Under then the deck\'s Skim in one pass pays the larger (50) once; a decayed Skim then the Under pays the Under (30) once', () => {
  const bases = (A) => paid(A).map((r) => [r.kind, r.key, r.base]);
  // Sideways under the deck between piers 3 and 4 (no pier volume): Under 30, then the Skim's 50 as +20.
  let R = mk();
  R.path([[-16, 1.2, -11], [-16, 1.2, -7]], 4); R.hold(-16, 1.2, -7, 1.5);
  assert.deepEqual(bases(R.A), [['under', 'obj35', 30], ['skim', 'y-9', 20]]);
  assert.match(paid(R.A, 'skim')[0].note, /pass: /);
  assert.equal(refused(R.A).length, 0);
  // Two wall Skims first (50, 38), so the deck's is the third (25); along the deck, then down
  // out of the Skim, still under it: Skim 25, then the Under's 30 as +5.
  R = mk();
  R.path([[-6, 0.5, -14.6], [6, 0.5, -14.6]], 4); R.path([[6, 0.5, -14.6], [6, 4, -14.6]], 4); R.hold(6, 4, -14.6, 0.6);
  R.path([[6, 4, -14.6], [21.6, 0.5, -6], [21.6, 0.5, 6]], 4); R.path([[21.6, 0.5, 6], [21.6, 4, 6]], 4); R.hold(21.6, 4, 6, 0.6);
  R.path([[-10, 4, -9.0], [-14.6, 1.2, -9.0], [-17.0, 1.2, -9.0], [-17.6, 0.7, -9.0], [-21, 0.7, -9.0]], 4); R.hold(-21, 0.7, -9, 1.5);
  assert.deepEqual(bases(R.A).slice(2), [['skim', 'y-9', 25], ['under', 'obj35', 5]]);
  assert.equal(refused(R.A, 'under').length, 0);
});

test('Under: the bridge deck with no pier passed pays 30; tree canopies never pay (F2), over the wall at any height', () => {
  let R = mk();
  R.path([[-3.0, 1.2, -9.0], [-19.4, 1.2, -9.0]], 3.0); R.hold(-19.4, 1.2, -9.0, 0.6);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.pts]), [['under', 30]]);
  assert.equal(R.A.neverCount(), 8, 'the Playground\'s 8 canopy boxes (T1-T4 leaf and crown) matched to colliders');
  for (const y of [1.85, 2.0, 2.15]) {
    R = mk();
    R.path([[-22.25, y, -0.8], [-22.25, y, -5.2]], 2.5, { clearance: y - 1.0 - 0.03 });
    R.path([[-22.25, y, -5.2], [-18, y, -6]], 2.5); R.hold(-18, y, -6, 0.6);
    assert.equal(R.A.total(), 0, 'canopy over the west wall, y ' + y);
  }
  // Without the never list the same pass paid (round 3): the list is what stops it.
  R = mk({ noNever: true });
  R.path([[-22.25, 2.0, -0.8], [-22.25, 2.0, -5.2]], 2.5, { clearance: 2.0 - 1.0 - 0.03 });
  R.path([[-22.25, 2.0, -5.2], [-18, 2.0, -6]], 2.5); R.hold(-18, 2.0, -6, 0.6);
  assert.equal(paid(R.A, 'under').length, 1, 'control: a canopy Under without F2');
  // House: the yard's two citrus canopies.
  assert.equal(L.underNeverBoxes('house', NEVER_LISTS).length, 2);
  assert.deepEqual(L.underNeverBoxes('rig', NEVER_LISTS), []);
});

test('Close pass (Skim): 50 a surface, decaying; the second lap of the same walls pays nothing', () => {
  const lap = [[-18, 0.5, -14.6], [18, 0.5, -14.6], [21.6, 0.5, -11], [21.6, 0.5, 11], [18, 0.5, 14.6], [-18, 0.5, 14.6], [-21.6, 0.5, 11], [-21.6, 0.5, -11], [-18, 0.5, -14.6]];
  let R = mk();
  R.path(lap, 4.0); R.hold(-16, 0.8, -12, 1);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.key, r.pts]), [['skim', 'z+0', 50], ['skim', 'x-3', 38], ['skim', 'z-1', 25], ['skim', 'x+2', 25]]);
  assert.equal(R.A.total(), 138);
  R = mk();
  R.path(lap, 4.0); R.path(lap, 4.0); R.hold(-16, 0.8, -12, 1);
  assert.equal(R.A.total(), 138, 'two laps: the same 138');
  // A skim that ends in a 4 m/s wall hit pays nothing.
  R = mk();
  R.path([[-6, 0.5, -14.6], [-2, 0.5, -14.6]], 4);
  R.path([[-2, 0.5, -14.6], [-1.6, 0.5, -14.96]], 4); R.step(-1.58, 0.5, -14.97, { cf: 2, spd: 4 }); R.hold(-1.58, 0.5, -14.97, 0.6, { cf: 2 });
  R.hold(-1, 0.5, -12, 1.0);
  assert.equal(R.A.total(), 0);
  assert.deepEqual(refused(R.A, 'skim').map((r) => r.note), ['hit in the pass']);
});

test('warm(): the map\'s one-time work (colliders, perch pads) done before a run; the first step after it builds nothing and scores the same', () => {
  const fly = (R) => {
    R.path([[1.0, 1.2, -1.15], [-14.0, 1.2, -1.15]], 4.5); R.hold(-14.5, 1.2, 0.5, 1.0);
    R.path([[-14.5, 1.2, 0.5], [-14.5, 1.2, -2.95]], 2.0); R.hold(-14.5, 1.2, -2.95, 3.0);
    R.path([[-14.0, 1.2, -2.95], [1.0, 1.2, -2.95]], 4.5); R.hold(1.5, 1.2, -4.5, 1.0);
  };
  const cold = mk({ map: 'depot' });
  assert.equal(cold.A.builds(), 0, 'nothing built before a step');
  fly(cold);
  assert.equal(cold.A.builds(), 2, 'the first step built the colliders and the pads');
  const warm = mk({ map: 'depot', warm: true });
  assert.equal(warm.A.builds(), 2, 'warm() built both');
  const pads = warm.A.pads();
  assert.ok(pads && pads.pads.length > 0, 'the Warehouse perch pads');
  fly(warm);
  assert.equal(warm.A.builds(), 2, 'no build in a step after warm()');
  assert.equal(warm.A.pads(), pads, 'the same pads');
  assert.deepEqual(warm.A.log(), cold.A.log(), 'the same ledger, row for row');
  assert.ok(warm.A.total() > 0);
  // Another collider list after warm(): built again, and the step rebuilds for the list it flies.
  const M = MAPS.depot;
  const W2 = mk({ map: 'depot', warm: true });
  W2.A.warm(M.colliders.slice(0, -1), M.gaps, 'depot', ws);
  assert.equal(W2.A.builds(), 4, 'another collider list: built again');
  W2.step(0, 1, 0);
  assert.equal(W2.A.builds(), 6, 'the step rebuilds for the map it flies');
  // Through createTricks (the page's angleWarm): the map's work before the run's first step.
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true, angle: ANGLE });
  tr.setActive(true, 'depot');
  assert.equal(tr.angleBuilds(), 0);
  tr.angleWarm(M.colliders, M.gaps, ws);
  assert.equal(tr.angleBuilds(), 2);
  tr.angleWarm(M.colliders, M.gaps, ws);
  assert.equal(tr.angleBuilds(), 2, 'warm again: nothing to build');
});

test('Close pass (Warehouse rack): one straight pass along a rack face pays one Skim, not one per pallet stack; the far face pays its own', () => {
  // Rack C's south face (z -1.5) is uprights, beams and pallet stacks 0.20-0.28 m apart in one plane (the
  // crossing slot at x -7.55 too); the detector's face groups only join boxes within 5 cm, so round 4 paid
  // two Skims (50 + 38) for one pass at 4.5 m/s.
  const R = mk({ map: 'depot' });
  R.path([[1.0, 1.2, -1.15], [-14.0, 1.2, -1.15]], 4.5); R.hold(-14.5, 1.2, 0.5, 1.0);
  const sk = paid(R.A, 'skim');
  assert.equal(sk.length, 1, JSON.stringify(sk.map((r) => [r.key, r.pts])));
  assert.equal(sk[0].pts, 50);
  // Must still pay: the north face (z -2.6), another pass 3 s later, is another surface.
  R.path([[-14.5, 1.2, 0.5], [-14.5, 1.2, -2.95]], 2.0); R.hold(-14.5, 1.2, -2.95, 3.0);
  R.path([[-14.0, 1.2, -2.95], [1.0, 1.2, -2.95]], 4.5); R.hold(1.5, 1.2, -4.5, 1.0);
  assert.deepEqual(paid(R.A, 'skim').map((r) => [r.key.slice(0, 2), r.pts]), [['z+', 50], ['z-', 38]]);
});

test('House ceiling and roof slab: a high pass under them pays no Under and no Skim; the shelf under the ceiling still pays', () => {
  // The House's ceiling (box 251) and roof slab (box 265) span the whole house (222 m2 each, underside 2.70 m):
  // a pass at 2.2-2.4 m over the kitchen island (top 0.90) is 0.3-0.5 m under them, a squeeze of 1.8 m.
  for (const y of [2.2, 2.4]) {
    const R = mk({ map: 'house' });
    R.path([[-0.5, y, 3.8], [7.5, y, 3.8]], 4.5, { clearance: 'scan' }); R.hold(7.5, y, 3.8, 1.0, { clearance: 'scan' });
    // (the rack frame's top bar, 1.80 m, is a real object under the line: its Skim from above may pay)
    assert.deepEqual(paid(R.A).filter((r) => r.kind === 'under' || r.key.startsWith('y-')).map((r) => [r.kind, r.key, r.pts]), [], 'y ' + y);
  }
  // Must still pay: under the shelf (box 91, underside 2.29 m, 0.3 m2) at 1.88 m, over the bench (top 0.85).
  const R = mk({ map: 'house' });
  R.path([[0.5, 1.88, 2.2], [4.0, 1.88, 2.2]], 3.5, { clearance: 'scan' }); R.hold(4.5, 1.88, 3.5, 1.0, { clearance: 'scan' });
  assert.deepEqual(paid(R.A, 'under').map((r) => [r.key, r.pts]), [['obj91', 30]]);
  // The slabs (band groups of >= SLAB_M2 footprint, summed): none on the Playground.
  assert.equal(mk().A.slabCount(), 0);
});

test('Bando roof deck: a low fast pass over a floor or roof slab is not a Skim (the slab top is ground); the parapet beside it still pays', () => {
  // The roof deck (band group from box 170, 578 m2, top 10.50 m): round 4 paid Skim y+170 at 0.42-0.49 m over
  // it in 14 of 120 Bando runs. A slab's top is ground, as the floor is.
  let R = mk({ map: 'bando' });
  R.path([[8.24, 10.95, 3.4], [8.24, 10.95, -3.5]], 4.5, { clearance: 'scan' }); R.hold(8.24, 11.4, -3.5, 1.0, { clearance: 'scan' });
  assert.deepEqual(paid(R.A, 'skim').map((r) => [r.key, r.pts]), []);
  // Must still pay: along the east parapet (x 14.75) 0.4 m off it and 0.3 m over the deck: the deck is the
  // nearer box, the parapet is the Skim.
  R = mk({ map: 'bando' });
  R.path([[14.35, 10.8, 2.0], [14.35, 10.8, -10.0]], 5.0, { clearance: 'scan' }); R.hold(13.0, 11.4, -10.0, 1.0, { clearance: 'scan' });
  assert.deepEqual(paid(R.A, 'skim').map((r) => [r.key.slice(0, 2), r.pts]), [['x-', 50]]);
});

test('Gap tiers: an opening at a tier edge pays that tier (float edge); one past the edge pays the next tier down', () => {
  // House "under the slide" and "trampoline zipper" measure 0.45000000000000007 / 0.4500000000000008 m and Bando
  // "shaft top" 1.6000000000000003, "second floor rebar gap, 45 cm" 0.4500000000000003 (box sizes over WS 3.5):
  // round 4 paid each one tier low.
  const gap = (m, name) => MAPS[m].gaps.find((g) => g.name === name);
  const pass = (m, name) => {
    const g = gap(m, name), R = mk({ map: m });
    const c = [(g.min.x + g.max.x) / 2 / ws, (g.min.y + g.max.y) / 2 / ws, (g.min.z + g.max.z) / 2 / ws];
    R.step(c[0], c[1], c[2], { spd: 3, pass: g }); R.hold(c[0], c[1], c[2], 1.2);
    return paid(R.A, 'thread').map((r) => r.pts);
  };
  assert.deepEqual(pass('house', 'under the slide'), [50]);
  assert.deepEqual(pass('house', 'trampoline zipper'), [50]);
  assert.deepEqual(pass('bando', 'shaft top'), [20]);
  assert.deepEqual(pass('bando', 'second floor rebar gap, 45 cm, z 2.33'), [50]);
  // Must not pay the higher tier: a real opening past an edge, and the Playground piers at 0.7999999999999992 stay 30.
  assert.deepEqual([0.45, 0.45000000000000007, 0.4501, 0.8, 0.8000000000000003, 0.81, 1.6000000000000003, 1.61].map(L.threadBase), [50, 50, 30, 30, 30, 20, 20, 10]);
  assert.deepEqual(pass('playground', 'bridge-pier-1'), [30]);
});

test('Slide: flown down 40, ridden out later the same slide +20 (to 60), a third time called SLIDE DOWN AGAIN +0', () => {
  const R = mk();
  const bedX = [-1.3, -0.3, 0.9, 2.1, 3.3, 5.0], bedY = [3.10, 2.43, 1.73, 1.17, 0.71, 0.26];
  const bed = (x) => { if (x <= bedX[0]) return bedY[0]; for (let i = 1; i < bedX.length; i++) if (x <= bedX[i]) { const f = (x - bedX[i - 1]) / (bedX[i] - bedX[i - 1]); return bedY[i - 1] + f * (bedY[i] - bedY[i - 1]); } return bedY[5]; };
  const fly = (x0, x1, h, spd, cf) => { const n = Math.ceil(Math.abs(x1 - x0) / (spd * dt)); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; R.step(x, (x <= 5 ? bed(x) : 0.26) + h, -9.0, { spd, cf: cf(x), clearance: 1 }); } };
  const rest = () => R.hold(9, 1.5, -5, 2, { clearance: 1 });
  fly(-1.3, 7.5, 1.0, 4, () => 0); rest();
  fly(-1.2, 6.5, 0.12, 3, (x) => (x < 5.0 ? 6 : 0)); rest();
  fly(-1.3, 7.5, 1.2, 4, () => 0); rest();
  const rows = R.A.log().filter((r) => r.kind === 'slide');
  assert.deepEqual(rows.map((r) => [r.sub || '', r.pts, !!r.refused, !!r.again]), [['fly', 40, false, false], ['ride', 20, false, false], ['fly', 0, true, true]]);
  assert.equal(R.A.total(), 60);
  assert.deepEqual(rows.slice(0, 2).map(L.angleRowPop), ['SLIDE DOWN +40', 'SLIDE RIDE +20'], 'the upgrade pops the difference');
  // Ruled 2026-12-17: no silent repeat. The third is flown and called, for nothing.
  assert.equal(L.angleAgainPop(rows[2]), 'SLIDE DOWN AGAIN +0');
});

test('Perch: a flower head pays 40 once; a second pad 30 (x0.75); the same pad again nothing', () => {
  const by = (n) => PLAYGROUND.perches.find((p) => p.name.startsWith(n));
  const perchAt = (R, p) => {
    R.path([[p.x + 1.5, p.top + 0.6, p.z], [p.x, p.top + 0.15, p.z]], 1.5, { clearance: 0.5 });
    R.path([[p.x, p.top + 0.15, p.z], [p.x, p.top + 0.03, p.z]], 0.4, { clearance: 0.1 });
    R.hold(p.x, p.top + 0.02, p.z, 0.8, { cf: 2, clearance: 0 });
  };
  const R = mk({ perches: PLAYGROUND.perches });
  R.hold(0, 1.5, 12, 0.5);
  for (let i = 0; i < 2; i++) { perchAt(R, by('F1')); perchAt(R, by('F3')); }
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.key, r.pts]), [['perch', 'F1 flower head (2.3 m)', 40], ['perch', 'F3 flower head (2.5 m)', 30]]);
  assert.deepEqual(refused(R.A, 'perch').map((r) => r.note), ['same perch again', 'same perch again']);
  assert.equal(R.A.total(), 70);
  // Without the page's perches the Playground falls to the other maps' generic
  // pad rule (perch keys 'top...'): the page must hand them in (sim.html o.angle).
  const N = mk();
  N.hold(0, 1.5, 12, 0.5); perchAt(N, by('F1'));
  assert.deepEqual(paid(N.A).map((r) => r.key.slice(0, 3)), ['top'], 'no perches handed in: the generic rule');
});

// 2026-12-14 (tools/test_sim_angle_perch_flown.mjs flies these): settled is under
// 0.3 m/s and Easy's isLanded spin (2 rad/s) in the 5 cm band, on a pad really touched
// (contactFlags bit 1) since the last flight; a touched visit that never settles
// writes a 'not still' refusal.
test('Perch on touch: a 0.25 m/s glide on a touched pad pays; 0.4 m/s is refused not still; a 2 cm hover pass never does; a 0.7 m/s glide is refused not still', () => {
  const by = (n) => PLAYGROUND.perches.find((p) => p.name.startsWith(n));
  const inbound = (R, p) => {
    R.hold(0, 1.5, 12, 0.5);
    R.path([[p.x + 1.5, p.top + 0.6, p.z], [p.x + 0.3, p.top + 0.15, p.z]], 1.5, { clearance: 0.5 });
  };
  // A sit gliding across the F1 head at 0.25 m/s, in box contact: pays (the hold is under 0.3 m/s).
  const G = mk({ perches: PLAYGROUND.perches });
  const f1 = by('F1');
  inbound(G, f1);
  G.path([[f1.x + 0.3, f1.top + 0.02, f1.z], [f1.x - 0.15, f1.top + 0.02, f1.z]], 0.25, { cf: 2, clearance: 0 });
  assert.deepEqual(G.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.pts, !!r.refused]), [[f1.name, 40, false]]);
  // The same glide at 0.4 m/s (paid by the first 12-14 retune), then away by air: refused not still.
  const G4 = mk({ perches: PLAYGROUND.perches });
  inbound(G4, f1);
  G4.path([[f1.x + 0.3, f1.top + 0.02, f1.z], [f1.x - 0.15, f1.top + 0.02, f1.z]], 0.4, { cf: 2, clearance: 0 });
  G4.path([[f1.x - 0.15, f1.top + 0.02, f1.z], [f1.x - 0.3, f1.top + 1.2, f1.z]], 1.0, { clearance: 0.5 });
  G4.hold(f1.x - 0.3, f1.top + 1.2, f1.z, 0.6, { clearance: 0.5 });
  assert.deepEqual(G4.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.pts, r.refused, r.note]), [[f1.name, 0, 1, 'not still v 0.40 m/s']]);
  // A hover pass 2 cm over the P3 hub (in the 5 cm band, no box contact), 0.5 s and more over it: no row.
  for (const v of [0.4, 0.2]) {
    const H = mk({ perches: PLAYGROUND.perches });
    const p3 = by('P3');
    inbound(H, p3);
    H.path([[p3.x + 0.3, p3.top + 0.02, p3.z], [p3.x - 0.3, p3.top + 0.02, p3.z]], v, { cf: 0, clearance: 0.02 });
    H.path([[p3.x - 0.3, p3.top + 0.02, p3.z], [p3.x - 1.5, p3.top + 0.8, p3.z]], 1.5, { clearance: 0.5 });
    assert.deepEqual(H.A.log().filter((r) => r.kind === 'perch'), [], 'hover pass at ' + v + ' m/s');
  }
  // A glide over the Tower deck at 0.7 m/s in box contact, then away by air: one refusal, nothing paid.
  const N = mk({ perches: PLAYGROUND.perches });
  const tw = by('Tower top deck');
  inbound(N, tw);
  N.path([[tw.x + 0.3, tw.top + 0.02, tw.z], [tw.x - 0.5, tw.top + 0.02, tw.z]], 0.7, { cf: 2, clearance: 0 });
  N.path([[tw.x - 0.5, tw.top + 0.02, tw.z], [tw.x - 0.6, tw.top + 1.2, tw.z]], 1.0, { clearance: 0.5 });
  N.hold(tw.x - 0.6, tw.top + 1.2, tw.z, 0.6, { clearance: 0.5 });
  assert.deepEqual(N.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.pts, r.refused, r.note]), [[tw.name, 0, 1, 'not still v 0.70 m/s']]);
  assert.equal(N.A.total(), 0);
});

// Ruled 2026-12-14: a touch, then a hover. Pays only if the quad then holds within the band at
// under 0.3 m/s for 0.5 s; a touch then a hover a foot up pays nothing and writes no row.
test('Perch graze then hover: a foot up pays nothing; 2 cm up at 0.4 m/s is refused not still; 2 cm up at 0.2 m/s is inside the rule and pays', () => {
  const by = (n) => PLAYGROUND.perches.find((p) => p.name.startsWith(n));
  const p3 = by('P3');
  const rows = (R) => R.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.pts, r.refused || 0, r.refused ? r.note : '']);
  const graze = (R) => {
    R.hold(0, 1.5, 12, 0.5);
    R.path([[p3.x + 1.5, p3.top + 0.6, p3.z], [p3.x + 0.3, p3.top + 0.15, p3.z]], 1.5, { clearance: 0.5 });
    R.path([[p3.x + 0.3, p3.top + 0.15, p3.z], [p3.x + 0.25, p3.top + 0.01, p3.z]], 0.6, { clearance: 0.1 });
    R.hold(p3.x + 0.25, p3.top + 0.01, p3.z, 0.008, { cf: 2, clearance: 0 });   // two samples of box contact
  };
  // Up to 0.3 m over the hub (out of the band), hold 1.5 s, then away: nothing.
  const U = mk({ perches: PLAYGROUND.perches });
  graze(U);
  U.path([[p3.x + 0.25, p3.top + 0.01, p3.z], [p3.x, p3.top + 0.3, p3.z]], 0.6, { clearance: 0.3 });
  U.hold(p3.x, p3.top + 0.3, p3.z, 1.5, { clearance: 0.3 });
  U.path([[p3.x, p3.top + 0.3, p3.z], [p3.x - 1.5, p3.top + 0.8, p3.z]], 1.5, { clearance: 0.5 });
  assert.deepEqual(rows(U), []);
  assert.equal(U.A.total(), 0);
  // 2 cm over the hub (in the band, no box contact) drifting at 0.4 m/s, then away: refused not still.
  const F = mk({ perches: PLAYGROUND.perches });
  graze(F);
  F.path([[p3.x + 0.25, p3.top + 0.02, p3.z], [p3.x - 0.25, p3.top + 0.02, p3.z]], 0.4, { clearance: 0.02 });
  F.path([[p3.x - 0.25, p3.top + 0.02, p3.z], [p3.x - 1.5, p3.top + 0.8, p3.z]], 1.5, { clearance: 0.5 });
  F.hold(p3.x - 1.5, p3.top + 0.8, p3.z, 0.6, { clearance: 0.5 });
  assert.deepEqual(rows(F), [[p3.name, 0, 1, 'not still v 0.40 m/s']]);
  // 2 cm over the hub at 0.2 m/s for 0.6 s: within the band, under 0.3 m/s, touched: a perch.
  const S = mk({ perches: PLAYGROUND.perches });
  graze(S);
  S.path([[p3.x + 0.25, p3.top + 0.02, p3.z], [p3.x + 0.13, p3.top + 0.02, p3.z]], 0.2, { clearance: 0.02 });
  assert.deepEqual(rows(S).map((r) => [r[0], r[2]]), [[p3.name, 0]]);
  // The band's edge, dead still for 1 s after the touch: 4 cm up pays, 6 cm up does not.
  for (const [up, n] of [[0.04, 1], [0.06, 0]]) {
    const E = mk({ perches: PLAYGROUND.perches });
    graze(E);
    E.hold(p3.x + 0.25, p3.top + 0.01 + up, p3.z, 1.0, { clearance: up });
    assert.equal(rows(E).filter((r) => !r[2]).length, n, up + ' m up');
  }
  // The hold counts from the touch: still 4 cm up for 0.6 s, a tap, then away pays nothing.
  const inbound = (R) => { R.hold(0, 1.5, 12, 0.5); R.path([[p3.x + 1.5, p3.top + 0.6, p3.z], [p3.x, p3.top + 0.15, p3.z]], 1.5, { clearance: 0.5 }); };
  const tap = mk({ perches: PLAYGROUND.perches });
  inbound(tap);
  tap.hold(p3.x, p3.top + 0.05, p3.z, 0.6, { cf: 0, clearance: 0.04 });
  tap.hold(p3.x, p3.top + 0.01, p3.z, 0.008, { cf: 2, clearance: 0 });
  tap.path([[p3.x, p3.top + 0.1, p3.z], [p3.x, p3.top + 1.2, p3.z]], 1.0, { clearance: 0.5 });
  assert.deepEqual(rows(tap), []);
  // A box contact 20 cm over the pad (a post beside it) is no touch and no hold; nor does it
  // make the still hover under it a perch.
  const post = mk({ perches: PLAYGROUND.perches });
  inbound(post);
  post.hold(p3.x, p3.top + 0.2, p3.z, 1.0, { cf: 2, clearance: 0.19 });
  post.hold(p3.x, p3.top + 0.03, p3.z, 1.0, { cf: 0, clearance: 0.02 });
  assert.deepEqual(rows(post), []);
  // The pad touched, then held up against the post 20 cm over it: not a hold on the pad.
  const lean = mk({ perches: PLAYGROUND.perches });
  graze(lean);
  lean.hold(p3.x, p3.top + 0.2, p3.z, 1.0, { cf: 2, clearance: 0.19 });
  assert.deepEqual(rows(lean).filter((r) => !r[2]), []);
});

test('Perch after a long glide: 3.3 s at 0.35 m/s on the Tower deck, then still, pays: armed, disarmed by Easy, or after a 0.1 s bounce', () => {
  const tw = PLAYGROUND.perches.find((p) => p.name.startsWith('Tower top deck'));
  for (const [o, bounce] of [[{}, 0], [{ armed: false }, 0], [{}, 0.1]]) {
    const R = mk({ perches: PLAYGROUND.perches });
    R.hold(0, 1.5, 12, 0.5);
    R.path([[tw.x + 1.5, tw.top + 0.6, tw.z], [tw.x + 0.3, tw.top + 0.15, tw.z]], 1.5, { clearance: 0.5 });
    const y = tw.top + 0.01;
    R.path([[tw.x + 0.3, y, tw.z], [tw.x - 0.3, y, tw.z], [tw.x + 0.3, y, tw.z]], 0.35, { cf: 2, clearance: 0 });
    if (bounce) R.hold(tw.x + 0.3, y + 0.07, tw.z, bounce, { clearance: 0.07 });
    R.hold(tw.x + 0.3, y, tw.z, 1.0, { cf: 2, clearance: 0, ...o });
    assert.deepEqual(R.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.refused || 0]), [[tw.name, 0]], JSON.stringify([o, bounce]));
  }
});

// Review 2026-12-14: 'flown in' is read from the quad's way into the band over the pad,
// not from the pay; a still sit held by something else says what; a paid pad writes no row.
test('Perch on touch: a 3.5 s float in the band before the first box contact pays; sat long then a hop is still not flown in; a slide-held sit says so', () => {
  const by = (n) => PLAYGROUND.perches.find((p) => p.name.startsWith(n));
  const inbound = (R, p) => {
    R.hold(0, 1.5, 12, 0.5);
    R.path([[p.x + 1.5, p.top + 0.6, p.z], [p.x + 0.3, p.top + 0.15, p.z]], 1.5, { clearance: 0.5 });
  };
  const rows = (R) => R.A.log().filter((r) => r.kind === 'perch').map((r) => [r.key, r.pts, r.refused || 0, r.refused ? r.note : '']);
  const f1 = by('F1');
  // A slow float 1 cm over the F1 head (no box contact) for 3.5 s, then the touch and a sit: pays 40.
  const F = mk({ perches: PLAYGROUND.perches });
  inbound(F, f1);
  F.hold(f1.x, f1.top + 0.02, f1.z, 3.5, { cf: 0, clearance: 0.01 });
  F.hold(f1.x, f1.top + 0.02, f1.z, 1.0, { cf: 2, clearance: 0 });
  assert.deepEqual(rows(F), [[f1.name, 40, 0, '']]);
  // Down on the ground by the start for 5 s, a 0.3 s hop (under the 0.5 s of a real flight)
  // onto nothing, then a sit on F1 reached along the band: not flown in.
  const S = mk({ perches: PLAYGROUND.perches });
  inbound(S, f1);
  S.path([[f1.x + 0.3, f1.top + 0.02, f1.z], [f1.x + 0.3, f1.top + 0.02, f1.z + 0.01]], 0.4, { cf: 4, clearance: 0 });
  S.hold(f1.x + 0.3, f1.top + 0.02, f1.z, 5, { cf: 4, clearance: 0 });
  S.hold(f1.x + 0.3, f1.top + 0.2, f1.z, 0.3, { clearance: 0.15 });
  S.hold(f1.x, f1.top + 0.02, f1.z, 1.0, { cf: 2, clearance: 0 });
  assert.deepEqual(rows(S).map((r) => r[3]), ['not flown in (no air in 3 s)']);
  // Touched, then still on a slide contact (cf bit 2) 0.8 s, then away by air: held by the slide.
  const L2 = mk({ perches: PLAYGROUND.perches });
  inbound(L2, f1);
  L2.hold(f1.x, f1.top + 0.02, f1.z, 0.01, { cf: 2, clearance: 0 });
  L2.hold(f1.x, f1.top + 0.02, f1.z, 0.8, { cf: 6, clearance: 0 });
  L2.path([[f1.x, f1.top + 0.02, f1.z], [f1.x, f1.top + 1.5, f1.z]], 1, { clearance: 0.5 });
  L2.hold(f1.x, f1.top + 1.5, f1.z, 0.7, { clearance: 0.5 });
  assert.deepEqual(rows(L2), [[f1.name, 0, 1, 'held by slide contact']]);
  // A pad paid, then a touched glide on it that never settles: no 'not still' row.
  const P = mk({ perches: PLAYGROUND.perches });
  inbound(P, f1);
  P.hold(f1.x, f1.top + 0.02, f1.z, 1.0, { cf: 2, clearance: 0 });
  P.path([[f1.x, f1.top + 0.02, f1.z], [f1.x, f1.top + 1.5, f1.z]], 1, { clearance: 0.5 });
  P.hold(f1.x, f1.top + 1.5, f1.z, 0.7, { clearance: 0.5 });
  P.path([[f1.x + 0.3, f1.top + 0.15, f1.z], [f1.x + 0.3, f1.top + 0.02, f1.z]], 1, { clearance: 0.5 });
  P.path([[f1.x + 0.3, f1.top + 0.02, f1.z], [f1.x - 0.4, f1.top + 0.02, f1.z]], 0.7, { cf: 2, clearance: 0 });
  P.path([[f1.x - 0.4, f1.top + 0.02, f1.z], [f1.x - 0.4, f1.top + 1.5, f1.z]], 1, { clearance: 0.5 });
  P.hold(f1.x - 0.4, f1.top + 1.5, f1.z, 0.7, { clearance: 0.5 });
  assert.deepEqual(rows(P), [[f1.name, 40, 0, '']]);
});

test('Orbit: a lap of the cactus pole pays 94 (POLE x1.25 of 75); laps after it, and a Skim of it, pay nothing; a 1.2 m box 75', () => {
  let R = mk();
  R.path([[21.32, 1.2, 0.8], [21.32, 1.2, -2.2]], 3.6); R.circle(20.6, 1.2, -2.2, 0.72, 3.6, 5);
  R.path([[21.32, 1.2, -2.2], [24.32, 1.2, -0.2]], 3.6); R.hold(24.32, 1.2, -0.2, 1.5);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.pts, r.pole]), [['orbit', 94, 1]]);
  assert.equal(L.angleRowPop(paid(R.A)[0]), 'POLE ORBIT +94');
  assert.ok(refused(R.A, 'skim').length >= 1, 'its Skim refused');
  R = mk();
  R.path([[-19.2, 1.55, -6.0], [-19.2, 1.55, -9.0]], 3.5); R.circle(-20.2, 1.55, -9.0, 1.0, 3.5, 1.05);
  R.path([[-19.2, 1.55, -9.0], [-18.9, 1.55, -12.0]], 3.5); R.hold(-18.9, 1.55, -12.0, 1.5);
  assert.deepEqual(paid(R.A).map((r) => [r.kind, r.pts, r.pole || 0]), [['orbit', 75, 0]]);
  assert.equal(L.angleRowPop(paid(R.A)[0]), 'ORBIT +75');
});

// The Rig pole (x 3, z -1.5, full height): approach on an arc at R 3.5 (120 deg, turning with the lap or against
// it), in to R 1.0, then laps of the pole, out east and a hover (round4-report.md: "the same pole lap paid 45 or 94").
function rigPoleLap(withLap, laps) {
  const R = mk({ map: 'rig' }), c = [3, 1.5, -1.5];
  const a0 = (withLap ? -2 : 2) * Math.PI / 3;
  R.path([[c[0] + 3.5 * Math.cos(a0) + 0.5, c[1], c[2] + 3.5 * Math.sin(a0)], [c[0] + 3.5 * Math.cos(a0), c[1], c[2] + 3.5 * Math.sin(a0)]], 2.5);
  R.arc(c[0], c[1], c[2], 3.5, 3.5, a0, 0, 2.5);
  R.path([[c[0] + 3.5, c[1], c[2]], [c[0] + 1.0, c[1], c[2]]], 2.5);
  R.circle(c[0], c[1], c[2], 1.0, 2.5, laps);
  const a = laps * 2 * Math.PI, ex = [c[0] + 1.0 * Math.cos(a), c[2] + 1.0 * Math.sin(a)];
  R.path([[ex[0], c[1], ex[1]], [c[0] + 4.5 * Math.cos(a), c[1], c[2] + 4.5 * Math.sin(a)]], 2.5);
  R.hold(c[0] + 4.5 * Math.cos(a), c[1], c[2] + 4.5 * Math.sin(a), 4);
  return R;
}
test('Orbit (Rig pole): the lap is priced on its own 360, not the approach arc: the same lap pays the same from either side', () => {
  const orb = (R) => paid(R.A, 'orbit').map((r) => [r.pts, r.pole || 0]);
  // Must still pay: one full lap (1.1 laps) of the pole at R 1.0 pays POLE 125 (indoor 100 x1.25), whichever way the approach turned.
  assert.deepEqual(orb(rigPoleLap(false, 1.1)), [[125, 1]], 'approach turning against the lap');
  assert.deepEqual(orb(rigPoleLap(true, 1.1)), [[125, 1]], 'approach turning with the lap (round 4 paid it as a wide orbit)');
  // Must not pay the pole price: 3/4 of a lap that only reaches 360 with the approach arc is not a pole lap.
  const part = paid(rigPoleLap(true, 0.75).A, 'orbit');
  assert.ok(part.every((r) => !r.pole && r.pts < 125), JSON.stringify(part.map((r) => [r.pts, r.note])));
});

// Rulings 2026-12-13 (2): at most ANGLE_ORBIT_PAID_MAX (2) Orbits pay a run, all maps. Three lone 0.3 m poles,
// 10 m apart outdoors (a test map): a lap of each, flown out along z 3 between them.
const pole3 = (x) => { const h = 0.15 * ws; return { min: { x: x * ws - h, y: 0, z: -h }, max: { x: x * ws + h, y: 3 * ws, z: h } }; };
MAPS.poles3 = { colliders: [pole3(0), pole3(10), pole3(20)], gaps: [] };
function threePoleLaps(laps = 1.1, r = 1.0) {
  const R = mk({ map: 'poles3', noNever: true });
  for (const x of [0, 10, 20]) {
    R.path([[x - 4, 1.5, 3], [x + r, 1.5, 3], [x + r, 1.5, 0]], 3.6);
    R.circle(x, 1.5, 0, r, 3.6, laps);
    const a = laps * 2 * Math.PI;
    R.path([[x + r * Math.cos(a), 1.5, r * Math.sin(a)], [x + 2.5, 1.5, 3]], 3.6);
    R.hold(x + 2.5, 1.5, 3, 1.5);
  }
  return R;
}
test('Orbit cap: three pole laps pay the first two (POLE 94, then x0.75); the third is refused (orbit cap): no points, no flow link; its Skim stays refused', () => {
  assert.equal(L.ANGLE_ORBIT_PAID_MAX, 2);
  const R = threePoleLaps();
  const orb = paid(R.A, 'orbit');
  assert.deepEqual(orb.map((r) => [r.pts, r.pole || 0]), [[94, 1], [70, 1]], JSON.stringify(R.A.log().map((r) => [r.kind, r.pts, r.note])));
  const cap = refused(R.A, 'orbit').filter((r) => /orbit cap/.test(r.note));
  assert.equal(cap.length, 1, 'the third refused by the cap');
  assert.ok(cap[0].t > orb[1].t, 'after the two paid');
  assert.equal(R.A.total(), 164, 'the two paid and nothing else');
  assert.equal(paid(R.A, 'skim').length, 0, 'no lap paid as a Skim');
  assert.ok(!R.A.log().some((r) => r.kind === 'link' && r.t >= cap[0].t), 'no flow link from it');
  // Three tight laps each (R 0.6, close enough to read as Skims): the same two pay; the capped pole's laps
  // pay no Skim either (refused as circling, as on the paid ones).
  const M = threePoleLaps(3, 0.6);
  assert.deepEqual(paid(M.A).map((r) => [r.kind, r.pts]), [['orbit', 94], ['orbit', 70]], JSON.stringify(M.A.log().map((r) => [r.kind, r.pts, r.note])));
  const cap3 = refused(M.A, 'orbit').find((r) => /orbit cap/.test(r.note));
  assert.ok(cap3, 'capped');
  assert.ok(refused(M.A, 'skim').some((r) => r.t >= cap3.t - 3 && /circling/.test(r.note)), 'the capped pole\'s Skim refused as circling');
});

test('Orbit cap, through createTricks: an Acro run is unaffected (no Angle line; the old Orbit trick pays every time)', () => {
  const E = engine('acro');
  assert.equal(E.tr.angleRun(), false);
  const got = [];
  for (let k = 0; k < 3; k++) got.push(E.tr._award('orbit', { dt: 3, pole: 1, obj: 1 }));
  assert.ok(got.every((g) => g > 0), JSON.stringify(got));
  assert.equal(E.tr.angleLog().length, 0);
});

test('through createTricks on an Angle run (bf): the detector finds the piers; the run score is the ledger\'s; each pay pops NAME +POINTS', () => {
  const E = engine();
  assert.equal(E.ok, true);
  assert.equal(E.tr.angleRun(), true);
  E.path([[-3.0, 1.2, -9.0], [-19.4, 1.2, -9.0]], 3.0); E.hold(-19.4, 1.2, -9.0, 0.6);
  assert.deepEqual(E.tr.angleLog().filter((r) => r.pts > 0).map((r) => [r.kind, r.pts]), [['thread', 30], ['thread', 23], ['thread', 15], ['thread', 8]]);
  assert.equal(E.tr.angleTotal(), 76);
  assert.equal(E.tr.runScore(), 76, 'straight into the run score');
  assert.equal(E.tr.popText(), 'GAP +8', 'the last pay showing');
  E.tick(T.RUN_S);
  assert.equal(E.tr.runResult().score, 76);
  // On Acro, and on an Angle run on the js core (no contact flags), the same flight pays no ledger row.
  for (const [mode, core] of [['acro', 'bf'], ['angle', 'js']]) {
    const F = engine(mode, core);
    assert.equal(F.tr.angleRun(), false, mode + ' ' + core);
    F.path([[-3.0, 1.2, -9.0], [-19.4, 1.2, -9.0]], 3.0); F.hold(-19.4, 1.2, -9.0, 0.6);
    assert.equal(F.tr.angleLog().length, 0, mode + ' ' + core + ': no ledger');
    assert.equal(F.tr.angleTotal(), 0);
  }
  // No core named (beginRun(key) alone): the old rules.
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true, angle: ANGLE });
  tr.setActive(true, 'playground');
  tr.beginRun(T.runBoardKey('playground', 'deadbeef', 65, 'angle', 9));
  assert.equal(tr.angleRun(), false);
});

test('a mode switch mid-run (voidRun mode): an Angle run is voided, its waiting pops dropped, its line points off the session; nothing reaches the Acro board', () => {
  const E = engine();
  const acro = T.runBoardKey('playground', 'deadbeef', 65, 'acro', 9);
  E.path([[-3.0, 1.2, -9.0], [-11.0, 1.2, -9.0]], 3.0); E.hold(-11.0, 1.2, -9.0, 1.2);
  const lt = E.tr.angleTotal();
  assert.equal(lt, 53, 'piers 1 and 2');
  // A pop still waiting at the switch (two old tricks in one pop window).
  E.tr._award('yawspin', { dt: 0.004 }); E.tr._award('dive', { dt: 0.004 });
  assert.ok(E.tr.popQueue().length >= 2, 'one showing, one waiting');
  const shown = E.tr.popText();
  const sess = E.tr.session();
  assert.equal(E.tr.voidRun('mode'), true, 'voided');
  assert.equal(E.tr.session(), sess - lt, 'the line points off the session');
  assert.equal(E.tr.runState(), 'idle', 'voided');
  assert.equal(E.tr.runScore(), 0);
  assert.equal(E.tr.angleRun(), false);
  assert.equal(E.tr.runResult(), null, 'no result');
  assert.deepEqual(E.tr.popQueue(), [shown], 'the waiting pop dropped, the one showing left to finish');
  E.path([[-11.0, 1.2, -9.0], [-19.4, 1.2, -9.0]], 3.0); E.hold(-19.4, 1.2, -9.0, 0.6);
  assert.equal(E.tr.angleTotal(), lt, 'nothing more on the ledger');
  E.tick(T.RUN_S);
  assert.equal(E.tr.runBest(acro), 0, 'nothing on the Acro board');
  // The review's mixed run (acrolens/rekey.mjs): Prox, two Yaw Spins, a pole
  // Trippy on Angle, then Acro: on 625911c it banked 246 on the Acro board
  // (main 1129). Now the switch voids it (the page calls voidRun('mode'));
  // it banks nothing; the next takeoff flies a fresh Acro run.
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true, angle: ANGLE });
  tr.setActive(true, 'rig');
  const rAngle = T.runBoardKey('rig', '12345678', 65, 'angle', 9), rAcro = T.runBoardKey('rig', '12345678', 65, 'acro', 9);
  assert.equal(tr.beginRun(rAngle, { core: 'bf' }), true);
  tr._award('prox', { dt: 2, obj: 1, face: 'z+0' }); tr._award('yawspin', { dt: 1 }); tr._award('yawspin', { dt: 1 }); tr._award('trippy', { dt: 1, pole: 1 });
  assert.equal(tr.voidRun('mode'), true);
  assert.equal(tr.runState(), 'idle');
  tr._award('yawspin', { dt: 4 }); tr._award('flip', { dt: 1 });
  tr.step(null, 60);
  assert.equal(tr.runResult(), null);
  assert.equal(tr.runBest(rAcro), 0);
  assert.equal(tr.runBest(rAngle), 0);
  assert.equal(tr.beginRun(rAcro, { core: 'bf' }), true, 'a fresh Acro run');
  assert.equal(tr.angleRun(), false);
});

// A run begun in Acro scores the same after an Angle run voided by a mode
// switch: 30614 (34360 until a Barani paid 425, not 800, 2026-12-30). It was 34038 (acrolens/pure.mjs) until Acro's Immelmann went
// from 100 to 275 indoors (2026-12-23), and 34902 until the Building Dive left
// Acro and this list (2026-12-24).
test('an Acro run scores the same also after an Angle run voided by a switch to Acro', () => {
  const ids = ['flip', 'roll', 'yawspin', 'yawspin', 'maverick', 'splits', 'immelmann', 'cradle', 'orbit', 'prox', 'powerloop', 'sideloop', 'matty', 'juicyflick', 'snapback', 'halfmatty', 'halfmavvy', 'ham', 'trippy', 'barani', 'flip', 'flip'];
  for (const pre of [false, true]) {
    let clock = 1;
    const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: ANGLE });
    tr.setActive(true, 'house');
    const acro = T.runBoardKey('house', '12345678', 65, 'acro', 9);
    if (pre) {
      tr.beginRun(T.runBoardKey('house', '12345678', 65, 'angle', 9), { core: 'bf' });
      tr._award('yawspin', { dt: 2 }); tr._award('cradle', { dt: 1 });
      assert.equal(tr.voidRun('mode'), true);
    }
    assert.equal(tr.beginRun(acro, { core: 'bf' }), true);
    for (const [i, id] of ids.entries()) { clock += 0.7; tr._award(id, { dt: 0.7 + (i % 3) * 0.6, pole: i % 4 === 0, obj: 1, face: 'z+0', loops: i % 5 === 0 ? 2 : 0 }); }
    tr.step(null, 60);
    assert.equal(tr.runResult().score, 30614, pre ? 'after a voided Angle run' : 'pure');
    assert.equal(tr.runBest(acro), 30614);
  }
});

// Round-4 engine negatives (round4/ledger/neg/r4_engine.mjs, out/neg4/R_engine.txt).
function award(mode, core, id, o) {
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true, angle: ANGLE });
  tr.setActive(true, 'playground');
  tr.beginRun(T.runBoardKey('playground', 'deadbeef', core === 'js' ? 85 : 65, mode, 9), { core });
  tr.step(null, 5);
  const before = tr.popText();
  const got = tr._award(id, Object.assign({ obj: 1, face: 'z+0', dt: 0.5 }, o || {}));
  return { tr, got, popped: tr.popText() !== before };
}

test('R1 / R4: on an Angle run (bf) every old trick but the Yaw Spin, Cradle and Dive pays 0 and is not called; Acro (which has no Dive) and a js-core Angle run keep the old rules', () => {
  const want = { flip: 50, roll: 50, segflip: 75, segroll: 75, rewind: 350, halfmatty540: 450, antimatty: 250, jumprope: 100, doubledutch: 300, forani: 475, mattytwister: 350, powermatty: 300, ejectroll: 200, mavvyroll: 400, whiplash: 300, flipinvert: 75, rollinvert: 75, uhuh: 325, knifeedge: 150, opentrippy: 250, yawspin: 50, maverick: 100, splits: 100, immelmann: 100, dive: 100, cradle: 150, orbit: 75, prox: 150, powerloop: 200, sideloop: 200, matty: 200, juicyflick: 200, snapback: 200, rubik: 325, halfmatty: 350, halfmavvy: 400, cubik: 350, ham: 300, trippy: 500, barani: 750 };
  assert.deepEqual(T.TRICK_LIST.map((d) => d.id).sort(), Object.keys(want).sort(), 'every trick checked');
  for (const id of Object.keys(want)) {
    const a = award('angle', 'bf', id);
    if (L.ANGLE_OLD_PAY[id]) {
      assert.equal(Math.round(a.got), want[id], id + ' pays on Angle');
      assert.equal(a.tr.popText(), L.ANGLE_OLD_POPS[id] + ' +' + want[id], id + ' pops');
    } else {
      assert.equal(a.got, 0, id + ': 0 on Angle');
      assert.equal(a.popped, false, id + ': not called');
    }
    for (const [mode, core] of [['acro', 'bf'], ['angle', 'js']]) {
      const b = award(mode, core, id);
      assert.equal(Math.round(b.got), mode === 'acro' && id === 'immelmann' ? 250 : mode === 'acro' && id === 'dive' ? 0 : mode === 'acro' && id === 'barani' ? 400 : want[id], id + ' on ' + mode + ' ' + core);
      assert.equal(b.tr.popText(), T.trickName(id, 1, 1), id + ': the old pop');
    }
  }
  // Proximity on Angle pays 0 (the close pass is the Skim, 50: above); on Acro 150.
  const p = award('angle', 'bf', 'prox', { face: 'x+3' }); p.tr.step(null, 10);
  assert.equal(p.tr.runScore(), 0);
  const q = award('acro', 'bf', 'prox', { face: 'x+3' }); q.tr.step(null, 10);
  assert.equal(q.tr.runScore(), 150);
});

test('F1: a Yaw Spin pays once an Angle run; the next pops SPIN AGAIN +0; on Acro and the js core each pays as before', () => {
  let clock = 1;
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: ANGLE });
  tr.setActive(true, 'playground');
  tr.beginRun(T.runBoardKey('playground', 'deadbeef', 65, 'angle', 9), { core: 'bf' });
  const got = [];
  for (let k = 0; k < 3; k++) { clock += 4; got.push(Math.round(tr._award('yawspin', { dt: 4 }))); got.push(tr.popText()); }
  assert.deepEqual(got, [50, 'YAW SPIN +50', 0, 'SPIN AGAIN +0', 0, 'SPIN AGAIN +0']);
  tr.step(null, 10);
  assert.equal(tr.runScore(), 50);
  for (const [mode, core] of [['acro', 'bf'], ['angle', 'js']]) {
    const a = award(mode, core, 'yawspin', { dt: 4 });
    a.tr._award('yawspin', { dt: 4 }); a.tr._award('yawspin', { dt: 4 });
    a.tr.step(null, 10);
    assert.equal(a.tr.runScore(), 113, mode + ' ' + core + ': 50 + 38 + 25');
  }
});

test('pops: every element\'s string; the old tricks Angle still pays; a slide upgrade pops what it paid', () => {
  const pop = (row) => L.angleRowPop(row);
  assert.equal(pop({ kind: 'thread', vols: 1, pts: 50 }), 'GAP +50');
  assert.equal(pop({ kind: 'thread', vols: 2, pts: 75 }), 'DOUBLE GAP +75');
  assert.equal(pop({ kind: 'thread', vols: 3, pts: 100 }), 'TRIPLE GAP +100');
  assert.equal(pop({ kind: 'thread', vols: 14, pts: 100 }), 'TRIPLE GAP +100', '3+ volumes');
  assert.equal(pop({ kind: 'under', pts: 30 }), 'UNDER +30');
  assert.equal(pop({ kind: 'skim', pts: 50 }), 'CLOSE PASS +50');
  assert.equal(pop({ kind: 'slide', sub: 'sit', pts: 20 }), 'SLIDE SIT +20');
  assert.equal(pop({ kind: 'slide', sub: 'fly', pts: 40 }), 'SLIDE DOWN +40');
  assert.equal(pop({ kind: 'slide', sub: 'ride', pts: 60 }), 'SLIDE RIDE +60');
  assert.equal(pop({ kind: 'perch', pts: 65 }), 'PERCH +65');
  assert.equal(pop({ kind: 'orbit', pts: 100 }), 'ORBIT +100');
  assert.equal(pop({ kind: 'orbit', pole: 1, pts: 125 }), 'POLE ORBIT +125');
  assert.equal(pop({ kind: 'under', pts: 36.4 }), 'UNDER +36', 'whole points');
  assert.equal(L.angleOldPop('yawspin', 75), 'YAW SPIN +75');
  assert.equal(L.angleOldPop('cradle', 150), 'CRADLE +150');
  assert.equal(L.angleOldPop('dive', 100), 'DIVE +100', 'not "Building Dive"');
  assert.equal(L.ANGLE_SPIN_AGAIN_POP, 'SPIN AGAIN +0');
  // The longest (TRIPLE GAP +100) is 16 characters: no "· ONCE A RUN" form (414 px at 360 wide).
  assert.ok(!read('sim-tricks.js').includes('ONCE A RUN') && !read('sim-angle-line.js').includes('ONCE A RUN'));
});

test('the pop queue: two pays inside one pop window both show, first in first out, each shortened while one waits', () => {
  let clock = 10;
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: ANGLE });
  tr.setActive(true, 'playground');
  tr.beginRun(T.runBoardKey('playground', 'deadbeef', 65, 'angle', 9), { core: 'bf' });
  // Each pops what it paid (the combo's points for it).
  const y = Math.round(tr._award('yawspin', { dt: 1 }));
  assert.deepEqual(tr.popQueue(), ['YAW SPIN +' + y]);
  clock += 0.1;
  const d = Math.round(tr._award('dive', { dt: 0.1 }));
  clock += 0.1;
  const c = Math.round(tr._award('cradle', { dt: 0.1 }));
  assert.ok(y > 0 && d > 0 && c > 0);
  assert.deepEqual(tr.popQueue(), ['YAW SPIN +' + y, 'DIVE +' + d, 'CRADLE +' + c], 'both wait, in order');
  const at = (s) => { clock += s; tr.step(null, s); return tr.popText(); };
  assert.equal(at(0.3), 'YAW SPIN +' + y, `shown ${T.POP_QUEUED_S} s while others wait`);
  assert.equal(at(0.1), 'DIVE +' + d, 'the next at 0.55 s');
  assert.equal(at(T.POP_QUEUED_S), 'CRADLE +' + c, 'shortened too: one still waited behind it');
  assert.deepEqual(tr.popQueue(), ['CRADLE +' + c]);
  assert.equal(at(T.POP_S - 0.05), 'CRADLE +' + c, 'the last shows the whole POP_S');
  // A ledger pay and an old trick in one window: both, as NAME +POINTS.
  const E = engine();
  E.path([[-3.0, 1.2, -9.0], [-6.5, 1.2, -9.0]], 3.0);
  // The pier's gap pays once the pass is over (THREAD_MERGE_S): hover till it does.
  for (let i = 0; i < 500 && !E.tr.angleLog().some((r) => r.pts > 0); i++) E.S(-6.5, 1.2, -9.0);
  const first = E.tr.angleLog().filter((r) => r.pts > 0);
  assert.equal(first.length, 1);
  const ys = Math.round(E.tr._award('yawspin', { dt: 0.004 }));
  assert.deepEqual(E.tr.popQueue(), [L.angleRowPop(first[0]), 'YAW SPIN +' + ys]);
  // Pier 1 alone under the deck: thread 30 = Under 30, a tie F3 settles either way (one pays).
  assert.match(E.tr.popQueue()[0], /^(GAP|UNDER) \+30$/);
  // An Acro run keeps the one slot: the last trick called is what shows.
  const ac = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  ac.setActive(true, 'playground');
  ac.beginRun(T.runBoardKey('playground', 'deadbeef', 65, 'acro', 9), { core: 'bf' });
  ac._award('flip', { dt: 1 }); ac._award('roll', { dt: 0.1 });
  assert.deepEqual(ac.popQueue(), ['Roll']);
  ac._award('prox', { dt: 2, face: 'x+1' }); ac._award('prox', { dt: 0.1, face: 'x+1' });
  assert.deepEqual(ac.popQueue(), ['Proximity · SAME WALL'], 'a called-only pop takes the slot too');
});

// Angle pops in one window, queued (pushPop / advancePop).
function angleQ(map = 'playground') {
  const E = { clock: 10 };
  E.tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => E.clock, runs: true, angle: ANGLE });
  E.tr.setActive(true, map);
  E.tr.beginRun(T.runBoardKey(map, 'deadbeef', 65, 'angle', 9), { core: 'bf' });
  return E;
}

test('the pop queue keeps its order: two pays in one step after the showing pop has had its 0.55 s show in the order paid', () => {
  const E = angleQ();
  const y = Math.round(E.tr._award('yawspin', { dt: 1 }));
  E.clock += 0.7; E.tr.step(null, 0.7);
  const d = Math.round(E.tr._award('dive', {}));
  const c = Math.round(E.tr._award('cradle', {}));
  assert.equal(E.tr.popText(), 'YAW SPIN +' + y, 'cut to now, not yet moved on');
  assert.deepEqual(E.tr.popQueue(), ['YAW SPIN +' + y, 'DIVE +' + d, 'CRADLE +' + c]);
  E.clock += 0.01; E.tr.step(null, 0.01);
  assert.equal(E.tr.popText(), 'DIVE +' + d, 'the Dive, paid first, shows first');
});

test('a called-only pop (after an Angle run, or late in its close) waits behind the Angle pops; none is cut off', () => {
  // The run over (respawn) with two pops queued, then Proximity called 0.1 s later.
  let E = angleQ();
  const d = Math.round(E.tr._award('dive', { dt: 1 }));
  E.clock += 0.05; const c = Math.round(E.tr._award('cradle', { dt: 0.05 }));
  E.tr.endRun('respawn');
  E.clock += 0.1; E.tr._award('prox', { dt: 0.1, face: 'x+1' });
  assert.equal(E.tr.popText(), 'DIVE +' + d, 'the Dive still showing');
  assert.deepEqual(E.tr.popQueue(), ['DIVE +' + d, 'CRADLE +' + c, 'Proximity']);
  // Two more called: each waits its turn.
  E.clock += 0.01; E.tr._award('flip', { dt: 0.01 });
  E.clock += 0.01; E.tr._award('roll', { dt: 0.01 });
  assert.deepEqual(E.tr.popQueue().slice(3), [T.trickName('flip', 1, 1), T.trickName('roll', 1, 1)]);
  // Late in the close: a Dive flown after the time is called, NAME +0, behind the queue.
  E = angleQ();
  const y = Math.round(E.tr._award('yawspin', { dt: 1 }));
  E.clock += 0.05; const c2 = Math.round(E.tr._award('cradle', { dt: 0.05 }));
  E.tr._pend(true); E.clock += 0.01; E.tr.step(null, 60);
  assert.equal(E.tr.runState(), 'running', 'in the close');
  E.clock += 0.05; E.tr._award('dive', { dt: 0.05, late: true });
  assert.equal(E.tr.popText(), 'YAW SPIN +' + y);
  assert.deepEqual(E.tr.popQueue(), ['YAW SPIN +' + y, 'CRADLE +' + c2, 'DIVE +0']);
});

test('waiting pops are dropped when a run begins or is voided; the pop showing finishes', () => {
  let E = angleQ();
  const y = Math.round(E.tr._award('yawspin', { dt: 1 }));
  E.clock += 0.05; E.tr._award('dive', { dt: 0.05 });
  assert.equal(E.tr.voidRun('map'), true);
  assert.deepEqual(E.tr.popQueue(), ['YAW SPIN +' + y]);
  E = angleQ();
  E.tr._award('yawspin', { dt: 1 });
  E.clock += 0.05; E.tr._award('dive', { dt: 0.05 });
  E.tr.endRun('respawn');
  E.tr.runReady();
  const shown = E.tr.popText();
  assert.equal(E.tr.beginRun(T.runBoardKey('playground', 'deadbeef', 65, 'acro', 9), { core: 'bf' }), true);
  assert.deepEqual(E.tr.popQueue(), [shown], 'no Angle pop carried into the next run');
  E.clock += 0.01; E.tr._award('flip', { dt: 0.01 });
  assert.deepEqual(E.tr.popQueue(), [shown, T.trickName('flip', 1, 1)], 'an Acro pop waits for the Angle pop showing');
  E.clock += 2; E.tr.step(null, 2);
  E.clock += 0.01; E.tr._award('roll', { dt: 0.01 });
  E.clock += 0.01; E.tr._award('flip', { dt: 0.01 });
  assert.deepEqual(E.tr.popQueue(), [T.trickName('roll', 1, 1), T.trickName('flip', 1, 1)], 'called one step after another: each shows');
  E.clock += 2; E.tr.step(null, 2);
  E.clock += 0.2; E.tr._award('roll', { dt: 0.2 });
  E.clock += 0.2; E.tr.step(null, 0.2); E.tr._award('flip', { dt: 0.2 });
  assert.deepEqual(E.tr.popQueue(), [T.trickName('flip', 1, 1)], 'else the one slot, as on main');
});

// A stand-in document for the HUD (ensureHud): elements by id, the style's text.
function hudDoc() {
  const byId = new Map();
  const el = (tag) => {
    const e = { tagName: tag.toUpperCase(), id: '', className: '', textContent: '', style: {}, children: [] };
    Object.defineProperty(e, 'innerHTML', { set(h) { for (const m of h.matchAll(/id="([^"]+)"/g)) { const c = el('div'); c.id = m[1]; byId.set(c.id, c); } } });
    e.appendChild = (c) => { if (c.id) byId.set(c.id, c); e.children.push(c); return c; };
    e.querySelector = (q) => (q === '#trickBar>i' ? { style: {} } : byId.get(q.slice(1)) || null);
    e.addEventListener = () => {};
    e.setAttribute = () => {};
    return e;
  };
  const doc = { head: el('head'), body: el('body'), createElement: el, getElementById: (id) => byId.get(id) || null, addEventListener: () => {} };
  return doc;
}

test('the HUD: the pop box as wide as its text, wrapping only past the screen; no size of its own for a narrow portrait screen (the page\'s portrait touch column, sim.html body.port-touch, sizes every pop); #trickHud.ang while an Angle run flies', () => {
  const src = read('sim-tricks.js');
  const css = src.slice(src.indexOf('const HUD_CSS'), src.indexOf('function ensureHud'));
  assert.ok(css.includes("sans-serif;'\n  + 'width:max-content;max-width:calc(100vw - 16px)}'"), '#trickHud');
  assert.ok(!css.includes('nowrap'), 'a pop wider than the screen wraps');
  assert.ok(!css.includes('orientation:portrait') && !css.includes('font-size:22px'), 'no portrait pop size here');
  assert.ok(read('sim.html').includes('body.port-touch #trickPop{font-size:18px;letter-spacing:.12em;line-height:22px}'), 'the portrait touch column sizes the pop');
  // The class is on while an Angle run flies, off otherwise.
  for (const [mode, core, on] of [['angle', 'bf', true], ['acro', 'bf', false], ['angle', 'js', false]]) {
    let clock = 1;
    const doc = hudDoc();
    const tr = T.createTricks({ document: doc, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: ANGLE });
    tr.setActive(true, 'rig');
    tr.setHudOn(true);
    tr.frame();
    const hud = doc.getElementById('trickHud');
    assert.equal(hud.className, 'on', 'idle: ' + mode + ' ' + core);
    tr.beginRun(T.runBoardKey('rig', 'deadbeef', 65, mode, 9), { core });
    tr.frame();
    assert.equal(hud.className, on ? 'on ang' : 'on', mode + ' ' + core);
    clock += 1; tr.step(null, T.RUN_S);
    tr.frame();
    assert.equal(hud.className, 'on', 'done: ' + mode + ' ' + core);
  }
  const html = read('sim.html');
  assert.ok(html.includes('body.land-touch #trickPop{font-size:20px}'), 'landscape row 3 at 20 px (more specific than the portrait rule)');
  // The flow multiplier shows beside a ledger pop (#trickMul), never as its own pay.
  assert.ok(src.includes("flowOn ? ('FLOW ×' + popFlow.toFixed(1))"));
});

test('sim.html hands the Angle line what the maps know, the core it flies, and why the quad disarmed', () => {
  const html = read('sim.html');
  assert.ok(html.includes('perches:PLAYGROUND.perches,'));
  assert.ok(html.includes('start:(m)=>{const q=freestyleStart(m);return q?{x:q.x/WS,y:q.y/WS,z:q.z/WS}:null;},'));
  assert.ok(html.includes('underNever:{playground:PLAYGROUND.boxes,house:HOUSE_YARD.boxes},'));
  assert.match(html, /import \{PLAYGROUND\} from "\.\/sim-playground\.js\?v=[0-9a-f]{12}";/);
  assert.match(html, /import \{HOUSE_YARD\} from "\.\/sim-house-yard\.js\?v=[0-9a-f]{12}";/);
  assert.ok(html.includes("&&!builderOn&&(fsMode()!=='angle'||core.kind==='bf')){"), 'no Angle run on the js core');
  assert.ok(html.includes('tricks.beginRun(fsKey(mode),{core:core.kind});'));
  // The map's one-time Angle work (angleWarm) once its colliders and gaps are set: after a map load, and at
  // boot (the first map loads before tricks exists).
  const warm = 'tricks.angleWarm(colliders,trickGaps,WS);';
  assert.ok(html.includes('try{if(tricks){tricks.setMap(currentMap);tricks.setActive(isFreeFlight(currentTrackObj,activeTrackId),currentMap);' + warm + '}}catch(e){}'), 'after a map load');
  assert.ok(html.includes('try{tricks.setActive(isFreeFlight(currentTrackObj,activeTrackId),currentMap);' + warm + '}catch(e){}'), 'at boot');
  // The disarm's source, read at the sample the core is first seen disarmed.
  assert.ok(html.includes("if(trickWasArmed&&!s.armed){trickDisarmSeen=trickDisarmBy;trickDisarmBy='';tricks.noteDisarm(trickDisarmSeen);}"));
  assert.ok(html.includes("trickSample.disarmBy=s.armed?'':trickDisarmSeen;"));
  for (const by of ["noteTrickDisarm('easy-'+out.reason);", "noteTrickDisarm('button');", "noteTrickDisarm('switch');", "noteTrickDisarm('pond');"]) assert.ok(html.includes(by), by);
  // Every sample field the ledger reads is one onTrickSample sets.
  const body = html.slice(html.indexOf('function onTrickSample(){'), html.indexOf('function onGhostSample(){'));
  for (const f of ['wx', 'wy', 'wz', 'speed', 'vz', 'clearance', 'armed', 'colliders', 'ws', 'gaps', 'contactFlags', 'disarmBy', 'qx', 'qy', 'ox', 'oy', 'oz', 'throttle']) {
    assert.ok(body.includes('trickSample.' + f + '='), f);
  }
});

test('a disarm\'s source reaches the ledger: easy-landed keeps the flow, a button disarm resets it', () => {
  for (const [by, resets] of [['easy-landed', false], ['button', true], ['easy-crash', true]]) {
    const R = mk();
    R.hold(0, 1.5, 12, 0.3);
    R.hold(0, 1.5, 12, 0.3, { armed: false, by });
    const rs = R.A.log().filter((r) => r.kind === 'reset').map((r) => r.key);
    assert.equal(rs.length > 0, resets, by + ': ' + JSON.stringify(rs));
  }
});

test('a disarm down and still keeps the flow whoever did it; a crash, stuck or turtle disarm there resets it', () => {
  for (const [by, spd, resets, q = 0] of [['', 0, true, 1], ['', 0, true, 0.6], ['button', 0, true, 1], ['', 0, false, 0.3], ['', 0, false], ['button', 0, false], ['switch', 0.2, false], ['switch', 1, true], ['easy-stuck', 0, true], ['easy-crash', 0, true], ['easy-turtle', 0, true]]) {
    const R = mk();
    R.hold(0, 0.03, 12, 0.5, { cf: 1, spd, q });
    R.hold(0, 0.03, 12, 0.3, { cf: 1, spd, armed: false, by, q });
    const rs = R.A.log().filter((r) => r.kind === 'reset').map((r) => r.key);
    assert.equal(rs.length > 0, resets, `${by || 'a radio'}${q ? ', tipped' : ''} at ${spd} m/s: ${JSON.stringify(rs)}`);
  }
});

test('Slide: disarmed on the bed it came down on (or in the air over it, on the bed within OFF_PEND_S), the ride pays; disarmed in the air longer, or by Easy\'s crash or stuck, it does not', () => {
  const BED = [[-0.9, 2.86, -9], [0.9, 1.76, -9], [2.1, 1.2, -9], [3.3, 0.74, -9], [4.1, 0.53, -9]];
  // air: seconds disarmed over the bed before the first contact (0 = disarmed on the bed).
  const ride = (by, touch, air = 0.6) => {
    const R = mk();
    R.hold(-0.9, touch ? 2.86 : 3.4, -9, 0.4, { cf: touch ? 4 : 0 });
    if (!touch) R.hold(-0.9, 3.4, -9, air, { armed: false, by });
    R.path(BED, 2, { cf: 4, armed: false, by });
    R.path([[4.1, 0.53, -9], [5.6, 1.1, -9], [8.5, 1.5, -9]], 2);
    return R.A.log().filter((r) => r.kind === 'slide').map((r) => [r.sub || r.note, r.pts]);
  };
  for (const by of ['', 'button', 'switch', 'easy-landed']) assert.deepEqual(ride(by, true), [['ride', 60]], by || 'a radio');
  for (const by of ['easy-crash', 'easy-stuck', 'pond']) assert.deepEqual(ride(by, true), [['dead ride (disarmed off the slide)', 0]], by);
  for (const by of ['', 'button', 'switch']) assert.deepEqual(ride(by, false), [['dead ride (disarmed off the slide)', 0]], (by || 'a radio') + ', in the air 0.6 s');
  // Owner's TX16S flights 2026-12-18: the switch landed 20 ms and 240 ms before the bed's first contact. Both pay,
  // and the flow holds (no 'disarm' reset).
  for (const air of [0.02, 0.24, 0.45]) {
    for (const by of ['', 'switch']) assert.deepEqual(ride(by, false, air), [['ride', 60]], (by || 'a radio') + ', off ' + air + ' s before the bed');
  }
  for (const by of ['easy-crash', 'easy-stuck']) assert.deepEqual(ride(by, false, 0.1), [['dead ride (disarmed off the slide)', 0]], by + ', in the air');
  // In a bounce off the bed with no landing back on it: the flow goes with it (once OFF_PEND_S has passed).
  const R = mk();
  R.hold(-0.9, 2.86, -9, 0.4, { cf: 4 }); R.hold(-0.9, 3.1, -9, 0.2); R.hold(-0.9, 3.1, -9, 0.7, { armed: false });
  assert.deepEqual(R.A.log().filter((r) => r.kind === 'reset').map((r) => r.key), ['disarm button']);
});

test('Slide: flown down, set on the bed near its end and disarmed there pays the fly-down (40) still, not a sit', () => {
  const R = mk();
  R.path([[-1.2, 3.3, -9], [-0.3, 2.75, -9], [0.9, 2.05, -9], [2.1, 1.5, -9]], 1.5);
  R.path([[2.1, 1.2, -9], [2.2, 1.17, -9]], 1.2, { cf: 4 });
  R.path([[2.2, 1.17, -9], [3.3, 0.74, -9], [5.0, 0.29, -9]], 1.8, { cf: 4, armed: false });
  R.path([[5.0, 0.2, -9], [6.5, 0.05, -9]], 1.8, { armed: false, cf: 1 }); R.hold(6.5, 0.05, -9, 0.5, { armed: false, cf: 1 });
  assert.deepEqual(R.A.log().filter((r) => r.kind === 'slide').map((r) => [r.sub || r.note, r.pts]), [['fly', 40]]);
});

test('it is registered as sim-tricks.js is: imported by it, stamped, published', () => {
  assert.match(read('sim-tricks.js'), /\} from '\.\/sim-angle-line\.js\?v=[0-9a-f]{12}';/);
  assert.match(read('scripts/ci/stamp_asset_cache.py'), /"sim-angle-line\.js",/);
});

test('the Angle board key carries SCORE_VER; Acro keys carry ACRO_SCORE_VER', () => {
  assert.equal(T.SCORE_VER, 1);
  assert.equal(T.runBoardKey('bando', '0a0b0c0d', 75, 'angle', 9), 'f.bando.0a0b0c0d.75.angle.p9.s1');
  assert.equal(T.runBoardKey('bando', '0a0b0c0d', 75, 'acro', 9), 'f.bando.0a0b0c0d.75.acro.p9.a3');
  const s = T.emptyStore();
  assert.equal(T.recordRun(s, T.runBoardKey('playground', 'deadbeef', 65, 'angle', 9), 130), true, 'a key the store keeps');
  assert.deepEqual({ playground: [...T.medalLines('playground', 'angle')], rig: [...T.medalLines('rig', 'angle')], depot: [...T.medalLines('depot', 'angle')], house: [...T.medalLines('house', 'angle')], bando: [...T.medalLines('bando', 'angle')] },
    { playground: [130, 275, 400], rig: [110, 400, 500], depot: [80, 375, 450], house: [80, 425, 575], bando: [100, 475, 575] });
});

test('free flight: one unbroken pass along a wall is one CLOSE PASS, not one every 2.5 s; a second pass of it is called again', () => {
  const R = mk({ free: true }), one = () => { R.path([[-18, 0.5, -14.6], [14, 0.5, -14.6]], 4); R.hold(14, 0.8, -10, 1.5); };
  one();
  assert.equal(paid(R.A, 'skim').length, 1, JSON.stringify(R.A.log()));
  one();
  assert.equal(paid(R.A, 'skim').length, 2);
});

test('a gap entered in free flight, landed in and left in a run is no pass in it; flown whole after, it pays', () => {
  let now = 0, p = null;
  const M = MAPS.depot, tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => now, runs: true, angle: ANGLE });
  tr.setActive(true, 'depot'); tr.setAngleFlight(true);
  const go = (q, o = {}) => {
    const v = p ? q.map((c, i) => (c - p[i]) / dt) : [0, 0, 0]; p = q; now += dt;
    tr.step({ qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: q[0] * ws, wy: q[1] * ws, wz: q[2] * ws, alt: q[1], speed: Math.hypot(...v), vx: -v[2], vy: -v[0], vz: v[1], clearance: o.clr != null ? o.clr : q[1],
      throttle: 0.5, armed: true, colliders: M.colliders, ws, gaps: M.gaps, frameW: 0.09, contactFlags: o.cf || 0 }, dt);
  };
  const line = (b, v) => { const a = p, n = Math.max(1, Math.round(Math.hypot(...b.map((c, i) => c - a[i])) / v / dt)); for (let k = 1; k <= n; k++) go(a.map((c, i) => c + (b[i] - c) * k / n)); };
  const sit = (s, o) => { for (let k = 0; k < s / dt; k++) go(p.slice(), o); };
  go([7, 0.5, -3.94]); line([9, 0.5, -3.94], 3); line([9, 0.012, -3.94], 1); sit(0.7, { cf: 1, clr: 0 });
  assert.ok(tr.beginRun(T.runBoardKey('depot', 'abcdef1', 65, 'angle', 9), { core: 'bf' }) && tr.angleRun());
  line([9, 0.5, -3.94], 1); line([12, 0.5, -3.94], 4); sit(1.2);
  assert.equal(tr.runScore(), 0, 'half a gap: ' + JSON.stringify(tr.angleLog()));
  line([7, 0.5, -3.94], 4); sit(1.2);
  assert.ok(tr.runScore() > 0, 'the whole of it');
});

// ---- Ruled 2026-12-17: repeats are called, a brush is no hard hit, one tube pass pays one thing ----

test('a long wall in a run: one CLOSE PASS, no AGAIN while the pass goes on; back on it after a break, CLOSE PASS AGAIN +0', () => {
  const again = [];
  const R = mk({ again }), one = () => { R.path([[-18, 0.5, -14.6], [14, 0.5, -14.6]], 4); R.hold(14, 0.8, -10, 1.5); };
  one();   // the wall the free-flight test flies: 8 s along it
  assert.equal(paid(R.A, 'skim').length, 1, JSON.stringify(R.A.log().filter((r) => r.kind === 'skim')));
  assert.deepEqual(again, [], 'one long pass is one call');
  R.hold(14, 0.8, -10, 3);
  one();
  assert.equal(paid(R.A, 'skim').length, 1);
  assert.deepEqual(again, ['CLOSE PASS AGAIN +0']);
});

test('a hard hit needs real speed lost: a brush along a box keeps the flow; a stop against it is a hard hit', () => {
  // The start deck's edge (the open slide's top, x -1.5, y 3.1): along it at 2.5 m/s, touching, velocity kept.
  const R = mk({ vel: true });
  R.path([[-6, 3.12, -9], [-1.6, 3.12, -9]], 2.5);
  R.path([[-1.6, 3.12, -9], [-1.4, 3.12, -9]], 2.5, { cf: 2 });
  R.path([[-1.4, 3.12, -9], [-1.2, 3.2, -9]], 2.5);
  R.hold(-1.2, 3.2, -9, 0.2);
  const brush = R.A.log().filter((r) => r.kind === 'brush');
  assert.equal(brush.length, 1, JSON.stringify(R.A.log()));
  assert.ok(brush[0].note.includes('lost 0.'), brush[0].note);
  assert.equal(R.A.log().filter((r) => r.kind === 'reset').length, 0);
  // Into it and stopped: it loses the whole 3 m/s.
  const W = mk({ vel: true });
  W.path([[-6, 2.0, -9], [-2.0, 2.0, -9]], 3);
  W.step(-2.0, 2.0, -9, { cf: 2, spd: 3 });   // the contact sample: stopped dead against it
  W.hold(-2.0, 2.0, -9, 0.1, { cf: 2 });
  W.hold(-2.0, 2.0, -9, 0.3);
  const rs = W.A.log().filter((r) => r.kind === 'reset');
  assert.equal(rs.length, 1, JSON.stringify(W.A.log()));
  assert.match(rs[0].note, /^hard hit 3\.0 m\/s, lost [1-9]/);
  // No velocity on the sample: the old speed rule.
  const O = mk();
  O.path([[-6, 3.12, -9], [-1.6, 3.12, -9]], 2.5);
  O.path([[-1.6, 3.12, -9], [-1.4, 3.12, -9]], 2.5, { cf: 2 });
  assert.equal(O.A.log().filter((r) => r.kind === 'reset').length, 1);
});

// The tube (x -2.875 .. -2.125, its bed from y 4.60 at z -7.8 to 0.24 at z 2.0), flown down its middle.
const TUBE = [[-7.8, 4.60], [-6.4, 3.79], [-3.8, 2.41], [-1.2, 1.25], [0.4, 0.67], [2.0, 0.24]];
const tubeBed = (z) => { for (let i = 1; i < TUBE.length; i++) if (z <= TUBE[i][0]) return TUBE[i - 1][1] + (TUBE[i][1] - TUBE[i - 1][1]) * (z - TUBE[i - 1][0]) / (TUBE[i][0] - TUBE[i - 1][0]); return 0.24; };
const tubeVols = PG.gaps.filter((g) => { const cx = (g.min.x + g.max.x) / 2 / ws, cz = (g.min.z + g.max.z) / 2 / ws; return cx > -2.875 && cx < -2.125 && cz > -7.8 && cz < 2.0; });
function tube(R, h, cfAt, v = 3, after = null) {
  const n = Math.ceil(10.5 / (v * dt));
  let pz = -7.6;
  for (let i = 1; i <= n; i++) {
    const z = -7.6 + 10.5 * i / n;
    let pass = null;
    const y = (z <= 2.0 ? tubeBed(z) : 0.24) + h + (z > 2.0 ? (z - 2.0) * 0.5 : 0);
    // As the page's detector: a volume is passed only inside its height band.
    for (const g of tubeVols) { const cz = (g.min.z + g.max.z) / 2 / ws; if ((pz - cz) * (z - cz) <= 0 && y >= g.min.y / ws && y <= g.max.y / ws) pass = g; }
    R.step(-2.5, y, z, { spd: v, pass, cf: z <= 2.0 ? cfAt(z) : 0, clearance: z > 2.0 ? 0.5 : h });
    pz = z;
  }
  if (after) after();
  R.hold(-2.5, 3, 6, 1.5, { clearance: 2 });
}

test('the tube: one pass pays one thing. Clean through = its gaps; touch-and-go = the gaps up to SLIDE DOWN; ridden = the Slide alone', () => {
  assert.ok(tubeVols.length >= 3, 'the tube has gap volumes: ' + tubeVols.length);
  const clean = mk(); tube(clean, 0.25, () => 0);
  assert.equal(paid(clean.A, 'slide').length, 0);
  const cleanGap = paid(clean.A, 'thread').reduce((q, r) => q + r.pts, 0);
  assert.ok(cleanGap > L.SLIDE_FLY, 'clean through pays the gaps in full: ' + cleanGap);
  // Touched every 2 m for 0.1 s: never a Slide (short rides), the gaps capped at SLIDE DOWN.
  const tag = mk(); tube(tag, 0.1, (z) => ((z + 10) % 2 < 0.3 ? 6 : 0));
  assert.equal(paid(tag.A, 'slide').length, 0, JSON.stringify(tag.A.log().filter((r) => r.kind === 'slide')));
  const tagRows = paid(tag.A, 'thread');
  assert.equal(tagRows.reduce((q, r) => q + r.pts, 0), L.SLIDE_FLY, JSON.stringify(tag.A.log().filter((r) => r.kind === 'thread')));
  assert.match(tagRows[0].note, /touch-and-go/);
  // On the bed the whole way: the Slide pays, the gaps are the same pass.
  const ride = mk(); tube(ride, 0.02, () => 6);
  assert.equal(paid(ride.A, 'thread').length, 0, JSON.stringify(ride.A.log().filter((r) => r.kind === 'thread')));
  assert.equal(paid(ride.A, 'slide').length, 1);
  assert.ok(refused(ride.A, 'thread').every((r) => /tube ridden/.test(r.note)));
});

test('the tube: a hard hit after a clean exit, while its gaps wait to be priced, does not void them (review 2026-12-17)', () => {
  const R = mk({ vel: true });
  tube(R, 0.25, () => 0, 3, () => {
    R.path([[-2.5, 2.1, 3.3], [-2.5, 2.1, 4.0]], 3);
    R.step(-2.5, 2.1, 4.0, { cf: 2, spd: 3 });   // stopped dead against something
    R.hold(-2.5, 2.1, 4.0, 0.1, { cf: 2 });
  });
  assert.equal(R.A.log().filter((r) => r.kind === 'reset' && /hard hit/.test(r.note)).length, 1, JSON.stringify(R.A.log()));
  assert.ok(paid(R.A, 'thread').reduce((q, r) => q + r.pts, 0) > L.SLIDE_FLY, JSON.stringify(R.A.log().filter((r) => r.kind === 'thread')));
});

test('a brush then a floor slam within 1 s is a crash dated at the brush (as the old speed rule had it); a brush alone is not', () => {
  const run = (slam) => {
    const R = mk({ vel: true });
    bridge(R, -2, -6.4, 1.0, 3);   // through the bridge's first pier at 1 m
    R.path([[-6.4, 1.0, -9.0], [-6.4, 1.0, -9.4]], 3, { cf: 2 });   // grazing it, speed kept
    R.path([[-6.4, 1.0, -9.4], [-6.4, 1.0, -11.5]], 5);             // out from under the bridge
    if (slam) R.path([[-6.4, 1.0, -11.5], [-6.4, 0.012, -11.6]], 4.5);   // and down onto the floor
    R.hold(-6.4, slam ? 0.012 : 1.0, slam ? -11.6 : -11.5, 1.5, slam ? { cf: 1, clearance: 0 } : {});
    return R.A.log();
  };
  const kept = run(false), slam = run(true);
  assert.ok(kept.some((r) => r.kind === 'brush'), JSON.stringify(kept));
  assert.equal(kept.filter((r) => r.kind === 'reset').length, 0, JSON.stringify(kept));
  assert.ok(slam.some((r) => r.kind === 'reset' && /after a brush: a crash/.test(r.note)), JSON.stringify(slam));
});

test('the tube: a pass near its roof (over the gap volumes) or tapping it still pays (owner 2026-12-17: nothing popped)', () => {
  // 0.72 m over the bed: above every tube volume's band (0.15-0.7 m), under the roof.
  const clean = mk(); tube(clean, 0.72, () => 0);
  const cg = paid(clean.A, 'thread');
  assert.equal(cg.length, 1, JSON.stringify(clean.A.log()));
  assert.ok(cg[0].vols >= 10 && cg[0].pts > L.SLIDE_FLY, JSON.stringify(cg));
  // The same, tapping the roof or bed every 2 m: touch-and-go, the gaps up to SLIDE DOWN.
  const tap = mk(); tube(tap, 0.72, (z) => ((z + 10) % 2 < 0.3 ? 4 : 0));
  assert.equal(paid(tap.A).reduce((q, r) => q + r.pts, 0), L.SLIDE_FLY, JSON.stringify(tap.A.log()));
});

test('a close pass along the tube roof pays: the tube pays no Slide for flying over it', () => {
  const R = mk();
  // Along the roof's top, about 0.25 m over it, down the roofed part of the tube (past its open mouth), then up.
  const n = Math.ceil(5 / (4 * dt));
  for (let i = 0; i <= n; i++) { const z = -6 + 5 * i / n; R.step(-2.5, tubeBed(z) + 1.2, z, { spd: 4, clearance: 'scan' }); }
  R.path([[-2.5, tubeBed(-1) + 1.2, -1], [-2.5, 5, -0.5]], 4);
  R.hold(-2.5, 5, -0.5, 2, { clearance: 2 });
  assert.equal(paid(R.A, 'skim').length, 1, JSON.stringify(R.A.log()));
  assert.ok(!R.A.log().some((r) => r.kind === 'skim' && /over a slide/.test(r.note || '')), JSON.stringify(R.A.log()));
});
