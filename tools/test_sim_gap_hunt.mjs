// Gap Hunt (sim-gap-hunt.js): on the House + backyard, the Bando and the
// Warehouse (depot), every named gap (sim-maps.js mapGaps; the House's all of
// them, the others' picks) is found when flown through its centre, also at
// 20 m/s, and not when flown past it; progress is saved per map and survives a reload;
// finding them all is complete, with the flying time. Then, in headless
// Chrome on both cores (bf and ?core=js), on each of the three maps: a drop
// through one of its gaps is found (toast, counts; the Warehouse's is a
// hidden one), a drop beside it is not, and after a reload the progress, the
// menu's Gaps list and (all stored) the completion card are there.
// node --test tools/test_sim_gap_hunt.mjs
// The Chrome part is skipped with SKIP_CHROME_BOOT=1, as the other Chrome
// tests. CHROME=<path> picks the browser. Helpers are
// tools/test_sim_house_yard_page.mjs's, copied.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome } from './launch_chrome.mjs';
import {
  GAP_HUNT_KEY, HUNT_MAX_STEP_M, hasHunt, huntMaps, huntGaps, huntPickVolumes, huntTitle, makeHunt, huntStep, huntTick, huntReset,
  huntCounts, huntComplete, huntList, loadHuntProgress, saveHuntProgress, fmtHuntTime, huntShareText,
} from '../sim-gap-hunt.js';
import { mapGaps, HOUSE_WS } from '../sim-maps.js';
import { PILOT_SEED } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const SKIP = process.env.SKIP_CHROME_BOOT === '1';
const WS = HOUSE_WS;
const OTHER = { x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y'] };

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}

// Fly a straight line from a to b in steps of `step` scene units (frames),
// the clock ticking 16 ms a frame. Every event back.
function fly(h, a, b, opts) {
  const o = opts || {};
  const step = o.step || 0.12;
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / step));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    if (o.clock) { o.clock.t += 16; huntTick(h, o.clock.t); }
    const ev = huntStep(h, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
    if (ev) out.push(ev);
  }
  return out;
}

// Along the gap's axis through its centre, from d before the volume to d past it.
function throughPath(g, d) {
  const c = { x: g.gate.x, y: g.gate.y, z: g.gate.z };
  const a = { ...c }, b = { ...c };
  const k = g.gate.axis, half = (g.max[k] - g.min[k]) / 2;
  a[k] = c[k] - half - d; b[k] = c[k] + half + d;
  return [a, b];
}

// The same line moved off the opening along one of the plane's axes, by off
// past its edge.
function pastPath(g, d, which, off) {
  const [a, b] = throughPath(g, d);
  const u = OTHER[g.gate.axis][which];
  const shift = (which === 0 ? g.gate.hw : g.gate.hh) + off;
  a[u] += shift; b[u] += shift;
  return [a, b];
}

test('the House has a hunt of its 30 named gaps, each with its own hint; three hidden ones count', () => {
  assert.deepEqual(huntMaps(), ['house', 'bando', 'depot']);
  assert.ok(hasHunt('house') && !hasHunt('city') && !hasHunt('warehouse'));
  const gaps = huntGaps('house');
  const vols = mapGaps('house');
  assert.equal(gaps.length, vols.length, 'every authored gap is in the hunt');
  assert.equal(gaps.length, 30);
  assert.deepEqual(gaps.map((g) => g.name), vols.map((v) => v.name));
  for (const g of gaps) assert.notEqual(g.hint, 'Somewhere on this map.', g.name + ' has its own hint');
  for (const g of gaps) assert.ok(g.hint.length > 8 && g.hint.length <= 70 && !g.hint.includes('\n'), g.name + ': a one-line hint');
  assert.equal(new Set(gaps.map((g) => g.name)).size, gaps.length, 'names unique');
  assert.deepEqual(gaps.filter((g) => g.hidden).map((g) => g.name).sort(), ['doggy door', 'kitchen window', 'shed window']);
  const h = makeHunt('house', memStorage(), WS);
  assert.deepEqual(huntCounts(h), { found: 0, total: 30 });
  for (const r of huntList(h)) assert.equal(r.name, '???');
});

