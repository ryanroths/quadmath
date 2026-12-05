// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Playground's race loop and sprint (dev only until the map's public
// release): the track files and their pace ghosts, from
// tools/playground/line.json (python tools/playground/tracks.py writes it:
// the gates in track-file form and the flown line's points, metres).
//
//   node tools/build_playground_tracks.mjs           (prints what it would write)
//   node tools/build_playground_tracks.mjs --write   (writes tracks/playground-{loop,sprint}.json and ghosts/)
//   node tools/build_playground_tracks.mjs --check   (exit 1 when a file is stale)
//
// The sprint is the loop's first gates from the loop's pad (sim-tracks.js
// BUILTIN_SPRINTS). The 28 in frames are square gates (sim-tracks.js
// normalizeGate, squareCrossing); the flat dive gate is passed going down.
// A race on a named track is one pass, gate 0 to the last gate (sim-tracks.js
// isLineTrackId, afterLinePass), so each pace ghost flies the line once:
// from gate 0 along the line itself (its vias, so the loop's dives down
// through the dive gate) to the track's last gate, at a steady speed, 8 Hz,
// banked and pitched as tools/build_depot_loop.mjs's. Its time is line.json's
// pace_ms: 1.7 x the owner's flown time (tools/playground/tracks.py
// FLOWN_S, PACE_FACTOR), a beginner's pace.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHYSICS_VER } from '../sim-whoop.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const WS = 3.5;
export const PLAYGROUND_LINE_FILE = join(root, 'tools', 'playground', 'line.json');

export function playgroundLine() {
  return JSON.parse(readFileSync(PLAYGROUND_LINE_FILE, 'utf8'));
}

// The two tracks, as their files hold them.
export function playgroundTracks(line) {
  const d = line || playgroundLine();
  const start = { x: d.start[0], y: d.start[1], z: d.start[2] };
  const track = (id, name, gates) => ({ id, map: 'playground', name, class: 'whoop', start, gates, flags: [] });
  return {
    loop: track(d.loop.id, d.loop.name, d.gates),
    sprint: track(d.sprint.id, d.sprint.name, d.gates.slice(0, d.sprint.gates)),
  };
}

// A track file as the others are written: one gate a line.
export function trackJson(t) {
  const one = (o) => JSON.stringify(o).replace(/,"/g, ', "').replace(/":/g, '": ').replace(/^\{/, '{ ').replace(/\}$/, ' }');
  return [
    '{',
    `  "id": "${t.id}",`,
    `  "map": "${t.map}",`,
    `  "name": "${t.name}",`,
    `  "class": "${t.class}",`,
    `  "start": ${one(t.start)},`,
    '  "gates": [',
    t.gates.map((g) => '    ' + one(g)).join(',\n'),
    '  ],',
    '  "flags": []',
    '}',
    '',
  ].join('\n');
}

// tracks.py's catmull() through the points (metres), n a segment, the ends held.
function spline(pts, n) {
  const m = pts.length;
  const P = (i) => pts[Math.max(0, Math.min(m - 1, i))];
  const out = [];
  for (let i = 0; i < m - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < n; s++) {
      const t = s / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
        + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(pts[m - 1].slice());
  return out;
}

const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qAxis = (axis, ang) => [axis[0] * Math.sin(ang / 2), axis[1] * Math.sin(ang / 2), axis[2] * Math.sin(ang / 2), Math.cos(ang / 2)];

// A pace ghost along the line from gate 0, once, to the track's last gate
// ('sprint': A3; 'loop': H3), in line.json's pace_ms. The last sample is the
// last gate's centre.
export function playgroundGhost(kind, line) {
  const d = line || playgroundLine();
  const sprint = kind === 'sprint';
  const way = d.way, at = d.at;
  const last = sprint ? d.sprint.gates - 1 : at.length - 1;
  const P = spline(way.slice(at[0], at[last] + 1), d.n_spl);
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const L = S[S.length - 1];
  const T = d.pace_ms[kind] / 1000, hz = 8, v = L / T, speed = v * WS;
  const pos = (s) => {
    const u = Math.max(0, Math.min(L, s));
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= u) lo = mid; else hi = mid; }
    const f = S[hi] > S[lo] ? (u - S[lo]) / (S[hi] - S[lo]) : 0;
    return P[lo].map((c, k) => c + (P[hi][k] - c) * f);
  };
  const heading = (s) => { const a = pos(s - 0.05), b = pos(s + 0.05); return Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])); };
  const samples = [];
  const r2 = (x) => Math.round(x * 100) / 100 + 0, r3 = (x) => Math.round(x * 1000) / 1000 + 0;
  const sample = (t) => {
    const s = t * v, p = pos(s);
    let dyaw = heading(s + 0.3) - heading(s - 0.3);
    while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
    while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
    const omega = dyaw / (0.6 / v);
    const bank = Math.max(-1.1, Math.min(1.1, Math.atan(omega * speed / 9.81)));
    const pitch = -0.35 - 0.1 * Math.abs(bank);
    const q = qMul(qAxis([0, 1, 0], heading(s)), qMul(qAxis([0, 0, 1], bank), qAxis([1, 0, 0], pitch)));
    samples.push([Math.round(t * 1000), r2(p[0] * WS), r2(p[1] * WS), r2(p[2] * WS), r3(q[0]), r3(q[1]), r3(q[2]), r3(q[3])]);
  };
  let t = 0;
  for (; t <= T + 1e-9; t += 1 / hz) sample(t);
  if (Math.round((t - 1 / hz) * 1000) < Math.round(T * 1000)) sample(T);
  const id = sprint ? d.sprint.id : d.loop.id;
  return { v: 1, phys: PHYSICS_VER, track: id, name: 'PACE BOT', lapTime: Math.round(T * 1000), samples };
}

// Every file this writes, path from the repo root and its text.
export function playgroundFiles(line) {
  const d = line || playgroundLine();
  const { loop, sprint } = playgroundTracks(d);
  return [
    ['tracks/' + loop.id + '.json', trackJson(loop)],
    ['tracks/' + sprint.id + '.json', trackJson(sprint)],
    ['ghosts/' + loop.id + '.json', JSON.stringify(playgroundGhost('loop', d))],
    ['ghosts/' + sprint.id + '.json', JSON.stringify(playgroundGhost('sprint', d))],
  ];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = playgroundFiles();
  if (process.argv.includes('--write')) {
    for (const [rel, text] of files) {
      writeFileSync(join(root, rel), text);
      console.log('wrote ' + rel + ' (' + text.length + ' bytes)');
    }
  } else if (process.argv.includes('--check')) {
    let stale = 0;
    for (const [rel, text] of files) {
      let have = null;
      try { have = readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n'); } catch { /* missing */ }
      if (have !== text) { console.error(rel + ' is stale: node tools/build_playground_tracks.mjs --write'); stale++; }
    }
    if (stale) process.exit(1);
    console.log('the Playground track files and ghosts are current');
  } else {
    for (const [rel, text] of files) console.log(rel + ': ' + text.length + ' bytes');
  }
}
