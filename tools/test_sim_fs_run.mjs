// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The freestyle run as the page shows it (sim-tricks.js MEDAL_LINES,
// geoHash, runBoardKey, the HUD's run line), in Node. The run's rules are
// in tools/test_sim_tricks_run.mjs; the page's wiring (sim.html fsRunTick)
// in tools/test_sim_fs_run_page.mjs.
//   - Medal lines per mode and map: Angle's from what Angle flies; a map
//     with none has no medal and no next-medal line.
//   - The next medal counts from the one held: a medal earned is never
//     taken away, so a lower run still points past it.
//   - geoHash: the boxes a trick reads, gates left out, in any order; a
//     box moved 1 cm is a new map.
//   - A run board's key and a medal's key are store keys (okKey); the board
//     key moves with the map, the class, the mode and PHYS_VER, the medal's
//     only with the map and the mode.
//   - The HUD's line: BRONZE AT 80 before a first run; the clock and the
//     score in a run (the live combo in it); RUN n · LAND TO GO AGAIN after
//     its time; then BEST, the medal and the next one.
//   - A flight-mode switch mid-run voids the run, both directions, on the
//     bf and the js core (rulings 2026-12-13: no dual scoring): nothing on
//     either board, RUN ENDED · MODE CHANGED said, then LAND TO START A RUN
//     once it has been read, and no run until the quad has been down. In
//     the close (past its 60 s) the switch ends it by the time on the board
//     it flew on instead. Acro and Horizon are one board: no void.
//   - On the js core in Angle (no run begins there) the idle line is empty.
//   - A class switched in a run's close ends it by the time; its counts go
//     under the class and core it flew on (sim.html's own fsRunTick,
//     fsRunResult and countNote, run on the real count pings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCountPings } from '../sim-retention.js';
import { auxMode } from '../sim-core-adapter.js';
import * as T from '../sim-tricks.js';
import {
  createTricks, MEDAL_LINES, MEDAL_NAMES, medalLines, medalRank, nextMedal, geoHash, runBoardKey, medalKey, runClock,
  RUN_S, runBest, recordRun, medalFor, recordMedal, emptyStore, mapIsIndoor, SCORE_VER, ACRO_SCORE_VER,
} from '../sim-tricks.js';
import { throttleSafeToArm } from '../sim-3d.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const box = (x0, y0, z0, x1, y1, z1, tag) => {
  const b = { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
  if (tag) b._tag = tag;
  return b;
};

