// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Acro's slide (ruled 2026-12-18): SLIDE DISARM (ACRO_SLIDE_DISARM, 250) and
// SLIDE RIDE (ACRO_SLIDE_RIDE, 25) on an Acro run, from sim-angle-line.js's
// o.acro line, which sim-tricks.js steps on an Acro board. Node only:
// positions scripted on the Playground's real colliders (no flight physics),
// as tools/test_sim_angle_line.mjs does for the Angle line. The flown checks
// (each input, on the page) are in test_sim_radio_arm.mjs and
// test_sim_easy_mode.mjs.
//
// The rule: on a slide's bed (the open slide or the tube), disarmed on it for
// DISARM_BED_S and DISARM_BED_M, re-armed while still on it, ridden out armed,
// and still flying DISARM_HOLD_S after the exit. A disarm Easy makes on a
// crash, stuck or turtle is never one; nor a quad that slides off the end
// still disarmed. One pass pays one of SLIDE DISARM and SLIDE RIDE.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../sim-maps.js';
import * as T from '../sim-tricks.js';
import * as L from '../sim-angle-line.js';

const ws = 3.5, dt = 0.004;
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
if (!hadDoc) delete globalThis.document;

// The open slide's bed (x along it, at z -9) and the tube's (z along it, at x -2.5), metres.
const OPEN = [[-0.9, 2.86], [0.9, 1.76], [2.1, 1.2], [3.3, 0.74], [4.1, 0.53]];
const TUBE = [[-7.6, 4.49], [-6.4, 3.79], [-3.8, 2.41], [-1.2, 1.25], [0.4, 0.67], [2.0, 0.24]];
const lerpBed = (P) => (u) => { if (u <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (u <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (u - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[P.length - 1][1]; };
const openBed = lerpBed(OPEN), tubeBed = lerpBed(TUBE);
const SLIDES = {
  open: { from: -0.9, to: 4.1, pos: (u, h = 0) => [u, openBed(u) + h, -9], out: [[4.1, 0.53, -9], [5.6, 1.1, -9], [8.5, 1.5, -9]] },
  tube: { from: -7.6, to: 2.0, pos: (u, h = 0) => [-2.5, tubeBed(u) + h, u], out: [[-2.5, 0.24, 2.0], [-2.5, 0.8, 3.5], [-2.5, 1.5, 6.0]] },
};

// The line alone (o.acro), as sim-tricks.js makes it; a 4 ms sample at each scripted point.
function mk(opt = {}) {
  const pays = [], again = [];
  const A = L.createAngleLine({ acro: true, perchOn: false, free: !!opt.free, onPay: (pts, kind, row) => pays.push(L.angleRowPop(row)), onAgain: (row) => again.push(L.angleAgainPop(row)) });
  let t = 0, prev = null;
  const step = (x, y, z, o = {}) => {
    t += dt;
    const spd = o.spd != null ? o.spd : prev ? Math.hypot(x - prev[0], y - prev[1], z - prev[2]) / dt : 0;
    const vel = prev ? [(x - prev[0]) / dt, (y - prev[1]) / dt, (z - prev[2]) / dt] : [0, 0, 0];
    prev = [x, y, z];
    A.step({
      t, dt, running: o.running !== false, indoor: false, ev: null, mapId: 'playground',
      sample: {
        ws, wx: x * ws, wy: y * ws, wz: z * ws, vx: vel[0], vy: vel[2], vz: vel[1], speed: spd, contactFlags: o.cf || 0, armed: o.armed !== false, disarmBy: o.armed === false ? (o.by || '') : '',
        colliders: PG.colliders, clearance: o.clearance != null ? o.clearance : Math.max(0, y - 0.03), gaps: PG.gaps,
        // A quad flown backward (yaw 180 about the vertical): the slide reads no heading.
        qx: 0, qy: 0, qz: o.back ? 1 : 0, qw: o.back ? 0 : 1, ox: 0, oy: 0, oz: 0,
      },
      det: { gapFace: [], angPassed: null },
    });
  };
  const path = (pts, v, o = {}) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (v * dt)));
      for (let i = 1; i <= n; i++) step(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n, Object.assign({ spd: v }, o));
    }
  };
  const hold = (x, y, z, s, o = {}) => { const n = Math.ceil(s / dt); for (let i = 0; i < n; i++) step(x, y, z, Object.assign({ spd: 0 }, o)); };
  // Down the bed from u0 to u1 at v (cf 4 on it), with o for every sample.
  const bed = (S, u0, u1, v, o = {}) => {
    const n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / (v * dt)));
    for (let i = 1; i <= n; i++) { const p = S.pos(u0 + (u1 - u0) * i / n, 0.02); step(p[0], p[1], p[2], Object.assign({ spd: v, cf: 4 }, o)); }
  };
  return { A, step, path, hold, bed, pays, again, get t() { return t; } };
}
const slideRows = (A) => A.log().filter((r) => r.kind === 'slide');
const brief = (A) => slideRows(A).map((r) => [r.sub || r.note, r.pts]);

