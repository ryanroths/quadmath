// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome: a keyboard first flight on a computer, as a first-timer
// makes it (notes/kbd-first-flight, 2026-12-14; the owner's rulings):
//   1. The No controller card: a flight key (W, Space, an arrow) is Fly with
//      keyboard, sent as kbd once (after ready); held W flies on from there.
//   2. Esc at the card does nothing; the choice then flies the Rig (it left
//      a first-timer on the flight menu, W dead).
//   3. The launch menu under the card is dimmed; a click off the card
//      focuses and nudges Fly with keyboard.
//   3b. Look around first: the launch menu and the text under it, a flight key
//      still flies from there, no kbd sent, and the card is back next visit.
//   4. The keys' hover spring under the Rig's ceiling (6 m, the real core):
//      W held 3 s and let go ends in a hover clear below it, not pinned.
//   5. No core or rates toast while the first flight's keys card shows.
//   6. A returning keyboard pilot: a flight key on the launch screen flies
//      the last map (the Rig); not with Tune open nor over the Fly chooser.
//   7. A tab loaded in the background sends no ready until it is shown.
// The page is served as sim.quadmath.test (the counter is off on a local
// page); every request to the Workers or Cloudflare's analytics is caught:
// a ping recorded and answered 204, the rest failed. Nothing leaves.
// Requires Chrome (CHROME); skipped under SKIP_CHROME_BOOT=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spawnBrowser } from './browser_guard.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { LEADERBOARD_URL } from '../sim-retention.js';
import { KEYS_CEIL_CLEAR_M } from '../sim-3d.js';
import { PILOT_SEED } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const HOST = 'sim.quadmath.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp',
  '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
async function serveRoot() {
  const server = createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file)); }
    catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port };
}
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* ignore */ } }
}

// One CDP connection (a page), with its Worker requests caught.
async function connect(wsUrl, pings, label, { pageTarget = true } = {}) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
  let seq = 0;
  const cdp = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 30000);
    const on = (msg) => {
      const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
      if (o.id !== id) return;
      clearTimeout(t); ws.removeEventListener('message', on);
      if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error))); else resolve(o.result || {});
    };
    ws.addEventListener('message', on);
  });
  const page = { ws, cdp, label };
  ws.addEventListener('message', (msg) => {
    const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
    if (o.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = o.params;
    if (request.url === LEADERBOARD_URL + '/api/count' && request.method === 'POST') {
      pings.push({ page: page.label, at: Date.now(), event: JSON.parse(request.postData).event });
      cdp('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }] }).catch(() => {});
    } else cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  });
  if (!pageTarget) return page;
  await cdp('Fetch.enable', { patterns: [{ urlPattern: LEADERBOARD_URL + '/*' }, { urlPattern: 'https://sim-rooms.ryan-roths.workers.dev/*' },
    { urlPattern: 'https://static.cloudflareinsights.com/*' }, { urlPattern: 'https://cloudflareinsights.com/*' }] });
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  page.ev = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
  };
  page.key = (type, k, code, vk) => cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk });
  page.until = async (expr, ms, what) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await page.ev(expr)) return true; } catch (e) { /* navigating */ }
      await sleep(100);
    }
    throw new Error(`timeout ${ms} ms: ${what}\nstate: ${JSON.stringify(await page.ev(STATE).catch((e) => String(e)))}`);
  };
  return page;
}
// What the pilot sees and the flight, for failure messages.
const STATE = `(() => { const on = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && !e.hidden; };
  let c = null; try { c = window._sim.coreState(); } catch (e) {}
  return { prompt: !!(window._feel && window._feel.promptOpen), menuOpen: document.body.classList.contains('menu-open'),
    inFlightMenu: document.getElementById('startMenu').classList.contains('in-flight'), layer: (document.getElementById('menuLayer') || {}).className,
    toast: document.getElementById('toast').textContent, toastOn: document.getElementById('toast').style.opacity, ff: on('firstFlight') && document.getElementById('firstFlight').classList.contains('show'),
    map: window._sim && window._sim.map && window._sim.map(), core: window._sim && window._sim.core && window._sim.core(), sim: window._sim && window._sim.simClockMs && window._sim.simClockMs(),
    armed: c ? !!c.armed : null, air: c ? !!c.airborne : null, z: c ? +c.position.z.toFixed(2) : null, vz: c ? +c.velocity.z.toFixed(2) : null,
    head: window._sim && window._sim.keysHeadroom ? +window._sim.keysHeadroom().toFixed(2) : null, focus: document.activeElement && document.activeElement.id }; })()`;
