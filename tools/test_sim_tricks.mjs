// Unit tests for freestyle trick detection + combo scoring.
// Maneuver classifier: one segment → one label. Physics library uses real
// quadphysics.js stick scripts. Node stdlib only:
//   node --test tools/test_sim_tricks.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  TRICKS_KEY, TRICK_LIST, TRICK_BY_ID, STORE_VER, COMBO_WINDOW_S, RATE_START,
  formatScore, formatScoreFull, comboMul, varietyMul, uniqueBonus, scoreTrick,
  b2bMul, execMul, nextStreak, trickPoints, mapIsIndoor,
  upZOf, headingOf, bodyDelta, scanClearance, unwrapDelta, classifyFeat, featView,
  emptyStore, normalizeStore, loadStore, saveStore, recordBest, bestLine, bestForMap,
  makeDetector, resetDetector, stepDetector, encodeRecJson, REC_KEYS,
  makeCombo, resetCombo, pushCombo, comboRemain,
  createTricks, makeFeat, trickLineupText, TRIPPY_POLE_MUL, TRIPPY_TAIL, ORBIT_TAIL,
  trickName, MANEUVER_MAX_S, MANEUVER_SUSTAIN_S,
  PHASE_SPECS, matchSpec, MAV_GAP_MUL, PH_SLOP, MERGE_GAP_S, TWIST_SPD, CRADLE, makeCradleGate, cradlePosts,
  runBest, medalFor, RUN_S, LOOP, pendingCalls,
} from '../sim-tricks.js';
import { QuadPhysics, PRESETS } from '../quadphysics.js';
import { createTrickLog } from '../sim-trick-log.js';
import { mapThrottle3d } from '../sim-3d.js';
import { rateSetpoint, pilotRatesDefault } from '../sim-rates.js';
import { createBfCore, emptyState, boxToModule } from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';
import { BACKYARD_PLAY, CITY_PLAY, RIG_PLAY, buildMap, mapGaps } from '../sim-maps.js';
import { MAPS } from '../sim-tracks.js';
import * as THREE from '../vendor/three.module.min.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = readFileSync(join(root, 'sim-tricks.js'), 'utf8');
const simSrc = existsSync(join(root, 'sim.html')) ? readFileSync(join(root, 'sim.html'), 'utf8') : '';
const docs = existsSync(join(root, 'docs/sim-tricks.md')) ? readFileSync(join(root, 'docs/sim-tricks.md'), 'utf8') : '';
const WS = 3.5;

function memStore() {
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    keys: () => [...mem.keys()],
  };
}

function qpSample(qp, extra) {
  const e = extra || {};
  const q = qp.quaternion, om = qp.omega, p = qp.position, v = qp.velocity;
  return {
    qx: q.x, qy: q.y, qz: q.z, qw: q.w,
    ox: om.x, oy: om.y, oz: om.z,
    wx: p.x * WS, wy: p.z * WS, wz: -p.y * WS,
    alt: p.z,
    speed: Math.hypot(v.x, v.y, v.z),
    vx: v.x, vy: v.y, vz: v.z,
    clearance: e.clearance == null ? Math.max(0.35, p.z) : e.clearance,
    throttle: e.thr == null ? 0.5 : e.thr,
    armed: qp.armed,
    colliders: e.colliders || null,
    gaps: e.gaps || null,
    frameW: e.frameW || 0,
    ws: WS,
    sr: e.sr || 0, sp: e.sp || 0, sy: e.sy || 0,
  };
}

const ON_ANGLE = (d) => { d.acro = 0; };
function fly(phases, opts) {
  const o = opts || {};
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro');
  qp.setPhysicsHz(500);
  if (o.threeD) qp.setThreeD(true);
  qp.reset({ x: o.x0 || 0, y: o.y0 || 0, z: o.z0 == null ? 8 : o.z0 });
  if (o.quat) {
    qp.quaternion.x = o.quat.x; qp.quaternion.y = o.quat.y;
    qp.quaternion.z = o.quat.z; qp.quaternion.w = o.quat.w;
  }
  qp.arm();
  if (o.vx) qp.velocity.x = o.vx;
  if (o.vy) qp.velocity.y = o.vy;
  if (o.vz) qp.velocity.z = o.vz;
  const d = makeDetector();
  const hits = [];
  const dt = 1 / 60;
  resetDetector(d, qpSample(qp, { thr: 0.5, clearance: o.clearance, colliders: o.colliders, gaps: o.gaps }));
  d.lockout = 0;
  // o.pre(d): the detector as the last trick left it.
  if (o.pre) o.pre(d);
  let t = 0, phaseI = 0, phaseT = 0;
  const maxT = o.maxT || 3.2;
  while (t < maxT) {
    const ph = phases[Math.min(phaseI, phases.length - 1)];
    let thr = ph.thr == null ? 0.55 : ph.thr;
    if (o.threeD) thr = mapThrottle3d(thr);
    const sp = ph.worldYaw ? worldYawRates(qp.quaternion, ph.worldYaw) : { roll: ph.roll || 0, pitch: ph.pitch || 0, yaw: ph.yaw || 0 };
    qp.step(dt, sp, thr, { r: 0, p: 0, y: 0 });
    if (!o.allowFloor && qp.position.z < 0.4) {
      qp.position.z = 0.4;
      if (qp.velocity.z < 0) qp.velocity.z *= 0.15;
    }
    const ev = stepDetector(d, qpSample(qp, { thr, clearance: o.clearance, colliders: o.colliders, gaps: o.gaps }), dt);
    if (ev && TRICK_BY_ID[ev]) hits.push(ev);
    t += dt; phaseT += dt;
    if (ph.t != null && phaseT >= ph.t && phaseI < phases.length - 1) { phaseI++; phaseT = 0; }
  }
  return { hits, last: d.lastId, why: d.lastWhy, feat: d.lastFeat, view: featView(d.lastFeat), pole: d.lastPole, obj: d.lastObj, gapSeq: d.gapSeq, gapNote: d.gapNote, loops: d.lastLoops, gapBack: d.lastGapBack, verdicts: d.lg.out.slice(), sloppy: d.lastSloppy, bump: d.lastBump };
}

// A pilot's yaw about the world vertical at w rad/s, as body rates for the
// attitude q: what cyclic roll and pitch with yaw make of a tilted spin (the
// thrust then swings round, and the path orbits).
function worldYawRates(q, w) {
  return {
    roll: 2 * (q.x * q.z - q.w * q.y) * w,
    pitch: 2 * (q.y * q.z + q.w * q.x) * w,
    yaw: (1 - 2 * (q.x * q.x + q.y * q.y)) * w,
  };
}

function labels(r) { return r.hits.slice(); }

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const WHOOP_ACTUAL = {
  type: 'ACTUAL',
  roll: { rcRate: 2.0, srate: 74, expo: 0.56 },
  pitch: { rcRate: 2.0, srate: 74, expo: 0.56 },
  yaw: { rcRate: 1.8, srate: 62, expo: 0.50 },
};
const WHOOP_KISS = {
  type: 'KISS',
  roll: { rcRate: 1.10, srate: 0.72, expo: 0.25 },
  pitch: { rcRate: 1.10, srate: 0.72, expo: 0.25 },
  yaw: { rcRate: 1.10, srate: 0.72, expo: 0.25 },
};

