// The Acro trick rules (det.acro, Acro board version 2): what the owner flew
// on 2026-12-23 (five runs), moment by moment, through the detector. The clips are the
// samples the page gave it (tools/cut_trick_clips.mjs). Node only.
//   node --test tools/test_sim_tricks_acro.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { hasPrivate, privateFile } from './private_files.mjs';
import {
  makeDetector, resetDetector, stepDetector, createTricks, TRICK_BY_ID, SLOW_FLIP, MATTY, makeLoopGate, loopStep, loopReset, RUN_S, runBoardKey, slowFlip, HIST_W,
  LOCKOUT_S, LOCKOUT_ACRO_S, HOLD_ACRO_S, takeWaiting, mergeFeat, treesOf, simBoxes, ACRO_TRICKS, TRICK_LIST, trickPoints, trickLineupText, FORANI, HAM_MIN,
} from '../sim-tricks.js';
import { COLS, sampleAt, unpackF32 } from '../sim-trick-log.js';

const DEG = Math.PI / 180, WS = 3.5;
// The morning's two flights, the three flown on the first build, those of the second, the reps of 2026-12-28, four whole runs of 2026-12-29, an earlier try of one of the reps, and that afternoon's reps and two runs.
const clipsAt = (at) => JSON.parse(gunzipSync(readFileSync(at)).toString()).clips;
// The all-out runs of 2026-12-30 and every later clip are on the owner's
// computer only (tools/private_files.mjs): their tests skip anywhere else.
const PRIVATE_CLIPS = ['acro-20261230'];
const PRIVATE = hasPrivate() ? PRIVATE_CLIPS.flatMap((f) => clipsAt(privateFile('fixtures/' + f + '.clips.json.gz'))) : [];
const HERE = hasPrivate() ? {} : { skip: 'flies private clips, on the owner\'s computer only' };
const CLIPS = ['acro-20261223', 'acro-20261223b', 'acro-20261223c', 'acro-20261223d', 'acro-20261223e', 'acro-20261223f', 'acro-20261228', 'acro-20261228b', 'acro-20261228c', 'acro-20261229', 'acro-20261229b', 'acro-20261229c', 'acro-20261229d'].flatMap((f) => clipsAt(new URL('./fixtures/' + f + '.clips.json.gz', import.meta.url))).concat(PRIVATE);

// A clip's samples, on its boxes: [{ s, dt, t }], t the run's seconds.
function samples(name) {
  const c = CLIPS.find((x) => x.name === name);
  assert.ok(c, 'no clip ' + name);
  assert.deepEqual(c.cols, [...COLS]);
  const xyz = (x, y, z) => ({ x, y, z });
  const map = { colliders: c.boxes.map((b) => ({ min: xyz(b[0], b[1], b[2]), max: xyz(b[3], b[4], b[5]) })), gaps: null };
  const data = unpackF32(c.data), out = [];
  let t = c.from;
  for (let i = 0; i < c.n; i++) {
    const dt = data[i * COLS.length] / 1e6;
    if (i) t += dt;
    out.push({ s: sampleAt(c, data, i, map), dt, t });
  }
  return out;
}

// The samples through a detector: every trick called, in order.
function fly(S, o = {}) {
  const d = makeDetector();
  if (o.acro != null) d.acro = o.acro;
  resetDetector(d, S[0].s);
  const calls = [];
  for (const { s, dt, t } of S) {
    const ev = stepDetector(d, s, dt);
    if (ev && TRICK_BY_ID[ev]) calls.push({ id: ev === 'flip' ? (d.lastDir > 0 ? 'front flip' : 'back flip') : ev, t: +t.toFixed(2) });
  }
  return { d, calls, ids: calls.map((c) => c.id) };
}

test('the owner\'s flights of 2026-12-23: the Matty stays, a flip stalled over the stairs is a Front Flip, the slow back flips pay', () => {
  assert.deepEqual(fly(samples('matty-real')).ids, ['matty'], 'Depot 28.9 s, over the catwalk and back under it');
  assert.deepEqual(fly(samples('front-stalled-over')).ids, ['front flip'], 'Depot 48.0 s, never flew backwards');
  assert.deepEqual(fly(samples('back-then-front-stalled')).ids, ['back flip', 'front flip'], 'Bando 9.7 and 13.4 s, the second stalled over nothing');
  assert.deepEqual(fly(samples('back-slow-depot')).ids, ['back flip'], 'Depot 22.1 s, 300 degrees in 1.50 s');
  assert.deepEqual(fly(samples('back-slow-bando')).ids, ['back flip'], 'Bando 58.1 s, 300 degrees in 1.97 s');
  assert.deepEqual(fly(samples('front-clean')).ids, ['front flip']);
  assert.deepEqual(fly(samples('back-clean')).ids, ['back flip']);
});

test('a roll or a yaw spin inside the stall is not a stalled flip: Bando 3.9 s (a Cube, below) and the two Barani shapes', () => {
  for (const n of ['cube-shape', 'barani-shape-depot', 'barani-shape-bando']) {
    // What still waits for its call where the clip ends counts too.
    const { d, ids } = fly(samples(n)), all = [...ids];
    for (let id = takeWaiting(d); id; id = takeWaiting(d)) all.push(id);
    assert.ok(!all.some((id) => /flip/.test(id)), n + ' is no Flip: ' + all);
  }
});

test('Angle\'s rules (acro 0) call the same moments as they did', () => {
  assert.deepEqual(fly(samples('front-stalled-over'), { acro: 0 }).ids, ['matty']);
  assert.deepEqual(fly(samples('back-slow-depot'), { acro: 0 }).ids, []);
  assert.deepEqual(fly(samples('back-slow-bando'), { acro: 0 }).ids, []);
  assert.deepEqual(fly(samples('matty-real'), { acro: 0 }).ids, ['matty']);
});

// A scripted turn in open air, level at 2 m/s, 10 m up: phases of
// [seconds, roll, pitch, yaw] body rates in deg/s.
function turns(phases) {
  const S = [];
  let q = { x: 0, y: 0, z: 0, w: 1 }, x = 0, t = 0;
  const dt = 0.004;
  for (const [sec, r, p, y] of [[0.5, 0, 0, 0], ...phases, [1, 0, 0, 0]]) {
    for (let i = 0; i < Math.round(sec / dt); i++) {
      const w = [r * DEG, p * DEG, y * DEG], a = Math.hypot(...w) * dt, k = a > 0 ? Math.sin(a / 2) / (a / dt) : 0;
      const e = { x: w[0] * k, y: w[1] * k, z: w[2] * k, w: Math.cos(a / 2) };
      q = {
        x: q.w * e.x + q.x * e.w + q.y * e.z - q.z * e.y, y: q.w * e.y - q.x * e.z + q.y * e.w + q.z * e.x,
        z: q.w * e.z + q.x * e.y - q.y * e.x + q.z * e.w, w: q.w * e.w - q.x * e.x - q.y * e.y - q.z * e.z,
      };
      x += 2 * dt; t += dt;
      S.push({ t, dt, s: {
        qx: q.x, qy: q.y, qz: q.z, qw: q.w, ox: w[0], oy: w[1], oz: w[2], wx: 0, wy: 10 * WS, wz: -x * WS, alt: 10,
        vx: 2, vy: 0, vz: 0, speed: 2, clearance: 10, armed: true, throttle: 0.4, ws: WS, colliders: null, gaps: null,
      } });
    }
  }
  return S;
}
// A front flip that creeps over the top at 40 deg/s for `sec` seconds.
const stalled = (sec, roll = 0, yaw = 0) => {
  const half = (360 - 40 * sec) / 2 / 500;
  return turns([[half, 0, 500, 0], [sec, roll / sec, 40, yaw / sec], [half, 0, 500, 0]]);
};

test('the stall\'s cap: a flip creeping over is upside down 1.2 s at the most; one stopped dead 0.36 s or more is a Segmented Flip, which has no cap', () => {
  assert.equal(SLOW_FLIP.invMaxS, 1.2);
  // 90 to 270 degrees is upside down: the stall, and 0.2-0.4 s around it.
  assert.deepEqual(fly(stalled(0.8)).ids, ['front flip'], 'creeping, upside down about 1.1 s');
  assert.deepEqual(fly(stalled(1.1)).ids, [], 'about 1.4 s: half a flip, a flight upside down, the other half');
  const stop = (sec, sg = 1) => fly(turns([[0.36, 0, sg * 500, 0], [sec, 0, 0, 0], [0.36, 0, sg * 500, 0]]));
  for (const sec of [0.2, 0.3]) {
    assert.deepEqual(stop(sec).ids, ['front flip'], 'stopped ' + sec + ' s');
    assert.deepEqual(stop(sec, -1).ids, ['back flip'], 'stopped ' + sec + ' s');
  }
  for (const sec of [0.4, 0.6, 0.9, 1.5, 2.5]) for (const sg of [1, -1]) assert.deepEqual(stop(sec, sg).ids, ['segflip'], 'stopped ' + sec + ' s');
  assert.deepEqual(fly(turns([[0.36, 0, 500, 0], [0.6, 0, 0, 0], [0.36, 0, 500, 0]]), { acro: 0 }).ids, [], 'Angle has none');
});

test('a flip stopped anywhere on the way round is one Flip, or one Segmented Flip if held upside down', () => {
  for (const at of [60, 80, 90, 100, 120, 180, 240, 270, 290]) for (const sec of [0.1, 0.2, 0.4]) {
    const r = fly(turns([[at / 400, 0, 400, 0], [sec, 0, 0, 0], [(360 - at) / 400, 0, 400, 0]]));
    const held = sec === 0.4 && at > 90 && at < 270;
    assert.deepEqual(r.ids, [held ? 'segflip' : 'front flip'], at + ' degrees, ' + sec + ' s');
  }
  assert.deepEqual(fly(turns([[0.225, 0, 400, 0], [0.2, 0, 0, 0], [0.675, 0, 400, 0]]), { acro: 0 }).ids, [], 'Angle, as it was');
});

test('a stopped flip read from two pieces: named its own way, and never over a trick the second piece is', () => {
  // 90 degrees back, a stop, 270 more, then 280 forward.
  assert.deepEqual(fly(turns([[0.225, 0, -400, 0], [0.2, 0, 0, 0], [0.675, 0, -400, 0], [0.05, 0, 0, 0], [0.7, 0, 400, 0]])).ids, ['back flip']);
  assert.deepEqual(fly(turns([[0.225, 0, 400, 0], [0.2, 0, 0, 0], [0.675, 0, 400, 0], [0.05, 0, 0, 0], [0.72, 500, 0, 0]])).ids, ['front flip', 'roll'], 'the flip and the roll joined to it');
});

test('a steep carve, and two half turns with level flight between, are no Flip', () => {
  for (const bank of [80, 85, 88]) for (const parts of [[160, 160], [320]]) {
    const carve = parts.flatMap((deg) => [[deg / 150, 0, -150 * Math.sin(bank * DEG), 150 * Math.cos(bank * DEG)], [0.3, 0, 0, 0]]);
    assert.deepEqual(fly(turns([[0.3, -bank / 0.3, 0, 0], ...carve])).ids, [], bank + ' degrees of bank, ' + parts);
  }
  const over = [0.3, 600, 0, 0], hang = [0.46, 0, 0, 0], half = [0.45, 0, -400, 0];
  const two = fly(turns([over, hang, half, [0.5, 0, 0, 0], half, hang, over])).ids;
  assert.ok(!two.includes('back flip'), 'a Split-S, level, an Immelmann: ' + two);
});

test('a slow flip is upright at both ends and goes upside down once, past 120 degrees over', () => {
  const at = (upZ) => {
    const n = 501, H = new Float64Array(n * HIST_W);
    for (let i = 0; i < n; i++) {
      const k = i * HIST_W;
      H[k] = i * 0.004;
      H[k + 1] = i / 500 * 340 * DEG;
      H[k + 7] = upZ(i / 500);
    }
    return slowFlip(H, n).ok;
  };
  const mid = (u, v) => (u > 0.4 && u < 0.6 ? v : 0.8);
  assert.equal(at((u) => mid(u, -0.9)), 1);
  assert.equal(at((u) => mid(u, -0.4)), 0, 'never far enough over');
  assert.equal(at((u) => (u < 0.2 ? -0.9 : 0.8)), 0, 'upside down at the start');
  assert.equal(at((u) => (u > 0.8 ? -0.9 : 0.8)), 0, 'upside down at the end');
  assert.equal(at((u) => ((u > 0.2 && u < 0.35) || (u > 0.65 && u < 0.8) ? -0.9 : 0.8)), 0, 'over twice');
  assert.equal(at((u) => (u > 0.49 && u < 0.51 ? 0.1 : mid(u, -0.9))), 1, 'a wobble at the edge');
});

test('a yaw made upside down counts against a slow flip, before its 300 degrees too; one made upright does not', () => {
  const at = (y0) => {
    const n = 501, H = new Float64Array(n * HIST_W);
    for (let i = 0; i < n; i++) {
      const k = i * HIST_W;
      H[k] = i * 0.004;
      H[k + 1] = Math.max(0, i - 150) / 350 * 320 * DEG;
      H[k + 7] = i >= 100 && i < 250 ? -1 : 1;
      H[k + 14] = Math.min(1, Math.max(0, (i - y0) / 40)) * 90 * DEG;
    }
    return slowFlip(H, n).ok;
  };
  assert.deepEqual([at(105), at(40)], [0, 1]);
});

test('what comes before or after a slow flip does not undo it', () => {
  const f = [1.6, 0, 225, 0], drift = [0.05, 0, 3, 0];
  for (const x of [[0.3, 0, 3, 300], [0.3, 300, 3, 0]]) {
    assert.ok(fly(turns([f, drift, x])).ids.includes('front flip'), 'a quarter turn after');
  }
  assert.ok(fly(turns([[0.3, 0, 3, 300], drift, f])).ids.includes('front flip'), 'a quarter turn of yaw before');
  for (const rate of [200, 210, 220, 230, 240]) assert.equal(fly(turns([[720 / rate, 0, rate, 0]])).ids[0], 'front flip', 'two turns at ' + rate);
  // 330 degrees forward, then 200 back, faster: the 1.2 s window reads back.
  assert.deepEqual(fly(turns([[2.2, 0, 150, 0], [0.5, 0, -400, 0]])).ids, ['front flip'], 'named by its own turn');
});

test('a slow flip turns one way, inside its window, with no roll or yaw in it', () => {
  assert.deepEqual(fly(turns([[1.8, 0, -200, 0]])).ids, ['back flip'], 'slow and even, 1.8 s');
  assert.deepEqual(fly(turns([[3.6, 0, 100, 0]])).ids, [], '300 degrees in 3 s is too slow');
  assert.deepEqual(fly(stalled(0.8, 40)).ids, ['front flip'], '40 degrees of roll is a wobble');
  assert.ok(!fly(stalled(0.8, 360)).ids.includes('front flip'), 'a roll in the stall');
  assert.ok(!fly(stalled(0.8, 0, 180)).ids.includes('front flip'), 'a half turn of yaw in the stall');
  assert.deepEqual(fly(turns([[0.8, 0, 260, 0], [0.4, 0, -150, 0], [0.9, 0, 260, 0]])).ids, [], 'back 60 degrees in the middle');
});

test('each limit of a slow flip on its own', () => {
  // A history: 340 degrees of pitch in `sec` s, `inv` s of it upside down, a
  // roll and a yaw there and back, `back` degrees of pitch given back halfway.
  const flip = (o) => {
    const { sec = 1.8, inv = 0.6, roll = 0, yaw = 0, back = 0, turn = 340 } = o;
    const n = Math.round(sec / 0.004) + 1, H = new Float64Array(n * HIST_W);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), k = i * HIST_W, bump = Math.max(0, 1 - Math.abs(u - 0.5) * 8);
      H[k] = i * 0.004;
      H[k + 1] = (u < 0.45 ? (turn / 2) * u / 0.45 : u < 0.55 ? turn / 2 - back * (u - 0.45) / 0.1 : turn / 2 - back + (turn / 2 + back) * (u - 0.55) / 0.45) * DEG;
      H[k + 2] = roll * bump * DEG;
      H[k + 14] = yaw * bump * DEG;
      H[k + 7] = Math.abs(H[k] - sec / 2) < inv / 2 ? -1 : 1;
    }
    return slowFlip(H, n);
  };
  assert.equal(flip({}).ok, 1);
  assert.deepEqual([flip({ turn: 305 }).ok, flip({ turn: 295 }).ok], [1, 0], '300 degrees');
  assert.deepEqual([flip({ sec: 2.4 }).ok, flip({ sec: 3.2 }).ok], [1, 0], 'inside 2.5 s');
  assert.deepEqual([flip({ inv: 1.18 }).ok, flip({ inv: 1.24 }).ok], [1, 0], 'upside down 1.2 s');
  assert.deepEqual([flip({ roll: 55 }).ok, flip({ roll: 65 }).ok], [1, 0], 'roll 60 degrees');
  assert.deepEqual([flip({ yaw: -55 }).ok, flip({ yaw: -65 }).ok], [1, 0], 'yaw 60 degrees');
  assert.deepEqual([flip({ back: 25 }).ok, flip({ back: 35 }).ok], [1, 0], 'back 30 degrees');
});

test('the owner\'s Mattys of the second flights: over an object and back under it, each called as it passes back under', () => {
  const at = (n, o) => fly(samples(n), o).calls.map((c) => c.id + ' ' + c.t.toFixed(1));
  assert.deepEqual(at('matty-slow-drift'), ['back flip 11.2', 'matty 12.0'], 'Depot, a slow back flip at 8.0, then through the hatch and slowly back under the deck');
  assert.deepEqual(at('matty-wall'), ['matty 24.8'], 'Depot, over the hanging wall and back under it');
  assert.deepEqual(at('matty-window'), ['matty 38.8'], 'Bando, out over the floor\'s edge and back in under it');
  assert.deepEqual(at('matty-slide'), ['matty 5.9'], 'Playground, the slide, straight into the next move');
  assert.deepEqual(at('matty-bars'), ['back flip 17.9', 'matty 17.9'], 'Playground, the bars, 3.4 m under them');
  assert.deepEqual(at('matty-three'), ['matty 36.9', 'matty 39.8', 'matty 42.5'], 'Playground, three in a row with no pause: three');
  assert.deepEqual(at('matty-slide-2'), ['matty 49.8']);
  // Leaves backwards at 3 m/s, over the slide all the way: never under it.
  // Held 0.3 s past it, so it waits to see if it goes back past it; the clip ends there.
  const over = fly(samples('front-over-slide'));
  assert.deepEqual([over.ids, takeWaiting(over.d), over.d.lastDir], [[], 'flip', 1]);
  assert.deepEqual(at('front-stalled-open'), ['segflip 19.5'], 'Bando, stalled over nothing');
});

test('the owner\'s Matty of the third flights, tilted 60.07 degrees as it passed under: named there, and what never got under is not', () => {
  const at = (n, o) => fly(samples(n), o).calls.map((c) => c.id + ' ' + c.t.toFixed(1));
  assert.deepEqual(at('matty-tilted'), ['matty 37.8'], 'Playground, the parasol: was a Front Flip at 40.0');
  assert.deepEqual(at('front-short-of-rim'), ['segflip 32.9'], 'Playground, slowly back, 0.86 m short of the rim');
  assert.ok(!at('matty-into-rail').some((c) => /matty/.test(c)), 'Playground, into the bridge\'s rail 4 cm short of it');
  assert.ok(!at('matty-into-wall').some((c) => /matty/.test(c)), 'Bando, into the wall under the floor\'s edge');
});

// The gate's inputs along a path of [seconds, x, z, pitch (deg)] corners from
// the first: the nose along x, forward pitch up. o.roll, o.yaw: turned in it
// meanwhile (deg); o.touch: a contact at that second; o.reset: a respawn then. The Matty's verdicts and,
// each step, whether it waits.
function mattyPath(boxes, pts, o = {}) {
  const g = makeLoopGate(boxes), dt = 0.004, out = { hits: [], waits: 0, end: 0 };
  g.acro = 1;
  let t = 0, P = pts[0][3] * DEG;
  for (let k = 1; k < pts.length; k++) {
    const [, x0, z0, p0] = pts[k - 1], [s, x1, z1, p1] = pts[k], n = Math.max(1, Math.round(s / dt));
    for (let i = 1; i <= n; i++) {
      const u = i / n; P = (p0 + (p1 - p0) * u) * DEG;
      Object.assign(g.inp, {
        t, x: x0 + (x1 - x0) * u, y: 0, z: z0 + (z1 - z0) * u, vx: (x1 - x0) / s, vy: 0, vz: (z1 - z0) / s,
        fx: Math.cos(P), fy: 0, fz: -Math.sin(P), ux: Math.sin(P), uy: 0, uz: Math.cos(P),
        dp: (p1 - p0) * DEG / n, dr: k === 2 ? (o.roll || 0) * DEG / n : 0, dy: k === 2 ? (o.yaw || 0) * DEG / n : 0,
        contact: o.touch != null && Math.abs(t - o.touch) < dt ? 1 : 0, fresh: t === 0 ? 1 : 0,
      });
      if (o.reset != null && Math.abs(t - o.reset) < dt / 2) loopReset(g, 'jump');
      if (loopStep(g) && g.last.result === 'matty') out.hits.push(g.last);
      out.waits += g.mt.wait * dt; out.end = g.mt.wait;
      t += dt;
    }
  }
  return out;
}

