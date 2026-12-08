// Sprint medals (sim-sprint-medals.js): bronze, silver and gold times on
// each built-in sprint, kept on the pilot's browser. In node only (the lap
// panel, the finish toast and the card at 375 px are
// tools/test_sim_race_offer_page.mjs's):
//   - every sprint has lines for each class its map has a board for, and
//     none for the others; the owner's numbers (rulings 2026-12-07);
//   - each gold is above its board's floor (a gold run is not held for review);
//   - a time earns a line as the page shows it (hundredths, cut);
//   - the gap reads as the times on screen do, and no time makes a line
//     longer than 23 characters or of a form the page test does not lay out;
//   - a medal is never lowered; a run on physics before 9 earns none, and a
//     stored one from before 9 is dropped; the key has no physics version,
//     so a later release keeps it; a storage that throws is no medals;
//   - the module imports nothing, is stamped, and the Worker does not read it;
//   - sim.html: only a counted line run on a sprint earns one; it is on the
//     lap panel, the toast and the card, as escaped text, and on board rows.
// node --test tools/test_sim_sprint_medals.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SPRINT_MEDALS_KEY, SPRINT_MEDALS_FIRST_PHYS, SPRINT_MEDAL_NAMES, SPRINT_MEDAL_MS, SPRINT_GAP_CAP_S,
  sprintMedalLines, sprintMedalRank, sprintMedalView, sprintGapText, sprintMedalParts, sprintMedalText,
  sprintMedalShapes, sprintMedalLongest, sprintMedalKey, emptySprintMedals, normalizeSprintMedals,
  sprintMedalHeld, recordSprintMedal, loadSprintMedals, saveSprintMedals, finishSprintMedal,
} from '../sim-sprint-medals.js';
import { BUILTIN_SPRINTS } from '../sim-tracks.js';
import { BUILTIN_BOARD_TRACKS } from '../sim-builtin-boards.js';
import { PHYS_VER, CLASS_IDS, boardClassesFor, builtinFloorMs } from '../sim-retention.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (p) => readFileSync(join(root, p), 'utf8');

function memStorage(init) {
  const m = new Map(init ? Object.entries(init) : []);
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}

// The page's fmtLap (sim.html): cut to the hundredth, not rounded.
function fmtLap(ms) {
  const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), h = Math.floor(ms % 1000 / 10);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(h).padStart(2, '0');
}
const shownCs = (ms) => { const [m, rest] = fmtLap(ms).split(':'); const [s, h] = rest.split('.'); return (+m * 60 + +s) * 100 + +h; };

// The owner's rulings, 2026-12-07: bronze 20/35/20/30 s (rule B), gold 1.4x
// the owner's best (House provisional at 6.0 until a clean House time),
// silver between, every class the same. A change must keep ruling 9: a line
// may only get easier (go up); the House gold is the one the owner said will
// be set again from a flown time.
const RULED = {
  'rig-sprint': [20000, 9500, 4500],
  'house-sprint': [35000, 14500, 6000],
  'depot-sprint': [20000, 11000, 6000],
  'playground-sprint': [30000, 13500, 6000],
};

test('every sprint has its lines, for each class its map has a board for, and only those', () => {
  assert.deepEqual(Object.keys(SPRINT_MEDAL_MS).sort(), BUILTIN_SPRINTS.map((s) => s.id).sort(), 'a table row for each sprint');
  for (const s of BUILTIN_SPRINTS) {
    const classes = boardClassesFor(s.map);
    for (const c of CLASS_IDS) {
      const l = sprintMedalLines(s.id, c);
      if (classes.includes(c)) {
        assert.deepEqual([...l], RULED[s.id], s.id + ' ' + c + ': the ruled numbers, every class the same');
        assert.ok(l[0] > l[1] && l[1] > l[2], s.id + ': bronze slower than silver, silver than gold');
        assert.equal(l[0] % 5000, 0, s.id + ': bronze to 5 s');
        assert.ok(l[1] % 500 === 0 && l[2] % 500 === 0, s.id + ': silver and gold to 0.5 s');
      } else {
        assert.equal(l, null, s.id + ' ' + c + ': no board, no lines');
      }
    }
  }
  assert.equal(sprintMedalLines('playground-sprint', 85), null, 'no 85 on the Playground');
  assert.equal(sprintMedalLines('rig-loop', 65), null, 'a loop has none');
  assert.equal(sprintMedalLines('__proto__', 65), null);
  assert.equal(sprintMedalLines('rig-sprint', 'constructor'), null);
  assert.deepEqual([...sprintMedalLines('rig-sprint', '75')], RULED['rig-sprint'], 'the class as a string');
});

