// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim -- the Angle line: what an Angle run scores (round 4, owner
// rulings 2026-12-10; notes/freestyle-board/angle-touch/round4/ledger/CHANGES.md).
// Units: metres, seconds.
//
// Elements: Thread (an authored gap volume passed), Under (an overhead object,
// not an authored volume), Skim (a close pass at thumb speed), Slide (a ride
// down a slide, armed or disarmed on its bed, or a fly-down), Perch (settled on a perch pad), Orbit (the
// path winds 360 beside an object). Paid only on a run begun on an Angle board
// on the bf core (sim-tricks.js run.angle), straight into the run score: a flat
// ledger, no comboMul, never lost to a crash. In free flight a second ledger
// (o.free) calls the same elements by name, for no points (owner, 2026-12-17).
// o.acro: an Acro run's line (ruled 2026-12-18): the Slide alone, priced as
// SLIDE DISARM (ACRO_SLIDE_DISARM) or SLIDE RIDE (ACRO_SLIDE_RIDE), flat (no
// shaper, no flow); every other element is left to the Acro tricks.
//
// The DETECTORS below decide WHAT paid and its base points (once a key, family
// decay, merges, refusals): each paid element is a ROW { kind, key, base, t }.
// The SHAPER (createShaper) turns rows into points (run-level decay of a kind,
// the flow multiplier). It is causal and pure over the row list.
//
// Rulings carried (CHANGES.md section 1):
//  R1 On an Angle run only ANGLE_OLD_PAY (Yaw Spin, Cradle, Dive) of the old
//     tricks pay; every other old trick pays 0 and is not called (no pop). The
//     old Orbit is replaced by the Angle Orbit below. (sim-tricks.js award.)
//  R2 Angle runs only; Acro unchanged. R3 Thread (gaps) scores on Angle only.
//  R4 Old Proximity pays 0 on Angle: a close pass is the Skim (50).
//  R5 bf core only (ANGLE_CORE): a js-core run (the 85, or before the bf core
//     loads) keeps the old rules and has no ledger. step() also does nothing on
//     a sample without contactFlags (the js core's).
//  R6 Slide stays 20 / 40 / 60.
//  F1 Yaw Spin pays once a run on Angle (ANGLE_YAWSPIN_PER_RUN; sim-tricks.js).
//  F2 Under never pays under a tree canopy (UNDER_NEVER: those boxes are not
//     Under objects at any height, over the perimeter wall too).
//  F3 One pass under an object that sits on authored gap volumes (the bridge
//     deck on its piers) pays once, the larger: Thread total vs Under. A Skim of
//     that object (its underside) in the same pass counts as its Under side.
// Misfires fixed after the round-4 matrices (round4-report.md, "Misfires found"):
//  M1 Orbit is priced on the tightest 360 of the sweep, not on the approach arc (the Rig pole lap paid 45 or 94).
//  M2 One Skim a surface: coplanar faces within SKIM_JOIN_M are one (a Warehouse rack face paid two in one pass).
//  M3 A floor, ceiling or roof slab (SLAB_M2) is never an Under object, and its underside never a Skim face
//     (a high pass under the House ceiling and roof slab paid Under and Skim).
//  M4 A slab's top is ground, as the floor is: never a Skim face (a low fast pass over the Bando roof deck paid Skim).
//  M5 A Thread opening at a tier edge pays that tier (THREAD_TIER_EPS: two House and two Bando gaps paid one low).
//  M6 F3: an Under or Skim merged into a pass pays the pass's increase once (payMerged): Under then the deck's
//     Skim in one pass paid 30, not the larger 50 (passOf, then sameObj, took the Under off twice).
//
// The page hands in what the maps know (createTricks o.angle): the Playground's
// perch pads (PLAYGROUND.perches), each map's start (freestyleStart) and the
// map box lists the never-Under boxes are read from (underNeverBoxes). This
// file imports nothing.

