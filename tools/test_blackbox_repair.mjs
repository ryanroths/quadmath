// The blackbox page's decoder against logs whose values are known.
//
//   node --test tools/test_blackbox_repair.mjs
//
// Each log is written here, in memory, by Betaflight's own rules (blackbox.c,
// writeIntraframe and writeInterframe) from invented numbers. Nothing was
// flown and no log is committed: test_no_flight_traces.mjs allows none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Parser, getWasm } from '../vendor/blackbox-log.module.js';
import { rawHeader, repaired } from '../blackbox-repair.js';
import { readSettings, extractLog, decimate, envelope } from '../blackbox-extract.js';
import { analyze, motorStats } from '../blackbox-metrics.js';

const EVERY = 32; // full frames; a 4 kHz quad has one every 128 loops
// name, signed, I predictor, I encoding, P predictor, P encoding
const FIELDS = [
  ['loopIteration', 0, 0, 1, 6, 9],
  ['time', 0, 0, 1, 2, 0],
  ...[0, 1, 2].map(a => [`setpoint[${a}]`, 1, 0, 0, 1, 0]),
  ...[0, 1, 2].map(a => [`gyroADC[${a}]`, 1, 0, 0, 3, 0]),
  ...[0, 1, 2].map(a => [`accSmooth[${a}]`, 1, 0, 0, 3, 0]),
  ...[0, 1, 2, 3].map(a => [`debug[${a}]`, 1, 0, 0, 3, 0]),
  ['motor[0]', 0, 11, 1, 3, 0],
  ...[1, 2, 3].map(m => [`motor[${m}]`, 0, 5, 0, 3, 0]),
];
const MOTOR_MIN = 158;
const names = FIELDS.map(f => f[0]);
const col = k => FIELDS.map(f => f[k]).join(',');
const averaged = names.filter((n, i) => FIELDS[i][4] === 3);

// Invented: fast swings through zero, so both roundings of an average occur,
// and motors that fall to the minimum within a few frames.
function invented(count, step) {
  return Array.from({ length: count }, (_, k) => {
    const i = k * step, s = i / 1000;
    const wave = (hz, size, at = 0) => Math.round(size * Math.sin(2 * Math.PI * hz * s + at)) + 0;
    return [
      i, 7000 + i * 1000,
      wave(3, 400), wave(2, 300, 1), wave(1, 90, 2),
      wave(3, 400) + wave(87, 55), wave(2, 300, 1) + wave(61, 33), wave(1, 90, 2) + wave(44, 9),
      wave(5, 700), wave(6, 500, 1), 2048 + wave(70, 300),
      wave(3, 400) + wave(87, 90), wave(2, 300, 1) + wave(61, 70), wave(1, 90, 2) + wave(44, 20), 0,
      ...[0, 1, 2, 3].map(m => (i % 300 < 40 ? MOTOR_MIN : 900 + wave(40 + m, 600, m))),
    ];
  });
}

function write(rows, step, { every = EVERY, noInterval = false, damage = -1, slow = false } = {}) {
  const out = [];
  const text = s => { for (const c of s) out.push(c.charCodeAt(0)); };
  const uvb = v => { v >>>= 0; while (v > 127) { out.push((v & 127) | 128); v >>>= 7; } out.push(v); };
  const svb = v => uvb((v << 1) ^ (v >> 31));
  const head = {
    'Data version': 2,
    'Field I name': names.join(','), 'Field I signed': col(1),
    'Field I predictor': col(2), 'Field I encoding': col(3),
    'Field P predictor': col(4), 'Field P encoding': col(5),
    'Field S name': 'flightModeFlags,stateFlags,failsafePhase,rxSignalReceived,rxFlightChannelsValid',
    'Field S signed': '0,0,0,0,0', 'Field S predictor': '0,0,0,0,0', 'Field S encoding': '1,1,7,7,7',
    'Firmware type': 'Cleanflight', 'Firmware revision': 'Betaflight 4.5.1 (0000000) TEST',
    'Firmware date': 'Jan 01 2024 00:00:00', 'Log start datetime': '0000-01-01T00:00:00.000', 'Craft name': 'INVENTED',
    'I interval': every, 'P interval': step, 'P ratio': every / step,
    minthrottle: 1070, maxthrottle: 2000, gyro_scale: '0x3f800000', motorOutput: `${MOTOR_MIN},2047`, acc_1G: 2048,
    vbatcellvoltage: '330,350,430', vbatref: 400, looptime: 1000, pid_process_denom: 1,
    debug_mode: 6, features: 0, motor_pwm_protocol: 6, fields_disabled_mask: 0,
  };
  if (noInterval) delete head['I interval'];
  text('H Product:' + 'Blackbox flight data recorder by Nicholas Sherlock\n');
  for (const [k, v] of Object.entries(head)) text(`H ${k}:${v}\n`);
  const m0 = names.indexOf('motor[0]');
  let last, before;
  for (const r of rows) {
    const full = r[0] % every === 0;
    if (slow && full) { out.push(83); uvb(1); uvb(0); out.push(0); }
    out.push((full ? 'I' : 'P').charCodeAt(0));
    FIELDS.forEach(([, , ip, ie, pp, pe], i) => {
      const guess = { 0: () => 0, 1: () => last[i], 2: () => 2 * last[i] - before[i], 3: () => Math.trunc((last[i] + before[i]) / 2), 5: () => r[m0], 6: () => r[i], 11: () => MOTOR_MIN }[full ? ip : pp]();
      const how = full ? ie : pe;
      if (i === 0 && full && r[0] === damage) uvb(r[0] ^ 1);
      else if (how === 0) svb(r[i] - guess); else if (how === 1) uvb(r[i] - guess);
    });
    before = full ? r : last; // writeIntraframe: the full frame is both
    last = r;
  }
  out.push(69, 255); text('End of log\0');
  return Uint8Array.from(out);
}

