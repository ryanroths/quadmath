// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome: the short-landscape touch layout (sim.html syncLandLayout,
// body.land-touch; tools/test_sim_landscape_hud.mjs checks its scope in Node).
// A phone on its side, flown on the touch sticks, at:
//   - 751x260 CSS px: Ryan's Samsung S25+ in Brave, landscape, the page he
//     flies in (2026-12-08). Measured from his screenshot, 3120x1260 image px
//     at about 4.0 image px per CSS px (calibrated on three known sizes in it:
//     the ARM row at 220, the footer at 29, the 112 px stick): the screen less
//     Brave's bar (about 54 px) and the camera cutout (about 31 px).
//   - each phone's landscape screen less a 56 px browser bar: 812x375 is
//     812x319, 844x390 is 844x334, 915x412 is 915x356, 667x375 is 667x319.
// Checked here, the sticks at 72, 112 and 168 px, Mode 2 and Mode 1:
//   - The layout is on. Nothing of the HUD is in a stick's zone (its box and
//     12 px). The footer is hidden in flight. BATT, THR and the armed state
//     are in view (on screen, not covered); ARM and the menu take a tap.
//   - A race at 751x260 (sticks 112 and 168) and 667x319: after 30 s in the
//     air the race offer, one button over THR FLT TWR; in the run the race
//     and live lines and a gate toast; at the finish its time alone, 2 s;
//     then the result panel (its lines, Replay, SHARE, Full loop) and on a low
//     pack NEW PACK in Full loop's place. Nothing in a zone, no two pieces
//     over each other, every button takes a tap.
//   - Loops at 751x260 (sticks 112 and 168): the Rig Loop and a builder loop
//     (the Rig Loop's gates saved as a custom track), each to its finish: the
//     2 s finish toast clear of the result panel; the result in the
//     short-landscape panel (land-res), whole on the screen, out of the stick
//     zones, Replay and SHARE take a tap; then disarmed, the arm hint up and
//     clear of the panel. City (its lap loops) is an archived map, flown
//     only with ?dev=1: skipped on purpose.
//   - The cards at 751x260 and 812x319: the first-flight card, the tutorial
//     (Skip takes it away), the Coach card in flight (Menu ends the drill)
//     and with its result (Retry, Next, Menu take a tap).
//   - Untouched elsewhere: a desktop (1280x720), a phone upright (390x844,
//     375x812), a touch tablet on its side (1024x768) and a phone on its side
//     flown on a radio (812x375): no land-* class, no --land-stick, the
//     footer shown, #osdTR laid out.
//   - A phone upright at 360x677, a first visit: no toast over the launch
//     card's buttons from boot on (the core's toasts are not said over it);
//     the rates toast, said once, waits for the flight.
//   - A phone upright on the touch sticks (body.port-touch, placeTrickCol) at
//     360x677 (Ryan's S25+ in Brave upright), 375x667, 390x844, 412x915 and
//     320x568: the trick score line and the trick call in a column left of
//     the status card, each in view and over no other piece: on the pad (the
//     longest line between runs, the longest Acro call, Trippy Spin round no
//     object, the arm hint up; that call on two lines with FLOW x1.6 and the
//     bar, its tallest, over the arm hint's slot; the first-flight card under
//     them); in an Angle run (its clock and score, and
//     DOUBLE GAP +120, POLE ORBIT +200, TRIPLE GAP +160 with FLOW x1.6, each
//     one line, its points in view); at the run's end a call paid in its
//     close shown whole before the race offer comes, then the offer under the
//     line (a later call gives way), the result toast clear of them, and at
//     its second showing on a disarm (the arm hint up, RACE THE PLAYGROUND).
//     Boxes in the log.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs); SKIP_CHROME_BOOT=1
// skips it all (the Node checks are tools/test_sim_landscape_hud.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnBrowser } from './browser_guard.mjs';
import { flipHintText, stuckRespawnText, FIRST_FLIGHT_TEXT, FIRST_FLIGHT_PACK_TEXT } from '../sim-feel.js';
import { BF_RATES_TOAST_KEY } from '../sim-rates.js';
import { TEST_CLOCK } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The page viewports, CSS px (see the head of this file).
const RYAN = [751, 260];
// Ryan's S25+ in fullscreen (Android, a go-fly tap): 780x360 at DPR 4, no
// bars. Measured: the ?vp=1 readout on the phone pass (2026-12-14, Chrome).
const RYAN_FULL = [780, 360];
const PHONES = [RYAN, [812, 319], [844, 334], [915, 356], [667, 319], RYAN_FULL];
const STICKS = [72, 112, 168];
// The longest a wait for no toast on the screen takes (toastGone): a 4 s toast
// (the rates) after another one, its fade and the 700 ms it waits, with room.
const TOAST_GONE_MS = 9000;

const WS = 3.5;
const readTrack = (id) => JSON.parse(readFileSync(join(root, 'tracks', id + '.json'), 'utf8'));
// The Rig Sprint's line (as tools/test_sim_race_offer_page.mjs flies it): a
// point 0.4 m either side of each gate along the line, in metres.
function rigWaypoints(track) {
  const m = (g) => [g.x / WS, g.y / WS, g.z / WS];
  const wps = [];
  track.gates.forEach((g, i) => {
    const c = m(g);
    const n = track.gates[i + 1] ? m(track.gates[i + 1]) : null, p = track.gates[i - 1] ? m(track.gates[i - 1]) : null;
    let nx = Math.sin(g.ry), nz = Math.cos(g.ry);
    const dir = n ? [n[0] - c[0], n[2] - c[2]] : [c[0] - p[0], c[2] - p[2]];
    if (nx * dir[0] + nz * dir[1] < 0) { nx = -nx; nz = -nz; }
    wps.push([c[0] - nx * 0.4, c[1], c[2] - nz * 0.4], c, [c[0] + nx * 0.4, c[1], c[2] + nz * 0.4]);
  });
  return wps;
}

function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}
const mime = (p) => ({ '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp',
  '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' })[extname(p)] || 'application/octet-stream';
async function serveRoot() {
  const server = createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': mime(file) }); res.end(readFileSync(file)); } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port };
}
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* gone */ } }
}

const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const TX = 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)';

