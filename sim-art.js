// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim art — original procedural vibes. Phase 1 paints City as
// Neon Current. Kenney CC0 cars/props load from sim-art-kit.js with a
// procedural fallback. Nothing here is copied from WebFPV.
// Visual only: do not push new colliders, do not move gates.

import { hexNum } from './sim-art-city.js?v=333149101c29';
import { lookVibe, markBloom } from './sim-look.js?v=80d078d46f9c';
import { HOUSE_KEY, DEPOT_KEY, DEPOT_SHADOW, BANDO_KEY, BANDO_SHADOW, BANDO_SHADOW_INTENSITY, PLAYGROUND_KEY, PLAYGROUND_SHADOW } from './sim-maps.js?v=569bc4c354a2';
export {
  FELT_SCALE, applyFeltMaterial, feltBasic, feltClay, feltEmissive,
  studioPhoneBudget, qualityWantsStudioBloom,
} from './sim-art-felt.js?v=46192cc1defd';
export {
  hexNum, qualityWantsBloom, qualityWantsAo, qualityWantsGrade,
  qualityWantsReflections, qualityWantsParticles,
  qualityBudget, propClearOfCourse, planCityProps, planPortalBlocks,
  collectBuildingFootprints,
  hideStockCityMeshes, decorateVibeGate, pulseCityGate, tickCityArt,
  applySkyTexture, applyVibeLighting, applyResolvedLighting, disposeArtGroup,
  restyleCity, buildCityDressing,
  buildDreamlandArt, restyleMesas, restyleLandmarks, restyleDiveTubes, attachWetReflector,
  makeWetRoadMaterial, buildNeonCity,
  SIGN_WORDS, GATE_STYLES, BRAND_BLOCKLIST, signsAreOriginal, RAIN_KEY,
  loadRain, saveRain, distToSeg, pointHitsGate,
  CAR_TYPES, carTypeForSeed, carYawFromDir, carHeading, makeCarGeo,
} from './sim-art-city.js?v=333149101c29';
export {
  LIVING_STOCK, LIVING_KEEP_GATES, livingWantsGlow, livingBudget, planLivingKit,
  hideStockLivingMeshes, restyleLivingShell, buildClayParlor,
  decorateLivingGate, pulseLivingGate, tickLivingArt, restyleLiving,
} from './sim-art-living.js?v=390341910713';
export {
  GARAGE_STOCK, GARAGE_KEEP_GATES, garageWantsGlow, garageBudget, planGarageKit,
  hideStockGarageMeshes, restyleGarageShell, buildVoltStall,
  decorateGarageGate, pulseGarageGate, tickGarageArt, restyleGarage,
} from './sim-art-garage.js?v=d76e396c67ba';
export {
  WAREHOUSE_STOCK, WAREHOUSE_KEEP_GATES, warehouseWantsGlow, warehouseBudget, planWarehouseKit,
  hideStockWarehouseMeshes, restyleWarehouseShell, buildIonNave,
  decorateWarehouseGate, pulseWarehouseGate, tickWarehouseArt, restyleWarehouse,
} from './sim-art-warehouse.js?v=6fa37fa6724f';

export {
  GYM_STOCK, GYM_KEEP_GATES, gymWantsGlow, gymBudget,
  hideStockGymMeshes, restyleGymShell, buildAmberCourt,
  decorateGymGate, pulseGymGate, tickGymArt, restyleGym,
  planGymKit,
} from './sim-art-gym.js?v=64713540bd52';

export {
  OFFICE_STOCK, OFFICE_KEEP_GATES, officeWantsGlow, officeBudget, planOfficeKit,
  hideStockOfficeMeshes, restyleOfficeShell, buildPaperSun,
  decorateOfficeGate, pulseOfficeGate, tickOfficeArt, restyleOffice,
} from './sim-art-office.js?v=5cd7d6a3b80c';

export {
  TRAINER_STOCK, TRAINER_KEEP_GATES, trainerWantsGlow, trainerBudget,
  hideStockTrainerMeshes, restyleTrainerShell, buildLicoriceGrid,
  decorateTrainerGate, pulseTrainerGate, tickTrainerArt, restyleTrainer,
} from './sim-art-trainer.js?v=9ea1d2284774';

export {
  BACKYARD_STOCK, BACKYARD_KEEP_GATES, backyardWantsGlow, backyardBudget,
  hideStockBackyardMeshes, restyleBackyardShell, buildRyanYard, buildJadeLot,
  decorateBackyardGate, pulseBackyardGate, tickBackyardArt, restyleBackyard,
  planBackyardKit,
} from './sim-art-backyard.js?v=aaadfe481750';

export {
  ROOM_STOCK, ROOM_KEEP_GATES, roomWantsGlow, roomBudget,
  hideStockRoomMeshes, restyleRoomShell, buildPocketStage,
  decorateRoomGate, pulseRoomGate, tickRoomArt, restyleRoom,
} from './sim-art-room.js?v=b11493420fb2';
export {
  tryDressCityKit, kitBytesForQuality, CITY_KIT_CARS, CITY_KIT_PROPS,
  tryDressGarageKit, garageKitBytesForQuality, GARAGE_KIT_CORE, GARAGE_KIT_EXTRA, GARAGE_KIT_SKIP,
  tryDressWarehouseKit, warehouseKitBytesForQuality, WAREHOUSE_KIT_CORE, WAREHOUSE_KIT_EXTRA,
  tryDressOfficeKit, officeKitBytesForQuality, OFFICE_KIT_CORE, OFFICE_KIT_EXTRA,
  tryDressGymKit, gymKitBytesForQuality, GYM_KIT_CORE, GYM_KIT_EXTRA,
  tryDressLivingKit, livingKitBytesForQuality, LIVING_KIT_CORE, LIVING_KIT_EXTRA,
  tryDressBackyardKit, backyardKitBytesForQuality, BACKYARD_KIT_CORE, BACKYARD_KIT_EXTRA,
} from './sim-art-kit.js?v=5d9df7b450e6';

export const CITY_VIBE_ID = 'city';
export const LIVING_VIBE_ID = 'living';
export const GARAGE_VIBE_ID = 'garage';
export const WAREHOUSE_VIBE_ID = 'warehouse';
export const GYM_VIBE_ID = 'gym';
export const OFFICE_VIBE_ID = 'office';
export const TRAINER_VIBE_ID = 'trainer';
export const BACKYARD_VIBE_ID = 'backyard';
export const ROOM_VIBE_ID = 'room';


