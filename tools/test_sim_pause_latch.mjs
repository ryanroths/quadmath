// The pause-menu latch (2b, rulings 2026-12-14): every clock-holder ends a
// live timed run, says why once (RUN ENDED · MENU / REPLAY / TAB HIDDEN /
// CONTROLLER CHANGED / PAUSED), and held off the ground no run begins until
// the quad has landed (supported from below and upright for 0.5 s, or
// disarmed on the ground; a ceiling or a wall never counts). Free flight only
// pauses. The page's own functions run here in Node, its names stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');

function slice(from, lastFn) {
  const a = html.indexOf(from);
  const w = html.indexOf(lastFn, a);
  assert.ok(a > 0 && w > a, 'found: ' + from + ' .. ' + lastFn);
  return html.slice(a, html.indexOf('\n}\n', w) + 3);
}

// The holds and the run end: RUN_ENDED .. onVisibility.
function holdRig() {
  const k0 = html.indexOf("const RUN_ENDED='RUN ENDED · ';");
  const k1 = html.indexOf("let runEndedHidden='',resultAskWait=null;\n", k0);
  assert.ok(k0 > 0 && k1 > k0, 'the holds\' state');
  const holdState = html.slice(k0, k1) + "let runEndedHidden='',resultAskWait=null;\n";
  const src = holdState + slice('// Every clock-holder during a timed run', 'function onVisibility(){');
  const env = {
    runActive: false, fs: 'idle', fsLeft: 30, drill: 'idle', hidden: false, menuOpen: false, builderOn: false, replayOn: false, prompt: false,
    calls: [], toasts: [], holds: 0, text: '', opacity: '', action: false, now: 1000,
  };
  const page = {
    get runActive() { return env.runActive; }, get builderOn() { return env.builderOn; }, get replayOn() { return env.replayOn; },
    leaveRace: () => { env.calls.push('leaveRace'); env.runActive = false; },
    updateLapOSD: () => { env.calls.push('updateLapOSD'); },
    holdStartFlying: () => { env.holds++; },
    tricks: {
      runState: () => env.fs,
      voidRun: (why) => { env.calls.push('voidRun:' + why); if (env.fs !== 'running') return false; if (env.fsLeft <= 0) { env.fs = 'done'; return false; } env.fs = 'idle'; return true; },
    },
    coach: { isActive: () => env.drill !== 'idle', phase: () => env.drill, cancel: () => { env.calls.push('coach.cancel'); env.drill = 'idle'; } },
    feel: { get promptOpen() { return env.prompt; } },
    performance: { now: () => env.now },
    toast: (m) => { env.toasts.push(m); env.text = m; env.opacity = '1'; },
    toastEl: { get textContent() { return env.text; }, classList: { contains: (c) => c === 'has-action' && env.action },
      style: { get opacity() { return env.opacity; } } },
    document: { get hidden() { return env.hidden; }, body: { classList: { contains: (c) => c === 'menu-open' && env.menuOpen } } },
  };
  // eslint-disable-next-line no-new-func
  const fns = new Function('page', `with (page) { ${src} return { endTimedRun, timedRunLive, coachLive, holdBegins, watchHolds, watchGap, onVisibility, HOLD_GAP_MS, LOAD_GRACE_MS }; }`)(page);
  return { env, ...fns };
}

