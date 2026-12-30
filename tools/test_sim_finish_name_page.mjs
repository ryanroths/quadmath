// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// A finish to a name on a board (sim.html maybeSubmitBuiltin, openResultAsk,
// the result card, openNameCard).
//   - In node: the page's built-in race tracks (fetchBuiltinTracks, the rule
//     of builtinBoardTrack) are the Worker's (sim-builtin-boards.js), gate for
//     gate: the same ids and the same hashes, so a run the page sends is on
//     the board it was flown on. The test's own flight of the Rig Loop (a
//     smooth path through the gates and the pipe slit) clears the Rig's boxes
//     and its 15 Hz samples pass the Worker's check. In the source: the result
//     card pauses the sim, Not now holds for the tab session, R in a run keeps
//     it off the boards, a run the board would refuse is not asked about, the
//     note that sent pilots to Tune is gone.
//   - In headless Chrome, desktop (keyboard, 1280x720) and phone (touch,
//     812x375): a fresh visitor flies the Rig Loop to its finish. The result
//     card asks for a name and the sim waits (its clock stands still); the
//     splits keep one line; on the phone the field and buttons are 44 px or
//     more. The name typed and Post (Enter on the desktop, a tap on the
//     phone): the run goes up, the board shows with the pilot's row lit, #1,
//     the Worker has it, and the lap and name pings went out. Fly on: the sim
//     runs again. The same pilot's next finish (their next page load):
//     posted with no card, the lap panel's place. Desktop, another fresh visitor: Not now closes
//     the card, the time kept; the next finish asks nothing.
// The leaderboard Worker is its real handler in this process on an in-memory
// SQLite D1 (tools/d1_sqlite.mjs); every request to it is caught (CDP
// Fetch), and the count pings are recorded. The page is served as
// sim.quadmath.test (the counter is off on a local page). The flight is the
// quad put on its path each frame (the bf core's teleport), as
// tools/test_sim_track_boards.mjs flies, so a slow runner slows it and
// skips nothing.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs); its Chrome parts
// skip under SKIP_CHROME_BOOT=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spawnBrowser } from './browser_guard.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  LEADERBOARD_URL, PHYS_VER, builtinTrackHash, normalizeBuiltinSubmit, lineRunPasses, flightSpikes,
  weeklyTrackFor, utcWeekId, validateSubmittedRun,
} from '../sim-retention.js';
import { fetchBuiltinTracks, PUBLIC_MAPS, encodeShare, trackLink } from '../sim-tracks.js';
import { BUILTIN_BOARD_TRACKS } from '../sim-builtin-boards.js';
import { buildPath } from './coach_rig_autopilot.mjs';
import { SEGMENTS as RIG_DAILY_SEGMENTS, loadLinks as loadRigLinks } from './rig_daily.mjs';
import { mapWorld } from './coach_rig_pilot.mjs';
import { toModule } from '../sim-core-adapter.js';
import { sqliteD1 } from './d1_sqlite.mjs';
import { handleLeaderboard } from '../workers/sim-leaderboard/src/index.js';
import { pilotNameKey } from '../sim-pilot-names.js';
import { TEST_CLOCK } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const HOST = 'sim.quadmath.test';
const WS = 3.5;
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const extract = (name) => {
  const start = html.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, name);
  let i = html.indexOf('{', start), depth = 0;
  for (; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1); }
  throw new Error(name);
};

// The page's built-in tracks, read from tracks/*.json as the page fetches them.
const pageTracks = () => fetchBuiltinTracks(async (file) => {
  const p = join(root, file);
  return { ok: existsSync(p), json: async () => JSON.parse(readFileSync(p, 'utf8')) };
});

// The test's flight of the Rig Loop: waypoints in metres (scene axes), a
// point 0.4 m either side of each gate along the line, and the pipe slit
// between gates 13 and 14 (sim-maps.js RIG_PLAY.gaps.pipes); the autopilot's
// smooth path through them. The same in the page (FLY below).
function rigWaypoints(track) {
  const m = (g) => [g.x / WS, g.y / WS, g.z / WS];
  const wps = [];
  track.gates.forEach((g, i) => {
    const c = m(g);
    if (track.id === 'rig-loop' && i === 14) wps.push([-9.05, 4.875, 0.45], [-9.05, 4.2, -0.2]);
    const n = track.gates[i + 1] ? m(track.gates[i + 1]) : null, p = track.gates[i - 1] ? m(track.gates[i - 1]) : null;
    let nx = Math.sin(g.ry), nz = Math.cos(g.ry);
    const dir = n ? [n[0] - c[0], n[2] - c[2]] : [c[0] - p[0], c[2] - p[2]];
    if (nx * dir[0] + nz * dir[1] < 0) { nx = -nx; nz = -nz; }
    wps.push([c[0] - nx * 0.4, c[1], c[2] - nz * 0.4], c, [c[0] + nx * 0.4, c[1], c[2] + nz * 0.4]);
  });
  return wps;
}
const PATH_PLAN = (wps) => ({ wps: wps.map((p) => ({ p, v: 9 })), yaw0: 0, limits: { lat: 12, acc: 9, dec: 13 }, vEnd: 9 });
// A generated Rig course (the weekly, a daily: t.course, segments joined by
// '>'): the line the Coach autopilot flies it on (tools/rig_daily.mjs), each
// segment's waypoints and the planned link to the next (rig_daily_links.json),
// no link after the last (the course is a line), from 1 m before its first
// waypoint (gate 0) along the segment's way in. rigWaypoints' three points a
// gate, each gate pointed at the next, ran the W49 weekly back through the
// tunnel's side wall at gate 2. Other tracks: rigWaypoints.
let rigLinks = null;
function courseWaypoints(track) {
  const ids = String(track.course || '').split('>');
  if (!track.course || ids.some((id) => !RIG_DAILY_SEGMENTS[id])) return rigWaypoints(track);
  rigLinks = rigLinks || loadRigLinks();
  const out = [];
  ids.forEach((id, k) => {
    const w = RIG_DAILY_SEGMENTS[id].wps;
    if (k === 0) {
      const a = w[0].p, b = w[1].p, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      out.push([a[0] - (b[0] - a[0]) / L, a[1] - (b[1] - a[1]) / L, a[2] - (b[2] - a[2]) / L]);
    }
    out.push(...w.map((q) => [...q.p]));
    if (k + 1 < ids.length) out.push(...rigLinks[id + '>' + ids[k + 1]].wps.map((q) => [...q.p]));
  });
  return out;
}
// The teleport flight's pace (FLY in the page; the model in the Rig Loop
// test below): the speed, m/s, for the frame about to step, from the quad's
// path distance d (m) at its start. marks: the path distances of the gates'
// centres, ascending. dtMs: the most sim time the frame can step (its
// timestamp less that of the last frame that stepped the sim; the core runs
// at most 250 ms of a frame, vendor/sim-core/sim-core.js
// MAX_TICKS_PER_ADVANCE). The page checks the gates once a frame, against
// spheres as small as 0.48 m across (the Rig Loop's gates 8 and 9: size
// 1.05 u, r = 0.84 u = 0.24 m), and 2 m/s steps up to 0.5 m a frame. So a
// frame whose step at v would pass the next gate's centre ends on that
// centre instead: every gate gets a frame end at its middle, whatever the
// frames, at most one short frame a gate.
function paceSpeed(d, marks, dtMs, v) {
  const t = (dtMs > 0 ? Math.min(dtMs, 250) : 250) / 1000;
  const c = marks.find((m) => m > d + 0.02);
  return c == null ? v : Math.min(v, (c - d) / t);
}
const pathLengths = (path) => {
  const S = [0];
  for (let i = 1; i < path.length; i++) S.push(S[i - 1] + Math.hypot(path[i].p.x - path[i - 1].p.x, path[i].p.y - path[i - 1].p.y, path[i].p.z - path[i - 1].p.z));
  return S;
};
// A bumpy Rig Loop (the page flight's o.kicks): n path distances, each midway
// between two gates, where the quad put 0.5 m up for 0.3 m either side stays
// 10 cm clear of the Rig's boxes (the Crates' slits sit midway from g4 to g5).
async function rigKicks(t, n) {
  const path = buildPath(PATH_PLAN(rigWaypoints(t)));
  const S = pathLengths(path);
  const world = await mapWorld('rig');
  const R = 0.1;
  const clear = (p) => {
    const m = toModule({ x: p.x * WS, y: (p.y + 0.5) * WS, z: p.z * WS }, {});
    return !world.boxes.some((b) => m.x > b.min[0] - R && m.x < b.max[0] + R && m.y > b.min[1] - R && m.y < b.max[1] + R && m.z > b.min[2] - R && m.z < b.max[2] + R);
  };
  const out = [];
  for (let i = 0; i + 1 < t.gates.length && out.length < n; i++) {
    const a = t.gates[i], b = t.gates[i + 1];
    const mx = (a.x + b.x) / 2 / WS, my = (a.y + b.y) / 2 / WS, mz = (a.z + b.z) / 2 / WS;
    let k = 0, be = Infinity;
    path.forEach((q, j) => { const e = Math.hypot(q.p.x - mx, q.p.y - my, q.p.z - mz); if (e < be) { be = e; k = j; } });
    if (path.every((q, j) => Math.abs(S[j] - S[k]) > 0.35 || clear(q.p))) out.push(+S[k].toFixed(3));
  }
  assert.equal(out.length, n, 'enough clear places for the bumps');
  return out;
}

test('the page\'s built-in race tracks are the Worker\'s, gate for gate: the same ids, the same hashes', async () => {
  const tracks = await pageTracks();
  // sim.html builtinBoardTrack: not a city loop, not free flight, a public map, gates.
  assert.match(extract('builtinBoardTrack'), /t&&t\.legacyId==null&&!t\.freestyle&&mapOpen\(t\.map,false\)&&Array\.isArray\(t\.gates\)&&t\.gates\.length>1\?t:null/);
  const boards = tracks.filter((t) => t.legacyId == null && !t.freestyle && PUBLIC_MAPS.includes(t.map) && Array.isArray(t.gates) && t.gates.length > 1);
  assert.deepEqual(boards.map((t) => t.id), BUILTIN_BOARD_TRACKS.map((t) => t.id));
  for (const t of boards) {
    const w = BUILTIN_BOARD_TRACKS.find((b) => b.id === t.id);
    assert.equal(await builtinTrackHash(t), await builtinTrackHash(w), t.id);
  }
});

test('the test\'s flight of the Rig Loop: clear of the Rig\'s boxes, and its samples pass the Worker\'s check', async () => {
  const t = BUILTIN_BOARD_TRACKS.find((b) => b.id === 'rig-loop');
  const path = buildPath(PATH_PLAN(rigWaypoints(t)));
  const world = await mapWorld('rig');
  const R = 0.05;
  const hits = path.filter((q, i) => i % 5 === 0).filter((q) => {
    const m = toModule({ x: q.p.x * WS, y: q.p.y * WS, z: q.p.z * WS }, {});
    return world.boxes.some((b) => m.x > b.min[0] - R && m.x < b.max[0] + R && m.y > b.min[1] - R && m.y < b.max[1] + R && m.z > b.min[2] - R && m.z < b.max[2] + R);
  });
  assert.equal(hits.length, 0, 'within 5 cm of a box: ' + JSON.stringify(hits.slice(0, 3).map((q) => q.p)));
  // 15 Hz samples along it at the test's speeds, from gate 0 to the finish.
  const S = [0];
  for (let i = 1; i < path.length; i++) S.push(S[i - 1] + Math.hypot(path[i].p.x - path[i - 1].p.x, path[i].p.y - path[i - 1].p.y, path[i].p.z - path[i - 1].p.z));
  const at = (d) => { let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= d) lo = mid; else hi = mid; } return path[lo].p; };
  const near = (g) => { let b = 0, bd = Infinity; path.forEach((q, i) => { const d = Math.hypot(q.p.x - g.x / WS, q.p.y - g.y / WS, q.p.z - g.z / WS); if (d < bd) { bd = d; b = i; } }); return S[b]; };
  const d0 = near(t.gates[0]), d1 = near(t.gates[t.gates.length - 1]);
  for (const speed of [2, 4]) {
    const samples = [];
    for (let ms = 0; ; ms += 67) {
      const d = Math.min(d1, d0 + speed * ms / 1000), q = at(d);
      samples.push([d === d1 ? Math.round((d1 - d0) / speed * 1000) : ms, +(q.x * WS).toFixed(2), +(q.y * WS).toFixed(2), +(q.z * WS).toFixed(2), 0, 0, 0, 1]);
      if (d === d1) break;
    }
    const pass = lineRunPasses(samples, t);
    assert.ok(pass.start >= 0 && pass.finish >= 0, speed + ' m/s: every gate in order');
    const timeMs = samples[pass.finish][0] - samples[pass.start][0];
    const ghost = { v: 1, phys: PHYS_VER, track: t.id, name: 'Tester', lapTime: timeMs, samples };
    const r = await normalizeBuiltinSubmit({ track: t.id, trackHash: await builtinTrackHash(t), frameMm: 65, name: 'Tester', timeMs, ghost, token: 'x' }, BUILTIN_BOARD_TRACKS);
    assert.equal(r.ok, true, speed + ' m/s: ' + r.reason);
    assert.equal(r.held, false, 'over the floor');
    assert.ok(flightSpikes(samples, 65) <= 1, 'no force spikes');
  }
  // FLY's pace (paceSpeed) at 2 m/s, from 0.6 m before gate 0 as the page
  // starts, its frames of a given length or a CI-like mix (a frame over 250
  // ms runs as 250), the first of any length: a frame end inside every
  // gate's sphere, where the page checks the gates. (At a flat 2 m/s, 250 ms
  // frames whose phase puts them 0.5 m apart over gate 8 or 9 leave it out.)
  // And its samples, 15 Hz of sim time from gate 0, pass the Worker's check:
  // the short frame at each gate is no force spike.
  const marks = t.gates.map(near).sort((a, b) => a - b);
  const fly = (frames, first) => {
    const steps = [];
    let d = Math.max(0, d0 - 0.6);
    // To the last gate's centre, where the page's finish is.
    while (d < d1 - 0.02) {
      const ms = steps.length ? frames[(steps.length - 1) % frames.length] : first;
      const v = paceSpeed(d, marks, ms, 2), run = Math.min(ms, 250);
      steps.push({ d, v, run, end: d + v * run / 1000 });
      d = steps[steps.length - 1].end;
    }
    return steps;
  };
  const inside = (e, g) => { const q = at(Math.min(e, d1)); return Math.hypot(q.x - g.x / WS, q.y - g.y / WS, q.z - g.z / WS) < (g.size || 7) * 0.8 / WS; };
  const mixes = [[1000 / 60], [184], [250], [778], [184, 250, 120, 778, 300, 160, 465, 558]];
  for (const frames of mixes) {
    const what = frames.map(Math.round).join('/') + ' ms frames';
    for (let first = 1; first <= 250; first += 3) {
      const steps = fly(frames, first);
      const missed = t.gates.map((g, i) => (steps.some((st) => inside(st.end, g)) ? -1 : i)).filter((i) => i >= 0);
      assert.deepEqual(missed, [], what + ', the first ' + first + ' ms: a frame end in every gate');
    }
    const steps = fly(frames, frames[0]), samples = [];
    let simMs = 0, nextMs = 0, from = null;
    for (const st of steps) {
      for (; nextMs < simMs + st.run; nextMs += 67) {
        const x = st.d + st.v * (nextMs - simMs) / 1000;
        if (x < d0 || x > d1) continue;
        if (from == null) from = nextMs;
        const q = at(x);
        samples.push([nextMs - from, +(q.x * WS).toFixed(2), +(q.y * WS).toFixed(2), +(q.z * WS).toFixed(2), 0, 0, 0, 1]);
      }
      simMs += st.run;
    }
    const last = steps[steps.length - 1], q = at(d1);
    samples.push([Math.round(simMs - (last.end - d1) / last.v * 1000) - from, +(q.x * WS).toFixed(2), +(q.y * WS).toFixed(2), +(q.z * WS).toFixed(2), 0, 0, 0, 1]);
    const pass = lineRunPasses(samples, t);
    assert.ok(pass.start >= 0 && pass.finish >= 0, what + ': every gate in order');
    const timeMs = samples[pass.finish][0] - samples[pass.start][0];
    const ghost = { v: 1, phys: PHYS_VER, track: t.id, name: 'Tester', lapTime: timeMs, samples };
    const r = await normalizeBuiltinSubmit({ track: t.id, trackHash: await builtinTrackHash(t), frameMm: 65, name: 'Tester', timeMs, ghost, token: 'x' }, BUILTIN_BOARD_TRACKS);
    assert.equal(r.ok, true, what + ': ' + r.reason);
    assert.ok(flightSpikes(samples, 65) <= 1, what + ': no force spikes (' + flightSpikes(samples, 65) + ')');
  }
  // With the page test's eight bumps (its refused run), at 2 m/s (FLY's most): refused
  // for them, every gate still flown.
  const kicks = await rigKicks(t, 8);
  const samples = [];
  for (let ms = 0; ; ms += 67) {
    const d = Math.min(d1, d0 + 2 * ms / 1000), q = at(d), up = kicks.some((k) => Math.abs(d - k) < 0.3) ? 0.5 : 0;
    samples.push([d === d1 ? Math.round((d1 - d0) / 2 * 1000) : ms, +(q.x * WS).toFixed(2), +((q.y + up) * WS).toFixed(2), +(q.z * WS).toFixed(2), 0, 0, 0, 1]);
    if (d === d1) break;
  }
  const pass = lineRunPasses(samples, t);
  assert.ok(pass.start >= 0 && pass.finish >= 0, 'bumped: every gate in order');
  const timeMs = samples[pass.finish][0] - samples[pass.start][0];
  const ghost = { v: 1, phys: PHYS_VER, track: t.id, name: 'Tester', lapTime: timeMs, samples };
  const r = await normalizeBuiltinSubmit({ track: t.id, trackHash: await builtinTrackHash(t), frameMm: 65, name: 'Tester', timeMs, ghost, token: 'x' }, BUILTIN_BOARD_TRACKS);
  assert.equal(r.reason, 'IMPLAUSIBLE FLIGHT', 'the bumps refused: ' + flightSpikes(samples, 65) + ' spikes');
});