// The Bando's and the Warehouse's: 15 to 25 gaps picked out of the map's
// volumes, named, each with a hint, two or three hidden.
const PICKED = { bando: { title: 'The Bando', hidden: ['top of the lift shaft', '30 cm rebar gap', 'van cab windows'] },
  depot: { title: 'The Warehouse', hidden: ['the hatch', 'cargo net hole', 'top tyre'] } };
for (const [map, want] of Object.entries(PICKED)) {
  test(`${want.title} (${map}) has a hunt of 15 to 25 named gaps, each a volume of the map's, each with its own hint; ${want.hidden.length} hidden`, () => {
    assert.ok(hasHunt(map));
    assert.equal(huntTitle(map), want.title);
    const vols = new Set(mapGaps(map).map((v) => v.name));
    const picks = huntPickVolumes(map);
    for (const v of picks) assert.ok(vols.has(v), `${map}: pick "${v}" is one of mapGaps('${map}')`);
    assert.equal(new Set(picks).size, picks.length, 'no volume picked twice');
    const gaps = huntGaps(map);
    assert.equal(gaps.length, picks.length, 'every pick in the hunt');
    assert.ok(gaps.length >= 15 && gaps.length <= 25, `${map}: ${gaps.length} gaps`);
    assert.equal(new Set(gaps.map((g) => g.name)).size, gaps.length, 'names unique');
    for (const g of gaps) {
      assert.ok(g.name.length > 3 && g.name.length <= 40, g.name + ': a short name');
      assert.ok(g.hint.length > 8 && g.hint.length <= 70 && !g.hint.includes(String.fromCharCode(10)), g.name + ': a one-line hint');
      assert.notEqual(g.hint, 'Somewhere on this map.');
    }
    const hidden = gaps.filter((g) => g.hidden).map((g) => g.name);
    assert.ok(hidden.length >= 2 && hidden.length <= 3, `${map}: ${hidden.length} hidden`);
    assert.deepEqual(hidden.sort(), [...want.hidden].sort());
    const h = makeHunt(map, memStorage(), WS);
    assert.deepEqual(huntCounts(h), { found: 0, total: gaps.length });
  });
}