// One flight down slide S: on at its top armed, a disarm from u = off to u = on (by), out the end armed, then
// rest in the air. o.off / o.on: where the disarm starts and ends, as shares of the bed.
function flight(S, o = {}) {
  const R = mk(o.mk);
  const k = o.by != null ? o.by : 'switch';
  const u0 = S.from, u1 = S.to, v = o.v || 2;
  const span = u1 - u0;
  const off = o.off != null ? u0 + o.off * span : u0 + 0.3 * span, on = o.on != null ? u0 + o.on * span : u0 + 0.75 * span;
  const top = S.pos(u0, 0.02);
  R.hold(top[0], top[1], top[2], 0.3, { cf: 4, back: o.back });
  if (o.noDisarm) R.bed(S, u0, u1, v, { back: o.back });
  else {
    R.bed(S, u0, off, v, { back: o.back });
    R.bed(S, off, on, v, { armed: false, by: k, back: o.back });
    R.bed(S, on, u1, v, { back: o.back });
  }
  R.path(o.out || S.out, v, { back: o.back, clearance: 0.5 });
  if (o.after) o.after(R);
  R.hold(S.out[2][0], S.out[2][1], S.out[2][2], 1.0, { clearance: 1 });
  return R;
}

test('the Acro slide\'s values are named constants: SLIDE DISARM 250 (one constant), SLIDE RIDE 25; the pops', () => {
  assert.equal(L.ACRO_SLIDE_DISARM, 250);
  assert.equal(L.ACRO_SLIDE_RIDE, 25);
  assert.equal(L.angleRowPop({ kind: 'slide', sub: 'disarm', pts: L.ACRO_SLIDE_DISARM }), 'SLIDE DISARM +250');
  assert.equal(L.angleRowPop({ kind: 'slide', sub: 'ride', pts: L.ACRO_SLIDE_RIDE }), 'SLIDE RIDE +25');
  assert.equal(L.angleAgainPop({ kind: 'slide', sub: 'disarm' }), 'SLIDE DISARM AGAIN +0');
  assert.ok(L.DISARM_BED_S > 0 && L.DISARM_BED_M > 0 && L.REARM_BED_S >= 0 && L.DISARM_HOLD_S > 0);
});

test('SLIDE DISARM: on the bed, disarmed down a stretch of it, re-armed on it, flown out: open slide and tube, forward and backward', () => {
  for (const [name, S] of Object.entries(SLIDES)) {
    for (const back of [false, true]) {
      const R = flight(S, { back });
      assert.deepEqual(brief(R.A), [['disarm', 250]], name + (back ? ' backward' : ''));
      assert.deepEqual(R.pays, ['SLIDE DISARM +250'], name + (back ? ' backward' : ''));
      assert.equal(R.A.total(), 250);
    }
  }
});

test('SLIDE DISARM: every disarm the pilot makes counts (switch, button, Easy\'s landed); Easy\'s crash, stuck or turtle never does', () => {
  for (const by of ['', 'switch', 'button', 'easy-landed']) assert.deepEqual(brief(flight(SLIDES.open, { by }).A), [['disarm', 250]], by || 'a radio');
  for (const by of ['easy-crash', 'easy-stuck', 'easy-turtle', 'pond']) {
    const rows = brief(flight(SLIDES.open, { by }).A);
    assert.equal(rows.filter((r) => r[1] > 0).length, 0, by + ': ' + JSON.stringify(rows));
  }
});