export const VIBES = Object.freeze({
  city: Object.freeze({
    id: 'city',
    name: 'Neon Current',
    tagline: 'Synthwave night grid, rain-slick streets, bloom on the gates',
    implemented: true,
    time: 'night',
    sky: 'gradient',
    palette: Object.freeze({
      void: '#070014',
      zenith: '#1a0533',
      horizon: '#ff2bd6',
      dusk: '#ff6b3d',
      street: '#0c0a12',
      sidewalk: '#16101c',
      lane: '#ff3cac',
      laneAlt: '#00f0ff',
      facade: '#120816',
      facadeAlt: '#1a1028',
      windowOn: '#ffd36a',
      windowAlt: '#5ce1ff',
      neonA: '#ff2bd6',
      neonB: '#00f0ff',
      neonC: '#ff7a18',
      mesa: '#3a1840',
      gateA: '#FF4D1A',
      gateB: '#3DDC97',
    }),
    lighting: Object.freeze({
      sunColor: 0x88a0ff,
      sunIntensity: 0.30,
      fillColor: 0xff2bd6,
      fillIntensity: 0.16,
      hemiSky: 0x3a1870,
      hemiGround: 0x1a0820,
      hemiIntensity: 0.56,
      exposure: 0.58,
      fogColor: 0x1a0830,
      fogDensity: 0.00112,
      bloomStrength: 0.42,
      bloomRadius: 0.36,
      bloomThreshold: 0.90,
      gateEmissive: 5.4,
      gateEmissiveActive: 7.2,
    }),
    looks: Object.freeze({ fog: 0.00112, sun: 0.30, env: 0.18, bg: 0.16, hemi: 0.56 }),
    gates: Object.freeze({ style: 'unique-neon', keepBrand: true }),
    props: Object.freeze([
      'setback towers', 'window shader', 'blade signs', 'wet street',
      'parked cars', 'benches', 'kiosks', 'steam vents', 'rain', 'moon',
      'open interiors', 'spin grove', 'roof holes', 'alley gaps',
    ]),
    post: Object.freeze({
      bloom: true, analog: false, grade: true,
      lift: Object.freeze([0.018, 0.0, 0.046]),
      gamma: 0.90,
      gain: Object.freeze([1.08, 0.94, 1.14]),
      vignette: 0.46,
      ao: 0.48,
    }),
  }),
  living: Object.freeze({
    id: 'living',
    name: 'Clay Parlor',
    tagline: 'Felt Scale reference: candy-clay living room, gummy lamp, felt bounce',
    implemented: true,
    time: 'overcast day',
    sky: 'none',
    palette: Object.freeze({
      void: '#f4d6c6', zenith: '#7ec8e3', horizon: '#ffe08a', dusk: '#ff6b9a',
      street: '#d8c2a8', sidewalk: '#eee4d4', lane: '#ff6b9a', laneAlt: '#7ec8e3',
      facade: '#f4d6c6', facadeAlt: '#efe0d0', windowOn: '#ffe08a', windowAlt: '#7ec8e3',
      neonA: '#ff6b9a', neonB: '#7ec8e3', neonC: '#ffe08a', mesa: '#c9a87a',
      gateA: '#ff6b9a', gateB: '#7ec8e3',
    }),
    lighting: Object.freeze({
      sunColor: 0xffe0c0, sunIntensity: 0.36, fillColor: 0xffe08a, fillIntensity: 0.22,
      hemiSky: 0x7ec8e3, hemiGround: 0xf4d6c6, hemiIntensity: 0.68,
      exposure: 0.74, fogColor: 0xf0e4d4, fogDensity: 0.0052,
      bloomStrength: 0, bloomRadius: 0.28, bloomThreshold: 0.92,
      gateEmissive: 2.4, gateEmissiveActive: 3.4,
    }),
    looks: Object.freeze({ fog: 0.0052, sun: 0.36, env: 0.18, bg: 0.42, hemi: 0.68 }),
    gates: Object.freeze({ style: 'clay-ring', keepBrand: false }),
    props: Object.freeze(['felt sofa', 'gummy lamp', 'block bookshelf', 'clay banner', 'felt nook']),
    post: Object.freeze({
      bloom: false, analog: false,
      lift: Object.freeze([0.06, 0.028, 0.010]),
      gamma: 1.06,
      gain: Object.freeze([1.14, 1.02, 0.88]),
      vignette: 0.20,
      ao: 0.28,
    }),
  }),
  garage: Object.freeze({
    id: 'garage',
    name: 'Volt Stall',
    tagline: 'Night workshop, sodium spill, cyan work tubes',
    implemented: true,
    time: 'night',
    sky: 'none',
    palette: Object.freeze({
      void: '#14161c', zenith: '#1c2430', horizon: '#ffb347', dusk: '#2de2e6',
      street: '#1a1c20', sidewalk: '#2a2c30', lane: '#ffb347', laneAlt: '#2de2e6',
      facade: '#3d4654', facadeAlt: '#2a3038', windowOn: '#ffb347', windowAlt: '#2de2e6',
      neonA: '#ffb347', neonB: '#2de2e6', neonC: '#c45a22', mesa: '#2a2c30',
      gateA: '#ffb347', gateB: '#2de2e6',
    }),
    lighting: Object.freeze({
      sunColor: 0xffb347, sunIntensity: 0.2, fillColor: 0x2de2e6, fillIntensity: 0.22,
      hemiSky: 0x1c2430, hemiGround: 0x14161c, hemiIntensity: 0.60,
      exposure: 0.55, fogColor: 0x14161c, fogDensity: 0.003,
      bloomStrength: 0.7, bloomRadius: 0.4, bloomThreshold: 0.9,
      gateEmissive: 5.2, gateEmissiveActive: 7,
    }),
    looks: Object.freeze({ fog: 0.003, sun: 0.2, env: 0.26, bg: 0.28, hemi: 0.60 }),
    gates: Object.freeze({ style: 'square-neon', keepBrand: false }),
    props: Object.freeze(['jacked car', 'open bench', 'shelf gaps', 'bike rim', 'tire stack']),
    post: Object.freeze({
      bloom: true, analog: false,
      lift: Object.freeze([0.03, 0.01, 0.0]),
      gamma: 0.94,
      gain: Object.freeze([1.12, 0.96, 0.88]),
      vignette: 0.40,
      ao: 0.50,
    }),
  }),
  warehouse: Object.freeze({
    id: 'warehouse',
    name: 'Ion Nave',
    tagline: 'Bioluminescent rack cathedral, teal aisle runners',
    implemented: true,
    time: 'windowless',
    sky: 'none',
    palette: Object.freeze({
      void: '#0b1218', zenith: '#102028', horizon: '#39ffb0', dusk: '#7a5cff',
      street: '#12181e', sidewalk: '#1b2228', lane: '#39ffb0', laneAlt: '#7a5cff',
      facade: '#1b3a4a', facadeAlt: '#163040', windowOn: '#39ffb0', windowAlt: '#7a5cff',
      neonA: '#39ffb0', neonB: '#7a5cff', neonC: '#c45a22', mesa: '#1b3a4a',
      gateA: '#39ffb0', gateB: '#7a5cff',
    }),
    lighting: Object.freeze({
      sunColor: 0x7a5cff, sunIntensity: 0.26, fillColor: 0x39ffb0, fillIntensity: 0.14,
      hemiSky: 0x1a3040, hemiGround: 0x0b1218, hemiIntensity: 0.4,
      exposure: 0.6, fogColor: 0x0b1218, fogDensity: 0.0014,
      bloomStrength: 0.65, bloomRadius: 0.4, bloomThreshold: 0.88,
      gateEmissive: 5.5, gateEmissiveActive: 7.2,
    }),
    looks: Object.freeze({ fog: 0.0014, sun: 0.26, env: 0.32, bg: 0.18, hemi: 0.4 }),
    gates: Object.freeze({ style: 'hex-frame', keepBrand: false }),
    props: Object.freeze(['aisle arrows', 'rack edges', 'spore cans', 'ion sign', 'loft spores']),
    post: Object.freeze({
      bloom: true, analog: false,
      lift: Object.freeze([0.0, 0.028, 0.04]),
      gamma: 0.90,
      gain: Object.freeze([0.92, 1.06, 1.12]),
      vignette: 0.38,
      ao: 0.48,
    }),
  }),
  backyard: Object.freeze({
    id: 'backyard',
    name: "Ryan's Yard",
    tagline: 'Sunny Phoenix backyard, leafy trees, striped turf, pool',
    implemented: true,
    time: 'afternoon',
    sky: 'hdri',
    palette: Object.freeze({
      void: '#c8b89a', zenith: '#8eb4c8', horizon: '#e8c9a0', dusk: '#c45a32',
      street: '#3f8a4a', sidewalk: '#c2b39a', lane: '#2ec4b6', laneAlt: '#e8d4a8',
      facade: '#c4a882', facadeAlt: '#b89a72', windowOn: '#6a8aaa', windowAlt: '#8aa8c0',
      neonA: '#c45a32', neonB: '#2ec4b6', neonC: '#3f8a4a', mesa: '#e8a04a',
      gateA: '#c45a32', gateB: '#c4a882',
    }),
    lighting: Object.freeze({
      sunColor: 0xffe6b0, sunIntensity: 1.18, fillColor: 0xe8d2a8, fillIntensity: 0.48,
      hemiSky: 0xb4d4e8, hemiGround: 0xd4c09a, hemiIntensity: 0.90,
      exposure: 0.74, fogColor: 0xb8d0e4, fogDensity: 0.0018,
      bloomStrength: 0.18, bloomRadius: 0.28, bloomThreshold: 0.88,
      gateEmissive: 1.2, gateEmissiveActive: 1.8,
      // Phoenix afternoon: raise the key so it matches kloofendal, then
      // tight-frustum the 2048 map around the whoop instead of the city arena.
      // Shade-side CMU is backlit from this azimuth — warm fill + high hemi
      // keep the block tan instead of chocolate.
      sunElevation: 44, sunAzimuth: 118,
      shadowViewR: 30, shadowHeight: 12,
      shadowBias: -0.00018, shadowNormalBias: 0.04,
      shadowIntensity: 0.58,
    }),
    looks: Object.freeze({ fog: 0.0018, sun: 1.05, env: 1.15, bg: 0.30, hemi: 0.90 }),
    gates: Object.freeze({ style: 'stucco-tile', keepBrand: false }),
    props: Object.freeze(['PVC gate', 'kidney pool', 'full-yard mesh fence', 'ficus planter', 'west side alley']),
    post: Object.freeze({
      bloom: true, analog: false,
      lift: Object.freeze([0.010, 0.012, 0.006]),
      gamma: 0.96,
      gain: Object.freeze([1.10, 1.12, 1.02]),
      vignette: 0.26,
      ao: 0.28,
      grain: 0.028,
    }),
  }),
  office: Object.freeze({
    id: 'office',
    name: 'Paper Sun',
    tagline: 'Toon-shaded morning office, hard shadows, primary hoops',
    implemented: true,
    time: 'morning',
    sky: 'none',
    palette: Object.freeze({
      void: '#fff4d2', zenith: '#9ad4ff', horizon: '#ffd27a', dusk: '#ff5c5c',
      street: '#e8e0d0', sidewalk: '#fff4d2', lane: '#3d7dff', laneAlt: '#ff5c5c',
      facade: '#fff4d2', facadeAlt: '#f0e8d4', windowOn: '#3d7dff', windowAlt: '#2ae59b',
      neonA: '#ff5c5c', neonB: '#3d7dff', neonC: '#2ae59b', mesa: '#e8d8b0',
      gateA: '#ff5c5c', gateB: '#3d7dff',
    }),
    lighting: Object.freeze({
      sunColor: 0xfff0c8, sunIntensity: 1.1, fillColor: 0x9ad4ff, fillIntensity: 0.18,
      hemiSky: 0x9ad4ff, hemiGround: 0xfff4d2, hemiIntensity: 0.55,
      exposure: 0.72, fogColor: 0xfff4d2, fogDensity: 0.0012,
      bloomStrength: 0.22, bloomRadius: 0.24, bloomThreshold: 0.86,
      gateEmissive: 2.8, gateEmissiveActive: 3.8,
    }),
    looks: Object.freeze({ fog: 0.0012, sun: 1.1, env: 0.6, bg: 0.5, hemi: 0.55 }),
    gates: Object.freeze({ style: 'toon-hoop', keepBrand: false }),
    props: Object.freeze(['flat cubicles', 'bold decals', 'paper plants', 'sun lantern', 'paper loft']),
    post: Object.freeze({
      bloom: false, analog: false,
      lift: Object.freeze([0.02, 0.018, 0.0]),
      gamma: 1.04,
      gain: Object.freeze([1.06, 1.02, 0.96]),
      vignette: 0.22,
      ao: 0.32,
    }),
  }),
  gym: Object.freeze({
    id: 'gym',
    name: 'Amber Court',
    tagline: 'Golden-hour gym, honey wood, long sun on the paint',
    implemented: true,
    time: 'golden hour',
    sky: 'none',
    palette: Object.freeze({
      void: '#2a1a0c', zenith: '#f0b14b', horizon: '#ffd27a', dusk: '#c45a22',
      street: '#6a4224', sidewalk: '#8a5a30', lane: '#fff6d8', laneAlt: '#f0b14b',
      facade: '#b8b4aa', facadeAlt: '#8a8e94', windowOn: '#fff6d8', windowAlt: '#f0b14b',
      neonA: '#f0b14b', neonB: '#fff6d8', neonC: '#c45a22', mesa: '#6a4224',
      gateA: '#f0b14b', gateB: '#fff6d8',
    }),
    lighting: Object.freeze({
      sunColor: 0xffd27a, sunIntensity: 1.05, fillColor: 0xfff6d8, fillIntensity: 0.22,
      hemiSky: 0xf0b14b, hemiGround: 0x6a4224, hemiIntensity: 0.58,
      exposure: 0.64, fogColor: 0xc9a57a, fogDensity: 0.001,
      bloomStrength: 0.4, bloomRadius: 0.35, bloomThreshold: 1.0,
      gateEmissive: 3.6, gateEmissiveActive: 5,
    }),
    looks: Object.freeze({ fog: 0.001, sun: 1.05, env: 0.7, bg: 0.44, hemi: 0.58 }),
    gates: Object.freeze({ style: 'brass-wood', keepBrand: false }),
    props: Object.freeze(['honey bleachers', 'glow rims', 'dust motes', 'scoreboard', 'sideline clutter']),
    post: Object.freeze({
      bloom: true, analog: false,
      lift: Object.freeze([0.04, 0.018, 0.0]),
      gamma: 0.95,
      gain: Object.freeze([1.12, 1.04, 0.86]),
      vignette: 0.34,
      ao: 0.38,
    }),
  }),
  trainer: Object.freeze({
    id: 'trainer',
    name: 'Licorice Grid',
    tagline: 'Candy tape on a night meet floor, clay PVC frames',
    implemented: true,
    time: 'indoor night',
    sky: 'none',
    palette: Object.freeze({
      void: '#1a1020', zenith: '#2a1830', horizon: '#ff4d8d', dusk: '#ffe08a',
      street: '#1a1020', sidewalk: '#2a1830', lane: '#ff4d8d', laneAlt: '#00e5ff',
      facade: '#c8c4ba', facadeAlt: '#2a2c32', windowOn: '#ffe08a', windowAlt: '#00e5ff',
      neonA: '#ff4d8d', neonB: '#00e5ff', neonC: '#ffe08a', mesa: '#2a1830',
      gateA: '#ff4d8d', gateB: '#00e5ff',
    }),
    lighting: Object.freeze({
      sunColor: 0xffe08a, sunIntensity: 0.35, fillColor: 0xff4d8d, fillIntensity: 0.16,
      hemiSky: 0x2a1830, hemiGround: 0x1a1020, hemiIntensity: 0.36,
      exposure: 0.58, fogColor: 0x1a1020, fogDensity: 0.0028,
      bloomStrength: 0.45, bloomRadius: 0.35, bloomThreshold: 0.95,
      gateEmissive: 4.4, gateEmissiveActive: 6,
    }),
    looks: Object.freeze({ fog: 0.0028, sun: 0.35, env: 0.48, bg: 0.3, hemi: 0.36 }),
    gates: Object.freeze({ style: 'candy-torus', keepBrand: false }),
    props: Object.freeze(['candy tape', 'clay cones', 'gummy frames', 'meet sign', 'tape rolls']),
    post: Object.freeze({
      bloom: true, analog: false,
      lift: Object.freeze([0.03, 0.0, 0.04]),
      gamma: 0.93,
      gain: Object.freeze([1.10, 0.94, 1.08]),
      vignette: 0.40,
      ao: 0.44,
    }),
  }),
  room: Object.freeze({
    id: 'room',
    name: 'Pocket Stage',
    tagline: 'Clay diorama bedroom, desk-lamp key, felt rings',
    implemented: true,
    time: 'desk lamp',
    sky: 'none',
    palette: Object.freeze({
      void: '#eee8de', zenith: '#7ec8e3', horizon: '#ffb3c7', dusk: '#7a5130',
      street: '#7a5130', sidewalk: '#eee8de', lane: '#ffb3c7', laneAlt: '#7ec8e3',
      facade: '#eee8de', facadeAlt: '#d8d2c6', windowOn: '#7ec8e3', windowAlt: '#ffb3c7',
      neonA: '#ffb3c7', neonB: '#7ec8e3', neonC: '#ffe08a', mesa: '#7a5130',
      gateA: '#ffb3c7', gateB: '#7ec8e3',
    }),
    lighting: Object.freeze({
      sunColor: 0xffe6c4, sunIntensity: 0.36, fillColor: 0xffb3c7, fillIntensity: 0.2,
      hemiSky: 0xeee8de, hemiGround: 0x7a5130, hemiIntensity: 0.48,
      exposure: 0.64, fogColor: 0xeee8de, fogDensity: 0.0036,
      bloomStrength: 0.24, bloomRadius: 0.26, bloomThreshold: 0.84,
      gateEmissive: 2.2, gateEmissiveActive: 3.2,
    }),
    looks: Object.freeze({ fog: 0.0045, sun: 0.28, env: 0.5, bg: 0.32, hemi: 0.42 }),
    gates: Object.freeze({ style: 'felt-ring', keepBrand: false }),
    props: Object.freeze(['felt furniture', 'night window', 'desk lamp', 'stage banner', 'under-bed nook']),
    post: Object.freeze({
      bloom: false, analog: false,
      lift: Object.freeze([0.03, 0.02, 0.01]),
      gamma: 1.00,
      gain: Object.freeze([1.08, 0.98, 0.90]),
      vignette: 0.30,
      ao: 0.36,
    }),
  }),
  // The Rig is on the sim look (sim-look.js): its lighting, looks and post
  // come from LOOK, as will every map's that joins it. What is the Rig's own
  // is here: its name, palette, gates, props and the key's shadow box. Zone
  // hues on real surfaces and the edge lines are the builder's (sim-maps.js
  // RIG_LOOK).
  rig: lookVibe({
    id: 'rig',
    name: 'Soft Industrial',
    tagline: 'Industrial rig, one key light over an HDRI fill, painted zones on real surfaces',
    palette: Object.freeze({
      void: '#07080a', zenith: '#101216', horizon: '#f2f0ea', dusk: '#ff4d1a',
      street: '#2a2c30', sidewalk: '#1c1e22', lane: '#f2f0ea', laneAlt: '#ff4d1a',
      facade: '#1c1e22', facadeAlt: '#3a3d42', windowOn: '#f2f0ea', windowAlt: '#ff4d1a',
      neonA: '#f2f0ea', neonB: '#ff4d1a', neonC: '#3ddc97', mesa: '#101216',
      gateA: '#ff4d1a', gateB: '#3ddc97',
    }),
    // Plain brand rings: orange and green read hardest in the rig.
    gates: Object.freeze({ style: 'hard-ring', keepBrand: true }),
    // The rig itself: its six features are structure, not dressing.
    props: Object.freeze(['scaffold tower', 'ceiling pipe run', 'crate stacks', 'tunnel', 'loft', 'straight']),
    // The key's shadow box, world units, fitted to the 20 x 15 x 6 m room.
    shadow: Object.freeze({ viewR: 46, height: 26 }),
  }),
  // The House, the second map on the look. Its own: the one key is a low
  // afternoon sun from the west-north-west, warm, in off the patio through
  // the sliding door and the garden door (sim-maps.js HOUSE_KEY); the zone
  // hues and the room are the builder's (HOUSE_LOOK).
  house: lookVibe({
    id: 'house',
    name: 'Afternoon House',
    tagline: 'A one-storey home, the afternoon sun in off the patio over an HDRI fill, real surfaces in every room',
    palette: Object.freeze({
      void: '#0d0b09', zenith: '#8fb4d8', horizon: '#f2e6d4', dusk: '#ff4d1a',
      street: '#c56a43', sidewalk: '#efe6d8', lane: '#f2f0ea', laneAlt: '#ff4d1a',
      facade: '#efe6d8', facadeAlt: '#c8b59c', windowOn: '#ffd9a8', windowAlt: '#4a6dab',
      neonA: '#f2f0ea', neonB: '#ff4d1a', neonC: '#3ddc97', mesa: '#a77a4f',
      gateA: '#ff4d1a', gateB: '#3ddc97',
    }),
    // The Rig's brand rings: they read against every room's hue.
    gates: Object.freeze({ style: 'hard-ring', keepBrand: true }),
    props: Object.freeze(['bookshelf', 'sofa', 'ceiling fan', 'kitchen island', 'bar stools', 'hallway doors', 'bed', 'walk-through closet', 'tub', 'sliding door', 'patio table and chairs']),
    key: HOUSE_KEY,
    // The key's shadow box, world units, fitted to the 18 x 12 x 2.7 m house
    // and its roof.
    shadow: Object.freeze({ viewR: 39, height: 11 }),
  }),
  // The Warehouse (map id depot: the archived map owns 'warehouse'), the third
  // map on the look. Its own: the one key is a low morning sun, warm, down
  // through the high clerestory windows in shafts across the floor and the
  // racking (sim-maps.js DEPOT_KEY); the HDRI fills the rest. Corrugated steel
  // and pallet wood are the look's own sets, shaded, not new textures; the
  // zone hues and the room are the builder's.
  depot: lookVibe({
    id: 'depot',
    name: 'Morning Warehouse',
    tagline: 'A whoop-scale warehouse, the morning sun in shafts through the clerestory over an HDRI fill, steel and pallet wood under the trusses',
    palette: Object.freeze({
      void: '#0a0b0d', zenith: '#9fc2e0', horizon: '#f4e3c8', dusk: '#ff4d1a',
      street: '#6f7378', sidewalk: '#c9ccd0', lane: '#f2c230', laneAlt: '#ff4d1a',
      facade: '#8e98a3', facadeAlt: '#2f5d8c', windowOn: '#ffd59e', windowAlt: '#5f86b8',
      neonA: '#f2f0ea', neonB: '#ff4d1a', neonC: '#3ddc97', mesa: '#b98a55',
      gateA: '#ff4d1a', gateB: '#3ddc97',
    }),
    // The Rig's brand rings: they read against cool steel and warm wood.
    gates: Object.freeze({ style: 'hard-ring', keepBrand: true }),
    props: Object.freeze(['pallet racking', 'mezzanine', 'stair', 'drop-through hatch', 'forklift', 'stacked pallets', 'chain curtains', 'loading dock', 'roll-up doors', 'centre run', 'roof trusses', 'spin pole']),
    key: DEPOT_KEY,
    // The key's shadow box, world units, fitted to the 45 x 30 x 9 m
    // warehouse (sim-maps.js DEPOT_SHADOW).
    shadow: DEPOT_SHADOW,
  }),
  // The Bando, the fourth map on the look and its first open one. Its own:
  // the fill is an overcast sky (the look's 'overcast' HDRI, dimmed under the
  // roof), the one key a pale sun low in the south breaking through it, in at
  // the courtyard face's windows and down the roof's holes (sim-maps.js
  // BANDO_KEY), its shadows soft. Raw concrete, weathered in the shader; the
  // colour is the graffiti (BANDO_LOOK).
  bando: lookVibe({
    id: 'bando',
    name: 'Overcast Bando',
    tagline: 'A gutted concrete frame under an overcast sky, a pale sun through its holes and windows, graffiti on the walls',
    palette: Object.freeze({
      void: '#0b0c0d', zenith: '#a9b1bb', horizon: '#e6e6e2', dusk: '#ff4d1a',
      street: '#5d5a55', sidewalk: '#bdb8ae', lane: '#e6e2d8', laneAlt: '#ff4d1a',
      facade: '#a8a399', facadeAlt: '#7c8a74', windowOn: '#f3ede0', windowAlt: '#9c5630',
      neonA: '#f2f0ea', neonB: '#ff4d1a', neonC: '#3ddc97', mesa: '#75695c',
      gateA: '#ff4d1a', gateB: '#3ddc97',
    }),
    // The Rig's brand rings: they read against grey concrete and the sky.
    gates: Object.freeze({ style: 'hard-ring', keepBrand: true }),
    props: Object.freeze(['floor holes', 'open stairwell', 'lift shaft', 'window frames', 'rebar gaps', 'door openings', 'columns', 'leaning slab', 'parapet gap', 'courtyard', 'rusted van', 'pallets', 'dead tree', 'graffiti']),
    key: BANDO_KEY,
    hdri: 'overcast',
    shadowIntensity: BANDO_SHADOW_INTENSITY,
    // The key's shadow box, world units, fitted to the 36 x 36 m lot and the
    // parapet (sim-maps.js BANDO_SHADOW).
    shadow: BANDO_SHADOW,
  }),
  playground: lookVibe({
    id: 'playground',
    name: 'Clear Afternoon Playground',
    tagline: 'A bright outdoor park on a clear afternoon: lookout tower, slides, a pond and its bridge, triple gate stacks, parasols',
    palette: Object.freeze({
      void: '#7db3ee', zenith: '#3f7fd8', horizon: '#dcebf8', dusk: '#b5174e',
      street: '#2e5aac', sidewalk: '#c896e6', lane: '#5aa9e6', laneAlt: '#fbeaa0',
      facade: '#c8ced8', facadeAlt: '#9c6b42', windowOn: '#5aa9e6', windowAlt: '#c896e6',
      neonA: '#b5174e', neonB: '#5b2e9e', neonC: '#9cbf2b', mesa: '#ffe066',
      gateA: '#ff4d1a', gateB: '#3ddc97',
    }),
    // The Rig's brand rings: they read against the cobalt ground and the trees.
    gates: Object.freeze({ style: 'hard-ring', keepBrand: true }),
    props: Object.freeze(['lookout tower', 'tube slide', 'open slide', 'walkway bridge', 'pond', 'monkey-bar stack', 'stack tower', 'parasols', 'hop bars', 'swing', 'culvert', 'cacti', 'trees']),
    key: PLAYGROUND_KEY,
    hdri: 'overcast',
    // The key's shadow box, world units (sim-maps.js PLAYGROUND_SHADOW).
    shadow: PLAYGROUND_SHADOW,
  }),
});

