// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The touchdown latch (sim-3d.js stepTouchdownLatch, releaseTouchdownLatch,
// stepTouchHover; owner's rulings 2026-12-04): Easy mode on touch and the
// keys, the bf core. sim-core v0.10.0's floor law gives a landing back some of
// its speed, and a touch at 1.3 m/s or more with the thumb still near the
// hover (or S let go onto the keys' hover spring) went back up 20-45 cm.
//   1. The step function, on its own: from below only (a contact, coming down
//      0.7 m/s or more, stopped, near what is under it), not a flare (the
//      thumb up at the touch), let go on the thumb over the line or W, the
//      support gone (not a long frame's arc in the air), a skim; touch's hover
//      reading; the margin's value.
//   2. Flights on the bf core in the page's order (pollInput: the keys'
//      spring or the thumb, touch's hover reading, the release, Easy mode's
//      arm and disarm on the pilot's throttle, input() with the latch's 0;
//      the latch's step once a frame on the frame's state, with the contact
//      events since the last frame): land, touch-and-go, a flare, a 112 ms
//      hitch while held, a skim, a wall and a
//      ceiling hit, a box top and a perch, the Fractal75 after 90 s of
//      flight (its hover sags past the seed's line), and Easy mode's turtle
//      on the keys (no latch through its re-arm), on touch and the keys,
//      the Air65 and the Fractal75, crash x4 (the maps where the law is live).
//      Run on vendor/sim-core and, where the tree has it, vendor/sim-core-b
//      (the A/B page's B); SIM_CORE_DIRS (comma, relative to the root) picks
//      others. On a core other than v0.9.0 the same landings with no latch
//      must go over 20 cm (or float, on the keys): the test has teeth there.
//   3. The page's wiring in sim.html.
//   node tools/test_sim_touchdown_latch.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { dirname, join, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import {
  stepTouchdownLatch, releaseTouchdownLatch, stepTouchHover, stepKeysHover, stepEasyArm, isLanded, keysHoverSeed,
  LATCH_LINE_MARGIN, LATCH_CONTACT_MS, LATCH_DOWN_SPEED, LATCH_SKIM_MS,
} from '../sim-3d.js';
import { stepStuck, EASY_TURTLE_UP_Z } from '../sim-feel.js';
import { createBfCore, contactPlant, bfClassDiff, BF_CLASS_TUNES, TICK_US, SAMPLE_US } from '../sim-core-adapter.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- 1. The step function ----------
// Frames of 16 ms: f(i) -> the sample's fields. z: the clearance over a support at top (0, the floor), unless given.
function steps(frames, st = {}, top = 0) {
  const out = [];
  frames.forEach((f, i) => { st = stepTouchdownLatch(st, { nowMs: i * 16, hs: 0, z: Number.isFinite(f.clearance) ? f.clearance + top : undefined, ...f }); out.push(st); });
  return out;
}
test('the step: a landing from above latches; a wall, a ceiling, a stale contact and a slow touch do not', () => {
  const fall = [{ vz: -1.5, clearance: 0.3 }, { vz: -1.5, clearance: 0.05 }];
  const land = steps([...fall, { vz: 0.4, clearance: 0.01, contact: true }]);
  assert.equal(land.at(-1).latched, true, 'down 1.5 m/s, a contact, stopped, on the floor');
  assert.equal(steps([...fall, { vz: 0.4, clearance: 0.01, contact: true, up: true }]).at(-1).latched, false, 'not with the thumb over the line');
  // A box top met and left inside a tick: no flag at the frame, the event since the last one.
  assert.equal(steps([...fall, { vz: 0.3, clearance: 0.02, contact: true }]).at(-1).latched, true, 'an event counts');
  // The wall: met moving across, falling on (vz under -0.2): never stopped.
  assert.equal(steps([...fall, { vz: -1.2, clearance: 1.2, contact: true }, { vz: -1.3, clearance: 1.18 }]).some((s) => s.latched), false, 'a wall met falling');
  // A ceiling: met going up, then falling away from it, far over the floor.
  assert.equal(steps([{ vz: 2, clearance: 1.0 }, { vz: -0.3, clearance: 1.1, contact: true }, { vz: -0.6, clearance: 1.09 }, { vz: -0.9, clearance: 1.07 }]).some((s) => s.latched), false, 'a ceiling');
  // Still falling at the contact (a wall near the floor): not stopped.
  assert.equal(steps([{ vz: -1.5, clearance: 0.3 }, { vz: -1.2, clearance: 0.1, contact: true }, { vz: -1.3, clearance: 0.08 }]).some((s) => s.latched), false, 'still falling');
  // Stopped by something far over what is under it (caught on an edge, a bar): not a landing.
  assert.equal(steps([{ vz: -1.5, clearance: 1.0 }, { vz: 0, clearance: 1.0, contact: true }, { vz: 0, clearance: 1.0 }]).some((s) => s.latched), false, 'stopped far up');
  // A slow touch (under 0.7 m/s down): nothing to hold.
  assert.equal(steps([{ vz: -0.5, clearance: 0.05 }, { vz: 0, clearance: 0.01, contact: true }]).at(-1).latched, false, 'a slow touch');
  // The contact too old: LATCH_CONTACT_MS.
  const stale = [{ vz: -1.5, clearance: 0.05, contact: true }];
  for (let i = 0; i * 16 <= LATCH_CONTACT_MS; i++) stale.push({ vz: -1.0, clearance: 0.05 });
  stale.push({ vz: 0, clearance: 0.01 });
  assert.equal(steps(stale).at(-1).latched, false, 'a contact over LATCH_CONTACT_MS ago');
  // A flare (ruling 2): the thumb still over the line at the touch, back under it inside the 80 ms. Not a landing.
  // The floor's flag stays set after the touch (the page reads contactFlags every frame), so the contact is fresh.
  const flare = steps([...fall, { vz: 0.4, clearance: 0.01, contact: true, up: true }, { vz: 0.1, clearance: 0.02, contact: true }, { vz: 0, clearance: 0.01, contact: true }, { vz: 0, clearance: 0.01, contact: true }]);
  assert.equal(flare.some((s) => s.latched), false, 'a flare: the thumb up at the touch, down 16 ms on');
  // The up step at the impact itself (still falling at -1.5): its own fall is dropped too, not carried into the next step.
  assert.equal(steps([...fall, { vz: -1.5, clearance: 0.012, contact: true, up: true }, { vz: 0.4, clearance: 0.012, contact: true }]).some((s) => s.latched), false, 'the up step\'s own fall');
  assert.equal(steps([{ vz: -1.5, clearance: 0.3, up: true }, { vz: -1.57, clearance: 0.05, up: true }, { vz: 0.75, clearance: 0.01, contact: true }]).some((s) => s.latched), false, 'up on every step down to the touch');
  // The thumb over the line on the way down and under it at the touch: a landing.
  assert.equal(steps([{ vz: -1.5, clearance: 0.3, up: true }, { vz: -1.5, clearance: 0.05 }, { vz: 0.4, clearance: 0.01, contact: true }]).at(-1).latched, true, 'up on the way down, under the line at the touch');
  assert.equal(LATCH_DOWN_SPEED, 0.7);
  // Ruling 3: the measured margin (sim-3d.js: 0/24 with a pixel of wobble on the hover, Fractal75 72 px, from 0.015).
  assert.equal(LATCH_LINE_MARGIN, 0.015);
});
test('the step: let go on the thumb or W (also on the poll), the support gone, a skim; a landing held', () => {
  const fall = [{ vz: -1.5, clearance: 0.3 }, { vz: -1.5, clearance: 0.05 }, { vz: 0.4, clearance: 0.01, contact: true }];
  const held = steps([...fall, ...Array(20).fill({ vz: 0, clearance: 0.01 })]);
  assert.equal(held.at(-1).latched, true, 'held on the floor');
  assert.equal(steps([...fall, { vz: 0, clearance: 0.01, up: true }]).at(-1).latched, false, 'the thumb over the line');
  assert.equal(releaseTouchdownLatch(held.at(-1)).latched, false, 'the poll lets go');
  assert.equal(releaseTouchdownLatch({}).latched, undefined, 'nothing to let go');
  // Let go at the engage, while the contact and the fall are fresh; then a step 16 ms on, stopped near the floor.
  // The thumb (a pixel's wobble over the line for a frame): the landing is kept, back under the line it latches
  // again. W (hard): spent, W always lifts off.
  const engaged = steps(fall);
  assert.equal(engaged.at(-1).latched, true, 'latched at the touch');
  const again = (st) => stepTouchdownLatch(st, { nowMs: fall.length * 16, vz: 0.2, z: 0.02, clearance: 0.02, hs: 0 }).latched;
  assert.equal(again(releaseTouchdownLatch(engaged.at(-1))), true, 'the poll lets go on the thumb; back under the line it latches again');
  assert.equal(again(releaseTouchdownLatch(engaged.at(-1), { hard: true })), false, 'the poll lets go on W: the landing is spent');
  const upStep = (hard) => stepTouchdownLatch(engaged.at(-1), { nowMs: fall.length * 16, up: true, hard, vz: 0.2, z: 0.02, clearance: 0.02, contact: true });
  assert.equal(upStep(false).latched, false, 'the step lets go on the thumb');
  assert.equal(stepTouchdownLatch(upStep(false), { nowMs: (fall.length + 1) * 16, vz: 0.1, z: 0.02, clearance: 0.02, contact: true }).latched, true, 'and latches again with the thumb back under');
  assert.equal(stepTouchdownLatch(upStep(true), { nowMs: (fall.length + 1) * 16, vz: 0.1, z: 0.02, clearance: 0.02, contact: true }).latched, false, 'not after W');
  // Kept only just after a hold: the thumb up LATCH_DOWN_MS after the last held step drops it (a flare later on).
  const late = stepTouchdownLatch({ ...engaged.at(-1), latched: false, since: null }, { nowMs: engaged.at(-1).heldAt + 96, up: true, vz: 0, z: 0.02, clearance: 0.02, contact: true });
  assert.deepEqual([late.downs, late.lastContact], [[], -Infinity], 'past the 80 ms, an up step drops the landing');
  // Off a perch's edge (a top at 0.4 m): what is under the quad drops to the floor and the quad is 0.4 m over it.
  assert.equal(steps([...fall, { vz: 0, clearance: 0.01 }], {}, 0.4).at(-1).latched, true, 'held on the perch');
  assert.equal(stepTouchdownLatch(steps([...fall, { vz: 0, clearance: 0.01 }], {}, 0.4).at(-1), { nowMs: 80, vz: -0.3, z: 0.41, clearance: 0.41, hs: 0 }).latched, false, 'the support gone');
  // Long frames (a hitch: the core flies up to 250 ms in one frame). The quad moves; what is under it does not:
  // an arc in the air, the floor met inside the frame (from 0.03 m, falling at v0), the floor law's push back up
  // inside it (clearance 0 to 0.05, the review's case). All held. A ramp's top 0.07 lower under a sliding quad
  // that stays on it: held. Off an edge in the same frames: let go.
  for (const dt of [16, 48, 100, 112, 132, 160, 200, 250]) for (const v0 of [-1.0, -0.7, -0.5, 0.2, 0.5, 1.0]) {
    const st = { latched: true, since: 0, decided: true, lastContact: 0, downs: [], heldAt: 100, prevVz: v0, prevClear: 0.03, prevSupport: 0, prevMs: 100 };
    const s = dt / 1000, arc = Math.max(0, 0.03 + v0 * s - 9.81 * s * s / 2);
    const at = (z, clearance, vz = 0) => stepTouchdownLatch(st, { nowMs: 100 + dt, vz, z, clearance, hs: 0 }).latched;
    assert.equal(at(arc, arc, arc > 0 ? v0 - 9.81 * s : 0), true, `${dt} ms from ${v0} m/s: an arc, or the floor met inside the frame`);
    assert.equal(at(0.0507, 0.0507, -0.06), true, `${dt} ms: pushed back up inside the frame`);
    assert.equal(at(arc - 0.07, 0.03), true, `${dt} ms: a ramp's top 0.07 m lower, the quad still on it`);
    assert.equal(at(arc, arc + 0.3), false, `${dt} ms from ${v0} m/s: off an edge (the floor 0.3 m lower): let go`);
  }
  // No z: the support can't be read; held, it lets go.
  assert.equal(stepTouchdownLatch(engaged.at(-1), { nowMs: 64, vz: 0, clearance: 0.01, hs: 0 }).latched, false, 'no z: let go');
  // A skim: still sliding once the rise has ended, LATCH_SKIM_MS on. Inside the contact's memory it can
  // latch again (and is let go again); once the contact is LATCH_CONTACT_MS old it stays let go.
  const skim = steps([...fall.map((f) => ({ ...f, hs: 2 })), ...Array(10).fill({ vz: 0, clearance: 0.01, hs: 1.8 })]);
  assert.ok(skim.findIndex((s, i) => i >= 2 && !s.latched) * 16 - 32 >= LATCH_SKIM_MS, 'not let go before LATCH_SKIM_MS');
  assert.ok(skim.slice(2).some((s) => !s.latched), 'a skim is let go');
  assert.ok(skim.slice(2 + Math.ceil(LATCH_CONTACT_MS / 16) + 4).every((s) => !s.latched), 'and stays let go once the contact is old');
  const slow = steps([...fall.map((f) => ({ ...f, hs: 0.2 })), ...Array(5).fill({ vz: 0, clearance: 0.01, hs: 0.2 })]);
  assert.equal(slow.at(-1).latched, true, 'a landing with a little drift is held');
});
test('touch\'s hover reading: steady, upright, clear, near a hover, not latched', () => {
  let st = {};
  for (let i = 0; i < 500; i++) st = stepTouchHover(st, { dt: 0.004, t: 0.25, twr: 0.95, clearance: 1, upZ: 1, vz: 0, seed: 0.23 });
  assert.ok(Math.abs(st.hover - 0.25 / Math.sqrt(0.95)) < 0.002, `reads t/sqrt(twr): ${st.hover}`);
  const not = (extra) => { let s = {}; for (let i = 0; i < 500; i++) s = stepTouchHover(s, { dt: 0.004, t: 0.25, twr: 0.95, clearance: 1, upZ: 1, vz: 0, seed: 0.23, ...extra }); return s.hover; };
  assert.equal(not({ latched: true }), 0.23, 'latched');
  assert.equal(not({ clearance: 0.05 }), 0.23, 'on the floor');
  assert.equal(not({ vz: -0.8 }), 0.23, 'descending');
  assert.equal(not({ twr: 1.3 }), 0.23, 'climbing hard');
  let wob = {};
  for (let i = 0; i < 500; i++) wob = stepTouchHover(wob, { dt: 0.004, t: 0.25 + (i % 2 ? 0.01 : -0.01), twr: 0.95, clearance: 1, upZ: 1, vz: 0, seed: 0.23 });
  assert.equal(wob.hover, 0.23, 'a thumb on the move');
  // The pack: its charge falling keeps the reading; a full pack the core gave without placeQuadAt's FRESH (a
  // respawn with a world, a diff, a plant: the charge up) drops it back to the seed.
  let pk = {};
  for (let i = 0; i < 500; i++) pk = stepTouchHover(pk, { dt: 0.004, t: 0.25, twr: 0.95, clearance: 1, upZ: 1, vz: 0, seed: 0.23, soc: 0.84 - i * 1e-5 });
  assert.ok(Math.abs(pk.hover - 0.23) > 0.01, `read on a sagging pack: ${pk.hover}`);
  const refilled = stepTouchHover(pk, { dt: 0.004, t: 0.25, twr: 0.95, clearance: 1, upZ: 1, vz: 0, seed: 0.23, soc: 0.999 });
  assert.ok(refilled.hover === 0.23 && refilled.settledS <= 0.004 + 1e-9, `a full pack: back to the seed, settling again (${refilled.hover}, ${refilled.settledS})`);
  assert.equal(stepTouchHover(pk, { dt: 0.004, t: 0.3, twr: 1.5, clearance: 1, upZ: 1, vz: 0, seed: 0.23 }).hover, pk.hover, 'no charge read: kept');
});

