// Trick Lab (sim-trick-lab.js, ?tricklab=1) and its scoreboard
// (tools/replay_trick_lab.mjs): the owner's flown moments marked as reps,
// saved, read back and flown again. Node only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createTricks } from '../sim-tricks.js';
import { COLS, sampleAt, unpackF32 } from '../sim-trick-log.js';
import { createTrickLab, DEFS_FILE, DEFS_KEY, LAB_KIND, LAB_TRICKS, NEW_TRICKS, PILOT_WORDS, REP_S } from '../sim-trick-lab.js';
import { hasPrivate, inRepo, privateFile } from './private_files.mjs';
import { callsOf, scoreboard, verdict } from './replay_trick_lab.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CLIPS = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/acro-20261223.clips.json.gz', import.meta.url))).toString()).clips;
const xyz = (x, y, z) => ({ x, y, z });
function clip(name) {
  const c = CLIPS.find((x) => x.name === name), data = unpackF32(c.data);
  const map = { colliders: c.boxes.map((b) => ({ min: xyz(b[0], b[1], b[2]), max: xyz(b[3], b[4], b[5]) })), gaps: null };
  return { map, S: Array.from({ length: c.n }, (_, i) => ({ s: sampleAt(c, data, i, map), dt: data[i * COLS.length] / 1e6 })) };
}

function lab(o = {}) {
  const tricks = createTricks({ document: null, storage: null, muted: () => true, now: () => 0, runs: true });
  tricks.setActive(true, 'depot');
  const made = [], heard = {}, saved = [], state = { why: '', open: false };
  const el = (tag) => { const e = { tagName: tag.toUpperCase(), kids: [], appendChild(k) { this.kids.push(k); }, blur() {}, click() { this.clicked = true; } }; made.push(e); return e; };
  const doc = { createElement: el, head: { appendChild() {} }, body: { appendChild() {}, classList: { contains: () => state.open } } };
  const l = createTrickLab({
    document: doc, window: { addEventListener: (k, f) => { heard[k] = f; } }, tricks, ready: () => state.why, storage: o.storage,
    info: () => ({ key: 'f.depot.deadbeef.65.acro.p9', core: 'bf' }), date: () => new Date(2026, 11, 23, 18, 5),
    save: o.save || ((parts, name) => saved.push({ name, lab: JSON.parse(parts.join('')) })),
  });
  const press = (key, more = {}) => { let took = false; heard.keydown({ key, preventDefault() { took = true; }, ...more }); return took; };
  const fly = (name) => { const c = clip(name); tricks.resetDetector(c.S[0].s); for (const { s, dt } of c.S) tricks.step(s, dt); return c; };
  return { l, tricks, made, heard, saved, state, press, fly, said: () => made.find((e) => e.className === 's').textContent };
}

test('a rep keeps every sample since the last press, and flies again to the same call', () => {
  const t = lab();
  t.l.pick('Matty Flip');
  const m = t.fly('matty-real');
  assert.ok(t.press('y'));
  t.l.pick('Front Flip');
  const f = t.fly('front-clean');
  t.press('Y');
  t.l.save();
  const { name, lab: file } = t.saved[0];
  assert.equal(name, 'tricklab-2026-12-23-1805.json');
  assert.equal(file.kind, LAB_KIND);
  assert.deepEqual(file.reps.map((r) => [r.trick, r.good, r.n, r.map]), [['Matty Flip', true, m.S.length, 'depot'], ['Front Flip', true, f.S.length, 'depot']]);
  const back = sampleAt(file.reps[0], unpackF32(file.reps[0].data), 100, m.map);
  for (const k of ['qx', 'qw', 'ox', 'wx', 'vy', 'throttle', 'armed']) assert.equal(back[k], m.S[100].s[k], k);
  assert.deepEqual(callsOf(file.reps[0], m.map), ['Matty Flip']);
  assert.deepEqual(callsOf(file.reps[1], f.map), ['Front Flip']);
});

test('X keeps the flight as a bad rep that counts for nothing and starts clean; UNDO takes the last press back', () => {
  const t = lab();
  t.l.pick('Front Flip');
  t.fly('back-clean');
  t.press('x');
  const f = t.fly('front-clean');
  t.press('y');
  assert.deepEqual(t.l.reps().map((r) => [r.good, r.n]), [[false, clip('back-clean').S.length], [true, f.S.length]]);
  assert.equal(t.l.count('Front Flip'), 1);
  t.l.undo();
  assert.equal(t.l.count('Front Flip'), 0);
  assert.equal(t.l.reps().length, 1);
});

