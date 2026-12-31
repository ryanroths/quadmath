// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome: the pause-menu latch (2b, rulings 2026-12-14), on a
// desktop (1280x720, the keyboard), the Rig Sprint flown by the RUN pilot
// (tools/coach_rig_autopilot.mjs, as tools/test_sim_landscape_hud_page.mjs).
// The headless repro of 2026-12-14 became these checks: before the fix, Esc
// mid-sprint froze the clock and Resume flew on with no run and no word, a
// stray MISSED GATE after; ? mid-sprint froze it and the run finished and
// asked to post.
//   - Esc mid-sprint in the air: RUN ENDED · MENU, said once; the run gone;
//     held off the ground, gate 0 from the air starts no run (LAND TO START A
//     RUN), no MISSED GATE; landed 0.5 s and up again, gate 0 starts one.
//   - ? mid-sprint: the same, and no finish, no card, nothing posted.
//   - A hidden tab mid-sprint: RUN ENDED · TAB HIDDEN once it is back.
//   - A stall of 1 s or more mid-sprint: RUN ENDED · PAUSED.
//   - V mid-sprint (a run recorded before it): RUN ENDED · REPLAY; V again
//     leaves the replay.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs); SKIP_CHROME_BOOT=1
// skips it all (the Node checks are tools/test_sim_pause_latch.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnBrowser } from './browser_guard.mjs';
import { TEST_CLOCK, PILOT_SEED } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    lapActions: '#osdLap .lap-actions', trickScore: '#trickScore', trickHud: '#trickHud:has(.show)', runCard: '#runCard', lineBanner: '#lineBanner', stickOverlay: '#stickOverlay',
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
  // over: LAND TO START A RUN set while a run's end was still showing (the
  // toast not hidden since), on the toast's own changes, so at any frame rate.
  const R = window.__run = { flight: null, toasts: [], all: [], over: 0 };
  // gaps: the page's own frames of 1 s or more.
  R.gaps = 0; let was = null;
  const gap = (ts) => { if (was !== null && ts - was >= 1000) R.gaps++; was = ts; requestAnimationFrame(gap); };
  requestAnimationFrame(gap);
  let ending = false;
  new MutationObserver(() => { const el = $('toast'), t = el.textContent;
    if (el.style.opacity === '0') ending = false;
    else if (t.startsWith('RUN ENDED')) ending = true;
    else { if (ending && t === 'LAND TO START A RUN') R.over++; ending = false; }
  }).observe($('toast'), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  new MutationObserver((ms) => { const t = $('toast').textContent; for (const m of ms) if (m.type === 'childList' && t) R.all.push(t); if (t && R.toasts[R.toasts.length - 1] !== t) R.toasts.push(t); }).observe($('toast'), { childList: true, characterData: true, subtree: true });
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
  const profile = mkdtempSync(join(tmpdir(), 'qm-pauselatch-'));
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
    const pads = JSON.stringify(opts.pads || []);
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED + `(() => { const pads = ${pads};
      Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value() { const out = [null, null, null, null];
        pads.forEach((p, i) => { out[i] = { id: p.id, index: i, mapping: p.mapping || '', connected: true, timestamp: performance.now(), axes: p.axes.slice(),
          buttons: Array.from({ length: p.buttons || 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; }); return out; } }); })();` });
    // opts.noStalls: no slow frame of the runner's own ends a run
    // (tools/sim_test_clock.mjs), for the tests of the other holds. The tests
    // of a stall are on the real clock.
    if (opts.noStalls) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: TEST_CLOCK });
    // window.__preFrame(ts): once a frame, before the frame's callbacks.
    // window.__jump: ms the page's clock (performance.now and the frame times)
    // is put on by, a stall of exactly that long at any frame rate.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const raf = window.requestAnimationFrame.bind(window); let last = -1;
      const real = performance.now.bind(performance); window.__jump = 0; performance.now = () => real() + window.__jump;
      window.requestAnimationFrame = (cb) => raf((ts) => { if (ts !== last) { last = ts; const h = window.__preFrame; if (h) { try { h(ts); } catch (e) { window.__preFrameError = String(e && e.stack || e); } } } cb(ts + window.__jump); }); })();` });
    // opts.init: a script of the test's, before the page's own.
    if (opts.init) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: opts.init });
    const size = async (W, H) => {
      await cdp('Emulation.setDeviceMetricsOverride', opts.mobile
        ? { width: W, height: H, deviceScaleFactor: 2, mobile: true, screenOrientation: W > H ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } }
        : { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    };
    if (opts.mobile) {
      await cdp('Emulation.setUserAgentOverride', { userAgent: PHONE_UA, platform: 'Android' });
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
    return { cdp, evaluate, tap, until, within, toastGone, frames, armUp, check, state, sticks, resize, close, debugPort };
  } catch (e) {
    await close();
    throw e;
  }
}

// Touch sticks at 112 px, Mode 2, Easy; every first-flight card seen (the
// cards' own test turns them back on).
const SEEN = 'keys,keyboard,touch,controller';

// Keys as a desktop sends them (keyDown, char for a printed key, keyUp).
const KEYS = {
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  '?': { key: '?', code: 'Slash', windowsVirtualKeyCode: 191, modifiers: 8, text: '?' },
  ' ': { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  v: { key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, text: 'v' },
  c: { key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, text: 'c' },
};
async function key(P, k) {
  const d = KEYS[k];
  await P.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...d });
  if (d.text) await P.cdp('Input.dispatchKeyEvent', { type: 'char', ...d });
  await P.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: d.key, code: d.code, windowsVirtualKeyCode: d.windowsVirtualKeyCode, modifiers: d.modifiers || 0 });
  await sleep(250);
}
const DESK = { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN, quadmathSimInputChoice: 'keyboard' } };
const READ = `JSON.stringify({ menu: document.body.classList.contains('menu-open'), card: window._sim.resultCard(), armed: window._sim.coreState().armed,
  lap: document.getElementById('osdLap').innerText.replace(/\\s+/g, ' ').slice(0, 120), toast: document.getElementById('toast').textContent,
  clock: Math.round(window._sim.simClockMs()), toasts: window.__run.toasts.slice(), all: window.__run.all.slice(), flight: window.__run.flight && { d: window.__run.flight.d, total: window.__run.flight.total, over: window.__run.flight.over, toast: window.__run.flight.toast } })`;
const read = async (P) => JSON.parse(await P.evaluate(READ));
const toastsSince = (P, n) => P.evaluate(`window.__run.toasts.slice(${n})`);

// The page on the Rig Sprint's pad, the RUN pilot loaded, disarmed.
// Past the page's first 10 s (LOAD_GRACE_MS), in which a long frame holds nothing.
const sinceLoad = (P) => P.evaluate('performance.now() - window._ttff');
const pastLoad = (P, ms = 10500) => P.until(`performance.now() - window._ttff >= ${ms}`, ms + 10000, ms + ' ms from the first frame');
async function onSprintPad(port, opts) {
  const P = await openPage(port, { ...DESK, ...opts });
  await sleep(1500);
  if (await P.evaluate(`document.body.classList.contains('menu-open')`)) await key(P, 'Escape');
  await P.evaluate(`${RUN}.then(() => true)`);
  await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
  await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed && !document.body.classList.contains('menu-open')`, 30000, 'on the pad');
  await P.frames(3);
  return P;
}
// The pilot on the line from just before gate 0 at v m/s, armed (Space).
// Space until it is armed. Pressed again only after 5 s: on slow frames the
// first press can take over 800 ms to show, and a second one then disarms it.
async function arm(P, on = 'window._sim.coreState().armed') {
  for (let i = 0; i < 3 && !(await P.evaluate(on)); i++) {
    await key(P, ' ');
    for (let t0 = Date.now(); Date.now() - t0 < 5000 && !(await P.evaluate(on));) await sleep(50);
  }
}
async function flyLine(P, v) {
  await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints(readTrack('rig-sprint')))}, ${v})`);
  await arm(P);
  assert.ok(await P.evaluate('window._sim.coreState().armed'), 'armed');
}
// Mid-sprint: the run live, past a third of the line, in the air.
// A slow runner's own frame of 1 s or more ends the run on the way there, or
// holds it before gate 0, as it should: down, and up again, three flights at
// most, and only where the page measured such a frame.
async function midSprint(P, v = 1) {
  let r = null;
  for (let go = 1; ; go++) {
    const n0 = (await read(P)).all.length;
    const g0 = await P.evaluate('window.__run.gaps');
    await flyLine(P, v);
    await P.until(`window.__run.flight.started && window.__run.flight.d > window.__run.flight.total * 0.35`, 120000, 'mid run');
    r = await read(P);
    const since = r.all.slice(n0);
    if (/ LINE /.test(r.lap) || go === 3 || await P.evaluate('window.__run.gaps') === g0) { assert.match(r.lap, / LINE /, `the run live (flight ${go}): ${r.lap}; said: ${JSON.stringify(since)}; latched ${r.card.latched}`); break; }
    await landHere(P);
    await P.until(`!window._sim.resultCard().latched`, 5000, 'landed: the latch off');
    await easyDown(P);
  }
  assert.equal(r.card.inAir, true, 'in the air');
  assert.equal(r.card.latched, false, 'no latch before the hold');
  return r;
}
// Down on the floor where it is and still, disarmed by nothing: the pilot
// stopped, the quad put on the floor upright, the throttle off.
async function landHere(P) {
  await P.evaluate(`(() => { window.__run.stop(); const s = window._sim, c = s.coreState().position; s.setTestStick({ r: 0, p: 0, y: 0, t: 0 });
    s.bfCore().teleport({ x: c.x, y: c.y, z: 0.03 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }); return true; })()`);
}
// Easy mode disarms on the floor at about the moment the latch clears: wait
// for it, or the next takeoff reads armed, presses no Space and sits there.
const easyDown = (P) => P.until(`!window._sim.coreState().armed`, 5000, 'Easy mode disarmed on the floor');
const ended = (list, why) => list.filter((t) => t === 'RUN ENDED · ' + why).length;
// Said once: every set of the toast counted (the same line set twice is two).
const saidOnce = (r, n0, why) => assert.equal(ended(r.all.slice(n0), why), 1, 'RUN ENDED · ' + why + ' set once: ' + JSON.stringify(r.all.slice(n0)));
const finishSeen = (list) => list.some((t) => /^(LINE|RUN) \d/.test(t) || /RESULT/.test(t));

for (const how of ['Escape', '?']) {
  test(`desktop: ${how === '?' ? '?' : 'Esc'} mid-sprint in the air ends the run (RUN ENDED · MENU, once)${how === '?' ? ', no finish, no card, nothing posted' : ''}; held off the ground no run begins at gate 0 (LAND TO START A RUN, no MISSED GATE); landed, up again, it does`, { timeout: 8 * 60 * 1000 }, async (t) => {
    if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
    const { server, port } = await serveRoot();
    const P = await onSprintPad(port, { noStalls: true });
    try {
      const before = await midSprint(P);
      const n0 = before.toasts.length, a0 = before.all.length;
      await key(P, how);
      await P.until(`document.body.classList.contains('menu-open')`, 5000, 'the menu');
      let r = await read(P);
      assert.equal(r.toast, 'RUN ENDED · MENU', 'said where the menu opens');
      assert.equal(r.card.latched, true, 'held in the air: the latch');
      assert.doesNotMatch(r.lap, / LINE /, 'the run gone from the lap panel: ' + r.lap);
      const c0 = r.clock;
      await sleep(2500);
      assert.equal((await read(P)).clock, c0, 'the clock held under the menu');
      // Out of the menu: Resume (Esc's way) or ? again (the keys card's way).
      if (how === 'Escape') await P.evaluate(`(document.getElementById('menuResume').click(), true)`);
      else await key(P, '?');
      await P.until(`!document.body.classList.contains('menu-open')`, 5000, 'flying again');
      await P.until(`window.__run.flight.over`, 240000, 'the pilot to the end of the line');
      await sleep(1500);
      r = await read(P);
      const after = r.toasts.slice(n0);
      assert.equal(ended(after, 'MENU'), 1, 'said once: ' + JSON.stringify(after));
      saidOnce(r, a0, 'MENU');
      assert.ok(!after.some((x) => /MISSED GATE/.test(x)), 'no MISSED GATE on a run that is not live: ' + JSON.stringify(after));
      assert.ok(!finishSeen(after), 'no finish: ' + JSON.stringify(after));
      assert.equal(r.card.up, false, 'no card');
      assert.equal(r.card.posted, false, 'nothing posted');
      assert.doesNotMatch(r.lap, /MISS/, 'no miss on the lap panel: ' + r.lap);
      // Gate 0 again from the air, no landing: no run.
      const n1 = r.toasts.length;
      await flyLine(P, 1);
      await P.until(`window.__run.flight.d > window.__run.flight.total * 0.2`, 60000, 'past gate 0');
      r = await read(P);
      let since = r.toasts.slice(n1);
      assert.ok(since.includes('LAND TO START A RUN'), 'said at gate 0: ' + JSON.stringify(since));
      assert.ok(!since.includes('LINE START'), 'no run from the air: ' + JSON.stringify(since));
      assert.equal(r.card.latched, true);
      // Landed 0.5 s upright on the floor: the latch off; up again, gate 0 starts one.
      await landHere(P);
      await P.until(`!window._sim.resultCard().latched`, 5000, 'landed: the latch off');
      await easyDown(P);
      const n2 = (await read(P)).toasts.length;
      await flyLine(P, 1);
      await P.until(`window.__run.toasts.slice(${n2}).includes('LINE START')`, 60000, 'a run from a takeoff after landing');
    } finally { await P.close(); await new Promise((r) => server.close(r)); }
  });
}

test('desktop: a stall of 1 s or more mid-sprint ends the run (RUN ENDED · PAUSED) and sets the latch', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port);
  try {
    await pastLoad(P);
    const before = await midSprint(P);
    // 2.5 s: a frame's time can be from before the stall ended, by up to about
    // a frame, so at CI's frame times a 1.3 s stall can read under 1 s.
    await P.evaluate(`(() => { const t = performance.now(); while (performance.now() - t < 2500); return true; })()`);
    await P.until(`!/ LINE /.test(document.getElementById('osdLap').innerText)`, 5000, 'the run ended');
    await P.frames(10);
    const r = await read(P);
    const after = r.toasts.slice(before.toasts.length);
    assert.equal(ended(after, 'PAUSED'), 1, JSON.stringify(after));
    saidOnce(r, before.all.length, 'PAUSED');
    assert.equal(r.toast, 'RUN ENDED · PAUSED', 'still the line on the screen, not LAND TO START A RUN over it');
    assert.equal(r.card.latched, true);
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

// One frame of 1.5 s, the page's clock put on by it (__jump), so it is in the
// next step whatever the frame rate.
const LONG_FRAME = 'window.__jump += 1500;';
test('desktop: a 1.5 s frame 3 s after the load, mid-sprint: the run goes on and nothing is held; Esc in those seconds still ends it', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port);
  try {
    const before = await midSprint(P);
    // No runner gets from a load to mid-sprint in 3 s, so the page's first
    // frame (window._ttff, the grace's start) is put 3 s back instead.
    const clock = await P.evaluate(`(() => { window._ttff = performance.now() - 3000; ${LONG_FRAME} return window._sim.simClockMs(); })()`);
    await P.until(`window._sim.simClockMs() > ${clock} + 600`, 20000, 'the sim stepping on');
    let r = await read(P);
    assert.ok(await sinceLoad(P) < 10000, 'still in the first 10 s: ' + await sinceLoad(P));
    assert.match(r.lap, / LINE /, 'the run live: ' + r.lap);
    assert.equal(r.card.inAir, true);
    assert.equal(r.card.latched, false, 'nothing held');
    assert.ok(!r.all.slice(before.all.length).some((x) => /^RUN ENDED|LAND TO START/.test(x)), JSON.stringify(r.all.slice(before.all.length)));
    await P.evaluate('(window._ttff = performance.now() - 3000, true)');
    await key(P, 'Escape');
    await P.until(`document.body.classList.contains('menu-open')`, 5000, 'the menu');
    r = await read(P);
    saidOnce(r, before.all.length, 'MENU');
    assert.equal(r.card.latched, true, 'held in the air by the menu');
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});
test('desktop: a 1.5 s frame 20 s or more after the load, mid-sprint: RUN ENDED · PAUSED, and the latch', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port);
  try {
    await pastLoad(P, 20000);
    const before = await midSprint(P);
    await P.evaluate(`(() => { ${LONG_FRAME} return true; })()`);
    await P.until(`!/ LINE /.test(document.getElementById('osdLap').innerText)`, 5000, 'the run ended');
    const r = await read(P);
    saidOnce(r, before.all.length, 'PAUSED');
    assert.equal(r.card.latched, true);
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

test('desktop: a hidden tab mid-sprint ends the run and sets the latch; RUN ENDED · TAB HIDDEN once it is back', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port, { noStalls: true });
  try {
    const before = await midSprint(P);
    await P.evaluate(`(window.__vis = [], document.addEventListener('visibilitychange', () => window.__vis.push(document.hidden)), true)`);
    // Another tab in front hides this one (headless Chrome, a real
    // visibilitychange); this one in front again shows it.
    const me = (await P.cdp('Target.getTargetInfo')).targetInfo.targetId;
    const other = await (await fetch(`http://127.0.0.1:${P.debugPort}/json/new?about:blank`, { method: 'PUT' })).json();
    await fetch(`http://127.0.0.1:${P.debugPort}/json/activate/${other.id}`);
    await P.until(`document.hidden`, 10000, 'hidden behind another tab');
    await sleep(1500);
    let r = await read(P);
    assert.doesNotMatch(r.lap, / LINE /, 'the run ended while hidden: ' + r.lap);
    await fetch(`http://127.0.0.1:${P.debugPort}/json/activate/${me}`);
    await fetch(`http://127.0.0.1:${P.debugPort}/json/close/${other.id}`);
    await P.until(`!document.hidden`, 10000, 'shown again');
    await P.until(`document.getElementById('toast').textContent === 'RUN ENDED · TAB HIDDEN'`, 5000, 'said once back');
    r = await read(P);
    const after = r.toasts.slice(before.toasts.length);
    assert.deepEqual(await P.evaluate('window.__vis'), [true, false], 'a real hide and show');
    assert.equal(ended(after, 'TAB HIDDEN'), 1, JSON.stringify(after));
    saidOnce(r, before.all.length, 'TAB HIDDEN');
    assert.equal(ended(after, 'PAUSED'), 0, 'the gap after it: the run over already, nothing more said');
    assert.equal(r.toast, 'RUN ENDED · TAB HIDDEN');
    assert.equal(r.card.latched, true);
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

