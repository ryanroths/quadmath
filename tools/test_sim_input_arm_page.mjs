// First flights that went wrong (a pilot's report, 2026-11-24), each fixed and
// checked here: in Node, the pure parts; in headless Chrome, the page.
//   1. Touch sticks picked on a desktop: a flight key offers the keyboard back
//      (one press: Enter), and Controls (launch screen and in-flight menu) has
//      "Fly with: Keyboard / Touch / Radio / Gamepad". Keyboard picked with a
//      gamepad connected sets it aside until it moves again.
//   2. A controller that cannot arm says why: a spring gamepad's throttle
//      resting up to 12% off centre reads 0 (it arms, no calibration), its
//      roll, pitch and yaw centred within 0.25 for the connect-time check
//      (0.2 of drift arms); a radio keeps the 5% line and 0.15, and its hint
//      says what holds it, with Calibrate; calibrated from there, it arms. A
//      throttle steady at its lowest above the line after a disarm gets the
//      offer too, a radio parked at half throttle does not. The 1 s hold done:
//      "Ready — throttle up" and a tick.
//   3. The arm frame: ARMED at full strength (no fade in) on the very frame
//      the core arms, on both cores and every input; the js core's arm tone
//      on that frame (on the bf core Betaflight's own beep is the arm tone,
//      and no cue is added); the disarm tone on the disarm frame, both cores,
//      Betaflight's disarm beeps held off under it.
//   4. Safari on a Mac sees no radio: the No controller card says so at once
//      ("Radios need Chrome or Edge on a Mac. Safari only sees console-style
//      gamepads."), not on an iPad, nor in Chrome, Edge or Firefox on a Mac.
//      Radio picked with nothing there: 10 s later three steps, big (USB
//      Joystick, wiggle a stick, another cable), on Safari with that line; a
//      pad arriving, the keyboard picked, or OK takes them away.
//   5. The camera with no angle set (sim-feel.js autoCamDeg): lower in Angle,
//      by what flies, the class's own in Acro and Horizon; a set angle saved,
//      Tune's Auto clearing it.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs) for the page parts;
// SKIP_CHROME_BOOT=1 runs the Node parts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnBrowser } from './browser_guard.mjs';
import {
  sticksUnsafe, stepThrottleWatch, throttlePct, throttleReadout, controllerArmHelp, armHintText,
  RADIO_CENTRE_TOL, PAD_CENTRE_TOL, THR_STUCK_MAX,
} from '../sim-3d.js';
import { applyAxisMap, PAD_MAP, AETR_MAP, PAD_THR_DEADZONE, detectDesktopSafari, SWITCHES_PREFIX, sanitizeId } from '../sim-touch.js';
import { CUES, DISARM_BEEPER_MUTE_S } from '../sim-audio.js';
import { HOTKEYS, HOTKEY_GROUPS, legendHtml, SAFARI_RADIO_LINE } from '../sim-feel.js';
import { PILOT_SEED } from './sim_test_clock.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// ---------- Node ----------
test('Safari on a Mac, and only it: not an iPad, not Chrome, Edge or Firefox on a Mac, not a PC; its line as written', () => {
  const nav = (userAgent, maxTouchPoints = 0) => ({ navigator: { userAgent, maxTouchPoints } });
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const CHROME = ' AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  assert.equal(detectDesktopSafari(nav(MAC + ' Version/18.1 Safari/605.1.15')), true, 'Safari on a Mac');
  assert.equal(detectDesktopSafari(nav(MAC + ' Version/17.6 Safari/605.1.15')), true, 'an older Safari');
  assert.equal(detectDesktopSafari(nav(MAC + ' Version/18.1 Safari/605.1.15', 5)), false, 'an iPad (it says Macintosh, with touch points)');
  assert.equal(detectDesktopSafari(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' + CHROME)), false, 'Chrome on a Mac');
  assert.equal(detectDesktopSafari(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' + CHROME + ' Edg/131.0.0.0')), false, 'Edge on a Mac');
  assert.equal(detectDesktopSafari(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0')), false, 'Firefox on a Mac');
  assert.equal(detectDesktopSafari(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 5)), false, 'an iPhone');
  assert.equal(detectDesktopSafari(nav('Mozilla/5.0 (Windows NT 10.0; Win64; x64)' + CHROME)), false, 'a PC');
  assert.equal(SAFARI_RADIO_LINE, 'Radios need Chrome or Edge on a Mac. Safari only sees console-style gamepads.');
  // In the source: the card's line from info.safari, the steps' timer and what takes them away.
  const feelSrc = readFileSync(join(root, 'sim-feel.js'), 'utf8');
  assert.ok(feelSrc.includes("const safari = !has && !mobile && !!(info && info.safari);"));
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(html.includes('const safariDesktop=!mobileHint&&detectDesktopSafari(window);'));
  assert.ok(html.includes('feel.maybeFirstRun({hasGamepad:gpConnected,gpName,mobile:mobileHint,touch:touchFirst,safari:safariDesktop});'));
  assert.ok(html.includes('const RADIO_HELP_MS=10000;'));
  assert.ok(html.includes("toast('PLUG IN A RADIO OR GAMEPAD, THEN MOVE A STICK',{ms:2600});armRadioHelp();"), 'Controls\' Radio with nothing there');
  assert.ok(html.includes("else{toast('PLUG A RADIO — USB JOYSTICK');armRadioHelp();}"), 'the first-run card\'s Radio with nothing there');
  assert.ok(html.includes('gpIndex=gp.index;gpConnected=true;gpName=gp.id;\n  showRadioHelp(false);'), 'a pad takes them away');
});

test('a spring gamepad: the throttle rests up to 12% off centre at 0, full stick still 100%; a radio keeps its full travel', () => {
  assert.equal(PAD_THR_DEADZONE, 0.12);
  const padT = (ly) => applyAxisMap([0, ly, 0, 0], PAD_MAP, {}).t;
  assert.equal(padT(0), 0);
  assert.equal(padT(-0.08), 0, 'resting 8% up');
  assert.equal(padT(-0.12), 0, 'resting 12% up');
  assert.ok(Math.abs(padT(-1) - 1) < 1e-12, 'full stick');
  assert.ok(Math.abs(padT(-0.56) - 0.5) < 1e-12, 'rescaled: (0.56 - 0.12) / 0.88');
  assert.equal(padT(1), 0, 'pulled down');
  // The arm raise (0.12) needs the stick 22.6% up.
  assert.ok(padT(-0.23) >= 0.12 && padT(-0.22) < 0.12);
  const txT = (raw) => applyAxisMap([0, 0, raw, 0], AETR_MAP, {}).t;
  assert.ok(Math.abs(txT(-0.84) - 0.08) < 1e-12, 'a radio at raw -0.84 reads 8%');
  assert.equal(txT(-1), 0);
});

test('the connect-time check: the throttle first, then the stick furthest off centre; a pad\'s tolerance takes 0.2 of drift, a radio\'s does not', () => {
  assert.equal(RADIO_CENTRE_TOL, 0.15);
  assert.equal(PAD_CENTRE_TOL, 0.25);
  assert.equal(sticksUnsafe({ t: 0, r: 0, p: 0, y: 0 }, false, RADIO_CENTRE_TOL), null);
  assert.deepEqual(sticksUnsafe({ t: 0.08, r: 0.3, p: 0, y: 0 }, false, RADIO_CENTRE_TOL), { stick: 't', v: 0.08 });
  assert.deepEqual(sticksUnsafe({ t: 0, r: 0.2, p: -0.3, y: 0 }, false, RADIO_CENTRE_TOL), { stick: 'p', v: -0.3 });
  assert.equal(sticksUnsafe({ t: 0, r: 0.2, p: 0, y: 0 }, false, PAD_CENTRE_TOL), null, '0.2 of drift on a pad');
  assert.deepEqual(sticksUnsafe({ t: 0, r: 0.2, p: 0, y: 0 }, false, RADIO_CENTRE_TOL), { stick: 'r', v: 0.2 }, 'on a radio');
  assert.deepEqual(sticksUnsafe({ t: 0, r: 0, p: 0, y: 0.25 }, false, PAD_CENTRE_TOL), { stick: 'y', v: 0.25 });
  assert.equal(sticksUnsafe({ t: 0.5, r: 0, p: 0, y: 0 }, true, RADIO_CENTRE_TOL), null, '3D: centred is low');
});

test('the readout: one decimal under 10%, never 5.0% for a reading over the line; the hint says why, or the hint and the readout', () => {
  assert.equal(throttlePct(0.05), '5.0%');
  assert.equal(throttlePct(0.0501), '5.1%');
  assert.equal(throttlePct(0.0499), '4.9%');
  assert.equal(throttlePct(0.08), '8.0%');
  assert.equal(throttlePct(0.5), '50%');
  assert.equal(throttleReadout(0), 'THR 0.0% · arm under 5%');
  assert.deepEqual(controllerArmHelp({ unsafe: { stick: 't', v: 0.08 }, t: 0.08 }), { text: 'Throttle reads 8.0% — needs under 5%', cal: true, why: 'throttle' });
  assert.deepEqual(controllerArmHelp({ unsafe: { stick: 'r', v: -0.3 } }), { text: 'Roll 30% off centre — centre the sticks', cal: true, why: 'r' });
  assert.deepEqual(controllerArmHelp({ stuck: true, t: 0.08 }), { text: 'Throttle stays at 8.0% — needs under 5%', cal: true, why: 'stuck' });
  assert.deepEqual(controllerArmHelp({ base: 'Ready — throttle up', t: 0 }), { text: 'Ready — throttle up\nTHR 0.0% · arm under 5%', cal: false, why: null });
  assert.equal(armHintText({ easy: true, ready: true }), 'Ready — throttle up');
  assert.equal(armHintText({ easy: true, ready: true, touch: 'left', low: true }), 'Thumb on the left stick, slide up to fly', 'touch keeps its words');
  assert.equal(armHintText({ easy: true, ready: true, keys: true, low: true }), 'W up · S down', 'the keys keep theirs');
});

test('the calibration offer: steady 1 s at its lowest, above the line, up to 20%; not a throttle that went lower, not one parked high, not armed', () => {
  const run = (ts, dt = 0.004, extra = {}) => {
    let st = {}, out = null;
    for (const t of ts) { out = stepThrottleWatch(st, { t, dt, armed: false, live: true, threeD: false, ...extra }); st = out.state; }
    return out;
  };
  const hold = (t, s) => Array(Math.round(s / 0.004)).fill(t);
  assert.equal(run(hold(0.08, 0.9)).stuck, false, 'under 1 s');
  assert.equal(run(hold(0.08, 1.05)).stuck, true, '1 s at 8%');
  assert.equal(run([...hold(0.03, 0.2), ...hold(0.08, 2)]).stuck, false, 'it read lower: it can go lower');
  assert.equal(run(hold(0.5, 3)).stuck, false, 'parked at half throttle');
  assert.equal(run(hold(THR_STUCK_MAX + 0.01, 3)).stuck, false);
  assert.equal(run(hold(0.04, 3)).stuck, false, 'under the line');
  assert.equal(run(hold(0.08, 3), 0.004, { armed: true }).stuck, false, 'armed');
  const wob = []; for (let i = 0; i < 400; i++) wob.push(i % 2 ? 0.08 : 0.1);
  assert.equal(run(wob).stuck, false, 'not steady');
});

test('the cues: the js arm tone is Betaflight\'s arming beep pattern; the disarm falls a fifth in its disarm rhythm', () => {
  assert.deepEqual(CUES.arm.map((s) => [...s]), [[0, 0.3, 1600], [0.35, 0.05, 1600]]);
  assert.deepEqual(CUES.disarm.map((s) => s.map((x) => Math.round(x * 1000) / 1000)), [[0, 0.15, 1600], [0.2, 0.15, 1066.667]]);
  assert.equal(DISARM_BEEPER_MUTE_S, 0.4);
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  assert.ok(html.includes("if(core.kind!=='bf')simAudio.cue('arm');"), 'no cue over Betaflight\'s arm beep');
  assert.ok(!html.includes("toast('ARMED')"), 'ARMED is the flash, on the arm frame');
});

test('one list of keys: the legend is drawn from it as it read before; every key the page answers is in it', () => {
  const lines = legendHtml().split('<br>');
  assert.equal(lines.length, 18);
  assert.equal(lines[0], '<b>W/S — Throttle</b>');
  assert.equal(lines[8], '<b id="legendGhost">G — Ghost Replay</b>');
  assert.equal(lines[17], '<b>TAB — Tune Panel</b>');
  for (const k of HOTKEYS) assert.ok(HOTKEY_GROUPS.includes(k.group), k.keys + ': a group the card shows');
  const html = readFileSync(join(root, 'sim.html'), 'utf8');
  const legend = html.match(/<div id="legend">([\s\S]*?)<\/div>\s*<div id="feelPrompt"/);
  assert.ok(legend && !/<b[ >]/.test(legend[1].replace(/<div class="lgc[^>]*><\/div>/g, '')), 'no legend line written in the markup: they come from the list');
  // The letters the keydown handler answers (L: the shadow camera's helper, a developer's switch).
  const letters = new Set([...html.matchAll(/e\.key\.toLowerCase\(\)==='([a-z])'/g)].map((m) => m[1]));
  const listed = new Set(HOTKEYS.flatMap((k) => k.keys.toLowerCase().split(/\/| or /)).map((x) => x.trim()));
  for (const c of ['w', 's', 'a', 'd', 'q', 'e', ...letters]) if (c !== 'l') assert.ok(listed.has(c), c.toUpperCase() + ' is in the list');
  for (const k of ['1', '2', '3', '?', 'tab', 'esc', 'space', 'enter', 'delete', 'backspace']) assert.ok(listed.has(k), k + ' is in the list');
});

test('Tune on touch sticks holds the flight; the launch card\'s Tune is a round trip; touch names no keys (as written)', () => {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const has = (s, why) => assert.ok(html.includes(s), why + ': ' + s);
  // The hold: Tune open with touch sticks flying (not a keyboard, radio or
  // gamepad) is a pause, as the menu is; nothing arms under it, the keyboard
  // offer (Enter's switch disarms) waits, the sticks and touch bar take no touch.
  has("function tuneHolds(){return stickPanelEl.classList.contains('open')&&stickInputKind()==='touch';}", 'touch sticks only');
  has('function simPaused(){return replayOn||tuneThumbWait||(looks&&looks.menuOpen)||', 'the thumb wait after it, a pause');
  has('||(feel&&feel.promptOpen)||tuneHolds()||!!resultAsk;}', 'a pause');
  // The race and lap clocks read the sim clock, so the hold stops them too.
  has('function simNowMs(){return simClockMs;}', 'race time is sim time');
  has("  if(tuneHolds()){toast('CLOSE TUNE TO ARM');return false;}\n", 'no arming under it');
  has("&&!document.body.classList.contains('menu-open')&&!tuneHolds()&&!tuneThumbWait&&", 'no keyboard offer under it or in the thumb wait');
  has('  body.touch-on:has(#panel.open) #touchBtns{pointer-events:none}\n', 'ARM, ANGLE, RESPAWN take no touch under it');
  assert.ok(!html.includes('#panel.open) #touchLayer .vstick'), 'the sticks stay live under it: a thumb put back on the throttle there counts');
  // Held or in the thumb wait, Space (toggleArm) does nothing: no mid-air disarm.
  has("  if(e.code==='Space'&&touchCtl&&touchCtl.enabled&&!gpConnected&&!replayOn&&(tuneHolds()||tuneThumbWait)){e.preventDefault();return;}\n", 'no Space');
  // The round trip: every close but the menu's own goes through closeTune.
  has("document.getElementById('panelClose').onclick=closeTune;", 'CLOSE');
  // Tab and TUNE open Tune with no trip (only the launch card's Tune is one).
  has("if(e.key==='Tab'){e.preventDefault();if(panel.classList.contains('open'))closeTune();else{tuneFromLaunch=false;panel.classList.add('open');}return;}", 'Tab');
  has("document.getElementById('gear').onclick=()=>{if(panel.classList.contains('open'))closeTune();else{tuneFromLaunch=false;panel.classList.add('open');}};", 'TUNE');
  assert.equal((html.match(/panel\.classList\.toggle\('open'\)/g) || []).length, 0, 'no bare toggle left');
  has("  if(tuneFromLaunch&&panel.classList.contains('open')&&!replayOn&&!builderOn)toggleStartMenu(true);\n", 'back to the card, not over a replay or the builder');
  has("  const fromTune=tuneFromLaunch&&panel.classList.contains('open');tuneFromLaunch=false;\n  if(next&&!cur)el.classList.toggle('in-flight',leftLaunch&&!fromTune);\n", 'the launch card, not the in-flight menu');
  has("hideMenuLayer();toggleStartMenu(false);tuneFromLaunch=launch;tuneLaunchArmed=coreArmed();panel.classList.add('open');syncBuildUI();", 'set after the menu closes');
  has("  if(tuneFromLaunch){const a=coreArmed();if(a&&!tuneLaunchArmed)tuneFromLaunch=false;tuneLaunchArmed=a;}", 'armed there: over (not a quad armed before Home)');
  // Held, Tune's Radio still finds a pad (the hold ends as touch goes off).
  has('function pollInput(){\n  watchTuneHold();\n  watchHolds();\n  if(tuneHolds()||tuneThumbWait)watchPadsHeld();\n  if(simPaused()){lastPollUs=null;return;}\n', 'the pads watched under the hold and the thumb wait');
  // A timed run ends, and the thumb wait starts, before the poll or the frame steps.
  has("tuneLaunchArmed=a;} // armed under the launch card's Tune: closing it flies on\n  watchTuneHold();", 'the frame loop, before it steps');
  // Held in the air: no run begins from there (heldStart, tools/test_sim_fs_run.mjs).
  has('  if(held&&!tuneHeldWas)holdStartFlying();', 'the hold noted on its edge');
  // Touch: icons only at any width, key hints gone; the width rule stays as it was.
  has('  @media (max-width:720px){#hudBtns .hud-lbl,#fpsHud{display:none}#touchBtns{left:calc(50% - 44px)}}\n', 'the width rule');
  has('body.touch-on #hudBtns .hud-lbl,body.touch-on #fpsHud,body.touch-on .key-hint{display:none}', 'touch sticks');
  has('@media (pointer:coarse){#hudBtns .hud-lbl,#fpsHud,.key-hint{display:none}}', 'a phone on a radio');
  for (const k of ['<span class="key-hint"> [P]</span>', '<span class="key-hint"> [R]</span>', '<span class="key-hint"> [?]</span>', '<span class="key-hint"> (or Esc)</span>',
    '<span class="key-hint">Esc or </span>', '<span class="key-hint"> · 1/2/3 mode · H HUD</span>', "' SOUND<span class=\"key-hint\"> [M]</span>'"]) has(k, 'a key hint');
  // Tune on a phone: thumb targets, a full-width CLOSE, the footer's room.
  const coarse = html.match(/@media \(pointer:coarse\)\{\n    #panel button,#panel select\{min-height:44px\}[\s\S]*?\n  \}\n/);
  assert.ok(coarse, 'the phone Tune block');
  for (const k of ['#panel input[type=checkbox]{width:24px;height:24px}', '#panelClose{width:100%;', 'padding-bottom:calc(var(--hud-floor) + 16px)', "#gear::after,#menuBtn::after,#fsBtn::after{content:'';position:absolute;inset:-19px -2px 0}"])
    assert.ok(coarse[0].includes(k), 'phone Tune: ' + k);
});

// The new pieces run in Node, with the page's names stubbed (with(env)).
function tuneHoldRig() {
  const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
  const k0 = html.indexOf("const RUN_ENDED='RUN ENDED · ';");
  const k1 = html.indexOf("let runEndedHidden='',resultAskWait=null;\n", k0);
  assert.ok(k0 > 0 && k1 > k0, 'the holds\' state');
  const holdState = html.slice(k0, k1) + "let runEndedHidden='',resultAskWait=null;\n";
  const a = html.indexOf('// Every clock-holder during a timed run');
  const w = html.indexOf('function watchTuneHold(){', a);
  assert.ok(a > 0 && w > a, 'the run end and the thumb wait');
  const src = holdState + html.slice(a, html.indexOf('\n}\n', w) + 3);
  const env = {
    runActive: false, open: false, kind: 'touch', armed: true, side: 'left', active: { L: null, R: null }, fs: 'idle', fsLeft: 0,
    replayOn: false, builderOn: false, resultAsk: null, menuOpen: false, calls: [], toasts: [], text: '', opacity: '', action: false,
    core: 'js', auxArm: true, turtle: null, holds: 0, hidden: false, drill: 'idle', prompt: false,
  };
  const page = {
    get runActive() { return env.runActive; }, get replayOn() { return env.replayOn; }, get builderOn() { return env.builderOn; }, get resultAsk() { return env.resultAsk; },
    // A Coach drill: 'idle' (none), 'arm' (its arm wait), 'fly' (live), 'result'.
    coach: { isActive: () => env.drill !== 'idle', phase: () => env.drill, cancel: () => { env.calls.push('coach.cancel'); env.drill = 'idle'; } },
    feel: { get promptOpen() { return env.prompt; } },
    leaveRace: () => { env.calls.push('leaveRace'); env.runActive = false; },
    updateLapOSD: () => { env.calls.push('updateLapOSD'); },
    holdStartFlying: () => { env.holds++; },
    stickPanelEl: { classList: { contains: (c) => c === 'open' && env.open } },
    core: { get kind() { return env.core; }, aux: { get arm() { return env.auxArm; } }, get turtlePhase() { return env.turtle; } },
    tricks: {
      runState: () => env.fs,
      // As sim-tricks.js: past its time a void ends the run by the time (false).
      voidRun: (why) => { env.calls.push('voidRun:' + why); if (env.fs !== 'running') return false; if (env.fsLeft <= 0) { env.fs = 'done'; return false; } env.fs = 'idle'; return true; },
    },
    toast: (m) => { env.toasts.push(m); env.text = m; env.opacity = '1'; },
    toastEl: { get textContent() { return env.text; }, classList: { contains: (c) => c === 'has-action' && env.action },
      style: { get opacity() { return env.opacity; }, set opacity(v) { env.opacity = String(v); } } },
    toastTimer: 0, clearTimeout: () => {},
    tuneHolds: () => env.open && env.kind === 'touch', coreArmed: () => env.armed, stickInputKind: () => env.kind,
    touchThrottleSide: () => (env.kind === 'touch' ? env.side : null), touchCtl: { state: { active: env.active } },
    document: { get hidden() { return env.hidden; }, body: { classList: { contains: (c) => c === 'menu-open' && env.menuOpen } } },
  };
  // eslint-disable-next-line no-new-func
  const fns = new Function('page', `with (page) { ${src} return { watchTuneHold, endTimedRun, timedRunLive, watchHolds, watchGap, onVisibility, wait: () => tuneThumbWait }; }`)(page);
  return { env, ...fns };
}

test('Tune held on touch sticks during a timed run ends it (RUN ENDED · TUNE OPENED, nothing kept); free flight only holds; closed over an armed quad, the flight waits for a thumb on the throttle stick (TOUCH THROTTLE TO FLY)', () => {
  // A gate run (a race, the sprint, a Daily): left (leaveRace), said once.
  let r = tuneHoldRig();
  r.env.runActive = true; r.env.open = true;
  r.watchTuneHold(); r.watchTuneHold();
  assert.deepEqual(r.env.calls, ['leaveRace', 'updateLapOSD', 'voidRun:tune'], 'the lap panel drawn without it');
  assert.deepEqual(r.env.toasts, ['RUN ENDED · TUNE OPENED'], 'said once');
  assert.equal(r.env.holds, 1, 'the hold noted once, on its edge (no run then begins from there)');
  r.env.open = false; r.watchTuneHold(); r.env.open = true; r.watchTuneHold();
  assert.equal(r.env.holds, 2, 'each hold');
  r = tuneHoldRig();
  r.env.kind = 'radio'; r.env.open = true; r.watchTuneHold();
  assert.equal(r.env.holds, 0, 'no hold, none noted');
  // A hold that began under an open Tune (a radio gone on a phone: touch on):
  // the run ends, said as a controller change, not blamed on Tune.
  r = tuneHoldRig();
  r.env.kind = 'radio'; r.env.runActive = true; r.env.open = true;
  r.watchTuneHold();
  assert.deepEqual(r.env.calls, [], 'a radio: no hold');
  r.env.kind = 'touch'; r.env.text = 'CONTROLLER GONE — TOUCH'; r.env.opacity = '1';
  r.watchTuneHold();
  assert.deepEqual(r.env.toasts, ['RUN ENDED · CONTROLLER CHANGED'], 'one form for every end (rulings 2026-12-14), not added to the pad line');
  r = tuneHoldRig();
  r.env.kind = 'radio'; r.env.runActive = true; r.env.open = true; r.watchTuneHold();
  r.env.kind = 'touch'; r.watchTuneHold();
  assert.deepEqual(r.env.toasts, ['RUN ENDED · CONTROLLER CHANGED'], 'nothing up: said with its reason');
  // The 60 s freestyle run with time left: voided, said.
  r = tuneHoldRig();
  r.env.fs = 'running'; r.env.fsLeft = 20; r.env.open = true;
  r.watchTuneHold();
  assert.equal(r.env.fs, 'idle', 'voided: no score, no best');
  assert.deepEqual(r.env.toasts, ['RUN ENDED · TUNE OPENED']);
  // Past its 60 s it is over: ended by the time, its score kept, not said.
  r = tuneHoldRig();
  r.env.fs = 'running'; r.env.fsLeft = 0; r.env.open = true;
  r.watchTuneHold();
  assert.equal(r.env.fs, 'done');
  assert.deepEqual(r.env.toasts, []);
  // Free flight: held, nothing ended, nothing said.
  r = tuneHoldRig();
  r.env.open = true;
  r.watchTuneHold();
  assert.deepEqual(r.env.toasts, []);
  assert.equal(r.timedRunLive(), false);
  // A keyboard (no hold): a run flies on under Tune.
  r = tuneHoldRig();
  r.env.kind = 'keyboard'; r.env.runActive = true; r.env.open = true;
  r.watchTuneHold();
  assert.deepEqual(r.env.calls, [], 'no hold, no end');
  // CLOSE over an armed quad: the wait, said; the thumb on the other stick
  // (Mode 2: the right) is not the throttle; on the throttle stick it flies on.
  r = tuneHoldRig();
  r.env.open = true; r.watchTuneHold();
  assert.equal(r.wait(), false, 'no wait while Tune is open');
  r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), true, 'the wait after CLOSE');
  assert.deepEqual(r.env.toasts, ['TOUCH THROTTLE TO FLY']);
  r.env.active.R = 7; r.watchTuneHold();
  assert.equal(r.wait(), true, 'the right stick is not the throttle in Mode 2');
  r.env.active.L = 3; r.watchTuneHold();
  assert.equal(r.wait(), false, 'the thumb on the throttle: flying');
  assert.equal(r.env.opacity, '0', 'its line gone');
  // Mode 1: the throttle is the right stick.
  r = tuneHoldRig();
  r.env.side = 'right'; r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  r.env.active.L = 1; r.watchTuneHold();
  assert.equal(r.wait(), true);
  r.env.active.R = 2; r.watchTuneHold();
  assert.equal(r.wait(), false);
  // A thumb held on the throttle through Tune: no wait at all.
  r = tuneHoldRig();
  r.env.active.L = 4; r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), false);
  assert.deepEqual(r.env.toasts, []);
  // Disarmed at CLOSE (on the pad, after RESET QUAD): no wait.
  r = tuneHoldRig();
  r.env.armed = false; r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), false);
  // Over when disarmed, or when touch stops being the input (a pad picked).
  for (const end of [(e) => { e.armed = false; }, (e) => { e.kind = 'radio'; }]) {
    r = tuneHoldRig();
    r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
    assert.equal(r.wait(), true);
    end(r.env); r.watchTuneHold();
    assert.equal(r.wait(), false);
  }
  // On bf the frame's armed is stale while paused: ARM (aux.arm off) ends the wait.
  r = tuneHoldRig();
  r.env.core = 'bf'; r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), true);
  r.env.auxArm = false; r.watchTuneHold();
  assert.equal(r.wait(), false, 'a bf disarm in the wait ends it');
  assert.equal(r.env.opacity, '0');
  r = tuneHoldRig();
  r.env.core = 'bf'; r.env.auxArm = false; r.env.turtle = 1; r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), true, 'turtle counts as armed');
  // The wait's line goes while another wait covers it (Tune again, the menu,
  // a replay, the builder, the result card), and a thumb then is not the
  // pilot's on the stick; it comes back after.
  for (const [what, on, off] of [['Tune again', (e) => { e.open = true; }, (e) => { e.open = false; }], ['the menu', (e) => { e.menuOpen = true; }, (e) => { e.menuOpen = false; }],
    ['a replay', (e) => { e.replayOn = true; }, (e) => { e.replayOn = false; }], ['the builder', (e) => { e.builderOn = true; }, (e) => { e.builderOn = false; }],
    ['the result card', (e) => { e.resultAsk = {}; }, (e) => { e.resultAsk = null; }]]) {
    r = tuneHoldRig();
    r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
    assert.equal(r.env.opacity, '1', what + ': the line up first');
    on(r.env); r.watchTuneHold();
    assert.ok(r.wait() && r.env.opacity === '0' && r.env.toasts.length === 1, what + ': the line gone, still waiting');
    r.env.active.L = 9; r.watchTuneHold();
    assert.equal(r.wait(), true, what + ': a touch under it does not end the wait');
    r.env.active.L = null; off(r.env); r.watchTuneHold();
    assert.ok(r.wait() && r.env.opacity === '1' && r.env.toasts.length === 2, what + ': back, said again');
  }
  // The thumb down with another toast up: that toast stays.
  r = tuneHoldRig();
  r.env.open = true; r.watchTuneHold(); r.env.open = false; r.watchTuneHold();
  r.env.text = 'CLOSE TUNE TO ARM'; r.env.opacity = '1'; r.env.active.L = 2; r.watchTuneHold();
  assert.ok(!r.wait() && r.env.opacity === '1' && r.env.text === 'CLOSE TUNE TO ARM', 'another toast left alone');
  // Said only while it is the only wait (not under the menu), and over
  // another toast only once that one has faded.
  r = tuneHoldRig();
  r.env.open = true; r.watchTuneHold(); r.env.menuOpen = true; r.env.open = false; r.watchTuneHold();
  assert.equal(r.wait(), true);
  assert.deepEqual(r.env.toasts, [], 'not over the menu');
  r.env.menuOpen = false; r.env.text = 'SOUND ON'; r.env.opacity = '1'; r.watchTuneHold();
  assert.deepEqual(r.env.toasts, [], 'not over a toast still up');
  r.env.opacity = '0'; r.watchTuneHold();
  assert.deepEqual(r.env.toasts, ['TOUCH THROTTLE TO FLY'], 'once it fades');
});