export const MAP_VIBE_IDS = Object.freeze([
  'city', 'living', 'garage', 'warehouse', 'backyard', 'office', 'gym', 'trainer', 'room', 'rig', 'house', 'depot', 'bando', 'playground',
]);

export function vibeFor(mapId) {
  return VIBES[mapId] || VIBES.city;
}

// The Rig's gates: the ring itself glows brand orange / green and the
// hairline LED is off (sub-pixel at whoop gate sizes). The next gate pulses
// white; passed gates go dim. On the look the ring is one of the two things
// that bloom (sim-look.js markBloom).
export function decorateRigGate(ring, col, vibe) {
  if (!ring || !ring.material) return;
  const emit = (vibe && vibe.lighting && vibe.lighting.gateEmissive) || 4.4;
  ring.material.color.setHex(col);
  ring.material.emissive.setHex(col);
  ring.material.emissiveIntensity = emit * 0.5;
  ring.material.metalness = 0;
  ring.material.roughness = 0.5;
  if (ring.userData.led) ring.userData.led.visible = false;
  if (vibe && vibe.look) markBloom(ring.material);
  ring.userData.artStyle = 'hard-ring';
}

export function pulseRigGate(g, isNext, passed, now, vibe) {
  const m = g && g.mesh && g.mesh.material;
  if (!m) return;
  if (g.mesh.userData.led) g.mesh.userData.led.visible = false;
  const L = (vibe && vibe.lighting) || {};
  let col = g.col;
  let emit = (L.gateEmissive || 4.4) * 0.5;
  if (isNext) {
    col = 0xffffff;
    emit = (L.gateEmissiveActive || 6) * (0.75 + 0.25 * Math.sin(now * 0.004));
  } else if (passed) {
    col = 0x3a3d42;
    emit = 0.4;
  }
  m.color.setHex(col);
  m.emissive.setHex(col);
  m.emissiveIntensity = emit;
}