test('every way into the menu, a replay, the controller card: a live gate run ends there, said once with its reason; free flight only holds', () => {
  for (const [hold, why, answer] of [
    [(e) => { e.menuOpen = true; }, 'MENU'],
    [(e) => { e.builderOn = true; }, 'MENU'],
    [(e) => { e.replayOn = true; }, 'REPLAY'],
    [(e) => { e.prompt = true; }, 'CONTROLLER CHANGED', (e) => { e.prompt = false; }],
  ]) {
    const r = holdRig();
    r.env.runActive = true;
    r.watchHolds();
    assert.deepEqual(r.env.toasts, [], 'nothing before the hold');
    hold(r.env);
    r.watchHolds(); r.watchHolds();
    if (answer) { // ended under the controller card: said once it is answered (0.8 s on, after the answer's own lines), not under it
      assert.deepEqual(r.env.toasts, [], why + ': not under the card');
      answer(r.env); r.watchHolds();
      r.env.now += 799; r.watchHolds();
      assert.deepEqual(r.env.toasts, [], why + ': the answer\'s own lines first');
      r.env.now += 1; r.watchHolds(); r.watchHolds();
    }
    assert.deepEqual(r.env.calls, ['leaveRace', 'updateLapOSD', 'voidRun:' + why.toLowerCase()], why + ': left, lap panel drawn');
    assert.deepEqual(r.env.toasts, ['RUN ENDED · ' + why], why + ': said once');
    assert.equal(r.env.holds, 1, why + ': the latch asked once, on the edge');
  }
  // Free flight: the hold is noted (the latch, if off the ground), nothing said.
  const r = holdRig();
  r.env.menuOpen = true; r.watchHolds();
  assert.deepEqual(r.env.toasts, []);
  assert.equal(r.env.holds, 1);
  // Closed and opened again: each opening is a hold.
  r.env.menuOpen = false; r.watchHolds(); r.env.menuOpen = true; r.watchHolds();
  assert.equal(r.env.holds, 2);
});

test('the 60 s freestyle run and a live Coach drill end on a hold; a drill on its arm wait or result screen, and a run past its 60 s, are not ended or said', () => {
  let r = holdRig();
  r.env.fs = 'running'; r.env.menuOpen = true; r.watchHolds();
  assert.equal(r.env.fs, 'idle', 'voided: no score, no best');
  assert.deepEqual(r.env.toasts, ['RUN ENDED · MENU']);
  r = holdRig();
  r.env.fs = 'running'; r.env.fsLeft = 0; r.env.replayOn = true; r.watchHolds();
  assert.equal(r.env.fs, 'done', 'over by the time, its score kept');
  assert.deepEqual(r.env.toasts, []);
  r = holdRig();
  r.env.drill = 'fly'; r.env.menuOpen = true; r.watchHolds();
  assert.ok(r.env.calls.includes('coach.cancel'), 'the drill ends');
  assert.deepEqual(r.env.toasts, ['RUN ENDED · MENU']);
  for (const phase of ['arm', 'result']) {
    r = holdRig();
    r.env.drill = phase; r.env.menuOpen = true; r.watchHolds();
    assert.equal(r.timedRunLive(), false, phase + ': not live');
    assert.ok(!r.env.calls.includes('coach.cancel'), phase + ': left to its own close');
    assert.deepEqual(r.env.toasts, [], phase + ': nothing said');
  }
});

test('a clock gap of 1 s or more ends the run (RUN ENDED · PAUSED); a shorter hitch does not', () => {
  const r = holdRig();
  assert.equal(r.HOLD_GAP_MS, 1000);
  r.env.runActive = true;
  r.watchGap(999, 60000);
  assert.equal(r.env.runActive, true);
  assert.equal(r.env.holds, 0);
  r.watchGap(1000, 60000);
  assert.equal(r.env.runActive, false);
  assert.deepEqual(r.env.toasts, ['RUN ENDED · PAUSED']);
  assert.equal(r.env.holds, 1, 'the latch');
  r.watchGap(5000, 60000);
  assert.deepEqual(r.env.toasts, ['RUN ENDED · PAUSED'], 'once: no run, nothing more said');
});

