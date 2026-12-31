// The Trick Trainer's judge (sim-trick-judge.js) against the trick detector:
// each Matty Flip, Half Matty and Anti Matty called passes it, and no try
// passes it without a call. On the frozen clips, on the pilot's own flights
// where they are (tools/private_files.mjs), and on scripted flights, a miss
// each, for the lines. Node only.
//   node --test tools/test_sim_trick_judge.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MATTY, ANTI, HALF_MATTY } from '../sim-tricks.js';
import { createJudge, JUDGED, missLine, passHint, SPEAK } from '../sim-trick-judge.js';
import { disagree, judgeLog, readFlight } from './replay_trick_judge.mjs';
import { hasPrivate, privateFile } from './private_files.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const xyz = (x, y, z) => ({ x, y, z });
const boxesOf = (c) => ({ colliders: c.boxes.map((b) => ({ min: xyz(b[0], b[1], b[2]), max: xyz(b[3], b[4], b[5]) })), gaps: null });

// Clips cut round one moment: a call near either end may lack what led to it, so whole ones only.
const FILES = ['acro-20261223', 'acro-20261223b', 'acro-20261223c', 'acro-20261223e', 'acro-20261223f', 'acro-20261228', 'acro-20261228b', 'tricklab-20261223', 'tricklab-20261224', 'tricklab-20261224b'];
for (const f of FILES) {
  test('the judge and the detector agree on ' + f, () => {
    const name = here('./fixtures/' + f + (f.startsWith('tricklab') ? '.reps' : '.clips') + '.json.gz');
    let calls = 0;
    for (const c of readFlight(name).clips) {
      const got = judgeLog({ events: [], ...c }, boxesOf(c));
      calls += got.calls.filter((x) => JUDGED[x.id]).length;
      assert.deepEqual(disagree(got), [], c.name);
      // On another trick's good rep: never a miss, at most the other's name.
      if (c.good && !Object.values(JUDGED).some((j) => j.name === c.trick)) for (const k in got.by) assert.deepEqual(got.by[k].said.filter((s) => s.kind === 'miss').map((s) => s.line), [], c.name + ' as ' + k);
    }
    if (/1223b|1223e|1228$|1224b/.test(f)) assert.ok(calls >= 3, 'calls: ' + calls);
  });
}

test('the pilot\'s own flights, here only: every call passes, no try passes uncalled', { skip: !hasPrivate() && 'no private folder', timeout: 300000 }, async () => {
  const dir = privateFile('flights'), size = (f) => statSync(join(dir, f)).size;
  const files = readdirSync(dir).sort((a, b) => size(b) - size(a)), lanes = Array.from({ length: 6 }, () => ({ n: 0, f: [] }));
  for (const f of files) { const l = lanes.reduce((m, x) => (x.n < m.n ? x : m)); l.n += size(f); l.f.push(join(dir, f)); }
  const run = (l) => new Promise((ok, no) => { execFile(process.execPath, [here('./replay_trick_judge.mjs'), '--check', ...l.f], { maxBuffer: 1 << 24 }, (e, out) => (e ? no(e) : ok(out.trim().split('\n')))); });
  const sum = { calls: 0, tries: 0 }, apart = [];
  for (const out of await Promise.all(lanes.filter((l) => l.f.length).map(run))) {
    const t = JSON.parse(out.pop());
    sum.calls += t.calls; sum.tries += t.tries; apart.push(...out);
  }
  assert.deepEqual(apart, []);
  assert.ok(sum.calls >= 60, 'calls: ' + sum.calls);
});