test('a Matty: a front flip over an object, then back under that object flying backwards, however slowly, inside 3 s', () => {
  assert.deepEqual([MATTY.maxS, MATTY.lo, MATTY.hi, MATTY.side, MATTY.reach].map((v) => +v.toFixed(3)), [3, 4.363, 7.854, 1.047, 6]);
  const BAR = [1.8, -3, 3.9, 2.2, 3, 4.2];
  // Over the bar turning, down behind it, held, then back under it at 1 m/s
  // (last over it at 0.44 s; back under it after down + hold + 0.8 s more).
  const path = ({ turn = 340, down = 0.6, hold = 0.2, back = 1, end = 1 } = {}) => [[0, 0, 5, 0], [0.4, 2, 5, 0.4 * turn], [0.4, 3, 5, turn], [down, 3, 3, 360], [hold, 3, 3, 360], [2 / back, 3 - 2 * end, 3, 360]];
  const n = (p, o, b = [BAR]) => mattyPath(b, p, o).hits.length;
  const one = mattyPath([BAR], path()).hits;
  assert.equal(one.length, 1);
  assert.ok(Math.abs(one[0].turnDeg - 360) <= 2 && Math.abs(one[0].backMs - 1) < 0.01, JSON.stringify(one[0]));
  for (const back of [0.6, 0.8, 3, 7]) assert.equal(n(path({ back })), 1, 'backwards at ' + back + ' m/s');
  assert.equal(n(path({ hold: 1.0 })), 1, '2.8 s after the bar');
  assert.equal(n(path({ hold: 1.4 })), 0, '3.2 s after the bar');
  assert.equal(n(path({ end: 0.2 })), 0, 'backwards but never under it');
  assert.equal(n(path(), {}, [[1.8, -3, 0, 2.2, 3, 4.2]]), 0, 'a solid block');
  assert.equal(n(path(), {}, []), 0, 'over nothing');
  assert.equal(n(path(), {}, [BAR].map((b) => [b[0] - 30, ...b.slice(1, 3), b[3] - 30, ...b.slice(4)])), 0);
  // Under another object than the one flown over: a low bar, the first out of reach.
  assert.equal(n([[0, 1.7, 10, 0], [0.4, 2, 10, 136], [0.4, 3, 10, 340], [0.6, 3, 1.5, 360], [2, 1, 1.5, 360]], {}, [[1.9, -3, 8.5, 2.2, 3, 8.8], [1.2, -3, 2.2, 1.6, 3, 2.4]]), 0, 'another object');
  // Back under it the way the nose points: forwards.
  const ahead = [[0, -1, 5, 0], [0.4, 0.3, 5, 180], [0.3, -0.8, 5, 340], [0.4, -0.8, 3, 360], [0.6, 2, 3, 360]];
  const LOW = [[0, -3, 3.9, 0.6, 3, 4.2]];
  assert.equal(n(ahead, {}, LOW), 0, 'under it going forwards');
  assert.equal(n([...ahead, [0.8, -0.8, 3, 360]], {}, LOW), 0, 'the first pass under decides, not one back after it');
  // The turn: a front flip, one of them, without a roll or a yaw in it.
  const turned = (deg) => n([[0, 0, 5, 0], [0.4, 2, 5, deg / 2], [0.4, 3, 5, deg], [0.6, 3, 3, deg], [2, 1, 3, deg]]);
  assert.deepEqual([240, 300, 360, 410, 720].map(turned), [0, 1, 1, 1, 0], 'forward 250-450 degrees');
  assert.equal(n([[0, 0, 5, 0], [0.4, 2, 5, -180], [0.4, 3, 5, -360], [0.6, 3, 3, -360], [2, 1, 3, -360]]), 0, 'a back flip');
  assert.deepEqual([[55, 1], [70, 0]].map(([roll]) => n(path(), { roll })), [1, 0], 'roll 60 degrees');
  assert.deepEqual([[55, 1], [70, 0]].map(([yaw]) => n(path(), { yaw: -yaw })), [1, 0], 'yaw 60 degrees');
  // The flip begun just past the object, or done just before it.
  const late = (gap) => n([[0, 0, 5, 0], [0.4, 2, 5, 0], [gap, 2.5, 5, 0], [0.6, 3.5, 4, 350], [0.3, 3.5, 3, 360], [1.2, 1, 3, 360]]);
  assert.deepEqual([0.2, 0.8].map(late), [1, 0]);
  assert.equal(n([[0, -4, 5, 0], [0.6, -2, 5, 360], [0.6, 1, 5, 360], [0.4, 3, 5, 360], [0.4, 3, 3, 360], [1, 1, 3, 360]]), 0, 'flipped before it, over it level');
  // A touch between.
  assert.equal(n(path(), { touch: 1.2 }), 0, 'touched on the way');
  assert.equal(n(path(), { reset: 1.2 }), 0, 'a respawn on the way');
  // Over it, off it, a flip there, over it again level: not flipped over it.
  assert.equal(n([[0, 2, 5, 0], [0.1, 1, 5, 0], [0.5, 1, 5, 360], [0.3, 3, 5, 360], [0.4, 3, 3, 360], [0.6, 1, 3, 360]]), 0, 'flipped between two passes over it');
  // Still on its back or on its nose when it passes under: not yet round. Tilted 70 degrees at the most.
  const tilted = (deg) => n([[0, 0, 5, 0], [0.4, 2, 5, 136], [0.4, 3, 5, 360 - deg], [0.6, 3, 3, 360 - deg], [2, 1, 3, 360 - deg]]);
  assert.deepEqual([50, 60.07, 69, 71, 80].map(tilted), [1, 1, 1, 0, 0], 'tilted 70 degrees');
});

test('a Front Flip over an object waits for its Matty only while it can still be one', () => {
  const BAR = [1.8, -3, 3.9, 2.2, 3, 4.2], flip = [[0, 0, 5, 0], [0.4, 2, 5, 170], [0.4, 3, 5, 360]];
  const on = mattyPath([BAR], [...flip, [2, 9, 5, 360]]);
  assert.ok(on.waits < 0.1, 'flying on forwards: no wait ' + on.waits.toFixed(2));
  const drift = mattyPath([BAR], [...flip, [4, 2.8, 5, 360]]);
  assert.ok(drift.waits > 2.3 && drift.waits < 2.8 && drift.end === 0, 'drifting backwards, never under it: ' + drift.waits.toFixed(2) + ' s, to 3 s after the object');
  // In flight: the stalled flip over the stairs leaves forwards, and pops as it did.
  assert.deepEqual(fly(samples('front-stalled-over')).calls, [{ id: 'front flip', t: 48 }]);
  // Waiting when the quad crashes: paid as the Flip it is.
  const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'depot');
  tr.beginRun(runBoardKey('depot', '0a0b0c0d', 65, 'acro', 9), { core: 'bf' });
  let held = 0;
  for (const { s, dt } of samples('matty-slow-drift')) {
    tr.step(s, dt);
    const h = tr.detector().held;
    if (h && h.id === 'flip' && h.dir > 0) { held = 1; break; }
  }
  assert.equal(held, 1);
  tr.noteCrash();
  // (lastId is cleared: the next turn had begun.)
  assert.equal(tr.endRun('end').score, 118);
});

// The same kind of path as the page's samples, round a bar: corners of
// [seconds, x, z, pitch, roll] (deg).
// A corner of a path is turned at 2 m/s a sample at most, as no jump of the velocity is a hit there (SLAM).
function eased() {
  let v = null;
  return (...to) => {
    const k = v ? Math.min(1, 2 / (Math.hypot(...to.map((x, i) => x - v[i])) || 1)) : 1;
    v = v ? v.map((x, i) => x + (to[i] - x) * k) : to;
    return { vx: v[0], vy: v[1], vz: v[2], speed: Math.hypot(...v) };
  };
}
function course(pts, b = [1.8, -3, 3.9, 2.2, 3, 4.2]) {
  const col = [{ min: { x: -b[4] * WS, y: b[2] * WS, z: -b[3] * WS }, max: { x: -b[1] * WS, y: b[5] * WS, z: -b[0] * WS } }];
  const S = [], dt = 0.004, ease = eased();
  let t = 0;
  for (let k = 1; k < pts.length; k++) {
    const A = pts[k - 1], [s, ...B] = pts[k], n = Math.round(s / dt), at = (i, u) => (A[i + 1] || 0) + ((B[i] || 0) - (A[i + 1] || 0)) * u;
    const v = [0, 1, 2, 3].map((i) => ((B[i] || 0) - (A[i + 1] || 0)) / s);
    for (let i = 1; i <= n; i++) {
      const u = i / n, x = at(0, u), z = at(1, u), P = at(2, u) * DEG / 2, R = at(3, u) * DEG / 2;
      t += dt;
      S.push({ t, dt, s: {
        qx: Math.cos(P) * Math.sin(R), qy: Math.sin(P) * Math.cos(R), qz: -Math.sin(P) * Math.sin(R), qw: Math.cos(P) * Math.cos(R),
        ox: v[3] * DEG, oy: v[2] * DEG, oz: 0, wx: 0, wy: z * WS, wz: -x * WS, alt: z,
        ...ease(v[0], 0, v[1]), clearance: 1, contactFlags: 0, armed: true, throttle: 0.4, ws: WS, colliders: col, gaps: null,
      } });
    }
  }
  return S;
}

test('one flip pays once, and a trick done before a Matty is paid too', () => {
  const up = [[0, -1, 5, 0], [0.8, 1.2, 5, 0], [0.36, 2.1, 5, 180], [0.36, 3, 5, 360]];
  assert.deepEqual(fly(course([...up, [0.4, 3, 3, 360], [0.8, 0, 3, 360], [0.5, -2, 3, 360]])).ids, ['matty']);
  // The next flip begun 0.05 s after the pass back under (x 2.2): both pay.
  assert.deepEqual(fly(course([...up, [0.4, 3, 3, 360], [0.25, 2, 3, 360], [0.6, 0, 3, 720], [0.8, -2, 3, 720]])).ids, ['matty', 'front flip']);
  // A Roll begun before the pass back under, and still turning there: both pay.
  assert.deepEqual(fly(course([...up, [0.4, 2.4, 3, 360], [0.72, 0, 3, 360, 360], [0.8, -2, 3, 360, 360]])).ids, ['matty', 'roll']);
  // Flown on forwards (the Front Flip is called), then back under it.
  assert.deepEqual(fly(course([...up, [0.5, 4.5, 5, 360], [0.4, 4.5, 3, 360], [0.8, 0, 3, 360], [0.5, -2, 3, 360]])).ids, ['front flip']);
  // Under the bar, up and over it with a Roll there, which waits for that
  // loop; then a Matty over the same bar.
  const roll = [[0, -1, 3, 0], [0.6, 3, 3, 0], [0.4, 3, 5.2, 0], [0.2, 2, 5.2, 0], [0.72, 1.95, 5.2, 0, 360], [0.3, 1.9, 5.2, 0, 360]];
  const after = (...p) => { const r = fly(course([...roll, ...p, [1.5, -3, 3, 360, 360]])); assert.deepEqual([...r.ids].sort(), ['matty', 'roll'], JSON.stringify(r.calls)); };
  after([0.36, 2.1, 5, 180, 360], [0.3, 3, 5, 360, 360], [0.3, 3, 3, 360, 360], [0.8, 0, 3, 360, 360]);
  // The same, still turning as it passes under.
  after([0.3, 2.1, 5, 180, 360], [0.2, 3, 5, 270, 360], [0.2, 3, 3, 320, 360], [0.4, 0, 3, 400, 360], [0.2, -1, 3, 360, 360]);
});

// A run on a board, the clip flown in it: its score.
function score(name, mode) {
  let now = 0;
  const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => now, runs: true });
  tr.setActive(true, 'bando');
  const S = samples(name);
  tr.resetDetector(S[0].s);
  assert.equal(tr.beginRun(runBoardKey('bando', '0a0b0c0d', 65, mode, 9), { core: 'bf' }), true);
  for (const { s, dt } of S) { now += dt; tr.step(s, dt); }
  return tr.endRun('end').score;
}

test('a slow or stalled flip pays what a clean one pays, no more', () => {
  const clean = score('back-clean', 'acro');
  assert.ok(clean > 0);
  for (const n of ['front-clean', 'front-stalled-over', 'back-slow-depot', 'back-slow-bando']) assert.equal(score(n, 'acro'), clean, n);
});

test('a run on an Angle board flies Angle\'s rules, on Acro and Horizon boards Acro\'s', () => {
  const rules = (mode, angleFlight) => {
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 0, runs: true });
    tr.setActive(true, 'bando');
    if (angleFlight != null) tr.setAngleFlight(angleFlight);
    if (mode) tr.beginRun(runBoardKey('bando', '0a0b0c0d', 65, mode, 9), { core: 'bf' });
    const S = samples('back-clean');
    tr.step(S[0].s, S[0].dt);
    return tr.detector().acro;
  };
  assert.deepEqual([rules('angle'), rules('acro'), rules('horizon')], [0, 1, 1]);
  assert.deepEqual([rules('angle', false), rules('acro', true)], [0, 1], 'in a run the board decides');
  assert.deepEqual([rules('', true), rules('', false), rules('')], [0, 1, 1], 'free flight: the mode flown');
});

// ---- Pauses, touches, waiting calls ----

test('two tricks 0.35 s apart are two tricks (0.65 s on Angle)', () => {
  const roll = [0.72, 500, 0, 0], flip = [0.72, 0, 500, 0], back = [0.72, 0, -500, 0], yaw = [0.76, 0, 0, 500];
  const names = new Map([[roll, 'roll'], [flip, 'front flip'], [back, 'back flip'], [yaw, 'yawspin']]);
  for (const a of names.keys()) for (const b of names.keys()) {
    const S = turns([a, [0.35, 0, 0, 0], b]), want = [names.get(a), names.get(b)];
    assert.deepEqual(fly(S).ids, want);
    assert.deepEqual(fly(S, { acro: 0 }).ids, want.slice(0, 1), 'Angle: the second lost, as it was');
    assert.deepEqual(fly(turns([a, [0.65, 0, 0, 0], b]), { acro: 0 }).ids, want);
  }
  assert.deepEqual([LOCKOUT_S, LOCKOUT_ACRO_S], [0.45, 0.15]);
});

test('a Roll or a Yaw Spin straight after a slow or stalled flip is called as well', () => {
  const slow = [[1.8, 0, 200, 0]], stop = [[0.225, 0, 400, 0], [0.2, 0, 0, 0], [0.675, 0, 400, 0]];
  for (const flip of [slow, stop]) for (const gap of [0.18, 0.22, 0.26, 0.32]) for (const [id, w] of [['roll', [0.72, 500, 0, 0]], ['yawspin', [0.72, 0, 0, 500]]]) {
    assert.deepEqual(fly(turns([...flip, [gap, 0, 0, 0], w])).ids, ['front flip', id], gap + ' s');
  }
});

// The samples with the floor (or a box's top) `clear` m below from `from` to
// `to` s, the core's contact flags `flags` there (null: a core without them).
const near = (S, from, to, clear, flags) => S.map((x) => ({ ...x, s: { ...x.s, contactFlags: flags === null ? null : x.t >= from && x.t < to ? flags : 0, clearance: x.t >= from && x.t < to ? clear : 10 } }));

test('only a real touch ends a trick: passing 5 cm over something does not', () => {
  const S = turns([[0.72, 0, 500, 0]]);
  const pass = fly(near(S, 0.8, 0.84, 0.05, 0));
  assert.deepEqual(pass.ids, ['front flip'], 'a close pass');
  assert.equal(pass.d.lastBump, 0, 'and no bump');
  for (const flag of [1, 2, 4]) assert.deepEqual(fly(near(S, 0.8, 0.84, 0.0, flag)).ids, [], 'touched halfway (flag ' + flag + '): the rest is no flip');
  assert.deepEqual(fly(near(S, 0.8, 0.84, 0.05, null)).ids, [], 'a core with no contact flags: the clearance');
  assert.deepEqual(fly(near(S, 0.8, 0.84, 0.05, 0), { acro: 0 }).ids, [], 'Angle, as it was');
  const late = fly(near(S, 1.19, 1.21, 0.0, 1));
  assert.deepEqual([late.ids, late.d.lastBump], [['front flip'], 1], 'touched at its end: a bumped flip');
});

test('a spin that touches the floor and turns on is one Yaw Spin', () => {
  // 380 degrees, a touch, 480 more: turning all the way.
  const S = near(turns([[860 / 700, 0, 0, 700]]), 0.5 + 380 / 700, 0.5 + 380 / 700 + 0.02, 0, 1);
  assert.deepEqual(fly(S).ids, ['yawspin']);
});

test('a trick waits for a loop that never got over its object 1.5 s at the most: the Bando back flip pops at 11.2 s, not 12.9', () => {
  const at = (acro) => fly(samples('back-then-front-stalled'), { acro }).calls[0];
  assert.equal(HOLD_ACRO_S, 1.5);
  assert.equal(at(0).id, 'back flip');
  assert.ok(Math.abs(at(0).t - 12.93) < 0.05, 'before: ' + at(0).t);
  assert.equal(at(1).id, 'back flip');
  assert.ok(Math.abs(at(1).t - 11.21) < 0.05, 'now: ' + at(1).t);
});

test('a trick flown and waiting for its call is paid before a crash, a respawn or a disarm; one still turning is not', () => {
  // The Bando back flip turns until 9.55 s, ends at 9.71 and then waits.
  const cut = (how, at, mode = 'acro') => {
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'bando');
    const S = samples('back-then-front-stalled').filter((x) => x.t < at);
    tr.resetDetector(S[0].s);
    tr.beginRun(runBoardKey('bando', '0a0b0c0d', 65, mode, 9), { core: 'bf' });
    for (const { s, dt } of S) tr.step(s, dt);
    if (how === 'crash') tr.noteCrash();
    else if (how === 'respawn') tr.noteReset();
    else if (how === 'disarm') tr.step({ ...S.at(-1).s, armed: false }, 0.004);
    return tr.runState() === 'done' ? tr.runResult().score : tr.endRun('end').score;
  };
  const flip = score('back-clean', 'acro');
  // The run's time falls while it waits, then the mode is switched.
  const late = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
  late.setActive(true, 'bando');
  const L = samples('back-then-front-stalled').filter((x) => x.t < 10.2);
  late.resetDetector(L[0].s);
  late.beginRun(runBoardKey('bando', '0a0b0c0d', 65, 'acro', 9), { core: 'bf' });
  late.step(null, 60 - (9.9 - L[0].t));
  for (const { s, dt } of L) late.step(s, dt);
  assert.equal(late.voidRun('mode'), false);
  assert.deepEqual([late.runResult().score, late.runResult().end], [flip, 'time'], 'the mode switched past the run\'s time');
  for (const how of ['crash', 'respawn', 'disarm', 'end']) {
    assert.equal(cut(how, 10.2), flip, how + ' while it waits');
    assert.equal(cut(how, 9.3), 0, how + ' in the middle of it');
    assert.equal(cut(how, 11.5), flip, how + ' after its call: paid once');
  }
});

// ---- Angle does not move ----

// Joined tricks and Cubes: moves flown one after another in open air,
// [axis r or p, degrees, deg/s], `gap` seconds between them (negative: the
// next begins before the last ends).
function moves(list, gap = 0, hold = 0) {
  const on = [];
  let t = 0;
  for (const [ax, g, rate] of list) { const T = Math.abs(g) / rate; on.push([ax, t, t + T, Math.sign(g) * rate]); t += T + gap; }
  const ph = [];
  for (let u = 0; u < t - gap; u += 0.004) {
    const w = { r: 0, p: 0 };
    for (const [ax, a, b, v] of on) if (u >= a && u < b) w[ax] += v;
    ph.push([0.004, w.r, w.p, 0]);
  }
  return turns([...ph, [0.004 + hold, 0, 0, 0]]);
}

test('a Cube: Bando 3.9 s is a Rubik\'s Cube, half a flip, a full roll upside down to upside down, the other half', () => {
  assert.deepEqual(fly(samples('cube-shape')).calls, [{ id: 'rubik', t: 3.91 }]);
  assert.deepEqual(fly(samples('cube-shape'), { acro: 0 }).ids, []);
  for (const gap of [-0.1, 0, 0.1, 0.3]) for (const s of [1, -1]) {
    assert.deepEqual(fly(moves([['p', 180 * s, 450], ['r', 360, 450], ['p', 180 * s, 450]], gap)).ids, ['rubik'], gap + ' s');
    assert.deepEqual(fly(moves([['r', 180 * s, 450], ['p', 360, 450], ['r', 180 * s, 450]], gap)).ids, ['cubik'], gap + ' s');
  }
  // A half roll straight after one does not undo it.
  assert.equal(fly(moves([['r', -180, 445], ['p', -360, 445], ['r', -180, 445], ['r', -195, 70]])).ids[0], 'cubik');
});

