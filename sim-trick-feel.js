// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// How a trick looks and sounds: the pop (name, points, combo or flow), its
// cues and the run's result card. sim-tricks.js (o.feel) says what it called,
// paid and banked; nothing here changes a call, a point, a best or a medal.
// Every sound is synthesised here (Web Audio), on the sim's own bus
// (sim-audio.js: the master volume, M and the limiter hold for it too).
// ?pop=0 on sim.html keeps the pop as it was before (2026-12-30), to compare:
// look '0' paints nothing (sim-tricks.js draws its own) and still sounds.

export const TRICK_VOL_KEY = 'quadmathSimTrickVol';
export const TRICK_VOL_DEFAULT = 0.5;
export const HOLD_S = 1.3;      // BANKED, COMBO CUT and FLOW CUT stay up this long
export const CARD_S = 7;        // the result card
const CARD_WAIT_S = 2.5;        // the most it waits for the last pop and BANKED to show
const MEDAL = ['', 'BRONZE', 'SILVER', 'GOLD'];
const MEDAL_COLOR = ['#fff', '#d08a4e', '#cfd6e4', '#ffd400'];
const CUT_REASONS = { crash: 1, exec: 1 };   // a crash, or a sloppy, bumped or back-to-back trick

const num = (n) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---------- The words ----------
// A pop as sim-tricks.js names it, in its parts: 'DOUBLE GAP +120' (Angle's
// points are in the name), 'SLIDE RIDE AGAIN +0', 'Trippy Spin · NO OBJECT'.
// x: { pts, up, again, late } from an Acro run; none leaves pts null.
export function popParts(text, x) {
  let name = String(text), pts = x && x.pts != null ? x.pts : null, note = '', again = !!(x && x.again);
  const p = name.match(/ \+(\d+)$/);
  if (p) { pts = +p[1]; name = name.slice(0, -p[0].length); }
  const q = name.match(/ · (POLE|GAP|SAME WALL|NO OBJECT)$/);
  if (q) { note = q[1]; name = name.slice(0, -q[0].length); }
  if (/ AGAIN$/.test(name)) { again = true; name = name.slice(0, -6); }
  if (x && x.late) note = 'TIME UP';
  return { name, pts, note, again, up: !!(x && x.up) };
}
// The line under the name; a name with no points (free flight) has its note alone.
export function pointsText(p) {
  if (p.pts == null) return p.note;
  return (p.again ? 'AGAIN ' : '') + '+' + num(p.pts) + (p.up ? ' UPGRADE' : '') + (p.note ? ' · ' + p.note : '');
}
export function comboText(n, mul, short) {
  return '×' + mul.toFixed(1) + (n > 1 ? ' · ' + n + (short ? '' : ' TRICKS') : '');
}
export const flowText = (mul) => 'FLOW ×' + mul.toFixed(1);
export const isCut = (reason) => !!CUT_REASONS[reason];
// A cut combo keeps its points: every combo banks (sim-tricks.js bank).
export function bankText(pts, reason, short) {
  if (isCut(reason)) return short ? 'CUT · ' + num(pts) : 'COMBO CUT · ' + num(pts) + ' KEPT';
  return (short ? 'BANK +' : 'BANKED +') + num(pts);
}
// r: { score, best, isBest, prevBest, rank, had, next: { rank, at } | null }
// (rank: this run's medal, had: the one held before it).
export function resultText(r) {
  const best = r.isBest ? (r.prevBest > 0 ? 'NEW BEST +' + num(r.score - r.prevBest) : 'FIRST BEST') : 'BEST ' + num(r.best);
  const medal = r.rank > 0 ? '● ' + MEDAL[r.rank] + (r.rank > r.had ? ' EARNED' : '') : '';
  const next = r.next ? MEDAL[r.next.rank] + ' AT ' + num(r.next.at) + ' · ' + num(r.next.at - r.score) + ' TO GO' : '';
  return { score: 'RUN ' + num(r.score), best, newBest: !!(r.isBest && r.prevBest > 0), medal, next };
}

