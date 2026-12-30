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

// A pilot name saved before the page looks, so a test starts where a returning
// pilot does and not on the name box (tools/test_sim_front_door_page.mjs tests
// that). PILOT is the boards' own word for no name. Runs before the page's
// scripts at every load, so a test may clear the storage and load again. It is
// in TEST_CLOCK; a suite on the real clock puts it in front of its own script.
export const PILOT_SEED = `try{if(/^http/.test(location.protocol)&&!localStorage.getItem('quadmath_pilotName'))localStorage.setItem('quadmath_pilotName','PILOT');}catch(e){}\n`;
// The same for a suite whose browser starts on the page's own address, with no
// script before it. Put in for new documents (Chrome may still be on a blank
// one) and evaluated on this one: it saves the name, and answers the box if the
// page had already looked.
export const PILOT_PASS = `(()=>{${PILOT_SEED}const t=setInterval(()=>{const b=document.getElementById('nameAsk');
  if(!b||!(window._sim&&window._sim.door&&window._feel))return; // the page's own look is done in that same step
  if(b.classList.contains('show')){document.getElementById('askName').value='TestPilot';document.getElementById('askGo').click();}
  clearInterval(t);},20);return true;})()`;
export const TEST_CLOCK = PILOT_SEED + testClock(TEST_FRAME_MS);