// One lighting spec per map. Host + looks apply this instead of writing
// fog / background / IBL from six call sites.
export function resolveMapLighting(mapId) {
  const id = VIBES[mapId] ? mapId : 'city';
  const vibe = VIBES[id];
  const L = vibe.lighting;
  return Object.freeze({
    mapId: id,
    look: !!vibe.look,
    // The look's fill: 'room' (its one HDRI) or 'overcast' (an open map's).
    lookHdri: vibe.look ? vibe.lookHdri || 'room' : null,
    sky: vibe.sky,
    citySky: id === 'city',
    outdoorSky: id === 'city',
    sunSprite: false,
    lighting: L,
    looks: vibe.looks,
    post: vibe.post,
    bgHex: id === 'city' ? 0x070014 : L.fogColor,
    envIntensity: id === 'city' ? 0 : (vibe.looks && vibe.looks.env),
    keepHdrEnv: id !== 'city',
  });
}

export function vibePost(vibe) {
  const p = (vibe && vibe.post) || {};
  return {
    lift: p.lift || [0, 0, 0],
    gamma: p.gamma == null ? 1 : p.gamma,
    gain: p.gain || [1, 1, 1],
    vignette: p.vignette == null ? 0.34 : p.vignette,
    ao: p.ao == null ? 0.4 : p.ao,
    grain: p.grain == null ? 0 : p.grain,
    gradeAmt: p.grade === false ? 0 : 1,
    bloom: p.bloom !== false,
    bloomMask: !!p.bloomMask,
  };
}