// The weekly the Chrome test flies is the week's (weeklyTrackFor, a generated
// Rig course), so the flight must hold for any week CI runs in: the same
// path (courseWaypoints), 5 cm clear of the Rig's boxes, each gate's centre
// within half its sphere of the path (the page's flight ends a frame at the
// path's nearest point to it), every gate in order, and the weekly's own
// check passes it.
test('the test\'s flight of the weekly: this week and the next 13, clear of the boxes, every gate in order, the weekly check passes', async () => {
  const now = Date.now();
  const world = await mapWorld('rig');
  for (let k = 0; k < 14; k++) {
    const week = utcWeekId(now + k * 7 * 864e5);
    const t = weeklyTrackFor(week);
    assert.equal(t.map, 'rig', week + ' on the Rig');
    const path = buildPath(PATH_PLAN(courseWaypoints(t)));
    const R = 0.05;
    const hits = path.filter((q, i) => i % 5 === 0).filter((q) => {
      const m = toModule({ x: q.p.x * WS, y: q.p.y * WS, z: q.p.z * WS }, {});
      return world.boxes.some((b) => m.x > b.min[0] - R && m.x < b.max[0] + R && m.y > b.min[1] - R && m.y < b.max[1] + R && m.z > b.min[2] - R && m.z < b.max[2] + R);
    });
    assert.equal(hits.length, 0, week + ' (' + t.course + '): within 5 cm of a box: ' + JSON.stringify(hits.slice(0, 3).map((q) => q.p)));
    for (const [i, g] of t.gates.entries()) {
      const off = Math.min(...path.map((q) => Math.hypot(q.p.x - g.x / WS, q.p.y - g.y / WS, q.p.z - g.z / WS)));
      assert.ok(off < 0.5 * g.size * 0.8 / WS, week + ' gate ' + i + ': ' + off.toFixed(3) + ' m off the path, sphere ' + (g.size * 0.8 / WS).toFixed(3) + ' m');
    }
    const S = pathLengths(path);
    const at = (d) => { let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= d) lo = mid; else hi = mid; } return path[lo].p; };
    const near = (g) => { let b = 0, bd = Infinity; path.forEach((q, i) => { const d = Math.hypot(q.p.x - g.x / WS, q.p.y - g.y / WS, q.p.z - g.z / WS); if (d < bd) { bd = d; b = i; } }); return S[b]; };
    const d0 = near(t.gates[0]), d1 = near(t.gates[t.gates.length - 1]);
    const samples = [];
    for (let ms = 0; ; ms += 67) {
      const d = Math.min(d1, d0 + 4 * ms / 1000), q = at(d);
      samples.push([d === d1 ? Math.round((d1 - d0) / 4 * 1000) : ms, +(q.x * WS).toFixed(2), +(q.y * WS).toFixed(2), +(q.z * WS).toFixed(2), 0, 0, 0, 1]);
      if (d === d1) break;
    }
    const pass = lineRunPasses(samples, t);
    assert.ok(pass.start >= 0 && pass.finish >= 0, week + ': every gate in order (' + pass.passed + ' of ' + t.gates.length + ')');
    const timeMs = samples[pass.finish][0] - samples[pass.start][0];
    const ghost = { v: 1, phys: PHYS_VER, track: t.id, name: 'Tester', lapTime: timeMs, samples };
    const v = validateSubmittedRun({ ghost, track: t, frameMm: 65, timeMs });
    assert.equal(v.ok, true, week + ': ' + v.reason);
  }
});

// The named pilot's strip (namedStripHtml), run in node on the page's own
// functions: which rows, in what order, what fitNamedStrip may hide, and
// when there is none.
test('a named pilot\'s strip under ONLINE #k OF N: top 3, ··· only where ranks are skipped, the rows beside theirs, targets on a thin board, the loop\'s gap, short floored times; none for another run, a physics change, under the finish toast, on a phone on its side', async () => {
  const R = await import('../sim-retention.js');
  const M = await import('../sim-sprint-medals.js');
  const T = await import('../sim-tracks.js');
  const fns = (o) => {
    const env = {
      builtinBoardTrack: (id) => ({ id }), onlineNameOk: () => o.named !== false, runPhysText: () => o.phys || '',
      document: { body: { classList: { contains: (c) => c === 'touch-on' && !!o.touch } }, getElementById: () => ({ classList: { contains: (c) => c === 'has-action' && !!o.toast }, style: { opacity: o.toast || o.plainToast ? '1' : '0' } }) },
      NB_LAND_MQ: { matches: !!o.land }, classId: R.classId, currentBuild: { frameMm: 65 }, finishSeq: 7,
      namedBoards: new Map([[o.id + '|65', { seq: o.seq ?? 7, rank: o.rank, count: o.count, entries: o.entries, timeMs: o.timeMs || 0 }]]),
      sanitizePilotName: R.sanitizePilotName, escapeHtml: R.escapeHtml, defaultRivals: o.bot ? { [o.id]: { name: 'PACE BOT', lapTime: o.bot } } : {}, trackStatId: (id) => id,
      sprintMedalLines: M.sprintMedalLines, SPRINT_MEDAL_NAMES: M.SPRINT_MEDAL_NAMES, isSprintTrackId: T.isSprintTrackId,
    };
    return new Function(...Object.keys(env), ['nbTime', 'nbLand', 'namedBoardKept', 'namedStripHtml', 'namedLineHtml'].map(extract).join('\n') +
      '\nreturn { namedStripHtml, namedLineHtml };')(...Object.values(env));
  };
  const strip = (o) => {
    const h = fns(o).namedStripHtml(o.id);
    if (!h) return null;
    const rows = [...h.matchAll(/<span class="nb-row(?: ([^"]*))?"(?: data-nb="(\w+)")?>(.*?)<\/span><\/span>/g)].map((m) => ({
      text: m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), cls: m[1] || '', nb: m[2] || '' }));
    const gap = (h.match(/<span class="nb-gap-to">([^<]*)<\/span>/) || [])[1] || '';
    return { rows, gap, board: h.includes('<button type="button" id="lapNamedBoard">Board</button>'), h };
  };
  const board = (n, t0 = 8000, step = 110) => Array.from({ length: n }, (_, i) => ({ name: 'P' + (i + 1), timeMs: t0 + i * step }));
  // 6th of 9 on a sprint: 1-3, ···, 5, YOU, 7; no gap line (the medal line has it).
  let s = strip({ id: 'rig-sprint', rank: 6, count: 9, entries: board(9).map((r, i) => (i === 5 ? { ...r, name: 'Me' } : r)) });
  assert.deepEqual(s.rows.map((r) => r.text), ['1 P1 8.00', '2 P2 8.11', '3 P3 8.22', '···', '5 P5 8.44', '6 YOU 8.55', '7 P7 8.66']);
  assert.deepEqual(s.rows.map((r) => r.nb), ['top', 'top', 'top', 'gap', 'above', '', 'below']);
  assert.equal(s.rows[5].cls, 'nb-me');
  assert.equal(s.gap, '');
  assert.ok(s.board, 'Board');
  // 4th: no rank skipped, no ···; the 3rd is the row above, not a top row.
  s = strip({ id: 'rig-sprint', rank: 4, count: 9, entries: board(9) });
  assert.deepEqual(s.rows.map((r) => r.text.split(' ')[0] + ':' + r.nb), ['1:top', '2:top', '3:above', '4:', '5:below']);
  // 21st of 30 (the reply's top 20): the 20th above, no row below.
  s = strip({ id: 'rig-sprint', rank: 21, count: 30, entries: board(20), timeMs: 10501 });
  assert.deepEqual(s.rows.map((r) => r.text), ['1 P1 8.00', '2 P2 8.11', '3 P3 8.22', '···', '20 P20 10.09', '21 YOU 10.50']);
  // 30th: the top 3, ···, YOU.
  s = strip({ id: 'rig-sprint', rank: 30, count: 40, entries: board(20), timeMs: 61237 });
  assert.deepEqual(s.rows.map((r) => r.text), ['1 P1 8.00', '2 P2 8.11', '3 P3 8.22', '···', '30 YOU 1:01.23']);
  // A loop: the gap to the row above, floored as the board reads both times.
  s = strip({ id: 'rig-loop', rank: 3, count: 5, entries: [{ name: 'A', timeMs: 35000 }, { name: 'B', timeMs: 36229.6 }, { name: 'Me', timeMs: 36340 }, { name: 'C', timeMs: 40000 }, { name: 'D', timeMs: 41000 }] });
  assert.equal(s.gap, '0.11 TO #2');
  assert.deepEqual(s.rows.map((r) => r.text), ['1 A 35.00', '2 B 36.23', '3 YOU 36.34', '4 C 40.00']);
  // First on a loop's board: the gap to the pace bot, and the bot as a target row.
  s = strip({ id: 'rig-loop', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 36340 }], bot: 31407 });
  assert.equal(s.gap, '4.94 TO PACE BOT');
  assert.deepEqual(s.rows.map((r) => r.text + '|' + r.cls), ['— PACE BOT 31.40|nb-tgt', '1 YOU 36.34|nb-me']);
  // A thin sprint board: the next medal line and the pace bot, dim, no rank, in time order.
  s = strip({ id: 'rig-sprint', rank: 2, count: 2, entries: [{ name: 'Fast', timeMs: 9000 }, { name: 'Me', timeMs: 27310 }], bot: 10547 });
  assert.deepEqual(s.rows.map((r) => r.text), ['1 Fast 9.00', '— PACE BOT 10.54', '— BRONZE LINE 20.00', '2 YOU 27.31']);
  assert.equal(s.gap, '', 'a sprint: the medal line says it');
  // Slower targets are not shown; a full board shows none.
  s = strip({ id: 'rig-sprint', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 4000 }], bot: 10547 });
  assert.deepEqual(s.rows.map((r) => r.text), ['1 YOU 4.00']);
  assert.ok(!strip({ id: 'rig-sprint', rank: 6, count: 9, entries: board(9), bot: 1000 }).h.includes('PACE BOT'));
  // A name is the board's, sanitized and escaped.
  s = strip({ id: 'rig-sprint', rank: 2, count: 4, entries: [{ name: '<i>x</i>', timeMs: 8000 }, { name: 'Me', timeMs: 9000 }, { name: 'Z', timeMs: 9100 }, { name: 'Y', timeMs: 9200 }] });
  assert.ok(!s.h.includes('<i>'), s.h);
  // None: another run's reply, a physics change, the finish toast up, a phone on its side, no name.
  const nine = { id: 'rig-sprint', rank: 6, count: 9, entries: board(9) };
  assert.equal(strip({ ...nine, seq: 6 }), null, 'an earlier run\'s rows');
  assert.equal(strip({ ...nine, phys: 'PHYSICS CHANGED: MOTORS' }), null, 'a physics change');
  assert.equal(strip({ ...nine, toast: true }), null, 'under the finish toast');
  assert.equal(strip({ ...nine, touch: true, land: true }), null, 'a phone on its side (its one line)');
  assert.ok(strip({ ...nine, touch: true, land: false }), 'a phone upright');
  assert.ok(strip({ ...nine, touch: false, land: true }), 'a desktop window that is short');
  assert.equal(strip({ ...nine, named: false }), null, 'no name: the card');
  // The short-landscape HUD's one line, Board: a sprint only, on a phone on its side.
  const line = (o) => {
    const h = fns({ touch: true, land: true, ...o }).namedLineHtml(o.id);
    return h ? { text: h.replace(/<[^>]+>/g, ''), h } : null;
  };
  s = line(nine);
  assert.equal(s.text, '#6 OF 9 · NEXT P5 +0.11');
  assert.match(s.h, /^<button type="button" id="lapNamedBoard" class="nb-line">/);
  assert.match(s.h, /<span class="nb-ln">P5<\/span>/, 'the name the part that gives way');
  assert.equal(line({ id: 'rig-sprint', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 9000 }] }).text, '#1 OF 1 · FIRST ON THE BOARD');
  assert.equal(line({ id: 'rig-sprint', rank: 1, count: 3, entries: [{ name: 'Me', timeMs: 9000 }, { name: 'B', timeMs: 9213.4 }, { name: 'C', timeMs: 9900 }] }).text, '#1 OF 3 · LEAD 0.21');
  assert.equal(line({ id: 'rig-sprint', rank: 21, count: 30, entries: board(20), timeMs: 10501 }).text, '#21 OF 30 · NEXT P20 +0.41', 'the 20th the row above');
  assert.equal(line({ id: 'rig-sprint', rank: 30, count: 40, entries: board(20), timeMs: 61237 }).text, '#30 OF 40', 'past the top 20: the place alone');
  assert.ok(!line({ ...nine, entries: board(9).map((r, i) => (i === 4 ? { ...r, name: '<b>x</b>' } : r)) }).h.includes('<b>'), 'escaped');
  // A loop: the same line; at #1 the pace bot when faster (the strip's gap), else LEAD / FIRST.
  assert.equal(line({ id: 'rig-loop', rank: 3, count: 5, entries: board(5) }).text, '#3 OF 5 · NEXT P2 +0.11');
  s = line({ id: 'rig-loop', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 36340 }], bot: 31407 });
  assert.equal(s.text, '#1 OF 1 · PACE BOT +4.94');
  assert.match(s.h, /<span class="nb-ln">PACE BOT<\/span>/);
  assert.equal(line({ id: 'rig-loop', rank: 1, count: 3, entries: [{ name: 'Me', timeMs: 30000 }, { name: 'B', timeMs: 30500 }, { name: 'C', timeMs: 31000 }], bot: 31407 }).text, '#1 OF 3 · LEAD 0.50', 'the bot slower: LEAD');
  assert.equal(line({ id: 'rig-loop', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 30000 }] }).text, '#1 OF 1 · FIRST ON THE BOARD');
  assert.equal(line({ id: 'rig-sprint', rank: 1, count: 1, entries: [{ name: 'Me', timeMs: 27310 }], bot: 10547 }).text, '#1 OF 1 · FIRST ON THE BOARD', 'a sprint: the medal line has the bot');
  assert.equal(line({ ...nine, land: false }), null, 'upright: the strip');
  assert.equal(line({ ...nine, touch: false }), null, 'a short desktop window: the strip');
  assert.equal(line({ ...nine, seq: 6 }), null);
  assert.equal(line({ ...nine, phys: 'PHYSICS CHANGED: MOTORS' }), null);
  assert.equal(line({ ...nine, toast: true }), null);
  assert.equal(line({ ...nine, plainToast: true }), null, 'on its side the finish toast is plain text: it holds the line too');
  assert.ok(strip({ ...nine, plainToast: true }), 'upright, a plain toast does not hold the strip');
  assert.equal(line({ ...nine, named: false }), null);
});