test('each gold is at or over its board\'s floor: a gold run is never held for review (held: timeMs < floor)', () => {
  for (const s of BUILTIN_SPRINTS) {
    const t = BUILTIN_BOARD_TRACKS.find((x) => x.id === s.id);
    assert.ok(t, s.id + ' has a built-in board');
    for (const c of boardClassesFor(s.map)) {
      const floor = builtinFloorMs(t, c);
      assert.ok(sprintMedalLines(s.id, c)[2] >= floor,s.id + ' ' + c + ': gold ' + sprintMedalLines(s.id, c)[2] + ' ms, floor ' + floor + ' ms');
    }
  }
});

test('a time earns a line as the page shows it: at the line, and anything that reads as it', () => {
  for (const id of Object.keys(RULED)) {
    const l = sprintMedalLines(id, 65);
    for (let i = 0; i < 3; i++) {
      assert.equal(sprintMedalRank(l, l[i]), i + 1, id + ' at line ' + i);
      assert.equal(sprintMedalRank(l, l[i] + 9.99), i + 1, id + ': ' + fmtLap(l[i] + 9.99) + ' reads as the line');
      assert.equal(sprintMedalRank(l, l[i] + 10), i, id + ': ' + fmtLap(l[i] + 10) + ' does not');
    }
    assert.equal(sprintMedalRank(l, 1), 3, 'any time under gold is gold');
  }
  const pg = sprintMedalLines('playground-sprint', 65);
  assert.equal(sprintMedalRank(pg, 38332), 0, 'the returning phone pilot\'s 38.33: none yet');
  assert.equal(sprintMedalRank(pg, 4308), 3, 'the owner\'s 4.31: gold');
  assert.equal(sprintMedalRank(pg, 0), 0);
  assert.equal(sprintMedalRank(pg, -5), 0);
  assert.equal(sprintMedalRank(pg, NaN), 0);
  assert.equal(sprintMedalRank(null, 5000), 0);
});

test('the line under a result: the medal, ! when this run raised it, and the gap to the next as the screen shows it', () => {
  const pg = sprintMedalLines('playground-sprint', 65);
  const rig = sprintMedalLines('rig-sprint', 65);
  const t = (l, ms, held) => sprintMedalText(sprintMedalView(l, ms, held));
  assert.equal(t(pg, 38332, 0), '8.33 TO BRONZE', '00:38.33 less 00:30.00');
  assert.equal(t(pg, 25000, 0), 'BRONZE! 11.50 TO SILVER');
  assert.equal(t(pg, 25000, 1), 'BRONZE 11.50 TO SILVER', 'held: no !');
  assert.equal(t(pg, 20000, 2), 'SILVER 14.00 TO GOLD', 'a slower run keeps the medal held');
  assert.equal(t(pg, 4308, 0), 'GOLD!');
  assert.equal(t(pg, 4308, 3), 'GOLD');
  assert.equal(t(pg, 30009.9, 0), 'BRONZE! 16.50 TO SILVER', 'reads 00:30.00');
  assert.equal(t(pg, 30010, 0), '0.01 TO BRONZE', 'reads 00:30.01: never 0.00');
  assert.equal(t(pg, 130000, 0), '100.00 TO BRONZE');
  assert.equal(t(rig, 200000, 1), 'BRONZE 190.50 TO SILVER', 'to the hundredth under 1000 s');
  assert.equal(t(rig, 1009499, 1), 'BRONZE 999.99 TO SILVER', '23 characters');
  assert.equal(t(rig, 1009500, 1), 'BRONZE 1000 TO SILVER', 'from 1000 s, whole seconds');
  assert.equal(t(rig, 1009510, 1), 'BRONZE 1001 TO SILVER', 'rounded up: never less than the gap');
  assert.equal(t(rig, 1e12, 1), 'BRONZE ' + SPRINT_GAP_CAP_S + '+ TO SILVER', 'a run left going for days');
  const v = sprintMedalView(pg, 25000, 0);
  assert.deepEqual(sprintMedalParts(v), { word: 'BRONZE!', tone: 'b', rest: '11.50 TO SILVER' });
  assert.deepEqual(sprintMedalParts(sprintMedalView(pg, 38332, 0)), { word: '', tone: '', rest: '8.33 TO BRONZE' });
  assert.deepEqual(sprintMedalParts(sprintMedalView(pg, 4308, 1)), { word: 'GOLD!', tone: 'g', rest: '' });
  assert.equal(sprintMedalView(pg, 0, 0), null);
  assert.equal(sprintMedalParts(null), null);
  assert.equal(sprintMedalText(null), '');
  // The gap adds up with the two times on screen, from a hundredth to 1000 s.
  for (let ms = 30010; ms < 1030000; ms += 37.3) {
    const v2 = sprintMedalView(pg, ms, 0);
    const want = ((shownCs(ms) - 3000) / 100).toFixed(2);
    assert.equal(v2.next.rank, 1);
    assert.equal(sprintGapText(v2.next.gapCs), want, fmtLap(ms) + ' less 00:30.00');
    if (want === '0.00') assert.fail('a gap of 0.00 at ' + ms);
  }
  assert.equal(sprintGapText(0), '0.01');
  assert.equal(sprintGapText(9999), '99.99');
  assert.equal(sprintGapText(10000), '100.00');
  assert.equal(sprintGapText(99999), '999.99');
  assert.equal(sprintGapText(100000), '1000');
  assert.equal(sprintGapText(100001), '1001', 'whole seconds round up: never less than the gap');
  assert.equal(sprintGapText(999900), '9999');
  assert.equal(sprintGapText(999901), '9999+');
});