// In-world floating text (START / PORTAL / DIVE / coach / rival). Canvas
// sprites used to show a solid black rectangle: leftover RGB=0 texels plus
// ACES tone-map, default mipmaps, and depthWrite. Punch the backdrop out
// here so every caller stays box-free. Outline / glow stay for distance.
export const WORLD_LABEL = Object.freeze({
  width: 256,
  height: 64,
  alphaTest: 0.08,
});

export function paintWorldLabel(ctx, text, opts) {
  const o = opts || {};
  const w = o.width || WORLD_LABEL.width;
  const h = o.height || WORLD_LABEL.height;
  ctx.clearRect(0, 0, w, h);
  ctx.font = o.font || 'bold 48px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const strokeW = o.strokeWidth != null ? o.strokeWidth : 8;
  if (strokeW > 0) {
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = o.stroke || 'rgba(0,0,0,0.92)';
    ctx.strokeText(String(text), w / 2, h / 2);
  }
  const fill = o.fill || '#ffffff';
  const glow = o.glow || fill;
  if (glow) {
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = o.glowBlur != null ? o.glowBlur : 12;
    ctx.fillStyle = fill;
    ctx.fillText(String(text), w / 2, h / 2);
    ctx.restore();
  }
  ctx.fillStyle = fill;
  ctx.fillText(String(text), w / 2, h / 2);
}

