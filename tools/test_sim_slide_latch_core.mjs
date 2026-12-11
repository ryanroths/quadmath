// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The page's slide latch on the real bf core and the Playground's world (Ryan, 2026-12-04):
// the core's ramp flag (4) counts only while the quad moves (0.1 m/s or 1 rad/s), because
// the core sets it for a hull resting on a ramp's top edge too. Flown frame by frame the way
// the page does it (stepCore: advance with onCoreEvent, then syncStateFromCore), on the
// page's own functions cut from sim.html:
// - an Air65 or a Fractal75 parked disarmed on the deck just before either crest is not on a
//   slide (past a touchdown's 300 ms); a Fractal75 with any of its pack over the crest tips
//   over and slides down instead, on the slide as it goes (real pack behaviour: Ryan flew it,
//   2026-12-04);
// - a dead slide down either slide is on the slide from its first ramp touch to its last,
//   every frame, the same frames as with the flag ungated;
// - a slide disarm: armed onto a slide, disarmed, dead down it, re-armed mid-slide by the
//   Easy arm switch's rising edge (tickEasyArmSwitch -> tryArm fromAuto) and flown out.
// Skipped on a core that takes no ramps (v0.9.0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.min.js';
import { createBfCore, contactPlant, coreWorld, coreRampOf, emptyState, armingFlagNames, CORE_RAMP_ID0, TICK_US } from '../sim-core-adapter.js';
import * as SC from '../vendor/sim-core/sim-core.js';
import { BOUNCE_MAPS } from '../sim-whoop.js';
import { PLAYGROUND } from '../sim-playground.js';
import { mapWorld } from './coach_rig_pilot.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const KEYS = Array.isArray(SC.WORLD_KEYS) ? SC.WORLD_KEYS : null;
const TAKES_RAMPS = !!(KEYS && KEYS.includes('ramps'));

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

// The world as the page sends it (mapWorld builds the map with the DOM stub; buildMap again
// for the page's own ramp records, whose ids the CONTACT events carry).
let WORLD = null, RAMPS = null;
async function world() {
  if (!WORLD) {
    WORLD = await mapWorld('playground', { worldKeys: KEYS });
    const { buildMap } = await import('../sim-maps.js');
    const built = buildMap(THREE, 'playground');
    RAMPS = built.ramps;
    assert.deepEqual(WORLD, coreWorld(built.colliders, built.ramps, { worldKeys: KEYS, triggers: [] }), 'the same world twice');
  }
  return WORLD;
}
const QUADS = {
  Air65: ['vendor/sim-core/airframes/air65.json', 'vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'],
  Fractal75: ['vendor/sim-core/airframes/fractal75.json', 'vendor/sim-core/configs/fractal75-ryfly-2026-11-03.txt'],
};
let wasm = null;
async function quad(name) {
  const [ap, dp] = QUADS[name];
  const air = JSON.parse(readFileSync(join(root, ap), 'utf8'));
  if (!wasm) wasm = await WebAssembly.compile(readFileSync(join(root, 'vendor/sim-core/sim-core.wasm')));
  const core = await createBfCore({ SimCore: SC.SimCore, wasm, airframe: contactPlant(air, BOUNCE_MAPS.playground), diff: readFileSync(join(root, dp), 'utf8'), world: await world() });
  core.setMode('angle');
  // The centre's rest height over a top: the duct rims (hullBelow), or the pack under them on a
  // Fractal75 with v0.10.0's pack (packDrop below the duct bottoms; 0 on older airframes).
  const v = air.values;
  return { core, v, restH: v.hullBelow.value + ((v.packDrop && v.packDrop.value) || 0) };
}
// A pack under the quad hangs over a crest when the quad's centre is less far back from the
// crest line than the pack's half-extent across that line (the pack centred, as the
// Fractal75's is; no pack: never). Yaw turns body x (the pack's length) about up: in the
// scene, body x is (-sin yaw, -cos yaw) and body y (-cos yaw, sin yaw) in (x, z).
function packOver(v, s, yaw, back) {
  const len = (v.packLength && v.packLength.value) || 0, wid = (v.packWidth && v.packWidth.value) || 0;
  if (!len) return false;
  assert.equal((v.packX && v.packX.value) || 0, 0, 'the pack centred, as packOver assumes');
  const n = s.f === 'SLIDE' ? [1, 0] : [0, 1];   // the crest line's normal in (x, z): SLIDE along x, TUBE along z
  const ext = (len / 2) * Math.abs(-Math.sin(yaw) * n[0] - Math.cos(yaw) * n[1]) + (wid / 2) * Math.abs(-Math.cos(yaw) * n[0] + Math.sin(yaw) * n[1]);
  return ext > back;
}

