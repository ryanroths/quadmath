// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim M2 — track data, share codes, splits / missed-gate logic.
// No physics. City layouts 0 and 1 are frozen so existing ghosts stay valid.
// New localStorage keys only: quadmathSimCustomTracks, quadmathSimTrack,
// quadmathSimBestLap_*, quadmathSimBestRun_*, quadmathSimGhost_*.

export const CUSTOM_TRACKS_KEY = 'quadmathSimCustomTracks';
export const SELECTED_TRACK_KEY = 'quadmathSimTrack';
export const MISS_PENALTY_MS = 2000;
export const SHARE_PREFIX = 'QM2.';
export const WS_PER_METRE = 3.5;

// Frozen city gate lists copied from the pre-M2 addGate() calls in sim.html.
// Do not edit numbers: hosted ghosts, local bests, and share codes key off them.
export const FROZEN_CITY = {
  0: [
    { x: -140, y: 7, z: -120, ry: 0.00, size: 8, solid: false },
    { x: -150, y: 6, z: -30, ry: 0.15, size: 8, solid: false },
    { x: -140, y: 9, z: 55, ry: -0.20, size: 8, solid: false },
    { x: -70, y: 24, z: 110, ry: 0.90, size: 7, solid: false },
    { x: -25, y: 5.5, z: 70, ry: -0.65, size: 7, solid: false },
    { x: 0, y: 6, z: -90, ry: 1.57, size: 5.5, solid: false },
    { x: 45, y: 10, z: -70, ry: 0.70, size: 5.5, solid: false },
    { x: 70, y: 12, z: -50, ry: -0.70, size: 6, solid: false },
    { x: 0, y: 7, z: 285, ry: 0.00, size: 5.5, solid: false },
    { x: -40, y: 8, z: -150, ry: 0.10, size: 9, solid: false },
  ],
  1: [
    { x: 210, y: 8, z: -345, ry: 0.30, size: 9, solid: true },
    { x: 490, y: 14, z: -390, ry: 1.95, size: 7, solid: true },
    { x: 220, y: 26, z: -435, ry: -1.95, size: 7, solid: true },
    { x: 480, y: 40, z: -480, ry: 1.95, size: 6, solid: true },
    { x: 350, y: 46, z: -515, ry: 3.14, size: 6, solid: true },
    { x: 220, y: 28, z: -550, ry: -1.95, size: 7, solid: true },
    { x: 490, y: 16, z: -585, ry: 1.95, size: 7, solid: true },
    { x: 350, y: 10, z: -620, ry: 3.14, size: 8, solid: true },
    { x: 220, y: 18, z: -655, ry: -1.95, size: 7, solid: true },
    { x: 480, y: 12, z: -680, ry: 1.60, size: 7, solid: true },
    { x: 350, y: 22, z: -685, ry: 0.90, size: 8, solid: true },
    { x: 280, y: 10, z: -405, ry: -2.60, size: 9, solid: true },
  ],
};

export const MAPS = [
  { id: 'rig', name: 'The Rig', class: 'whoop', indoor: true },
  { id: 'house', name: 'The House', class: 'whoop', indoor: true },
  // The Warehouse: id depot, since the archived map below owns 'warehouse'.
  { id: 'depot', name: 'The Warehouse', class: 'whoop', indoor: true },
  // The Bando: a gutted concrete frame and its courtyard, at the Warehouse's scale.
  { id: 'bando', name: 'The Bando', class: 'whoop', indoor: true },
  // The Playground: an outdoor whoop park, flown on the Betaflight core only
  // (the 65 and 75; sim.html mapRefusal).
  { id: 'playground', name: 'The Playground', class: 'whoop', indoor: false },
  { id: 'city', name: 'City', class: 'open', indoor: false },
  { id: 'living', name: 'Living Room', class: 'whoop', indoor: true },
  { id: 'garage', name: 'Garage', class: 'whoop', indoor: true },
  { id: 'warehouse', name: 'Warehouse', class: 'whoop', indoor: true },
  { id: 'backyard', name: "Backyard (Ryan's)", class: 'whoop', indoor: false },
  { id: 'office', name: 'Office', class: 'whoop', indoor: true },
  { id: 'gym', name: 'School Gym', class: 'whoop', indoor: true },
  { id: 'trainer', name: 'Tiny Trainer', class: 'whoop', indoor: true },
  { id: 'room', name: 'Your Room', class: 'whoop', indoor: true },
];

export function isLegacyTrackId(id) {
  return id === 0 || id === 1 || id === '0' || id === '1';
}

export function legacyIndex(id) {
  if (id === 0 || id === '0' || id === 'city-loop') return 0;
  if (id === 1 || id === '1' || id === 'city-zigzag') return 1;
  return null;
}

export function isBlankTrackId(id) {
  return id == null || id === '' || id === 'null' || id === 'undefined';
}

export function trackRefId(t) {
  if (!t) return null;
  return t.legacyId != null ? t.legacyId : t.id;
}

export function knownMapId(id) {
  if (id == null || id === '') return null;
  return MAPS.some((m) => m.id === id) ? id : null;
}

// The fallback for an unknown or closed map, and the map a fresh pilot
// launches into when the class names none (CLASS_MAPS). The House, The
// Warehouse, The Bando and The Playground are open beside it (Fly and
// Tracks); the other maps are open with ?dev=1 only (mapOpen).
export const DEFAULT_MAP = 'rig';
export const PUBLIC_MAPS = Object.freeze([DEFAULT_MAP, 'house', 'depot', 'bando', 'playground']);
export function mapOpen(mapId, dev) {
  return !!dev || PUBLIC_MAPS.includes(mapId);
}
// Each whoop class's own map, by frame (mm): where a pilot with nothing asked
// and nothing saved launches (resolveSimBoot's opts.defaultMap). The 65 the
// Rig; the 75 and 85 The Warehouse, built at their scale. Anything else (a
// freestyle class, no frame) is DEFAULT_MAP. The archive and unknown-map
// fallbacks stay DEFAULT_MAP whatever the class.
export const CLASS_MAPS = Object.freeze({ 65: 'rig', 75: 'depot', 85: 'depot' });
export function classDefaultMap(frameMm) {
  return knownMapId(CLASS_MAPS[+frameMm]) || DEFAULT_MAP;
}
// A copied link (rates, build) to this map and track carries ?dev=1 when,
// without it, resolveSimBoot would land it on DEFAULT_MAP instead. A
// generated session course (daily, weekly, room practice) opens anyway.
export function linkNeedsDev(mapId, trackId) {
  return !mapOpen(mapId, false) && !isEphemeralTrackId(trackId);
}

