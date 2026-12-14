// The short-landscape touch layout (sim.html syncLandLayout, body.land-touch):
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
const block = style.slice(style.indexOf(START));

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

test('the layout\'s stylesheet block: one block, last, every rule under body.land-touch', () => {
  assert.ok(style.indexOf(START) > 0, 'the block is there');
  assert.equal(style.indexOf(START), style.lastIndexOf(START), 'one block');
  const rs = rules(block);
  assert.ok(rs.length > 60, 'its rules: ' + rs.length);
  for (const [head] of rs) {
    for (const sel of selectors(head)) assert.match(sel, /^body\.land-touch([.:# ]|$)/, 'scoped: ' + sel);
  }
  // Nothing after it in the page's own stylesheet.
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
  assert.equal((html.match(/\blandOn=/g) || []).length, 2, 'declared false, set in syncLandLayout');
  assert.ok(html.includes('let landOn=false;'));
  // Wired: touch on or off, Tune's stick settings, a resize, the media query.
  assert.match(fn('enableTouchLayer'), /toggle\('touch-on',!!on\);\n  syncLandLayout\(\);/);
  assert.match(fn('applyTouchFromUI'), /syncLandLayout\(\);/);
  assert.ok(html.includes("addEventListener('resize',syncLandLayout);"));
  assert.ok(html.includes("LAND_MQ.addEventListener('change',syncLandLayout)"));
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
  assert.ok(acts.includes('const pack=landOn&&landPackLow();'));
  assert.ok(acts.includes("escapeHtml(landOn?'Full loop':fullLoopLabel(loop))"));
  // The finish toast, the offer's place and its label.
  assert.ok(html.includes('  if(landOn)toast(head,{ms:2000});\n  else toast(escapeHtml(head)+'));
  assert.match(fn('placeRaceOffer'), /\n  if\(landOn\)\{\n/);
  assert.match(fn('syncRaceOfferLabel'), /landOn&&raceOffer\.track!=null\?/);
  // A toast that reaches the column: measured only while on.
  assert.ok(fn('toast').includes('  if(landOn)syncLandToast();'));
  // The room: only while on.
  assert.match(fn('syncLandRoom'), /^function syncLandRoom\(\)\{\n  if\(!landOn\)return;/);
  // The stick overlay steers clear of the arm hint's slot, except here.
  assert.ok(fn('placeStickOverlay').includes("box(landOn?null:document.getElementById('hudArmSlot'))"));
});

test('the page gestures: the default list, and the Coach card\'s tips in the layout only', () => {
  const touch = readFileSync(join(root, 'sim-touch.js'), 'utf8');
  const def = touch.match(/const allow = o\.allowSelector \|\| '([^']+)';/);
  assert.ok(def, 'sim-touch.js guardPageGestures keeps its default list');
  assert.ok(html.includes(`guardPageGestures(document,{allowSelector:'${def[1]}, body.land-touch #coachTips'});`),
    'sim.html passes the default list, unchanged, and the tips under body.land-touch');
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
  assert.ok(req.includes("if(!landOn||fsDeclined||!/Android/i.test(navigator.userAgent||''))return;"));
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
