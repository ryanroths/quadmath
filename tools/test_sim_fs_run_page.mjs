// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome: the freestyle run on the page (sim.html fsRunTick,
// fsRunResult; sim-tricks.js beginRun, the HUD's run line).
//   - Desktop, keyboard, the Rig on the bf core, Angle. Before a takeoff the
//     HUD's line is BRONZE AT 110. The takeoff starts a run on the board
//     f.rig.<geometry>.65.angle.p<PHYS_VER>.s<SCORE_VER> (the Angle line);
//     the line is the clock and the run's score, the live combo in it.
//   - The race offer is held while the run flies: past 30 s in the air it is
//     due and not shown. The run's tricks (a Yaw Spin and a Dive, 226 in
//     Node) make it a bronze run. At the run's time (run out with the test
//     hook) the run is done: one toast (RUN n · BRONZE! · SILVER AT 400),
//     the offer up beside it, the line RUN n · LAND TO GO AGAIN, and no new
//     run while the quad stays up. The best and the medal are stored once,
//     at the end.
//   - Landed and disarmed: ready again; the line BEST n · BRONZE · SILVER AT
//     400; the pack the run flew on swapped for a full one before the next
//     takeoff (the fresh-pack rule, sim.html fsPackTick).
//   - A second run (the Angle line) switched to Acro is voided (rulings
//     2026-12-13): RUN ENDED · MODE CHANGED said, nothing on the Acro
//     board, and no run begins until the quad has been down (LAND TO START
//     A RUN, after the reason). R respawns it: no run toast (RESET says it).
//   - A third run, landed: P ends it (pack), the score kept.
//   - A phone upright on the touch sticks (body.port-hud, placePort) at
//     360x677 (Ryan's S25+ in Brave upright), 375x667, 390x844, 412x915 and
//     320x568, and a tablet upright (body.port-touch, placeTrickCol) at
//     768x1024: the trick score line and the trick call (on the phone in rows
//     4 and 5, on the tablet in a column left of the status card), each in view and over no other piece: on the pad (the
//     longest line between runs, the longest Acro call, Trippy Spin round no
//     object, the arm hint up; that call on two lines with FLOW x1.6 and the
//     bar, its tallest, over the arm hint's slot; the first-flight card under
//     them); in an Angle run (its clock and score, and
//     DOUBLE GAP +120, POLE ORBIT +200, TRIPLE GAP +160 with FLOW x1.6, each
//     one line, its points in view); at the run's end a call paid in its
//     close shown whole, then the race offer (on a tablet under the line, a
//     later call giving way; on a phone over the sticks, both shown), the
//     result toast clear of them, and at
//     its second showing on a disarm (the arm hint up, RACE THE PLAYGROUND).
//     Boxes in the log. Here, not in the landscape HUD file, whose CI job has
//     no time left for it.
// The run's rules are in tools/test_sim_tricks_run.mjs and the HUD line's
// states in tools/test_sim_fs_run.mjs (Node). The race offer's own timing
// is tools/test_sim_race_offer_page.mjs, which runs each run out at once.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs); skipped under
// SKIP_CHROME_BOOT=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spawnBrowser } from './browser_guard.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { RUN_S, MEDAL_NAMES, medalRank, nextMedal, formatScoreFull, TRICKS_KEY, SCORE_VER, ACRO_SCORE_VER, COMBO_WINDOW_S } from '../sim-tricks.js';
import { PHYS_VER } from '../sim-retention.js';
import { FIRST_FLIGHT_TEXT, FIRST_FLIGHT_PACK_TEXT } from '../sim-feel.js';
import { BF_RATES_TOAST_KEY } from '../sim-rates.js';
import { TEST_CLOCK, testClock } from './sim_test_clock.mjs';
import { serveRoot as serveKitRoot, openPage, phoneStorage, RUN } from './phone_page_kit.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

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
    '.mp3': 'audio/mpeg', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2',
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
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 120000);
    const on = (msg) => {
      const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
      if (o.id !== id) return;
      clearTimeout(t);
      ws.removeEventListener('message', on);
      if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error)));
      else resolve(o.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
async function evaluate(ws, expression) {
  const r = await cdp(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text).slice(0, 800));
  return r.result ? r.result.value : undefined;
}
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* ignore */ } }
}

// The start screens closed; every toast kept, in order; and the pilot, once
// a frame, through _sim.setTestStick (which leaves the race offer on, where
// _sim.setTestPilot turns it off): disarmed or 'off', the sticks at rest;
// 'hold', h metres up, the other sticks centred; 'land', down slowly and 0
// on the floor.
const PAGE = `(() => {
  ['startMenu', 'feelPrompt', 'menuLayer', 'firstFlight'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.classList.remove('open', 'show'); el.style.display = 'none'; }
  });
  document.body.classList.remove('menu-open');
  if (window._sim.looks && window._sim.looks.setMenuOpen) window._sim.looks.setMenuOpen(false);
  if (window._feel && window._feel.hideFirstRun) window._feel.hideFirstRun();
  const s = window._sim, toastEl = document.getElementById('toast');
  const P = window.__fs = { mode: 'off', h: 1, I: 0, toasts: [], cards: [], error: null };
  // The result cards, as each comes up (sim-trick-feel.js: made with the HUD).
  const card = document.getElementById('runCard');
  new MutationObserver(() => { if (!card.hidden) P.cards.push(card.textContent); }).observe(card, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { const t = toastEl.textContent; if (t && P.toasts[P.toasts.length - 1] !== t) P.toasts.push(t); })
    .observe(toastEl, { childList: true, characterData: true, subtree: true });
  const tick = () => {
    try {
      const c = s.coreState();
      if (!c.armed || P.mode === 'off') s.setTestStick({ r: 0, p: 0, y: 0, t: 0 });
      else if (P.mode === 'land') s.setTestStick({ r: 0, p: 0, y: 0, t: c.clearance <= 0.04 ? 0 : 0.12 });
      else {
        const e = P.h - c.position.z;
        P.I = Math.max(-0.35, Math.min(0.35, P.I + e * 0.01));
        s.setTestStick({ r: 0, p: 0, y: 0, t: Math.max(0.05, Math.min(0.95, 0.4 + P.I + 0.3 * e - 0.25 * c.velocity.z)) });
      }
    } catch (e) { P.error = String(e && e.stack || e); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
})()`;
const SNAP = `JSON.stringify((() => {
  const s = window._sim, T = window._tricks, c = s.coreState(), o = s.raceOffer();
  return { armed: !!c.armed, air: !!c.airborne, z: +c.position.z.toFixed(2), clr: +c.clearance.toFixed(3), speed: Math.hypot(c.velocity.x, c.velocity.y, c.velocity.z),
    state: T.runState(), key: T.runKey(), t: T.runTime(), score: T.runScore(), result: T.runResult(),
    line: document.getElementById('trickScore') ? document.getElementById('trickScore').textContent : null,
    offer: { shown: o.shown, due: o.due, airMs: o.airMs, shows: o.shows }, toasts: window.__fs.toasts.slice(-6), cards: window.__fs.cards, error: window.__fs.error,
    mode: window._qp.flightMode, core: s.core() };
})())`;

