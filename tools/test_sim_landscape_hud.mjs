// The phone touch layouts (sim.html syncLandLayout): on its side
// (body.land-touch) and, at the end of this file, upright (body.port-hud):
// static checks that it stays scoped. Desktop, portrait and a phone on a radio
// or pad must be untouched, so every rule of its stylesheet block starts with
// body.land-touch, no rule elsewhere names its classes, and every script
// branch it adds reads landOn, which only touch sticks in a landscape view
// 500 px tall or less turn on. tools/test_sim_landscape_hud_page.mjs checks it
// in Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'sim.html'), 'utf8').replace(/\r\n/g, '\n');
const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
const START = '/* Short landscape on touch sticks (syncLandLayout';
// The upright phone's block comes after it, the last.
const PORT_START = '/* An upright phone on the touch sticks (syncLandLayout';
const block = style.slice(style.indexOf(START), style.indexOf(PORT_START));
const portBlock = style.slice(style.indexOf(PORT_START));

// The rules of a stylesheet piece: [selectorList, body], @media blocks opened.
function rules(css) {
  const out = [];
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  const parse = (end) => {
    while (i < end) {
      const open = src.indexOf('{', i);
      if (open < 0 || open >= end) return;
      const head = src.slice(i, open).trim();
      // The matching brace.
      let depth = 1, j = open + 1;
      while (depth && j < src.length) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      if (head.startsWith('@media')) { i = open + 1; parse(j - 1); i = j; continue; }
      out.push([head, src.slice(open + 1, j - 1)]);
      i = j;
    }
  };
  parse(src.length);
  return out;
}
// A selector list split at its top-level commas.
function selectors(list) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function fn(name) {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' found');
  let depth = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) {
    if (html[k] === '{') depth++;
    else if (html[k] === '}' && !--depth) return html.slice(i, k + 1);
  }
  throw new Error('unclosed ' + name);
}