test('no time makes a line over 23 characters, or of a form the page test does not lay out', () => {
  const forms = new Set(sprintMedalShapes().map((s) => s.replace(/[0-9]/g, '0')));
  assert.equal(sprintMedalLongest().length, 23, 'the longest: ' + sprintMedalLongest());
  for (const s of sprintMedalShapes()) assert.ok(s.length <= 23, s);
  const seen = new Set();
  const check = (l, ms) => {
    for (let held = 0; held <= 3; held++) {
      const t = sprintMedalText(sprintMedalView(l, ms, held));
      assert.ok(t.length <= 23, t + ' at ' + ms + ' ms');
      const f = t.replace(/[0-9]/g, '0');
      assert.ok(forms.has(f), f + ' (' + ms + ' ms, held ' + held + ') is laid out by the page test');
      seen.add(f);
    }
  };
  for (const id of Object.keys(SPRINT_MEDAL_MS)) {
    for (const c of Object.keys(SPRINT_MEDAL_MS[id])) {
      const l = SPRINT_MEDAL_MS[id][c];
      for (let ms = 1; ms < 250000; ms += 3.7) check(l, ms);
      for (let ms = 250000; ms < 1e13; ms *= 1.07) check(l, ms);
    }
  }
  assert.equal(seen.size, forms.size, 'every form laid out is one a time makes');
});

test('the store: a medal is never lowered, from physics 9 on, and a release keeps it', () => {
  assert.equal(SPRINT_MEDALS_FIRST_PHYS, 9);
  assert.ok(PHYS_VER >= SPRINT_MEDALS_FIRST_PHYS, 'this physics earns medals');
  assert.equal(SPRINT_MEDALS_KEY, 'quadmathSimSprintMedals');
  assert.equal(sprintMedalKey('rig-sprint', 65), 's.rig-sprint.65', 'no physics version, no track hash');
  const st = memStorage();
  const f = (id, cls, ms, phys) => finishSprintMedal(st, id, cls, ms, phys == null ? PHYS_VER : phys);
  const held = () => sprintMedalHeld(loadSprintMedals(st), 'rig-sprint', 65);

  assert.equal(f('rig-sprint', 65, 19000, 8), null, 'physics 8: no medal line at all');
  assert.equal(st._m.size, 0, 'and nothing kept');
  let r = f('rig-sprint', 65, 25000);
  assert.ok(r && r.view.rank === 0 && !r.view.isNew && st._m.size === 0, 'no medal: nothing kept');
  r = f('rig-sprint', 65, 19000);
  assert.ok(r.view.isNew && r.word === 'BRONZE!' && held() === 1, 'bronze kept');
  assert.deepEqual(JSON.parse(st.getItem(SPRINT_MEDALS_KEY)), { v: 1, medals: { 's.rig-sprint.65': { r: 1, p: PHYS_VER } } });
  r = f('rig-sprint', 65, 9000);
  assert.ok(r.view.isNew && r.word === 'SILVER!' && held() === 2, 'silver over bronze');
  r = f('rig-sprint', 65, 19000);
  assert.ok(!r.view.isNew && r.word === 'SILVER' && r.rest === '14.50 TO GOLD' && held() === 2, 'a slower run: silver stays, the gap from this run');
  r = f('rig-sprint', 65, 60000);
  assert.ok(!r.view.isNew && r.word === 'SILVER' && held() === 2, 'no medal this run: silver stays');
  assert.equal(f('rig-sprint', 75, 30000).view.held, 0, 'each class its own');
  assert.equal(f('house-sprint', 65, 40000).view.held, 0, 'each sprint its own');
  assert.equal(f('playground-sprint', 85, 3000), null, 'no 85 board on the Playground: no medal');
  assert.equal(f('rig-loop', 65, 3000), null, 'a loop: none');

  const store = loadSprintMedals(st);
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 1, PHYS_VER), false, 'never lowered');
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 2, PHYS_VER), false, 'nor kept again');
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 3, 8), false, 'physics 8 refused');
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 0, PHYS_VER), false);
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 4, PHYS_VER), false);
  assert.equal(recordSprintMedal(store, 'Rig Sprint', 65, 3, PHYS_VER), false, 'a key the store would drop');
  assert.equal(recordSprintMedal(store, 'rig-sprint', 65, 3, PHYS_VER + 1), true, 'a later physics release earns too');
  assert.ok(saveSprintMedals(st, store));
  assert.equal(held(), 3, 'and its medal is read back');
  assert.equal(f('rig-sprint', 65, 9000, PHYS_VER + 1).word, 'GOLD', 'the key has no physics version: a release keeps the medal');
});