test('medal lines per mode and map: Angle the round-4 Angle line (Playground 130 / 275 / 400, Rig 110 / 400 / 500, Warehouse 80 / 375 / 450, House 80 / 425 / 575, Bando 100 / 475 / 575); no lines, no medal', () => {
  assert.deepEqual(MEDAL_NAMES, ['', 'BRONZE', 'SILVER', 'GOLD']);
  // Owner rulings 2026-12-10 (round4-report.md C), re-pooled on the fixed ledger in commit 625911c.
  assert.deepEqual([...medalLines('playground', 'angle')], [130, 275, 400]);
  assert.deepEqual([...medalLines('rig', 'angle')], [110, 400, 500]);
  assert.deepEqual([...medalLines('depot', 'angle')], [80, 375, 450]);
  assert.deepEqual([...medalLines('house', 'angle')], [80, 425, 575]);
  assert.deepEqual([...medalLines('bando', 'angle')], [100, 475, 575]);
  assert.equal(mapIsIndoor('playground'), false, 'the Playground scores outdoors');
  assert.equal(medalLines('city', 'angle'), null);
  assert.equal(medalLines('toString', 'angle'), null, 'no prototype keys');
  for (const mode of Object.keys(MEDAL_LINES)) {
    for (const [map, l] of Object.entries(MEDAL_LINES[mode])) {
      assert.equal(l.length, 3, mode + ' ' + map);
      assert.ok(l[0] > 0 && l[0] < l[1] && l[1] < l[2], mode + ' ' + map + ' rises');
    }
  }
  assert.deepEqual([0, 109, 110, 399, 400, 499, 500, 9000].map((s) => medalRank('rig', 'angle', s)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(medalRank('house', 'angle', 575), 3);
  assert.equal(medalRank('house', 'angle', 574), 2);
  assert.equal(medalRank('city', 'angle', 9000), 0);
  // Acro has its own lines (25, 55 and 85 % of the best all-out run flown on
  // each, 2026-12-30), above Angle's on every map; a map without them has no
  // medal. From here on they only get easier: no number below may go up.
  const acro = { rig: [700, 1550, 2350], house: [450, 1000, 1550], depot: [1100, 2400, 3700], bando: [500, 1050, 1650], playground: [750, 1650, 2550] };
  for (const map of Object.keys(acro)) assert.deepEqual([...medalLines(map, 'acro')], acro[map], map);
  const best = { rig: 2781, house: 1840, depot: 4377, bando: 1928, playground: 3005 };
  for (const map of Object.keys(best)) assert.deepEqual([0.25, 0.55, 0.85].map((x) => Math.round(best[map] * x / 50) * 50), acro[map], map + ': from its best run');
  for (const map of ['rig', 'house', 'depot', 'bando', 'playground']) {
    const a = medalLines(map, 'angle'), c = medalLines(map, 'acro');
    for (let i = 0; i < 3; i++) assert.ok(c[i] > a[i], map + ' Acro above Angle');
  }
  assert.equal(medalRank('city', 'acro', 9000), 0, 'no lines, no medal');
  assert.deepEqual([129, 130, 274, 275, 399, 400].map((v) => medalRank('playground', 'angle', v)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([749, 750, 1649, 1650, 2549, 2550].map((v) => medalRank('playground', 'acro', v)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([1099, 1100, 2399, 2400, 3699, 3700].map((v) => medalRank('depot', 'acro', v)), [0, 1, 1, 2, 2, 3]);
  assert.equal(medalRank('house', 'acro', 1550), 3);
  assert.deepEqual(nextMedal('bando', 'acro', 700, 1), { rank: 2, at: 1050 });
});

test('the next medal counts from the one held, never below it', () => {
  assert.deepEqual(nextMedal('rig', 'angle', 0, 0), { rank: 1, at: 110 });
  assert.deepEqual(nextMedal('rig', 'angle', 350, 0), { rank: 2, at: 400 });
  assert.deepEqual(nextMedal('rig', 'angle', 60, 2), { rank: 3, at: 500 }, 'silver held: gold next, whatever this run scored');
  assert.equal(nextMedal('rig', 'angle', 60, 3), null, 'gold held');
  assert.equal(nextMedal('rig', 'angle', 600, 0), null);
  assert.deepEqual(nextMedal('house', 'angle', 500, 1), { rank: 3, at: 575 });
  assert.equal(nextMedal('city', 'angle', 0, 0), null, 'no lines');
});

test('geoHash: the boxes a trick reads, gates left out, in any order; a box moved 1 cm is another map', () => {
  const a = [box(0, 0, 0, 3.5, 2, 1), box(-7, 0, 4, -6.9, 8.4, 9), box(10, 0, 10, 10.35, 3.5, 10.35)];
  const h = geoHash(a);
  assert.match(h, /^[0-9a-f]{8}$/);
  assert.equal(geoHash(a), h, 'the same each time');
  assert.equal(geoHash([a[2], a[0], a[1]]), h, 'in any order');
  assert.equal(geoHash([...a, box(2, 1, 2, 3, 3, 2.2, 'gate')]), h, 'a race gate is not the map');
  assert.equal(geoHash([...a, null, {}, { min: { x: 0 } }]), h, 'junk left out');
  const moved = a.map((b, i) => (i === 1 ? box(-7, 0, 4, -6.9, 8.4, 9.01) : b));
  assert.notEqual(geoHash(moved), h, 'one face 1 cm over');
  assert.equal(geoHash(a.map((b) => box(b.min.x + 0.001, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z))), h, 'under half a centimetre: the same');
  assert.notEqual(geoHash(a.slice(0, 2)), h, 'a box gone');
  assert.equal(geoHash([]), geoHash(null));
});

test('board and medal keys: store keys; the board moves with map, geometry, class, mode and physics (and on Angle the scoring version), the medal with map and mode', () => {
  const k = runBoardKey('playground', 'deadbeef', 85, 'angle', 8);
  // SCORE_VER 1 (the Angle line, 2026-12-10) on the Angle key only: Angle bests start empty.
  assert.equal(SCORE_VER, 1);
  assert.equal(k, 'f.playground.deadbeef.85.angle.p8.s1');
  assert.equal(runBoardKey('playground', 'deadbeef', 65, 'angle', 9), 'f.playground.deadbeef.65.angle.p9.s1');
  // ACRO_SCORE_VER on the Acro key only: 1 (SLIDE DISARM / SLIDE RIDE, 2026-12-18), 2 (the Acro
  // trick rules, 2026-12-23), 3 (the Barani's points, 2026-12-30). Acro bests start empty at each.
  assert.equal(ACRO_SCORE_VER, 3);
  assert.equal(runBoardKey('playground', 'deadbeef', 65, 'acro', 9), 'f.playground.deadbeef.65.acro.p9.a3');
  assert.equal(runBoardKey('rig', '0a0b0c0d', 65, 'horizon', 9), 'f.rig.0a0b0c0d.65.acro.p9.a3', 'anything but Angle is Acro');
  assert.equal(medalKey('depot', 'angle'), 'm.depot.angle');
  assert.equal(medalKey('depot', 'acro'), 'm.depot.acro');
  const s = emptyStore();
  assert.equal(recordRun(s, k, 640), true, 'a store key');
  assert.equal(runBest(s, k), 640);
  assert.equal(recordMedal(s, medalKey('playground', 'angle'), 2), true);
  assert.equal(medalFor(s, 'm.playground.angle'), 2);
});

test('an Acro best saved on the scoring of now earns its medal without a new run; an older best, an Angle one and a lower one do not', () => {
  const fly = (runs, medals, info) => {
    const storage = memStore();
    const s = emptyStore();
    for (const [k, v] of Object.entries(runs)) recordRun(s, k, v);
    for (const [k, v] of Object.entries(medals)) recordMedal(s, k, v);
    storage.setItem(T.TRICKS_KEY, JSON.stringify(s));
    const make = () => { const tr = createTricks({ document: null, storage, muted: () => true, now: () => 1, runs: true }); tr.setActive(true, info.map); return tr; };
    const tr = make();
    tr.setRunInfo(info);
    return { tr, medal: tr.medalFor(info.medal), kept: make().medalFor(info.medal) };
  };
  const key = (mode, map = 'rig') => runBoardKey(map, '0a0b0c0d', 75, mode, 9);
  const info = (mode, map = 'rig') => ({ key: key(mode, map), medal: medalKey(map, mode), map, mode });
  let r = fly({ [key('acro')]: 2781 }, { 'm.rig.acro': 2 }, info('acro'));
  assert.deepEqual([r.medal, r.kept], [3, 3], 'gold, and still there on the next page');
  assert.equal(r.tr.runHudLine(), 'BEST 2,781 · GOLD');
  assert.equal(fly({ [key('acro')]: 700 }, {}, info('acro')).medal, 1);
  assert.equal(fly({ [key('acro')]: 699 }, {}, info('acro')).medal, 0);
  assert.equal(fly({ [key('acro')]: 800 }, { 'm.rig.acro': 3 }, info('acro')).medal, 3, 'never lowered');
  assert.equal(fly({ [key('acro').replace(/a\d+$/, 'a2')]: 2781 }, {}, info('acro')).medal, 0, 'a best on the old scoring is not read');
  assert.equal(fly({ [key('angle')]: 9000 }, {}, info('angle')).medal, 0, 'Angle: a finished run only, as before');
  assert.equal(fly({ [key('acro', 'city')]: 9000 }, {}, info('acro', 'city')).medal, 0, 'no lines, no medal');
});

test('runClock: m:ss left, rounded up', () => {
  assert.deepEqual([60, 59.99, 42.2, 9.5, 1.0001, 0.2, 0, -3].map(runClock), ['1:00', '1:00', '0:43', '0:10', '0:02', '0:01', '0:00', '0:00']);
});

test('the HUD line: before, in, after a run; the live combo in the score; the medal and the next one between runs', () => {
  const storage = memStore();
  const tr = createTricks({ document: null, storage, muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'depot');
  const key = runBoardKey('depot', 'abcdef01', 65, 'angle', 8);
  const medal = medalKey('depot', 'angle');
  tr.setRunInfo({ key, medal, map: 'depot', mode: 'angle' });
  assert.equal(tr.runHudLine(), 'BRONZE AT 80');
  assert.equal(tr.beginRun(key), true);
  assert.equal(tr.runHudLine(), '1:00 · 0');
  tr._award('yawspin', { dt: 2 });
  tr._award('prox', { dt: 0.6, face: 'x+1' });
  const live = tr.runScore();
  assert.ok(live > 0);
  assert.equal(tr.runHudLine(), '0:58 · ' + live.toLocaleString('en-US'), 'the live combo counts in the line');
  tr.step(null, RUN_S);
  assert.equal(tr.runState(), 'done');
  const r = tr.runResult();
  assert.equal(r.score, live, 'the combo banked at the time');
  assert.equal(tr.runHudLine(), 'RUN ' + live.toLocaleString('en-US') + ' · LAND TO GO AGAIN');
  tr.recordMedal(medal, medalRank('depot', 'angle', r.score));
  tr.runReady();
  const held = tr.medalFor(medal);
  const nx = nextMedal('depot', 'angle', r.score, held);
  const want = ['BEST ' + live.toLocaleString('en-US')];
  if (held) want.push(MEDAL_NAMES[held]);
  if (nx) want.push(MEDAL_NAMES[nx.rank] + ' AT ' + nx.at.toLocaleString('en-US'));
  assert.equal(tr.runHudLine(), want.join(' · '));
  // A medal earned stays on the line, the next past it, after a worse run.
  tr.recordMedal(medal, 2);
  assert.equal(tr.runHudLine(), 'BEST ' + live.toLocaleString('en-US') + ' · SILVER · GOLD AT 450');
  // A map with no lines: the best alone.
  tr.setRunInfo({ key: 'f.city.00000000.65.angle.p8', medal: 'm.city.angle', map: 'city', mode: 'angle' });
  assert.equal(tr.runHudLine(), '');
});

test('voidRun(\'mode\'): a run (no Angle line) voided by a mode switch keeps nothing on either board; its board never changes; only while a run flies', () => {
  const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'rig');
  const angle = runBoardKey('rig', '12345678', 75, 'angle', 8);
  const acro = runBoardKey('rig', '12345678', 75, 'acro', 8);
  assert.equal(tr.voidRun('mode'), false, 'no run');
  assert.equal(tr.setRunKey, undefined, 'no re-key to another board any more');
  for (const [from, to] of [[angle, acro], [acro, angle]]) {
    assert.equal(tr.beginRun(from), true);
    tr._award('yawspin', { dt: 2 });
    assert.ok(tr.runScore() > 0);
    assert.equal(tr.voidRun('mode'), true, 'voided');
    assert.equal(tr.runState(), 'idle');
    assert.equal(tr.runResult(), null, 'no result');
    assert.equal(tr.runScore(), 0);
    tr._award('flip', { dt: 1 });
    tr.step(null, RUN_S);
    assert.equal(tr.runResult(), null, 'still none');
    assert.equal(tr.runBest(from), 0, 'nothing on its own board');
    assert.equal(tr.runBest(to), 0, 'nothing on the other');
  }
});

test('voidRun(\'mode\') past the time (a call waiting): no void, the run ends by the time on the board it flew its 60 s on', () => {
  for (const [mode, other] of [['angle', 'acro'], ['acro', 'angle']]) {
    const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
    tr.setActive(true, 'rig');
    const key = runBoardKey('rig', '12345678', 75, mode, 8);
    tr.beginRun(key);
    tr._award('yawspin', { dt: 50 });
    tr._pend(true);
    tr.step(null, 10);
    assert.equal(tr.runState(), 'running', mode + ': in the close');
    assert.equal(tr.voidRun('mode'), false, mode + ': not voided');
    const r = tr.runResult();
    assert.equal(r.end, 'time');
    assert.equal(r.key, key);
    assert.ok(r.score > 0);
    assert.equal(tr.runBest(key), r.score, mode + ': banked on its own board');
    assert.equal(tr.runBest(runBoardKey('rig', '12345678', 75, other, 8)), 0, mode + ': nothing on the other');
  }
});

test('sim.html: a mode switch voids the run (both directions, reason mode, its toast), down first; fsRun.acro set only at a begin; a result shown even out of free flight', () => {
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  const i = src.indexOf('function fsRunTick(ms){');
  assert.ok(i > 0);
  const body = src.slice(i, src.indexOf('function fsRunResult(r){', i));
  assert.ok(body.includes("else if(fsRun.acro!==(fsMode()!=='angle')){if(tricks.voidRun('mode')){sayRunEnded('MODE CHANGED');holdStartFlying();}}"), 'void both ways; its reason said as every hold says its own, held');
  assert.ok(!/setRunKey/.test(src), 'no re-key left on the page');
  assert.equal((body.match(/fsRun\.acro=/g) || []).length, 1, 'fsRun.acro set at the begin only');
  const show = body.indexOf('fsRunShow();');
  assert.ok(show > 0 && show < body.indexOf('if(!tricks.isActive())return;'), 'the result before the free-flight return');
  assert.ok(src.includes('function fsRunShow(){const r=tricks.runResult();if(r&&r!==fsRun.shown){fsRun.shown=r;fsRunResult(r);}}'));
});

test('sim.html: another track on the same map (a duel, the tutorial lap) voids a run flying and sets tricks by free flight, before its respawn', () => {
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  const i = src.indexOf('function setActiveTrack(id){');
  assert.ok(i > 0);
  const body = src.slice(i, src.indexOf('function leaveRace(){', i));
  const same = body.indexOf('const tid=trackRefId(t);');
  const v = body.indexOf("try{if(tricks){tricks.voidRun('track');tricks.setActive(isFreeFlight(t,tid),currentMap);}}catch(e){}");
  assert.ok(same > 0 && v > same, 'in the same-map branch');
  assert.ok(v < body.lastIndexOf('resetQuad();'), 'before the respawn (noteReset would end it as a respawn)');
});

// sim.html's freestyle run functions, verbatim, run on a stand-in page.
// o: more of sim.html (lines: a declaration's line; fns: functions), names
// for it (own) and what to hand back (ret).
function pageRun(o = {}) {
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const fn = (name) => {
    const start = html.indexOf('function ' + name + '(');
    assert.ok(start > 0, name);
    for (let i = html.indexOf('{', start), d = 0; i < html.length; i++) {
      if (html[i] === '{') d++;
      else if (html[i] === '}' && --d === 0) return html.slice(start, i + 1);
    }
    throw new Error('unbalanced ' + name);
  };
  const line = (p) => { const i = html.indexOf(p); assert.ok(i > 0, p); return html.slice(i, html.indexOf('\n', i)); };
  const code = [line('const FS_READY_LAND_MS='), line('const fsRun={'), line('const HELD_START_TOAST='), line('const LANDED_UP_Z='), line('const SPAWN_DROP_M='), line('const LANDED_SPEED='), line('const heldStart='), line('const RUN_ENDED='), line('let fsRadio='), ...(o.lines || []).map(line),
    ...['fsGeo', 'switchesOn', 'pageOwnsAngle', 'bfRadio', 'camMode', 'fsMode', 'fsKey', 'fsRunShow', 'fsRunTick', 'fsRunResult', 'noRunWhy', 'countNote', 'slowNow', 'downStill', 'landedUpright', 'landedNow', 'inSpawnDrop', 'holdStartFlying', 'tickHeldStart', 'runEndedShows', 'sayHeldStart', 'runEndedUnseen', 'sayRunEnded', ...(o.fns || [])].map(fn)].join('\n');
  const page = {
    currentBuild: { frameMm: 65 }, core: { kind: 'bf' }, cs: { armed: true }, threeD: false, replayOn: false, builderOn: false,
    currentMap: 'rig', colliders: [box(0, 0, 0, 1, 1, 1)], flightMode: 'angle', coach: null, PHYS_VER: 8, air: true, simClockMs: 0, runEndedHidden: '', stick: { aux: null }, gpConnected: false, gpName: '', radioSwitches: null,
  };
  const toasts = [];
  const toastEl = { style: { opacity: '' }, textContent: '' }; // up until a test takes it down
  const sent = [];
  const countPings = createCountPings({ send: (b) => sent.push(b), off: () => '' });
  const tricks = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  tricks.setActive(true, 'rig');
  const own = {
    tricks, countPings, qp: { flightMode: 'angle' }, inTheAir: () => page.air,
    // Landed (heldStart): on the ground below (air false) and upright.
    onGroundBelow: () => !page.air, slideOn: () => !!page.slide, bodyUpZ: () => 1, easyMode: () => !!page.easy, throttleSafeToArm, toastEl, toast: (m) => { toasts.push(m); toastEl.textContent = m; toastEl.style.opacity = '1'; },
    document: { hidden: false }, feel: null, bfInputKind: () => 'radio',
    classId: (mm) => (mm === 75 || mm === 85 ? mm : 65), auxMode, ...(o.own || {}),
  };
  const env = new Proxy({}, {
    has: (_, k) => k in page || k in own || k in T,
    get: (_, k) => (k in page ? page[k] : k in own ? own[k] : T[k]),
    set: (_, k, v) => { page[k] = v; return true; },
  });
  const api = new Function('env', 'with (env) { ' + code + '\n return { fsRunTick, holdStartFlying, tickHeldStart, heldStart' + (o.ret ? ', ' + o.ret : '') + ' }; }')(env);
  countPings.note('ready', { class: 65, core: 'bf', input: 'radio' });
  return { page, tricks, sent, toasts, toastEl, ...api };
}

// A radio's switches on (2026-12-17, live: no Angle element paid there): the
// page's own mode stands still under them, at what it was when they took over.
test('sim.html: on a radio\'s switches the run goes on the board of the mode its angle switch flies, not the page\'s; the switch over mid-run voids it; a wizard with no angle switch keeps the page\'s', () => {
  const ranges = [{ box: 0, ch: 0, lo: 1700, hi: 2100 }, { box: 1, ch: 1, lo: 1700, hi: 2100 }];
  const ANGLE = [2000, 2000, 1000, 1000], ACRO = [2000, 1000, 1000, 1000];
  const radio = (own, aux, sw = { i: 5, sign: 1 }) => {
    const p = pageRun({ own: { qp: { flightMode: own } } });
    Object.assign(p.page, { core: { kind: 'bf', auxRanges: ranges }, gpConnected: true, radioSwitches: { on: true, arm: { i: 4, sign: 1 }, turtle: null, angle: sw }, stick: { aux } });
    p.fsRunTick(16);
    assert.equal(p.tricks.runState(), 'running');
    return p;
  };
  for (const own of ['acro', 'angle', 'horizon']) {
    assert.match(radio(own, ANGLE).tricks.runKey(), /\.angle\./, `the page in ${own}, the radio in Angle`);
    assert.match(radio(own, ACRO).tricks.runKey(), /\.acro\./, `the page in ${own}, the radio in Acro`);
  }
  assert.match(radio('angle', ACRO, null).tricks.runKey(), /\.angle\./, 'no angle switch: the page\'s toggle flies');
  let p = radio('acro', ANGLE);
  p.page.stick = { aux: ACRO }; p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'idle');
  assert.deepEqual(p.toasts, ['RUN ENDED · MODE CHANGED']);
  // A calibration or a stick turtle stops the AUX channels for its length: the
  // run goes on, whatever the page's own mode is or is made meanwhile; the
  // switch moved by the time they are back ends it.
  for (const [own, aux, other] of [['acro', ANGLE, ACRO], ['angle', ACRO, ANGLE]]) {
    p = radio(own, aux);
    p.page.stick = { aux: null }; p.fsRunTick(16);
    for (const m of ['angle', 'acro']) { p.page.qp = { flightMode: m }; p.fsRunTick(16); }
    p.page.stick = { aux }; p.fsRunTick(16);
    assert.equal(p.tricks.runState(), 'running', `no AUX for a while, the page in ${own}`);
    p.page.stick = { aux: null }; p.fsRunTick(16); p.page.stick = { aux: other }; p.fsRunTick(16);
    assert.deepEqual([p.tricks.runState(), p.toasts], ['idle', ['RUN ENDED · MODE CHANGED']]);
  }
  // The switches off, or the radio gone: the page's own mode flies, and counts.
  for (const gone of [{ gpConnected: false, gpName: '' }, { radioSwitches: { on: false } }]) {
    p = radio('acro', ANGLE);
    Object.assign(p.page, { stick: { aux: null } }, gone); p.fsRunTick(16);
    assert.equal(p.tricks.runState(), 'idle', JSON.stringify(gone));
  }
});

// Rulings 2026-12-08: no timed run begins from a held, lined-up flying
// start. Tune held on touch sticks in the air (watchTuneHold calls
// holdStartFlying on the hold's edge; tools/test_sim_input_arm_page.mjs):
// the next 60 s run begins only from a takeoff after landing, as after a
// run's time (FS_READY_LAND_MS down, or disarmed). fsRunTick's begin moved
// under heldStart for it.
test('sim.html: held in the air (Tune on touch sticks), no 60 s run begins until the quad has been down and is up again; never at resume', () => {
  let p = pageRun();
  p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running', 'a takeoff: a run');
  assert.equal(p.tricks.voidRun('tune'), true, 'Tune voids it');
  p.holdStartFlying();
  assert.equal(p.heldStart.on, true, 'held in the air');
  const steps = (ms) => { for (let t = 0; t < ms; t += 16) { p.tickHeldStart(16); p.fsRunTick(16); } };
  steps(320);
  assert.equal(p.tricks.runState(), 'idle', 'none from the air at resume');
  assert.deepEqual(p.toasts, ['LAND TO START A RUN'], 'said once');
  p.page.air = false; steps(480);
  assert.equal(p.heldStart.on, true, 'under 500 ms down: still held');
  p.page.air = true; steps(16);
  assert.equal(p.tricks.runState(), 'idle', 'a hop is not a landing');
  p.page.air = false; steps(512);
  assert.equal(p.heldStart.on, false, '500 ms down: let go');
  assert.equal(p.tricks.runState(), 'idle', 'on the ground: no run');
  p.page.air = true; steps(16);
  assert.equal(p.tricks.runState(), 'running', 'up again: a run');
  assert.deepEqual(p.toasts, ['LAND TO START A RUN'], 'said once only');
  // A disarm in the air is no landing (armed again up there: still held);
  // disarmed on the ground is down at once.
  p = pageRun();
  p.holdStartFlying();
  p.page.cs = { armed: false }; p.tickHeldStart(16);
  assert.equal(p.heldStart.on, true, 'disarmed in the air: still held');
  p.page.cs = { armed: true }; p.tickHeldStart(16); p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'idle', 'armed again in the air: no run');
  p.page.cs = { armed: false }; p.page.air = false; p.tickHeldStart(16);
  assert.equal(p.heldStart.on, false, 'disarmed on the ground: down');
  // Held on the ground (down 0.5 s, upright): nothing held. One step down
  // is no landing (rulings 2026-12-14). Held in the air disarmed: held.
  p = pageRun(); p.page.air = false; p.tickHeldStart(16); p.holdStartFlying();
  assert.equal(p.heldStart.on, true, 'one step on the ground: held');
  p = pageRun(); p.page.air = false; p.tickHeldStart(500); p.holdStartFlying();
  assert.equal(p.heldStart.on, false, 'on the ground');
  p = pageRun(); p.tickHeldStart(16); p.page.cs = { armed: false }; p.holdStartFlying();
  assert.equal(p.heldStart.on, true, 'flown, then disarmed in the air (falling): held');
  // Never armed since it was placed: its drop onto the pad is no flying start.
  p = pageRun(); p.page.cs = { armed: false, clearance: 0.34 }; p.tickHeldStart(16); p.holdStartFlying();
  assert.equal(p.heldStart.on, false, 'the drop onto the pad, not armed yet: nothing held');
  p.page.cs = { armed: true }; p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running', 'its takeoff a run');
  p = pageRun(); p.page.air = false; p.tickHeldStart(500); p.holdStartFlying(); p.page.air = true; p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running', 'held on the ground: its takeoff a run');
  // Each new hold says it again.
  p = pageRun(); p.holdStartFlying(); p.fsRunTick(16); p.holdStartFlying(); p.fsRunTick(16);
  assert.deepEqual(p.toasts, ['LAND TO START A RUN', 'LAND TO START A RUN']);
});

// The race offer (tickRaceOffer) waits for a run's end. Before heldStart a
// Tune void in the air let fsRunTick begin a run in the step the offer
// showed: up for one step, then down until the next disarm.
test('sim.html: a race offer due under a 60 s run shows when Tune voids the run in the air, and stays up: no run begins at resume to take it down', () => {
  const el = { hidden: true };
  const p = pageRun({
    lines: ['const RACE_OFFER_AIR_MS=', 'const RACE_OFFER_SHOW_MS=', 'const raceOffer={'], fns: ['tickRaceOffer', 'showRaceOffer', 'syncRaceOfferLabel'], ret: 'raceOffer, tickRaceOffer',
    own: {
      raceOfferTrack: () => ({ id: 'rig-sprint', map: 'rig', gates: [{}, {}, {}] }), raceOfferEl: el, MAPS: [{ id: 'rig', name: 'The Rig' }],
      document: { getElementById: () => ({}), body: { classList: { contains: () => false } } }, placeRaceOffer: () => {}, panel: { classList: { contains: () => false } },
      landOn: false, trackLabel: (id) => id, // the offer's label outside the short-landscape layout: RACE
    },
  });
  // stepCore's order.
  const step = (ms) => { p.page.simClockMs += ms; p.tickHeldStart(ms); p.tickRaceOffer(ms); p.fsRunTick(ms); };
  step(16);
  assert.equal(p.tricks.runState(), 'running', 'a takeoff: a run');
  step(30000);
  assert.ok(p.raceOffer.due && p.raceOffer.shows === 0 && el.hidden, '30 s in the air: due, waiting for the run: ' + JSON.stringify(p.raceOffer));
  assert.equal(p.tricks.voidRun('tune'), true);
  p.holdStartFlying();
  step(16);
  assert.ok(!el.hidden && p.raceOffer.shows === 1, 'shown at resume');
  for (let i = 0; i < 30; i++) step(16);
  assert.ok(!el.hidden && p.raceOffer.until > p.page.simClockMs, 'still up, its 10 s running: ' + JSON.stringify(p.raceOffer));
  assert.equal(p.tricks.runState(), 'idle', 'no run from the air');
  // Down, up: a run, which takes the showing down (as any run begun does).
  p.page.air = false; for (let i = 0; i < 40; i++) step(16);
  p.page.air = true; step(16);
  assert.equal(p.tricks.runState(), 'running', 'a takeoff after landing: a run');
  step(16);
  assert.equal(el.hidden, true, 'the run takes it down (the next step: tickRaceOffer runs first)');
});

// Upright on touch (body.port-touch) the offer takes the trick call's place:
// one due at a run's end waits for the last pop (a call paid in the close),
// then comes; a showing up is not taken down for a pop. Elsewhere, no wait.
test('sim.html: upright on touch, a race offer due at the run\'s end waits for the last call to show; never taken down for one; no wait elsewhere', () => {
  for (const port of [true, false]) {
    const el = { hidden: true };
    let busy = false;
    const p = pageRun({
      lines: ['const RACE_OFFER_AIR_MS=', 'const RACE_OFFER_SHOW_MS=', 'const raceOffer={'], fns: ['tickRaceOffer', 'showRaceOffer', 'syncRaceOfferLabel'], ret: 'raceOffer, tickRaceOffer',
      own: {
        raceOfferTrack: () => ({ id: 'rig-sprint', map: 'rig', gates: [{}, {}, {}] }), raceOfferEl: el, MAPS: [{ id: 'rig', name: 'The Rig' }],
        document: { getElementById: () => ({}), body: { classList: { contains: (c) => port && c === 'port-touch' } } }, placeRaceOffer: () => {}, panel: { classList: { contains: () => false } },
        landOn: false, trackLabel: (id) => id,
      },
    });
    p.tricks.popBusy = () => busy;
    const step = (ms) => { p.page.simClockMs += ms; p.tickHeldStart(ms); p.tickRaceOffer(ms); p.fsRunTick(ms); };
    step(16); step(30000);
    assert.ok(p.raceOffer.due && el.hidden, 'due under the run');
    p.tricks.step(null, 60);
    busy = true;
    step(16); step(16);
    assert.equal(p.tricks.runState(), 'done');
    assert.equal(el.hidden, port, port ? 'a call showing: the offer waits' : 'not upright on touch: no wait');
    busy = false; step(16);
    assert.equal(el.hidden, false, 'then it comes');
    busy = true; for (let i = 0; i < 10; i++) step(16);
    assert.equal(el.hidden, false, 'a pop never takes a showing down');
  }
});

test('sim.html: a gate run does not begin at its gate 0 from a held flying start (heldStart): gate 0 again once down, said each time; heldStart stepped before the gates and the runs read it', () => {
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes("    if(act.start&&heldStart.on){ // not from a held flying start (heldStart): gate 0 again, once down\n      nextGateIndex=0;\n      sayHeldStart(false);\n    }else if(act.start){\n      startRun();"), 'a line');
  assert.ok(src.includes("    if(passed===0&&!runActive&&heldStart.on){ // not from a held flying start (heldStart): gate 0 again, once down\n      nextGateIndex=0;\n      sayHeldStart(false);\n    }else if(passed===0&&!runActive){ // gate 0 with no run active"), 'a loop');
  assert.ok(src.includes('  tickHeldStart(simClockMs-simAtMs);\n  tickRaceOffer(simClockMs-simAtMs);\n  fsRunTick(simClockMs-simAtMs);\n'), 'each step, first');
  // updateGates reads it after the frame's steps (the loop: stepCore, then updateGates).
  assert.ok(src.indexOf('function stepCore(') > 0 && /updateOSD\(\);updateGates\(\);/.test(src));
});

test('a class switched in the close: the run ends by the time on its board; its fsrun and medal counts carry the class and core it flew on', () => {
  for (const how of ['bf 65 to 85 (the js core: a fresh frame)', 'js core 65 to 75 (no respawn: the close ends in the frame)']) {
    // No Angle run on the js core (rulings 2026-12-10, R5): the js case flies
    // Acro. The bf case is an Angle run: only the Yaw Spin, the Cradle and
    // the Dive of the old tricks pay there (R1).
    const p = pageRun(how.startsWith('js') ? { own: { qp: { flightMode: 'acro' } } } : {});
    if (how.startsWith('js')) p.page.core = { kind: 'js' };
    const kind = p.page.core.kind;
    p.fsRunTick(16); // takeoff on the 65: a run
    const key = p.tricks.runKey();
    const seq = how.startsWith('js') ? ['barani', 'powerloop', 'trippy', 'matty'] : ['yawspin', 'cradle', 'dive'];
    for (const e of seq) p.tricks._award(e, { dt: 18 / seq.length, obj: 1 });
    p.tricks._pend(true); // a call waiting at the time
    p.tricks.step(null, 42); // 0:00 (18 s of tricks flown)
    assert.equal(p.tricks.runState(), 'running', how + ': in the close');
    if (how.startsWith('bf')) {
      p.page.currentBuild = { frameMm: 85 };
      p.page.core = { kind: 'js' }; // bfPark: the js core; placeQuadAt clears the call
      p.tricks.resetDetector();
      p.fsRunTick(0); // the fresh frame: no step first, fsRunTick ends it
    } else {
      p.page.currentBuild = { frameMm: 75 };
      p.tricks._pend(false);
      p.tricks.step(null, 0.004); // the close ends in the frame's own step
      p.fsRunTick(4);
    }
    const r = p.tricks.runResult();
    assert.equal(r && r.end, 'time', how);
    assert.equal(r.key, key, how + ': its own board');
    const fs = p.sent.filter((b) => b.event.startsWith('fs'));
    assert.ok(fs.some((b) => b.event === 'fsrun'), how + ': ' + JSON.stringify(p.sent));
    assert.ok(fs.length > 1, how + ': a medal too');
    for (const b of fs) {
      assert.equal(b.class, 65, how + ': ' + JSON.stringify(b));
      assert.equal(b.core, kind, how + ': ' + JSON.stringify(b));
      assert.equal(b.map, 'rig');
    }
  }
});

// Rulings 2026-12-10 (R5): the Angle line is the bf core's. On the js core
// (the 85, or any run before Betaflight loads) no Angle run begins: its
// tricks keep the old rules, with no Angle best or medal. Acro is unchanged.
test('sim.html: an Angle run begins on the bf core only, with the Angle line; none on the js core; Acro on the js core as before', () => {
  let p = pageRun();
  p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running', 'bf, Angle: a run');
  assert.equal(p.tricks.angleRun(), true, 'flying the Angle line');
  assert.match(p.tricks.runKey(), /\.angle\.p8\.s1$/);
  p = pageRun();
  p.page.core = { kind: 'js' };
  for (let i = 0; i < 40; i++) p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'idle', 'js core, Angle: no run');
  assert.equal(p.tricks._award('flip', { dt: 1 }) > 0, true, 'its tricks keep the old rules');
  assert.equal(p.tricks.runScore(), 0, 'on no board');
  p.holdStartFlying();
  for (let i = 0; i < 40; i++) p.fsRunTick(16);
  assert.equal(p.heldStart.on, true, 'the menu opened in the air: held');
  assert.deepEqual(p.toasts, [], 'and no landing starts a run here: nothing said');
  p = pageRun({ own: { qp: { flightMode: 'acro' } } });
  p.page.core = { kind: 'js' };
  p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running', 'js core, Acro: a run');
  assert.equal(p.tricks.angleRun(), false);
  assert.match(p.tricks.runKey(), /\.acro\.p8\.a\d+$/);
});

// Rulings 2026-12-13 (1): a flight-mode switch mid-run voids the run, both
// directions, with its reason on screen (RUN ENDED · MODE CHANGED); no dual
// scoring. The next run waits for a landing (holdStartFlying); LAND TO START
// A RUN is said once the reason has had its time (sayHeldStart waits while RUN ENDED shows).
const RUN_TOAST = /^RUN \d/; // a run's result toast (RUN 420 · ...), not RUN ENDED
for (const [from, to, core] of [['angle', 'acro', 'bf'], ['acro', 'angle', 'bf'], ['acro', 'angle', 'js'], ['angle', 'horizon', 'bf']]) {
  test(`sim.html: an ${from} run on the ${core} core switched to ${to} is voided (mode), said; no run until the quad has been down; then a fresh ${to} run`, () => {
    const p = pageRun({ own: { qp: { flightMode: from } } });
    p.page.core = { kind: core };
    const step = (ms) => { for (let t = 0; t < ms; t += 16) { p.tickHeldStart(16); p.fsRunTick(16); } };
    step(16);
    assert.equal(p.tricks.runState(), 'running', 'a takeoff: a run');
    assert.equal(p.tricks.angleRun(), from === 'angle', 'the Angle line on an Angle run (bf)');
    const key0 = p.tricks.runKey();
    p.tricks._award('yawspin', { dt: 1 });
    assert.ok(p.tricks.runScore() > 0);
    p.page.qp = { flightMode: to };
    step(16);
    assert.equal(p.tricks.runState(), 'idle', 'voided');
    assert.equal(p.tricks.runResult(), null, 'no result');
    assert.equal(p.heldStart.on, true, 'held: down first');
    assert.deepEqual(p.toasts, ['RUN ENDED · MODE CHANGED'], 'the reason, alone');
    step(1600);
    assert.equal(p.toasts[p.toasts.length - 1], 'RUN ENDED · MODE CHANGED', 'not talked over while it is read');
    p.toastEl.style.opacity = '0';
    step(1200);
    const fresh = to !== 'angle' || core === 'bf'; // no Angle run on the js core (R5)
    assert.deepEqual(p.toasts, ['RUN ENDED · MODE CHANGED', ...(fresh ? ['LAND TO START A RUN'] : [])], 'then down first, once; not where no run begins');
    assert.equal(p.tricks.runState(), 'idle', 'still up: no run');
    assert.ok(!p.toasts.some((x) => RUN_TOAST.test(x)), 'no result toast');
    p.page.air = false; step(600);
    p.page.air = true; step(16);
    assert.equal(p.tricks.runState(), fresh ? 'running' : 'idle', fresh ? 'a fresh run after a landing' : 'js core, Angle: no run');
    if (fresh) assert.match(p.tricks.runKey(), to === 'angle' ? /\.angle\.p8\.s\d+$/ : /\.acro\.p8\.a\d+$/);
    assert.equal(p.tricks.runBest(key0), 0, 'nothing on its own board');
    if (fresh) assert.equal(p.tricks.runBest(p.tricks.runKey()), 0, 'nothing on the new board');
    assert.equal(p.tricks.runScore(), 0);
  });
}

test('sim.html: Acro to Horizon and back is one board: no void', () => {
  const p = pageRun({ own: { qp: { flightMode: 'acro' } } });
  p.fsRunTick(16);
  const key = p.tricks.runKey();
  p.page.qp = { flightMode: 'horizon' }; p.fsRunTick(16);
  p.page.qp = { flightMode: 'acro' }; p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'running');
  assert.equal(p.tricks.runKey(), key);
  assert.deepEqual(p.toasts, []);
});

// In the close the run has reached its time: a switch ends it by the time on
// the board it flew on (voidRun's rule for every void), no MODE CHANGED; the
// result and its medal under the mode it flew.
test('sim.html: a mode switch in the close: the run banks on its own board, no MODE CHANGED toast; then ready once landed', () => {
  for (const [from, to] of [['angle', 'acro'], ['acro', 'angle']]) {
    const p = pageRun({ own: { qp: { flightMode: from } } });
    p.fsRunTick(16);
    const key = p.tricks.runKey();
    for (const e of ['yawspin', 'cradle', 'dive']) p.tricks._award(e, { dt: 6, obj: 1 });
    p.tricks._pend(true);
    p.tricks.step(null, 42);
    assert.equal(p.tricks.runState(), 'running', from + ': in the close');
    p.page.qp = { flightMode: to };
    p.fsRunTick(16);
    const r = p.tricks.runResult();
    assert.equal(r && r.end, 'time', from + ': ended by the time');
    assert.equal(r.key, key, from + ': its own board');
    assert.equal(p.tricks.runBest(key), r.score);
    assert.ok(!p.toasts.includes('RUN ENDED · MODE CHANGED'), from + ': ' + JSON.stringify(p.toasts));
    assert.ok(p.toasts.some((x) => RUN_TOAST.test(x)), from + ': its result toast');
    assert.equal(p.heldStart.on, false, from + ': no hold (done waits for a landing itself)');
    for (let i = 0; i < 5; i++) p.fsRunTick(16);
    assert.equal(p.tricks.runState(), 'done', from + ': no new run in the air');
    assert.equal(p.toasts.filter((x) => RUN_TOAST.test(x)).length, 1, from + ': one result');
  }
});

// Rulings 2026-12-10 (R5): no Angle run, best or medal on the js core, so no
// medal to chase on the idle line either; it fills in once the bf core flies.
test('sim.html: the idle line is empty in Angle on the js core, the medal line once the bf core flies; Acro on the js core as before', () => {
  const p = pageRun();
  p.page.core = { kind: 'js' };
  p.fsRunTick(16);
  assert.equal(p.tricks.runState(), 'idle');
  assert.equal(p.tricks.runHudLine(), '', 'js core, Angle: no medal line');
  p.page.core = { kind: 'bf' };
  p.page.air = false;
  p.fsRunTick(16);
  assert.equal(p.tricks.runHudLine(), 'BRONZE AT 110', 'bf loaded: the Rig\'s Angle line');
  p.page.core = { kind: 'js' };
  p.fsRunTick(16);
  assert.equal(p.tricks.runHudLine(), '');
  p.page.qp = { flightMode: 'acro' };
  p.fsRunTick(16);
  assert.equal(p.tricks.runHudLine(), 'BRONZE AT ' + medalLines('rig', 'acro')[0].toLocaleString('en-US'), 'Acro on the js core: its line');
});

// The fresh-pack rule (owner, 2026-12-14, 2026-12-17): in Easy mode every timed
// freestyle run starts on a full pack; a switch pilot starts fresh if they
// disarm on the ground, else on the pack in hand after an armed landing. sim.html's fsPackTick, each step after fsRunTick: a pack
// flown since it was fresh swaps once the run is ready and the quad is
// down; on the bf core a respawn in place (AUTO_FRESH: no toast, no pack2),
// only disarmed and upright, or in Easy mode armed where Easy will not disarm
// (not raised) with the throttle down; landed armed otherwise in Easy mode, the
// next run waits, its toast saying what held the swap; the js core refills, armed or
// not, where a run could begin. packRun is a switch pilot unless o.page.easy.
function packRun(o = {}) {
  const placed = [];
  let p = null;
  p = pageRun({
    lines: ['const STALE_PACK_TOASTS=', 'const AUTO_FRESH=', 'const FS_EASY_SWAP_REST_MS='], fns: ['fsPackTick', 'freshPackAtArm', 'easyCrashFresh'], ret: 'fsPackTick, freshPackAtArm, noRunWhy, fsRun',
    own: {
      coreArmed: () => !!p.page.cs.armed, isLanded: () => !!p.page.rest && !p.page.air, coach: null, easyCrashAt: -Infinity, EASY_CRASH_MEMORY_MS: 3000, stuckNow: () => false, bodyUpZ: () => p.page.upZ, EASY_TURTLE_UP_Z: 0.5, slideHoldOn: () => !!p.page.slide,
      curHeading: () => 0.3, state: { pos: { x: 1, y: 2, z: 3 } }, BATT_FULL: 4.2,
      easyMode: () => !!p.page.easy, throttleSafeToArm,
      placeQuadAt: (x, y, z, yaw, opts) => { placed.push(opts); if (opts && opts.freshPack) p.page.packFlown = false; },
      ...(o.own || {}),
    },
  });
  Object.assign(p.page, { packFlown: false, upZ: 1, slide: false, rest: true, battCharge: 0.3, battV: 3.45, easy: false, easyArmState: { raised: true }, stick: { t: 0 } }, o.page || {});
  Object.assign(p.page.cs, { velocity: { x: 0, y: 0, z: 0 }, omega: { x: 0, y: 0, z: 0 }, clearance: 0 });
  const step = (ms) => { for (let t = 0; t < ms; t += 16) { p.tickHeldStart(16); p.fsRunTick(16); p.fsPackTick(16); } };
  const runOut = () => p.tricks.step(null, RUN_S - p.tricks.runTime() + 0.01);
  return { ...p, placed, step, runOut };
}

test('sim.html: the fresh-pack rule (bf): a flown pack swaps once the run is ready, down and disarmed, silently; landed armed on the switches, the next run flies the pack in hand', () => {
  const p = packRun();
  p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'a takeoff on a fresh pack: a run (the flag read from before it)');
  assert.equal(p.page.packFlown, true, 'then flown');
  p.runOut();
  p.step(16);
  assert.equal(p.tricks.runState(), 'done');
  p.page.air = false; p.step(600);
  assert.equal(p.tricks.runState(), 'idle', 'ready, landed armed');
  assert.deepEqual(p.placed, [], 'no swap under an armed quad (a reboot would disarm it)');
  p.page.air = true; p.step(160);
  assert.equal(p.tricks.runState(), 'running', 'landed armed: the next run, on the pack in hand');
  const said = () => p.toasts.filter((x) => /NEW PACK|LAND TO START/.test(x)).length;
  assert.equal(said(), 0, 'nothing to say: ' + JSON.stringify(p.toasts));
  p.runOut(); p.step(16);
  const n = p.toasts.length;
  p.page.air = false; p.page.upZ = 0.2; p.page.cs.armed = false; p.step(160);
  assert.deepEqual(p.placed, [], 'tipped: none (no free righting)');
  p.page.upZ = 1; p.page.slide = true; p.step(32);
  assert.deepEqual(p.placed, [], 'on a slide: none');
  p.page.slide = false; p.page.rest = false; p.step(320);
  assert.deepEqual(p.placed, [], 'still moving (a bounce, a tumble): none');
  p.page.rest = true; p.step(480);
  assert.deepEqual(p.placed, [], 'at rest under 500 ms: none');
  p.step(32);
  assert.equal(p.placed.length, 1, 'down, disarmed, upright, at rest 500 ms: one swap');
  assert.deepEqual(p.placed[0], { freshPack: true, auto: true }, 'the auto one');
  p.step(160);
  assert.equal(p.placed.length, 1, 'once');
  assert.equal(p.toasts.length, n, 'silent');
  p.page.cs.armed = true; p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'the next run, on the fresh pack');
  assert.equal(said(), 0);
});