export function matchTrack(t, id) {
  if (!t || isBlankTrackId(id)) return false;
  const L = legacyIndex(id);
  if (t.id === id) return true;
  if (L !== null && t.legacyId === L) return true;
  // Never String(null)===String(id): indoor tracks have legacyId null and
  // findTrack(null) used to match Sofa Slalom on ?map= without ?track=.
  if (t.legacyId != null && String(t.legacyId) === String(id)) return true;
  return false;
}

export function findTrackIn(id, tracks) {
  if (isBlankTrackId(id)) return null;
  if (id === 'freestyle') return freestyleTrack(DEFAULT_MAP);
  if (isFreestyleTrackId(id)) {
    const map = String(id).slice(0, -'-freestyle'.length);
    if (knownMapId(map)) return freestyleTrack(map);
  }
  const L = legacyIndex(id);
  for (const t of tracks || []) {
    if (matchTrack(t, id)) return t;
  }
  if (L !== null) return cityTrackJson(L);
  return null;
}

export function firstTrackForMap(mapId, tracks) {
  if (mapId === 'room') {
    const hit = (tracks || []).find((t) => t.id === 'room-practice' || t.map === 'room');
    return hit || { id: 'room-practice', map: 'room', name: 'Practice' };
  }
  const list = (tracks || []).filter((t) => t.map === mapId);
  if (mapId === 'city' && !list.length) return cityTrackJson(0);
  return list[0] || null;
}

export function isFreestyleTrackId(id) {
  if (typeof id !== 'string' || !id.endsWith('-freestyle')) return false;
  return !!knownMapId(id.slice(0, -'-freestyle'.length));
}

export function freestyleIdFor(mapId) {
  const map = knownMapId(mapId) || DEFAULT_MAP;
  return map + '-freestyle';
}

export function isEphemeralTrackId(id) {
  const s = id == null ? '' : String(id);
  if (s === 'room-practice' || s === 'daily' || s === 'weekly') return true;
  return /^daily-\d{4}-\d{2}-\d{2}$/.test(s)
    || /^weekly-\d{4}-W\d{2}(?:-g\d+)?$/.test(s);
}

export function freestyleStart(mapId) {
  const map = knownMapId(mapId) || DEFAULT_MAP;
  if (map === 'city') return { x: 0, y: 0.15, z: 20, yaw: 0 };
  // The Rig: the Rig Loop pad, at the head of the straight, nose down it (+x).
  if (map === 'rig') return { x: -21.35, y: 1.225, z: -19.6, yaw: -Math.PI / 2 };
  // The House: the House Loop pad, in the entry hall, nose to the arch (+x).
  if (map === 'house') return { x: -14.7, y: 1.225, z: 15.05, yaw: -Math.PI / 2 };
  // The Warehouse: the Warehouse Loop pad, nose down the centre run (+x).
  if (map === 'depot') return { x: -43.225, y: 1.225, z: 5.775, yaw: -Math.PI / 2 };
  // The Bando: the Bando Loop pad, on the roof by the shaft's top, nose south to the first gate (+z).
  if (map === 'bando') return { x: 28.875, y: 37.975, z: -12.25, yaw: -Math.PI };
  // The Playground: the start pad at the south hedge, nose north to the culvert and the tube (-z).
  if (map === 'playground') return { x: 0, y: 1.225, z: 43.75, yaw: 0 };
  return { x: 0, y: 1.2, z: 0, yaw: 0 };
}

export function freestyleTrack(mapId) {
  const map = knownMapId(mapId) || DEFAULT_MAP;
  const meta = MAPS.find((m) => m.id === map) || MAPS[0];
  return {
    id: freestyleIdFor(map),
    legacyId: null,
    map,
    name: 'Freestyle',
    class: meta.class || 'whoop',
    gates: [],
    flags: [],
    start: freestyleStart(map),
    freestyle: true,
  };
}

// Last map is the Fly destination. Daily / weekly / Your-room practice must
// not become the boot or Fly race — those are session courses.
export function persistableSelection(sel) {
  const map = knownMapId(sel && sel.map) || DEFAULT_MAP;
  const track = sel && sel.track;
  if (isFreestyleTrackId(track) || isEphemeralTrackId(track) || sel && sel.mode === 'free') {
    return { map, track: freestyleIdFor(map), mode: 'free' };
  }
  if (isBlankTrackId(track)) {
    return { map, track: freestyleIdFor(map), mode: 'free' };
  }
  return { map, track, mode: 'race' };
}

export function resolveFly(saved) {
  const map = knownMapId(saved && saved.map) || DEFAULT_MAP;
  return { map, track: freestyleIdFor(map), mode: 'free' };
}

export function resolveTrackPick(mapId, trackId, tracks) {
  const map = knownMapId(mapId) || DEFAULT_MAP;
  if (isBlankTrackId(trackId) || trackId === 'freestyle' || isFreestyleTrackId(trackId)) {
    return { map, track: freestyleIdFor(map), mode: 'free' };
  }
  const found = findTrackIn(trackId, tracks);
  if (found) {
    return {
      map: found.map || map,
      track: trackRefId(found),
      mode: found.freestyle ? 'free' : 'race',
    };
  }
  if (isEphemeralTrackId(trackId)) {
    return { map, track: String(trackId), mode: 'race' };
  }
  return { map, track: freestyleIdFor(map), mode: 'free' };
}

