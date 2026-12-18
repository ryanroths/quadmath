// Share last trick: the page side. A ring of small frames copied off the WebGL
// canvas right after each render (createGifCapture), the clip around the
// last trick the detector called, the watermark drawn in JetBrains Mono
// (renderMark), and the worker that encodes it (gifShareEncode,
// sim-gif-worker.js). Off with ?nogif=1: the page then makes none of it.

export const GIF_FPS = 15;
export const GIF_W = 480;
// A portrait screen's frame stays at most this tall (the width shrinks to
// keep the aspect), so a phone held upright captures no more than a wide one.
export const GIF_MAX_H = 480;
export const GIF_RING_S = 4;
export const GIF_PRE_S = 2.5;
export const GIF_POST_S = 1;

// ?nogif=1 turns the feature off (no capture canvas, no menu entry, no key).
export function gifShareOff(search) {
  try { return new URLSearchParams(search || '').get('nogif') === '1'; } catch (e) { return false; }
}

// The capture size for a source of sw x sh: 480 wide, the source's aspect,
// at most GIF_MAX_H tall; even numbers.
export function gifSize(sw, sh) {
  if (!(sw > 0 && sh > 0)) return { w: GIF_W, h: 270 };
  let w = GIF_W, h = Math.round(GIF_W * sh / sw);
  if (h > GIF_MAX_H) { w = Math.round(GIF_MAX_H * sw / sh); h = GIF_MAX_H; }
  return { w: Math.max(2, w & ~1), h: Math.max(2, h & ~1) };
}

// quadmath-<trick>-<YYYYMMDD-HHMMSS>.gif (local time); the trick as a slug.
export function gifFileName(trick, date) {
  const d = date || new Date();
  const p = (n) => String(n).padStart(2, '0');
  const slug = String(trick || 'trick').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'trick';
  return 'quadmath-' + slug + '-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.gif';
}

export function gifMarkText(trick) {
  return 'quadmath.com/sim · ' + String(trick || '').toUpperCase();
}

// The frames of a ring (each {t, ...} in ms, oldest first) inside the clip
// around a trick called at callT: GIF_PRE_S before to GIF_POST_S after.
export function clipFrames(frames, callT, pre = GIF_PRE_S, post = GIF_POST_S) {
  const a = callT - pre * 1000, b = callT + post * 1000;
  return frames.filter((f) => f.t >= a && f.t <= b);
}

// The watermark for a w x h frame: "quadmath.com/sim · NAME" in JetBrains Mono,
// #FF4D1A, on a #0D0E12 pill at 78%, bottom-left. Straight-alpha RGBA, for
// sim-gif-encode.js blendMark. Drawn here (a worker has no page fonts).
export function renderMark(document, text, w, h) {
  const px = Math.max(10, Math.round(w / 40));
  const font = '500 ' + px + "px 'JetBrains Mono', ui-monospace, Consolas, monospace";
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = font;
  const tw = Math.ceil(g.measureText(text).width);
  const padX = Math.round(px * 0.7), padY = Math.round(px * 0.4);
  const mw = Math.min(w - 4, tw + padX * 2), mh = px + padY * 2;
  c.width = mw; c.height = mh;
  g.font = font;
  g.fillStyle = 'rgba(13,14,18,0.78)';
  const r = mh / 2;
  g.beginPath();
  g.moveTo(r, 0); g.lineTo(mw - r, 0); g.arc(mw - r, r, r, -Math.PI / 2, Math.PI / 2);
  g.lineTo(r, mh); g.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); g.closePath();
  g.fill();
  g.fillStyle = '#FF4D1A';
  g.textBaseline = 'middle';
  g.fillText(text, padX, mh / 2 + 0.5, mw - padX * 2);
  const img = g.getImageData(0, 0, mw, mh);
  const m = Math.round(px * 0.6);
  return { x: m, y: h - mh - m, w: mw, h: mh, data: img.data };
}

