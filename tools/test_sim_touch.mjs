// Unit tests for W6 touch sticks, deadzone/expo, and default mode.
// Node stdlib only: `node --test tools/test_sim_touch.mjs`
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PRESETS, phoneLookOverrides } from '../sim-looks.js';
import {
  TOUCH_KEY, FLIGHT_MODE_KEY, DEFAULT_TOUCH,
  normalizeTouch, loadTouch, saveTouch,
  applyDeadzone, applyExpo, shapeAxis, mapStickAxes, pointerToStick, dragStickY,
  releaseStick, throttleFromStickY,
  detectMobile, resolveAutoQuality, gpuTier, autoQualityStep, hasSavedSettings,
  loadFlightMode, saveFlightMode, defaultFlightMode, toggleAcro,
  shouldEnableTouch, shouldShowLandscape, createTouchControls,
  resolveInputSource,
} from '../sim-touch.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const simSrc = existsSync(join(root, 'sim.html')) ? readFileSync(join(root, 'sim.html'), 'utf8') : '';
const touchSrc = readFileSync(join(root, 'sim-touch.js'), 'utf8');
const feelSrc = readFileSync(join(root, 'sim-feel.js'), 'utf8');
const looksSrc = readFileSync(join(root, 'sim-looks.js'), 'utf8');

function memStore(seed) {
  const mem = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    keys: () => [...mem.keys()],
  };
}

