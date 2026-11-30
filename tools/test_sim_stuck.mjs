// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Stuck (sim-feel.js stuckPose, stepStuck): at rest where it cannot fly off,
// and what Easy mode does there (sim-3d.js stepEasyArm's 'stuck' disarm, the
// stick turtle through sim-core-adapter.js startEasyTurtle's stuck override).
//   - The test on its own, on the poses measured on sim-core v0.9.0.
//   - The bf core in node (the vendored sim-core, the Air65, the page's crash
//     x4): each pose put down or flown into, then the page's order once a
//     4 ms sample (pollInput): stepStuck, Easy mode's arm and disarm
//     (stepEasyArm), its stick turtle (wantsEasyTurtle, startEasyTurtle), the
//     turtle's steps. Propped on a wall mid-air it drops; upside down on a 60
//     or 100 mm bridge and leaning on a wall a full stick brings it back; on
//     its side in a slot the turtle ends 'stuck' (Betaflight's crash flip
//     pushes it into the slot's side); perched on a box top, level across a
//     gap, hovering beside a wall and brushing past one, nothing.
// The page in Chrome: tools/test_sim_easy_mode.mjs.
//   node tools/test_sim_stuck.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  stuckPose, stepStuck, wantsEasyTurtle, flipHintText, stuckRespawnText, shouldToastFlip,
  STUCK_STILL_S, STUCK_MEAN_OMEGA, STUCK_HOLD_S, EASY_TURTLE_UP_Z,
} from '../sim-feel.js';
import { stepEasyArm, isLanded } from '../sim-3d.js';
import { createBfCore, contactPlant, TICK_US, SAMPLE_US } from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const DIFF = readFileSync(join(root, 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), 'utf8');
const AIR = contactPlant(JSON.parse(readFileSync(join(root, 'vendor/sim-core/airframes/air65.json'), 'utf8')), { crash: 4 });
const DT = SAMPLE_US / 1e6;
const DEG = Math.PI / 180;

// n samples of one reading; the last state.
function hold(info, seconds, dt = DT) {
  let st = {};
  for (let i = 0; i < Math.round(seconds / dt); i++) st = stepStuck(st, info, dt);
  return st;
}

// Readings off sim-core v0.9.0 (the Air65, crash x4; tools in the PR notes).
const POSES = {
  perched: { upZ: 1, clearanceM: 0, contactFlags: 2, speed: 0, omega: 0, twr: 0.03 },
  levelAcrossAGap: { upZ: 1, clearanceM: 0.3, contactFlags: 2, speed: 0, omega: 0, twr: 0.03 },
  // The Fractal75 on its battery pack (v0.10.0): about 16 degrees on a top.
  perchedOnAPack: { upZ: Math.cos(16 * DEG), clearanceM: 0.01, contactFlags: 2, speed: 0, omega: 0, twr: 0 },
  onTheFloor: { upZ: 1, clearanceM: 0, contactFlags: 1, speed: 0, omega: 0, twr: 0.03 },
  proppedMidAir: { upZ: 0.32, clearanceM: 1.46, contactFlags: 2, speed: 0.08, omega: 1.3, twr: 2.1 },
  leaning55: { upZ: 0.57, clearanceM: 0.025, contactFlags: 3, speed: 0, omega: 0, twr: 0 },
  bridge100: { upZ: -1, clearanceM: 0.088, contactFlags: 2, speed: 0, omega: 0, twr: 0 },
  slot: { upZ: -0.21, clearanceM: 0.023, contactFlags: 3, speed: 0.03, omega: 1.1, twr: 2.1 },
  brushing: { upZ: 1, clearanceM: 1.8, contactFlags: 2, speed: 1.9, omega: 0.04, twr: 1.2 },
  hoverLean35: { upZ: Math.cos(35 * DEG), clearanceM: 1, contactFlags: 2, speed: 0.05, omega: 0.3, twr: 1.25 },
};