test('no Cube: a flip and a roll joined are two tricks, a lean before them is nothing', () => {
  for (const gap of [-0.1, 0, 0.1, 0.2, 0.35]) for (const s of [1, -1]) {
    const f = s > 0 ? 'front flip' : 'back flip';
    assert.deepEqual(fly(moves([['r', 360, 450], ['p', 360 * s, 450]], gap)).ids, ['roll', f], gap + ' s');
    assert.deepEqual(fly(moves([['p', 360 * s, 450], ['r', -360, 450]], gap)).ids, [f, 'roll'], gap + ' s');
  }
  assert.deepEqual(fly(moves([['r', 360, 450], ['p', 360, 450], ['r', 360, 450]])).ids, ['roll', 'front flip', 'roll']);
  // Angle: one Cubik's Rube, as before.
  assert.deepEqual(fly(moves([['r', 360, 450], ['p', 360, 450]]), { acro: 0 }).ids, ['cubik']);
  // Pitched 60 or 100 degrees first; the same way as the flip or the other.
  for (const lean of [60, -60, 100]) {
    const { ids } = fly(moves([['p', lean, 450], ['r', 360, 450], ['p', 360, 450]]));
    assert.ok(!ids.some((id) => /ubik/.test(id)), lean + ' degrees: ' + ids);
    assert.ok(ids.includes('roll') && ids.includes('front flip'), lean + ' degrees: ' + ids);
  }
  // Halves that turn opposite ways.
  assert.ok(!fly(moves([['p', 180, 450], ['r', 360, 450], ['p', -180, 450]])).ids.some((id) => /ubik/.test(id)));
});

test('the Bando pays outdoor points on Acro; Angle\'s Bando, and every other map, as before', () => {
  const pay = (map, mode, core, id) => {
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, map);
    assert.equal(tr.beginRun(runBoardKey(map, '0a0b0c0d', core === 'js' ? 85 : 65, mode, 9), { core }), true);
    return Math.round(tr._award(id, { dt: 1, obj: 1 }));
  };
  const want = { flip: [50, 75], roll: [50, 75], yawspin: [50, 75], sideloop: [200, 225], juicyflick: [200, 225], snapback: [200, 225], rubik: [325, 450], cubik: [350, 450], orbit: [75, 100] }, acroOnly = { flipinvert: [75, 100], rollinvert: [75, 100], knifeedge: [150, 150], uhuh: [325, 475], opentrippy: [250, 250], antimatty: [250, 275], ejectroll: [200, 225], mattytwister: [350, 375], powermatty: [300, 325], forani: [475, 500], jumprope: [100, 125], doubledutch: [300, 325] };
  for (const id of Object.keys(acroOnly)) {
    assert.equal(pay('bando', 'acro', 'bf', id), acroOnly[id][0], id + ' outdoors');
    assert.equal(pay('depot', 'acro', 'bf', id), acroOnly[id][1], id + ' indoors');
  }
  for (const id of Object.keys(want)) {
    assert.equal(pay('bando', 'acro', 'bf', id), want[id][0], id + ' at the Bando on Acro');
    assert.equal(pay('bando', 'angle', 'js', id), want[id][1], id + ' at the Bando on Angle');
    for (const map of ['depot', 'house', 'rig']) assert.equal(pay(map, 'acro', 'bf', id), want[id][1], id + ' at the ' + map);
  }
  assert.equal(pay('bando', 'angle', 'bf', 'yawspin'), 75);
  assert.deepEqual([pay('bando', 'acro', 'bf', 'immelmann'), pay('depot', 'acro', 'bf', 'immelmann')], [250, 275]);
  assert.deepEqual([pay('bando', 'acro', 'bf', 'barani'), pay('depot', 'acro', 'bf', 'barani'), pay('bando', 'angle', 'js', 'barani'), pay('bando', 'angle', 'bf', 'barani')], [400, 425, 800, 0], 'a Barani: twice a Matty Flip on Acro; Angle as it was');
  assert.equal(pay('bando', 'acro', 'bf', 'matty'), 200);
});

test('two joined tricks pay as two, in order, each shown; one flip or roll flown on is still one', () => {
  const run = (list) => {
    let now = 0;
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => now, runs: true }), S = moves(list), pops = [];
    tr.setActive(true, 'depot');
    tr.resetDetector(S[0].s);
    assert.equal(tr.beginRun(runBoardKey('depot', '0a0b0c0d', 65, 'acro', 9), { core: 'bf' }), true);
    for (let k = 0; k < S.length + 750; k++) {
      const { s, dt } = S[Math.min(k, S.length - 1)];
      now += dt; tr.step(s, dt); tr.frame();
      if (tr.popText() && pops[pops.length - 1] !== tr.popText()) pops.push(tr.popText());
    }
    return { pops, score: tr.endRun('end').score };
  };
  const both = run([['r', 360, 450], ['p', 360, 450]]), roll = run([['r', 360, 450]]), flip = run([['p', 360, 450]]);
  assert.deepEqual(both.pops, ['Roll', 'Front Flip']);
  assert.deepEqual([roll.pops, flip.pops], [['Roll'], ['Front Flip']]);
  assert.ok(both.score >= roll.score + flip.score && both.score < 250, 'two tricks and their combo, not a Cube: ' + both.score);
  assert.deepEqual(fly(moves([['p', 720, 450]])).ids, ['front flip']);
  assert.deepEqual(fly(moves([['r', 720, 450]])).ids, ['roll']);
  assert.deepEqual(fly(moves([['p', -360, 450], ['p', 360, 450]])).ids, ['back flip', 'front flip'], 'one way, then the other');
});

test('a Roll\'s rate is its fastest 300 degrees: a soft finish does not lose it, and a banked turn after it does not count', () => {
  assert.deepEqual(fly(samples('roll-soft')).ids.filter((id) => id === 'roll'), ['roll'], 'Bando 19.3 s, 243 deg/s to its end');
  assert.deepEqual(fly(samples('roll-soft-bank')).ids, ['roll'], 'Bando 41.6 s, a banked turn of 140 degrees after it');
  assert.deepEqual(fly(samples('roll-soft-loop')).ids, ['roll'], 'Playground 43.6 s');
  for (const n of ['roll-soft', 'roll-soft-bank', 'roll-soft-loop']) assert.ok(!fly(samples(n), { acro: 0 }).ids.includes('roll'), n + ' on Angle');
  // 270 degrees fast and 90 slow; 360 at 200 deg/s all the way is no Roll.
  assert.deepEqual(fly(moves([['r', 290, 500], ['r', 70, 70]])).ids, ['roll']);
  assert.deepEqual(fly(moves([['r', 360, 200]])).ids, []);
  assert.deepEqual(fly(moves([['r', 360, 265]])).ids, ['roll']);
});

test('a tree is one object: two Mattys under Bando\'s dead tree, in under one branch and out under another', () => {
  const { calls } = fly(samples('matty-tree'));
  assert.deepEqual(calls.filter((c) => c.id === 'matty').map((c) => c.t.toFixed(1)), ['15.2', '17.9'], 'Bando 15.3 and 18.8 s');
  assert.ok(!calls.some((c) => c.id === 'front flip'));
});

test('only trees merge: on every map, Bando\'s dead tree and nothing else', async () => {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
  const had = globalThis.document;
  if (!had) globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const THREE = await import('../vendor/three.module.min.js');
    const { MAP_IDS, buildMap } = await import('../sim-maps.js');
    const found = [];
    for (const id of MAP_IDS) {
      const cols = buildMap(THREE, id).colliders;
      for (const t of treesOf(simBoxes(cols, 3.5, null), cols.length)) found.push([id, t.mem.length, ...t.box.map((v) => +v.toFixed(2))]);
    }
    assert.deepEqual(found, [['bando', 13, -12.56, 4.98, 1.5, -11.22, 6.06, 5.8]]);
  } finally { if (!had) delete globalThis.document; }
  // A trunk with three limbs is one; with two (a cactus), beside a wall it
  // touches, or with a limb that reaches the floor (a frame), none.
  const trunk = [-0.2, -0.2, 0, 0.2, 0.2, 3], limbs = [[0.2, -0.1, 1.5, 0.6, 0.1, 1.7], [-0.6, -0.1, 1.5, -0.2, 0.1, 1.7], [-0.1, 0.2, 2, 0.1, 0.6, 2.2]];
  const trees = (...b) => treesOf(Float64Array.from(b.flat()), b.length).length;
  assert.equal(trees(trunk, ...limbs), 1);
  assert.equal(trees(trunk, limbs[0], limbs[1]), 0);
  assert.equal(trees(trunk, ...limbs, [0.6, -2, 0, 0.8, 2, 3]), 0);
  assert.equal(trees(trunk, ...limbs, [0.6, -0.1, 0, 0.8, 0.1, 1.6]), 0);
});

test('a slow back flip flown straight into a Matty is paid, and the Matty too', () => {
  const at = (n) => fly(samples(n)).calls.map((c) => c.id + ' ' + c.t.toFixed(1));
  assert.deepEqual(at('matty-slow-drift'), ['back flip 11.2', 'matty 12.0'], 'Depot 8.0 s');
  assert.deepEqual(at('matty-bars'), ['back flip 17.9', 'matty 17.9'], 'Playground 14.0 s');
  const { calls } = fly(samples('front-late-then-roll'));
  assert.deepEqual(calls.map((c) => c.id), ['segflip', 'roll'], 'Playground 8.0 and 11.0 s: a stalled Front Flip that levelled out late, then a Roll');
});

// Every clip, and runs of turns, pauses, close passes, touches, crashes and
// respawns, on an Angle board: the calls (id, seconds) and the run's score.
// The numbers are main's before the Acro rules (fe53bd0's sim-tricks.js run
// on this same list), so an Acro rule that leaks into Angle shows here (a merged
// Matty and a waiting trick's pay have tests of their own).
function angleFlights(T) {
  const rand = ((a) => () => { a = (a * 48271) % 2147483647; return a / 2147483647; })(20261223);
  const out = [];
  const run = (name, S, mark = {}) => {
    const tr = T.createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'bando');
    tr.resetDetector(S[0].s);
    tr.beginRun('f.bando.0a0b0c0d.65.angle.p9.s1', { core: 'bf' });
    const calls = [];
    S.forEach(({ s, dt, t }, i) => {
      if (mark[i]) tr[mark[i]]();
      const ev = tr.step(s, dt);
      if (ev) calls.push(ev + ' ' + t.toFixed(1));
    });
    if (tr.runState() === 'running') tr.endRun('end');
    out.push([name, calls.join(', '), Math.round(tr.runResult().score)]);
  };
  for (const c of CLIPS) run(c.name, samples(c.name));
  const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 0; k < 24; k++) {
    const ph = [];
    for (let j = 0; j < 6; j++) {
      const ax = AX[Math.floor(rand() * 3)], dir = rand() < 0.5 ? -1 : 1, rate = [180, 400, 600][Math.floor(rand() * 3)];
      const deg = [180, 370, 370, 740][Math.floor(rand() * 4)];
      ph.push([deg / rate, ...ax.map((v) => v * dir * rate)], [0.1 + 0.1 * Math.floor(rand() * 8), 0, 0, 0]);
    }
    let S = turns(ph);
    const at = 1 + rand() * 4;
    if (k % 3 === 1) S = near(S, at, at + 0.03, 0.05, 0);
    if (k % 3 === 2) S = near(S, at, at + 0.03, 0, 1);
    run('turns ' + k, S, k % 4 === 3 ? { [Math.floor(at / 0.004)]: k % 8 === 3 ? 'noteCrash' : 'noteReset' } : {});
  }
  return out;
}

const ANGLE_BEFORE = [
  ['front-clean', 'flip 12.9', 0],
  ['barani-shape-depot', '', 0],
  ['back-slow-depot', '', 0],
  ['matty-real', 'matty 28.3', 0],
  ['back-clean', 'flip 45.2', 0],
  ['front-stalled-over', 'matty 48.0', 0],
  ['cube-shape', '', 0],
  ['back-then-front-stalled', 'flip 12.9, flip 13.4', 0],
  ['barani-shape-bando', '', 0],
  ['back-slow-bando', '', 0],
  ['matty-slow-drift', 'flip 11.5', 50],
  ['matty-wall', '', 0],
  ['matty-window', '', 0],
  ['front-stalled-open', '', 0],
  ['matty-slide', '', 0],
  ['matty-bars', '', 50],
  ['matty-three', 'matty 37.9', 0],
  ['matty-slide-2', '', 0],
  ['front-over-slide', 'flip 56.4', 54],
  ['matty-tilted', '', 0],
  ['matty-into-rail', '', 0],
  ['front-short-of-rim', 'matty 32.3', 0],
  ['matty-into-wall', '', 0],
  ['matty-tree', '', 0],
  ['roll-soft', '', 0],
  ['roll-soft-bank', '', 0],
  ['roll-soft-loop', '', 0],
  ['front-late-then-roll', 'roll 12.6', 0],
  ['loops-round-nothing', '', 0],
  ['loop-round-beam', '', 0],
  ['half-matty-1', '', 0],
  ['half-matty-2', '', 0],
  ['half-matty-3', '', 0],
  ['half-matty-4', '', 0],
  ['stalled-roll-then-bank', '', 50],
  ['back-over-roof', 'powerloop 36.1', 0],
  ['cube-paused', '', 0],
  ['immelmann-short-roll', 'snapback 30.1', 0],
  ['wall-tumble-flip', 'matty 9.6', 0],
  ['wall-tumble-juicy', '', 0],
  ['dive-rep', 'dive 2.9, disarm 4.0, disarm 4.8, land 5.0', 50],
  ['sudden-stop', 'juicyflick 23.1, disarm 23.8, disarm 25.3, land 25.5', 0],
  ['half-matty-truss', '', 0],
  ['Matty Twister 1', 'rubik 5.1', 0],
  ['Matty Twister 1 (bad)', 'rubik 5.2', 0],
  ['Matty Twister 2', 'rubik 15.2', 0],
  ['Matty Twister 2 (bad)', '', 0],
  ['Matty Twister 3', 'rubik 6.7', 0],
  ['Matty Twister 4', 'rubik 10.4', 0],
  ['Matty Twister 3 (bad)', '', 0],
  ['Matty Twister 5', 'cubik 8.3', 0],
  ['Forani 1', 'flip 17.7', 0],
  ['Forani 2', 'flip 4.6', 0],
  ['Forani 3', 'flip 8.0', 0],
  ['Forani 1 (bad)', '', 0],
  ['Forani 4', 'flip 6.9', 0],
  ['Forani 5', '', 0],
  ['Anti Matty 1', 'flip 14.2', 0],
  ['Anti Matty 2', 'flip 7.3', 0],
  ['Anti Matty 3', 'flip 5.3', 0],
  ['Anti Matty 4', 'flip 4.7', 0],
  ['Anti Matty 1 (bad)', 'flip 4.7', 0],
  ['Anti Matty 5', 'flip 8.2', 0],
  ['Jump Rope 1 (bad)', '', 0],
  ['Jump Rope 1', '', 0],
  ['Jump Rope 2', '', 0],
  ['Jump Rope 2 (bad)', '', 0],
  ['Jump Rope 3', '', 0],
  ['Jump Rope 3 (bad)', '', 0],
  ['Jump Rope 4', '', 0],
  ['Jump Rope 5', '', 0],
  ['Eject Roll 1', '', 0],
  ['Eject Roll 1 (bad)', '', 0],
  ['Eject Roll 2', 'roll 7.7', 0],
  ['Eject Roll 2 (bad)', 'disarm 10.5', 0],
  ['Eject Roll 3', '', 0],
  ['Eject Roll 4', '', 0],
  ['Eject Roll 5', 'roll 6.7', 0],
  ['Power Matty 1', 'flip 7.0', 0],
  ['Power Matty 1 (bad)', 'flip 8.8', 0],
  ['Power Matty 2 (bad)', 'flip 9.1', 0],
  ['Power Matty 3 (bad)', 'flip 8.4', 0],
  ['Power Matty 2', 'flip 6.7', 0],
  ['Power Matty 3', 'flip 10.1', 0],
  ['Power Matty 4', 'flip 6.9', 0],
  ['Power Matty 4 (bad)', 'flip 12.0', 0],
  ['Power Matty 5', 'flip 7.5', 0],
  ['Double Dutch 1 (bad)', 'sideloop 12.0', 0],
  ['Double Dutch 2 (bad)', 'roll 8.9', 0],
  ['Double Dutch 3 (bad)', 'roll 6.6', 0],
  ['Double Dutch 1', 'roll 9.3', 0],
  ['Double Dutch 2', 'sideloop 9.6', 0],
  ['Double Dutch 3', '', 0],
  ['Double Dutch 4 (bad)', 'sideloop 11.2', 0],
  ['Double Dutch 5 (bad)', 'sideloop 9.6', 0],
  ['Double Dutch 6 (bad)', 'roll 7.8', 0],
  ['Double Dutch 4', 'sideloop 8.5', 0],
  ['Double Dutch 5', 'roll 8.6', 0],
  ['run 0827', 'roll 5.5, flip 10.2, roll 14.4, disarm 17.0, disarm 18.2, land 18.4, flip 28.6, flip 34.4, flip 40.6, splits 44.7, flip 50.4, flip 59.5', 0],
  ['run 0841', 'flip 7.8, disarm 13.1, disarm 14.2, land 14.4, flip 32.5, matty 35.6, flip 39.8, flip 51.1', 0],
  ['run 0842', 'flip 8.1, sideloop 18.5, matty 32.7, flip 34.2, splits 37.8, flip 43.0, sideloop 50.3, splits 57.9', 50],
  ['run 0843', 'rubik 6.0, rubik 12.4, rubik 18.4, splits 21.5, roll 27.3, flip 33.1, disarm 47.0, land 47.6, disarm 55.8, disarm 56.6, land 56.9', 185],
  ['Forani, yawed 261', 'flip 6.5', 0],
  ["Rubik's Cube 1 (bad)", 'rubik 6.4', 0],
  ["Rubik's Cube 1", 'rubik 7.4', 0],
  ["Rubik's Cube 2 (bad)", 'roll 14.6', 0],
  ["Rubik's Cube 2", 'rubik 4.0', 0],
  ["Rubik's Cube 3 (bad)", 'rubik 11.4', 0],
  ["Rubik's Cube 3", 'rubik 4.9', 0],
  ["Rubik's Cube 4", 'rubik 7.0', 0],
  ["Rubik's Cube 5", 'rubik 7.0', 0],
  ['Ham Spin 1', 'ham 6.6', 0],
  ['Ham Spin 2', 'ham 10.5', 0],
  ['Ham Spin 3', '', 0],
  ['Ham Spin 4', 'ham 10.8', 0],
  ['Ham Spin 5', 'ham 8.8, flip 11.2', 0],
  ['run 1416', 'flip 9.8, flip 21.2, rubik 26.4, splits 31.4, immelmann 39.3, disarm 46.0, land 46.1, roll 57.3', 125],
  ['run 1417', 'sideloop 31.5, disarm 32.5, disarm 33.7, land 33.9, flip 43.3, splits 56.4', 90],
  ['loop-floated-house', 'powerloop 28.0', 0],
  ['loop-floated-playground', 'powerloop 40.9', 50],
  ['crash-no-splits', 'splits 45.7, disarm 46.6', 0],
  ['orbit-then-power', 'orbit 12.4', 0],
  ['turns 0', 'yawspin 5.7, roll 6.8, roll 8.5, yawspin 14.5', 75],
  ['turns 1', 'roll 1.3, flip 2.4, ham 8.9, ham 11.7', 0],
  ['turns 2', 'flip 2.5, roll 3.8', 0],
  ['turns 3', 'ham 8.1, roll 10.1', 0],
  ['turns 4', 'flip 6.6', 0],
  ['turns 5', 'yawspin 8.7', 75],
  ['turns 6', 'flip 2.5, yawspin 4.1, yawspin 5.3, yawspin 11.3', 75],
  ['turns 7', 'yawspin 5.0, yawspin 9.3', 0],
  ['turns 8', 'yawspin 1.9, flip 5.9, roll 7.2, roll 13.6', 75],
  ['turns 9', 'yawspin 3.0, roll 7.4', 75],
  ['turns 10', 'flip 1.6, yawspin 3.3, roll 7.8', 75],
  ['turns 11', 'yawspin 4.7, yawspin 6.5, roll 8.9, roll 10.2', 75],
  ['turns 12', 'yawspin 1.9, yawspin 4.3, yawspin 6.7, roll 7.8', 75],
  ['turns 13', 'roll 1.3, flip 4.2, roll 6.0, flip 8.4', 0],
  ['turns 14', 'flip 1.3, cubik 3.7', 0],
  ['turns 15', 'ham 7.7', 0],
  ['turns 16', 'yawspin 6.8, flip 8.2, flip 9.9, flip 11.9', 75],
  ['turns 17', 'juicyflick 1.6, yawspin 6.2, yawspin 14.8', 75],
  ['turns 18', 'flip 3.9, yawspin 6.0, yawspin 9.2', 75],
  ['turns 19', 'flip 5.4, flip 9.2', 0],
  ['turns 20', 'flip 1.6, flip 3.0, roll 6.5, roll 9.0, roll 10.1', 0],
  ['turns 21', 'flip 1.6, roll 5.2, flip 6.9, flip 9.4', 0],
  ['turns 22', 'yawspin 1.6, roll 3.0', 75],
  ['turns 23', 'ham 1.9, flip 6.9', 0],
];

