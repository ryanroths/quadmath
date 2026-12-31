// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// Headless Chrome: the short-landscape touch layout (sim.html syncLandLayout,
// body.land-touch; tools/test_sim_landscape_hud.mjs checks its scope in Node).
// A phone on its side, flown on the touch sticks, at:
//   - 751x260 CSS px: Ryan's Samsung S25+ in Brave, landscape, the page he
//     flies in (2026-12-08). Measured from his screenshot, 3120x1260 image px
//     at about 4.0 image px per CSS px (calibrated on three known sizes in it:
//     the ARM row at 220, the footer at 29, the 112 px stick): the screen less
//     Brave's bar (about 54 px) and the camera cutout (about 31 px).
//   - each phone's landscape screen less a 56 px browser bar: 812x375 is
//     812x319, 844x390 is 844x334, 915x412 is 915x356, 667x375 is 667x319.
// Checked here, the sticks at 72, 112 and 168 px, Mode 2 and Mode 1:
//   - The layout is on. Nothing of the HUD is in a stick's zone (its box and
//     12 px). The footer is hidden in flight. BATT, THR and the armed state
//     are in view (on screen, not covered); ARM and the menu take a tap.
//   - A race at 751x260 (sticks 112 and 168) and 667x319: after 30 s in the
//     air the race offer, one button over THR FLT TWR; in the run the race
//     and live lines and a gate toast; at the finish its time alone, 2 s;
//     then the result panel (its lines, Replay, SHARE, Full loop) and on a low
//     pack NEW PACK in Full loop's place. Nothing in a zone, no two pieces
//     over each other, every button takes a tap.
//   - Loops at 751x260 (sticks 112 and 168): the Rig Loop and a builder loop
//     (the Rig Loop's gates saved as a custom track), each to its finish: the
//     2 s finish toast clear of the result panel; the result in the
//     short-landscape panel (land-res), whole on the screen, out of the stick
//     zones, Replay and SHARE take a tap; then disarmed, the arm hint up and
//     clear of the panel. City (its lap loops) is an archived map, flown
//     only with ?dev=1: skipped on purpose.
//   - The cards at 751x260 and 812x319: the first-flight card, the tutorial
//     (Skip takes it away), the Coach card in flight (Menu ends the drill)
//     and with its result (Retry, Next, Menu take a tap).
//   - Untouched elsewhere: a desktop (1280x720), a touch tablet upright and on
//     its side (768x1024, 1024x768) and a phone on its side flown on a radio
//     (812x375): no land-* class, no --land-stick, the footer shown, #osdTR
//     laid out. A phone upright (390x844) has its own layout, body.port-hud.
//   - A phone upright at 360x677, a first visit: no toast over the launch
//     card's buttons from boot on (the core's toasts are not said over it);
//     the rates toast, said once, waits for the flight.
// Upright, the phone's layout (body.port-hud) and a tablet's trick column
// (body.port-touch) are
// checked in tools/test_sim_fs_run_page.mjs. Both drive the page with
// tools/phone_page_kit.mjs.
// Requires Chrome (CHROME, as tools/test_sim_map_boot.mjs); SKIP_CHROME_BOOT=1
// skips it all (the Node checks are tools/test_sim_landscape_hud.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flipHintText, stuckRespawnText } from '../sim-feel.js';
import { BF_RATES_TOAST_KEY } from '../sim-rates.js';
import { serveRoot, openPage, sleep, phoneStorage, RUN, TX, SEEN, TOAST_GONE_MS } from './phone_page_kit.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// The page viewports, CSS px (see the head of this file).
const RYAN = [751, 260];
// Ryan's S25+ in fullscreen (Android, a go-fly tap): 780x360 at DPR 4, no
// bars. Measured: the ?vp=1 readout on the phone pass (2026-12-14, Chrome).
const RYAN_FULL = [780, 360];
const PHONES = [RYAN, [812, 319], [844, 334], [915, 356], [667, 319], RYAN_FULL];
const STICKS = [72, 112, 168];

const WS = 3.5;
const readTrack = (id) => JSON.parse(readFileSync(join(root, 'tracks', id + '.json'), 'utf8'));
// The Rig Sprint's line (as tools/test_sim_race_offer_page.mjs flies it): a
// point 0.4 m either side of each gate along the line, in metres.
function rigWaypoints(track) {
  const m = (g) => [g.x / WS, g.y / WS, g.z / WS];
  const wps = [];
  track.gates.forEach((g, i) => {
    const c = m(g);
    const n = track.gates[i + 1] ? m(track.gates[i + 1]) : null, p = track.gates[i - 1] ? m(track.gates[i - 1]) : null;
    let nx = Math.sin(g.ry), nz = Math.cos(g.ry);
    const dir = n ? [n[0] - c[0], n[2] - c[2]] : [c[0] - p[0], c[2] - p[2]];
    if (nx * dir[0] + nz * dir[1] < 0) { nx = -nx; nz = -nz; }
    wps.push([c[0] - nx * 0.4, c[1], c[2] - nz * 0.4], c, [c[0] + nx * 0.4, c[1], c[2] + nz * 0.4]);
  });
  return wps;
}

