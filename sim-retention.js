// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim W5 — Retention: daily whoop, weekly boards, ghost duels, skins.
// Nothing here is copied from WebFPV (GPL).
// New localStorage keys: quadmathSimDaily, quadmathSimBoard, quadmathSimSkin,
// quadmathSimPilotToken, quadmathSimCanopy, quadmathSimWhoopKit,
// quadmathSimDailyLine. Optional:
// quadmathSimLeaderboardUrl (online boards).
// Do not write old ryfly* keys.
// This file has no sim-*.js imports so the Cloudflare Worker can bundle it.

export const DAILY_KEY = 'quadmathSimDaily';
export const DAILY_LINE_KEY = 'quadmathSimDailyLine';
export const BOARD_KEY = 'quadmathSimBoard';
export const SKIN_KEY = 'quadmathSimSkin';
export const CANOPY_KEY = 'quadmathSimCanopy';
export const WHOOP_KIT_KEY = 'quadmathSimWhoopKit';
export const WHOOP_KIT_VER = 1;
export const LEADERBOARD_URL_KEY = 'quadmathSimLeaderboardUrl';
export const PILOT_TOKEN_KEY = 'quadmathSimPilotToken';
export const SHARE_PREFIX = 'QM2.';
export const DUEL_KIND = 'duel';
export const WS_PER_METRE = 3.5;
export const RUN_LAPS = 3;
export const LEADERBOARD_URL = 'https://sim-leaderboard.ryan-roths.workers.dev';
export const CLASS_IDS = Object.freeze([65, 75, 85]);
export const CLASS_MAX_SPEED = Object.freeze({ 65: 48, 75: 58, 85: 72 });
// The maps flown on the Betaflight core only, by its classes (sim.html
// mapRefusal: the 85, ?core=js and a failed Betaflight load are refused
// there). Their built-in tracks have boards for those classes only.
export const BF_ONLY_MAPS = Object.freeze(['playground']);
export const BF_CORE_CLASSES = Object.freeze([65, 75]);
export function boardClassesFor(map) { return BF_ONLY_MAPS.includes(map) ? BF_CORE_CLASSES : CLASS_IDS; }
export const MISS_PENALTY_MS = 2000;
// sim-whoop.js PHYSICS_VER, here for the Worker (it bundles this file, not
// sim-whoop.js). Submitted ghosts must carry it, and every board is kept per
// version (boardKeyFor online, boardStoreKey local), so a bump starts the
// boards clean. See that file for history.
export const PHYS_VER = 9;
export const DAILY_GEN = 2;
export const PILOT_NAME_MAX = 16;
export const GATE_SIZE_MIN = 0.28 * WS_PER_METRE;
export const GATE_SIZE_MAX = 0.40 * WS_PER_METRE;
export const LAP_PACE_MS = 2.6;
export const WEEK_GRACE_MS = 36 * 60 * 60 * 1000;
export const DEFAULT_ALLOWED_ORIGIN = 'https://quadmath.com';
export const DAILY_LINE_MIN_MS = 2500;
export const DAILY_LINE_MAX_MS = 180000;
export const DAILY_LINE_GHOST_MAX = 480;
export const DAILY_LINE_STRICT_MISS_MS = 3000;
// A weekly submit: the page sends its ghost at up to this many samples (15 Hz
// for 100 s before it is strided), and the Worker takes no more than
// WEEKLY_GHOST_MAX_SAMPLES.
export const WEEKLY_SUBMIT_GHOST_MAX = 1500;
export const WEEKLY_GHOST_MAX_SAMPLES = 1600;
// A built-in board's run: 15 Hz for its whole length (up to 180 s), and its
// steps no sparser than BUILTIN_STEP_MEDIAN_MS at the median: the force check
// (flightSpikes) can't see a turn spread over long steps.
export const BUILTIN_GHOST_MAX_SAMPLES = 2800;
export const BUILTIN_STEP_MEDIAN_MS = 80;
// A line run's time against its ghost: ghost time from the gate-0 sample to
// the finish sample, plus whole miss penalties, within this many ms.
export const LINE_TIME_TOL_MS = 150;
// The leaderboard Worker's posts per IP per UTC hour: score submits (weekly,
// Daily Line, builder and built-in boards) share one budget, SHARE
// (/api/line) has its own, so sharing runs never uses up the boards' and the
// other way round.
export const RATE_SCORE_MAX = 30;
export const RATE_SHARE_MAX = 12;

// ---- Anonymous daily flight counts (sim.html countNote, the Worker's POST
// /api/count): how far visitors get, as daily totals and nothing else. A page
// load sends each event at most once (flags in memory only: nothing stored on
// the device), and a ping carries only the event, the class, the core and the
// input. The Worker keeps the UTC day's total per event, class, core and
// input; no address, no agent, no time finer than the day.
//   ready   loaded and flyable (the class's core flying: Betaflight once it
//           has taken over, the js core for the 85 or ?core=js). Its input
//           is the input at load: a browser lists a controller only once a
//           stick or button moves, so controller pilots read keyboard (or
//           touch) here; read the input from arm on.
//   touched the first trusted gesture (a pointer, a touch, a key) or the
//           first controller seen; one before ready is sent just after it
//   kbd    a first visit chose the keyboard (the first-run prompt's Fly
//           with keyboard); a choice made before ready is sent just after it
//   arm     the first arm
//   flew30  30 s of sim time armed and in the air (COUNT_FLEW_MS): the
//           core's airborne flag and clear of the ground (sim.html inTheAir)
//   pack2   a fresh pack after an arm (a second pack started)
//   race    a race started: gate 0 of any race passed (sim.html startRun)
//   lap     the first timed lap finished (a loop's lap, a line's finish)
//   name    a board took a run under the pilot's name (claiming it)
// The freestyle run's (sim-tricks.js RUN_S), each with the run's map (map:
// one of COUNT_MAPS), kept in the Worker as event.map ('fsrun.depot'), so the
// counts table needs no new column:
//   fsrun   a run flown to its time (60 s)
//   fsbronze, fssilver, fsgold  a run that scored that medal's line or more
//   fsname  a freestyle board took a run under the pilot's name
export const COUNT_EVENTS = Object.freeze([
  'ready', 'touched', 'kbd', 'arm', 'flew30', 'pack2', 'race', 'lap', 'name',
  'fsrun', 'fsbronze', 'fssilver', 'fsgold', 'fsname',
]);
export const COUNT_FS_EVENTS = Object.freeze(['fsrun', 'fsbronze', 'fssilver', 'fsgold', 'fsname']);
export const COUNT_MAPS = Object.freeze(['rig', 'house', 'depot', 'bando', 'playground']);
export const COUNT_CLASSES = Object.freeze([65, 75, 85]);
export const COUNT_CORES = Object.freeze(['bf', 'js']);
export const COUNT_INPUTS = Object.freeze(['radio', 'gamepad', 'keyboard', 'touch']);
// The device, by the screen's smallest side and the pointer (never the
// agent string), on the funnel's first four events only (COUNT_DEVICE_EVENTS).
// The Worker keeps it in the event column after a colon, 'arm:phone', so
// counts needs no new column; a ping without one (a page from before it) is
// kept as the event alone, 'arm'.
export const COUNT_DEVICES = Object.freeze(['phone', 'tablet', 'desktop']);
export const COUNT_DEVICE_EVENTS = Object.freeze(['ready', 'touched', 'arm', 'flew30']);
export const COUNT_FLEW_MS = 30000;
// A ping is about 75 bytes; anything past this is not one.
export const COUNT_BODY_MAX = 256;
// Pings per client per UTC hour, counted in the Worker's memory
// (countAllowed), never in D1: three full funnels of fourteen.
export const RATE_COUNT_MAX = 42;
const COUNT_KEYS = Object.freeze(['event', 'class', 'core', 'input']);
const COUNT_FS_KEYS = Object.freeze(['event', 'class', 'core', 'input', 'map']);
const COUNT_DEVICE_KEYS = Object.freeze(['event', 'class', 'core', 'input', 'device']);

// A ping as the Worker takes it: exactly { event, class, core, input }; map
// with a freestyle event (COUNT_FS_EVENTS) and only then; device, if at all,
// only with a funnel event (COUNT_DEVICE_EVENTS); each one of its allowed
// values (class a number); anything else is refused. key: the event as the
// counts table keeps it (event.map for a freestyle one, event:device with a
// device).
export function normalizeCountPing(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, reason: 'BAD PING' };
  const keys = Object.keys(body);
  const fs = typeof body.event === 'string' && COUNT_FS_EVENTS.includes(body.event);
  const dev = !fs && keys.includes('device') && typeof body.event === 'string' && COUNT_DEVICE_EVENTS.includes(body.event);
  const want = fs ? COUNT_FS_KEYS : dev ? COUNT_DEVICE_KEYS : COUNT_KEYS;
  if (keys.length !== want.length || !want.every((k) => keys.includes(k))) return { ok: false, reason: 'BAD PING' };
  if (typeof body.event !== 'string' || !COUNT_EVENTS.includes(body.event)) return { ok: false, reason: 'BAD EVENT' };
  if (!Number.isInteger(body.class) || !COUNT_CLASSES.includes(body.class)) return { ok: false, reason: 'BAD CLASS' };
  if (typeof body.core !== 'string' || !COUNT_CORES.includes(body.core)) return { ok: false, reason: 'BAD CORE' };
  if (typeof body.input !== 'string' || !COUNT_INPUTS.includes(body.input)) return { ok: false, reason: 'BAD INPUT' };
  if (fs && (typeof body.map !== 'string' || !COUNT_MAPS.includes(body.map))) return { ok: false, reason: 'BAD MAP' };
  if (dev && (typeof body.device !== 'string' || !COUNT_DEVICES.includes(body.device))) return { ok: false, reason: 'BAD DEVICE' };
  const ping = { ok: true, event: body.event, class: body.class, core: body.core, input: body.input };
  if (fs) ping.map = body.map;
  if (dev) ping.device = body.device;
  ping.key = fs ? body.event + '.' + body.map : dev ? body.event + ':' + body.device : body.event;
  return ping;
}

// Why this page load sends no counts, or '' to send: Global Privacy Control
// on (gpc: navigator.globalPrivacyControl), Do Not Track on (dnt:
// navigator.doNotTrack or window.doNotTrack), a local page (loc: localhost,
// *.localhost, 127.x.x.x, 0.0.0.0, ::1, or no host: a file), ?dev=1, or a
// the owner's own browser (owner: countOwnerOff), or a test's pilot
// (testPilot: sim.html _sim.setTestPilot has flown in this page).
// isLocalHost is not enough here: it reads ::1 as its first : field.
export function countPingsOff({ gpc, dnt, loc, owner, testPilot } = {}) {
  if (gpc === true) return 'gpc';
  if (dnt === '1' || dnt === 1 || dnt === 'yes' || dnt === true) return 'dnt';
  const host = String((loc && loc.hostname) || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host) || host === '0.0.0.0' || host === '::1') return 'local';
  try {
    if (new URLSearchParams(String((loc && loc.search) || '')).get('dev') === '1') return 'dev';
  } catch (e) { return 'local'; }
  if (owner) return 'owner';
  if (testPilot) return 'test';
  return '';
}

// The owner's opt-out, for the browsers the site's owner flies on: a load
// with ?nocount=1 puts COUNT_OWNER_KEY in that browser's storage, and from
// then on its loads send no counts ('owner'); ?nocount=0 takes it out. Only
// that key, only on a ?nocount load is it written; a visitor never has it.
// storage: localStorage (or a stand-in); search: location.search. true: off.
export const COUNT_OWNER_KEY = 'quadmathNoCount';
export function countOwnerOff(storage, search) {
  let q = null;
  try { q = new URLSearchParams(String(search || '')).get('nocount'); } catch (e) { /* none */ }
  try {
    if (q === '1') storage.setItem(COUNT_OWNER_KEY, '1');
    else if (q === '0') storage.removeItem(COUNT_OWNER_KEY);
    return storage.getItem(COUNT_OWNER_KEY) === '1';
  } catch (e) {
    return q === '1';
  }
}

// A page load's pings: note(event, ctx) sends the event once (send(body)),
// unless off() gives a reason not to; ctx is { class, core, input }, or a
// function giving it, read only once the event is due. Every event but
// ready waits for ready, and pack2 for an arm, so a day's funnel only
// narrows. true when this call sent it.
export function createCountPings({ send, off } = {}) {
  const sent = new Set();
  return {
    has: (event) => sent.has(event),
    sent: () => [...sent],
    note(event, ctx) {
      if (sent.has(event) || !COUNT_EVENTS.includes(event)) return false;
      if (event !== 'ready' && !sent.has('ready')) return false;
      if (event === 'pack2' && !sent.has('arm')) return false;
      if (off && off()) return false;
      const c = (typeof ctx === 'function' ? ctx() : ctx) || {};
      const fs = COUNT_FS_EVENTS.includes(event);
      const body = { event, class: c.class, core: c.core, input: c.input };
      if (fs) body.map = c.map;
      const ping = normalizeCountPing(body);
      if (!ping.ok) return false;
      sent.add(event);
      const out = { event: ping.event, class: ping.class, core: ping.core, input: ping.input };
      if (fs) out.map = ping.map;
      try { if (send) send(out); } catch (e) { /* never in the pilot's way */ }
      return true;
    },
  };
}
// A line run's sweep: the most a step may miss a gate by and still pass it,
// and the longest step between samples (the page samples every 67 ms; a
// hitched frame is longer).
export const LINE_SWEEP_SLACK_MAX = 0.6;
// A square gate's opening, as the Worker counts it: less the smallest class's
// half-width (sim-tracks.js QUAD_HALF_WIDTH_M 65, 0.0506 m), world units, so
// no class's pass the page counts falls outside it.
export const LINE_SQUARE_HW = 0.0506 * 3.5;
export const LINE_MAX_GAP_MS = 500;
// A line run's flight, as a whoop flies it: the force on it (its
// acceleration less gravity) at most FLIGHT_FORCE_MARGIN x (its thrust's,
// FLIGHT_THRUST_MS2, from vendor/sim-core/airframes: the Air65 57 m/s^2, the
// Fractal75 50; the 85 as the 65) plus drag's at that speed (FLIGHT_DRAG_K
// v^2), on steps of 30 ms or more. A few steps over it are bumps (a wall, a
// gate's frame): flightSpikesMax of them. A ghost drawn gate to gate in
// straight lines turns at every gate faster than any whoop can; a smooth
// path at the speed cap is not caught. Checked on the built-in boards only
// (normalizeBuiltinSubmit).
export const FLIGHT_THRUST_MS2 = Object.freeze({ 65: 57, 75: 50, 85: 57 });
export const FLIGHT_FORCE_MARGIN = 1.3;
export const FLIGHT_DRAG_K = 0.25;
export function flightSpikesMax(gateCount) {
  return 3 + Math.floor((gateCount | 0) / 4);
}
// From RIG_GEN_DAILY_FROM the Daily alternates by UTC day: on the cut-over
// day and every second day after it a Rig course generated from the six Coach
// drills (rigCourseFor), between them the House Loop (the line pool's House
// track, which joins the pool that day). From RIG_GEN_WEEKLY_FROM Boards fly
// a generated Rig course of five drills, seeded by the week. Earlier days and
// weeks keep their courses. Bump both to the next UTC day and week if this
// ships after them: the Worker must be deployed before the first.
export const RIG_GEN_DAILY_FROM = '2026-11-04';
export const RIG_GEN_WEEKLY_FROM = '2026-W46';

// Named #242 line tracks (no city 3-lap). Gate counts pinned to tracks/*.json.
// A track with `from` joins the draw on that UTC day; earlier days draw from
// the pool as it was, so their boards still name the track they were flown on.
export const DAILY_LINE_TRACKS = Object.freeze([
  { id: 'living-sofa', map: 'living', name: 'Sofa Slalom', gates: 8 },
  { id: 'living-circuit', map: 'living', name: 'Living Circuit', gates: 7 },
  { id: 'living-under', map: 'living', name: 'Table Dive', gates: 7 },
  { id: 'living-rafters', map: 'living', name: 'Ceiling Run', gates: 6 },
  { id: 'garage-bench', map: 'garage', name: 'Workbench', gates: 8 },
  { id: 'garage-rafters', map: 'garage', name: 'Rafters', gates: 7 },
  { id: 'garage-shelf', map: 'garage', name: 'Shelf Thread', gates: 7 },
  { id: 'garage-orbit', map: 'garage', name: 'Car Orbit', gates: 8 },
  { id: 'garage-door', map: 'garage', name: 'Door Dive', gates: 8 },
  { id: 'warehouse-aisle', map: 'warehouse', name: 'Aisle Run', gates: 9 },
  { id: 'warehouse-catwalk', map: 'warehouse', name: 'Catwalk', gates: 7 },
  { id: 'warehouse-racks', map: 'warehouse', name: 'Rack Weave', gates: 8 },
  { id: 'warehouse-rafters', map: 'warehouse', name: 'Truss Run', gates: 7 },
  { id: 'backyard-gate', map: 'backyard', name: 'PVC Gate Loop', gates: 8 },
  { id: 'backyard-pool', map: 'backyard', name: 'Pool Skim', gates: 7 },
  { id: 'backyard-alley', map: 'backyard', name: 'Side Alley Dive', gates: 7 },
  { id: 'backyard-spin', map: 'backyard', name: 'Tree Spin', gates: 7 },
  { id: 'office-cubicles', map: 'office', name: 'Cubicle Weave', gates: 8 },
  { id: 'office-hallway', map: 'office', name: 'Hallway Run', gates: 7 },
  { id: 'office-desks', map: 'office', name: 'Desk Hop', gates: 7 },
  { id: 'office-rafters', map: 'office', name: 'Ceiling Run', gates: 6 },
  { id: 'office-under', map: 'office', name: 'Desk Dive', gates: 6 },
  { id: 'gym-court', map: 'gym', name: 'Court Loop', gates: 7 },
  { id: 'gym-bleachers', map: 'gym', name: 'Bleacher Climb', gates: 8 },
  { id: 'gym-hoops', map: 'gym', name: 'Hoop Dive', gates: 9 },
  { id: 'gym-under', map: 'gym', name: 'Bench Dive', gates: 7 },
  { id: 'gym-rafters', map: 'gym', name: 'Truss Run', gates: 6 },
  { id: 'trainer-figure8', map: 'trainer', name: 'Figure 8', gates: 7 },
  { id: 'trainer-slalom', map: 'trainer', name: 'Slalom', gates: 7 },
  { id: 'trainer-hairpin', map: 'trainer', name: 'Hairpin', gates: 7 },
  { id: 'city-inside', map: 'city', name: 'Interior Run', gates: 8 },
  { id: 'city-spins', map: 'city', name: 'Spin Grove', gates: 7 },
  { id: 'rig-loop', map: 'rig', name: 'Rig Loop', gates: 17, from: '2026-10-30' },
  { id: 'house-loop', map: 'house', name: 'House Loop', gates: 20, from: RIG_GEN_DAILY_FROM },
]);

// Daily from RIG_DAILY_FROM and Boards from RIG_WEEKLY_FROM (the Monday after
// it) fly the Rig's named tracks: the line pool's Rig tracks, drawn by their
// `from` day, with their gates copied here so the Worker, which bundles this
// file, holds the same course (tests pin them to tracks/*.json). Earlier days
// and weeks keep their generated courses, so their boards keep their track.
export const RIG_DAILY_FROM = '2026-10-30';
export const RIG_WEEKLY_FROM = '2026-W45';
export const RIG_LINE_GATES = Object.freeze({
  'rig-loop': Object.freeze({
    start: { x: -21.35, y: 1.225, z: -19.6 },
    gates: [
      { x: -15.225, y: 4.2, z: -19.6, ry: 1.5708, size: 1.925, solid: false },
      { x: 15.225, y: 4.2, z: -19.6, ry: 1.5708, size: 1.925, solid: false },
      { x: 26.25, y: 4.2, z: -19.6, ry: 1.1473, size: 1.75, solid: false },
      { x: 31.5, y: 4.2, z: -13.65, ry: 0.3611, size: 1.575, solid: false },
      { x: 31.5, y: 4.2, z: -4.9, ry: 0, size: 1.4, solid: false },
      { x: 31.5, y: 4.2, z: 4.9, ry: 0, size: 1.4, solid: false },
      { x: 31.5, y: 4.2, z: 13.65, ry: -0.3772, size: 1.575, solid: false },
      { x: 25.9, y: 4.2, z: 19.6, ry: -1.1634, size: 1.575, solid: false },
      { x: 15.4, y: 4.2, z: 19.6, ry: -1.5708, size: 1.05, solid: false },
      { x: -1.05, y: 4.2, z: 19.6, ry: -1.5708, size: 1.05, solid: false },
      { x: -6.475, y: 4.2, z: 19.6, ry: -1.5967, size: 1.575, solid: false },
      { x: -24.85, y: 15.05, z: 18.55, ry: -2.0625, size: 1.575, solid: false },
      { x: -31.675, y: 18.9, z: 10.15, ry: -2.811, size: 1.19, solid: false },
      { x: -31.675, y: 18.725, z: 3.5, ry: 3.1416, size: 1.12, solid: false },
      { x: -31.675, y: 12.6, z: -5.6, ry: -3.1416, size: 1.4, solid: false },
      { x: -31.675, y: 6.3, z: -14, ry: 2.7194, size: 1.575, solid: false },
      { x: -26.25, y: 4.2, z: -19.6, ry: 1.9637, size: 1.75, solid: false },
    ],
  }),
});

