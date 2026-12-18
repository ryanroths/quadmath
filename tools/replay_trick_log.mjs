// Flies saved trick logs (sim-trick-log.js: Trick debug's SAVE TRICK LOG)
// again through this tree's detector, and prints what it calls beside what
// the page called in flight.
//
//   node tools/replay_trick_log.mjs <file.json> [more files] [--attempts]
//
// --attempts: also every attempt that got no name, with the closest trick and
// the rule it missed (sim-tricks-debug.js). A file is read, never changed.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import * as THREE from '../vendor/three.module.min.js';
import { createTricks, geoHash } from '../sim-tricks.js';
import { createTrickObserver } from '../sim-tricks-debug.js';
import { LOG_KIND, LOG_V, replayLog } from '../sim-trick-log.js';

// The map's boxes and gaps; null boxes where its geometry is not the log's.
export async function mapOf(log) {
  if (!globalThis.document) {
    const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  }
  const { buildMap } = await import('../sim-maps.js');
  const b = buildMap(THREE, log.map);
  const geo = geoHash(b.colliders), want = String(log.key).split('.')[2];
  return { colliders: b.colliders, gaps: b.gaps, geo, same: geo === want };
}

export function replay(log, map) {
  let t = 0;
  const tricks = createTricks({ document: null, storage: null, muted: () => true, now: () => t, runs: true });
  tricks.setActive(true, log.map);
  const attempts = [], calls = [];
  const obs = createTrickObserver(tricks.detector(), { now: () => t, info: () => ({ map: log.map }), onAttempt: (r) => { attempts.push({ ...r, runT: tricks.runTime(), run: tricks.runState() }); } });
  let score = 0;
  const step = tricks.step;
  tricks.step = (s, dt) => {
    t += dt;
    obs.before(s, dt);
    const ev = step(s, dt);
    obs.after(s, dt, ev);
    return ev;
  };
  const result = replayLog(log, tricks, map, (s, dt, ev) => {
    const now = tricks.runState() === 'running' ? tricks.runScore() : score;
    if (ev && tricks.runTime() > 0) calls.push({ t: +tricks.runTime().toFixed(3), ev, pts: Math.round(now - score) });
    score = now;
  });
  return { result, calls, attempts };
}

async function main(args) {
  const all = args.includes('--attempts');
  for (const f of args.filter((a) => !a.startsWith('--'))) {
    const log = JSON.parse(readFileSync(f, 'utf8'));
    if (log.kind !== LOG_KIND || log.v !== LOG_V) { console.log(f + ': not a trick log this tool reads'); continue; }
    const map = await mapOf(log);
    const r = replay(log, map);
    console.log(`\n${f}\n${log.map} ${log.mode}, ${log.at}, ${log.n} samples${log.over ? ' (cut short: too long)' : ''}`);
    if (!map.same) console.log('  the map has changed since (' + map.geo + '): object rules may differ');
    console.log(`  score in flight ${log.result && log.result.score}, replayed ${r.result && r.result.score}`);
    console.log('  in flight: ' + log.calls.filter((c) => c.ev).map((c) => `${c.t.toFixed(1)} ${c.ev} ${c.pts}`).join(' | '));
    console.log('  replayed:  ' + r.calls.map((c) => `${c.t.toFixed(1)} ${c.ev} ${c.pts}`).join(' | '));
    if (all) for (const a of r.attempts) if (a.run === 'running' && !a.result && a.type !== 'gap') console.log(`  no name at ${a.runT.toFixed(1)} s: ${a.type} ${JSON.stringify(a.saw || {}).slice(0, 220)} ${a.why || ''}`.slice(0, 400));
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