test('the freestyle run on the page: the line before, in and after a run; the race offer held to its time; one card, the best and the medal at its end; ready once landed; a mode switch mid-run voids it; R and P end it early', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const profile = mkdtempSync(join(tmpdir(), 'qm-fsrun-'));
  const child = spawnBrowser(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
    '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--window-size=640,360', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let ws = null;
  try {
    let debugPort = 0;
    for (let i = 0; i < 300 && !debugPort; i++) {
      await sleep(100);
      try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ }
    }
    assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
    let page = null;
    for (let i = 0; i < 300 && !page; i++) {
      await sleep(100);
      try { page = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((p) => p.type === 'page' && p.webSocketDebuggerUrl); } catch (e) { /* coming up */ }
    }
    assert.ok(page, 'no CDP page\n' + stderr.slice(-400));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
    await cdp(ws, 'Runtime.enable');
    await cdp(ws, 'Page.enable');
    // No runner's slow frame ends a timed run (tools/sim_test_clock.mjs).
    await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: TEST_CLOCK });
    const thrown = [];
    ws.addEventListener('message', (msg) => {
      try {
        const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
        if (o.method === 'Runtime.exceptionThrown') { const ex = o.params.exceptionDetails || {}; thrown.push((ex.exception && (ex.exception.description || ex.exception.value)) || ex.text); }
      } catch (e) { /* ignore */ }
    });
    // One keydown (rawKeyDown only: rawKeyDown + keyDown toggles Space twice).
    const key = async (k, code, vk) => {
      await cdp(ws, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk });
      await sleep(60);
      await cdp(ws, 'Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
    };
    const space = () => key(' ', 'Space', 32);
    const snap = async () => JSON.parse(await evaluate(ws, SNAP));
    const until = async (fn, ms, what) => {
      const t0 = Date.now();
      let v = null;
      while (Date.now() - t0 < ms) { v = await fn(); if (v) return v; await sleep(150); }
      assert.fail(what + ': ' + JSON.stringify(await snap()));
    };
    const pilot = (mode, h) => evaluate(ws, `(window.__fs.mode = '${mode}', ${h != null ? `window.__fs.h = ${h}, window.__fs.I = 0, ` : ''}true)`);
    // Armed (Space, the throttle down), then up to h metres; Betaflight can
    // refuse an early arm: Space again while it is not armed.
    const takeOff = async (h = 1.0) => {
      await pilot('hold', h);
      for (let i = 0; i < 5 && !(await snap()).armed; i++) {
        await space();
        const t0 = Date.now();
        while (Date.now() - t0 < 4000 && !(await snap()).armed) await sleep(100);
      }
      return until(async () => { const s = await snap(); return s.state === 'running' ? s : null; }, 30000, 'a run begins at the takeoff');
    };
    const landAndDisarm = async () => {
      await pilot('land');
      await until(async () => { const s = await snap(); return s.clr <= 0.04 && s.speed < 0.5 ? s : null; }, 20000, 'landed');
      const t0 = Date.now();
      while (Date.now() - t0 < 2000 && (await snap()).armed) await sleep(100);
      if ((await snap()).armed) await space();
      await until(async () => !(await snap()).armed, 5000, 'disarmed');
      await pilot('off');
    };

    // A visitor on the keyboard, the Rig, the 65 on the bf core.
    await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/robots.txt` });
    await sleep(300);
    await evaluate(ws, `localStorage.clear(), localStorage.setItem('quadmathSimInputChoice', 'keyboard'), localStorage.setItem('quadmathSimFirstFlight', 'keys,keyboard,touch,controller'), localStorage.setItem('ryflyDroneType', 'whoop65'), true`);
    await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/sim.html?quality=low&map=rig` });
    const t0 = Date.now();
    let ok = false;
    while (!ok && Date.now() - t0 < 150000) {
      await sleep(250);
      try { ok = await evaluate(ws, `!!(window._sim && window._simQueryBooted && window._tricks && window._sim.core() === 'bf' && window._sim.looks && window._sim.looks.fps && window._sim.looks.fps.ready)`); } catch (e) { /* navigating */ }
    }
    assert.ok(ok, 'booted on the bf core; thrown ' + JSON.stringify(thrown.slice(-3)));
    await evaluate(ws, PAGE);
    await cdp(ws, 'Page.bringToFront');

    // Before a takeoff.
    let s = await until(async () => { const v = await snap(); return v.line ? v : null; }, 10000, 'the HUD line');
    assert.equal(s.state, 'idle');
    assert.equal(s.mode, 'angle', 'the keyboard flies Angle');
    assert.equal(s.line, 'BRONZE AT 110');

    // The takeoff starts a run on the Rig's Angle board for the 65.
    s = await takeOff(1.0);
    const angleKey = s.key;
    assert.match(angleKey, new RegExp('^f\\.rig\\.[0-9a-f]{8}\\.65\\.angle\\.p' + PHYS_VER + '\\.s' + SCORE_VER + '$'));
    // The same board on Acro: its own scoring version (ACRO_SCORE_VER), so this is the key an Acro run would write.
    const acroKey = angleKey.replace('.angle.', '.acro.').replace(/\.s\d+$/, '.a' + ACRO_SCORE_VER);
    assert.match(s.line, /^[01]:\d\d · \d/, 'the clock and the score: ' + s.line);
    // Tricks in it (the test hook, as the detector calls them): the live
    // combo counts on the line. An Angle run on the bf core pays the Yaw
    // Spin, the Cradle and the Dive of the old tricks (the Angle line, R1);
    // a Yaw Spin and a Dive make a bronze run (75 + 151 = 226 in Node: Rig
    // bronze 110, silver 400), so the next medal shows on the card and line.
    const pts = JSON.parse(await evaluate(ws, `JSON.stringify([window._tricks._award('yawspin', {}), window._tricks._award('dive', {})])`));
    assert.ok(pts.every((p) => p > 0), 'each pays: ' + pts);
    s = await snap();
    const live = s.score;
    assert.ok(live >= 110 && live < 400, 'a bronze run: ' + live);
    await until(async () => { const v = await snap(); return v.line.endsWith(' · ' + formatScoreFull(live)) ? v : null; }, 5000, 'the live combo on the line');

    // The race offer is held while the run flies: due past 30 s in the air,
    // not shown.
    s = await until(async () => { const v = await snap(); return v.offer.airMs >= 30500 ? v : null; }, 300000, '30 s in the air');
    assert.equal(s.state, 'running', 'still the run: ' + JSON.stringify(s));
    assert.equal(s.offer.shown, false, 'the offer held');
    assert.equal(s.offer.due, true, 'and due');
    assert.equal(s.offer.shows, 0);
    const mid = JSON.parse(await evaluate(ws, `localStorage.getItem('${TRICKS_KEY}') || '{}'`));
    assert.equal((mid.runs || {})[angleKey] || 0, 0, 'no best written mid-run');

    // Its time (run out with the test hook): done, one card, the offer up.
    await evaluate(ws, `(window._tricks.step(null, ${RUN_S} - window._tricks.runTime() + 0.01), true)`);
    s = await until(async () => { const v = await snap(); return v.state === 'done' && v.offer.shown ? v : null; }, 10000, 'done, the offer up');
    assert.equal(s.result.end, 'time');
    assert.equal(s.result.score, live, 'the live combo banked at the time');
    const rank = medalRank('rig', 'angle', live);
    assert.equal(rank, 1, 'bronze');
    const nx = nextMedal('rig', 'angle', live, rank);
    assert.ok(nx && nx.rank === 2, 'silver next: ' + JSON.stringify(nx));
    const want = 'RUN ' + formatScoreFull(live) + 'FIRST BEST● ' + MEDAL_NAMES[rank] + ' EARNED · ' + MEDAL_NAMES[nx.rank] + ' AT ' + formatScoreFull(nx.at) + ' · ' + formatScoreFull(nx.at - live) + ' TO GO'
      + [['DIVE', pts[1]], ['YAW SPIN', pts[0]]].sort((a, b) => b[1] - a[1]).map(([n, p]) => n + '+' + formatScoreFull(p)).join('');
    s = await until(async () => { const v = await snap(); return v.cards.length ? v : null; }, 15000, 'the result card');
    assert.deepEqual(s.cards, [want], 'one card: the score, the best, the medal, the next one, its tricks');
    assert.equal(s.toasts.filter((x) => /^RUN \d/.test(x)).length, 0, 'and no toast of it');
    assert.equal(s.line, 'RUN ' + formatScoreFull(live) + ' · LAND TO GO AGAIN');
    const end = JSON.parse(await evaluate(ws, `localStorage.getItem('${TRICKS_KEY}') || '{}'`));
    assert.equal(end.runs[angleKey], live, 'the best, at the end');
    assert.equal(end.medals['m.rig.angle'], rank, 'the medal');
    // Still up: no new run.
    await sleep(2000);
    s = await snap();
    assert.equal(s.state, 'done', 'no run while it stays up');
    assert.equal(s.air, true);

    // Landed and disarmed: ready again, the best and the medal on the line.
    await landAndDisarm();
    s = await until(async () => { const v = await snap(); return v.state === 'idle' ? v : null; }, 5000, 'ready');
    const flownSoc = await evaluate(ws, 'window._sim.coreState().soc');
    await until(async () => (await evaluate(ws, '(() => { const c = window._sim.coreState(); return c.soc > 0.99 && c.battV > 4.1 && !c.armed; })()')) || null, 5000, 'a full pack before the next takeoff (soc ' + flownSoc + ' after the run)');
    const nx2 = nextMedal('rig', 'angle', live, rank);
    assert.equal(s.line, ['BEST ' + formatScoreFull(live), MEDAL_NAMES[rank]].concat(nx2 ? [MEDAL_NAMES[nx2.rank] + ' AT ' + formatScoreFull(nx2.at)] : []).join(' · '));

    // A second run (the Angle line) switched to Acro: voided, its reason
    // said, none of it on the Acro board; no run begins in the air (down
    // first, said after the reason). R respawns it.
    await pilot('off');
    s = await takeOff(1.0);
    assert.equal(s.key, angleKey, 'an Angle takeoff');
    await evaluate(ws, `(window._tricks._award('yawspin', {}), true)`);
    await evaluate(ws, `(window._qp.setFlightMode('acro'), true)`);
    s = await until(async () => { const v = await snap(); return v.state === 'idle' ? v : null; }, 5000, 'voided');
    assert.equal(s.result, null, 'no result');
    // Back to Angle while voided: idle, so no second void (no run to end).
    await evaluate(ws, `(window._qp.setFlightMode('angle'), true)`);
    await sleep(500);
    s = await snap();
    assert.equal(s.state, 'idle', 'no run from a flying start');
    assert.equal(s.air, true);
    {
      const ts = JSON.parse(await evaluate(ws, 'JSON.stringify(window.__fs.toasts)'));
      const mc = ts.lastIndexOf('RUN ENDED · MODE CHANGED');
      assert.ok(mc >= 0, 'the reason said: ' + JSON.stringify(ts));
      assert.equal(ts.filter((x) => x === 'RUN ENDED · MODE CHANGED').length, 1, 'once: ' + JSON.stringify(ts));
      await until(async () => (JSON.parse(await evaluate(ws, 'JSON.stringify(window.__fs.toasts)')).lastIndexOf('LAND TO START A RUN') > mc ? true : null), 8000, 'down first, after the reason');
    }
    const voided = JSON.parse(await evaluate(ws, `localStorage.getItem('${TRICKS_KEY}') || '{}'`));
    assert.equal((voided.runs || {})[acroKey] || 0, 0, 'nothing on the Acro board');
    assert.equal(voided.runs[angleKey], live, 'the Angle best untouched');
    await key('r', 'KeyR', 82);
    // R on the bf core toasts RESET, then the respawn's DISARMED; the only
    // result shown is still the first run's.
    await sleep(800);
    const toastsAll = JSON.parse(await evaluate(ws, 'JSON.stringify(window.__fs.toasts)'));
    assert.ok(toastsAll.includes('RESET'), 'R toasts RESET: ' + JSON.stringify(toastsAll));
    assert.deepEqual([toastsAll.filter((x) => /^RUN \d/.test(x)), (await snap()).cards], [[], [want]], 'no result for nothing scored: ' + JSON.stringify(toastsAll));

    // A third run, landed: P ends it, the score kept.
    await until(async () => { const v = await snap(); return v.state === 'idle' ? v : null; }, 10000, 'ready after R');
    s = await takeOff(1.0);
    await evaluate(ws, `(window._tricks._award('yawspin', {}), true)`);
    await pilot('land');
    await until(async () => { const v = await snap(); return v.clr <= 0.04 && v.speed < 0.5 && !v.air ? v : null; }, 20000, 'landed, armed');
    const packScore = (await snap()).score;
    assert.ok(packScore > 0);
    await key('p', 'KeyP', 80);
    s = await until(async () => { const v = await snap(); return v.result && v.result.end === 'pack' ? v : null; }, 5000, 'P ends it');
    assert.equal(s.result.score, packScore);
    assert.deepEqual(thrown, [], 'no page errors');
  } finally {
    try { if (ws) ws.close(); } catch (e) { /* ignore */ }
    killTree(child);
    await Promise.race([new Promise((res) => child.once('exit', res)), sleep(3000)]);
    for (let i = 0; i < 10; i++) {
      try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); }
    }
    server.close();
  }
});

