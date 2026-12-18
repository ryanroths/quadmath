// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim — the flight core behind one adapter. Two cores fly the same
// page: quadmath-sim-core, Betaflight 4.5.1 in WebAssembly (the "bf" core, the
// default, the Air65 only for now) and quadphysics.js (the "js" core: classes
// with no sim-core plant, and ?core=js for one release). Both step at a fixed 1 kHz on an accumulator fed by
// frame time, and the page renders an interpolated state. OSD, ghosts, crashes,
// audio and portals read getState() and events() whichever core flies.
//
// Frames. Both cores work in the module frame: X forward, Y left, Z up,
// metres, quaternions body to world. The scene is three.js: Y up, -Z forward,
// WS units per metre. toScene() is the one place the module frame becomes the
// scene; toModule() is its inverse, for what crosses the other way (spawns,
// teleports, the world export, the js core's own contact hooks).
//
// Input. The page polls the sticks every 4 ms and stamps each sample with the
// sim time its wall time maps to (InputClock, ported from quadmath-sim-core's
// fly harness, tests/browser/fly-input.mjs). The bf core puts the sample in
// sim-core's input ring as RC channels; the js core keeps a ring of its own,
// and each 1 ms tick flies on the latest sample stamped at or before it.

export const WS = 3.5;                  // scene units per metre
export const TICK_US = 1000;            // both cores tick at 1 kHz
const MAX_TICKS_PER_FRAME = 250;        // a longer frame is a pause, not a catch-up
// advance()'s onSample: called each time the sim clock reaches a multiple of
// SAMPLE_US, with the latest tick's state readable (tickState), so a reader
// (the trick detector) samples the flight on the sim clock, not per frame.
export const SAMPLE_US = 4000;
// The bf core samples by advancing in pieces up to each sample time; a frame
// this long or longer is a pause (sim-core caps a call at 250 ticks) and
// advances in one piece, unsampled.
const SAMPLE_MAX_FRAME_MS = 249;

// ---- The render boundary ----

// Module frame to scene: a vector (x, y, z) is scaled by WS and permuted; a
// quaternion (x, y, z, w) is permuted the same way (a rotation, determinant
// +1). X forward becomes -Z, Y left becomes -X, Z up becomes +Y.
export function toScene(m, out) {
  if (m.w !== undefined) return out.set(-m.y, m.z, -m.x, m.w);
  return out.set(-m.y * WS, m.z * WS, -m.x * WS);
}

// Scene to module frame, the inverse of toScene().
export function toModule(w, out = {}) {
  if (w.w !== undefined) {
    out.x = -w.z; out.y = -w.x; out.z = w.y; out.w = w.w;
    return out;
  }
  out.x = -w.z / WS; out.y = -w.x / WS; out.z = w.y / WS;
  return out;
}

// A scene Box3 (min/max) as a sim-core world box in module metres.
export function boxToModule(bb) {
  return {
    min: [-bb.max.z / WS, -bb.max.x / WS, bb.min.y / WS],
    max: [-bb.min.z / WS, -bb.min.x / WS, bb.max.y / WS],
  };
}

// A scene ramp (world units) as a sim-core world ramp in module metres. The
// ramp: axis, the scene axis its slope runs along ('x' or 'z'); a0..a1, its
// ends along that axis; c0..c1, its extent across it (scene z for 'x', scene
// x for 'z'); top0 and top1, the top's height at a0 and at a1; thick, its
// VERTICAL thickness (the layout's thick, not tperp); friction (optional,
// 0..2: the Coulomb friction on its top, omitted the airframe's
// floorFriction). Scene x is module -y and scene z module -x (boxToModule),
// so the slope axis maps 'x' to 1 and 'z' to 0, and its ends swap: top0, at
// a0, is the top at the module footprint's max end (topAtMax).
export function rampToModule(r) {
  if (r.axis !== 'x' && r.axis !== 'z') throw new Error(`ramp axis '${r.axis}': 'x' or 'z'`);
  const along = [-r.a1 / WS, -r.a0 / WS];
  const across = [-r.c1 / WS, -r.c0 / WS];
  const x = r.axis === 'x';
  const out = {
    min: x ? [across[0], along[0]] : [along[0], across[0]],
    max: x ? [across[1], along[1]] : [along[1], across[1]],
    axis: x ? 1 : 0,
    topAtMin: r.top1 / WS,
    topAtMax: r.top0 / WS,
    thick: r.thick / WS,
  };
  if (r.friction != null) out.friction = r.friction;
  return out;
}

// Ramps go to the core with ids from here up (the box ids are their indices,
// far below it), so a CONTACT event's id names the ramp (CORE_RAMP_ID0 + its
// index in the map's list) whatever the box count (race gates change it).
export const CORE_RAMP_ID0 = 1000000;

// The world the bf core is sent: every collider as a box (boxToModule,
// finite and within 2 km), and the map's ramps when this core takes them
// (worldKeys: sim-core.js WORLD_KEYS; v0.9.0 has none, and its wrapper drops
// a ramps key unsaid). A ramp's stand-ins, the stepped slices tagged
// 'rampProxy' (the js core and the page's detectors keep them), go to the
// core only when its ramps do not: a core without ramps gets the steps as
// before. With no ramps sent the world is exactly { floorZ, boxes, triggers },
// as it was before ramps.
export function coreWorld(colliders, ramps, { worldKeys = null, triggers = [] } = {}) {
  const sendRamps = !!(ramps && ramps.length && worldKeys && worldKeys.includes('ramps'));
  const ok = (v) => Number.isFinite(v) && Math.abs(v) <= 2000;
  const boxes = [];
  for (const bb of colliders) {
    if (bb.isEmpty()) continue;
    if (sendRamps && bb._tag === 'rampProxy') continue;
    const b = boxToModule(bb);
    if (b.min.every(ok) && b.max.every(ok)) boxes.push(b);
  }
  const world = { floorZ: 0, boxes, triggers };
  if (sendRamps) world.ramps = ramps.map((r, i) => ({ ...rampToModule(r), id: CORE_RAMP_ID0 + i }));
  return world;
}

// The map's ramp a CONTACT event's id names (coreWorld's ids), or null.
export function coreRampOf(ramps, id) {
  const i = id - CORE_RAMP_ID0;
  return ramps && Number.isInteger(i) && i >= 0 && i < ramps.length ? ramps[i] : null;
}

// ---- Sim-time stamps for the 4 ms poll (fly harness InputClock) ----

// After each frame's advance(), the frame's wall time maps to
// simTimeUs + alpha x tickUs; a poll w ms later is that plus w ms. Stamps
// ahead of the sim wait in the ring for their tick. horizonUs caps how far
// ahead a stamp may go. Past it the sim is behind the wall by more than a
// frame can step: the first such poll is kept, stamped at the horizon (the
// furthest the next frame can fly to), and the ones after it are dropped
// until the sim has moved, so the ring never fills while the sim waits (the
// frames stopped). Stamps never go backwards.
// Dropping every poll past the horizon made the page deaf wherever a frame's
// own work ran longer than it: each poll came after such a frame, all were
// dropped, and the sticks, the arm and Easy mode's hold stood still while the
// sim went on at 250 ms a frame (a slow device; the CI runner on the Depot,
// where the 1.2 s hold then took over 8 s).
// The default is the longest step a frame can take (MAX_TICKS_PER_FRAME): the
// frame's wall time is when it began, so a poll that comes after a frame whose
// own work ran past the horizon is that far ahead already. With 100 ms, every
// poll after such a frame was dropped, and a device whose frames take that
// long read no input at all (a throttle raised as the bf core took over, with
// its first frames the slowest, was read late). Within 250 ms the next frame
// steps that far and flies it. The rings hold 1024 samples, 4 s at 4 ms.
export class InputClock {
  constructor({ horizonUs = MAX_TICKS_PER_FRAME * TICK_US } = {}) {
    this.horizonUs = horizonUs;
    this.rebase();
  }