test('Angle does not move: the same calls and scores as before the Acro rules', () => {
  const now = angleFlights({ createTricks }), elsewhere = hasPrivate() ? [] : ['loop-floated-house', 'loop-floated-playground', 'crash-no-splits', 'orbit-then-power'];
  assert.ok(ANGLE_BEFORE.filter((x) => x[2] > 0).length >= 5, 'flights that score');
  assert.deepEqual(now, ANGLE_BEFORE.filter((x) => !elsewhere.includes(x[0])));
});

test('a Yaw Spin waiting when an Angle run crashes is still lost there, as before; on Acro it is paid', () => {
  const crash = (mode) => {
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'bando');
    tr.beginRun(runBoardKey('bando', '0a0b0c0d', 65, mode, 9), { core: 'bf' });
    const S = samples('back-clean');
    for (const { s, dt } of S.slice(0, 20)) tr.step(s, dt);
    const d = tr.detector();
    d.held = { id: 'yawspin', why: '', dir: 1, loops: 0, pole: 0, obj: 0, gapBack: 0, sloppy: 0, bump: 0, merge: null, cont: 0, at: d.clock };
    tr.noteCrash();
    return tr.endRun('end').score;
  };
  assert.equal(crash('angle'), 0);
  assert.ok(crash('acro') > 0);
});

test('Angle keeps its own Matty, by the flip alone; Acro never calls one from a split segment', () => {
  const merged = (acro) => {
    const S = samples('front-stalled-over'), d = makeDetector();
    d.acro = 0;
    resetDetector(d, S[0].s);
    for (const { s, dt } of S) {
      const live = d.live;
      stepDetector(d, s, dt);
      if (live && !d.live && d.lastId === 'matty') break;
    }
    assert.equal(d.lastId, 'matty');
    d.acro = acro;
    const one = d.chainSegs[d.chainSegs.length - 1];
    d.chainSegs = [one, { ...one, row: one.row + 40 }];
    const m = mergeFeat(d);
    return m && m.id;
  };
  assert.equal(merged(0), 'matty');
  assert.notEqual(merged(1), 'matty');
});

// A scripted path (m; turns in degrees a second, one stretch after another):
// [seconds, roll, pitch, yaw, forward m/s, up m/s, sideways m/s].
function scripted(list, { x = 0, z = 3, cols = null, acro = 1, angleOf = null, each = null, seen = null } = {}) {
  let clock = 0;
  const dt = 0.004, D = Math.PI / 180, W = 3.5, d = makeDetector(), out = [], ease = eased();
  let q = [0, 0, 0, 1], y = 0, first = 1;
  const push = (e) => { if (e && TRICK_BY_ID[e] && seen) seen(d, e); if (e && TRICK_BY_ID[e]) out.push(e === 'flip' ? (d.lastDir > 0 ? 'front' : 'back') : e); };
  for (const [t, r, p, w, vx, vz, vy = 0] of [...list, [5, 0, 0, 0, 2, 0]]) {
    for (let i = 0; i < Math.round(t / dt); i++) {
      const o = [r * D, p * D, w * D], n = Math.hypot(...o) * dt, k = n > 0 ? Math.sin(n / 2) / n * dt : 0;
      const [a, b, c, e] = [o[0] * k, o[1] * k, o[2] * k, Math.cos(n / 2)];
      q = [q[3] * a + q[0] * e + q[1] * c - q[2] * b, q[3] * b - q[0] * c + q[1] * e + q[2] * a, q[3] * c + q[0] * b - q[1] * a + q[2] * e, q[3] * e - q[0] * a - q[1] * b - q[2] * c];
      x += vx * dt; y += vy * dt; z += vz * dt;
      const s = {
        qx: q[0], qy: q[1], qz: q[2], qw: q[3], ox: o[0], oy: o[1], oz: o[2], wx: -y * W, wy: z * W, wz: -x * W, alt: z,
        ...ease(vx, vy, vz), clearance: 3, contactFlags: 0, armed: true, throttle: 0.4, ws: W, colliders: cols, gaps: null,
      };
      clock += dt;
      if (each) each(s, clock);
      if (first) { resetDetector(d, s); d.acro = acro; first = 0; }
      push(stepDetector(d, s, dt));
    }
  }
  for (let e = takeWaiting(d); e; e = takeWaiting(d)) push(e);
  return out;
}
const slab = (x0, y0, z0, x1, y1, z1) => ({ min: { x: -y1 * 3.5, y: z0 * 3.5, z: -x1 * 3.5 }, max: { x: -y0 * 3.5, y: z1 * 3.5, z: -x0 * 3.5 } });

test('one roll is paid once: a Roll done before the way over the bar is not a Side Loop as well', () => {
  const way = [[0.5, 0, 0, 0, 2, 0], [0.6, 600, 0, 0, -0.6, 0.6], [0.25, 0, 0, 0, -1, 2], [0.25, 0, 0, 0, 2.6, 3.5], [0.2, 0, 0, 0, -0.5, 0], [0.5, 0, 0, 0, -3, -1], [0.4, 0, 0, 0, 0, -4], [0.5, 0, 0, 0, 3, 0]];
  assert.deepEqual(scripted(way, { x: 0.2, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }), ['roll']);
});

test('a roll between two shelves, or out over an edge and back, goes round nothing: a Roll', () => {
  for (const gap of [0.5, 0.7, 0.9]) {
    const shelf = (z) => slab(-6, -0.5, z, 6, 0.5, z + 0.05);
    assert.deepEqual(scripted([[1.5, 0, 0, 0, 5, 0], [0.55, 655, 0, 0, 5, 0], [1.5, 0, 0, 0, 5, 0]], { x: -9, z: 4.3, cols: [shelf(4.3 - gap / 2), shelf(4.3 + gap / 2)] }), ['roll'], gap + ' m');
  }
  // Out past the edge of a deck, up, in over it, out and down, back in under.
  const edge = [[0.4, 0, 0, 0, 2.5, 0], [0.3, 300, 0, 0, 2, 2.4], [0.2, 300, 0, 0, 0, 3.5], [0.2, 300, 0, 0, -4, 0], [0.2, 300, 0, 0, 4, 0], [0.3, 300, 0, 0, 0, -5], [0.4, 0, 0, 0, -3, 0]];
  assert.ok(!scripted(edge, { x: -1, z: 4.5, cols: [slab(-6, -3, 5, 0, 3, 5.3)] }).includes('sideloop'));
});

test('a loop round nothing is a Roll, however slow its roll; round an object it is the Side Loop alone', () => {
  assert.deepEqual(fly(samples('loops-round-nothing')).ids, ['roll', 'roll'], 'Depot 31.4 and 35.8 s, 158 and 177 deg/s');
  assert.deepEqual(fly(samples('loops-round-nothing'), { acro: 0 }).ids, []);
  assert.deepEqual(fly(samples('loop-round-beam')).ids, ['sideloop'], 'Depot 8.9 s');
  assert.deepEqual(fly(samples('stalled-roll-then-bank')).ids, ['segroll'], 'a roll held upside down, then a banked turn: no loop');
  // Out one way, up, over, down and back: 360 degrees at 180 deg/s.
  const loop = (k) => [[0.5, 0, 0, 0, 2, 0], ...[[5, 2], [0, 4], [-7, 0], [0, -4], [4, -2]].map(([y, z]) => [0.4, 180, 0, 0, 2, z * k, y * k]), [0.5, 0, 0, 0, 2, 0]];
  assert.deepEqual(scripted(loop(1)), ['roll']);
  assert.deepEqual(scripted(loop(0.2)), [], 'too narrow: a slow roll');
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 2, 0], [2, 180, 0, 0, 2, 0], [0.5, 0, 0, 0, 2, 0]]), [], 'a slow roll flown straight on');
});

test('a loop Roll takes nothing from what is round it: a Side Loop just over 300 degrees, the flip flown straight on', () => {
  // Round a slab at 150 deg/s, then the last few degrees slowly.
  const side = (deg, more, late) => {
    const T = deg / 150, l = [[0.5, 0, 0, 0, 0, 0, 1.5]];
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 6 * Math.PI; l.push([T / 12, -150, 0, 0, 0, (Math.sin(a) * 1.8 * Math.PI - 1) / T, Math.cos(a) * 2.75 * Math.PI / T]); }
    return scripted([...l, [late, -more / late, 0, 0, 0, -0.3, -0.3], [1.2, 0, 0, 0, 0, 0, -2]], { cols: [slab(-3, 0.2, 3.5, 3, 1, 3.7)] });
  };
  for (const [deg, more, late] of [[302, 15, 0.5], [302, 20, 0.8], [305, 30, 1.3], [320, 20, 0.5]]) assert.deepEqual(side(deg, more, late), ['sideloop'], 'one loop, one trick: ' + deg + ' and ' + more + ' in ' + late + ' s');
  const loop = (sg) => [[5, 2], [0, 4], [-7, 0], [0, -4], [4, -2]].map(([y, z]) => [0.4, 180 * sg, 0, 0, 2, z, y * -sg]);
  for (const [p, name] of [[-400, 'back'], [400, 'front']]) assert.deepEqual(scripted([[0.4, 0, 0, 0, 2, 0], ...loop(-1), ...loop(1), [0.9, 0, p, 0, 2, 0]]).at(-1), name, 'past the segment cap');
  // Drops as it turns, and never climbs: a slow roll.
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 2, 0], ...[[3, 0], [2, -1], [-2, -4], [-3, -8], [0, -9]].map(([y, z]) => [0.4, 180, 0, 0, 2, z, y])]), []);
});

test('the Half Matty of the owner\'s correction: half a roll, half a flip forwards, out backwards under an object', () => {
  for (const [n, at] of [[1, 5.03], [2, 30.51], [3, 45.07], [4, 53.86]]) {
    const { calls } = fly(samples('half-matty-' + n));
    assert.deepEqual(calls.filter((c) => c.id === 'halfmatty').map((c) => c.t), [at], 'Depot, attempt ' + n);
    assert.ok(!fly(samples('half-matty-' + n), { acro: 0 }).ids.includes('halfmatty'), 'Angle, attempt ' + n);
  }
  const bar = { x: 0, z: 3, cols: [slab(1.5, -3, 3.6, 4, 3, 3.8)] };
  const way = ({ roll = 180, stop = 0.1, pitch = 180, rate = 450, out = 4 } = {}) => [
    [0.4, 0, 0, 0, 1, 0], [Math.abs(roll) / 450, 450 * Math.sign(roll), 0, 0, 1, 0], [stop, 0, 0, 0, 1, 0],
    [Math.abs(pitch) / rate, 0, rate * Math.sign(pitch), 0, 0.2, 0], [1, 0, 0, 0, out, 0]];
  for (const roll of [180, -180, 150, 210]) assert.deepEqual(scripted(way({ roll }), bar), ['halfmatty'], roll + ' degrees of roll');
  for (const rate of [90, 120, 250, 900]) assert.deepEqual(scripted(way({ rate }), bar), ['halfmatty'], 'the flip at ' + rate + ' deg/s');
  for (const stop of [0, 0.3, 1]) assert.deepEqual(scripted(way({ stop }), bar), ['halfmatty'], stop + ' s upside down');
  const none = (o, b, why) => assert.ok(!scripted(way(o), b).includes('halfmatty'), why);
  none({}, { ...bar, cols: null }, 'under nothing');
  none({ out: -4 }, { ...bar, cols: [slab(-4, -3, 3.6, -0.5, 3, 3.8)] }, 'out nose first');
  none({ roll: 540 }, bar, 'the end of a roll and a half');
  none({ roll: 360 }, bar, 'a whole roll');
  none({ pitch: -180 }, bar, 'pulled, not pushed: a Split-S');
  none({ pitch: 360 }, bar, 'a whole flip');
  // Clear air over it, 1.5 m or more: with less it is a roof's, and a slab as big as a roof is one.
  const under = (above, o = bar) => scripted(way(), { ...o, cols: [...o.cols, slab(-20, -20, 3.8 + above, 20, 20, 4 + above)] });
  assert.deepEqual([under(1.6), under(1.4), under(0.3)].map((c) => c.includes('halfmatty')), [true, false, false]);
  none({}, { ...bar, cols: [slab(1.5, -20, 3.6, 20, 20, 3.8)] }, 'under a roof');
  none({}, { ...bar, cols: [slab(1.5, -20, 3.6, 8, 0, 3.8), slab(8, -20, 3.6, 20, 0, 3.8), slab(1.5, 0, 3.6, 20, 20, 3.8)] }, 'under a roof of three slabs');
  // Begun under a beam already: it counts all the same.
  assert.ok(scripted(way(), { ...bar, cols: [slab(0.3, -3, 3.6, 0.6, 3, 3.8), ...bar.cols] }).includes('halfmatty'), 'begun under a beam');
  // What stands on a roof is no object of its own.
  none({}, { ...bar, cols: [slab(-20, -20, 3.6, 20, 20, 3.8), slab(1.5, -3, 3.8, 4, 3, 5)] }, 'a crate on the roof');
  // The Depot's roof truss, 0.96 m of air over it (24.6 s): none.
  assert.deepEqual(fly(samples('half-matty-truss')).ids, []);
  // A crate on it is part of it: the clear air is counted from its top.
  const crate = slab(1.5, -3, 3.8, 4, 3, 4.6);
  assert.deepEqual([6.2, 6].map((z) => scripted(way(), { ...bar, cols: [...bar.cols, crate, slab(-20, -20, z, 20, 20, z + 0.2)] }).includes('halfmatty')), [true, false]);
  // Under a deck, from its edge on: called when the push ends, so a whole flip and a Cube keep their names.
  const deck = (list, z = 5.5) => scripted(list, { cols: [slab(0.6, -5, z, 15, 5, z + 0.2)] });
  assert.deepEqual(deck([[0.5, 0, 0, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [0.1, 0, 0, 0, 1, 0], [0.6, 0, 600, 0, 1, 0], [1, 0, 0, 0, 1, 0]]), ['front']);
  assert.deepEqual(deck([[0.5, 0, 0, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [0.8, 0, 450, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [1, 0, 0, 0, 1, 0]]), ['cubik']);
  assert.deepEqual(deck([[0.5, 0, 0, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [0.4, 0, 450, 0, 1, 0], [1, 0, 0, 0, 1, 0]]), ['halfmatty']);
  // A touch before the push is over: none, nor the flip it was part of (after it, the call is made).
  const push = (deg, at) => scripted([[0.5, 0, 0, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [deg / 600, 0, 600, 0, 1, 0], [1, 0, 0, 0, 1, 0]], { cols: [slab(0.6, -5, 5.5, 15, 5, 5.7)], each: (s, t) => { if (Math.abs(t - at) < 0.003) s.contactFlags = 1; } });
  assert.deepEqual(push(360, 0.9 + 200 / 600), []);
  assert.deepEqual(push(180, 1.6), ['halfmatty']);
  // A slow roll and a half stays none however long it then flies backwards under it.
  for (const rate of [120, 200, 240]) assert.deepEqual(deck([[0.5, 0, 0, 0, 1, 0], [540 / rate, rate, 0, 0, 1, 0], [0.4, 0, 450, 0, 1, 0], [3.5, 0, 0, 0, 1, 0]]), [], '540 at ' + rate);
  // The half roll made nose down, on the way round a flip: not one either (the Half Mavvy's).
  assert.ok(!scripted([[0.4, 0, 0, 0, 1, 0], [0.2, 0, 450, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [0.6, 0, 450, 0, 0.2, 0], [1, 0, 0, 0, 4, 0]], bar).includes('halfmatty'), 'rolled nose down');
});

// The owner's reps of a trick, 2026-12-28: what each is called, in order.
const reps = (trick, n, bad) => Array.from({ length: n }, (_, i) => fly(samples(trick + ' ' + (i + 1) + (bad ? ' (bad)' : ''))).ids);

test('a back flip over an object, then out backwards under it, is an Anti Matty and no Powerloop', () => {
  assert.deepEqual(reps('Anti Matty', 5), [['antimatty'], ['back flip'], ['antimatty'], ['antimatty'], ['antimatty']], 'the second touched the floor before it was back under');
  assert.deepEqual(reps('Anti Matty', 1, true), [['back flip']], 'hit the floor on the way');
  assert.deepEqual(fly(samples('back-over-roof')).ids, ['antimatty'], 'Depot 32-35 s, back under the roof backwards at 4.9 m/s');
  assert.deepEqual(fly(samples('back-over-roof'), { acro: 0 }).ids, ['powerloop'], 'Angle as before');
});

test('a back flip round an object pays once, by its way out: nose first a Powerloop, backwards an Anti Matty', () => {
  // Under a bar, up behind it, a back flip as it falls back under it hardly moving forwards, and out at v.
  const loop = (lean, q) => [[0.35, 0, 0, 0, -6.4, 4.7], [0.3, 0, 0, 0, 3.7, 0.1], [0.69, 0, -(360 + lean) / 0.69, 0, q, -3.3]];
  const flown = (list, v, at) => scripted([[0.7, 0, 0, 0, 3.3, 0], ...list, [0.8, 0, 0, 0, v, 0]], { z: 2.9, cols: [slab(1, -3, 3.6, 2.4, 3, 3.8)], each: (s, t) => { if (t >= at && t < at + 0.02) s.contactFlags = 1; } }).filter((id) => id !== 'prox');
  for (const lean of [21, 40, 55]) {
    assert.deepEqual(flown(loop(lean, 0.69), -4.4), ['antimatty'], lean + ' past level, out backwards');
    assert.deepEqual(flown(loop(lean, 0.69), 4.4), ['powerloop'], lean + ' past level, out nose first');
  }
  // A touch just after the pass, as the Anti Matty waits for its call: still one pay.
  for (const at of [2.05, 2.1, 2.15, 2.2, 2.24, 2.3]) assert.equal(flown(loop(40, 0.69), -4.4, at).length, 1, 'touched at ' + at);
  // Over a lower shelf as it passes under the bar: the same back flip, one pay.
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 3.2, 0], [0.264, 0, 0, 0, 9.71, 0.934], [0.372, 0, -154.5, 0, 0.029, 4.654], [0.372, 0, -296.9, 0, -9.555, 0.884], [0.372, 0, -157.4, 0, 0.239, -5.202], [0.372, 0, -434.5, 0, 3.707, -4.347], [0.5, 0, 0, 0, -4.302, 0.26]],
    { x: -0.237, z: 2.837, cols: [slab(1, -3, 3.6, 3.002, 3, 3.8), slab(-0.258, -3, 2.056, 1.144, 3, 2.206)] }).filter((id) => id !== 'prox'), ['antimatty']);
  // A Powerloop flown before it is another loop, and stays.
  assert.deepEqual(flown([...loop(-40, 1.6), [0.1, 0, -400, 0, 0, 0], [0.8, 0, 0, 0, 0.75, 0.125], ...loop(21, 0.69)], -4.4), ['powerloop', 'antimatty']);
});

test('a whole roll inside a Matty\'s flip, over an object and straight back under it, is a Matty Twister', () => {
  assert.deepEqual(reps('Matty Twister', 5), Array(5).fill(['mattytwister']));
  assert.ok(!reps('Matty Twister', 3, true).flat().includes('mattytwister'), 'crashed at the pass, out sideways, or touched the floor there');
});

test('two front flips in one over an object, then out backwards under it, are a Power Matty; with a touch, or no way back under, a Front Flip', () => {
  assert.deepEqual(reps('Power Matty', 5), Array(5).fill(['powermatty']));
  assert.deepEqual(reps('Power Matty', 4, true), Array(4).fill(['front flip']), 'hit the floor at the pass, a rail before it; never back under, twice');
});

test('a front flip with half a yaw spin upside down, and out backwards under an object, is a Forani', () => {
  assert.deepEqual(reps('Forani', 5), Array(5).fill(['forani']));
  assert.ok(!reps('Forani', 1, true).flat().includes('forani'), 'it crashed as it came out');
  assert.deepEqual(fly(samples('Forani, yawed 261')).ids, ['forani'], 'a try before one of the five');
});

// The thirteen reps of 2026-12-29 pin what each is called now, the wrong ones too.
test('a yaw spin upside down is a Ham Spin and no Forani: five reps', () => {
  // They turned 317, 357, 292, 379 and 334 degrees upside down: from 290 it is one. After the fifth, a flip.
  assert.deepEqual(reps('Ham Spin', 5), [['ham'], ['ham'], ['ham'], ['ham'], ['ham', 'front flip']]);
});

test('a Forani ends where a Ham Spin begins, at 290 degrees, and one flight is never both', () => {
  assert.equal(FORANI.yawHi, HAM_MIN);
  assert.ok(Math.abs(HAM_MIN - 290 * DEG) < 1e-9);
  const spin = (yaw, lean = 0) => scripted([[0.5, 0, 0, (yaw - 180) * 2, 2.6, 0], [(180 + lean) / 600, 0, 600, 0, 2.6, 0], [yaw / 600, 0, 0, 600, 2.6, -2], [(180 - lean) / 600, 0, 600, 0, 2.6, -3], [0.8, 0, 0, 0, 3.5, 0]], { z: 5.8, cols: [slab(5.2, -3, 4.6, 5.5, 3, 4.8)] });
  assert.deepEqual([286, 288, 289, 290, 291, 294].map((y) => spin(y).join()), ['forani', 'forani', 'forani', 'ham', 'ham', 'ham']);
  // Leaned either way the two are measured apart: still one trick.
  for (const lean of [-30, -20, -10, 10, 20, 30]) for (let y = 270; y <= 310; y += 4) assert.ok(spin(y, lean).length <= 1, y + ' degrees, leaned ' + lean);
});

test('half a back flip, a whole roll and the other half is a Rubik\'s Cube, and none of the tricks near it: five reps', () => {
  assert.deepEqual(reps("Rubik's Cube", 5), Array(5).fill(['rubik']));
  // The first turned as much as a good one; the second flipped back out the way it came in; the third stopped
  // 42 degrees short, where a good one stopped 27 short.
  assert.deepEqual(reps("Rubik's Cube", 3, true), [['rubik'], ['roll'], ['rubik']]);
});

test('up one side of an object and down the other, side on to it, is a Jump Rope; flat over it, upside down or nose on, it is not', () => {
  assert.deepEqual(reps('Jump Rope', 5), Array(5).fill(['jumprope']));
  assert.ok(!reps('Jump Rope', 3, true).flat().includes('jumprope'));
});

test('a Jump Rope with a whole roll at its top is a Double Dutch, a Side Loop round the same bar included; into the floor, or back over the object, it is a Roll', () => {
  assert.deepEqual(reps('Double Dutch', 5), Array(5).fill(['doubledutch']));
  assert.ok(!reps('Double Dutch', 6, true).flat().includes('doubledutch'), 'five hit the floor on the way down, one came back over the bar');
});

test('up in front of an object, a whole roll in the dive and pulled out is an Eject Roll; crashed, or with no dive, it is not', () => {
  assert.deepEqual(reps('Eject Roll', 5), Array(5).fill(['ejectroll']));
  assert.ok(!reps('Eject Roll', 2, true).flat().includes('ejectroll'), 'hit the frame on the way down; hit the floor in the pull-out');
});

// Six whole runs on the Playground, 2026-12-29: every call of each, at its second.
test('flown in runs and not as reps, the tricks keep their names: six whole runs', () => {
  const run = (n) => {
    const { d, calls } = fly(samples('run ' + n)), all = calls.map((c) => c.t.toFixed(1) + ' ' + c.id);
    // What still waits as the time runs out is paid then.
    for (let id = takeWaiting(d); id; id = takeWaiting(d)) all.push('end ' + (id === 'flip' ? (d.lastDir > 0 ? 'front flip' : 'back flip') : id));
    return all;
  };
  // 15.9: over, and into something: a crash, no Split-S.
  // 5.4: drifted over the bar and fell back under it 0.1 m past: no Mavvy Roll. 34.8: leaned 52 degrees past level.
  assert.deepEqual(run('0827'), ['5.4 ejectroll', '10.2 back flip', '14.4 ejectroll', '28.7 back flip', '34.8 antimatty', '40.6 back flip', '44.7 splits', '50.4 back flip', 'end back flip']);
  // 36.0: yawed 267 upside down, from 49 degrees nose down.
  assert.deepEqual(run('0841'), ['8.8 antimatty', '24.1 ejectroll', '31.3 powermatty', '36.0 forani', '39.8 front flip', '50.6 back flip', '51.1 front flip', 'end powerloop']);
  // 8.9: leaned 59 degrees past level. 44.1: yawed 248, but drifted back under the bar 2.3 s after: no Forani.
  assert.deepEqual(run('0842'), ['8.9 antimatty', '17.1 sideloop', '20.7 roll', '29.8 matty', '34.7 powermatty', '37.8 splits', '44.1 front flip', '47.8 sideloop', '53.2 matty', '57.6 flipinvert']);
  // 11.4 and 18.4: rolled with the nose 28 degrees down. 45.4: turned 293 upside down, a Ham Spin from 290.
  assert.deepEqual(run('0843'), ['11.4 mattytwister', '18.4 mattytwister', '21.6 splits', '27.3 ejectroll', '33.2 front flip', '40.2 flipinvert', '45.4 ham', '53.3 orbit']);
  // The afternoon's two, flown on the build with the wider Forani.
  assert.deepEqual(run('1416'), ['9.8 back flip', '22.0 antimatty', '26.4 rubik', '31.4 splits', '36.0 mattytwister', '39.3 immelmann', '57.3 roll']);
  // 4.3: meant as an Eject Roll, but flown under the bar, over it with a roll, 0.76 m clear, and under it again: a Mavvy Roll.
  // 18.9, 42.2 and 51.0: a Forani's flip with no object to go back under.
  assert.deepEqual(run('1417'), ['4.3 mavvyroll', '11.2 ejectroll', '14.2 roll', '31.5 roll', '43.3 front flip', '56.4 splits']);
});

test('a Mavvy Roll gets 0.5 m clear of the object, all of it, before it is back under it', () => {
  // Under a bar 1 m deep, up behind it, a roll back over it, down past m short of it, and forward under it.
  const flown = (past, cols) => scripted([[0.3, 0, 0, 0, 4.7, 0], [0.5, 0, 0, 0, 4.2, 0], [0.35, 0, -157, 0, 0.8, 4], [0.3, 0, 183, 0, -1.8, 2.7], [0.35, 600, 0, 0, -3.7, 0.5], [0.25, 600, 0, 0, -(0.455 + past) * 0.6 / 0.25, -3], [0.2, 0, 0, 0, -(0.455 + past) * 0.4 / 0.2, -3], [0.4, 0, 0, 0, 0, -2.5], [0.6, 0, 0, 0, 4, 0]], { z: 3, cols });
  const bar = [slab(1.5, -3, 3.6, 2.5, 3, 3.8)], planks = [0, 1, 2, 3, 4].map((i) => slab(1.5 + i / 5, -3, 3.6, 1.7 + i / 5, 3, 3.8));
  for (const cols of [bar, planks]) assert.deepEqual([0.1, 0.4, 0.6, 1.2].map((p) => flown(p, cols).join()), ['sideloop', 'sideloop', 'mavvyroll', 'mavvyroll']);
});

// Scripted ones round the edges of each: what it is not, and what it is called then.
test('an Anti Matty leans 15 to 65 degrees past level and leaves backwards; a level roll before a Matty is a Roll and a Matty, one inside its flip a Matty Twister', () => {
  const o = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }, up = [0.5, 0, 0, 0, 2.6, 0];
  const anti = (past, out = -3.5) => scripted([up, [(360 + past) / 600, 0, -600, 0, 0.8, -3], [0.6, 0, 0, 0, out, 0], [0.5, 0, 0, 0, out, 0]], o);
  assert.deepEqual([5, 20, 45, 58, 70].map((p) => anti(p).join()), ['back', 'antimatty', 'antimatty', 'antimatty', 'back']);
  assert.deepEqual(anti(30, 3), ['back'], 'out nose first');
  const matty = [[0.6, 0, 600, 0, 0.8, -3], [0.6, 0, 0, 0, -3.5, 0]];
  for (const rest of [0, 0.1, 0.3]) assert.deepEqual(scripted([[0.6, 600, 0, 0, 1.6, 0], [rest, 0, 0, 0, 1.6, 0], [0.25, 0, 0, 0, 1.6, 0], ...matty], o), ['roll', 'matty'], rest + ' s apart');
  const twist = (deg) => scripted([up, [deg / 600, 0, 600, 0, 0.8, 0], [0.6, 600, 0, 0, 0.4, -3], [(330 - deg) / 600, 0, 600, 0, 0, -1.5], [0.6, 0, 0, 0, -3.5, 0]], o);
  for (const deg of [50, 90, 130]) assert.deepEqual(twist(deg), ['mattytwister'], 'rolled ' + deg + ' degrees into the flip');
});

test('a rest between the flips is a Front Flip and a Matty; a Power Matty is over the object from its first flip, and pays once', () => {
  const o = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }, up = [0.5, 0, 0, 0, 2.6, 0], out = [0.7, 0, 0, 0, -3.5, 0];
  const two = (deg) => scripted([up, [0.6, 0, 600, 0, 0.8, -1], [(deg - 360) / 600, 0, 600, 0, 0, -3], out], o);
  assert.deepEqual([540, 660, 720, 780, 900].map((d) => two(d).join()), ['front', 'powermatty', 'powermatty', 'powermatty', 'front']);
  const rest = (s) => scripted([up, [0.6, 0, 600, 0, 0.8, 0], [s, 0, 0, 0, 0.2, 0], [0.6, 0, 600, 0, 0.4, -2.5], out], o);
  assert.deepEqual([0, 0.1, 0.15].map((s) => rest(s).join()), ['powermatty', 'front,matty', 'front,matty']);
  assert.deepEqual(scripted([[0.6, 0, 600, 0, 1.2, 0], [0.6, 0, 600, 0, 2.5, -1.5], [0.8, 0, 0, 0, -3.5, -0.5]], o), ['front'], 'the first flip before the object');
  const flown = (...after) => scripted([up, [1.2, 0, 600, 0, 0.4, -1.8], ...after], o);
  assert.deepEqual(flown([0.35, 0, 0, 0, -3.5, 0], [0.6, 600, 0, 0, -3, 0], [0.8, 0, 0, 0, -3, 0]), ['powermatty', 'roll']);
  assert.deepEqual(flown([0.35, 0, 0, 0, -3.5, 0], [0.6, 0, 600, 0, -3, 0], [0.8, 0, 0, 0, -3, 0]), ['powermatty', 'front']);
  assert.deepEqual(scripted([up, [1.2, 0, 600, 0, 0.8, -1], [0.7, 0, 0, 0, 3.5, 0]], o), ['front'], 'out nose first');
});