// The House's named tracks, their gates copied from tracks/*.json as the
// Rig's above (tests pin them).
export const HOUSE_LINE_GATES = Object.freeze({
  'house-loop': Object.freeze({
    start: { x: -14.7, y: 1.225, z: 15.05 },
    gates: [
      { x: -8.75, y: 4.025, z: 15.05, ry: 1.5708, size: 1.575, solid: false },
      { x: -3.15, y: 4.515, z: 5.67, ry: 3.1416, size: 1.05, solid: false },
      { x: 2.45, y: 5.075, z: -3.15, ry: 1.5708, size: 1.4, solid: false },
      { x: 8.05, y: 4.2, z: 7.7, ry: 0, size: 1.4, solid: false },
      { x: 13.825, y: 4.375, z: 13.3, ry: 1.5708, size: 1.4, solid: false },
      { x: 27.0598, y: 2.9872, z: 11.6598, ry: 2.3562, size: 1.4, solid: false },
      { x: 28.7, y: 2.625, z: 5.775, ry: -3.1416, size: 1.155, solid: false },
      { x: 28.7, y: 4.55, z: -4.9, ry: -3.1416, size: 1.155, solid: false },
      { x: 27.0598, y: 4.1045, z: -16.2098, ry: -2.3562, size: 1.4, solid: false },
      { x: 18.55, y: 3.5, z: -17.85, ry: -1.5708, size: 1.575, solid: false },
      { x: 8.575, y: 2.625, z: -17.85, ry: -1.5708, size: 1.155, solid: false },
      { x: -7.875, y: 2.8602, z: -12.075, ry: 0, size: 1.4, solid: false },
      { x: -2.1, y: 3.7625, z: -6.3, ry: 1.5708, size: 1.4, solid: false },
      { x: 3.675, y: 4.6648, z: -12.075, ry: 3.1416, size: 1.4, solid: false },
      { x: -2.1, y: 5.075, z: -17.85, ry: -1.5708, size: 1.4, solid: false },
      { x: -19.6, y: 4.55, z: -17.85, ry: -1.5708, size: 1.4, solid: false },
      { x: -25.725, y: 2.625, z: -10.15, ry: 0, size: 1.4, solid: false },
      { x: -26.6, y: 1.225, z: -1.4037, ry: -0.4111, size: 1.05, solid: false },
      { x: -27.4749, y: 1.9267, z: 6.9925, ry: 0, size: 1.4, solid: false },
      { x: -19.5999, y: 3.85, z: 15.0495, ry: 1.5708, size: 1.155, solid: false },
    ],
  }),
});
const LINE_GATES = Object.freeze({ rig: RIG_LINE_GATES, house: HOUSE_LINE_GATES });

// <rig-daily: node tools/rig_daily.mjs --write; do not edit by hand>
// The six Coach drills as race segments (tools/rig_daily.mjs SEGMENTS), world
// units: each one's start pad (a course starts on its first segment's) and its
// gates (the first its link gate). Every loop of 3 to 5 of them, flown two laps
// by the Coach autopilot on the bf core (sim-core v0.10.0, the Air65 on the
// owner's diff): RIG_LOOP_MS its lap at pace, ms (a loop is its segments in
// order, turned to start on the first in RIG_SEGMENTS; the same lap whichever
// it starts on); RIG_START_MS the most the first lap, from the pad, ran
// longer. A loop that did not fly clean is not here. The Worker bundles this
// file, so it generates the same courses.
export const RIG_SEGMENTS = Object.freeze({
  straight: Object.freeze({
    name: 'Straight',
    start: Object.freeze({ x: -29.4, y: 1.225, z: -19.6 }),
    gates: Object.freeze([
      Object.freeze({ x: -19.6, y: 4.2, z: -19.6, ry: 1.5708, size: 1.75 }),
      Object.freeze({ x: -15.225, y: 4.2, z: -19.6, ry: 1.5708, size: 1.925 }),
      Object.freeze({ x: 21, y: 4.2, z: -19.6, ry: 1.3184, size: 1.925 }),
      Object.freeze({ x: -7, y: 4.2, z: -14, ry: -1.5708, size: 1.925 }),
    ]),
  }),
  crates: Object.freeze({
    name: 'Crates',
    start: Object.freeze({ x: 31.5, y: 1.225, z: -18.55 }),
    gates: Object.freeze([
      Object.freeze({ x: 31.5, y: 3.5, z: -8.75, ry: 0, size: 1.75 }),
      Object.freeze({ x: 31.5, y: 3.5, z: -2.8, ry: 0, size: 1.4 }),
      Object.freeze({ x: 31.5, y: 3.5, z: 0, ry: 0, size: 1.4 }),
      Object.freeze({ x: 31.5, y: 3.5, z: 2.8, ry: 0, size: 1.4 }),
    ]),
  }),
  tunnel: Object.freeze({
    name: 'Tunnel',
    start: Object.freeze({ x: 31.85, y: 1.225, z: 19.6 }),
    gates: Object.freeze([
      Object.freeze({ x: 22.05, y: 4.2, z: 19.6, ry: -1.5708, size: 1.75 }),
      Object.freeze({ x: 14.175, y: 4.2, z: 19.6, ry: -1.5708, size: 1.05 }),
      Object.freeze({ x: 0.175, y: 4.2, z: 19.6, ry: -1.5708, size: 1.05 }),
    ]),
  }),
  tower: Object.freeze({
    name: 'Tower',
    start: Object.freeze({ x: 6.65, y: 1.225, z: 1.4 }),
    gates: Object.freeze([
      Object.freeze({ x: -3.15, y: 2.87, z: 1.4, ry: -1.5708, size: 1.75 }),
      Object.freeze({ x: -10.15, y: 2.87, z: 1.4, ry: -1.3353, size: 1.75 }),
      Object.freeze({ x: -10.15, y: 8.82, z: 5.6, ry: 1.3353, size: 1.75 }),
      Object.freeze({ x: -10.15, y: 14.77, z: 1.4, ry: -1.3353, size: 1.75 }),
      Object.freeze({ x: -10.15, y: 19.425, z: 5.6, ry: 1.3353, size: 1.75 }),
    ]),
  }),
  pipes: Object.freeze({
    name: 'Pipes',
    start: Object.freeze({ x: -16.4482, y: 1.225, z: 22.75 }),
    gates: Object.freeze([
      Object.freeze({ x: -26.6, y: 7.7, z: 22.75, ry: -1.5708, size: 1.75 }),
      Object.freeze({ x: -31.675, y: 19.075, z: 10.5, ry: 3.1416, size: 1.3125 }),
      Object.freeze({ x: -31.675, y: 17.0625, z: 1.4, ry: 3.1416, size: 1.12 }),
      Object.freeze({ x: -31.675, y: 12.6, z: -5.6, ry: 2.8966, size: 1.4 }),
    ]),
  }),
  loft: Object.freeze({
    name: 'Loft',
    start: Object.freeze({ x: -6.9667, y: 1.225, z: -9.975 }),
    gates: Object.freeze([
      Object.freeze({ x: -25.9, y: 11.55, z: -9.975, ry: -1.5708, size: 1.75 }),
      Object.freeze({ x: -31.675, y: 9.625, z: -9.975, ry: -2.1451, size: 1.75 }),
      Object.freeze({ x: -31.675, y: 3.85, z: -15.05, ry: 2.9866, size: 1.75 }),
    ]),
  }),
});
export const RIG_START_MS = 200;
export const RIG_LOOP_MS = Object.freeze({
  'straight>crates>tunnel': 20088, 'straight>crates>tower': 26056,
  'straight>crates>pipes': 24788, 'straight>crates>loft': 21036,
  'straight>tunnel>crates': 26304, 'straight>tunnel>tower': 27348,
  'straight>tunnel>pipes': 22376, 'straight>tunnel>loft': 20032,
  'straight>tower>crates': 27176, 'straight>tower>tunnel': 24920,
  'straight>tower>pipes': 26904, 'straight>tower>loft': 22040,
  'straight>pipes>crates': 27176, 'straight>pipes>tunnel': 25764,
  'straight>pipes>tower': 29056, 'straight>pipes>loft': 20752,
  'straight>loft>crates': 22768, 'straight>loft>tunnel': 22624,
  'straight>loft>tower': 25404, 'straight>loft>pipes': 22880,
  'crates>tunnel>tower': 20820, 'crates>tunnel>pipes': 18936,
  'crates>tunnel>loft': 18084, 'crates>tower>tunnel': 23628,
  'crates>tower>pipes': 26276, 'crates>tower>loft': 22860,
  'crates>pipes>tunnel': 26304, 'crates>pipes>tower': 27144,
  'crates>pipes>loft': 23528, 'crates>loft>tunnel': 25316,
  'crates>loft>tower': 25556, 'crates>loft>pipes': 26232,
  'tunnel>tower>pipes': 27720, 'tunnel>tower>loft': 25500,
  'tunnel>pipes>tower': 24032, 'tunnel>pipes>loft': 22504,
  'tunnel>loft>tower': 23696, 'tunnel>loft>pipes': 25332,
  'tower>pipes>loft': 26388, 'tower>loft>pipes': 27420,
  'straight>crates>tunnel>tower': 31068, 'straight>crates>tunnel>pipes': 25980,
  'straight>crates>tunnel>loft': 23672, 'straight>crates>tower>tunnel': 31404,
  'straight>crates>tower>pipes': 33392, 'straight>crates>tower>loft': 28472,
  'straight>crates>pipes>tunnel': 34152, 'straight>crates>pipes>tower': 37328,
  'straight>crates>pipes>loft': 29124, 'straight>crates>loft>tunnel': 33188,
  'straight>crates>loft>tower': 35828, 'straight>crates>loft>pipes': 33256,
  'straight>tunnel>crates>tower': 34600, 'straight>tunnel>crates>pipes': 33240,
  'straight>tunnel>crates>loft': 29560, 'straight>tunnel>tower>crates': 34976,
  'straight>tunnel>tower>pipes': 34648, 'straight>tunnel>tower>loft': 29816,
  'straight>tunnel>pipes>crates': 33120, 'straight>tunnel>pipes>tower': 35052,
  'straight>tunnel>pipes>loft': 26744, 'straight>tunnel>loft>crates': 32144,
  'straight>tunnel>loft>tower': 34776, 'straight>tunnel>loft>pipes': 32300,
  'straight>tower>crates>tunnel': 29360, 'straight>tower>crates>pipes': 34136,
  'straight>tower>crates>loft': 30404, 'straight>tower>tunnel>crates': 34832,
  'straight>tower>tunnel>pipes': 31088, 'straight>tower>tunnel>loft': 28608,
  'straight>tower>pipes>crates': 37612, 'straight>tower>pipes>tunnel': 36320,
  'straight>tower>pipes>loft': 31268, 'straight>tower>loft>crates': 34280,
  'straight>tower>loft>tunnel': 34144, 'straight>tower>loft>pipes': 34344,
  'straight>pipes>crates>tunnel': 29324, 'straight>pipes>crates>tower': 35524,
  'straight>pipes>crates>loft': 30300, 'straight>pipes>tunnel>crates': 35772,
  'straight>pipes>tunnel>tower': 36812, 'straight>pipes>tunnel>loft': 29412,
  'straight>pipes>tower>crates': 36596, 'straight>pipes>tower>tunnel': 34368,
  'straight>pipes>tower>loft': 31584, 'straight>pipes>loft>crates': 33056,
  'straight>pipes>loft>tunnel': 32940, 'straight>pipes>loft>tower': 35652,
  'straight>loft>crates>tunnel': 24932, 'straight>loft>crates>tower': 31048,
  'straight>loft>crates>pipes': 29744, 'straight>loft>tunnel>crates': 32736,
  'straight>loft>tunnel>tower': 33796, 'straight>loft>tunnel>pipes': 28716,
  'straight>loft>tower>crates': 32916, 'straight>loft>tower>tunnel': 30636,
  'straight>loft>tower>pipes': 32648, 'straight>loft>pipes>crates': 33708,
  'straight>loft>pipes>tunnel': 32296, 'straight>loft>pipes>tower': 35660,
  'crates>tunnel>tower>pipes': 31248, 'crates>tunnel>tower>loft': 27856,
  'crates>tunnel>pipes>tower': 28500, 'crates>tunnel>pipes>loft': 24892,
  'crates>tunnel>loft>tower': 28240, 'crates>tunnel>loft>pipes': 28904,
  'crates>tower>tunnel>pipes': 30412, 'crates>tower>tunnel>loft': 29464,
  'crates>tower>pipes>tunnel': 34976, 'crates>tower>pipes>loft': 32200,
  'crates>tower>loft>tunnel': 32828, 'crates>tower>loft>pipes': 33764,
  'crates>pipes>tunnel>tower': 34928, 'crates>pipes>tunnel>loft': 32184,
  'crates>pipes>tower>tunnel': 34868, 'crates>pipes>tower>loft': 34236,
  'crates>pipes>loft>tunnel': 33420, 'crates>pipes>loft>tower': 33716,
  'crates>loft>tunnel>tower': 33872, 'crates>loft>tunnel>pipes': 32088,
  'crates>loft>tower>tunnel': 33308, 'crates>loft>tower>pipes': 35916,
  'crates>loft>pipes>tunnel': 34912, 'crates>loft>pipes>tower': 35728,
  'tunnel>tower>pipes>loft': 34788, 'tunnel>tower>loft>pipes': 35156,
  'tunnel>pipes>tower>loft': 33168, 'tunnel>pipes>loft>tower': 30544,
  'tunnel>loft>tower>pipes': 35036, 'tunnel>loft>pipes>tower': 33952,
  'straight>crates>tunnel>tower>pipes': 38348, 'straight>crates>tunnel>tower>loft': 33464,
  'straight>crates>tunnel>pipes>tower': 38828, 'straight>crates>tunnel>pipes>loft': 30536,
  'straight>crates>tunnel>loft>tower': 38524, 'straight>crates>tunnel>loft>pipes': 36084,
  'straight>crates>tower>tunnel>pipes': 37588, 'straight>crates>tower>tunnel>loft': 35100,
  'straight>crates>tower>pipes>tunnel': 42936, 'straight>crates>tower>pipes>loft': 37780,
  'straight>crates>tower>loft>tunnel': 40684, 'straight>crates>tower>loft>pipes': 40888,
  'straight>crates>pipes>tunnel>tower': 45120, 'straight>crates>pipes>tunnel>loft': 37816,
  'straight>crates>pipes>tower>tunnel': 42792, 'straight>crates>pipes>tower>loft': 39692,
  'straight>crates>pipes>loft>tunnel': 41256, 'straight>crates>pipes>loft>tower': 43944,
  'straight>crates>loft>tunnel>tower': 44120, 'straight>crates>loft>tunnel>pipes': 39168,
  'straight>crates>loft>tower>tunnel': 41100, 'straight>crates>loft>tower>pipes': 43044,
  'straight>crates>loft>pipes>tunnel': 42796, 'straight>crates>loft>pipes>tower': 45944,
  'straight>tunnel>crates>tower>pipes': 41828, 'straight>tunnel>crates>tower>loft': 37100,
  'straight>tunnel>crates>pipes>tower': 45972, 'straight>tunnel>crates>pipes>loft': 37660,
  'straight>tunnel>crates>loft>tower': 44312, 'straight>tunnel>crates>loft>pipes': 41828,
  'straight>tunnel>tower>crates>pipes': 41900, 'straight>tunnel>tower>crates>loft': 38136,
  'straight>tunnel>tower>pipes>crates': 45412, 'straight>tunnel>tower>pipes>loft': 39104,
  'straight>tunnel>tower>loft>crates': 41964, 'straight>tunnel>tower>loft>pipes': 42104,
  'straight>tunnel>pipes>crates>tower': 41412, 'straight>tunnel>pipes>crates>loft': 36364,
  'straight>tunnel>pipes>tower>crates': 42592, 'straight>tunnel>pipes>tower>loft': 37456,
  'straight>tunnel>pipes>loft>crates': 39012, 'straight>tunnel>pipes>loft>tower': 41592,
  'straight>tunnel>loft>crates>tower': 40512, 'straight>tunnel>loft>crates>pipes': 39136,
  'straight>tunnel>loft>tower>crates': 42344, 'straight>tunnel>loft>tower>pipes': 42044,
  'straight>tunnel>loft>pipes>crates': 43016, 'straight>tunnel>loft>pipes>tower': 44944,
  'straight>tower>crates>tunnel>pipes': 35420, 'straight>tower>crates>tunnel>loft': 33132,
  'straight>tower>crates>pipes>tunnel': 43488, 'straight>tower>crates>pipes>loft': 38492,
  'straight>tower>crates>loft>tunnel': 42580, 'straight>tower>crates>loft>pipes': 42676,
  'straight>tower>tunnel>crates>pipes': 41864, 'straight>tower>tunnel>crates>loft': 38084,
  'straight>tower>tunnel>pipes>crates': 41712, 'straight>tower>tunnel>pipes>loft': 35372,
  'straight>tower>tunnel>loft>crates': 40840, 'straight>tower>tunnel>loft>pipes': 40900,
  'straight>tower>pipes>crates>tunnel': 39812, 'straight>tower>pipes>crates>loft': 40828,
  'straight>tower>pipes>tunnel>crates': 46212, 'straight>tower>pipes>tunnel>loft': 39956,
  'straight>tower>pipes>loft>crates': 43588, 'straight>tower>pipes>loft>tunnel': 43424,
  'straight>tower>loft>crates>tunnel': 36472, 'straight>tower>loft>crates>pipes': 41192,
  'straight>tower>loft>tunnel>crates': 44176, 'straight>tower>loft>tunnel>pipes': 40240,
  'straight>tower>loft>pipes>crates': 45180, 'straight>tower>loft>pipes>tunnel': 43776,
  'straight>pipes>crates>tunnel>tower': 40476, 'straight>pipes>crates>tunnel>loft': 32988,
  'straight>pipes>crates>tower>tunnel': 40752, 'straight>pipes>crates>tower>loft': 37824,
  'straight>pipes>crates>loft>tunnel': 42460, 'straight>pipes>crates>loft>tower': 45104,
  'straight>pipes>tunnel>crates>tower': 44184, 'straight>pipes>tunnel>crates>loft': 38928,
  'straight>pipes>tunnel>tower>crates': 44396, 'straight>pipes>tunnel>tower>loft': 39280,
  'straight>pipes>tunnel>loft>crates': 41720, 'straight>pipes>tunnel>loft>tower': 44216,
  'straight>pipes>tower>crates>tunnel': 38824, 'straight>pipes>tower>crates>loft': 39888,
  'straight>pipes>tower>tunnel>crates': 44364, 'straight>pipes>tower>tunnel>loft': 38024,
  'straight>pipes>tower>loft>crates': 43796, 'straight>pipes>tower>loft>tunnel': 43536,
  'straight>pipes>loft>crates>tunnel': 35244, 'straight>pipes>loft>crates>tower': 41376,
  'straight>pipes>loft>tunnel>crates': 42944, 'straight>pipes>loft>tunnel>tower': 44028,
  'straight>pipes>loft>tower>crates': 43196, 'straight>pipes>loft>tower>tunnel': 40928,
  'straight>loft>crates>tunnel>tower': 36144, 'straight>loft>crates>tunnel>pipes': 31096,
  'straight>loft>crates>tower>tunnel': 36360, 'straight>loft>crates>tower>pipes': 38392,
  'straight>loft>crates>pipes>tunnel': 39048, 'straight>loft>crates>pipes>tower': 42444,
  'straight>loft>tunnel>crates>tower': 40996, 'straight>loft>tunnel>crates>pipes': 39588,
  'straight>loft>tunnel>tower>crates': 41240, 'straight>loft>tunnel>tower>pipes': 40912,
  'straight>loft>tunnel>pipes>crates': 39468, 'straight>loft>tunnel>pipes>tower': 41392,
  'straight>loft>tower>crates>tunnel': 35116, 'straight>loft>tower>crates>pipes': 39864,
  'straight>loft>tower>tunnel>crates': 40644, 'straight>loft>tower>tunnel>pipes': 36764,
  'straight>loft>tower>pipes>crates': 43288, 'straight>loft>tower>pipes>tunnel': 41924,
  'straight>loft>pipes>crates>tunnel': 35852, 'straight>loft>pipes>crates>tower': 41968,
  'straight>loft>pipes>tunnel>crates': 42212, 'straight>loft>pipes>tunnel>tower': 43424,
  'straight>loft>pipes>tower>crates': 43148, 'straight>loft>pipes>tower>tunnel': 40760,
  'crates>tunnel>tower>pipes>loft': 37180, 'crates>tunnel>tower>loft>pipes': 38732,
  'crates>tunnel>pipes>tower>loft': 35496, 'crates>tunnel>pipes>loft>tower': 35016,
  'crates>tunnel>loft>tower>pipes': 38616, 'crates>tunnel>loft>pipes>tower': 38432,
  'crates>tower>tunnel>pipes>loft': 36304, 'crates>tower>tunnel>loft>pipes': 40296,
  'crates>tower>pipes>tunnel>loft': 40768, 'crates>tower>pipes>loft>tunnel': 42144,
  'crates>tower>loft>tunnel>pipes': 39520, 'crates>tower>loft>pipes>tunnel': 42432,
  'crates>pipes>tunnel>tower>loft': 41980, 'crates>pipes>tunnel>loft>tower': 42360,
  'crates>pipes>tower>tunnel>loft': 40768, 'crates>pipes>tower>loft>tunnel': 44112,
  'crates>pipes>loft>tunnel>tower': 42064, 'crates>pipes>loft>tower>tunnel': 41428,
  'crates>loft>tunnel>tower>pipes': 44364, 'crates>loft>tunnel>pipes>tower': 41528,
  'crates>loft>tower>tunnel>pipes': 40116, 'crates>loft>tower>pipes>tunnel': 44616,
  'crates>loft>pipes>tunnel>tower': 43552, 'crates>loft>pipes>tower>tunnel': 43492,
});
// </rig-daily>

// A Daily Rig course: 3 to 5 segments, every lap of its run 20 to 40 s as
// flown (its lap at pace, RIG_LOOP_MS, at least 20 s; that and the first
// lap's extra from the pad, RIG_START_MS, at most 40 s; each a quarter second
// inside, for the start it is turned to), and not the loop of any of the six
// Rig days before it. A week's: five segments, every lap at most 50 s, so its
// three-lap run stays well inside validateSubmittedRun's 180 s.
export const RIG_DAILY_SEGMENTS = Object.freeze([3, 5]);
export const RIG_DAILY_LAP_MS = Object.freeze([20000, 40000]);
export const RIG_DAILY_FRESH = 6;
export const RIG_WEEKLY_SEGMENTS = 5;
export const RIG_WEEKLY_LAP_MS = 50000;
export const RIG_LAP_MARGIN_MS = 250;

const dayNumber = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86400000;