export function makeWorldLabelTexture(THREE, text, opts) {
  const o = opts || {};
  const w = o.width || WORLD_LABEL.width;
  const h = o.height || WORLD_LABEL.height;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  paintWorldLabel(cv.getContext('2d', { alpha: true }), text, Object.assign({ width: w, height: h }, o));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function worldLabelMaterial(THREE, map, extra) {
  return new THREE.SpriteMaterial(Object.assign({
    map: map || null,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    alphaTest: WORLD_LABEL.alphaTest,
    toneMapped: false,
    fog: false,
  }, extra || {}));
}

export function makeWorldLabel(THREE, text, opts) {
  const o = opts || {};
  const spr = new THREE.Sprite(worldLabelMaterial(THREE, makeWorldLabelTexture(THREE, text, o)));
  if (o.scale != null) {
    if (typeof o.scale === 'number') spr.scale.set(o.scale, o.scale * 0.25, 1);
    else if (Array.isArray(o.scale)) spr.scale.set(o.scale[0], o.scale[1], 1);
    else spr.scale.set(o.scale.x, o.scale.y, 1);
  }
  if (o.position) {
    if (o.position.isVector3) spr.position.copy(o.position);
    else spr.position.set(o.position.x || 0, o.position.y || 0, o.position.z || 0);
  }
  return spr;
}

export function setWorldLabelText(THREE, sprite, text, opts) {
  if (!sprite || !sprite.material) return sprite;
  if (sprite.material.map) sprite.material.map.dispose();
  sprite.material.map = makeWorldLabelTexture(THREE, text, opts);
  sprite.material.transparent = true;
  sprite.material.depthWrite = false;
  sprite.material.depthTest = false;
  sprite.material.alphaTest = WORLD_LABEL.alphaTest;
  sprite.material.toneMapped = false;
  sprite.material.needsUpdate = true;
  return sprite;
}

export function buildMoodScene(THREE, vibeId) {
  const vibe = vibeFor(vibeId);
  const g = new THREE.Group();
  g.name = 'mood_' + vibe.id;
  g.userData.vibe = vibe;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 48),
    new THREE.MeshStandardMaterial({
      color: hexNum(vibe.palette.street),
      roughness: 0.9,
      emissive: hexNum(vibe.palette.neonA),
      emissiveIntensity: 0.12,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(8, 16, 8),
    new THREE.MeshStandardMaterial({
      color: hexNum(vibe.palette.facade),
      emissive: hexNum(vibe.palette.neonB),
      emissiveIntensity: 0.85,
      roughness: 0.55,
    }),
  );
  wall.position.set(-8, 8, -6);
  g.add(wall);
  const wall2 = wall.clone();
  wall2.position.set(10, 6, -10);
  wall2.scale.set(0.7, 0.75, 0.7);
  wall2.material = wall.material.clone();
  wall2.material.emissive.setHex(hexNum(vibe.palette.neonA));
  g.add(wall2);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(48, 0.08, 0.35),
    new THREE.MeshStandardMaterial({
      color: hexNum(vibe.palette.lane),
      emissive: hexNum(vibe.palette.lane),
      emissiveIntensity: 3.2,
    }),
  );
  stripe.position.set(0, 0.06, 4);
  g.add(stripe);
  const gate = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.16, 10, 28),
    new THREE.MeshStandardMaterial({
      color: hexNum(vibe.palette.gateA),
      emissive: hexNum(vibe.palette.gateA),
      emissiveIntensity: 6.2,
      roughness: 0.25,
    }),
  );
  gate.position.set(0, 2.6, 6);
  g.add(gate);
  const accent = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 5.5, 8),
    new THREE.MeshStandardMaterial({
      color: hexNum(vibe.palette.neonC),
      emissive: hexNum(vibe.palette.neonC),
      emissiveIntensity: 4.4,
    }),
  );
  accent.position.set(4.5, 2.75, 3);
  g.add(accent);
  const hemi = new THREE.HemisphereLight(hexNum(vibe.palette.zenith), hexNum(vibe.palette.street), 1.1);
  g.add(hemi);
  const key = new THREE.PointLight(hexNum(vibe.palette.neonA), 36, 50, 2);
  key.position.set(2, 8, 8);
  g.add(key);
  const fill = new THREE.PointLight(hexNum(vibe.palette.neonB), 22, 40, 2);
  fill.position.set(-6, 6, 4);
  g.add(fill);
  return g;
}