// ---------- The bell ----------
const semis = (n) => Math.pow(2, n / 12);
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19];   // a step up for each trick of the combo
const BELL_HZ = 1046.5;
const step = (k) => BELL_HZ * semis(SCALE[Math.max(0, Math.min(SCALE.length - 1, k))]);
function tone(ctx, out, type, hz, t, peak, attack, decay) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + attack + decay + 0.02);
}
function bell(ctx, out, hz, t, v, decay) {
  tone(ctx, out, 'sine', hz, t, 0.30 * v, 0.003, decay);
  tone(ctx, out, 'sine', hz * 2.76, t, 0.09 * v, 0.002, decay * 0.4);
  tone(ctx, out, 'triangle', hz / 2, t, 0.10 * v, 0.004, decay * 0.6);
}
// (ctx, out, t, k): k is the trick's place in the combo, or the medal's rank.
export const CUES = {
  trick: (c, o, t, k) => bell(c, o, step(k - 1), t, 1, 0.24),
  up: (c, o, t, k) => { bell(c, o, step(k - 1), t, 0.6, 0.12); bell(c, o, step(k), t + 0.07, 1, 0.24); },
  // Free Fly: a trick named, nothing paid. One soft note, no harmonics, always the same.
  name: (c, o, t) => tone(c, o, 'sine', BELL_HZ / 2, t, 0.10, 0.006, 0.16),
  bank: (c, o, t, k) => {
    const n = Math.min(4, k);
    for (let i = 0; i < n; i++) bell(c, o, step(i), t + i * 0.055, 0.6, 0.14);
    bell(c, o, step(5), t + n * 0.055, 1, 0.4);
  },
  cut: (c, o, t) => { tone(c, o, 'triangle', 523, t, 0.22, 0.004, 0.12); tone(c, o, 'triangle', 392, t + 0.1, 0.22, 0.004, 0.2); },
  best: (c, o, t, k) => {
    const n = 4 + k;
    for (let i = 0; i < n; i++) { const last = i === n - 1; bell(c, o, step([0, 2, 3, 5, 6, 7, 8][i]), t + i * 0.1, last ? 1.1 : 0.8, last ? 0.8 : 0.22); }
  },
};

// audio: sim-audio.js's (context and input, null until the first gesture).
export function createTrickSounds({ audio, document: doc, storage }) {
  let vol = TRICK_VOL_DEFAULT, out = null;
  try { const v = parseFloat(storage.getItem(TRICK_VOL_KEY)); if (v >= 0 && v <= 1) vol = v; } catch (e) { /* the default */ }
  const hidden = () => !!(doc && doc.hidden);
  const level = () => (hidden() ? 0 : vol * 0.9);
  const settle = () => { if (out) out.gain.setTargetAtTime(level(), out.context.currentTime, 0.015); };
  if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', settle);
  return {
    // after: seconds from now.
    play(kind, k, after) {
      const ctx = audio && audio.context, into = audio && audio.input;
      if (!ctx || !into || ctx.state !== 'running' || hidden() || !(vol > 0)) return false;
      try {
        if (!out || out.context !== ctx) { out = ctx.createGain(); out.gain.value = level(); out.connect(into); }
        CUES[kind](ctx, out, ctx.currentTime + 0.005 + (after || 0), Math.max(0, Math.min(9, k || 0)));
        return true;
      } catch (e) { console.warn('trick sounds', e); return false; }
    },
    get volume() { return vol; },
    setVolume(v) {
      vol = Math.max(0, Math.min(1, Number(v) || 0));
      try { storage.setItem(TRICK_VOL_KEY, String(vol)); } catch (e) { /* not kept */ }
      settle();
      return vol;
    },
  };
}

