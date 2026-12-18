// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Angle scoring matrix: every Angle element flown on every input, the same
// flight on each (tools/angle_touch_pilot.mjs: the Air65 on the bf core in
// Node, the page's own rules). Asserted by tools/test_sim_angle_inputs.mjs;
// run here, it prints the table:
//   node tools/angle_input_matrix.mjs [flight ...] [--rows]
// Then each input's run starts (RUN_STARTS): when the next 60 s run begins and
// on which pack; and each element with no run live (FREE: called, no points).
import { fileURLToPath } from 'node:url';
import { loadWorld, fly, INPUTS, thumbForThrottle, stickForAngle, stickForYawRate } from './angle_touch_pilot.mjs';
export { INPUTS };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const lerp = (tab, x) => {
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return tab[tab.length - 1][1];
};
// The beds' tops, metres: the open slide along x (z -9.0), the tube's floor along z (x -2.5).
const openBed = (x) => lerp([[-1.3, 3.10], [-0.3, 2.43], [0.9, 1.73], [2.1, 1.17], [3.3, 0.71], [5.0, 0.26]], x);
const tubeBed = (z) => lerp([[-7.8, 4.60], [-6.4, 3.79], [-3.8, 2.41], [-1.2, 1.25], [0.4, 0.67], [2.0, 0.24]], z);

const ARM = { kind: 'arm' };
const path = (name, wps, vEnd) => ({ kind: 'path', name, wps, vEnd });
const land = (name, [x, y, z]) => ({ kind: 'path', name, wps: [[x, y + 0.5, z, 1.2], [x, y + 0.01, z, 0.4]], vEnd: 0.4, land: true });
const hold = (name, ms, y) => ({ kind: 'sticks', name, ms, thumbs: (c) => ({ rx: 0, ry: 0, lx: 0, ly: c.altHold(y) }) });
const idle = (name, ms) => ({ kind: 'sticks', name, ms, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: -1 }) });
// The input's own disarm (the ARM tap, Space, the arm switch).
const off = (name, ms) => ({ kind: 'sticks', name, ms, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: -1, arm: false }) });
// One lap of a pole, the nose on it.
function orbit(name, { cx, cz, R, om, y, laps }) {
  let prev = null, swept = 0;
  return { kind: 'sticks', name, ms: 20000, thumbs: ({ s, segT, altHold }) => {
    const dx = s.p.x - cx, dz = s.p.z - cz, r = Math.hypot(dx, dz) || 1e-6, ang = Math.atan2(dz, dx), still = segT < 0.9;
    if (!still) { if (prev != null) swept += wrap(ang - prev); prev = ang; }
    if (Math.abs(swept) >= laps * 2 * Math.PI) return { done: true };
    const ux = dx / r, uz = dz / r, tx = -uz * Math.sign(om), tz = ux * Math.sign(om), vT = still ? 0 : Math.abs(om) * R, sp = 0.2 * Math.hypot(s.v.x, s.v.z);
    const ax = -ux * vT * vT / R + 3.5 * (tx * vT - ux * 2 * (r - R) - s.v.x) + sp * s.v.x;
    const az = -uz * vT * vT / R + 3.5 * (tz * vT - uz * 2 * (r - R) - s.v.z) + sp * s.v.z;
    const lim = 55 * Math.PI / 180, sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
    const tp = clamp(Math.atan2(-ax * sy - az * cy, 9.81), -lim, lim), tr = clamp(Math.atan2(ax * cy - az * sy, 9.81), -lim, lim);
    const w = clamp(6 * wrap(Math.atan2(ux, uz) - s.yaw) - (still ? 0 : om), -6.5, 6.5);
    return { rx: stickForAngle(tr), ry: stickForAngle(tp), lx: -stickForYawRate(w), ly: altHold(y, 2.5) };
  } };
}