// In the page: what a check reads. Every piece of the HUD that can be on
// screen in flight, by its box (the lap panel by its lines: its box spans two
// rows); the sticks' zones; what is over what; whether a text is in view
// (on screen, and what is drawn at its centre is it); whether a button takes
// a tap there.
const PAGE = String.raw`(() => {
  const $ = (id) => document.getElementById(id), s = window._sim;
  const shown = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; }
    return true;
  };
  const box = (b) => ({ l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) });
  const inter = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  // #trickHud's box is laid out (empty) whenever tricks score; it shows a
  // trick only with a child .show.
  const PIECES = { osdTL: '#osdTL', osdBC: '#osdBC', osdBR: '#osdBR', osdTR: '#osdTR', osdGate: '#osdGate', osdLand: '#osdLand', trickPop: '#trickPop', touchBtns: '#touchBtns', menuBtn: '#menuBtn', gear: '#gear',
    hudAcro: '#hudAcro', hud3d: '#hud3d', hudQuad: '#hudQuad', hudMode: '#hudMode', hudArm: '#hudArm', armHint: '#hudArmHint.show', armCal: '#hudArmCal',
    packHint: '#packHint', raceOffer: '#raceOfferGo', toast: '#toast', lapA: '#osdLap .land-a', lapB: '#osdLap .land-b', lapC: '#osdLap .land-c',
    lapActions: '#osdLap .lap-actions', trickScore: '#trickScore', trickHud: '#trickHud:has(.show)', lineBanner: '#lineBanner', stickOverlay: '#stickOverlay',
    firstFlight: '#firstFlight', feelTutorial: '#feelTutorial', coachHud: '#coachHud' };
  // Pieces that are one thing, or meant to sit together.
  const GROUPS = [['touchBtns', 'menuBtn', 'gear', 'hudAcro', 'hud3d'], ['hudQuad', 'hudMode', 'hudArm'], ['lapA', 'lapB', 'lapC', 'lapActions'], ['armHint', 'armCal'], ['trickHud', 'trickPop']];
  // Pairs a check allows (o.allow): none unless it says.
  const same = (a, b, allow = []) => GROUPS.some((g) => g.includes(a) && g.includes(b)) || allow.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  function pieces() {
    const out = {};
    for (const [k, sel] of Object.entries(PIECES)) { const el = document.querySelector(sel); if (shown(el)) out[k] = box(el.getBoundingClientRect()); }
    return out;
  }
  function zones() {
    return [...document.querySelectorAll('#touchLayer .vstick')].filter(shown).map((el) => { const b = box(el.getBoundingClientRect()); return { l: b.l - 12, t: b.t - 12, r: b.r + 12, b: b.b + 12 }; });
  }
  // A text in an element, in view: shown, the range's box on screen, and no
  // other piece of the HUD over it (the HUD takes no pointer, so a hit test
  // at its centre finds the canvas: the pieces' boxes are what can cover it).
  function inView(sel, needle) {
    const el = document.querySelector(sel);
    if (!shown(el)) return sel + ' not shown';
    let b = el.getBoundingClientRect();
    if (needle) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n = null;
      while (w.nextNode()) if (w.currentNode.nodeValue.includes(needle)) { n = w.currentNode; break; }
      if (!n) return sel + ' has no "' + needle + '": ' + el.textContent;
      const r = document.createRange();
      const i = n.nodeValue.indexOf(needle);
      r.setStart(n, i); r.setEnd(n, i + needle.length);
      b = r.getBoundingClientRect();
    }
    if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) return sel + ' off screen ' + JSON.stringify(box(b));
    const t = box(b);
    for (const [k, q] of Object.entries(PIECES)) {
      const p = document.querySelector(q);
      if (!p || p === el || p.contains(el) || el.contains(p) || !shown(p)) continue;
      if (inter(t, box(p.getBoundingClientRect()))) return sel + (needle ? ' "' + needle + '"' : '') + ' covered by ' + k + ' ' + JSON.stringify([t, box(p.getBoundingClientRect())]);
    }
    return null;
  }
  // A button takes a tap at its centre.
  function taps(sel) {
    const el = document.querySelector(sel);
    if (!shown(el)) return sel + ' not shown';
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    if (!hit || !(hit === el || el.contains(hit))) return sel + ' covered by ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing');
    return null;
  }
  // The checks of a state: what is wrong, as a list (empty: all good).
  function check(o = {}) {
    const bad = [];
    const P = pieces(), Z = zones();
    if (!document.body.classList.contains('land-touch')) bad.push('the layout is off');
    if (Z.length !== 2) bad.push('sticks: ' + Z.length);
    for (const [k, b] of Object.entries(P)) for (const z of Z) if (inter(b, z)) bad.push(k + ' in a stick zone ' + JSON.stringify(b));
    // The lap panel and the toast whole on the screen (shown() takes a piece
    // partly off it as shown).
    for (const [k, b] of Object.entries(P)) if (/^(lap|toast)/.test(k) && (b.l < 0 || b.t < 0 || b.r > innerWidth || b.b > innerHeight)) bad.push(k + ' off screen ' + JSON.stringify(b));
    const keys = Object.keys(P);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      if (!same(keys[i], keys[j], o.allow) && inter(P[keys[i]], P[keys[j]])) bad.push(keys[i] + ' over ' + keys[j] + ' ' + JSON.stringify([P[keys[i]], P[keys[j]]]));
    }
    const fv = getComputedStyle(document.querySelector('footer')).visibility;
    if (o.footer !== true && fv !== 'hidden') bad.push('the footer shows in flight');
    // Condition C: BATT, THR and the armed state, always; the state as the core has it.
    for (const [sel, needle] of [['#osdTL', 'BATT'], ['#osdBC', 'THR'], ['#hudArm', null]]) { const e = inView(sel, needle); if (e) bad.push(e); }
    const armed = !!s.coreState().armed, said = $('hudArm').textContent;
    if (said !== (armed ? 'ARMED' : 'DISARMED')) bad.push('#hudArm says ' + said + ', the core is ' + (armed ? 'armed' : 'disarmed'));
    if (o.armed !== undefined && o.armed !== armed) bad.push('expected ' + (o.armed ? 'armed' : 'disarmed'));
    for (const sel of ['#touchArm', '#menuBtn', ...(o.taps || [])]) { const e = taps(sel); if (e) bad.push(e); }
    for (const sel of o.big || []) { const el = document.querySelector(sel); if (el && el.getBoundingClientRect().height < 44) bad.push(sel + ' under 44 px: ' + el.getBoundingClientRect().height); }
    return bad;
  }
  const frames = (n = 3) => new Promise((r) => { let k = n; const f = () => (--k <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); });
  const toastUp = () => +getComputedStyle($('toast')).opacity > 0.05;
  // Every toast, with when it came (sim clock, ms): a refused arm says why there.
  const toasts = [];
  new MutationObserver(() => { const t = $('toast').textContent; if (t && (!toasts.length || toasts[toasts.length - 1][1] !== t)) toasts.push([Math.round(s.simClockMs()), t]); })
    .observe($('toast'), { childList: true, characterData: true, subtree: true });
  // The page's uncaught errors, for a failure's message.
  const errors = [];
  addEventListener('error', (e) => errors.push(String(e.message || e.error)));
  addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
  const coachOf = () => window._coach && window._coach.isActive() ? { phase: window._coach.phase(), hud: $('coachHud').className, msg: $('coachMsg') && $('coachMsg').textContent, meta: $('coachMeta').textContent } : null;
  const state = () => ({ cls: document.body.className, armed: !!s.coreState().armed, toast: toastUp() ? $('toast').textContent : '',
    lap: $('osdLap').innerText.replace(/\s+/g, ' ').trim(), offer: s.raceOffer(), card: s.resultCard(), view: [innerWidth, innerHeight], thr: s.stickOverlay().stick.t, toasts: toasts.slice(-6),
    clock: Math.round(s.simClockMs()), coach: coachOf(), errors: errors.slice(-4).concat(window.__preFrameError ? [window.__preFrameError] : []) });
  window.__lh = { shown, pieces, zones, inView, taps, check, frames, toastUp, state };
  return true;
})()`;

// The race (as tools/test_sim_race_offer_page.mjs RUN): the quad put on the
// path at each frame's start, moving along it at v m/s of sim time; or held
// up still for the offer's 30 s.
const RUN = String.raw`import('/tools/coach_rig_autopilot.mjs').then((A) => {
  const s = window._sim, $ = (id) => document.getElementById(id);
  const R = window.__run = { flight: null, toasts: [] };
  new MutationObserver(() => { const t = $('toast').textContent; if (t && R.toasts[R.toasts.length - 1] !== t) R.toasts.push(t); }).observe($('toast'), { childList: true, characterData: true, subtree: true });
  const b = s.bfCore(), core = (p) => ({ x: -p.z, y: -p.x, z: p.y });
  R.start = (wps, v) => {
    const path = A.buildPath({ wps: wps.map((p) => ({ p, v: 9 })), yaw0: 0, limits: { lat: 12, acc: 9, dec: 13 }, vEnd: 9 });
    const S = [0];
    for (let i = 1; i < path.length; i++) S.push(S[i - 1] + Math.hypot(path[i].p.x - path[i - 1].p.x, path[i].p.y - path[i - 1].p.y, path[i].p.z - path[i - 1].p.z));
    const at = (d) => { let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= d) lo = mid; else hi = mid; } return path[lo].p; };
    const t = s.findTrack(s.track()), g0 = t.gates[0];
    let d = 0, bd = Infinity;
    path.forEach((q, i) => { const e = Math.hypot(q.p.x - g0.x / 3.5, q.p.y - g0.y / 3.5, q.p.z - g0.z / 3.5); if (e < bd) { bd = e; d = S[i]; } });
    const d0 = Math.max(0, d - 0.6);
    const f = R.flight = { over: false, started: false, d: d0, total: S[S.length - 1], ran: false, toast: '', hold: false };
    const along = (dd) => { const a = at(dd), n = at(Math.min(f.total, dd + 0.05)), L = Math.hypot(n.x - a.x, n.y - a.y, n.z - a.z) || 1; return { x: (n.x - a.x) / L * v, y: (n.y - a.y) / L * v, z: (n.z - a.z) / L * v }; };
    let sim0 = null, held = 0, heldAt = null;
    s.setTestStick({ r: 0, p: 0, y: 0, t: 0 });
    window.__preFrame = () => {
      if (f.over) { window.__preFrame = null; return; }
      if (!s.coreState().armed) { if (!f.started) s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); return; }
      const now = s.simClockMs();
      if (!f.started) { f.started = true; sim0 = now; s.setTestStick({ r: 0, p: 0, y: 0, t: 0.42 }); }
      // f.hold: the quad stays where it is (a check at several sizes mid-run).
      if (f.hold) { if (heldAt === null) heldAt = now; } else if (heldAt !== null) { held += now - heldAt; heldAt = null; }
      if (!s.resultCard().paused && heldAt === null) f.d = d0 + v * (now - sim0 - held) / 1000;
      b.teleport(core(at(Math.min(f.d, f.total))), { x: 0, y: 0, z: 0, w: 1 }, heldAt === null ? core(along(f.d)) : { x: 0, y: 0, z: 0 });
    };
    R.stop = () => { f.over = true; window.__preFrame = null; const c = s.coreState(); if (c.position) b.teleport({ x: c.position.x, y: c.position.y, z: c.position.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }); };
    const step = () => {
      if (f.over) return;
      if (/^(LINE|RUN) \d/.test($('toast').textContent) && +getComputedStyle($('toast')).opacity > 0.05 || s.resultCard().up) { f.toast = $('toast').textContent; R.stop(); return; }
      if (f.d >= f.total) { f.ran = true; R.stop(); return; }
      requestAnimationFrame(step);
    };
    $('toast').textContent = '';
    requestAnimationFrame(step);
    return true;
  };
  R.hover = (h) => {
    const st = A.sceneState(s.coreState());
    const at = { x: st.p.x, y: h, z: st.p.z };
    const f = R.flight = { over: false, started: false };
    s.setTestStick({ r: 0, p: 0, y: 0, t: 0 });
    window.__preFrame = () => {
      if (f.over) { window.__preFrame = null; return; }
      if (!s.coreState().armed) { if (!f.started) s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); return; }
      if (!f.started) { f.started = true; s.setTestStick({ r: 0, p: 0, y: 0, t: 0.42 }); }
      b.teleport(core(at), { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
    };
    R.stop = () => { f.over = true; window.__preFrame = null; };
    return true;
  };
  return true;
})`;

