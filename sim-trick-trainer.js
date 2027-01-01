// The Trick Trainer: pick a trick, watch it flown by a ghost with its sticks,
// try it, and hear in one line what a near miss failed (sim-trick-judge.js).
// Its own screen from the front door (sim.html openTrainer), Acro on the
// Betaflight core. It scores nothing and keeps one thing of its own:
// how the last five tries at each trick went, a miss with its numbers
// (TRAINER_KEY). The same miss three times in those gets a tip (sim-trick-tip.js).
//
// The ghosts come from a rep pack: one file of the pilot's own flights, made
// on their computer (tools/build_rep_pack.mjs), picked or dropped in here and
// kept in this browser until cleared. It is flight data: it never leaves the
// browser, and this file has no way to send anything
// (tools/test_sim_trick_trainer.mjs). Without a pack all else works the same.
export { makeTrainerQuad } from './sim-trainer-quad.js?v=66e88d555426';
import { noteOf, readNote, readRanges, repeated, tipLine } from './sim-trick-tip.js?v=e9f14bce300c';
import { createJudge, JUDGED } from './sim-trick-judge.js?v=382fe0a26174';

export const TRAINER_KEY = 'quadmathSimTrickTrainer';
export const LAST = 5, NEED = 3; // learned: NEED clean of the last LAST

// The tricks taught, easiest first. spot: where a try starts, on the ground
// ([x, y], sim-core metres) and the way it faces (degrees, left of +x);
// target: the boxes of the object it faces, from the map and no flight.
const BAR = Object.freeze([-9.04, 4.8, 2.5, -8.96, 7.2, 2.58]), DOOR = Object.freeze([-3.57, -13.5, 4.2, 0.27, -13.1, 4.65]), DOOR2 = Object.freeze([-3.45, -13.75, 4.2, 0.15, -13.5, 6]);
export const LESSONS = Object.freeze([
  Object.freeze({ id: 'matty', map: 'playground', mapName: 'on the Playground', where: 'the bar on the Playground', spot: [-3, 5.4], face: 180, target: [BAR], how: 'Fly over the bar, front flip, then go back under it backwards.' }),
  Object.freeze({ id: 'antimatty', map: 'playground', mapName: 'on the Playground', where: 'the bar on the Playground', spot: [-3, 5.4], face: 180, target: [BAR], how: 'Fly over the bar, back flip a little past level, then go back under it backwards.' }),
  Object.freeze({ id: 'halfmatty', map: 'depot', mapName: 'in the Warehouse', where: 'the dock door in the Warehouse', spot: [-1.65, -5.3], face: -90, target: [DOOR, DOOR2], how: 'Fly at the beam over the dock door, half roll to upside down, then push forward and go under it backwards.' }),
]);
export const lessonName = (l) => JUDGED[l.id].name;

// ---------- Progress ----------
export function loadProgress(storage) {
  const out = {};
  try {
    const v = JSON.parse(storage.getItem(TRAINER_KEY) || '{}');
    for (const l of LESSONS) {
      const p = v && v[l.id];
      if (p && Array.isArray(p.last)) {
        const last = p.last.slice(-LAST).map((x) => (x ? 1 : 0)), why = Array.isArray(p.why) && p.why.length === p.last.length ? p.why.slice(-LAST) : [];
        out[l.id] = { last, why: last.map((x, i) => (x ? null : readNote(why[i]))), learned: !!p.learned, told: typeof p.told === 'string' ? p.told : '' };
      }
    }
  } catch (e) { /* none kept */ }
  return out;
}
export function saveProgress(storage, p) {
  try { storage.setItem(TRAINER_KEY, JSON.stringify(p)); } catch (e) { /* this visit only */ }
}
// One try in: clean or a miss that was told. True when this one made it learned.
// why: the miss, as noteOf has it.
export function noteTry(p, id, clean, why = null) {
  const m = p[id] || (p[id] = { last: [], why: [], learned: false, told: '' });
  m.last = [...m.last, clean ? 1 : 0].slice(-LAST);
  m.why = [...m.why, clean ? null : why].slice(-LAST);
  const r = repeated(m.why);
  if (m.told && !(r && r.k === m.told)) m.told = ''; // another miss, or over it: told again if it comes back
  if (m.learned || cleanOf(p, id) < NEED) return false;
  return (m.learned = true);
}
// The tip due after those tries, once each time a miss sets in: '' for none.
export function dueTip(p, id, good) {
  const m = p[id], r = m && repeated(m.why);
  if (!r || m.told === r.k) return '';
  m.told = r.k;
  return tipLine(id, r, m.last.length, good, JUDGED[id].maxS);
}
export function cleanOf(p, id) { return p[id] ? p[id].last.reduce((a, b) => a + b, 0) : 0; }
export function progressLine(p, id) {
  const m = p[id];
  if (!m || !m.last.length) return m && m.learned ? 'Learned' : 'Not tried yet';
  return (m.learned ? 'Learned · ' : '') + cleanOf(p, id) + ' clean of the last ' + m.last.length + (m.learned ? '' : ' · ' + NEED + ' of ' + LAST + ' to learn');
}