// The page around the core: its slide functions over a small scope; frames as stepCore runs
// them. `ungated` is the latch the flag alone would keep (the rule before the gate).
function pageOn(core, { frameMs = 1000 / 60 } = {}) {
  const env = {
    core, mapRamps: RAMPS, coreRampOf, simClockMs: 0, cs: emptyState(),
    // tickEasyArmSwitch
    gpConnected: true, radioSwitches: { arm: { ch: 5 } }, sw: 0, easySwPrev: null, easySwOff: false, easyCrashAt: -Infinity,
    armSwitchValue: () => env.sw, jsTurtle: null, toast: () => {}, syncTouchModeBtn: () => {},
    // coreArmed as the page has it (sim.html): Betaflight's state, the page's intent or a turtle.
    coreArmed: () => !!(env.cs.armed || core.aux.arm || core.turtlePhase != null), coreDisarm: () => core.setArm(false), noteTrickDisarm: () => {},
    tryArm: (o) => { env.armTries.push({ at: env.simClockMs, o }); core.setArm(true, { holdThrottle: true }); return true; },
    armTries: [],
  };
  Object.defineProperty(env.core, 'turtlePhase', { value: null, writable: true, configurable: true });
  const body = `let slideSeenAt=-Infinity, slideHold=false;\n${slideBlock}\n${extract(html, 'tickEasyArmSwitch')}
    return { noteSlideFlags, noteSlideContact, slideOn, slideDead, slideHoldOn, tickEasyArmSwitch, get hold() { return slideHold; } };`;
  const api = new Function('env', `with (env) { ${body} }`)(env);
  let wall = 0, ungatedAt = -Infinity, stick = { r: 0, p: 0, y: 0, t: 0 };
  // bfWorldWatch asks slideHoldOn() at 2 Hz on a disarmed frame (after its coreArmed() return),
  // which is what ends the hold; between asks the hold is what slideTouch and noteSlideFlags left.
  // The first ask comes 500 ms after the page starts, never on the frame of a first touch.
  let askAt = 0;
  const frames = [];
  const frame = () => {
    const t = core.stamp(wall);
    if (t !== null) core.input(stick, t);
    let bit4 = false, rampEv = false;
    const at = env.simClockMs;
    const ran = core.advance(frameMs, true, (ev) => {
      if (ev.kind !== 'contact') return;
      api.noteSlideContact(ev.box);
      if (ev.box >= CORE_RAMP_ID0) { rampEv = true; ungatedAt = at; }
    });
    env.simClockMs += ran * TICK_US / 1000;
    wall += frameMs;
    core.anchor(wall);
    core.getState(env.cs);
    if ((env.cs.contactFlags | 0) & 4) { bit4 = true; ungatedAt = env.simClockMs; }
    api.noteSlideFlags(env.cs.contactFlags);
    const v = env.cs.velocity, w = env.cs.omega;
    const asked = !env.coreArmed() && env.simClockMs - askAt >= 500;
    if (asked) { askAt = env.simClockMs; api.slideHoldOn(); }
    const f = { t: env.simClockMs, on: api.slideOn(), dead: api.slideDead(), held: api.hold, asked, ungated: env.simClockMs - ungatedAt <= 300,
      touch: bit4 || rampEv, rampEv, flags: env.cs.contactFlags, armed: !!env.cs.armed, v: Math.hypot(v.x, v.y, v.z), w: Math.hypot(w.x, w.y, w.z),
      pos: { x: -env.cs.position.y, y: env.cs.position.z, z: -env.cs.position.x } };
    frames.push(f);
    return f;
  };
  return { env, api, frames, frame, setStick: (s) => { stick = { ...stick, ...s }; } };
}
// A pose on the page's ground plane (scene x, z; y up), yaw about up, into the module frame:
// level, the lowest point 4 mm above y.
function place(core, restH, { x, y, z, yaw = 0 }) {
  core.teleport({ x: -z, y: -x, z: y + restH + 0.004 }, { w: Math.cos(yaw / 2), x: 0, y: 0, z: Math.sin(yaw / 2) }, { x: 0, y: 0, z: 0 });
  core.events();
}
const bed = (f, part) => PLAYGROUND.ramps.find((r) => r.f === f && r.part === part);
const topAt = (r, a) => r.top0 + (r.top1 - r.top0) * (a - r.a0) / (r.a1 - r.a0);
// Each slide's crest (the deck edge at the top of its first bed) and its downhill heading.
const SLIDES = [
  { f: 'SLIDE', first: bed('SLIDE', 'bed1'), at: (a, c) => ({ x: a, z: c }), downYaw: -Math.PI / 2 },
  { f: 'TUBE', first: bed('TUBE', 'floor1'), at: (a, c) => ({ x: c, z: a }), downYaw: Math.PI },
];

