// Sprint medals: bronze, silver and gold times on each built-in sprint
// (sim-tracks.js BUILTIN_SPRINTS), per board class, so a slow pilot has a
// next target. Owner's rulings 2026-12-07:
//   bronze  the slower of the pace bot and 3/4 of a beginner's best, to 5 s;
//   gold    1.4 x the owner's best, to 0.5 s (House: provisional, until a
//           clean House time is flown);
//   silver  the geometric mean of the two, to 0.5 s;
//   every class the same, for now; a line may only get easier (a time that
//   goes up), never harder, and a medal earned is never taken away.
// Medals count from runs on PHYS_VER 9 on: an old-physics best earns none
// (the page's local best is not kept per physics version, so a medal is
// only ever earned by a finished run, never read off the best).
// Imports nothing: sim.html and the Node tests load it as it is. Not in the
// Worker: no board, key or count reads it.

export const SPRINT_MEDALS_KEY = 'quadmathSimSprintMedals';
export const SPRINT_MEDALS_VER = 1;
// The first physics version whose runs earn a sprint medal.
export const SPRINT_MEDALS_FIRST_PHYS = 9;
export const SPRINT_MEDAL_NAMES = Object.freeze(['', 'BRONZE', 'SILVER', 'GOLD']);

// [bronze, silver, gold] in ms, a run at or under a line earns it. Per
// sprint, per class: a class with no board on a map has no lines (the
// Playground's boards are the 65 and 75's, sim-retention.js boardClassesFor).
const lines = (b, s, g) => Object.freeze([b, s, g]);
const allClasses = (l) => Object.freeze({ 65: l, 75: l, 85: l });
export const SPRINT_MEDAL_MS = Object.freeze({
  'rig-sprint': allClasses(lines(20000, 9500, 4500)),
  'house-sprint': allClasses(lines(35000, 14500, 6000)),
  'depot-sprint': allClasses(lines(20000, 11000, 6000)),
  'playground-sprint': Object.freeze({ 65: lines(30000, 13500, 6000), 75: lines(30000, 13500, 6000) }),
});

// A sprint's lines for a class, or null (not a sprint, or no board).
export function sprintMedalLines(id, cls) {
  const t = Object.prototype.hasOwnProperty.call(SPRINT_MEDAL_MS, String(id)) ? SPRINT_MEDAL_MS[String(id)] : null;
  if (!t) return null;
  const k = String(Math.floor(+cls));
  return Object.prototype.hasOwnProperty.call(t, k) ? t[k] : null;
}

// A time as the page shows it, in hundredths: fmtLap and fmtMs cut, they do
// not round, so 30.009 s reads 00:30.00. Lines are whole hundredths.
const shownCs = (ms) => Math.floor(+ms / 10);

// The medal a time earns: 0 none, 1 bronze, 2 silver, 3 gold. Lower is
// better; a time that reads as the line earns it.
export function sprintMedalRank(l, ms) {
  if (!Array.isArray(l) || !(+ms > 0)) return 0;
  let r = 0;
  for (let i = 0; i < 3; i++) if (shownCs(ms) * 10 <= l[i]) r = i + 1;
  return r;
}

const rankOf = (v) => {
  const r = Math.floor(+v || 0);
  return r >= 1 && r <= 3 ? r : 0;
};

// A finished run against its lines. held: the medal kept from before (0-3).
//   rank   this run's medal
//   shown  the better of held and rank (what the pilot now has)
//   isNew  this run raised it
//   next   the medal above shown, its line and the gap from this run's time
//          as shown ({rank, at, gapCs}, hundredths, 1 or more), or null at
//          gold
export function sprintMedalView(l, ms, held) {
  if (!Array.isArray(l) || !(+ms > 0)) return null;
  const h = rankOf(held);
  const rank = sprintMedalRank(l, ms);
  const shown = Math.max(h, rank);
  const next = shown < 3 ? { rank: shown + 1, at: l[shown], gapCs: Math.max(1, shownCs(ms) - Math.round(l[shown] / 10)) } : null;
  return { rank, held: h, shown, isNew: rank > h, next };
}

// A gap in hundredths as seconds: the shown time less the line, so it adds
// up with the times on screen; under 1000 s to the hundredth (BRONZE 999.99
// TO SILVER is 23 characters), from there in whole seconds, rounded up, and
// past 9999 s (a run left going for hours: a line run has no time cap)
// 9999+, so the line never grows past its width.
export const SPRINT_GAP_CAP_S = 9999;
export function sprintGapText(gapCs) {
  const cs = Math.max(1, Math.floor(+gapCs || 0));
  if (cs < 100000) return (cs / 100).toFixed(2);
  const s = Math.ceil(cs / 100);
  return s > SPRINT_GAP_CAP_S ? SPRINT_GAP_CAP_S + '+' : String(s);
}

// The line under a sprint's result (the lap panel, the finish toast, the
// card), as the medal word (with ! when this run raised it), its tone
// (b, s, g, or '' for none) and the rest:
//   8.33 TO BRONZE           no medal yet
//   BRONZE! 11.50 TO SILVER  earned on this run
//   SILVER 14.00 TO GOLD     held from before, this run slower
//   GOLD! / GOLD             nothing further
// At most 23 characters (a 375 px portrait phone's lap panel holds 25 at
// 11 px; tools/test_sim_race_offer_page.mjs measures it).
export function sprintMedalParts(view) {
  if (!view) return null;
  const word = view.shown ? SPRINT_MEDAL_NAMES[view.shown] + (view.isNew ? '!' : '') : '';
  const tone = view.shown ? 'bsg'[view.shown - 1] : '';
  const rest = view.next ? sprintGapText(view.next.gapCs) + ' TO ' + SPRINT_MEDAL_NAMES[view.next.rank] : '';
  return { word, tone, rest };
}