for (const map of huntMaps()) {
test(`${map}: each gap registers when flown through its centre, either way`, () => {
  for (const g of huntGaps(map)) {
    for (const back of [false, true]) {
      const h = makeHunt(map, memStorage(), WS);
      let [a, b] = throughPath(g, 0.6);
      if (back) [a, b] = [b, a];
      const evs = fly(h, a, b);
      const mine = evs.filter((e) => e.gap === g.name);
      assert.equal(mine.length, 1, `${g.name} (${back ? 'back' : 'forward'}): found once, got ${JSON.stringify(evs.map((e) => e.gap))}`);
      assert.equal(mine[0].total, huntGaps(map).length);
      assert.equal(mine[0].hidden, g.hidden, g.name + ': hidden flag');
      assert.ok(h.found.has(g.name));
      // Through again: not a second find.
      assert.equal(fly(h, b, a).filter((e) => e.gap === g.name).length, 0, g.name + ': found only the first time');
    }
  }
});

test(`${map}: each gap does not register when flown past it, beside or above/below its opening`, () => {
  for (const g of huntGaps(map)) {
    for (const which of [0, 1]) {
      for (const side of [1, -1]) {
        const h = makeHunt(map, memStorage(), WS);
        const [a, b] = pastPath(g, 0.6, which, side * 0.15 * WS);
        if (side < 0) {
          // The far side: mirror the shift.
          const u = OTHER[g.gate.axis][which], s = 2 * ((which === 0 ? g.gate.hw : g.gate.hh) + 0.15 * WS);
          a[u] -= s; b[u] -= s;
        }
        fly(h, a, b);
        assert.ok(!h.found.has(g.name), `${g.name}: flown past (axis ${OTHER[g.gate.axis][which]}, side ${side}) must not count`);
      }
    }
    // Along the opening, never crossing it: not a pass.
    const h = makeHunt(map, memStorage(), WS);
    const u = OTHER[g.gate.axis][0];
    const a = { x: g.gate.x, y: g.gate.y, z: g.gate.z }, b = { ...a };
    a[u] -= g.gate.hw * 0.9; b[u] += g.gate.hw * 0.9;
    a[g.gate.axis] += 0.01; b[g.gate.axis] += 0.01;
    fly(h, a, b);
    assert.ok(!h.found.has(g.name), g.name + ': skimming along the opening must not count');
  }
});

// 20 m/s, a fast whoop pass: a frame's step (0.33 m at 60 fps, 2 m at
// 10 fps) is longer than most gaps are deep (10 cm), so a sample seldom lands
// inside one. The ring test is on the step's segment, not its samples.
const FAST_MS = 20;
test(`${map}: at 20 m/s each gap still registers through its centre, at 60, 30, 15 and 10 fps, wherever the frames fall; past it, still not`, () => {
  for (const fps of [60, 30, 15, 10]) {
    const step = FAST_MS * WS / fps;
    assert.ok(step < HUNT_MAX_STEP_M * WS, `${fps} fps: a 20 m/s step (${(step / WS).toFixed(2)} m) is under the teleport guard`);
    for (const g of huntGaps(map)) {
      for (const phase of [0, 0.37, 0.81]) {
        const [a0, b] = throughPath(g, 3 * WS);
        // Start a fraction of a step further back, so the plane falls at
        // another point of a step.
        const k = g.gate.axis, a = { ...a0 };
        a[k] -= Math.sign(b[k] - a0[k]) * step * phase;
        const h = makeHunt(map, memStorage(), WS);
        const evs = fly(h, a, b, { step });
        assert.equal(evs.filter((e) => e.gap === g.name).length, 1, `${g.name} at 20 m/s, ${fps} fps, phase ${phase}: found once`);
        const hp = makeHunt(map, memStorage(), WS);
        const [pa, pb] = pastPath(g, 3 * WS, 0, 0.15 * WS);
        pa[k] -= Math.sign(pb[k] - pa[k]) * step * phase;
        fly(hp, pa, pb, { step });
        assert.ok(!hp.found.has(g.name), `${g.name} at 20 m/s, ${fps} fps: flown past, not found`);
      }
    }
  }
});

}

test('a respawn or teleport across a gap is not a pass', () => {
  const g = huntGaps('house').find((x) => x.name === 'bookshelf gap');
  const [a, b] = throughPath(g, 0.6);
  // One step longer than the guard, straight through the centre.
  const h = makeHunt('house', memStorage(), WS);
  const far = { ...a }, k = g.gate.axis;
  far[k] = g.gate[k] - HUNT_MAX_STEP_M * WS * 0.6; const far2 = { ...b }; far2[k] = g.gate[k] + HUNT_MAX_STEP_M * WS * 0.6;
  huntStep(h, far);
  assert.equal(huntStep(h, far2), null);
  // huntReset: the next step starts over (no step from before it).
  const h2 = makeHunt('house', memStorage(), WS);
  huntStep(h2, a);
  huntReset(h2);
  assert.equal(huntStep(h2, b), null, 'no step from before the reset');
  assert.ok(!h2.found.has(g.name));
  // huntReset with the spawn (the page's placeQuadAt): a far respawn is not
  // a step, and the first frame from the spawn through the gap counts.
  const h3 = makeHunt('house', memStorage(), WS);
  huntStep(h3, far2);
  huntReset(h3, a);
  const ev = huntStep(h3, b);
  assert.ok(ev && ev.gap === g.name, 'first frame from the spawn through the gap: ' + JSON.stringify(ev));
});