// =====================================================================
// ANGLE RULES: every number the ledger reads.
// =====================================================================
// --- Which runs, which old tricks (sim-tricks.js reads these) ---
export const ANGLE_CORE = 'bf';                    // R5: the ledger runs on this core only
export const ANGLE_OLD_PAY = Object.freeze({ yawspin: 1, cradle: 1, dive: 1 });   // R1: old tricks still paid on Angle (Orbit -> Angle Orbit)
const ELEMENT_KINDS = new Set(['thread', 'under', 'skim', 'slide', 'perch', 'orbit']);   // the ledger's own elements (not reset/link/void)
// A repeat within REPEAT_QUIET_S of the last call of its kind is the same pass going on (a long wall's next hold
// every 2.5 s, a tube pass split in two): logged, not called. Each such repeat starts the quiet again.
export const REPEAT_QUIET_S = 3.0;
export const ANGLE_YAWSPIN_PER_RUN = 1;            // F1: Yaw Spins paid in one Angle run; more are called, 0
// --- Thread (R3) ---
export const THREAD_PTS = Object.freeze([[0.45, 50], [0.8, 30], [1.6, 20], [Infinity, 10]]);   // base by the opening's smaller side
export const THREAD_TIER_EPS = 1e-6;               // M5: an opening within 1 micron over a tier edge is at the edge (box size / WS float)
export const THREAD_MIN_SPD = 1.5;                 // m/s through the volume
export const THREAD_MERGE_S = 0.8;                 // volumes of one family passed within this are one pass
export const THREAD_MERGE2 = 1.5, THREAD_MERGE3 = 2.0;   // x for a 2 / 3+ volume pass
export const CLEAN_S = 0.3;                        // a box contact or crash this close before / after a pass refuses it (Thread, Under, Skim)
export const THREAD_FAM_DECAY = Object.freeze([1, 0.75, 0.5, 0.25]);   // by the family's passes in the run
export const CHAIN_AXIS_M = 1.0, CHAIN_OVERLAP = 0.4;   // volumes chained into one key (the tube's 14 pieces)
// --- Under ---
export const UNDER_PTS = 30;
export const UNDER_MIN_GAP = 0.03, UNDER_MAX_ABOVE = 0.6;   // underside 0.03-0.6 m above the quad
export const UNDER_MAX_GAP = 2.0;                  // ... and at most 2.0 m above the surface under the quad (a squeeze)
export const UNDER_OFF_S = 0.3, UNDER_MIN_PATH = 0.6, UNDER_MIN_SPD = 2.0;
export const UNDER_DECAY = Object.freeze([1, 0.75, 0.5, 0.5, 0.5]);
export const UNDER_NEAR_VOL_M = 0.3;               // no Under inside or within 0.3 m of an authored volume (Thread pays there)
export const UNDER_RAMP_QUIET_S = 0.5;             // no Under within 0.5 s of a ramp contact (Slide pays)
export const UNDER_BOX_QUIET_S = 0.2;              // no Under / Skim within 0.2 s of a box contact
// F2: boxes that are never an Under object (tree canopies), by map, from the map's own box list.
export const UNDER_NEVER = Object.freeze({
  playground: (b) => b.col === 'canopy',                                        // PLAYGROUND.boxes T1-T4 leaf + crown
  house: (b) => b.feature === 'citrus tree' && b.part === 'canopy',             // HOUSE_YARD.boxes, the yard's citrus
});
// F3: one pass under an object sitting on authored volumes pays once, the larger.
export const PASS_OVER_M = 0.3;                    // the object's underside within 0.3 m above the volume's top ...
export const PASS_OVER_XZ = 0.05;                  // ... over it by > 5 cm on x and z
// F3 applies to these gap families only (the ruling names the bridge). null = every volume with an object over it
// (rails, tube, tower, monkey, gcube, arch, peek, swing, slide-under, gate-single, culvert, H1-H3 too): NOT ruled.
export const PASS_ONCE_FAMILIES = Object.freeze(['bridge-pier']);
// --- Skim (R4: the close pass; old Proximity pays 0 on Angle) ---
export const SKIM_PTS = 50, SKIM_M = 0.5, SKIM_SPD = 3.5, SKIM_HOLD_S = 0.35, SKIM_GRACE_S = 0.12, SKIM_CD_S = 1.5, SKIM_TAIL_S = 0.3, SKIM_MAX_WAIT_S = 2.5;
export const SKIM_GROUND_M = 0.12;                 // not within 0.12 m of the ground
// One surface, one Skim: faces on one side in one plane (within SKIM_PLANE_M, the detector's PROX_FACE_M) whose
// extents come within SKIM_JOIN_M of each other in that plane are one Skim surface (a Warehouse rack face is
// uprights, beams and pallet stacks 0.20-0.28 m apart; the detector's own face groups join within 5 cm only).
export const SKIM_PLANE_M = 0.1, SKIM_JOIN_M = 0.3;
// A floor, ceiling or roof slab: a band group (same top and bottom, touching) whose boxes' footprints sum to
// >= SLAB_M2. It is never an Under object (M3); its underside (M3) and its top (M4: ground, as the floor is)
// are never Skim faces (the House ceiling and roof slab, 222 m2 each; the Rig ceiling 307; the Warehouse roof
// and mezzanine; the Bando floors and roof deck 558-578). The largest Under object paid in the round-4
// matrices is 16.7 m2; the Playground bridge deck is 23 m2.
export const SLAB_M2 = 100;
export const SKIM_DECAY = Object.freeze([1, 0.75, 0.5, 0.5, 0.5, 0.5]);
export const CIRCLING_WOUND = 1.25 * Math.PI;      // a Skim on an object wound 5/8 of a lap (or orbited in ORBIT_WIN_S) is refused
// --- Slide (R6: 20 / 40 / 60) ---
export const SLIDE_SIT = 20, SLIDE_FLY = 40, SLIDE_RIDE = 60;
export const SLIDE_BED_S = 0.5, SLIDE_MIN_M = 3.0, SLIDE_LATCH_S = 0.3, SLIDE_OVER_M = 1.5, SLIDE_MIN_DROP = 1.0;
export const RIDE_EXIT_SPD = 1.2, RIDE_EXIT_CLR = 0.08;   // ride-out: armed, > 0.08 m clear, >= 1.2 m/s, off the slide
// ...on any sample from the 0.3 s latch's end (the one instant it was judged at, so a punch-out right at the end
// was RIDE or SIT by luck) to RIDE_EXIT_WIN_S after it (ruled 2026-12-17; the call waits at most that long). Not
// before the latch's end: both slides end ~0.25 m over the floor, so a quad dropping off is briefly clear and moving.
export const RIDE_EXIT_WIN_S = 0.5;
export const SLIDE_ARMED_FRAC = 0.5, SLIDE_CRASH_S = 0.5;
// --- Acro (o.acro; ruled 2026-12-18): the slide on an Acro run, and nothing else of this line ---
// SLIDE DISARM: on a slide's bed (open or the tube, either way down), disarmed on it for DISARM_BED_S and
// DISARM_BED_M along it, re-armed while still on it (REARM_BED_S after its last bed contact at most), ridden out
// (the exit above: armed, clear, moving), and still flying DISARM_HOLD_S on (no crash, not disarmed): the pop
// waits for that. A disarm Easy makes on a crash, a stuck quad or a turtle (FAILED_OFF) is never one.
// SLIDE RIDE: ridden out armed, with no such disarm. One pass pays one of the two; a slide pays once a run
// (the disarm after a paid ride pays the difference), a repeat pops NAME AGAIN +0. Flat: no shaper, no flow.
export const ACRO_SLIDE_DISARM = 250;
export const ACRO_SLIDE_RIDE = 25;
export const DISARM_BED_S = 0.4, DISARM_BED_M = 1.0, REARM_BED_S = 0.05, DISARM_HOLD_S = 0.3;
// --- Orbit (Angle Orbit; replaces the old Orbit on Angle) ---
export const ORBIT_PTS = 75, ORBIT_PTS_IN = 100;
export const ORBIT_WIDE = Object.freeze([[1.6, 1], [3.0, 0.6], [Infinity, 1 / 3]]);   // x by mean radius
export const ORBIT_WIN_S = 8, ORBIT_MAX_R = 6, ORBIT_MIN_H = 1.0, ORBIT_MAX_SIDE = 5, ORBIT_MIN_SPD = 1.0;
export const ORBIT_POLE_W = 0.5, ORBIT_POLE_R = 1.6, ORBIT_POLE_MUL = 1.25;
export const ORBIT_DECAY = Object.freeze([1, 0.75, 0.5]);
// Rulings 2026-12-13 (2): at most 2 Orbits pay a run, all maps (a gold run should need gaps or passes, not
// circles). An Orbit counts once it paid points; a refused one (same place, over the top, a same pass) does not.
// The 3rd paid-worthy Orbit on is refused ('orbit cap'): no points, no flow link, called ORBIT AGAIN +0
// (ruled 2026-12-17). Its place and object are still kept, so the Skim of that object stays refused as circling.
export const ANGLE_ORBIT_PAID_MAX = 2;
export const ORBIT_CLEAR_M = 0.15, ORBIT_BELOW_FRAC = 0.6, ORBIT_PLACE_M = 3.0, ORBIT_TICK_S = 0.04, ORBIT_CD_S = 1.0;
// The lap is priced on its own 360, not on the approach arc (Rig: the same pole lap paid 45 or 94 by the side
// the pilot curved in from). Once a track winds 360 it is held while the sweep goes on, up to ORBIT_HOLD_EXTRA
// more, ORBIT_HOLD_S, or a stall (no ORBIT_HOLD_STEP more in ORBIT_HOLD_STALL_S), then priced (radius, speed,
// beside-share) on the tightest 360 of the sweep.
export const ORBIT_HOLD_EXTRA = Math.PI, ORBIT_HOLD_S = 3.0, ORBIT_HOLD_STALL_S = 0.5, ORBIT_HOLD_STEP = 0.05;
// --- One pass, two elements (Under / Skim / Orbit on one object): the later pays the difference ---
export const SAME_OBJ_S = 1.0, SAME_OBJ_M = 2.0;
export const PASS_MEMORY = 20;                     // recent passes kept for the merges above
// --- Geometry and timing details (round 3 values, named in round 4) ---
export const ORBIT_BAND_M = 0.5;                   // an Orbit object counts while the quad is within 0.5 m of its height range
export const CIRCLING_RECENT_S = 1.0;              // the wound test reads an orbit track updated in the last 1 s
export const ROOFED_GAP_M = 0.3;                   // a slide with a slice > 0.3 m over another (the tube) is roofed: no fly-over Slide
// The tube (ruled 2026-12-17): one pass through a roofed slide pays one thing. Ride the bed = the Slide; fly clean
// through = its gaps (Thread); touch-and-go (the bed touched, no Slide paid) = the lower of the gaps and SLIDE DOWN.
// A gap volume inside it (on x/z over a slice, its bottom within TUBE_VOL_M of the slice's top) is held until the
// quad has been out of the tube's footprint (+TUBE_OUT_M) for the slide's latch and exit window, then priced.
export const TUBE_VOL_M = 1.0, TUBE_OUT_M = 0.3;
export const SLIDE_TOP_TOL_M = 0.05;               // slice top under the quad: within 5 cm above it still counts as under
export const VZ_WINDOW_S = 0.1;                    // the floor-hit vz is the min over the 0.1 s before the contact
export const BOX_HISTORY_S = 4;                    // box-contact times kept for the hit refusals
export const BAND_TOL_M = 0.05, GROUP_TOL_M = 0.03; // band group: same top/bottom within 5 cm; touching within 3 cm
export const OVERLAP_TOL_M = 0.05;                 // roofed slide: slices overlap > 5 cm; F3: the object's underside may sit 5 cm into the volume
export const NEVER_MATCH_M = 0.02;                 // F2: a collider is a never-Under box when every corner is within 2 cm
// --- Flow resets ---
export const HIT_SPD = 2.0, HIT_GAP_S = 0.3;       // a box contact at >= 2 m/s, 0.3 s after the last one, is a hard hit
// ...only if it costs real speed (ruled 2026-12-17): the speed lost from the sample before the contact, largest
// over the HIT_WIN_S after it (a few 4 ms samples: the impact itself, not thrust or gravity), must reach HIT_DV.
// A brush (skimming a deck edge onto a slide) loses ~0.1-0.3 m/s; a wall or post stops the quad.
// A contact under HIT_DV is logged as a refused 'brush' row. A sample with no velocity keeps the old speed rule.
// A brush followed within BRUSH_SLAM_S by a floor hit is a crash dated at the brush: a quad grazing a wall
// as it falls keeps its speed at the wall and is stopped by the floor (the matrix's 49 such falls).
export const HIT_DV = 1.0, HIT_WIN_S = 0.02, BRUSH_SLAM_S = 1.0;
export const FLOOR_VZ = -2.5;                      // a new floor contact at vz < -2.5 m/s
export const DISARM_WAIT_S = 0.1, PERCH_DISARM_GRACE_S = 2;
export const DOWN_SPD = 0.3;                       // m/s: a disarm in contact, slower than this, is a landing's: it keeps the flow, as Easy's own does
export const DOWN_UP_Z = 0.5;                      // and no more than 60 degrees over (Easy's crash line, sim-feel.js EASY_TURTLE_UP_Z)
export const OFF_PEND_S = 0.5;                     // a disarm in the air over a slide, then on its bed this soon, still disarmed: a disarm on the bed
export const OFF_BED_S = 0.05;                     // a disarm on the bed is in contact with it (the contact holds all the way down): not one in a bounce
export const FAILED_OFF = Object.freeze({ 'easy-stuck': 1, 'easy-crash': 1, 'easy-turtle': 1, pond: 1 });   // disarms that end the flow and a ride, wherever they come
export const FREE_LOG_ROWS = 60;                   // free flight keeps its last rows only: it has no end
export const ANGLE_DT_FALLBACK = 0.004;            // sim-tricks.js: a step dt outside (0, 0.12) s is read as the 4 ms sample
// --- Shaper ---
export const SHAPE = Object.freeze({
  run: Object.freeze({
    thread: Object.freeze([1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0]),   // the 11th thread on pays 0
  }),
  cap: Object.freeze({ thread: 300 }),             // Thread base x run decay a run, before flow
  flow: 'variety', flowStep: 0.2, flowCap: 1.6, flowGapS: 6, flowMinBase: 10,   // x(1 + 0.2 per extra kind in a 6 s chain), cap 1.6; rows under 10 neither link nor get flow
  noFlow: Object.freeze({ perch: 1 }),
  scale: Object.freeze({}),
});
// ---------------- Perch (round 2's rule; settle and touch retuned 2026-12-14, hold speed 0.3 ruled 2026-12-14) ----------------
// PERCH from settled contact. Replaces round 1's Perch,
// which was keyed to the detector's 'land' (sim-tricks.js:3932: stick
// throttle < 0.2 for 0.28 s), so a touch pilot who sets down with the thumb
// just under hover sat armed and got nothing.
//
// Rule (every 4 ms trick sample, any throttle, armed or not):
//   touching = box contact (contactFlags bit 1, value 2; sim-core-adapter.js:233)
//              or clearance <= 0.05 m, the band (ruled 2026-12-14, was 0.03; a resting quad reads 0.000-0.002; the
//              detector's own 0.08 m, sim-tricks.js:3710, would pay a 6 cm hover).
//   settled  = touching (any box), speed < 0.3 m/s, |omega| < 2.0 rad/s (Easy's isLanded spin,
//              sim-3d.js), upright (body up-z >= 0.9, tilt <= 26 deg), CG 0..0.25 m over a
//              PERCH PAD top. (Round 2 had 0.25 m/s and 1.0 rad/s; the first 12-14 retune had
//              0.5 m/s. Ruled 2026-12-14: under 0.3 m/s within the band for the 0.5 s hold. A touch
//              then a still hover inside the band is a perch; one over the band is not. Flown cost:
//              a sit on the P3 hub with the thumb within 0.01 of the hover glides at 0.35-0.44 m/s
//              and does not pay; 0.02 under, or Easy's auto-disarm on the pad, pays.)
//   Touch and hold both need the CG within clr + hull of this pad's own top: bit 1 is any box, so a
//   post beside the pad brushed 20 cm up is neither.
//   touched  = a real box contact (contactFlags bit 1) on this pad since the last flight of
//              >= airS clear of the band. A sit near the hover floats 4-11 mm over the top with
//              contactFlags 0 for seconds, so the hold itself is the band; the touch is what a
//              hover pass in the band (which never sets bit 1) lacks.
//   A perch pays when settled holds for settleS (0.5 s; 60 ms grace) after the touch (still time before
//   it does not count), if:
//     - it came in by air (airborne >= airS within the 3 s before it came into the band on the pad),
//     - it was armed within 0.5 s of the settle (a dead fall is not a landing),
//     - no crash / hard box hit (the ledger's lastCrash) since 1.5 s before,
//     - touchdown speed <= maxTouch (3.0 m/s: the fastest airborne sample in the
//       0.25 s before each contact since the last >= airS flight; bounces count),
//     - it left the last perch by air (>= airS, and >= 0.3 m up or down or >= 1 m across),
//     - no ramp/slide contact (contactFlags bit 4) while settling,
//     - the pad has not paid this run, and fewer than 4 perches have paid.
//   A touched visit (>= settleS in the band on the pad after the touch) that never settles
//   writes one refused row, 'not still v X.XX m/s' (the stillest 0.5 s window's top speed),
//   when it ends (another pad touched, or a flight of >= airS). Refusals never pop: it is for
//   the angle log.
// Pads (sittable boxes only: smaller side >= 0.3 m, so spokes, rims, crown posts,
// gate bars, rails never count):
//   Playground: only PLAYGROUND.perches (sim-playground.js:1198-1209). Pad = the
//   sittable boxes at perch.top (+-3 cm) under (x, z), grown over touching
//   sittable boxes at the same top. Key = the perch's name.
//   Other maps: same-top sittable boxes within 0.5 m are one pad (a rack row);
//   kept if it stands >= 0.8 m over the surface under it (the highest >= 4 m2 slab
//   under its footprint, else the floor; the height bonus uses this too), group extent
//   <= 4 m on its long side, no touching box rising 0.03-0.6 m over it (a step
//   or ledge, not a summit), not the start pad. Key = the group's seed box.
// Points by pad area (union of its sittable boxes) and height:
//   area <= 0.5 m2: 50; <= 1.0 m2: 40; else 25;  + 5 per full metre over 2 m (cap +20).
//   Decay by order paid in the run: [1, 0.75, 0.5, 0.25], 0 after the 4th.
//   No flow multiplier on a perch (it is a stop): SHAPE.noFlow.
export const PP = Object.freeze({
  settleS: 0.5, graceS: 0.06, maxSpd: 0.3, maxOmega: 2.0, minUpZ: 0.9, clr: 0.05, hull: 0.02,   // hull: the most a level quad's CG sits over its feet (0.003-0.010 m), with room; spin as Easy's isLanded (sim-3d.js); speed 0.3 and band 0.05 ruled 2026-12-14
  overMax: 0.25, overMin: -0.05, edge: 0.2,   // CG within 0.2 m of a sittable box (a hub-side spoke counts, a rim 1.8 m out does not)
  airS: 0.5, maxTouch: 3.0, touchWinS: 0.25, armedWithinS: 0.5, cleanS: 1.5,
  areaSmall: 0.5, areaMid: 1.0, ptsSmall: 50, ptsMid: 40, ptsBig: 25,
  hPer: 5, hFrom: 2, hCap: 20,
  decay: Object.freeze([1, 0.75, 0.5, 0.25, 0]),
  minTop: 0.8, minSide: 0.3, maxGroup: 4.0, ledgeDh: 0.6, mergeGap: 0.5, slabArea: 4.0,
});

export function perchPoints(area, top) {
  const base = area <= PP.areaSmall ? PP.ptsSmall : area <= PP.areaMid ? PP.ptsMid : PP.ptsBig;
  return base + Math.min(PP.hCap, PP.hPer * Math.max(0, Math.floor(top - PP.hFrom)));
}

// A pad's extent on x and z, [x0, z0, x1, z1].
function unionExt(B, boxes) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const j of boxes) { x0 = Math.min(x0, B[j][0]); x1 = Math.max(x1, B[j][3]); z0 = Math.min(z0, B[j][2]); z1 = Math.max(z1, B[j][5]); }
  return [x0, z0, x1, z1];
}
// Its area (the union of its boxes, on a 2 cm grid) and extent.
function unionArea(B, boxes) {
  const [x0, z0, x1, z1] = unionExt(B, boxes);
  const g = 0.02; let n = 0;
  for (let x = x0 + g / 2; x < x1; x += g) for (let z = z0 + g / 2; z < z1; z += g) {
    for (const j of boxes) { const b = B[j]; if (x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5]) { n++; break; } }
  }
  return { area: n * g * g, ext: [x0, z0, x1, z1] };
}

