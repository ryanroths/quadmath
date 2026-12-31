// The first-flight card: on the first arm attempt, "Throttle up to fly · Full
// stick to flip back over · Esc for menu"; with no controller 3 s into the
// flying page, the keyboard layout as an image card (from the first moment for
// a pilot who chose Fly with keyboard, and kept through the first arm).
// Dismissed by any stick or key. Once per profile for each kind of input
// (keyboard, touch, controller), never shown again on that input.
//   - In node: the card's rules (sim-feel.js stepFirstFlight) and its storage.
//   - In headless Chrome, a fresh profile each: a fake TX16S (the card on the
//     first throttle raise, armed or not; it does not pause the flight; gone
//     on the stick; never again, across a reload), a TX16S awake before the
//     page loads with its throttle at the bottom (there at the page's first
//     look, or handed over by gamepadconnected after its scripts: the first
//     throttle-up arms and shows the card), the keyboard through the
//     real launch path (Enter on Fly with keyboard, which has the focus; the
//     layout image at once, there through the W that arms; then the same
//     profile opened again with the TX16S awake: its card), a keyboard pilot
//     who arms on Space (the layout, no text card), the keyboard's arming (W
//     held at once arms and climbs; a tap of W, then W; Space, then W; W
//     while Betaflight loads, then W; a Tune slider moved with the mouse,
//     then W; Tune's number boxes let go on Enter and Esc; the replay's scrub
//     and the menu's volume moved with the mouse, then Space and Esc), touch,
//     and a radio on its own switches (no card: the throttle is not its arm).
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spawnBrowser } from './browser_guard.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  FIRST_FLIGHT_KEY, FIRST_FLIGHT_TEXT, FIRST_FLIGHT_KEYS_IMG, FIRST_FLIGHT_KEYS_ALT, FIRST_FLIGHT_KEYS_AFTER_S, FIRST_FLIGHT_MIN_S,
  loadFirstFlight, saveFirstFlight, stepFirstFlight, firstFlightInput, FIRST_FLIGHT_SEEN,
} from '../sim-feel.js';
import { SWITCHES_PREFIX, sanitizeId } from '../sim-touch.js';
import { PILOT_SEED } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TX = 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)';

function memStore(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

const DT = 0.004;
// Nothing shown yet.
const NONE = { keys: false, keyboard: false, touch: false, controller: false };
const REST = { r: 0, p: 0, y: 0, t: 0 };
// Step the card for some seconds of 4 ms samples; returns the state, what
// shows, what is seen, and when the card on screen changed.
function run(from, seconds, sample) {
  let state = from.state || {}, seen = from.seen || NONE, show = state.show || null;
  const changes = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const s = typeof sample === 'function' ? sample(i * DT) : sample;
    const out = stepFirstFlight(state, { dt: DT, seen, stick: REST, ...s });
    if (out.show !== show) changes.push([out.show, +((i + 1) * DT).toFixed(3)]);
    state = out.state; seen = out.seen; show = out.show;
  }
  return { state, seen, show, changes };
}
const once = (flag) => (t) => ({ [flag]: t === 0 });

test('the card says what the owner wrote, and its storage round-trips', () => {
  assert.equal(FIRST_FLIGHT_TEXT, 'Throttle up to fly · Full stick to flip back over · Esc for menu');
  assert.equal(FIRST_FLIGHT_KEYS_AFTER_S, 3);
  assert.ok(existsSync(join(root, FIRST_FLIGHT_KEYS_IMG)), 'the keyboard layout image is in the repo');
  const svg = readFileSync(join(root, FIRST_FLIGHT_KEYS_IMG), 'utf8');
  for (const k of ['>W<', '>A<', '>S<', '>D<', '>Space<', '>Esc<', '>R<', '>P<', 'throttle', 'yaw', 'pitch', 'roll', 'respawn', 'new pack', 'menu']) {
    assert.ok(svg.includes(k), `the layout shows ${k}`);
  }
  assert.match(FIRST_FLIGHT_KEYS_ALT, /W and S throttle/);
  assert.match(FIRST_FLIGHT_KEYS_ALT, /P new pack/);
  const store = memStore();
  assert.deepEqual(FIRST_FLIGHT_SEEN, ['keys', 'keyboard', 'touch', 'controller']);
  assert.deepEqual(loadFirstFlight(store), NONE, 'a fresh profile');
  saveFirstFlight({ ...NONE, controller: true }, store);
  assert.equal(store.getItem(FIRST_FLIGHT_KEY), 'controller');
  assert.deepEqual(loadFirstFlight(store), { ...NONE, controller: true });
  saveFirstFlight({ ...NONE, keys: true, keyboard: true, controller: true }, store);
  assert.equal(store.getItem(FIRST_FLIGHT_KEY), 'keys,keyboard,controller');
  assert.deepEqual(loadFirstFlight(store), { ...NONE, keys: true, keyboard: true, controller: true });
  assert.deepEqual(loadFirstFlight(memStore({ [FIRST_FLIGHT_KEY]: 'junk' })), NONE);
  // The input a pilot is on.
  assert.equal(firstFlightInput({}), 'keyboard');
  assert.equal(firstFlightInput({ touch: true }), 'touch');
  assert.equal(firstFlightInput({ controller: true }), 'controller');
  assert.equal(firstFlightInput({ controller: true, touch: true }), 'controller', 'a radio on a phone');
});

test('the first arm attempt shows the card, once; a controller never gets the keyboard layout', () => {
  let r = run({}, 5, { controller: true });
  assert.equal(r.show, null, 'no attempt, a controller: nothing, however long');
  assert.deepEqual(r.seen, NONE);
  r = run(r, 0.1, (t) => ({ controller: true, attempt: t === 0 }));
  assert.equal(r.show, 'card', 'the attempt shows it');
  assert.deepEqual(r.seen, { ...NONE, controller: true }, 'seen as soon as it is shown');
  // No input: it stays.
  r = run(r, 10, { controller: true });
  assert.equal(r.show, 'card', 'there until a stick or key');
  r = run(r, 0.02, (t) => ({ controller: true, key: t === 0 }));
  assert.equal(r.show, null, 'a key takes it away');
  r = run(r, 1, (t) => ({ controller: true, attempt: t === 0 }));
  assert.equal(r.show, null, 'never again');
});

test('any stick or key dismisses it, but not before it can be read', () => {
  const shown = () => run({}, 0.004, { controller: true, attempt: true });
  // The throttle that raised it keeps moving: gone at the minimum time.
  let r = run(shown(), 4, (t) => ({ controller: true, stick: { ...REST, t: Math.min(1, 0.06 + t) } }));
  assert.equal(r.changes.length, 1);
  assert.equal(r.changes[0][0], null);
  assert.ok(Math.abs(r.changes[0][1] - FIRST_FLIGHT_MIN_S) < 0.02, `gone at ${r.changes[0][1]} s`);
  // A key in the first second: the same.
  r = run(shown(), 4, (t) => ({ controller: true, key: Math.abs(t - 0.5) < 0.002 }));
  assert.ok(Math.abs(r.changes[0][1] - FIRST_FLIGHT_MIN_S) < 0.02, `a key at 0.5 s: gone at ${r.changes[0][1]} s`);
  // Each stick, after the minimum: at once.
  for (const k of ['r', 'p', 'y', 't']) {
    r = run(shown(), 3, { controller: true });
    assert.equal(r.show, 'card');
    r = run(r, 0.02, { controller: true, stick: { ...REST, [k]: k === 't' ? 0.5 : -0.5 } });
    assert.equal(r.show, null, `the ${k} stick`);
  }
  // Stick noise is not a move.
  r = run(shown(), 5, { controller: true, stick: { r: 0.05, p: -0.04, y: 0.03, t: 0.02 } });
  assert.equal(r.show, 'card');
});

test('no controller after 3 s: the keyboard layout; not on touch, not once armed', () => {
  let r = run({}, 2.9, {});
  assert.equal(r.show, null, 'not before 3 s');
  r = run(r, 0.2, {});
  assert.equal(r.show, 'keys', 'the layout');
  assert.deepEqual(r.seen, { ...NONE, keys: true });
  r = run(r, 5, {});
  assert.equal(r.show, 'keys', 'there until a key');
  r = run(r, 0.02, once('key'));
  assert.equal(r.show, null);
  // Then an arm on the keys: the layout carried the line, no second card.
  r = run(r, 1, once('attempt'));
  assert.equal(r.show, null);
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true });
  // A controller or touch never gets it.
  assert.equal(run({}, 10, { controller: true }).show, null);
  assert.equal(run({}, 10, { touch: true }).show, null);
  assert.deepEqual(run({}, 10, { touch: true }).seen, NONE, 'and it is not used up');
  // Flying on the keys by 3 s: no layout, and none later.
  r = run({}, 1, once('attempt'));
  assert.equal(r.show, 'card', 'the arm attempt card first');
  r = run(r, 4, (t) => ({ armed: true, key: Math.abs(t - 3) < 0.002 }));
  assert.equal(r.show, null);
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true }, 'the layout is not needed');
  assert.equal(run(r, 10, {}).show, null);
});