// One Chrome, one page. opts: view [w, h]; mobile (a phone's screen, touch,
// its user agent); storage (localStorage before the page); pads (fake
// gamepads, as tools/test_sim_input_arm_page.mjs); query; frameHook (RUN's
// per-frame hook, before the page's own loop).
async function openPage(port, opts) {
  const profile = mkdtempSync(join(tmpdir(), 'qm-landhud-'));
  const [w, h] = opts.view;
  const child = spawnBrowser(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
    '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--host-resolver-rules=MAP *.cloudflareinsights.com 127.0.0.1:9, MAP *.workers.dev 127.0.0.1:9',
    `--window-size=${Math.max(w, 400)},${Math.max(h, 300)}`, ...(process.env.SIM_GPU_OFF === '1' ? ['--disable-gpu'] : []),
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let ws = null;
  const close = async () => {
    try { if (ws) ws.close(); } catch (e) { /* gone */ }
    killTree(child);
    await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)]);
    for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); } }
  };
  try {
    let debugPort = 0;
    for (let i = 0; i < 600 && !debugPort; i++) { await sleep(100); try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ } }
    assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
    let page = null;
    for (let i = 0; i < 300 && !page; i++) {
      await sleep(100);
      try { page = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((p) => p.type === 'page' && p.webSocketDebuggerUrl); } catch (e) { /* coming up */ }
    }
    assert.ok(page, 'no CDP page\n' + stderr.slice(-400));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
    let seq = 0;
    const pending = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result || {}); } };
    const cdp = (method, params = {}) => new Promise((res, rej) => {
      const id = ++seq;
      const t = setTimeout(() => { pending.delete(id); rej(new Error('cdp timeout ' + method)); }, 30000);
      pending.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expr) => {
      const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(expr.slice(0, 80) + ': ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result ? r.result.value : undefined;
    };
    await cdp('Runtime.enable');
    await cdp('Page.enable');
    // No runner's slow frame ends a timed run (tools/sim_test_clock.mjs).
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: TEST_CLOCK });
    const pads = JSON.stringify(opts.pads || []);
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const pads = ${pads};
      Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value() { const out = [null, null, null, null];
        pads.forEach((p, i) => { out[i] = { id: p.id, index: i, mapping: p.mapping || '', connected: true, timestamp: performance.now(), axes: p.axes.slice(),
          buttons: Array.from({ length: p.buttons || 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; }); return out; } }); })();` });
    // window.__preFrame(ts): once a frame, before the frame's callbacks.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const raf = window.requestAnimationFrame.bind(window); let last = -1;
      window.requestAnimationFrame = (cb) => raf((ts) => { if (ts !== last) { last = ts; const h = window.__preFrame; if (h) { try { h(ts); } catch (e) { window.__preFrameError = String(e && e.stack || e); } } } cb(ts); }); })();` });
    // opts.init: a script of the test's, before the page's own.
    if (opts.init) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: opts.init });
    const size = async (W, H) => {
      await cdp('Emulation.setDeviceMetricsOverride', opts.mobile
        ? { width: W, height: H, deviceScaleFactor: 2, mobile: true, screenOrientation: W > H ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } }
        : { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    };
    if (opts.mobile) {
      await cdp('Emulation.setUserAgentOverride', opts.ua ? { userAgent: opts.ua, platform: 'iPhone' } : { userAgent: PHONE_UA, platform: 'Android' });
      await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await size(w, h);
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/robots.txt` });
    await sleep(250);
    await evaluate(`(() => { localStorage.clear(); const seed = ${JSON.stringify(opts.storage || {})}; for (const k of Object.keys(seed)) localStorage.setItem(k, seed[k]); return true; })()`);
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/sim.html?quality=low&nocount=1${opts.query ? '&' + opts.query : ''}` });
    let ok = false;
    for (let i = 0; i < 480 && !ok; i++) {
      await sleep(250);
      try { ok = await evaluate(`!!(window._sim && window._simQueryBooted && window._sim.core && window._sim.core() === 'bf' && window._sim.raceOffer && window._sim.looks && window._sim.looks.fps && window._sim.looks.fps.ready)`); } catch (e) { /* loading */ }
    }
    assert.ok(ok, 'booted on the bf core');
    await evaluate(PAGE);
    const centre = async (sel) => {
      const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el || !window.__lh.shown(el)) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      assert.ok(r, sel + ' is on screen');
      return r;
    };
    const tap = async (sel) => {
      const { x, y } = await centre(sel);
      await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await sleep(60);
      await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(100);
    };
    const until = async (expr, ms, what) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { try { if (await evaluate(expr)) return; } catch (e) { /* busy */ } await sleep(120); }
      assert.fail(what + ' (waited ' + ms + ' ms): ' + JSON.stringify(await evaluate(`JSON.stringify(window.__lh.state())`)));
    };
    // until() without the failure: whether it came within ms.
    const within = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { try { if (await evaluate(expr)) return true; } catch (e) { /* busy */ } await sleep(120); }
      return false;
    };
    // No toast on the screen (and `also`, when given): waits for the screen,
    // not a fixed time. A toast can come after another one: sim.html
    // bfRatesNote says the rates once, for 4 s, once no other toast is up
    // (tried again every 700 ms). So the wait gives a 4 s toast after another
    // one room (TOAST_GONE_MS). Its failure names the toast still showing,
    // and each toast seen while waiting.
    const toastGone = async (what, ms = TOAST_GONE_MS, also) => {
      const t0 = Date.now(), seen = [];
      let up = '', rest = false;
      while (Date.now() - t0 < ms) {
        let r = null;
        try { r = await evaluate(`(() => { const up = window.__lh.toastUp(); return { up, text: up ? document.getElementById('toast').textContent : '', rest: !!(${also || 'true'}) }; })()`); } catch (e) { /* busy */ }
        if (r) {
          up = r.up ? r.text : '';
          rest = r.rest;
          if (up && seen[seen.length - 1] !== up) seen.push(up);
          if (!up && rest) return;
        }
        await sleep(120);
      }
      assert.fail(what + ' (waited ' + ms + ' ms): ' + (up ? 'the toast "' + up + '" still showing' : 'no toast, but not ' + also)
        + '; seen while waiting: ' + JSON.stringify(seen) + '; ' + JSON.stringify(await evaluate(`JSON.stringify(window.__lh.state())`)));
    };
    const frames = (n = 3) => evaluate(`window.__lh.frames(${n})`);
    // ARM, again only while not armed, up to three times (Betaflight can
    // refuse an early arm, as tools/test_sim_race_offer_page.mjs allows).
    const armUp = async () => {
      for (let i = 0; i < 3; i++) {
        if (await evaluate(`!!window._sim.coreState().armed`)) return true;
        await tap('#touchArm');
        if (await within(`!!window._sim.coreState().armed`, 5000)) return true;
      }
      return false;
    };
    const check = async (o) => evaluate(`window.__lh.check(${JSON.stringify(o || {})})`);
    const state = async () => JSON.parse(await evaluate(`JSON.stringify(window.__lh.state())`));
    // The sticks' size and mode, as Tune's touch settings set them. A live
    // mode change leaves each stick where it was (as before this layout): the
    // new throttle stick at its centre, the new pitch stick at full back. The
    // test centres both and puts the throttle at rest (sim-touch.js setThreeD
    // snaps an idle throttle).
    const sticks = async (px, mode) => {
      await evaluate(`(() => { const z = document.getElementById('s_touchSize'); z.value = ${px}; z.dispatchEvent(new Event('input', { bubbles: true }));
        const m = document.getElementById('touchStickMode'); m.value = '${mode}'; m.dispatchEvent(new Event('change', { bubbles: true }));
        const T = window._touch; T.setStick('L', { x: 0, y: 0 }); T.setStick('R', { x: 0, y: 0 }); T.setThreeD(T.threeD); return true; })()`);
      await frames(3);
    };
    const resize = async (W, H) => {
      await size(W, H);
      await until(`innerWidth === ${W} && innerHeight === ${H}`, 10000, 'resized to ' + W + 'x' + H);
      await frames(3);
    };
    return { cdp, evaluate, tap, until, within, toastGone, frames, armUp, check, state, sticks, resize, close };
  } catch (e) {
    await close();
    throw e;
  }
}

// Touch sticks at 112 px, Mode 2, Easy; every first-flight card seen (the
// cards' own test turns them back on).
const SEEN = 'keys,keyboard,touch,controller';
const phoneStorage = (more = {}) => ({ quadmathSimTouch: JSON.stringify({ mode: 2, size: 112 }), quadmathSimFirstFlight: SEEN, ...more });

