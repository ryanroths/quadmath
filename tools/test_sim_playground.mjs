// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Playground (Part 1a layout, Part 2 look): the map as built (buildMap)
// against the rules its design was checked to (notes/playground/layout.py):
// - every box at least 6 cm, on the ground or 15 cm up, no slot of 10 cm or less;
// - each post placed for the Cradle, Trippy and Orbit is one of the Cradle's posts;
// - the pond is water, the spawn dry and clear, the bounds round the site;
// - its gap volumes are the layout's, named once (their opening rule is
//   test_sim_tricks.mjs's, with the other maps');
// - on the look: the overcast fill, one sun, look surfaces on existing sets,
//   no new texture, 16 draw objects or fewer;
// - the slides drawn smooth: each ramp once, as the solid sim-core rides; the
//   stepped slices collide but are not drawn; nothing drawn stands above a
//   ramp by more than 1 mm;
// - its race loop and sprint (tools/build_playground_tracks.mjs): public
//   with v0.10.0, boards for the 65 and 75, the sprint the loop's first 5
//   gates; the 28 in frames
//   square gates (the whole opening less the quad's half-width counts, the
//   dive gate only down through it), on the page and in the Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap, mapGaps, MAP_IDS, MAP_LOOKS, PLAYGROUND_KEY, PLAYGROUND_SHADOW, PLAYGROUND_LOOK } from '../sim-maps.js';
import { vibeFor, mergeStaticArt, resolveMapLighting } from '../sim-art.js';
import { LOOK, lookTextureBytes } from '../sim-look.js';
import { resolveSceneLighting } from '../sim-lighting.js';
import { PLAYGROUND, PLAYGROUND_WS as WS, PLAYGROUND_LAYOUT } from '../sim-playground.js';
import {
  MAPS, PUBLIC_MAPS, freestyleStart, mapOpen, BUILTIN_TRACK_FILES, sprintForMap, normalizeTrack, ghostPayloadError,
  squareCrossing, detectPassOrMiss, quadHalfWidth, insideGate, WS_PER_METRE, QUAD_HALF_WIDTH_M, afterLinePass, isLineTrackId,
} from '../sim-tracks.js';
import { squareCrossing as workerSquareCrossing, lineRunPasses, customTrackCanon, LINE_SQUARE_HW, classId, builtinFloorMs, boardClassesFor } from '../sim-retention.js';
import { BUILTIN_BOARD_TRACKS } from '../sim-builtin-boards.js';
import { playgroundFiles, playgroundLine } from './build_playground_tracks.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CRADLE, simBoxes, groupBoxes, cradlePostList, makeDetector, resetDetector, stepDetector } from '../sim-tricks.js';