// Upright on the touch sticks. A phone (body.port-hud, placePort): the trick
// score line in row 4, the width of the screen, the trick call 2 px under it,
// the race offer, the arm hint and the first-flight card over THR FLT TWR at
// the bottom. A wider screen (body.port-touch, placeTrickCol; 768x1024, a
// tablet): the line and the call in a column left of the status card, under
// the touch bar, the top-left readouts and the rotate note. Every piece of the
// HUD a check reads there, by its box; the pieces it places (MINE) must be
// clear of all of them. Out of this check's scope on the tablet (another
// pass): #osdTL under the touch bar, #osdTR under the card and the note.
// The tablet second: an offer's 10 s may run out before the last size.
const PORTRAIT = [[360, 677], [768, 1024], [375, 667], [390, 844], [412, 915], [320, 568]];
const PHONE_W = 500;
const PORT = String.raw`(() => {
  const L = window.__lh;
  const PP = { card: '#feelHud .feel-meta', armSlot: '#hudArmSlot', armHint: '#hudArmHint.show', touchBtns: '#touchBtns', note: '#touchLandscape', hudBtns: '#hudBtns',
    osdBC: '#osdBC', osdTL: '#osdTL', osdTR: '#osdTR', osdLap: '#osdLap', osdLand: '#osdLand', packHint: '#packHint', raceOffer: '#raceOffer', stickL: '#touchLayer .vstick.left',
    stickR: '#touchLayer .vstick.right', stickOverlay: '#stickOverlay', firstFlight: '#firstFlight', trickScore: '#trickScore', trickHud: '#trickHud:has(.show)', runCard: '#runCard', toast: '#toast' };
  const MINE = ['trickScore', 'trickHud', 'runCard', 'raceOffer', 'firstFlight'];
  const ALLOW = [['osdTL', 'touchBtns'], ['osdTR', 'card'], ['osdTR', 'note']];
  const allowed = (a, b) => { if (!document.body.classList.contains('port-touch')) return false; const k = (x) => x.replace(/^osdTR\d+$/, 'osdTR'); a = k(a); b = k(b); return ALLOW.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); };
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
  function textIn(sel, want) {
    const el = document.querySelector(sel);
    if (!L.shown(el)) return [sel + ' not shown', null];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n = null, needle = want.re ? null : want;
    while (w.nextNode()) {
      const v = w.currentNode.nodeValue;
      if (want.re) needle = (v.match(new RegExp(want.re)) || [null])[0];
      if (needle && v.includes(needle)) { n = w.currentNode; break; }
    }
    if (!n) return [sel + ' has no "' + (want.re || want) + '": ' + el.textContent, null];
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
    pop: document.getElementById('trickPop').textContent, pts: document.getElementById('trickPts').textContent, mul: document.getElementById('trickMul').textContent, offer: window._sim.raceOffer().shown,
    size: getComputedStyle(document.getElementById('trickPop')).fontSize, vars: ['--trk-top', '--trk-left', '--trk-w', '--trk-pop', '--port-pop', '--port-toast', '--port-hint'].map((v) => document.body.style.getPropertyValue(v)) });
  // The call's name at its size: it grows in from 1.28 times that over 150 ms
  // of frames, and goes back to it once the call has gone. True while it shows.
  const atSize = () => { const el = document.getElementById('trickPop'); if (!el.classList.contains('show')) return false; for (const a of el.getAnimations()) a.finish(); return true; };
  window.__pt = { pieces, check, textIn, lines, state, atSize };
  return true;
})()`;

