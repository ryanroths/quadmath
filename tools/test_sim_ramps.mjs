// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Playground's slides as sim-core ramps (Part 1b, ramp-contract.md):
// - rampToModule (sim-core-adapter.js) gives the core form the ramp core
//   tested, micrometre for micrometre (tools/fixtures/playground_ramps_um.json,
//   matched by part), and the contract's two worked ramps;
// - each ramp carries its slide's friction (PLAYGROUND_SLIDE_FRICTION);
// - the stepped slices (parts with '~') are the only colliders tagged
//   'rampProxy', and every one stands in for one of the ramps;
// - coreWorld sends ramps only to a core whose WORLD_KEYS takes them, and
//   then drops the stepped slices from the core's list (only there); a core
//   without them (v0.9.0) gets the steps as before; a map with no ramps is
//   sent exactly { floorZ, boxes, triggers }, whatever the core;
// - the vendored core boots the Playground world: with ramps, the core holds
//   285 boxes and 33 ramps, and clearanceAt over a bed reads the height above
//   the sloped top (off the bed's middle, so swapped ends would show);
//   without ramps (v0.9.0), the 717 boxes, steps included;
// - sim.html wires it: bfWorld through coreWorld with the loaded core's
//   WORLD_KEYS, ramps in bfWorldSig, the map's ramps set on every map change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap, MAP_IDS, PLAYGROUND_SLIDE_FRICTION } from '../sim-maps.js';
import { PLAYGROUND, PLAYGROUND_LAYOUT, PLAYGROUND_WS } from '../sim-playground.js';
import { WS, rampToModule, coreWorld, coreRampOf, CORE_RAMP_ID0, boxToModule, createBfCore } from '../sim-core-adapter.js';
// A namespace import: v0.9.0's sim-core.js has no WORLD_KEYS export, which a
// named import would refuse at load.
import * as simCore from '../vendor/sim-core/sim-core.js';

