// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Every Angle element on every input: touch, keys, a radio in Easy mode, and a
// radio with "Use my radio switches" on (2026-12-17: no slide paid there, live).
// The same flight on each must pay the same (tools/angle_input_matrix.mjs; the
// page's own rules are cut from sim.html, tools/angle_touch_pilot.mjs). And when
// each input's next 60 s run begins; and each element with no run live.
//   node --test tools/test_sim_angle_inputs.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHTS, COLUMNS, flyOn, cell, RUN_STARTS, START_COLUMNS, startOn, startCell, freeOn, ownerOn, afterOn } from './angle_input_matrix.mjs';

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

// When the next run begins, and on which pack (owner, 2026-12-17: a switch
// pilot's after an armed landing too, on the pack in hand; Easy mode, or a
// disarm on the ground: a fresh one; a mode change needs a landing on all).
const EASY = 'touch keys radio-easy'.split(' '), SW = ['switches', 'switches, arm only'];
const STARTS = {
  'takeoff': { easy: '1 run; running', sw: '1 run; running' },
  'Acro to Angle in the air, landed, off again': { easy: '2 runs, fresh pack; running; NO RUN · LAND TO START, SIT STILL', sw: '2 runs, pack in hand; running; NO RUN · LAND TO START' },
  'after a 60 s run, landed, off again': { easy: '2 runs, fresh pack; running; NO RUN · SIT STILL', sw: '2 runs, pack in hand; running' },
  'after a 60 s run, landed, disarmed, off again': { easy: '2 runs, fresh pack; running; NO RUN · SIT STILL', sw: '2 runs, fresh pack; running' },
  'after a 60 s run, a second one in the air': { easy: '1 run; done', sw: '1 run; done' },
};
test('the run starts cover every row and input', () => {
  assert.deepEqual(Object.keys(STARTS), Object.keys(RUN_STARTS));
  assert.deepEqual(Object.keys(START_COLUMNS), [...EASY, ...SW]);
});
for (const name of Object.keys(RUN_STARTS)) {
  test(`run starts, ${name}: on every input`, async () => {
    const got = {}, want = {};
    for (const col of Object.keys(START_COLUMNS)) {
      const r = await startOn(name, ...START_COLUMNS[col]);
      got[col] = startCell(r);
      want[col] = STARTS[name][SW.includes(col) ? 'sw' : 'easy'];
      if (name.startsWith('Acro')) assert.deepEqual(r.runs.map((x) => x.angle), [false, true], col + ': Acro\'s board, then Angle\'s');
    }
    assert.deepEqual(got, want);
  });
}

// With no run live every element is called all the same, by its name alone:
// only the score and the medals need a run (owner, 2026-12-17).
for (const name of Object.keys(FLIGHTS).filter((n) => FLIGHTS[n].kind !== 'flow')) {
  test(`no run live, ${name}: called as in a run, no points`, async () => {
    for (const col of ['touch', 'switches']) {
      const run = await flyOn(name, ...COLUMNS[col]), free = await freeOn(name, ...COLUMNS[col]);
      assert.equal(free.runs.length, 0, col);
      assert.deepEqual([free.runScore, free.session], [0, 0], col + ': no points, run or session');
      assert.ok(free.pops.length > 0, col + ': called');
      assert.deepEqual(free.pops.map((p) => p.name), run.pops.map((p) => p.name.replace(/ \+\d+$/, '')), col);
    }
  });
}

test('the owner\'s flight: Acro to Angle in the air, a slide called with no run live, landed armed, off again: a run is live and the same slide pays', async () => {
  for (const col of ['touch', ...SW]) {
    const r = await ownerOn(...START_COLUMNS[col]);
    assert.deepEqual(r.runs.map((x) => x.angle), [false, true], col);
    const at = r.runs[1].t, slides = r.pops.filter((p) => /SLIDE/.test(p.name)).map((p) => [p.t > at, p.name]);
    assert.deepEqual(slides, [[false, 'SLIDE RIDE'], [true, 'SLIDE RIDE +60']], col);
    assert.deepEqual(r.angle.filter((a) => a.kind === 'slide' && !a.refused).map((a) => a.pts), [60], col + ': the run\'s own rows');
  }
});

test('no run live, the same slide twice: called each time (a run pays it once)', async () => {
  const r = await ownerOn('switches', { noRun: true });
  assert.deepEqual([r.runs.length, r.pops.filter((p) => /SLIDE/.test(p.name)).map((p) => p.name)], [0, ['SLIDE RIDE', 'SLIDE RIDE']]);
});

test('after the 60 s, still up: an element is called by name, the run\'s score as it was', async () => {
  for (const col of ['touch', 'switches']) {
    const r = await afterOn(...COLUMNS[col]);
    assert.deepEqual([r.runs.length, r.runState, r.runScore, r.pops.map((p) => p.name)], [1, 'done', 0, ['GAP', 'GAP']], col);
  }
});
