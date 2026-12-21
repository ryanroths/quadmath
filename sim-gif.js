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
const TAKE_AT_ONCE = 4;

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

// When the ring may copy frames. A copy must never cost a pilot frames, nor
// make the 1 s frame that ends a timed run (sim.html watchGap), so nothing is
// copied until the page has shown it has time to spare, and it stops by itself:
//   wait   no copies until GUARD_WAIT_MS at GUARD_READY_MS a frame or better
//          (45 fps, sim-looks.js's phone target); a slower page never copies
//   trial  a second off, a second on, three times: two pairs of three slower
//          with copies on is a strike. If its off seconds differ by a tenth
//          (a phone's screen going from 120 to 60 Hz by itself), that proves
//          nothing: the trial again, GUARD_RETRIES times at most
//   on     back to wait when 2 s run 15% slower than the trial's off seconds
//          or under 40 fps, whatever the cause: before the sim's auto quality
//          (sim-touch.js autoQualityStep, 3 s) would drop for it
//   off    after 3 strikes, one copy of GUARD_STALL_MS, or GUARD_LONGS frames
//          of GUARD_LONG_MS or more that each came right after a copy, with
//          none elsewhere: until the reload
// Also a strike: copies over GUARD_COPY_MS on average, or a frame of
// GUARD_STOP_MS or more right after a copy (1 s ends a timed run). A strike
// goes back to wait. The page has long frames of its own (a respawn takes
// about 200 ms on a fast desktop, copies or not), so one alone proves nothing
// and is left out of the means. Times in ms; step(t) once a frame.
export const GUARD_WAIT_MS = 2000;
export const GUARD_READY_MS = 1000 / 45;
export const GUARD_SLOW_MS = 1000 / 40;
export const GUARD_BLOCK_MS = 1000;
export const GUARD_PAIRS = 3;
export const GUARD_COPY_MS = 2;
export const GUARD_LONG_MS = 100;
export const GUARD_LONGS = 5;
export const GUARD_STOP_MS = 600;
export const GUARD_STALL_MS = 50;
export const GUARD_STRIKES = 3;
export const GUARD_RETRIES = 3;
export function createGifGuard() {
  let state = 'wait', strikes = 0, why = '', slow = false, base = 0, retries = 0;
  let last = null, copied = false;
  let n = 0, sum = 0;
  let blocks = [], trial = null;
  let copyN = 0, copyMs = 0;
  let longCopy = 0, longElse = 0;
  const clear = () => { n = 0; sum = 0; };
  const allow = () => state === 'on' || (state === 'trial' && blocks.length % 2 === 1);
  function strike(reason) {
    why = reason; strikes++;
    state = strikes >= GUARD_STRIKES ? 'off' : 'wait';
    blocks = []; copyN = 0; copyMs = 0;
    clear();
  }
  return {
    // A frame at t: may this one be copied?
    step(t) {
      if (state === 'off') return false;
      const dt = last === null ? null : t - last, after = copied;
      last = t; copied = false;
      if (dt === null) return allow();
      if (dt >= GUARD_LONG_MS) {
        if (state === 'wait') { slow = true; clear(); return false; }
        if (after) longCopy++; else longElse++;
        if (longCopy >= GUARD_LONGS && !longElse) { strikes = GUARD_STRIKES; strike('long frames'); }
        else if (after && dt >= GUARD_STOP_MS) strike('long frame');
        return allow();
      }
      n++; sum += dt;
      const mean = sum / n;
      if (state === 'wait' && sum >= GUARD_WAIT_MS) {
        slow = mean > GUARD_READY_MS;
        if (!slow) { state = 'trial'; blocks = []; }
        clear();
      } else if (state === 'trial' && sum >= GUARD_BLOCK_MS) {
        blocks.push(mean);
        clear();
        if (blocks.length === GUARD_PAIRS * 2) {
          let slower = 0;
          for (let i = 0; i < blocks.length; i += 2) if (blocks[i + 1] - blocks[i] > Math.max(0.5, blocks[i] * 0.05)) slower++;
          trial = blocks; blocks = [];
          base = (trial[0] + trial[2] + trial[4]) / 3;
          const off = trial.filter((v, i) => i % 2 === 0), spread = Math.max(...off) - Math.min(...off);
          if (slower * 2 <= GUARD_PAIRS) { state = 'on'; retries = 0; }
          else if (spread > Math.max(0.5, base * 0.1) && retries < GUARD_RETRIES) retries++; // state stays trial
          else { retries = 0; strike('frame rate'); }
        }
      } else if (state === 'on' && sum >= GUARD_WAIT_MS) {
        if (mean > GUARD_SLOW_MS || mean > base * 1.15 + 0.5) { state = 'wait'; why = 'slower page'; }
        clear();
      }
      return allow();
    },
    // A copy took ms on the page's thread.
    copied(ms) {
      copied = true;
      if (ms >= GUARD_STALL_MS) { strikes = GUARD_STRIKES; strike('long copy'); return; }
      copyN++; copyMs += ms;
      if (copyN >= 30) { if (copyMs / copyN > GUARD_COPY_MS) strike('slow copy'); copyN = 0; copyMs = 0; }
    },
    // The loop is not drawing the flight (menu, hidden tab): the gap is no frame.
    skip() { last = null; copied = false; },
    on: () => state === 'on',
    off: () => state === 'off',
    // Not copying for the page's own speed (the last 2 s asked were too slow).
    slow: () => state === 'wait' && slow,
    // trial: the last one's mean frame times, off and on in turn.
    info: () => ({ state, strikes, why, trial }),
  };
}

