// Share last trick (sim-gif.js, sim-gif-encode.js, sim-gif-worker.js): the
// encoder in Node, no browser. 60 synthetic 480x270 frames encode to a valid
// GIF89a with 60 image frames, looping, at the 15 fps delay, under the 4 MB
// budget; the ladder steps down when a budget is missed; the watermark lands
// bottom-left; the clip window, file name, capture size and ?nogif=1 switch
// read as the page uses them; and the page is wired (menu entry, J, the
// render hook, the trick hook) without the detector being touched.
//
//   node --test tools/test_gif_share.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encodeClip, encodeGif, pickFrames, scaleRGBA, blendMark, GIF_MAX_BYTES, GIF_LADDER,
} from '../sim-gif-encode.js';
import {
  clipFrames, gifFileName, gifSize, gifShareOff, gifMarkText, createGifCapture, createGifGuard, createCallWatch, GUARD_WAIT_MS, GIF_FPS, GIF_W, GIF_PRE_S, GIF_POST_S, GIF_RING_S,
} from '../sim-gif.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// A frame that changes as a flight would: a sky/floor split that tilts and
// slides, a moving block, a little noise (so the palette has work to do).
function synthFrame(i, w, h) {
  const d = new Uint8ClampedArray(w * h * 4);
  const tilt = Math.sin(i / 9) * 0.35;
  let seed = (i * 2654435761) >>> 0;
  const bx = (i * 7) % w, by = h / 2 + Math.sin(i / 5) * h / 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed >>> 28) - 8;
      const horizon = h / 2 + (x - w / 2) * tilt;
      if (y < horizon) { d[p] = 90 + y / 4 + n; d[p + 1] = 140 + y / 5 + n; d[p + 2] = 210 + n; }
      else { const c = ((x + i * 6) >> 4 ^ (y >> 4)) & 1; d[p] = 60 + c * 50 + n; d[p + 1] = 70 + c * 40 + n; d[p + 2] = 50 + n; }
      if (Math.abs(x - bx) < 30 && Math.abs(y - by) < 22) { d[p] = 255; d[p + 1] = 77; d[p + 2] = 26; }
      d[p + 3] = 255;
    }
  }
  return d;
}

// Walk a GIF's blocks: header, screen, the image frames and each one's delay
// and palette, the NETSCAPE loop; throws on a malformed stream.
function parseGif(b) {
  const sig = String.fromCharCode(...b.subarray(0, 6));
  const w = b[6] | (b[7] << 8), h = b[8] | (b[9] << 8);
  let p = 13;
  const packed = b[10];
  if (packed & 0x80) p += 3 * (1 << ((packed & 7) + 1));
  const out = { sig, w, h, frames: 0, delays: [], local: 0, loop: null, trailer: false };
  let delay = null;
  const skipSub = () => { while (b[p] !== 0) { p += b[p] + 1; if (p >= b.length) throw new Error('run off the end'); } p++; };
  while (p < b.length) {
    const id = b[p++];
    if (id === 0x3b) { out.trailer = true; break; }
    if (id === 0x21) {
      const label = b[p++];
      if (label === 0xf9) { delay = b[p + 2] | (b[p + 3] << 8); p += b[p] + 1; skipSub(); continue; }
      if (label === 0xff && String.fromCharCode(...b.subarray(p + 1, p + 12)) === 'NETSCAPE2.0') {
        out.loop = b[p + 14] | (b[p + 15] << 8);
      }
      skipSub();
      continue;
    }
    if (id === 0x2c) {
      const fw = b[p + 4] | (b[p + 5] << 8), fh = b[p + 6] | (b[p + 7] << 8);
      assert.ok(fw === w && fh === h, 'each frame fills the screen');
      const fp = b[p + 8];
      p += 9;
      if (fp & 0x80) { out.local++; p += 3 * (1 << ((fp & 7) + 1)); }
      p++; // LZW min code size
      skipSub();
      out.frames++;
      out.delays.push(delay);
      delay = null;
      continue;
    }
    throw new Error('bad block 0x' + id.toString(16) + ' at ' + (p - 1));
  }
  return out;
}

