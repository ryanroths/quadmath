/* Corrects main frames from vendor/blackbox-log.module.js. Shared by the
   worker and the Node tools, so it must not touch the DOM.

   Most frames in a log hold only the change from a prediction. For gyro, acc,
   debug and motor fields the prediction is the average of the two frames
   before. After a full frame (I) the firmware uses that frame as BOTH of them
   (Betaflight blackbox.c, writeIntraframe); the vendored decoder (crate
   blackbox-log 0.4.3, data.rs, MainFrameHistory::push) keeps the frame from
   before it as the older one. Everything up to the next full frame then comes
   out wrong. The change itself is decoded correctly, so it can be recovered:
   take the decoder's prediction off, put the firmware's on.

   Remove this file when the vendored decoder is replaced by one without the
   fault: on correct frames it would do harm. tools/test_blackbox_repair.mjs
   fails then. */

'use strict';

const MARKER = 'H Product:' + 'Blackbox flight data recorder by Nicholas Sherlock\n';
const AVERAGE_2 = '3';

/* The raw header lines of log `index` in the file. The decoder uses the
   predictor table but does not hand it out. Logs are split as it splits them. */
export function rawHeader(bytes, index) {
  const mark = new TextEncoder().encode(MARKER);
  let at = -1;
  for (let found = -1, i = bytes.indexOf(mark[0]); i >= 0; i = bytes.indexOf(mark[0], i + 1)) {
    if (!mark.every((b, k) => bytes[i + k] === b)) continue;
    if (++found === index) { at = i; break; }
  }
  if (at < 0) throw new Error(`No log ${index} in this file`);
  const out = new Map();
  const text = new TextDecoder('latin1');
  while (bytes[at] === 72) { // "H", and a space the decoder can do without
    const end = bytes.indexOf(10, at);
    if (end < 0) break;
    const line = text.decode(bytes.subarray(bytes[at + 1] === 32 ? at + 2 : at + 1, end));
    const colon = line.indexOf(':');
    if (colon > 0) out.set(line.slice(0, colon), line.slice(colon + 1).trim());
    at = end + 1;
  }
  return out;
}

/* A data parser whose main frames are correct. `header` is rawHeader()'s. */
export function repaired(dataParser, header) {
  const row = k => (header.get(k) || '').split(',').map(s => s.trim());
  const names = row('Field I name'), signed = row('Field I signed'), predictor = row('Field P predictor');
  // Without this line full frames cannot be told for certain, and a wrong guess
  // does more harm than the fault. Such a log stays as the decoder gives it.
  // Betaflight always writes the line.
  const every = Number(header.get('I interval'));
  if (!(every > 0)) return dataParser;
  if (!names[0] || names.length !== predictor.length || names.length !== signed.length) {
    throw new Error('Log header is incomplete: no field table');
  }
  const fields = names.map((name, i) => ({ name, signed: signed[i] === '1', averaged: predictor[i] === AVERAGE_2 }))
    .filter(f => f.averaged);

  function* events() {
    // Per field: the last two values as the decoder has them (d1, d2) and as
    // the firmware had them (f1, f2). Newest first.
    let count = null; // the decoder's number for the frame before
    const past = fields.map(() => ({ d1: null, d2: null, f1: 0, f2: 0 }));
    for (const ev of dataParser) {
      if (ev.kind === 'main') {
        const values = ev.data.fields;
        // The decoder numbers a P frame one after the last; an I frame carries its
        // own number. So a jump is an I frame too, even if its number is damaged.
        // (After a damaged number in a log of every loop, one later P frame can
        // still pass for full; that ends at the next I frame.)
        const n = values.get('loopIteration');
        const full = n % every === 0 || count === null || n !== count + 1;
        count = n;
        fields.forEach((f, i) => {
          const got = values.get(f.name);
          if (got === undefined) return;
          const p = past[i];
          let value = got | 0;
          if (!full) {
            const theirs = p.d1 === null ? 0 : p.d2 === null ? p.d1 : Math.trunc((p.d1 + p.d2) / 2);
            value = (got - theirs + Math.trunc((p.f1 + p.f2) / 2)) | 0;
            values.set(f.name, f.signed ? value : value >>> 0);
          }
          p.d2 = p.d1; p.d1 = got | 0; // it averages unsigned fields as signed too
          p.f2 = full ? value : p.f1; p.f1 = value;
        });
      }
      yield ev;
    }
  }
  return { mainFrameDef: dataParser.mainFrameDef, [Symbol.iterator]: events };
}