test('the store as read: entries from before physics 9 dropped, junk dropped, another tab\'s better medal kept', () => {
  const n = normalizeSprintMedals({ v: 1, medals: {
    's.rig-sprint.65': { r: 2, p: 8 },
    's.house-sprint.65': { r: 3, p: 9 },
    's.depot-sprint.75': { r: 0, p: 9 },
    's.depot-sprint.85': { r: 5, p: 9 },
    's.rig-sprint.70': { r: 1, p: 9 },
    'b.0123456789abcdef.p9': { r: 1, p: 9 },
    's.playground-sprint.75': { r: '2', p: '9' },
    's.rig-sprint.75': null,
  } });
  assert.deepEqual({ ...n.medals }, { 's.house-sprint.65': { r: 3, p: 9 }, 's.playground-sprint.75': { r: 2, p: 9 } });
  assert.deepEqual({ ...normalizeSprintMedals(null).medals }, {});
  assert.deepEqual({ ...normalizeSprintMedals('x').medals }, {});
  assert.deepEqual({ ...normalizeSprintMedals({ medals: '__proto__' }).medals }, {});
  assert.deepEqual({ ...loadSprintMedals(memStorage({ [SPRINT_MEDALS_KEY]: '{bad json' })).medals }, {}, 'a broken store reads empty');
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual({ ...loadSprintMedals(throwing).medals }, {}, 'a storage that throws reads empty');
  assert.equal(saveSprintMedals(throwing, emptySprintMedals()), false, 'and saves nothing');
  const r = finishSprintMedal(throwing, 'rig-sprint', 65, 9000, PHYS_VER);
  assert.equal(r.word, 'SILVER!', 'the line still shows');
  assert.equal(finishSprintMedal(null, 'rig-sprint', 65, 9000, PHYS_VER).word, 'SILVER!', 'no storage at all: the line still shows');

  // Two tabs: this one loaded before the other earned gold.
  const st = memStorage();
  const mine = loadSprintMedals(st);
  const other = loadSprintMedals(st);
  recordSprintMedal(other, 'rig-sprint', 65, 3, 9);
  saveSprintMedals(st, other);
  recordSprintMedal(mine, 'rig-sprint', 65, 1, 9);
  recordSprintMedal(mine, 'house-sprint', 65, 1, 9);
  saveSprintMedals(st, mine);
  const after = loadSprintMedals(st);
  assert.equal(sprintMedalHeld(after, 'rig-sprint', 65), 3, 'the other tab\'s gold kept');
  assert.equal(sprintMedalHeld(after, 'house-sprint', 65), 1, 'and this tab\'s bronze');
});

