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
//   - The HUD's line: BRONZE AT 200 before a first run; the clock and the
//     score in a run (the live combo in it); RUN n · LAND TO GO AGAIN after
//     its time; then BEST, the medal and the next one.
//   - setRunKey: an Angle run flown on in Acro keeps its best on the Acro
//     board.
//   - A class switched in a run's close ends it by the time; its counts go
//     under the class and core it flew on (sim.html's own fsRunTick,
//     fsRunResult and countNote, run on the real count pings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCountPings } from '../sim-retention.js';
import * as T from '../sim-tricks.js';
import {
  createTricks, MEDAL_LINES, MEDAL_NAMES, medalLines, medalRank, nextMedal, geoHash, runBoardKey, medalKey, runClock,
  RUN_S, runBest, recordRun, medalFor, recordMedal, emptyStore, mapIsIndoor,
} from '../sim-tricks.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const box = (x0, y0, z0, x1, y1, z1, tag) => {
  const b = { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
  if (tag) b._tag = tag;
  return b;
};

test('medal lines per mode and map: Angle 200 / 500 / 1,300 (House 1,100; the Playground 180 / 450 / 1,100); no lines, no medal', () => {
  assert.deepEqual(MEDAL_NAMES, ['', 'BRONZE', 'SILVER', 'GOLD']);
  for (const map of ['rig', 'depot', 'bando']) assert.deepEqual([...medalLines(map, 'angle')], [200, 500, 1300], map);
  assert.deepEqual([...medalLines('house', 'angle')], [200, 500, 1100]);
  // The Playground's lines are its routes on the outdoor points column.
  assert.deepEqual([...medalLines('playground', 'angle')], [180, 450, 1100]);
  assert.equal(mapIsIndoor('playground'), false, 'the Playground scores outdoors');
  assert.equal(medalLines('city', 'angle'), null);
  assert.equal(medalLines('toString', 'angle'), null, 'no prototype keys');
  for (const mode of Object.keys(MEDAL_LINES)) {
    for (const [map, l] of Object.entries(MEDAL_LINES[mode])) {
      assert.equal(l.length, 3, mode + ' ' + map);
      assert.ok(l[0] > 0 && l[0] < l[1] && l[1] < l[2], mode + ' ' + map + ' rises');
    }
  }
  assert.deepEqual([0, 199, 200, 499, 500, 1299, 1300, 9000].map((s) => medalRank('rig', 'angle', s)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(medalRank('house', 'angle', 1100), 3);
  assert.equal(medalRank('city', 'angle', 9000), 0);
  // Acro has its own lines (600 / 2,000 / 5,000; House 4,000), above
  // Angle's on every map; a map without them has no medal.
  for (const map of ['rig', 'depot', 'bando']) assert.deepEqual([...medalLines(map, 'acro')], [600, 2000, 5000], map);
  assert.deepEqual([...medalLines('house', 'acro')], [600, 2000, 4000]);
  assert.deepEqual([...medalLines('playground', 'acro')], [500, 1700, 4500]);
  for (const map of ['rig', 'house', 'depot', 'bando', 'playground']) {
    const a = medalLines(map, 'angle'), c = medalLines(map, 'acro');
    for (let i = 0; i < 3; i++) assert.ok(c[i] > a[i], map + ' Acro above Angle');
  }
  assert.equal(medalRank('city', 'acro', 9000), 0, 'no lines, no medal');
  assert.deepEqual([179, 180, 449, 450, 1099, 1100].map((v) => medalRank('playground', 'angle', v)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([499, 500, 1699, 1700, 4499, 4500].map((v) => medalRank('playground', 'acro', v)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([599, 600, 1999, 2000, 4999, 5000].map((v) => medalRank('depot', 'acro', v)), [0, 1, 1, 2, 2, 3]);
  assert.equal(medalRank('house', 'acro', 4000), 3);
  assert.deepEqual(nextMedal('bando', 'acro', 700, 1), { rank: 2, at: 2000 });
});

test('the next medal counts from the one held, never below it', () => {
  assert.deepEqual(nextMedal('rig', 'angle', 0, 0), { rank: 1, at: 200 });
  assert.deepEqual(nextMedal('rig', 'angle', 350, 0), { rank: 2, at: 500 });
  assert.deepEqual(nextMedal('rig', 'angle', 120, 2), { rank: 3, at: 1300 }, 'silver held: gold next, whatever this run scored');
  assert.equal(nextMedal('rig', 'angle', 120, 3), null, 'gold held');
  assert.equal(nextMedal('rig', 'angle', 1400, 0), null);
  assert.deepEqual(nextMedal('house', 'angle', 600, 1), { rank: 3, at: 1100 });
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

test('board and medal keys: store keys; the board moves with map, geometry, class, mode and physics, the medal with map and mode', () => {
  const k = runBoardKey('playground', 'deadbeef', 85, 'angle', 8);
  assert.equal(k, 'f.playground.deadbeef.85.angle.p8');
  assert.equal(runBoardKey('rig', '0a0b0c0d', 65, 'horizon', 9), 'f.rig.0a0b0c0d.65.acro.p9', 'anything but Angle is Acro');
  assert.equal(medalKey('depot', 'angle'), 'm.depot.angle');
  assert.equal(medalKey('depot', 'acro'), 'm.depot.acro');
  const s = emptyStore();
  assert.equal(recordRun(s, k, 640), true, 'a store key');
  assert.equal(runBest(s, k), 640);
  assert.equal(recordMedal(s, medalKey('playground', 'angle'), 2), true);
  assert.equal(medalFor(s, 'm.playground.angle'), 2);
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
  assert.equal(tr.runHudLine(), 'BRONZE AT 200');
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
  assert.equal(tr.runHudLine(), 'BEST ' + live.toLocaleString('en-US') + ' · SILVER · GOLD AT 1,300');
  // A map with no lines: the best alone.
  tr.setRunInfo({ key: 'f.city.00000000.65.angle.p8', medal: 'm.city.angle', map: 'city', mode: 'angle' });
  assert.equal(tr.runHudLine(), '');
});

test('setRunKey: an Angle run flown on in Acro keeps its best on the Acro board; only while a run flies', () => {
  const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'rig');
  const angle = runBoardKey('rig', '12345678', 75, 'angle', 8);
  const acro = runBoardKey('rig', '12345678', 75, 'acro', 8);
  assert.equal(tr.setRunKey(acro), false, 'no run');
  tr.beginRun(angle);
  tr._award('yawspin', { dt: 2 });
  assert.equal(tr.setRunKey(acro), true);
  assert.equal(tr.runKey(), acro);
  tr._award('flip', { dt: 1 });
  tr.step(null, RUN_S);
  const r = tr.runResult();
  assert.equal(r.key, acro);
  assert.equal(tr.runBest(acro), r.score);
  assert.equal(tr.runBest(angle), 0, 'nothing on the Angle board');
  assert.equal(tr.setRunKey(angle), false, 'done: the key stays');
});

test('setRunKey past the time (a call waiting): refused, the run ends on the board it flew its 60 s on', () => {
  const tr = createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  tr.setActive(true, 'rig');
  const angle = runBoardKey('rig', '12345678', 75, 'angle', 8);
  const acro = runBoardKey('rig', '12345678', 75, 'acro', 8);
  tr.beginRun(angle);
  tr._award('yawspin', { dt: 50 });
  tr._pend(true);
  tr.step(null, 10);
  assert.equal(tr.runState(), 'running', 'in the close');
  assert.equal(tr.setRunKey(acro), false, 'refused');
  assert.equal(tr.runKey(), angle);
  tr._pend(false);
  tr.step(null, 0.004);
  const r = tr.runResult();
  assert.equal(r.end, 'time');
  assert.equal(r.key, angle);
  assert.equal(tr.runBest(acro), 0, 'nothing on the Acro board');
});

test('sim.html: the Acro board (fsRun.acro, the medal mode) only once setRunKey takes it; a result shown even out of free flight', () => {
  const src = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  const i = src.indexOf('function fsRunTick(ms){');
  assert.ok(i > 0);
  const body = src.slice(i, src.indexOf('function fsRunResult(r){', i));
  assert.ok(body.includes("else if(!fsRun.acro&&fsMode()!=='angle'&&tricks.setRunKey(fsKey('acro')))fsRun.acro=true;"), 'acro only when taken');
  assert.ok(!/fsRun\.acro=true;tricks\.setRunKey/.test(body), 'never set before it is taken');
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
function pageRun() {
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
  const code = [line('const FS_READY_LAND_MS='), line('const fsRun={'),
    ...['fsGeo', 'fsMode', 'fsKey', 'fsRunShow', 'fsRunTick', 'fsRunResult', 'countNote'].map(fn)].join('\n');
  const page = {
    currentBuild: { frameMm: 65 }, core: { kind: 'bf' }, cs: { armed: true }, threeD: false, replayOn: false, builderOn: false,
    currentMap: 'rig', colliders: [box(0, 0, 0, 1, 1, 1)], flightMode: 'angle', coach: null, PHYS_VER: 8,
  };
  const sent = [];
  const countPings = createCountPings({ send: (b) => sent.push(b), off: () => '' });
  const tricks = T.createTricks({ document: null, storage: memStore(), muted: () => true, now: () => 1, runs: true });
  tricks.setActive(true, 'rig');
  const own = {
    tricks, countPings, qp: { flightMode: 'angle' }, inTheAir: () => true, toast: () => {}, bfInputKind: () => 'radio',
    classId: (mm) => (mm === 75 || mm === 85 ? mm : 65),
  };
  const env = new Proxy({}, {
    has: (_, k) => k in page || k in own || k in T,
    get: (_, k) => (k in page ? page[k] : k in own ? own[k] : T[k]),
    set: (_, k, v) => { page[k] = v; return true; },
  });
  const api = new Function('env', 'with (env) { ' + code + '\n return { fsRunTick }; }')(env);
  countPings.note('ready', { class: 65, core: 'bf', input: 'radio' });
  return { page, tricks, sent, fsRunTick: api.fsRunTick };
}

test('a class switched in the close: the run ends by the time on its board; its fsrun and medal counts carry the class and core it flew on', () => {
  for (const how of ['bf 65 to 85 (the js core: a fresh frame)', 'js core 65 to 75 (no respawn: the close ends in the frame)']) {
    const p = pageRun();
    if (how.startsWith('js')) p.page.core = { kind: 'js' };
    const kind = p.page.core.kind;
    p.fsRunTick(16); // takeoff on the 65: a run
    const key = p.tricks.runKey();
    for (const e of ['yawspin', 'flip', 'roll', 'yawspin', 'flip', 'roll']) p.tricks._award(e, { dt: e === 'yawspin' ? 8 : 0.5 });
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