test('new storage keys only; never writes old ryfly* keys or WebFPV', () => {
  assert.equal(TOUCH_KEY, 'quadmathSimTouch');
  assert.equal(FLIGHT_MODE_KEY, 'quadmathSimFlightMode');
  assert.ok(touchSrc.includes('setItem(TOUCH_KEY') || touchSrc.includes('setItem(TOUCH_KEY,'));
  assert.ok(touchSrc.includes('setItem(FLIGHT_MODE_KEY'));
  assert.equal(/setItem\(\s*['"]ryfly/.test(touchSrc), false);
  assert.ok(touchSrc.includes('Nothing here is copied from WebFPV')
    || touchSrc.includes('copied from WebFPV'));
  assert.ok(touchSrc.includes('Do not write old ryfly'));
});

test('mode 2 maps left throttle/yaw and right pitch/roll', () => {
  const out = mapStickAxes({ x: 0.5, y: 0.2 }, { x: -0.4, y: 0.8 }, 2);
  assert.equal(out.y, 0.5);
  assert.ok(Math.abs(out.t - 0.6) < 1e-9, 'throttle from left Y');
  assert.equal(out.r, -0.4);
  assert.equal(out.p, 0.8);
});

test('mode 1 maps left pitch/yaw and right throttle/roll', () => {
  const out = mapStickAxes({ x: 0.25, y: -0.5 }, { x: 0.7, y: 1 }, 1);
  assert.equal(out.y, 0.25);
  assert.equal(out.p, -0.5);
  assert.equal(out.r, 0.7);
  assert.equal(out.t, 1);
});

test('deadzone zeros the hole and rescales the rest', () => {
  assert.equal(applyDeadzone(0.04, 0.08), 0);
  assert.equal(applyDeadzone(-0.04, 0.08), 0);
  assert.ok(applyDeadzone(0.54, 0.08) > 0.4);
  assert.ok(applyDeadzone(1, 0.08) > 0.99);
  assert.equal(applyDeadzone(-1, 0.1), -1);
});

test('expo reduces center sensitivity and keeps full deflection', () => {
  const mid = applyExpo(0.4, 0.5);
  assert.ok(Math.abs(mid) < 0.4, 'expo should shrink mid-stick');
  assert.ok(Math.abs(applyExpo(1, 0.5) - 1) < 1e-9);
  assert.equal(applyExpo(0.3, 0), 0.3);
  const shaped = shapeAxis(0.05, { deadzone: 0.08, expo: 0.3 });
  assert.equal(shaped, 0);
});

test('pointerToStick flips screen Y and clamps to the rim', () => {
  const o = { x: 100, y: 100 };
  const up = pointerToStick(100, 50, o, 50);
  assert.ok(up.y > 0.99 && Math.abs(up.x) < 1e-9);
  const far = pointerToStick(400, 100, o, 50);
  assert.ok(Math.abs(Math.hypot(far.x, far.y) - 1) < 1e-9);
  assert.ok(far.x > 0.99);
});

test('dragStickY: the held throttle moves by the thumb\'s travel from where it is, and turns back at the end at once', () => {
  assert.equal(dragStickY(-1, 300, 300, 56), -1, 'a touch that has not moved moves nothing');
  assert.ok(Math.abs(dragStickY(-1, 300, 272, 56) + 0.5) < 1e-9, 'half a radius up: a quarter of the range');
  assert.equal(dragStickY(0.9, 300, 200, 56), 1, 'clamped at the top');
  assert.equal(dragStickY(-0.9, 200, 300, 56), -1, 'clamped at the bottom');
  // Past the top and back: per move from the last point, so down answers at once.
  let y = -1, py = 300;
  for (const to of [250, 150, 50]) { y = dragStickY(y, py, to, 56); py = to; }
  assert.equal(y, 1);
  assert.ok(Math.abs(dragStickY(y, py, py + 14, 56) - 0.75) < 1e-9);
  assert.equal(dragStickY(-1, NaN, 10, 56), -1, 'no last point: no move');
});

// A #touchLayer stand-in: two pads in a landscape phone's layout (or where
// `lefts` puts them), the touch bar (#touchBtns) everywhere else a touch can
// land, and the pointer events the layer listens for. Each event's target is
// what is under the point, as the browser's hit test gives it.
function fakeTouchRoot(vw = 812, vh = 375, size = 112, lefts = {}) {
  const on = {};
  const pad = (side, left) => {
    const knob = { style: {} };
    const el = {
      knob, getAttribute: (k) => (k === 'data-stick' ? side : null),
      getBoundingClientRect: () => ({ left, top: vh - 41 - size, right: left + size, bottom: vh - 41, width: size, height: size }),
      querySelector: () => knob, closest: (sel) => (/data-stick/.test(sel) ? el : null), setPointerCapture() {},
    };
    return el;
  };
  const pads = { L: pad('L', lefts.L != null ? lefts.L : 18), R: pad('R', lefts.R != null ? lefts.R : vw - 18 - size) };
  const bar = { closest: () => null, setPointerCapture() {} };
  const hit = (x, y) => {
    for (const el of [pads.L, pads.R]) {
      const b = el.getBoundingClientRect();
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return el;
    }
    return bar;
  };
  const root = {
    hidden: true, style: { setProperty() {} }, classList: { toggle() {} }, setAttribute() {},
    ownerDocument: { documentElement: { clientWidth: vw } },
    addEventListener(type, fn) { on[type] = fn; },
    querySelector(sel) {
      const side = /data-stick="R"/.test(sel) ? 'R' : /data-stick="L"/.test(sel) ? 'L' : null;
      if (!side) return null;
      return / i$/.test(sel) ? pads[side].knob : pads[side];
    },
  };
  const ev = (type, id, x, y) => on[type]({ pointerId: id, clientX: x, clientY: y, target: hit(x, y), cancelable: true, preventDefault() {} });
  const mid = (side) => { const b = pads[side].getBoundingClientRect(); return { x: b.left + size / 2, y: b.top + size / 2, top: b.top, bottom: b.bottom }; };
  return { root, ev, mid, vw };
}

test('createTouchControls: a first touch on the throttle stick, wherever it lands, leaves the throttle where it is; the thumb\'s travel moves it', () => {
  const f = fakeTouchRoot();
  const ctl = createTouchControls({ root: f.root, settings: { mode: 2, deadzone: 0, expo: 0 } });
  ctl.setEnabled(true);
  const L = f.mid('L'), R = f.mid('R');
  // Throttle at the bottom; a thumb lands on the stick's centre, its top, the knob's rest.
  for (const y of [L.y, L.top + 2, L.bottom - 12]) {
    f.ev('pointerdown', 1, L.x, y);
    assert.equal(ctl.read().t, 0, `a touch at y ${y} leaves the throttle at 0`);
    assert.equal(ctl.read().y, 0, 'on the stick\'s centre line: no yaw');
    f.ev('pointerup', 1, L.x, y);
  }
  // Thumb on the knob, then up 50 px: half a stick of travel is 56 px.
  f.ev('pointerdown', 2, L.x, L.bottom - 12);
  for (let i = 1; i <= 10; i++) f.ev('pointermove', 2, L.x, L.bottom - 12 - i * 5);
  assert.ok(Math.abs(ctl.read().t - 50 / 112) < 1e-9, 'up by the thumb\'s travel ' + ctl.read().t);
  f.ev('pointerup', 2, L.x, L.bottom - 62);
  assert.ok(Math.abs(ctl.read().t - 50 / 112) < 1e-9, 'held where it was left');
  // A new touch high on the stick: still where it was; then down past the bottom: 0.
  f.ev('pointerdown', 3, L.x, L.top + 4);
  assert.ok(Math.abs(ctl.read().t - 50 / 112) < 1e-9, 'a second touch does not jump either');
  f.ev('pointermove', 3, L.x, L.top + 300);
  assert.equal(ctl.read().t, 0, 'down to the bottom');
  f.ev('pointerup', 3, L.x, L.top + 300);
  // Yaw (the throttle stick's other axis) and the right stick go where the thumb is.
  f.ev('pointerdown', 4, L.x + 56, L.y);
  assert.ok(Math.abs(ctl.read().y - 1) < 1e-9, 'yaw where the thumb is');
  f.ev('pointerup', 4, L.x + 56, L.y);
  assert.equal(ctl.read().y, 0, 'yaw springs back');
  f.ev('pointerdown', 5, R.x, R.y - 56);
  assert.ok(Math.abs(ctl.read().p - 1) < 1e-9, 'pitch where the thumb is');
  f.ev('pointerup', 5, R.x, R.y - 56);
  // Mode 1: the right stick holds the throttle and drags; the left goes where the thumb is.
  const g = fakeTouchRoot();
  const m1 = createTouchControls({ root: g.root, settings: { mode: 1, deadzone: 0, expo: 0 } });
  m1.setEnabled(true);
  const R1 = g.mid('R');
  g.ev('pointerdown', 6, R1.x, R1.top + 2);
  assert.equal(m1.read().t, 0, 'mode 1: no jump on the right stick');
  // Sprung throttle (thrSpring): not held, so it goes where the thumb is.
  const h = fakeTouchRoot();
  const sp = createTouchControls({ root: h.root, settings: { mode: 2, thrSpring: true, deadzone: 0, expo: 0 } });
  sp.setEnabled(true);
  const L2 = h.mid('L');
  h.ev('pointerdown', 7, L2.x, L2.y - 56);
  assert.ok(Math.abs(sp.read().t - 1) < 1e-9, 'a sprung throttle goes where the thumb is');
});

// #425: the side was the screen half the touch landed in, so a tap on the
// touch bar between its buttons (the 8 px gap between ARM and ANGLE, the bar
// itself) took a stick: the left one's origin is far away, so yaw went to
// full right until the finger lifted. Only a touch on a stick takes one, and
// its side is the stick's own (data-stick), wherever the stick sits.
test('createTouchControls: only a touch on a stick takes it; the side is the stick\'s own, not the screen half (#425)', () => {
  for (const mode of [2, 1]) {
    const f = fakeTouchRoot();
    const ctl = createTouchControls({ root: f.root, settings: { mode, deadzone: 0, expo: 0 } });
    ctl.setEnabled(true);
    const rest = JSON.stringify(ctl.read());
    // The bar left of the middle and right of it, then a slide down onto the screen.
    for (const x of [f.vw / 2 - 40, f.vw / 2 + 40]) {
      f.ev('pointerdown', 1, x, 20);
      assert.deepEqual(ctl.state.active, { L: null, R: null }, `mode ${mode}: a touch on the bar at x ${x} takes no stick`);
      f.ev('pointermove', 1, x + 30, 120);
      assert.equal(JSON.stringify(ctl.read()), rest, `mode ${mode}: the sticks stay at rest under it`);
      f.ev('pointerup', 1, x + 30, 120);
    }
    // The right stick left of the middle (a narrow screen, big sticks): a
    // touch on it is the right stick's.
    const g = fakeTouchRoot(812, 375, 112, { R: 812 / 2 - 112 });
    const c = createTouchControls({ root: g.root, settings: { mode, deadzone: 0, expo: 0 } });
    c.setEnabled(true);
    const R = g.mid('R');
    assert.ok(R.x < 812 / 2, 'the right stick left of the middle');
    g.ev('pointerdown', 2, R.x, R.y - 56);
    assert.equal(c.state.active.R, 2, `mode ${mode}: the right stick's`);
    assert.equal(c.state.active.L, null, `mode ${mode}: not the left`);
    const s = c.read();
    if (mode === 2) {
      assert.ok(Math.abs(s.p - 1) < 1e-9, 'mode 2: up on the right stick is pitch ' + JSON.stringify(s));
      assert.equal(s.y, 0, 'mode 2: no yaw ' + JSON.stringify(s));
    } else {
      assert.equal(s.t, 0, 'mode 1: the held throttle does not jump on a first touch ' + JSON.stringify(s));
      assert.equal(s.p, 0, 'mode 1: no pitch ' + JSON.stringify(s));
    }
    g.ev('pointerup', 2, R.x, R.y - 56);
    assert.deepEqual(c.state.active, { L: null, R: null });
  }
});

test('throttle hold keeps Y; spring centers both axes', () => {
  const held = releaseStick({ x: 0.8, y: 0.4 }, { holdY: true });
  assert.equal(held.x, 0);
  assert.equal(held.y, 0.4);
  const sprung = releaseStick({ x: 0.8, y: 0.4 }, { holdY: false });
  assert.equal(sprung.x, 0);
  assert.equal(sprung.y, 0);
  assert.ok(Math.abs(throttleFromStickY(1) - 1) < 1e-9);
  assert.ok(Math.abs(throttleFromStickY(-1)) < 1e-9);
});

test('default flight mode is angle for a first visit', () => {
  const empty = memStore();
  assert.equal(hasSavedSettings(empty), false);
  assert.equal(defaultFlightMode(empty), 'angle');
  assert.equal(loadFlightMode(empty), null);
  saveFlightMode('acro', empty);
  assert.equal(defaultFlightMode(empty), 'acro');
  assert.equal(hasSavedSettings(empty), true);
  assert.equal(toggleAcro('angle'), 'acro');
  assert.equal(toggleAcro('acro'), 'angle');
  assert.equal(toggleAcro('horizon'), 'acro');
});

test('saved rates without a flight-mode key still default to angle', () => {
  const store = memStore({ ryflyRates: '{"type":"BETAFLIGHT"}' });
  assert.equal(hasSavedSettings(store), true);
  assert.equal(defaultFlightMode(store), 'angle');
});

test('auto quality is low on mobile; touch enable / landscape rules', () => {
  assert.equal(resolveAutoQuality({ mobile: true }), 'low');
  assert.equal(resolveAutoQuality({ gpuLow: true }), 'low');
  assert.equal(resolveAutoQuality({ gpuHigh: true }), 'high');
  assert.equal(resolveAutoQuality({ mobile: true, gpuHigh: true }), 'med');
  assert.equal(resolveAutoQuality({}), 'med');
  assert.equal(shouldEnableTouch({ inputChoice: 'touch' }), true);
  assert.equal(shouldEnableTouch({ inputChoice: 'keyboard', mobile: true }), false);
  // A remembered radio with none connected does not keep touch off on a phone
  // (the owner's rule: a remembered input kind must not keep a missing pad
  // active); with the radio connected it does.
  assert.equal(shouldEnableTouch({ inputChoice: 'radio', mobile: true }), true);
  assert.equal(shouldEnableTouch({ inputChoice: 'radio', mobile: false }), false);
  assert.equal(shouldEnableTouch({ inputChoice: 'radio', mobile: true, gamepadConnected: true }), false);
  assert.equal(shouldEnableTouch({ inputChoice: 'calibrate', mobile: true }), true);
  assert.equal(shouldEnableTouch({ mobile: true }), true);
  assert.equal(shouldEnableTouch({}), false);
  assert.equal(shouldEnableTouch({ inputChoice: 'touch', hasGamepad: true }), false);
  assert.equal(shouldEnableTouch({ mobile: true, gamepadConnected: true }), false);
  assert.equal(shouldEnableTouch({ mobile: true, padLive: true }), false);
  assert.equal(resolveInputSource({ hasGamepad: true, touchEnabled: true }), 'gamepad');
  assert.equal(resolveInputSource({ touchEnabled: true }), 'touch');
  assert.equal(resolveInputSource({}), 'keyboard');
  assert.equal(shouldShowLandscape({ mobile: true, width: 390, height: 844 }), true);
  assert.equal(shouldShowLandscape({ mobile: true, width: 844, height: 390 }), false);
  assert.equal(detectMobile({
    matchMedia: () => ({ matches: true }),
    ontouchstart: null,
    navigator: { maxTouchPoints: 5 },
    screen: { width: 412, height: 915 },
  }), true);
  assert.equal(detectMobile({
    matchMedia: () => ({ matches: false }),
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', maxTouchPoints: 5 },
    ontouchstart: null,
    screen: { width: 390, height: 844 },
  }), true);
});

test('3D touch throttle rests at center without changing 2D rest', () => {
  const two = createTouchControls({
    settings: { mode: 2, deadzone: 0, expo: 0, thrSpring: false },
  });
  assert.ok(two.read().t < 0.02);
  const d3 = createTouchControls({
    threeD: true,
    settings: { mode: 2, deadzone: 0, expo: 0, thrSpring: false },
  });
  assert.ok(Math.abs(d3.read().t - 0.5) < 1e-9);
});

test('createTouchControls maps multitouch-style left/right state', () => {
  const reads = [];
  const ctl = createTouchControls({
    onChange: (s) => reads.push(s),
    settings: { mode: 2, deadzone: 0, expo: 0, thrSpring: false },
  });
  ctl.setStick('L', { x: 0.2, y: 0 });
  ctl.setStick('R', { x: -0.3, y: 0.5 });
  const s = ctl.read();
  assert.ok(Math.abs(s.y - 0.2) < 1e-9);
  assert.ok(Math.abs(s.r + 0.3) < 1e-9);
  assert.ok(Math.abs(s.p - 0.5) < 1e-9);
  assert.ok(s.t > 0.45 && s.t < 0.55);
  assert.ok(reads.length >= 1);
  const sprung = createTouchControls({ settings: { mode: 2, thrSpring: true, deadzone: 0, expo: 0 } });
  sprung.setStick('L', { x: 1, y: 1 });
  sprung.setStick('L', releaseStick(sprung.state.left, { holdY: false }));
  assert.equal(sprung.read().y, 0);
  assert.equal(sprung.read().t, 0.5);
});

test('touch settings persist on the new key only', () => {
  const store = memStore();
  saveTouch({ mode: 1, size: 140, opacity: 0.4, deadzone: 0.12, expo: 0.3, thrSpring: true }, store);
  assert.deepEqual(store.keys(), [TOUCH_KEY]);
  const loaded = loadTouch(store);
  assert.equal(loaded.mode, 1);
  assert.equal(loaded.size, 140);
  assert.equal(loaded.thrSpring, true);
  assert.equal(normalizeTouch({ mode: 9, size: 10, opacity: 9 }).mode, 2);
});

test('sim.html drops the mobile gate and wires W6 touch', () => {
  assert.ok(simSrc.includes('sim-touch.js'));
  assert.equal(simSrc.includes('id="mobileGate"'), false);
  assert.equal(simSrc.includes('Desktop + controller/radio required'), false);
  assert.equal(simSrc.includes('Try anyway (tablet + gamepad)'), false);
  assert.ok(simSrc.includes('id="touchLayer"'));
  assert.ok(simSrc.includes('id="hudAcro"'));
  assert.ok(simSrc.includes('feelTouch') || simSrc.includes('onTouch'));
  assert.ok(simSrc.includes('startHeavyAssets') || simSrc.includes('_tryAssets'));
  assert.ok(simSrc.includes('user-scalable=no') || simSrc.includes('maximum-scale=1'));
  assert.ok(simSrc.includes('touch-action:none') || simSrc.includes('touch-action: none'));
  assert.ok(simSrc.includes('defaultFlightMode'));
  assert.ok(simSrc.includes('resolveAutoQuality') || simSrc.includes('isMobile'));
  assert.deepEqual(simSrc.match(/content\/guides\/[^"']*/g), ['content/guides/tiny-whoop-simulator-guide.html'], 'the one guide link in sim.html is the simulator guide');
  assert.ok(!simSrc.toLowerCase().includes('webfpv'));
});

test('first-run prompt keeps keyboard/calibrate and adds Touch', () => {
  assert.ok(feelSrc.includes("v === 'touch'") || feelSrc.includes("v==='touch'"));
  assert.ok(feelSrc.includes('feelTouch') || feelSrc.includes('id="feelTouch"'));
  assert.ok(feelSrc.includes('onTouch'));
  assert.ok(feelSrc.includes('Fly with keyboard') || feelSrc.includes('feelKeys'));
  assert.ok(feelSrc.includes('id="feelRadio"') || feelSrc.includes('feelRadio'));
  assert.ok(feelSrc.includes("v === 'radio'") || feelSrc.includes("v==='radio'"));
  assert.ok(feelSrc.includes('Touch sticks stay off while a radio is connected'));
});

test('M3 touch-only first visit skips No controller overlay and keyboard', () => {
  assert.ok(feelSrc.includes('touchy && !hasPad') || feelSrc.includes('touchy&&!hasPad'));
  assert.ok(feelSrc.includes("saveInputChoice('touch')"));
  assert.ok(feelSrc.includes('const kbBtn = touchy') || feelSrc.includes('const kbBtn=touchy'));
  assert.ok(simSrc.includes('touchFirst') || simSrc.includes('touch:touchFirst') || simSrc.includes('touch: touchFirst'));
  assert.ok(feelSrc.includes('info.mobile'), 'desktop Chrome ontouchstart must not auto-touch');
});

test('looks auto quality consults mobile and defers heavy assets', () => {
  assert.ok(looksSrc.includes('resolveAutoQuality') || looksSrc.includes('isMobile') || looksSrc.includes('mobile'));
  assert.ok(looksSrc.includes('afterFirstFrame'));
});

test('phone Medium caps pixel ratio at 1 and shadows at 512', () => {
  const phone = phoneLookOverrides(true, PRESETS.med, 3);
  assert.equal(phone.pixelRatio, 1);
  assert.equal(phone.pixelRatioCap, 1);
  assert.equal(phone.shadowMapSize, 512);
  const desk = phoneLookOverrides(false, PRESETS.med, 2);
  assert.equal(desk.pixelRatio, 1.25);
  assert.equal(desk.shadowMapSize, 1024);
  const highPhone = phoneLookOverrides(true, PRESETS.high, 3);
  assert.equal(highPhone.pixelRatio, 1);
  assert.equal(highPhone.shadowMapSize, 512);
  assert.ok(simSrc.includes('bootMapHint') && simSrc.includes('PCFShadowMap'));
  assert.ok(simSrc.includes('mergeStaticArt'));
});

test('sim.html gamepad path does not fall through to touch', () => {
  assert.ok(simSrc.includes('if(gpConnected)'));
  assert.ok(simSrc.includes('empty Chrome polls') || simSrc.includes('empty polls'));
  assert.ok(simSrc.includes('hasGamepad:gpConnected') || simSrc.includes('hasGamepad: gpConnected'));
  assert.ok(simSrc.includes('RADIO CONNECTED — TOUCH OFF') || simSrc.includes('enableTouchLayer(false)'));
  assert.ok(simSrc.includes('pickGamepad()'));
  assert.ok(simSrc.includes('loadRadioProfile'));
  assert.ok(simSrc.includes('applyAxisMap'));
  assert.ok(simSrc.includes('body.calibrating'));
});

test('landscape phone menu scrolls and ACRO sits above the sticks', () => {
  assert.match(simSrc, /\.menu-card\{[^}]*overflow-y:\s*auto/);
  assert.match(simSrc, /\.menu-card\{[^}]*max-height:\s*calc\(100dvh/);
  assert.match(simSrc, /#startMenu\{[^}]*safe-area-inset-top/);
  assert.match(simSrc, /#startMenu\{[^}]*overflow:\s*auto/);
  assert.match(simSrc, /@media \(max-height:430px\)/);
  assert.match(simSrc, /body\.touch-on #feelHud\{[^}]*z-index:\s*20/);
  assert.match(simSrc, /body\.touch-on #feelHud\{[^}]*top:\s*max\(52px/);
  assert.match(simSrc, /#hudAcro,#hud3d\{[^}]*z-index:\s*21/);
  assert.match(simSrc, /body\.touch-on #hudAcro\{order:-2/);
  assert.match(simSrc, /#touchLayer \.vstick\.right\{right:max\(/);
  assert.match(simSrc, /#osdLap\{top:84px;left:16px/);
  assert.match(simSrc, /body\.touch-on #osdLap\{max-width:46vw/);
  // A tap on the HUD (#feelHud, #osdLap, #gear, the touch bar) is no stick
  // touch: only a press on a [data-stick] takes one (the events test above,
  // #425), not the screen half.
  assert.ok(touchSrc.includes("closest('[data-stick]')"));
  assert.deepEqual(simSrc.match(/content\/guides\/[^"']*/g), ['content/guides/tiny-whoop-simulator-guide.html'], 'the one guide link in sim.html is the simulator guide');
});

test('existing localStorage keys stay in sim.html', () => {
  const keys = [
    'ryflyRates', 'ryflyRatesType', 'ryflyDroneType', 'ryflyCamCustom',
    'ryflyAxisMap_', 'ryflyRadioPreset_', 'ryflyGamepadId', 'ryflyMusicVol', 'ryflyMusicOn',
    'quadmath_bestLap_', 'quadmath_bestRun_', 'ghostStorageKey(',
    'quadmath_pilotName',
  ];
  const src = simSrc + '\n' + touchSrc;
  for (const k of keys) {
    assert.ok(src.includes(k), `sim lost key ${k}`);
  }
});

test('gpuTier classifies renderer strings; auto tier per device', () => {
  const cases = [
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'high', 'med'],
    ['Apple GPU', 'high', 'med'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low', 'low'],
    ['ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)', 'low', 'low'],
    ['Intel Iris Xe', 'med', 'med'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'med', 'med'],
    ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)', 'med', 'med'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high', 'med'],
    ['ANGLE (AMD, AMD Radeon RX 6800 XT Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high', 'med'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'low', 'low'],
    ['llvmpipe (LLVM 15.0.7, 256 bits)', 'low', 'low'],
    ['Adreno (TM) 650', 'med', 'med'],
    ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 'med', 'med'],
    ['Adreno (TM) 506', 'low', 'low'],
    ['Mali-G52 MC2', 'low', 'low'],
    ['Mali-G710 MC10', 'med', 'med'],
  ];
  for (const [s, tier, phone] of cases) {
    assert.equal(gpuTier(s), tier, s);
    assert.equal(resolveAutoQuality({ gpu: gpuTier(s) }), tier, 'desktop ' + s);
    assert.equal(resolveAutoQuality({ gpu: gpuTier(s), mobile: true }), phone, 'phone ' + s);
  }
  assert.equal(gpuTier(''), null);
  assert.equal(resolveAutoQuality({ gpu: null }), 'med');
  assert.equal(resolveAutoQuality({ gpu: null, mobile: true }), 'low');
});

function runAuto(level, frames, st) {
  const s = st || {};
  let out = level;
  for (const dt of frames) {
    const d = autoQualityStep(s, dt, out);
    if (d) out = d;
  }
  return out;
}
const rep = (pat, n) => Array.from({ length: n }, (_, i) => pat[i % pat.length]);

test('auto downgrade: steady caps keep med, real jank steps down', () => {
  // Steady 60 fps: never downgrades.
  assert.equal(runAuto('high', rep([16.7], 1200)), 'high');
  // 30 fps vsync cap (iOS Low Power): high may drop to med, never to low.
  assert.equal(runAuto('high', rep([33.3, 33.4, 33.2], 600)), 'med');
  assert.equal(runAuto('med', rep([33.3, 33.4, 33.2], 1200)), 'med');
  // 50 Hz panel: med holds.
  assert.equal(runAuto('med', rep([20], 1500)), 'med');
  // GPU-bound ~45 fps on 60 Hz: missed vsyncs alternate 16.7/33.3 -> steps down.
  assert.equal(runAuto('med', rep([16.7, 16.7, 33.3], 600)), 'low');
  assert.equal(runAuto('high', rep([16.7, 16.7, 33.3], 300)), 'med');
  // Below 24 fps even when steady: low.
  assert.equal(runAuto('med', rep([50], 300)), 'low');
  // Needs ~3 s sustained; brief jank or stalls (>250 ms) are ignored.
  assert.equal(runAuto('med', rep([16.7, 33.3], 60).concat(rep([16.7], 600))), 'med');
  assert.equal(runAuto('med', rep([16.7, 400], 400)), 'med');
  // Low is the floor.
  assert.equal(runAuto('low', rep([16.7, 33.3], 1000)), 'low');
});

test('auto keeps its downgraded level across setQuality / map switches', () => {
  const looksSrc = readFileSync(join(root, 'sim-looks.js'), 'utf8');
  assert.match(looksSrc, /\? autoCap \|\| resolveAutoQuality\(/);
  assert.match(looksSrc, /if \(down\) \{ autoCap = down; setQuality\('auto', true\); \}/);
  assert.doesNotMatch(looksSrc, /fps\._dt/);
  const simSrc = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.doesNotMatch(simSrc, /setQuality\(looks\.choice\)/);
});