// ---------- Chrome ----------
function resolveChrome() {
  const names = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'chrome'].filter(Boolean);
  for (const n of names) {
    if (existsSync(n)) return n;
    const which = spawnSync('which', [n], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return process.env.CHROME || 'google-chrome';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mime = (p) => ({ '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.webp': 'image/webp',
  '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg' })[extname(p)] || 'application/octet-stream';

async function serveRoot() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/sim.html';
    const file = join(root, rel.replace(/^\/+/, ''));
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
    try { res.writeHead(200, { 'content-type': mime(file) }); res.end(readFileSync(file)); } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port };
}

let cdpSeq = 0;
function cdp(ws, method, params) {
  const id = ++cdpSeq;
  ws.send(JSON.stringify({ id, method, params: params || {} }));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('cdp timeout ' + method)), 30000);
    function on(msg) {
      let o; try { o = JSON.parse(typeof msg.data === 'string' ? msg.data : msg.data.toString()); } catch (e) { return; }
      if (o.id !== id) return;
      clearTimeout(t); ws.removeEventListener('message', on);
      if (o.error) reject(new Error(method + ': ' + JSON.stringify(o.error))); else resolve(o.result || {});
    }
    ws.addEventListener('message', on);
  });
}
async function evaluate(ws, expression) {
  const r = await cdp(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page: ' + JSON.stringify(r.exceptionDetails.exception ? r.exceptionDetails.exception.description || r.exceptionDetails.exception.value : r.exceptionDetails.text));
  return r.result ? r.result.value : undefined;
}
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch (e) { /* ignore */ } }
}

