// The trick detector's scoreboard: flies Trick Lab files (sim-trick-lab.js,
// ?tricklab=1) through this tree's detector and prints, for each trick, its
// good reps, how many were called right, called wrong (as what) and missed,
// and which reps of other tricks it was called on.
//
//   node tools/replay_trick_lab.mjs <file.json> [more files] [--reps]
//
// --reps: every rep's calls too. Bad reps are counted, never scored. A file is
// read, never changed.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createTricks, takeWaiting, trickName, TRICK_BY_ID } from '../sim-tricks.js';
import { COLS, replayLog } from '../sim-trick-log.js';
import { LAB_KIND, LAB_V } from '../sim-trick-lab.js';
import { mapOf } from './replay_trick_log.mjs';

// Called along the way to a trick, so never a wrong name for one.
const PASSING = ['Building Dive', 'Proximity'];

// The names called in a rep, in order; what still waits for its call at the
// rep's end is called too.
export function callsOf(rep, map) {
  let t = 0;
  const tricks = createTricks({ document: null, storage: null, muted: () => true, now: () => t, runs: true });
  tricks.setActive(true, rep.map);
  tricks.setAcroFlight(true);
  const det = tricks.detector(), names = [];
  const add = (id) => { if (TRICK_BY_ID[id]) names.push(trickName(id, det.lastDir, det.lastLoops)); };
  // A crash or a disarm calls what is waiting: taken here first, one by one,
  // while the detector still holds each one's direction.
  const drain = () => { for (let id = takeWaiting(det); id; id = takeWaiting(det)) add(id); };
  for (const f of ['noteCrash', 'noteDisarm', 'step']) {
    const was = tricks[f];
    tricks[f] = (...a) => { if (f !== 'step' || (det.armedPrev && !a[0].armed)) drain(); return was.apply(tricks, a); };
  }
  replayLog(rep, tricks, map, (s, dt, ev) => { t += dt; if (ev) add(ev); });
  drain();
  return names;
}

// right: called by its name, whatever else was. wrong: only other names.
export function verdict(rep, calls) {
  if (calls.includes(rep.trick)) return 'right';
  return calls.some((c) => !PASSING.includes(c)) ? 'wrong' : 'missed';
}

// reps: [{ trick, good, calls }]. A row a trick, in the order flown.
export function scoreboard(reps) {
  const rows = new Map();
  const row = (name) => {
    if (!rows.has(name)) rows.set(name, { trick: name, reps: 0, right: 0, wrong: 0, as: {}, missed: 0, bad: 0, firedOn: {} });
    return rows.get(name);
  };
  for (const r of reps) {
    const w = row(r.trick);
    if (!r.good) { w.bad++; continue; }
    const v = verdict(r, r.calls);
    w.reps++;
    w[v]++;
    if (v === 'wrong') { const as = r.calls.filter((c) => !PASSING.includes(c)).join(' + '); w.as[as] = (w.as[as] || 0) + 1; }
  }
  for (const r of reps) {
    if (!r.good) continue;
    for (const c of new Set(r.calls)) if (c !== r.trick && rows.has(c)) rows.get(c).firedOn[r.trick] = (rows.get(c).firedOn[r.trick] || 0) + 1;
  }
  return [...rows.values()];
}

const tally = (o) => Object.entries(o).map(([k, n]) => n + ' ' + k).join(', ');

async function main(args) {
  const files = args.filter((a) => !a.startsWith('--')), all = args.includes('--reps');
  if (!files.length) { console.log('node tools/replay_trick_lab.mjs <file.json> [more files] [--reps]'); process.exitCode = 1; return; }
  const reps = [], maps = new Map(), changed = new Set(), seen = new Set();
  for (const f of files) {
    const lab = JSON.parse(readFileSync(f, 'utf8'));
    if (lab.kind !== LAB_KIND || lab.v !== LAB_V) { console.log(f + ': not a Trick Lab file this tool reads'); process.exitCode = 1; continue; }
    for (const r of lab.reps) {
      // A later save of the same sitting holds the earlier reps too.
      const id = r.at + r.trick + r.data;
      if (seen.has(id)) continue;
      seen.add(id);
      if (r.cols.join() !== COLS.join()) throw new Error(f + ': its samples have other columns');
      if (!maps.has(r.key)) maps.set(r.key, await mapOf(r));
      const map = maps.get(r.key);
      if (!map.same) changed.add(r.map);
      const calls = callsOf(r, map);
      reps.push({ trick: r.trick, good: r.good, calls });
      if (all) console.log(`${r.trick}, ${r.good ? verdict(r, calls) : 'bad rep'}, ${r.map}, ${(r.n * 0.004).toFixed(1)} s: ${calls.join(' + ') || 'nothing'}`);
    }
  }
  for (const m of changed) console.log(`${m} has changed since these reps were flown: object tricks may differ`);
  for (const w of scoreboard(reps)) {
    console.log(`\n${w.trick}: ${w.reps} reps${w.bad ? ` (and ${w.bad} bad)` : ''}\n  right ${w.right}, wrong ${w.wrong}${w.wrong ? ` (${tally(w.as)})` : ''}, missed ${w.missed}`);
    if (Object.keys(w.firedOn).length) console.log(`  also called on other tricks' reps: ${tally(w.firedOn)}`);
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