function mulberry(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function flyPilot(phases, opts) {
  const o = opts || {};
  const rates = o.rates || WHOOP_ACTUAL;
  const rng = mulberry(o.seed == null ? 7 : o.seed);
  const noise = o.noise == null ? 0.06 : o.noise;
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro');
  qp.setPhysicsHz(500);
  if (o.threeD) qp.setThreeD(true);
  qp.reset({ x: o.x0 || 0, y: o.y0 || 0, z: o.z0 == null ? 8 : o.z0 });
  if (o.quat) {
    qp.quaternion.x = o.quat.x; qp.quaternion.y = o.quat.y;
    qp.quaternion.z = o.quat.z; qp.quaternion.w = o.quat.w;
  }
  qp.arm();
  if (o.vx) qp.velocity.x = o.vx;
  if (o.vy) qp.velocity.y = o.vy;
  if (o.vz) qp.velocity.z = o.vz;
  const d = makeDetector();
  const hits = [];
  const dt = 1 / 60;
  resetDetector(d, qpSample(qp, { thr: 0.5, clearance: o.clearance, colliders: o.colliders }));
  d.lockout = 0;
  if (o.pre) o.pre(d);
  let t = 0, phaseI = 0, phaseT = 0;
  const maxT = o.maxT || 3.6;
  while (t < maxT) {
    const ph = phases[Math.min(phaseI, phases.length - 1)];
    let thr = ph.thr == null ? 0.55 : ph.thr;
    if (o.thrWobble) thr = Math.max(0, Math.min(1, thr + (rng() - 0.5) * o.thrWobble));
    if (o.threeD) thr = mapThrottle3d(thr);
    const stickVal = (key) => {
      const raw = ph[key] || 0;
      const n = raw === 0 ? (rng() - 0.5) * noise * 0.4 : raw + (rng() - 0.5) * noise;
      return Math.max(-1, Math.min(1, n));
    };
    const sr = stickVal('rollS'), sp = stickVal('pitchS'), sy = stickVal('yawS');
    qp.step(dt, {
      roll: rateSetpoint(rates.type, sr, rates.roll) * DEG,
      pitch: rateSetpoint(rates.type, sp, rates.pitch) * DEG,
      yaw: rateSetpoint(rates.type, sy, rates.yaw) * DEG,
    }, thr, { r: 0, p: 0, y: 0 });
    if (!o.allowFloor && qp.position.z < 0.4) {
      qp.position.z = 0.4;
      if (qp.velocity.z < 0) qp.velocity.z *= 0.15;
    }
    const ev = stepDetector(d, qpSample(qp, { thr, clearance: o.clearance, colliders: o.colliders, sr, sp, sy }), dt);
    if (ev && TRICK_BY_ID[ev]) hits.push(ev);
    t += dt; phaseT += dt;
    if (ph.t != null && phaseT >= ph.t && phaseI < phases.length - 1) { phaseI++; phaseT = 0; }
  }
  return { hits, last: d.lastId, why: d.lastWhy, feat: d.lastFeat, view: featView(d.lastFeat) };
}

const GAP_COLS = [
  { min: { x: 8, y: 0, z: -10 }, max: { x: 22, y: 12, z: -0.85 } },
  { min: { x: 8, y: 0, z: 0.85 }, max: { x: 22, y: 12, z: 10 } },
  { min: { x: 8, y: 4.4, z: -10 }, max: { x: 22, y: 10, z: 10 } },
];
// GAP_COLS' opening as an authored gap volume, flown along x.
const GAP_VOLS = [{ name: 'test gap', axis: 'x', min: { x: 8, y: 0, z: -0.85 }, max: { x: 22, y: 4.4, z: 0.85 } }];
// Two walls 0.36 m apart (0.18 m each side of the path) and nothing over it.
const SLOT_COLS = [
  { min: { x: 8, y: 0, z: -10 }, max: { x: 22, y: 12, z: -0.63 } },
  { min: { x: 8, y: 0, z: 0.63 }, max: { x: 22, y: 12, z: 10 } },
];
const WALL_COLS = [
  { min: { x: -4, y: 0, z: 1.05 }, max: { x: 40, y: 14, z: 10 } },
];
const OBJ_BAR = [
  { min: { x: 8, y: 7, z: -3 }, max: { x: 18, y: 10.5, z: 3 } },
];
const OBJ_POLE = [
  { min: { x: 6, y: 0, z: -0.7 }, max: { x: 7.4, y: 12, z: 0.7 } },
];
const OBJ_TREE = [
  { min: { x: 8, y: 0, z: -1.0 }, max: { x: 10.2, y: 16, z: 1.0 } },
];
// The phase matcher's objects (metres: x along the flight, y the altitude),
// each placed round the path its flight flies and clear of it: a bar across
// the path (z -3..3 m), and an authored gap volume flown along x.
const barAt = (x0, x1, y0, y1) => [{ min: { x: x0 * WS, y: y0 * WS, z: -3 * WS }, max: { x: x1 * WS, y: y1 * WS, z: 3 * WS } }];
const gapAt = (x0, x1, y0, y1) => [{ name: 'test gap', axis: 'x', min: { x: x0 * WS, y: y0 * WS, z: -0.6 * WS }, max: { x: x1 * WS, y: y1 * WS, z: 0.6 * WS } }];
// The js core's Matty climbs over this bar, comes down behind it and back
// under it; its Half Matty stops inverted behind it.
const MATTY_BAR = barAt(1.8, 2.3, 3.9, 4.6);
// The fast one comes down closer: a bar it does not clip.
const MATTY_FAST_BAR = barAt(1.6, 2.1, 3.9, 4.6);
// The same, for the bf core's (the Air65 climbs higher).
const BF_MATTY_BAR = barAt(2.0, 2.4, 5.4, 5.9);
// Barani, Powerloop and Maverick are loops round one object (sim-tricks.js
// LOOP, the owner's rulings of 2026-11-24): under it, over it, back under
// it. Each flight's bar stands inside its loop, 0.2-0.3 m along the travel
// and 6 m across it: the entry passes under it, the loop's top over it, the
// way back under it again, its underside 2.5 m or less over each pass under.
// Placed from each flight's own path (the cores fly them differently), and
// clear of where the flight goes after (a pass back over it after the loop
// keeps a Powerloop waiting for a next loop, LOOP.maxS at most).
// The js core's Powerloops: pl-fast, pl-slow, pl-high, the pilot's.
const PL_FAST_BAR = barAt(1.1, 1.3, 7.9, 8.2);
const PL_SLOW_BAR = barAt(0, 0.3, 8.0, 8.3);
const PL_HIGH_BAR = barAt(0.9, 1.1, 10.6, 10.9);
const PL_PILOT_BAR = barAt(1.0, 1.2, 7.4, 7.7);
// The bf core's Powerloop.
const BF_PL_BAR = barAt(0.5, 0.8, 6.6, 6.9);
// A bar the same size 2 m to the side of the path (centred 2 m along -y):
// never over or under the quad.
const barSide = (x0, x1, y0, y1) => [{ min: { x: x0 * WS, y: y0 * WS, z: 1.7 * WS }, max: { x: x1 * WS, y: y1 * WS, z: 2.3 * WS } }];
// The Maverick as the owner flies it: under the bar, a pull up over it, a
// fast push at the top, the glide down backwards, back under it; never
// upside down. The js core's (and the pilot's), the bf core's.
const MAV_BAR = barAt(0.2, 0.4, 4.3, 4.5);
const BF_MAV_BAR = barAt(0.3, 0.6, 5.4, 5.7);
// The Maverick's gap: the opening under its bar, flown through on the way in
// and back out through it on the way back under.
const MAV_GAP = gapAt(0.2, 0.4, 2.3, 4.3);
const BF_MAV_GAP = gapAt(0.3, 0.6, 3.6, 5.4);
// A wall 1 m beside the path (the old rule's "an object within 2 m"): a
// Maverick-shaped flight beside it loops round nothing.
const MAV_WALL = [{ min: { x: -15 * WS, y: 0, z: 1.0 * WS }, max: { x: 15 * WS, y: 12 * WS, z: 1.3 * WS } }];
// The Barani: under the bar, a half loop back to upside down over it, a
// half twist by yaw upside down, the Matty (forward) down the far side and
// back under the bar flying backwards. The js core's, the bf core's.
const BARANI_BAR = barAt(0.3, 0.6, 3.8, 4.1);
const BF_BARANI_BAR = barAt(0.3, 0.6, 5.25, 5.5);
// The Half Mavvy's object: a slab 1 m above the top of its climb, over the
// whole of it (under it for 40 % of the maneuver).
const HMV_CEIL = barAt(-6, 3, 9.0, 9.5);
const NEAR_POLE = { z0: 2.4, x0: 1.45, vx: 0.25, colliders: OBJ_POLE };
const NEAR_TREE = { z0: 2.6, x0: 1.9, y0: 0.55, vx: 0.4, vy: 1.4, colliders: OBJ_TREE };

const LIBRARY = [
  { id: 'flip', name: 'flip-front', phases: [{ t: 0.85, pitch: 8.5, thr: 0.45 }, { t: 0.5, pitch: 0, thr: 0.4 }], opts: { z0: 5, vx: 0.4, maxT: 1.8 } },
  { id: 'flip', name: 'flip-back', phases: [{ t: 0.85, pitch: -8.5, thr: 0.45 }, { t: 0.5, pitch: 0, thr: 0.4 }], opts: { z0: 5, vx: 0.4, maxT: 1.8 } },
  { id: 'flip', name: 'flip-slow', phases: [{ t: 1.15, pitch: 6.2, thr: 0.42 }, { t: 0.5, pitch: 0, thr: 0.4 }], opts: { z0: 5.5, vx: 0.3, maxT: 2.1 } },
  { id: 'roll', name: 'roll-fast', phases: [{ t: 0.85, roll: 8.5, thr: 0.5 }, { t: 0.5, roll: 0, thr: 0.45 }], opts: { z0: 4, vx: 3, maxT: 1.8 } },
  { id: 'roll', name: 'roll-slow', phases: [{ t: 1.15, roll: 6.2, thr: 0.48 }, { t: 0.45, roll: 0, thr: 0.45 }], opts: { z0: 4, vx: 2.5, maxT: 2.0 } },
  { id: 'roll', name: 'roll-sloppy', phases: [{ t: 0.9, roll: 8.2, pitch: 0.6, thr: 0.5 }, { t: 0.5, roll: 0, pitch: 0, thr: 0.45 }], opts: { z0: 4.2, vx: 3.2, maxT: 1.9 } },
  { id: 'yawspin', name: 'yaw-fast', phases: [{ t: 1.0, yaw: 7.5, thr: 0.45 }, { t: 0.5, yaw: 0, thr: 0.4 }], opts: { z0: 3, vx: 1.2, maxT: 2 } },
  { id: 'yawspin', name: 'yaw-slow', phases: [{ t: 1.35, yaw: 5.6, thr: 0.42 }, { t: 0.45, yaw: 0, thr: 0.4 }], opts: { z0: 3.2, vx: 1.0, maxT: 2.2 } },
  { id: 'yawspin', name: 'yaw-sloppy', phases: [{ t: 1.05, yaw: 7.2, roll: 0.5, thr: 0.45 }, { t: 0.45, yaw: 0, roll: 0, thr: 0.4 }], opts: { z0: 3, vx: 1.3, maxT: 2 } },
  // Powerloops round their bars: called LOOP.chainS after the way back
  // under (a next loop round the bar would make it a Double).
  { id: 'powerloop', name: 'pl-fast', phases: [{ t: 0.25, pitch: 0, thr: 0.8 }, { t: 1.05, pitch: -6.4, thr: 0.88 }, { t: 0.55, pitch: 0, thr: 0.5 }], opts: { z0: 6, vx: 7, maxT: 3.2, colliders: PL_FAST_BAR } },
  { id: 'powerloop', name: 'pl-slow', phases: [{ t: 0.3, pitch: 0, thr: 0.75 }, { t: 1.35, pitch: -5.0, thr: 0.82 }, { t: 0.6, pitch: 0, thr: 0.48 }], opts: { z0: 7, vx: 5.5, maxT: 3.4, colliders: PL_SLOW_BAR } },
  { id: 'powerloop', name: 'pl-high', phases: [{ t: 0.28, pitch: 0, thr: 0.9 }, { t: 1.15, pitch: -6.0, thr: 0.9 }, { t: 0.55, pitch: 0, thr: 0.5 }], opts: { z0: 8, vx: 6.5, maxT: 3.2, colliders: PL_HIGH_BAR } },
  // Matty: a punch, then a forward loop up over the bar, down behind it and
  // back under it (the bar is where that path goes round).
  { id: 'matty', name: 'matty-std', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.5, pitch: 6, thr: 0.15 }, { t: 0.45, pitch: 6, thr: 0.95 }, { t: 0.8, thr: 0.55 }], opts: { z0: 4, vx: 5, maxT: 2.4, colliders: MATTY_BAR } },
  { id: 'matty', name: 'matty-fast', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.45, pitch: 6.6, thr: 0.15 }, { t: 0.42, pitch: 6.6, thr: 0.95 }, { t: 0.8, thr: 0.55 }], opts: { z0: 4, vx: 5, maxT: 2.4, colliders: MATTY_FAST_BAR } },
  { id: 'matty', name: 'matty-slow', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.55, pitch: 5.5, thr: 0.15 }, { t: 0.5, pitch: 5.5, thr: 0.95 }, { t: 0.8, thr: 0.55 }], opts: { z0: 4, vx: 5, maxT: 2.5, colliders: MATTY_BAR } },
  // Half Matty, Angle's: the Matty's first half over the bar, held inverted behind it.
  // Acro's is another shape (tools/test_sim_tricks_acro.mjs).
  { id: 'halfmatty', name: 'hm-std', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.52, pitch: 6, thr: 0.15 }, { t: 0.9, thr: 0.1 }], opts: { pre: ON_ANGLE, z0: 4, vx: 5, maxT: 2.0, colliders: MATTY_BAR } },
  { id: 'halfmatty', name: 'hm-fast', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.46, pitch: 6.8, thr: 0.15 }, { t: 0.9, thr: 0.1 }], opts: { pre: ON_ANGLE, z0: 4, vx: 5, maxT: 2.0, colliders: MATTY_BAR } },
  { id: 'halfmatty', name: 'hm-slow', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.6, pitch: 5.2, thr: 0.15 }, { t: 0.9, thr: 0.1 }], opts: { pre: ON_ANGLE, z0: 4, vx: 5, maxT: 2.1, colliders: MATTY_BAR } },
  // Half Mavvy, as the owner flies it: a pull-up with full throttle, forward
  // to the nose straight down, a half roll there, forward on to upright,
  // under an object (HMV_CEIL). In open air the same flight is nothing: it
  // loops round no object, so no Barani either.
  { id: 'halfmavvy', name: 'hmv-std', phases: [{ t: 0.35, pitch: -3.5, thr: 1.0 }, { t: 0.55, pitch: 5, thr: 0.3 }, { t: 0.27, roll: 11.5, thr: 0.3 }, { t: 0.95, pitch: 5, thr: 0.5 }, { t: 0.9, thr: 0.6 }], opts: { z0: 4, vx: 5, maxT: 3.4, colliders: HMV_CEIL } },
  { id: 'halfmavvy', name: 'hmv-left', phases: [{ t: 0.35, pitch: -3.5, thr: 1.0 }, { t: 0.55, pitch: 5, thr: 0.3 }, { t: 0.27, roll: -11.5, thr: 0.3 }, { t: 0.95, pitch: 5, thr: 0.5 }, { t: 0.9, thr: 0.6 }], opts: { z0: 4, vx: 5, maxT: 3.4, colliders: HMV_CEIL } },
  { id: null, name: 'hmv-open', phases: [{ t: 0.35, pitch: -3.5, thr: 1.0 }, { t: 0.55, pitch: 5, thr: 0.3 }, { t: 0.27, roll: 11.5, thr: 0.3 }, { t: 0.95, pitch: 5, thr: 0.5 }, { t: 0.9, thr: 0.6 }], opts: { z0: 4, vx: 5, maxT: 3.4 } },
  { id: 'splits', name: 'ss-fast', phases: [{ t: 0.28, roll: 11, pitch: 0, thr: 0.55 }, { t: 0.55, roll: 0, pitch: -7.5, thr: 0.35 }, { t: 0.5, roll: 0, pitch: 0, thr: 0.5 }], opts: { z0: 10, vx: 8, maxT: 2.0, colliders: OBJ_BAR } },
  { id: 'splits', name: 'ss-slow', phases: [{ t: 0.30, roll: 11, pitch: 0, thr: 0.5 }, { t: 0.60, roll: 0, pitch: -7.2, thr: 0.32 }, { t: 0.5, roll: 0, pitch: 0, thr: 0.5 }], opts: { z0: 10.4, vx: 7.6, maxT: 2.15, colliders: OBJ_BAR } },
  { id: 'splits', name: 'ss-sloppy', phases: [{ t: 0.28, roll: 11, pitch: 0.2, thr: 0.55 }, { t: 0.55, roll: 0, pitch: -7.4, thr: 0.34 }, { t: 0.5, pitch: 0, thr: 0.5 }], opts: { z0: 10.2, vx: 8.2, maxT: 2.1, colliders: OBJ_BAR } },
  // Maverick, as the owner flies it: level under the bar, a pull of 80-90
  // degrees up over it (never upside down), at the top a fast push forward
  // (about 120 degrees in a quarter second), the glide down backwards on the
  // far side, and forward under the bar again; once through the opening under
  // it and back out of it. Called LOOP.mavWaitS after the way back under.
  { id: 'maverick', name: 'mav-std', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.16, pitch: -7.5, thr: 1.0 }, { t: 0.3, thr: 0.6 }, { t: 0.22, pitch: 8, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.4, colliders: MAV_BAR } },
  { id: 'maverick', name: 'mav-slow', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.18, pitch: -7.5, thr: 1.0 }, { t: 0.28, thr: 0.6 }, { t: 0.25, pitch: 7, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.8, colliders: MAV_BAR } },
  { id: 'maverick', name: 'mav-gap', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.16, pitch: -7.5, thr: 1.0 }, { t: 0.3, thr: 0.6 }, { t: 0.22, pitch: 8, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.4, gaps: MAV_GAP, colliders: MAV_BAR } },
  // Immelmann: a half loop back climbing, the throttle cut over the top, a
  // half roll to upright, out the way it came and higher.
  { id: 'immelmann', name: 'imm-std', phases: [{ t: 0.1, thr: 0.8 }, { t: 0.21, pitch: -7.5, thr: 1.0 }, { t: 0.21, pitch: -7.5, thr: 0.15 }, { t: 0.26, roll: 12, thr: 0.15 }, { t: 0.7, thr: 0.8 }], opts: { z0: 5, vx: 8, maxT: 2.0 } },
  { id: 'immelmann', name: 'imm-slow', phases: [{ t: 0.1, thr: 0.8 }, { t: 0.25, pitch: -6.3, thr: 1.0 }, { t: 0.25, pitch: -6.3, thr: 0.2 }, { t: 0.26, roll: 12, thr: 0.2 }, { t: 0.7, thr: 0.8 }], opts: { z0: 5, vx: 7, maxT: 2.0 } },
  { id: 'immelmann', name: 'imm-left', phases: [{ t: 0.1, thr: 0.8 }, { t: 0.21, pitch: -7.5, thr: 1.0 }, { t: 0.21, pitch: -7.5, thr: 0.15 }, { t: 0.26, roll: -12, thr: 0.15 }, { t: 0.7, thr: 0.8 }], opts: { z0: 5, vx: 8, maxT: 2.0 } },
  // A spin in place by a pole or tree is a Yaw Spin: a Trippy orbits.
  { id: 'yawspin', name: 'pole-spin', phases: [{ t: 1.15, yaw: 7.2, thr: 0.48 }, { t: 0.5, yaw: 0, thr: 0.42 }], opts: { ...NEAR_POLE, maxT: 2.1 } },
  { id: 'yawspin', name: 'pole-spin-fast', phases: [{ t: 0.95, yaw: 8.2, thr: 0.5 }, { t: 0.45, yaw: 0, thr: 0.44 }], opts: { ...NEAR_POLE, z0: 2.2, maxT: 1.9 } },
  { id: 'yawspin', name: 'pole-spin-ccw', phases: [{ t: 1.15, yaw: -7.2, thr: 0.48 }, { t: 0.5, yaw: 0, thr: 0.42 }], opts: { ...NEAR_POLE, maxT: 2.1 } },
  { id: 'yawspin', name: 'tree-spin', phases: [{ t: 1.15, yaw: 7.4, thr: 0.5 }, { t: 0.5, yaw: 0, thr: 0.44 }], opts: { ...NEAR_TREE, maxT: 2.1 } },
  // Orbit: tilt nose down, then yaw about the vertical (the thrust swings
  // round and the path orbits, the nose on the centre), starting at the
  // orbit's speed a / w along it.
  { id: 'orbit', name: 'orbit-nose-down', phases: [{ t: 0.125, pitch: 7, thr: 0.55 }, { t: 2.5, worldYaw: 5.8, thr: 0.6 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: -2.03, maxT: 3.7 } },
  { id: 'orbit', name: 'orbit-nose-down-fast', phases: [{ t: 0.125, pitch: 7, thr: 0.55 }, { t: 2.5, worldYaw: 6.3, thr: 0.7 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: -1.86, maxT: 3.7 } },
  { id: 'orbit', name: 'orbit-nose-down-cw', phases: [{ t: 0.14, pitch: 7, thr: 0.55 }, { t: 2.5, worldYaw: -6.0, thr: 0.65 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: 2.4, maxT: 3.7 } },
  // Trippy: the same tilted back (nose up, the tail toward the centre).
  { id: 'opentrippy', name: 'trip-tilted-back', phases: [{ t: 0.125, pitch: -7, thr: 0.55 }, { t: 2.5, worldYaw: 5.8, thr: 0.6 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: 2.03, maxT: 3.7 } },
  { id: 'opentrippy', name: 'trip-tilted-back-fast', phases: [{ t: 0.125, pitch: -7, thr: 0.55 }, { t: 2.5, worldYaw: 6.3, thr: 0.7 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: 1.86, maxT: 3.7 } },
  { id: 'opentrippy', name: 'trip-tilted-back-cw', phases: [{ t: 0.14, pitch: -7, thr: 0.55 }, { t: 2.5, worldYaw: -6.0, thr: 0.65 }, { t: 0.6, thr: 0.5 }], opts: { z0: 5, vy: -2.4, maxT: 3.7 } },
  // The Barani (the Tricktionary's, the owner's ruling): under the bar, a
  // half loop back to upside down over it, a half twist by yaw upside down
  // (the horizon in view: the nose about level, the camera below the
  // horizon), the Matty forward down the far side and back under the bar
  // flying backwards, upright.
  { id: 'barani', name: 'barani-bar', phases: [{ t: 0.25, thr: 0.4 }, { t: 0.2, thr: 1.0 }, { t: 0.45, pitch: -7, thr: 0.9 }, { t: 0.489, yaw: 7.2, thr: 0.0 }, { t: 0.45, pitch: 7, thr: 0.7 }, { t: 0.2, pitch: -5, thr: 0.6 }, { t: 1.2, thr: 0.42 }], opts: { z0: 3, vx: 5, maxT: 3.6, colliders: BARANI_BAR } },
  // The old open-air Baranis (a flip with a half twist, round no object):
  // no Barani now. Pitch to the vertical, a half twist by yaw there, pitch on
  // to upright: nothing. The owner's 38.1 s flight (a front flip past
  // inverted, a half roll there, on to upright): a Front Flip.
  { id: null, name: 'barani-front', phases: [{ t: 0.2, pitch: 8, thr: 0.5 }, { t: 0.286, yaw: 11, thr: 0.4 }, { t: 0.59, pitch: -8, thr: 0.5 }, { t: 0.6, thr: 0.5 }], opts: { z0: 6, vx: 1, maxT: 2.2 } },
  { id: null, name: 'barani-back', phases: [{ t: 0.2, pitch: -8, thr: 0.5 }, { t: 0.286, yaw: -11, thr: 0.4 }, { t: 0.59, pitch: 8, thr: 0.5 }, { t: 0.6, thr: 0.5 }], opts: { z0: 6, vx: 1, maxT: 2.2 } },
  { id: 'flip', name: 'barani-roll', phases: [{ t: 0.15, thr: 0.5 }, { t: 0.38, pitch: 10.5, thr: 0.3 }, { t: 0.286, roll: 11, thr: 0.3 }, { t: 0.16, pitch: 10.5, thr: 0.4 }, { t: 0.8, thr: 0.5 }], opts: { z0: 6, vx: 7, maxT: 2.6 } },
  { id: 'flip', name: 'barani-roll-left', phases: [{ t: 0.15, thr: 0.5 }, { t: 0.38, pitch: 10.5, thr: 0.3 }, { t: 0.286, roll: -11, thr: 0.3 }, { t: 0.16, pitch: 10.5, thr: 0.4 }, { t: 0.8, thr: 0.5 }], opts: { z0: 6, vx: 7, maxT: 2.6 } },
  { id: 'ham', name: 'ham-inv', phases: [{ t: 1.15, yaw: 7.2, thr: 0.28 }, { t: 0.55, yaw: 0, thr: 0.28 }], opts: { z0: 6, vx: 0.2, maxT: 2.2, threeD: true, quat: { x: 1, y: 0, z: 0, w: 0 } } },
  { id: 'ham', name: 'ham-inv-fast', phases: [{ t: 0.95, yaw: 8.2, thr: 0.26 }, { t: 0.55, yaw: 0, thr: 0.26 }], opts: { z0: 6.2, vx: 0.15, maxT: 2.0, threeD: true, quat: { x: 1, y: 0, z: 0, w: 0 } } },
  { id: 'ham', name: 'ham-inv-ccw', phases: [{ t: 1.15, yaw: -7.2, thr: 0.28 }, { t: 0.55, yaw: 0, thr: 0.28 }], opts: { z0: 6, vx: 0.2, maxT: 2.2, threeD: true, quat: { x: 1, y: 0, z: 0, w: 0 } } },
  // The owner's inverted yaw spin: a half flip in, a yaw while inverted (about
  // 330 degrees), a half flip out. One Ham, not a Flip.
  { id: 'ham', name: 'ham-flip-yaw-flip', phases: [{ t: 0.3, pitch: -10.5, thr: 0.5 }, { t: 0.8, yaw: 7.2, thr: 0.3 }, { t: 0.26, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }], opts: { z0: 7, vx: 1, maxT: 2.6 } },
  { id: 'ham', name: 'ham-flip-yaw-flip-front', phases: [{ t: 0.3, pitch: 10.5, thr: 0.5 }, { t: 0.8, yaw: -7.2, thr: 0.3 }, { t: 0.26, pitch: 10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }], opts: { z0: 7, vx: 1, maxT: 2.6 } },
  // Yawed 90 degrees, then a full roll that goes round nothing: a Roll (the
  // owner's ruling of 2026-12-23); Angle calls it a Side Loop, as it did.
  { id: 'roll', angle: 'sideloop', name: 'sl-std', phases: [{ t: 0.38, yaw: 6.2, thr: 0.55 }, { t: 0.95, roll: 7.0, yaw: 2.4, thr: 0.85 }, { t: 0.32, roll: 6.2, yaw: 1.0, thr: 0.22 }, { t: 0.4, roll: 0, yaw: 0, thr: 0.55 }], opts: { z0: 4.5, vx: 5.5, maxT: 2.8, colliders: OBJ_BAR } },
  { id: 'roll', angle: 'sideloop', name: 'sl-fast', phases: [{ t: 0.32, yaw: 7.0, thr: 0.58 }, { t: 0.82, roll: 8.0, yaw: 2.6, thr: 0.88 }, { t: 0.28, roll: 6.5, yaw: 1.1, thr: 0.2 }, { t: 0.4, roll: 0, yaw: 0, thr: 0.55 }], opts: { z0: 4.8, vx: 6.0, maxT: 2.5, colliders: OBJ_BAR } },
  { id: 'roll', angle: 'sideloop', name: 'sl-slow', phases: [{ t: 0.48, yaw: 5.4, thr: 0.52 }, { t: 1.1, roll: 6.2, yaw: 2.0, thr: 0.8 }, { t: 0.38, roll: 5.6, yaw: 0.9, thr: 0.24 }, { t: 0.45, roll: 0, yaw: 0, thr: 0.52 }], opts: { z0: 4.2, vx: 5.0, maxT: 3.1, colliders: OBJ_BAR } },
  // No Cradle here: it is two passes round a post (sim-tricks.js CRADLE), read
  // from the positions against the nose and the velocity, and this harness
  // maps positions 90 degrees from the page (qpSample). The Cradles fly on
  // the bf core with the page's mapping (BF_CRADLES).
  { id: 'juicyflick', name: 'jf-fast', phases: [{ t: 0.42, pitch: 8.4, thr: 0.88 }, { t: 0.28, pitch: 0, roll: 11, thr: 0.5 }, { t: 0.4, roll: 0, thr: 0.5 }], opts: { z0: 5, vx: 6, maxT: 1.7 } },
  { id: 'juicyflick', name: 'jf-slow', phases: [{ t: 0.52, pitch: 7.0, thr: 0.82 }, { t: 0.32, pitch: 0, roll: 10, thr: 0.48 }, { t: 0.4, roll: 0, thr: 0.48 }], opts: { z0: 5.2, vx: 5.2, maxT: 1.85 } },
  { id: 'juicyflick', name: 'jf-high', phases: [{ t: 0.44, pitch: 8.0, thr: 0.9 }, { t: 0.28, pitch: 0, roll: 11, thr: 0.5 }, { t: 0.4, roll: 0, thr: 0.5 }], opts: { z0: 6.5, vx: 5.8, maxT: 1.75 } },
  { id: 'snapback', name: 'sb-fast', phases: [{ t: 0.42, pitch: -8.4, thr: 0.72 }, { t: 0.28, pitch: 0, roll: 11, thr: 0.5 }, { t: 0.4, roll: 0, thr: 0.5 }], opts: { z0: 4.5, vx: 6, maxT: 1.7, colliders: OBJ_BAR } },
  { id: 'snapback', name: 'sb-slow', phases: [{ t: 0.52, pitch: -7.0, thr: 0.66 }, { t: 0.32, pitch: 0, roll: 10, thr: 0.48 }, { t: 0.4, roll: 0, thr: 0.48 }], opts: { z0: 4.8, vx: 5.2, maxT: 1.85, colliders: OBJ_BAR } },
  { id: 'snapback', name: 'sb-high', phases: [{ t: 0.44, pitch: -8.0, thr: 0.75 }, { t: 0.28, pitch: 0, roll: 11, thr: 0.5 }, { t: 0.4, roll: 0, thr: 0.5 }], opts: { z0: 5.8, vx: 5.6, maxT: 1.75, colliders: OBJ_BAR } },
  { id: 'rubik', name: 'rk-std', phases: [{ t: 0.28, pitch: 11, roll: 0, thr: 0.5 }, { t: 0.85, pitch: 0, roll: 8.4, thr: 0.48 }, { t: 0.28, pitch: 11, roll: 0, thr: 0.5 }, { t: 0.4, pitch: 0, roll: 0, thr: 0.45 }], opts: { z0: 6, vx: 2.5, maxT: 2.4 } },
  { id: 'rubik', name: 'rk-fast', phases: [{ t: 0.24, pitch: 12, roll: 0, thr: 0.52 }, { t: 0.75, pitch: 0, roll: 9.2, thr: 0.5 }, { t: 0.24, pitch: 12, roll: 0, thr: 0.5 }, { t: 0.35, pitch: 0, roll: 0, thr: 0.45 }], opts: { z0: 6.2, vx: 2.8, maxT: 2.2 } },
  { id: 'rubik', name: 'rk-slow', phases: [{ t: 0.34, pitch: 9.5, roll: 0, thr: 0.48 }, { t: 1.0, pitch: 0, roll: 7.2, thr: 0.46 }, { t: 0.34, pitch: 9.5, roll: 0, thr: 0.48 }, { t: 0.4, pitch: 0, roll: 0, thr: 0.44 }], opts: { z0: 5.8, vx: 2.2, maxT: 2.7 } },
  { id: 'cubik', name: 'ck-std', phases: [{ t: 0.28, roll: 11, pitch: 0, thr: 0.5 }, { t: 0.85, roll: 0, pitch: 8.4, thr: 0.48 }, { t: 0.28, roll: 11, pitch: 0, thr: 0.5 }, { t: 0.4, pitch: 0, roll: 0, thr: 0.45 }], opts: { z0: 6, vx: 2.5, maxT: 2.4 } },
  { id: 'cubik', name: 'ck-fast', phases: [{ t: 0.24, roll: 12, pitch: 0, thr: 0.52 }, { t: 0.75, roll: 0, pitch: 9.2, thr: 0.5 }, { t: 0.24, roll: 12, pitch: 0, thr: 0.5 }, { t: 0.35, pitch: 0, roll: 0, thr: 0.45 }], opts: { z0: 6.2, vx: 2.8, maxT: 2.2 } },
  { id: 'cubik', name: 'ck-slow', phases: [{ t: 0.34, roll: 9.5, pitch: 0, thr: 0.48 }, { t: 1.0, roll: 0, pitch: 7.2, thr: 0.46 }, { t: 0.34, roll: 9.5, pitch: 0, thr: 0.48 }, { t: 0.4, pitch: 0, roll: 0, thr: 0.44 }], opts: { z0: 5.8, vx: 2.2, maxT: 2.7 } },
  { id: '', angle: 'dive', name: 'dive-std', phases: [{ t: 0.85, pitch: 1.2, thr: 0.05 }], opts: { z0: 16, vx: 9, vz: -12, maxT: 1.2, clearance: 10, allowFloor: true } },
  { id: '', angle: 'dive', name: 'dive-fast', phases: [{ t: 0.7, pitch: 1.4, thr: 0.04 }], opts: { z0: 18, vx: 8, vz: -13, maxT: 1.1, clearance: 12, allowFloor: true } },
  { id: '', angle: 'dive', name: 'dive-steep', phases: [{ t: 0.9, pitch: 1.0, thr: 0.06 }], opts: { z0: 17, vx: 10, vz: -11, maxT: 1.25, clearance: 11, allowFloor: true } },
  // Through a gap: not a trick (no label), but the detector tracks the pass
  // (pass: the start of its note) for the phase matcher and the Maverick.
  { id: null, pass: 'through test gap', name: 'gap-std', phases: [{ t: 2.3, pitch: 0, thr: 0.36 }], opts: { z0: 0.9, vx: 8, maxT: 2.3, colliders: GAP_COLS, gaps: GAP_VOLS, clearance: 0.9 } },
  { id: null, pass: 'through test gap', name: 'gap-fast', phases: [{ t: 1.9, pitch: 0, thr: 0.36 }], opts: { z0: 0.85, vx: 10, maxT: 1.9, colliders: GAP_COLS, gaps: GAP_VOLS, clearance: 0.85 } },
  { id: null, pass: 'through test gap', name: 'gap-slow', phases: [{ t: 2.8, pitch: 0, thr: 0.36 }], opts: { z0: 0.95, vx: 6.5, maxT: 2.8, colliders: GAP_COLS, gaps: GAP_VOLS, clearance: 0.95 } },
  // No authored volume: a slot narrow enough for the generic rule.
  { id: null, pass: 'through an opening', name: 'gap-generic-slot', phases: [{ t: 2.4, pitch: 0, thr: 0.36 }], opts: { z0: 0.9, vx: 6, maxT: 2.4, colliders: SLOT_COLS, clearance: 0.9 } },
  { id: 'prox', name: 'prox-std', phases: [{ t: 0.9, pitch: 0, thr: 0.8 }], opts: { z0: 1.2, vx: 12, maxT: 1.2, colliders: WALL_COLS, clearance: 1.2 } },
  { id: 'prox', name: 'prox-fast', phases: [{ t: 0.8, pitch: 0, thr: 0.9 }], opts: { z0: 1.3, vx: 14, maxT: 1.1, colliders: WALL_COLS, clearance: 1.3 } },
  { id: 'prox', name: 'prox-low', phases: [{ t: 0.95, pitch: 0, thr: 0.78 }], opts: { z0: 0.8, vx: 11, maxT: 1.25, colliders: WALL_COLS, clearance: 0.8 } },
];

const PILOT_LIBRARY = [
  { id: 'flip', name: 'pilot-flip-actual', phases: [{ t: 0.95, pitchS: 0.88, thr: 0.46 }, { t: 0.45, pitchS: 0, thr: 0.42 }], opts: { z0: 5, vx: 0.4, maxT: 2.0, rates: WHOOP_ACTUAL, seed: 101, noise: 0.05, thrWobble: 0.06 } },
  { id: 'roll', name: 'pilot-roll-kiss', phases: [{ t: 0.85, rollS: 0.86, thr: 0.5 }, { t: 0.4, rollS: 0, thr: 0.45 }], opts: { z0: 4, vx: 3, maxT: 1.9, rates: WHOOP_KISS, seed: 102, noise: 0.05, thrWobble: 0.06 } },
  { id: 'juicyflick', name: 'pilot-juicy-actual', phases: [{ t: 0.48, pitchS: 0.86, thr: 0.86 }, { t: 0.32, pitchS: 0, rollS: 0.9, thr: 0.5 }, { t: 0.4, rollS: 0, thr: 0.5 }], opts: { z0: 5, vx: 6, maxT: 1.9, rates: WHOOP_ACTUAL, seed: 103, noise: 0.05, thrWobble: 0.06 } },
  { id: 'snapback', name: 'pilot-snap-kiss', phases: [{ t: 0.48, pitchS: -0.86, thr: 0.72 }, { t: 0.32, pitchS: 0, rollS: 0.9, thr: 0.5 }, { t: 0.4, rollS: 0, thr: 0.5 }], opts: { z0: 4.5, vx: 6, maxT: 1.9, colliders: OBJ_BAR, rates: WHOOP_KISS, seed: 104, noise: 0.05, thrWobble: 0.06 } },
  { id: 'matty', name: 'pilot-matty-actual', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.5, pitchS: 0.81, thr: 0.15 }, { t: 0.45, pitchS: 0.81, thr: 0.95 }, { t: 0.8, thr: 0.55 }], opts: { z0: 4, vx: 5, maxT: 2.4, colliders: MATTY_BAR, rates: WHOOP_ACTUAL, seed: 105, noise: 0.05, thrWobble: 0.05 } },
  { id: 'matty', name: 'pilot-matty-kiss', phases: [{ t: 0.15, thr: 1.0 }, { t: 0.5, pitchS: 0.77, thr: 0.15 }, { t: 0.45, pitchS: 0.77, thr: 0.95 }, { t: 0.8, thr: 0.55 }], opts: { z0: 4, vx: 5, maxT: 2.4, colliders: MATTY_BAR, rates: WHOOP_KISS, seed: 106, noise: 0.05, thrWobble: 0.05 } },
  { id: 'powerloop', name: 'pilot-pl-actual', phases: [{ t: 0.22, pitchS: 0, thr: 0.8 }, { t: 1.05, pitchS: -0.82, thr: 0.86 }, { t: 0.5, pitchS: 0, thr: 0.5 }], opts: { z0: 6, vx: 7, maxT: 3.2, colliders: PL_PILOT_BAR, rates: WHOOP_ACTUAL, seed: 106, noise: 0.05, thrWobble: 0.06 } },
  // The Maverick round its bar, on the sticks: the pull (Actual 0.87, KISS
  // 0.84: about 7.5 rad/s), the fast push (about 8 rad/s).
  { id: 'maverick', name: 'pilot-mav-actual', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.16, pitchS: -0.87, thr: 1.0 }, { t: 0.3, thr: 0.6 }, { t: 0.22, pitchS: 0.885, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.4, rates: WHOOP_ACTUAL, seed: 201, noise: 0.05, thrWobble: 0.08, colliders: MAV_BAR } },
  { id: 'maverick', name: 'pilot-mav-kiss', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.16, pitchS: -0.84, thr: 1.0 }, { t: 0.3, thr: 0.6 }, { t: 0.22, pitchS: 0.855, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.4, rates: WHOOP_KISS, seed: 203, noise: 0.06, thrWobble: 0.08, colliders: MAV_BAR } },
  { id: 'maverick', name: 'pilot-mav-fwd', phases: [{ t: 0.3, thr: 0.4 }, { t: 0.16, pitchS: -0.87, thr: 1.0 }, { t: 0.3, thr: 0.6 }, { t: 0.22, pitchS: 0.9, thr: 0.2 }, { t: 0.45, thr: 0.12 }, { t: 1.4, thr: 0.45 }], opts: { z0: 4, vx: 6, maxT: 3.4, rates: WHOOP_ACTUAL, seed: 204, noise: 0.05, thrWobble: 0.07, colliders: MAV_BAR } },
  { id: 'yawspin', name: 'pilot-pole-spin-actual', phases: [{ t: 1.2, yawS: 0.95, thr: 0.5 }, { t: 0.45, yawS: 0, thr: 0.45 }], opts: { ...NEAR_POLE, maxT: 2.2, rates: WHOOP_ACTUAL, seed: 301, noise: 0.04, thrWobble: 0.05 } },
  { id: 'yawspin', name: 'pilot-pole-spin-kiss', phases: [{ t: 1.15, yawS: 0.92, thr: 0.5 }, { t: 0.45, yawS: 0, thr: 0.45 }], opts: { ...NEAR_POLE, maxT: 2.1, rates: WHOOP_KISS, seed: 303, noise: 0.04, thrWobble: 0.05 } },
  { id: 'yawspin', name: 'pilot-tree-spin', phases: [{ t: 1.2, yawS: 0.94, thr: 0.5 }, { t: 0.45, yawS: 0, thr: 0.45 }], opts: { ...NEAR_TREE, maxT: 2.2, rates: WHOOP_ACTUAL, seed: 304, noise: 0.04, thrWobble: 0.05 } },
  { id: 'ham', name: 'pilot-ham-actual', phases: [{ t: 1.2, yawS: 0.95, thr: 0.28 }, { t: 0.5, yawS: 0, thr: 0.28 }], opts: { z0: 6, vx: 0.15, maxT: 2.3, threeD: true, quat: { x: 1, y: 0, z: 0, w: 0 }, rates: WHOOP_ACTUAL, seed: 351, noise: 0.03, thrWobble: 0.03 } },
  { id: 'roll', angle: 'sideloop', name: 'pilot-side-actual', phases: [{ t: 0.55, yawS: 0.75, thr: 0.55 }, { t: 0.95, rollS: 0.75, yawS: 0.28, thr: 0.84 }, { t: 0.35, rollS: 0.58, yawS: 0.14, thr: 0.22 }, { t: 0.4, rollS: 0.3, thr: 0.68 }, { t: 0.4, rollS: 0, yawS: 0, thr: 0.5 }], opts: { z0: 4.5, vx: 5.0, maxT: 3.4, colliders: OBJ_BAR, rates: WHOOP_ACTUAL, seed: 401, noise: 0.05, thrWobble: 0.07 } },
  { id: 'roll', angle: 'sideloop', name: 'pilot-side-kiss', phases: [{ t: 0.38, yawS: 0.72, rollS: 0.08, thr: 0.58 }, { t: 1.05, rollS: 0.70, yawS: 0.38, thr: 0.8 }, { t: 0.35, rollS: 0.35, yawS: 0.1, thr: 0.28 }, { t: 0.4, rollS: 0, yawS: 0, thr: 0.55 }], opts: { z0: 4.8, vx: 5.2, maxT: 3.1, colliders: OBJ_BAR, rates: WHOOP_KISS, seed: 402, noise: 0.06, thrWobble: 0.07 } },
];

test('new storage key only; never writes old ryfly* keys', () => {
  assert.equal(TRICKS_KEY, 'quadmathSimTricks');
  assert.equal(STORE_VER, 6);
  assert.ok(src.includes('setItem(TRICKS_KEY') || src.includes('store.setItem(TRICKS_KEY'));
  assert.equal(src.includes('ryflyDroneType'), false);
  assert.equal(src.includes('ryflyRates'), false);
  assert.ok(src.includes('Nothing here is copied from WebFPV') || src.includes('copied from WebFPV (GPL)'));
  assert.ok(src.includes('Do not write old ryfly'));
  assert.ok(src.includes('Neon Current') || src.includes('#ff2bd6'));
  assert.equal(src.includes('FLIPPED — R TO RESPAWN'), false);
  assert.ok(src.includes('one rotation segment') || src.includes('exactly one'));
});

test('trick list has the requested maneuvers and frozen point values', () => {
  const ids = TRICK_LIST.map((t) => t.id);
  for (const id of ['flip', 'roll', 'yawspin', 'powerloop', 'sideloop', 'splits', 'immelmann', 'matty', 'halfmatty', 'segflip', 'segroll', 'rewind', 'antimatty', 'jumprope', 'doubledutch', 'forani', 'mattytwister', 'powermatty', 'ejectroll', 'halfmatty540', 'mavvyroll', 'whiplash', 'flipinvert', 'rollinvert', 'uhuh', 'knifeedge', 'opentrippy', 'maverick', 'halfmavvy', 'trippy', 'ham', 'dive', 'prox', 'cradle', 'juicyflick', 'snapback', 'rubik', 'cubik', 'barani']) {
    assert.ok(ids.includes(id), 'missing ' + id);
    assert.ok(TRICK_BY_ID[id].points > 0);
    assert.ok(TRICK_BY_ID[id].name);
    assert.ok(TRICK_BY_ID[id].tier);
  }
  assert.equal(ids.includes('hang'), false);
  // A gap is not a trick (Gap Hunt is what answers flying one).
  assert.equal(ids.includes('gap'), false);
  assert.equal(TRICK_BY_ID.gap, undefined);
  assert.equal(trickPoints('gap', false), 0);
  assert.equal(/\bGap\b/.test(trickLineupText()), false);
  assert.equal(TRICK_BY_ID.flip.points, 50);
  assert.equal(TRICK_BY_ID.roll.points, 50);
  assert.equal(TRICK_BY_ID.yawspin.points, 50);
  assert.equal(TRICK_BY_ID.powerloop.points, 200);
  assert.equal(TRICK_BY_ID.sideloop.points, 200);
  assert.equal(TRICK_BY_ID.sideloop.pointsIn, 225);
  assert.equal(TRICK_BY_ID.sideloop.tier, 'Novice');
  assert.equal(TRICK_BY_ID.matty.points, 200);
  assert.equal(TRICK_BY_ID.halfmatty.points, 350);
  assert.equal(TRICK_BY_ID.maverick.points, 100);
  assert.equal(TRICK_BY_ID.trippy.points, 500);
  assert.equal(TRICK_BY_ID.ham.points, 300);
  assert.equal(TRICK_BY_ID.ham.pointsIn, 300);
  assert.equal(TRICK_BY_ID.ham.name, 'Ham Spin');
  assert.equal(TRICK_BY_ID.ham.tier, 'Intermediate');
  assert.ok(trickLineupText().includes('Ham Spin'));
  assert.ok(trickLineupText().includes('Trippy Spin'));
  assert.equal(TRICK_BY_ID.splits.points, 100);
  // Immelmann: the Split-S's mirror, its tier and points. Half Mavvy scores
  // above Maverick and Matty.
  assert.equal(TRICK_BY_ID.immelmann.name, 'Immelmann');
  assert.equal(TRICK_BY_ID.immelmann.tier, TRICK_BY_ID.splits.tier);
  assert.equal(TRICK_BY_ID.immelmann.points, TRICK_BY_ID.splits.points);
  assert.equal(TRICK_BY_ID.halfmavvy.name, 'Half Mavvy');
  assert.equal(TRICK_BY_ID.halfmavvy.points, 400);
  assert.ok(TRICK_BY_ID.halfmavvy.points > TRICK_BY_ID.maverick.points && TRICK_BY_ID.halfmavvy.points > TRICK_BY_ID.matty.points);
  assert.equal(TRICK_BY_ID.dive.points, 100);
  assert.equal(TRICK_BY_ID.prox.points, 150);
  assert.equal(TRICK_BY_ID.cradle.points, 150);
  assert.equal(TRICK_BY_ID.juicyflick.points, 200);
  assert.equal(TRICK_BY_ID.snapback.points, 200);
  assert.equal(TRICK_BY_ID.rubik.points, 325);
  assert.equal(TRICK_BY_ID.cubik.points, 350);
  // The Barani: the Tricktionary's Master trick, round an object (750
  // outdoors, 800 under-over).
  assert.equal(TRICK_BY_ID.barani.points, 750);
  assert.equal(TRICK_BY_ID.barani.pointsIn, 800);
  assert.equal(TRICK_BY_ID.barani.tier, 'Master');
  assert.equal(TRICK_BY_ID.barani.type, 'Powerloops');
  assert.ok(TRICK_BY_ID.barani.points > TRICK_BY_ID.flip.points && TRICK_BY_ID.barani.pointsIn > TRICK_BY_ID.flip.pointsIn, 'Barani above Flip');
  assert.equal(trickPoints('flip', false), 50);
  assert.equal(trickPoints('flip', true), 75);
  assert.equal(trickPoints('juicyflick', true), 225);
  assert.equal(mapIsIndoor('garage'), true);
  assert.equal(mapIsIndoor('city'), false);
  // Every indoor map scores indoors (TPW Indoors), every open-air one
  // outdoors: sim-tracks.js MAPS is the list.
  for (const m of MAPS) assert.equal(mapIsIndoor(m.id), !!m.indoor, m.id + (m.indoor ? ' is indoor' : ' is open air'));
  assert.equal(mapIsIndoor('house'), true, 'the House scores indoors');
  assert.equal(trickPoints('flip', mapIsIndoor('house')), 75);
});

