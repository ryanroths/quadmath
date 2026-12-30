// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Playground's class and core guard (sim.html mapRefusal, Ryan's rulings
// 2026-12-04): the Playground flies on the Betaflight core only, so the 85
// (classic physics), ?core=js and a 65 or 75 whose Betaflight did not load are
// refused there. A pick says so (FLY THE 75 on the 85's); a link, a reload or a
// boot lands on the class's own map (the 85's: The Warehouse), unsaved. The
// guard keys on the class (droneType), never the build or the Preset list. The
// Playground's built-in tracks have boards for the 65 and 75 only
// (sim-retention.js boardClassesFor), on the page and in the Worker.
//
// sim.html's functions are cut out and run over stubs; the wiring is pinned as
// text. Node only: what the pickers look like and the toast order on a real
// page are a browser check.
//
//   node --test tools/test_sim_playground_class_guard.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAPS, mapOpen, knownMapId, classDefaultMap, freestyleIdFor, DEFAULT_MAP } from '../sim-tracks.js';
import {
  BF_ONLY_MAPS, BF_CORE_CLASSES, CLASS_IDS, boardClassesFor, builtinBoardTrack, normalizeBuiltinSubmit, escapeHtml,
} from '../sim-retention.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const worker = readFileSync(join(root, 'workers/sim-leaderboard/src/index.js'), 'utf8').replace(/\r\n/g, '\n');
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
// A function's text: a one-line function (its braces balanced on its line) is that line.
const pick = (name) => {
  const i = html.indexOf(`function ${name}(`);
  assert.ok(i > 0, name);
  const first = html.slice(i, html.indexOf('\n', i));
  const n = (c) => first.split(c).length - 1;
  if (n('{') > 0 && n('{') === n('}')) return first + '\n';
  return html.slice(i, html.indexOf('\n}\n', i) + 3);
};
const line = (re) => { const m = html.match(re); assert.ok(m, String(re)); return m[0]; };
const run = (names, values, body) => new Function(...names, body)(...values);
const PG = 'playground';
const RYAN_85 = "THE 85MM CLASS CAN'T FLY THE PLAYGROUND — PICK THE 65 OR 75";

// The guard's constants and mapRefusal, with the page's BF_CLASSES (its keys:
// the classes Betaflight flies), on a core and with failed Betaflight loads.
const GUARD_SRC = [
  line(/\nconst PG_NEEDS_BF_CORE=[^\n]*\n/), line(/\nconst PG_NEEDS_65_75=[^\n]*\n/), line(/\nconst PG_BF_FAILED=[^\n]*\n/),
  html.slice(html.indexOf('const BF_CLASSES={'), html.indexOf('};', html.indexOf('const BF_CLASSES={')) + 2),
  pick('mapRefusal'), pick('refusalShort'),
].join('\n');
function guard({ core = 'bf', type = 'whoop65', failed = [] } = {}) {
  const bfClasses = Object.fromEntries(failed.map((t) => [t, { failed: true }]));
  return run(['BF_ONLY_MAPS', 'CORE_KIND', 'BF_CLASS_TUNES', 'bfClasses', 'droneType'], [BF_ONLY_MAPS, core, { whoop65: {} }, bfClasses, type],
    `${GUARD_SRC}\nreturn {mapRefusal,refusalShort,BF_CLASSES,PG_NEEDS_BF_CORE,PG_NEEDS_65_75,PG_BF_FAILED};`);
}
const TYPES = ['whoop65', 'whoop75', 'whoop85'];

test('mapRefusal: the 85 is refused on the Playground in Ryan\'s words; the 65 and 75 fly it on Betaflight; every other map takes every class', () => {
  const g = guard();
  assert.equal(g.PG_NEEDS_65_75, RYAN_85, 'Ryan\'s wording, word for word');
  assert.deepEqual(TYPES.map((t) => g.mapRefusal(PG, t)), ['', '', RYAN_85]);
  for (const m of MAPS.map((x) => x.id).filter((id) => id !== PG)) {
    assert.deepEqual(TYPES.map((t) => g.mapRefusal(m, t)), ['', '', ''], m);
  }
  assert.equal(g.mapRefusal(null, 'whoop85'), '', 'no map');
  assert.equal(g.mapRefusal('nowhere', 'whoop85'), '', 'an unknown map');
  // The flying class by default (droneType).
  assert.equal(guard({ type: 'whoop85' }).mapRefusal(PG), RYAN_85);
  assert.equal(guard({ type: 'whoop75' }).mapRefusal(PG), '');
  assert.equal(g.refusalShort(RYAN_85), 'Needs the 65 or 75');
  assert.equal(g.refusalShort(g.PG_NEEDS_BF_CORE), 'Needs the Betaflight core');
  assert.equal(g.refusalShort(g.PG_BF_FAILED), 'Needs the Betaflight core');
});

test('mapRefusal: ?core=js refuses every class on the Playground with the core\'s words (not "pick the 65 or 75"); a failed load refuses that class only', () => {
  const js = guard({ core: 'js' });
  for (const t of TYPES) assert.equal(js.mapRefusal(PG, t), js.PG_NEEDS_BF_CORE, t + ' on ?core=js');
  assert.match(js.PG_NEEDS_BF_CORE, /BETAFLIGHT CORE/);
  assert.equal(js.mapRefusal('depot', 'whoop85'), '', 'other maps fly the js core as before');
  const failed = guard({ failed: ['whoop75'] });
  assert.deepEqual(TYPES.map((t) => failed.mapRefusal(PG, t)), ['', failed.PG_BF_FAILED, RYAN_85]);
  assert.match(failed.PG_BF_FAILED, /BETAFLIGHT DID NOT LOAD/);
  assert.equal(failed.mapRefusal('rig', 'whoop75'), '');
  assert.equal(new Set([js.PG_NEEDS_BF_CORE, failed.PG_BF_FAILED, RYAN_85]).size, 3, 'three different messages');
});

