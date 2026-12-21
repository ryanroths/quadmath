// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The slide disarm's page rules (ramp-contract.md, Ryan 2026-12-01), run on
// the page's own functions (cut from sim.html and sim-feel.js) over stubs:
// - on a slide: the core's ramp flag (4, with 2) on a map whose ramps are
//   all slides, or a CONTACT event naming a slide's ramp; latched 300 ms of
//   sim time; bf core only; the flag counts only while the quad moves
//   (0.1 m/s or 1 rad/s, Ryan 2026-12-04: a hull resting on a crest's edge
//   sets it), a CONTACT moving or not;
// - Betaflight disarmed on a slide (a dead slide; its own arm state, not
//   the page's intent; not a turtle): a crash contact ends no drill and
//   banks no combo (the bounce stays); no stuck read; no turtle or respawn
//   prompt;
// - Easy mode: the saved arm switch's rising edge arms at once mid-slide
//   (tryArm fromAuto, no hold, no throttle raise), and only mid-slide;
// - a Betaflight reboot (bfRatesWatch's Tune load, bfWorldWatch's collider
//   resend, a disarmed Tune edit flushing kept ones) waits until the quad is
//   off the slide and still; a dead touch sets that hold at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coreRampOf, CORE_RAMP_ID0 } from '../sim-core-adapter.js';
import { stepStuck, bodyUpZ, stepStuckHold, shouldToastFlip, flipHintText } from '../sim-feel.js';
import { stepEasyArm, isLanded } from '../sim-3d.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const feelSrc = readFileSync(join(root, 'sim-feel.js'), 'utf8').replace(/\r\n/g, '\n');