test('docs/sim-tricks.md defines each trick and the confused pairs', () => {
  assert.ok(docs.includes('# QuadMath freestyle trick definitions'));
  assert.ok(docs.includes("Tyrantt's Pro Whooper"));
  assert.ok(docs.includes('prowhooper.com'));
  for (const id of ['powerloop', 'matty', 'halfmatty', 'segflip', 'segroll', 'rewind', 'antimatty', 'jumprope', 'doubledutch', 'forani', 'mattytwister', 'powermatty', 'ejectroll', 'halfmatty540', 'mavvyroll', 'whiplash', 'flipinvert', 'rollinvert', 'uhuh', 'knifeedge', 'opentrippy', 'maverick', 'halfmavvy', 'immelmann', 'trippy', 'ham', 'sideloop', 'splits', 'juicyflick', 'snapback', 'cradle', 'rubik', 'cubik', 'barani']) {
    assert.ok(docs.includes('`' + id + '`'), 'doc missing ' + id);
  }
  // Gap is no trick: no row in the table, and the passes it still tracks.
  assert.equal(docs.includes('| `gap` |'), false);
  assert.ok(docs.includes('Gap passes (not a trick)'));
  assert.ok(docs.includes('Powerloop vs Matty'));
  assert.ok(docs.includes('Matty vs Half Matty'));
  assert.ok(docs.includes('Split-S vs Half Matty'));
  assert.ok(docs.includes('Maverick Loop vs Powerloop'));
  assert.ok(docs.includes('Phase matcher'));
  assert.ok(docs.includes('Immelmann vs Split-S'));
  assert.ok(docs.includes('Half Mavvy vs Maverick'));
  assert.ok(docs.includes('Trippy Spin vs Yaw Spin'));
  assert.ok(docs.includes('Ham Spin'));
  assert.ok(docs.includes('inverted the whole time') || docs.includes('upside-down the whole time'));
  assert.ok(docs.includes('nearby pole/tree') || docs.includes('nearby pole'));
  assert.ok(docs.includes('Side Loop vs Powerloop'));
  assert.ok(docs.includes('How to record a real trace'));
  assert.ok(docs.includes('Copy last trace'));
  assert.ok(docs.includes('100/75/50'));
});

test('combo multiplier grows and variety cuts repeats', () => {
  assert.equal(comboMul(1), 1);
  assert.equal(comboMul(2), 1.5);
  assert.equal(comboMul(5), 3);
  assert.equal(comboMul(20), 6);
  assert.equal(varietyMul(0), 1);
  assert.equal(varietyMul(1), 0.75);
  assert.equal(varietyMul(2), 0.5);
  assert.equal(varietyMul(3), 0);
  assert.equal(b2bMul(0), 1);
  assert.equal(b2bMul(1), 0.5);
  assert.equal(b2bMul(2), 0.25);
  assert.equal(execMul(true, false), 0.65);
  assert.equal(execMul(false, true), 0.5);
  assert.ok(Math.abs(nextStreak(1, 500) - 1.05) < 1e-9);
  assert.equal(uniqueBonus(1), 1);
  assert.equal(uniqueBonus(3), 1.1);
  const a = scoreTrick('flip', 0, 1, 1);
  const b = scoreTrick('flip', 1, 2, 1);
  assert.ok(b < a * 1.5, 'repeat should not outpace a fresh flip even with mul');
  assert.equal(scoreTrick('flip', 3, 1, 1), 0);
  const c = scoreTrick('matty', 0, 3, 3);
  assert.ok(c > scoreTrick('flip', 0, 3, 3));
  assert.ok(scoreTrick('flip', 0, 1, 1, { indoor: true }) > scoreTrick('flip', 0, 1, 1));
});

test('body-frame quat delta integrates a pure roll as roll, not pitch', () => {
  const q0 = { x: 0, y: 0, z: 0, w: 1 };
  const q1 = { x: 0, y: 0, z: 0, w: 1 };
  const dt = 0.02, ox = 8;
  const hx = ox * dt * 0.5;
  q1.x += hx * q1.w;
  q1.w += -hx * q1.x;
  const n = Math.hypot(q1.x, q1.y, q1.z, q1.w) || 1;
  q1.x /= n; q1.w /= n;
  const d = bodyDelta(q0, q1, { r: 0, p: 0, y: 0 });
  assert.ok(Math.abs(d.r) > 0.14 && Math.abs(d.r) < 0.2, 'roll delta ' + d.r);
  assert.ok(Math.abs(d.p) < 0.02, 'pitch leak ' + d.p);
  assert.ok(Math.abs(d.y) < 0.02, 'yaw leak ' + d.y);
  assert.ok(upZOf(q0) > 0.99);
  assert.ok(Math.abs(unwrapDelta(0, headingOf(q0))) < 0.01);
});

test('hover wobble and cruise carving score nothing', () => {
  const hover = fly([{ t: 2.0, pitch: 0.3, roll: 0.25, yaw: 0.2, thr: 0.42 }], { z0: 2, vx: 0, maxT: 2.2 });
  assert.deepEqual(labels(hover), []);
  const cruise = fly([{ t: 2.2, pitch: -0.4, roll: 0.3, yaw: 0.15, thr: 0.55 }], { z0: 4, vx: 6, maxT: 2.4 });
  assert.deepEqual(labels(cruise), []);
  const hoverStick = flyPilot([{ t: 2.0, pitchS: 0.08, rollS: 0.06, yawS: 0.05, thr: 0.42 }], {
    z0: 2, vx: 0, maxT: 2.2, rates: WHOOP_ACTUAL, seed: 9, noise: 0.03,
  });
  assert.deepEqual(labels(hoverStick), []);
  const cruiseStick = flyPilot([{ t: 2.2, pitchS: -0.12, rollS: 0.08, yawS: 0.04, thr: 0.55 }], {
    z0: 4, vx: 6, maxT: 2.4, rates: WHOOP_ACTUAL, seed: 10, noise: 0.03,
  });
  assert.deepEqual(labels(cruiseStick), []);
});

test('Ryan bug: normal turn, yaw drift, and carve are not a Trippy Spin', () => {
  const turn = fly(
    [{ t: 0.85, roll: 2.4, yaw: 2.0, pitch: -0.25, thr: 0.6 }, { t: 0.55, roll: 0, yaw: 0, thr: 0.46 }],
    { z0: 4, vx: 6.5, maxT: 1.9 },
  );
  assert.equal(turn.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'normal turn trippy why=' + (turn.why || ''));
  const drift = fly(
    [{ t: 0.7, yaw: 1.4, thr: 0.5 }, { t: 0.55, yaw: 0, thr: 0.46 }],
    { z0: 3.5, vx: 2.2, maxT: 1.7 },
  );
  assert.deepEqual(labels(drift), []);
  const carve = fly(
    [{ t: 1.1, roll: 2.6, yaw: 1.8, pitch: -0.2, thr: 0.64 }, { t: 0.55, roll: 0, yaw: 0, thr: 0.46 }],
    { z0: 4.5, vx: 7.5, maxT: 2.2 },
  );
  assert.equal(carve.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'carve trippy why=' + (carve.why || ''));
  const punch = fly(
    [{ t: 1.1, yaw: 7.2, roll: 1.2, thr: 0.7 }, { t: 0.55, yaw: 0, roll: 0, thr: 0.46 }],
    { z0: 4, vx: 3.5, maxT: 2.1 },
  );
  assert.equal(punch.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'open-air yaw punch stole trippy why=' + (punch.why || ''));
});

test('Trippy and Orbit, flown: yaw about the vertical while the path orbits; tilted back (the tail to the centre) it is a Trippy, nose down on the centre an Orbit; a spin in place is a Yaw Spin', () => {
  // Tilt back, then yaw about the vertical at 5.8 rad/s from the orbit's
  // speed: the thrust swings round and the path circles, the tail inward.
  const trip = fly([{ t: 0.125, pitch: -7, thr: 0.55 }, { t: 2.5, worldYaw: 5.8, thr: 0.6 }, { t: 0.6, thr: 0.5 }], { z0: 5, vy: 2.03, maxT: 3.7 });
  assert.deepEqual(labels(trip), ['opentrippy'], 'tilted back why=' + (trip.why || ''));
  const f = trip.feat, v = trip.view;
  assert.ok(v.yawSpan >= 4 * Math.PI && v.yawRate >= 300 * DEG, 'yaw ' + (v.yawSpan / DEG).toFixed(0) + ' at ' + (v.yawRate / DEG).toFixed(0));
  assert.ok(f.orbitR >= 0.3 && f.orbitR <= 2.5 && f.orbitSpd >= 1 && f.orbitSweep >= Math.PI, 'orbit r ' + f.orbitR.toFixed(2));
  assert.ok(f.orbitTail >= TRIPPY_TAIL, 'the tail to the centre ' + f.orbitTail.toFixed(2));
  assert.equal(trip.pole, 0, 'open air: no pole bonus');
  // The same tilted nose down: the nose on the centre, upright. An Orbit,
  // never a Trippy.
  const orbit = fly([{ t: 0.125, pitch: 7, thr: 0.55 }, { t: 2.5, worldYaw: 5.8, thr: 0.6 }, { t: 0.6, thr: 0.5 }], { z0: 5, vy: -2.03, maxT: 3.7 });
  assert.deepEqual(labels(orbit), ['orbit'], 'nose down why=' + (orbit.why || ''));
  assert.ok(orbit.feat.orbitTail <= ORBIT_TAIL && orbit.feat.orbit2Tail <= ORBIT_TAIL, 'no tail to the centre ' + orbit.feat.orbitTail.toFixed(2));
  // The same spin in place beside the pole is a Yaw Spin (the old Trippy).
  const inPlace = fly([{ t: 1.15, yaw: 7.2, thr: 0.48 }, { t: 0.5, yaw: 0, thr: 0.42 }], { ...NEAR_POLE, maxT: 2.1 });
  assert.deepEqual(labels(inPlace), ['yawspin'], 'in place why=' + (inPlace.why || ''));
});

function aabbCyl(x, z, r, h) {
  return { min: { x: x - r, y: 0, z: z - r }, max: { x: x + r, y: h, z: z + r } };
}

function quatYaw(yaw) {
  const h = yaw * 0.5;
  return { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) };
}

function flyOrbit(opts) {
  const o = opts || {};
  const R = o.R;
  const cx = o.cx, cz = o.cz;
  const colliders = o.colliders;
  const drift = o.drift || 0;
  const look = o.look || 'in';
  const frac = o.frac == null ? 1 : o.frac;
  const rates = o.rates;
  const yawS = o.yawS;
  const rng = o.seed != null ? mulberry(o.seed) : null;
  const noise = o.noise == null ? 0 : o.noise;
  let omega;
  let speedM;
  if (rates && yawS) {
    omega = rateSetpoint(rates.type, yawS, rates.yaw) * DEG;
    speedM = Math.abs(omega) * R / WS;
  } else {
    speedM = o.speed;
    omega = (speedM * WS) / R;
  }
  const period = TAU / Math.abs(omega);
  // yawRate: a spin of its own (rad/s) instead of the camera lock, for spinT
  // s; inverted: upside down throughout.
  const yawRate = o.yawRate || 0;
  const dt = 1 / 60;
  const settle = o.settle != null ? o.settle : 0.55;
  // o.d: go on with this detector (from where its last flight left it).
  const d = o.d || makeDetector();
  const hits = [];
  let theta = 0;
  const wx0 = cx + R, wz0 = cz;
  // World XZ circle → physics XY (wx=px*WS, wz=-py*WS). Camera-lock yaw
  // points at the object (meanDot≈0); tangent yaw follows velocity (≈1).
  // look 'out': the nose away from the centre (the tail toward it).
  const yawAt = (th) => (look === 'tangent' ? (-Math.PI * 0.5 - th) : look === 'out' ? -th : (Math.PI - th));
  const qOf = (yaw) => (o.inverted ? quatMul(quatYaw(yaw), INV_ROLL) : quatYaw(yaw));
  const q0 = qOf(yawAt(0));
  const vx0 = 0;
  const vy0 = -speedM;
  if (!o.d) {
    resetDetector(d, {
      qx: q0.x, qy: q0.y, qz: q0.z, qw: q0.w,
      ox: 0, oy: 0, oz: 0, wx: wx0, wy: 7, wz: wz0, alt: 2,
      speed: speedM, vx: vx0, vy: vy0, vz: 0, clearance: 2, throttle: 0.5, armed: true,
      colliders,
    });
    d.lockout = 0;
  }
  let t = 0;
  const spinT = yawRate ? o.spinT : period * frac;
  let yawNow = yawAt(0);
  const maxT = o.maxT || (spinT + settle + 0.12);
  while (t < maxT) {
    const spinning = t < spinT + 0.02;
    // rateAt(t): the orbit's rate (and speed) times this, for a camera lock.
    const k = o.rateAt ? o.rateAt(t) : 1;
    const om = spinning ? (yawRate || omega * k) : 0;
    if (spinning) theta += omega * k * dt;
    if (spinning && yawRate) yawNow += yawRate * dt;
    const rr = R + (drift ? drift * Math.sin(theta * 2) : 0);
    const wx = cx + rr * Math.cos(theta);
    const wz = cz + rr * Math.sin(theta);
    const q = yawRate ? qOf(yawNow) : qOf(yawAt(theta));
    const vx = -Math.sin(theta) * speedM * k;
    const vy = -Math.cos(theta) * speedM * k;
    let ox = 0, oy = 0;
    if (rng && noise && spinning) {
      ox = (rng() - 0.5) * noise * 1.2;
      oy = (rng() - 0.5) * noise * 1.2;
    }
    const ev = stepDetector(d, {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      ox, oy, oz: om,
      wx, wy: 7, wz, alt: 2,
      speed: speedM * k, vx, vy, vz: 0,
      clearance: 2, throttle: 0.5, armed: true, colliders, ws: WS,
    }, dt);
    if (ev && TRICK_BY_ID[ev]) hits.push(ev);
    t += dt;
  }
  return {
    hits, last: d.lastId, why: d.lastWhy, feat: d.lastFeat, view: featView(d.lastFeat),
    period, speed: speedM, omega, pole: d.lastPole, obj: d.lastObj, d,
  };
}

const YARD_FICUS = BACKYARD_PLAY.ficus;
const YARD_PALM = BACKYARD_PLAY.palms[0];
const CITY_TREE = CITY_PLAY.spins.find((s) => s.kind === 'tree');
const CITY_POLE = CITY_PLAY.spins.find((s) => s.kind === 'pole');
const FICUS_COL = [aabbCyl(YARD_FICUS.x, YARD_FICUS.z, YARD_FICUS.r, YARD_FICUS.h)];
const PALM_COL = [aabbCyl(YARD_PALM.x, YARD_PALM.z, YARD_PALM.r, YARD_PALM.h)];
const CITY_TREE_COL = [aabbCyl(CITY_TREE.x, CITY_TREE.z, CITY_TREE.r, CITY_TREE.h)];
const CITY_POLE_COL = [aabbCyl(CITY_POLE.x, CITY_POLE.z, CITY_POLE.r, CITY_POLE.h)];
const GARAGE_LAMP_COL = [aabbCyl(-6.2, 8.2, 0.22, 4.4)];

// Round a pole a Trippy Spin, round nothing an Open Trippy.
function assertTrippy(r, name, pole) {
  assert.deepEqual(labels(r), [pole ? 'trippy' : 'opentrippy'], name + ' why=' + (r.why || '') + ' last=' + r.last);
}

test('Trippy, scripted: >= 360 deg at >= 150 deg/s on a full orbit of 0.3 m or more at >= 1 m/s, the tail to the centre or the body inverted; a pole at the centre earns the bonus', () => {
  assert.ok(YARD_FICUS.r >= 0.5 && YARD_FICUS.r <= 0.7, 'ficus trunk after 1.25x ' + YARD_FICUS.r);
  assert.ok(BACKYARD_PLAY.planter.rOut >= 3.2 && BACKYARD_PLAY.planter.rOut <= 3.5, 'planter ' + BACKYARD_PLAY.planter.rOut);
  const M = WS;   // metres to scene units
  // The tail held on the centre (look 'out': one turn of yaw per orbit, the
  // nose away from the centre), the way the owner flies it.
  const out = [
    { name: 'R0.35-v1.2', R: 0.35 * M, speed: 1.2 },
    { name: 'R1-v3', R: 1 * M, speed: 3 },
    { name: 'R1.5-v4.5', R: 1.5 * M, speed: 4.5 },
    { name: 'R2.4-v7', R: 2.4 * M, speed: 7 },
    // No top to the radius: 3 m at 9 m/s turns 172 deg/s.
    { name: 'R3-v9', R: 3 * M, speed: 9 },
    { name: 'ficus-R2', R: 2 * M, speed: 6, cx: YARD_FICUS.x, cz: YARD_FICUS.z, colliders: FICUS_COL, pole: 1 },
    { name: 'city-pole-R1', R: 1 * M, speed: 3, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL, pole: 1 },
    { name: 'city-pole-R1-v6', R: 1 * M, speed: 6, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL, pole: 1 },
    { name: 'garage-lamp-R0.8', R: 0.8 * M, speed: 2.4, cx: -6.2, cz: 8.2, colliders: GARAGE_LAMP_COL, pole: 1 },
    { name: 'beside-ficus', R: 0.8 * M, speed: 2.4, cx: YARD_FICUS.x + 3 * M, cz: YARD_FICUS.z, colliders: FICUS_COL, pole: 0 },
    // 360 degrees at 160 deg/s is enough.
    { name: 'slow-160dps', R: 0.8 * M, speed: 2.24 },
    // KISS rates, a stick of 0.55: 165 deg/s.
    { name: 'kiss-ficus-R6 165dps', R: 6, yawS: 0.55, rates: WHOOP_KISS, seed: 407, noise: 0.06, cx: YARD_FICUS.x, cz: YARD_FICUS.z, colliders: FICUS_COL, pole: 1 },
  ].map((s) => ({ cx: 0, cz: 0, colliders: [], frac: 1.2, ...s, name: 'tail in ' + s.name, look: 'out' }));
  // Upside down (synthetic only: no flown trace has the body inverted), the
  // nose anywhere: spinning on its own, or locked on the centre.
  const inv = [
    { name: 'R0.35-v1.2', R: 0.35 * M, speed: 1.2, yawRate: 6.0, spinT: 2.3 },
    { name: 'R0.8-v2', R: 0.8 * M, speed: 2, yawRate: 5.6, spinT: 3.0 },
    { name: 'R1.5-v3.5', R: 1.5 * M, speed: 3.5, yawRate: 7, spinT: 3.2 },
    { name: 'R2.4-v5', R: 2.4 * M, speed: 5, yawRate: 9, spinT: 3.6 },
    { name: 'R0.8-ccw', R: 0.8 * M, speed: 2, yawRate: -6, spinT: 3.0 },
    { name: 'ficus-R2', R: 2 * M, speed: 4, yawRate: 6.5, spinT: 3.7, cx: YARD_FICUS.x, cz: YARD_FICUS.z, colliders: FICUS_COL, pole: 1 },
    { name: 'city-pole-R1', R: 1 * M, speed: 2.5, yawRate: 6.5, spinT: 3.0, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL, pole: 1 },
    { name: 'garage-lamp-R0.8', R: 0.8 * M, speed: 2, yawRate: 6, spinT: 3.0, cx: -6.2, cz: 8.2, colliders: GARAGE_LAMP_COL, pole: 1 },
    { name: 'slow-160dps', R: 0.8 * M, speed: 2, yawRate: 2.8, spinT: 3.0 },
    { name: 'nose on the centre R1-v3', R: 1 * M, speed: 3, frac: 1.2 },
  ].map((s) => ({ cx: 0, cz: 0, colliders: [], ...s, name: 'inverted ' + s.name, inverted: true }));
  const spins = out.concat(inv);
  for (const spec of spins) {
    const r = flyOrbit(spec);
    assertTrippy(r, spec.name, spec.pole);
    assert.ok(r.feat.orbitSweep >= 2 * Math.PI, spec.name + ' a full orbit ' + r.feat.orbitSweep);
    assert.ok(r.feat.orbitTail >= TRIPPY_TAIL, spec.name + ' tail ' + r.feat.orbitTail);
    if (spec.pole != null) assert.equal(r.pole, spec.pole, spec.name + ' pole bonus');
  }
  // The bonus: TRIPPY_POLE_MUL of the points.
  assert.equal(scoreTrick('trippy', 0, 1, 1, { bonus: TRIPPY_POLE_MUL }), Math.round(500 * TRIPPY_POLE_MUL));
  assert.equal(scoreTrick('trippy', 0, 1, 1, {}), 500);
});

test('Trippy is not: an upright orbit with the nose on the centre or spinning on its own (an Orbit), orbits slower than 150 deg/s, slow or short spins, half or three-quarter orbits, a spin flown straight', () => {
  const M = WS;
  // Upright, the nose on the centre (camera lock) or spinning on its own:
  // however tight and fast, an upright orbit is never a Trippy. Each is an
  // Orbit (the tail share of a spin of its own is about a quarter).
  const upright = [
    { name: 'nose in R1-v3', R: 1 * M, speed: 3, frac: 1.2 },
    { name: 'nose in city-pole-R1-v6', R: 3.5, speed: 6, frac: 1.2, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL },
    { name: 'own spin R0.35-v1.2', R: 0.35 * M, speed: 1.2, yawRate: 6.0, spinT: 2.3 },
    { name: 'own spin R0.8-v2', R: 0.8 * M, speed: 2, yawRate: 5.6, spinT: 3.0 },
    { name: 'own spin R1.5-v3.5', R: 1.5 * M, speed: 3.5, yawRate: 7, spinT: 3.2 },
    { name: 'own spin R0.8-ccw', R: 0.8 * M, speed: 2, yawRate: -6, spinT: 3.0 },
    { name: 'own spin city-pole-R1', R: 1 * M, speed: 2.5, yawRate: 6.5, spinT: 3.0, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL },
  ].map((s) => ({ cx: 0, cz: 0, colliders: [], ...s }));
  for (const spec of upright) {
    const r = flyOrbit(spec);
    assert.equal(r.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, spec.name + ' why=' + (r.why || ''));
    assert.ok(r.feat.orbitTail < TRIPPY_TAIL, spec.name + ' tail ' + r.feat.orbitTail);
    assert.deepEqual(labels(r), ['orbit'], spec.name + ' why=' + (r.why || ''));
  }
  // The tail in, but slower than 150 deg/s.
  const lock = [
    { name: 'city-pole-R1-v2', R: 3.5, speed: 2, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL },
    { name: 'actual-ficus-R5 144dps', R: 5, yawS: 0.62, rates: WHOOP_ACTUAL, seed: 401, noise: 0.08, cx: YARD_FICUS.x, cz: YARD_FICUS.z, colliders: FICUS_COL },
  ];
  for (const spec of lock) {
    const r = flyOrbit({ ...spec, look: 'out', frac: 1.2 });
    assert.equal(r.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, spec.name + ' why=' + (r.why || ''));
  }
  // Upside down (the tail term passes), each short of another gate.
  const not = [
    { name: 'slow yaw 140 deg/s', R: 0.8 * M, speed: 2, yawRate: 2.44, spinT: 3.0, cx: 0, cz: 0, colliders: [] },
    // A full orbit (6.7 rad) but 337 degrees of yaw.
    { name: 'short 337 deg', R: 0.35 * M, speed: 2.2, yawRate: 5.5, spinT: 1.05, cx: 0, cz: 0, colliders: [] },
    // 360 degrees and more of yaw, fast, round a centre, but the path only
    // half or three-quarters of the way round it: a Trippy needs the full orbit.
    { name: 'half orbit 200 deg', R: 0.8 * M, speed: 1.2, yawRate: 6.5, spinT: 2.3, cx: 0, cz: 0, colliders: [], sweep: [Math.PI, 2 * Math.PI] },
    { name: 'three-quarter orbit 290 deg', R: 0.8 * M, speed: 1.75, yawRate: 6.5, spinT: 2.3, cx: 0, cz: 0, colliders: [], sweep: [Math.PI, 2 * Math.PI] },
    { name: 'pole half orbit', R: 0.8 * M, speed: 1.2, yawRate: 6.5, spinT: 2.3, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL, sweep: [Math.PI, 2 * Math.PI] },
    { name: 'wide orbit 3 m, 2.4 s', R: 3 * M, speed: 4, yawRate: 7, spinT: 2.4, cx: 0, cz: 0, colliders: [], sweep: [0, 2 * Math.PI] },
    { name: 'slow orbit 0.8 m/s', R: 0.5 * M, speed: 0.8, yawRate: 6.5, spinT: 2.4, cx: 0, cz: 0, colliders: [] },
    { name: 'flown straight', R: 1000 * M, speed: 3, yawRate: 7, spinT: 2.4, cx: 0, cz: 0, colliders: [] },
  ];
  for (const s of not) {
    const spec = { ...s, inverted: true };
    const r = flyOrbit(spec);
    assert.equal(r.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, spec.name + ' why=' + (r.why || ''));
    if (spec.sweep) {
      const sw = r.feat.orbitSweep;
      assert.ok(sw >= spec.sweep[0] && sw < spec.sweep[1], spec.name + ' sweep ' + sw);
    }
  }
});

test('Orbit: a full orbit, upright, >= 360 deg of yaw inside 4.4 s at >= 90 deg/s, 0.3 m or more at >= 1 m/s; 75 points, 100 indoors, the pole bonus as the Trippy\'s', () => {
  const M = WS;
  const def = TRICK_BY_ID.orbit;
  assert.equal(def.tier, 'Beginner');
  assert.equal(trickPoints('orbit', false), 75);
  assert.equal(trickPoints('orbit', true), 100);
  assert.equal(scoreTrick('orbit', 0, 1, 1, { bonus: TRIPPY_POLE_MUL }), Math.round(75 * TRIPPY_POLE_MUL));
  // Nose in at 100 deg/s, 1 m: one orbit in 3.6 s, 1.15 of them in 4.1 s.
  const slow = flyOrbit({ R: 1 * M, speed: 100 * DEG, frac: 1.15, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(slow), ['orbit'], 'slow why=' + (slow.why || ''));
  assert.equal(slow.pole, 0, 'open air');
  // Round the city pole: the bonus.
  const pole = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL });
  assert.deepEqual(labels(pole), ['orbit'], 'pole why=' + (pole.why || ''));
  assert.equal(pole.pole, 1, 'the pole at the centre');
  // Not: 75 deg/s (330 deg inside the 4.4 s window), three-quarters of an
  // orbit, a 0.25 m orbit, a crawl under 1 m/s.
  const crawl = [
    { name: '75 deg/s', R: 1 * M, speed: 75 * DEG, frac: 1.2 },
    { name: 'three-quarters', R: 1 * M, speed: 2, frac: 0.75 },
    { name: '0.25 m', R: 0.25 * M, speed: 0.6, frac: 1.2 },
    { name: '0.9 m/s', R: 0.5 * M, speed: 0.9, frac: 1.2 },
  ];
  for (const s of crawl) {
    const r = flyOrbit({ cx: 0, cz: 0, colliders: [], ...s });
    assert.equal(r.hits.includes('orbit'), false, s.name + ' why=' + (r.why || ''));
  }
});