const parser = await Parser.init(await getWasm());
// The decoder gives the time beside the fields, in seconds.
const mains = p => [...p].filter(e => e.kind === 'main').map(e => e.data.fields.set('time', Math.round(e.data.time * 1e6)));
const wrong = (got, rows, which) => {
  let n = 0;
  got.forEach((f, k) => { for (const w of which) if (f.get(w) !== rows[k][names.indexOf(w)]) n++; });
  return n;
};
const others = names.filter(n => !averaged.includes(n) && n !== 'loopIteration');

for (const step of [1, 2, 4]) {
  test(`every value is right with a row every ${step} loops`, () => {
    const rows = invented(3000, step), bytes = write(rows, step);
    const h = parser.loadFile(bytes).parseHeaders(0);
    const got = mains(repaired(h.getDataParser(), rawHeader(bytes, 0)));
    assert.equal(got.length, rows.length);
    for (const n of [...averaged, ...others]) assert.equal(wrong(got, rows, [n]), 0, n);
  });
}

test('a full frame every 128 loops, as at 4 kHz', () => {
  const rows = invented(3000, 1), bytes = write(rows, 1, { every: 128 });
  const got = mains(repaired(parser.loadFile(bytes).parseHeaders(0).getDataParser(), rawHeader(bytes, 0)));
  assert.equal(wrong(got, rows, averaged), 0);
});

test('a log without the interval line opens as the decoder gives it, with no guess', () => {
  const rows = invented(900, 1), bytes = write(rows, 1, { noInterval: true, every: 128 });
  assert.equal(rawHeader(bytes, 0).has('I interval'), false);
  const got = mains(repaired(parser.loadFile(bytes).parseHeaders(0).getDataParser(), rawHeader(bytes, 0)));
  assert.deepEqual(got, mains(parser.loadFile(bytes).parseHeaders(0).getDataParser()));
});

test('a full frame with a damaged number is still taken as full', () => {
  const rows = invented(900, 2), bytes = write(rows, 2, { damage: 320 });
  const got = mains(repaired(parser.loadFile(bytes).parseHeaders(0).getDataParser(), rawHeader(bytes, 0)));
  assert.equal(got.length, rows.length);
  assert.equal(got[160].get('loopIteration'), 321, 'the damage is there');
  assert.equal(wrong(got, rows, averaged), 0);
});

test('other frames pass through', () => {
  const bytes = write(invented(640, 1), 1, { slow: true });
  const h = parser.loadFile(bytes).parseHeaders(0), kinds = p => [...p].map(e => e.kind);
  const before = kinds(h.getDataParser());
  assert.equal(before.filter(k => k === 'slow').length, 20);
  assert.deepEqual(kinds(repaired(h.getDataParser(), rawHeader(bytes, 0))), before);
});

test('the vendored decoder still has the fault the repair is for', () => {
  const rows = invented(3000, 1), bytes = write(rows, 1);
  const got = mains(parser.loadFile(bytes).parseHeaders(0).getDataParser());
  const full = got.map((f, k) => k).filter(k => rows[k][0] % EVERY === 0);
  assert.equal(wrong(full.map(k => got[k]), full.map(k => rows[k]), averaged), 0, 'full frames are right');
  assert.equal(wrong(got, rows, others), 0, 'fields without an average are right');
  assert.ok(wrong(got, rows, averaged) > 1000,
    'the decoder is right by itself now: remove blackbox-repair.js and its callers, it would spoil the values');
});

test('the second log in a file gets its own header and values', () => {
  const a = invented(200, 1), b = invented(900, 2).map(r => r.map((v, i) => (names[i].startsWith('gyro') ? -v : v)));
  const one = write(a, 1), two = write(b, 2), bytes = new Uint8Array([...one, ...two]);
  const file = parser.loadFile(bytes);
  assert.equal(file.logCount, 2);
  assert.equal(rawHeader(bytes, 0).get('P interval'), '1');
  assert.equal(rawHeader(bytes, 1).get('P interval'), '2');
  assert.equal(wrong(mains(repaired(file.parseHeaders(1).getDataParser(), rawHeader(bytes, 1))), b, averaged), 0);
  assert.throws(() => rawHeader(bytes, 2), /No log 2/);
});