// The Daily's map from RIG_GEN_DAILY_FROM: the Rig on the cut-over day and
// every second day after, the House between; null before it.
export function dailyMapFor(day) {
  if (!(day >= RIG_GEN_DAILY_FROM)) return null;
  return (dayNumber(day) - dayNumber(RIG_GEN_DAILY_FROM)) % 2 === 0 ? 'rig' : 'house';
}

// A chain's lap at pace, as flown (RIG_LOOP_MS); undefined for a loop that
// did not fly clean.
export function rigLapMs(ids) {
  return RIG_LOOP_MS[rigLoopKey(ids)];
}

// A chain's loop, whichever segment it starts on: turned to start on its
// segment first in RIG_SEGMENTS.
export function rigLoopKey(ids) {
  const order = Object.keys(RIG_SEGMENTS);
  let k = 0;
  ids.forEach((id, i) => { if (order.indexOf(id) < order.indexOf(ids[k])) k = i; });
  return ids.slice(k).concat(ids.slice(0, k)).join('>');
}

// n segments in the order the seed draws them.
function rigDraw(rand, n) {
  const pool = Object.keys(RIG_SEGMENTS);
  const out = [];
  for (let i = 0; i < n; i++) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
function rigLapFits(ids, lo, hi) {
  const ms = rigLapMs(ids);
  return ms != null && ms >= lo + RIG_LAP_MARGIN_MS && ms + RIG_START_MS <= hi - RIG_LAP_MARGIN_MS;
}

// The Daily's Rig courses, Rig day by Rig day from the cut-over (kept as
// drawn): each from its day's seed, 3 to 5 segments, drawn again until its
// lap fits and its loop is none of the last RIG_DAILY_FRESH Rig days'. So any
// 14 days running hold 7 Rig days and 7 different courses.
const RIG_DAYS = [];
export function rigCourseFor(day) {
  if (dailyMapFor(day) !== 'rig') return null;
  const j = (dayNumber(day) - dayNumber(RIG_GEN_DAILY_FROM)) / 2;
  while (RIG_DAYS.length <= j) {
    const k = RIG_DAYS.length, d = addUtcDays(RIG_GEN_DAILY_FROM, 2 * k);
    const recent = new Set(RIG_DAYS.slice(Math.max(0, k - RIG_DAILY_FRESH)).map(rigLoopKey));
    const rand = mulberry32(hashStr(seedPrefix() + 'rig-daily|' + d));
    const [lo, hi] = RIG_DAILY_SEGMENTS;
    let ids = null;
    for (let tries = 0; tries < 1000 && !ids; tries++) {
      const c = rigDraw(rand, lo + Math.floor(rand() * (hi - lo + 1)));
      if (rigLapFits(c, RIG_DAILY_LAP_MS[0], RIG_DAILY_LAP_MS[1]) && !recent.has(rigLoopKey(c))) ids = c;
    }
    if (!ids) throw new Error('NO RIG COURSE ' + d);
    RIG_DAYS.push(Object.freeze(ids));
  }
  return RIG_DAYS[j].slice();
}

// A week's Rig course: five segments from the week's seed, drawn again until
// its lap fits.
export function rigWeeklyCourse(week) {
  const w = String(week).replace(/-g\d+$/, '');
  const rand = mulberry32(hashStr(seedPrefix() + 'rig-weekly|' + w));
  for (let tries = 0; tries < 1000; tries++) {
    const c = rigDraw(rand, RIG_WEEKLY_SEGMENTS);
    if (rigLapFits(c, 0, RIG_WEEKLY_LAP_MS)) return c;
  }
  throw new Error('NO RIG COURSE ' + w);
}

// A chain as a track: its segments' gates in order, the first segment's start
// pad; `course` and `parts` name the chain.
export function rigCourseTrack(ids, id, name) {
  const gates = [];
  for (const s of ids) for (const g of RIG_SEGMENTS[s].gates) gates.push({ x: g.x, y: g.y, z: g.z, ry: g.ry, size: g.size, solid: false });
  return {
    id, map: 'rig', name, class: 'whoop', course: ids.join('>'), parts: ids.map((s) => RIG_SEGMENTS[s].name),
    start: { ...RIG_SEGMENTS[ids[0]].start }, gates, flags: [],
  };
}

// A generated Rig track's chain, when its course names one.
function rigChainOf(track) {
  const ids = String((track && track.course) || '').split('>');
  if (ids.length < RIG_DAILY_SEGMENTS[0] || ids.some((s) => !RIG_SEGMENTS[s]) || new Set(ids).size !== ids.length) return null;
  return ids;
}


export function dailyLinePool(day) {
  return DAILY_LINE_TRACKS.filter((t) => !t.from || day >= t.from);
}

export const DAILY_LINE_MODS = Object.freeze([
  { id: 'none', name: 'Clean' },
  { id: 'dark', name: 'Lights out' },
  { id: 'ghost', name: 'Pace chase' },
  { id: 'strict', name: 'Strict miss' },
]);

// Indoor fly boxes, numbers copied from sim-maps LAYOUT. Tests pin the match.
export const DAILY_MAPS = Object.freeze([
  { id: 'living', name: 'Living Room', w: 21, d: 28, h: 9.1, wall: 0.38 },
  { id: 'garage', name: 'Garage', w: 21, d: 42, h: 10.5, wall: 0.4 },
  { id: 'warehouse', name: 'Warehouse', w: 56, d: 84, h: 21, wall: 0.5 },
  { id: 'office', name: 'Office', w: 36, d: 46, h: 9.2, wall: 0.36 },
  { id: 'gym', name: 'School Gym', w: 48, d: 74, h: 28, wall: 0.46 },
  { id: 'trainer', name: 'Tiny Trainer', w: 28, d: 36, h: 10.5, wall: 0.34 },
]);

// Stored `id` values and unlock rules are frozen. Display names, palettes, and
// vibe labels are visual only. Palettes follow docs/sim-art-direction.md map
// vibes. Original QuadMath looks — not WebFPV.
export const SKINS = Object.freeze([
  {
    id: 'stock', name: 'Pocket Felt', vibe: 'Pocket Stage',
    canopy: 0xffb3c7, body: 0x3a2a20, frame: 0x7a5130, prop: 0x7ec8e3,
    led: 0xffe0b0, trail: 0xffb3c7,
    unlock: { type: 'always' },
  },
  {
    id: 'bronze', name: 'Clay Cushion', vibe: 'Clay Parlor',
    canopy: 0xff6b9a, body: 0x6b3f2a, frame: 0xc48a6a, prop: 0xffe08a,
    led: 0x7ec8e3, trail: 0xff6b9a,
    unlock: { type: 'medals', medal: 'bronze', count: 1 },
  },
  {
    id: 'silver', name: 'Paper Blinds', vibe: 'Paper Sun',
    canopy: 0xfff4d2, body: 0x1a1a1a, frame: 0x1a1a1a, prop: 0xff5c5c,
    led: 0x2ae59b, trail: 0x3d7dff,
    unlock: { type: 'medals', medal: 'silver', count: 3 },
  },
  {
    id: 'gold', name: 'Amber Line', vibe: 'Amber Court',
    canopy: 0xf0b14b, body: 0x6a4224, frame: 0xc45a22, prop: 0xfff6d8,
    led: 0xf0b14b, trail: 0xf0b14b,
    unlock: { type: 'medals', medal: 'gold', count: 3 },
  },
  {
    id: 'streak3', name: 'Licorice Tape', vibe: 'Licorice Grid',
    canopy: 0xff4d8d, body: 0x1a1020, frame: 0xf2f0ea, prop: 0x00e5ff,
    led: 0xffe08a, trail: 0xff4d8d,
    unlock: { type: 'streak', days: 3 },
  },
  {
    id: 'streak7', name: 'Volt Tube', vibe: 'Volt Stall',
    canopy: 0xffb347, body: 0x14161c, frame: 0x3d4654, prop: 0x2de2e6,
    led: 0xffb347, trail: 0x2de2e6,
    unlock: { type: 'streak', days: 7 },
  },
  {
    id: 'daily-fast', name: 'Neon Current', vibe: 'Neon Current',
    canopy: 0x00f0ff, body: 0x120816, frame: 0x1a0533, prop: 0xff2bd6,
    led: 0xff7a18, trail: 0xff3cac,
    unlock: { type: 'dailyMs', ms: 90000 },
  },
  {
    id: 'coach-all', name: 'Ion Spore', vibe: 'Ion Nave',
    canopy: 0x39ffb0, body: 0x0b1218, frame: 0x1b3a4a, prop: 0x7a5cff,
    led: 0x39ffb0, trail: 0x7a5cff,
    unlock: { type: 'medals', medal: 'gold', count: 6 },
  },
]);

const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };

function num(v, fb) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function utcDateId(now) {
  const d = now ? new Date(now) : new Date();
  if (Number.isNaN(d.getTime())) throw new Error('BAD DATE');
  return d.toISOString().slice(0, 10);
}

export function utcWeekId(now) {
  const d = now ? new Date(now) : new Date();
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const year = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return year + '-W' + String(week).padStart(2, '0');
}

export function previousUtcWeekId(now) {
  const d = now != null ? new Date(now) : new Date();
  return utcWeekId(d.getTime() - 7 * 24 * 60 * 60 * 1000);
}

export function msSinceUtcMonday(now) {
  const d = now != null ? new Date(now) : new Date();
  const day = d.getUTCDay() || 7;
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (day - 1), 0, 0, 0, 0);
  return d.getTime() - monday;
}

export function weekAllowed(week, now) {
  if (typeof week !== 'string' || !/^\d{4}-W\d{2}$/.test(week)) return false;
  const t = now != null ? now : Date.now();
  if (week === utcWeekId(t)) return true;
  return week === previousUtcWeekId(t) && msSinceUtcMonday(t) < WEEK_GRACE_MS;
}

export function addUtcDays(utc, days) {
  const [y, m, d] = String(utc).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isDailyTrackId(id) {
  return typeof id === 'string' && /^daily-\d{4}-\d{2}-\d{2}$/.test(id);
}

export function isWeeklyTrackId(id) {
  return typeof id === 'string' && /^weekly-\d{4}-W\d{2}(?:-g\d+)?$/.test(id);
}

export function dailyIdFor(utc) {
  return 'daily-' + utc;
}

export function weeklyIdFor(week) {
  const w = String(week || '').replace(/-g\d+$/, '');
  return 'weekly-' + w + '-g' + DAILY_GEN;
}

export function weekFromTrackId(id) {
  const m = typeof id === 'string' && id.match(/^weekly-(\d{4}-W\d{2})(?:-g\d+)?$/);
  return m ? m[1] : '';
}

function mapById(id) {
  return DAILY_MAPS.find((m) => m.id === id) || DAILY_MAPS[0];
}

function headingTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

function gateRadius(g) {
  return (g.size || 1.8) * 0.8;
}

function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function insideGate(pos, gate) {
  const r = gate.r != null ? gate.r : gateRadius(gate);
  return dist3(pos, gate) < r;
}

function enteredGate(prev, pos, gate) {
  return insideGate(pos, gate) && !insideGate(prev, gate);
}

// sim-tracks.js squareCrossing and detectPassOrMiss, copied (this module has
// no imports).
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

function detectPassOrMiss(prev, pos, gates, nextIndex, hw) {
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

function lapLength(gates) {
  if (!gates || gates.length < 2) return 0;
  let d = 0;
  for (let i = 0; i < gates.length; i++) {
    const a = gates[i], b = gates[(i + 1) % gates.length];
    d += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
  return d;
}

function lapLengthMetres(gates) {
  return lapLength(gates) / WS_PER_METRE;
}

function startPad(track) {
  const g = track && track.gates && track.gates[0];
  if (!g) return { x: 0, y: 0.9, z: 4 };
  const dist = (g.size || 1.8) * 3.2;
  return {
    x: g.x - Math.sin(g.ry || 0) * dist,
    y: Math.max(0.9, (g.y || 2) * 0.45),
    z: g.z - Math.cos(g.ry || 0) * dist,
  };
}

// sim-tracks.js normalizeGate, copied: a ring, or a square frame (zone
// 'square', open, flat, dir).
function normalizeGate(raw) {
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

function normalizeTrack(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') throw new Error('BAD TRACK');
  const gates = Array.isArray(raw.gates) ? raw.gates.map(normalizeGate) : [];
  if (gates.length < 2) throw new Error('TRACK NEEDS 2+ GATES');
  return {
    id: raw.id != null ? String(raw.id) : String(fallbackId || 'custom'),
    map: raw.map || 'living',
    name: String(raw.name || 'Custom').slice(0, 32),
    class: raw.class || 'whoop',
    gates,
    flags: Array.isArray(raw.flags) ? raw.flags.map((f) => ({
      x: num(f.x, 0), y: num(f.y, 2), z: num(f.z, 0), ry: num(f.ry, 0),
    })) : [],
    start: raw.start && typeof raw.start === 'object'
      ? { x: num(raw.start.x, 0), y: num(raw.start.y, 0.9), z: num(raw.start.z, 0) }
      : null,
  };
}

function aabb(x, y, z, w, h, d) {
  return [x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2];
}

function wallBoxes(map) {
  const hx = map.w / 2, hz = map.d / 2, t = map.wall || 0.4, H = map.h;
  return [
    [-hx - t, 0, -hz - t, hx + t, H, -hz + t * 0.55],
    [-hx - t, 0, hz - t * 0.55, hx + t, H, hz + t],
    [-hx - t, 0, -hz - t, -hx + t * 0.55, H, hz + t],
    [hx - t * 0.55, 0, -hz - t, hx + t, H, hz + t],
    [-hx, H - 0.28, -hz, hx, H + 0.2, hz],
  ];
}

function furnitureBoxes(mapId) {
  if (mapId === 'living') {
    const out = [
      aabb(0, 1.20, -10.6, 7.2, 0.22, 2.7),
      aabb(0, 1.42, -11.5, 7.2, 2.08, 0.70),
      aabb(-3.4, 1.20, -10.6, 0.55, 1.15, 2.7),
      aabb(3.4, 1.20, -10.6, 0.55, 1.15, 2.7),
      aabb(0, 1.20, -5.9, 3.5, 0.12, 1.9),
      aabb(8.4, 1.20, 0.2, 1.5, 0.16, 5.6),
      aabb(9.55, 2.2, 0.2, 0.12, 2.6, 4.4),
      aabb(-7.1, 1.20, -3.8, 2.5, 0.22, 2.5),
      aabb(-7.1, 1.42, -4.72, 2.5, 0.95, 0.42),
      aabb(-6.2, 0, 8.2, 0.44, 4.4, 0.44),
      aabb(-6.2, 4.4, 8.2, 1.4, 0.35, 1.4),
    ];
    const hx = 0.73, hz = 1.13;
    for (const [dx, dz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
      out.push(aabb(8.4 + dx, 0, -10.6 + dz, 0.14, 5.20, 0.14));
    }
    for (const y of [1.20, 2.48, 3.76, 5.04]) out.push(aabb(8.4, y, -10.6, 1.6, 0.12, 2.4));
    // Clay hoop + ottoman gap stay in sim-maps flight colliders. The 21×28
    // room cannot host them on the daily oval without collapsing to a 12 m lap.
    for (const z of [-10, 0, 10]) out.push(aabb(0, 7.72, z, 19.4, 0.20, 0.32));
    return out;
  }
  if (mapId === 'garage') {
    const out = [
      aabb(-8.4, 2.20, -8.0, 2.44, 0.14, 12.0),
      aabb(-8.4 - 1.05, 0, -8.0 - 5.4, 0.16, 2.20, 0.16),
      aabb(-8.4 + 1.05, 0, -8.0 - 5.4, 0.16, 2.20, 0.16),
      aabb(-8.4 - 1.05, 0, -8.0, 0.16, 2.20, 0.16),
      aabb(-8.4 + 1.05, 0, -8.0, 0.16, 2.20, 0.16),
      aabb(-8.4 - 1.05, 0, -8.0 + 5.4, 0.16, 2.20, 0.16),
      aabb(-8.4 + 1.05, 0, -8.0 + 5.4, 0.16, 2.20, 0.16),
    ];
    out.push(
      aabb(-8.3, 0, 8.2, 3.01, 2.85, 2.89),
      aabb(4.2, 1.32, -5.5, 4.35, 3.77, 7.40),
      aabb(0, 2.35, 20.92, 8.2, 6.05, 0.16),
    );
    const gap = 1.15, slabD = (5.0 - gap) / 2, off = (slabD + gap) / 2;
    for (const z of [3.6, 12.2]) {
      for (const y of [1.05, 2.30, 3.55, 4.80]) {
        out.push(aabb(8.6, y, z - off, 1.55, 0.10, slabD));
        out.push(aabb(8.6, y, z + off, 1.55, 0.10, slabD));
      }
    }
    out.push(
      aabb(-8.4, 0, -12.8, 1.70, 0.68, 1.20),
      aabb(-8.4, 0, -3.2, 1.70, 0.68, 1.20),
    );
    return out;
  }
  if (mapId === 'warehouse') {
    const out = [];
    const xs = [-22.5, -7.5, 7.5, 22.5];
    const zs = [-24, 0, 24];
    const post = 0.36, postH = 17.7, ox = 1.45, oz = 8.3;
    for (const z of zs) {
      for (const x of xs) {
        for (const [dx, dz] of [[-ox, -oz], [ox, -oz], [-ox, oz], [ox, oz]]) {
          out.push(aabb(x + dx, 0, z + dz, post, postH, post));
        }
        for (const cy of [1.2, 4.35, 7.5, 10.65]) {
          out.push(aabb(x, cy - 0.11, z, 3.2, 0.22, 16.8));
        }
      }
    }
    out.push(aabb(-24.05, 0, 36, 1.55, 2.20, 1.55));
    out.push(aabb(-19.95, 0, 36, 1.55, 2.20, 1.55));
    out.push(aabb(19.95, 0, 36, 1.55, 2.40, 1.55));
    out.push(aabb(24.05, 0, 36, 1.55, 2.40, 1.55));
    out.push(aabb(-2.25, 0, -38.4, 2.4, 3.6, 1.6));
    out.push(aabb(2.25, 0, -38.4, 2.4, 3.6, 1.6));
    out.push(aabb(0, 0, 40.5, 16, 1.1, 3.2));
    for (const z of [-36, -24, -12, 0, 12, 24, 36]) {
      out.push(aabb(0, 17.15, z, 54.4, 0.32, 0.45));
    }
    return out;
  }
  if (mapId === 'office') {
    const out = [];
    const cubes = [[-13.25, -12], [-3.75, -12], [-13.25, 0], [-3.75, 0], [-13.25, 12], [-3.75, 12]];
    const w = 6.4, d = 7.0, h = 3.55, t = 0.12;
    for (const [cx, cz] of cubes) {
      out.push(aabb(cx - w / 2, 0, cz, t, h, d));
      out.push(aabb(cx, 0, cz - d / 2, w, h, t));
      out.push(aabb(cx, 0, cz + d / 2, w, h, t));
      out.push(aabb(cx - 1.35, 1.20, cz, 3.15, 0.10, 1.55));
    }
    out.push(aabb(10.15, 0, -21.6, 0.16, 3.7, 2.8));
    out.push(aabb(10.15, 0, -1.0, 0.16, 3.7, 28.0));
    out.push(aabb(10.15, 0, 20.8, 0.16, 3.7, 4.4));
    out.push(aabb(4.6, 1.20, -16.2, 5.6, 0.10, 2.4));
    out.push(aabb(4.6, 0.35, -14.4, 1.05, 1.47, 1.2));
    out.push(aabb(4.6, 0.35, -18.0, 1.05, 1.47, 1.2));
    out.push(aabb(14.2, 1.20, 18.4, 3.6, 0.10, 1.5));
    out.push(aabb(2.35, 0, 12.4, 1.7, 3.2, 1.4));
    out.push(aabb(6.85, 0, 12.4, 1.7, 3.2, 1.4));
    for (const z of [-18, -6, 6, 18]) out.push(aabb(0, 7.85, z, 34.8, 0.22, 0.38));
    return out;
  }
  if (mapId === 'gym') {
    const out = [];
    const x0 = 17.4, step = 1.35, w = 1.20, h = 0.16, str = 0.14;
    const ys = [1.20, 2.40, 3.60, 4.80];
    const segD = 22.0, segZs = [-15.4, 15.4];
    for (const side of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        const x = side * (x0 + row * step);
        const y = ys[row];
        for (const z of segZs) {
          out.push(aabb(x, y, z, w, h, segD));
          const dx = w / 2 - str / 2;
          const dz = segD / 2 - str / 2;
          for (const [ox, oz] of [[-dx, -dz], [dx, -dz], [-dx, dz], [dx, dz]]) {
            out.push(aabb(x + ox, 0, z + oz, str, y, str));
          }
        }
      }
    }
    out.push(aabb(0, 0, 25.15, 0.4, 10.6, 0.4));
    out.push(aabb(0, 9.5, 25.37, 3.6, 2.2, 0.14));
    out.push(aabb(0, 0, -25.15, 0.4, 10.6, 0.4));
    out.push(aabb(0, 9.5, -25.37, 3.6, 2.2, 0.14));
    out.push(aabb(0, 3.725, 8.0, 2.48, 0.14, 0.20));
    out.push(aabb(0, 1.735, 8.0, 2.48, 0.14, 0.20));
    out.push(aabb(-1.17, 1.875, 8.0, 0.14, 1.85, 0.20));
    out.push(aabb(1.17, 1.875, 8.0, 0.14, 1.85, 0.20));
    out.push(aabb(-2.25, 0, 32.4, 2.2, 3.4, 1.6));
    out.push(aabb(2.25, 0, 32.4, 2.2, 3.4, 1.6));
    for (const z of [-30, -18, -6, 6, 18, 30]) out.push(aabb(0, 25.49, z, 46.4, 0.22, 0.32));
    return out;
  }
  if (mapId === 'trainer') {
    return [
      aabb(-12.2, 0, 0, 1.6, 1.15, 8.4),
      aabb(-12.2, 1.15, -2.4, 2.0, 1.7, 2.2),
      aabb(-12.2, 1.15, 1.2, 2.0, 1.7, 2.2),
      aabb(12.2, 0, -12.4, 1.4, 2.2, 3.2),
    ];
  }
  return [];
}

export function mapObstacles(map) {
  const m = typeof map === 'string' ? mapById(map) : map;
  return wallBoxes(m).concat(furnitureBoxes(m.id));
}

export function minGateSpacing(map) {
  if (map.w >= 45) return 3.2 * WS_PER_METRE;
  if (map.id === 'office') return 8.2;
  return 8.5;
}

export function dailyLapRange(map) {
  if (map.id === 'living') return { minM: 36, maxM: 90 };
  if (map.id === 'trainer') return { minM: 55, maxM: 95 };
  if (map.id === 'garage') return { minM: 36, maxM: 110 };
  const peri = (map.w + map.d) * 1.45;
  const minM = clamp(peri * 0.38 / WS_PER_METRE, 18, 48);
  const maxM = clamp(peri * 1.65 / WS_PER_METRE, 42, 180);
  return { minM, maxM };
}

export function estimateLapSeconds(gates, paceMs) {
  return lapLengthMetres(gates) / (paceMs || LAP_PACE_MS);
}

function inFloor(p, map, margin) {
  if (Math.abs(p.x) > map.w / 2 - margin) return false;
  if (Math.abs(p.z) > map.d / 2 - margin) return false;
  if (p.y < 0.5 || p.y > map.h - 0.7) return false;
  return true;
}

function inBox(p, map, margin) {
  if (!inFloor(p, map, margin)) return false;
  if (p.y < 1.35 || p.y > Math.min(map.h * 0.48, map.h - 1.35)) return false;
  return true;
}

function sphereHitsAabb(px, py, pz, r, b) {
  const qx = clamp(px, b[0], b[3]);
  const qy = clamp(py, b[1], b[4]);
  const qz = clamp(pz, b[2], b[5]);
  return Math.hypot(px - qx, py - qy, pz - qz) < r;
}

function hitsObstacles(px, py, pz, r, boxes) {
  for (let i = 0; i < boxes.length; i++) {
    if (sphereHitsAabb(px, py, pz, r, boxes[i])) return true;
  }
  return false;
}

function gateAxis(ry) {
  const s = Math.sin(ry), c = Math.cos(ry);
  return { ax: s, az: c, lx: c, lz: -s };
}

function gateClearanceSamples(g) {
  const size = g.size || 1.2;
  const extra = size;
  const { ax, az, lx, lz } = gateAxis(g.ry || 0);
  const pts = [];
  for (const s of [-1, -0.5, 0, 0.5, 1]) {
    for (const u of [-0.7, 0, 0.7]) {
      pts.push({
        x: g.x + lx * s * (size + extra),
        y: g.y + u * size,
        z: g.z + lz * s * (size + extra),
        r: 0.14,
      });
    }
  }
  for (let i = 1; i <= 3; i++) {
    const d = i * 0.55;
    pts.push({
      x: g.x - ax * d,
      y: g.y,
      z: g.z - az * d,
      r: size * 0.35,
    });
  }
  return pts;
}

export function gateHasClearance(g, map, boxes, from) {
  const size = g.size || 1.2;
  const margin = (map.wall || 0.4) + size + size * 0.7;
  if (!inBox(g, map, margin)) return false;
  const obs = boxes || mapObstacles(map);
  const samples = gateClearanceSamples(g);
  for (const s of samples) {
    if (!inBox(s, map, (map.wall || 0.4) + 0.22)) return false;
    if (hitsObstacles(s.x, s.y, s.z, s.r, obs)) return false;
  }
  if (from && !segmentClear(from, g, map, obs, Math.max(0.26, size * 0.26))) return false;
  return true;
}

function segmentClear(a, b, map, boxes, radius) {
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const z = a.z + (b.z - a.z) * t;
    if (!inFloor({ x, y, z }, map, (map.wall || 0.4) + radius)) return false;
    if (hitsObstacles(x, y, z, radius, boxes)) return false;
  }
  return true;
}

function padClear(track, map, boxes) {
  const pad = startPad(track);
  const g = track.gates[0];
  const r = Math.max(0.45, (g.size || 1.2) * 0.45);
  if (Math.abs(pad.x) > map.w / 2 - 0.8 || Math.abs(pad.z) > map.d / 2 - 0.8) return false;
  if (pad.y < 0.4 || pad.y > map.h * 0.5) return false;
  if (hitsObstacles(pad.x, pad.y, pad.z, r, boxes)) return false;
  return segmentClear(pad, g, map, boxes, r);
}

function ovalPts(map, y, n, inset) {
  const rx = Math.max(2.8, map.w / 2 - inset);
  const rz = Math.max(3.0, map.d / 2 - inset);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    pts.push({ x: Math.sin(a) * rx, y, z: Math.cos(a) * rz });
  }
  return pts;
}

function slalomPts(map, y, n, inset, amp) {
  const rz = Math.max(3.2, map.d / 2 - inset);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1);
    const z = rz - u * rz * 2;
    const x = Math.sin(u * Math.PI * (n > 5 ? 3 : 2)) * amp;
    const yy = y + Math.sin(u * Math.PI) * Math.min(1.1, map.h * 0.08);
    pts.push({ x, y: yy, z });
  }
  return pts;
}