test('an Eject Roll needs the object, the climb and a whole roll; a Forani half a yaw spin, 150 to 290 degrees', () => {
  const pole = [slab(1, -1, 0, 1.4, 1, 4)];
  const eject = (roll, up = 3, cols = pole) => scripted([[0.3, 0, 0, 0, 1, 0], [up / 6, 0, 0, 0, 0, 6], [0.2, 0, 500, 0, 0, 1], [roll / 400, 400, 0, 0, 0, -3], [0.334, 0, -300, 0, 0, -4], [0.8, 0, 0, 0, 3, 0]], { z: 2, cols });
  assert.deepEqual(eject(360), ['ejectroll']);
  assert.deepEqual(eject(360, 3, null), ['roll'], 'in front of nothing');
  assert.deepEqual(eject(360, 1.5), ['roll'], 'a climb of 1.5 m');
  assert.ok(!eject(180).includes('ejectroll'), 'half a roll');
  // Turned beforehand so that it comes out tail first, however far it yaws.
  const forani = (yaw) => scripted([[0.5, 0, 0, yaw ? (yaw - Math.sign(yaw) * 180) * 2 : 0, 2.6, 0], [0.3, 0, 600, 0, 2.6, 0], [Math.abs(yaw) / 600, 0, 0, Math.sign(yaw) * 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3], [0.8, 0, 0, 0, 3.5, 0]], { z: 5.8, cols: [slab(5.2, -3, 4.6, 5.5, 3, 4.8)] });
  assert.deepEqual([0, 120, 160, -200, 230, 260, -280, 295, 330, 360].map((y) => forani(y).join()), ['front', 'front', 'forani', 'forani', 'forani', 'forani', 'forani', 'ham', 'ham', 'ham']);
});

test('a Jump Rope goes either way over, turned side on and leaned towards the object', () => {
  const rope = (lean, yaw) => {
    const l = Math.abs(lean) / 300, r = -300 * Math.sign(lean);
    return scripted([[0.3, 0, 0, 0, 2, 0], [Math.abs(yaw) / 400, 0, 0, 400 * Math.sign(yaw), 1, 0], [l, r, 0, 0, 1.5, 2], [0.3, 0, 0, 0, 4, 3], [2 * l, -r, 0, 0, 4, -3], [0.3, 0, 0, 0, 3, -4], [l, r, 0, 0, 1, 0]], { cols: [slab(2, -3, 3.6, 2.3, 3, 3.8)] }).includes('jumprope');
  };
  assert.deepEqual([rope(-50, 90), rope(50, -90)], [true, true]);
  assert.deepEqual([rope(50, 90), rope(-10, 90), rope(-50, 40)], [false, false, false], 'leaned away, hardly leaned, hardly turned');
});

test('a Double Dutch goes either way over, rolled away from its lean, once round, and down the far side without a touch', () => {
  const o = { cols: [slab(2, -3, 3.6, 2.3, 3, 3.8)] };
  const dutch = ({ m = 1, lean = 50, yaw = 90, roll = 460, away = 1, after = [] } = {}) => [
    [0.3, 0, 0, 0, 2, 0], [yaw / 400, 0, 0, 400 * m, 1, 0], [lean / 300, 300 * m * away, 0, 0, 1.5, 2], [0.25, 0, 0, 0, 4, 3.5], [roll / 600, -600 * m * away, 0, 0, 2.8, -0.5],
    [0.25, 0, 0, 0, 1, -4], [Math.max(0.01, Math.abs(roll - 360 - lean) / 300), 300 * m * away, 0, 0, 0.5, -2], [0.3, 0, 0, 0, 0.5, 0.5], ...after];
  const name = (p, b = o) => scripted(dutch(p), b).join();
  assert.deepEqual([name(), name({ m: -1 })], ['doubledutch', 'doubledutch']);
  assert.deepEqual([400, 440, 500, 720].map((roll) => name({ roll })), ['roll', 'doubledutch', 'doubledutch', 'roll']);
  assert.deepEqual([15, 25, 60].map((lean) => name({ lean, roll: 400 + lean })), ['roll', 'doubledutch', 'doubledutch']);
  assert.deepEqual([40, 75, 120, 180].map((yaw) => name({ yaw })), ['roll', 'doubledutch', 'doubledutch', 'roll']);
  assert.deepEqual([name({ away: -1 }), name({ m: -1, away: -1 }), name({}, {})], ['roll', 'roll', 'roll'], 'leaned away from it, or over nothing');
  assert.equal(name({}, { ...o, each: (s, t) => { if (Math.abs(t - 1.95) < 0.003) s.contactFlags = 1; } }), 'roll', 'a touch as it falls');
  assert.equal(name({ after: [[0.2, 0, 0, 0, 1, 0], [0.6, 600, 0, 0, 1, 0], [0.6, 0, 0, 0, 1, 0]] }), 'doubledutch,roll');
  assert.equal(name({ after: [[0.2, 0, 0, 0, 1, 0], [0.6, 0, 600, 0, 1, 0], [0.6, 0, 0, 0, 1, 0]] }), 'doubledutch,front');
});

test('what is flown just before or after a Power Matty or a Double Dutch keeps its name, and a touch ends either', () => {
  const o = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }, up = [0.5, 0, 0, 0, 2.6, 0], two = [1.2, 0, 600, 0, 0.4, -1.8];
  for (const deg of [10, 90, 150]) assert.deepEqual(scripted([up, two, [0.8, 0, 0, 0, -3.5, 0]], { ...o, each: (s, t) => { if (Math.abs(t - 0.5 - deg / 600) < 0.006) s.contactFlags = 1; } }), [], 'a touch ' + deg + ' degrees into it');
  assert.deepEqual(scripted([up, two, [0.35, 0, 0, 0, -1.2, 0], [0.7, 0, 0, 530, -3, 0], [1, 0, 0, 0, -3, 0]], o), ['powermatty', 'yawspin'], 'a Yaw Spin begun before the pass');
  assert.deepEqual(scripted([up, two, [0.7, 0, 0, 0, -1.2, 0], [0.6, 0, -600, 0, -3, 0], [0.6, 0, 0, 0, -1, 0], [1, 0, 0, 0, -1, 0]], o), ['front', 'back'], 'one that comes to nothing is called first');
  const bar = { cols: [slab(2, -3, 3.6, 2.3, 3, 3.8)] }, rope = [[0.3, 0, 0, 0, 2, 0], [0.225, 0, 0, 400, 1, 0]];
  for (const rest of [0.35, 0.6, 0.9]) assert.deepEqual(scripted([...rope, [40 / 300, 300, 0, 0, 1.5, 2], [0.25, 0, 0, 0, 4, 3.5], [0.6, -600, 0, 0, 2.8, -0.5], [rest, 0, 0, 0, 1, -3], [0.45, -800, 0, 0, 1, -1], [0.8, 0, 0, 0, 1, 0.3]], bar), ['roll', 'roll'], 'two rolls ' + rest + ' s apart');
  const dutch = [...rope, [50 / 300, 300, 0, 0, 1.5, 2], [0.25, 0, 0, 0, 4, 3.5], [460 / 600, -600, 0, 0, 2.8, -0.5], [0.25, 0, 0, 0, 1, -4], [50 / 300, 300, 0, 0, 0.5, -2]];
  for (const rate of [600, 900, 1200]) assert.deepEqual(scripted([...dutch, [0.1, 0, 0, 0, 1, -2], [360 / rate, 0, rate, 0, 1, -2], [1.2, 0, 0, 0, 1, -2]], bar), ['doubledutch', 'front'], 'a flip at ' + rate + ' as it still falls');
  for (const vz of [-0.6, 0.05]) assert.deepEqual(scripted([...dutch, [0.7, 0, 0, 0, -4, vz], [0.25, 277, 0, 0, -2.5, 3], [0.35, 277, 0, 0, -0.3, 5], [0.3, 277, 0, 0, 6.5, 0.5], [0.4, 277, 0, 0, 0.6, -5.5], [0.8, 0, 0, 0, -3.5, -0.1], [0.5, 0, 0, 0, -3, 0]], bar), ['doubledutch', 'sideloop'], 'back under and round it, sinking at ' + vz);
  // Round the same bar as a Side Loop, then a touch: that was flown, and stays.
  const loop = [[0.15, 0, 0, 0, 0.2, 0], [0.225, 0, 0, 400, -1.5, 0], [0.09, 300, 0, 0, -2, 1], [0.25, 0, 0, 0, 0, 3.5], [0.15, 0, 0, 0, 3, 2], [0.629, -700, 0, 0, 2.6, -0.3], [0.25, 0, 0, 0, 0.3, -4], [0.25, 0, 0, 0, -5, -2], [0.4, 0, 0, 0, -5, -2], [0.8, 0, 0, 0, 0.5, 0.3]];
  assert.deepEqual(scripted(loop, { ...bar, x: 2.15, each: (s, t) => { if (Math.abs(t - 2.2) < 0.003) s.contactFlags = 1; } }), ['sideloop']);
});

test('a trick held for a Power Matty or a Double Dutch that never comes is paid as it was, in its order', () => {
  const o = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }, up = [0.5, 0, 0, 0, 2.6, 0];
  // One pay per spin: a touch as the way out is waited on.
  for (const at of [2.13, 2.16, 2.22]) assert.deepEqual(scripted([up, [1.2, 0, 600, 0, 0.4, -1.8], [0.35, 0, 0, 0, -1, 0], [0.8, 0, 0, 0, -3.5, 0]], { ...o, each: (s, t) => { if (Math.abs(t - at) < 0.006) s.contactFlags = 1; } }).length, 1, 'touched at ' + at);
  // Out too slowly for a Power Matty: a Front Flip, then a Matty.
  for (const rest of [0.03, 0.05, 0.08]) for (const v of [-0.8, -1.4]) assert.deepEqual(scripted([up, [0.6, 0, 600, 0, 0.7, -0.9], [rest, 0, 0, 0, 0.1, 0], [0.6, 0, 600, 0, 0.3, -1.3], [1.2, 0, 0, 0, v, 0], [0.6, 0, 0, 0, -2, 0]], o), ['front', 'matty'], rest + ' s between them, out at ' + v);
  // A Front Flip well before a Power Matty is not part of it.
  assert.deepEqual(scripted([[0.7, 0, 0, 0, -2.3, 4], [0.64, 0, 600, 0, 2, 0], [0.4, 0, 0, 0, 0, -4], [0.6, 0, 0, 0, -2, 3], [0.3, 0, 0, 0, 4, 0], [0.3, 0, 700, 0, 0, -3], [0.5, 0, 750, 0, 0, -2], [0.5, 0, 230, 0, -4, 0]], { x: 3.15, z: 2.2, cols: [slab(2, -3, 3.6, 2.44, 3, 4)] }), ['front', 'powermatty']);
  const bar = { cols: [slab(2, -3, 3.6, 2.3, 3, 3.8)] }, rope = [[0.3, 0, 0, 0, 2, 0], [0.225, 0, 0, 400, 1, 0], [0.1, 300, 0, 0, 1.5, 2], [0.25, 0, 0, 0, 4, 3.5]];
  assert.deepEqual(scripted([...rope, [0.743, -700, 0, 0, 2.8, -0.5], [0.5, 0, 0, 0, 0.3, -1.4], [0.6, 600, 0, 0, 0.5, -0.4], [1, 0, 0, 0, 0.5, 0.2]], bar), ['roll', 'roll'], 'no invert of the two');
  assert.deepEqual(scripted([...rope, [520 / 700, -700, 0, 0, 2.8, -0.5], [0.45, 0, 0, 0, 1, -1.5], [0.3, 600, 0, 0, 0.5, 0], [0.8, 0, 0, 0, 1, 0]], bar), ['roll'], 'held upside down, then rolled back');
  // The older ways out leave nothing begun: the next two keep their order.
  assert.deepEqual(scripted([up, [0.3, 0, 600, 0, 2.6, 0], [1 / 3, 0, 0, 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3], [0.4, 0, 0, 0, 3.5, 0], [0.6, 0, -600, 0, 2, -0.5], [0.4, 0, 0, 0, 2, 0], [0.65, 600, 0, 0, 2, 0], [1, 0, 0, 0, 2, 0]], { z: 5.8, cols: [slab(5.2, -3, 4.6, 5.5, 3, 4.8)] }), ['forani', 'back', 'roll']);
  // A finished Side Loop survives a slam as it does a touch.
  const loop = [[0.15, 0, 0, 0, 0.2, 0], [0.225, 0, 0, 400, -1.5, 0], [0.09, 300, 0, 0, -2, 1], [0.25, 0, 0, 0, 0, 3.5], [0.15, 0, 0, 0, 3, 2], [0.629, -700, 0, 0, 2.6, -0.3], [0.25, 0, 0, 0, 0.3, -4], [0.25, 0, 0, 0, -5, -2], [0.4, 0, 0, 0, -5, -2], [0.8, 0, 0, 0, 0.5, 0.3]];
  assert.deepEqual(scripted(loop, { ...bar, x: 2.15, each: (s, t) => { if (Math.abs(t - 2.2) < 0.003) { s.contactFlags = 1; s.vy += 20; } } }), ['sideloop']);
});