// Retired course ids, each to the course that replaced it. A relaid course
// takes a new id, so its best times, splits and ghosts, all keyed by the id,
// start fresh; a link to the old id opens the new course. The Bando Loop,
// relaid from the roof with a finish over the shaft: bando-loop-v2.
export const RETIRED_TRACKS = Object.freeze({ 'bando-loop': 'bando-loop-v2' });
export function currentTrackId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(RETIRED_TRACKS, id) ? RETIRED_TRACKS[id] : id;
}

// Deep-link / reload resolver. Track id wins map when they disagree.
// Map-only query, saved state, and empty boot are free flight on that map.
// Daily / weekly / room-practice in localStorage must not lock boot to a race.
// Unknown ?map= falls back to DEFAULT_MAP freestyle and must not be persisted.
// opts.dev === false (no ?dev=1): a closed map (mapOpen) lands on DEFAULT_MAP
// too, unsaved, except a generated session course (daily, weekly, room
// practice), which still flies its own map.
// opts.defaultMap (the page passes classDefaultMap of the pilot's class): the
// map for nothing asked and nothing saved (saved null), and only for that; a
// closed or unknown map still lands on DEFAULT_MAP.
// A retired ?track= id (RETIRED_TRACKS) opens the course that replaced it.
export function resolveSimBoot(query, saved, tracks, opts) {
  const r = resolveSimBootAnyMap(query, saved, tracks, opts);
  if (!opts || opts.dev !== false || mapOpen(r.map, false) || isEphemeralTrackId(r.track)) return r;
  return {
    map: DEFAULT_MAP, track: freestyleIdFor(DEFAULT_MAP),
    save: false, closedMap: r.map, restored: !!r.restored, mode: 'free',
  };
}

function resolveSimBootAnyMap(query, saved, tracks, opts) {
  const q = query || {};
  if (isFreestyleTrackId(q.track) || q.track === 'freestyle') {
    const fromId = isFreestyleTrackId(q.track)
      ? String(q.track).slice(0, -'-freestyle'.length)
      : q.map;
    const map = knownMapId(fromId) || knownMapId(q.map) || DEFAULT_MAP;
    return { map, track: freestyleIdFor(map), save: true, mode: 'free' };
  }
  // Query ?track=room-practice is a session race on Your Room. Saved
  // room-practice still remaps to room-freestyle via persistableSelection
  // so a reload without the query does not lock Fly to the generated cell.
  if (q.track === 'room-practice') {
    return { map: 'room', track: 'room-practice', save: false, mode: 'race' };
  }
  const found = findTrackIn(currentTrackId(q.track), tracks);
  if (found) {
    const mode = found.freestyle ? 'free' : 'race';
    return { map: found.map, track: trackRefId(found), save: true, mode };
  }
  const known = knownMapId(q.map);
  if (q.map && !known) {
    return {
      map: DEFAULT_MAP, track: freestyleIdFor(DEFAULT_MAP),
      save: false, unknownMap: true, mode: 'free',
    };
  }
  if (known) {
    return { map: known, track: freestyleIdFor(known), save: true, mode: 'free' };
  }
  if (saved && knownMapId(saved.map)) {
    const fly = resolveFly(saved);
    return { map: fly.map, track: fly.track, save: false, restored: true, mode: 'free' };
  }
  // Nothing asked, nothing saved: the class's map (opts.defaultMap,
  // classDefaultMap), else DEFAULT_MAP. A ?track= the list does not hold
  // (yet: bootMapHint has no tracks) keeps DEFAULT_MAP, as before.
  const map = (isBlankTrackId(q.track) && knownMapId(opts && opts.defaultMap)) || DEFAULT_MAP;
  return {
    map, track: freestyleIdFor(map),
    save: false, restored: true, mode: 'free',
  };
}

// Ghost keys carry a version prefix: v3 ghosts are stamped on sim time (the
// sim-core wiring: a 1 kHz physics clock, not the frame clock). Recordings
// under the unprefixed keys are left in storage and never read.
export const GHOST_KEY_PREFIX = 'v3.';
export function ghostStorageKey(id) {
  const legacy = legacyIndex(id);
  if (legacy !== null) return GHOST_KEY_PREFIX + 'quadmath_bestGhost_' + legacy;
  return GHOST_KEY_PREFIX + 'quadmathSimGhost_' + id;
}

export function bestLapStorageKey(id) {
  const legacy = legacyIndex(id);
  if (legacy !== null) return 'quadmath_bestLap_' + legacy;
  return 'quadmathSimBestLap_' + id;
}

export function bestRunStorageKey(id) {
  const legacy = legacyIndex(id);
  if (legacy !== null) return 'quadmath_bestRun_' + legacy;
  return 'quadmathSimBestRun_' + id;
}

export function gateRadius(g) {
  return (g.size || 7) * 0.8;
}

// A quad's half-width (m) by class, for the square gates: the furthest any
// part of it (a duct's outer edge, across the diagonal) reaches from its
// centre, at any yaw. 65: the Air65, 0.065 m motor to motor across the
// diagonal and 0.0181 m duct radius; 75: the Fractal75, 0.075 m and 0.0226 m.
// The 85 is a point in the js core (no hull): it takes the 75's.
export const QUAD_HALF_WIDTH_M = Object.freeze({ 65: 0.0506, 75: 0.0601, 85: 0.0601 });

// The class's half-width in world units (65 for an unknown class).
export function quadHalfWidth(cls) {
  return (QUAD_HALF_WIDTH_M[cls] || QUAD_HALF_WIDTH_M[65]) * WS_PER_METRE;
}

function num(v, fallback) {
  const n = +v;
  return Number.isFinite(n) ? n : fallback;
}