test('after a damaged stretch the values are right again from the next full frame', () => {
  const rows = invented(960, 1), bytes = write(rows, 1);
  const cut = Math.floor(bytes.length / 2);
  const hurt = new Uint8Array([...bytes.subarray(0, cut), ...bytes.subarray(cut + 150)]);
  const got = mains(repaired(parser.loadFile(hurt).parseHeaders(0).getDataParser(), rawHeader(hurt, 0)));
  const at = new Map(rows.map(r => [r[1], r]));
  const tail = got.slice(-320), want = tail.map(f => at.get(f.get('time')));
  assert.ok(want.every(Boolean));
  assert.equal(wrong(tail, want, averaged), 0);
});

test('the page gets the corrected gyro and motors', () => {
  const rows = invented(3000, 1), bytes = write(rows, 1);
  const h = parser.loadFile(bytes).parseHeaders(0);
  const header = rawHeader(bytes, 0), log = extractLog(h, repaired(h.getDataParser(), header), readSettings(h, header));
  for (const a of [0, 1, 2]) {
    assert.deepEqual([...log.gyro[a]], rows.map(r => r[names.indexOf(`gyroADC[${a}]`)]));
    assert.deepEqual([...log.gyroRaw[a]], rows.map(r => r[names.indexOf(`debug[${a}]`)]));
  }
  for (const m of [0, 1, 2, 3]) assert.deepEqual([...log.motors[m]], rows.map(r => r[names.indexOf(`motor[${m}]`)]));
});

test('motor percentages use the range in the log, which the decoder does not hand out', () => {
  const bytes = write(invented(900, 1), 1), h = parser.loadFile(bytes).parseHeaders(0);
  assert.equal(h.unknown.has('motorOutput'), false);
  const log = extractLog(h, repaired(h.getDataParser(), rawHeader(bytes, 0)), readSettings(h, rawHeader(bytes, 0)));
  assert.deepEqual(log.motorRange, [MOTOR_MIN, 2047]);
  // 98% of 158..2047 is 2009.2. The largest sample seen is not full throttle.
  const all = v => motorStats([Float64Array.from([v, v, v, v])], [1, 1, 1, 1], null, log.motorRange).perMotor[0];
  assert.deepEqual(all(2000), { meanPct: 97.5, satPct: 0 });
  assert.deepEqual(all(2047), { meanPct: 100, satPct: 100 });
  assert.deepEqual(all(0), { meanPct: 0, satPct: 0 });
});

test('a header without the field table is refused, not passed through', () => {
  assert.throws(() => repaired({}, new Map([['I interval', '32']])), /incomplete/);
});

test('the worker hands the page corrected values, for the log asked for', async t => {
  t.after(() => { delete globalThis.self; });
  const posted = [];
  globalThis.self = { postMessage: m => posted.push(m) };
  await import('../blackbox-worker.js');
  const a = invented(3000, 1), b = invented(3000, 2), bytes = new Uint8Array([...write(a, 1, { every: 4 }), ...write(b, 2, { every: 64 })]);
  const ask = async data => { posted.length = 0; await self.onmessage({ data }); return posted; };
  await ask({ type: 'load', buffer: bytes.buffer });
  for (const [index, rows] of [[1, b], [0, a]]) {
    const got = await ask({ type: 'analyze', index });
    const result = got.find(m => m.type === 'result');
    assert.ok(result, JSON.stringify(got.filter(m => m.type === 'error')));
    const h = parser.loadFile(bytes).parseHeaders(index), s = readSettings(h, rawHeader(bytes, index));
    const right = { mainFrameDef: h.getDataParser().mainFrameDef, *[Symbol.iterator]() {
      for (const r of rows) yield { kind: 'main', data: { time: r[1] / 1e6, fields: new Map(names.map((n, i) => [n, r[i]])) } };
    } };
    const log = extractLog(h, right, s), want = analyze(log);
    assert.deepEqual(result.traces.motors, log.motors.map(m => decimate(m, 2400)));
    assert.deepEqual(result.traces.gyro, log.gyro.map(g => envelope(g, 2400)));
    assert.deepEqual(result.metrics.motors, want.motors);
    assert.deepEqual(result.traces.motorRange, [MOTOR_MIN, 2047]);
    assert.deepEqual(result.metrics.axes.map(x => x.noise), want.axes.map(x => x.noise));
  }
});

test('the three known readers of the decoder all use the repair', () => {
  for (const f of ['blackbox-worker.js', 'tools/test_blackbox_metrics.mjs', 'tools/trick_log_fixture.mjs']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const uses = s.match(/getDataParser\(/g) || [];
    assert.ok(uses.length > 0, f);
    assert.equal((s.match(/repaired\(h\.getDataParser\(/g) || []).length, uses.length, f);
  }
});