// Over each slide's top, then set down on its first bed.
const TO_OPEN = [ARM, path('round the tower', [[0, 2.5, 6, 3], [-6, 3.7, -4, 3], [-8.5, 3.7, -8.0, 2], [-7.5, 3.7, -9.0, 1.5]], 0.6),
  path('through the tower to over the bed', [[-4.5, 3.6, -9.0, 2], [-1.8, 3.5, -9.0, 1.0], [-0.9, 3.45, -9.0, 0.5]], 0.2)];
const TO_TUBE = [ARM, path('climb, round to the north', [[2.5, 3, 6, 3], [3, 5.2, -4, 3], [2, 5.2, -12.5, 2.5], [-2.5, 5.2, -12.8, 2]], 1),
  path('face south', [[-2.5, 5.15, -11.4, 1]], 0.6),
  path('through the 4.6 m level to over the trough', [[-2.5, 5.1, -9.6, 1.2], [-2.5, 5.0, -7.9, 0.6], [-2.5, 4.9, -7.35, 0.3]], 0.2)];
const FLY_TUBE = [...TO_TUBE.slice(0, 3), path('through the 4.6 m level', [[-2.5, 5.1, -9.6, 1.5], [-2.5, 4.95, -8.2, 1.5]], 1.5)];
const SLIDES = {
  // quick: down on it with no hover over it first (time flown over the bed counts to the ride's armed share).
  open: { to: TO_OPEN, quick: [...TO_OPEN.slice(0, 2), path('through the tower', [[-4.5, 3.6, -9.0, 2], [-1.8, 3.5, -9.0, 1.5]], 1.2)], on: [-0.9, openBed(-0.9), -9.0], along: (s) => s.p.x, out: 4.0, off: path('off the end', [[5.5, 0.9, -9.0, 2.5], [7.5, 1.4, -8.0, 2.5], [9, 1.5, -7, 2]], 1.5),
    down: [-1.0, -0.3, 0.3, 0.9, 1.5, 2.1, 2.7, 3.3, 4.1, 5.0].map((x) => [x, openBed(x) + 0.3, -9.0, 4]) },
  tube: { to: TO_TUBE, on: [-2.5, tubeBed(-7.35), -7.35], along: (s) => s.p.z, out: 1.0, off: path('off the end', [[-2.5, 0.9, 2.6, 2.5], [-2.5, 1.4, 4.5, 2.5], [-1, 1.5, 6, 2]], 1.5),
    down: [-7.6, -7.0, -6.4, -5.5, -4.6, -3.8, -3.0, -2.2, -1.2, -0.4, 0.4, 1.2, 2.0].map((z) => [-2.5, tubeBed(z) + 0.33, z, 2.5]) },
};
const stopped = (c, s) => c.segT > 1.5 && Math.hypot(s.v.x, s.v.z) < 0.05;
// Down the bed, the throttle t (0: the bottom) until its end.
const ride = (S, t, arm) => ({ kind: 'sticks', name: 'down the slide', ms: 9000, thumbs: (c) => (S.along(c.s) >= S.out || stopped(c, c.s) ? { done: true, ...(arm == null ? {} : { arm: true }) } : { rx: 0, ry: 0, lx: 0, ly: t ? thumbForThrottle(t) : -1, ...(arm == null ? {} : { arm }) }) });
const REARM = { kind: 'sticks', name: 'armed again, the throttle low', ms: 250, thumbs: () => ({ rx: 0, ry: 0, lx: 0, ly: -1 }) };

const CULVERT = [0, 1.04, -0.1];
const TO_CULVERT = [ARM, path('to the culvert roof', [[0, 1.8, 7, 2.5], [0, 1.7, 2, 1.5], [0, 1.55, -0.1, 0.5]], 0.2), land('down on it', CULVERT)];

const TO_LAWN = [ARM, path('the arch and the culvert', [[0.3, 0.6, 8.5, 3], [0.3, 0.6, 6.5, 3], [0, 0.52, 3, 3], [0, 0.52, 0, 3], [0, 0.6, -3, 2]], 1), land('down on the grass', [0, 0, -5])];