// A scripted flight on boxes of its own. Phases of { s, by: [dx, dy, dz],
// pitch, roll, yaw (degrees in all), hit }: moved and turned evenly.
const RAD = Math.PI / 180, BAR = [0, -2, 2, 0.4, 2, 2.2];
function flight(boxes, start, phases) {
  const B = new Float64Array(boxes.flat()), g = { B, n: boxes.length, nA: boxes.length, tree: null, seq: 0, out: [], inp: {} };
  let f = [1, 0, 0], l = [0, 1, 0], u = [0, 0, 1], p = start.slice(), t = 1;
  const mix = (a, b, w) => { const c = Math.cos(w), s = Math.sin(w); return [a.map((v, i) => v * c + b[i] * s), b.map((v, i) => v * c - a[i] * s)]; };
  const rows = [];
  for (const h of phases) {
    const N = Math.round(h.s / 0.004);
    for (let i = 0; i < N; i++) {
      const dp = (h.pitch || 0) * RAD / N, dr = (h.roll || 0) * RAD / N, dy = (h.yaw || 0) * RAD / N, by = h.by || [0, 0, 0];
      [u, f] = mix(u, f, dp); [l, u] = mix(l, u, dr); [f, l] = mix(f, l, dy);
      p = p.map((v, k) => v + by[k] / N); t += 0.004;
      const v = by.map((x) => x / h.s);
      rows.push({ t, x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], fx: f[0], fy: f[1], fz: f[2], ux: u[0], uy: u[1], uz: u[2], dp, dr, dy, contact: h.hit && i === 0 ? 1 : 0, slam: 0 });
    }
  }
  return { g, rows };
}
function said(id, boxes, start, phases, calls = {}, target = null) {
  const tries = [], j = createJudge({ onTry: (t) => tries.push(t) }), { g, rows } = flight(boxes, start, phases), out = [];
  j.pick(id, target);
  rows.forEach((r, i) => { g.inp = r; const e = j.step(g, calls[i] || []); if (e) out.push(e); });
  const e = j.end('disarm');
  if (e) out.push(e);
  return { out, lines: out.map((x) => x.line), tries };
}
const IN = { s: 0.5, by: [2, 0, 0] }, REST = { s: 4.5, by: [0, 0, 0] };
// Over the bar with a flip of deg, down in front of it, and back under by back m in s seconds.
const matty = (deg, o = {}) => [IN, { s: o.turnS || 0.5, by: [o.on || 1.4, 0, 0.2], pitch: o.way === -1 ? -deg : deg, roll: o.roll || 0 }, { s: 0.4, by: [0, 0, o.down ?? -2.4] }, ...(o.wait ? [{ s: o.wait }] : []), { s: o.s || 0.6, by: [o.back ?? -2.4, 0, 0], hit: o.hit }, REST];
const START = [-2, 0, 3.2];

test('Matty Flip, scripted: a clean one passes, and each miss gets its own line', () => {
  const run = (deg, o) => said('matty', [BAR], START, matty(deg, o));
  const ok = run(330);
  assert.deepEqual([ok.lines, ok.tries.map((t) => [t.end, t.fail])], [[], [['pass', []]]]);
  // Leaned forward well before it, as in fast flight, a flip comes upright sooner.
  assert.match(said('matty', [BAR], START, [{ s: 0.5, pitch: 55 }, { s: 2 }, ...matty(240)]).lines[0] || '', /^Flipped 2[34]\d°, needs 250°$/);
  assert.match(run(275).lines[0] || '', /^Tilted 8\d° going back under, limit 70°$/);
  assert.match(run(330, { back: -0.6 }).lines[0] || '', /^Came back under 0\.\d m short$/);
  assert.match(run(330, { roll: 75 }).lines[0] || '', /^Twisted 7\d° in the flip, limit 60°$/);
  assert.match(run(330, { roll: 95 }).lines[0] || '', /^Twisted 9\d° in the flip, limit 60°$/);
  assert.deepEqual(run(330, { hit: true }).lines, ['Hit something 1.0 m short of getting back under']);
  assert.match(run(330, { down: -1.35 }).lines[0], /^Came back 0\.\d m too high to get under it$/);
  assert.match(run(330, { wait: 1.9, s: 1.2 }).lines[0], /^Took 3\.\d s to get back under, limit 3 s$/);
});

