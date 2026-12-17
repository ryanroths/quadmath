// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Every Angle element on every input: touch, keys, a radio in Easy mode, and a
// radio with "Use my radio switches" on (2026-12-17: no slide paid there, live).
// The same flight on each must pay the same (tools/angle_input_matrix.mjs; the
// page's own rules are cut from sim.html, tools/angle_touch_pilot.mjs).
//   node --test tools/test_sim_angle_inputs.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHTS, COLUMNS, flyOn, cell } from './angle_input_matrix.mjs';

const PAYS = {
  'slide ride, idle (open)': 'pays +60 ride',
  'slide ride, idle (tube)': 'pays +60 ride',
  'slide ride, throttle 0.15 (open)': 'pays +60 ride',
  'flown down (open)': 'pays +40 fly',
  'flown down (tube, a Gap)': 'pays +60',
  'slide disarm (open)': 'pays +60 ride',
  'slide disarm (tube)': 'pays +60 ride',
  'perch, throttle down, off again': 'pays +25',
  'perch, disarm, off again': 'pays +25',
  'flow over a landing, throttle down': 'kept',
  'flow over a landing, disarm': 'kept',
  gap: 'pays +20 +30',
  under: 'pays +30',
  'close pass': 'pays +50',
  orbit: 'pays +94',
  'yaw spin': 'pays 50',
};

test('the matrix covers every flight', () => assert.deepEqual(Object.keys(PAYS), Object.keys(FLIGHTS)));

for (const name of Object.keys(FLIGHTS)) {
  test(`${name}: ${PAYS[name]}, on every input`, async () => {
    const got = {}, want = {};
    for (const col of Object.keys(COLUMNS)) {
      const r = await flyOn(name, ...COLUMNS[col]);
      got[col] = cell(r, FLIGHTS[name].kind);
      want[col] = PAYS[name];
      if (name.startsWith('slide disarm')) assert.deepEqual(r.angle.filter((a) => a.kind === 'reset').map((a) => a.note), [], col + ': the flow is kept');
      if (col.startsWith('switches')) {
        // It was really flown on the switches: no Easy arm or disarm, nothing of the page's own.
        assert.deepEqual(r.events.filter((e) => e.kind === 'arm' || e.kind === 'disarm'), [], col);
        if (/disarm/.test(name)) assert.ok(r.samples.some((s) => !s.armed && s.t > 5), col + ': the switch disarmed it');
        else assert.ok(r.samples.every((s) => s.armed || s.t < 5), col + ': armed throughout');
      }
    }
    assert.deepEqual(got, want);
  });
}

test('a radio flying Acro on its switches is on the Acro board, whatever the page\'s own mode', async () => {
  const r = await flyOn('gap', 'switches', { pageMode: 'angle', radioMode: 'acro' });
  assert.match(r.runBegan.key, /\.acro\./);
  assert.equal(r.runBegan.angle, false);
});