test('a loop with a roll round the object straight after one of the Matty\'s kin is a Side Loop or a Mavvy Roll, whichever came before', () => {
  const up = [0.5, 0, 0, 0, 2.6, 0], bar = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] };
  const loop = (way, r) => [[0.25, r, 0, 0, -2.5 * way, 3], [0.35, r, 0, 0, -0.3 * way, 5], [0.3, r, 0, 0, 6.5 * way, 0.5], [0.4, r, 0, 0, 0.6 * way, -5.5], [0.5, 0, 0, 0, -3.5 * way, -0.1]];
  assert.deepEqual(scripted([up, [0.63, 0, -600, 0, 0.8, -3], [0.21, 0, 0, 0, -1.97, -0.56], ...loop(1, 277), [0.6, 0, 0, 0, 0.57, 0]], bar), ['antimatty', 'sideloop']);
  assert.deepEqual(scripted([up, [0.15, 0, 600, 0, 0.8, 0], [0.6, 600, 0, 0, 0.4, -3], [0.4, 0, 600, 0, 0, -1.5], [0.08, 0, 0, 0, -2.87, -0.06], ...loop(-1, -277), [0.6, 0, 0, 0, 1.75, 0]], bar), ['mattytwister', 'mavvyroll']);
  assert.deepEqual(scripted([up, [0.3, 0, 600, 0, 2.6, 0], [0.32, 0, 0, 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3], [0.62, 0, 0, 0, 2.29, -0.4], ...loop(-1, -277), [0.6, 0, 0, 0, -2.18, 0]], { x: -2.6, z: 5.8, cols: [slab(2.6, -3, 4.6, 2.9, 3, 4.8)] }), ['forani', 'sideloop']);
  // A Roll that waits for one stays a Roll when a yaw follows, not a Whiplash of its turning.
  assert.deepEqual(scripted([up, [0.3, 0, 600, 0, 2.6, 0], [0.288, 0, 0, 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3], [0.752, 0, 0, 0, 2.648, -0.684], [0.2, 0, 0, 0, 4, 3.452], [0.648, 554.27, 0, 0, -0.616, 1.694], [0.46, 0, 0, 782.08, -2.826, -0.647], [0.252, 0, 0, 0, 2.4, 0], [3, 0, 0, 0, 2.4, 0]], { x: -2.6, z: 5.8, cols: [slab(2.6, -3, 4.6, 3.2, 3, 4.8)] }).slice(0, 2), ['forani', 'roll']);
  // A flip flown straight out of the loop is paid too.
  assert.deepEqual(scripted([up, [0.3, 0, 600, 0, 2.6, 0], [0.336, 0, 0, -600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3], [0.776, 0, 0, 0, 2.314, -0.086], [0.2, 0, 0, 0, -0.185, -0.469], [0.412, 203.76, 0, 0, 2.985, 1.123], [0.412, 203.76, 0, 0, -1.293, 3.524], [0.444, 203.76, 0, 0, -4.961, -2.093], [0.444, 203.76, 0, 0, 4.205, -2.071], [0.812, 0, -448.68, 0, -2.881, -1.941], [0.6, 0, 0, 0, -1, 0]], { x: -2.6, z: 5.8, cols: [slab(2.6, -3, 4.6, 2.9, 3, 4.8)] }), ['forani', 'sideloop', 'back']);
  // The Roll that waits for it lends no turning to an invert.
  assert.deepEqual(scripted([[0.35, 0, 0, 0, 0.27, 0], [0.508, 0, 0, 0, 1.55, 3.62], [0.25, 0, 0, 0, 3.84, 0.51], [0.634, 0, -593.679, 0, 2, -2.42], [0.589, 0, 0, 0, -3.34, 0], [0.054, 0, 300, 0, 0, 0], [0.05, 0, 0, 0, 0.19, -0.9], [0.172, 0, 0, 0, -2.28, -1.95], [0.308, 0, 0, -400, 0, 0], [0.084, -300, 0, 0, 1.19, 4.75], [0.3, 0, 0, 0, 1.91, 3.62], [0.728, 737.668, 0, 0, 1.82, -0.14], [0.398, 0, 0, 0, 0.75, -2.67], [0.378, 0, 0, 0, 0, 0.04], [0.8, 0, 0, 0, -0.35, -0.12], [0.354, 0, 0, 0, -0.59, 3.96], [0.447, -804.999, 0, 0, -3.64, -0.45], [0.4, 0, 0, 0, 0, -2.88], [0.5, 0, 0, 0, -0.57, -0.62]], { x: 0.471, z: 2.564, cols: [slab(2, -3, 3.6, 2.63, 3, 3.65)] }), ['antimatty', 'roll', 'roll']);
});

// A new trick is called 0.2 s after its pass, with the next one often under way.
test('turning paid as a Matty Twister is paid once, and the trick after it keeps its name', () => {
  const o = { z: 4.6, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] };
  const twist = (...after) => scripted([[0.5, 0, 0, 0, 2.6, 0], [115 / 600, 0, 600, 0, 0.8, 0], [0.6, 600, 0, 0, 0.4, -3], [215 / 600, 0, 600, 0, 0, -1.5], ...after, [1, 0, 0, 0, -3, 0]], o);
  const out = [0.15, 0, 0, 0, -3.5, 0];
  assert.deepEqual(twist(out, [0.35, 40, 0, 0, -3.5, 0]), ['mattytwister'], 'a wobble after it');
  assert.deepEqual(twist(out, [0.6, 600, 0, 0, -3, 0]), ['mattytwister', 'roll']);
  assert.deepEqual(twist(out, [0.6, 0, 600, 0, -3, 0]), ['mattytwister', 'front']);
  assert.deepEqual(twist(out, [0.36, 0, 500, 0, -3, 0], [0.3, 600, 0, 0, -3, 0]), ['mattytwister', 'juicyflick']);
});

test('a trick begun as the quad comes out of a Forani does not take it, and one that came to nothing is called before what follows', () => {
  const o = { z: 5.8, cols: [slab(5.2, -3, 4.6, 5.5, 3, 4.8)] }, f = [[0.5, 0, 0, 0, 2.6, 0], [0.3, 0, 600, 0, 2.6, 0], [0.333, 0, 0, 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3]];
  assert.deepEqual(scripted([...f, [0.5, 0, 0, 0, 3.5, 0], [0.6, 600, 0, 0, 3.5, 0], [0.8, 0, 0, 0, 3.5, 0]], o), ['forani', 'roll']);
  assert.deepEqual(scripted([...f, [0.3, 0, 0, 0, -1, 0], [0.6, 0, -600, 0, -1, 0], [0.8, 0, 0, 0, -1, 0]], o), ['front', 'back']);
});

test('an Immelmann begun as the quad comes out of a Forani and held upside down is paid too, and a Cube straight after an Uh-uh', () => {
  const o = { z: 5.8, cols: [slab(5.2, -3, 4.6, 5.5, 3, 4.8)] }, f = [[0.5, 0, 0, 0, 2.6, 0], [0.3, 0, 600, 0, 2.6, 0], [0.333, 0, 0, 600, 2.6, -2], [0.3, 0, 600, 0, 2.6, -3]];
  for (const rest of [0.45, 0.5, 0.6]) assert.deepEqual(scripted([...f, [rest, 0, 0, 0, 3.5, 0], [0.45, 0, -400, 0, 2, 4], [0.45, 0, 0, 0, -4, 0], [0.4, 450, 0, 0, -4, 0], [0.8, 0, 0, 0, -4, 0]], o), ['forani', 'immelmann'], rest + ' s');
  const uh = [[0.5, 0, 0, 0, 2, 0], [0.36, 0, 500, 0, 2, 0], [0.2, 0, 0, 400, 2, 0], [0.375, 0, 0, -400, 2, 0], [0.175, 0, 0, 400, 2, 0], [0.36, 0, 500, 0, 2, 0]];
  for (const rest of [0.05, 0.1]) assert.deepEqual(scripted([...uh, [rest, 0, 0, 0, 2, 0], [0.36, 0, 500, 0, 2, 0], [0.72, 500, 0, 0, 2, 0], [0.36, 0, 500, 0, 2, 0]], { z: 10 }), ['uhuh', 'rubik'], rest + ' s');
});

test('a pass just before time is paid though its call comes after it; a flip flown before time is not lost to a pass after it', () => {
  const at = (name, sec) => {
    const S = samples(name), tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'depot'); tr.setAcroFlight(true);
    resetDetector(tr.detector(), S[0].s);
    tr.beginRun(runBoardKey('depot', '0a0b0c0d', 65, 'acro', 9), { core: 'bf' });
    tr.step(S[0].s, S[0].dt);
    for (let left = RUN_S - sec; left > 1e-9; left -= 0.5) tr.step(null, Math.min(0.5, left));
    for (const { s, dt } of S.slice(1)) tr.step(s, dt);
    return tr.runResult().score;
  };
  assert.deepEqual([at('Jump Rope 1', 4.3), at('Eject Roll 1', 4.16), at('Matty Twister 1', 4.3)], [125, 225, 375]);
  assert.equal(at('Anti Matty 1', 4), 75, 'its Back Flip');
});

test('a roll that goes on round after the way over the bar is a Roll, not a Jump Rope and a Roll', () => {
  const cols = [slab(2, -3, 3.6, 2.3, 3, 3.8)];
  const way = [[0.3, 0, 0, 0, 2, 0], [0.225, 0, 0, 400, 1, 0], [50 / 300, 300, 0, 0, 1.5, 2], [0.3, 0, 0, 0, 4, 3]];
  const over = (deg) => scripted([...way, [deg / 300, -300, 0, 0, 4, -3], [0.6, 0, 0, 0, 3, -2]], { cols });
  assert.deepEqual(over(100), ['jumprope']);
  assert.deepEqual(over(410), ['roll']);
});

test('a flip flown straight into a Side Loop is paid too, before it', () => {
  const into = (flip) => [[0.3, 0, 0, 0, 2.5, 0], [0.6, 0, flip, 0, 2.5, 0], [0.04, 0, 0, 0, 2.5, 0], [0.06, 0, -500, 0, 2.5, 0], [0.06, 0, 500, 0, 2.5, 0], [0.3, 300, 0, 0, 2.5, 1.5], [0.3, 300, 0, 0, -0.6, 3], [0.3, 300, 0, 0, -3, 0], [0.3, 300, 0, 0, 0.5, -6], [0.3, 0, 0, 0, 2.5, 0]];
  const o = { x: -1.55, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] };
  assert.deepEqual(scripted(into(-600), o), ['back', 'sideloop']);
  assert.deepEqual(scripted(into(600), o), ['front', 'sideloop']);
  assert.deepEqual(scripted(into(0), o), ['sideloop']);
});

test('a rest in a Side Loop\'s roll loses neither it nor the flip before it; off the middle of a deck its edge is no loop either', () => {
  const o = { x: -1.55, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] };
  for (const [flip, name] of [[-600, 'back'], [600, 'front']]) {
    for (const rest of [0.05, 0.2, 0.3]) {
      const way = [[0.3, 0, 0, 0, 2.5, 0], [0.6, 0, flip, 0, 2.5, 0], [0.04, 0, 0, 0, 2.5, 0], [0.3, 300, 0, 0, 3, 1.5], [rest, 0, 0, 0, 0, 0], [0.3, 300, 0, 0, -0.6, 3], [0.3, 300, 0, 0, -3.6, 0], [0.3, 300, 0, 0, 0.5, -6], [0.3, 0, 0, 0, 2.5, 0]];
      assert.deepEqual(scripted(way, o), [name, 'sideloop'], name + ', a rest of ' + rest + ' s');
    }
  }
  for (const y of [0, 0.02, 0.2]) {
    const edge = [[0.4, 0, 0, 0, 2.5, 0, 0], [0.3, 300, 0, 0, 2, 2.4, y / 0.3], [0.2, 300, 0, 0, 0, 3.5], [0.2, 300, 0, 0, -4, 0], [0.2, 300, 0, 0, 4, 0], [0.3, 300, 0, 0, 0, -5, -2 * y / 0.3], [0.4, 0, 0, 0, -3, 0]];
    assert.ok(!scripted(edge, { x: -1, z: 4.5, cols: [slab(-6, -3, 5, 0, 3, 5.3)] }).includes('sideloop'), y + ' m off');
  }
});

test('up one window of a frame, over the spoke and down the next is a Side Loop; so is one that bobs up again on the far side', () => {
  // Level under the rim, both ways past its same side: round the spoke only.
  const frame = [slab(-0.1, -2, 3.6, 0.1, 2, 3.7), slab(1.5, -2, 3.6, 1.6, 2, 3.7), slab(-0.1, 2, 3.6, 3.2, 2.1, 3.7)];
  const over = [[0.4, 0, 0, 0, 2.5, 0], [0.3, 300, 0, 0, 3, 3.3], [0.3, 300, 0, 0, 1.4, 1.5], [0.3, 300, 0, 0, 3, -3], [0.3, 300, 0, 0, -2, -3], [0.6, 0, 0, 0, -1, 0]];
  assert.deepEqual(scripted(over, { x: -0.9, cols: frame }), ['sideloop']);
  for (const v of [0, 5]) {
    const bob = [[0.4, 0, 0, 0, 2.5, 0], [0.3, 300, 0, 0, 3, 1.5], [0.3, 300, 0, 0, -0.6, 3], [0.3, 300, 0, 0, -3.6, 0], [0.2, 300, 0, 0, 0.5, -5], [0.1, 0, 0, 0, 0, v], [0.1, 0, 0, 0, 0, -v], [0.1, 300, 0, 0, 0.5, -5], [0.3, 0, 0, 0, 2.5, 0]];
    assert.deepEqual(scripted(bob, { x: -0.2, cols: [slab(1, -3, 3.6, 1.6, 3, 3.8)] }), ['sideloop'], 'up again at ' + v + ' m/s');
  }
});

test('a front and a back flip flown straight into an Immelmann keep their names', () => {
  for (const g of [0, 0.1]) {
    const gap = [[Math.max(g, 0.004), 0, 0, 0, 3, 0]];
    assert.deepEqual(scripted([[0.5, 0, 0, 0, 4, 0], [0.6, 0, 600, 0, 3, 1], ...gap, [0.6, 0, -600, 0, 3, 1], ...gap, [0.45, 0, -400, 0, 2, 4], [0.4, 450, 0, 0, -4, 0]], { z: 5 }), ['front', 'back'], g + ' s apart');
  }
});

test('an Immelmann pulled past level and brought level again after its roll is one still', () => {
  for (const past of [0, 25, 45]) assert.deepEqual(scripted([[0.5, 0, 0, 0, 6, 0], [(180 + past) / 400, 0, -400, 0, 2, 4], [0.4, 450, 0, 0, -4, 0], ...(past ? [[past / 400, 0, -400, 0, -5, 0]] : [])], { z: 5 }), ['immelmann'], past + ' degrees past');
});

test('a Roll and a Back Flip flown straight into a Matty are called before it, as flown', () => {
  const list = [[0.9, 0, 0, 0, 3, 0], [0.6, 0, 0, 0, 0.2, 1.8], [0.4, 0, 0, 0, -2.5, 0], [0.6, 600, 0, 0, 0, 0.1], [0.6, 0, -600, 0, 0, 0.1], [0.6, 0, 600, 0, 1.9, 0], [0.45, 0, 0, 0, 0, -2.8], [0.6, 0, 0, 0, -3, 0]];
  assert.deepEqual(scripted(list, { x: -0.2, cols: [slab(1, -3, 3.6, 2.2, 3, 3.8)] }), ['roll', 'back', 'matty']);
});

test('joined tricks waiting for a loop are all paid, in the order flown', () => {
  const list = [[0.6, 0, 0, 0, 3, 0], [0.15, 0, -400, 0, 3, 0], [0.6, 0, 0, 0, 1, 1.5], [0.6, 0, 600, 0, -2, 0.3], [0.6, 600, 0, 0, -0.5, 0], [0.25, 0, 0, 0, 0.2, 0], [0.6, 0, -600, 0, 0.2, 0], [0.6, -600, 0, 0, 0.2, 0], [4, 0, 0, 0, 0.5, 0]];
  for (const cols of [[slab(1, -3, 3.6, 2.2, 3, 3.8)], null]) assert.deepEqual(scripted(list, { x: -0.2, cols }), ['front', 'roll', 'back', 'roll']);
});

test('a whole back flip is no Immelmann, whatever follows it', () => {
  for (const up of [2, 2.5, 3, 4]) assert.deepEqual(scripted([[0.3, 0, 0, 0, 5, up], [0.5, 0, -720, 0, 5, up], [0.35, 0, 514, 0, 5, 0], [0.35, 514, 0, 0, 5, 0]]), ['back'], up + ' m/s up');
});

test('Angle flown on a core with no Angle line keeps Angle\'s rules and points (setAngleMode)', () => {
  const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'bando');
  tr.setAngleFlight(false); tr.setAngleMode(true);
  assert.equal(Math.round(tr._award('yawspin', { dt: 1 })), 75);
  tr.setAngleMode(false);
  assert.equal(Math.round(tr._award('roll', { dt: 4 })), 50);
});

// Under a wide deck: half a roll, half a flip forwards, out backwards.
const DECK = { x: 0, z: 3, cols: [slab(0.9, -3, 3.9, 20, 3, 4.1)] };
const HALF_MATTY_WAY = [[0.4, 450, 0, 0, 1, 0], [0.1, 0, 0, 0, 1, 0], [0.4, 0, 500, 0, 1, 0]];

test('a Half Matty and the trick flown straight into or out of it are both paid', () => {
  for (const rate of [500, 700, 900]) for (const gap of [0, 0.03, 0.1]) {
    assert.deepEqual(scripted([[0.4, 0, 0, 0, 1, 0], ...HALF_MATTY_WAY, [gap, 0, 0, 0, 1, 0], [380 / rate, 0, 0, rate, 1, 0]], DECK), ['halfmatty', 'yawspin'], rate + ' deg/s after ' + gap + ' s');
  }
  for (const gap of [0.152, 0.156, 0.16, 0.164, 0.168, 0.2]) {
    assert.deepEqual(scripted([[0.4, 0, 0, 0, 1, 0], [0.6, 600, 0, 0, 1, 0], [gap, 0, 0, 0, 1, 0], ...HALF_MATTY_WAY], { ...DECK, x: -0.8 }), ['roll', 'halfmatty'], gap + ' s after a Roll');
  }
});

test('a Half Matty back under its object before the run\'s time is paid, though its push ends after it', () => {
  for (const [lead, score] of [[0.95, 350], [0.9, 350], [0.55, 0]]) {
    const S = [];
    scripted([[60 - lead, 0, 0, 0, 0, 0], ...HALF_MATTY_WAY], { ...DECK, each: (s) => S.push({ ...s }) });
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'depot');
    tr.setAcroFlight(true);
    assert.ok(tr.beginRun(runBoardKey('depot', 'abc12345', 'whoop', 'acro', 1), { core: 'bf' }));
    for (const s of S) tr.step(s, 0.004);
    assert.equal(tr.runState(), 'done');
    assert.equal(tr.runResult().score, score, 'begun ' + lead + ' s before the end');
  }
});

test('a Half Matty waiting for its push to end is dropped by a switch to Angle', () => {
  let d = null;
  const S = [];
  scripted([[0.4, 0, 0, 0, 1, 0], ...HALF_MATTY_WAY], { ...DECK, each: (s, t) => S.push([{ ...s }, t]) });
  const calls = [];
  for (const [s, t] of S) {
    if (!d) { d = makeDetector(); resetDetector(d, s); }
    d.acro = t > 1.2 && t < 2.2 ? 0 : 1;
    const e = stepDetector(d, s, 0.004);
    if (e && TRICK_BY_ID[e]) calls.push(e);
  }
  assert.ok(!calls.includes('halfmatty'), calls.join());
});

