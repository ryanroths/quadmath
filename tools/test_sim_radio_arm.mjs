// Headless Chrome, the bf core and a fake TX16S on "use my radio switches",
// with an Xbox pad plugged in beside it (one was, through every report of
// 2026-12-06 that the switches never armed).
//
// 1. The 65 with the switches already saved (a fresh profile but for that:
//    tools/test_sim_easy_mode.mjs flies the default), the Xbox pad seen first,
//    alone (a lone pad is remembered as the pilot's, ryflyGamepadId): the
//    radio must still be the pad the page flies, now and after a reload, with
//    its AUX channels going to Betaflight; arm on AUX1 and lift off. And the
//    look's textures upload with no GL error (a texture first sent as its 1x1
//    placeholder took no second size).
// 2. The 75 on a fresh profile, the Xbox pad first: Easy mode arms on the
//    throttle and not on the switch; the wizard on the owner's layout (arm
//    axis 4, turtle 6, angle 5); the arm switch on as the switches come on
//    meets Betaflight's guard and the hint says why (sim.html armStallNow);
//    cycled, it arms, lifts, lands; on its back the turtle switch flips it;
//    then it re-arms and flies.
// 3. The 75 on a fresh profile, the TX16S first and the Xbox pad after it,
//    the RadioMaster preset picked: the wizard, arm, lift, land. Then the
//    failing tab's state (arm axis +1, AUX1 1000 at Betaflight) is on screen
//    and in one console line; cycled once the channel is back, it arms.
// 4. The fresh-pack swap (sim.html fsPackTick), the 65 and the 75: a run over,
//    landed armed, the arm switch off swaps the pack and reboots Betaflight.
//    The switch back on at once, within 0.3 s and within 0.6 s of the swap
//    arms every time, on the full pack: the radio's link stays up through it.
// 5. The Angle line on the switches (2026-12-17, live: no slide paid there):
//    the page loaded with the angle switch down, then up to fly. A slide
//    ridden armed at idle, a slide disarmed on its bed and armed again at its
//    foot, and a perch sat armed all pay. Every element on every input is
//    flown in Node (tools/test_sim_angle_inputs.mjs).
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spawnBrowser } from './browser_guard.mjs';
import { testClock, PILOT_SEED } from './sim_test_clock.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { RUN_S } from '../sim-tricks.js';
import { SWITCHES_PREFIX, sanitizeId } from '../sim-touch.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TX_ID = 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)';
const XBOX_ID = 'Xbox One Game Controller (STANDARD GAMEPAD)';
// The owner's TX16S at rest, its switches off: EdgeTX AETR (roll, pitch,
// throttle, yaw), then AUX1..AUX4 on axes 4..7.
const TX_REST = [0, 0, -1, 0, -1, -1, -1, -1];
// What the wizard saves for the owner's layout: ARM on AUX1, turtle on AUX3, angle on AUX2.
const OWNER_SWITCHES = { on: true, arm: { i: 4, sign: 1 }, turtle: { i: 6, sign: 1 }, angle: { i: 5, sign: 1 } };
const RX_FAILSAFE_FLAG = 1 << 2;   // ARMING_FLAGS: no radio
const ARM_SWITCH_FLAG = 1 << 25;   // sim-core-adapter.js ARMING_FLAGS: the switch on as the link came up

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
    // A flight's leg is one call, and on a slow runner its page clock runs behind the wall (FLIGHT_FRAME_MS).
    const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 120000);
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

// Before the page's scripts: navigator.getGamepads() with the pads plugged in
// so far, each at the index it took when it came (the first free one, as
// Chrome hands them out), ids as Chrome reports them. window.__pads holds
// them and the TX16S axes; it lives in sessionStorage, so a reload keeps it.
// seed: localStorage set once, before the first page load (a reload keeps
// what the page made of it).
const fakePads = (seed, plugged = []) => String.raw`(() => {
  try {
    if (!sessionStorage.getItem('__seeded')) {
      const seed = ${JSON.stringify(seed || {})};
      for (const k of Object.keys(seed)) localStorage.setItem(k, seed[k]);
      sessionStorage.setItem('__seeded', '1');
    }
  } catch (e) { /* about:blank */ }
  const KEY = '__fakePads';
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { /* none */ }
  const pads = window.__pads = saved || { slots: Object.assign([null, null, null, null], ${JSON.stringify(plugged)}), axes: ${JSON.stringify(TX_REST)} };
  // Plugged before the page loads: Chrome says so once its scripts listen.
  if (${JSON.stringify(plugged)}.length) document.addEventListener('DOMContentLoaded', () => window.dispatchEvent(new Event('gamepadconnected')));
  const btns = (n) => Array.from({ length: n }, () => ({ pressed: false, touched: false, value: 0 }));
  const make = (which, index) => which === 'xbox'
    ? { id: ${JSON.stringify(XBOX_ID)}, index, mapping: 'standard', connected: true, timestamp: performance.now(), axes: [0, 0, 0, 0], buttons: btns(17) }
    : { id: ${JSON.stringify(TX_ID)}, index, mapping: '', connected: true, timestamp: performance.now(), axes: pads.axes.slice(), buttons: btns(24) };
  Object.defineProperty(Navigator.prototype, 'getGamepads', {
    configurable: true,
    value() {
      try { sessionStorage.setItem(KEY, JSON.stringify(pads)); } catch (e) { /* ignore */ }
      return pads.slots.map((w, i) => (w ? make(w, i) : null));
    },
  });
})()`;

// In the page: plug a pad in (it shows in getGamepads, then the event), set a
// TX16S axis, the state the tests check, waits on the sim's own clock, and
// the quad put on its back.
const PAGE = String.raw`(() => {
  const s = window._sim;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { if (fn()) return true; await wait(8); }
    return !!fn();
  };
  // A wait of ms on the wall clock and as much again on the bf core's own
  // clock: where frames are slow, a wall wait alone is much less of the
  // page's time (tools/test_sim_easy_mode.mjs simWait).
  const simWait = (ms, ceil) => {
    const w0 = performance.now();
    let b = null, last = 0, us = 0;
    return until(() => {
      const nb = s.bfCore();
      if (nb && nb !== b) { b = nb; last = nb.simTimeUs; }
      if (b) { us += Math.max(0, b.simTimeUs - last); last = b.simTimeUs; }
      return performance.now() - w0 >= ms && us >= ms * 1000;
    }, ceil || 10000);
  };
  // fn true, or ms of the bf core's own clock gone by (ceil: a wall cap):
  // the arm stall is timed on the page's sim clock, which CI's slow frames
  // put well behind the wall clock.
  const untilSim = (fn, ms, ceil) => {
    let b = null, last = 0, us = 0;
    return until(() => {
      if (fn()) return true;
      const nb = s.bfCore();
      if (nb && nb !== b) { b = nb; last = nb.simTimeUs; }
      if (b) { us += Math.max(0, b.simTimeUs - last); last = b.simTimeUs; }
      return us >= ms * 1000;
    }, ceil || 20000).then(() => !!fn());
  };
  const plug = (which) => {
    if (!window.__pads.slots.includes(which)) window.__pads.slots[window.__pads.slots.indexOf(null)] = which;
    window.dispatchEvent(new Event('gamepadconnected'));
  };
  const axis = (i, v) => { window.__pads.axes[i] = v; };
  const thr = (t) => axis(2, t * 2 - 1);
  const upZ = () => { const q = s.coreState().quaternion; return 1 - 2 * (q.x * q.x + q.y * q.y); };
  const speed = () => { const v = s.coreState().velocity; return Math.hypot(v.x, v.y, v.z); };
  const landed = () => s.coreState().clearance <= 0.04 && speed() < 0.5;
  const tEl = document.getElementById('toast');
  const toasts = [];
  new MutationObserver(() => { const x = tEl.textContent; if (x && toasts[toasts.length - 1] !== x) toasts.push(x); })
    .observe(tEl, { childList: true, characterData: true, subtree: true });
  function state() {
    const c = s.coreState(), b = s.bfCore(), fc = b.sim.fc, e = s.easy();
    const hint = document.getElementById('hudArmHint');
    const arm = b.auxRanges.find((r) => r.box === 0);
    return { armed: !!c.armed, flags: c.armingDisableFlags, x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(3), upZ: +upZ().toFixed(3), clr: +c.clearance.toFixed(3), v: +speed().toFixed(2), aux1: Math.round(fc.rcData[4]),
      rc: Array.from(fc.rcData).slice(4, 8).map(Math.round), src: b.auxSource, crashFlip: !!fc.crashFlip, easy: e.mode, switches: e.switches,
      wizard: e.wizard, cls: document.getElementById('droneType').value, armRange: arm ? arm.ch + 1 + ':' + arm.lo + '-' + arm.hi : null,
      pad: document.getElementById('radioInfo').textContent, input: document.getElementById('osdTR').textContent,
      hint: hint.classList.contains('show') ? hint.textContent : '', stallLook: hint.classList.contains('stall'), stall: s.armStall(),
      toasts: toasts.slice(-6) };
  }
  // Throttle low, AUX1 high: armed within 2 s of the sim's time, or the
  // state as it is. Every wait here is on the sim's clock too: CI's frames
  // give it a quarter to a third of the wall clock.
  async function arm() {
    axis(2, -1); axis(4, -1);
    await simWait(800);
    const before = state();
    axis(4, 1);
    await untilSim(() => s.coreState().armed, 2000, 12000);
    return { before, after: state() };
  }
  // 60 % throttle for 1.5 s, then the height; throttle down and disarm.
  async function lift() {
    axis(2, 0.2);
    await simWait(1500);
    const up = state();
    axis(2, -1);
    await simWait(1200);
    axis(4, -1);
    await simWait(400);
    return { up, after: state() };
  }
  // On its back at rest where it stands, and time for Betaflight's estimate
  // to settle on it disarmed (tools/test_sim_easy_mode.mjs flip).
  async function flip() {
    const c = s.coreState(), half = 88 * Math.PI / 180;
    s.bfCore().teleport({ x: c.position.x, y: c.position.y, z: c.position.z + 0.03 }, { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) });
    await wait(550);
    const rest = await until(() => upZ() < -0.5 && s.coreState().clearance <= 0.04 && speed() < 0.3, 4000);
    await simWait(1200);
    return rest;
  }
  // "Use my radio switches" ticked, and the wizard's three switches flipped,
  // each as its step comes up: [axis, to] or null to skip it.
  async function wizard(steps) {
    const cb = document.querySelector('#panel .cb-radio-switches');
    const was = cb.checked;
    cb.click();
    const open = await until(() => document.getElementById('calibStep').textContent !== '' && !!s.easy().wizard, 10000);
    const took = [];
    for (let k = 0; k < steps.length; k++) {
      if (steps[k]) axis(steps[k][0], steps[k][1]);
      else document.getElementById('calibSkip').click();
      took.push(await until(() => !s.easy().wizard || s.easy().wizard.step > k, 3000));
    }
    const done = await until(() => !s.easy().wizard && !document.getElementById('calib').classList.contains('show'), 3000);
    return { was, open, took, done };
  }
  // Every channel the page hands Betaflight with AUX1 at 1000 (on), or as
  // the page sends it (off): the failing tab's AUX1 with the switch on.
  function holdAux1Low(on) {
    const sim = s.bfCore().sim;
    if (on && !sim.__realInput) {
      sim.__realInput = sim.input;
      sim.input = function (ch, ...rest) { const c = Array.from(ch); c[4] = 1000; return sim.__realInput.call(this, c, ...rest); };
    } else if (!on && sim.__realInput) { sim.input = sim.__realInput; delete sim.__realInput; }
  }
  window.__radio = { s, wait, until, simWait, untilSim, plug, axis, thr, upZ, landed, state, arm, lift, flip, wizard, holdAux1Low, toasts };
  return true;
})()`;