  // After a reinit (a new instance: its clock and ring start over).
  rebase() {
    this.anchorWallMs = null;
    this.anchorSimUs = 0;
    this.lastUs = -1;
  }

  anchor(core, wallMs) {
    this.anchorWallMs = wallMs;
    this.anchorSimUs = core.simTimeUs + core.alpha * core.tickUs;
  }

  // The stamp for a poll at wallMs, or null to drop it.
  stamp(core, wallMs) {
    const now = core.simTimeUs;
    const want = this.anchorWallMs === null ? now : this.anchorSimUs + (wallMs - this.anchorWallMs) * 1000;
    const t = Math.max(Math.round(want), now, this.lastUs);
    const far = now + this.horizonUs;
    if (t > far) {
      if (this.lastUs >= far) return null;
      this.lastUs = far;
      return far;
    }
    this.lastUs = t;
    return t;
  }
}

// ---- The bf core's radio link (fly harness RadioLink) ----

// Down while the wizard runs. It comes back only once Betaflight has noticed
// the loss (rxSignal false) and a real sample has reached the ring's RX frame,
// so Betaflight's own guard sees the arm switch where it really is. A boot
// (configure, reinit) leaves the link up while the page drives the aux
// channels: its arm intent is forced low on every boot, so no stale switch
// can arm a fresh instance. With a radio's own channels passing through
// (radioAux), createBfCore drops the link at every boot, as the fly harness
// does, so a switch already on meets Betaflight's guard. All but one: the
// page's own pack swap (respawn keepLink) with the radio's arm switch off.
// Nothing is on to arm it, and a dropped link keeps RX_FAILSAFE up for about
// 600 ms, in which an arm is refused until the switch is cycled again.
export class RadioLink {
  constructor(core) {
    this.reset(core);
  }

  // A fresh instance: its link starts up.
  reset(core) {
    this.core = core;
    this.up = true;
    this.liveUs = null;
    core.link(true);
  }

  drop() {
    if (this.up) this.core.link(false);
    this.up = false;
    this.liveUs = null;
  }

  sample(stampUs) {
    if (this.liveUs === null) this.liveUs = stampUs;
  }

  update(want) {
    if (!want) {
      this.drop();
      return;
    }
    if (this.up || this.liveUs === null) return;
    const rxUs = 1e6 / this.core.rxHz;
    if (this.core.simTimeUs >= this.liveUs + rxUs && !this.core.fc.rxSignal) {
      this.core.link(true);
      this.up = true;
    }
  }
}

// ---- Shared state shape ----

const vec = () => ({ x: 0, y: 0, z: 0 });
const quat = () => ({ x: 0, y: 0, z: 0, w: 1 });

// What getState() returns, module frame. position, velocity and quaternion
// are interpolated for render; everything else is the latest tick. The field
// names are quadphysics.js's, so module-frame readers (tricks, flip, coach)
// read either core unchanged. rpm (each motor's, sim-core's motor model),
// contactFlags (sim-core's: bit 0 the floor, bit 1 a box) and beeper are the
// bf core's; the js core leaves them null, as it does battV and soc.
export function emptyState() {
  return {
    kind: '', flightMs: 0,
    position: vec(), velocity: vec(), quaternion: quat(), omega: vec(),
    armed: false, airborne: false, clearance: 0, flightMode: 'angle',
    attitude: { roll: 0, pitch: 0 }, motorOutputs: [0, 0, 0, 0],
    totalThrustAbsN: 0, twr: 0, battV: null, soc: null, armingDisableFlags: 0,
    crashFlip: false, rpm: null, contactFlags: null, beeper: null,
  };
}

const copyVec = (o, v) => { o.x = v.x; o.y = v.y; o.z = v.z; return o; };
const copyQuat = (o, q) => { o.x = q.x; o.y = q.y; o.z = q.z; o.w = q.w; return o; };

// Linear between two poses, the quaternion normalised with a hemisphere fix.
function lerpPose(prev, cur, a, out) {
  for (const k of ['position', 'velocity']) {
    out[k].x = prev[k].x + (cur[k].x - prev[k].x) * a;
    out[k].y = prev[k].y + (cur[k].y - prev[k].y) * a;
    out[k].z = prev[k].z + (cur[k].z - prev[k].z) * a;
  }
  const p = prev.quaternion;
  const c = cur.quaternion;
  const s = p.x * c.x + p.y * c.y + p.z * c.z + p.w * c.w < 0 ? -1 : 1;
  const q = out.quaternion;
  q.x = p.x + (s * c.x - p.x) * a;
  q.y = p.y + (s * c.y - p.y) * a;
  q.z = p.z + (s * c.z - p.z) * a;
  q.w = p.w + (s * c.w - p.w) * a;
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  q.x /= n; q.y /= n; q.z /= n; q.w /= n;
}

// ---- The js core: quadphysics.js at a fixed 1 kHz ----

