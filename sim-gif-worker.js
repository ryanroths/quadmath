// Share last trick: the GIF is encoded here, off the frame loop. The page
// (sim-gif.js gifShareEncode) posts the clip's frames (transferred), its size,
// fps and the watermark; this posts {type:'progress', p} as it goes, then
// {type:'done', bytes, w, h, fps, frames, step, ms} or {type:'error', message}.
import { encodeClip } from './sim-gif-encode.js?v=b24a1230f943';

self.onmessage = (e) => {
  const d = e.data || {};
  const t0 = performance.now();
  try {
    let lastP = -1;
    const r = encodeClip({
      frames: (d.frames || []).map((b) => new Uint8ClampedArray(b)),
      w: d.w,
      h: d.h,
      fps: d.fps,
      mark: d.mark || null,
      budget: d.budget,
      palette: d.palette,
      onProgress: (p) => {
        const q = Math.floor(p * 20);
        if (q !== lastP) { lastP = q; self.postMessage({ type: 'progress', p }); }
      },
    });
    const ms = performance.now() - t0;
    self.postMessage({ type: 'done', bytes: r.bytes, w: r.w, h: r.h, fps: r.fps, frames: r.frames, step: r.step, ms }, [r.bytes.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
