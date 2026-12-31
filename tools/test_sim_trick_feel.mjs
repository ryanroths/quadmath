// How a trick looks and sounds (sim-trick-feel.js) on the real scorer
// (sim-tricks.js), Node only: the words, the combo and the flow as they end,
// the cues, the result card, Free Fly, and that none of it changes a score.
// The page itself, drawn: tools/test_sim_fs_run_page.mjs.
//   node tools/test_sim_trick_feel.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as F from '../sim-trick-feel.js';
import * as T from '../sim-tricks.js';
import { createShaper } from '../sim-angle-line.js';
import { feelDoc, memStore, fakeAudio } from './sim_feel_kit.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEY = (mode) => T.runBoardKey('rig', 'deadbeef', 65, mode, 9);

// The scorer with the look on it, on one clock (the page's and the sim's).
function rig({ look = null, storage = memStore() } = {}) {
  const doc = feelDoc(), audio = fakeAudio(), cues = [];
  const feel = F.createTrickFeel({ document: doc, storage, audio, look });
  const play = feel.sound.play;
  feel.sound.play = (k, n, after) => { cues.push(k + (n ? ' ' + n : '')); return play(k, n, after); };
  const E = { doc, audio, cues, feel, storage, clock: 1 };
  E.tr = T.createTricks({ document: doc, storage, now: () => E.clock, runs: true, feel });
  E.tr.setActive(true, 'rig');
  E.tr.setHudOn(true);
  E.go = (s, frame = 0.05) => { for (let t = 0; t < s - 1e-9; t += frame) { E.clock += frame; E.tr.step(null, frame); E.tr.frame(); } };
  E.begin = (mode = 'acro') => { assert.equal(E.tr.beginRun(KEY(mode), { core: 'bf' }), true); E.tr.frame(); };
  E.trick = (id, o) => { const got = E.tr._award(id, { dt: 0.01, ...o }); E.clock += 0.01; E.tr.frame(); return got; };
  const t = (id) => { const e = doc.getElementById(id); return e ? e.textContent : null; };
  E.see = () => ({ name: t('trickPop'), pts: t('trickPts'), mul: t('trickMul'), up: doc.getElementById('trickPop').className === 'show', bar: doc.getElementById('trickBar').className === 'show' });
  E.card = () => { const c = doc.getElementById('runCard'); return c && !c.hidden ? c.textContent : null; };
  E.tr.frame();
  return E;
}

test('the words: a pop in its parts, points, combos, banks and results', () => {
  const p = (s, x) => { const q = F.popParts(s, x); return [q.name, F.pointsText(q)]; };
  assert.deepEqual(p('DOUBLE GAP +120'), ['DOUBLE GAP', '+120']);
  assert.deepEqual(p('SLIDE RIDE AGAIN +0'), ['SLIDE RIDE', 'AGAIN +0']);
  assert.deepEqual(p('Trippy Spin · NO OBJECT'), ['Trippy Spin', 'NO OBJECT'], 'no run: the note alone');
  assert.deepEqual(p('Trippy Spin · NO OBJECT', { pts: 0 }), ['Trippy Spin', '+0 · NO OBJECT']);
  assert.deepEqual(p('Orbit · POLE', { pts: 1259 }), ['Orbit', '+1,259 · POLE']);
  assert.deepEqual(p('Ham Spin', { pts: 267, up: true }), ['Ham Spin', '+267 UPGRADE']);
  assert.deepEqual(p('Roll', { pts: 0, again: true }), ['Roll', 'AGAIN +0']);
  assert.deepEqual(p('Roll', { pts: 0, late: true }), ['Roll', '+0 · TIME UP']);
  assert.deepEqual(p('Barani'), ['Barani', '']);
  assert.deepEqual([F.comboText(1, 1), F.comboText(3, 2), F.comboText(3, 2, true), F.flowText(1.4)], ['×1.0', '×2.0 · 3 TRICKS', '×2.0 · 3', 'FLOW ×1.4']);
  assert.deepEqual(['timeout', 'time', 'respawn', 'crash', 'exec'].map((r) => F.bankText(1259, r)),
    ['BANKED +1,259', 'BANKED +1,259', 'BANKED +1,259', 'COMBO CUT · 1,259 KEPT', 'COMBO CUT · 1,259 KEPT']);
  assert.deepEqual([F.bankText(403, 'time', true), F.bankText(403, 'crash', true)], ['BANK +403', 'CUT · 403']);
  assert.deepEqual(F.resultText({ score: 2450, best: 2450, isBest: true, prevBest: 2140, rank: 2, had: 1, next: { rank: 3, at: 2550 } }),
    { score: 'RUN 2,450', best: 'NEW BEST +310', newBest: true, medal: '● SILVER EARNED', next: 'GOLD AT 2,550 · 100 TO GO' });
  assert.deepEqual(F.resultText({ score: 90, best: 90, isBest: true, prevBest: 0, rank: 0, had: 0, next: null }), { score: 'RUN 90', best: 'FIRST BEST', newBest: false, medal: '', next: '' });
  assert.equal(F.resultText({ score: 90, best: 200, isBest: false, prevBest: 200, rank: 1, had: 1, next: null }).medal, '● BRONZE', 'held already: not earned again');
});