// tick(sample, tUs) is the page's per-tick physics (rate setpoint, battery,
// throttle, qp.step at 1 ms); sample is the stick sample the tick flies on.
// extras(out) fills the latest-tick fields the page owns (clearance).
export function createJsCore({ qp, tick, extras }) {
  const ring = [];                    // [{ tUs, s }], oldest first
  const clock = new InputClock();
  let held = { r: 0, p: 0, y: 0, t: 0 };
  let tUs = 1_000_000;                // sim-core's boot epoch, for symmetry
  let accUs = 0;
  let flightUs = 0;                   // ticks run since load, across respawns
  const pose = () => ({ position: vec(), velocity: vec(), quaternion: quat() });
  const prev = pose();
  const cur = pose();
  const take = (o) => {
    copyVec(o.position, qp.position);
    copyVec(o.velocity, qp.velocity);
    copyQuat(o.quaternion, qp.quaternion);
  };
  take(cur);
  take(prev);
  const core = {
    kind: 'js',
    ready: true,
    get simTimeUs() { return tUs; },
    get alpha() { return accUs / TICK_US; },
    get tickUs() { return TICK_US; },
    get flightMs() { return flightUs / 1000; },
    stamp(wallMs) { return clock.stamp(core, wallMs); },
    anchor(wallMs) { clock.anchor(core, wallMs); },
    input(sample, stampUs) {
      ring.push({ tUs: stampUs, s: { r: sample.r, p: sample.p, y: sample.y, t: sample.t } });
      if (ring.length > 1024) ring.shift();
    },
    // Roll and pitch at zero from the next tick on: in the sample held and in
    // every one queued (copies, input() above). A hold the page starts now
    // must reach the ticks not yet run, which fly samples stamped before the
    // page's next one (Easy mode's turtle re-arm, sim.html turtleStickHold).
    holdRollPitch() {
      held = { ...held, r: 0, p: 0 };
      for (const e of ring) { e.s.r = 0; e.s.p = 0; }
    },
    // Frame time in, whole 1 ms ticks out (at most 250 a frame: a longer
    // frame is a pause). Returns the ticks run. onSample: after each tick
    // that lands on a multiple of SAMPLE_US (want and onEvent are the bf
    // core's; the js core has neither link nor events).
    advance(frameMs, want, onEvent, onSample = null) {
      if (!(frameMs > 0)) return 0;
      accUs += frameMs * 1000;
      let n = Math.floor(accUs / TICK_US);
      accUs -= n * TICK_US;
      if (n > MAX_TICKS_PER_FRAME) n = MAX_TICKS_PER_FRAME;
      for (let k = 0; k < n; k++) {
        while (ring.length && ring[0].tUs <= tUs) held = ring.shift().s;
        take(prev);
        tick(held, tUs);
        tUs += TICK_US;
        flightUs += TICK_US;
        take(cur);
        if (onSample && tUs % SAMPLE_US === 0) onSample();
      }
      return n;
    },
    events() { return []; },
    // After the page moves the quad (spawn, portal): no streak from the old pose.
    resetPose() {
      take(cur);
      take(prev);
    },
    // alpha: the render interpolation (default the accumulator's); 1 is the
    // latest tick (tickState).
    getState(out = emptyState(), alpha = null) {
      out.kind = 'js';
      out.flightMs = flightUs / 1000;
      lerpPose(prev, cur, alpha == null ? Math.min(1, accUs / TICK_US) : alpha, out);
      copyVec(out.omega, qp.omega);
      out.armed = !!qp.armed;
      out.airborne = !!qp.airborne;
      out.flightMode = qp.flightMode;
      const att = qp.attitude;
      out.attitude.roll = att.roll;
      out.attitude.pitch = att.pitch;
      const mo = qp.motorOutputs;
      for (let i = 0; i < 4; i++) out.motorOutputs[i] = mo[i];
      out.totalThrustAbsN = qp.totalThrustAbsN || Math.abs(qp.totalThrustN);
      out.twr = qp.twr;
      out.armingDisableFlags = 0;
      out.rpm = null;
      out.contactFlags = null;
      out.beeper = null;
      if (extras) extras(out);
      return out;
    },
    // The latest tick's state, not interpolated: what an onSample reader reads.
    tickState(out = emptyState()) {
      return core.getState(out, 1);
    },
  };
  return core;
}

// ---- The bf core: quadmath-sim-core ----

// Betaflight's arming-disable flags (runtime_config.h:43-68), by bit.
export const ARMING_FLAGS = [
  'NO_GYRO', 'FAILSAFE', 'RX_FAILSAFE', 'NOT_DISARMED', 'BOXFAILSAFE', 'RUNAWAY_TAKEOFF', 'CRASH_DETECTED', 'THROTTLE',
  'ANGLE', 'BOOT_GRACE_TIME', 'NOPREARM', 'LOAD', 'CALIBRATING', 'CLI', 'CMS_MENU', 'BST', 'MSP', 'PARALYZE', 'GPS',
  'RESC', 'DSHOT_TELEM', 'REBOOT_REQUIRED', 'DSHOT_BITBANG', 'ACC_CALIBRATION', 'MOTOR_PROTOCOL', 'ARM_SWITCH',
];
export const armingFlagNames = (flags) => ARMING_FLAGS.filter((_, bit) => flags & (1 << bit));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const us = (v) => Math.round(clamp(1500 + 500 * v, 1000, 2000));

// The stick an F flip (createBfCore startFlip) holds in crash flip, of full,
// until the quad is upright. On the Air65 on its back on a flat floor: 0.5
// does not lift it, 0.55 takes 544 ms (and none from resting 38 degrees on its
// side), 0.7 is up in 208 ms and stays up (up Z over 0.9), 0.9 rocks it back
// to up Z 0.22, and full stick carries it on over onto its back again (held,
// it tumbles about 800 ms before it settles).
export const FLIP_STICK = 0.7;
// How long the sim's own turtles (F, Easy mode's stick) stay upright before
// they let go: its roll is held at FLIP_STICK, so it does not rock back.
export const QUICK_UPRIGHT_US = 60_000;
const QUICK_ESTIMATE_DEG = 20;
// How long an arm's throttle hold (setArm holdThrottle, a turtle's arm) waits
// for Betaflight to arm, from when its first sample lands.
const HOLD_US = 200_000;

// ---- The bf core's aux channels ----

// AUX1..AUX12, after the four sticks: the 16 channels sim-core takes.
export const AUX_CHANNELS = 12;

// The mode boxes the page drives from its own controls (keyboard, touch, a
// gamepad with no switches), by Betaflight's permanent box id
// (msp/msp_box.c). PREARM goes with ARM.
const PAGE_BOXES = { 0: 'arm', 1: 'angle', 2: 'horizon', 35: 'flip', 36: 'arm' };

// Betaflight's aux slots, as its CLI prints them ("aux index box channel low
// high logic linkedTo"; SimCore.diff() gives them), as ranges: { box, ch (0
// is AUX1), lo, hi, and }, on Betaflight's 25 us steps. A range is active for
// lo <= value < hi, the value clamped to 900..2099 (fc/rc_modes.c
// isRangeActive); a range with lo >= hi is never active and is left out. and:
// the box's ranges must all be active (logic AND), not any one (OR). Linked
// modes (linkedTo) are not followed.
export function auxRanges(text) {
  const out = [];
  const step = (v) => 900 + 25 * Math.floor((clamp(v, 900, 2100) - 900) / 25);
  for (const line of String(text || '').split(/\r\n|\r|\n/)) {
    const m = line.trim().match(/^aux\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+(\d+))?/);
    if (!m) continue;
    const r = { box: +m[2], ch: +m[3], lo: step(+m[4]), hi: step(+m[5]), and: m[6] === '1' };
    if (r.lo < r.hi && r.ch < AUX_CHANNELS) out.push(r);
  }
  return out;
}

export const rangeActive = (r, value) => {
  const v = clamp(value, 900, 2099);
  return v >= r.lo && v < r.hi;
};

// sim-core takes channels in 1000..2000 only.
const CANDIDATES = [1000, 2000, 1500];
for (let v = 1000; v <= 2000; v += 25) if (!CANDIDATES.includes(v)) CANDIDATES.push(v);

