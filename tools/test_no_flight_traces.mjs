// No flight trace in the repo: no Trick Lab rep, run log, cut clip, stick
// replay, rep pack or blackbox log, in any file under it, tracked or not
// (a local server serves the untracked ones too), gzipped or not. The owner's
// ruling of 2026-12-31. The 35 files that were public before it are FROZEN, by
// path and content. Never add to FROZEN: a new flight file goes in the private
// folder (tools/private_files.mjs), and so does the trick definitions file.
// Node only.
//   node --test tools/test_no_flight_traces.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { inRepo, outsideRepo, PRIVATE_DIR, REPO } from './private_files.mjs';

const FROZEN = Object.freeze({
  'acro-20261223.clips.json.gz': 'e185d52b059c6ba77e0b4d4ce7b6e2337ef52002bb62d247fabd242ff663e238',
  'acro-20261223b.clips.json.gz': 'a86e860482e84986cc464d4d5d8e05c8f26685c8629bfa106f065309df9ee22b',
  'acro-20261223c.clips.json.gz': 'addddb40720cd591d7a30a33b1237c07a61381345b75298fa1fab1fbd4006833',
  'acro-20261223d.clips.json.gz': 'bd5eaa2c91a66f24e799b0c17f33bc0f2da473303c62296c37a4df310e51b1f3',
  'acro-20261223e.clips.json.gz': '03b410c8a240a5caa39c5c6710f9d2a2c1eee279aa6941aebb7a402a4de4ec55',
  'acro-20261223f.clips.json.gz': 'ceaa403b46abb168606d9bf2c252893b046f15d77d14c9fb8b06db2ee1dcb3c7',
  'acro-20261228.clips.json.gz': 'c8a990fa7ea3fccaca6489ec228a17e75819930578189cc87cbab19f4f8e5779',
  'acro-20261228b.clips.json.gz': '5325d240330b926ed5797d308c2969f1e503f7491d32239d6a15d5711a8b1320',
  'acro-20261228c.clips.json.gz': 'f5f5700433e323bb6d07b6e09cb73e5fe7b4c6ff1086a2a1d8a153006b56c519',
  'acro-20261229.clips.json.gz': 'b4191b563f085eb20a6aa5e89d754ef0ca3757614947bd55ea647742b44a98bb',
  'acro-20261229b.clips.json.gz': 'a26410d4cb9bb56538ddf8ba26f518c660bf723330a3e1b42ffd6b26c152cc72',
  'acro-20261229c.clips.json.gz': '2e4b7c1f7669b2d01fd149a78b61082ddc52fd7d29d2dc85013e7c2cd14996c9',
  'acro-20261229d.clips.json.gz': '6b8f7ebbaf961415676991101e4b55ac7a4e7b29d804c8dcb41d438ddb2ce803',
  'air65-freestyle-20261023-log1.replay.json.gz': '2ab7955a069be80713e58c95076d7bdead73e0aa1f951863e0a65937b018236a',
  'fractal75-20261103.replay.json.gz': 'eba5e12c426e117e1560823490f1ccbcd9db25a98cc506126c235a9ebc34bcc4',
  'tricklab-20261223.reps.json.gz': 'a29dd811b5cb5ff6c979a98911a3901efc35654af5c1bfc097ae464a624d94a1',
  'tricklab-20261224.reps.json.gz': 'cd0ee10513612674b0b5735e7d522698590219de5ce2bd633cdd43c4a8254570',
  'tricklab-20261224b.reps.json.gz': '6af20d326d1f4326ee2e32364ad16edc552471d159ddd419e89e0247654ae680',
  'tricklog-bando-bf-barani.jsonl.gz': 'ef5b8f4c014f5cd631c143e69b40efa3902bbccee2b3126c2fe425c62220799d',
  'tricklog-bando-bf-ham.jsonl.gz': 'a59d3f69e052e981f109670fcf731f13bf95b1a73be1b2f93bc0dbd3cdf686ab',
  'tricklog-bando-bf-orbit.jsonl.gz': '7ee844d63b9b6616b0de8348b6237a15417567a5e7759f18ca8a597dd6b562d5',
  'tricklog-bando-bf-trippy.jsonl.gz': 'e4e4333e599a091c5dbb65741a5fa9d591e098e97625f9b93490e89be1744a16',
  'tricklog-depot-bf-1.jsonl.gz': 'b93260bcdf56ac4b424062a5a6d26a45c789555d8cf116f18373378911ddebd8',
  'tricklog-depot-bf-2.jsonl.gz': '24775b3daa3def080d49dc81b85af82207a5e607c2322fae6c6ec556313621d2',
  'tricklog-depot-bf-3.jsonl.gz': '93f640c93f30b477f5d46461ca1eb58851ddc6987c91b3b051d930b9444cb955',
  'tricklog-depot-bf-4.jsonl.gz': 'c977bf5c9d2ef9e0d978e32810b7bd9674ec9498bfe48fec092cab9752ba24f5',
  'tricklog-depot-bf-barani.jsonl.gz': '39860204575147aa063e88dc0cac75f64ba38a3ba4d51346719b985bb6328dca',
  'tricklog-depot-bf-build.jsonl.gz': 'bf4f1dec61eea6ae39081d241c5cb05f8edb0b3c011b6a3e1d3d770884789206',
  'tricklog-depot-bf-cradle-1.jsonl.gz': '975dc11481277d9fab0708a9df07f323b5a25b85602628fd1ad4b49b10bee590',
  'tricklog-depot-bf-cradle-2.jsonl.gz': 'ee75564c3e2fc462e4c5c55097bb34bf6e74ebacfc99cf9b87ee7993b8830385',
  'tricklog-depot-bf-cradle-3.jsonl.gz': '4765cee4499977ab354282ab1b3f3e2b7ecedf95788c204c6a3b5e2a90103208',
  'tricklog-depot-bf-loops.jsonl.gz': 'd3655fdd4d539ca77dcfcd441ee653ddb494b81ccf0decd63fa19ecf27167443',
  'tricklog-depot-bf-refly-loops.jsonl.gz': '287502498e61447d58d9d843d8f7027c9cfbac67cbb309043cfe03d45a440cab',
  'tricklog-rig-bf-orbit.jsonl.gz': 'a826483ded46c3d766e1363dc7ef3855a5e228df9227e4245bf66fdc3a82e630',
  'tricklog-rig-bf-trippy.jsonl.gz': '7e6921efe8aa072acacb0dcb76606a992495a54adf52b3e1e677ccc7ed7774ec',
});
const FROZEN_DIR = 'tools/fixtures/';

