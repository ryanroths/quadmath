// Builds the Trick Trainer's rep pack (sim-trick-trainer.js) from the pilot's
// own saved flights: a few good ones of each trick, 6 s before the call to
// 1.5 s after. Beside them, how far apart all his good ones are in each
// measure, for the trainer's tip. For the pilot's computer only: it reads the private folder
// (tools/private_files.mjs) and will not write inside the repo.
//
//   node tools/build_rep_pack.mjs [--out <file>] [flight files]
//
// Without files, every one in the private folder's flights. A flight is good
// enough when the detector calls the trick, nothing is touched, it stays armed
// with no pause, and no other trick was called just before. A Trick Lab rep
// also has to be one the pilot marked good, of the trick it was flown as.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, unpackF32 } from '../sim-trick-log.js';
import { LESSONS, PACK_HZ, PACK_KIND, PACK_V, packClip } from '../sim-trick-trainer.js';
import { byObject, rangesOf } from '../sim-trick-tip.js';
import { trickName } from '../sim-tricks.js';
import { mapOf } from './replay_trick_log.mjs';
import { judgeLog, readFlight } from './replay_trick_judge.mjs';
import { outsideRepo, PRIVATE_DIR } from './private_files.mjs';

const EACH = 3;                       // clips kept of a trick
const BEFORE = 6, AFTER = 1.5, SHORT = 2, APART = 3.5; // seconds: SHORT, the least before the call
const N = COLS.length, col = (n) => COLS.indexOf(n), K = ['wx', 'wy', 'wz', 'qx', 'qy', 'qz', 'qw', 'sr', 'sp', 'sy', 'throttle'].map(col);
const DT = col('dtUs'), ARMED = col('armed'), FLAGS = col('flags'), CAM = col('camDeg');

// Row k of a log (an index into its samples) as a pack has it. A log keeps the
// position in the scene's frame and the attitude in the core's: this one turns
// (sim-core-adapter.js toScene).
export function packRow(d, k) {
  const v = K.map((c) => d[k + c]), [x, y, z] = v.slice(3, 6);
  v[3] = 0 - y; v[4] = z; v[5] = 0 - x;
  return v;
}

// Every usable clip in one rep or run log. map: mapOf's.
export function clipsOf(log, map) {
  if (!map.same || (log.good === false)) return [];
  const { calls } = judgeLog(log, map, []), d = unpackF32(log.data), out = [], step = Math.round(1e6 / PACK_HZ / 4000);
  const t = new Float64Array(log.n);
  for (let i = 0, s = 0; i < log.n; i++) t[i] = s += d[i * N + DT] / 1e6;
  calls.forEach((c, k) => {
    if (log.trick && c.name !== log.trick && trickName(c.id) !== log.trick) return;
    const before = calls.filter((o, j) => j < k && o.at < c.at - 0.05).pop();
    if (before && c.at - before.at < APART) return;
    const from = Math.max(c.at - BEFORE, before ? before.at + 0.2 : 0);
    let a = t.findIndex((x) => x >= c.at), b = a;
    if (a < 0) return;
    const ok = (i) => d[i * N + ARMED] > 0.5 && !(d[i * N + FLAGS] > 0) && Math.abs(d[i * N + DT] - 4000) < 2;
    while (a > 0 && t[a - 1] >= from && ok(a - 1)) a--;
    while (b < log.n - 1 && t[b + 1] <= c.at + AFTER && ok(b + 1)) b++;
    if (!ok(a) || c.at - t[a] < SHORT) return;
    const rows = [];
    for (let i = a; i <= b; i += step) rows.push(packRow(d, i * N));
    const l = LESSONS.find((x) => x.id === c.id && x.map === log.map), on = !!l && byTarget(rows[Math.min(rows.length - 1, Math.round((c.at - t[a]) * PACK_HZ))], l.target[0], log.ws);
    out.push({ rank: (on ? 0 : 4) + (l && !startSide(rows[0], l, log.ws) ? 0.5 : 0) + (log.trick ? 0 : 1) + (t[b] - c.at < 1 ? 2 : 0), on, clip: packClip({ trick: c.id, map: log.map, geo: map.geo, at: log.at, call: +(c.at - t[a]).toFixed(3), camDeg: d[a * N + CAM], quad: log.quad }, rows) });
  });
  return out;
}
// By the lesson's own object as it was called?
function byTarget(r, b, ws) {
  const x = -r[2] / ws, y = -r[0] / ws, near = 1.2;
  return x > b[0] - near && x < b[3] + near && y > b[1] - near && y < b[4] + near;
}

// Begun on the side of the object the lesson starts on?
function startSide(r, l, ws) {
  const b = l.target[0], cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2;
  return (-r[2] / ws - cx) * (l.spot[0] - cx) + (-r[0] / ws - cy) * (l.spot[1] - cy) > 0;
}

// Every good rep in one log, measured (the judge's numbers as it was called).
// at: by the object the lesson faces.
export function goodOf(log, map) {
  if (!map.same || log.good === false) return [];
  const { by } = judgeLog(log, map), out = [];
  for (const id in by) {
    if (log.trick && log.trick !== trickName(id)) continue;
    const l = LESSONS.find((x) => x.id === id);
    for (const { called, fail, x } of by[id].tries) {
      if (!called || fail.length || !x) continue;
      out.push({ trick: id, x, at: l.map === log.map && byObject(x, l.target[0]) });
    }
  }
  return out;
}

export function makePack(found, made, reps = []) {
  const by = {};
  for (const f of found) (by[f.clip.trick] ||= []).push(f);
  const good = {};
  for (const l of LESSONS) good[l.id] = rangesOf(reps.filter((r) => r.trick === l.id));
  return { kind: PACK_KIND, v: PACK_V, made, good, clips: Object.keys(by).sort().flatMap((k) => by[k].sort((a, b) => a.rank - b.rank || b.clip.call - a.clip.call).slice(0, EACH).map((f) => f.clip)) };
}

async function main(args) {
  const o = args.indexOf('--out'), out = outsideRepo(resolve(o >= 0 ? args.splice(o, 2)[1] : join(PRIVATE_DIR, 'rep-pack', 'quadmath-rep-pack.json')));
  const dir = join(PRIVATE_DIR, 'flights'), maps = new Map(), found = [], reps = [], seen = new Set();
  for (const f of args.length ? args : readdirSync(dir).sort().map((n) => join(dir, n))) {
    const file = readFlight(f);
    for (const r of file.reps || [file]) {
      const id = r.at + r.map + r.n;
      if (seen.has(id) || (file.reps && !r.good)) continue;
      seen.add(id);
      if (!maps.has(r.key)) maps.set(r.key, await mapOf(r));
      found.push(...clipsOf(r, maps.get(r.key)));
      reps.push(...goodOf(r, maps.get(r.key)));
    }
  }
  const pack = makePack(found, new Date().toISOString().slice(0, 10), reps), text = JSON.stringify(pack);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  for (const l of LESSONS) console.log(`${l.id}: ${found.filter((f) => f.clip.trick === l.id).length} usable, ${found.filter((f) => f.clip.trick === l.id && f.on).length} by the lesson's object; ${reps.filter((r) => r.trick === l.id).length} measured, ${reps.filter((r) => r.trick === l.id && r.at).length} there`);
  console.log(`${pack.clips.length} clips of ${new Set(pack.clips.map((c) => c.trick)).size} tricks, ${(text.length / 1e6).toFixed(1)} MB: ${out}`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