// A gate is a ring (a sphere of 0.8 x its size is its zone) unless its file
// says zone 'square': a square frame on the map (the Playground's 28 in
// frames), passed through its opening, `open` world units a side
// (squareCrossing). flat: the frame lies flat (it faces up); dir: 1 or -1, the
// one way through it along its facing (-1 down through a flat one), 0 either.
// The ring the page draws for it (size) sits inside the frame.
export function normalizeGate(raw) {
  const g = {
    x: num(raw.x, 0),
    y: num(raw.y, 2),
    z: num(raw.z, 0),
    ry: num(raw.ry, 0),
    size: num(raw.size, 1.8),
    solid: !!raw.solid,
  };
  g.r = gateRadius(g);
  if (raw.zone === 'square') {
    g.zone = 'square';
    g.open = Math.min(20, Math.max(0.1, num(raw.open, g.size * 2)));
    g.flat = !!raw.flat;
    g.dir = raw.dir > 0 ? 1 : raw.dir < 0 ? -1 : 0;
  }
  return g;
}

export function normalizeFlag(raw) {
  return {
    x: num(raw.x, 0),
    y: num(raw.y, 2),
    z: num(raw.z, 0),
    ry: num(raw.ry, 0),
  };
}

export function normalizeTrack(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') throw new Error('BAD TRACK');
  const gates = Array.isArray(raw.gates) ? raw.gates.map(normalizeGate) : [];
  const flags = Array.isArray(raw.flags) ? raw.flags.map(normalizeFlag) : [];
  const id = raw.id != null ? String(raw.id) : String(fallbackId || 'custom');
  const freestyle = !!raw.freestyle || isFreestyleTrackId(id);
  if (gates.length < 2 && !freestyle) throw new Error('TRACK NEEDS 2+ GATES');
  const legacy = raw.legacyId != null ? +raw.legacyId : legacyIndex(id);
  const map = raw.map || 'city';
  return {
    id,
    legacyId: Number.isInteger(legacy) ? legacy : null,
    map,
    name: String(raw.name || (freestyle ? 'Freestyle' : 'Custom')).slice(0, 32),
    class: raw.class || 'whoop',
    gates,
    flags,
    start: raw.start && typeof raw.start === 'object'
      ? { x: num(raw.start.x, 0), y: num(raw.start.y, 0.15), z: num(raw.start.z, 0) }
      : (freestyle ? freestyleStart(map) : null),
    freestyle,
  };
}

export function cityTrackJson(legacyId) {
  const gates = FROZEN_CITY[legacyId];
  if (!gates) throw new Error('unknown city track');
  return {
    id: legacyId === 0 ? 'city-loop' : 'city-zigzag',
    legacyId,
    map: 'city',
    name: legacyId === 0 ? 'City Loop' : 'Mesa Zigzag',
    class: 'open',
    gates: gates.map((g) => ({ ...g })),
    flags: [],
  };
}

export function tracksEqualLayout(a, b) {
  if (!a || !b || a.gates.length !== b.gates.length) return false;
  for (let i = 0; i < a.gates.length; i++) {
    const g = a.gates[i], h = b.gates[i];
    if (g.x !== h.x || g.y !== h.y || g.z !== h.z) return false;
    if (g.ry !== h.ry || g.size !== h.size) return false;
    if (!!g.solid !== !!h.solid) return false;
  }
  return true;
}

export function lapLength(gates) {
  if (!gates || gates.length < 2) return 0;
  let d = 0;
  for (let i = 0; i < gates.length; i++) {
    const a = gates[i], b = gates[(i + 1) % gates.length];
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    d += Math.hypot(dx, dy, dz);
  }
  return d;
}

export function lapLengthMetres(gates) {
  return lapLength(gates) / WS_PER_METRE;
}

function headingTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

export function startPad(track) {
  const g = track && track.gates && track.gates[0];
  if (track && track.start) {
    const s = { ...track.start };
    if (s.yaw == null && g) s.yaw = headingTo(s, g);
    return s;
  }
  if (!g) return { x: 0, y: 0.15, z: 20, yaw: 0 };
  const indoor = track.map && track.map !== 'city';
  const dist = indoor ? (g.size || 1.8) * 3.2 : (g.size || 7) * 1.8;
  const pad = {
    x: g.x - Math.sin(g.ry || 0) * dist,
    y: indoor ? Math.max(0.9, (g.y || 2) * 0.45) : 0.15,
    z: g.z - Math.cos(g.ry || 0) * dist,
  };
  pad.yaw = headingTo(pad, g);
  return pad;
}

export function dist3(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.hypot(dx, dy, dz);
}

export function insideGate(pos, gate) {
  const r = gate.r != null ? gate.r : gateRadius(gate);
  return dist3(pos, gate) < r;
}

// Rising-edge: was outside last sample, now inside the gate sphere.
export function enteredGate(prev, pos, gate) {
  return insideGate(pos, gate) && !insideGate(prev, gate);
}

// A square gate (normalizeGate): the quad has passed when its step prev→pos
// crosses the frame's plane inside the opening less its own half-width hw
// (world units, quadHalfWidth), plus slack (the Worker's sweep). An upright
// frame faces along ry, as a ring does (normal (sin ry, 0, cos ry)); a flat
// one faces up. Returns the way it crossed along the facing, 1 or -1, or 0
// when it did not cross inside the opening. sim-retention.js has a copy.
export function squareCrossing(prev, pos, g, hw, slack) {
  const c = Math.cos(g.ry || 0), s = Math.sin(g.ry || 0);
  const n = g.flat ? [0, 1, 0] : [s, 0, c];
  const u = [c, 0, -s];
  const v = g.flat ? [s, 0, c] : [0, 1, 0];
  const along = (p, a) => (p.x - g.x) * a[0] + (p.y - g.y) * a[1] + (p.z - g.z) * a[2];
  const d0 = along(prev, n), d1 = along(pos, n);
  if ((d0 < 0) === (d1 < 0)) return 0;
  const t = d0 / (d0 - d1);
  const p = { x: prev.x + (pos.x - prev.x) * t, y: prev.y + (pos.y - prev.y) * t, z: prev.z + (pos.z - prev.z) * t };
  const half = (g.open || 0) / 2 - (hw || 0) + (slack || 0);
  if (Math.abs(along(p, u)) > half || Math.abs(along(p, v)) > half) return 0;
  return d1 > d0 ? 1 : -1;
}