function extract(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name}() not found`);
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`${name}: no end`);
}
const slideBlock = html.slice(html.indexOf('// ---------- Slides: a dead slide'), html.indexOf('// What an impact does to the page'));
assert.ok(slideBlock.length > 500, 'the slide block');
const PAGE_FNS = ['hitEffects', 'onCoreEvent', 'stepStuckState', 'tickEasyArmSwitch', 'bfRatesWatch', 'bfWorldWatch', 'bfPendAfter'];

// The page's scope, stubbed: env holds every name the cut functions read or
// write (sloppy `with`, so their assignments land on env).
function page(over = {}) {
  const calls = [];
  const spy = (name, ret) => (...a) => { calls.push([name, ...a]); return ret; };
  const env = {
    core: { kind: 'bf', respawn: spy('respawn'), setMode: spy('setMode') },
    mapRamps: [{ f: 'SLIDE', part: 'bed1', slide: true }, { f: 'TUBE', part: 'floor1', slide: true }],
    simClockMs: 10000,
    armed: false,
    // A quad on a slide moves: 1.5 m/s down the bed (the tests that need it still say so).
    cs: { velocity: { x: 1.5, y: 0, z: 0 }, omega: { x: 0, y: 0, z: 0 }, contactFlags: 0, quaternion: { x: 0, y: 0, z: 0, w: 1 }, clearance: 0, twr: 0, airborne: false, position: {} },
    coreRampOf,
    WS: 3.5,
    // hitEffects
    easyCrashAt: -Infinity, camShake: 0, bounce: spy('bounce'),
    coach: { isActive: () => false, noteCrash: spy('coach.noteCrash') },
    tricks: { noteCrash: spy('tricks.noteCrash') },
    simAudio: { contact: spy('audio') }, bfPortal: spy('portal'),
    // stepStuckState
    stuckState: {}, stepStuck, bodyUpZ, threeD: false, turtleFailed: false, turtleRetryWait: false, stick: { r: 0, p: 0 },
    // tickEasyArmSwitch
    gpConnected: true, radioSwitches: { arm: { ch: 5 } }, sw: 0, armSwitchValue: null,
    easySwPrev: null, easySwOff: false, tryArm: spy('tryArm', true), jsTurtle: null,
    coreDisarm: spy('coreDisarm'), noteTrickDisarm: () => {}, toast: spy('toast'), syncTouchModeBtn: () => {},
    // bfRatesWatch / bfWorldWatch
    bfCoreRec: { core: 1, worldSigSent: 'old' }, bfCore: 1, bfOf: null,
    bfPendingHere: () => true, bfApplyPending: spy('bfApplyPending'), bfWantDiff: () => 'd', bfApplyRates: spy('bfApplyRates'),
    bfWorldCheckAt: -1e9, bfInputWatch: () => {}, bfWorldSig: () => 'new', bfWorld: () => ({}), flightMode: 'angle',
    // bfPendAfter
    bfTunePending: [], bfPend: spy('bfPend'),
    calls,
    ...over,
  };
  // armed: Betaflight's own (cs.armed). intent: the page's arm with
  // Betaflight not armed (a runaway-takeoff disarm, the switch still on).
  // coreArmed is either, as on the page.
  env.coreArmed = () => env.armed || !!env.intent;
  Object.defineProperty(env.cs, 'armed', { get: () => env.armed, enumerable: true });
  env.armSwitchValue = () => env.sw;
  env.bfOf = () => env.bfCoreRec;
  const body = `let slideSeenAt=-Infinity, slideHold=false;\n${slideBlock}\n${PAGE_FNS.map((n) => extract(html, n)).join('\n')}
    return { noteSlideFlags, noteSlideContact, slideOn, slideDead, slideHoldOn, slideStill, mapSlidesOnly, ${PAGE_FNS.join(', ')},
      get seenAt() { return slideSeenAt; }, get hold() { return slideHold; } };`;
  const api = new Function('env', `with (env) { ${body} }`)(env);
  return { env, api, calls, did: (name) => calls.filter((c) => c[0] === name).length };
}

test('on a slide: the ramp flag on a slides-only map, or an event naming a slide\'s ramp; latched 300 ms', () => {
  const { env, api } = page();
  assert.equal(api.slideOn(), false);
  api.noteSlideFlags(2);
  assert.equal(api.slideOn(), false, 'a box is not a slide');
  api.noteSlideFlags(6);
  assert.equal(api.slideOn(), true, 'a ramp (4 with 2)');
  env.simClockMs += 300;
  assert.equal(api.slideOn(), true, 'still latched at 300 ms');
  env.simClockMs += 1;
  assert.equal(api.slideOn(), false, 'off it after 300 ms with no touch');
  api.noteSlideContact(CORE_RAMP_ID0 + 1);
  assert.equal(api.slideOn(), true, 'a CONTACT naming the tube');
  env.simClockMs += 301;
  api.noteSlideContact(7);
  assert.equal(api.slideOn(), false, 'a box id');
  api.noteSlideContact(CORE_RAMP_ID0 + 2);
  assert.equal(api.slideOn(), false, 'past the map\'s ramps');
  // A map with a ramp that is not a slide: the flag says nothing, the id does.
  const mixed = page({ mapRamps: [{ part: 'ramp', slide: false }, { part: 'bed', slide: true }] });
  mixed.api.noteSlideFlags(6);
  assert.equal(mixed.api.slideOn(), false);
  mixed.api.noteSlideContact(CORE_RAMP_ID0);
  assert.equal(mixed.api.slideOn(), false, 'the non-slide ramp');
  mixed.api.noteSlideContact(CORE_RAMP_ID0 + 1);
  assert.equal(mixed.api.slideOn(), true);
  // The js core has no ramps; a map with none has no slides.
  const js = page({ core: { kind: 'js' } });
  js.api.noteSlideFlags(6); js.api.noteSlideContact(CORE_RAMP_ID0);
  assert.equal(js.api.slideOn(), false);
  const none = page({ mapRamps: [] });
  none.api.noteSlideFlags(6);
  assert.equal(none.api.slideOn(), false);
});

test('the ramp flag counts only while the quad moves; a CONTACT naming a ramp, moving or not', () => {
  const at = (p, v, w = [0, 0, 0]) => { p.env.cs.velocity = { x: v[0], y: v[1], z: v[2] }; p.env.cs.omega = { x: w[0], y: w[1], z: w[2] }; };
  // Still on a ramp's edge (an Air65 parked on the deck before a crest): flags 6, not on a slide.
  const p = page(); at(p, [0, 0, 0]);
  p.api.noteSlideFlags(6);
  assert.equal(p.api.slideOn(), false, 'still: the flag says nothing');
  assert.equal(p.api.slideDead(), false);
  assert.equal(p.api.hold, false, 'no reboot hold');
  // The line: 0.1 m/s or 1 rad/s is moving, on the length of the vector (not an axis).
  const line = [[[0.099, 0, 0], [0, 0, 0], false], [[0.1, 0, 0], [0, 0, 0], true], [[0, 0, 0], [0, 0.99, 0], false], [[0, 0, 0], [0, 0, 1], true],
    [[0.06, 0.06, 0.06], [0, 0, 0], true], [[0, 0, 0], [0.6, 0.6, 0.6], true], [[0.07, 0, 0.07], [0.7, 0.7, 0], false], [[0.07, 0, 0.08], [0, 0, 0], true]];   // each line on its own: 0.099 and 0.99 together are still
  for (const [v, w, on] of line) {
    const q = page(); at(q, v, w); q.api.noteSlideFlags(6);
    assert.equal(q.api.slideOn(), on, `v ${v} w ${w}`);
    assert.equal(q.api.slideStill(), !on);
  }
  // Parked after sliding in: latched while moving, off 300 ms after it stops, and stays off
  // through 2 s of flags 6 at 60 Hz; the hold set by the dead touch goes once still.
  const r = page();
  for (let t = 0; t < 30; t++) { r.api.noteSlideFlags(6); r.env.simClockMs += 16; }
  assert.equal(r.api.slideDead(), true, 'sliding in, dead');
  assert.equal(r.api.hold, true);
  at(r, [0, 0, 0]);
  const stopAt = r.env.simClockMs;
  let lastOn = null;
  for (let t = 0; t < 125; t++) { r.env.simClockMs += 16; r.api.noteSlideFlags(6); if (r.api.slideOn()) lastOn = r.env.simClockMs; }
  assert.ok(lastOn !== null && lastOn - stopAt <= 300, 'the latch runs out 300 ms after the last moving frame');
  assert.equal(r.api.slideOn(), false, 'parked: off the slide');
  assert.equal(r.api.slideHoldOn(), false, 'parked and still: the reboot hold goes');
  r.env.bfWorldCheckAt = -1e9; r.api.bfWorldWatch(0);
  assert.equal(r.did('bfApplyPending'), 1, 'a Tune change loads');
  r.env.sw = 0; r.api.tickEasyArmSwitch({}); r.env.sw = 1; r.api.tickEasyArmSwitch({});
  assert.equal(r.did('tryArm'), 0, 'parked: the Easy switch does not arm at once');
  // A CONTACT naming a ramp latches still: a touchdown on a slide (300 ms, then the flag alone says nothing).
  const c = page(); at(c, [0, 0, 0]);
  c.api.noteSlideContact(CORE_RAMP_ID0);
  assert.equal(c.api.slideOn(), true, 'a ramp CONTACT, still');
  assert.equal(c.api.hold, true);
  for (let t = 0; t < 30; t++) { c.env.simClockMs += 16; c.api.noteSlideFlags(6); }
  assert.equal(c.api.slideOn(), false, '480 ms on, flags 6, still: off');
  // Armed and still on a ramp: off the slide too (the armed clear of the hold unchanged).
  const a = page({ armed: true }); at(a, [0, 0, 0]); a.api.noteSlideFlags(6);
  assert.equal(a.api.slideOn(), false);
  // The js core: unchanged, moving or not.
  const js = page({ core: { kind: 'js' } }); js.api.noteSlideFlags(6);
  assert.equal(js.api.slideOn(), false);
});

test('a dead slide\'s crash contact ends no drill and banks no combo; armed, it does', () => {
  // The event itself names the ramp: suppressed even with the latch cold.
  const p = page();
  p.api.onCoreEvent({ kind: 'contact', box: CORE_RAMP_ID0, impactMs: 1.2, crashed: true });
  assert.equal(p.did('tricks.noteCrash'), 0, 'no combo banked');
  assert.equal(p.did('bounce'), 1, 'the bounce stays');
  assert.equal(p.did('audio'), 1, 'the thud stays');
  // A box knock while still on the slide (a leg, the deck edge): the same.
  p.api.onCoreEvent({ kind: 'contact', box: 12, impactMs: 1, crashed: true });
  assert.equal(p.did('tricks.noteCrash'), 0);
  const coachOn = page({ coach: null });
  coachOn.env.coach = { isActive: () => true, noteCrash: (...a) => coachOn.calls.push(['coach.noteCrash', ...a]) };
  coachOn.api.noteSlideFlags(6);
  coachOn.api.hitEffects(true, 5);
  assert.equal(coachOn.did('coach.noteCrash'), 0, 'no drill ended');
  // Armed on the slide (re-armed): a crash is a crash.
  const armed = page({ armed: true });
  armed.api.onCoreEvent({ kind: 'contact', box: CORE_RAMP_ID0, impactMs: 1, crashed: true });
  assert.equal(armed.did('tricks.noteCrash'), 1);
  assert.equal(armed.env.easyCrashAt, armed.env.simClockMs);
  // Betaflight disarmed itself (runaway takeoff after a tilted re-arm) with
  // the switch still on: the page's intent is armed, the quad is dead.
  const self = page({ intent: true });
  self.api.onCoreEvent({ kind: 'contact', box: CORE_RAMP_ID0, impactMs: 1, crashed: true });
  assert.equal(self.did('tricks.noteCrash'), 0, 'dead on Betaflight\'s own state, not the intent');
  assert.equal(self.api.slideDead(), true);
  assert.equal(self.api.hold, true, 'a dead touch holds the reboot on Betaflight\'s own disarm, not the intent');
  // A turtle on the slide is not a dead slide.
  const turtle = page();
  turtle.env.core.turtlePhase = 'flip';
  turtle.api.onCoreEvent({ kind: 'contact', box: CORE_RAMP_ID0, impactMs: 1, crashed: true });
  assert.equal(turtle.did('tricks.noteCrash'), 1, 'a turtle');
  // Disarmed off any slide: as before.
  const off = page();
  off.api.onCoreEvent({ kind: 'contact', box: 3, impactMs: 1, crashed: true });
  assert.equal(off.did('tricks.noteCrash'), 1);
});

test('a dead slide reads no stuck; off the slide the same pose does', () => {
  // Slow on the 34-degree entry, leaning on a ramp (flags 6), motors off.
  const lean = 34 * Math.PI / 180;
  const pose = { quaternion: { x: Math.sin(lean / 2), y: 0, z: 0, w: Math.cos(lean / 2) }, velocity: { x: 0.1, y: 0, z: 0 }, omega: { x: 0, y: 0, z: 0 }, clearance: 0.01, contactFlags: 6, twr: 0 };
  const run = (p) => { for (let i = 0; i < 40; i++) { p.api.noteSlideFlags(p.env.cs.contactFlags); p.api.stepStuckState(0.05); p.env.simClockMs += 50; } return p.env.stuckState; };
  const on = page(); Object.assign(on.env.cs, pose);
  assert.ok(!run(on).stuck, 'disarmed on the slide: not stuck');
  // The same pose against a box (flags 2: no slide): stuck, as before.
  const box = page(); Object.assign(box.env.cs, pose, { contactFlags: 2 });
  assert.equal(run(box).stuck, true, 'propped on a box: stuck after 1 s');
});

test('no turtle prompt, no respawn hint on a dead slide (sim-feel noteFlip)', () => {
  const src = extract(feelSrc, 'noteFlip');
  const make = () => {
    const toasts = [];
    const fn = new Function('stepStuckHold', 'shouldToastFlip', 'flipHintText', 'toast',
      `let stuckHoldS = 0, flippedToastAt = -1e9;\n${src}\nreturn noteFlip;`)(stepStuckHold, shouldToastFlip, flipHintText, (t) => toasts.push(t));
    return { fn, toasts };
  };
  const flipped = { upZ: -1, clearanceM: 0.01, contact: true, speed: 0, omega: 0, dt: 0.1, armed: false, core: 'bf', easy: false, stuck: null };
  const a = make();
  for (let i = 0; i < 40; i++) a.fn({ ...flipped, slide: true });
  assert.equal(a.toasts.length, 0, 'upside down and still on a slide: nothing');
  const b = make();
  for (let i = 0; i < 40; i++) b.fn(flipped);
  assert.equal(b.toasts.length, 1, 'off a slide: the flip hint, with the respawn');
  assert.match(b.toasts[0], /RESPAWN/);
  // Easy mode's stuck read (the page's): the same.
  const c = make();
  for (let i = 0; i < 40; i++) c.fn({ ...flipped, upZ: 0.8, easy: true, stuck: true, stuckS: 2, slide: true });
  assert.equal(c.toasts.length, 0);
  // The page passes it.
  assert.ok(html.includes('slide:slideDead(),flipAux:'), 'sim.html noteFlip payload');
});

test('Easy mode: mid-slide the arm switch\'s rising edge arms at once, and only mid-slide', () => {
  const p = page();
  const poll = (v) => { p.env.sw = v; p.api.tickEasyArmSwitch({}); };
  p.api.noteSlideFlags(6);
  poll(0);
  assert.equal(p.did('tryArm'), 0, 'the first read is not an edge');
  p.env.easyCrashAt = p.env.simClockMs - 500;   // a fresh armed crash, then the switch went off
  poll(1);
  assert.equal(p.did('tryArm'), 1, 'off to on mid-slide: armed');
  assert.deepEqual(p.calls.find((c) => c[0] === 'tryArm')[1], { fromAuto: true }, 'no throttle-low check, no hold');
  assert.equal(p.env.easyCrashAt, -Infinity, 'the rising edge clears the crash latch: no landed-and-crashed disarm');
  poll(1);
  assert.equal(p.did('tryArm'), 1, 'held on: once');
  // The pilot's whole sequence: armed, switched off (the hold set, a
  // disarm), a dead slide, switched on. The page's tryArm refuses while the
  // hold is set: the edge clears it first.
  const t = page({ armed: true }); t.api.noteSlideFlags(6);
  t.env.tryArm = (o) => { t.calls.push(['tryArm', o, t.env.easySwOff]); return !t.env.easySwOff; };
  t.env.sw = 1; t.api.tickEasyArmSwitch({});
  t.env.sw = 0; t.api.tickEasyArmSwitch({});
  assert.equal(t.env.easySwOff, true);
  assert.equal(t.did('coreDisarm'), 1);
  t.env.armed = false; t.api.noteSlideFlags(6);   // Betaflight disarmed, still on the slide
  t.env.sw = 1; t.api.tickEasyArmSwitch({});
  assert.deepEqual(t.calls.find((c) => c[0] === 'tryArm').slice(1), [{ fromAuto: true }, false], 'the hold is cleared before the arm');
  assert.equal(t.env.easySwOff, false);
  // Off a slide: the switch only clears its hold, as before (Easy arms on the throttle).
  const q = page();
  q.env.sw = 0; q.api.tickEasyArmSwitch({});
  assert.equal(q.env.easySwOff, false);
  q.env.easySwOff = true;
  q.env.easyCrashAt = q.env.simClockMs;
  q.env.sw = 1; q.api.tickEasyArmSwitch({});
  assert.equal(q.did('tryArm'), 0);
  assert.equal(q.env.easySwOff, false, 'its hold cleared');
  assert.equal(q.env.easyCrashAt, q.env.simClockMs, 'the crash latch kept off a slide');
  // A null previous (a device change) is never an edge, even mid-slide.
  const r = page(); r.api.noteSlideFlags(6);
  r.env.sw = 1; r.api.tickEasyArmSwitch({});
  assert.equal(r.did('tryArm'), 0);
  // Armed mid-slide: no second arm; switched off, it disarms as before.
  const s = page({ armed: true }); s.api.noteSlideFlags(6);
  s.env.sw = 0; s.api.tickEasyArmSwitch({});
  s.env.sw = 1; s.api.tickEasyArmSwitch({});
  assert.equal(s.did('tryArm'), 0);
  s.env.sw = 0; s.api.tickEasyArmSwitch({});
  assert.equal(s.did('coreDisarm'), 1);
});

test('Easy mode never disarms an armed quad that is moving on a slide, however slow; still for 0.5 s, on it or off it, it does', () => {
  const rig = (v) => {
    const p = page({ easyArmState: { lowS: 1, downS: 0, raised: true }, stick: { t: 0, r: 0, p: 0 }, autoArmOn: true, armGate: false, padLive: true, kbFromRest: false, kbThrottle: 0 });
    Object.assign(p.env, { armed: true, stepEasyArm, isLanded, EASY_TURTLE_UP_Z: 0.5, EASY_CRASH_MEMORY_MS: 3000, stuckNow: () => false, stuckTipped: () => false, stickInputKind: () => 'radio' });
    p.env.core.turtlePhase = null;
    p.env.cs.velocity = { x: v, y: 0, z: 0 };
    let state = {}, why = null;
    p.env.stepEasyArm = (st, smp) => { const out = stepEasyArm(st, smp); if (out.disarm && !why) why = out.reason; state = out.state; return { ...out, arm: false, disarm: false }; };
    // Past the arm's own decision nothing of the page runs here.
    const src = extract(html, 'tickEasyArm'), cut = src.indexOf('  easyArmState=out.state;');
    assert.ok(cut > 0, 'tickEasyArm keeps the state it stepped');
    const tick = new Function('env', 'api', `with (env) { const slideOn = api.slideOn, SLIDE_STILL_MS = ${+/SLIDE_STILL_MS=([\d.]+)/.exec(html)[1]}; ${src.slice(0, cut)}  easyArmState=out.state;\n} return tickEasyArm; }`)(p.env, p.api);
    const fly = (ms, flags) => { for (let t = 0; t < ms; t += 4) { p.env.simClockMs += 4; p.api.noteSlideFlags(flags); tick(0.004); } };
    return { ...p, fly, why: () => why, state: () => state };
  };
  // 0.3 m/s is slow enough to read as landed: on the bed it is mid-slide.
  let r = rig(0.3); r.fly(3000, 6);
  assert.equal(r.why(), null, 'three seconds at 0.3 m/s on the bed');
  assert.equal(r.state().downS, 0, 'nor counts toward it');
  // The slide left behind: the 0.5 s starts there, past the slide's 300 ms.
  r.fly(700, 2); assert.equal(r.why(), null);
  r.fly(200, 2); assert.equal(r.why(), 'landed');
  r = rig(0.3); r.fly(600, 2);
  assert.equal(r.why(), 'landed', 'the same speed on the floor');
  r = rig(0); r.fly(600, 6);
  assert.equal(r.why(), 'landed', 'sitting still on the bed: at rest');
  // Wedged against it, armed: its PIDs buzz at 1.3 rad/s (sim-feel.js), which
  // keeps the slide's latch up. Going nowhere, it is still let go.
  r = rig(0.02); r.env.cs.omega = { x: 1.3, y: 0, z: 0 }; r.fly(600, 6);
  assert.equal(r.api.slideOn(), true); assert.equal(r.why(), 'landed', 'wedged and buzzing');
});

test('a Tune load or a collider resend waits until the quad is off the slide and still', () => {
  const p = page();
  const watch = () => { p.env.bfWorldCheckAt = -1e9; p.api.bfWorldWatch(0); };
  p.api.noteSlideFlags(6);
  watch();
  assert.equal(p.did('bfApplyPending'), 0, 'mid-slide: no Tune load');
  assert.equal(p.did('respawn'), 0, 'mid-slide: no resend');
  // Off the end of the slide, still moving.
  p.env.simClockMs += 400;
  p.env.cs.velocity = { x: 1.3, y: 0, z: 0 };
  watch();
  assert.equal(p.did('bfApplyPending') + p.did('respawn'), 0, 'off the slide, moving: held');
  assert.equal(p.api.hold, true);
  // Still: both go.
  p.env.cs.velocity = { x: 0.05, y: 0, z: 0 };
  p.env.cs.omega = { x: 0.3, y: 0, z: 0 };
  watch();
  assert.equal(p.did('bfApplyPending'), 1);
  assert.equal(p.did('respawn'), 1);
  assert.equal(p.api.hold, false);
  // Never on a slide: as before.
  const q = page({ mapRamps: [] });
  q.env.bfWorldCheckAt = -1e9; q.api.bfWorldWatch(0);
  assert.equal(q.did('bfApplyPending'), 1);
  assert.equal(q.did('respawn'), 1);
  // Armed: the watch waits for the disarm whatever the slide (as before).
  const r = page({ armed: true });
  r.env.bfWorldCheckAt = -1e9; r.api.bfWorldWatch(0);
  assert.equal(r.did('bfApplyPending') + r.did('respawn'), 0);
  // A dead touch sets the hold at once: the 2 Hz watch may first look after
  // the latch has gone cold, the quad still skidding off the end of the bed.
  const late = page(); late.api.noteSlideFlags(6);
  assert.equal(late.api.hold, true, 'a dead touch: held at once');
  late.env.simClockMs += 400;
  late.env.cs.velocity = { x: 3, y: 0, z: 0 };
  late.env.bfWorldCheckAt = -1e9; late.api.bfWorldWatch(0);
  assert.equal(late.did('bfApplyPending') + late.did('respawn'), 0, 'first look after the latch, still moving: held');
  // The same by a CONTACT event.
  const ev = page(); ev.api.noteSlideContact(CORE_RAMP_ID0);
  assert.equal(ev.api.hold, true);
  // An armed touch sets none (a slide flown over armed); the watch's own
  // look sets it if the quad is dead there by then.
  const flown = page({ armed: true }); flown.api.noteSlideFlags(6);
  assert.equal(flown.api.hold, false);
  // Flown onto the slide armed, disarmed near its end: a dead touch inside
  // the latch the armed touches started holds at once too.
  flown.env.armed = false; flown.env.simClockMs += 250; flown.api.noteSlideFlags(6);
  assert.equal(flown.api.hold, true, 'a disarm late in a latch an armed touch started: held at once');
  flown.env.simClockMs += 400; flown.env.cs.velocity = { x: 3, y: 0, z: 0 };
  flown.env.bfWorldCheckAt = -1e9; flown.api.bfWorldWatch(0);
  assert.equal(flown.did('bfApplyPending') + flown.did('respawn'), 0, 'first look after the latch, still moving: held');
  // Re-armed (rule 1) and flown away: that dead slide is over, the hold
  // goes at the next frame; a later disarm far from any slide is not held.
  flown.env.armed = true; flown.api.noteSlideFlags(0);
  assert.equal(flown.api.hold, false, 'armed again: no hold');
  flown.env.armed = false; flown.env.simClockMs += 5000;
  assert.equal(flown.api.slideHoldOn(), false, 'disarmed later, off any slide, moving: not held');
});

test('a Tune edit made disarmed mid-slide is kept and waits (bfPendAfter)', () => {
  const op = { k: 'rates', edit: (s) => s };
  // Mid-slide with changes kept from armed flight: kept, not loaded.
  const p = page(); p.api.noteSlideFlags(6);
  assert.equal(p.api.bfPendAfter(op), false, 'the caller reads false, as on the armed path');
  assert.equal(p.did('bfPend'), 1);
  assert.deepEqual(p.calls.find((c) => c[0] === 'bfPend').slice(1), [op, true], 'the edit itself, kept for the slide (its own toast)');
  assert.deepEqual(p.env.bfTunePending, [], 'queued only by bfPend (which pushes), not pushed here too');
  assert.equal(p.did('bfApplyPending'), 0, 'no reboot mid-slide');
  // Off the slide and still: as before, after the kept ones, all now.
  const q = page(); q.env.cs.velocity = { x: 0, y: 0, z: 0 };
  q.api.bfPendAfter(op);
  assert.equal(q.did('bfApplyPending'), 1);
  assert.equal(q.did('bfPend'), 0);
  assert.deepEqual(q.env.bfTunePending, [op]);
  // Held after the slide until still (the same hold as the watches).
  const s = page(); s.api.noteSlideFlags(6);
  s.env.simClockMs += 400; s.env.cs.velocity = { x: 1, y: 0, z: 0 };
  s.api.bfPendAfter(op);
  assert.equal(s.did('bfApplyPending'), 0, 'off the slide, moving: kept');
  // Nothing kept, mid-slide: kept all the same (a load would stop the slide).
  const r = page({ bfPendingHere: () => false }); r.api.noteSlideFlags(6);
  assert.equal(r.api.bfPendAfter(op), false);
  assert.equal(r.did('bfPend'), 1);
  // Nothing kept, off any slide: null, the caller loads it, as before.
  const n = page({ bfPendingHere: () => false });
  assert.equal(n.api.bfPendAfter(op), null);
  assert.equal(n.did('bfPend') + n.did('bfApplyPending'), 0);
  // bfPend's words: the landing for an armed edit, the slide for this one.
  const pend = extract(html, 'bfPend');
  assert.ok(pend.includes("' APPLIES OFF THE SLIDE':' APPLIES WHEN YOU LAND'"), 'two toasts');
  assert.ok(extract(html, 'bfPendAfter').includes('if(slideHoldOn()){bfPend(op,true);return false;}\n  if(!bfPendingHere())return null;'), 'the slide first');
});

test('the page wiring around the rules', () => {
  // The latch is fed every frame and by every contact; a respawn clears it.
  assert.ok(extract(html, 'syncStateFromCore').includes('noteSlideFlags(cs.contactFlags);'));
  assert.ok(extract(html, 'onCoreEvent').includes('noteSlideContact(ev.box);'));
  assert.ok(html.includes("if(core.kind==='bf'&&((flags|0)&4)&&mapSlidesOnly()&&!slideStill())slideTouch();"), 'the flag gated on motion');
  assert.ok(extract(html, 'slideHoldOn').includes('if(slideStill())slideHold=false;'), 'the hold ends on the same stillness');
  assert.ok(extract(html, 'placeQuadAt').includes('slideSeenAt=-Infinity;slideHold=false;'));
  assert.ok(/let slideSeenAt=-Infinity;/.test(html) && /let slideHold=false;/.test(html));
  // bf_rates pins these three lines in bfWorldWatch: the hold comes after them.
  assert.ok(extract(html, 'bfWorldWatch').includes('bfInputWatch();\n  if(coreArmed())return;\n  bfRatesWatch();\n  if(slideHoldOn())return;'));
});