// One Chrome on a fresh profile with the fake pads: opts.seed (localStorage
// before the first load). flow gets run(js) (an async body with R = the page
// helpers, returning JSON), reload(), and the console's arm-stall lines.
async function withChrome(port, opts, flow) {
  const profile = mkdtempSync(join(tmpdir(), 'qm-radio-'));
  const child = spawnBrowser(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
    '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync', '--window-size=960,540',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let ws = null;
  const glErrors = [];
  const stallLines = [];
  try {
    let debugPort = 0;
    for (let i = 0; i < 600 && !debugPort; i++) {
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
    ws.addEventListener('message', (msg) => {
      let o;
      try { o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString()); } catch (e) { return; }
      if (o.method === 'Log.entryAdded' && /GL_INVALID|Texture is immutable|overflows texture/.test(o.params.entry.text)) glErrors.push(o.params.entry.text);
      if (o.method === 'Runtime.consoleAPICalled' && o.params.type === 'warning') {
        const text = o.params.args.map((a) => (a.value !== undefined ? String(a.value) : '')).join(' ');
        if (/arm switch on, not armed/.test(text)) stallLines.push(text);
      }
    });
    await cdp(ws, 'Runtime.enable');
    await cdp(ws, 'Log.enable');
    await cdp(ws, 'Page.enable');
    if (opts.frameMs) await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: testClock(opts.frameMs) });
    await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED + fakePads(opts.seed, opts.plugged) });
    const boot = async () => {
      let ready = false;
      for (let i = 0; i < 240 && !ready; i++) {
        await sleep(250);
        try {
          ready = await evaluate(ws, `!!(window._sim && window._sim.core && window._sim.core() === 'bf' && window._sim.armStall && window._sim.looks && window._sim.looks.fps && window._sim.looks.fps.ready)`);
        } catch (e) { /* the page is still loading */ }
      }
      assert.ok(ready, 'the bf core flies');
      // Off the launch screen, as a pilot who has clicked Fly.
      await evaluate(ws, `(function(){
        ['startMenu','feelPrompt','menuLayer','toast','panel'].forEach(function(id){
          var el=document.getElementById(id); if(!el)return;
          el.classList.remove('open','show'); el.style.display='none';
        });
        document.body.classList.remove('menu-open');
        if(window._sim.looks.setMenuOpen) window._sim.looks.setMenuOpen(false);
        if(window._feel&&window._feel.hideFirstRun) window._feel.hideFirstRun();
        return true;
      })()`);
      await evaluate(ws, PAGE);
    };
    await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/sim.html?quality=low${opts.query || ''}` });
    await boot();
    const run = async (js) => JSON.parse(await evaluate(ws, `(async () => { const R = window.__radio, s = R.s; ${js} })()`));
    const reload = async () => { await cdp(ws, 'Page.reload', {}); await boot(); };
    await flow({ run, reload, stallLines, glErrors });
  } finally {
    try { if (ws) ws.close(); } catch (e) { /* ignore */ }
    killTree(child);
    await Promise.race([new Promise((res) => child.once('exit', res)), sleep(3000)]);
    for (let i = 0; i < 10; i++) {
      try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); }
    }
  }
}

// Arm on the switch already flipped low: AUX1 high, armed within 2.5 s of the
// sim's time, AUX1 2000 at Betaflight. Then 60 % throttle climbMs (1.5 s) of
// the sim's time: off the ground; throttle down to a landing, still armed;
// the switch low disarms.
// The waits run on the sim's clock: CI's frames give it a quarter to a third
// of the wall clock (the stall waits on 2d5d4e4: 2.25 s of sim in 6.8-9.1 s).
// Two evaluates, up and down, so neither nears the 30 s CDP cap there.
// before: a snippet run first, in the first evaluate; extra: its consts to
// return beside the rest.
async function armLiftLand(run, before = '', extra = '', climbMs = 1500) {
  const up = await run(`${before}
    R.axis(4, 1);
    const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
    const on = R.state();
    R.thr(0.6);
    await R.simWait(${climbMs});
    const up = R.state();
    R.thr(0);
    return JSON.stringify({ armed, on, up${extra ? ', ' + extra : ''} });`);
  const down = await run(`
    const down = await R.untilSim(() => R.landed(), 4000, 16000);
    await R.simWait(300);
    const landed = R.state();
    R.axis(4, -1);
    const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000);
    return JSON.stringify({ down, landed, off, after: R.state() });`);
  return { ...up, ...down };
}

function checkArmLiftLand(r, what) {
  assert.equal(r.armed, true, `${what}: armed on the switch (flags ${r.on.flags}, AUX1 ${r.on.aux1}, stall ${JSON.stringify(r.on.stall)})`);
  assert.equal(r.on.aux1, 2000, `${what}: AUX1 high reaches Betaflight`);
  assert.ok(r.up.z > 0.5, `${what}: lifts off at 60 % throttle (z ${r.up.z} m)`);
  assert.equal(r.down, true, `${what}: lands with the throttle down (then: z ${r.landed.z}, clearance ${r.landed.clr}, speed ${r.landed.v}, up-Z ${r.landed.upZ}, armed ${r.landed.armed})`);
  assert.equal(r.landed.armed, true, `${what}: still armed on the ground (the switch disarms, not the landing)`);
  assert.equal(r.off, true, `${what}: the switch low disarms`);
}

test('the bf core: a fake TX16S on its switches, with an Xbox pad seen first, arms on AUX1 and lifts off, before and after a reload; the look textures upload with no GL error', { timeout: 5 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    await withChrome(port, { seed: { [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(OWNER_SWITCHES) } }, async ({ run, reload, glErrors }) => {
      // The Xbox pad wakes first, alone; then the TX16S.
      let r = await run(`
        R.plug('xbox');
        await R.wait(600);
        const xboxAlone = R.state().pad;
        R.plug('tx');
        await R.wait(1200);
        return JSON.stringify({ xboxAlone, remembered: localStorage.getItem('ryflyGamepadId'), withRadio: R.state() });`);
      console.log('plug: ' + JSON.stringify(r));
      assert.match(r.withRadio.pad, /TX16S/, `the TX16S is the pad the page flies, not the Xbox pad (${r.withRadio.pad})`);
      assert.match(r.withRadio.input, /RADIO/, `the OSD says RADIO (${r.withRadio.input})`);

      for (const pass of ['fresh profile', 'after a reload']) {
        if (pass === 'after a reload') {
          await reload();
          r = await run(`window.dispatchEvent(new Event('gamepadconnected')); await R.wait(1200); return JSON.stringify(R.state());`);
          console.log('reload: ' + JSON.stringify(r));
          assert.match(r.pad, /TX16S/, `after a reload, both pads plugged in: still the TX16S (${r.pad})`);
          assert.match(r.input, /RADIO/, `after a reload, the OSD says RADIO (${r.input})`);
        }
        r = await run(`return JSON.stringify(await R.arm());`);
        console.log(pass + ' arm: ' + JSON.stringify(r));
        assert.equal(r.before.aux1, 1000, `${pass}: AUX1 low reaches Betaflight (${r.before.aux1})`);
        assert.equal(r.after.aux1, 2000, `${pass}: AUX1 high reaches Betaflight (${r.after.aux1})`);
        assert.equal(r.after.armed, true, `${pass}: armed on AUX1 (flags ${r.after.flags}, stall ${JSON.stringify(r.after.stall)})`);
        r = await run(`return JSON.stringify(await R.lift());`);
        console.log(pass + ' lift: ' + JSON.stringify(r));
        assert.ok(r.up.z > 0.5, `${pass}: lifts off at 60 % throttle (z ${r.up.z.toFixed(2)} m)`);
        assert.equal(r.after.armed, false, `${pass}: AUX1 low disarms`);
      }
      assert.deepEqual(glErrors, [], 'no GL errors (the look textures)');
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

test('the 75, the Xbox pad first: Easy mode arms on the throttle, not the switch; the wizard on arm 4, turtle 6, angle 5; the switch on at link-up waits for a cycle and says why; arm, lift, land, turtle, re-arm', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    await withChrome(port, { seed: { ryflyDroneType: 'whoop75' } }, async ({ run, stallLines }) => {
      let r = await run(`
        R.plug('xbox');
        await R.wait(600);
        R.plug('tx');
        await R.wait(1200);
        return JSON.stringify(R.state());`);
      console.log('75, Xbox first: ' + JSON.stringify({ pad: r.pad, cls: r.cls, arm: r.armRange, easy: r.easy, src: r.src }));
      assert.match(r.pad, /TX16S/, `the TX16S flies, not the Xbox pad (${r.pad})`);
      assert.equal(r.cls, 'whoop75', 'the 75');
      assert.equal(r.armRange, '1:1800-2100', 'the Fractal75 diff: ARM on AUX1, 1800-2100');
      assert.equal(r.easy, true, 'a fresh profile is in Easy mode');

      // Easy mode: the arm switch on arms nothing (the page drives AUX1);
      // throttle down a second, then up, arms; down on the ground disarms.
      r = await run(`
        R.axis(4, 1);
        R.thr(0);
        await R.simWait(1500);
        const sw = R.state();
        R.axis(4, -1);
        const held = await R.until(() => (+(s.easy().arm || {}).lowS || 0) >= 1, 12000);
        R.thr(0.6);
        const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
        return JSON.stringify({ sw, held, armed });`);
      // Apart (one CDP call is capped at 30 s): up, then down to a disarm.
      Object.assign(r, await run(`
        await R.simWait(1200);
        const up = R.state();
        R.thr(0);
        const off = await R.untilSim(() => !s.coreState().armed, 6000, 24000);
        return JSON.stringify({ up, off });`));
      console.log('Easy: ' + JSON.stringify({ sw: [r.sw.armed, r.sw.aux1, r.sw.src, r.sw.hint], held: r.held, armed: r.armed, z: r.up.z, off: r.off }));
      assert.equal(r.sw.armed, false, 'Easy mode: the arm switch does not arm');
      assert.equal(r.sw.aux1, 1000, 'Easy mode: the page holds AUX1 low');
      assert.equal(r.sw.src, 'page', 'Easy mode: the page drives AUX');
      assert.equal(r.sw.stall, null, 'Easy mode: no arm stall readout (the switches are off)');
      assert.equal(r.held, true, 'the throttle held down a second');
      assert.equal(r.armed, true, 'Easy mode: the throttle arms');
      assert.ok(r.up.z > 0.3, `Easy mode: it flies (z ${r.up.z} m)`);
      assert.equal(r.off, true, 'Easy mode: landed with the throttle down, it disarms');

      // The wizard on the owner's layout. The arm switch stays on after it.
      r = await run(`
        await R.simWait(600);
        const w = await R.wizard([[4, 1], [6, 1], [5, 1]]);
        R.axis(6, -1);
        return JSON.stringify({ w, saved: JSON.parse(localStorage.getItem(${JSON.stringify(SWITCHES_PREFIX + sanitizeId(TX_ID))})), st: R.state() });`);
      console.log('wizard: ' + JSON.stringify({ w: r.w, saved: r.saved, easy: r.st.easy }));
      assert.equal(r.w.was, false, 'the switches start off');
      assert.equal(r.w.open, true, 'the wizard opens');
      assert.deepEqual(r.w.took, [true, true, true], 'each switch taken as it is flipped');
      assert.equal(r.w.done, true, 'the wizard closes');
      assert.deepEqual(r.saved, OWNER_SWITCHES, 'saved: ARM axis 4, turtle 6, angle 5, each high');
      assert.equal(r.st.easy, false, 'off Easy mode');

      // The switch was on as the radio took AUX over: Betaflight's guard holds
      // it, and after 2 s the hint says so, loud, and the console has it once.
      r = await run(`
        const w0 = performance.now(), s0 = s.bfCore().simTimeUs;
        const stalled = await R.untilSim(() => !!s.armStall(), 3000, 20000);
        const waited = { wallMs: Math.round(performance.now() - w0), simMs: Math.round((s.bfCore().simTimeUs - s0) / 1000) };
        await R.wait(300);
        return JSON.stringify({ stalled, waited, st: R.state() });`);
      console.log('link-up guard: ' + JSON.stringify({ stalled: r.stalled, waited: r.waited, armed: r.st.armed, flags: r.st.flags, aux1: r.st.aux1, src: r.st.src, hint: r.st.hint, look: r.st.stallLook }));
      assert.equal(r.st.src, 'radio', 'the radio drives AUX');
      assert.equal(r.st.armed, false, 'the arm switch on at link-up does not arm');
      assert.ok(r.st.flags & ARM_SWITCH_FLAG, `Betaflight holds it: ARM_SWITCH (flags ${r.st.flags})`);
      assert.equal(r.stalled, true, 'the arm stall readout comes up');
      assert.equal(r.st.stall.aux, 1, 'ARM on AUX1');
      assert.equal(r.st.stall.sent, 2000, 'AUX1 2000 sent');
      assert.equal(r.st.stall.outOfRange, false, 'in the arm range: not the page\'s fault');
      assert.ok(r.st.stall.flags.includes('ARM_SWITCH'));
      assert.match(r.st.hint, /^ARM SWITCH ON — NOT ARMED\nAUX1 sent 2000 · arms at 1800-2100\nBetaflight: .*ARM_SWITCH.*\nFlip the arm switch off, then on\nOr turn off Use my radio switches to arm on throttle$/, 'the hint says why');
      assert.doesNotMatch(r.st.hint, /Arm on the radio/);
      assert.equal(r.st.stallLook, true, 'drawn loud');
      assert.ok(!r.st.toasts.some((x) => /SENT/.test(x)), 'no page-fault toast for Betaflight\'s own guard');
      assert.equal(stallLines.length, 1, 'one console line');
      assert.match(stallLines[0], /"sent":2000.*"flags":\[[^\]]*"ARM_SWITCH"/);
      assert.match(stallLines[0], /"armValue":1,.*"pad":"1:RM TX16S/, 'the line says what the page reads');

      // Off, then on: armed, up, down, disarmed.
      r = await armLiftLand(run, `
        R.axis(4, -1);
        await R.simWait(600);
        const cleared = R.state();`, 'cleared');
      console.log('cycled: ' + JSON.stringify({ cleared: [r.cleared.flags, r.cleared.hint, r.cleared.stall], armed: r.armed, flags: r.on.flags, up: [r.cleared.x, r.cleared.y, r.up.x, r.up.y, r.up.z], landed: r.landed.z }));
      assert.equal(r.cleared.stall, null, 'the switch off clears the readout');
      assert.equal(r.cleared.stallLook, false);
      assert.equal(r.cleared.flags & ARM_SWITCH_FLAG, 0, 'and Betaflight\'s guard');
      checkArmLiftLand(r, 'cycled');

      // On its back: the turtle switch on, armed, the roll stick flips it.
      r = await run(`
        const rest = await R.flip();
        const back = R.state();
        R.axis(6, 1);
        await R.simWait(300);
        R.axis(4, 1);
        const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
        const on = R.state();
        return JSON.stringify({ rest, back, armed, on });`);
      console.log('turtle, on its back: ' + JSON.stringify({ rest: r.rest, upZ: r.back.upZ, armed: r.armed, crashFlip: r.on.crashFlip, rc: r.on.rc, flags: r.on.flags }));
      assert.equal(r.rest, true, 'on its back at rest');
      assert.equal(r.armed, true, `on its back, the turtle switch on: armed (flags ${r.on.flags})`);
      assert.equal(r.on.rc[2], 2000, 'the turtle switch reaches FLIP OVER AFTER CRASH on AUX3');
      assert.equal(r.on.crashFlip, true, 'Betaflight is in crash flip');

      // Roll left, the short way, at 0.7 of full stick till it is past upright,
      // centre, let it land and settle. On its back the 75 rests tilted
      // (up-Z -0.909). At full stick, rolled the long way (right) and let go
      // late, as CI's slow frames do, it carries on over onto its back again:
      // 2 of 4 local runs, 2026-12-07; issue #419 has the Node sweep
      // (tools/flip75_probe.mjs). At 0.7 it never did, either way, at any
      // frame step to 100 ms. The page's own turtles hold 0.7 too
      // (sim-core-adapter.js FLIP_STICK). If it ever does, roll again, as a
      // pilot would, up to 8 tries, one evaluate each (a CDP call is capped
      // at 30 s, and CI frames are slow).
      const rolls = [];
      for (let k = 0; k < 8; k++) {
        const roll = await run(`
          R.axis(0, -0.7);
          const over = await R.untilSim(() => R.upZ() > 0.5, 3000, 12000);
          const rc = Math.round(s.bfCore().sim.fc.rcData[0]);
          R.axis(0, 0);
          await R.untilSim(() => R.landed(), 1500, 8000);
          await R.simWait(300);
          return JSON.stringify({ over, rc, upZ: +R.upZ().toFixed(3) });`);
        rolls.push(roll);
        if (!roll.over || roll.upZ > 0.5) break;
      }
      console.log('turtle, rolls: ' + JSON.stringify(rolls));
      assert.ok(rolls.some((x) => x.over), `a 0.7 roll stick turns it over (${JSON.stringify(rolls)})`);

      r = await run(`
        R.axis(4, -1);
        const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000);
        R.axis(6, -1);
        const flat = await R.untilSim(() => R.landed() && R.upZ() > 0.9, 3000, 16000);
        await R.simWait(800);
        return JSON.stringify({ off, flat, st: R.state() });`);
      console.log('turtle, after: ' + JSON.stringify({ off: r.off, flat: r.flat, upZ: r.st.upZ, tries: rolls.length }));
      assert.equal(r.off, true, 'the arm switch low disarms');
      assert.equal(r.flat, true, `it comes to rest flat, the right way up (each roll's up-Z: ${JSON.stringify(rolls.map((x) => x.upZ))})`);

      // Re-armed with the turtle switch off: it flies again, a short hop.
      // The roll left leaves it 6-27 cm along, under a roof truss of the
      // depot (its bottom chord 7.3 m up, sim-maps.js depotBoxes), which the
      // spawn is just clear of: from there the 1.5 s climb stopped at the
      // truss, z 7.3-8.0 against 8.95-8.98, in 5 of 6 runs, and once it sat
      // on the chord, fell off, and read as landed up there. The hop stays
      // well under it.
      const from = (await run(`return JSON.stringify(R.state());`));
      r = await armLiftLand(run, '', '', 600);
      console.log('re-arm: ' + JSON.stringify({ armed: r.armed, flags: r.on.flags, crashFlip: r.on.crashFlip, from: [from.x, from.y, from.upZ], up: [r.up.x, r.up.y, r.up.z, r.up.upZ], down: r.down, landed: [r.landed.x, r.landed.y, r.landed.z, r.landed.clr, r.landed.v, r.landed.upZ] }));
      assert.equal(r.on.crashFlip, false, 'out of crash flip');
      checkArmLiftLand(r, 're-armed after the turtle');
      assert.equal(stallLines.length, 1, 'no more arm stall lines: every arm took');
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

test('the 75, the TX16S first and the Xbox pad after: the RadioMaster preset, the wizard, arm, lift, land; arm axis +1 with AUX1 1000 at Betaflight is on screen and in the console', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    await withChrome(port, { seed: { ryflyDroneType: 'whoop75' } }, async ({ run, stallLines }) => {
      let r = await run(`
        R.plug('tx');
        await R.wait(1200);
        R.plug('xbox');
        await R.wait(1200);
        const sel = document.getElementById('radioPreset');
        sel.value = 'radiomaster';
        sel.dispatchEvent(new Event('change'));
        await R.wait(400);
        return JSON.stringify({ st: R.state(), preset: sel.value, pads: navigator.getGamepads().map((p) => p && p.index + ':' + p.id.slice(0, 12)) });`);
      console.log('75, TX16S first: ' + JSON.stringify({ pads: r.pads, pad: r.st.pad, cls: r.st.cls, preset: r.preset }));
      assert.deepEqual(r.pads.slice(0, 2), ['0:RM TX16S Joy', '1:Xbox One Gam'], 'the TX16S took index 0, the Xbox pad 1');
      assert.match(r.st.pad, /TX16S/, `the Xbox pad plugged in after it does not take over (${r.st.pad})`);
      assert.equal(r.st.cls, 'whoop75');
      assert.equal(r.preset, 'radiomaster');

      r = await run(`
        await R.simWait(600);
        const w = await R.wizard([[4, 1], [6, 1], [5, 1]]);
        R.axis(6, -1);
        R.axis(4, -1);
        await R.simWait(800);
        return JSON.stringify({ w, saved: JSON.parse(localStorage.getItem(${JSON.stringify(SWITCHES_PREFIX + sanitizeId(TX_ID))})), st: R.state() });`);
      console.log('wizard: ' + JSON.stringify({ w: r.w, saved: r.saved, src: r.st.src }));
      assert.deepEqual(r.w.took, [true, true, true], 'each switch taken as it is flipped');
      assert.deepEqual(r.saved, OWNER_SWITCHES, 'saved: ARM axis 4, turtle 6, angle 5, each high');
      assert.equal(r.st.src, 'radio');

      r = await armLiftLand(run);
      console.log('preset: ' + JSON.stringify({ armed: r.armed, flags: r.on.flags, z: r.up.z, landed: r.landed.z }));
      checkArmLiftLand(r, 'the RadioMaster preset');

      // The failing tab: the switch on, AUX1 1000 at Betaflight. On screen,
      // loud, with a toast (the page's own fault), and one console line.
      r = await run(`
        R.holdAux1Low(true);
        R.axis(4, 1);
        const w0 = performance.now(), s0 = s.bfCore().simTimeUs;
        const stalled = await R.untilSim(() => !!s.armStall(), 3000, 20000);
        const waited = { wallMs: Math.round(performance.now() - w0), simMs: Math.round((s.bfCore().simTimeUs - s0) / 1000) };
        await R.wait(300);
        return JSON.stringify({ stalled, waited, st: R.state() });`);
      console.log('AUX1 held at 1000: ' + JSON.stringify({ stalled: r.stalled, waited: r.waited, armed: r.st.armed, aux1: r.st.aux1, hint: r.st.hint, toasts: r.st.toasts, line: stallLines[0] }));
      assert.equal(r.stalled, true, 'the arm stall readout comes up');
      assert.equal(r.st.armed, false);
      assert.equal(r.st.aux1, 1000);
      assert.equal(r.st.stall.sent, 1000, 'what Betaflight has on AUX1');
      assert.equal(r.st.stall.page, 2000, 'what the page meant to send');
      assert.equal(r.st.stall.outOfRange, true);
      assert.equal(r.st.stall.armValue, 1, 'the arm axis reads +1');
      assert.match(r.st.hint, /^ARM SWITCH ON — NOT ARMED\nAUX1 sent 1000 · arms at 1800-2100\nBetaflight: no arming flag\nOr turn off Use my radio switches to arm on throttle$/, 'the hint says why');
      assert.equal(r.st.stallLook, true, 'drawn loud');
      assert.ok(r.st.toasts.includes('ARM SWITCH ON, BUT AUX1 SENT 1000'), `a toast (${JSON.stringify(r.st.toasts)})`);
      assert.equal(stallLines.length, 1, 'one console line');
      assert.match(stallLines[0], /"aux":1,"sent":1000,"lo":1800,"hi":2100,"outOfRange":true,"page":2000/);

      // The channel back, the switch cycled: it arms.
      r = await armLiftLand(run, `
        R.holdAux1Low(false);
        R.axis(4, -1);
        await R.simWait(600);
        const cleared = R.state();`, 'cleared');
      console.log('AUX1 back: ' + JSON.stringify({ cleared: [r.cleared.flags, r.cleared.hint, r.cleared.stall], armed: r.armed, flags: r.on.flags, z: r.up.z, landed: r.landed.z }));
      assert.equal(r.cleared.stall, null, 'gone with the switch off');
      checkArmLiftLand(r, 'AUX1 back, the switch cycled');
      assert.equal(stallLines.length, 1, 'no more arm stall lines: the arm took');
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

// Each flip: armed, a short hop, its run over (RUN_S, the test hook), landed
// armed for 0.9 s, then the arm switch off. The swap shows as the core's
// clock starting over; the waits after it are on that clock, so a slow
// frame lengthens a wait but never skips the swap.
for (const [cls, name] of [['whoop65', 'the 65'], ['whoop75', 'the 75']]) {
  test(`${name}: the arm switch off after a run swaps the pack; back on at once, within 0.3 s and within 0.6 s of the swap, it arms every time`, { timeout: 8 * 60 * 1000 }, async (t) => {
    if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
    const { server, port } = await serveRoot();
    try {
      await withChrome(port, { seed: { ryflyDroneType: cls } }, async ({ run }) => {
        let r = await run(`
          R.plug('tx');
          await R.wait(1200);
          const w = await R.wizard([[4, 1], [6, 1], [5, 1]]);
          R.axis(6, -1); R.axis(5, -1); R.axis(4, -1); R.thr(0);
          await R.simWait(1500);
          return JSON.stringify({ w, st: R.state() });`);
        assert.deepEqual(r.w.took, [true, true, true]);
        assert.equal(r.st.cls, cls);
        assert.equal(r.st.src, 'radio');

        const fly = `
          R.axis(4, 1);
          const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
          const T = window._tricks;
          R.thr(0.6);
          const up = await R.untilSim(() => s.coreState().clearance > 0.5, 2000, 8000);
          R.thr(0);
          if (T.runState() === 'running') T.step(null, ${RUN_S} - T.runTime() + 0.01);
          const down = await R.untilSim(() => R.landed(), 4000, 12000);
          return JSON.stringify({ armed, up, down, st: R.state() });`;
        for (const ms of [0, 200, 500, 0, 200, 500]) {
          const f = await run(fly);
          const what = `${name}, ${ms} ms`;
          assert.ok(f.armed && f.up && f.down, `${what}: flown and landed (${JSON.stringify(f)})`);
          r = await run(`
            await R.simWait(900);
            const soc0 = s.coreState().soc, armed0 = s.coreState().armed, run0 = window._tricks.runState();
            let last = s.bfCore().simTimeUs, at = null, rxLost = false;
            // Reads the swap, then the sim's time since it.
            const since = () => { const t = s.bfCore().simTimeUs; if (at === null && t < last) at = t; last = t; if (at !== null && s.coreState().armingDisableFlags & ${RX_FAILSAFE_FLAG}) rxLost = true; return at === null ? null : (t - at) / 1000; };
            R.axis(4, -1);
            const swapped = await R.until(() => since() !== null, 12000);
            await R.until(() => since() >= ${ms}, 12000);
            const onAt = Math.round(since());
            R.axis(4, 1);
            const armed = await R.until(() => { const d = since(); return s.coreState().armed || d > onAt + 1500; }, 12000) && s.coreState().armed;
            const armedAt = Math.round(since());
            const st = R.state(), soc = s.coreState().soc, link = s.bfCore().link.up;
            R.axis(4, -1);
            await R.untilSim(() => !s.coreState().armed, 1000, 6000);
            await R.simWait(300);
            return JSON.stringify({ soc0, armed0, run0, swapped, onAt, armed, armedAt, rxLost, soc, link, st });`);
          console.log(`swap, ${what}: ` + JSON.stringify({ swapped: r.swapped, onAt: r.onAt, armed: r.armed, armedAt: r.armedAt, flags: r.st.flags, rxLost: r.rxLost, soc: [r.soc0, r.soc], run: r.run0 }));
          assert.equal(r.armed0, true, `${what}: landed armed`);
          assert.equal(r.run0, 'idle', `${what}: its run over`);
          assert.equal(r.swapped, true, `${what}: the switch off swaps the pack`);
          assert.equal(r.armed, true, `${what}: the switch back on ${r.onAt} ms after the swap arms first time (flags ${r.st.flags}, AUX1 ${r.st.aux1}, stall ${JSON.stringify(r.st.stall)})`);
          assert.equal(r.rxLost, false, `${what}: Betaflight never lost the radio`);
          assert.equal(r.link, true, `${what}: the link is up`);
          // A boot and half a second armed draw under 0.5 %, the hop more.
          assert.ok(r.soc > 0.995 && r.soc > r.soc0, `${what}: on the full pack (${r.soc0} to ${r.soc})`);
        }

      });
    } finally {
      await new Promise((res) => server.close(res));
    }
  });
}

// The throttle down, and read by Betaflight (its rcData[3]), before a teleport: the page reads the pad once a
// frame, so the quad would fly that frame on the throttle it had.
const THR0 = 'R.thr(0); if (!(await R.until(() => s.bfCore().sim.fc.rcData[3] < 1050, 5000))) throw new Error(\'Betaflight never read the throttle down\');';
// Every 4 ms of sim time sampled, however long the frame: a frame of 249 ms or more (a CI runner's, at times)
// goes to the core in one piece with no samples (sim-core-adapter.js SAMPLE_MAX_FRAME_MS), and the trick
// detector, missing it, starts over: a slide ridden is read as flown down, a perch never settles. The page's
// test hook feeds such a frame in sampled 200 ms pieces; the radio flies as ever.
const SAMPLED = 's.setSampledFrames(true);';
// The Playground flights' longest frame on the page's clock (sim_test_clock.mjs). On the real clock a slow CI runner's
// frame of 1 s or more ended the run (RUN ENDED · PAUSED, its rows gone), and frames of 250 ms or more put the
// switch and the punch metres late, at the bed's end or past it.
const FLIGHT_FRAME_MS = 100;

test('the 65 on the Playground, its switches saved, loaded with the angle switch down: up in Angle, a slide ride, a slide disarm and an armed perch pay', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    const seed = { ryflyDroneType: 'whoop65', quadmathSimFlightMode: 'angle', [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(OWNER_SWITCHES) };
    await withChrome(port, { seed, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
      const up = await run(`
        ${SAMPLED}
        await R.simWait(1200);
        const page = window._qp.flightMode;
        R.axis(5, 1);
        await R.simWait(400);
        R.axis(4, 1);
        const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
        R.thr(0.6);
        const air = await R.untilSim(() => window._tricks.runState() === 'running' && s.coreState().clearance > 0.5, 3000, 12000);
        return JSON.stringify({ page, armed, air, run: window._tricks.runState(), angle: window._tricks.angleRun(), key: window._tricks.runKey(), st: R.state() });`);
      console.log('Angle on the switches, up: ' + JSON.stringify({ page: up.page, armed: up.armed, air: up.air, run: up.run, key: up.key }));
      assert.equal(up.page, 'acro', 'the angle switch, down at load, is the page\'s own mode: the live bug\'s start');
      assert.ok(up.st.switches.on, 'on the radio\'s switches');
      assert.ok(up.armed && up.air, 'armed and up: ' + JSON.stringify(up));
      assert.equal(up.angle, true, 'an Angle run (' + up.key + ')');

      // Set down 5 cm over the point (scene metres), still, the throttle down.
      // Waits on the sim's clock; the run ends at 60 s of it, the three take about 20.
      const place = (x, y, z) => `
        const X = () => -s.coreState().position.y, Z = () => -s.coreState().position.x;
        const n0 = window._tricks.angleLog().length;
        ${THR0}
        s.bfCore().teleport({ x: ${-z}, y: ${-x}, z: ${y} }, { x: 0, y: 0, z: 0, w: 1 });`;
      const rows = (kind) => `window._tricks.angleLog().slice(n0).filter((r) => r.kind === '${kind}')`;
      const out = 'R.thr(0.65); await R.simWait(900); R.thr(0.42);';

      const ride = await run(`${place(-0.9, 2.95, -9.0)}
        const foot = await R.untilSim(() => X() > 3.6, 7000, 20000), armed = s.coreState().armed;
        ${out}
        await R.untilSim(() => ${rows('slide')}.length > 0, 2500, 9000);
        return JSON.stringify({ foot, armed, rows: ${rows('slide')}, st: R.state() });`);
      console.log('slide ride: ' + JSON.stringify(ride.rows));
      assert.ok(ride.foot && ride.armed, 'down the open slide, armed at idle: ' + JSON.stringify(ride.st));
      assert.ok(ride.rows.length === 1 && ride.rows[0].pts > 0, 'the slide ride pays: ' + JSON.stringify(ride));

      const dis = await run(`${place(-2.5, 4.45, -7.35)}
        await R.untilSim(() => s.coreState().contactFlags & 4, 1500, 6000);
        R.axis(4, -1);
        const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000), offAt = Z();
        const foot = await R.untilSim(() => Z() > 1.0, 7000, 20000), dead = !s.coreState().armed;
        R.axis(4, 1);
        const armed = await R.untilSim(() => s.coreState().armed, 2000, 8000);
        ${out}
        await R.untilSim(() => ${rows('slide')}.length > 0, 2500, 9000);
        return JSON.stringify({ off, offAt, foot, dead, armed, rows: ${rows('slide')}, st: R.state() });`);
      console.log('slide disarm: ' + JSON.stringify(dis.rows));
      assert.ok(dis.off && dis.foot && dis.dead && dis.armed, 'disarmed on the tube, down it, armed again: ' + JSON.stringify(dis));
      assert.ok(dis.rows.length === 1 && dis.rows[0].pts > 0, 'the slide disarm pays: ' + JSON.stringify(dis));

      // Down on it by air, the throttle a little under the hover (0.4), then off.
      const sit = await run(`${place(0, 1.5, -0.1)}
        R.thr(0.35);
        await R.untilSim(() => s.coreState().clearance < 0.02, 3000, 12000);
        R.thr(0);
        await R.untilSim(() => ${rows('perch')}.length > 0, 3000, 12000);
        await R.simWait(300);
        const armed = s.coreState().armed;
        ${out}
        return JSON.stringify({ armed, rows: ${rows('perch')}, st: R.state(), run: window._tricks.runState(), score: window._tricks.runScore() });`);
      console.log('perch: ' + JSON.stringify(sit.rows) + ', run ' + sit.run + ' ' + sit.score);
      assert.equal(sit.armed, true, 'it sits armed');
      assert.ok(sit.rows.some((r) => r.pts > 0), 'the perch pays: ' + JSON.stringify(sit));
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

// SLIDE DISARM in Acro on the radio's switches (owner 2026-12-18; the promo's
// trick): the arm switch off on the bed, down it dead, on again before its
// end, punched out. The tube, then the open slide backward; a powered ride on
// a slide already paid is called AGAIN +0; slid off the end dead is nothing.
test('the 65 on the Playground in Acro, on its switches: a slide disarm on the tube and backward on the open slide pay SLIDE DISARM +250; a powered ride after it AGAIN +0; off the end dead, nothing', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    const seed = { ryflyDroneType: 'whoop65', quadmathSimFlightMode: 'acro', [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(OWNER_SWITCHES) };
    await withChrome(port, { seed, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
      const up = await run(`
        ${SAMPLED}
        await R.simWait(1200);
        R.axis(5, -1);
        await R.simWait(400);
        R.axis(4, 1);
        const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
        R.thr(0.6);
        const air = await R.untilSim(() => window._tricks.runState() === 'running' && s.coreState().clearance > 0.5, 3000, 12000);
        R.thr(0.4);
        return JSON.stringify({ armed, air, run: window._tricks.runState(), angle: window._tricks.angleRun(), key: window._tricks.runKey() });`);
      console.log('Acro on the switches, up: ' + JSON.stringify(up));
      assert.ok(up.armed && up.air && up.angle === false && /\.acro\.p\d+\.a\d+$/.test(up.key), 'an Acro run: ' + JSON.stringify(up));
      // On a slide's top (scene metres), nose at yaw (about the vertical), the throttle down; pops seen once a frame.
      const place = (x, y, z, yaw) => `
        const X = () => -s.coreState().position.y, Z = () => -s.coreState().position.x;
        const tr = window._tricks, n0 = tr.acroLog().length, pops = [];
        let last = ''; (function f() { const p = tr.popBusy() ? tr.popText() : ''; if (p && p !== last) pops.push(p); last = p; if (pops.length < 9) requestAnimationFrame(f); })();
        ${THR0}
        s.bfCore().teleport({ x: ${-z}, y: ${-x}, z: ${y} }, { x: 0, y: 0, z: ${Math.sin(yaw / 2)}, w: ${Math.cos(yaw / 2)} });
        await R.untilSim(() => s.coreState().contactFlags & 4, 1500, 6000);`;
      const rows = `tr.acroLog().slice(n0).filter((r) => r.kind === 'slide')`;
      const out = 'R.thr(0.7); await R.simWait(700); R.thr(0.45); await R.simWait(1200);';
      const res = (extra = '') => `return JSON.stringify({ ${extra} rows: ${rows}, pops, score: tr.runScore(), run: tr.runState() });`;
      // Off on the bed, on again at u along it (the bed still under it), out at its end.
      const disarm = (along, at, end) => `
        R.axis(4, -1);
        const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000);
        const dead = await R.untilSim(() => ${along} > ${at}, 7000, 20000) && !s.coreState().armed;
        R.axis(4, 1);
        const on = await R.untilSim(() => s.coreState().armed, 1000, 6000), onBed = !!(s.coreState().contactFlags & 4);
        await R.untilSim(() => ${along} > ${end}, 4000, 12000);
        ${out}
        W.dis = { off, dead, on, onBed };`;

      const tube = await run(`const W = {}; ${place(-2.5, 4.45, -7.35, Math.PI)} ${disarm('Z()', -0.8, 1.6)} ${res('dis: W.dis,')}`);
      console.log('Acro tube slide disarm: ' + JSON.stringify(tube));
      assert.ok(tube.dis.off && tube.dis.dead && tube.dis.on && tube.dis.onBed, 'off on the tube, down it dead, on again on its bed: ' + JSON.stringify(tube));
      assert.deepEqual(tube.rows.filter((r) => r.pts > 0).map((r) => [r.sub, r.pts]), [['disarm', 250]], JSON.stringify(tube.rows));
      assert.ok(tube.pops.includes('SLIDE DISARM +250'), 'popped: ' + JSON.stringify(tube.pops));

      const back = await run(`const W = {}; ${place(-0.9, 2.95, -9.0, Math.PI / 2)} ${disarm('X()', 2.6, 3.9)} ${res('dis: W.dis,')}`);
      console.log('Acro open slide disarm, backward: ' + JSON.stringify(back));
      assert.deepEqual(back.rows.filter((r) => r.pts > 0).map((r) => [r.sub, r.pts]), [['disarm', 250]], JSON.stringify(back));

      const ride = await run(`${place(-0.9, 2.95, -9.0, -Math.PI / 2)}
        await R.untilSim(() => X() > 3.9, 7000, 20000);
        ${out}
        ${res()}`);
      console.log('Acro open slide, powered ride: ' + JSON.stringify(ride));
      // The open slide already paid its Slide Disarm this run: the ride is called, AGAIN +0 (SLIDE RIDE +25 on
      // every input in test_sim_acro_slide_inputs.mjs).
      assert.deepEqual(ride.rows.map((r) => [r.sub || r.note, r.pts]), [['ride', 0]], JSON.stringify(ride));
      assert.ok(ride.pops.includes('SLIDE RIDE AGAIN +0'), JSON.stringify(ride.pops));

      // Off on the tube, slid off its end dead, on again in the air past it.
      const dead = await run(`const W = {}; ${place(-2.5, 4.45, -7.35, Math.PI)} ${disarm('Z()', 2.4, 3.2)} ${res('dis: W.dis,')}`);
      console.log('Acro tube, off the end dead: ' + JSON.stringify(dead));
      assert.ok(dead.dis.off && dead.dis.dead && dead.run === 'running', 'off on the tube and down it dead, the run live: ' + JSON.stringify(dead));
      assert.deepEqual(dead.rows.filter((r) => r.pts > 0), [], 'nothing: ' + JSON.stringify(dead));
      assert.ok(dead.rows.some((r) => /off the end disarmed/.test(r.note || '')), 'refused for sliding off the end dead: ' + JSON.stringify(dead.rows));
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

// SLIDE DISARM in Acro in Easy mode, on the radio's saved arm switch ("use my
// radio switches" off): Easy arms on the throttle; the switch off on the bed
// disarms, and on again while the quad is still sliding dead arms at once
// (tickEasyArmSwitch, ramp-contract rule 1). The tube forward, the open slide
// backward.
test('the 65 on the Playground in Acro, Easy mode on its saved arm switch: a slide disarm on the tube and backward on the open slide pay SLIDE DISARM +250', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    const seed = { ryflyDroneType: 'whoop65', quadmathSimFlightMode: 'acro', [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(Object.assign({}, OWNER_SWITCHES, { on: false })) };
    await withChrome(port, { seed, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
      const up = await run(`
        ${SAMPLED}
        R.axis(4, 1);
        R.thr(0);
        await R.simWait(1200);
        const held = await R.until(() => (+(s.easy().arm || {}).lowS || 0) >= 1, 12000);
        R.thr(0.6);
        const armed = await R.untilSim(() => s.coreState().armed, 2500, 12000);
        const air = await R.untilSim(() => window._tricks.runState() === 'running' && s.coreState().clearance > 0.5, 3000, 12000);
        R.thr(0.4);
        return JSON.stringify({ easy: s.easy().mode, held, armed, air, run: window._tricks.runState(), angle: window._tricks.angleRun(), key: window._tricks.runKey() });`);
      console.log('Acro in Easy on the arm switch, up: ' + JSON.stringify(up));
      assert.ok(up.easy && up.armed && up.air && up.angle === false && /\.acro\.p\d+\.a\d+$/.test(up.key), 'an Acro run in Easy mode: ' + JSON.stringify(up));
      const place = (x, y, z, yaw) => `
        const X = () => -s.coreState().position.y, Z = () => -s.coreState().position.x;
        const tr = window._tricks, n0 = tr.acroLog().length, pops = [];
        let last = ''; (function f() { const p = tr.popBusy() ? tr.popText() : ''; if (p && p !== last) pops.push(p); last = p; if (pops.length < 9) requestAnimationFrame(f); })();
        ${THR0}
        s.bfCore().teleport({ x: ${-z}, y: ${-x}, z: ${y} }, { x: 0, y: 0, z: ${Math.sin(yaw / 2)}, w: ${Math.cos(yaw / 2)} });
        await R.untilSim(() => s.coreState().contactFlags & 4, 1500, 6000);`;
      const rows = `tr.acroLog().slice(n0).filter((r) => r.kind === 'slide')`;
      const disarm = (along, at, end) => `
        const armedBefore = s.coreState().armed, why0 = s.easy().disarmReason;
        R.axis(4, -1);
        const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000);
        const dead = await R.untilSim(() => ${along} > ${at}, 7000, 20000) && !s.coreState().armed;
        R.axis(4, 1);
        const on = await R.untilSim(() => s.coreState().armed, 1000, 6000), onBed = !!(s.coreState().contactFlags & 4);
        await R.untilSim(() => ${along} > ${end}, 4000, 12000);
        R.thr(0.7); await R.simWait(700); R.thr(0.45); await R.simWait(1200);
        return JSON.stringify({ dis: { armedBefore, off, dead, on, onBed }, easyOwn: s.easy().disarmReason !== why0, rows: ${rows}, pops, score: tr.runScore(), run: tr.runState() });`;

      const tube = await run(`${place(-2.5, 4.45, -7.35, Math.PI)} ${disarm('Z()', -0.8, 1.6)}`);
      console.log('Acro Easy tube slide disarm: ' + JSON.stringify(tube));
      // Armed on the bed until the switch, and Easy made no disarm of its own: the switch did it.
      assert.ok(tube.dis.armedBefore && tube.dis.off && tube.dis.dead && tube.dis.on && tube.dis.onBed && !tube.easyOwn, 'armed onto the tube, the switch off, down it dead, on again on its bed: ' + JSON.stringify(tube));
      assert.deepEqual(tube.rows.filter((r) => r.pts > 0).map((r) => [r.sub, r.pts]), [['disarm', 250]], JSON.stringify(tube.rows));
      assert.ok(tube.pops.includes('SLIDE DISARM +250'), 'popped: ' + JSON.stringify(tube.pops));

      const back = await run(`${place(-0.9, 2.95, -9.0, Math.PI / 2)} ${disarm('X()', 2.6, 3.9)}`);
      console.log('Acro Easy open slide disarm, backward: ' + JSON.stringify(back));
      assert.ok(back.dis.armedBefore && back.dis.off && back.dis.dead && back.dis.on && back.dis.onBed && !back.easyOwn, JSON.stringify(back));
      assert.deepEqual(back.rows.filter((r) => r.pts > 0).map((r) => [r.sub, r.pts]), [['disarm', 250]], JSON.stringify(back));
      assert.ok(back.pops.includes('SLIDE DISARM +250'), 'popped: ' + JSON.stringify(back.pops));
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});

// Sliding is not landed (owner, 2026-12-21): a quad that comes down a slide dead has not landed, so its punch-out
// begins no run, no fresh pack is swapped in under it, and Easy never disarms it there. A run live goes on through
// it; with none live the trick pops its name alone and NO RUN · LAND TO START stays; slid to a stop and at rest,
// it has landed, and the next takeoff starts a run.
const SLIDE_LEGS = {
  tube: { at: [-2.5, 4.45, -7.35], yaw: Math.PI, along: 'Z()', on: -0.8, end: 1.6 },
  open: { at: [-0.9, 2.95, -9.0], yaw: Math.PI / 2, along: 'X()', on: 2.6, end: 3.9 },
};
// In the page: every frame's run state and line, the calls, and each respawn of the core (a pack swap is one).
const SLIDE_WATCH = `const X = () => -s.coreState().position.y, Z = () => -s.coreState().position.x, tr = window._tricks;
  const W = window.__sl = window.__sl || { on: 0 };
  if (!W.on) { W.on = 1; const c = s.bfCore(), re = c.respawn.bind(c); W.swaps = 0; c.respawn = (...a) => { W.swaps++; return re(...a); };
    (function f() { const p = tr.popBusy() ? tr.popText() : ''; if (W.pops) { if (p && p !== W.last) W.pops.push(p); W.last = p; W.runs.add(tr.runState()); W.frames++; const el = document.getElementById('trickScore'); if (!el || el.textContent !== 'NO RUN · LAND TO START') W.lineOff++; } requestAnimationFrame(f); })(); }
  const begin = () => { W.pops = []; W.last = tr.popBusy() ? tr.popText() : ''; W.runs = new Set(); W.frames = 0; W.lineOff = 0; W.swaps = 0; W.t0 = tr.runTime(); };
  const done = (x) => JSON.stringify({ ...x, pops: W.pops, runs: [...W.runs], frames: W.frames, lineOff: W.lineOff, swaps: W.swaps, run: tr.runState(), t0: W.t0, t: tr.runTime(), score: tr.runScore(), armed: s.coreState().armed, easy: s.easy().disarmReason });`;
const slidePlace = (L) => `${THR0}
  s.bfCore().teleport({ x: ${-L.at[2]}, y: ${-L.at[0]}, z: ${L.at[1]} }, { x: 0, y: 0, z: ${Math.sin(L.yaw / 2)}, w: ${Math.cos(L.yaw / 2)} });
  await R.untilSim(() => s.coreState().contactFlags & 4, 1500, 6000);`;
const slideDisarm = (L) => `${SLIDE_WATCH} ${slidePlace(L)} begin();
  R.axis(4, -1);
  const off = await R.untilSim(() => !s.coreState().armed, 1000, 6000);
  const dead = await R.untilSim(() => ${L.along} > ${L.on}, 7000, 20000) && !s.coreState().armed;
  R.axis(4, 1);
  const on = await R.untilSim(() => s.coreState().armed, 1000, 6000);
  await R.untilSim(() => ${L.along} > ${L.end}, 4000, 12000);
  R.thr(0.7); await R.simWait(700); R.thr(0.45); await R.simWait(1200);
  return done({ off, dead, on });`;
// Off at its top and down to a stop on the ground, then armed and up again.
const slideRest = (L) => `${SLIDE_WATCH} ${slidePlace(L)} begin();
  R.axis(4, -1);
  const v = () => { const u = s.coreState().velocity; return Math.hypot(u.x, u.y, u.z); };
  const foot = await R.untilSim(() => ${L.along} > ${L.end}, 9000, 25000);
  const still = await R.untilSim(() => v() < 0.05 && s.coreState().clearance < 0.04, 6000, 20000), swapsDown = W.swaps, runsDown = [...W.runs];
  await R.simWait(1500);
  const swapsRest = W.swaps;
  R.axis(4, 1);
  await R.untilSim(() => s.coreState().armed, 2500, 12000);
  R.thr(0.65);
  const up = await R.untilSim(() => tr.runState() === 'running', 3000, 12000);
  R.thr(0.42); await R.simWait(500);
  return done({ foot, still, swapsDown, runsDown, swapsRest, up });`;
// The mode over and back in the air: the run voided, down first before the next.
const noRun = (flip, back) => `${SLIDE_WATCH} R.thr(0.6); await R.simWait(500); R.thr(0.42); ${flip} await R.simWait(500); ${back} await R.simWait(500);
  return JSON.stringify({ run: tr.runState(), line: document.getElementById('trickScore').textContent });`;
for (const mode of ['acro', 'angle']) {
  test(`the 65 on the Playground in ${mode === 'acro' ? 'Acro' : 'Angle'}, on its switches: a slide disarm is no landing, with a run live and with none, on the tube and the open slide; at rest below it is one`, { timeout: 8 * 60 * 1000 }, async (t) => {
    if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
    const { server, port } = await serveRoot();
    const fails = [], ok = (c, what, r) => { if (!c) fails.push(what + ': ' + JSON.stringify(r)); };
    try {
      const seed = { ryflyDroneType: 'whoop65', quadmathSimFlightMode: 'acro', [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(OWNER_SWITCHES) };
      const at = mode === 'angle' ? 1 : -1;
      await withChrome(port, { seed, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
        const up = await run(`${SAMPLED} await R.simWait(1200); R.axis(5, ${at}); await R.simWait(400); R.axis(4, 1);
          await R.untilSim(() => s.coreState().armed, 2500, 12000); R.thr(0.6);
          await R.untilSim(() => window._tricks.runState() === 'running' && s.coreState().clearance > 0.5, 3000, 12000); R.thr(0.42);
          return JSON.stringify({ run: window._tricks.runState(), key: window._tricks.runKey() });`);
        assert.ok(up.run === 'running' && up.key.includes(`.${mode}.`), JSON.stringify(up));
        for (const [slide, L] of Object.entries(SLIDE_LEGS)) {
          const say = (what, r) => console.log(`not landed, ${mode}, ${slide}, ${what}: ` + JSON.stringify(r));
          const live = await run(slideDisarm(L)); say('run live', live);
          ok(live.off && live.dead && live.on, `${slide}, run live: flown`, live);
          ok(live.run === 'running' && live.runs.join() === 'running' && live.t > live.t0 && live.swaps === 0, `${slide}: the run goes on through it, no pack swapped`, live);
          if (mode === 'acro') ok(live.pops.includes('SLIDE DISARM +250'), `${slide}: it pays`, live);
          const none = await run(noRun(`R.axis(5, ${-at});`, `R.axis(5, ${at});`)); say('the mode over and back', none);
          ok(none.run === 'idle' && none.line === 'NO RUN · LAND TO START', `${slide}: no run live`, none);
          const free = await run(slideDisarm(L)); say('no run', free);
          ok(free.off && free.dead && free.on, `${slide}, no run: flown`, free);
          ok(free.run === 'idle' && free.runs.join() === 'idle' && free.swaps === 0, `${slide}: the punch-out begins no run, no pack swapped`, free);
          ok(free.frames >= 10 && free.lineOff === 0, `${slide}: NO RUN · LAND TO START up in every frame`, free);
          if (mode === 'acro') ok(free.pops.join() === 'SLIDE DISARM', `${slide}: called by its name alone`, free);
          const rest = await run(slideRest(L)); say('to a stop', rest);
          ok(rest.foot && rest.still && rest.swapsDown === 0 && rest.runsDown.join() === 'idle', `${slide}: nothing on the way down`, rest);
          ok(rest.up && rest.run === 'running' && rest.t < 5, `${slide}: at rest it has landed, the takeoff starts a run`, rest);
        }
      });
      assert.deepEqual(fails, []);
    } finally {
      await new Promise((res) => server.close(res));
    }
  });
}

test('the 65 on the Playground in Easy mode on its saved arm switch: armed or dead, a quad moving down a slide is never disarmed by Easy, its pack never swapped, and its punch-out begins no run', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const fails = [], ok = (c, what, r) => { if (!c) fails.push(what + ': ' + JSON.stringify(r)); };
  try {
    const seed = { ryflyDroneType: 'whoop65', quadmathSimFlightMode: 'acro', [SWITCHES_PREFIX + sanitizeId(TX_ID)]: JSON.stringify(Object.assign({}, OWNER_SWITCHES, { on: false })) };
    await withChrome(port, { seed, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
      const up = await run(`${SAMPLED} R.axis(4, 1); R.thr(0); await R.simWait(1200);
        await R.until(() => (+(s.easy().arm || {}).lowS || 0) >= 1, 12000); R.thr(0.6);
        await R.untilSim(() => window._tricks.runState() === 'running' && s.coreState().clearance > 0.5, 4000, 14000); R.thr(0.42);
        return JSON.stringify({ easy: s.easy().mode, run: window._tricks.runState() });`);
      assert.ok(up.easy && up.run === 'running', JSON.stringify(up));
      const page = (on) => `{ const b = document.querySelector('.cb-angle-mode'); b.checked = ${on}; b.dispatchEvent(new Event('change')); }`;
      for (const [slide, L] of Object.entries(SLIDE_LEGS)) {
        const say = (what, r) => console.log(`not landed, Easy, ${slide}, ${what}: ` + JSON.stringify(r));
        // Set down still at the top, armed, the throttle at the bottom: slow at first, so it reads as landed but for the slide.
        const ride = await run(`${SLIDE_WATCH} ${slidePlace(L)} begin(); const why = s.easy().disarmReason; let slow = 0, offAt = null;
          const v = () => { const u = s.coreState().velocity; return Math.hypot(u.x, u.y, u.z); };
          await R.untilSim(() => { if (v() < 0.5) slow++; if (offAt === null && !s.coreState().armed) offAt = ${L.along}; return ${L.along} > ${L.on}; }, 9000, 25000);
          const foot = ${L.along} > ${L.on}, armedAt = s.coreState().armed;
          R.thr(0.7); await R.simWait(700); R.thr(0.45); await R.simWait(900);
          return done({ foot, armedAt, offAt, slow, own: s.easy().disarmReason !== why });`); say('ridden armed, throttle down', ride);
        ok(ride.foot && ride.armedAt && ride.offAt === null && !ride.own && ride.swaps === 0, `${slide}: Easy never disarms it on the bed`, ride);
        const none = await run(noRun(page(true), page(false))); say('the mode over and back', none);
        ok(none.run === 'idle' && none.line === 'NO RUN · LAND TO START', `${slide}: no run live`, none);
        const free = await run(slideDisarm(L)); say('no run', free);
        ok(free.off && free.dead && free.on && free.run === 'idle' && free.runs.join() === 'idle' && free.swaps === 0, `${slide}: no run begun, no pack swapped`, free);
        ok(free.frames >= 10 && free.lineOff === 0, `${slide}: NO RUN · LAND TO START up in every frame`, free);
        ok(free.pops.join() === 'SLIDE DISARM', `${slide}: called by its name alone`, free);
        // Down off it, landed and at rest: Easy disarms, the pack swaps, a new run on the way up.
        const again = await run(`${SLIDE_WATCH} ${THR0} s.bfCore().teleport({ x: 9, y: -5.5, z: 0.1 }, { x: 0, y: 0, z: 0, w: 1 }); begin(); await R.simWait(2500);
          const downArmed = s.coreState().armed; R.thr(0); await R.until(() => (+(s.easy().arm || {}).lowS || 0) >= 1, 12000); R.thr(0.6);
          const up = await R.untilSim(() => tr.runState() === 'running' && s.coreState().clearance > 0.5, 4000, 14000); R.thr(0.42);
          return done({ downArmed, up });`); say('landed for real', again);
        ok(!again.downArmed && again.swaps > 0 && again.up, `${slide}: a real landing still disarms, swaps and starts a run`, again);
      }
    });
    assert.deepEqual(fails, []);
  } finally {
    await new Promise((res) => server.close(res));
  }
});

// The owner's own steps (2026-12-17, live): the arm switch picked in Tune with
// no angle switch, auto-arm off, up in Acro, Angle by the page's own control in
// the air, landed armed, off again. No run was live for the rest of the flight,
// and its slides paid nothing.
test('the 65 on the Playground, an arm switch alone: Acro to Angle in the air ends the run, NO RUN · LAND TO START stays up and a slide is called for no points; landed armed and off again, an Angle run is live and the slide pays', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  try {
    await withChrome(port, { seed: { ryflyDroneType: 'whoop65' }, plugged: ['tx'], query: '&map=playground&nocount=1', frameMs: FLIGHT_FRAME_MS }, async ({ run }) => {
      const LINE = 'NO RUN · LAND TO START';
      const place = (x, y, z) => `${THR0} s.bfCore().teleport({ x: ${-z}, y: ${-x}, z: ${y} }, { x: 0, y: 0, z: 0, w: 1 }); await R.simWait(150);`;
      // The line as the pilot has it: its text, shown, its size on screen; and
      // every frame since the last step that it read otherwise.
      const watch = `const tr = window._tricks;
        const W = window.__nr = window.__nr || { frames: 0, off: 0, pops: [], last: '' };
        if (!W.on) { W.on = true; (function f() { W.frames++; const el = document.getElementById('trickScore'); if (!el || el.textContent !== ${JSON.stringify(LINE)} || !el.classList.contains('wait') || el.getClientRects().length === 0) W.off++; const p = tr.popBusy() ? tr.popText() : ''; if (p && p !== W.last) W.pops.push(p); W.last = p; requestAnimationFrame(f); })(); }
        const since = () => { const r = { frames: W.frames, off: W.off, pops: W.pops.splice(0) }; W.frames = 0; W.off = 0; return r; };`;
      const st = `({ ...since(), run: tr.runState(), angle: tr.angleRun(), key: tr.runKey(), armed: s.coreState().armed, line: document.getElementById('trickScore').textContent, slides: tr.angleLog().filter((r) => r.kind === 'slide' && !r.refused).map((r) => r.pts), soc: s.coreState().soc, auto: document.getElementById('cbAutoArm').checked, switches: R.state().switches, page: window._qp.flightMode })`;
      const step = async (name, body) => { const r = await run(`${watch}\n${body}\nreturn JSON.stringify(${st});`); console.log('owner steps, ' + name + ': ' + JSON.stringify(r)); return r; };
      let r = await step('the arm switch picked, auto-arm off', `${SAMPLED} await R.simWait(800);
        const sel = document.getElementById('armSwitch');
        if (!sel.querySelector('option[value=a4]')) sel.add(new Option('ax4', 'a4')); // the list fills as Tune opens
        sel.value = 'a4'; sel.dispatchEvent(new Event('change'));
        const cb = document.getElementById('cbAutoArm'); cb.checked = false; cb.dispatchEvent(new Event('change'));
        await R.simWait(2500);`);
      assert.ok(r.switches.on, 'on the radio\'s switches: ' + JSON.stringify(r));
      r = await step('up in Acro', `R.axis(4, 1); await R.untilSim(() => s.coreState().armed, 2500, 12000); R.thr(0.6); await R.untilSim(() => s.coreState().clearance > 0.5, 3000, 12000); R.thr(0.42); await R.simWait(1000);`);
      assert.ok(r.armed && r.run === 'running' && /\.acro\./.test(r.key), 'an Acro run: ' + JSON.stringify(r));
      r = await step('Angle by the page\'s control, in the air', `const b = document.querySelector('.cb-angle-mode'); b.checked = true; b.dispatchEvent(new Event('change')); await R.simWait(300); since();`);
      assert.deepEqual([r.run, r.page, r.line], ['idle', 'angle', LINE], JSON.stringify(r));
      const ride = `${place(-0.9, 2.95, -9.0)} const foot = await R.untilSim(() => -s.coreState().position.y > 3.6, 7000, 20000); R.thr(0.65); await R.simWait(900); R.thr(0.42); await R.simWait(1500);`;
      r = await step('a slide, no run live', ride);
      assert.equal(r.run, 'idle');
      // Frames seen at all (a slow runner draws 15 to 30 here), and the line up in each.
      assert.ok(r.frames >= 10 && r.off === 0, 'the line up in every frame, down the slide and off it: ' + JSON.stringify(r));
      assert.ok(r.pops.includes('SLIDE RIDE'), 'called, by name alone: ' + JSON.stringify(r.pops));
      assert.deepEqual(r.slides, [], 'for nothing');
      const soc = r.soc;
      r = await step('landed armed, off again', `${place(5.5, 0.4, -9.0)} await R.simWait(2500); const armed = s.coreState().armed, down = document.getElementById('trickScore').textContent; R.thr(0.6); await R.simWait(900); R.thr(0.42); await R.simWait(400); W.armed = armed; W.down = down;`);
      assert.ok(r.armed && r.run === 'running' && r.angle && /\.angle\./.test(r.key), 'an Angle run: ' + JSON.stringify(r));
      assert.ok(r.soc < soc, 'on the pack in hand: ' + JSON.stringify([soc, r.soc]));
      assert.match(r.line, /^\d:\d\d · /, 'the clock in the line\'s place');
      r = await step('a slide, in the run', ride);
      assert.deepEqual(r.slides, [60], 'the slide pays: ' + JSON.stringify(r));
      assert.ok(r.pops.includes('SLIDE RIDE +60'), JSON.stringify(r.pops));
    });
  } finally {
    await new Promise((res) => server.close(res));
  }
});