// The ring. afterRender() right after the frame's render (same task, so the
// WebGL canvas still holds the frame: no preserveDrawingBuffer); every
// 1000/GIF_FPS ms it draws the canvas into a small 2D canvas of its own and
// keeps the last GIF_RING_S seconds of them. A GPU copy, never read back on
// the frame loop: about 0.2 ms, where drawImage + getImageData each capture
// cost 2.5 ms, and a read back of a kept canvas 0.5 to 7 ms (it waits on the
// GPU). noteTrick(name) marks a trick; GIF_POST_S later (or at flush()) the
// canvases around it become the clip, kept apart from the ring so it outlives
// the ring's 4 s. createGifGuard says when it may copy at all; at off every
// canvas but the clip's is let go. takeFrames() hands them over once: as ImageBitmaps (read
// back in the worker, off the page's thread) or, without them, as RGBA.
export function createGifCapture({ document, source, now = () => performance.now(), onClip = null, onOff = null, guard = createGifGuard() }) {
  const pool = [];
  // A canvas: inRing while the ring holds it, held while a clip keeps it.
  const slot = (w, h) => {
    let c = pool.pop();
    if (!c || c.width !== w || c.height !== h) {
      c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.g = c.getContext('2d', { alpha: false });
    }
    c.inRing = true; c.held = 0;
    return c;
  };
  // A canvas's memory goes at once at 0 x 0 (iOS counts it until collected).
  const free = (c) => { c.width = 0; c.height = 0; };
  const release = (c) => { if (!c.inRing && !c.held) { if (guard.off()) free(c); else pool.push(c); } };
  const empty = () => { for (const f of frames) { f.cv.inRing = false; release(f.cv); } frames = []; };
  const interval = 1000 / GIF_FPS;
  let frames = [];
  let size = { w: 0, h: 0 };
  let due = 0;
  let pending = null;
  let clip = null;
  let clipN = 0;
  let wasOff = false;
  const stats = { n: 0, ms: 0, max: 0 };

  function drop(c) {
    if (!c || !c.src) return;
    for (const cv of c.src) { cv.held--; release(cv); }
    c.src = null;
  }

  function finalize() {
    const p = pending;
    pending = null;
    const got = clipFrames(frames, p.t);
    if (got.length < GIF_FPS) return; // under a second (copies had just begun): no clip of it
    for (const f of got) f.cv.held++;
    drop(clip);
    clip = { id: ++clipN, name: p.name, w: size.w, h: size.h, fps: GIF_FPS, n: got.length, src: got.map((f) => f.cv), spent: false };
    if (onClip) onClip(clip);
  }

  function afterRender() {
    const t = now();
    if (pending && t >= pending.t + GIF_POST_S * 1000) finalize();
    if (!guard.step(t)) {
      // Not copying: what the ring held would leave a gap in a later clip.
      if (frames.length) { if (pending) finalize(); empty(); }
      pending = null;
      if (guard.off() && !wasOff) {
        wasOff = true;
        for (const c of pool) free(c);
        pool.length = 0;
        if (onOff) onOff(guard.info());
      }
      return;
    }
    if (t < due) return;
    due = Math.max(due + interval, t - interval * 0.5);
    const t0 = performance.now();
    const sw = source.width, sh = source.height;
    if (!(sw > 0 && sh > 0)) return;
    const s = gifSize(sw, sh);
    if (s.w !== size.w || s.h !== size.h) {
      size = s;
      empty();
      for (const c of pool) free(c);
      pool.length = 0;
    }
    const c = slot(s.w, s.h);
    c.g.drawImage(source, 0, 0, s.w, s.h);
    frames.push({ t, cv: c });
    const old = t - GIF_RING_S * 1000;
    let k = 0;
    while (k < frames.length && frames[k].t < old) { frames[k].cv.inRing = false; release(frames[k].cv); k++; }
    if (k) frames.splice(0, k);
    const ms = performance.now() - t0;
    stats.n++; stats.ms += ms; if (ms > stats.max) stats.max = ms;
    guard.copied(ms);
  }

  return {
    afterRender,
    noteTrick(name) {
      if (!frames.length) return; // nothing kept: no clip of this one
      if (pending) finalize();
      pending = { name: String(name || 'Trick'), t: now() };
    },
    flush() { if (pending) finalize(); },
    // The last clip ({id, name, w, h, fps, n, spent}), or null.
    clip: () => clip,
    // The clip's frames, once (the clip is spent after it): {bitmaps} where
    // the page has createImageBitmap and OffscreenCanvas (the worker reads
    // them back), else {rgba}: ArrayBuffers read here. null for none.
    async takeFrames(opts = {}) {
      if (!clip || clip.spent) return null;
      const c = clip;
      c.spent = true;
      try {
        // A few at a time, the page's frames between them: 53 read backs in
        // one task could be the 1 s frame that ends a run.
        const out = [];
        for (let i = 0; i < c.src.length; i += TAKE_AT_ONCE) {
          const part = c.src.slice(i, i + TAKE_AT_ONCE);
          if (opts.bitmaps) out.push(...await Promise.all(part.map((cv) => opts.bitmaps(cv))));
          else out.push(...part.map((cv) => cv.g.getImageData(0, 0, c.w, c.h).data.buffer));
          if (opts.pause) await opts.pause();
        }
        return opts.bitmaps ? { bitmaps: out } : { rgba: out };
      } finally { drop(c); }
    },
    pending: () => !!pending,
    // The loop draws no flight (menu open, tab hidden): that gap is no frame.
    skip: () => guard.skip(),
    off: () => guard.off() || guard.slow(),
    guard: () => guard.info(),
    // What it holds: every canvas alive, 4 bytes a pixel.
    memory() {
      const all = new Set(pool);
      for (const f of frames) all.add(f.cv);
      if (clip && clip.src) for (const cv of clip.src) all.add(cv);
      return { canvases: all.size, bytes: all.size * size.w * size.h * 4 };
    },
    ringLength: () => frames.length,
    size: () => ({ w: size.w, h: size.h }),
    // Capture cost: count, mean and worst ms of a capture's draw (performance.now).
    stats: () => ({ n: stats.n, mean: stats.n ? stats.ms / stats.n : 0, max: stats.max }),
    resetStats() { stats.n = 0; stats.ms = 0; stats.max = 0; },
  };
}