const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const TX = 'RM TX16S Joystick (Vendor: 1209 Product: 4f54)';
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
// TX16S Classic: roll, pitch, THROTTLE, yaw, then AUX1..4 at rest.
const txPad = (thr, roll = 0) => ({ id: TX, mapping: '', axes: [roll, 0, thr, 0, -1, -1, -1, -1], buttons: 24, on: true });
// A spring gamepad, Mode 2: LX yaw, LY throttle (up is -1), RX roll, RY pitch.
const xboxPad = (ly, rx = 0) => ({ id: XBOX, mapping: 'standard', axes: [0, ly, rx, 0], buttons: 17, on: true });

// Before the page's scripts: navigator.getGamepads() from window.__pads.list
// (kept in sessionStorage, so a reload keeps it).
const FAKE_PADS = String.raw`(() => {
  const KEY = '__fakePads';
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { /* none */ }
  const pads = window.__pads = saved || { list: [] };
  Object.defineProperty(Navigator.prototype, 'getGamepads', {
    configurable: true,
    value() {
      try { sessionStorage.setItem(KEY, JSON.stringify(pads)); } catch (e) { /* ignore */ }
      const out = [null, null, null, null];
      pads.list.forEach((p, i) => { if (p.on) out[i] = { id: p.id, index: i, mapping: p.mapping || '', connected: true, timestamp: performance.now(),
        axes: p.axes.slice(), buttons: Array.from({ length: p.buttons || 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; });
      return out;
    },
  });
})()`;

// In the page: the state the tests read, the pads' axes, a per-frame record.
const PAGE = String.raw`(() => {
  const s = window._sim;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(8); } return !!fn(); };
  // n animation frames from now. The arm state moves in the page's 4 ms input
  // poll and the HUD (hint, Calibrate) is drawn once a frame, after it: wait
  // for frames, not time, before reading the HUD (CI's software GPU draws few).
  const frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  const tEl = document.getElementById('toast');
  const toasts = [];
  new MutationObserver(() => { const x = tEl.textContent; if (x && toasts[toasts.length - 1] !== x) toasts.push(x); })
    .observe(tEl, { childList: true, characterData: true, subtree: true });
  const hintEl = document.getElementById('hudArmHint');
  const calEl = document.getElementById('hudArmCal');
  function snap() {
    const c = s.coreState(), h = s.armHelp(), a = s.audio.debug();
    return { core: s.core(), armed: !!c.armed, z: +c.position.z.toFixed(3), t: s.stickOverlay().stick.t, help: h,
      hint: hintEl.classList.contains('show') ? hintEl.textContent : null, cal: !calEl.hidden && calEl.getBoundingClientRect().width > 0,
      calib: document.getElementById('calib').classList.contains('show'), touchOn: document.body.classList.contains('touch-on'),
      toast: tEl.textContent, toastOp: +getComputedStyle(tEl).opacity, offer: !!document.getElementById('toastKeys') && +tEl.style.opacity > 0,
      cues: a.graph ? a.cues : null, actx: a.state, toasts: toasts.slice(-4) };
  }
  const axis = (i, a, v) => { window.__pads.list[i].axes[a] = v; };
  // Each painted frame, after the page's own loop (a rAF callback registered
  // after it runs after it): the core's armed, the toast as drawn, the cues.
  let rec = null;
  function frame(now) {
    if (!rec) return;
    const c = s.coreState(), a = s.audio.debug();
    rec.push({ at: Math.round(now), armed: !!c.armed, beeper: c.beeper === true, flash: tEl.classList.contains('arm-flash'), text: tEl.textContent,
      op: +getComputedStyle(tEl).opacity, cues: a.graph ? Object.assign({}, a.cues) : null, beeperGain: a.graph ? a.beeperGain : null });
    requestAnimationFrame(frame);
  }
  const record = () => { rec = []; requestAnimationFrame(frame); };
  const stopRec = () => { const r = rec; rec = null; return r; };
  window.__ia = { s, wait, until, frames, snap, axis, record, stopRec, toasts };
  return true;
})()`;