test('the Playground slides on this core', { skip: !TAKES_RAMPS && 'this core takes no ramps' }, async () => {
  await world();
  assert.ok(WORLD.ramps && WORLD.ramps.length === PLAYGROUND.ramps.length, 'every ramp sent');
  assert.ok(RAMPS.every((r) => r.slide), 'every ramp a slide');
});

test('parked disarmed on the deck just before either crest: not on a slide', { skip: !TAKES_RAMPS && 'this core takes no ramps' }, async () => {
  const gateBit = {};
  const parkedBy = { Air65: 0, Fractal75: 0 }, tipped = [];
  for (const name of ['Air65', 'Fractal75']) {
    const { core, v, restH } = await quad(name);
    for (const s of SLIDES) {
      const r = s.first, mid = (r.c0 + r.c1) / 2;
      // 0.5 to 3.5 cm before the crest line, where an Air65's hull rests on the ramp's top edge.
      for (const back of [0.005, 0.02, 0.035]) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) for (const c of [mid, mid - 0.3, mid + 0.3]) {
        const p = pageOn(core);
        place(core, restH, { ...s.at(r.a0 - back, c), y: r.top0, yaw });
        for (let i = 0; i < 180; i++) p.frame();   // 3 s
        const tag = `${name} ${s.f} ${back * 100} cm yaw ${Math.round(yaw * 57.3)} across ${c.toFixed(2)}`;
        const last = p.frames.slice(-120);
        assert.ok(last.every((f) => !f.armed), tag + ': disarmed');
        // An Air65 parks at every spot. A Fractal75 with any of its pack over the crest tips
        // over and slides down the slide, on it as it goes: real pack behaviour (Ryan flew it,
        // 2026-12-04; measured: its centre 32 mm in with the pack across the crest, 8 mm along
        // it). With the whole pack on the deck it parks, as the Air65 does.
        if (packOver(v, s, yaw, back)) {
          assert.ok(p.frames.some((f) => f.pos.y < r.top0 - 0.05), tag + ': the pack over the crest: tips over and slides down');
          assert.ok(p.frames.some((f) => f.on && f.pos.y < r.top0 - 0.05), tag + ': on the slide as it slides');
          tipped.push(tag);
          continue;
        }
        assert.ok(last.every((f) => f.v < 0.01), tag + ': parked');
        parkedBy[name]++;
        const lastEv = Math.max(-Infinity, ...p.frames.filter((f) => f.rampEv).map((f) => f.t));
        // Settling after the drop it rocks (up to ~2 rad/s): moving, so latched; off 300 ms after it stops.
        const lastMove = Math.max(-Infinity, ...p.frames.filter((f) => (f.flags & 4) && (f.v >= 0.1 || f.w >= 1)).map((f) => f.t));
        const late = p.frames.filter((f) => f.on && f.t - Math.max(lastEv, lastMove) > 300 + 17);
        assert.deepEqual(late.map((f) => f.t), [], tag + ': on a slide 300 ms after it stopped');
        assert.ok(last.every((f) => !f.on && !f.dead), tag + ': not on a slide');
        // The hold its settling may have set ends at the first ask with it off the slide and still.
        const free = p.frames.findIndex((f) => f.asked && !f.on && f.v < 0.1 && f.w < 1);
        assert.ok(free >= 0 && p.frames.slice(free).every((f) => !f.held), tag + ': no reboot hold once parked');
        if (last.some((f) => f.flags & 4)) gateBit[`${name} ${s.f}`] = (gateBit[`${name} ${s.f}`] || 0) + 1;
      }
    }
  }
  // The case the gate is for: the hull on the crest's edge sets the flag at rest on this core.
  for (const k of ['Air65 SLIDE', 'Air65 TUBE']) assert.ok(gateBit[k] > 0, `no ${k} spot read the ramp flag parked: the test no longer sees the case there`);
  assert.equal(parkedBy.Air65, 72, 'every Air65 spot parked');
  // Both cases seen: every 0.5 cm spot and the 2 cm ones with the pack across the crest tip
  // (36 of 72); the rest park.
  assert.equal(tipped.length, 36, 'Fractal75 spots tipped over the crest:\n' + tipped.join('\n'));
  assert.equal(parkedBy.Fractal75, 36, 'Fractal75 spots parked');
});