test('Anti Matty, scripted: past level, overflipped, too slow, a touch', () => {
  // It flips back over the bar, and round until the nose leans back past level.
  const run = (deg, o) => said('antimatty', [BAR], START, matty(deg, { way: -1, ...o }));
  const ok = run(390);
  assert.deepEqual([ok.lines, ok.tries.map((t) => [t.end, t.fail])], [[], [['pass', []]]], 'a clean one');
  assert.match(run(366).lines[0] || '', /^Only \d° past level, needs 15°$/);
  assert.match(run(390, { s: 2.2 }).lines[0] || '', /^Backed out at 1\.\d m\/s, needs 1\.5$/);
  assert.match(run(430).lines[0] || '', /^Overflipped 7\d°, limit 65°$/);
  assert.match(run(390, { roll: 75 }).lines[0] || '', /^Twisted 7\d° in the flip, limit 60°$/);
  assert.match(run(390, { hit: true }).lines[0] || '', /^Hit something 1\.0 m short of getting back under$/);
});

test('Half Matty, scripted: roll, push, ceiling, nose first', () => {
  // Toward the bar and under it, upside down by a roll, then pushed forward round to upright and on, backwards.
  const run = (roll, push, o = {}) => said('halfmatty', [o.box || BAR], [-3, 0, 1.2], [{ s: 0.4, by: [1.2, 0, 0] }, { s: 0.3, by: [0.9, 0, 0], roll }, { s: 0.35, by: [0.7, 0, -0.4], pitch: push }, { s: 0.3, by: o.on || [1, 0, 0], hit: o.hit }, REST]);
  const ok = run(180, 170);
  assert.deepEqual([ok.lines, ok.tries.map((t) => [t.end, t.fail])], [[], [['pass', []]]], 'a clean one');
  assert.match(run(125, 170).lines[0] || '', /^Rolled 12\d°, needs 135°$/);
  assert.match(run(180, 118).lines[0] || '', /^Pushed 11\d° forward, needs 135°$/);
  assert.match(run(180, 95).lines[0] || '', /^Pushed 9\d° forward, needs 135°$/);
  assert.deepEqual(run(180, 170, { hit: true }).lines, ['Hit something before you got back under']);
  assert.deepEqual(run(180, 170, { box: [-20, -20, 2, 20, 20, 2.2] }).lines, ['That is a ceiling, use something you can fly over']);
});

// Found on the pilot's deliberate misses of 2026-12-31.
test('a flip done before the object, one that leans back only after its call, and touches upside down', () => {
  // Round in front of the bar, then over it: no trick, for either flip.
  const early = (way) => [{ s: 0.5, by: [1.2, 0, 0] }, { s: 0.5, by: [0.2, 0, 0.2], pitch: way * (way < 0 ? 390 : 330) }, { s: 0.6, by: [1.8, 0, 0] }, { s: 0.4, by: [0, 0, -2.4] }, { s: 0.6, by: [-2.4, 0, 0] }, REST];
  for (const [id, way] of [['matty', 1], ['antimatty', -1]]) assert.match(said(id, [BAR], START, early(way)).lines[0] || '', /^Finished the flip 0\.\d s before you were over it, fly further first$/, id);
  // A back flip to level, called; leaned back after that, and out under the bar.
  const flat = [IN, { s: 0.5, by: [1.4, 0, 0.2], pitch: -368 }, { s: 0.4, by: [0, 0, -2.4] }, { s: 0.3, pitch: -22 }, { s: 0.6, by: [-2.4, 0, 0] }, REST], call = { [Math.round(1.3 / 0.004)]: [{ id: 'flip', name: 'Back Flip' }] };
  assert.deepEqual(said('antimatty', [BAR], START, flat).tries.map((t) => t.fail), [[]], 'nothing called: it still counts');
  assert.match(said('antimatty', [BAR], START, flat, call).lines[0] || '', /^Back Flip\. For an Anti Matty: only \d° past level, needs 15°$/);
  // Overflipped, and nowhere near the bar after it: the flip is the fault said.
  assert.match(said('antimatty', [BAR], START, [IN, { s: 0.5, by: [1.4, 0, 0.2], pitch: -440 }, { s: 0.8, by: [6, 0, 4] }, REST]).lines[0] || '', /^Overflipped 80°, limit 65°$/);
  // Into the ground upside down, then a tumble: the roll and the push up to the touch, and no try after it.
  const down = (roll) => said('halfmatty', [BAR], [-3, 0, 1.2], [{ s: 0.4, by: [1.2, 0, 0] }, { s: 0.3, by: [0.9, 0, 0], roll }, { s: 0.3, by: [0.5, 0, -0.9], pitch: 70 }, { s: 0.3, pitch: -200, roll: 120, hit: true }, { s: 0.4, pitch: 250 }, REST]);
  assert.match(down(180).lines.join('|'), /^Hit something [67]\d° into the push, needs 135°$/);
  assert.equal(down(180).tries.length, 1);
  assert.match(down(125).lines[0] || '', /^Rolled 12\d°, needs 135°$/);
});

