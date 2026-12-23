// The Acro trick rules (det.acro, Acro board version 2): what the owner flew
// on 2026-12-23, moment by moment, through the detector. The clips are the
// samples the page gave it (tools/cut_trick_clips.mjs). Node only.
//   node --test tools/test_sim_tricks_acro.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  makeDetector, resetDetector, stepDetector, createTricks, TRICK_BY_ID, matchSpec, PHASE_SPECS, SLOW_FLIP, BACK_END_S, runBoardKey, slowFlip, HIST_W,
} from '../sim-tricks.js';
import { COLS, sampleAt, unpackF32 } from '../sim-trick-log.js';

const DEG = Math.PI / 180, WS = 3.5;
const { clips: CLIPS } = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/acro-20261223.clips.json.gz', import.meta.url))).toString());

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

test('a roll or a yaw spin inside the stall is not a stalled flip: Bando 3.9 s (a Cube to come) and the two Barani shapes', () => {
  for (const n of ['cube-shape', 'barani-shape-depot', 'barani-shape-bando']) {
    assert.ok(!fly(samples(n)).ids.some((id) => /flip/.test(id)), n + ' is no Flip: ' + fly(samples(n)).ids);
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

test('the stall\'s cap: upside down 1.2 s at the most; past it, or stopped there, a flip pays nothing', () => {
  assert.equal(SLOW_FLIP.invMaxS, 1.2);
  // 90 to 270 degrees is upside down: the creep, and 0.2-0.3 s around it.
  assert.deepEqual(fly(stalled(0.8)).ids, ['front flip'], 'upside down about 1.1 s');
  assert.deepEqual(fly(stalled(1.1)).ids, [], 'about 1.4 s: half a flip, a flight upside down, the other half');
  assert.deepEqual(fly(turns([[0.36, 0, 500, 0], [0.8, 0, 0, 0], [0.36, 0, 500, 0]])).ids, [], 'stopped upside down 0.8 s: two halves');
  assert.deepEqual(fly(turns([[0.36, 0, 500, 0], [1.5, 0, 0, 0], [0.36, 0, 500, 0]])).ids, [], 'stopped 1.5 s');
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

test('a Matty ends flying backwards: 1 m/s against the nose, level, over the last 0.16 s; a drift is not enough', () => {
  assert.equal(BACK_END_S, 0.16);
  const m = { turn: 300 * DEG, t: 1.2, climb: 1.5, up: 0.9, over: 1, under: 0, ag: 0.8, cross: 0, back: 0 };
  const score = (backEnd) => matchSpec(PHASE_SPECS.matty, { ph: [m], lead: 0, trail: 0 }, { upEnd: 0.9 }, { against: 0.8, invAg: 0.8, backEnd });
  assert.equal(score(2.4), 1, 'Depot 28.9 s');
  assert.equal(score(1), 1);
  assert.equal(score(0.5), 0, '8 cm backwards in 0.16 s');
  assert.equal(score(-2.1), 0, 'Depot 48.0 s');
  assert.equal(score(null), 1, 'not measured (Angle): not asked');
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
