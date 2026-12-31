// The front door in headless Chrome (sim.html, sim-front-door.js): the name
// box and its dice, once per browser; the two buttons, with the run scored and
// Free Fly not; the first visit's Playground on the tile, and a picked map
// back on the two buttons; a radio's roll and arm on the main screen, with an
// arm switch already on launching nothing; a link; a phone both ways up.
//   node --test tools/test_sim_front_door_page.mjs   (SKIP_CHROME_BOOT=1 skips)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, serveRoot, phoneStorage, sleep, SEEN, TX } from './phone_page_kit.mjs';
import { closeBrowsers } from './browser_guard.mjs';
import { testClock } from './sim_test_clock.mjs';
import { saveRadioSwitches } from '../sim-touch.js';
import { pilotNameProblem } from '../sim-pilot-names.js';

const skip = process.env.SKIP_CHROME_BOOT === '1' && 'SKIP_CHROME_BOOT';
let web = null;
before(async () => { if (!skip) web = await serveRoot(); });
after(() => { if (web) web.server.close(); closeBrowsers(); });

// The seeded name (tools/sim_test_clock.mjs) taken off again, on the first load only.
const NO_NAME = `try{if(/sim\.html/.test(location.pathname)&&!sessionStorage.getItem('qmNoName')){sessionStorage.setItem('qmNoName','1');localStorage.removeItem('quadmath_pilotName');}}catch(e){}`;
// Pads the test moves: window.__pads, one TX16S when plugged. Axes AETR: 0
// roll, 1 pitch, 2 throttle, 3 yaw, 4 the arm switch.
const PADS = (axes) => `window.__pads=${JSON.stringify(axes ? [axes] : [])};
  Object.defineProperty(Navigator.prototype,'getGamepads',{configurable:true,value(){const out=[null,null,null,null];
    window.__pads.forEach((a,i)=>{out[i]={id:${JSON.stringify(TX)},index:i,mapping:'',connected:true,timestamp:performance.now(),axes:a.slice(),
      buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};});return out;}});`;
const REST = [0, 0, -1, 0, -1, -1, -1, -1];
const switches = () => { const s = {}; saveRadioSwitches(TX, { on: true, arm: { i: 4, sign: 1 }, turtle: null, angle: null }, { setItem: (k, v) => { s[k] = v; }, getItem: (k) => s[k] || null }); return s; };
const DESK = { view: [1280, 720], storage: { quadmathSimInputChoice: 'keyboard', quadmathSimFirstFlight: SEEN } };
const door = (P) => P.evaluate(`JSON.stringify(window._sim.door())`).then(JSON.parse);
const text = (P, id) => P.evaluate(`document.getElementById('${id}').textContent`);
const click = (P, id) => P.evaluate(`(document.getElementById('${id}').click(), true)`);
const key = (P, k, code = k) => P.evaluate(`((document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},code:${JSON.stringify(code)},bubbles:true,cancelable:true})), true)`);
const axis = (P, over) => P.evaluate(`(Object.entries(${JSON.stringify(over)}).forEach(([i,v])=>{window.__pads[0][i]=v;}), true)`);
const map = (P) => P.evaluate(`window._sim.map()`);
// The run's state follows a button at the next drawn frame, and a slow runner's
// first one on a map can take longer than any fixed wait.
const runIs = (P, st) => P.until(`window._tricks.runState()==='${st}'`, 20000, 'the run ' + st);
// The roll stick over and back, each held until the screen has read it.
async function rollTo(P, v, mode) {
  await axis(P, { 0: v });
  await P.until(`window._sim.door().mode==='${mode}'`, 5000, 'the ' + mode + ' button');
  await axis(P, { 0: 0 }); await sleep(300);
}
async function page(opts, flow) {
  const P = await openPage(web.port, opts);
  try { await flow(P); } finally { await P.close(); }
}

