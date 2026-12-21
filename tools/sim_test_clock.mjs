// A page clock on which no frame is ever TEST_FRAME_MS or longer, for the
// tests that fly a timed run in Chrome. A frame of 1 s or more ends a timed
// run (sim.html watchGap: RUN ENDED · PAUSED), and a slow runner draws such
// frames of its own (1.43 s seen in CI), so on the real clock these tests
// fail by the runner's speed. The rule itself is tested on the real clock:
// tools/test_sim_pause_latch_page.mjs, which must not use this.
//
// Put in before the page's scripts, and before any other wrapper of
// requestAnimationFrame (Page.addScriptToEvaluateOnNewDocument runs them in
// order). It sets the frame times and performance.now together. Between two
// frames the clock stops TEST_FRAME_MS after the first, and goes on from there
// at the next, so it never jumps and never goes back. A hidden tab draws no
// frames: there it is the real clock, less what was taken off before.
//
// testClock(ms) is the same clock with its own longest frame: a test that
// steers by what the page draws (a switch thrown at a point down a slide)
// needs frames far shorter than a hold, or a slow runner flies past the point.
export const TEST_FRAME_MS = 900;
export const testClock = (maxMs) => `(() => {
  const raf = window.requestAnimationFrame.bind(window), real = performance.now.bind(performance);
  const MAX = ${maxMs};
  let off = 0, seen = null, frame = null, out = 0;
  window.__realNow = real; // a test's own timing
  const now = () => { let t = real() - off; if (frame !== null && !document.hidden) t = Math.min(t, frame + MAX); out = Math.max(out, t); return out; };
  performance.now = now;
  document.addEventListener('visibilitychange', () => { frame = null; });
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (ts !== seen) {
      seen = ts;
      if (frame !== null && ts - off - frame > MAX) off = ts - frame - MAX;
      frame = ts - off;
    }
    cb(frame);
  });
})();`;
export const TEST_CLOCK = testClock(TEST_FRAME_MS);