test('a plain powered ride, no disarm: SLIDE RIDE +25; a disarm too short to be a stretch (under DISARM_BED_S or DISARM_BED_M): SLIDE RIDE', () => {
  for (const S of Object.values(SLIDES)) {
    const R = flight(S, { noDisarm: true });
    assert.deepEqual(brief(R.A), [['ride', 25]]);
    assert.deepEqual(R.pays, ['SLIDE RIDE +25']);
  }
  // Off for 0.2 s (0.4 m at 2 m/s): a blip, the ride stays a powered one.
  const span = SLIDES.open.to - SLIDES.open.from;
  const short = flight(SLIDES.open, { off: 0.4, on: 0.4 + 0.4 / span });
  assert.deepEqual(brief(short.A), [['ride', 25]]);
  assert.match(slideRows(short.A)[0].note, /too short a disarm/);
});

test('one pass pays one: a SLIDE DISARM is never also a SLIDE RIDE', () => {
  for (const S of Object.values(SLIDES)) {
    const rows = slideRows(flight(S).A).filter((r) => r.pts > 0);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].sub, 'disarm');
  }
});

test('slid off the end still disarmed, re-armed off it (in the air or on the floor), flown out: no SLIDE DISARM, and no SLIDE RIDE', () => {
  for (const [name, S] of Object.entries(SLIDES)) {
    const R = mk();
    const v = 2, top = S.pos(S.from, 0.02), u30 = S.from + 0.3 * (S.to - S.from);
    R.hold(top[0], top[1], top[2], 0.3, { cf: 4 });
    R.bed(S, S.from, u30, v);
    R.bed(S, u30, S.to, v, { armed: false, by: 'switch' });
    // Off the lip, dead, 0.2 s; re-armed in the air; out.
    const lip = S.out[0], away = S.out[1];
    const mid = [lip[0] + (away[0] - lip[0]) * 0.25, lip[1] - 0.05, lip[2] + (away[2] - lip[2]) * 0.25];
    R.path([lip, mid], v, { armed: false, by: 'switch', clearance: 0.2 });
    R.path([mid, away, S.out[2]], v, { clearance: 0.5 });
    R.hold(S.out[2][0], S.out[2][1], S.out[2][2], 1.0, { clearance: 1 });
    const rows = brief(R.A);
    assert.equal(rows.filter((r) => r[1] > 0).length, 0, name + ': ' + JSON.stringify(rows));
    assert.match(slideRows(R.A).at(-1).note, /off the end disarmed/, name);
    assert.deepEqual(R.pays, [], name);
  }
});

test('the switch flipped in the air just before the bed (#443\'s lesson): disarmed over it, on it within OFF_PEND_S, still a SLIDE DISARM', () => {
  const S = SLIDES.open, R = mk();
  const top = S.pos(S.from, 0.02);
  R.hold(top[0], top[1] + 0.6, top[2], 0.3);                         // armed over the top
  R.hold(top[0], top[1] + 0.6, top[2], 0.1, { armed: false, by: 'switch' });   // off 0.1 s before the bed
  R.bed(S, S.from, S.from + 3.2, 2, { armed: false, by: 'switch' });  // dropped onto it, down 3.2 m dead
  R.bed(S, S.from + 3.2, S.to, 2);                                     // re-armed on it
  R.path(S.out, 2, { clearance: 0.5 });
  R.hold(8.5, 1.5, -9, 1.0, { clearance: 1 });
  assert.deepEqual(brief(R.A), [['disarm', 250]]);
});

test('a crash onto the slide (armed, the page\'s noteCrash) is no Slide Disarm, nor a ride', () => {
  const S = SLIDES.open, R = mk();
  const top = S.pos(S.from, 0.02);
  R.hold(top[0], top[1] + 1, top[2], 0.2);
  R.A.noteCrash(R.t);
  R.bed(S, S.from, S.from + 1.5, 2);
  R.bed(S, S.from + 1.5, S.from + 3.5, 2, { armed: false, by: 'easy-crash' });
  R.bed(S, S.from + 3.5, S.to, 2);
  R.path(S.out, 2, { clearance: 0.5 });
  R.hold(8.5, 1.5, -9, 1.0, { clearance: 1 });
  assert.equal(slideRows(R.A).filter((r) => r.pts > 0).length, 0, JSON.stringify(slideRows(R.A)));
});