export function sprintMedalText(view) {
  const p = sprintMedalParts(view);
  return p ? [p.word, p.rest].filter(Boolean).join(' ') : '';
}

// One line of each form any time can make on any sprint and class (the
// same words, the gap's digits as 0): what the page test lays out at 375 px,
// each digit as the widest one in the font.
// Gap lengths: every width sprintGapText gives, at its edges.
const GAP_PROBES_MS = [0, 9, 10, 990, 999, 1000, 9990, 9999, 10000, 99990, 99999, 100000, 999990, 999999, 1000000,
  9999990, 9999999, 10000000, 99999990, 999990000, 1e12];
export function sprintMedalShapes() {
  const forms = new Map();
  for (const id of Object.keys(SPRINT_MEDAL_MS)) {
    for (const cls of Object.keys(SPRINT_MEDAL_MS[id])) {
      const l = SPRINT_MEDAL_MS[id][cls];
      const times = [];
      for (const at of l) for (const gap of GAP_PROBES_MS) times.push(at + gap, at - gap);
      for (const ms of times) for (let held = 0; held <= 3; held++) {
        const t = sprintMedalText(sprintMedalView(l, ms, held));
        const form = t.replace(/[0-9]/g, '0');
        if (t && !forms.has(form)) forms.set(form, t);
      }
    }
  }
  return [...forms.values()];
}

// The longest of them.
export function sprintMedalLongest() {
  return sprintMedalShapes().reduce((a, b) => (b.length > a.length ? b : a), '');
}

// The store: { v, medals: { 's.<sprint>.<class>': { r: 1-3, p: PHYS_VER } } }.
// The key has no physics version or track hash, so neither a physics release
// nor a board reset takes a medal away; p records the run's physics, and an
// entry from before SPRINT_MEDALS_FIRST_PHYS is dropped.
export function sprintMedalKey(id, cls) {
  return 's.' + String(id) + '.' + String(Math.floor(+cls));
}
const KEY_RE = /^s\.[a-z0-9-]{1,40}\.(65|75|85)$/;

export function emptySprintMedals() {
  return { v: SPRINT_MEDALS_VER, medals: Object.create(null) };
}

export function normalizeSprintMedals(raw) {
  const out = emptySprintMedals();
  const m = raw && typeof raw === 'object' && raw.medals && typeof raw.medals === 'object' ? raw.medals : null;
  if (!m) return out;
  for (const k of Object.keys(m)) {
    const e = m[k];
    if (!KEY_RE.test(k) || !e || typeof e !== 'object') continue;
    const r = rankOf(e.r), p = Math.floor(+e.p || 0);
    if (r && p >= SPRINT_MEDALS_FIRST_PHYS) out.medals[k] = { r, p };
  }
  return out;
}

// The medal kept for a sprint and class (0 none).
export function sprintMedalHeld(store, id, cls) {
  const e = store && store.medals && store.medals[sprintMedalKey(id, cls)];
  return e ? rankOf(e.r) : 0;
}

// Keeps a run's medal if it is better than the one held: never lowered, and
// refused for a run on physics before SPRINT_MEDALS_FIRST_PHYS. True when it
// changed.
export function recordSprintMedal(store, id, cls, rank, phys) {
  const r = rankOf(rank), p = Math.floor(+phys || 0);
  const k = sprintMedalKey(id, cls);
  if (!store || !store.medals || !r || p < SPRINT_MEDALS_FIRST_PHYS || !KEY_RE.test(k)) return false;
  if (r <= sprintMedalHeld(store, id, cls)) return false;
  store.medals[k] = { r, p };
  return true;
}

// storage: localStorage or a stand-in ({getItem, setItem}); a storage that
// throws (private mode, blocked) reads as empty and saves nothing.
export function loadSprintMedals(storage) {
  try {
    const s = storage && storage.getItem(SPRINT_MEDALS_KEY);
    return normalizeSprintMedals(s ? JSON.parse(s) : null);
  } catch (e) {
    return emptySprintMedals();
  }
}

// Saves, keeping the better medal of this store and the one on disk (another
// tab may have earned one since this one loaded). True when written.
export function saveSprintMedals(storage, store) {
  const disk = loadSprintMedals(storage);
  for (const k of Object.keys(disk.medals)) {
    const e = disk.medals[k], mine = store.medals[k];
    if (!mine || e.r > mine.r) store.medals[k] = e;
  }
  try {
    storage.setItem(SPRINT_MEDALS_KEY, JSON.stringify({ v: SPRINT_MEDALS_VER, medals: store.medals }));
    return true;
  } catch (e) {
    return false;
  }
}

// A finished sprint run: its medal view, the medal kept when this run raised
// it (from SPRINT_MEDALS_FIRST_PHYS on), and the line's parts, or null when
// the sprint has no lines for the class.
export function finishSprintMedal(storage, id, cls, ms, phys) {
  const l = sprintMedalLines(id, cls);
  if (!l || Math.floor(+phys || 0) < SPRINT_MEDALS_FIRST_PHYS) return null;
  const store = loadSprintMedals(storage);
  const view = sprintMedalView(l, ms, sprintMedalHeld(store, id, cls));
  if (!view) return null;
  if (view.isNew && recordSprintMedal(store, id, cls, view.rank, phys)) saveSprintMedals(storage, store);
  return { id: String(id), cls: Math.floor(+cls), view, ...sprintMedalParts(view) };
}
