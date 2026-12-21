// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// A touch pilot for Angle runs on the bf core, Node only (no browser). A trimmed
// port of the round-4 flight harness (notes/freestyle-board/angle-touch/round4
// ledger/lib.mjs, the parity copy in build/parity): the Air65 on the vendored
// wasm core in Angle with Cruise rates (touch's default), the map's colliders
// and ramps as the page's bfWorld() sends them, the REAL touch-stick code
// (sim-touch.js: deadzone, expo, the circular right gate, the held throttle),
// Easy arm, the stuck test and the touchdown latch as the page runs them, and
// the page's 4 ms trick sample (sim.html onTrickSample) into the REAL
// createTricks, with the page's freestyle run (fsRunTick: beginRun at the first
// armed in-the-air frame). Not ported: noise, crash recovery, the pond and the
// yard respawn (a test flight that needs them has failed anyway).
//
// The same flight on each input (opts.input), by the page's own rules: what a
// contact does, the slide latch, who disarmed, the trick sample, the board a
// run goes on and the radio's AUX channels are sim.html's functions, cut from
// it (pageRules), so a rule that reads the input cannot differ here:
//   'touch'       (default) touch sticks, Easy mode, the touchdown latch
//   'keys'        Easy mode by the keys' rules: no hold before the first arm,
//                 the hard latch, its throttle at 0 (an analog stick stands in
//                 for the keys and their glide)
//   'radio-easy'  a TX16S, "Use my radio switches" off: Easy mode, no latch,
//                 its saved arm switch on (off disarms)
//   'switches'    the TX16S with its switches on: Betaflight arms, disarms and
//                 picks the flight mode from AUX, with no Easy mode
// opts.pageMode is the page's own flight mode ('angle'); opts.radioMode the
// radio's angle switch on 'switches' ('angle'). A pad with no saved mode has
// the page in Acro, whatever its switch says.
//
//   const W = await loadWorld('playground');
//   const r = await fly(W, { segments: [...] }, { maxS });
//     -> { samples, angle (the run's ledger rows), runScore, runBegan ({ t, ok, key, angle }), events, hullBelow }
// Segments (scene metres: x east, y up, z south; the pilot moves RAW thumbs,
// re-deciding every 100 ms, each thumb slewing at most 1 unit per 60 ms):
//   { kind: 'arm' }                                   throttle down 1.1 s, then up (Easy arms on the raise)
//   { kind: 'path', wps: [[x, y, z, v], ...], vEnd, land }   Catmull-Rom path (coach_rig_autopilot buildPath)
//   { kind: 'sticks', ms, thumbs: (ctx) => ({ rx, ry, lx, ly }) }  ctx: { s, cs, hover, segT, altHold(yM) }
//     thumbs may also return done: true (the segment ends) and arm: true or false
//     (the input's own arm control: the ARM tap, Space, the radio's arm switch)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../vendor/three.module.min.js';
import * as A from '../sim-core-adapter.js';
import * as SC from '../vendor/sim-core/sim-core.js';
import { BOUNCE_MAPS } from '../sim-whoop.js';
import * as T from '../sim-tricks.js';
import * as TOUCH from '../sim-touch.js';
import * as RATES from '../sim-rates.js';
import * as S3 from '../sim-3d.js';
import * as FEEL from '../sim-feel.js';
import * as TR from '../sim-tracks.js';
import * as RET from '../sim-retention.js';
import { PLAYGROUND } from '../sim-playground.js';
import { HOUSE_YARD } from '../sim-house-yard.js';
import * as GH from '../sim-gap-hunt.js';
import * as AP from './coach_rig_autopilot.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- The page's own rules, cut from sim.html ----
const html = read('sim.html').replace(/\r\n/g, '\n');
function cut(name) {
  const start = html.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name}() not found in sim.html`);
  let i = html.indexOf('{', start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`${name}: no end`);
}
const SLIDE_BLOCK = html.slice(html.indexOf('// ---------- Slides: a dead slide'), html.indexOf('// What an impact does to the page'));
const PAGE_FNS = ['hitEffects', 'onCoreEvent', 'tickEasyArmSwitch', 'noteTrickDisarm', 'onTrickSample', 'switchesOn', 'easyMode', 'pageOwnsAngle',
  'bfRadio', 'bfRadioAux', 'coreArmed', 'camMode', 'fsMode', 'fsKey', 'fsGeo', 'fsRunTick',
  // When a run begins: the landing it waits for, the pack it starts on.
  'onGroundBelow', 'slowNow', 'downStill', 'landedUpright', 'landedNow', 'inSpawnDrop', 'tickHeldStart', 'holdStartFlying', 'sayHeldStart', 'heldByBox', 'inTheAir',
  'fsPackTick', 'freshPackAtArm', 'easyCrashFresh', ...(html.includes('function noRunWhy(') ? ['noRunWhy'] : [])];
// The page's own numbers for them.
const PAGE_CONSTS = ['LANDED_SPEED', 'LANDED_UP_Z', 'SPAWN_DROP_M', 'AIR_CLEARANCE_M', 'HELD_START_TOAST', 'FS_READY_LAND_MS', 'FS_EASY_SWAP_REST_MS', 'AUTO_FRESH', 'STALE_PACK_TOASTS', 'EASY_CRASH_MEMORY_MS']
  .map((n) => { const l = html.split('\n').find((x) => x.startsWith(`const ${n}=`)); if (!l) throw new Error(`${n} not found in sim.html`); return l; }).join('\n');
// env holds every name they read or write (sloppy `with`: their assignments land on it).
// A swallowed error (catch(e){}) is thrown here: a missing name must fail the test.
function pageRules(env) {
  const body = `let slideSeenAt=-Infinity, slideHold=false, fsRadio=null;\n${PAGE_CONSTS}\n${SLIDE_BLOCK}\n${PAGE_FNS.map(cut).join('\n').replace(/catch\(e\)\{\}/g, 'catch(e){throw e;}')}
    return { noteSlideFlags, slideOn, slideDead, ${PAGE_FNS.join(', ')} };`;
  return new Function('env', `with (env) { ${body} }`)(env);
}
// The owner's TX16S in Chrome: roll, pitch, throttle, yaw, then AUX1-4 on axes 4-7 (ARM, ANGLE, turtle).
const RADIO_MAP = { r: { i: 0 }, p: { i: 1 }, t: { i: 2 }, y: { i: 3 } };
const RADIO_SWITCHES = { arm: { i: 4, sign: 1 }, turtle: { i: 6, sign: 1 }, angle: { i: 5, sign: 1 } };
export const INPUTS = ['touch', 'keys', 'radio-easy', 'switches'];
const WS = A.WS;
// sim.html's createTricks angle options (o.angle).
const ANGLE_OPTS = {
  perches: PLAYGROUND.perches,
  start: (m) => { const q = TR.freestyleStart(m); return q ? { x: q.x / WS, y: q.y / WS, z: q.z / WS } : null; },
  underNever: { playground: PLAYGROUND.boxes, house: HOUSE_YARD.boxes },
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const bodyUpZ = (q) => 1 - 2 * (q.x * q.x + q.y * q.y);

// ---- The map, as the page builds it and hands it to the core and the detector ----
const worlds = new Map();
export async function loadWorld(mapId = 'playground') {
  if (worlds.has(mapId)) return worlds.get(mapId);
  const had = 'document' in globalThis;
  if (!had) {
    globalThis.document = {
      createElement: () => {
        const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
        return { width: 0, height: 0, getContext: () => ctx };
      },
    };
  }
  const { buildMap } = await import('../sim-maps.js');
  const built = buildMap(THREE, mapId);
  if (!had) delete globalThis.document;   // createTricks falls back to the global document for its HUD: leave none
  const ramps = built.ramps || [];
  const W = {
    mapId, colliders: built.colliders, gaps: built.gaps || [], ramps,
    world: A.coreWorld(built.colliders, ramps, { worldKeys: SC.WORLD_KEYS || null, triggers: [] }),
    start: TR.freestyleStart(mapId), geo: T.geoHash(built.colliders),
  };
  worlds.set(mapId, W);
  return W;
}

// ---- The Air65 as the page configures it for touch (class tune PIDs, Cruise rates) ----
let wasmModule = null, tune65 = null;
function classTune() {
  if (!tune65) {
    const w = {};
    vm.runInNewContext(read('tune-database.js'), { window: w, document: { readyState: 'complete', getElementById: () => null } });
    tune65 = w.QuadMathTunes.tunes.find((t) => t.id === A.BF_CLASS_TUNES.whoop65);
  }
  return tune65;
}
async function makeCore(W, rates) {
  const airframe = JSON.parse(read('vendor/sim-core/airframes/air65.json'));
  if (!wasmModule) wasmModule = WebAssembly.compile(readFileSync(new URL('../vendor/sim-core/sim-core.wasm', import.meta.url)));
  const diff = [A.bfClassDiff(read('vendor/sim-core/configs/air65-ryfly-2026-10-23.txt'), classTune().pids), RATES.bfRatesLines(RATES.bfRatesPreset(rates))].join('\n');
  const core = await A.createBfCore({ SimCore: SC.SimCore, wasm: await wasmModule, airframe: A.contactPlant(airframe, BOUNCE_MAPS[W.mapId]), diff, world: W.world });
  core.setMode('angle');
  const v = airframe.values;
  return { core, frameW: v.wheelbase.value / Math.SQRT2 + 2 * v.ductOuterRadius.value, hullBelow: v.hullBelow.value };
}

// ---- The pilot's model of the sticks: Actual rates on the 60 degree angle limit, touch shaping ----
function actual(s, c, m, e) {
  const a = Math.min(1, Math.abs(s));
  return Math.sign(s) * (a * c + Math.max(0, m - c) * a * (Math.pow(a, 5) * e + a * (1 - e)));
}
function bisect(fn, want, lo = 0, hi = 1) {
  const sg = Math.sign(want), w = Math.abs(want);
  if (w >= fn(hi)) return sg * hi;
  for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (fn(mid) < w) lo = mid; else hi = mid; }
  return sg * (lo + hi) / 2;
}
function ratesModel(rates) {
  const p = RATES.BF_RATE_PRESETS[rates] || RATES.BF_RATE_PRESETS.cruise;
  const [rc, rm, re] = p.rp, [yc, ym, ye] = p.yaw;
  const LIM = 60 * Math.PI / 180;
  return {
    stickForAngle: (rad) => bisect((s) => LIM * actual(s, rc, rm, re) / rm, rad),
    stickForYawRate: (w) => bisect((s) => actual(s, yc, ym, ye) * Math.PI / 180, w),
  };
}
const DZ = TOUCH.DEFAULT_TOUCH.deadzone, EX = TOUCH.DEFAULT_TOUCH.expo;
const thumbFor = (shaped) => bisect((v) => TOUCH.shapeAxis(v, { deadzone: DZ, expo: EX }), shaped);
// Raw thumbs for a tilt (rad) and a yaw rate (rad/s) on the Cruise rates, for a flight's own controller.
export const stickForAngle = (rad) => thumbFor(ratesModel('cruise').stickForAngle(rad));
export const stickForYawRate = (w) => thumbFor(ratesModel('cruise').stickForYawRate(w));
// The raw held throttle thumb (-1..1) for a wanted throttle (0..1): the touch throttle has expo only.
export function thumbForThrottle(t) {
  const want = clamp(2 * t - 1, -1, 1);
  let lo = -1, hi = 1;
  for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (TOUCH.applyExpo(mid, EX) < want) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
function makeTouch() {
  const tc = TOUCH.createTouchControls({ root: null, settings: TOUCH.DEFAULT_TOUCH, threeD: false });
  tc.setEnabled(true);
  return (th) => {
    const R = TOUCH.pointerToStick(th.rx * 100, -th.ry * 100, { x: 0, y: 0 }, 100);
    tc.setStick('R', { x: R.x, y: R.y });
    tc.setStick('L', { x: clamp(th.lx, -1, 1), y: clamp(th.ly, -1, 1) });
    return tc.read();
  };
}

// ---- The path tracker (coach_rig_autopilot track(), giving tilt / yaw rate / throttle) ----
const G = 9.81;
const GAIN = { kp: 3.2, kv: 4.5, kyaw: 6, drag: 0.2, hover: 0.405, thrExp: 1.5, ki: 0.25 };
const v3 = (x, y, z) => ({ x, y, z });
const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, k) => v3(a.x * k, a.y * k, a.z * k);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);
function trackTilt(path, s, mem, o) {
  const n = path.length;
  let best = mem.i, bestD = Infinity;
  for (let j = Math.max(0, mem.i - 20); j < Math.min(n, mem.i + 160); j++) { const d = len(sub(path[j].p, s.p)); if (d < bestD) { bestD = d; best = j; } }
  mem.i = best;
  const q = path[best];
  const e = sub(q.p, s.p);
  const vDes = add(mul(q.T, q.v), mul(sub(e, mul(q.T, dot(e, q.T))), GAIN.kp));
  const vFF = clamp(dot(s.v, q.T), 0, q.v);
  let a = add(mul(q.K, vFF * vFF), mul(q.T, q.dvds * vFF));
  a = add(a, mul(sub(vDes, s.v), GAIN.kv));
  a = add(a, mul(s.v, GAIN.drag * len(s.v)));
  const vert = G + a.y;
  const f = v3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)), r = v3(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
  const tp = clamp(Math.atan2(dot(a, f), vert), -o.maxTilt, o.maxTilt);
  const tr = clamp(Math.atan2(dot(a, r), vert), -o.maxTilt, o.maxTilt);
  mem.hover = clamp(mem.hover + GAIN.ki * (vDes.y - s.v.y) * o.dt * 0.1, 0.3, 0.6);
  const need = Math.hypot(Math.tan(tp), Math.tan(tr), 1) * Math.max(0.2, vert) / G;
  let t = clamp(mem.hover * Math.pow(need, 1 / GAIN.thrExp), 0, 1);
  const ahead = path[Math.min(n - 1, best + 1)];
  const w = clamp(GAIN.kyaw * wrap(q.yaw - s.yaw) + (ahead.yaw - q.yaw) / 0.01 * q.v, -8, 8);
  const end = best >= n - 2;
  if (o.land && end && s.p.y - path[n - 1].p.y < 0.08) t = 0;
  return { tr, tp, w, t, end };
}

// ---- Fly ----
const POLL_MS = 4, FRAME_MS = 16, UPDATE_MS = 100, SLEW_S = 0.06;
export async function fly(W, script, opts = {}) {
  const o = Object.assign({ maxS: 40, rates: 'cruise', battery: null, sampleEvery: 1, input: 'touch', pageMode: 'angle', radioMode: 'angle', angleSwitch: true }, opts);
  if (!INPUTS.includes(o.input)) throw new Error('input ' + o.input);
  const radio = o.input === 'radio-easy' || o.input === 'switches';
  const RM = ratesModel(o.rates);
  const { core, frameW, hullBelow } = await makeCore(W, o.rates);
  // A sagged pack: the next respawn's reinit carries this charge.
  if (o.battery) core.sim.reinit({ battery: o.battery });
  const st0 = W.start;
  const h = st0.yaw ? st0.yaw * 0.5 : 0;
  core.respawn(A.toModule({ x: st0.x, y: Math.max(0.15, st0.y), z: st0.z }, {}), { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) });
  core.setMode(o.pageMode);
  const touch = makeTouch();
  let simMs = 0;
  const tricks = T.createTricks({ document: null, storage: null, muted: () => true, now: () => simMs / 1000, runs: true, angle: ANGLE_OPTS });
  tricks.setMap(W.mapId);
  tricks.setActive(true, W.mapId);
  const stick = { r: 0, p: 0, y: 0, t: 0 };
  let thumbs = { rx: 0, ry: 0, lx: 0, ly: -1 }, target = { ...thumbs };
  const cs = A.emptyState(), trickCs = A.emptyState();
  const smp = { qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, wx: 0, wy: 0, wz: 0, alt: 0, speed: 0, vx: 0, vy: 0, vz: 0, clearance: 1, throttle: 0, armed: false, colliders: null, ws: WS };
  let easyArm = {}, stuckSt = {}, tdLatch = {}, tdHover = {};
  let armAskMs = null, runBegan = null;
  const events = [], samples = [], pops = [], runs = [];
  let lastPop = '', lastWhy = '';
  const hunt = o.hunt && GH.hasHunt(W.mapId) ? GH.makeHunt(W.mapId, null, WS) : null;
  const note = (kind, extra) => events.push(Object.assign({ t: +(simMs / 1000).toFixed(3), kind }, extra || {}));
  const seed = S3.keysHoverSeed('bf', 'whoop65');
  const nop = () => {};
  // The radio, its arm switch off ('radio-easy' starts with it on: Easy mode reads only its way out of arm).
  const gp = { id: 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)', buttons: [], axes: [0, 0, -1, 0, o.input === 'radio-easy' ? 1 : -1, o.radioMode === 'angle' ? 1 : -1, -1, -1] };
  // The fresh-pack rule's own swap: a respawn where it sits (bfSpawn).
  const placeQuadAt = (x, y, z, yaw, o2) => {
    const p = cs.position, q = cs.quaternion;
    core.respawn({ x: p.x, y: p.y, z: p.z }, (() => { const w = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)) / 2; return { x: 0, y: 0, z: Math.sin(w), w: Math.cos(w) }; })(), { freshPack: !!(o2 && o2.freshPack), keepLink: !!(o2 && o2.auto) });
    core.setMode(env.flightMode);
    env.packFlown = false; stuckSt = {}; tdLatch = {}; tdHover = {}; env.heldStart.flown = false;
    note('pack', { fresh: !!(o2 && o2.freshPack) });
  };
  const askArm = (o2) => { page.freshPackAtArm(); env.easyCrashAt = -Infinity; stuckSt = {}; core.setArm(true, { holdThrottle: !!(o2 && o2.fromAuto) }); armAskMs = simMs; note('arm'); return true; };
  // The page's scope for the functions cut from it.
  const env = {
    core, cs, stick, WS, SAMPLE_US: A.SAMPLE_US, simClockMs: 0, threeD: false, coach: null, toast: (x) => note('toast', { text: x }),
    // the slide latch, contacts, the crash note
    mapRamps: W.ramps, coreRampOf: A.coreRampOf, tdContact: false, easyCrashAt: -Infinity, camShake: 0, bounce: nop, bfPortal: nop, simAudio: { contact: nop },
    tricks: Object.assign(Object.create(tricks), { noteCrash: () => { note('crash', { slide: page.slideOn(), armed: !!cs.armed }); return tricks.noteCrash(); } }),
    // the trick sample
    trickCs, trickSample: smp, trickLastUs: null, trickWasArmed: false, trickDisarmBy: '', trickDisarmSeen: '', trickDebug: null, gifCap: null,
    colliders: W.colliders, trickGaps: W.gaps, trickFrameW: () => frameW, CFG: { camDeg: 30 }, fpvFov: () => 90, camera: { aspect: 2.1 },
    // the radio and Easy mode's arm switch
    gpConnected: radio, gpName: gp.id, radioSwitches: radio ? Object.assign({ on: o.input === 'switches' }, RADIO_SWITCHES, o.angleSwitch ? {} : { turtle: null, angle: null }) : null, padIsRadio: () => radio, bfWantsEasyTurtle: () => false,
    switchAux: A.switchAux, auxMode: A.auxMode, armSwitchValue: TOUCH.armSwitchValue, easySwPrev: null, easySwOff: false, jsTurtle: null,
    tryArm: askArm, coreDisarm: () => core.setArm(false), syncTouchModeBtn: nop,
    // the run: which board, when it begins, what voids it
    qp: { flightMode: o.pageMode }, flightMode: o.pageMode, currentMap: W.mapId, currentBuild: { frameMm: 65 }, runBoardKey: T.runBoardKey, classId: RET.classId, PHYS_VER: RET.PHYS_VER, geoHash: T.geoHash, medalKey: T.medalKey,
    fsRun: { landMs: 0, acro: false, map: '', build: null, core: '', geoMap: '', geo: '', info: '', stale: false, staleSaid: false, staleWhy: 'armed', downOff: false, restMs: 0, landed: false },
    heldStart: { on: false, landMs: 0, said: false, flown: false }, packFlown: false, packCore: null, battCharge: 1, battV: 4.2, BATT_FULL: 4.2,
    easyArmState: {}, EASY_TURTLE_UP_Z: FEEL.EASY_TURTLE_UP_Z, FS_ARM_SWAP_UP_Z: 0.9, bodyUpZ, isLanded: S3.isLanded, throttleSafeToArm: S3.throttleSafeToArm || TOUCH.throttleSafeToArm, stuckNow: () => !!stuckSt.stuck, state: { pos: { x: 0, y: 0, z: 0 } }, curHeading: () => 0,
    placeQuadAt,
    fsRunShow: nop, replayOn: false, builderOn: false, runEndedShows: () => false, sayRunEnded: (why) => note('run-void', { why }),
  };
  const page = pageRules(env);
  // Every 4 ms of sim time: the page's sample into the detector.
  let nSample = 0;
  function onTrickSample() {
    page.onTrickSample();
    if (++nSample % o.sampleEvery === 0) {
      const s = trickCs, p = s.position, om = s.omega;
      samples.push({ t: simMs / 1000, x: -p.y, y: p.z, z: -p.x, speed: smp.speed, omega: Math.hypot(om.x, om.y, om.z), upZ: bodyUpZ(s.quaternion),
        clr: s.clearance, cf: s.contactFlags | 0, armed: s.armed, thr: stick.t, lat: tdLatch.latched ? 1 : 0, soc: s.soc, battV: s.battV });
    }
  }
  const onEvent = (e) => page.onCoreEvent(e);
  // The input's own arm control.
  function setArm(on) {
    if (radio) { gp.axes[4] = on ? 1 : -1; return; }
    if (on === page.coreArmed()) return;
    if (on) askArm(); else { page.noteTrickDisarm('button'); core.setArm(false); note('disarm', { reason: 'button' }); }
  }
  // The flight mode switched: on the radio's switch where it has one, else the page's button.
  function setMode(m) {
    if (page.switchesOn() && !page.pageOwnsAngle()) { gp.axes[5] = m === 'angle' ? 1 : -1; return; }
    if (env.flightMode === m) return;
    env.flightMode = env.qp.flightMode = m; core.setMode(m);
  }
  // The pilot.
  const segs = (script.segments || []).slice();
  const pilot = { hover: GAIN.hover };
  let seg = null, segT0 = 0, segState = null, nextDecision = 0;
  const ctxOf = () => {
    const s = AP.sceneState(cs);
    return {
      s, cs, hover: pilot.hover, segT: (simMs - segT0) / 1000,
      altHold: (yM, maxVy = 2) => {
        const vyDes = clamp((yM - s.p.y) * 2.5, -maxVy, maxVy);
        return thumbForThrottle(clamp(pilot.hover * (1 + 0.25 * (vyDes - s.v.y)) / Math.max(0.5, bodyUpZ(cs.quaternion)), 0, 1));
      },
    };
  };
  function startSeg() {
    seg = segs.shift() || null;
    segT0 = simMs; segState = {};
    if (!seg) return;
    note('seg', { seg: seg.kind, name: seg.name || '' });
    if (seg.kind === 'path') {
      const s = AP.sceneState(cs);
      const wps = [{ p: [s.p.x, s.p.y, s.p.z], v: Math.max(0.5, Math.hypot(s.v.x, s.v.y, s.v.z)) }];
      for (const w of seg.wps) wps.push({ p: [w[0], w[1], w[2]], v: w[3] });
      segState.path = AP.buildPath({ wps, yaw0: s.yaw, limits: { lat: 12, acc: 9, dec: 13 }, vEnd: seg.vEnd == null ? 2 : seg.vEnd, land: !!seg.land });
      segState.path[0].v = Math.max(segState.path[0].v, wps[0].v);
      segState.mem = { i: 0, hover: pilot.hover };
    }
  }
  function decide() {
    if (!seg) { target = { rx: 0, ry: 0, lx: 0, ly: thumbs.ly }; return; }
    const segMs = simMs - segT0;
    if (seg.kind === 'arm') {
      const sw = o.input === 'switches';   // its arm switch off, then on with the throttle down
      if (sw && !cs.armed) setArm(segMs > 700);
      if (o.input === 'radio-easy') setArm(true);   // Easy arms on the throttle, its switch back at arm
      if (segMs < 1100 || (sw && !cs.armed && segMs < 4000)) target = { rx: 0, ry: 0, lx: 0, ly: -1 };
      else { target = { rx: 0, ry: 0, lx: 0, ly: thumbForThrottle(0.55) }; if (cs.armed && cs.clearance > 0.05) startSeg(); else if (segMs > 4000) { note('arm-failed'); startSeg(); } }
      return;
    }
    // Set down at a point (metres, scene axes), nose at yaw (radians about the vertical), moving at vel
    // (scene m/s): the core's teleport, as test_sim_radio_arm.mjs places the quad. An Acro flight can't
    // fly the paths (they steer by tilt), so it is put where its element starts.
    if (seg.kind === 'place') {
      const [x, y, z] = seg.at, h = (seg.yaw || 0) / 2, v = seg.vel || [0, 0, 0];
      core.teleport({ x: -z, y: -x, z: y }, { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) }, { x: -v[2], y: -v[0], z: v[1] });
      note('place', { at: seg.at, yaw: seg.yaw || 0 });
      startSeg();
      return;
    }
    if (seg.kind === 'sticks') {
      const th = seg.thumbs(ctxOf());
      if (th.arm != null) setArm(!!th.arm);
      if (th.mode) setMode(th.mode);
      if (th.done) { startSeg(); return; }
      target = { rx: th.rx || 0, ry: th.ry || 0, lx: th.lx || 0, ly: th.ly };
      const m = Math.hypot(target.rx, target.ry);
      if (m > 1) { target.rx /= m; target.ry /= m; }
      if (segMs >= seg.ms) startSeg();
      return;
    }
    const s = AP.sceneState(cs);
    const want = trackTilt(segState.path, s, segState.mem, { maxTilt: Math.PI / 3, land: !!seg.land, dt: UPDATE_MS / 1000 });
    pilot.hover = segState.mem.hover;
    let rx = thumbFor(RM.stickForAngle(want.tr)), ry = thumbFor(RM.stickForAngle(want.tp));
    const m = Math.hypot(rx, ry);
    if (m > 1) { rx /= m; ry /= m; }
    target = { rx, ry, lx: thumbFor(-RM.stickForYawRate(want.w)), ly: thumbForThrottle(want.t) };
    if (seg.land && (cs.clearance <= 0.02 || (want.end && s.p.y - segState.path.at(-1).p.y < 0.05))) target.ly = -1;
    if (want.end || segMs > 30000) { if (!want.end) note('path-timeout'); startSeg(); }
  }
  // Main loop: 4 ms polls, a frame every 16 ms.
  core.getState(cs, 1);
  let wall = 0;
  for (let i = 0; i < 100; i++) { if (radio) stick.aux = page.bfRadioAux(gp, RADIO_MAP); const ts = core.stamp(wall); if (ts !== null) core.input(stick, ts); core.advance(POLL_MS, true, onEvent, null); wall += POLL_MS; core.anchor(wall); simMs = wall; }
  core.getState(cs, 1);
  startSeg();
  const slew = POLL_MS / (SLEW_S * 1000);
  while (simMs < o.maxS * 1000) {
    for (let k = 0; k < FRAME_MS / POLL_MS; k++) {
      const dt = POLL_MS / 1000;
      if (simMs >= nextDecision) { decide(); nextDecision = simMs + UPDATE_MS; }
      for (const ax of ['rx', 'ry', 'lx', 'ly']) thumbs[ax] += clamp(target[ax] - thumbs[ax], -slew, slew);
      const sh = touch(thumbs);
      stick.r = sh.r; stick.p = sh.p; stick.y = sh.y; stick.t = sh.t;
      // The keys' throttle is at 0 while their latch holds (keysHoverStep).
      if (o.input === 'keys' && tdLatch.latched && stick.t <= (tdHover.hover ?? seed) + S3.LATCH_LINE_MARGIN) stick.t = 0;
      // A radio: its throttle is the stick's, its AUX channels Betaflight's with the switches on.
      if (radio) { gp.axes[2] = 2 * stick.t - 1; stick.aux = page.bfRadioAux(gp, RADIO_MAP); }
      if (page.easyMode()) {
        page.tickEasyArmSwitch(gp);
        // The page's stuck test and Easy arm.
        const v = cs.velocity, w = cs.omega, speed = Math.hypot(v.x, v.y, v.z), omega = Math.hypot(w.x, w.y, w.z);
        stuckSt = page.slideDead() ? {} : FEEL.stepStuck(stuckSt, { upZ: bodyUpZ(cs.quaternion), clearanceM: cs.clearance, contactFlags: cs.contactFlags, speed, omega, twr: cs.twr, threeD: false }, dt);
        const stuck = !!stuckSt.stuck;
        const flipped = bodyUpZ(cs.quaternion) < FEEL.EASY_TURTLE_UP_Z && cs.clearance <= 0.04;
        const out = S3.stepEasyArm(easyArm, {
          t: stick.t, threeD: false, dt, armed: page.coreArmed(), autoArm: true, seenLow: o.input === 'keys', ready: true,
          landed: S3.isLanded({ clearanceM: cs.clearance, speed, omega }), crashed: flipped || simMs - env.easyCrashAt < 3000,
          blocked: flipped || (stuck && bodyUpZ(cs.quaternion) < FEEL.EASY_TURTLE_UP_Z), stuck,
        });
        easyArm = env.easyArmState = out.state;
        if (out.arm && !env.easySwOff) askArm({ fromAuto: true });
        else if (out.disarm) { if (out.reason === 'stuck') stuckSt = {}; env.easyCrashAt = -Infinity; page.noteTrickDisarm('easy-' + out.reason); core.setArm(false); note('disarm', { reason: out.reason }); }
      }
      // The touchdown latch's hover line and release.
      if (cs.armed && !radio) tdHover = S3.stepTouchHover(tdHover, { dt, t: stick.t, twr: cs.twr, clearance: cs.clearance, upZ: bodyUpZ(cs.quaternion), vz: cs.velocity.z, latched: !!tdLatch.latched, seed, soc: cs.soc });
      const line = (tdHover.hover ?? seed) + S3.LATCH_LINE_MARGIN;
      if (tdLatch.latched && (!cs.armed || stick.t > line)) tdLatch = S3.releaseTouchdownLatch(tdLatch, { hard: !cs.armed || o.input === 'keys' });
      const flown = tdLatch.latched ? { r: stick.r, p: stick.p, y: stick.y, t: 0 } : stick;
      const ts = core.stamp(wall);
      if (ts !== null) core.input(flown, ts);
      core.advance(POLL_MS, true, onEvent, onTrickSample);
      wall += POLL_MS; core.anchor(wall); simMs = wall;
      core.getState(cs, 1);
      env.simClockMs = simMs;
    }
    // Once a frame (syncStateFromCore): the slide latch on the frame's flags.
    page.noteSlideFlags(cs.contactFlags);
    // The touchdown latch, once a frame; a radio never latches.
    if (cs.armed && !radio) {
      const was = !!tdLatch.latched;
      tdLatch = S3.stepTouchdownLatch(tdLatch, { nowMs: simMs, up: stick.t > (tdHover.hover ?? seed) + S3.LATCH_LINE_MARGIN, hard: o.input === 'keys', contact: env.tdContact || (cs.contactFlags & 3) !== 0, vz: cs.velocity.z, z: cs.position.z, clearance: cs.clearance, hs: Math.hypot(cs.velocity.x, cs.velocity.y) });
      if (tdLatch.latched && !was) note('td-latch');
    } else tdLatch = {};
    env.tdContact = false;
    // An arm Betaflight has not taken in 300 ms is let go.
    if (cs.armed) armAskMs = null;
    else if (armAskMs != null && simMs - armAskMs > 300) { armAskMs = null; core.setArm(false); note('arm-refused', { flags: A.armingFlagNames(cs.armingDisableFlags) }); }
    // The page's run: begun at the first armed in-the-air frame, on the board of the mode flown.
    const idle = tricks.runState() === 'idle';
    if (o.noRun) env.heldStart.on = true;   // free flight: no run ever begins
    page.tickHeldStart(FRAME_MS);
    if (o.noRun) env.heldStart.on = true;
    page.fsRunTick(FRAME_MS);
    page.fsPackTick(FRAME_MS);
    const pop = tricks.popBusy() ? tricks.popText() : '';
    if (pop !== lastPop) { lastPop = pop; if (pop) pops.push({ t: +(simMs / 1000).toFixed(2), name: pop, run: tricks.runState() }); }
    if (hunt) { const s = AP.sceneState(cs).p, ev = GH.huntStep(hunt, { x: s.x * WS, y: s.y * WS, z: s.z * WS }); if (ev) note('gap-hunt', { text: 'GAP ' + ev.gap.toUpperCase() + ' · ' + ev.found + ' / ' + ev.total }); }
    const why = page.noRunWhy ? page.noRunWhy() : '';
    if (why !== lastWhy) { lastWhy = why; note('no-run', { why }); }
    if (idle && tricks.runState() === 'running') { runBegan = { t: simMs / 1000, ok: true, key: page.fsKey(page.fsMode()), angle: tricks.angleRun() }; runs.push(runBegan); note('run-begin', runBegan); }
    if (!seg && !segs.length) break;
  }
  return { samples, events, pops, runs, runState: tricks.runState(), angle: tricks.angleLog(), acro: tricks.acroLog(), runScore: tricks.runScore(), session: tricks.session(), runBegan, hullBelow, hover: pilot.hover };
}

// The round-4 perch flight (understand/matrix.mjs): from the start pad up and over to the perch, down
// to 0.5 m over it, a final descent at vfin to 1 cm over its top, then the thumb d under the hover it
// learnt for sitMs with the right stick let go.
export function perchScript(p, { d = 0.005, vfin = 0.4, sitMs = 3000 } = {}) {
  const H = Math.max(p.top + 1.0, 2.0);
  const appr = p.f === 'TOWER' && p.top < 5
    ? [[0, 3, 8, 3], [-2.5, 5.1, -2, 3], [-2.5, 5.1, -6.5, 2], [p.x, p.top + 0.5, p.z, 0.8]]
    : [[0, Math.min(H, 3), 9, 3], [p.x * 0.5, H, (p.z + 9) * 0.5, 3], [p.x, H, p.z + 1.5, 2], [p.x, p.top + 0.6, p.z, 0.8]];
  let ly = null;
  return { segments: [
    { kind: 'arm' },
    { kind: 'path', name: 'approach', wps: appr, vEnd: 0.2 },
    { kind: 'path', name: 'descend', wps: [[p.x, p.top + 0.5, p.z, 1.0], [p.x, p.top + 0.01, p.z, vfin]], vEnd: vfin, land: true },
    { kind: 'sticks', name: 'sit', ms: sitMs, thumbs: (c) => { if (ly == null) ly = thumbForThrottle(Math.max(0, c.hover - d)); return { rx: 0, ry: 0, lx: 0, ly }; } },
  ] };
}
