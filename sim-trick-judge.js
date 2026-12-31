// The Trick Trainer's judge (sim-trick-trainer.js): it watches the flight the
// trick detector watches (sim-tricks.js), and for the one trick picked says
// which test a near miss failed, with its number. It calls no trick and pays
// nothing: a call is the detector's alone, and the limits here are the
// detector's own, read from it. tools/test_sim_trick_judge.mjs holds the two
// together: each call passes the judge, and no try passes it without a call.
//
// Angles in radians, metres and seconds inside; degrees only in the lines.
import { MATTY, WAY, ANTI, HALF_MATTY, FREE, sameObject } from './sim-tricks.js?v=254f18cb4a3e';

const DEG = 180 / Math.PI;
const rad = (d) => d / DEG;

// When a miss is worth a line: the pilot made the trick's shape (a wider band
// than its limits) and came close. Set on saved flights; the deliberate misses
// will move them, and nothing else reads them.
export const SPEAK = Object.freeze({
  turnLo: rad(205), turnHi: rad(495),   // the flip, for the limits 250 to 450
  leanLo: rad(5),                       // Anti Matty: past level at least this
  rollLo: rad(90), rollHi: rad(250),    // Half Matty: the roll, for 135 to 225
  push: rad(60), cross: rad(65),
  twist: rad(110),
  hitM: 3,                              // a hit this near is said, with its distance
  shortM: 2.25, highM: 1,                // beside the object, or still above its underside
  holdS: 1, holdTouchS: 0.15,           // waited for a call before a miss is said (short: a touch, or its time is up)
  lateS: 1.5,                           // watched this long past the limit, for "took N s"
  passes: 3,                            // over the object this often with no flip: a hint
});

export const JUDGED = Object.freeze({
  matty: Object.freeze({ id: 'matty', name: 'Matty Flip', a: 'a Matty Flip', maxS: MATTY.maxS }),
  antimatty: Object.freeze({ id: 'antimatty', name: 'Anti Matty', a: 'an Anti Matty', maxS: ANTI.maxS }),
  halfmatty: Object.freeze({ id: 'halfmatty', name: 'Half Matty', a: 'a Half Matty', maxS: HALF_MATTY.maxS }),
});

// Calls that say how the quad turned, not what it went round: a miss still
// speaks beside one of these. Any other call is another trick.
const PLAIN = Object.freeze({ frontflip: 1, backflip: 1, flip: 1, roll: 1, prox: 1, yawspin: 1 });

const CAP = 4096, MASK = CAP - 1;       // 16 s of 4 ms rows
const T = 0, X = 1, Y = 2, Z = 3, P = 4, R = 5, W = 6, UZ = 7, FZ = 8, AL = 9, KEPT = 10, N = 11; // KEPT: a row the detector keeps too
const SPELL = -0.5;                     // upside down this far: a spell
const OVER_LEAD = 1.5, OVER_LATE = 0.5; // over the object this long before, or after, a spell
const PASS_GAP = 0.3;
const FLOOR = 0.15;                     // a touch this low is the ground

// How far a number is said to be: never one that reads as if it passed.
const under = (v, lim) => Math.min(Math.round(v * DEG), Math.round(lim * DEG) - 1);
const above = (v, lim) => Math.max(Math.round(v * DEG), Math.round(lim * DEG) + 1);
const lim = (v) => Math.round(v * DEG) + '°';
const m1 = (v) => Math.max(0.1, v).toFixed(1) + ' m';