test('a phone on its side at every size (751x260 first), sticks 72/112/168, Mode 2 and Mode 1: nothing in a zone, the footer hidden, BATT THR and the armed state in view, ARM and the menu take a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage() });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    // On from the first frame at Ryan's size, before any resize.
    assert.match((await P.state()).cls, /\bland-touch\b/, 'on at 751x260 from the load');
    const fails = [];
    for (const [W, H] of PHONES) {
      await P.resize(W, H);
      for (const px of STICKS) {
        for (const mode of [2, 1]) {
          await P.sticks(px, mode);
          const tag = `${W}x${H} stick ${px} Mode ${mode}`;
          for (const e of await P.check({ armed: false })) fails.push(tag + ' disarmed: ' + e);
          await P.tap('#touchArm');
          // A refused arm is a failure with its reason (the toasts), and the
          // sweep goes on: every size's results in one run.
          if (!(await P.within(`!!window._sim.coreState().armed`, 5000))) {
            fails.push(tag + ' ARM did not arm: ' + JSON.stringify({ state: await P.state(), at: await P.evaluate(`window.__lh.taps('#touchArm')`) }));
            if (await P.evaluate(`!!window._sim.coreState().armed || document.getElementById('hudArm').textContent !== 'DISARMED'`)) await P.tap('#touchArm');
            continue;
          }
          await P.frames(3);
          for (const e of await P.check({ armed: true })) fails.push(tag + ' armed: ' + e);
          await P.tap('#touchArm');
          await P.until(`!window._sim.coreState().armed`, 5000, tag + ' disarmed on ARM');
          await P.frames(2);
          // The arm hint, once no toast is up: in view, out of the zones.
          await P.toastGone(tag + ' the toast gone');
          await P.frames(2);
          const hint = await P.evaluate(`window.__lh.inView('#hudArmHint')`);
          if (hint) fails.push(tag + ' the arm hint: ' + hint);
          for (const e of await P.check({ armed: false })) fails.push(tag + ' with the hint: ' + e);
        }
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('a race at 751x260 (sticks 112 and 168) and 667x319: the offer, the run\'s lines, the finish, the result panel, NEW PACK on a low pack; nothing in a zone or over another piece, every button takes a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage({ quadmath_pilotName: 'LANDTEST' }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open') && window._sim.map() === 'rig'`, 15000, 'flying the Rig');
    await P.evaluate(`${RUN}.then(() => true)`);
    // In the air until the offer: the freestyle run the takeoff starts is run
    // out at once (as tools/test_sim_race_offer_page.mjs END_RUN), so it
    // comes after 30 s of sim time.
    await P.evaluate(`window.__run.hover(2)`);
    assert.ok(await P.armUp(), 'armed for the hover: ' + JSON.stringify(await P.state()));
    let offerUp = false;
    for (const t0 = Date.now(); !offerUp && Date.now() - t0 < 240000;) {
      offerUp = await P.evaluate(`(window._tricks && window._tricks.runState() === 'running' && window._tricks.step(null, 60), window._sim.raceOffer().shown)`);
      if (!offerUp) await sleep(250);
    }
    assert.ok(offerUp, 'the race offer: ' + JSON.stringify(await P.state()));
    await P.frames(3);
    const sizes = [[RYAN, 112], [RYAN, 168], [[667, 319], 112]];
    const fails = [];
    const at = async (what, o) => {
      for (const [[W, H], px] of sizes) {
        await P.resize(W, H);
        await P.sticks(px, 2);
        for (const e of await P.check(o)) fails.push(`${what} ${W}x${H} stick ${px}: ${e}`);
      }
      await P.resize(...RYAN);
      await P.sticks(112, 2);
    };
    const offer = await P.evaluate(`document.getElementById('raceOfferGo').innerText`);
    assert.equal(offer, 'RACE Rig Sprint · 5 gates', 'one button that names the race');
    await at('the offer', { armed: true, taps: ['#raceOfferGo'], big: ['#raceOfferGo'] });
    // RACE: the sprint, flown.
    await P.evaluate(`(window.__run.stop(), true)`);
    await P.tap('#raceOfferGo');
    await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`, 15000, 'on the sprint\'s pad');
    await P.frames(3);
    await at('the sprint\'s pad', { armed: false });
    const wps = JSON.stringify(rigWaypoints(readTrack('rig-sprint')));
    // 0.6 m/s of sim time: a CI runner's slowest frames still meet each gate.
    await P.evaluate(`window.__run.start(${wps}, 0.6)`);
    assert.ok(await P.armUp(), 'armed on the sprint\'s pad: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.started && window.__run.flight.d > window.__run.flight.total * 0.45`, 240000, 'mid run');
    await P.evaluate(`(window.__run.flight.hold = true, true)`);
    await P.frames(3);
    const run = await P.state();
    assert.match(run.lap, /^GATE \d\/5( · SPLIT [\d:.]+)? · Δ /, 'the race line: ' + run.lap);
    assert.match(run.lap, / · PB /, 'the live line: ' + run.lap);
    assert.match(run.cls, /\bland-run\b/);
    await at('mid run', { armed: true });
    await P.evaluate(`(window.__run.flight.hold = false, true)`);
    await P.until(`window.__run.flight.over`, 240000, 'the finish');
    const fin = await P.evaluate(`window.__run.flight.toast`);
    assert.match(fin, /^LINE [\d:.]+/, 'the finish toast: ' + fin);
    assert.equal(await P.evaluate(`document.querySelectorAll('#toast .toast-splits, #toast button').length`), 0, 'its time alone: no splits, no buttons');
    // 2 s, then gone.
    await P.until(`!window.__lh.toastUp() || document.getElementById('toast').textContent !== ${JSON.stringify(fin)}`, 5000, 'the finish toast gone in 2 s');
    await P.until(`!window._sim.resultCard().up`, 5000, 'no result card for a named pilot');
    await P.frames(3);
    const res = await P.state();
    assert.match(res.cls, /\bland-res\b/);
    assert.match(res.lap, /^Rig Sprint RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE Full loop$/, 'Full loop, no gate count: ' + res.lap);
    await at('the result', { taps: ['#lapReplay', '#lapShare', '#lapLoop'] });
    // A low pack, on the ground: NEW PACK in Full loop's place.
    await P.tap('#touchArm');
    await P.until(`!window._sim.coreState().armed`, 5000, 'disarmed');
    await P.evaluate(`(() => { const s = window._sim, cs = s.coreState(); s.bfCore().sim.reinit({ battery: { soc: 0.02, vbatFiltered: 3.32 } }); s.placeQuadAt(-cs.position.y * 3.5, cs.position.z * 3.5, -cs.position.x * 3.5); return true; })()`);
    await P.until(`!!document.getElementById('lapPack')`, 10000, 'NEW PACK on the result panel');
    await P.frames(3);
    assert.match((await P.state()).lap, /Replay SHARE NEW PACK$/);
    await at('a low pack', { armed: false, taps: ['#lapReplay', '#lapShare', '#lapPack'] });
    assert.deepEqual(fails, []);
    // NEW PACK takes a tap: a fresh pack, Full loop back.
    await P.tap('#lapPack');
    await P.until(`!document.getElementById('lapPack') && !!document.getElementById('lapLoop')`, 10000, 'Full loop back after NEW PACK');
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('loops at 751x260, sticks 112 and 168: the Rig Loop and a builder loop; the 2 s finish toast clear of the result panel; the result in the short-landscape panel, on the screen, out of the stick zones, Replay and SHARE take a tap; disarmed, the arm hint clear of the panel', { timeout: 25 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  // City (City Loop, City Zigzag: the lap loops) is an archived map, flown
  // only with ?dev=1 (flyPickedTrack says THAT MAP IS IN THE ARCHIVE): skipped on purpose.
  // A builder loop: the Rig Loop's gates, saved as the builder saves a track.
  const rigLoop = readTrack('rig-loop');
  const builder = { id: 'custom-landloop', map: 'rig', name: 'Land Loop', gates: rigLoop.gates, flags: [] };
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: RYAN, mobile: true,
    storage: phoneStorage({ quadmath_pilotName: 'LANDTEST', quadmathSimCustomTracks: JSON.stringify([builder]) }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.evaluate(`${RUN}.then(() => true)`);
    const fails = [];
    const at = async (what, o) => {
      for (const px of [112, 168]) {
        await P.sticks(px, 2);
        // A toast hides the arm hint's column (land-toast-wide): wait it out.
        if (o.hint) {
          const tst = (await P.state()).toast;
          if (tst) t.diagnostic(`${what} stick ${px}: waiting out the toast "${tst}"`);
          await P.toastGone(`${what} stick ${px}: no toast`);
          await P.frames(3);
        }
        for (const e of await P.check(o)) fails.push(`${what} stick ${px}: ${e}`);
        if (o.hint && !(await P.evaluate(`'armHint' in window.__lh.pieces()`))) fails.push(`${what} stick ${px}: the arm hint not shown`);
        // Where the panel is, and what else is up, for the report.
        const seen = await P.evaluate(`JSON.stringify({ lap: (() => { const b = document.getElementById('osdLap').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; })(),
          pieces: Object.keys(window.__lh.pieces()).filter((k) => /^(lap|toast|armHint|packHint)/.test(k)) })`);
        t.diagnostic(`${what} stick ${px}: ${seen}`);
      }
      await P.sticks(112, 2);
    };
    // A loop from its pad to its finish: the quad on the path, v m/s of sim time.
    // 1 m/s: at CI's few frames a second (250 ms of sim a frame) a faster
    // pilot jumps past a gate (3 m/s missed gate 9 of the Rig Loop).
    const fly = async (name, map, id, gates, v) => {
      await P.evaluate(`(window._sim.flyPickedTrack(${JSON.stringify(map)}, ${JSON.stringify(id)}), true)`);
      await P.until(`String(window._sim.track()) === ${JSON.stringify(id)} && !window._sim.coreState().armed`, 30000, 'on ' + name + '\'s pad');
      await P.frames(3);
      await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints({ gates }))}, ${v})`);
      assert.ok(await P.armUp(), 'armed on ' + name + '\'s pad: ' + JSON.stringify(await P.state()));
      await P.until(`window.__run.flight.over`, 600000, name + '\'s finish');
      const fin = await P.evaluate(`window.__run.flight.toast`);
      assert.match(fin, /^(LINE|RUN) [\d:.]+/, name + '\'s finish toast: ' + fin + ' ' + JSON.stringify(await P.state()));
      // The 2 s toast is up: clear of the result panel (check: no piece over
      // another), both on the screen.
      await P.frames(2);
      if ((await P.state()).toast) await at(name + ': the finish toast', {});
      await P.until(`!window.__lh.toastUp() || document.getElementById('toast').textContent !== ${JSON.stringify(fin)}`, 5000, name + ': the finish toast gone in 2 s');
      await P.until(`!window._sim.resultCard().up`, 5000, name + ': no result card for a named pilot');
      await P.frames(3);
      const res = await P.state();
      assert.match(res.cls, /\bland-res\b/, name + ': the result panel');
      await at(name + ': the result', { taps: ['#lapReplay', '#lapShare'] });
      // Disarmed over the result: the arm hint shows (sim-feel.js: whenever
      // disarmed), in the throttle stick's column; clear of the panel.
      if ((await P.state()).armed) await P.tap('#touchArm');
      await P.until(`!window._sim.coreState().armed && document.getElementById('hudArmHint').classList.contains('show')`, 8000, name + ': disarmed, the arm hint up');
      // A wide toast (DISARMED) hides the hint's column a while (land-toast-wide).
      await P.toastGone(name + ': the DISARMED toast gone');
      await P.frames(3);
      assert.match((await P.state()).cls, /\bland-res\b/, name + ': the result panel stays, disarmed');
      await at(name + ': disarmed, the arm hint', { armed: false, hint: true, taps: ['#lapReplay', '#lapShare'] });
      return res;
    };
    let res = await fly('the Rig Loop', 'rig', 'rig-loop', rigLoop.gates, 1);
    assert.match(res.lap, /^Rig Loop RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE$/, 'Replay and SHARE, no Full loop: ' + res.lap);
    res = await fly('the builder loop', 'rig', builder.id, builder.gates, 1);
    assert.match(res.lap, /^Land Loop RESULT [\d:.]+ · PB [\d:.]+/, 'the result line: ' + res.lap);
    assert.match(res.lap, /Replay SHARE$/, res.lap);
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('the cards at 751x260 and 812x319, sticks 112 and 168: the first-flight card, the tutorial (Skip), the Coach card in flight (Menu) and with its result (Retry, Next, Menu); nothing in a zone, each takes a tap', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const fails = [];
  try {
    for (const [W, H] of [RYAN, [812, 319]]) {
      for (const px of [112, 168]) {
        const tag = `${W}x${H} stick ${px}`;
        // A first flight on touch (no card seen), the tutorial open with ?dev=1.
        const P = await openPage(port, { view: [W, H], mobile: true, query: 'dev=1', storage: { quadmathSimTouch: JSON.stringify({ mode: 2, size: px }) } });
        try {
          await P.tap('#menuFly');
          await sleep(800);
          await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
          await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
          // The first-flight card on the first ARM.
          await P.tap('#touchArm');
          await P.until(`document.getElementById('firstFlight').classList.contains('show')`, 5000, tag + ' the first-flight card');
          await P.frames(3);
          for (const e of await P.check({ armed: true })) fails.push(tag + ' first flight: ' + e);
          await P.tap('#touchArm');
          await P.until(`!window._sim.coreState().armed`, 5000, 'disarmed');
          // The tutorial (How to → Start tutorial), Skip.
          await P.evaluate(`(document.getElementById('menuHowTo').click(), document.getElementById('feelStartTut').click(), true)`);
          await P.until(`document.getElementById('feelTutorial').classList.contains('show') && !document.body.classList.contains('menu-open')`, 15000, tag + ' the tutorial');
          await P.frames(3);
          for (const e of await P.check({ armed: false, taps: ['#feelTutSkip'], big: ['#feelTutSkip'] })) fails.push(tag + ' tutorial: ' + e);
          await P.tap('#feelTutSkip');
          await P.until(`!document.getElementById('feelTutorial').classList.contains('show')`, 5000, tag + ' Skip takes the tutorial away');
          // A stick moved: the first-flight card goes (2.5 s after it came).
          await P.evaluate(`(window._touch.setStick('R', { x: 0.6, y: 0 }), true)`);
          await P.until(`!document.getElementById('firstFlight').classList.contains('show')`, 8000, tag + ' a stick takes the first-flight card away');
          await P.evaluate(`(window._touch.setStick('R', { x: 0, y: 0 }), true)`);
          // A Coach drill: before its arm, then in flight, Menu beside the card.
          if (await P.evaluate(`!!window._sim.coreState().armed`)) await P.tap('#touchArm');
          await P.evaluate(`(document.getElementById('menuCoach').click(), document.querySelector('.coach-row[data-drill]:not([disabled]):not(.locked)').click(), true)`);
          await P.until(`document.getElementById('coachHud').classList.contains('show') && !document.body.classList.contains('menu-open')`, 15000, tag + ' the Coach card');
          await P.frames(3);
          for (const e of await P.check({ armed: false, taps: ['#coachExit'], big: ['#coachExit'] })) fails.push(tag + ' Coach before its arm: ' + e);
          if (!(await P.armUp())) fails.push(tag + ' Coach: ARM did not arm ' + JSON.stringify(await P.state()));
          else {
            await P.until(`window._coach.phase() === 'fly' && !document.getElementById('coachMeta').textContent.startsWith('Space / aux to arm')`, 8000, tag + ' the drill under way');
            await P.frames(3);
            for (const e of await P.check({ armed: true, taps: ['#coachExit'], big: ['#coachExit'] })) fails.push(tag + ' Coach in flight: ' + e);
          }
          // Its result: Retry, Next, Menu.
          await P.evaluate(`(window._coach.finish(true), true)`);
          await P.until(`document.getElementById('coachActions').classList.contains('show')`, 5000, tag + ' the Coach result');
          // Its toast, and any that follows it (the rates the drill flew), gone.
          await P.toastGone(tag + ' the result toast gone', 15000);
          await P.frames(3);
          for (const e of await P.check({ taps: ['#coachRetry', '#coachNext', '#coachExit'], big: ['#coachRetry', '#coachNext', '#coachExit'] })) fails.push(tag + ' Coach result: ' + e);
          await P.tap('#coachExit');
          await P.until(`!window._coach.isActive() && document.body.classList.contains('menu-open')`, 5000, tag + ' Menu ends the drill, the ladder opens');
        } finally {
          await P.close();
        }
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// Every FLIPPED / STUCK hint a phone on its side on the touch sticks can be
// told (sim-feel.js flipHintText, stuckRespawnText): Easy and not, armed and
// not, the js and bf cores, a diff with and without a turtle switch, 3D.
const FLIP_TEXTS = [...new Set([
  ...[false, true].flatMap((easy) => [false, true].flatMap((armed) => ['js', 'bf'].flatMap((core) => [0, 5].flatMap((flipAux) => [false, true].map((stuck) =>
    flipHintText({ touch: true, easy, armed, core, flipAux, stuck, upZ: -1, clearanceM: 0 })))))),
  flipHintText({ touch: true, easy: true, stuck: true, upZ: 0.9, clearanceM: 0 }),
  flipHintText({ touch: true, threeD: true }), stuckRespawnText({ touch: true }),
])];

test('the FLIPPED toast at 751x260, 812x319 and 667x319, sticks 112 and 168, in free flight and over a loop\'s result: each hint whole on the screen, out of the stick zones, clear of the result panel', { timeout: 20 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  t.diagnostic('hints: ' + JSON.stringify(FLIP_TEXTS));
  const rigLoop = readTrack('rig-loop');
  const { server, port } = await serveRoot();
  // The rates toast said already (it waits for free flight, and would come
  // up mid-sweep).
  const P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage({ quadmath_pilotName: 'LANDTEST', [BF_RATES_TOAST_KEY]: 'cruise' }) });
  try {
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.evaluate(`${RUN}.then(() => true)`);
    const fails = [];
    const sweep = async (what) => {
      for (const [W, H] of [RYAN, [812, 319], [667, 319]]) {
        await P.resize(W, H);
        for (const px of [112, 168]) {
          await P.sticks(px, 2);
          for (const m of FLIP_TEXTS) {
            await P.evaluate(`(window._sim.feelToast(${JSON.stringify(m)}), true)`);
            await P.frames(3);
            for (const e of await P.check({})) { fails.push(`${what} ${W}x${H} stick ${px} "${m}": ${e}`); t.diagnostic(fails[fails.length - 1]); }
          }
        }
      }
      await P.resize(...RYAN);
      await P.sticks(112, 2);
      await P.toastGone(what + ': the last hint gone');
    };
    await sweep('free flight');
    // A loop to its finish (as the loops case), then the hints over its result.
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-loop'), true)`);
    await P.until(`String(window._sim.track()) === 'rig-loop' && !window._sim.coreState().armed`, 30000, 'on the Rig Loop\'s pad');
    await P.frames(3);
    await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints(rigLoop))}, 1)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.over`, 600000, 'the Rig Loop\'s finish');
    await P.toastGone('the result panel, the finish toast gone', TOAST_GONE_MS, `document.body.classList.contains('land-res')`);
    await sweep("over the loop's result");
    // A sprint (its result one line more: the panel's top higher).
    await P.evaluate(`(window._sim.flyPickedTrack('rig', 'rig-sprint'), true)`);
    await P.until(`String(window._sim.track()) === 'rig-sprint' && !window._sim.coreState().armed`, 30000, "on the Rig Sprint's pad");
    await P.frames(3);
    await P.evaluate(`window.__run.start(${JSON.stringify(rigWaypoints(readTrack('rig-sprint')))}, 1)`);
    assert.ok(await P.armUp(), 'armed: ' + JSON.stringify(await P.state()));
    await P.until(`window.__run.flight.over`, 600000, "the Rig Sprint's finish");
    await P.toastGone("the sprint's result panel, the finish toast gone", TOAST_GONE_MS, `document.body.classList.contains('land-res')`);
    t.diagnostic('the sprint result: ' + (await P.state()).lap);
    await sweep("over the sprint's result");
    assert.deepEqual(fails, []);
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

// Every toast from the page's first script on: its text, whether it is up
// (its own opacity), its box, and the launch card's buttons then (the menu
// open). __bootToasts.over: a toast up over one of them.
const BOOT_TOASTS = `(() => { const log = window.__bootToasts = { all: [], over: [] };
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const inter = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  const look = () => { const t = document.getElementById('toast'); if (!t || t.style.opacity !== '1' || !t.textContent) return;
    const menu = document.body.classList.contains('menu-open'), tb = box(t);
    log.all.push([Math.round(performance.now()), t.textContent, menu]);
    if (!menu) return;
    for (const b of document.querySelectorAll('#startMenu button, #menuLayer button')) {
      const cs = getComputedStyle(b), bb = box(b);
      if (cs.display === 'none' || cs.visibility === 'hidden' || bb.r - bb.l < 2) continue;
      if (inter(tb, bb)) log.over.push([t.textContent, b.id || b.textContent.trim(), tb, bb]);
    } };
  document.addEventListener('DOMContentLoaded', () => { const t = document.getElementById('toast');
    if (t) new MutationObserver(look).observe(t, { childList: true, characterData: true, subtree: true, attributes: true }); });
})();`;

test('a phone upright at 360x677, a first visit: no toast over the launch card (Fly) from boot on; the rates toast waits for the flight', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: [360, 677], mobile: true, storage: {}, init: BOOT_TOASTS });
  try {
    // The core loads behind the launch card: give its toasts (and the rates
    // toast, 4 s) their time.
    await P.until(`document.body.classList.contains('menu-open')`, 10000, 'the launch card');
    await sleep(9000);
    let log = await P.evaluate(`JSON.stringify(window.__bootToasts)`);
    log = JSON.parse(log);
    t.diagnostic('over the launch card: ' + JSON.stringify(log.all));
    assert.deepEqual(log.over, [], 'no toast over a launch card button');
    assert.ok(!log.all.some(([, m]) => /^RATES: /.test(m)), 'the rates toast not spent on the launch card: ' + JSON.stringify(log.all));
    await P.tap('#menuFly');
    await sleep(800);
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.until(`window.__bootToasts.all.some(([, m, menu]) => !menu && m === 'RATES: CRUISE — change in Tune')`, 15000, 'the rates toast in flight');
    log = JSON.parse(await P.evaluate(`JSON.stringify(window.__bootToasts)`));
    assert.equal(log.all.filter(([, m]) => /^RATES: /.test(m)).length, 1, 'said once: ' + JSON.stringify(log.all));
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

test('untouched elsewhere: a desktop, a touch tablet upright and on its side and a phone on its side on a radio have no land-* class, no --land-stick, the footer and #osdTR; a phone upright has its own layout, turned and turned back', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const off = `(() => { const b = document.body; return { land: [...b.classList].filter((c) => /^land-/.test(c)), stick: b.style.getPropertyValue('--land-stick'),
    footer: getComputedStyle(document.querySelector('footer')).visibility, osdTR: getComputedStyle(document.getElementById('osdTR')).display,
    touch: b.classList.contains('touch-on'), view: [innerWidth, innerHeight] }; })()`;
  // Flying from the first screen (a radio flies straight away).
  const fly = async (P) => {
    await sleep(1500);
    if (!(await P.evaluate(`document.body.classList.contains('menu-open')`))) { await P.frames(3); return; }
    await P.evaluate(`(document.getElementById('menuFly').click(), true)`);
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.evaluate(`(document.querySelector('#menuLayer [data-fly-map="rig"]').click(), document.getElementById('menuFreestyle').click(), true)`);
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.frames(3);
  };
  const want = (o, touch, what) => {
    assert.deepEqual(o.land, [], what + ': no land-* class');
    assert.equal(o.stick, '', what + ': no --land-stick');
    assert.equal(o.footer, 'visible', what + ': the footer');
    assert.notEqual(o.osdTR, 'none', what + ': #osdTR');
    assert.equal(o.touch, touch, what + ': touch sticks ' + (touch ? 'on' : 'off'));
  };
  try {
    // A desktop.
    let P = await openPage(port, { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN } });
    try { await fly(P); want(await P.evaluate(off), false, '1280x720'); } finally { await P.close(); }
    // A phone upright (its own layout, body.port-hud), then a touch tablet
    // upright and on its side: touch sticks on.
    P = await openPage(port, { view: [390, 844], mobile: true, storage: phoneStorage() });
    try {
      await fly(P);
      const upright = async (what) => {
        const o = await P.evaluate(off), cls = (await P.state()).cls;
        assert.match(cls, /\bport-hud\b/, what + ': the upright layout');
        assert.ok(!/\bport-touch\b/.test(cls), what + ': not the tablet\'s');
        assert.deepEqual([o.land, o.stick, o.footer, o.osdTR, o.touch], [[], '', 'hidden', 'none', true], what + ': ' + JSON.stringify(o));
      };
      await upright('390x844');
      for (const [W, H] of [[768, 1024], [1024, 768]]) { await P.resize(W, H); want(await P.evaluate(off), true, W + 'x' + H); }
      // On its side the layout comes on (the switch is the view's, live).
      await P.resize(812, 319);
      assert.match((await P.state()).cls, /\bland-touch\b/, '812x319 on touch: on');
      await P.resize(390, 844);
      await upright('390x844 again');
    } finally { await P.close(); }
    // A phone on its side flown on a radio: touch sticks off, so the layout is.
    P = await openPage(port, { view: [812, 375], mobile: true, storage: { quadmathSimFirstFlight: SEEN },
      pads: [{ id: TX, mapping: '', axes: [0, 0, -1, 0, -1, -1, -1, -1], buttons: 24 }] });
    try { await fly(P); want(await P.evaluate(off), false, '812x375 on a radio'); } finally { await P.close(); }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// A stand-in for the Fullscreen API (headless Chrome turns a real request
// down and the page keeps its size): it records each request, with whether
// the tap's user activation was live, and plays the browser's part. The
// first window.__fs.deny requests are turned down; userExit() is the pilot's
// back gesture.
const FS_STUB = `(() => { const S = window.__fs = { calls: [], exits: 0, el: null, deny: 0 };
  const change = () => setTimeout(() => document.dispatchEvent(new Event('fullscreenchange')), 0);
  Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get() { return S.el; } });
  Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get() { return true; } });
  Element.prototype.requestFullscreen = function (o) {
    S.calls.push({ el: this.tagName, act: navigator.userActivation ? navigator.userActivation.isActive : null, ui: o && o.navigationUI });
    if (S.deny > 0) { S.deny--; return Promise.reject(new TypeError('denied')); }
    S.el = this; change(); return Promise.resolve(); };
  Document.prototype.exitFullscreen = function () { S.exits++; S.el = null; change(); return Promise.resolve(); };
  S.userExit = () => { S.el = null; change(); }; })();`;
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

test('Android fullscreen: a go-fly tap asks (Fly, Resume), ARM and a stick never do; the pilot\'s back gesture ends the asks for the visit; turned upright, the sim leaves it; an iPhone, a phone upright and a desktop never ask', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const fs = async (P) => JSON.parse(await P.evaluate(`JSON.stringify({ calls: window.__fs.calls, exits: window.__fs.exits, on: !!document.fullscreenElement, sim: window._sim.fullscreen(),
    land: document.body.classList.contains('land-touch'), menu: document.body.classList.contains('menu-open'), view: [innerWidth, innerHeight] })`));
  const calls = async (P, n, what) => {
    const t0 = Date.now();
    let f = await fs(P);
    while (f.calls.length !== n && Date.now() - t0 < 3000) { await sleep(120); f = await fs(P); }
    assert.equal(f.calls.length, n, what + ': ' + JSON.stringify(f));
    return f;
  };
  const flyIn = async (P) => {
    await P.tap('#menuFly');
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.frames(3);
  };
  const resume = async (P) => {
    await P.tap('#menuBtn');
    await P.until(`document.body.classList.contains('menu-open') && !!window.__lh.shown(document.getElementById('menuResume'))`, 10000, 'the menu with Resume');
    await P.tap('#menuResume');
    await P.until(`!document.body.classList.contains('menu-open')`, 10000, 'flying again');
    await P.frames(3);
  };
  const stickTap = async (P, side) => {
    const c = await P.evaluate(`(() => { const b = document.querySelector('#touchLayer .vstick.${side}').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 2 }] });
    await sleep(60);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(150);
  };
  try {
    // A phone on its side, Android: the map tile never asks, FREESTYLE RUN does
    // (headless Chrome turns a real request down; the stub grants it).
    let P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage(), init: FS_STUB });
    try {
      await P.evaluate(`(window.__fs.deny = 0, true)`);
      let f = await fs(P);
      assert.equal(f.calls.length, 0, 'nothing asked at boot: ' + JSON.stringify(f));
      await P.tap('#menuFly');
      f = await calls(P, 0, 'the map tile never asks');
      await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
      await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
      await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
      f = await calls(P, 1, 'FREESTYLE RUN asks');
      assert.equal(f.calls[0].el, 'HTML', 'the whole page: ' + JSON.stringify(f));
      assert.equal(f.calls[0].act, true, 'inside the tap\'s user activation: ' + JSON.stringify(f));
      assert.equal(f.calls[0].ui, 'hide');
      assert.ok(f.on && f.sim.ours && !f.sim.declined, 'fullscreen, the sim\'s: ' + JSON.stringify(f));
      // The browser's resize: the S25+ without its bars. Every piece clear.
      await P.resize(...RYAN_FULL);
      for (const px of [112, 168]) {
        await P.sticks(px, 2);
        assert.deepEqual(await P.check({ armed: false }), [], `${RYAN_FULL.join('x')} stick ${px} in fullscreen`);
      }
      // The pilot's back gesture: out, and the bars back.
      await P.evaluate(`(window.__fs.userExit(), true)`);
      await P.until(`!document.fullscreenElement && window._sim.fullscreen().declined`, 5000, 'declined after the back gesture');
      await P.resize(...RYAN);
      // ARM, a stick, MENU and Resume: no ask for the rest of the visit.
      if (!(await P.armUp())) assert.fail('no arm: ' + JSON.stringify(await P.state()));
      await stickTap(P, 'right');
      await stickTap(P, 'left');
      await resume(P);
      await calls(P, 1, 'no ask after the back gesture (ARM, the sticks, Resume)');
    } finally { await P.close(); }

    // A new visit: ARM and a stick never ask (not declined, not fullscreen);
    // Resume does; turned upright, the sim leaves fullscreen itself.
    P = await openPage(port, { view: RYAN, mobile: true, storage: phoneStorage(), init: FS_STUB });
    try {
      await P.evaluate(`(window.__fs.deny = 1, true)`);
      await flyIn(P);
      await calls(P, 1, 'FREESTYLE RUN asks, turned down');
      if (!(await P.armUp())) assert.fail('no arm: ' + JSON.stringify(await P.state()));
      await stickTap(P, 'right');
      await stickTap(P, 'left');
      await calls(P, 1, 'ARM and the sticks never ask');
      await resume(P);
      let f = await calls(P, 2, 'Resume asks');
      assert.ok(f.on && f.sim.ours, 'fullscreen: ' + JSON.stringify(f));
      await P.resize(360, 677);
      await P.until(`!document.fullscreenElement && !document.body.classList.contains('land-touch')`, 5000, 'upright: out of fullscreen');
      f = await fs(P);
      assert.equal(f.exits, 1, 'the sim left it: ' + JSON.stringify(f));
      assert.equal(f.sim.declined, false, 'the sim\'s own exit is no decline: ' + JSON.stringify(f));
    } finally { await P.close(); }

    // Never asked: an iPhone on its side, a phone upright, a desktop (a real
    // mouse click on Fly and a map).
    for (const [what, opts] of [
      ['an iPhone on its side', { view: RYAN, mobile: true, ua: IPHONE_UA, storage: phoneStorage(), init: FS_STUB }],
      ['a phone upright', { view: [360, 677], mobile: true, storage: phoneStorage(), init: FS_STUB }],
    ]) {
      P = await openPage(port, opts);
      try {
        await flyIn(P);
        await resume(P);
        await calls(P, 0, what + ' never asks');
      } finally { await P.close(); }
    }
    P = await openPage(port, { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN, quadmathSimInputChoice: 'keyboard' }, init: FS_STUB });
    try {
      const click = async (sel) => {
        const c = await P.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
        for (const type of ['mousePressed', 'mouseReleased']) await P.cdp('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', clickCount: 1 });
        await sleep(150);
      };
      await sleep(1500);
      if (await P.evaluate(`document.body.classList.contains('menu-open')`)) {
        await click('#menuFly');
        await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
        await click('#menuLayer [data-fly-map="rig"]'); await click('#menuFreestyle');
        await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
      }
      const f = await calls(P, 0, 'a desktop never asks');
      assert.equal(f.land, false);
    } finally { await P.close(); }
  } finally { await new Promise((r) => server.close(r)); }
});