test('an Acro combo: the name and what it paid, the multiplier and the count growing over a bar, then BANKED with its points', () => {
  const E = rig();
  E.begin();
  const a = E.trick('roll');
  assert.deepEqual(E.see(), { name: T.trickName('roll', 1, 1), pts: '+' + a, mul: '×1.0', up: true, bar: true });
  E.go(0.7);
  const b = E.trick('flip');
  assert.deepEqual([E.see().pts, E.see().mul], ['+' + b, '×1.5 · 2 TRICKS']);
  E.go(0.7);
  const c = E.trick('splits');
  assert.equal(E.see().mul, '×2.0 · 3 TRICKS');
  const total = E.tr.comboPoints();
  assert.equal(total, a + b + c);
  E.go(T.COMBO_WINDOW_S + 0.1);
  assert.deepEqual([E.see().mul, E.see().bar, E.see().up], ['BANKED +' + total.toLocaleString('en-US'), false, false]);
  assert.equal(E.doc.getElementById('trickMul').className, 'show good');
  E.go(F.HOLD_S + 0.1);
  assert.equal(E.see().mul, '');
  assert.deepEqual(E.cues, ['trick 1', 'trick 2', 'trick 3', 'bank 3'], 'a step up each, then the bank');
  assert.deepEqual(E.tr.topTricks(3).map((k) => k.pts), [a, b, c].sort((x, y) => y - x));
});

test('a combo cut by a crash or a bump keeps its points and says so; one trick alone banks quietly', () => {
  const E = rig();
  E.begin();
  E.trick('roll'); E.go(0.7); E.trick('flip');
  const had = E.tr.comboPoints(), s0 = E.tr.runScore();
  E.tr.noteCrash(); E.tr.frame();
  assert.equal(E.see().mul, 'COMBO CUT · ' + had + ' KEPT');
  assert.equal(E.doc.getElementById('trickMul').className, 'show cut');
  assert.equal(E.tr.runScore(), s0, 'kept');
  E.go(2);
  E.trick('splits', { bump: true });
  assert.equal(E.see().mul, '', 'one trick, cut: nothing said');
  assert.deepEqual(E.cues, ['trick 1', 'trick 2', 'cut 2', 'trick 1']);
});