if (!globalThis.document) {
  globalThis.document = {
    createElement: () => {
      const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
}
const built = buildMap(THREE, 'playground');
const R = PLAYGROUND.boxes;

test('a public outdoor whoop map (v0.10.0), on the map list', () => {
  assert.ok(MAP_IDS.includes('playground'));
  const m = MAPS.find((x) => x.id === 'playground');
  assert.ok(m, 'in MAPS');
  assert.equal(m.class, 'whoop');
  assert.equal(m.indoor, false);
  assert.equal(PUBLIC_MAPS.includes('playground'), true, 'public with v0.10.0');
  // Generated from notes/playground/layout.json, which names its geometry's version (layout_version).
  assert.match(PLAYGROUND_LAYOUT, /^[0-9a-f]{12}$/, 'the layout version it was built from');
});

test('one collider per record, where the record says', () => {
  assert.equal(built.colliders.length, R.length);
  for (let i = 0; i < R.length; i++) {
    const c = built.colliders[i], r = R[i];
    for (const [k, a] of [['x', 0], ['y', 1], ['z', 2]]) {
      // three's BoxGeometry is float32: about 1e-6 world units off.
      assert.ok(Math.abs(c.min[k] - r.min[a] * WS) < 1e-4 && Math.abs(c.max[k] - r.max[a] * WS) < 1e-4, r.f + '/' + r.part + ' ' + k);
    }
  }
});

test('every box at least 6 cm, on the ground or 15 cm up, and no slot of 10 cm or less', () => {
  const bad = [];
  for (const r of R) {
    const d = [0, 1, 2].map((a) => r.max[a] - r.min[a]);
    if (Math.min(...d) < 0.06 - 1e-6) bad.push(r.f + '/' + r.part + ' thin');
    if (r.min[1] > 1e-6 && r.min[1] < 0.15 - 1e-6) bad.push(r.f + '/' + r.part + ' low');
  }
  const ov = (p, q, a) => Math.min(p.max[a], q.max[a]) - Math.max(p.min[a], q.min[a]);
  // A seam a third box covers is not a slot (a slide's slices fill their own seams).
  const filled = (p, q, k) => {
    const lo = Math.min(p.max[k], q.max[k]), hi = Math.max(p.min[k], q.min[k]);
    const mn = [0, 1, 2].map((a) => (a === k ? lo : Math.max(p.min[a], q.min[a])));
    const mx = [0, 1, 2].map((a) => (a === k ? hi : Math.min(p.max[a], q.max[a])));
    return R.some((r) => r !== p && r !== q && r.min[0] <= mn[0] + 1e-6 && r.max[0] >= mx[0] - 1e-6
      && r.min[2] <= mn[2] + 1e-6 && r.max[2] >= mx[2] - 1e-6 && Math.min(r.max[1], mx[1]) - Math.max(r.min[1], mn[1]) > 0);
  };
  for (let i = 0; i < R.length; i++) {
    for (let j = i + 1; j < R.length; j++) {
      const p = R[i], q = R[j];
      if (p.part.includes('~') && q.part.includes('~') && p.f === q.f) continue;
      const o = [0, 1, 2].map((a) => ov(p, q, a));
      for (let k = 0; k < 3; k++) {
        const others = [0, 1, 2].filter((a) => a !== k);
        const gap = -o[k];
        if (o[others[0]] > 0.005 && o[others[1]] > 0.005 && gap > 1e-6 && gap <= 0.10 + 1e-6 && !filled(p, q, k)) {
          bad.push(`${(gap * 100).toFixed(1)} cm slot ${'xyz'[k]}: ${p.f}/${p.part} - ${q.f}/${q.part}`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("the posts placed for the Cradle, Trippy and Orbit are the Cradle's posts", () => {
  const n = built.colliders.length;
  const B = simBoxes(built.colliders, WS, null);
  const posts = cradlePostList(B, n, groupBoxes(B, n, CRADLE.cellM));
  assert.ok(PLAYGROUND.posts.length >= 30);
  for (const name of PLAYGROUND.posts) {
    const r = R.find((x) => x.f + '/' + x.part === name);
    assert.ok(r, name);
    // sim-core axes: x = -scene z, y = -scene x (metres).
    const mx = -(r.min[2] + r.max[2]) / 2, my = -(r.min[0] + r.max[0]) / 2;
    assert.ok(posts.some((p) => p[0] <= mx && mx <= p[3] && p[1] <= my && my <= p[4]), name + ' is a post');
  }
});

test('the pond is water, the spawn dry and clear, the bounds round the site', () => {
  const yard = built.yard;
  assert.ok(yard && yard.splashHint, 'the pond toasts the way out');
  assert.equal(yard.hazards.length, 1);
  const h = yard.hazards[0];
  assert.equal(h.kind, 'water');
  assert.equal(h.shape, 'ellipse');
  assert.ok(Math.abs(h.max.y - PLAYGROUND.pond.top * WS) < 1e-9);
  const st = freestyleStart('playground');
  const dx = (st.x - h.cx) / h.rx, dz = (st.z - h.cz) / h.rz;
  assert.ok(dx * dx + dz * dz > 1, 'spawn out of the pond');
  const at = new THREE.Vector3(st.x, st.y, st.z);
  assert.ok(built.colliders.every((c) => !c.containsPoint(at)), 'spawn in the open');
  const pad = R.find((r) => r.f === 'PAD');
  assert.ok(st.y > pad.max[1] * WS, 'spawn over the pad');
  const S = yard.bounds.soft, P = yard.bounds.respawn, site = PLAYGROUND.site;
  assert.ok(S.min.x < (site.x0 - 0.6) * WS && S.max.x > (site.x1 + 0.6) * WS && S.min.z < (site.z0 - 0.6) * WS && S.max.z > (site.z1 + 0.6) * WS, 'soft bounds outside the hedge');
  assert.ok(P.min.x < S.min.x && P.max.x > S.max.x && P.ceiling > S.ceiling, 'respawn past the soft bounds');
  assert.ok(S.ceiling >= 16 * WS - 1e-9, 'room above the tower for dives');
  // Room poses clamp at about 128 world units from the origin (sim-ghost-rooms.js).
  assert.ok(Math.max(-P.min.x, P.max.x, -P.min.z, P.max.z) < 128);
});

test('every triple gate stack opening is the standard 0.711 m square, three straight up', () => {
  const stacks = {};
  for (const g of mapGaps('playground')) {
    const m = /^(monkey-[NS]|tower-[NSEW])(\d)$/.exec(g.name);
    if (!m) continue;
    const d = { x: g.max.x - g.min.x, y: g.max.y - g.min.y, z: g.max.z - g.min.z };
    const across = g.axis === 'x' ? d.z : d.x;
    assert.ok(Math.abs(across / WS - 0.711) < 1e-3 && Math.abs(d.y / WS - 0.711) < 1e-3, g.name + ' 0.711 m square');
    (stacks[m[1]] = stacks[m[1]] || []).push(g);
  }
  assert.equal(Object.keys(stacks).length, 6, 'two monkey-bar frames and four tower faces');
  for (const [k, gs] of Object.entries(stacks)) {
    assert.equal(gs.length, 3, k + ': three gates');
    const key = (g) => (g.axis === 'x' ? [g.min.z, g.max.z] : [g.min.x, g.max.x]).map((v) => v.toFixed(4)).join();
    assert.equal(new Set(gs.map(key)).size, 1, k + ': straight up, no stagger');
  }
});

test("its gap volumes are the layout's, each named once", () => {
  const g = mapGaps('playground');
  assert.equal(g.length, PLAYGROUND.gaps.length);
  assert.equal(new Set(g.map((x) => x.name)).size, g.length);
  for (const n of ['culvert', 'monkey-N1', 'tower-W1', 'P3-window-NE', 'peek-30', 'bridge-pier-1', 'hatch-4.6', 'crown-hatch', 'tube-1']) {
    assert.ok(g.some((x) => x.name === n), n);
  }
});

test('on the look: the overcast fill, one clear afternoon sun behind the pad, look surfaces on existing sets', () => {
  const v = vibeFor('playground'), L = v.lighting, S = PLAYGROUND_LOOK.surfaces;
  assert.equal(v.look, true);
  assert.equal(v.implemented, true);
  assert.equal(v.lookHdri, 'overcast');
  assert.equal(L.fillIntensity, 0);
  assert.equal(L.hemiIntensity, 0);
  assert.equal(L.exposure, LOOK.lighting.exposure);
  assert.equal(L.fogDensity, 0);
  assert.deepEqual([L.sunElevation, L.sunAzimuth, L.sunColor, L.sunIntensity], [PLAYGROUND_KEY.elevation, PLAYGROUND_KEY.azimuth, PLAYGROUND_KEY.color, PLAYGROUND_KEY.intensity]);
  assert.deepEqual([L.shadowViewR, L.shadowHeight], [PLAYGROUND_SHADOW.viewR, PLAYGROUND_SHADOW.height]);
  assert.deepEqual(MAP_LOOKS.playground, v.looks);
  const r = resolveSceneLighting({ mapId: 'playground', look: true, lookHdri: resolveMapLighting('playground').lookHdri, envs: { look: 'room', overcast: 'grey' }, looks: v.looks });
  assert.equal(r.want, 'overcast');
  // The sun south-west, behind the pilot on the pad (nose north, -z): the faces in view are lit.
  const e = PLAYGROUND_KEY.elevation * Math.PI / 180, a = PLAYGROUND_KEY.azimuth * Math.PI / 180;
  assert.ok(Math.cos(e) * Math.cos(a) > 0.3 && Math.cos(e) * Math.sin(a) < 0, 'toward the sun: south and west');
  // The shadow box: the hedge's half diagonal round the camera, over the mast and the tree line.
  const H = R.filter((q) => q.f === 'HEDGE');
  const w = Math.max(...H.map((q) => q.max[0])) - Math.min(...H.map((q) => q.min[0])), d = Math.max(...H.map((q) => q.max[2])) - Math.min(...H.map((q) => q.min[2]));
  assert.ok(PLAYGROUND_SHADOW.viewR >= Math.hypot(w, d) / 2 * WS, 'the box reaches the site');
  const top = Math.max(...R.map((q) => q.max[1]), ...PLAYGROUND.backdrop.map((q) => q.max[1]));
  assert.ok(PLAYGROUND_SHADOW.height > top * WS, 'everything casts, ' + top.toFixed(2) + ' m');
  // Every colour of the data a look surface on a tinted set (never the real-albedo concrete).
  for (const col of new Set([...R.map((q) => q.col), ...PLAYGROUND.backdrop.map((q) => q.col)])) assert.ok(S[col], col);
  const all = [...Object.values(S), PLAYGROUND_LOOK.ground.rubber];
  for (const f of all) {
    assert.ok(LOOK.surfaces[f.look], f.type);
    assert.equal(f.roughness, LOOK.surfaces[f.look].roughness, f.type);
    assert.equal(f.metalness, LOOK.surfaces[f.look].metalness, f.type);
    assert.notEqual(LOOK.surfaces[f.look].set, 'concrete_floor', f.type + ': a tinted set');
  }
  for (const b of PLAYGROUND.floor.bands) assert.ok(PLAYGROUND_LOOK.ground.tints[b.col], b.col);
  assert.ok(PLAYGROUND_LOOK.ground.tints[PLAYGROUND.floor.base]);
  const sets = [...new Set(all.map((f) => LOOK.surfaces[f.look].set))].sort();
  assert.deepEqual(sets, ['fabric', 'galvanised', 'painted_steel', 'plywood', 'rubber_mat']);
  assert.deepEqual(Object.keys(LOOK.sets).sort(), ['concrete_floor', 'fabric', 'galvanised', 'painted_steel', 'plywood', 'rubber_mat'], 'no new texture set');
  const bytes = lookTextureBytes(sets, ['overcast'], []).total;
  assert.ok(bytes < 24e6, 'the Playground ' + (bytes / 1e6).toFixed(2) + ' MB');
});

test('built: rounds over their boxes, edges on the broad parts only, a banded ground with its AO, the pond, the sky, the tree line drawn only', () => {
  const vis = built.group.getObjectByName('playgroundArtVisuals');
  const thin = (q) => [0, 1, 2].map((k) => q.max[k] - q.min[k]).sort((x, y) => x - y)[1] <= 0.25;
  // The first meshes are the records, in order (a slide's slices not drawn): a round one a cylinder,
  // the rest boxes. Then the slides, one slab a ramp, in the ramps' order.
  const D = R.filter((q) => !q.part.includes('~'));
  const meshes = vis.children.slice(0, D.length);
  assert.deepEqual(vis.children.slice(D.length, D.length + PLAYGROUND.ramps.length).map((o) => o.userData.slideRamp),
    PLAYGROUND.ramps.map((r) => r.f + '/' + r.part), 'the slides after the records');
  D.forEach((q, i) => {
    assert.equal(meshes[i].geometry.type, q.round ? 'CylinderGeometry' : 'BoxGeometry', q.f + ' / ' + q.part);
    assert.equal(meshes[i].material.name, 'playground ' + PLAYGROUND_LOOK.surfaces[q.col].type);
    if (q.edge) assert.ok(!q.round && !thin(q), q.f + ' / ' + q.part + ': edges on a broad box only');
  });
  assert.ok(R.filter((q) => q.round).length >= 60, 'posts, legs, stems, trunks round');
  for (const q of R.filter((x) => x.f === 'CUBE' || x.f === 'MONKEY')) assert.equal(q.round, null, 'the triple gate stacks stay square tube');
  const lines = vis.getObjectByName('playgroundEdges');
  assert.equal(lines.material.userData.lookBloom, true);
  assert.equal(lines.geometry.getAttribute('position').count, 24 * D.filter((q) => q.edge).length, '12 edges a flagged box');
  // The ground: one patch out under the tree line, banded, its AO on uv1.
  const floor = vis.getObjectByName('playground floor');
  assert.equal(floor.material.customProgramCacheKey(), 'look:bands+fill+shelter');
  assert.ok(floor.material.aoMap && floor.geometry.getAttribute('uv1'), 'the floor AO');
  floor.geometry.computeBoundingBox();
  const fb = floor.geometry.boundingBox;
  const B = PLAYGROUND.bounds, m = B.respawn;
  for (const t of PLAYGROUND.backdrop) {
    assert.ok(t.min[0] > B.x1 + m || t.max[0] < B.x0 - m || t.min[2] > B.z1 + m || t.max[2] < B.z0 - m, t.part + ': beyond the respawn bounds');
    assert.ok(Math.max(-t.min[0], t.max[0]) * WS <= fb.max.x && Math.max(-t.min[2], t.max[2]) * WS <= fb.max.y, t.part + ': on the ground patch');
  }
  // The tree line: drawn only, casting on the park's own leaves and bark (so it merges into their draws).
  const trees = vis.children.filter((o) => o.name === 'playground_tree_line');
  assert.equal(trees.length, PLAYGROUND.backdrop.length);
  for (const o of trees) {
    assert.ok(o.castShadow && o.receiveShadow);
    assert.ok(meshes.some((q) => q.material === o.material), 'a park material');
  }
  // The pond's water: transparent over the bed, no shadow, kept from the look's material pass.
  const water = vis.getObjectByName('playground_water');
  assert.ok(water.material.transparent && water.material.depthWrite === false && water.castShadow === false && water.material.userData.looksSkip);
  // The sky: one unlit box inside the camera's far plane, drawn first.
  const sky = vis.getObjectByName('playgroundSky');
  assert.ok(sky.material.isMeshBasicMaterial && sky.material.vertexColors && sky.material.userData.looksSkip);
  assert.ok(sky.userData.artKeep && sky.renderOrder === -1 && sky.frustumCulled === false);
  sky.geometry.computeBoundingBox();
  const sb = sky.geometry.boundingBox;
  assert.ok(Math.max(-sb.min.x, sb.max.x, -sb.min.z, sb.max.z) <= 280 && Math.max(-sb.min.y, sb.max.y) <= 220, 'inside far 600 from the bounds');
});

// The slides drawn smooth (Ryan, 2026-12-03): the stepped slices stood up to 5.7 cm proud of the ramp
// the bf core rides, into the FPV view. Each ramp is drawn once as the solid sim-core collides with: its
// top the ramp's top, straight from end to end, its underside thick below. The slices keep their
// colliders (the js core and the detectors) and are not drawn. Nothing else drawn (legs, frames, decor:
// a bed's markings are paint) stands above a ramp, inside its footprint, by more than 1 mm.
test('the slides drawn smooth: each ramp once as its own solid, nothing drawn above a ramp by more than 1 mm', () => {
  built.group.updateMatrixWorld(true);
  const mm = 0.001 * WS, key = (r) => r.f + '/' + r.part;
  const topAt = (r, a) => (r.top0 + (r.top1 - r.top0) * (a / WS - r.a0) / (r.a1 - r.a0)) * WS;
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4();
  // An object's drawn points in world units, in index order (one copy per instance).
  const world = (o) => {
    const pos = o.geometry.getAttribute('position'), idx = o.geometry.index, n = idx ? idx.count : pos.count;
    const mats = o.isInstancedMesh ? Array.from({ length: o.count }, (_, k) => { o.getMatrixAt(k, m4); return m4.clone().premultiply(o.matrixWorld); }) : [o.matrixWorld];
    return mats.map((M) => Array.from({ length: n }, (_, i) => v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(M).toArray()));
  };
  const slabs = [];
  built.group.traverse((o) => { if (o.userData.slideRamp) slabs.push(o); });
  assert.deepEqual(slabs.map((o) => o.userData.slideRamp).sort(), PLAYGROUND.ramps.map(key).sort(), 'every ramp drawn, once');
  const near = (x, ys) => ys.some((y) => Math.abs(x - y) < 1e-4);
  for (const r of PLAYGROUND.ramps) {
    const o = slabs.find((m) => m.userData.slideRamp === key(r)), ka = r.axis === 'x' ? 0 : 2, kc = 2 - ka;
    assert.ok(o.isMesh && o.visible && o.castShadow && o.receiveShadow, key(r));
    assert.equal(o.material.name, 'playground ' + PLAYGROUND_LOOK.surfaces[r.col].type, key(r));
    const pts = world(o)[0];
    for (const p of pts) {
      const ok = near(p[ka], [r.a0 * WS, r.a1 * WS]) && near(p[kc], [r.c0 * WS, r.c1 * WS]) && near(p[1], [topAt(r, p[ka]), topAt(r, p[ka]) - r.thick * WS]);
      assert.ok(ok, key(r) + ': a corner off the ramp ' + p.map((x) => (x / WS).toFixed(4)));
    }
    // A solid: all 8 corners of the prism, the top facing up (its winding), the underside down.
    assert.equal(new Set(pts.map((p) => p.map((x) => x.toFixed(3)).join())).size, 8, key(r) + ': 8 corners');
    const g = o.geometry, face = (gr) => {
      const t = pts.slice(gr.start, gr.start + 3).map((p) => new THREE.Vector3(...p));
      return new THREE.Vector3().crossVectors(t[1].clone().sub(t[0]), t[2].clone().sub(t[0])).y;
    };
    assert.ok(face(g.groups[2]) > 0 && face(g.groups[3]) < 0, key(r) + ': the top faces up, the underside down');
    // Its top tiled as a floor, (x, z) / tile like every box top, so the steel runs on across the bends.
    const uv = g.getAttribute('uv'), pos = g.getAttribute('position'), tile = o.material.userData.lookTile * WS;
    for (let k = g.groups[2].start; k < g.groups[2].start + g.groups[2].count; k++) {
      const i = g.index.getX(k);
      assert.ok(Math.abs(uv.getX(i) - (pos.getX(i) + o.position.x) / tile) < 1e-4 && Math.abs(uv.getY(i) - (pos.getZ(i) + o.position.z) / tile) < 1e-4, key(r) + ': top uv (x, z)');
    }
  }
  // Everything else drawn (meshes, instanced or not, lines, points; anywhere in the map's group; only
  // the sky box round it all left out), triangle by triangle, segment by segment and point by point,
  // cut to each ramp's footprint less 1 mm (so a neighbour touching its edge is not counted: an
  // intrusion under 1 mm wide at the edge, or 2 mm across a bend, is not seen).
  const cut = (poly, k, at, keepBelow) => {
    const out = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], pin = keepBelow ? p[k] <= at : p[k] >= at, qin = keepBelow ? q[k] <= at : q[k] >= at;
      if (pin) out.push(p);
      if (pin !== qin) out.push(p.map((x, j) => x + (q[j] - x) * (at - p[k]) / (q[k] - p[k])));
    });
    return out;
  };
  const shapes = (o, pts) => {
    if (o.isMesh) return Array.from({ length: pts.length / 3 }, (_, t) => pts.slice(3 * t, 3 * t + 3));
    if (o.isLineSegments) return Array.from({ length: pts.length / 2 }, (_, t) => pts.slice(2 * t, 2 * t + 2));
    if (o.isLine) return pts.slice(o.isLineLoop ? 0 : 1).map((p, i) => [pts[o.isLineLoop ? (i + pts.length - 1) % pts.length : i], p]);
    if (o.isPoints) return pts.map((p) => [p]);
    return [];
  };
  const proud = new Set();
  let scanned = 0;
  built.group.traverse((o) => {
    if (!(o.isMesh || o.isLine || o.isPoints) || o.userData.slideRamp || o.name === 'playgroundSky') return;
    scanned++;
    for (const pts of world(o)) {
      for (const sh of shapes(o, pts)) {
        for (const r of PLAYGROUND.ramps) {
          const ka = r.axis === 'x' ? 0 : 2, kc = 2 - ka;
          let p = cut(sh, ka, r.a0 * WS + mm, false);
          p = cut(p, ka, r.a1 * WS - mm, true);
          p = cut(p, kc, r.c0 * WS + mm, false);
          p = cut(p, kc, r.c1 * WS - mm, true);
          const up = Math.max(-Infinity, ...p.map((q) => q[1] - topAt(r, q[ka])));
          if (up > mm) proud.add(`${o.name} ${(up / WS * 1000).toFixed(1)} mm above ${key(r)}`);
        }
      }
    }
  });
  assert.ok(scanned > 500, scanned + ' objects scanned');
  assert.deepEqual([...proud], []);
});

test('the draw-call merge keeps every texture; the Playground draws in 16 objects or fewer', () => {
  const b = buildMap(THREE, 'playground');
  const g = new THREE.Group();
  g.add(b.group);
  assert.ok(mergeStaticArt(THREE, g) > 0, 'something merged');
  let objects = 0;
  g.traverse((o) => {
    if (!o.isMesh && !o.isLineSegments) return;
    objects += 1;
    if (!o.isMesh || !o.material.map) return;
    assert.ok(o.geometry.getAttribute('uv'), (o.material.name || o.name) + ' lost its uvs');
    if (o.material.aoMap) assert.ok(o.geometry.getAttribute('uv1'), o.material.name + ' lost its AO uvs');
  });
  assert.ok(objects <= 16, objects + ' draw objects');
});

// The dive gate (Ryan, 2026-12-02): flat, facing up, dived down through. For now a pass counts as a gap
// pass (no points; #383 has it scoring as its own setup). The detector at the page's 4 ms sample, a quad
// dropping straight down nose-down through the opening's centre; one dropping beside it passes nothing.
test('a dive straight down through the dive gate is a gap pass; beside it, none', () => {
  const g = mapGaps('playground').find((x) => x.name === 'dive-gate');
  assert.ok(g && g.axis === 'y', 'the dive gate: a flat opening, its axis up');
  const cx = (g.min.x + g.max.x) / 2 / WS, cz = (g.min.z + g.max.z) / 2 / WS;
  const nose = Math.SQRT1_2;   // pitched 90 deg nose down: a quarter turn about the scene's x
  const drop = (x, z, speed) => {
    const d = makeDetector();
    const passes = [];
    let seq = 0;
    const at = (y) => ({ qx: -nose, qy: 0, qz: 0, qw: nose, ox: 0, oy: 0, oz: 0, wx: x * WS, wy: y * WS, wz: z * WS, alt: y,
      speed, vx: 0, vy: 0, vz: -speed, clearance: y, throttle: 0.1, armed: true, colliders: built.colliders, gaps: mapGaps('playground'),
      frameW: 0.12, ws: WS, sr: 0, sp: 0, sy: 0 });
    resetDetector(d, at(4.0));
    for (let y = 4.0; y > 0.6; y -= speed * 0.004) {
      stepDetector(d, at(y), 0.004);
      if (d.gapSeq !== seq) { seq = d.gapSeq; passes.push(d.gapNote); }
    }
    return passes;
  };
  for (const v of [3, 8]) assert.deepEqual(drop(cx, cz, v), ['through dive-gate'], v + ' m/s through the centre');
  assert.deepEqual(drop(cx + 0.6, cz, 8), [], 'beside it (0.6 m east of the centre, past the frame)');
});

// ---- The race loop and sprint (Ryan's rulings, 2026-12-02; flown 2026-12-03) ----
// A race on a named track is one pass, gate 0 to the last gate. Ryan flew the sprint in 17 s and the
// loop in about 60 s; each pace bot takes 1.7 x his time (tools/playground/tracks.py FLOWN_S, PACE_FACTOR).

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
// The 28 in frames on the loop, by their gap's name: its gate index.
const FRAMES = { 'tower-W1': 5, 'dive-gate': 6, 'gate-single': 7, 'gcube-N': 12 };

test('the race loop and sprint: public, boards for the 65 and 75, the sprint the loop\'s first 5 gates; built from tools/playground/line.json', () => {
  const mine = BUILTIN_TRACK_FILES.filter((t) => t.map === 'playground');
  assert.deepEqual(mine.map((t) => [t.id, t.name, t.file]), [
    ['playground-loop', 'Playground Loop', 'tracks/playground-loop.json'],
    ['playground-sprint', 'Playground Sprint', 'tracks/playground-sprint.json'],
  ], 'the loop, then its sprint');
  assert.deepEqual(readJson('tracks/catalog.json').tracks.filter((t) => t.map === 'playground'), mine);
  assert.equal(sprintForMap('playground'), 'playground-sprint');
  assert.equal(PUBLIC_MAPS.includes('playground'), true, 'public with v0.10.0');
  assert.deepEqual([mapOpen('playground', false), mapOpen('playground', true)], [true, true]);
  // The Worker's copy (sim-builtin-boards.js): both tracks, the loop with its
  // four frames for the square check (the 85 has no board: boardClassesFor).
  assert.deepEqual(BUILTIN_BOARD_TRACKS.filter((t) => t.map === 'playground').map((t) => t.id), ['playground-loop', 'playground-sprint'], 'its boards open with the v0.10.0 deploy');
  assert.deepEqual(BUILTIN_BOARD_TRACKS.find((t) => t.id === 'playground-loop').gates.map((g, i) => (g.zone === 'square' ? i : -1)).filter((i) => i >= 0),
    Object.values(FRAMES).sort((a, b) => a - b), 'the loop\'s board copy keeps its 28 in frames');
  const line = playgroundLine();
  assert.equal(line.layout, PLAYGROUND_LAYOUT, 'line.json is from the locked layout (python tools/playground/tracks.py)');
  for (const [rel, text] of playgroundFiles(line)) {
    assert.equal(readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n'), text, rel + ' is node tools/build_playground_tracks.mjs --write');
  }
  const loop = readJson('tracks/playground-loop.json'), sprint = readJson('tracks/playground-sprint.json');
  assert.equal(loop.gates.length, 16);
  assert.deepEqual(sprint.gates, loop.gates.slice(0, 5), 'the sprint ends at Portal A3');
  const pad = freestyleStart('playground');
  assert.deepEqual(loop.start, { x: pad.x, y: pad.y, z: pad.z }, 'from the Playground\'s pad');
  // The Worker starts and finishes a line run on a ring (lineRunPasses).
  for (const t of [loop, sprint]) {
    for (const g of [t.gates[0], t.gates[t.gates.length - 1]]) assert.equal(g.zone, undefined, t.id + ': starts and finishes on a ring');
  }
  // Floors, from the track as raced (one pass): the board's formula on the gates (sim-retention.js builtinFloorMs).
  // The sprint's are under 2.5 s, the hard minimum, so 2.5 s is its real floor.
  // Boards for the 65 and the 75 only: the 85 can't fly the Playground (sim.html mapRefusal), so it has none there.
  assert.deepEqual(boardClassesFor('playground'), [65, 75], 'no 85 board on the Playground');
  assert.deepEqual(boardClassesFor('playground').map((c) => builtinFloorMs(sprint, c)), [1539, 1273], 'the sprint\'s floors');
  assert.deepEqual(boardClassesFor('playground').map((c) => builtinFloorMs(loop, c)), [8994, 7444], 'the loop\'s floors');
  // The pace bots: a beginner, 1.7 x Ryan's 17 s and about 60 s.
  assert.deepEqual(line.pace_ms, { sprint: 28900, loop: 102000 }, 'tools/playground/tracks.py FLOWN_S x PACE_FACTOR');
  for (const [kind, t] of [['loop', loop], ['sprint', sprint]]) {
    assert.equal(isLineTrackId(t.id), true, t.id + ': raced as one pass');
    const gh = readJson('ghosts/' + t.id + '.json');
    assert.equal(ghostPayloadError(gh, t.id), null, t.id + ' ghost');
    assert.equal(gh.lapTime, line.pace_ms[kind], t.id + ': the HUD\'s VS PACE BOT time');
    const s0 = gh.samples[0], g0 = t.gates[0], end = gh.samples[gh.samples.length - 1], gl = t.gates[t.gates.length - 1];
    assert.ok(Math.hypot(s0[1] - g0.x, s0[2] - g0.y, s0[3] - g0.z) < 0.01, t.id + ': the ghost starts at gate 0');
    assert.ok(Math.hypot(end[1] - gl.x, end[2] - gl.y, end[3] - gl.z) < 0.05, t.id + ': the ghost ends on its last gate');
    assert.equal(end[0], gh.lapTime, t.id + ': and that is its last sample');
    // Raced as the page runs a line: it starts at gate 0 (its first sample), passes every gate in order
    // with no miss, and finishes once, just before its lapTime (the last ring's sphere is short of its centre).
    const gates = normalizeTrack(t, t.id).gates, hw = quadHalfWidth(65);
    let next = 1, active = true, misses = 0;
    const finishes = [];
    for (let i = 1; i < gh.samples.length; i++) {
      const a = gh.samples[i - 1], b = gh.samples[i];
      const h = detectPassOrMiss({ x: a[1], y: a[2], z: a[3] }, { x: b[1], y: b[2], z: b[3] }, gates, next, hw);
      if (h.type === 'miss') misses++;
      if (h.type !== 'pass') continue;
      const step = afterLinePass(h.index, gates.length, active);
      if (step.start) active = true;
      if (step.finish) { active = false; finishes.push(b[0]); }
      next = step.nextIndex;
    }
    assert.equal(misses, 0, t.id + ': no miss');
    assert.equal(finishes.length, 1, t.id + ': one pass, one finish');
    assert.ok(finishes[0] <= gh.lapTime && finishes[0] > gh.lapTime - 1500, t.id + ': finishes at ' + finishes[0] + ' ms');
  }
});

test('the 28 in frames are square gates on their openings; their rings drawn inside the frames', () => {
  const loop = readJson('tracks/playground-loop.json');
  const gaps = mapGaps('playground');
  for (const [name, i] of Object.entries(FRAMES)) {
    const gap = gaps.find((x) => x.name === name), g = loop.gates[i];
    assert.ok(gap, name);
    const c = ['x', 'y', 'z'].map((k) => (gap.min[k] + gap.max[k]) / 2);
    assert.ok(Math.hypot(g.x - c[0], g.y - c[1], g.z - c[2]) < 1e-3, name + ': the gate is the opening\'s centre');
    assert.deepEqual([g.zone, g.flat, g.dir], ['square', gap.axis === 'y', name === 'dive-gate' ? -1 : 0], name);
    for (const k of ['x', 'y', 'z'].filter((k) => k !== gap.axis)) {
      assert.ok(Math.abs(gap.max[k] - gap.min[k] - g.open) < 1e-3, name + ': the zone is the whole opening, ' + k);
    }
    if (gap.axis !== 'y') assert.ok(Math.abs(Math.abs(Math.sin(g.ry)) - (gap.axis === 'x' ? 1 : 0)) < 1e-3, name + ': faces the opening\'s way');
    // The ring the page draws in it: its LED (1.075 x size) at the pulse's 1.06 x inside the opening.
    assert.ok(g.size * 1.075 * 1.06 < g.open / 2, name + ': its ring inside the frame');
  }
  assert.equal(loop.gates.filter((g) => g.zone === 'square').length, 4, 'the four frames, no other square gate');
  // As the page loads it (fetchBuiltinTracks: normalizeTrack), the zones stay.
  const n = normalizeTrack(loop, loop.id);
  assert.deepEqual(n.gates.map((g) => g.zone || 'ring'), loop.gates.map((g) => g.zone || 'ring'));
  assert.deepEqual([n.gates[6].open, n.gates[6].flat, n.gates[6].dir], [loop.gates[6].open, true, -1]);
  assert.equal(n.gates[0].zone, undefined, 'a ring stays a ring');
  assert.deepEqual(Object.keys(n.gates[0]).sort(), ['r', 'ry', 'size', 'solid', 'x', 'y', 'z'], 'and gains no field');
});

test('a 28 in frame counts the whole opening less the quad\'s half-width, edge-on and into a corner; its old sphere missed both', () => {
  const loop = normalizeTrack(readJson('tracks/playground-loop.json'), 'playground-loop');
  const tower = loop.gates[5];   // upright, facing east: a step east through it, dy up and dz south of its centre
  const through = (g, dy, dz) => [{ x: g.x - 0.3, y: g.y + dy, z: g.z + dz }, { x: g.x + 0.3, y: g.y + dy, z: g.z + dz }];
  // Ryan's before and after, metres off-centre: [edge-on, into a corner].
  const after = { 65: [0.3049, 0.4312], 75: [0.2954, 0.4178], 85: [0.2954, 0.4178] };
  for (const cls of [65, 75, 85]) {
    const hw = quadHalfWidth(cls), e = tower.open / 2 - hw, d = 1e-3;
    assert.ok(Math.abs(e / WS_PER_METRE - after[cls][0]) < 1e-4 && Math.abs(Math.SQRT2 * e / WS_PER_METRE - after[cls][1]) < 1e-4, cls + ': ' + (e / WS_PER_METRE).toFixed(4));
    for (const [dy, dz] of [[e - d, 0], [-(e - d), 0], [0, e - d], [0, -(e - d)], [e - d, e - d], [-(e - d), e - d]]) {
      assert.equal(squareCrossing(...through(tower, dy, dz), tower, hw), 1, cls + ': passes at ' + dy.toFixed(3) + ', ' + dz.toFixed(3));
    }
    for (const [dy, dz] of [[e + d, 0], [0, -(e + d)], [e + d, e - d]]) {
      assert.equal(squareCrossing(...through(tower, dy, dz), tower, hw), 0, cls + ': its edge on the frame, no pass');
    }
    // The sphere the page had (0.8 x the ring's size) counted neither the edge nor the corner.
    assert.equal(insideGate({ x: tower.x, y: tower.y + e - d, z: tower.z }, tower), false);
    assert.equal(insideGate({ x: tower.x, y: tower.y + e - d, z: tower.z + e - d }, tower), false);
  }
  // Westward through it is a crossing too (an upright frame takes either way).
  const [a, b] = through(tower, 0, 0);
  assert.equal(squareCrossing(b, a, tower, quadHalfWidth(65)), -1);
  // One long frame (a stall: 18 world units in one step) through the single gate still passes it.
  const single = loop.gates[7];
  const hit = detectPassOrMiss({ x: single.x - 9, y: single.y, z: single.z }, { x: single.x + 9, y: single.y, z: single.z }, loop.gates, 7, quadHalfWidth(65));
  assert.deepEqual([hit.type, hit.index], ['pass', 7]);
});

test('the dive gate: passed only down through it; a frame out of turn is a miss, but not the one just passed', () => {
  const gates = normalizeTrack(readJson('tracks/playground-loop.json'), 'playground-loop').gates;
  const dive = gates[6], hw = quadHalfWidth(75), e = dive.open / 2 - hw - 1e-3;
  const drop = (dx, dz, up) => {
    const hi = { x: dive.x + dx, y: dive.y + 0.3, z: dive.z + dz }, lo = { x: dive.x + dx, y: dive.y - 0.3, z: dive.z + dz };
    return up ? [lo, hi] : [hi, lo];
  };
  assert.deepEqual(detectPassOrMiss(...drop(0, 0), gates, 6, hw), { type: 'pass', index: 6 }, 'down through its centre');
  assert.deepEqual(detectPassOrMiss(...drop(e, -e), gates, 6, hw), { type: 'pass', index: 6 }, 'down through a corner');
  assert.deepEqual(detectPassOrMiss(...drop(0, 0, true), gates, 6, hw), { type: 'none' }, 'up through it: not its way, no pass and no miss');
  assert.deepEqual(detectPassOrMiss(...drop(dive.open / 2 + 0.2, 0), gates, 6, hw), { type: 'none' }, 'beside it');
  // Out of turn: through the dive gate while the stack tower is next is a miss.
  const miss = detectPassOrMiss(...drop(0, 0), gates, 5, hw);
  assert.deepEqual([miss.type, miss.index, miss.expected], ['miss', 6, 5]);
  // The one just passed: R respawns the quad at its centre (on its plane), and it flies out through it.
  assert.deepEqual(detectPassOrMiss({ x: dive.x, y: dive.y, z: dive.z }, { x: dive.x, y: dive.y - 0.2, z: dive.z }, gates, 7, hw), { type: 'none' });
  const tower = gates[5];
  assert.deepEqual(detectPassOrMiss({ x: tower.x, y: tower.y, z: tower.z }, { x: tower.x - 0.2, y: tower.y, z: tower.z }, gates, 6, hw), { type: 'none' });
});

test('the Worker\'s copy: the same crossings; a run down the loop line passes all 16 gates, and one up through the dive gate stops there', () => {
  const loop = readJson('tracks/playground-loop.json');
  const gates = normalizeTrack(loop, loop.id).gates;
  // The page's squareCrossing and the Worker's agree, step by step, near every frame.
  let k = 0;
  const r = () => { k = (k * 1103515245 + 12345) % 2147483648; return k / 2147483648 - 0.5; };
  for (const i of Object.values(FRAMES)) {
    const g = gates[i];
    for (let n = 0; n < 400; n++) {
      const a = { x: g.x + r() * 4, y: g.y + r() * 4, z: g.z + r() * 4 }, b = { x: g.x + r() * 4, y: g.y + r() * 4, z: g.z + r() * 4 };
      for (const hw of [0, quadHalfWidth(65), quadHalfWidth(85)]) assert.equal(workerSquareCrossing(a, b, g, hw, 0.1), squareCrossing(a, b, g, hw, 0.1));
    }
  }
  // The pace ghost, gate 0 to the last gate: a run the Worker counts (8 Hz, coarser than the page's 15).
  const gh = readJson('ghosts/playground-loop.json');
  const pass = lineRunPasses(gh.samples, loop);
  assert.deepEqual([pass.start, pass.passed, pass.finish], [0, 16, gh.samples.length - 1], 'all 16 in order, the dive gate down through it');
  // A three-gate line through the dive gate: down through it counts, up through it does not.
  const dive = loop.gates[6];
  const ring = (dy) => ({ x: dive.x, y: dive.y + dy, z: dive.z, ry: 0, size: 1.05, solid: false });
  const col = (from, to) => { const out = []; for (let j = 0; j <= 12; j++) out.push([j * 67, dive.x, from + (to - from) * j / 12, dive.z, 0, 0, 0, 1]); return out; };
  const down = { id: 'x', map: 'playground', gates: [ring(3), dive, ring(-3)] };
  const up = { id: 'x', map: 'playground', gates: [ring(-3), dive, ring(3)] };
  assert.equal(lineRunPasses(col(dive.y + 3, dive.y - 3), down).passed, 3);
  const upPass = lineRunPasses(col(dive.y - 3, dive.y + 3), up);
  assert.deepEqual([upPass.passed, upPass.finish], [1, -1], 'up through the dive gate: stops at it');
  // The page checks every frame: a quad whose centre went 1 cm through the stack tower's W face and back
  // between two samples passed it there. The Worker credits the sample just short of the plane.
  const tower = loop.gates[5];
  const west = { x: tower.x - 2, y: tower.y, z: tower.z, ry: Math.PI / 2, size: 1.05, solid: false };
  const north = { x: tower.x - 1, y: tower.y, z: tower.z - 2, ry: 0, size: 1.05, solid: false };
  const poke = [];
  for (let j = 0; j <= 8; j++) poke.push([j * 67, west.x + (tower.x - 0.04 - west.x) * j / 8, tower.y, tower.z, 0, 0, 0, 1]);
  for (let j = 1; j <= 8; j++) poke.push([(8 + j) * 67, tower.x - 0.04 + (north.x - tower.x + 0.04) * j / 8, tower.y, tower.z + (north.z - tower.z) * j / 8, 0, 0, 0, 1]);
  const pk = lineRunPasses(poke, { id: 'x', map: 'playground', gates: [west, tower, north] });
  assert.deepEqual([pk.passed, pk.finish], [3, poke.length - 1], 'through and back between two samples: passed');
  const shy = poke.map((q) => [q[0], Math.min(q[1], tower.x - 0.3), q[2], q[3], 0, 0, 0, 1]);
  assert.equal(lineRunPasses(shy, { id: 'x', map: 'playground', gates: [west, tower, north] }).passed, 1, '0.3 world units short of it: not passed');
  // The Worker's opening is less the smallest class's half-width, so no class's page pass falls outside it.
  assert.equal(LINE_SQUARE_HW, Math.min(...Object.values(QUAD_HALF_WIDTH_M)) * WS_PER_METRE);
});

test('board keys: a ring-only track\'s canon is as it was (every built-in board keeps its key); a square gate is in its track\'s', () => {
  const round = (v, dp) => { const q = 10 ** dp, x = Math.round(v * q) / q; return x === 0 ? 0 : x; };
  const before = (t) => JSON.stringify([String(t.map), t.gates.map((g) => [round(+g.x, 2), round(+g.y, 2), round(+g.z, 2), round(+g.ry || 0, 3), round(+g.size, 2), g.solid ? 1 : 0])]);
  const ringOnly = BUILTIN_BOARD_TRACKS.filter((t) => t.gates.every((g) => g.zone !== 'square'));
  assert.ok(ringOnly.length >= 9, 'the 8 boards before the Playground, and its sprint');
  for (const t of ringOnly) assert.equal(customTrackCanon(t), before(t), t.id);
  const loop = readJson('tracks/playground-loop.json');
  // The Worker's copy of the loop keys as the page's track file does.
  assert.equal(customTrackCanon(BUILTIN_BOARD_TRACKS.find((t) => t.id === 'playground-loop')), customTrackCanon(loop), 'the loop\'s board: one key, page and Worker');
  const rings = { ...loop, gates: loop.gates.map(({ x, y, z, ry, size, solid }) => ({ x, y, z, ry, size, solid })) };
  assert.equal(customTrackCanon(rings), before(rings));
  assert.notEqual(customTrackCanon(loop), customTrackCanon(rings), 'the frames are part of the key');
  assert.ok(customTrackCanon(loop).includes(',0,["s",2.489,1,-1]]'), 'the dive gate: square, 2.489 a side, flat, down');
});

test('the race offer, T and RACE: the Playground\'s sprint, public; the Tracks picker\'s way in leaves a closed map\'s track for the Rig', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const pick = (name) => { const i = html.indexOf(`function ${name}(`); assert.ok(i > 0, name); return html.slice(i, html.indexOf('\n}', i) + 2); };
  const tracks = BUILTIN_TRACK_FILES.filter((m) => m.legacyId == null).map((m) => normalizeTrack(readJson(m.file), m.id));
  const race = (dev) => new Function('builtinTracks', 'sprintForMap', 'mapOpen', 'DEV_UI', `${pick('mapLoop')}\n${pick('mapRace')}\nreturn mapRace;`)(tracks, sprintForMap, mapOpen, dev);
  assert.equal(race(false)('playground').id, 'playground-sprint', 'public: its sprint without ?dev=1');
  assert.equal(race(false)('gym'), null, 'none on a closed map without ?dev=1');
  assert.ok(race(true)('gym'), 'with it, the closed map\'s race');
  assert.deepEqual(['rig', 'house', 'depot', 'bando', 'playground'].map((m) => race(false)(m).id), ['rig-sprint', 'house-sprint', 'depot-sprint', 'bando-loop-v2', 'playground-sprint'], 'the open maps\' races');
  // refuse: what mapRefusal says of the map flown (the Playground: the 85, ?core=js, a failed Betaflight load); '' = flyable.
  const fly = (dev, map, id, refuse = '') => {
    const calls = [];
    const log = (name) => () => { calls.push(name); };
    const f = new Function('mapOpen', 'DEV_UI', 'isFreestyleTrackId', 'startFreestyle', 'archivedToRig', 'hideMenuLayer', 'leaveRace', 'coach',
      'toggleStartMenu', 'setMap', 'resetQuad', 'feel', 'toast', 'trackLabel', 'mapRefusal', 'sayRefused',
      `let sessionLive = false, activeTrackId = null;\n${pick('flyPickedTrack')}\nreturn flyPickedTrack;`)(
      mapOpen, dev, () => false, log('startFreestyle'), log('archivedToRig'), log('hideMenuLayer'), log('leaveRace'), null,
      log('toggleStartMenu'), log('setMap'), log('resetQuad'), null, log('toast'), () => '',
      (m) => (m === map ? refuse : ''), (m, t, msg) => calls.push('sayRefused ' + m + ' ' + t + ' ' + msg));
    f(map, id);
    return calls;
  };
  assert.ok(fly(false, 'playground', 'playground-sprint').includes('setMap'), 'public: flown without ?dev=1');
  assert.deepEqual(fly(false, 'playground', 'playground-sprint', 'NO'), ['sayRefused playground playground-sprint NO'], 'public, a class or core it refuses: said, not flown');
  assert.deepEqual(fly(false, 'gym', 'gym-court'), ['archivedToRig'], 'a closed map without ?dev=1: to the Rig, as an archived map\'s link');
  assert.deepEqual(fly(false, 'gym', 'gym-court', 'NO'), ['archivedToRig'], 'a closed map wins over a refusal: the Rig, not a dev-only map\'s message');
  assert.ok(fly(true, 'playground', 'playground-loop').includes('setMap'), 'with it: flown');
  assert.deepEqual(fly(true, 'playground', 'playground-loop', 'NO'), ['sayRefused playground playground-loop NO'], 'with it, a class or core it refuses: said, not flown');
  assert.ok(fly(false, 'rig', 'rig-sprint').includes('setMap'), 'an open map\'s: flown');
});

test("sim.html: a track's square gates reach the page's gate check (spawnTrackData, updateGates), the dive gate's ring laid flat", () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const pick = (name) => { const i = html.indexOf(`function ${name}(`); assert.ok(i > 0, name); return html.slice(i, html.indexOf('\n}', i) + 2); };
  const loop = normalizeTrack(readJson('tracks/playground-loop.json'), 'playground-loop');
  // spawnTrackData with addGate's gate entry (sim.html addGate: pos, r 0.8 x size, ry, size, solid) and its ring.
  const gates = [];
  const addGate = (x, y, z, ry, size, solid, trackId) => {
    const e = { pos: { x, y, z }, r: size * 0.8, ry: ry || 0, size, solid: !!solid, trackId, rot: null };
    gates.push(e);
    return { rotation: { set: (a, b, c) => { e.rot = [a, b, c]; } } };
  };
  const noop = () => {};
  new Function('addGate', 'gates', 'addTrackFlag', 'trackGates', 'addStartMarker', 'isLineTrackId', 'addFinishMarker', 'ensureTrackStats',
    `${pick('spawnTrackData')}\nreturn spawnTrackData;`)(addGate, gates, noop, (id) => gates.filter((g) => g.trackId === id), noop, () => true, noop, noop)(loop, loop.id);
  assert.equal(gates.length, 16);
  assert.deepEqual(gates.map((g) => g.zone || 'ring'), loop.gates.map((g) => g.zone || 'ring'));
  assert.deepEqual([gates[6].open, gates[6].flat, gates[6].dir], [loop.gates[6].open, true, -1]);
  assert.deepEqual(gates.map((g, i) => (g.rot ? i : -1)).filter((i) => i >= 0), [6], 'only the dive gate\'s ring is laid flat');
  assert.deepEqual(gates[6].rot, [Math.PI / 2, 0, 0]);
  // updateGates' two lines: the gate objects and the check, with the pilot's class's half-width.
  const lines = html.match(/\n  const gateObjs=[^\n]*\n  const hit=[^\n]*\n/);
  assert.ok(lines, 'updateGates builds gateObjs and calls detectPassOrMiss');
  const check = (prev, pos, next, frameMm) => new Function('list', 'prevGatePos', 'state', 'nextGateIndex', 'detectPassOrMiss', 'quadHalfWidth', 'classId', 'currentBuild',
    `${lines[0]}\nreturn hit;`)(gates, prev, { pos }, next, detectPassOrMiss, quadHalfWidth, classId, { frameMm });
  const tw = loop.gates[5], off = 1.05;   // 0.30 m above the tower face's centre: outside the old 0.84 sphere
  assert.deepEqual(check({ x: tw.x - 0.3, y: tw.y + off, z: tw.z }, { x: tw.x + 0.3, y: tw.y + off, z: tw.z }, 5, 65), { type: 'pass', index: 5 });
  // 0.30 m counts for the 65 (0.305 m) but not the 75 (0.295 m): the class reaches the check.
  assert.deepEqual(check({ x: tw.x - 0.3, y: tw.y + off, z: tw.z }, { x: tw.x + 0.3, y: tw.y + off, z: tw.z }, 5, 75), { type: 'none' });
  const dv = loop.gates[6];
  assert.deepEqual(check({ x: dv.x, y: dv.y + 0.3, z: dv.z }, { x: dv.x, y: dv.y - 0.3, z: dv.z }, 6, 65), { type: 'pass', index: 6 }, 'down through the dive gate');
  assert.deepEqual(check({ x: dv.x, y: dv.y - 0.3, z: dv.z }, { x: dv.x, y: dv.y + 0.3, z: dv.z }, 6, 65), { type: 'none' }, 'not up through it');
});

test('a shared code naming a closed map\'s track goes to the Rig without ?dev=1, whatever map the code says (line link, duel, track link, Import); the Playground\'s are open', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const pick = (name) => { const i = html.indexOf(`function ${name}(`); assert.ok(i > 0, name); return html.slice(i, html.indexOf('\n}', i) + 2); };
  const tracks = BUILTIN_TRACK_FILES.filter((m) => m.legacyId == null).map((m) => normalizeTrack(readJson(m.file), m.id));
  const findTrack = (id) => tracks.find((t) => t.id === id) || null;
  const closed = (dev) => new Function('findTrack', 'mapOpen', 'DEV_UI', `${pick('closedTrackRef')}\nreturn closedTrackRef;`)(findTrack, mapOpen, dev);
  assert.equal(closed(false)({ id: 'gym-court', map: 'rig' }), true, 'a closed map\'s id under the Rig\'s map');
  assert.equal(closed(false)({ id: 'garage-bench', map: 'house' }), true);
  assert.equal(closed(true)({ id: 'gym-court', map: 'rig' }), false, 'with ?dev=1, open');
  assert.equal(closed(false)({ id: 'playground-loop', map: 'playground' }), false, 'the Playground\'s: public');
  assert.equal(closed(false)({ id: 'rig-sprint', map: 'rig' }), false, 'an open map\'s track');
  assert.equal(closed(false)({ id: 'custom-abc', map: 'rig' }), false, 'a pilot\'s own track (no built-in by that id)');
  assert.ok(pick('applyDuel').includes('if(t&&((t.map&&!mapOpen(t.map,DEV_UI))||closedTrackRef(t))){archivedToRig();return;}'), 'line links and duel codes');
  assert.ok(pick('applyTrackLink').includes('if(!mapOpen(t.map,DEV_UI)||closedTrackRef(t)){archivedToRig();return;}'), 'track links');
  const imp = html.slice(html.indexOf("document.getElementById('builderImport').onclick"), html.indexOf("document.getElementById('builderFly').onclick"));
  assert.ok(imp.includes('if(!mapOpen(t.map,DEV_UI)||closedTrackRef(t)){archivedToRig();return;}'), 'Import');
});
