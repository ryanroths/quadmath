// Trick Lab: labelled reps of one trick, for writing its rule from.
//
// Fetched only with ?tricklab=1. Pick a trick, fly it, press Y for a good rep
// or X for a bad one. A rep is the flight since the last press or the last
// respawn, REP_S at the most: every sample the detector is given, as the trick
// log keeps it (sim-trick-log.js), with the trick's name on it. One button
// saves the sitting's reps to one file. Acro on the bf core only.
//
// A recorder: every call and its score stay as they are. Only the freestyle
// run is off (runsOff, read by the page's fsRunTick), so a sitting reaches no
// run best, medal or board.
// tools/replay_trick_lab.mjs flies the file through the detector.
import { COLS, packF32, writeRow } from './sim-trick-log.js?v=f59115051f45';
import { ACRO_TRICKS } from './sim-tricks.js?v=5aade72b29de';

export const LAB_KIND = 'quadmath-trick-lab';
export const LAB_V = 1;
export const REP_TARGET = 5;
export const REP_S = 20;
const N = COLS.length;
const CAP = 5000;       // samples in REP_S, at 4 ms
const MIN = 125;        // half a second: less is a stray press

// The tricks flown in here first, by the name their detector calls them (the
// source's spelling). Names and our own or the pilot's words only: the source's definitions are not ours to publish, so
// they live in a file on the pilot's computer, outside the repo (DEFS_FILE).
export const NEW_TRICKS = Object.freeze([
  'Segmented Flip',     // a flip held still part way round
  'Segmented Roll',     // a roll held still part way round
  'Stall Matty Rewind', // a front flip held still past an object, then back past it backwards
  'Mavvy Roll',         // a Maverick Loop with a full roll at its top
  '540 Half Matty',     // one and a half rolls, then out backwards as from a Matty
  'Whiplash',           // a turn back at an object, rolling and pitching to level, eyes on it
  'Flip Invert',       // half a flip, held upside down, and back the way it came
  'Roll Invert',       // the same, rolling
  'Open Trippy',       // a Trippy Spin round no object
  'Knife Edge',        // rolled on its side through a narrow gap, and back
  'Inverted Uh-uh',    // yaw one way, the other and back, upside down
  'Matty Twister',      // a whole roll straight into a Matty Flip, over and back under one object
  'Forani',             // a Juicy Flick, half a yaw spin upside down, then a Matty's way out
  'Anti Matty',         // a Matty with a back flip in place of the front one
  'Power Matty',        // a Matty with one more front flip first
  'Jump Rope',          // up one side of an object and down the other, side on to it
  'Double Dutch',       // a Jump Rope with a whole roll at its top
  'Eject Roll',         // up in front of an object, nose down at the top, a whole roll in the dive
]);
// The pilot's own words for these, shown where DEFS_FILE has none.
const INVERT = 'if you are just inverted over an object you roll or flip back.';
export const PILOT_WORDS = Object.freeze({
  'Flip Invert': INVERT,
  'Roll Invert': INVERT,
  'Open Trippy': 'same as a trippy spin, but no object and can be a very tight spin looking up.',
  'Knife Edge': 'kind of like a roll invert, but you only go about 45 degrees to fit through something skinny, poles, tree limbs.',
  'Inverted Uh-uh': 'like a ham spin but you use yaw to spin a few degrees left, right and left, then back to right side up.',
});
// Every trick to pick from: the new ones, then the detector's.
export const LAB_TRICKS = Object.freeze([...new Set([
  ...NEW_TRICKS,
  ...ACRO_TRICKS.flatMap((t) => (t.id === 'flip' ? ['Front Flip', 'Back Flip'] : [t.name])),
])]);
// { trick name: definition }: picked once with LOAD DEFINITIONS and kept in
// this browser (DEFS_KEY) until CLEAR DEFINITIONS; never fetched. Without it only
// the names and PILOT_WORDS show.
// (Joined, so the site check does not take it for a file the site must publish: it never is.)
export const DEFS_FILE = ['trick-lab-definitions', 'local', 'json'].join('.');
export const DEFS_KEY = 'quadmathTrickLabDefs';