// The arm hint and a toast share a place on a small phone (row 3, or the
// throttle stick's column under a wide toast): the hint is off while the toast
// is up and back when it ends. Every frame of a toast, its end included.
test('the arm hint gives way to a toast to its last frame: 721x300 stick 168 (the hint in row 3) and 751x260 stick 112, never one over the other, and the hint back after', { timeout: 5 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const P = await openPage(port, { view: [721, 300], mobile: true, storage: phoneStorage({ [BF_RATES_TOAST_KEY]: 'cruise' }) });
  try {
    await P.tap('#menuFly');
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    for (const [W, H, px] of [[721, 300, 168], [...RYAN, 112]]) {
      const what = `${W}x${H} stick ${px}`;
      await P.resize(W, H);
      await P.sticks(px, 2);
      await P.toastGone(what + ': no toast, the hint up', TOAST_GONE_MS, `!!window.__lh.pieces().armHint`);
      const r = JSON.parse(await P.evaluate(`(async () => {
        const L = window.__lh, el = document.getElementById('toast'), bad = new Set();
        let up = 0, ending = 0, off = 0, back = false;
        window._sim.toast('A TOAST WIDE ENOUGH TO REACH THE HINT', { ms: 700 });
        const t0 = performance.now();
        while (performance.now() - t0 < 6000 && !back) {
          await new Promise((res) => requestAnimationFrame(res));
          const p = L.pieces();
          if (p.toast) { up++; if (el.style.opacity !== '1') ending++; if (!p.armHint) off++; }
          for (const b of L.check({ armed: false })) if (/armHint/.test(b)) bad.add(b);
          back = el.style.opacity !== '1' && !p.toast && !!p.armHint;
        }
        return JSON.stringify({ up, ending, off, back, cls: document.body.className, bad: [...bad] });
      })()`));
      t.diagnostic(what + ': ' + JSON.stringify(r));
      assert.ok(r.up > 0, what + ': the toast was seen');
      assert.deepEqual(r.bad, [], what);
      assert.equal(r.back, true, what + ': the hint is back after it');
    }
  } finally {
    await P.close();
    await new Promise((r) => server.close(r));
  }
});