const W = ['w', 'KeyW', 87], S = ['s', 'KeyS', 83], ESC = ['Escape', 'Escape', 27], UP = ['ArrowUp', 'ArrowUp', 38];

test('keyboard first flight: card keys, Esc, the dimmed menu, the ceiling, quiet toasts, the launch key, a background tab', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const site = `http://${HOST}:${port}`;
  const profile = mkdtempSync(join(tmpdir(), 'qm-kbdfirst-'));
  const child = spawnBrowser(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
    '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync',
    '--window-size=1280,720', `--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${site}`,
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  const pings = [];
  const opened = [];
  try {
    let debugPort = 0;
    for (let i = 0; i < 300 && !debugPort; i++) {
      await sleep(100);
      try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ }
    }
    assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
    const list = async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json());
    let first = null;
    for (let i = 0; i < 300 && !first; i++) { await sleep(100); try { first = (await list()).find((p) => p.type === 'page'); } catch (e) { /* up soon */ } }
    assert.ok(first, 'no CDP page');
    const P = await connect(first.webSocketDebuggerUrl, pings, 'none');
    opened.push(P);
    await P.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED });
    const events = (label) => pings.filter((p) => p.page === label).map((p) => p.event);
    // A fresh first visit (storage cleared), or a returning one (storage set).
    const load = async (label, { storage = null, query = '?quality=low' } = {}) => {
      P.label = label;
      await P.cdp('Page.navigate', { url: site + '/warm' });
      await sleep(200);
      await P.cdp('Storage.clearDataForOrigin', { origin: site, storageTypes: 'all' });
      if (storage) await P.ev(`(() => { ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('')} return 1; })()`);
      await P.cdp('Page.navigate', { url: `${site}/sim.html${query}` });
      await P.until(`!!(window._sim && window._simQueryBooted && window._sim.core && window._sim.core() === 'bf')`, 120000, label + ': booted on the bf core');
    };
    const card = `!!(window._feel && window._feel.promptOpen)`;
    const flying = `!document.body.classList.contains('menu-open') && !(window._feel && window._feel.promptOpen)`;

    await t.test('1. a flight key at the No controller card is Fly with keyboard: kbd once, after ready; W held flies on from there', async () => {
      await load('card-key');
      await P.until(card, 30000, 'the card');
      await P.until(`!!document.querySelector('#feelKeys.primary')`, 5000, 'Fly with keyboard is the first button');
      // W down at the card, held: chosen on the first keydown, the repeats fly.
      await P.key('keyDown', ...W);
      await P.until(flying, 3000, 'W at the card: the card answered, flying');
      for (let i = 0; i < 20; i++) { await sleep(50); await P.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, autoRepeat: true }); }
      await P.until(`window._sim.coreState().armed`, 15000, 'held W arms (Easy mode)');
      await P.key('keyUp', ...W);
      assert.equal(await P.ev(`window._sim.map()`), 'playground', 'a first visit flies the Playground');
      const t0 = Date.now();
      while (Date.now() - t0 < 5000 && !events('card-key').includes('kbd')) await sleep(100);
      const ev = events('card-key');
      assert.deepEqual(ev.filter((e) => e === 'kbd').length, 1, 'kbd once: ' + JSON.stringify(ev));
      assert.ok(ev.indexOf('ready') >= 0 && ev.indexOf('ready') < ev.indexOf('kbd'), 'ready, then kbd: ' + JSON.stringify(ev));
    });

    await t.test('1b. Space and an arrow at the card choose too; Enter on the focused button as before', async () => {
      for (const [label, k] of [['card-space', [' ', 'Space', 32]], ['card-arrow', UP]]) {
        await load(label);
        await P.until(card, 30000, 'the card');
        await P.key('keyDown', ...k); await P.key('keyUp', ...k);
        await P.until(flying, 3000, label + ': the card answered, flying');
        const st = await P.ev(STATE);
        assert.equal(st.armed, false, label + ': chosen, not armed ' + JSON.stringify(st));
        const t0 = Date.now();
        while (Date.now() - t0 < 5000 && !events(label).includes('kbd')) await sleep(100);
        assert.equal(events(label).filter((e) => e === 'kbd').length, 1, label + ': kbd once ' + JSON.stringify(events(label)));
      }
    });

    await t.test('2. Esc at the card does nothing; Fly with keyboard then flies the Rig (not the flight menu)', async () => {
      await load('card-esc');
      await P.until(card, 30000, 'the card');
      const before = await P.ev(STATE);
      for (let i = 0; i < 2; i++) { await P.key('keyDown', ...ESC); await P.key('keyUp', ...ESC); await sleep(200); }
      const after = await P.ev(STATE);
      assert.equal(after.prompt, true, 'the card stays ' + JSON.stringify(after));
      assert.equal(after.menuOpen, before.menuOpen, 'the launch menu as it was');
      assert.equal(after.inFlightMenu, false, 'never the flight menu');
      await P.ev(`document.getElementById('feelKeys').click(), 1`);
      await P.until(flying, 3000, 'Fly with keyboard after Esc: flying');
      assert.equal(await P.ev(`window._sim.map()`), 'playground');
    });

    await t.test('3. the launch menu under the card is dimmed; a click off the card focuses and nudges Fly with keyboard', async () => {
      await load('card-dim');
      await P.until(card, 30000, 'the card');
      const op = await P.ev(`+getComputedStyle(document.querySelector('#startMenu .menu-card')).opacity`);
      assert.ok(op < 0.5, 'dimmed: opacity ' + op);
      const at = await P.ev(`(() => { const r = document.getElementById('menuFly').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await P.ev(`document.getElementById('feelKeys').blur(), 1`);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.cdp('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await P.until(`document.activeElement && document.activeElement.id === 'feelKeys' && document.getElementById('feelKeys').classList.contains('nudge')`, 2000, 'nudged and focused');
      assert.equal(await P.ev(card), true, 'still the card: a click off it chooses nothing');
      assert.deepEqual(events('card-dim').filter((e) => e === 'kbd'), [], 'no kbd from it');
    });

    await t.test('3b. Look around first: the menu, its text and the guide link in reach; Fly and a flight key still work; nothing saved, the card again next visit', async () => {
      const looked = `document.body.classList.contains('menu-open') && !(window._feel && window._feel.promptOpen)`;
      const real = async (sel) => {
        const at = await P.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getClientRects()[0]; const x = r.x + r.width / 2, y = r.y + r.height / 2;
          const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)) }; })()`);
        assert.equal(at.hit, true, sel + ': nothing over it');
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await P.cdp('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
      };
      await load('look');
      await P.until(card, 30000, 'the card');
      assert.equal(await P.ev(`document.activeElement.id`), 'feelKeys', 'Fly with keyboard still has the focus');
      await real('#feelLook');
      await P.until(looked, 3000, 'the launch menu, no card');
      assert.equal(await P.ev(`document.getElementById('startMenu').classList.contains('in-flight')`), false, 'the launch menu, not the flight menu');
      assert.equal(await P.ev(`localStorage.getItem('quadmathSimInputChoice')`), null, 'no input saved');
      assert.equal(+(await P.ev(`getComputedStyle(document.querySelector('#startMenu .menu-card')).opacity`)), 1, 'the menu no longer dimmed');
      await real('#menuFly');
      await P.until(`document.getElementById('menuLayer').classList.contains('show')`, 3000, 'Fly opens its chooser');
      await P.key('keyDown', ...ESC); await P.key('keyUp', ...ESC);
      await P.until(`!document.getElementById('menuLayer').classList.contains('show')`, 3000, 'chooser closed');
      await P.ev(`document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1`);
      await P.key('keyDown', ...W); await P.key('keyUp', ...W);
      await P.until(flying, 3000, 'W on the launch menu flies');
      assert.equal(await P.ev(`window._sim.map()`), 'playground');
      assert.deepEqual(events('look').filter((e) => e === 'kbd'), [], 'no kbd: the card was not answered with the keyboard');
      // The next visit (storage kept): the card again; then the guide link.
      await P.cdp('Page.navigate', { url: site + '/sim.html?quality=low&again=1' });
      await P.until(`location.search.includes('again=1') && ${card}`, 120000, 'the card again on the next visit');
      await real('#feelLook');
      await P.until(looked, 3000, 'the launch menu again');
      await real('.sim-about-more a');
      await P.until(`location.pathname === '/content/guides/tiny-whoop-simulator-guide.html'`, 10000, 'the guide opens');
    });

    await t.test('4 + 5. under the Rig\'s ceiling, W held 3 s and let go: a hover clear below it; no core or rates toast over the keys card', async () => {
      // Every toast from boot, with whether the keys card showed then.
      await P.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__toasts = []; addEventListener('DOMContentLoaded', () => {
        const el = document.getElementById('toast'); if (!el) return;
        new MutationObserver(() => { const ff = document.getElementById('firstFlight'); window.__toasts.push({ text: el.textContent, ff: !!ff && ff.classList.contains('show') }); })
          .observe(el, { childList: true, characterData: true, subtree: true }); });` });
      // The keys are read once a frame, and at 3 to 4 fps (SwiftShader at
      // 1280x720 here, and on CI even at 480x270: 296 ms a frame) a held W can
      // still brush the ceiling before the cap holds it. So a small view, and
      // from the flight on nothing is drawn: the page's own loop, keys, spring
      // and core run as they are, at a pilot's frame rate.
      await P.cdp('Emulation.setDeviceMetricsOverride', { width: 480, height: 270, deviceScaleFactor: 1, mobile: false });
      await load('ceiling', { query: '?quality=low&map=rig' });
      await P.until(card, 30000, 'the card');
      await P.ev(`document.getElementById('feelKeys').click(), 1`);
      await P.until(flying, 3000, 'flying');
      await P.until(`window._sim.coreState().armingDisableFlags === 0`, 20000, 'Betaflight ready to arm');
      await P.ev(`window.__render = window._sim.renderer.render, window._sim.renderer.render = () => {}, 1`);
      const frameMs = await P.ev(`(async () => { const t0 = performance.now(); let n = 0; await new Promise((r) => { const f = () => { if (++n < 20) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); return Math.round((performance.now() - t0) / 20); })()`);
      assert.ok(frameMs < 150, 'undrawn, the page runs at a pilot\'s frame rate: ' + frameMs + ' ms a frame');
      // The nearest the quad comes to the ceiling, read every frame.
      await P.ev(`(() => { window.__minHead = Infinity; const f = () => { const h = window._sim.keysHeadroom(); if (window._sim.coreState().armed && h < window.__minHead) window.__minHead = h; requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; })()`);
      // W held 3 s of sim time (the page samples keys per frame; a slow frame
      // is still sim time), let go 4 s: a clear hover below the ceiling.
      await P.key('keyDown', ...W);
      let s0 = await P.ev(`window._sim.simClockMs()`);
      await P.until(`window._sim.simClockMs() - ${s0} >= 3000`, 60000, 'W held 3 s of sim time');
      const held = await P.ev(STATE);
      await P.key('keyUp', ...W);
      let s1 = await P.ev(`window._sim.simClockMs()`);
      await P.until(`window._sim.simClockMs() - ${s1} >= 4000`, 60000, '4 s of sim time let go');
      const end = await P.ev(STATE);
      assert.ok(held.head != null && held.head < 2, 'W held 3 s came within 2 m of the ceiling: ' + JSON.stringify(held));
      assert.equal(end.armed, true, 'still flying ' + JSON.stringify(end));
      assert.ok(end.head > 0.2 && Math.abs(end.vz) < 0.3, `let go: a hover clear below the ceiling (headroom ${end.head} m, vz ${end.vz}) ${JSON.stringify(end)}`);
      // W held on to the ceiling (8 s more): stopped about KEYS_CEIL_CLEAR_M under
      // it, never against it; let go there, it stays clear.
      await P.key('keyDown', ...W);
      s0 = await P.ev(`window._sim.simClockMs()`);
      await P.until(`window._sim.simClockMs() - ${s0} >= 8000`, 120000, 'W held 8 s of sim time');
      const top = await P.ev(STATE);
      await P.key('keyUp', ...W);
      s1 = await P.ev(`window._sim.simClockMs()`);
      await P.until(`window._sim.simClockMs() - ${s1} >= 3000`, 60000, '3 s of sim time let go');
      const end2 = await P.ev(STATE);
      const minHead = await P.ev(`window.__minHead`);
      await P.ev(`window._sim.renderer.render = window.__render, 1`);
      await P.cdp('Emulation.clearDeviceMetricsOverride');
      console.log('ceiling: ' + JSON.stringify({ held, end, top, end2, minHead, frameMs }));
      assert.ok(top.armed && top.head > 0.2 && top.head < KEYS_CEIL_CLEAR_M + 0.35 && Math.abs(top.vz) < 0.3, 'W held at the top: stopped under the ceiling ' + JSON.stringify(top));
      assert.ok(minHead > 0.15, 'never against the ceiling: nearest ' + minHead + ' m');
      assert.ok(end2.armed && end2.head > 0.2 && end2.head < KEYS_CEIL_CLEAR_M + 0.35 && Math.abs(end2.vz) < 0.3, 'let go under it: a clear hover ' + JSON.stringify(end2));
      const toasts = await P.ev(`window.__toasts`);
      const loud = toasts.filter((x) => x.ff && /BETAFLIGHT CORE|LOADING BETAFLIGHT|^RATES:/.test(x.text));
      assert.deepEqual(loud, [], 'no core or rates toast over the keys card: ' + JSON.stringify(toasts.slice(0, 12)));
    });

    await t.test('6. a returning keyboard pilot: a flight key on the launch screen flies the last map; not with Tune open, nor over the Fly chooser', async () => {
      const ret = { quadmathSimInputChoice: 'keyboard' };
      await load('return-w', { storage: ret });
      await P.until(`!document.querySelector('#startMenu.wait') && document.body.classList.contains('menu-open')`, 30000, 'the launch screen, wired');
      assert.equal(await P.ev(card), false, 'no card for a returning pilot');
      // Over the Fly chooser: W is not the launch key.
      await P.ev(`document.getElementById('menuFly').click(), 1`);
      await P.until(`document.getElementById('menuLayer').classList.contains('show')`, 3000, 'the Fly chooser');
      await P.key('keyDown', ...W); await P.key('keyUp', ...W); await sleep(400);
      assert.equal(await P.ev(`document.body.classList.contains('menu-open')`), true, 'W over the Fly chooser flies nothing');
      await P.key('keyDown', ...ESC); await P.key('keyUp', ...ESC);
      await P.until(`!document.getElementById('menuLayer').classList.contains('show')`, 3000, 'chooser closed');
      // Tune open from the launch screen: W is not the launch key.
      await P.ev(`document.getElementById('menuTune').click(), 1`);
      await P.until(`document.getElementById('panel').classList.contains('open')`, 3000, 'Tune open');
      await P.key('keyDown', ...W); await P.key('keyUp', ...W); await sleep(400);
      // Tune from the launch screen hides it (tuneFromLaunch); closed, it comes back unless W flew.
      assert.deepEqual(await P.ev(`({ tune: document.getElementById('panel').classList.contains('open'), armed: window._sim.coreState().armed })`), { tune: true, armed: false }, 'W with Tune open: Tune stays, nothing arms');
      await P.ev(`(document.getElementById('panelClose') || {}).click && document.getElementById('panelClose').click(), 1`);
      await P.until(`!document.getElementById('panel').classList.contains('open')`, 3000, 'Tune closed');
      await P.until(`document.body.classList.contains('menu-open') && !document.getElementById('menuLayer').classList.contains('show')`, 3000, 'back on the launch screen');
      await P.ev(`document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1`);
      await P.key('keyDown', ...W); await P.key('keyUp', ...W);
      await P.until(flying, 3000, 'W on the launch screen flies');
      assert.equal(await P.ev(`window._sim.map()`), 'playground', 'the last map flown (none yet: the Playground)');
      assert.equal(await P.ev(`window._sim.coreState().armed`), false, 'flies, does not arm');
    });

    await t.test('7. a tab loaded in the background sends no ready until it is shown', async () => {
      // A background target of its own (another origin's storage is the same: one site).
      const browserWs = (await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()).webSocketDebuggerUrl;
      const B = await connect(browserWs, [], 'browser', { pageTarget: false }).catch(() => null);
      assert.ok(B, 'the browser target');
      opened.push(B);
      const { targetId } = await B.cdp('Target.createTarget', { url: 'about:blank', background: true });
      let info = null;
      for (let i = 0; i < 50 && !info; i++) { await sleep(100); info = (await list()).find((p) => p.id === targetId); }
      assert.ok(info, 'the background tab');
      const H = await connect(info.webSocketDebuggerUrl, pings, 'hidden');
      opened.push(H);
      const vis0 = await H.ev(`document.visibilityState`);
      if (vis0 !== 'hidden') { t.diagnostic(`a background tab reads ${vis0} in this Chrome: no hidden-tab check here`); return; }
      await H.cdp('Page.navigate', { url: `${site}/sim.html?quality=low` });
      await sleep(15000);
      const hiddenState = await H.ev(`JSON.stringify({ vis: document.visibilityState, booted: !!window._simQueryBooted })`).catch((e) => String(e));
      assert.deepEqual(events('hidden'), [], 'hidden 15 s: no ping ' + hiddenState);
      await B.cdp('Target.activateTarget', { targetId });
      await H.until(`document.visibilityState === 'visible'`, 5000, 'shown');
      const t0 = Date.now();
      while (Date.now() - t0 < 60000 && !events('hidden').includes('ready')) await sleep(200);
      assert.deepEqual(events('hidden').slice(0, 1), ['ready'], 'ready once shown: ' + JSON.stringify(events('hidden')));
    });
  } finally {
    for (const p of opened) { try { p.ws.close(); } catch (e) { /* ignore */ } }
    killTree(child);
    await new Promise((r) => server.close(r));
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
});