test('the first 10 s from the page\'s first frame: a long frame ends nothing and holds nothing; the menu, V, a hidden tab and the controller card still do', () => {
  let r = holdRig();
  assert.equal(r.LOAD_GRACE_MS, 10000);
  r.env.runActive = true;
  r.watchGap(1500, 3000);
  r.watchGap(8000, 9999);
  assert.equal(r.env.runActive, true);
  assert.equal(r.env.holds, 0, 'no latch');
  assert.deepEqual(r.env.toasts, []);
  r.watchGap(1500, 10000);
  assert.equal(r.env.runActive, false, 'from 10 s on, as ever');
  assert.deepEqual(r.env.toasts, ['RUN ENDED · PAUSED']);
  assert.equal(r.env.holds, 1);
  // The deliberate holds know nothing of the time since the load.
  for (const [set, why] of [['menuOpen', 'MENU'], ['replayOn', 'REPLAY'], ['prompt', 'CONTROLLER CHANGED']]) {
    r = holdRig(); r.env.runActive = true; r.env[set] = true; r.watchHolds();
    assert.equal(r.env.runActive, false, why); assert.equal(r.env.holds, 1, why);
  }
  r = holdRig(); r.env.runActive = true; r.env.hidden = true; r.onVisibility();
  assert.equal(r.env.runActive, false, 'a hidden tab'); assert.equal(r.env.holds, 1);
  const uses = html.split('\n').filter((l) => l.includes('LOAD_GRACE_MS') && !l.trim().startsWith('//'));
  assert.equal(uses.length, 2, 'the grace is read in watchGap alone: ' + uses.join(' | '));
});

test('a hidden tab ends the run and sets the latch; the reason is said once the tab is back, not into the hidden page', () => {
  const r = holdRig();
  r.env.runActive = true;
  r.env.hidden = true; r.onVisibility();
  assert.equal(r.env.runActive, false);
  assert.equal(r.env.holds, 1);
  assert.deepEqual(r.env.toasts, [], 'not said while hidden');
  r.watchGap(30000, 60000); // the first frame back: the gap, the run already over
  r.env.hidden = false; r.onVisibility();
  r.env.now += 400; r.watchHolds();
  assert.deepEqual(r.env.toasts, [], 'not in the first frames back');
  r.env.now += 400; r.watchHolds(); r.watchHolds();
  assert.deepEqual(r.env.toasts, ['RUN ENDED · TAB HIDDEN']);
  r.env.hidden = true; r.onVisibility(); r.env.hidden = false; r.onVisibility(); r.env.now += 1000; r.watchHolds();
  assert.deepEqual(r.env.toasts, ['RUN ENDED · TAB HIDDEN'], 'free flight hidden: nothing said');
});

// The latch: HELD_START_TOAST .. tickHeldStart.
function latchRig() {
  const src = slice("const HELD_START_TOAST='LAND TO START A RUN';", 'function sayHeldStart(once){');
  const cs = { clearance: 0, armed: true, up: 1, quaternion: null, velocity: { x: 0, y: 0, z: 0 } };
  const shown = { text: '', opacity: '' }, toasts = [];
  const page = { cs, AIR_CLEARANCE_M: 0.04, FS_READY_LAND_MS: 500, bodyUpZ: () => cs.up, slideOn: () => !!cs.slide,
    toastEl: { get textContent() { return shown.text; }, style: { get opacity() { return shown.opacity; } } },
    toast: (m) => { toasts.push(m); shown.text = m; shown.opacity = '1'; } };
  // eslint-disable-next-line no-new-func
  const fns = new Function('page', `with (page) { ${src} return { heldStart, holdStartFlying, tickHeldStart, sayHeldStart, landedNow, LANDED_UP_Z }; }`)(page);
  return { cs, shown, toasts, toast: page.toast, ...fns };
}