// The owner's flight (2026-12-17): on the switches, Acro to Angle in the air,
// landed armed and off again, and no run began: not once, until he disarmed.
test('sim.html: on a radio\'s switches a run ended in the air waits for a landing, armed or not, said on the line; then the next takeoff is a run', () => {
  const LINE = 'NO RUN · LAND TO START';
  for (const how of ['mode', 'build']) {
    const p = packRun();
    p.page.core = { kind: 'bf', radioArmOn: true };
    p.page.air = false; p.step(600); // off the pad: a landing before the flight is not one after it
    p.page.air = true; p.step(160);
    assert.equal(p.tricks.runState(), 'running');
    if (how === 'mode') p.page.qp = { flightMode: 'acro' }; else p.tricks.voidRun('build');
    p.step(160);
    assert.equal(p.tricks.runState(), 'idle', how);
    assert.equal(p.tricks.runHudLine(), LINE, how + ': the line, in the air');
    p.step(20000);
    assert.equal(p.tricks.runHudLine(), LINE, how + ': it stays');
    p.page.air = false; p.step(400);
    assert.equal(p.tricks.runHudLine(), LINE, how + ': down, under 500 ms');
    p.page.air = true; p.step(160);
    assert.equal(p.tricks.runState(), 'idle', how + ': a touch and go is no landing');
    p.page.air = false; p.step(544);
    assert.notEqual(p.tricks.runHudLine(), LINE, how + ': landed');
    assert.deepEqual(p.placed, [], how + ': armed, no swap');
    p.page.air = true; p.step(16);
    assert.equal(p.tricks.runState(), 'running', how + ': off again, a run');
    assert.deepEqual(p.toasts.filter((x) => /NEW PACK/.test(x)), [], how);
  }
});

