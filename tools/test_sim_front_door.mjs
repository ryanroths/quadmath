// The front door's plain logic (sim-front-door.js): the dice's names, and what
// a radio does on the main screen. Node only, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAME_FIRST, NAME_SECOND, rollPilotName, stepDoorPad, doorPadLine } from '../sim-front-door.js';
import { PILOT_NAME_MAX, pilotNameProblem } from '../sim-pilot-names.js';
import { RUN_S } from '../sim-tricks.js';

test('every name the dice can make passes the boards own rules', () => {
  let n = 0;
  for (const a of NAME_FIRST) for (const b of NAME_SECOND) for (const num of [''].concat(Array.from({ length: 99 }, (_, i) => String(i + 1)))) {
    const name = a + b + num;
    if (name.length > PILOT_NAME_MAX) continue;
    assert.match(name, /^[A-Za-z0-9]+$/);
    assert.equal(pilotNameProblem(name), null, name);
    n++;
  }
  assert.ok(n > 10000, 'names: ' + n);
  // No word that never fits.
  for (const a of NAME_FIRST) assert.ok(NAME_SECOND.some((b) => (a + b).length <= PILOT_NAME_MAX), a);
  for (const b of NAME_SECOND) assert.ok(NAME_FIRST.some((a) => (a + b).length <= PILOT_NAME_MAX), b);
});

test('a roll is valid, fits, varies, and never repeats the name in the box', () => {
  const seen = new Set();
  let last = '', digits = 0;
  for (let i = 0; i < 5000; i++) {
    const name = rollPilotName(Math.random, last);
    assert.notEqual(name, last);
    assert.ok(name.length <= PILOT_NAME_MAX);
    assert.equal(pilotNameProblem(name), null, name);
    if (/\d/.test(name)) digits++;
    seen.add(name);
    last = name;
  }
  assert.ok(seen.size > 1000);
  assert.ok(digits > 500 && digits < 4000, 'with a number: ' + digits);
  // A stuck or edge-valued random source still ends in a name.
  for (const v of [0, 0.5, 0.999999, 1]) {
    const one = rollPilotName(() => v);
    assert.equal(pilotNameProblem(one), null);
    assert.notEqual(rollPilotName(() => v, one), one);
  }
});

// Feeds samples of 20 ms and collects what came out.
function pad(base = {}) {
  let state = {};
  return (over = {}, seconds = 0.02) => {
    let last = null, go = 0;
    for (let i = 0; i < Math.max(1, Math.round(seconds / 0.02)); i++) {
      last = stepDoorPad(state, { r: 0, t: 0, threeD: false, dt: 0.02, unsafe: false, sw: null, autoArm: true, ...base, ...over });
      state = last.state;
      if (last.go) go++;
    }
    return { ...last, go };
  };
}

test('roll lights a side and centre changes nothing', () => {
  const p = pad({ sw: -1 });
  assert.equal(p({ r: 0 }).pick, null);
  assert.equal(p({ r: 0.9 }).pick, 'free');
  assert.equal(p({ r: 0.2 }).pick, null);
  assert.equal(p({ r: -0.9 }).pick, 'run');
  assert.equal(p({ r: 1 }).go, 0);
});

test('an arm switch already on never launches; off, then on, does', () => {
  const p = pad();
  assert.deepEqual([p({ sw: 1 }, 5).go, p({ sw: 1 }).why], [0, 'switch-on']);
  assert.equal(p({ sw: -1 }).why, null);
  assert.equal(p({ sw: 1 }).go, 1);
  assert.equal(p({ sw: 1 }, 1).go, 0, 'once a flip');
});

test('a three-position switch: its middle is disarmed', () => {
  const p = pad();
  p({ sw: 0 });
  assert.equal(p({ sw: 1 }).go, 1);
});

test('a flip with the throttle up or the sticks never seen safe is refused', () => {
  const p = pad();
  p({ sw: -1 });
  const up = p({ sw: 1, t: 0.6 });
  assert.deepEqual([up.go, up.why], [0, 'throttle']);
  assert.equal(p({ sw: 1, t: 0 }, 1).go, 0, 'the throttle down after does not launch');
  p({ sw: -1 });
  assert.equal(p({ sw: 1 }).go, 1);
  const q = pad({ unsafe: true });
  q({ sw: -1 });
  const bad = q({ sw: 1 });
  assert.deepEqual([bad.go, bad.why], [0, 'sticks']);
});