// FULL (#fsBtn): the 721-wide row first, where RESPAWN and ACRO are 9 px
// apart: a touch at each one's centre and 3 px in from its edge facing the
// other lands on that button. Then FULL itself: it asks, goes once
// fullscreen, comes back after the back gesture and asks again though the
// go-fly taps no longer do. Never shown on an iPhone, upright or a desktop.
test('FULL: at 721 wide a touch on RESPAWN and on ACRO lands on its own button; FULL asks, hides once fullscreen, still asks after the back gesture (Resume does not); none on an iPhone, upright or a desktop', { timeout: 15 * 60 * 1000 }, async (t) => {
  if (process.env.SKIP_CHROME_BOOT === '1') { t.skip('SKIP_CHROME_BOOT'); return; }
  const { server, port } = await serveRoot();
  const st = async (P) => JSON.parse(await P.evaluate(`JSON.stringify({ calls: window.__fs.calls.length, on: !!document.fullscreenElement, sim: window._sim.fullscreen(),
    can: document.body.classList.contains('fs-can'), shown: !!window.__lh.shown(document.getElementById('fsBtn')) })`));
  const flyIn = async (P) => {
    await P.tap('#menuFly');
    await P.until(`!!document.querySelector('#menuLayer .fly-map.on')`, 10000, 'the map chooser');
    await P.tap('#menuLayer [data-fly-map="rig"]'); await P.tap('#menuFreestyle');
    await P.until(`!document.body.classList.contains('menu-open')`, 15000, 'flying');
    await P.frames(3);
  };
  // Where a touch lands: the button the click went to. A finger-sized touch
  // (radius 12 px), so Chrome's tap adjustment gets its say.
  const LOG = `(() => { window.__hit = []; document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); window.__hit.push(b ? b.id : e.target.tagName); }, true); return true; })()`;
  const touchAt = async (P, x, y) => {
    await P.evaluate(`(window.__hit = [], true)`);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 3, radiusX: 12, radiusY: 12 }] });
    await sleep(60);
    await P.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(200);
    return JSON.parse(await P.evaluate(`JSON.stringify(window.__hit)`));
  };
  const box = async (P, sel) => JSON.parse(await P.evaluate(`JSON.stringify((() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; })())`));
  try {
    let P = await openPage(port, { view: [721, 300], mobile: true, storage: phoneStorage(), init: FS_STUB });
    try {
      await P.evaluate(`(window.__fs.deny = 1, true)`);
      await flyIn(P);
      let f = await st(P);
      assert.ok(f.can && f.shown && !f.on, 'FULL in the row: ' + JSON.stringify(f));
      for (const px of [72, 112, 168]) {
        await P.sticks(px, 2);
        assert.deepEqual(await P.check({ armed: false }), [], `721x300 stick ${px}`);
      }
      await P.sticks(112, 2);
      await P.evaluate(LOG);
      const rs = await box(P, '#touchRespawn'), ac = await box(P, '#hudAcro');
      const gap = Math.round(ac.l - rs.r);
      assert.ok(gap >= 0 && gap <= 20, 'RESPAWN to ACRO, the tight case: ' + gap + ' px');
      const ry = (rs.t + rs.b) / 2, ay = (ac.t + ac.b) / 2;
      for (const [what, x, y, id] of [
        ['RESPAWN centre', (rs.l + rs.r) / 2, ry, 'touchRespawn'],
        ['RESPAWN 3 px from its right edge', rs.r - 3, ry, 'touchRespawn'],
        ['ACRO 3 px from its left edge', ac.l + 3, ay, 'hudAcro'],
        ['ACRO centre', (ac.l + ac.r) / 2, ay, 'hudAcro'],
      ]) assert.deepEqual(await touchAt(P, x, y), [id], what);
      assert.equal((await st(P)).calls, 1, 'RESPAWN and ACRO never ask');
      // FULL: one ask, then gone.
      await P.tap('#fsBtn');
      await P.until(`!!document.fullscreenElement`, 5000, 'FULL asks');
      await P.until(`!document.body.classList.contains('fs-can')`, 5000, 'FULL goes once fullscreen');
      f = await st(P);
      assert.ok(f.calls === 2 && f.on && f.sim.ours && !f.shown, 'fullscreen, FULL gone: ' + JSON.stringify(f));
      assert.equal((await P.evaluate(`window.__fs.calls[1].act`)), true, 'inside the tap\'s user activation');
      assert.deepEqual(await P.check({ armed: false }), [], '721x300 in fullscreen');
      // The back gesture: declined; FULL is back; Resume no longer asks, FULL does.
      await P.evaluate(`(window.__fs.userExit(), true)`);
      await P.until(`!document.fullscreenElement && window._sim.fullscreen().declined && document.body.classList.contains('fs-can')`, 5000, 'FULL back after the back gesture');
      await P.tap('#menuBtn');
      await P.until(`document.body.classList.contains('menu-open') && !!window.__lh.shown(document.getElementById('menuResume'))`, 10000, 'the menu');
      assert.equal((await st(P)).shown, false, 'FULL hides under the menu, as MENU does');
      await P.tap('#menuResume');
      await P.until(`!document.body.classList.contains('menu-open')`, 10000, 'flying again');
      await P.frames(3);
      f = await st(P);
      assert.ok(f.calls === 2 && f.shown, 'Resume does not ask after the back gesture: ' + JSON.stringify(f));
      if (!(await P.armUp())) assert.fail('no arm: ' + JSON.stringify(await P.state()));
      assert.deepEqual(await P.check({ armed: true }), [], '721x300 armed, FULL shown');
      await P.tap('#fsBtn');
      await P.until(`!!document.fullscreenElement`, 5000, 'FULL still asks');
      f = await st(P);
      assert.ok(f.calls === 3 && f.sim.declined && !f.shown, 'declined stays for the go-fly taps: ' + JSON.stringify(f));
    } finally { await P.close(); }

    // Never shown: an iPhone on its side, a phone upright, a desktop.
    for (const [what, opts] of [
      ['an iPhone on its side', { view: RYAN, mobile: true, ua: IPHONE_UA, storage: phoneStorage(), init: FS_STUB }],
      ['a phone upright', { view: [360, 677], mobile: true, storage: phoneStorage(), init: FS_STUB }],
      ['a desktop', { view: [1280, 720], mobile: false, storage: { quadmathSimFirstFlight: SEEN, quadmathSimInputChoice: 'keyboard' }, init: FS_STUB }],
    ]) {
      P = await openPage(port, opts);
      try {
        await sleep(1500);
        if (opts.mobile) await flyIn(P);
        const f = await st(P);
        assert.ok(!f.can && !f.shown, what + ': no FULL ' + JSON.stringify(f));
      } finally { await P.close(); }
    }
  } finally { await new Promise((r) => server.close(r)); }
});