export function buildPads(B, tags, mapId, perches, start) {
  const ok = (i) => B[i] && B[i][0] === B[i][0] && tags[i] !== 'rampProxy' && tags[i] !== 'gate' && Math.min(B[i][3] - B[i][0], B[i][5] - B[i][2]) >= PP.minSide;
  const sameTop = (i, top) => ok(i) && Math.abs(B[i][4] - top) <= 0.03;
  const near = (a, b, g) => b[0] <= a[3] + g && b[3] >= a[0] - g && b[2] <= a[5] + g && b[5] >= a[2] - g;
  const touch = (a, b) => near(a, b, 0.02);
  let gap = 0.02;   // the Playground: touching boxes; other maps: same-top boxes within mergeGap are one pad (a rack row)
  const grow = (seed, top) => {
    const pad = new Set(seed); let grew = true;
    while (grew) { grew = false; for (let i = 0; i < B.length; i++) { if (pad.has(i) || !sameTop(i, top)) continue; for (const j of pad) if (near(B[j], B[i], gap)) { pad.add(i); grew = true; break; } } }
    return pad;
  };
  const pads = [], byBox = new Map(), refused = [];
  const add = (pad) => { const u = unionArea(B, pad.boxes); pad.area = u.area; pad.ext = u.ext; pad.pts = perchPoints(pad.area, pad.hAbove != null ? pad.hAbove : pad.top); pads.push(pad); for (const i of pad.boxes) byBox.set(i, pad); };
  if (mapId === 'playground' && perches) {
    for (const p of perches) {
      const seed = [];
      for (let i = 0; i < B.length; i++) if (sameTop(i, p.top) && p.x >= B[i][0] - 0.01 && p.x <= B[i][3] + 0.01 && p.z >= B[i][2] - 0.01 && p.z <= B[i][5] + 0.01) seed.push(i);
      if (!seed.length) { refused.push({ top: p.top, r: 'no sittable box under ' + p.name }); continue; }
      add({ key: p.name, name: p.name, fam: p.f, top: p.top, boxes: grow(seed, p.top) });
    }
    return { pads, byBox, refused };
  }
  gap = PP.mergeGap;
  const seen = new Set();
  const order = [...B.keys()].filter(ok).sort((a, b) => B[b][4] - B[a][4]);
  for (const i of order) {
    if (seen.has(i)) continue;
    const top = B[i][4];
    const boxes = grow([i], top);
    for (const j of boxes) seen.add(j);
    const ext = unionExt(B, boxes);   // the extent only: the area is read for a kept pad alone (add)
    const long = Math.max(ext[2] - ext[0], ext[3] - ext[1]);
    let base = 0;
    for (let k = 0; k < B.length; k++) { const b = B[k]; if (!b || !(b[0] === b[0]) || boxes.has(k) || b[4] > top - 0.05) continue; if ((b[3] - b[0]) * (b[5] - b[2]) < PP.slabArea) continue; if (b[0] < ext[2] && b[3] > ext[0] && b[2] < ext[3] && b[5] > ext[1]) base = Math.max(base, b[4]); }
    const hAbove = top - base;
    let r = hAbove < PP.minTop ? 'low' : long > PP.maxGroup ? 'long top' : null;
    if (!r) {
      outer: for (let k = 0; k < B.length; k++) {
        const b = B[k];
        if (!b || !(b[0] === b[0]) || boxes.has(k) || tags[k] === 'gate') continue;
        const dh = b[4] - top;
        if (dh > 0.03 && dh <= PP.ledgeDh) for (const j of boxes) if (touch(B[j], b)) { r = 'ledge/step'; break outer; }
      }
    }
    if (!r && start && Math.abs(top - start.y) < 0.3 && start.x >= ext[0] - 1 && start.x <= ext[2] + 1 && start.z >= ext[1] - 1 && start.z <= ext[3] + 1) r = 'start pad';
    if (r) { refused.push({ top, r, n: boxes.size, ext, hAbove }); continue; }
    add({ key: 'top' + i + '@' + top.toFixed(2), name: 'top@' + top.toFixed(2) + ' (+' + hAbove.toFixed(2) + ') ' + (ext[2] - ext[0]).toFixed(1) + 'x' + (ext[3] - ext[1]).toFixed(1), top, boxes, hAbove });
  }
  return { pads, byBox, refused };
}

export function createPerch(opt) {
  const o = opt || {};
  let memo = null, memoMap = null, P = null;
  const st = {};
  function reset() { st.paid = Object.create(null); st.n = 0; st.ep = null; st.on = null; st.touch = null; st.flownIn = false; st.visit = null; st.airT = 0; st.lastAirLong = -1e9; st.lastArmed = -1e9; st.leftOk = true; st.lift = null; st.lastPerch = -1e9; st.spdHist = []; st.wasContact = false; st.touchMax = 0; }
  reset();
  let builds = 0;
  function again() { st.paid = Object.create(null); st.n = 0; }   // free flight: a perch is called every time
  // The pads of a map's boxes, built once a box list (warm, or a step's first).
  function pads(B, tags, mapId) {
    if (memo !== B || memoMap !== mapId) { memo = B; memoMap = mapId; P = buildPads(B, tags, mapId, o.perches, o.start ? o.start(mapId) : null); builds++; }
  }
  function step(c, B, tags, pay, refuse, lastCrash, repeat = refuse) {
    pads(B, tags, c.mapId);
    const s = c.sample, t = c.t, ws = s.ws || 3.5, dt = c.dt;
    const px = s.wx / ws, py = s.wy / ws, pz = s.wz / ws;
    const spd = s.speed || 0, om = Math.hypot(s.ox || 0, s.oy || 0, s.oz || 0);
    const upZ = 1 - 2 * ((s.qx || 0) ** 2 + (s.qy || 0) ** 2);
    const cf = s.contactFlags | 0;
    const contact = (s.clearance != null ? s.clearance : 1) <= PP.clr || (cf & 2) !== 0;
    const boxHit = (cf & 2) !== 0;   // the core's own box contact: a hover in the clearance band never sets it
    if (s.armed) st.lastArmed = t;
    if (!contact) { st.spdHist.push([t, spd]); while (st.spdHist.length && st.spdHist[0][0] < t - PP.touchWinS) st.spdHist.shift(); }
    if (contact && !st.wasContact) {
      const v = st.spdHist.reduce((m, h) => Math.max(m, h[1]), spd);
      if (st.airT >= PP.airS) st.touchMax = v; else st.touchMax = Math.max(st.touchMax, v);
      st.spdHist.length = 0;
    }
    st.wasContact = contact;
    if (!contact) { st.airT += dt; if (st.airT >= PP.airS) st.lastAirLong = t; } else st.airT = 0;
    if (!st.leftOk && st.lift && !contact && st.airT >= PP.airS && (Math.abs(py - st.lift[1]) >= 0.3 || Math.hypot(px - st.lift[0], pz - st.lift[2]) >= 1.0)) st.leftOk = true;
    let pad = null, box = -1;
    if (contact) {
      for (const [i, pd] of P.byBox) {
        const b = B[i];
        if (px >= b[0] - PP.edge && px <= b[3] + PP.edge && pz >= b[2] - PP.edge && pz <= b[5] + PP.edge && py - b[4] >= PP.overMin && py - b[4] <= PP.overMax) {
          if (!pad || b[4] > B[box][4]) { pad = pd; box = i; }
        }
      }
    }
    const low = pad && py - B[box][4] <= PP.clr + PP.hull;   // within the band of this pad's own top
    // The arrival: when the quad came into the band on this pad (a bounce under graceS is the same one).
    if (pad && st.on && st.on.key === pad.key) st.on.off = 0;
    else if (pad) st.on = { key: pad.key, t, off: 0 };
    else if (st.on && (st.on.off += dt) > PP.graceS) st.on = null;
    // The touch: a box contact on this pad since the last real flight (>= airS clear of the band).
    // A touched visit that never settles writes one refusal when it ends: 'not still', or what
    // held it when still (a slide contact, a tilt, a spin).
    if (low && boxHit && st.touch !== pad.key) { endVisit(t); st.touch = pad.key; st.flownIn = st.on.t - st.lastAirLong <= 3; st.visit = { key: pad.key, onT: 0, win: [], best: Infinity, done: false }; }
    else if (st.touch && !contact && st.airT >= PP.airS) { endVisit(t); st.touch = null; }
    const still = spd < PP.maxSpd && om < PP.maxOmega && upZ >= PP.minUpZ;
    if (pad && st.visit && st.visit.key === pad.key) {
      const v = st.visit;
      v.onT += dt; v.win.push([t, spd]);
      while (v.win.length && v.win[0][0] <= t - PP.settleS) v.win.shift();
      if (v.onT >= PP.settleS) v.best = Math.min(v.best, v.win.reduce((m, w) => Math.max(m, w[1]), 0));
      if (spd < PP.maxSpd) { const why = (cf & 4) ? 'slide contact' : upZ < PP.minUpZ ? 'tilted (up ' + upZ.toFixed(2) + ')' : om >= PP.maxOmega ? 'spinning ' + om.toFixed(1) + ' rad/s' : null; if (why) v.why = why; }
    }
    if (low && still && !(cf & 4)) {   // never on a slide/ramp contact (round 1 guard)
      if (!st.ep || st.ep.key !== pad.key) st.ep = { key: pad.key, pad, box, t0: t, held: 0, off: 0, pos: [px, py, pz] };
      if (st.touch === pad.key) st.ep.held += dt;   // only from the touch on
      st.ep.off = 0;
      if (st.ep.held >= PP.settleS && !st.ep.done) { st.ep.done = true; if (st.visit) st.visit.done = true; settle(st.ep, t); }
    } else if (st.ep) {
      st.ep.off += dt;
      if (st.ep.off > PP.graceS) st.ep = null;
    }
    function endVisit(now) {
      const v = st.visit; st.visit = null;
      if (!v || v.done || v.onT < PP.settleS || !c.running) return;
      if (st.paid[v.key] || !PP.decay[Math.min(st.n, PP.decay.length - 1)]) return;   // paid already, or spent: no row
      const best = v.best < Infinity ? v.best : spd;
      refuse('perch', v.key, now, v.why && best < PP.maxSpd ? 'held by ' + v.why : 'not still v ' + best.toFixed(2) + ' m/s');
    }
    function settle(ep, now) {
      if (!c.running) return;
      const k = ep.key, pd = ep.pad;
      const note = 'top ' + pd.top.toFixed(2) + ' m, area ' + pd.area.toFixed(2) + ' m2, thr ' + (s.throttle || 0).toFixed(2) + (s.armed ? ' armed' : ' disarmed') + ', v ' + spd.toFixed(2) + ', touch ' + st.touchMax.toFixed(1) + ' m/s';
      const leftOk = st.leftOk;
      st.leftOk = false; st.lift = ep.pos;
      // Flown in: air within 3 s before the quad came into the band on this pad, read at the touch and
      // kept with it, so a slow float before the touch, or a long glide or a bounce after it, still pays.
      if (!st.flownIn) return refuse('perch', k, now, 'not flown in (no air in 3 s)');
      if (ep.t0 - st.lastArmed > PP.armedWithinS) return refuse('perch', k, now, 'disarmed fall');
      if (lastCrash() >= ep.t0 - PP.cleanS) return refuse('perch', k, now, 'crash / hard hit before');
      if (st.touchMax > PP.maxTouch) return refuse('perch', k, now, 'hard landing ' + st.touchMax.toFixed(1) + ' m/s');
      if (!leftOk) return refuse('perch', k, now, 'never left the last perch');
      if (st.paid[k]) return repeat('perch', k, now, 'same perch again');
      const dec = PP.decay[Math.min(st.n, PP.decay.length - 1)];
      if (!dec) return repeat('perch', k, now, 'perches spent (4 a run)');
      st.n++; st.paid[k] = 1; st.lastPerch = now;
      pay('perch', k, pd.pts * dec, now, ep.pos, note + ', base ' + pd.pts + ' x' + dec);
    }
  }
  return { step, reset, again, warm: pads, builds: () => builds, pads: () => P, settling: () => !!st.ep, lastPerch: () => st.lastPerch };
}

// ---------------- The shaper (run-level decay + flow) ----------------
// S.run[kind]: multiplier by the kind's paid count in the run (index = count
// before this one; past the end, the last value). S.flow: 'variety' (x by the
// distinct kinds in the current chain), 'links' (round 1: x by links), 'none'.
// S.cap[kind]: the most that kind's base x run decay can add up to in a run.
export function createShaper(S0) {
  const S = S0 || SHAPE;
  const st = {};
  function reset() { st.n = Object.create(null); st.sum = Object.create(null); st.kinds = new Map(); st.last = -1e9; st.k = 0; st.paid = new Map(); st.lid = 0; st.cuts = 0; }
  reset();
  function flowMul(t, kind, id) {
    if (S.flow === 'none') return 1;
    if (t - st.last > S.flowGapS) { st.kinds = new Map(); st.k = 0; }
    st.last = t;
    if (S.flow === 'links') { st.k += 1; return Math.min(S.flowCap, 1 + S.flowStep * (st.k - 1)); }
    if (!st.kinds.has(kind)) st.kinds.set(kind, new Set());
    st.kinds.get(kind).add(id);
    return Math.min(S.flowCap, 1 + S.flowStep * (st.kinds.size - 1));
  }
  // Read only, for the HUD: the chain's multiplier at t, the part of its gap
  // left (1 to 0) and how many chains over x1 a reset has ended (cuts). One
  // object, reused.
  const seen = { mul: 1, left: 0, cuts: 0 };
  function flow(t) {
    const left = 1 - (t - st.last) / S.flowGapS, n = S.flow === 'links' ? st.k : st.kinds.size;
    const on = S.flow !== 'none' && left >= 0 && n > 0;
    seen.mul = on ? Math.min(S.flowCap, 1 + S.flowStep * (n - 1)) : 1;
    seen.left = on ? Math.min(1, left) : 0;
    seen.cuts = st.cuts;
    return seen;
  }
  // row: { id, kind, base, t } | { kind: 'void', ref } | { kind: 'reset', t } | { kind: 'link', t, what }
  // (round 4 writes no 'void' row: only Proximity and Trippy voided, and both pay 0 on Angle.)
  function apply(row) {
    if (row.kind === 'reset') { if (flow(row.t).mul > 1) st.cuts += 1; st.kinds = new Map(); st.k = 0; st.last = -1e9; return 0; }
    if (row.kind === 'link') { flowMul(row.t, 'trick', 'L' + (++st.lid)); return 0; }
    if (row.kind === 'void') {
      const p = st.paid.get(row.ref) || 0; st.paid.set(row.ref, 0);
      for (const [k, ids] of st.kinds) if (ids.delete(row.ref) && !ids.size) st.kinds.delete(k);
      return -p;
    }
    const tab = S.run[row.kind];
    const n = st.n[row.kind] || 0; st.n[row.kind] = n + 1;
    const rd = tab ? (n < tab.length ? tab[n] : tab[tab.length - 1]) : 1;
    const sc = S.scale && S.scale[row.kind] != null ? S.scale[row.kind] : 1;
    let b = row.base * rd * sc;
    const cap = S.cap && S.cap[row.kind];
    if (cap != null) { const had = st.sum[row.kind] || 0; b = Math.max(0, Math.min(b, cap - had)); st.sum[row.kind] = had + b; }
    const minB = S.flowMinBase || 0;
    const mul = b > 0 && b >= minB ? (S.noFlow[row.kind] ? 1 : flowMul(row.t, row.kind, row.id)) : 1;
    const raw = b * mul;
    const pts = raw > 0 ? Math.max(1, Math.round(raw)) : 0;
    st.paid.set(row.id, pts);
    row.rd = rd; row.mul = +mul.toFixed(2);
    return pts;
  }
  return { apply, reset, flow };
}