test('the guard is keyed on the class: BF_CLASSES (the 65 and 75) is sim-retention.js BF_CORE_CLASSES, and the Playground is the one BF_ONLY_MAPS map', () => {
  const { BF_CLASSES } = guard();
  assert.deepEqual(Object.keys(BF_CLASSES), BF_CORE_CLASSES.map((c) => 'whoop' + c));
  assert.deepEqual(BF_ONLY_MAPS, [PG]);
  assert.ok(html.includes('  BF_ONLY_MAPS,\n} from "./sim-retention.js'), 'sim.html takes the map list from sim-retention.js');
  const refusal = pick('mapRefusal');
  for (const banned of ['currentBuild', 'frameMm', 'BUILD_PRESETS', 'buildPreset', 'core.kind', 'cs.kind']) {
    assert.ok(!refusal.includes(banned), 'mapRefusal reads no ' + banned);
  }
  // The 85's own map is The Warehouse: a refused link lands there.
  assert.equal(classDefaultMap(85), 'depot');
  assert.equal(MAPS.find((m) => m.id === 'depot').name, 'The Warehouse');
});

// sayRefused, refusedToClassMap, flyThe75 and syncClassGuardUI over stubs.
function refuser({ type = 'whoop85', core = 'bf', failed = [], map = 'rig', switchTo = true } = {}) {
  const calls = [], timers = [];
  let tid = 0;
  const bfClasses = Object.fromEntries(failed.map((t) => [t, { failed: true }]));
  const doc = { getElementById: (id) => (id === 'droneType' ? sel : null) };
  const sel = { options: TYPES.map((value) => ({ value, disabled: false })) };
  const api = run(
    ['BF_ONLY_MAPS', 'CORE_KIND', 'BF_CLASS_TUNES', 'bfClasses', 'setTimeout', 'clearTimeout', 'toast', 'escapeHtml', 'setMap', 'classMap', 'DEFAULT_MAP',
      'freestyleIdFor', 'isFreestyleTrackId', 'startFreestyle', 'flyPickedTrack', 'roomJoinCode', 'applyDuel', 'resetQuad', 'document', 'calls', 'SWITCH'],
    [BF_ONLY_MAPS, core, { whoop65: {} }, bfClasses, (f) => { timers.push({ id: ++tid, f }); return tid; },
      (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); }, (m, o) => calls.push(['toast', m, o]), escapeHtml,
      (m, t, o) => { calls.push(['setMap', m, t, o]); return Promise.resolve(); }, () => classDefaultMap(+String(api.type()).slice(5)), DEFAULT_MAP,
      freestyleIdFor, (id) => String(id).endsWith('-freestyle'), (m) => { calls.push(['startFreestyle', m]); return { map: m }; },
      (m, id) => { calls.push(['flyPickedTrack', m, id]); return { map: m, track: id }; },
      (code) => { calls.push(['roomJoinCode', code]); return null; }, (d, o) => { calls.push(['applyDuel', d, o]); api.setRival(d.ghost); },
      () => calls.push('resetQuad'), doc, calls, switchTo],
    `let droneType=${JSON.stringify(type)},currentMap=${JSON.stringify(map)},rivalGhost=null,activeLine=null;
const droneSel={value:droneType,onchange(){calls.push(['onchange',droneSel.value]);if(SWITCH)droneType=droneSel.value;else droneSel.value=droneType;}};
let buildSyncs=0;function syncBuildUI(){buildSyncs++;}
${GUARD_SRC}
${line(/\nlet refusedTarget=[^\n]*\n/)}
${pick('sayRefused')}
${pick('unsayRefused')}
${pick('refusedToClassMap')}
${pick('refusedLanding')}
${pick('flyThe75')}
${pick('classRefusal')}
${pick('syncClassGuardUI')}
return {sayRefused,unsayRefused,refusedToClassMap,flyThe75,syncClassGuardUI,mapRefusal,PG_NEEDS_BF_CORE,PG_BF_FAILED,
  type:()=>droneType,target:()=>refusedTarget,landed:()=>refusedLanded,setCurrentMap:(m)=>{currentMap=m;},
  setRival:(g)=>{rivalGhost=g;},activeLine:()=>activeLine,buildSyncs:()=>buildSyncs};`);
  const flush = () => { const f = timers.splice(0); f.forEach((x) => x.f()); return f.length; };
  return { api, calls, timers, flush, sel };
}

test('sayRefused: said last (after the asker\'s own toasts), once per turn, again on a later ask; the 85\'s carries FLY THE 75 when the 75 can fly the map', () => {
  const r = refuser();
  r.api.sayRefused(PG, 'playground-loop', RYAN_85);
  assert.equal(r.calls.length, 0, 'not now: after whatever asked has toasted');
  assert.equal(r.flush(), 1);
  const [kind, m, o] = r.calls[0];
  assert.equal(kind, 'toast');
  assert.equal(m, escapeHtml(RYAN_85) + ' <button type="button" id="toastFly75">FLY THE 75</button>');
  assert.deepEqual(o, { html: true, ms: 7000 });
  assert.deepEqual(r.api.target(), { map: PG, track: 'playground-loop' });
  // A boot asks twice: its own map, then the query's, whose resetQuad toasts RESET at once.
  // The refusal is said again, after RESET: the last toast on screen.
  r.calls.length = 0;
  r.api.sayRefused(PG, 'playground-sprint', RYAN_85);
  r.calls.push(['toast', 'RESET']);
  assert.equal(r.flush(), 1, 'said again');
  assert.equal(r.calls.length, 2);
  assert.equal(r.calls[1][0], 'toast');
  assert.ok(r.calls[1][1].startsWith(escapeHtml(RYAN_85)), 'the refusal last, over RESET');
  assert.deepEqual(r.api.target(), { map: PG, track: 'playground-sprint' }, 'the target is the last asked');
  // Asked twice in one turn: said once, the target the last asked.
  r.calls.length = 0;
  r.api.sayRefused(PG, 'playground-loop', RYAN_85);
  r.api.sayRefused(PG, null, RYAN_85);
  assert.equal(r.flush(), 1, 'said once');
  assert.deepEqual(r.api.target(), { map: PG, track: null });
  // Unsaid before it showed (a boot's ?build= makes the class fly the map): no toast, no target.
  r.calls.length = 0;
  r.api.sayRefused(PG, 'playground-loop', RYAN_85);
  r.api.unsayRefused();
  assert.equal(r.flush(), 0, 'not said');
  assert.equal(r.api.target(), null);
  assert.deepEqual(r.calls, []);
  // No FLY THE 75 when the 75 can't fly it either: ?core=js, or the 75's Betaflight failed.
  const js = refuser({ core: 'js' });
  js.api.sayRefused(PG, null, js.api.PG_NEEDS_BF_CORE);
  js.flush();
  assert.deepEqual(js.calls, [['toast', js.api.PG_NEEDS_BF_CORE, { ms: 4500 }]]);
  const f75 = refuser({ failed: ['whoop75'] });
  f75.api.sayRefused(PG, null, RYAN_85);
  f75.flush();
  assert.deepEqual(f75.calls, [['toast', RYAN_85, { ms: 4500 }]], 'the 75 failed to load: no button that would refuse it too');
  // A 65 or 75 refused the 85 (the Quad buttons, Drone type): they fly the map already, no button.
  for (const type of ['whoop65', 'whoop75']) {
    const own = refuser({ type, map: PG });
    own.api.sayRefused(PG, 'playground-loop', RYAN_85);
    own.flush();
    assert.deepEqual(own.calls, [['toast', RYAN_85, { ms: 4500 }]], type + ': no FLY THE 75');
  }
});