test('progress survives a reload, per map; bad or missing storage is a fresh hunt', () => {
  const st = memStorage();
  const h = makeHunt('house', st, WS);
  const names = ['bookshelf gap', 'doggy door', 'dome crown'];
  for (const n of names) fly(h, ...throughPath(huntGaps('house').find((g) => g.name === n), 0.6));
  assert.equal(h.found.size, 3);
  const raw = JSON.parse(st.getItem(GAP_HUNT_KEY));
  assert.deepEqual(Object.keys(raw.maps), ['house'], 'saved under its map');
  // Reload: a new hunt from the same storage.
  const h2 = makeHunt('house', st, WS);
  assert.deepEqual([...h2.found].sort(), [...names].sort());
  assert.deepEqual(huntCounts(h2), { found: 3, total: 30 });
  const list = huntList(h2);
  assert.equal(list.filter((r) => r.found).length, 3);
  assert.ok(list.some((r) => r.found && r.name === 'doggy door' && r.hidden));
  assert.equal(list.filter((r) => r.name === '???').length, 27);
  // Two tabs: the one that saves last keeps the other's finds and longer time.
  const tabA = makeHunt('house', st, WS), tabB = makeHunt('house', st, WS);
  fly(tabA, ...throughPath(huntGaps('house').find((g) => g.name === 'shed door'), 0.6));
  fly(tabB, ...throughPath(huntGaps('house').find((g) => g.name === 'tube slide'), 0.6));
  assert.deepEqual(loadHuntProgress('house', st).found.sort(), [...names, 'shed door', 'tube slide'].sort(), 'neither tab loses a find the other made');
  // Another map's progress is its own.
  saveHuntProgress('depot', { found: ['rack gap'], ms: 5 }, st);
  assert.deepEqual(loadHuntProgress('house', st).found.sort(), [...names, 'shed door', 'tube slide'].sort());
  assert.deepEqual(loadHuntProgress('depot', st).found, ['rack gap']);
  // Names no longer on the map are not counted.
  const st2 = memStorage();
  saveHuntProgress('house', { found: ['bookshelf gap', 'gone gap'], ms: 0 }, st2);
  assert.deepEqual(huntCounts(makeHunt('house', st2, WS)), { found: 1, total: 30 });
  // Unreadable, throwing, or no storage: a fresh hunt, never a throw.
  const bad = memStorage(); bad.setItem(GAP_HUNT_KEY, '{nope');
  assert.equal(makeHunt('house', bad, WS).found.size, 0);
  const boom = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const h3 = makeHunt('house', boom, WS);
  const evs = fly(h3, ...throughPath(huntGaps('house')[0], 0.6));
  assert.equal(evs.length, 1, 'still found in the session');
  assert.equal(saveHuntProgress('house', { found: [] }, boom), false);
  const h4 = makeHunt('house', null, WS);
  assert.equal(fly(h4, ...throughPath(huntGaps('house')[0], 0.6)).length, 1);
});

test('all 30: complete on the last, with the flying time from the first find; pauses do not count; it survives a reload', () => {
  const st = memStorage();
  const h = makeHunt('house', st, WS);
  const clock = { t: 1000 };
  const gaps = huntGaps('house');
  let last = null;
  for (let i = 0; i < gaps.length; i++) {
    // A pause between some finds (menu open): the clock jumps, not counted.
    if (i === 5) { clock.t += 60000; huntTick(h, clock.t); }
    const evs = fly(h, ...throughPath(gaps[i], 0.6), { clock });
    const mine = evs.find((e) => e.gap === gaps[i].name) || null;
    if (!h.found.has(gaps[i].name)) assert.fail(gaps[i].name + ' not found');
    if (mine) last = mine;
    if (i < gaps.length - 1) assert.equal(huntComplete(h), h.found.size === 30);
  }
  assert.ok(huntComplete(h));
  assert.ok(last && last.complete && last.found === 30 && last.total === 30, JSON.stringify(last));
  assert.ok(h.doneMs > 0 && h.doneMs < 60000, 'flying time without the pause: ' + h.doneMs);
  const done = h.doneMs;
  clock.t += 16; huntTick(h, clock.t); clock.t += 16; huntTick(h, clock.t);
  assert.equal(h.doneMs, done, 'the time stops at the last find');
  const h2 = makeHunt('house', st, WS);
  assert.ok(huntComplete(h2));
  assert.equal(h2.doneMs, done);
  assert.match(fmtHuntTime(done), /^\d+:\d\d$/);
  assert.equal(fmtHuntTime(3723000), '1:02:03');
  assert.match(huntShareText('house', 30, done), /all 30 gaps .*House \+ backyard.* in \d+:\d\d/);
});