test('the named pilot\'s strip and Board in the source: kept with its run, drawn under the place, Board at will a held clock, the card\'s … only where ranks are skipped', () => {
  assert.match(extract('finishRun'), /^function finishRun\(\)\{\s*runActive=false;\s*finishSeq\+\+;/, 'counted at the finish');
  assert.doesNotMatch(extract('startRun'), /finishSeq/, 'a run started and left keeps the result rows');
  const submit = extract('maybeSubmitBuiltin');
  assert.ok(submit.indexOf('const seq=finishSeq;') < submit.indexOf('await'), 'the run it was sent for, before any wait');
  assert.match(submit, /if\(j&&j\.ok\)noteBuiltinPlace\(t,body\.frameMm,j,seq\);/);
  assert.match(extract('noteBuiltinPlace'), /namedBoards\.set\(t\.id\+'\|'\+cls,\{seq,rank,/);
  assert.match(extract('lineHudHtml'), /html\+=builtinPlaceHtml\(activeTrackId\);[\s\S]*html\+=namedStripHtml\(activeTrackId\);/);
  const lap = extract('writeLapOSD'); // the full panel and the short-landscape lines both draw through it
  assert.match(lap, /getElementById\('lapNamedBoard'\);\s*if\(nbBtn\)nbBtn\.onclick=function\(e\)\{e\.preventDefault\(\);nbBtn\.blur\(\);openNamedBoard\(\);\};\s*fitNamedStrip\(\);/);
  assert.ok(lap.indexOf('fitNamedStrip()') > lap.indexOf('osdLap.innerHTML=html'), 'fitted after the panel is drawn, outside its cached html');
  assert.match(extract('landLapHtml'), /else if\(namedLineHtml\(activeTrackId\)\)board=namedLineHtml\(activeTrackId\);\s*else if\(builtinPlaceHtml\(activeTrackId\)\)/, 'the one line in place of ONLINE');
  assert.match(extract('fitNamedStrip'), /const order=\[top,\.\.\.\['tgt','gap','below','above'\]/, 'the top 3 go first, together');
  assert.match(extract('fitNamedStrip'), /if\(el\.id==='legend'&&document\.body\.classList\.contains\('touch-on'\)\)continue;/, 'no faded legend on touch');
  assert.match(html, /addEventListener\('resize',\(\)=>requestAnimationFrame\(fitNamedStrip\)\);/, 'after the footer and sticks move');
  assert.match(extract('applyTouchFromUI'), /fitNamedStrip\(\);/);
  const open = extract('openNamedBoard');
  assert.match(open, /resultAsk=\{run:\{kind:'builtin',id,cls\},posting:false,atWill:true\};/);
  assert.match(open, /holdStartFlying\(\);/, 'opened at will: the land-to-start latch');
  assert.match(open, /if\(runActive\|\|resultAsk\|\|!resultCardEl\|\|!b\|\|b\.seq!==finishSeq\)return false;/);
  assert.doesNotMatch(extract('openResultAsk'), /atWill|holdStartFlying/, 'the card a finish raises is exempt');
  const card = extract('showResultBoard');
  assert.match(card, /let rank=j\.rank\|\|\(j\.you&&j\.you\.rank\)\|\|null;/);
  assert.match(card, /list\.forEach\(\(r,i\)=>wrap\.appendChild\(row\(r,i\)\)\);\s*if\(rank&&rank>list\.length\)\{\s*if\(rank>list\.length\+1\)\{/, '… only where a rank is skipped');
  assert.match(html, /#rcBoard \.board-list\{[^}]*overflow-y:auto/, 'the rows scroll');
});

test('a board race that does not go up says why on the lap panel: every case, a late answer never on a later run, a place only for its own finish', () => {
  // The panel's note, afterAutoPost and the place line, run on their own.
  const mk = (o = {}) => {
    const env = {
      finishSeq: 5, boardNote: null, runActive: false, coreMismatch: false, lastFinishView: null,
      BOARD_REASON_WORDS: { 'IMPLAUSIBLE FLIGHT': 'TOO MANY HARD HITS' },
      NAME_REFUSALS: new Set(['NAME TAKEN']), builtinPlaces: new Map(), currentBuild: { frameMm: 65 },
      coreLocalBuild: () => !!o.local, onlineBoardsEnabled: (u) => /^https:/.test(u || ''),
      leaderboardUrl: () => (o.url === undefined ? 'https://w.test' : o.url), onlineNameOk: () => o.named !== false,
      nameLater: () => !!o.later, openResultAsk: () => { env.asked = (env.asked || 0) + 1; },
      builtinBoardTrack: (id) => (String(id).startsWith('rig') ? { id: String(id) } : null), classId: (mm) => mm,
      escapeHtml: (s) => s,
      ...o.env,
    };
    const names = Object.keys(env).filter((k) => k !== 'asked');
    const f = new Function(...names, ['noteBoardRefusal', 'builtinMissWhy', 'afterAutoPost', 'builtinPlaceHtml'].map(extract).join('\n') +
      '\nreturn {noteBoardRefusal, afterAutoPost, builtinPlaceHtml, get note(){return boardNote&&boardNote.text;}, set seq(v){finishSeq=v;}, places: builtinPlaces};');
    const api = f(...names.map((k) => env[k]));
    api.env = env;
    return api;
  };
  const run = (seq = 5) => ({ kind: 'builtin', id: 'rig-sprint', total: 115760, rec: [], cls: 65, seq });
  // No answer (Ryan's phone: an http board the page will not send to).
  let p = mk({ url: 'http://gamingcpu.test' });
  p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · BOARD OFFLINE');
  p = mk(); p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · BOARD OFFLINE', 'a timeout or a network error');
  p = mk({ local: true }); p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · DEV CORE');
  p = mk({ env: { coreMismatch: true } }); p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · OLD CORE, RELOAD');
  // No name: the card asks, so no note; after Not now, the note.
  p = mk({ named: false }); p.afterAutoPost(run(), null);
  assert.equal(p.note, null, 'the card asks instead');
  p = mk({ named: false, later: true }); p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · NO PILOT NAME');
  // The local check's reason stays (it was said first).
  p = mk(); p.noteBoardRefusal('rig-sprint', 'IMPLAUSIBLE FLIGHT'); p.afterAutoPost(run(), null);
  assert.equal(p.note, 'NOT ON THE BOARD · TOO MANY HARD HITS');
  // A refusal from the board: its reason; a name refusal asks again too.
  p = mk(); p.afterAutoPost(run(), { refused: 'NAME TAKEN', status: 403 });
  assert.equal(p.note, 'NOT ON THE BOARD · NAME TAKEN'); assert.equal(p.env.asked, 1);
  // A late answer for an earlier finish: nothing, not even the card.
  p = mk(); p.afterAutoPost(run(4), null); p.afterAutoPost(run(4), { refused: 'NAME TAKEN', status: 403 });
  assert.equal(p.note, null); assert.equal(p.env.asked, undefined);
  // In the air again: no note (noteBoardRefusal's runActive).
  p = mk({ env: { runActive: true } }); p.afterAutoPost(run(), null);
  assert.equal(p.note, null);
  // A weekly or builder post with no answer is left as it was.
  p = mk(); p.afterAutoPost({ kind: 'custom', id: 'b1', total: 1 }, null);
  assert.equal(p.note, null);
  // The place: this finish's only; a post taken with no place still says so.
  p = mk();
  p.places.set('rig-sprint|65', { seq: 5, rank: 3, count: 9 });
  assert.equal(p.builtinPlaceHtml('rig-sprint'), '<br>ONLINE #3 OF 9');
  p.seq = 6;
  assert.equal(p.builtinPlaceHtml('rig-sprint'), '', 'an earlier run\'s place is not this one\'s');
  p.places.set('rig-sprint|65', { seq: 6, rank: null, count: 0 });
  assert.equal(p.builtinPlaceHtml('rig-sprint'), '<br>ONLINE · SENT');

  // The finish's own cases, in the source: respawn (said when pressed too),
  // test pilot, 3D, classic physics on a bf class, an old core.
  const finish = extract('noteRetentionFinish');
  assert.match(finish, /if\(panelRace&&!physWhy&&offBoards\)noteBoardRefusal\(id,coreMismatch\?'OLD CORE, RELOAD':'CLASSIC PHYSICS'\);/);
  assert.match(finish, /else if\(panelRace&&held\)noteBoardRefusal\(id,'TEST PILOT'\);/);
  assert.match(finish, /else if\(panelRace&&boardRace&&runRespawned\)noteBoardRefusal\(id,'RESPAWN USED'\);/);
  assert.match(extract('finishRun'), /if\(!counted&&\(builtinBoardTrack\(id\)\|\|customBoardTrack\(id\)\)\)noteBoardRefusal\(id,testPilotUsed\?'TEST PILOT':'3D'\);/);
  assert.match(extract('resetQuad'), /toast\(offBoard\?'RESPAWN — LAST GATE · NOT ON THE BOARD':'RESPAWN — LAST GATE'\);/);
  assert.match(extract('noteBuiltinPlace'), /builtinPlaces\.set\(t\.id\+'\|'\+cls,\{seq,rank,/);
});

test('the result card in the source: a pause only while it asks, Not now for the tab session, R keeps a run off, a refused run not asked about, no note sending pilots to Tune', () => {
  assert.match(html, /function simPaused\(\)\{return [^}]*\|\|!!resultAsk;\}/, 'the sim waits behind the card');
  assert.doesNotMatch(html, /SET A PILOT NAME|onlineNameNote/, 'the Tune note is gone');
  const finish = extract('noteRetentionFinish');
  assert.match(finish, /if\(builtinBoardTrack\(id\)&&!offBoards\)\{\s*if\(testPilotUsed\)held=true;\s*else if\(!runRespawned\)\{\s*const run=\{kind:'builtin',id:String\(id\),total,rec:fullRec\|\|submitRec\|\|rec,cls,seq:finishSeq\};\s*maybeSubmitBuiltin\(id, total, run\.rec\)\.catch\(\(\)=>null\)\.then\(\(j\)=>afterAutoPost\(run,j\)\);/);
  // A named pilot's post refused: the name, the card asks again; else the reason line.
  for (const [fn, kind] of [['maybeSubmitOnline', 'weekly'], ['maybeSubmitTrackBoard', 'custom']]) {
    assert.match(finish, new RegExp(fn + '\\(id, total, submitRec\\|\\|rec\\)\\.then\\(\\(j\\)=>afterAutoPost\\(\\{kind:\'' + kind + '\''), fn);
  }
  const after = extract('afterAutoPost');
  assert.match(after, /noteBoardRefusal\(run\.id,j\.refused\);\s*if\(!NAME_REFUSALS\.has\(j\.refused\)\)return;/);
  assert.match(after, /openResultAsk\(run,v,j\.refused\);/);
  // Never over a live timed run (rulings 2026-12-14): a late card waits for it to end (tickResultAskWait).
  assert.match(extract('openResultAsk'), /if\(timedRunLive\(\)\)\{resultAskWait=\{run,view,why\};return false;\}\r?\n  if\(resultAsk\|\|\(!why&&onlineNameOk\(\)\)\|\|nameLater\(\)\|\|!resultCardEl\)return false;/);
  assert.match(extract('openResultAsk'), /input\.value=why\?currentPilotName\(\):'';/);
  // The reason line: every check that keeps a run off its board says why.
  for (const fn of ['maybeSubmitBuiltin', 'maybeSubmitTrackBoard', 'maybeSubmitOnline', 'openResultAsk']) assert.match(extract(fn), /noteBoardRefusal\((id|run\.id),(checked|ok)\.reason\);/, fn);
  assert.match(extract('maybeSubmitBuiltin'), /if\(seq===finishSeq\)noteBoardRefusal\(id,checked\.reason\);/, 'a late check notes only its own run');
  assert.match(extract('startRun'), /boardNote=null;/);
  // Under Replay and SHARE (they stay where they were), and a toast with
  // buttons takes taps on them only: SHARE is never under its box.
  assert.match(extract('updateLapOSD'), /html\+=lapActionsHtml\(\);[\s\S]*if\(!runActive&&lastRunTotal\[id\]&&boardNote&&boardNote\.id===String\(activeTrackId\)\)html\+='<span class="lap-note">'\+escapeHtml\(boardNote\.text\)\+'<\/span>';/);
  assert.ok(html.includes('#toast.has-action a,#toast.has-action button{pointer-events:auto}') && !html.includes('#toast.has-action{pointer-events:auto}'), 'the toast\'s buttons take taps, its text does not');
  assert.match(finish, /!onlineNameOk\(\)&&!nameLater\(\)&&onlineBoardsEnabled\(leaderboardUrl\(\)\)/, 'asked only with no name, not after Not now');
  assert.match(extract('finishRun'), /downsampleGhost\(ghostRec,BUILTIN_GHOST_MAX_SAMPLES\)/, 'a long loop keeps its full rate');
  // R in a run: a jump the boards refuse; the built-in and builder posts skip it.
  assert.match(extract('resetQuad'), /if\(hasGate\)\{[\s\S]{0,400}?if\(runActive\)runRespawned=true;/);
  assert.match(extract('startRun'), /runRespawned=false;/);
  assert.match(extract('maybeSubmitBuiltin'), /if\(testPilotUsed\|\|runRespawned\)return null;/);
  assert.match(extract('maybeSubmitTrackBoard'), /if\(testPilotUsed\|\|runRespawned\)return null;/);
  // Checked as the Worker checks it before it is sent or asked about.
  const submit = extract('maybeSubmitBuiltin');
  assert.ok(submit.indexOf('builtinCheck(body)') < submit.indexOf("'/api/builtin/submit'"), 'checked first');
  assert.match(submit, /if\(!\(opts&&opts\.post\)&&pb&&total>pb&&builtinSent\.has\(sentKey\)\)j=await builtinBoardGet/, 'posted when a best, the first this session, or the card\'s Post; else the place by GET');
  assert.match(submit, /if\(j&&\(j\.ok\|\|\(j\.refused&&j\.status!==429\)\)\)builtinSent\.add\(sentKey\);/, 'a refusal is sent; the card\'s Post posts anyway');
  assert.match(extract('resultPost'), /Promise\.race\(\[postBoardRun\(ask\.run\),new Promise\(\(r\)=>setTimeout\(\(\)=>r\(null\),RESULT_POST_MS\)\)\]\)/, 'a hung post is the board offline');
  assert.match(extract('postBoardRun'), /maybeSubmitBuiltin\(run\.id,run\.total,run\.rec,\{post:true\}\)/);
  assert.match(extract('maybeSubmitTrackBoard'), /j\.refused&&j\.status!==429&&!NAME_REFUSALS\.has\(j\.refused\)/);
  // A flight key held into the field: its repeats type nothing; the keys let go on open.
  assert.match(html, /if\(e\.repeat\)\{e\.preventDefault\(\);return;\}\n    if\(e\.key==='Enter'\)\{e\.preventDefault\(\);resultPost\(\);\}/);
  assert.match(extract('openResultAsk'), /for\(const k of Object\.keys\(keys\)\)keys\[k\]=false;/);
  assert.match(submit, /if\(j&&j\.ok\)countNote\('name'\);/);
  // The ghost on the core's 4 ms samples, not the frames (a steady 22.5-24.5
  // fps, or under 12.5, made honest runs SPARSE SAMPLES): the run's first
  // sample from its start frame (inside gate 0), the frame's only when the
  // core ran it in one piece.
  const tick = extract('onGhostSample');
  assert.match(tick, /if\(!ghostRec\|\|!runActive\|\|ghostLastSampleMs==null\)return;/);
  assert.match(tick, /const t=ghostTickBaseMs\+\(core\.simTimeUs-ghostTickBaseUs\)\/1000-runStartTime;/);
  assert.match(tick, /const s=core\.tickState\(ghostCs\);/);
  assert.match(extract('sampleGhost'), /if\(ghostLastSampleMs==null\|\|!ghostTicksRan\)\{/);
  assert.match(extract('stepCore'), /ghostTicksRan=false;ghostTickTook=false;[\s\S]*ghostTickBaseUs=core\.simTimeUs;ghostTickBaseMs=simClockMs;ghostTickWith=onSample;/);
  // The menu opening drops a finish toast's buttons, which sit over it.
  assert.match(extract('toggleStartMenu'), /if\(toastEl\.classList\.contains\('has-action'\)\)\{clearTimeout\(toastTimer\);toastEl\.style\.opacity=0;toastEl\.classList\.remove\('has-action'\);\}/);
  assert.match(extract('openResultAsk'), /const ok=await boardRunCheck\(run\);[\s\S]*if\(!ok\.ok\)/);
  // Not now: the tab session.
  assert.match(extract('resultLater'), /sessionStorage\.setItem\(NAME_LATER_KEY,'1'\)/);
  assert.match(extract('nameLater'), /sessionStorage\.getItem\(NAME_LATER_KEY\)==='1'/);
  // A name the board refuses is not kept.
  assert.match(extract('resultPost'), /if\(NAME_REFUSALS\.has\(reason\)\)\{savePilotName\(was\);/);
  // The menu's Pilot name: in flight, and from Boards on the launch screen.
  assert.match(html, /<button class="menu-flight" id="menuName">Pilot name<\/button>/);
  assert.match(extract('openBoardsCard'), /id="boardName"/);
});

// ---- headless Chrome ----

function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function mime(p) {
  return ({
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp', '.hdr': 'application/octet-stream',
    '.mp3': 'audio/mpeg', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2',
  })[extname(p)] || 'application/octet-stream';
}
async function serveRoot() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': mime(file) }); res.end(readFileSync(file)); }
    catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  return { server, port: server.address().port };
}
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* ignore */ } }
}

// In the page: the flight (the quad put on its path each frame), and what the
// result card, the toast and the lap panel show.
const FLY = String.raw`import('/tools/coach_rig_autopilot.mjs').then((A) => {
  const s = window._sim;
  const $ = (id) => document.getElementById(id);
  const shown = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; }
    return true;
  };
  const W = window.__fn = { flight: null, cards: 0 };
  // The card's showings, counted on the frame they start.
  let wasUp = false;
  const watch = () => { const up = !!s.resultCard().up; if (up && !wasUp) W.cards++; wasUp = up; requestAnimationFrame(watch); };
  requestAnimationFrame(watch);
  // o.kicks: path distances (rigKicks) where the quad is put 0.5 m up for
  // 0.6 m of path, a hit and back, each far past the force a whoop can make
  // (sim-retention.js flightSpikes). o.flipEnd: the last that many metres
  // flown upside down, so the finish ends flipped (the quad falls on its
  // back past the line, as a pilot's crash through the last gate).
  W.start = (wps, speed, o = {}) => {
    const path = A.buildPath({ wps: wps.map((p) => ({ p, v: 9 })), yaw0: 0, limits: { lat: 12, acc: 9, dec: 13 }, vEnd: 9 });
    const S = [0];
    for (let i = 1; i < path.length; i++) S.push(S[i - 1] + Math.hypot(path[i].p.x - path[i - 1].p.x, path[i].p.y - path[i - 1].p.y, path[i].p.z - path[i - 1].p.z));
    const at = (d) => { let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= d) lo = mid; else hi = mid; } return path[lo].p; };
    const t = s.findTrack(s.track()), g0 = t.gates[0];
    const kicks = Array.isArray(o.kicks) ? o.kicks : [];
    const flipEnd = +o.flipEnd || 0;
    let d = 0, bd = Infinity;
    path.forEach((q, i) => { const e = Math.hypot(q.p.x - g0.x / 3.5, q.p.y - g0.y / 3.5, q.p.z - g0.z / 3.5); if (e < bd) { bd = e; d = S[i]; } });
    d = Math.max(0, d - 0.6);
    const b = s.bfCore();
    const core = (p) => ({ x: -p.z, y: -p.x, z: p.y });
    const scene = (c) => ({ x: -c.y, y: c.z, z: -c.x });
    // The track's gates as the page checks them: centres (u), the radius of
    // the sphere entered (size * 0.8 u, sim-tracks.js gateRadius), and the
    // path distance of each centre. ends: frame ends inside; near: the
    // closest frame end, in radii.
    // Each gate's mark: the path's nearest point to its centre on the pass
    // after the last gate's mark (a path that doubles back near a gate, as
    // past a tunnel's mouth, has a nearer point on the wrong leg): from there
    // on, the nearest until the path is a metre past a close one.
    let from = 0;
    const gates = t.gates.map((g) => {
      let m = from, e = Infinity;
      for (let i = from; i < path.length; i++) {
        const k = Math.hypot(path[i].p.x - g.x / 3.5, path[i].p.y - g.y / 3.5, path[i].p.z - g.z / 3.5);
        if (k < e) { e = k; m = i; } else if (e < 0.5 && k > e + 1) break;
      }
      from = m;
      return { x: g.x, y: g.y, z: g.z, r: (g.size || 7) * 0.8, at: S[m], ends: 0, near: Infinity };
    });
    const marks = gates.map((g) => g.at).sort((x, y) => x - y);
    const pace = ${paceSpeed};
    // Along the path, whatever the frames. The quad is armed (flyTrack) and
    // holds a hover throttle (o.hover), so the core's own steps carry it
    // through each frame as a flown quad moves: before each frame steps the
    // sim (__preFrame), the path distance moves on by the last frame's speed
    // times the sim time it ran, the quad is put there, moving along the path
    // at this frame's speed, and the put only corrects the drift. The ghost's
    // samples, taken on the core's 4 ms ticks inside the frame, then follow
    // the path at their own times. At most 2 m/s, and a frame that would pass
    // a gate's centre ends on it (paceSpeed): at a flat 2 m/s, CI's 465 to
    // 778 ms frames (run as 250 ms) moved the quad 0.5 m, over gate 8 or 9's
    // 0.46 m of path inside the sphere, and each later gate was a miss.
    // (Tried: put still, unarmed, rising at the speed the frame's free fall
    // takes back: once the ghost was sampled on ticks, each long frame's fall
    // read as hits; moved after the frame by its length, a short frame after
    // a long one made a 50 m/s step; by wall time 10 cm a frame at most, the
    // speed swung with the frames.)
    const v = Math.min(speed, 2);
    const f = W.flight = { over: false, frames: 0, longestMs: 0, d, total: S[S.length - 1], t0: performance.now(), speed: v,
      // What the keys and the core do between frames: armed frames, the
      // throttle held, the quad's furthest drift from the path at a frame's end.
      armed: 0, thrMin: Infinity, thrMax: -Infinity, drift: 0,
      // The pace: this frame's speed, frames shortened for a gate, the most
      // sim time a frame ran, the furthest a frame end sat off the path
      // (across it, m; not the kicks' frames, nor past the path's end). log:
      // each frame that stepped [n, ms (its timestamp less the last that
      // stepped), sim ms run, path m from, to, m/s, cm across the path, cm
      // along it, cm up]; entries: [gate, frame n, pass or miss] as the
      // frame ends went into the gates' spheres.
      v: 0, dt: 0, from: d, kick: false, paced: 0, simMax: 0, across: 0, log: [], entries: [], gates };
    const hover = o.hover || 0.42;
    s.setTestStick({ r: 0, p: 0, y: 0, t: hover });
    const unit = (dd) => { const a = at(dd), n = at(Math.min(f.total, dd + 0.05)), L = Math.hypot(n.x - a.x, n.y - a.y, n.z - a.z) || 1; return { x: (n.x - a.x) / L, y: (n.y - a.y) / L, z: (n.z - a.z) / L }; };
    const along = (dd, vv) => { const u = unit(dd); return { x: u.x * vv, y: u.y * vv, z: u.z * vv }; };
    const gateNext = () => { const m = /GATE (\d+)\//.exec($('osdGate').textContent); return m ? +m[1] : -1; };
    // tsAt: the last frame's timestamp; stepTs: the last that stepped the sim
    // (the page's lastFrameAt).
    let simAt = null, tsAt = null, stepTs = null, inGate = -1, next = gateNext();
    window.__preFrame = (ts) => {
      if (f.over) { window.__preFrame = null; return; }
      const now = s.simClockMs();
      if (simAt != null) {
        // The last frame: f.v along the path for the sim time it ran. Where
        // a frame that stepped ended is where the page checked the gates.
        const ran = now - simAt;
        f.d += f.v * ran / 1000;
        f.simMax = Math.max(f.simMax, ran);
        const cs = ran > 0 ? s.coreState() : {};
        if (ran > 0) { stepTs = tsAt; if (f.v < v) f.paced++; }
        if (cs.position) {
          const p = scene(cs.position), w = at(Math.min(f.d, f.total)), u = unit(Math.min(f.d, f.total));
          const dx = p.x - w.x, dy = p.y - w.y, dz = p.z - w.z, al = dx * u.x + dy * u.y + dz * u.z;
          const ac = Math.hypot(dx - al * u.x, dy - al * u.y, dz - al * u.z);
          if (!f.kick && f.d <= f.total) f.across = Math.max(f.across, ac);
          let k = -1;
          gates.forEach((g, i) => { const e = Math.hypot(p.x * 3.5 - g.x, p.y * 3.5 - g.y, p.z * 3.5 - g.z) / g.r; g.near = Math.min(g.near, e); if (e < 1) { g.ends++; k = i; } });
          if (k >= 0 && k !== inGate) f.entries.push([k, f.log.length, k === next ? 'pass' : 'miss']);
          inGate = k;
          f.log.push([f.log.length, Math.round(f.dt), Math.round(ran), +f.from.toFixed(2), +f.d.toFixed(2), +f.v.toFixed(2), Math.round(ac * 100), Math.round(al * 100), Math.round(dy * 100)]);
        }
      }
      next = gateNext();
      // This frame: its speed (the sim time it can step: from the last frame
      // that stepped, as the page's lastFrameAt), and the quad put on the path.
      simAt = now; tsAt = ts;
      f.dt = stepTs != null ? ts - stepTs : 250;
      f.v = pace(Math.min(f.d, f.total), marks, f.dt, v);
      f.from = f.d;
      const p = at(Math.min(f.d, f.total));
      f.kick = kicks.some((k) => Math.abs(f.d - k) < 0.3);
      const q = f.kick ? { x: p.x, y: p.y + 0.5, z: p.z } : p;
      // Moving on the chord to where the frame should end (its speed for the
      // sim time it can step), not along the tangent: a frame flies straight,
      // and on the W49 tower's zigzag the tangent's 250 ms carried the quad
      // 0.86 m off the path, out of gate 10's sphere.
      const tt = (f.dt > 0 ? Math.min(f.dt, 250) : 250) / 1000, e = Math.min(f.d + f.v * tt, f.total);
      const pe = at(e), vel = e > f.d + 1e-6 ? { x: (pe.x - p.x) / tt, y: (pe.y - p.y) / tt, z: (pe.z - p.z) / tt } : along(f.d, f.v);
      b.teleport(core(q), flipEnd && f.d >= f.total - flipEnd ? { x: 1, y: 0, z: 0, w: 0 } : { x: 0, y: 0, z: 0, w: 1 }, core(vel));
    };
    // A flight that ran out with no finish: the first gate the page still
    // waits for (its OSD), gates no frame end went into, the gates entered
    // out of turn (each a MISS), each gate's frame ends inside and closest
    // end in radii, and the frames that crossed the gate waited for.
    const report = () => {
      const n = gateNext(), g = gates[n];
      return { osd: $('osdGate').textContent, next: n, at: g ? +g.at.toFixed(2) : null, r: g ? +(g.r / 3.5).toFixed(3) : null,
        never: gates.map((x, i) => (x.ends ? -1 : i)).filter((i) => i >= 0),
        missed: f.entries.filter((e) => e[2] === 'miss').map((e) => ({ gate: e[0], frame: e[1], ms: f.log[e[1]] ? f.log[e[1]][1] : null })),
        gates: gates.map((x, i) => [i, x.ends, +x.near.toFixed(2)]),
        around: g ? f.log.filter((l) => l[4] >= g.at - 1 && l[3] <= g.at + 1) : [],
        simMax: f.simMax, paced: f.paced, frames: f.log.length, disarm: f.disarm || null };
    };
    // Done: still where it is, hovering.
    const stop = () => { const c = s.coreState(); if (c.position) b.teleport({ x: c.position.x, y: c.position.y, z: c.position.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }); };
    let last = performance.now();
    const step = () => {
      if (f.over) return;
      // The finish: the toast's time, or the card; the flight stops there.
      if (/^(LINE|RUN) \d/.test($('toast').textContent) && +getComputedStyle($('toast')).opacity > 0.05 || s.resultCard().up) {
        f.over = true; f.ms = Math.round(performance.now() - f.t0);
        stop();
        // The finish toast as it shows on its first frame.
        const ts = document.querySelector('#toast .toast-splits');
        f.toast = $('toast').textContent;
        f.toastSplits = ts ? W.line(ts) : null;
        f.toastButtons = [...document.querySelectorAll('#toast button')].filter(shown).map((e) => Math.round(e.getBoundingClientRect().height));
        f.toastBox = W.line($('toast'));
        return;
      }
      if (f.d >= f.total) { f.over = true; f.ms = Math.round(performance.now() - f.t0); f.ran = true; f.report = report(); stop(); return; }
      const cs = s.coreState(), thr = s.stickOverlay().stick.t;
      if (cs.armed) f.armed++;
      else if (!f.disarm) { const e = s.easy ? s.easy() : {}; f.disarm = { frame: f.frames, d: +f.d.toFixed(2), why: e.disarmReason || null, flags: cs.armingDisableFlags }; }
      f.thrMin = Math.min(f.thrMin, thr); f.thrMax = Math.max(f.thrMax, thr);
      if (simAt != null && cs.position) { const w = core(at(Math.min(f.d + f.v * (s.simClockMs() - simAt) / 1000, f.total))); f.drift = Math.max(f.drift, Math.hypot(cs.position.x - w.x, cs.position.y - w.y, cs.position.z - w.z)); }
      const now = performance.now(), ms = now - last;
      last = now; f.frames++; f.longestMs = Math.max(f.longestMs, ms);
      requestAnimationFrame(step);
    };
    // The toast from before (the track's name) is not this flight's finish.
    $('toast').textContent = '';
    requestAnimationFrame(step);
    return true;
  };
  // A flown run: the Coach autopilot (coach_rig_autopilot.mjs track) on the
  // armed quad, its sticks through _sim.setTestStick (the page's own 4 ms
  // input poll, as a pad's; not setTestPilot, whose runs go on no board). It
  // sees the core as the last frame left it, carried forward by the time
  // since that frame, as a pilot sees the screen. From the pad: up, then the
  // waypoints at cap m/s. f: frame times, wall touches (the core's box
  // contact), the fastest touch, disarms.
  W.auto = (wps, o = {}) => {
    const st0 = A.sceneState(s.coreState());
    const pad = [st0.p.x, st0.p.y, st0.p.z];
    const cap = o.cap || 3;
    // o.slow: waypoint indices flown at 1.2 m/s (the Crates' slits, the pipe).
    const slow = new Set(o.slow || []);
    const plan = { wps: [{ p: pad, v: 0.5 }, { p: [pad[0], pad[1] + 0.8, pad[2]], v: 1.5 }, ...wps.map((p, i) => ({ p, v: slow.has(i) ? 1.2 : cap }))], yaw0: st0.yaw, limits: { lat: 8, acc: 5, dec: 8 }, vEnd: 1.5 };
    const path = A.buildPath(plan);
    const mem = A.trackerMemory();
    const f = W.flight = { over: false, frames: 0, longestMs: 0, t0: performance.now(), frameMs: [], touches: 0, touchV: 0, disarms: 0, armedAtStart: !!s.coreState().armed, end: false,
      // W.state's teleport-flight fields.
      d: 0, total: 0, armed: 0, thrMin: 0, thrMax: 0, drift: 0 };
    let lastFrame = performance.now(), wasTouch = false, wasArmed = !!s.coreState().armed;
    const frame = () => {
      if (f.over) return;
      const now = performance.now();
      if (f.frames) f.frameMs.push(Math.round(now - lastFrame));
      f.longestMs = Math.max(f.longestMs, now - lastFrame);
      lastFrame = now; f.frames++;
      const cs = s.coreState();
      const touch = !!((cs.contactFlags | 0) & 2);
      if (touch && !wasTouch) { f.touches++; f.touchV = Math.max(f.touchV, Math.hypot(cs.velocity.x, cs.velocity.y, cs.velocity.z)); }
      wasTouch = touch;
      if (wasArmed && !cs.armed) f.disarms++;
      wasArmed = !!cs.armed;
      // Down and disarmed 3 s (a crash): the flight is over, unfinished.
      if (!cs.armed && f.disarms) { f.downAt = f.downAt || now; if (now - f.downAt > 3000) { f.over = true; f.crashed = true; f.toast = $('toast').textContent; clearInterval(f.iv); s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); return; } } else f.downAt = 0;
      if (/^(LINE|RUN) \d/.test($('toast').textContent) && +getComputedStyle($('toast')).opacity > 0.05 || s.resultCard().up) {
        f.over = true; f.ms = Math.round(performance.now() - f.t0); f.toast = $('toast').textContent;
        // Level and hovering, till the test lets go.
        s.setTestStick({ r: 0, p: 0, y: 0, t: mem.hover });
        clearInterval(f.iv);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    f.iv = setInterval(() => {
      if (f.over) return;
      const st = A.sceneState(s.coreState());
      const lead = (performance.now() - lastFrame) / 1000;
      st.p = { x: st.p.x + st.v.x * lead, y: st.p.y + st.v.y * lead, z: st.p.z + st.v.z * lead };
      const c = A.track(path, st, mem);
      // At the path's end 5 s with no finish (gates missed): lost the line.
      if (c.end) { f.end = true; f.endAt = f.endAt || performance.now(); if (performance.now() - f.endAt > 5000) { f.over = true; f.lost = true; clearInterval(f.iv); s.setTestStick({ r: 0, p: 0, y: 0, t: mem.hover }); return; } }
      s.setTestStick({ r: c.r, p: c.p, y: c.y, t: c.t });
    }, 4);
    return true;
  };
  // What a click at an element's centre lands on (as tools/test_sim_csp.mjs
  // spot() clicks the lap panel's SHARE): hit when it is the element or a
  // part of it (a tap there reaches it).
  W.top = (id) => {
    const el = $(id);
    if (!el || !shown(el)) return { found: false };
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    const name = (e) => e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') : null;
    const path = []; for (let e = top; e && path.length < 4; e = e.parentElement) path.push(name(e));
    return { found: true, hit: !!top && el.contains(top), x: Math.round(x), y: Math.round(y), view: [innerWidth, innerHeight], top: path.join(' < ') };
  };
  // The line's content box: the toast's splits pad their clip so the
  // outline and shadow are not cut (sim.html #toast .toast-splits).
  W.line = (e) => {
    if (!e || !e.textContent) return null;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const pad = (k) => parseFloat(cs['padding' + k]) || 0;
    return { h: Math.round(r.height - pad('Top') - pad('Bottom')), lh: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3,
      right: Math.round(r.right - pad('Right')), text: e.textContent };
  };
  W.state = () => {
    const card = s.resultCard(), el = $('resultCard');
    const box = (id) => { const e = $(id); if (!shown(e)) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) }; };
    const sp = $('rcSplits'), ts = document.querySelector('#toast .toast-splits');
    const line = W.line;
    return { card, cards: W.cards, shown: shown(el), clock: s.simClockMs(), track: String(s.track()), view: [innerWidth, innerHeight],
      title: $('rcTitle').textContent, time: $('rcTime').textContent, place: $('rcPlace').textContent,
      me: [...document.querySelectorAll('#rcRows .board-row.me')].map((r) => r.textContent),
      rows: [...document.querySelectorAll('#rcRows .board-row')].map((r) => r.textContent),
      why: $('rcWhy').textContent, focus: document.activeElement ? document.activeElement.id : null,
      boxes: { name: box('rcName'), post: box('rcPost'), later: box('rcLater'), done: box('rcDone'), card: (() => { const r = el.getBoundingClientRect(); return shown(el) ? { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom) } : null; })() },
      field: $('rcName').value,
      splits: line(sp), toastSplits: shown($('toast')) ? line(ts) : null,
      toastButtons: [...document.querySelectorAll('#toast button')].filter(shown).map((e) => Math.round(e.getBoundingClientRect().height)),
      strip: (() => { const st = document.querySelector('#osdLap .nb-strip'); if (!st) return null; const lap = $('osdLap').getBoundingClientRect();
        const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) } : null; };
        return { rows: [...st.querySelectorAll('.nb-row')].filter((e) => !e.hidden).map((e) => e.textContent), hidden: [...st.querySelectorAll('.nb-row')].filter((e) => e.hidden).length,
          me: [...st.querySelectorAll('.nb-row.nb-me')].filter((e) => !e.hidden).length, gapTo: (st.querySelector('.nb-gap-to') || {}).textContent || '',
          lapTop: Math.round(lap.top), lapBottom: Math.round(lap.bottom), under: Math.round($('feelHud').querySelector('.feel-meta').getBoundingClientRect().bottom),
          port: document.body.classList.contains('port-res'), btnTops: [...document.querySelectorAll('#osdLap button')].map((e) => Math.round(e.getBoundingClientRect().top)), btnH: Math.min(...[...document.querySelectorAll('#osdLap button')].map((e) => Math.round(e.getBoundingClientRect().height))),
          btnIn: [...document.querySelectorAll('#osdLap button')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= lap.left && b.right <= lap.right; }), stickL: r('#touchLayer .vstick.left'), legend: getComputedStyle($('legend')).visibility !== 'hidden' && !document.body.classList.contains('touch-on') ? r('#legend') : null }; })(),
      rcList: (() => { const l = document.querySelector('#rcRows .board-list'); return l ? { scroll: l.scrollHeight > l.clientHeight, gaps: document.querySelectorAll('#rcRows .board-gap').length } : null; })(),
      toast: $('toast').textContent, lap: $('osdLap').innerText, touchLayer: getComputedStyle($('touchLayer') || document.body).visibility,
      land: document.body.classList.contains('land-touch'), lapText: $('osdLap').textContent, lapVis: getComputedStyle($('osdLap')).visibility,
      flight: W.flight ? { over: W.flight.over, frames: W.flight.frames, longestMs: Math.round(W.flight.longestMs), d: +W.flight.d.toFixed(1), total: +W.flight.total.toFixed(1), ran: !!W.flight.ran, ms: W.flight.ms,
        armed: W.flight.armed, thr: [+W.flight.thrMin.toFixed(2), +W.flight.thrMax.toFixed(2)], drift: +W.flight.drift.toFixed(3),
        paced: W.flight.paced, simMax: W.flight.simMax, across: W.flight.across != null ? +W.flight.across.toFixed(3) : undefined, report: W.flight.report,
        toast: W.flight.toast, toastSplits: W.flight.toastSplits, toastButtons: W.flight.toastButtons, toastBox: W.flight.toastBox } : null,
      name: localStorage.getItem('quadmath_pilotName'), later: sessionStorage.getItem('quadmathSimNameLater') };
  };
  return true;
})`;

// One Chrome, one page, its Worker: { open, evaluate, key, type, tap, click, state, pings, calls, worker, close }.
// gpu 'd3d11': the machine's GPU (Windows), not SwiftShader; vsync: Chrome's
// frame rate held to that many a second (--fake-vsync-rate).
async function openPage({ mobile, w, h, gpu, vsync }) {
  const { server, port } = await serveRoot();
  const site = `http://${HOST}:${port}`;
  const profile = mkdtempSync(join(tmpdir(), 'qm-finish-name-'));
  const child = spawnBrowser(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', ...(gpu === 'd3d11' ? ['--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    ...(vsync ? [`--fake-vsync-rate=${vsync}`] : []), '--enable-webgl', '--hide-scrollbars',
    '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    `--window-size=${w},${h}`, `--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${site}`,
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let ws = null;
  const close = async () => {
    try { if (ws) ws.close(); } catch (e) { /* ignore */ }
    killTree(child);
    await Promise.race([new Promise((res) => child.once('exit', res)), sleep(3000)]);
    await new Promise((res) => server.close(res));
    for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); } }
  };
  try {
    let debugPort = 0;
    for (let i = 0; i < 300 && !debugPort; i++) {
      await sleep(100);
      try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ }
    }
    assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
    let page = null;
    for (let i = 0; i < 300 && !page; i++) {
      await sleep(100);
      try { page = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((p) => p.type === 'page' && p.webSocketDebuggerUrl); } catch (e) { /* coming up */ }
    }
    assert.ok(page, 'no CDP page\n' + stderr.slice(-400));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
  } catch (e) { await close(); throw e; }
  let seq = 0;
  const cdp = (method, params) => {
    const id = ++seq;
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 30000);
      const on = (msg) => {
        let o;
        try { o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString()); } catch (e) { return; }
        if (o.id !== id) return;
        clearTimeout(t);
        ws.removeEventListener('message', on);
        if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error))); else resolve(o.result || {});
      };
      ws.addEventListener('message', on);
    });
  };
  const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
  };
  // The Worker: its real handler on an in-memory D1. A count ping is
  // recorded and answered 204; the rooms Worker and Cloudflare's analytics
  // are refused.
  const worker = { env: { DB: sqliteD1(), ALLOWED_ORIGIN: site } };
  const pings = [], calls = [], replies = [], bodies = [];
  ws.addEventListener('message', async (msg) => {
    let o;
    try { o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString()); } catch (e) { return; }
    if (!o || o.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = o.params;
    try {
      if (!request.url.startsWith(LEADERBOARD_URL + '/')) { await cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return; }
      const path = new URL(request.url).pathname;
      if (path === '/api/count' && request.method === 'POST') {
        pings.push(JSON.parse(request.postData));
        await cdp('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }] });
        return;
      }
      calls.push(request.method + ' ' + path);
      if (request.method === 'POST' && /\/submit$/.test(path) && request.postData) bodies.push({ path, body: request.postData });
      // hang: a score post never answered (a hung connection).
      if (worker.hang && request.method === 'POST' && /\/submit$/.test(path)) return;
      const headers = { ...request.headers };
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'origin')) headers.Origin = site;
      headers['CF-Connecting-IP'] = '203.0.113.7';
      const init = { method: request.method, headers };
      if (request.postData != null) init.body = request.postData;
      const res = await handleLeaderboard(new Request(request.url, init), worker.env);
      const buf = Buffer.from(await res.arrayBuffer());
      replies.push({ call: request.method + ' ' + path, status: res.status, body: buf.toString('utf8') });
      await cdp('Fetch.fulfillRequest', {
        requestId, responseCode: res.status,
        responseHeaders: [...res.headers].map(([name, value]) => ({ name, value })),
        body: buf.toString('base64'),
      });
    } catch (e) {
      try { await cdp('Fetch.failRequest', { requestId, errorReason: 'Failed' }); } catch (e2) { /* the page is gone */ }
    }
  });
  await cdp('Fetch.enable', { patterns: [
    { urlPattern: LEADERBOARD_URL + '/*' }, { urlPattern: 'https://sim-rooms.ryan-roths.workers.dev/*' },
    { urlPattern: 'https://static.cloudflareinsights.com/*' }, { urlPattern: 'https://cloudflareinsights.com/*' },
  ] });
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  // No runner's slow frame ends a timed run (tools/sim_test_clock.mjs).
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: TEST_CLOCK });
  // No pad of this machine's in the page: a paired controller that wakes
  // mid-run turned the keyboard visitor into a radio pilot.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Navigator.prototype, 'getGamepads', { value: () => [], configurable: true });` });
  // window.__preFrame(ts): called once a frame, before any of the frame's
  // callbacks (the page's loop included), with the frame's timestamp, the one
  // the page steps its sim by (loop: stepCore(now - lastFrameAt)). FLY puts
  // the quad on its path there and sets its speed for the frame.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const raf = window.requestAnimationFrame.bind(window); let last = -1;
    window.requestAnimationFrame = (cb) => raf((ts) => { if (ts !== last) { last = ts; const h = window.__preFrame; if (h) { try { h(ts); } catch (e) { window.__preFrameError = String(e && e.stack || e); } } } cb(ts); }); })();` });
  if (process.env.SIM_CPU_THROTTLE) await cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.SIM_CPU_THROTTLE });
  await cdp('Emulation.setDeviceMetricsOverride', mobile
    ? { width: w, height: h, deviceScaleFactor: 2.625, mobile: true, screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } }
    : { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  if (mobile) {
    await cdp('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', platform: 'Android' });
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  const key = async (k, code, vk) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(k.length === 1 ? { text: k } : {}) });
    await sleep(50);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  };
  // A key held down (its auto-repeats sent with repeat: true), let go apart.
  const keyDown = (k, code, vk, repeat) => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, autoRepeat: !!repeat, text: k });
  const keyUp = (k, code, vk) => cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  const size = (W, H) => cdp('Emulation.setDeviceMetricsOverride', mobile
    ? { width: W, height: H, deviceScaleFactor: 2.625, mobile: true, screenOrientation: W > H ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } }
    : { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const frames = () => evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  const type = (text) => cdp('Input.insertText', { text });
  const centre = async (id) => {
    const r = JSON.parse(await evaluate(`JSON.stringify((() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el) return null; const b = el.getBoundingClientRect(); return b.width > 1 ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; })())`));
    assert.ok(r, id + ' is on screen');
    return r;
  };
  const tap = async (id) => {
    const { x, y } = await centre(id);
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await sleep(60);
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const click = async (id) => {
    const { x, y } = await centre(id);
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(40);
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  const state = async () => JSON.parse(await evaluate('JSON.stringify(window.__fn.state())'));
  const until = async (fn, ms, what) => {
    const t0 = Date.now();
    let v;
    while (Date.now() - t0 < ms) { v = await fn(); if (v) return v; await sleep(100); }
    assert.fail(what + ' (waited ' + ms + ' ms): ' + JSON.stringify(await state()));
  };
  // A fresh visitor's page: storage clear but the input choice (no first-run
  // prompt over the race); the Rig Loop picked as the Tracks picker picks it.
  // keep: a later page load of the same browser, its storage as it is.
  // url: a page of the sim on this site (a #trk= link), else sim.html.
  const open = async (input, keep, url) => {
    await cdp('Page.navigate', { url: `${site}/robots.txt` });
    await sleep(250);
    // input null: a first visit, the first screen's choice still to make.
    if (!keep) await evaluate(`(localStorage.clear(), sessionStorage.clear(), ${input ? `localStorage.setItem('quadmathSimInputChoice', ${JSON.stringify(input)}), ` : ''}true)`);
    await cdp('Page.navigate', { url: url ? site + url : `${site}/sim.html?quality=low` });
    let ok = false;
    const t0 = Date.now();
    while (!ok && Date.now() - t0 < 120000) {
      await sleep(250);
      try { ok = await evaluate(`!!(window._sim && window._simQueryBooted && window._sim.core && window._sim.core() === 'bf' && window._sim.resultCard && window._sim.builtinBoardTrack('rig-loop'))`); } catch (e) { /* navigating */ }
    }
    assert.ok(ok, 'booted on the bf core, the built-in tracks in');
    await evaluate(FLY);
    await until(() => evaluate('!!window.__fn'), 10000, 'the flight helper loaded');
  };
  // The Rig Loop from its pad, flown to the finish at speed m/s.
  const rig = JSON.parse(readFileSync(join(root, 'tracks', 'rig-loop.json'), 'utf8'));
  const flyRig = async (speed, o = {}) => {
    await evaluate(`(window._sim.flyPickedTrack('rig', 'rig-loop'), true)`);
    await until(async () => (await state()).track === 'rig-loop', 10000, 'on the Rig Loop');
    return flyTrack(rigWaypoints(rig), speed, o);
  };
  // The active track flown along wps (metres) to its finish.
  // Armed on the pad, sticks down: Space; else Easy mode's own arm (the
  // throttle 1 s at the bottom, then up); on a phone, else the ARM button.
  const armed = () => evaluate(`!!window._sim.coreState().armed`);
  const wait = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await armed()) return true; await sleep(100); } return false; };
  const arm = async () => {
    if (await armed()) return;
    await evaluate(`(window._sim.setTestStick({ r: 0, p: 0, y: 0, t: 0 }), true)`);
    await sleep(300);
    await key(' ', 'Space', 32);
    if (await wait(2000)) return;
    await sleep(1200);
    await evaluate(`(window._sim.setTestStick({ r: 0, p: 0, y: 0, t: 0.42 }), true)`);
    if (await wait(3000)) return;
    if (mobile) { await evaluate(`(window._sim.setTestStick({ r: 0, p: 0, y: 0, t: 0 }), true)`); await tap('touchArm'); if (await wait(3000)) return; }
    assert.fail('armed on the pad: ' + JSON.stringify(await state()));
  };
  const flyTrack = async (wps, speed, o = {}) => {
    await sleep(500);
    await arm();
    await evaluate(`window.__fn.start(${JSON.stringify(wps)}, ${speed}, ${JSON.stringify({ kicks: o.kicks || [], flipEnd: o.flipEnd || 0 })})`);
    if (o.hold) await keyDown('a', 'KeyA', 65, false);
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < 400000) {
      s = await state();
      if (s.flight && s.flight.over) break;
      await sleep(250);
    }
    assert.ok(s.flight && s.flight.over && !s.flight.ran, 'the finish, before the path ran out: ' + JSON.stringify(s.flight && s.flight.report) + ' ' + JSON.stringify(s));
    return s;
  };
  // The Rig Loop flown armed by the autopilot (W.auto), from its pad: the
  // sticks down, Space, armed, then the pilot to the finish.
  const flyRigArmed = async (o = {}) => {
    await evaluate(`(window._sim.flyPickedTrack('rig', 'rig-loop'), true)`);
    await until(async () => (await state()).track === 'rig-loop', 10000, 'on the Rig Loop');
    await sleep(800);
    await evaluate(`(window._sim.setTestStick({ r: 0, p: 0, y: 0, t: 0 }), true)`);
    await sleep(300);
    await key(' ', 'Space', 32);
    await until(() => evaluate(`!!window._sim.coreState().armed`), 5000, 'armed on the pad');
    // rigWaypoints: three a gate, the pipe's two before gate 14's. Slow from
    // gate 4 to gate 5 (the Crates) and from gate 13 to gate 14 (the pipe).
    const slow = [12, 13, 14, 15, 16, 17, 39, 40, 41, 42, 43, 44, 45, 46];
    await evaluate(`window.__fn.auto(${JSON.stringify(rigWaypoints(rig))}, ${JSON.stringify({ slow, ...o })})`);
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < 240000) {
      s = await state();
      if (s.flight && s.flight.over) break;
      await sleep(250);
    }
    const f = JSON.parse(await evaluate(`JSON.stringify((() => { const f = window.__fn.flight; const ms = f.frameMs.slice().sort((a, b) => a - b); return { frames: f.frames, ms: f.ms, fps: +(1000 / (ms[ms.length >> 1] || 1)).toFixed(1), p90: ms[Math.floor(ms.length * 0.9)], longestMs: Math.round(f.longestMs), touches: f.touches, touchV: +f.touchV.toFixed(2), disarms: f.disarms, crashed: !!f.crashed, lost: !!f.lost, toast: f.toast || '', armed: !!window._sim.coreState().armed }; })())`));
    if (o.mayCrash) return { s, f };
    assert.ok(s.flight && s.flight.over && !f.crashed && !f.lost, 'the armed flight finished: ' + JSON.stringify({ f, lap: s.lap, toast: s.toast }));
    return { s, f };
  };
  const board = async () => {
    const r = await handleLeaderboard(new Request(LEADERBOARD_URL + '/api/builtin/board?track=rig-loop&class=65', { headers: { Origin: site } }), worker.env);
    return (await r.json()).entries;
  };
  return { cdp, evaluate, key, keyDown, keyUp, size, frames, type, tap, click, state, until, open, flyRig, flyRigArmed, flyTrack, board, pings, calls, replies, bodies, worker, site, close };
}

const skipChrome = (t) => { if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return true; } return false; };

// A fresh visitor's finish, named and posted; then the same pilot's next
// finish, faster, posted with no card. press(id): a click or a tap.
async function nameAndPost(P, { mobile, input, press, name, taken, firstVisit }) {
  if (firstVisit) {
    // A first visit, the way in since #388: the first screen's Fly with
    // keyboard flies the Rig straight away; then the Rig Loop.
    await P.open(null);
    await P.click('feelKeys');
    await P.until(async () => !(await P.evaluate(`document.body.classList.contains('menu-open')`)), 10000, 'flying from the first screen');
    await P.until(() => P.evaluate(`window._sim.map() === 'playground'`), 10000, 'the first visit\'s Playground');
  } else await P.open(input);
  // Desktop: a flight key (A, yaw) held through the finish. (Not W: the
  // throttle would lift the quad off its path between frames.)
  const fin = await P.flyRig(4, { hold: !mobile });
  let s = await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 10000, 'the result card');
  if (!mobile) {
    // Its auto-repeats, the field focused: they type nothing.
    for (let i = 0; i < 5; i++) { await P.keyDown('a', 'KeyA', 65, true); await sleep(40); }
    await P.keyUp('a', 'KeyA', 65);
    assert.equal((await P.state()).field, '', 'a held key types nothing into the field');
  }
  assert.equal(fin.card.up || s.card.up, true);
  assert.equal(s.card.kind, 'builtin');
  assert.equal(s.cards, 1, 'one card');
  assert.equal(s.title, 'Rig Loop');
  assert.match(s.time, /^\d+:\d\d\.\d\d$/);
  assert.equal(s.card.paused, true, 'the sim waits');
  // A phone on its side (812x375: the short-landscape layout) keeps the
  // result panel hidden under the card; its text is there.
  assert.equal(s.land, mobile, 'the short-landscape layout on the phone only');
  if (s.land) {
    assert.equal(s.lapVis, 'hidden', 'on its side the result panel waits under the card');
    assert.match(s.lapText, /Rig Loop RESULT \d+:\d\d\.\d\d · PB \d/, 'the lap panel behind it has the result: ' + s.lapText);
  } else assert.match(s.lap, /RESULT [\s\S]*PB \d/, 'the lap panel behind it has the result: ' + s.lap);
  const c0 = s.clock;
  await sleep(700);
  assert.equal((await P.state()).clock, c0, 'its clock stands still behind the card');
  // The splits: one line, inside the view.
  assert.ok(s.splits && s.splits.text.split(' / ').length === 16, 'sixteen gate splits: ' + JSON.stringify(s.splits));
  assert.ok(s.splits.h <= s.splits.lh * 1.5 && s.splits.right <= s.view[0], 'one line, in view: ' + JSON.stringify(s.splits));
  const fits = (x, where) => {
    for (const k of ['name', 'post', 'later']) assert.ok(x.boxes[k] && x.boxes[k].h >= 44, where + ': ' + k + ' is a thumb\'s 44 px: ' + JSON.stringify(x.boxes));
    const c = x.boxes.card;
    assert.ok(c && c.top >= 0 && c.left >= 0 && c.right <= x.view[0] && c.bottom <= x.view[1], where + ': the card inside the view ' + JSON.stringify(c) + ' ' + x.view);
    // A phone: in the top half, clear of the keyboard the field brings up.
    assert.ok(c.bottom <= x.view[1] / 2, where + ': the card in the top half ' + JSON.stringify(c) + ' ' + x.view);
    assert.ok(x.splits.h <= x.splits.lh * 1.5 && x.splits.right <= x.view[0], where + ': the splits on one line ' + JSON.stringify(x.splits));
  };
  if (mobile) {
    fits(s, '812x375');
    assert.equal(s.touchLayer, 'hidden', 'the sticks are out of the way');
    for (const [W, H] of [[667, 375], [375, 812]]) {
      await P.size(W, H);
      await P.frames();
      await sleep(300);
      fits(await P.state(), W + 'x' + H);
    }
    await P.size(812, 375);
    await P.frames();
    // Post with the field empty: the card says why, and with that line it
    // still keeps to the top half.
    await press('rcPost');
    await P.until(async () => /Type a name/.test((await P.state()).why), 5000, 'the empty name said');
    for (const [W, H] of [[812, 375], [667, 375], [375, 812]]) {
      await P.size(W, H);
      await P.frames();
      await sleep(300);
      fits(await P.state(), W + 'x' + H + ', a why line');
    }
    await P.size(812, 375);
    await P.frames();
  } else {
    assert.equal(s.focus, 'rcName', 'the field has the keyboard');
    await P.size(1280, 720);
    await P.frames();
    const big = await P.state();
    const c = big.boxes.card;
    assert.ok(c && c.top >= 0 && c.right <= 1280 && c.bottom <= 720, '1280x720: the card in view ' + JSON.stringify(c));
    assert.ok(big.splits.h <= big.splits.lh * 1.5, '1280x720: the splits on one line');
    await P.size(640, 360);
    await P.frames();
  }
  assert.ok(P.pings.some((p) => p.event === 'lap'), 'the lap ping');
  assert.ok(!P.pings.some((p) => p.event === 'name'), 'no name ping yet');
  assert.ok(!P.calls.includes('POST /api/builtin/submit'), 'nothing posted without a name');
  let posts = 0;
  const postsNow = () => P.calls.filter((c) => c === 'POST /api/builtin/submit').length;
  // A name another browser holds: the reason in the card, the name not kept,
  // and the field asks again.
  if (taken) {
    await P.worker.env.DB.prepare('INSERT INTO pilot_keys (key, name, token_hash, claimed_ms) VALUES (?, ?, ?, ?)').bind(pilotNameKey(taken), taken, 'f'.repeat(64), 1).run();
    if (mobile) await press('rcName');
    await P.type(taken);
    if (mobile) await press('rcPost'); else await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return /Another pilot has that name/.test(x.why) ? x : null; }, 15000, 'the taken name refused');
    assert.equal(s.card.posted, false);
    assert.equal(s.card.paused, true, 'still waiting');
    assert.equal(s.name, 'PILOT', 'the taken name not kept');
    assert.equal(postsNow(), ++posts, 'sent once, refused');
    await P.evaluate(`(document.getElementById('rcName').value = '', true)`);
  }
  // The name, and Post.
  if (mobile) await press('rcName');
  await P.type(name);
  if (mobile) await press('rcPost'); else await P.key('Enter', 'Enter', 13);
  s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 15000, 'posted');
  assert.match(s.place, /^#1 of 1 · Rig Loop · 65 mm$/, s.place);
  assert.equal(s.me.length, 1, 'the pilot\'s row lit: ' + JSON.stringify(s.rows));
  assert.match(s.me[0], new RegExp('^1 ' + name));
  assert.equal(s.name, name, 'the name kept');
  assert.equal(postsNow(), ++posts);
  const rows = await P.board();
  assert.deepEqual(rows.map((r) => r.name), [name], 'on the Worker\'s board');
  const first = rows[0].timeMs;
  const named = P.pings.filter((p) => p.event === 'name');
  assert.equal(named.length, 1, 'the name ping, once');
  assert.deepEqual(named[0], { event: 'name', class: 65, core: 'bf', input }, 'its fields');
  if (mobile) assert.ok(s.boxes.done && s.boxes.done.h >= 44, 'Fly on is 44 px: ' + JSON.stringify(s.boxes));
  // Fly on: the sim runs again.
  if (mobile) await press('rcDone'); else await P.key('Enter', 'Enter', 13);
  s = await P.until(async () => { const x = await P.state(); return !x.card.up ? x : null; }, 5000, 'the card closed');
  assert.equal(s.card.paused, false);
  if (s.land) assert.match(s.lap, /RESULT \d+:\d\d\.\d\d · PB \d/, 'on its side the result panel is back between the sticks: ' + s.lap);
  const c1 = s.clock;
  await P.until(async () => (await P.state()).clock > c1, 5000, 'the clock runs');
  // The same pilot's next finish, on their next visit (a new page load, the
  // name and the browser's token kept): posted, no card. (The first run on a
  // board in a page load posts whatever its time; the Worker keeps the
  // pilot's best.)
  await P.open(input, true);
  const fin2 = await P.flyRig(4);
  const f2 = fin2.flight;
  assert.equal(fin2.card.up, false, 'no card at the finish');
  assert.match(String(f2.toast), /^LINE \d/, 'the finish toast');
  assert.equal(fin2.land, mobile, 'the short-landscape layout on the phone only, after the reload too');
  if (fin2.land) {
    // On its side: the time alone for 2 s, on one line; Replay and SHARE on
    // the result panel (its buttons as ruled 2026-12-08: 30 px, the panel's
    // three lines over THR FLT TWR), on top at their centres.
    assert.deepEqual(f2.toastButtons, [], 'on its side the finish toast has no buttons');
    assert.equal(f2.toastSplits, null, 'on its side no splits line in the toast');
    assert.match(String(f2.toast), /^LINE \d+:\d\d\.\d\d(?: — NEW BEST!)?$/, 'on its side the time alone: ' + f2.toast);
    assert.ok(f2.toastBox && f2.toastBox.h <= f2.toastBox.lh * 1.5 && f2.toastBox.right <= fin2.view[0], 'on one line, in view: ' + JSON.stringify(f2.toastBox));
    await P.until(() => P.evaluate(`+getComputedStyle(document.getElementById('toast')).opacity <= 0.05`), 5000, 'the finish toast gone in 2 s');
    for (const id of ['lapReplay', 'lapShare']) {
      const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top('${id}'))`));
      assert.ok(top.found && top.hit, id + ' on the result panel, on top at its centre: ' + JSON.stringify(top));
      const h = await P.evaluate(`Math.round(document.getElementById('${id}').getBoundingClientRect().height)`);
      assert.ok(h >= 30, id + ' 30 px or more: ' + h);
    }
  } else {
    if (mobile) assert.ok(f2.toastButtons.length && f2.toastButtons.every((hh) => hh >= 44), 'its buttons are 44 px: ' + JSON.stringify(f2.toastButtons));
    assert.ok(f2.toastSplits && f2.toastSplits.h <= f2.toastSplits.lh * 1.5 && f2.toastSplits.right <= fin2.view[0], 'its splits on one line: ' + JSON.stringify(f2.toastSplits));
  }
  await P.until(async () => postsNow() === posts + 1, 15000, 'the named run posted');
  posts++;
  // On its side the place is the one line (Board): #1 OF 1, then the pace bot or FIRST ON THE BOARD.
  s = await P.until(async () => { const x = await P.state(); return (x.land ? /#1 OF 1 · (PACE BOT \+\d|FIRST ON THE BOARD)/.test(x.lapText) : /ONLINE #1 OF 1/.test(x.lap)) ? x : null; }, 15000, 'the place on the lap panel');
  assert.equal(s.cards, 0, 'no card this page load');
  const rows2 = await P.board();
  assert.deepEqual(rows2.map((r) => r.name), [name], 'one row, theirs');
  assert.equal(rows2[0].timeMs, Math.min(first, rows2[0].timeMs), 'the board keeps their best');
  return { first, second: rows2[0].timeMs, flights: [fin.flight, f2].map((f) => ({ frames: f.frames, ms: f.ms, longestMs: f.longestMs, armed: f.armed, thr: f.thr, drift: f.drift, across: f.across, paced: f.paced, simMax: f.simMax })) };
}

test('desktop, keyboard: a fresh visitor finishes the Rig Loop, names, posts (Enter), sees their row; the next finish posts with no card; another visitor\'s Not now holds', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  // Flown at 640x360, as tools/test_sim_race_offer_page.mjs flies: at
  // 1280x720 a software GPU's frame rate thins the ghost past the board's
  // 80 ms median step (SPARSE SAMPLES), and the card rightly does not ask.
  const P = await openPage({ mobile: false, w: 640, h: 360 });
  try {
    const r = await nameAndPost(P, { mobile: false, input: 'keyboard', press: P.click, name: 'FirstLap', taken: 'TakenOne', firstVisit: true });
    t.diagnostic('desktop: ' + JSON.stringify(r));
    // Another fresh visitor (a new page load, storage cleared): Not now.
    await P.open('keyboard');
    const before = P.calls.filter((c) => c === 'POST /api/builtin/submit').length;
    await P.flyRig(4);
    let s = await P.until(async () => { const x = await P.state(); return x.card.up ? x : null; }, 10000, 'the result card');
    await P.click('rcLater');
    s = await P.until(async () => { const x = await P.state(); return !x.card.up ? x : null; }, 5000, 'Not now closed it');
    assert.equal(s.later, '1', 'for the tab session');
    assert.equal(s.card.paused, false);
    assert.equal(s.name, 'PILOT', 'no name of the pilot\'s');
    assert.match(s.lap, /RESULT [\s\S]*PB \d/, 'the time kept on this browser: ' + s.lap);
    // The next finish asks nothing.
    const fin = await P.flyRig(5);
    assert.equal(fin.card.up, false);
    await sleep(1500);
    s = await P.state();
    assert.equal(s.cards, 1, 'no card again: ' + JSON.stringify(s.card));
    assert.equal(P.calls.filter((c) => c === 'POST /api/builtin/submit').length, before, 'nothing posted');
    // The menu's Pilot name (in flight), then the next finish: posted, no card.
    await P.key('Escape', 'Escape', 27);
    await P.until(() => P.evaluate(`!!document.querySelector('#startMenu.open.in-flight')`), 5000, 'the in-flight menu');
    // The finish toast (Replay/SHARE, over the menu for 5 s) went with the
    // menu's opening: it took the click meant for the name field.
    assert.equal(await P.evaluate(`(() => { const t = document.getElementById('toast'); return t.style.opacity + '|' + t.classList.contains('has-action'); })()`), '0|false', 'the finish toast off the menu');
    await P.click('menuName');
    await P.until(() => P.evaluate(`!!document.getElementById('nameIn')`), 5000, 'the Pilot name card');
    await P.click('nameIn');
    await P.evaluate(`(document.getElementById('nameIn').select(), true)`);
    await P.type('Menu Pilot');
    await P.click('nameSave');
    s = await P.until(async () => { const x = await P.state(); return x.name === 'Menu Pilot' ? x : null; }, 5000, 'the name saved');
    await P.click('menuResume');
    await P.until(async () => !(await P.evaluate(`document.body.classList.contains('menu-open')`)), 5000, 'the menu closed');
    // Every flight here is the same teleport path, and the Worker refuses a
    // path that follows another name's stored ghost (COPIED RUN): FirstLap's
    // goes, so this run is judged as a different pilot's own.
    await P.worker.env.DB.prepare('DELETE FROM track_ghosts').run();
    // Eight more pilots round FirstLap's time (a board of 10): the named
    // pilot's strip has its top 3, ··· and the rows beside theirs.
    for (const [i, d] of [-5000, -4000, -3000, -2000, -1000, 3000, 4000, 5000].entries()) {
      await P.worker.env.DB.prepare('INSERT INTO track_scores (board, class, name_key, name, time_ms, submitted_ms) SELECT board, class, ?, ?, time_ms + ?, submitted_ms FROM track_scores WHERE name = ?')
        .bind('seed' + i, 'Seed' + i, d, 'FirstLap').run();
    }
    await P.flyRig(4);
    await P.until(async () => P.calls.filter((c) => c === 'POST /api/builtin/submit').length === before + 1, 15000, 'posted under the menu\'s name');
    const sent = () => P.replies.filter((r) => r.call === 'POST /api/builtin/submit');
    const reply = await P.until(async () => sent().length === before + 1 && sent().at(-1), 5000, 'its reply');
    assert.equal(reply.status, 200, 'taken: ' + reply.body);
    s = await P.until(async () => { const x = await P.state(); return /ONLINE #\d+ OF 10/.test(x.lap) ? x : null; }, 15000, 'its place on the lap panel');
    assert.equal(s.cards, 1, 'no card for it');
    assert.ok((await P.board()).some((r) => r.name === 'Menu Pilot'), 'on the board');
    // The strip, once the finish toast has gone: theirs lit, the rows beside
    // it, a loop's gap to the row above; at 640x360 rows give way to the key
    // legend, top 3 first, and SHARE and Board stay on top.
    const rank = +s.lap.match(/ONLINE #(\d+) OF 10/)[1];
    assert.ok(rank >= 5 && rank <= 8, 'among the seeded: ' + rank);
    s = await P.until(async () => { const x = await P.state(); return x.strip ? x : null; }, 10000, 'the strip after the toast');
    assert.equal(s.strip.me, 1, 'their row lit: ' + JSON.stringify(s.strip));
    assert.ok(s.strip.rows.some((r) => /^\d+YOU\d/.test(r.replace(/\s/g, ''))), JSON.stringify(s.strip.rows));
    assert.match(s.strip.gapTo, /^\d+\.\d\d TO #\d+$/, 'the gap to the row above');
    for (const id of ['lapShare', 'lapNamedBoard']) {
      const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top(${JSON.stringify(id)}))`));
      assert.ok(top.found && top.hit, '640x360: ' + id + ' on top at its centre: ' + JSON.stringify(top));
    }
    // Clear of the key legend, or every row that can go gone (the panel without a strip reaches it at 640x360).
    if (s.strip.legend) assert.ok(s.strip.lapBottom <= s.strip.legend.top || s.strip.rows.length === 1, 'clear of the key legend: ' + JSON.stringify(s.strip));
    const small = s.strip;
    await P.size(1280, 720);
    await P.frames();
    await sleep(300);
    s = await P.state();
    assert.ok(s.strip.hidden <= small.hidden, 'no fewer rows on a big screen: ' + JSON.stringify([small, s.strip]));
    if (s.strip.legend) assert.ok(s.strip.lapBottom <= s.strip.legend.top || s.strip.rows.length === 1, '1280x720: clear of the key legend: ' + JSON.stringify(s.strip));
    t.diagnostic('strip 640x360 ' + JSON.stringify(small) + ' 1280x720 ' + JSON.stringify(s.strip));
    // Board at will: the card's board view from the kept reply (no fetch),
    // every row, theirs lit, no … (no rank skipped), the sim held; Fly on.
    const calls = P.calls.length;
    await P.click('lapNamedBoard');
    s = await P.until(async () => { const x = await P.state(); return x.card.up ? x : null; }, 5000, 'Board opens the card');
    assert.equal(s.card.atWill, true);
    // On the ground either is right: landed is 0.5 s down, so a card opened
    // sooner after the touchdown latches too (tools/test_sim_pause_latch.mjs).
    if (s.card.inAir) assert.equal(s.card.latched, true, 'opened in the air: the land-to-start latch');
    t.diagnostic('Board at will: in the air ' + s.card.inAir);
    assert.equal(s.card.paused, true, 'the sim waits');
    assert.equal(s.card.posted, true, 'the board view');
    assert.equal(s.rows.length, 10, JSON.stringify(s.rows));
    assert.equal(s.me.length, 1);
    assert.equal(s.rcList.gaps, 0, 'no … with no rank skipped');
    assert.match(s.place, new RegExp('^#' + rank + ' of 10 · Rig Loop · 65 mm$'));
    assert.equal(P.calls.length, calls, 'no fetch');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return !x.card.up ? x : null; }, 5000, 'Fly on');
    assert.equal(s.card.paused, false);
    await P.size(640, 360);
  } finally { await P.close(); }
});

test('desktop: a builder track\'s finish (a #trk= link, no name) asks, posts and lights the row; a hung post says the board is offline and Fly on still flies', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  const P = await openPage({ mobile: false, w: 640, h: 360 });
  try {
    // A shared track on the Rig: the Rig Loop's first four gates.
    const loop = JSON.parse(readFileSync(join(root, 'tracks', 'rig-loop.json'), 'utf8'));
    const track = { id: 'custom-fnp4gate1', name: 'Desk four', map: 'rig', gates: loop.gates.slice(0, 4), flags: [] };
    const link = trackLink({ origin: P.site, path: '/sim.html', map: 'rig', code: encodeShare(track) }).replace('?', '?quality=low&').slice(P.site.length);
    await P.open('keyboard', false, link);
    await P.until(async () => (await P.state()).track === track.id, 15000, 'on the link\'s track');
    await P.flyTrack(rigWaypoints(track), 4);
    let s = await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 10000, 'the result card');
    assert.equal(s.card.kind, 'custom');
    assert.equal(s.title, 'Desk four');
    await P.type('Desk Pilot');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 15000, 'posted');
    assert.match(s.place, /^#1 of 1 · Desk four · 65 mm$/, s.place);
    assert.equal(s.me.length, 1, 'the row lit: ' + JSON.stringify(s.rows));
    assert.ok(P.calls.includes('POST /api/track/submit'));
    assert.ok(P.pings.some((p) => p.event === 'name'), 'the name ping');
    await P.key('Enter', 'Enter', 13);
    await P.until(async () => !(await P.state()).card.up, 5000, 'Fly on');
    // A fresh visitor on the Rig Loop whose post never comes back.
    P.worker.hang = true;
    await P.open('keyboard');
    await P.flyRig(4);
    await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 10000, 'the result card');
    await P.type('No Signal');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 12000, 'the card gave up on the post');
    assert.match(s.place, /The board is offline\. Your time is kept on this browser and your name is saved\./, s.place);
    assert.equal(s.name, 'No Signal');
    assert.equal(s.card.paused, true);
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return !x.card.up ? x : null; }, 5000, 'Fly on');
    const c1 = s.clock;
    await P.until(async () => (await P.state()).clock > c1, 5000, 'the sim runs again');
    P.worker.hang = false;
  } finally { await P.close(); }
});

test('desktop: a bumpy run says on the lap panel why it is not on the board; the weekly\'s finish asks, posts, lights the row; a taken name set before the finish brings the card back with why', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  const P = await openPage({ mobile: false, w: 640, h: 360 });
  const posts = (call) => P.calls.filter((c) => c === call).length;
  try {
    // A fresh visitor's Rig Loop with eight hard bumps: the board's own check
    // refuses it, so no card, nothing sent, and the lap panel says why.
    await P.open('keyboard');
    await P.flyRig(4, { kicks: await rigKicks(BUILTIN_BOARD_TRACKS.find((b) => b.id === 'rig-loop'), 8) });
    let s = await P.until(async () => { const x = await P.state(); return /NOT ON THE BOARD/.test(x.lap) ? x : null; }, 10000, 'the reason line');
    // Hits, or (slow frames: two samples close in time) a jump: either way
    // the board's own check, said in the lap panel's words.
    assert.match(s.lap, /RESULT [\s\S]*NOT ON THE BOARD · (TOO MANY HARD HITS|A JUMP IN THE FLIGHT)/, s.lap);
    assert.ok(['IMPLAUSIBLE FLIGHT', 'SPEED LIMIT'].includes(s.card.notAsked), s.card.notAsked);
    await sleep(1000);
    s = await P.state();
    assert.equal(s.cards, 0, 'no card');
    assert.equal(posts('POST /api/builtin/submit'), 0, 'nothing sent');
    // The reason line under the result, and the panel's SHARE still the
    // element at its own centre (tools/test_sim_csp.mjs clicks it there), at
    // this size and at the csp test's 960x540.
    for (const [W, H] of [[640, 360], [960, 540], [1280, 720]]) {
      await P.size(W, H);
      await P.frames();
      await sleep(300);
      const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top('lapShare'))`));
      assert.ok(top.found && top.hit, W + 'x' + H + ': SHARE on top at its centre with the reason line: ' + JSON.stringify(top));
    }
    await P.size(640, 360);
    await P.frames();
    // The weekly, as a visitor reaches it: Boards, Fly this week.
    await P.open('keyboard');
    await P.evaluate(`(document.getElementById('menuBoards').click(), true)`);
    await P.until(() => P.evaluate(`!!document.getElementById('boardFly')`), 5000, 'the Boards card');
    await P.evaluate(`(document.getElementById('boardFly').click(), true)`);
    await P.until(async () => /^weekly-/.test((await P.state()).track), 10000, 'on the weekly');
    await P.until(async () => !(await P.state()).card.latched, 10000, 'the latch off once down on the new track');
    const wk = JSON.parse(await P.evaluate(`JSON.stringify(window._sim.findTrack(window._sim.track()))`));
    assert.equal(wk.map, 'rig', 'this week\'s course is on the Rig');
    await P.flyTrack(courseWaypoints(wk), 4);
    s = await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 10000, 'the weekly\'s result card');
    assert.equal(s.card.kind, 'weekly');
    assert.equal(s.card.paused, true);
    await P.type('Week Pilot');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 15000, 'the weekly posted');
    assert.match(s.place, /^#1 of 1 · this week's board$/, s.place);
    assert.equal(s.me.length, 1, 'the row lit: ' + JSON.stringify(s.rows));
    assert.match(s.me[0], /^1 Week Pilot/);
    assert.equal(posts('POST /api/submit'), 1, 'the weekly\'s post');
    assert.ok(P.pings.some((p) => p.event === 'name'), 'the name ping');
    await P.key('Enter', 'Enter', 13);
    await P.until(async () => !(await P.state()).card.up, 5000, 'Fly on');
    // A name another browser holds, set before this visit (Tune or the
    // menu): the post at the finish is refused, and the card asks for another.
    const taken = 'Taken Two';
    await P.worker.env.DB.prepare('INSERT INTO pilot_keys (key, name, token_hash, claimed_ms) VALUES (?, ?, ?, ?)').bind(pilotNameKey(taken), taken, 'e'.repeat(64), 1).run();
    await P.open('keyboard');
    await P.evaluate(`(localStorage.setItem('quadmath_pilotName', ${JSON.stringify(taken)}), true)`);
    await P.open('keyboard', true);
    const before = posts('POST /api/builtin/submit');
    await P.flyRig(4);
    s = await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 15000, 'the card, for the taken name');
    assert.equal(posts('POST /api/builtin/submit'), before + 1, 'posted at the finish, refused');
    assert.equal(s.why, 'Another pilot has that name. Try another.');
    assert.equal(s.field, taken, 'the name in the field');
    assert.equal(s.card.paused, true, 'the sim waits for the answer');
    assert.match(s.lap, /NOT ON THE BOARD · NAME TAKEN BY ANOTHER PILOT/, s.lap);
    await P.evaluate(`(document.getElementById('rcName').value = '', true)`);
    await P.type('Fresh Two');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 15000, 'posted under the new name');
    assert.match(s.place, /^#1 of 1 · Rig Loop · 65 mm$/, s.place);
    assert.match(s.me[0] || '', /^1 Fresh Two/);
    assert.equal(s.name, 'Fresh Two');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return !x.card.up && /ONLINE #1 OF 1/.test(x.lap) ? x : null; }, 5000, 'Fly on, the place on the lap panel');
    assert.doesNotMatch(s.lap, /NOT ON THE BOARD/, 'the reason line gone with the post');
  } finally { await P.close(); }
});

