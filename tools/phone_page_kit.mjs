// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome with sim.html open as a phone (or a desktop), for the page
// tests that read where the HUD's pieces sit: tools/test_sim_landscape_hud_page.mjs
// (a phone on its side) and tools/test_sim_fs_run_page.mjs (upright, the
// freestyle run's line and trick calls). openPage boots the page and hands back
// its driver; window.__lh in it reads the pieces; RUN flies it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnBrowser } from './browser_guard.mjs';
import { TEST_CLOCK } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The longest a wait for no toast on the screen takes (toastGone): a 4 s toast
// (the rates) after another one, its fade and the 700 ms it waits, with room.
export const TOAST_GONE_MS = 9000;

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
export async function serveRoot() {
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
export const TX = 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)';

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
  const PIECES = { osdTL: '#osdTL', osdBC: '#osdBC', osdBR: '#osdBR', osdTR: '#osdTR', osdGate: '#osdGate', osdLand: '#osdLand', trickPop: '#trickPop', touchBtns: '#touchBtns', fsBtn: '#fsBtn', menuBtn: '#menuBtn', gear: '#gear',
    hudAcro: '#hudAcro', hud3d: '#hud3d', hudQuad: '#hudQuad', hudMode: '#hudMode', hudArm: '#hudArm', armHint: '#hudArmHint.show', armCal: '#hudArmCal',
    packHint: '#packHint', raceOffer: '#raceOfferGo', toast: '#toast', lapA: '#osdLap .land-a', lapB: '#osdLap .land-b', lapC: '#osdLap .land-c',
    lapActions: '#osdLap .lap-actions', trickScore: '#trickScore', trickHud: '#trickHud:has(.show)', runCard: '#runCard', lineBanner: '#lineBanner', stickOverlay: '#stickOverlay',
    firstFlight: '#firstFlight', feelTutorial: '#feelTutorial', coachHud: '#coachHud' };
  // Pieces that are one thing, or meant to sit together.
  const GROUPS = [['touchBtns', 'fsBtn', 'menuBtn', 'gear', 'hudAcro', 'hud3d'], ['hudQuad', 'hudMode', 'hudArm'], ['lapA', 'lapB', 'lapC', 'lapActions'], ['armHint', 'armCal'], ['trickHud', 'trickPop']];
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
    // FULL (an Android phone, not fullscreen): wherever it shows, it takes a tap.
    if (shown(document.getElementById('fsBtn'))) { const e = taps('#fsBtn'); if (e) bad.push(e); }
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
export const RUN = String.raw`import('/tools/coach_rig_autopilot.mjs').then((A) => {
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
export async function openPage(port, opts) {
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
export const SEEN = 'keys,keyboard,touch,controller';
export const phoneStorage = (more = {}) => ({ quadmathSimTouch: JSON.stringify({ mode: 2, size: 112 }), quadmathSimFirstFlight: SEEN, ...more });