// Not the repo's own files: git's, installed packages, a local build.
const SKIP = new Set(['.git', 'node_modules', '.wrangler', '__pycache__']);
const DEFS = ['trick-lab-definitions', 'local', 'json'].join('.');
const ARCHIVE = /\.(zip|7z|rar|tar|tgz|bz2|xz|br|zst)$/i;

const KINDS = ['lab', 'run', 'clips', 'replay', 'attempt', 'pack'].map((k) => 'quadmath-trick-' + k).concat('quadmath-rep-pack');
const KIND_RE = new RegExp('\\\\?"kind\\\\?"\\s*:\\s*\\\\?"(?:' + KINDS.join('|') + ')\\\\?"');
const BBL = 'H Product:' + 'Blackbox flight data recorder';

// Rows of numbers with a unit quaternion in the same four columns of each one,
// that changes: an attitude trace, whatever its columns are called. at(i): value i.
function quatRows(at, len, width) {
  const rows = Math.floor(len / width);
  if (rows < 40) return false;
  const pick = Array.from({ length: 40 }, (_, k) => Math.floor(k * (rows - 1) / 39));
  for (let c = 0; c + 4 <= width; c++) {
    let ok = 0;
    const seen = new Set();
    for (const r of pick) {
      const q = [0, 1, 2, 3].map((j) => at(r * width + c + j));
      if (Math.abs(Math.hypot(...q) - 1) < 0.01) ok++;
      seen.add(q.map((v) => (+v).toFixed(3)).join());
    }
    if (ok >= 38 && seen.size > 10) return true;
  }
  return false;
}
// Packed samples: 32-bit floats, or 16-bit whole numbers of 1 / 32767.
function packed(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let w = 4; w <= 40; w++) {
    if (quatRows((i) => v.getFloat32(i * 4, true), bytes.length >> 2, w)) return true;
    if (quatRows((i) => v.getInt16(i * 2, true) / 32767, bytes.length >> 1, w)) return true;
  }
  return false;
}
// Rows in plain JSON. The race ghosts (t, position, attitude: eight columns,
// no sticks) are the site's own and may stay.
function jsonRows(v) {
  if (!v || typeof v !== 'object') return false;
  if (Array.isArray(v) && v.length >= 40) {
    if (Array.isArray(v[0]) && v[0].length > 8 && typeof v[0][0] === 'number') {
      const w = v[0].length;
      if (v.every((r) => Array.isArray(r) && r.length === w) && quatRows((i) => v[Math.floor(i / w)][i % w], v.length * w, w)) return true;
    } else if (typeof v[0] === 'number') {
      for (let w = 9; w <= 40; w++) if (v.length % w === 0 && quatRows((i) => v[i], v.length, w)) return true;
    }
  }
  return Object.values(v).some(jsonRows);
}