test('a spin called again as a better trick: UPGRADE with the difference, one trick in the result; a repeat past its count: AGAIN +0, grey, silent', () => {
  const E = rig();
  E.begin();
  const a = E.trick('yawspin', { spin: 7 });
  E.go(0.4);
  const b = E.trick('ham', { spin: 7 });
  assert.ok(a > 0 && b > 0);
  assert.deepEqual([E.see().name, E.see().pts, E.see().mul], [T.trickName('ham', 1, 1), '+' + b + ' UPGRADE', '×1.0']);
  assert.deepEqual(E.tr.topTricks(3), [{ name: T.trickName('ham', 1, 1), pts: a + b }]);
  assert.deepEqual(E.cues, ['trick 1', 'up 1']);
  let got = 1;
  for (let i = 0; i < 6 && got > 0; i++) { E.go(4.5); E.cues.length = 0; got = E.trick('roll'); }
  assert.equal(got, 0, 'spent');
  assert.deepEqual([E.see().name, E.see().pts], [T.trickName('roll', 1, 1), 'AGAIN +0']);
  assert.equal(E.doc.getElementById('trickHud').attrs['data-feel'], 'zero');
  assert.deepEqual(E.cues, []);
});

test('tricks joined in one step: each its own pop, points and cue, one after the other', () => {
  const E = rig();
  E.begin();
  const a = E.tr._award('roll', { dt: 0.01 }), b = E.tr._award('flip', { dt: 0.01 });
  E.tr.frame();
  assert.deepEqual([E.see().name, E.see().pts], [T.trickName('roll', 1, 1), '+' + a]);
  assert.deepEqual(E.cues, ['trick 1']);
  E.go(0.6);
  assert.deepEqual([E.see().name, E.see().pts], [T.trickName('flip', 1, 1), '+' + b]);
  assert.deepEqual(E.cues, ['trick 1', 'trick 2']);
});

test('Free Fly: the name, no points, no combo, one soft cue; between runs the name and no cue', () => {
  const E = rig();
  E.begin(); E.trick('roll'); E.go(0.7); E.trick('flip');
  E.cues.length = 0;
  E.tr.setNamesOnly('acro'); // banks what was live, with nothing said
  E.go(1.2);
  assert.deepEqual([E.see().mul, E.cues], ['', []]);
  for (const id of ['roll', 'flip', 'splits']) {
    E.trick(id);
    assert.deepEqual(E.see(), { name: T.trickName(id, 1, 1), pts: '', mul: '', up: true, bar: false });
    E.go(1.2);
  }
  assert.deepEqual(E.cues, ['name 1', 'name 1', 'name 1'], 'the same each time');
  E.tr.setNamesOnly('');
  E.cues.length = 0;
  E.trick('trippy');
  assert.deepEqual([E.see().name, E.see().pts, E.see().mul], [T.trickName('trippy', 1, 1), 'NO OBJECT', '']);
  assert.deepEqual(E.cues, []);
});

test('the soft cue is under half a paid trick at its loudest', () => {
  const peak = (kind) => { const a = fakeAudio(); F.CUES[kind](a.context, a.input, 0, 1); return a.peaks.reduce((s, v) => s + v, 0); };
  assert.ok(peak('name') < peak('trick') * 0.5, peak('name') + ' of ' + peak('trick'));
});

test('Angle: FLOW with its bar from the line\'s own chain; a hard hit cuts it at once; the read changes nothing', () => {
  const S = createShaper(), R = createShaper();
  let id = 0;
  const row = (kind, t, base = 40) => { const a = { id: ++id, kind, base, t }, b = { ...a }; const x = S.apply(a); S.flow(t); S.flow(t + 3); S.flow(t + 30); assert.equal(R.apply(b), x); assert.deepEqual(b, a); return a; };
  assert.deepEqual({ ...S.flow(0) }, { mul: 1, left: 0, cuts: 0 });
  row('thread', 1); assert.equal(S.flow(1).mul, 1);
  assert.equal(row('under', 3).mul, 1.2);
  assert.deepEqual([S.flow(3).mul, S.flow(3).left, S.flow(6).left], [1.2, 1, 0.5]);
  assert.equal(row('orbit', 5).mul, 1.4);
  assert.equal(S.flow(11).mul, 1.4, 'to the end of its gap');
  assert.equal(S.flow(11.01).mul, 1);
  row('reset', 7);
  assert.deepEqual({ ...S.flow(7) }, { mul: 1, left: 0, cuts: 1 });
  row('reset', 8); assert.equal(S.flow(8).cuts, 1, 'nothing to cut');
  assert.equal(row('orbit', 9).mul, 1);
  row('under', 10); row('reset', 30); assert.equal(S.flow(30).cuts, 1, 'run out already');
  // On the HUD, in a run.
  const E = rig();
  E.begin('angle');
  E.trick('yawspin'); assert.equal(E.see().mul, '', 'one old trick: no combo to say');
  E.go(0.5); E.trick('dive'); assert.equal(E.see().mul, '×1.5 · 2 TRICKS', 'one kind in the chain, no flow: their combo');
  E.tr._pop('DOUBLE GAP +120', 1.6);
  assert.deepEqual([E.see().name, E.see().pts, E.see().mul], ['DOUBLE GAP', '+120', 'FLOW ×1.6']);
});

