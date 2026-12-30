// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// sim-core-adapter.js: the render boundary (module Z-up to scene Y-up), the
// 4 ms poll's sim-time stamps, the bf core's RC channels (a radio's AUX as it
// sends them, or the page's on the diff's own switches), the bf core on the
// vendored quadmath-sim-core (the Air65 on the owner's full diff: its sag
// compensation, thrust linear and dynamic idle) from stick forward to +X, a
// radio's arm and mode switches, its turtle (Betaflight's crash flip), and the
// js core's fixed 1 kHz ticks, sample-and-hold input and render interpolation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../vendor/three.module.min.js';
import {
  WS, toScene, toModule, boxToModule, InputClock, bfChannels, createBfCore, createJsCore, armingFlagNames, contactPlant,
  auxRanges, pageAux, radioAux, rangeActive, auxMode, AUX_CHANNELS, FLIP_STICK,
  SIM_CORE_RELEASES, wasmShape, coreReleaseOf,
} from '../sim-core-adapter.js';
import { SimCore } from '../vendor/sim-core/sim-core.js';
import { BOUNCE_MAPS } from '../sim-whoop.js';
import { QuadPhysics, PRESETS } from '../quadphysics.js';
import { applyAxisMap, AETR_MAP, PAD_MAP, RADIO_PRESETS } from '../sim-touch.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('toScene: module X forward, Y left, Z up become scene -Z, -X, +Y, scaled by WS', () => {
  const v = new THREE.Vector3();
  assert.deepEqual(toScene({ x: 1, y: 0, z: 0 }, v).toArray(), [-0, 0, -WS]);
  assert.deepEqual(toScene({ x: 0, y: 1, z: 0 }, v).toArray(), [-WS, 0, -0]);
  assert.deepEqual(toScene({ x: 0, y: 0, z: 1 }, v).toArray(), [-0, WS, -0]);
  const back = toModule(toScene({ x: 0.3, y: -1.2, z: 2.5 }, v));
  assert.ok(near(back.x, 0.3) && near(back.y, -1.2) && near(back.z, 2.5));
  // A module yaw of +90 degrees (nose to module +Y, scene -X) turns the
  // scene's forward (-Z) to -X: the same rotation in the scene.
  const h = Math.PI / 4;
  const q = toScene({ x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) }, new THREE.Quaternion());
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  assert.ok(near(fwd.x, -1, 1e-12) && near(fwd.z, 0, 1e-12));
  const qb = toModule(q);
  assert.ok(near(qb.z, Math.sin(h)) && near(qb.w, Math.cos(h)));
});

test('boxToModule: the same mapping as quadmath-sim-core scripts/export-map-colliders.mjs', () => {
  const bb = { min: { x: 1, y: 0, z: -7 }, max: { x: 3.5, y: 7, z: 14 } };
  const b = boxToModule(bb);
  assert.deepEqual(b.min, [-14 / WS, -3.5 / WS, 0]);
  assert.deepEqual(b.max, [7 / WS, -1 / WS, 7 / WS]);
});

test('InputClock: wall time to sim time from the frame anchor, monotonic, capped', () => {
  const sim = { simTimeUs: 5_100_000, alpha: 0.25, tickUs: 1000 };
  const clock = new InputClock({ horizonUs: 100_000 });
  assert.equal(clock.stamp(sim, 0), 5_100_000);
  clock.anchor(sim, 1000);
  assert.equal(clock.stamp(sim, 1004), 5_104_250);
  assert.equal(clock.stamp(sim, 1003), 5_104_250, 'never backwards');
  // Past the horizon the sim is behind the wall by more than a frame can
  // step. The first such poll is kept, at the horizon; the ones after it are
  // dropped until the sim has moved (the ring never fills while it waits).
  assert.equal(clock.stamp(sim, 1150), 5_200_000, 'past the horizon: kept, at the horizon');
  assert.equal(clock.stamp(sim, 1154), null, 'the next one there: dropped');
  assert.equal(clock.stamp(sim, 5000), null, 'and every one after it, while the sim waits');
  // The sim steps (a frame that took 400 ms of wall time flies 250 ticks, and
  // anchors where it began): one poll again, at the new horizon.
  const later = { simTimeUs: 5_350_000, alpha: 0, tickUs: 1000 };
  clock.anchor(later, 1400);
  assert.equal(clock.stamp(later, 1900), 5_450_000, 'the sim has moved: one more, at its horizon');
  assert.equal(clock.stamp(later, 1904), null);
  // And a poll inside the horizon again is stamped as ever, never backwards.
  const caught = { simTimeUs: 5_600_000, alpha: 0, tickUs: 1000 };
  clock.anchor(caught, 2000);
  assert.equal(clock.stamp(caught, 2010), 5_610_000);
  // The default horizon: the longest step a frame takes (250 ticks), so a poll
  // after a frame whose own work took 200 ms is kept for the next frame.
  const wide = new InputClock();
  wide.anchor(sim, 1000);
  assert.equal(wide.stamp(sim, 1200), 5_300_250, 'a poll 200 ms after a frame began: kept');
  assert.equal(wide.stamp(sim, 1260), 5_350_000, 'past 250 ms: kept once, at 250 ms');
  assert.equal(wide.stamp(sim, 1264), null, 'then dropped');
});

// The owner's Air65 diff, as the page loads it (vendored from
// quadmath-sim-core configs/), and its aux lines as Betaflight prints them.
const OWNER_DIFF = readFileSync('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt', 'utf8');
const OWNER_AUX = auxRanges(OWNER_DIFF);

test('auxMode: the mode a radio\'s channels ask for, on the config\'s own ranges', () => {
  // ANGLE on AUX2 high, HORIZON on AUX2 middle.
  const three = auxRanges('aux 0 0 0 1700 2100 0 0\naux 1 1 1 1700 2100 0 0\naux 2 2 1 1300 1700 0 0');
  assert.equal(auxMode([1000, 2000], three), 'angle');
  assert.equal(auxMode([1000, 1500], three), 'horizon');
  assert.equal(auxMode([2000, 1000], three), 'acro');
  assert.equal(auxMode([], three), 'acro', 'no channel: at 1000');
  assert.equal(auxMode([2000, 2000], []), 'acro', 'no switch in the config');
  const both = auxRanges('aux 0 1 0 1700 2100 0 0\naux 1 2 0 900 2100 0 0');
  assert.equal(auxMode([2000], both), 'angle', 'ANGLE beats HORIZON');
  assert.equal(auxMode([1000], both), 'horizon');
  const either = auxRanges('aux 0 1 0 1700 2100 0 0\naux 1 1 1 1700 2100 0 0');
  assert.equal(auxMode([1000, 2000], either), 'angle', 'either range of an OR box');
  const and = auxRanges('aux 0 1 0 1700 2100 1 0\naux 1 1 1 1700 2100 1 0');
  assert.equal(auxMode([1000, 2000], and), 'acro', 'every range of an AND box');
  assert.equal(auxMode([2000, 2000], and), 'angle');
});

test('auxRanges and pageAux: the page\'s switches on the diff\'s own aux lines', () => {
  // ARM AUX1, ANGLE AUX2, BEEPER and FLIP OVER AFTER CRASH AUX3; no HORIZON.
  assert.deepEqual(OWNER_AUX, [
    { box: 0, ch: 0, lo: 1700, hi: 2100, and: false }, { box: 1, ch: 1, lo: 1700, hi: 2100, and: false },
    { box: 13, ch: 2, lo: 1700, hi: 2100, and: false }, { box: 35, ch: 2, lo: 1700, hi: 2100, and: false },
  ]);
  assert.deepEqual(pageAux(OWNER_AUX, { arm: true, angle: true }).slice(0, 4), [2000, 2000, 1000, 1000]);
  assert.deepEqual(pageAux(OWNER_AUX, { flip: true }).slice(0, 4), [1000, 1000, 2000, 1000]);
  assert.deepEqual(pageAux(OWNER_AUX, { horizon: true }).slice(0, 4), [1000, 1000, 1000, 1000], 'no HORIZON switch: acro');
  // Betaflight's 25 us steps and the empty range.
  assert.deepEqual(auxRanges('aux 0 0 0 1710 2110 0 0\naux 1 1 1 1500 1500 0 0\naux 2 2 12 900 2100 0 0'), [{ box: 0, ch: 0, lo: 1700, hi: 2100, and: false }]);
  assert.equal(rangeActive({ lo: 1700, hi: 2100 }, 2100), true, 'clamped to 2099');
  assert.equal(rangeActive({ lo: 1700, hi: 2100 }, 1699), false);
  // A three-position mode switch, a PREARM with ARM, and a BEEPER left down.
  const three = auxRanges([
    'aux 0 0 0 1700 2100 0 0', 'aux 1 36 4 1700 2100 0 0', 'aux 2 1 1 900 1300 0 0',
    'aux 3 2 1 1300 1700 0 0', 'aux 4 13 5 1700 2100 0 0',
  ].join('\n'));
  assert.deepEqual(pageAux(three, { arm: true, angle: true }).slice(0, 6), [2000, 1000, 1000, 1000, 2000, 1000]);
  assert.equal(pageAux(three, { horizon: true })[1], 1500);
  assert.equal(pageAux(three, {})[1], 2000, 'acro: neither range');
  assert.equal(pageAux(three, {})[4], 1000, 'PREARM off with ARM');
  // ARM on AUX1 AND AUX5 (logic 1): both switches go on.
  const both = auxRanges('aux 0 0 0 1700 2100 1 0\naux 1 0 4 1700 2100 1 0');
  assert.deepEqual(pageAux(both, { arm: true }).slice(0, 5), [2000, 1000, 1000, 1000, 2000]);
  // A range the page cannot reach within sim-core's 1000..2000 stays off,
  // and every value stays in range (sim-core refuses anything else).
  const high = auxRanges('aux 0 0 0 2025 2100 0 0');
  assert.ok(pageAux(high, { arm: true }).every((v) => v >= 1000 && v <= 2000));
});

test('bfChannels: sticks 1:1; AUX the radio\'s as sent, or the page\'s on the diff', () => {
  const ch = bfChannels({ r: 0.5, p: 0.3, y: -1, t: 0.25 }, { arm: true, mode: 'angle', turtle: false }, OWNER_AUX);
  assert.equal(ch.length, 4 + AUX_CHANNELS);
  assert.deepEqual(ch.slice(0, 8), [1750, 1650, 1000, 1250, 2000, 2000, 1000, 1000]);
  assert.deepEqual(bfChannels({ r: 0, p: 0, y: 0, t: 0 }, { arm: false, mode: 'acro', turtle: true }, OWNER_AUX).slice(4, 8), [1000, 1000, 2000, 1000]);
  assert.equal(bfChannels({ r: 0, p: 0, y: 0, t: 0.9 }, { holdThrottle: true, mode: 'acro' }, OWNER_AUX)[3], 1000);
  // A radio's AUX pass through as they are; the page's arm and hold stand aside.
  const radio = bfChannels({ r: 0, p: 0, y: 0, t: 0.9, aux: [1000, 2000, 1500, 1234] }, { arm: true, holdThrottle: true, mode: 'angle' }, OWNER_AUX);
  assert.deepEqual(radio.slice(3, 9), [1900, 1000, 2000, 1500, 1234, 1000]);
  assert.deepEqual(armingFlagNames((1 << 7) | (1 << 25)), ['THROTTLE', 'ARM_SWITCH']);
});

test('radioAux: the axes the stick map leaves free, in order, unchanged; none from a gamepad', () => {
  const tx = { id: 'RM TX16S Joystick', axes: [0, 0, -1, 0, 1, -1, 0.5, -0.2] };
  assert.deepEqual(radioAux(tx, AETR_MAP), [2000, 1000, 1750, 1400], 'TX16S: CH5..CH8 on AUX1..AUX4');
  // TAER: throttle on axis 0, the sticks on 1..3.
  assert.deepEqual(radioAux({ axes: [-1, 0, 0, 0, 1, 1, -1, -1] }, RADIO_PRESETS.literadioTaer.map), [2000, 2000, 1000, 1000]);
  assert.equal(radioAux({ axes: [0, 0, 0, 0, 1, 1] }, PAD_MAP), null, 'a gamepad (spring throttle)');
  assert.equal(radioAux({ axes: [0, 0, -1, 0] }, AETR_MAP), null, 'no axis left for a switch');
});
// The tune database is a classic script; read its cards the way sim.html does.
function tunes() {
  const w = {};
  vm.runInNewContext(readFileSync('tune-database.js', 'utf8'), { window: w, document: { readyState: 'complete', getElementById: () => null } });
  return w.QuadMathTunes;
}