test('sim.html: on a radio\'s switches, down on its back and disarmed is no landing: no run in the crash flip\'s hop; upright again, one', () => {
  const p = packRun();
  p.page.core = { kind: 'bf', radioArmOn: false };
  p.step(160); p.runOut(); p.step(16);
  p.page.air = false; p.page.upZ = -0.9; p.page.cs.armed = false; p.step(1000);
  p.page.cs.armed = true; p.page.air = true; p.page.upZ = -0.04; p.step(112);
  assert.equal(p.tricks.runState(), 'idle', 'the flip off the ground');
  assert.equal(p.tricks.runHudLine(), 'NO RUN · LAND TO START');
  p.page.air = false; p.page.upZ = 1; p.step(600);
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'landed upright, then off');
});

test('sim.html: landed armed after a run, the line never says NO RUN on the way to the next', () => {
  const p = packRun();
  p.step(160); p.runOut(); p.step(16);
  p.page.air = false;
  const lines = new Set();
  for (let i = 0; i < 60; i++) { p.step(16); lines.add(p.tricks.runHudLine().replace(/[\d,]+/g, 'n')); }
  assert.deepEqual([...lines], ['RUN n · LAND TO GO AGAIN', 'BRONZE AT n']);
});

test('sim.html: the no-run line: in the air wherever a landing starts a run; nothing disarmed, in a run, before the first takeoff, in 3D, or in Angle on the js core', () => {
  const line = (p) => p.tricks.runHudLine();
  const held = (page) => { const p = packRun({ page }); p.page.air = true; p.page.rest = false; p.heldStart.on = true; p.step(16); return p; };
  for (const easy of [true, false]) {
    assert.equal(line(held({ easy })), 'NO RUN · LAND TO START');
    assert.doesNotMatch(line(held({ easy, cs: { armed: false } })), /NO RUN/, 'disarmed');
    assert.doesNotMatch(line(held({ easy, threeD: true })), /NO RUN/, '3D');
    assert.doesNotMatch(line(held({ easy, core: { kind: 'js' } })), /NO RUN/, 'Angle on the js core');
    const p = packRun({ page: { easy } });
    p.page.air = false; p.step(160);
    assert.doesNotMatch(line(p), /NO RUN/, 'armed on the pad, before the first takeoff');
    p.page.air = true; p.step(16);
    assert.doesNotMatch(line(p), /NO RUN/, 'in a run');
    p.runOut(); p.step(16);
    assert.match(line(p), /^RUN [\d,]+ · LAND TO GO AGAIN$/);
  }
  // Easy mode, down with the swap held: what it waits for.
  const p = packRun({ page: { easy: true } });
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.page.easyArmState = { raised: false }; p.page.stick = { t: 0.2 }; p.step(800);
  assert.equal(line(p), 'NO RUN · THROTTLE DOWN');
  p.page.rest = false; p.page.stick = { t: 0 }; p.step(16);
  assert.equal(line(p), 'NO RUN · SIT STILL');
});