// AUX1..AUX12 values (us) that put the page's boxes where it wants them:
// want { arm, angle, horizon, flip }. A wanted box's first range (in slot
// order: the switch the page moves; ARM and PREARM each have one), or every
// range of an AND box, must be active and an unwanted box's ranges inactive;
// on each channel the value is the first of 1000, 2000, 1500, then
// 1000..2000 by 25 that does that, or the one that misses fewest. Other boxes
// (BEEPER, an OR box's other ranges) land wherever that is, as switches left
// alone would. A channel with no range sits at 1000.
export function pageAux(ranges, want) {
  const first = new Map();
  for (const r of ranges) {
    const name = PAGE_BOXES[r.box];
    if (name && want[name] && !first.has(r.box)) first.set(r.box, r);
  }
  const out = new Array(AUX_CHANNELS).fill(1000);
  for (let ch = 0; ch < AUX_CHANNELS; ch++) {
    const on = ranges.filter((r) => r.ch === ch);
    if (!on.length) continue;
    let best = 1000;
    let bestMiss = Infinity;
    for (const v of CANDIDATES) {
      let miss = 0;
      for (const r of on) {
        const name = PAGE_BOXES[r.box];
        if (!name) continue;
        if (want[name] ? (r.and || first.get(r.box) === r) && !rangeActive(r, v) : rangeActive(r, v)) miss++;
      }
      if (miss < bestMiss) {
        best = v;
        bestMiss = miss;
        if (!miss) break;
      }
    }
    out[ch] = best;
  }
  return out;
}

// The flight mode a radio's AUX channels ask Betaflight for on the loaded
// config's switches, known as they are read: fc.mode says Acro from a respawn
// until Betaflight has had a frame of them, and stands still with the sim.
// ANGLE beats HORIZON, as in Betaflight (fc/core.c processRxModes).
export function auxMode(aux, ranges) {
  const on = (box) => {
    const own = ranges.filter((r) => r.box === box);
    const hit = (r) => rangeActive(r, Number.isFinite(aux[r.ch]) ? aux[r.ch] : 1000);
    return own.length > 0 && (own.some((r) => r.and) ? own.every(hit) : own.some(hit));
  };
  return on(1) ? 'angle' : on(2) ? 'horizon' : 'acro';
}

// A radio's AUX channels as Betaflight should get them, unchanged: every
// gamepad axis the stick map leaves free, in axis order, as AUX1, AUX2, ...
// (a TX16S in USB joystick mode: CH5..CH8 on axes 4..7), at 1500 + 500 x the
// axis, with no sign, deadzone or calibration of the page's. null when the
// pad is not a radio: its map has a spring throttle (a gamepad), or no axis
// is left over for a switch.
export function radioAux(gp, map) {
  if (!gp || !gp.axes || !map || !map.t || map.t.spring) return null;
  const sticks = new Set(['r', 'p', 'y', 't'].map((k) => map[k] && map[k].i));
  const out = [];
  for (let i = 0; i < gp.axes.length && out.length < AUX_CHANNELS; i++) {
    if (sticks.has(i)) continue;
    const v = Number(gp.axes[i]);
    out.push(us(Number.isFinite(v) ? v : -1));
  }
  return out.length ? out : null;
}

const switchOn = (gp, s) => {
  if (!s) return false;
  if (Number.isFinite(s.button)) {
    const b = gp.buttons && gp.buttons[s.button];
    return ((b && (b.pressed || b.value > 0.5)) ? 1 : -1) * (s.sign || 1) > 0.5;
  }
  const v = Number(gp.axes && gp.axes[s.i]);
  return Number.isFinite(v) && v * (s.sign || 1) > 0.5;
};

// "Use my radio switches" on the bf core: the radio's AUX channels (radioAux)
// with the pilot's own switches (sim-touch.js normalizeSwitches) moved onto
// the channels the loaded config's boxes listen on (ranges, auxRanges), so a
// radio with its ARM on AUX4 arms a diff that has ARM on AUX1. A switch
// already on its box's channel, the right way up, goes through untouched: an
// owner's radio on an owner's diff is radioAux, value for value. A skipped
// angle takes the page's flight mode (page.mode); a skipped turtle's box stays
// off.
export function switchAux(gp, map, switches, ranges, page = {}) {
  const base = radioAux(gp, map);
  const sw = switches;
  const out = base ? base.slice() : new Array(AUX_CHANNELS).fill(1000);
  const sticks = new Set(['r', 'p', 'y', 't'].map((k) => map[k] && map[k].i));
  const free = [];
  for (let i = 0; i < ((gp.axes && gp.axes.length) || 0); i++) if (!sticks.has(i)) free.push(i);
  const mode = sw.angle ? (switchOn(gp, sw.angle) ? 'angle' : 'acro') : page.mode;
  const paged = pageAux(ranges, {
    arm: switchOn(gp, sw.arm),
    flip: switchOn(gp, sw.turtle),
    angle: mode === 'angle',
    horizon: mode === 'horizon',
  });
  const own = { arm: sw.arm, flip: sw.turtle, angle: sw.angle, horizon: sw.angle };
  for (const r of ranges) {
    const name = PAGE_BOXES[r.box];
    if (!name) continue;
    const s = own[name];
    if (s && s.sign === 1 && Number.isFinite(s.i) && free[r.ch] === s.i) continue;
    out[r.ch] = paged[r.ch];
  }
  return out;
}

// RC channels for core.input(), function order: roll, pitch, yaw, throttle,
// AUX1..AUX12. The sticks pass 1:1 (stick forward is pitch above 1500; the
// throttle 0..1 is 1000..2000). AUX: sample.aux (a radio's, radioAux) as it
// is; otherwise the page's arm intent, flight mode and turtle on the loaded
// config's own switches (ranges, auxRanges).
export function bfChannels(sample, aux, ranges) {
  const ch = new Array(4 + AUX_CHANNELS).fill(1000);
  const radio = Array.isArray(sample.aux);
  ch[0] = us(sample.r);
  ch[1] = us(sample.p);
  ch[2] = us(sample.y);
  ch[3] = !radio && aux.holdThrottle ? 1000 : Math.round(1000 + 1000 * clamp(sample.t, 0, 1));
  const values = radio
    ? sample.aux
    : pageAux(ranges, { arm: !!aux.arm, angle: aux.mode === 'angle', horizon: aux.mode === 'horizon', flip: !!aux.turtle });
  for (let k = 0; k < AUX_CHANNELS; k++) {
    const v = Number(values[k]);
    if (Number.isFinite(v)) ch[4 + k] = Math.round(clamp(v, 1000, 2000));
  }
  return ch;
}

// The airframe with a map's contact profile (sim-whoop.js BOUNCE_MAPS) on its
// plant: a bounce map scales the plant's crash threshold (crashScale) for
// every contact there, so the crash events (Easy disarm, trick and coach
// crash, camera shake) fire where they did. Nothing else: since sim-core
// v0.9.0 the plant's contact is its own (wallFriction, contactRestitution,
// floorFriction), and the owner dropped the bounce x2 (bounceScale) and the
// wall x1.37 (wallRestitution) on the bf core after the A/B of 2026-11-23.
// The js core reads its profile itself (resolveDuctHit). No profile: the
// airframe as it is.
export function contactPlant(airframe, profile) {
  if (!profile || !airframe || !airframe.values) return airframe;
  const v = airframe.values;
  const scaled = (key, k) => {
    const f = v[key];
    if (!f || !Number.isFinite(f.value) || !(k > 0)) return f;
    return { ...f, value: f.value * k, note: (f.note ? f.note + '; ' : '') + 'x' + k + ' for a bounce map' };
  };
  return {
    ...airframe,
    values: {
      ...v,
      crashScale: scaled('crashScale', profile.crash),
    },
  };
}