test('the files: the module imports nothing, is stamped, and the Worker does not read it', () => {
  const src = read('sim-sprint-medals.js');
  assert.ok(!/^\s*import\b/m.test(src) && !/\bimport\s*\(/.test(src), 'no imports');
  assert.match(read('scripts/ci/stamp_asset_cache.py'), /"sim-sprint-medals\.js",/);
  // Its stamp is its content's, as scripts/ci/stamp_asset_cache.py file_digest
  // takes it (CRLF as LF; it imports nothing): stale after an edit until restamped.
  const digest = createHash('sha256').update(src.replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 12);
  assert.ok(read('sim.html').includes('from "./sim-sprint-medals.js?v=' + digest + '"'), 'stamped ' + digest + ': run scripts/ci/stamp_asset_cache.py');
  const dir = join(root, 'workers/sim-leaderboard/src');
  for (const f of readdirSync(dir)) {
    if (/\.(m?js|ts)$/.test(f)) assert.ok(!readFileSync(join(dir, f), 'utf8').includes('sim-sprint-medals'), f);
  }
  assert.equal(SPRINT_MEDAL_NAMES.join(','), ',BRONZE,SILVER,GOLD');
});

test('sim.html: a counted line run on a sprint earns it; the lap panel, toast and card show it as text; board rows get a dot', () => {
  const html = read('sim.html').replace(/\r\n/g, '\n');
  const fr = html.slice(html.indexOf('function finishRun(){'), html.indexOf('function liveTrackIds(){'));
  assert.match(fr, /const counted=runCountsForBoards\(threeD\)&&!testPilotUsed;/, 'counted: as for the local best');
  assert.match(fr, /lastSprintMedal=counted&&!physOff&&!runRespawned&&line&&isSprintTrackId\(activeTrackId\)\?\n\s*finishSprintMedal\(localStore\(\),String\(activeTrackId\),classId\(currentBuild&&currentBuild\.frameMm\),total,PHYS_VER\):null;/,
    'only a counted line run on a sprint, not respawned at a gate, not flown with Physics changed, this physics, this class');
  assert.ok(fr.indexOf('lastSprintMedal=') < fr.indexOf('toast(escapeHtml(head)'), 'before the toast');
  assert.match(fr, /toast\(escapeHtml\(head\)\+\(splits\?[^\n]*\)\+medal\+\(buttons\?buttons:''\)/, 'the toast has it under the splits');
  assert.match(fr, /lastFinishView=\{id:String\(id\),total,best,splits,medal:lastSprintMedal\};/, 'a refused name\'s card has it');
  assert.match(fr, /openResultAsk\(ask,\{total,best,splits,medal:lastSprintMedal\}\);/, 'the card has it');
  const hud = html.slice(html.indexOf('function lineHudHtml(id, now){'), html.indexOf('function localStore(){'));
  assert.ok(hud.length > 0 && hud.length < 6000, 'lineHudHtml found: ' + hud.length);
  assert.ok(hud.includes(`class="lap-medal">'+sprintMedalHtml(md)+'</span>'`), 'the lap panel has it');
  assert.ok(hud.includes('md.id===String(activeTrackId)&&md.cls===classId(currentBuild&&currentBuild.frameMm)'), 'only on its own sprint and class');
  assert.ok(hud.includes('!runActive&&lastRunTotal[id]&&md&&'), 'only once the run is over');
  assert.match(html, /rcEl\('rcMedal'\)\.innerHTML=sprintMedalHtml\(view\.medal\);/, 'the card');
  const fn = html.slice(html.indexOf('function sprintMedalHtml(md){'), html.indexOf('// Replay and SHARE for the run whose result'));
  assert.match(fn, /escapeHtml\(md\.word\)/);
  assert.match(fn, /escapeHtml\(md\.rest\|\|''\)/);
  assert.match(fn, /'<span class="medal-'\+md\.tone\+'">'/);
  assert.ok(!/innerHTML[^\n]*md\.(word|rest)(?!\))/.test(html), 'never as markup');
  assert.match(html, /const medalLines=run\.kind==='custom'\?null:sprintMedalLines\(run\.id,cls\);/, 'board rows: built-in sprints only');
  assert.match(html, /const m=medalLines\?sprintMedalRank\(medalLines,Math\.round\(\+ms\)\):0;/, 'the row\'s time as fmtMs reads it');
  // On the card it leads the splits' line, not the head's (a long title and
  // NEW BEST wrap the head on a landscape phone, past the top half).
  assert.match(html, /<div class="rc-head"><span id="rcTitle"><\/span><span id="rcTime"><\/span><span id="rcBest"><\/span><\/div>/);
  assert.match(html, /<div class="rc-sub"><span id="rcMedal"><\/span><span class="rc-splits" id="rcSplits"><\/span><\/div>/);
  assert.match(html, /#rcMedal\{flex:none;/);
  assert.match(html, /#resultCard \.rc-sub \.rc-splits\{flex:1 1 0;min-width:0;/, 'the splits give way');
  for (const c of ['b', 's', 'g']) assert.match(html, new RegExp('\\.medal-' + c + '\\{color:#'), 'the ' + c + ' tone');
});