test('nothing is saved off Acro on the bf core, with nothing flown, or from a menu, a field or a held key', () => {
  const t = lab();
  t.press('y');
  assert.equal(t.said(), 'NOT SAVED: NOTHING FLOWN YET');
  t.fly('front-clean');
  t.state.why = 'ACRO ONLY';
  t.press('y');
  assert.equal(t.said(), 'NOT SAVED: ACRO ONLY');
  t.state.why = '';
  assert.equal(t.press('y', { repeat: true }), false);
  assert.equal(t.press('y', { target: { tagName: 'INPUT' } }), false);
  assert.equal(t.l.reps().length, 0);
  // The trick list closed unchanged keeps the focus: a press counts all the same.
  assert.ok(t.press('y', { target: t.made.find((e) => e.tagName === 'SELECT') }));
  t.l.undo();
  t.fly('front-clean');
  t.state.open = true;
  assert.equal(t.press('y'), false);
  assert.equal(t.l.reps().length, 0);
});

test('a respawn starts the rep again, a crash is kept in it, and a rep is REP_S at the most', () => {
  const t = lab(), c = clip('front-clean');
  t.fly('back-clean');
  t.tricks.noteReset();
  t.fly('front-clean');
  t.tricks.noteCrash();
  t.tricks.step(c.S[0].s, 0.004);
  t.press('y');
  const r = t.l.reps()[0];
  assert.equal(r.n, c.S.length + 1);
  assert.deepEqual(r.events.at(-1), { i: c.S.length, f: 'noteCrash', a: [] });
  for (let i = 0; i < 3 * REP_S * 250 + 7; i++) t.tricks.step(c.S[0].s, 0.004);
  t.press('y');
  assert.equal(t.l.reps()[1].n, REP_S * 250);
});