// The ring. afterRender() right after the frame's render (same task, so the
// WebGL canvas still holds the frame: no preserveDrawingBuffer); every
// 1000/GIF_FPS ms it draws the canvas into a small 2D canvas and keeps its
// ImageData, the last GIF_RING_S seconds of them. noteTrick(name) marks a
// trick; GIF_POST_S later (or at flush()) the frames around it become the
// clip, kept apart from the ring, so it outlives the ring's 4 s.
export function createGifCapture({ document, source, now = () => performance.now(), onClip = null }) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true, alpha: false });
  const interval = 1000 / GIF_FPS;
  let frames = [];
  let size = { w: 0, h: 0 };
  let due = 0;
  let pending = null;
  let clip = null;
  let clipN = 0;
  const stats = { n: 0, ms: 0, max: 0 };

  function finalize() {
    const p = pending;
    pending = null;
    const got = clipFrames(frames, p.t);
    if (got.length < 2) return;
    clip = { id: ++clipN, name: p.name, w: size.w, h: size.h, fps: GIF_FPS, frames: got.map((f) => f.img) };
    if (onClip) onClip(clip);
  }

  function afterRender() {
    const t = now();
    if (pending && t >= pending.t + GIF_POST_S * 1000) finalize();
    if (t < due) return;
    due = Math.max(due + interval, t - interval * 0.5);
    const t0 = performance.now();
    const sw = source.width, sh = source.height;
    if (!(sw > 0 && sh > 0)) return;
    const s = gifSize(sw, sh);
    if (s.w !== size.w || s.h !== size.h) {
      size = s;
      cv.width = s.w; cv.height = s.h;
      frames = [];
    }
    ctx.drawImage(source, 0, 0, s.w, s.h);
    frames.push({ t, img: ctx.getImageData(0, 0, s.w, s.h) });
    const old = t - GIF_RING_S * 1000;
    let k = 0;
    while (k < frames.length && frames[k].t < old) k++;
    if (k) frames.splice(0, k);
    const ms = performance.now() - t0;
    stats.n++; stats.ms += ms; if (ms > stats.max) stats.max = ms;
  }

  return {
    afterRender,
    noteTrick(name) {
      if (pending) finalize();
      pending = { name: String(name || 'Trick'), t: now() };
    },
    flush() { if (pending) finalize(); },
    clip: () => clip,
    pending: () => !!pending,
    ringLength: () => frames.length,
    size: () => ({ w: size.w, h: size.h }),
    // Capture cost: count, mean and worst ms of the draw + read (performance.now).
    stats: () => ({ n: stats.n, mean: stats.n ? stats.ms / stats.n : 0, max: stats.max }),
    resetStats() { stats.n = 0; stats.ms = 0; stats.max = 0; },
  };
}

// Encode a clip in the worker. onProgress(0..1). Resolves {blob, name, w, h,
// fps, frames, step, ms, bytes}. The frames are copied, so the clip can be
// encoded again.
export function gifShareEncode({ Worker, url, clip, mark, onProgress }) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(url, { type: 'module' }); } catch (e) { reject(e); return; }
    const frames = clip.frames.map((img) => img.data.slice().buffer);
    const markCopy = mark ? Object.assign({}, mark, { data: mark.data.slice() }) : null;
    w.onmessage = (e) => {
      const d = e.data || {};
      if (d.type === 'progress') { if (onProgress) onProgress(d.p); return; }
      w.terminate();
      if (d.type === 'done') resolve({ bytes: d.bytes, w: d.w, h: d.h, fps: d.fps, frames: d.frames, step: d.step, ms: d.ms });
      else reject(new Error(d.message || 'encode failed'));
    };
    w.onerror = (e) => { w.terminate(); reject(new Error((e && e.message) || 'worker failed')); };
    w.postMessage({ frames, w: clip.w, h: clip.h, fps: clip.fps, mark: markCopy, palette: 'global' }, frames);
  });
}
