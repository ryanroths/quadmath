// The Trick Trainer's tip (sim-trick-trainer.js): the same miss again and
// again gets one more line, on the ground. It says what those tries have in
// common, against the pilot's own good reps when their rep pack has them
// (tools/build_rep_pack.mjs measures those), else against the trick's limits.
//
// It gives a cause only where one was measured: each of those tries ended on
// the floor, and each began lower, or later, than three in four of the good
// reps. Else the numbers stand alone.
import { SPEAK } from './sim-trick-judge.js?v=382fe0a26174';
import { MATTY, WAY, ANTI, HALF_MATTY } from './sim-tricks.js?v=254f18cb4a3e';

export const REPEAT = 3;     // this many the same, of the tries kept
export const GOOD_MIN = 4;   // good reps before their range is said
const DEG = 180 / Math.PI;
const H = HALF_MATTY, UP = Math.acos(MATTY.up);

const REP_NEAR = 1.2, TRY_NEAR = 4; // m from the object: a good rep as it was called, and a miss as it ended
export const byObject = (x, b, near = REP_NEAR) => x.x > b[0] - near && x.x < b[3] + near && x.y > b[1] - near && x.y < b[4] + near;

// A miss kept beside its try: what it was, its number, and how it began.
// x: the judge's. h: m at the start (the push: over the ground; the flip: over
// the object). s: seconds upside down before the push. floor: it ended there.
// h and s only for a try by the lesson's object (target: its boxes): the good reps' are from there.
export function noteOf(id, fail, x, target) {
  const half = id === 'halfmatty';
  let k = fail, v = null;
  if (half && (fail === 'pitchlo' || (fail === 'touch' && x.pitch < H.lo))) { k = 'pushlo'; v = x.pitch; }
  else if (fail === 'early') k = x.again ? 'again' : 'early';
  else if (fail === 'under' && !half && x.short > 0.05 && x.short <= SPEAK.shortM) { k = 'short'; v = x.short; }
  else if (fail === 'under' && !half && Number.isFinite(x.high)) { k = 'high'; v = x.high; }
  else if (fail === 'turnlo') v = x.said ?? x.turn;
  else if (fail === 'touch' && !half) v = x.short;
  else v = { turnhi: x.turn, leanlo: x.lean, leanhi: x.lean, rolllo: x.roll, rollhi: x.roll, cross: x.cross, pitchhi: x.pitch, side: x.side, late: x.late, took: x.wait, slow: x.back, tilt: x.tilt }[fail];
  const n = (y) => (Number.isFinite(y) ? Math.round(y * 1000) / 1000 : null);
  const at = byObject(x, target[0], TRY_NEAR);
  return { k, v: n(v), h: at ? n(x.h) : null, s: at ? n(x.s) : null, floor: fail === 'touch' && !!x.floor };
}

// One of those as it was kept, or null.
export function readNote(w) {
  const n = (y) => (Number.isFinite(y) ? y : null);
  return w && typeof w === 'object' && typeof w.k === 'string' && Object.hasOwn(SAYS, w.k) ? { k: w.k, v: n(w.v), h: n(w.h), s: n(w.s), floor: w.floor === true } : null;
}

// What a good rep measured, as the pack keeps it: each measure's lowest, first
// quarter, third quarter and highest, or none under GOOD_MIN. The rules (deg,
// s) are the same anywhere; h and s only by the lesson's own object (at).
export const MEASURES = Object.freeze(['turn', 'lean', 'roll', 'cross', 'pitch', 'side', 'wait', 'h', 's']);
export function rangesOf(reps) {
  const out = {};
  for (const m of MEASURES) {
    const v = reps.filter((r) => r.at || (m !== 'h' && m !== 's')).map((r) => r.x[m]).filter(Number.isFinite).sort((a, b) => a - b);
    if (v.length < GOOD_MIN) continue;
    const q = (f) => { const i = f * (v.length - 1), a = Math.floor(i); return v[a] + ((v[a + 1] ?? v[a]) - v[a]) * (i - a); };
    out[m] = [v[0], q(0.25), q(0.75), v[v.length - 1]].map((y) => Math.round(y * 1000) / 1000);
  }
  return out;
}
// As read from a pack: only what is whole.
export function readRanges(g) {
  const out = {};
  if (g && typeof g === 'object') for (const id of ['matty', 'antimatty', 'halfmatty']) {
    const from = g[id];
    if (!from || typeof from !== 'object') continue;
    out[id] = {};
    for (const m of MEASURES) { const r = from[m]; if (Array.isArray(r) && r.length === 4 && r.every((v, i) => Number.isFinite(v) && (!i || v >= r[i - 1]))) out[id][m] = r; }
  }
  return out;
}