test('the pose: tipped past 60 degrees, or leaning on a box past 30 with its thrust under half its weight; supported and slow', () => {
  for (const k of ['proppedMidAir', 'leaning55', 'bridge100', 'slot']) assert.equal(stuckPose(POSES[k]), true, k);
  for (const k of ['perched', 'levelAcrossAGap', 'perchedOnAPack', 'onTheFloor', 'brushing', 'hoverLean35']) assert.equal(stuckPose(POSES[k]), false, k);
  assert.equal(stuckPose({ ...POSES.bridge100, threeD: true }), false, '3D: none');
  assert.equal(stuckPose({ ...POSES.proppedMidAir, contactFlags: 0 }), false, 'touching nothing, high up: flying');
  assert.equal(stuckPose({ ...POSES.leaning55, contactFlags: 1 }), false, 'tilted on the floor alone, under 60: not held up by a box');
  assert.equal(stuckPose({ upZ: -1, clearanceM: 0.01, contactFlags: null, speed: 0, omega: 0 }), true, 'the js core: on its back by clearance');
  assert.equal(stuckPose({ upZ: -1, clearanceM: 0.088, contactFlags: null, speed: 0, omega: 0 }), false, 'the js core has no contact flags');
  assert.equal(stuckPose({ ...POSES.leaning55, twr: 1 }), false, 'its thrust carrying it (0.57): not held up');
});

test('stuck: the pose held a second, the body rate\'s running mean under 3 rad/s; broken, it starts over', () => {
  assert.equal(hold(POSES.bridge100, STUCK_STILL_S - 0.02).stuck, false, 'under a second');
  assert.equal(hold(POSES.bridge100, STUCK_STILL_S).stuck, true, 'a second');
  assert.equal(hold(POSES.proppedMidAir, 1.2).stuck, true, 'the armed buzz on a wall (mean 1.3) is still');
  assert.equal(hold({ ...POSES.slot, omega: 4 }, 3).stuck, false, 'a mean of 4 rad/s is not');
  // A buzz averaging under 3 with peaks over it: still.
  let st = {};
  for (let i = 0; i < 400; i++) st = stepStuck(st, { ...POSES.proppedMidAir, omega: i % 2 ? 0.2 : 2.9 }, DT);
  assert.equal(st.stuck, true, 'peaks of 2.9, a mean of 1.55');
  // An impact spike first: the mean comes down before it counts.
  st = stepStuck({}, { ...POSES.bridge100, omega: 20 }, DT);
  for (let i = 0; i < 250; i++) st = stepStuck(st, POSES.bridge100, DT);
  assert.equal(st.stuck, false, 'a second after a 20 rad/s start: the mean still over 3');
  for (let i = 0; i < 300; i++) st = stepStuck(st, POSES.bridge100, DT);
  assert.equal(st.stuck, true, 'and once it has settled');
  st = stepStuck(st, POSES.perched, DT);
  assert.deepEqual(st, { pose: false, heldS: 0, omegaMean: 0, stuck: false }, 'broken: over');
  assert.equal(STUCK_MEAN_OMEGA, 3);
});

test('Easy mode: a full stick turtles stuck; stuck disarms an armed quad (after a crash at rest, which comes first)', () => {
  const full = { r: 1, p: 0, speed: 0, omega: 2.5, upZ: 0.32, clearanceM: 1.46 };
  assert.equal(wantsEasyTurtle(full), false, 'propped mid-air, the old rule: off the floor');
  assert.equal(wantsEasyTurtle({ ...full, stuck: true }), true, 'stuck');
  assert.equal(wantsEasyTurtle({ ...full, stuck: true, r: 0.5 }), false, 'a full stick only');
  assert.equal(wantsEasyTurtle({ ...full, stuck: true, threeD: true }), false, '3D: none');
  const s = { t: 0.55, dt: DT, armed: true, autoArm: true, ready: true };
  assert.equal(stepEasyArm({ raised: true }, { ...s, landed: false, crashed: false, stuck: true }).reason, 'stuck', 'mid-air, any throttle');
  assert.equal(stepEasyArm({}, { ...s, landed: true, crashed: true, stuck: true }).reason, 'crash');
  assert.equal(stepEasyArm({}, { ...s, landed: false, crashed: false, stuck: false }).disarm, false);
});