test('FLOW CUT: said where a chain over x1 is reset, and the pop still up does not bring the old one back', () => {
  const doc = feelDoc(), feel = F.createTrickFeel({ document: doc, storage: memStore(), audio: fakeAudio() });
  const tr = T.createTricks({ document: doc, storage: memStore(), now: () => 0, runs: true, feel });
  tr.setActive(true, 'rig'); tr.frame();
  const f = { t: 1, on: true, active: true, show: true, running: true, free: false, n: 0, mul: 1, left: 0, flow: 1.4, flowLeft: 1, cuts: 0 };
  const mul = () => doc.getElementById('trickMul').textContent;
  feel.pop('GAP +56', 1, null, 1.4, 0, false); feel.paint(f);
  assert.equal(mul(), 'FLOW ×1.4');
  Object.assign(f, { t: 1.2, flow: 1, flowLeft: 0, cuts: 1 }); feel.paint(f);
  assert.equal(mul(), 'FLOW CUT');
  f.t = 1.2 + F.HOLD_S + 0.01; feel.paint(f);
  assert.equal(mul(), '');
  Object.assign(f, { t: 5, flow: 1.2, flowLeft: 0.1 }); feel.paint(f);
  Object.assign(f, { t: 6, flow: 1, flowLeft: 0 }); f.show = false; feel.paint(f);
  assert.equal(mul(), '', 'run out: nothing said');
});

test('the result card: after the last pop and BANKED, 7 s, its cue on a new best or medal; gone at the next run, a menu, a race or Free Fly', () => {
  const R = { score: 2450, best: 2450, isBest: true, prevBest: 2140, rank: 2, had: 1, next: { rank: 3, at: 2550 } };
  const done = () => {
    const E = rig();
    E.begin(); E.trick('roll'); E.go(0.7); E.trick('flip');
    E.tr.endRun('time');
    E.cues.length = 0;
    assert.equal(E.tr.showResult(R), true);
    E.tr.frame();
    return E;
  };
  let E = done();
  assert.match(E.see().mul, /^BANKED \+/);
  assert.equal(E.card(), null, 'not over the last call');
  E.go(1.5);
  assert.equal(E.card(), 'RUN 2,450NEW BEST +310● SILVER EARNED · GOLD AT 2,550 · 100 TO GO' + E.tr.topTricks(3).map((k) => k.name + '+' + k.pts).join(''));
  assert.deepEqual(E.cues, ['best 2']);
  assert.ok(E.doc.body.classList.contains('run-card'));
  E.go(F.CARD_S - 0.5); assert.ok(E.card(), 'still up');
  E.go(0.6); assert.equal(E.card(), null);
  assert.ok(!E.doc.body.classList.contains('run-card'));
  for (const [what, js] of [
    ['the next run', (e) => { e.tr.runReady(); e.begin(); }],
    ['a race', (e) => e.tr.setActive(false, 'rig')],
    ['a menu', (e) => e.doc.body.classList.add('menu-open')],
    ['Free Fly', (e) => e.tr.setNamesOnly('acro')],
  ]) {
    E = done(); E.go(1.5); assert.ok(E.card(), what);
    js(E); E.tr.frame();
    assert.equal(E.card(), null, what);
  }
  // Ended by the menu: it waits for it.
  E = done(); E.doc.body.classList.add('menu-open'); E.go(5); assert.equal(E.card(), null);
  E.doc.body.classList.remove('menu-open'); E.go(0.1); assert.ok(E.card(), 'back in the air');
});

