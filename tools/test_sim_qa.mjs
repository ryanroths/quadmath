// Regression tests for sim QA: track picker, boot URLs, flip toast, stamps.
// Node stdlib only: `node --test tools/test_sim_qa.mjs`
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  findTrackIn, resolveSimBoot, firstTrackForMap, startPad, normalizeTrack,
  BUILTIN_TRACK_FILES, SELECTED_TRACK_KEY, resolveFly, resolveTrackPick,
  persistableSelection, isFreestyleTrackId, isEphemeralTrackId, freestyleIdFor,
  loadSelected, saveSelected, MAPS, freestyleTrack, isLineTrackId, linkNeedsDev,
} from '../sim-tracks.js';
import { dailyLineFor } from '../sim-retention.js';
import { trickLineupText, TRICK_BY_ID } from '../sim-tricks.js';
import {
  shouldToastFlip, isStuckInverted, stepStuckHold, wantsTurtle, bodyUpZ, flipHintText,
  STUCK_HOLD_S,
} from '../sim-feel.js';
import { QuadPhysics, PRESETS } from '../quadphysics.js';
import { mapThrottle3d } from '../sim-3d.js';
import { MAP_LOOKS } from '../sim-maps.js';
import { CROSSHAIR_KEY, loadCrosshairOn, saveCrosshairOn } from '../sim-looks.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const simSrc = existsSync(join(root, 'sim.html')) ? readFileSync(join(root, 'sim.html'), 'utf8') : '';
const files = BUILTIN_TRACK_FILES.map((m) =>
  normalizeTrack(JSON.parse(readFileSync(join(root, m.file), 'utf8')))
);

