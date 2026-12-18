// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// SLIDE DISARM on an Acro run, flown on every input: touch (the ARM tap),
// keys (Space), a radio in Easy mode (its arm switch) and a radio on its
// switches (owner 2026-12-18: "a radio switch, Easy mode's arm, and keyboard").
// The Air65 on the bf core in Node with the page's own rules
// (tools/angle_touch_pilot.mjs). Each flight is put on the slide's top, moving
// down it (the core's teleport: an Acro quad can't fly the pilot's paths,
// which steer by tilt), disarmed down the bed, re-armed on it, then punched
// out with the sticks centred. The rule itself is pinned in
// test_sim_acro_slide.mjs.
//
// Two sizes. By default (every push, CI's Node job): each slide, direction
// and kind of flight once, on the input FAST names (every input at least
// twice). The full sweep flies each on every input:
//   node --test tools/test_sim_acro_slide_inputs.mjs                 (fast)
//   SIM_SWEEP=1 node --test tools/test_sim_acro_slide_inputs.mjs     (full sweep)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, fly, thumbForThrottle } from './angle_touch_pilot.mjs';
import { ACRO_SLIDE_DISARM, ACRO_SLIDE_RIDE } from '../sim-angle-line.js';

const lerp = (tab, x) => {
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return tab[tab.length - 1][1];
};
const openBed = (x) => lerp([[-1.3, 3.10], [-0.3, 2.43], [0.9, 1.73], [2.1, 1.17], [3.3, 0.71], [5.0, 0.26]], x);
const tubeBed = (z) => lerp([[-7.8, 4.60], [-6.4, 3.79], [-3.8, 2.41], [-1.2, 1.25], [0.4, 0.67], [2.0, 0.24]], z);
// Each slide: its top, the way down (scene x, z), how far along it the quad is, where to re-arm (still on the
// bed, ~1 m before its end) and where the bed ends. A nose along (dx, dz) is yaw atan2(-dx, -dz).
const SLIDES = {
  open: { at: [-0.7, openBed(-0.7) + 0.04, -9.0], dir: [1, 0], along: (s) => s.p.x, rearm: 3.0, end: 5.0 },
  tube: { at: [-2.5, tubeBed(-7.2) + 0.04, -7.2], dir: [0, 1], along: (s) => s.p.z, rearm: 0.6, end: 2.0 },
};
const ARM = { kind: 'arm' };
const up = { kind: 'sticks', name: 'up off the pad', ms: 300, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: thumbForThrottle(0.55) }) };
function place(S, back) {
  const [dx, dz] = S.dir, yaw = Math.atan2(-dx, -dz) + (back ? Math.PI : 0);
  // Already moving down it (2 m/s along the bed's slope): not set down still, which Easy reads as a landing.
  const ahead = S.along({ p: { x: S.at[0] + dx, z: S.at[2] + dz } });
  const drop = (S === SLIDES.open ? openBed(ahead) : tubeBed(ahead)) - (S === SLIDES.open ? openBed(ahead - 1) : tubeBed(ahead - 1));
  const n = Math.hypot(1, drop);
  return { kind: 'place', at: S.at, yaw, vel: [2 * dx / n, 2 * drop / n, 2 * dz / n] };
}
const stopped = (c) => c.segT > 1.5 && Math.hypot(c.s.v.x, c.s.v.z) < 0.05;
// Down the bed, the throttle at the bottom, armed or not, to the point u along it.
const down = (S, u, arm) => ({ kind: 'sticks', name: 'down the bed', ms: 6000, thumbs: (c) => (S.along(c.s) >= u || stopped(c) ? { done: true } : { rx: 0, ry: 0, lx: 0, ly: -1, ...(arm == null ? {} : { arm }) }) });
const rearm = { kind: 'sticks', name: 're-armed on the bed, the throttle low', ms: 120, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: -1, arm: true }) };
const punch = { kind: 'sticks', name: 'punched out', ms: 700, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: thumbForThrottle(0.85) }) };
const hover = { kind: 'sticks', name: 'flying on', ms: 1200, thumbs: (c) => ({ rx: 0, ry: 0, lx: 0, ly: c.altHold(c.s.p.y + 0.3) }) };