test('a first visit: the name box, required, with its dice; then the main screen on the Playground; never asked again', { skip, timeout: 240000 }, () =>
  page({ ...DESK, init: NO_NAME }, async (P) => {
    assert.equal((await door(P)).nameAsk, true, 'asked');
    assert.equal(await P.evaluate(`document.activeElement.id`), 'askName');
    await click(P, 'askGo');
    assert.match(await text(P, 'askWhy'), /Type a name/, 'an empty box is refused, and says why');
    await key(P, 'Escape'); await key(P, 'w', 'KeyW');
    await P.evaluate(`(document.activeElement.blur(), true)`);
    await key(P, 'Escape'); await key(P, 'w', 'KeyW'); await key(P, 'Tab');
    let d = await door(P);
    assert.deepEqual([d.nameAsk, d.up], [true, true], 'no key gets past it');
    const rolled = [];
    for (let i = 0; i < 6; i++) { await click(P, 'askDice'); rolled.push(await P.evaluate(`document.getElementById('askName').value`)); }
    rolled.forEach((n, i) => { assert.equal(pilotNameProblem(n), null, n); if (i) assert.notEqual(n, rolled[i - 1]); });
    await click(P, 'askGo');
    d = await door(P);
    assert.deepEqual([d.nameAsk, d.up], [false, true]);
    assert.equal(await P.evaluate(`localStorage.getItem('quadmath_pilotName')`), rolled[5]);
    assert.equal(await text(P, 'doorName'), rolled[5]);
    assert.equal(await text(P, 'doorMapName'), 'The Playground');
    assert.equal(await map(P), 'playground', 'and behind the card');
    assert.equal(await text(P, 'doorRunLen'), '60 s, scored');
    await P.evaluate(`(window.__old=1, true)`);
    await P.cdp('Page.reload');
    await P.until(`!window.__old&&!!(window._sim&&window._simQueryBooted&&window._sim.door)`, 60000, 'loaded again');
    assert.equal((await door(P)).nameAsk, false, 'not asked again');
  }));

test('the 85 can be picked from that untouched screen, and the tile follows the class', { skip, timeout: 240000 }, () =>
  page(DESK, async (P) => {
    assert.equal(await P.evaluate(`(()=>{const s=document.getElementById('droneType');s.value='whoop85';s.onchange();return s.value;})()`), 'whoop85');
    await P.until(`window._sim.map()==='depot' && document.getElementById('doorMapName').textContent==='The Warehouse'`, 5000, 'the Warehouse');
  }));

test('the tile picks a map and comes back; FREE FLY scores nothing, FREESTYLE RUN scores; MENU, Home and the name', { skip, timeout: 300000 }, () =>
  page(DESK, async (P) => {
    await click(P, 'menuFly');
    await P.evaluate(`(document.querySelector('#menuLayer [data-fly-map="rig"]').click(), true)`);
    let d = await door(P);
    assert.equal(d.up, true, 'back on the two buttons');
    assert.equal(await P.evaluate(`document.getElementById('menuLayer').classList.contains('show')`), false);
    assert.deepEqual([await map(P), await text(P, 'doorMapName')], ['rig', 'The Rig']);
    // MENU, before a flight: no Resume, no New pack; Esc comes back.
    await click(P, 'doorMenu');
    const seen = (id) => P.evaluate(`!!document.getElementById('${id}').offsetParent`);
    assert.deepEqual([await seen('menuResume'), await seen('menuPack'), await seen('menuDaily'), await seen('menuBoards'), await seen('menuTune'), await seen('menuFreestyle')],
      [false, false, true, true, true, false]);
    await key(P, 'Escape');
    assert.deepEqual([await seen('menuFreestyle'), await seen('menuTune')], [true, false], 'Esc: the main screen');
    await click(P, 'doorName');
    await click(P, 'nameDice');
    const name = await P.evaluate(`document.getElementById('nameIn').value`);
    await click(P, 'nameSave');
    assert.equal(await text(P, 'doorName'), name);
    // Free Fly: nothing scored, through R; a map or the run turns it back on.
    await click(P, 'menuFree');
    await runIs(P, 'done');
    d = await door(P);
    assert.deepEqual([d.up, d.free, await P.evaluate(`window._tricks.runState()`)], [false, true, 'done']);
    assert.equal(await text(P, 'osdLap'), 'FREE FLY');
    await key(P, 'r', 'KeyR'); await sleep(400);
    d = await door(P);
    assert.deepEqual([d.free, await P.evaluate(`window._tricks.runState()`)], [true, 'done'], 'R keeps it');
    await key(P, 'Escape'); await sleep(200);
    await click(P, 'menuHome');
    await click(P, 'menuFreestyle');
    await runIs(P, 'idle');
    d = await door(P);
    assert.deepEqual([d.up, d.free, d.tricksOn, await P.evaluate(`window._tricks.runState()`)], [false, false, true, 'idle']);
  }));