// The line a failed test gets.
export function missLine(id, fail, x) {
  const anti = id === 'antimatty', half = id === 'halfmatty', S = half ? HALF_MATTY : MATTY;
  switch (fail) {
    case 'late': return 'Started the flip ' + Math.max(x.late, MATTY.late + 0.1).toFixed(1) + ' s after the object, limit ' + MATTY.late + ' s';
    case 'early': return x.again ? 'Went back over it after the flip, drop and back out under it' : 'Finished the flip ' + Math.max(0.1, x.early).toFixed(1) + ' s before you were over it, fly further first';
    case 'turnlo': return (anti ? 'Back flip got ' : 'Flipped ') + under(x.said ?? x.turn, MATTY.lo) + '°, needs ' + lim(MATTY.lo);
    case 'turnhi': return (anti ? 'Back flip got ' : 'Flipped ') + above(x.turn, MATTY.hi) + '°, limit ' + lim(MATTY.hi);
    case 'leanlo': return 'Only ' + Math.max(0, under(x.lean, ANTI.over)) + '° past level, needs ' + lim(ANTI.over);
    case 'leanhi': return 'Overflipped ' + above(x.lean, ANTI.overHi) + '°, limit ' + lim(ANTI.overHi);
    case 'rolllo': return 'Rolled ' + under(x.roll, S.rollLo) + '°, needs ' + lim(S.rollLo);
    case 'rollhi': return 'Rolled ' + above(x.roll, S.rollHi) + '°, limit ' + lim(S.rollHi);
    case 'cross': return 'Pitched ' + above(x.cross, S.cross) + '° in the roll, limit ' + lim(S.cross);
    case 'pitchlo': return 'Pushed ' + under(x.pitch, S.lo) + '° forward, needs ' + lim(S.lo);
    case 'pitchhi': return 'Pushed ' + above(x.pitch, S.hi) + '° forward, limit ' + lim(S.hi);
    case 'side': return 'Twisted ' + above(x.side, S.side) + '° in the ' + (half ? 'push' : 'flip') + ', limit ' + lim(S.side);
    case 'touch': if (half && x.pitch < S.lo) return 'Hit something ' + Math.max(0, under(x.pitch, S.lo)) + '° into the push, needs ' + lim(S.lo);
      return x.short > 0.05 && x.short <= SPEAK.hitM && !half
      ? 'Hit something ' + m1(x.short) + ' short of getting back under' : 'Hit something before you got back under';
    case 'tilt': return 'Tilted ' + above(x.tilt, Math.acos(MATTY.up)) + '° going back under, limit ' + lim(Math.acos(MATTY.up));
    case 'nose': return half ? 'Flew off nose first, back out instead' : 'Went back under nose first, back out instead';
    case 'slow': return 'Backed out at ' + Math.min(x.back, WAY.outMs - 0.1).toFixed(1) + ' m/s, needs ' + WAY.outMs;
    case 'roof': return 'That is a ceiling, use something you can fly over';
    case 'took': {
      const max = JUDGED[id].maxS;
      return 'Took ' + Math.max(x.wait, max + 0.1).toFixed(1) + ' s' + (half ? '' : ' to get back under') + ', limit ' + max + ' s';
    }
    case 'on': return 'Flew on after the flip, back out under it sooner';
    case 'under': return half ? 'You didn\'t get back under anything'
      : x.short > 0.05 && x.short <= SPEAK.shortM ? 'Came back under ' + m1(x.short) + ' short'
        : 'Came back ' + m1(x.high) + ' too high to get under it';
  }
  return '';
}

export const passHint = (id) => (id === 'halfmatty' ? 'Roll upside down, then push forward and come back under.' : 'Fly over it, then flip.');