test('a dead slide down either slide: on the slide from its first ramp touch to its last, every frame', { skip: !TAKES_RAMPS && 'this core takes no ramps' }, async () => {
  for (const name of ['Air65', 'Fractal75']) {
    const { core, restH } = await quad(name);
    for (const s of SLIDES) for (const frameMs of [1000 / 60, 1000 / 30, 1000 / 144]) for (const dc of [0, -0.25, 0.25]) {
      const r = s.first, c = (r.c0 + r.c1) / 2 + dc, a = r.a0 + 0.05;
      const p = pageOn(core, { frameMs });
      place(core, restH, { ...s.at(a, c), y: topAt(r, a) + 0.003, yaw: s.downYaw });
      let still = 0;
      for (let i = 0; i < 20000 / frameMs && still < 1000; i++) { const f = p.frame(); still = f.v < 0.01 && f.w < 0.1 ? still + frameMs : 0; }
      const tag = `${name} ${s.f} ${Math.round(1000 / frameMs)} Hz across ${c.toFixed(2)}`;
      const touched = p.frames.filter((f) => f.touch);
      assert.ok(touched.length > 20, tag + ': slid');
      const t0 = touched[0].t, t1 = touched[touched.length - 1].t;
      const end = p.frames[p.frames.length - 1];
      assert.ok(end.pos.y < 0.05, tag + ': off the end, on the ground');
      const gap = p.frames.filter((f) => f.t >= t0 && f.t <= t1 && !(f.on && f.dead));
      assert.deepEqual(gap.map((f) => f.t), [], tag + ': a frame off the slide between the first ramp touch and the last');
      const differ = p.frames.filter((f) => f.on !== f.ungated);
      assert.deepEqual(differ.map((f) => f.t), [], tag + ': the gate dropped a frame the flag kept');
      assert.ok(p.frames.filter((f) => f.on).every((f) => f.t - t1 <= 300 + frameMs), tag + ': off 300 ms after the last touch');
      // The reboot hold: from the first touch (set by the touch itself, not by an ask) until the
      // quad is still past the end; gone at the first ask after that.
      const tStill = (p.frames.find((f) => f.t > t1 && f.v < 0.1 && f.w < 1) || end).t;
      assert.deepEqual(p.frames.filter((f) => f.t >= t0 && f.t < tStill && !f.held).map((f) => f.t), [], tag + ': held from the first touch until still');
      const free = p.frames.findIndex((f) => f.t >= tStill && f.asked);
      assert.ok(free >= 0 && p.frames.slice(free).every((f) => !f.held), tag + ': the hold gone once still');
    }
  }
});