const span = (a, b, unit) => (a === b ? a : a + (unit === '°' ? '°' : '') + ' to ' + b) + unit;
// lo, hi: the rule's own ends, so no number of a miss reads as if it passed.
const degs = (a, b, lo, hi) => {
  const f = (v) => Math.min(lo != null ? Math.round(lo * DEG) - 1 : Infinity, Math.max(hi != null ? Math.round(hi * DEG) + 1 : -Infinity, Math.round(v * DEG)));
  return span(f(a), f(b), '°');
};
const r1 = (v) => +v.toFixed(1); // as it is said, and so as it is compared
const tens = (a, b, unit) => span(r1(a), r1(b), unit);
const need = (lo, hi) => 'It needs ' + degs(lo, hi) + '.', most = (v) => 'The limit is ' + Math.round(v * DEG) + '°.';

// did(a, b): what they did, a to b. m: the good reps' measure, and good(a, b)
// what those do. rule: with no such reps, or beside them where they say little.
const flip = (lo, hi) => ({ did: (a, b) => 'you flipped ' + degs(a, b, lo, hi), m: 'turn', good: (a, b) => 'Your good reps flip ' + degs(a, b) + '.', rule: need(MATTY.lo, MATTY.hi) });
const roll = (lo, hi) => ({ did: (a, b) => 'you rolled ' + degs(a, b, lo, hi), m: 'roll', good: (a, b) => 'Your good reps roll ' + degs(a, b) + '.', rule: need(H.rollLo, H.rollHi) });
const lean = (lo, hi) => ({ did: (a, b) => 'you went ' + degs(a, b, lo, hi) + ' past level', m: 'lean', good: (a, b) => 'Your good reps go ' + degs(a, b) + ' past it.', rule: need(ANTI.over, ANTI.overHi) });
const push = (lo, hi) => ({ did: (a, b, floor) => (floor ? 'you hit the floor ' + degs(a, b, lo, hi) + ' into the push' : 'you got ' + degs(a, b, lo, hi) + ' into the push'), m: 'pitch', good: (a, b) => 'Your good reps push ' + degs(a, b) + '.', rule: need(H.lo, H.hi) });
const SAYS = {
  turnlo: flip(MATTY.lo, null), turnhi: flip(null, MATTY.hi),
  rolllo: roll(H.rollLo, null), rollhi: roll(null, H.rollHi),
  leanlo: lean(ANTI.over, null), leanhi: lean(null, ANTI.overHi),
  pushlo: push(H.lo, null), pitchhi: push(null, H.hi),
  cross: { did: (a, b) => 'you pitched ' + degs(a, b, null, H.cross) + ' in the roll', m: 'cross', good: (a, b) => 'Your good reps pitch ' + degs(a, b) + '.', rule: most(H.cross) },
  side: { did: (a, b) => 'you twisted ' + degs(a, b, null, MATTY.side), m: 'side', good: (a, b) => 'Your good reps twist ' + degs(a, b) + '.', rule: most(MATTY.side) },
  late: { did: (a, b) => 'you started the flip ' + tens(Math.max(a, MATTY.late + 0.1), Math.max(b, MATTY.late + 0.1), ' s') + ' after the object', rule: 'The limit is ' + MATTY.late + ' s.' },
  took: { did: (a, b, floor, max) => 'you took ' + tens(Math.max(a, max + 0.1), Math.max(b, max + 0.1), ' s'), m: 'wait', good: (a, b) => 'Your good reps take ' + tens(a, b, ' s') + '.', rule: (max) => 'The limit is ' + max + ' s.' },
  slow: { did: (a, b) => 'you backed out at ' + tens(Math.min(a, WAY.outMs - 0.1), Math.min(b, WAY.outMs - 0.1), ' m/s'), rule: 'It needs ' + WAY.outMs + ' m/s.' },
  tilt: { did: (a, b) => 'you were tilted ' + degs(a, b, null, UP) + ' going back under', rule: most(UP) },
  touch: { did: (a, b, floor) => 'you hit ' + (floor ? 'the floor' : 'something') + (a > 0.05 ? ' ' + tens(a, b, ' m') + ' short of getting back under' : ' before you got back under'), rule: '' },
  early: { did: () => 'the flip was done before you were over it', rule: 'Be over it before you have turned ' + Math.round(MATTY.lo * DEG) + '°.' },
  again: { did: () => 'you went back over it after the flip', rule: 'Drop first, then go back under.' },
  nose: { did: () => 'you came out nose first', rule: 'It has to be tail first.' },
  on: { did: () => 'you flew on after the flip', rule: 'Go back under it right after.' },
  short: { did: (a, b) => 'you came back ' + tens(a, b, ' m') + ' short of it', rule: 'Go back further, until you are under it.' },
  high: { did: (a, b) => 'you came back ' + tens(Math.max(a, 0.1), Math.max(b, 0.1), ' m') + ' too high to get under it', rule: 'Be lower than its underside before you go back.' },
  under: { did: () => 'you didn\'t get back under anything', rule: 'Go under it tail first.' },
  roof: { did: () => 'you went under a ceiling', rule: 'Use something you can fly over.' },
};