// ---------- 2. Flights on the bf core ----------
const tw = {};
vm.runInNewContext(readFileSync(join(root, 'tune-database.js'), 'utf8'), { window: tw, document: { readyState: 'complete', getElementById: () => null } });
const TUNE65 = tw.QuadMathTunes.tunes.find((t) => t.id === BF_CLASS_TUNES.whoop65);
const TYPES = {
  whoop65: { airframe: 'airframes/air65.json', diff: 'configs/air65-ryfly-2026-10-23.txt', pids: TUNE65.pids },
  whoop75: { airframe: 'airframes/fractal75.json', diff: 'configs/fractal75-ryfly-2026-11-03.txt', pids: null },
};
const DT = SAMPLE_US / 1e6;
const FRAME_MS = 16;
const upZOf = (q) => 1 - 2 * (q[1] * q[1] + q[2] * q[2]);
const SURF = {
  floor: { top: 0, boxes: [] },
  box: { top: 0.4, boxes: [{ min: [-0.4, -0.4, 0], max: [0.4, 0.4, 0.4] }] },
  perch: { top: 0.4, boxes: [{ min: [-0.08, -0.08, 0], max: [0.08, 0.08, 0.4] }] },
  wall: { top: 0, boxes: [{ min: [1.0, -3, 0], max: [1.2, 3, 3] }] },
  ceiling: { top: 0, boxes: [{ min: [-3, -3, 1.2], max: [3, 3, 1.4] }] },
};
const at = (d, ...p) => (isAbsolute(d) ? join(d, ...p) : join(root, d, ...p));
const namedDirs = process.env.SIM_CORE_DIRS ? process.env.SIM_CORE_DIRS.split(',').map((d) => d.trim()).filter(Boolean) : null;
const coreDirs = (namedDirs || ['vendor/sim-core', 'vendor/sim-core-b']).filter((d) => existsSync(at(d, 'sim-core.wasm')));
test('the cores flown: SIM_CORE_DIRS names only cores that are there; the default has vendor/sim-core', () => {
  for (const d of namedDirs || []) assert.ok(existsSync(at(d, 'sim-core.wasm')), `SIM_CORE_DIRS: no sim-core.wasm in ${d}`);
  if (!namedDirs) assert.ok(coreDirs.includes('vendor/sim-core'), 'vendor/sim-core is flown');
  assert.ok(coreDirs.length > 0, `SIM_CORE_DIRS names no core (${JSON.stringify(process.env.SIM_CORE_DIRS)})`);
});
const simCores = new Map();
async function coreOf(dir, type, boxes) {
  if (!simCores.has(dir)) simCores.set(dir, (await import(pathToFileURL(at(dir, 'sim-core.js')).href)).SimCore);
  const T = TYPES[type];
  const core = await createBfCore({ SimCore: simCores.get(dir), wasm: readFileSync(at(dir, 'sim-core.wasm')),
    airframe: contactPlant(JSON.parse(readFileSync(at(dir, T.airframe), 'utf8')), { crash: 4 }),
    diff: bfClassDiff(readFileSync(at(dir, T.diff), 'utf8'), T.pids), world: { floorZ: 0, boxes } });
  core.setMode('angle');
  return core;
}