test('Fly with keyboard chosen (keysAtOnce): the layout at once; no key takes it before the first arm, nor the W that arms', () => {
  const K = { keysAtOnce: true };
  let r = run({}, DT, K);
  assert.equal(r.show, 'keys', 'from the first sample');
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true }, 'the layout uses up the keyboard card');
  // Keys, the arrows and W (the throttle moves) before any arm: it stays.
  r = run(r, 4, (t) => ({ ...K, key: Math.abs(t - 1) < 0.002 || Math.abs(t - 3) < 0.002, stick: { ...REST, r: t > 2 ? 1 : 0 } }));
  assert.equal(r.show, 'keys', 'keys before the first arm do not take it away');
  // The W that arms (an attempt, then armed, the throttle up): still up, and no second card.
  r = run(r, 0.5, (t) => ({ ...K, attempt: t === 0, armed: t > 0.1, key: t === 0, stick: { ...REST, t: 0.5 } }));
  assert.equal(r.show, 'keys', 'the W that arms leaves it up');
  r = run(r, 1.9, { ...K, armed: true, stick: { ...REST, t: 0.5 } });
  assert.equal(r.show, 'keys', 'under 2.5 s armed: still up');
  // 2.5 s armed, with the throttle up from where it was (a stick that moved): gone.
  r = run(r, 0.3, { ...K, armed: true, stick: { ...REST, t: 0.5 } });
  assert.equal(r.show, null, 'gone once it has been armed 2.5 s, on the throttle that is up');
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true });
  assert.equal(run(r, 3, (t) => ({ ...K, attempt: t === 0 })).show, null, 'a later attempt on the keys: no second card');
  // An arm attempt in the very first sample: the layout, not the text card.
  r = run({}, DT, { ...K, attempt: true });
  assert.equal(r.show, 'keys');
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true });
  // A controller that wakes takes it away (as without keysAtOnce), once it has been up 2.5 s.
  r = run({}, 1, K);
  r = run(r, 2, { ...K, controller: true });
  assert.equal(r.show, null);
  // Without keysAtOnce: the 3 s layout, gone on a key, as before.
  assert.equal(run({}, 2.9, {}).show, null);
});

test('one card for each input: the keys used up, a radio and touch sticks still get theirs', () => {
  // The keyboard layout, a key, then W: the keyboard's card is used up unseen.
  let r = run({}, 3.1, {});
  r = run(r, 3, once('key'));
  r = run(r, 1, once('attempt'));
  assert.equal(r.show, null);
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true });
  // The page is opened again with a radio awake: its first throttle-up.
  r = run({ seen: r.seen }, 5, { controller: true });
  assert.equal(r.show, null, 'not before the throttle moves');
  r = run(r, 0.1, (t) => ({ controller: true, attempt: t === 0 }));
  assert.equal(r.show, 'card', 'the radio gets the card');
  assert.deepEqual(r.seen, { ...NONE, keys: true, keyboard: true, controller: true });
  r = run(r, 3, (t) => ({ controller: true, stick: { ...REST, t: 0.5 } }));
  assert.equal(r.show, null);
  r = run(r, 1, (t) => ({ controller: true, attempt: t === 0 }));
  assert.equal(r.show, null, 'once: not on its second');
  // Touch sticks on the same profile: theirs.
  r = run({ seen: r.seen }, 0.1, (t) => ({ touch: true, attempt: t === 0 }));
  assert.equal(r.show, 'card', 'touch gets the card');
  assert.deepEqual(r.seen, { keys: true, keyboard: true, touch: true, controller: true });
  // A pilot who saw the card on a radio first, then flies the keys: the layout, and no second card after it.
  r = run({}, 0.1, (t) => ({ controller: true, attempt: t === 0 }));
  r = run(r, 3, (t) => ({ controller: true, stick: { ...REST, t: 0.5 } }));
  r = run({ seen: r.seen }, 3.1, {});
  assert.equal(r.show, 'keys', 'the keyboard layout is still new to them');
  r = run(r, 3, once('key'));
  r = run(r, 1, once('attempt'));
  assert.equal(r.show, null);
  // And one who arms on the keys at once gets the card there too.
  r = run({ seen: { ...NONE, controller: true } }, 0.1, once('attempt'));
  assert.equal(r.show, 'card', 'the keys get the card');
});

test('the keyboard layout, then a radio: its first arm attempt still gets the card', () => {
  let r = run({}, 3.1, {});
  assert.equal(r.show, 'keys');
  // The radio wakes: that is the stick that takes the layout away.
  r = run(r, 3, { controller: true });
  assert.equal(r.show, null, 'gone when the controller turns up');
  r = run(r, 0.1, (t) => ({ controller: true, attempt: t === 0 }));
  assert.equal(r.show, 'card');
  // An attempt that failed on the keys, the card dismissed, still not armed: the layout follows.
  r = run({}, 0.5, once('attempt'));
  assert.equal(r.show, 'card');
  r = run(r, 3, (t) => ({ key: Math.abs(t - 2.6) < 0.002 }));
  assert.equal(r.show, 'keys', 'the layout after the card');
});

test('the page: the card element, hidden behind the menus and out of the screenshots', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(html, /<div id="firstFlight" role="status" aria-live="polite"><\/div>/);
  assert.match(html, /#firstFlight\{[^}]*pointer-events:none/, 'never in the way of a click');
  assert.match(html, /body\.menu-open #firstFlight,body\.builder-on #firstFlight,body\.calibrating #firstFlight\{display:none\}/);
  assert.match(html, /if\(simPaused\(\)\)\{lastPollUs=null;return;\}/, 'stepped only while flying');
  assert.match(html, /lastPollUs=tUs;\s+\/\/[^\n]*\n\s+tickFirstFlight\(dt\);\s+readInput\(dt\);/, 'on each poll the page reads, with its input time');
  for (const f of ['tools/test_sim_map_boot.mjs', 'tools/capture_sim_shots.mjs']) {
    assert.match(readFileSync(join(root, f), 'utf8'), /'toast','panel','firstFlight'\]/, f + ' hides it before a screenshot');
  }
});

// ---- headless Chrome ----

function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function mime(p) {
  return ({
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp', '.hdr': 'application/octet-stream',
    '.mp3': 'audio/mpeg', '.ktx2': 'image/ktx2',
  })[extname(p)] || 'application/octet-stream';
}

async function serveRoot() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': mime(file) }); res.end(readFileSync(file)); }
    catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  return { server, port: server.address().port };
}

let cdpSeq = 0;
function cdp(ws, method, params) {
  const id = ++cdpSeq;
  ws.send(JSON.stringify({ id, method, params: params || {} }));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 45000);
    function on(msg) {
      try {
        const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
        if (o.id === id) {
          clearTimeout(t);
          ws.removeEventListener('message', on);
          if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error)));
          else resolve(o.result || {});
        }
      } catch (e) { /* ignore */ }
    }
    ws.addEventListener('message', on);
  });
}

async function evaluate(ws, expression) {
  const r = await cdp(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text));
  return r.result ? r.result.value : undefined;
}

// Chrome's renderer and GPU processes outlive a killed parent on Windows.
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* ignore */ } }
}

// Before the page's scripts: navigator.getGamepads() with one fake pad, as
// Chrome reports it (as tools/test_sim_easy_mode.mjs). A TX16S: roll, pitch,
// throttle, yaw, AUX1..AUX4.
const FAKE_PADS = String.raw`(() => {
  const KEY = '__fakePads';
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { /* none */ }
  const pads = window.__pads = saved || { on: false, id: '', mapping: '', axes: [], buttons: 0 };
  const make = () => ({ id: pads.id, index: 0, mapping: pads.mapping, connected: true, timestamp: performance.now(), axes: pads.axes.slice(),
    buttons: Array.from({ length: 24 }, () => ({ pressed: false, touched: false, value: 0 })) });
  // afterBoot: as Chrome hands over a radio that was awake before the page was
  // opened. getGamepads() is empty while the page's scripts run; this many ms
  // after they have, the pad is there and gamepadconnected fires. Without it
  // the pad is there from the first call.
  // The page's own Easy-mode hold of the throttle at the bottom (sim-3d.js
  // stepEasyArm), and what it was when the pad was handed over. It counts
  // only while the page reads the sticks as safe, so once it has risen since
  // the handover, the page has read this radio with its throttle down.
  const lowS = () => {
    try { const a = window._sim && window._sim.easy && window._sim.easy().arm; return a ? +a.lowS || 0 : 0; } catch (e) { return 0; }
  };
  let there = !(pads.afterBoot >= 0);
  let handedLowS = there ? 0 : null;
  if (!there) {
    const iv = setInterval(() => {
      if (!window._feel) return;
      clearInterval(iv);
      setTimeout(() => { there = true; window.dispatchEvent(new Event('gamepadconnected')); handedLowS = lowS(); }, pads.afterBoot);
    }, 4);
  }
  // raiseAt: this many ms after the page's scripts have run, the throttle goes
  // to 60% by itself: a pilot who throttles up while the page is still
  // loading, before a test could. The raise is on wall time, as a pilot's hand
  // is, wherever it lands in the load (on a slow runner, near the moment the
  // Betaflight core takes over): how soon the card follows it is what the
  // case measures. One condition only: the page must have read this radio
  // with its throttle down at least once since it was handed over. The page's
  // arm gate keeps a throttle that is up when it first reads a radio at zero
  // until it has been down (sim.html readInput), so to the page a raise before
  // that first read is no throttle-up at all; on a slow CI runner a raise
  // 300 ms in came before it, and no card could follow. The sign of that read
  // is the page's own Easy-mode hold count (sim-3d.js stepEasyArm): it grows
  // only on polls that read the sticks as safe, so once it has grown since the
  // handover, the page has read the radio down. It is latched: a later reset
  // of the count (the Betaflight core re-places the quad when it takes over)
  // does not hold the raise back. Where the page has read the radio by
  // raiseAt, the raise is at raiseAt exactly; where it has not, the log shows
  // it (readAt later than feelAt + raiseAt). __early: when the scripts had
  // run, when the page had read the radio down, when the Betaflight core was
  // first seen flying, when the throttle went up (on which core, at what hold
  // count), when the card came up and how long it has been on screen since.
  // raisedLive, shownLive: the card's own clock (the page's count of the input
  // time it has read, _sim.firstFlight().liveS, in s) when the throttle went
  // up and at the poll that painted the card (a MutationObserver runs in that
  // poll's task). The card is stepped on the input polls the page reads, so
  // that is the clock "on that throttle-up" is timed on: where the main thread
  // is busy (the Betaflight core taking over on a slow runner) the page reads
  // its input a few times a second, and the wall time to the card is the wall
  // time to its second read, whatever the card does.
  if (pads.raiseAt >= 0) {
    const iv = setInterval(() => {
      if (!window._feel) return;
      clearInterval(iv);
      const t0 = performance.now();
      const early = window.__early = { feelAt: t0, readAt: null, bfAt: null, raisedAt: null, core: null, lowS: null, shownAt: null, cardMs: 0, raisedLive: null, shownLive: null };
      const liveS = () => { try { return +window._sim.firstFlight().liveS; } catch (e) { return null; } };
      const cardEl = document.getElementById('firstFlight');
      const mo = new MutationObserver(() => {
        if (early.shownLive === null && cardEl.classList.contains('show')) { early.shownLive = liveS(); mo.disconnect(); }
      });
      mo.observe(cardEl, { attributes: true, attributeFilter: ['class'] });
      const readDown = () => {
        if (early.readAt === null && handedLowS !== null && lowS() > handedLowS) early.readAt = performance.now();
        return early.readAt !== null;
      };
      const read = setInterval(() => { if (readDown()) clearInterval(read); }, 4);
      const raise = () => {
        if (!readDown()) return false;
        pads.axes[2] = 0.2;
        early.raisedAt = performance.now();
        early.raisedLive = liveS();
        early.lowS = lowS();
        early.core = window._sim && window._sim.core ? window._sim.core() : null;
        return true;
      };
      setTimeout(() => {
        if (raise()) return;
        const late = setInterval(() => { if (raise()) clearInterval(late); }, 4);
      }, pads.raiseAt);
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        if (early.bfAt === null && window._sim && window._sim.core && window._sim.core() === 'bf') early.bfAt = now;
        const el = document.getElementById('firstFlight');
        if (el && el.classList.contains('show') && getComputedStyle(el).display !== 'none') {
          if (early.shownAt === null) early.shownAt = now;
          early.cardMs += now - last;
        }
        last = now;
      }, 50);
    }, 4);
  }
  Object.defineProperty(Navigator.prototype, 'getGamepads', {
    configurable: true,
    value() {
      try { sessionStorage.setItem(KEY, JSON.stringify(pads)); } catch (e) { /* ignore */ }
      return [pads.on && there ? make() : null, null, null, null];
    },
  });
})()`;