test('stays flying: a crash within DISARM_HOLD_S of the exit voids it (the pop waits); one after it does not', () => {
  // Out of the end and clear, then on at 5.6 m: the ride closes there, and pays DISARM_HOLD_S later. A flight
  // with no crash says when (its row's t, less the hold); the crash is put that long after it.
  const OUT = [[4.1, 0.53, -9], [5.6, 1.1, -9]];
  let outEnd = 0;
  const ref = flight(SLIDES.open, { out: OUT, after: (R) => { outEnd = R.t; } });
  const paidAt = slideRows(ref.A).find((r) => r.pts > 0).t, closed = paidAt - L.DISARM_HOLD_S;
  assert.ok(closed >= outEnd - 0.5 && closed < paidAt, JSON.stringify({ outEnd, closed, paidAt }));
  const crashAt = (s) => flight(SLIDES.open, { out: OUT, after: (R) => {
    const n = Math.round((closed + s - R.t) / dt);
    for (let i = 0; i < n; i++) R.step(5.6, 1.1, -9, { spd: 0, clearance: 0.5 });
    R.A.noteCrash(R.t);
  } });
  const early = crashAt(0.1);
  assert.equal(slideRows(early.A).filter((r) => r.pts > 0).length, 0, JSON.stringify(slideRows(early.A)));
  assert.match(slideRows(early.A).at(-1).note, /crash after the exit/);
  assert.deepEqual(early.pays, []);
  const late = crashAt(L.DISARM_HOLD_S + 0.1);
  assert.deepEqual(brief(late.A).filter((r) => r[1] > 0), [['disarm', 250]]);
  // Disarmed again inside the hold: not flown out under power.
  const off = flight(SLIDES.open, { out: OUT, after: (R) => {
    const n = Math.round((closed + 0.1 - R.t) / dt);
    for (let i = 0; i < Math.max(n, 1); i++) R.step(5.6, 1.1, -9, { spd: 0, clearance: 0.5, armed: i < n - 1, by: 'switch' });
  } });
  assert.equal(slideRows(off.A).filter((r) => r.pts > 0).length, 0, JSON.stringify(slideRows(off.A)));
  assert.match(slideRows(off.A).at(-1).note, /disarmed after the exit/);
});

test('a slide pays once a run: a second Slide Disarm on it pops SLIDE DISARM AGAIN +0; a ride then a disarm pays the difference (+225); the tube is its own slide', () => {
  const R = mk();
  const run = (S, o = {}) => {
    const v = 2, top = S.pos(S.from, 0.02), span = S.to - S.from;
    R.hold(top[0], top[1], top[2], 0.3, { cf: 4 });
    if (o.noDisarm) R.bed(S, S.from, S.to, v);
    else { R.bed(S, S.from, S.from + 0.3 * span, v); R.bed(S, S.from + 0.3 * span, S.from + 0.75 * span, v, { armed: false, by: 'switch' }); R.bed(S, S.from + 0.75 * span, S.to, v); }
    R.path(S.out, v, { clearance: 0.5 });
    R.hold(S.out[2][0], S.out[2][1] + 2, S.out[2][2], 4.0, { clearance: 2 });
  };
  run(SLIDES.open, { noDisarm: true });
  run(SLIDES.open);
  run(SLIDES.open);
  run(SLIDES.tube);
  assert.deepEqual(R.pays, ['SLIDE RIDE +25', 'SLIDE DISARM +225', 'SLIDE DISARM +250']);
  assert.deepEqual(R.again, ['SLIDE DISARM AGAIN +0']);
  assert.equal(R.A.total(), 25 + 225 + 250);
});