// ---------- The look ----------
// Drawn in sim-tricks.js's own #trickHud ([data-feel] on it): the name, the
// points and the combo under it, the bar. Its sizes are custom properties, so
// sim.html's phone layouts set those and nothing else: --pop-size (the name at
// its largest), --pop-w (the width it has); --pop-em, the name's own width in
// ems, comes with each pop, and a long name is drawn smaller to fit. No pop
// reads the page's layout.
const OUTLINE = '2px 0 0 #000,-2px 0 0 #000,0 2px 0 #000,0 -2px 0 #000,1.5px 1.5px 0 #000,-1.5px 1.5px 0 #000,1.5px -1.5px 0 #000,-1.5px -1.5px 0 #000';
const CSS = `
#trickHud[data-feel]{--pop-size:clamp(34px,5.2vh,76px);--pop-small:clamp(18px,2.6vh,38px);--pop-w:calc(min(60vw,max(36vw,100vw - 690px)) - 32px);
  top:70px;width:calc(var(--pop-w) + 32px);max-width:none;contain:layout style;white-space:nowrap}
#trickHud[data-feel] #trickPop{font-size:min(var(--pop-size),calc(var(--pop-w) / var(--pop-em,8)));font-weight:800;letter-spacing:.04em;line-height:1.1;
  text-shadow:${OUTLINE},0 2px 10px rgba(0,0,0,.7);transform:scale(var(--pop-from, 1.28));transition:opacity 140ms linear,transform 0s 140ms;will-change:transform,opacity}
#trickHud[data-feel] #trickPop.show{transform:scale(1);transition:transform 150ms cubic-bezier(.2,1.4,.4,1)}
#trickHud[data-feel] #trickPts,#trickHud[data-feel] #trickMul{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:var(--pop-small);font-weight:700;
  line-height:1.2;margin:0;text-shadow:1.5px 0 0 #000,-1.5px 0 0 #000,0 1.5px 0 #000,0 -1.5px 0 #000,0 1px 6px rgba(0,0,0,.8)}
#trickHud[data-feel] #trickPts{color:#fff;opacity:0;transition:opacity 140ms linear}
#trickHud[data-feel] #trickPts.show{opacity:1;transition:none}
#trickHud[data-feel] #trickMul{color:#00f0ff}
#trickHud[data-feel] #trickMul.good{color:#3ddc97}
#trickHud[data-feel] #trickMul.cut{color:#ffb020}
#trickHud[data-feel] #trickBar{width:min(190px,60%);height:4px;margin:4px auto 0;background:rgba(0,0,0,.45)}
#trickHud[data-feel] #trickBar>i{background:#00f0ff}
#trickHud[data-feel][data-feel=zero] #trickPop{--pop-size:clamp(24px,3.6vh,53px);color:#c9ccd6}
#trickHud[data-feel][data-feel=zero] #trickPts{color:#c9ccd6}
#runCard{position:fixed;z-index:15;pointer-events:none;top:74px;left:50%;transform:translateX(-50%);width:min(440px,calc(100vw - 24px));box-sizing:border-box;
  padding:10px 16px 12px;border-radius:12px;background:rgba(13,14,18,.88);border:1px solid rgba(255,255,255,.16);color:#fff;
  font-family:Inter,system-ui,sans-serif;contain:layout style;opacity:1;animation:runCardIn 180ms ease-out}
#runCard[hidden]{display:none}
@keyframes runCardIn{from{opacity:0}}
#runCard .rc-score{display:flex;align-items:baseline;gap:10px;font-size:34px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
#runCard .rc-best{font-size:14px;font-weight:700;color:#aeb3c0}
#runCard .rc-best.new{color:#3ddc97}
#runCard .rc-medal{font-size:15px;font-weight:700;margin-top:3px}
#runCard .rc-top{margin-top:7px;padding-top:7px;border-top:1px solid rgba(255,255,255,.14);display:grid;grid-template-columns:1fr auto;gap:1px 12px;font-size:14px;font-weight:600}
#runCard .rc-pts{font-family:'JetBrains Mono',ui-monospace,monospace;text-align:right}
body.run-card #trickHud{visibility:hidden}
body.menu-open #runCard,body.builder-on #runCard,body:has(#panel.open) #runCard,body:has(#replayHud.show) #runCard,
  body:has(#coachHud.show) #runCard,body:has(#feelTutorial.show) #runCard{visibility:hidden}
`;