// ---------- Sticks as buttons ----------
// One push past PUSH is one step, and the stick has to come back inside
// CENTRE before the next: a stick held over as a screen opens does nothing.
export const PUSH = 0.6, CENTRE = 0.3;
export function stepStick(state, s) {
  const r = Number(s.r) || 0, p = Number(s.p) || 0, big = Math.max(Math.abs(r), Math.abs(p));
  if (big < CENTRE) return { state: { ready: true }, push: null };
  if (!state || !state.ready || big < PUSH) return { state: state || { ready: false }, push: null };
  return { state: { ready: false }, push: Math.abs(p) >= Math.abs(r) ? (p > 0 ? 'up' : 'down') : r > 0 ? 'right' : 'left' };
}

// ---------- The rep pack ----------
// { kind, v, made, clips: [{ trick (its id), map, geo, at, hz, n, p0, call,
// camDeg, quad (the class flown, when known), data }] }. data: base64 of n rows of 16-bit whole numbers: the
// position from p0 in 1 / POS of a scene unit, then the attitude (scene, x y z
// w) and the sticks (roll, pitch, yaw, throttle) in 1 / 32767. call: the
// second the trick was called at. good, when it has one: { trick: { measure:
// [lowest, first quarter, third quarter, highest] } } over all the pilot's
// good reps, not only these (sim-trick-tip.js rangesOf).
export const PACK_KIND = 'quadmath-rep-pack', PACK_V = 1;
export const PACK_COLS = 11, PACK_HZ = 125;
const POS = 200, ONE = 32767, MAX_FILE = 64 * 1024 * 1024;

function toB64(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x6000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x6000));
  return btoa(s);
}
// rows: [[x, y, z, qx, qy, qz, qw, roll, pitch, yaw, throttle], ...], PACK_HZ a second.
export function packClip(head, rows) {
  const v = new DataView(new ArrayBuffer(rows.length * PACK_COLS * 2)), p0 = rows[0].slice(0, 3);
  rows.forEach((r, i) => r.forEach((x, c) => {
    const n = Math.round(c < 3 ? (x - p0[c]) * POS : x * ONE);
    if (!(Math.abs(n) <= 32767)) throw new Error('out of range: column ' + c + ', row ' + i);
    v.setInt16((i * PACK_COLS + c) * 2, n, true);
  }));
  return { ...head, hz: PACK_HZ, n: rows.length, p0, data: toB64(new Uint8Array(v.buffer)) };
}
// A pack's text, checked: { made, clips } with each clip's rows read, or an Error whose words can be shown.
export function readPack(text) {
  const bad = (why) => { throw new Error(why); };
  if (typeof text !== 'string' || text.length > MAX_FILE) bad('That file is too big for a rep pack');
  let p = null;
  try { p = JSON.parse(text); } catch (e) { bad('That is not a rep pack'); }
  if (!p || p.kind !== PACK_KIND) bad('That is not a rep pack');
  if (p.v !== PACK_V) bad('That rep pack is from another version');
  const clips = [];
  for (const c of Array.isArray(p.clips) ? p.clips : []) {
    const ok = c && typeof c.trick === 'string' && typeof c.map === 'string' && c.hz > 0 && c.n > 1 && c.n < 1e5 && Array.isArray(c.p0) && c.p0.length === 3 && c.p0.every(Number.isFinite) && typeof c.data === 'string';
    let bytes = null;
    try { bytes = ok ? Uint8Array.from(atob(c.data), (ch) => ch.charCodeAt(0)) : null; } catch (e) { bytes = null; }
    if (!bytes || bytes.length !== c.n * PACK_COLS * 2) bad('That rep pack is damaged');
    const d = new DataView(bytes.buffer), rows = new Float32Array(c.n * PACK_COLS);
    for (let i = 0; i < rows.length; i++) { const n = d.getInt16(i * 2, true), k = i % PACK_COLS; rows[i] = k < 3 ? c.p0[k] + n / POS : n / ONE; }
    clips.push({ trick: c.trick, map: c.map, geo: String(c.geo || ''), camDeg: Number.isFinite(c.camDeg) ? c.camDeg : 25, frame: +(/^whoop(\d\d)$/.exec(c.quad) || [])[1] || 0, call: +c.call || 0, hz: c.hz, n: c.n, s: (c.n - 1) / c.hz, rows });
  }
  if (!clips.length) bad('That rep pack is empty');
  return { made: String(p.made || ''), clips, good: readRanges(p.good) };
}
// The clip at t seconds in, between its rows, into out: { x, y, z, qx, qy, qz, qw, r, p, y: yaw as `yaw`, t }.
export function clipAt(c, t, out = {}) {
  const f = Math.max(0, Math.min(c.n - 1, t * c.hz)), i = Math.min(c.n - 2, Math.floor(f)), u = f - i, a = i * PACK_COLS, b = a + PACK_COLS, R = c.rows;
  const at = (k) => R[a + k] + (R[b + k] - R[a + k]) * u;
  let dot = 0;
  for (let k = 3; k < 7; k++) dot += R[a + k] * R[b + k];
  const g = dot < 0 ? -1 : 1, q = [3, 4, 5, 6].map((k) => R[a + k] * (1 - u) + g * R[b + k] * u), h = Math.hypot(...q) || 1;
  out.x = at(0); out.y = at(1); out.z = at(2);
  out.qx = q[0] / h; out.qy = q[1] / h; out.qz = q[2] / h; out.qw = q[3] / h;
  out.r = at(7); out.p = at(8); out.yaw = at(9); out.t = at(10);
  return out;
}