test('60 synthetic frames: a valid looping GIF89a, 60 frames at 15 fps, under 4 MB', () => {
  const w = 480, h = 270;
  const frames = Array.from({ length: 60 }, (_, i) => synthFrame(i, w, h));
  const t0 = performance.now();
  const r = encodeClip({ frames, w, h, fps: 15 });
  const ms = performance.now() - t0;
  const g = parseGif(r.bytes);
  assert.equal(g.sig, 'GIF89a');
  assert.equal(g.w, 480);
  assert.equal(g.h, 270);
  assert.equal(g.frames, 60, 'every frame encoded');
  assert.equal(r.frames, 60);
  assert.equal(r.step, 0, 'fits at full rate and width');
  assert.ok(g.trailer, 'ends with the trailer');
  assert.equal(g.loop, 0, 'loops forever');
  assert.ok(g.delays.every((d) => d === 7), 'delay 7 cs (1000/15 ms) on every frame: ' + g.delays.slice(0, 3));
  assert.equal(g.local, 0, 'one global palette, no local tables');
  assert.ok(r.bytes.length < GIF_MAX_BYTES, r.bytes.length + ' bytes');
  console.log('# 60 frames 480x270: ' + (r.bytes.length / 1024).toFixed(0) + ' KB in ' + ms.toFixed(0) + ' ms');
});

test('per-frame palettes: still valid, one local table a frame after the first', () => {
  const frames = Array.from({ length: 6 }, (_, i) => synthFrame(i, 160, 90));
  const g = parseGif(encodeGif(frames, 160, 90, { fps: 15, palette: 'frame' }));
  assert.equal(g.frames, 6);
  assert.equal(g.local, 5);
});

test('over budget: the ladder drops fps, then width, and says which step', () => {
  const w = 480, h = 270;
  const frames = Array.from({ length: 30 }, (_, i) => synthFrame(i, w, h));
  const full = encodeClip({ frames, w, h, fps: 15 });
  const r = encodeClip({ frames, w, h, fps: 15, budget: Math.floor(full.bytes.length * 0.55) });
  assert.ok(r.step > 0, 'stepped down');
  const s = GIF_LADDER[r.step];
  assert.equal(r.fps, s.fps);
  assert.equal(r.w, Math.round(w * s.scale));
  const g = parseGif(r.bytes);
  assert.equal(g.frames, r.frames);
  assert.equal(g.w, r.w);
  assert.ok(r.frames < 30 || r.w < w);
  // A budget nothing meets: the last step's GIF, still valid.
  const tiny = encodeClip({ frames, w, h, fps: 15, budget: 10 });
  assert.equal(tiny.step, GIF_LADDER.length - 1);
  assert.equal(parseGif(tiny.bytes).frames, tiny.frames);
});