test('a phone on its side at every size (751x260 first), sticks 72/112/168, Mode 2 and Mode 1: nothing in a zone, the footer hidden, BATT THR and the armed state in view, ARM and the menu take a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage() });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    // On from the first frame at Ryan's size, before any resize.
    assert.match((await P.state()).cls, /\bland-touch\b/, 'on at 751x260 from the load');
    const fails = [];
    for (const [W, H] of PHONES) {
      await P.resize(W, H);
      for (const px of STICKS) {
        for (const mode of [2, 1]) {
          await P.sticks(px, mode);
          const tag = `${W}x${H} stick ${px} Mode ${mode}`;
          for (const e of await P.check({ armed: false })) fails.push(tag + ' disarmed: ' + e);
          await P.tap('#touchArm');
          // A refused arm is a failure with its reason (the toasts), and the
          // sweep goes on: every size's results in one run.
          if (!(await P.within(`!!window._sim.coreState().armed`, 5000))) {
            fails.push(tag + ' ARM did not arm: ' + JSON.stringify({ state: await P.state(), at: await P.evaluate(`window.__lh.taps('#touchArm')`) }));
            if (await P.evaluate(`!!window._sim.coreState().armed || document.getElementById('hudArm').textContent !== 'DISARMED'`)) await P.tap('#touchArm');
            continue;
          }
          await P.frames(3);
          for (const e of await P.check({ armed: true })) fails.push(tag + ' armed: ' + e);
          await P.tap('#touchArm');
          await P.until(`!window._sim.coreState().armed`, 5000, tag + ' disarmed on ARM');
          await P.frames(2);
          // The arm hint, once no toast is up: in view, out of the zones.
          await P.toastGone(tag + ' the toast gone');
          await P.frames(2);
          const hint = await P.evaluate(`window.__lh.inView('#hudArmHint')`);
          if (hint) fails.push(tag + ' the arm hint: ' + hint);
          for (const e of await P.check({ armed: false })) fails.push(tag + ' with the hint: ' + e);
        }
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('a race at 751x260 (sticks 112 and 168) and 667x319: the offer, the run\'s lines, the finish, the result panel, NEW PACK on a low pack; nothing in a zone or over another piece, every button takes a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage({ quadmath_pilotName: 'LANDTEST' }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open') && window._sim.map() === 'rig'`, 15000, 'flying the Rig');
    await P.evaluate(`${RUN}.then(() => true)`);
    // In the air until the offer: the freestyle run the takeoff starts is run
    // out at once (as tools/test_sim_race_offer_page.mjs END_RUN), so it
    // comes after 30 s of sim time.
    await P.evaluate(`window.__run.hover(2)`);
    assert.ok(await P.armUp(), 'armed for the hover: ' + JSON.stringify(await P.state()));
    let offerUp = false;
    for (const t0 = Date.now(); !offerUp && Date.now() - t0 < 240000;) {
      offerUp = await P.evaluate(`(window._tricks && window._tricks.runState() === 'running' && window._tricks.step(null, 60), window._sim.raceOffer().shown)`);
      if (!offerUp) await sleep(250);
    }
    assert.ok(offerUp, 'the race offer: ' + JSON.stringify(await P.state()));
    await P.frames(3);
    const sizes = [[RYAN, 112], [RYAN, 168], [[667, 319], 112]];
    const fails = [];
    const at = async (what, o) => {
      for (const [[W, H], px] of sizes) {
        await P.resize(W, H);
        await P.sticks(px, 2);
        for (const e of await P.check(o)) fails.push(`${what} ${W}x${H} stick ${px}: ${e}`);
      }
      await P.resize(...RYAN);
      await P.sticks(112, 2);
    };
    const offer = await P.evaluate(`document.getElementById('raceOfferGo').innerText`);
    assert.equal(offer, 'RACE Rig Sprint · 5 gates', 'one button that names the race');
    await at('the offer', { armed: true, taps: ['#raceOfferGo'], big: ['#raceOfferGo'] });
    // RACE: the sprint, flown.
    await P.evaluate(`(window.__run.stop(), true)`);
    await P.tap('#raceOfferGo');
    await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`, 15000, 'on the sprint\'s pad');
    await P.frames(3);
    await at('the sprint\'s pad', { armed: false });
    const wps = JSON.stringify(rigWaypoints(readTrack('rig-sprint')));
    // 0.6 m/s of sim time: a CI runner's slowest frames still meet each gate.
    await P.evaluate(`window.__run.start(${wps}, 0.6)`);
    assert.ok(await P.armUp(), 'armed on the sprint\'s pad: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.started && window.__run.flight.d > window.__run.flight.total * 0.45`, 240000, 'mid run');
    await P.evaluate(`(window.__run.flight.hold = true, true)`);
    await P.frames(3);
    const run = await P.state();
    assert.match(run.lap, /^GATE \d\/5( · SPLIT [\d:.]+)? · Δ /, 'the race line: ' + run.lap);
    assert.match(run.lap, / · PB /, 'the live line: ' + run.lap);
    assert.match(run.cls, /\bland-run\b/);
    await at('mid run', { armed: true });
    await P.evaluate(`(window.__run.flight.hold = false, true)`);
    await P.until(`window.__run.flight.over`, 240000, 'the finish');
    const fin = await P.evaluate(`window.__run.flight.toast`);
    assert.match(fin, /^LINE [\d:.]+/, 'the finish toast: ' + fin);
    assert.equal(await P.evaluate(`document.querySelectorAll('#toast .toast-splits, #toast button').length`), 0, 'its time alone: no splits, no buttons');
    // 2 s, then gone.
    await P.until(`!window.__lh.toastUp() || document.getElementById('toast').textContent !== ${JSON.stringify(fin)}`, 5000, 'the finish toast gone in 2 s');
    await P.until(`!window._sim.resultCard().up`, 5000, 'no result card for a named pilot');
    await P.frames(3);
    const res = await P.state();
    assert.match(res.cls, /\bland-res\b/);
    assert.match(res.lap, /^Rig Sprint RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE Full loop$/, 'Full loop, no gate count: ' + res.lap);
    await at('the result', { taps: ['#lapReplay', '#lapShare', '#lapLoop'] });
    // A low pack, on the ground: NEW PACK in Full loop's place.
    await P.tap('#touchArm');
    await P.until(`!window._sim.coreState().armed`, 5000, 'disarmed');
    await P.evaluate(`(() => { const s = window._sim, cs = s.coreState(); s.bfCore().sim.reinit({ battery: { soc: 0.02, vbatFiltered: 3.32 } }); s.placeQuadAt(-cs.position.y * 3.5, cs.position.z * 3.5, -cs.position.x * 3.5); return true; })()`);
    await P.until(`!!document.getElementById('lapPack')`, 10000, 'NEW PACK on the result panel');
    await P.frames(3);
    assert.match((await P.state()).lap, /Replay SHARE NEW PACK$/);
    await at('a low pack', { armed: false, taps: ['#lapReplay', '#lapShare', '#lapPack'] });
    assert.deepEqual(fails, []);
    // NEW PACK takes a tap: a fresh pack, Full loop back.
    await P.tap('#lapPack');
    await P.until(`!document.getElementById('lapPack') && !!document.getElementById('lapLoop')`, 10000, 'Full loop back after NEW PACK');
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('loops at 751x260, sticks 112 and 168: the Rig Loop and a builder loop; the 2 s finish toast clear of the result panel; the result in the short-landscape panel, on the screen, out of the stick zones, Replay and SHARE take a tap; disarmed, the arm hint clear of the panel', { timeout: 25 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  // City (City Loop, City Zigzag: the lap loops) is an archived map, flown
  // only with ?dev=1 (flyPickedTrack says THAT MAP IS IN THE ARCHIVE): skipped on purpose.
  // A builder loop: the Rig Loop's gates, saved as the builder saves a track.
  const rigLoop = readTrack('rig-loop');
  const builder = { id: 'custom-landloop', map: 'rig', name: 'Land Loop', gates: rigLoop.gates, flags: [] };
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true,
    storage: phoneStorage({ quadmath_pilotName: 'LANDTEST', quadmathSimCustomTracks: JSON.stringify([builder]) }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.evaluate(`${RUN}.then(() => true)`);
    const fails = [];
    const at = async (what, o) => {
      for (const px of [112, 168]) {
        await P.sticks(px, 2);
        // A toast hides the arm hint's column (land-toast-wide): wait it out.
        if (o.hint) {
          const tst = (await P.state()).toast;
          if (tst) t.diagnostic(`${what} stick ${px}: waiting out the toast "${tst}"`);
          await P.toastGone(`${what} stick ${px}: no toast`);
          await P.frames(3);
        }
        for (const e of await P.check(o)) fails.push(`${what} stick ${px}: ${e}`);
        if (o.hint && !(await P.evaluate(`'armHint' in window.__lh.pieces()`))) fails.push(`${what} stick ${px}: the arm hint not shown`);
        // Where the panel is, and what else is up, for the report.
        const seen = await P.evaluate(`JSON.stringify({ lap: (() => { const b = document.getElementById('osdLap').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; })(),
          pieces: Object.keys(window.__lh.pieces()).filter((k) => /^(lap|toast|armHint|packHint)/.test(k)) })`);
        t.diagnostic(`${what} stick ${px}: ${seen}`);
      }
      await P.sticks(112, 2);
    };
    // A loop from its pad to its finish: the quad on the path, v m/s of sim time.
    // 1 m/s: at CI's few frames a second (250 ms of sim a frame) a faster
    // pilot jumps past a gate (3 m/s missed gate 9 of the Rig Loop).
    const fly = async (name, map, id, gates, v) => {
      await P.evaluate(`(window._sim.flyPickedTrack(${JSON.stringify(map)}, ${JSON.stringify(id)}), true)`);
      await P.until(`String(window._sim.track()) === ${JSON.stringify(id)} && !window._sim.coreState().armed`, 30000, 'on ' + name + '\'s pad');
      await P.frames(3);
      await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints({ gates }))}, ${v})`);
      assert.ok(await P.armUp(), 'armed on ' + name + '\'s pad: ' + JSON.stringify(await P.state()));
      await P.until(`window.__run.flight.over`, 600000, name + '\'s finish');
      const fin = await P.evaluate(`window.__run.flight.toast`);
      assert.match(fin, /^(LINE|RUN) [\d:.]+/, name + '\'s finish toast: ' + fin + ' ' + JSON.stringify(await P.state()));
      // The 2 s toast is up: clear of the result panel (check: no piece over
      // another), both on the screen.
      await P.frames(2);
      if ((await P.state()).toast) await at(name + ': the finish toast', {});
      await P.until(`!window.__lh.toastUp() || document.getElementById('toast').textContent !== ${JSON.stringify(fin)}`, 5000, name + ': the finish toast gone in 2 s');
      await P.until(`!window._sim.resultCard().up`, 5000, name + ': no result card for a named pilot');
      await P.frames(3);
      const res = await P.state();
      assert.match(res.cls, /\bland-res\b/, name + ': the result panel');
      await at(name + ': the result', { taps: ['#lapReplay', '#lapShare'] });
      // Disarmed over the result: the arm hint shows (sim-feel.js: whenever
      // disarmed), in the throttle stick's column; clear of the panel.
      if ((await P.state()).armed) await P.tap('#touchArm');
      await P.until(`!window._sim.coreState().armed && document.getElementById('hudArmHint').classList.contains('show')`, 8000, name + ': disarmed, the arm hint up');
      // A wide toast (DISARMED) hides the hint's column a while (land-toast-wide).
      await P.toastGone(name + ': the DISARMED toast gone');
      await P.frames(3);
      assert.match((await P.state()).cls, /\bland-res\b/, name + ': the result panel stays, disarmed');
      await at(name + ': disarmed, the arm hint', { armed: false, hint: true, taps: ['#lapReplay', '#lapShare'] });
      return res;
    };
    let res = await fly('the Rig Loop', 'rig', 'rig-loop', rigLoop.gates, 1);
    assert.match(res.lap, /^Rig Loop RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE$/, 'Replay and SHARE, no Full loop: ' + res.lap);
    res = await fly('the builder loop', 'rig', builder.id, builder.gates, 1);
    assert.match(res.lap, /^Land Loop RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE$/, res.lap);
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('the cards at 751x260 and 812x319, sticks 112 and 168: the first-flight card, the tutorial (Skip), the Coach card in flight (Menu) and with its result (Retry, Next, Menu); nothing in a zone, each takes a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const fails = [];
  try {
    for (const [W, H] of [RYAN, [812, 319]]) {
      for (const px of [112, 168]) {
        const tag = `${W}x${H} stick ${px}`;
        // A first flight on touch (no card seen), the tutorial open with ?dev=1.
        const P = await openPage(port, { view: [W, H], mobile: true, query: 'dev=1', storage: { quadmathSimTouch: JSON.stringify({ mode: 2, size: px }) } });
        try {
          await P.tap('#menuFly');
          await sleep(800);
          await P.tap('#menuLayer .fly-map.on');
          await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
          // The first-flight card on the first ARM.
          await P.tap('#touchArm');
          await P.until(`document.getElementById('firstFlight').classList.contains('show')`, 5000, tag + ' the first-flight card');
          await P.frames(3);
          for (const e of await P.check({ armed: true })) fails.push(tag + ' first flight: ' + e);
          await P.tap('#touchArm');
          await P.until(`!window._sim.coreState().armed`, 5000, 'disarmed');
          // The tutorial (How to → Start tutorial), Skip.
          await P.evaluate(`(document.getElementById('menuHowTo').click(), document.getElementById('feelStartTut').click(), true)`);
          await P.until(`document.getElementById('feelTutorial').classList.contains('show') && !document.body.classList.contains('menu-open')`, 15000, tag + ' the tutorial');
          await P.frames(3);
          for (const e of await P.check({ armed: false, taps: ['#feelTutSkip'], big: ['#feelTutSkip'] })) fails.push(tag + ' tutorial: ' + e);
          await P.tap('#feelTutSkip');
          await P.until(`!document.getElementById('feelTutorial').classList.contains('show')`, 5000, tag + ' Skip takes the tutorial away');
          // A stick moved: the first-flight card goes (2.5 s after it came).
          await P.evaluate(`(window._touch.setStick('R', { x: 0.6, y: 0 }), true)`);
          await P.until(`!document.getElementById('firstFlight').classList.contains('show')`, 8000, tag + ' a stick takes the first-flight card away');
          await P.evaluate(`(window._touch.setStick('R', { x: 0, y: 0 }), true)`);
          // A Coach drill: before its arm, then in flight, Menu beside the card.
          if (await P.evaluate(`!!window._sim.coreState().armed`)) await P.tap('#touchArm');
          await P.evaluate(`(document.getElementById('menuCoach').click(), document.querySelector('.coach-row[data-drill]:not([disabled]):not(.locked)').click(), true)`);
          await P.until(`document.getElementById('coachHud').classList.contains('show') && !document.body.classList.contains('menu-open')`, 15000, tag + ' the Coach card');
          await P.frames(3);
          for (const e of await P.check({ armed: false, taps: ['#coachExit'], big: ['#coachExit'] })) fails.push(tag + ' Coach before its arm: ' + e);
          if (!(await P.armUp())) fails.push(tag + ' Coach: ARM did not arm ' + JSON.stringify(await P.state()));
          else {
            await P.until(`window._coach.phase() === 'fly' && !document.getElementById('coachMeta').textContent.startsWith('Space / aux to arm')`, 8000, tag + ' the drill under way');
            await P.frames(3);
            for (const e of await P.check({ armed: true, taps: ['#coachExit'], big: ['#coachExit'] })) fails.push(tag + ' Coach in flight: ' + e);
          }
          // Its result: Retry, Next, Menu.
          await P.evaluate(`(window._coach.finish(true), true)`);
          await P.until(`document.getElementById('coachActions').classList.contains('show')`, 5000, tag + ' the Coach result');
          // Its toast, and any that follows it (the rates the drill flew), gone.
          await P.toastGone(tag + ' the result toast gone', 15000);
          await P.frames(3);
          for (const e of await P.check({ taps: ['#coachRetry', '#coachNext', '#coachExit'], big: ['#coachRetry', '#coachNext', '#coachExit'] })) fails.push(tag + ' Coach result: ' + e);
          await P.tap('#coachExit');
          await P.until(`!window._coach.isActive() && document.body.classList.contains('menu-open')`, 5000, tag + ' Menu ends the drill, the ladder opens');
        } finally {
          await P.close();
        }
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// Every FLIPPED / STUCK hint a phone on its side on the touch sticks can be
// told (sim-feel.js flipHintText, stuckRespawnText): Easy and not, armed and
// not, the js and bf cores, a diff with and without a turtle switch, 3D.
const FLIP_TEXTS = [...new Set([
  ...[false, true].flatMap((easy) => [false, true].flatMap((armed) => ['js', 'bf'].flatMap((core) => [0, 5].flatMap((flipAux) => [false, true].map((stuck) =>
    flipHintText({ touch: true, easy, armed, core, flipAux, stuck, upZ: -1, clearanceM: 0 })))))),
  flipHintText({ touch: true, easy: true, stuck: true, upZ: 0.9, clearanceM: 0 }),
  flipHintText({ touch: true, threeD: true }), stuckRespawnText({ touch: true }),
])];

test('the FLIPPED toast at 751x260, 812x319 and 667x319, sticks 112 and 168, in free flight and over a loop\'s result: each hint whole on the screen, out of the stick zones, clear of the result panel', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  t.diagnostic('hints: ' + JSON.stringify(FLIP_TEXTS));
  const rigLoop = readTrack('rig-loop');
  const { server, port } = await serveRoot();
  // The rates toast said already (it waits for free flight, and would come
  // up mid-sweep).
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage({ quadmath_pilotName: 'LANDTEST', [BF_RATES_TOAST_KEY]: 'cruise' }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.evaluate(`${RUN}.then(() => true)`);
    const fails = [];
    const sweep = async (what) => {
      for (const [W, H] of [RYAN, [812, 319], [667, 319]]) {
        await P.resize(W, H);
        for (const px of [112, 168]) {
          await P.sticks(px, 2);
          for (const m of FLIP_TEXTS) {
            await P.evaluate(`(window._sim.feelToast(${JSON.stringify(m)}), true)`);
            await P.frames(3);
            for (const e of await P.check({})) { fails.push(`${what} ${W}x${H} stick ${px} "${m}": ${e}`); t.diagnostic(fails[fails.length - 1]); }
          }
        }
      }
      await P.resize(...RYAN);
      await P.sticks(112, 2);
      await P.toastGone(what + ': the last hint gone');
    };
    await sweep('free flight');
    // A loop to its finish (as the loops case), then the hints over its result.
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-loop'), true)`);
    await P.until(`String(window._sim.track()) === 'rig-loop' && !window._sim.coreState().armed`, 30000, 'on the Rig Loop\'s pad');
    await P.frames(3);
    await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints(rigLoop))}, 1)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.over`, 600000, 'the Rig Loop\'s finish');
    await P.toastGone('the result panel, the finish toast gone', TOAST_GONE_MS, `document.body.classList.contains('land-res')`);
    await sweep("over the loop's result");
    // A sprint (its result one line more: the panel's top higher).
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
    await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`, 30000, "on the Rig Sprint's pad");
    await P.frames(3);
    await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints(readTrack('rig-sprint')))}, 1)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.over`, 600000, "the Rig Sprint's finish");
    await P.toastGone("the sprint's result panel, the finish toast gone", TOAST_GONE_MS, `document.body.classList.contains('land-res')`);
    t.diagnostic('the sprint result: ' + (await P.state()).lap);
    await sweep("over the sprint's result");
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

// Every toast from the page's first script on: its text, whether it is up
// (its own opacity), its box, and the launch card's buttons then (the menu
// open). __bootToasts.over: a toast up over one of them.
const BOOT_TOASTS = `(() => { const log = window.__bootToasts = { all: [], over: [] };
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const inter = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  const look = () => { const t = document.getElementById('toast'); if (!t || t.style.opacity !== '1' || !t.textContent) return;
    const menu = document.body.classList.contains('menu-open'), tb = box(t);
    log.all.push([Math.round(performance.now()), t.textContent, menu]);
    if (!menu) return;
    for (const b of document.querySelectorAll('#startMenu button, #menuLayer button')) {
      const cs = getComputedStyle(b), bb = box(b);
      if (cs.display === 'none' || cs.visibility === 'hidden' || bb.r - bb.l < 2) continue;
      if (inter(tb, bb)) log.over.push([t.textContent, b.id || b.textContent.trim(), tb, bb]);
    } };
  document.addEventListener('DOMContentLoaded', () => { const t = document.getElementById('toast');
    if (t) new MutationObserver(look).observe(t, { childList: true, characterData: true, subtree: true, attributes: true }); });
})();`;

test('a phone upright at 360x677, a first visit: no toast over the launch card (Fly) from boot on; the rates toast waits for the flight', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: [360, 677], mobile: true, storage: {}, init: BOOT_TOASTS });
  try {
    // The core loads behind the launch card: give its toasts (and the rates
    // toast, 4 s) their time.
    await P.until(`document.body.classList.contains('menu-open')`, 10000, 'the launch card');
    await sleep(9000);
    let log = await P.evaluate(`JSON.stringify(window.__bootToasts)`);
    log = JSON.parse(log);
    t.diagnostic('over the launch card: ' + JSON.stringify(log.all));
    assert.deepEqual(log.over, [], 'no toast over a launch card button');
    assert.ok(!log.all.some(([, m]) => /^RATES: /.test(m)), 'the rates toast not spent on the launch card: ' + JSON.stringify(log.all));
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.until(`window.__bootToasts.all.some(([, m, menu]) => !menu && m === 'RATES: CRUISE — change in Tune')`, 15000, 'the rates toast in flight');
    log = JSON.parse(await P.evaluate(`JSON.stringify(window.__bootToasts)`));
    assert.equal(log.all.filter(([, m]) => /^RATES: /.test(m)).length, 1, 'said once: ' + JSON.stringify(log.all));
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('untouched elsewhere: a desktop, a phone upright, a touch tablet on its side and a phone on its side on a radio have no land-* class, no --land-stick, the footer and #osdTR', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const off = `(() => { const b = document.body; return { land: [...b.classList].filter((c) => /^land-/.test(c)), stick: b.style.getPropertyValue('--land-stick'),
    footer: getComputedStyle(document.querySelector('footer')).visibility, osdTR: getComputedStyle(document.getElementById('osdTR')).display,
    touch: b.classList.contains('touch-on'), view: [innerWidth, innerHeight] }; })()`;
  // Flying from the first screen (a radio flies straight away).
  const fly = async (P) => {
    await sleep(1500);
    if (!(await P.evaluate(`document.body.classList.contains('menu-open')`))) { await P.frames(3); return; }
    await P.evaluate(`(document.getElementById('menuFly').click(), true)`);
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.evaluate(`(document.querySelector('#menuLayer .fly-map.on').click(), true)`);
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.frames(3);
  };
  const want = (o, touch, what) => {
    assert.deepEqual(o.land, [], what + ': no land-* class');
    assert.equal(o.stick, '', what + ': no --land-stick');
    assert.equal(o.footer, 'visible', what + ': the footer');
    assert.notEqual(o.osdTR, 'none', what + ': #osdTR');
    assert.equal(o.touch, touch, what + ': touch sticks ' + (touch ? 'on' : 'off'));
  };
  try {
    // A desktop.
    let P = await openPage(port, { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN } });
    try { await fly(P); want(await P.evaluate(off), false, '1280x720'); } finally { await P.close(); }
    // A phone upright, then a touch tablet on its side: touch sticks on.
    P = await openPage(port, { view: [390, 844], mobile: true, storage: phoneStorage() });
    try {
      await fly(P);
      want(await P.evaluate(off), true, '390x844');
      for (const [W, H] of [[375, 812], [1024, 768]]) { await P.resize(W, H); want(await P.evaluate(off), true, W + 'x' + H); }
      // On its side the layout comes on (the switch is the view's, live).
      await P.resize(812, 319);
      assert.match((await P.state()).cls, /\bland-touch\b/, '812x319 on touch: on');
      await P.resize(390, 844);
      want(await P.evaluate(off), true, '390x844 again');
    } finally { await P.close(); }
    // A phone on its side flown on a radio: touch sticks off, so the layout is.
    P = await openPage(port, { view: [812, 375], mobile: true, storage: { quadmathSimFirstFlight: SEEN },
      pads: [{ id: TX, mapping: '', axes: [0, 0, -1, 0, -1, -1, -1, -1], buttons: 24 }] });
    try { await fly(P); want(await P.evaluate(off), false, '812x375 on a radio'); } finally { await P.close(); }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// A stand-in for the Fullscreen API (headless Chrome turns a real request
// down and the page keeps its size): it records each request, with whether
// the tap's user activation was live, and plays the browser's part. The
// first window.__fs.deny requests are turned down; userExit() is the pilot's
// back gesture.
const FS_STUB = `(() => { const S = window.__fs = { calls: [], exits: 0, el: null, deny: 0 };
  const change = () => setTimeout(() => document.dispatchEvent(new Event('fullscreenchange')), 0);
  Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get() { return S.el; } });
  Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get() { return true; } });
  Element.prototype.requestFullscreen = function (o) {
    S.calls.push({ el: this.tagName, act: navigator.userActivation ? navigator.userActivation.isActive : null, ui: o && o.navigationUI });
    if (S.deny > 0) { S.deny--; return Promise.reject(new TypeError('denied')); }
    S.el = this; change(); return Promise.resolve(); };
  Document.prototype.exitFullscreen = function () { S.exits++; S.el = null; change(); return Promise.resolve(); };
  S.userExit = () => { S.el = null; change(); }; })();`;
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

test('Android fullscreen: a go-fly tap asks (Fly, Resume), ARM and a stick never do; the pilot\'s back gesture ends the asks for the visit; turned upright, the sim leaves it; an iPhone, a phone upright and a desktop never ask', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const fs = async (P) => JSON.parse(await P.evaluate(`JSON.stringify({ calls: window.__fs.calls, exits: window.__fs.exits, on: !!document.fullscreenElement, sim: window._sim.fullscreen(),
    land: document.body.classList.contains('land-touch'), menu: document.body.classList.contains('menu-open'), view: [innerWidth, innerHeight] })`));
  const calls = async (P, n, what) => {
    const t0 = Date.now();
    let f = await fs(P);
    while (f.calls.length !== n && Date.now() - t0 < 3000) { await sleep(120); f = await fs(P); }
    assert.equal(f.calls.length, n, what + ': ' + JSON.stringify(f));
    return f;
  };
  const flyIn = async (P) => {
    await P.tap('#menuFly');
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.frames(3);
  };
  const resume = async (P) => {
    await P.tap('#menuBtn');
    await P.until(`document.body.classList.contains('menu-open') && !!window.__lh.shown(document.getElementById('menuResume'))`, 10000, 'the menu with Resume');
    await P.tap('#menuResume');
    await P.until(`!document.body.classList.contains('menu-open')`, 10000, 'flying again');
    await P.frames(3);
  };
  const stickTap = async (P, side) => {
    const c = await P.evaluate(`(() => { const b = document.querySelector('#touchLayer .vstick.${side}').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 2 }] });
    await sleep(60);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(150);
  };
  try {
    // A phone on its side, Android: the first request turned down (as headless
    // Chrome does), so ARM and a stick are taps with nothing in the way.
    let P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage(), init: FS_STUB });
    try {
      await P.evaluate(`(window.__fs.deny = 1, true)`);
      let f = await fs(P);
      assert.equal(f.calls.length, 0, 'nothing asked at boot: ' + JSON.stringify(f));
      await P.tap('#menuFly');
      f = await calls(P, 1, 'Fly asks');
      assert.equal(f.calls[0].el, 'HTML', 'the whole page: ' + JSON.stringify(f));
      assert.equal(f.calls[0].act, true, 'inside the tap\'s user activation: ' + JSON.stringify(f));
      assert.equal(f.calls[0].ui, 'hide');
      await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
      await P.tap('#menuLayer .fly-map.on');
      await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
      f = await calls(P, 2, 'a Fly map asks (the first was turned down)');
      assert.ok(f.on && f.sim.ours && !f.sim.declined, 'fullscreen, the sim\'s: ' + JSON.stringify(f));
      // The browser's resize: the S25+ without its bars. Every piece clear.
      await P.resize(...RYAN_FULL);
      for (const px of [112, 168]) {
        await P.sticks(px, 2);
        assert.deepEqual(await P.check({ armed: false }), [], `${RYAN_FULL.join('x')} stick ${px} in fullscreen`);
      }
      // The pilot's back gesture: out, and the bars back.
      await P.evaluate(`(window.__fs.userExit(), true)`);
      await P.until(`!document.fullscreenElement && window._sim.fullscreen().declined`, 5000, 'declined after the back gesture');
      await P.resize(...RYAN);
      // ARM, a stick, MENU and Resume: no ask for the rest of the visit.
      if (!(await P.armUp())) assert.fail('no arm: ' + JSON.stringify(await P.state()));
      await stickTap(P, 'right');
      await stickTap(P, 'left');
      await resume(P);
      await calls(P, 2, 'no ask after the back gesture (ARM, the sticks, Resume)');
    } finally { await P.close(); }

    // A new visit: ARM and a stick never ask (not declined, not fullscreen);
    // Resume does; turned upright, the sim leaves fullscreen itself.
    P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage(), init: FS_STUB });
    try {
      await P.evaluate(`(window.__fs.deny = 2, true)`);
      await flyIn(P);
      await calls(P, 2, 'Fly and a Fly map ask, both turned down');
      if (!(await P.armUp())) assert.fail('no arm: ' + JSON.stringify(await P.state()));
      await stickTap(P, 'right');
      await stickTap(P, 'left');
      await calls(P, 2, 'ARM and the sticks never ask');
      await resume(P);
      let f = await calls(P, 3, 'Resume asks');
      assert.ok(f.on && f.sim.ours, 'fullscreen: ' + JSON.stringify(f));
      await P.resize(360, 677);
      await P.until(`!document.fullscreenElement && !document.body.classList.contains('land-touch')`, 5000, 'upright: out of fullscreen');
      f = await fs(P);
      assert.equal(f.exits, 1, 'the sim left it: ' + JSON.stringify(f));
      assert.equal(f.sim.declined, false, 'the sim\'s own exit is no decline: ' + JSON.stringify(f));
    } finally { await P.close(); }

    // Never asked: an iPhone on its side, a phone upright, a desktop (a real
    // mouse click on Fly and a map).
    for (const [what, opts] of [
      ['an iPhone on its side', { view: RYAN, mobile: true, ua: IPHONE_UA, storage: phoneStorage(), init: FS_STUB }],
      ['a phone upright', { view: [360, 677], mobile: true, storage: phoneStorage(), init: FS_STUB }],
    ]) {
      P = await openPage(port, opts);
      try {
        await flyIn(P);
        await resume(P);
        await calls(P, 0, what + ' never asks');
      } finally { await P.close(); }
    }
    P = await openPage(port, { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN, quadmathSimInputChoice: 'keyboard' }, init: FS_STUB });
    try {
      const click = async (sel) => {
        const c = await P.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
        for (const type of ['mousePressed', 'mouseReleased']) await P.cdp('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', clickCount: 1 });
        await sleep(150);
      };
      await sleep(1500);
      if (await P.evaluate(`document.body.classList.contains('menu-open')`)) {
        await click('#menuFly');
        await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
        await click('#menuLayer .fly-map.on');
        await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
      }
      const f = await calls(P, 0, 'a desktop never asks');
      assert.equal(f.land, false);
    } finally { await P.close(); }
  } finally { await new Promise((r) => server.close(r)); }
});