test('the hint: STUCK when held up or leaning, FLIPPED when lying tipped; after a failed turtle, the respawn, R or the touch RESPAWN', () => {
  assert.equal(flipHintText({ easy: true, stuck: true, upZ: 0.32, clearanceM: 1.46 }), 'STUCK — FULL ROLL OR PITCH STICK · R RESPAWNS');
  assert.equal(flipHintText({ easy: true, stuck: true, upZ: 0.57, clearanceM: 0.025 }), 'STUCK — FULL ROLL OR PITCH STICK · R RESPAWNS');
  assert.equal(flipHintText({ easy: true, stuck: true, upZ: -1, clearanceM: 0.088, touch: true }), 'STUCK — FULL ROLL OR PITCH STICK · OR RESPAWN');
  assert.equal(flipHintText({ easy: true, stuck: true, upZ: -1, clearanceM: 0.01 }), 'FLIPPED — FULL ROLL OR PITCH STICK · R RESPAWNS');
  assert.equal(flipHintText({ easy: true, upZ: -1 }), 'FLIPPED — FULL ROLL OR PITCH STICK · R RESPAWNS', 'no stuck reading: as before');
  assert.equal(flipHintText({ easy: true, stuck: true, turtleFailed: true }), 'STUCK — R TO RESPAWN');
  assert.equal(flipHintText({ easy: true, stuck: true, turtleFailed: true, touch: true }), 'STUCK — TAP RESPAWN');
  assert.equal(stuckRespawnText({}), 'STUCK — R TO RESPAWN');
  assert.equal(stuckRespawnText({ touch: true }), 'STUCK — TAP RESPAWN');
  // Easy mode: the stuck test's own hold; elsewhere the turtled-on-the-floor test.
  assert.equal(shouldToastFlip({ easy: true, stuck: true, upZ: 0.32, clearanceM: 1.46, speed: 0.08, omega: 1.3, heldS: STUCK_HOLD_S }), true);
  assert.equal(shouldToastFlip({ easy: true, stuck: false, upZ: -1, clearanceM: 0.01, speed: 0, omega: 0, heldS: STUCK_HOLD_S }), false);
  assert.equal(shouldToastFlip({ easy: false, upZ: 0.32, clearanceM: 1.46, contact: true, speed: 0.08, omega: 1.3, heldS: STUCK_HOLD_S }), false);
});

// ---- The bf core ----

// Duct rims and canopy: how far the hull reaches along world direction d at
// attitude q (module frame), to put it down touching a wall.
const val = (k) => AIR.values[k].value;
const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const rotate = (q, v) => qmul(qmul(q, [0, ...v]), [q[0], -q[1], -q[2], -q[3]]).slice(1);
function reach(q, d) {
  const arm = val('wheelbase') / 2 * Math.SQRT1_2, R = val('ductOuterRadius');
  let best = -Infinity;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const z of [-val('hullBelow'), -val('hullBelow') + val('ductHeight')]) {
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * 2 * Math.PI, w = rotate(q, [sx * arm + R * Math.cos(a), sy * arm + R * Math.sin(a), z]);
        best = Math.max(best, w[0] * d[0] + w[1] * d[1] + w[2] * d[2]);
      }
    }
  }
  const c = rotate(q, [0, 0, val('hullAbove')]);
  return Math.max(best, c[0] * d[0] + c[1] * d[1] + c[2] * d[2]);
}
const qAxis = (ax, a) => ({ w: Math.cos(a / 2), x: ax[0] * Math.sin(a / 2), y: ax[1] * Math.sin(a / 2), z: ax[2] * Math.sin(a / 2) });
const arr = (q) => [q.w, q.x, q.y, q.z];