test('pickFrames and scaleRGBA', () => {
  assert.deepEqual(pickFrames(6, 15, 15), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(pickFrames(6, 15, 7.5), [0, 2, 4]);
  assert.equal(pickFrames(60, 15, 10).length, 40);
  const src = new Uint8ClampedArray([0, 0, 0, 255, 200, 100, 50, 255, 0, 0, 0, 255, 200, 100, 50, 255]);
  const out = scaleRGBA(src, 2, 2, 1, 1);
  assert.deepEqual([...out], [100, 50, 25, 255]);
});

test('the watermark: blended over the frame bottom-left, the rest untouched', () => {
  const w = 40, h = 20;
  const f = new Uint8ClampedArray(w * h * 4).fill(0);
  const md = new Uint8ClampedArray(10 * 4 * 4);
  for (let i = 0; i < md.length; i += 4) { md[i] = 255; md[i + 1] = 77; md[i + 2] = 26; md[i + 3] = 255; }
  blendMark(f, w, h, { x: 2, y: h - 6, w: 10, h: 4, data: md });
  const px = (x, y) => [...f.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];
  assert.deepEqual(px(2, h - 6), [255, 77, 26]);
  assert.deepEqual(px(11, h - 3), [255, 77, 26]);
  assert.deepEqual(px(12, h - 3), [0, 0, 0]);
  assert.deepEqual(px(2, 2), [0, 0, 0]);
  assert.equal(gifMarkText('Barani'), 'quadmath.com/sim · BARANI');
});

test('the clip window, file name, capture size and the kill switch', () => {
  assert.equal(GIF_FPS, 15);
  assert.equal(GIF_W, 480);
  assert.equal(GIF_RING_S, 4);
  // A 4 s ring at 15 fps (frames every 66.7 ms); a trick called at 2.9 s.
  const ring = Array.from({ length: 60 }, (_, i) => ({ t: i * 1000 / 15 }));
  const call = 2900;
  const got = clipFrames(ring, call);
  const inside = (f) => f.t >= call - GIF_PRE_S * 1000 && f.t <= call + GIF_POST_S * 1000;
  assert.ok(got.every(inside) && ring.filter(inside).length === got.length, 'exactly the frames in the window');
  assert.ok(got.length >= 52 && got.length <= 53, '3.5 s at 15 fps: ' + got.length);
  assert.equal(gifFileName('Double Powerloop', new Date(2026, 11, 18, 9, 5, 7)), 'quadmath-double-powerloop-20261218-090507.gif');
  assert.equal(gifFileName('', new Date(2026, 0, 2, 3, 4, 5)), 'quadmath-trick-20260102-030405.gif');
  assert.deepEqual(gifSize(1920, 1080), { w: 480, h: 270 });
  assert.deepEqual(gifSize(390, 844), { w: 222, h: 480 }, 'a portrait phone: 480 tall at most');
  assert.equal(gifShareOff('?nogif=1'), true);
  assert.equal(gifShareOff('?map=rig'), false);
});

// A canvas stand-in: drawImage stamps the canvas with the source's frame
// number; getImageData returns it in the first byte (and the next three), so
// a clip shows which capture each frame came from.
function fakeDoc() {
  const made = [];
  return {
    made,
    createElement() {
      const c = { width: 0, height: 0, stamp: -1 };
      c.getContext = () => ({
        drawImage(src) { c.stamp = src.frame; },
        getImageData(x, y, w, h) { const d = new Uint8ClampedArray(w * h * 4); d[0] = c.stamp & 255; d[1] = (c.stamp >> 8) & 255; return { data: d }; },
      });
      made.push(c);
      return c;
    },
  };
}

test('the capture: 15 fps ring of 4 s, a clip of 2.5 s + 1 s kept apart from it, its canvases never reused', async () => {
  const doc = fakeDoc();
  const src = { width: 1920, height: 1080, frame: 0 };
  let t = 0;
  let clips = 0;
  const cap = createGifCapture({ document: doc, source: src, now: () => t, onClip: () => clips++ });
  const frameAt = new Map(); // the source's frame number -> its time
  const run = (ms) => { for (const end = t + ms; t < end; t += 1000 / 60) { src.frame++; frameAt.set(src.frame, t); cap.afterRender(); } };
  const timesOf = (bufs) => bufs.map((b) => { const d = new Uint8ClampedArray(b); return frameAt.get(d[0] | (d[1] << 8)); });
  // Nothing for the guard's first 3 s, then its trial; on from about 8 s.
  run(1900);
  assert.equal(doc.made.length, 0, 'no copy before the page has shown its speed');
  cap.noteTrick('Too early');
  run(12200);
  assert.equal(cap.guard().state, 'on');
  assert.equal(clips, 0, 'a trick with nothing kept makes no clip');
  assert.deepEqual(cap.size(), { w: 480, h: 270 });
  assert.ok(cap.ringLength() >= 59 && cap.ringLength() <= 61, '4 s at 15 fps: ' + cap.ringLength());
  cap.noteTrick('Barani');
  run(500);
  assert.equal(cap.clip(), null, 'not before the second after');
  run(600);
  const c = cap.clip();
  assert.ok(c && c.name === 'Barani' && clips === 1);
  assert.ok(c.n >= 52 && c.n <= 54, '3.5 s at 15 fps: ' + c.n);
  // A second trick at once: its clip shares canvases with the first's.
  const call2 = t;
  cap.noteTrick('Trippy Spin');
  run(1100);
  const c2 = cap.clip();
  assert.ok(c2 !== c && c2.name === 'Trippy Spin' && clips === 2);
  // Long after: the ring has turned over twice; the clip's canvases were kept.
  const made0 = doc.made.length;
  run(9000);
  assert.ok(doc.made.length - made0 <= c2.n + 2, 'the ring makes new canvases only for those the clip holds: ' + (doc.made.length - made0) + ' new');
  const f = await cap.takeFrames();
  assert.equal(f.rgba.length, c2.n);
  assert.equal(await cap.takeFrames(), null, 'once');
  assert.ok(c2.spent);
  // Every frame is the capture of its own moment, in order, in the window.
  const times = timesOf(f.rgba);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], 'in order: ' + times.slice(0, 5).map(Math.round));
  assert.ok(times[0] >= call2 - GIF_PRE_S * 1000 - 1 && times[times.length - 1] <= call2 + GIF_POST_S * 1000 + 1, 'inside the window');
  // Its canvases go back to the ring's pool once handed over.
  const made1 = doc.made.length;
  run(9000);
  assert.equal(doc.made.length, made1, 'no new canvas once the clip is taken');
  // bitmaps: the hook is called once a frame; nothing read back here.
  cap.noteTrick('Dive');
  run(1100);
  let calls = 0;
  const g = await cap.takeFrames({ bitmaps: async (cv) => { calls++; return { stamp: cv.stamp }; } });
  assert.equal(g.bitmaps.length, cap.clip().n);
  assert.equal(calls, cap.clip().n);
});