// Thread base by the opening's smaller side (m): its THREAD_PTS tier, an edge read with THREAD_TIER_EPS (M5).
export function threadBase(side) {
  for (const [lim, pts] of THREAD_PTS) if (side <= lim + THREAD_TIER_EPS) return pts;
  return THREAD_PTS[THREAD_PTS.length - 1][1];
}

export function family(name) {
  let s = String(name || '').split(',')[0].replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const tok = /^([NSEW]{1,2}\d*[lu]?|[A-Z]?\d+(\.\d+)?[a-z]?|top|begin|single|west|east|middle|front|back)$/i;
  for (let k = 0; k < 4; k++) {
    const m = s.match(/^(.*?)[-\s]+([^-\s]+)$/);
    if (!m || !tok.test(m[2])) break;
    s = m[1];
  }
  return s.toLowerCase();
}

function unionFind(n) {
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const f = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  return { f, join: (a, b) => { const ra = f(a), rb = f(b); if (ra !== rb) par[rb] = ra; } };
}
// Touching boxes of one tag (the slide's slices are one).
function groupIds(B, tags, band) {
  const n = B.length, U = unionFind(n);
  const ord = [...Array(n).keys()].sort((a, b) => B[a][0] - B[b][0]);
  const e = GROUP_TOL_M;
  for (let u = 0; u < n; u++) {
    const a = B[ord[u]];
    for (let v = u + 1; v < n; v++) {
      const b = B[ord[v]];
      if (b[0] > a[3] + e) break;
      if (tags[ord[u]] !== tags[ord[v]]) continue;
      if (b[1] > a[4] + e || b[4] < a[1] - e || b[2] > a[5] + e || b[5] < a[2] - e) continue;
      // band: same top and bottom (+-5 cm) too (a deck run is one object; a post is not its deck)
      if (band && tags[ord[u]] !== 'rampProxy' && (Math.abs(a[4] - b[4]) > BAND_TOL_M || Math.abs(a[1] - b[1]) > BAND_TOL_M)) continue;
      U.join(ord[u], ord[v]);
    }
  }
  const g = new Int32Array(n);
  for (let i = 0; i < n; i++) g[i] = U.f(i);
  return g;
}
// Thread chains: same family, same pass axis, overlapping >= CHAIN_OVERLAP of the
// smaller cross-section on both other axes, <= CHAIN_AXIS_M apart along the axis.
export function chainIds(gaps, ws) {
  const V = (gaps || []).map((g) => ({ fam: family(g.name), ax: 'xyz'.indexOf(g.axis), b: [g.min.x / ws, g.min.y / ws, g.min.z / ws, g.max.x / ws, g.max.y / ws, g.max.z / ws] }));
  const U = unionFind(V.length);
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const a = V[i], c = V[j];
    if (a.fam !== c.fam || a.ax !== c.ax || a.ax < 0) continue;
    let ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (k === a.ax) { const gap = Math.max(0, c.b[k] - a.b[k + 3], a.b[k] - c.b[k + 3]); if (gap > CHAIN_AXIS_M) ok = false; continue; }
      const ov = Math.min(a.b[k + 3], c.b[k + 3]) - Math.max(a.b[k], c.b[k]);
      const sm = Math.min(a.b[k + 3] - a.b[k], c.b[k + 3] - c.b[k]);
      if (!(ov >= CHAIN_OVERLAP * sm)) ok = false;
    }
    if (ok) U.join(i, j);
  }
  const byName = Object.create(null);
  (gaps || []).forEach((g, i) => { byName[g.name] = 'c' + U.f(i); });
  return byName;
}