// A flown run's ghost against the board's check, in Node: its steps, its hits.
const ghostFacts = async (body) => {
  const b = JSON.parse(body);
  const smp = b.ghost.samples;
  const steps = smp.slice(1).map((p, i) => p[0] - smp[i][0]).sort((x, y) => x - y);
  const r = await normalizeBuiltinSubmit({ ...b, token: 'x' }, BUILTIN_BOARD_TRACKS);
  return { samples: smp.length, medianStepMs: steps[steps.length >> 1], maxStepMs: steps[steps.length - 1], spikes: flightSpikes(smp, b.frameMm), spikesMax: 3 + Math.floor(17 / 4), check: r.ok ? (r.held ? 'held' : 'ok') : r.reason };
};

test('desktop: the Rig Loop flown armed (the autopilot on the keys\' input poll, wall touches and all) finishes, asks, posts and lights the row', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  // Local only. A pilot that sees the quad a frame late (as a person does)
  // flips in the Crates' slits when frames stall for 200 ms, as SwiftShader's
  // do here and more so on CI's runners; the machine's GPU (FNP_GPU, d3d11 by
  // default, Windows) keeps them even.
  if (process.env.CI) { t.skip('local only: a flown run needs even frames'); return; }
  if (process.env.SIM_CPU_THROTTLE) { t.skip('a flown run needs even frames: not under a CPU throttle'); return; }
  if (process.platform !== 'win32' && !process.env.FNP_GPU) { t.skip('d3d11 is Windows\'s: set FNP_GPU'); return; }
  const P = await openPage({ mobile: false, w: 640, h: 360, gpu: process.env.FNP_GPU || 'd3d11' });
  try {
    await P.open('keyboard');
    const { s: s0, f } = await P.flyRigArmed({ cap: 3 });
    t.diagnostic('armed: ' + JSON.stringify(f));
    let s = await P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 10000, 'the result card after a flown run: ' + JSON.stringify(f) + ' ' + s0.lap);
    assert.equal(s.card.kind, 'builtin');
    await P.type('Flown Lap');
    await P.key('Enter', 'Enter', 13);
    s = await P.until(async () => { const x = await P.state(); return x.card.posted ? x : null; }, 15000, 'posted');
    assert.match(s.place, /^#1 of 1 · Rig Loop · 65 mm$/, s.place);
    assert.match(s.me[0] || '', /^1 Flown Lap/);
    const sent = P.bodies.filter((b) => b.path === '/api/builtin/submit');
    t.diagnostic('ghost: ' + JSON.stringify(await ghostFacts(sent[sent.length - 1].body)));
    await P.evaluate(`(window._sim.setTestStick(null), true)`);
  } finally { await P.close(); }
});