if (!globalThis.document) {
  globalThis.document = {
    createElement: () => {
      const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
}
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const um = (m) => { const v = Math.round(m * 1e6); return v === 0 ? 0 : v; };
const coreUm = (r) => [...r.min, ...r.max, r.topAtMin, r.topAtMax, r.thick].map(um);
const RAMP_KEYS = ['floorZ', 'boxes', 'triggers', 'ramps'];
const OLD_KEYS = ['floorZ', 'boxes', 'triggers'];
const built = buildMap(THREE, 'playground');
const fixture = JSON.parse(read('tools/fixtures/playground_ramps_um.json'));
const VENDOR_KEYS = Array.isArray(simCore.WORLD_KEYS) ? simCore.WORLD_KEYS : null;
const VENDOR_RAMPS = !!(VENDOR_KEYS && VENDOR_KEYS.includes('ramps'));

test('the fixture is the layout this page was generated from', () => {
  assert.equal(fixture.layoutVersion, PLAYGROUND_LAYOUT, 'regenerate tools/fixtures/playground_ramps_um.json from the ramp core\'s fixture at this layout');
  assert.equal(PLAYGROUND_WS, WS);
  assert.equal(fixture.ramps.length, PLAYGROUND.ramps.length);
  assert.equal(new Set(fixture.ramps.map((r) => r.part)).size, fixture.ramps.length);
});

test('buildMap gives the ramps in world units, each with its slide\'s friction', () => {
  assert.ok(Array.isArray(built.ramps) && built.ramps.length === 33, 'the 33 ramps');
  assert.deepEqual(PLAYGROUND_SLIDE_FRICTION, { SLIDE: 0.1, TUBE: 0.1 }, 'provisional until Ryan flies the slides');
  built.ramps.forEach((r, i) => {
    const p = PLAYGROUND.ramps[i];
    assert.equal(r.f + '/' + r.part, p.f + '/' + p.part, 'in the data\'s order');
    for (const k of ['a0', 'a1', 'c0', 'c1', 'top0', 'top1', 'thick']) assert.ok(Math.abs(r[k] - p[k] * WS) < 1e-9, `${p.part}.${k}`);
    assert.equal(r.axis, p.axis);
    assert.equal(r.friction, PLAYGROUND_SLIDE_FRICTION[p.f], `${p.part}: its slide's friction`);
    assert.ok(r.friction > 0 && r.friction <= 2, 'in the core\'s 0..2');
    assert.equal(r.slide, true, 'every Playground ramp is part of a slide');
  });
  for (const id of MAP_IDS.filter((m) => m !== 'playground')) assert.equal(buildMap(THREE, id).ramps, null, `${id}: no ramps`);
});

test('rampToModule: the core form the ramp core tested, micrometre for micrometre', () => {
  const byPart = new Map(fixture.ramps.map((r) => [r.part, r]));
  for (const r of built.ramps) {
    const want = byPart.get(r.f + '/' + r.part);
    assert.ok(want, `${r.part} in the fixture`);
    const m = rampToModule(r);
    assert.equal(m.axis, want.axis, `${r.part} axis`);
    assert.deepEqual(coreUm(m), want.um, `${r.part}`);
    assert.equal(m.friction, r.friction, 'the friction passes through');
    for (let k = 0; k < 2; k++) assert.ok(m.min[k] < m.max[k], `${r.part}: a strict footprint`);
  }
  // ramp-contract.md's worked ramps, from the layout's own numbers.
  const bed1 = rampToModule({ axis: 'x', a0: -1.3 * WS, a1: -0.3 * WS, c0: -9.45 * WS, c1: -8.55 * WS, top0: 3.1 * WS, top1: 2.4255 * WS, thick: 0.0965 * WS });
  assert.deepEqual(coreUm(bed1), [8550000, 300000, 9450000, 1300000, 2425500, 3100000, 96500]);
  assert.equal(bed1.axis, 1);
  assert.equal('friction' in bed1, false, 'no friction given: none sent (the airframe\'s)');
  const floor1 = rampToModule({ axis: 'z', a0: -7.8 * WS, a1: -6.4 * WS, c0: -2.955 * WS, c1: -2.045 * WS, top0: 4.6 * WS, top1: 3.7917 * WS, thick: 0.0924 * WS });
  assert.deepEqual(coreUm(floor1), [6400000, 2045000, 7800000, 2955000, 3791700, 4600000, 92400]);
  assert.equal(floor1.axis, 0);
  assert.throws(() => rampToModule({ axis: 'y', a0: 0, a1: 1, c0: 0, c1: 1, top0: 1, top1: 0, thick: 0.1 }), /axis/);
});

test('the stepped slices are the only rampProxy colliders, each a ramp\'s stand-in', () => {
  const parts = new Set(PLAYGROUND.ramps.map((r) => r.part));
  assert.equal(built.colliders.length, PLAYGROUND.boxes.length, 'one collider a record');
  let proxies = 0;
  PLAYGROUND.boxes.forEach((b, i) => {
    const tag = built.colliders[i]._tag;
    if (b.part.includes('~')) {
      proxies++;
      assert.equal(tag, 'rampProxy', b.part);
      assert.ok(parts.has(b.part.split('~')[0]), `${b.part}: a slice of a ramp`);
    } else assert.equal(tag, 'map', `${b.f}/${b.part} stays a box`);
  });
  assert.equal(proxies, 432);
  // The slide legs are real boxes, not stand-ins.
  for (const p of ['leg1N', 'leg3S', 'leg1W', 'leg2E']) assert.equal(built.colliders[PLAYGROUND.boxes.findIndex((b) => b.part === p)]._tag, 'map');
});

test('coreWorld: ramps only to a core that takes them; the steps drop out of the core\'s list only', () => {
  const old = coreWorld(built.colliders, built.ramps, { worldKeys: null });
  assert.deepEqual(Object.keys(old), OLD_KEYS, 'a core with no WORLD_KEYS (v0.9.0): no ramps key');
  assert.equal(old.boxes.length, 717, 'the steps as before');
  const noRamps = coreWorld(built.colliders, built.ramps, { worldKeys: OLD_KEYS });
  assert.deepEqual(noRamps, old, 'a core whose WORLD_KEYS lacks ramps: the same');
  const w = coreWorld(built.colliders, built.ramps, { worldKeys: RAMP_KEYS });
  assert.deepEqual(Object.keys(w), [...OLD_KEYS, 'ramps']);
  assert.equal(w.boxes.length, 285, 'the stepped slices left out');
  assert.equal(w.ramps.length, 33);
  // The boxes kept are the real ones, in order, as v0.9.0 gets them.
  const real = built.colliders.filter((c) => c._tag !== 'rampProxy').map(boxToModule);
  assert.deepEqual(w.boxes, real);
  assert.deepEqual(old.boxes.slice(0, 285), real, 'the real boxes come first in both');
  w.ramps.forEach((r, i) => {
    assert.equal(r.id, CORE_RAMP_ID0 + i, 'ids past any box count');
    assert.equal(coreRampOf(built.ramps, r.id), built.ramps[i], 'a CONTACT id names its ramp');
    assert.equal(r.friction, 0.1);
  });
  assert.equal(coreRampOf(built.ramps, 3), null, 'a box id names no ramp');
  assert.equal(coreRampOf(built.ramps, CORE_RAMP_ID0 + 33), null);
  assert.equal(coreRampOf([], CORE_RAMP_ID0), null);
  // The js core and the page's detectors still have every collider.
  assert.equal(built.colliders.length, 717);
  // A map with no ramps: the world as before, whatever the core.
  for (const id of MAP_IDS.filter((m) => m !== 'playground')) {
    const b = buildMap(THREE, id);
    const a = coreWorld(b.colliders, b.ramps, { worldKeys: null });
    const c = coreWorld(b.colliders, b.ramps, { worldKeys: RAMP_KEYS });
    assert.deepEqual(Object.keys(c), OLD_KEYS, `${id}: no ramps key`);
    assert.deepEqual(c, a, `${id}: the same world on either core`);
  }
  // Triggers pass through (the city's portals).
  const t = [{ min: [0, 0, 0], max: [1, 1, 1], id: 1 }];
  assert.equal(coreWorld([], null, { worldKeys: RAMP_KEYS, triggers: t }).triggers, t);
});

test(`the vendored core (${read('vendor/sim-core/VERSION').trim()}) boots the Playground world`, async () => {
  const world = coreWorld(built.colliders, built.ramps, { worldKeys: VENDOR_KEYS });
  const core = await createBfCore({
    SimCore: simCore.SimCore,
    wasm: readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')),
    airframe: JSON.parse(read('vendor/sim-core/airframes/air65.json')),
    diff: read('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'),
    world,
  });
  const held = core.sim.world;
  if (!VENDOR_RAMPS) {
    // v0.9.0: the guard keeps the steps; the core holds them as boxes.
    assert.equal(world.ramps, undefined);
    assert.equal(held.boxes.length, 717);
    assert.ok(!held.ramps || held.ramps.length === 0);
    return;
  }
  assert.equal(held.boxes.length, 285);
  assert.equal(held.ramps.length, 33);
  held.ramps.forEach((r, i) => {
    assert.deepEqual(Array.from(r.um).slice(0, 7), fixture.ramps.find((f) => f.part === built.ramps[i].f + '/' + built.ramps[i].part).um, `${built.ramps[i].part} as quantised`);
    assert.equal(r.um[7], 100000, 'friction 0.1 in millionths');
    assert.equal(r.id, CORE_RAMP_ID0 + i);
  });
  // clearanceAt over a bed, a quarter of the way down from its top end (a0):
  // the height above the sloped top there (no pad on a ramp's top). Swapped
  // ends would read about a quarter of the drop off.
  const over = (part, h) => {
    const r = PLAYGROUND.ramps.find((q) => q.part === part);
    const along = r.a0 + 0.25 * (r.a1 - r.a0), across = (r.c0 + r.c1) / 2;
    const top = r.top0 + 0.25 * (r.top1 - r.top0);
    const [sx, sz] = r.axis === 'x' ? [along, across] : [across, along];
    return { pos: [-sz, -sx, top + h], top };
  };
  for (const [part, h] of [['bed1', 0.5], ['floor1', 0.3], ['bed4', 0.2], ['tray', 0.15]]) {
    const { pos } = over(part, h);
    const c = core.sim.clearanceAt(pos);
    assert.ok(Math.abs(c - h) < 1e-5, `${part}: clearance ${c} m, want ${h}`);
  }
});

test('a local core build (not a release) posts no run to any board', () => {
  const html = read('sim.html').replace(/\r\n/g, '\n');
  const at = html.indexOf('function coreLocalBuild(){');
  assert.ok(at > 0);
  const src = html.slice(at, html.indexOf('\n', at));
  const local = (v) => new Function('SIM_CORE_VERSION', `${src}\nreturn coreLocalBuild();`)(v);
  assert.equal(local('v0.9.0'), false);
  assert.equal(local('v0.10.0'), false);
  assert.equal(local('v0.9.0-34-gbb9e1f5'), true, 'git describe: a local fly bundle');
  assert.equal(local('v0.10.0-3-g0a1b2c3'), true);
  // Fails closed: only a plain release tag posts.
  for (const v of ['v0.9.0-34-gbb9e1f5-dirty', 'v0.10.0-dirty', 'v0.10.0-rc1', 'bb9e1f5', '', 'v0.10', ' v0.10.0']) assert.equal(local(v), true, JSON.stringify(v));
  // The version the page carries is the vendored core's.
  const vendored = read('vendor/sim-core/VERSION').trim();
  assert.equal(local(vendored), !/^v\d+\.\d+\.\d+$/.test(vendored));
  assert.ok(html.includes(`const SIM_CORE_VERSION='${vendored}';`), 'SIM_CORE_VERSION is the vendored VERSION');
  const fnSrc = (name) => { const i = html.indexOf(`async function ${name}(`); return html.slice(i, html.indexOf('\n}', i)); };
  // coreOffBoards: a local build, or another release's core (tools/test_sim_core.mjs).
  assert.match(html, /function coreOffBoards\(\)\{\n\s*if\(coreLocalBuild\(\)\)return true;/);
  for (const name of ['maybeSubmitOnline', 'maybeSubmitDailyLine', 'maybeSubmitTrackBoard', 'maybeSubmitBuiltin']) {
    const body = fnSrc(name);
    const guard = body.indexOf('if(coreOffBoards())return');
    assert.ok(guard > 0, `${name} is guarded`);
    assert.ok(guard < body.indexOf('leaderboardUrl') || body.indexOf('leaderboardUrl') < 0 || guard < body.indexOf('fetch'), `${name}: before anything is sent`);
  }
});

test('sim.html wires it', () => {
  const html = read('sim.html');
  const fn = (name) => html.slice(html.indexOf('function ' + name + '('), html.indexOf('\n}', html.indexOf('function ' + name + '(')) + 2);
  assert.match(fn('bfWorld'), /return coreWorld\(colliders,mapRamps,\{worldKeys:bfWorldKeys,triggers\}\);/);
  assert.ok(fn('bfWorldSig').includes('for(const r of mapRamps)'), 'a ramp change resends the world');
  assert.ok(fn('bfWorldSig').includes("+mapRamps.length+':'"));
  // The core's keys are known before the first world is built.
  const load = html.indexOf('bfWorldKeys=Array.isArray(mod.WORLD_KEYS)?mod.WORLD_KEYS:null;');
  assert.ok(load > 0 && load < html.indexOf('b.worldSigSent=bfWorldSig();', load) && html.indexOf('world:bfWorld()})', load) > load);
  // The map's ramps follow every map change (the builds are cached).
  assert.ok(html.includes('trickGaps=[];\r\n    mapRamps=[];') || html.includes('trickGaps=[];\n    mapRamps=[];'));
  assert.ok(html.includes('trickGaps=built.gaps||[];\r\n    mapRamps=built.ramps||[];') || html.includes('trickGaps=built.gaps||[];\n    mapRamps=built.ramps||[];'));
});
