// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim V1 looks — environment, PBR, cheap contact AO, FPV lens,
// per-map grade/vignette, quality presets. Not WebFPV.
// Visual only. Does not touch physics, colliders, tracks, ghosts, or existing
// localStorage keys. New keys: quadmathSimQuality, quadmathSimFpv,
// quadmathSimCrosshair.
import { resolveAutoQuality, gpuTier, autoQualityStep } from './sim-touch.js?v=227ed2cd16a0';
import { updateSceneLighting } from './sim-lighting.js?v=db386ea7cfd2';
import { LOOK } from './sim-look.js?v=80d078d46f9c';

export const QUALITY_KEY = 'quadmathSimQuality';
export const FPV_KEY = 'quadmathSimFpv';
export const CROSSHAIR_KEY = 'quadmathSimCrosshair';

export const LOOK_SPOTS = {
  spawn:  { pos: [0, 3.2, 32], target: [0, 6, -40] },
  t0g1:   { pos: [-122, 8.5, -96], target: [-140, 7, -120] },
  startLabel: { pos: [-118, 17.5, -88], target: [-140, 19, -120] },
  portalLabel: { pos: [328, 26, -312], target: [350, 32, -350] },
  t1mid:  { pos: [322, 50, -478], target: [350, 46, -515] },
  street: { pos: [6, 2.8, 90], target: [0, 3.5, -30] },
  roof:   { pos: [-40, 48, 95], target: [-20, 12, 10] },
  overview: { pos: [70, 165, 210], target: [0, 10, 0] },
  lowpass: { pos: [12, 1.55, 48], target: [0, 1.8, -24] },
  whoopStreet: { pos: [3.2, 1.12, 26], target: [11.5, 1.05, -6] },
  cityInside: { pos: [16.2, 1.22, 4.0], target: [22.0, 1.40, 4.0] },
  cityAlley: { pos: [29.0, 1.18, 10.6], target: [29.0, 1.22, 4.0] },
  citySpins: { pos: [6.2, 1.20, -2.2], target: [6.2, 1.45, -8.6] },
  cityRoofHole: { pos: [22.0, 12.6, 10.4], target: [22.0, 8.4, 4.0] },
  whoopMid: { pos: [7.5, 18.4, 14], target: [28, 12, -22] },
  whoopStart: { pos: [-118, 1.18, -92], target: [-136, 1.7, -118] },
  whoopPortal: { pos: [328, 1.2, -308], target: [348, 8, -346] },
  chase: { pos: [-18, 2.5, 16], target: [10, 1.15, -14] },
  living: { pos: [0, 4.6, 8], target: [0, 1.8, -6] },
  livingWhoop: { pos: [-2.1, 1.14, 3.4], target: [1.4, 1.35, -9.2] },
  livingMid: { pos: [5.2, 4.8, 9.0], target: [-2.8, 2.0, -5.5] },
  livingOverview: { pos: [0.8, 7.6, 12.2], target: [0, 1.4, -4] },
  livingUnderSofa: { pos: [0.2, 0.62, -7.4], target: [0, 0.66, -10.6] },
  livingUnderTable: { pos: [0.2, 0.62, -3.2], target: [0, 0.66, -5.9] },
  livingClay: { pos: [0.2, 2.65, -3.4], target: [0, 2.70, -8.2] },
  livingGap: { pos: [7.3, 1.40, 5.6], target: [7.3, 1.42, 9.8] },
  livingShelf: { pos: [5.2, 1.82, -10.6], target: [8.4, 1.86, -10.6] },
  livingRafters: { pos: [0.25, 7.40, 12.2], target: [0, 7.7, 0] },
  garage: { pos: [0, 5.2, 12], target: [2, 2.2, -6] },
  garageWhoop: { pos: [0.15, 1.14, 13.6], target: [2.6, 1.25, -6.4] },
  garageMid: { pos: [-3.8, 5.4, 16.2], target: [3.2, 1.8, -7.5] },
  garageOverview: { pos: [1.2, 8.6, 18.4], target: [0.4, 1.6, -4] },
  garageDoor: { pos: [0.1, 1.22, 15.4], target: [0, 1.4, 21] },
  garageVolt: { pos: [0.15, 2.45, 8.4], target: [0, 2.55, 3.4] },
  garageUnderCar: { pos: [4.2, 0.68, 2.4], target: [4.2, 0.7, -5.5] },
  garageUnderBench: { pos: [-4.6, 1.18, -8.0], target: [-8.4, 1.2, -8.0] },
  garageShelves: { pos: [4.2, 1.72, 7.9], target: [8.6, 1.7, 7.9] },
  garageTires: { pos: [0.1, 2.9, -7.2], target: [0, 1.2, -12.2] },
  garageLadder: { pos: [-5.2, 2.6, 11.6], target: [-9.4, 2.8, 14.8] },
  garageCords: { pos: [0.3, 2.5, 13.2], target: [-2.2, 3.6, 8.6] },
  garageRafters: { pos: [0.2, 7.55, 12.2], target: [0, 8.2, 0] },
  garageBike: { pos: [0.15, 3.35, 18.2], target: [0, 3.4, 14.0] },
  garageDoorGap: { pos: [0.1, 1.18, 16.4], target: [0, 1.2, 20.9] },
  garageOrbit: { pos: [0.6, 1.55, -1.2], target: [4.2, 1.4, -5.5] },
  garageShelfGap: { pos: [5.4, 1.72, 3.6], target: [8.6, 1.7, 3.6] },
  garageTireStack: { pos: [2.4, 2.4, -12.8], target: [5.6, 1.3, -16.4] },
  warehouse: { pos: [0, 7.5, 36], target: [0, 3.2, -8] },
  warehouseWhoop: { pos: [0.15, 1.18, 28], target: [0.3, 1.5, -18] },
  warehouseMid: { pos: [10.5, 9.2, 26], target: [-4, 3.2, -6] },
  warehouseOverview: { pos: [0.5, 15.5, 34], target: [0, 2.5, -8] },
  warehouseUnderRack: { pos: [-4.2, 0.62, 6.4], target: [-7.5, 0.68, 0] },
  warehouseShelves: { pos: [-4.0, 2.82, 6.8], target: [-7.5, 2.88, 0] },
  warehouseOverRack: { pos: [18.2, 11.15, 8.4], target: [22.5, 11.05, 0] },
  warehousePallets: { pos: [-22.0, 1.18, 40.4], target: [-22.0, 1.12, 36] },
  warehouseIon: { pos: [0.18, 2.75, 18.6], target: [0, 2.80, 12] },
  warehouseGap: { pos: [0.15, 1.52, -31.2], target: [0, 1.58, -38.4] },
  warehouseRafters: { pos: [0.25, 16.15, 22.4], target: [0, 16.6, 0] },
  backyard: { pos: [2.5, 12.5, 22.5], target: [2.5, 3.75, -7.5] },
  backyardWhoop: { pos: [5.0, 1.47, 6.5], target: [13.75, 2.0, -8.5] },
  backyardMid: { pos: [2.5, 12.5, 22.5], target: [2.5, 3.75, -7.5] },
  backyardOverview: { pos: [5, 27.5, 30], target: [2.5, 2.5, -7.5] },
  backyardPatio: { pos: [5.0, 2.75, 8.0], target: [5.0, 3.0, -2.5] },
  backyardPvc: { pos: [8.0, 2.12, -8.5], target: [13.75, 2.19, -8.5] },
  backyardPool: { pos: [1.75, 1.65, 8.25], target: [-2.69, 1.88, -18.75] },
  backyardAlley: { pos: [-27.19, 1.47, 10.5], target: [-27.19, 1.52, 22.5] },
  backyardTree: { pos: [21.5, 2.75, -14.0], target: [21.5, 3.0, -19.25] },
  backyardRoof: { pos: [5.0, 10.5, -5.25], target: [1.88, 24.0, 17.62] },
  backyardPalms: { pos: [-12.75, 2.80, -9.0], target: [-22.0, 3.0, -17.75] },
  backyardCanopy: { pos: [-13.25, 3.31, -9.25], target: [-22.0, 2.12, -15.69] },
  office: { pos: [12.2, 4.6, 16.4], target: [-6, 1.4, -6] },
  officeWhoop: { pos: [12.4, 1.18, 16.8], target: [-6.2, 1.4, -4] },
  officeMid: { pos: [12.2, 4.6, 16.4], target: [-6, 1.4, -6] },
  officeOverview: { pos: [1.2, 8.4, 20.6], target: [-2, 1.2, -4] },
  officeUnderDesk: { pos: [0.4, 0.62, 0.0], target: [-5.1, 0.66, 0.0] },
  officeOverCube: { pos: [1.2, 4.15, 6.4], target: [-3.75, 4.05, 12.0] },
  officeSun: { pos: [4.75, 2.65, 12.4], target: [4.6, 2.70, 6.2] },
  officeGap: { pos: [4.7, 1.52, 7.2], target: [4.6, 1.55, 12.4] },
  officeRafters: { pos: [0.25, 7.40, 16.4], target: [0, 7.7, 0] },
  officeConf: { pos: [4.6, 0.62, -11.4], target: [4.6, 0.66, -16.2] },
  gym: { pos: [9.2, 8.2, 18], target: [0, 2.6, -12] },
  gymWhoop: { pos: [4.2, 1.18, 18], target: [-2.4, 1.5, -10] },
  gymMid: { pos: [14, 9.5, 26], target: [-2, 2.8, -8] },
  gymOverview: { pos: [0.4, 20, 34], target: [0, 2, -6] },
  gymUnderBench: { pos: [-14.2, 0.62, 15.4], target: [-17.4, 0.66, 15.4] },
  gymThrough: { pos: [-14.0, 2.40, 0.0], target: [-21.45, 2.40, 0.0] },
  gymAmber: { pos: [0.2, 2.75, 16.4], target: [0, 2.80, 8.0] },
  gymGap: { pos: [0.2, 1.70, 26.2], target: [0, 1.70, 32.4] },
  gymOverBench: { pos: [-14.2, 5.20, 15.4], target: [-21.45, 5.00, 15.4] },
  gymRafters: { pos: [0.3, 24.80, 28.0], target: [0, 25.40, 0] },
  trainer: { pos: [8, 6.2, 14], target: [0, 1.6, -4] },
  trainerWhoop: { pos: [0.2, 1.16, 14.2], target: [0, 1.4, -6] },
  trainerMid: { pos: [8, 6.2, 14], target: [0, 1.6, -4] },
  trainerOverview: { pos: [0.4, 8.8, 16.4], target: [0, 1.2, -2] },
  room: { pos: [3.4, 4.2, 6.2], target: [-1, 1.2, -2] },
  roomWhoop: { pos: [1.55, 1.14, 4.6], target: [-0.2, 1.15, -3.4] },
  roomMid: { pos: [3.6, 3.8, 5.4], target: [-1.2, 1.15, -2.4] },
  roomOverview: { pos: [0.6, 6.4, 6.4], target: [0, 1.05, -1.2] },
  rig: { pos: [20, 14, -14], target: [-24, 8, 10] },
  rigWhoop: { pos: [-20.0, 4.2, -19.6], target: [31.5, 3.5, -3.5] },
  rigMid: { pos: [20, 14, -14], target: [-24, 8, 10] },
  rigOverview: { pos: [30, 19, -22], target: [-8, 3, 4] },
  rigCrates: { pos: [31.5, 4.2, -12.5], target: [31.5, 4.2, 6] },
  rigTunnel: { pos: [19.5, 4.2, 19.6], target: [0, 4.2, 19.6] },
  rigTower: { pos: [2, 9, 5.25], target: [-12, 15, 4.15] },
  rigSlit: { pos: [-31.675, 19.4, 9.5], target: [-31.675, 9.5, -7] },
  // The Fly chooser's Rig thumbnail (assets/sim-thumbs/rig.jpg): under the
  // pipes at the loft end, the tower and spin pole mid-room, the crates and
  // tunnel beyond. sim.html?map=rig&quality=high&look=rigThumb, UI hidden,
  // 960x540 scaled to 480x270.
  rigThumb: { pos: [-32.2, 15.05, -23.1], target: [15.75, 2.8, 5.25] },
  // The House's detail pass, before and after: from the entry hall through
  // the arch into the living room; from the kitchen over the island.
  houseEntry: { pos: [-12.25, 5.075, 15.575], target: [3.5, 3.5, 9.8] },
  houseKitchen: { pos: [30.1, 6.125, 17.5], target: [7.7, 3.15, 9.1] },
  // The Fly chooser's House thumbnail (assets/sim-thumbs/house.jpg): from the
  // island's corner across the living room, the fig, lamp and rug, the
  // bookshelf and the back hall's door beyond. sim.html?map=house&quality=high
  // &look=houseThumb, UI hidden, 960x540 scaled to 480x270.
  houseThumb: { pos: [15.4, 6.3, 18.2], target: [-3.5, 3.5, 10.5] },
  // The House's backyard (sim-house-yard.js, world units = m x 3.5): the
  // covered patio from the west lawn; the pool from the roof's back edge
  // (the dive); the trampoline from the pool's east end; the swing set from
  // the deck; the shed's door from the swings; over the back wall on the
  // neighbour's gravel, down at the crashed whoop; the jungle gym.
  houseYardPatio: { pos: [-49, 5.6, 8.75], target: [-26.25, 4.2, -1.75] },
  houseYardPool: { pos: [-7, 11.9, -19.6], target: [-7, 0, -37.1] },
  houseYardTramp: { pos: [8.75, 6.3, -28], target: [19.25, 4.2, -42.35] },
  houseYardSwing: { pos: [-33.25, 5.6, -31.5], target: [-48.3, 4.2, -42.7] },
  houseYardShed: { pos: [-44.1, 5.25, -46.2], target: [-57.4, 3.5, -52.5] },
  houseYardNeighbor: { pos: [-11.9, 4.55, -63.7], target: [-14, 0.105, -68.25] },
  // The jungle gym on its green sandbox, from the trampoline's north side.
  houseYardGym: { pos: [16.1, 6.3, -36.4], target: [33.6, 2.8, -26.6] },
  // The Warehouse (map id depot; the warehouse* spots above are the archived
  // map's): from the loop's pad down the centre run, the racking on the left,
  // the dock's roll-up doors ahead, a sun shaft and the mezzanine on the right;
  // from the mezzanine's deck by the hatch over its rail, across the hall to
  // the racking, the forklift and the dock. World units (m x 3.5).
  depotStart: { pos: [-49, 5.25, 1.75], target: [7, 7.7, 17.5] },
  depotMezzanine: { pos: [-32.9, 19.6, 44.1], target: [17.5, 4.2, -3.5] },
  // The Fly chooser's Warehouse thumbnail (assets/sim-thumbs/depot.jpg): high
  // by the dock partition, over the pier between its two roll-up doors,
  // across the sunlit floor to the container and the scissor lift, the
  // mezzanine, and the second aisle's racking.
  // sim.html?map=depot&quality=high&look=depotThumb, UI hidden, 960x540
  // scaled to 480x270.
  depotThumb: { pos: [45.5, 23.1, -4.2], target: [-28, 5.25, 28] },
  // The Bando: from behind the loop's pad on the roof, over it toward the
  // parapet gap and the courtyard; from the roof's far corner over it all;
  // inside the lift shaft over its ground-floor door, up it to the sky;
  // across the courtyard to the courtyard face; across the ground floor under
  // the slabs; the second floor's rebar wall; under the leaning slab; down the
  // stair's open well. World units (m x 3.5).
  bandoStart: { pos: [28.875, 41.3, -17.5], target: [28.875, 31.5, 35] },
  bandoRoof: { pos: [-45.5, 44.1, -50.75], target: [28, 29.75, 17.5] },
  bandoShaft: { pos: [28.875, 9.1, -22.925], target: [28.35, 42, -19.25] },
  bandoCourtyard: { pos: [42, 6.3, 56], target: [-21, 12.25, 21] },
  bandoGround: { pos: [-45.5, 5.25, 8.75], target: [42, 5.95, -21] },
  bandoSecond: { pos: [-8.75, 30.1, 8.75], target: [17.5, 26.6, 4.2] },
  bandoSlab: { pos: [49.7, 3.15, 7], target: [42, 6.3, -24.5] },
  bandoStair: { pos: [-37.8, 40.6, -44.8], target: [-46.9, 1.75, -45.15] },
  // The big wall in the yard, across the courtyard, and the sun's dust on the
  // second floor.
  bandoWall: { pos: [-37.8, 4.55, 39.2], target: [-36.4, 5.0, 62.5] },
  bandoDust: { pos: [-14, 3.2, -6.3], target: [-14, 6.3, 12.95] },
  // The Fly chooser's Bando thumbnail (assets/sim-thumbs/bando.jpg): high over
  // the courtyard's corner, the courtyard face, its windows and graffiti, the
  // van, the dead tree and the parapet gap. sim.html?map=bando&quality=high
  // &look=bandoThumb, UI hidden, 960x540 scaled to 480x270.
  bandoThumb: { pos: [59.5, 45.5, 59.5], target: [-7, 14, -14] },
  // The Playground: from just behind the pad at whoop height, north up the
  // park to the culvert, the tube and the tower (the phone frame-rate spot,
  // with depotStart); from over the south-west hedge across it all; low by
  // the monkey bars to the stack tower; across the pond to the bridge and the
  // tower. World units (m x 3.5).
  playgroundStart: { pos: [0, 4.9, 49], target: [0, 7, -35] },
  playgroundOver: { pos: [-80.5, 45.5, 59.5], target: [7, 0, -10.5] },
  playgroundStacks: { pos: [21, 7, 42], target: [57, 6.3, 0] },
  playgroundPond: { pos: [-42, 5.6, 7], target: [-42, 4.2, -38.5] },
  // The Fly chooser's Playground thumbnail (assets/sim-thumbs/playground.jpg):
  // high over the south of the park, past the culvert and up the tube slide
  // to the tower, the open steel slide, the pond and its bridge.
  // sim.html?map=playground&dev=1&quality=high&look=playgroundThumb, UI
  // hidden, 960x540 scaled to 480x270.
  playgroundThumb: { pos: [15.75, 26.25, 17.5], target: [-8.75, 5.25, -31.5] },
  builder: { pos: [0, 14, 0.1], target: [0, 0, 0] },
};