test('a Powerloop is told from a back flip backed out under the bar by its way across the floor', () => {
  // Round a bar 1 m wide, 4 m up, the last quarter down to it at `up` degrees of nose.
  const loop = (up, vx, vz) => {
    let x = -2, z = 3;
    const l = [], add = (t, p, a, b) => { l.push([t, 0, p, 0, a, b]); x += t * a; z += t * b; }, to = (u, w, t, p) => add(t, p, (u - x) / t, (w - z) / t);
    add(0.4, 0, 1, 0); to(0.5, 3.1, 0.5, 0);
    to(2, 4.1, 0.4, -225); to(0.5, 5.6, 0.4, -225); to(-0.9, 4.1, 0.4, -225);
    to(-0.3, 3.7, 0.2, -(90 + up) / 0.2); add(0.4, 0, vx, vz); add(0.3, up / 0.3, vx, 0);
    return scripted(l, { x: -2, z: 3, cols: [slab(0, -1, 4, 1, 1, 4.2)] });
  };
  for (const [up, vx, vz] of [[0, 3, -1], [30, 2, -1.5], [40, 2, -2], [45, 1.5, -2]]) assert.deepEqual(loop(up, vx, vz), ['powerloop'], 'nose ' + up + ' up, sinking ' + -vz);
});

test('a Segmented Flip: held still upside down, either way; a Stall Matty Rewind goes back past the object it came by', () => {
  // By a post 1 m to the side, up, a flip held `hold` s, then `back` m/s.
  const post = [slab(1.5, 0.3, 0, 1.7, 0.5, 3.5)];
  const way = ({ hold = 0.5, dir = 1, back = -4 } = {}) => [[1, 0, 0, 0, 3, 0], [0.36, 0, dir * 500, 0, 1, 1], [hold, 0, 0, 0, 0.5, 0], [0.36, 0, dir * 500, 0, 0, -1], [1, 0, 0, 0, back, -0.5]];
  const at = (o, cols = post) => scripted(way(o), { x: 0, z: 2, cols });
  assert.deepEqual(at(), ['rewind']);
  assert.deepEqual(at({ hold: 0.28 }), ['rewind'], 'held a little shorter');
  assert.deepEqual(at({}, null), ['segflip'], 'past nothing');
  assert.deepEqual(at({}, [slab(1.5, 0.3, 0, 1.7, 0.5, 1.2)]), ['segflip'], 'over the top of a low post');
  assert.deepEqual(at({ back: 3 }), ['segflip'], 'flown on, not back');
  assert.deepEqual(at({ dir: -1 }), ['segflip'], 'a back flip');
  assert.deepEqual(at({ hold: 0.28 }, null), ['front'], 'held under 0.36 s: a Flip');
  assert.deepEqual(at({ hold: 0.28, back: 3 }), ['front']);
  assert.deepEqual(at({ hold: 0.05 }), ['front'], 'hardly held, then back past it: a Flip');
});

test('a Segmented Roll: held still upside down, either way; one round an object is a Side Loop', () => {
  for (const dir of [1, -1]) {
    const roll = (hold) => scripted([[0.5, 0, 0, 0, 3, 0], [0.4, dir * 450, 0, 0, 2, 1], [hold, 0, 0, 0, 1, 0], [0.4, dir * 450, 0, 0, 1, -1]]);
    for (const hold of [0.45, 0.8, 1.5]) assert.deepEqual(roll(hold), ['segroll'], hold + ' s');
    assert.deepEqual(roll(0.1), ['roll']);
  }
  const bar = [slab(-3, -0.3, 4, 3, 0.3, 4.2)];
  const side = [[0.4, 0, 0, 0, 1, 0], [0.4, 225, 0, 0, 0, 2.5, 3], [0.4, 225, 0, 0, 0, 2.5, -3], [0.5, 0, 0, 0, 0, 0, -0.2], [0.4, 225, 0, 0, 0, -2.5, -3], [0.4, 225, 0, 0, 0, -3, 3]];
  assert.deepEqual(scripted(side, { x: -1, z: 3, cols: bar }), ['sideloop']);
});

test('a 540 Half Matty: a roll and a half, half a flip forwards, out backwards, over open ground', () => {
  // The nose points back once it is over: on the way it came is backwards.
  const way = ({ roll = 540, pitch = 180, out = 4, stop = 0.05, after = [] } = {}) => scripted([[0.5, 0, 0, 0, 3, 0], [Math.abs(roll) / 700, 700 * Math.sign(roll), 0, 0, 2, 1], [stop, 0, 0, 0, 1, 0],
    [pitch / 500, 0, 500, 0, out / 2, -1], [0.4, 0, 0, 0, out, 0], ...after]);
  for (const roll of [540, -540, 500, 560]) assert.deepEqual(way({ roll }), ['halfmatty540'], roll + ' degrees');
  assert.deepEqual(way({ after: [[0.6, 0, 600, 0, 2, 0]] }), ['halfmatty540', 'front'], 'the flip after it is its own');
  for (const roll of [360, 720, 591]) assert.ok(!way({ roll }).includes('halfmatty540'), roll + ' degrees');
  assert.ok(!way({ out: -4 }).includes('halfmatty540'), 'never flew backwards');
  assert.ok(!way({ roll: 180 }).includes('halfmatty540'), 'half a roll');
});

test('a Mavvy Roll: under an object, back over it with a full roll, and under it again; without the roll it is none', () => {
  // Round a bar, nose first; the way back over it is flown backwards or not.
  const way = ({ roll = 360, back = true, hang = 0.1, pull = 55, tilt = 0, yaw = 0, bar = 4 } = {}) => {
    let x = -3, z = 3;
    const l = [], to = (u, w, t, r = 0, p = 0, y = 0) => { l.push([t, r / t, p / t, y / t, (u - x) / t, (w - z) / t]); x = u; z = w; };
    to(-2.4, 3, 0.2, 0, tilt); to(1.6, 3, 0.7); to(2.4, 4.2, 0.35, 0, -pull, yaw); to(1.8, 5.4, 0.35, 0, 2 * pull); to(0.5, 5.9, 0.4, roll / 2); to(-0.8, 5.4, 0.4, roll / 2);
    if (back) { to(-1.6, 4.2, 0.35, 0, 0, yaw); to(-1.2, 3, 0.4, 0, -pull); l.push([hang, 0, 0, 0, 0, 0]); to(2, 2.8, 0.8); } else to(-6, 5, 1.2);
    return scripted(l, { x: -3, z: 3, cols: [slab(0, -1, bar, 1, 1, bar + 0.2)] });
  };
  assert.deepEqual(way(), ['mavvyroll']);
  for (const tilt of [30, 40]) assert.deepEqual(way({ tilt }), ['mavvyroll'], 'in under it nose down ' + tilt);
  assert.deepEqual(way({ bar: 5.65 }), ['mavvyroll'], 'well below it');
  assert.ok(!way({ pull: 0, yaw: 180 }).includes('mavvyroll'), 'a lap round it, turned about at each end');
  assert.deepEqual(way({ roll: -380 }), ['mavvyroll']);
  assert.deepEqual(way({ pull: 0 }), ['mavvyroll'], 'one loop, one trick, however gentle the pull');
  assert.deepEqual(way({ back: false }), ['roll'], 'never back under it');
  assert.deepEqual(way({ hang: 2.5 }), ['roll'], 'hung about before it went back under');
  assert.ok(!way({ roll: 0 }).includes('mavvyroll'), 'no roll');
  assert.ok(!way({ roll: 180 }).includes('mavvyroll'), 'half a roll');
});

test('a trick flown while a held flip waits to be a Rewind: both paid, in the order flown', () => {
  const post = [slab(0.8, 0.3, 0, 1.1, 0.6, 5)];
  const way = (hold, gap, turn, v = 0, cols = post) => scripted([[0.8, 0, 0, 0, 2, 0], [0.36, 0, 500, 0, 2, 0], [hold, 0, 0, 0, 1, 0], [0.36, 0, 500, 0, v, 0],
    [gap, 0, 0, 0, v, 0], ...turn.map((r) => [...r, v, 0]), [2, 0, 0, 0, v, 0]], { cols });
  const next = { roll: [[0.6, 600, 0, 0]], back: [[0.6, 0, -600, 0]], front: [[0.6, 0, 600, 0]], yawspin: [[0.6, 0, 0, 600]], segroll: [[0.36, 500, 0, 0], [0.45, 0, 0, 0], [0.36, 500, 0, 0]] };
  for (const [id, turn] of Object.entries(next)) for (const gap of [0.2, 0.4, 0.8]) for (const v of [0, 1]) {
    assert.deepEqual(way(0.45, gap, turn, v), ['segflip', id], `${id} ${gap} s after, at ${v} m/s`);
  }
  for (const id of ['roll', 'back', 'front']) for (const gap of [0.04, 0.1, 0.14]) assert.deepEqual(way(0.45, gap, next[id]), ['segflip', id], id + ' straight after');
  for (const id of ['roll', 'back', 'yawspin']) assert.deepEqual(way(0.24, 0.4, next[id]), ['front', id], id + ' after one held too short');
  // A flip or a roll flown straight into a stopped one, in open air.
  for (const [id, turn] of [['front', [0.6, 0, 600, 0]], ['roll', [0.6, 600, 0, 0]]]) {
    assert.deepEqual(scripted([[0.5, 0, 0, 0, 1, 0], [...turn, 1, 0], [0.08, 0, 0, 0, 1, 0], [0.36, 0, 500, 0, 1, 0], [0.45, 0, 0, 0, 1, 0], [0.36, 0, 500, 0, 1, 0]]), [id, 'segflip']);
  }
});

test('a held flip called with the next move under way is paid once', () => {
  const post = [slab(-0.1, -0.7, 0, 0.1, -0.4, 7)];
  const way = (hold, gap, after) => scripted([[0.4, 0, 0, 0, 3, 0], [0.3, 0, 600, 0, 3, 0], [hold, 0, 0, 0, 0, 0], [0.3033, 0, 600, 0, 0, 0], [gap, 0, 0, 0, 0, 0],
    ...after.map((r) => [...r, 0, 0]), [3, 0, 0, 0, 0, 0]], { x: -0.9, cols: post });
  for (const gap of [0.02, 0.1, 0.15]) {
    for (const [after, then] of [[[[0.4, 0, 0, 500]], []], [[[0.36, 500, 0, 0], [0.36, -500, 0, 0]], []], [[[0.76, 0, 0, 500]], ['yawspin']],
      [[[0.724, 500, 0, 0]], ['roll']], [[[0.724, 0, -500, 0]], ['back']], [[[0.724, 0, 500, 0]], ['front']]]) {
      assert.deepEqual(way(0.38, gap, after), ['segflip', ...then], `${gap} s, then ${JSON.stringify(after)}`);
    }
  }
});

test('a Roll that is no Mavvy Roll is paid when the quad has flown away, before the next one', () => {
  const bar = [slab(-0.3, -3, 3, 0.3, 3, 3.3)];
  const l = [[0.1, 0, 350, 0, 3, 0], [0.9, 0, 0, 0, 3, 0], [0.1, 0, -350, 0, 0, 4], [0.4, 0, 0, 0, 0, 4], [1 / 3, 0, 0, 0, -3, 0], [0.5, 720, 0, 0, -3, 0]];
  assert.deepEqual(scripted([...l, [0.3, 0, 0, 0, -3, 0], [0.6, 0, 0, 640, -3, 0], [1, 0, 0, 0, -3, 0]], { x: -2, z: 2.3, cols: bar }), ['roll', 'yawspin']);
});

test('a Rewind comes back past the object itself; a held flip that could have been a Matty is still Segmented', () => {
  const held = [[0.8, 0, 0, 0, 2, 0], [0.36, 0, 500, 0, 1.2, 0], [0.45, 0, 0, 0, 0.3, 0], [0.36, 0, 500, 0, 0.3, 0]], back = [[0.4, 0, 0, 0, 0, 0], [2, 0, 0, 0, -3, 0]];
  const post = slab(0.8, 0.3, 0, 1.1, 0.6, 5), other = slab(0.8, 3, 0, 1.1, 3.3, 5);
  assert.deepEqual(scripted([...held, ...back], { cols: [post] }), ['rewind']);
  // A whole turn before it, and a touch right side up before the way back: still one.
  assert.deepEqual(scripted([[0.72, 0, 0, 500, 0, 0], [0.5, 0, 0, 0, 0, 0], ...held, ...back], { cols: [post], each: (s, t) => { if (t > 3.4 && t < 3.42) s.contactFlags = 1; } }), ['yawspin', 'rewind']);
  for (const m of [2, 6]) assert.deepEqual(scripted([...held, [m / 4, 0, 0, 0, 0, 0, -4], ...back], { cols: [post] }), ['segflip'], m + ' m off to the side');
  assert.deepEqual(scripted([...held, [0.75, 0, 0, 0, 0, 0, 4], ...back], { cols: [post, other] }), ['segflip'], 'past another one');
  assert.deepEqual(scripted([...held, ...back], { z: 2, cols: [slab(0.8, -0.3, 0, 1.4, 0.3, 0.6)] }), ['segflip'], 'over a crate and back over it');
});

test('a Roll beside a post and half a turn are no Whiplash', () => {
  const post = [slab(-0.1, 0.5, 0, 0.1, 0.7, 6)], v = 4;
  const roll = [0.5, 720, 0, 0, v, 0], turn = [0.36, 0, 0, 500, v, 0];
  for (const gap of [0.04, 0.1, 0.2, 0.3]) for (const w of [[roll, turn], [turn, roll]]) for (const way of [1, -1]) {
    const l = [[0.4, 0, 0, 0, v, 0], w[0], [gap, 0, 0, 0, v, 0], w[1], [0.6, 0, 0, 0, v, 0]].map((r) => [r[0], r[1], r[2], r[3] * way, ...r.slice(4)]);
    assert.deepEqual(scripted(l, { x: -3, cols: post }).filter((x) => x !== 'prox'), ['roll'], `gap ${gap}, ${w[0] === roll ? 'roll first' : 'turn first'}`);
  }
});

test('a Ham Spin after a long roll is no 540 Half Matty', () => {
  assert.deepEqual(scripted([[0.4, 0, 0, 0, 4, 0], [0.9, 600, 0, 0, 4, 0], [0.06, 0, 0, 0, 4, 0], [0.6, 0, 0, 600, 4, 0], [0.08, 0, 0, 0, 4, 0], [0.4, 0, 450, 0, 4, 0], [1, 0, 0, 0, 4, 0]]), ['ham']);
});

// The second sitting's tricks (2026-12-24), scripted in open air.
const HALF_TURN = [0.36, 0, 500, 0];
test('turned upside down and held: back the way it came is an invert, on round a Segmented one', () => {
  for (const sg of [1, -1]) {
    assert.deepEqual(fly(turns([[0.36, 0, sg * 500, 0], [0.5, 0, 0, 0], [0.36, 0, -sg * 500, 0]])).ids, ['flipinvert']);
    assert.deepEqual(fly(turns([[0.36, 0, sg * 500, 0], [0.5, 0, 0, 0], [0.36, 0, sg * 500, 0]])).ids, ['segflip']);
    assert.deepEqual(fly(turns([[0.36, sg * 500, 0, 0], [0.5, 0, 0, 0], [0.36, -sg * 500, 0, 0]])).ids, ['rollinvert']);
    assert.deepEqual(fly(turns([[0.36, sg * 500, 0, 0], [0.5, 0, 0, 0], [0.36, sg * 500, 0, 0]])).ids, ['segroll']);
  }
  assert.deepEqual(fly(turns([HALF_TURN, [0.5, 0, 0, 0], [0.36, 0, -500, 0]]), { acro: 0 }).ids, [], 'Acro only');
  assert.deepEqual(fly(turns([[0.36, 0, 500, 0], [0.36, 0, -500, 0]])).ids, [], 'not held');
});

test('an Inverted Uh-uh swings its yaw three times upside down: two swings are none, one way round is a Ham Spin', () => {
  const uh = (...yaw) => fly(turns([HALF_TURN, ...yaw.map((v) => [Math.abs(v) / 400, 0, 0, Math.sign(v) * 400]), [0.36, 0, 500, 0]])).ids;
  assert.deepEqual(uh(80, -150, 70), ['uhuh']);
  assert.deepEqual(uh(-80, 150, -70), ['uhuh']);
  assert.ok(!uh(150, -150).includes('uhuh'));
  assert.ok(!uh(80, -110, 30).includes('uhuh'));
  assert.deepEqual(uh(360), ['ham']);
});

// Rolled over and back in 0.5 s, 2 m/s, between two posts w apart (x 1.5 m on).
const knife = (deg, w, o = {}) => {
  const S = turns([[0.12, deg / 0.12, 0, 0], [0.25, 0, 0, 0], [0.12, -deg / 0.12, 0, 0]]);
  const at = (x, y, r = 0.03) => ({ min: { x: (-y - r) * WS, y: 0, z: (-x - r) * WS }, max: { x: (-y + r) * WS, y: 20 * WS, z: (-x + r) * WS } });
  const cols = o.one ? [at(1.5, 0.1)] : [at(1.5, w / 2 + 0.03), at(1.5, -w / 2 - 0.03)];
  for (const x of S) { x.s.wy = 10 * WS; x.s.colliders = cols; }
  return fly(S).ids;
};
test('a Knife Edge: on its side through a narrow gap; not level or banked, not a wide gap, not past one post', () => {
  for (const sg of [1, -1]) assert.deepEqual(knife(sg * 90, 0.3), ['knifeedge']);
  assert.deepEqual(knife(75, 0.6), ['knifeedge']);
  assert.deepEqual(knife(50, 0.3), [], 'banked 50 degrees');
  assert.deepEqual(knife(0, 0.3), []);
  assert.deepEqual(knife(90, 1), []);
  assert.deepEqual(knife(90, 0.3, { one: true }), []);
});

// The review of the second sitting's tricks.
const uhuhTurns = (...yaw) => [HALF_TURN, ...yaw.map((v) => [Math.abs(v) / 400, 0, 0, Math.sign(v) * 400]), HALF_TURN];
test('a trick flown straight after an Inverted Uh-uh is called too', () => {
  for (const rest of [0, 0.05, 0.1]) {
    for (const [next, id] of [[[0.72, 500, 0, 0], 'roll'], [[0.72, 0, 500, 0], 'front flip'], [[0.72, 0, -500, 0], 'back flip']]) {
      const r = fly(turns([...uhuhTurns(80, -150, 70), ...(rest ? [[rest, 0, 0, 0]] : []), next]));
      assert.deepEqual(r.ids, ['uhuh', id], id + ' after ' + rest + ' s');
    }
  }
});

test('an Inverted Uh-uh counts the yaw made upside down only, and a full turn in it is a Ham Spin', () => {
  // Two swings upside down, the third in the last quarter of the flip out.
  const late = fly(turns([HALF_TURN, [0.375, 0, 0, 400], [0.375, 0, 0, -400], [0.18, 0, 500, 0], [0.18, 0, 500, 280]]));
  assert.ok(!late.ids.includes('uhuh'), late.ids.join());
  const ham = fly(turns(uhuhTurns(-45, 360, -45)));
  assert.deepEqual(ham.ids, ['ham']);
});

test('an Inverted Uh-uh flown before the run\'s time is paid, though it is called after it', () => {
  const T = uhuhTurns(80, -150, 70), long = T.reduce((a, x) => a + x[0], 0);
  for (const [end, score] of [[59.6, 475], [59.85, 475], [60.2, 0]]) {
    const S = turns([[end - long - 0.5, 0, 0, 0], ...T]);
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'depot');
    tr.setAcroFlight(true);
    assert.ok(tr.beginRun(runBoardKey('depot', 'abc12345', 'whoop', 'acro', 1), { core: 'bf' }));
    let t = 0;
    for (const x of S) { tr.step(x.s, x.dt || 0.004); t += x.dt || 0.004; }
    for (; t < 61.5; t += 0.004) tr.step(S[S.length - 1].s, 0.004);
    assert.equal(tr.runState(), 'done');
    assert.equal(tr.runResult().score, score, 'done at ' + end);
  }
});

test('a Knife Edge is rolled, not only nose down with a bank; and a touch in it does not pay a Roll\'s turning again', () => {
  const at = (x, y) => ({ min: { x: (-y - 0.03) * WS, y: 0, z: (-x - 0.03) * WS }, max: { x: (-y + 0.03) * WS, y: 20 * WS, z: (-x + 0.03) * WS } });
  const through = (list, x, touch) => {
    const S = turns(list), posts = [at(x, 0.18), at(x, -0.18)];
    let t = 0;
    for (const e of S) {
      e.s.wy = 10 * WS; e.s.colliders = posts;
      if (touch && t > touch && t < touch + 0.012) { e.s.contact = true; e.s.contactFlags = 2; }
      t += e.dt || 0.004;
    }
    return fly(S).ids;
  };
  // Nose down 44 degrees, banked 50 and back: over 60 degrees off level all the same.
  assert.deepEqual(through([[0.2, 0, 220, 0], [0.12, 417, 0, 0], [0.25, 0, 0, 0], [0.12, -417, 0, 0], [0.2, 0, -220, 0]], 1.9), []);
  // 435 degrees of roll, called at 1.28 s, held on its side past the posts and back.
  const over = [[0.62, 700, 0, 0], [0.5, 0, 0, 0], [0.107, -700, 0, 0]];
  assert.deepEqual(through(over, 3), ['roll']);
  assert.deepEqual(through(over, 3, 1.5), ['roll']);
});