// Where the outside view sits from the ghost, scene units: behind and beside
// the way it flies to the object, and level, so the flips are seen turning.
// One place for the whole clip, so nothing but the ghost turns: of the places
// tried, the first with the map's boxes (scene units, { min, max }) in the way
// for the least time.
const VIEW_TURNS = [0, -70, -15, -55, 15, -85, 30, -100], VIEW_UPS = [1.2, 2.2];
export function viewFrom(c, boxes = []) {
  const A = clipAt(c, 0), B = clipAt(c, Math.max(0.5, c.call - 1)), dx = B.x - A.x, dz = B.z - A.z, h = Math.hypot(dx, dz) || 1, fx = dx / h, fz = dz / h;
  const x = -fx * 3.4 - fz * 2.4, z = -fz * 3.4 + fx * 2.4, path = [];
  for (let t = 0; t <= c.s; t += 0.04) path.push(clipAt(c, t));
  let best = null, least = Infinity;
  for (const up of VIEW_UPS) for (const turn of VIEW_TURNS) {
    const a = turn * Math.PI / 180, off = [x * Math.cos(a) + z * Math.sin(a), up, z * Math.cos(a) - x * Math.sin(a)];
    let n = 0;
    for (const p of path) if (n < least && (p.y + up < 0.15 || boxes.some((b) => inTheWay(p, off, b)))) n++;
    if (n < least) { least = n; best = off; }
    if (!n) return best;
  }
  return best;
}
// Whether a box, with 0.1 round it, is between the ghost (0.3 out from its middle) and the view.
function inTheWay(p, off, b) {
  let t0 = 0.3 / Math.hypot(off[0], off[1], off[2]), t1 = 1;
  for (const [k, d] of [['x', off[0]], ['y', off[1]], ['z', off[2]]]) {
    const lo = b.min[k] - 0.1 - p[k], hi = b.max[k] + 0.1 - p[k];
    if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return false; continue; }
    t0 = Math.max(t0, Math.min(lo / d, hi / d)); t1 = Math.min(t1, Math.max(lo / d, hi / d));
    if (t0 > t1) return false;
  }
  return true;
}