function figure8Pts(map, y, inset) {
  const sep = Math.min(map.w * 0.28, map.w / 2 - inset - 0.4);
  const r = Math.min(map.w * 0.22, map.d * 0.20, map.d / 2 - inset);
  return [
    { x: 0, y, z: Math.min(map.d / 2 - inset, r + 2.8) },
    { x: -sep, y, z: r * 0.15 },
    { x: -sep, y: y + 0.35, z: -r },
    { x: 0, y, z: -Math.min(map.d / 2 - inset, r + 2.2) },
    { x: sep, y: y + 0.35, z: -r },
    { x: sep, y, z: r * 0.15 },
    { x: 0, y, z: r * 0.4 },
  ];
}

function livingLoop(map, y, inset) {
  const ix = map.w / 2 - inset, iz = map.d / 2 - inset;
  return [
    { x: ix * 0.72, y, z: iz * 0.92 },
    { x: ix * 0.88, y: y + 0.1, z: iz * 0.18 },
    { x: ix * 0.78, y, z: -iz * 0.70 },
    { x: 0, y: y + 0.45, z: -iz * 0.74 },
    { x: -ix * 0.62, y, z: -iz * 0.70 },
    { x: -ix * 0.42, y, z: -0.4 },
    { x: -ix * 0.88, y: y + 0.15, z: iz * 0.32 },
    { x: -ix * 0.22, y, z: iz * 0.92 },
    { x: ix * 0.18, y, z: iz * 0.28 },
  ];
}

function garageLoop(map, y, inset) {
  const iz = map.d / 2 - inset;
  return [
    { x: -2.8, y, z: iz * 0.88 },
    { x: -5.6, y, z: iz * 0.28 },
    { x: -5.4, y: y + 0.12, z: -iz * 0.32 },
    { x: -2.6, y, z: -iz * 0.88 },
    { x: -1.4, y, z: -iz * 0.18 },
    { x: -2.2, y, z: iz * 0.22 },
    { x: -2.8, y, z: iz * 0.62 },
  ];
}

function warehouseWeave(map, y, inset) {
  const zFar = Math.min(map.d / 2 - inset, 36.2);
  return [
    { x: 0, y, z: zFar },
    { x: -14, y, z: zFar },
    { x: -14, y, z: 12 },
    { x: -14, y, z: -12 },
    { x: -14, y, z: -zFar },
    { x: 0, y, z: -zFar },
    { x: 14, y, z: -zFar },
    { x: 14, y, z: -12 },
    { x: 14, y, z: 12 },
    { x: 14, y, z: zFar },
  ];
}

function officeLoop(map, y, inset) {
  return [
    { x: 13.5, y, z: 16.8 },
    { x: 13.5, y, z: -2.2 },
    { x: 13.5, y, z: -18.4 },
    { x: 4.6, y: y + 0.2, z: -18.4 },
    { x: 4.6, y, z: 2.2 },
    { x: 4.6, y, z: 16.4 },
  ];
}

function gymLoop(map, y, inset) {
  const ix = Math.min(map.w / 2 - inset, 12.5);
  const iz = Math.min(map.d / 2 - inset, 30);
  return [
    { x: 6.2, y, z: iz * 0.88 },
    { x: -ix * 0.78, y, z: iz * 0.42 },
    { x: -ix * 0.78, y, z: -iz * 0.42 },
    { x: -6.2, y, z: -iz * 0.88 },
    { x: ix * 0.78, y, z: -iz * 0.42 },
    { x: ix * 0.78, y, z: iz * 0.42 },
    { x: 0, y, z: iz * 0.18 },
    { x: 0, y: y + 0.4, z: -iz * 0.18 },
    { x: 6.2, y, z: iz * 0.58 },
  ];
}

function trainerLoop(map, y, inset) {
  const ix = map.w / 2 - inset, iz = map.d / 2 - inset;
  return [
    { x: 0, y, z: iz * 0.92 },
    { x: -ix * 0.80, y, z: iz * 0.36 },
    { x: -ix * 0.78, y: y + 0.16, z: -iz * 0.36 },
    { x: 0, y, z: -iz * 0.92 },
    { x: ix * 0.80, y: y + 0.16, z: -iz * 0.36 },
    { x: ix * 0.80, y, z: iz * 0.36 },
    { x: 0, y, z: iz * 0.12 },
    { x: -ix * 0.40, y, z: -iz * 0.12 },
  ];
}

function starWeave(map, y, inset) {
  const yLo = y;
  const yHi = Math.min(y + 1.25, map.h * 0.40);
  if (map.id === 'living') {
    return [
      { x: 5.8, y: yLo, z: 10.4 },
      { x: -4.6, y: yHi, z: -7.3 },
      { x: 5.8, y: yLo, z: -7.4 },
      { x: -4.8, y: yHi, z: 10.2 },
      { x: 0.2, y: yLo, z: -7.5 },
      { x: -5.8, y: yHi, z: 2.6 },
      { x: 6.2, y: yLo, z: 2.0 },
      { x: -3.0, y: yHi, z: 10.4 },
      { x: 5.4, y: yHi, z: 6.4 },
      { x: -4.4, y: yLo, z: 6.6 },
    ];
  }
  if (map.id === 'garage') {
    const iz = map.d / 2 - inset;
    return [
      { x: -2.8, y: yLo, z: iz * 0.90 },
      { x: -5.6, y: yHi, z: -iz * 0.88 },
      { x: -1.5, y: yLo, z: -iz * 0.88 },
      { x: -5.6, y: yHi, z: iz * 0.90 },
      { x: -1.5, y: yLo, z: iz * 0.12 },
      { x: -5.5, y: yHi, z: -iz * 0.12 },
      { x: -2.6, y: yLo, z: -iz * 0.55 },
      { x: -5.4, y: yHi, z: iz * 0.55 },
      { x: -1.6, y: yLo, z: -iz * 0.55 },
      { x: -4.8, y: yHi, z: iz * 0.20 },
      { x: -2.2, y: yLo, z: iz * 0.70 },
      { x: -5.2, y: yHi, z: -iz * 0.70 },
    ];
  }
  const ix = map.w / 2 - inset;
  const izF = map.d / 2 - inset;
  const izB = map.id === 'living' ? Math.min(izF, 8.0) : izF;
  const bx = map.id === 'living' ? ix * 0.80 : ix * 0.86;
  return [
    { x: bx, y: yLo, z: izF * 0.90 },
    { x: -bx, y: yHi, z: -izB * 0.90 },
    { x: bx, y: yLo, z: -izB * 0.90 },
    { x: -bx, y: yHi, z: izF * 0.90 },
    { x: bx * 0.12, y: yLo, z: -izB * 0.90 },
    { x: -bx, y: yHi, z: izF * 0.12 },
    { x: bx, y: yLo, z: izF * 0.12 },
    { x: -bx * 0.12, y: yHi, z: izF * 0.90 },
    { x: bx * 0.55, y: yHi, z: -izB * 0.28 },
    { x: -bx * 0.55, y: yLo, z: izF * 0.38 },
    { x: bx * 0.72, y: yHi, z: izF * 0.55 },
    { x: -bx * 0.72, y: yLo, z: -izB * 0.40 },
  ];
}

function mapLoop(map, y, inset, kind) {
  if (kind === 'weave') {
    if (map.id === 'living' || map.id === 'trainer' || map.id === 'garage') {
      return starWeave(map, y, inset);
    }
    return mapLoop(map, y, inset, 'aisle');
  }
  if (kind === 'aisle' || kind === 'safe') {
    if (map.id === 'living') return livingLoop(map, y, inset);
    if (map.id === 'garage') return garageLoop(map, y, inset);
    if (map.id === 'warehouse') return warehouseWeave(map, y, inset);
    if (map.id === 'office') return officeLoop(map, y, inset);
    if (map.id === 'gym') return gymLoop(map, y, inset);
    if (map.id === 'trainer') return trainerLoop(map, y, inset);
  }
  return null;
}

function resampleClosed(pts, n) {
  if (!pts || pts.length < 2) return pts || [];
  const seg = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = dist3(a, b);
    seg.push({ a, b, d, start: total });
    total += d;
  }
  if (total < 1e-3) return pts.slice();
  const out = [];
  for (let i = 0; i < n; i++) {
    let u = (i / n) * total;
    if (u >= total) u = total - 1e-6;
    let s = seg[0];
    for (let k = 0; k < seg.length; k++) if (u >= seg[k].start) s = seg[k];
    const t = s.d < 1e-6 ? 0 : (u - s.start) / s.d;
    out.push({
      x: s.a.x + (s.b.x - s.a.x) * t,
      y: s.a.y + (s.b.y - s.a.y) * t,
      z: s.a.z + (s.b.z - s.a.z) * t,
    });
  }
  return out;
}

function placeClear(p, ry, size, map, boxes) {
  const inwardX = p.x === 0 ? 0 : -Math.sign(p.x);
  const inwardZ = p.z === 0 ? 0 : -Math.sign(p.z);
  const dirs = [
    [0, 0, 0],
    [inwardX, 0, 0], [0, 0, inwardZ], [inwardX, 0, inwardZ],
    [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0, 0.7], [-0.7, 0, 0.7], [0.7, 0, -0.7], [-0.7, 0, -0.7],
    [0, 0.55, 0], [0, -0.35, 0], [0, 0.9, 0],
  ];
  const steps = [0, 0.4, 0.85, 1.35, 1.9, 2.6, 3.3];
  const yLo = 1.55, yHi = Math.min(map.h * 0.42, 4.6);
  for (let s = 0; s < steps.length; s++) {
    for (let d = 0; d < dirs.length; d++) {
      const q = {
        x: p.x + dirs[d][0] * steps[s],
        y: clamp(p.y + dirs[d][1] * steps[s], yLo, yHi),
        z: p.z + dirs[d][2] * steps[s],
        ry, size, solid: true,
      };
      if (gateHasClearance(q, map, boxes)) return q;
    }
  }
  return null;
}

function thinSpacing(gates, minD) {
  if (gates.length < 2) return gates;
  const out = [gates[0]];
  for (let i = 1; i < gates.length; i++) {
    if (dist3(out[out.length - 1], gates[i]) >= minD) out.push(gates[i]);
  }
  while (out.length > 4 && dist3(out[out.length - 1], out[0]) < minD) out.pop();
  return out;
}

function finishGates(placed, size, map, boxes) {
  const out = [];
  for (let i = 0; i < placed.length; i++) {
    const n = placed[(i + 1) % placed.length];
    const ry = headingTo(placed[i], n);
    const hit = placeClear(placed[i], ry, size, map, boxes);
    if (!hit) continue;
    hit.ry = headingTo(hit, n);
    hit.size = size;
    hit.solid = true;
    out.push(hit);
  }
  const spaced = thinSpacing(out, minGateSpacing(map));
  if (spaced.length < 4) return [];
  for (let i = 0; i < spaced.length; i++) {
    const n = spaced[(i + 1) % spaced.length];
    const ry = headingTo(spaced[i], n);
    const hit = placeClear(spaced[i], ry, size, map, boxes) || spaced[i];
    hit.ry = +headingTo(hit, n).toFixed(3);
    hit.x = +hit.x.toFixed(2);
    hit.y = +hit.y.toFixed(2);
    hit.z = +hit.z.toFixed(2);
    hit.size = +size.toFixed(2);
    hit.solid = true;
    spaced[i] = hit;
  }
  return spaced;
}

function buildGatesFromPts(pts, size, map, boxes) {
  const placed = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], n = pts[(i + 1) % pts.length];
    const hit = placeClear(p, headingTo(p, n), size, map, boxes);
    if (hit) placed.push(hit);
  }
  return finishGates(thinSpacing(placed, minGateSpacing(map)), size, map, boxes);
}

function rotateStart(gates, map, boxes) {
  let best = 0, bestScore = -1e9;
  for (let i = 0; i < gates.length; i++) {
    const rot = gates.slice(i).concat(gates.slice(0, i));
    const t = { gates: rot, map: map.id };
    if (!padClear(t, map, boxes)) continue;
    const pad = startPad(t);
    const score = Math.min(map.w / 2 - Math.abs(pad.x), map.d / 2 - Math.abs(pad.z));
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best ? gates.slice(best).concat(gates.slice(0, best)) : gates;
}

function trackFromPts(pts, size, map, id, name, boxes) {
  const built = buildGatesFromPts(pts, size, map, boxes);
  if (built.length < 4) return null;
  const gates = rotateStart(built, map, boxes);
  const flags = [{
    x: +((gates[0].x + gates[Math.floor(gates.length / 2)].x) * 0.5).toFixed(2),
    y: +(gates[0].y + 0.35).toFixed(2),
    z: +((gates[0].z + gates[Math.floor(gates.length / 2)].z) * 0.5).toFixed(2),
    ry: 0,
  }];
  return normalizeTrack({ id, map: map.id, name, class: 'whoop', gates, flags });
}

function playableInset(map, size) {
  return (map.wall || 0.4) + size + size * 0.95 + 0.25;
}

function shapePts(kind, map, y, inset, size, rand) {
  const nHi = kind === 'weave' ? 14 : map.w >= 45 ? 12 : map.w >= 30 ? 10 : 8;
  if (kind === 'slalom') {
    const n = 6 + Math.floor(rand() * (nHi - 5));
    const amp = Math.min(map.w / 2 - inset - 0.5, (map.w < 30 ? 5.2 : 8.5) + rand() * 3);
    return slalomPts(map, y, n, inset, Math.max(2.2, amp));
  }
  if (kind === 'figure8' && map.w >= 24 && map.d >= 28) return figure8Pts(map, y, inset);
  if (kind === 'oval') {
    const n = 6 + Math.floor(rand() * (nHi - 5));
    return ovalPts(map, y, n, inset);
  }
  const loop = mapLoop(map, y, inset, kind);
  if (!loop) return ovalPts(map, y, 6, inset);
  const spacing = minGateSpacing(map);
  let len = 0;
  let spaced = true;
  for (let i = 0; i < loop.length; i++) {
    const d = dist3(loop[i], loop[(i + 1) % loop.length]);
    len += d;
    if (d < spacing) spaced = false;
  }
  if (kind === 'weave' && loop.length >= 8 && spaced) return loop;
  const nLo = kind === 'weave' ? 8 : 5;
  const n = clamp(Math.floor(len / spacing), nLo, nHi);
  return resampleClosed(loop, n);
}

function generateOnMap(seedKey, map, id, name) {
  const rand = mulberry32(hashStr(seedKey + '|g' + DAILY_GEN + '|' + map.id));
  const size = clamp(GATE_SIZE_MIN + rand() * (GATE_SIZE_MAX - GATE_SIZE_MIN), GATE_SIZE_MIN, GATE_SIZE_MAX);
  const y = clamp(map.h * 0.22, 1.85, 3.2);
  const inset = playableInset(map, size);
  const boxes = mapObstacles(map);
  const shapes = (map.id === 'warehouse' || map.id === 'office')
    ? ['aisle', 'safe']
    : (map.id === 'living' || map.id === 'trainer' || map.id === 'garage')
      ? ['weave', 'aisle', 'figure8']
      : ['aisle', 'oval', 'slalom', 'figure8'];
  const sizes = [
    size,
    clamp(size - 0.14, GATE_SIZE_MIN, GATE_SIZE_MAX),
    clamp((GATE_SIZE_MIN + GATE_SIZE_MAX) * 0.5, GATE_SIZE_MIN, GATE_SIZE_MAX),
  ];
  let best = null;
  for (let si = 0; si < sizes.length; si++) {
    const sz = sizes[si];
    const insetSz = playableInset(map, sz);
    const order = [];
    order.push(shapes[Math.floor(rand() * shapes.length)]);
    for (const s of shapes) if (!order.includes(s)) order.push(s);
    order.push('safe');
    for (let i = 0; i < order.length; i++) {
      const kind = order[i];
      const pts = shapePts(kind, map, y, insetSz, sz, rand);
      const track = trackFromPts(pts, sz, map, id, name, boxes);
      if (track && dailyTrackValid(track)) return track;
      if (track && !best) best = track;
      const fat = insetSz + 0.55;
      const retry = trackFromPts(shapePts(kind, map, y, fat, sz, rand), sz, map, id, name, boxes);
      if (retry && dailyTrackValid(retry)) return retry;
      if (retry && !best) best = retry;
    }
  }
  const fallback = trackFromPts(mapLoop(map, y, inset + 0.4, 'safe') || ovalPts(map, y, 6, inset + 0.6), size, map, id, name, boxes);
  if (fallback) return fallback;
  const last = buildGatesFromPts(ovalPts(map, y, 5, Math.max(inset, 4.4)), size, map, boxes);
  if (last.length >= 4) {
    return normalizeTrack({ id, map: map.id, name, class: 'whoop', gates: last, flags: [] });
  }
  return normalizeTrack({
    id, map: map.id, name, class: 'whoop',
    gates: finishGates(safeCourse(map, y, size), size, map, boxes),
    flags: [],
  });
}

function safeCourse(map, y, size) {
  const pts = mapLoop(map, y, playableInset(map, size) + 0.8, 'safe') || ovalPts(map, y, 5, 4.8);
  return pts.map((p, i) => {
    const n = pts[(i + 1) % pts.length];
    return { x: p.x, y: p.y, z: p.z, ry: headingTo(p, n), size, solid: true };
  });
}

export function dailyTrackInvalidReason(track) {
  let t;
  try { t = normalizeTrack(track); }
  catch (e) { return 'BAD TRACK'; }
  // A named Rig or House track (namedTrackOn) is drawn, not generated: valid
  // when its gates are one of LINE_GATES's. A generated Rig course (from
  // rigCourseTrack): when its gates are its chain's.
  if (LINE_GATES[t.map]) {
    const gates = JSON.stringify(t.gates);
    const named = Object.values(LINE_GATES[t.map]).some((src) => JSON.stringify(normalizeTrack(src).gates) === gates);
    const chain = t.map === 'rig' && rigChainOf(track);
    const generated = !!chain && JSON.stringify(normalizeTrack(rigCourseTrack(chain, t.id, t.name)).gates) === gates;
    return (named || generated) && t.class === 'whoop' ? '' : 'GATES';
  }
  const map = DAILY_MAPS.find((m) => m.id === t.map);
  if (!map) return 'MAP';
  if (t.class !== 'whoop') return 'CLASS';
  if (t.gates.length < 4 || t.gates.length > 14) return 'COUNT';
  const boxes = mapObstacles(map);
  const spacing = minGateSpacing(map);
  for (let i = 0; i < t.gates.length; i++) {
    const g = t.gates[i];
    if (g.size < GATE_SIZE_MIN - 0.04 || g.size > GATE_SIZE_MAX + 0.08) return 'SIZE';
    if (!g.solid) return 'SOLID';
    const prev = t.gates[(i + t.gates.length - 1) % t.gates.length];
    if (!gateHasClearance(g, map, boxes, prev)) return 'CLEAR ' + i;
    const nxt = t.gates[(i + 1) % t.gates.length];
    if (dist3(g, nxt) < spacing - 0.05) return 'SPACE ' + i;
    if (!segmentClear(g, nxt, map, boxes, Math.max(0.26, g.size * 0.26))) return 'PATH ' + i;
  }
  const metres = lapLengthMetres(t.gates);
  const range = dailyLapRange(map);
  if (metres < range.minM || metres > range.maxM) return 'LAP';
  if (!padClear(t, map, boxes)) return 'PAD';
  return '';
}

export function dailyTrackValid(track) {
  return dailyTrackInvalidReason(track) === '';
}

function seedPrefix() {
  return 'g' + DAILY_GEN + '|';
}

export function dailyTrackOnMap(seedKey, mapId, id, name) {
  const map = mapById(mapId);
  return generateOnMap(seedKey, map, id || ('gen-' + map.id), name || map.name);
}

// The Monday of an ISO week, as a UTC date.
export function weekMonday(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(week));
  if (!m) throw new Error('BAD WEEK');
  const jan4 = new Date(Date.UTC(+m[1], 0, 4));
  const monday1 = Date.UTC(+m[1], 0, 4 - ((jan4.getUTCDay() || 7) - 1));
  return new Date(monday1 + (+m[2] - 1) * 7 * 86400000).toISOString().slice(0, 10);
}