// A TX16S in USB joystick mode: AETR on axes 0-3, each the radio's channel
// output (stick forward +1 on axis 1), throttle -1..1 on axis 2.
const tx16s = ({ r = 0, p = 0, y = 0, t = 0 }) => [r, p, -1 + 2 * t, y, -1, -1, -1, -1];

// The bf core as the page builds it: the vendored module, the Air65 and the
// owner's diff.
const ownerCore = () => createBfCore({
  SimCore,
  wasm: readFileSync('vendor/sim-core/sim-core.wasm'),
  airframe: JSON.parse(readFileSync('vendor/sim-core/airframes/air65.json', 'utf8')),
  diff: OWNER_DIFF,
  world: { floorZ: 0 },
});

// The 75 as the page builds it: the Fractal75 on its own diff, as it is (no
// class card on top).
const FRACTAL_DIFF = readFileSync('vendor/sim-core/configs/fractal75-ryfly-2026-11-03.txt', 'utf8');
const FRACTAL = JSON.parse(readFileSync('vendor/sim-core/airframes/fractal75.json', 'utf8'));
test('bf core loads the Fractal75 on its own diff: props out, its P, I and D, 1S, its thrust; arms on AUX1 and climbs', async () => {
  const core = await createBfCore({ SimCore, wasm: readFileSync('vendor/sim-core/sim-core.wasm'), airframe: FRACTAL, diff: FRACTAL_DIFF, world: { floorZ: 0 } });
  assert.ok(core.report.applied >= 60, `${core.report.applied} lines applied`);
  assert.deepEqual(core.report.added, [], 'its own aux lines: sim-core adds none');
  const got = core.sim.get(['yaw_motors_reversed', 'motor_poles', 'thr_mid', 'thr_expo', 'p_roll', 'i_roll', 'p_pitch', 'p_yaw', 'roll_srate'], { profile: 0, rateprofile: 0 });
  assert.equal(got.yaw_motors_reversed, 'ON', 'props out');
  assert.equal(got.motor_poles, '12');
  assert.deepEqual([got.thr_mid, got.thr_expo], ['65', '35']);
  assert.deepEqual([got.p_roll, got.i_roll, got.p_pitch, got.p_yaw], ['61', '110', '64', '61'], 'the diff\'s own profile (GF 40mm)');
  assert.equal(got.roll_srate, '74', 'the same rates as the Air65 diff');
  assert.equal(core.cells, 1);
  assert.ok(Math.abs(core.maxThrustN - 4 * FRACTAL.values.tmax.value) < 1e-12, 'its full thrust');
  assert.equal(FRACTAL.values.thrustExponent.value, 1.805, 'the plant flies its fitted thrust exponent');
  let wall = 0;
  const run = (ms, t) => {
    for (const end = wall + ms; wall < end; wall += 4) {
      const u = core.stamp(wall);
      if (u !== null) core.input({ r: 0, p: 0, y: 0, t }, u);
      if (wall % 16 === 0) { core.advance(16); core.anchor(wall); }
    }
  };
  run(400, 0);
  core.setArm(true);
  run(300, 0);
  assert.equal(core.sim.fc.armed, true, `armed (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  run(1500, 0.6);
  assert.ok(core.sim.state.pos[2] > 1, `climbs at 0.6 throttle: ${core.sim.state.pos[2].toFixed(2)} m`);
});

test('bf core loads the owner\'s full Air65 diff: vbat_sag_compensation 70, thrust_linear 20, dynamic idle on', async () => {
  const core = await ownerCore();
  assert.ok(tunes().tunes.find((t) => t.id === '65-betafpv-ryfly-1219s'), 'the tune-database card the page names stays');
  // The diff's hardware lines (board, OSD, VTX, blackbox) have no sim target.
  assert.ok(core.report.applied >= 99, `${core.report.applied} lines applied`);
  assert.deepEqual(core.report.added, [], 'its own aux lines: sim-core adds none');
  const got = core.sim.get(['vbat_sag_compensation', 'thrust_linear', 'dyn_idle_min_rpm', 'dshot_bidir', 'small_angle'], { profile: 0 });
  assert.equal(got.vbat_sag_compensation, '70');
  assert.equal(got.thrust_linear, '20');
  assert.equal(got.dyn_idle_min_rpm, '55');
  assert.equal(got.dshot_bidir, 'ON', 'RPM telemetry, which dynamic idle runs on');
  // sim-core's policy (since v0.7.0) turns the RPM filter off, whatever the diff says
  // (rpm_filter_harmonics 0): in the sim's 1 kHz loop the notches sit next to
  // Nyquist and ring on a floor contact. Bidirectional DShot stays on, and
  // dynamic idle (below) still runs on its rpm telemetry.
  assert.equal(core.sim.fc.rpmFilter, false, 'the RPM filter is off in the sim');
  assert.equal(core.sim.get(['rpm_filter_harmonics'], { profile: 0 }).rpm_filter_harmonics, '0');
  assert.deepEqual(core.report.policy.map((p) => `${p.key} = ${p.value}`), ['rpm_filter_harmonics = 0'], 'the policy the report lists');
  assert.equal(core.report.overridden, 0, 'the owner\'s diff sets nothing the sim overrides');
  assert.deepEqual(core.report.notes, []);
  // Dynamic idle at work: armed at zero throttle, the motors hold its
  // minimum (55 x 100 rpm), above the idle the same diff gives without it.
  const idleRpm = async (c) => {
    let wall = 0;
    const run = (ms) => { for (const end = wall + ms; wall < end; wall += 4) { const t = c.stamp(wall); if (t !== null) c.input({ r: 0, p: 0, y: 0, t: 0 }, t); if (wall % 16 === 0) { c.advance(16); c.anchor(wall); } } };
    run(400);
    c.setArm(true);
    run(2000);
    assert.equal(c.sim.fc.armed, true, `armed (flags ${armingFlagNames(c.sim.fc.armingDisableFlags)})`);
    return c.sim.state.rpm.reduce((a, b) => a + b, 0) / 4;
  };
  const on = await idleRpm(core);
  core.loadDiff(OWNER_DIFF + '\nprofile 0\nset dyn_idle_min_rpm = 0\n');
  const off = await idleRpm(core);
  assert.ok(Math.abs(on - 5500) / 5500 < 0.05, `armed idle ${on.toFixed(0)} rpm, dynamic idle's floor 5500`);
  assert.ok(on > off + 300, `idle ${on.toFixed(0)} rpm with dynamic idle, ${off.toFixed(0)} without`);
});

test('bf core: a diff line that sets rpm_filter_harmonics loads, set by the sim with a note (sim-core v0.8.0)', async () => {
  const NOTE = "rpm_filter_harmonics set to 0 in the sim (1 kHz loop can't track whoop motor rpm)";
  const plain = await ownerCore();
  const withLine = await createBfCore({
    SimCore,
    wasm: readFileSync('vendor/sim-core/sim-core.wasm'),
    airframe: JSON.parse(readFileSync('vendor/sim-core/airframes/air65.json', 'utf8')),
    diff: OWNER_DIFF + '\nset rpm_filter_harmonics = 3',
    world: { floorZ: 0 },
  });
  const r = withLine.report;
  const line = r.lines.find((l) => l.text === 'set rpm_filter_harmonics = 3');
  assert.equal(line.status, 'overridden', 'not refused');
  assert.equal(line.msg, NOTE);
  assert.equal(r.overridden, 1);
  assert.deepEqual(r.notes, [NOTE]);
  assert.deepEqual([r.applied, r.rejected, r.errors], [plain.report.applied, plain.report.rejected, plain.report.errors], 'every other line as without it');
  assert.equal(withLine.sim.get(['rpm_filter_harmonics'], { profile: 0 }).rpm_filter_harmonics, '0');
  assert.equal(withLine.sim.fc.rpmFilter, false);
  assert.deepEqual(withLine.sim.eeprom, plain.sim.eeprom, 'the saved config image is the one without the line');
});

test('the 65-betafpv-ryfly-1219s card is the diff the bf core flies, on every field the card carries', async () => {
  const card = tunes().tunes.find((t) => t.id === '65-betafpv-ryfly-1219s');
  const core = await ownerCore();
  const axes = ['roll', 'pitch', 'yaw'];
  // Read back from Betaflight with the diff applied: profile 0 ('1219S') and
  // rateprofile 0, so unset values are Betaflight's own defaults (d_yaw).
  const keys = ['rates_type', 'tpa_rate', 'thrust_linear', 'vbat_sag_compensation', 'dyn_idle_min_rpm', 'd_min_roll', 'd_min_pitch',
    'dshot_bidir', 'motor_pwm_protocol', 'gyro_lpf1_static_hz', 'gyro_lpf1_dyn_min_hz',
    'dyn_notch_count', 'dyn_notch_q', 'dyn_notch_min_hz', 'dyn_notch_max_hz', 'craft_name'];
  for (const a of axes) keys.push(`p_${a}`, `i_${a}`, `d_${a}`, `f_${a}`, `${a}_rc_rate`, `${a}_srate`, `${a}_expo`);
  const bf = core.sim.get(keys, { profile: 0, rateprofile: 0 });
  assert.equal(card.rateType, bf.rates_type);
  for (const a of axes) {
    assert.deepEqual([...card.pids[a]], [+bf[`p_${a}`], +bf[`i_${a}`], +bf[`d_${a}`]], `${a} P/I/D`);
    assert.deepEqual([...card.rates[a]], [+bf[`${a}_rc_rate`], +bf[`${a}_srate`], +bf[`${a}_expo`]], `${a} rc_rate/srate/expo`);
  }
  // The page's ?rates=card.<id> alias is a copy of the card's rates.
  const { RATE_CARDS } = await import('../sim-rates.js');
  const alias = RATE_CARDS['65-betafpv-ryfly-1219s'];
  assert.equal(alias.type, card.rateType);
  for (const a of axes) assert.deepEqual([...alias[a]], [...card.rates[a]], `alias ${a}`);
  // The notes' numbers are the diff's too.
  const notes = card.notes.join(' | ');
  assert.ok(notes.includes(`D-min R${bf.d_min_roll}/P${bf.d_min_pitch}`), notes);
  assert.ok(notes.includes(`TPA ${bf.tpa_rate}`), notes);
  assert.ok(notes.includes(`FF R${bf.f_roll}/P${bf.f_pitch}/Y${bf.f_yaw}`), notes);
  assert.ok(notes.includes(`Thrust linear ${bf.thrust_linear}`), notes);
  assert.ok(notes.includes(`Vbat sag comp ${bf.vbat_sag_compensation}`), notes);
  assert.ok(notes.includes(`Dyn idle ${bf.dyn_idle_min_rpm}`), notes);
  assert.equal(bf.dshot_bidir, 'ON');
  assert.ok(notes.includes(`RPM filter ON, bidir ${bf.motor_pwm_protocol}`), notes);
  assert.ok(bf.gyro_lpf1_static_hz === '0' && bf.gyro_lpf1_dyn_min_hz === '0' && notes.includes('Gyro LPF1 off'), notes);
  assert.ok(notes.includes(`Dyn notch ${bf.dyn_notch_count}×Q${bf.dyn_notch_q} ${bf.dyn_notch_min_hz}–${bf.dyn_notch_max_hz}hz`), notes);
  assert.ok(notes.includes(`Board: ${bf.craft_name}`), notes);
  assert.ok(!/crash recovery on|ff off/i.test(notes), notes);
});

test('the 65-betafpv-ryfly-hq31 card is profile 1 of the same diff, with its one rate profile', async () => {
  const card = tunes().tunes.find((t) => t.id === '65-betafpv-ryfly-hq31');
  const core = await ownerCore();
  const axes = ['roll', 'pitch', 'yaw'];
  const keys = ['rates_type', 'tpa_rate', 'd_min_roll', 'd_min_pitch'];
  for (const a of axes) keys.push(`p_${a}`, `i_${a}`, `d_${a}`, `f_${a}`, `${a}_rc_rate`, `${a}_srate`, `${a}_expo`);
  const bf = core.sim.get(keys, { profile: 1, rateprofile: 0 });
  assert.equal(card.rateType, bf.rates_type);
  for (const a of axes) {
    assert.deepEqual([...card.pids[a]], [+bf[`p_${a}`], +bf[`i_${a}`], +bf[`d_${a}`]], `${a} P/I/D`);
    assert.deepEqual([...card.rates[a]], [+bf[`${a}_rc_rate`], +bf[`${a}_srate`], +bf[`${a}_expo`]], `${a} rc_rate/srate/expo`);
  }
  const notes = card.notes.join(' | ');
  assert.ok(notes.includes(`D-min R${bf.d_min_roll}/P${bf.d_min_pitch}`), notes);
  assert.ok(notes.includes(`TPA ${bf.tpa_rate}`), notes);
  assert.ok(axes.every((a) => bf[`f_${a}`] === '0') && notes.includes('FF off'), notes);
});

test('bf core: TX16S stick forward is pitch above 1500, a nose-down rate, and +X (scene forward)', async () => {
  const core = await ownerCore();
  // The page: a 4 ms poll stamped in sim time, 60 Hz frames.
  let wall = 0;
  let nextFrame = 0;
  let stick = { r: 0, p: 0, y: 0, t: 0 };
  const run = (ms) => {
    const end = wall + ms;
    for (; wall < end; wall += 4) {
      const t = core.stamp(wall);
      if (t !== null) core.input(stick, t);
      if (wall >= nextFrame) {
        core.advance(1000 / 60);
        core.anchor(wall);
        nextFrame += 1000 / 60;
      }
    }
  };
  run(1000);
  core.setArm(true);
  run(300);
  assert.equal(core.getState().armed, true, `armed (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  stick = { r: 0, p: 0, y: 0, t: 0.45 };
  run(1500);
  stick = { r: 0, p: 0, y: 0, t: 0.41 };
  run(400);
  const x0 = core.getState().position.x;
  // Through quadmath's own radio map, as the page reads the pad on the bf core.
  stick = applyAxisMap(tx16s({ p: 0.6, t: 0.43 }), AETR_MAP, { deadzone: 0 });
  assert.ok(stick.p > 0.59, `the preset map reads stick forward as +p (${stick.p})`);
  run(80);
  const fc = core.sim.fc;
  const s = core.getState();
  assert.ok(fc.rcData[1] > 1500, `rcData[1] ${fc.rcData[1]}`);
  assert.ok(fc.setpoint[1] > 0, `setpoint[1] ${fc.setpoint[1]}`);
  assert.ok(s.omega.y > 0, `pitch rate ${s.omega.y} (+ is nose down)`);
  run(600);
  const s2 = core.getState();
  assert.ok(s2.position.x > x0 + 0.1, `x ${x0.toFixed(2)} -> ${s2.position.x.toFixed(2)} m`);
  const v = toScene(s2.velocity, new THREE.Vector3());
  assert.ok(v.z < 0, 'moving toward scene -Z, the camera forward');
  assert.ok(s2.flightMs > 3000, 'the flight clock runs');
});

test('js core: holdRollPitch zeroes roll and pitch in the held sample and every queued one (the turtle re-arm)', () => {
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setPhysicsHz(1000);
  const seen = [];
  const core = createJsCore({ qp, tick: (sample) => { seen.push({ ...sample }); } });
  const t0 = core.simTimeUs;
  // The stick over (full roll, half pitch) now and in a sample stamped 3 ms
  // ahead, queued in front of anything the page sends after it.
  core.input({ r: -1, p: 0.5, y: 0.2, t: 0.3 }, t0);
  core.input({ r: -1, p: 0.5, y: 0.25, t: 0.35 }, t0 + 3000);
  core.advance(1);
  assert.deepEqual(seen.pop(), { r: -1, p: 0.5, y: 0.2, t: 0.3 }, 'the stick over, before the hold');
  core.holdRollPitch();
  seen.length = 0;
  core.advance(5);
  assert.ok(seen.every((s) => s.r === 0 && s.p === 0), 'no tick after the hold flies roll or pitch ' + JSON.stringify(seen));
  assert.deepEqual(seen.map((s) => s.y), [0.2, 0.2, 0.25, 0.25, 0.25], 'yaw kept, the queued sample still lands at its stamp');
  assert.deepEqual(seen.map((s) => s.t), [0.3, 0.3, 0.35, 0.35, 0.35], 'throttle kept');
});

test('js core: fixed 1 kHz ticks, sample-and-hold input, interpolated pose', () => {
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setPhysicsHz(1000);
  const seen = [];
  const core = createJsCore({
    qp,
    tick: (sample, tUs) => {
      seen.push([tUs, sample.t]);
      qp.step(0.001, { roll: 0, pitch: 0, yaw: 0 }, 0, sample);
    },
  });
  assert.equal(core.advance(16.7), 16);
  assert.ok(near(core.alpha, 0.7, 1e-6));
  assert.equal(core.advance(16.7), 17, 'the remainder carries');
  // A sample stamped ahead waits for its tick, then holds.
  const t0 = core.simTimeUs;
  core.input({ r: 0, p: 0, y: 0, t: 0.5 }, t0 + 3000);
  seen.length = 0;
  core.advance(6);
  assert.deepEqual(seen.map(([, t]) => t), [0, 0, 0, 0.5, 0.5, 0.5]);
  // A frame longer than 250 ms is a pause: 250 ticks, the rest dropped.
  assert.equal(core.advance(400), 250);
  // Interpolation sits between the last two ticks.
  qp.reset({ x: 0, y: 0, z: 1 });
  core.resetPose();
  const s = core.getState();
  assert.ok(near(s.position.z, 1));
  assert.equal(s.kind, 'js');
});

test('bf core: a respawn reports its pose at once, keeps the link up, and arms without a wait', async () => {
  const core = await ownerCore();
  let wall = 0;
  const run = (ms, stick = { r: 0, p: 0, y: 0, t: 0 }) => {
    for (const end = wall + ms; wall < end; wall += 4) {
      const t = core.stamp(wall);
      if (t !== null) core.input(stick, t);
      if (wall % 16 === 0) { core.advance(16); core.anchor(wall); }
    }
  };
  run(400);
  const before = core.simTimeUs;
  const h = Math.PI / 6;
  core.respawn({ x: -2, y: 1, z: 0.5 }, { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) });
  assert.ok(core.simTimeUs < before, 'a respawn is a new instance: its clock starts over (the page must not read a negative dt)');
  const s = core.getState();
  assert.deepEqual([s.position.x, s.position.y, s.position.z], [-2, 1, 0.5], 'the spawn pose before any tick');
  assert.ok(near(s.quaternion.z, Math.sin(h)));
  assert.equal(core.link.up, true);
  run(100);
  core.setArm(true);
  run(100);
  assert.equal(core.getState().armed, true, `armed 100 ms after a respawn (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  // The page's modes reach Betaflight on the diff's switches: ANGLE on AUX2,
  // acro with it off. The owner's diff has no HORIZON switch.
  assert.deepEqual(['angle', 'horizon', 'acro'].map((m) => core.hasMode(m)), [true, false, true]);
  assert.deepEqual([core.auxOf('arm'), core.auxOf('angle'), core.auxOf('flip')], [1, 2, 3]);
  for (const mode of ['acro', 'angle']) {
    core.setMode(mode);
    run(40);
    assert.equal(core.getState().flightMode, mode);
  }
  // A teleport with no attitude keeps the latest tick's.
  const q = core.sim.state.quat;
  core.teleport({ x: 3, y: 0, z: 1 });
  const s2 = core.getState();
  assert.ok(near(s2.quaternion.w, q[0], 1e-9) && near(s2.quaternion.z, q[3], 1e-9));
});

test('bf core with a radio: its arm and mode switches reach Betaflight as sent; a switch left on through a respawn does not arm', async () => {
  const core = await ownerCore();
  let wall = 0;
  const run = (ms, sample) => {
    for (const end = wall + ms; wall < end; wall += 4) {
      const t = core.stamp(wall);
      if (t !== null) core.input(sample, t);
      if (wall % 16 === 0) { core.advance(16); core.anchor(wall); }
    }
  };
  // A TX16S on its preset map: CH5 (AUX1) arm, CH6 (AUX2) angle.
  const radio = (ch5, ch6) => {
    const axes = [0, 0, -1, 0, ch5, ch6, -1, -1];
    return { ...applyAxisMap(axes, AETR_MAP, { deadzone: 0 }), aux: radioAux({ axes }, AETR_MAP) };
  };
  run(400, radio(-1, 1));
  core.setArm(true);
  run(300, radio(-1, 1));
  assert.equal(core.sim.fc.armed, false, 'the page\'s arm intent does not reach Betaflight');
  assert.equal(core.auxSource, 'radio');
  run(300, radio(1, 1));
  assert.equal(core.sim.fc.armed, true, `armed on the radio's switch (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  assert.equal(core.sim.fc.mode.angle, true);
  run(100, radio(1, -1));
  assert.equal(core.sim.fc.mode.angle, false, 'angle switch off: acro');
  core.respawn({ x: 0, y: 0, z: 0.05 }, { x: 0, y: 0, z: 0, w: 1 });
  run(1500, radio(1, 1));
  assert.equal(core.sim.fc.armed, false, 'the switch was on through the boot');
  assert.ok(armingFlagNames(core.sim.fc.armingDisableFlags).includes('ARM_SWITCH'), armingFlagNames(core.sim.fc.armingDisableFlags).join(' '));
  run(300, radio(-1, 1));
  run(300, radio(1, 1));
  assert.equal(core.sim.fc.armed, true, 'armed once the switch is cycled');
  // Back to the keyboard: the page drives AUX again, its arm intent fresh.
  run(100, { r: 0, p: 0, y: 0, t: 0 });
  assert.equal(core.auxSource, 'page');
  assert.equal(core.sim.fc.armed, false);
  // The radio taking over again with its ARM switch already on (a pad that
  // shows up mid-session, or plugged back in): Betaflight's guard holds.
  run(300, radio(1, 1));
  assert.equal(core.auxSource, 'radio');
  assert.equal(core.sim.fc.armed, false, 'an ARM switch already on does not arm');
  assert.ok(armingFlagNames(core.sim.fc.armingDisableFlags).includes('NOT_DISARMED'), armingFlagNames(core.sim.fc.armingDisableFlags).join(' '));
  run(300, radio(-1, 1));
  run(300, radio(1, 1));
  assert.equal(core.sim.fc.armed, true, 'armed once the switch is cycled');
});

// The page's own pack swap (sim.html fsPackTick) with a radio flying: a reboot
// onto a full pack with the link kept up (respawn keepLink), so the arm switch
// flipped straight back on arms. The link dropped there kept RX_FAILSAFE up
// about 600 ms, and an arm inside it was refused until the switch was cycled.
test('bf core with a radio: the pack swap keeps the link, so the arm switch back on 0 to 600 ms after it arms on a full pack; on through the swap, or any other reboot, the guard holds', async () => {
  const fractal = () => createBfCore({ SimCore, wasm: readFileSync('vendor/sim-core/sim-core.wasm'), airframe: FRACTAL, diff: FRACTAL_DIFF, world: { floorZ: 0 } });
  for (const [name, make] of [['Air65', ownerCore], ['Fractal75', fractal]]) {
    const core = await make();
    const full = core.getState().soc;   // a fresh boot's pack (its boot draws a little)
    let wall = 0, lost = false;
    const flags = () => armingFlagNames(core.sim.fc.armingDisableFlags);
    const run = (ms, arm, t = 0) => {
      const axes = [0, 0, -1 + 2 * t, 0, arm ? 1 : -1, -1, -1, -1];
      const sample = { ...applyAxisMap(axes, AETR_MAP, { deadzone: 0 }), aux: radioAux({ axes }, AETR_MAP) };
      for (const end = wall + ms; wall < end; wall += 4) {
        const at = core.stamp(wall);
        if (at !== null) core.input(sample, at);
        if (wall % 16 === 0) { core.advance(16); core.anchor(wall); }
        if (flags().includes('RX_FAILSAFE')) lost = true;
      }
    };
    const swap = (o) => { lost = false; core.respawn({ x: 0, y: 0, z: 0.05 }, { x: 0, y: 0, z: 0, w: 1 }, o); };
    const PACK = { freshPack: true, keepLink: true };
    assert.equal(core.radioArmOn, false, `${name}: no radio yet`);
    run(1500, false);
    for (const ms of [0, 100, 300, 600]) {
      run(300, true);
      assert.equal(core.sim.fc.armed, true, `${name}: armed (${flags()})`);
      assert.equal(core.radioArmOn, true);
      run(400, true, 0.4);
      const soc = core.getState().soc;
      assert.ok(soc < full - 1e-4, `${name}: some of the pack flown (${soc} of ${full})`);
      run(100, false);
      assert.equal(core.sim.fc.armed, false);
      assert.equal(core.radioArmOn, false);
      swap(PACK);
      assert.equal(core.link.up, true, `${name}: the link kept`);
      assert.ok(near(core.getState().soc, full, 1e-5), `${name}: a full pack (${core.getState().soc} of ${full})`);
      run(ms, false);
      run(100, true);
      assert.equal(core.sim.fc.armed, true, `${name}: back on ${ms} ms after the swap, armed (${flags()})`);
      assert.equal(lost, false, `${name}: no RX_FAILSAFE`);
      run(100, false);
    }
    // On through the swap: the link drops, the guard holds till it is cycled.
    run(200, true);
    swap(PACK);
    assert.equal(core.link.up, false, `${name}: the switch on, the link drops`);
    run(1500, true);
    assert.equal(core.sim.fc.armed, false, `${name}: a switch on through the swap arms nothing`);
    run(300, false);
    run(100, true);
    assert.equal(core.sim.fc.armed, true, `${name}: cycled, armed`);
    run(100, false);
    // Any other reboot drops it, switch off or on, as before.
    swap({ freshPack: true });
    assert.equal(core.link.up, false, `${name}: a plain respawn drops the link`);
    run(300, false);
    run(1000, true);
    assert.equal(core.sim.fc.armed, false, `${name}: on 300 ms after that one, refused (the report's gap)`);
    assert.ok(flags().includes('ARM_SWITCH'), flags().join(' '));
  }
});

// Turtle on the bf core: Betaflight's crash flip, on the owner's FLIP OVER
// AFTER CRASH switch (AUX3), on a flat floor, with the page driving AUX (the
// keyboard's fallback). The page's 4 ms poll and 60 Hz frames; each poll
// steps the turtle before input(), as sim.html's pollInput does.
async function turtleRig() {
  const core = await ownerCore();
  const rig = { core, stick: { r: 0, p: 0, y: 0, t: 0 }, wall: 0, events: [] };
  rig.upZ = () => {
    const [, x, y] = core.sim.state.quat;
    return 1 - 2 * (x * x + y * y);
  };
  rig.run = (ms, each) => {
    for (const end = rig.wall + ms; rig.wall < end; rig.wall += 4) {
      const t = core.stamp(rig.wall);
      if (core.turtlePhase) {
        const st = rig.stick;
        const ev = core.stepTurtle(st.t < 0.05, Math.abs(st.r) < 0.15 && Math.abs(st.p) < 0.15 && Math.abs(st.y) < 0.15);
        if (ev) rig.events.push(ev);
      }
      if (t !== null) core.input(rig.stick, t);
      if (rig.wall % 16 === 0) { core.advance(16); core.anchor(rig.wall); }
      if (each) each();
    }
  };
  // Inverted (180 degrees about body X), dropped from 5 cm, at rest. The
  // teleport is made disarmed, so Betaflight's attitude estimate (which a
  // teleport skips) settles on the accelerometer as it does at rest, as if
  // the quad had rolled over; then the arm intent is put back.
  rig.flip = () => {
    const armed = core.aux.arm;
    core.setArm(false);
    rig.run(100);
    core.teleport({ x: 0, y: 0, z: 0.05 }, { x: 1, y: 0, z: 0, w: 0 });
    rig.run(1500);
    assert.ok(rig.upZ() < -0.99, `inverted at rest (up Z ${rig.upZ().toFixed(3)})`);
    if (armed) {
      core.setArm(true);
      rig.run(300);
    }
  };
  return rig;
}

test('bf core turtle: inverted at rest, AUX3 high, full roll: upright by 500 ms; AUX3 low: it rests upright', async () => {
  const rig = await turtleRig();
  const { core } = rig;
  rig.run(400);
  rig.flip();
  core.setTurtle(true);
  rig.run(100);
  core.setArm(true);
  rig.run(300);
  assert.equal(core.getState().armed, true, `armed inverted with AUX3 high (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  assert.equal(core.getState().crashFlip, true, 'in crash flip');
  rig.stick = { r: 1, p: 0, y: 0, t: 0 };
  let uprightMs = null;
  const t0 = rig.wall;
  rig.run(500, () => { if (uprightMs === null && rig.upZ() > 0.9) uprightMs = rig.wall - t0; });
  assert.ok(uprightMs !== null, `upright within 500 ms of full roll (up Z ${rig.upZ().toFixed(3)})`);
  core.setTurtle(false);
  rig.stick = { r: 0, p: 0, y: 0, t: 0 };
  let minUp = 1;
  const t1 = rig.wall;
  rig.run(1500, () => { if (rig.wall - t1 > 500) minUp = Math.min(minUp, rig.upZ()); });
  assert.ok(minUp > 0.95, `rests upright over the last second (lowest up Z ${minUp.toFixed(3)})`);
  assert.ok(Math.hypot(...core.sim.state.omega) < 0.01, 'at rest');
});

// The gesture while armed: full throttle and a full roll stick on its back.
async function gestureTurtle() {
  const rig = await turtleRig();
  const { core } = rig;
  rig.run(400);
  core.setArm(true);
  rig.run(200);
  assert.equal(core.getState().armed, true);
  rig.flip();
  assert.equal(core.getState().armed, true, 'armed upside down (the owner\'s small_angle 180)');
  rig.stick = { r: 1, p: 0, y: 0, t: 1 };
  core.startTurtle();
  assert.equal(core.turtlePhase, 'disarm');
  let uprightMs = null;
  const t0 = rig.wall;
  rig.run(1000, () => { if (uprightMs === null && rig.upZ() > 0.9) uprightMs = rig.wall - t0; });
  assert.ok(uprightMs !== null && uprightMs <= 500, `upright ${uprightMs} ms after the gesture`);
  assert.deepEqual(rig.events, ['flip', 'upright']);
  assert.equal(core.turtlePhase, 'rearm', 'FLIP and ARM off; waits for the throttle');
  assert.equal(core.getState().armed, false);
  assert.equal(core.aux.turtle, false);
  // Throttle down: armed again, out of crash flip.
  rig.stick = { r: 0, p: 0, y: 0, t: 0 };
  rig.run(1500);
  assert.deepEqual(rig.events, ['flip', 'upright', 'rearm']);
  assert.equal(core.turtlePhase, null);
  const s = core.getState();
  assert.equal(s.armed, true, `armed to fly (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  assert.equal(s.crashFlip, false);
  return rig;
}

test('bf core turtle, as the page runs it, from the gesture while armed: upright, re-armed', async () => {
  const rig = await gestureTurtle();
  assert.ok(rig.upZ() > 0.95, `upright (up Z ${rig.upZ().toFixed(3)})`);
});

// sim-core v0.3.0's gyro reads the rotation the attitude makes, floor contacts
// included. Before, contact fed it rates the quad never turned at, Betaflight's
// estimate walked, and the quad rolled onto its side about 2.5 s after this
// re-arm.
test('bf core turtle from the gesture: stays upright for 4 s armed at idle on the floor', async () => {
  const rig = await gestureTurtle();
  let minUp = 1;
  rig.run(4000, () => { minUp = Math.min(minUp, rig.upZ()); });
  assert.ok(minUp > 0.95, `lowest up Z over 4 s: ${minUp.toFixed(3)}`);
  assert.equal(rig.core.getState().armed, true);
});

test('bf core turtle, as the page runs it, from an arm while flipped: upright, re-armed, stays upright 4 s; a disarm ends it', async () => {
  const rig = await turtleRig();
  const { core } = rig;
  rig.run(400);
  // Disarmed and flipped: an arm is a turtle (the owner's small_angle 180 would
  // let a plain arm through, but not into crash flip).
  rig.flip();
  core.startTurtle();
  assert.equal(core.turtlePhase, 'arm');
  rig.run(100);
  assert.deepEqual(rig.events, ['flip']);
  rig.stick = { r: -1, p: 0, y: 0, t: 0 };
  rig.run(1000);
  // The roll stick still over: no re-arm until it is centred.
  assert.equal(core.getState().armed, false);
  rig.stick = { r: 0, p: 0, y: 0, t: 0 };
  rig.run(1500);
  assert.deepEqual(rig.events, ['flip', 'upright', 'rearm']);
  const s = core.getState();
  assert.equal(s.armed, true, `armed to fly (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  let minUp = 1;
  rig.run(4000, () => { minUp = Math.min(minUp, rig.upZ()); });
  assert.ok(minUp > 0.95, `rests upright for 4 s armed at idle (lowest up Z ${minUp.toFixed(3)})`);
  assert.equal(core.getState().armed, true);
  // A disarm ends a turtle at any step.
  core.setArm(false);
  rig.run(200);
  rig.flip();
  core.startTurtle();
  rig.run(100);
  core.setArm(false);
  assert.equal(core.turtlePhase, null);
  assert.equal(core.aux.turtle, false);
});

// F, the sim's flip (a sim assist): the sim drives AUX3, the arm and the roll.
// The pilot's sticks stay centred, throttle down, as a keyboard left alone.
test('bf core F flip, as the page runs it, from inverted at rest disarmed: AUX3, arm, roll; upright within 500 ms of the roll; crash flip ended, re-armed; counted once', async () => {
  const rig = await turtleRig();
  const { core } = rig;
  rig.run(400);
  rig.flip();
  assert.equal(core.getState().armed, false);
  assert.equal(core.startFlip(), true);
  assert.deepEqual([core.turtlePhase, core.turtleAuto, core.aux.turtle, core.aux.arm], ['arm', true, true, true], 'AUX3 and AUX1 high');
  let rollAt = null;
  let uprightMs = null;
  let rollUs = 0;
  let again = null;
  rig.run(1500, () => {
    if (core.turtlePhase === 'flip') {
      if (rollAt === null) rollAt = rig.wall;
      rollUs = Math.max(rollUs, core.sim.fc.rcData[0]);
      if (again === null) again = core.startFlip();
    }
    if (rollAt !== null && uprightMs === null && rig.upZ() > 0.9) uprightMs = rig.wall - rollAt;
  });
  assert.ok(rollAt !== null, 'armed into crash flip');
  assert.equal(rollUs, 1500 + 500 * FLIP_STICK, 'the sim\'s roll reached Betaflight');
  assert.ok(uprightMs !== null && uprightMs <= 500, `upright ${uprightMs} ms after the roll began`);
  assert.equal(again, 'busy', 'F again mid-flip starts nothing');
  assert.deepEqual(rig.events, ['flip', 'upright', 'rearm']);
  assert.equal(core.turtlePhase, null);
  assert.equal(core.turtleAuto, false);
  assert.equal(core.aux.turtle, false, 'AUX3 low');
  const s = core.getState();
  assert.equal(s.crashFlip, false, 'crash flip ended');
  assert.equal(s.armed, true, `armed to fly (flags ${armingFlagNames(core.sim.fc.armingDisableFlags)})`);
  assert.equal(core.simFlips, 1, 'one F flip, counted once');
  // The sticks are the pilot's again, and it rests upright armed at idle.
  rig.stick = { r: -0.3, p: 0, y: 0, t: 0 };
  rig.run(40);
  assert.equal(core.sim.fc.rcData[0], 1350);
  rig.stick = { r: 0, p: 0, y: 0, t: 0 };
  let minUp = 1;
  rig.run(2000, () => { minUp = Math.min(minUp, rig.upZ()); });
  assert.ok(minUp > 0.95, `rests upright armed at idle (lowest up Z ${minUp.toFixed(3)})`);
  assert.equal(core.getState().armed, true);
});

// Upright, F does nothing on the core (the page gives F its old job there,
// the next flight mode); inverted in the air (a flip, a fall) it is not on
// the floor, so no turtle and no disarm in the air.
test('bf core F flip: upright and armed, or inverted in the air, F changes nothing', async () => {
  const rig = await turtleRig();
  const { core } = rig;
  rig.run(400);
  core.setArm(true);
  rig.run(300);
  assert.equal(core.getState().armed, true);
  assert.equal(core.startFlip(), 'not-flipped');
  assert.deepEqual([core.turtlePhase, core.turtleAuto, core.aux.turtle, core.aux.arm, core.simFlips], [null, false, false, true, 0]);
  rig.run(500);
  const s = core.getState();
  assert.equal(s.armed, true, 'still armed');
  assert.equal(s.crashFlip, false);
  assert.ok(rig.upZ() > 0.99, `still level (up Z ${rig.upZ().toFixed(3)})`);
  core.teleport({ x: 0, y: 0, z: 1.5 }, { x: 1, y: 0, z: 0, w: 0 });
  rig.run(16);
  assert.ok(rig.upZ() < -0.9 && core.sim.state.groundClearance > 1, 'inverted, 1.5 m up');
  assert.equal(core.startFlip(), 'not-flipped');
  assert.equal(core.turtlePhase, null);
  rig.run(16);
  assert.equal(core.getState().armed, true, 'no disarm in the air');
  assert.equal(core.simFlips, 0);
});

test('bf core F flip: a disarm (Space) or a respawn (R) ends it, the sticks back to the pilot; F takes over the roll of a turtle the pilot started', async () => {
  const rig = await turtleRig();
  const { core } = rig;
  const toRoll = () => { for (let n = 0; n < 200 && core.turtlePhase !== 'flip'; n++) rig.run(4); rig.run(40); };
  rig.run(400);
  // Space mid-roll: the page's toggleArm (coreArmed through a turtle) disarms.
  rig.flip();
  assert.equal(core.startFlip(), true);
  toRoll();
  assert.equal(core.turtlePhase, 'flip');
  core.setArm(false);
  assert.deepEqual([core.turtlePhase, core.turtleAuto, core.aux.turtle, core.aux.arm], [null, false, false, false]);
  rig.stick = { r: -0.3, p: 0, y: 0, t: 0 };
  rig.run(300);
  assert.equal(core.sim.fc.rcData[0], 1350, 'the pilot\'s roll, not the sim\'s');
  assert.equal(core.getState().armed, false);
  assert.equal(core.getState().crashFlip, false);
  rig.stick = { r: 0, p: 0, y: 0, t: 0 };
  // R mid-roll: the page's resetQuad respawns the core.
  rig.flip();
  assert.equal(core.startFlip(), true);
  toRoll();
  core.respawn({ x: 0, y: 0, z: 0.05 }, { x: 0, y: 0, z: 0, w: 1 });
  assert.deepEqual([core.turtlePhase, core.turtleAuto, core.aux.turtle, core.aux.arm], [null, false, false, false]);
  rig.run(300);
  assert.equal(core.getState().armed, false);
  assert.equal(core.getState().crashFlip, false);
  // Space while flipped starts the pilot's turtle (tryArm); F then rolls it.
  rig.events.length = 0;
  rig.flip();
  assert.equal(core.startTurtle(), true);
  toRoll();
  assert.equal(core.turtleAuto, false);
  assert.ok(rig.upZ() < -0.9, 'waits on its back for the pilot\'s roll');
  assert.equal(core.startFlip(), true);
  rig.run(1500);
  assert.deepEqual(rig.events, ['flip', 'upright', 'rearm']);
  assert.equal(core.getState().armed, true);
  assert.equal(core.simFlips, 3, 'each F that started counted once');
});

// The ceiling is 10 m across (sim-core v0.9.0; it was 2 m): on the floor's
// Coulomb friction the crash flip's thrust scoots the quad along the floor, and
// under the 2 m slab it slid 1.1 m out from under it in 1.2 s and came up
// there, where v0.8.0's drag of 0.85 a tick held it within 3 cm.
test('bf core F flip: one that cannot come up (a ceiling over it) gives up after 3 s, FLIP and ARM off', async () => {
  const core = await createBfCore({
    SimCore,
    wasm: readFileSync('vendor/sim-core/sim-core.wasm'),
    airframe: JSON.parse(readFileSync('vendor/sim-core/airframes/air65.json', 'utf8')),
    diff: OWNER_DIFF,
    world: { floorZ: 0, boxes: [{ min: [-5, -5, 0.05], max: [5, 5, 0.5] }] },
  });
  let wall = 0;
  const events = [];
  const run = (ms) => {
    for (const end = wall + ms; wall < end; wall += 4) {
      const t = core.stamp(wall);
      if (core.turtlePhase) { const ev = core.stepTurtle(true, true); if (ev) events.push(ev); }
      if (t !== null) core.input({ r: 0, p: 0, y: 0, t: 0 }, t);
      if (wall % 16 === 0) { core.advance(16); core.anchor(wall); }
    }
  };
  run(400);
  core.teleport({ x: 0, y: 0, z: 0.02 }, { x: 1, y: 0, z: 0, w: 0 });
  run(1500);
  assert.equal(core.startFlip(), true);
  run(2900);
  assert.deepEqual(events, ['flip'], 'still trying at 2.9 s');
  run(400);
  assert.deepEqual(events, ['flip', 'stuck']);
  assert.deepEqual([core.turtlePhase, core.turtleAuto, core.aux.turtle, core.aux.arm], [null, false, false, false]);
  assert.equal(core.getState().armed, false);
  assert.equal(core.getState().crashFlip, false);
});

// The page's side, in the source (tools/test_sim_map_boot.mjs boots it).
test('the page: F is flipKey: a bf flip logged once as a sim assist, else the next flight mode; no board rule', () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  assert.ok(html.includes("if(e.key.toLowerCase()==='f')flipKey();"));
  assert.equal(html.split("==='f')").length - 1, 1, 'nothing else on F');
  const fk = html.slice(html.indexOf('function flipKey(){'), html.indexOf('function noteSimFlip(){'));
  // Flipped on the floor, or stuck past 60 degrees in Easy mode (stuckTipped).
  assert.ok(fk.includes('const r=core.startFlip(stuckTipped());\n  if(r===true)noteSimFlip();'));
  assert.equal(fk.split('noteSimFlip()').length - 1, 1, 'logged only for an F that started a flip');
  assert.ok(fk.includes("else if(r==='not-flipped')toggleFlightMode();"));
  assert.ok(fk.includes("toast('SIM FLIP IS ON THE BF CORE ONLY')"), 'the js core: a toast, no flip');
  const note = html.slice(html.indexOf('function noteSimFlip(){'), html.indexOf('setInterval(pollInput,4);'));
  assert.ok(note.includes('if(runActive)runSimFlips++;'));
  assert.ok(note.includes("toast('SIM FLIP — SIM ASSIST'"));
  assert.ok(note.includes("console.info('sim assist: F flip '"));
  assert.equal(html.split('noteSimFlip();').length - 1, 1, 'one caller');
  // Kept with the run: reset at its start, stored and shown with its result.
  const start = html.slice(html.indexOf('function startRun(){'), html.indexOf('function finishRun(){'));
  assert.ok(start.includes('runSimFlips=0;'));
  const finish = html.slice(html.indexOf('function finishRun(){'), html.indexOf('function liveTrackIds(){'));
  assert.ok(finish.includes('lastRunSimFlips[id]=runSimFlips;'));
  assert.ok(finish.includes("(runSimFlips?' · SIM FLIP ×'+runSimFlips:'')"));
  assert.ok(html.includes("if(lastRunSimFlips[id])html+='<br>SIM ASSIST · F FLIP ×'+lastRunSimFlips[id];"));
  assert.ok(html.includes("else if(ev==='stuck')toast('SIM FLIP STUCK — R RESPAWNS');"));
  // No board rule for assists yet: what decides the boards does not read it.
  const boards = html.slice(html.indexOf('function noteRetentionFinish'), html.indexOf('async function maybeSubmitOnline'));
  assert.ok(!/SimFlip/.test(boards) && !/SimFlip/.test(html.slice(html.indexOf('function runOffBoards'), html.indexOf('function runOffBoards') + 200)));
  assert.ok(html.includes('const counted=runCountsForBoards(threeD)&&!testPilotUsed;'));
});

test('quadphysics FF: 4 ms samples at 1 kHz ticks get the same feedforward as 60 fps frames', () => {
  // Acro roll ramp 0 -> 670 deg/s over 150 ms on the page's whoop65 stock
  // tune; omega mid-ramp (100 ms, 6 frames at 60 fps) per path. With the old
  // FF window each 4 ms sample overwrote the last: about 17 % short here.
  const TUNE = { rollP: 36, rollI: 61, rollD: 27, pitchP: 37, pitchI: 64, pitchD: 29, yawP: 36, yawI: 61, yawD: 0, rollF: 120, pitchF: 128, yawF: 160 };
  const ramp = (t) => Math.min(1, t / 0.15) * 670 * Math.PI / 180;
  const fly = (perTick) => {
    const qp = new QuadPhysics(PRESETS.whoop65);
    qp.setTune(TUNE);
    qp.setPhysicsHz(1000);
    qp.setFlightMode('acro');
    qp.windowedYawFF = perTick;
    qp.reset({ x: 0, y: 0, z: 5 });
    qp.arm();
    const thr = 0.35;
    if (perTick) {
      let held = 0;
      for (let k = 0; k < 100; k++) {
        if (k % 4 === 0) held = ramp(k / 1000);
        qp.step(0.001, { roll: held, pitch: 0, yaw: 0 }, thr, { r: 0, p: 0, y: 0 });
      }
    } else {
      for (let f = 0; f < 6; f++) qp.step(1 / 60, { roll: ramp((f + 1) / 60), pitch: 0, yaw: 0 }, thr, { r: 0, p: 0, y: 0 });
    }
    return qp.omega.x;
  };
  const frame = fly(false);
  const tick = fly(true);
  assert.ok(Math.abs(tick - frame) / Math.abs(frame) < 0.05, `omega at 100 ms: per tick ${tick.toFixed(2)}, per frame ${frame.toFixed(2)} rad/s`);
});

test('the page versions the vendored sim-core with its VERSION', () => {
  const html = readFileSync('sim.html', 'utf8');
  const m = html.match(/const SIM_CORE_VERSION='([^']+)'/);
  assert.ok(m, 'SIM_CORE_VERSION in sim.html');
  assert.equal(m[1], readFileSync('vendor/sim-core/VERSION', 'utf8').trim());
  // sim-core.js's own imports (./cli-policy.js) carry no version, so the
  // import map gives each vendor/sim-core URL one: ?v= that VERSION. Without
  // it a browser can pair a new sim-core.js with the last release's cached
  // cli-policy.js, and a missing export fails the bf core.
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const own = [...readFileSync('vendor/sim-core/sim-core.js', 'utf8').matchAll(/\bfrom\s+['"](\.\/[^'"]+)['"]|\bimport\s*\(\s*['"](\.\/[^'"]+)['"]/g)]
    .map((x) => x[1] || x[2]);
  assert.ok(own.includes('./cli-policy.js'), `sim-core.js imports ${own.join(', ')}`);
  for (const spec of own) {
    const url = './vendor/sim-core/' + spec.slice(2);
    assert.equal(map[url], `${url}?v=${m[1]}`, `the import map versions ${url} with SIM_CORE_VERSION`);
  }
});

// tools/test_sim_map_boot.mjs flies both in headless Chrome; this is the
// contract in the source, for the job that skips Chrome.
test('the bf core is the default; ?core=js is deprecated; the OSD names the js core', () => {
  const html = readFileSync('sim.html', 'utf8');
  assert.match(html, /const CORE_KIND=new URLSearchParams\(location\.search\)\.get\('core'\)==='js'\?'js':'bf';/);
  assert.match(html, /if\(CORE_KIND==='js'\)console\.warn\('sim-core: \?core=js is deprecated, removed next release/);
  assert.ok(html.includes("cs.kind==='bf'?'BF CORE · '+bfQuad(bfFlyingType()).toUpperCase()+'<br>':'JS CORE<br>'"), 'osdTR names the core, and on bf the quad');
  // The classes with a sim-core plant: the 65 (Air65, its tune card on top)
  // and the 75 (Fractal75, its own diff as it is); the 85 is not one.
  const at = html.indexOf('const BF_CLASSES={');
  const table = html.slice(at, html.indexOf('};', at) + 2);
  assert.ok(table.includes("whoop65:{quad:'Air65',airframe:'vendor/sim-core/airframes/air65.json',diff:'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt',tune:BF_CLASS_TUNES.whoop65}"), table);
  assert.ok(table.includes("whoop75:{quad:'Fractal75',airframe:'vendor/sim-core/airframes/fractal75.json',diff:'vendor/sim-core/configs/fractal75-ryfly-2026-11-03.txt',tune:null}"), table);
  assert.ok(!table.includes('whoop85'), 'the 85 flies the js core');
  for (const m of table.matchAll(/(?:airframe|diff):'([^']+)'/g)) assert.ok(readFileSync(m[1]).length > 0, m[1] + ' is vendored');
  // So the OSD reads BF CORE · AIR65 on the 65 and BF CORE · FRACTAL75 on the 75.
  const quad = new Function('BF_CLASS_TUNES', table + 'return (t)=>BF_CLASSES[t].quad.toUpperCase();')({ whoop65: 'x' });
  assert.equal('BF CORE · ' + quad('whoop65'), 'BF CORE · AIR65');
  assert.equal('BF CORE · ' + quad('whoop75'), 'BF CORE · FRACTAL75');
});

test('a js-core run on a bf class (the 65, the 75) stays off the boards (PHYS MISMATCH); Tune shows Betaflight\'s rates on bf, the js core\'s on js', () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  // Any js-core time in a run that lands on a 65 or 75 board (the build's
  // class), not the class name; the 85 boards are js boards.
  assert.ok(html.includes("const BF_FRAMES=new Set(Object.keys(BF_CLASSES).map(t=>DRONE_TYPES[t].frame));"));
  assert.ok(html.includes("function runOffBoards(){return (runSawJs||core.kind==='js')&&BF_FRAMES.has(classId(currentBuild&&currentBuild.frameMm));}"));
  const start = html.slice(html.indexOf('function startRun(){'), html.indexOf('function startRun(){') + 80);
  assert.ok(start.includes("runSawJs=core.kind==='js';"));
  assert.ok(html.includes("if(runActive&&core.kind==='js')runSawJs=true;"));
  const finish = html.slice(html.indexOf('function noteRetentionFinish'), html.indexOf('async function maybeSubmitOnline'));
  // Off the boards: runOffBoards (PHYS MISMATCH), another release's core
  // (coreMismatch, OLD CORE), or an 85 run flown with Physics off its
  // defaults (runPhysSay says which, and RESET PHYSICS).
  assert.ok(finish.includes("const physWhy=runOffBoards()?'':runPhysSay();\n  const offBoards=runOffBoards()||!!coreMismatch||!!physWhy;\n  const offWhy=coreMismatch?'OLD CORE, RELOAD':(physWhy||'PHYS MISMATCH');"));
  // Weekly: neither the local board nor the online submit.
  assert.ok(finish.includes("if(isWeeklyTrackId(id)&&offBoards){\n    extra=(extra?extra+' · ':'')+offWhy;\n  }else if(isWeeklyTrackId(id)){"));
  assert.ok(finish.indexOf('if(isWeeklyTrackId(id)&&offBoards)') < finish.indexOf('recordLocalBoard('));
  // Daily Line: not counted at all, neither the local PB nor the online board.
  assert.ok(finish.includes("if(String(id)===String(today.trackId)&&offBoards){\n      extra=(extra?extra+' · ':'')+offWhy;\n    }else if(String(id)===String(today.trackId)){"));
  assert.ok(finish.indexOf('&&offBoards){') < finish.indexOf('recordDailyLineFinish('));

  // IMPORT CLI on bf: to Betaflight on top of the class config and Tune's
  // rates, ahead of the js parse (Betaflight decides), refused while loading,
  // kept while armed, js rates untouched.
  const imp = html.slice(html.indexOf('function importCli(text){'), html.indexOf('function importCli(text){') + 480);
  assert.ok(imp.includes('if(bfWanted()&&!bfOf().failed){') && imp.includes('return importCliToBf(text);'))
  // In flight the paste is kept and imported at the landing (bfPend).
  assert.ok(imp.includes("if(bfCore&&coreArmed()){bfPend({k:'paste',type:droneType,text});return null;}"));
  assert.ok(imp.indexOf('importCliToBf') < imp.indexOf('parseCli') || imp.indexOf('parseCli') === -1);
  const toBf = html.slice(html.indexOf('function importCliToBf(text,opts){'), html.indexOf('function importCli(text){'));
  // Set lines on top of the class config and Tune's rates; a full diff (from
  // `defaults`) in place of both (tools/test_sim_bf_rates.mjs has the rates).
  const compose = html.slice(html.indexOf('function bfCompose('), html.indexOf('function bfWantDiff('));
  assert.ok(compose.includes("const parts=full?[]:[['diff',bfDiff()]];"));
  assert.ok(compose.includes("if(ratesText)(paste&&!ratesLast?under:over).push(['rates',ratesText]);") && compose.includes('if(!full)parts.push(...under);'));
  assert.ok(toBf.includes(":bfCompose(text,bfRatesText(),false,thrText,false);"));
  assert.ok(toBf.includes("r=bfLoadDiff(want.text,rates?(o.label||'rates'):'CLI import',{quiet:!!o.quiet});"));
  assert.ok(toBf.includes("if(!bfCore){"));
  assert.ok(toBf.includes("status('Not loaded: Betaflight takes settings only while disarmed. Land and disarm, then try again.','err');"));
  // A boot fault restores what flew; the count is the paste's own changing lines.
  assert.ok(toBf.includes('}catch(e){') && toBf.indexOf('bfLoadDiff(prev,label(),{quiet:rates});') < toBf.indexOf("if(!r){"));
  assert.ok(toBf.includes('const ranges=own.map(k=>want.at[k]);') && toBf.includes('const mine=(r.lines||[]).filter(l=>ranges.some(([lo,hi])=>l.n>=lo&&l.n<=hi));'));
  assert.ok(toBf.includes('const took=mine.filter(bfLineChanges).length;'));
  // A line the sim sets itself (sim-core v0.8.0: 'overridden', with a note):
  // counted as set by the sim, not refused, and its note shown in the status.
  assert.ok(toBf.includes("const over=mine.filter(l=>l.status==='overridden');"));
  assert.ok(toBf.includes("(over.length>0?', '+over.length+' set by the sim':'')"));
  assert.ok(toBf.includes("+'; it flies what it flew before'+noteText,'err');"));
  assert.ok(toBf.includes("+detail+noteText,'ok');"));
  for (const js of ['saveRates', 'rates[ax]', 'qp.setTune']) assert.ok(!toBf.includes(js), 'the bf import leaves the js core alone: ' + js);
  // A class's core taking over loads what it should fly, if it holds something else.
  const apply = html.slice(html.indexOf('function bfApplyRates('), html.indexOf('function bfRatesWatch('));
  assert.ok(apply.includes('const want=bfWantDiff();\n  if(want===b.diffLoaded){'));

  const css = 'body.bf-core .rates-js,body:not(.bf-core) .rates-bf{display:none!important}';
  assert.ok(html.includes(css));
  const rates = html.slice(html.indexOf('<div class="rates-js">'), html.indexOf('<h2>Paste Betaflight CLI dump</h2>'));
  for (const id of ['ratesType', 'ax_roll', 's_rc', 's_sr', 's_ex', 'rateCurve']) assert.ok(rates.includes(`id="${id}"`), id + ' is in the js-only rates');
  // On bf, Betaflight's own: a preset and Actual sliders, set as IMPORT CLI sets them.
  const bfRates = html.slice(html.indexOf('<div class="rates-bf" id="bfRates">'), html.indexOf('<div class="rates-js">'));
  for (const id of ['bfRatePreset', 'cbBfRatesLink', 'bfs_roll_rcRate', 'bfs_yaw_srate', 'bfRateCurve', 'bfRatesStatus']) assert.ok(bfRates.includes(`id="${id}"`), id + ' is in the bf rates');
  assert.match(bfRates, /<p class="build-note">[^<]*IMPORT CLI[^<]*<\/p>/);
  assert.ok(html.includes('<select id="ratePreset" class="rates-js">'));
  assert.ok(html.includes('<button type="button" id="btnRatesShare">COPY RATES LINK</button>'), 'a rates link of either core\'s');
  assert.ok(html.includes("function syncCoreUI(){document.body.classList.toggle('bf-core',core.kind==='bf');}"));
  // After every core switch in selectCore (to the js core, to a loaded bf
  // core, the js core while one loads) and the bf load.
  const select = html.slice(html.indexOf('function selectCore'), html.indexOf('// ---------- Input poll'));
  assert.equal(select.split('syncCoreUI();').length - 1, 4);
});

// The Rig on the bf core: a bounce map scales only the plant's crash threshold
// (sim-whoop.js BOUNCE_MAPS crash, as the js core's), and Betaflight reboots
// on it. Since sim-core v0.9.0 the plant's contact is its own: the owner
// dropped the bounce x2 and the wall x1.37 on the bf core (A/B, 2026-11-23).
test('contactPlant scales only the crash threshold for a bounce map; setPlant reconfigures', async () => {
  const air65 = JSON.parse(readFileSync('vendor/sim-core/airframes/air65.json', 'utf8'));
  assert.equal(contactPlant(air65, null), air65);
  assert.deepEqual(BOUNCE_MAPS.rig, { crash: 4, bounce: 2 });
  const rig = contactPlant(air65, BOUNCE_MAPS.rig);
  assert.equal(rig.values.crashScale.value, air65.values.crashScale.value * 4);
  assert.match(rig.values.crashScale.note, /x4 for a bounce map$/);
  for (const k of Object.keys(air65.values)) {
    if (k !== 'crashScale') assert.equal(rig.values[k], air65.values[k], k + ' untouched by the bounce map');
  }
  assert.equal(rig.values.wallRestitution.value, 0.3, "the walls rebound at the plant's own 0.3");
  assert.equal(rig.values.wallFriction.value, 0.5, 'and scrub at its own 0.5');
  assert.equal(air65.values.crashScale.value, 1.0310150949352062, 'the airframe itself is untouched');
  const diff = readFileSync('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt', 'utf8');
  const bf = await createBfCore({ SimCore, wasm: readFileSync('vendor/sim-core/sim-core.wasm'), airframe: air65, diff, world: { floorZ: 0, boxes: [], triggers: [] } });
  const r = bf.setPlant(rig);
  assert.ok(r && r.applied > 0, 'Betaflight booted on the bounce plant');
  assert.equal(bf.getState().armed, false);
  // Into a wall, nose on: the stock plant crashes at 4 m/s; the Rig's comes
  // back off the wall uncrashed at 4 and 8 m/s, and still crashes at 12.
  const wall = { floorZ: 0, boxes: [{ min: [1.0, -2, 0], max: [1.3, 2, 3] }], triggers: [] };
  const hit = async (plant, v) => {
    const core = await createBfCore({ SimCore, wasm: readFileSync('vendor/sim-core/sim-core.wasm'), airframe: plant, diff, world: wall });
    core.teleport({ x: 0.6, y: 0, z: 1.5 }, { x: 0, y: 0, z: 0, w: 1 }, { x: v, y: 0, z: 0 });
    const ev = [];
    for (let i = 0; i < 25; i++) core.advance(16, true, (e) => ev.push(e));
    const contacts = ev.filter((e) => e.kind === 'contact');
    assert.ok(contacts.length > 0, 'reached the wall at ' + v);
    return { crashed: contacts.some((e) => e.crashed), vx: core.getState().velocity.x };
  };
  assert.equal((await hit(air65, 4)).crashed, true);
  for (const v of [4, 8]) {
    const b = await hit(rig, v);
    assert.equal(b.crashed, false, 'rig crashed at ' + v);
    assert.ok(b.vx < 0, 'bounced back at ' + v);
  }
  assert.equal((await hit(rig, 12)).crashed, true);
});

// A wasm that says only its block lengths, as a sim-core release's does
// (sc_plant_len, sc_fc_len, sc_state_len), and sc_world_ramp if ramps: an
// old release's shape without its 270 KB.
function shapeWasm({ plant, fc, state, ramps }) {
  const leb = (n) => { const out = []; for (;;) { const b = n & 0x7f; n >>= 7; const done = (n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40)); out.push(done ? b : b | 0x80); if (done) return out; } };
  const fns = [['sc_plant_len', plant], ['sc_fc_len', fc], ['sc_state_len', state]];
  if (ramps) fns.push(['sc_world_ramp', 0]);
  const section = (id, body) => [id, ...leb(body.length), ...body];
  const name = (s) => [...leb(s.length), ...Buffer.from(s)];
  const bytes = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [1, 0x60, 0, 1, 0x7f]),
    ...section(3, [fns.length, ...fns.map(() => 0)]),
    ...section(7, [fns.length, ...fns.flatMap(([n], i) => [...name(n), 0x00, i])]),
    ...section(10, [fns.length, ...fns.flatMap(([, v]) => { const body = [0, 0x41, ...leb(v), 0x0b]; return [body.length, ...body]; })])];
  return new WebAssembly.Module(Uint8Array.from(bytes));
}

test('the bf core reads its own release off its wasm, not the page\'s SIM_CORE_VERSION', async () => {
  const vendored = readFileSync('vendor/sim-core/VERSION', 'utf8').trim();
  const shape = wasmShape(new WebAssembly.Module(readFileSync('vendor/sim-core/sim-core.wasm')));
  assert.equal(coreReleaseOf(shape), vendored, `the vendored wasm (${JSON.stringify(shape)}) reads as the vendored VERSION: a release whose wasm reads as an older one's needs its own row (SIM_CORE_RELEASES) and a way to tell it apart`);
  const keys = SIM_CORE_RELEASES.map((r) => [r.plant, r.fc, r.state, r.ramps].join());
  assert.equal(new Set(keys).size, keys.length, 'no two releases read alike');
  assert.equal(SIM_CORE_RELEASES[0].v, vendored, 'the newest row first: the vendored release');
  // The last release's whole core under this page (the hazard of 2026-12-07:
  // it loads and flies, silently) reads as itself.
  assert.equal(coreReleaseOf(wasmShape(shapeWasm({ plant: 62, fc: 58, state: 45, ramps: false }))), 'v0.9.0');
  assert.equal(coreReleaseOf(wasmShape(shapeWasm({ plant: 68, fc: 58, state: 45, ramps: true }))), 'v0.10.0');
  assert.equal(coreReleaseOf(wasmShape(shapeWasm({ plant: 68, fc: 58, state: 45, ramps: false }))), null, 'a shape no release has');
  assert.equal(wasmShape(null), null);
  assert.equal(wasmShape(shapeWasm({ plant: 1, fc: 2, state: 3 })).plant, 1);
  // On the core, and on the error when another release's wasm beside this
  // page's files fails to configure.
  const core = await ownerCore();
  assert.equal(core.release, vendored);
  assert.deepEqual(core.shape, shape);
  class OldCore {
    static async load() { return new OldCore(); }
    constructor() { this.module = shapeWasm({ plant: 62, fc: 58, state: 45 }); }
    configure() { throw new Error('plant block 62 doubles, sim-core.js has 68'); }
  }
  await assert.rejects(createBfCore({ SimCore: OldCore, wasm: null, airframe: {}, diff: '', world: {} }),
    (err) => err.coreRelease === 'v0.9.0' && err.coreShape.plant === 62 && /plant block 62/.test(err.message));
});

test('sim.html: the console names the core\'s own release, and another release\'s core posts to no board and says to reload', () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  // A function's source, to its closing brace (one-liners included).
  const fn = (name) => {
    const i = html.indexOf('function ' + name + '(');
    assert.ok(i > 0, name);
    let k = html.indexOf('{', i), depth = 0;
    for (; k < html.length; k++) { if (html[k] === '{') depth++; else if (html[k] === '}' && --depth === 0) break; }
    return html.slice(i, k + 1) + '\n';
  };
  assert.ok(!html.includes("console.info('sim-core '+SIM_CORE_VERSION"), 'not the page\'s constant');
  assert.ok(html.includes("console.info(coreReadAs(bf.release,bf.shape)+': '+c.quad"), 'the load line reads the core');
  assert.ok(html.includes("const oldCore=coreIsOld(bf.release,bf.shape);\n      if(oldCore)noteCoreMismatch(bf.release||'unknown');"));
  // Told after the takeover's own toasts, its 0 ms one included (one toast
  // element: the last call wins), and when the class changed while it loaded.
  assert.match(fn('tellCoreMismatchLast'), /^function tellCoreMismatchLast\(\)\{setTimeout\(\(\)=>tellCoreMismatch\(true\),0\);\}/);
  assert.match(fn('bfSayTookOver'), /setTimeout\([^]*,0\)/, 'the takeover\'s own deferred toast, on a 0 ms timer too: ours is set after it');
  const told = html.indexOf("      if(oldCore)tellCoreMismatchLast();\n    });");
  assert.ok(told > html.indexOf("if(jsArmed)bfSayTookOver();"), 'after the takeover toasts');
  assert.ok(html.includes("if(!bfWanted()||droneType!==type){if(oldCore)tellCoreMismatchLast();return;}"));
  assert.match(fn('coreOffBoards'), /if\(coreLocalBuild\(\)\)return true;\n\s*if\(coreMismatch\)\{tellCoreMismatch\(\);return true;\}/);
  assert.match(fn('tellCoreMismatch'), /RELOAD IN A FEW MINUTES; RUNS DON\\'T POST TILL THEN/);
  // The finish card asks no name for a run no board takes.
  assert.match(fn('boardRunCheck'), /^function boardRunCheck\(run\)\{\n\s*if\(coreMismatch\)return \{ok:false,reason:'OLD CORE, RELOAD'\};/);
  // In the page's terms (the functions as they are, a stand-in clock and toast).
  const toasts = [];
  const page = new Function('SIM_CORE_VERSION', 'toast', 'performance', 'console',
    `let coreMismatch=null;let coreMismatchToldAt=-Infinity;${fn('coreLocalBuild')}${fn('coreIsOld')}${fn('noteCoreMismatch')}${fn('tellCoreMismatch')}${fn('coreOffBoards')}${fn('coreReadAs')}
     return {coreOffBoards,coreIsOld,noteCoreMismatch,tellCoreMismatch,coreReadAs};`);
  let now = 0;
  const v9 = { plant: 62, fc: 58, state: 45, ramps: false }, v10 = { plant: 68, fc: 58, state: 45, ramps: true };
  const p = page('v0.10.0', (m) => toasts.push(m), { now: () => now }, { warn() {} });
  assert.equal(p.coreIsOld('v0.9.0', v9), true, 'a wasm read as another release');
  assert.equal(p.coreIsOld(null, { plant: 99, fc: 58, state: 45, ramps: true }), true, 'a wasm read as no release known');
  assert.equal(p.coreIsOld('v0.10.0', v10), false, 'this page\'s release');
  assert.equal(p.coreIsOld(null, null), false, 'a wasm not read (no memory for the throwaway instance) is no proof');
  assert.equal(p.coreIsOld(undefined, undefined), false, 'nor an adapter from before the check');
  assert.equal(p.coreOffBoards(), false, 'this page\'s core posts');
  p.noteCoreMismatch('v0.9.0');
  assert.equal(p.coreOffBoards(), true, 'another release\'s does not');
  assert.equal(toasts.length, 1, 'a refused post tells the pilot');
  assert.match(toasts[0], /OLD CORE \(v0\.9\.0\)\. RELOAD IN A FEW MINUTES/);
  now = 5000;
  p.coreOffBoards();
  assert.equal(toasts.length, 1, 'at most every 20 s');
  p.tellCoreMismatch(true);
  assert.equal(toasts.length, 2, 'a core just loaded is told at once');
  now = 30000;
  p.coreOffBoards();
  assert.equal(toasts.length, 3, 'and a refused post 20 s on says it again');
  assert.equal(p.coreReadAs('v0.9.0', v9), 'sim-core v0.9.0 (its wasm: plant 62, fc 58, state 45), the page is v0.10.0');
  assert.equal(p.coreReadAs('v0.10.0', v10), 'sim-core v0.10.0 (its wasm: plant 68, fc 58, state 45, ramps)');
  assert.equal(p.coreReadAs(null, null), 'sim-core (its wasm was not read; the page is v0.10.0)');
  const local = page('v0.10.0-3-g0a1b2c3', (m) => toasts.push(m), { now: () => now }, { warn() {} });
  assert.equal(local.coreIsOld('v0.10.0', v10), false, 'a local build is never another release (it posts nothing anyway)');
  assert.equal(local.coreOffBoards(), true);
  assert.equal(toasts.length, 3);
  // A core that failed to configure says which release it read as; another
  // release's gets the update message, not the classic-physics one.
  assert.ok(html.includes("const stale=rel!==null&&coreIsOld(rel,e.coreShape);\n    if(stale)noteCoreMismatch(rel);\n    // Arming waited for it (bfLoadPending): say it is free now, on classic physics.\n    else if(droneType===type)toast('BETAFLIGHT DID NOT LOAD"));
  // Told after a Playground refusal's toast (sayRefused, a 0 ms timer).
  assert.ok(html.includes("    if(no){const free=fsRun.free;refusedToClassMap(currentMap,activeTrackId,no);fsRun.free=free;resetQuad();}\n    // Another release's core: that outranks the refusal's toast.\n    if(stale)tellCoreMismatchLast();\n  });"));
});

// An 85 run flown with any of Tune's Physics controls off its default stays
// off the boards (PHYS_CHECKS, latched per run in runPhysMask), and RESET
// PHYSICS puts every one of them back.
test('the Physics check: what flies against the defaults, a strength only where its switch is on; RESET PHYSICS clears it', async () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  const { normalizeWhoop } = await import('../sim-whoop.js');
  const { FLOATINESS_DEFAULT } = await import('../quadphysics.js');
  const checks = html.slice(html.indexOf('const PHYS_DEFAULTS={'), html.indexOf('// Park whichever core flies on the js core'));
  const reset = html.slice(html.indexOf('function resetPhysics(){'), html.indexOf("document.getElementById('btnPhysReset')"));
  assert.ok(checks.length > 0 && checks.length < 5000, 'the checks: ' + checks.length);
  assert.ok(reset.length > 0 && reset.length < 2000, 'resetPhysics: ' + reset.length);
  const markup = (id) => html.match(new RegExp(`<input type="range" id="${id}"[^>]* value="([^"]+)"`))[1];
  const fl = { value: '', dispatchEvent() { qp.floatiness = Math.max(0, Math.min(1, parseFloat(this.value))); } };
  const doc = { getElementById: (id) => (id === 's_float' ? fl : { defaultValue: markup(id) }) };
  const qp = { floatiness: FLOATINESS_DEFAULT };
  const CFG = { drag: 0.63, massG: 48, spoolTau: 0.015, gravMult: 3.5, thrCurve: 1, battSimOn: true, sagAffectsThrust: true };
  const SLIDER = { drag: 'drag', mass: 'massG', spool: 'spoolTau', grav: 'gravMult', thc: 'thrCurve' };
  const toasts = [];
  const api = new Function('document', 'normalizeWhoop', 'FLOATINESS_DEFAULT', 'qp', 'CFG', 'SLIDER', 'toasts',
    `let runPhysMask=0,threeD=false,physBase={drag:0.63,massG:48,spoolTau:0.015},whoopSettings=normalizeWhoop();
let battCharge=0.5,battV=3.7;const BATT_FULL=4.35;
const setSlider=(id,v)=>{CFG[SLIDER[id]]=v;};
const syncWhoopUI=()=>{},applyWhoopToQp=()=>{},toast=(t)=>toasts.push(t);
${checks}
${reset}
return {physOffMask,runPhysText,runPhysSay,resetPhysics,PHYS_CHECKS,
  latch:()=>{runPhysMask|=physOffMask();},clear:()=>{runPhysMask=0;},
  whoop:()=>whoopSettings,set3d:(v)=>{threeD=v;},setBase:(b)=>{physBase=b;},batt:()=>[battCharge,battV]};`)(doc, normalizeWhoop, FLOATINESS_DEFAULT, qp, CFG, SLIDER, toasts);
  const why = () => { api.clear(); api.latch(); return api.runPhysText(); };
  assert.equal(api.physOffMask(), 0, 'the class as it boots: nothing off');
  assert.equal(why(), '');
  CFG.drag = 0.4;
  assert.equal(why(), 'PHYSICS CHANGED: DRAG');
  qp.floatiness = 0.6;
  assert.equal(why(), 'PHYSICS CHANGED: FLOATINESS +1', 'the first named, then how many more');
  // A strength counts only where its switch is on; the switch itself counts.
  api.resetPhysics();
  assert.equal(api.physOffMask(), 0, 'RESET PHYSICS: nothing off');
  assert.deepEqual(toasts, ['PHYSICS RESET']);
  const w = api.whoop();
  w.ground = false;
  assert.equal(why(), 'PHYSICS CHANGED: GROUND EFFECT');
  w.ground = true; w.groundStr = 1.5;
  assert.equal(why(), 'PHYSICS CHANGED: GROUND EFFECT');
  w.groundStr = 1; w.wash = true; w.washStr = 0;
  assert.equal(why(), '', 'propwash on at no strength flies as off');
  w.washStr = 0.05;
  assert.equal(why(), 'PHYSICS CHANGED: PROPWASH');
  w.wash = false; w.draftStr = 2;
  assert.equal(why(), '', 'drafts off: their strength does not fly');
  w.draft = true;
  assert.equal(why(), 'PHYSICS CHANGED: DRAFTS');
  w.draft = false; w.draftStr = 0.55; w.bounceStr = 1.2;
  assert.equal(why(), 'PHYSICS CHANGED: DUCT BOUNCE');
  w.bounce = false; w.bounceStr = 0.75;
  assert.equal(why(), 'PHYSICS CHANGED: DUCT BOUNCE', 'bounce off');
  w.bounce = true; w.crashSpeed = 14;
  assert.equal(why(), 'PHYSICS CHANGED: CRASH SPEED', 'a crash speed saved before #189 (14) is off the default (9)');
  w.crashSpeed = 9;
  CFG.battSimOn = false; w.sagStr = 2;
  assert.equal(why(), 'PHYSICS CHANGED: BATTERY SIM', 'sag does not count with the battery off');
  CFG.battSimOn = true;
  assert.equal(why(), 'PHYSICS CHANGED: SAG');
  CFG.gravMult = 2; CFG.thrCurve = 1.4; CFG.massG = 60; CFG.spoolTau = 0.03;
  assert.equal(why(), 'PHYSICS CHANGED: MASS +4');
  // The run keeps what was off at any point (runPhysMask), not just at the finish.
  CFG.battSimOn = false;
  api.clear(); api.latch();
  api.resetPhysics();
  assert.equal(api.physOffMask(), 0, 'RESET PHYSICS puts every checked control back');
  assert.equal(api.runPhysText(), 'PHYSICS CHANGED: MASS +4', 'a run flown with them off stays off');
  assert.equal(api.runPhysSay(), 'PHYSICS CHANGED: MASS +4 · RESET PHYSICS IN TUNE', 'the finish names the button that puts it right');
  assert.deepEqual(api.batt(), [1, 4.35], 'the battery switched back on: a full pack, as its checkbox does');
  // 3D for any part of the run; RESET PHYSICS leaves 3D to its own switch.
  api.set3d(true);
  assert.equal(why(), 'PHYSICS CHANGED: 3D');
  assert.equal(api.runPhysSay(), 'PHYSICS CHANGED: 3D', 'not pointed at RESET PHYSICS, which leaves 3D alone');
  api.resetPhysics();
  assert.equal(why(), 'PHYSICS CHANGED: 3D');
  CFG.drag = 0.4;
  assert.equal(why(), 'PHYSICS CHANGED: DRAG +1');
  assert.equal(api.runPhysSay(), 'PHYSICS CHANGED: DRAG +1 · RESET PHYSICS IN TUNE', 'with anything it resets, it is named');
  api.resetPhysics();
  api.set3d(false);
  // Before the class has set its own (physBase null): Drag, Mass and Motor Response are not judged.
  api.setBase(null); CFG.drag = 0.1;
  assert.equal(why(), '');
  // The defaults the check reads are the markup's.
  assert.equal(markup('s_grav'), '3.5');
  assert.equal(markup('s_thc'), '1.0');
  assert.equal(api.PHYS_CHECKS.length, 14);
  assert.ok(api.PHYS_CHECKS.length <= 31, 'one bit each in a 32-bit mask');
});

test('an 85 run with Physics off its defaults: latched from the start and every tick, off every board with the reason, no best, ghost or medal; a card is not asked after a class switch', () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  const start = html.slice(html.indexOf('function startRun(){'), html.indexOf('function startRun(){') + 120);
  assert.ok(start.includes("runSawJs=core.kind==='js';\n  runPhysMask=core.kind==='js'?physOffMask():0;"), 'set at the start, on the js core only');
  assert.ok(html.includes("if(runActive&&core.kind==='js')runSawJs=true;\n  if(runActive&&core.kind==='js')runPhysMask|=physOffMask();"), 'and on every tick');
  const fin = html.slice(html.indexOf('function finishRun(){'), html.indexOf('function liveTrackIds(){'));
  assert.ok(fin.includes('const physOff=counted&&!runOffBoards()&&!!runPhysText();'));
  assert.ok(fin.includes('if(counted && !physOff && (!bestRunMs[id]||total<bestRunMs[id])){'), 'no best');
  assert.ok(fin.includes('}else if(counted && !physOff){'), 'no ghost');
  assert.ok(fin.includes('lastSprintMedal=counted&&!physOff&&!runRespawned&&line&&'), 'no medal');
  const finish = html.slice(html.indexOf('function noteRetentionFinish'), html.indexOf('async function maybeSubmitOnline'));
  assert.ok(finish.includes("if(physWhy){\n    if(extra.indexOf(physWhy)<0)extra=(extra?extra+' · ':'')+physWhy;"), 'said in the toast on every race');
  assert.ok(finish.includes('const cls=classId(currentBuild&&currentBuild.frameMm);'));
  assert.equal((finish.match(/,cls\},j\)\);/g) || []).length, 2, 'each auto-post carries the class it was flown as');
  assert.ok(finish.includes("const run={kind:'builtin',id:String(id),total,rec:fullRec||submitRec||rec,cls,seq:finishSeq};"), 'the built-in post too, with its finish');
  assert.ok(finish.includes(':(submitRec||rec),cls};'), 'and the card\'s ask');
  const ask = html.slice(html.indexOf('async function openResultAsk('), html.indexOf('function closeResultCard('));
  assert.ok(ask.includes("if(seq!==resultAskSeq)return false;\n  // Flown as another class") &&
    ask.includes("if(run.cls!=null&&run.cls!==classId(currentBuild&&currentBuild.frameMm)){resultNotAsked='CLASS SWITCHED';return false;}"), 'not asked once the class has switched');
  const body = html.slice(html.indexOf('async function builtinBody('), html.indexOf('async function builtinCheck('));
  assert.ok(body.indexOf('const frameMm=classId(currentBuild&&currentBuild.frameMm),build=currentBuild;') < body.indexOf('await builtinHashOf(t)'), 'the class read before the hash\'s wait');
});

test('a Physics-changed finish says why on every race: not on the board on a board race, no best elsewhere; the Daily keeps its streak but not the time', async () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  const ret = await import('../sim-retention.js');
  const fn = html.slice(html.indexOf('function noteRetentionFinish('), html.indexOf('// ---------- Custom track boards'));
  assert.ok(fn.length > 0 && fn.length < 8000, 'noteRetentionFinish: ' + fn.length);
  const today = ret.utcDateId();
  const dailyId = ret.dailyIdFor(today);
  const fly = ({ id, physWhy = '', board = false, daily = null, oldCore = null }) => {
    const out = { refused: [], saved: null };
    let stored = daily;
    const api = new Function('ret', 'out', 'physWhyIn', 'boardIn', 'loadStored', 'coreMismatch',
      `let boardNote=null;const activeTrackId=${JSON.stringify(id)};
const runOffBoards=()=>false,runPhysSay=()=>physWhyIn,classId=(f)=>f,currentBuild={frameMm:85};
const isDailyTrackId=ret.isDailyTrackId,recordDailyFinish=ret.recordDailyFinish,utcDateId=ret.utcDateId;
const loadDaily=()=>ret.normalizeDaily(loadStored()),saveDaily=(p)=>{out.saved=p;},applyActiveSkin=()=>{};
const dailyLineLive=false,isWeeklyTrackId=()=>false,isCustomBoardTrackId=()=>false,customBoardTrack=()=>null;
const builtinBoardTrack=()=>boardIn,testPilotUsed=false,runRespawned=false,activeDuel=null;
const noteBoardRefusal=(i,r)=>out.refused.push([i,r]);
${fn}
const extra=noteRetentionFinish(${JSON.stringify(id)},23450,[],null,null);
return {extra,boardNote};`)(ret, out, physWhy, board, () => stored, oldCore);
    return { ...api, ...out };
  };
  const WHY = 'PHYSICS CHANGED: DRAG · RESET PHYSICS IN TUNE';
  // A built-in board's race: the toast and the lap panel's not-on-the-board note.
  const b = fly({ id: 'rig-loop', physWhy: WHY, board: true });
  assert.equal(b.extra, WHY);
  assert.deepEqual(b.refused, [['rig-loop', WHY]]);
  assert.equal(b.boardNote, null);
  // A race with no board (a small builder track, a closed map): the toast and a no-best note.
  const n = fly({ id: 'custom-x', physWhy: WHY });
  assert.equal(n.extra, WHY);
  assert.deepEqual(n.refused, []);
  assert.deepEqual(n.boardNote, { id: 'custom-x', text: 'NO BEST · ' + WHY });
  // The Daily: the streak counts the day, the day's best stays as it was.
  const d0 = fly({ id: dailyId, physWhy: WHY });
  assert.equal(d0.extra, 'STREAK 1 · ' + WHY);
  assert.equal(d0.saved.streak, 1);
  assert.equal(d0.saved.playsByDay[today], 1);
  assert.equal(d0.saved.bestByDay[today], undefined, 'no best today from it');
  assert.deepEqual(d0.boardNote, { id: dailyId, text: 'NO BEST · ' + WHY });
  const kept = { streak: 1, bestStreak: 1, lastUtc: today, bestByDay: { [today]: 30000 }, playsByDay: { [today]: 1 } };
  const d1 = fly({ id: dailyId, physWhy: WHY, daily: kept });
  assert.equal(d1.saved.bestByDay[today], 30000, 'a faster changed-Physics time does not replace it');
  assert.equal(d1.saved.playsByDay[today], 2);
  // Another release's core in this tab as well (#418): its reload first, then the Physics.
  const both = fly({ id: 'rig-loop', physWhy: WHY, board: true, oldCore: 'v0.9.0' });
  assert.equal(both.extra, 'OLD CORE, RELOAD · ' + WHY);
  assert.deepEqual(both.refused, [['rig-loop', WHY]]);
  // On default Physics, as before: the day's best taken, no note.
  const ok = fly({ id: dailyId, daily: kept });
  assert.equal(ok.extra, 'STREAK 1');
  assert.equal(ok.saved.bestByDay[today], 23450);
  assert.equal(ok.boardNote, null);
});

test('a class switch that ends a run: the Betaflight takeover toast, which replaces the class toast, says so too', async () => {
  const html = readFileSync('sim.html', 'utf8').replace(/\r\n/g, '\n');
  const sw = html.slice(html.indexOf('let runEndedSayUntil=0;'), html.indexOf('// A class the map refuses (mapRefusal'));
  const say = html.slice(html.indexOf('function bfSayTookOver(){'), html.indexOf('\n', html.indexOf('function bfSayTookOver(){')));
  assert.ok(sw.includes('function classSwitchEndsRun(){') && say.length > 0);
  const toasts = [];
  const api = new Function('toasts', `const BF_TOOK_OVER_TOAST='TOOK OVER';let runActive=true;
const leaveRace=()=>{runActive=false;},closeResultCard=()=>{},toast=(t)=>toasts.push(t);
${sw}
${say}
return {classSwitchEndsRun,bfSayTookOver,until:()=>runEndedSayUntil,clear:()=>{runEndedSayUntil=0;}};`)(toasts);
  assert.equal(api.classSwitchEndsRun(), true);
  assert.ok(api.until() > performance.now(), 'a moment to say it in');
  api.bfSayTookOver();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(toasts, ['TOOK OVER · RUN ENDED']);
  // No run ended: the takeover toast as before.
  assert.equal(api.classSwitchEndsRun(), false);
  api.clear();
  api.bfSayTookOver();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(toasts, ['TOOK OVER · RUN ENDED', 'TOOK OVER']);
});
