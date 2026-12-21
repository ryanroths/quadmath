// The trick GIF's encoder (Share last trick): the clip's frames, the
// watermark blended in, a palette, gifenc. Pure: no DOM, so the page's worker
// (sim-gif-worker.js) and the Node test (tools/test_gif_share.mjs) run the
// same code. The capture side is sim-gif.js.
import { GIFEncoder, quantize, applyPalette } from './vendor/gifenc.esm.js?v=804ed1c004e3';

// The GIF must stay under this (a phone's share sheet and most chat apps take
// it); over it, the ladder drops fps, then width.
export const GIF_MAX_BYTES = 4 * 1024 * 1024;

// Tried in order until the GIF fits GIF_MAX_BYTES. fps: frames kept from the
// clip (it is captured at 15); scale: of the captured width (480).
export const GIF_LADDER = Object.freeze([
  { fps: 15, scale: 1 },
  { fps: 10, scale: 1 },
  { fps: 10, scale: 0.75 },
  { fps: 7.5, scale: 0.75 },
  { fps: 7.5, scale: 0.6 },
]);

// The frames to keep for fps out of a clip captured at srcFps: the one
// nearest each tick of the new rate, in order, none twice.
export function pickFrames(n, srcFps, fps) {
  if (!(fps < srcFps)) return Array.from({ length: n }, (_, i) => i);
  const out = [];
  const step = srcFps / fps;
  for (let x = 0; Math.round(x) < n; x += step) {
    const i = Math.round(x);
    if (out[out.length - 1] !== i) out.push(i);
  }
  return out;
}

// RGBA src (sw x sh) to dw x dh by averaging the source box under each
// destination pixel (a downscale; an upscale samples the nearest).
export function scaleRGBA(src, sw, sh, dw, dh) {
  if (sw === dw && sh === dh) return src;
  const out = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw, fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.min(sh, Math.floor((y + 1) * fy)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.min(sw, Math.floor((x + 1) * fx)));
      let r = 0, g = 0, b = 0, c = 0;
      for (let yy = y0; yy < y1; yy++) {
        let p = (yy * sw + x0) * 4;
        for (let xx = x0; xx < x1; xx++, p += 4) { r += src[p]; g += src[p + 1]; b += src[p + 2]; c++; }
      }
      const o = (y * dw + x) * 4;
      out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c; out[o + 3] = 255;
    }
  }
  return out;
}

// The watermark (mark: {x, y, w, h, data}: straight-alpha RGBA, drawn on the
// page in JetBrains Mono, sim-gif.js renderMark) over one frame, in place.
export function blendMark(rgba, w, h, mark) {
  if (!mark || !mark.data) return rgba;
  const md = mark.data;
  for (let my = 0; my < mark.h; my++) {
    const y = mark.y + my;
    if (y < 0 || y >= h) continue;
    for (let mx = 0; mx < mark.w; mx++) {
      const x = mark.x + mx;
      if (x < 0 || x >= w) continue;
      const s = (my * mark.w + mx) * 4;
      const a = md[s + 3];
      if (!a) continue;
      const d = (y * w + x) * 4;
      const k = a / 255, j = 1 - k;
      rgba[d] = md[s] * k + rgba[d] * j;
      rgba[d + 1] = md[s + 1] * k + rgba[d + 1] * j;
      rgba[d + 2] = md[s + 2] * k + rgba[d + 2] * j;
      rgba[d + 3] = 255;
    }
  }
  return rgba;
}

// One palette for the whole clip: quantized from a sample of every frame's
// pixels (at most about 160k of them), so one quantize instead of one a frame.
function globalPalette(frames, w, h) {
  const px = w * h;
  const want = 160000;
  const stride = Math.max(1, Math.floor((px * frames.length) / want));
  const sample = new Uint8ClampedArray(Math.ceil((px * frames.length) / stride) * 4 + 4);
  let o = 0, k = 0;
  for (const f of frames) {
    for (; k < px; k += stride) {
      const p = k * 4;
      sample[o] = f[p]; sample[o + 1] = f[p + 1]; sample[o + 2] = f[p + 2]; sample[o + 3] = 255;
      o += 4;
    }
    k -= px;
  }
  return quantize(sample.subarray(0, o), 256);
}

// frames: RGBA arrays of w x h, already marked and scaled. palette 'global'
// (one for the clip) or 'frame' (one a frame). Returns the GIF's bytes.
export function encodeGif(frames, w, h, opts = {}) {
  const fps = opts.fps || 15;
  const delay = Math.round(1000 / fps);
  const onProgress = opts.onProgress || null;
  const gif = GIFEncoder();
  const pal = opts.palette === 'frame' ? null : globalPalette(frames, w, h);
  for (let i = 0; i < frames.length; i++) {
    const palette = pal || quantize(frames[i], 256);
    const index = applyPalette(frames[i], palette);
    // A global palette goes with the first frame only (gifenc writes a
    // palette given on a later frame as that frame's local table).
    gif.writeFrame(index, w, h, { palette: pal && i > 0 ? null : palette, delay, repeat: 0 });
    if (onProgress) onProgress((i + 1) / frames.length);
  }
  gif.finish();
  return gif.bytes();
}

// The clip (frames: RGBA arrays w x h captured at fps) to a GIF under
// budget: the watermark on each frame, then the ladder's steps until one
// fits (the last step's GIF if none does). onProgress(0..1) across steps.
export function encodeClip({ frames, w, h, fps = 15, mark = null, budget = GIF_MAX_BYTES, palette = 'global', onProgress = null }) {
  if (!frames || !frames.length) throw new Error('no frames');
  const marked = frames.map((f) => blendMark(new Uint8ClampedArray(f), w, h, mark));
  let last = null;
  for (let s = 0; s < GIF_LADDER.length; s++) {
    const step = GIF_LADDER[s];
    const keep = pickFrames(marked.length, fps, Math.min(fps, step.fps));
    const dw = Math.max(2, Math.round(w * step.scale)), dh = Math.max(2, Math.round(h * step.scale));
    const use = keep.map((i) => scaleRGBA(marked[i], w, h, dw, dh));
    const outFps = Math.min(fps, step.fps);
    const bytes = encodeGif(use, dw, dh, {
      fps: outFps,
      palette,
      onProgress: onProgress ? (p) => onProgress(Math.min(0.99, (s + p) / (s + 1))) : null,
    });
    last = { bytes, w: dw, h: dh, fps: outFps, frames: use.length, step: s };
    if (bytes.length <= budget) break;
  }
  if (onProgress) onProgress(1);
  return last;
}
