// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Playground's perches (Ryan, 2026-12-02): every flat top it lists
// (PLAYGROUND.perches, generated from notes/playground/layout.py) is one a 75
// sets down on, and a quad sat on it is landed, never stuck.
//   - The bf core in Node with the map's own colliders, as the page's
//     bfWorld() sends them (buildMap, boxToModule), and the map's contact
//     plant (crash x4, BOUNCE_MAPS.playground).
//   - The Fractal75 (Ryan's 75) and the Air65, each armed on the open floor,
//     then set down 2 cm over each perch and left at idle 5 s with the page's
//     Easy-mode order every 4 ms sample (stepStuck, stepEasyArm).
//   - It must rest ON the perch (its height is the perch top plus hullBelow, a
//     box under it), not on the floor below: a quad that missed and fell would
//     also read landed and not stuck.
//   node tools/test_sim_playground_perch.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepStuck } from '../sim-feel.js';
import { stepEasyArm, isLanded } from '../sim-3d.js';
import { createBfCore, contactPlant, TICK_US, SAMPLE_US } from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';
import { BOUNCE_MAPS } from '../sim-whoop.js';
import { PLAYGROUND, PLAYGROUND_LAYOUT } from '../sim-playground.js';
import { mapWorld } from './coach_rig_pilot.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (p) => readFileSync(join(root, p), 'utf8');
const DT = SAMPLE_US / 1e6;
// layout.py checks a 0.30 m square flat round each perch point (PERCH_SQ): the Fractal75
// (rims +-42.5 mm, 120 mm across) also goes down at its corners, the quad wholly inside.
const CORNER = 0.15 - 0.06;
const SPOTS = { centre: [[0, 0]], corners: [[0, 0], [CORNER, CORNER], [CORNER, -CORNER], [-CORNER, CORNER], [-CORNER, -CORNER]] };
const QUADS = [
  ['Fractal75', 'vendor/sim-core/airframes/fractal75.json', 'vendor/sim-core/configs/fractal75-ryfly-2026-11-03.txt', SPOTS.corners],
  ['Air65', 'vendor/sim-core/airframes/air65.json', 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt', SPOTS.centre],
];

// The map's colliders as the page's bfWorld() sends them (buildMap, boxToModule).
let world = null;
async function playgroundWorld() {
  if (!world) world = await mapWorld('playground');
  return world;
}

const wasm = readFileSync(join(root, 'vendor/sim-core/sim-core.wasm'));
async function rig(airframeJson, diff) {
  const airframe = contactPlant(airframeJson, BOUNCE_MAPS.playground);
  const core = await createBfCore({ SimCore, wasm, airframe, diff, world: await playgroundWorld() });
  core.setMode('angle');
  const r = { core, wall: 0, stuck: {}, easy: {}, disarms: [], stuckSeen: false, easyOn: false, stick: { r: 0, p: 0, y: 0, t: 0 } };
  r.upZ = () => { const [, x, y] = core.sim.state.quat; return 1 - 2 * (x * x + y * y); };
  r.sample = () => {
    const s = core.getState();
    const upZ = r.upZ(), speed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), omega = Math.hypot(s.omega.x, s.omega.y, s.omega.z);
    r.stuck = stepStuck(r.stuck, { upZ, clearanceM: s.clearance, contactFlags: s.contactFlags, speed, omega, twr: s.twr }, DT);
    if (r.stuck.stuck) r.stuckSeen = true;
    if (r.easyOn) {
      const out = stepEasyArm(r.easy, { t: r.stick.t, dt: DT, armed: s.armed || core.aux.arm, autoArm: false, ready: true,
        landed: isLanded({ clearanceM: s.clearance, speed, omega }), crashed: upZ < 0.5 && s.clearance <= 0.04, blocked: true, stuck: !!r.stuck.stuck });
      r.easy = out.state;
      if (out.disarm) { r.disarms.push(out.reason); core.setArm(false); }
    }
  };
  r.run = (ms) => {
    for (const end = r.wall + ms; r.wall < end;) {
      if (r.wall % (SAMPLE_US / 1000) === 0) {
        const tUs = core.stamp(r.wall);
        r.sample();
        if (tUs !== null) core.input(r.stick, tUs);
      }
      core.advance(TICK_US / 1000);
      r.wall += TICK_US / 1000;
      core.anchor(r.wall);
    }
  };
  r.run(400);
  return r;
}

test('the perch list is the layout\'s, and each perch is a top of the map\'s own colliders', async () => {
  assert.match(PLAYGROUND_LAYOUT, /^[0-9a-f]{12}$/);
  assert.ok(PLAYGROUND.perches.length >= 9, 'the canopy hubs, the tower deck and crown, the flower heads');
  const { boxes } = await playgroundWorld();
  for (const p of PLAYGROUND.perches) {
    // module frame: x = -z, y = -x, z up (sim-core-adapter.js boxToModule)
    const mx = -p.z, my = -p.x;
    const under = boxes.filter((b) => b.min[0] <= mx && mx <= b.max[0] && b.min[1] <= my && my <= b.max[1] && Math.abs(b.max[2] - p.top) < 1e-6);
    assert.ok(under.length >= 1, `${p.name}: a box top at ${p.top} m under its point`);
  }
});

for (const [name, airPath, diffPath, spots] of QUADS) {
  test(`${name}: set down on every perch (${spots.length > 1 ? 'centre and corners' : 'centre'}), armed at idle 5 s in Easy mode: on the perch, landed, never stuck, no disarm`, async () => {
    const air = JSON.parse(read(airPath));
    const diff = read(diffPath);
    const hullBelow = air.values.hullBelow.value;
    for (const p of PLAYGROUND.perches) for (const [dx, dz] of spots) {
      const r = await rig(air, diff);
      r.core.teleport({ x: -12.5, y: 0, z: 0.03 }, { w: 1, x: 0, y: 0, z: 0 });   // the pad, open floor
      r.run(300);
      r.stuck = {};
      r.core.setArm(true, { holdThrottle: true });
      r.run(400);
      r.core.teleport({ x: -(p.z + dz), y: -(p.x + dx), z: p.top + hullBelow + 0.02 }, { w: 1, x: 0, y: 0, z: 0 });
      r.easyOn = true;   // Space-armed (no raise yet): Easy mode's landed disarm waits for a flight
      r.easy = {};
      r.run(5000);
      const s = r.core.getState();
      const speed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), omega = Math.hypot(s.omega.x, s.omega.y, s.omega.z);
      const msg = `${name} on ${p.name} (${dx >= 0 ? '+' : ''}${dx}, ${dz >= 0 ? '+' : ''}${dz}): z ${s.position.z.toFixed(3)} (top ${p.top}), up Z ${r.upZ().toFixed(3)}, clearance ${(s.clearance * 1000).toFixed(0)} mm, contact ${s.contactFlags}, disarms [${r.disarms}]`;
      console.log(msg);
      assert.ok(Math.abs(s.position.z - (p.top + hullBelow)) < 0.02, `${msg}: rests on the perch, not below it`);
      assert.ok(s.contactFlags & 2, `${msg}: a box under it`);
      assert.ok(r.upZ() > 0.95, `${msg}: upright`);
      assert.ok(isLanded({ clearanceM: s.clearance, speed, omega }), `${msg}: landed`);
      assert.equal(r.stuckSeen, false, `${msg}: never stuck`);
      assert.deepEqual(r.disarms, [], `${msg}: no disarm`);
      assert.equal(s.armed, true, `${msg}: still armed`);
    }
  });
}
