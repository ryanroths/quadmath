// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The owner's "hit or miss" slide rides (2026-12-17), flown on the bf core with a fake TX16S, switches on
// (tools/angle_touch_pilot.mjs, the page's own rules cut from sim.html):
//  - the same slide twice in one run: the second is called SLIDE RIDE AGAIN +0, not silent;
//  - a skim of the start deck's edge at speed onto the slide is a brush, not a hard hit: the ride pays;
//  - a punch-out right at the end of the slide is a ride-out (it was RIDE or SIT by one sample);
//  - a ride with the stick held and no punch, off the end onto the floor, is still SIT.
//   node --test tools/test_sim_angle_repeats.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, fly, thumbForThrottle, stickForAngle } from './angle_touch_pilot.mjs';

const W = await loadWorld('playground');
const path = (name, wps, vEnd) => ({ kind: 'path', name, wps, vEnd });
const ARM = { kind: 'arm' };
// Round the tower to its deck (the open slide's top, x -1.3, y 3.1, z -9).
const TOWER = path('round the tower', [[0, 2.5, 6, 3], [-6, 3.7, -4, 3], [-8.5, 3.7, -8.0, 2], [-7.5, 3.7, -9.0, 1.5]], 1);
const BACK = path('back round', [[8, 4.2, -6, 3], [-2, 4.2, -5, 3], [-6, 3.7, -4, 3], [-8.5, 3.7, -8.0, 2], [-7.5, 3.7, -9.0, 1.5]], 1);
const OPEN_X = [-1.3, -0.3, 0.9, 2.1, 3.3, 5.0], OPEN_Y = [3.10, 2.43, 1.73, 1.17, 0.71, 0.26];
const openBed = (x) => { if (x <= OPEN_X[0]) return OPEN_Y[0]; for (let i = 1; i < OPEN_X.length; i++) if (x <= OPEN_X[i]) return OPEN_Y[i - 1] + (OPEN_Y[i] - OPEN_Y[i - 1]) * (x - OPEN_X[i - 1]) / (OPEN_X[i] - OPEN_X[i - 1]); return 0.26; };

// Down the open slide nose first, one stick held (tilt, throttle), then a punch: at `lead` m before the slide's
// end (x 5.0; negative = past it), throttle `punch` for `punchS` s.
function ride({ name = 'ride', tilt = 0, thr = 0, lead = 1, punch = 0.8, punchS = 0.8 } = {}) {
  let pt = null, done = null;
  return { kind: 'sticks', name, ms: 9000, thumbs: (c) => {
    const x = c.s.p.x;
    if (pt == null && punch != null && x >= 5.0 - lead) pt = c.segT;
    if (done == null && (x >= 7.5 || (pt != null && c.segT > pt + punchS + 1.0))) done = c.segT;
    if (done != null || (c.segT > 2 && Math.hypot(c.s.v.x, c.s.v.z) < 0.05)) return { done: true };
    const t = pt != null && c.segT < pt + punchS ? punch : pt != null ? 0.42 : thr;
    return { rx: 0, ry: stickForAngle(tilt * Math.PI / 180), lx: 0, ly: thumbForThrottle(t) };
  } };
}
// From the deck: line up at speed v, height h over the bed at x0.
const lineUp = (v, h, x0, z = -9.0) => path('line up', [[-5.0, 3.1 + h + 0.3, z, Math.max(1, v)], [-1.6, 3.1 + h, z, v], [x0, openBed(x0) + h, z, v]], v);
const AFTER = { kind: 'sticks', name: 'after', ms: 1200, thumbs: (c) => ({ rx: 0, ry: 0, lx: 0, ly: c.altHold(1.5) }) };
const slides = (r) => r.angle.filter((a) => a.kind === 'slide');
const why = (r) => JSON.stringify(r.angle.filter((a) => a.kind !== 'link').map((a) => [a.t, a.kind, a.pts, a.note]));

test('the same slide twice in one run: SLIDE RIDE +60, then SLIDE RIDE AGAIN +0 (it was silent); the run pays once', async () => {
  const lap = (i) => [i === 1 ? TOWER : BACK, path('line up ' + i, [[-5.0, 3.6, -9.0, 2], [-1.6, 3.45, -9.0, 2.5], [-0.5, 2.75, -9.0, 2.5]], 2.5), ride({ name: 'ride ' + i, tilt: 14, lead: 0.8, punch: 0.8 })];
  const r = await fly(W, { segments: [ARM, ...lap(1), ...lap(2), AFTER] }, { maxS: 58, sampleEvery: 20, input: 'switches' });
  assert.equal(r.runs.length, 1);
  const pops = r.pops.filter((p) => /SLIDE/.test(p.name)).map((p) => p.name);
  assert.deepEqual(pops, ['SLIDE RIDE +60', 'SLIDE RIDE AGAIN +0'], why(r));
  assert.equal(r.runScore >= 60, true);
  assert.equal(slides(r).filter((a) => a.pts > 0).length, 1);
});

test('a skim of the deck edge at 2+ m/s onto the slide is a brush, not a hard hit: the ride pays and the flow is kept', async () => {
  // The sweep's flight 8 (v 2.08, h 0.05): it touched the deck at x -1.51 at 2.1 m/s, lost 0.1 m/s, and was refused 'crash'.
  const r = await fly(W, { segments: [ARM, TOWER, lineUp(2.08, 0.05, -0.09, -9.13), ride({ tilt: 4.3, thr: 0.31, lead: 0.35, punch: 0.84, punchS: 1.05 }), AFTER] }, { maxS: 50, sampleEvery: 20, input: 'switches' });
  const brush = r.angle.filter((a) => a.kind === 'brush');
  assert.ok(brush.length >= 1, why(r));
  assert.equal(r.angle.filter((a) => a.kind === 'reset' && /hard hit/.test(a.note)).length, 0, why(r));
  const paid = slides(r).filter((a) => a.pts > 0);
  assert.equal(paid.length, 1, why(r));
});

test('a punch-out right at the end of the slide is a ride-out; the stick held with no punch, off onto the floor, is SIT', async () => {
  // The sweep's flight 9 (punch 0.35 m past the end): SIT on the one sample at the latch's end, before 2026-12-17.
  const late = await fly(W, { segments: [ARM, TOWER, lineUp(2.66, 0.35, -0.28, -8.93), ride({ tilt: 26.2, thr: 0, lead: -0.35, punch: 0.77, punchS: 0.96 }), AFTER] }, { maxS: 50, sampleEvery: 20, input: 'switches' });
  assert.deepEqual(slides(late).filter((a) => a.pts > 0).map((a) => a.sub), ['ride'], why(late));
  for (const tilt of [0, 20]) {
    const held = await fly(W, { segments: [ARM, TOWER, lineUp(1.5, 0.3, -0.5), ride({ tilt, thr: 0, punch: null }), AFTER] }, { maxS: 50, sampleEvery: 20, input: 'switches' });
    assert.deepEqual(slides(held).filter((a) => a.pts > 0).map((a) => a.sub), ['sit'], 'tilt ' + tilt + ': ' + why(held));
  }
});
