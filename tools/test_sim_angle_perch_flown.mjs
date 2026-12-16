// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Perch on touch, flown (2026-12-14). Ryan on the phone (Playground, touch, Angle,
// Cruise, Air65) set down on a perch pad and got no PERCH pop: with the thumb near
// the hover a touch landing is no latch (the descent is under 0.7 m/s), and the quad
// glides on the pad at 0.3-0.5 m/s, where round 2's settle wanted 0.25 m/s; or it
// floats a few mm over the top. The rule now (sim-angle-line.js createPerch): settled
// under 0.3 m/s and 2 rad/s in the 5 cm band (ruled 2026-12-14), on a pad the quad has
// really touched (contactFlags bit 1) since its last flight. A hover pass in the band
// never touches, so it never pays. Cost of 0.3 m/s: a P3 hub sit with the thumb within
// 0.01 of the hover glides at 0.35-0.44 m/s and does not pay; 0.02 under pays.
//
// Flown on the bf wasm core in Node with the real touch sticks, Easy arm, the
// touchdown latch and createTricks, as the page runs them (tools/angle_touch_pilot.mjs,
// the round-4 harness trimmed): from the start pad over to the perch, down to 0.5 m
// over it, a final descent at 0.4 m/s, then the thumb d under the hover the pilot
// learnt (0.005; 0.02 on P3; 1 = right down, for Easy's disarm), right stick let go, for 3 s.
// The F1 and Tower pays rest on short box-contact bursts (about 0.15 s in all on the
// sit): red here after a sim-core release, check those bursts (cf bit 1 in r.samples)
// before the perch rule.
//   node --test tools/test_sim_angle_perch_flown.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYGROUND } from '../sim-playground.js';
import { loadWorld, fly, perchScript } from './angle_touch_pilot.mjs';

const W = await loadWorld('playground');
const perch = (prefix) => PLAYGROUND.perches.find((p) => p.name.startsWith(prefix));
const perchRows = (r) => r.angle.filter((a) => a.kind === 'perch');
const near = (p, s, m) => Math.hypot(s.x - p.x, s.z - p.z) < m;

for (const [prefix, d] of [['P3', 0.02], ['F1', 0.005], ['Tower top deck', 0.005]]) {
  test(`a touch landing on ${prefix} with the thumb ${d} under the hover pays PERCH (fresh pack)`, async () => {
    const p = perch(prefix);
    const r = await fly(W, perchScript(p, { d, vfin: 0.4 }), { maxS: 45 });
    assert.ok(r.runBegan && r.runBegan.ok, 'the run began');
    assert.deepEqual(r.events.filter((e) => /crash|disarm|timeout|refused|failed/.test(e.kind)), [], 'a clean flight');
    const sit = r.samples.filter((s) => near(p, s, 0.8) && s.clr <= 0.03);
    assert.ok(sit.some((s) => s.cf & 2), 'it touched the pad');
    const rows = perchRows(r);
    assert.equal(rows.length, 1, JSON.stringify(rows));
    assert.ok(!rows[0].refused && rows[0].pts > 0, JSON.stringify(rows[0]));
    assert.equal(rows[0].key, p.name);
  });
}

// The P3 hub sit with the thumb 0.005 under the hover glides over 0.3 m/s: refused not
// still when it leaves; on the pad, nothing paid (the cost of the 0.3 m/s ruling).
test('a P3 hub sit with the thumb 0.005 under the hover glides over 0.3 m/s and does not pay', async () => {
  const p = perch('P3');
  const r = await fly(W, perchScript(p, { d: 0.005, vfin: 0.4, sitMs: 3000 }), { maxS: 45 });
  assert.ok(r.runBegan && r.runBegan.ok, 'the run began');
  const sit = r.samples.filter((s) => near(p, s, 0.8) && s.clr <= 0.03);
  assert.ok(sit.some((s) => s.cf & 2), 'it touched the pad');
  assert.ok(sit.length * 0.004 >= 1, 'it sat in the band for 1 s and more');
  assert.equal(perchRows(r).filter((x) => !x.refused).length, 0, JSON.stringify(perchRows(r)));
});

// Easy's own disarm on the pad (thumb right down): the quad sits dead still, so it pays.
test('a Tower deck landing with the thumb down (Easy disarms on the pad) pays PERCH', async () => {
  const p = perch('Tower top deck');
  const r = await fly(W, perchScript(p, { d: 1, vfin: 0.4 }), { maxS: 45 });
  assert.ok(r.runBegan && r.runBegan.ok, 'the run began');
  assert.ok(r.events.some((e) => e.kind === 'disarm' && e.reason === 'landed'), 'Easy disarmed it on the pad');
  const rows = perchRows(r);
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.ok(!rows[0].refused && rows[0].pts > 0, JSON.stringify(rows[0]));
});

// A pass 2 cm over the P3 hub (the band is 5 cm), never touching: round 2 paid the
// slow one (0.2 m/s) as a perch; neither pays now, nor writes a row.
for (const v of [0.4, 0.2]) {
  test(`a hover pass 2 cm over the P3 hub at ${v} m/s does not pay`, async () => {
    const p = perch('P3');
    const H = Math.max(p.top + 1.0, 2.0), y = p.top + 0.01 + 0.02;   // hullBelow 0.01 m: clearance 0.02 m
    const r = await fly(W, { segments: [
      { kind: 'arm' },
      { kind: 'path', name: 'approach', wps: [[0, Math.min(H, 3), 9, 3], [p.x * 0.5, H, (p.z + 9) * 0.5, 3], [p.x, H, p.z + 1.5, 2], [p.x, y + 0.3, p.z + 1.2, 0.8], [p.x, y, p.z + 0.8, v]], vEnd: v },
      { kind: 'path', name: 'pass', wps: [[p.x, y, p.z + 0.3, v], [p.x, y, p.z, v], [p.x, y, p.z - 0.3, v], [p.x, y, p.z - 0.8, v], [p.x, y + 0.5, p.z - 1.5, 1]], vEnd: 1 },
    ] }, { maxS: 45 });
    assert.ok(r.runBegan && r.runBegan.ok, 'the run began');
    const over = r.samples.filter((s) => near(p, s, 0.4));
    // The flight is the case: >= 0.5 s in the band over the hub, never a box contact there.
    assert.ok(over.filter((s) => s.clr <= 0.03).length * 0.004 >= 0.5, 'in the band over the hub for 0.5 s');
    assert.ok(over.every((s) => !(s.cf & 2)), 'never touched');
    // The 0.2 m/s pass is slow enough to settle, so only the missing touch refuses it; 0.4 is too fast as well.
    assert.ok(Math.max(...over.map((s) => s.speed)) < (v === 0.2 ? 0.3 : 0.5), 'the speed of its case');
    assert.deepEqual(perchRows(r), []);
  });
}

// Informational: the same landings on a sagged pack (about 3.47 V at the sit).
test('a sagged pack (soc 0.2, ~3.47 V): logged, not asserted', async () => {
  for (const prefix of ['P3', 'F1', 'Tower top deck']) {
    const p = perch(prefix);
    const r = await fly(W, perchScript(p, { d: 0.005, vfin: 0.4 }), { maxS: 45, battery: { soc: 0.2, vbatFiltered: 3.6 } });
    const sit = r.samples.find((s) => near(p, s, 0.8) && s.clr <= 0.03);
    const row = perchRows(r)[0];
    console.log(`# sag ${prefix}: ${sit ? sit.battV.toFixed(2) + ' V' : 'no sit'}, ` + (row ? (row.refused ? 'refused ' + row.note : 'PERCH +' + row.pts) : 'no row'));
  }
});