test('the layout\'s stylesheet block: one block, after the rest, every rule under body.land-touch', () => {
  assert.ok(style.indexOf(START) > 0, 'the block is there');
  assert.equal(style.indexOf(START), style.lastIndexOf(START), 'one block');
  const rs = rules(block);
  assert.ok(rs.length > 60, 'its rules: ' + rs.length);
  for (const [head] of rs) {
    for (const sel of selectors(head)) assert.match(sel, /^body\.land-touch([.:# ]|$)/, 'scoped: ' + sel);
  }
  // Nothing between it and the upright phone's block.
  assert.equal(rules(block.slice(block.lastIndexOf('}') + 1)).length, 0);
  // Its @media blocks only narrow it further (widths), never widen it.
  for (const m of block.match(/@media[^{]*/g) || []) assert.match(m, /^@media \((min|max)-width:\d+px\)\s*$/, m);
});

test('no rule outside the block names the layout\'s classes or variables', () => {
  const before = style.slice(0, style.indexOf(START));
  assert.ok(!/land-(touch|m1|col|motors|run|res|free|toast-wide)\b/.test(before), 'land classes only in the block');
  assert.ok(!/--land-/.test(before), 'land variables only in the block');
  // The stick size is mirrored under a name of its own: --stick-size outside
  // #touchLayer would change #feelHud's max-height in portrait and on tablets.
  assert.ok(!/--stick-size/.test(block), 'the block reads --land-stick, not --stick-size');
  assert.ok(!/setProperty\('--stick-size'/.test(html), 'sim.html does not write --stick-size');
});

test('the switch: touch sticks, landscape, 500 px tall or less', () => {
  assert.ok(html.includes("matchMedia('(orientation:landscape) and (max-height:500px)')"));
  const sync = fn('syncLandLayout');
  assert.match(sync, /const on=!!\(touchCtl&&touchCtl\.enabled&&LAND_MQ&&LAND_MQ\.matches\);/);
  assert.match(sync, /cl\.toggle\('land-touch',on\);/);
  // Off, every class and variable of the layout goes.
  assert.match(sync, /cl\.remove\('land-m1','land-col','land-motors','land-run','land-res','land-free','land-toast-wide'\);/);
  assert.match(sync, /removeProperty\('--land-stick'\)/);
  // landOn is written there and nowhere else.
  assert.equal((html.match(/\blandOn=(?!=)/g) || []).length, 2, 'declared false, set in syncLandLayout');
  assert.ok(html.includes('let landOn=false;'));
  // Wired: touch on or off, Tune's stick settings, a resize, the media query.
  assert.match(fn('enableTouchLayer'), /toggle\('touch-on',!!on\);\n  syncLandLayout\(\);/);
  assert.match(fn('applyTouchFromUI'), /syncLandLayout\(\);/);
  assert.ok(html.includes("addEventListener('resize',syncLandLayout);"));
  assert.ok(html.includes("for(const mq of [LAND_MQ,PORT_MQ]){if(mq){try{mq.addEventListener('change',syncLandLayout);}catch(e){}}}"));
});

test('every script branch of the layout reads landOn', () => {
  // updateOSD: BATT always, LAND NOW on its line.
  assert.match(fn('updateOSD'), /if\(landOn\)\{\n    if\(!battLine\)battLine='<br>BATT OFF';/);
  // The lap panel: its own lines only with landOn; the state classes too.
  assert.match(fn('updateLapOSD'), /if\(landOn&&isLineTrackId\(activeTrackId\)\)\{/);
  const state = fn('landLapState');
  for (const c of ['land-run', 'land-res', 'land-free']) assert.ok(state.includes(`cl.toggle('${c}',landOn&&`), c);
  // Its actions: Full loop's label and NEW PACK.
  const acts = fn('lapActionsHtml');
  assert.ok(acts.includes('const pack=(landOn||portOn)&&landPackLow();'));
  assert.ok(acts.includes("escapeHtml(landOn||portOn?'Full loop':fullLoopLabel(loop))"));
  // The finish toast, the offer's place and its label.
  assert.ok(html.includes('  if(landOn||portOn)toast(head,{ms:2000});\n  else toast(escapeHtml(head)+'));
  assert.match(fn('placeRaceOffer'), /\n  if\(landOn\)\{\n/);
  assert.match(fn('syncRaceOfferLabel'), /landOn&&raceOffer\.track!=null\?/);
  // A toast that reaches the column: measured only while on.
  assert.ok(fn('toast').includes('  if(landOn)syncLandToast();'));
  // The room: only while on.
  assert.match(fn('syncLandRoom'), /^function syncLandRoom\(\)\{\n  if\(!landOn\)return;/);
  // The stick overlay steers clear of the arm hint's slot, except here.
  assert.ok(fn('placeStickOverlay').includes("box(landOn?null:document.getElementById('hudArmSlot'))"));
});

test('the page gestures: the default list, and a phone\'s cards that scroll, in its layouts only', () => {
  const touch = readFileSync(join(root, 'sim-touch.js'), 'utf8');
  const def = touch.match(/const allow = o\.allowSelector \|\| '([^']+)';/);
  assert.ok(def, 'sim-touch.js guardPageGestures keeps its default list');
  assert.ok(html.includes(`guardPageGestures(document,{allowSelector:'${def[1]}, body.land-touch #coachTips, body.port-hud #coachHud, body.port-hud #feelTutorial'});`),
    'sim.html passes the default list, unchanged, the tips under body.land-touch, the cards that scroll under body.port-hud');
});

test('the readout for a phone pass is behind ?vp=1, up 10 s after the load and each resize', () => {
  assert.ok(html.includes("if(new URLSearchParams(location.search).get('vp')==='1'){"));
  assert.equal((html.match(/vpReadout/g) || []).length, 1, 'created there only');
  assert.ok(html.includes("const wake=()=>{until=performance.now()+10000;vp.style.display='';paint();};"));
});

test('the FLIPPED / STUCK hint is marked flip-toast and drawn at 14 px on a phone on its side (not over the stick overlay)', () => {
  assert.ok(html.includes('THREE,scene,toast:feelToast,decorateGate,LIGHTING,'), 'the feel toasts through feelToast');
  assert.ok(fn('feelToast').includes("if(!/^(FLIPPED|STUCK) — /.test(String(m)))return toast(m,o);"));
  assert.ok(html.includes("toast(stuckRespawnText({touch:!!(touchCtl&&touchCtl.enabled)}),{cls:'flip-toast'});"));
  assert.ok(fn('toast').includes("'arm-flash','flip-toast');"), 'cleared on the next toast');
  assert.ok(html.includes('body.land-touch #toast.radio-msg,body.land-touch #toast.gap-toast,body.land-touch #toast.flip-toast{font-size:14px}'));
});

test('Android fullscreen: only the go-fly taps ask, only on a phone on its side on Android; a pilot who leaves is not asked again; the sim leaves it with the layout', () => {
  const taps = html.match(/const FS_TAPS='([^']+)';/);
  assert.ok(taps, 'FS_TAPS');
  assert.deepEqual(taps[1].split(','), ['#menuFly', '#menuResume', '#menuPack', '#menuFreestyle', '#menuFreestyleMap', '#menuLayer [data-fly-map]']);
  assert.doesNotMatch(taps[1], /touch|stick|Arm|Respawn|Board|Tune|gear/i, 'no tap on the sticks, ARM, RESPAWN, Boards or Tune');
  // One request, in fsRequest, read only: gated on the layout, the visit, Android, the API.
  assert.equal((html.match(/requestFullscreen\(/g) || []).length, 1, 'requestFullscreen called once');
  const req = fn('fsRequest');
  assert.ok(req.includes("if(!landOn||(fsDeclined&&!byButton)||!/Android/i.test(navigator.userAgent||''))return;"), 'declined stops the go-fly taps, not FULL');
  assert.ok(req.includes("if(!d.fullscreenEnabled||d.fullscreenElement||typeof el.requestFullscreen!=='function')return;"));
  assert.ok(req.includes("el.requestFullscreen({navigationUI:'hide'})"), 'the whole page: the HUD and sticks stay in it');
  assert.ok(html.includes("if(e.target&&e.target.closest&&e.target.closest(FS_TAPS))fsRequest();\n},true);"), 'one capture click listener');
  // Left by the pilot: declined for the visit, in memory only.
  assert.ok(html.includes("if(fsOurs&&!fsSelfExit)fsDeclined=true;"));
  assert.doesNotMatch(html, /localStorage[^;]*[Ff]ullscreen/, 'nothing stored');
  // The layout goes (upright, a radio or pad): the sim leaves fullscreen.
  assert.match(fn('syncLandLayout'), /cl\.toggle\('land-touch',on\);\n  if\(!on\)fsLeave\(\);/);
  assert.equal((html.match(/\bexitFullscreen\(/g) || []).length, 1, 'exitFullscreen called once, in fsLeave');
  assert.ok(fn('fsLeave').includes('if(!fsOurs||!d.fullscreenElement'), 'only a fullscreen the sim asked for');
  // A resize under a held thumb leaves the held throttle where it was.
  const touch = readFileSync(join(root, 'sim-touch.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(touch.includes("view.addEventListener('resize', function () { lastPy.L = null; lastPy.R = null; });"));
});

test('FULL (#fsBtn): in the top row on an Android phone on its side while not fullscreen; asks even after the back gesture; gone once fullscreen; hidden where MENU is', () => {
  // Hidden unless body.fs-can, which only a phone on its side gets.
  assert.ok(html.includes('#fsBtn{display:none}'));
  assert.ok(html.includes('body.land-touch.fs-can #fsBtn{display:inline-flex;'));
  assert.ok(/<div id="hudBtns">\n  <div id="fpsHud"><\/div>\n  <button type="button" id="fsBtn"/.test(html), 'first in the row, left of MENU');
  const can = fn('fsCan');
  for (const k of ['landOn', '/Android/i.test(navigator.userAgent', 'd.fullscreenEnabled', '!d.fullscreenElement', "typeof el.requestFullscreen==='function'"]) assert.ok(can.includes(k), 'fsCan: ' + k);
  assert.ok(html.includes("function fsSync(){document.body.classList.toggle('fs-can',fsCan());}"));
  assert.match(fn('syncLandLayout'), /if\(!on\)fsLeave\(\);\n  fsSync\(\);/, 'with the layout');
  assert.ok(html.includes("document.addEventListener('fullscreenchange',()=>{\n  fsSync();"), 'in and out of fullscreen');
  // Its tap asks past fsDeclined and leaves it set.
  assert.ok(html.includes("document.getElementById('fsBtn').addEventListener('click',(e)=>{e.currentTarget.blur();fsRequest(true);});"));
  assert.doesNotMatch(fn('fsRequest'), /fsDeclined=/, 'the button never clears declined');
  // ACRO and 3D make room: 44 px more spacer.
  assert.ok(html.includes('body.land-touch.fs-can #feelHud .feel-meta{width:264px}'));
  assert.ok(html.includes('body.land-touch.fs-can #feelHud .feel-meta::before{width:132px}'));
  // Hidden wherever MENU is.
  for (const c of ['result-ask', 'menu-open', 'builder-on', 'calibrating']) assert.ok(html.includes(`body.${c} #fsBtn`), c);
});

// ---- The upright phone (body.port-hud, portOn) ----

test('upright: one block, the last, every rule under body.port-hud, its classes and variables nowhere else', () => {
  assert.ok(style.indexOf(PORT_START) > style.indexOf(START), 'the block is there, after the landscape one');
  assert.equal(style.indexOf(PORT_START), style.lastIndexOf(PORT_START), 'one block');
  const rs = rules(portBlock);
  assert.ok(rs.length > 60, 'its rules: ' + rs.length);
  for (const [head] of rs) for (const sel of selectors(head)) assert.match(sel, /^body\.port-hud([.:# ]|$)/, 'scoped: ' + sel);
  assert.equal(rules(portBlock.slice(portBlock.lastIndexOf('}') + 1)).length, 0);
  for (const m of portBlock.match(/@media[^{]*/g) || []) assert.match(m, /^@media \((min|max)-(width|height):\d+px\)\s*$/, m);
  const before = style.slice(0, style.indexOf(PORT_START));
  assert.ok(!/port-(hud|run|res|free|armed|batt)\b/.test(before), 'its classes only in the block');
  assert.ok(!/--port-/.test(before), 'its variables only in the block');
  assert.ok(!/--stick-size|land-touch|--land-|port-touch|--trk-/.test(portBlock.replace(/\/\*[\s\S]*?\*\//g, '')), 'no other layout in it');
});

test('upright: the switch, touch sticks on a phone held upright, 500 px wide or less; off, everything of it goes', () => {
  assert.ok(html.includes("matchMedia('(orientation:portrait) and (max-width:500px)')"));
  const sync = fn('syncLandLayout');
  assert.match(sync, /portOn=!!\(!on&&touchCtl&&touchCtl\.enabled&&PORT_MQ&&PORT_MQ\.matches\);/);
  assert.equal((html.match(/\bportOn=(?!=)/g) || []).length, 2, 'declared false, set in syncLandLayout');
  assert.match(sync, /cl\.toggle\('port-hud',portOn\);/);
  assert.match(sync, /\['--port-stick','--port-pop','--port-toast','--port-hint'\]\)b\.style\.removeProperty\(v\);\n    cl\.remove\('port-run','port-res','port-free'\);/);
  // Either layout coming or going redraws the panel and the offer.
  assert.match(sync, /if\(on===was&&portOn===wasPort\)return;[\s\S]*lapOsdHtml=null;/);
  // The upright column of a wider screen (body.port-touch) is off here.
  assert.match(fn('placeTrickCol'), /touchCtl\.enabled&&!landOn&&!portOn&&innerHeight>innerWidth/);
  for (const f of ['placePort']) assert.match(fn(f), /^function placePort\(\)\{\n  if\(!portOn\)return;/);
  assert.match(fn('placeRaceOffer'), /if\(portOn\)\{st\.top=st\.right=st\.bottom=st\.left='';return;\}/);
});

test('upright: two sticks and a gap always fit: the saved size, or the biggest that fits; 168 px saved at most (Tune\'s slider)', async () => {
  const px = (w, size) => new Function('document', 'return ' + fn('portStickPx') + ';')({ documentElement: { clientWidth: w } })(size);
  assert.equal(px(360, 112), 112);
  assert.equal(px(360, 168), 150, "Ryan's S25+");
  assert.equal(px(320, 168), 130);
  assert.equal(px(412, 168), 168);
  for (const w of [320, 360, 375, 390, 412, 500]) for (const size of [64, 112, 168]) assert.ok(2 * px(w, size) + 2 * 18 + 24 <= w, w + ' ' + size);
  const { normalizeTouch } = await import('../sim-touch.js');
  assert.equal(normalizeTouch({ size: 180 }).size, 168, 'a saved 180 loads as 168 (issue 429)');
  assert.equal(+html.match(/id="s_touchSize" min="\d+" max="(\d+)"/)[1], 168);
  // Tune reads the size drawn, and the saved one is kept.
  const lab = { textContent: '' };
  const label = (portOn, size) => { new Function('document', 'touchCtl', 'portOn', 'portStickPx', fn('labelTouchSize') + '\nlabelTouchSize();')({ getElementById: () => lab }, { settings: { size } }, portOn, (s) => px(360, s)); return lab.textContent; };
  assert.equal(label(true, 168), '150px (largest that fits)');
  assert.equal(label(true, 112), '112px');
  assert.equal(label(false, 168), '168px');
});

test('the touch bar\'s ANGLE: Angle and Acro only, one tap either way, from Horizon to Acro; keys keep all three; Horizon is in Tune where the quad has it', async () => {
  const { toggleAcro } = await import('../sim-touch.js');
  const line = html.match(/\n  onMode\(\)\{(.*)\},\n/);
  assert.ok(line, 'the touch bar\'s onMode');
  const tap = (mode, threeD) => { let got; new Function('setFlightMode', 'threeD', 'toggleAcro', 'qp', 'flightMode', line[1])((m) => { got = m; }, !!threeD, toggleAcro, { flightMode: mode }, mode); return got; };
  assert.equal(tap('angle'), 'acro');
  assert.equal(tap('acro'), 'angle');
  assert.equal(tap('horizon'), 'acro');
  assert.equal(tap('acro', true), 'acro', '3D is acro only');
  assert.ok(html.includes("if(e.key==='2')setFlightMode('horizon');"), 'the keys unchanged');
  assert.ok(html.includes("document.getElementById('cbHorizon').onchange=function(){setFlightMode(this.checked?'horizon':core.kind!=='bf'||core.hasMode('angle')?'angle':'acro');};"));
  assert.match(fn('syncEasyControls'), /rowHorizon'\)\.hidden=core\.kind==='bf'&&!core\.hasMode\('horizon'\);/);
  assert.match(fn('syncEasyControls'), /hz\.disabled=!!threeD\|\|radioMode;/, 'not a radio\'s own switch');
});

test('upright: THR and why it will not arm on one line; armed, THR FLT TWR', () => {
  const bc = new Function('escapeHtml', 'return ' + fn('portBcHtml') + ';')((x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  assert.equal(bc('42', 75, 1.14, false, ''), 'THR  42% · FLT 01:15 · TWR 1.1');
  assert.equal(bc('0', 5, 0, false, 'THROTTLE ANGLE'), 'THR   0% · <span class="osdbc-why">THROTTLE ANGLE</span>');
  assert.equal(bc('-42', 5, -3.21, true, ''), 'THR  -42% · FLT 00:05 · TWR -3.2 · 3D');
});

test('upright: a result keeps its board rows, then one row of buttons with Board in it; nothing of it in a run', () => {
  const ACT = '<span class="lap-actions"><button type="button" id="lapShare">SHARE</button></span>';
  const NB = '<span class="nb-strip"><span class="nb-rows">ROWS</span><button type="button" id="lapNamedBoard">Board</button></span>';
  const make = (o) => new Function('runActive', 'lastRunTotal', 'activeTrackId', 'landLapHtml', 'namedStripHtml', 'activeTrackBoard', 'trackBoardRank', 'coreArmed', 'return ' + fn('portLapHtml') + ';')(
    !!o.run, o.idle ? {} : { x: 1 }, 'x', () => 'LINES' + (o.noActs || o.idle ? '' : ACT), o.stripFn || (() => o.strip || ''), () => o.custom || null, () => (o.rank || 0) - 1, () => !!o.armed)('x', 0);
  const btns = (h) => [...h.matchAll(/id="(\w+)"/g)].map((m) => m[1]);
  let h = make({ strip: NB });
  assert.match(h, /^LINES<span class="nb-strip"><span class="nb-rows">ROWS<\/span><\/span><span class="lap-actions">/);
  assert.deepEqual(btns(h), ['lapShare', 'lapNamedBoard']);
  assert.ok(h.endsWith('Board</button></span>'), 'Board in the row: ' + h);
  assert.equal(make({}), 'LINES' + ACT);
  assert.deepEqual(btns(make({ strip: NB, noActs: true })), ['lapNamedBoard'], 'Board even with no run to share');
  assert.equal(make({ strip: NB, run: true }), 'LINES' + ACT, 'a run: the lines alone');
  // A builder track: the same strip, from its own board, its own Board.
  const strip = new Function('nbLand', 'classId', 'currentBuild', 'defaultRivals', 'trackStatId', 'sprintMedalLines', 'SPRINT_MEDAL_NAMES', 'isSprintTrackId', 'nbTime', 'escapeHtml', 'sanitizePilotName',
    'return ' + fn('namedStripHtml') + ';')(() => false, () => 65, {}, {}, (x) => x, () => null, [], () => false, (ms) => (ms / 1000).toFixed(2), (x) => x, (x) => x);
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + (i + 1), timeMs: 9000 + i * 1000 }));
  const shown = (x) => [...x.matchAll(/<span class="nb-row( nb-\w+)?"[^>]*><span>([^<]*)<\/span><span[^>]*>([^<]*)</g)].map((m) => m[2] + m[3] + (m[1] || ''));
  h = make({ custom: { rows: rows(8) }, rank: 7, stripFn: strip });
  assert.deepEqual(shown(h), ['1P1', '2P2', '3P3', '··· nb-skip', '6P6', '7YOU nb-me', '8P8'], 'top three, the rows either side, YOU lit: ' + h);
  assert.deepEqual(btns(h), ['lapShare', 'lapBoard']);
  assert.deepEqual(shown(make({ custom: { rows: rows(8) }, rank: 0, stripFn: strip })), ['1P1', '2P2', '3P3'], 'not on the board: the top three');
  assert.deepEqual(shown(make({ custom: { rows: rows(2) }, rank: 1, stripFn: strip })), ['1YOU nb-me', '2P2']);
  assert.deepEqual(btns(make({ custom: { rows: [] }, stripFn: strip })), ['lapShare', 'lapBoard'], 'no times yet: Board alone');
  // On its pad, before a run: the times to beat, a tap; not in the air.
  assert.deepEqual(btns(make({ idle: true, custom: { rows: rows(8) } })), ['lapBoard']);
  assert.match(make({ idle: true, custom: { rows: rows(8) } }), /8 ONLINE</);
  for (const o of [{ armed: true, custom: { rows: rows(8) } }, { custom: { rows: [] } }, {}]) assert.equal(make({ idle: true, ...o }), 'LINES');
});

test('under the builder the touch bar and sticks are out of reach in every layout (issues 424 and 425)', () => {
  assert.ok(style.includes('body.menu-open #touchLayer,body.builder-on #touchLayer{visibility:hidden}'));
});