test('the line is true of the flight: a brake, a second visit, two bars, a flip already spent, a far hit, a long rest', () => {
  const flipCall = (s, name) => ({ [Math.round(s / 0.004)]: [{ id: 'flip', name }] });
  // Level after the flip, called, then a hard brake far off: no overflip.
  assert.deepEqual(said('antimatty', [BAR], START, [IN, { s: 0.5, by: [1.4, 0, 0.2], pitch: -360 }, { s: 0.8, by: [6, 0, 2] }, { s: 0.3, pitch: -70 }, { s: 0.3, pitch: 70 }, REST], flipCall(1.2, 'Back Flip')).lines, []);
  // Over it in the flip and once more after it.
  assert.deepEqual(said('matty', [BAR], START, [{ s: 0.5, by: [2, 0, 0] }, { s: 0.5, by: [1, 0, 0], pitch: 330 }, { s: 0.4, by: [-0.9, 0, 0] }, { s: 0.4, by: [1.2, 0, 0] }, { s: 0.4, by: [0, 0, -2.4] }, { s: 0.6, by: [-2.4, 0, 0] }, REST]).lines, ['Went back over it after the flip, drop and back out under it']);
  // Flipped over one bar, back out under the next.
  const two = [BAR, [4, -2, 2, 5, 2, 2.2]];
  assert.match(said('matty', two, START, [IN, { s: 0.5, by: [1.4, 0, 0.2], pitch: 330 }, { s: 0.3, by: [3.4, 0, 0] }, { s: 0.4, by: [-0.1, 0, -2.4] }, { s: 0.3, by: [-0.5, 0, 0] }, REST]).lines[0] || '', /^Finished the flip \d\.\d s before you were over it, fly further first$/);
  assert.deepEqual(said('matty', [BAR], START, matty(330), flipCall(1.2, 'Front Flip')).lines, ['Front Flip. For a Matty Flip: flew on after the flip, back out under it sooner']);
  // Close to it, away again, and into something there.
  assert.deepEqual(said('matty', [BAR], START, [IN, { s: 0.5, by: [1.4, 0, 0.2], pitch: 330 }, { s: 0.4, by: [0, 0, -2.4] }, { s: 0.4, by: [-0.75, 0, 0] }, { s: 0.6, by: [4, 0, 0] }, { s: 0.1, hit: true }, REST]).lines, ['Hit something before you got back under']);
  // The same miss again after any rest: said again.
  const miss = matty(330, { back: -0.6 }).slice(0, -1);
  for (const s of [14, 15, 15.5, 16, 17]) assert.equal(said('matty', [BAR], START, [...miss, { s, by: [-2.8, 0, 2.2] }, ...miss, REST]).lines.length, 2, s + ' s');
});