// The tune-database.js card each class's bf config takes its P, I and D from:
// the owner's own quads. The bf core takes the 65's (sim.html BF_CLASSES); the
// 75 flies the Fractal75's own diff, whose P, I and D are not this card's.
export const BF_CLASS_TUNES = Object.freeze({
  whoop65: '65-betafpv-ryfly-1219s',
  whoop75: '75-betafpv-ryfly-hamo-45mm',
  whoop85: '85-happymodel-ryfly',
});

// A class's bf config: the owner's diff for it as it is (rates, filters,
// switches), with the class tune's P, I and D set on top in the diff's
// selected profile (a later set wins). Its rateprofile is never touched:
// rates are the pilot's, so every class flies the diff's. pids is a tune
// card's { roll: [P, I, D], pitch, yaw }; none: the diff as it is.
export function bfClassDiff(diff, pids) {
  if (!diff || !pids) return diff;
  const sel = [...String(diff).matchAll(/^[ \t]*profile[ \t]+(\d+)[ \t]*\r?$/gm)].pop();
  const lines = ['', '# the class tune\'s P, I and D', 'profile ' + (sel ? sel[1] : 0)];
  for (const a of ['roll', 'pitch', 'yaw']) {
    const [p, i, d] = pids[a];
    lines.push(`set p_${a} = ${p}`, `set i_${a} = ${i}`, `set d_${a} = ${d}`);
  }
  return String(diff).replace(/\s+$/, '') + lines.join('\n') + '\n';
}

// The sim-core releases by what each one's wasm says of itself: its plant,
// FC and state block lengths, and whether it takes ramps (sc_world_ramp). The
// wasm carries no version of its own (its only version strings are
// Betaflight's, the same in every release), so this is how the page reads
// which core it got rather than trusting its own SIM_CORE_VERSION: a cache
// can hand it the last release's files. v0.6.0, v0.7.0 and v0.8.0 shipped the
// same wasm, byte for byte (v0.7.0's physics moved in cli-policy.js), so they
// are one row and read as one. A release whose wasm reads as an older row's
// cannot be told apart from it here; tools/test_sim_core.mjs fails until it
// has a row of its own (a sim-core version export, then).
export const SIM_CORE_RELEASES = Object.freeze([
  Object.freeze({ v: 'v0.10.0', plant: 68, fc: 58, state: 45, ramps: true }),
  Object.freeze({ v: 'v0.9.0', plant: 62, fc: 58, state: 45, ramps: false }),
  Object.freeze({ v: 'v0.6.0-v0.8.0', plant: 55, fc: 58, state: 45, ramps: false }),
  Object.freeze({ v: 'v0.5.0', plant: 54, fc: 58, state: 45, ramps: false }),
  Object.freeze({ v: 'v0.4.0', plant: 54, fc: 57, state: 45, ramps: false }),
  Object.freeze({ v: 'v0.3.0', plant: 51, fc: 57, state: 45, ramps: false }),
]);

// What a compiled sim-core wasm says of itself (SIM_CORE_RELEASES), from a
// throwaway instance of it; null if it cannot say.
export function wasmShape(module) {
  try {
    if (!(module instanceof WebAssembly.Module)) return null;
    const names = new Set(WebAssembly.Module.exports(module).map((e) => e.name));
    const e = new WebAssembly.Instance(module, {}).exports;
    if (e._initialize) e._initialize();
    return { plant: e.sc_plant_len(), fc: e.sc_fc_len(), state: e.sc_state_len(), ramps: names.has('sc_world_ramp') };
  } catch (err) {
    return null;
  }
}

// The release a wasm shape is (SIM_CORE_RELEASES), or null for none known.
export function coreReleaseOf(shape) {
  if (!shape) return null;
  const r = SIM_CORE_RELEASES.find((x) => x.plant === shape.plant && x.fc === shape.fc && x.state === shape.state && x.ramps === shape.ramps);
  return r ? r.v : null;
}