// In the page: the sticks, the card as the pilot sees it, waiting on it.
const PAGE = String.raw`(() => {
  const s = window._sim;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { if (fn()) return true; await wait(8); }
    return !!fn();
  };
  const axis = (i, v) => { window.__pads.axes[i] = v; };
  const thr = (t) => axis(2, t * 2 - 1);
  function card() {
    const el = document.getElementById('firstFlight');
    const img = el.querySelector('img');
    const box = el.getBoundingClientRect();
    return {
      on: el.classList.contains('show') && getComputedStyle(el).display !== 'none' && box.width > 0,
      kind: el.dataset.kind || '',
      text: el.firstChild ? el.firstChild.textContent : '',
      img: img ? { src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0, alt: img.alt, w: Math.round(img.getBoundingClientRect().width) } : null,
      inView: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
      clicks: getComputedStyle(el).pointerEvents,
      saved: localStorage.getItem('quadmathSimFirstFlight'),
      seen: s.firstFlight().seen,
    };
  }
  // The clocks the page's own timers run on, in ms. Wall time is none of
  // them: where the sim runs slow (a CI runner at half speed) a second of
  // any of these is two of the wall's.
  //   sim: the core's flight time (the ticks it has run).
  //   live: the card's count of the flying page, the input polls' time. It
  //     stops once this input has nothing left to show.
  //   up: the card's count of its own time on screen.
  const sim = () => s.coreState().flightMs;
  const live = () => s.firstFlight().liveS * 1000;
  const up = () => s.firstFlight().shownS * 1000;
  const ceiling = (ms, ceil) => ceil || Math.min(15000, ms * 3 + 3000);
  // fn comes true within ms on that clock. The wall ceiling is for a page
  // that has stopped: running out of it fails, as running out of the clock does.
  const within = async (clock, fn, ms, ceil) => {
    const c0 = clock(), w0 = performance.now(), wallMs = ceiling(ms, ceil);
    while (performance.now() - w0 < wallMs) { if (fn()) return true; if (clock() - c0 >= ms) break; await wait(8); }
    return !!fn();
  };
  // ms on that clock have passed: true, or false if the wall ceiling came first.
  const passed = (clock, ms, ceil) => { const c0 = clock(); return until(() => clock() - c0 >= ms, ceiling(ms, ceil)); };
  // The card comes up within ms of the card's clock; goes within ms of the sim's.
  const shownIn = (ms, ceil) => within(live, () => card().on, ms, ceil);
  const goneIn = (ms, ceil) => within(sim, () => !card().on, ms, ceil);
  // The page's own Easy-mode hold of the throttle down (sim-3d.js stepEasyArm),
  // in the page's input time. A test that raises after a fixed wall time
  // raises too soon where frames are slow (a CI runner): the page counts the
  // hold only on the polls it accepts, so 1300 ms of wall time can be 0.2 s
  // of hold there. Raising on the page's own count drives it as a pilot does.
  const lowS = () => { const e = s.easy && s.easy().arm; return e ? +e.lowS || 0 : 0; };
  const held = (sec, ms) => until(() => lowS() >= sec, ms || 30000);
  const paused = () => document.body.classList.contains('menu-open') || !!(window._feel && window._feel.promptOpen);
  window.__ff = { s, wait, until, axis, thr, card, paused, lowS, held, sim, live, up, within, passed, shownIn, goneIn };
  return true;
})()`;