// The pack's text in this browser: one, the last loaded. Each call gives a promise.
export function createPackStore(idb) {
  const open = () => new Promise((ok, no) => {
    const q = idb.open('quadmath-trick-trainer', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('pack');
    q.onsuccess = () => ok(q.result);
    q.onerror = q.onblocked = () => no(q.error || new Error('blocked'));
  });
  const run = async (mode, f) => {
    const db = await open();
    try {
      return await new Promise((ok, no) => {
        const tx = db.transaction('pack', mode), q = f(tx.objectStore('pack'));
        tx.oncomplete = () => ok(q.result);
        tx.onerror = tx.onabort = () => no(tx.error);
      });
    } finally { db.close(); }
  };
  return {
    get: () => run('readonly', (s) => s.get('text')),
    set: (text) => run('readwrite', (s) => s.put(text, 'text')),
    clear: () => run('readwrite', (s) => s.delete('text')),
  };
}

// ---------- The screen ----------
const SPEEDS = [1, 0.5, 0.25], SPEED_NAMES = ['1x', '1/2', '1/4'];
const PAUSE_S = 0.8;     // the ghost holds its last pose before it flies again
const SAY_MS = 5000;
const OFF_S = 0.6;       // disarmed this long: back to the start

const BETWEEN = 'body:has(#trainer.on[data-phase=fly]):not(:has(#trFlyRow[style*=none]))';
const CSS = '#trainer{position:fixed;inset:0;z-index:21;display:none;pointer-events:none;color:var(--txt);font-size:15px;line-height:1.4}'
  + '#trainer.on{display:block}'
  + '#trainer .tr-card{pointer-events:auto;box-sizing:border-box;background:var(--glass);border:1px solid var(--line);border-radius:16px;padding:16px}'
  + '#trainer h2{margin:0 0 4px;font-size:20px}#trainer p{margin:0 0 10px}#trainer small{display:block;font-size:13px;color:var(--dim)}'
  + '#trainer button{margin-top:0;min-height:44px;padding:8px 14px;border:1px solid var(--line);border-radius:10px;background:rgba(8,9,12,.55);color:var(--txt);font:inherit;cursor:pointer}'
  + '#trainer button.lit{border-color:var(--orange);box-shadow:inset 0 0 0 1px var(--orange)}'
  + '#trList{display:none;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,94vw);max-height:94vh;overflow:auto}'
  + '#trainer[data-phase=list]{pointer-events:auto;background:rgba(8,10,14,.6)}#trainer[data-phase=list] #trList{display:block}'
  + '#trList .tr-pick{display:block;width:100%;margin:0 0 8px;text-align:left;font-weight:700}#trList .tr-pick small{font-weight:400}'
  + '#trainer .tr-row{display:flex;flex-wrap:wrap;gap:8px}#trainer .tr-row button{width:auto;flex:1 1 auto}'
  + '#trWatch{display:none;position:absolute;left:50%;top:max(12px,env(safe-area-inset-top,0px));transform:translateX(-50%);width:min(560px,94vw);padding:10px 14px!important}#trWatch p{margin:0 0 6px!important}'
  + '#trainer[data-phase=watch] #trWatch{display:block}'
  + '#trSticks{display:none;position:absolute;right:16px;bottom:56px;padding:10px!important}#trainer[data-phase=watch].ghost #trSticks{display:block}'
  + '#trSticks canvas{position:static!important;display:block}'
  + '#trFly{display:none;position:absolute;left:50%;top:max(12px,env(safe-area-inset-top,0px));transform:translateX(-50%);padding:8px 14px!important;text-align:center;max-width:94vw}#trFly:has(#trTip.show){width:max-content}'
  + '#trainer[data-phase=fly] #trFly{display:block}'
  + '#trainer #trTip{display:none;margin:8px auto 0;max-width:560px;font-size:16px;font-weight:600}#trainer #trTip.show{display:block}'
  + '#trSay{position:absolute;left:50%;top:24%;transform:translateX(-50%);width:max-content;max-width:min(720px,92vw);box-sizing:border-box;padding:10px 18px;border-radius:12px;'
  + 'background:rgba(8,10,14,.82);font-size:22px;font-weight:700;text-align:center;opacity:0}#trSay.show{opacity:1}#trSay.good{color:#7dffb0}'
  // The tip makes the card reach down to the miss line, on all but a tall screen: the tip goes first.
  + '@media (max-height:960px),(max-width:1200px){#trainer:has(#trTip.show) #trSay{display:none}}'
  // The keys, the flight's readouts and the touch sticks have no use before a try, and sit over the ghost's view.
  + 'body:has(#trainer.on:not([data-phase=fly])) :is(#legend,#feelHud,.osd,#touchBtns,#touchLayer,#touchLandscape,#stickOverlay){visibility:hidden!important}'
  // The same between tries (the card's buttons are there only while disarmed): all but the touch controls and
  // the arm hint, which says why it will not arm and takes the status card's place. Back at the next arm.
  + `${BETWEEN} :is(#legend,#feelHud .feel-meta,.osd,#touchLandscape,#stickOverlay){visibility:hidden!important}`
  + `${BETWEEN}:not(.touch-on) #hudArmSlot{bottom:0}`
  // ACRO is in that card: out of Acro the trainer asks for it, so it alone stays, over the arm hint.
  + `${BETWEEN}:not(.touch-on) #hudAcro:not(.on){visibility:visible;position:absolute;right:0;bottom:66px}`
  // Where the card would reach MENU and the touch bar, it sits under them, and the miss line under it, over the arm hint.
  + `@media (max-width:1200px){${BETWEEN} #trFly{top:calc(max(12px,env(safe-area-inset-top,0px)) + 42px);width:max-content}${BETWEEN} #trSay{top:auto;bottom:124px}}`
  + `@media (max-width:1200px) and (max-height:480px){${BETWEEN} #trSay{top:224px;bottom:auto}${BETWEEN}:not(.touch-on) #hudArmSlot{bottom:-44px}${BETWEEN}:not(.touch-on) #hudAcro:not(.on){bottom:-10px}}`
  + '#trainer .tr-pack{display:block;width:auto;min-height:0;margin:0 0 8px;padding:4px 0;border:0;background:none;color:var(--txt);font-size:13px;text-align:left;text-decoration:underline}#trainer .tr-pack.bad{color:var(--orange)}#trFly .tr-pack{margin:6px auto 0;text-align:center}'
  + '@media (max-height:480px){#trWatch p:has(#trGhost),#trWatch p:has(#trWatchPad){display:none}}'
  + 'body.menu-open #trainer{display:none!important}#trFlyRow{justify-content:center;margin-top:8px}';

// createTrainer(o): document, storage, idb (or null), sticks(canvas) the
// page's stick overlay for one canvas, and what it asks of the page:
//   place(lesson) the map and the quad on its spot, false when it cannot;
//   geo() the map's version now; fly(how) the hold lifted for a try
//   (how: 'arm' when the arm switch did it); home() back to the front door;
//   blocked() why a try would not count ('' when it would); toast(text).
export function createTrainer(o) {
  const doc = o.document, progress = loadProgress(o.storage), store = o.idb ? createPackStore(o.idb) : null;
  const judge = createJudge();
  let phase = '', sel = 0, pack = null, clip = null, t = 0, speed = 0, view = 'out', stick = {}, sayUntil = 0, off = -1, armed = false, busy = false, lineWas = '';
  const pose = {};
  const root = doc.createElement('div');
  root.id = 'trainer';
  root.innerHTML = '<style>' + CSS + '</style>'
    + '<div class="tr-card" id="trList" role="dialog" aria-label="Trick Trainer"><h2>Trick Trainer</h2><p id="trPad"></p><div id="trPicks"></div>'
    + '<button type="button" class="tr-pack" id="trPack" aria-live="polite"></button><div class="tr-row"><button type="button" id="trLoad">Load rep pack</button>'
    + '<button type="button" id="trClear">Clear rep pack</button><button type="button" id="trHome">Home</button></div></div>'
    + '<input type="file" id="trFile" accept=".json,application/json" hidden>'
    + '<div class="tr-card" id="trWatch"><h2 id="trName"></h2><p id="trHow"></p><p><small id="trGhost"></small></p><button type="button" class="tr-pack" id="trPackW" aria-live="polite"></button><div class="tr-row">'
    + '<button type="button" id="trGo">Try it</button><button type="button" id="trSpeed"></button><button type="button" id="trView"></button><button type="button" id="trLoadW">Load rep pack</button><button type="button" id="trBack">Back</button></div>'
    + '<p style="margin:8px 0 0"><small id="trWatchPad"></small></p></div>'
    + '<div class="tr-card" id="trSticks"><small>Ghost\'s sticks</small><canvas></canvas></div>'
    + '<div class="tr-card" id="trFly"><b id="trFlyName"></b><small id="trFlyLine"></small><p id="trTip" role="status" aria-live="polite"></p><button type="button" class="tr-pack" id="trPackF" aria-live="polite"></button>'
    + '<div class="tr-row" id="trFlyRow"><button type="button" id="trAgain">Watch</button><button type="button" id="trLoadF">Load rep pack</button><button type="button" id="trNext"></button></div></div>'
    + '<div id="trSay" role="status" aria-live="polite"></div>';
  doc.body.appendChild(root);
  const $ = (id) => doc.getElementById(id), lesson = () => LESSONS[sel];
  const overlay = o.sticks ? o.sticks(root.querySelector('canvas')) : null;
  if (overlay) overlay.place({ vw: 800, vh: 600, dpr: o.dpr });
  const set = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };

  LESSONS.forEach((l, i) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'tr-pick'; b.id = 'trPick' + i;
    b.innerHTML = '<span></span><small></small>';
    b.onclick = () => { sel = i; watch(); };
    $('trPicks').appendChild(b);
  });
  // Every card's way to the file picker; the focus is let go, so a later Space or Enter is not another press of it.
  for (const id of ['trPack', 'trPackW', 'trPackF', 'trLoad', 'trLoadW', 'trLoadF']) $(id).onclick = () => { $(id).blur(); $('trFile').click(); };
  $('trFile').onchange = () => { const f = $('trFile').files[0]; $('trFile').value = ''; if (f) take(f); };
  $('trClear').onclick = async () => {
    try { if (store) await store.clear(); pack = null; clip = null; packNote('Ghosts cleared from this browser. Click here to load a rep pack.'); } catch (e) { packNote('This browser would not clear them.', true); }
    paint();
  };
  $('trHome').onclick = () => close(true);
  $('trGo').onclick = () => fly('click');
  $('trView').onclick = () => push('right');
  $('trBack').onclick = () => push('left');
  $('trAgain').onclick = () => push('left');
  $('trNext').onclick = () => push('right');
  // A pack dropped anywhere on the page while this is up. In flight it is only kept from opening as a page of its own.
  doc.addEventListener('dragover', (e) => { if (phase) e.preventDefault(); });
  doc.addEventListener('drop', (e) => { if (!phase) return; e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f && !(phase === 'fly' && armed)) take(f); });

  // What the pack line says on every card: how many ghosts, or why none.
  let note = 'Looking for the ghosts kept in this browser.', noteBad = false;
  const packNote = (text, bad = false) => { note = text; noteBad = bad; };
  const count = () => pack.clips.length + (pack.clips.length === 1 ? ' ghost' : ' ghosts');
  const NONE = 'No ghosts loaded. Click here to load your rep pack.';
  async function take(file) {
    if (busy) return;
    busy = true;
    try {
      if (file.size > MAX_FILE) throw new Error('That file is too big for a rep pack');
      const text = await file.text();
      pack = readPack(text);
      packNote(count() + ' loaded.');
      if (phase === 'watch') pickClip();
      paint(); // shown before the browser has kept it
      let kept = false;
      try { if (store) { await store.set(text); kept = true; } } catch (e) { /* this visit only */ }
      packNote(count() + ' loaded' + (kept ? ', and kept in this browser.' : ' for this visit: this browser would not keep them.'));
    } catch (e) { packNote('Not loaded: ' + e.message + '. ' + (pack ? (pack.clips.length === 1 ? 'The ghost' : 'The ' + count()) + ' from before stayed loaded.' : 'Click here to pick another file.'), true); }
    busy = false;
    paint();
  }
  // The pack kept from before, once.
  const kept = (async () => {
    let text = null, why = '';
    try { text = store && await store.get(); } catch (e) { why = 'This browser would not open its kept ghosts'; }
    if (pack || busy) return; // one was loaded meanwhile
    try { if (text) pack = readPack(text); } catch (e) { why = 'The kept ghosts could not be read: ' + e.message; }
    packNote(pack ? count() + ' loaded.' : why ? why + '. Click here to load your rep pack.' : NONE, !!why);
    if (pack && phase === 'watch') pickClip();
    paint();
  })();

  function paint() {
    root.dataset.phase = phase;
    root.classList.toggle('on', !!phase);
    root.classList.toggle('ghost', !!clip);
    doc.body.classList.toggle('trainer-on', !!phase);
    if (!phase) return;
    LESSONS.forEach((l, i) => {
      const b = $('trPick' + i), has = pack && pack.clips.some((c) => c.trick === l.id && c.map === l.map);
      b.classList.toggle('lit', i === sel);
      b.children[0].textContent = lessonName(l);
      b.children[1].textContent = l.mapName[0].toUpperCase() + l.mapName.slice(1) + ' · ' + progressLine(progress, l.id) + (has ? ' · ghost' : '');
    });
    for (const id of ['trPack', 'trPackW', 'trPackF']) { set(id, note); $(id).classList.toggle('bad', noteBad); }
    $('trClear').style.display = pack ? '' : 'none';
    $('trLoadW').style.display = clip ? 'none' : '';
    $('trLoadF').style.display = pack ? 'none' : '';
    const why = o.blocked();
    set('trPad', 'Pitch up or down moves, roll right picks, roll left goes home.' + (why ? ' ' + why + '.' : ''));
    const l = lesson();
    set('trName', lessonName(l)); set('trHow', l.how);
    set('trGhost', !clip ? 'This one is flown ' + l.mapName + '.' + (pack ? ' No ghost for it in the pack.' : '') : clip.geo && clip.geo !== o.geo() ? 'Ghost flown on an older version of this map.' : 'Ghost, on ' + l.where + '.');
    set('trSpeed', 'Speed ' + SPEED_NAMES[speed]); set('trView', view === 'out' ? 'View: outside' : 'View: from the quad');
    $('trSpeed').style.display = $('trView').style.display = clip ? '' : 'none';
    padLine();
    set('trFlyName', lessonName(l));
    const n = LESSONS[(sel + 1) % LESSONS.length];
    set('trNext', 'Next: ' + lessonName(n) + ', ' + n.mapName);
    flyLine();
  }
  function padLine() {
    set('trWatchPad', o.padWhy() || 'Arm to try it · ' + (clip ? 'pitch: speed · roll right: view · ' : '') + 'roll left: back');
  }
  function flyLine() {
    const why = o.blocked();
    lineWas = why;
    $('trFlyRow').style.display = $('trPackF').style.display = armed ? 'none' : '';
    set('trFlyLine', why || progressLine(progress, lesson().id) + (armed ? '' : ' · Arm to try · roll left: watch · roll right: next trick'));
  }

  function say(text, good) {
    const el = $('trSay');
    el.textContent = text;
    el.className = 'show' + (good ? ' good' : '');
    sayUntil = o.now() + SAY_MS;
  }
  function tip(text) { set('trTip', text); $('trTip').classList.toggle('show', !!text); }
  function hush() { sayUntil = 0; $('trSay').className = ''; }

  function list() { phase = 'list'; clip = null; judge.pick(''); hush(); stick = {}; paint(); }
  function watch() {
    const l = lesson();
    if (!o.place(l)) return list();
    judge.pick(''); hush();
    phase = 'watch'; stick = {}; t = 0; armed = false; off = -1;
    pickClip();
    paint();
    return true;
  }
  // The picked trick's ghost, from its start: one flown on this version of the map first.
  function pickClip() {
    const l = lesson();
    t = 0;
    clip = pack ? pack.clips.find((c) => c.trick === l.id && c.map === l.map && c.geo === o.geo()) || pack.clips.find((c) => c.trick === l.id && c.map === l.map) || null : null;
    if (clip) pose.off = viewFrom(clip, o.boxes ? o.boxes() : []);
  }
  function fly(how) {
    if (phase !== 'watch') return;
    phase = 'fly'; clip = null; armed = false; off = OFF_S; stick = {}; tip('');
    judge.pick(lesson().id, lesson().target);
    paint();
    o.fly(how);
  }
  function close(home) {
    if (!phase) return;
    phase = ''; clip = null; judge.pick(''); hush(); paint();
    if (home) o.home();
  }

  // One step of a stick, or its key.
  function push(p) {
    if (phase === 'list') {
      if (p === 'up' || p === 'down') { sel = Math.max(0, Math.min(LESSONS.length - 1, sel + (p === 'up' ? -1 : 1))); paint(); }
      else if (p === 'right') watch();
      else close(true);
    } else if (phase === 'watch') {
      if (p === 'left') list();
      else if (clip && p === 'right') { view = view === 'out' ? 'fpv' : 'out'; paint(); }
      else if (clip) { speed = p === 'down' ? Math.min(SPEEDS.length - 1, speed + 1) : speed ? speed - 1 : 0; paint(); }
    } else if (phase === 'fly' && !armed) {
      if (p === 'left') watch();
      else if (p === 'right') { sel = (sel + 1) % LESSONS.length; watch(); }
    }
  }
  $('trSpeed').onclick = () => { speed = (speed + 1) % SPEEDS.length; paint(); };

  const called = (calls) => !!calls && calls.some((c) => c.id === lesson().id);
  function heard(e) {
    if (!e) return;
    const l = lesson();
    if (e.kind === 'clean' || e.kind === 'miss') {
      const now = noteTry(progress, l.id, e.kind === 'clean', e.kind === 'miss' && e.x ? noteOf(l.id, e.fail, e.x, l.target) : null);
      saveProgress(o.storage, progress);
      if (e.kind === 'miss') say(e.line);
      else say(now ? lessonName(l) + ' learned! Disarm, then roll right for the next one' : 'Clean! ' + cleanOf(progress, l.id) + ' of the last ' + progress[l.id].last.length, true);
      flyLine();
    } else say(e.line);
  }

  return {
    // Up at all; the phase; and whether the sim stands still for it.
    on: () => !!phase,
    phase: () => phase,
    holds: () => phase === 'list' || phase === 'watch',
    lesson: () => (phase ? lesson() : null),
    open() { list(); },
    close,
    ready: kept,
    // The sticks, polled: a step where one was pushed. (In flight only once disarmed.)
    sticks(s) {
      if (!phase || (phase === 'fly' && (armed || off < OFF_S))) { stick = {}; return; }
      const r = stepStick(stick, s);
      stick = r.state;
      if (r.push) push(r.push);
    },
    armGo() { if (phase === 'watch') fly('arm'); },
    // A key: true when it was this screen's.
    key(k) {
      if (!phase) return false;
      const P = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k];
      if (k === 'Escape') { if (phase === 'list') close(true); else list(); return true; }
      if (phase === 'fly') { if (armed || off < OFF_S || (P !== 'left' && P !== 'right')) return false; push(P); return true; }
      if (P) { push(P); return true; }
      if (k === 'Enter' || k === ' ' || k === 'w' || k === 'W') { if (phase === 'list') watch(); else fly('key'); return true; }
      return false;
    },
    // Each detector step in flight: its gate, and the tricks called in it.
    sample(g, calls) {
      if (phase !== 'fly' || o.blocked()) return;
      const e = judge.step(g, calls);
      heard(called(calls) ? { kind: 'clean' } : e);
    },
    // calls: what the crash itself paid.
    crashed(calls) {
      if (phase !== 'fly' || o.blocked()) return;
      const e = judge.end('crash');
      heard(called(calls) ? { kind: 'clean' } : e);
    },
    // R: the try over, back to the start.
    restart() { if (phase !== 'fly') return; judge.reset(); hush(); o.respot(lesson()); },
    // Each frame of the live sim: s, its seconds. Disarmed after a flight: back to the start.
    live(isArmed, s) {
      if (phase !== 'fly') return;
      if (isArmed) { if (!armed) { armed = true; hush(); tip(''); flyLine(); } off = 0; return; }
      if (armed) {
        armed = false; heard(judge.end('disarm')); flyLine(); off = 0;
      }
      if (off < OFF_S) { const was = off; off += s; if (off >= OFF_S && was < OFF_S) {
          o.respot(lesson()); judge.reset(); stick = {};
          // Back at the start: the tip, when one is due, until the next arm. (Not at the disarm: a turtle's is over in a moment, and would use it up.)
          const id = lesson().id, due = o.blocked() ? '' : dueTip(progress, id, pack && pack.good[id]);
          if (due) { tip(due); saveProgress(o.storage, progress); }
        }
      }
      if (lineWas !== o.blocked()) flyLine();
    },
    // Each drawn frame: the ghost's pose now, or null. dt: wall seconds.
    ghost(dt) {
      if (sayUntil && o.now() > sayUntil) hush();
      if (phase === 'watch') padLine();
      if (phase !== 'watch' || !clip) return null;
      t += dt * SPEEDS[speed];
      if (t > clip.s + PAUSE_S * SPEEDS[speed]) t = 0;
      clipAt(clip, t, pose);
      pose.view = view; pose.camDeg = clip.camDeg; pose.frame = clip.frame; pose.s = dt * SPEEDS[speed];
      if (overlay) { overlay.draw({ r: pose.r, p: pose.p, y: pose.yaw, t: pose.t }); }
      return pose;
    },
    // Tests.
    state: () => ({ phase, sel, trick: phase ? lesson().id : '', speed: SPEEDS[speed], view, t, clip: clip ? { trick: clip.trick, n: clip.n } : null, pack: pack ? pack.clips.length : 0, armed, said: $('trSay').className ? $('trSay').textContent : '', tip: $('trTip').textContent, progress: JSON.parse(JSON.stringify(progress)) }),
    take, heard,
  };
}