test('sliding is not landed (owner, 2026-12-21): dead or armed, on a slide it never lands, however slow; slid to a stop it lands 0.5 s on; a disarm on the ground still moving waits until it is still', () => {
  const down = (o) => { const r = latchRig(); r.cs.clearance = 1.5; r.holdStartFlying(); r.cs.clearance = 0; Object.assign(r.cs, o); return r; };
  for (const armed of [false, true]) {
    const r = down({ armed, slide: true, velocity: { x: 0.2, y: 0, z: 0 } });
    for (let i = 0; i < 50; i++) r.tickHeldStart(100);
    assert.deepEqual([r.heldStart.on, r.landedNow()], [true, false], 'five seconds on the bed, armed ' + armed);
  }
  // Dead down the bed, off its end, then armed in the air: still not landed.
  let r = down({ armed: false, slide: true, velocity: { x: 4, y: 0, z: 0 } });
  r.tickHeldStart(100); r.cs.slide = false; r.cs.clearance = 0.5; r.tickHeldStart(100); r.cs.armed = true; r.tickHeldStart(100);
  assert.deepEqual([r.heldStart.on, r.landedNow()], [true, false]);
  // Slid dead to the ground and to a stop: 0.5 s at rest, not at once.
  r = down({ armed: false, slide: true, velocity: { x: 4, y: 0, z: 0 } });
  r.tickHeldStart(100); r.cs.slide = false; r.tickHeldStart(100);
  assert.equal(r.landedNow(), false, 'off the bed, still moving');
  r.cs.velocity = { x: 0, y: 0, z: 0 }; r.tickHeldStart(499);
  assert.deepEqual([r.heldStart.on, r.landedNow()], [true, false], '499 ms at rest');
  r.tickHeldStart(1);
  assert.deepEqual([r.heldStart.on, r.landedNow()], [false, true], '500 ms: landed');
  // No slide in it: disarmed on the ground, landed once it is still.
  r = down({ armed: false, velocity: { x: 3, y: 0, z: 0 } }); r.tickHeldStart(100);
  assert.equal(r.landedNow(), false, 'skidding');
  r.cs.velocity = { x: 0, y: 0, z: 0 }; r.tickHeldStart(4);
  assert.deepEqual([r.heldStart.on, r.landedNow()], [false, true]);
});

test('landed: supported from below and upright for 0.5 s, or disarmed on the ground; a ceiling or a wall never counts and never clears the latch', () => {
  // Held on the ground, upright and still for 0.5 s: no latch. One step down
  // (a touch of the floor on the way through) is no landing.
  let r = latchRig();
  r.tickHeldStart(16); r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'one step down: held');
  r = latchRig();
  r.tickHeldStart(500); r.holdStartFlying();
  assert.equal(r.heldStart.on, false, 'down 0.5 s already');
  // Skimming the floor (2.5 cm, upright, 4 m/s): never landed.
  r = latchRig();
  r.cs.clearance = 0.025; r.cs.velocity = { x: 4, y: 0, z: 0 };
  for (let i = 0; i < 50; i++) r.tickHeldStart(100);
  r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'a skim: held');
  for (let i = 0; i < 50; i++) r.tickHeldStart(100);
  assert.equal(r.heldStart.on, true, 'a skim never clears it');
  r.cs.velocity = { x: 0.1, y: 0, z: 0 }; r.tickHeldStart(500);
  assert.equal(r.heldStart.on, false, 'stopped there 0.5 s: landed');
  // Held in the air: latched; 499 ms down is not landed, 500 ms is.
  r = latchRig();
  r.cs.clearance = 1.5; r.holdStartFlying();
  assert.equal(r.heldStart.on, true);
  r.cs.clearance = 0; r.tickHeldStart(499);
  assert.equal(r.heldStart.on, true);
  r.cs.clearance = 0.3; r.tickHeldStart(1);
  r.cs.clearance = 0; r.tickHeldStart(499);
  assert.equal(r.heldStart.on, true, 'a bounce starts the 0.5 s over');
  r.tickHeldStart(1);
  assert.equal(r.heldStart.on, false, 'landed');
  // Pinned to a ceiling (the core reads the floor far below): never landed.
  r = latchRig();
  r.cs.clearance = 2.4; r.holdStartFlying();
  for (let i = 0; i < 100; i++) r.tickHeldStart(100);
  assert.equal(r.heldStart.on, true, 'ten seconds on the ceiling');
  // Propped on a wall, tipped past 60 degrees, armed: never landed; disarmed
  // there, it is down.
  r = latchRig();
  r.cs.clearance = 0; r.cs.up = 0.3; r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'armed and tipped: held off the ground');
  for (let i = 0; i < 100; i++) r.tickHeldStart(100);
  assert.equal(r.heldStart.on, true);
  r.cs.armed = false; r.tickHeldStart(4);
  assert.equal(r.heldStart.on, false, 'disarmed on the ground');
  // Disarmed in the air is no landing.
  r = latchRig();
  r.cs.clearance = 3; r.holdStartFlying(); r.cs.armed = false;
  r.tickHeldStart(1000);
  assert.equal(r.heldStart.on, true, 'falling, disarmed');
  // Flown, disarmed in the air, then held: still held. Placed and not armed
  // since (the drop onto the pad, a slow load's stall in it): not held.
  r = latchRig();
  r.cs.clearance = 3; r.tickHeldStart(16); r.cs.armed = false; r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'flown, then falling disarmed: held');
  r = latchRig();
  r.cs.armed = false; r.cs.clearance = 0.34; r.tickHeldStart(16); r.holdStartFlying();
  assert.equal(r.heldStart.on, false, 'not armed since it was placed: not held');
  r.cs.armed = true; r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'armed in the air: held from then on');
  // Placed up high (R at the last gate, a class changed in the air): held.
  r = latchRig();
  r.cs.armed = false; r.cs.clearance = 2; r.tickHeldStart(16); r.holdStartFlying();
  assert.equal(r.heldStart.on, true, 'not the drop onto the pad: held');
  assert.match(slice('function placeQuadAt(', 'const FRESH='), /heldStart\.flown=false;/, 'each placement starts unflown');
  // Upright on a box top (clearance is to whatever is under it): landed.
  r = latchRig();
  r.cs.clearance = 2; r.holdStartFlying(); r.cs.clearance = 0.01; r.tickHeldStart(500);
  assert.equal(r.heldStart.on, false);
  assert.equal(r.LANDED_UP_Z, 0.5);
});