const along0 = (S) => S.along({ p: { x: S.at[0], z: S.at[2] } });
const FLIGHTS = {
  // On it armed for 0.3 m, disarmed down it to S.rearm, re-armed there, ridden armed to near its end, out.
  disarm: (S, back) => [ARM, up, place(S, back), down(S, along0(S) + 0.3), down(S, S.rearm, false), rearm, down(S, S.end - 0.3), punch, hover],
  ride: (S, back) => [ARM, up, place(S, back), down(S, S.end - 0.3), punch, hover],
  // Slid off the end disarmed, re-armed once off it.
  offEnd: (S) => [ARM, up, place(S, false), down(S, along0(S) + 0.3), down(S, S.end + 0.4, false), rearm, punch, hover],
};
const INPUTS = ['touch', 'keys', 'radio-easy', 'switches'];
const FULL = process.env.SIM_SWEEP === '1';
// The fast set: [slide, flight, direction] on one input each; the switches have the tube (the promo's line).
const FAST = {
  'open disarm forward': 'touch', 'open disarm backward': 'keys', 'tube disarm forward': 'switches', 'tube disarm backward': 'radio-easy',
  'open ride': 'switches', 'tube ride': 'keys', 'open offEnd': 'radio-easy', 'tube offEnd': 'touch',
};
const inputsFor = (k) => (FULL ? INPUTS : [FAST[k]]);
test('the fast set flies every input at least twice', () => {
  for (const i of INPUTS) assert.ok(Object.values(FAST).filter((x) => x === i).length >= 2, i);
});
let W = null;
async function flyAcro(flight, slide, input, back = false) {
  W = W || await loadWorld('playground');
  const r = await fly(W, { segments: FLIGHTS[flight](SLIDES[slide], back) }, { maxS: 20, sampleEvery: 5, input, pageMode: 'acro', radioMode: 'acro' });
  r.slides = r.acro.filter((a) => a.kind === 'slide');
  r.paid = r.slides.filter((a) => a.pts > 0).map((a) => a.sub + ' +' + a.pts);
  return r;
}
const why = (r) => JSON.stringify({ slides: r.slides, pops: r.pops.map((p) => p.name), ev: r.events.filter((e) => /arm|disarm|crash|place|run/.test(e.kind)) });

for (const slide of Object.keys(SLIDES)) {
  for (const back of [false, true]) {
    const ins = inputsFor(`${slide} disarm ${back ? 'backward' : 'forward'}`);
    test(`SLIDE DISARM on the ${slide === 'open' ? 'open slide' : 'tube'}, ${back ? 'backward' : 'forward'}: +${ACRO_SLIDE_DISARM} on ${FULL ? 'every input' : ins[0]}, on the Acro board`, async () => {
      const got = {};
      for (const input of ins) {
        const r = await flyAcro('disarm', slide, input, back);
        assert.ok(r.runBegan && /\.acro\.p\d+\.a\d+$/.test(r.runBegan.key) && !r.runBegan.angle, input + ': an Acro run ' + JSON.stringify(r.runBegan));
        assert.ok(r.samples.some((s) => !s.armed && s.t > 1.5), input + ': disarmed on the bed');
        if (input === 'switches') assert.deepEqual(r.events.filter((e) => e.kind === 'arm' || e.kind === 'disarm'), [], 'on its switches, nothing of the page\'s own');
        got[input] = r.paid.join(' ') || why(r);
        if (r.paid.length) assert.ok(r.pops.some((p) => p.name === 'SLIDE DISARM +' + ACRO_SLIDE_DISARM), input + ': popped ' + why(r));
      }
      assert.deepEqual(got, Object.fromEntries(ins.map((i) => [i, 'disarm +' + ACRO_SLIDE_DISARM])));
    });
  }
  const rideIns = inputsFor(`${slide} ride`), offIns = inputsFor(`${slide} offEnd`);
  test(`a powered ride on the ${slide === 'open' ? 'open slide' : 'tube'}, no disarm: SLIDE RIDE +${ACRO_SLIDE_RIDE} on ${FULL ? 'every input' : rideIns[0]}`, async () => {
    const got = {};
    for (const input of rideIns) { const r = await flyAcro('ride', slide, input); got[input] = r.paid.join(' ') || why(r); }
    assert.deepEqual(got, Object.fromEntries(rideIns.map((i) => [i, 'ride +' + ACRO_SLIDE_RIDE])));
  });
  test(`slid off the end of the ${slide === 'open' ? 'open slide' : 'tube'} disarmed, re-armed off it: nothing, on ${FULL ? 'every input' : offIns[0]}`, async () => {
    const got = {};
    for (const input of offIns) {
      const r = await flyAcro('offEnd', slide, input);
      assert.ok(r.runBegan && /\.acro\.p\d+\.a\d+$/.test(r.runBegan.key) && !r.runBegan.angle, input + ': an Acro run ' + JSON.stringify(r.runBegan));
      // Refused for sliding off dead, not paid nothing for never reaching the bed.
      got[input] = r.paid.join(' ') || (r.slides.some((a) => /off the end disarmed/.test(a.note || '')) ? 'nothing' : why(r));
    }
    assert.deepEqual(got, Object.fromEntries(offIns.map((i) => [i, 'nothing'])));
  });
}