test('no arm switch (Easy mode): throttle low for a second, then up', () => {
  const p = pad();
  assert.equal(p({ t: 0.7 }, 5).go, 0, 'up from the start');
  assert.equal(p({ t: 0 }, 0.5).go, 0);
  assert.equal(p({ t: 0.7 }, 1).go, 0, 'too soon');
  assert.equal(p({ t: 0 }, 1.1).go, 0);
  assert.equal(p({ t: 0.7 }).go, 1);
  const off = pad({ autoArm: false });
  off({ t: 0 }, 2);
  assert.equal(off({ t: 1 }, 1).go, 0, 'auto-arm off: the throttle launches nothing');
  const unsafe = pad({ unsafe: true });
  unsafe({ t: 0 }, 2);
  assert.equal(unsafe({ t: 1 }, 1).go, 0);
});

test('the line says how to fly', () => {
  assert.equal(doorPadLine({ hasSwitch: true }), 'Arm to fly · roll to switch');
  assert.match(doorPadLine({ autoArm: true }), /^Arm to fly: throttle down 1 s, then up · roll to switch$/);
  assert.match(doorPadLine({ hasSwitch: true, why: 'switch-on' }), /flip it off first/);
  assert.match(doorPadLine({ calibrate: true }), /Calibrate/);
});

test('the page: the run label is read from RUN_S, and Free Fly is the only choice that turns scoring off', () => {
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8');
  assert.equal(RUN_S, 60);
  assert.match(html, /<small id="doorRunLen">60 s, scored<\/small>/);
  assert.match(html, /getElementById\('doorRunLen'\)\.textContent=RUN_S\+' s, scored'/);
  assert.equal((html.match(/fsRun\.free=true/g) || []).length, 1);
  assert.match(html, /MENU opens tracks/);
});

test('the page: an arm made on the main screen waits until the quad is down and the core is ready, on both cores', () => {
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const src = html.match(/^const DOOR_ARM_MS=\d+;\nfunction doorArmTick\(\)\{[\s\S]*?\n\}/m)[0];
  const run = new Function('E', `with(E){${src}\ndoorArmTick();}`);
  const env = (over) => ({ doorArm: { sw: false, atMs: 0 }, gpConnected: true, document: { body: { classList: { contains: () => false } } },
    coreArmed: () => false, simPaused: () => false, simClockMs: 300, core: { kind: 'bf', link: { up: true } }, cs: { armingDisableFlags: 0 },
    downStill: () => true, heldStart: { on: false }, armingFlagNames: () => [], easyArmState: null, EASY_ARM_HOLD_S: 1, yardSt: { armHold: false }, armSwState: null, ...over });
  const waits = (over) => { const e = env(over); run(e); return e.doorArm !== null; };
  assert.equal(waits({}), false, 'down and ready: handed over');
  assert.equal(waits({ downStill: () => false }), true, 'still dropping onto the pad');
  assert.equal(waits({ downStill: () => false, core: { kind: 'js' } }), true, 'on the js core too');
  assert.equal(waits({ simClockMs: 60 }), true, 'the first 100 ms');
  assert.equal(waits({ heldStart: { on: true } }), true, 'a held start not cleared yet');
  assert.equal(waits({ armingFlagNames: () => ['THROTTLE'] }), false, 'Easy mode: its raised throttle is no bar');
  assert.equal(waits({ armingFlagNames: () => ['BOOTGRACE'] }), true);
  assert.equal(waits({ downStill: () => false, simClockMs: 2600 }), false, 'the longest wait');
});

test('the page: what a radio awake at load reads is declared above the boot that picks it', () => {
  const html = readFileSync(new URL('../sim.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const boot = html.indexOf('\nbootTouchLayer();\npickGamepad();');
  assert.ok(boot > 0);
  for (const d of ['let queryBooted=false;', 'let tuneFromLaunch=false', 'const BOOT_LINKED=']) {
    const at = html.indexOf('\n' + d);
    assert.ok(at > 0 && at < boot, d);
  }
});
