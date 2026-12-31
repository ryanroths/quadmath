// Cuts moments of a saved trick log (sim-trick-log.js: Trick debug's SAVE
// TRICK LOG) into the clips tools/test_sim_tricks_acro.mjs flies again: the
// samples the detector was given, as they were, and the map's boxes near the
// path, so a later map edit changes nothing.
//
//   node tools/cut_trick_clips.mjs <out.json.gz> <log.json>:<name>:<from>:<to> [...]
//
// out: outside the repo (tools/private_files.mjs), which takes no flight data.
// from, to: seconds of the run (the debug panel's and replay_trick_log.mjs's).
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { outsideRepo } from './private_files.mjs';
import { mapOf } from './replay_trick_log.mjs';
import { COLS, packF32, unpackF32 } from '../sim-trick-log.js';

const REACH_M = 12;   // boxes kept: this near the path, level
const [out, ...jobs] = process.argv.slice(2);
const N = COLS.length, clips = [];
for (const job of jobs) {
  const m = job.match(/^(.*):([^:]+):([\d.]+):([\d.]+)$/);
  if (!m) throw new Error('not <log.json>:<name>:<from>:<to>: ' + job);
  const [, file, name, from, to] = m;
  const log = JSON.parse(readFileSync(file, 'utf8'));
  const map = await mapOf(log);
  if (!map.same) throw new Error(file + ': the map has changed since');
  const data = unpackF32(log.data);
  let t = 0, a = -1, b = -1;
  for (let i = log.events.find((e) => e.f === 'beginRun').i; i < log.n; i++) {
    t += data[i * N] / 1e6;
    if (a < 0 && t >= +from) a = i;
    if (t <= +to) b = i + 1;
  }
  const rows = data.slice(a * N, b * N), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < b - a; i++) [8, 10].forEach((c, k) => { lo[k] = Math.min(lo[k], rows[i * N + c]); hi[k] = Math.max(hi[k], rows[i * N + c]); });
  const r = REACH_M * log.ws;
  const boxes = map.colliders
    .filter((c) => c.max.x >= lo[0] - r && c.min.x <= hi[0] + r && c.max.z >= lo[1] - r && c.min.z <= hi[1] + r)
    .map((c) => [c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z].map((v) => Math.round(v * 1e4) / 1e4));
  clips.push({ name, map: log.map, from: +from, to: +to, ws: log.ws, frameW: log.frameW, n: b - a, cols: log.cols, boxes, data: packF32(rows) });
  console.log(name, b - a, 'samples', boxes.length, 'boxes');
}
writeFileSync(outsideRepo(out), gzipSync(JSON.stringify({ kind: 'quadmath-trick-clips', v: 1, clips }), { level: 9 }));