// One flight. o: dir, type, input ('touch' | 'keys'), surface, start {x,y,z,vx,vz}, pilot(v) (sets v.r.thumb
// or v.r.keys), preMs + prePilot (flown first), latch (false: none), line ('live' | 'seed'), maxMs.
// o.turtle {r, p}: disarmed at start in pose o.quat, then Easy mode's stick turtle (startEasyTurtle),
// stepped on the samples (bfTurtleSample); its re-arm as the page's turtleRearmed.
async function fly(o) {
  const { dir, type, input, surface = 'floor', latch = true, line = 'live', maxMs = 4000, settleMs = 8, preMs = 0, frameMs = FRAME_MS } = o;
  const S = SURF[surface];
  const core = await coreOf(dir, type, S.boxes);
  const seed = keysHoverSeed('bf', type);
  const r = { wall: 0, stick: { r: 0, p: 0, y: 0, t: 0 }, thumb: seed, keys: { w: false, s: false }, easy: { raised: true }, stuck: {},
    crashAt: -Infinity, td: {}, hover: { hover: seed }, spring: { phase: 'fly', hover: seed, t: seed }, ev: false, cmd: seed };
  const armed = () => { const s = core.getState(); return !!(s.armed || core.aux.arm); };
  const out = { touchAt: null, touchZ: null, rebound: 0, firstLatchAt: null, engages: 0, why: [], disarmAt: null, reason: null,
    minZAfter: Infinity, maxZ: -Infinity, latchedNonZero: 0, hoverAtTouch: null };
  let live = false, going = false, pre = false, prevDown = false;
  const sample = () => {
    const s = core.getState();
    const upZ = upZOf(core.sim.state.quat);
    const speed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), hs = Math.hypot(s.velocity.x, s.velocity.y);
    const omega = Math.hypot(s.omega.x, s.omega.y, s.omega.z);
    const landed = isLanded({ clearanceM: s.clearance, speed, omega });
    if (o.turtle && live && core.turtlePhase != null && core.stepTurtle(true, true) === 'rearm') { out.rearmAt = r.wall; r.easy = {}; r.crashAt = -Infinity; }
    const isArmed = armed();
    if (!live) return;
    const down = going && ((s.contactFlags & 3) !== 0 || s.clearance <= 0.002 || r.evSample);
    r.evSample = false;
    if (down && !prevDown && out.touchAt == null) { out.touchAt = r.wall; out.touchZ = s.position.z; out.hoverAtTouch = r.hover.hover; }
    if (down) prevDown = true; else if (s.clearance > 0.02) prevDown = false;
    if (going) out.maxZ = Math.max(out.maxZ, s.position.z);
    if (out.touchAt != null) { out.rebound = Math.max(out.rebound, s.position.z - out.touchZ); out.minZAfter = Math.min(out.minZAfter, s.position.z); }
    const v = { wall: r.wall, since: out.touchAt == null ? null : r.wall - out.touchAt, vz: s.velocity.z, z: s.position.z, clearance: s.clearance,
      going, r, seed, hover: r.hover.hover, latched: !!r.td.latched };
    (pre ? o.prePilot : o.pilot)(v);
    // The poll: the keys' spring (landed, or held by the latch) or the thumb; touch's hover reading; the release.
    if (input === 'keys') {
      const k = stepKeysHover(r.spring, { dt: DT, w: r.keys.w, s: r.keys.s, t: r.stick.t, clearance: s.clearance,
        landed: landed || !!r.td.latched, upZ, vz: s.velocity.z, twr: s.twr, contact: s.contactFlags, crashed: r.wall - r.crashAt < 3000, seed });
      r.spring = k.state; r.stick.t = isArmed ? k.t : 0;
      if (out.rearmAt != null && out.rearmT == null) { out.rearmT = r.stick.t; out.rearmHs = hs; }
    } else {
      r.stick.t = r.thumb;
      if (isArmed) r.hover = stepTouchHover(r.hover, { dt: DT, t: r.stick.t, twr: s.twr, clearance: s.clearance, upZ, vz: s.velocity.z, latched: !!r.td.latched, seed, soc: s.soc });
    }
    const lineT = (line === 'live' ? r.hover.hover : seed) + LATCH_LINE_MARGIN;
    const up = input === 'keys' ? r.keys.w : r.stick.t > lineT;
    const was = !!r.td.latched;
    // The page's order: the poll lets go and sends the throttle (0 while held); the frame's step comes after
    // the core's frame (tdLatchFrame), so a latch's first 0 goes out on the next poll.
    const on = latch && isArmed && core.turtlePhase == null;
    if (!on) { r.td = {}; r.ev = false; }
    else if (r.td.latched && up) r.td = releaseTouchdownLatch(r.td, { hard: input === 'keys' });
    r.cmd = r.td.latched ? 0 : r.stick.t;
    if (r.td.latched && r.cmd !== 0) out.latchedNonZero++;
    if (on && r.wall % frameMs === 0) {
      r.td = stepTouchdownLatch(r.td, { nowMs: r.wall, up, hard: input === 'keys', contact: r.ev || (s.contactFlags & 3) !== 0,
        vz: s.velocity.z, z: s.position.z, clearance: s.clearance, hs });
      r.ev = false;
    }
    if (going && r.td.latched && !was) { out.engages++; out.firstLatchAt ??= r.wall; }
    if (going && was && !r.td.latched) out.why.push(up ? 'up' : 'off');
    r.stuck = stepStuck(r.stuck, { upZ, clearanceM: s.clearance, contactFlags: s.contactFlags, speed, omega, twr: s.twr, threeD: false }, DT);
    if (core.turtlePhase == null) {
      const flipped = upZ < EASY_TURTLE_UP_Z && s.clearance <= 0.04;
      const e = stepEasyArm(r.easy, { t: r.stick.t, threeD: false, dt: DT, armed: isArmed, autoArm: true, seenLow: input === 'keys' && r.stick.t === 0,
        ready: true, landed, crashed: flipped || r.wall - r.crashAt < 3000, blocked: flipped, stuck: !!r.stuck.stuck });
      r.easy = e.state;
      if (e.arm) { r.crashAt = -Infinity; core.setArm(true, { holdThrottle: true }); }
      else if (e.disarm) { if (going && out.disarmAt == null) { out.disarmAt = r.wall; out.reason = e.reason; } r.crashAt = -Infinity; core.setArm(false); }
    }
  };
  const onEvent = (e) => {
    if (!live || !e) return;
    if (e.kind === 'contact' || e.kind === 'floorTouch') { r.ev = true; r.evSample = true; }
    if (e.kind === 'contact' && e.crashed && armed()) r.crashAt = r.wall;
  };
  // o.hitch {at, ms}: a stalled main thread, at ms after the first latch: no poll, no input, no step for ms
  // (the core flies on what it was last sent), then the frame's step over the whole of it.
  const stalled = () => { const h = o.hitch, f = out.firstLatchAt; return !!h && f != null && r.wall > f + h.at && r.wall < f + h.at + h.ms; };
  const run = (ms) => {
    for (const end = r.wall + ms; r.wall < end;) {
      if (r.wall % (SAMPLE_US / 1000) === 0 && !stalled()) {
        const tUs = core.stamp(r.wall);
        sample();
        if (tUs !== null) core.input({ ...r.stick, t: live ? r.cmd : r.stick.t }, tUs);
      }
      core.advance(TICK_US / 1000, true, onEvent);
      r.wall += TICK_US / 1000;
      core.anchor(r.wall);
    }
  };
  core.teleport({ x: 2.5, y: 2.5, z: 0.06 }, { w: 1, x: 0, y: 0, z: 0 });
  run(300);
  core.setArm(true, { holdThrottle: true });
  run(500);
  assert.ok(armed(), 'armed for the flight');
  r.stick.t = seed;
  const st = o.start || { x: 0, y: 0, z: S.top + 1 };
  if (o.turtle) core.setArm(false);
  core.teleport({ x: st.x, y: st.y, z: st.z }, o.quat || { w: 1, x: 0, y: 0, z: 0 }, { x: st.vx || 0, y: 0, z: st.vz || 0 });
  live = true;
  if (preMs) { pre = true; run(preMs); pre = false; }
  run(settleMs);
  going = true;
  const t0 = r.wall;
  if (o.turtle) assert.equal(core.startEasyTurtle(o.turtle.r, o.turtle.p, true, false), true, 'the turtle starts');
  while (r.wall - t0 < maxMs) { run(100); if (out.disarmAt != null && r.wall - out.disarmAt > 500) break; }
  const s = core.getState();
  Object.assign(out, { endZ: s.position.z, endArmed: armed(), endLatched: !!r.td.latched, hoverEnd: r.hover.hover, seed, endMs: r.wall - t0 });
  for (const k of ['touchAt', 'firstLatchAt', 'disarmAt', 'rearmAt']) if (out[k] != null) out[k] -= t0;
  return out;
}