test('the first-flight card in Chrome', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') {
    t.skip('SKIP_CHROME_BOOT');
    return;
  }
  const { server, port } = await serveRoot();

  // A pass: a fresh Chrome profile, the given pad and localStorage, the page.
  async function pass(query, seed, flow) {
    const profile = mkdtempSync(join(tmpdir(), 'qm-first-'));
    const child = spawnBrowser(resolveChrome(), [
      '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
      '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
      '--disable-background-networking', '--disable-sync', '--window-size=960,540', ...(process.env.SIM_GPU_OFF === '1' ? ['--disable-gpu'] : []),
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    let ws = null;
    try {
      // Chrome picks its DevTools port (port 0) and writes it in the profile:
      // no guessed port, and the job's first Chrome may take a while to start.
      let debugPort = 0;
      for (let i = 0; i < 600 && !debugPort; i++) {
        await sleep(100);
        try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ }
      }
      assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
      let page = null;
      for (let i = 0; i < 300 && !page; i++) {
        await sleep(100);
        try {
          const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
          page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        } catch (e) { /* Chrome is still coming up */ }
      }
      assert.ok(page, 'no CDP page\n' + stderr.slice(-400));
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
      await cdp(ws, 'Runtime.enable');
      await cdp(ws, 'Page.enable');
      // SIM_CPU_THROTTLE=4: the page's CPU slowed 4x (DevTools' throttling), to
      // run as on a slow CI runner.
      if (process.env.SIM_CPU_THROTTLE) await cdp(ws, 'Emulation.setCPUThrottlingRate', { rate: +process.env.SIM_CPU_THROTTLE });
      await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED + FAKE_PADS });
      const url = `http://127.0.0.1:${port}/sim.html?quality=low${query ? '&' + query : ''}`;
      // Same origin first, for localStorage and sessionStorage before the page's scripts.
      await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/robots.txt` });
      await sleep(250);
      await evaluate(ws, `(() => {
        localStorage.clear();
        const seed = ${JSON.stringify(seed.storage || {})};
        for (const k of Object.keys(seed)) localStorage.setItem(k, seed[k]);
        sessionStorage.setItem('__fakePads', JSON.stringify(${JSON.stringify(seed.pad || { on: false, id: '', mapping: '', axes: [], buttons: 0 })}));
        return true;
      })()`);
      // seed.holdWasm: Betaflight's wasm held back (CDP Fetch) until the flow
      // lets it go (releaseWasm): the js core flies and the bf core is loading.
      const wasmHeld = [];
      let wasmGo = !seed.holdWasm;
      if (seed.holdWasm) {
        ws.addEventListener('message', (m) => {
          let o = null;
          try { o = JSON.parse(typeof m.data === 'string' ? m.data : m.data.toString()); } catch (e) { return; }
          if (o.method !== 'Fetch.requestPaused') return;
          if (wasmGo) cdp(ws, 'Fetch.continueRequest', { requestId: o.params.requestId }).catch(() => {});
          else wasmHeld.push(o.params.requestId);
        });
        await cdp(ws, 'Fetch.enable', { patterns: [{ urlPattern: '*sim-core.wasm*', requestStage: 'Request' }] });
      }
      await cdp(ws, 'Page.navigate', { url });
      const boot = async (core = seed.core || 'bf') => {
        let ready = false;
        for (let i = 0; i < 240 && !ready; i++) {
          await sleep(250);
          try {
            ready = await evaluate(ws, `!!(window._sim && window._sim.core && window._sim.core() === ${JSON.stringify(core)} && window._simQueryBooted && window._sim.firstFlight && window._sim.looks && window._sim.looks.fps && window._sim.looks.fps.ready)`);
          } catch (e) { /* the page is still loading */ }
        }
        assert.ok(ready, `the ${core} core flies`);
        await evaluate(ws, PAGE);
      };
      await boot();
      const js = async (body) => JSON.parse(await evaluate(ws, `(async () => { const F = window.__ff; ${body} })()`));
      await flow({
        js,
        reload: async () => { await cdp(ws, 'Page.reload', {}); await boot(); },
        // A real key through CDP: down, or up.
        hold: async (down, key, code, vk) => cdp(ws, 'Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', key, code, windowsVirtualKeyCode: vk }),
        // Pressed and let go.
        key: async (key, code, vk) => {
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
        },
        // Enter as a keyboard types it (keyDown with its text): a focused button takes it.
        enter: async () => {
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        },
        // A desktop screen of this size (CSS px).
        view: (w, h) => cdp(ws, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }),
        // The mouse's left button at a CSS point: mousePressed, mouseMoved (held), mouseReleased.
        mouse: (type, x, y) => cdp(ws, 'Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }),
        // In the focused box: all of it selected (Ctrl+A), then text typed over it.
        typeOver: async (text) => {
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2, commands: ['selectAll'] });
          await cdp(ws, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
          await cdp(ws, 'Input.insertText', { text });
        },
        wasmHeld: () => wasmHeld.length,
        releaseWasm: async () => { wasmGo = true; for (const id of wasmHeld.splice(0)) await cdp(ws, 'Fetch.continueRequest', { requestId: id }); },
      });
    } finally {
      try { if (ws) ws.close(); } catch (e) { /* ignore */ }
      killTree(child);
      await Promise.race([new Promise((res) => child.once('exit', res)), sleep(3000)]);
      for (let i = 0; i < 10; i++) {
        try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); }
      }
    }
  }

  const tx = (axes) => ({ on: true, id: TX, mapping: '', axes: axes.slice(), buttons: 0 });

  try {
    await t.test('a fresh profile with a TX16S: the card on the first throttle raise, over the flight; gone on the stick; never again', async () => {
      // The throttle left at mid-stick, as a radio is often plugged in.
      await pass('map=rig', { pad: tx([0, 0, 0, 0, -1, -1, -1, -1]) }, async ({ js, reload }) => {
        let r = await js(`const ran = await F.passed(F.live, 3600); return JSON.stringify({ ran, card: F.card(), paused: F.paused() });`);
        assert.equal(r.ran, true, '3.6 s of the flying page, on the card\'s clock');
        assert.equal(r.paused, false, 'flying, no menu');
        assert.equal(r.card.on, false, 'no card before an arm attempt (and no keyboard layout with a radio)');
        assert.equal(r.card.saved, null, 'nothing stored yet');

        // Down for a moment (the page has read it down), then up: too soon to
        // arm, but an attempt.
        r = await js(`
          F.thr(0);
          const read = await F.until(() => F.lowS() > 0, 20000);
          const low = F.card();
          // The card's own moments, as the poll that paints it does (a
          // MutationObserver runs in that poll's task, before any frame can),
          // on the sim's clock and the wall's.
          const marks = window.__ffMarks = { onSim: null, onWall: null, onCard: null, offSim: null, offWall: null, offCard: null, everPaused: false };
          const el = document.getElementById('firstFlight');
          const mo = new MutationObserver(() => {
            const on = el.classList.contains('show');
            if (on && marks.onSim === null) { marks.onSim = F.s.coreState().flightMs; marks.onCard = F.live(); marks.onWall = performance.now(); }
            else if (!on && marks.onSim !== null && marks.offSim === null) { marks.offSim = F.s.coreState().flightMs; marks.offCard = F.live(); marks.offWall = performance.now(); mo.disconnect(); }
          });
          mo.observe(el, { attributes: true, attributeFilter: ['class'] });
          F.thr(0.6);
          const shown = await F.shownIn(1500);
          const at = performance.now();
          const atSim = marks.onSim === null ? F.s.coreState().flightMs : marks.onSim;
          const first = F.card();
          const armed = F.s.coreState().armed;
          // Down a second (the page's own count of it), then up: it arms and
          // flies under the card.
          F.thr(0);
          const heldOk = await F.held(1.05);
          F.thr(0.6);
          const flew = await F.within(F.sim, () => F.s.coreState().armed && F.s.coreState().position.z > 0.3, 2500);
          const during = F.card();
          const paused = F.paused();
          // The card's time on screen is on its own clock, the input poll's:
          // where the sim runs slow, more wall time. It is read on that clock
          // (liveS, which moves with it), exactly. The sim's clock goes by the
          // frames' times, the poll's by when it runs, so late frames put the
          // two apart (by 236 ms with one frame held 235 ms).
          const gone = await F.until(() => { marks.everPaused = marks.everPaused || F.paused(); return !F.card().on || F.s.coreState().flightMs - atSim > 4000; }, 30000) && !F.card().on;
          const ms = (marks.offCard === null ? F.live() : marks.offCard) - marks.onCard;
          marks.wallMs = marks.offWall === null ? performance.now() - at : marks.offWall - (marks.onWall === null ? at : marks.onWall);
          F.thr(0);
          return JSON.stringify({ read, heldOk, low, shown, first, armed, flew, during, paused, gone, ms });`);
        console.log('radio: ' + JSON.stringify({ shown: r.shown, armedAtShow: r.armed, flew: r.flew, goneMs: Math.round(r.ms), saved: r.first.saved }));
        assert.equal(r.read, true, 'the page read the throttle down');
        assert.equal(r.heldOk, true, 'the page held it down a second');
        assert.equal(r.low.on, false, 'the throttle going down is not an attempt');
        assert.equal(r.shown, true, 'the first throttle raise shows it');
        assert.equal(r.armed, false, 'on an attempt that did not arm');
        assert.equal(r.first.kind, 'card');
        assert.equal(r.first.text, FIRST_FLIGHT_TEXT, 'the line');
        assert.equal(r.first.img, null, 'no keyboard layout for a radio');
        assert.equal(r.first.inView, true, 'on screen');
        assert.equal(r.first.clicks, 'none', 'takes no click');
        assert.equal(r.first.saved, 'controller', 'stored as soon as it is shown');
        assert.equal(r.flew, true, 'it arms and flies with the card up');
        assert.equal(r.during.on, true, 'still up a second and a half in');
        assert.equal(r.paused, false, 'the sim is not paused');
        assert.equal(r.gone, true, 'gone on the stick');
        assert.ok(r.ms >= FIRST_FLIGHT_MIN_S * 1000 - 0.5 && r.ms < 3600, `after ${FIRST_FLIGHT_MIN_S} s on screen, not before (${Math.round(r.ms)} ms on the card's clock)`);
        // Sim time is never ahead of the wall's: not before 2.5 s of wall time
        // either. And the card never pauses the sim while it is up.
        const marks = await js(`return JSON.stringify(window.__ffMarks);`);
        assert.ok(marks.wallMs >= FIRST_FLIGHT_MIN_S * 1000 - 150, `not before ${FIRST_FLIGHT_MIN_S} s of wall time either (${Math.round(marks.wallMs)} ms)`);
        assert.equal(marks.everPaused, false, 'the sim never paused while the card was up');

        // Land, and arm again: no card. Then a reload: none.
        // The landing's disarm is the page's own 0.5 s count, slow where frames
        // are: the wait for it allows for that, in a call of its own (CDP gives
        // each call 45 s), and it must have happened, or the raise below would
        // be no arm attempt at all and "no card" would prove nothing. Each
        // raise waits for the page's own count of the throttle held down a
        // second, so that it is an arm where frames are slow too; right after a
        // landing that count already stands at the disarm's 0.5 s or more, as it
        // does for a pilot who lands and throttles up again. And the look for a card
        // starts once the page has read the raise: its hold count drops to 0
        // the moment it reads the throttle up, and before that a slow page has
        // had nothing to show a card on. It lasts 1.2 s (1.5 s after the
        // reload) of sim time, which must have passed: the card's own count
        // has stopped by now, a radio has nothing left to show. The ceilings
        // keep each call inside CDP's 45 s.
        const landed = await js(`return JSON.stringify(await F.until(() => !F.s.coreState().armed, 40000));`);
        assert.equal(landed, true, 'landed and disarmed');
        r = await js(`
          const heldOk = await F.held(1.05, 25000);
          F.thr(0.5);
          const read = await F.until(() => F.lowS() < 1, 8000);
          const ran = await F.passed(F.sim, 1200);
          const again = F.card().on;
          F.thr(0);
          return JSON.stringify({ heldOk, read, ran, again, card: F.card() });`);
        assert.equal(r.heldOk, true, 'the page held it down a second again');
        assert.equal(r.read, true, 'the page read the second raise');
        assert.equal(r.ran, true, '1.2 s of sim time after it');
        assert.equal(r.again, false, 'a second arm: no card');
        await reload();
        r = await js(`
          F.thr(0);
          const heldOk = await F.held(1.05, 25000);
          F.thr(0.5);
          const read = await F.until(() => F.lowS() < 1, 8000);
          const ran = await F.passed(F.sim, 1500, 7000);
          const again = F.card().on;
          F.thr(0);
          await F.wait(2000);
          return JSON.stringify({ heldOk, read, ran, again, card: F.card() });`);
        assert.equal(r.heldOk, true, 'after a reload, the page held it down a second');
        assert.equal(r.read, true, 'the page read the raise after the reload');
        assert.equal(r.ran, true, '1.5 s of sim time after it');
        assert.equal(r.again, false, 'after a reload: never again');
        assert.equal(r.card.saved, 'controller', 'the keyboard layout is still unused: a radio never needs it');
      });
    });

    // The radio on the bench: plugged in, switched on and its throttle at the
    // bottom before the page is opened. Chrome hands such a pad to the page on
    // its first look, or by gamepadconnected once its scripts have run.
    for (const afterBoot of [null, 0, 300, 1500]) {
      const when = afterBoot === null ? 'there at the first look' : `handed over ${afterBoot} ms after the scripts`;
      await t.test(`a TX16S awake before the page loads (${when}), throttle at the bottom: the first throttle-up arms and shows the card`, async () => {
        await pass('map=rig', { pad: afterBoot === null ? tx([0, 0, -1, 0, -1, -1, -1, -1]) : { ...tx([0, 0, -1, 0, -1, -1, -1, -1]), afterBoot } }, async ({ js }) => {
          // 4.2 s of the flying page on the card's clock: past the keyboard
          // layout's 3 s, and the throttle held at the bottom over a second.
          let r = await js(`
            const ran = await F.passed(F.live, 4200, 30000);
            return JSON.stringify({ ran, lowS: F.lowS(), card: F.card(), paused: F.paused(), armed: F.s.coreState().armed, ff: F.s.firstFlight(), body: document.body.className,
              prompt: !!(window._feel && window._feel.promptOpen), radio: document.getElementById('radioInfo').textContent.slice(0, 30) });`);
          console.log('awake at load, ' + when + ': ' + JSON.stringify(r));
          assert.equal(r.ran, true, '4.2 s of the flying page, on the card\'s clock');
          assert.equal(r.paused, false, 'flying, no menu');
          assert.equal(r.armed, false, 'not armed by itself');
          assert.equal(r.card.on, false, 'no card before the throttle moves');
          assert.equal(r.card.saved, null, 'nothing stored yet');

          // Held at the bottom long enough already: the first raise arms.
          r = await js(`
            F.thr(0.6);
            const shown = await F.shownIn(1500);
            const first = F.card();
            const ff = F.s.firstFlight();
            const flew = await F.within(F.sim, () => F.s.coreState().armed && F.s.coreState().position.z > 0.3, 2500);
            const during = F.card();
            // The throttle has not moved since the card came up: it stays, for
            // 1.2 s more of its own time on screen. A stick does it.
            const stood = await F.passed(F.up, 1200);
            const held = F.card();
            F.thr(0.35);
            const gone = await F.goneIn(4000);
            F.thr(0);
            return JSON.stringify({ shown, first, ff, flew, during, stood, held, gone, body: document.body.className });`);
          console.log('  first raise: ' + JSON.stringify({ shown: r.shown, ff: r.ff, flew: r.flew, saved: r.first.saved, body: r.body }));
          assert.equal(r.shown, true, 'the first throttle-up shows it');
          assert.equal(r.first.kind, 'card');
          assert.equal(r.first.text, FIRST_FLIGHT_TEXT, 'the line');
          assert.equal(r.first.img, null, 'no keyboard layout for a radio');
          assert.equal(r.first.inView, true, 'on screen');
          assert.equal(r.first.saved, 'controller', 'stored as soon as it is shown');
          assert.equal(r.flew, true, 'that raise arms and flies, the card up');
          assert.equal(r.during.on, true, 'still up while it climbs');
          assert.equal(r.stood, true, '1.2 s more on screen, on the card\'s clock');
          assert.equal(r.held.on, true, 'and until a stick moves');
          assert.equal(r.gone, true, 'gone on the stick');
        });
      });
    }

    // The same radio, and a pilot who does not wait for the page: the throttle
    // goes up by itself, before the 1 s hold or after it. On a slow load that
    // is while Betaflight is still loading; on a fast one the page is ready.
    // (On a slow runner 1600 ms can still be before the page's own count of
    // the hold, and can land as the Betaflight core takes over. The card does
    // not wait on the hold: a throttle leaving the bottom while disarmed is
    // the attempt, armed or not.)
    for (const raiseAt of [300, 1600]) {
      await t.test(`a TX16S awake before the page loads, throttled up ${raiseAt} ms after its scripts, loaded or not: the card`, async () => {
        await pass('map=rig', { pad: { ...tx([0, 0, -1, 0, -1, -1, -1, -1]), afterBoot: 0, raiseAt } }, async ({ js }) => {
          // The throttle may go up after the page is ready: wait for the card, then let it stand.
          const r = await js(`
            await F.until(() => window.__early && window.__early.shownAt !== null, 8000);
            await F.wait(1300);
            return JSON.stringify({ early: window.__early, card: F.card(), armed: F.s.coreState().armed, paused: F.paused() });`);
          console.log('throttled up ' + raiseAt + ' ms in: ' + JSON.stringify({ early: r.early, on: r.card.on, saved: r.card.saved, armed: r.armed }));
          assert.ok(r.early && r.early.raisedAt !== null, 'the throttle went up');
          assert.equal(r.paused, false, 'flying, no menu');
          assert.ok(r.early.shownAt !== null, 'the card came up');
          // On the card's clock, the input time the page has read (see
          // raisedLive above). The wall time is in the log.
          assert.ok(Number.isFinite(r.early.raisedLive) && Number.isFinite(r.early.shownLive), 'the card\'s clock was read at the raise and at the card');
          const liveMs = (r.early.shownLive - r.early.raisedLive) * 1000;
          assert.ok(liveMs < 1500, `on that throttle-up (${Math.round(liveMs)} ms of input time after it; ${Math.round(r.early.shownAt - r.early.raisedAt)} ms of wall time)`);
          assert.equal(r.card.kind, 'card');
          assert.equal(r.card.saved, 'controller');
          // No stick has moved since: it is still there, and has been all along.
          assert.equal(r.card.on, true, 'still up');
          assert.ok(r.early.cardMs >= 1000, `on screen since (${Math.round(r.early.cardMs)} ms)`);
        });
      });
    }

    await t.test('a fresh profile with no controller: Enter takes Fly with keyboard (it has the focus) and flies the Rig at once; the keyboard layout at once, there through the W that arms; never again', async () => {
      await pass('', {}, async ({ js, reload, key, hold, enter, view }) => {
        let r = await js(`return JSON.stringify({ prompt: !!document.getElementById('feelKeys'), focus: document.activeElement ? document.activeElement.id : null });`);
        assert.equal(r.prompt, true, 'the first-run prompt offers the keyboard');
        assert.equal(r.focus, 'feelKeys', 'Fly with keyboard has the focus');
        await enter();
        r = await js(`const gone = await F.until(() => !(window._feel && window._feel.promptOpen), 3000);
          return JSON.stringify({ gone, choice: localStorage.getItem('quadmathSimInputChoice') });`);
        assert.equal(r.gone, true, 'Enter takes it: no mouse needed');
        assert.equal(r.choice, 'keyboard');
        r = await js(`
          // A first visit: Fly with keyboard flies the Playground, no launch menu between.
          const flew = await F.until(() => !document.body.classList.contains('menu-open') && F.s.map() === 'playground', 3000);
          const shown = await F.until(() => F.card().on, 5000);
          const at = F.live();
          await F.until(() => { const i = document.querySelector('#firstFlight img'); return i && i.complete; }, 3000);
          // The card is painted by the input poll, the hint by the frame after it.
          const h = document.getElementById('hudArmHint');
          await F.until(() => h.classList.contains('show'), 2000);
          return JSON.stringify({ flew, shown, at, card: F.card(), map: F.s.map(), hint: h.classList.contains('show') ? h.textContent : null });`);
        console.log('keyboard: ' + JSON.stringify({ atMs: Math.round(r.at), img: r.card.img, saved: r.card.saved, hint: r.hint }));
        assert.equal(r.flew, true, 'flying the Playground, the launch menu gone');
        assert.equal(r.map, 'playground');
        assert.equal(r.shown, true, 'the keyboard layout shows');
        assert.ok(r.at < 300, `at once: ${Math.round(r.at)} ms into the flying page`);
        assert.equal(r.card.kind, 'keys');
        assert.equal(r.card.text, FIRST_FLIGHT_TEXT, 'under the same line');
        assert.ok(r.card.img, 'an image card');
        assert.equal(r.card.img.src, FIRST_FLIGHT_KEYS_IMG);
        assert.equal(r.card.img.loaded, true, 'the image loads');
        assert.equal(r.card.img.alt, FIRST_FLIGHT_KEYS_ALT);
        assert.ok(r.card.img.w >= 300, `at a readable size (${r.card.img.w} px wide)`);
        assert.equal(r.card.inView, true, 'all of it on screen');
        assert.equal(r.card.saved, 'keys,keyboard', 'the layout uses up the keyboard card');
        assert.equal(r.hint, 'W up · S down', 'the arm hint names the key');
        // All of the wait before the first arm on screen at once: the layout
        // clear of the arm hint (and, on a 1280 x 720 screen, of the stick
        // overlay: a short window has no room for both); the key legend (which
        // it covers on a small screen) stepped aside, its box kept. At this
        // headless window's size, then 1280 x 720.
        const LAYOUT = `await F.wait(300); const R = (id) => { const e = document.getElementById(id), b = e.getBoundingClientRect(), cs = getComputedStyle(e);
            return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 || !b.width ? null : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
          const lg = document.getElementById('legend').getBoundingClientRect();
          return JSON.stringify({ vw: innerWidth, vh: innerHeight, card: R('firstFlight'), hint: R('hudArmHint'), overlay: R('stickOverlay'), legend: R('legend'), legendBox: lg.width > 0 && lg.height > 0 });`;
        const apart = (a, b) => !(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
        for (const size of [null, [1280, 720]]) {
          if (size) await view(...size);
          const L = await js(LAYOUT);
          const at = `${L.vw}x${L.vh}`;
          console.log('keyboard layout at ' + at + ': ' + JSON.stringify(L));
          assert.ok(L.card && L.hint && L.overlay, `${at}: the layout, the hint and the stick overlay shown`);
          assert.ok(apart(L.card, L.hint), `${at}: the layout clear of the arm hint`);
          if (size) assert.ok(apart(L.card, L.overlay), `${at}: the layout clear of the stick overlay`);
          assert.ok(L.card.top >= 0 && L.card.bottom <= L.vh && L.card.left >= 0 && L.card.right <= L.vw, `${at}: the layout on screen`);
          assert.equal(L.legend, null, `${at}: the key legend steps aside under the layout`);
          assert.equal(L.legendBox, true, `${at}: keeping its box`);
        }

        // A key before any arm: it stays, 3.2 s of its own time on screen.
        await key('ArrowLeft', 'ArrowLeft', 37);
        r = await js(`const stood = await F.passed(F.up, 3200); return JSON.stringify({ stood, card: F.card() });`);
        assert.equal(r.stood, true, '3.2 s on screen, on the card\'s clock');
        assert.equal(r.card.on, true, 'a key before the first arm does not take it away');

        // W arms, and the layout stays through it: no second card. Armed 2.5 s, a key takes it.
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed });`);
        await hold(false, 'w', 'KeyW', 87);
        assert.equal(r.armed, true, 'W arms');
        r = await js(`const stood = await F.passed(F.sim, 1500); return JSON.stringify({ stood, card: F.card() });`);
        assert.equal(r.stood, true);
        assert.equal(r.card.on, true, 'the W that arms leaves it up');
        assert.equal(r.card.kind, 'keys', 'no second card on the keys');
        r = await js(`await F.passed(F.sim, 1300); return JSON.stringify(1);`);
        await key('ArrowLeft', 'ArrowLeft', 37);
        r = await js(`const gone = await F.goneIn(1200); return JSON.stringify({ gone, card: F.card() });`);
        assert.equal(r.gone, true, 'armed 2.5 s, a key takes it away');
        assert.equal(r.card.saved, 'keys,keyboard');
        r = await js(`await F.wait(200); return JSON.stringify(getComputedStyle(document.getElementById('legend')).visibility);`);
        assert.equal(r, 'visible', 'the key legend back with the layout gone');

        await reload();
        r = await js(`
          document.getElementById('menuFly').click();
          await F.wait(200);
          document.querySelector('#menuLayer [data-fly-map="rig"]').click(); document.getElementById('menuFreestyle').click();
          // 4.5 s of the flying page, in sim time (the card's own count has
          // stopped: the keys have nothing left to show).
          const ran = await F.passed(F.sim, 4500, 25000);
          const again = F.card().on;
          return JSON.stringify({ ran, again, prompt: !!(window._feel && window._feel.promptOpen) });`);
        assert.equal(r.prompt, false);
        assert.equal(r.ran, true, '4.5 s of sim time on the flying page');
        assert.equal(r.again, false, 'after a reload: never again');

        // The same profile, the page opened again with the TX16S awake and its
        // throttle at the bottom (an incognito window keeps its storage from
        // one page to the next). The keys' card is used up; the radio's is not.
        await js(`
          Object.assign(window.__pads, ${JSON.stringify({ ...tx([0, 0, -1, 0, -1, -1, -1, -1]), afterBoot: 0 })});
          navigator.getGamepads();
          return JSON.stringify(1);`);
        await reload();
        r = await js(`
          // The radio sits at the bottom from load: up once the page has held it there a second.
          document.getElementById('menuFreestyle').click(); // the main screen stays up with a radio
          const heldOk = await F.held(1.05);
          const before = F.card();
          const paused = F.paused();
          const radio = document.getElementById('radioInfo').textContent;
          return JSON.stringify({ heldOk, before, paused, radio });`);
        assert.equal(r.heldOk, true, 'the page held the throttle down a second');
        assert.match(r.radio, /TX16S/, 'the radio is the input');
        assert.equal(r.paused, false, 'a radio awake at load flies at once');
        assert.equal(r.before.on, false, 'no card before the throttle moves');
        // In a call of its own (CDP gives each call 45 s).
        r = await js(`
          F.thr(0.6);
          const shown = await F.shownIn(1500);
          const first = F.card();
          const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500);
          F.thr(0.3);
          const gone = await F.goneIn(4000);
          F.thr(0);
          return JSON.stringify({ shown, first, armed, gone });`);
        assert.equal(r.shown, true, "the radio's first throttle-up gets the card on a profile that has flown the keys");
        assert.equal(r.first.kind, 'card');
        assert.equal(r.first.img, null);
        assert.equal(r.first.saved, 'keys,keyboard,controller');
        assert.equal(r.armed, true, 'that raise arms');
        assert.equal(r.gone, true, 'gone on the stick');
      });
    });

    await t.test('a keyboard pilot who arms on Space: the layout from the start, there through the arm; armed 2.5 s, a key takes it; no text card', async () => {
      await pass('map=rig', {}, async ({ js, key }) => {
        // Betaflight arms only once its own guards are clear (its boot grace
        // runs on the sim clock, which the prompt paused): Space once its
        // arming flags read clear on a core that has stepped since the prompt
        // closed. A fixed wall time is too little of that where frames are slow.
        let ready = await js(`document.getElementById('feelKeys').click();
          const s0 = F.s.bfCore().simTimeUs;
          const ok = await F.until(() => !F.paused() && F.s.bfCore().simTimeUs - s0 >= 50000 && F.s.coreState().armingDisableFlags === 0, 30000);
          return JSON.stringify({ ok, flags: F.s.coreState().armingDisableFlags, paused: F.paused(), simMs: Math.round((F.s.bfCore().simTimeUs - s0) / 1000), card: F.card() });`);
        assert.equal(ready.ok, true, 'Betaflight ready to arm after the prompt: ' + JSON.stringify(ready));
        assert.equal(ready.card.on, true, 'the layout from the start of the flying page');
        assert.equal(ready.card.kind, 'keys');
        await key(' ', 'Space', 32);
        let r = await js(`
          const armed = await F.within(F.sim, () => F.s.coreState().armed, 1200);
          const stood = await F.passed(F.sim, 2800);
          return JSON.stringify({ armed, stood, flags: F.s.coreState().armingDisableFlags, later: F.card() });`);
        assert.equal(r.armed, true, `Space arms (flags ${r.flags})`);
        assert.equal(r.stood, true);
        assert.equal(r.later.on, true, 'no input since: it stays');
        assert.equal(r.later.kind, 'keys', 'still the layout, no text card');
        await key('ArrowLeft', 'ArrowLeft', 37);
        r = await js(`
          const gone = await F.goneIn(800);
          await F.wait(1500);
          return JSON.stringify({ gone, card: F.card() });`);
        assert.equal(r.gone, true, 'armed 2.5 s, a key takes it away');
        assert.equal(r.card.on, false, 'and nothing follows');
        assert.equal(r.card.saved, 'keys,keyboard');
      });
    });

    // A first keyboard visit's arming, real keys: W, the arm hold Easy mode
    // asks of a radio not asked of the keys (its throttle is at the bottom
    // until W), and a throttle that never stays up while nothing arms.
    const fly = `await F.until(() => !(window._feel && window._feel.promptOpen), 3000);
      // A first visit's Fly with keyboard flies the Rig itself; otherwise Fly, the Rig.
      if (document.body.classList.contains('menu-open')) {
        document.getElementById('menuFly').click(); await F.wait(200);
        document.querySelector('#menuLayer [data-fly-map="rig"]').click(); document.getElementById('menuFreestyle').click();
      }
      const flying = await F.until(() => !F.paused(), 3000);`;
    const T = `F.s.stickOverlay().stick.t`;
    // The arm hint is the page's frame's: feel.updateHud runs in the loop,
    // after the core's step, not on the input poll. So a read after wall
    // time alone can come before any frame where frames are slow (#364 item
    // 16: 600 ms with no frame, the hint never set). Wait on the sim clock,
    // which only frames advance, and count the frames seen while waiting.
    const hudWait = (ms) => `let frames = 0, longestMs = 0, last = performance.now(), on = true; const w0 = last;
      const f = () => { if (!on) return; const now = performance.now(); longestMs = Math.max(longestMs, now - last); last = now; frames++; requestAnimationFrame(f); };
      requestAnimationFrame(f);
      const ran = await F.passed(F.sim, ${ms}, 10000); on = false; longestMs = Math.round(Math.max(longestMs, performance.now() - last)); const wallMs = Math.round(performance.now() - w0);`;
    await t.test('keyboard: W held straight after the map pick arms and climbs', async () => {
      await pass('', {}, async ({ js, hold, enter }) => {
        await enter();
        let r = await js(`${fly} const h = document.getElementById('hudArmHint'); await F.until(() => h.classList.contains('show'), 2000);
          return JSON.stringify({ flying, core: F.s.core(), hint: h.classList.contains('show') ? h.textContent : null, lowS: F.lowS() });`);
        assert.equal(r.flying, true, 'flying');
        assert.equal(r.core, 'bf');
        assert.equal(r.hint, 'W up · S down');
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const z0 = F.s.coreState().position.z;
          const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500);
          const climbed = await F.within(F.sim, () => F.s.coreState().position.z - z0 > 0.3, 2500);
          return JSON.stringify({ armed, climbed, z0, z: F.s.coreState().position.z, t: ${T}, flags: F.s.coreState().armingDisableFlags });`);
        await hold(false, 'w', 'KeyW', 87);
        console.log('keyboard, W at once: ' + JSON.stringify(r));
        assert.equal(r.armed, true, `W held at once arms (flags ${r.flags})`);
        assert.equal(r.climbed, true, `and climbs (z ${r.z0} to ${r.z})`);
      });
    });

    await t.test('keyboard: a short early W, then W again, arms; Space disarms, and on the floor W arms again', async () => {
      await pass('', {}, async ({ js, hold, key, enter }) => {
        await enter();
        let r = await js(`${fly} return JSON.stringify({ flying });`);
        assert.equal(r.flying, true);
        // A tap of W, let go before the throttle could arm: back to the bottom, not armed.
        await hold(true, 'w', 'KeyW', 87);
        await hold(false, 'w', 'KeyW', 87);
        r = await js(`await F.passed(F.sim, 300); return JSON.stringify({ armed: F.s.coreState().armed, t: ${T} });`);
        // Where one input poll spans a long frame it can see the tap held long
        // enough to arm: also no dead end. Otherwise: not armed, and the throttle
        // back at the bottom.
        console.log('keyboard, a tap of W: ' + JSON.stringify(r));
        assert.ok(r.armed || r.t === 0, 'a tap of W: armed, or the throttle back at the bottom ' + JSON.stringify(r));
        // W again: arms (the throttle climbs while Betaflight takes the arm).
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed, flags: F.s.coreState().armingDisableFlags });`);
        await hold(false, 'w', 'KeyW', 87);
        assert.equal(r.armed, true, `W again arms (flags ${r.flags})`);
        r = await js(`await F.passed(F.sim, 300); return JSON.stringify({ armed: F.s.coreState().armed, t: ${T}, z: F.s.coreState().position.z });`);
        assert.equal(r.armed, true);
        assert.ok(r.t > 0.05, 'the throttle where W left it ' + r.t);
        // Space disarms: the throttle (W up) back at the bottom.
        await key(' ', 'Space', 32);
        r = await js(`const off = await F.within(F.sim, () => !F.s.coreState().armed, 1500); await F.passed(F.sim, 200);
          const h = document.getElementById('hudArmHint');
          return JSON.stringify({ off, t: ${T}, hint: h.classList.contains('show') ? h.textContent : null });`);
        assert.equal(r.off, true, 'Space disarms');
        assert.equal(r.t, 0, 'disarmed, W up: the throttle at the bottom');
        assert.equal(r.hint, 'W up · S down');
        // Down on the floor and still (it may have climbed on the W), then W.
        r = await js(`const down = await F.within(F.sim, () => { const c = F.s.coreState(); return c.clearance <= 0.04 && Math.hypot(c.velocity.x, c.velocity.y, c.velocity.z) < 0.3; }, 6000); await F.passed(F.sim, 300);
          return JSON.stringify({ down, armed: F.s.coreState().armed, t: ${T} });`);
        assert.equal(r.down, true, 'on the floor');
        assert.equal(r.armed, false);
        assert.equal(r.t, 0);
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed, flags: F.s.coreState().armingDisableFlags });`);
        await hold(false, 'w', 'KeyW', 87);
        assert.equal(r.armed, true, `then W arms again (flags ${r.flags})`);
      });
    });

    await t.test('keyboard: W while Betaflight loads: the loading toast and hint, the throttle at the bottom, no arm, that W held through the load included; once loaded, the next W arms', async () => {
      await pass('', { holdWasm: true, core: 'js' }, async ({ js, hold, enter, wasmHeld, releaseWasm }) => {
        await enter();
        let r = await js(`${fly} return JSON.stringify({ flying, core: F.s.core() });`);
        assert.equal(r.flying, true);
        assert.equal(r.core, 'js', 'Betaflight not in yet');
        assert.ok(wasmHeld() > 0, 'its wasm held back');
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`${hudWait(600)} const h = document.getElementById('hudArmHint');
          return JSON.stringify({ ran, frames, longestMs, wallMs, armed: F.s.coreState().armed, t: ${T}, toast: document.getElementById('toast').textContent, hint: h.classList.contains('show') ? h.textContent : null, core: F.s.core() });`);
        console.log('keyboard, W while loading: ' + JSON.stringify(r));
        assert.equal(r.ran, true, '600 ms of sim time ran under W: ' + JSON.stringify(r));
        assert.equal(r.core, 'js');
        assert.equal(r.armed, false, 'no arm while Betaflight loads');
        assert.equal(r.t, 0, 'the throttle stays at the bottom under W');
        assert.equal(r.toast, 'BETAFLIGHT IS LOADING — ARM IN A MOMENT');
        assert.equal(r.hint, 'Betaflight is loading… arm in a moment');
        // Loaded with that W still held: nothing until it is let go.
        await releaseWasm();
        r = await js(`const bf = await F.until(() => F.s.core() === 'bf', 30000); await F.passed(F.sim, 600);
          return JSON.stringify({ bf, t: ${T}, armed: F.s.coreState().armed });`);
        assert.equal(r.bf, true, 'Betaflight takes over');
        assert.equal(r.armed, false, 'the W held through the load does not arm');
        assert.equal(r.t, 0, 'nor move the throttle');
        await hold(false, 'w', 'KeyW', 87);
        r = await js(`${hudWait(200)} const h = document.getElementById('hudArmHint');
          return JSON.stringify({ ran, frames, longestMs, wallMs, t: ${T}, armed: F.s.coreState().armed, hint: h.classList.contains('show') ? h.textContent : null });`);
        console.log('keyboard, W let go on Betaflight: ' + JSON.stringify(r));
        assert.equal(r.ran, true, '200 ms of sim time ran after W let go: ' + JSON.stringify(r));
        assert.equal(r.armed, false);
        assert.equal(r.t, 0);
        assert.equal(r.hint, 'W up · S down');
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed, flags: F.s.coreState().armingDisableFlags, core: F.s.core() });`);
        await hold(false, 'w', 'KeyW', 87);
        assert.equal(r.armed, true, `the next W arms, on Betaflight (flags ${r.flags})`);
        assert.equal(r.core, 'bf');
      });
    });

    await t.test('keyboard: W held through a disarm (Space, or a crash) does not re-arm; let go and pressed again, it arms', async () => {
      await pass('', {}, async ({ js, hold, key, enter }) => {
        await enter();
        let r = await js(`${fly} return JSON.stringify({ flying });`);
        assert.equal(r.flying, true);
        const noArm = (what) => js(`const armed = await F.within(F.sim, () => F.s.coreState().armed || (F.s.bfCore() && F.s.bfCore().turtlePhase !== null), 800);
          return JSON.stringify({ armed, t: ${T}, reason: F.s.easy().disarmReason });`);
        const armAgain = async (what) => {
          await hold(false, 'w', 'KeyW', 87);
          const r0 = await js(`await F.passed(F.sim, 200); return JSON.stringify({ armed: F.s.coreState().armed, t: ${T} });`);
          assert.equal(r0.armed, false, `${what}: let go, still disarmed`);
          assert.equal(r0.t, 0, `${what}: let go, the throttle at the bottom`);
          await hold(true, 'w', 'KeyW', 87);
          const r1 = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed, flags: F.s.coreState().armingDisableFlags });`);
          assert.equal(r1.armed, true, `${what}: pressed again, it arms (flags ${r1.flags})`);
        };
        // Armed on W, and W kept down.
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500); return JSON.stringify({ armed });`);
        assert.equal(r.armed, true, 'W arms');
        // Space with W down: disarmed, and W still down does not arm it again.
        await key(' ', 'Space', 32);
        r = await js(`const off = await F.within(F.sim, () => !F.s.coreState().armed, 1500); return JSON.stringify({ off });`);
        assert.equal(r.off, true, 'Space disarms');
        r = await noArm('Space');
        console.log('keyboard, W held through Space: ' + JSON.stringify(r));
        assert.equal(r.armed, false, 'W held through the disarm: no re-arm');
        assert.ok(r.t > 0.05, 'the throttle where W holds it ' + r.t);
        await armAgain('after Space');
        // A crash with W down: on its back on the floor, held there by its
        // own thrust, at rest: Easy mode's crash disarm. Then set upright,
        // W still down: no arm until it is let go and pressed again.
        r = await js(`await F.passed(F.sim, 300); const c = F.s.coreState();
          F.s.bfCore().teleport({ x: c.position.x, y: c.position.y, z: 0.06 }, { x: 1, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0 });
          const off = await F.within(F.sim, () => !F.s.coreState().armed && F.s.bfCore().turtlePhase === null, 6000);
          return JSON.stringify({ off, reason: F.s.easy().disarmReason, t: ${T} });`);
        console.log('keyboard, crash with W held: ' + JSON.stringify(r));
        assert.equal(r.off, true, 'the crash disarms');
        r = await js(`const c = F.s.coreState();
          F.s.bfCore().teleport({ x: c.position.x, y: c.position.y, z: 0.06 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
          await F.passed(F.sim, 300); return JSON.stringify(1);`);
        r = await noArm('crash');
        console.log('keyboard, upright after the crash, W held: ' + JSON.stringify(r));
        assert.equal(r.armed, false, 'W held through the crash disarm: no re-arm, upright');
        await armAgain('after the crash');
        await hold(false, 'w', 'KeyW', 87);
      });
    });

    // A click on a slider or number box gives it the focus, and the flight
    // keys skip a focused one (sim.html's keydown handler): Tune lets go of it.
    await t.test('keyboard: Tune open, a number box keeps the keys while typing, Enter or Esc lets go; a slider moved with the mouse lets go on release, then W arms and climbs', async () => {
      await pass('', {}, async ({ js, hold, key, enter, mouse, typeOver }) => {
        await enter();
        let r = await js(`${fly} return JSON.stringify({ flying, core: F.s.core() });`);
        assert.equal(r.flying, true, 'flying');
        assert.equal(r.core, 'bf');
        await key('Tab', 'Tab', 9);
        // An element's box once Tune has slid in, scrolled into its view.
        const box = (id) => js(`const p = document.getElementById('panel');
          const open = await F.until(() => p.classList.contains('open') && Math.abs(p.getBoundingClientRect().right - innerWidth) < 1, 3000);
          const el = document.getElementById(${JSON.stringify(id)}); el.scrollIntoView({ block: 'center' }); await F.wait(150);
          const b = el.getBoundingClientRect();
          return JSON.stringify({ open, l: b.left, t: b.top, w: b.width, h: b.height });`);
        const state = () => js(`const a = document.activeElement, w = F.s.bfRates().want;
          return JSON.stringify({ focus: a && a.id || a.tagName, slider: document.getElementById('bfs_roll_expo').value, num: document.getElementById('bfn_roll_expo').value,
            expo: w && w.roll ? w.roll.expo : null, pending: !!F.s.bfRates().pending, menu: document.body.classList.contains('menu-open'), armed: F.s.coreState().armed });`);
        // The number box: clicked into, typed in, Enter.
        let b = await box('bfn_roll_expo');
        assert.equal(b.open, true, 'Tune open');
        await mouse('mousePressed', b.l + b.w / 2, b.t + b.h / 2);
        await mouse('mouseReleased', b.l + b.w / 2, b.t + b.h / 2);
        await typeOver('0.5');
        r = await state();
        assert.equal(r.focus, 'bfn_roll_expo', 'typing: the box keeps the focus ' + JSON.stringify(r));
        await enter();
        r = await js(`await F.wait(200); return JSON.stringify(1);`);
        r = await state();
        console.log('tune, a number box, Enter: ' + JSON.stringify(r));
        assert.notEqual(r.focus, 'bfn_roll_expo', 'Enter: out of the box');
        assert.equal(r.slider, '0.5', 'Enter sends it ' + JSON.stringify(r));
        assert.equal(r.expo, 0.5, 'to Betaflight, disarmed: at once');
        assert.equal(r.pending, false);
        // Clicked into, Enter with nothing typed (no change for the box to send): out of it too.
        await mouse('mousePressed', b.l + b.w / 2, b.t + b.h / 2);
        await mouse('mouseReleased', b.l + b.w / 2, b.t + b.h / 2);
        r = await state();
        assert.equal(r.focus, 'bfn_roll_expo');
        await enter();
        r = await js(`await F.wait(200); return JSON.stringify(1);`);
        r = await state();
        assert.notEqual(r.focus, 'bfn_roll_expo', 'Enter, nothing typed: out of the box');
        assert.equal(r.num, '0.50');
        // Typed again, Esc: out of the box, what was in it put back, no menu.
        await mouse('mousePressed', b.l + b.w / 2, b.t + b.h / 2);
        await mouse('mouseReleased', b.l + b.w / 2, b.t + b.h / 2);
        await typeOver('0.9');
        r = await state();
        assert.equal(r.focus, 'bfn_roll_expo');
        assert.equal(r.num, '0.9');
        await key('Escape', 'Escape', 27);
        r = await js(`await F.wait(200); return JSON.stringify(1);`);
        r = await state();
        console.log('tune, a number box, Esc: ' + JSON.stringify(r));
        assert.notEqual(r.focus, 'bfn_roll_expo', 'Esc: out of the box');
        assert.equal(r.num, '0.50', 'Esc puts back what was in it');
        assert.equal(r.slider, '0.5', 'and sends nothing');
        assert.equal(r.expo, 0.5);
        assert.equal(r.menu, false, 'that Esc is the box\'s, not the menu\'s');
        // The slider, dragged with the mouse from 0.5 to the right.
        b = await box('bfs_roll_expo');
        const y = b.t + b.h / 2;
        await mouse('mousePressed', b.l + b.w * 0.5, y);
        r = await state();
        assert.equal(r.focus, 'bfs_roll_expo', 'pressed: the slider has the focus');
        for (const f of [0.6, 0.7, 0.8]) { await mouse('mouseMoved', b.l + b.w * f, y); await js(`await F.wait(30); return JSON.stringify(1);`); }
        await mouse('mouseReleased', b.l + b.w * 0.8, y);
        r = await js(`await F.wait(200); return JSON.stringify(1);`);
        r = await state();
        console.log('tune, a slider let go: ' + JSON.stringify(r));
        assert.notEqual(r.focus, 'bfs_roll_expo', 'let go: the slider lets go of the focus');
        assert.ok(+r.slider > 0.6, 'the slider moved ' + r.slider);
        assert.equal(r.expo, +r.slider, 'and its change went in');
        assert.equal(r.menu, false);
        // Tune still open: W arms and climbs.
        await hold(true, 'w', 'KeyW', 87);
        r = await js(`const z0 = F.s.coreState().position.z;
          const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500);
          const climbed = await F.within(F.sim, () => F.s.coreState().position.z - z0 > 0.3, 2500);
          return JSON.stringify({ armed, climbed, z0, z: F.s.coreState().position.z, open: document.getElementById('panel').classList.contains('open'), flags: F.s.coreState().armingDisableFlags });`);
        await hold(false, 'w', 'KeyW', 87);
        console.log('tune, W after the slider: ' + JSON.stringify(r));
        assert.equal(r.open, true, 'Tune still open');
        assert.equal(r.armed, true, `W arms (flags ${r.flags})`);
        assert.equal(r.climbed, true, `and climbs (z ${r.z0} to ${r.z})`);
        // A slider reached with the keys (Tab) steps on its arrow keys and keeps the focus.
        r = await js(`const el = document.getElementById('bfs_roll_expo'); el.focus(); return JSON.stringify({ v: el.value });`);
        const v0 = +r.v;
        await key('ArrowRight', 'ArrowRight', 39);
        await key('ArrowRight', 'ArrowRight', 39);
        r = await js(`await F.wait(200); return JSON.stringify(1);`);
        r = await state();
        console.log('tune, a slider on its arrow keys: ' + JSON.stringify(r));
        assert.equal(r.focus, 'bfs_roll_expo', 'arrow steps keep the focus');
        assert.equal(Math.round((+r.slider - v0) * 100), 2, `two steps (${v0} to ${r.slider})`);
      });
    });

    await t.test('keyboard: the replay\'s scrub and the menu\'s volume, moved with the mouse, let go on release: Space plays the replay, Esc goes back', async () => {
      await pass('', {}, async ({ js, key, enter, mouse }) => {
        await enter();
        let r = await js(`${fly} return JSON.stringify({ flying });`);
        assert.equal(r.flying, true, 'flying');
        // Pressed at one point of the slider's width, dragged to another, let go.
        const drag = async (sel, from, to) => {
          const b = await js(`const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: 'center' }); await F.wait(150);
            const b = el.getBoundingClientRect(); return JSON.stringify({ l: b.left, t: b.top, w: b.width, h: b.height });`);
          const y = b.t + b.h / 2;
          await mouse('mousePressed', b.l + b.w * from, y);
          const pressed = await js(`return JSON.stringify(document.activeElement === document.querySelector(${JSON.stringify(sel)}));`);
          for (const f of [1, 2, 3]) { await mouse('mouseMoved', b.l + b.w * (from + (to - from) * f / 3), y); await js(`await F.wait(30); return JSON.stringify(1);`); }
          await mouse('mouseReleased', b.l + b.w * to, y);
          const after = await js(`await F.wait(200); const el = document.querySelector(${JSON.stringify(sel)});
            return JSON.stringify({ focused: document.activeElement === el, focus: document.activeElement.id || document.activeElement.tagName, value: el.value });`);
          return { pressed, ...after };
        };
        // The replay's scrub: dragged (the replay stops on it), then Space plays it again.
        r = await js(`F.s.demoReplayForShot(); await F.wait(300); return JSON.stringify({ on: F.s.replayOn() });`);
        assert.equal(r.on, true, 'a replay');
        let d = await drag('#replayScrub', 0.2, 0.6);
        console.log('the replay scrub let go: ' + JSON.stringify(d));
        assert.equal(d.pressed, true, 'pressed: the scrub has the focus');
        assert.equal(d.focused, false, 'let go: the scrub lets go of the focus ' + JSON.stringify(d));
        r = await js(`return JSON.stringify({ play: document.getElementById('replayPlay').textContent });`);
        assert.equal(r.play, 'Play', 'the scrub stopped the replay');
        await key(' ', 'Space', 32);
        r = await js(`await F.wait(200); return JSON.stringify({ play: document.getElementById('replayPlay').textContent, on: F.s.replayOn() });`);
        assert.equal(r.play, 'Pause', 'then Space plays it ' + JSON.stringify(r));
        await js(`F.s.stopReplay(); await F.wait(300); return JSON.stringify(1);`);
        // The menu's volume (Controls): dragged, then Esc goes back from Controls.
        await key('Escape', 'Escape', 27);
        r = await js(`const open = await F.until(() => F.paused(), 2000); document.getElementById('menuControls').click(); await F.wait(300);
          return JSON.stringify({ open, layer: document.getElementById('menuLayer').classList.contains('show'), vol: !!document.querySelector('#menuLayer .sound-vol') });`);
        assert.equal(r.open, true, 'the menu');
        assert.ok(r.layer && r.vol, 'Controls, with the volume ' + JSON.stringify(r));
        d = await drag('#menuLayer .sound-vol', 0.3, 0.8);
        console.log('the menu volume let go: ' + JSON.stringify(d));
        assert.equal(d.pressed, true, 'pressed: the volume has the focus');
        assert.equal(d.focused, false, 'let go: the volume lets go of the focus ' + JSON.stringify(d));
        await key('Escape', 'Escape', 27);
        r = await js(`await F.wait(200); return JSON.stringify({ layer: document.getElementById('menuLayer').classList.contains('show'), menu: document.body.classList.contains('menu-open') });`);
        assert.equal(r.layer, false, 'then Esc goes back from Controls ' + JSON.stringify(r));
        assert.equal(r.menu, true, 'to the menu');
      });
    });

    await t.test('touch: no keyboard layout; the card on the first throttle up', async () => {
      await pass('core=js&map=rig', { core: 'js', storage: { quadmathSimInputChoice: 'touch' } }, async ({ js }) => {
        const r = await js(`
          const stick = { r: 0, p: 0, y: 0, t: 0 };
          window._touch.read = () => ({ ...stick });
          window._touch.enabled = true;
          const ran = await F.passed(F.live, 4200, 30000);
          const idle = F.card();
          stick.t = 0.6;
          const shown = await F.shownIn(1500);
          const card = F.card();
          stick.t = 0;
          return JSON.stringify({ ran, idle, shown, card });`);
        assert.equal(r.ran, true, '4.2 s of the flying page, on the card\'s clock');
        assert.equal(r.idle.on, false, 'no keyboard layout on touch');
        assert.equal(r.idle.saved, null);
        assert.equal(r.shown, true, 'the card on the throttle');
        assert.equal(r.card.kind, 'card');
        assert.equal(r.card.saved, 'touch');
      });
    });

    await t.test('a radio on its own switches: no card, the throttle is not how it arms', async () => {
      const storage = { [SWITCHES_PREFIX + sanitizeId(TX)]: JSON.stringify({ on: true, arm: { i: 4, sign: 1 }, turtle: { i: 6, sign: 1 }, angle: { i: 5, sign: 1 } }) };
      await pass('map=rig', { storage, pad: tx([0, 0, -1, 0, -1, -1, -1, -1]) }, async ({ js }) => {
        const r = await js(`
          // Each wait is sim time: the throttle is up for 0.5 s of the page's
          // own flying, not of the wall's.
          let ran = await F.passed(F.sim, 1200);
          F.thr(0.5);
          ran = await F.passed(F.sim, 500) && ran;
          F.thr(0);
          ran = await F.passed(F.sim, 800) && ran;
          F.axis(4, 1);
          const armed = await F.within(F.sim, () => F.s.coreState().armed, 2500);
          ran = await F.passed(F.sim, 600) && ran;
          F.axis(4, -1);
          return JSON.stringify({ ran, armed, easy: F.s.easy().mode, card: F.card() });`);
        assert.equal(r.ran, true, 'the sim ran through each wait');
        assert.equal(r.easy, false, 'on its switches');
        assert.equal(r.armed, true, 'armed on its switch');
        assert.equal(r.card.on, false, 'no card');
        assert.deepEqual(r.card.seen, NONE, 'and not used up: it shows if the pilot goes back to Easy mode');
      });
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});