// Pass the next gate, or miss if any other gate is entered. A square gate
// counts a crossing of its opening (squareCrossing, hw the quad's
// half-width): the next one only its own way (dir), and the one just passed
// never as a miss (the quad leaves it, or is respawned in it, through its
// plane).
export function detectPassOrMiss(prev, pos, gates, nextIndex, hw) {
  if (!gates || !gates.length) return { type: 'none' };
  const len = gates.length;
  const n = ((nextIndex % len) + len) % len;
  const passed = (n + len - 1) % len;
  for (let i = 0; i < len; i++) {
    const g = gates[i];
    if (g.zone === 'square') {
      const way = squareCrossing(prev, pos, g, hw, 0);
      if (!way) continue;
      if (i === n) {
        if (g.dir && way !== g.dir) continue;
        return { type: 'pass', index: i };
      }
      if (i === passed) continue;
      return { type: 'miss', index: i, expected: n, penaltyMs: MISS_PENALTY_MS };
    }
    if (!enteredGate(prev, pos, g)) continue;
    if (i === n) return { type: 'pass', index: i };
    return { type: 'miss', index: i, expected: n, penaltyMs: MISS_PENALTY_MS };
  }
  return { type: 'none' };
}

export function applyMissPenalty(lapMs, missCount) {
  return (lapMs || 0) + (missCount || 0) * MISS_PENALTY_MS;
}

// Named / indoor tracks are a single start→finish line (split per gate).
// City 0/1 stay the 3-lap loop. Freestyle has no gates.
export const LINE_GHOST_HZ = 15;
export const LINE_GHOST_MAX = 480;

export function isLineTrackId(id) {
  if (isBlankTrackId(id) || isFreestyleTrackId(id)) return false;
  return legacyIndex(id) === null;
}

export function lineFinishIndex(gateCount) {
  const n = gateCount | 0;
  return n > 1 ? n - 1 : 0;
}

// After a pass: start on gate 0, finish on the last gate, else advance.
export function afterLinePass(passedIndex, gateCount, runActive) {
  const finish = lineFinishIndex(gateCount);
  if (!runActive && passedIndex === 0) return { start: true, finish: false, nextIndex: 1 };
  if (runActive && passedIndex === finish) return { start: false, finish: true, nextIndex: 0 };
  if (runActive) return { start: false, finish: false, nextIndex: passedIndex + 1 };
  return { start: false, finish: false, nextIndex: 0 };
}

export function ghostSampleDue(lastSampleMs, nowMs, hz) {
  if (lastSampleMs == null) return true;
  const rate = hz > 0 ? hz : LINE_GHOST_HZ;
  return (nowMs - lastSampleMs) >= (1000 / rate);
}

export function downsampleGhost(samples, max) {
  if (!samples || !samples.length) return [];
  const cap = max > 0 ? max : LINE_GHOST_MAX;
  if (samples.length <= cap) return samples.slice();
  const stride = Math.ceil(samples.length / cap);
  const out = [];
  for (let i = 0; i < samples.length; i += stride) out.push(samples[i]);
  const last = samples[samples.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

// Writes [t,x,y,z,qx,qy,qz,qw] into `out` (reused; no per-call alloc).
export function interpolateGhostPose(samples, elapsed, out) {
  if (!samples || !samples.length) return null;
  const dest = out || [];
  let a = samples[0];
  let b = samples[0];
  if (elapsed <= samples[0][0]) {
    a = b = samples[0];
  } else if (elapsed >= samples[samples.length - 1][0]) {
    a = b = samples[samples.length - 1];
  } else {
    for (let i = 0; i < samples.length - 1; i++) {
      if (samples[i][0] <= elapsed && samples[i + 1][0] >= elapsed) {
        a = samples[i];
        b = samples[i + 1];
        break;
      }
    }
  }
  const span = b[0] - a[0];
  const f = span > 0 ? (elapsed - a[0]) / span : 0;
  dest[0] = elapsed;
  dest[1] = a[1] + (b[1] - a[1]) * f;
  dest[2] = a[2] + (b[2] - a[2]) * f;
  dest[3] = a[3] + (b[3] - a[3]) * f;
  dest[4] = a[4] + (b[4] - a[4]) * f;
  dest[5] = a[5] + (b[5] - a[5]) * f;
  dest[6] = a[6] + (b[6] - a[6]) * f;
  dest[7] = a[7] + (b[7] - a[7]) * f;
  const n = Math.hypot(dest[4], dest[5], dest[6], dest[7]) || 1;
  dest[4] /= n;
  dest[5] /= n;
  dest[6] /= n;
  dest[7] /= n;
  return dest;
}

export function lineDeltaMs(liveMs, pbMs) {
  if (!pbMs || !Number.isFinite(pbMs) || pbMs <= 0) return null;
  if (!Number.isFinite(liveMs)) return null;
  return liveMs - pbMs;
}

export function fmtSignedDelta(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--';
  const sign = ms > 0 ? '+' : (ms < 0 ? '-' : '');
  const abs = Math.abs(ms);
  const s = Math.floor(abs / 1000);
  const h = Math.floor((abs % 1000) / 10);
  return sign + s + '.' + String(h).padStart(2, '0');
}

export function visibleSplits(splits, max) {
  const list = splits || [];
  if (!(max > 0) || list.length <= max) return list;
  return list.slice(list.length - max);
}

export function sharePayload(track) {
  const t = normalizeTrack(track);
  return {
    v: 1,
    id: t.id,
    n: t.name,
    m: t.map,
    g: t.gates.map((g) => [g.x, g.y, g.z, g.ry, g.size, g.solid ? 1 : 0]),
    f: t.flags.map((f) => [f.x, f.y, f.z, f.ry]),
  };
}

export function fromSharePayload(p) {
  if (!p || p.v !== 1 || !Array.isArray(p.g) || p.g.length < 2) throw new Error('BAD TRACK CODE');
  return normalizeTrack({
    id: p.id || 'custom',
    name: p.n || 'Custom',
    map: p.m || 'city',
    gates: p.g.map((g) => ({
      x: g[0], y: g[1], z: g[2], ry: g[3], size: g[4], solid: !!g[5],
    })),
    flags: Array.isArray(p.f) ? p.f.map((f) => ({ x: f[0], y: f[1], z: f[2], ry: f[3] })) : [],
  });
}

function b64utf8(str) {
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(str)));
  }
  return Buffer.from(str, 'utf8').toString('base64');
}