test('false triggers: turns, small yaw, tangent circles, half orbits, open air', () => {
  const turn = fly(
    [{ t: 0.85, roll: 2.4, yaw: 2.0, pitch: -0.25, thr: 0.6 }, { t: 0.55, roll: 0, yaw: 0, thr: 0.46 }],
    { z0: 4, vx: 6.5, maxT: 1.9, colliders: FICUS_COL },
  );
  assert.equal(turn.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'turn why=' + (turn.why || ''));
  const smallYaw = fly(
    [{ t: 0.7, yaw: 1.4, thr: 0.5 }, { t: 0.55, yaw: 0, thr: 0.46 }],
    { z0: 3.5, vx: 2.2, maxT: 1.7, colliders: FICUS_COL },
  );
  assert.equal(smallYaw.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'small yaw why=' + (smallYaw.why || ''));
  const punch = fly(
    [{ t: 1.1, yaw: 7.2, roll: 1.2, thr: 0.7 }, { t: 0.55, yaw: 0, roll: 0, thr: 0.46 }],
    { z0: 4, vx: 3.5, maxT: 2.1 },
  );
  assert.equal(punch.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'open-air punch why=' + (punch.why || ''));
  const nearPunch = fly(
    [{ t: 1.1, yaw: 7.2, roll: 1.2, thr: 0.7 }, { t: 0.55, yaw: 0, roll: 0, thr: 0.46 }],
    { z0: 4, vx: 3.5, maxT: 2.1, colliders: FICUS_COL, x0: (YARD_FICUS.x - 6) / WS },
  );
  assert.equal(nearPunch.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'forward punch near tree why=' + (nearPunch.why || ''));
  const tangent = flyOrbit({
    name: 'tangent-ficus', R: 6, speed: 5, cx: YARD_FICUS.x, cz: YARD_FICUS.z,
    colliders: FICUS_COL, look: 'tangent',
  });
  assert.equal(tangent.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'tangent circle why=' + (tangent.why || ''));
  const half = flyOrbit({
    name: 'half-ficus', R: 6, speed: 5, cx: YARD_FICUS.x, cz: YARD_FICUS.z,
    colliders: FICUS_COL, frac: 0.55,
  });
  assert.equal(half.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'half orbit why=' + (half.why || ''));
  const openCircle = flyOrbit({
    name: 'open-air-circle', R: 6, speed: 5, cx: 0, cz: 0, colliders: [],
  });
  assert.equal(openCircle.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'open-air circle why=' + (openCircle.why || ''));
  const huge = flyOrbit({
    name: 'huge-yard', R: 18, speed: 6, cx: YARD_FICUS.x, cz: YARD_FICUS.z, colliders: FICUS_COL,
  });
  assert.equal(huge.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'huge circle why=' + (huge.why || ''));
});

const INV_ROLL = { x: 1, y: 0, z: 0, w: 0 };

function quatMul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function axisAngle(ax, ay, az, ang) {
  const h = ang * 0.5;
  const s = Math.sin(h);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(h) };
}

function feedSpin(opts) {
  const o = opts || {};
  let q = o.inverted ? { x: INV_ROLL.x, y: INV_ROLL.y, z: INV_ROLL.z, w: INV_ROLL.w } : { x: 0, y: 0, z: 0, w: 1 };
  const dt = 1 / 60;
  const yawRate = o.yawRate != null ? o.yawRate : 7.2;
  const rollRate = o.rollRate || 0;
  const pitchRate = o.pitchRate || 0;
  const spinT = o.spinT != null ? o.spinT : 1.15;
  const settleT = o.settleT != null ? o.settleT : 0.55;
  const drift = o.drift || 0;
  const d = makeDetector();
  const hits = [];
  const sample0 = {
    qx: q.x, qy: q.y, qz: q.z, qw: q.w,
    ox: 0, oy: 0, oz: 0, wx: 0, wy: 7, wz: 0, alt: 2, speed: 0.25,
    vx: 0.2, vy: 0, vz: 0, clearance: 2, throttle: 0.45, armed: true,
  };
  resetDetector(d, sample0);
  d.lockout = 0;
  let t = 0;
  let wx = 0;
  const maxT = spinT + settleT;
  while (t < maxT) {
    const spinning = t < spinT;
    const ox = spinning ? rollRate : 0;
    const oy = spinning ? pitchRate : 0;
    const oz = spinning ? yawRate : 0;
    if (ox || oy || oz) {
      q = quatMul(q, axisAngle(1, 0, 0, ox * dt));
      q = quatMul(q, axisAngle(0, 1, 0, oy * dt));
      q = quatMul(q, axisAngle(0, 0, 1, oz * dt));
      const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
      q.x /= n; q.y /= n; q.z /= n; q.w /= n;
    }
    if (drift) wx += drift * dt;
    const ev = stepDetector(d, {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      ox, oy, oz, wx, wy: 7, wz: 0, alt: 2,
      speed: Math.max(0.25, Math.abs(drift)),
      vx: drift || 0.2, vy: 0, vz: 0,
      clearance: 2, throttle: 0.45, armed: true,
    }, dt);
    if (ev && TRICK_BY_ID[ev]) hits.push(ev);
    t += dt;
  }
  return { hits, last: d.lastId, why: d.lastWhy, feat: d.lastFeat, view: featView(d.lastFeat) };
}

function hamFeat(extra) {
  const e = extra || {};
  const f = makeFeat();
  f.dur = e.dur != null ? e.dur : 1.2;
  f.n = e.n != null ? e.n : 48;
  f.yaw = e.yaw != null ? e.yaw : TAU;
  f.pathY = e.pathY != null ? e.pathY : Math.abs(f.yaw);
  f.pitch = e.pitch || 0;
  f.roll = e.roll || 0;
  f.pathP = e.pathP != null ? e.pathP : Math.abs(f.pitch);
  f.pathR = e.pathR != null ? e.pathR : Math.abs(f.roll);
  f.peakY = e.peakY != null ? e.peakY : 6.2;
  f.tYaw360 = e.tYaw360 != null ? e.tYaw360 : 1.15;
  f.upMin = e.upMin != null ? e.upMin : -1;
  f.upMax = e.upMax != null ? e.upMax : -0.85;
  f.invT = (e.inv != null ? e.inv : 0.96) * f.dur;
  f.travelH = e.travelH != null ? e.travelH : 2.2;
  f.radMax = e.radMax != null ? e.radMax : 1.8;
  f.objNearN = e.objNearN || 0;
  // The turn about the vertical while inverted: the yaw, when the whole
  // segment stayed past up-Z -0.5.
  f.invYawUp = e.invYaw != null ? e.invYaw : (f.upMax < -0.5 ? Math.abs(f.yaw) : 0);
  return f;
}

test('Ham Spin fires on a sustained inverted 360° yaw', () => {
  const cls = classifyFeat(hamFeat());
  assert.equal(cls.id, 'ham', 'feat why=' + (cls.why || ''));
  const inv = feedSpin({ inverted: true, yawRate: 7.2, spinT: 1.15, settleT: 0.55 });
  assert.deepEqual(labels(inv), ['ham'], 'feed why=' + (inv.why || '') + ' upMax=' + (inv.feat && inv.feat.upMax));
  const ccw = feedSpin({ inverted: true, yawRate: -7.4, spinT: 1.15, settleT: 0.55 });
  assert.deepEqual(labels(ccw), ['ham'], 'ccw why=' + (ccw.why || ''));
  const fast = feedSpin({ inverted: true, yawRate: 8.4, spinT: 0.95, settleT: 0.55 });
  assert.deepEqual(labels(fast), ['ham'], 'fast why=' + (fast.why || ''));
});

test('Ham Spin does not fire on flips, rolls, or normal yaw', () => {
  const upright = feedSpin({ inverted: false, yawRate: 7.5, spinT: 1.0, settleT: 0.5 });
  assert.equal(upright.hits.includes('ham'), false, 'upright yaw ham why=' + (upright.why || ''));
  assert.ok(upright.hits.includes('yawspin') || upright.last === 'yawspin', 'upright yaw should stay Yaw Spin ' + upright.last);
  const flip = fly(
    [{ t: 0.85, pitch: 8.5, thr: 0.45 }, { t: 0.5, pitch: 0, thr: 0.4 }],
    { z0: 5, vx: 0.4, maxT: 1.8 },
  );
  assert.equal(flip.hits.includes('ham'), false, 'flip ham why=' + (flip.why || ''));
  const roll = fly(
    [{ t: 0.85, roll: 8.5, thr: 0.5 }, { t: 0.5, roll: 0, thr: 0.45 }],
    { z0: 4, vx: 3, maxT: 1.8 },
  );
  assert.equal(roll.hits.includes('ham'), false, 'roll ham why=' + (roll.why || ''));
  const drift = feedSpin({ inverted: true, yawRate: 1.4, spinT: 0.7, settleT: 0.55 });
  assert.equal(drift.hits.includes('ham'), false, 'slow inv yaw ham why=' + (drift.why || ''));
  const pass = classifyFeat(hamFeat({ yaw: 0.4, pathY: 0.4, tYaw360: 99, pitch: 6.3, pathP: 6.3, upMax: 0.95, upMin: -1, inv: 0.35 }));
  assert.notEqual(pass.id, 'ham', 'flip-through-inverted feat scored ' + pass.id);
  const rollPass = classifyFeat(hamFeat({ yaw: 0.3, pathY: 0.3, tYaw360: 99, roll: 6.4, pathR: 6.4, upMax: 0.95, upMin: -1, inv: 0.4 }));
  assert.notEqual(rollPass.id, 'ham', 'roll-through-inverted feat scored ' + rollPass.id);
  const levelYaw = classifyFeat(hamFeat({ upMin: 0.8, upMax: 0.99, inv: 0 }));
  assert.notEqual(levelYaw.id, 'ham', 'upright 360 feat scored ' + levelYaw.id);
});

test('Ham Spin counts only the turn about the vertical while inverted; a full Roll stays a Roll', () => {
  // Inverted the whole time: all of the yaw. Upright at both ends, the turn
  // made past up-Z -0.5 is what counts (invYaw), not the body's yaw.
  assert.equal(classifyFeat(hamFeat({ yaw: 5.4, pathY: 5.4, upMax: 1, invYaw: 5.3 })).id, 'ham');
  assert.notEqual(classifyFeat(hamFeat({ yaw: 6.0, pathY: 6.0, upMax: 1, invYaw: 5.1 })).id, 'ham');
  assert.equal(classifyFeat(hamFeat({ yaw: 4.0, pathY: 4.0, upMax: 1, invYaw: 5.5 })).id, 'ham');
  // On Acro (f.cube is not 0) from exactly 290 degrees; on Angle that is still none.
  const at = (invYaw, cube) => classifyFeat(Object.assign(hamFeat({ yaw: 5.4, pathY: 5.4, upMax: 1, invYaw }), { cube })).id;
  assert.equal(at(290 * Math.PI / 180, -1), 'ham');
  assert.notEqual(at(289.9 * Math.PI / 180, -1), 'ham');
  assert.notEqual(at(290 * Math.PI / 180, 0), 'ham');
  // A flip in and out does not make it a Flip.
  const fyf = hamFeat({ yaw: 5.9, pathY: 5.9, pitch: -5.85, pathP: 5.85, upMax: 1, upMin: -1, inv: 0.61, invYaw: 5.32 });
  fyf.flipDn = 5.25;
  assert.equal(classifyFeat(fyf).id, 'ham');
  fyf.invYawUp = 4.5;
  assert.equal(classifyFeat(fyf).id, 'flip');
  // A full Roll (300 degrees in 1.5 s at 250 deg/s) that also turned 300
  // degrees about the vertical past up-Z -0.5 is a Roll.
  const roll = hamFeat({ yaw: 0.3, pathY: 0.3, roll: 6.4, pathR: 6.4, upMax: 0.95, upMin: -1, inv: 0.3, invYaw: 5.6 });
  roll.rollUp = 6.4; roll.rollUpT = 1.0;
  assert.equal(classifyFeat(roll).id, 'roll');
  roll.rollUpT = 2.0;   // 183 deg/s: no Roll, so the inverted turn is a Ham
  assert.equal(classifyFeat(roll).id, 'ham');
});

test('turtled inverted deck does not score a trick', () => {
  const deck = fly([{ t: 1.2, thr: 0.0 }], {
    z0: 0.02, vx: 0, threeD: true, quat: { x: 1, y: 0, z: 0, w: 0 },
    maxT: 1.3, clearance: 0.01, allowFloor: true,
  });
  assert.deepEqual(labels(deck), []);
});

test('labeled QuadPhysics library: one label per maneuver, zero doubles', () => {
  const rows = [];
  const confuse = [];
  for (const c of LIBRARY) {
    const r = fly(c.phases, c.opts);
    const got = labels(r);
    const want = c.id ? [c.id] : [];
    rows.push({ name: c.name, want: c.id || 'none', got: got.join(',') || 'none' });
    if (got.join(',') !== want.join(',')) {
      confuse.push(c.name + ' want=' + (c.id || 'none') + ' got=[' + got.join(',') + '] why=' + (r.why || ''));
    } else if (c.pass && !(r.gapSeq > 0 && r.gapNote.startsWith(c.pass))) {
      confuse.push(c.name + ' want a pass "' + c.pass + '", the last: ' + (r.gapNote || 'none'));
    }
  }
  assert.equal(confuse.length, 0, 'confusion:\n' + confuse.join('\n') + '\n' + rows.map((x) => x.name + '→' + x.got).join('\n'));
});

test('Ryan lock: Juicy Flick, Roll, Flip, Snapback, Matty stay one-label', () => {
  const lockIds = new Set(['juicyflick', 'roll', 'flip', 'snapback', 'matty', 'sideloop', 'maverick']);
  const confuse = [];
  for (const c of LIBRARY) {
    if (!lockIds.has(c.id)) continue;
    const r = fly(c.phases, c.opts);
    const got = labels(r);
    if (got.length !== 1 || got[0] !== c.id) {
      confuse.push(c.name + ' want=' + c.id + ' got=[' + got.join(',') + '] why=' + (r.why || ''));
    }
  }
  assert.equal(confuse.length, 0, 'locked tricks regressed:\n' + confuse.join('\n'));
});

test('what Angle calls otherwise, as before: a yaw, then a roll round nothing (Acro: a Roll) is a Side Loop, and a dive (Acro: nothing) is one', () => {
  const angle = (d) => { d.acro = 0; };
  for (const [list, f] of [[LIBRARY, fly], [PILOT_LIBRARY, flyPilot]]) {
    for (const c of list.filter((x) => x.angle)) {
      assert.deepEqual(labels(f(c.phases, { ...c.opts, pre: angle })), [c.angle], c.name);
    }
  }
});

// Rolls that go round a bar: yaw rad/s for 0.25 s, roll rad/s, forward m/s,
// throttle, and the bar inside the loop (x, z, m).
const ROUND = [
  [6.28, -4.5, 3, 0.85, 0.1, 7.06], [6.28, -5.5, 5, 0.85, 0.8, 6.84], [6.28, -7.5, 5, 0.85, 1.4, 6.61], [6.28, -9, 7, 0.85, 2.3, 6.52],
  [-6.28, 4.5, 5, 0.85, 0.4, 7.08], [-6.28, 5.5, 7, 0.85, 1.5, 6.84], [-6.28, 7.5, 3, 0.85, 0.5, 6.57], [-6.28, 9, 5, 0.85, 1.6, 6.53],
];

test('upside down over an object, then rolled or pitched back out: no Half Matty on Acro, it pays what it does over nothing', () => {
  const half = [{ t: 0.15, thr: 1 }, { t: 0.52, pitch: 6, thr: 0.15 }], o = { z0: 4, vx: 5, maxT: 3, colliders: MATTY_BAR };
  const out = { right: { t: 0.35, roll: 9, thr: 0.3 }, left: { t: 0.35, roll: -9, thr: 0.3 }, back: { t: 0.5, pitch: -6, thr: 0.3 }, on: { t: 0.52, pitch: 6, thr: 0.3 } };
  for (const hold of [0, 0.1, 0.2, 0.3, 0.4, 0.6]) {
    const run = (way, x) => labels(fly([...half, ...(hold ? [{ t: hold, thr: 0.1 }] : []), out[way], { t: 1, thr: 0.6 }], { ...o, ...x }));
    for (const way of ['right', 'left', 'back']) {
      const got = run(way);
      assert.ok(!got.includes('halfmatty'), way + ' after ' + hold + ' s');
      assert.deepEqual(got, run(way, { colliders: null }), way + ' after ' + hold + ' s, as over nothing');
    }
    if (hold < 0.4) assert.deepEqual(run('right'), ['juicyflick'], hold + ' s');
    if (hold < 0.5) {
      assert.deepEqual(run('on'), [hold < 0.35 ? 'flip' : 'segflip'], 'pitched on after ' + hold + ' s, never back under');
      assert.deepEqual(run('right', { pre: ON_ANGLE }), ['juicyflick'], 'Angle as before');
    }
  }
  assert.deepEqual(labels(fly([...half, { t: 0.9, thr: 0.1 }], { ...o, maxT: 2 })), [], 'held upside down');
});

test('Immelmann (Acro): a weak one, 0.5 m of climb, is an Immelmann at 250 (275 indoors); out lower than in, a Snapback', () => {
  const angle = (d) => { d.acro = 0; };
  const imm = (thr, low) => [[{ t: 0.1, thr: 0.8 }, { t: 0.21, pitch: -7.5, thr }, { t: 0.21, pitch: -7.5, thr: low }, { t: 0.26, roll: 12, thr: low }, { t: 0.7, thr: 0.8 }], { z0: 5, vx: 8, maxT: 2 }];
  const run = (thr, low, x) => { const [ph, o] = imm(thr, low); return labels(fly(ph, { ...o, ...x })); };
  assert.deepEqual(run(0.5, 0.15), ['immelmann']);
  assert.deepEqual(run(0.5, 0.15, { pre: angle }), ['snapback'], 'Angle asks 1 m');
  assert.deepEqual(run(0.3, 0.1), ['snapback'], 'hardly climbs, comes out lower');
  assert.deepEqual([trickPoints('immelmann', false, true), trickPoints('immelmann', true, true)], [250, 275]);
  assert.deepEqual([trickPoints('immelmann', false), trickPoints('immelmann', true)], [100, 100], 'Angle');
  for (const indoor of [false, true]) assert.ok(trickPoints('immelmann', indoor, true) > trickPoints('snapback', indoor, true));
  assert.equal(scoreTrick('immelmann', 0, 1, 1, { acro: true }), 250);
});

test('Side Loop (Acro): a full roll under an object, over it and back under it; beside it or without it, a Roll', () => {
  const bar = (x, z) => [{ min: { x: (x - 0.12) * WS, y: (z - 0.15) * WS, z: -2 * WS }, max: { x: (x + 0.12) * WS, y: (z + 0.15) * WS, z: 2 * WS } }];
  // Yaw left or right 90 degrees, or none, then roll against the travel.
  // w rad/s; the bar where the path goes round it (x, z).
  for (const [yaw, w, vx, thr, x, z] of ROUND) {
    const T = 2 * Math.PI / Math.abs(w);
    const ph = [{ t: 0.16, thr: 0.45 }, { t: 0.25, yaw, thr: 0.45 }, { t: T * 0.6, roll: w, thr }, { t: T * 0.4, roll: w, thr: 1 }, { t: 0.9, thr: 0.6 }];
    const o = { z0: 6, vx, maxT: 0.41 + T + 0.9 }, at = yaw + ' ' + w + ' ' + vx;
    assert.deepEqual(labels(fly(ph, { ...o, colliders: bar(x, z) })), ['sideloop'], at);
    assert.deepEqual(labels(fly(ph, { ...o, colliders: bar(x + 4, z) })), ['roll'], at + ', the bar beside it');
    assert.deepEqual(labels(fly(ph, o)), ['roll'], at + ', no bar');
  }
});

test('pilot traces (Actual/KISS, imperfect stick): one label, no Powerloop/Matty steal', () => {
  const confuse = [];
  for (const c of PILOT_LIBRARY) {
    const r = flyPilot(c.phases, c.opts);
    const got = labels(r);
    if (got.length !== 1 || got[0] !== c.id) {
      confuse.push(c.name + ' want=' + c.id + ' got=[' + got.join(',') + '] why=' + (r.why || ''));
    }
    if (c.id !== 'powerloop' && c.id !== 'matty' && (got.includes('powerloop') || got.includes('matty'))) {
      confuse.push(c.name + ' stole powerloop/matty got=[' + got.join(',') + ']');
    }
  }
  assert.equal(confuse.length, 0, 'pilot confusion:\n' + confuse.join('\n'));
});

test('Actual half-stick is above RATE_START so Maverick can open a window', () => {
  const dps = rateSetpoint(WHOOP_ACTUAL.type, 0.5, WHOOP_ACTUAL.pitch);
  const rad = dps * DEG;
  assert.ok(rad > RATE_START, 'stick 0.5 Actual ' + rad.toFixed(3) + ' rad/s vs RATE_START ' + RATE_START);
  assert.ok(RATE_START < 1.2, 'RATE_START should catch whoop Actual half-stick');
});

