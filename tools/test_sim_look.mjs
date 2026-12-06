// The sim look (sim-look.js): one art direction, defined once. Its assets,
// its budget, its lens, its grounding and its post, checked on the shipped
// data. node --test tools/test_sim_look.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from '../vendor/three.module.min.js';
import {
  LOOK, LOOK_TEXTURES, lookTextureBytes, lookKtx2Bytes, lookEnableKtx2, vfovForDiagonal, lookVfov, yawBlurPx, floorAo,
  lookVibe, lookLooks, markBloom, lookShadowProxy, lookBoxUv, lookMaterial, lookShafts, lookTextureSet,
} from '../sim-look.js';
import { RIG_PLAY } from '../sim-maps.js';
import { vibeFor } from '../sim-art.js';
import { fovChosen, saveFov, FOV_KEY } from '../sim-feel.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const licenses = readFileSync(join(root, 'ASSETS-LICENSES.md'), 'utf8');

// Width and height of a WebP (lossy, lossless or extended).
function webpSize(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)];
  }
  return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
}

test('a look texture takes its image in a GL texture of its own (disposed before the source swap)', () => {
  const src = readFileSync(join(root, 'sim-look.js'), 'utf8');
  assert.match(src, /t\.dispose\(\);\s*t\.source = new THREE\.Source\(bmp\)/,
    'dispose, then the new source: else the 1x1 placeholder keeps its immutable storage');
});