// phases as turns(), of [seconds, roll, pitch, yaw, radius]: with a radius, it goes round a
// circle of that many metres as it yaws, tail in.
function circles(phases) {
  const S = turns(phases.map((p) => p.slice(0, 4)));
  let i = 125, x = 0, y = 0, a = 0;
  for (const e of S.slice(0, i)) { e.s.vx = e.s.speed = 0; e.s.wz = 0; }
  for (const [sec, , , yaw, R = 0] of [...phases, [1, 0, 0, 0]]) {
    for (let k = Math.round(sec / 0.004); k > 0; k--, i++) {
      const w = yaw * DEG, s = S[i].s;
      a += w * 0.004;
      s.vx = -Math.sin(a) * w * R; s.vy = Math.cos(a) * w * R; s.speed = Math.abs(w * R);
      x += s.vx * 0.004; y += s.vy * 0.004;
      s.wx = -y * WS; s.wz = -x * WS;
    }
  }
  return S;
}
test('an Open Trippy held past its 10 s: a flip, a roll or a Yaw Spin the other way straight out of it pays, and the spin does not again', () => {
  for (const sec of [11, 12, 12.4, 13, 14, 21]) {
    const spin = [sec, 0, 0, 286, 0.8];
    assert.deepEqual(fly(circles([spin])).ids, ['opentrippy'], sec + ' s');
    for (const [p, id] of [[[0.72, 0, 500, 0], 'front flip'], [[0.72, 0, -500, 0], 'back flip'], [[0.72, 500, 0, 0], 'roll'], [[1, 0, 0, -400], 'yawspin']]) {
      assert.deepEqual(fly(circles([spin, p])).ids, ['opentrippy', id], sec + ' s, then ' + id);
    }
  }
});
test('a back flip with half a turn made upside down, straight out of a held spin, pays, whichever way it turned', () => {
  for (const sec of [11, 12, 13.3]) for (const yaw of [450, -450]) {
    assert.deepEqual(fly(circles([[sec, 0, 0, 286, 0.8], [0.4, 0, -450, 0], [0.4, 0, 0, yaw], [0.4, 0, -450, 0]])).ids, ['opentrippy', 'back flip'], sec + ' s, ' + yaw);
  }
});
test('a spin that ended on Angle is over: back on Acro in the middle of a new one, the new one pays', () => {
  const S = circles([[12, 0, 0, 286, 0.8], [5, 0, 0, 0], [9, 0, 0, 286, 0.8]]);
  const d = makeDetector(), at = [];
  resetDetector(d, S[0].s);
  for (const { s, dt, t } of S) {
    d.acro = t > 12.6 && t < 17.8 ? 0 : 1;
    if (stepDetector(d, s, dt) === 'opentrippy') at.push(t);
  }
  assert.equal(at.length, 2, at.join(' '));
});

// The logs of 2026-12-23's fourth sitting.
test('a Cube flown with a stop in it is one Cube, on Acro: Bando 55.5 s', () => {
  const { d, ids, calls } = fly(samples('cube-paused'));
  assert.deepEqual(ids, ['rubik'], JSON.stringify(calls));
  assert.equal(d.lastMerge.segs, 2);
  assert.ok(!fly(samples('cube-paused'), { acro: 0 }).ids.includes('rubik'), 'Angle, as it was');
});

test('an Immelmann with a half roll of 105 to 135 degrees is a weak one: Depot 25.7 s', () => {
  // Is the Immelmann called a weak one?
  const weak = (S) => { const d = makeDetector(); resetDetector(d, S[0].s); for (const { s, dt } of S) if (stepDetector(d, s, dt) === 'immelmann') return d.lastSloppy; return null; };
  const real = fly(samples('immelmann-short-roll'));
  assert.ok(real.ids.includes('immelmann') && !real.ids.includes('snapback'), real.ids.join());
  assert.equal(weak(samples('immelmann-short-roll')), 1);
  assert.ok(!fly(samples('immelmann-short-roll'), { acro: 0 }).ids.includes('immelmann'), 'Angle, as it was');
  // Scripted: half a back flip climbing, then the roll.
  const way = (roll) => {
    let sloppy = null;
    const ids = scripted([[0.5, 0, 0, 0, 6, 0], [0.45, 0, -400, 0, 2, 4], [roll / 450, 450, 0, 0, -4, 0], [1, 0, 0, 0, -4, 0]], { seen: (d, id) => { if (id === 'immelmann') sloppy = d.lastSloppy; } });
    return [ids, sloppy];
  };
  for (const [roll, sloppy] of [[180, 0], [150, 0], [140, 0], [130, 1], [125, 1]]) assert.deepEqual(way(roll), [['immelmann'], sloppy], roll + ' degrees');
  // Out on its side (tilted over 60 degrees) is still a Snapback.
  assert.deepEqual(way(100)[0], ['snapback'], '100 degrees');
});

test('a Trippy Spin round a pole pays once however long it is held; a new one pays once the old one has ended', () => {
  const pole = [{ min: { x: -0.17, y: 0, z: 0.8 * WS - 0.17 }, max: { x: 0.17, y: 20 * WS, z: 0.8 * WS + 0.17 } }];
  const round = (list) => { const S = circles(list); for (const e of S) e.s.colliders = pole; return fly(S).ids; };
  for (const sec of [4, 11, 21, 32]) assert.deepEqual(round([[sec, 0, 0, 286, 0.8]]), ['trippy'], sec + ' s');
  assert.deepEqual(round([[12, 0, 0, 286, 0.8], [0.72, 0, 500, 0]]), ['trippy', 'front flip'], 'a flip out of it');
  // Slowed under 90 degrees a second: 0.3 s is the same spin, 0.7 s its end.
  assert.deepEqual(round([[4, 0, 0, 286, 0.8], [0.3, 0, 0, 60, 0.8], [4, 0, 0, 286, 0.8]]), ['trippy'], 'slowed for 0.3 s');
  assert.deepEqual(round([[4, 0, 0, 286, 0.8], [0.7, 0, 0, 60, 0.8], [4, 0, 0, 286, 0.8]]), ['trippy', 'trippy'], 'slowed for 0.7 s');
});

test('an Immelmann whose half roll hesitates is named by the whole of it; one left short is a weak one, called before what comes after', () => {
  const pull = [[0.5, 0, 0, 0, 6, 0], [0.45, 0, -400, 0, 2, 4], [0.45, 0, 0, 0, -4, 0]], still = (t) => [t, 0, 0, 0, -4, 0], roll = (deg) => [deg / 450, 450, 0, 0, -4, 0];
  const named = (way) => { const got = []; scripted([...pull, ...way], { seen: (d, e) => got.push(e + (d.lastSloppy ? ' weak' : '')) }); return got; };
  assert.deepEqual(named([roll(180), still(1)]), ['immelmann']);
  for (const [a, b] of [[120, 30], [130, 50]]) assert.deepEqual(named([roll(a), still(0.2), roll(b), still(1)]), ['immelmann'], a + ' and ' + b);
  assert.deepEqual(named([roll(120), still(1)]), ['immelmann weak']);
  for (const t of [0.3, 0.6]) assert.deepEqual(named([roll(120), still(t), [0.72, 0, 500, 0, -2, 0], still(1)]), ['immelmann weak', 'flip'], 'a flip ' + t + ' s after');
  // Half a roll of 150 after a pull that climbed too little is not a weak one.
  const low = []; scripted([[0.5, 0, 0, 0, 4, 0], [0.45, 0, -400, 0, 2, 1], [150 / 450, 450, 0, 0, -3, 1], [1, 0, 0, 0, -3, 0]], { seen: (d, e) => low.push(e) });
  assert.deepEqual(low, ['snapback']);
});

test('after a hit the next trick counts as soon as the quad is steady: flown on in a turn, or at rest on something', () => {
  // A 4 ms graze in a turn that goes on, then a roll.
  const graze = (a, b) => (s, t) => { if (t >= a && t < b) s.contactFlags = 2; };
  for (const w of [35, 60, 90]) {
    const got = scripted([[0.5, 0, 0, 0, 2, 0], [0.5, 0, 0, 90, 2, 0], [2, 0, 0, w, 2, 0], [0.72, 500, 0, 0, 2, 0], [1, 0, 0, 0, 2, 0]], { z: 10, each: graze(0.8, 0.804) });
    assert.equal(got.at(-1), 'roll', w + ' degrees a second');
  }
  // Down on a box still turning, two seconds there, and a flip straight off it.
  const sit = (s, t) => { if (t >= 1.1 && t < 3.1) { s.contactFlags = 2; s.clearance = 0; s.throttle = 0; } };
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 2, 0], [0.3, 0, 100, 0, 2, 0], [0.3, 0, -100, 0, 1, 0], [2, 0, 0, 0, 0, 0], [0.72, 0, 500, 0, 1, 2], [1, 0, 0, 0, 2, 0]], { z: 10, each: sit }), ['front']);
  // A hit still ends the trick under way: the rest of a flip is nothing.
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 2, 0], [0.2, 0, 500, 0, 2, 0], [0.8, 0, 500, 0, 2, 0], [1, 0, 0, 0, 2, 0]], { z: 10, each: graze(0.7, 0.704) }), []);
  // And the tumble beside a wall is no Proximity.
  const wall = [slab(-20, 1.3, 0, 60, 1.6, 30)];
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 9, 0], [0.3, 0, 0, 200, 9, 0, 4], [0.6, 0, 500, 0, 9, 0, -0.3], [1, 0, 500, 0, 9, 0, -5], [1.5, 0, 0, 0, 2, 0]], { z: 10, cols: wall, each: graze(0.79, 0.8) }), []);
});

test('Acro has no Building Dive: nothing for one, no points, not on the lists of tricks', () => {
  assert.ok(!ACRO_TRICKS.some((t) => t.id === 'dive'));
  assert.equal(ACRO_TRICKS.length, 39);
  assert.equal(trickPoints('dive', false, 1), 0);
  assert.equal(trickPoints('dive', false, 0), 100);
  assert.ok(!trickLineupText().includes('Dive'));
  const way = [[0.3, 0, 0, 0, 5, 0], [1.2, 0, 0, 0, 5, -8], [0.6, 0, 0, 0, 3, 0]];
  assert.deepEqual(scripted(way, { z: 14 }), []);
  assert.deepEqual(scripted(way, { z: 14, acro: 0 }), ['dive']);
  // The one Acro call in the owner's logs and reps: a bad Inverted Uh-uh that fell, 3 s in.
  assert.deepEqual(fly(samples('dive-rep')).ids, []);
});

test('a hit in the middle of a trick ends it, and the spin it sets off is no trick: Bando 7.6 s and 55.0 s', () => {
  assert.deepEqual(fly(samples('wall-tumble-flip')).ids, []);
  assert.deepEqual(fly(samples('wall-tumble-juicy')).ids, []);
  // Struck 0.1 s into a turn, far above the floor, with a whole flip or roll after it.
  for (const w of [[0.9, 0, 500, 0], [0.9, 500, 0, 0]]) for (const flag of [1, 2]) assert.deepEqual(fly(near(turns([w]), 0.6, 0.604, 5, flag)).ids, [], 'flag ' + flag);
  // Steadied (it is upside down there: 0.42 s), the next one counts.
  assert.deepEqual(fly(near(turns([[0.3, 0, 500, 0], [0.5, 0, 0, 0], [0.72, 0, 500, 0]]), 0.6, 0.604, 5, 2)).ids, ['front flip']);
});

test('a sudden stop is a hit, though no touch is reported', () => {
  // The Depot, 22.67 s: 5.3 m/s to 1.8 in one sample, no flag. The tumble was a Juicy Flick.
  assert.deepEqual(fly(samples('sudden-stop')).ids, []);
  const flip = (drop, w) => scripted([[0.5, 0, 0, 0, 6, 0], [0.5, ...w, 6, 0], [1, ...w, 6, 0], [1.5, 0, 0, 0, 1, 0]], { z: 10, each: (s, t) => { if (t > 0.8) { s.vx = s.speed = 6 - drop; } } });
  for (const w of [[500, 0, 0], [0, 500, 0], [0, 0, 500]]) assert.deepEqual([flip(3.1, w).length, flip(2.9, w).length > 0], [0, true], w.join());
  // A Matty through it is none either, as with a touch.
  const way = (stop) => scripted([[0.4, 0, 0, 0, 1, 0], [0.4, 450, 0, 0, 1, 0], [0.1, 0, 0, 0, 1, 0], [0.4, 0, 450, 0, 0.2, 0], [1, 0, 0, 0, 4, 0]], { cols: [slab(1.5, -3, 3.6, 4, 3, 3.8)], each: (s, t) => { if (stop && t > 1.1 && t < 1.112) s.vx -= 3.6; } });
  assert.deepEqual([way(0), way(1).includes('halfmatty')], [['halfmatty'], false]);
  // Thrown back as fast as it came is a hit as well.
  assert.deepEqual(flip(12, [500, 0, 0]), []);
  // Flying straight when it hits: what it is set turning by is no trick either.
  assert.deepEqual(scripted([[0.5, 0, 0, 0, 6, 0], [0.9, 0, 500, 0, 2, 0], [1.5, 0, 0, 0, 2, 0]], { z: 10, each: (s, t) => { if (t > 0.49) s.vx = s.speed = 2; } }), []);
  // Angle: as it was.
  assert.ok(scripted([[0.5, 0, 0, 0, 6, 0], [0.72, 0, 500, 0, 6, 0], [1.5, 0, 0, 0, 2, 0]], { z: 10, acro: 0, each: (s, t) => { if (t > 0.8) s.vx = s.speed = 1; } }).length);
});

test('one spin, one pay, whatever it is called: a better name pays only what it has over the first', () => {
  const pole = [{ min: { x: -0.17, y: 0, z: 0.8 * WS - 0.17 }, max: { x: 0.17, y: 20 * WS, z: 0.8 * WS + 0.17 } }];
  const run = (list, cols) => {
    const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'depot');
    tr.setAcroFlight(true);
    assert.ok(tr.beginRun(runBoardKey('depot', 'abc12345', 'whoop', 'acro', 1), { core: 'bf' }));
    const got = [];
    for (const { s, dt } of circles(list)) { s.colliders = cols; const e = tr.step(s, dt || 0.004); if (e && TRICK_BY_ID[e]) got.push(e); }
    return [got, tr.endRun('end').score];
  };
  // Slow, then fast enough for a Trippy Spin: 75 when it is a Yaw Spin (indoors), the rest when it is that.
  const slow = [9, 0, 0, 100, 0.8], fast = [8, 0, 0, 286, 0.8], spot = [8, 0, 0, 286, 0];
  assert.deepEqual(run([slow], pole), [['yawspin'], 75]);
  assert.deepEqual(run([fast], pole)[1], 625, 'round a pole, x1.25');
  assert.deepEqual(run([slow, fast], pole), [['yawspin', 'trippy'], 625]);
  assert.deepEqual(run([slow, fast], null), [['yawspin', 'opentrippy'], 250]);
  assert.deepEqual(run([spot, fast], null), [['yawspin', 'opentrippy'], 250]);
  // Slower than 90 degrees a second it is still one spin.
  assert.deepEqual(run([[14, 0, 0, 85, 0.8]], null), [['yawspin'], 75]);
  assert.deepEqual(run([[9, 0, 0, 85, 0.8], fast], null), [['yawspin', 'opentrippy'], 250]);
  // Two turns with a stop of a quarter of a second, however it is trimmed in pitch there, are two.
  for (const p of [0, 20]) assert.deepEqual(run([[1.1, 0, 0, 400], [0.25, 0, p, 0], [1.1, 0, 0, 400]], null)[0], ['yawspin', 'yawspin'], p + ' deg/s of pitch');
  // The first called only once the second is under way.
  for (const p of [40, 80]) for (const gap of [0.35, 0.45]) assert.deepEqual(run([[6, 0, 0, 286], [gap, 0, p, 0], [2, 0, 0, 286]], null)[0], ['yawspin', 'yawspin'], 'held, ' + p + ' deg/s of pitch for ' + gap + ' s');
  // A fourth Yaw Spin pays nothing; the better trick it goes on to be pays in full, a hit in it halves the streak.
  const tr = createTricks({ document: null, storage: null, muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'depot');
  for (let k = 0; k < 3; k++) tr._award('yawspin', { dt: 4 });
  assert.equal(tr._award('yawspin', { dt: 4, spin: 1 }), 0);
  assert.ok(tr._award('opentrippy', { dt: 1, spin: 1 }) >= 250);
  assert.equal(Math.round(tr._award('yawspin', { dt: 4, spin: 2 })), 0);
  // Stopped between them, they are two spins.
  assert.deepEqual(run([spot, [0.6, 0, 0, 0], fast], null)[0], ['yawspin', 'opentrippy']);
  assert.ok(run([spot, [0.6, 0, 0, 0], fast], null)[1] > 250);
});

test('an Immelmann whose roll hesitates: called at once on Angle, as before (the wait for the whole roll is Acro\'s)', () => {
  const PI = Math.PI;
  const d = makeDetector(), out = [];
  d.acro = 0;
  let q = [0, 0, 0, 1], wy = 10, t = 0;
  // Half a loop back, 0.5 s still, 60 deg of roll, 0.15 s still, the other 120, still.
  for (const [s, x, y] of [[0.5, 0, 0], [0.6, 0, -PI / 0.6], [0.5, 0, 0], [0.15, 400 * PI / 180, 0], [0.15, 0, 0], [0.3, 400 * PI / 180, 0], [2, 0, 0]]) {
    for (let n = Math.round(s / 0.004); n > 0; n--) {
      t += 0.004;
      const [a, b, c, w] = q, h = 0.002;
      q = [a + h * (w * x - c * y), b + h * (w * y + c * x), c + h * (a * y - b * x), w - h * (a * x + b * y)];
      const l = Math.hypot(...q);
      q = q.map((v) => v / l);
      const vz = y ? 5 : 0;
      wy += vz * 3.5 * 0.004;
      const id = stepDetector(d, {
        qx: q[0], qy: q[1], qz: q[2], qw: q[3], ox: x, oy: y, oz: 0, wx: 0, wy, wz: -2.5 * t, vx: 3, vy: 0, vz, ws: 3.5,
        clearance: 5, throttle: 0.4, armed: true, contactFlags: 0, colliders: null, gaps: null,
      }, 0.004);
      if (id) out.push([id, t]);
    }
  }
  assert.deepEqual(out.map((c) => c[0]), ['immelmann']);
  assert.ok(out[0][1] < 2.2 + 0.25, String(out[0][1])); // the roll ends at 2.2 s
});

test('the all-out runs of 2026-12-30: one back flip pays once, a crash is no Split-S, an Orbit leaves the flips after it', HERE, () => {
  assert.deepEqual(fly(samples('loop-floated-house')).ids, ['powerloop'], 'House 25.7 s, held upside down over the object');
  assert.deepEqual(fly(samples('loop-floated-playground')).ids, ['powerloop'], 'Playground 40.8 s');
  assert.ok(!fly(samples('crash-no-splits')).ids.includes('splits'), 'Playground 45.7 s: a banked turn, a wall, and down on its side');
  // Two front flips over the bar straight out of an Orbit, all one segment cut at its cap.
  assert.deepEqual(fly(samples('orbit-then-power')).ids.slice(-2), ['orbit', 'powermatty'], 'Playground 12.4 and 13.2 s');
});

// Free Fly (createTricks setNamesOnly): the same flights through the same
// detector call the same tricks, for nothing.
test('setNamesOnly: every clip calls what it calls in free flight, in the same order, each named, with no points and nothing stored', () => {
  let called = 0;
  for (const { name } of CLIPS) {
    const S = samples(name);
    const play = (free) => {
      const kept = [], evs = [];
      const tr = createTricks({ document: null, storage: { getItem: () => null, setItem: (k, v) => kept.push(v), removeItem() {} }, muted: () => true, now: () => tr.simTime() });
      tr.setActive(true, 'depot'); tr.setAcroFlight(true); tr.setAngleMode(false);
      if (free) tr.setNamesOnly('acro');
      kept.length = 0;
      tr.resetDetector(S[0].s);
      for (const { s, dt } of S) {
        const ev = tr.step(s, dt);
        if (!TRICK_BY_ID[ev]) continue;
        evs.push(ev);
        if (free) assert.ok(tr.popQueue().some(Boolean) && !tr.popQueue().some((p) => /[+]/.test(p)), name + ': ' + tr.popQueue());
      }
      return { evs, kept, points: [tr.comboPoints(), tr.session(), tr.runScore()] };
    };
    const free = play(true);
    assert.deepEqual(free.evs, play(false).evs, name);
    assert.deepEqual([free.kept, free.points], [[], [0, 0, 0]], name);
    called += free.evs.length;
  }
  assert.ok(called > 50, 'tricks called: ' + called);
});