// ---- The library on the bf core ----
//
// sim-core (Betaflight 4.5.1, the owner's Air65 on the owner's diff), sampled
// as the page samples it: the core's onSample every 4 ms of sim time, the
// latest tick read with tickState (sim-core-adapter.js), the detector stepped
// at 4 ms. Armed on a floor 60 m down, then put at the maneuver's start pose
// and speed (a pose event), in acro. The library's body rates become sticks
// through the diff's own rates (Actual: 20 deg/s centre, 740 max on roll and
// pitch, 700 on yaw; Betaflight's yaw stick right is nose right, the module
// frame's negative yaw); its throttle is scaled by BF_THR for the Air65, and a
// phase's tS is a throttle stick as it is.
const BF_THR = 0.7;
const BF_RATES = pilotRatesDefault();
let bfWasm = null;
function bfStick(radps, axis) {
  const want = Math.abs(radps) / DEG;
  if (want < 1) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (rateSetpoint(BF_RATES.type, m, BF_RATES[axis]) < want) lo = m; else hi = m;
  }
  return Math.sign(radps) * hi;
}
async function flyBf(phases, opts) {
  const o = opts || {};
  if (!bfWasm) bfWasm = WebAssembly.compile(readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')));
  const core = await createBfCore({
    SimCore,
    wasm: await bfWasm,
    airframe: JSON.parse(readFileSync(join(root, 'vendor/sim-core/airframes/air65.json'), 'utf8')),
    diff: readFileSync(join(root, 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), 'utf8'),
    world: { floorZ: -60, boxes: [], triggers: [] },
  });
  core.respawn({ x: 0, y: 0, z: -59.98 }, { x: 0, y: 0, z: 0, w: 1 });
  core.setMode('acro');
  let wall = 0;
  let stick = { r: 0, p: 0, y: 0, t: 0 };
  const poll = (onSample) => {
    const ts = core.stamp(wall);
    if (ts !== null) core.input(stick, ts);
    core.advance(4, true, null, onSample);
    wall += 4;
    core.anchor(wall);
  };
  for (let i = 0; i < 100; i++) poll();
  core.setArm(true);
  for (let i = 0; i < 150 && !core.getState().armed; i++) poll();
  assert.ok(core.getState().armed, 'the bf core armed');
  core.teleport({ x: o.x0 || 0, y: o.y0 || 0, z: o.z0 == null ? 8 : o.z0 }, o.quat || { x: 0, y: 0, z: 0, w: 1 }, { x: o.vx || 0, y: o.vy || 0, z: o.vz || 0 });
  const d = makeDetector();
  if (o.acro != null) d.acro = o.acro;
  const hits = [];
  const st = emptyState();
  const sample = { ws: WS, colliders: o.colliders || null, gaps: o.gaps || null };
  let first = true;
  let samples = 0;
  const onSample = () => {
    const s = core.tickState(st);
    const p = s.position, v = s.velocity, q = s.quaternion, w = s.omega;
    sample.qx = q.x; sample.qy = q.y; sample.qz = q.z; sample.qw = q.w;
    sample.ox = w.x; sample.oy = w.y; sample.oz = w.z;
    // As qpSample, or (o.page) as the page (sim.html toScene: wx = -y, wz = -x),
    // which the Cradle needs (positions against the core's nose and velocity).
    if (o.page) { sample.wx = -p.y * WS; sample.wy = p.z * WS; sample.wz = -p.x * WS; }
    else { sample.wx = p.x * WS; sample.wy = p.z * WS; sample.wz = -p.y * WS; }
    sample.alt = p.z;
    sample.vx = v.x; sample.vy = v.y; sample.vz = v.z; sample.speed = Math.hypot(v.x, v.y, v.z);
    sample.clearance = s.clearance; sample.armed = s.armed; sample.throttle = stick.t;
    sample.sr = stick.r; sample.sp = stick.p; sample.sy = stick.y;
    samples++;
    if (first) { resetDetector(d, sample); d.lockout = 0; first = false; return; }
    const wasLive = d.live;
    const clock = d.clock;
    const ev = stepDetector(d, sample, 0.004);
    if (ev && TRICK_BY_ID[ev]) { hits.push(ev); hitAt.push(clock); }
    if (wasLive && !d.live) ends.push({ id: d.lastId || null, merged: d.lastMerge ? d.lastMerge.segs : 0, why: d.lastWhy, cradle: d.lastCradleSeg });
  };
  const hitAt = [];
  const ends = [];
  let t = 0, phaseI = 0, phaseT = 0;
  const maxT = o.maxT || 3.2;
  while (t < maxT) {
    const ph = phases[Math.min(phaseI, phases.length - 1)];
    stick = {
      r: bfStick(ph.roll || 0, 'roll'),
      p: bfStick(ph.pitch || 0, 'pitch'),
      y: bfStick(-(ph.yaw || 0), 'yaw'),
      t: ph.tS != null ? ph.tS : Math.min(1, (ph.thr == null ? 0.55 : ph.thr) * BF_THR),
    };
    poll(onSample);
    t += 0.004; phaseT += 0.004;
    if (ph.t != null && phaseT >= ph.t - 1e-9 && phaseI < phases.length - 1) { phaseI++; phaseT = 0; }
  }
  return { hits, hitAt, why: d.lastWhy, dir: d.lastDir, samples, feat: d.lastFeat, phases: d.lastPhases, gapBack: d.lastGapBack, merge: d.lastMerge, ends, gapSeq: d.gapSeq, gapNote: d.gapNote, cradle: d.cg.out.slice(), posts: d.cg.postN, loops: d.lastLoops, verdicts: d.lg.out.slice() };
}

// One flight per trick type: the library's own where it flies the same on the
// bf core, and the bf core's own. On the Air65 the library's powerloops do
// not climb 1.5 m at its throttle (full throttle does), and the phase
// matcher's tricks fly their paths a little differently (their objects are
// placed round the Air65's path).
const BF_MATTY = { id: 'matty', name: 'bf-matty', phases: [{ t: 0.3, tS: 1.0 }, { t: 0.5, pitch: 6, tS: 0.05 }, { t: 0.45, pitch: 6, tS: 0.9 }, { t: 0.8, tS: 0.45 }], opts: { z0: 4, vx: 5, maxT: 2.5, colliders: BF_MATTY_BAR } };
const BF_HALFMATTY = { id: 'halfmatty', name: 'bf-halfmatty', phases: [{ t: 0.3, tS: 1.0 }, { t: 0.52, pitch: 6, tS: 0.05 }, { t: 0.9, tS: 0.1 }], opts: { acro: 0, z0: 4, vx: 5, maxT: 2.0, colliders: BF_MATTY_BAR } };
// The Maverick round its bar on the Air65: a pull of about 70 degrees over
// it, a fast push at the top (about 100 in 0.22 s), the glide down backwards,
// forward under it again.
const BF_MAV_PHASES = [{ t: 0.3, tS: 0.5 }, { t: 0.16, pitch: -7.5, tS: 1.0 }, { t: 0.3, tS: 0.7 }, { t: 0.22, pitch: 8, tS: 0.2 }, { t: 0.5, tS: 0.1 }, { t: 1.4, tS: 0.48 }];
const BF_MAVERICK = { id: 'maverick', name: 'bf-maverick', phases: BF_MAV_PHASES, opts: { z0: 5, vx: 6, maxT: 3.3, colliders: BF_MAV_BAR } };
const BF_IMMELMANN = { id: 'immelmann', name: 'bf-immelmann', phases: [{ t: 0.1, tS: 0.6 }, { t: 0.25, pitch: -6.3, tS: 1.0 }, { t: 0.25, pitch: -6.3, tS: 0.15 }, { t: 0.26, roll: 12, tS: 0.15 }, { t: 0.7, tS: 0.6 }], opts: { z0: 5, vx: 7, maxT: 2.0 } };
const BF_HALFMAVVY = { id: 'halfmavvy', name: 'bf-halfmavvy', phases: [{ t: 0.45, pitch: -2.7, tS: 1.0 }, { t: 0.55, pitch: 5, tS: 0.3 }, { t: 0.27, roll: 11.5, tS: 0.3 }, { t: 0.95, pitch: 5, tS: 0.5 }, { t: 0.9, tS: 0.45 }], opts: { z0: 4, vx: 5, maxT: 3.6, colliders: HMV_CEIL } };
// The Barani round its bar on the Air65: a punch, a half loop back to
// upside down over the bar, 200 degrees of yaw upside down (the nose about
// level: the camera below the horizon), the Matty forward down the far
// side, a pull back to fly backwards, back under the bar.
const BF_BARANI = { id: 'barani', name: 'bf-barani', phases: [{ t: 0.25, tS: 0.5 }, { t: 0.2, tS: 1.0 }, { t: 0.45, pitch: -7, tS: 0.9 }, { t: 0.49, yaw: 7.2, tS: 0.15 }, { t: 0.45, pitch: 7, tS: 1.0 }, { t: 0.15, pitch: -5, tS: 0.9 }, { t: 1.2, tS: 0.6 }], opts: { z0: 5, vx: 5, maxT: 3.0, colliders: BF_BARANI_BAR } };
// The owner's open-air Baranis of the old rule on the bf core (round no
// object: no Barani now): at 28.6 and 34.2 s a punch, a half flip back to
// inverted, a half twist by yaw falling inverted, a half flip on; at 38.1 s
// fast forward, a front flip past inverted, a half roll there, on to
// upright.
const BF_BARANI_YAW = { phases: [{ t: 0.4, tS: 1.0 }, { t: 0.3, pitch: -10.5, tS: 0.3 }, { t: 0.45, yaw: 7.2, tS: 0.2 }, { t: 0.3, pitch: 10.5, tS: 0.4 }, { t: 0.8, tS: 0.5 }], opts: { z0: 5, vx: 4, maxT: 3.2 } };
const BF_BARANI_ROLL = { phases: [{ t: 0.15, tS: 0.5 }, { t: 0.38, pitch: 10.5, tS: 0.3 }, { t: 0.286, roll: 11, tS: 0.3 }, { t: 0.16, pitch: 10.5, tS: 0.4 }, { t: 0.8, tS: 0.5 }], opts: { z0: 6, vx: 7, maxT: 2.6 } };
// The bf Maverick with a half twist by yaw (yawT seconds at 7.2 rad/s) at
// its top, upright.
const mavYaw = (yawT) => [{ t: 0.3, tS: 0.5 }, { t: 0.16, pitch: -7.5, tS: 1.0 }, { t: 0.3, tS: 0.7 }, { t: yawT, yaw: 7.2, tS: 0.5 }, { t: 0.22, pitch: 8, tS: 0.2 }, { t: 0.5, tS: 0.1 }, { t: 1.4, tS: 0.48 }];
// The owner's Cradle (2026-11-20) on the bf core, the page's mapping: a pole
// (a scene box over core x px, y py, w square, h tall from z0) 3 m ahead,
// beside the path. At 5 m/s, level, past it on one side; then a pull back
// to about 50 degrees of nose up with a quarter second of roll toward the
// pole's side and the roll taken out (the path slides across behind it), a
// hold, a push back to level. It decelerates, goes back past the pole on
// its other side against the nose (130-140 degrees off it), and the Cradle
// is called there. roll: the roll's sign (-1 left, toward a pole at +y).
const poleCore = (px, py, w = 0.1, h = 9, z0 = 0) => [{
  min: { x: -(py + w / 2) * WS, y: z0 * WS, z: -(px + w / 2) * WS },
  max: { x: -(py - w / 2) * WS, y: (z0 + h) * WS, z: -(px - w / 2) * WS },
}];
const crdPhases = (roll, R, T, P) => [
  { t: 0.95, tS: 0.42 }, { t: T, pitch: -P, roll: roll * R, tS: 0.5 }, { t: T, pitch: -P * 0.3, roll: -roll * R, tS: 0.5 },
  { t: 0.6, tS: 0.55 }, { t: 0.3, pitch: 2.5, tS: 0.5 }, { t: 1, tS: 0.45 },
];
const CRD_OPTS = (cols, z0) => ({ z0: z0 == null ? 3 : z0, vx: 5, maxT: 3, page: true, colliders: cols });
const BF_CRADLES = [
  { id: 'cradle', name: 'crd-std', phases: crdPhases(-1, 3, 0.25, 3), opts: CRD_OPTS(poleCore(3, 0.4)) },
  { id: 'cradle', name: 'crd-slow', phases: crdPhases(-1, 2.5, 0.3, 2.5), opts: CRD_OPTS(poleCore(3, 0.4)) },
  { id: 'cradle', name: 'crd-mirror', phases: crdPhases(1, 3, 0.25, 3), opts: CRD_OPTS(poleCore(3, -0.4)) },
  // A mezzanine column (0.2 m square, 3.05 m tall), flown under its top.
  { id: 'cradle', name: 'crd-column', phases: crdPhases(-1, 3, 0.25, 3), opts: CRD_OPTS(poleCore(3, 0.45, 0.2, 3.05), 1.8) },
];

// The bf Maverick with the pull and the push apart: a pause of `pause` s
// holding the nose up between them.
const mavInTwo = (pause) => [{ t: 0.3, tS: 0.5 }, { t: 0.16, pitch: -7.5, tS: 1.0 }, { t: pause, tS: 0.7 }, { t: 0.22, pitch: 8, tS: 0.2 }, { t: 0.5, tS: 0.1 }, { t: 1.4, tS: 0.48 }];
const MAV_TWO_OPTS = { z0: 5, vx: 6, maxT: 3.8, colliders: BF_MAV_BAR };
const BF_LIBRARY = [
  ...['flip-front', 'flip-back', 'roll-fast', 'yaw-fast', 'ss-fast', 'pole-spin', 'ham-inv', 'ham-flip-yaw-flip',
    'sl-std', 'jf-fast', 'sb-fast', 'rk-std', 'ck-std', 'dive-std', 'gap-generic-slot', 'prox-std'].map((n) => LIBRARY.find((c) => c.name === n)),
  ...BF_CRADLES,
  { id: 'powerloop', name: 'bf-powerloop', phases: [{ t: 0.25, pitch: 0, tS: 0.75 }, { t: 1.0, pitch: -6.4, tS: 1.0 }, { t: 0.6, pitch: 0, tS: 0.35 }], opts: { z0: 6, vx: 7, maxT: 3.2, colliders: BF_PL_BAR } },
  BF_MATTY, BF_HALFMATTY, BF_MAVERICK, BF_IMMELMANN, BF_HALFMAVVY, BF_BARANI,
];

test('bf core: every trick type, flown on sim-core and sampled every 4 ms, is its one label', async () => {
  const confuse = [];
  const flown = new Set();
  for (const c of BF_LIBRARY) {
    assert.ok(c, 'a BF_LIBRARY name is missing from LIBRARY');
    const r = await flyBf(c.phases, c.opts);
    assert.ok(r.samples > c.opts.maxT * 240, c.name + ': sampled every 4 ms (' + r.samples + ')');
    const want = c.id ? [c.id] : [];
    if (r.hits.join(',') !== want.join(',')) {
      confuse.push(c.name + ' want=' + (c.id || 'none') + ' got=[' + r.hits.join(',') + '] why=' + (r.why || '').replace(/\n/g, ' '));
      continue;
    }
    if (c.pass && !(r.gapSeq > 0 && r.gapNote.startsWith(c.pass))) {
      confuse.push(c.name + ' want a pass "' + c.pass + '", the last: ' + (r.gapNote || 'none'));
      continue;
    }
    if (c.name === 'flip-front') assert.equal(r.dir, 1, 'a front flip says front');
    if (c.name === 'flip-back') assert.equal(r.dir, -1, 'a back flip says back');
    flown.add(c.id);
  }
  assert.equal(confuse.length, 0, 'bf core confusion:\n' + confuse.join('\n'));
  // Trippy and Orbit fly on the bf core in the Rig, in the tests below.
  for (const id of new Set(LIBRARY.map((c) => c.id))) {
    if (id && id !== 'opentrippy' && id !== 'orbit') assert.ok(flown.has(id), id + ' flown on the bf core');
  }
});

// The owner's inverted yaw spin on both cores: a half flip in, a yaw while
// inverted, a half flip out. Clean, with about 330 degrees of yaw, it is one
// Ham; with 260 it is a Flip; with the yaw run into the flips the turn about
// the vertical drops (the yaw made while tilted turns little about it) and it
// is a Flip. In every one the turn made past up-Z -0.5 comes within a few
// degrees of the whole turn about the vertical (v.yawSpan): the attempt-log
// replay (test_sim_tricks_attempt_log.mjs) takes one for the other in logs
// recorded before the first was.
const FYF_OPTS = { z0: 7, vx: 1, maxT: 2.6 };
const FYF = [
  { want: 'ham', name: 'clean, 330 deg of yaw', phases: [{ t: 0.3, pitch: -10.5, thr: 0.5 }, { t: 0.8, yaw: 7.2, thr: 0.3 }, { t: 0.26, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }] },
  { want: 'flip', name: 'clean, 260 deg of yaw', phases: [{ t: 0.3, pitch: -10.5, thr: 0.5 }, { t: 0.63, yaw: 7.2, thr: 0.3 }, { t: 0.26, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }] },
  { want: 'flip', name: 'yaw run 0.1 s into each flip', phases: [{ t: 0.2, pitch: -10.5, thr: 0.5 }, { t: 0.1, pitch: -10.5, yaw: 7.2, thr: 0.4 }, { t: 0.62, yaw: 7.2, thr: 0.3 }, { t: 0.1, pitch: -10.5, yaw: 7.2, thr: 0.4 }, { t: 0.16, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }] },
  { want: 'flip', name: 'yaw run 0.15 s into each flip', phases: [{ t: 0.15, pitch: -10.5, thr: 0.5 }, { t: 0.15, pitch: -10.5, yaw: 7.2, thr: 0.4 }, { t: 0.55, yaw: 7.2, thr: 0.3 }, { t: 0.15, pitch: -10.5, yaw: 7.2, thr: 0.4 }, { t: 0.11, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }] },
];

test('Ham Spin as the owner flies it (half flip in, yaw while inverted, half flip out), on both cores', async () => {
  for (const c of FYF) {
    for (const core of ['js', 'bf']) {
      const r = core === 'js' ? fly(c.phases, FYF_OPTS) : await flyBf(c.phases, FYF_OPTS);
      const tag = core + ' ' + c.name;
      assert.deepEqual(r.hits, [c.want], tag + ': ' + (r.why || '').replace(/\n/g, ' '));
      const v = featView(r.feat);
      assert.ok(r.feat.upMin < -0.9 && r.feat.upEnd > 0.4, tag + ': over and back');
      assert.ok(Math.abs(v.invYaw - v.yawSpan) <= 5 * DEG, tag + ': inverted ' + (v.invYaw / DEG).toFixed(1) + ', whole ' + (v.yawSpan / DEG).toFixed(1));
    }
  }
});

// ---- The phase matcher's tricks, flown on the bf core ----
//
// The owner's definitions as ordered phases (PHASE_SPECS, docs/sim-tricks.md
// "Phase matcher"), one test each: the bf core's flight is the trick, with the
// phases the matcher measured inside their bounds, and the near miss beside
// it is not. The objects stand round each flight's path, clear of it.
const inDeg = (x, lo, hi) => x >= lo * DEG - 1e-9 && x <= hi * DEG + 1e-9;
const phTag = (r, id) => JSON.stringify((r.phases[id].ms ? r.phases[id].ms.ph : []).map((m) => Math.round(m.turn / DEG)));

// The loop gate's verdict that made a call (the last with a result).
const callOf = (r) => r.verdicts.filter((v) => v.result).pop();

test('bf core, Maverick as the owner flies it: under the bar, over it upright, a fast push at the top, the glide down backwards, back under it; a wall beside it or a bar 2 m to the side is none; out through the gap it came in by earns the bonus', async () => {
  const r = await flyBf(BF_MAVERICK.phases, BF_MAVERICK.opts);
  assert.deepEqual(r.hits, ['maverick'], r.why);
  const v = callOf(r);
  // Never upside down; the pull 60 or more, the push 60 or more inside
  // 0.4 s over the bar's top, then 0.3 s or more gliding down backwards.
  assert.ok(v.upMin > -0.5, 'up-Z min ' + v.upMin);
  assert.ok(v.pullDeg >= 60 && v.pushDeg >= 60 && v.pushT != null && v.glideS >= 0.3, JSON.stringify(v));
  assert.ok(v.t2 - v.t1 <= 4, 'inside 4 s');
  assert.equal(r.gapBack, 0, 'no gap, no bonus');
  // The same flight in open air, beside a wall 1 m off (the old rule's object
  // within 2 m), or with the bar 2 m to the side: no loop round an object.
  const open = await flyBf(BF_MAVERICK.phases, { ...BF_MAVERICK.opts, colliders: null });
  assert.ok(!open.hits.includes('maverick'), 'open air: ' + open.hits.join(',') + ' ' + open.why);
  const wall = await flyBf(BF_MAVERICK.phases, { ...BF_MAVERICK.opts, colliders: MAV_WALL });
  assert.ok(!wall.hits.includes('maverick'), 'beside the wall: ' + wall.hits.join(','));
  const side = await flyBf(BF_MAVERICK.phases, { ...BF_MAVERICK.opts, colliders: barSide(0.3, 0.6, 5.4, 5.7) });
  assert.ok(!side.hits.includes('maverick'), 'the bar 2 m to the side: ' + side.hits.join(','));
  // In through the opening under the bar and back out of it: the bonus.
  const g = await flyBf(BF_MAVERICK.phases, { ...BF_MAVERICK.opts, gaps: BF_MAV_GAP });
  assert.deepEqual(g.hits, ['maverick'], 'one Maverick, and no Gap: a gap is not a trick (' + g.why + ')');
  assert.equal(g.gapBack, 1, 'back out through the gap it came in by');
  assert.equal(scoreTrick('maverick', 0, 1, 1, { bonus: MAV_GAP_MUL }), Math.round(TRICK_BY_ID.maverick.points * MAV_GAP_MUL));
  // A slow level-out at the top (about 100 degrees over 0.9 s) is no
  // Maverick.
  const slow = await flyBf([{ t: 0.3, tS: 0.5 }, { t: 0.16, pitch: -7.5, tS: 1.0 }, { t: 0.3, tS: 0.7 }, { t: 0.9, pitch: 2, tS: 0.2 }, { t: 0.2, tS: 0.1 }, { t: 1.4, tS: 0.48 }], BF_MAVERICK.opts);
  assert.ok(!slow.hits.includes('maverick'), 'a slow push: ' + slow.hits.join(','));
});

test('bf core: a Maverick split at a pause is one Maverick (the gate reads the path, not the segments); beside a wall, no post, the glide back is no Cradle', async () => {
  // The pull, then 0.45 s holding the nose up before the push: two
  // segments, one loop round the bar.
  const r = await flyBf(mavInTwo(0.45), MAV_TWO_OPTS);
  assert.deepEqual(r.hits, ['maverick'], r.why);
  assert.ok(r.ends.length >= 2, 'two segments: ' + JSON.stringify(r.ends.map((e) => e.id)));
  assert.equal(r.ends[0].id, null, 'the pull alone scores nothing');
  // Beside a wall, no bar: no Maverick, and the glide back is no Cradle (a
  // wall is no post).
  const wall = await flyBf(mavInTwo(0.45), { ...MAV_TWO_OPTS, colliders: MAV_WALL });
  assert.ok(!wall.hits.includes('maverick') && !wall.hits.includes('cradle'), 'beside the wall: ' + wall.hits.join(','));
  assert.ok(MERGE_GAP_S > 0.79 && MERGE_GAP_S < 0.81);
});

// The Cradle's posts on the public maps, as the page builds their colliders
// (buildMap; the census of 2026-11-20): every tall post standing and the
// House's 28 furniture legs (its coffee table's, chairs', stools' and patio
// table's), no clutter (pots, nightstands, the mower, hanging strands).
test('the Cradle\'s posts on the maps: Rig 15, the House 52 with its 28 furniture legs, the Warehouse 125, the Bando 59', () => {
  const want = { rig: [15, 0], house: [52, 28], depot: [125, 0], bando: [59, 0] };
  for (const [id, [n, legs]] of Object.entries(want)) {
    const g = makeCradleGate([]);
    cradlePosts(g, buildMap(THREE, id).colliders, WS);
    assert.equal(g.postN, n, id + ' posts');
    const short = [];
    for (let i = 0; i < g.postN; i++) { const h = g.post[i * 9 + 7] - g.post[i * 9 + 4]; if (h < CRADLE.postH) short.push(Math.round(h * 100) / 100); }
    assert.equal(short.length, legs, id + ' legs: ' + short.join(' '));
    if (id === 'house') assert.deepEqual([...new Set(short)].sort((a, b) => a - b), [0.36, 0.39, 0.62, 0.69, 0.9]);
  }
});

// A Cradle round a leg of the House's patio table (0.69 m, under its top),
// on the page's colliders, flown at 0.3 m (kinematic, the page's mapping):
// past it 0.5 m out, the nose up 57 sliding 1 m across, back against the nose.
test('the Cradle round a leg of the House\'s patio table, on the page\'s colliders, at leg height', () => {
  const cols = buildMap(THREE, 'house').colliders;
  const g = makeCradleGate([]);
  cradlePosts(g, cols, WS);
  let leg = null;
  for (let i = 0; i < g.postN; i++) {
    const q = i * 9, h = g.post[q + 7] - g.post[q + 4];
    if (Math.abs(h - 0.69) < 0.01 && (!leg || g.post[q] + g.post[q + 1] > leg[0] + leg[1])) leg = [g.post[q], g.post[q + 1], g.post[q + 8]];
  }
  assert.ok(leg, 'a patio table leg');
  const fly = (side) => {
    const d = makeDetector(), hits = [];
    const s = { armed: true, colliders: cols, ws: WS, throttle: 0.5, clearance: 0.3 };
    const p = { x: leg[0] - 3, y: leg[1] + side, z: 0.3 };
    let q = { x: 0, y: 0, z: 0, w: 1 }, first = true;
    for (const ph of [{ t: 0.9, v: [4, 0] }, { t: 0.5, rate: -2, v: [0.8, -side * 4] }, { t: 1.2, v: [-4, 0] }, { t: 1 }]) {
      for (let i = 0, n = Math.round(ph.t / 0.004); i < n; i++) {
        const w = ph.rate || 0, v = ph.v || [0, 0];
        if (w) { const a = w * 0.004 / 2, r = { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }; q = { x: q.w * r.x + q.x * r.w + q.y * r.z - q.z * r.y, y: q.w * r.y - q.x * r.z + q.y * r.w + q.z * r.x, z: q.w * r.z + q.x * r.y - q.y * r.x + q.z * r.w, w: q.w * r.w - q.x * r.x - q.y * r.y - q.z * r.z }; }
        p.x += v[0] * 0.004; p.y += v[1] * 0.004;
        Object.assign(s, { qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: 0, oy: w, oz: 0, wx: -p.y * WS, wy: p.z * WS, wz: -p.x * WS, alt: p.z, vx: v[0], vy: v[1], vz: 0, speed: Math.hypot(v[0], v[1]) });
        if (first) { resetDetector(d, s); d.lockout = 0; first = false; continue; }
        const ev = stepDetector(d, s, 0.004);
        if (ev && TRICK_BY_ID[ev]) hits.push(ev);
      }
    }
    return { hits, v: d.cg.out.filter((x) => x.result) };
  };
  // Outside the table, back under its top on the leg's inner side; and the
  // other way round.
  for (const side of [0.5, -0.5]) {
    const r = fly(side);
    assert.deepEqual(r.hits, ['cradle'], 'side ' + side + ': ' + JSON.stringify(r.v));
    assert.equal(r.v[0].obj, leg[2]);
  }
});

// The owner's Cradle on the bf core (BF_CRADLES): called at the second pass,
// no wait, with the post on the other side; and what is not one.
test('bf core, the Cradle as the owner flies it: past a post on one side, nose up, back past it against the nose on the other; called at the second pass', async () => {
  for (const c of BF_CRADLES) {
    const r = await flyBf(c.phases, c.opts);
    assert.deepEqual(r.hits, ['cradle'], c.name + ': ' + r.hits.join(',') + ' ' + JSON.stringify(r.cradle));
    const v = r.cradle.filter((o) => o.result === 'cradle');
    assert.equal(v.length, 1, c.name);
    const g = v[0];
    // Called on the step of the second pass.
    assert.ok(Math.abs(r.hitAt[0] - g.t2) < 1e-6, c.name + ': called at ' + r.hitAt[0] + ', the pass at ' + g.t2);
    assert.ok(Math.sign(g.lat1) !== Math.sign(g.lat2), c.name + ' the other side');
    assert.ok(g.pMax >= 40 && g.pMax <= 65, c.name + ' nose ' + g.pMax);
    assert.ok(g.offNose >= 125 && -g.vBack >= 4 && g.upZ >= 0.55 && g.dt < 1.2, c.name + ' ' + JSON.stringify(g));
    // The nose kept its heading: the net turn about the vertical (the roll in
    // and out included), and the yaw at the second pass.
    assert.ok(g.yawDeg <= CRADLE.yawTurn - 15 && g.yawRecent <= CRADLE.yawRecent - 15, c.name + ' ' + JSON.stringify(g));
  }
  // The mirror flies the other way round the other side.
  const a = await flyBf(BF_CRADLES[0].phases, BF_CRADLES[0].opts), b = await flyBf(BF_CRADLES[2].phases, BF_CRADLES[2].opts);
  assert.ok(a.cradle[0].lat1 > 0 && b.cradle[0].lat1 < 0);
  // Not a Cradle: the same flight in open air (no post: no verdict at all),
  // beside a wall (no post), with the drift too small (back on the same
  // side), and into the pole (the quad's centre within hitM of it).
  const none = async (phases, cols) => flyBf(phases, CRD_OPTS(cols));
  const open = await none(crdPhases(-1, 3, 0.25, 3), null);
  assert.ok(!open.hits.includes('cradle') && open.cradle.length === 0 && open.posts === 0, 'open air: ' + open.hits.join(','));
  const wall = await none(crdPhases(-1, 3, 0.25, 3), [{ min: { x: -1.0 * WS, y: 0, z: -6 * WS }, max: { x: -0.4 * WS, y: 9 * WS, z: 0 } }]);
  assert.ok(!wall.hits.includes('cradle') && wall.posts === 0, 'a wall: ' + wall.hits.join(','));
  const same = await none(crdPhases(-1, 2, 0.2, 2.5), poleCore(3, 0.8));
  assert.ok(!same.hits.includes('cradle'), 'same side: ' + same.hits.join(','));
  assert.equal(same.cradle[0].why, 'same side');
  const hit = await none(crdPhases(-1, 2, 0.2, 3), poleCore(3, 0.4));
  assert.ok(!hit.hits.includes('cradle'), 'into the pole: ' + hit.hits.join(','));
  assert.equal(hit.cradle[0].why, 'hit the post');
});

// Back past a pole nose first is no Cradle (not going backwards): the nose
// over 60 degrees down, pointing back the way the quad goes, the travel back
// along -F1 on the post's other side. A turnaround: past the pole at 5 m/s
// drifting across, a pull to 74 up, a half turn of yaw at the top with a
// little pitch on (the nose comes round and down to 77 down), on. A
// hammerhead: a pull to 85 up, 150 of yaw at the top pushing (the nose to
// 66 down, its heading 72 off F1, the travel 76 off it: nose side first),
// both ways round. A Split-S: a pop, a half roll, a pull to 70 down. They
// read 148-178 off F1 the way back.
test('bf core, back past a pole nose first is no Cradle: a turnaround by yaw at the top, a hammerhead, a Split-S', async () => {
  const opts = (z0, m = 1) => ({ z0, vx: 5, vy: 2 * m, maxT: 3, page: true, colliders: poleCore(2, 1.1 * m) });
  const turn = await flyBf([{ t: 0.62, tS: 0.42 }, { t: 74 * DEG / 10, pitch: -10, tS: 0.5 }, { t: Math.PI / 10, yaw: 10, pitch: 0.8, tS: 0.6 }, { t: 2, tS: 0.5 }], opts(3));
  const hammer = (m) => flyBf([{ t: 0.62, tS: 0.42 }, { t: 85 * DEG / 10, pitch: -10, tS: 0.5 }, { t: 150 * DEG / 10, yaw: 10 * m, pitch: 3, tS: 0.6 }, { t: 2, tS: 0.5 }], opts(3, m));
  const splits = await flyBf([{ t: 0.5, tS: 0.42 }, { t: 0.2, pitch: -4.5, tS: 0.6 }, { t: 0.2, pitch: 4.5, tS: 0.5 }, { t: 0.26, roll: 12, tS: 0.3 }, { t: 0.22, pitch: -9, tS: 0.4 }, { t: 1.5, tS: 0.5 }], opts(4));
  for (const [name, r] of [['turnaround', turn], ['hammerhead', await hammer(1)], ['hammerhead mirrored', await hammer(-1)], ['Split-S', splits]]) {
    assert.ok(!r.hits.includes('cradle'), name + ': ' + r.hits.join(',') + ' ' + JSON.stringify(r.cradle));
    // The post passed on one side and back on the other, nose up 25 or more
    // between, going back fast enough: judged on the nose.
    const v = r.cradle.find((o) => o.obj === 0 && o.lat2 != null);
    assert.ok(v && Math.sign(v.lat1) !== Math.sign(v.lat2) && -v.vBack >= CRADLE.backSpd && v.elMax >= CRADLE.noseUp, name + ': ' + JSON.stringify(r.cradle));
    assert.equal(v.why, 'not against the nose', name + ': ' + JSON.stringify(v));
  }
});

test('bf core, Matty: a front flip over an object and back under it, backwards; over a block it cannot pass under, or in open air, a Flip', async () => {
  const r = await flyBf(BF_MATTY.phases, BF_MATTY.opts);
  assert.deepEqual(r.hits, ['matty'], r.why);
  // Over a block it cannot pass under (Angle's rule still calls that one a
  // Matty: tools/test_sim_tricks_acro.mjs). In open air: a Flip.
  const solid = await flyBf(BF_MATTY.phases, { ...BF_MATTY.opts, colliders: barAt(2.0, 2.4, 0, 5.9) });
  assert.deepEqual(solid.hits, ['flip'], 'over a solid block: ' + solid.why);
  const open = await flyBf(BF_MATTY.phases, { ...BF_MATTY.opts, colliders: null });
  assert.deepEqual(open.hits, ['flip'], 'open air: ' + open.why);
  // No punch: the flip tops out level with its entry, over a block at its
  // top: a Flip.
  const flat = await flyBf([{ t: 0.3, tS: 0.45 }, { t: 0.5, pitch: 6, tS: 0.05 }, { t: 0.45, pitch: 6, tS: 0.9 }, { t: 0.8, tS: 0.45 }], { ...BF_MATTY.opts, colliders: barAt(1.2, 1.8, -9, 3.0) });
  assert.deepEqual(flat.hits, ['flip'], 'no climb before: ' + flat.why);
});

test('bf core, Half Matty on Angle: the Matty\'s first 135-225 degrees climbing 1 m over the bar, inverted behind it; with nothing to go over it is nothing', async () => {
  const r = await flyBf(BF_HALFMATTY.phases, BF_HALFMATTY.opts);
  assert.deepEqual(r.hits, ['halfmatty'], r.why);
  const [half] = r.phases.halfmatty.ms.ph;
  assert.ok(inDeg(half.turn, 135, 225) && half.climb >= 1 && half.over === 1 && half.up <= -0.5, phTag(r, 'halfmatty'));
  assert.ok(r.feat.upEnd <= -0.5, 'ends inverted');
  const open = await flyBf(BF_HALFMATTY.phases, { ...BF_HALFMATTY.opts, colliders: null });
  assert.deepEqual(open.hits, [], 'open air: ' + open.why);
});

test('bf core, Half Mavvy: forward pitch, a half roll between its halves, forward on to upright, 330-450 net, climbing 3 m over 2 s or more, under an object and against the nose after the roll; in open air it is nothing (no Barani: no object)', async () => {
  const r = await flyBf(BF_HALFMAVVY.phases, BF_HALFMAVVY.opts);
  assert.deepEqual(r.hits, ['halfmavvy'], r.why);
  const [a, roll, b] = r.phases.halfmavvy.ms.ph;
  assert.ok(a.turn >= 60 * DEG && b.turn >= 90 * DEG, 'forward halves ' + phTag(r, 'halfmavvy'));
  assert.ok(inDeg(roll.turn, 135, 225), 'roll ' + phTag(r, 'halfmavvy'));
  const v = featView(r.feat);
  assert.ok(inDeg(r.feat.pitch, 330, 450) && v.loopRise >= 3 && r.feat.dur >= 2 && r.feat.upEnd >= 0.5,
    'net ' + Math.round(r.feat.pitch / DEG) + ', climb ' + v.loopRise.toFixed(2) + ', ' + r.feat.dur.toFixed(2) + ' s, up ' + r.feat.upEnd.toFixed(2));
  // Through the object: under it a quarter of the maneuver or more, and
  // against the nose 0.3 of the time or more after the roll.
  assert.ok(v.under >= 0.25 && b.ag >= 0.3, 'under ' + v.under.toFixed(2) + ', against the nose after the roll ' + b.ag.toFixed(2));
  // The same flight in open air: nothing (the old rule's Barani: a flip with
  // a half twist; a Barani now loops round an object).
  const open = await flyBf(BF_HALFMAVVY.phases, { ...BF_HALFMAVVY.opts, colliders: null });
  assert.deepEqual(open.hits, [], 'open air: ' + open.why);
  assert.equal(featView(open.feat).under, 0);
  // The library's old open-air Barani on the bf core: nothing either.
  const lib = LIBRARY.find((c) => c.name === 'barani-front');
  const q = await flyBf(lib.phases, lib.opts);
  assert.ok(!q.hits.includes('barani'), 'the old open-air Barani: ' + q.hits.join(','));
});

// A half flip in, a yaw upside down, a half flip out, in open air: the yaw
// made upside down (the heading's turn, f.yawV: the yaw's own turn about the
// vertical while inverted; the loop gate's Barani yaw) reads the turn made
// inverted. Round no object it is no Barani.
const FYB = (yawT) => [{ t: 0.3, pitch: -10.5, thr: 0.5 }, { t: yawT, yaw: 7.2, thr: 0.3 }, { t: 0.26, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }];

test('the heading: flip, 128-200 deg of yaw inverted, flip in open air is no Barani on either core (no object), the heading within 3 deg of the turn made inverted; a yaw made upright between two flips turns no heading', async () => {
  for (const [deg, yawT] of [[128, 0.311], [150, 0.364], [180, 0.436], [200, 0.485]]) {
    for (const core of ['js', 'bf']) {
      const r = core === 'js' ? fly(FYB(yawT), FYF_OPTS) : await flyBf(FYB(yawT), FYF_OPTS);
      const tag = core + ' ' + deg;
      assert.ok(!r.hits.includes('barani'), tag + ': ' + r.hits.join(',') + ' ' + (r.why || '').replace(/\n/g, ' '));
      const f = r.feat, v = featView(f);
      // On the bf core (the owner's logs' core) it reads the turn made
      // inverted, and the stick's yaw, within 3 degrees.
      if (core === 'bf') {
        assert.ok(Math.abs(Math.abs(f.yawV) - v.invYaw) <= 3 * DEG, tag + ': heading ' + (f.yawV / DEG).toFixed(0) + ', inverted ' + (v.invYaw / DEG).toFixed(0));
        assert.ok(Math.abs(Math.abs(f.yawV) - deg * DEG) <= 3 * DEG, tag + ': heading ' + (f.yawV / DEG).toFixed(0));
      }
    }
  }
  // 180 of yaw made upright between two flips: the heading's turn reads 0.
  const up = await flyBf([{ t: 0.6, pitch: -10.5, thr: 0.5 }, { t: 0.436, yaw: 7.2, thr: 0.5 }, { t: 0.6, pitch: -10.5, thr: 0.5 }, { t: 0.7, thr: 0.5 }], FYF_OPTS);
  assert.ok(Math.abs(up.feat.yawV) < 5 * DEG, 'upright yaw ' + (up.feat.yawV / DEG).toFixed(0));
});

test('bf core, Barani (the Tricktionary\'s): under the bar, a half loop to upside down over it, 120-225 of yaw upside down with the horizon in view, the Matty back under it flying backwards, upright, inside 4 s; round no object, or with a roll for the twist, none', async () => {
  const r = await flyBf(BF_BARANI.phases, BF_BARANI.opts);
  assert.deepEqual(r.hits, ['barani'], r.why);
  const v = callOf(r);
  assert.ok(v.upMin <= -0.5, 'upside down over it ' + v.upMin);
  assert.ok(Math.abs(v.yawVDeg) >= 120 && Math.abs(v.yawVDeg) <= 225, 'yaw upside down ' + v.yawVDeg);
  // The yaw began upside down, the nose about level: the camera (30 deg
  // tilt) below the horizon, within half the 90 deg FOV.
  assert.ok(v.camElDeg <= v.halfFovDeg, 'camera ' + v.camElDeg + ' of ' + v.halfFovDeg);
  assert.ok(v.backDeg >= 135 && v.fwdDeg >= 90, 'back ' + v.backDeg + ', forward ' + v.fwdDeg);
  assert.ok(v.upZ2 >= 0.5 && v.dot2 <= -0.3, 'back under it upright (' + v.upZ2 + '), against the nose (' + v.dot2 + ')');
  assert.ok(v.t2 - v.t1 <= 4, 'inside 4 s');
  // Round no object, or the bar 2 m to the side: none.
  const open = await flyBf(BF_BARANI.phases, { ...BF_BARANI.opts, colliders: null });
  assert.ok(!open.hits.includes('barani'), 'open air: ' + open.hits.join(','));
  const side = await flyBf(BF_BARANI.phases, { ...BF_BARANI.opts, colliders: barSide(0.3, 0.6, 5.25, 5.5) });
  assert.ok(!side.hits.includes('barani'), 'the bar 2 m to the side: ' + side.hits.join(','));
  // The old rule's open-air Baranis (the owner's 28.6, 34.2 and 38.1 s
  // flights): the yaw twist nothing, the roll twist a Front Flip.
  const y = await flyBf(BF_BARANI_YAW.phases, BF_BARANI_YAW.opts);
  assert.ok(!y.hits.includes('barani'), 'yaw twist: ' + y.hits.join(','));
  const rl = await flyBf(BF_BARANI_ROLL.phases, BF_BARANI_ROLL.opts);
  assert.deepEqual(rl.hits, ['flip'], 'roll twist: ' + rl.why);
  // The Maverick with a half twist by yaw at its top (upright: no yaw made
  // upside down) is no Barani.
  const tw = await flyBf(mavYaw(0.44), { ...BF_MAVERICK.opts, maxT: 3.6 });
  assert.ok(!tw.hits.includes('barani'), 'twisted at the top: ' + tw.hits.join(','));
  assert.ok(TWIST_SPD >= 2.9 && TWIST_SPD <= 3.1);
});

test('bf core, Immelmann: a back half loop climbing 1 m, a half roll, upright, the heading reversed, out higher; flown sinking it is a Snapback', async () => {
  const r = await flyBf(BF_IMMELMANN.phases, BF_IMMELMANN.opts);
  assert.deepEqual(r.hits, ['immelmann'], r.why);
  const [back, roll] = r.phases.immelmann.ms.ph;
  assert.ok(inDeg(back.turn, 135, 225) && back.climb >= 1, 'back ' + phTag(r, 'immelmann'));
  assert.ok(inDeg(roll.turn, 135, 225), 'roll ' + phTag(r, 'immelmann'));
  const v = featView(r.feat);
  assert.ok(r.feat.upEnd >= 0.5 && v.head >= 135 * DEG && v.drop <= 0, 'upright, reversed, higher: up ' + r.feat.upEnd.toFixed(2) + ' head ' + Math.round(v.head / DEG) + ' drop ' + v.drop.toFixed(2));
  // The same turns, no climb, out lower.
  const sink = await flyBf([{ t: 0.1, tS: 0.3 }, { t: 0.5, pitch: -6.3, tS: 0.2 }, { t: 0.26, roll: 12, tS: 0.15 }, { t: 0.7, tS: 0.45 }], { z0: 5, vx: 7, maxT: 2.0 });
  assert.deepEqual(sink.hits, ['snapback'], 'sinking: ' + sink.why);
});

// Flip and Split-S are the matcher's too: one phase in a window (Flip) and
// a half roll then a back pitch (Split-S). Their scores are the terms
// classifyFeat had: the same features score the same. (The Powerloop is the
// loop gate's: no matcher spec.)
test('the phase matcher scores Flip and Split-S as their old terms did; it has no Powerloop or Maverick', () => {
  const rnd = mulberry(77);
  for (let i = 0; i < 4000; i++) {
    const f = makeFeat();
    f.n = 50; f.dur = 0.3 + rnd() * 3;
    f.pitch = (rnd() - 0.5) * 16; f.roll = (rnd() - 0.5) * 12; f.yaw = (rnd() - 0.5) * 8;
    f.pathP = Math.abs(f.pitch) + rnd() * 2; f.pathR = Math.abs(f.roll) + rnd() * 2; f.pathY = Math.abs(f.yaw) + rnd();
    f.flipUp = rnd() * 7; f.flipDn = rnd() * 7; f.loopUp = f.flipUp + rnd() * 2; f.loopDn = f.flipDn + rnd() * 2;
    f.alt0 = 5; f.altMax = 5 + rnd() * 4; f.altMin = 4; f.postMin = 3 + rnd() * 4; f.alt1 = 3 + rnd() * 4;
    f.sweep = (rnd() - 0.5) * 14; f.alignN = 20; f.followN = Math.floor(rnd() * 20); f.invT = rnd() * f.dur;
    f.tRoll90 = rnd() < 0.8 ? rnd() : 99; f.tPitch90 = rnd() < 0.8 ? rnd() : 99;
    const v = featView(f);
    const absP = v.absP, absR = v.absR, absY = v.absY;
    const tR = f.tRoll90 < 90 ? f.tRoll90 : 99, tP = f.tPitch90 < 90 ? f.tPitch90 : 99;
    const rollFirst = (tR < 90 && tP < 90) ? (tP - tR) : (tR < 90 && tP >= 90 ? 0.5 : -0.5);
    const lo = (x, a, fd) => (x >= a ? 1 : x <= a - fd ? 0 : (x - (a - fd)) / fd);
    const hi = (x, a, fd) => (x <= a ? 1 : x >= a + fd ? 0 : (a + fd - x) / fd);
    const oldFlip = lo(v.flipSpan, 5.236, 0) * hi(absR, 1.7, 0.6) * hi(absY, 1.9, 0.6);
    const oldSplits = lo(absR, 1.8, 0.45) * hi(absR, 4.5, 0.45) * lo(absP, 1.2, 0.45) * hi(absP, 4.5, 0.45) * lo(-f.pitch, 0.6, 0.4)
      * lo(v.drop, 0.35, 0.25) * lo(v.inv, 0.06, 0.05) * lo(rollFirst, 0.02, 0.10) * lo(v.follow, 0.18, 0.12) * hi(absY, 2.4, 0.7) * hi(v.pathR, 5.4, 0.6);
    const one = (turn) => ({ ph: [{ turn, t: 0 }], lead: 0, trail: 0, tail: 0 });
    assert.equal(matchSpec(PHASE_SPECS.flip, one(v.flipSpan), f, v), oldFlip, 'flip ' + i);
    const two = { ph: [{ turn: absR, cross: 0, back: 0 }, { turn: -f.pitch, cross: 0, back: 0 }], lead: 0, trail: 0, tail: 0 };
    assert.ok(Math.abs(matchSpec(PHASE_SPECS.splits, two, f, v) - oldSplits) < 1e-12, 'splits ' + i);
  }
  // Outside the phases pitch and roll may turn PH_SLOP at most.
  assert.ok(PH_SLOP > 0.78 && PH_SLOP < 0.79);
  assert.equal(PHASE_SPECS.powerloop, undefined);
  assert.equal(PHASE_SPECS.maverick, undefined);
});

// The page's loop on the bf core at a given frame time: sticks polled and
// stamped every 4 ms of wall time (as pollInput), the core advanced once a
// frame with the detector sampled on the sim clock (onSample). Returns the
// labels and every segment's features.
async function flyBfFrames(frameMs, script, seconds) {
  if (!bfWasm) bfWasm = WebAssembly.compile(readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')));
  const core = await createBfCore({
    SimCore,
    wasm: await bfWasm,
    airframe: JSON.parse(readFileSync(join(root, 'vendor/sim-core/airframes/air65.json'), 'utf8')),
    diff: readFileSync(join(root, 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), 'utf8'),
    world: { floorZ: -60, boxes: [], triggers: [] },
  });
  core.respawn({ x: 0, y: 0, z: -59.98 }, { x: 0, y: 0, z: 0, w: 1 });
  core.setMode('acro');
  let wall = 0;
  const pollEvery = (ms, stick) => {
    for (let k = 0; k < ms / 4; k++) {
      const ts = core.stamp(wall);
      if (ts !== null) core.input(stick, ts);
      core.advance(4, true, null);
      wall += 4;
      core.anchor(wall);
    }
  };
  pollEvery(400, { r: 0, p: 0, y: 0, t: 0 });
  core.setArm(true);
  pollEvery(600, { r: 0, p: 0, y: 0, t: 0 });
  assert.ok(core.getState().armed, 'armed');
  core.teleport({ x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 1, y: 0, z: 0 });
  const d = makeDetector();
  const hits = [];
  const segs = [];
  const st = emptyState();
  const sample = { ws: WS, colliders: null };
  let first = true;
  const onSample = () => {
    const s = core.tickState(st);
    const p = s.position, v = s.velocity, q = s.quaternion, w = s.omega;
    Object.assign(sample, {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: w.x, oy: w.y, oz: w.z,
      wx: -p.y * WS, wy: p.z * WS, wz: -p.x * WS, alt: p.z, vx: v.x, vy: v.y, vz: v.z,
      speed: Math.hypot(v.x, v.y, v.z), clearance: s.clearance, armed: s.armed, throttle: 0.4,
    });
    if (first) { resetDetector(d, sample); d.lockout = 0; first = false; return; }
    const ev = stepDetector(d, sample, 0.004);
    if (ev && TRICK_BY_ID[ev]) {
      hits.push(ev + (ev === 'flip' ? (d.lastDir < 0 ? ':back' : ':front') : ''));
      segs.push(JSON.stringify(d.lastFeat));
    }
  };
  // Polls every 4 ms of wall time; a frame every frameMs.
  const t0 = wall;
  let nextFrame = wall + frameMs;
  let polled = wall;
  while (wall - t0 < seconds * 1000) {
    const stick = script((wall - t0) / 1000);
    const ts = core.stamp(wall);
    if (ts !== null) core.input(stick, ts);
    wall += 4;
    if (wall >= nextFrame) {
      core.advance(wall - polled, true, null, onSample);
      core.anchor(wall);
      polled = wall;
      nextFrame += frameMs;
    }
  }
  return { hits, segs };
}

test('bf core: a flight reads the same at 60 fps and at 12 fps (the detector runs on the sim clock)', async () => {
  // A front flip, a roll and a back flip at full stick, the throttle at about hover.
  const script = (t) => {
    const s = { r: 0, p: 0, y: 0, t: 0.42 };
    if (t >= 0.5 && t < 1.1) s.p = 1;
    if (t >= 2.3 && t < 2.9) s.r = 1;
    if (t >= 4.1 && t < 4.7) s.p = -1;
    if (t >= 1.1 && t < 1.5) s.t = 0.6;
    if (t >= 4.7 && t < 5.1) s.t = 0.6;
    return s;
  };
  const fast = await flyBfFrames(16, script, 6);
  const slow = await flyBfFrames(80, script, 6);
  assert.deepEqual(fast.hits, ['flip:front', 'roll', 'flip:back']);
  assert.deepEqual(slow.hits, fast.hits);
  assert.deepEqual(slow.segs, fast.segs, 'the same features at either frame rate');
});

// ---- The bf core in the Rig ----
//
// sim-core flying in the Rig's own colliders (the page's bfWorld), the
// detector given the same colliders and the Rig's authored gaps, the Air65's
// frame width; armed on the floor, then put at the start pose and speed.
let rigCache = null;
function rigScene() {
  if (rigCache) return rigCache;
  if (!globalThis.document) {
    globalThis.document = {
      createElement: () => {
        const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
        return { width: 0, height: 0, getContext: () => ctx };
      },
    };
  }
  const built = buildMap(THREE, 'rig');
  const boxes = built.colliders.filter((b) => !b.isEmpty()).map((b) => boxToModule(b));
  rigCache = { colliders: built.colliders, gaps: built.gaps, boxes };
  return rigCache;
}
const AIR65_FRAME_W = 0.065 / Math.SQRT2 + 2 * 0.0181;   // wheelbase / sqrt 2 + both ducts, m
async function flyRig(script, o) {
  const rig = rigScene();
  if (!bfWasm) bfWasm = WebAssembly.compile(readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')));
  const core = await createBfCore({
    SimCore,
    wasm: await bfWasm,
    airframe: JSON.parse(readFileSync(join(root, 'vendor/sim-core/airframes/air65.json'), 'utf8')),
    diff: readFileSync(join(root, 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), 'utf8'),
    world: { floorZ: 0, boxes: rig.boxes, triggers: [] },
  });
  core.respawn({ x: -6, y: 6, z: 0.02 }, { x: 0, y: 0, z: 0, w: 1 });
  core.setMode(o.mode);
  let wall = 0;
  let stick = { r: 0, p: 0, y: 0, t: 0 };
  const events = [];
  const poll = (onSample) => {
    const ts = core.stamp(wall);
    if (ts !== null) core.input(stick, ts);
    core.advance(4, true, (e) => events.push(e), onSample);
    wall += 4;
    core.anchor(wall);
  };
  for (let i = 0; i < 100; i++) poll();
  core.setArm(true);
  for (let i = 0; i < 150 && !core.getState().armed; i++) poll();
  assert.ok(core.getState().armed, 'armed');
  core.teleport(o.pos, o.q || { x: 0, y: 0, z: 0, w: 1 }, o.vel || { x: 0, y: 0, z: 0 });
  const fromUs = core.simTimeUs;
  const d = makeDetector();
  const st = emptyState();
  const live = emptyState();
  const sample = { ws: WS, colliders: rig.colliders, gaps: rig.gaps, frameW: AIR65_FRAME_W };
  const hits = [];
  const whys = [];
  const passes = [];
  let first = true;
  let gapSeq = 0;
  const onSample = () => {
    const s = core.tickState(st);
    const p = s.position, v = s.velocity, q = s.quaternion, w = s.omega;
    Object.assign(sample, {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: w.x, oy: w.y, oz: w.z,
      wx: -p.y * WS, wy: p.z * WS, wz: -p.x * WS, alt: p.z,   // toScene, as the page
      vx: v.x, vy: v.y, vz: v.z, speed: Math.hypot(v.x, v.y, v.z),
      clearance: s.clearance, armed: s.armed, throttle: stick.t,
    });
    if (first) { resetDetector(d, sample); d.lockout = 0; first = false; return; }
    const ev = stepDetector(d, sample, 0.004);
    if (ev && TRICK_BY_ID[ev]) { hits.push(ev); whys.push(d.lastWhy.replace(/\n/g, ' ')); }
    if (d.gapSeq !== gapSeq) { passes.push(d.gapNote); gapSeq = d.gapSeq; }
  };
  let t = 0;
  while (t < o.maxT) {
    stick = script(t, core.tickState(live));
    poll(onSample);
    t += 0.004;
  }
  const hitsAfter = events.filter((e) => e.kind === 'contact' && e.tUs > fromUs);
  return { hits, whys, passes, contacts: hitsAfter.length, pole: d.lastPole, feat: d.lastFeat };
}

const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));
const headingOfQ = (q) => Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
// A pilot in angle mode holding a circle of r0 m round c (module frame) at
// vt m/s, yawing at yawRate rad/s about the body, altitude z0: the tilt it
// wants, turned into sticks in its own heading (Betaflight's angle limit,
// 60 degrees, at full stick; yaw right is nose right), that heading led by
// lead s of the spin (angle mode's lag; without it the circle spirals out).
function orbitPilot(c, r0, vt, yawRate, z0, dirSign, hover, lead = 0) {
  const TILT = 60 * DEG, G = 9.81;
  const yS = bfStick(-yawRate, 'yaw');
  return (t, s) => {
    const p = s.position, v = s.velocity;
    const dx = p.x - c.x, dy = p.y - c.y, dist = Math.hypot(dx, dy) || 1e-6;
    const rx = dx / dist, ry = dy / dist;
    const tx = -ry * dirSign, ty = rx * dirSign;
    const e = dist - r0;
    const vdx = vt * tx - 2 * e * rx, vdy = vt * ty - 2 * e * ry;
    const ax = 2.5 * (vdx - v.x) - (vt * vt / r0) * rx;
    const ay = 2.5 * (vdy - v.y) - (vt * vt / r0) * ry;
    const psi = headingOfQ(s.quaternion) + s.omega.z * lead;
    const af = ax * Math.cos(psi) + ay * Math.sin(psi);
    const al = -ax * Math.sin(psi) + ay * Math.cos(psi);
    const tilt = Math.min(TILT, Math.hypot(Math.atan2(af, G), Math.atan2(al, G)));
    return {
      r: clampTo(Math.atan2(-al, G) / TILT, -1, 1),
      p: clampTo(Math.atan2(af, G) / TILT, -1, 1),
      y: t > 0.3 ? yS : 0,
      t: clampTo(hover / Math.cos(tilt) + 0.12 * (z0 - p.z) - 0.08 * v.z, 0, 1),
    };
  };
}

// A Trippy flown tail-in is the js core's (LIBRARY trip-tilted-back): this
// angle-mode pilot holding the tail on the pole drifts out to about 1 m and
// 115 deg/s, short of the Trippy's 150.
test('bf core in the Rig: a full orbit of the spin pole, upright and spinning on its own, is an Orbit with the pole bonus, not a Trippy; three-quarters is neither; the old open-air Barani is a Flip', async () => {
  // The spin pole: scene metres (3.0, -1.5), RIG_PLAY.pole; module (1.5, -3.0).
  const pole = { x: -RIG_PLAY.pole.z, y: -RIG_PLAY.pole.x };
  const r0 = 0.6, vt = 2.0;
  const rigOrbit = (pilot, spinEnd) => flyRig((t, s) => (t < spinEnd ? pilot(t, s) : { r: 0, p: 0, y: 0, t: 0.38 }), {
    mode: 'angle', pos: { x: pole.x - r0, y: pole.y, z: 2.0 }, vel: { x: 0, y: vt, z: 0 }, maxT: spinEnd + 0.6,
  });
  const orbitFor = (spinEnd) => rigOrbit(orbitPilot(pole, r0, vt, 7.5, 2.0, -1, 0.38, 0.08), spinEnd);
  // Spinning from 0.3 s to 4.0 s: the path goes all the way round (about
  // 425 deg), upright, the nose all round the compass: an Orbit.
  const orb = await orbitFor(4.0);
  assert.equal(orb.contacts, 0, 'clear of the pole');
  assert.deepEqual(orb.hits, ['orbit'], 'why ' + orb.whys.join(' | '));
  assert.equal(orb.pole, 1, 'the pole at the centre');
  const f = orb.feat, v = featView(f);
  assert.ok(v.yawSpan >= 4 * Math.PI && v.yawRate >= 300 * DEG);
  assert.ok(f.orbitR >= 0.3 && f.orbitR <= 2.5 && f.orbitSpd >= 1);
  assert.ok(f.orbitSweep >= 2 * Math.PI, 'a full orbit ' + f.orbitSweep);
  assert.ok(f.orbitTail < TRIPPY_TAIL, 'upright, spinning on its own: tail ' + f.orbitTail);
  // The spin stopped at 2.7 s: over 720 deg of yaw, but the path only
  // three-quarters of the way round (about 280 deg).
  const part = await orbitFor(2.7);
  assert.equal(part.contacts, 0);
  assert.equal(part.hits.some((h) => h === 'trippy' || h === 'opentrippy'), false, 'why ' + part.whys.join(' | '));
  assert.equal(part.hits.includes('orbit'), false, 'why ' + part.whys.join(' | '));
  assert.ok(featView(part.feat).yawSpan >= 4 * Math.PI, 'the yaw is there');
  assert.ok(part.feat.orbitSweep > Math.PI && part.feat.orbitSweep < 2 * Math.PI, 'short of a full orbit ' + part.feat.orbitSweep);
  // The old rule's Barani in acro: pitch till the nose is down, a half twist
  // there, pitch on till upright, then hold 3.5 m. From 4 m up at scene (0,
  // 3), the room's open middle ahead (the flip carries it forward, toward
  // scene -z). Round no object it is no Barani: a Front Flip.
  let phase = 0, rollInt = 0, pitchInt = 0, lastT = 0;
  const bar = await flyRig((t, s) => {
    const q = s.quaternion, w = s.omega, dt = t - lastT;
    lastT = t;
    const noseZ = 2 * (q.x * q.z - q.w * q.y), upZ = 1 - 2 * (q.x * q.x + q.y * q.y);
    if (t < 0.3) return { r: 0, p: 0, y: 0, t: 0.45 };
    pitchInt += w.y * dt;
    if (phase === 0) { if (noseZ < -0.97) phase = 1; return { r: 0, p: 1, y: 0, t: 0.55 }; }
    if (phase === 1) { rollInt += w.x * dt; if (rollInt > 2.9) phase = 2; return { r: 1, p: 0, y: 0, t: 0.55 }; }
    if (phase === 2) { if (pitchInt > 5.6 && upZ > 0.9) phase = 3; return { r: 0, p: phase === 2 ? 1 : 0, y: 0, t: 0.55 }; }
    return { r: 0, p: 0, y: 0, t: clampTo(0.4 + 0.1 * (3.5 - s.position.z) - 0.08 * s.velocity.z, 0, 1) };
  }, { mode: 'acro', pos: { x: -3.0, y: 0, z: 4.0 }, maxT: 2.8 });
  assert.equal(bar.contacts, 0);
  assert.deepEqual(bar.hits, ['flip'], 'why ' + bar.whys.join(' | '));
  assert.ok(bar.feat.upEnd > 0.9, 'ends upright');
});

test('bf core in the Rig: the detector tracks a pass through each crate slot (no trick: a gap scores nothing); the loft overhang and an open edge are no passes', async () => {
  // Level in angle mode, holding the height, sticks centred: the start speed carries it.
  const hold = (z0) => (t, s) => ({ r: 0, p: 0, y: 0, t: clampTo(0.37 + 0.12 * (z0 - s.position.z) - 0.08 * s.velocity.z, 0, 1) });
  const facePlusZ = { x: 0, y: 0, z: 1, w: 0 };                      // nose along scene +z
  const facePlusX = { x: 0, y: 0, z: -Math.SQRT1_2, w: Math.SQRT1_2 }; // nose along scene +x
  // Along x = 9 m through the three crate walls (slots 25, 21, 18 cm).
  const crates = await flyRig(hold(1.0), { mode: 'angle', pos: { x: 2.0, y: -9.0, z: 1.0 }, vel: { x: -3.2, y: 0, z: 0 }, q: facePlusZ, maxT: 2.0 });
  assert.equal(crates.contacts, 0, 'through clean');
  assert.deepEqual(crates.hits, [], crates.whys.join(' | '));
  assert.deepEqual(crates.passes, ['through crate slot 1 (25 cm)', 'through crate slot 2 (21 cm)', 'through crate slot 3 (18 cm)']);
  // Under the loft's slab (2.7 m) at 1.5 m and out past its edge at x -7:
  // the old rule (anything overhead within 4 m) scored this as a Gap.
  const loft = await flyRig(hold(1.5), { mode: 'angle', pos: { x: 1.0, y: 9.6, z: 1.5 }, vel: { x: 0, y: -4.5, z: 0 }, q: facePlusX, maxT: 2.0 });
  assert.equal(loft.contacts, 0);
  assert.deepEqual(loft.hits, [], loft.whys.join(' | '));
  assert.equal(loft.passes.some((p) => p.startsWith('through')), false, loft.passes.join(' | '));
  // Past the crate walls' open end, 0.2 m off their -x face: one side only.
  const edge = await flyRig(hold(1.0), { mode: 'angle', pos: { x: 2.0, y: -7.5, z: 1.0 }, vel: { x: -3.2, y: 0, z: 0 }, q: facePlusZ, maxT: 2.0 });
  assert.equal(edge.contacts, 0);
  assert.deepEqual(edge.hits, [], edge.whys.join(' | '));
  assert.equal(edge.passes.some((p) => p.startsWith('through')), false, edge.passes.join(' | '));
});

test('the Rig, House, Warehouse (depot and the archived one), Bando and Playground gap volumes are openings: clear of every collider, walled on a side', () => {
  if (!globalThis.document) rigScene();
  for (const id of ['rig', 'house', 'warehouse', 'depot', 'bando', 'playground']) {
    const built = buildMap(THREE, id);
    assert.deepEqual(built.gaps, mapGaps(id));
    assert.ok(built.gaps.length > 0, id + ' has gaps');
    for (const g of built.gaps) {
      assert.ok(['x', 'y', 'z'].includes(g.axis), g.name);
      assert.ok(g.name, id + ': a gap volume has a name');
      // The debug log tells a generic pass by ' an opening ' in its note.
      assert.doesNotMatch(g.name, / an opening /, id + ': ' + g.name);
      let walled = 0;
      for (const c of built.colliders) {
        const ox = Math.min(g.max.x, c.max.x) - Math.max(g.min.x, c.min.x);
        const oy = Math.min(g.max.y, c.max.y) - Math.max(g.min.y, c.min.y);
        const oz = Math.min(g.max.z, c.max.z) - Math.max(g.min.z, c.min.z);
        assert.ok(!(ox > 1e-3 && oy > 1e-3 && oz > 1e-3), id + ': ' + g.name + ' overlaps a collider');
        // A collider touching one of the volume's sides (across its axis).
        if (ox >= -0.02 && oy >= -0.02 && oz >= -0.02 && Math.min(ox, oy, oz) <= 0.02) walled++;
      }
      assert.ok(walled > 0, id + ': ' + g.name + ' has a wall');
    }
  }
  assert.ok(mapGaps('rig').some((g) => g.name === 'loft hole') && mapGaps('rig').some((g) => g.name === 'tunnel'));
  assert.ok(mapGaps('house').some((g) => g.name === 'bookshelf gap'));
  assert.ok(mapGaps('warehouse').filter((g) => g.name.startsWith('rack ')).length === 48);
  assert.equal(mapGaps('warehouse').length, 50, "#308's 50, on the archived Warehouse");
  for (const n of ['rack gap', 'crossing gap, run C', 'crossing gap, run B', 'truss gap, x -12.5', 'the hatch', 'through the container', 'through the scissors',
    'cargo net hole', 'between the cable trays, z -4.4', 'under the truss over the cable trays, x -5', 'tyre bore, middle row, west']) {
    assert.ok(mapGaps('depot').some((g) => g.name === n), 'the Warehouse: ' + n);
  }
  for (const id of ['rig', 'house', 'warehouse', 'depot', 'bando', 'playground']) {
    const names = mapGaps(id).map((g) => g.name);
    assert.equal(new Set(names).size, names.length, id + ': each gap named once');
  }
  assert.ok(mapGaps('bando').some((g) => g.name === 'shaft door, ground') && mapGaps('bando').some((g) => g.name === 'floor hole, second floor, east')
    && mapGaps('bando').some((g) => g.name === 'parapet gap') && mapGaps('bando').some((g) => g.name === 'under the leaning slab'));
  assert.deepEqual(mapGaps('city'), []);
});

// A gap is not a trick, but the step a pass resolves still holds Proximity
// off, as when the Gap scored there: a roll flown through a gap volume
// (the pass waits for the roll's end), out of the roll beside a wall at
// 9 m/s. The roll scores on step S; the pass resolves on S + 1 (gap
// cooldown set, Proximity held: proxT stays 0); Proximity starts counting
// on S + 2 and fires later, once. Without the hold it would start a step
// early.
test('a gap pass scores nothing and still holds Proximity off for the step it resolves', () => {
  const HOLD_GAP = [{ name: 'hold gap', axis: 'x', min: { x: 8, y: 0, z: -1 }, max: { x: 9, y: 7, z: 1 } }];
  const HOLD_WALL = [{ min: { x: 20, y: 0, z: 1.0 }, max: { x: 60, y: 7, z: 3 } }];
  const d = makeDetector();
  const v = 9, dt = 0.004;
  let q = { x: 0, y: 0, z: 0, w: 1 };
  const steps = [];
  const sample = (t, wr) => {
    const x = v * t * WS;
    return {
      qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: wr, oy: 0, oz: 0,
      wx: x, wy: 3.5, wz: 0, alt: 1, vx: v, vy: 0, vz: 0, speed: v,
      clearance: 0.29, armed: true, throttle: 0.5, sr: wr / 12, sp: 0, sy: 0,
      colliders: HOLD_WALL, gaps: HOLD_GAP, frameW: 0.09, ws: WS,
    };
  };
  resetDetector(d, sample(0, 0));
  d.lockout = 0;
  for (let i = 1; i * dt <= 2.2; i++) {
    const t = i * dt;
    const wr = t >= 0.1 && t < 0.62 ? 12 : 0;
    if (wr) {
      const h = wr * dt / 2;
      const r = { x: q.w * Math.sin(h) + q.x * Math.cos(h), y: q.y * Math.cos(h) + q.z * Math.sin(h), z: q.z * Math.cos(h) - q.y * Math.sin(h), w: q.w * Math.cos(h) - q.x * Math.sin(h) };
      const n = Math.hypot(r.x, r.y, r.z, r.w);
      q = { x: r.x / n, y: r.y / n, z: r.z / n, w: r.w / n };
    }
    const ev = stepDetector(d, sample(t, wr), dt);
    steps.push({ ev, proxT: d.proxT, gapCd: d.gapCd, pend: d.gapPend, note: d.gapNote, seq: d.gapSeq });
  }
  const evs = steps.map((s) => s.ev).filter(Boolean);
  assert.deepEqual(evs, ['roll', 'prox'], 'a roll, then Proximity by the wall; no Gap');
  const S = steps.findIndex((s) => s.ev === 'roll');
  assert.equal(steps[S].seq, 1);
  assert.equal(steps[S].note, 'through hold gap', 'the pass was tracked');
  assert.equal(steps[S].pend, 'hold gap', 'the pass waits for the roll to end');
  assert.equal(steps[S].proxT, 0);
  assert.equal(steps[S + 1].pend, '', 'the pass resolves the step after the roll');
  assert.ok(Math.abs(steps[S + 1].gapCd - (1 - dt)) < 1e-9, 'the gap cooldown starts: ' + steps[S + 1].gapCd);
  assert.equal(steps[S + 1].proxT, 0, 'Proximity held for the step the pass resolves');
  assert.ok(Math.abs(steps[S + 2].proxT - dt) < 1e-9, 'Proximity counts from the next step: ' + steps[S + 2].proxT);
});

test('Ryan bug: a power loop is only Power Loop, never also Matty (or the Flip its segment alone reads)', () => {
  const r = fly(
    [{ t: 0.25, pitch: 0, thr: 0.8 }, { t: 1.05, pitch: -6.4, thr: 0.88 }, { t: 0.55, pitch: 0, thr: 0.5 }],
    { z0: 6, vx: 7, maxT: 3.2, colliders: PL_FAST_BAR },
  );
  assert.deepEqual(labels(r), ['powerloop']);
  assert.equal(r.hits.includes('matty'), false);
  assert.equal(r.hits.includes('flip'), false);
  // The segment alone is a Flip (300 deg inside 1.2 s); the loop gate's call
  // replaced it, held while the loop was flown.
  const cls = classifyFeat(r.feat);
  assert.equal(cls.id, 'flip');
  // The bar 2 m to the side: no loop round it, the Flip it meets.
  const side = fly(
    [{ t: 0.25, pitch: 0, thr: 0.8 }, { t: 1.05, pitch: -6.4, thr: 0.88 }, { t: 0.55, pitch: 0, thr: 0.5 }],
    { z0: 6, vx: 7, maxT: 3.2, colliders: barSide(1.1, 1.3, 7.9, 8.2) },
  );
  assert.deepEqual(labels(side), ['flip']);
});

// Scripted vertical loops in the plane of the entry heading (+x): level for
// lead s, n nose-up loops of radius r m at v m/s climbing `climb` m over them
// (a spiral), then level for tail s (2 s: the Powerloop's call waits
// LOOP.chainS after the last loop). The nose follows the velocity. Each
// sample goes to tick(sample, dt), every 4 ms as the page samples. The loop
// bar (LOOP_BAR: x +-0.15 m, 1.5-1.8 m over the entry) stands inside the
// loops unless o.colliders says otherwise.
const LOOP_BAR = barAt(-0.15, 0.15, 6.5, 6.8);
function feedLoops(o, tick) {
  const v = o.v, r = o.r, n = o.n, climb = o.climb || 0, z0 = o.z0 == null ? 5 : o.z0;
  const w = v / r, T = n * TAU / w;
  const lead = 0.3, tail = o.tail == null ? 2.0 : o.tail, dt = 0.004;
  const colliders = o.colliders === undefined ? LOOP_BAR : o.colliders;
  for (let i = 0, t = 0; t < lead + T + tail; i++, t = i * dt) {
    let x, z, vx, vz, th, om;
    if (t < lead) { x = v * (t - lead); z = z0; vx = v; vz = 0; th = 0; om = 0; }
    else if (t < lead + T) {
      const u = t - lead;
      th = w * u; om = -w;
      x = r * Math.sin(th); z = z0 + r - r * Math.cos(th) + climb * u / T;
      vx = v * Math.cos(th); vz = v * Math.sin(th) + climb / T;
    } else { x = v * (t - lead - T); z = z0 + climb; vx = v; vz = 0; th = n * TAU; om = 0; }
    const h = -th / 2;
    tick({
      qx: 0, qy: Math.sin(h), qz: 0, qw: Math.cos(h), ox: 0, oy: om, oz: 0,
      wx: x * WS, wy: z * WS, wz: 0, alt: z, speed: Math.hypot(vx, vz), vx, vy: 0, vz,
      clearance: 2, throttle: 0.6, armed: true, ws: WS, colliders,
    }, dt);
  }
}

function loopRun(o) {
  const d = makeDetector();
  if (o.acro != null) d.acro = o.acro;
  resetDetector(d, null);
  d.lockout = 0;
  const hits = [];
  feedLoops(o, (s, dt) => {
    const ev = stepDetector(d, s, dt);
    if (ev && TRICK_BY_ID[ev]) hits.push(ev);
  });
  return { hits, loops: d.lastLoops, feat: d.lastFeat, view: featView(d.lastFeat), why: d.lastWhy };
}

test('Powerloop: a loop round the bar (a slow loop is not a Flip\'s 1.2 s); ending above the bar, or with the bar 2 m to the side, it is none', () => {
  // 5 m/s round 1.8 m: 159 deg/s, 191 deg in Flip's window; back under the
  // bar 1 m above the entry.
  const slow = loopRun({ v: 5, r: 1.8, n: 1, climb: 1.0 });
  assert.deepEqual(slow.hits, ['powerloop'], slow.why);
  assert.ok(slow.view.flipSpan < 5.236, 'flip window ' + slow.view.flipSpan);
  assert.ok(slow.view.loopSpan >= 5.236, 'loop window ' + slow.view.loopSpan);
  assert.equal(slow.loops, 1);
  // 2 m above the entry the way back runs over the bar, not under it: none.
  const high = loopRun({ v: 5, r: 1.8, n: 1, climb: 2.0 });
  assert.equal(high.hits.includes('powerloop'), false, high.why);
  // The bar 2 m to the side, or none: no Powerloop. Too slow for a Flip on
  // Angle; on Acro a slow Flip (SLOW_FLIP: one way, 300 degrees in 1.9 s).
  for (const [acro, want] of [[0, []], [1, ['flip']]]) {
    const side = loopRun({ v: 5, r: 1.8, n: 1, climb: 1.0, acro, colliders: barSide(-0.15, 0.15, 6.5, 6.8) });
    assert.deepEqual(side.hits, want, side.why);
    const open = loopRun({ v: 5, r: 1.8, n: 1, climb: 1.0, acro, colliders: null });
    assert.deepEqual(open.hits, want, open.why);
  }
});

test('Double Powerloop: two loops on round the same bar are one Powerloop of 2 loops, named so, each loop scoring as one more Powerloop', () => {
  const two = loopRun({ v: 5, r: 1.8, n: 2, climb: 0.5 });
  assert.deepEqual(two.hits, ['powerloop'], two.why);
  assert.equal(two.loops, 2);
  assert.ok(two.feat.dur > MANEUVER_MAX_S, 'one segment of ' + two.feat.dur + ' s');
  assert.equal(trickName('powerloop', -1, two.loops), 'Double Powerloop');
  assert.match(two.why, /2 loops round the same object/);
  const three = loopRun({ v: 7, r: 1.8, n: 3 });
  assert.deepEqual(three.hits, ['powerloop'], three.why);
  assert.equal(three.loops, 3);
  assert.equal(trickName('powerloop', -1, three.loops), 'Triple Powerloop');
  // Scored: the Powerloop's points once a loop, each loop one more
  // Powerloop for the repeat rule (varietyMul: 100 %, then 75 %).
  for (const [n, loops, mul] of [[1, 1, 1], [2, 2, 1.75]]) {
    const clock = { t: 5 };
    const tricks = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock.t });
    tricks.setActive(true, 'city');
    feedLoops({ v: 5, r: 1.8, n, climb: 0.5 }, (s, dt) => { clock.t += dt; tricks.step(s, dt); });
    assert.equal(tricks.lastId(), 'powerloop');
    assert.equal(tricks.lastLoops(), loops);
    assert.equal(tricks.comboPoints(), scoreTrick('powerloop', 0, 1, 1, { streak: 1, bonus: mul }), n + ' loop(s)');
  }
});