// Review 2026-12-18: each disarm on the bed is judged on its own. Two flicks of 0.35 s / 0.7 m each (0.7 s /
// 1.4 m between them) are a SLIDE RIDE; a short flick then a long-enough disarm is still a SLIDE DISARM.
function flicks(S, parts) {
  const R = mk();
  const top = S.pos(S.from, 0.02);
  R.hold(top[0], top[1], top[2], 0.3, { cf: 4 });
  for (const [u0, u1, off] of parts) R.bed(S, u0, u1, 2, off ? { armed: false, by: 'switch' } : {});
  R.path(S.out, 2, { clearance: 0.5 });
  R.hold(S.out[2][0], S.out[2][1], S.out[2][2], 1.0, { clearance: 1 });
  return R;
}
test('two short disarms on one pass never add up to a SLIDE DISARM: SLIDE RIDE +25; a short one then a long one is SLIDE DISARM +250', () => {
  for (const [name, S] of Object.entries(SLIDES)) {
    const at = (f) => S.from + f;
    const two = flicks(S, [[S.from, at(1.5)], [at(1.5), at(2.2), true], [at(2.2), at(2.7)], [at(2.7), at(3.4), true], [at(3.4), S.to]]);
    const rows = slideRows(two.A).filter((r) => r.pts > 0);
    assert.deepEqual(rows.map((r) => [r.sub, r.pts]), [['ride', 25]], name + ': ' + JSON.stringify(slideRows(two.A)));
    assert.match(rows[0].note, /too short a disarm/, name);
    const long = flicks(S, [[S.from, at(1.0)], [at(1.0), at(1.4), true], [at(1.4), at(1.9)], [at(1.9), at(3.4), true], [at(3.4), S.to]]);
    assert.deepEqual(brief(long.A), [['disarm', 250]], name + ': ' + JSON.stringify(slideRows(long.A)));
  }
});

test('free flight: the name pops, for no points; each pass is called', () => {
  const R = flight(SLIDES.open, { mk: { free: true } });
  assert.deepEqual(brief(R.A), [['disarm', 250]], 'the row (the free line logs what it would pay)');
});

// ---- Through createTricks, as the page steps it.
function memStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
function engine(mode, opt = {}) {
  let clock = 0;
  const tr = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => clock, runs: true, angle: {} });
  tr.setActive(true, 'playground');
  if (opt.free) tr.setAngleFlight(mode === 'angle');
  const ok = opt.free ? true : tr.beginRun(T.runBoardKey('playground', 'deadbeef', 65, mode, 9), { core: 'bf' });
  let prev = null, armedWas = true;
  // Pops seen, polled each sample as the page's frame would, from the first sample on.
  const pops = [];
  const S = (x, y, z, o = {}) => {
    clock += dt;
    const spd = o.spd || 0, vz = prev ? (y - prev[1]) / dt : 0;
    prev = [x, y, z];
    const armed = o.armed !== false;
    if (!armed && armedWas) tr.noteDisarm(o.by || 'switch');
    armedWas = armed;
    tr.step({
      qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: x * ws, wy: y * ws, wz: z * ws, alt: y, speed: spd, vx: 0, vy: 0, vz,
      clearance: o.clearance != null ? o.clearance : Math.max(0, y - 0.03), throttle: armed ? 0.5 : 0, armed, colliders: PG.colliders, ws, gaps: PG.gaps, frameW: 0.1,
      camDeg: 30, vfov: 90, aspect: 2, contactFlags: o.cf || 0, disarmBy: armed ? '' : (o.by || 'switch'),
    }, dt);
    const p = tr.popBusy() ? tr.popText() : '';
    if (p && pops.at(-1) !== p) pops.push(p);
  };
  const bed = (Sl, u0, u1, v, o = {}) => { const n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / (v * dt))); for (let i = 1; i <= n; i++) { const p = Sl.pos(u0 + (u1 - u0) * i / n, 0.02); S(p[0], p[1], p[2], Object.assign({ spd: v, cf: 4 }, o)); } };
  const path = (pts, v, o = {}) => { for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (v * dt))); for (let i = 1; i <= n; i++) S(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n, Object.assign({ spd: v }, o)); } };
  const hold = (x, y, z, s, o = {}) => { const n = Math.ceil(s / dt); for (let i = 0; i < n; i++) S(x, y, z, o); };
  const disarm = () => {
    const Sl = SLIDES.open, span = Sl.to - Sl.from, top = Sl.pos(Sl.from, 0.02);
    hold(top[0], top[1], top[2], 0.3, { cf: 4 });
    bed(Sl, Sl.from, Sl.from + 0.3 * span, 2);
    bed(Sl, Sl.from + 0.3 * span, Sl.from + 0.75 * span, 2, { armed: false });
    bed(Sl, Sl.from + 0.75 * span, Sl.to, 2);
    path(Sl.out, 2, { clearance: 0.5 });
  };
  const watch = (s) => hold(8.5, 2.5, -9, s, { clearance: 2 });
  return { tr, ok, disarm, watch, pops };
}