// A radio's own arm switch (core.radioArmOn): on, it holds the swap whether or
// not Betaflight is armed, so the reboot never meets it on; off, the swap, and
// straight back on takes off on the full pack. The toasts name what to do.
test('sim.html: the fresh-pack rule (bf, a radio): no swap under an arm switch left on; off, swapped at once, and back on is a run; off and on before 500 ms at rest, or landed armed: a run on the pack in hand', () => {
  const said = (p) => p.toasts.filter((x) => /NEW PACK/.test(x));
  const land = () => {
    const p = packRun();
    p.page.core = { kind: 'bf', radioArmOn: true };
    p.step(16); p.runOut(); p.step(16);
    p.page.air = false;
    return p;
  };
  let p = land();
  p.page.cs.armed = false; p.step(1200);
  assert.deepEqual(p.placed, [], 'disarmed under the switch (Betaflight refusing it): none');
  p.page.core.radioArmOn = false; p.step(16);
  assert.deepEqual(p.placed, [{ freshPack: true, auto: true }], 'the switch off: swapped at the next step');
  p.page.core.radioArmOn = true; p.page.cs.armed = true; p.step(16);
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'straight back on and off the ground: a run');
  assert.deepEqual(said(p), []);
  p = land();
  p.step(240);
  p.page.core.radioArmOn = false; p.page.cs.armed = false; p.step(80);
  p.page.core.radioArmOn = true; p.page.cs.armed = true; p.step(16);
  p.page.air = true; p.step(16);
  assert.deepEqual(p.placed, [], 'under 500 ms at rest: none');
  assert.equal(p.tricks.runState(), 'running', 'and a run, on the pack in hand');
  assert.deepEqual(said(p), []);
  p = land();
  p.step(800); p.page.air = true; p.step(16);
  assert.deepEqual(p.placed, []);
  assert.equal(p.tricks.runState(), 'running', 'landed armed and off again: a run');
  assert.deepEqual(said(p), []);
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes('core.respawn(pos,q,{freshPack:!!(opts&&opts.freshPack),world,keepLink:!!(opts&&opts.auto)});'), 'the swap alone keeps the link');
});

