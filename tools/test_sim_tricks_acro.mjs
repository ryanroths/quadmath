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
  LOCKOUT_S, LOCKOUT_ACRO_S, HOLD_ACRO_S, takeWaiting, mergeFeat,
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

test('the stall\'s cap: upside down 1.2 s at the most, creeping over or stopped dead; past it a flip pays nothing', () => {
  assert.equal(SLOW_FLIP.invMaxS, 1.2);
  // 90 to 270 degrees is upside down: the stall, and 0.2-0.4 s around it.
  assert.deepEqual(fly(stalled(0.8)).ids, ['front flip'], 'creeping, upside down about 1.1 s');
  assert.deepEqual(fly(stalled(1.1)).ids, [], 'about 1.4 s: half a flip, a flight upside down, the other half');
  const stop = (sec, sg = 1) => fly(turns([[0.36, 0, sg * 500, 0], [sec, 0, 0, 0], [0.36, 0, sg * 500, 0]]));
  for (const sec of [0.2, 0.4, 0.5, 0.6, 0.75]) {
    assert.deepEqual(stop(sec).ids, ['front flip'], 'stopped ' + sec + ' s');
    assert.deepEqual(stop(sec, -1).ids, ['back flip'], 'stopped ' + sec + ' s');
  }
  for (const sec of [0.9, 1, 1.5, 2.5]) assert.deepEqual(stop(sec).ids, [], 'stopped ' + sec + ' s: neither half pays');
});

test('a flip stopped anywhere on the way round is one Flip', () => {
  for (const at of [60, 80, 90, 100, 120, 180, 240, 270, 290]) for (const sec of [0.1, 0.2, 0.4]) {
    const r = fly(turns([[at / 400, 0, 400, 0], [sec, 0, 0, 0], [(360 - at) / 400, 0, 400, 0]]));
    assert.deepEqual(r.ids, ['front flip'], at + ' degrees, ' + sec + ' s');
  }
  assert.deepEqual(fly(turns([[0.225, 0, 400, 0], [0.2, 0, 0, 0], [0.675, 0, 400, 0]]), { acro: 0 }).ids, [], 'Angle, as it was');
});

test('a stopped flip read from two pieces: named its own way, and never over a trick the second piece is', () => {
  // 90 degrees back, a stop, 270 more, then 280 forward.
  assert.deepEqual(fly(turns([[0.225, 0, -400, 0], [0.2, 0, 0, 0], [0.675, 0, -400, 0], [0.05, 0, 0, 0], [0.7, 0, 400, 0]])).ids, ['back flip']);
  assert.deepEqual(fly(turns([[0.225, 0, 400, 0], [0.2, 0, 0, 0], [0.675, 0, 400, 0], [0.05, 0, 0, 0], [0.72, 500, 0, 0]])).ids, ['rubik']);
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

// Every clip, and runs of turns, pauses, close passes, touches, crashes and
// respawns, on an Angle board: the calls (id, seconds) and the run's score.
// The numbers are main's before the Acro rules (fe53bd0's sim-tricks.js run
// on this same list), so an Acro rule that leaks into Angle shows here (a merged
// Matty's end and a waiting trick's pay have tests of their own).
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
  const now = angleFlights({ createTricks });
  assert.ok(ANGLE_BEFORE.filter((x) => x[2] > 0).length >= 5, 'flights that score');
  assert.deepEqual(now, ANGLE_BEFORE);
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

test('a Matty split at a pause: its end backwards is asked on Acro, not on Angle', () => {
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