// Pilots. A descent at vT on the thumb (a pilot holding a rate: the thumb ends near the hover), held
// holdMs after the touch, then eased to the bottom in easeMs.
const holdRate = (v, vT) => clamp(v.hover * (1 + 0.8 * (-vT - v.vz)), 0, 0.95);
const easeDown = (vT, holdMs = 250, easeMs = 600) => (v) => {
  const r = v.r;
  if (!v.going) { r.thumb = holdRate(v, 0); return; }
  if (v.since == null) { r.thumb = holdRate(v, vT); return; }
  if (v.since < holdMs) return;
  r.from ??= r.thumb;
  r.thumb = r.from * clamp(1 - (v.since - holdMs) / easeMs, 0, 1);
};
const sDown = (v) => { if (v.going) { v.r.keys.s = v.since == null; v.r.keys.w = false; } };
const within60 = (o) => o.firstLatchAt != null && o.firstLatchAt - o.touchAt <= 60;

for (const dir of coreDirs) {
  const version = readFileSync(at(dir, 'VERSION'), 'utf8').trim();
  const teeth = version !== 'v0.9.0';
  const tag = `${dir} (${version})`;
  test(`${tag}: a landing on the floor, a box top and a perch, on touch and the keys: latched at the touch, the throttle 0 while held, under 20 cm, disarmed`, async () => {
    for (const type of ['whoop65', 'whoop75']) for (const surface of ['floor', 'box', 'perch']) {
      for (const input of ['touch', 'keys']) {
        const o = await fly({ dir, type, input, surface, pilot: input === 'touch' ? easeDown(2.0) : sDown, start: input === 'keys' ? { x: 0, y: 0, z: SURF[surface].top + 0.6 } : undefined });
        const label = `${tag} ${type} ${input} ${surface}`;
        assert.ok(within60(o), `${label}: latched within 60 ms of the touch (${o.firstLatchAt} vs ${o.touchAt})`);
        assert.equal(o.latchedNonZero, 0, `${label}: the core flies 0 while held`);
        assert.ok(o.rebound < 0.2, `${label}: back up ${o.rebound.toFixed(3)} m, under 0.2`);
        assert.equal(o.reason, 'landed', `${label}: Easy mode disarms it (${o.reason})`);
        assert.ok(o.endZ > SURF[surface].top - 0.02, `${label}: still on it (z ${o.endZ.toFixed(3)})`);
        if (teeth && surface === 'floor') {
          const n = await fly({ dir, type, input, surface, latch: false, pilot: input === 'touch' ? easeDown(2.0) : sDown, start: input === 'keys' ? { x: 0, y: 0, z: 0.6 } : undefined });
          assert.ok(n.rebound > 0.2 || n.reason == null, `${label}: with no latch it goes back up over 20 cm or floats (${n.rebound.toFixed(3)} m, ${n.reason})`);
        }
      }
    }
  });
  test(`${tag}: a thumb left a pixel over the hover at the touch still latches (the line's margin)`, async () => {
    // 1 px of thumb on the default stick (112 px) at the Fractal75's hover: 0.0091 of throttle (dragStickY, expo 0.25).
    const o = await fly({ dir, type: 'whoop75', input: 'touch', settleMs: 3000, pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; } if (v.since == null) { r.thumb = v.clearance < 0.3 ? (r.h0 ??= v.hover) + 0.0091 : holdRate(v, 1.5); return; } if (v.since >= 250) { r.from ??= r.thumb; r.thumb = r.from * clamp(1 - (v.since - 250) / 600, 0, 1); } } });
    assert.ok(within60(o) && o.rebound < 0.2, `latched at the touch (${o.firstLatchAt} vs ${o.touchAt}), ${o.rebound.toFixed(3)} m`);
  });
  test(`${tag}: touch-and-go: the thumb over the line, or W, lifts it`, async () => {
    for (const type of ['whoop65', 'whoop75']) {
      const t = await fly({ dir, type, input: 'touch', pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; } if (v.since == null) { r.thumb = holdRate(v, 1.2); return; } if (v.since >= 150) r.thumb = (r.h0 ??= v.hover) + LATCH_LINE_MARGIN + 0.02; } });
      assert.ok(t.engages >= 1 && t.why[0] === 'up', `${type} touch: latched, let go on the thumb (${t.why})`);
      assert.ok(t.endZ > 1 && t.endArmed, `${type} touch: flies on (z ${t.endZ.toFixed(2)})`);
      const k = await fly({ dir, type, input: 'keys', start: { x: 0, y: 0, z: 0.6 }, pilot: (v) => { if (!v.going) return; v.r.keys.s = v.since == null; v.r.keys.w = v.since != null && v.since >= 150 && v.since < 1150; } });
      assert.ok(k.engages >= 1 && k.why[0] === 'up', `${type} keys: latched, let go on W (${k.why})`);
      assert.ok(k.endZ > 1 && k.endArmed, `${type} keys: W lifts it (z ${k.endZ.toFixed(2)})`);
    }
  });
  test(`${tag}: a flare (the thumb up, or W, still held at the touch, let go 32 ms on) never latches`, async () => {
    for (const type of ['whoop65', 'whoop75']) {
      // Touch: down at 2 m/s, the thumb to 1.3x the hover from 0.2 m, through the touch, then back to the hover.
      const t = await fly({ dir, type, input: 'touch', maxMs: 2000, pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; }
        if (v.since == null) { r.thumb = v.clearance < 0.2 ? (r.h0 ??= v.hover) * 1.3 : holdRate(v, 2.0); return; }
        r.thumb = v.since < 32 ? r.h0 * 1.3 : r.h0; } });
      assert.ok(t.touchAt != null && t.engages === 0, `${type} touch: met the floor (${t.touchAt}), no latch (${t.engages})`);
      // The keys: S down, W from 0.15 m held through the touch, let go 32 ms on.
      const k = await fly({ dir, type, input: 'keys', start: { x: 0, y: 0, z: 0.6 }, maxMs: 2000, pilot: (v) => { if (!v.going) return; const r = v.r;
        if (v.since == null) { r.keys.s = v.clearance >= 0.15; r.keys.w = v.clearance < 0.15; } else { r.keys.s = false; r.keys.w = v.since < 32; } } });
      // (Where it stays down, the spring's own landed check may still disarm it, as with no latch.)
      assert.ok(k.touchAt != null && k.engages === 0, `${type} keys: met the floor (${k.touchAt}), no latch (${k.engages})`);
    }
  });
  test(`${tag}: a flare at 32 ms frames (30 fps; the thumb or W let go 16 ms after the touch) never latches, at 8 frame phases`, async () => {
    for (const type of ['whoop65', 'whoop75']) for (let ph = 0; ph < 8; ph++) {
      const t = await fly({ dir, type, input: 'touch', maxMs: 1000, frameMs: 32, settleMs: 8 + 4 * ph, pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; }
        if (v.since == null) { r.thumb = v.clearance < 0.2 ? (r.h0 ??= v.hover) * 1.3 : holdRate(v, 2.0); return; }
        r.thumb = v.since < 16 ? r.h0 * 1.3 : r.h0; } });
      assert.ok(t.touchAt != null && t.engages === 0, `${type} touch phase ${ph}: met the floor (${t.touchAt}), no latch (${t.engages})`);
      const k = await fly({ dir, type, input: 'keys', start: { x: 0, y: 0, z: 0.6 }, maxMs: 1000, frameMs: 32, settleMs: 8 + 4 * ph, pilot: (v) => { if (!v.going) return; const r = v.r;
        if (v.since == null) { r.keys.s = v.clearance >= 0.15; r.keys.w = v.clearance < 0.15; } else { r.keys.s = false; r.keys.w = v.since < 16; } } });
      assert.ok(k.touchAt != null && k.engages === 0, `${type} keys phase ${ph}: met the floor (${k.touchAt}), no latch (${k.engages})`);
    }
  });
  test(`${tag}: W always lifts off: an 80 ms tap 0, 16 or 32 ms after the touch, as far as with no latch`, async () => {
    for (const type of ['whoop65', 'whoop75']) for (const a of [0, 16, 32]) {
      const tap = { dir, type, input: 'keys', start: { x: 0, y: 0, z: 0.6 }, maxMs: 1500, pilot: (v) => { if (!v.going) return; const r = v.r;
        r.keys.s = v.since == null; r.keys.w = v.since != null && v.since >= a && v.since < a + 80; } };
      const k = await fly(tap), n = await fly({ ...tap, latch: false });
      assert.ok(k.touchAt != null && !k.endLatched && k.rebound >= Math.min(0.1, n.rebound - 0.02), `${type} W at +${a} ms: lifts off (back up ${k.rebound.toFixed(3)} m; no latch ${n.rebound.toFixed(3)}; ${k.why})`);
      if (teeth) assert.ok(k.rebound > 0.1, `${type} W at +${a} ms: over 10 cm (${k.rebound.toFixed(3)})`);
    }
  });
  test(`${tag}: a long frame (a 112 or 160 ms hitch) at the engage, in the rebound or as it comes back down does not let go`, async () => {
    for (const type of ['whoop65', 'whoop75']) for (const at of [0, 16, 144, 200]) for (const ms of [112, 160]) {
      // Down at 2 m/s; from 0.3 m the thumb 0.009 over the hover (under the line) to the end.
      const o = await fly({ dir, type, input: 'touch', maxMs: 1500, hitch: { at, ms }, pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; }
        r.thumb = v.since == null && v.clearance >= 0.3 ? holdRate(v, 2.0) : (r.h0 ??= v.hover) + 0.009; } });
      const label = `${type} hitch +${at} ms, ${ms} ms`;
      assert.ok(within60(o) && o.why.length === 0 && o.endLatched, `${label}: latched at the touch and held through it (${o.firstLatchAt} vs ${o.touchAt}, ${o.why})`);
      assert.ok(o.endZ < 0.1 && o.rebound < 0.2, `${label}: still down (z ${o.endZ.toFixed(3)}, back up ${o.rebound.toFixed(3)})`);
    }
  });
  test(`${tag}: a thumb wobbling a pixel (72 px stick, 8 Hz) round the line after the touch: it latches again, under 20 cm`, async () => {
    // The thumb under the line at the touch, then a pixel's wobble that crosses it for a frame (the review's case:
    // Fractal75, 1.5 and 2.0 m/s). 1 px on 72 px at the Fractal75's hover: 0.0141.
    for (const vT of [1.5, 2.0]) for (let ph = 0; ph < 8; ph++) {
      const o = await fly({ dir, type: 'whoop75', input: 'touch', maxMs: 1500, pilot: (v) => { const r = v.r; if (!v.going) { r.thumb = holdRate(v, 0); return; }
        if (v.since == null) { r.thumb = Math.min(holdRate(v, vT), v.hover); return; }
        r.h0 ??= v.hover;
        if (v.latched) r.lat ??= v.since;
        const w = r.lat == null ? -1 : v.since - r.lat - 8;   // the wobble: from 8 ms after the engage, for 44 ms
        r.thumb = w < 0 ? r.h0 - 0.004 : w < 44 ? r.h0 + LATCH_LINE_MARGIN + 0.002 * Math.sin(2 * Math.PI * 8 * w / 1000 + ph * Math.PI / 4) : r.h0 + 0.005; } });
      if (o.why.length) assert.ok(o.engages >= 2, `vT ${vT} phase ${ph}: let go on the wobble (${o.why}), latched again (${o.engages})`);
      assert.ok(within60(o) && o.rebound < 0.2, `vT ${vT} phase ${ph}: latched at the touch (${o.firstLatchAt} vs ${o.touchAt}), back up ${o.rebound.toFixed(3)} m (${o.why})`);
    }
  });
  test(`${tag}: a low skim brushing the floor (thumb under the line, or S held) is let go and flies on`, async () => {
    for (const type of ['whoop65', 'whoop75']) {
      const start = { x: -2, y: 0, z: 0.2, vx: 2.0, vz: -0.9 };
      // Touch: under the line through the brush, then 0.005 over the hover (still under the line): a held latch would keep it down.
      const t = await fly({ dir, type, input: 'touch', start, maxMs: 2500, pilot: (v) => { const r = v.r; r.thumb = v.since == null || v.since < 150 ? v.hover - 0.02 : (r.h0 ??= v.hover) + 0.005; } });
      assert.ok(t.engages >= 1 && t.why.every((w) => w === 'off'), `${type} touch: latched by the brush, let go as a skim (${t.why})`);
      assert.ok(!t.endLatched && t.endArmed && t.endZ > 0.15, `${type} touch: flies on (z ${t.endZ.toFixed(2)})`);
      // The keys: S held through the brush and 300 ms on, then W. With S held it may meet the floor again (and
      // latch again: a landing); the first let-go is the skim's, and Easy mode does not disarm it while it slides.
      const k = await fly({ dir, type, input: 'keys', start, maxMs: 2500, pilot: (v) => { const r = v.r; r.keys.s = v.since == null || v.since < 300; r.keys.w = v.since != null && v.since >= 300 && v.since < 1300; } });
      assert.ok(k.engages >= 1 && k.why[0] === 'off', `${type} keys: latched by the brush, let go as a skim with S held (${k.why})`);
      assert.ok(k.disarmAt == null, `${type} keys: not disarmed (${k.disarmAt} ${k.reason})`);
      assert.ok(k.endArmed && k.endZ > 1, `${type} keys: W lifts it after (z ${k.endZ.toFixed(2)})`);
    }
  });
  test(`${tag}: a wall and a ceiling never latch, and the quad does not drop`, async () => {
    for (const type of ['whoop65', 'whoop75']) {
      const hold = (v) => { v.r.thumb = holdRate(v, 0); };
      const w = await fly({ dir, type, input: 'touch', surface: 'wall', start: { x: 0.3, y: 0, z: 1.5, vx: 2.5 }, maxMs: 2000, pilot: hold });
      assert.ok(w.touchAt != null && w.engages === 0, `${type} touch: met the wall, no latch (${w.engages})`);
      assert.ok(w.minZAfter > 1.3, `${type} touch: held its height (${w.minZAfter.toFixed(2)})`);
      const wd = await fly({ dir, type, input: 'touch', surface: 'wall', start: { x: 0.3, y: 0, z: 1.5, vx: 2.5, vz: -1.0 }, maxMs: 1000, pilot: (v) => { v.r.thumb = v.hover - 0.02; } });
      assert.ok(wd.touchAt != null && wd.engages === 0, `${type} touch: met the wall coming down, no latch (${wd.engages})`);
      const c = await fly({ dir, type, input: 'touch', surface: 'ceiling', start: { x: 0, y: 0, z: 0.7, vz: 2.5 }, maxMs: 1500, pilot: (v) => { v.r.thumb = v.since == null ? v.hover - 0.01 : holdRate(v, 0); } });
      assert.ok(c.touchAt != null && c.engages === 0, `${type} touch: met the ceiling, no latch (${c.engages})`);
      assert.ok(c.minZAfter > 0.6, `${type} touch: did not drop (${c.minZAfter.toFixed(2)})`);
      for (const [surface, start] of [['wall', { x: 0.3, y: 0, z: 1.5, vx: 2.5 }], ['ceiling', { x: 0, y: 0, z: 0.7, vz: 2.5 }]]) {
        const k = await fly({ dir, type, input: 'keys', surface, start, maxMs: 1500, pilot: (v) => { v.r.keys.w = false; v.r.keys.s = false; } });
        assert.ok(k.touchAt != null && k.engages === 0 && k.minZAfter > 0.6, `${type} keys ${surface}: no latch, no drop (${k.engages}, ${k.minZAfter.toFixed(2)})`);
      }
    }
  });
  test(`${tag}: the Fractal75 after 90 s of flight: its hover reading follows the sag and the line still catches a thumb at the hover`, async () => {
    // A pilot that finds the hover itself (an integral on the climb rate), 90 s up and down a little at 1 m,
    // then down at 1.5 m/s and, from 0.3 m, the thumb at that hover through the touch, held 250 ms, eased.
    const mk = () => {
      let I = null;
      const step = (v, vzT) => { I ??= v.seed; const e = vzT - v.vz; I = clamp(I + 0.1 * e * DT, 0.05, 0.9); return clamp(I * (1 + 0.8 * e), 0, 0.95); };
      return {
        prePilot: (v) => { v.r.thumb = step(v, clamp(1.5 * (1 + 0.3 * Math.sin(2 * Math.PI * v.wall / 20000) - v.z), -0.6, 0.6)); },
        pilot: (v) => {
          const r = v.r;
          if (!v.going) { r.thumb = step(v, clamp(1.5 * (1 - v.z), -0.6, 0.6)); r.h0 = I; return; }
          if (v.since == null) { r.thumb = v.clearance < 0.3 ? r.h0 : step(v, -1.5); return; }
          if (v.since < 250) return;
          r.from ??= r.thumb; r.thumb = r.from * clamp(1 - (v.since - 250) / 600, 0, 1);
        },
      };
    };
    const o = await fly({ dir, type: 'whoop75', input: 'touch', start: { x: 0, y: 0, z: 1 }, preMs: 90000, settleMs: 3000, ...mk() });
    assert.ok(o.hoverAtTouch > o.seed + LATCH_LINE_MARGIN, `the reading followed the sag: ${o.hoverAtTouch.toFixed(4)} over the seed's line ${(o.seed + LATCH_LINE_MARGIN).toFixed(4)}`);
    assert.ok(within60(o), `latched at the touch (${o.firstLatchAt} vs ${o.touchAt})`);
    assert.ok(o.rebound < 0.2 && o.reason === 'landed', `under 20 cm (${o.rebound.toFixed(3)}), disarmed`);
    if (teeth) {
      const s = await fly({ dir, type: 'whoop75', input: 'touch', start: { x: 0, y: 0, z: 1 }, preMs: 90000, settleMs: 3000, line: 'seed', ...mk() });
      assert.ok(!within60(s) && s.rebound > 0.2, `on the seed's line it misses and goes back up over 20 cm (${s.rebound.toFixed(3)})`);
    }
  });
  test(`${tag}: Easy mode's turtle on the keys, from on its back: no latch while it runs or in the second after its re-arm`, async () => {
    // The page's rule (tdLatchOn): armed, no turtle under way. Off through the turtle; on at its re-arm,
    // with the Air65 on the keys' hover spring (about 0.41) and sliding off the flip at about 0.8 m/s, as
    // in CI's keys-hover run of 2026-12-05. Nothing comes down onto anything there: no latch. 16 ms
    // frames, and 80 ms (CI's 12 fps).
    const back = { w: Math.cos(Math.PI * 89 / 180), x: Math.sin(Math.PI * 89 / 180), y: 0, z: 0 };
    for (const type of ['whoop65', 'whoop75']) for (const frameMs of [16, 80]) {
      const o = await fly({ dir, type, input: 'keys', frameMs, quat: back, start: { x: 0, y: 0, z: 0.12 }, settleMs: 1500, turtle: { r: 1, p: 0 },
        maxMs: 2500, pilot: (v) => { v.r.keys.w = false; v.r.keys.s = false; } });
      const label = `${tag} ${type}, ${frameMs} ms frames`;
      assert.ok(o.rearmAt != null, `${label}: the turtle re-armed`);
      assert.ok(o.disarmAt != null || o.endMs - o.rearmAt >= 1000, `${label}: flown 1 s past the re-arm (${o.rearmAt} to ${o.endMs})`);
      assert.equal(o.engages, 0, `${label}: no latch (first at ${o.firstLatchAt} ms, the re-arm at ${o.rearmAt} ms)`);
      if (type === 'whoop65') assert.ok(o.rearmT > 0.35 && o.rearmHs > 0.5, `${label}: the case: the spring at ${o.rearmT?.toFixed(3)}, sliding ${o.rearmHs?.toFixed(2)} m/s at the re-arm`);
    }
  });
}