// A named track as a daily or weekly course: drawn from the map's tracks in
// the line pool on `day`, under the course's own id and name.
function namedTrackOn(map, day, seedKey, id, name) {
  const pool = dailyLinePool(day).filter((t) => t.map === map && LINE_GATES[map][t.id]);
  const line = pool[Math.floor(mulberry32(hashStr(seedKey))() * pool.length)];
  const src = LINE_GATES[map][line.id];
  return {
    id, map, name: name + ' · ' + line.name, class: 'whoop', line: line.id,
    start: { ...src.start }, gates: src.gates.map((g) => ({ ...g })), flags: [],
  };
}

export function dailyTrackFor(utc, now) {
  const day = utc || utcDateId(now);
  const id = dailyIdFor(day);
  const name = 'Daily ' + day.slice(5);
  const map = dailyMapFor(day);
  if (map === 'rig') return rigCourseTrack(rigCourseFor(day), id, name + ' · Rig mix');
  if (map === 'house') return namedTrackOn('house', day, seedPrefix() + 'daily|' + day, id, name);
  if (day >= RIG_DAILY_FROM) return namedTrackOn('rig', day, seedPrefix() + 'daily|' + day, id, name);
  const rand = mulberry32(hashStr(seedPrefix() + 'daily|' + day));
  const room = DAILY_MAPS[Math.floor(rand() * DAILY_MAPS.length)];
  return generateOnMap(seedPrefix() + 'daily|' + day, room, id, name);
}

export function weeklyTrackFor(week, now) {
  const w = String(week || utcWeekId(now)).replace(/-g\d+$/, '');
  const id = weeklyIdFor(w);
  const name = 'Week ' + w.replace('W', '');
  if (w >= RIG_GEN_WEEKLY_FROM) return rigCourseTrack(rigWeeklyCourse(w), id, name + ' · Rig mix');
  if (w >= RIG_WEEKLY_FROM) return namedTrackOn('rig', weekMonday(w), seedPrefix() + 'weekly|' + w, id, name);
  const rand = mulberry32(hashStr(seedPrefix() + 'weekly|' + w));
  const map = DAILY_MAPS[Math.floor(rand() * DAILY_MAPS.length)];
  return generateOnMap(seedPrefix() + 'weekly|' + w, map, id, name);
}

export function trackFromRetentionId(id, now) {
  if (isDailyTrackId(id)) return dailyTrackFor(id.slice(6), now);
  if (isWeeklyTrackId(id)) return weeklyTrackFor(weekFromTrackId(id) || id.slice(7), now);
  if (id === 'daily') return dailyTrackFor(utcDateId(now), now);
  if (id === 'weekly') return weeklyTrackFor(utcWeekId(now), now);
  return null;
}

export function ghostPayloadError(p, expectTrack) {
  if (!p || p.v !== 1 || !Array.isArray(p.samples) || p.samples.length < 2) return 'BAD GHOST CODE';
  const okLegacy = p.track === 0 || p.track === 1;
  const okNew = typeof p.track === 'string' && p.track.length > 0 && p.track.length < 48;
  if (!okLegacy && !okNew) return 'BAD GHOST TRACK';
  if (expectTrack !== null && expectTrack !== undefined) {
    const asLegacy = (id) => {
      if (id === 0 || id === '0' || id === 'city-loop') return 0;
      if (id === 1 || id === '1' || id === 'city-zigzag') return 1;
      return null;
    };
    const a = asLegacy(p.track), b = asLegacy(expectTrack);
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

function lapsFrom(samples, gates, startNext) {
  let next = startNext;
  let laps = 0;
  for (let i = 1; i < samples.length; i++) {
    const prev = { x: samples[i - 1][1], y: samples[i - 1][2], z: samples[i - 1][3] };
    const pos = { x: samples[i][1], y: samples[i][2], z: samples[i][3] };
    const hit = detectPassOrMiss(prev, pos, gates, next, LINE_SQUARE_HW);
    if (hit.type !== 'pass') continue;
    next = (next + 1) % gates.length;
    if (next === 0) laps++;
  }
  return laps;
}

export function countGhostLaps(samples, track) {
  const gates = (track.gates || []).map((g) => normalizeGate(g));
  if (gates.length < 2 || !samples || samples.length < 2) return 0;
  // Ghost recording starts at the gate-0 run start (next = 1) or includes that
  // pass (next = 0). Take the better sequential count.
  return Math.max(lapsFrom(samples, gates, 0), lapsFrom(samples, gates, 1));
}

// Closest approach of the segment a→b to the gate's centre.
function segmentGateDist(a, b, g) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = len2 > 0 ? ((g.x - a.x) * dx + (g.y - a.y) * dy + (g.z - a.z) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + dx * t - g.x, a.y + dy * t - g.y, a.z + dz * t - g.z);
}

// One step a→b of a line run passes gate g (lineRunPasses). A square gate:
// the step crosses its opening its own way; or, with slack, an end of the
// step lies within the slack of its plane, inside the opening, on a step that
// moves its way. The page checks every frame, so a quad whose centre went
// through the plane and back between two samples passed there.
function sweptGate(a, b, g, slack) {
  if (g.zone === 'square') {
    const way = squareCrossing(a, b, g, LINE_SQUARE_HW, slack);
    if (way) return !g.dir || way === g.dir;
    if (!(slack > 0)) return false;
    const c = Math.cos(g.ry || 0), s = Math.sin(g.ry || 0);
    const n = g.flat ? [0, 1, 0] : [s, 0, c];
    const moved = (b.x - a.x) * n[0] + (b.y - a.y) * n[1] + (b.z - a.z) * n[2];
    if (g.dir && !(moved * g.dir > 0)) return false;
    // A point within the slack of the plane: a short step through it along the facing crosses the opening.
    const near = (p) => squareCrossing(
      { x: p.x - n[0] * slack, y: p.y - n[1] * slack, z: p.z - n[2] * slack },
      { x: p.x + n[0] * slack, y: p.y + n[1] * slack, z: p.z + n[2] * slack }, g, LINE_SQUARE_HW, slack) !== 0;
    return near(a) || near(b);
  }
  return segmentGateDist(a, b, g) < g.r + slack;
}

// A line run (the page flies every track but the city loops as one pass,
// sim-tracks.js isLineTrackId): gate 0, then each gate in order to the last.
// The page counts a gate when the quad enters its sphere on any frame; the
// ghost has a sample every 67 ms or more, which at 48 u/s is 3.2 u, more than
// a small gate's sphere. So each step between samples is swept: it passes the
// next gate within its radius plus a quarter of the step, at most
// LINE_SWEEP_SLACK_MAX (the chord cuts the corner the quad flew), and any
// further gate on the same step within its radius alone. A square gate
// (squareCrossing) is passed the same way: the step crosses its opening, its
// own way, less the smallest class's half-width (LINE_SQUARE_HW) plus the
// slack. The page records the finish frame last, inside the last gate's
// sphere, so that is the finish.
// Returns the sample indices of the gate-0 pass and the finish, or -1, and
// in `at` the sample index each gate was passed on, in order.
export function lineRunPasses(samples, track) {
  const gates = ((track && track.gates) || []).map((g) => normalizeGate(g));
  const n = gates.length;
  const out = { start: -1, finish: -1, passed: 0, at: [] };
  if (n < 2 || !Array.isArray(samples) || samples.length < 2) return out;
  const at = (s) => ({ x: s[1], y: s[2], z: s[3] });
  const last = n - 1;
  const end = samples.length - 1;
  let next = 0;
  // The page's first sample is the frame the run starts on, inside gate 0.
  if (dist3(at(samples[0]), gates[0]) < gates[0].r + 0.05) { out.start = 0; next = 1; out.at.push(0); }
  for (let i = 1; i <= end && next < last; i++) {
    const a = at(samples[i - 1]), b = at(samples[i]);
    const slack = Math.min(dist3(a, b) * 0.25, LINE_SWEEP_SLACK_MAX);
    let credited = 0;
    while (next < last && sweptGate(a, b, gates[next], credited ? 0 : slack)) {
      if (next === 0) out.start = i;
      out.at.push(i);
      next++;
      credited++;
    }
  }
  out.passed = next;
  if (next === last && out.start >= 0 && out.start < end && dist3(at(samples[end]), gates[last]) < gates[last].r + 0.05) {
    out.finish = end;
    out.passed = n;
    out.at.push(end);
  }
  return out;
}

// A finished line run's splits: each gate after gate 0, its pass's ghost time
// from the gate-0 sample, ms (the last is the run's ghost time).
export function lineRunSplits(samples, pass) {
  if (!pass || pass.finish < 0 || !Array.isArray(pass.at)) return [];
  const t0 = samples[pass.start][0];
  return pass.at.slice(1).map((i) => Math.round(samples[i][0] - t0));
}

// A run flown by a test's pilot (sim.html _sim.setTestPilot): the page tags
// its ghost, and no board or shared line takes it.
export function isTestPilotGhost(ghost) {
  return !!(ghost && typeof ghost === 'object' && ghost.testPilot);
}

// The steps of a ghost (samples 30 ms apart or more) where the force on the
// quad is more than a whoop of the class can make (see FLIGHT_THRUST_MS2).
export function flightSpikes(samples, frameMm) {
  const thrust = FLIGHT_THRUST_MS2[classId(frameMm)] || FLIGHT_THRUST_MS2[65];
  const g = 9.81 * WS_PER_METRE;
  const pts = [];
  for (const p of samples || []) {
    if (!pts.length || p[0] - pts[pts.length - 1][0] >= 30) pts.push(p);
    else if (p === samples[samples.length - 1]) pts[pts.length - 1] = p;
  }
  let spikes = 0;
  let prev = null;
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i][0] - pts[i - 1][0]) / 1000;
    if (!(dt > 0)) continue;
    const v = { x: (pts[i][1] - pts[i - 1][1]) / dt, y: (pts[i][2] - pts[i - 1][2]) / dt, z: (pts[i][3] - pts[i - 1][3]) / dt, dt };
    if (prev) {
      const da = (prev.dt + v.dt) / 2;
      const fx = (v.x - prev.x) / da, fy = (v.y - prev.y) / da + g, fz = (v.z - prev.z) / da;
      const speedM = Math.hypot(v.x + prev.x, v.y + prev.y, v.z + prev.z) / 2 / WS_PER_METRE;
      const limit = WS_PER_METRE * FLIGHT_FORCE_MARGIN * (thrust + FLIGHT_DRAG_K * speedM * speedM);
      if (Math.hypot(fx, fy, fz) > limit) spikes++;
    }
    prev = v;
  }
  return spikes;
}

// A ghost's path: GHOST_PATH_POINTS points evenly spaced along it (by
// distance, so its times don't matter), to 0.01 u; null for one too short.
// The board keeps a top ghost's path beside it, so a copy check compares
// paths without parsing ghosts.
export const GHOST_PATH_POINTS = 64;
export function ghostPath(samples, n = GHOST_PATH_POINTS) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const s = (samples || []).filter((p) => Array.isArray(p) && p.length >= 4);
  if (s.length < 2) return null;
  const cum = [0];
  for (let i = 1; i < s.length; i++) cum.push(cum[i - 1] + Math.hypot(s[i][1] - s[i - 1][1], s[i][2] - s[i - 1][2], s[i][3] - s[i - 1][3]));
  const L = cum[cum.length - 1];
  if (!(L > 1)) return null;
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const d = L * k / (n - 1);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const f = cum[j + 1] > cum[j] ? (d - cum[j]) / (cum[j + 1] - cum[j]) : 0;
    out.push([1, 2, 3].map((c) => r2(s[j][c] + (s[j + 1][c] - s[j][c]) * f)));
  }
  return out;
}

// Mean distance (u) between two paths (ghostPath), Infinity if either is
// missing or they differ in length.
export function pathDistance(pa, pb) {
  if (!Array.isArray(pa) || !Array.isArray(pb) || !pa.length || pa.length !== pb.length) return Infinity;
  let sum = 0;
  for (let k = 0; k < pa.length; k++) sum += Math.hypot(pa[k][0] - pb[k][0], pa[k][1] - pb[k][1], pa[k][2] - pb[k][2]);
  return sum / pa.length;
}

// Mean distance (u) between two ghosts' paths, each resampled by distance
// along it to `n` points: small for the same flight however its times were
// changed. Infinity for a path too short to compare.
export function ghostPathDistance(a, b, n = 64) {
  return pathDistance(ghostPath(a, n), ghostPath(b, n));
}

function isCityLoopId(id) {
  return id === 0 || id === 1 || id === '0' || id === '1' || id === 'city-loop' || id === 'city-zigzag';
}

export function sampleSpeeds(samples) {
  const out = [];
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i][0] - samples[i - 1][0]) / 1000;
    if (dt <= 0) continue;
    const dist = Math.hypot(
      samples[i][1] - samples[i - 1][1],
      samples[i][2] - samples[i - 1][2],
      samples[i][3] - samples[i - 1][3],
    );
    out.push(dist / dt);
  }
  return out;
}

export function classId(frameMm) {
  const n = +frameMm;
  if (n === 75 || n === 85) return n;
  return 65;
}

export function classFromBuild(build) {
  if (!build || typeof build !== 'object') return null;
  if (build.frameMm == null && build.class == null) return null;
  return classId(build.frameMm != null ? build.frameMm : build.class);
}

export function validateSubmittedRun(input) {
  const src = input || {};
  const frameMm = classId(src.frameMm);
  const timeMs = +src.timeMs;
  const ghost = src.ghost;
  let track = src.track;
  if (typeof track === 'string') track = trackFromRetentionId(track);
  if (!track || typeof track !== 'object') return { ok: false, reason: 'NO TRACK' };
  try { track = normalizeTrack(track); }
  catch (e) { return { ok: false, reason: 'BAD TRACK' }; }

  if (src.threeD || (ghost && (ghost.threeD || ghost.mode3d))) {
    return { ok: false, reason: '3D MODE' };
  }

  const payloadErr = ghostPayloadError(ghost, track.id);
  if (payloadErr) return { ok: false, reason: payloadErr };

  const samples = ghost.samples;
  const line = !isCityLoopId(track.id);
  if (samples.length < 8) return { ok: false, reason: 'TOO FEW SAMPLES' };
  if (samples.length > (src.maxSamples || WEEKLY_GHOST_MAX_SAMPLES)) return { ok: false, reason: 'TOO MANY SAMPLES' };
  // minTimeMs: a builder track's floor is the Daily Line's (normalizeTrackSubmit).
  const minMs = Number.isFinite(src.minTimeMs) ? src.minTimeMs : 5000;
  if (!Number.isFinite(timeMs) || timeMs < minMs || timeMs > 180000) return { ok: false, reason: 'BAD TIME' };
  const span = samples[samples.length - 1][0] - samples[0][0];
  if (!line && Math.abs(span - timeMs) > 4000) return { ok: false, reason: 'TIME MISMATCH' };

  let lastT = samples[0][0];
  const maxV = CLASS_MAX_SPEED[frameMm];
  const maxGap = line ? LINE_MAX_GAP_MS / 1000 : 0.85;
  // Every step at most the class cap, allowing for the ghost's rounding
  // (positions to 0.01, times to 1 ms): a step of a few ms (the finish frame
  // just after a sample) would otherwise read fast.
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i][0] - lastT) / 1000;
    if (dt < 0) return { ok: false, reason: 'BAD TIMESTAMPS' };
    if (dt > maxGap) return { ok: false, reason: 'SPARSE SAMPLES' };
    const dist = Math.hypot(
      samples[i][1] - samples[i - 1][1],
      samples[i][2] - samples[i - 1][2],
      samples[i][3] - samples[i - 1][3],
    );
    if (dist > maxV * 1.08 * (dt + 0.001) + 0.04) return { ok: false, reason: 'SPEED LIMIT' };
    lastT = samples[i][0];
  }

  if (line) {
    // One pass, gates in order, ending on the finish frame (the page records
    // it last). Its time is the ghost's, from the gate-0 sample to the last
    // one, plus whole miss penalties.
    const pass = lineRunPasses(samples, track);
    if (pass.start < 0 || pass.finish < 0) return { ok: false, reason: 'INCOMPLETE LINE' };
    const raw = samples[pass.finish][0] - samples[pass.start][0];
    const extra = timeMs - raw;
    const misses = Math.round(extra / MISS_PENALTY_MS);
    if (misses < 0 || misses > 99 || Math.abs(extra - misses * MISS_PENALTY_MS) > LINE_TIME_TOL_MS) {
      return { ok: false, reason: 'TIME MISMATCH' };
    }
    return { ok: true, laps: 1, misses, frameMm, timeMs, trackId: track.id };
  }

  const laps = countGhostLaps(samples, track);
  if (laps < RUN_LAPS) return { ok: false, reason: 'INCOMPLETE LAPS' };
  return { ok: true, laps, frameMm, timeMs, trackId: track.id };
}

function nameCharOk(ch) {
  if (ch === ' ' || ch === '.' || ch === '-' || ch === '_') return true;
  try { return /\p{L}|\p{N}/u.test(ch); }
  catch (e) { return /[A-Za-z0-9]/.test(ch); }
}

export function sanitizePilotName(raw) {
  const chars = [];
  const src = String(raw == null ? 'PILOT' : raw).normalize('NFC');
  for (const ch of src) {
    if (nameCharOk(ch)) chars.push(ch);
    if (chars.length >= PILOT_NAME_MAX) break;
  }
  const s = chars.join('').trim();
  return s || 'PILOT';
}