test('one HDRI, Poly Haven, 512 for the fill, shipped and licensed', () => {
  const f = join(root, LOOK.lighting.hdri);
  assert.ok(existsSync(f), LOOK.lighting.hdri);
  const head = readFileSync(f).subarray(0, 200).toString('latin1');
  assert.match(head, /^#\?RADIANCE/);
  assert.match(head, /-Y 256 \+X 512/, '512 equirect');
  assert.equal(LOOK.lighting.hdriWidth, 512);
  assert.ok(licenses.includes('`' + LOOK.lighting.hdri + '`'), 'licensed');
  assert.match(licenses, /autoshop_01_512\.hdr` \| https:\/\/polyhaven\.com\/a\/autoshop_01/);
  // The one key, ACES, exposure set once; the fill is the HDRI.
  assert.equal(LOOK.lighting.toneMapping, 'ACESFilmic');
  assert.ok(LOOK.lighting.env > 0 && LOOK.lighting.env < 1);
  assert.ok(LOOK.lighting.key.intensity > 0);
  const sim = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(sim, /renderer\.toneMapping=THREE\.ACESFilmicToneMapping;/);
});

test('every texture is a Poly Haven set, shipped at its size and licensed, under the 24 MB budget', () => {
  const files = Object.keys(LOOK_TEXTURES);
  assert.equal(files.length, Object.values(LOOK.sets).reduce((n, s) => n + (s.packed ? 1 : 2), 0), 'two files a set, one if packed');
  for (const [file, px] of Object.entries(LOOK_TEXTURES)) {
    assert.ok(existsSync(join(root, file)), file);
    assert.deepEqual(webpSize(readFileSync(join(root, file))), [px, px], file);
    assert.ok(licenses.includes('`' + file + '`'), file + ' licensed');
  }
  // The floor is 1k (albedo, normal, roughness); the zone sets are 512; the
  // fabric (a fine weave on a 27 cm tile) 256.
  for (const [name, set] of Object.entries(LOOK.sets)) assert.equal(set.res, name === 'concrete_floor' ? '1k' : name === 'fabric' ? '256' : '512', name);
  // A set with no normal ships packed: the albedo with its roughness in alpha.
  for (const s of Object.values(LOOK.surfaces)) if (LOOK.sets[s.set].packed) assert.equal(s.normal, 0, s.set);
  const b = lookTextureBytes();
  assert.equal(b.env, 384 * 512 * 8 + 336 * 128 * 8, 'PMREMs of the 512 room HDRI and the 128 overcast sky, HalfFloat');
  assert.equal(lookTextureBytes(['concrete_floor']).env, 384 * 512 * 8, 'a map that names its sets takes the room HDRI unless it names its fill');
  assert.equal(lookTextureBytes(['concrete_floor'], ['overcast']).env, 336 * 128 * 8);
  assert.ok(b.total < 24e6, 'textures ' + (b.total / 1e6).toFixed(2) + ' MB');
});

test('every look texture also ships as KTX2: ETC1S albedo, UASTC normals, every mip, licensed; the WebP stays as the fallback', () => {
  for (const [file, px] of Object.entries(LOOK_TEXTURES)) {
    const k = file.replace(/\.webp$/, '.ktx2');
    assert.ok(existsSync(join(root, k)), k);
    assert.ok(existsSync(join(root, file)), file + ' kept');
    assert.ok(licenses.includes('`' + k + '`'), k + ' licensed');
    const b = readFileSync(join(root, k));
    assert.deepEqual([...b.subarray(0, 12)], [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a], k + ' KTX2 magic');
    const u = (at) => b.readUInt32LE(at);
    assert.equal(u(12), 0, k + ' a Basis payload (vkFormat undefined)');
    assert.deepEqual([u(20), u(24)], [px, px], k + ' size');
    assert.equal(u(40), Math.log2(px) + 1, k + ' every mip');
    const normal = file.includes('_nr_'), dfd = u(48), model = b[dfd + 12], transfer = b[dfd + 14];
    if (normal) {
      assert.equal(model, 166, k + ' UASTC');
      assert.equal(transfer, 1, k + ' linear');
      assert.equal(u(44), 2, k + ' zstd');
    } else {
      assert.equal(model, 163, k + ' ETC1S');
      assert.equal(transfer, 2, k + ' sRGB');
      assert.equal(u(44), 1, k + ' BasisLZ');
    }
  }
});

test('the KTX2 path: the transcoder is vendored at three\'s revision; off in node and with ?ktx2=0; the cap has room', () => {
  assert.equal(THREE.REVISION, '180', 'vendor/three-ktx2-r180 is this revision\'s');
  for (const f of ['loaders/KTX2Loader.js', 'utils/WorkerPool.js', 'math/ColorSpaces.js', 'libs/ktx-parse.module.js', 'libs/zstddec.module.js', 'libs/basis/basis_transcoder.js', 'libs/basis/basis_transcoder.wasm', 'LICENSE', 'NOTICE']) {
    assert.ok(existsSync(join(root, 'vendor/three-ktx2-r180', f)), f);
  }
  const sim = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(sim, /get\('ktx2'\)!=='0'\)lookEnableKtx2\(renderer\);/);
  lookEnableKtx2(null); // no fetch in node: stays off
  // The fallback still fits; compressed, there is room.
  const all = lookTextureBytes().total, bc7 = lookKtx2Bytes('bc7').total, phone = lookKtx2Bytes('mobile').total;
  assert.ok(all < 24e6, 'the WebP fallback is the worst case and fits: ' + all);
  assert.ok(bc7 < 9e6, 'BC7 desktop ' + bc7);
  assert.ok(phone < bc7, 'ETC albedos on a phone ' + phone);
  // 1024 at 1 byte a pixel with mips, to the byte, for the sum's sake.
  assert.equal(lookKtx2Bytes('bc7', ['concrete_floor'], ['room'], []).sets, 2 * 1398128);
});

test('the open maps\' fill: a CIE overcast sky, generated, 128 wide, licensed, its irradiance the room HDRI\'s', () => {
  const O = LOOK.lighting.overcast;
  const f = join(root, O.hdri);
  assert.ok(existsSync(f), O.hdri);
  const head = readFileSync(f).subarray(0, 200).toString('latin1');
  assert.match(head, /^#\?RADIANCE/);
  assert.match(head, /-Y 64 \+X 128/, '128 equirect');
  assert.equal(O.hdriWidth, 128);
  assert.ok(licenses.includes('`' + O.hdri + '`'), 'licensed');
  const py = readFileSync(join(root, 'tools/build_sim_look_textures.py'), 'utf8');
  assert.match(py, /def build_overcast\(/);
  assert.match(py, /'irradiance': 3\.07/);
});

test('the camera: the Air65 lens, a diagonal FOV, rendered at its aspect', () => {
  const C = LOOK.camera;
  assert.equal(C.lensMm, 2.1);
  assert.equal(C.diagonalFov, 125, 'the goggles crop the sensor: 125 deg diagonal (owner)');
  for (const aspect of [16 / 9, 4 / 3, 21 / 9, 1]) {
    const v = vfovForDiagonal(C.diagonalFov, aspect) * Math.PI / 360;
    const d = Math.atan(Math.tan(v) * Math.sqrt(1 + aspect * aspect)) * 360 / Math.PI;
    assert.ok(Math.abs(d - C.diagonalFov) < 1e-9, 'diagonal kept at ' + aspect);
  }
  assert.ok(Math.abs(lookVfov(16 / 9) - 86.56) < 0.05, 'vertical at 16:9 ' + lookVfov(16 / 9));
  assert.ok(C.barrel > 0 && C.barrel <= 0.3, 'a touch of barrel');
  assert.ok(C.near < 0.05 && C.far > 200, 'a lens a centimetre off the floor');
});

test('a FOV saved from the slider beats the lens, old saves too; the old bare default does not', () => {
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  assert.equal(fovChosen(store), false, 'nothing saved');
  store.setItem(FOV_KEY, '110');
  assert.equal(fovChosen(store), false, 'the old bare default');
  store.setItem(FOV_KEY, '100');
  assert.equal(fovChosen(store), true, 'an early bare save');
  store.setItem(FOV_KEY, '{"v":1,"fov":90}');
  assert.equal(fovChosen(store), true, 'an old versioned save, even at the default');
  saveFov(118, store);
  assert.equal(fovChosen(store), true);
  store.setItem(FOV_KEY, 'junk');
  assert.equal(fovChosen(store), false);
  const sim = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(sim, /fovSlider=fovChosen\(\);/);
});

test('motion blur on fast yaw only, and mild', () => {
  const s = LOOK.camera.yawBlur;
  assert.equal(yawBlurPx(0), 0);
  assert.equal(yawBlurPx(s.fromDps), 0);
  assert.equal(yawBlurPx(-s.fromDps * 0.9), 0);
  assert.equal(yawBlurPx(s.fullDps), s.maxPx);
  assert.equal(yawBlurPx(5000), s.maxPx);
  assert.equal(yawBlurPx(-600), yawBlurPx(600));
  let prev = 0;
  for (let d = 0; d <= 1200; d += 10) {
    const px = yawBlurPx(d);
    assert.ok(px >= prev - 1e-12, 'monotonic at ' + d);
    prev = px;
  }
  assert.ok(s.maxPx <= 16, 'mild: ' + s.maxPx + ' px at 1080p');
  // The host feeds it from the FPV camera's own yaw rate.
  const sim = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(sim, /px=yawBlurPx\(yaw\/dt\*180\/Math\.PI\);/);
  const looks = readFileSync(join(root, 'sim-looks.js'), 'utf8');
  assert.match(looks, /uniform vec2 blur;/);
});

test('soft AO under every object: the floor darkens at each foot and under the loft, open floor stays open', () => {
  const room = RIG_PLAY.room;
  const ao = floorAo(RIG_PLAY.boxes, room);
  const o = LOOK.grounding.floorAo;
  assert.equal(ao.width, Math.round(room.w / o.texel));
  assert.equal(ao.height, Math.round(room.d / o.texel));
  const at = (x, z) => {
    const i = Math.min(ao.width - 1, Math.floor((x + room.w / 2) / room.w * ao.width));
    const j = Math.min(ao.height - 1, Math.floor((room.d / 2 - z) / room.d * ao.height));
    return ao.data[j * ao.width + i];
  };
  // Open floor: between the spin pole and the crates (the tower stands near mid-room).
  assert.ok(at(5, -3) >= 250, 'open floor ' + at(5, -3));
  // Every box on the floor has a darker rim at its foot.
  for (const b of RIG_PLAY.boxes.filter((q) => q.min[1] === 0)) {
    const cx = (b.min[0] + b.max[0]) / 2;
    assert.ok(at(cx, b.min[2] - 0.03) < 215, `${b.feature} ${b.part} foot ${at(cx, b.min[2] - 0.03)}`);
  }
  // A raised box (the tunnel at 0.97 m, the loft at 2.7 m) leaves a fainter, wider patch.
  const tunnel = at(1.2, 5.6), loft = at(-8.0, -1.0);
  assert.ok(tunnel < 255 && tunnel > at(0.4, 5.32), 'under the tunnel ' + tunnel);
  assert.ok(loft < 255, 'under the loft ' + loft);
  assert.ok(at(0, -7.47) < at(0, -6), 'the walls darken their foot');
  // Row 0 is the +z edge: the PlaneGeometry floor's v = 0, laid flat.
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  plane.rotation.x = -Math.PI / 2;
  plane.updateMatrixWorld();
  const p = new THREE.Vector3().fromBufferAttribute(plane.geometry.getAttribute('position'), 2).applyMatrix4(plane.matrixWorld);
  assert.equal(plane.geometry.getAttribute('uv').getY(2), 0);
  assert.ok(p.z > 0, 'v = 0 lies at +z');
});

test('the vibe on the look: every lighting, looks and post number comes from LOOK', () => {
  const v = vibeFor('rig');
  assert.equal(v.look, true);
  assert.deepEqual(v.looks, lookLooks());
  const L = v.lighting;
  assert.equal(L.sunIntensity, LOOK.lighting.key.intensity);
  assert.equal(L.sunColor, LOOK.lighting.key.color);
  assert.equal(L.sunElevation, LOOK.lighting.key.elevation);
  assert.equal(L.sunAzimuth, LOOK.lighting.key.azimuth);
  assert.equal(L.exposure, LOOK.lighting.exposure);
  assert.equal(L.bloomStrength, LOOK.post.bloom.strength);
  assert.equal(L.fillIntensity, 0);
  assert.equal(L.hemiIntensity, 0);
  assert.equal(L.fogDensity, 0);
  const P = v.post;
  assert.equal(P.bloom, true);
  assert.equal(P.bloomMask, true, 'bloom on the gates and edges only');
  assert.equal(P.vignette, LOOK.post.vignette);
  assert.ok(P.vignette > 0 && P.vignette <= 0.3, 'subtle vignette');
  assert.equal(P.grain, LOOK.post.grain);
  assert.ok(P.grain > 0 && P.grain <= 0.08, 'slight grain');
  assert.equal(P.ao, LOOK.grounding.contactAo);
  // A second map on the look would differ only in what is its own.
  const w = lookVibe({ id: 'x', name: 'X', palette: {}, shadow: { viewR: 10, height: 5 } });
  assert.deepEqual(w.looks, v.looks);
  assert.deepEqual(w.post, v.post);
  assert.equal(w.lighting.shadowViewR, 10);
  assert.equal(w.shadow, undefined);
  // No map module carries the look's numbers itself.
  const art = readFileSync(join(root, 'sim-art.js'), 'utf8');
  const rig = art.slice(art.indexOf('  rig: lookVibe({'), art.indexOf('export const MAP_VIBE_IDS'));
  assert.ok(rig.length > 0);
  assert.doesNotMatch(rig, /sunIntensity|exposure|bloomStrength|vignette|grain/);
});

test('bloom marks: gates and edge lines write alpha 0; the bright pass on a look map takes only those', () => {
  const m = new THREE.MeshStandardMaterial();
  let ran = 0;
  m.onBeforeCompile = () => { ran++; };
  markBloom(m);
  markBloom(m);
  const sh = { uniforms: {}, vertexShader: '', fragmentShader: 'x\n#include <opaque_fragment>\n}' };
  m.onBeforeCompile(sh, null);
  assert.equal(ran, 1, 'chains the old hook');
  assert.equal(sh.fragmentShader.match(/gl_FragColor\.a = 0\.0;/g).length, 1, 'patched once');
  assert.match(m.customProgramCacheKey(), /lookBloom$/);
  const looks = readFileSync(join(root, 'sim-looks.js'), 'utf8');
  assert.match(looks, /texel\.rgb \* clamp\( 1\.0 - texel\.a, 0\.0, 1\.0 \)/);
  assert.match(looks, /lookMask\.value = spec\.bloomMask \? 1 : 0/);
  const art = readFileSync(join(root, 'sim-art.js'), 'utf8');
  assert.match(art, /if \(vibe && vibe\.look\) markBloom\(ring\.material\);/);
});

test('one shadow proxy for the static casters: drawn once by the key, invisible in the frame', () => {
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  a.position.set(5, 0.5, 0);
  const b = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 6, 12));
  b.position.set(-3, 2, 1);
  const p = lookShadowProxy(THREE, [a, b]);
  assert.equal(p.castShadow, true);
  assert.equal(p.receiveShadow, false);
  assert.equal(p.material.colorWrite, false);
  assert.equal(p.material.depthWrite, false);
  const n = a.geometry.index.count + b.geometry.index.count;
  assert.equal(p.geometry.getAttribute('position').count, n);
  const box = new THREE.Box3().setFromBufferAttribute(p.geometry.getAttribute('position'));
  assert.ok(Math.abs(box.max.x - 5.5) < 1e-6 && Math.abs(box.min.x + 4.1) < 1e-6, 'in world space');
  const sim = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(sim, /shadowProxy=lookShadowProxy\(THREE,casters\);/);
});

test('box uvs in physical tiles, projected per face', () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 6));
  m.position.set(1, 0.25, -3);
  lookBoxUv(m, 1.5);
  const uv = m.geometry.getAttribute('uv'), n = m.geometry.getAttribute('normal'), pos = m.geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i) + 1, y = pos.getY(i) + 0.25, z = pos.getZ(i) - 3;
    const want = Math.abs(n.getX(i)) > 0.5 ? [z, y] : Math.abs(n.getY(i)) > 0.5 ? [x, z] : [x, y];
    assert.ok(Math.abs(uv.getX(i) - want[0] / 1.5) < 1e-6 && Math.abs(uv.getY(i) - want[1] / 1.5) < 1e-6, 'vertex ' + i);
  }
});

// Run a look material's shader hook on three's own standard shader.
function compiled(m) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh, null);
  return sh;
}

test('corrugated sheet and pallets: drawn in the shader on existing sets, each its own program', () => {
  const W = 3.5;
  const keys = {
    surface: lookMaterial(THREE, 'galvanised', 0xc9cdd2),
    ribs: lookMaterial(THREE, 'galvanised', 0xc9cdd2, { ribs: { unit: W, pitch: 0.076, axis: 'h' } }),
    door: lookMaterial(THREE, 'paintedSteel', 0x3a6ea5, { ribs: { unit: W, pitch: 0.1, depth: 0.5, dark: 0.3, axis: 'v' } }),
    ribsFill: lookMaterial(THREE, 'galvanised', 0xc9cdd2, { ribs: { unit: W }, fill: [1.2, 1.1, 1] }),
    ribsAlbedo: lookMaterial(THREE, 'galvanised', 0xc9cdd2, { ribs: { unit: W }, albedoVar: 0.5 }),
    pallet: lookMaterial(THREE, 'plywood', 0xd2b48c, { pallet: { unit: W, module: 0.15, board: 0.1, gap: 0.035 } }),
    palletFill: lookMaterial(THREE, 'plywood', 0xd2b48c, { pallet: { unit: W }, fill: [1.2, 1.1, 1] }),
    boards: lookMaterial(THREE, 'plywood', 0xc0915f, { boards: { origin: [0, 0], unit: W, width: 0.18, length: 1.2 } }),
  };
  const ck = Object.fromEntries(Object.entries(keys).map(([k, m]) => [k, m.customProgramCacheKey()]));
  assert.equal(ck.surface, 'look:surface');
  assert.equal(ck.ribs, 'look:ribs');
  assert.equal(ck.door, 'look:ribs', 'the axis and sizes are uniforms: one program');
  assert.equal(ck.ribsFill, 'look:ribs+fill');
  assert.equal(ck.ribsAlbedo, 'look:ribs+albedo');
  assert.equal(ck.pallet, 'look:pallet');
  assert.equal(ck.palletFill, 'look:pallet+fill');
  assert.equal(ck.boards, 'look:boards');
  assert.equal(new Set([ck.surface, ck.ribs, ck.ribsFill, ck.ribsAlbedo, ck.pallet, ck.palletFill, ck.boards]).size, 7, 'distinct programs');
  // One pattern a material: joints, boards, pallet, ribs, the first given wins.
  const both = { joints: { origin: [0, 0], unit: W }, ribs: { unit: W }, pallet: { unit: W } };
  assert.equal(lookMaterial(THREE, 'concrete', 0xffffff, both).customProgramCacheKey(), 'look:joints');
  assert.equal(lookMaterial(THREE, 'plywood', 0xffffff, { pallet: { unit: W }, ribs: { unit: W } }).customProgramCacheKey(), 'look:pallet');
  for (const [k, m] of Object.entries(keys)) {
    assert.equal(m.userData.looksSkip, true, k);
    assert.equal(m.userData.lookTile, LOOK.surfaces[m.userData.lookKind].tile, k);
    assert.equal(m.map, lookTextureSet(THREE, LOOK.surfaces[m.userData.lookKind].set).map, k + ': an existing set');
  }
  // Ribs: a world-position varying, the normal tilted after the normal map,
  // sizes in world units; with fill and albedoVar both still applied.
  const r = compiled(keys.ribsAlbedo);
  assert.match(r.vertexShader, /vLookWorld = \( modelMatrix \* vec4\( transformed, 1\.0 \) \)\.xyz;/);
  assert.match(r.fragmentShader, /#include <normal_fragment_maps>\s*\{[\s\S]*nonPerturbedNormal[\s\S]*normal = normalize\( normal \+ lookRibs\.y/);
  assert.match(r.fragmentShader, /fwidth\( vLookWorld \)/, 'faded by its footprint');
  assert.match(r.fragmentShader, /lookAlbedoVar/);
  const R = compiled(keys.door).uniforms.lookRibs.value;
  assert.ok(Math.abs(R.x - 0.1 * W) < 1e-9 && R.y === 0.5 && R.z === 0.3 && R.w === 1, 'door: pitch, depth, dark, axis v');
  const Rh = compiled(keys.ribs).uniforms.lookRibs.value;
  assert.ok(Math.abs(Rh.x - 0.076 * W) < 1e-9 && Rh.y === LOOK.ribs.depth && Rh.z === LOOK.ribs.dark && Rh.w === 0, 'cladding: LOOK.ribs defaults, axis h');
  assert.match(compiled(keys.ribsFill).fragmentShader, /iblIrradiance \*= lookFill;/);
  // Pallets: the map sampled per board, the slats from world height.
  const p = compiled(keys.pallet);
  assert.doesNotMatch(p.fragmentShader, /#include <map_fragment>/);
  assert.match(p.fragmentShader, /float lookStripe\( float x, float s, float w \)/);
  const P = p.uniforms.lookPallet.value;
  assert.ok(Math.abs(P.x - 0.15 * W) < 1e-9 && Math.abs(P.y - 0.135 * W) < 1e-9, 'module and board pitch in world units');
  assert.ok(Math.abs(P.z - 0.1 / 0.135) < 1e-9 && Math.abs(P.w - LOOK.pallet.deck / 0.15) < 1e-9);
  assert.deepEqual(p.uniforms.lookPalletShade.value.toArray(), [LOOK.pallet.band, LOOK.pallet.slot, LOOK.pallet.shade]);
  // No new texture bytes but the open maps' overcast fill (The Bando, a 128
  // PMREM, 344,064 B) and The Bando's graffiti atlas (512, one channel, mips,
  // 349,525 B): the 24 MB budget is all but spent.
  assert.equal(lookTextureBytes().total, 23243431 + 344064 + 349525, 'the look\'s textures, the overcast fill, the decal atlas');
  for (const d of [LOOK.ribs, LOOK.pallet]) assert.ok(Object.isFrozen(d));
  assert.ok(LOOK.ribs.dark <= 0.4 && LOOK.ribs.depth > 0 && LOOK.ribs.depth <= 1);
});

test('floor bands: wave bands, a bed and a frame painted in the shader on an existing set, one program', () => {
  const W = 3.5;
  const bands = {
    unit: W, base: 0x2e5aac,
    bands: [{ c: -4, half: 1.4, a1: 1.6, k1: 1 / 5.5, p1: -4, a2: 0.8, k2: 1 / 2.3, p2: 0, color: 0xc896e6 }],
    bed: { cx: -12, cz: -9, rx: 5.5, rz: 3.8, color: 0x123a55 }, frame: { x0: -22, z0: -15, x1: 22, z1: 15 }, outer: 0x5d7f3a,
  };
  const shelter = { min: [-1, -1, -1], max: [1, 1, 1], fill: 1, ramp: 1, soffit: 3 };
  const m = lookMaterial(THREE, 'rubber', 0xffffff, { bands });
  assert.equal(m.customProgramCacheKey(), 'look:bands');
  assert.equal(lookMaterial(THREE, 'rubber', 0xffffff, { bands, fill: [1, 1, 1], shelter }).customProgramCacheKey(), 'look:bands+fill+shelter');
  assert.equal(lookMaterial(THREE, 'rubber', 0xffffff, { ribs: { unit: W }, bands }).customProgramCacheKey(), 'look:ribs', 'one pattern a material');
  assert.equal(m.map, lookTextureSet(THREE, 'rubber_mat').map, 'an existing set');
  const sh = compiled(m), U = sh.uniforms;
  assert.match(sh.fragmentShader, /#include <map_fragment>\s*\{\s*vec2 lookP = vLookWorld\.xz \/ lookBandUnit;/, 'after the map, so albedoVar still applies');
  assert.match(sh.fragmentShader, /float w = max\( fwidth\( d \), 1e-4 \);/, 'each edge box-filtered');
  assert.equal(U.lookBandUnit.value, W);
  assert.equal(U.lookBandA.value.length, 4);
  assert.deepEqual(U.lookBandA.value[0].toArray().map((v) => +v.toFixed(9)), [-4, 1.4, 1.6, +(1 / 5.5).toFixed(9)]);
  assert.equal(U.lookBandA.value[1].y, 0, 'an unused band is empty');
  // Colours linear (three's Color from hex), as the lighting is.
  assert.deepEqual(U.lookBandBase.value.toArray(), new THREE.Color(0x2e5aac).toArray());
  assert.ok(U.lookBandBase.value.r < 0x2e / 255, 'linear, not sRGB');
  assert.deepEqual(U.lookBandBed.value.toArray(), [-12, -9, 5.5, 3.8]);
  assert.deepEqual(U.lookBandFrame.value.toArray(), [-22, -15, 22, 15]);
  // With shelter too: the world position declared once in each shader.
  const s2 = compiled(lookMaterial(THREE, 'rubber', 0xffffff, { bands, shelter }));
  assert.equal(s2.vertexShader.match(/varying vec3 vLookWorld;/g).length, 1);
  assert.equal(s2.fragmentShader.match(/varying vec3 vLookWorld;/g).length, 1);
});

test('sun shafts: one additive mesh, the alpha (bloom mask) untouched, no depth, no shadow, kept out of the merge', () => {
  const S = LOOK.shafts;
  assert.ok(Object.isFrozen(S));
  assert.ok(S.strength > 0 && S.strength < 0.1, 'dusty light, not a beam: ' + S.strength);
  assert.ok(S.tail > 0 && S.tail < 1 && S.edge > 0);
  const c = new THREE.Color(S.color);
  assert.ok(c.r >= c.g && c.g > c.b, 'warm');
  const quad = (x) => [[x, 20, 0], [x + 4, 20, 0], [x + 4, 17, 0], [x, 17, 0]];
  const dir = [0, -Math.SQRT1_2, Math.SQRT1_2];
  const m = lookShafts(THREE, [{ quad: quad(0), dir, length: 24 }, { quad: quad(10), dir, length: 20 }], { name: 'depotShafts' });
  assert.ok(m.isMesh);
  assert.equal(m.name, 'depotShafts');
  const g = m.geometry, pos = g.getAttribute('position'), at = g.getAttribute('lookShaft');
  assert.equal(pos.count, 16, 'a prism is 8 corners a shaft');
  assert.equal(g.index.count, 72, '12 triangles a shaft: four sides and both ends, closed');
  for (let i = 0; i < 4; i++) {
    // Across the window (0..1 both ways, for the soft edges), then along it.
    assert.deepEqual([at.getX(i), at.getY(i)], [[0, 0], [1, 0], [1, 1], [0, 1]][i]);
    assert.deepEqual([at.getX(i + 4), at.getY(i + 4)], [at.getX(i), at.getY(i)]);
    assert.equal(at.getZ(i), 0, 'full at the window');
    assert.equal(at.getZ(i + 4), 1, 'tail where it lands');
    assert.ok(Math.abs(pos.getY(i + 4) - (pos.getY(i) - 24 * Math.SQRT1_2)) < 1e-4 && Math.abs(pos.getZ(i + 4) - 24 * Math.SQRT1_2) < 1e-4, 'swept along dir by length');
  }
  assert.equal(m.castShadow, false);
  assert.equal(m.receiveShadow, false);
  assert.equal(m.userData.artKeep, true, 'mergeStaticArt leaves it alone');
  assert.ok(m.renderOrder > 0, 'after the opaque frame');
  const mat = m.material;
  assert.equal(mat.userData.looksSkip, true);
  assert.equal(mat.transparent, true);
  assert.equal(mat.depthWrite, false);
  assert.equal(mat.depthTest, true);
  assert.equal(mat.side, THREE.DoubleSide);
  assert.equal(mat.toneMapped, true, 'through three\'s tone map and colour space, as every look surface');
  assert.equal(mat.blending, THREE.CustomBlending);
  assert.equal(mat.blendEquation, THREE.AddEquation);
  assert.equal(mat.blendSrc, THREE.SrcAlphaFactor);
  assert.equal(mat.blendDst, THREE.OneFactor);
  assert.equal(mat.blendSrcAlpha, THREE.ZeroFactor, 'the alpha, the bloom mask, is kept');
  assert.equal(mat.blendDstAlpha, THREE.OneFactor);
  assert.match(mat.fragmentShader, /pow\( abs\( dot\( v, n \) \), lookShaftFade\.y \)/, 'soft silhouette');
  assert.match(mat.fragmentShader, /toneMapping\(/);
  assert.match(mat.fragmentShader, /linearToOutputTexel\(/);
  const want = new THREE.Color(S.color).multiplyScalar(S.strength);
  assert.ok(mat.uniforms.lookShaftColor.value.equals(want));
  assert.deepEqual(mat.uniforms.lookShaftFade.value.toArray(), [S.tail, S.edge]);
  const o = lookShafts(THREE, [{ quad: quad(0), dir, length: 5 }], { color: 0xffffff, strength: 0.02 });
  assert.ok(o.material.uniforms.lookShaftColor.value.equals(new THREE.Color(0xffffff).multiplyScalar(0.02)), 'opts colour and strength');
  assert.equal(o.name, 'lookShafts');
  assert.equal(lookShafts(THREE, []).geometry.getAttribute('position').count, 0);
});

test('sim-look.js is first-party and stamped', () => {
  const stamp = readFileSync(join(root, 'scripts/ci/stamp_asset_cache.py'), 'utf8');
  assert.match(stamp, /"sim-look\.js",/);
  for (const f of ['sim.html', 'sim-maps.js', 'sim-art.js', 'sim-looks.js']) {
    assert.match(readFileSync(join(root, f), 'utf8'), /\.\/sim-look\.js\?v=[0-9a-f]{12}/, f);
  }
});