// Upright on the touch sticks (sim.html placeTrickCol, body.port-touch): the
// trick score line and the trick call in a column left of the status card,
// under the touch bar, the top-left readouts and the rotate note. Every piece
// of the HUD a check reads there, by its box; the pieces the column places
// (MINE) must be clear of all of them. Out of this check's scope (another
// pass): #osdTL under the touch bar, #osdTR under the card and the note.
const PORTRAIT = [[360, 677], [375, 667], [390, 844], [412, 915], [320, 568]];
const PORT = String.raw`(() => {
  const L = window.__lh;
  const PP = { card: '#feelHud .feel-meta', armSlot: '#hudArmSlot', armHint: '#hudArmHint.show', touchBtns: '#touchBtns', note: '#touchLandscape', hudBtns: '#hudBtns',
    osdTL: '#osdTL', osdTR: '#osdTR', osdLap: '#osdLap', osdLand: '#osdLand', packHint: '#packHint', raceOffer: '#raceOffer', stickL: '#touchLayer .vstick.left',
    stickR: '#touchLayer .vstick.right', stickOverlay: '#stickOverlay', firstFlight: '#firstFlight', trickScore: '#trickScore', trickHud: '#trickHud:has(.show)', toast: '#toast' };
  const MINE = ['trickScore', 'trickHud', 'raceOffer', 'firstFlight'];
  const ALLOW = [['osdTL', 'touchBtns'], ['osdTR', 'card'], ['osdTR', 'note']];
  const allowed = (a, b) => { const k = (x) => x.replace(/^osdTR\d+$/, 'osdTR'); a = k(a); b = k(b); return ALLOW.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); };
  const box = (b) => ({ l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) });
  const inter = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  // #osdTR by its lines (text, right-aligned: the short ones end over the
  // card), every other piece by its box.
  const lineBoxes = (el) => {
    const rg = document.createRange();
    rg.selectNodeContents(el);
    const by = {};
    for (const r of rg.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const k = Math.round(r.top), b = by[k] || (by[k] = { l: Infinity, t: k, r: -Infinity, b: k });
      b.l = Math.min(b.l, Math.round(r.left)); b.r = Math.max(b.r, Math.round(r.right)); b.b = Math.max(b.b, Math.round(r.bottom));
    }
    return Object.values(by);
  };
  function pieces() {
    const out = {};
    for (const [k, sel] of Object.entries(PP)) {
      const el = document.querySelector(sel);
      if (!L.shown(el)) continue;
      if (k === 'osdTR') lineBoxes(el).forEach((b, i) => { out['osdTR' + i] = b; });
      else out[k] = box(el.getBoundingClientRect());
    }
    return out;
  }
  // MINE on screen, each over no other piece (o.need: these shown).
  function check(o = {}) {
    const P = pieces(), bad = [];
    for (const m of MINE) {
      const b = P[m];
      if (!b) continue;
      if (b.l < 0 || b.t < 0 || b.r > innerWidth || b.b > innerHeight) bad.push(m + ' off screen ' + JSON.stringify(b));
      for (const [k, q] of Object.entries(P)) {
        if (k === m || (MINE.includes(k) && MINE.indexOf(k) < MINE.indexOf(m)) || allowed(m, k)) continue;
        if (inter(b, q)) bad.push(m + ' over ' + k + ' ' + JSON.stringify([b, q]));
      }
    }
    for (const m of o.need || []) if (!P[m]) bad.push(m + ' not shown');
    return { bad, P };
  }
  // A text of an element whole in view: on screen, under no piece, and what
  // is drawn at its centre is the element (pointer events on for the test:
  // the HUD takes none). Returns [what is wrong or null, its box].
  function textIn(sel, needle) {
    const el = document.querySelector(sel);
    if (!L.shown(el)) return [sel + ' not shown', null];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n = null;
    while (w.nextNode()) if (w.currentNode.nodeValue.includes(needle)) { n = w.currentNode; break; }
    if (!n) return [sel + ' has no "' + needle + '": ' + el.textContent, null];
    const r = document.createRange();
    const i = n.nodeValue.indexOf(needle);
    r.setStart(n, i); r.setEnd(n, i + needle.length);
    const t = box(r.getBoundingClientRect());
    if (t.l < 0 || t.t < 0 || t.r > innerWidth || t.b > innerHeight) return [sel + ' "' + needle + '" off screen ' + JSON.stringify(t), t];
    for (const [k, q] of Object.entries(PP)) {
      const p = document.querySelector(q);
      if (!p || p === el || p.contains(el) || el.contains(p) || !L.shown(p)) continue;
      for (const pb of k === 'osdTR' ? lineBoxes(p) : [box(p.getBoundingClientRect())]) if (inter(t, pb)) return [sel + ' "' + needle + '" under ' + k + ' ' + JSON.stringify([t, pb]), t];
    }
    const pe = el.style.pointerEvents;
    el.style.pointerEvents = 'auto';
    const hit = document.elementFromPoint((t.l + t.r) / 2, (t.t + t.b) / 2);
    el.style.pointerEvents = pe;
    if (!hit || !(hit === el || el.contains(hit))) return [sel + ' "' + needle + '" covered by ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing'), t];
    return [null, t];
  }
  const lines = (sel) => { const el = document.querySelector(sel); const lh = parseFloat(getComputedStyle(el).lineHeight); return Math.round(el.getBoundingClientRect().height / lh * 10) / 10; };
  const T = () => window._tricks;
  const state = () => ({ view: [innerWidth, innerHeight], cls: document.body.className, run: T().runState(), angle: T().angleRun(), line: document.getElementById('trickScore').textContent,
    pop: document.getElementById('trickPop').textContent, mul: document.getElementById('trickMul').textContent, offer: window._sim.raceOffer().shown,
    vars: ['--trk-top', '--trk-left', '--trk-w', '--trk-pop'].map((v) => document.body.style.getPropertyValue(v)) });
  window.__pt = { pieces, check, textIn, lines, state };
  return true;
})()`;