// o: { perches, start(mapId) -> {x, y, z} metres | null, perchOn, proxFace, nearAuthored,
//      onPay(pts, kind, row), shape, underNever(mapId) -> [[x0, y0, z0, x1, y1, z1], ...] metres (F2) }
export function createAngleLine(opt) {
  const o = opt || {};
  const log = [];
  const shaper = createShaper(o.shape || SHAPE);
  const perch = createPerch({ perches: o.perches, start: o.start });
  let memoCols = null, memoMap = null, memoN = -1, B = null, tags = null, grp = null, bgrp = null, orbC = null, roofed = null, memoGaps = null, chain = null, tubeOf = null, tubeBox = null, tubeVol = null;
  let never = null, gapOver = null, overGapG = null, skimSurf = null, slab = null;
  const st = {};
  let rowId = 0, builds = 0;
  // o.free: free flight, where an element is called every time it is flown.
  // A run's limits (once a key, the decays, the caps) start over with each.
  function again() {
    if (!o.free) return;
    // A close pass once it has left the wall: one long pass is one call.
    if (!st.skimT0 && !st.skimHold) { st.skimFace = Object.create(null); st.skimN = 0; }
    if (!st.dirty) return;
    st.dirty = false;
    st.paidChain = Object.create(null); st.famN = Object.create(null);
    st.underPaid = Object.create(null); st.underN = 0;
    st.slidePaid = Object.create(null); st.orbPaid = []; st.orbN = 0; st.orbPaidN = 0;
    perch.again(); shaper.reset();
    if (log.length > FREE_LOG_ROWS) log.splice(0, log.length - FREE_LOG_ROWS);
  }
  function reset() {
    st.paidChain = Object.create(null); st.famN = Object.create(null); st.pend = null;
    st.under = null; st.underPaid = Object.create(null); st.underN = 0;
    st.skimT = 0; st.skimOff = 0; st.skimCd = 0; st.skimFace = Object.create(null); st.skimN = 0; st.skimHold = null;
    st.ride = null; st.rideEnd = null; st.slidePaid = Object.create(null);
    st.tubeHold = null; st.tubeBed = Object.create(null); st.tubeSlide = Object.create(null); st.tubeX = new Set(); st.tubeXt = -1e9;
    st.orb = new Map(); st.orbHold = null; st.orbPaid = []; st.orbN = 0; st.orbPaidN = 0; st.orbCd = 0; st.orbPaidAt = []; st.skimRamp = 0; st.skimT0 = 0;
    st.lastCrash = -1e9; st.vzH = []; st.wasArmed = false; st.disarmAt = null; st.boxT = []; st.called = Object.create(null); st.hitC = null; st.pv = null; st.lastBrush = -1e9; st.lastRamp = -1e9; st.wasFloor = false; st.lastFloor = -1e9;
    st.t = 0; st.recent = []; st.passes = [];
    st.disarmBy = ''; st.offBed = false; st.offDown = false; st.offPend = null; st.total = 0; st.on = true; st.acroHold = null;
    perch.reset(); shaper.reset();
    log.length = 0;
  }
  reset();
  function prep(cols, ws, gaps, mapId) {
    // The page's colliders are one array refilled in place (sim.html restoreColliders): its length is in the memo too.
    const nCols = cols ? cols.length : 0;
    const colsNew = memoCols !== cols || memoMap !== mapId || memoN !== nCols;
    if (colsNew) {
      builds++;
      memoCols = cols; memoMap = mapId; memoN = nCols; B = []; tags = [];
      for (const c of cols || []) {
        if (!c || !c.min || !c.max || c._tag === 'gate') { B.push([NaN, NaN, NaN, NaN, NaN, NaN]); tags.push('x'); continue; }
        B.push([c.min.x / ws, c.min.y / ws, c.min.z / ws, c.max.x / ws, c.max.y / ws, c.max.z / ws]);
        tags.push(c._tag || 'map');
      }
      grp = groupIds(B, tags, false);
      bgrp = groupIds(B, tags, true);
      roofed = new Set();
      const R = []; for (let i = 0; i < B.length; i++) if (tags[i] === 'rampProxy') R.push(i);
      for (const i of R) for (const j of R) {
        if (i === j || grp[i] !== grp[j] || roofed.has(grp[i])) continue;
        const a = B[i], b = B[j];
        if (Math.min(a[3], b[3]) - Math.max(a[0], b[0]) > OVERLAP_TOL_M && Math.min(a[5], b[5]) - Math.max(a[2], b[2]) > OVERLAP_TOL_M && b[1] - a[4] > ROOFED_GAP_M) roofed.add(grp[i]);
      }
      orbC = [];
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (!(b[0] === b[0]) || tags[i] === 'rampProxy') continue;
        const w = Math.max(b[3] - b[0], b[5] - b[2]), h = b[4] - b[1];
        if (h >= ORBIT_MIN_H && w <= ORBIT_MAX_SIDE) orbC.push(i);
      }
      // F2: the map's never-Under boxes (tree canopies), matched to colliders by their corners (+-2 cm).
      never = new Uint8Array(B.length);
      const nv = o.underNever ? o.underNever(mapId) || [] : [];
      for (const q of nv) for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (Math.abs(b[0] - q[0]) <= NEVER_MATCH_M && Math.abs(b[1] - q[1]) <= NEVER_MATCH_M && Math.abs(b[2] - q[2]) <= NEVER_MATCH_M && Math.abs(b[3] - q[3]) <= NEVER_MATCH_M && Math.abs(b[4] - q[4]) <= NEVER_MATCH_M && Math.abs(b[5] - q[5]) <= NEVER_MATCH_M) never[i] = 1;
      }
      st.neverN = never.reduce((a, v) => a + v, 0);
      skimSurf = Object.create(null);
      // M3: the slabs (SLAB_M2), by band group.
      const ga = new Map();
      for (let i = 0; i < B.length; i++) if (B[i][0] === B[i][0]) ga.set(bgrp[i], (ga.get(bgrp[i]) || 0) + (B[i][3] - B[i][0]) * (B[i][5] - B[i][2]));
      slab = new Uint8Array(B.length);
      for (let i = 0; i < B.length; i++) if (B[i][0] === B[i][0] && ga.get(bgrp[i]) >= SLAB_M2) slab[i] = 1;
      st.slabN = slab.reduce((a, v) => a + v, 0);
    }
    if (memoGaps !== gaps) { memoGaps = gaps; chain = chainIds(gaps, ws); gapOver = null; }
    if (colsNew || !gapOver) {
      // F3: gapOver[name] = the band groups whose underside sits 0..PASS_OVER_M over the volume's top, over it on x and z.
      gapOver = Object.create(null); overGapG = new Set();
      for (const g of gaps || []) {
        if (PASS_ONCE_FAMILIES && !PASS_ONCE_FAMILIES.includes(family(g.name))) continue;
        const v = [g.min.x / ws, g.min.y / ws, g.min.z / ws, g.max.x / ws, g.max.y / ws, g.max.z / ws];
        const s = new Set();
        for (let i = 0; i < B.length; i++) {
          const b = B[i];
          if (!(b[0] === b[0]) || never[i]) continue;
          const dy = b[1] - v[4];
          if (dy < -OVERLAP_TOL_M || dy > PASS_OVER_M) continue;
          if (Math.min(v[3], b[3]) - Math.max(v[0], b[0]) > PASS_OVER_XZ && Math.min(v[5], b[5]) - Math.max(v[2], b[2]) > PASS_OVER_XZ) { s.add(bgrp[i]); overGapG.add(bgrp[i]); }
        }
        if (s.size) gapOver[g.name] = s;
      }
      // The tube: each roofed slide's footprint, and the gap volumes inside it.
      tubeOf = Object.create(null); tubeBox = new Map(); tubeVol = [];
      for (let i = 0; i < B.length; i++) {
        if (tags[i] !== 'rampProxy' || !roofed.has(grp[i])) continue;
        const b = B[i], q = tubeBox.get(grp[i]);
        if (!q) tubeBox.set(grp[i], [b[0], b[2], b[3], b[5], b[1], b[4]]);
        else { q[0] = Math.min(q[0], b[0]); q[1] = Math.min(q[1], b[2]); q[2] = Math.max(q[2], b[3]); q[3] = Math.max(q[3], b[5]); q[4] = Math.min(q[4], b[1]); q[5] = Math.max(q[5], b[4]); }
      }
      for (const g of gaps || []) {
        const v = [g.min.x / ws, g.min.y / ws, g.min.z / ws, g.max.x / ws, g.max.y / ws, g.max.z / ws];
        for (let i = 0; i < B.length && tubeOf[g.name] == null; i++) {
          if (tags[i] !== 'rampProxy' || !roofed.has(grp[i])) continue;
          const b = B[i];
          if (!(Math.min(v[3], b[3]) - Math.max(v[0], b[0]) > OVERLAP_TOL_M && Math.min(v[5], b[5]) - Math.max(v[2], b[2]) > OVERLAP_TOL_M && v[1] >= b[4] - OVERLAP_TOL_M && v[1] - b[4] <= TUBE_VOL_M)) continue;
          // ...and under the roof: a slice of the same tube over it (a gate on the roof is not in the tube).
          let roofed1 = false;
          for (let k = 0; k < B.length && !roofed1; k++) { const c = B[k]; if (k !== i && grp[k] === grp[i] && c[1] >= v[4] - OVERLAP_TOL_M && Math.min(v[3], c[3]) - Math.max(v[0], c[0]) > OVERLAP_TOL_M && Math.min(v[5], c[5]) - Math.max(v[2], c[2]) > OVERLAP_TOL_M) roofed1 = true; }
          if (roofed1) {
            tubeOf[g.name] = grp[i];
            // The tube inside over this volume: from its bed's top to the roof's underside (the lowest slice over it).
            let roof = Infinity;
            for (let k = 0; k < B.length; k++) { const c = B[k]; if (k !== i && grp[k] === grp[i] && c[1] >= v[4] - OVERLAP_TOL_M && Math.min(v[3], c[3]) - Math.max(v[0], c[0]) > OVERLAP_TOL_M && Math.min(v[5], c[5]) - Math.max(v[2], c[2]) > OVERLAP_TOL_M) roof = Math.min(roof, c[1]); }
            tubeVol.push({ gap: g, x0: v[0], x1: v[3], z0: v[2], z1: v[5], bed: b[4], roof });
          }
        }
      }
    }
  }
  // M2: the Skim surface of box i on side ('x-' .. 'z+'): its coplanar group joined within SKIM_JOIN_M, keyed by
  // the group's least box index (the detector's key for a face it already groups whole, so that key is kept).
  function skimRoot(side, i) {
    let par = skimSurf[side];
    const f = (k) => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
    if (!par) {
      const ax = 'xyz'.indexOf(side[0]), lo = side[1] === '-', u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2, J = SKIM_JOIN_M;
      const pl = (k) => (lo ? B[k][ax] : B[k][ax + 3]);
      par = skimSurf[side] = new Int32Array(B.length);
      const idx = [];
      for (let k = 0; k < B.length; k++) { par[k] = k; if (B[k][0] === B[k][0]) idx.push(k); }
      idx.sort((a, b) => pl(a) - pl(b) || a - b);
      for (let x = 0; x < idx.length; x++) {
        const A = B[idx[x]];
        for (let y = x + 1; y < idx.length && pl(idx[y]) - pl(idx[x]) <= SKIM_PLANE_M + 1e-9; y++) {
          const C = B[idx[y]];
          if (C[u] > A[u + 3] + J || C[u + 3] < A[u] - J || C[v] > A[v + 3] + J || C[v + 3] < A[v] - J) continue;
          const ra = f(idx[x]), rb = f(idx[y]);
          if (ra < rb) par[rb] = ra; else if (rb < ra) par[ra] = rb;
        }
      }
    }
    return f(i);
  }
  // M3 / M4: is the face of box k nearest a quad at height py a slab face that is never a Skim: a slab's
  // underside (M3), or its top, which is ground as the floor is (M4)?
  function slabFace(k, py) { return !!slab && slab[k] === 1 && (py < B[k][1] || py > B[k][4]); }
  function emit(row) {
    if (!st.on) return 0;
    st.dirty = true;
    row.id = ++rowId;
    const pts = o.acro ? (ELEMENT_KINDS.has(row.kind) ? row.base : 0) : shaper.apply(row);
    row.pts = pts;
    st.total += pts;
    log.push(row);
    if (ELEMENT_KINDS.has(row.kind)) st.called[row.kind] = row.t;
    if (pts && o.onPay) o.onPay(pts, row.kind, row);
    // Done, but past a cap (the shaper's run decay or kind cap): called, AGAIN +0. Never silent.
    else if (!pts && ELEMENT_KINDS.has(row.kind) && o.onAgain) o.onAgain(row);
    return pts;
  }
  function pay(kind, key, base, t, pos, note, extra) {
    const row = Object.assign({ t: +t.toFixed(2), kind, key, base: +base.toFixed(2), pos: (pos || []).map((v) => +v.toFixed(2)), note: note || '' }, extra || {});
    emit(row);
    return row;
  }
  function refuse(kind, key, t, why) { st.dirty = true; if (st.on) log.push({ t: +t.toFixed(2), kind, key, pts: 0, note: why, refused: 1 }); }
  // A repeat: the element was flown, but this run already paid it (same slide, perch, gate, object, wall,
  // place) or its kind is spent. Scores 0 as a refusal does, and is called: NAME AGAIN +0 (ruled 2026-12-17:
  // no silent refusals in Angle scoring; if the pilot did the thing, something pops).
  function repeat(kind, key, t, why, extra) {
    st.dirty = true;
    if (!st.on) return;
    const row = Object.assign({ t: +t.toFixed(2), kind, key, pts: 0, note: why, refused: 1, again: 1 }, extra || {});
    const quiet = t - (st.called[kind] ?? -1e9) < REPEAT_QUIET_S;
    st.called[kind] = t;
    if (quiet) row.quiet = 1;
    log.push(row);
    if (!quiet && o.onAgain) o.onAgain(row);
  }
  function flowReset(t, why) { emit({ t: +t.toFixed(2), kind: 'reset', key: why, note: why }); }
  // The tube group of a thread pass (all its volumes inside one roofed slide), or null.
  function tubeGroup(p) {
    if (!tubeOf) return null;
    let g = null;
    for (const n of p.names) { const q = tubeOf[n]; if (q == null || (g != null && q !== g)) return null; g = q; }
    return g;
  }
  // The held tube pass, priced: ridden (a Slide paid or called on it since the pass began) = the Slide alone;
  // the bed touched = the gaps, up to SLIDE_FLY in all; clean = the gaps as they are.
  function resolveTube(t) {
    const h = st.tubeHold; st.tubeHold = null;
    if (!h) return;
    const since = h.t0 - SAME_OBJ_S;
    const ridden = (st.tubeSlide[h.g] ?? -1e9) >= since;
    const touched = (st.tubeBed[h.g] ?? -1e9) >= since;
    let left = SLIDE_FLY;
    for (const p of h.ps) {
      p.tube = true;
      if (ridden) { refuse('thread', p.names.join('+'), t, 'tube ridden: the Slide pays the pass'); continue; }
      if (touched) {
        if (left <= 1e-9) { refuse('thread', p.names.join('+'), t, 'tube touch-and-go: SLIDE DOWN reached'); continue; }
        p.cap = left; st.capUsed = 0;
        finishThread(p, t, true);
        left -= st.capUsed;
      } else finishThread(p, t, true);
    }
  }
  function tubeStep(px, py, pz, cf, rampG, t) {
    if (!tubeBox) return;
    if ((cf & 4) && rampG >= 0 && tubeBox.has(rampG)) st.tubeBed[rampG] = t;
    const h = st.tubeHold;
    if (!h) return;
    const q = tubeBox.get(h.g);
    if (px >= q[0] - TUBE_OUT_M && px <= q[2] + TUBE_OUT_M && pz >= q[1] - TUBE_OUT_M && pz <= q[3] + TUBE_OUT_M && py >= q[4] - TUBE_OUT_M && py <= q[5] + TUBE_OUT_M) h.lastIn = t;
    const live = (st.ride && st.ride.g === h.g) || (st.rideEnd && st.rideEnd.r.g === h.g);
    if (!live && t - h.lastIn >= SLIDE_LATCH_S + RIDE_EXIT_WIN_S - 1e-9) resolveTube(t);
  }
  // A candidate hit, decided: a hard hit (dated at its contact) if it cost HIT_DV, else a brush.
  function decideHit() {
    const h = st.hitC; st.hitC = null;
    if (!h) return;
    const why = 'hit ' + h.spd.toFixed(1) + ' m/s, lost ' + h.dv.toFixed(2);
    if (h.dv >= HIT_DV) { st.lastCrash = h.t; flowReset(h.t, 'hard ' + why); }
    else { st.lastBrush = h.t; refuse('brush', 'box', h.t, why); }
  }
  // Under/Skim/Orbit on one object within SAME_OBJ_S: the later pays what it beats the earlier by.
  function sameObj(kind, obj, t0, t1, ends) {
    for (let k = st.recent.length - 1; k >= 0; k--) {
      const r = st.recent[k];
      if (r.kind === kind) continue;
      if (!(r.t1 >= t0 - SAME_OBJ_S && t1 >= r.t0 - SAME_OBJ_S)) continue;
      let near = r.obj === obj && obj >= 0;
      for (const a of r.ends) for (const b of ends) if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= SAME_OBJ_M) near = true;
      if (near) return r;
    }
    return null;
  }
  // t1: the end of the element's own span (default t, the pay; a held Orbit's lap ends before its pay).
  function payPass(kind, key, base, t, note, obj, t0, ends, extra, t1 = t) {
    const prev = sameObj(kind, obj, t0, t1, ends);
    const rec = { kind, obj, t0, t1, ends, base, key };
    st.recent.push(rec); if (st.recent.length > PASS_MEMORY) st.recent.shift();
    if (prev) {
      const up = base - prev.base;
      rec.base = Math.max(base, prev.base);
      if (up <= 0) { refuse(kind, key, t, 'same pass as ' + prev.kind + ' (' + prev.key + ')'); return null; }
      return pay(kind, key, up, t, ends[0], note + ' (upgrade of ' + prev.kind + ' ' + prev.key + ')', extra);
    }
    return pay(kind, key, base, t, ends[0], note, extra);
  }
  // F3: the pass record under an object that sits on authored volumes: { gs, t0, t1, thr, under, paid }.
  // Each Thread / Under of the pass adds to it; the pass pays max(thread total, Under), so each pays its increase.
  // r.merged: the record held an element of this pass before (it was merged, not begun).
  function passOf(gs, t0, t1) {
    for (const r of st.passes) {
      if (!(t0 <= r.t1 + SAME_OBJ_S && t1 >= r.t0 - SAME_OBJ_S)) continue;
      let hit = false; for (const g of gs) if (r.gs.has(g)) { hit = true; break; }
      if (!hit) continue;
      for (const g of gs) r.gs.add(g);
      r.t0 = Math.min(r.t0, t0); r.t1 = Math.max(r.t1, t1);
      r.merged = true;
      return r;
    }
    const r = { gs: new Set(gs), t0, t1, thr: 0, under: 0, paid: 0, merged: false };
    st.passes.push(r); if (st.passes.length > PASS_MEMORY) st.passes.shift();
    return r;
  }

  // ---- Thread
  function finishThread(p, now, running) {
    if (!running) return;
    const lab = p.names.join('+');
    // The tube: held to the pass's end (tubeStep), then priced once.
    const tg = p.tube ? null : tubeGroup(p);
    if (tg != null) {
      // Judged for a scrape or crash now, as any pass is at its end; held only for what it pays.
      if (st.boxT.some((x) => x >= p.first - CLEAN_S && x <= p.last + CLEAN_S)) return refuse('thread', lab, now, 'scraped');
      if (st.lastCrash >= p.first - CLEAN_S) return refuse('thread', lab, now, 'crash');
      if (!st.tubeHold || st.tubeHold.g !== tg) { if (st.tubeHold) resolveTube(now); st.tubeHold = { g: tg, t0: p.first, lastIn: now, ps: [] }; }
      st.tubeHold.ps.push(p);
      return;
    }
    if (!p.tube && st.boxT.some((x) => x >= p.first - CLEAN_S && x <= p.last + CLEAN_S)) return refuse('thread', lab, now, 'scraped');
    if (!p.tube && st.lastCrash >= p.first - CLEAN_S) return refuse('thread', lab, now, 'crash');
    const ch = [...new Set(p.names.map((n) => chain[n] || n))];
    const fresh = ch.filter((c) => !st.paidChain[c]);
    if (!fresh.length) return repeat('thread', lab, now, 'same gate again', { vols: p.names.length });
    for (const c of ch) st.paidChain[c] = 1;
    const k = st.famN[p.fam] || 0;
    const dec = THREAD_FAM_DECAY[k] || 0;
    st.famN[p.fam] = k + 1;
    if (!dec) return repeat('thread', lab, now, 'family spent', { vols: p.names.length });
    const base = threadBase(p.side);
    const nv = p.names.length;
    const m = nv >= 3 ? THREAD_MERGE3 : nv === 2 ? THREAD_MERGE2 : 1;
    let val = base * m * dec, note = 'opening ' + p.side.toFixed(2) + ' m, ' + nv + ' vol';
    if (p.cap != null) { val = Math.min(val, p.cap); note += ', tube touch-and-go (the lower of the gaps and SLIDE DOWN)'; st.capUsed = val; }
    // F3: a volume under an object: this pass's Thread total vs its Under, the larger.
    const gs = new Set(); for (const n of p.names) if (gapOver && gapOver[n]) for (const g of gapOver[n]) gs.add(g);
    if (gs.size) {
      const r = passOf(gs, p.first, now);
      r.thr += val;
      const inc = Math.max(r.thr, r.under) - r.paid;
      r.paid += Math.max(0, inc);
      if (inc <= 1e-9) return refuse('thread', p.fam + ':' + lab, now, 'same pass as Under (one pass pays once, the larger)');
      if (inc < val - 1e-9) note += ' (pass: threads ' + r.thr.toFixed(0) + ' over Under ' + r.under.toFixed(0) + ')';
      val = inc;
    }
    pay('thread', p.fam + ':' + lab, val, now, p.pos, note, { vols: nv });
  }
  // F3: an Under or Skim of a pass passOf merged pays the pass's increase (base) as it is: the pass already
  // took off what it paid, so sameObj must not take it off again. Its record keeps the pass's Under side (full),
  // for a later element's sameObj.
  function payMerged(kind, key, base, full, t, note, obj, t0, ends) {
    st.recent.push({ kind, obj, t0, t1: t, ends, base: full, key }); if (st.recent.length > PASS_MEMORY) st.recent.shift();
    return pay(kind, key, base, t, ends[0], note);
  }
  // A5: a box contact or a crash in [t0 - CLEAN_S, t] refuses Under and Skim, as it does Thread.
  function hitIn(t0, t) { return st.boxT.some((x) => x >= t0 - CLEAN_S && x <= t) || st.lastCrash >= t0 - CLEAN_S; }
  // A4: is the quad circling the object of box nearI?
  function circling(nearI, t) {
    if (nearI == null || nearI < 0 || !bgrp) return false;
    const g = bgrp[nearI];
    if (st.orbPaidAt.some((q) => q.g === g && t - q.t <= ORBIT_WIN_S)) return true;
    for (const [i, e] of st.orb) if (bgrp[i] === g && e.wound >= CIRCLING_WOUND && t - (e.t || 0) <= CIRCLING_RECENT_S) return true;
    return false;
  }
  function finishUnder(u, t, running) {
    if (!running || u.len < UNDER_MIN_PATH) return;
    if (st.underPaid[u.g]) return repeat('under', 'obj' + u.g, t, 'same object again');
    if (hitIn(u.t0, t)) return refuse('under', 'obj' + u.g, t, 'hit in the pass');
    st.underPaid[u.g] = 1;
    const dec = UNDER_DECAY[st.underN] || 0;
    if (!dec) return repeat('under', 'obj' + u.g, t, 'unders spent');
    let base = UNDER_PTS * dec, note = u.len.toFixed(1) + ' m under';
    // F3: an object on authored volumes (the bridge deck): this pass pays max(thread total, Under).
    if (overGapG && overGapG.has(u.g)) {
      const r = passOf([u.g], u.t0, t);
      const merged = r.merged;
      r.under = Math.max(r.under, base);
      const inc = Math.max(r.thr, r.under) - r.paid;
      if (inc <= 1e-9) return refuse('under', 'obj' + u.g, t, 'same pass as Thread ' + r.thr.toFixed(0) + ' (one pass pays once, the larger)');
      r.paid += inc;
      if (inc < base - 1e-9) note += ' (pass: Under over threads ' + r.thr.toFixed(0) + ')';
      base = inc;
      if (merged) { st.underN++; payMerged('under', 'obj' + u.g, base, r.under, t, note, u.g, u.t0, [u.pos, [u.x, u.pos[1], u.z]]); return; }
    }
    st.underN++;
    payPass('under', 'obj' + u.g, base, t, note, u.g, u.t0, [u.pos, [u.x, u.pos[1], u.z]]);
  }
  function finishSkim(h, t, running) {
    if (!running) return;
    if (h.ramp) return refuse('skim', h.key, t, 'over a slide (Slide pays the descent)');   // A1
    if (hitIn(h.t0, t)) return refuse('skim', h.key, t, 'hit in the pass');                  // A5
    if (circling(h.nearI, t)) return refuse('skim', h.key, t, 'circling this object (Orbit pays)');   // A4
    if (st.skimFace[h.key]) return repeat('skim', h.key, t, 'same surface');
    st.skimFace[h.key] = 1;
    const dec = SKIM_DECAY[st.skimN] || 0;
    if (!dec) { st.skimN++; return repeat('skim', h.key, t, 'skims spent'); }
    let base = SKIM_PTS * dec, note = h.note;
    // F3: a Skim of an object on authored volumes (the bridge deck's underside) is that pass's Under side.
    if (overGapG && overGapG.has(h.obj)) {
      const r = passOf([h.obj], h.t0, t);
      const merged = r.merged;
      r.under = Math.max(r.under, base);
      const inc = Math.max(r.thr, r.under) - r.paid;
      if (inc <= 1e-9) return refuse('skim', h.key, t, 'same pass as Thread ' + r.thr.toFixed(0) + ' (one pass pays once, the larger)');
      r.paid += inc;
      if (inc < base - 1e-9) note += ' (pass: over threads ' + r.thr.toFixed(0) + ')';
      base = inc;
      if (merged) { st.skimN++; payMerged('skim', h.key, base, r.under, t, note, h.obj, h.t0, [h.pos, h.endPos || h.pos]); return; }
    }
    st.skimN++;
    payPass('skim', h.key, base, t, note, h.obj, h.t0, [h.pos, h.endPos || h.pos]);
  }
  function finishRide(r, t, running) {
    if (!running) return;
    const drop = r.top0 != null && r.topMin != null ? r.top0 - r.topMin : 0;
    const g = r.g;
    const key = 'ramp' + g;
    if (g < 0) return refuse('slide', key, t, 'no slide under the ride');
    if (r.net < SLIDE_MIN_M) return refuse('slide', key, t, 'short ride ' + r.net.toFixed(1) + ' m along');
    if (drop < SLIDE_MIN_DROP) return refuse('slide', key, t, 'not down the slide (drop ' + drop.toFixed(1) + ' m)');
    if (r.armedT < SLIDE_ARMED_FRAC * r.allT) return refuse('slide', key, t, 'dead ride (disarmed off the slide)');
    if (st.lastCrash > r.t0 - SLIDE_CRASH_S) return refuse('slide', key, t, 'crash');
    if (o.acro) return finishAcroRide(r, t, running, g, key, drop);
    const bed = r.bedT >= SLIDE_BED_S;
    const out = bed && !!r.outOk;
    // Flown down, set on the bed near its end and disarmed there: the fly-down still, not the less a sit pays.
    const flown = r.bedT - r.offBedT < SLIDE_BED_S && r.armedT - r.offT >= SLIDE_ARMED_FRAC * r.allT;
    const typ = out ? 'ride' : bed && !flown ? 'sit' : 'fly';
    const val = typ === 'ride' ? SLIDE_RIDE : typ === 'sit' ? SLIDE_SIT : SLIDE_FLY;
    const had = st.slidePaid[g] || 0;
    if (tubeBox && tubeBox.has(g)) st.tubeSlide[g] = t;   // ridden (paid or again): the tube pass is the Slide's
    if (had >= val) return repeat('slide', key, t, 'same slide again (' + typ + ')', { sub: typ });
    st.slidePaid[g] = val;
    pay('slide', key, val - had, t, r.pos, (typ === 'ride' ? 'ridden out ' : typ === 'sit' ? 'sat down ' : 'flown down ') + r.net.toFixed(1) + ' m along, drop ' + drop.toFixed(1) + (r.easyT > 0 ? ', disarmed ' + r.easyT.toFixed(2) + ' s' : '') + (r.exit ? ', exit ' + r.exit.spd.toFixed(1) + ' m/s clr ' + r.exit.clr.toFixed(2) : '') + (had ? ' (upgrade of ' + had + ')' : ''), { sub: typ });
  }

  // o.acro: one disarm on the bed (switch off to on) is one stretch; r.dBedT / r.dBedM keep the best of them,
  // a long-enough one first, so two short flicks never add up to a Slide Disarm.
  function closeDisarm(r) {
    if (!(r.curT > 0)) return;
    const ok = (T, M) => T >= DISARM_BED_S - 1e-9 && M >= DISARM_BED_M - 1e-9;
    const cur = ok(r.curT, r.curM), best = ok(r.dBedT, r.dBedM);
    if ((cur && !best) || (cur === best && r.curT > r.dBedT)) { r.dBedT = r.curT; r.dBedM = r.curM; }
    r.curT = 0; r.curM = 0;
  }

  // o.acro: the ride's kind (SLIDE DISARM or SLIDE RIDE), held DISARM_HOLD_S for the stay-flying check.
  function finishAcroRide(r, t, running, g, key, drop) {
    if (r.bedT < SLIDE_BED_S) return refuse('slide', key, t, 'not on the bed ' + SLIDE_BED_S + ' s (' + r.bedT.toFixed(2) + ')');
    if (r.failed) return refuse('slide', key, t, 'disarmed by ' + r.failed + ' on it');
    const dis = r.dBedT >= DISARM_BED_S - 1e-9 && r.dBedM >= DISARM_BED_M - 1e-9;
    const onBed = r.armAt != null && r.armAt <= r.lastBed + REARM_BED_S + 1e-9;
    if (!r.outOk) return refuse('slide', key, t, dis && !onBed ? 'off the end disarmed' : 'not ridden out');
    // Disarmed on it but re-armed off it: slid off the end disarmed, neither a Slide Disarm nor a powered ride.
    if (r.dBedT > 0 && !onBed) return refuse('slide', key, t, 'off the end disarmed (' + (r.armAt == null ? 'not re-armed on the ride' : 're-armed ' + (r.armAt - r.lastBed).toFixed(2) + ' s after the bed') + ')');
    const typ = dis ? 'disarm' : 'ride';
    const note = (typ === 'disarm' ? 'disarmed ' + r.dBedT.toFixed(2) + ' s / ' + r.dBedM.toFixed(1) + ' m on the bed, re-armed on it, ' : 'ridden out armed' + (r.dBedT > 0 ? ' (off ' + r.dBedT.toFixed(2) + ' s / ' + r.dBedM.toFixed(1) + ' m: too short a disarm)' : '') + ', ')
      + r.net.toFixed(1) + ' m along, drop ' + drop.toFixed(1) + (r.exit ? ', exit ' + r.exit.spd.toFixed(1) + ' m/s clr ' + r.exit.clr.toFixed(2) : '');
    st.acroHold = { r, t, typ, g, key, note, running, off: 0 };
  }
  function payAcroHold(t) {
    const h = st.acroHold; st.acroHold = null;
    if (!h || !h.running) return;
    if (st.lastCrash > h.r.t0 - SLIDE_CRASH_S) return refuse('slide', h.key, t, 'crash after the exit');
    if (h.off) return refuse('slide', h.key, t, 'disarmed after the exit');
    const val = h.typ === 'disarm' ? ACRO_SLIDE_DISARM : ACRO_SLIDE_RIDE;
    const had = st.slidePaid[h.g] || 0;
    if (had >= val) return repeat('slide', h.key, t, 'same slide again (' + h.typ + ')', { sub: h.typ });
    st.slidePaid[h.g] = val;
    pay('slide', h.key, val - had, t, h.r.pos, h.note + (had ? ' (upgrade of ' + had + ')' : ''), { sub: h.typ });
  }

  // Per step. ctx: { t, dt, sample, det, ev, indoor, running, mapId }
  function step(c) {
    const s = c.sample, d = c.det, t = c.t, ws = s.ws || 3.5;
    if (s.contactFlags == null) return;   // R5: a js-core sample (no contact flags): no ledger
    st.t = t;
    prep(s.colliders, ws, s.gaps, c.mapId);
    again();
    const px = s.wx / ws, py = s.wy / ws, pz = s.wz / ws, spd = s.speed || 0;
    const pos = [px, py, pz];
    const running = c.running;
    let inVol = 0;
    if (d.gapFace) for (let i = 0; i < d.gapFace.length; i++) if (d.gapFace[i] !== -1) { inVol = 1; break; }
    // Ramp slice under the quad (Slide).
    let overG = -1, rampTop = null, rampG = -1, underRoof = false, lowTop = Infinity;
    for (let i = 0; i < B.length; i++) {
      if (tags[i] !== 'rampProxy') continue;
      const b = B[i];
      if (!(px >= b[0] && px <= b[3] && pz >= b[2] && pz <= b[5])) continue;
      if (b[4] <= py + SLIDE_TOP_TOL_M && (rampTop == null || b[4] > rampTop)) { rampTop = b[4]; rampG = grp[i]; }
      if (b[1] >= py && roofed.has(grp[i])) underRoof = true;   // inside the tube: a slice of it over the quad
      if (roofed.has(grp[i]) && b[4] < lowTop) lowTop = b[4];   // the tube's bed under the quad
      if (!inVol && !roofed.has(grp[i]) && py - b[4] >= -SLIDE_TOP_TOL_M && py - b[4] <= SLIDE_OVER_M) overG = grp[i];
    }
    const cf = s.contactFlags | 0;
    if (cf & 4) st.lastRamp = t;
    else if (cf & 2) {
      const prevBox = st.boxT.length ? st.boxT[st.boxT.length - 1] : -1e9;
      if (t - prevBox > HIT_GAP_S && spd >= HIT_SPD && !st.hitC) {
        if (s.vx == null || !st.pv) { st.lastCrash = t; flowReset(t, 'hard hit ' + spd.toFixed(1) + ' m/s'); }
        else st.hitC = { t, spd, v0: st.pv, dv: 0 };
      }
      st.boxT.push(t);
    }
    // A candidate hit: decided HIT_WIN_S on, by the velocity it cost; a hard hit is dated at its contact.
    if (st.hitC) {
      const h = st.hitC;
      // Speed lost, not the change of direction: a skim off a deck edge turns the quad (a vector change of 1+ m/s)
      // but keeps its speed (sweep 2026-12-17: four deck-edge skims lost 0.01-0.3 m/s).
      if (s.vx != null) h.dv = Math.max(h.dv, Math.hypot(h.v0[0], h.v0[1], h.v0[2]) - Math.hypot(s.vx, s.vy || 0, s.vz || 0));
      if (t - h.t >= HIT_WIN_S - 1e-9) decideHit();
    }
    st.pv = s.vx != null ? [s.vx, s.vy || 0, s.vz || 0] : null;
    while (st.boxT.length && st.boxT[0] < t - BOX_HISTORY_S) st.boxT.shift();
    const floor = !!(cf & 1);
    if (floor) st.lastFloor = t;
    if (!floor) { st.vzH.push([t, s.vz || 0]); while (st.vzH.length && st.vzH[0][0] < t - VZ_WINDOW_S) st.vzH.shift(); }
    if (floor && !st.wasFloor) {
      const vzMin = st.vzH.reduce((m, h) => Math.min(m, h[1]), s.vz || 0);
      st.vzH.length = 0;
      if (t - st.lastRamp > UNDER_RAMP_QUIET_S && vzMin < FLOOR_VZ) {
        if (t - st.lastBrush <= BRUSH_SLAM_S) st.lastCrash = Math.max(st.lastCrash, st.lastBrush);
        flowReset(t, 'floor hit ' + vzMin.toFixed(1) + ' m/s' + (t - st.lastBrush <= BRUSH_SLAM_S ? ' (after a brush: a crash)' : ''));
      }
    }
    st.wasFloor = floor;
    if (!s.armed && s.disarmBy) st.disarmBy = s.disarmBy;
    if (st.wasArmed && !s.armed) {
      st.disarmAt = t;
      const up = 1 - 2 * ((s.qx || 0) ** 2 + (s.qy || 0) ** 2) >= DOWN_UP_Z;   // not tipped over: that is no landing
      st.offBed = up && t - st.lastRamp <= OFF_BED_S;                 // off on a slide's bed
      st.offDown = st.offBed || (up && cf !== 0 && spd < DOWN_SPD);   // or down and still
      // Owner's TX16S flights 2026-12-18: a switch flipped as the quad drops onto the bed lands either side of the
      // first contact (20-240 ms before it on 2 of 4). Off over a slide, then on its bed within OFF_PEND_S: the same.
      st.offPend = !st.offBed && up && !FAILED_OFF[st.disarmBy] && rampTop != null && py - rampTop <= SLIDE_OVER_M ? t : null;
    }
    if (st.offPend != null && !s.armed) {
      const up = 1 - 2 * ((s.qx || 0) ** 2 + (s.qy || 0) ** 2) >= DOWN_UP_Z;
      if ((cf & 4) && rampG >= 0 && up) { st.offBed = true; st.offDown = true; st.offPend = null; }
      else if (t - st.offPend > OFF_PEND_S) st.offPend = null;
    }
    if (st.disarmAt != null && t - st.disarmAt >= DISARM_WAIT_S && st.offPend == null) {
      const by = st.disarmBy || '';
      st.disarmAt = null;
      if (FAILED_OFF[by]) flowReset(t, by);
      else if (!perch.settling() && t - perch.lastPerch() > PERCH_DISARM_GRACE_S && by !== 'easy-landed' && !st.offDown) flowReset(t, 'disarm ' + (by || 'button'));
    }
    if (s.armed) { st.disarmBy = ''; st.disarmAt = null; st.offBed = false; st.offDown = false; st.offPend = null; }
    if (s.armed && !st.wasArmed && st.ride) st.ride.armAt = t;   // re-armed on the ride (o.acro: on the bed or not)
    st.wasArmed = !!s.armed;
    const armed = !!s.armed;
    // Disarmed on the bed it came down on armed, whoever did it (Easy's landing, the ARM tap, a radio's switch): still its ride.
    const armedish = armed || st.disarmBy === 'easy-landed' || (st.offBed && !FAILED_OFF[st.disarmBy]);

    if (!o.acro) {
    // ---- Thread
    let pv = d.angPassed;
    // The tube (ruled 2026-12-17, never nothing): its gap volumes fill only part of its height (0.15-0.7 m over the
    // bed), so a pass near the roof or on the bed crossed none. Inside the tube (over its bed, under its roof), each
    // volume the quad is in on x/z is crossed once a transit, whatever the height.
    if (!pv && tubeVol && tubeVol.length) {
      let inTube = false;
      for (const q of tubeVol) {
        if (px < q.x0 || px > q.x1 || pz < q.z0 || pz > q.z1 || py < q.bed - 0.05 || py > q.roof) continue;
        inTube = true;
        if (!st.tubeX.has(q.gap.name)) { st.tubeX.add(q.gap.name); pv = q.gap; }
        break;
      }
      if (inTube) st.tubeXt = t;
      else if (st.tubeX.size && t - st.tubeXt > 1.0) st.tubeX.clear();
    } else if (pv && tubeOf && tubeOf[pv.name] != null) { st.tubeX.add(pv.name); st.tubeXt = t; }
    if (pv && armed && spd >= THREAD_MIN_SPD) {
      const fam = family(pv.name);
      const ch = chain[pv.name] || pv.name;
      const p = st.pend;
      if (p && p.fam === fam && t - p.last <= THREAD_MERGE_S && p.chains.has(ch)) { if (!p.names.includes(pv.name)) p.names.push(pv.name); p.last = t; }
      else {
        if (p) finishThread(p, t, running);
        const ex = [(pv.max.x - pv.min.x) / ws, (pv.max.y - pv.min.y) / ws, (pv.max.z - pv.min.z) / ws];
        const ax = 'xyz'.indexOf(pv.axis);
        const side = Math.min(...ex.filter((_, k) => k !== ax));
        st.pend = { fam, names: [pv.name], chains: new Set([ch]), first: t, last: t, side, pos };
      }
    }
    if (st.pend && t - st.pend.last > THREAD_MERGE_S) { finishThread(st.pend, t, running); st.pend = null; }

    // ---- Under
    let over = -1;
    const nearVol = o.nearAuthored ? o.nearAuthored(s.gaps, s.wx, s.wy, s.wz, UNDER_NEAR_VOL_M * ws) : 0;
    if (armed && !inVol && !nearVol && t - st.lastRamp > UNDER_RAMP_QUIET_S) {
      for (let i = 0; i < B.length; i++) {
        if (never[i] || slab[i]) continue;   // F2: a tree canopy is never an Under object; M3: nor a slab
        const b = B[i];
        if (!(px >= b[0] && px <= b[3] && pz >= b[2] && pz <= b[5])) continue;
        const gap = b[1] - py;
        const squeeze = b[1] - (py - (s.clearance != null ? Math.max(0, s.clearance) : py));
        if (gap > UNDER_MIN_GAP && gap <= UNDER_MAX_ABOVE && squeeze <= UNDER_MAX_GAP) { over = bgrp[i]; break; }
      }
    }
    const lastBox = st.boxT.length ? st.boxT[st.boxT.length - 1] : -1e9;
    if (over >= 0 && spd >= UNDER_MIN_SPD && t - lastBox > UNDER_BOX_QUIET_S) {
      if (!st.under || st.under.g !== over) { if (st.under) finishUnder(st.under, t, running); st.under = { g: over, x: px, z: pz, len: 0, off: 0, pos, t0: t }; }
      else { st.under.len += Math.hypot(px - st.under.x, pz - st.under.z); st.under.x = px; st.under.z = pz; st.under.off = 0; }
    } else if (st.under) {
      st.under.off += c.dt;
      if (st.under.off > UNDER_OFF_S) { const u = st.under; st.under = null; finishUnder(u, t, running); }
    }

    // ---- Skim (held to the end of the close stretch)
    if (st.skimCd > 0) st.skimCd -= c.dt;
    let nearM = d.clr ? d.clr.near / ws : 50, nearI = d.clr ? d.clr.nearI : -1;
    if (nearI >= 0 && slabFace(nearI, py)) {
      // M3 / M4: a slab's underside or top is not a Skim face: the nearest box but those faces (scanClearance's distance).
      nearM = 50; nearI = -1;
      const C = s.colliders || [];
      for (let k = 0; k < C.length; k++) {
        const q = C[k];
        if (!q || !q.min || !q.max || slabFace(k, py)) continue;
        const dx = s.wx < q.min.x ? q.min.x - s.wx : (s.wx > q.max.x ? s.wx - q.max.x : 0);
        const dy = s.wy < q.min.y ? q.min.y - s.wy : (s.wy > q.max.y ? s.wy - q.max.y : 0);
        const dz = s.wz < q.min.z ? q.min.z - s.wz : (s.wz > q.max.z ? s.wz - q.max.z : 0);
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) / ws;
        if (dist < nearM) { nearM = dist; nearI = k; }
      }
    }
    const groundOk = s.clearance == null || s.clearance > SKIM_GROUND_M;
    const closeNow = armed && !inVol && !nearVol && nearM < SKIM_M && spd >= SKIM_SPD && groundOk && t - lastBox > UNDER_BOX_QUIET_S;
    // Over a slide that pays the descent: not the tube, whose roof is a surface like any other (2026-12-17: a pass
    // along it was refused 'over a slide' and paid nothing).
    // Over the tube's roof (not inside it) no Slide pays, so a close pass there pays; inside the tube, and just
    // after a ride, a close pass is the same pass as its Slide or gaps, as before.
    const overRoof = rampTop != null && roofed.has(rampG) && !underRoof && rampTop - lowTop > ROOFED_GAP_M;
    const overSlide = !overRoof && (rampTop != null || overG >= 0 || t - st.lastRamp <= SLIDE_LATCH_S);
    if (closeNow) { st.skimT += c.dt; st.skimOff = 0; if (!st.skimT0) st.skimT0 = t; if (overSlide) st.skimRamp = 1; }
    else if (st.skimT > 0 || st.skimT0) { st.skimOff += c.dt; if (st.skimOff > SKIM_GRACE_S) { st.skimT = 0; st.skimT0 = 0; st.skimRamp = 0; } }
    if (!st.skimHold && st.skimT >= SKIM_HOLD_S && st.skimCd <= 0) {
      st.skimCd = SKIM_CD_S;
      let face = o.proxFace ? o.proxFace(s.colliders, nearI, s.wx, s.wy, s.wz, ws) : 'n' + nearI;
      if (face && /^[xyz][+-]\d+$/.test(face) && B[nearI] && B[nearI][0] === B[nearI][0]) face = face.slice(0, 2) + skimRoot(face.slice(0, 2), nearI);   // M2
      st.skimHold = { key: face || ('box' + nearI), obj: bgrp[nearI] != null ? bgrp[nearI] : -1, nearI, t0: st.skimT0 || t, h0: t, pos, note: nearM.toFixed(2) + ' m @' + spd.toFixed(1), lastClose: t, ramp: !!st.skimRamp };
      st.skimT = 0;
    }
    if (st.skimHold) {
      if (closeNow) { st.skimHold.lastClose = t; st.skimHold.endPos = pos; if (overSlide) st.skimHold.ramp = true; }
      if (t - st.skimHold.lastClose > SKIM_TAIL_S || t - st.skimHold.h0 > SKIM_MAX_WAIT_S) { const h = st.skimHold; st.skimHold = null; finishSkim(h, t, running); }
    }
    }

    // ---- Slide (a ride on the bed, armed or disarmed on it, or flown down over it)
    if (overG >= 0) st.lastOver = t;
    const onRamp = t - st.lastRamp <= SLIDE_LATCH_S || t - (st.lastOver || -1e9) <= SLIDE_LATCH_S;
    const exitOk = armed && (s.clearance != null ? s.clearance : 1) > RIDE_EXIT_CLR && spd >= RIDE_EXIT_SPD;
    // The last ride's exit window (to SLIDE_LATCH_S + RIDE_EXIT_WIN_S after its last sample on the slide), or a new ride: it ends.
    if (st.rideEnd) {
      const e = st.rideEnd;
      if (!onRamp && exitOk && !e.r.outOk) { e.r.outOk = true; e.r.exit = { armed, clr: s.clearance != null ? s.clearance : 1, spd }; }
      // A contact being judged (st.hitC) holds the finish: a hard hit there voids the Slide.
      if (!st.hitC && (onRamp || e.r.outOk || t - e.lastOn >= SLIDE_LATCH_S + RIDE_EXIT_WIN_S - 1e-9)) { st.rideEnd = null; finishRide(e.r, t, running); }
    }
    if (st.acroHold) {
      if (!armed) st.acroHold.off = 1;
      if (!st.hitC && t - st.acroHold.t >= DISARM_HOLD_S - 1e-9) payAcroHold(t);
    }
    if (onRamp) {
      const g = overG >= 0 ? overG : ((cf & 4) && rampG >= 0 ? rampG : -1);
      if (!st.ride) st.ride = { g, x0: px, z0: pz, x: px, z: pz, net: 0, armedT: 0, allT: 0, bedT: 0, easyT: 0, offT: 0, offBedT: 0, dBedT: 0, dBedM: 0, curT: 0, curM: 0, lastBed: (cf & 4) ? t : -1e9, armAt: null, failed: '', pos, top0: rampTop, topMin: rampTop, t0: t };
      else {
        const r = st.ride;
        if (r.g < 0 && g >= 0) r.g = g;
        const stepM = Math.hypot(px - r.x, pz - r.z);
        if (cf & 4) r.lastBed = t;
        if (!armed && FAILED_OFF[st.disarmBy]) r.failed = st.disarmBy;
        if (!armed && armedish && (cf & 4)) { r.curT += c.dt; r.curM += stepM; }   // disarmed on the bed, moving along it
        if (armed) closeDisarm(r);   // re-armed: that disarm is judged on its own, never added to another
        r.x = px; r.z = pz; r.net = Math.max(r.net, Math.hypot(px - r.x0, pz - r.z0));
        r.allT += c.dt; if (armedish) r.armedT += c.dt; if (!armed && armedish) r.easyT += c.dt;
        if ((cf & 4) && armedish) r.bedT += c.dt;
        if (!armed && armedish && st.disarmBy !== 'easy-landed') { r.offT += c.dt; if (cf & 4) r.offBedT += c.dt; }
        if (rampTop != null && (r.top0 == null || g === rampG)) { if (r.top0 == null) r.top0 = rampTop; if (r.topMin == null || rampTop < r.topMin) r.topMin = rampTop; }
      }
    } else if (st.ride) {
      const r = st.ride; st.ride = null;
      closeDisarm(r);
      r.exit = { armed, clr: s.clearance != null ? s.clearance : 1, spd };
      if (exitOk && !st.hitC) { r.outOk = true; finishRide(r, t, running); }
      else st.rideEnd = { r, lastOn: Math.max(st.lastRamp, st.lastOver || -1e9) };
    }

    if (o.acro) return;
    tubeStep(px, py, pz, cf, rampG, t);

    // ---- Perch (createPerch above: settled contact on a pad, any throttle)
    if (o.perchOn !== false) perch.step(Object.assign({}, c, { sample: Object.assign({}, s, { contactFlags: cf }) }), B, tags, (k, key, base, tt, p, note) => pay(k, key, base, tt, p, note), refuse, () => st.lastCrash, repeat);

    // ---- Orbit (winds 360 beside one object; held on, then priced on the tightest 360 of the sweep)
    if (st.orbCd > 0) st.orbCd -= c.dt;
    if (st.orbHold && !armed) closeOrbit(t, running);
    if (armed && orbC) {
      st.orbTick = (st.orbTick || 0) + c.dt;
      if (st.orbTick >= ORBIT_TICK_S) {
        st.orbTick = 0;
        const seen = new Set();
        for (const i of orbC) {
          const b = B[i];
          const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
          const r = Math.hypot(px - cx, pz - cz);
          if (r > ORBIT_MAX_R || py < b[1] - ORBIT_BAND_M || py > b[4] + ORBIT_BAND_M) continue;
          seen.add(i);
          const a = Math.atan2(pz - cz, px - cx);
          let e = st.orb.get(i);
          if (!e) { e = { acc: 0, prev: a, hist: [] }; st.orb.set(i, e); }
          let da = a - e.prev; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
          e.acc += da; e.prev = a; e.hist.push([t, e.acc, r, spd, py <= b[4] ? 1 : 0, pos]);
          if (!st.orbHold || st.orbHold.i !== i) while (e.hist.length && e.hist[0][0] < t - ORBIT_WIN_S) e.hist.shift();   // a held sweep keeps its start
          let lo = Infinity, hi = -Infinity, k0 = -1;
          for (let k = 0; k < e.hist.length; k++) { const h = e.hist[k]; if (h[1] < lo) lo = h[1]; if (h[1] > hi) hi = h[1]; }
          e.wound = hi - lo; e.t = t;
          const oh = st.orbHold;
          if (oh) {
            // One track held at a time: it closes ORBIT_HOLD_EXTRA past its 360, ORBIT_HOLD_S after it, or on a stall.
            if (oh.i !== i) continue;
            const sw = (e.acc - oh.from) * oh.dir;
            if (sw > oh.sw + ORBIT_HOLD_STEP) { oh.sw = sw; oh.tSw = t; }
            if (sw >= 2 * Math.PI + ORBIT_HOLD_EXTRA || t - oh.t >= ORBIT_HOLD_S || t - oh.tSw >= ORBIT_HOLD_STALL_S) { closeOrbit(t, running); break; }
            continue;
          }
          if (Math.abs(e.acc - lo) >= 2 * Math.PI || Math.abs(e.acc - hi) >= 2 * Math.PI) {
            const from = Math.abs(e.acc - lo) >= 2 * Math.PI ? lo : hi;
            for (let k = 0; k < e.hist.length; k++) if (e.hist[k][1] === from) { k0 = k; break; }
            const seg = e.hist.slice(k0);
            const ms = seg.reduce((q, h) => q + h[3], 0) / seg.length;
            if (ms >= ORBIT_MIN_SPD && st.orbCd <= 0 && running) st.orbHold = { i, from, dir: e.acc >= from ? 1 : -1, t, indoor: !!c.indoor, sw: Math.abs(e.acc - from), tSw: t };
          }
        }
        if (st.orbHold && !seen.has(st.orbHold.i)) closeOrbit(t, running);
        for (const k of [...st.orb.keys()]) if (!seen.has(k)) st.orb.delete(k);
      }
    }
  }
  // A held orbit track: its sweep runs from the extreme its 360 was counted from to now; the lap priced is the
  // sweep's tightest 360 (least mean radius; the later on a tie), so an approach or exit arc is not in the price.
  function closeOrbit(t, running) {
    const oh = st.orbHold; st.orbHold = null;
    const e = st.orb.get(oh.i), H = e ? e.hist : [];
    if (!running || !H.length) return;
    const i = oh.i, b = B[i];
    const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
    let k0 = 0;
    for (let k = 1; k < H.length; k++) if ((H[k][1] - H[k0][1]) * oh.dir < 0) k0 = k;
    let best = null;
    for (let j = k0; j < H.length; j++) {
      let sr = 0;
      for (let m = j; m < H.length; m++) {
        sr += H[m][2];
        if ((H[m][1] - H[j][1]) * oh.dir >= 2 * Math.PI) { const mr = sr / (m - j + 1); if (!best || mr <= best.mr) best = { j, m, mr }; break; }
      }
    }
    const seg = best ? H.slice(best.j, best.m + 1) : H.slice(k0);
    const mr = seg.reduce((q, h) => q + h[2], 0) / seg.length;
    const ms = seg.reduce((q, h) => q + h[3], 0) / seg.length;
    const below = seg.reduce((q, h) => q + h[4], 0) / seg.length;
    const w = Math.max(b[3] - b[0], b[5] - b[2]);
    const key = 'obj' + i + '@' + cx.toFixed(1) + ',' + cz.toFixed(1);
    st.orbCd = ORBIT_CD_S;
    for (const v of st.orb.values()) { v.hist.length = 0; v.acc = 0; }
    if (mr < w / 2 + ORBIT_CLEAR_M) return refuse('orbit', key, t, 'over the top, not round it (R ' + mr.toFixed(2) + ' m)');
    if (below < ORBIT_BELOW_FRAC) return refuse('orbit', key, t, 'above the top (' + Math.round(below * 100) + '% beside it)');
    const pole = w <= ORBIT_POLE_W && mr <= ORBIT_POLE_R;
    if (st.orbPaid.some((q) => Math.hypot(q[0] - cx, q[1] - cz) <= ORBIT_PLACE_M)) return repeat('orbit', key, t, 'same place again', pole ? { pole: 1 } : null);
    st.orbPaid.push([cx, cz]);
    const dec = ORBIT_DECAY[st.orbN++] || 0;
    let wk = 1; for (const [lim, k] of ORBIT_WIDE) if (mr <= lim) { wk = k; break; }
    const base = (oh.indoor ? ORBIT_PTS_IN : ORBIT_PTS) * wk * (pole ? ORBIT_POLE_MUL : 1) * dec;
    st.orbPaidAt.push({ g: bgrp[i], t });
    // The pass is the lap's own: its span and its end point (one pass, two elements: SAME_OBJ_S / SAME_OBJ_M).
    const end = seg[seg.length - 1];
    if (st.orbPaidN >= ANGLE_ORBIT_PAID_MAX) repeat('orbit', key, t, 'orbit cap (' + ANGLE_ORBIT_PAID_MAX + ' paid a run)', pole ? { pole: 1 } : null);
    else if (dec) {
      const row = payPass('orbit', key, base, t, 'R ' + mr.toFixed(2) + ' m @' + ms.toFixed(1) + (pole ? ' POLE' : '') + ' in ' + (end[0] - seg[0][0]).toFixed(1) + ' s', bgrp[i], seg[0][0], [end[5]], pole ? { pole: 1 } : null, end[0]);
      if (row && row.pts > 0) st.orbPaidN++;
    } else repeat('orbit', key, t, 'orbits spent', pole ? { pole: 1 } : null);
  }
  // Run end (finishRun, before its bank): what is still open pays now.
  function flush(t) {
    decideHit();
    if (st.pend) { finishThread(st.pend, t, true); st.pend = null; }
    if (st.under) { const u = st.under; st.under = null; finishUnder(u, t, true); }
    if (st.skimHold) { const h = st.skimHold; st.skimHold = null; finishSkim(h, t, true); }
    if (st.rideEnd) { const e = st.rideEnd; st.rideEnd = null; finishRide(e.r, t, true); }
    if (st.ride) { const r = st.ride; st.ride = null; finishRide(r, t, true); }
    if (st.acroHold) payAcroHold(t);
    resolveTube(t);
    if (st.orbHold) closeOrbit(t, true);
  }
  // The map's one-time work (prep: the colliders' groups, slabs, gap passes; the perch pads; the Skim surfaces),
  // before a run's first step, so it is not done inside one. step still rebuilds if the colliders change.
  function warm(cols, gaps, mapId, ws) {
    prep(cols, ws || 3.5, gaps, mapId);
    if (o.perchOn !== false) perch.warm(B, tags, mapId);
    for (const side of ['x-', 'x+', 'y-', 'y+', 'z-', 'z+']) if (!skimSurf[side] && B.length) skimRoot(side, 0);
  }
  return {
    step, reset, flush, warm, log: () => log.slice(), total: () => st.total,
    // The flow chain as it stands (the HUD's FLOW ×n): createShaper's flow, read only.
    flow: (t) => shaper.flow(t),
    // Tests: how many times the colliders and the pads were built; the perch pads.
    builds: () => builds + perch.builds(), pads: () => perch.pads(),
    off() { st.on = false; },
    neverCount: () => st.neverN || 0,
    slabCount: () => st.slabN || 0,
    noteCrash(t) { st.lastCrash = t; flowReset(t, 'crash'); },
    noteDisarm(by) { st.disarmBy = by || ''; },
    // An old trick paid on an Angle run (got > 0: Yaw Spin, Cradle or Dive): a flow link.
    noteTrick(t, id) { emit({ t: +t.toFixed(2), kind: 'link', what: id, key: id, note: 'old trick' }); },
  };
}