export function escapeHtml(raw) {
  return String(raw == null ? '' : raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function parseMaybeJson(s) {
  try { return JSON.parse(s); }
  catch (e) { return null; }
}

export function shareTrackPayload(track) {
  const t = normalizeTrack(track);
  return {
    v: 1,
    id: t.id,
    n: t.name,
    m: t.map,
    g: t.gates.map((g) => [g.x, g.y, g.z, g.ry, g.size, g.solid ? 1 : 0]),
    f: (t.flags || []).map((f) => [f.x, f.y, f.z, f.ry]),
  };
}

export function fromShareTrackPayload(p) {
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

export function ghostFromObj(p) {
  const err = ghostPayloadError(p, null);
  if (err) throw new Error(err);
  return {
    v: 1,
    phys: p.phys,
    track: p.track,
    name: sanitizePilotName(p.name),
    lapTime: +p.lapTime || 0,
    samples: p.samples,
  };
}

export function encodeDuel({ ghost, track } = {}) {
  const g = ghostFromObj(ghost);
  const payload = { v: 1, k: DUEL_KIND, ghost: g };
  if (track) payload.track = shareTrackPayload(track);
  return SHARE_PREFIX + b64utf8(JSON.stringify(payload));
}

export function decodeQm2(code) {
  const s = String(code || '').trim();
  if (!s) throw new Error('PASTE A CODE FIRST');
  let p = null;
  if (s[0] === '{') p = parseMaybeJson(s);
  else {
    const body = s.indexOf(SHARE_PREFIX) === 0 ? s.slice(SHARE_PREFIX.length) : s;
    try { p = JSON.parse(utf8b64(body)); }
    catch (e) { p = null; }
  }
  if (!p || p.v !== 1) throw new Error('BAD CODE');
  if (p.k === DUEL_KIND || p.kind === DUEL_KIND) {
    const ghost = ghostFromObj(p.ghost || p);
    let track = null;
    if (p.track && p.track.g) track = fromShareTrackPayload(p.track);
    else if (ghost.track != null) track = trackFromRetentionId(ghost.track);
    return { type: 'duel', ghost, track };
  }
  if (Array.isArray(p.g)) {
    return { type: 'track', track: fromShareTrackPayload(p) };
  }
  if (Array.isArray(p.samples)) {
    return { type: 'ghost', ghost: ghostFromObj(p) };
  }
  throw new Error('BAD CODE');
}

export function decodeDuel(code) {
  const r = decodeQm2(code);
  if (r.type !== 'duel' && r.type !== 'ghost') throw new Error('NOT A DUEL CODE');
  return r;
}

export function duelResult(playerMs, rivalMs) {
  const a = +playerMs, b = +rivalMs;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) {
    return { kind: 'done', deltaMs: 0, text: 'RUN ' + a };
  }
  const delta = a - b;
  if (delta < 0) return { kind: 'win', deltaMs: delta, text: 'DUEL WIN −' + fmtMs(-delta) };
  if (delta > 0) return { kind: 'lose', deltaMs: delta, text: 'DUEL LOSS +' + fmtMs(delta) };
  return { kind: 'tie', deltaMs: 0, text: 'DUEL TIE' };
}

export function fmtMs(ms) {
  const n = Math.max(0, Math.round(+ms || 0));
  const m = Math.floor(n / 60000);
  const s = Math.floor((n % 60000) / 1000);
  const cs = Math.floor((n % 1000) / 10);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

export function emptyDaily() {
  return { v: 1, streak: 0, bestStreak: 0, lastUtc: null, bestByDay: {}, playsByDay: {} };
}

export function normalizeDaily(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = emptyDaily();
  out.streak = Math.max(0, Math.min(3650, num(src.streak, 0) | 0));
  out.bestStreak = Math.max(out.streak, Math.min(3650, num(src.bestStreak, 0) | 0));
  if (typeof src.lastUtc === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.lastUtc)) out.lastUtc = src.lastUtc;
  if (src.bestByDay && typeof src.bestByDay === 'object') {
    for (const [k, v] of Object.entries(src.bestByDay)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(+v) && +v > 0) out.bestByDay[k] = +v;
    }
  }
  if (src.playsByDay && typeof src.playsByDay === 'object') {
    for (const [k, v] of Object.entries(src.playsByDay)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(+v) && +v > 0) out.playsByDay[k] = +v | 0;
    }
  }
  return out;
}

function storageOf(storage) {
  return storage || (typeof localStorage !== 'undefined' ? localStorage : null);
}

export function loadDaily(storage, now, skipReset) {
  const store = storageOf(storage);
  if (!store) {
    const empty = normalizeDaily(emptyDaily());
    return skipReset ? empty : applyMissedDayReset(empty, now).progress;
  }
  try {
    const raw = store.getItem(DAILY_KEY);
    const parsed = raw ? normalizeDaily(JSON.parse(raw)) : normalizeDaily(emptyDaily());
    if (skipReset) return parsed;
    return applyMissedDayReset(parsed, now).progress;
  } catch (e) {
    return normalizeDaily(emptyDaily());
  }
}

export function saveDaily(progress, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(DAILY_KEY, JSON.stringify(normalizeDaily(progress)));
    return true;
  } catch (e) {
    return false;
  }
}

export function applyMissedDayReset(progress, now) {
  const p = normalizeDaily(progress);
  const today = utcDateId(now);
  if (!p.lastUtc) return { progress: p, reset: false };
  if (p.lastUtc === today || addUtcDays(p.lastUtc, 1) === today) {
    return { progress: p, reset: false };
  }
  if (p.streak === 0) return { progress: p, reset: false };
  p.streak = 0;
  return { progress: p, reset: true };
}

export function syncDailyStreak(storage, now) {
  const store = storageOf(storage);
  const applied = applyMissedDayReset(loadDaily(store, now, true), now);
  if (applied.reset) saveDaily(applied.progress, store);
  return applied;
}

export function recordDailyFinish(progress, { utc, timeMs, trackId } = {}, now) {
  const p = normalizeDaily(progress);
  const today = utcDateId(now);
  const day = utc || today;
  const t = +timeMs;
  if (!Number.isFinite(t) || t <= 0) return { progress: p, improved: false, streak: p.streak, counted: false };
  if (day !== today) return { progress: p, improved: false, streak: p.streak, counted: false };
  if (trackId && trackId !== dailyIdFor(today)) {
    return { progress: p, improved: false, streak: p.streak, counted: false };
  }
  p.playsByDay[day] = (p.playsByDay[day] || 0) + 1;
  let improved = false;
  if (!p.bestByDay[day] || t < p.bestByDay[day]) {
    p.bestByDay[day] = t;
    improved = true;
  }
  if (p.lastUtc !== day) {
    if (p.lastUtc && addUtcDays(p.lastUtc, 1) === day) p.streak = (p.streak || 0) + 1;
    else p.streak = 1;
    p.lastUtc = day;
  }
  if (p.streak > p.bestStreak) p.bestStreak = p.streak;
  return { progress: p, improved, streak: p.streak, bestMs: p.bestByDay[day], counted: true };
}

export function dailyLineBoardKey(day) {
  return 'D' + String(day || '');
}

export function isDailyLineBoardKey(week) {
  return typeof week === 'string' && /^D\d{4}-\d{2}-\d{2}$/.test(week);
}

// The D1 key a board is stored and read under: the ISO week, or the Daily
// Line's 'D' + day, and the physics version. Rows written before a PHYS_VER
// bump stay in D1 under the old key, unlisted, and a pilot's old faster time
// no longer blocks a new one: the bump starts every board clean.
export function boardKeyFor(week) {
  return String(week || '') + '.p' + PHYS_VER;
}

// ---------- Custom track boards (builder tracks, #trk= links) ----------
// A builder track has no id the Worker can trust (a link can carry any), so
// its board is keyed by the track itself: customBoardKey hashes the map and
// the gates and adds PHYS_VER, like boardKeyFor. The Worker computes it from
// the track a run is submitted with, never from anything the client names.
// Gates are rounded to 0.01 u (positions, size) and 0.001 rad (ry) first: the
// builder places and drags to 0.01 u and turns in 15 degree steps, so no edit
// is lost, and a float that went through a share code, JSON or a storage
// round trip lands on the same key.
export const CUSTOM_TRACK_MIN_GATES = 3;
// The longest canonical share code (QM2., base64) a board will key: twice the
// 2000-character link limit (sim-share.js LINE_URL_MAX), about 65 gates and a
// name. A track past it still flies and keeps its local best; it gets no
// online board, and a submit can't store a big blob in D1.
export const CUSTOM_TRACK_CODE_MAX = 4096;
// 'c.' + 16 hex + '.p' + PHYS_VER.
export const CUSTOM_BOARD_KEY_RE = /^c\.[0-9a-f]{16}\.p[1-9][0-9]{0,3}$/;
// The ids the page gives builder tracks (sim-tracks.js: 'custom-' + time,
// 'custom-shared-' + hash, 'custom-' + index): always a one-pass line run.
export const CUSTOM_TRACK_ID_RE = /^custom-[A-Za-z0-9_-]{1,40}$/;

function roundTo(v, dp) {
  const k = 10 ** dp;
  const r = Math.round(v * k) / k;
  return r === 0 ? 0 : r; // never -0 in the JSON
}

// The canonical form the key hashes: [map, [[x, y, z, ry, size, solid]...]],
// and a square gate (normalizeGate) one more entry, ['s', open, flat, dir],
// so every ring-only track keeps its key. The id, the name and the flags are
// not part of it.
export function customTrackCanon(track) {
  const t = normalizeTrack(track);
  return JSON.stringify([String(t.map), t.gates.map((g) => {
    const row = [roundTo(g.x, 2), roundTo(g.y, 2), roundTo(g.z, 2), roundTo(g.ry, 3), roundTo(g.size, 2), g.solid ? 1 : 0];
    if (g.zone === 'square') row.push(['s', roundTo(g.open, 3), g.flat ? 1 : 0, g.dir]);
    return row;
  })]);
}

export async function customBoardKey(track) {
  const hex = await hashPilotToken(customTrackCanon(track)); // SHA-256 hex (crypto.subtle)
  return 'c.' + hex.slice(0, 16) + '.p' + PHYS_VER;
}

// The track's share code (the builder's QM2. format), as the Worker stores it.
export function customTrackCode(track) {
  return SHARE_PREFIX + b64utf8(JSON.stringify(shareTrackPayload(track)));
}

// The maps the builder builds on (sim-tracks.js MAPS ids; this file has no
// imports, and tools/test_sim_track_boards.mjs keeps the two in step).
export const CUSTOM_TRACK_MAPS = Object.freeze(['rig', 'house', 'depot', 'bando', 'city', 'living', 'garage', 'warehouse', 'backyard', 'office', 'gym', 'trainer', 'room', 'playground']);
// Gate sizes and places a builder track can have (the builder's are 1.8 u
// indoors and 7 u in the city, on maps well inside 400 u), and no more gates
// or flags than a code within CUSTOM_TRACK_CODE_MAX can hold: a gate costs at
// least about 21 code characters, a flag about 12. Checked on the raw counts
// before anything is built from them.
export const CUSTOM_GATE_SIZE_MIN = 0.5;
export const CUSTOM_GATE_SIZE_MAX = 8;
export const CUSTOM_TRACK_XZ_MAX = 400;
export const CUSTOM_TRACK_Y_MIN = -5;
export const CUSTOM_TRACK_Y_MAX = 300;
export const CUSTOM_TRACK_GATES_SCAN_MAX = 200;
export const CUSTOM_TRACK_FLAGS_SCAN_MAX = 400;

// What keeps a track (normalized) off the boards, or null: a map the builder
// has not got, a gate of a size or in a place it can't make, or two gates in a
// row whose spheres touch (a quad hovering there would pass both at once:
// every gate has to be flown to).
export function customTrackProblem(track) {
  if (!track || typeof track.map !== 'string' || !CUSTOM_TRACK_MAPS.includes(track.map)) return 'BAD MAP';
  const gates = track.gates || [];
  for (const g of gates) {
    if (!(g.size >= CUSTOM_GATE_SIZE_MIN && g.size <= CUSTOM_GATE_SIZE_MAX)) return 'BAD GATE';
    if (Math.abs(g.x) > CUSTOM_TRACK_XZ_MAX || Math.abs(g.z) > CUSTOM_TRACK_XZ_MAX ||
      !(g.y >= CUSTOM_TRACK_Y_MIN && g.y <= CUSTOM_TRACK_Y_MAX)) return 'BAD GATE';
  }
  for (let i = 1; i < gates.length; i++) {
    const a = gates[i - 1], b = gates[i];
    if (dist3(a, b) < gateRadius(a) + gateRadius(b) + 0.1) return 'GATES TOO CLOSE';
  }
  return null;
}

// Whether a track (by id) gets a custom board: a builder track, not a built-in
// course, a daily, a weekly or a room's.
export function isCustomBoardTrackId(id) {
  return CUSTOM_TRACK_ID_RE.test(String(id == null ? '' : id));
}

// POST /api/track/submit, checked: the track is the one submitted (its own
// id, at least CUSTOM_TRACK_MIN_GATES gates, its code at most
// CUSTOM_TRACK_CODE_MAX), the run is a valid one-pass run of it
// (validateSubmittedRun on the whole track), and the board key is computed
// here. A key in the body is ignored.
export async function normalizeTrackSubmit(body) {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'BAD JSON' };
  const frameMm = classId(body.frameMm || body.class);
  const builtClass = classFromBuild(body.build);
  if (builtClass != null && builtClass !== frameMm) return { ok: false, reason: 'CLASS MISMATCH' };
  const raw = body.track;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'NO TRACK' };
  // Counts first: a body can carry many thousands of gates, and no code that
  // fits CUSTOM_TRACK_CODE_MAX holds that many.
  if ((Array.isArray(raw.gates) && raw.gates.length > CUSTOM_TRACK_GATES_SCAN_MAX) ||
    (Array.isArray(raw.flags) && raw.flags.length > CUSTOM_TRACK_FLAGS_SCAN_MAX)) return { ok: false, reason: 'TRACK TOO BIG' };
  // The map as sent (normalizeTrack would fill a missing one in).
  if (typeof raw.map !== 'string' || !CUSTOM_TRACK_MAPS.includes(raw.map)) return { ok: false, reason: 'BAD MAP' };
  let track;
  try { track = normalizeTrack(raw); }
  catch (e) { return { ok: false, reason: 'BAD TRACK' }; }
  if (!isCustomBoardTrackId(track.id)) return { ok: false, reason: 'NOT A CUSTOM TRACK' };
  if (track.gates.length < CUSTOM_TRACK_MIN_GATES) return { ok: false, reason: 'TOO FEW GATES' };
  const problem = customTrackProblem(track);
  if (problem) return { ok: false, reason: problem };
  let code;
  try { code = customTrackCode(track); }
  catch (e) { return { ok: false, reason: 'BAD TRACK' }; }
  if (code.length > CUSTOM_TRACK_CODE_MAX) return { ok: false, reason: 'TRACK TOO BIG' };
  const name = sanitizePilotName(body.name);
  const timeMs = +body.timeMs;
  const ghost = body.ghost;
  const bad = ghostPayloadError(ghost, null);
  if (bad) return { ok: false, reason: bad };
  if (isTestPilotGhost(ghost)) return { ok: false, reason: 'TEST PILOT' };
  if (ghost.phys !== PHYS_VER) return { ok: false, reason: 'PHYS MISMATCH' };
  if (isPaceBotGhost(ghost, track)) return { ok: false, reason: 'PACE BOT' };
  // A builder track can be a few gates across a room: the Daily Line's
  // floor, not the weekly course's 5 s.
  const checked = validateSubmittedRun({ ghost, track, frameMm, timeMs, threeD: body.threeD, minTimeMs: DAILY_LINE_MIN_MS });
  if (!checked.ok) return checked;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  return {
    ok: true,
    key: await customBoardKey(track),
    code,
    map: String(track.map),
    gates: track.gates.length,
    frameMm,
    name,
    timeMs: timeMs | 0,
    trackId: track.id,
    token,
  };
}

// The local board (shown when the online one is empty) is kept per physics
// version the same way, under its own storage key: the rows under BOARD_KEY
// (phys 3 and before) are left unread, and an old page still open in a tab
// can never write into the current version's board.
export function boardStoreKey() {
  return BOARD_KEY + '.p' + PHYS_VER;
}

export function dailyLineFor(utc, now) {
  const day = utc || utcDateId(now);
  const rand = mulberry32(hashStr('daily-line|v1|' + day));
  const tracks = dailyLinePool(day);
  const t = tracks[Math.floor(rand() * tracks.length)];
  const mods = DAILY_LINE_MODS;
  const useMod = rand() < 0.42;
  const mod = useMod ? mods[1 + Math.floor(rand() * (mods.length - 1))] : mods[0];
  return {
    date: day,
    id: 'daily-line-' + day,
    trackId: t.id,
    map: t.map,
    name: t.name,
    gates: t.gates,
    modifier: mod.id,
    modifierName: mod.name,
  };
}

export function dailyLineMeta(id) {
  for (let i = 0; i < DAILY_LINE_TRACKS.length; i++) {
    if (DAILY_LINE_TRACKS[i].id === id) return DAILY_LINE_TRACKS[i];
  }
  return null;
}

export function emptyDailyLine() {
  return { v: 1, days: {} };
}

export function normalizeDailyLine(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = emptyDailyLine();
  const days = src.days && typeof src.days === 'object' ? src.days : {};
  for (const [day, row] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row || typeof row !== 'object') continue;
    const timeMs = +row.timeMs;
    if (!Number.isFinite(timeMs) || timeMs <= 0) continue;
    const splits = Array.isArray(row.splits)
      ? row.splits.map((n) => +n).filter((n) => Number.isFinite(n) && n > 0)
      : [];
    out.days[day] = {
      timeMs: timeMs | 0,
      trackId: String(row.trackId || ''),
      splits,
    };
  }
  return out;
}

export function loadDailyLine(storage) {
  const store = storageOf(storage);
  if (!store) return emptyDailyLine();
  try {
    const raw = store.getItem(DAILY_LINE_KEY);
    if (!raw) return emptyDailyLine();
    return normalizeDailyLine(JSON.parse(raw));
  } catch (e) {
    return emptyDailyLine();
  }
}

export function saveDailyLine(progress, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(DAILY_LINE_KEY, JSON.stringify(normalizeDailyLine(progress)));
    return true;
  } catch (e) {
    return false;
  }
}

export function recordDailyLineFinish(progress, { utc, timeMs, trackId, splits } = {}, now) {
  const p = normalizeDailyLine(progress);
  const today = utcDateId(now);
  const day = utc || today;
  const t = +timeMs;
  const challenge = dailyLineFor(day, now);
  if (!Number.isFinite(t) || t <= 0) return { progress: p, improved: false, counted: false };
  if (day !== today) return { progress: p, improved: false, counted: false };
  if (trackId && trackId !== challenge.trackId) return { progress: p, improved: false, counted: false };
  let improved = false;
  const prev = p.days[day];
  if (!prev || t < prev.timeMs) {
    p.days[day] = {
      timeMs: t | 0,
      trackId: challenge.trackId,
      splits: Array.isArray(splits) ? splits.map((n) => +n | 0) : (prev && prev.splits) || [],
    };
    improved = true;
  }
  return { progress: p, improved, counted: true, bestMs: p.days[day].timeMs };
}

export function dailyLineRank(entries, name, timeMs) {
  const rows = (entries || []).slice().sort((a, b) => a.timeMs - b.timeMs);
  const who = sanitizePilotName(name);
  const time = +timeMs;
  let rank = 1;
  for (const r of rows) {
    if (r.name === who && +r.timeMs === time) return { rank, of: rows.length, listed: true };
    rank += 1;
  }
  let insert = 1;
  for (const r of rows) {
    if (+r.timeMs < time) insert += 1;
  }
  return { rank: insert, of: rows.length + (Number.isFinite(time) && time > 0 ? 1 : 0), listed: false };
}

export function validateDailyLineRun(input) {
  const src = input || {};
  const challenge = src.challenge || dailyLineFor(src.date || src.utc, src.now);
  const timeMs = +src.timeMs;
  const splits = Array.isArray(src.splits) ? src.splits : [];
  const ghost = src.ghost;
  if (!challenge || !challenge.trackId) return { ok: false, reason: 'NO LINE' };
  if (src.trackId && src.trackId !== challenge.trackId) return { ok: false, reason: 'TRACK MISMATCH' };
  if (src.threeD || (ghost && (ghost.threeD || ghost.mode3d))) return { ok: false, reason: '3D MODE' };
  if (!Number.isFinite(timeMs) || timeMs < DAILY_LINE_MIN_MS) return { ok: false, reason: 'TOO FAST' };
  if (timeMs > DAILY_LINE_MAX_MS) return { ok: false, reason: 'TOO SLOW' };
  const need = challenge.gates - 1;
  if (splits.length !== need) return { ok: false, reason: 'SPLIT COUNT' };
  let sum = 0;
  for (let i = 0; i < splits.length; i++) {
    const s = +splits[i];
    if (!Number.isFinite(s) || s <= 50 || s > timeMs) return { ok: false, reason: 'BAD SPLIT' };
    if (i && s + sum <= sum) return { ok: false, reason: 'SPLITS NOT MONOTONIC' };
    sum += s;
  }
  if (sum > timeMs + 80) return { ok: false, reason: 'SPLITS OVER TIME' };
  if (sum < timeMs * 0.35) return { ok: false, reason: 'SPLITS UNDER TIME' };
  const payloadErr = ghostPayloadError(ghost, challenge.trackId);
  if (payloadErr) return { ok: false, reason: payloadErr };
  const samples = ghost.samples;
  if (samples.length < 8 || samples.length > DAILY_LINE_GHOST_MAX + 8) return { ok: false, reason: 'GHOST COUNT' };
  const span = samples[samples.length - 1][0] - samples[0][0];
  if (span < DAILY_LINE_MIN_MS - 200) return { ok: false, reason: 'GHOST SHORT' };
  if (Math.abs(span - timeMs) > 8000) return { ok: false, reason: 'TIME MISMATCH' };
  let lastT = samples[0][0];
  const frameMm = classId(src.frameMm);
  const maxV = CLASS_MAX_SPEED[frameMm] || CLASS_MAX_SPEED[65];
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i][0] - lastT) / 1000;
    if (dt < 0) return { ok: false, reason: 'BAD TIMESTAMPS' };
    if (dt > 1.2) return { ok: false, reason: 'SPARSE SAMPLES' };
    if (dt > 0) {
      const dist = Math.hypot(
        samples[i][1] - samples[i - 1][1],
        samples[i][2] - samples[i - 1][2],
        samples[i][3] - samples[i - 1][3],
      );
      if (dist / dt > maxV * 1.15) return { ok: false, reason: 'SPEED LIMIT' };
    }
    lastT = samples[i][0];
  }
  return { ok: true, timeMs: timeMs | 0, trackId: challenge.trackId, date: challenge.date, frameMm };
}

export function normalizeDailyLineSubmit(body, now) {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'BAD JSON' };
  const today = utcDateId(now);
  const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : today;
  if (day !== today) return { ok: false, reason: 'BAD DAY' };
  const challenge = dailyLineFor(day, now);
  const frameMm = classId(body.frameMm || body.class);
  const builtClass = classFromBuild(body.build);
  if (builtClass != null && builtClass !== frameMm) return { ok: false, reason: 'CLASS MISMATCH' };
  const name = sanitizePilotName(body.name);
  const givenId = submittedTrackId(body.track) || String(body.trackId || '');
  if (givenId && givenId !== challenge.trackId) return { ok: false, reason: 'TRACK MISMATCH' };
  const ghost = body.ghost;
  if (isTestPilotGhost(ghost)) return { ok: false, reason: 'TEST PILOT' };
  if (ghost && ghost.phys != null && ghost.phys !== PHYS_VER) return { ok: false, reason: 'PHYS MISMATCH' };
  const checked = validateDailyLineRun({
    challenge,
    timeMs: body.timeMs,
    splits: body.splits,
    ghost,
    trackId: givenId || challenge.trackId,
    frameMm,
    threeD: body.threeD,
    now,
  });
  if (!checked.ok) return checked;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  return {
    ok: true,
    day,
    week: dailyLineBoardKey(day),
    frameMm,
    name,
    timeMs: checked.timeMs,
    trackId: challenge.trackId,
    token,
  };
}