const radioPage = (axes, storage, extra = {}) => ({ view: [1280, 720], storage: { quadmathSimFirstFlight: SEEN, ...storage }, init: PADS(axes), ...extra });

test('a radio on its switches: the screen stays; roll lights a button; a switch already on launches nothing, off then on flies it armed', { skip, timeout: 300000 }, () =>
  page(radioPage([0, 0, -1, 0, 1, -1, -1, -1], switches()), async (P) => {
    await P.until(`document.getElementById('doorPad').textContent.length>0 && !document.getElementById('doorPad').hidden`, 15000, 'the line');
    await sleep(3000);
    let d = await door(P);
    assert.deepEqual([d.up, d.mode, d.why], [true, 'run', 'switch-on'], 'on since the load: still here');
    assert.match(await text(P, 'doorPad'), /flip it off first/);
    await axis(P, { 4: -1 });
    await P.until(`document.getElementById('doorPad').textContent==='Arm to fly · roll to switch, pull back for the trainer'`, 3000, 'the line, disarmed');
    await rollTo(P, 0.9, 'free');
    assert.equal(await P.evaluate(`document.getElementById('menuFree').classList.contains('on') && !document.getElementById('menuFreestyle').classList.contains('on')`), true);
    await rollTo(P, -0.9, 'run');
    // Pitch pulled back: the trainer's button, until a roll takes it off.
    await axis(P, { 1: -0.9 });
    await P.until(`window._sim.door().mode==='train'`, 5000, 'the trainer button');
    await axis(P, { 1: 0 }); await sleep(300);
    assert.equal(await P.evaluate(`document.getElementById('menuTrain').classList.contains('on') && !document.getElementById('menuFreestyle').classList.contains('on')`), true);
    await rollTo(P, -0.9, 'run');
    // Not under a picker, and a switch thrown there has to come off first.
    await click(P, 'menuFly'); await axis(P, { 4: 1 }); await sleep(300);
    await click(P, 'layerClose'); await sleep(300);
    d = await door(P);
    assert.deepEqual([d.up, d.why], [true, 'switch-on']);
    await axis(P, { 4: -1 }); await rollTo(P, 0.9, 'free');
    await axis(P, { 4: 1 });
    await P.until(`!window._sim.door().up`, 3000, 'flying');
    await P.until(`!!window._sim.coreState().armed`, 6000, 'armed by that same flip');
    d = await door(P);
    assert.deepEqual([d.free, await map(P)], [true, 'playground']);
    assert.equal(await P.evaluate(`localStorage.getItem('quadmathDoorMode')`), 'free', 'remembered');
  }));