// ---------------- What the page hands in, and the pops ----------------
// F2's never-Under boxes of a map, in metres, from the map's own box list
// (lists: { playground: PLAYGROUND.boxes, house: HOUSE_YARD.boxes }, boxes
// { min: [x, y, z], max: [x, y, z] } in metres), as UNDER_NEVER picks them.
export function underNeverBoxes(mapId, lists) {
  const f = UNDER_NEVER[mapId], L = lists && lists[mapId];
  return f && L ? L.filter(f).map((b) => [b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2]]) : [];
}

// The pop on a pay: NAME +POINTS, the points the row paid (a slide's upgrade
// pays, and pops, the difference). The flow multiplier is in the row's points;
// the HUD shows it beside the pop (#trickMul), never as its own pay.
export const ANGLE_POP_NAMES = Object.freeze({
  thread: 'GAP', under: 'UNDER', skim: 'CLOSE PASS', perch: 'PERCH', orbit: 'ORBIT',
});
export const ANGLE_THREAD_POPS = Object.freeze(['GAP', 'DOUBLE GAP', 'TRIPLE GAP']);   // 1, 2, 3+ volumes in the pass
export const ANGLE_SLIDE_POPS = Object.freeze({ sit: 'SLIDE SIT', fly: 'SLIDE DOWN', ride: 'SLIDE RIDE', disarm: 'SLIDE DISARM' });
export const ANGLE_POLE_ORBIT_POP = 'POLE ORBIT';
// The old tricks still paid on Angle (ANGLE_OLD_PAY), by the name they pop.
export const ANGLE_OLD_POPS = Object.freeze({ yawspin: 'YAW SPIN', cradle: 'CRADLE', dive: 'DIVE' });
export const ANGLE_SPIN_AGAIN_POP = 'SPIN AGAIN +0';   // F1: a Yaw Spin past the limit
export const ANGLE_AGAIN = ' AGAIN +0';               // any element this run already paid, or past its cap: NAME AGAIN +0
export function angleRowName(row) {
  if (!row) return '';
  if (row.kind === 'thread') return ANGLE_THREAD_POPS[Math.min(2, Math.max(1, row.vols || 1) - 1)];
  if (row.kind === 'slide') return ANGLE_SLIDE_POPS[row.sub] || 'SLIDE';
  if (row.kind === 'orbit' && row.pole) return ANGLE_POLE_ORBIT_POP;
  return ANGLE_POP_NAMES[row.kind] || String(row.kind || '').toUpperCase();
}
// In free flight the name alone: no points without a run.
export function angleOldName(id) { return ANGLE_OLD_POPS[id] || String(id).toUpperCase(); }
export function angleRowPop(row) { return angleRowName(row) + ' +' + Math.round((row && row.pts) || 0); }
export function angleAgainPop(row) { return angleRowName(row) + ANGLE_AGAIN; }
export function angleOldPop(id, pts) { return angleOldName(id) + ' +' + Math.round(pts || 0); }