test('bf core, on Acro: a Roll begun after a Cradle is called whenever it was on the longer wait (the Cradle\'s closing push is not the Roll\'s start), and sooner after it', async () => {
  // The Cradle's flight up to `T` s, then a full roll.
  const thenRoll = (phases, T) => {
    const out = [];
    let left = T;
    for (const p of phases) { if (left <= 1e-9) break; out.push({ ...p, t: Math.min(p.t, left) }); left -= p.t; }
    return [...out, { t: 0.52, roll: 12, tS: 0.5 }, { t: 0.8, tS: 0.5 }];
  };
  let sooner = 0;
  for (const c of BF_CRADLES.slice(0, 3)) {
    const base = await flyBf(c.phases, c.opts);
    const at = base.hitAt[0];
    for (const gap of [0.25, 0.35, 0.45, 0.55]) {
      const run = (acro) => flyBf(thenRoll(c.phases, at + gap), { ...c.opts, maxT: at + gap + 1.3, acro });
      const [was, now] = [(await run(0)).hits.join(), (await run(1)).hits.join()];
      if (was === 'cradle,roll') assert.equal(now, 'cradle,roll', c.name + ' ' + gap + ' s after');
      else if (now === 'cradle,roll') sooner++;
    }
  }
  assert.ok(sooner >= 1, 'a Roll sooner after a Cradle: ' + sooner);
});