const TICK_SKIP = /^(cityRain|citySteam|cityWet|cityTrails|cityCruise|cityCurrent|cityDrone|livingLamp|livingLantern|livingSteam|livingScreen|livingClay|garageTube|garageSpark|garageSign|garageFan|warehouseTube|warehouseOrb|warehouseIon|gymRim|gymDust|gymBanner|gymCan|officeScreen|officePlant|officeSun|officePlane|officeBlind|trainerBulb|trainerSpark|trainerFrame|trainerSign|backyardPalm|backyardPool|roomLamp|roomStage|roomMobile)$/;

function artTickUserData(o) {
  const u = o && o.userData;
  if (!u) return false;
  for (const k in u) {
    if (u[k] && TICK_SKIP.test(k)) return true;
  }
  const mu = o.material && o.material.userData;
  return !!(mu && (mu.cityHolo || mu.cityWindow || mu.cityBlink));
}

// Texture slots a material reads through the mesh's uvs.
const UV_MAPS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap',
  'emissiveMap', 'lightMap', 'displacementMap', 'specularMap'];

function materialWantsUv(m) {
  return !!m && UV_MAPS.some((k) => m[k] && m[k].isTexture);
}

export function mergeStaticArt(THREE, root) {
  if (!THREE || !root) return 0;
  // The shown map's art: every visited indoor map keeps its (hidden) group
  // under the same root, so a plain traverse can find a map the pilot left
  // (The Rig, the boot map, sits first for everyone): only visible groups. A
  // map can have more than one (the House and its yard): each is merged into
  // itself. One inside another is its outer group's.
  const hosts = [];
  root.traverseVisible((o) => {
    if (!o.name || !/ArtVisuals$/.test(o.name)) return;
    for (let p = o.parent; p; p = p.parent) if (hosts.includes(p)) return;
    hosts.push(o);
  });
  if (!hosts.length) hosts.push(root);
  let merged = 0;
  for (const host of hosts) merged += mergeArtGroup(THREE, host);
  if (root.userData) root.userData.artTickers = null;
  return merged;
}