test('refusedToClassMap: the class\'s own map, unsaved (the 85: The Warehouse), and the refusal said', () => {
  const r = refuser();
  r.api.refusedToClassMap(PG, 'playground-loop', RYAN_85);
  assert.deepEqual(r.calls, [['setMap', 'depot', freestyleIdFor('depot'), { save: false }]]);
  assert.deepEqual(r.api.landed(), { map: 'depot', track: freestyleIdFor('depot') }, 'where it landed, kept');
  r.flush();
  assert.equal(r.calls[1][0], 'toast');
  assert.deepEqual(r.api.target(), { map: PG, track: 'playground-loop' });
  const r65 = refuser({ type: 'whoop65', core: 'js' });
  r65.api.refusedToClassMap(PG, null, r65.api.PG_NEEDS_BF_CORE);
  assert.deepEqual(r65.calls[0], ['setMap', 'rig', freestyleIdFor('rig'), { save: false }], 'the 65 on ?core=js: the Rig, its own map');
});

test('FLY THE 75: Drone type\'s own change to the 75, then the refused map and track', () => {
  const r = refuser();
  r.api.sayRefused(PG, 'playground-loop', RYAN_85);
  r.calls.length = 0;
  r.api.flyThe75();
  assert.deepEqual(r.calls, [['onchange', 'whoop75'], ['flyPickedTrack', PG, 'playground-loop']]);
  assert.equal(r.api.type(), 'whoop75');
  const free = refuser();
  free.api.sayRefused(PG, freestyleIdFor(PG), RYAN_85);
  free.calls.length = 0;
  free.api.flyThe75();
  assert.deepEqual(free.calls, [['onchange', 'whoop75'], ['startFreestyle', PG]], 'a freestyle target: Fly on that map');
  const none = refuser();
  none.api.sayRefused(PG, null, RYAN_85);
  none.calls.length = 0;
  none.api.flyThe75();
  assert.deepEqual(none.calls, [['onchange', 'whoop75'], ['startFreestyle', PG]], 'no track: Fly on that map');
  // The change refused (the picker put back): nothing flown.
  const stuck = refuser({ switchTo: false });
  stuck.api.sayRefused(PG, 'playground-loop', RYAN_85);
  stuck.calls.length = 0;
  assert.equal(stuck.api.flyThe75(), null);
  assert.deepEqual(stuck.calls, [['onchange', 'whoop75']]);
  // Already the 75: no change, straight to the map.
  const on75 = refuser({ type: 'whoop75' });
  on75.api.sayRefused(PG, 'playground-sprint', RYAN_85);
  on75.calls.length = 0;
  on75.api.flyThe75();
  assert.deepEqual(on75.calls, [['flyPickedTrack', PG, 'playground-sprint']]);
  // A refused room: joined again. A refused duel or ghost: loaded again, its rival with it.
  const room = refuser();
  room.api.sayRefused(PG, null, RYAN_85);
  room.api.target().room = 'ABCD';
  room.calls.length = 0;
  room.api.flyThe75();
  assert.deepEqual(room.calls, [['onchange', 'whoop75'], ['roomJoinCode', 'ABCD']]);
  // A duel: the map and the track's pad first, then the duel there. A line link's banner too.
  const duel = refuser();
  const parsed = { type: 'duel', ghost: { name: 'Rival', samples: [1, 2] } };
  duel.api.sayRefused(PG, 'playground-loop', RYAN_85);
  duel.api.target().duel = parsed;
  duel.calls.length = 0;
  duel.api.flyThe75();
  assert.deepEqual(duel.calls, [['onchange', 'whoop75'], ['setMap', PG, 'playground-loop', { save: false }], 'resetQuad', ['applyDuel', parsed, { pick: true }]]);
  assert.equal(duel.api.activeLine(), null, 'a pasted duel: no line banner');
  const lineLink = refuser();
  lineLink.api.sayRefused(PG, 'playground-loop', RYAN_85);
  Object.assign(lineLink.api.target(), { duel: parsed, line: true });
  lineLink.api.flyThe75();
  assert.deepEqual(lineLink.api.activeLine(), { name: 'Rival', rival: parsed.ghost }, 'a line link: its banner');
});

test('Drone type greys what the map refuses: the 85 on the Playground; nothing elsewhere', () => {
  const r = refuser({ type: 'whoop65', map: PG });
  r.api.syncClassGuardUI();
  assert.deepEqual(r.sel.options.map((o) => o.disabled), [false, false, true]);
  r.api.setCurrentMap('depot');
  r.api.syncClassGuardUI();
  assert.deepEqual(r.sel.options.map((o) => o.disabled), [false, false, false]);
  const js = refuser({ type: 'whoop65', map: PG, core: 'js' });
  js.api.syncClassGuardUI();
  assert.deepEqual(js.sel.options.map((o) => o.disabled), [true, true, true]);
  // The Quad buttons with it (syncBuildUI), once #droneType has its options:
  // before that, mapRefusal's own consts may not be set yet.
  assert.equal(r.api.buildSyncs(), 2, 'the Quad buttons follow each time');
  const early = refuser({ type: 'whoop65', map: PG });
  early.sel.options.length = 0;
  early.api.syncClassGuardUI();
  assert.equal(early.api.buildSyncs(), 0, 'not before the picker has its classes');
  // Run at the end of every setMap; found by id (setMap may run before droneSel's line).
  assert.match(pick('setMap'), /roomCheckPlace\(\);\n {2}syncClassGuardUI\(\);\n\}\n$/);
  assert.ok(!pick('syncClassGuardUI').includes('droneSel'));
});