test('a radio in Easy mode (no arm switch): throttle down a second, then up', { skip, timeout: 240000 }, () =>
  page(radioPage(REST, {}), async (P) => {
    await P.until(`/throttle down 1 s, then up/.test(document.getElementById('doorPad').textContent)`, 15000, 'the line');
    assert.equal((await door(P)).up, true, 'detection does not close it');
    // The second of throttle down as the screen counts it: at most 0.1 s a tick,
    // so a slow software frame is not a long hold.
    await P.evaluate(`(()=>{let was=performance.now();window.__heldS=0;setInterval(()=>{const now=performance.now();window.__heldS+=Math.min(0.1,(now-was)/1000);was=now;},20);return true;})()`);
    await P.until(`window.__heldS>1.3`, 30000, 'held down a second');
    assert.equal((await door(P)).up, true, 'throttle down alone flies nothing');
    // The first armed step, read on the page: down off the spawn drop.
    await P.evaluate(`(()=>{const t=setInterval(()=>{const c=window._sim.coreState();if(c.armed){window.__armedAt={clearance:c.clearance,airborne:c.airborne};clearInterval(t);}},4);return true;})()`);
    await axis(P, { 2: -0.6 });
    await P.until(`!window._sim.door().up`, 3000, 'flying');
    await P.until(`!!window.__armedAt`, 6000, 'armed by that same raise');
    const at = JSON.parse(await P.evaluate(`JSON.stringify(window.__armedAt)`));
    assert.ok(at.clearance <= 0.1, 'armed on the pad, not in the drop onto it: ' + JSON.stringify(at));
    const d = await door(P);
    assert.deepEqual([d.free, d.tricksOn], [false, true]);
  }));

test('a radio plugged in over MENU or Tune, before a flight: nothing flies, and the main screen comes back', { skip, timeout: 240000 }, () =>
  page(radioPage(null, { quadmathSimInputChoice: 'keyboard' }), async (P) => {
    const plug = (on) => P.evaluate(`(window.__pads=${on ? JSON.stringify([REST]) : '[]'}, window.dispatchEvent(new Event('${on ? 'gamepadconnected' : 'gamepaddisconnected'}')), true)`);
    await click(P, 'doorMenu'); await plug(true); await sleep(600);
    assert.equal(await P.evaluate(`document.body.classList.contains('menu-open')`), true, 'MENU still up');
    await key(P, 'Escape'); await sleep(200);
    assert.equal((await door(P)).up, true, 'Esc: the main screen');
    await plug(false); await sleep(300);
    await click(P, 'doorMenu'); await click(P, 'menuTune'); await plug(true); await sleep(600);
    assert.equal(await P.evaluate(`document.getElementById('panel').classList.contains('open')`), true, 'Tune still open');
    await click(P, 'panelClose'); await sleep(200);
    assert.equal((await door(P)).up, true, 'CLOSE: the main screen');
  }));

test('a link with a radio flies as before, scored; with no name saved it asks first', { skip, timeout: 240000 }, () =>
  page(radioPage(REST, {}, { query: 'map=rig', init: NO_NAME + PADS(REST) }), async (P) => {
    let d = await door(P);
    assert.deepEqual([d.nameAsk, d.up], [true, false]);
    const t0 = await P.evaluate(`window._sim.simClockMs?window._sim.simClockMs():0`);
    await axis(P, { 2: 0.5 }); await sleep(1500);
    assert.equal(await P.evaluate(`!!window._sim.coreState().armed`), false, 'held behind the box');
    assert.equal(await P.evaluate(`window._sim.simClockMs?window._sim.simClockMs():0`), t0);
    await axis(P, { 2: -1 });
    await click(P, 'askDice'); await click(P, 'askGo');
    d = await door(P);
    assert.deepEqual([d.nameAsk, d.up, d.free, d.tricksOn, await map(P)], [false, false, false, true, 'rig']);
  }));