// The miss that came back: { k, notes } of the kept tries (each a note, or
// null for a clean one or an old one), or null. At most one can.
export function repeated(why) {
  const by = {};
  for (const w of why || []) if (w) (by[w.k] ||= []).push(w);
  for (const k in by) if (by[k].length >= REPEAT) return { k, notes: by[k] };
  return null;
}

// The tip for it. n: the tries kept. good: that trick's ranges, or none. maxS: its time limit.
export function tipLine(id, { k, notes }, n, good, maxS) {
  const S = SAYS[k], g = good || {}, half = id === 'halfmatty';
  const all = (f) => { const v = notes.map((w) => w[f]); return v.every(Number.isFinite) ? [Math.min(...v), Math.max(...v)] : null; };
  const v = all('v'), floor = notes.every((w) => w.floor), r = S.m && g[S.m];
  const rule = typeof S.rule === 'function' ? S.rule(maxS) : S.rule;
  const out = [notes.length + ' of your last ' + n + ' tries: ' + S.did(v ? v[0] : 0, v ? v[1] : 0, floor, maxS) + '.'];
  if (r) out.push(S.good(r[0], r[3])); else if (rule) out.push(rule);
  if (floor && (k === 'touch' || k === 'pushlo')) {
    const h = all('h'), s = all('s'), m = (a) => tens(a[0], a[a.length - 1], ' m');
    if (h && g.h && r1(h[1]) < r1(g.h[1]) && h[0] >= 0) {
      out.push(half ? 'You start the push at ' + m(h) + ', most of your good reps at ' + m([g.h[1]]) + ' or more: start higher.' : 'You start the flip ' + m(h) + ' over it, most of your good reps ' + m([g.h[1]]) + ' or more: start higher.');
    } else if (half && s && g.s && r1(s[0]) > r1(g.s[2])) {
      out.push('You wait ' + tens(s[0], s[1], ' s') + ' upside down, most of your good reps ' + tens(g.s[2], g.s[2], ' s') + ' or less: push sooner.');
    }
  }
  return out.join(' ');
}