function utf8b64(b64) {
  const clean = String(b64).replace(/\s+/g, '');
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(clean)));
  }
  return Buffer.from(clean, 'base64').toString('utf8');
}

export function encodeShare(track) {
  return SHARE_PREFIX + b64utf8(JSON.stringify(sharePayload(track)));
}

export function decodeShare(code) {
  const s = String(code || '').trim();
  if (!s) throw new Error('PASTE A TRACK CODE FIRST');
  if (s[0] === '{' ) return fromSharePayload(JSON.parse(s));
  const body = s.indexOf(SHARE_PREFIX) === 0 ? s.slice(SHARE_PREFIX.length) : s;
  return fromSharePayload(JSON.parse(utf8b64(body)));
}

// ---------- A shared track as a link ----------
// The builder's share code (encodeShare) in a link to the page:
// sim.html?map=<map>#trk=<QM2 code>. The code rides in the fragment, which
// never reaches a server. Standard base64 is legal there as it is; a reader
// takes it whole, and percent-decodes it in case a chat app encoded it.
export const TRACK_PARAM = 'trk';

// origin + path is the sim page. dev: the map is closed without ?dev=1.
export function trackLink({ origin, path, map, dev, code } = {}) {
  const q = [];
  if (map) q.push('map=' + encodeURIComponent(map));
  if (dev) q.push('dev=1');
  return String(origin || '') + String(path || '/sim.html') + (q.length ? '?' + q.join('&') : '') +
    '#' + TRACK_PARAM + '=' + String(code || '');
}

// The trk= code in a location's fragment ('' for an empty one: a bad code),
// or null when there is none. Also null when the fragment carries a line
// (#line=): a line link wins and its trk is ignored.
export function trackCodeFromHash(hash) {
  const h = String(hash || '').replace(/^#/, '');
  let code = null;
  for (const part of h.split('&')) {
    const eq = part.indexOf('=');
    const name = eq < 0 ? part : part.slice(0, eq);
    if (name === 'line') return null;
    if (name === TRACK_PARAM && code === null) {
      let v = eq < 0 ? '' : part.slice(eq + 1);
      try { v = decodeURIComponent(v); } catch (e) { /* as it is */ }
      code = v;
    }
  }
  return code;
}

// A builder id ('custom-' + its time) is kept. Any other id a link carries
// (a built-in course's, a daily's, a weekly's) would fly that course and its
// boards instead of these gates: it becomes custom-shared- and a hash of the
// gates, the same for the same track every time it is opened.
const LINK_ID_RE = /^custom-[A-Za-z0-9_-]{1,40}$/;
function gatesHash(t) {
  let h = 0x811c9dc5;
  const s = JSON.stringify([t.map, t.gates.map((g) => [g.x, g.y, g.z, g.ry, g.size, g.solid])]);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

// A track link's code as a track to fly this session: decodeShare, then a
// safe id (LINK_ID_RE) and a name with no control characters. Throws 'BAD
// TRACK CODE' on any code decodeShare refuses.
export function trackFromLinkCode(code) {
  let t;
  try { t = decodeShare(code); } catch (e) { throw new Error('BAD TRACK CODE'); }
  if (!LINK_ID_RE.test(t.id)) t.id = 'custom-shared-' + gatesHash(t);
  t.legacyId = null;
  t.name = String(t.name).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim() || 'Custom';
  return t;
}

export function loadCustomTracks(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_TRACKS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.map((t, i) => normalizeTrack(t, 'custom-' + i));
  } catch (e) {
    return [];
  }
}

export function saveCustomTracks(list, storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  const payload = (list || []).map((t) => {
    const n = normalizeTrack(t);
    return {
      id: n.id, map: n.map, name: n.name, class: n.class,
      gates: n.gates.map(({ x, y, z, ry, size, solid }) => ({ x, y, z, ry, size, solid })),
      flags: n.flags,
    };
  });
  store.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(payload));
  return true;
}

// Whether the pilot has a saved selection on a known map (saveSelected).
// loadSelected answers the Rig when there is none, so the class default
// (classDefaultMap) asks this first: no saved map, the class's map.
export function hasSelected(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    const raw = store.getItem(SELECTED_TRACK_KEY);
    if (!raw) return false;
    const o = JSON.parse(raw);
    return !!(o && knownMapId(o.map));
  } catch (e) {
    return false;
  }
}

export function loadSelected(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return persistableSelection(null);
  try {
    const raw = store.getItem(SELECTED_TRACK_KEY);
    if (!raw) return persistableSelection(null);
    const o = JSON.parse(raw);
    return persistableSelection({
      map: o.map,
      track: o.track,
      mode: o.mode,
    });
  } catch (e) {
    return persistableSelection(null);
  }
}

export function saveSelected(sel, storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return persistableSelection(sel);
  const out = persistableSelection(sel);
  store.setItem(SELECTED_TRACK_KEY, JSON.stringify(out));
  return out;
}