// Review 2026-12-14: Easy mode down armed where Easy will not disarm (a
// turtle's own re-arm, Space on the ground: not raised), the throttle at the
// bottom: the swap's reboot disarms it, and the next takeoff is a run.
// A run ended on the ground (nothing held: landed) and off again at once on
// its flown pack: why it ended is read first, then what the pack waits for.
test('sim.html: what the next run waits for (Easy: THROTTLE DOWN FOR A NEW PACK) is said once RUN ENDED has shown', () => {
  const p = packRun({ page: { easy: true, stick: { t: 0.2 } } });
  p.step(16);
  p.page.air = false; p.step(600);
  assert.equal(p.tricks.runState(), 'running', 'a perch: the run goes on');
  p.page.qp = { flightMode: 'acro' }; p.step(16);
  assert.equal(p.heldStart.on, false, 'landed: not held');
  p.page.air = true; p.step(320);
  assert.equal(p.tricks.runState(), 'idle', 'no run on the flown pack');
  assert.deepEqual(p.toasts, ['RUN ENDED · MODE CHANGED'], 'not talked over');
  p.toastEl.style.opacity = '0'; p.step(320);
  assert.deepEqual(p.toasts, ['RUN ENDED · MODE CHANGED', 'THROTTLE DOWN FOR A NEW PACK'], 'then once');
});

