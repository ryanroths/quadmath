// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Probe, not a test: does a turtle on the bf core roll on past upright and
// land on its back again? Node only, the page's own way of stepping the core.
//
// MODE=radio (default): Betaflight's crash flip on a radio's switches, as
// tools/test_sim_radio_arm.mjs flies it: on its back at rest, AUX3 (FLIP OVER
// AFTER CRASH) then AUX1 (arm) high, roll stick MAGS until the release (THR),
// then centred. One input poll per frame, stamped at the frame's wall time,
// core.advance(frameMs), anchor: the release is read at a frame boundary and
// goes in at the next poll, LAGS frames later still.
// MODE=easy / MODE=f: the page's own turtles (startEasyTurtle with the
// pilot's STICKS, or F's startFlip), stepped on the core's 4 ms samples as
// sim.html bfTurtleSample does, and on the poll otherwise.
//
// On its back the quad rests tilted to one side (the 75 at up Z -0.909, the
// 65 at -0.788): from a start roll under 180 a roll-right stick is the long way
// over (205 and 218 degrees), over 180 the short way. Findings 2026-12-07:
// issue #419 (the 65 rolled the long way at full stick lands on its back
// again; the page's own turtles at FLIP_STICK never do).
//
//   node tools/flip75_probe.mjs
//   env: MODE, CLS (75,65), FRAMES (ms), THR (0.5 = release at up Z 0.5,
//   p120 = a 120 ms flick, +50 = 50 ms after up Z passes 0), ROLLS, PITCHES,
//   SEEDS, JIT (frame jitter, +-fraction), LAGS (frames), MAGS (stick),
//   STICKS (easy: r1,r-1,p1,p-1), FMODES (easy/f: angle,acro), REST=0 (easy/f:
//   start on landing, unsettled), SLAB=1 (on a box top), OUT=file.json,
//   VERBOSE=1, TRACE=1
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBfCore, bfClassDiff } from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const rd = (p) => readFileSync(join(root, p), 'utf8');
const WASM = readFileSync(join(root, 'vendor/sim-core/sim-core.wasm'));
// As sim.html BF_CLASSES loads them: the 75 on its own diff, the 65 with its
// class card's P, I and D (65-betafpv-ryfly-1219s) on top.
const CLASSES = {
  75: { airframe: JSON.parse(rd('vendor/sim-core/airframes/fractal75.json')), diff: rd('vendor/sim-core/configs/fractal75-ryfly-2026-11-03.txt') },
  65: {
    airframe: JSON.parse(rd('vendor/sim-core/airframes/air65.json')),
    diff: bfClassDiff(rd('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), { roll: [61, 66, 44], pitch: [71, 76, 60], yaw: [61, 68, 0] }),
  },
};
const DEG = 180 / Math.PI;
const env = process.env;
const list = (s, d, f = Number) => (s ? s.split(',').map(f) : d);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function run(o) {
  const { mode, cls, frameMs, jit, seed, rollDeg, pitchDeg } = o;
  const page = mode !== 'radio';
  const world = env.SLAB ? { floorZ: -1, boxes: [{ min: [-3, -3, -1], max: [3, 3, 0] }] } : { floorZ: 0, boxes: [] };
  const core = await createBfCore({ SimCore, wasm: WASM, airframe: CLASSES[cls].airframe, diff: CLASSES[cls].diff, world });
  const sim = core.sim;
  if (page) core.setMode(o.fmode);
  const rand = mulberry(seed);
  let wall = 1000 * rand();
  const stick = { r: 0, p: 0, y: 0, t: 0 };
  const aux = new Array(12).fill(1000);
  const upZ = () => { const [, x, y] = sim.state.quat; return 1 - 2 * (x * x + y * y); };
  const leftZ = () => { const [w, x, y, z] = sim.state.quat; return 2 * (y * z + w * x); };
  const speed = () => Math.hypot(...sim.state.vel);
  // The roll, unwrapped (degrees), read on every 4 ms sample.
  let theta = null;
  const track = () => {
    const r = Math.atan2(leftZ(), upZ()) * DEG;
    if (theta === null) { theta = r; return; }
    theta += ((r - theta + 180) % 360 + 360) % 360 - 180;
  };
  const events = [];
  const note = (e) => { if (e) events.push(e); };
  let each = null, turtleFrame = false, sampled = false;
  const onSample = () => {
    if (page && turtleFrame) {
      sampled = true;
      if (core.turtlePhase != null && core.turtleAuto && core.simTimeUs >= core.lastInputUs) {
        note(core.stepTurtle(true, true));
        core.input({ ...stick }, core.simTimeUs);
      }
    }
    track();
    if (each) each();
  };
  const frame = () => {
    const ms = frameMs * (1 + (frameMs > 1 ? jit : 0) * (2 * rand() - 1));
    const tUs = core.stamp(wall);
    if (page) {
      turtleFrame = core.turtlePhase != null && core.turtleAuto;
      const onTicks = turtleFrame && sampled;
      if (!onTicks && core.turtlePhase != null) note(core.stepTurtle(true, true));
      if (!onTicks && tUs !== null) core.input({ ...stick }, tUs);
      sampled = false;
    } else if (tUs !== null) core.input({ ...stick, aux: aux.slice() }, tUs);
    core.advance(ms, true, null, onSample);
    wall += ms;
    core.anchor(wall);
  };
  const runMs = (ms) => { const end = wall + ms; while (wall < end) frame(); };
  const until = (fn, ms) => { const end = wall + ms; while (wall < end) { if (fn()) return true; frame(); } return !!fn(); };

  // Boot (a radio takes over: the link drops and comes back), then on its back
  // where it stands, as the test's flip(): q = roll about X, then pitch about Y.
  runMs(1200);
  const hr = rollDeg * Math.PI / 360, hp = pitchDeg * Math.PI / 360;
  const q = { w: Math.cos(hr) * Math.cos(hp), x: Math.sin(hr) * Math.cos(hp), y: Math.cos(hr) * Math.sin(hp), z: Math.sin(hr) * Math.sin(hp) };
  const p = sim.state.pos;
  core.teleport({ x: p[0], y: p[1], z: p[2] + 0.03 }, q);
  let rest;
  if (page && o.rest === false) {
    // The teleport lands on the next tick: one frame, then down on the floor.
    frame();
    rest = until(() => sim.state.groundClearance <= 0.04, 1000);
  } else {
    runMs(550);
    rest = until(() => upZ() < -0.5 && sim.state.groundClearance <= 0.04 && speed() < 0.3, 4000);
    runMs(1200);
  }
  const out = { mode, cls, frameMs, jit, seed, rollDeg, pitchDeg, settled: o.rest !== false, rest, back: +upZ().toFixed(3) };

  if (page) {
    const started = mode === 'f' ? core.startFlip() : core.startEasyTurtle(o.stick[0], o.stick[1], true, false);
    // Once upright (up Z over 0.9): how far it tips after, and where it ends.
    let upAt = null, minAfter = Infinity;
    const trail = [];
    each = () => {
      const u = upZ();
      if (upAt === null && u > 0.9) upAt = wall;
      if (upAt !== null && u < minAfter) minAfter = u;
      if (env.TRACE) trail.push([+wall.toFixed(1), +u.toFixed(3), core.turtlePhase, +(Math.hypot(...sim.state.omega) * DEG).toFixed(0), +sim.state.groundClearance.toFixed(4)]);
    };
    runMs(3000);
    const end = upZ();
    return Object.assign(out, {
      fmode: o.fmode, stick: o.stick.join('/'), started, events: events.join(','), up: upAt !== null,
      tipAfterUp: upAt !== null ? +(Math.acos(Math.max(-1, Math.min(1, minAfter))) * DEG).toFixed(1) : null,
      end: +end.toFixed(3), armed: !!sim.fc.armed, crashFlip: !!sim.fc.crashFlip,
      outcome: end > 0.5 ? (upAt !== null ? 'up' : 'up?') : upAt !== null && end < -0.5 ? 'double' : end < -0.5 ? 'back' : 'side',
      trail: env.TRACE ? trail : undefined,
    });
  }

  aux[2] = 2000;            // the turtle switch: AUX3, BEEPER + FLIP OVER AFTER CRASH
  runMs(300);
  aux[0] = 2000;            // the arm switch: AUX1
  out.armed = until(() => sim.fc.armed, 2500);
  out.crashFlip = !!sim.fc.crashFlip;
  theta = null;
  track();
  const theta0 = theta;
  stick.r = o.dir * o.mag;
  const t0 = wall, thr = o.thr;
  let upAt = null;
  out.upright = until(() => {
    if (upAt === null && upZ() > 0) upAt = wall;
    if (typeof thr === 'number') return upZ() > thr;
    if (thr.pulseMs !== undefined) return wall - t0 >= thr.pulseMs;
    return upAt !== null && wall - upAt >= thr.afterUpMs;
  }, 6000);
  for (let k = 0; k < o.lag; k++) frame();
  track();
  // At the release (the state the frame the stick centres): angle from upright
  // in the way it rolls (negative: not there yet), roll rate, height.
  const U = Math.round(theta / 360) * 360;
  const sgn = Math.sign(theta - theta0) || 1;
  Object.assign(out, {
    thr, dir: o.dir, mag: o.mag, lag: o.lag, travel: +(sgn * (U - theta0)).toFixed(1),
    relUpZ: +upZ().toFixed(3), relAngle: +(sgn * (theta - U)).toFixed(1), relRate: +(sgn * sim.state.omega[0] * DEG).toFixed(0),
    relMs: +(wall - t0).toFixed(1), relClr: +sim.state.groundClearance.toFixed(4),
  });
  stick.r = 0;
  // After it: the furthest past upright (maxPast), up Z at the test's 400 ms, at the end.
  let maxPast = -Infinity;
  const trail = [];
  each = () => {
    const a = sgn * (theta - U);
    if (a > maxPast) maxPast = a;
    if (env.TRACE) trail.push([+wall.toFixed(1), +a.toFixed(1), +upZ().toFixed(3), +(sim.state.omega[0] * DEG).toFixed(0), +sim.state.groundClearance.toFixed(4), sim.state.motorOut.map((m) => +m.toFixed(2)).join('/')]);
  };
  const tRel = wall;
  let at400 = null;
  while (wall - tRel < 2500) {
    frame();
    if (at400 === null && wall - tRel >= 400) at400 = upZ();
  }
  const end = upZ();
  // double: past upright, then on its back; back: it never came over.
  return Object.assign(out, {
    maxPast: +maxPast.toFixed(1), at400: +at400.toFixed(3), end: +end.toFixed(3),
    outcome: end > 0.5 ? 'up' : end < -0.5 ? (maxPast > 90 ? 'double' : 'back') : 'side',
    trail: env.TRACE ? trail : undefined,
  });
}

const MODE = env.MODE || 'radio';
const opts = [];
const thrOf = (x) => (x.startsWith('+') ? { afterUpMs: Number(x.slice(1)) } : x.startsWith('p') ? { pulseMs: Number(x.slice(1)) } : Number(x));
for (const cls of list(env.CLS, [75])) for (const frameMs of list(env.FRAMES, [1000 / 60])) for (const rollDeg of list(env.ROLLS, [176]))
  for (const pitchDeg of list(env.PITCHES, [0])) for (const seed of list(env.SEEDS, [1])) {
    const base = { mode: MODE, cls, frameMs, jit: Number(env.JIT || 0), seed, rollDeg, pitchDeg };
    if (MODE === 'radio') {
      for (const thr of list(env.THR, [0.5, 0.7, 0.9], thrOf)) for (const dir of list(env.DIRS, [1])) for (const lag of list(env.LAGS, [0])) for (const mag of list(env.MAGS, [1]))
        opts.push({ ...base, thr, dir, lag, mag });
    } else {
      const sticks = MODE === 'f' ? [[0, 0]] : list(env.STICKS, ['r1'], String).map((s) => (s[0] === 'r' ? [Number(s.slice(1)), 0] : [0, Number(s.slice(1))]));
      for (const st of sticks) for (const fmode of list(env.FMODES, ['angle'], String)) opts.push({ ...base, stick: st, fmode, rest: env.REST !== '0' });
    }
  }
const out = [];
const t0 = Date.now();
for (const o of opts) {
  const r = await run(o);
  out.push(r);
  if (env.VERBOSE || env.TRACE) console.log(JSON.stringify(r));
}
if (env.OUT) writeFileSync(env.OUT, JSON.stringify(out));
// Per case: how many ended on their back after coming over (double).
const label = (r) => (r.mode === 'radio'
  ? `${r.cls} ${r.rollDeg < 180 ? 'long' : 'short'} f${r.frameMs.toFixed(1)} ${typeof r.thr === 'number' ? 'upZ>' + r.thr : r.thr.pulseMs !== undefined ? 'flick ' + r.thr.pulseMs + ' ms' : '+' + r.thr.afterUpMs + ' ms'} lag${r.lag} stick${r.mag}`
  : `${r.cls} ${r.mode}${r.settled ? '' : ' unsettled'} roll${r.rollDeg} pitch${r.pitchDeg} stick ${r.stick} ${r.fmode} f${r.frameMs.toFixed(1)}`);
const groups = new Map();
for (const r of out) { const k = label(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
for (const [k, rs] of groups) {
  const n = (o) => rs.filter((r) => r.outcome === o).length;
  const extra = MODE === 'radio'
    ? ` | release ${Math.min(...rs.map((r) => r.relAngle))}..${Math.max(...rs.map((r) => r.relAngle))} deg at ${Math.min(...rs.map((r) => r.relRate))}..${Math.max(...rs.map((r) => r.relRate))} deg/s, carries to ${Math.min(...rs.map((r) => r.maxPast))}..${Math.max(...rs.map((r) => r.maxPast))}`
    : ` | tips after upright ${Math.min(...rs.map((r) => r.tipAfterUp ?? NaN))}..${Math.max(...rs.map((r) => r.tipAfterUp ?? NaN))} deg, re-armed ${rs.filter((r) => r.armed).length}`;
  console.log(`${k}: double ${n('double')}/${rs.length}${n('back') ? ' never over ' + n('back') : ''}${n('side') ? ' side ' + n('side') : ''}${extra}`);
}
console.log(`${out.length} runs in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