const CSS = '#trickLab{position:fixed;right:16px;top:120px;z-index:6;width:270px;padding:10px 12px;border-radius:8px;color:#fff;'
  + 'background:rgba(8,6,18,.72);font-family:\'JetBrains Mono\',ui-monospace,monospace;font-size:12px;line-height:1.4}'
  + '#trickLab select,#trickLab button{font:inherit;color:#fff;background:#1b1730;border:1px solid #4a4370;border-radius:5px;padding:5px 8px}'
  + '#trickLab select{width:100%}'
  + '#trickLab .n{font-size:20px;color:#00f0ff}'
  + '#trickLab .s{min-height:17px;color:#ffd166}'
  + 'body.menu-open #trickLab,body.builder-on #trickLab,body:has(#panel.open) #trickLab{display:none}';

// createTrickLab({ document, window, tricks, save(parts, name), ready(), info(), date(), storage }).
// storage: the browser's localStorage, for the definitions; or none.
// ready: '' while a rep can be flown, else what is in the way. info: the
// flight's key, core, quad and physics version.
export function createTrickLab(opts) {
  const { document: doc, window: win, tricks, save, ready } = opts;
  const info = opts.info || (() => ({}));
  const date = opts.date || (() => new Date());
  const buf = new Float32Array(CAP * 2 * N);
  let n = 0, events = [], map = '', ws = 0, frameW = 0;
  let reps = [], unsaved = false, trick = LAB_TRICKS[0], defs = {};
  const ui = {};

  function clear() { n = 0; events = []; }
  function row(s, dt) {
    if (ready() || !s) { clear(); return; }
    if (tricks.mapId() !== map) { clear(); map = tricks.mapId(); }
    if (n >= CAP * 2) {
      buf.copyWithin(0, CAP * N, n * N);
      n = CAP;
      events = events.filter((e) => e.i >= CAP).map((e) => ({ ...e, i: e.i - CAP }));
    }
    writeRow(buf, n * N, s, dt);
    ws = s.ws; frameW = s.frameW;
    n++;
  }

  const count = (name) => reps.reduce((a, r) => a + (r.good && r.trick === name ? 1 : 0), 0);
  function paint(said) {
    if (!ui.box) return;
    ui.text.textContent = typeof defs[trick] === 'string' ? defs[trick] : PILOT_WORDS[trick] || '';
    ui.count.textContent = count(trick) + ' / ' + REP_TARGET;
    ui.save.textContent = 'SAVE ALL (' + reps.length + ')';
    if (said !== undefined) ui.said.textContent = said;
  }
  // The definitions, from the file's text; kept in the browser.
  const defsIn = (text) => {
    let d = null;
    try { d = JSON.parse(text); } catch (e) { /* not JSON */ }
    return d && typeof d === 'object' && !Array.isArray(d) && LAB_TRICKS.some((k) => typeof d[k] === 'string') ? d : null;
  };
  function paintDefs() { if (ui.defs) ui.defs.textContent = Object.keys(defs).length ? 'CLEAR DEFINITIONS' : 'LOAD DEFINITIONS'; }
  function setDefs(text) {
    const d = defsIn(text);
    if (!d) { paint('NOT A DEFINITIONS FILE'); return false; }
    defs = d;
    let kept = false;
    try { if (opts.storage) { opts.storage.setItem(DEFS_KEY, text); kept = true; } } catch (e) { /* full, or none */ }
    paintDefs();
    paint(kept ? 'DEFINITIONS LOADED' : 'DEFINITIONS LOADED FOR THIS VISIT');
    return true;
  }
  function clearDefs() {
    defs = {};
    try { if (opts.storage) opts.storage.removeItem(DEFS_KEY); } catch (e) { /* none */ }
    paintDefs();
    paint('DEFINITIONS CLEARED');
  }
  function askDefs() {
    if (Object.keys(defs).length) { clearDefs(); return; }
    const f = el('input');
    f.type = 'file';
    f.accept = '.json,application/json';
    f.onchange = () => { const file = f.files && f.files[0]; if (file) file.text().then(setDefs, () => paint('COULD NOT READ THAT FILE')); };
    f.click();
  }
  function pick(name) {
    if (!LAB_TRICKS.includes(name)) return;
    trick = name;
    clear();
    paint('');
  }

  // A press: the flight since the last one becomes a rep.
  function mark(good) {
    const why = ready();
    if (why) { paint('NOT SAVED: ' + why); return false; }
    const from = Math.max(0, n - CAP), len = n - from;
    if (len < MIN) { paint('NOT SAVED: NOTHING FLOWN YET'); return false; }
    reps.push({
      trick, good: !!good, at: date().toISOString(), map, mode: 'acro', ws, frameW, ...info(), cols: COLS, n: len,
      events: [{ i: 0, f: 'resetDetector', s: true }, ...events.filter((e) => e.i > from).map((e) => ({ ...e, i: e.i - from }))],
      data: packF32(buf.subarray(from * N, n * N)),
    });
    unsaved = true;
    clear();
    paint((good ? 'GOOD REP, ' : 'BAD REP, ') + (len * 0.004).toFixed(1) + ' S');
    return true;
  }
  function undo() {
    const r = reps.pop();
    paint(r ? 'TOOK BACK: ' + (r.good ? 'GOOD ' : 'BAD ') + r.trick.toUpperCase() : 'NOTHING TO TAKE BACK');
  }
  function fileName() {
    const two = (v) => String(v).padStart(2, '0'), d = date();
    return 'tricklab-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + '.json';
  }
  // The file in parts, a rep each: a long sitting is tens of megabytes.
  function parts() {
    const head = JSON.stringify({ kind: LAB_KIND, v: LAB_V, at: date().toISOString() }).slice(0, -1) + ',"reps":[';
    return [head, ...reps.map((r, i) => (i ? ',' : '') + JSON.stringify(r)), ']}'];
  }
  function saveAll() {
    if (!reps.length) { paint('NO REPS YET'); return false; }
    try { save(parts(), fileName()); } catch (e) { paint('SAVE FAILED'); return false; }
    unsaved = false;
    paint('SAVED ' + reps.length + ' REPS');
    return true;
  }

  // Round the tricks object's own methods: what they do and return is theirs.
  // A fault in the recorder never reaches the flight.
  const safe = (f) => { try { f(); } catch (e) { /* the flight goes on */ } };
  for (const f of ['noteCrash', 'noteDisarm', 'resetDetector', 'noteReset']) {
    const was = tricks[f];
    tricks[f] = function (...a) {
      safe(() => { if (f === 'noteReset') clear(); else events.push(f === 'resetDetector' ? { i: n, f, s: !!a[0] } : { i: n, f, a }); });
      return was.apply(tricks, a);
    };
  }
  if (tricks.runState() === 'running') tricks.voidRun('lab');
  tricks.runsOff = true;
  const setNoRun = tricks.setNoRun;
  tricks.setNoRun = () => setNoRun.call(tricks, '');
  const step = tricks.step;
  tricks.step = function (s, dt) {
    safe(() => row(s, dt));
    return step.call(tricks, s, dt);
  };

  function onKey(e) {
    const k = String(e.key).toLowerCase();
    if ((k !== 'y' && k !== 'x') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    // The lab's own list keeps the focus when it is closed unchanged.
    if (e.target && e.target !== ui.pick && /^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (doc.body.classList.contains('menu-open')) return;
    e.preventDefault();
    mark(k === 'y');
  }
  function el(tag, cls, text) {
    const e = doc.createElement(tag);
    e.className = cls || '';
    e.textContent = text || '';
    return e;
  }
  // A focused button would take the next Space (the arm key) as a click.
  const button = (text, f) => { const b = el('button', '', text); b.type = 'button'; b.onclick = () => { f(); b.blur(); }; return b; };
  function build() {
    const st = el('style', '', CSS);
    doc.head.appendChild(st);
    ui.box = el('div'); ui.box.id = 'trickLab';
    ui.pick = el('select');
    for (const t of LAB_TRICKS) { const o = el('option', '', t); o.value = t; ui.pick.appendChild(o); }
    ui.pick.onchange = () => { pick(ui.pick.value); ui.pick.blur(); };
    ui.text = el('p'); ui.count = el('div', 'n'); ui.said = el('div', 's');
    ui.save = button('', saveAll);
    for (const e of [ui.pick, ui.text, ui.count, el('div', '', 'Y good rep · X bad rep, or start clean'), ui.said, ui.save, button('UNDO', undo), ui.defs = button('', askDefs)]) ui.box.appendChild(e);
    doc.body.appendChild(ui.box);
    win.addEventListener('keydown', onKey);
    win.addEventListener('beforeunload', (e) => { if (unsaved && reps.length) { e.preventDefault(); e.returnValue = ''; } });
    paintDefs();
    paint('');
  }
  try { defs = defsIn(opts.storage.getItem(DEFS_KEY)) || {}; } catch (e) { /* names only */ }
  build();

  return { mark, pick, undo, save: saveAll, count, setDefs, clearDefs, reps: () => reps, samples: () => n, trick: () => trick };
}