// The columns: each input, and the radio with its switches on from a page that
// loaded with its angle switch down (then up to fly): the page's own mode is Acro.
export const COLUMNS = { touch: ['touch'], keys: ['keys'], 'radio-easy': ['radio-easy'], switches: ['switches'], 'switches, loaded in Acro': ['switches', { pageMode: 'acro' }] };

export const FLIGHTS = {
  'slide ride, idle (open)': { kind: 'slide', segs: () => [...SLIDES.open.to, land('down on the bed', SLIDES.open.on), ride(SLIDES.open, 0), SLIDES.open.off] },
  'slide ride, idle (tube)': { kind: 'slide', segs: () => [...SLIDES.tube.to, land('down in the trough', SLIDES.tube.on), ride(SLIDES.tube, 0), SLIDES.tube.off] },
  'slide ride, throttle 0.15 (open)': { kind: 'slide', segs: () => [...SLIDES.open.to, land('down on the bed', SLIDES.open.on), ride(SLIDES.open, 0.15), SLIDES.open.off] },
  'flown down (open)': { kind: 'slide', segs: () => [...SLIDES.open.to, path('down it', SLIDES.open.down, 4), path('out', [[7.5, 1.0, -9.0, 3.5], [10, 1.2, -8.8, 2]], 1), hold('hold', 500, 1.2)] },
  'flown down (tube, a Gap)': { kind: 'thread', segs: () => [...FLY_TUBE, path('down it', SLIDES.tube.down, 2.5), path('out', [[-2.5, 0.8, 5, 3], [0, 1.4, 6, 2]], 1), hold('hold', 500, 1.4)] },
  'slide disarm (open)': { kind: 'slide', segs: () => [...SLIDES.open.quick, land('down on the bed', SLIDES.open.on), ride(SLIDES.open, 0, false), REARM, SLIDES.open.off] },
  'slide disarm (tube)': { kind: 'slide', segs: () => [...SLIDES.tube.to, land('down in the trough', SLIDES.tube.on), ride(SLIDES.tube, 0, false), REARM, SLIDES.tube.off] },
  'perch, throttle down, off again': { kind: 'perch', segs: () => [...TO_CULVERT, idle('sit', 1200), ARM, hold('up', 1200, 1.9)] },
  'perch, disarm, off again': { kind: 'perch', segs: () => [...TO_CULVERT, idle('settle', 900), off('disarm', 600), ARM, hold('up', 1200, 1.9)] },
  'flow over a landing, throttle down': { kind: 'flow', segs: () => [...TO_LAWN, idle('sit', 1500), ARM, hold('up', 1200, 1.2)] },
  'flow over a landing, disarm': { kind: 'flow', segs: () => [...TO_LAWN, idle('settle', 400), off('disarm', 600), ARM, hold('up', 1200, 1.2)] },
  'gap': { kind: 'thread', segs: () => [ARM, path('the arch and the culvert', [[0.3, 0.6, 8.5, 3], [0.3, 0.6, 6.5, 3], [0, 0.52, 3, 3], [0, 0.52, 0, 3], [0, 0.6, -3, 3]], 2), hold('hold', 1200, 1.2)] },
  'under': { kind: 'under', segs: () => [ARM, path('across under the bridge deck', [[-6, 2, 4, 3], [-14, 1.8, -3, 3], [-16, 1.2, -6.5, 3], [-16, 1.15, -8, 3], [-16, 1.15, -10, 3], [-16, 1.2, -12, 3]], 1.5), hold('hold', 1500, 1.4)] },
  'close pass': { kind: 'skim', segs: () => [ARM, path('to the hedge', [[0, 1.5, 4, 4], [9, 1.2, -8, 4], [10, 0.7, -13.6, 3]], 2), path('along the hedge', [[8, 0.6, -14.6, 4], [4, 0.6, -14.65, 4.5], [0, 0.6, -14.65, 4.5], [-5, 0.6, -14.65, 4.5], [-8, 1, -13, 3]], 2), hold('hold', 1500, 1.4)] },
  'orbit': { kind: 'orbit', segs: () => [ARM, path('to the flower stem', [[-2, 1.5, 9, 3], [-5, 1.4, 4, 3], [-7, 1.3, 0.8, 1.5]], 0.6), orbit('round it', { cx: -8, cz: 0.8, R: 1.0, om: 1.85, y: 1.3, laps: 1.2 }), hold('hold', 3500, 1.3)] },
  'yaw spin': { kind: 'yawspin', segs: () => [ARM, hold('up', 1000, 1.4), { kind: 'sticks', name: 'spin', ms: 1500, thumbs: (c) => ({ rx: 0, ry: 0, lx: 1, ly: c.altHold(1.4) }) }, hold('hold', 1500, 1.4)] },
};
// The columns for the run starts: a radio with an arm switch alone too (the
// page's button holds its flight mode), the owner's own set-up.
export const START_COLUMNS = { ...COLUMNS, 'switches, arm only': ['switches', { angleSwitch: false }] };
delete START_COLUMNS['switches, loaded in Acro'];
const mode = (m) => ({ kind: 'sticks', name: 'mode ' + m, ms: 40, thumbs: (c) => ({ rx: 0, ry: 0, lx: 0, ly: c.altHold(1.2), mode: m }) });
const LAWN = land('down on the grass', [0, 0, 6]);
const OVER_LAWN = path('over the grass', [[0, 1.4, 8, 1.5], [0, 1, 6, 0.6]], 0.2);
export const RUN_STARTS = {
  'takeoff': () => [ARM, hold('up', 800, 1.2)],
  'Acro to Angle in the air, landed, off again': () => [ARM, hold('up in Acro', 700, 1.2), mode('angle'), hold('in Angle', 1200, 1.2), OVER_LAWN, LAWN, idle('sit', 1500), { ...ARM, name: 'again' }, hold('up', 800, 1.2)],
  'after a 60 s run, landed, off again': () => [ARM, hold('the run', 61500, 1.2), OVER_LAWN, LAWN, idle('sit', 1500), { ...ARM, name: 'again' }, hold('up', 800, 1.2)],
  'after a 60 s run, landed, disarmed, off again': () => [ARM, hold('the run', 61500, 1.2), OVER_LAWN, LAWN, idle('settle', 500), off('disarm', 1200), { ...ARM, name: 'again' }, hold('up', 800, 1.2)],
  'after a 60 s run, a second one in the air': () => [ARM, hold('the run', 61500, 1.2), hold('on', 2500, 1.2)],
};
// The owner's flight, 2026-12-17: up in Acro, Angle in the air, a slide with no
// run live, landed armed, off again, the slide again in the run.
export async function ownerOn(input, opts = {}) {
  W.pg = W.pg || await loadWorld('playground');
  const S = SLIDES.open, slide = () => [...S.to.slice(1), land('down on the bed', S.on), ride(S, 0), S.off];
  return fly(W.pg, { segments: [ARM, hold('up in Acro', 700, 1.2), mode('angle'), hold('in Angle', 600, 1.2), ...slide(), OVER_LAWN, LAWN, idle('sit', 1500), { ...ARM, name: 'again' }, ...slide()] }, { maxS: 90, sampleEvery: 5, input, pageMode: 'acro', radioMode: 'acro', ...opts });
}
// The gap flight, flown once a run's 60 s are up with no landing between.
export async function afterOn(input, opts = {}) {
  W.pg = W.pg || await loadWorld('playground');
  return fly(W.pg, { segments: [ARM, hold('the run', 61500, 1.2), ...FLIGHTS.gap.segs().slice(1)] }, { maxS: 90, sampleEvery: 5, input, ...opts });
}
export async function startOn(name, input, opts = {}) {
  W.pg = W.pg || await loadWorld('playground');
  const acro = name.startsWith('Acro'), m = acro ? { pageMode: 'acro', radioMode: 'acro' } : {};
  return fly(W.pg, { segments: RUN_STARTS[name]() }, { maxS: 90, sampleEvery: 5, input, ...m, ...opts });
}
// What the last takeoff got: a run or none, on which pack, and the line with none.
export function startCell(r) {
  const n = r.runs.length, last = r.runs[n - 1], said = r.events.filter((e) => e.kind === 'no-run' && e.why).map((e) => e.why);
  const pack = r.events.some((e) => e.kind === 'pack' && e.fresh && last && e.t <= last.t);
  return `${n} run${n === 1 ? '' : 's'}${n > 1 ? (pack ? ', fresh pack' : ', pack in hand') : ''}; ${r.runState}${said.length ? '; NO RUN · ' + [...new Set(said)].join(', ') : ''}`;
}
// An element with no run live: what it calls, and what it scores (nothing).
export async function freeOn(name, input, opts = {}) { return flyOn(name, input, { noRun: true, ...opts }); }
const W = {};
export async function flyOn(name, input, opts = {}) {
  W.pg = W.pg || await loadWorld('playground');
  const F = FLIGHTS[name];
  const r = await fly(W.pg, { segments: F.segs() }, { maxS: 60, sampleEvery: 5, input, ...opts });
  r.rows = r.angle.filter((a) => a.kind === F.kind || (F.kind === 'yawspin' && a.kind === 'link' && a.what === 'yawspin'));
  r.paid = r.rows.filter((a) => !a.refused);
  return r;
}
// A cell: what the element paid, or why not.
export function cell(r, kind) {
  if (!r.runBegan) return 'no run';
  if (!r.runBegan.angle) return 'ACRO board, score ' + r.runScore;
  if (kind === 'flow') { const x = r.angle.filter((a) => a.kind === 'reset'); return x.length ? 'lost: ' + x.map((a) => a.note).join(', ') : 'kept'; }
  if (r.paid.length) return 'pays ' + (kind === 'yawspin' ? r.runScore : r.paid.map((a) => '+' + a.pts + (a.sub ? ' ' + a.sub : '')).join(' '));
  return 'no: ' + (r.rows.length ? r.rows.map((a) => a.note).join('; ') : 'no row');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), rows = args.includes('--rows'), want = args.filter((a) => !a.startsWith('--'));
  const cols = want.filter((a) => COLUMNS[a]), finds = want.filter((a) => !COLUMNS[a]);
  for (const name of Object.keys(FLIGHTS).filter((n) => !finds.length || finds.some((x) => n.includes(x)))) for (const col of cols.length ? cols : Object.keys(COLUMNS)) {
    const r = await flyOn(name, ...COLUMNS[col]);
    console.log(`${name} | ${col} | ${cell(r, FLIGHTS[name].kind)}`);
    if (!rows) continue;
    for (const e of r.events.filter((x) => x.kind !== 'td-latch')) console.log('    ', JSON.stringify(e));
    for (const a of r.angle) console.log('   LINE', JSON.stringify(a));
  }
  if (!finds.length) {
    for (const name of Object.keys(RUN_STARTS)) for (const col of cols.length ? cols : Object.keys(START_COLUMNS)) console.log(`${name} | ${col} | ${startCell(await startOn(name, ...START_COLUMNS[col]))}`);
    for (const name of Object.keys(FLIGHTS).filter((n) => FLIGHTS[n].kind !== 'flow')) { const r = await freeOn(name, 'switches'); console.log(`no run: ${name} | switches | calls ${r.pops.map((p) => p.name).join(', ') || 'nothing'}, score ${r.runScore}`); }
  }
}