// Encode a clip's frames in the worker: {bitmaps} (ImageBitmaps) or {rgba}
// (ArrayBuffers), transferred either way, so nothing is copied on the page's
// thread. onProgress(0..1). Resolves {bytes, w, h, fps, frames, step, ms}.
export function gifShareEncode({ Worker, url, frames, w: fw, h: fh, fps, mark, onProgress }) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(url, { type: 'module' }); } catch (e) { reject(e); return; }
    w.onmessage = (e) => {
      const d = e.data || {};
      if (d.type === 'progress') { if (onProgress) onProgress(d.p); return; }
      w.terminate();
      if (d.type === 'done') resolve({ bytes: d.bytes, w: d.w, h: d.h, fps: d.fps, frames: d.frames, step: d.step, ms: d.ms });
      else reject(new Error(d.message || 'encode failed'));
    };
    w.onerror = (e) => { w.terminate(); reject(new Error((e && e.message) || 'worker failed')); };
    const list = frames.bitmaps || frames.rgba;
    w.postMessage({ bitmaps: frames.bitmaps || null, frames: frames.rgba || null, w: fw, h: fh, fps, mark, palette: 'global' }, list);
  });
}

// The calls the HUD shows, read once a frame off sim-tricks.js popBusy() and
// popQueue(). Angle's own (a slide, a gap, an orbit) and a slide in Acro come
// from no event tricks.step returns. see() is the name of a call new since the
// last look ('' for none), without its points: 'SLIDE RIDE +60' is Slide Ride.
export function createCallWatch() {
  let n = 0, last = '';
  return {
    see(busy, queue) {
      const m = busy ? queue.length : 0, name = m ? queue[m - 1] : '';
      const fresh = m > 0 && (n === 0 || m > n || name !== last);
      n = m; last = name;
      return fresh ? callName(name) : '';
    },
  };
}
export function callName(pop) {
  const s = String(pop || '').replace(/ AGAIN \+0$| \+\d+$/, '');
  return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : s;
}