test('sim.html wires the hunt: import, the frame, a respawn, the menu, the toasts, the card', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.match(html, /from "\.\/sim-gap-hunt\.js\?v=[0-9a-f]{12}"/, 'stamped import');
  assert.match(html, /stepCore\(frameMs,at\);\s*updateSunShadow\(\);updateOSD\(\);updateGates\(\);updateGapHunt\(\);/, 'after each core step, either core');
  assert.match(html, /syncStateFromCore\(\);\s*if\(gapHunt\)huntReset\(gapHunt,state\.pos\);/, 'placeQuadAt starts the hunt from the spawn');
  assert.match(html, /<button class="menu-flight" id="menuGaps" style="display:none">Gaps<\/button>/, 'Gaps in the in-flight menu');
  assert.match(html, /on\('menuGaps',\(\)=>openGapsCard\(\)\);/);
  assert.match(html, /cls:'gap-secret'/, 'the hidden toast');
  assert.match(html, /id="gapShare">SHARE<\/button>/, 'SHARE on the completion card');
  assert.match(html, /addEventListener\('pagehide'/, 'flying time kept on pagehide');
  // No new art: the hunt adds no mesh or texture.
  const src = readFileSync(join(root, 'sim-gap-hunt.js'), 'utf8');
  assert.doesNotMatch(src, /THREE|Texture|Mesh|new Image|\.png|\.ktx2/);
});

// ---------------- Chrome: the page, both cores ----------------

function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}