const ASSET = 'assets/sim-looks';
const HDRI_1K = `${ASSET}/hdri/kiara_1_dawn_1k.hdr`;
const HDRI_2K = `${ASSET}/hdri/kiara_1_dawn_2k.hdr`;
const HDRI_YARD_1K = 'assets/sim-backyard/hdri/kloofendal_48d_partly_cloudy_1k.hdr';
const HDRI_LOOK = LOOK.lighting.hdri;
// An open map's fill on the look (The Bando): the overcast sky.
const HDRI_OVERCAST = LOOK.lighting.overcast.hdri;

export function phoneLookOverrides(mobile, preset, dpr) {
  const p = Object.assign({}, preset || PRESETS.med);
  const rawDpr = dpr == null
    ? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)
    : dpr;
  const cap = mobile ? 1 : (p.pixelRatioCap || p.pixelRatio || 1);
  p.pixelRatio = Math.min(rawDpr, cap);
  if (mobile) {
    p.pixelRatioCap = 1;
    p.shadowMapSize = Math.min(p.shadowMapSize || 512, 512);
    if (p.anisotropy) p.anisotropy = Math.min(p.anisotropy, 4);
  }
  return p;
}

export const PRESETS = {
  low: {
    pixelRatio: 1,
    shadowMapSize: 512,
    shadows: true,
    ao: false,
    bloom: false,
    bloomScale: 0,
    grade: false,
    postSamples: 0,
    hdri: '1k',
    maps: 'albedo',
    anisotropy: 4,
  },
  med: {
    pixelRatioCap: 1.25,
    shadowMapSize: 1024,
    shadows: true,
    ao: true,
    bloom: true,
    bloomScale: 0.75,
    grade: true,
    postSamples: 2,
    hdri: '1k',
    maps: 'pbr',
    anisotropy: 8,
  },
  high: {
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
    shadows: true,
    ao: true,
    bloom: true,
    bloomScale: 1,
    grade: true,
    postSamples: 4,
    hdri: '2k',
    maps: 'pbr',
    anisotropy: 16,
  },
};

