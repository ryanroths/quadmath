// The trick log of a freestyle run, saved to a file in one tap.
//
// Fetched only with Trick debug on (Tune panel, or ?trickdebug=1). It sits
// round the page's tricks object (sim-tricks.js): every sample the detector
// is given (4 ms of sim time), and every call the page makes on it, from
// about 5 s before a run's takeoff to its end. At the run's end a button
// saves it as a .json file through the browser's download. Nothing is sent
// anywhere, and no score or call changes.
//
// The file holds what the detector saw, not only what it called, so a run can
// be flown again through a later detector (tools/replay_trick_log.mjs). The
// map's boxes and gaps are not in it: the run's key names the map and the
// hash of its geometry.

export const LOG_KIND = 'quadmath-trick-run';
export const LOG_V = 1;
// One row a sample. dtUs: the step, microseconds. flags: the core's contact
// flags (NaN: the core gives none).
export const COLS = Object.freeze([
  'dtUs', 'qx', 'qy', 'qz', 'qw', 'ox', 'oy', 'oz', 'wx', 'wy', 'wz', 'vx', 'vy', 'vz',
  'clearance', 'throttle', 'sr', 'sp', 'sy', 'armed', 'flags', 'camDeg', 'vfov', 'aspect',
]);
const N = COLS.length;
const PRE = 1250;      // samples kept from before the run (5 s)
const CAP = 20000;     // samples kept in all (80 s: a run, its close and PRE)

// Float32 values as base64, little endian, and back.
export function packF32(a) {
  const b = new Uint8Array(a.length * 4);
  const v = new DataView(b.buffer);
  for (let i = 0; i < a.length; i++) v.setFloat32(i * 4, a[i], true);
  let s = '';
  for (let i = 0; i < b.length; i += 0x6000) s += btoa(String.fromCharCode.apply(null, b.subarray(i, i + 0x6000)));
  return s;
}
export function unpackF32(s) {
  const t = atob(s);
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  const v = new DataView(b.buffer);
  const a = new Float32Array(b.length / 4);
  for (let i = 0; i < a.length; i++) a[i] = v.getFloat32(i * 4, true);
  return a;
}

// A sample the detector was given, into row k (an index into buf).
export function writeRow(buf, k, s, dt) {
  buf[k] = Math.round(dt * 1e6);
  for (let c = 1; c < N; c++) buf[k + c] = +s[COLS[c]];
  buf[k + 19] = s.armed ? 1 : 0;
  buf[k + 20] = s.contactFlags == null ? NaN : +s.contactFlags;
}

// Row i of a log as the sample the detector takes. m: { colliders, gaps },
// the map's (null: open air).
export function sampleAt(log, data, i, m) {
  const k = i * N, s = {};
  for (let c = 1; c < N; c++) s[COLS[c]] = data[k + c];
  s.armed = s.armed > 0.5;
  s.contactFlags = s.flags === s.flags ? s.flags : null;
  delete s.flags;
  s.alt = s.wy / log.ws;
  s.speed = Math.hypot(s.vx, s.vy, s.vz);
  s.ws = log.ws;
  s.frameW = log.frameW;
  s.colliders = (m && m.colliders) || null;
  s.gaps = (m && m.gaps) || null;
  return s;
}

// A log flown again through a tricks object (createTricks), as the page flew
// it. onStep(sample, dt, ev, i) after each step. Returns the run's result.
export function replayLog(log, tricks, m, onStep) {
  const data = unpackF32(log.data);
  let e = 0;
  const events = (i) => {
    for (; e < log.events.length && log.events[e].i <= i; e++) {
      const ev = log.events[e];
      if (ev.f === 'resetDetector') tricks.resetDetector(ev.s && i < log.n ? sampleAt(log, data, i, m) : undefined);
      else tricks[ev.f].apply(tricks, ev.a || []);
    }
  };
  for (let i = 0; i < log.n; i++) {
    events(i);
    const s = sampleAt(log, data, i, m);
    const dt = data[i * N] / 1e6;
    const ev = tricks.step(s, dt);
    if (onStep) onStep(s, dt, ev, i);
  }
  events(log.n);
  return tricks.runResult();
}

const CSS = '#trickLogSave{position:fixed;left:50%;top:60px;transform:translateX(-50%);z-index:30;display:none;min-height:44px;'
  + 'padding:8px 16px;border:0;border-radius:6px;cursor:pointer;font-family:\'JetBrains Mono\',ui-monospace,monospace;font-size:12px;'
  + 'letter-spacing:.08em;white-space:nowrap;color:#080612;background:#00f0ff}'
  + '#trickLogSave.on{display:block}'
  + '#trickLogSave.saved{background:#ff2bd6;color:#fff}'
  + 'body.menu-open #trickLogSave,body.builder-on #trickLogSave,body:has(#panel.open) #trickLogSave{display:none}';