function catmull(P, i, t) {
  const n = P.length;
  const p0 = P[(i - 1 + n) % n], p1 = P[i % n], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

function quatMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function axisQ(axis, ang) {
  const s = Math.sin(ang / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(ang / 2)];
}

function heading(v) {
  return Math.atan2(-v.x, -v.z);
}

function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
function mul(a, k) { return { x: a.x * k, y: a.y * k, z: a.z * k }; }
function norm(a) { return Math.hypot(a.x, a.y, a.z); }

export function makePaceGhost(gates, opts) {
  const o = opts || {};
  const speed = o.speed || 8;
  const hz = o.hz || 8;
  const laps = o.laps || 3;
  const P = gates.map((g) => ({ x: g.x, y: g.y, z: g.z }));
  const n = P.length;
  const pts = [];
  const totalSegs = laps * n - 1;
  for (let s = 0; s < totalSegs; s++) {
    for (let k = 0; k < 40; k++) pts.push(catmull(P, s % n, k / 40));
  }
  pts.push({ x: P[totalSegs % n].x, y: P[totalSegs % n].y, z: P[totalSegs % n].z });
  const d = [];
  for (let i = 0; i < pts.length - 1; i++) d.push(norm(sub(pts[i + 1], pts[i])));
  const cum = [0];
  for (const x of d) cum.push(cum[cum.length - 1] + x);
  const L = cum[cum.length - 1];
  const T = L / speed;
  const samples = [];
  let idx = 0;
  const G = 9.81;
  for (let t = 0; t <= T + 1e-9; t += 1 / hz) {
    const s = Math.min(t * speed, L);
    while (idx < d.length - 1 && cum[idx + 1] < s) idx++;
    const f = d[idx] > 0 ? (s - cum[idx]) / d[idx] : 0;
    const p = add(pts[idx], mul(sub(pts[idx + 1], pts[idx]), f));
    let v = sub(pts[Math.min(idx + 3, pts.length - 1)], pts[Math.max(idx - 3, 0)]);
    if (Math.abs(v.x) + Math.abs(v.z) < 1e-6) v = { x: 0, y: 0, z: -1 };
    const yaw = heading(v);
    const pa = pts[Math.max(idx - 8, 0)];
    const pb = pts[Math.min(idx + 8, pts.length - 1)];
    const ha = heading(sub(pts[idx], pa));
    const hb = heading(sub(pb, pts[idx]));
    let dyaw = (hb - ha + Math.PI) % (Math.PI * 2) - Math.PI;
    const arc = norm(sub(pb, pa));
    const omega = arc > 0 ? dyaw / (arc / speed) : 0;
    const bank = Math.max(-1.1, Math.min(1.1, Math.atan(omega * speed / G)));
    const pitch = -0.35 - 0.1 * Math.abs(bank);
    const q = quatMul(axisQ([0, 1, 0], yaw), quatMul(axisQ([0, 0, 1], bank), axisQ([1, 0, 0], pitch)));
    const r2 = (x) => Math.round(x * 100) / 100;
    const r3 = (x) => Math.round(x * 1000) / 1000;
    samples.push([Math.round(t * 1000), r2(p.x), r2(p.y), r2(p.z), r3(q[0]), r3(q[1]), r3(q[2]), r3(q[3])]);
  }
  return {
    v: 1,
    phys: o.phys != null ? o.phys : 9, // sim-whoop.js PHYSICS_VER (this file has no imports); playback is still kinematic v:1
    track: o.track != null ? o.track : 0,
    name: o.name || 'PACE BOT',
    lapTime: Math.round(T * 1000),
    samples,
  };
}

export function ghostPayloadError(p, expectTrack) {
  if (!p || p.v !== 1 || !Array.isArray(p.samples) || p.samples.length < 2) return 'BAD GHOST CODE';
  const okLegacy = p.track === 0 || p.track === 1;
  const okNew = typeof p.track === 'string' && p.track.length > 0 && p.track.length < 48;
  if (!okLegacy && !okNew) return 'BAD GHOST TRACK';
  if (expectTrack !== null && expectTrack !== undefined) {
    const a = legacyIndex(p.track);
    const b = legacyIndex(expectTrack);
    const match = a !== null && b !== null ? a === b : String(p.track) === String(expectTrack);
    if (!match) return 'GHOST IS FOR TRACK ' + String(p.track) + ' — SWITCH TRACKS TO RACE IT';
  }
  let lastT = -1;
  for (const s of p.samples) {
    if (!Array.isArray(s) || s.length < 8 || s.some((n) => typeof n !== 'number' || !isFinite(n))) return 'BAD GHOST DATA';
    if (!(s[0] >= 0 && s[0] < 6e5 && s[0] >= lastT)) return 'BAD GHOST TIMESTAMPS';
    if (Math.abs(s[1]) > 3000 || Math.abs(s[3]) > 3000 || s[2] < -50 || s[2] > 1200) return 'GHOST OUT OF BOUNDS';
    lastT = s[0];
  }
  return null;
}

export const BUILTIN_TRACK_FILES = [
  { id: 'rig-loop', file: 'tracks/rig-loop.json', map: 'rig', name: 'Rig Loop' },
  { id: 'rig-sprint', file: 'tracks/rig-sprint.json', map: 'rig', name: 'Rig Sprint' },
  { id: 'house-loop', file: 'tracks/house-loop.json', map: 'house', name: 'House Loop' },
  { id: 'house-sprint', file: 'tracks/house-sprint.json', map: 'house', name: 'House Sprint' },
  { id: 'house-backyard-lap', file: 'tracks/house-backyard-lap.json', map: 'house', name: 'Backyard Lap' },
  { id: 'depot-loop', file: 'tracks/depot-loop.json', map: 'depot', name: 'Warehouse Loop' },
  { id: 'depot-sprint', file: 'tracks/depot-sprint.json', map: 'depot', name: 'Warehouse Sprint' },
  { id: 'bando-loop-v2', file: 'tracks/bando-loop-v2.json', map: 'bando', name: 'Bando Loop' },
  // The Playground's (tools/build_playground_tracks.mjs): boards for the 65
  // and 75 only (sim-retention.js boardClassesFor).
  { id: 'playground-loop', file: 'tracks/playground-loop.json', map: 'playground', name: 'Playground Loop' },
  { id: 'playground-sprint', file: 'tracks/playground-sprint.json', map: 'playground', name: 'Playground Sprint' },
  { id: 'city-loop', file: 'tracks/city-loop.json', legacyId: 0, map: 'city', name: 'City Loop' },
  { id: 'city-zigzag', file: 'tracks/city-zigzag.json', legacyId: 1, map: 'city', name: 'Mesa Zigzag' },
  { id: 'city-inside', file: 'tracks/city-inside.json', map: 'city', name: 'Interior Run' },
  { id: 'city-spins', file: 'tracks/city-spins.json', map: 'city', name: 'Spin Grove' },
  { id: 'living-sofa', file: 'tracks/living-sofa.json', map: 'living', name: 'Sofa Slalom' },
  { id: 'living-circuit', file: 'tracks/living-circuit.json', map: 'living', name: 'Living Circuit' },
  { id: 'living-under', file: 'tracks/living-under.json', map: 'living', name: 'Table Dive' },
  { id: 'living-rafters', file: 'tracks/living-rafters.json', map: 'living', name: 'Ceiling Run' },
  { id: 'garage-bench', file: 'tracks/garage-bench.json', map: 'garage', name: 'Workbench' },
  { id: 'garage-rafters', file: 'tracks/garage-rafters.json', map: 'garage', name: 'Rafters' },
  { id: 'garage-shelf', file: 'tracks/garage-shelf.json', map: 'garage', name: 'Shelf Thread' },
  { id: 'garage-orbit', file: 'tracks/garage-orbit.json', map: 'garage', name: 'Car Orbit' },
  { id: 'garage-door', file: 'tracks/garage-door.json', map: 'garage', name: 'Door Dive' },
  { id: 'warehouse-aisle', file: 'tracks/warehouse-aisle.json', map: 'warehouse', name: 'Aisle Run' },
  { id: 'warehouse-catwalk', file: 'tracks/warehouse-catwalk.json', map: 'warehouse', name: 'Catwalk' },
  { id: 'warehouse-racks', file: 'tracks/warehouse-racks.json', map: 'warehouse', name: 'Rack Weave' },
  { id: 'warehouse-rafters', file: 'tracks/warehouse-rafters.json', map: 'warehouse', name: 'Truss Run' },
  { id: 'backyard-gate', file: 'tracks/backyard-gate.json', map: 'backyard', name: 'PVC Gate Loop' },
  { id: 'backyard-pool', file: 'tracks/backyard-pool.json', map: 'backyard', name: 'Pool Skim' },
  { id: 'backyard-alley', file: 'tracks/backyard-alley.json', map: 'backyard', name: 'Side Alley Dive' },
  { id: 'backyard-spin', file: 'tracks/backyard-spin.json', map: 'backyard', name: 'Tree Spin' },
  { id: 'office-cubicles', file: 'tracks/office-cubicles.json', map: 'office', name: 'Cubicle Weave' },
  { id: 'office-hallway', file: 'tracks/office-hallway.json', map: 'office', name: 'Hallway Run' },
  { id: 'office-desks', file: 'tracks/office-desks.json', map: 'office', name: 'Desk Hop' },
  { id: 'office-under', file: 'tracks/office-under.json', map: 'office', name: 'Desk Dive' },
  { id: 'office-rafters', file: 'tracks/office-rafters.json', map: 'office', name: 'Ceiling Run' },
  { id: 'gym-court', file: 'tracks/gym-court.json', map: 'gym', name: 'Court Loop' },
  { id: 'gym-bleachers', file: 'tracks/gym-bleachers.json', map: 'gym', name: 'Bleacher Climb' },
  { id: 'gym-hoops', file: 'tracks/gym-hoops.json', map: 'gym', name: 'Hoop Dive' },
  { id: 'gym-under', file: 'tracks/gym-under.json', map: 'gym', name: 'Bench Dive' },
  { id: 'gym-rafters', file: 'tracks/gym-rafters.json', map: 'gym', name: 'Truss Run' },
  { id: 'trainer-figure8', file: 'tracks/trainer-figure8.json', map: 'trainer', name: 'Figure 8' },
  { id: 'trainer-slalom', file: 'tracks/trainer-slalom.json', map: 'trainer', name: 'Slalom' },
  { id: 'trainer-hairpin', file: 'tracks/trainer-hairpin.json', map: 'trainer', name: 'Hairpin' },
];

// The sprints: each the first gates of its map's loop (tracks/<id>.json, a
// slice of the loop's own file), from the loop's own pad. Listed after their
// loops above, so a map's first track (firstTrackForMap, setMap's default) is
// still its loop; the Tracks picker shows each above its loop. The race
// offer and T fly a map's sprint (sprintForMap; a map with none, its loop),
// and a sprint's result offers its loop (sprintLoopOf).
export const BUILTIN_SPRINTS = Object.freeze([
  Object.freeze({ id: 'rig-sprint', map: 'rig', loop: 'rig-loop' }),
  Object.freeze({ id: 'house-sprint', map: 'house', loop: 'house-loop' }),
  Object.freeze({ id: 'depot-sprint', map: 'depot', loop: 'depot-loop' }),
  Object.freeze({ id: 'playground-sprint', map: 'playground', loop: 'playground-loop' }),
]);

export function sprintForMap(mapId) {
  const s = BUILTIN_SPRINTS.find((x) => x.map === mapId);
  return s ? s.id : null;
}

export function sprintLoopOf(id) {
  const s = BUILTIN_SPRINTS.find((x) => x.id === String(id));
  return s ? s.loop : null;
}

export function isSprintTrackId(id) {
  return sprintLoopOf(id) !== null;
}

export function hostedGhostUrl(id) {
  const legacy = legacyIndex(id);
  if (legacy !== null) return 'ghosts/track_' + legacy + '.json';
  return 'ghosts/' + id + '.json';
}

export async function fetchBuiltinTracks(fetchFn) {
  const f = fetchFn || fetch;
  return Promise.all(BUILTIN_TRACK_FILES.map(async (meta) => {
    try {
      const r = await f(meta.file);
      if (!r.ok) throw new Error('missing');
      const json = await r.json();
      const t = normalizeTrack(json, meta.id);
      if (meta.legacyId != null) {
        const frozen = cityTrackJson(meta.legacyId);
        if (!tracksEqualLayout(t, frozen)) {
          throw new Error('CITY LAYOUT DRIFT ' + meta.id);
        }
        t.legacyId = meta.legacyId;
      }
      return t;
    } catch (e) {
      if (meta.legacyId != null) return normalizeTrack(cityTrackJson(meta.legacyId));
      throw e;
    }
  }));
}