// The fps readout in #hudBtns (#fpsHud): the frame rate padded to three
// characters and the quality label to the longest preset's, shown monospace
// with white-space: pre, so the readout, and #hudBtns with it, keeps one width
// at 9 or 100 fps and on any quality. A changing width moved #hudBtns' left
// edge, a layout shift on every 9/10 or 99/100 crossing. Over 999 reads 999.
export const QUALITY_LABELS = Object.keys(PRESETS);
const FPS_HUD_LABEL_CHARS = Math.max(...QUALITY_LABELS.map((k) => k.length));
export function fpsHudText(avg, quality) {
  const n = Math.max(0, Math.min(999, Math.round(Number(avg) || 0)));
  return String(n).padStart(3, ' ') + ' fps · ' + String(quality || '').toUpperCase().padEnd(FPS_HUD_LABEL_CHARS, ' ');
}

const EXISTING_SAVE_KEYS = [
  'ryflyRates', 'ryflyRatesType', 'ryflyDroneType', 'ryflyCamCustom',
  'ryflyMusicVol', 'ryflyGamepadId', 'quadmath_pilotName',
  'quadmath_bestLap', 'quadmath_bestLap_0', 'quadmath_bestLap_1',
  'quadmath_bestRun_0', 'quadmath_bestRun_1',
  'quadmath_bestGhost_0', 'quadmath_bestGhost_1',
];

function loadChoice() {
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (q === 'low' || q === 'med' || q === 'high' || q === 'auto') return q;
  } catch (e) { /* ignore */ }
  return 'auto';
}

function loadFpv() {
  const fallback = { enabled: true, style: 'hd', motionBlur: false };
  try {
    const raw = localStorage.getItem(FPV_KEY);
    if (!raw) return fallback;
    const o = JSON.parse(raw);
    return {
      enabled: o.enabled !== false,
      style: o.style === 'analog' ? 'analog' : 'hd',
      motionBlur: !!o.motionBlur,
    };
  } catch (e) { return fallback; }
}

function saveChoice(q) {
  try { localStorage.setItem(QUALITY_KEY, q); } catch (e) { /* ignore */ }
}
function saveFpv(fpv) {
  try { localStorage.setItem(FPV_KEY, JSON.stringify(fpv)); } catch (e) { /* ignore */ }
}

function lookStore(storage) {
  if (storage) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; }
  catch (e) { return null; }
}

// Default off: real FPV goggles have no center crosshair.
export function loadCrosshairOn(storage) {
  const store = lookStore(storage);
  if (!store) return false;
  try { return store.getItem(CROSSHAIR_KEY) === '1'; }
  catch (e) { return false; }
}

export function saveCrosshairOn(on, storage) {
  const store = lookStore(storage);
  if (!store) return false;
  try {
    store.setItem(CROSSHAIR_KEY, on ? '1' : '0');
    return true;
  } catch (e) {
    return false;
  }
}

// A context's renderer string never changes, and reading it is a synchronous
// round trip that waits for the GPU process to drain everything queued before
// it. Under software WebGL that is a whole frame, so ask once per renderer.
const gpuHints = new WeakMap();

// A render target's MSAA sample count. three builds a target's framebuffers
// on its first bind, for the samples it has then; only setSize() to a new size
// or dispose() builds them again. So a count that changes is disposed with it:
// left built for 0, a target set to 4 has no multisampled framebuffer and
// every draw into it throws (#337 at HIGH). Returns whether it changed.
export function syncTargetSamples(rt, samples) {
  if (!rt || rt.samples === samples) return false;
  rt.samples = samples;
  try { rt.dispose(); } catch (e) { /* not built yet */ }
  return true;
}

// The dev frame-rate sampler's summary (sim.html ?dev=1&perf=<seconds>): from
// frame times in ms, the median frame rate (its true mean beside it, which
// the HUD's running mean of rates overstates when frames are uneven), the
// 5th, 95th and 99th percentile frame times, and the share of frames slower
// than 45 fps (22.2 ms, the phone target).
export function frameStats(dts) {
  const a = Array.from(dts).filter((v) => v > 0).sort((x, y) => x - y), n = a.length;
  if (!n) return null;
  const at = (p) => a[Math.min(n - 1, Math.max(0, Math.round(p * (n - 1))))];
  const mean = a.reduce((s, v) => s + v, 0) / n;
  return {
    n, medianFps: 1000 / at(0.5), meanFps: 1000 / mean,
    p5Ms: at(0.05), p95Ms: at(0.95), p99Ms: at(0.99),
    over22Pct: 100 * a.filter((v) => v > 1000 / 45).length / n,
  };
}

function gpuHint(renderer) {
  const known = gpuHints.get(renderer);
  if (known) return known;
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const info = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const tier = gpuTier(info);
    const hint = { info, tier, low: tier === 'low', high: tier === 'high' };
    gpuHints.set(renderer, hint);
    return hint;
  } catch (e) {
    return { info: '', tier: null, low: false, high: false };
  }
}