test('a Powerloop flown and waiting for its next loop is paid before a crash, a respawn or a disarm clears it (Acro); on Angle\'s rules it is not', () => {
  const pts = scoreTrick('powerloop', 0, 1, 1, { streak: 1 });
  const cut = (how, key) => {
    const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
    tr.setActive(true, 'city');
    assert.equal(tr.beginRun(key, { core: 'bf' }), true);
    let wait = 0, done = false;
    feedLoops({ v: 5, r: 1.8, n: 1, climb: 0.5 }, (s, dt) => {
      if (done) return;
      tr.step(s, dt);
      if (pendingCalls(tr.detector())) wait += dt;
      if (wait < 0.3) return;
      done = true;
      if (how === 'crash') tr.noteCrash();
      else if (how === 'respawn') tr.noteReset();
      else if (how === 'disarm') tr.step({ ...s, armed: false }, dt);
    });
    assert.ok(done, 'it waited');
    return tr.runState() === 'done' ? tr.runResult().score : tr.endRun('end').score;
  };
  for (const how of ['crash', 'respawn', 'disarm', 'end']) assert.equal(cut(how, 'f.city.0a0b0c0d.65.acro.p9.a3'), pts, how);
  assert.equal(cut('crash', 'f.city.0a0b0c0d.65.angle.p9.s1'), 0);
});

test('a Roll flown after a Powerloop, while that waits for its next loop, is paid too on Acro: in flight, at a crash, and named in the trick log', () => {
  const flown = (mode, how) => {
    const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
    tr.setActive(true, 'city');
    tr.setDebugOn(true);
    const log = createTrickLog({ document: null, tricks: tr, save: () => {} });
    assert.equal(tr.beginRun('f.city.0a0b0c0d.65.' + mode + '.p9' + (mode === 'acro' ? '.a3' : '.s1'), { core: 'bf' }), true);
    const calls = [];
    let last = null;
    const step = (s, dt) => { const ev = tr.step(s, dt); if (ev) calls.push(ev); last = s; };
    // A slow loop (2.8 s: its own turning gets no name), 0.4 s level, a roll.
    feedLoops({ v: 4, r: 1.8, n: 1, climb: 0.5, tail: 0.4 }, step);
    const x0 = last.wx, roll = (sec, w) => {
      for (let i = 0, a = 0; i < sec / 0.004; i++) {
        a += w * 0.004; dist += 4 * 0.004;
        step({ ...last, qx: Math.sin(a / 2), qy: 0, qz: 0, qw: Math.cos(a / 2), ox: w, oy: 0, oz: 0, wx: x0 + dist * WS }, 0.004);
      }
    };
    let dist = 0;
    roll(0.6, TAU / 0.6);
    roll(0.2, 0);
    if (how === 'crash') tr.noteCrash();
    else roll(2.5, 0);
    tr.endRun('end');
    return { calls: calls.filter((id) => TRICK_BY_ID[id]), score: tr.runResult().score, log: JSON.parse(log.text()).calls };
  };
  const both = scoreTrick('powerloop', 0, 1, 1, { streak: 1 }) + scoreTrick('roll', 0, 1, 1, { streak: 1 });
  const air = flown('acro', '');
  assert.deepEqual(air.calls, ['roll', 'powerloop']);
  assert.ok(air.score >= both, 'both paid: ' + air.score);
  const crash = flown('acro', 'crash');
  assert.equal(crash.score, air.score, 'a crash pays the same two');
  assert.deepEqual(crash.log.filter((c) => c.ev).map((c) => c.ev), ['roll', 'powerloop']);
  assert.deepEqual(flown('angle', '').calls, ['powerloop'], 'Angle, as it was');
});

// A path of parts on the city's Acro board (angle: Angle's), 4 ms steps, round
// a bar 1.5 m over the entry: { s, deg: [roll, pitch, yaw] over it, loop } or
// level at v m/s. The calls, in order.
function partsRun(parts, mode = 'acro', crash = false) {
  const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
  tr.setActive(true, 'city');
  assert.equal(tr.beginRun('f.city.0a0b0c0d.65.' + mode + '.p9' + (mode === 'acro' ? '.a3' : '.s1'), { core: 'bf' }), true);
  const colliders = barAt(-0.15, 0.45, 6.5, 6.8), dt = 0.004, calls = [], at = [];
  let q = { x: 0, y: 0, z: 0, w: 1 }, px = -1.5, pz = 5;
  for (const g of [{ s: 0.5, v: 3 }, ...parts, { s: crash ? 0.25 : 3, v: 2 }]) {
    const n = Math.round(g.s / dt), x0 = px, z0 = pz, w = (g.deg || [0, 0, 0]).map((a) => a * Math.PI / 180 / g.s);
    const a = Math.hypot(...w) * dt / 2, k = a ? Math.sin(a) / (2 * a) * dt : 0, e = { x: w[0] * k, y: w[1] * k, z: w[2] * k, w: Math.cos(a) };
    for (let i = 1; i <= n; i++) {
      q = {
        x: q.w * e.x + q.x * e.w + q.y * e.z - q.z * e.y, y: q.w * e.y - q.x * e.z + q.y * e.w + q.z * e.x,
        z: q.w * e.z + q.x * e.y - q.y * e.x + q.z * e.w, w: q.w * e.w - q.x * e.x - q.y * e.y - q.z * e.z,
      };
      const u0 = TAU * (g.from || 0), u = u0 + TAU * (g.part || 1) * i / n, x = g.loop ? x0 + 1.8 * (Math.sin(u) - Math.sin(u0)) : x0 + g.v * i * dt, z = g.loop ? z0 + 1.8 * (Math.cos(u0) - Math.cos(u)) : z0;
      const vx = (x - px) / dt, vz = (z - pz) / dt;
      px = x; pz = z;
      const ev = tr.step({
        qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: w[0], oy: w[1], oz: w[2], wx: x * WS, wy: z * WS, wz: 0, alt: z,
        speed: Math.hypot(vx, vz), vx, vy: 0, vz, clearance: 2, throttle: 0.6, armed: true, ws: WS, colliders,
      }, dt);
      if (TRICK_BY_ID[ev]) { calls.push(ev); at.push(tr.detector().clock); }
    }
  }
  if (crash) tr.noteCrash();
  tr.endRun('end');
  return { calls, at, score: tr.runResult().score };
}
const loopPart = (s, deg = 360) => ({ s, deg: [0, -deg, 0], loop: 1 }), level = (s, deg, v = 1) => ({ s, deg, v });

test('a Powerloop\'s turning is paid once: a slow way out of it is no Flip', () => {
  for (const deg of [288, 295, 300]) for (const s of [0.8, 1.2, 1.8]) {
    for (const out of [level(1.9, [0, deg - 360, 110], 2), level(1.9, [0, -120, 0], 2)]) {
      assert.deepEqual(partsRun([loopPart(s, deg), level(0.2), out]).calls, ['powerloop'], deg + ' degrees in ' + s + ' s');
    }
  }
});

test('a Flip flown after a Powerloop that waits is paid after it, in flight or at a crash; with the next loop half flown it may be that one\'s, and is not', () => {
  const flip = level(0.6, [0, 360, 0], 0.2), one = [loopPart(2.8), level(0.3, null, 0.2), flip];
  const air = partsRun(one);
  assert.deepEqual(air.calls, ['powerloop', 'flip']);
  assert.deepEqual(partsRun(one, 'angle').calls, ['powerloop'], 'Angle, as it was');
  const half = level(0.33, null, 0.2), quickFlip = level(0.32, [0, 360, 0], 0.2);
  assert.deepEqual(partsRun([loopPart(2.8), half, quickFlip, half, quickFlip]).calls.sort(), ['flip', 'flip', 'powerloop'], 'two of them');
  assert.equal(partsRun(one, 'acro', true).score, air.score, 'a crash pays the same two');
  const quick = [loopPart(2.8), level(0.2, null, 0.2), level(0.5, [0, 360, 0], 0.2), level(0.2, null, 0.2)];
  const into = { s: 0.35, deg: [0, -126, 0], loop: 1, part: 0.35 };
  assert.equal(partsRun([...quick, into], 'acro', true).score, air.score, 'a crash on the way up the next loop: that one is lost, the Flip is not');
  assert.equal(partsRun([loopPart(2.8)], 'acro', true).score, partsRun([loopPart(2.8)]).score);
  assert.deepEqual(partsRun([...one, level(0.6, null, 0.2), loopPart(1)]).calls, ['powerloop', 'flip', 'powerloop'], 'called before the next loop is');
  for (const gap of [0.3, 0.5]) assert.deepEqual(partsRun([...one, level(gap, null, 0.2), loopPart(1)]).calls, ['powerloop', 'powerloop'], gap + ' s');
});

test('a Powerloop is not given up for a trick that waits: its turning done early, a flip before it, a hover before the way back under', () => {
  for (const [turn, rate, s] of [[330, 400, 2.8], [360, 600, 2.4], [310, 300, 3.2], [350, 400, 3.6]]) {
    // The turn at the start of the circle, the rest of it with none.
    const t = turn / rate;
    const run = partsRun([{ s: t, deg: [0, -turn, 0], loop: 1, part: t / s }, { s: s - t, loop: 1, from: t / s, part: 1 - t / s }]);
    assert.deepEqual(run.calls, ['powerloop'], turn + ' degrees in ' + t.toFixed(2) + ' s of a ' + s + ' s loop');
  }
  for (const [hover, s] of [[0.3, 1.6], [0.5, 2.6], [0.7, 2], [0.9, 1.6], [1.1, 1.2], [1.1, 3], [1.3, 2]]) {
    assert.equal(partsRun([level(0.4, [0, -360, 0], 1.5), level(hover, null, 0), loopPart(s)]).calls.filter((c) => c === 'powerloop').length, 1, 'a flip, ' + hover + ' s, a loop of ' + s + ' s');
  }
});

test('a loop over its object keeps its whole time, however far it goes', () => {
  // Turned and over the bar, then away from it at 3 m/s.
  const parts = [{ s: 0.6, deg: [0, -360, 0], loop: 1, part: 0.6 }, level(4, null, 3)];
  const now = partsRun(parts), was = partsRun(parts, 'angle');
  assert.deepEqual([now.calls, now.at], [was.calls, was.at]);
  assert.deepEqual(now.calls, ['flip']);
});

test('two quick Powerloops: neither one\'s turning is paid as a Flip besides', () => {
  for (const s of [0.8, 1, 1.2, 1.4]) for (const gap of [0.2, 0.3, 0.5, 0.8]) {
    const run = partsRun([loopPart(s), level(gap, null, 0.2), loopPart(s)]);
    assert.ok(run.calls.every((c) => c === 'powerloop'), s + ' s, ' + gap + ' s apart: ' + run.calls);
    assert.equal(run.score, partsRun([loopPart(1), level(0.3, null, 0.2), loopPart(1)]).score);
  }
  assert.deepEqual(partsRun([loopPart(1), level(0.5, null, 0.2), loopPart(1)], 'angle').calls, ['flip', 'powerloop'], 'Angle, as it was');
});

test('a Roll or a Yaw Spin between two Powerloops is paid, and each loop once', () => {
  for (const [id, deg] of [['roll', [360, 0, 0]], ['yawspin', [0, 0, 360]]]) for (const gap of [0.2, 0.7, 0.8]) for (const s of [0.8, 1]) {
    const run = partsRun([loopPart(2.8), level(0.2, null, 0.2), level(0.3, deg, 0.2), level(gap, null, 0.2), loopPart(s)]);
    const n = run.calls.filter((c) => c === 'powerloop').length;
    assert.deepEqual([...new Set(run.calls)].sort(), ['powerloop', id].sort(), id + ', ' + gap + ' s, loop ' + s + ' s: ' + run.calls);
    assert.equal(run.calls.filter((c) => c === id).length, 1);
    assert.ok(n === 1 || n === 2, n + ' calls');
    const bare = partsRun([loopPart(2.8), level(0.5 + gap, null, 0.2), loopPart(s)]);
    assert.ok(run.score > bare.score, 'more than the two loops alone: ' + run.score + ' ' + bare.score);
    assert.deepEqual(run.calls.filter((c) => c === 'powerloop'), bare.calls, 'the loops as without it');
  }
});

test('the run\'s time: a Powerloop flown before it, waiting for its next loop, is called at the time and scores in the run; one flown after it is called, scores nothing', () => {
  // Where the call falls (the same flight, the detector alone): a Powerloop
  // waits LOOP.chainS after its U2 for a next loop, then is called.
  const probe = makeDetector();
  resetDetector(probe, null);
  let t = 0, tCall = -1, tPend = -1;
  feedLoops({ v: 5, r: 1.8, n: 1, climb: 0.5 }, (s, dt) => {
    t += dt;
    const ev = stepDetector(probe, s, dt);
    if (tPend < 0 && pendingCalls(probe)) tPend = t;
    if (tCall < 0 && ev === 'powerloop') tCall = t;
  });
  assert.ok(tCall > 0, 'called');
  assert.ok(tPend > 0 && tCall - tPend > LOOP.chainS - 0.05, 'waited ' + (tCall - tPend).toFixed(2) + ' s for a next loop');
  const pts = scoreTrick('powerloop', 0, 1, 1, { streak: 1 });
  // The run's time falls while the Powerloop waits (flown, not called).
  const runAt = (end) => {
    const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
    tr.setActive(true, 'city');
    assert.equal(tr.beginRun('city.k'), true);
    tr.step(null, RUN_S - end);
    let ft = 0, doneAt = -1;
    feedLoops({ v: 5, r: 1.8, n: 1, climb: 0.5 }, (s, dt) => {
      ft += dt;
      tr.step(s, dt);
      if (doneAt < 0 && tr.runState() === 'done') doneAt = ft;
    });
    return { r: tr.runResult(), doneAt };
  };
  const mid = (tPend + tCall) / 2;
  const a = runAt(mid);
  assert.equal(a.r.end, 'time');
  assert.equal(a.r.score, pts, 'the Powerloop in the run');
  assert.ok(a.doneAt >= mid && a.doneAt < mid + 0.05, 'called at the time, not ' + LOOP.chainS + ' s on: ' + a.doneAt.toFixed(3));
  // Before its U2: flown after the time, nothing.
  const b = runAt(tPend - 0.3);
  assert.equal(b.r.end, 'time');
  assert.equal(b.r.score, 0, 'flown after the time');
});