test('first flights in Chrome: the input pick, the arm said, the arm frame', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();

  async function pass(opts, flow) {
    const profile = mkdtempSync(join(tmpdir(), 'qm-inarm-'));
    const [w, h] = opts.view || [960, 540];
    const child = spawnBrowser(resolveChrome(), [
      '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--hide-scrollbars',
      '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update',
      '--disable-background-networking', '--disable-sync', `--window-size=${w},${h}`, ...(process.env.SIM_GPU_OFF === '1' ? ['--disable-gpu'] : []),
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    let ws = null;
    try {
      let debugPort = 0;
      for (let i = 0; i < 600 && !debugPort; i++) { await sleep(100); try { debugPort = +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ } }
      assert.ok(debugPort, 'no DevTools port\n' + stderr.slice(-400));
      let page = null;
      for (let i = 0; i < 300 && !page; i++) {
        await sleep(100);
        try { page = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((p) => p.type === 'page' && p.webSocketDebuggerUrl); } catch (e) { /* coming up */ }
      }
      assert.ok(page, 'no CDP page\n' + stderr.slice(-400));
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
      await cdp(ws, 'Runtime.enable');
      await cdp(ws, 'Page.enable');
      // opts.mobile: a phone (as tools/test_sim_mobile_launch.mjs): its screen, touch, its user agent.
      await cdp(ws, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: opts.mobile ? 3 : 1, mobile: !!opts.mobile });
      if (opts.mobile) {
        await cdp(ws, 'Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        await cdp(ws, 'Emulation.setUserAgentOverride', { userAgent: PHONE_UA, platform: 'Android' });
      }
      // opts.ua: another browser's user agent (Safari on a Mac), on a desktop.
      if (opts.ua) await cdp(ws, 'Emulation.setUserAgentOverride', { userAgent: opts.ua, platform: opts.platform || '' });
      if (process.env.SIM_CPU_THROTTLE) await cdp(ws, 'Emulation.setCPUThrottlingRate', { rate: +process.env.SIM_CPU_THROTTLE });
      await cdp(ws, 'Page.addScriptToEvaluateOnNewDocument', { source: PILOT_SEED + FAKE_PADS });
      await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/robots.txt` });
      await sleep(250);
      await evaluate(ws, `(() => { localStorage.clear(); const seed = ${JSON.stringify(opts.storage || {})}; for (const k of Object.keys(seed)) localStorage.setItem(k, seed[k]);
        sessionStorage.setItem('__fakePads', JSON.stringify(${JSON.stringify({ list: opts.pads || [] })})); return true; })()`);
      await cdp(ws, 'Page.navigate', { url: `http://127.0.0.1:${port}/sim.html?quality=low${opts.query ? '&' + opts.query : ''}` });
      const core = opts.core || 'bf';
      const boot = async () => {
        let ready = false;
        for (let i = 0; i < 240 && !ready; i++) {
          await sleep(250);
          try { ready = await evaluate(ws, `!!(window._sim && window._sim.core && window._sim.core() === ${JSON.stringify(core)} && window._simQueryBooted && window._sim.armHelp && window._sim.looks && window._sim.looks.fps && window._sim.looks.fps.ready)`); } catch (e) { /* loading */ }
        }
        assert.ok(ready, `the ${core} core flies`);
        await evaluate(ws, PAGE);
      };
      await boot();
      const keyEv = (type, key, code, vk) => cdp(ws, 'Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
      const KEYS = { w: ['w', 'KeyW', 87], space: [' ', 'Space', 32], enter: ['Enter', 'Enter', 13], up: ['ArrowUp', 'ArrowUp', 38], esc: ['Escape', 'Escape', 27],
        tab: ['Tab', 'Tab', 9], help: ['?', 'Slash', 191] };
      const api = {
        js: async (body) => { const v = await evaluate(ws, `(async () => { const I = window.__ia, s = I.s; ${body} })()`); return typeof v === 'string' ? JSON.parse(v) : v; },
        reload: async () => { await cdp(ws, 'Page.reload', {}); await boot(); },
        // One keydown (rawKeyDown only: rawKeyDown + keyDown toggles Space twice).
        hold: (down, k) => keyEv(down ? 'rawKeyDown' : 'keyUp', ...KEYS[k]),
        key: async (k) => { await keyEv('rawKeyDown', ...KEYS[k]); await keyEv('keyUp', ...KEYS[k]); },
        // A real click (a user activation: the audio unlocks on it).
        click: async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await cdp(ws, 'Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); },
        clickSel: async (sel) => {
          const b = await evaluate(ws, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
          assert.ok(b, sel + ' on screen');
          await api.click(b.x, b.y);
        },
        // A finger on it and off (a real touch, as a phone).
        tapSel: async (sel) => {
          const b = await evaluate(ws, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
          assert.ok(b, sel + ' on screen');
          await cdp(ws, 'Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
          await sleep(60);
          await cdp(ws, 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        },
        // A finger put on it and kept there (a thumb on a stick); touchUp lifts it.
        touchDown: async (sel) => {
          const b = await evaluate(ws, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
          assert.ok(b, sel + ' on screen');
          await cdp(ws, 'Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
        },
        touchUp: () => cdp(ws, 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
        view: (vw, vh) => cdp(ws, 'Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: opts.mobile ? 3 : 1, mobile: !!opts.mobile }),
      };
      await flow(api);
    } finally {
      try { if (ws) ws.close(); } catch (e) { /* ignore */ }
      killTree(child);
      await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)]);
      for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(500); } }
    }
  }
  const snap = 'return JSON.stringify(I.snap());';
  // Fly, The Rig, from the launch screen.
  const flyRig = `document.getElementById('menuFly').click(); await I.wait(200); document.querySelector('#menuLayer [data-fly-map="rig"]').click(); document.getElementById('menuFreestyle').click();
    await I.until(() => !document.body.classList.contains('menu-open'), 3000); await I.wait(600); return 1;`;

  try {
    await t.test('a desktop picks Touch sticks, then gets the keyboard back: W offers it, Enter takes it, W flies; Controls in flight picks either, and it is remembered', async () => {
      await pass({ view: [1280, 720] }, async (a) => {
        let r = await a.js(`return JSON.stringify({ card: !!(window._feel && window._feel.promptOpen), touchBtn: !!document.getElementById('feelTouch') });`);
        assert.equal(r.card, true, 'the first-run card');
        await a.clickSel('#feelTouch');
        await a.js(flyRig);
        r = await a.js(snap);
        assert.equal(r.help.choice, 'touch');
        assert.equal(r.touchOn, true);
        // An arrow on a focused select is the select's (a synthetic key: its
        // option stays as it is): no offer.
        r = await a.js(`document.getElementById('bfRatePreset').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })); await I.wait(300); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.offer, false, 'an arrow on a select offers nothing: ' + JSON.stringify(r));
        // W: the keyboard offered, nothing else.
        await a.key('w');
        r = await a.js(`await I.until(() => I.snap().offer, 2000); return JSON.stringify(I.snap());`);
        assert.equal(r.offer, true, 'W offers the keyboard: ' + JSON.stringify(r));
        assert.match(r.toast, /Fly with keyboard \[Enter\]/);
        assert.equal(r.armed, false);
        // Space with the offer up: no arm (a desktop's Space had armed with no throttle to fly on).
        await a.key('space');
        await a.js('await I.wait(500); return 1;');
        r = await a.js(snap);
        assert.equal(r.armed, false, 'Space does not arm under touch with a keyboard: ' + JSON.stringify(r));
        assert.equal(r.offer, true);
        // Enter: one press, the keyboard flies.
        await a.key('enter');
        r = await a.js(`await I.until(() => !I.snap().touchOn, 2000); return JSON.stringify(I.snap());`);
        assert.equal(r.help.choice, 'keyboard', 'saved: ' + JSON.stringify(r));
        assert.equal(r.touchOn, false);
        assert.equal(r.help.kind, 'keyboard');
        await a.hold(true, 'w');
        r = await a.js(`await I.until(() => I.snap().armed && I.snap().z > 0.3, 6000); return JSON.stringify(I.snap());`);
        await a.hold(false, 'w');
        assert.equal(r.armed, true, 'W arms: ' + JSON.stringify(r));
        assert.ok(r.z > 0.3, 'and climbs: ' + r.z);
        await a.key('space');
        await a.js('await I.until(() => !I.snap().armed, 3000); return 1;');
        // Controls is in the in-flight menu; "Fly with" picks Touch, then Keyboard.
        await a.key('esc');
        r = await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 2000);
          const b = document.getElementById('menuControlsFlight'); const seen = !!b.offsetParent; b.click(); await I.wait(300);
          const pick = [...document.querySelectorAll('#menuLayer .input-pick [data-input]')].map((x) => x.dataset.input + ':' + x.getAttribute('aria-pressed'));
          return JSON.stringify({ seen, pick });`);
        assert.equal(r.seen, true, 'Controls in the in-flight menu');
        assert.deepEqual(r.pick, ['keyboard:true', 'touch:false', 'pad:false']);
        await a.clickSel('#menuLayer [data-input="touch"]');
        r = await a.js(`await I.wait(200); await I.frames(2); return JSON.stringify(Object.assign(I.snap(), { pick: [...document.querySelectorAll('#menuLayer [data-input]')].map((x) => x.getAttribute('aria-pressed')) }));`);
        assert.equal(r.help.choice, 'touch');
        assert.equal(r.touchOn, true);
        assert.deepEqual(r.pick, ['false', 'true', 'false']);
        await a.clickSel('#menuLayer [data-input="keyboard"]');
        r = await a.js(`await I.wait(200); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.choice, 'keyboard');
        assert.equal(r.touchOn, false);
        // Remembered: a reload flies the keyboard, no first-run card.
        await a.reload();
        r = await a.js(`await I.wait(500); await I.frames(2); return JSON.stringify(Object.assign(I.snap(), { card: !!(window._feel && window._feel.promptOpen) }));`);
        assert.equal(r.help.choice, 'keyboard');
        assert.equal(r.card, false);
        assert.equal(r.touchOn, false);
      });
    });

    // The radio steps as drawn: shown, each step, the font, the Safari line, OK.
    const help = `const el = document.getElementById('radioHelp'), r = el.getBoundingClientRect(), sl = document.getElementById('radioHelpSafari'), ok = document.getElementById('radioHelpOk');
      const li = [...el.querySelectorAll('li')];
      return JSON.stringify({ shown: !el.hidden && r.width > 0, steps: li.map((x) => x.textContent), font: li.length ? parseFloat(getComputedStyle(li[0]).fontSize) : 0,
        safari: !sl.hidden ? sl.textContent : null, ok: Math.round(ok.getBoundingClientRect().height), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        top: (() => { const t = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return !!t && el.contains(t); })() });`;
    const STEPS = ['Pick USB Joystick on the radio.', 'Wiggle a stick.', 'Try another cable.'];
    // Esc, Controls, Radio / Gamepad: when it was picked (the page's clock).
    const pickRadio = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      await I.until(() => document.body.classList.contains('menu-open'), 2000);
      document.getElementById('menuControlsFlight').click(); await I.wait(300);
      const at = performance.now(); document.querySelector('#menuLayer [data-input="pad"]').click(); return at;`;
    const helpAfter = async (a, at) => a.js(`await I.until(() => !document.getElementById('radioHelp').hidden, 16000); const ms = Math.round(performance.now() - ${at}); ${help.replace('return JSON.stringify({', 'return JSON.stringify({ ms, ')}`);

    await t.test('desktop Safari on a Mac: the No controller card says radios need Chrome or Edge, at once; Radio picked with nothing there, 10 s later the three steps, big, with that line; OK takes them away', async () => {
      await pass({ view: [1280, 720], ua: SAFARI_UA, platform: 'MacIntel' }, async (a) => {
        let r = await a.js(`const c = document.getElementById('feelSafari'); return JSON.stringify({ card: !!(window._feel && window._feel.promptOpen), ua: navigator.userAgent,
          line: c && c.getBoundingClientRect().width > 0 ? c.textContent : null, tx: /TX16S: USB Joystick/.test(document.querySelector('.feel-card').textContent),
          lead: document.querySelector('.feel-card .menu-lead').textContent, first: document.activeElement && document.activeElement.id });`);
        assert.equal(r.card, true, 'the No controller card');
        assert.match(r.ua, /Version\/18\.1 Safari/, 'the page has Safari\'s agent');
        assert.equal(r.line, SAFARI_RADIO_LINE, 'the line, at once: ' + JSON.stringify(r));
        assert.equal(r.tx, false, 'no TX16S line on Safari');
        assert.doesNotMatch(r.lead, /plug in a radio/i, 'nor a lead that says to plug one in: ' + r.lead);
        assert.equal(r.first, 'feelKeys', 'Fly with keyboard still has the focus');
        await a.clickSel('#feelKeys');
        await a.js(`await I.until(() => !document.body.classList.contains('menu-open') && !(window._feel && window._feel.promptOpen), 5000); await I.wait(500); return 1;`);
        const at = await a.js(pickRadio);
        r = await a.js(`await I.wait(8000); return JSON.stringify({ hidden: document.getElementById('radioHelp').hidden, ms: Math.round(performance.now() - ${at}) });`);
        assert.equal(r.hidden, true, 'not before 10 s: ' + JSON.stringify(r));
        r = await helpAfter(a, at);
        assert.equal(r.shown, true, 'the steps: ' + JSON.stringify(r));
        assert.ok(r.ms >= 10000 && r.ms < 13000, 'at 10 s: ' + r.ms);
        assert.deepEqual(r.steps, STEPS);
        assert.ok(r.font >= 20, 'big: ' + r.font + ' px');
        assert.equal(r.safari, SAFARI_RADIO_LINE, 'with Safari\'s line');
        assert.ok(r.inView && r.top && r.ok >= 44, 'in view, on top, OK 44 px: ' + JSON.stringify(r));
        await a.clickSel('#radioHelpOk');
        r = await a.js(`await I.frames(2); return JSON.stringify({ hidden: document.getElementById('radioHelp').hidden });`);
        assert.equal(r.hidden, true, 'OK takes them away');
      });
    });

    await t.test('desktop Chrome: no Safari line on the card; the keyboard picked within 10 s of Radio, no steps; Radio with nothing there, the three steps at 10 s, no Safari line; a pad arriving takes them away', async () => {
      await pass({ view: [1280, 720] }, async (a) => {
        let r = await a.js(`return JSON.stringify({ line: !!document.getElementById('feelSafari'), tx: /TX16S: USB Joystick/.test(document.querySelector('.feel-card').textContent) });`);
        assert.deepEqual(r, { line: false, tx: true }, 'Chrome: the TX16S line, no Safari line');
        await a.clickSel('#feelKeys');
        await a.js(`await I.until(() => !document.body.classList.contains('menu-open') && !(window._feel && window._feel.promptOpen), 5000); await I.wait(500); return 1;`);
        // Radio, then the keyboard 2 s later: no steps at 10 s.
        let at = await a.js(pickRadio);
        r = await a.js(`await I.wait(2000); document.querySelector('#menuLayer [data-input="keyboard"]').click(); await I.wait(10500);
          return JSON.stringify({ hidden: document.getElementById('radioHelp').hidden, ms: Math.round(performance.now() - ${at}), choice: I.s.armHelp().choice });`);
        assert.equal(r.choice, 'keyboard');
        assert.equal(r.hidden, true, 'the keyboard picked first: no steps ' + JSON.stringify(r));
        // Radio again (the menu still open), nothing there: the steps at 10 s.
        at = await a.js(`const at = performance.now(); document.querySelector('#menuLayer [data-input="pad"]').click(); return at;`);
        r = await helpAfter(a, at);
        assert.equal(r.shown, true, 'the steps: ' + JSON.stringify(r));
        assert.ok(r.ms >= 10000 && r.ms < 13000, 'at 10 s: ' + r.ms);
        assert.deepEqual(r.steps, STEPS);
        assert.ok(r.font >= 20, 'big: ' + r.font + ' px');
        assert.equal(r.safari, null, 'no Safari line in Chrome');
        assert.ok(r.inView && r.top && r.ok >= 44, 'in view, on top, OK 44 px: ' + JSON.stringify(r));
        // A radio arrives (plugged in, a stick moved): the steps go.
        r = await a.js(`window.__pads.list.push({ id: ${JSON.stringify(TX)}, mapping: '', axes: [0, 0, -1, 0, -1, -1, -1, -1], buttons: 24, on: true });
          window.dispatchEvent(new Event('gamepadconnected')); await I.until(() => document.getElementById('radioHelp').hidden, 3000);
          return JSON.stringify({ hidden: document.getElementById('radioHelp').hidden, kind: I.s.armHelp().kind });`);
        assert.equal(r.hidden, true, 'a pad takes them away: ' + JSON.stringify(r));
      });
    });

    await t.test('Keyboard picked in Controls with a gamepad flying: the pad is set aside, the keys fly; the pad moves and takes the sticks again', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [xboxPad(0)] }, async (a) => {
        let r = await a.js(`await I.wait(1500); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.kind, 'gamepad');
        await a.key('esc');
        await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 2000); document.getElementById('menuControlsFlight').click(); await I.wait(300); return 1;`);
        await a.clickSel('#menuLayer [data-input="keyboard"]');
        r = await a.js(`await I.wait(1500); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.kind, 'keyboard', 'the keys fly: ' + JSON.stringify(r.help));
        assert.deepEqual(r.help.aside, [XBOX]);
        assert.equal(r.help.choice, 'keyboard');
        // Back in flight (the input poll waits under the menu), the pad sends input: it flies again.
        await a.key('esc');
        await a.key('esc');
        // Past the page's 3 s hold on re-picking a device just dropped (PAD_REPICK_MS):
        // what keeps it out then is the set-aside.
        r = await a.js(`await I.until(() => !document.body.classList.contains('menu-open'), 2000); await I.wait(4000); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.kind, 'keyboard', 'set aside, the pad stays out while it rests');
        r = await a.js(`I.axis(0, 2, 0.6); await I.until(() => I.s.armHelp().kind === 'gamepad', 3000); I.axis(0, 2, 0); return JSON.stringify(I.snap());`);
        assert.equal(r.help.kind, 'gamepad', 'a controller that moves takes the sticks: ' + JSON.stringify(r.help));
      });
    });

    await t.test('a gamepad resting 8% up arms with no calibration: Ready, a tick, its throttle at 0.0%', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [xboxPad(-0.08)] }, async (a) => {
        await a.click(4, 4); // a gesture: the audio unlocks
        let r = await a.js(`await I.until(() => (I.snap().hint || '').startsWith('Ready'), 8000); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, false, 'the connect-time check passed: ' + JSON.stringify(r.help));
        assert.equal(r.help.pre.t, 0, 'the throttle reads 0 at an 8% rest');
        assert.equal(r.hint, 'Ready — throttle up\nTHR 0.0% · arm under 5%');
        assert.equal(r.cal, false);
        assert.equal(r.actx, 'running');
        assert.ok(r.cues.ready >= 1, 'the ready tick: ' + JSON.stringify(r.cues));
        r = await a.js(`I.axis(0, 1, -0.6); await I.until(() => I.snap().armed, 4000); await I.wait(800); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.armed, true, 'arms: ' + JSON.stringify(r));
        assert.ok(r.z > 0.3, 'and flies: ' + r.z);
        assert.equal(r.calib, false, 'no calibration');
      });
    });

    await t.test('a gamepad drifting 0.2 on roll arms', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [xboxPad(0, 0.2)] }, async (a) => {
        let r = await a.js(`await I.until(() => I.s.armHelp().ready, 8000); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, false, 'the check passed with 0.2 of roll: ' + JSON.stringify(r.help));
        assert.equal(r.help.pre.r, 0.2);
        r = await a.js(`I.axis(0, 1, -0.6); await I.until(() => I.snap().armed, 4000); return JSON.stringify(I.snap());`);
        assert.equal(r.armed, true, 'arms: ' + JSON.stringify(r));
      });
    });

    await t.test('a radio off centre: the hint names the stick and offers Calibrate; centred, the sticks go live', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [txPad(-1, 0.3)] }, async (a) => {
        let r = await a.js(`await I.wait(1500); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, true);
        assert.equal(r.hint, 'Roll 30% off centre — centre the sticks');
        assert.equal(r.cal, true, 'Calibrate offered');
        // The pick holds STICKS SAFE back 3.6 s (announcePlugAndFly), and it came
        // before the look above (the gate held): centred past that, it is said.
        r = await a.js(`await I.wait(3700); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, true, 'still held off centre');
        assert.equal(r.hint, 'Roll 30% off centre — centre the sticks');
        r = await a.js(`I.axis(0, 0, 0); await I.until(() => !I.s.armHelp().gate, 3000); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, false);
        assert.equal(r.cal, false);
        assert.ok(r.toasts.includes('STICKS SAFE — LIVE'), JSON.stringify(r.toasts));
      });
    });

    await t.test('a radio bottoming at 8%: the hint says why with Calibrate, the raise does nothing; calibrated from that button, it arms', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [txPad(-0.84)] }, async (a) => {
        let r = await a.js(`await I.wait(1500); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, true);
        assert.deepEqual(r.help.why, { stick: 't', v: r.help.why.v });
        assert.equal(r.hint, 'Throttle reads 8.0% — needs under 5%');
        assert.equal(r.cal, true);
        r = await a.js(`I.axis(0, 2, 0.2); await I.wait(1500); await I.frames(2); const x = I.snap(); I.axis(0, 2, -0.84); await I.wait(300); return JSON.stringify(x);`);
        assert.equal(r.armed, false, 'the raise does not arm');
        assert.equal(r.hint, 'Throttle reads 60% — needs under 5%');
        await a.clickSel('#hudArmCal');
        r = await a.js(`await I.until(() => I.snap().calib, 2000); return JSON.stringify(I.snap());`);
        assert.equal(r.calib, true, 'Calibrate opens the calibration');
        await a.key('help');
        r = await a.js(`await I.wait(300); return JSON.stringify({ calib: I.snap().calib, card: !!document.querySelector('#menuLayer.show .keys-card'), menu: document.body.classList.contains('menu-open') });`);
        assert.deepEqual(r, { calib: true, card: false, menu: false }, '? leaves the calibration be');
        // The steps, as the overlay asks them: centre (throttle low), roll right, pitch up, yaw right, throttle up, throttle down.
        const steps = await a.js(`
          const step = () => document.getElementById('calibStep').textContent;
          const centre = () => { I.axis(0, 0, 0); I.axis(0, 1, 0); I.axis(0, 3, 0); };
          const plan = [() => { centre(); I.axis(0, 2, -0.84); }, () => I.axis(0, 0, 1), () => { I.axis(0, 0, 0); I.axis(0, 1, -1); },
            () => { I.axis(0, 1, 0); I.axis(0, 3, 1); }, () => { I.axis(0, 3, 0); I.axis(0, 2, 1); }, () => I.axis(0, 2, -0.84)];
          const seen = [];
          for (const go of plan) {
            const s0 = step(); go();
            await I.until(() => step() !== s0 || !I.snap().calib, 6000);
            seen.push(s0);
            centre(); await I.wait(300);
          }
          return JSON.stringify({ seen, open: I.snap().calib });`);
        assert.equal(steps.open, false, 'calibration done: ' + JSON.stringify(steps.seen));
        // The hint is painted by the frame after the poll that makes it ready.
        r = await a.js(`await I.until(() => (I.snap().hint || '').startsWith('Ready'), 8000); return JSON.stringify(I.snap());`);
        assert.equal(r.help.gate, false, JSON.stringify(r.help));
        assert.equal(r.hint, 'Ready — throttle up\nTHR 0.0% · arm under 5%');
        r = await a.js(`I.axis(0, 2, 0.2); await I.until(() => I.snap().armed, 4000); return JSON.stringify(I.snap());`);
        assert.equal(r.armed, true, 'calibrated, it arms: ' + JSON.stringify(r));
      });
    });

    await t.test('the calibration offer after a disarm: a radio steady at 8% gets it; parked at half throttle it gets the readout only', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [txPad(-1)] }, async (a) => {
        let r = await a.js(`await I.until(() => I.s.armHelp().ready, 8000); I.axis(0, 2, -0.2); await I.until(() => I.snap().armed, 4000); return JSON.stringify(I.snap());`);
        assert.equal(r.armed, true);
        await a.key('space');
        r = await a.js(`await I.until(() => !I.snap().armed, 3000); I.axis(0, 2, -0.84); await I.until(() => I.s.armHelp().stuck, 4000); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.armed, false);
        assert.equal(r.help.stuck, true, JSON.stringify(r.help));
        assert.equal(r.hint, 'Throttle stays at 8.0% — needs under 5%');
        assert.equal(r.cal, true);
        r = await a.js(`I.axis(0, 2, 0); await I.wait(2500); await I.frames(2); return JSON.stringify(I.snap());`);
        assert.equal(r.help.stuck, false, 'parked at 50%: no offer');
        assert.equal(r.cal, false);
        assert.equal(r.hint, 'Throttle down 1 s, then up to fly\nTHR 50% · arm under 5%');
      });
    });

    // Tune's close button as drawn: open, where, whether it is what a click
    // there hits, and the panel's last element (the site link).
    // The panel's 0.2 s slide runs on animation frames, which CI's software GPU
    // draws few of: it is off here (NO_SLIDE), and each read waits for the open
    // panel at the window's right edge.
    const NO_SLIDE = `document.getElementById('panel').style.transition = 'none'; return 1;`;
    const TUNE = `await I.until(() => { const q = document.getElementById('panel'); return !q.classList.contains('open') || Math.abs(q.getBoundingClientRect().right - innerWidth) < 1; }, 3000);
      const p = document.getElementById('panel'), b = document.getElementById('panelClose');
      const r = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return JSON.stringify({ open: p.classList.contains('open'), top: Math.round(r.top), h: Math.round(r.height), inPanel: r.left >= pr.left - 1 && r.right <= pr.right + 1,
        onTop: hit === b || b.contains(hit), last: p.lastElementChild && p.lastElementChild.id, text: b.textContent,
        panel: [Math.round(pr.left), Math.round(pr.right), innerWidth], fps: window._sim.looks.fps.avg });`;

    await t.test('Tune\'s close button on a desktop: at the top, nothing over it, still there scrolled to the bottom; a click closes Tune; the site link is last; Tab and Esc still close Tune', async () => {
      await pass({ view: [1280, 720], query: 'map=rig', storage: { quadmathSimInputChoice: 'keyboard' } }, async (a) => {
        await a.js(NO_SLIDE);
        await a.key('tab');
        let r = await a.js(`await I.wait(400); ${TUNE}`);
        assert.equal(r.open, true);
        assert.ok(r.top >= 0 && r.top < 40, 'at the top: ' + JSON.stringify(r));
        assert.equal(r.onTop, true, 'nothing over it: ' + JSON.stringify(r));
        assert.equal(r.inPanel, true);
        assert.equal(r.text, '✕ CLOSE');
        assert.equal(r.last, 'panelHome', 'Back to QuadMath at the bottom');
        // A desktop on the keyboard: the sim runs on under Tune (no hold), and the HUD and Tune name the keys.
        const desk = await a.js(`const c0 = s.simClockMs(); await I.until(() => s.simClockMs() > c0 + 100, 8000);
          const d = (q) => getComputedStyle(document.querySelector(q)).display;
          return JSON.stringify({ d: s.simClockMs() - c0, paused: s.resultCard().paused, keys: [d('#menuBtn .hud-lbl'), d('#gear .hud-lbl'), d('#fpsHud'), d('#btnReset .key-hint'), d('#soundBtn .key-hint')],
            held: d('#panel .sub .touch-only') });`);
        assert.ok(desk.d > 100 && desk.paused === false, 'no hold on a keyboard: ' + JSON.stringify(desk));
        assert.ok(desk.keys.every((x) => x !== 'none'), 'the keys named: ' + JSON.stringify(desk));
        assert.equal(desk.held, 'none', 'no touch-only line');
        r = await a.js(`const pn = document.getElementById('panel'); pn.scrollTop = pn.scrollHeight; await I.wait(300); ${TUNE}`);
        assert.ok(r.top >= 0 && r.top < 40 && r.onTop, 'scrolled to the bottom, still at the top: ' + JSON.stringify(r));
        await a.clickSel('#panelClose');
        r = await a.js(`await I.wait(300); ${TUNE}`);
        assert.equal(r.open, false, 'a click closes Tune');
        await a.key('tab');
        r = await a.js(`await I.wait(300); ${TUNE}`);
        assert.equal(r.open, true);
        await a.key('tab');
        r = await a.js(`await I.wait(300); ${TUNE}`);
        assert.equal(r.open, false, 'Tab closes it');
        await a.key('tab');
        await a.js('await I.wait(300); return 1;');
        await a.key('esc');
        r = await a.js(`await I.wait(300); ${TUNE}`);
        assert.equal(r.open, false, 'Esc closes it');
      });
    });

    await t.test('Tune on a phone: the HUD is icons only and Tune names no keys; armed in the air, Tune ends the 60 s run (RUN ENDED · TUNE OPENED) and holds the flight (the clock and the quad still, ARM beside it takes no tap, no arming); after CLOSE it waits for a thumb on the throttle (TOUCH THROTTLE TO FLY), a thumb held through Tune or put down under it flies on at once, ARM in the wait disarms and ends it; no run from the held flying start (LAND TO START A RUN), one from a takeoff after landing; the close at the top, still there scrolled down, and a tap closes Tune (two landscape screens)', async () => {
      await pass({ mobile: true, view: [844, 390], query: 'map=rig' }, async (a) => {
        await a.js(NO_SLIDE);
        let h = await a.js(`await I.frames(3); const d = (q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).display : 'missing'; };
          return JSON.stringify({ kind: s.armHelp().kind, keys: [d('#menuBtn .hud-lbl'), d('#gear .hud-lbl'), d('#fpsHud'), d('#btnReset .key-hint'), d('#soundBtn .key-hint'), d('#menuPack .key-hint')],
            held: d('#panel .sub .touch-only') });`);
        assert.equal(h.kind, 'touch', JSON.stringify(h));
        assert.deepEqual(h.keys, ['none', 'none', 'none', 'none', 'none', 'none'], 'icons only, no keys named: ' + JSON.stringify(h));
        assert.equal(h.held, 'inline', 'Tune says it pauses the flight');
        // Armed and climbing on a test stick (touch sticks still the input).
        h = await a.js(`s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); await I.wait(1500); s.setTestStick({ r: 0, p: 0, y: 0, t: 0.55 });
          await I.until(() => s.coreState().armed && s.coreState().position.z > 0.25, 15000);
          s.setTestStick({ r: 0, p: 0, y: 0, t: 0.42 });
          const c = s.coreState(); return JSON.stringify({ armed: !!c.armed, z: c.position.z, kind: s.armHelp().kind });`);
        assert.ok(h.armed && h.z > 0.25 && h.kind === 'touch', 'armed in the air on touch: ' + JSON.stringify(h));
        // Free flight's takeoff began a 60 s freestyle run: Tune ends it.
        h = await a.js(`await I.until(() => window._tricks.runState() === 'running', 5000); return JSON.stringify({ fs: window._tricks.runState() });`);
        assert.equal(h.fs, 'running', 'a 60 s run under way');
        await a.tapSel('#gear');
        // Frames run (the positive), the sim clock and the quad do not.
        h = await a.js(`await I.until(() => document.getElementById('panel').classList.contains('open'), 3000); await I.frames(2);
          const said = document.getElementById('toast').textContent, fs = window._tricks.runState(), result = window._tricks.runResult();
          const pos = () => { const p = s.coreState().position; return [p.x, p.y, p.z]; };
          const c0 = s.simClockMs(), p0 = pos(), t0 = performance.now();
          await I.frames(12); await I.until(() => performance.now() - t0 > 800, 3000);
          return JSON.stringify({ open: document.getElementById('panel').classList.contains('open'), paused: s.resultCard().paused,
            dClock: s.simClockMs() - c0, p0, p1: pos(), armed: !!s.coreState().armed, said, fs, result });`);
        assert.equal(h.said, 'RUN ENDED · TUNE OPENED', 'the run ended, said: ' + JSON.stringify(h));
        assert.ok(h.fs === 'idle' && h.result === null, 'voided: no score, no best: ' + JSON.stringify(h));
        assert.ok(h.open && h.paused, 'Tune open, a pause: ' + JSON.stringify(h));
        assert.equal(h.dClock, 0, 'the sim clock holds: ' + JSON.stringify(h));
        assert.deepEqual(h.p1, h.p0, 'the quad holds where it was');
        assert.equal(h.armed, true, 'still armed');
        await a.tapSel('#touchArm');
        h = await a.js(`await I.frames(4); await I.wait(300); const ok = s.tryArm(); await I.frames(2);
          return JSON.stringify({ armed: !!s.coreState().armed, ok, toast: document.getElementById('toast').textContent });`);
        assert.equal(h.armed, true, 'ARM beside Tune takes no tap: ' + JSON.stringify(h));
        assert.ok(h.ok === false && h.toast === 'CLOSE TUNE TO ARM', 'no arming under Tune: ' + JSON.stringify(h));
        // CLOSE: the flight waits for a thumb on the throttle stick (Mode 2:
        // the left), said once the toast before it has gone.
        const THR = '#touchLayer [data-stick="L"]';
        await a.tapSel('#panelClose');
        h = await a.js(`const t = document.getElementById('toast');
          await I.until(() => t.textContent === 'TOUCH THROTTLE TO FLY' && t.style.opacity === '1', 4000);
          const c0 = s.simClockMs(), t0 = performance.now(); await I.frames(6); await I.until(() => performance.now() - t0 > 500, 3000);
          return JSON.stringify({ open: document.getElementById('panel').classList.contains('open'), paused: s.resultCard().paused, d: s.simClockMs() - c0,
            armed: !!s.coreState().armed, said: t.textContent, mode: window._touch.settings.mode, thumb: window._touch.state.active.L });`);
        assert.ok(!h.open && h.paused && h.d === 0 && h.armed, 'CLOSE: still held, armed: ' + JSON.stringify(h));
        assert.ok(h.said === 'TOUCH THROTTLE TO FLY' && h.mode === 2 && h.thumb == null, 'said, no thumb on it: ' + JSON.stringify(h));
        await a.touchDown(THR);
        h = await a.js(`const c0 = s.simClockMs(); await I.until(() => s.simClockMs() > c0 + 200, 8000); const t = document.getElementById('toast');
          return JSON.stringify({ paused: s.resultCard().paused, d: s.simClockMs() - c0, armed: !!s.coreState().armed, thumb: window._touch.state.active.L,
            said: t.style.opacity === '1' ? t.textContent : '', last: t.textContent, fs: window._tricks.runState() });`);
        assert.ok(!h.paused && h.d > 200 && h.armed && h.thumb != null, 'the thumb on the throttle: flying on, armed: ' + JSON.stringify(h));
        assert.notEqual(h.said, 'TOUCH THROTTLE TO FLY', 'its line gone');
        assert.equal(h.fs, 'idle', 'no run from the held flying start: ' + JSON.stringify(h));
        assert.equal(h.last, 'LAND TO START A RUN', 'said: ' + JSON.stringify(h));
        // A thumb kept on the throttle through Tune: no wait at all.
        await a.js(`document.getElementById('gear').click(); await I.until(() => s.resultCard().paused, 3000); await I.frames(2); return 1;`);
        h = await a.js(`const thumb = window._touch.state.active.L; document.getElementById('panelClose').click(); await I.frames(2);
          const c0 = s.simClockMs(); await I.until(() => s.simClockMs() > c0 + 200, 8000);
          return JSON.stringify({ thumb, paused: s.resultCard().paused, d: s.simClockMs() - c0, armed: !!s.coreState().armed });`);
        assert.ok(h.thumb != null && !h.paused && h.d > 200 && h.armed, 'a thumb held through Tune: flying on at once: ' + JSON.stringify(h));
        await a.touchUp();
        h = await a.js(`await I.frames(2); return JSON.stringify({ thumb: window._touch.state.active.L });`);
        assert.equal(h.thumb, null, 'lifted');
        // A thumb put back on the throttle while Tune is open (the sticks stay
        // live under it): flying on at CLOSE.
        await a.js(`document.getElementById('gear').click(); await I.until(() => s.resultCard().paused, 3000); await I.frames(2); return 1;`);
        await a.touchDown(THR);
        h = await a.js(`await I.frames(2); const thumb = window._touch.state.active.L; document.getElementById('panelClose').click(); await I.frames(2);
          const c0 = s.simClockMs(); await I.until(() => s.simClockMs() > c0 + 200, 8000);
          return JSON.stringify({ thumb, paused: s.resultCard().paused, d: s.simClockMs() - c0, armed: !!s.coreState().armed });`);
        assert.ok(h.thumb != null && !h.paused && h.d > 200 && h.armed, 'a thumb put down under Tune: flying on at CLOSE: ' + JSON.stringify(h));
        await a.touchUp();
        // ARM in the wait (bf: the frame's armed is stale while paused): disarmed, the wait over.
        await a.js(`document.getElementById('gear').click(); await I.until(() => s.resultCard().paused, 3000); await I.frames(2);
          document.getElementById('panelClose').click(); await I.frames(4); return 1;`);
        h = await a.js(`return JSON.stringify({ paused: s.resultCard().paused, open: document.getElementById('panel').classList.contains('open'), core: s.core() });`);
        assert.ok(h.paused && !h.open && h.core === 'bf', 'waiting, on bf: ' + JSON.stringify(h));
        await a.tapSel('#touchArm');
        h = await a.js(`await I.until(() => !s.resultCard().paused && !s.coreState().armed, 5000); const t = document.getElementById('toast');
          return JSON.stringify({ paused: s.resultCard().paused, armed: !!s.coreState().armed, said: t.style.opacity === '1' ? t.textContent : '' });`);
        assert.ok(!h.paused && !h.armed, 'ARM in the wait: disarmed, the wait over: ' + JSON.stringify(h));
        assert.notEqual(h.said, 'TOUCH THROTTLE TO FLY', 'its line gone');
        // Down (disarmed), armed and up again: a 60 s run, from a takeoff after landing.
        h = await a.js(`s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); await I.until(() => s.coreState().clearance < 0.05, 8000); await I.wait(300);
          const down = window._tricks.runState();
          for (let i = 0; i < 4 && !s.coreState().armed; i++) { s.tryArm(); await I.wait(500); }
          s.setTestStick({ r: 0, p: 0, y: 0, t: 0.55 });
          await I.until(() => window._tricks.runState() === 'running', 10000);
          const fs = window._tricks.runState();
          window._tricks.voidRun('test'); s.setTestStick({ r: 0, p: 0, y: 0, t: 0 });
          await I.until(() => s.coreState().clearance < 0.05, 8000); await I.wait(300);
          return JSON.stringify({ down, fs, armed: !!s.coreState().armed });`);
        assert.ok(h.down === 'idle' && h.fs === 'running', 'down, then up: a run: ' + JSON.stringify(h));
        // Down from that run, Easy mode disarms 0.5 s after the landing
        // (EASY_DISARM_HOLD_S). A tap on ARM raced it: one that came after
        // that disarm armed the quad again (ARM toggles), and the 'disarmed'
        // check had already passed before the click. So wait for Easy's
        // disarm, tap only a quad still armed after it, and check it stays down.
        h = await a.js(`await I.until(() => !s.coreState().armed, 2000); return JSON.stringify({ armed: !!s.coreState().armed });`);
        if (h.armed) await a.tapSel('#touchArm');
        h = await a.js(`await I.until(() => !s.coreState().armed, 5000); await I.wait(400); return JSON.stringify({ armed: !!s.coreState().armed });`);
        assert.equal(h.armed, false, 'disarmed');
        await a.js(`s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); await I.frames(2); return 1;`);
        for (const [vw, vh] of [[844, 390], [667, 375]]) {
          const size = vw + 'x' + vh;
          await a.view(vw, vh);
          await a.js('await I.wait(600); return 1;');
          await a.tapSel('#gear');
          let r = await a.js(`await I.wait(500); ${TUNE}`);
          assert.equal(r.open, true, size + ': the HUD\'s TUNE opens it');
          assert.ok(r.top >= 0 && r.top < 40 && r.onTop && r.h >= 30, size + ': at the top, a thumb\'s size, nothing over it: ' + JSON.stringify(r));
          r = await a.js(`const pn = document.getElementById('panel'); pn.scrollTop = pn.scrollHeight; await I.wait(300); ${TUNE}`);
          assert.ok(r.top >= 0 && r.top < 40 && r.onTop, size + ': scrolled down, still at the top: ' + JSON.stringify(r));
          await a.tapSel('#panelClose');
          r = await a.js(`await I.wait(500); ${TUNE}`);
          assert.equal(r.open, false, size + ': a tap closes Tune');
        }
        // Disarmed: no thumb wait after those closes.
        h = await a.js(`await I.frames(4); return JSON.stringify({ paused: s.resultCard().paused, armed: !!s.coreState().armed });`);
        assert.ok(!h.paused && !h.armed, 'no wait over a disarmed quad: ' + JSON.stringify(h));
        // Armed in the air, MENU, Home: the launch card. Its Tune holds the
        // armed quad, and CLOSE is the launch card again (armed before Home
        // does not end the trip).
        h = await a.js(`s.setTestStick({ r: 0, p: 0, y: 0, t: 0 }); await I.wait(1500); s.setTestStick({ r: 0, p: 0, y: 0, t: 0.55 });
          await I.until(() => s.coreState().armed && s.coreState().position.z > 0.25, 15000);
          s.setTestStick({ r: 0, p: 0, y: 0, t: 0.42 }); return JSON.stringify({ armed: !!s.coreState().armed });`);
        assert.equal(h.armed, true, 'armed again');
        await a.tapSel('#menuBtn');
        h = await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 3000); document.getElementById('menuHome').click(); await I.frames(2);
          return JSON.stringify({ menu: document.body.classList.contains('menu-open'), inFlight: document.getElementById('startMenu').classList.contains('in-flight'), armed: !!s.coreState().armed });`);
        assert.ok(h.menu && !h.inFlight && h.armed, 'Home: the launch card, the quad held armed: ' + JSON.stringify(h));
        await a.js(`document.getElementById('menuTune').click(); return JSON.stringify(1);`); // under MENU, which a link's flight opens as the pause menu
        h = await a.js(`await I.until(() => document.getElementById('panel').classList.contains('open'), 3000); await I.frames(4);
          return JSON.stringify({ open: document.getElementById('panel').classList.contains('open'), paused: s.resultCard().paused, armed: !!s.coreState().armed });`);
        assert.ok(h.open && h.paused && h.armed, 'the launch card\'s Tune holds the armed quad: ' + JSON.stringify(h));
        await a.tapSel('#panelClose');
        h = await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 3000); await I.frames(2);
          const out = { menu: document.body.classList.contains('menu-open'), inFlight: document.getElementById('startMenu').classList.contains('in-flight'), open: document.getElementById('panel').classList.contains('open') };
          s.setTestStick(null); return JSON.stringify(out);`);
        assert.ok(h.menu && !h.inFlight && !h.open, 'CLOSE: the launch card again: ' + JSON.stringify(h));
      });
    });

    // The launch card as drawn: up, the launch screen (not the in-flight
    // menu), Fly on top; Tune; the hold.
    const CARD = `const m = document.getElementById('startMenu'), b = document.getElementById('menuFly'), r = b.getBoundingClientRect();
      const hit = r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return JSON.stringify({ menu: document.body.classList.contains('menu-open'), inFlight: m.classList.contains('in-flight'), fly: !!r.width && (hit === b || b.contains(hit)),
        open: document.getElementById('panel').classList.contains('open'), paused: s.resultCard().paused, armed: !!s.coreState().armed });`;
    const CARD_UP = `await I.until(() => document.body.classList.contains('menu-open') && !document.getElementById('startMenu').classList.contains('wait'), 10000); await I.frames(2); ${CARD}`;
    const TUNE_UP = `await I.until(() => document.getElementById('panel').classList.contains('open'), 3000); await I.frames(2); ${CARD}`;
    await t.test('the launch card\'s Tune is a round trip: on a phone CLOSE brings the card back (Tune held the backdrop meanwhile); on a desktop CLOSE, Tab and Esc do; armed under it, Tab flies on and Esc is the in-flight menu', async () => {
      await pass({ mobile: true, view: [844, 390] }, async (a) => {
        await a.js(NO_SLIDE);
        let r = await a.js(CARD_UP);
        assert.ok(r.menu && !r.inFlight && r.fly, 'the launch card: ' + JSON.stringify(r));
        await a.tapSel('#doorMenu'); await a.tapSel('#menuTune');
        r = await a.js(TUNE_UP);
        assert.ok(r.open && !r.menu && r.paused, 'Tune, the card gone, the backdrop held (touch sticks): ' + JSON.stringify(r));
        await a.tapSel('#panelClose');
        r = await a.js(CARD_UP);
        assert.ok(r.menu && !r.inFlight && r.fly && !r.open, 'CLOSE: the launch card again: ' + JSON.stringify(r));
      });
      await pass({ view: [1280, 720], storage: { quadmathSimInputChoice: 'keyboard', quadmathSimFirstFlight: 'keys,keyboard,touch,controller' } }, async (a) => {
        await a.js(NO_SLIDE);
        let r = await a.js(CARD_UP);
        assert.ok(r.menu && !r.inFlight && r.fly, 'the launch card: ' + JSON.stringify(r));
        for (const how of ['close', 'tab', 'esc']) {
          await a.clickSel('#doorMenu'); await a.clickSel('#menuTune');
          r = await a.js(TUNE_UP);
          assert.ok(r.open && !r.menu && !r.paused, how + ': Tune, the card gone, the backdrop live (a keyboard): ' + JSON.stringify(r));
          if (how === 'close') await a.clickSel('#panelClose'); else await a.key(how);
          r = await a.js(CARD_UP);
          assert.ok(r.menu && !r.inFlight && r.fly && !r.open, how + ': the launch card again: ' + JSON.stringify(r));
        }
        // Armed under it, the trip is over: Tab closes Tune and the flight goes on; Esc is the in-flight menu.
        await a.clickSel('#doorMenu'); await a.clickSel('#menuTune');
        await a.js(TUNE_UP);
        await a.hold(true, 'w');
        r = await a.js(`await I.until(() => s.coreState().armed, 10000); await I.frames(3); ${CARD}`);
        await a.hold(false, 'w');
        assert.ok(r.armed && r.open && !r.menu, 'armed under the launch card\'s Tune: ' + JSON.stringify(r));
        await a.key('tab');
        r = await a.js(`await I.until(() => !document.getElementById('panel').classList.contains('open'), 3000); await I.frames(3); ${CARD}`);
        assert.ok(!r.open && !r.menu, 'armed: Tab closes Tune, no card: ' + JSON.stringify(r));
        await a.key('esc');
        r = await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 3000); await I.frames(2); ${CARD}`);
        assert.ok(r.menu && r.inFlight, 'Esc: the in-flight menu: ' + JSON.stringify(r));
      });
    });

    await t.test('the keys card: ? in flight opens it over the menu, ? again closes it back to flight; Controls\' All keys opens it, Esc goes back to the menu; it lists every key in the list, and the legend shows the list\'s lines', async () => {
      await pass({ view: [1280, 720], query: 'map=rig', storage: { quadmathSimInputChoice: 'keyboard' } }, async (a) => {
        const CARD = `const L = document.getElementById('menuLayer'); const up = L.classList.contains('show') && !!L.querySelector('.keys-card');
          return JSON.stringify({ up, menu: document.body.classList.contains('menu-open'),
            rows: [...L.querySelectorAll('.keys-card .keys-list dt')].map((dt) => dt.textContent + ' — ' + dt.nextElementSibling.textContent),
            groups: [...L.querySelectorAll('.keys-card .keys-group')].map((h) => h.textContent),
            legend: [...document.querySelectorAll('#legend b')].map((b) => b.textContent) });`;
        let r = await a.js(`await I.wait(300); ${CARD}`);
        assert.deepEqual(r.legend, HOTKEYS.filter((k) => k.legend).map((k) => k.keys + ' — ' + k.does), 'the legend: the list\'s lines');
        assert.equal(r.up, false);
        await a.key('help');
        r = await a.js(`await I.wait(300); ${CARD}`);
        assert.equal(r.up, true, '? opens the keys card');
        assert.equal(r.menu, true, 'over the menu (the sim waits)');
        assert.deepEqual(r.groups, HOTKEY_GROUPS);
        assert.deepEqual(r.rows, HOTKEY_GROUPS.flatMap((g) => HOTKEYS.filter((k) => k.group === g).map((k) => k.keys + ' — ' + k.does)), 'every key in the list');
        await a.key('help');
        r = await a.js(`await I.wait(300); ${CARD}`);
        assert.equal(r.up, false, '? again closes it');
        assert.equal(r.menu, false, 'back to flight');
        await a.key('esc');
        await a.js(`await I.until(() => document.body.classList.contains('menu-open'), 2000); document.getElementById('menuControlsFlight').click(); await I.wait(300); return 1;`);
        await a.clickSel('#keysOpen');
        r = await a.js(`await I.wait(300); ${CARD}`);
        assert.equal(r.up, true, 'Controls\' All keys opens it');
        await a.key('esc');
        r = await a.js(`await I.wait(300); ${CARD}`);
        assert.equal(r.up, false);
        assert.equal(r.menu, true, 'Esc: back to the menu');
        // ? in a Tune number box is the box's.
        await a.key('esc');
        await a.js(`await I.until(() => !document.body.classList.contains('menu-open'), 2000); document.getElementById('panel').classList.add('open');
          const box = [...document.querySelectorAll('#panel input[type=number], #panel input[type=text]')].find((e) => e.offsetParent); box.focus(); return 1;`);
        await a.key('help');
        r = await a.js(`await I.wait(300); return JSON.stringify({ focus: document.activeElement && document.activeElement.type, card: !!document.querySelector('#menuLayer.show .keys-card'), menu: document.body.classList.contains('menu-open') });`);
        assert.ok(/^(number|text)$/.test(r.focus) && !r.card && !r.menu, '? in a Tune box does not open the card: ' + JSON.stringify(r));
      });
    });

    // The arm and disarm frames, from the per-frame record.
    // Each starts its record and waits three drawn frames (not a fixed time:
    // CI's software GPU can take over a second a frame) before the arm, so the
    // record holds frames from before it; and three more before it stops, so it
    // holds frames from after the arm or disarm.
    const armFrame = (rec) => rec.findIndex((f) => f.armed);
    const flashOn = (f) => f.flash && f.text === 'ARMED' && f.op >= 0.99;
    function checkArm(rec, label, js) {
      const i = armFrame(rec);
      assert.ok(i > 0, label + ': armed within the record, not before it: ' + JSON.stringify(rec.slice(0, 3)));
      assert.equal(rec[i - 1].flash, false, label + ': no flash before');
      assert.ok(flashOn(rec[i]), label + ': ARMED at full strength on the arm frame: ' + JSON.stringify(rec.slice(i - 1, i + 2)));
      if (js) assert.equal(rec[i].cues.arm, rec[i - 1].cues.arm + 1, label + ': the arm tone on the arm frame: ' + JSON.stringify(rec.slice(i - 1, i + 2)));
      else {
        assert.equal(rec[i].cues.arm, 0, label + ': no cue over Betaflight\'s beep');
        assert.ok(rec.slice(i, i + 3).some((f) => f.beeper), label + ': Betaflight\'s arming beep: ' + JSON.stringify(rec.slice(i, i + 3)));
      }
      return i;
    }
    function checkDisarm(rec, from, label, bf) {
      const j = rec.findIndex((f, k) => k > from && !f.armed);
      assert.ok(j > from, label + ': disarmed in the record');
      assert.equal(rec[j].cues.disarm, rec[j - 1].cues.disarm + 1, label + ': the disarm tone on the disarm frame: ' + JSON.stringify(rec.slice(j - 1, j + 2)));
      if (bf) {
        const under = rec.filter((f, k) => k >= j && f.at - rec[j].at < DISARM_BEEPER_MUTE_S * 1000 - 100);
        assert.ok(under.every((f) => f.beeperGain < 0.01), label + ': Betaflight\'s disarm beeps held off under it: ' + JSON.stringify(under));
      }
    }

    await t.test('the arm frame on the js core: ARMED and the arm tone on it (keyboard W); the disarm tone on Space\'s', async () => {
      await pass({ query: 'map=rig&core=js', core: 'js', storage: { quadmathSimInputChoice: 'keyboard' } }, async (a) => {
        await a.click(4, 4);
        await a.js(`await I.wait(1500); await I.until(() => +getComputedStyle(document.getElementById('toast')).opacity === 0, 6000); I.record(); await I.frames(3); return 1;`);
        await a.hold(true, 'w');
        await a.js(`await I.until(() => I.snap().armed, 4000); await I.wait(300); return 1;`);
        await a.hold(false, 'w');
        await a.key('space');
        const rec = await a.js(`await I.until(() => !I.snap().armed, 3000); await I.wait(300); await I.frames(3); return JSON.stringify(I.stopRec());`);
        assert.equal(rec[0].cues !== null, true, 'the audio unlocked');
        const i = checkArm(rec, 'js keyboard W', true);
        checkDisarm(rec, i, 'js Space', false);
      });
    });

    await t.test('the arm frame on the bf core: ARMED on it, Betaflight\'s beep the tone (a radio\'s raise); the disarm tone on Space\'s, its beeps held off', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'radio' }, pads: [txPad(-1)] }, async (a) => {
        await a.click(4, 4);
        await a.js(`await I.until(() => I.s.armHelp().ready, 8000); await I.until(() => +getComputedStyle(document.getElementById('toast')).opacity === 0, 6000); I.record(); await I.frames(3); return 1;`);
        await a.js(`I.axis(0, 2, -0.4); await I.until(() => I.snap().armed, 4000); await I.wait(500); I.axis(0, 2, -1); return 1;`);
        await a.key('space');
        const rec = await a.js(`await I.until(() => !I.snap().armed, 3000); await I.wait(500); await I.frames(3); return JSON.stringify(I.stopRec());`);
        const i = checkArm(rec, 'bf radio raise', false);
        checkDisarm(rec, i, 'bf Space', true);
      });
    });

    await t.test('the arm frame on the bf core with touch sticks and with the keyboard\'s Space', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'touch' } }, async (a) => {
        await a.click(4, 4);
        let rec = await a.js(`
          const stick = { r: 0, p: 0, y: 0, t: 0 };
          window._touch.read = () => ({ ...stick });
          window._touch.enabled = true;
          await I.wait(1500); await I.until(() => +getComputedStyle(document.getElementById('toast')).opacity === 0, 6000);
          I.record(); await I.frames(3);
          stick.t = 0.6; await I.until(() => I.snap().armed, 4000); await I.wait(300); stick.t = 0; await I.frames(3);
          return JSON.stringify(I.stopRec());`);
        checkArm(rec, 'bf touch raise', false);
      });
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'keyboard' } }, async (a) => {
        await a.click(4, 4);
        await a.js(`await I.wait(1500); await I.until(() => +getComputedStyle(document.getElementById('toast')).opacity === 0, 6000); I.record(); await I.frames(3); return 1;`);
        await a.key('space');
        const rec = await a.js(`await I.until(() => I.snap().armed, 3000); await I.wait(300); await I.frames(3); return JSON.stringify(I.stopRec());`);
        checkArm(rec, 'bf keyboard Space', false);
      });
    });

    // The FPV camera's tilt: what Tune says, what is drawn (the quad level on
    // its pad), and every change of it, a frame at a time.
    const CAM = String.raw`const $ = (id) => document.getElementById(id);
      const drawn = () => { const q = s.camera.quaternion; return Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.x - q.y * q.z)))) * 180 / Math.PI; };
      const log = [];
      let last = null;
      (function f() { const v = +$('s_cam').value; if (v !== last) { last = v; log.push(v); } requestAnimationFrame(f); })();
      window.__cam = { log, read: () => ({ deg: +$('s_cam').value, label: $('v_cam').textContent, drawn: +drawn().toFixed(1), preset: $('camTiltPreset').value,
        said: $('camTiltPreset').selectedOptions[0].textContent, saved: localStorage.getItem('quadmathSimCamDeg'), kind: I.snap().help.kind }) };
      return 1;`;
    const camIs = async (a, deg, preset, saved, what) => {
      const r = await a.js('await I.frames(4); return JSON.stringify(window.__cam.read());');
      assert.deepEqual([r.deg, r.label, r.preset, r.saved], [deg, deg + '°', preset, saved], what + ': ' + JSON.stringify(r));
      return r;
    };
    const camDrawn = async (a, deg) => {
      const r = await a.js(`await I.until(() => Math.abs(window.__cam.read().drawn - ${deg}) <= 1, 8000); return JSON.stringify(window.__cam.read());`);
      assert.ok(Math.abs(r.drawn - deg) <= 1, 'drawn at ' + deg + ': ' + JSON.stringify(r));
    };
    const camKey = (a, k) => a.js(`for (const e of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(e, { key: '${k}', bubbles: true })); return 1;`);
    const camLog = async (a, body, want, what) => {
      const r = await a.js(`window.__cam.log.length = 0; ${body}; return JSON.stringify(window.__cam.log);`);
      assert.deepEqual(r, want, what);
    };
    const pick = (a, v) => a.js(`const e = document.getElementById('camTiltPreset'); e.value = '${v}'; e.dispatchEvent(new Event('change')); return 1;`);
    const step = (a, id) => a.js(`document.getElementById('${id}').click(); return 1;`);
    const cls = (a, c) => a.js(`document.querySelector('#panel .class-pick [data-class="${c}"]').click(); await I.wait(500); return 1;`);

    await t.test('the camera on the keyboard with no angle set: 20 in Angle, 30 in Acro and Horizon, the 85 its own 15; a set angle is saved and flies everywhere, Auto clears it', async () => {
      await pass({ query: 'map=rig', storage: { quadmathSimInputChoice: 'keyboard' } }, async (a) => {
        await a.js(CAM);
        await camIs(a, 20, 'auto', null, 'Angle');
        await camDrawn(a, 20);
        await camLog(a, `for (const k of ['3', '2', '1']) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true })); await I.frames(4); }`,
          [30, 20], 'Acro, Horizon, Angle: one move in, one back');
        await camKey(a, '3');
        await camIs(a, 30, 'auto', null, 'Acro');
        await camDrawn(a, 30);
        await camKey(a, '1');
        await cls(a, 'whoop85');
        await camIs(a, 15, 'auto', null, 'the 85 in Angle');
        await cls(a, 'whoop65');
        await camIs(a, 20, 'auto', null, 'the 65 back');
        await step(a, 'btnCamUp');
        await camIs(a, 25, '25', '25', '+5');
        await camKey(a, '3');
        await camIs(a, 25, '25', '25', 'a set angle in Acro');
        await cls(a, 'whoop85');
        await camIs(a, 25, '25', '25', 'a set angle on the 85');
        await cls(a, 'whoop65');
        await step(a, 'btnCamUp');
        await step(a, 'btnCamUp');
        assert.equal((await camIs(a, 35, 'custom', '35', 'off the list')).said, 'Custom');
        await pick(a, '30');
        await camIs(a, 30, '30', '30', 'a preset picked from Custom');
        await step(a, 'btnCamDown');
        await camIs(a, 25, '25', '25', '-5');
        await pick(a, 'auto');
        await camIs(a, 30, 'auto', null, 'Auto, in Acro');
        await camKey(a, '1');
        await camIs(a, 20, 'auto', null, 'and it follows the mode again');
      });
    });

    await t.test('the camera on a phone at 751x260: 15 in Angle on touch, a mode switch in Tune moves it with the flight held, the buttons fit a thumb; the keyboard picked flies 20', async () => {
      await pass({ view: [751, 260], mobile: true, query: 'map=rig', storage: { quadmathSimInputChoice: 'touch' } }, async (a) => {
        await a.js(CAM);
        assert.equal((await camIs(a, 15, 'auto', null, 'Angle on touch')).kind, 'touch');
        await camDrawn(a, 15);
        await a.js(`document.getElementById('gear').click(); await I.until(() => document.getElementById('panel').classList.contains('open'), 5000); return 1;`);
        const flip = `const c = document.querySelector('#panel .cb-angle-mode'); c.checked = !c.checked; c.dispatchEvent(new Event('change')); return 1;`;
        await a.js(flip);
        await camIs(a, 30, 'auto', null, 'Acro, the flight held');
        await a.js(flip);
        await camIs(a, 15, 'auto', null, 'Angle, the flight held');
        const small = await a.js(`document.getElementById('camStep').scrollIntoView({ block: 'center' }); await I.wait(300);
          return JSON.stringify(['btnCamDown', 'btnCamUp', 'camTiltPreset'].map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [id, Math.round(b.width), Math.round(b.height)]; }).filter((b) => b[1] < 44 || b[2] < 44));`);
        assert.deepEqual(small, []);
        await a.tapSel('#btnCamUp');
        await a.js('await I.until(() => window.__cam.read().deg === 20, 3000); return 1;');
        await camIs(a, 20, 'custom', '20', '+5 by a tap');
        await pick(a, 'auto');
        await camIs(a, 15, 'auto', null, 'Auto on touch');
        await a.js(`document.getElementById('gear').click(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await I.until(() => document.body.classList.contains('menu-open'), 3000); document.getElementById('menuControlsFlight').click(); await I.wait(300);
          document.querySelector('#menuLayer [data-input="keyboard"]').click(); return 1;`);
        assert.equal((await camIs(a, 20, 'auto', null, 'the keyboard picked, the menu up')).kind, 'keyboard');
      });
    });

    await t.test('the camera on a radio whose own switch picks Angle: it follows the switch, still through a respawn; a saved angle flies from the load', async () => {
      const on = JSON.stringify({ on: true, arm: { i: 4, sign: 1 }, turtle: null, angle: { i: 5, sign: 1 } });
      const pad = () => ({ ...txPad(-1), axes: [0, 0, -1, 0, -1, 1, -1, -1] });
      for (const saved of [null, '40']) {
        await pass({ query: 'map=rig', pads: [pad()], storage: { [SWITCHES_PREFIX + sanitizeId(TX)]: on, ...(saved ? { quadmathSimCamDeg: saved } : {}) } }, async (a) => {
          await a.js(CAM);
          await a.js(`await I.until(() => I.snap().help.kind === 'radio' && s.coreState().flightMode === 'angle', 10000); return 1;`);
          if (saved) { await camIs(a, 40, 'custom', '40', 'saved'); return; }
          await camIs(a, 20, 'auto', null, 'Angle on the switch');
          await camLog(a, `I.axis(0, 5, -1); await I.until(() => s.coreState().flightMode === 'acro', 8000); await I.frames(4);
            I.axis(0, 5, 1); await I.until(() => s.coreState().flightMode === 'angle', 8000); await I.frames(4);
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true })); await I.wait(1200)`,
            [30, 20], 'one move a switch, none on a respawn');
        });
      }
    });
  } finally {
    server.close();
  }
});