// mergeStaticArt's merge of one art group, into itself.
function mergeArtGroup(THREE, host) {
  const buckets = new Map();
  const doomed = [];
  host.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.visible === false) return;
    if (o.userData && (o.userData.artInstanced || o.userData.artKeep || o.userData.cityKit || o.userData.mergedStatic)) return;
    if (artTickUserData(o)) return;
    if (!o.geometry || !o.material || Array.isArray(o.material)) return;
    const key = o.material.uuid + ':' + (!!o.castShadow) + ':' + (!!o.receiveShadow);
    let list = buckets.get(key);
    if (!list) { list = []; buckets.set(key, list); }
    list.push(o);
  });
  let merged = 0;
  buckets.forEach((list) => {
    if (list.length < 2) return;
    // A textured material keeps its uvs through the merge, or it samples one
    // texel (signs went blank, felt and wood went flat). A bucket where any
    // mesh has none stays unmerged. Untextured buckets merge position + normal.
    const keepUv = materialWantsUv(list[0].material);
    if (keepUv && list.some((o) => !o.geometry.getAttribute('uv'))) return;
    // An AO map reads uv1 (a floor on the look): kept when every mesh has it.
    const keepUv1 = keepUv && list.every((o) => o.geometry.getAttribute('uv1'));
    const geos = [];
    for (const o of list) {
      const g = o.geometry.clone();
      o.updateWorldMatrix(true, false);
      g.applyMatrix4(o.matrixWorld);
      geos.push(g);
    }
    const pos = [], nor = [], uvs = [], uv1s = [];
    for (const g of geos) {
      const src = g.index ? g.toNonIndexed() : g;
      const p = src.getAttribute('position');
      const n = src.getAttribute('normal');
      const t = keepUv ? src.getAttribute('uv') : null;
      const t1 = keepUv1 ? src.getAttribute('uv1') : null;
      if (!p) {
        if (src !== g) src.dispose();
        g.dispose();
        continue;
      }
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        if (n) nor.push(n.getX(i), n.getY(i), n.getZ(i));
        else nor.push(0, 1, 0);
        if (t) uvs.push(t.getX(i), t.getY(i));
        if (t1) uv1s.push(t1.getX(i), t1.getY(i));
      }
      if (src !== g) src.dispose();
      g.dispose();
    }
    if (!pos.length) return;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (keepUv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (keepUv1) out.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1s, 2));
    const mesh = new THREE.Mesh(out, list[0].material);
    mesh.castShadow = !!list[0].castShadow;
    mesh.receiveShadow = !!list[0].receiveShadow;
    mesh.userData.mergedStatic = true;
    mesh.userData.artKeep = true;
    host.add(mesh);
    for (const o of list) doomed.push(o);
    merged += list.length;
  });
  for (const o of doomed) {
    if (o.parent) o.parent.remove(o);
    if (o.geometry) o.geometry.dispose();
  }
  if (host.userData) host.userData.artTickers = null;
  return merged;
}

export function artTickList(root, now, fn, filter) {
  if (!root) return;
  const t = now * 0.001;
  let list = root.userData && root.userData.artTickers;
  if (!list) {
    list = [];
    root.traverse((o) => {
      if (filter ? filter(o) : artTickUserData(o)) list.push(o);
    });
    if (root.userData) root.userData.artTickers = list;
  }
  for (let i = 0; i < list.length; i++) {
    try { fn(list[i], t); } catch (e) { /* never abort the FPV render loop */ }
  }
}

export function artStats(renderer, root) {
  const info = renderer && renderer.info && renderer.info.render
    ? renderer.info.render
    : { calls: 0, triangles: 0 };
  let instanced = 0, instancedMeshes = 0, meshes = 0, points = 0, lines = 0;
  if (root) {
    root.traverse((o) => {
      if (o.visible === false) return;
      if (o.isInstancedMesh) {
        instancedMeshes += 1;
        instanced += o.count || 0;
      } else if (o.isMesh) meshes += 1;
      else if (o.isPoints) points += 1;
      else if (o.isLine || o.isLineSegments) lines += 1;
    });
  }
  return {
    calls: info.calls || 0,
    callsEst: meshes + instancedMeshes + points + lines,
    triangles: info.triangles || 0,
    instanced,
    instancedMeshes,
    meshes,
    points,
    lines,
  };
}

export function mentionsBannedAssets(src) {
  const s = String(src || '');
  return /\.glb|low_poly_city|costoWRLD|tree-large|truck-green|WebFPV|webfpv/i.test(s);
}

export function vibeTable() {
  return MAP_VIBE_IDS.map((id) => {
    const v = VIBES[id];
    return {
      map: id,
      name: v.name,
      time: v.time,
      sky: v.sky,
      fog: '#' + v.lighting.fogColor.toString(16).padStart(6, '0'),
      neonA: v.palette.neonA,
      neonB: v.palette.neonB,
      implemented: !!v.implemented,
    };
  });
}