// The core on 1 ms ticks, the page's order every 4 ms sample (pollInput:
// stepStuck, Easy mode's arm and disarm, its stick turtle, then the turtle's
// steps; turtleRearmed's throttle hold is not modelled: the stick here is let
// go once a turtle starts).
async function easyRig(boxes, mode = 'angle') {
  const core = await createBfCore({ SimCore, wasm: readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')), airframe: AIR, diff: DIFF, world: { floorZ: 0, boxes } });
  core.setMode(mode);
  const rig = { core, stick: { r: 0, p: 0, y: 0, t: 0 }, wall: 0, stuck: {}, easy: {}, disarms: [], events: [], turtles: 0, stuckSeen: false, easyOn: true, boxSeen: false };
  // The page's arm (tryArm): the stuck test starts over.
  rig.arm = () => { rig.stuck = {}; core.setArm(true, { holdThrottle: true }); };
  rig.upZ = () => { const [, x, y] = core.sim.state.quat; return 1 - 2 * (x * x + y * y); };
  rig.sample = () => {
    const s = core.getState();
    const upZ = rig.upZ(), speed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), omega = Math.hypot(s.omega.x, s.omega.y, s.omega.z);
    rig.stuck = stepStuck(rig.stuck, { upZ, clearanceM: s.clearance, contactFlags: s.contactFlags, speed, omega, twr: s.twr }, DT);
    if (rig.stuck.stuck) rig.stuckSeen = true;
    if (s.contactFlags & 2) rig.boxSeen = true;
    if (core.turtlePhase == null && rig.easyOn) {
      const armed = s.armed || core.aux.arm;
      const flipped = upZ < EASY_TURTLE_UP_Z && s.clearance <= 0.04;
      const out = stepEasyArm(rig.easy, { t: rig.stick.t, dt: DT, armed, autoArm: false, ready: true,
        landed: isLanded({ clearanceM: s.clearance, speed, omega }), crashed: flipped, blocked: true, stuck: !!rig.stuck.stuck });
      rig.easy = out.state;
      if (out.disarm) {
        rig.disarms.push(out.reason);
        if (out.reason === 'stuck') rig.stuck = {};
        core.setArm(false);
      }
      if (wantsEasyTurtle({ upZ, clearanceM: s.clearance, speed, omega, r: rig.stick.r, p: rig.stick.p, stuck: !!rig.stuck.stuck })) {
        const roll = Math.abs(rig.stick.r) >= Math.abs(rig.stick.p);
        if (core.startEasyTurtle(roll ? Math.sign(rig.stick.r) : 0, roll ? 0 : Math.sign(rig.stick.p), true, !!rig.stuck.stuck) === true) {
          rig.turtles++;
          rig.stick = { r: 0, p: 0, y: 0, t: 0 };
        }
      }
    }
    if (core.turtlePhase) { const e = core.stepTurtle(rig.stick.t < 0.05, true); if (e) rig.events.push(e); }
  };
  rig.run = (ms) => {
    for (const end = rig.wall + ms; rig.wall < end;) {
      if (rig.wall % (SAMPLE_US / 1000) === 0) {
        const tUs = core.stamp(rig.wall);
        rig.sample();
        if (tUs !== null) core.input(rig.stick, tUs);
      }
      core.advance(TICK_US / 1000);
      rig.wall += TICK_US / 1000;
      core.anchor(rig.wall);
    }
  };
  rig.run(400);
  return rig;
}

// Put down at attitude q at pos (module metres), moving at vel, then settled.
async function restRig(boxes, pos, q, vel = { x: 0, y: 0, z: 0 }, ms = 2500) {
  const rig = await easyRig(boxes);
  rig.core.teleport(pos, q, vel);
  rig.run(ms);
  return rig;
}
const WALL = [{ min: [0.1, -1, 0], max: [0.4, 1, 3] }];
const bridge = (h) => [{ min: [-0.3, -0.3, 0], max: [-0.025, 0.3, h] }, { min: [0.025, -0.3, 0], max: [0.3, 0.3, h] }];
const SLOT = [{ min: [-0.5, -0.3, 0], max: [0.5, -0.018, 0.2] }, { min: [-0.5, 0.018, 0], max: [0.5, 0.3, 0.2] }];

for (const h of [0.06, 0.1]) {
  test(`bf core, upside down on a ${h * 1000} mm bridge (clearance over 4 cm): stuck in a second; a full roll brings it back and re-arms it`, async () => {
    const rig = await restRig(bridge(h), { x: 0, y: 0, z: h + 0.02 }, { w: 0, x: 1, y: 0, z: 0 });
    const s = rig.core.getState();
    assert.ok(rig.upZ() < -0.9 && s.clearance > 0.04, `upside down, off the floor (up Z ${rig.upZ().toFixed(2)}, clearance ${(s.clearance * 1000).toFixed(0)} mm)`);
    assert.equal(rig.stuck.stuck, true, 'stuck');
    rig.stick = { r: 1, p: 0, y: 0, t: 0 };
    rig.run(2500);
    assert.equal(rig.turtles, 1, 'the stick started a turtle');
    assert.deepEqual(rig.events, ['flip', 'upright', 'rearm']);
    assert.ok(rig.upZ() > 0.9 && rig.core.getState().armed, `upright and armed (up Z ${rig.upZ().toFixed(2)})`);
  });
}

test('bf core, on its side in a 36 mm slot: stuck; the turtle cannot lift it there and ends \'stuck\' 3 s in (the respawn hint)', async () => {
  const rig = await restRig(SLOT, { x: 0, y: 0, z: 0.07 }, qAxis([1, 0, 0], 75 * DEG));
  assert.ok(rig.upZ() < 0.5, `on its side (up Z ${rig.upZ().toFixed(2)})`);
  assert.equal(rig.stuck.stuck, true, 'stuck');
  rig.stick = { r: 1, p: 0, y: 0, t: 0 };
  rig.run(4000);
  assert.equal(rig.turtles, 1);
  assert.deepEqual(rig.events, ['flip', 'stuck']);
  assert.equal(rig.core.turtlePhase, null);
  assert.equal(rig.core.getState().armed, false, 'let go disarmed');
});

// At 0.41 it slides down the wall to its foot, still at 71 degrees, and Easy
// mode's crash rule (tipped, on the floor) disarms it there; it stays leaning
// there, and a full stick turtles it. At 0.55 it stays propped 1.47 m up and
// the stuck rule disarms it there: it drops and lands upright.
test("bf core, nose into a wall mid-air under throttle (#389's shape), armed in angle: propped at about 71 degrees; Easy mode disarms it there, it drops, and it ends upright or a full stick turtles it", async () => {
  for (const [thr, why] of [[0.41, 'crash'], [0.55, 'stuck']]) {
    const rig = await easyRig(WALL);
    rig.core.setArm(true, { holdThrottle: true });
    rig.run(400);
    assert.equal(rig.core.getState().armed, true);
    rig.core.teleport({ x: 0.1 - 0.045, y: 0, z: 1.5 }, qAxis([0, 1, 0], 70 * DEG), { x: 0.3, y: 0, z: 0 });
    rig.stick = { r: 0, p: 0.4, y: 0, t: thr };   // the pitch held into the wall, then let go
    let propped = null;
    for (let ms = 0; ms < 6000 && !rig.disarms.length; ms += 50) {
      if (ms === 1500) rig.stick.p = 0;
      const was = { z: rig.core.getState().position.z, upZ: rig.upZ(), contact: rig.core.getState().contactFlags };
      rig.run(50);
      if (rig.disarms.length) propped = was;
    }
    assert.equal(rig.disarms[0], why, `${thr}: Easy mode's ${why} disarm (${rig.disarms})`);
    assert.ok(propped.upZ < 0.5 && (propped.contact & 2), `${thr}: propped tipped on the wall (up Z ${propped.upZ.toFixed(2)}, z ${propped.z.toFixed(2)} m)`);
    if (why === 'stuck') assert.ok(propped.z > 1, `${thr}: mid-air (z ${propped.z.toFixed(2)} m)`);
    rig.stick = { r: 0, p: 0, y: 0, t: 0 };
    rig.run(3000);
    const s = rig.core.getState();
    console.log(`thr ${thr}: propped at z ${propped.z.toFixed(2)} m, up Z ${propped.upZ.toFixed(2)}; dropped to up Z ${rig.upZ().toFixed(2)}, clearance ${(s.clearance * 1000).toFixed(0)} mm`);
    assert.equal(s.armed, false);
    assert.ok(s.clearance <= 0.04, `${thr}: on the floor`);
    if (rig.upZ() < 0.9) {
      assert.equal(rig.stuck.stuck, true, `${thr}: lying tipped at the wall's foot: stuck`);
      rig.stick = { r: 1, p: 0, y: 0, t: 0 };
      rig.run(2500);
      assert.equal(rig.turtles, 1, `${thr}: the stick started a turtle`);
      assert.deepEqual(rig.events, ['flip', 'upright', 'rearm'], `${thr}: the turtle's steps`);
      assert.equal(rig.core.getState().armed, true, `${thr}: re-armed`);
    }
    assert.ok(rig.upZ() > 0.9, `${thr}: upright (up Z ${rig.upZ().toFixed(2)})`);
  }
});

test('bf core, a pilot holding full pitch into a wall at hover throttle: it props at 71 degrees, stuck, and drops', async () => {
  const rig = await easyRig([{ min: [0.15, -1, 0], max: [0.4, 1, 3] }]);
  rig.core.setArm(true, { holdThrottle: true });
  rig.run(400);
  rig.core.teleport({ x: 0.05, y: 0, z: 1 }, { w: 1, x: 0, y: 0, z: 0 });
  rig.stick = { r: 0, p: 1, y: 0, t: 0.45 };
  rig.run(5000);
  assert.equal(rig.disarms[0], 'stuck', String(rig.disarms));
  assert.equal(rig.turtles, 0, 'disarmed first: no turtle mid-air on the stick held into the wall');
});

// Half on a 4 cm step, half on the floor: it rests leaning 45 degrees on the
// step's edge (box and floor), stuck. An arm starts the stuck test over (the
// page's tryArm), so in angle at idle it levels itself off the step and is
// not disarmed; the throttle flies it.
test('bf core, half on a 4 cm step (leaning 45 degrees on its edge): stuck; an arm levels it off at idle with no stuck disarm, and it flies', async () => {
  const rig = await easyRig([{ min: [-0.3, 0.01, 0], max: [0.3, 0.4, 0.04] }]);
  rig.core.teleport({ x: 0, y: 0, z: 0.08 }, qAxis([1, 0, 0], -30 * DEG));
  rig.run(3000);
  const s = rig.core.getState();
  assert.ok(rig.upZ() > 0.5 && rig.upZ() < Math.cos(30 * DEG), `leaning, 30 to 60 degrees (up Z ${rig.upZ().toFixed(2)})`);
  assert.equal(s.contactFlags, 3, 'on the step and the floor');
  assert.equal(rig.stuck.stuck, true, 'stuck');
  rig.arm();
  rig.run(1500);
  assert.deepEqual(rig.disarms, [], 'no stuck disarm');
  assert.equal(rig.core.getState().armed, true);
  assert.ok(rig.upZ() > 0.95, `levelled off the step (up Z ${rig.upZ().toFixed(2)})`);
  rig.stick = { r: 0, p: 0, y: 0, t: 0.6 };
  rig.run(800);
  assert.ok(rig.core.getState().position.z > 0.5, 'and flies');
});

test('bf core, perched upright on a box top and level across a gap, armed at idle 5 s: never stuck', async () => {
  for (const [name, boxes] of [['a box top', [{ min: [-0.3, -0.3, 0], max: [0.3, 0.3, 0.3] }]], ['across a gap', bridge(0.3)]]) {
    const rig = await easyRig(boxes);
    rig.easyOn = false;   // Space-armed (no raise yet): Easy mode's landed disarm waits for a flight
    rig.core.teleport({ x: 1, y: 1, z: 0.03 }, { w: 1, x: 0, y: 0, z: 0 });   // armed on open floor
    rig.run(300);
    rig.arm();
    rig.run(400);
    rig.core.teleport({ x: 0, y: 0, z: 0.3 + val('hullBelow') + 0.02 }, { w: 1, x: 0, y: 0, z: 0 });
    rig.easyOn = true;
    rig.stick = { r: 0, p: 0, y: 0, t: 0 };
    rig.easy = {};
    rig.run(5000);
    const s = rig.core.getState();
    console.log(`${name}: up Z ${rig.upZ().toFixed(2)}, z ${s.position.z.toFixed(3)}, clearance ${(s.clearance * 1000).toFixed(0)} mm, contact ${s.contactFlags}, disarms ${rig.disarms}`);
    assert.ok(s.contactFlags & 2, `${name}: on the box`);
    assert.equal(rig.stuckSeen, false, `${name}: never stuck`);
    assert.deepEqual(rig.disarms, [], `${name}: no disarm`);
    assert.equal(s.armed, true, `${name}: still armed`);
  }
});

test('bf core, hovering beside a wall and brushing along one at 1 to 3 m/s: never stuck', async () => {
  const rig = await easyRig([{ min: [-3, 0.06, 0], max: [3, 0.4, 3] }]);
  rig.core.setArm(true, { holdThrottle: true });
  rig.run(400);
  rig.core.teleport({ x: -2, y: 0, z: 1 }, { w: 1, x: 0, y: 0, z: 0 }, { x: 1.2, y: 0, z: 0 });
  rig.stick = { r: -0.1, p: 0.16, y: 0, t: 0.45 };   // forward, rolled a little into the wall
  rig.run(3000);
  assert.ok(rig.core.getState().armed);
  assert.equal(rig.boxSeen, true, 'it touched the wall');
  assert.equal(rig.stuckSeen, false, 'brushing: never stuck');
  assert.deepEqual(rig.disarms, []);
});

// The page's side, in the source (the flights: tools/test_sim_easy_mode.mjs).
test('the page: stuck stepped once a poll before the gates; Easy mode only; the arm switch read in Easy mode before a turtle\'s return', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const poll = html.slice(html.indexOf('function pollInput(){'), html.indexOf('function bfFlippedOnFloor(){'));
  assert.ok(poll.indexOf('stepStuckState(dt);') > 0 && poll.indexOf('stepStuckState(dt);') < poll.indexOf('tickArming(pollGp,dt);'), 'stepped before the arm, the disarm and the turtle read it');
  assert.ok(html.includes('function stuckNow(){return easyMode()&&!!stuckState.stuck;}'), 'Easy mode only: the radio on its switches is Betaflight\'s');
  assert.ok(html.includes('r:stick.r,p:stick.p,stuck:stuckNow()});'), 'the stick turtle (bfWantsEasyTurtle, which bfRadioAux reads)');
  assert.ok(html.includes('easyMode()&&!easySwOff,stuckNow());'), 'startEasyTurtle: no re-arm with the arm switch at disarm; stuck');
  const arming = html.slice(html.indexOf('function tickArming(gp,dt){'), html.indexOf('function tickEasyArm(dt){'));
  assert.ok(arming.startsWith('function tickArming(gp,dt){\n  if(calib||switchWiz){easyReady=false;return;}\n  if(easyMode())tickEasyArmSwitch(gp);\n  if(easyTurtleBusy()){easyReady=false;return;}'),
    'the switch before a turtle\'s early return, not during calibration or the wizard');
  const easyArm = html.slice(html.indexOf('function tickEasyArm(dt){'), html.indexOf('// ---------- The first-flight card'));
  assert.ok(easyArm.includes('blocked:flipped||stuckTipped(),\n    stuck,'));
  assert.ok(easyArm.includes("if(out.reason==='stuck'){stuckState={};bfStuckDisarm=core.kind==='bf'&&!!cs.armed;}"), 'dropped: a turtle waits for a fresh second at rest');
  assert.ok(html.includes('if(easySwOff&&easyMode()){swOffToast();return false;}'));
  const tryArm = html.slice(html.indexOf('function tryArm(opts){'), html.indexOf('function coreArmed(){'));
  assert.equal(tryArm.split('stuckState={};').length - 1, 2, 'an arm starts the stuck test over (bf and js): a lean it flies off is not disarmed as stuck');
  // The arm switch: out of its arm position (a 3-position middle too) it disarms; an empty poll changes nothing.
  const sw = html.slice(html.indexOf('function tickEasyArmSwitch(gp){'), html.indexOf('function setRadioSwitches(rec){'));
  assert.ok(sw.includes('if(v==null||!Number.isFinite(v))return;') && sw.includes('const on=v>0.5;') && sw.includes('const left=!on&&easySwPrev!=null&&easySwPrev>0.5;'));
  assert.ok(html.includes('radioSwitches=loadRadioSwitches(id);\n  easySwPrev=null;easySwOff=false;'), 'a device change reads its own switch afresh');
  // Held off: no stick turtle, no F flip; a failed turtle waits for the stick to come back.
  const tick = html.slice(html.indexOf('function bfTurtleTick(){'), html.indexOf('let bfTurtleSampled=false;'));
  assert.ok(tick.includes('if(turtleRetryWait)return;\n        if(easyMode()&&easySwOff){swOffToast();return;}'));
  assert.ok(html.includes('if(easyMode()&&easySwOff&&(bfFlippedOnFloor()||stuckTipped())){swOffToast();return;}'));
  assert.ok(html.includes("else if(ev==='stuck'&&easyTurtle)noteTurtleFailed();"));
  assert.ok(html.includes('if(easyMode()&&!easySwOff&&tryArm({fromAuto:true})){'), 'the js turtle\'s re-arm');
  assert.ok(html.includes("toast(bfStuckDisarm?'STUCK — DISARMED':'DISARMED')"));
  assert.ok(html.includes('stuck:easyMode()&&!threeD?!!stuckState.stuck:null,stuckS:stuckState.heldS||0,turtleFailed,'), 'the hint; 3D keeps its own');
  assert.ok(html.includes("turtling:core.kind==='bf'?(core.turtlePhase!=null||cs.crashFlip):!!jsTurtle});"), 'no hint during a turtle on either core');
});