test('the untouched first map (nothing asked, saved or flown): the 85 can be picked there, and the map follows the class', () => {
  const at = (over) => {
    const s = { back: PG, session: false, armed: false, saved: false, map: PG, track: freestyleIdFor(PG), ...over };
    return run(['mapRefusal', 'coreArmed', 'hasSelected', 'freestyleIdFor', 's'], [guard().mapRefusal, () => s.armed, () => s.saved, freestyleIdFor, s],
      `const classBackdrop=s.back,sessionLive=s.session,currentMap=s.map,activeTrackId=s.track;
${pick('onBackdrop')}${pick('classRefusal')}return classRefusal('whoop85');`);
  };
  assert.equal(at({}), '');
  for (const over of [{ back: null }, { session: true }, { armed: true }, { saved: true }, { track: 'playground-loop' }]) assert.equal(at(over), RYAN_85, JSON.stringify(over));
});

test('classMap: the Playground on a class and core that fly it, else the class\'s own map', () => {
  const at = (type, core = 'bf', failed = []) => run(['mapRefusal', 'classDefaultMap', 'DEFAULT_MAP', 'droneType', 'DRONE_TYPES'],
    [guard({ core, type, failed }).mapRefusal, classDefaultMap, DEFAULT_MAP, type, { whoop65: { frame: 65 }, whoop75: { frame: 75 }, whoop85: { frame: 85 } }],
    `${pick('classMap')}return classMap();`);
  assert.deepEqual(TYPES.map((t) => at(t)), [PG, PG, 'depot']);
  assert.deepEqual(TYPES.map((t) => at(t, 'js')), ['rig', 'depot', 'depot']);
  assert.equal(at('whoop65', 'bf', ['whoop65']), 'rig', 'Betaflight did not load');
});

test('setMap: the one choke point; a refused map goes to the class\'s own map before anything is set', () => {
  const src = pick('setMap');
  const guardLine = '  {const no=mapRefusal(knownMapId(mapId));if(no)return refusedToClassMap(knownMapId(mapId),trackId,no);}\n';
  assert.ok(src.includes(guardLine));
  assert.ok(src.indexOf(guardLine) < src.indexOf('currentMap=knownMapId(mapId)||DEFAULT_MAP;'), 'before currentMap is set');
  assert.ok(src.indexOf(guardLine) < src.indexOf('saveSelected('), 'before anything is saved');
  assert.ok(!/await /.test(src.slice(0, src.indexOf(guardLine))), 'nothing awaited first: applyQueryBoot reads the map when setMap returns');
  const g = guard({ type: 'whoop85' });
  const head = (mapId, trackId) => run(['mapRefusal', 'knownMapId', 'refusedToClassMap'],
    [g.mapRefusal, knownMapId, (m, t, no) => ['refused', m, t, no]], `return (function(mapId,trackId){\n${guardLine}return 'through';})(${JSON.stringify(mapId)},${JSON.stringify(trackId)});`);
  assert.deepEqual(head(PG, 'playground-loop'), ['refused', PG, 'playground-loop', RYAN_85]);
  assert.equal(head('depot', 'depot-loop'), 'through');
  assert.equal(head('nowhere', null), 'through', 'an unknown map falls through to setMap\'s own fallback');
});

test('Drone type: a class the map refuses is refused and the picker put back; anywhere else it changes as before; a switch mid-run ends the run', () => {
  const start = html.indexOf('droneSel.onchange=()=>{');
  const body = html.slice(start, html.indexOf('\n};\n', start) + 3);
  const pickType = (map, from, to, running = false) => {
    const calls = [];
    const g = guard({ type: from });
    const api = run(['mapRefusal', 'sayRefused', 'applyDroneType', 'applyBuild', 'classDefault', 'DRONE_TYPES', 'toast', 'selectCore', 'followClassMap', 'localStorage',
      'syncBuildUI', 'classSwitchEndsRun', 'calls'],
      [g.mapRefusal, (m, t, no) => calls.push(['sayRefused', m, t, no]), () => calls.push('applyDroneType'), () => calls.push('applyBuild'), (f) => ({ frameMm: f }),
        { whoop65: { label: 'A', frame: 65 }, whoop75: { label: 'B', frame: 75 }, whoop85: { label: 'C', frame: 85 } }, (t) => calls.push(['toast', t]),
        () => calls.push('selectCore'), () => calls.push('followClassMap'), { setItem: (k, v) => calls.push(['save', v]) },
        () => calls.push('syncBuildUI'), () => { calls.push('classSwitchEndsRun'); return running; }, calls],
      `let droneType=${JSON.stringify(from)};const currentMap=${JSON.stringify(map)},activeTrackId='t1';const droneSel={value:${JSON.stringify(to)}};
${pick('classRefusal')}
${body}
droneSel.onchange();return {droneType,value:droneSel.value};`);
    return { ...api, calls };
  };
  const no = pickType(PG, 'whoop65', 'whoop85');
  assert.deepEqual(no, { droneType: 'whoop65', value: 'whoop65', calls: [['sayRefused', PG, 't1', RYAN_85], 'syncBuildUI'] }, 'nothing set, nothing saved, the buttons put back');
  const ok = pickType(PG, 'whoop65', 'whoop75');
  assert.equal(ok.droneType, 'whoop75');
  assert.deepEqual(ok.calls, ['classSwitchEndsRun', ['save', 'whoop75'], 'applyDroneType', 'applyBuild', ['toast', 'B'], 'selectCore', 'followClassMap']);
  assert.equal(pickType('depot', 'whoop65', 'whoop85').droneType, 'whoop85', 'the 85 anywhere else');
  // A run in progress: ended before the class changes, and the toast says so.
  const mid = pickType('depot', 'whoop65', 'whoop75', true);
  assert.deepEqual(mid.calls.slice(0, 2), ['classSwitchEndsRun', ['save', 'whoop75']], 'the run ends first');
  assert.deepEqual(mid.calls.find((c) => c[0] === 'toast'), ['toast', 'B · RUN ENDED']);
  // The class flying already: nothing (no run ended, nothing re-applied).
  assert.deepEqual(pickType('depot', 'whoop75', 'whoop75', true), { droneType: 'whoop75', value: 'whoop75', calls: [] });
});