test('a phone upright on the touch sticks, 360x677 (Ryan\'s S25+) and 375x667, 390x844, 412x915, 320x568: the run line and the trick call in a column left of the status card, clear of every piece; the longest Angle pops one line, whole; the longest Acro call whole; the run\'s end with the race offer, clear', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: PORTRAIT[0], mobile: true, storage: phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer .fly-map.on');
    await P.until(`!document.body.classList.contains('menu-open') && window._sim.map() === 'rig'`, 15000, 'flying the Rig');
    await P.evaluate(PORT);
    await P.evaluate(`${RUN}.then(() => true)`);
    const fails = [];
    const st = async () => JSON.parse(await P.evaluate(`JSON.stringify(window.__pt.state())`));
    const ev = async (expr) => JSON.parse(await P.evaluate(`JSON.stringify(${expr})`));
    // Placed again: the column's next tick (250 ms at most) and the pop's
    // scale-in (140 ms).
    const placed = async () => { await P.frames(3); await sleep(350); await P.frames(2); };
    const at = async (W, H) => { await P.resize(W, H); await placed(); };
    const look = async (what, o, texts) => {
      const c = await ev(`window.__pt.check(${JSON.stringify(o || {})})`);
      for (const e of c.bad) fails.push(what + ': ' + e);
      const boxes = {};
      for (const [sel, needle] of texts) {
        const [e, b] = await ev(`window.__pt.textIn(${JSON.stringify(sel)}, ${JSON.stringify(needle)})`);
        if (e) fails.push(what + ': ' + e);
        boxes[needle] = b;
      }
      t.diagnostic(what + ' ' + JSON.stringify({ state: await st(), pieces: c.P, texts: boxes }));
      return c.P;
    };
    // 1. On the pad before the first takeoff, the arm hint up: the longest
    // line between runs (4-digit scores) and the longest Acro call, Trippy
    // Spin round no object (two lines in the column).
    for (const [W, H] of PORTRAIT) {
      await at(W, H);
      await P.evaluate(`(document.getElementById('trickScore').textContent = 'BEST 1,234 · SILVER · GOLD AT 1,450', window._tricks._award('trippy', {}), true)`);
      await placed();
      const s = await st();
      assert.equal(s.cls.includes('port-touch'), true, W + 'x' + H + ': the column is on');
      assert.equal(s.pop, 'Trippy Spin · NO OBJECT', W + 'x' + H + ': the Acro call');
      await look(`on the pad ${W}x${H}`, { need: ['trickScore', 'trickHud', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450'], ['#trickPop', 'Trippy Spin · NO OBJECT']]);
      // Its tallest: the call on two lines with FLOW x1.6 and the bar, the arm hint up.
      await P.evaluate(`(window._tricks._pop('Trippy Spin · NO OBJECT', 1.6), true)`);
      await P.frames(2);
      await sleep(200);
      const n2 = await ev(`window.__pt.lines('#trickPop')`);
      if (n2 < 1.8) t.diagnostic(`${W}x${H}: the tall call on ${n2} lines`);
      await look(`the tallest call ${W}x${H}`, { need: ['trickScore', 'trickHud', 'armHint'] }, [['#trickPop', 'Trippy Spin'], ['#trickPop', 'NO OBJECT'], ['#trickMul', 'FLOW ×1.6']]);
      // The first-flight card (a first touch flight), as the page paints it: under the column and the arm hint.
      await P.evaluate(`(() => { const f = document.getElementById('firstFlight'); f.textContent = ''; const a = document.createElement('div'); a.textContent = ${JSON.stringify(FIRST_FLIGHT_TEXT.replace(' · Esc for menu', ' · ☰ for menu'))}; const b = document.createElement('div'); b.className = 'ff-pack'; b.textContent = ${JSON.stringify(FIRST_FLIGHT_PACK_TEXT.touch)}; f.append(a, b); f.classList.add('show'); return true; })()`);
      await placed();
      await look(`the first-flight card ${W}x${H}`, { need: ['trickScore', 'firstFlight', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450']]);
      await P.evaluate(`(document.getElementById('firstFlight').classList.remove('show'), true)`);
    }
    // 2. A run on Angle: its clock and score, and the widest Angle pops, each
    // one line with its points and FLOW ×1.6.
    await at(...PORTRAIT[0]);
    await P.evaluate(`window.__run.hover(2)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window._tricks.angleRun()`, 15000, 'an Angle run');
    for (const [W, H] of PORTRAIT) {
      await at(W, H);
      let s = await st();
      assert.equal(s.run, 'running', W + 'x' + H + ': the run still flies ' + JSON.stringify(s));
      const clock = (s.line.match(/^\d:\d\d · [\d,]+$/) || [null])[0];
      if (!clock) fails.push(`${W}x${H}: the run line reads ${s.line}`);
      await look(`the run ${W}x${H}`, { need: ['trickScore'] }, clock ? [['#trickScore', clock]] : []);
      for (const [pop, pts] of [['DOUBLE GAP +120', '+120'], ['POLE ORBIT +200', '+200'], ['TRIPLE GAP +160', '+160']]) {
        await P.evaluate(`(window._tricks._pop(${JSON.stringify(pop)}, 1.6), true)`);
        await P.frames(2);
        await sleep(200);
        s = await st();
        if (s.pop !== pop || s.mul !== 'FLOW ×1.6') fails.push(`${W}x${H}: ${pop} reads ${s.pop} / ${s.mul}`);
        await look(`${pop} ${W}x${H}`, { need: ['trickScore', 'trickHud'] }, [['#trickPop', pop], ['#trickPop', pts], ['#trickMul', 'FLOW ×1.6']]);
        const n = await ev(`window.__pt.lines('#trickPop')`);
        if (n > 1.2) fails.push(`${W}x${H}: ${pop} on ${n} lines`);
      }
    }
    // 3. The run's end (run out at once, as the race test does) and the race
    // offer beside its result, after 30 s in the air: RUN n · LAND TO GO
    // AGAIN, the offer under it, RACE takes a tap; a call while the offer is
    // up gives way.
    // The offer due (30 s in the air) waits for the run; the run then run
    // out with a call paid in its close (THREAD +40): the call is shown whole
    // and the offer waits for it, then comes.
    await at(...PORTRAIT[0]);
    await P.until(`window._sim.raceOffer().due || window._sim.raceOffer().shown || window._tricks.runState() !== 'running'`, 240000, 'the offer due in the run');
    const due = await ev(`({ due: window._sim.raceOffer().due, shown: window._sim.raceOffer().shown, run: window._tricks.runState() })`);
    assert.ok(due.due && !due.shown && due.run === 'running', 'the offer due, held for the run: ' + JSON.stringify(due));
    await P.evaluate(`(window._tricks.step(null, 60), window._tricks._pop('THREAD +40', 0), true)`);
    await P.frames(3);
    await sleep(150);
    const close = await ev(`({ run: window._tricks.runState(), offer: window._sim.raceOffer().shown, pop: document.getElementById('trickPop').textContent })`);
    if (close.offer) fails.push('the race offer came over the call paid at the run\'s end: ' + JSON.stringify(close));
    await look(`the run's close, its last call ${PORTRAIT[0].join('x')}`, { need: ['trickScore', 'trickHud'] }, [['#trickPop', 'THREAD +40']]);
    let offerUp = false;
    for (const t0 = Date.now(); !offerUp && Date.now() - t0 < 10000;) {
      offerUp = await P.evaluate(`window._sim.raceOffer().shown`);
      if (!offerUp) await sleep(100);
    }
    assert.ok(offerUp, 'the race offer, once the call has shown: ' + JSON.stringify(await P.state()));
    let sized = 0;
    for (const [W, H] of PORTRAIT) {
      await at(W, H);
      const s = await st();
      if (!s.offer) { t.diagnostic(`the offer's 10 s ran out before ${W}x${H}`); break; }
      sized++;
      assert.match(s.line, /^RUN [\d,]+ · LAND TO GO AGAIN$/, W + 'x' + H + ': the run line');
      await look(`the run's end ${W}x${H}`, { need: ['trickScore', 'raceOffer'] }, [['#trickScore', 'LAND TO GO AGAIN'], ['#trickScore', s.line.split(' · ')[0]]]);
      const tap = await P.evaluate(`window.__lh.taps('#raceOfferGo')`);
      if (tap) fails.push(`${W}x${H}: ${tap}`);
      await P.evaluate(`(window._tricks._pop('DOUBLE GAP +120', 1.6), true)`);
      await P.frames(2);
      const c = await ev(`window.__pt.check({ need: ['trickScore', 'raceOffer'] })`);
      for (const e of c.bad) fails.push(`the run's end, a call ${W}x${H}: ${e}`);
      if (c.P.trickHud) fails.push(`${W}x${H}: the call shows with the race offer up`);
    }
    assert.ok(sized >= 2, 'the offer checked at 360x677 and 375x667 at least: ' + sized);
    // 4. Its second showing, at a disarm (the arm hint up), between runs:
    // the longest line between runs and the longest map's name
    // (RACE THE PLAYGROUND, 19 gates), each size; the call gives way.
    await at(...PORTRAIT[0]);
    await P.until(`!window._sim.raceOffer().shown`, 20000, 'the first showing gone');
    await P.tap('#touchArm');
    await P.until(`window._sim.raceOffer().shown && !window._sim.coreState().armed`, 15000, 'the second showing, disarmed');
    await P.evaluate(`(window.__run.stop(), true)`);
    sized = 0;
    for (const [W, H] of PORTRAIT) {
      await at(W, H);
      await P.evaluate(`(document.getElementById('trickScore').textContent = 'BEST 1,234 · SILVER · GOLD AT 1,450', document.getElementById('raceOfferMap').textContent = 'RACE THE PLAYGROUND', document.getElementById('raceOfferGates').textContent = '19 gates', true)`);
      await placed();
      const s = await st();
      if (!s.offer) { t.diagnostic(`the second showing's 10 s ran out before ${W}x${H}`); break; }
      sized++;
      await look(`the second showing ${W}x${H}`, { need: ['trickScore', 'raceOffer', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450'], ['#raceOfferMap', 'PLAYGROUND'], ['#raceOfferGates', '19 gates']]);
      const tap = await P.evaluate(`window.__lh.taps('#raceOfferGo')`);
      if (tap) fails.push(`the second showing ${W}x${H}: ${tap}`);
      const go = await ev(`(() => { const b = document.getElementById('raceOfferGo').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })()`);
      if (go[0] < 44 || go[1] < 44) fails.push(`the second showing ${W}x${H}: RACE ${go}`);
    }
    assert.ok(sized >= 2, 'the second showing checked at 360x677 and 375x667 at least: ' + sized);
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});