// ---- Built-in track boards (the public maps' races) ----
// The Worker passes the tracks (sim-builtin-boards.js BUILTIN_BOARD_TRACKS,
// generated from tracks/*.json); this file has no imports. A board is keyed
// by the track's geometry as a builder track's is (customTrackCanon): 'b.' +
// 16 hex of SHA-256 + '.p' + PHYS_VER, so an edit to a track's gates starts
// its boards clean. The run is checked against the Worker's copy of the
// track; a client sends only the track's id and the hash of the gates it
// flew (builtinTrackHash), and a hash that is not the Worker's (a stale page,
// a track changed under a built-in id) is refused.
export const BUILTIN_BOARD_KEY_RE = /^b\.[0-9a-f]{16}\.p[1-9][0-9]{0,3}$/;
// A built-in board keeps this many rows per class, and the full ghost of this
// many (the rest keep time, splits and the ghost's digest).
export const BUILTIN_BOARD_ROWS = 200;
export const BUILTIN_BOARD_GHOSTS = 10;

// A board's floor: the time to fly the gate path (gate 0's centre to each
// next gate's, to the last) at the class's speed cap (CLASS_MAX_SPEED) the
// whole way, x BUILTIN_FLOOR_MARGIN, in ms. From the track's gates alone, so
// the page and the Worker (which bundles this file) compute the same one. A
// run faster than it (timeMs < floor) is held for review: the Worker keeps it
// apart, out of every public list, until approved (DEPLOY.md).
export const BUILTIN_FLOOR_MARGIN = 1.10;
export function builtinFloorMs(track, frameMm) {
  const gates = track && Array.isArray(track.gates) ? track.gates : [];
  let path = 0;
  for (let i = 1; i < gates.length; i++) path += dist3(gates[i - 1], gates[i]);
  return Math.round((path / CLASS_MAX_SPEED[classId(frameMm)]) * 1000 * BUILTIN_FLOOR_MARGIN);
}

export async function builtinTrackHash(track) {
  return (await hashPilotToken(customTrackCanon(track))).slice(0, 16);
}

export async function builtinBoardKey(track) {
  return 'b.' + (await builtinTrackHash(track)) + '.p' + PHYS_VER;
}

// The built-in track an id names, or null. With a class, null too when the
// track's map has no board for it (boardClassesFor: no 85 on the Playground).
export function builtinBoardTrack(tracks, id, frameMm) {
  const want = String(id == null ? '' : id);
  const t = (tracks || []).find((x) => x.id === want) || null;
  return t && frameMm != null && !boardClassesFor(t.map).includes(classId(frameMm)) ? null : t;
}

// POST /api/builtin/submit, checked: { track: id (or {id}), trackHash,
// frameMm, name, timeMs, ghost, build, token }. The name is returned as sent:
// the Worker checks it (sim-pilot-names.js) and claims it.
export async function normalizeBuiltinSubmit(body, tracks) {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'BAD JSON' };
  const frameMm = classId(body.frameMm || body.class);
  const builtClass = classFromBuild(body.build);
  if (builtClass != null && builtClass !== frameMm) return { ok: false, reason: 'CLASS MISMATCH' };
  const raw = builtinBoardTrack(tracks, submittedTrackId(body.track) || body.trackId, frameMm);
  if (!raw) return { ok: false, reason: 'NO BOARD' };
  let track;
  try { track = normalizeTrack(raw); }
  catch (e) { return { ok: false, reason: 'BAD TRACK' }; }
  const hash = await builtinTrackHash(track);
  if (body.trackHash !== hash) return { ok: false, reason: 'TRACK CHANGED' };
  const ghost = body.ghost;
  const bad = ghostPayloadError(ghost, track.id);
  if (bad) return { ok: false, reason: bad };
  if (isTestPilotGhost(ghost)) return { ok: false, reason: 'TEST PILOT' };
  if (ghost.phys !== PHYS_VER) return { ok: false, reason: 'PHYS MISMATCH' };
  if (isPaceBotGhost(ghost, track)) return { ok: false, reason: 'PACE BOT' };
  const timeMs = +body.timeMs;
  const checked = validateSubmittedRun({ ghost, track, frameMm, timeMs, threeD: body.threeD, minTimeMs: DAILY_LINE_MIN_MS, maxSamples: BUILTIN_GHOST_MAX_SAMPLES });
  if (!checked.ok) return checked;
  // At the page's rate, so a turn is seen (a forger's sparse samples spread it).
  const steps = [];
  for (let i = 1; i < ghost.samples.length; i++) steps.push(ghost.samples[i][0] - ghost.samples[i - 1][0]);
  steps.sort((a, b) => a - b);
  if (steps[Math.floor(steps.length / 2)] > BUILTIN_STEP_MEDIAN_MS) return { ok: false, reason: 'SPARSE SAMPLES' };
  // Flown as a whoop flies (flightSpikes): on these boards only for now,
  // until real runs show how often an honest one scrapes a wall.
  if (flightSpikes(ghost.samples, frameMm) > flightSpikesMax(track.gates.length)) return { ok: false, reason: 'IMPLAUSIBLE FLIGHT' };
  const splits = lineRunSplits(ghost.samples, lineRunPasses(ghost.samples, track));
  const floorMs = builtinFloorMs(track, frameMm);
  return {
    ok: true,
    key: 'b.' + hash + '.p' + PHYS_VER,
    trackId: track.id,
    frameMm,
    name: typeof body.name === 'string' ? body.name : '',
    timeMs: timeMs | 0,
    floorMs,
    held: (timeMs | 0) < floorMs,
    misses: checked.misses | 0,
    splits,
    token: typeof body.token === 'string' ? body.token.trim() : '',
  };
}

// A ghost's digest: its positions to 5 cm, in order, without its times or
// name: the same flight resubmitted (a shared run, under another name) has
// the same digest. 16 hex of SHA-256.
export async function ghostDigest(ghost) {
  const s = (ghost && Array.isArray(ghost.samples)) ? ghost.samples : [];
  const q = (v) => Math.round(+v * 20);
  const text = s.map((p) => q(p[1]) + ',' + q(p[2]) + ',' + q(p[3])).join(';');
  return (await hashPilotToken(text)).slice(0, 16);
}

export function emptyBoard() {
  return { v: 1, weeks: {} };
}

export function normalizeBoard(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = emptyBoard();
  const weeks = src.weeks && typeof src.weeks === 'object' ? src.weeks : {};
  for (const [week, classes] of Object.entries(weeks)) {
    if (!/^\d{4}-W\d{2}$/.test(week) || !classes || typeof classes !== 'object') continue;
    out.weeks[week] = { 65: [], 75: [], 85: [] };
    for (const c of CLASS_IDS) {
      const list = Array.isArray(classes[c]) ? classes[c] : (Array.isArray(classes[String(c)]) ? classes[String(c)] : []);
      const rows = [];
      for (const row of list) {
        if (!row || !Number.isFinite(+row.timeMs) || +row.timeMs <= 0) continue;
        rows.push({
          name: sanitizePilotName(row.name),
          timeMs: +row.timeMs | 0,
          trackId: String(row.trackId || ''),
          at: num(row.at, 0),
        });
      }
      rows.sort((a, b) => a.timeMs - b.timeMs);
      out.weeks[week][c] = rows.slice(0, 20);
    }
  }
  return out;
}

export function loadBoard(storage) {
  const store = storageOf(storage);
  if (!store) return emptyBoard();
  try {
    const raw = store.getItem(boardStoreKey());
    if (!raw) return emptyBoard();
    return normalizeBoard(JSON.parse(raw));
  } catch (e) {
    return emptyBoard();
  }
}

export function saveBoard(board, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(boardStoreKey(), JSON.stringify(normalizeBoard(board)));
    return true;
  } catch (e) {
    return false;
  }
}

export function recordLocalBoard(board, { week, frameMm, name, timeMs, trackId, at } = {}) {
  const b = normalizeBoard(board);
  const w = week || utcWeekId();
  const c = classId(frameMm);
  if (!b.weeks[w]) b.weeks[w] = { 65: [], 75: [], 85: [] };
  const row = {
    name: sanitizePilotName(name),
    timeMs: +timeMs | 0,
    trackId: String(trackId || ''),
    at: at || Date.now(),
  };
  const list = b.weeks[w][c].filter((r) => r.name !== row.name);
  list.push(row);
  list.sort((a, b2) => a.timeMs - b2.timeMs);
  b.weeks[w][c] = list.slice(0, 20);
  return b;
}

export function boardRows(board, week, frameMm) {
  const b = normalizeBoard(board);
  const w = week || utcWeekId();
  const c = classId(frameMm);
  return (b.weeks[w] && b.weeks[w][c]) || [];
}

export function isLocalHost(loc) {
  if (!loc) return false;
  const host = String(loc.hostname || loc.host || '').split(':')[0].toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
}