test('classSwitchEndsRun: a run in progress is left (leaveRace) and a result card still asking closes; says whether a run ended', () => {
  const end = (running) => {
    const calls = [];
    const api = run(['leaveRace', 'closeResultCard', 'calls'], [() => calls.push('leaveRace'), () => calls.push('closeResultCard'), calls],
      `let runActive=${running};
${pick('classSwitchEndsRun')}
return {was:classSwitchEndsRun()};`);
    return { ...api, calls };
  };
  assert.deepEqual(end(true), { was: true, calls: ['leaveRace', 'closeResultCard'] });
  assert.deepEqual(end(false), { was: false, calls: ['closeResultCard'] });
});

test('the Quad buttons: the class flying pressed, a refused class greyed with its reason, still pressable; a press takes the Drone type path', () => {
  const g = guard({ type: 'whoop65' });
  const mk = (t) => {
    const attrs = { 'data-class': t };
    const cls = new Set();
    return { dataset: { class: t }, title: '', attrs, cls,
      setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; if (k === 'title') this.title = ''; },
      classList: { toggle(c, on) { if (on) cls.add(c); else cls.delete(c); } } };
  };
  const buttons = ['whoop65', 'whoop75', 'whoop85'].map(mk);
  const doc = { querySelectorAll: (q) => (q === '.class-pick [data-class]' ? buttons : []) };
  const sync = (map, type) => run(['mapRefusal', 'refusalShort', 'DRONE_TYPES', 'document'],
    [g.mapRefusal, (m) => 'short:' + m, { whoop65: {}, whoop75: {}, whoop85: {} }, doc],
    `let droneType=${JSON.stringify(type)};const currentMap=${JSON.stringify(map)};
${pick('classRefusal')}
${pick('syncBuildUI')}
syncBuildUI();return true;`);
  sync(PG, 'whoop75');
  assert.deepEqual(buttons.map((b) => b.attrs['aria-pressed']), ['false', 'true', 'false']);
  assert.deepEqual(buttons.map((b) => b.cls.has('refused')), [false, false, true]);
  assert.equal(buttons[2].attrs['aria-disabled'], 'true');
  assert.equal(buttons[2].title, 'short:' + RYAN_85);
  sync('depot', 'whoop85');
  assert.deepEqual(buttons.map((b) => b.attrs['aria-pressed']), ['false', 'false', 'true']);
  assert.deepEqual(buttons.map((b) => b.cls.has('refused')), [false, false, false]);
  assert.equal(buttons[2].attrs['aria-disabled'], undefined);
  // A press: #droneType's own change (pickClass), never a second path.
  const pc = pick('pickClass');
  assert.ok(pc.includes('if(DRONE_TYPES[type]&&type!==droneType){droneSel.value=type;droneSel.onchange();}'));
  assert.ok(html.includes("b.addEventListener('click',e=>{e.preventDefault();b.blur();pickClass(b.dataset.class);});"), 'Tune\'s');
  assert.ok(pick('openQuadPicker').includes("b.addEventListener('click',e=>{e.preventDefault();if(pickClass(b.dataset.class))hideMenuLayer();});"), 'the menu\'s');
});

test('applyBuild: a pilot\'s class change the map refuses is refused before anything is set or saved; a boot\'s applies (the map gives way after)', () => {
  const PAST = new Error('past the guard');
  const apply = (map, from, raw, opts) => {
    const calls = [];
    const g = guard({ type: from });
    const api = run(['mapRefusal', 'sayRefused', 'normalizeBuild', 'physicsFromBuild', 'saveBuild', 'applyPackFromBuild', 'syncBuildUI', 'calls'],
      [g.mapRefusal, (m, t, no) => calls.push(['sayRefused', m, no]), (b) => ({ ...b }), (b) => ({ droneType: 'whoop' + b.frameMm }),
        (b) => calls.push(['saveBuild', b.frameMm]), () => { throw PAST; }, () => calls.push('syncBuildUI'), calls],
      `let currentBuild={frameMm:65};const currentMap=${JSON.stringify(map)},activeTrackId='t1';
${pick('classRefusal')}
${pick('applyBuild')}
let r;try{r=applyBuild(${JSON.stringify(raw)},${JSON.stringify(opts)});}catch(e){if(e.message!=='past the guard')throw e;r='past';}
return {r,currentBuild};`);
    return { ...api, calls };
  };
  const refused = apply(PG, 'whoop65', { frameMm: 85 }, undefined);
  assert.deepEqual(refused, { r: null, currentBuild: { frameMm: 65 }, calls: [['sayRefused', PG, RYAN_85], 'syncBuildUI'] }, 'refused: the build untouched, unsaved, the form put back');
  assert.deepEqual(apply(PG, 'whoop65', { frameMm: 75 }, undefined).calls, [['saveBuild', 75]], 'the 75 there: applied');
  assert.deepEqual(apply('depot', 'whoop65', { frameMm: 85 }, undefined).calls, [['saveBuild', 85]], 'the 85 elsewhere: applied');
  const boot = apply(PG, 'whoop65', { frameMm: 85 }, { save: false, boot: true });
  assert.deepEqual([boot.r, boot.currentBuild, boot.calls], ['past', { frameMm: 85 }, []], 'a boot\'s build applies');
  // The boot's two: the saved build and ?build=, then the boot map gives way.
  assert.ok(html.includes("  if(loadBuild()||droneType!=='whoop65')applyBuild(classDefault(DRONE_TYPES[droneType].frame),{save:false,announce:false,boot:true});\n"));
  assert.ok(html.includes('    if(decoded) applyBuild(decoded,{save:false,announce:true,boot:true});\n' +
    '    // A class the boot map refuses (mapRefusal): the class\'s own map, unsaved.\n' +
    '    // A boot map refused for the saved class that the link\'s build can fly\n' +
    '    // (a 75\'s Playground link opened on the 85): the link\'s map after all,\n' +
    '    // unsaved, the refusal unsaid.\n' +
    '    const no=decoded?mapRefusal(currentMap):\'\';\n' +
    '    if(no&&classBackdrop&&currentMap===classBackdrop){const m=refusedLanding();classBackdrop=m;setMap(m,freestyleIdFor(m),{save:false});resetQuad();} // nothing asked for that map: the class\'s own, unsaid (not onBackdrop: a radio awake at load has the session live)\n' +
    '    else if(no){refusedToClassMap(currentMap,activeTrackId,no);resetQuad();}\n'));
  assert.equal(html.split('applyBuild(').length - 1, 4, 'applyBuild\'s callers: the definition and three calls (Drone type, the boot, ?build=), only the boot\'s two with boot:true');
  assert.equal(html.split('boot:true}').length - 1, 2);
});