test('through createTricks on an Acro run: SLIDE DISARM +250 into the run score, popped; the Acro board carries ACRO_SCORE_VER', () => {
  const E = engine('acro');
  assert.equal(E.ok, true);
  assert.match(E.tr.runKey(), /\.acro\.p9\.a1$/);
  E.disarm();
  E.watch(1.0);
  assert.equal(E.tr.runScore(), 250);
  assert.ok(E.pops.includes('SLIDE DISARM +250'), JSON.stringify(E.pops));
  assert.deepEqual(E.tr.acroLog().filter((r) => r.kind === 'slide').map((r) => [r.sub, r.pts]), [['disarm', 250]]);
  assert.deepEqual(E.tr.angleLog(), [], 'the Angle line is not flown on Acro');
});

test('on an Angle run the same flight is Angle\'s SLIDE RIDE 60 (the disarm on the bed is still its ride); the Acro line is not flown', () => {
  const E = engine('angle');
  E.disarm();
  E.watch(1.0);
  assert.deepEqual(E.tr.angleLog().filter((r) => r.kind === 'slide' && r.pts > 0).map((r) => [r.sub, r.pts]), [['ride', 60]]);
  assert.deepEqual(E.tr.acroLog(), []);
});

test('Acro free flight (no run): SLIDE DISARM pops by name, for no points', () => {
  const E = engine('acro', { free: true });
  E.disarm();
  E.watch(1.0);
  assert.ok(E.pops.includes('SLIDE DISARM'), JSON.stringify(E.pops));
  assert.equal(E.tr.runScore(), 0);
});

test('Acro free flight is called only when Acro is flown (setAcroFlight): coached or Angle, nothing pops; each pass is called again', () => {
  const E = engine('acro', { free: true });
  E.tr.setAcroFlight(false);
  E.disarm();
  E.watch(1.0);
  assert.deepEqual(E.pops, [], 'Acro not flown: no Acro call');
  E.tr.setAcroFlight(true);
  E.disarm();
  E.watch(1.0);
  assert.deepEqual(E.pops, ['SLIDE DISARM'], 'called by name: ' + JSON.stringify(E.pops));
  E.disarm();
  E.watch(1.0);
  assert.deepEqual(E.tr.acroFreeLog().filter((r) => r.kind === 'slide').map((r) => r.sub), ['disarm', 'disarm'], 'each free pass called, not AGAIN: ' + JSON.stringify(E.tr.acroFreeLog()));
  assert.equal(E.tr.runState(), 'idle');
});

test('the board keys: Acro carries .a<ACRO_SCORE_VER> (Acro bests start empty), Angle .s<SCORE_VER> as before; medal keys have no version', () => {
  assert.equal(T.ACRO_SCORE_VER, 1);
  assert.equal(T.runBoardKey('bando', '0a0b0c0d', 75, 'acro', 9), 'f.bando.0a0b0c0d.75.acro.p9.a1');
  assert.equal(T.runBoardKey('bando', '0a0b0c0d', 75, 'horizon', 9), 'f.bando.0a0b0c0d.75.acro.p9.a1', 'Horizon flies the Acro board');
  assert.equal(T.runBoardKey('bando', '0a0b0c0d', 75, 'angle', 9), 'f.bando.0a0b0c0d.75.angle.p9.s1');
  assert.equal(T.medalKey('bando', 'acro'), 'm.bando.acro');
  // An old Acro best (no .a) is kept in the store, never read for the new board.
  const s = T.emptyStore();
  T.recordRun(s, 'f.bando.0a0b0c0d.75.acro.p9', 3000);
  assert.equal(T.runBest(s, T.runBoardKey('bando', '0a0b0c0d', 75, 'acro', 9)), 0);
  assert.equal(T.runBest(s, 'f.bando.0a0b0c0d.75.acro.p9'), 3000);
  // The longest key the page builds stays within the store's 80 characters.
  assert.ok(T.runBoardKey('playground', 'ffffffff', 999, 'acro', 99).length <= 80);
});
