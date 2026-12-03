// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Every hosted pace ghost (ghosts/*.json) raced as the page runs its track:
// the ghost plays from the pilot's gate-0 pass (its t = 0), lerped between
// samples as sim.html poseGhost does, gates by sim-tracks.js
// detectPassOrMiss. A named track is one pass (isLineTrackId, afterLinePass):
// the ghost finishes on its last gate and stops there, and its lapTime (the
// HUD's "VS PACE BOT") is its time to that gate. The legacy City loops
// (track_0, track_1) are the page's RUN_LAPS = 3.
// node --test tools/test_sim_pace_ghosts.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILTIN_TRACK_FILES, cityTrackJson, detectPassOrMiss, afterLinePass, isLineTrackId, hostedGhostUrl, ghostPayloadError,
} from '../sim-tracks.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const STEP_MS = 1000 / 120;

function race(ghost, track) {
  const gates = track.gates.map((g) => ({ x: g.x, y: g.y, z: g.z, r: (g.size || 7) * 0.8 }));
  const n = gates.length, S = ghost.samples, end = S[S.length - 1][0];
  const pos = (t) => {
    let k = 0;
    while (k < S.length - 2 && S[k + 1][0] <= t) k++;
    const a = S[k], b = S[Math.min(k + 1, S.length - 1)], span = b[0] - a[0];
    const f = span > 0 ? Math.max(0, Math.min(1, (t - a[0]) / span)) : 0;
    return { x: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, z: a[3] + (b[3] - a[3]) * f };
  };
  const line = isLineTrackId(track.legacyId != null ? track.legacyId : track.id);
  let prev = pos(0), next = 1, laps = 0;
  for (let t = STEP_MS; t <= end + STEP_MS; t += STEP_MS) {
    const p = pos(Math.min(t, end));
    const hit = detectPassOrMiss(prev, p, gates, next);
    prev = p;
    if (hit.type !== 'pass') continue;
    if (line) {
      const act = afterLinePass(hit.index, n, true);
      next = act.nextIndex;
      if (act.finish) return { line, finishMs: t, endMs: end };
    } else {
      next = (hit.index + 1) % n;
      if (next === 0 && ++laps === 3) return { line, finishMs: t, endMs: end, laps };
    }
  }
  return { line, finishMs: null, endMs: end, laps };
}

test('every hosted pace ghost finishes as the page runs its track, and its lapTime is that finish', () => {
  const files = readdirSync(join(root, 'ghosts')).filter((f) => f.endsWith('.json')).sort();
  let named = 0;
  for (const f of files) {
    const label = 'ghosts/' + f;
    const ghost = JSON.parse(readFileSync(join(root, 'ghosts', f), 'utf8'));
    const id = ghost.track;
    // Every file is a built-in track's, at the URL the page fetches it from.
    const meta = BUILTIN_TRACK_FILES.find((m) => (m.legacyId != null ? m.legacyId === id : m.id === id));
    assert.ok(meta, label + ': a built-in track');
    assert.equal(hostedGhostUrl(id), label, label + ': where the page fetches it');
    assert.equal(ghostPayloadError(ghost, id), null, label);
    const track = meta.legacyId != null ? cityTrackJson(meta.legacyId) : JSON.parse(readFileSync(join(root, meta.file), 'utf8'));
    const r = race(ghost, track);
    assert.ok(r.finishMs != null, label + ': finishes');
    // The HUD's time: from the gate-0 pass to the finish gate's centre, at most
    // a sample after the page's finish (it enters the gate's sphere first).
    assert.ok(ghost.lapTime >= r.finishMs - 50 && ghost.lapTime - r.finishMs < 600, `${label}: lapTime ${ghost.lapTime} ms, finished at ${Math.round(r.finishMs)} ms`);
    // And it stops there: no circuits past the finish.
    assert.ok(r.endMs - r.finishMs < 600, `${label}: flies on ${Math.round(r.endMs - r.finishMs)} ms past its finish`);
    if (r.line) named++;
  }
  assert.ok(files.length >= 42 && named >= 37, files.length + ' files, ' + named + ' on named tracks');
});