test('Fly: a refused hint says so and flies nothing; a refused saved map is passed over for the class\'s map; a closed map still goes to the Rig', () => {
  const fly = ({ hint, saved = null, dev = true, type = 'whoop85', core = 'bf', refuseAll = false, on = null }) => {
    const calls = [];
    const g = guard({ type, core });
    if (refuseAll) g.mapRefusal = () => 'NO';
    const r = run(['savedSelection', 'mapOpen', 'DEV_UI', 'knownMapId', 'mapRefusal', 'sayRefused', 'freestyleIdFor', 'resolveFly', 'DEFAULT_MAP', 'classMap',
      'hideMenuLayer', 'leaveRace', 'coach', 'setMap', 'resetQuad', 'toggleStartMenu', 'panel', 'toast', 'ARCHIVE_TOAST', 'calls', 'currentMap'],
    [() => saved, mapOpen, dev, knownMapId, g.mapRefusal, (m, t, no) => calls.push(['sayRefused', m, t, no]), freestyleIdFor,
      ({ map }) => ({ map, track: freestyleIdFor(map) }), DEFAULT_MAP, () => classDefaultMap(+type.slice(5)),
      () => {}, () => {}, null, (m) => calls.push(['setMap', m]), () => {}, () => {}, { classList: { remove() {} } }, (m) => calls.push(['toast', m]), 'ARCHIVED', calls, on || classDefaultMap(+type.slice(5))],
    `let sessionLive=false,queryBooted=true;\n${pick('landedMap')}${pick('startFreestyle')}\nreturn startFreestyle(${JSON.stringify(hint)});`);
    return { r, calls };
  };
  assert.deepEqual(fly({ hint: PG }), { r: null, calls: [['sayRefused', PG, freestyleIdFor(PG), RYAN_85]] });
  assert.deepEqual(fly({ hint: PG, type: 'whoop75' }).calls, [['setMap', PG], ['toast', 'FREESTYLE — NO GATES']], 'the 75: flown');
  assert.deepEqual(fly({ hint: undefined, saved: { map: PG } }).calls, [['setMap', 'depot'], ['toast', 'FREESTYLE — NO GATES']], 'Fly, the Playground saved: the 85\'s own map');
  assert.deepEqual(fly({ hint: undefined, saved: { map: PG }, type: 'whoop65' }).calls[0], ['setMap', PG], 'the 65: its last map');
  assert.deepEqual(fly({ hint: PG, dev: false }), { r: null, calls: [['sayRefused', PG, freestyleIdFor(PG), RYAN_85]] }, 'public: refused without ?dev=1 too');
  assert.deepEqual(fly({ hint: 'gym', dev: false }).calls, [['setMap', 'rig'], ['toast', 'ARCHIVED']], 'a closed map without ?dev=1: the archive rule');
  assert.deepEqual(fly({ hint: 'gym', dev: false, refuseAll: true }).calls, [['setMap', 'rig'], ['toast', 'ARCHIVED']], 'a closed map that is also refused: the archive rule, not the refusal');
  assert.deepEqual(fly({ hint: PG, type: 'whoop65', core: 'js' }).calls, [['sayRefused', PG, freestyleIdFor(PG), guard({ core: 'js' }).PG_NEEDS_BF_CORE]]);
  // Nothing saved: the map the page landed on, the Rig after a closed link; one refused, the class's own.
  assert.deepEqual(fly({ hint: undefined, on: 'rig' }).calls[0], ['setMap', 'rig']);
  assert.deepEqual(fly({ hint: undefined, on: PG }).calls[0], ['setMap', 'depot']);
  assert.deepEqual(fly({ hint: undefined, on: 'garage', dev: false }).calls[0], ['setMap', 'depot'], 'never a closed one');
  // The Fly picker: a refused map is never the marked one.
  const choices = (type, saved, on = classDefaultMap(+type.slice(5))) => run(['currentMap', 'MAPS', 'mapOpen', 'savedSelection', 'DEV_UI', 'classMap', 'mapRefusal'],
    [on, MAPS, mapOpen, () => saved, true, () => classDefaultMap(+type.slice(5)), guard({ type }).mapRefusal], `let queryBooted=true;\n${pick('landedMap')}${pick('flyMapChoices')}\nreturn flyMapChoices();`);
  const c85 = choices('whoop85', { map: PG });
  assert.ok(c85.maps.some((m) => m.id === PG), 'still shown, greyed');
  assert.deepEqual([c85.last, c85.flown], ['depot', false]);
  const c65 = choices('whoop65', { map: PG });
  assert.deepEqual([c65.last, c65.flown], [PG, true]);
  const landed = choices('whoop65', null, 'rig');
  assert.deepEqual([landed.last, landed.flown], ['rig', false], 'nothing saved: the map landed on, not called flown');
});