// ---------- 3. The page ----------
test('the page: its module parses (node --check), the latch in it', () => {
  const mods = [...html.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(mods.some((m) => m.includes('function tdLatchFrame(')), 'the latch is in a module');
  const d = mkdtempSync(join(tmpdir(), 'td-parse-'));
  try {
    mods.forEach((src, i) => {
      const f = join(d, `m${i}.mjs`);
      writeFileSync(f, src);
      const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
      assert.equal(r.status, 0, `module ${i}: ${r.stderr}`);
    });
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test('the page: Easy mode, 2D, Angle or Horizon, touch or the keys on the bf core; the throttle the core flies, not stick.t; once a frame', () => {
  // A function's text: one line when it closes on its own line, else to the first '}' at a line's start.
  const fn = (name) => {
    const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name);
    const eol = html.indexOf('\n', i), line = html.slice(i, eol);
    const open = (line.match(/\{/g) || []).length, close = (line.match(/\}/g) || []).length;
    return open > 0 && open === close ? line : html.slice(i, html.indexOf('\n}', i) + 2);
  };
  assert.match(fn('tdInput'), /core\.kind!=='bf'\|\|!easyMode\(\)\|\|threeD\|\|flightMode==='acro'\)return null;/);
  assert.match(fn('tdInput'), /k==='touch'\?'touch':k==='keyboard'\?'keys':null/, 'a radio or a gamepad: none');
  assert.equal(fn('tdLatchOn'), "function tdLatchOn(){return !!tdInput()&&!!cs.armed&&core.turtlePhase==null&&!testPilotOn();}");
  // The line: the core's own live reading (ruling 1), else the seed, + the margin.
  assert.equal(fn('tdLine'), "function tdLine(){return ((tdHover.core===core?tdHover.hover:undefined)??keysHoverSeed(core.kind,droneType))+LATCH_LINE_MARGIN;}");
  assert.equal(fn('tdUp'), "function tdUp(){return tdInput()==='keys'?(!!keys['w']&&!kbLoadWait)||(!!testStick&&stick.t>tdLine()):stick.t>tdLine();}");
  const hov = fn('tdHoverStep');
  assert.ok(hov.includes(String.raw`if(tdHover.core!==core){const seen=tdHoverSeen.get(core)||{};tdHover={core,hover:seen.hover??keysHoverSeed(core.kind,droneType),soc:seen.soc};}`), 'per core, with its pack\'s charge');
  assert.ok(hov.includes(String.raw`if(tdInput()!=='touch'||!cs.armed)return;
  tdHover=Object.assign(stepTouchHover(tdHover,{dt,t:stick.t,twr:cs.twr,clearance:cs.clearance,upZ:bodyUpZ(cs.quaternion),
    vz:cs.velocity.z,latched:!!tdLatch.latched,seed:keysHoverSeed(core.kind,droneType),soc:cs.soc}),{core});
  tdHoverSeen.set(core,{hover:tdHover.hover,soc:tdHover.soc});`), 'read on touch, armed, with the charge (a full pack drops it), and kept for the core');
  const frame = fn('tdLatchFrame');
  assert.match(frame, /if\(!on\)\{tdLatch=\{\};tdContact=false;return;\}/);
  assert.ok(frame.includes(String.raw`tdLatch=stepTouchdownLatch(tdLatch,{nowMs:simClockMs,up:tdUp(),hard:tdInput()==='keys',contact:tdContact||(cs.contactFlags&3)!==0,
    vz:cs.velocity.z,z:cs.position.z,clearance:cs.clearance,hs:Math.hypot(cs.velocity.x,cs.velocity.y)});
  tdContact=false;`), 'the frame\'s state (its z: the support), W spends the landing, the events since the last frame');
  assert.match(fn('keysHoverStep'), /landed:isLanded\(\{clearanceM:cs\.clearance,speed,omega\}\)\|\|!!tdLatch\.latched/, 'the spring reads landed while held');
  assert.match(fn('onCoreEvent'), /if\(ev\.kind==='contact'\|\|ev\.kind==='floorTouch'\)tdContact=true;/);
  const poll = fn('pollInput');
  assert.ok(poll.includes(String.raw`tdHoverStep(dt);
  if(tdLatch.latched&&(!tdLatchOn()||tdUp()))tdLatch=releaseTouchdownLatch(tdLatch,{hard:!tdLatchOn()||tdInput()==='keys'});`), 'the poll lets go; W or no longer applying spends the landing');
  assert.match(poll, /const flown=tdLatch\.latched\?Object\.assign\(\{\},stick,\{t:0,aux:held\}\)/, 'a copy: stick.t stays the pilot\'s');
  assert.match(poll, /core\.input\(flown,tUs\)/);
  // Never writes stick.t: not in the latch's block, not on any line that reads the latch.
  const block = html.slice(html.indexOf('let tdLatch={};'), html.indexOf('\n}', html.indexOf('function tdLatchFrame(')) + 2);
  assert.ok(block.length > 500, 'the latch block');
  assert.doesNotMatch(block, /stick\.t\s*=(?!=)/, 'never writes stick.t (the block)');
  for (const l of html.split('\n').filter((x) => /\btd(Latch|Contact|Hover)\b/.test(x))) assert.doesNotMatch(l, /stick\.t\s*=(?!=)/, `never writes stick.t: ${l.trim().slice(0, 80)}`);
  assert.match(fn('stepCore'), /syncStateFromCore\(\);\n\s*tdLatchFrame\(\);/, 'once a frame, on the state the core stepped to');
  assert.match(fn('resetQuad'), /tdLatch=\{\};/);
  // Any placement lets go; a fresh pack drops the core's hover reading (the sag was the old pack's).
  assert.match(fn('placeQuadAt'), /tdLatch=\{\};tdContact=false;\n\s*if\(opts&&opts\.freshPack\)\{tdHoverSeen\.delete\(core\);tdHover=\{\};\}/);
});