test('every guide link in SIM-LINKS.md lands on its own map (dev maps carry &dev=1)', () => {
  const doc = readFileSync(join(root, 'SIM-LINKS.md'), 'utf8');
  const links = [...doc.matchAll(/https:\/\/quadmath\.com\/sim\.html\?[^\s"<>`]+/g)].map((x) => x[0].replace(/&amp;/g, '&'));
  assert.ok(links.length >= 10, 'snippet and examples found');
  for (const link of links) {
    const p = new URL(link).searchParams;
    const dev = p.get('dev') === '1';
    const trackMap = p.get('track') && (BUILTIN_TRACK_FILES.find((t) => t.id === p.get('track')) || {}).map;
    const want = trackMap || p.get('map');
    assert.ok(want, link + ' names a map or a known track');
    const r = resolveSimBoot({ map: p.get('map'), track: p.get('track') }, null, files, { dev });
    assert.equal(r.closedMap, undefined, link + ' needs &dev=1');
    assert.equal(r.map, want, link);
  }
});

test('COPY RATES LINK adds &dev=1 exactly when the link would otherwise land on The Rig', () => {
  for (const m of MAPS) {
    const tracks = [freestyleIdFor(m.id), ...files.filter((t) => t.map === m.id).map((t) => t.id)];
    for (const track of tracks) {
      const closed = resolveSimBoot({ map: m.id, track }, null, files, { dev: false }).closedMap !== undefined;
      assert.equal(linkNeedsDev(m.id, track), closed, m.id + ' / ' + track);
    }
  }
  // Generated session courses open on their own map without the flag.
  assert.equal(linkNeedsDev('garage', 'daily-2026-11-02'), false);
  assert.equal(linkNeedsDev('room', 'room-practice'), false);
  // The copy button passes it (COPY BUILD LINK went with Your build).
  assert.equal((simSrc.match(/dev:linkNeedsDev\(currentMap,shareTrackParam\(\)\)/g) || []).length, 1);
});

test('findTrack(null) does not match Sofa Slalom via String(null)', () => {
  assert.equal(findTrackIn(null, files), null);
  assert.equal(findTrackIn('null', files), null);
  assert.equal(resolveSimBoot({ map: 'living' }, null, files).track, 'living-freestyle');
  assert.equal(resolveSimBoot({ map: 'office' }, null, files).track, 'office-freestyle');
  assert.equal(resolveSimBoot({ map: 'room' }, null, files).track, 'room-freestyle');
  assert.equal(firstTrackForMap('gym', files).id, 'gym-court');
});

test('?map=&track= mismatch uses the track map; unknown map is not saved', () => {
  const mis = resolveSimBoot({ map: 'city', track: 'living-sofa' }, null, files);
  assert.equal(mis.map, 'living');
  assert.equal(mis.track, 'living-sofa');
  const unk = resolveSimBoot({ map: 'nope' }, { map: 'garage', track: 'garage-bench' }, files);
  assert.equal(unk.unknownMap, true);
  assert.equal(unk.save, false);
  assert.equal(unk.map, 'rig');
  assert.equal(unk.track, 'rig-freestyle');
  const rest = resolveSimBoot({}, { map: 'garage', track: 'garage-bench' }, files);
  assert.equal(rest.map, 'garage');
  assert.equal(rest.track, 'garage-freestyle');
  assert.equal(rest.restored, true);
  const early = resolveSimBoot({}, { map: 'garage', track: 'garage-bench' }, []);
  assert.equal(early.map, 'garage');
  assert.equal(early.track, 'garage-freestyle');
});

test('Mesa Zigzag start pad is at the zigzag, not City Loop origin', () => {
  const zig = files.find((t) => t.id === 'city-zigzag');
  const pad = startPad(zig);
  assert.ok(Math.hypot(pad.x - 210, pad.z + 345) < 40, 'near zigzag gate 0');
  assert.ok(Math.hypot(pad.x, pad.z - 20) > 200, 'not city historic pad');
  assert.ok(Number.isFinite(pad.yaw));
});

function flipSample(qp, extra) {
  const upZ = bodyUpZ(qp.quaternion);
  const clearanceM = qp.position.z;
  return {
    upZ,
    clearanceM,
    contact: clearanceM <= 0.02,
    speed: Math.hypot(qp.velocity.x, qp.velocity.y, qp.velocity.z),
    omega: Math.hypot(qp.omega.x, qp.omega.y, qp.omega.z),
    armed: qp.armed,
    ...(extra || {}),
  };
}

function anyToast(qp, seconds, stepFn) {
  const dt = 1 / qp.physicsHz;
  let held = 0;
  let toasted = false;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    if (stepFn) stepFn(qp, dt, i);
    else qp.step(dt, { roll: 0, pitch: 0, yaw: 0 }, 0, { r: 0, p: 0, y: 0 });
    const info = flipSample(qp);
    held = stepStuckHold(held, info, dt);
    if (shouldToastFlip({ ...info, heldS: held })) toasted = true;
  }
  return toasted;
}

function invertQuat() {
  // 180° about body X: body +Z → world −Z
  return { x: 1, y: 0, z: 0, w: 0 };
}

test('FLIPPED toast is only a stuck-on-the-deck hint', () => {
  assert.equal(shouldToastFlip({ upsideDown: true, armed: true, speed: 8, height: 2 }), false);
  assert.equal(shouldToastFlip({
    upZ: -1, clearanceM: 2, speed: 0, omega: 0, heldS: 2, armed: true,
  }), false, 'inverted hang in the air');
  assert.equal(shouldToastFlip({
    upZ: -1, clearanceM: 0.01, contact: true, speed: 6, omega: 0, heldS: 2, armed: true,
  }), false, 'inverted dive still moving');
  assert.equal(shouldToastFlip({
    upZ: -1, clearanceM: 0.01, contact: true, speed: 0.05, omega: 8, heldS: 2, armed: true,
  }), false, 'still flipping on the floor');
  assert.equal(shouldToastFlip({
    upZ: -1, clearanceM: 0.01, contact: true, speed: 0.05, omega: 0.2, heldS: 0.4, armed: true,
  }), false, 'not held long enough');
  assert.equal(shouldToastFlip({
    upZ: -1, clearanceM: 0.01, contact: true, speed: 0.05, omega: 0.2, heldS: STUCK_HOLD_S, armed: true,
  }), true, 'stuck inverted on the floor');
  assert.equal(isStuckInverted({
    upZ: -0.4, clearanceM: 0.01, contact: true, speed: 0, omega: 0,
  }), false, 'up vector not inverted enough');
});

test('FLIPPED toast names the way out that works on this core and input', () => {
  assert.equal(flipHintText({ core: 'js', armed: true }), 'FLIPPED — FULL THROTTLE + HARD ROLL · R RESPAWNS');
  assert.equal(flipHintText({ core: 'js', armed: false }), 'FLIPPED — ARM, THEN FULL THROTTLE + HARD ROLL · R RESPAWNS');
  assert.equal(flipHintText({ core: 'js', armed: true, touch: true }), 'FLIPPED — FULL THROTTLE + HARD ROLL · OR RESPAWN');
  assert.equal(flipHintText({ core: 'js', threeD: true }), 'FLIPPED — R TO RESPAWN', '3D has no turtle');
  // bf, page-driven aux (keyboard, touch, a gamepad): the gesture, or an arm.
  assert.equal(flipHintText({ core: 'bf', flipAux: 3, armed: true }), 'FLIPPED — FULL THROTTLE + HARD ROLL · R RESPAWNS');
  assert.equal(flipHintText({ core: 'bf', flipAux: 3, armed: false }), 'FLIPPED — ARM, THEN ROLL · R RESPAWNS');
  // bf with a radio: Betaflight's crash flip on the diff's switch.
  assert.equal(flipHintText({ core: 'bf', radio: true, flipAux: 3, armed: false }), 'FLIPPED — AUX3 ON, ARM, ROLL · R RESPAWNS');
  assert.equal(flipHintText({ core: 'bf', radio: true, flipAux: 3, armed: true }), 'FLIPPED — DISARM, AUX3 ON, ARM, ROLL · R RESPAWNS');
  assert.equal(flipHintText({ core: 'bf', radio: true, flipAux: null }), 'FLIPPED — NO TURTLE SWITCH IN THE DIFF · R RESPAWNS');
  assert.equal(flipHintText({ core: 'bf', flipAux: null, armed: true }), 'FLIPPED — NO TURTLE SWITCH IN THE DIFF · R RESPAWNS');
});

test('full flip, roll, inverted hang, and inverted dive never toast', () => {
  const flip = new QuadPhysics(PRESETS.whoop65);
  flip.setFlightMode('acro');
  flip.setPhysicsHz(500);
  flip.reset({ x: 0, y: 0, z: 2 });
  flip.arm();
  assert.equal(anyToast(flip, 0.55, (qp, dt) => {
    qp.step(dt, { roll: 13, pitch: 0, yaw: 0 }, 0.4, { r: 1, p: 0, y: 0 });
  }), false, 'full flip');

  const roll = new QuadPhysics(PRESETS.whoop65);
  roll.setFlightMode('acro');
  roll.setPhysicsHz(500);
  roll.reset({ x: 0, y: 0, z: 2 });
  roll.arm();
  assert.equal(anyToast(roll, 0.35, (qp, dt) => {
    qp.step(dt, { roll: 8, pitch: 0, yaw: 0 }, 0.4, { r: 0.6, p: 0, y: 0 });
  }), false, 'roll');

  const hang = new QuadPhysics(PRESETS.whoop65);
  hang.setFlightMode('acro');
  hang.setThreeD(true);
  hang.setPhysicsHz(500);
  hang.reset({ x: 0, y: 0, z: 3 });
  hang.quaternion = invertQuat();
  hang.arm();
  const rev = mapThrottle3d(0.12);
  assert.equal(anyToast(hang, 2.0, (qp, dt) => {
    qp.step(dt, { roll: 0, pitch: 0, yaw: 0 }, rev, { r: 0, p: 0, y: 0 });
  }), false, '2 s inverted hang');

  const dive = new QuadPhysics(PRESETS.whoop65);
  dive.setFlightMode('acro');
  dive.setPhysicsHz(500);
  dive.reset({ x: 0, y: 0, z: 6 });
  dive.quaternion = invertQuat();
  dive.velocity.z = -8;
  dive.arm();
  assert.equal(anyToast(dive, 0.45, (qp, dt) => {
    qp.step(dt, { roll: 0, pitch: 0, yaw: 0 }, 0.2, { r: 0, p: 0, y: 0 });
  }), false, 'inverted dive');
});

test('upside down resting on the floor for 1.5 s does toast', () => {
  const qp = new QuadPhysics(PRESETS.whoop65);
  qp.setFlightMode('acro');
  qp.setPhysicsHz(500);
  qp.reset({ x: 0, y: 0, z: 0.01 });
  qp.quaternion = invertQuat();
  qp.velocity.x = 0; qp.velocity.y = 0; qp.velocity.z = 0;
  qp.omega.x = 0; qp.omega.y = 0; qp.omega.z = 0;
  qp.arm();
  const dt = 1 / qp.physicsHz;
  let held = 0;
  let toasted = false;
  for (let i = 0; i < Math.round(1.7 / dt); i++) {
    qp.step(dt, { roll: 0, pitch: 0, yaw: 0 }, 0, { r: 0, p: 0, y: 0 });
    qp.velocity.x = 0; qp.velocity.y = 0; qp.velocity.z = 0;
    qp.omega.x = 0; qp.omega.y = 0; qp.omega.z = 0;
    qp.position.z = Math.min(qp.position.z, 0.012);
    qp.quaternion = invertQuat();
    const info = flipSample(qp, { contact: true, clearanceM: 0.01 });
    held = stepStuckHold(held, info, dt);
    if (shouldToastFlip({ ...info, heldS: held })) toasted = true;
  }
  assert.equal(toasted, true);
  assert.ok(held >= STUCK_HOLD_S);
});

test('turtle wants full throttle + extreme roll only when inverted on the deck', () => {
  const grounded = { upZ: -1, clearanceM: 0.01, contact: true, armed: true, throttle: 0.95, rollStick: 0.9 };
  assert.equal(wantsTurtle(grounded), true);
  assert.equal(wantsTurtle({ ...grounded, armed: false }), false);
  assert.equal(wantsTurtle({ ...grounded, threeD: true }), false);
  assert.equal(wantsTurtle({ ...grounded, upZ: 0.8 }), false);
  assert.equal(wantsTurtle({ ...grounded, clearanceM: 2, contact: false }), false);
  assert.equal(wantsTurtle({ ...grounded, throttle: 0.4 }), false);
  assert.equal(wantsTurtle({ ...grounded, rollStick: 0.2 }), false);
});

test('gym court lighting is bright enough to read the floor', () => {
  assert.ok(MAP_LOOKS.gym.hemi >= 0.5);
  assert.ok(MAP_LOOKS.gym.env >= 0.65);
  assert.ok(MAP_LOOKS.gym.bg >= 0.4);
});

test('sim.html wires picker rebuild, boot restore, and query-build no-save', () => {
  assert.ok(simSrc.includes('function setActiveTrack'));
  const active = simSrc.slice(
    simSrc.indexOf('function setActiveTrack'),
    simSrc.indexOf('function toggleStartMenu'),
  );
  assert.ok(active.includes('spawnTrackData') || active.includes('spawnCityRaces'), 'rebuild gates');
  assert.ok(active.includes('resetQuad()'), 'respawn on the picked track');
  assert.ok(active.includes('loadGhost') && active.includes('loadHostedGhost'), 'ghost load');
  assert.ok(simSrc.includes('resolveSimBoot') && simSrc.includes('loadSelected()'));
  const boot = simSrc.slice(
    simSrc.indexOf('function applyQueryBoot'),
    simSrc.indexOf('function publishTracks'),
  );
  assert.ok(boot.includes("applyBuild(decoded,{save:false,announce:true,boot:true})"));
  assert.ok(boot.includes('boot.unknownMap'));
  assert.ok(boot.includes('already'), 'do not resetQuad/toast RESET on a no-op city reload');
  assert.ok(boot.includes('parseThreeDQuery') || boot.includes("q.get('3d')"));
  const modeAt = boot.indexOf("q.get('mode')");
  const presetAt = boot.indexOf("q.get('preset')");
  const ratesAt = boot.indexOf("q.get('rates')");
  const drillAt = boot.indexOf("q.get('drill')");
  assert.ok(modeAt >= 0 && presetAt >= 0 && ratesAt >= 0 && drillAt >= 0);
  assert.ok(modeAt < presetAt && presetAt < ratesAt && ratesAt < drillAt, 'mode → preset → rates → drill');
  assert.ok(boot.includes('applyRatePreset') && boot.includes('decodeRates'));
  assert.ok(!boot.slice(presetAt, drillAt).includes('setTune'), 'URL rates/preset must not apply PIDs');
  assert.ok(!boot.slice(presetAt, drillAt).includes('saveRates'), 'query rates/preset are session-only');
  assert.ok(simSrc.includes('id="btnRatesShare"') && simSrc.includes('COPY RATES LINK'));
  assert.ok(simSrc.includes('RATE_CARDS'));
  assert.ok(!/from\s+["'].*tune-database\.js/.test(simSrc), 'do not import tune-database.js for cards');
  assert.ok(simSrc.includes('feel.noteFlip({'));
  assert.ok(simSrc.includes('clearanceM') && simSrc.includes('bodyUpZ'));
  assert.ok(simSrc.includes('wantsTurtle'));
  assert.ok(!/Math\.abs\(att\.roll\)>2\.0/.test(simSrc), 'old mid-flip |roll|>2 trigger must be gone');
  assert.deepEqual(simSrc.match(/content\/guides\/[^"']*/g), ['content/guides/tiny-whoop-simulator-guide.html'], 'the one guide link in sim.html is the simulator guide');
  assert.ok(simSrc.includes(SELECTED_TRACK_KEY) || simSrc.includes('loadSelected'));
});

test('L1 L2 L3 query boot is session-only and runs once', () => {
  assert.ok(simSrc.includes('let queryBooted=false') || simSrc.includes('let queryBooted = false'));
  assert.ok(simSrc.includes('if(queryBooted||!tracksReady)return') || simSrc.includes('if (queryBooted || !tracksReady) return'));
  assert.ok(simSrc.includes("setFlightMode(modeRaw,false)") || simSrc.includes('setFlightMode(modeRaw, false)'));
  assert.ok(simSrc.includes("setMap(d.map,d.track,{save:false})") || simSrc.includes("setMap(d.map, d.track, { save: false })"));
});

test('L5 Esc in a drill opens the Coach picker', () => {
  const esc = simSrc.slice(simSrc.indexOf("if(e.key==='Escape')"), simSrc.indexOf("if(e.key==='Tab')"));
  // Through leaveDrillToPicker (2b, 2026-12-14): the picker's menu first, so a live drill ends where it opens.
  assert.ok(esc.includes('leaveDrillToPicker()'));
  const leave = simSrc.slice(simSrc.indexOf('function leaveDrillToPicker('), simSrc.indexOf('function openCoachPicker('));
  assert.ok(leave.includes('openCoachPicker()'));
  assert.ok(leave.includes('coach.cancel()'));
});

function memStore(seed) {
  const mem = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    keys: () => [...mem.keys()],
  };
}

test('Show crosshair defaults off and persists quadmathSimCrosshair', () => {
  assert.equal(CROSSHAIR_KEY, 'quadmathSimCrosshair');
  assert.equal(loadCrosshairOn(memStore()), false);
  assert.equal(loadCrosshairOn(null), false);
  const store = memStore();
  assert.equal(saveCrosshairOn(true, store), true);
  assert.equal(store.getItem(CROSSHAIR_KEY), '1');
  assert.deepEqual(store.keys(), [CROSSHAIR_KEY]);
  assert.equal(loadCrosshairOn(store), true);
  saveCrosshairOn(false, store);
  assert.equal(store.getItem(CROSSHAIR_KEY), '0');
  assert.equal(loadCrosshairOn(store), false);
  assert.ok(simSrc.includes('Show crosshair'));
  assert.ok(simSrc.includes('id="cbCrosshair"'));
  assert.ok(!/id="cbCrosshair"[^>]*\bchecked\b/.test(simSrc), 'Show crosshair defaults off');
  assert.ok(simSrc.includes('#crosshair.on'));
  assert.ok(simSrc.includes('applyCrosshair()'));
  assert.ok(simSrc.includes('loadCrosshairOn') && simSrc.includes('saveCrosshairOn'));
  assert.ok(simSrc.includes('CROSSHAIR_KEY') || simSrc.includes('quadmathSimCrosshair'));
});

test('M2 leaderboard names render via textContent not innerHTML', () => {
  assert.ok(simSrc.includes('function renderBoardBody'));
  assert.ok(simSrc.includes("b.textContent=(i+1)+' '+sanitizePilotName(r.name)") || simSrc.includes('b.textContent=(i+1)+\' \'+sanitizePilotName(r.name)'));
  assert.equal(simSrc.includes('boardHtml('), false);
});

test('boot and Fly are last-map freestyle; room/daily cannot lock routing', () => {
  assert.equal(isFreestyleTrackId('city-freestyle'), true);
  assert.equal(isEphemeralTrackId('room-practice'), true);
  assert.equal(freestyleIdFor('city'), 'city-freestyle');
  assert.deepEqual(resolveFly(null), { map: 'rig', track: 'rig-freestyle', mode: 'free' });
  assert.equal(resolveFly({ map: 'trainer', track: 'trainer-slalom' }).track, 'trainer-freestyle');
  assert.equal(resolveSimBoot({}, null, files).track, 'rig-freestyle');
  const roomQuery = resolveSimBoot({ track: 'room-practice' }, { map: 'city', track: 'city-loop' }, files);
  assert.equal(roomQuery.map, 'room', 'track=room-practice must not boot City');
  assert.equal(roomQuery.track, 'room-practice');
  assert.equal(roomQuery.save, false);
  assert.equal(roomQuery.mode, 'race');
  assert.equal(resolveSimBoot({ map: 'room', track: 'room-practice' }, null, files).track, 'room-practice');
  assert.equal(resolveSimBoot({}, { map: 'room', track: 'room-practice' }, files).track, 'room-freestyle');
  assert.equal(resolveSimBoot({}, { map: 'gym', track: 'daily-2026-10-18' }, files).map, 'gym');
  assert.equal(resolveSimBoot({}, { map: 'gym', track: 'daily-2026-10-18' }, files).track, 'gym-freestyle');
  assert.equal(resolveSimBoot({ track: 'living-sofa' }, { map: 'room', track: 'room-practice' }, files).track, 'living-sofa');
  assert.equal(resolveSimBoot({ map: 'office', track: 'office-hallway' }, null, files).track, 'office-hallway');
  const pick = resolveTrackPick('warehouse', 'warehouse-catwalk', files);
  assert.equal(pick.map, 'warehouse');
  assert.equal(pick.track, 'warehouse-catwalk');
  assert.equal(pick.mode, 'race');
  assert.equal(resolveTrackPick('backyard', 'freestyle', files).track, 'backyard-freestyle');
  assert.equal(persistableSelection({ map: 'room', track: 'room-practice' }).track, 'room-freestyle');
  const store = memStore();
  saveSelected({ map: 'trainer', track: 'daily-2026-10-18' }, store);
  assert.equal(loadSelected(store).track, 'trainer-freestyle');
  assert.equal(loadSelected(store).mode, 'free');
  assert.equal(normalizeTrack({ id: 'city-freestyle', map: 'city', freestyle: true, gates: [] }).gates.length, 0);
});

test('every catalog map and freestyle row boots without falling back to city', () => {
  for (const m of MAPS) {
    const id = freestyleIdFor(m.id);
    assert.equal(isFreestyleTrackId(id), true, id);
    const t = freestyleTrack(m.id);
    assert.equal(t.map, m.id);
    assert.equal(t.id, id);
    assert.equal(t.gates.length, 0);
    assert.ok(t.start && Number.isFinite(t.start.y), id + ' start');
    const boot = resolveSimBoot({ track: id }, null, files);
    assert.equal(boot.map, m.id, id + ' boot map');
    assert.equal(boot.track, id, id + ' boot track');
    const fly = resolveFly({ map: m.id, track: firstTrackForMap(m.id, files) && firstTrackForMap(m.id, files).id });
    assert.equal(fly.map, m.id);
    assert.equal(fly.track, id);
    const race = files.find((x) => x.map === m.id && !x.freestyle);
    if (race) {
      const pick = resolveTrackPick(m.id, race.id, files);
      assert.equal(pick.map, m.id);
      assert.equal(pick.mode, 'race');
    }
  }
});

test('sim.html Fly/Freestyle, map switching, and Esc leave a race', () => {
  assert.ok(simSrc.includes('function startFreestyle'));
  assert.ok(simSrc.includes('function leaveRace'));
  assert.ok(simSrc.includes('id="menuFreestyle"'));
  assert.ok(simSrc.includes('id="btnFreestyle"'));
  assert.ok(simSrc.includes('FREESTYLE THIS MAP'));
  assert.ok(simSrc.includes('startFreestyle()'));
  assert.ok(simSrc.includes('startFreestyle(currentMap)'));
  const fly = simSrc.slice(simSrc.indexOf('function wireLooksUI'), simSrc.indexOf('document.getElementById(\'menuTracks\')'));
  assert.ok(fly.includes('startFreestyle'));
  assert.equal(fly.includes("toast('Space to arm"), false, 'Fly must not only hide the menu');
  const picker = simSrc.slice(simSrc.indexOf('function openTrackPicker'), simSrc.indexOf('const builder='));
  const mapClick = picker.slice(picker.indexOf('track-maps'), picker.indexOf('track-list [data-tid]'));
  assert.equal(mapClick.includes('setMap('), false, 'browsing map tabs must not load/save a track');
  assert.ok(simSrc.includes('function flyPickedTrack'), 'race rows start a session');
  assert.ok(picker.includes('flyPickedTrack(pickerMap,id)'), 'picking a row flies that map+track');
  const flyPick = simSrc.slice(simSrc.indexOf('function flyPickedTrack'), simSrc.indexOf('function flyDailyLine'));
  assert.ok(flyPick.includes('hideMenuLayer()'));
  assert.ok(flyPick.includes('toggleStartMenu(false)'));
  assert.ok(flyPick.includes('sessionLive=true'));
  assert.ok(flyPick.includes('setMap(mapId,id)'));
  assert.ok(flyPick.includes('leaveRace()'));
  assert.ok(flyPick.includes('startFreestyle(mapId)'));
  const esc = simSrc.slice(simSrc.indexOf("if(e.key==='Escape')"), simSrc.indexOf("if(e.key==='Tab')"));
  assert.ok(esc.includes('leaveRace()'));
  assert.ok(simSrc.includes('wantFree') || simSrc.includes('isFreeFlight'));
  assert.ok(simSrc.includes("gateUI.textContent='FREESTYLE'") || simSrc.includes('FREESTYLE'));
});

test('named tracks are lines; city stays 3-lap; HUD and ghost stay wired', () => {
  for (const id of [
    'garage-bench', 'garage-rafters', 'garage-shelf', 'garage-orbit', 'garage-door',
    'warehouse-racks', 'warehouse-rafters',
    'living-sofa', 'living-under', 'living-rafters', 'living-circuit',
    'office-under', 'office-rafters', 'office-cubicles', 'office-hallway', 'office-desks',
    'gym-under', 'gym-rafters', 'gym-court', 'gym-bleachers', 'gym-hoops',
    'city-inside', 'city-spins',
    'backyard-gate', 'backyard-pool', 'backyard-alley', 'backyard-spin',
  ]) {
    assert.equal(isLineTrackId(id), true, id);
  }
  assert.equal(isLineTrackId('living-freestyle'), false);
  assert.equal(isLineTrackId('office-freestyle'), false);
  assert.equal(isLineTrackId('gym-freestyle'), false);
  assert.equal(isLineTrackId('backyard-freestyle'), false);
  assert.equal(isLineTrackId(0), false);
  assert.equal(isLineTrackId('city-loop'), false);
  assert.ok(simSrc.includes('isLineTrackId'));
  assert.ok(simSrc.includes('afterLinePass'));
  assert.ok(simSrc.includes('function addFinishMarker'));
  assert.ok(simSrc.includes("toast('LINE START')"));
  assert.ok(simSrc.includes("toast('RUN START — LAP 1/'+RUN_LAPS)"));
  assert.ok(simSrc.includes('function lineHudHtml'));
  assert.ok(simSrc.includes('fmtSignedDelta'));
  assert.ok(simSrc.includes('LINE_GHOST_HZ'));
  assert.ok(simSrc.includes('ghostSampleDue'));
  assert.ok(simSrc.includes('downsampleGhost'));
  assert.ok(simSrc.includes('demoLineGhostForShot'));
  assert.ok(simSrc.includes('quadmathSimGhost_') || simSrc.includes('ghostStorageKey'));
  assert.ok(simSrc.includes('tricks.setActive'));
  assert.ok(simSrc.includes('syncSecrets'));
  assert.ok(!simSrc.includes('ryflyBestLap') && !simSrc.includes('ryflyGhost'));
  const line = dailyLineFor('2026-10-21');
  assert.equal(isLineTrackId(line.trackId), true);
  assert.ok(simSrc.includes('function flyDailyLine'));
  assert.ok(simSrc.includes('function openDailyLineCard'));
  assert.ok(simSrc.includes("q.get('dailyline')"));
  assert.ok(simSrc.includes('DAILY_LINE_KEY') || simSrc.includes('loadDailyLine'));
  assert.ok(simSrc.includes('dailyLineTricks') || simSrc.includes('trickLineupText'));
  assert.ok(trickLineupText().includes('Ham Spin'));
  assert.equal(TRICK_BY_ID.ham.name, 'Ham Spin');
  assert.ok(simSrc.includes('Ham Spin'));
});

test('backyard lines exist and picker race click starts a session', () => {
  const yard = files.filter((t) => t.map === 'backyard' && !t.freestyle);
  assert.deepEqual(yard.map((t) => t.id), [
    'backyard-gate', 'backyard-pool', 'backyard-alley', 'backyard-spin',
  ]);
  for (const t of yard) {
    assert.equal(isLineTrackId(t.id), true, t.id);
    assert.ok(t.gates.length >= 2, t.id + ' gates');
    const pick = resolveTrackPick('backyard', t.id, files);
    assert.equal(pick.map, 'backyard');
    assert.equal(pick.track, t.id);
    assert.equal(pick.mode, 'race');
  }
  assert.ok(simSrc.includes('function flyPickedTrack'));
  assert.ok(simSrc.includes('flyPickedTrack(pickerMap,id)'));
  assert.ok(simSrc.includes("Tap a race to fly it"));
});

test('whoop garage and replay cam stay on sim files', () => {
  assert.ok(simSrc.includes('id="menuWhoop"'));
  assert.ok(simSrc.includes('function openWhoopCard'));
  assert.ok(simSrc.includes('function startReplay'));
  assert.ok(simSrc.includes('function applyReplayCam'));
  assert.ok(simSrc.includes('function demoReplayForShot'));
  assert.ok(simSrc.includes('id="replayHud"'));
  assert.ok(simSrc.includes('data-replay-cam="chase"'));
  assert.ok(simSrc.includes('data-replay-cam="orbit"'));
  assert.ok(simSrc.includes('data-replay-cam="fpv"'));
  assert.ok(simSrc.includes('id="replayClip"'));
  assert.ok(!simSrc.toLowerCase().includes('webfpv.com'));
});