// createJudge(): pick(id, target), then step(det.lg, calls) once after every
// step of the detector (calls: [{ id, name }] made in it). It returns one of
//   { kind: 'miss', fail, line, plain, x } a try that missed, one line (x: its numbers);
//   { kind: 'clean' } the picked trick, called;
//   { kind: 'other', name } another trick in its place, no try;
//   { kind: 'hint', line };
// or null. o.onTry(t): every try as it closes, spoken or not (tests).
export function createJudge(o = {}) {
  const H = new Float64Array(CAP * N);
  const at = (i, c) => H[(i & MASK) * N + c];
  let n = 0, p = 0, r = 0, y = 0;
  let id = '', target = null;
  let map = null;                       // the boxes, as the detector has them
  let spell = null, tries = [], lastEnd = -1, lastEndT = -Infinity, touchT = -Infinity, base = -Infinity, seq = 0;
  let made = [], spans = [], passes = 0, over = false, overAt = 0, flipped = false;

  function clear() {
    n = 0; p = r = y = 0;
    spell = null; tries = []; lastEnd = -1; lastEndT = touchT = base = -Infinity;
    made = []; spans = []; over = false; flipped = false;
    if (map) { map.to.fill(-Infinity); map.was.fill(-Infinity); }
  }

  function boxesOf(g) {
    if (map && map.raw === g.B && map.n === g.n && map.nA === g.nA && map.tree === g.tree) return;
    const B = [];
    for (let i = 0; i < g.nA; i++) B.push(g.B.subarray(i * 6, i * 6 + 6));
    map = { raw: g.B, n: g.n, nA: g.nA, tree: g.tree, B, to: new Float64Array(g.nA).fill(-Infinity), from: new Float64Array(g.nA).fill(-Infinity), was: new Float64Array(g.nA).fill(-Infinity), slab: [], tgt: null };
    clear();
  }
  const same = (a, b) => a === b || sameObject(map.B[a], map.B[b]) || !!(map.tree && map.tree[a] && map.tree[a] === map.tree[b]);
  const inside = (b, x, yy) => x >= b[0] && x <= b[3] && yy >= b[1] && yy <= b[4];
  const beside = (b, x, yy) => Math.hypot(Math.max(0, b[0] - x, x - b[3]), Math.max(0, b[1] - yy, yy - b[4]));

  // The slab a box is part of, m2, and whether an object overhead is one that
  // can be flown over: the detector's own two (slabOf, freeAbove), which it
  // keeps to itself.
  function slab(i) {
    if (map.slab[i] != null) return map.slab[i];
    const e = FREE.near, mem = [i], seen = new Set(mem), B = map.B;
    let m2 = 0;
    for (let q = 0; q < mem.length; q++) {
      const a = B[mem[q]];
      m2 += (a[3] - a[0]) * (a[4] - a[1]);
      for (let j = 0; j < map.n; j++) {
        const c = B[j];
        if (Math.abs(a[2] - c[2]) <= e && Math.abs(a[5] - c[5]) <= e && a[0] <= c[3] + e && c[0] <= a[3] + e
          && a[1] <= c[4] + e && c[1] <= a[4] + e && !seen.has(j)) { seen.add(j); mem.push(j); }
      }
    }
    for (const j of mem) map.slab[j] = m2;
    return m2;
  }
  function free(i, x, yy) {
    if (slab(i) >= FREE.roof) return false;
    const B = map.B, col = [], mem = [i];
    let top = B[i][5], next = Infinity;
    for (let j = 0; j < map.n; j++) if (j !== i && inside(B[j], x, yy) && B[j][5] > top) col.push(j);
    for (const j of col.sort((a, b) => B[a][2] - B[b][2])) {
      if (B[j][2] > top + FREE.near) { next = B[j][2]; break; }
      mem.push(j);
      top = Math.max(top, B[j][5]);
    }
    return next - top >= FREE.above && mem.every((j) => slab(j) < FREE.roof);
  }

  const spread = (a, b, c) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = a; i <= b; i++) { const v = at(i, c); if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo;
  };
  const twist = (a, b) => Math.max(spread(a, b, R), spread(a, b, W));

  // A spell upside down has ended at row b: a try at the picked trick, or none.
  function open(s) {
    const a = s.a, b = s.b, half = id === 'halfmatty', dir = id === 'antimatty' ? -1 : 1;
    const floor = Math.max(s.prev, n - CAP + 1, 0);
    let u = a;
    while (u > floor && at(u, UZ) < 0.7 && at(a, T) - at(u, T) < 1.5) u--;
    return { id, dir, half, a, b, u, floor, e: -1, objs: new Map(), box: half ? null : [], base, touch: s.touch, w: { pass: null, near: Infinity, nearT: -Infinity, closing: true, passN: 0, passI: -1, short: Infinity, nb: -1, high: Infinity, roof: false, nose: false, slow: null }, best: null, end: '', endT: 0, late: 0 };
  }

  // Did it turn the picked trick's way: known once it is upright again (row e).
  function turned(t) {
    const inP = at(t.a, P) - at(t.u, P), inR = at(t.a, R) - at(t.u, R);
    if (t.half) return Math.abs(inR) > 0.785 && Math.abs(inR) > Math.abs(inP);
    const thP = at(t.e, P) - at(t.u, P), thR = at(t.e, R) - at(t.u, R);
    return (t.dir * inP > 0.785 && Math.abs(inP) > Math.abs(inR)) || (t.dir * thP > 2.6 && Math.abs(thP) > Math.abs(thR));
  }

  // The Half Matty's roll and where its push begins (halfMattyRoll there).
  function halfShape(t) {
    let c = t.a, r0 = t.a;
    for (let i = t.a; i <= t.b; i++) if (at(i, P) < at(c, P)) c = i;
    const low = at(c, P) + 0.05;
    for (let i = t.b; i > c; i--) if (at(i, P) <= low) { c = i; break; }
    // (Back through an upside-down stretch too: that makes it a longer roll.)
    const st = 12, first = Math.max(n - CAP + 1, 0);
    while (r0 - st > first && at(r0 - st, T) > t.touch && Math.abs(at(r0, R) - at(r0 - st, R)) >= HALF_MATTY.still * (at(r0, T) - at(r0 - st, T))) r0--;
    t.c = c; t.r0 = r0;
    t.roll = Math.abs(at(c, R) - at(r0, R));
    t.cross = spread(Math.min(r0, c), c, P);
    t.pushE = at(t.e, P) - at(c, P);
    t.sideE = twist(c, t.e);
  }

  // How far back past level it has leaned since it was upside down, up to row q.
  function lean(t, q) {
    let top = -1;
    for (let i = q; i > t.b; i--) top = Math.max(top, at(i, FZ));
    return Math.asin(Math.max(-1, Math.min(1, top)));
  }

  function began(t, x, q) { x.floor = t.end === 'touch' && at(q, Z) < FLOOR; x.x = at(q, X); x.y = at(q, Y); }

  // The tests, as of row q: what failed, first in flying order.
  function judge(t, q) {
    const F = [], x = { tilt: t.tilt != null ? Math.acos(Math.max(-1, Math.min(1, at(t.tilt, UZ)))) : 0, wait: 0, short: t.w.short, high: t.w.high, back: t.w.slow };
    if (t.end === 'touch' && t.w.hit != null) x.short = t.w.hit;
    const out = t.w.pass || (t.end === 'touch' ? 'touch' : t.end === 'took' ? 'took' : t.tilt != null ? 'tilt' : t.w.nose ? 'nose' : t.w.slow != null ? 'slow' : t.w.roof ? 'roof' : 'under');
    if (t.half) {
      const S = HALF_MATTY;
      x.roll = t.roll; x.cross = t.cross; x.pitch = at(q, P) - at(t.c, P); x.side = twist(t.c, q);
      x.wait = at(q, T) - at(t.r0, T);
      // For the tip (sim-trick-tip.js): how it began, and whether the floor ended it.
      let iv = t.r0;
      while (iv < t.c && at(iv, UZ) >= 0) iv++;
      x.h = at(t.c, Z); x.s = at(t.c, T) - at(iv, T); began(t, x, q);
      if (x.roll < S.rollLo) F.push('rolllo');
      if (x.roll > S.rollHi) F.push('rollhi');
      if (x.cross > S.cross) F.push('cross');
      if (out === true) {
        if (x.pitch < S.lo) F.push('pitchlo');
        if (x.pitch > S.hi) F.push('pitchhi');
        if (x.side > S.side) F.push('side');
      } else {
        if (t.sideE > S.side) { F.push('side'); x.side = t.sideE; }
        if (t.tilt != null) x.pitch = at(t.tilt, P) - at(t.c, P);
        F.push(out === 'tilt' && x.pitch < S.lo ? 'pitchlo' : out);
      }
      return { x, F, ta: at(t.r0, T) };
    }
    const M = MATTY, d = t.dir;
    // The object flown over last, up to then; the flip is measured from there.
    let to = -Infinity, first = Infinity;
    // Back under one: only that object counts, as there (mattyExit).
    const objs = [...t.objs.keys()].filter((j) => out !== true || same(j, t.w.low));
    for (const j of objs) { const v = t.objs.get(j); if (v <= at(q, T) && v > to) to = v; if (v < first) first = v; }
    if (to === -Infinity) to = first;
    const t0 = Math.max(t.base, t.touch, to - M.lead);
    let a = -1;
    for (let i = q; i >= t.floor && i > n - CAP && at(i, T) >= t0; i--) if (a < 0 || d * at(i, P) <= d * at(a, P)) a = i;
    if (a < 0) a = q;
    const low = d * at(a, P), p0 = low + M.slack;
    for (let i = q; i > a; i--) if (d * at(i, P) <= p0) { a = i; break; }
    let begun = -1;
    for (let i = a; i <= q; i++) if (d * at(i, P) - low >= M.begun) { begun = i; break; }
    x.late = begun < 0 ? 0 : at(begun, T) - to;
    x.turn = d * at(q, P) - low;
    // Over the object only once the flip was done: none, as there (mattyFlip).
    let done = Infinity, from = Infinity;
    for (let i = a; i <= q; i++) if (at(i, KEPT) && d * at(i, P) - low >= M.lo) { done = at(i, T); break; }
    let was = -Infinity;
    for (const j of objs) { from = Math.min(from, map.from[j]); was = Math.max(was, map.was[j]); }
    // Over it while it turned, and once more after: true, but not that it was early.
    x.again = was >= at(a, T);
    x.early = from - done;
    const tilt = out === 'tilt' ? d * at(t.tilt, P) - low : 0;
    x.wait = at(q, T) - to;
    x.h = at(begun < 0 ? a : begun, Z) - objs.reduce((m, j) => Math.max(m, map.B[j][5]), -Infinity); began(t, x, q);
    const e = Math.max(a, Math.min(t.e, q));
    x.sideE = twist(a, e);
    x.side = out === true ? twist(a, q) : x.sideE;
    x.lean = lean(t, q);
    if (x.late > M.late) F.push('late');
    if (out === true && x.early > 0) F.push('early');
    if (out === 'tilt' && tilt < M.lo) { F.push('turnlo'); x.said = tilt; }
    if (out === true && x.turn < M.lo) F.push('turnlo');
    if (out === true && x.turn > M.hi) F.push('turnhi');
    if (x.side > M.side) F.push('side');
    // Called a Back Flip before the pass: how far it had leaned by then is what counts, not a lean flown after it.
    if (d < 0 && t.flipLean != null) x.lean = Math.min(x.lean, t.flipLean);
    if (d < 0 && out === true && x.lean < ANTI.over) F.push('leanlo');
    if (d < 0 && x.lean > ANTI.overHi) F.push('leanhi');
    // Its flip was called for itself before the pass, and is spent: too little turned since. (A call alone is no fault.)
    if (out === true && t.flipT != null && at(q, T) > t.flipAt && !F.length) {
      let l2 = d * at(q, P);
      for (let i = q; i > n - CAP && i >= 0 && at(i, T) >= t.flipT; i--) l2 = Math.min(l2, d * at(i, P));
      if (d * at(q, P) - l2 < M.lo) F.push('on');
    }
    if (out !== true && !(out === 'tilt' && tilt < M.lo)) F.push(out);
    return { x, F, ta: at(a, T) };
  }

  function shaped(t, x) {
    const S = SPEAK;
    if (t.half) return t.roll >= S.rollLo && t.roll <= S.rollHi && t.pushE >= S.push && t.cross <= S.cross && t.sideE <= S.twist;
    return x.turn >= S.turnLo && x.turn <= S.turnHi && x.sideE <= S.twist && (t.dir > 0 || x.lean >= S.leanLo);
  }

  // One row on for an open try. True once it is decided (t.end).
  function follow(t) {
    const i = n - 1, now = at(i, T), hit = touchT === now, B = map.B, w = t.w;
    if (hit) w.hit = short(t, i);
    if (t.e < 0) {
      if (hit) { t.e = Math.max(i - 1, t.b); if (!turned(t)) { t.end = 'none'; return true; } if (t.half) halfShape(t); return close(t, 'touch'); }
      const slow = now - at(t.b, T) > JUDGED[t.id].maxS;
      if (at(i, UZ) < MATTY.up && !slow) { tilted(t, i); if (t.half) return false; } else {
        t.e = i;
        if (!t.quiet && !turned(t)) { t.end = 'none'; return true; }
        if (t.half) halfShape(t);
        if (slow) return close(t, 'time');
      }
    }
    // What it was over, up to a little after the spell.
    if (!t.half && now <= at(t.b, T) + OVER_LATE) {
      let more = false;
      for (let j = 0; j < map.nA; j++) if (map.to[j] === now) { if (!t.objs.has(j)) more = true; t.objs.set(j, now); }
      if (more || !t.boxed) boxes(t);
    }
    if (hit) {
      // Under, but not called yet: the detector waits out a push or a moment first, and a touch in it is none.
      if (w.pass && (t.half || (t.dir < 0 && now - at(w.passI, T) < WAY.touchS))) t.best.F.push('touch');
      return close(t, w.pass ? 'pass' : 'touch');
    }
    if (t.half && t.best && !t.best.F.length) return pushed(t);
    let from = at(t.half ? t.r0 : i, T);
    if (!t.half) { from = -Infinity; for (const v of t.objs.values()) if (v > from) from = v; if (from === -Infinity) return now > at(t.b, T) + OVER_LATE ? close(t, 'notover') : false; }
    const max = JUDGED[t.id].maxS, late = now - from > max;
    if (late && w.pass) return close(t, 'pass');
    if (late) {
      // Past the limit: only a pass that is nearly there is waited for.
      if (now - from > max + SPEAK.lateS || !(w.near <= SPEAK.shortM && w.closing)) return close(t, 'time');
    }
    if (t.e < 0) return false;
    if (at(i, UZ) >= MATTY.up) {
      const x = at(i, X), yy = at(i, Y), z = at(i, Z), al = at(i, AL), min = t.id === 'antimatty' ? WAY.outMs : 0;
      let low = -1, near = Infinity, nose = false;
      const list = t.half ? null : t.box, len = t.half ? map.nA : list.length;
      for (let k = 0; k < len; k++) {
        const j = t.half ? k : list[k], b = B[j], d = beside(b, x, yy);
        if (b[2] > z && b[2] - z <= MATTY.reach) {
          if (d < near) near = d;
          if (d < w.short) { w.short = d; w.nb = j; }
          if (d === 0) { if (low < 0 || b[2] < B[low][2]) low = j; }
        } else if (d === 0 && z > b[2] && z - b[2] < w.high) w.high = z - b[2];
      }
      // Closing in on it: nearer than 0.2 s ago.
      if (!(now - w.nearT < 0.2)) { w.closing = near < w.near - 0.05; w.near = near; w.nearT = now; }
      if (low >= 0) {
        // The Half Matty: any object overhead that can be flown over, the lowest first.
        let ok = true;
        if (t.half) {
          ok = false;
          const up = [];
          for (let j = 0; j < map.nA; j++) if (B[j][2] > z && B[j][2] - z <= MATTY.reach && inside(B[j], x, yy)) up.push(j);
          for (const j of up.sort((a, b) => B[a][2] - B[b][2])) { if (slab(j) >= FREE.roof) break; if (free(j, x, yy)) { ok = true; w.nb = j; break; } }
          if (!ok && al < 0) w.roof = true;
        }
        if (ok) {
          if (al < -min) {
            if (late) { w.pass = null; return close(t, 'took'); }
            w.pass = true; w.passI = i; w.low = low;
            if (w.passN++ < 150 && !(t.best && !t.best.F.length)) { const v = judge(t, i); if (!t.best || v.F.length < t.best.F.length) { t.best = v; t.at = i; } }
          } else if (al < 0) w.slow = Math.max(w.slow || 0, -al);
          else if (!w.pass && al >= (t.half ? MATTY.fwd : min)) nose = true;
        }
      }
      if (nose) { w.nose = true; if (!t.half) return close(t, 'nose'); }
    }
    return !!w.pass && now - at(w.passI, T) > PASS_GAP ? close(t, 'pass') : false;
  }

  // How far from under it a touch was, whatever way up.
  function short(t, i) {
    let best = Infinity;
    if (!t.half && !t.boxed) boxes(t);
    for (let k = 0, len = t.half ? map.nA : t.box.length; k < len; k++) {
      const j = t.half ? k : t.box[k], b = map.B[j], up = b[2] - at(i, Z);
      if (up <= 0 || up > MATTY.reach) continue;
      const d = beside(b, at(i, X), at(i, Y));
      if (slab(j) >= FREE.roof) continue;
      if (d < best) best = d;
      if (d < t.w.short) { t.w.short = d; t.w.nb = j; }
    }
    return best;
  }

  // Backwards under it, but not upright yet (row i): kept, in case no other pass is made.
  function tilted(t, i) {
    if (at(i, UZ) < 0 || at(i, AL) >= 0) return;
    if (!t.half && !t.boxed) boxes(t);
    const x = at(i, X), yy = at(i, Y), z = at(i, Z), B = map.B, up = (j) => B[j][2] > z && B[j][2] - z <= MATTY.reach && inside(B[j], x, yy);
    for (let k = 0, len = t.half ? map.nA : t.box.length; k < len; k++) {
      const j = t.half ? k : t.box[k];
      if (up(j) && (!t.half || free(j, x, yy))) { if (t.tilt == null || at(i, UZ) > at(t.tilt, UZ)) t.tilt = i; return; }
    }
  }

  // The Half Matty has passed under: it is done when its push is (halfMattyStep there).
  function pushed(t) {
    const S = HALF_MATTY, i = n - 1;
    let k = i - 1;
    while (k > t.at && at(i, T) - at(k, T) < 0.02) k--;
    const slow = S.still * (at(i, T) - at(k, T));
    if (at(i, P) - at(t.c, P) > S.hi) {
      t.best.x.pitch = at(i, P) - at(t.c, P);
      if (!t.best.F.includes('pitchhi')) t.best.F.push('pitchhi');
      return close(t, 'pass');
    }
    if (at(i, P) - at(k, P) >= slow && Math.abs(at(i, R) - at(k, R)) <= 2 * slow && Math.abs(at(i, W) - at(k, W)) <= 2 * slow) return false;
    return close(t, 'pass');
  }

  function boxes(t) {
    t.boxed = true;
    const from = Math.max(at(t.a, T) - OVER_LEAD, t.prevT, t.touch);
    for (let j = 0; j < map.nA; j++) if (map.to[j] >= from && !t.objs.has(j)) t.objs.set(j, map.to[j]);
    t.box = [];
    const o = [...t.objs.keys()];
    for (let j = 0; j < map.nA; j++) if (o.some((k) => same(k, j))) t.box.push(j);
  }

  function close(t, end) {
    t.end = end; t.endT = at(n - 1, T); t.upT = at(t.b, T);
    if (end === 'notover') return true;
    if (!t.half && !t.boxed) boxes(t);
    if (!t.half && !t.objs.size) { t.end = 'notover'; return true; }
    // (The row of a touch is the bounce already: as of the one before.)
    if (!t.best) { t.at = Math.max(t.b, end === 'touch' && touchT === at(n - 1, T) ? n - 2 : n - 1); t.best = judge(t, t.at); }
    t.x = t.best.x; t.fail = t.best.F; t.ta = t.best.ta;
    const w = t.w;
    t.shape = shaped(t, t.x);
    t.near = !!w.pass || t.fail[0] === 'leanhi' || (end === 'touch' && w.hit <= SPEAK.hitM) || t.tilt != null || w.nose || end === 'took' || w.short <= SPEAK.shortM || w.high <= SPEAK.highM;
    return true;
  }

  // Was that call for the turning this try was made of?
  const turnedFor = (t, c) => (c.t1 != null ? c.t1 <= at(t.b, T) + 1e-6 && c.t2 >= at(t.a, T) : c.t >= at(t.b, T) - 1e-6);

  // Another trick called for it?
  function otherOf(t) {
    let plain = '', other = '';
    for (const c of made) {
      if (!turnedFor(t, c)) continue;
      if (c.id === t.id) return { mine: true };
      if (PLAIN[c.id]) plain = plain || c.name; else other = other || c.name;
    }
    return { mine: false, plain, other };
  }

  function say(t) {
    const c = otherOf(t);
    if (t.quiet && !c.mine) return null;
    t.called = c.mine; t.other = c.other || '';
    let ev = null;
    if (!c.mine && t.shape && t.near && !t.cut) {
      if (c.other) ev = { kind: 'other', name: c.other, line: 'That was a' + (/^[AEIO]/.test(c.other) ? 'n ' : ' ') + c.other };
      else if (t.fail.length) {
        const line = missLine(t.id, t.fail[0], t.x);
        ev = { kind: 'miss', fail: t.fail[0], plain: c.plain, x: t.x, line: c.plain ? c.plain + '. For ' + JUDGED[t.id].a + ': ' + line[0].toLowerCase() + line.slice(1) : line };
      }
    }
    t.said = ev ? ev.line : '';
    if (o.onTry) o.onTry(t);
    return ev;
  }

  // Over the picked object and on again with nothing flown: counted.
  function countPass(now) {
    if (!target) return null;
    if (!map.tgt) map.tgt = map.B.map((b, j) => j).filter((j) => j < map.nA && target.some((b) => b.every((v, k) => Math.abs(v - map.B[j][k]) < 0.06)));
    const on = map.tgt.some((j) => map.to[j] === now);
    if (on) { if (!over) { over = true; flipped = false; } overAt = now; return null; }
    if (!over || now - overAt < 1.5) return null;
    over = false;
    if (flipped) { passes = 0; return null; }
    if (++passes < SPEAK.passes) return null;
    passes = 0;
    return { kind: 'hint', line: passHint(id) };
  }

  function ended(sp) {
    if (!sp.on) return;
    if (sp.b - sp.a < CAP - 1500) {
      const t = open(sp);
      t.prevT = sp.prevT; t.quiet = sp.quiet;
      tries.push(t);
    }
    lastEnd = sp.b; lastEndT = at(sp.b, T);
  }

  function step(g, calls) {
    const s = g && g.inp;
    if (!id || !s) return null;
    boxesOf(g);
    if (n && (s.t < at(n - 1, T) || s.t - at(n - 1, T) > 0.1)) clear(); // the detector started over, or a pause
    if (n && s.t === at(n - 1, T)) return null;
    p += s.dp || 0; r += s.dr || 0; y += s.dy || 0;
    const k = (n & MASK) * N, h = Math.hypot(s.fx, s.fy), B = map.B, now = s.t;
    H[k] = now; H[k + X] = s.x; H[k + Y] = s.y; H[k + Z] = s.z; H[k + P] = p; H[k + R] = r; H[k + W] = y;
    H[k + UZ] = s.uz; H[k + FZ] = s.fz; H[k + AL] = h > 1e-6 ? (s.vx * s.fx + s.vy * s.fy) / h : 0;
    H[k + KEPT] = !g.mt || g.mt.hT === now ? 1 : 0;
    n++;
    for (let j = 0; j < map.nA; j++) { const b = B[j]; if (s.x >= b[0] && s.x <= b[3] && s.y >= b[1] && s.y <= b[4] && b[5] < s.z && s.z - b[5] <= MATTY.reach) { if (now - map.to[j] > 0.1) { map.was[j] = map.to[j]; map.from[j] = now; } map.to[j] = now; } }
    if (s.contact || s.slam) touchT = now;
    let ev = null;
    if (g.seq < seq) seq = 0;
    if (g.seq > seq) {
      for (const v of g.out) if (v.seq > seq && v.result) { base = Math.max(base, v.t2); spans.push(v); }
      seq = g.seq;
      if (spans.length > 8) spans.splice(0, spans.length - 8);
    }
    for (const c of calls || []) {
      const v = spans.filter((q) => q.result === c.id).pop();
      made.push({ id: c.id, name: c.name, t: now, t1: v ? v.t1 : null, t2: v ? v.t2 : null });
      if (c.id === id) { ev = { kind: 'clean' }; passes = 0; }
      if (c.id === 'flip') for (const q of tries) if (!q.end && !q.half && q.e >= 0 && !q.w.pass && turnedFor(q, made[made.length - 1])) { q.flipT = g.mt ? g.mt.base : now; q.flipAt = now; if (q.dir < 0) q.flipLean = lean(q, n - 1); }
    }
    while (made.length && now - made[0].t > 8) made.shift();

    // The spells upside down.
    if (s.uz < 0) {
      if (!spell) spell = { a: n - 1, b: n - 1, low: 0, prev: lastEnd < 0 ? 0 : lastEnd, prevT: lastEndT, touch: touchT };
      spell.b = n - 1;
      if (s.uz < spell.low) spell.low = s.uz;
      if (spell.low <= SPELL && !spell.on) {
        spell.on = true; flipped = true;
        // Straight into another: the try before it is over, and not said.
        for (const t of tries) if (!t.end) { if (t.e < 0) t.end = 'none'; else { close(t, t.w.pass ? 'pass' : 'next'); if (!t.w.pass) t.cut = true; } }
      }
      // A touch upside down ends it: what it turns after that is a try of its own, told only if the trick is called.
      if (touchT === now) { if (spell.b > spell.a) spell.b--; ended(spell); spell = { a: n - 1, b: n - 1, low: s.uz, prev: lastEnd < 0 ? 0 : lastEnd, prevT: lastEndT, touch: touchT, quiet: true }; }
    } else if (spell) { ended(spell); spell = null; }
    for (const t of tries) if (!t.end) follow(t);
    if (tries.length) {
      const keep = [];
      for (const t of tries) {
        if (t.end === 'none' || t.end === 'notover') { if (t.end === 'notover' && !t.quiet && o.onTry) o.onTry(t); continue; }
        if (!t.end || now - t.endT < (t.end === 'touch' || t.end === 'time' || t.end === 'took' ? SPEAK.holdTouchS : SPEAK.holdS)) { keep.push(t); continue; }
        const e = say(t);
        ev = ev || e;
      }
      tries = keep;
    }
    return ev || countPass(now);
  }

  // A crash or a disarm: what waits is said now, and the flight starts over.
  function end(why) {
    let ev = null;
    for (const t of tries) {
      if (!t.end && n) { if (t.e < 0 && why !== 'crash') continue; if (t.e < 0) { t.e = n - 1; if (!turned(t)) continue; if (t.half) halfShape(t); } if (why === 'crash' && t.w.hit == null) t.w.hit = short(t, n - 1); close(t, t.w.pass ? 'pass' : why === 'crash' ? 'touch' : 'cut'); if (why !== 'crash' && !t.w.pass) t.cut = true; }
      if (t.end && t.end !== 'none' && t.end !== 'notover') ev = say(t) || ev;
    }
    clear();
    return ev;
  }

  return {
    // target: the boxes of the object the trainer points at ([x0,y0,z0,x1,y1,z1], metres), or none.
    pick(next, tgt) { id = JUDGED[next] ? next : ''; target = tgt || null; passes = 0; if (map) map.tgt = null; clear(); },
    picked: () => id,
    step, end,
    reset: clear,
  };
}