test('a shared track link naming the Playground: the class\'s own map, the track kept for FLY THE 75; a closed map still goes to the Rig', () => {
  const link = ({ type = 'whoop85', dev = true, map = PG, refuseAll = false }) => {
    const calls = [];
    const g = guard({ type });
    if (refuseAll) g.mapRefusal = () => 'NO';
    const t = { id: 'custom-pg1', map, name: 'Pg One', gates: [] };
    const r = run(['trackCodeFromHash', 'location', 'trackFromLinkCode', 'toast', 'knownMapId', 'mapOpen', 'DEV_UI', 'closedTrackRef', 'archivedToRig', 'builderOn',
      'closeBuilder', 'mapRefusal', 'refusedToClassMap', 'resetQuad', 'hideMenuLayer', 'leaveRace', 'coach', 'toggleStartMenu', 'setMap', 'loadTrackBoard', 'calls'],
    [() => 'code', { hash: '#t=code' }, () => t, (m) => calls.push(['toast', m]), knownMapId, mapOpen, dev, () => false, () => calls.push('archivedToRig'), false,
      () => {}, g.mapRefusal, (m, id, no) => calls.push(['refusedToClassMap', m, id, no]), () => calls.push('resetQuad'), () => {}, () => {}, null, () => {},
      (m, id) => calls.push(['setMap', m, id]), () => calls.push('loadTrackBoard'), calls],
    `let customTracks=[],sessionLive=false;\n${pick('applyTrackLink')}\napplyTrackLink();return customTracks.map(c=>c.id);`);
    return { kept: r, calls };
  };
  assert.deepEqual(link({}), { kept: ['custom-pg1'], calls: [['refusedToClassMap', PG, 'custom-pg1', RYAN_85], 'resetQuad'] });
  assert.deepEqual(link({ type: 'whoop75' }).calls, [['setMap', PG, 'custom-pg1'], 'resetQuad', ['toast', 'SHARED TRACK: Pg One'], 'loadTrackBoard']);
  assert.deepEqual(link({ dev: false }).calls, [['refusedToClassMap', PG, 'custom-pg1', RYAN_85], 'resetQuad'], 'public: refused without ?dev=1 too');
  assert.deepEqual(link({ dev: false, map: 'gym' }).calls, ['archivedToRig'], 'a closed map without ?dev=1: the archive rule');
  assert.deepEqual(link({ dev: false, map: 'gym', refuseAll: true }).calls, ['archivedToRig'], 'a closed map that is also refused: the archive rule, not the refusal');
});

test('every other way onto a map: the refusal after the closed-map gate (line links and duels, Import, Builder Fly, Tracks, rooms, spot links, a failed Betaflight load)', () => {
  const after = (fn, gate, guardLine) => {
    const src = fn.startsWith('\n') ? fn : pick(fn);
    assert.ok(src.includes(gate + guardLine), (fn.length < 40 ? fn : 'block') + ': ' + guardLine.trim());
  };
  // A duel or ghost pasted in Tune is a pick (refused in place); a line link lands on the class's map.
  after('applyDuel', "  if(t&&((t.map&&!mapOpen(t.map,DEV_UI))||closedTrackRef(t))){archivedToRig();return;}\n",
    "  {const no=t&&t.map?mapRefusal(t.map):'';if(no){if(o.pick)sayRefused(t.map,t.id,no);else{refusedToClassMap(t.map,t.id,no);resetQuad();}refusedTarget.duel=parsed;return;}}\n");
  assert.ok(pick('importGhost').includes("      if(parsed.type==='duel'||parsed.type==='ghost'){\n        applyDuel(parsed,{pick:true});\n"), 'Tune: a pick');
  assert.ok(html.includes("    const duel={type:'duel',ghost,track};\n    applyDuel(duel);\n"), 'a line link: not a pick');
  assert.ok(html.includes('    if(refusedTarget&&refusedTarget.duel===duel)refusedTarget.line=true;\n'), 'a refused line link: FLY THE 75 brings its banner');
  // A room: refused through sayRefused (FLY THE 75 joins it), not roomError's plain, upper-cased toast.
  after('roomJoin', "{room.close();throw new Error('THAT ROOM IS ON A CLOSED MAP');}\n",
    '  {const no=mapRefusal(knownMapId(room.map));if(no){room.close();sayRefused(knownMapId(room.map),null,no);refusedTarget.room=room.code;const e=new Error(no);e.said=true;throw e;}}\n');
  for (const fn of ['roomCreate', 'roomJoinCode']) assert.ok(pick(fn).includes('catch(e){if(!(e&&e.said))toast(roomError(e),{ms:2500});return null;}'), fn + ': a said refusal is not toasted again');
  after('flyPickedTrack', "  if(!mapOpen(mapId,DEV_UI)){archivedToRig();return null;} // a closed map's track (an archived map's without ?dev=1)\n",
    "  const refused=mapRefusal(mapId);\n  if(refused){sayRefused(mapId,id,refused);return null;} // a map the class or core can't fly\n");
  const builder = html.slice(html.indexOf("document.getElementById('builderImport').onclick"), html.indexOf("document.getElementById('builderClose').onclick"));
  assert.ok(builder.includes("      if(!mapOpen(t.map,DEV_UI)||closedTrackRef(t)){archivedToRig();return;}\n      {const no=mapRefusal(t.map);if(no){sayRefused(t.map,null,no);return;}}\n      builder.draft=t;\n"), 'Import');
  assert.ok(builder.includes("      saveCustomTracks(customTracks);\n      {const no=mapRefusal(t.map);if(no){sayRefused(t.map,t.id,no);return;}}\n      currentTrackObj=t;\n"), 'Builder Fly: the track saved, not flown');
  const picker = pick('openTrackPicker');
  assert.ok(picker.includes("class=\"'+(m.id===pickerMap?'on':'')+(mapRefusal(m.id)?' refused':'')+'\""), 'Tracks: a refused map\'s tab greyed');
  assert.ok(picker.includes("(mapRefusal(pickerMap)?'<p class=\"refused-note\">'+escapeHtml(mapRefusal(pickerMap))+'</p>':'')"), 'and why, over its list');
  assert.ok(picker.includes('pb.onclick=()=>{const no=mapRefusal(pickerMap);if(no){sayRefused(pickerMap,null,no);return;}hideMenuLayer();'), 'Build on this map');
  assert.ok(picker.includes('flyPickedTrack(pickerMap,id)'), 'its rows: flyPickedTrack\'s refusal');
  const flyPicker = pick('openFlyPicker');
  assert.ok(flyPicker.includes("(no?' refused':'')") && flyPicker.includes("'<small class=\"no\">'+refusalShort(no)+'</small>'"), 'Fly: the card greyed, its line');
  assert.ok(flyPicker.includes('b.onclick=()=>pickDoorMap(b.dataset.flyMap)'), 'a tap: pickDoorMap');
  assert.ok(pick('pickDoorMap').startsWith("function pickDoorMap(id){\n  const no=mapRefusal(id);\n  if(no){sayRefused(id,freestyleIdFor(id),no);return;}\n"), 'its refusal, before anything moves');
  const boot = pick('applyQueryBoot');
  // The early boot (before the tracks and ?build=) lands a refused hint quietly; applyQueryBoot says it.
  assert.ok(html.includes('  let m=bootMapHint();\n') && html.includes('  if(mapRefusal(m))m=refusedLanding();\n  if(m===currentMap)return;\n'), 'the early boot: quiet');
  // A later boot step flying something else (a daily, weekly, drill, spot or secret link): the refusal unsaid.
  assert.ok(boot.includes('  if(refusedTimer&&refusedLanded&&(currentMap!==refusedLanded.map||String(activeTrackId)!==String(refusedLanded.track)))unsayRefused();\n  applyTrackLink();\n'), 'later steps: theirs the last word');
  // ?build=: the boot map judged with the saved class first; a link whose build flies it lands there after all.
  assert.ok(boot.includes('  const bootRefused=mapRefusal(boot.map);\n  if(map||trackRaw||!already){\n'), 'the boot map judged before the build');
  assert.ok(boot.includes("    else if(no){refusedToClassMap(currentMap,activeTrackId,no);resetQuad();}\n    else if(decoded&&bootRefused&&!mapRefusal(boot.map)){unsayRefused();setMap(boot.map,boot.track,{save:false});resetQuad();}\n"), 'the link\'s build flies it: its map after all');
  assert.ok(boot.includes("  const sparkNo=(sparkQ||secretQ)&&mapOpen(sparkMap,DEV_UI)?mapRefusal(sparkMap):'';\n" +
    '  if(sparkNo){refusedToClassMap(sparkMap,freestyleIdFor(sparkMap),sparkNo);resetQuad();}\n' +
    '  if((sparkQ||secretQ)&&secrets&&mapOpen(sparkMap,DEV_UI)&&!sparkNo){\n'), 'spot links');
  const core = pick('selectCore');
  const caught = core.slice(core.indexOf('.catch(e=>{'));
  assert.ok(caught.includes("toast('BETAFLIGHT DID NOT LOAD — FLYING CLASSIC PHYSICS',{ms:3500});"), 'the load failure\'s own toast stays');
  assert.ok(caught.includes("    syncClassGuardUI();\n    const no=droneType===type?mapRefusal(currentMap):'';\n    if(no){const free=fsRun.free;refusedToClassMap(currentMap,activeTrackId,no);fsRun.free=free;resetQuad();}\n"),
    'a failed load on the Playground: the class\'s own map');
  // FLY THE 75 is wired in toast() as the other buttons are.
  assert.ok(pick('toast').includes("const fly75Btn=document.getElementById('toastFly75');\n    if(fly75Btn)fly75Btn.onclick=function(e){e.preventDefault();fly75Btn.blur();flyThe75();};"));
  // The CSS for the greyed cards and tabs.
  assert.ok(html.includes('  .menu-layer .fly-map.refused,.track-maps button.refused{opacity:.55}\n'));
});