test('?pop=0: the pop as it was, the cues still there, the result left to the toast', () => {
  const E = rig({ look: '0' });
  E.begin(); E.trick('roll'); E.go(0.7); E.trick('flip');
  assert.equal(E.doc.getElementById('trickPts'), null);
  assert.equal(E.doc.getElementById('trickMul').textContent, '×1.5');
  assert.deepEqual(E.cues, ['trick 1', 'trick 2']);
  assert.equal(E.tr.showResult({ score: 1 }), false);
});

test('the volume: half by default, kept, silent at 0, with the page hidden and before the sound is up', () => {
  const storage = memStore(), a = fakeAudio(), doc = feelDoc();
  const s = F.createTrickSounds({ audio: a, document: doc, storage });
  assert.equal(s.volume, 0.5);
  assert.equal(s.play('trick', 1), true);
  assert.ok(a.nodes > 0 && a.into > 0, 'on the sim\'s own bus');
  s.setVolume(0.2);
  assert.equal(F.createTrickSounds({ audio: a, document: doc, storage }).volume, 0.2);
  s.setVolume(0); assert.equal(s.play('trick', 1), false);
  s.setVolume(0.5); doc.hidden = true; assert.equal(s.play('trick', 1), false);
  doc.hidden = false; a.context.state = 'suspended'; assert.equal(s.play('trick', 1), false);
  assert.equal(F.createTrickSounds({ audio: { context: null, input: null }, document: doc, storage: null }).play('trick', 1), false);
});

test('scores, bests and the store are the same with it and without it', () => {
  const ids = T.TRICK_LIST.map((k) => k.id);
  for (const mode of ['acro', 'angle']) for (let seed = 1; seed <= 6; seed++) {
    const out = [true, false].map((on) => {
      let a = seed * 7919;
      const r = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
      const storage = memStore();
      let clock = 1;
      const doc = on ? feelDoc() : null;
      const tr = T.createTricks({ document: doc, storage, now: () => clock, runs: true, feel: on ? F.createTrickFeel({ document: doc, storage: memStore(), audio: fakeAudio() }) : null });
      tr.setActive(true, 'rig'); tr.beginRun(KEY(mode), { core: 'bf' });
      const log = [];
      while (tr.runState() === 'running') {
        const dt = r() * 1.5; clock += dt;
        const id = ids[Math.floor(r() * ids.length)];
        log.push([id, tr._award(id, { dt, sloppy: r() < 0.1, bump: r() < 0.1, obj: r() < 0.7, spin: r() < 0.5 ? Math.ceil(clock / 3) : 0, face: r() < 0.5 ? 'x' : 'y' }), tr.runScore(), tr.comboMul(), tr.popQueue()]);
        if (r() < 0.05) log.push(tr.noteCrash());
        tr.frame();
      }
      return { log, result: tr.runResult(), store: storage.getItem(T.TRICKS_KEY) };
    });
    assert.ok(out[0].result.score > 0);
    assert.deepEqual(out[0], out[1], mode + ' ' + seed);
  }
});

test('sim.html: the slider in Tune, Audio, and the look handed to the scorer', () => {
  const html = read('sim.html');
  assert.ok(html.includes('<input type="range" id="trickVol" min="0" max="1" step="0.05" value="0.5">'));
  assert.ok(html.indexOf('id="musicVol"') < html.indexOf('id="trickVol"'));
  assert.ok(html.includes("audio:simAudio,look:new URLSearchParams(location.search).get('pop')"));
  assert.ok(html.includes('  feel:trickFeel,\n'));
  assert.ok(!/new AC\(|AudioContext/.test(read('sim-tricks.js')), 'no sound of the scorer\'s own, past the master volume');
});