export function allowedOriginList(spec) {
  const raw = spec == null || spec === '' ? DEFAULT_ALLOWED_ORIGIN : String(spec);
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

export function pickCorsOrigin(spec, requestOrigin) {
  const list = allowedOriginList(spec);
  if (list.includes('*')) return requestOrigin || '*';
  if (requestOrigin && list.includes(requestOrigin)) return requestOrigin;
  return list[0] || DEFAULT_ALLOWED_ORIGIN;
}

export function leaderboardUrl(storage, loc) {
  const place = loc || (typeof location !== 'undefined' ? location : null);
  try {
    if (isLocalHost(place)) {
      const search = place && (place.search || '');
      if (search) {
        const q = new URLSearchParams(search.startsWith('?') ? search : '?' + search).get('lb');
        if (q && /^https:\/\//i.test(q)) return q.replace(/\/$/, '');
      }
    }
  } catch (e) { /* ignore */ }
  const store = storageOf(storage);
  try {
    const s = store && store.getItem(LEADERBOARD_URL_KEY);
    if (s && /^https:\/\//i.test(s)) return s.replace(/\/$/, '');
  } catch (e) { /* ignore */ }
  return String(LEADERBOARD_URL || '').replace(/\/$/, '');
}

function randomHex(n) {
  const bytes = new Uint8Array(n);
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else {
    for (let i = 0; i < n; i++) bytes[i] = (Math.random() * 256) | 0;
  }
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

export function issuePilotToken(storage) {
  const store = storageOf(storage);
  try {
    const existing = store && store.getItem(PILOT_TOKEN_KEY);
    if (existing && /^[a-f0-9]{32,64}$/i.test(existing)) return existing;
  } catch (e) { /* ignore */ }
  const token = randomHex(16);
  try { if (store) store.setItem(PILOT_TOKEN_KEY, token); }
  catch (e) { /* ignore */ }
  return token;
}

export async function hashPilotToken(token) {
  const text = String(token || '');
  const bytes = new TextEncoder().encode(text);
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c && c.subtle && typeof c.subtle.digest === 'function') {
    const buf = await c.subtle.digest('SHA-256', bytes);
    const arr = new Uint8Array(buf);
    let hex = '';
    for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
    return hex;
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(text).digest('hex');
}

export function onlineBoardsEnabled(url) {
  return !!(url && /^https:\/\//i.test(url));
}

export function medalCount(medals, need) {
  const src = medals && typeof medals === 'object' ? medals : {};
  const rank = MEDAL_RANK[need] || 0;
  let n = 0;
  for (const v of Object.values(src)) {
    if ((MEDAL_RANK[v] || 0) >= rank) n++;
  }
  return n;
}

export function bestDailyMs(daily) {
  const p = normalizeDaily(daily);
  let best = null;
  for (const v of Object.values(p.bestByDay)) {
    if (best == null || v < best) best = v;
  }
  return best;
}

export function isSkinUnlocked(skin, { medals, daily } = {}) {
  const rule = (skin && skin.unlock) || { type: 'always' };
  if (rule.type === 'always') return true;
  const d = normalizeDaily(daily);
  if (rule.type === 'streak') return (d.bestStreak || d.streak || 0) >= rule.days;
  if (rule.type === 'dailyMs') {
    const best = bestDailyMs(d);
    return best != null && best <= rule.ms;
  }
  if (rule.type === 'medals') return medalCount(medals, rule.medal) >= rule.count;
  return false;
}

export function skinUnlockLabel(skin) {
  const rule = (skin && skin.unlock) || { type: 'always' };
  if (rule.type === 'always') return 'Free';
  if (rule.type === 'streak') return rule.days + '-day streak';
  if (rule.type === 'dailyMs') return 'Daily under ' + fmtMs(rule.ms);
  if (rule.type === 'medals') {
    const n = rule.count;
    const word = n === 1 ? 'medal' : 'medals';
    return n + ' ' + rule.medal + ' ' + word;
  }
  return 'Locked';
}

export function skinHex(n) {
  return '#' + (Number(n) >>> 0).toString(16).padStart(6, '0');
}

function hexRgb(n) {
  const v = Number(n) >>> 0;
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

export function colorLum(n) {
  const { r, g, b } = hexRgb(n);
  const chan = (c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

function mixHex(a, b, t) {
  const A = hexRgb(a);
  const B = hexRgb(b);
  const r = Math.round(A.r + (B.r - A.r) * t);
  const g = Math.round(A.g + (B.g - A.g) * t);
  const bl = Math.round(A.b + (B.b - A.b) * t);
  return (r << 16) | (g << 8) | bl;
}

// Dark frames vanish on the Skins panel (#15171D). Lift them toward paper
// cream so the swatch still reads as a ducted whoop. 3D craft keeps pal.frame.
const SWATCH_PAPER = 0xf2f0ea;
const SWATCH_MIN_LUM = 0.14;

export function skinSwatchStroke(skin) {
  const pal = skinPalette(skin);
  const frame = pal.frame;
  if (colorLum(frame) >= SWATCH_MIN_LUM) return frame;
  let t = 0.42;
  let stroke = mixHex(frame, SWATCH_PAPER, t);
  while (colorLum(stroke) < SWATCH_MIN_LUM && t < 0.85) {
    t += 0.08;
    stroke = mixHex(frame, SWATCH_PAPER, t);
  }
  return stroke;
}

export function skinPalette(skin) {
  const s = skin || SKINS[0];
  return {
    canopy: s.canopy,
    body: s.body,
    frame: s.frame != null ? s.frame : s.body,
    prop: s.prop != null ? s.prop : s.canopy,
    led: s.led != null ? s.led : s.canopy,
    trail: s.trail != null ? s.trail : s.canopy,
  };
}

export function skinCssVars(skin) {
  const pal = skinPalette(skin);
  return '--sk-frame:' + skinHex(pal.frame)
    + ';--sk-stroke:' + skinHex(skinSwatchStroke(skin))
    + ';--sk-canopy:' + skinHex(pal.canopy)
    + ';--sk-prop:' + skinHex(pal.prop)
    + ';--sk-led:' + skinHex(pal.led)
    + ';--sk-body:' + skinHex(pal.body)
    + ';--sk-trail:' + skinHex(pal.trail);
}

export function skinMiniMarkup() {
  const ducts = [[20, 20], [60, 20], [20, 60], [60, 60]];
  let svg = '<svg class="skin-mini" viewBox="0 0 80 80" aria-hidden="true">';
  for (const [cx, cy] of ducts) {
    svg += '<circle class="sk-prop" cx="' + cx + '" cy="' + cy + '" r="11"/>';
    let blades = '';
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      blades += 'M' + cx + ' ' + cy + 'L'
        + (cx + Math.cos(a) * 11).toFixed(1) + ' '
        + (cy + Math.sin(a) * 11).toFixed(1);
    }
    svg += '<path class="sk-blade" d="' + blades + '"/>';
    svg += '<circle class="sk-duct-edge" cx="' + cx + '" cy="' + cy + '" r="16"/>';
    svg += '<circle class="sk-duct" cx="' + cx + '" cy="' + cy + '" r="16"/>';
    svg += '<circle class="sk-led" cx="' + cx + '" cy="' + (cy + 13) + '" r="2.4"/>';
  }
  svg += '<path class="sk-frame-edge" d="M28 28 L52 52 M52 28 L28 52"/>';
  svg += '<path class="sk-frame" d="M28 28 L52 52 M52 28 L28 52"/>';
  svg += '<ellipse class="sk-body" cx="40" cy="42" rx="9" ry="7"/>';
  svg += '<ellipse class="sk-canopy" cx="40" cy="36" rx="8" ry="7"/>';
  svg += '<circle class="sk-lens" cx="40" cy="30" r="2.2"/>';
  svg += '</svg>';
  return svg;
}

export function unlockedSkins(progress) {
  return SKINS.filter((s) => isSkinUnlocked(s, progress));
}

export function skinById(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function loadSkinId(storage) {
  const store = storageOf(storage);
  if (!store) return 'stock';
  try {
    const id = store.getItem(SKIN_KEY);
    return SKINS.some((s) => s.id === id) ? id : 'stock';
  } catch (e) {
    return 'stock';
  }
}

export function saveSkinId(id, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(SKIN_KEY, skinById(id).id);
    return true;
  } catch (e) {
    return false;
  }
}

export function resolveSkin(id, progress) {
  const skin = skinById(id);
  if (isSkinUnlocked(skin, progress)) return skin;
  return SKINS[0];
}

export function loadCanopyOn(storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    return store.getItem(CANOPY_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function saveCanopyOn(on, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(CANOPY_KEY, on ? '1' : '0');
    return true;
  } catch (e) {
    return false;
  }
}

// Garage kit: canopy / frame / prop paint + one of four original canopy
// silhouettes. Stored only under WHOOP_KIT_KEY. Shapes are QuadMath originals
// (deformed sphere layouts), not imported meshes.
export const CANOPY_SHAPES = Object.freeze(['dome', 'wedge', 'bullet', 'flat']);
export const KIT_CANOPY_COLORS = Object.freeze([
  0xff4d1a, 0x3ddc97, 0x00e5ff, 0xf2f0ea, 0xb14eff, 0xffc857,
]);
export const KIT_FRAME_COLORS = Object.freeze([
  0x1a1d24, 0x3a3f4a, 0xe8e9ed, 0xff4d1a, 0x2a4a3a, 0x7a5130,
]);
export const KIT_PROP_COLORS = Object.freeze([
  0xff4d1a, 0x00e5ff, 0xf2f0ea, 0x3ddc97, 0x1a1d24, 0x7ec8e3,
]);
export const REPLAY_GHOST_HZ = 30;
export const REPLAY_GHOST_MAX = 900;
export const REPLAY_CLIP_MS = 10000;

export function clampKitColor(n, fallback) {
  const v = Number(n);
  const fb = (fallback >>> 0) & 0xffffff;
  if (!Number.isFinite(v)) return fb;
  return (v >>> 0) & 0xffffff;
}

export function defaultWhoopKit() {
  return {
    v: WHOOP_KIT_VER,
    canopy: 0xff4d1a,
    frame: 0x1a1d24,
    prop: 0xff4d1a,
    shape: 'dome',
  };
}

export function normalizeWhoopKit(raw) {
  const d = defaultWhoopKit();
  if (!raw || typeof raw !== 'object') return d;
  const shape = CANOPY_SHAPES.includes(raw.shape) ? raw.shape : d.shape;
  return {
    v: WHOOP_KIT_VER,
    canopy: clampKitColor(raw.canopy, d.canopy),
    frame: clampKitColor(raw.frame, d.frame),
    prop: clampKitColor(raw.prop, d.prop),
    shape,
  };
}

export function loadWhoopKit(storage) {
  const store = storageOf(storage);
  if (!store) return defaultWhoopKit();
  try {
    const raw = store.getItem(WHOOP_KIT_KEY);
    if (!raw) return defaultWhoopKit();
    return normalizeWhoopKit(JSON.parse(raw));
  } catch (e) {
    return defaultWhoopKit();
  }
}

export function saveWhoopKit(kit, storage) {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(WHOOP_KIT_KEY, JSON.stringify(normalizeWhoopKit(kit)));
    return true;
  } catch (e) {
    return false;
  }
}

export function applyWhoopKitToSkin(skin, kit) {
  const s = skin || SKINS[0];
  const k = normalizeWhoopKit(kit);
  return {
    id: s.id,
    name: s.name,
    vibe: s.vibe,
    unlock: s.unlock,
    canopy: k.canopy,
    body: s.body,
    frame: k.frame,
    prop: k.prop,
    led: k.canopy,
    trail: k.canopy,
  };
}

export function canopyShapeLayout(shape) {
  const id = CANOPY_SHAPES.includes(shape) ? shape : 'dome';
  if (id === 'wedge') {
    return { id, sx: 0.92, sy: 0.22, sz: 1.72, x: 0, y: 0.052, z: -0.10, rx: 0.22 };
  }
  if (id === 'bullet') {
    return { id, sx: 0.52, sy: 0.36, sz: 2.05, x: 0, y: 0.056, z: -0.14, rx: 0 };
  }
  if (id === 'flat') {
    return { id, sx: 1.05, sy: 0.16, sz: 1.18, x: 0, y: 0.046, z: -0.04, rx: 0 };
  }
  return { id: 'dome', sx: 0.72, sy: 0.42, sz: 1.45, x: 0, y: 0.062, z: -0.07, rx: 0 };
}

export function applyCraftCanopyShape(group, shape) {
  if (!group) return null;
  const L = canopyShapeLayout(shape);
  const kids = group.children || [];
  let mesh = kids.find((o) => o && o.userData && o.userData.craftRole === 'canopyBody');
  if (!mesh && group.traverse) {
    group.traverse((o) => {
      if (!mesh && o && o.userData && o.userData.craftRole === 'canopyBody') mesh = o;
    });
  }
  if (!mesh) return L;
  if (mesh.scale && mesh.scale.set) mesh.scale.set(L.sx, L.sy, L.sz);
  if (mesh.position && mesh.position.set) mesh.position.set(L.x, L.y, L.z);
  if (mesh.rotation) mesh.rotation.x = L.rx;
  mesh.userData.canopyShape = L.id;
  return L;
}

function quatRotateVec(q, x, y, z, out) {
  const dest = out || { x: 0, y: 0, z: 0 };
  const qx = q && Number.isFinite(q.x) ? q.x : 0;
  const qy = q && Number.isFinite(q.y) ? q.y : 0;
  const qz = q && Number.isFinite(q.z) ? q.z : 0;
  const qw = q && Number.isFinite(q.w) ? q.w : 1;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  dest.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  dest.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  dest.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return dest;
}

export function replayChaseOffset(q, out) {
  return quatRotateVec(q, 0, 0.48, 1.55, out);
}

export function replayOrbitOffset(elapsedMs, out) {
  const dest = out || { x: 0, y: 0, z: 0 };
  const t = (Number(elapsedMs) || 0) / 1000;
  const r = 1.85;
  dest.x = Math.sin(t * 0.55) * r;
  dest.y = 0.62;
  dest.z = Math.cos(t * 0.55) * r;
  return dest;
}

export function replayDurationMs(samples) {
  if (!samples || !samples.length) return 0;
  const a = Number(samples[0][0]) || 0;
  const b = Number(samples[samples.length - 1][0]) || 0;
  return Math.max(0, b - a);
}

export function replayClipSpan(samples, startMs, durMs) {
  const dur = Number(durMs) > 0 ? Number(durMs) : REPLAY_CLIP_MS;
  if (!samples || !samples.length) return { start: 0, end: 0, samples: [] };
  const first = Number(samples[0][0]) || 0;
  const last = Number(samples[samples.length - 1][0]) || 0;
  let start = Number(startMs);
  if (!Number.isFinite(start)) start = first;
  start = Math.max(first, Math.min(start, last));
  const end = Math.min(last, start + dur);
  const slice = [];
  for (const s of samples) {
    const t = Number(s[0]) || 0;
    if (t >= start && t <= end) slice.push(s);
  }
  return { start, end, samples: slice };
}

export function canRecordClip(env) {
  const g = env || (typeof globalThis !== 'undefined' ? globalThis : {});
  const Rec = g.MediaRecorder;
  if (!Rec) return false;
  if (typeof Rec.isTypeSupported === 'function') {
    return Rec.isTypeSupported('video/webm;codecs=vp9')
      || Rec.isTypeSupported('video/webm;codecs=vp8')
      || Rec.isTypeSupported('video/webm');
  }
  return true;
}

// Thin FPV lip only. No overhead box. Pieces sit on the live frustum so a
// 110° camera cannot fill the screen the way the old 0.13–0.15 m boxes did.
export const CANOPY_DIST = 0.12;
export const CANOPY_LIP_SCREEN = 0.04;
export const CANOPY_LIP_SCREEN_MAX = 0.06;

export function canopyViewHalfHeight(fovDeg, dist) {
  const d = Number(dist);
  const fov = Number(fovDeg);
  if (!(d > 0) || !Number.isFinite(fov)) return 0;
  return d * Math.tan((fov * Math.PI / 180) / 2);
}

export function canopyViewBottomY(fovDeg, dist) {
  return -canopyViewHalfHeight(fovDeg, dist);
}

export function canopyFpvVisible(state) {
  const s = state || {};
  return !!s.on && !s.menuOpen && !s.lookSpot && !s.replay && !s.builder && !s.chase;
}

export function craftChaseVisible(state) {
  const s = state || {};
  if (s.builder || s.lookSpot) return false;
  return !!s.chase || !!s.menuOpen || !!s.replay;
}

function canopyCam(opts) {
  const o = opts || {};
  const fov = Number(o.fov);
  const aspect = Number(o.aspect);
  const dist = Number(o.dist);
  return {
    fov: Number.isFinite(fov) && fov > 0 ? fov : 110,
    aspect: Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9,
    dist: Number.isFinite(dist) && dist > 0 ? dist : CANOPY_DIST,
  };
}

export function layoutCanopyPieces(opts) {
  const { fov, aspect, dist } = canopyCam(opts);
  const halfH = canopyViewHalfHeight(fov, dist);
  const halfW = halfH * aspect;
  const lipFrac = Math.min(
    CANOPY_LIP_SCREEN_MAX,
    opts && Number.isFinite(Number(opts.lipScreen)) && Number(opts.lipScreen) > 0
      ? Number(opts.lipScreen)
      : CANOPY_LIP_SCREEN,
  );
  const lipH = 2 * halfH * lipFrac;
  const lipW = 2 * halfW * 1.04;
  const lipD = Math.min(0.005, dist * 0.04);
  const lipY = canopyViewBottomY(fov, dist) + lipH / 2;
  const ductR = Math.min(0.005, lipH * 0.3);
  // Sit fully below the frustum so they cannot cover the FPV view.
  const ductY = canopyViewBottomY(fov, dist + lipD) - ductR * 3;
  const ductX = halfW * 0.72;
  return {
    fov,
    aspect,
    dist,
    lip: { x: 0, y: lipY, z: -dist, sx: lipW, sy: lipH, sz: lipD },
    ducts: [
      { x: -ductX, y: ductY, z: -dist, r: ductR, len: lipD },
      { x: ductX, y: ductY, z: -dist, r: ductR, len: lipD },
    ],
  };
}

function projectNdc(x, y, z, fovDeg, aspect) {
  const d = -z;
  const halfH = canopyViewHalfHeight(fovDeg, d);
  if (!(halfH > 0) || !(d > 0)) return null;
  return { x: x / (halfH * aspect), y: y / halfH };
}

export function boxNdcCoverage(box, fovDeg, aspect) {
  if (!box) return 0;
  const sx = Number(box.sx) || 0, sy = Number(box.sy) || 0, sz = Number(box.sz) || 0;
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let any = false;
  for (const dx of [-hx, hx]) {
    for (const dy of [-hy, hy]) {
      for (const dz of [-hz, hz]) {
        const p = projectNdc(box.x + dx, box.y + dy, box.z + dz, fovDeg, aspect);
        if (!p) continue;
        any = true;
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  if (!any) return 0;
  const w = Math.max(0, Math.min(1, maxX) - Math.max(-1, minX));
  const h = Math.max(0, Math.min(1, maxY) - Math.max(-1, minY));
  return (w * h) / 4;
}

export function canopyPieceCoverage(opts) {
  const L = layoutCanopyPieces(opts);
  const fov = L.fov;
  const aspect = L.aspect;
  const lip = boxNdcCoverage(L.lip, fov, aspect);
  const ducts = L.ducts.map((d) => boxNdcCoverage({
    x: d.x, y: d.y, z: d.z, sx: d.r * 2, sy: d.r * 2, sz: d.len,
  }, fov, aspect));
  return { lip, ducts, max: Math.max(lip, ...ducts) };
}

export function layoutCanopyGroup(group, camera) {
  if (!group) return null;
  const L = layoutCanopyPieces({
    fov: camera && camera.fov,
    aspect: camera && camera.aspect,
    dist: camera && camera.userData && camera.userData.canopyDist,
  });
  const kids = group.children || [];
  for (const o of kids) {
    const role = o.userData && o.userData.canopyRole;
    if (role === 'lip' && L.lip) {
      o.position.set(L.lip.x, L.lip.y, L.lip.z);
      if (o.scale && o.scale.set) o.scale.set(L.lip.sx, L.lip.sy, L.lip.sz);
    } else if (role === 'duct') {
      const side = o.userData.canopySide < 0 ? 0 : 1;
      const d = L.ducts[side];
      o.position.set(d.x, d.y, d.z);
      if (o.scale && o.scale.set) o.scale.set(d.r, d.len, d.r);
    }
  }
  return L;
}

export function makeCanopyGroup(THREE, skin) {
  const pal = skinPalette(skin || SKINS[0]);
  const g = new THREE.Group();
  g.name = 'qmCanopy';
  const lip = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: pal.canopy, emissive: pal.led, emissiveIntensity: 1.15, roughness: 0.42, metalness: 0.12,
    }),
  );
  lip.name = 'qmCanopyLip';
  lip.userData.skinPart = 'canopy';
  lip.userData.looksSkip = true;
  lip.userData.canopyRole = 'lip';
  g.add(lip);
  for (const side of [-1, 1]) {
    const duct = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 8),
      new THREE.MeshStandardMaterial({ color: pal.body, roughness: 0.5, metalness: 0.18 }),
    );
    duct.name = side < 0 ? 'qmCanopyDuctL' : 'qmCanopyDuctR';
    duct.rotation.z = Math.PI / 2;
    duct.userData.skinPart = 'body';
    duct.userData.looksSkip = true;
    duct.userData.canopyRole = 'duct';
    duct.userData.canopySide = side;
    g.add(duct);
  }
  layoutCanopyGroup(g, { fov: 110, aspect: 16 / 9 });
  g.visible = false;
  return g;
}

function skipLooks(o) {
  o.userData.looksSkip = true;
  o.castShadow = false;
  o.receiveShadow = false;
}

export function makeCraftGroup(THREE, skin) {
  const pal = skinPalette(skin || SKINS[0]);
  const g = new THREE.Group();
  g.name = 'qmCraft';
  const side = THREE.DoubleSide != null ? THREE.DoubleSide : 2;
  const frameMat = new THREE.MeshStandardMaterial({
    color: pal.frame, emissive: pal.frame, emissiveIntensity: 0.08, roughness: 0.5, metalness: 0.22, side,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: pal.body, roughness: 0.52, metalness: 0.14,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: pal.prop, emissive: pal.prop, emissiveIntensity: 0.16, roughness: 0.46, metalness: 0.04,
  });
  const blurMat = new THREE.MeshStandardMaterial({
    color: pal.prop, emissive: pal.prop, emissiveIntensity: 0.1, roughness: 0.9, metalness: 0,
    transparent: true, opacity: 0.3, side, depthWrite: false,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: pal.canopy, emissive: pal.canopy, emissiveIntensity: 0.28, roughness: 0.36, metalness: 0.08,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: pal.led, emissive: pal.led, emissiveIntensity: 2.2, roughness: 0.28, metalness: 0.08, side,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x14161c, emissive: 0x1a2430, emissiveIntensity: 0.28, roughness: 0.22, metalness: 0.35,
  });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8), bodyMat);
  hub.userData.skinPart = 'body';
  skipLooks(hub);
  g.add(hub);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), canopyMat);
  const dome = canopyShapeLayout('dome');
  canopy.scale.set(dome.sx, dome.sy, dome.sz);
  canopy.position.set(dome.x, dome.y, dome.z);
  canopy.userData.skinPart = 'canopy';
  canopy.userData.craftRole = 'canopyBody';
  skipLooks(canopy);
  g.add(canopy);
  const camHouse = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.05), bodyMat);
  camHouse.position.set(0, 0.048, -0.175);
  camHouse.userData.skinPart = 'body';
  skipLooks(camHouse);
  g.add(camHouse);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 8), lensMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0.048, -0.205);
  lens.userData.skinPart = 'body';
  skipLooks(lens);
  g.add(lens);
  const armGeo = new THREE.BoxGeometry(0.055, 0.034, 0.34);
  const ductGeo = new THREE.CylinderGeometry(0.275, 0.255, 0.085, 12, 1, true);
  const bladeGeo = new THREE.BoxGeometry(0.18, 0.008, 0.032);
  const capGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.016, 8);
  const ledGeo = new THREE.CylinderGeometry(0.262, 0.248, 0.014, 12, 1, true);
  const blurGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.006, 12);
  const spread = 0.3;
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const c of corners) {
    const x = c[0] * spread;
    const z = c[1] * spread;
    const arm = new THREE.Mesh(armGeo, frameMat);
    arm.position.set(x * 0.5, 0, z * 0.5);
    arm.rotation.y = Math.atan2(c[0], c[1]);
    arm.userData.skinPart = 'frame';
    skipLooks(arm);
    g.add(arm);
    const duct = new THREE.Mesh(ductGeo, frameMat);
    duct.position.set(x, 0.015, z);
    duct.userData.skinPart = 'frame';
    duct.userData.craftRole = 'duct';
    skipLooks(duct);
    g.add(duct);
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(x, -0.036, z);
    led.userData.skinPart = 'led';
    skipLooks(led);
    g.add(led);
    const prop = new THREE.Group();
    prop.position.set(x, 0.02, z);
    prop.userData.spin = true;
    skipLooks(prop);
    const cap = new THREE.Mesh(capGeo, propMat);
    cap.userData.skinPart = 'prop';
    skipLooks(cap);
    prop.add(cap);
    for (let i = 0; i < 3; i++) {
      const ang = i * Math.PI * 2 / 3;
      const blade = new THREE.Mesh(bladeGeo, propMat);
      blade.rotation.y = ang;
      blade.position.set(Math.cos(ang) * 0.09, 0, -Math.sin(ang) * 0.09);
      blade.userData.skinPart = 'prop';
      blade.userData.craftRole = 'blade';
      skipLooks(blade);
      prop.add(blade);
    }
    const blur = new THREE.Mesh(blurGeo, blurMat);
    blur.userData.skinPart = 'prop';
    blur.userData.propBlur = true;
    blur.visible = false;
    skipLooks(blur);
    prop.add(blur);
    g.add(prop);
  }
  g.visible = false;
  g.userData.keepInScene = true;
  g.userData.looksSkip = true;
  return g;
}

export const TRAIL_POINTS = 24;

export function makeSkinTrail(THREE, skin) {
  const pal = skinPalette(skin || SKINS[0]);
  const n = TRAIL_POINTS;
  const pos = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (geo.setDrawRange) geo.setDrawRange(0, 0);
  const mat = new THREE.LineBasicMaterial({
    color: pal.trail, transparent: true, opacity: 0.72, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.name = 'qmSkinTrail';
  line.frustumCulled = false;
  line.visible = false;
  line.userData.skinPart = 'trail';
  line.userData.looksSkip = true;
  line.userData.keepInScene = true;
  return { line, pos, n, len: 0, geo };
}

export function pushSkinTrail(trail, x, y, z) {
  if (!trail || !trail.pos) return;
  const n = trail.n;
  if (trail.len < n) {
    const i = trail.len * 3;
    trail.pos[i] = x;
    trail.pos[i + 1] = y;
    trail.pos[i + 2] = z;
    trail.len += 1;
  } else {
    trail.pos.copyWithin(0, 3);
    const i = (n - 1) * 3;
    trail.pos[i] = x;
    trail.pos[i + 1] = y;
    trail.pos[i + 2] = z;
  }
  if (trail.geo && trail.geo.attributes && trail.geo.attributes.position) {
    trail.geo.attributes.position.needsUpdate = true;
  }
  if (trail.geo && trail.geo.setDrawRange) trail.geo.setDrawRange(0, trail.len);
}

export function clearSkinTrail(trail) {
  if (!trail) return;
  trail.len = 0;
  if (trail.geo && trail.geo.setDrawRange) trail.geo.setDrawRange(0, 0);
}

export function tintGroup(group, skin) {
  if (!group || !skin) return;
  const pal = skinPalette(skin);
  group.traverse((o) => {
    if (!o.material) return;
    const part = o.userData && o.userData.skinPart;
    const mat = o.material;
    if (part === 'canopy' && mat.color) {
      mat.color.setHex(pal.canopy);
      if (mat.emissive) mat.emissive.setHex(pal.canopy);
    }
    if (part === 'body' && mat.color) mat.color.setHex(pal.body);
    if ((part === 'frame' || part === 'duct') && mat.color) {
      mat.color.setHex(pal.frame);
      if (mat.emissive) mat.emissive.setHex(pal.frame);
    }
    if (part === 'prop' && mat.color) {
      mat.color.setHex(pal.prop);
      if (mat.emissive) mat.emissive.setHex(pal.prop);
    }
    if (part === 'led' && mat.color) {
      mat.color.setHex(pal.led);
      if (mat.emissive) mat.emissive.setHex(pal.led);
    }
    if (part === 'trail' && mat.color) mat.color.setHex(pal.trail);
  });
}

function catmullPt(P, i, t) {
  const n = P.length;
  const p0 = P[(i - 1 + n) % n], p1 = P[i % n], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

function pacePositions(gates, speed, hz, laps) {
  const P = (gates || []).map((g) => ({ x: g.x, y: g.y, z: g.z }));
  const n = P.length;
  if (n < 2 || !(speed > 0) || !(hz > 0)) return [];
  const pts = [];
  const totalSegs = (laps || RUN_LAPS) * n - 1;
  for (let s = 0; s < totalSegs; s++) {
    for (let k = 0; k < 40; k++) pts.push(catmullPt(P, s % n, k / 40));
  }
  pts.push({ x: P[totalSegs % n].x, y: P[totalSegs % n].y, z: P[totalSegs % n].z });
  const d = [];
  for (let i = 0; i < pts.length - 1; i++) {
    d.push(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y, pts[i + 1].z - pts[i].z));
  }
  const cum = [0];
  for (const x of d) cum.push(cum[cum.length - 1] + x);
  const L = cum[cum.length - 1];
  const T = L / speed;
  const samples = [];
  let idx = 0;
  for (let t = 0; t <= T + 1e-9; t += 1 / hz) {
    const s = Math.min(t * speed, L);
    while (idx < d.length - 1 && cum[idx + 1] < s) idx++;
    const f = d[idx] > 0 ? (s - cum[idx]) / d[idx] : 0;
    const p = pts[idx];
    const q = pts[idx + 1] || p;
    samples.push([
      Math.round(t * 1000),
      Math.round((p.x + (q.x - p.x) * f) * 100) / 100,
      Math.round((p.y + (q.y - p.y) * f) * 100) / 100,
      Math.round((p.z + (q.z - p.z) * f) * 100) / 100,
    ]);
  }
  return samples;
}

function positionsMatch(a, b, tol) {
  const n = Math.min(a.length, b.length);
  if (n < 8) return false;
  if (Math.abs(a.length - b.length) > 3) return false;
  const step = Math.max(1, Math.floor(n / 16));
  let hits = 0, checks = 0;
  for (let i = 0; i < n; i += step) {
    checks++;
    const dx = a[i][1] - b[i][1], dy = a[i][2] - b[i][2], dz = a[i][3] - b[i][3];
    if (Math.hypot(dx, dy, dz) <= tol) hits++;
  }
  return checks > 0 && hits / checks >= 0.9;
}

// laps: the pace path to compare with; a line track's is one pass (the city
// loops' three).
export function isPaceBotGhost(ghost, track, laps) {
  if (!ghost || !Array.isArray(ghost.samples) || ghost.samples.length < 8) return false;
  const paceLaps = laps > 0 ? laps : (track && !isCityLoopId(track.id) ? 1 : RUN_LAPS);
  const name = String(ghost.name || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (name === 'PACE BOT' || name === 'PACE') return true;
  const gates = track && track.gates;
  if (!gates || gates.length < 2) return false;
  let dist = 0;
  const samples = ghost.samples;
  for (let i = 1; i < samples.length; i++) {
    dist += Math.hypot(
      samples[i][1] - samples[i - 1][1],
      samples[i][2] - samples[i - 1][2],
      samples[i][3] - samples[i - 1][3],
    );
  }
  const span = (samples[samples.length - 1][0] - samples[0][0]) / 1000;
  const speedGuess = span > 0 ? dist / span : 0;
  const dt = samples.length > 1 ? (samples[1][0] - samples[0][0]) : 0;
  const hzGuess = dt > 0 ? Math.round(1000 / dt) : 0;
  const speeds = [6, 8];
  if (speedGuess > 1) speeds.push(Math.round(speedGuess * 10) / 10, Math.round(speedGuess));
  const hzs = [8, 12, 16];
  if (hzGuess >= 4 && hzGuess <= 40) hzs.push(hzGuess);
  const seen = new Set();
  for (const speed of speeds) {
    for (const hz of hzs) {
      const key = speed + ':' + hz;
      if (seen.has(key) || !(speed > 0) || !(hz > 0)) continue;
      seen.add(key);
      const pace = pacePositions(gates, speed, hz, paceLaps);
      if (positionsMatch(samples, pace, 0.025)) return true;
    }
  }
  return false;
}

function submittedTrackId(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && raw.id != null) return String(raw.id);
  return '';
}

export function normalizeSubmit(body, now) {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'BAD JSON' };
  const frameMm = classId(body.frameMm || body.class);
  const builtClass = classFromBuild(body.build);
  if (builtClass != null && builtClass !== frameMm) return { ok: false, reason: 'CLASS MISMATCH' };
  const name = sanitizePilotName(body.name);
  const timeMs = +body.timeMs;
  const week = typeof body.week === 'string' && /^\d{4}-W\d{2}$/.test(body.week)
    ? body.week : utcWeekId(now);
  if (!weekAllowed(week, now)) return { ok: false, reason: 'BAD WEEK' };
  const track = weeklyTrackFor(week);
  if (!dailyTrackValid(track)) return { ok: false, reason: 'BAD TRACK' };
  const givenId = submittedTrackId(body.track);
  if (givenId) {
    const aliases = [track.id, weeklyIdFor(week), 'weekly-' + week, 'weekly'];
    if (!aliases.includes(givenId)) return { ok: false, reason: 'TRACK MISMATCH' };
  }
  const ghost = body.ghost;
  if (ghostPayloadError(ghost, null)) return { ok: false, reason: ghostPayloadError(ghost, null) };
  if (isTestPilotGhost(ghost)) return { ok: false, reason: 'TEST PILOT' };
  const ghostPhys = ghost && ghost.phys;
  if (ghostPhys !== PHYS_VER) return { ok: false, reason: 'PHYS MISMATCH' };
  if (isPaceBotGhost(ghost, track)) return { ok: false, reason: 'PACE BOT' };
  const checked = validateSubmittedRun({ ghost, track, frameMm, timeMs });
  if (!checked.ok) return checked;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  return {
    ok: true,
    week,
    frameMm,
    name,
    timeMs: timeMs | 0,
    trackId: track.id || checked.trackId,
    token,
  };
}

export function rateWindowId(now) {
  const d = now ? new Date(now) : new Date();
  return d.toISOString().slice(0, 13);
}