function removeDir(dir) {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { /* best effort */ }
}
const liveChromes = new Set();
// A fresh profile on a blank page; the page under test is opened after.
async function startChrome() {
  const run = await launchChrome(resolveChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
    '--disable-background-networking', '--disable-sync', '--window-size=1200,760',
  ], { tag: 'gaps', spawnOpts: { detached: process.platform !== 'win32' } });
  liveChromes.add(run);
  return run;
}
function exited(child) { return child.exitCode !== null || child.signalCode !== null; }
function killTree(child) {
  if (exited(child)) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch (e) {
    try { child.kill('SIGKILL'); } catch (e2) { /* gone */ }
  }
}
async function stopChrome(run) {
  killTree(run.child);
  if (!exited(run.child)) await Promise.race([new Promise((res) => run.child.once('exit', res)), sleep(5000)]);
  liveChromes.delete(run);
  removeDir(run.profile);
}
function cleanUp() {
  for (const run of liveChromes) { killTree(run.child); removeDir(run.profile); }
  liveChromes.clear();
}
after(cleanUp);
process.on('exit', cleanUp);
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function mime(p) {
  return ({ '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' })[extname(p)] || 'application/octet-stream';
}
async function serveRoot() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': mime(file) }); res.end(readFileSync(file)); } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  return { server, port: server.address().port };
}
async function cdp(ws, method, params) {
  if (ws.readyState !== 1) throw new Error('cdp socket closed before ' + method);
  const id = cdp._n = (cdp._n || 0) + 1;
  ws.send(JSON.stringify({ id, method, params: params || {} }));
  return new Promise((resolve, reject) => {
    const done = () => { clearTimeout(t); ws.removeEventListener('message', on); ws.removeEventListener('close', closed); };
    const t = setTimeout(() => { done(); reject(new Error('cdp timeout ' + method)); }, 100000); // a map's load can hold the page over 40 s on a slow machine
    function closed() { done(); reject(new Error('cdp socket closed during ' + method)); }
    function on(msg) {
      try {
        const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
        if (o.id === id) { done(); if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error))); else resolve(o.result || {}); }
      } catch (e) { /* ignore */ }
    }
    ws.addEventListener('message', on);
    ws.addEventListener('close', closed);
  });
}
async function evaluate(ws, expression) {
  const r = await cdp(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result ? r.result.value : undefined;
}
const CLOSE_MENU_SRC = `(function(){
  ['startMenu','feelPrompt','menuLayer','legend','audioHint','panel','firstFlight'].forEach(function(id){
    var el=document.getElementById(id); if(!el)return;
    el.classList.remove('open','show'); el.style.display='none';
  });
  document.body.classList.remove('menu-open');
  var s=window._sim||{};
  if(s.looks&&s.looks.setMenuOpen)s.looks.setMenuOpen(false);
  if(window._feel&&window._feel.hideFirstRun)window._feel.hideFirstRun();
  return true;
})()`;

// Each map's drop: a gap flown along y (dropped through from just above),
// with open air above it. The Warehouse's is a hidden one (its gold toast).
// beside: what the same drop meets a little to one side of the opening. The
// dome's crown has open air there, and the quad falls past it. The roof hole
// and the hatch are cut in a floor, so there it lands on that floor, level with
// the opening's top: on the js core it then creeps down into the Bando's roof,
// about 0.2 units a second, so all that is asked is that it fell and is still
// over the plane. (Flying past every gap, both sides, is tested above.)
const DROPS = [
  { map: 'house', gap: 'dome crown', hidden: false, beside: 'falls past' },
  { map: 'bando', gap: 'west roof hole', hidden: false, beside: 'lands' },
  { map: 'depot', gap: 'the hatch', hidden: true, beside: 'lands' },
];

// The fall takes about 0.1 s and the sim has its own clock: on a slow runner
// 2.5 s of wall time has been no sim time at all (its first frames after the
// load). So a drop is over on the sim's clock, and the wall only gives up.
const DROP_SIM_MS = 1000;
const DROP_WALL_MS = 60000;

// Put the quad (unarmed) above the gap's opening, at its centre or off to one
// side by `off` scene units, and let it fall: the frames' steps cross the
// plane. From above the opening's top, not the plane: the plane is halfway down
// the floor the opening is cut in, and beside it that is inside the floor.
// Watched every frame; window.__drop has where it got to, and the gap toast as
// it read when the gap was found (it goes after 2 s of wall time).
function dropSrc(gap, off, topY) {
  return `(function(){
  var s=window._sim, h=s.gapHunt(); var g=h.gaps.find(function(x){return x.name===${JSON.stringify(gap)};}).gate;
  s.setLookSpot&&s.setLookSpot(null);
  var had=h.names.length;
  s.placeQuadAt(g.x+${off},${topY}+0.3,g.z,0);
  var d=window.__drop={simMs:0,wallMs:0,frames:0,maxFrameMs:0,y0:s.flyCheck().quad.y,y:null,minY:Infinity,gateY:g.y,toast:'',cls:'',menu:false};
  var sim0=s.simClockMs(),t0=performance.now(),last=t0;
  (function look(){
    if(window.__drop!==d)return;
    var now=performance.now(),q=s.flyCheck().quad;
    d.simMs=Math.round(s.simClockMs()-sim0);d.wallMs=Math.round(now-t0);d.frames++;
    d.maxFrameMs=Math.max(d.maxFrameMs,Math.round(now-last));last=now;
    d.y=+q.y.toFixed(3);d.minY=Math.min(d.minY,d.y);d.menu=!!(s.looks&&s.looks.menuOpen);
    if(!d.toast&&s.gapHunt().names.length>had){var t=document.getElementById('toast');d.toast=t?t.textContent:'';d.cls=t?t.className:'';}
    requestAnimationFrame(look);
  })();
  return true;
})()`;
}

// The drop, flown for DROP_SIM_MS of sim time: what window.__drop says, and the hunt.
async function drop(ws, gap, off, topY) {
  await evaluate(ws, dropSrc(gap, off, topY));
  const t0 = Date.now();
  let d = null;
  do {
    await sleep(100);
    d = await evaluate(ws, 'window.__drop');
  } while (d.simMs < DROP_SIM_MS && Date.now() - t0 < DROP_WALL_MS);
  assert.ok(d.simMs >= DROP_SIM_MS, `the sim ran ${DROP_SIM_MS} ms of the drop within ${DROP_WALL_MS} ms: ${JSON.stringify(d)}`);
  d.hunt = await evaluate(ws, 'window._sim.gapHunt()');
  return d;
}
const dropSays = (d) => JSON.stringify({ ...d, hunt: undefined, found: d.hunt.found, names: d.hunt.names });

async function bootPage(url, core, map) {
  const run = await startChrome();
  const ws = new WebSocket(run.page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
  const errors = [];
  ws.addEventListener('message', (msg) => {
    try {
      const o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString());
      if (o.method === 'Runtime.exceptionThrown') {
        const ex = o.params.exceptionDetails || {};
        errors.push((ex.exception && (ex.exception.description || ex.exception.value)) || ex.text || 'exception');
      }
    } catch (e) { /* ignore */ }
  });
  await cdp(ws, 'Runtime.enable');
  await cdp(ws, 'Page.enable');
  await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED });
  // SIM_CPU_THROTTLE=6: the page's CPU slowed 6x, to run as on a slow CI runner.
  if (process.env.SIM_CPU_THROTTLE) await cdp(ws, 'Emulation.setCPUThrottlingRate', { rate: +process.env.SIM_CPU_THROTTLE });
  await cdp(ws, 'Page.navigate', { url });
  await waitReady(ws, core, map);
  return { run, ws, errors };
}