export function createTrickFeel({ document: doc, storage, audio, look }) {
  const sound = createTrickSounds({ audio, document: doc, storage });
  const drawn = look !== '0';
  let els = null, pts = null, card = null, meas = null;
  let shown = false, zero = null, popAt = -9, em = '';
  let cur = null;                                  // the pop on screen: { flow, cuts }
  let hold = '', holdCls = '', holdTill = -1;      // BANKED, COMBO CUT, FLOW CUT
  let mulTxt = '', flowMul = 1, cuts = 0;
  let due = null, dueAt = 0, cardTill = -1;

  const has = (c) => !!(doc.body.classList && doc.body.classList.contains(c));
  const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
  const setClass = (el, c) => { if (el.className !== c) el.className = c; };
  const thump = (el, from, ms) => { if (el.animate) el.animate([{ transform: 'scale(' + from + ')' }, { transform: 'scale(1)' }], { duration: ms, easing: 'cubic-bezier(.2,1.4,.4,1)' }); };
  // A name's width in ems, off a canvas (no page layout).
  function ems(name) {
    const s = name.toUpperCase();
    if (!meas) {
      const c = doc.createElement('canvas');
      meas = c.getContext ? c.getContext('2d') : null;
      if (!meas) return s.length * 0.75;
    }
    meas.font = '800 100px Inter,system-ui,sans-serif';
    return meas.measureText(s).width / 100 + s.length * 0.04 + 0.1;
  }
  // e: sim-tricks.js's #trickHud and what is in it.
  function attach(e) {
    if (!drawn || els === e) return;
    els = e;
    if (!doc.getElementById('trickFeelStyle')) {
      const s = doc.createElement('style');
      s.id = 'trickFeelStyle';
      s.textContent = CSS;
      doc.head.appendChild(s);
    }
    const row = doc.createElement('div');
    row.id = 'trickRow';
    pts = doc.createElement('div');
    pts.id = 'trickPts';
    row.appendChild(pts);
    els.hud.insertBefore(row, els.mul);
    row.appendChild(els.mul);
    els.hud.setAttribute('data-feel', 'on');
    card = doc.createElement('div');
    card.id = 'runCard';
    card.hidden = true;
    card.setAttribute('role', 'status');
    doc.body.appendChild(card);
  }

  // A pop goes up now. x: { pts, step, up, again, late } off an Acro run's
  // trick; flow and cuts, the Angle row's multiplier and the resets so far;
  // free: Free Fly.
  function pop(text, t, x, flow, cutsNow, free) {
    const p = popParts(text, x);
    if (p.pts > 0) sound.play(p.up ? 'up' : 'trick', (x && x.step) || (flow > 1 ? Math.round((flow - 1) / 0.2) + 1 : 1));
    else if (free) sound.play('name', 1);
    popAt = t;
    cur = { flow: flow || 0, cuts: cutsNow || 0 };
    if (!els) return;
    const w = ems(p.name).toFixed(2);
    if (w !== em) { em = w; els.pop.style.setProperty('--pop-em', w); }
    const z = p.pts === 0;
    if (z !== zero) { zero = z; els.hud.setAttribute('data-feel', z ? 'zero' : 'on'); }
    setText(els.pop, p.name);
    setText(pts, pointsText(p));
    // The first pop after a gap scales in with .show; one straight after another here.
    // On a phone on its side both grow from under their size: there is no room over it.
    if (shown) thump(els.pop, z ? 1 : has('land-touch') ? 0.8 : 1.28, 150);
  }

  function say(text, cls, t) { hold = text; holdCls = cls; holdTill = t + HOLD_S; }
  // A run's combo ends: one of two tricks or more says so.
  function bank(n, points, reason, t) {
    if (n < 2) return;
    const cut = isCut(reason);
    say(bankText(points, reason, drawn && has('land-touch')), cut ? 'cut' : 'good', t);
    sound.play(cut ? 'cut' : 'bank', n, t - popAt < 0.3 ? 0.3 : 0);   // after its last trick's own cue
  }

  // Once a frame, on f: { t, on, active, show, running, angle, free, n, mul, left, flow, flowLeft, cuts }.
  // false: this look draws nothing (sim-tricks.js's own does).
  function paint(f) {
    if (!els) return false;
    paintCard(f);
    if (!f.on) { shown = false; return true; }
    if (f.show !== shown) {
      shown = f.show;
      setClass(els.pop, shown ? 'show' : '');
      setClass(pts, shown ? 'show' : '');
    }
    // The flow gone at a hit or a crash: said once.
    if (!f.running) { flowMul = 1; cuts = 0; } else {
      if (f.cuts > cuts && flowMul > 1) say('FLOW CUT', 'cut', f.t);
      cuts = f.cuts; flowMul = f.flow;
    }
    let txt = '', cls = '', left = 0;
    // On Angle the flow comes first: its few old tricks (a Dive, a Cradle) make
    // a combo too, said only where there is no flow and it is one.
    if (f.running && f.flow > 1) { txt = flowText(f.flow); left = f.flowLeft; }
    else if (shown && cur && cur.flow > 1 && cur.cuts === f.cuts) txt = flowText(cur.flow);
    else if (f.running && f.n > (f.angle ? 1 : 0)) { txt = comboText(f.n, f.mul, has('land-touch')); left = f.left; }
    if (txt) holdTill = -1;
    else if (f.t < holdTill) { txt = hold; cls = holdCls; }
    if (txt !== mulTxt) {
      mulTxt = txt;
      setText(els.mul, txt);
      setClass(els.mul, txt ? ('show ' + cls).trim() : '');
      if (txt) thump(els.mul, has('land-touch') ? 0.7 : 1.25 + Math.min(6, f.n || 0) * 0.06, 170);
    }
    setClass(els.bar, left > 0 ? 'show' : '');
    if (left > 0) els.fill.style.transform = 'scaleX(' + Math.min(1, left).toFixed(3) + ')';
    return true;
  }

  // ----- the run's result -----
  function hideCard() {
    due = null;
    if (cardTill < 0) return;
    cardTill = -1;
    card.hidden = true;
    doc.body.classList.remove('run-card');
  }
  function paintCard(f) {
    if (!due && cardTill < 0) return;
    // Another run, a race or Free Fly: gone. A menu: one up is gone, one to come waits.
    if (!f.active || f.running || f.free) { hideCard(); return; }
    if (cardTill >= 0) { if (f.t >= cardTill || has('menu-open')) hideCard(); return; }
    if (has('menu-open') || ((f.show || f.t < holdTill) && f.t < dueAt + CARD_WAIT_S)) return;
    const r = due.r, top = due.top, w = resultText(r);
    due = null;
    const mk = (cls, text, into) => { const e = doc.createElement('div'); e.className = cls; if (text) e.textContent = text; into.appendChild(e); return e; };
    card.textContent = '';
    const s = mk('rc-score', '', card);
    mk('rc-run', w.score, s);
    mk('rc-best' + (w.newBest ? ' new' : ''), w.best, s);
    if (w.medal || w.next) {
      const m = mk('rc-medal', '', card);
      if (w.medal) { const e = doc.createElement('b'); e.style.color = MEDAL_COLOR[r.rank]; e.textContent = w.medal; m.appendChild(e); }
      if (w.next) m.appendChild(doc.createTextNode((w.medal ? ' · ' : '') + w.next));
    }
    if (top.length) { const g = mk('rc-top', '', card); for (const k of top) { mk('rc-name', k.name, g); mk('rc-pts', '+' + num(k.pts), g); } }
    card.hidden = false;
    doc.body.classList.add('run-card');
    cardTill = f.t + CARD_S;
    const medal = r.rank > r.had ? r.rank : 0;
    if (medal || w.newBest) sound.play('best', medal);
  }

  return {
    sound, attach, pop, bank, paint, drawn,
    begin() { hold = ''; holdTill = -1; cuts = 0; flowMul = 1; if (els) hideCard(); },
    // r: resultText's; top: the run's best tricks, [{ name, pts }]. false where
    // this look draws no card (the page says the result as a toast).
    result(r, top, t) { if (!els) return false; due = { r, top }; dueAt = t; return true; },
  };
}