// SimCore is quadmath-sim-core's class (vendor/sim-core/sim-core.js); wasm is
// its module's URL or bytes; airframe the plant file; diff the CLI text;
// world { floorZ, boxes, triggers } in module metres. The core's release is
// read off its wasm (release, shape) before it is configured, and goes on
// the error too when the configure throws (a stale file beside new ones).
export async function createBfCore({ SimCore, wasm, airframe, diff, world }) {
  const sim = await SimCore.load(wasm, { trace: false });
  const shape = wasmShape(sim.module);
  const release = coreReleaseOf(shape);
  let config = { diff, plant: airframe, world };
  let report;
  try {
    report = sim.configure(config);
  } catch (err) {
    if (err && typeof err === 'object') { err.coreRelease = release; err.coreShape = shape; }
    throw err;
  }
  // The loaded config's mode switches, as Betaflight has them.
  let ranges = auxRanges(sim.diff('all'));
  // 'page' (the page drives AUX) or 'radio' (a radio's AUX pass through):
  // whichever the last input() sample was.
  let auxSource = 'page';
  // Whether the last sample was a radio's with ARM on (its arm switch).
  let radioArm = false;
  const armOn = (values) => {
    const own = ranges.filter((r) => r.box === 0);
    const hit = (r) => rangeActive(r, Number.isFinite(values[r.ch]) ? values[r.ch] : 1000);
    return own.length > 0 && (own.some((r) => r.and) ? own.every(hit) : own.some(hit));
  };
  const clock = new InputClock();
  const link = new RadioLink(sim);
  const aux = { arm: false, mode: 'angle', turtle: false, holdThrottle: false };
  // When a hold (holdThrottle) ends unarmed: HOLD_US after the first input()
  // sample that carries it lands, null until that sample goes in. Counted
  // from setArm, a sample stamped ahead of slow frames or a late poll used
  // the hold up before Betaflight saw the arm.
  let holdUntilUs = null;
  // Turtle: null, or the step it is on (see startTurtle) and when it began.
  let turtle = null;
  let turtleAtUs = 0;
  let uprightAtUs = null;
  let quietAtUs = null;
  // F, the sim's flip (startFlip): null, or the way it rolls (r, p: -1, 0 or
  // 1, times FLIP_STICK) and when the roll began (atUs: null until Betaflight
  // is in crash flip).
  let auto = null;
  let simFlips = 0;
  const newAuto = () => ({ r: 0, p: 0, atUs: null });
  const endTurtle = () => { turtle = null; auto = null; };
  const upZ = () => {
    const [, x, y] = sim.state.quat;
    return 1 - 2 * (x * x + y * y);
  };
  // The short way over: toward the lower side, so the high side lifts over the
  // low edge; pitch when the nose or tail is lower than either side; flat to
  // 0.1 (about 6 degrees), a right roll (either way is the same there), or for
  // Easy mode's turtle the way the pilot's stick says. The
  // Air65 resting 38 degrees down on one side is up in 208 ms rolling that
  // way, 272 ms the other; resting tail-down, 208 ms on pitch, 240 on roll.
  const aimFlip = () => {
    const [w, x, y, z] = sim.state.quat;
    const left = 2 * (y * z + w * x);   // world Z of the body's left (+Y)
    const nose = 2 * (x * z - w * y);   // world Z of the nose (+X)
    auto.atUs = sim.simTimeUs;
    const flat = Math.max(Math.abs(left), Math.abs(nose)) < 0.1;
    if (flat && auto.easy) return;
    auto.r = 0;
    auto.p = 0;
    if (flat) auto.r = 1;
    else if (Math.abs(left) >= Math.abs(nose)) auto.r = left > 0 ? -1 : 1;
    else auto.p = nose > 0 ? 1 : -1;
  };
  // The quad's tilt from level, and Betaflight's estimate of it (fc.attitude
  // roll and pitch, degrees), in degrees.
  const DEG = 180 / Math.PI;
  const tiltDeg = () => Math.acos(clamp(upZ(), -1, 1)) * DEG;
  const estimateTiltDeg = (fc) => Math.acos(clamp(Math.cos(fc.attitude[0] / DEG) * Math.cos(fc.attitude[1] / DEG), -1, 1)) * DEG;
  const toTurtle = (phase) => { turtle = phase; turtleAtUs = sim.simTimeUs; uprightAtUs = null; quietAtUs = null; };
  // A pose sent by respawn() or teleport() lands on the next tick; until a
  // tick has run, getState() reports it rather than the pose it replaces.
  let pendingPose = null;
  let flightUs = 0;
  let pending = [];
  let inputErrors = 0;
  // The stamp of the last sample the ring took (input()), -1 after a boot: a
  // sample stamped before it is refused, so a page stepping on the sim's own
  // samples (sim.html bfTurtleSample) waits for the sim to pass it.
  let lastInputUs = -1;
  const g = airframe.values.gravity ? airframe.values.gravity.value : 9.81;
  const weightN = airframe.values.mass.value * g;
  const tmaxN = airframe.values.tmax.value;
  // Whatever reboots the instance: a fresh clock, ring and link, disarmed.
  // keepLink: a radio's link stays up, unless its arm switch is on.
  const rebooted = (keepLink = false) => {
    clock.rebase();
    lastInputUs = -1;
    link.reset(sim);
    if (auxSource === 'radio' && !(keepLink && !radioArm)) link.drop();
    aux.arm = false;
    aux.holdThrottle = false;
    aux.turtle = false;
    endTurtle();
  };
  const configured = (r) => {
    core.report = r;
    ranges = auxRanges(sim.diff('all'));
  };
  const core = {
    kind: 'bf',
    ready: true,
    report,
    release,
    shape,
    sim,
    link,
    aux,
    maxThrustN: 4 * tmaxN,
    cells: airframe.values.cells ? airframe.values.cells.value : 1,
    get simTimeUs() { return sim.simTimeUs; },
    get alpha() { return sim.alpha; },
    get tickUs() { return sim.tickUs; },
    get flightMs() { return flightUs / 1000; },
    get inputErrors() { return inputErrors; },
    get lastInputUs() { return lastInputUs; },
    stamp(wallMs) { return clock.stamp(sim, wallMs); },
    anchor(wallMs) { clock.anchor(sim, wallMs); },
    // The loaded config's aux ranges (auxRanges), and the page's modes and
    // AUX numbers on them.
    get auxRanges() { return ranges; },
    get auxSource() { return auxSource; },
    // The radio's arm switch is on, whether or not Betaflight has armed.
    get radioArmOn() { return auxSource === 'radio' && radioArm; },
    hasMode(mode) {
      return mode === 'acro' || ranges.some((r) => PAGE_BOXES[r.box] === mode && r.box !== 36);
    },
    auxOf(mode) {
      const r = ranges.find((x) => PAGE_BOXES[x.box] === mode && x.box !== 36);
      return r ? r.ch + 1 : null;
    },
    // sample: { r, p, y, t } and, from a radio, aux (radioAux). A change of
    // source drops the page's arm intent and any turtle; a radio taking over
    // also drops the link for a moment.
    input(sample, stampUs) {
      const source = Array.isArray(sample.aux) ? 'radio' : 'page';
      if (source !== auxSource) {
        auxSource = source;
        aux.arm = false;
        aux.holdThrottle = false;
        aux.turtle = false;
        endTurtle();
        // A radio taking over: the link drops and comes back with its
        // switches as they are, so an ARM already on meets Betaflight's
        // guard (NOT_DISARMED), as at a boot.
        if (source === 'radio') link.drop();
      }
      radioArm = source === 'radio' && armOn(sample.aux);
      // An F flip flies its own sticks until the quad is upright: centred with
      // the throttle low, and in the 'flip' step its roll.
      if (auto && turtle !== 'rearm') {
        const k = turtle === 'flip' && auto.atUs !== null ? FLIP_STICK : 0;
        sample = { r: k * auto.r, p: k * auto.p, y: 0, t: 0 };
      }
      try {
        sim.input(bfChannels(sample, aux, ranges), stampUs);
        lastInputUs = stampUs;
        link.sample(stampUs);
        if (aux.holdThrottle && holdUntilUs === null) holdUntilUs = stampUs + HOLD_US;
      } catch (err) {
        inputErrors++;
      }
    },
    // Arm intent drives the ARM switch; Betaflight decides. holdThrottle
    // sends the throttle low with it until Betaflight has armed or HOLD_US
    // (200 ms) have passed since the first sample with it landed, so a
    // throttle-rise auto-arm meets Betaflight's low-throttle check.
    // A disarm also ends a turtle.
    setArm(on, { holdThrottle = false } = {}) {
      aux.arm = !!on;
      aux.holdThrottle = !!on && holdThrottle;
      holdUntilUs = null;
      if (!on && turtle) {
        aux.turtle = false;
        endTurtle();
      }
    },
    setMode(mode) { aux.mode = mode; },
    setTurtle(on) { aux.turtle = !!on; },
    // Turtle is Betaflight's own crash flip, on the config's FLIP OVER AFTER
    // CRASH switch (AUX3 on the owner's Air65). Betaflight enters it only when
    // it arms with that switch on, and leaves it only on a disarm (fc/core.c
    // tryArm, disarm), so on page-driven aux the page runs the switch the way
    // a pilot would:
    //   'disarm'  armed when it began: ARM off, FLIP on, until disarmed;
    //   'arm'     ARM on, throttle held low, until armed in crash flip;
    //   'flip'    the roll and pitch sticks drive crash flip, until upright
    //             for 150 ms (a disarm mid-roll lets it roll on over);
    //   'rearm'   FLIP off and ARM off (that disarm ends crash flip), until
    //             the pilot's throttle is low and the sticks centred, the
    //             quad at rest, Betaflight showing no arming flag, its
    //             filtered gyro quiet (under 0.5 deg/s on every axis) for
    //             500 ms and its attitude estimate agreeing with the quad's
    //             tilt to 0.1 degrees, its resolution; then ARM on: armed to fly. (A fast
    //             flip outruns the gyro's 2000 deg/s: the estimate is left
    //             degrees off and the filtered gyro rings for a while after,
    //             and armed in angle mode on the floor that error grows
    //             until the quad rolls onto its side; disarmed, both settle.
    //             An arm with the roll stick still over flies it back onto
    //             its back. ARM on with any flag latches ARM_SWITCH until ARM
    //             drops.)
    //   'quick'   the sim's own turtles (F, and Easy mode's stick): upright
    //             for QUICK_UPRIGHT_US, FLIP and ARM off; once Betaflight has
    //             disarmed and shows no arming flag, ARM on, the throttle
    //             channel still held low and the sticks centred (input());
    //             armed, the pilot's sticks are handed back. No wait for the
    //             gyro: flyable in a few ticks. Only in a mode that flies on
    //             Betaflight's attitude estimate (angle, horizon) does ARM wait
    //             for it, when it is QUICK_ESTIMATE_DEG or more off the quad's
    //             tilt: armed on a lost estimate, angle mode rights the quad
    //             onto its back. A flip it tracked is under 10 degrees off.
    get turtlePhase() { return turtle; },
    // false when the config has no FLIP OVER AFTER CRASH switch.
    startTurtle() {
      if (turtle) return true;
      if (!ranges.some((r) => r.box === 35)) return false;
      aux.turtle = true;
      aux.holdThrottle = false;
      if (sim.fc.armed) {
        aux.arm = false;
        toTurtle('disarm');
      } else {
        aux.arm = true;
        aux.holdThrottle = true;
        holdUntilUs = null;
        toTurtle('arm');
      }
      return true;
    },
    // F, the sim's flip: a sim assist, not piloting (the page logs each one).
    // The turtle above with the sim on the sticks (input()): FLIP on, ARM on
    // with the throttle low, then FLIP_STICK the short way over (aimFlip),
    // held to the turtle's 'upright' and let go there; from 'upright' on, the
    // turtle's own steps: crash flip ends on the disarm, and ARM comes back
    // once the pilot's throttle is low. Not upright 3 s into the roll: 'stuck',
    // FLIP and ARM off (on its back beside a wall the Air65 stands on its edge
    // against it and walks up in about 1.7 s). Only upside down on the floor
    // (up Z under -0.35 within 4 cm of it, as the page's bfFlippedOnFloor),
    // stuck (the page's stuck test, sim-feel.js stepStuck, past 60 degrees:
    // propped on a box, on a bridge, in a slot), or to take over a turtle the
    // pilot started that is not upright yet. true
    // when it starts; otherwise why not, nothing changed: 'busy' (an F flip
    // under way, or a turtle past upright), 'not-flipped', 'radio' (the radio's
    // switches fly) or 'no-switch' (no FLIP OVER AFTER CRASH in the diff).
    startFlip(stuck = false) {
      if (turtle) {
        if (auto || turtle === 'rearm') return 'busy';
        auto = newAuto();
        if (turtle === 'flip') aimFlip();
        simFlips++;
        return true;
      }
      if (!stuck && !(upZ() < -0.35 && sim.state.groundClearance <= 0.04)) return 'not-flipped';
      if (auxSource === 'radio') return 'radio';
      if (!core.startTurtle()) return 'no-switch';
      auto = newAuto();
      simFlips++;
      return true;
    },
    // Easy mode's turtle: at rest and not upright (the page's wantsEasyTurtle),
    // a full stick. Lying flat on its back the stick's way (r or p, -1 or 1, the
    // other 0) rolls it; on a side, the short way toward upright (aimFlip). The
    // page drives FLIP and ARM as for F, and holds FLIP_STICK (a full stick
    // carries the Air65 back over), to upright; there it re-arms ('quick'), or with rearm false lets go
    // disarmed. Not an assist: not counted as an F flip. The page takes the AUX
    // channels from a radio here for the length of the turtle (a switch layout
    // with no turtle switch); true when it starts, otherwise 'busy',
    // 'not-flipped' or 'no-switch'. stuck: the page's stuck test passed
    // (sim-feel.js stepStuck: propped, wedged or leaning, still for a second),
    // where clearance alone reads it as off the floor.
    startEasyTurtle(r, p, rearm = true, stuck = false) {
      if (turtle) return 'busy';
      if (!stuck && !(upZ() < 0.5 && sim.state.groundClearance <= 0.04)) return 'not-flipped';
      if (!ranges.some((x) => x.box === 35)) return 'no-switch';
      auxSource = 'page';
      core.startTurtle();
      auto = { r, p, atUs: null, easy: true, rearm };
      return true;
    },
    // Whether the turtle under way is Easy mode's.
    get turtleEasy() { return !!(auto && auto.easy); },
    // Whether the turtle under way is an F flip, and how many F flips this
    // core has started.
    get turtleAuto() { return !!auto; },
    get simFlips() { return simFlips; },
    // Once per input sample, before input(). throttleLow: the pilot's throttle
    // is low enough to arm; sticksCentred: roll, pitch and yaw near centre.
    // Returns what changed: 'flip' (in crash flip),
    // 'upright', 'rearm' (ARM back on), 'refused' (Betaflight did not arm
    // into crash flip; the reason is in armingDisableFlags), 'ended'
    // (Betaflight disarmed during the flip), 'stuck' (an F flip that did not
    // come up: FLIP and ARM off), or null.
    stepTurtle(throttleLow, sticksCentred = true) {
      const fc = sim.fc;
      const sinceUs = sim.simTimeUs - turtleAtUs;
      switch (turtle) {
        case 'disarm':
          if (!fc.armed) {
            aux.arm = true;
            aux.holdThrottle = true;
            holdUntilUs = null;
            toTurtle('arm');
          }
          return null;
        case 'arm':
          if (fc.armed && fc.crashFlip) {
            toTurtle('flip');
            if (auto) aimFlip();
            return 'flip';
          }
          if (sinceUs > 400_000) {
            aux.turtle = false;
            aux.arm = false;
            aux.holdThrottle = false;
            endTurtle();
            return 'refused';
          }
          return null;
        case 'flip':
          if (!fc.armed) {
            aux.turtle = false;
            aux.arm = false;
            endTurtle();
            return 'ended';
          }
          if (upZ() <= 0.9) uprightAtUs = null;
          else if (uprightAtUs === null) uprightAtUs = sim.simTimeUs;
          else if (sim.simTimeUs - uprightAtUs >= (auto ? QUICK_UPRIGHT_US : 150_000)) {
            aux.turtle = false;
            aux.arm = false;
            if (auto && auto.rearm === false) endTurtle();
            else toTurtle(auto ? 'quick' : 'rearm');
            return 'upright';
          }
          if (auto && uprightAtUs === null && sim.simTimeUs - auto.atUs >= 3_000_000) {
            aux.turtle = false;
            aux.arm = false;
            endTurtle();
            return 'stuck';
          }
          return null;
        case 'quick':
          if (!aux.arm) {
            if (!fc.armed && (fc.armingDisableFlags & ~(1 << 25)) === 0
              && (aux.mode === 'acro' || Math.abs(estimateTiltDeg(fc) - tiltDeg()) < QUICK_ESTIMATE_DEG)) aux.arm = true;
          } else if (fc.armed) {
            endTurtle();
            return 'rearm';
          }
          if (sinceUs > 2_000_000) {
            aux.arm = false;
            endTurtle();
            return 'refused';
          }
          return null;
        case 'rearm':
          if (fc.gyroFiltered.some((g) => Math.abs(g) >= 0.5)) quietAtUs = null;
          else if (quietAtUs === null) quietAtUs = sim.simTimeUs;
          if (!fc.armed && throttleLow && sticksCentred && (fc.armingDisableFlags & ~(1 << 25)) === 0
            && quietAtUs !== null && sim.simTimeUs - quietAtUs >= 500_000
            && Math.hypot(...sim.state.omega) < 0.5 && Math.abs(estimateTiltDeg(fc) - tiltDeg()) < 0.1) {
            aux.arm = true;
            endTurtle();
            return 'rearm';
          }
          return null;
        default:
          return null;
      }
    },
    // want: whether the radio link should be up (false while calibrating).
    // onEvent(e), if given, is called for each event as it happens: a tick
    // that enters a trigger ends sim.advance() early, so a portal's teleport
    // lands on the next tick (sim-core.js advance()), not a frame later.
    // onSample, if given, is called each time the sim clock lands on a
    // multiple of SAMPLE_US, the latest tick readable (tickState): the frame
    // time is fed to sim-core in pieces that end there. Whole ticks are the
    // same as one piece; a frame of SAMPLE_MAX_FRAME_MS or more (a pause)
    // goes in one piece, unsampled.
    advance(frameMs, want = true, onEvent = null, onSample = null) {
      if (!(frameMs >= 0)) return 0;
      const flush = () => {
        for (const e of sim.events()) {
          if (onEvent) onEvent(e);
          else pending.push(e);
        }
      };
      const run = (ms) => {
        let n = sim.advance(ms);
        if (n) pendingPose = null;
        flush();
        while (sim.alpha >= 1) {
          const more = sim.advance(0);
          if (more) pendingPose = null;
          n += more;
          flush();
          if (!more) break;
        }
        flightUs += n * TICK_US;
        return n;
      };
      let ran = 0;
      if (!onSample || frameMs >= SAMPLE_MAX_FRAME_MS) {
        ran = run(frameMs);
      } else {
        let left = frameMs;
        for (let guard = 0; left > 0 && guard < 512; guard++) {
          // The frame time that brings the accumulator to the next sample.
          const toUs = SAMPLE_US - (sim.simTimeUs % SAMPLE_US);
          const needMs = Math.max(0, (toUs - sim.alpha * sim.tickUs) / 1000);
          const ms = needMs < left ? needMs : left;
          left -= ms;
          const n = run(ms);
          ran += n;
          if (n && sim.simTimeUs % SAMPLE_US === 0) onSample();
          if (!n && ms === 0) break;
        }
        // Never strand frame time: whatever the pieces did not feed goes in
        // one piece, unsampled.
        if (left > 0) ran += run(left);
      }
      link.update(want);
      if (aux.holdThrottle && (sim.fc.armed || (holdUntilUs !== null && sim.simTimeUs >= holdUntilUs))) {
        if (!sim.fc.armed) aux.arm = false;   // Betaflight refused: the reason is on the OSD
        aux.holdThrottle = false;
      }
      return ran;
    },
    events() {
      const out = pending;
      pending = [];
      return out;
    },
    // q defaults to the latest tick's attitude (not a render-interpolated one).
    teleport(pos, q = null, vel = { x: 0, y: 0, z: 0 }) {
      if (!q) {
        const [w, x, y, z] = sim.state.quat;
        q = { x, y, z, w };
      }
      sim.teleport({ pos: [pos.x, pos.y, pos.z], quat: [q.w, q.x, q.y, q.z], vel: [vel.x, vel.y, vel.z] });
      pendingPose = { pos: { ...pos }, q: { x: q.x, y: q.y, z: q.z, w: q.w }, vel: { ...vel } };
    },
    // A fresh instance at pos/q, disarmed. world: a new world (configure again,
    // full pack); otherwise reinit, the pack carried unless freshPack.
    // keepLink: the page's own pack swap (RadioLink).
    respawn(pos, q, { freshPack = false, world = null, keepLink = false } = {}) {
      if (world) {
        config = { ...config, world };
        configured(sim.configure(config));
      } else {
        sim.reinit({ freshPack });
      }
      pending = [];
      rebooted(keepLink);
      core.teleport(pos, q);
    },
    // A new CLI diff on the same world: configure again (Betaflight reboots).
    loadDiff(text) {
      config = { ...config, diff: text };
      const r = sim.configure(config);
      configured(r);
      pending = [];
      rebooted();
      return r;
    },
    // A new plant (a map's contact profile, contactPlant) on the same diff and
    // world: configure again (Betaflight reboots). The stored config changes
    // only once the new image boots.
    setPlant(plant) {
      const next = { ...config, plant };
      const r = sim.configure(next);
      config = next;
      configured(r);
      pending = [];
      rebooted();
      return r;
    },
    // The latest tick's state, not interpolated: what an onSample reader reads.
    tickState(out = emptyState()) {
      return core.getState(out, 1);
    },
    // alpha: the render interpolation (default the accumulator's); 1 is the
    // latest tick.
    getState(out = emptyState(), alpha = null) {
      const s = alpha === 1 ? sim.state : sim.lerpState(alpha == null ? undefined : alpha);
      const fc = sim.fc;
      out.kind = 'bf';
      out.flightMs = flightUs / 1000;
      let [px, py, pz] = s.pos;
      let [vx, vy, vz] = s.vel;
      let [qw, qx, qy, qz] = s.quat;
      if (pendingPose) {
        ({ x: px, y: py, z: pz } = pendingPose.pos);
        ({ x: vx, y: vy, z: vz } = pendingPose.vel);
        ({ x: qx, y: qy, z: qz, w: qw } = pendingPose.q);
      }
      out.position.x = px; out.position.y = py; out.position.z = pz;
      out.velocity.x = vx; out.velocity.y = vy; out.velocity.z = vz;
      out.quaternion.x = qx; out.quaternion.y = qy; out.quaternion.z = qz; out.quaternion.w = qw;
      out.omega.x = s.omega[0]; out.omega.y = s.omega[1]; out.omega.z = s.omega[2];
      out.armed = !!fc.armed;
      out.airborne = !!s.airborne;
      out.clearance = s.groundClearance;
      out.flightMode = fc.mode.angle ? 'angle' : fc.mode.horizon ? 'horizon' : 'acro';
      // Roll and pitch as quadphysics.js's attitudeOf: from the body up axis.
      const ux = 2 * (qx * qz + qw * qy);
      const uy = 2 * (qy * qz - qw * qx);
      const uz = 1 - 2 * (qx * qx + qy * qy);
      out.attitude.roll = Math.atan2(-uy, uz);
      out.attitude.pitch = Math.atan2(ux, uz);
      for (let i = 0; i < 4; i++) out.motorOutputs[i] = s.motorOut[i];
      if (!out.rpm) out.rpm = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) out.rpm[i] = s.rpm[i];
      out.contactFlags = s.contactFlags;
      // Betaflight's beeper sounding now (isBeeperOn(), sim-core v0.5.0),
      // muted while AUX3 is high (rcData[6]: the owner's BEEPER, which shares
      // the turtle switch); arm and disarm beeps play.
      out.beeper = fc.beeper && !(fc.rcData[6] >= 1700);
      const thrust = s.thrustN.reduce((a, b) => a + Math.abs(b), 0);
      out.totalThrustAbsN = thrust;
      out.twr = thrust / weightN;
      out.battV = fc.vbat;
      out.soc = s.soc;
      out.armingDisableFlags = fc.armingDisableFlags;
      out.crashFlip = !!fc.crashFlip;
      return out;
    },
  };
  return core;
}