test('a phone, upright and on its side: the name box at the top, its buttons and the tile on screen and thumb-sized, a tap flies', { skip, timeout: 300000 }, () =>
  page({ view: [390, 844], mobile: true, storage: phoneStorage(), init: NO_NAME }, async (P) => {
    const box = (id) => P.evaluate(`JSON.stringify(document.getElementById('${id}').getBoundingClientRect())`).then(JSON.parse);
    assert.ok((await box('askGo')).bottom < 844 / 2, 'clear of the keyboard');
    await P.tap('#askDice'); await P.tap('#askGo');
    for (const [w, h] of [[390, 844], [844, 390], [667, 375]]) {
      await P.resize(w, h);
      const a = await box('menuFreestyle'), b = await box('menuFree');
      for (const id of ['menuFreestyle', 'menuFree', 'menuTrain', 'menuFly', 'doorMenu', 'doorName']) {
        const r = await box(id);
        assert.ok(r.height >= 44 && r.top >= 0 && r.left >= 0 && r.right <= w && r.bottom <= h, `${w}x${h} ${id}: ${JSON.stringify(r)}`);
      }
      if (w > h) assert.ok(Math.abs(a.top - b.top) < 1 && b.left >= a.right, `${w}x${h}: side by side`);
      else assert.ok(b.top >= a.bottom, 'stacked');
    }
    await P.tap('#menuFree');
    await P.until(`!window._sim.door().up && window._sim.door().free`, 5000, 'Free Fly');
  }));

// A pilot through _sim.setTestStick: holds __fly.h metres; __fly.roll turns one
// full roll at full stick, counted off the core's own rate, then levels off.
const PILOT = `(() => {
  const s = window._sim, F = window.__fly = { h: 1.4, I: 0, roll: false, turned: 0, up: false, err: '' };
  let was = s.simClockMs();
  const tick = () => {
    try {
      const c = s.coreState(), now = s.simClockMs(), dt = Math.max(0, now - was) / 1000; was = now;
      if (c.airborne) F.up = true;
      const e = F.h - c.position.z;
      F.I = Math.max(-0.35, Math.min(0.35, F.I + e * 0.01));
      let r = 0, t = Math.max(0.05, Math.min(0.95, 0.4 + F.I + 0.3 * e - 0.25 * c.velocity.z));
      // Full stick past inverted, then to level by the attitude: a frame here can be a quarter turn long.
      const q = c.quaternion, bank = Math.atan2(2 * (q.w * q.x + q.y * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
      if (F.roll) { F.turned += Math.abs(c.omega.x) * dt; r = 1; if (F.turned > 2 && bank < 0) F.roll = false; }
      if (!F.roll && F.turned) r = Math.max(-1, Math.min(1, -0.42 * bank));
      if (Math.abs(bank) > 1) t = 0.3;
      s.setTestStick(c.armed ? { r, p: 0, y: 0, t } : { r: 0, p: 0, y: 0, t: 0 });
    } catch (e) { F.err = String(e); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
})()`;
const STATE = `JSON.stringify((() => { const s = window._sim, T = window._tricks, c = s.coreState(), sc = document.getElementById('trickScore');
  return { armed: !!c.armed, up: window.__fly.up, z: c.position.z, run: T.runState(), pops: T.popQueue().filter(Boolean), combo: T.comboN(), points: T.comboPoints(), session: T.session(),
    line: sc ? sc.textContent : '', lineOn: sc ? sc.className : '', offer: s.raceOffer(), store: localStorage.getItem('quadmathSimTricks'), err: window.__fly.err, mode: window._qp.flightMode }; })())`;
const state = (P) => P.evaluate(STATE).then(JSON.parse);
async function arm(P) {
  // Down off the spawn drop first: armed in it is no takeoff, and starts no run.
  await P.until(`(()=>{const c=window._sim.coreState();return c.clearance<=0.05&&Math.abs(c.velocity.z)<0.05;})()`, 20000, 'on the pad');
  const landed = await P.evaluate(`window._sim.simClockMs()`);
  await P.until(`window._sim.simClockMs()>${landed + 700}`, 20000, 'landed half a second (FS_READY_LAND_MS)');
  for (let i = 0; i < 6 && !(await state(P)).armed; i++) { await key(P, ' ', 'Space'); await sleep(1500); }
  const s = await state(P);
  assert.equal(s.armed, true, JSON.stringify(s));
}

