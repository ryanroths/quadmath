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
import { RUN_S, MEDAL_NAMES, medalRank, nextMedal, formatScoreFull, TRICKS_KEY, SCORE_VER } from '../sim-tricks.js';
import { PHYS_VER } from '../sim-retention.js';
import { TEST_CLOCK } from './sim_test_clock.mjs';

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
  const P = window.__fs = { mode: 'off', h: 1, I: 0, toasts: [], error: null };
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
    offer: { shown: o.shown, due: o.due, airMs: o.airMs, shows: o.shows }, toasts: window.__fs.toasts.slice(-6), error: window.__fs.error,
    mode: window._qp.flightMode, core: s.core() };
})())`;

test('the freestyle run on the page: the line before, in and after a run; the race offer held to its time; one toast, the best and the medal at its end; ready once landed; a mode switch mid-run voids it; R and P end it early', { timeout: 15 * 60 * 1000 }, async (t) => {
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
    const acroKey = angleKey.replace('.angle.', '.acro.').replace(/\.s\d+$/, '');
    assert.match(s.line, /^[01]:\d\d · \d/, 'the clock and the score: ' + s.line);
    // Tricks in it (the test hook, as the detector calls them): the live
    // combo counts on the line. An Angle run on the bf core pays the Yaw
    // Spin, the Cradle and the Dive of the old tricks (the Angle line, R1);
    // a Yaw Spin and a Dive make a bronze run (75 + 151 = 226 in Node: Rig
    // bronze 110, silver 400), so the next medal shows on the toast and line.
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

    // Its time (run out with the test hook): done, one toast, the offer up.
    await evaluate(ws, `(window._tricks.step(null, ${RUN_S} - window._tricks.runTime() + 0.01), true)`);
    s = await until(async () => { const v = await snap(); return v.state === 'done' && v.offer.shown ? v : null; }, 10000, 'done, the offer up');
    assert.equal(s.result.end, 'time');
    assert.equal(s.result.score, live, 'the live combo banked at the time');
    const rank = medalRank('rig', 'angle', live);
    assert.equal(rank, 1, 'bronze');
    const nx = nextMedal('rig', 'angle', live, rank);
    assert.ok(nx && nx.rank === 2, 'silver next: ' + JSON.stringify(nx));
    const want = ['RUN ' + formatScoreFull(live), MEDAL_NAMES[rank] + '!'].concat(nx ? [MEDAL_NAMES[nx.rank] + ' AT ' + formatScoreFull(nx.at)] : []).join(' · ');
    s = await until(async () => { const v = await snap(); return v.toasts.includes(want) ? v : null; }, 5000, 'the result toast ' + want);
    assert.equal(s.toasts.filter((x) => x.startsWith('RUN ')).length, 1, 'one toast');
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
    // run toast in the whole list is still the first run's.
    await sleep(800);
    const toastsAll = JSON.parse(await evaluate(ws, 'JSON.stringify(window.__fs.toasts)'));
    assert.ok(toastsAll.includes('RESET'), 'R toasts RESET: ' + JSON.stringify(toastsAll));
    assert.deepEqual(toastsAll.filter((x) => /^RUN \d/.test(x)), [want], 'no run toast for nothing scored: ' + JSON.stringify(toastsAll));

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