test('sim.html: the fresh-pack rule (bf, Easy): down armed, not raised, throttle down: swapped at rest; throttle up: held (THROTTLE DOWN); disarmed then off before the rest: SIT STILL', () => {
  let p = packRun({ page: { easy: true } });
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.page.easyArmState = { raised: false }; p.step(320);
  assert.deepEqual(p.placed, [], 'the run not ready yet (500 ms down): none');
  p.step(208);
  assert.equal(p.tricks.runState(), 'idle', 'ready, landed armed (a turtle re-armed)');
  assert.deepEqual(p.placed, [{ freshPack: true, auto: true }], 'swapped armed: the reboot disarms it');
  p.page.cs.armed = false; p.step(16);
  p.page.cs.armed = true; p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'the next takeoff: a run');
  assert.deepEqual(p.toasts.filter((x) => /NEW PACK/.test(x)), []);
  // Already idle (a run voided in the air) and armed mid-bounce, so it sits
  // down armed (the input and arm page test on the bouncing Rig): 100 ms at
  // rest, not 500, and a lift right after is a run.
  p = packRun({ page: { easy: true } });
  p.step(16);
  p.tricks.voidRun('test'); p.step(16);
  assert.equal(p.tricks.runState(), 'idle');
  p.page.air = false; p.page.easyArmState = { raised: false }; p.step(80);
  assert.deepEqual(p.placed, [], 'under 100 ms at rest: none');
  p.step(32);
  assert.deepEqual(p.placed, [{ freshPack: true, auto: true }], 'at 100 ms: swapped');
  p.page.cs.armed = false; p.step(16);
  p.page.cs.armed = true; p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'a lift 300 ms after the touchdown: a run');
  // A crash still fresh: Easy's crash disarm first, no armed swap.
  p = packRun({ page: { easy: true } });
  p.step(16); p.tricks.voidRun('test'); p.step(16);
  p.page.air = false; p.page.easyArmState = { raised: false }; p.page.easyCrashAt = 0; p.page.simClockMs = 1000; p.step(200);
  assert.deepEqual(p.placed, [], 'crash fresh: none');
  // The throttle up on the ground (a touch thumb off the bottom): held, and said.
  p = packRun({ page: { easy: true } });
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.page.easyArmState = { raised: false }; p.page.stick = { t: 0.2 }; p.step(800);
  assert.deepEqual(p.placed, [], 'throttle up: no swap');
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'idle');
  assert.deepEqual(p.toasts.filter((x) => /NEW PACK/.test(x)), ['THROTTLE DOWN FOR A NEW PACK']);
  // Raised (Easy disarms that landing itself): no swap armed, Easy's own disarm first.
  p = packRun({ page: { easy: true } });
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.step(800);
  assert.deepEqual(p.placed, [], 'raised: Easy\'s landed disarm comes first');
  // Down disarmed, armed again and off before 500 ms at rest (a slide, a quick
  // raise): SIT STILL.
  p = packRun({ page: { easy: true } });
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.page.cs.armed = false; p.step(240);
  p.page.cs.armed = true; p.step(32);
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'idle');
  assert.deepEqual(p.placed, []);
  assert.deepEqual(p.toasts.filter((x) => /NEW PACK/.test(x)), ['SIT STILL FOR A NEW PACK']);
});

// Page run 2026-12-14 (tools/test_sim_input_arm_page.mjs, 2 of 3 runs): down
// disarmed, armed on the pad (s.tryArm, the ARM tap, Space) and off inside
// the 500 ms rest took off on the flown pack, and no run began. tryArm swaps
// first (freshPackAtArm): down and still, upright, off a slide, not stuck.
test('sim.html: the fresh-pack rule (bf): an arm on the pad swaps a flown pack first, so a quick takeoff is a run; not in the air, moving, tipped, on a slide or mid-run', () => {
  let p = packRun();
  p.step(16); p.runOut(); p.step(16);
  p.page.air = false; p.page.cs.armed = false; p.step(240);
  assert.deepEqual(p.placed, [], 'under 500 ms at rest: fsPackTick has not swapped');
  assert.equal(p.freshPackAtArm(), true, 'the arm swaps');
  assert.deepEqual(p.placed, [{ freshPack: true, auto: true }], 'the auto one');
  p.page.cs.armed = true; p.step(16);
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'a quick takeoff: a run on the fresh pack');
  assert.deepEqual(p.toasts.filter((x) => /NEW PACK/.test(x)), [], 'no hold said');
  assert.equal(p.freshPackAtArm(), false, 'mid-run, in the air: none');
  const no = (page, why) => {
    const q = packRun({ page });
    q.step(16); q.runOut(); q.step(16);
    q.page.air = false; q.page.cs.armed = false; q.step(48);
    Object.assign(q.page, page);
    assert.equal(q.freshPackAtArm(), false, why);
    assert.deepEqual(q.placed, [], why);
  };
  no({ rest: false }, 'still moving');
  no({ upZ: 0.2 }, 'tipped');
  no({ slide: true }, 'on a slide');
  no({ upZ: 0.7 }, 'leaning 45 degrees (an edge): not snapped level at the arm');
  no({ easyCrashAt: 0, simClockMs: 1000 }, 'a crash still fresh: Easy\'s crash disarm first');
  p = packRun();
  p.page.air = false; p.page.cs.armed = false; p.step(48);
  assert.equal(p.freshPackAtArm(), false, 'a pack never flown: kept');
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  const arm = html.slice(html.indexOf('function tryArm('), html.indexOf('core.setArm(true,{holdThrottle', html.indexOf('function tryArm(')));
  assert.ok(arm.includes('freshPackAtArm();') && arm.lastIndexOf('freshPackAtArm();') > arm.indexOf("if(core.kind==='bf'){"), 'tryArm swaps on the bf core, before its setArm');
});