// createTrickLog({ document, tricks, save(text, name), info(), date() }).
// save: the page's download. info: more for the header (the core, the quad).
export function createTrickLog(opts) {
  const { document: doc, tricks, save } = opts;
  const info = opts.info || (() => ({}));
  const date = opts.date || (() => new Date());
  let buf = null, spare = null;   // the run being flown; the one before it
  let n = 0, events = [], calls = [], over = false, ws = 0, frameW = 0;
  let last = null, btn = null, lastScore = 0;

  const on = () => tricks.debugOn();
  // Between runs only the last PRE samples are kept.
  function trim() {
    if (n < PRE * 2) return;
    const cut = n - PRE;
    buf.copyWithin(0, cut * N, n * N);
    n = PRE;
    events = events.filter((e) => e.i >= cut);
    for (const e of events) e.i -= cut;
  }
  function row(s, dt) {
    if (!buf) buf = new Float32Array(CAP * N);
    if (tricks.runState() !== 'running') trim();
    if (n >= CAP) { over = true; return; }
    const k = n * N;
    writeRow(buf, k, s, dt);
    ws = s.ws; frameW = s.frameW;
    n++;
  }
  function clear() { n = 0; events = []; calls = []; over = false; lastScore = 0; }

  function ensure() {
    if (btn || !doc || !doc.body) return btn;
    const st = doc.createElement('style');
    st.id = 'trickLogStyle';
    st.textContent = CSS;
    doc.head.appendChild(st);
    btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'trickLogSave';
    btn.onclick = () => { saveLast(); try { btn.blur(); } catch (e) { /* no focus to drop */ } };
    doc.body.appendChild(btn);
    return btn;
  }
  function paint(text, cls) {
    if (!ensure()) return;
    if (text) btn.textContent = text;
    btn.className = cls;
  }

  // The run has ended: its samples set aside (the next run writes into the
  // other buffer), the button up until the next one begins.
  function finish() {
    const r = tricks.runResult();
    const key = (r && r.key) || tricks.runKey();
    const p = String(key).split('.');
    last = {
      head: {
        kind: LOG_KIND, v: LOG_V, at: date().toISOString(), map: tricks.mapId(), mode: p[4] || '', key,
        result: r, over, ws, frameW, ...info(), cols: COLS, n, events, calls,
        angle: tricks.angleLog ? tricks.angleLog().slice() : [],
      },
      data: buf,
    };
    const b = spare;
    spare = buf;
    buf = b;
    clear();
    paint('SAVE TRICK LOG · RUN ' + (r ? Math.round(r.score) : 0), 'on');
  }

  function fileName() {
    const h = last.head, two = (v) => String(v).padStart(2, '0'), d = new Date(h.at);
    return 'tricklog-' + h.map + '-' + (h.mode || 'run') + '-' + (h.result ? Math.round(h.result.score) : 0) + '-'
      + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + '.json';
  }
  function text() {
    return last ? JSON.stringify({ ...last.head, data: packF32(last.data.subarray(0, last.head.n * N)) }) : '';
  }
  function saveLast() {
    if (!last) return false;
    try { save(text(), fileName()); } catch (e) { paint('SAVE FAILED', 'on'); return false; }
    paint('SAVED', 'on saved');
    return true;
  }

  // Round the tricks object's own methods: what they do and return is theirs.
  // A fault in the log never reaches the flight.
  const was = {};
  const safe = (f) => { try { f(); } catch (e) { /* the flight goes on */ } };
  // Tricks paid outside the detector's step (createTricks payWaiting: before a
  // crash, a respawn, a disarm or the run's end).
  function paidCall(before, ev) {
    const ids = tricks.takePaid ? tricks.takePaid() : [];
    if (!ids.length || before !== 'running') return false;
    const now = tricks.runState(), score = now === 'running' ? tricks.runScore() : now === 'done' ? tricks.runResult().score : lastScore;
    calls.push({ i: Math.max(0, n - 1), t: Math.round(tricks.runTime() * 1000) / 1000, ev: ids.concat(ev || []).join('+'), pts: Math.round((score - lastScore) * 100) / 100, pop: '', why: 'was waiting: paid before a crash, a respawn, a disarm or the run\'s end' });
    lastScore = score;
    return true;
  }
  function ended(before) {
    const now = tricks.runState();
    if (before === 'running' && now === 'done') finish();
    else if (before === 'running' && now === 'idle') clear();
  }
  for (const f of ['noteCrash', 'noteReset', 'noteDisarm', 'resetDetector', 'beginRun', 'endRun', 'voidRun']) {
    was[f] = tricks[f];
    tricks[f] = function (...a) {
      const before = tricks.runState();
      if (on()) safe(() => { events.push(f === 'resetDetector' ? { i: n, f, s: !!a[0] } : { i: n, f, a }); });
      const r = was[f].apply(tricks, a);
      if (on()) safe(() => {
        paidCall(before);
        ended(before);
        if (f === 'beginRun' && r) { lastScore = 0; calls = []; paint('', ''); }
      });
      return r;
    };
  }
  was.step = tricks.step;
  tricks.step = function (s, dt) {
    const rec = on();
    const before = tricks.runState();
    if (rec && s && tricks.isActive()) safe(() => row(s, dt));
    const ev = was.step.call(tricks, s, dt);
    if (rec) safe(() => {
      const score = tricks.runState() === 'running' ? tricks.runScore() : before === 'running' ? tricks.runResult().score : 0;
      if (!paidCall(before, ev) && before === 'running' && (ev || score !== lastScore)) {
        calls.push({ i: n - 1, t: Math.round(tricks.runTime() * 1000) / 1000, ev: ev || '', pts: Math.round((score - lastScore) * 100) / 100, pop: ev ? tricks.popText() : '', why: ev ? String(tricks.lastWhy() || '').split('\n')[0] : '' });
      }
      lastScore = score;
      ended(before);
    });
    return ev;
  };
  // Trick debug turned off: the button goes, and the memory with it.
  was.setDebugOn = tricks.setDebugOn;
  tricks.setDebugOn = function (v) {
    was.setDebugOn.call(tricks, v);
    if (!v) { clear(); last = buf = spare = null; paint('', ''); }
  };

  return { save: saveLast, text, fileName: () => (last ? fileName() : ''), ready: () => !!last, samples: () => n };
}