async function waitReady(ws, core, map) {
  let ready = null;
  for (let i = 0; i < 240; i++) {
    ready = await evaluate(ws, `(function(){var s=window._sim||{};var f=s.looks&&s.looks.fps;var h=s.gapHunt&&s.gapHunt();
      return {map:s.map?s.map():null,ready:!!(f&&f.ready),core:s.core?s.core():null,hunt:h?h.map:null};})()`);
    if (ready && ready.map === map && ready.ready && ready.core === core && ready.hunt === map) break;
    await sleep(250);
  }
  assert.equal(ready.map, map, 'on the ' + map);
  assert.equal(ready.core, core, 'the ' + core + ' core');
  assert.equal(ready.hunt, map, 'the ' + map + ' has its hunt');
}

const upper = (s) => s.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const D of DROPS) {
  for (const core of ['bf', 'js']) {
    test(`in Chrome (${D.map}, ${core} core): a drop through "${D.gap}" is found, one beside it is not, and the find, the Gaps list and the completion card survive a reload`, { skip: SKIP ? 'SKIP_CHROME_BOOT=1' : false, timeout: 300000 }, async (t) => {
      const total = huntGaps(D.map).length;
      const topY = huntGaps(D.map).find((g) => g.name === D.gap).max.y;
      const { server, port } = await serveRoot();
      const url = `http://127.0.0.1:${port}/sim.html?map=${D.map}&menu=1&fpv=1&quality=low${core === 'js' ? '&core=js' : ''}`;
      let b = null;
      try {
        // A new profile: nothing stored yet.
        b = await bootPage(url, core, D.map);
        let h = await evaluate(b.ws, 'window._sim.gapHunt()');
        assert.equal(h.found, 0, 'a fresh hunt');
        assert.equal(h.total, total);
        await evaluate(b.ws, CLOSE_MENU_SRC);
        // Beside: a metre and a half off the opening, the same height.
        const past = await drop(b.ws, D.gap, 1.5 * WS + 2, topY);
        t.diagnostic('beside: ' + dropSays(past));
        if (D.beside === 'falls past') assert.ok(past.minY < past.gateY, 'beside it, the quad fell past the opening: ' + dropSays(past));
        else assert.ok(past.y < past.y0 - 0.1 && past.minY > past.gateY, 'beside it, the quad came down on the floor the opening is cut in: ' + dropSays(past));
        assert.ok(!past.hunt.names.includes(D.gap), D.beside === 'falls past' ? 'falling past it is not a find' : 'landing beside it is not a find');
        // Through: the centre.
        const thru = await drop(b.ws, D.gap, 0, topY);
        t.diagnostic('through: ' + dropSays(thru));
        assert.ok(thru.hunt.names.includes(D.gap), 'falling through it is a find: ' + dropSays(thru));
        assert.equal(thru.hunt.found, past.hunt.found + 1);
        assert.match(thru.toast, new RegExp((D.hidden ? 'HIDDEN GAP! ' : 'GAP ') + upper(D.gap) + ' · \\d+ / ' + total), 'the toast: its name and found / total');
        assert.match(thru.cls, D.hidden ? /gap-secret/ : /gap-toast/);
        assert.deepEqual(b.errors, [], 'no page errors');
        // Reload the page: the find is kept, and the menu's Gaps lists it by name.
        await cdp(b.ws, 'Page.reload', { ignoreCache: true });
        await sleep(1500);
        await waitReady(b.ws, core, D.map);
        h = await evaluate(b.ws, 'window._sim.gapHunt()');
        assert.ok(h.names.includes(D.gap), 'kept over a reload: ' + JSON.stringify(h.names));
        assert.equal(h.found, thru.hunt.found);
        const card = await evaluate(b.ws, `(function(){window._sim.openGapsCard();var l=document.getElementById('menuLayer');
          var rows=[].map.call(l.querySelectorAll('.gap-list li'),function(li){return {found:li.classList.contains('found'),name:li.querySelector('b').textContent,hint:li.querySelector('i').textContent};});
          return {h2:l.querySelector('h2').textContent,rows:rows};})()`);
        assert.equal(card.rows.length, total);
        assert.match(card.h2, new RegExp('Gaps · ' + h.found + ' / ' + total));
        assert.ok(card.rows.some((r) => r.found && r.name === D.gap), D.gap + ' by name');
        assert.equal(card.rows.filter((r) => !r.found).every((r) => r.name === '???' && r.hint.length > 0), true, 'unfound: ??? with a hint');
        assert.deepEqual(b.errors, [], 'no page errors after the reload');
        // All of them (stored, then a reload): the card has the time and SHARE.
        await evaluate(b.ws, `(function(){var h=window._sim.gapHunt();var m={};m[${JSON.stringify(D.map)}]={found:h.gaps.map(function(g){return g.name;}),ms:754000,doneMs:754000};
          localStorage.setItem(${JSON.stringify(GAP_HUNT_KEY)},JSON.stringify({v:1,maps:m}));return true;})()`);
        await cdp(b.ws, 'Page.reload', { ignoreCache: true });
        await sleep(1500);
        await waitReady(b.ws, core, D.map);
        const done = await evaluate(b.ws, `new Promise(function(res){var s=window._sim;s.openGapHuntDone();var l=document.getElementById('menuLayer');
          var out={h2:l.querySelector('h2').textContent,time:(document.getElementById('gapDoneTime')||{}).textContent,share:!!document.getElementById('gapShare'),hunt:s.gapHunt()};
          document.getElementById('gapShare').click();
          setTimeout(function(){out.toast=document.getElementById('toast').textContent;res(out);},400);})`);
        t.diagnostic('done: ' + JSON.stringify({ h2: done.h2, time: done.time, toast: done.toast }));
        assert.equal(done.hunt.found, total);
        assert.equal(done.h2, `All ${total} gaps found`);
        assert.equal(done.time, '12:34');
        assert.ok(done.share, 'SHARE');
        assert.ok(done.toast === 'GAP HUNT COPIED' || new RegExp(`all ${total} gaps .* in 12:34 .*sim\\.html\\?map=${D.map}`).test(done.toast), 'SHARE copies (or shows) the text: ' + done.toast);
        assert.deepEqual(b.errors, [], 'no page errors on the card');
      } finally {
        if (b) { try { b.ws.close(); } catch (e) { /* closed */ } await stopChrome(b.run); }
        server.close();
      }
    });
  }
}