test('upright on the touch sticks, a phone at 360x677 (Ryan\'s S25+), 375x667, 390x844, 412x915, 320x568 and a tablet at 768x1024: the run line and the trick call clear of every piece; the longest Angle pops one line, whole; the longest Acro call whole; the run\'s end with the race offer, clear', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveKitRoot();
  // The offer's 10 s and the card's 7 s are page time: slow frames leave them
  // long enough to be read.
  const P = await openPage(port, { view: PORTRAIT[0], mobile: true, storage: phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }), init: testClock(100) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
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
    // One look is one call into the page: its boxes, its texts and its state
    // are of the same moment, so no clock ticks and no call runs out between
    // them. A text that changes by itself (the run's clock) is asked for by its
    // form, { re }, not by what an earlier call read. A trick call's name is
    // brought to its size and its lines counted in it too. With up (js that
    // puts a call up), a call gone before it is read, as a slow runner's frames
    // can outlast its 1.05 s (POP_S), is put up again, four times at most: one
    // that never shows still fails.
    const look = async (what, o, texts, up) => {
      let r;
      for (let i = 0; i < 4; i++) {
        if (up) { await P.evaluate(`(${up}, true)`); await P.frames(2); }
        r = await ev(`({ shown: window.__pt.atSize(), n: window.__pt.lines('#trickPop'), c: window.__pt.check(${JSON.stringify(o || {})}), found: ${JSON.stringify(texts)}.map(([sel, want]) => window.__pt.textIn(sel, want)), state: window.__pt.state() })`);
        if (!up || r.shown) break;
      }
      const { c, found, state } = r;
      if (up && r.n > 1.2) fails.push(`${what}: the name on ${r.n} lines`);
      for (const e of c.bad) fails.push(what + ': ' + e);
      const boxes = {};
      texts.forEach(([, want], i) => {
        const [e, b] = found[i];
        if (e) fails.push(what + ': ' + e);
        boxes[want.re || want] = b;
      });
      t.diagnostic(what + ' ' + JSON.stringify({ state, pieces: c.P, texts: boxes }));
      return { ...c.P, state };
    };
    // 1. On the pad before the first takeoff, the arm hint up: the longest
    // line between runs (4-digit scores) and the longest Acro call, Trippy
    // Spin round no object: the name on one line, why it paid nothing under it.
    for (const [W, H] of PORTRAIT) {
      await at(W, H);
      await P.evaluate(`(document.getElementById('trickScore').textContent = 'BEST 1,234 · SILVER · GOLD AT 1,450', true)`);
      await placed();
      const { state: s } = await look(`on the pad ${W}x${H}`, { need: ['trickScore', 'trickHud', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450'], ['#trickPop', 'Trippy Spin'], ['#trickPts', 'NO OBJECT']],
        `window._tricks._pop('Trippy Spin · NO OBJECT', 0)`);
      assert.ok(s.cls.split(' ').includes(W <= PHONE_W ? 'port-hud' : 'port-touch') && !s.cls.split(' ').includes(W <= PHONE_W ? 'port-touch' : 'port-hud'), W + 'x' + H + ': its layout is on: ' + s.cls);
      assert.deepEqual([s.pop, s.pts], ['Trippy Spin', 'NO OBJECT'], W + 'x' + H + ': the Acro call');
      // Its tallest: with FLOW x1.6 beside why, the arm hint up.
      await look(`the tallest call ${W}x${H}`, { need: ['trickScore', 'trickHud', 'armHint'] }, [['#trickPop', 'Trippy Spin'], ['#trickPts', 'NO OBJECT'], ['#trickMul', 'FLOW ×1.6']],
        `window._tricks._pop('Trippy Spin · NO OBJECT', 1.6)`);
      // The first-flight card (a first touch flight), as the page paints it: under the column and the arm hint.
      await P.evaluate(`(() => { const f = document.getElementById('firstFlight'); f.textContent = ''; const a = document.createElement('div'); a.textContent = ${JSON.stringify(FIRST_FLIGHT_TEXT.replace(' · Esc for menu', ' · ☰ for menu'))}; const b = document.createElement('div'); b.className = 'ff-pack'; b.textContent = ${JSON.stringify(FIRST_FLIGHT_PACK_TEXT.touch)}; f.append(a, b); f.classList.add('show'); return true; })()`);
      await placed();
      await look(`the first-flight card ${W}x${H}`, { need: W <= PHONE_W ? ['trickScore', 'firstFlight'] : ['trickScore', 'firstFlight', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450']]);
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
      await look(`the run ${W}x${H}`, { need: ['trickScore'] }, [['#trickScore', { re: '^\\d:\\d\\d · [\\d,]+$' }]]);
      for (const [pop, pts] of [['DOUBLE GAP', '+120'], ['POLE ORBIT', '+200'], ['STALL MATTY REWIND', '+1650']]) {
        ({ state: s } = await look(`${pop} ${W}x${H}`, { need: ['trickScore', 'trickHud'] }, [['#trickPop', pop], ['#trickPts', pts.replace('+1650', '+1,650')], ['#trickMul', 'FLOW ×1.6']],
          `window._tricks._pop(${JSON.stringify(pop + ' ' + pts)}, 1.6)`));
        if (s.pop !== pop || s.mul !== 'FLOW ×1.6') fails.push(`${W}x${H}: ${pop} reads ${s.pop} / ${s.mul}`);
      }
    }
    // 3. The run's end (run out at once, as the race test does) and the race
    // offer beside its result, after 30 s in the air: RUN n · LAND TO GO
    // AGAIN, the offer under it, RACE takes a tap; a call while the offer is
    // up shows clear of it (on a tablet, where it is in the call's place, the
    // call gives way).
    // The offer due (30 s in the air) waits for the run; the run then run
    // out with a call paid in its close (THREAD +40): the call is shown whole,
    // and the offer comes (on a tablet once the call has gone,
    // tools/test_sim_fs_run.mjs).
    await at(...PORTRAIT[0]);
    await P.until(`window._sim.raceOffer().due || window._sim.raceOffer().shown || window._tricks.runState() !== 'running'`, 400000, 'the offer due in the run');
    const due = await ev(`({ due: window._sim.raceOffer().due, shown: window._sim.raceOffer().shown, run: window._tricks.runState() })`);
    assert.ok(due.due && !due.shown && due.run === 'running', 'the offer due, held for the run: ' + JSON.stringify(due));
    await P.evaluate(`(window._tricks.step(null, 60), window._tricks._pop('THREAD +40', 0), true)`);
    await P.frames(3);
    const close = await ev(`({ run: window._tricks.runState(), offer: window._sim.raceOffer().shown, pop: document.getElementById('trickPop').textContent })`);
    t.diagnostic('the run\'s close ' + JSON.stringify(close)); // the offer, at the other end of the screen, may be up with it
    await look(`the run's close, its last call ${PORTRAIT[0].join('x')}`, { need: ['trickScore', 'trickHud'] }, [['#trickPop', 'THREAD'], ['#trickPts', '+40']]);
    let offerUp = false;
    for (const t0 = Date.now(); !offerUp && Date.now() - t0 < 60000;) {
      offerUp = await P.evaluate(`window._sim.raceOffer().shown`);
      if (!offerUp) await sleep(100);
    }
    assert.ok(offerUp, 'the race offer, once the call has shown: ' + JSON.stringify(await P.state()));
    // A showing lasts 10 s: one that runs out during a size's checks leaves
    // that size unread, its lines dropped (sized counts the sizes read whole,
    // two at least, so an offer taken down by a call still fails). The result
    // card (7 s) comes once the last call has gone, clear of the rest at every size.
    await P.until(`!document.getElementById('runCard').hidden`, 60000, 'the result card');
    const cards = [];
    const ranOut = async (what, n) => {
      if ((await st()).offer) return false;
      fails.length = n;
      t.diagnostic(what);
      return true;
    };
    let sized = 0;
    for (const [W, H] of PORTRAIT) {
      const n0 = fails.length;
      await at(W, H);
      const s = await st();
      if (!s.offer) { t.diagnostic(`the offer's 10 s ran out before ${W}x${H}`); break; }
      assert.match(s.line, /^RUN [\d,]+ · LAND TO GO AGAIN$/, W + 'x' + H + ': the run line');
      const ended = await look(`the run's end ${W}x${H}`, { need: ['trickScore', 'raceOffer'] }, [['#trickScore', 'LAND TO GO AGAIN'], ['#trickScore', s.line.split(' · ')[0]]]);
      if (ended.runCard) cards.push(`${W}x${H}`);
      const tap = await P.evaluate(`window.__lh.taps('#raceOfferGo')`);
      if (tap) fails.push(`${W}x${H}: ${tap}`);
      await P.evaluate(`(window._tricks._pop('DOUBLE GAP +120', 1.6), true)`);
      await P.frames(2);
      // The card hides a call while it is up; the same call with the card
      // away (its 7 s are over before the offer's 10) is clear of the offer.
      const c = await ev(`(() => { const card = document.getElementById('runCard'), cl = document.body.classList, up = !card.hidden, both = up && !!window.__pt.pieces().trickHud;
        card.hidden = true; cl.remove('run-card');
        const r = window.__pt.check({ need: ${JSON.stringify(W <= PHONE_W ? ['trickScore', 'raceOffer', 'trickHud'] : ['trickScore', 'raceOffer'])} });
        card.hidden = !up; cl.toggle('run-card', up);
        return { ...r, both }; })()`);
      for (const e of c.bad) fails.push(`the run's end, a call ${W}x${H}: ${e}`);
      if (c.both) fails.push(`${W}x${H}: the call shows with the result card up`);
      if (W > PHONE_W && c.P.trickHud) fails.push(`${W}x${H}: the call shows with the race offer up`);
      if (await ranOut(`the offer's 10 s ran out in ${W}x${H}`, n0)) break;
      sized++;
    }
    assert.ok(sized >= 2, 'the offer checked at 360x677 and on the tablet at least: ' + sized);
    t.diagnostic('the result card checked at ' + cards.join(', '));
    assert.ok(cards.length >= 1, 'the result card up with the offer');
    // 4. Its second showing, at a disarm (the arm hint up), between runs:
    // the longest line between runs and the longest map's name
    // (RACE THE PLAYGROUND, 19 gates), each size.
    await at(...PORTRAIT[0]);
    await P.until(`!window._sim.raceOffer().shown`, 120000, 'the first showing gone');
    await P.tap('#touchArm');
    await P.until(`window._sim.raceOffer().shown && !window._sim.coreState().armed`, 15000, 'the second showing, disarmed');
    await P.evaluate(`(window.__run.stop(), true)`);
    sized = 0;
    for (const [W, H] of PORTRAIT) {
      const n0 = fails.length;
      await at(W, H);
      await P.evaluate(`(document.getElementById('trickScore').textContent = 'BEST 1,234 · SILVER · GOLD AT 1,450', document.getElementById('raceOfferMap').textContent = 'RACE THE PLAYGROUND', document.getElementById('raceOfferGates').textContent = '19 gates', true)`);
      await placed();
      const s = await st();
      if (!s.offer) { t.diagnostic(`the second showing's 10 s ran out before ${W}x${H}`); break; }
      await look(`the second showing ${W}x${H}`, { need: ['trickScore', 'raceOffer', 'armHint'] }, [['#trickScore', 'BEST 1,234'], ['#trickScore', 'GOLD AT 1,450'], ['#raceOfferMap', 'PLAYGROUND'], ['#raceOfferGates', '19 gates']]);
      const tap = await P.evaluate(`window.__lh.taps('#raceOfferGo')`);
      if (tap) fails.push(`the second showing ${W}x${H}: ${tap}`);
      const go = await ev(`(() => { const b = document.getElementById('raceOfferGo').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })()`);
      if (go[0] < 44 || go[1] < 44) fails.push(`the second showing ${W}x${H}: RACE ${go}`);
      if (await ranOut(`the second showing's 10 s ran out in ${W}x${H}`, n0)) break;
      sized++;
    }
    assert.ok(sized >= 2, 'the second showing checked at 360x677 and on the tablet at least: ' + sized);
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('upright on a phone: the footer and the ACRO and 3D buttons gone in flight, back with the menu, the builder and on a tablet; the sticks out of the builder\'s taps; the rotate note until the first arm, never again; ANGLE to ACRO and back; ARM\'s light off at a disarm; H hides the status line; no Horizon row on the 65', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const read = `JSON.stringify((() => { const cs = (s) => getComputedStyle(document.querySelector(s)), cl = document.body.classList;
    const note = cs('#touchLandscape');
    return { port: cl.contains('port-hud'), footer: cs('footer').visibility, acro: cs('#hudAcro').display, d3: cs('#hud3d').display, feel: cs('#feelHud').display,
      stick: cs('#touchLayer .vstick').visibility, note: note.display !== 'none' && note.visibility === 'visible', kept: localStorage.getItem('quadmathSimPortArmed'),
      mode: document.getElementById('touchMode').textContent, light: document.getElementById('touchArm').classList.contains('on'), hz: !document.getElementById('rowHorizon').hidden, cb3d: !!document.querySelector('#panel #cb3d') }; })())`;
  const open = async (storage) => {
    const P = await openPage(port, { view: [360, 677], mobile: true, storage });
    await P.tap('#menuFly'); await sleep(800); await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.toastGone('on the pad');
    await P.frames(3);
    return P;
  };
  const get = async (P) => JSON.parse(await P.evaluate(read));
  const key = async (P, k, code, vk) => { for (const type of ['keyDown', 'keyUp']) await P.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk }); await P.frames(3); };
  try {
    let P = await open(phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }));
    try {
      let s = await get(P);
      assert.ok(s.port && s.cb3d, JSON.stringify(s));
      assert.deepEqual([s.footer, s.acro, s.d3, s.stick, s.feel], ['hidden', 'none', 'none', 'visible', 'block'], 'in flight: ' + JSON.stringify(s));
      // Out of a toast's way while one is up (FREESTYLE, on the pad).
      await P.until(`(() => { const c = getComputedStyle(document.getElementById('touchLandscape')); return c.display !== 'none' && c.visibility === 'visible'; })()`, 15000, 'the rotate note before the first arm');
      assert.equal(s.kept, null);
      assert.equal(s.hz, false, 'no Horizon row: the 65\'s tune has no Horizon range');
      for (const m of ['ACRO', 'ANGLE', 'ACRO', 'ANGLE']) { await P.tap('#touchMode'); await P.frames(2); assert.equal((await get(P)).mode, m, 'a tap'); }
      await key(P, 'h', 'KeyH', 72);
      assert.equal((await get(P)).feel, 'none', 'H: the status line hidden');
      await key(P, 'h', 'KeyH', 72);
      assert.equal((await get(P)).feel, 'block', 'H again: back');
      assert.ok(await P.armUp(), 'armed');
      await P.frames(3);
      s = await get(P);
      assert.ok(!s.note && s.kept === '1' && s.light, 'armed: the note gone and kept so, ARM lit: ' + JSON.stringify(s));
      await P.tap('#touchArm');
      await P.until(`!window._sim.coreState().armed`, 8000, 'disarmed');
      await P.toastGone('disarmed');
      await P.frames(3);
      s = await get(P);
      assert.ok(!s.note && !s.light, 'disarmed: no note, ARM not lit: ' + JSON.stringify(s));
      // A tablet's width: the buttons and the footer are back.
      await P.resize(768, 1024);
      s = await get(P);
      assert.ok(!s.port && s.acro !== 'none' && s.d3 !== 'none' && s.footer === 'visible', '768x1024: ' + JSON.stringify(s));
      await P.resize(360, 677);
      // The menu, then the builder: the footer back, the sticks out of it.
      await P.tap('#menuBtn');
      await P.until(`document.body.classList.contains('menu-open')`, 5000, 'the menu');
      s = await get(P);
      assert.deepEqual([s.footer, s.stick], ['visible', 'hidden'], 'the menu: ' + JSON.stringify(s));
      const spots = await P.evaluate(`JSON.stringify([...document.querySelectorAll('#touchLayer .vstick')].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }))`);
      await P.evaluate(`(document.getElementById('menuBuilder').click(), true)`);
      await P.until(`document.body.classList.contains('builder-on')`, 5000, 'the builder');
      s = await get(P);
      assert.deepEqual([s.footer, s.stick], ['visible', 'hidden'], 'the builder: ' + JSON.stringify(s));
      assert.equal(await P.evaluate(`${spots}.some(([x, y]) => !!document.elementFromPoint(x, y).closest('#touchLayer'))`), false, 'a tap where a stick was is the builder\'s');
      await P.tap('#builderClose');
      await P.frames(3);
      assert.equal((await get(P)).stick, 'visible', 'the sticks back');
    } finally { await P.close(); }
    // The next visit: the note does not come back.
    P = await open(phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise', quadmathSimPortArmed: '1' }));
    try { assert.equal((await get(P)).note, false, 'the next visit: no note'); } finally { await P.close(); }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// On its side (body.land-touch): the call in one row between the sticks, and
// the result card, out of the sticks' zones and over nothing else.
test('on its side at 751x260 (Ryan\'s S25+ in Brave), 780x360, 667x319 and 844x334, sticks 72 to 168: the longest call with its points and FLOW in one row, and the result card, clear of the sticks and of every piece', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveKitRoot();
  const P = await openPage(port, { view: [751, 260], mobile: true, storage: phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }), init: testClock(100) });
  try {
    await P.tap('#menuFly'); await sleep(800); await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open') && window._sim.map() === 'rig'`, 15000, 'flying the Rig');
    await P.evaluate(`${RUN}.then(() => true)`);
    await P.evaluate(`window.__run.hover(2)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window._tricks.angleRun()`, 15000, 'an Angle run');
    const fails = [];
    // up: put it up; there: it shows. Read in the same call the moment it does;
    // a call into the page lasts 20 s at most, three are made.
    const look = async (what, up, there) => {
      let r;
      for (let i = 0; i < 3 && (!r || r.late); i++) r = JSON.parse(await P.evaluate(`(async () => {
        const end = Date.now() + 20000;
        for (;;) {
          ${up};
          await window.__lh.frames(2);
          if (${there}) return JSON.stringify({ bad: window.__lh.check(), box: window.__lh.pieces() });
          if (Date.now() > end) return JSON.stringify({ bad: ['never shown'], box: {}, late: true });
        }
      })()`));
      for (const b of r.bad) fails.push(what + ': ' + b);
      t.diagnostic(what + ' ' + JSON.stringify([r.box.trickHud, r.box.runCard]));
      return r.box;
    };
    const sizes = [[751, 260], [780, 360], [667, 319], [844, 334]];
    await P.until(`!window.__lh.toastUp()`, 20000, 'no toast');
    for (const [W, H] of sizes) for (const px of [72, 112, 168]) {
      await P.resize(W, H); await P.sticks(px, 2);
      await P.until(`document.body.classList.contains('land-touch')`, 5000, 'on its side');
      const b = await look(`a call ${W}x${H} ${px}`, `window._tricks._pop('STALL MATTY REWIND +1650', 1.6)`, `document.getElementById('trickPop').className === 'show' && window.__lh.pieces().trickHud`);
      if (b.trickHud && b.trickHud.b - b.trickHud.t > 36) fails.push(`${W}x${H} ${px}: the call is ${b.trickHud.b - b.trickHud.t} px tall, not one row`);
    }
    // The result, its longest: in the air, after the run's end.
    await P.evaluate(`(window._tricks.step(null, 60), true)`);
    await P.until(`window._tricks.runState() === 'done'`, 30000, 'the run over');
    const R = { score: 12450, best: 12450, isBest: true, prevBest: 11140, rank: 2, had: 1, next: { rank: 3, at: 13550 } };
    for (const [W, H] of sizes) {
      await P.resize(W, H); await P.sticks(112, 2);
      await look(`the result ${W}x${H}`, `if (document.getElementById('runCard').hidden) window._tricks.showResult(${JSON.stringify(R)})`, `window.__lh.pieces().runCard && document.querySelector('#runCard .rc-score').textContent.includes('12,450') && !window.__lh.toastUp()`);
    }
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

// The call as its first frame paints it: read when the page writes it (a
// mutation's callback runs before the frame is painted), so a slow runner
// reads the same frame a fast one does.
const FIRST = `(() => { window.__first = (call) => new Promise((done, no) => {
  const n = document.getElementById('trickPop'), m = document.getElementById('trickMul'), hud = document.getElementById('trickHud');
  // A CSS transition by its property, an animation by what its keyframes move.
  const anims = () => [...new Set(n.getAnimations().flatMap((a) => a.transitionProperty || (a.effect.getKeyframes().some((k) => 'opacity' in k) ? 'opacity' : 'transform')))].sort().join();
  const before = +getComputedStyle(n).opacity;
  let up = null;
  const ob = new MutationObserver(() => {
    if (!up && m.textContent) up = { before, name: n.textContent, mul: m.textContent, nameOpacity: +getComputedStyle(n).opacity, mulOpacity: +getComputedStyle(m).opacity, moves: anims() };
    else if (up && !n.classList.contains('show')) { ob.disconnect(); clearTimeout(late); getComputedStyle(n).opacity; done(JSON.stringify({ ...up, out: anims() })); }
  });
  ob.observe(hud, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  const late = setTimeout(() => { ob.disconnect(); no(new Error('the call: ' + JSON.stringify(up))); }, 20000);
  call();
}); return true; })()`;

test('a trick\'s name is at full strength in the first frame it shows, never after its FLOW or its combo multiplier; it still scales in and fades out; upright, on its side, on a tablet', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: [360, 677], mobile: true, storage: phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }) });
  try {
    await P.tap('#menuFly'); await sleep(800); await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.evaluate(FIRST);
    const fails = [];
    const quiet = `(() => { const n = document.getElementById('trickPop'), m = document.getElementById('trickMul'); return document.getElementById('trickHud').classList.contains('on') && !n.classList.contains('show') && +getComputedStyle(n).opacity === 0 && !m.textContent; })()`;
    for (const [W, H] of [[360, 677], [812, 375], [768, 1024]]) {
      await P.resize(W, H);
      for (const [kind, call, name, mul, mode] of [
        ['FLOW', `window._tricks._pop('DOUBLE GAP +120', 1.6)`, 'DOUBLE GAP', /^FLOW ×1\.6$/, 'ANGLE'],
        // In Acro, in a run: with none live a trick is called by its name alone.
        ['the Acro combo', `(window._tricks.beginRun('rig.acro'), window._tricks._award('roll', {}), window._tricks.frame())`, 'Roll', /^×\d/, 'ACRO'],
      ]) {
        await P.until(`(document.getElementById('touchMode').textContent === '${mode}' || document.getElementById('touchMode').click(), document.getElementById('touchMode').textContent === '${mode}')`, 5000, mode);
        // The last view's Acro combo banks when the trick clock passes its
        // window. That clock moves only on sampled frames: a frame of 249 ms
        // or more is a pause (sim-core-adapter.js SAMPLE_MAX_FRAME_MS), so on a
        // slow runner's tablet view it barely moves and the combo stays up. Move
        // it past the window here, whatever the frame rate.
        await P.evaluate(`window._tricks.step(null, ${COMBO_WINDOW_S + 0.1})`);
        await P.frames(3);
        try { await P.until(quiet, 30000, 'no call up'); } catch (e) {
          // What is still up, and whether the sim clock moved (a live combo
          // banks on sim time, not on the page's).
          const was = await P.evaluate(`JSON.stringify((() => { const n = document.getElementById('trickPop'), m = document.getElementById('trickMul'); const a = window._tricks.simTime(); return { hud: document.getElementById('trickHud').className, pop: [n.className, getComputedStyle(n).opacity, n.textContent], mul: [m.className, m.textContent], simT: a, ff: document.getElementById('firstFlight').className }; })())`);
          await P.frames(30);
          const now = await P.evaluate(`window._tricks.simTime()`);
          throw new Error(`${kind} ${W}x${H}: ${e.message}; trick HUD ${was}, sim time ${now} after 30 frames`);
        }
        const r = JSON.parse(await P.evaluate(`window.__first(() => { ${call}; })`));
        await P.evaluate(`(window._tricks.voidRun('test'), true)`);
        t.diagnostic(`${kind} ${W}x${H} ${JSON.stringify(r)}`);
        assert.ok(r.before === 0 && r.name.startsWith(name) && mul.test(r.mul), `${kind} ${W}x${H}: the first call after a gap ${JSON.stringify(r)}`);
        if (r.nameOpacity !== 1 || r.mulOpacity !== 1) fails.push(`${kind} ${W}x${H}: the first frame has the name at ${r.nameOpacity}, ${r.mul} at ${r.mulOpacity}`);
        if (r.moves !== 'transform') fails.push(`${kind} ${W}x${H}: coming in, it animates ${r.moves || 'nothing'}`);
        if (!r.out.split(',').includes('opacity')) fails.push(`${kind} ${W}x${H}: going out, it animates ${r.out || 'nothing'}`);
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

// The trick's GIF button in flight on touch (sim.html gifOffer, placeGifChip).
// A runner's page is too slow for a clip to be kept (sim-gif.js
// createGifGuard), so it is put up by its hook; the clip and the encode are
// tools/test_gif_share.mjs's.
test('the GIF button on touch: at every size and stick size clear of the sticks and the other pieces, 44 px tall, takes a tap; not under the menu, gone by itself', { timeout: 12 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: [360, 677], mobile: true, storage: phoneStorage(), query: 'map=playground&mode=acro' });
  try {
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    const fails = [];
    for (const [W, H] of [[360, 677], [320, 568], [412, 915], [751, 260], [667, 319], [780, 360], [768, 1024]]) {
      await P.resize(W, H);
      for (const px of [72, 112, 168]) {
        await P.sticks(px, 2);
        const r = await P.evaluate(`(() => {
          window._sim.gifOffer();
          const L = window.__lh, el = document.getElementById('gifChip');
          if (!L.shown(el)) return ['no place for it'];
          const b = el.getBoundingClientRect(), hit = (o) => Math.min(b.right, o.r) - Math.max(b.left, o.l) > 1 && Math.min(b.bottom, o.b) - Math.max(b.top, o.t) > 1;
          const bad = [];
          if (b.height < 44 || b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) bad.push('box ' + JSON.stringify(b));
          for (const z of L.zones()) if (hit(z)) bad.push('in a stick zone ' + JSON.stringify([b, z]));
          for (const [k, o] of Object.entries(L.pieces())) if (hit(o)) bad.push('over ' + k + ' ' + JSON.stringify([b, o]));
          const e = L.taps('#gifChip');
          return e ? bad.concat(e) : bad;
        })()`);
        for (const e of r) fails.push(`${W}x${H} stick ${px}: ${e}`);
      }
    }
    assert.deepEqual(fails, []);
    // Its 5 s run out by themselves.
    await P.evaluate(`window._sim.gifOffer()`);
    await P.until(`document.getElementById('gifChip').hidden && window._sim.gifChip() === ''`, 15000, 'gone after its time');
    // A tap with nothing kept says so and takes the button away.
    await P.resize(360, 677);
    await P.evaluate(`(() => { window.__said = []; new MutationObserver(() => window.__said.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); window._sim.gifOffer(); })()`);
    await P.tap('#gifChip');
    await P.until(`window._sim.gifChip() === '' && window.__said.some((x) => /FLY A TRICK FIRST|TRICK GIF OFF/.test(x))`, 8000, 'the tap reached it');
    // Not under the menu, and not put up while it is open.
    await P.evaluate(`window._sim.gifOffer()`);
    await P.tap('#menuBtn');
    await P.until(`document.body.classList.contains('menu-open')`, 8000, 'the menu');
    assert.equal(await P.evaluate(`window.__lh.shown(document.getElementById('gifChip'))`), false, 'hidden under the menu');
    // Nothing to share yet: its menu entry waits by Clip.
    assert.equal(await P.evaluate(`document.getElementById('menuClip').nextElementSibling.id`), 'menuGif');
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});