// Where each piece sits in the page (rulings 2026-12-14).
test('the hold sits where each clock-holder opens, not in the Esc handler; no miss outside a live run; the late cards wait for a live run', () => {
  const fn = (name) => { const a = html.indexOf('function ' + name + '('); assert.ok(a > 0, name); return html.slice(a, html.indexOf('\n}\n', a)); };
  assert.match(fn('toggleStartMenu'), /\n  watchHolds\(\);/, 'the menu opens: the hold');
  assert.match(fn('startReplay'), /replayOn=true;\n  watchHolds\(\);/, 'a replay starts: the hold');
  assert.ok(fn('startReplay').includes("if(!(toastEl.style.opacity==='1'&&toastEl.textContent===RUN_ENDED+'REPLAY'))toast('REPLAY — '"), 'the run\'s end not covered by the mode');
  assert.match(fn('pollInput'), /^function pollInput\(\)\{\n  watchTuneHold\(\);\n  watchHolds\(\);/, 'the poll watches');
  assert.ok(html.includes('watchTuneHold(); // before this frame steps: a timed run ends as Tune holds, the thumb wait starts as it closes\n  watchHolds();tickResultAskWait();'), 'the frame loop watches');
  assert.ok(html.includes('const frameMs=fresh?0:Math.max(0,now-lastFrameAt);\n    watchGap(frameMs,now-window._ttff);'), 'the gap, before the frame steps');
  assert.ok(html.includes("document.addEventListener('visibilitychange',onVisibility);"), 'a hidden tab');
  // Esc: the run ends where the menu opens; only an idle gate state is reset here.
  const esc = html.slice(html.indexOf("  if(e.key==='Escape'){\n    e.preventDefault();\n    if(replayOn)"), html.indexOf("  if(e.key==='Tab')"));
  assert.ok(esc.length > 100, 'the Esc handler');
  assert.equal((esc.match(/leaveRace\(\)/g) || []).length, 1);
  assert.ok(esc.includes('if(!runActive)leaveRace();'), 'no silent end of a live run');
  assert.ok(!/endTimedRun|voidRun|holdBegins|coach\.cancel/.test(esc), 'nothing in Esc itself ends a run');
  // Out of a drill (Esc, the card's Menu, Next past the last): the menu first, its hold ends a live drill, said.
  assert.match(fn('leaveDrillToPicker'), /\{\n  openCoachPicker\(\);\n  if\(coach&&coach\.isActive\(\)\)coach\.cancel\(\);$/);
  assert.ok(esc.includes('if(coach&&coach.isActive()){leaveDrillToPicker();return;}'));
  assert.ok(html.includes('if(coachExit)coachExit.onclick=leaveDrillToPicker;'));
  assert.ok(html.includes('  else leaveDrillToPicker();\n};'), 'Next past the last drill');
  assert.ok(!/coach\.cancel\(\);openCoachPicker\(\)/.test(html), 'no exit that closes the drill before the menu opens');
  // V stays live in a run.
  assert.ok(html.includes("if(e.key.toLowerCase()==='v'){\n    if(replayOn){stopReplay();return;}\n    startReplay();"));
  // A gate miss counts and is said only in a live run.
  assert.ok(html.includes("if(hit.type==='miss'){\n    if(!runActive)return;"), 'no MISSED GATE outside a run');
  // A controller plugged in mid-run.
  const pad = fn('selectPad');
  assert.equal((pad.match(/if\(changed\)holdBegins\('CONTROLLER CHANGED'\);/g) || []).length, 2, 'both ways a pad is taken: no run from the air until down');
  // The late result card and the gap hunt's card wait for a live run.
  const ask = fn('openResultAsk');
  assert.ok(ask.includes('if(timedRunLive()){resultAskWait={run,view,why};return false;}'));
  assert.match(fn('tickResultAskWait'), /if\(!resultAskWait\|\|timedRunLive\(\)\|\|resultAsk\|\|simPaused\(\)\)return;/);
  assert.ok(fn('onGapFound').includes('if(timedRunLive()||fsRun.free){toast('), 'the gap hunt card over a live 60 s run, or in Free Fly');
  // The reasons, as ruled.
  for (const why of ['MENU', 'REPLAY', 'TAB HIDDEN', 'CONTROLLER CHANGED', 'PAUSED'])
    assert.ok(html.includes("'" + why + "'"), why);
});

test('LAND TO START A RUN never covers the run\'s end: it waits while RUN ENDED · why shows, and is said once that is gone', () => {
  const r = latchRig();
  r.cs.clearance = 2; r.holdStartFlying();
  r.toast('RUN ENDED · PAUSED');
  r.sayHeldStart(true); r.sayHeldStart(true);
  assert.deepEqual(r.toasts, ['RUN ENDED · PAUSED'], 'not over it');
  r.shown.opacity = '0';
  r.sayHeldStart(true); r.sayHeldStart(true);
  assert.deepEqual(r.toasts, ['RUN ENDED · PAUSED', 'LAND TO START A RUN'], 'then once');
  r.toast('GATE 1 PASSED');
  r.sayHeldStart(false);
  assert.equal(r.toasts.at(-1), 'LAND TO START A RUN', 'over any other line (a gate 0 passed)');
});

test('the late result card: held while a timed run is live, the sim paused or a card up; opened once all are clear, once', () => {
  const env = { live: false, ask: null, paused: false, opened: [] };
  const page = { timedRunLive: () => env.live, get resultAsk() { return env.ask; }, simPaused: () => env.paused,
    openResultAsk: (run, view, why) => { env.opened.push([run.id, why]); } };
  const src = 'let resultAskWait=null;\n' + (() => { const i = html.indexOf('function tickResultAskWait(){'); assert.ok(i > 0); return html.slice(i, html.indexOf('\n}\n', i) + 3); })();
  // eslint-disable-next-line no-new-func
  const w = new Function('page', `with (page) { ${src} return { tick: tickResultAskWait, set: (v) => { resultAskWait = v; }, get: () => resultAskWait }; }`)(page);
  w.set({ run: { id: 'rig-sprint' }, view: {}, why: 'NAME TAKEN' });
  env.live = true; w.tick(); w.tick();
  env.live = false; env.paused = true; w.tick();
  env.paused = false; env.ask = {}; w.tick();
  assert.deepEqual(env.opened, [], 'not over a live run, a pause or another card');
  env.ask = null; w.tick(); w.tick();
  assert.deepEqual(env.opened, [['rig-sprint', 'NAME TAKEN']], 'once, when clear');
  assert.equal(w.get(), null);
});