test('a slide disarm: armed on a slide, disarmed, dead down it, re-armed mid-slide by the Easy switch, flown out', { skip: !TAKES_RAMPS && 'this core takes no ramps' }, async () => {
  for (const name of ['Air65', 'Fractal75']) for (const s of SLIDES) {
    const tag = `${name} ${s.f}`;
    const { core, restH } = await quad(name);   // a fresh core: arm state carries over otherwise
    const p = pageOn(core);
    const flagNames = () => armingFlagNames(core.sim.fc.armingDisableFlags).join(',') || 'no arming flags';
    // About 400 ms of polls before any arm, the switch read off (a rising edge needs a read before it).
    p.env.sw = 0;
    for (let i = 0; i < 24; i++) { p.api.tickEasyArmSwitch({}); p.frame(); }
    const r = s.first, c = (r.c0 + r.c1) / 2, a = r.a0 + 0.05;
    place(core, restH, { ...s.at(a, c), y: topAt(r, a) + 0.003, yaw: s.downYaw });
    let f, n = 0;
    do f = p.frame(); while (!(f.touch && f.on && f.dead) && ++n < 30);
    assert.ok(f.on && f.dead, tag + ': on the slide, dead');
    // The switch between frames, as the page's poll runs tickArming before the sample's input.
    const armWithin300 = (what) => {
      const t0 = p.env.simClockMs;
      let g;
      do g = p.frame(); while (!g.armed && p.env.simClockMs - t0 <= 300);
      assert.ok(g.armed, `${tag}: ${what} armed within 300 ms (${flagNames()})`);
      return g;
    };
    // Armed on the slide: the switch's rising edge on a dead slide arms at once.
    p.env.sw = 1; p.api.tickEasyArmSwitch({});
    assert.equal(p.env.armTries.length, 1, tag + ': the switch asked an arm');
    assert.deepEqual(p.env.armTries[0].o, { fromAuto: true });
    armWithin300('the first arm');
    // Disarmed on the slide: dead at once, the reboot hold on.
    p.env.sw = 0; p.api.tickEasyArmSwitch({});
    assert.equal(p.env.easySwOff, true);
    assert.equal(core.aux.arm, false, tag + ': the switch disarmed');
    n = 0;
    do f = p.frame(); while (f.armed && ++n < 10);
    assert.ok(!f.armed && f.on && f.dead && f.held, tag + ': disarmed on the slide: dead, held');
    // Dead down it (150 ms on the TUBE, whose first floor is 1.4 m): on, dead and held every frame.
    const deadMs = s.f === 'TUBE' ? 150 : 300, d0 = p.env.simClockMs;
    while (p.env.simClockMs - d0 < deadMs) {
      f = p.frame();
      assert.ok(!f.armed && f.on && f.dead && f.held, `${tag}: a dead slide, ${(p.env.simClockMs - d0).toFixed(0)} ms in`);
    }
    assert.equal(p.env.armTries.length, 1, tag + ': no arm while dead');
    const along = s.f === 'SLIDE' ? f.pos.x : f.pos.z;
    assert.ok(along > r.a0 && along < r.a1, `${tag}: still on ${r.part} (${along.toFixed(2)})`);
    // Re-armed mid-slide by the switch, throttle up (the adapter holds it at 1000 until Betaflight arms).
    // Say a crash came just before (Easy mode waits after one): the switch's arm clears it.
    p.env.easyCrashAt = p.env.simClockMs;
    p.setStick({ t: 0.7 }); p.env.sw = 1; p.api.tickEasyArmSwitch({});
    assert.equal(p.env.armTries.length, 2, tag + ': the switch asked the re-arm');
    assert.deepEqual(p.env.armTries[1].o, { fromAuto: true });
    assert.equal(p.env.easySwOff, false);
    assert.equal(p.env.easyCrashAt, -Infinity);
    armWithin300('the re-arm');
    // Flown out: armed every frame for 1.5 s; off the slide 300 ms after its last touch.
    const f0 = p.frames.length, o0 = p.env.simClockMs;
    while (p.env.simClockMs - o0 < 1500) {
      f = p.frame();
      assert.ok(f.armed, `${tag}: armed ${(p.env.simClockMs - o0).toFixed(0)} ms after the re-arm (${flagNames()})`);
    }
    assert.ok(core.aux.arm && !core.aux.holdThrottle, tag + ': armed, the throttle hold over');
    const lastTouch = Math.max(...p.frames.filter((g) => g.touch).map((g) => g.t));
    assert.ok(p.frames.filter((g) => g.on).every((g) => g.t - lastTouch <= 300 + 17), tag + ': off the slide 300 ms after its last touch');
    const out = p.frames.slice(f0);
    assert.ok(!out[out.length - 1].on && !out[out.length - 1].dead, tag + ': flying, not on a slide');
    assert.ok(f.pos.y > r.top0 + 0.3, `${tag}: flown out (height ${f.pos.y.toFixed(2)} m, the crest ${r.top0} m)`);
  }
});