// The guard: frames of the given length (ms, or a function of whether the last
// one was copied), as the page would step them.
function drive(g, ms, frame, st = { t: 0, copied: false }) {
  let copies = 0;
  for (const end = st.t + ms; st.t < end;) {
    st.t += typeof frame === 'function' ? frame(st.copied, st.t) : frame;
    st.copied = g.step(st.t);
    if (st.copied) { copies++; g.copied(st.copyMs || 0.1); }
  }
  return copies;
}

test('the guard: a fast page goes on after its trial; a slow one never copies a frame', () => {
  for (const ms of [1000 / 144, 1000 / 120, 1000 / 60, 21]) {
    const g = createGifGuard();
    assert.equal(drive(g, GUARD_WAIT_MS - 100, ms), 0, 'none before the wait is over');
    const st = { t: 0, copied: false };
    const h = createGifGuard();
    drive(h, 9000, ms, st);
    assert.equal(h.info().state, 'on', ms.toFixed(1) + ' ms');
    assert.equal(h.info().strikes, 0);
  }
  // 35 fps, and CI's 3 to 10 fps with frames of 1 s and more.
  for (const f of [1000 / 35, 100, 330, (c, t) => (Math.floor(t / 100) % 40 === 7 ? 1400 : 120)]) {
    const g = createGifGuard();
    assert.equal(drive(g, 120000, f), 0, 'never a copy');
    assert.equal(g.on(), false);
  }
  const g = createGifGuard();
  drive(g, 5000, 1000 / 30);
  assert.equal(g.slow(), true, 'and says why there is no clip');
  assert.equal(g.off(), false);
  const vs = createGifGuard();
  drive(vs, 5000, 310); // software GL, desktop size
  assert.equal(vs.slow(), true);
});