test('Free Fly: the race offer does not count its air; a run after it does', { skip, timeout: 240000 }, () =>
  page(DESK, async (P) => {
    await P.until(`window._sim.core()==='bf'`, 60000, 'Betaflight');
    await click(P, 'menuFree'); await sleep(800);
    await P.evaluate(PILOT);
    await arm(P);
    await P.until(`window.__fly.up && window._sim.coreState().position.z>1.1`, 20000, 'up');
    await sleep(1500);
    let s = await state(P);
    assert.deepEqual([s.offer.airMs, s.offer.due, s.offer.shown], [0, false, false]);
    await key(P, 'Escape'); await sleep(200);
    await click(P, 'menuHome'); await click(P, 'menuFreestyle'); await sleep(800);
    await P.evaluate(`(window.__fly.I=0, true)`);
    await arm(P);
    await P.until(`window._tricks.runState()==='running' && window._sim.raceOffer().airMs>0`, 20000, 'a run, and the offer counts');
  }));

test("a closed map's link with nothing saved: the Rig, on the tile and under both buttons", { skip, timeout: 300000 }, async () => {
  for (const button of ['menuFreestyle', 'menuFree']) {
    await page({ ...DESK, query: 'map=garage' }, async (P) => {
      assert.equal(await map(P), 'rig', 'where the link lands');
      await key(P, 'Escape'); await sleep(200);
      await click(P, 'menuHome'); await sleep(200);
      assert.equal(await text(P, 'doorMapName'), 'The Rig');
      await click(P, 'menuFly');
      assert.equal(await P.evaluate(`document.querySelector('#menuLayer .fly-map.on').dataset.flyMap`), 'rig', 'marked in the picker');
      await click(P, 'layerClose');
      await click(P, button); await sleep(300);
      assert.deepEqual([await map(P), (await door(P)).free], ['rig', button === 'menuFree']);
    });
  }
});