// Why these bytes are a flight trace, or ''.
export function traceIn(bytes, depth = 0) {
  if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (depth > 3) return 'zipped too deep to read';
    let inside;
    try { inside = gunzipSync(bytes); } catch (e) { return 'a gzip file that does not open'; }
    return traceIn(inside, depth + 1);
  }
  const text = bytes.toString('latin1');
  if (text.includes(BBL)) return 'a blackbox log';
  if (KIND_RE.test(text)) return 'a trick file';
  for (const m of text.matchAll(/[A-Za-z0-9+/]{2000,}={0,2}/g)) if (packed(Buffer.from(m[0], 'base64'))) return 'packed samples';
  if (/^\s*[[{]/.test(text)) {
    let docs = [];
    try { docs = [JSON.parse(text)]; } catch (e) {
      for (const l of text.split('\n')) { try { docs.push(JSON.parse(l)); } catch (x) { /* no JSON line */ } }
    }
    if (docs.some(jsonRows)) return 'rows of samples';
  }
  return '';
}

function* files(dir = '') {
  for (const e of readdirSync(join(REPO, dir), { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = dir + e.name;
    if (e.isDirectory()) yield* files(p + '/');
    else if (e.isFile()) yield p;
  }
}
const sha = (b) => createHash('sha256').update(b).digest('hex');

test('no file under the repo holds a flight trace, but the 35 frozen ones', () => {
  const bad = [];
  let n = 0;
  for (const p of files()) {
    n++;
    const name = p.startsWith(FROZEN_DIR) ? p.slice(FROZEN_DIR.length) : null;
    const bytes = readFileSync(join(REPO, p));
    if (name && Object.hasOwn(FROZEN, name)) {
      if (sha(bytes) !== FROZEN[name]) bad.push(p + ': a frozen file, changed');
      continue;
    }
    if (p.split('/').pop() === DEFS) { bad.push(p + ': the trick definitions'); continue; }
    const why = ARCHIVE.test(p) ? 'an archive this test cannot read' : traceIn(bytes);
    if (why) bad.push(p + ': ' + why);
  }
  assert.ok(n > 300, 'the walk found the repo: ' + n);
  assert.deepEqual(bad, [], 'move these to ' + PRIVATE_DIR);
});

test('the frozen list is the 35 of 2026-12-31, and only gets shorter', () => {
  assert.ok(Object.keys(FROZEN).length <= 35);
});

test('the guard sees a trace in every shape we make, and leaves other data alone', () => {
  const N = 24, rows = 200, f = new Float32Array(N * rows), s = new Int16Array(11 * rows), plain = [], ghost = [];
  for (let i = 0; i < rows; i++) {
    const a = i / 30, q = [Math.sin(a) * 0.6, Math.sin(a) * 0.8, 0, Math.cos(a)];
    f.set([4000, ...q, 1, 2, 3, i * 0.01], i * N);
    s.set([i, i * 2, i * 3, ...q.map((v) => Math.round(v * 32767)), 5, 6, 7, 8], i * 11);
    plain.push([i * 4, i * 0.01, 1, 2, ...q, 0.1, 0.2, 0.3, 0.4]);
    ghost.push([i * 33, i * 0.01, 1, 2, ...q]);
  }
  const b64 = (a) => Buffer.from(a.buffer).toString('base64'), json = (o) => Buffer.from(JSON.stringify(o));
  assert.equal(traceIn(json({ a: b64(f) })), 'packed samples', 'floats, no kind and no names');
  assert.equal(traceIn(json({ a: b64(s) })), 'packed samples', 'the pack\'s 16-bit samples');
  assert.equal(traceIn(Buffer.from('export const A = "' + b64(f) + '";')), 'packed samples', 'in a script');
  assert.equal(traceIn(gzipSync(gzipSync(json({ a: b64(f) })))), 'packed samples', 'zipped twice');
  assert.equal(traceIn(json({ x: { rows: plain } })), 'rows of samples');
  assert.equal(traceIn(json({ x: plain.flat() })), 'rows of samples');
  assert.equal(traceIn(Buffer.from(plain.map((r) => JSON.stringify({ r })).join('\n') + '\n' + JSON.stringify({ rows: plain }))), 'rows of samples', 'JSON lines');
  for (const k of KINDS) assert.equal(traceIn(json({ kind: k })), 'a trick file', k);
  assert.equal(traceIn(Buffer.from(BBL + ' by Nicholas Sherlock')), 'a blackbox log');
  assert.equal(traceIn(json(ghost)), '', 'a race ghost');
  assert.equal(traceIn(json({ a: Buffer.from(new Uint8Array(9000).map((_, i) => (i * 7919) % 251)).toString('base64') })), '', 'other packed data');
});

test('every frozen file still reads as a trace, so the guard would have caught it', () => {
  const missed = Object.keys(FROZEN).filter((n) => !traceIn(readFileSync(join(REPO, FROZEN_DIR + n))));
  assert.deepEqual(missed, []);
});

test('the private folder is outside the repo, and the clip cutter writes nowhere inside it', () => {
  assert.ok(!inRepo(PRIVATE_DIR));
  assert.ok(inRepo(join(REPO, 'tools/fixtures/new.gz')));
  assert.throws(() => outsideRepo(join(REPO, 'new.json')), /outside the repo/);
  assert.match(readFileSync(join(REPO, 'tools/cut_trick_clips.mjs'), 'utf8'), /writeFileSync\(outsideRepo\(out\)/);
});