// Ryan's question (2026-11-25): does a run really flown on a slow device post?
// The Rig Loop flown armed by the autopilot on the machine's GPU, Chrome's
// frame rate held to FNP_FPS (e.g. 30,20); a named pilot, so it posts at the
// finish or the lap panel says why not. Local only: FNP_FPS unset skips it.
// Ryan's ruling (2026-11-25): at a steady 23, 24 and 30 fps a clean flown
// run posts. Each frame rate held by Chrome (--fake-vsync-rate) on the
// machine's GPU; a named pilot, so it posts at the finish. Local only, as the
// armed flight above (and FNP_HELD_FPS overrides the rates).
test('desktop: the Rig Loop flown armed at a steady 23, 24 and 30 fps: each clean run posts', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  if (process.env.CI) { t.skip('local only: a flown run needs even frames'); return; }
  if (process.env.SIM_CPU_THROTTLE) { t.skip('a flown run needs even frames: not under a CPU throttle'); return; }
  if (process.platform !== 'win32' && !process.env.FNP_GPU) { t.skip('d3d11 is Windows\'s: set FNP_GPU'); return; }
  for (const fps of (process.env.FNP_HELD_FPS || '23,24,30').split(',').map(Number)) {
    const P = await openPage({ mobile: false, w: 812, h: 375, gpu: process.env.FNP_GPU || 'd3d11', vsync: fps });
    try {
      await P.open('keyboard');
      await P.evaluate(`(localStorage.setItem('quadmath_pilotName', 'Held ${fps}'), true)`);
      await P.open('keyboard', true);
      const { f } = await P.flyRigArmed({ cap: 3 });
      const s = await P.until(async () => { const x = await P.state(); return /ONLINE #|NOT ON THE BOARD/.test(x.lap) ? x : null; }, 15000, fps + ' fps: posted or why not');
      const sent = P.bodies.filter((b) => b.path === '/api/builtin/submit');
      const facts = sent.length ? await ghostFacts(sent[sent.length - 1].body) : null;
      t.diagnostic(fps + ' fps: ' + JSON.stringify({ fps: f.fps, p90: f.p90, touches: f.touches, line: (s.lap.match(/ONLINE #[^\n]*|NOT ON THE BOARD[^\n]*/) || [''])[0], ghost: facts }));
      assert.match(s.lap, /ONLINE #1 OF 1/, fps + ' fps (measured ' + f.fps + '): posted: ' + s.lap);
      assert.ok(facts && facts.check === 'ok' && facts.medianStepMs <= 72, fps + ' fps: the ghost on the sim clock: ' + JSON.stringify(facts));
    } finally { await P.close(); }
  }
});

test('probe: the Rig Loop flown armed at a held frame rate, posted or why not', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (skipChrome(t) || !process.env.FNP_FPS) { t.skip('FNP_FPS unset'); return; }
  const out = [];
  for (const fps of process.env.FNP_FPS.split(',').map(Number)) {
    for (const cap of (process.env.FNP_CAPS || '3,5').split(',').map(Number)) {
      const P = await openPage({ mobile: false, w: 812, h: 375, gpu: process.env.FNP_GPU || 'd3d11', vsync: fps });
      try {
        await P.open('keyboard');
        await P.evaluate(`(localStorage.setItem('quadmath_pilotName', 'Probe ${fps}x${cap}'), true)`);
        await P.open('keyboard', true);
        const { s: s0, f } = await P.flyRigArmed({ cap, mayCrash: true });
        // Crashed, or lost the line (missed gates, no finish): the pilot's, not the board's.
        f.finished = !!(s0.flight && s0.flight.over) && !f.crashed && !f.lost;
        if (f.finished) await P.until(async () => /ONLINE #|NOT ON THE BOARD/.test((await P.state()).lap), 15000, 'posted or why not');
        const s = await P.state();
        const sent = P.bodies.filter((b) => b.path === '/api/builtin/submit');
        const reply = P.replies.filter((r) => r.call === 'POST /api/builtin/submit').at(-1);
        const row = { fps, cap, flight: f, posted: !!reply && reply.status === 200, reply: reply ? reply.status + ' ' + reply.body.slice(0, 80) : null,
          line: (s.lap.match(/ONLINE #[^\n]*|NOT ON THE BOARD[^\n]*/) || [''])[0], notAsked: s.card.notAsked,
          ghost: sent.length ? await ghostFacts(sent[sent.length - 1].body) : null };
        out.push(row);
        t.diagnostic('probe: ' + JSON.stringify(row));
      } finally { await P.close(); }
    }
  }
});

// An unnamed pilot on a phone on its side, Ryan's 751x260: the two things a
// phone pass caught on the named-board build (2026-12-10), each against
// main's behaviour. The name typed in Tune sticks (the field and storage,
// and after a reload); a Rig Sprint finish asks for a name: a clean run,
// one that ends upside down past the line, and a slow one (115 s).
test('phone on its side, 751x260, an unnamed pilot: the name typed in Tune sticks after Close and a reload; a Rig Sprint finish asks for a name, clean, ended flipped, and slow (115 s)', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  const P = await openPage({ mobile: true, w: 751, h: 260 });
  const sprint = JSON.parse(readFileSync(join(root, 'tracks', 'rig-sprint.json'), 'utf8'));
  const flySprint = async (speed, o = {}) => {
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
    await P.until(async () => P.evaluate(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`), 15000, 'on the sprint pad');
    return P.flyTrack(rigWaypoints(sprint), speed, o);
  };
  const asked = async (what) => P.until(async () => { const x = await P.state(); return x.card.up && x.card.asking ? x : null; }, 15000, what + ': the result card asks for a name');
  try {
    // Tune: the name typed, Tune closed; kept, and there after a reload.
    await P.open('touch');
    assert.equal((await P.state()).name, 'PILOT', 'unnamed to start');
    await P.tap('menuBtn');
    await P.until(() => P.evaluate(`document.body.classList.contains('menu-open')`), 5000, 'the menu');
    await P.evaluate(`(document.getElementById('menuTune').click(), true)`);
    await P.until(() => P.evaluate(`document.getElementById('panel').classList.contains('open')`), 5000, 'Tune open: ' + await P.evaluate(`JSON.stringify([...document.querySelectorAll('#startMenu button')].map((e) => [e.id, e.getAttribute('aria-disabled'), Math.round(e.getBoundingClientRect().top)]))`));
    await P.evaluate(`(document.getElementById('pilotName').select(), true)`);
    await P.type('joey');
    await P.evaluate(`(document.getElementById('panelClose').click(), true)`);
    await P.until(() => P.evaluate(`!document.getElementById('panel').classList.contains('open')`), 5000, 'Tune closed');
    let n = JSON.parse(await P.evaluate(`JSON.stringify({ field: document.getElementById('pilotName').value, kept: localStorage.getItem('quadmath_pilotName') })`));
    assert.deepEqual(n, { field: 'joey', kept: 'joey' }, 'the name typed in Tune, kept');
    await P.open('touch', true);
    n = JSON.parse(await P.evaluate(`JSON.stringify({ field: document.getElementById('pilotName').value, kept: localStorage.getItem('quadmath_pilotName') })`));
    assert.deepEqual(n, { field: 'joey', kept: 'joey' }, 'the name there after a reload');
    // An unnamed pilot's sprint finish on its side: the card asks, whatever
    // the run's end. Each on a fresh page (Not now holds for the tab).
    const runs = [['clean', 4, {}], ['ended flipped', 4, { flipEnd: 1.2 }]];
    let total = 0;
    for (const [what, speed, o] of runs) {
      await P.open('touch');
      const f = await flySprint(speed, o);
      total = f.flight.total;
      const s = await asked(what);
      assert.equal(s.land, true, what + ': the short-landscape layout');
      assert.equal(s.title, 'Rig Sprint', what);
      assert.equal(s.card.kind, 'builtin', what);
      assert.equal(s.card.notAsked, '', what + ': its board would take it');
    }
    // A slow run: the path at the speed that takes 115 s.
    await P.open('touch');
    const slow = await flySprint(+(total / 115).toFixed(3));
    const s = await asked('slow');
    assert.ok(/^0?1:[45]\d\.\d\d$|^0?2:0\d\.\d\d$/.test(s.time), 'about 115 s: ' + s.time + ' ' + JSON.stringify(slow.flight && slow.flight.ms));
  } finally { await P.close(); }
});

test('phone, touch, 812x375: a fresh visitor finishes the Rig Loop, names, taps Post, sees their row, 44 px targets, splits on one line; the next finish posts with no card (on its side: the time alone in the toast, Replay and SHARE on the result panel)', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (skipChrome(t)) return;
  const P = await openPage({ mobile: true, w: 812, h: 375 });
  try {
    const r = await nameAndPost(P, { mobile: true, input: 'touch', press: P.tap, name: 'ThumbLap' });
    t.diagnostic('phone: ' + JSON.stringify(r));
    // ThumbLap's storage (name and its key), for a later load as the same pilot.
    const thumbStore = await P.evaluate(`JSON.stringify(Object.assign({}, localStorage))`);
    // The named pilot's strip: none on a phone on its side (that layout's
    // own form comes later); upright at 375 wide, page heights as a real
    // phone's browser leaves them, sticks 112 and 180 (drawn at the size that
    // fits): drawn, clear of the sticks (or down to their own row), Board on
    // top at its centre, in one row with the other buttons.
    await P.until(async () => !(await P.evaluate(`window.__fn.state().toastButtons.length`)), 10000, 'the finish toast gone');
    await sleep(300);
    assert.equal((await P.state()).strip, null, '812x375: no strip');
    for (const px of [112, 180]) {
      await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.max = '180'; z.value = ${px}; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      for (const H of [635, 667, 812]) {
        await P.size(375, H);
        await P.frames();
        await sleep(300);
        const s = await P.state();
        assert.ok(s.strip && s.strip.me === 1, `375x${H} sticks ${px}: the strip, theirs lit: ` + JSON.stringify(s.strip) + ' ' + s.lap);
        assert.ok(s.strip.stickL, 'the sticks shown');
        if (H === 812 && px === 112) assert.equal(s.strip.hidden, 0, 'every row with room: ' + JSON.stringify(s.strip));
        assert.ok(s.strip.port && new Set(s.strip.btnTops).size === 1 && s.strip.btnIn && s.strip.btnH >= 44, `375x${H} sticks ${px}: one row of 44 px buttons inside the panel: ` + JSON.stringify(s.strip));
        assert.ok(s.strip.lapBottom <= s.strip.stickL.top - 8 || s.strip.rows.length === 1, `375x${H} sticks ${px}: clear of the stick: ` + JSON.stringify(s.strip));
        const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top('lapNamedBoard'))`));
        assert.ok(top.found && top.hit, `375x${H} sticks ${px}: Board on top at its centre: ` + JSON.stringify(top));
      }
    }
    await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = 112; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await P.size(812, 375);
    // A refused run on the phone: the reason line, and SHARE still on top at
    // its centre, at each phone size.
    await P.open('touch');
    await P.flyRig(4, { kicks: await rigKicks(BUILTIN_BOARD_TRACKS.find((b) => b.id === 'rig-loop'), 8) });
    await P.until(async () => /NOT ON THE BOARD/.test((await P.state()).lap), 10000, 'the reason line on the phone');
    for (const [W, H] of [[812, 375], [667, 375], [375, 812]]) {
      await P.size(W, H);
      await P.frames();
      await sleep(300);
      // On its side (the short-landscape layout) SHARE is on the result
      // panel, where the first-flight card and NEW PACK's words also go.
      const land = JSON.parse(await P.evaluate(`JSON.stringify({ land: document.body.classList.contains('land-touch'),
        ff: ((e) => e.classList.contains('show') && getComputedStyle(e).visibility === 'visible')(document.getElementById('firstFlight')) })`));
      assert.equal(land.land, H <= 500, W + 'x' + H + ': the short-landscape layout on its side only');
      if (land.land) assert.equal(land.ff, false, W + 'x' + H + ': the first-flight card gives way to the result panel');
      const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top('lapShare'))`));
      assert.ok(top.found && top.hit, W + 'x' + H + ': SHARE on top at its centre with the reason line: ' + JSON.stringify(top));
    }
    assert.equal((await P.state()).strip, null, 'a refused run: no strip (not the earlier run\'s rows)');
    // Touch on, the key legend faded out (still laid out, opacity 0, over
    // the panel's column): the strip keeps every row at 375x812 with 112 px
    // sticks. Eight more pilots round ThumbLap's time (a board of 9), then a clean run.
    await P.size(812, 375);
    for (const [i, d] of [-5000, -4000, -3000, -2000, -1000, 3000, 4000, 5000].entries()) {
      await P.worker.env.DB.prepare('INSERT INTO track_scores (board, class, name_key, name, time_ms, submitted_ms) SELECT board, class, ?, ?, time_ms + ?, submitted_ms FROM track_scores WHERE name = ?')
        .bind('thumbseed' + i, 'Seed' + i, d, 'ThumbLap').run();
    }
    await P.evaluate(`(Object.entries(JSON.parse(${JSON.stringify(thumbStore)})).forEach(([k, v]) => localStorage.setItem(k, v)), true)`);
    await P.open('touch', true);
    await P.flyRig(4);
    await P.until(async () => /#\d+ OF 9 · NEXT Seed\d \+\d/.test((await P.state()).lapText), 15000, 'the place among 9 (on its side, the one line)');
    await P.until(async () => !(await P.evaluate(`window.__fn.state().toastButtons.length`)), 10000, 'the finish toast gone');
    // 375x812 and 375x667: at 667 the faded legend (415 px from 16 px over
    // the bottom) starts above the panel's foot, the case that cut the strip
    // to YOU; at 812 it starts below it.
    for (const H of [812, 667]) {
      await P.size(375, H);
      await P.frames();
      await sleep(300);
      await P.until(async () => (await P.state()).strip, 10000, 'the strip at 375x' + H);
      const lg = JSON.parse(await P.evaluate(`JSON.stringify((() => { const l = document.getElementById('legend'), b = l.getBoundingClientRect(), p = document.getElementById('osdLap').getBoundingClientRect();
        return { touch: document.body.classList.contains('touch-on'), opacity: getComputedStyle(l).opacity, h: Math.round(b.height), over: b.top < p.bottom && b.left < p.right && b.right > p.left,
          legend: [b.left, b.top, b.right, b.bottom].map(Math.round), panel: [p.left, p.top, p.right, p.bottom].map(Math.round) }; })())`));
      assert.ok(lg.touch && lg.opacity === '0' && lg.h > 0, 'the legend faded, still laid out: ' + JSON.stringify(lg));
      if (H === 667) assert.ok(lg.over, '375x667: the faded legend sits under the panel (the case): ' + JSON.stringify(lg));
      const fs = (await P.state()).strip;
      assert.equal(fs.hidden, 0, `375x${H}: every row, the faded legend no limit: ` + JSON.stringify([fs, lg]));
      assert.ok(fs.rows.length >= 6 && fs.rows.some((r) => /···/.test(r)), 'top 3, ···, the rows beside theirs: ' + JSON.stringify(fs.rows));
      assert.ok(fs.lapBottom <= fs.stickL.top - 8, `375x${H}: clear of the stick: ` + JSON.stringify(fs));
    }
    // The upright phone's panel (body.port-hud) stands on THR FLT TWR and grows
    // up: every row at both stick sizes, the panel's top under row 3 and the
    // toast line; a 480 px screen gives up the top 3, never the rows beside
    // theirs; the buttons stay.
    for (const px of [112, 168]) {
      await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = ${px}; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      for (const [W, H] of [[360, 677], [375, 553], [390, 664], [320, 568], [320, 480]]) {
        await P.size(W, H);
        await P.frames();
        await sleep(300);
        const n = (await P.state()).strip, at = `${W}x${H} sticks ${px}: `;
        assert.ok(n && n.port && n.me === 1, at + 'the rows, theirs lit: ' + JSON.stringify(n));
        if (H > 480) assert.equal(n.hidden, 0, at + 'every row: ' + JSON.stringify(n));
        else assert.deepEqual(n.rows.map((r) => r.slice(0, 1)), ['·', '5', '6', '7'], at + 'the top 3 gone first, the rows beside theirs kept: ' + JSON.stringify(n));
        assert.ok(n.lapTop >= n.under + 30, at + 'the panel under the toast line: ' + JSON.stringify(n));
        assert.ok(n.lapBottom <= n.stickL.top - 8, at + 'clear of the stick: ' + JSON.stringify(n));
        assert.ok(new Set(n.btnTops).size === 1 && n.btnTops.length === 3 && n.btnIn && n.btnH >= 44, at + 'one row of 44 px buttons inside the panel: ' + JSON.stringify(n));
        t.diagnostic(at + JSON.stringify(n));
      }
    }
    await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = 112; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    // On its side after a sprint: one line in place of ONLINE #k OF N, and it
    // is Board. First on the board, then a place among 9 (NEXT, the row above).
    await P.size(812, 375);
    const sprint = JSON.parse(readFileSync(join(root, 'tracks', 'rig-sprint.json'), 'utf8'));
    const flySprint = async () => {
      await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
      await P.until(async () => P.evaluate(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`), 15000, 'on the sprint pad');
      await P.flyTrack(rigWaypoints(sprint), 4);
    };
    const nbLine = async () => JSON.parse(await P.evaluate(`JSON.stringify((() => { const b = document.querySelector('#osdLap .nb-line'); if (!b) return null;
      const r = b.getBoundingClientRect(), p = document.getElementById('osdLap').getBoundingClientRect(), n = b.querySelector('.nb-ln');
      return { text: b.textContent, h: Math.round(r.height), inside: r.left >= p.left - 1 && r.right <= p.right + 1, cut: !!n && n.scrollWidth > n.clientWidth,
        res: document.body.classList.contains('land-res'), online: /ONLINE #/.test(document.getElementById('osdLap').innerText), strip: !!document.querySelector('#osdLap .nb-strip') }; })())`));
    await flySprint();
    // On its side the finish toast is plain text: while it is up, no line.
    if (await P.evaluate(`document.getElementById('toast').style.opacity === '1'`)) assert.equal(await nbLine(), null, 'no line under the finish toast');
    await P.until(async () => P.evaluate(`document.getElementById('toast').style.opacity !== '1'`), 10000, 'the finish toast gone');
    let ln = await P.until(async () => { const x = await nbLine(); return x ? x : null; }, 10000, 'the one line');
    assert.equal(ln.text, '#1 OF 1 · FIRST ON THE BOARD');
    assert.ok(ln.res && !ln.online && !ln.strip, 'in place of ONLINE, no strip: ' + JSON.stringify(ln));
    for (const [i, d] of [-5000, -4000, -3000, -2000, -1000, 3000, 4000, 5000].entries()) {
      await P.worker.env.DB.prepare('INSERT INTO track_scores (board, class, name_key, name, time_ms, submitted_ms) SELECT board, class, ?, ?, time_ms + ?, submitted_ms FROM track_scores WHERE name = ? AND track_id = ?')
        .bind('sprintseed' + i, 'Seed' + i, d, 'ThumbLap', 'rig-sprint').run();
    }
    await flySprint();
    // On its side the finish toast is plain text: while it is up, no line.
    if (await P.evaluate(`document.getElementById('toast').style.opacity === '1'`)) assert.equal(await nbLine(), null, 'no line under the finish toast');
    await P.until(async () => P.evaluate(`document.getElementById('toast').style.opacity !== '1'`), 10000, 'the finish toast gone');
    ln = await P.until(async () => { const x = await nbLine(); return x && / OF 9 /.test(x.text) ? x : null; }, 15000, 'the line among 9');
    assert.match(ln.text, /^#[1-6] OF 9 · (NEXT Seed\d \+\d+\.\d\d|LEAD \d+\.\d\d)$/, 'its place, the row above and the gap (a faster run may climb): ' + JSON.stringify(ln));
    // One line at each landscape phone size and stick size, inside the
    // panel, a 30 px button, Board on top at its centre.
    for (const px of [72, 112, 168]) {
      await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = ${px}; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      for (const [W, H] of [[812, 375], [667, 375], [751, 260]]) {
        await P.size(W, H);
        await P.frames();
        await sleep(300);
        ln = await nbLine();
        assert.ok(ln && ln.h <= 32 && ln.inside, `${W}x${H} sticks ${px}: one line inside the panel: ` + JSON.stringify(ln));
        const top = JSON.parse(await P.evaluate(`JSON.stringify(window.__fn.top('lapNamedBoard'))`));
        assert.ok(top.found && top.hit, `${W}x${H} sticks ${px}: Board on top at its centre: ` + JSON.stringify(top));
      }
    }
    await P.evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = 112; z.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await P.size(812, 375);
    await P.frames();
    await P.tap('lapNamedBoard');
    let c = await P.until(async () => { const x = await P.state(); return x.card.up ? x : null; }, 5000, 'Board opens the card');
    assert.equal(c.card.atWill, true);
    assert.equal(c.rows.length, 9);
    if (c.card.inAir) assert.equal(c.card.latched, true, 'opened in the air: the land-to-start latch');
    await P.key('Enter', 'Enter', 13);
    await P.until(async () => !(await P.state()).card.up, 5000, 'Fly on');
  } finally { await P.close(); }
});