test("a closed map's link before its tracks are in: the tile is the Rig already, and a button waits for the link", { skip, timeout: 240000 }, () =>
  page({ ...DESK, query: 'map=garage' }, async (P) => {
    await P.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const f=window.fetch;window.fetch=(u,...a)=>/tracks[/].*[.]json/.test(String(u&&u.url||u))?new Promise((r)=>{window.__go=window.__go||[];window.__go.push(()=>r(f(u,...a)));}):f(u,...a);})()` });
    await P.evaluate(`(window.__old=1, true)`);
    await P.cdp('Page.reload');
    await P.until(`!window.__old && !!(window._sim && window._sim.door) && !!window.__go && !document.querySelector('#startMenu.wait')`, 60000, 'the main screen, tracks held');
    await sleep(500);
    assert.equal(await P.evaluate(`!!window._simQueryBooted`), false, 'not landed yet');
    assert.deepEqual([await map(P), await text(P, 'doorMapName')], ['rig', 'The Rig']);
    await click(P, 'menuFree'); await sleep(200);
    assert.deepEqual([(await door(P)).free, await map(P), await P.evaluate(`localStorage.getItem('quadmathSimTrack')`)], [false, 'rig', null]);
    await P.evaluate(`(window.__go.splice(0).forEach((g)=>g()), true)`);
    await P.until(`window._simQueryBooted`, 20000, 'landed');
    assert.equal(await map(P), 'rig');
  }));

test('Free Fly in Acro: a flown roll is named, with no points, combo, run or best; no race offer counts down; a run after it scores', { skip, timeout: 300000 }, () =>
  // Short frames: one of 249 ms or more is a pause (sim-core-adapter.js), and a pause mid-roll starts the trick detector over.
  page({ ...DESK, query: 'map=playground&mode=acro', init: testClock(100) }, async (P) => {
    await P.until(`window._sim.core()==='bf'`, 60000, 'Betaflight');
    await key(P, 'Escape'); await sleep(200);
    await click(P, 'menuHome'); await click(P, 'menuFree');
    await sleep(800);
    await P.evaluate(PILOT);
    // High over the open Playground: the roll drops metres.
    await P.evaluate(`(window.__fly.h=9, true)`);
    const before = (await state(P)).store;
    await arm(P);
    await P.until(`window.__fly.up && window._sim.coreState().position.z>6`, 30000, 'up');
    await P.evaluate(`(window.__fly.turned=0, window.__fly.roll=true, window.__seen=[], setInterval(()=>{const n=window._tricks.popText();if(n&&!window.__seen.includes(n))window.__seen.push(n);},10), true)`);
    await P.until(`window.__seen.some((n)=>/^Roll/.test(n))`, 15000, 'Roll named: ' + JSON.stringify(await state(P)));
    const s = await state(P);
    assert.equal(s.mode, 'acro');
    assert.ok(!/\d/.test(JSON.parse(await P.evaluate(`JSON.stringify(window.__seen)`)).join()), 'no points in a name');
    assert.deepEqual([s.run, s.combo, s.points, s.session, s.line, s.lineOn], ['done', 0, 0, 0, '', '']);
    assert.equal(s.store, before, 'nothing stored');
    assert.deepEqual([s.offer.airMs, s.offer.due, s.offer.shown], [0, false, false], 'the race offer does not count this air');
    // The run after it, from the main screen: begins at the takeoff, and scores.
    await key(P, 'Escape'); await sleep(200);
    await click(P, 'menuHome'); await click(P, 'menuFreestyle');
    await sleep(800);
    await P.evaluate(`(window.__fly.up=false, window.__fly.I=0, true)`);
    await arm(P);
    await P.until(`window._tricks.runState()==='running' && window._sim.raceOffer().airMs>0`, 20000, 'a run, and the offer counts: ' + JSON.stringify(await state(P)));
    assert.match((await state(P)).line, /^\d:\d\d · 0$/, 'the clock and the score');
    assert.ok(await P.evaluate(`window._tricks._award('roll')`) > 0, 'scored');
  }));

// A name is up for 1.05 s of the page's clock: on short frames it is always drawn (testClock).
test('Free Fly in Angle: names on the HUD, no points', { skip, timeout: 240000 }, () =>
  page({ ...DESK, init: testClock(100) }, async (P) => {
    await P.until(`window._sim.core()==='bf'`, 60000, 'Betaflight');
    await click(P, 'menuFree'); await runIs(P, 'done');
    assert.equal(await P.evaluate(`window._qp.flightMode`), 'angle');
    assert.equal(await P.evaluate(`window._tricks._award('yawspin')`), 0);
    await P.until(`document.getElementById('trickPop').className==='show'`, 3000, 'shown');
    const pop = await text(P, 'trickPop');
    assert.ok(/spin/i.test(pop) && !/\d/.test(pop), pop);
    assert.equal(await P.evaluate(`getComputedStyle(document.getElementById('trickScore')).display`), 'none', 'no score line');
  }));

test('Free Fly on a phone: the trick name in view, over nothing else, with no score line', { skip, timeout: 240000 }, () =>
  page({ view: [360, 677], mobile: true, storage: phoneStorage(), init: testClock(100) }, async (P) => {
    await P.until(`window._sim.core()==='bf'`, 60000, 'Betaflight');
    await P.tap('#menuFree');
    await sleep(10000); // the toasts gone
    await runIs(P, 'done');
    for (const [w, h] of [[360, 677], [412, 915], [768, 1024], [844, 390], [667, 375]]) {
      await P.resize(w, h); await sleep(500);
      // Read once the name is drawn at this size: the reason it is not in view, if it never is.
      const r = JSON.parse(await P.evaluate(`(async () => {
        const end = Date.now() + 15000;
        window._tricks._award('yawspin');
        for (;;) {
          await window.__lh.frames(1);
          const why = window.__lh.inView('#trickPop');
          if (!why || Date.now() > end) return JSON.stringify({ why, name: document.getElementById('trickPop').textContent, line: window.__lh.shown(document.getElementById('trickScore')) });
          if (!window._tricks.popBusy()) window._tricks._award('yawspin');
        }
      })()`));
      assert.deepEqual([r.why, r.line], [null, false], `${w}x${h}: ${JSON.stringify(r)}`);
      assert.ok(r.name.length > 3 && !/\d/.test(r.name), r.name);
    }
  }));