const FPV_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const FPV_FRAG = `
uniform sampler2D tDiffuse;
uniform float barrel;
uniform float vignette;
uniform float ca;
uniform float analog;
uniform float grain;
uniform float time;
uniform float grade;
uniform vec3 lift;
uniform float gamma;
uniform vec3 gain;
uniform float mapVignette;
uniform float lens;
uniform float aspect;
uniform vec2 blur;
uniform float filmGrain;
varying vec2 vUv;
vec2 distort(vec2 uv, float k){
  vec2 c = uv - 0.5;
  float r2 = dot(c,c);
  return 0.5 + c * (1.0 + k * r2);
}
// The look's lens (sim-look.js LOOK.camera): barrel on the true radius, 1 at
// the frame corner, scaled so the corners stay in frame.
vec2 lensUv(vec2 uv, float k){
  vec2 c = uv - 0.5;
  vec2 p = c * vec2(aspect, 1.0);
  float r2 = dot(p, p) / (0.25 * (aspect * aspect + 1.0));
  return 0.5 + c * (1.0 + k * r2) / (1.0 + barrel);
}
vec3 frame(vec2 uv, out vec2 uvG){
  vec2 uvR, uvB;
  if(lens > 0.5){
    uvR = lensUv(uv, barrel + ca); uvG = lensUv(uv, barrel); uvB = lensUv(uv, barrel - ca);
  } else {
    uvR = distort(uv, barrel + ca); uvG = distort(uv, barrel); uvB = distort(uv, barrel - ca);
  }
  return vec3(texture2D(tDiffuse, uvR).r, texture2D(tDiffuse, uvG).g, texture2D(tDiffuse, uvB).b);
}
void main(){
  vec2 uvG;
  vec3 col = frame(vUv, uvG);
  // Yaw blur: a short horizontal smear, only while blur is set (fast yaw).
  if(dot(blur, blur) > 1e-10){
    vec3 acc = vec3(0.0);
    vec2 u;
    for(int i = 0; i < 8; i++) acc += frame(vUv + blur * (float(i) / 7.0 - 0.5), u);
    col = acc / 8.0;
  }
  if(grade > 0.001){
    vec3 graded = pow(max(col + lift, 0.0), vec3(max(gamma, 0.04))) * gain;
    col = mix(col, graded, clamp(grade, 0.0, 1.0));
  }
  float d = distance(vUv, vec2(0.5));
  col *= 1.0 - smoothstep(0.32, 0.98, d) * max(vignette, mapVignette);
  if(analog > 0.5){
    float n = fract(sin(dot(vUv * vec2(1240.0, 780.0) + time, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) * 0.055;
    col -= sin(vUv.y * 820.0 + time * 6.0) * 0.025;
    col *= vec3(1.04, 0.98, 0.90);
  } else if(grain > 0.001){
    float n = fract(sin(dot(vUv * vec2(1240.0, 780.0) + time, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) * grain;
  }
  if(filmGrain > 0.001){
    float n = fract(sin(dot(vUv * vec2(1240.0, 780.0) + time, vec2(12.9898, 78.233))) * 43758.5453);
    col *= 1.0 + (n - 0.5) * filmGrain;
  }
  if(uvG.x < 0.0 || uvG.x > 1.0 || uvG.y < 0.0 || uvG.y > 1.0) col = vec3(0.0);
  gl_FragColor = vec4(col, 1.0);
}`;

// UnrealBloomPass's bright pass (LuminosityHighPassShader, three r180) plus
// the look's mask: on a look map only the pixels that marked themselves
// (alpha 0: the gates and the edge lines, sim-look.js markBloom) bloom.
const HIGH_PASS_FRAG = `
uniform sampler2D tDiffuse;
uniform vec3 defaultColor;
uniform float defaultOpacity;
uniform float luminosityThreshold;
uniform float smoothWidth;
uniform float lookMask;
varying vec2 vUv;
void main() {
  vec4 texel = texture2D( tDiffuse, vUv );
  if ( lookMask > 0.5 ) {
    gl_FragColor = vec4( texel.rgb * clamp( 1.0 - texel.a, 0.0, 1.0 ), 1.0 );
    return;
  }
  float v = luminance( texel.xyz );
  vec4 outputColor = vec4( defaultColor.rgb, defaultOpacity );
  float alpha = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, v );
  gl_FragColor = mix( outputColor, texel, alpha );
}`;

const CONTACT_AO_FRAG = `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float amount;
uniform vec2 resolution;
varying vec2 vUv;
void main(){
  vec4 texel = texture2D(tDiffuse, vUv);
  if(amount < 0.001){
    gl_FragColor = texel;
    return;
  }
  float d0 = texture2D(tDepth, vUv).x;
  vec2 px = vec2(1.6 / max(resolution.x, 1.0), 1.6 / max(resolution.y, 1.0));
  float occ = 0.0;
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2(-px.x, 0.0)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2( px.x, 0.0)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2(0.0, -px.y)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2(0.0,  px.y)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2(-px.x, -px.y)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2( px.x, -px.y)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2(-px.x,  px.y)).x);
  occ += smoothstep(0.0004, 0.0022, d0 - texture2D(tDepth, vUv + vec2( px.x,  px.y)).x);
  occ *= 0.125;
  float alive = smoothstep(0.02, 0.97, d0);
  vec3 col = texel.rgb * (1.0 - occ * amount * alive);
  gl_FragColor = vec4(col, texel.a);
}`;

export function decorateGate(THREE, ring, size, col) {
  ring.material.color.setHex(0x16181e);
  ring.material.emissive.setHex(0x000000);
  ring.material.emissiveIntensity = 0;
  ring.material.roughness = 0.32;
  ring.material.metalness = 0.55;
  const led = new THREE.Mesh(
    new THREE.TorusGeometry(size + size * 0.055, size * 0.02, 8, 36),
    new THREE.MeshStandardMaterial({
      color: col, emissive: col, emissiveIntensity: 5.2,
      roughness: 0.22, metalness: 0.08,
    }),
  );
  led.name = 'gateLed';
  led.castShadow = false;
  led.receiveShadow = false;
  led.material.userData.looksSkip = true;
  ring.material.userData.looksSkip = true;
  ring.add(led);
  ring.userData.led = led;
  return led;
}

export function pulseGate(g, isNext, now, lighting, passed) {
  const led = g.mesh.userData && g.mesh.userData.led;
  const m = g.mesh.material;
  if (isNext) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
    if (led) {
      led.material.color.setHex(0xffffff);
      led.material.emissive.setHex(0xffffff);
      led.material.emissiveIntensity = 3.1 + pulse * 2.4;
      led.visible = true;
    } else {
      m.color.setHex(0xffffff);
      m.emissive.setHex(0xffffff);
      m.emissiveIntensity = lighting.gateEmissiveActive;
    }
    g.mesh.scale.setScalar(1 + Math.sin(now * 0.004) * 0.06);
  } else {
    const col = passed ? 0x9a3cff : g.col;
    const emit = passed ? lighting.gateEmissive * 0.7 : lighting.gateEmissive;
    if (led) {
      led.material.color.setHex(col);
      led.material.emissive.setHex(col);
      led.material.emissiveIntensity = emit;
    } else {
      m.color.setHex(col);
      m.emissive.setHex(col);
      m.emissiveIntensity = emit;
    }
    g.mesh.scale.setScalar(1);
  }
}