// The class rule is checked here on the shared code (sim-retention.js), which the page's
// builtinCheck and the Worker's POST both run (the page's own builtinBoardTrack(id) also asks
// mapOpen: a closed map's tracks have no board).
test('boards: the Playground\'s built-in tracks have the 65 and 75 boards only, in the shared submit check and the Worker\'s GETs (text)', async () => {
  for (const id of MAPS.map((m) => m.id)) assert.deepEqual(boardClassesFor(id), id === PG ? [65, 75] : CLASS_IDS, id);
  assert.deepEqual(CLASS_IDS, [65, 75, 85]);
  const loop = readJson('tracks/playground-loop.json');
  const rig = readJson('tracks/rig-loop.json');
  const tracks = [loop, { ...rig, id: 'rig-loop' }];
  assert.equal(builtinBoardTrack(tracks, 'playground-loop'), loop, 'no class: the track (as before)');
  assert.equal(builtinBoardTrack(tracks, 'playground-loop', 85), null, 'no 85 board');
  assert.equal(builtinBoardTrack(tracks, 'playground-loop', 65), loop);
  assert.equal(builtinBoardTrack(tracks, 'playground-loop', 75), loop);
  assert.equal(builtinBoardTrack(tracks, 'rig-loop', 85).id, 'rig-loop', 'the 85 keeps its boards elsewhere');
  // The submit (the page's builtinCheck and the Worker's POST, and a Daily Line's run on a built-in track).
  const body = (frameMm) => ({ track: 'playground-loop', trackHash: 'x', frameMm, name: 'Tester', timeMs: 20000, ghost: null, token: 'x' });
  assert.deepEqual(await normalizeBuiltinSubmit(body(85), tracks), { ok: false, reason: 'NO BOARD' });
  for (const c of [65, 75]) assert.notEqual((await normalizeBuiltinSubmit(body(c), tracks)).reason, 'NO BOARD', c + ': past the board check');
  // The Worker's three GETs (it bundles sim-retention.js), pinned as text here; its copy of the
  // tracks, sim-builtin-boards.js, has the Playground's two from v0.10.0 (test_sim_playground.mjs).
  assert.match(worker, /\n {2}boardClassesFor,\n\} from '\.\.\/\.\.\/\.\.\/sim-retention\.js';/);
  const get = (path) => { const i = worker.indexOf(`path === '${path}'`); assert.ok(i > 0, path); return worker.slice(i, worker.indexOf('\n  }\n', i)); };
  for (const p of ['/api/builtin/board', '/api/builtin/ghost']) {
    const g = get(p);
    assert.ok(g.includes("const bt = builtinBoardTrack(BUILTIN_BOARD_TRACKS, url.searchParams.get('track'), c);"), p + ': NO BOARD for a class the map has none for');
    assert.ok(g.indexOf('const c = classId(') < g.indexOf('const bt = '), p + ': the class first');
  }
  assert.ok(get('/api/builtin/tops').includes('      if (!boardClassesFor(bt.map).includes(c)) continue;'), 'tops: no 85 row for a Playground track');
});
