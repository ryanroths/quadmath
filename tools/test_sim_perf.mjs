// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The dev frame-rate sampler (sim.html ?dev=1&perf=<seconds>): its summary
// (sim-looks.js frameStats) and its gate. It measures a phone against the
// Warehouse; the HUD's running mean of instantaneous rates overstates uneven
// frames, so the sampler reports the median and the frame-time percentiles.
// Node stdlib only: `node --test tools/test_sim_perf.mjs`
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec.startsWith('three/addons/')) return { url: 'data:text/javascript,export default null;', shortCircuit: true };
  return next(spec, ctx);
}`));

const { frameStats } = await import('../sim-looks.js');
const root = dirname(dirname(fileURLToPath(import.meta.url)));

test('steady 60 Hz frames: 60 fps, every percentile one frame, none slow', () => {
  const s = frameStats(new Float32Array(600).fill(1000 / 60));
  assert.equal(s.n, 600);
  assert.ok(Math.abs(s.medianFps - 60) < 1e-3 && Math.abs(s.meanFps - 60) < 1e-3);
  assert.ok(Math.abs(s.p95Ms - 1000 / 60) < 1e-3 && Math.abs(s.p5Ms - 1000 / 60) < 1e-3);
  assert.equal(s.over22Pct, 0);
});

test('uneven frames: the median and the true mean, not the mean of rates; the slow share past 22.2 ms', () => {
  // Alternating 8 and 33 ms: the HUD's mean of instantaneous rates reads about 77.
  const dts = Array.from({ length: 1000 }, (_, i) => (i % 2 ? 33 : 8));
  const s = frameStats(dts);
  assert.ok(Math.abs(s.meanFps - 1000 / 20.5) < 1e-6, 'true mean ' + s.meanFps);
  assert.equal(s.p95Ms, 33);
  assert.equal(s.p5Ms, 8);
  assert.equal(s.over22Pct, 50);
  // One long hitch in 50 frames moves p99, not the median or p95.
  const h = frameStats([...new Array(49).fill(16), 120]);
  assert.equal(h.medianFps, 1000 / 16);
  assert.equal(h.p95Ms, 16);
  assert.equal(h.p99Ms, 120);
  assert.equal(h.over22Pct, 2);
});

test('nothing sampled is no summary; zero gaps are dropped', () => {
  assert.equal(frameStats([]), null);
  assert.equal(frameStats([0, 0]), null);
  assert.equal(frameStats([0, 20, 0]).n, 1);
});

test('the sampler runs only behind ?dev=1, and shows its box at any width', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(html, /perf:DEV_UI&&new URLSearchParams\(location\.search\)\.has\('perf'\)/);
  assert.match(html, /box\.id='perfBox';/);
  assert.match(html, /position:fixed;left:8px;top:8px;z-index:9999/);
  const looks = readFileSync(join(root, 'sim-looks.js'), 'utf8');
  assert.match(looks, /if \(perf && !perf\.done && fps\.ready && dt\) perfTick\(now, dt\);/, 'from the first frame on the final quality');
});