test('a call stands beside the line: a plain name joins it, another trick replaces it, the trick itself is clean', () => {
  const at = Math.round(1.1 / 0.004), miss = matty(330, { back: -0.6 });
  assert.match(said('matty', [BAR], START, miss, { [at]: [{ id: 'flip', name: 'Front Flip' }] }).lines[0], /^Front Flip\. For a Matty Flip: came back under 0\.\d m short$/);
  assert.deepEqual(said('matty', [BAR], START, miss, { [at]: [{ id: 'powerloop', name: 'Powerloop' }] }).out, [{ kind: 'other', name: 'Powerloop', line: 'That was a Powerloop' }]);
  assert.deepEqual(said('matty', [BAR], START, matty(330), { [at + 200]: [{ id: 'matty', name: 'Matty Flip' }] }).out, [{ kind: 'clean' }]);
});

test('silence: no flip, a flip far from the object, and straight into another', () => {
  assert.deepEqual(said('matty', [BAR], START, matty(330, { on: 9, back: 0 })).lines, []);
  assert.deepEqual(said('matty', [BAR], START, matty(90)).lines, []);
  assert.deepEqual(said('matty', [BAR], START, [...matty(330, { back: -0.6 }).slice(0, -1), { s: 0.5, by: [0, 0, 1], pitch: 330 }, REST]).tries.filter((t) => t.said).length, 0);
});

test('three passes over the picked object with no flip: the hint, once', () => {
  const lap = [{ s: 1, by: [4, 0, 0] }, { s: 2, by: [0, 0, 0] }, { s: 1, by: [-4, 0, 0] }, { s: 2, by: [0, 0, 0] }];
  assert.deepEqual(said('matty', [BAR], START, [...lap, ...lap], {}, [BAR]).out, [{ kind: 'hint', line: passHint('matty') }]);
  assert.deepEqual(said('matty', [BAR], START, [...lap, ...lap]).out, [], 'no object picked');
});

test('the lines say the detector\'s limits, a just-missed number never reads as a pass, and nothing internal shows', () => {
  const D = 180 / Math.PI, x = { late: 0.8, early: 0.02, turn: MATTY.lo - 1e-4, lean: ANTI.over - 1e-4, roll: HALF_MATTY.rollLo - 1e-4, cross: 1, pitch: HALF_MATTY.lo - 1e-4, side: MATTY.side + 1e-4, short: 0.7, high: 0.4, back: 1.49, wait: 3.01, tilt: 1.4 };
  assert.equal(missLine('matty', 'turnlo', x), 'Flipped ' + (Math.round(MATTY.lo * D) - 1) + '°, needs ' + Math.round(MATTY.lo * D) + '°');
  assert.equal(missLine('matty', 'side', x), 'Twisted 61° in the flip, limit 60°');
  assert.equal(missLine('antimatty', 'slow', x), 'Backed out at 1.4 m/s, needs 1.5');
  assert.equal(missLine('matty', 'took', x), 'Took 3.1 s to get back under, limit 3 s');
  const both = ['side', 'touch', 'tilt', 'nose', 'took', 'under'], flip = [...both, 'late', 'early', 'on', 'turnlo', 'turnhi'];
  const FAILS = { matty: flip, antimatty: [...flip, 'leanlo', 'leanhi', 'slow'], halfmatty: [...both, 'rolllo', 'rollhi', 'cross', 'pitchlo', 'pitchhi', 'roof'] };
  for (const id in JUDGED) for (const f of FAILS[id]) {
    const line = missLine(id, f, x);
    assert.ok(line.length > 10 && line.length < 80, id + ' ' + f + ': ' + line);
    assert.doesNotMatch(line, /undefined|NaN|Infinity|halfmatty|antimatty|\bbox\b|verdict|spell|tumble/i);
  }
  assert.ok(SPEAK.turnLo < MATTY.lo && SPEAK.turnHi > MATTY.hi && SPEAK.rollLo < HALF_MATTY.rollLo && SPEAK.rollHi > HALF_MATTY.rollHi);
});