test('desktop: V mid-sprint (a run recorded before it) ends the run (RUN ENDED · REPLAY) and plays the replay; V again leaves it', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port, { noStalls: true });
  try {
    // A finished run first, for V to replay; its card answered Not now.
    await flyLine(P, 2);
    await P.until(`window.__run.flight.over`, 240000, 'the first run');
    await P.until(`window._sim.resultCard().up || /^(LINE|RUN) \\d/.test(window.__run.flight.toast)`, 30000, 'a finish');
    if (await P.evaluate('window._sim.resultCard().up')) { await key(P, 'Escape'); await P.until(`!window._sim.resultCard().up`, 5000, 'Not now'); }
    await landHere(P);
    await P.until(`!window._sim.resultCard().latched`, 5000, 'down');
    const before = await midSprint(P);
    await key(P, 'v');
    await P.until(`window._sim.replayOn && window._sim.replayOn()`, 5000, 'the replay');
    let r = await read(P);
    const after = r.toasts.slice(before.toasts.length);
    assert.equal(ended(after, 'REPLAY'), 1, JSON.stringify(after));
    saidOnce(r, before.all.length, 'REPLAY');
    assert.doesNotMatch(r.lap, / LINE /);
    await key(P, 'v');
    await P.until(`!window._sim.replayOn()`, 5000, 'V leaves the replay');
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

test('desktop: a Coach drill live (armed) ends where the menu opens, by the card\'s Menu and by Esc: RUN ENDED · MENU once, the ladder up; a drill on its arm wait closes unsaid', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port, { noStalls: true });
  try {
    const drill = async () => {
      await key(P, 'c');
      await P.until(`!!document.querySelector('#menuLayer.show .coach-row[data-drill]')`, 5000, 'the ladder');
      await P.evaluate(`(document.querySelector('#menuLayer.show .coach-row[data-drill]').click(), true)`);
      await P.until(`window._coach.isActive() && window._coach.phase() === 'arm' && !document.body.classList.contains('menu-open')`, 30000, 'a drill on its arm wait');
    };
    const live = async () => {
      await arm(P, `window._coach.phase() === 'fly'`);
      assert.equal(await P.evaluate(`window._coach.phase()`), 'fly', 'live');
    };
    for (const how of ['card', 'Escape']) {
      await drill();
      await live();
      const a0 = (await read(P)).all.length;
      if (how === 'card') await P.evaluate(`(document.getElementById('coachExit').click(), true)`);
      else await key(P, 'Escape');
      await P.until(`!!document.querySelector('#menuLayer.show .coach-row[data-drill]')`, 5000, how + ': the ladder');
      const r = await read(P);
      assert.equal(await P.evaluate(`window._coach.isActive()`), false, how + ': the drill over');
      assert.equal(r.toast, 'RUN ENDED · MENU', how);
      saidOnce(r, a0, 'MENU');
      for (let i = 0; i < 3 && (await P.evaluate(`document.body.classList.contains('menu-open')`)); i++) await key(P, 'Escape'); // the ladder, then the menu
      await P.until(`!document.body.classList.contains('menu-open')`, 5000, 'flying');
      if (await P.evaluate('window._sim.coreState().armed')) { await key(P, ' '); await sleep(500); }
    }
    // On its arm wait (nothing timed yet): the card's Menu closes it, unsaid.
    await drill();
    const a0 = (await read(P)).all.length;
    await P.evaluate(`(document.getElementById('coachExit').click(), true)`);
    await P.until(`!!document.querySelector('#menuLayer.show .coach-row[data-drill]')`, 5000, 'the ladder');
    const r = await read(P);
    assert.equal(ended(r.all.slice(a0), 'MENU'), 0, 'nothing ended: ' + JSON.stringify(r.all.slice(a0)));
    assert.equal(await P.evaluate(`window._coach.isActive()`), false);
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

// A pad the page can plug in: getGamepads reads window.__pad.
const PLUG = `Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value() { return [window.__pad || null, null, null, null]; } });`;
test('desktop: a gamepad plugged in mid-sprint ends the run and sets the latch; RUN ENDED · CONTROLLER CHANGED is said once the controller card is answered, not under it', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { ...DESK, init: PLUG, noStalls: true });
  try {
    await sleep(1500);
    if (await P.evaluate(`document.body.classList.contains('menu-open')`)) await key(P, 'Escape');
    await P.evaluate(`${RUN}.then(() => true)`);
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
    await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed && !document.body.classList.contains('menu-open')`, 30000, 'on the pad');
    const before = await midSprint(P);
    await P.evaluate(`(() => { window.__pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, mapping: 'standard', connected: true, timestamp: performance.now(),
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
      const e = new Event('gamepadconnected'); e.gamepad = window.__pad; dispatchEvent(e); return true; })()`);
    await P.until(`!/ LINE /.test(document.getElementById('osdLap').innerText)`, 5000, 'the run ended');
    let r = await read(P);
    assert.equal(r.card.latched, true, 'held off the ground: the latch');
    const card = await P.evaluate(`document.body.classList.contains('prompt-open')`);
    if (card) {
      assert.equal(ended(r.all.slice(before.all.length), 'CONTROLLER CHANGED'), 0, 'not said under the card');
      await P.evaluate(`(document.getElementById('feelKeys').click(), true)`);
      await P.until(`!document.body.classList.contains('prompt-open')`, 5000, 'the card answered');
    }
    await P.until(`window.__run.all.slice(${before.all.length}).includes('RUN ENDED · CONTROLLER CHANGED')`, 5000, 'said');
    await P.frames(3);
    r = await read(P);
    saidOnce(r, before.all.length, 'CONTROLLER CHANGED');
    assert.equal(r.toast, 'RUN ENDED · CONTROLLER CHANGED', 'on the screen' + (card ? ' once the card is answered, after its own lines' : ''));
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

test('desktop: the 60 s freestyle run, Esc in the air: RUN ENDED · MENU; at resume no run begins from the air (LAND TO START A RUN, after the run\'s end, not over it); landed and up again, a run', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { ...DESK, noStalls: true });
  try {
    await sleep(1500);
    await P.evaluate(`${RUN}.then(() => true)`);
    await P.evaluate(`(window._sim.startFreestyle('rig'), true)`);
    await P.until(`!document.body.classList.contains('menu-open') && !window._sim.coreState().armed`, 30000, 'free flight on the pad');
    const up = async () => {
      await P.evaluate(`window.__run.hover(1.2)`);
      await arm(P);
    };
    await up();
    await P.until(`window._tricks.runState() === 'running'`, 15000, 'a 60 s run from the takeoff');
    await sleep(1500);
    const a0 = (await read(P)).all.length;
    await key(P, 'Escape');
    await P.until(`document.body.classList.contains('menu-open')`, 5000, 'the menu');
    let r = await read(P);
    assert.equal(r.toast, 'RUN ENDED · MENU');
    assert.equal(r.card.latched, true);
    assert.equal(await P.evaluate(`window._tricks.runState()`), 'idle', 'voided');
    await P.evaluate(`(document.getElementById('menuResume').click(), true)`);
    await P.until(`!document.body.classList.contains('menu-open')`, 5000, 'flying');
    await P.until(`window.__run.toasts.slice(-1)[0] === 'LAND TO START A RUN'`, 8000, 'LAND TO START A RUN once the end is gone');
    assert.equal(await P.evaluate('window.__run.over'), 0, 'the end left on the screen its time, not LAND TO START A RUN over it');
    assert.equal(await P.evaluate(`window._tricks.runState()`), 'idle', 'no run from the air');
    r = await read(P);
    saidOnce(r, a0, 'MENU');
    await landHere(P);
    await P.until(`!window._sim.resultCard().latched`, 5000, 'landed: the latch off');
    await easyDown(P);
    await up();
    await P.until(`window._tricks.runState() === 'running'`, 15000, 'a run from a takeoff after landing');
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});

// The quad is placed above its pad and drops onto it; a pilot can arm in the
// drop and climb without touching down. A slow load's stall of 1 s or more in
// the drop holds nothing, or that first flight is refused its run
// (tools/test_sim_fs_run.mjs: not held, its takeoff is a run).
// The drop is begun again at 0.4 m, rising at 1.9 m/s: under 0.6 m at its top
// (the pads place it up to 0.53 m up) and still 0.1 m up 500 ms on. A frame
// steps 250 ms at most, so the quad is in the air at the stall and still is
// after the stall's own step, at any frame rate. The stall is the page's clock
// put on by 1.3 s (__jump), so it is in the very next step. The same stall
// once it has flown holds it.
const DROP_STALL = `(() => { const S = window.__drop = { at: null, after: null }; let put = null;
  const look = () => { const s = window._sim, c = s.coreState(); return { clock: s.simClockMs(), clearance: c.clearance, armed: !!c.armed, latched: s.resultCard().latched }; };
  const f = () => { const s = window._sim, n = look();
    if (put === null) { const p = s.coreState().position; s.bfCore().teleport({ x: p.x, y: p.y, z: 0.4 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 1.9 }); put = n.clock; }
    else if (!S.at) { if (n.clock !== put) { S.at = n; window.__jump += 1300; } }
    else if (n.clock !== S.at.clock) { S.after = n; return; }
    requestAnimationFrame(f); };
  requestAnimationFrame(f); return true; })()`;
test('desktop: a stall of 1 s or more in the drop onto the pad holds nothing while the quad has not been armed since it was placed; once flown, the same stall does', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await onSprintPad(port);
  const stall = async () => {
    await P.evaluate(DROP_STALL);
    await P.until(`!!window.__drop.after`, 20000, 'the stall and the step after it');
    const S = JSON.parse(await P.evaluate('JSON.stringify(window.__drop)'));
    for (const x of [S.at, S.after]) assert.ok(x.clearance > 0.04 && x.clearance < 0.6 && !x.armed, 'in the drop, disarmed: ' + JSON.stringify(S));
    assert.equal(S.at.latched, false, 'nothing held before: ' + JSON.stringify(S));
    return S;
  };
  try {
    // Let the map's late art reach the core first (bfWorldWatch places a
    // disarmed quad again, and a latch goes with it).
    await sleep(2500);
    await pastLoad(P); // the drop's own rule, not the load's
    let S = await stall();
    assert.equal(S.after.latched, false, 'the drop onto the pad: nothing held: ' + JSON.stringify(S));
    // Armed on the floor, so flown; disarmed again.
    await P.until(`window._sim.coreState().clearance < 0.04`, 10000, 'down');
    await arm(P);
    assert.ok(await P.evaluate('window._sim.coreState().armed'), 'armed');
    await key(P, ' ');
    await P.until(`!window._sim.coreState().armed`, 5000, 'disarmed');
    S = await stall();
    assert.equal(S.after.latched, true, 'flown, then held off the ground: held: ' + JSON.stringify(S));
  } finally { await P.close(); await new Promise((r) => server.close(r)); }
});