test('the guard: copies that cost frames, time or a long frame turn it off for good', () => {
  // A copy that takes the page from 60 to 50 fps: three trials, then off.
  const g = createGifGuard();
  drive(g, 60000, (copied) => (copied ? 20 : 1000 / 60));
  assert.equal(g.info().state, 'off'); assert.equal(g.info().why, 'frame rate');
  assert.equal(drive(g, 60000, 1000 / 60, { t: 1e6, copied: false }), 0, 'and it stays off');
  // Ryan's phone, 2026-12-21: its screen went from 120 to 60 Hz in the trial.
  // Not the copies' doing: tried again, no strike, and on.
  const v = createGifGuard();
  const sv = { t: 0, copied: false };
  drive(v, 2100, 1000 / 120, sv);
  for (const ms of [16.7, 15.5, 9.6, 13.2, 15.7, 17]) drive(v, 1010, ms, sv);
  assert.equal(v.info().strikes, 0, JSON.stringify(v.info()));
  drive(v, 7000, 1000 / 60, sv);
  assert.ok(v.on(), JSON.stringify(v.info()));
  // One copy of 60 ms: off at once.
  const h = createGifGuard();
  assert.equal(drive(h, 60000, 1000 / 60, { t: 0, copied: false, copyMs: 60 }), 1);
  assert.equal(h.info().why, 'long copy');
  // 3 ms a copy with the frame rate held (a phone with time to spare): off too.
  const k = createGifGuard();
  drive(k, 60000, 1000 / 60, { t: 0, copied: false, copyMs: 3 });
  assert.equal(k.info().state, 'off'); assert.equal(k.info().why, 'slow copy');
  // Every copy followed by a 150 ms frame (the GPU's, not the copy's own time): off.
  const w = createGifGuard();
  assert.ok(drive(w, 60000, (copied) => (copied ? 150 : 1000 / 60)) <= 6);
  assert.equal(w.info().state, 'off'); assert.equal(w.info().why, 'long frames');
  // A frame of 700 ms straight after a copy is a strike.
  const m = createGifGuard();
  const st = { t: 0, copied: false };
  drive(m, 9000, 1000 / 60, st);
  assert.ok(m.on() && st.copied);
  st.t += 700; m.step(st.t);
  assert.equal(m.info().strikes, 1); assert.equal(m.info().why, 'long frame'); assert.equal(m.on(), false);
  // A respawn's own long frame, 40 times, one in three after a copy: copying on.
  const r = createGifGuard();
  const sr = { t: 0, copied: false };
  drive(r, 9000, 1000 / 60, sr);
  for (let i = 0; i < 40; i++) {
    drive(r, 3000, 1000 / 60, sr);
    sr.t += 260; r.copied(0.1); if (i % 3 !== 1) { r.step(sr.t - 260 + 0.01); } r.step(sr.t);
  }
  assert.equal(r.on(), true, JSON.stringify(r.info())); assert.equal(r.info().strikes, 0);
  // The menu's gap is no frame.
  const q = createGifGuard();
  const sq = { t: 0, copied: false };
  drive(q, 9000, 1000 / 60, sq);
  q.skip(); sq.t += 30000; q.step(sq.t);
  assert.equal(q.on(), true); assert.equal(q.info().strikes, 0);
});

test('the guard: a page that slows for its own reasons stops copying, without a strike, and starts again', () => {
  const g = createGifGuard();
  const st = { t: 0, copied: false };
  drive(g, 9000, 1000 / 60, st);
  assert.ok(g.on());
  drive(g, 4000, 1000 / 48, st); // 60 to 48 fps, seen within two 2 s stretches
  assert.equal(g.on(), false); assert.equal(g.info().strikes, 0);
  drive(g, 5000, 1000 / 30, st);
  assert.ok(g.slow());
  drive(g, 14000, 1000 / 60, st);
  assert.ok(g.on(), 'back once the page is');
});

test('off: the ring lets its canvases go, the clip it made stays', async () => {
  const doc = fakeDoc();
  let t = 0, off = null;
  const guard = createGifGuard();
  const cap = createGifCapture({ document: doc, source: { width: 1502, height: 520, frame: 1 }, now: () => t, guard, onOff: (i) => { off = i; } });
  const run = (ms) => { for (const end = t + ms; t < end; t += 1000 / 60) cap.afterRender(); };
  run(14000);
  cap.noteTrick('Dive');
  run(1100);
  const c = cap.clip();
  assert.ok(c.n >= 52);
  const m = cap.memory();
  assert.equal(m.bytes, m.canvases * c.w * c.h * 4);
  run(9000);
  assert.ok(cap.memory().canvases <= 116, 'a ring and a clip at most: ' + cap.memory().canvases);
  guard.copied(80);
  run(100);
  assert.equal(off.state, 'off');
  assert.equal(cap.memory().canvases, c.n, 'only the clip is left');
  assert.equal(doc.made.filter((x) => x.width > 0).length, c.n);
  let pauses = 0;
  const f = await cap.takeFrames({ pause: async () => { pauses++; } });
  assert.equal(f.rgba.length, c.n);
  assert.ok(pauses >= c.n / 4 - 1, 'the page draws between them');
  assert.equal(cap.memory().canvases, 0);
  assert.equal(doc.made.filter((x) => x.width > 0).length, 0);
});

