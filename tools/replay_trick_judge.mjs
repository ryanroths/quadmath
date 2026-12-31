// Flies saved Trick Lab reps or trick logs through the Trick Trainer's judge
// (sim-trick-judge.js) and prints, for each of its tricks, every try it saw,
// what it would have said and what the detector called.
//
//   node tools/replay_trick_judge.mjs <file.json> [more files] [--all]
//
// A Trick Lab rep is judged as the trick it was flown as; a trick log, or any
// rep with --all, as each of the judge's tricks. A file is read, never changed.
// --check: only where the judge and the detector disagree (disagree, below).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createTricks, takeWaiting, trickName, TRICK_BY_ID } from '../sim-tricks.js';
import { replayLog } from '../sim-trick-log.js';
import { createJudge, JUDGED } from '../sim-trick-judge.js';
import { mapOf } from './replay_trick_log.mjs';

// One log or rep through a judge for each id: { calls (at: seconds into the file), by: { id: { tries, said } } }.
export function judgeLog(log, map, ids = Object.keys(JUDGED)) {
  let t = 0, waiting = [];
  const tricks = createTricks({ document: null, storage: null, muted: () => true, now: () => t, runs: true });
  tricks.setActive(true, log.map);
  tricks.setAcroFlight(true);
  const det = tricks.detector(), calls = [], by = {};
  const judges = ids.map((id) => {
    const out = by[id] = { tries: [], said: [] };
    const j = createJudge({ onTry: (a) => out.tries.push({ a: a.ta ?? 0, up: a.upT, end: a.end, endT: a.endT, fail: a.fail || [], x: a.x || null, shape: !!a.shape, near: !!a.near, cut: !!a.cut, called: !!a.called, other: a.other || '', said: a.said || '' }) });
    j.pick(id);
    return { j, out };
  });
  const add = (id) => {
    if (!TRICK_BY_ID[id]) return;
    const c = { id, name: trickName(id, det.lastDir, det.lastLoops), t: det.lg.inp ? det.lg.inp.t : 0, at: t };
    waiting.push(c); calls.push(c);
  };
  const drain = () => { for (let id = takeWaiting(det); id; id = takeWaiting(det)) add(id); };
  const feed = () => {
    for (const { j, out } of judges) { const e = j.step(det.lg, waiting); if (e) out.said.push({ t: det.lg.inp.t, ...e }); }
    waiting = [];
  };
  const over = (why) => { for (const { j, out } of judges) { const e = j.end(why); if (e) out.said.push({ t: det.lg.inp ? det.lg.inp.t : 0, ...e }); } };
  for (const f of ['noteCrash', 'noteDisarm', 'step']) {
    const was = tricks[f];
    tricks[f] = (...a) => {
      if (f !== 'step' || (det.armedPrev && !a[0].armed)) drain();
      if (f !== 'step') over(f === 'noteCrash' ? 'crash' : 'disarm');
      return was.apply(tricks, a);
    };
  }
  replayLog(log, tricks, map, (s, dt, ev) => { t += dt; if (ev) add(ev); feed(); });
  drain(); over('disarm');
  return { calls, by, seconds: t };
}

// Where the two part: a call the judge failed or never saw as a try, or a try
// it passed with no call (or a bigger trick's) for it.
export function disagree(got) {
  const out = [];
  for (const id in got.by) {
    const T = got.by[id].tries, calls = got.calls.filter((c) => c.id === id).length, mine = T.filter((t) => t.called);
    if (mine.length !== calls) out.push(`${id}: ${calls} calls, ${mine.length} of them tries`);
    for (const t of mine) if (t.fail.length) out.push(`${id} at ${t.a.toFixed(1)} s: called, and failed ${t.fail.join(' ')}`);
    for (const t of T) if (!t.called && !t.other && !t.cut && t.end === 'pass' && !t.fail.length) out.push(`${id} at ${t.a.toFixed(1)} s: passed, and not called`);
  }
  return out;
}

export function readFlight(f) {
  const b = readFileSync(f);
  return JSON.parse((f.endsWith('.gz') ? gunzipSync(b) : b).toString());
}

async function main(args) {
  const all = args.includes('--all'), check = args.includes('--check'), maps = new Map();
  let calls = 0, tries = 0, apart = 0;
  for (const f of args.filter((a) => !a.startsWith('--'))) {
    const file = readFlight(f);
    for (const r of file.reps || [file]) {
      if (check) {
        if (!maps.has(r.key)) maps.set(r.key, await mapOf(r));
        const got = judgeLog(r, maps.get(r.key));
        calls += got.calls.filter((c) => JUDGED[c.id]).length;
        for (const k in got.by) tries += got.by[k].tries.length;
        for (const d of disagree(got)) { apart++; console.log(`${r.trick || r.map} ${r.at}: ${d}`); }
        continue;
      }
      const id = Object.keys(JUDGED).find((k) => JUDGED[k].name === r.trick);
      if (file.reps && !id && !all) continue;
      if (!maps.has(r.key)) maps.set(r.key, await mapOf(r));
      const got = judgeLog(r, maps.get(r.key), all || !id ? undefined : [id]);
      console.log(`${r.trick || r.map} ${r.trick ? (r.good ? 'good' : 'BAD') : ''} ${r.at}: called ${got.calls.map((c) => c.name).join(', ') || 'nothing'}`);
      for (const k in got.by) for (const a of got.by[k].tries) if (a.shape || a.called) console.log(`   ${JUDGED[k].name} at ${a.a.toFixed(1)} s: ${a.called ? 'called' : a.said || 'silent'}  [${a.fail.join(' ') || 'all tests pass'}; ended ${a.end}]`);
    }
  }
  if (check) console.log(JSON.stringify({ calls, tries, apart }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