export async function createLooks(ctx) {
  const {
    THREE, renderer, scene, camera, LIGHTING, sun, sunFill, hemi,
  } = ctx;

  const bytes = { n: 0 };
  const mark = (n) => { if (n > 0) bytes.n += n; };
  async function loadBuf(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ' ' + r.status);
    const buf = await r.arrayBuffer();
    mark(buf.byteLength);
    return buf;
  }

  let choice = loadChoice();
  const mobile = !!(ctx && ctx.isMobile);
  let autoCap = null; // Auto's downgraded level; kept for the session
  let applied = choice === 'auto'
    ? resolveAutoQuality({ mobile, gpu: gpuHint(renderer).tier })
    : choice;
  let fpv = loadFpv();
  let lookSpot = null;
  let menuOpen = true;
  let orbit = { cx: 0, cy: 5, cz: 0, r: 92, h: 22, fov: 62 };
  let cityLighting = null;
  let mapLighting = null;
  let mapLooksSpec = null;
  let mapPostSpec = null;
  let skyMesh = null, sunSprite = null, groundMesh = null;
  let composer = null, bloomPass = null, aoPass = null, fpvPass = null, motionPass = null;
  let skyMode = 'hdri';
  let env1k = null, env2k = null, envYard = null, envLook = null, envOvercast = null, envLevel = null, hdriLevel = null, yardFailed = false;
  let texCache = {};
  let maxAniso = 8;
  try { maxAniso = renderer.capabilities.getMaxAnisotropy() || 8; } catch (e) { /* ignore */ }

  const fps = { inst: 0, avg: 60, auto: {}, samples: [], ready: false, t0: 0, sum: 0 };
  // The dev frame-rate sampler (ctx.perf seconds, sim.html ?dev=1&perf=):
  // from the first frame drawn on the final quality, 5 s to settle, then
  // every frame time for perf seconds (room for 250 Hz); ctx.onPerf hears its
  // progress once a second and its summary (frameStats) at the end.
  const perf = ctx && ctx.perf > 0
    ? { secs: Math.min(600, ctx.perf), warm: 5000, buf: new Float32Array(Math.ceil(Math.min(600, ctx.perf) * 250)), n: 0, t0: 0, said: 0, done: false }
    : null;
  function perfTick(now, dt) {
    if (!perf.t0) perf.t0 = now + perf.warm;
    const tell = (o) => { if (ctx.onPerf) ctx.onPerf(Object.assign({ secs: perf.secs, quality: applied, gpu: gpuHint(renderer).info }, o)); };
    if (now < perf.t0) {
      if (now - perf.said >= 1000) { perf.said = now; tell({ phase: 'settling', t: (perf.t0 - now) / 1000 }); }
      return;
    }
    if (perf.n < perf.buf.length) perf.buf[perf.n++] = dt;
    if (now - perf.t0 >= perf.secs * 1000 || perf.n >= perf.buf.length) {
      perf.done = true;
      tell({ phase: 'done', stats: frameStats(perf.buf.subarray(0, perf.n)) });
    } else if (now - perf.said >= 1000) {
      perf.said = now;
      tell({ phase: 'sampling', t: (now - perf.t0) / 1000 });
    }
  }
  let firstFrameDone = false;
  // Boot hold (afterFirstFrame until every setQuality in flight settles): the HDRI IBL
  // and the post chain land together. Each one alone recompiles every scene
  // program (envMap on; then the composer's linear target), and which landed
  // first was a race (CDN imports vs HDR + PMREM), so a boot paid one or two
  // big recompile frames. Held, boot frames keep the first frame's picture
  // (fog-colour sky, renderer.render) and the final variants compile once.
  let bootHold = false;
  let heldComposer = null;
  let readyResolve = function () {};
  const ready = new Promise(function (r) { readyResolve = r; });

  function presetOf(name) {
    const out = phoneLookOverrides(mobile, PRESETS[name] || PRESETS.med);
    if (gpuHint(renderer).low) {
      // Software WebGL (SwiftShader etc.) blows up MSAA HalfFloat targets.
      // Cheap 8-tap contact AO stays; it is a depth sample, not GTAO.
      out.postSamples = 0;
    }
    return out;
  }

  function qualityWantsPost() {
    return applied === 'med' || applied === 'high';
  }

  function lookOn() {
    return !!(mapLighting && mapLighting.look);
  }

  function applyFpvUniforms() {
    if (!fpvPass || !fpvPass.uniforms) return;
    const forceFpv = typeof location !== 'undefined' && /(?:^|[?&])fpv=1(?:&|$)/.test(location.search || '');
    const on = fpv.enabled && (!lookSpot || forceFpv);
    const gradeOn = qualityWantsPost();
    fpvPass.enabled = on || gradeOn;
    const analog = on && fpv.style === 'analog';
    const yard = mapLighting && mapLighting.mapId === 'backyard';
    const look = lookOn();
    // The look's lens on an HD feed; the analog style keeps its own.
    const lensOn = on && look && !analog;
    fpvPass.uniforms.barrel.value = on ? (lensOn ? LOOK.camera.barrel : yard ? 0 : analog ? 0.18 : 0.12) : 0;
    const mapV = (fpvPass.uniforms.mapVignette && fpvPass.uniforms.mapVignette.value) || 0;
    fpvPass.uniforms.vignette.value = analog ? 0.58 : (on ? (mapV > 0.01 ? mapV : 0.36) : 0);
    fpvPass.uniforms.ca.value = on ? (analog ? 0.006 : lensOn ? LOOK.camera.ca : (yard ? 0.0032 : 0.0022)) : 0;
    fpvPass.uniforms.analog.value = analog ? 1 : 0;
    if (fpvPass.uniforms.lens) fpvPass.uniforms.lens.value = lensOn ? 1 : 0;
    if (fpvPass.uniforms.blur && !lensOn) fpvPass.uniforms.blur.value.set(0, 0);
    if (fpvPass.uniforms.grain) {
      const grainAmt = (mapPostSpec && mapPostSpec.grain) || 0;
      fpvPass.uniforms.grain.value = (yard && applied === 'high' && gradeOn && !analog) ? grainAmt : 0;
      // The look's grain scales with the pixel (film), on Med and High.
      if (fpvPass.uniforms.filmGrain) fpvPass.uniforms.filmGrain.value = (look && gradeOn && !analog) ? grainAmt : 0;
    }
    if (fpvPass.uniforms.grade && !gradeOn) fpvPass.uniforms.grade.value = 0;
    if (fpvPass.uniforms.mapVignette && !gradeOn) fpvPass.uniforms.mapVignette.value = 0;
    if (motionPass) motionPass.enabled = on && !!fpv.motionBlur;
  }

  function applyAniso(root, n) {
    if (!root) return;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap']) {
          if (m[k] && m[k].anisotropy !== undefined) {
            m[k].anisotropy = n;
            m[k].needsUpdate = true;
          }
        }
      }
    });
  }

  function attachDepthTexture(rt) {
    if (!rt || rt.depthTexture) return;
    const dt = new THREE.DepthTexture();
    dt.format = THREE.DepthFormat;
    dt.type = THREE.UnsignedIntType;
    rt.depthTexture = dt;
  }

  async function buildComposer() {
    const mods = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/postprocessing/AfterimagePass.js').catch(() => null),
    ]);
    const EffectComposer = mods[0].EffectComposer;
    const RenderPass = mods[1].RenderPass;
    const UnrealBloomPass = mods[2].UnrealBloomPass;
    const OutputPass = mods[3].OutputPass;
    const ShaderPass = mods[4].ShaderPass;
    const AfterimagePass = mods[5] && mods[5].AfterimagePass;

    const c = new EffectComposer(renderer);
    attachDepthTexture(c.renderTarget1);
    attachDepthTexture(c.renderTarget2);
    c.addPass(new RenderPass(scene, camera));
    const boot = presetOf(applied);
    aoPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        amount: { value: 0 },
        resolution: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FPV_VERT,
      fragmentShader: CONTACT_AO_FRAG,
    });
    aoPass.enabled = !!boot.ao;
    const aoRender = aoPass.render.bind(aoPass);
    aoPass.render = function (gl, writeBuffer, readBuffer, deltaTime, maskActive) {
      if (this.uniforms.tDepth) {
        this.uniforms.tDepth.value = (readBuffer && readBuffer.depthTexture) || null;
      }
      if (this.uniforms.resolution) {
        const w = (readBuffer && readBuffer.width) || gl.domElement.width || 1;
        const h = (readBuffer && readBuffer.height) || gl.domElement.height || 1;
        this.uniforms.resolution.value.set(w, h);
      }
      aoRender(gl, writeBuffer, readBuffer, deltaTime, maskActive);
    };
    c.addPass(aoPass);
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      LIGHTING.bloomStrength, LIGHTING.bloomRadius, LIGHTING.bloomThreshold,
    );
    bloomPass.enabled = boot.bloom !== false && (boot.bloomScale || 0) > 0;
    bloomPass.highPassUniforms.lookMask = { value: 0 };
    bloomPass.materialHighPassFilter.dispose();
    bloomPass.materialHighPassFilter = new THREE.ShaderMaterial({
      uniforms: bloomPass.highPassUniforms,
      vertexShader: FPV_VERT,
      fragmentShader: HIGH_PASS_FRAG,
    });
    c.addPass(bloomPass);
    fpvPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        barrel: { value: 0.12 },
        vignette: { value: 0.36 },
        ca: { value: 0.0022 },
        analog: { value: 0 },
        grain: { value: 0 },
        time: { value: 0 },
        grade: { value: 0 },
        lift: { value: new THREE.Vector3(0, 0, 0) },
        gamma: { value: 1 },
        gain: { value: new THREE.Vector3(1, 1, 1) },
        mapVignette: { value: 0 },
        lens: { value: 0 },
        filmGrain: { value: 0 },
        aspect: { value: 16 / 9 },
        blur: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: FPV_VERT,
      fragmentShader: FPV_FRAG,
    });
    c.addPass(fpvPass);
    if (AfterimagePass) {
      motionPass = new AfterimagePass(0.22);
      motionPass.enabled = false;
      c.addPass(motionPass);
    }
    c.addPass(new OutputPass());
    composer = c;
    applyMapPostNow();
    applyFpvUniforms();
    return c;
  }

  function sizeComposer() {
    // The held composer too (boot hold): the boot's precompile binds its
    // target, so it must have this quality's samples before that.
    const c = composer || heldComposer;
    if (!c) return;
    const canvas = renderer.domElement;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const p = presetOf(applied);
    // The preset's MSAA, rebuilt when it changes (syncTargetSamples).
    syncTargetSamples(c.renderTarget1, p.postSamples);
    syncTargetSamples(c.renderTarget2, p.postSamples);
    c.setSize(w, h);
    if (fpvPass && fpvPass.uniforms.aspect) fpvPass.uniforms.aspect.value = w / h;
    attachDepthTexture(c.renderTarget1);
    attachDepthTexture(c.renderTarget2);
    if (aoPass && aoPass.setSize) {
      const pr = renderer.getPixelRatio();
      aoPass.setSize(Math.max(1, Math.round(w * pr)), Math.max(1, Math.round(h * pr)));
    }
    if (bloomPass && p.bloomScale !== 1) {
      const pr = renderer.getPixelRatio();
      bloomPass.setSize(
        Math.max(1, Math.round(w * pr * p.bloomScale)),
        Math.max(1, Math.round(h * pr * p.bloomScale)),
      );
    }
  }

  const hdrCache = {};
  async function loadHdr(url) {
    if (hdrCache[url]) return hdrCache[url];
    hdrCache[url] = (async function () {
      const hdrMod = await import('three/addons/loaders/HDRLoader.js').catch(() => import('three/addons/loaders/RGBELoader.js'));
      const Loader = hdrMod.HDRLoader || hdrMod.RGBELoader;
      const res = await fetch(url);
      const buf = await res.arrayBuffer();
      mark(buf.byteLength);
      const obj = URL.createObjectURL(new Blob([buf]));
      let tex;
      try { tex = await new Loader().loadAsync(obj); }
      finally { URL.revokeObjectURL(obj); }
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(tex).texture;
      pmrem.dispose();
      // PMREM holds the lighting now; drop the raw equirect GPU copy (16MB at 2k).
      tex.dispose();
      // No scene writes here: callers mark the env ready and re-apply, and the
      // resolver keeps City off the dawn IBL (it washed Kenney cars blue).
      return env;
    })();
    try {
      return await hdrCache[url];
    } catch (e) {
      delete hdrCache[url];
      throw e;
    }
  }

  // Single writer of scene IBL / background / fog colour / exposure. Sky
  // mode, map, quality and HDRI loads only patch inputs and call this.
  function applyLighting() {
    const dawn = (hdriLevel === '2k' && env2k) || env1k || env2k;
    const patch = {
      sky: skyMode,
      skyCity: !!(skyMesh && skyMesh.userData && skyMesh.userData.citySky),
      fogColor: LIGHTING.fogColor,
      exposure: LIGHTING.exposure,
      envs: bootHold
        ? { dawn: null, yard: null, look: null, overcast: null }
        : { dawn, yard: envYard || (yardFailed && dawn) || null, look: envLook, overcast: envOvercast },
    };
    if (mapLighting) {
      patch.mapId = mapLighting.mapId;
      patch.look = !!mapLighting.look;
      patch.lookHdri = mapLighting.lookHdri || null;
      patch.citySky = !!mapLighting.citySky;
    }
    if (mapLooksSpec) patch.looks = mapLooksSpec;
    const r = updateSceneLighting(scene, patch, { renderer, Color: THREE.Color });
    if (skyMode === 'gradient') {
      if (skyMesh) skyMesh.visible = true;
      if (sunSprite) sunSprite.visible = !r.citySky;
    } else if (r.environment) {
      if (skyMesh) skyMesh.visible = false;
      if (sunSprite) sunSprite.visible = false;
    }
    return r;
  }
  function setSkyMode(mode) {
    skyMode = mode === 'gradient' ? 'gradient' : 'hdri';
    applyLighting();
    return skyMode;
  }

  // Loads only mark an env ready and re-apply; the resolver decides which
  // HDRI (if any) the current map shows, so a late promise cannot flash it.
  async function ensureHdr(level) {
    if (level) hdriLevel = level;
    // A map on the look takes the look's one HDRI, 1k, whatever the quality.
    if (lookOn()) {
      if (mapLighting.lookHdri === 'overcast') {
        if (!envOvercast) envOvercast = await loadHdr(HDRI_OVERCAST);
        envLevel = 'look-overcast';
        applyLighting();
        return;
      }
      if (!envLook) envLook = await loadHdr(HDRI_LOOK);
      envLevel = 'look-1k';
      applyLighting();
      return;
    }
    if (mapLighting && mapLighting.mapId === 'backyard') {
      if (!envYard) {
        try { envYard = await loadHdr(HDRI_YARD_1K); }
        catch (e) { yardFailed = true; applyLighting(); throw e; }
      }
      envLevel = 'yard-1k';
      applyLighting();
      return;
    }
    if (hdriLevel === '2k') {
      try {
        if (!env2k) env2k = await loadHdr(HDRI_2K);
        envLevel = '2k';
        applyLighting();
        return;
      } catch (e) {
        console.warn('looks 2k HDRI failed, using 1k', e);
      }
    }
    if (!env1k) env1k = await loadHdr(HDRI_1K);
    envLevel = '1k';
    applyLighting();
  }

  function texLoader() {
    const l = new THREE.TextureLoader();
    return (url, colorSpace) => new Promise((resolve, reject) => {
      l.load(url, (t) => {
        // TextureLoader does not expose byte length; approximate via fetch later if needed.
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = Math.min(maxAniso, presetOf(applied).anisotropy);
        if (colorSpace) t.colorSpace = colorSpace;
        resolve(t);
      }, undefined, reject);
    });
  }

  async function loadSet(name, maps) {
    const key = name + ':' + maps;
    if (texCache[key]) return texCache[key];
    texCache[key] = (async function () {
      const load = texLoader();
      const out = {};
      const kinds = maps === 'pbr' ? ['diff', 'nor', 'rough'] : ['diff'];
      const jobs = kinds.map((kind) => {
        const space = kind === 'diff' ? THREE.SRGBColorSpace : undefined;
        return load(`${ASSET}/tex/${name}_${kind}_1k.webp`, space).then((t) => {
          out[kind] = t;
        });
      });
      await Promise.all(jobs);
      return out;
    })();
    try {
      return await texCache[key];
    } catch (e) {
      delete texCache[key];
      throw e;
    }
  }

  function composeGround(grass, asphalt, sidewalk) {
    const s = 1024;
    const cv = document.createElement('canvas');
    cv.width = cv.height = s;
    const g = cv.getContext('2d');
    function tile(img) {
      const src = img && (img.image || img);
      if (!src) { g.fillStyle = '#7a8a4a'; return; }
      const c2 = document.createElement('canvas');
      c2.width = c2.height = 256;
      c2.getContext('2d').drawImage(src, 0, 0, 256, 256);
      g.fillStyle = g.createPattern(c2, 'repeat');
    }
    tile(grass);
    g.fillRect(0, 0, s, s);
    const rw = s * 0.16, sw = s * 0.035;
    tile(sidewalk);
    g.fillRect(0, 0, s, rw + sw);
    g.fillRect(0, 0, rw + sw, s);
    tile(asphalt);
    g.fillRect(0, 0, s, rw);
    g.fillRect(0, 0, rw, s);
    g.strokeStyle = '#d8c860';
    g.setLineDash([14, 16]);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, rw / 2); g.lineTo(s, rw / 2);
    g.moveTo(rw / 2, 0); g.lineTo(rw / 2, s);
    g.stroke();
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 10);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(maxAniso, presetOf(applied).anisotropy);
    t.needsUpdate = true;
    return t;
  }

  async function applyWorldMaps() {
    const p = presetOf(applied);
    const maps = p.maps;
    const [grass, asphalt, concrete, facade] = await Promise.all([
      loadSet('grass', maps),
      loadSet('asphalt', maps),
      loadSet('concrete', maps),
      loadSet('facade', maps),
    ]);
    if (groundMesh && groundMesh.material && !(groundMesh.material.userData && groundMesh.material.userData.artLocked)) {
      const composed = composeGround(grass.diff, asphalt.diff, concrete.diff);
      const mat = groundMesh.material;
      if (mat.map && mat.map !== composed && mat.userData && mat.userData.looksComposed) {
        mat.map.dispose();
      }
      mat.map = composed;
      mat.userData.looksComposed = true;
      if (maps === 'pbr' && grass.nor) {
        mat.normalMap = grass.nor;
        mat.normalScale = new THREE.Vector2(0.7, 0.7);
        mat.roughnessMap = grass.rough;
        mat.roughness = 1;
      } else {
        mat.normalMap = null;
        mat.roughnessMap = null;
        mat.roughness = 0.92;
      }
      mat.envMapIntensity = 0.7;
      mat.needsUpdate = true;
    }
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !m.isMeshStandardMaterial) continue;
        if (m.userData && m.userData.looksSkip) continue;
        if (o === groundMesh) continue;
        if (o.name === 'gateLed' || (o.parent && o.parent.userData && o.parent.userData.led === o)) continue;
        m.envMapIntensity = m.envMapIntensity == null ? 1 : m.envMapIntensity;
        // Procedural plaster facades: canvas window maps stay as fallback albedo
        // until we attach real PBR detail. Only retarget materials that still
        // use a canvas (no image src) and look like walls.
        if (m.userData.looksFacade) {
          // Keep the canvas window albedo; plaster is only contact detail.
          if (maps === 'pbr' && facade.nor) {
            m.normalMap = facade.nor;
            m.normalScale = new THREE.Vector2(0.45, 0.45);
            m.roughnessMap = facade.rough;
            m.roughness = 1;
          } else {
            m.normalMap = null;
            m.roughnessMap = null;
            m.roughness = 0.9;
          }
          m.envMapIntensity = 0.85;
          m.needsUpdate = true;
        }
        if (m.userData.looksRoof && concrete.diff) {
          m.map = concrete.diff;
          m.map.repeat.set(2, 2);
          if (maps === 'pbr' && concrete.nor) {
            m.normalMap = concrete.nor;
            m.roughnessMap = concrete.rough;
            m.roughness = 1;
          }
          m.needsUpdate = true;
        }
        const set = m.userData.looksSet;
        if (set) {
          const pack = set === 'wood' ? facade
            : set === 'grass' ? grass
            : set === 'asphalt' ? asphalt
            : set === 'concrete' ? concrete
            : facade;
          if (pack && pack.diff && !m.userData.looksComposed && !m.map) {
            m.map = pack.diff;
            if (m.map.repeat) m.map.repeat.set(2, 2);
          }
          if (maps === 'pbr' && pack.nor) {
            m.normalMap = pack.nor;
            m.normalScale = new THREE.Vector2(set === 'wood' ? 0.35 : 0.7, set === 'wood' ? 0.35 : 0.7);
            m.roughnessMap = pack.rough;
            m.roughness = 1;
          } else {
            m.normalMap = null;
            m.roughnessMap = null;
          }
          m.envMapIntensity = 0.8;
          m.needsUpdate = true;
        }
      }
    });
    applyAniso(scene, Math.min(maxAniso, p.anisotropy));
  }

  function applyLights(p) {
    applyLighting();
    sun.castShadow = !!p.shadows;
    sun.intensity = LIGHTING.sunIntensity;
    if (sunFill) sunFill.intensity = LIGHTING.fillIntensity;
    if (hemi) hemi.intensity = LIGHTING.hemiIntensity;
    const n = p.shadowMapSize;
    if (sun.shadow.mapSize.x !== n) {
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      sun.shadow.mapSize.set(n, n);
    }
  }

  // Every setQuality in flight, so the boot hold can wait for all of them: a
  // ?quality= link's setQuality (sim.html applyQueryBoot, once the tracks
  // load) overlaps afterFirstFrame's own, and fps.ready used to follow
  // whichever settled first.
  const qualityInFlight = new Set();
  function setQuality(name, fromAuto) {
    const p = setQualityNow(name, fromAuto);
    qualityInFlight.add(p);
    const done = () => { qualityInFlight.delete(p); };
    p.then(done, done);
    return p;
  }

  async function setQualityNow(name, fromAuto) {
    if (name !== 'low' && name !== 'med' && name !== 'high' && name !== 'auto') return applied;
    if (!fromAuto) {
      choice = name;
      saveChoice(name);
    }
    const next = name === 'auto'
      ? autoCap || resolveAutoQuality({ mobile, gpu: gpuHint(renderer).tier })
      : name;
    applied = next;
    const p = presetOf(next);
    renderer.setPixelRatio(p.pixelRatio);
    applyLights(p);
    if (qualityWantsPost()) {
      try { await ensureComposer(); } catch (e) { /* renderer-only fallback */ }
    }
    if (aoPass) aoPass.enabled = !!p.ao && qualityWantsPost();
    if (bloomPass) bloomPass.enabled = p.bloom !== false && (p.bloomScale || 0) > 0 && qualityWantsPost();
    applyMapPostNow();
    applyFpvUniforms();
    sizeComposer();
    if (ctx.onResize) ctx.onResize();
    // The HDRI and the world maps are independent (IBL vs material maps):
    // fetched and decoded side by side, not one after the other.
    const hdrDone = ensureHdr(mobile && p.hdri === '2k' ? '1k' : p.hdri).catch((e) => console.warn('looks HDRI', e));
    const mapsDone = applyWorldMaps().catch((e) => console.warn('looks PBR', e));
    await hdrDone;
    await mapsDone;
    applyMapLooksNow();
    applyLighting();
    fps.auto = {};
    return applied;
  }

  function setFpv(opts) {
    if (!opts) return fpv;
    if (opts.enabled != null) fpv.enabled = !!opts.enabled;
    if (opts.style) fpv.style = opts.style === 'analog' ? 'analog' : 'hd';
    if (opts.motionBlur != null) fpv.motionBlur = !!opts.motionBlur;
    saveFpv(fpv);
    applyFpvUniforms();
    return fpv;
  }

  function setLookSpot(name) {
    lookSpot = name && LOOK_SPOTS[name] ? name : null;
    applyFpvUniforms();
  }

  function applyLookSpot() {
    if (lookSpot) {
      const s = LOOK_SPOTS[lookSpot];
      camera.position.set(s.pos[0], s.pos[1], s.pos[2]);
      camera.lookAt(s.target[0], s.target[1], s.target[2]);
      if (camera.fov !== 70) { camera.fov = 70; camera.updateProjectionMatrix(); }
      return true;
    }
    if (menuOpen) {
      const t = performance.now() * 0.00007 + 2.4;
      camera.position.set(orbit.cx + Math.sin(t) * orbit.r, orbit.h, orbit.cz + Math.cos(t) * orbit.r);
      camera.lookAt(orbit.cx, orbit.cy, orbit.cz);
      const fov = orbit.fov || 62;
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      return true;
    }
    return false;
  }

  function setMenuOpen(v) {
    menuOpen = !!v;
    const el = document.getElementById('startMenu');
    if (el) el.classList.toggle('open', menuOpen);
    document.body.classList.toggle('menu-open', menuOpen);
  }

  function setOrbit(next) {
    if (!next) return orbit;
    orbit = Object.assign({}, orbit, next);
    return orbit;
  }

  function applyMapLooksNow() {
    const spec = mapLooksSpec;
    if (!spec) return;
    if (scene.fog && spec.fog != null) scene.fog.density = spec.fog;
    if (spec.sun != null) sun.intensity = spec.sun;
    if (hemi && spec.hemi != null) hemi.intensity = spec.hemi;
  }
  function setMapLooks(spec) {
    if (!spec) return;
    if (cityLighting == null) {
      cityLighting = {
        fog: scene.fog ? scene.fog.density : LIGHTING.fogDensity,
        sun: sun.intensity,
        hemi: hemi ? hemi.intensity : LIGHTING.hemiIntensity,
      };
    }
    mapLooksSpec = spec;
    applyMapLooksNow();
    applyLighting();
  }
  function setMapLighting(spec) {
    if (!spec) return;
    mapLighting = spec;
    mapLooksSpec = spec.looks || mapLooksSpec;
    skyMode = spec.sky === 'gradient' ? 'gradient' : 'hdri';
    applyMapLooksNow();
    // Missing env shows the fog-colour sky (never the shared dawn HDRI on the
    // yard — that reads flat grey). Load it now for the yard, or once quality
    // has asked for HDRIs.
    const r = applyLighting();
    if (!r.envReady && (r.want === 'yard' || r.want === 'look' || r.want === 'overcast' || hdriLevel)) {
      ensureHdr().catch((e) => console.warn('looks HDRI', e));
    }
    return mapLighting;
  }

  function applyMapPostNow() {
    const p = presetOf(applied);
    const wantsBloom = p.bloom !== false && (p.bloomScale || 0) > 0;
    const yard = mapLighting && mapLighting.mapId === 'backyard';
    const wantsAo = !!p.ao && (!yard || applied === 'high');
    const wantsGrade = p.grade !== false && qualityWantsPost();
    const spec = mapPostSpec || {};
    if (bloomPass) bloomPass.enabled = wantsBloom && spec.bloom !== false;
    if (aoPass) aoPass.enabled = wantsAo;
    const aoAmt = spec.ao == null ? 0.4 : spec.ao;
    if (aoPass && aoPass.uniforms && aoPass.uniforms.amount) {
      aoPass.uniforms.amount.value = wantsAo ? (applied === 'high' ? aoAmt : aoAmt * 0.75) : 0;
    }
    if (!fpvPass || !fpvPass.uniforms) return;
    const u = fpvPass.uniforms;
    const lift = spec.lift || [0, 0, 0];
    const gain = spec.gain || [1, 1, 1];
    if (u.lift && u.lift.value && u.lift.value.set) u.lift.value.set(lift[0], lift[1], lift[2]);
    if (u.gain && u.gain.value && u.gain.value.set) u.gain.value.set(gain[0], gain[1], gain[2]);
    if (u.gamma) u.gamma.value = spec.gamma == null ? 1 : spec.gamma;
    if (u.grade) u.grade.value = wantsGrade ? (spec.gradeAmt == null ? 1 : spec.gradeAmt) : 0;
    if (u.mapVignette) u.mapVignette.value = wantsGrade ? (spec.vignette == null ? 0.34 : spec.vignette) : 0;
    if (bloomPass && bloomPass.highPassUniforms.lookMask) bloomPass.highPassUniforms.lookMask.value = spec.bloomMask ? 1 : 0;
  }
  function setMapPost(spec) {
    if (spec && spec.post) {
      const post = spec.post;
      mapPostSpec = {
        lift: post.lift || [0, 0, 0],
        gamma: post.gamma == null ? 1 : post.gamma,
        gain: post.gain || [1, 1, 1],
        vignette: post.vignette == null ? 0.34 : post.vignette,
        ao: post.ao == null ? 0.4 : post.ao,
        grain: post.grain == null ? 0 : post.grain,
        gradeAmt: post.grade === false ? 0 : 1,
        bloom: post.bloom !== false,
        bloomMask: !!post.bloomMask,
      };
    } else {
      mapPostSpec = spec || null;
    }
    applyMapPostNow();
    applyFpvUniforms();
  }

  function tick(now) {
    if (fpvPass && fpvPass.uniforms && fpvPass.uniforms.time) {
      fpvPass.uniforms.time.value = now * 0.001;
    }
    if (!fps.t0) fps.t0 = now;
    const dt = fps._last ? now - fps._last : 0;
    const inst = dt ? 1000 / Math.max(1, dt) : 60;
    fps._last = now;
    fps.inst = inst;
    fps.samples.push(inst);
    fps.sum += inst;
    if (fps.samples.length > 90) fps.sum -= fps.samples.shift();
    fps.avg = fps.sum / fps.samples.length;
    if (perf && !perf.done && fps.ready && dt) perfTick(now, dt);
    if (choice === 'auto' && now - fps.t0 > 3000) {
      const down = autoQualityStep(fps.auto, dt, applied);
      if (down) { autoCap = down; setQuality('auto', true); }
    }
    const hud = document.getElementById('fpsHud');
    if (hud) hud.textContent = fpsHudText(fps.avg, applied);
  }

  async function afterFirstFrame() {
    if (firstFrameDone) return;
    firstFrameDone = true;
    bootHold = true;
    if (qualityWantsPost()) {
      try { await ensureComposer(); } catch (e) { /* renderer-only fallback */ }
    }
    try { await setQuality(choice); } catch (e) { console.warn('looks quality', e); }
    while (qualityInFlight.size) await Promise.allSettled([...qualityInFlight]);
    try { await precompileHeld(); } catch (e) { /* the release frame compiles */ }
    releaseBootHold();
    fps.ready = true;
    readyResolve();
  }

  // The scene programs the next frame draws, created now with the state it
  // draws in (scene IBL, composer target or the canvas). renderer.compile()
  // makes programs only, no draw; it walks every mesh, so a stand-in root
  // hands it the visible ones on the camera's layers (not hidden maps, not
  // the shadow-only proxy). Lights still come from the scene.
  function compileFinal() {
    const visible = {
      traverse(cb) { scene.traverseVisible((o) => { if (o.layers.test(camera.layers)) cb(o); }); },
      traverseVisible() {},
    };
    const prev = renderer.getRenderTarget();
    // The target the next frame draws into: sim.html's loop draws through
    // whichever composer it was handed, at low too, once one exists.
    const c = composer || heldComposer;
    renderer.setRenderTarget(c ? c.renderTarget1 : null);
    try { return renderer.compile(visible, camera, scene); }
    finally { renderer.setRenderTarget(prev); }
  }

  // Where the GPU links in parallel (KHR_parallel_shader_compile), compile
  // the final variants while still held, so boot frames keep drawing the
  // first frame's picture until they are linked; the IBL is on the scene
  // only for the synchronous compile() call. Without the extension (e.g.
  // SwiftShader) this is a no-op and the frame after the release links them.
  async function precompileHeld() {
    if (!bootHold || !renderer.extensions.has('KHR_parallel_shader_compile')) return;
    bootHold = false;
    applyLighting();
    let mats;
    try { mats = compileFinal(); }
    finally { bootHold = true; applyLighting(); }
    const progs = [];
    mats.forEach((m) => { const p = renderer.properties.get(m).currentProgram; if (p) progs.push(p); });
    const t0 = performance.now();
    while (progs.some((p) => !p.isReady()) && performance.now() - t0 < 4000) {
      await new Promise((r) => setTimeout(r, 16));
    }
  }

  // IBL and post chain on in one synchronous step: one recompile frame.
  function releaseBootHold() {
    if (!bootHold) return;
    bootHold = false;
    applyLighting();
    if (heldComposer) {
      composer = heldComposer;
      heldComposer = null;
      sizeComposer();
      if (ctx.onComposer) ctx.onComposer(composer);
      if (ctx.onResize) ctx.onResize();
    }
    try { compileFinal(); } catch (e) { /* the frame compiles */ }
  }

  function upgradeMaterials(root) {
    if (!root) return;
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m && m.isMeshStandardMaterial) {
          if (m.userData && m.userData.looksSkip) continue;
          m.envMapIntensity = 1.05;
          if (m.roughness == null) m.roughness = 0.7;
        }
      }
    });
    applyAniso(root, Math.min(maxAniso, presetOf(applied).anisotropy));
  }

  function confirmSaves() {
    const out = { ok: true, found: {}, missing: [] };
    for (const k of EXISTING_SAVE_KEYS) {
      let v = null;
      try { v = localStorage.getItem(k); } catch (e) { v = null; }
      if (v == null) out.missing.push(k);
      else {
        out.found[k] = v.slice(0, 80);
        if (k.indexOf('Ghost') !== -1 || k === 'ryflyRates') {
          try { JSON.parse(v); } catch (e) { out.ok = false; out.missing.push(k + ':bad-json'); }
        }
      }
    }
    const prefixes = ['ryflyAxisMap_', 'ryflyRadioPreset_'];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (prefixes.some((p) => k && k.indexOf(p) === 0)) out.found[k] = (localStorage.getItem(k) || '').slice(0, 80);
      }
    } catch (e) { /* ignore */ }
    // New keys must not collide
    out.newKeys = {
      quality: QUALITY_KEY, fpv: FPV_KEY, crosshair: CROSSHAIR_KEY,
      customTracks: 'quadmathSimCustomTracks',
      selectedTrack: 'quadmathSimTrack',
      whoop: 'quadmathSimWhoop',
      touch: 'quadmathSimTouch',
      flightMode: 'quadmathSimFlightMode',
      threeD: 'quadmathSim3D',
      secrets: 'quadmathSimSecrets',
    };
    return out;
  }

  // First frame uses the canvas sky + renderer.render. Composer, HDRI, and
  // PBR maps wait for afterFirstFrame so a phone is not blocked on addons.
  const bootP = presetOf(applied);
  renderer.setPixelRatio(bootP.pixelRatio);
  applyLights(bootP);
  let composerReady = null;
  function ensureComposer() {
    if (!composerReady) {
      composerReady = buildComposer().then(function (c) {
        // Held at boot (releaseBootHold puts it back): sim.html and the
        // composer getter draw through it as soon as it is set.
        if (bootHold) { heldComposer = c; composer = null; }
        else if (ctx.onComposer) ctx.onComposer(c);
        return c;
      }).catch(function () { return null; });
    }
    return composerReady;
  }

  return {
    get composer() { return qualityWantsPost() ? composer : null; },
    get bloomPass() { return bloomPass; },
    get aoPass() { return aoPass; },
    get choice() { return choice; },
    get applied() { return applied; },
    get mobile() { return mobile; },
    get shadowMapSize() { return presetOf(applied).shadowMapSize; },
    get fpv() { return fpv; },
    get menuOpen() { return menuOpen; },
    fps,
    fpsHudText,
    qualityLabels: QUALITY_LABELS,
    attachSky(sky, sprite) { skyMesh = sky; sunSprite = sprite; },
    attachGround(mesh) { groundMesh = mesh; },
    attachHemi(h) { /* reserved */ },
    sizeComposer,
    setQuality,
    setFpv,
    setLookSpot,
    applyLookSpot,
    setMenuOpen,
    setOrbit,
    setMapLooks,
    setMapLighting,
    setMapPost,
    setSkyMode,
    // Yaw blur, pixels at 1080p (sim-look.js yawBlurPx); the look's lens only.
    setYawBlur(px) {
      if (!fpvPass || !fpvPass.uniforms.blur) return;
      const on = fpvPass.uniforms.lens && fpvPass.uniforms.lens.value > 0.5;
      fpvPass.uniforms.blur.value.set(on && px > 0.05 ? px / 1920 : 0, 0);
    },
    setGrade(v) {
      if (v && typeof v === 'object') {
        setMapPost(v);
        return;
      }
      if (fpvPass && fpvPass.uniforms && fpvPass.uniforms.grade) {
        fpvPass.uniforms.grade.value = v ? 1 : 0;
        applyFpvUniforms();
      }
    },
    get skyMode() { return skyMode; },
    tick,
    afterFirstFrame,
    upgradeMaterials,
    confirmSaves,
    downloadBytes() { return { bytes: bytes.n, mb: +(bytes.n / 1e6).toFixed(2), applied, hdri: envLevel }; },
    gpu: gpuHint(renderer),
    ready,
  };
}