// Ryan's phone, 2026-12-21: flown in Angle, no GIF was ever offered. Its slides,
// gaps and orbits are called by the HUD's pops, not by an event of tricks.step.
test('the calls: every one the HUD puts up is seen once, by its name without the points', () => {
  const w = createCallWatch(), at = (busy, ...q) => w.see(busy, q);
  assert.equal(at(false, ''), '');
  assert.equal(at(true, 'SLIDE RIDE +60'), 'Slide Ride');
  assert.equal(at(true, 'SLIDE RIDE +60'), '', 'once');
  assert.equal(at(true, 'SLIDE RIDE +60', 'GAP'), 'Gap', 'one waiting behind it');
  assert.equal(at(true, 'GAP'), '', 'its turn to show is no new call');
  assert.equal(at(false, 'GAP'), '');
  assert.equal(at(true, 'GAP'), 'Gap', 'the same again');
  assert.equal(at(true, 'ORBIT AGAIN +0'), 'Orbit');
  assert.equal(at(true, 'Building Dive'), 'Building Dive', 'a trick name as it is');
});

test('the page: menu entry, J, the render and trick hooks; the detector untouched', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  // ok + test, not match: a miss would print the whole 800 KB page.
  const has = (re, why) => assert.ok(re.test(html), (why || 'sim.html') + ': ' + re);
  has( /<button class="menu-flight" id="menuGif" disabled>Fly a trick to share<\/button>/);
  has(/if\(e\.key\.toLowerCase\(\)==='j'&&!e\.repeat&&!e\.ctrlKey&&!e\.metaKey&&!e\.altKey\)\{if\(gifCap\)shareTrickGif\(\);return;\}/);
  has(/const SIM_KEYS=new Set\(\[[^\]]*'j'[^\]]*\]\)/);
  has(/renderer\.render\(scene,camera\);\}\r?\n  finally\{if\(yv\)yv\.visible=true;\}\r?\n[^\n]*\r?\n[^\n]*\r?\n  if\(gifCap\)\{if\(document\.body\.classList\.contains\('menu-open'\)\)gifCap\.skip\(\);else gifCap\.afterRender\(\);\}/, 'capture right after the render');
  has(/const trickEv=tricks\.step\(trickSample,dt\);[\s\S]{0,400}gifCap\.noteTrick\(trickName\(trickEv,tricks\.lastDir\(\),tricks\.lastLoops\(\)\)\)/);
  has(/if\(!gifShareOff\(location\.search\)&&[^)]*\)\)gifCap=createGifCapture\(/, '?nogif=1 makes no capture');
  has(/tricks\.frame\(\);\r?\n\s*if\(gifCap&&tricks&&!\(coach&&coach\.isActive\(\)\)\)noteGifCall\(\);/, 'the HUD calls, once a frame');
  assert.ok(!/preserveDrawingBuffer/.test(html), 'no preserveDrawingBuffer');
  const worker = readFileSync(join(root, 'sim-gif-worker.js'), 'utf8');
  assert.match(worker, /from '\.\/sim-gif-encode\.js\?v=[0-9a-f]{12}'/, 'the worker imports the stamped encoder');
  const vend = readFileSync(join(root, 'vendor/gifenc.esm.js'), 'utf8');
  assert.match(vend.slice(0, 600), /gifenc 1\.0\.3[\s\S]*MIT License[\s\S]*Matt DesLauriers/, 'licence header on top');
  assert.match(readFileSync(join(root, 'SIM-NOTICE.txt'), 'utf8'), /gifenc 1\.0\.3 by Matt DesLauriers \(MIT\)[\s\S]*vendor\/gifenc\.esm\.js/, 'the third-party list');
  const tricks = readFileSync(join(root, 'sim-tricks.js'), 'utf8');
  assert.ok(!/sim-gif|gifCap|GIF/.test(tricks), 'sim-tricks.js knows nothing of the GIF');
});