test('no freestyle run begins, and nothing asks for a landing to start one', () => {
  const t = lab();
  assert.equal(t.tricks.runsOff, true);
  const src = read('sim.html');
  assert.match(src, /else if\(!tricks\.runsOff&&cs\.armed&&inTheAir\(\)/);
});

test('the recorder changes no call', () => {
  const c = clip('matty-real'), plain = createTricks({ document: null, storage: null, muted: () => true, now: () => 0, runs: true }), t = lab();
  plain.setActive(true, 'depot');
  for (const x of [plain, t.tricks]) x.resetDetector(c.S[0].s);
  for (const { s, dt } of c.S) assert.equal(t.tricks.step(s, dt), plain.step(s, dt));
});

test('a failed save says so and keeps the reps; the page warns before unsaved reps are lost', () => {
  const t = lab({ save: () => { throw new Error('no'); } });
  t.fly('front-clean');
  t.press('y');
  assert.equal(t.l.save(), false);
  assert.equal(t.said(), 'SAVE FAILED');
  assert.equal(t.l.reps().length, 1);
  let asked = false;
  t.heard.beforeunload({ preventDefault() { asked = true; } });
  assert.ok(asked);
});

test('tricks a crash calls keep each its own direction', () => {
  const t = lab(), c = clip('back-then-front-stalled');
  t.tricks.resetDetector(c.S[0].s);
  for (const { s, dt } of c.S) t.tricks.step(s, dt);
  t.press('y');
  const rep = t.l.reps()[0], whole = callsOf(rep, c.map);
  assert.deepEqual(whole, ['Back Flip', 'Front Flip']);
  assert.deepEqual(callsOf({ ...rep, events: [...rep.events, { i: rep.n - 1, f: 'noteCrash', a: [] }] }, c.map), whole);
});

test('the scoreboard: right, wrong as what, missed, and a trick called on another\'s reps', () => {
  const rep = (trick, calls, good = true) => ({ trick, good, calls });
  assert.equal(verdict({ trick: 'Roll' }, ['Proximity']), 'missed');
  const rows = scoreboard([
    rep('Roll', ['Roll']), rep('Roll', ['Back Flip', 'Roll']), rep('Roll', ['Side Loop']), rep('Roll', []), rep('Roll', ['Roll'], false),
    rep('Side Loop', ['Side Loop']), rep('New Trick', ['Proximity']),
  ]);
  assert.deepEqual(rows[0], { trick: 'Roll', reps: 4, right: 2, wrong: 1, as: { 'Side Loop': 1 }, missed: 1, bad: 1, firedOn: {} });
  assert.deepEqual(rows[1].firedOn, { Roll: 1 });
  assert.equal(rows[2].missed, 1);
});

const settle = () => new Promise((r) => setTimeout(r, 0));
const words = (t) => t.made.find((e) => e.tagName === 'P').textContent;
function shelf(o = {}) { return { o, getItem: (k) => (k in o ? o[k] : null), setItem(k, v) { o[k] = String(v); }, removeItem(k) { delete o[k]; } }; }

test('the definitions are a file the pilot picks: shown, kept in this browser, and cleared; without it, or with another file, the name only', async () => {
  const store = shelf(), t = lab({ storage: store }), text = JSON.stringify({ 'Mavvy Roll': 'Our test words.' });
  const button = (u) => u.made.find((e) => /DEFINITIONS$/.test(e.textContent) && e.tagName === 'BUTTON');
  t.l.pick('Mavvy Roll');
  assert.equal(words(t), '');
  assert.equal(button(t).textContent, 'LOAD DEFINITIONS');
  button(t).onclick();
  const input = t.made.find((e) => e.tagName === 'INPUT');
  assert.ok(input.clicked && input.type === 'file');
  for (const other of ['no json', '[]', 'null', '{"kind":"other"}']) {
    input.files = [{ text: () => Promise.resolve(other) }];
    input.onchange();
    await settle();
    assert.equal(t.said(), 'NOT A DEFINITIONS FILE');
    assert.deepEqual(store.o, {});
  }
  input.files = [{ text: () => Promise.resolve(text) }];
  input.onchange();
  await settle();
  assert.equal(words(t), 'Our test words.');
  t.l.pick('Whiplash');
  assert.equal(words(t), '');
  // The next visit has them, until they are cleared.
  const u = lab({ storage: store });
  u.l.pick('Mavvy Roll');
  assert.equal(words(u), 'Our test words.');
  assert.equal(button(u).textContent, 'CLEAR DEFINITIONS');
  button(u).onclick();
  assert.equal(words(u), '');
  assert.deepEqual(store.o, {});
  // No storage, a broken one, or broken text in it: names only.
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  for (const storage of [undefined, broken, shelf({ [DEFS_KEY]: '{' })]) {
    const v = lab({ storage });
    v.l.pick('Mavvy Roll');
    assert.equal(words(v), '');
    assert.ok(v.l.setDefs(text), 'they still show for the visit');
    assert.equal(words(v), 'Our test words.');
  }
});

test('the pilot\'s own words show for the tricks of the second sitting, with or without the definitions', () => {
  const waiting = ['Flip Invert', 'Roll Invert', 'Open Trippy', 'Knife Edge', 'Inverted Uh-uh'];
  assert.deepEqual(Object.keys(PILOT_WORDS), waiting);
  for (const storage of [undefined, shelf({ [DEFS_KEY]: JSON.stringify({ 'Mavvy Roll': 'x' }) })]) {
    const t = lab({ storage });
    for (const k of waiting) { t.l.pick(k); assert.equal(words(t), PILOT_WORDS[k]); }
  }
});

test('the definitions file stays out of the repo, and the page never fetches it', () => {
  assert.ok(read('.gitignore').split('\n').includes(DEFS_FILE));
  assert.ok(!read('scripts/ci/stamp_asset_cache.py').includes(DEFS_FILE));
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(read('sim-trick-lab.js')));
  assert.match(read('sim.html'), /createTrickLab\(\{[^;]*storage:localStorage/);
});

test('the pilot\'s own file loads', hasPrivate() ? {} : { skip: 'on the owner\'s computer only' }, () => {
  const at = privateFile(DEFS_FILE);
  assert.ok(!inRepo(at));
  assert.ok(lab({ storage: shelf() }).l.setDefs(readFileSync(at, 'utf8')));
});

test('every new trick is in the list, each trick once', () => {
  for (const k of ['Segmented Flip', 'Segmented Roll', 'Stall Matty Rewind', 'Mavvy Roll', '540 Half Matty', 'Whiplash', 'Flip Invert', 'Roll Invert', 'Open Trippy', 'Knife Edge', 'Inverted Uh-uh', 'Matty Twister', 'Forani', 'Anti Matty', 'Power Matty', 'Jump Rope', 'Double Dutch', 'Eject Roll']) assert.ok(NEW_TRICKS.includes(k) && LAB_TRICKS.includes(k), k);
  assert.equal(new Set(LAB_TRICKS).size, LAB_TRICKS.length);
  for (const k of ['Front Flip', 'Back Flip', 'Matty Flip']) assert.ok(LAB_TRICKS.includes(k));
});

test('the page fetches it only with ?tricklab=1, on Acro and the bf core', () => {
  const src = read('sim.html');
  assert.match(src, /if\(new URLSearchParams\(location\.search\)\.get\('tricklab'\)==='1'\)\{\n\s*import\('\.\/sim-trick-lab\.js\?v=[0-9a-f]{12}'\)/);
  assert.equal((src.match(/sim-trick-lab\.js\?v=/g) || []).length, 1);
  assert.match(src, /core\.kind!=='bf'\?[^:]*:threeD\|\|fsMode\(\)!=='acro'\|\|camMode\(\)==='horizon'\?'ACRO ONLY'/);
  assert.match(read('scripts/ci/stamp_asset_cache.py'), /"sim-trick-lab\.js",/);
});

// The owner's thirty good reps of 2026-12-23, five a trick (the last 7 s of
// each). A trick with its detector is called on its own five, by its name
// alone, and on nobody else's.
const REPS = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/tricklab-20261223.reps.json.gz', import.meta.url))).toString()).clips;
const BUILT = ['Segmented Flip', 'Segmented Roll', 'Stall Matty Rewind', '540 Half Matty', 'Mavvy Roll', 'Whiplash'];
test('each built trick is called on its five good reps, and on no other trick\'s', () => {
  assert.equal(REPS.length, 30);
  for (const c of REPS) {
    const calls = callsOf(c, { colliders: c.boxes.map((b) => ({ min: xyz(b[0], b[1], b[2]), max: xyz(b[3], b[4], b[5]) })), gaps: null });
    if (BUILT.includes(c.trick)) assert.deepEqual(calls, [c.trick], c.name);
    else for (const t of BUILT) assert.ok(!calls.includes(t), c.name + ': ' + calls.join(' + '));
  }
});

test('with the objects taken away, the reps flown round one are none of them; the open air ones stay', () => {
  for (const c of REPS) {
    const calls = callsOf(c, { colliders: [], gaps: null });
    if (['Stall Matty Rewind', 'Mavvy Roll', 'Whiplash'].includes(c.trick)) assert.ok(!calls.includes(c.trick), c.name + ': ' + calls.join(' + '));
    else assert.deepEqual(calls, [c.trick], c.name);
  }
});

// The second sitting, 2026-12-24: five good reps of each (the last 8 s), and four
// bad ones: a Knife Edge a post knocked level, two Inverted Uh-uhs that hit the floor and
// one whose last swing was short. The older tricks' reps are none of these.
const SECOND = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/tricklab-20261224.reps.json.gz', import.meta.url))).toString()).clips;
const BUILT2 = ['Flip Invert', 'Roll Invert', 'Inverted Uh-uh', 'Knife Edge', 'Open Trippy'];
const boxesOf = (c) => ({ colliders: c.boxes.map((b) => ({ min: xyz(b[0], b[1], b[2]), max: xyz(b[3], b[4], b[5]) })), gaps: null });
test('the second sitting: each built trick is called on its five good reps alone, and on no bad one', () => {
  assert.equal(SECOND.filter((c) => c.good).length, 25);
  for (const c of SECOND) {
    const calls = callsOf(c, boxesOf(c));
    if (c.good && BUILT2.includes(c.trick)) assert.deepEqual(calls, [c.trick], c.name);
    else for (const t of BUILT2) assert.ok(!calls.includes(t), c.name + ': ' + calls.join(' + '));
  }
  for (const c of REPS) assert.deepEqual(callsOf(c, boxesOf(c)), [c.trick], c.name);
});

test('a Knife Edge is a trick for its gap: with the objects taken away it is none', () => {
  for (const c of SECOND) if (c.trick === 'Knife Edge') assert.deepEqual(callsOf(c, { colliders: [], gaps: null }), [], c.name);
});

test('an Open Trippy has no object in it: the wandering one with a pole put inside its circle is none', () => {
  const c = SECOND.find((r) => r.name === 'Open Trippy 4'), pole = (x, z) => ({ colliders: [{ min: xyz(x - 0.1, 0, z - 0.1), max: xyz(x + 0.1, 100, z + 0.1) }], gaps: null });
  assert.ok(!callsOf(c, pole(11.4, 6.8)).includes('Open Trippy'));
  assert.deepEqual(callsOf(c, pole(41.4, 6.8)), ['Open Trippy'], 'a pole well outside it');
});

// The Half Matty, flown 2026-12-24: five good reps, and the bad one that was the same
// moves with nothing over it but the roof. The last good one has a Flip Invert after it.
const HALF = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/tricklab-20261224b.reps.json.gz', import.meta.url))).toString()).clips;
test('the Half Matty: called on its five good reps, not on the one with nothing over it, and on no other trick\'s', () => {
  assert.equal(HALF.filter((c) => c.good).length, 5);
  for (const c of HALF) assert.deepEqual(callsOf(c, boxesOf(c)), !c.good ? [] : c.name === 'Half Matty 6' ? ['Half Matty', 'Flip Invert'] : ['Half Matty'], c.name);
  for (const c of [...REPS, ...SECOND]) assert.ok(!callsOf(c, boxesOf(c)).includes('Half Matty'), c.name);
  for (const c of HALF) assert.ok(!callsOf(c, { colliders: [], gaps: null }).includes('Half Matty'), c.name + ', no object');
});