test('sim.html: the fresh-pack rule: nothing for a pack never flown or out of free flight; R in the run ends it and the pack swaps at the ready', () => {
  let p = packRun();
  p.page.air = false; p.page.cs.armed = false; p.step(600);
  assert.deepEqual(p.placed, [], 'never flown (a pack set by hand stays: R keeps it)');
  p = packRun();
  p.step(16); p.runOut(); p.step(16);
  p.tricks.setActive(false, 'rig');
  p.page.air = false; p.page.cs.armed = false; p.step(600);
  assert.deepEqual(p.placed, [], 'out of free flight: no run, no swap');
  p.tricks.setActive(true, 'rig'); p.step(16);
  assert.equal(p.placed.length, 1, 'back in free flight, down: swapped before a run');
  p = packRun();
  p.step(16);
  p.tricks.noteReset();
  p.page.air = false; p.page.cs.armed = false; p.step(32);
  assert.equal(p.tricks.runState(), 'idle');
  assert.deepEqual(p.placed, [], 'not yet at rest 500 ms');
  p.step(512);
  assert.equal(p.placed.length, 1, 'R mid-run: the run ends, the flown pack swaps at the ready');
});

test('sim.html: the fresh-pack rule (js core): an Acro run\'s flown pack refills down, armed or not; none in Angle (no run there)', () => {
  let p = packRun({ own: { qp: { flightMode: 'acro' } } });
  p.page.core = { kind: 'js' };
  p.step(16);
  assert.equal(p.tricks.runState(), 'running');
  p.runOut(); p.step(16);
  p.page.air = false; p.step(600);
  assert.equal(p.tricks.runState(), 'idle');
  assert.equal(p.page.battCharge, 1, 'refilled, armed on the ground');
  assert.equal(p.page.battV, 4.2);
  assert.equal(p.page.packFlown, false);
  assert.deepEqual(p.placed, [], 'no respawn on the js core');
  p.page.air = true; p.step(16);
  assert.equal(p.tricks.runState(), 'running', 'the next run');
  assert.deepEqual(p.toasts.filter((x) => x === 'DISARM FOR A NEW PACK'), [], 'never held on the js core');
  p = packRun();
  p.page.core = { kind: 'js' };
  p.step(160);
  assert.equal(p.page.packFlown, true);
  p.page.air = false; p.step(600);
  assert.equal(p.page.battCharge, 0.3, 'Angle on the js core: no run, no refill');
});

test('sim.html: a dead slide is no landing (owner, 2026-12-21): its punch-out begins no run and swaps no pack, NO RUN · LAND TO START up throughout, a run ended by the time on the way included; at rest below, 0.5 s on, it has landed', () => {
  for (const how of ['the mode switched', 'its 60 s up mid-slide']) {
    const p = packRun();
    const slide = (on) => { p.page.slide = on; p.page.rest = !on; p.page.cs.velocity = { x: on ? 4 : 0, y: 0, z: 0 }; };
    p.step(160);
    assert.equal(p.tricks.runState(), 'running');
    if (how === 'the mode switched') { p.tricks.voidRun('mode'); p.holdStartFlying(); }
    p.page.air = false; slide(true); p.page.cs.armed = false; p.step(200);
    if (p.tricks.runState() === 'running') { p.runOut(); p.step(16); }
    p.step(1500);
    assert.notEqual(p.tricks.runState(), 'running', how);
    if (how === 'the mode switched') assert.equal(p.noRunWhy(), 'LAND TO START', how + ': dead on the bed');
    p.page.cs.armed = true; p.step(100);
    slide(false); p.page.air = true; p.page.cs.velocity = { x: 4, y: 0, z: 0 }; p.step(1000);
    assert.notEqual(p.tricks.runState(), 'running', how + ': the punch-out begins no run');
    if (how !== 'the mode switched') assert.equal(p.tricks.runState(), 'done', how + ': its result up until it lands');
    assert.deepEqual(p.placed, [], how + ': no pack swapped');
    p.page.air = false; p.page.cs.armed = false; slide(true); p.step(300); slide(false); p.step(400);
    assert.deepEqual(p.placed, [], how + ': at rest under 0.5 s');
    p.step(300);
    assert.equal(p.placed.length, 1, how + ': landed, a fresh pack');
    p.page.cs.armed = true; p.page.air = true; p.step(100);
    assert.equal(p.tricks.runState(), 'running', how + ': the next takeoff');
  }
});

test('sim.html: disarmed a moment before the slide (at its top, or at rest on the deck), then down it dead: that landing is spent, the punch-out begins no run', () => {
  for (const [ms, mode] of [[16, 'at its top'], [450, 'at rest on the deck']]) {
    const p = packRun({ page: { easy: false } });
    p.step(160); p.tricks.voidRun('mode'); p.holdStartFlying();
    p.page.air = false; p.page.rest = false; p.page.cs.armed = false; p.step(ms);
    assert.equal(p.heldStart.on, false, mode + ': down and still, landed');
    p.page.slide = true; p.page.cs.velocity = { x: 3, y: 0, z: 0 }; p.step(800);
    assert.equal(p.noRunWhy(), 'LAND TO START', mode + ': dead on the bed');
    p.page.cs.armed = true; p.step(100); p.page.slide = false; p.page.air = true; p.step(1000);
    assert.notEqual(p.tricks.runState(), 'running', mode);
    assert.equal(p.noRunWhy(), 'LAND TO START', mode + ': after the punch-out');
    p.page.air = false; p.page.cs.velocity = { x: 0, y: 0, z: 0 }; p.step(600); p.page.air = true; p.step(100);
    assert.equal(p.tricks.runState(), 'running', mode + ': landed armed for 0.5 s, the next takeoff');
  }
});

test('sim.html: a run over: R and up again at once starts the next, though the quad is still dropping onto the pad; a ride down a slide armed does not end it', () => {
  let p = packRun();
  p.step(160); p.runOut(); p.step(16);
  assert.equal(p.tricks.runState(), 'done');
  // Placed over the pad on a fresh pack, disarmed, falling; armed before it is down.
  p.page.cs.armed = false; p.page.packFlown = false; p.heldStart.flown = false; p.page.cs.velocity = { x: 0, y: 0, z: -1.5 }; p.step(48);
  assert.equal(p.tricks.runState(), 'idle');
  p.page.cs.armed = true; p.step(100);
  assert.equal(p.tricks.runState(), 'running');
  p = packRun();
  p.step(160); p.runOut(); p.step(16);
  p.page.air = false; p.page.slide = true; p.page.cs.velocity = { x: 4, y: 0, z: 0 }; p.step(1500);
  assert.equal(p.tricks.runState(), 'done', 'on the bed, armed');
  // A respawn takes it off the slide.
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  const place = html.slice(html.indexOf('function placeQuadAt('), html.indexOf('function placeQuadAt(') + 2500);
  assert.match(place, /heldStart\.slid=false;/);
});

test('sim.html: the fresh pack waits 0.5 s at rest after a slide: slow on the bed (isLanded reads it as rest) counts for none of it', () => {
  const p = packRun();
  p.step(160); p.tricks.voidRun('mode'); p.holdStartFlying();
  p.page.air = false; p.page.cs.armed = false; p.page.slide = true; p.page.rest = true; p.page.cs.velocity = { x: 0.2, y: 0, z: 0 };
  p.step(2000);
  assert.deepEqual(p.placed, [], 'two seconds at 0.2 m/s on the bed');
  assert.equal(p.fsRun.restMs, 0, 'nor counts toward the rest');
  p.page.slide = false; p.page.cs.velocity = { x: 0, y: 0, z: 0 }; p.step(400);
  assert.deepEqual(p.placed, [], '0.4 s at rest');
  p.step(200);
  assert.equal(p.placed.length, 1, '0.5 s at rest: a fresh pack');
});

test('sim.html: fsPackTick each step after fsRunTick; no pack hint while a timed run flies; the flag cleared where a pack is made full', () => {
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes('  fsRunTick(simClockMs-simAtMs);\n  fsPackTick(simClockMs-simAtMs);\n'), 'after fsRunTick');
  assert.ok(src.includes('  if(!(opts&&opts.auto))easyArmState={};'), 'the swap keeps Easy\'s throttle-low count');
  assert.ok(src.includes("syncPackHint((CFG.battSimOn||cs.kind==='bf')&&battV<=BATT_WARN&&!replayOn&&!(tricks&&tricks.runState()==='running'));"), 'the hint gated on a running run');
  assert.ok(src.includes('  if(opts&&opts.freshPack)packFlown=false;'), 'any fresh placement');
  assert.ok(src.includes('  if(freestyleOnBf()&&packFlown&&tricks&&tricks.isActive()&&!fsRun.free)placeQuadAt(pad.x,pad.y,pad.z,pad.yaw,AUTO_FRESH);\n  else if(freestyleOnBf())placeQuadAt(pad.x,pad.y,pad.z,pad.yaw);'), 'R on a flown pack in bf free flight: the swap there, one reboot; a pack never flown kept');
  assert.ok(src.includes('  if(world)packFlown=false; // a world sent is a configure: a full pack'), 'a world resend at a respawn');
  assert.ok(src.includes("  packFlown=core.kind==='bf'&&cs.kind==='bf'&&((packFlown&&packCore===core)||(cs.soc!=null&&cs.soc<0.99));\n  packCore=core;"), 'a class core back on a used pack counts as flown; a part changed on the core it was flown on keeps the flag');
  assert.ok(src.includes('  if(cs.armed&&inTheAir()){packFlown=true;packCore=core;fsRun.landed=false;}'), 'flown: on this core');
});