test('sustained: a Trippy or a Yaw Spin past 4.5 s is one trick while it keeps turning, cut at 10 s; an Orbit scores once however long it goes on', () => {
  const M = WS;
  const long = flyOrbit({ R: 0.8 * M, speed: 2, yawRate: 6, spinT: 7, cx: 0, cz: 0, colliders: [], inverted: true });
  assert.deepEqual(labels(long), ['opentrippy'], long.why);
  assert.ok(long.feat.dur > 6.5 && long.feat.dur < MANEUVER_SUSTAIN_S, 'one segment of ' + long.feat.dur + ' s');
  // 14 s of spin: the first 10 s are paid, the rest is the same spin (below).
  const longer = flyOrbit({ R: 0.8 * M, speed: 2, yawRate: 6, spinT: 14, cx: 0, cz: 0, colliders: [], inverted: true });
  assert.deepEqual(labels(longer), ['opentrippy'], longer.why);
  // Upright, the same 14 s is one Orbit: the piece after the 10 s cut goes
  // straight on from it and scores nothing.
  const orb = flyOrbit({ R: 0.8 * M, speed: 2, yawRate: 6, spinT: 14, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(orb), ['orbit'], orb.why);
  // So is 14 s of nose-in camera lock (three and a half orbits at 143 deg/s).
  const lock = flyOrbit({ R: 0.8 * M, speed: 2, frac: 3.5, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(lock), ['orbit'], lock.why);
  // An orbit that slows between two faster stretches, nose in: 126 deg/s
  // for 4.5 s (an Orbit, cut at the cap), 77 deg/s for 4.5 s (340 degrees:
  // no Orbit alone, but still orbiting), 126 again: one Orbit.
  const W1 = 2.2, W2 = 1.35, cut = (t) => (t < 4.5 || t >= 9 ? 1 : W2 / W1);
  const uneven = flyOrbit({ R: 1 * M, speed: W1, frac: 13.5 * W1 / TAU, rateAt: cut, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(uneven), ['orbit'], uneven.why);
  // Stopped for 1.5 s between (over MERGE_GAP_S): two Orbits.
  const stop = (t) => (t < 4.5 ? 1 : t < 6 ? 0 : 1);
  const two = flyOrbit({ R: 1 * M, speed: W1, frac: 9 * W1 / TAU, rateAt: stop, maxT: 11, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(two), ['orbit', 'orbit'], two.why);
  // A yaw spin in place for 6 s.
  const spin = fly([{ t: 6, yaw: 5, thr: 0.5 }, { t: 0.8, yaw: 0, thr: 0.5 }], { z0: 6, maxT: 7.2 });
  assert.deepEqual(labels(spin), ['yawspin'], spin.why);
  assert.ok(spin.feat.dur > MANEUVER_MAX_S, 'one segment of ' + spin.feat.dur + ' s');
});

test('an Open Trippy pays once a spin, however long: a new one needs the turn to stop or reverse for 0.5 s first', () => {
  // The tail in, 286 deg/s; rateAt slows, stops or reverses the turn.
  const O = (spinT, rateAt, more) => labels(flyOrbit({ R: 0.8 * WS, speed: 4, look: 'out', frac: spinT * 5 / TAU, maxT: spinT + 0.8, rateAt, cx: 0, cz: 0, colliders: [], ...more }));
  for (const sec of [3, 9, 14, 21, 32]) assert.deepEqual(O(sec), ['opentrippy'], sec + ' s of one spin');
  const gap = (from, len, k) => (t) => (t >= from && t < from + len ? k : 1);
  for (const from of [4, 9.9, 12]) {
    assert.deepEqual(O(18, gap(from, 0.35, 0)), ['opentrippy'], 'stopped 0.35 s at ' + from);
    assert.deepEqual(O(18, gap(from, 1.5, 0.2)), ['opentrippy', 'opentrippy'], 'at 57 deg/s for 1.5 s at ' + from);
  }
  assert.deepEqual(O(8, gap(4, 0.7, 0)), ['opentrippy', 'opentrippy'], 'stopped 0.7 s');
  assert.deepEqual(O(8, (t) => (t < 4 ? 1 : -1)), ['opentrippy', 'opentrippy'], 'reversed');
  // Held past the 10 s, then straight round the other way: two spins, two pays.
  for (const sec of [12, 12.4, 13, 13.6]) for (const back of [4, 6, 8, 12]) {
    assert.deepEqual(O(sec + back, (t) => (t < sec ? 1 : -1)), ['opentrippy', 'opentrippy'], sec + ' s, then ' + back + ' s back');
  }
  // Slower than a Trippy Spin after the first 10 s, still the same spin: no Yaw Spin or Orbit of its own.
  assert.deepEqual(O(20, (t) => (t < 11 ? 1 : 0.45)), ['opentrippy']);
});

test('scanClearance finds overhead decks and side walls without allocating', () => {
  const out = { up: 0, dn: 0, px: 0, nx: 0, pz: 0, nz: 0, near: 0 };
  const a = scanClearance(0, 2, 0, [
    { min: { x: -2, y: 3, z: -2 }, max: { x: 2, y: 4, z: 2 } },
    { min: { x: 1.5, y: 0, z: -2 }, max: { x: 4, y: 5, z: 2 } },
  ], out);
  assert.equal(a, out);
  assert.ok(out.up > 0.8 && out.up < 1.3, 'up ' + out.up);
  assert.ok(out.px < 2, 'px ' + out.px);
});

test('combo chains, banks on crash/land, and persists bests per map', () => {
  const clock = { t: 10 };
  const store = memStore();
  const tricks = createTricks({
    document: null,
    storage: store,
    muted: () => true,
    now: () => clock.t,
  });
  tricks.setActive(true, 'city');
  const r = fly([{ t: 0.85, roll: 8.5, thr: 0.5 }, { t: 0.4, roll: 0, thr: 0.45 }], { z0: 4, vx: 3, maxT: 1.6 });
  const d = tricks.detector();
  resetDetector(d, null);
  d.lockout = 0;
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro'); qp.setPhysicsHz(500);
  qp.reset({ x: 0, y: 0, z: 4 }); qp.arm(); qp.velocity.x = 3;
  const dt = 1 / 60;
  for (let i = 0; i < 80; i++) {
    clock.t += dt;
    const pitch = 0, roll = i < 52 ? 8.5 : 0;
    qp.step(dt, { roll, pitch, yaw: 0 }, 0.5, { r: 0, p: 0, y: 0 });
    if (qp.position.z < 0.4) qp.position.z = 0.4;
    tricks.tick(qpSample(qp, { thr: 0.5, clearance: 2 }), dt);
  }
  assert.ok(tricks.comboN() >= 1, 'combo ' + tricks.comboN() + ' libHits=' + r.hits.join(','));
  const comboPts = tricks.comboPoints();
  assert.ok(comboPts >= TRICK_BY_ID.roll.points);
  const banked = tricks.noteCrash();
  assert.equal(banked, comboPts);
  assert.equal(tricks.comboN(), 0);
  assert.equal(tricks.session(), comboPts);
  const saved = loadStore(store);
  assert.equal(saved.maps.city.bestCombo, comboPts);
  assert.equal(saved.maps.city.bestSession, comboPts);
  assert.equal(bestLine(saved, 'city').includes('·'), true);
  assert.equal(bestLine(saved, 'living'), '—');
  assert.equal(store.keys().join(','), TRICKS_KEY);
});

test('createTricks swallows tick errors and ignores races', () => {
  const tricks = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
  tricks.setActive(false, 'city');
  const ev = tricks.tick(qpSample(new QuadPhysics(PRESETS.whoop65), {}), 0.016);
  assert.equal(ev, null);
  assert.equal(tricks.comboN(), 0);
  tricks.setActive(true, 'city');
  const boom = tricks.tick(null, 0.016);
  assert.equal(boom, null);
  tricks.setHudOn(false);
  assert.equal(tricks.hudOn(), false);
  tricks.setHudOn(true);
  assert.equal(tricks.hudOn(), true);
  tricks.setDebugOn(true);
  assert.equal(tricks.debugOn(), true);
  tricks.setDebugOn(false);
  assert.equal(tricks.debugOn(), false);
});

test('combo window expiry banks rather than wiping; the window runs on the sim clock (the steps), not the wall', () => {
  const clock = { t: 1 };
  const tricks = createTricks({
    document: null, storage: memStore(), muted: () => true, now: () => clock.t,
  });
  tricks.setActive(true, 'garage');
  resetDetector(tricks.detector(), null);
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro'); qp.setPhysicsHz(500);
  qp.reset({ x: 0, y: 0, z: 4 }); qp.arm(); qp.velocity.x = 3;
  const dt = 1 / 60;
  for (let i = 0; i < 110; i++) {
    clock.t += dt;
    const roll = i < 70 ? 8.5 : 0;
    qp.step(dt, { roll, pitch: 0, yaw: 0 }, 0.5, { r: 0, p: 0, y: 0 });
    if (qp.position.z < 0.4) qp.position.z = 0.4;
    tricks.tick(qpSample(qp, { thr: 0.5, clearance: 2 }), dt);
  }
  assert.ok(tricks.comboN() >= 1, 'combo ' + tricks.comboN());
  const pts = tricks.comboPoints();
  // The wall clock moving on (a pause, the menu) banks nothing.
  clock.t += COMBO_WINDOW_S + 0.05;
  tricks.frame();
  assert.ok(tricks.comboN() >= 1, 'still live after a pause');
  // The sim clock moving on does.
  tricks.tick(qpSample(qp, { thr: 0.4, clearance: 2 }), COMBO_WINDOW_S + 0.05);
  assert.equal(tricks.comboN(), 0);
  assert.equal(tricks.session(), pts);
});

test('normalizeStore rejects junk and keeps hud default on', () => {
  const s = normalizeStore({ v: 9, hud: false, maps: { city: { bestCombo: '12.2', bestSession: -4 } } });
  assert.equal(s.hud, false);
  assert.equal(s.debug, false);
  assert.equal(s.maps.city.bestCombo, 12);
  assert.equal(s.maps.city.bestSession, 0);
  assert.equal(emptyStore().hud, true);
  const store = memStore();
  saveStore(s, store);
  const loaded = loadStore(store);
  assert.equal(loaded.hud, false);
  recordBest(loaded, 'city', 500, 900);
  assert.equal(bestForMap(loaded, 'city').bestSession, 900);
  assert.equal(formatScore(2400), '2.4k');
  assert.equal(formatScoreFull(2400), '2,400');
});

// Store versions: 2, a gap no longer scores (the bests saved before counted
// the Gap trick); 3, an upright orbit scored as a Trippy; 4, the Cradle
// scored with no post; 5, the Barani, Powerloop and Maverick round an object
// (the Barani 750 / 800); 6, the freestyle run's rules (a Powerloop chain's
// loops are repeats, Proximity once a surface, a full Yaw Spin, an Orbit or
// Trippy round an object). Loading drops the bests of an older version (a
// store with no version is the first); the HUD and debug settings stay, and
// so do version 6's bests and every medal earned.
test('store version 6: bests saved under versions 1 (Gap scored), 2 (an upright orbit scored as a Trippy), 3 (the Cradle scored with no post), 4 (loops scored round no object) and 5 (before the run rules) are dropped on load; the HUD and debug settings and the medals stay', () => {
  const old = { v: 1, hud: false, debug: true, maps: { rig: { bestCombo: 3000, bestSession: 9000 }, city: { bestCombo: 400, bestSession: 700 } } };
  const s1 = normalizeStore(old);
  assert.equal(s1.v, 6);
  assert.equal(s1.hud, false, 'HUD setting kept');
  assert.equal(s1.debug, true, 'debug setting kept');
  assert.deepEqual(Object.keys(s1.maps), [], 'version 1 bests dropped');
  assert.deepEqual(bestForMap(s1, 'rig'), { bestCombo: 0, bestSession: 0 });
  // No version at all: the first store, dropped the same way.
  const s0 = normalizeStore({ hud: false, maps: { rig: { bestCombo: 50, bestSession: 60 } } });
  assert.equal(s0.hud, false);
  assert.deepEqual(Object.keys(s0.maps), []);
  // Version 2's bests go too (an upright orbit scored 500 as a Trippy).
  const s2 = normalizeStore({ v: 2, hud: true, debug: false, maps: { rig: { bestCombo: 120, bestSession: 340 } } });
  assert.deepEqual(bestForMap(s2, 'rig'), { bestCombo: 0, bestSession: 0 });
  assert.equal(s2.hud, true);
  // Version 3's go too (the Cradle scored with no post).
  const s3 = normalizeStore({ v: 3, hud: true, debug: true, maps: { depot: { bestCombo: 900, bestSession: 1500 } } });
  assert.deepEqual(bestForMap(s3, 'depot'), { bestCombo: 0, bestSession: 0 });
  assert.equal(s3.hud, true);
  assert.equal(s3.debug, true);
  // Version 4's go too (a Barani, Powerloop or Maverick round no object).
  const s4 = normalizeStore({ v: 4, hud: true, debug: false, maps: { rig: { bestCombo: 120, bestSession: 340 } } });
  assert.deepEqual(bestForMap(s4, 'rig'), { bestCombo: 0, bestSession: 0 });
  assert.equal(s4.hud, true);
  // Version 5's go too (scored before the run's rules), run bests with them;
  // a medal earned stays, whatever the version.
  const s5 = normalizeStore({
    v: 5, hud: true, debug: false, maps: { rig: { bestCombo: 120, bestSession: 340 } }, runs: { 'rig.65': 900 }, medals: { 'rig.65': 2, bad: 9, 'x y': 1 },
  });
  assert.deepEqual(bestForMap(s5, 'rig'), { bestCombo: 0, bestSession: 0 });
  assert.equal(runBest(s5, 'rig.65'), 0);
  assert.equal(medalFor(s5, 'rig.65'), 2);
  assert.deepEqual(Object.keys(s5.medals), ['rig.65'], 'junk medals dropped');
  // Version 6's own bests stay.
  const s6 = normalizeStore({ v: 6, hud: true, debug: false, maps: { rig: { bestCombo: 120, bestSession: 340 } }, runs: { 'rig.65': 900 } });
  assert.deepEqual(bestForMap(s6, 'rig'), { bestCombo: 120, bestSession: 340 });
  assert.equal(runBest(s6, 'rig.65'), 900);
  // Through the page's own path: a browser holding a version 1 store.
  const store = memStore();
  store.setItem(TRICKS_KEY, JSON.stringify(old));
  const tricks = createTricks({ document: null, storage: store, muted: () => true, now: () => 1 });
  assert.deepEqual(tricks.bestFor('rig'), { bestCombo: 0, bestSession: 0 }, 'no old best in the menu');
  assert.equal(tricks.hudOn(), false);
  assert.equal(tricks.debugOn(), true);
  // The next save writes version 6, without the old bests.
  tricks.setHudOn(true);
  const saved = JSON.parse(store.getItem(TRICKS_KEY));
  assert.equal(saved.v, 6);
  assert.equal(saved.hud, true);
  assert.equal(saved.debug, true);
  assert.deepEqual(saved.maps, {});
  assert.deepEqual(Object.keys(loadStore(store).maps), []);
});

test('debug recorder dumps gyro/attitude/stick/throttle JSON for the last maneuver', () => {
  const r = flyPilot(
    [{ t: 1.2, yawS: 0.95, thr: 0.5 }, { t: 0.4, yawS: 0, thr: 0.45 }],
    { ...NEAR_POLE, maxT: 2.2, rates: WHOOP_ACTUAL, seed: 9, noise: 0.04 },
  );
  const d = makeDetector();
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro'); qp.setPhysicsHz(500);
  qp.reset({ x: 0, y: 0, z: 5.5 }); qp.arm(); qp.velocity.x = 3.2;
  resetDetector(d, qpSample(qp, { thr: 0.5 }));
  d.lockout = 0;
  const dt = 1 / 60;
  let t = 0;
  while (t < 2.0) {
    const yawS = t < 1.2 ? 0.95 : 0;
    const rollS = 0;
    const thr = t < 1.2 ? 0.8 : 0.5;
    qp.step(dt, {
      roll: rateSetpoint(WHOOP_ACTUAL.type, rollS, WHOOP_ACTUAL.roll) * DEG,
      pitch: 0,
      yaw: rateSetpoint(WHOOP_ACTUAL.type, yawS, WHOOP_ACTUAL.yaw) * DEG,
    }, thr, { r: 0, p: 0, y: 0 });
    if (qp.position.z < 0.4) qp.position.z = 0.4;
    stepDetector(d, qpSample(qp, { thr, sr: rollS, sp: 0, sy: yawS }), dt);
    t += dt;
  }
  assert.ok(d.recN > 20, 'recorded samples ' + d.recN);
  assert.ok(d.recJson && d.recJson.charAt(0) === '{');
  const j = JSON.parse(d.recJson);
  assert.equal(j.kind, 'quadmath-trick-trace');
  assert.deepEqual(j.keys, [...REC_KEYS]);
  assert.equal(j.n, j.samples.length);
  assert.equal(j.samples[0].length, REC_KEYS.length);
  assert.ok(Math.abs(j.samples[8][8]) > 0.2 || Math.abs(j.samples[8][10]) > 0.2, 'stick in sample');
  const tricks = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1 });
  assert.equal(typeof tricks.copyTrace, 'function');
  assert.equal(typeof tricks.lastTrace, 'function');
  assert.ok(src.includes('trickDbgCopy'));
  assert.ok(src.includes('Copy last trace'));
  assert.ok(r.hits.includes('trippy') || d.lastId === 'trippy' || d.lastId === 'yawspin' || d.lastId, 'got a label ' + d.lastId);
});

test('sim.html wires tricks without touching physics or old keys', () => {
  assert.match(simSrc, /from "\.\/sim-tricks\.js\?v=[0-9a-f]{12}"/);
  assert.ok(simSrc.includes('sim-tricks.js'));
  assert.ok(simSrc.includes('createTricks'));
  assert.ok(simSrc.includes('TRICKS_KEY'));
  assert.ok(simSrc.includes('id="cbTricksHud"') || simSrc.includes('cbTricksHud'));
  assert.ok(simSrc.includes('id="cbTrickDebug"') || simSrc.includes('trickdebug'));
  // The detector steps on the sim clock (the core's onSample every 4 ms of
  // sim time, inside stepCore); the HUD draws once a frame.
  assert.ok(simSrc.includes('const trickEv=tricks.step(trickSample,dt);'));
  // The detector samples inside the core's advance, alone or with the bf
  // turtle's own samples (bfTurtleSample) when both run.
  assert.ok(simSrc.includes('const turtle=bfTurtleOnTicks(),trick=trickSampling();'));
  assert.ok(simSrc.includes('const onSample=turtle?(trick?bfTurtleTrickSample:bfTurtleSample):(trick?onTrickSample:null);'));
  assert.ok(simSrc.includes('function bfTurtleTrickSample(){bfTurtleSample();onTrickSample();}'));
  // A run's ghost rides on the same samples (sim.html onGhostSample).
  assert.ok(simSrc.includes('const sampler=ghostRec&&runActive?(onSample?ghostAndSample:onGhostSample):onSample;'));
  assert.ok(simSrc.includes('core.advance(frameMs,!calib,onCoreEvent,sampler)'));
  assert.ok(simSrc.includes('function ghostAndSample(){ghostTickWith();onGhostSample();}'));
  assert.ok(simSrc.includes('const s=core.tickState(trickCs);'));
  // The map's authored gaps and the quad's width go with each sample.
  assert.ok(simSrc.includes('trickSample.gaps=trickGaps;') && simSrc.includes('trickSample.frameW=trickFrameW();'));
  assert.ok(simSrc.includes('trickGaps=built.gaps||[];'));
  assert.ok(simSrc.includes('if(tricks&&!(coach&&coach.isActive()))tricks.frame();'));
  assert.equal(simSrc.includes('tricks.tick('), false, 'no per-frame detector step');
  assert.ok(simSrc.includes('try{') && simSrc.includes('tricks.step'));
  assert.ok(simSrc.includes('noteCrash'));
  assert.ok(simSrc.includes('setDebugOn') || simSrc.includes('trickdebug'));
  assert.ok(simSrc.includes('trickSample.sr=stick.r'));
  assert.ok(simSrc.includes('Copy last trace') || simSrc.includes('Records last maneuver'));
  const feelSrc = readFileSync(join(root, 'sim-feel.js'), 'utf8');
  assert.equal(src.includes('FLIPPED — R TO RESPAWN'), false);
  assert.ok(feelSrc.includes('FLIPPED — R TO RESPAWN'), 'stuck-flip toast stays in feel');
  assert.ok(feelSrc.includes('shouldToastFlip'));
  assert.ok(!src.includes('qp.step') && !src.includes('maxThrust'));
  for (const k of ['ryflyRates', 'ryflyDroneType', 'quadmath_bestLap_', 'ghostStorageKey(']) {
    assert.ok(simSrc.includes(k), 'must keep reading old key ' + k);
  }
});

// The freestyle run's object rule (roundObject, issue 383 item 2; the
// forgiving test): an Orbit or Trippy scores only if the path winds round an
// object that reaches its height. The fitted centre is not used, so a circle
// drifting off the post still counts.
test('roundObject: an Orbit round a post counts, centred or off its fitted centre; open air, a post outside the circle or a crate below the path do not', () => {
  const M = WS;
  const P = { cx: CITY_POLE.x, cz: CITY_POLE.z, colliders: CITY_POLE_COL };
  const open = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(open), ['orbit'], open.why);
  assert.equal(open.obj, 0, 'open air');
  const at = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, ...P });
  assert.deepEqual(labels(at), ['orbit'], at.why);
  assert.equal(at.obj, 1, 'round the post');
  // The circle's centre 1.2 m off the post, 2 m round: no pole bonus, but round it.
  const off = flyOrbit({ R: 2 * M, speed: 3.6, frac: 1.2, ...P, cx: CITY_POLE.x + 1.2 * M });
  assert.deepEqual(labels(off), ['orbit'], off.why);
  assert.equal(off.pole, 0, 'no bonus off centre');
  assert.equal(off.obj, 1, 'still round it');
  // A drifting circle (the radius swinging 0.4 m) round the post, 0.8 m off.
  const drift = flyOrbit({ R: 1.5 * M, speed: 2.8, frac: 1.2, drift: 0.4 * M, ...P, cx: CITY_POLE.x + 0.8 * M });
  assert.deepEqual(labels(drift), ['orbit'], drift.why);
  assert.equal(drift.obj, 1, 'drifting, still round it');
  const out = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, ...P, cx: CITY_POLE.x + 2.5 * M });
  assert.deepEqual(labels(out), ['orbit'], out.why);
  assert.equal(out.obj, 0, 'the post outside the circle');
  // A crate 0.5 m tall at the centre, the orbit at 2 m: over it, not round it.
  const crate = [{ min: { x: -0.3 * M, y: 0, z: -0.3 * M }, max: { x: 0.3 * M, y: 0.5 * M, z: 0.3 * M } }];
  const low = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: crate });
  assert.deepEqual(labels(low), ['orbit'], low.why);
  assert.equal(low.obj, 0, 'a crate below the path');
  // Flat boxes the path is over (inside the footprint, above the top) for
  // the whole orbit, their tops within 0.5 m below it: flown over, not
  // round. A 0.8 m slab 3 m across, a 6 cm plate on a 1.64 m shelf.
  for (const [name, y0, y1] of [['slab', 0.8, 1.6], ['plate', 1.64, 1.7]]) {
    const flat = [{ min: { x: -1.5 * M, y: y0 * M, z: -1.5 * M }, max: { x: 1.5 * M, y: y1 * M, z: 1.5 * M } }];
    const over = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: flat });
    assert.deepEqual(labels(over), ['orbit'], name + ': ' + over.why);
    assert.equal(over.obj, 0, 'over the ' + name + ', not round it');
  }
  // A block 3 m across and 2.5 m tall, flown round 2.4 m out: round it.
  const block = [{ min: { x: -1.5 * M, y: 0, z: -1.5 * M }, max: { x: 1.5 * M, y: 2.5 * M, z: 1.5 * M } }];
  const roundBlock = flyOrbit({ R: 2.4 * M, speed: 4.8, frac: 1.2, cx: 0, cz: 0, colliders: block });
  assert.deepEqual(labels(roundBlock), ['orbit'], roundBlock.why);
  assert.equal(roundBlock.obj, 1, 'round the block');
  // A table-height box reaching within 0.5 m of the path counts.
  const tall = [{ min: { x: -0.3 * M, y: 0, z: -0.3 * M }, max: { x: 0.3 * M, y: 1.6 * M, z: 0.3 * M } }];
  assert.equal(flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: tall }).obj, 1, 'a box up to the path');
  // The Trippy the same: inverted, open air none, round the post one.
  const tOpen = flyOrbit({ R: 1 * M, speed: 2.5, yawRate: 6.5, spinT: 3.0, cx: 0, cz: 0, colliders: [], inverted: true });
  assert.deepEqual(labels(tOpen), ['opentrippy'], tOpen.why);
  assert.equal(tOpen.obj, 0);
  const tPole = flyOrbit({ R: 1 * M, speed: 2.5, yawRate: 6.5, spinT: 3.0, ...P, inverted: true });
  assert.deepEqual(labels(tPole), ['trippy'], tPole.why);
  assert.equal(tPole.obj, 1);
  // Off the post's centre, no pole bonus: the winding alone (roundObject).
  const tOff = flyOrbit({ R: 2 * M, speed: 5, yawRate: 6.5, spinT: 3.0, ...P, cx: CITY_POLE.x + 1.2 * M, inverted: true });
  assert.deepEqual(labels(tOff), ['trippy'], tOff.why);
  assert.equal(tOff.pole, 0, 'no pole bonus off centre');
  assert.equal(tOff.obj, 1, 'round the post all the same');
});

test('Proximity and Dive carry no sloppy or bump from the trick before them (a bumped flip, then Proximity: full points)', () => {
  const stale = (d) => { d.lastSloppy = 1; d.lastBump = 1; };
  for (const name of ['prox-std', 'dive-std']) {
    const c = LIBRARY.find((x) => x.name === name);
    // The dive is Angle's.
    const r = fly(c.phases, { ...c.opts, pre: (d) => { stale(d); if (c.angle) d.acro = 0; } });
    assert.ok(r.hits.includes(c.angle || c.id), name + ': ' + r.why);
    assert.equal(r.sloppy, 0, name + ' sloppy');
    assert.equal(r.bump, 0, name + ' bump');
  }
});

test('an Orbit round no object, then straight on round a post the same way: the second is an Orbit of its own (the first scored nothing); round no object again, one orbit going on', () => {
  const M = WS;
  const post = [aabbCyl(0, 0, 0.1, 4)];
  // An orbit round the spot with nothing there.
  const open = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: [] });
  assert.deepEqual(labels(open), ['orbit'], open.why);
  assert.equal(open.obj, 0);
  const openEnd = open.d.orbitEnd;
  // At once (under MERGE_GAP_S on) the same way round a post there: an
  // Orbit of its own, round it.
  const at = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: post, d: open.d });
  assert.ok(at.d.orbitEnd - at.feat.dur - openEnd < MERGE_GAP_S, 'begun straight after the first');
  assert.deepEqual(labels(at), ['orbit'], at.why);
  assert.equal(at.obj, 1, 'round the post');
  // And straight on round it again: that one going on, nothing more.
  const again = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: post, d: at.d });
  assert.deepEqual(labels(again), [], 'the same orbit going on: ' + again.why);
  // Round nothing after nothing: one orbit going on (no second call).
  const o1 = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: [] });
  const o2 = flyOrbit({ R: 1 * M, speed: 2, frac: 1.2, cx: 0, cz: 0, colliders: [], d: o1.d });
  assert.deepEqual(labels(o1), ['orbit']);
  assert.deepEqual(labels(o2), [], o2.why);
});

test('Yaw Spin is a full turn (issue 383 item 8): about 300 degrees is no Yaw Spin, 380 is', () => {
  const spin = (t) => fly([{ t, yaw: 5, thr: 0.5 }, { t: 0.8, yaw: 0, thr: 0.5 }], { z0: 6, maxT: t + 1.2 });
  const short = spin(1.05);
  assert.ok(Math.abs(short.feat.yaw) > 4.9 && Math.abs(short.feat.yaw) < 6.1, 'turned ' + (Math.abs(short.feat.yaw) * 180 / Math.PI).toFixed(0));
  assert.equal(labels(short).includes('yawspin'), false, short.why);
  const full = spin(1.35);
  assert.ok(Math.abs(full.feat.yaw) > 6.3, 'turned ' + (Math.abs(full.feat.yaw) * 180 / Math.PI).toFixed(0));
  assert.deepEqual(labels(full), ['yawspin'], full.why);
});
