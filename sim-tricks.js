// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// QuadMath sim — freestyle trick score + combo.
// Maneuver classifier: one rotation segment → exactly one label (most specific
// wins). The Cradle is not a segment's label: it is a path event, two passes
// round a post (CRADLE), called at the second. Trick definitions and point values based on Tyrantt's Pro Whooper
// tricktionary (prowhooper.com) — paraphrased, nothing copied. Nothing here is
// copied from WebFPV (GPL).
// Style is Neon Current (docs/sim-art-direction.md): magenta / cyan / ember.
// Definitions + decision boundaries: docs/sim-tricks.md.
// New localStorage key only: quadmathSimTricks. Do not write old ryfly* keys.
// Its one sim-*.js import is sim-angle-line.js (the Angle line, which imports
// nothing). Do not change flight physics.
import {
  createAngleLine, ANGLE_CORE, ANGLE_OLD_PAY, ANGLE_YAWSPIN_PER_RUN, ANGLE_DT_FALLBACK, ANGLE_SPIN_AGAIN_POP,
  angleRowPop, angleRowName, angleOldPop, angleOldName, angleAgainPop, underNeverBoxes,
} from './sim-angle-line.js?v=4a77571e1374';

export const TRICKS_KEY = 'quadmathSimTricks';
// 2 (2026-11-14): a gap no longer scores. Bests saved under an older version
// counted the Gap trick, so normalizeStore drops them; the HUD and debug
// settings stay.
// 3 (2026-11-18): an upright orbit scored as a 500-point Trippy; bests saved
// before are dropped the same way.
// 4 (2026-11-20): the Cradle scored on a segment's pitch with no post (a
// nose-down flip, a dive's pull-out), 150 points each; it is now two passes
// round a post (CRADLE). Bests saved before are dropped the same way.
// 5 (2026-11-24): the Barani, Powerloop and Maverick round an object.
// 6 (2026-12): the freestyle run's rules (RUN_S): a Powerloop chain's loops
// count as repeats, Proximity pays once a surface, a Yaw Spin is a full
// turn, back to back only inside a combo, an Orbit or Trippy round an
// object. Bests saved before are dropped the same way. The run bests (runs)
// go with them; a medal earned (medals) is never dropped.
export const STORE_VER = 6;
export const COMBO_WINDOW_S = 2.8;
// A pop's time on the HUD, and its time while another waits behind it (the
// Angle line's queue, pushPop).
export const POP_S = 1.05;
export const POP_QUEUED_S = 0.55;
export const MUL_CAP = 6;
export const LOCKOUT_S = 0.45;
// Acro (det.acro): after a call the next maneuver may begin this soon once
// the turning has stopped (RATE_END); while it goes on (a Cradle's closing
// push, a spin that touched the floor) LOCKOUT_S holds, so what is left of
// one trick does not open the next.
export const LOCKOUT_ACRO_S = 0.15;
// Acro: a finished trick waits for a loop half flown (loopHolds). While the
// loop has not got over its object it waits HOLD_ACRO_S at the most, once the
// quad is over HOLD_AWAY_M (level) from where it went under; then the trick is
// called and the loop is given up. Once over the object the loop has its time.
export const HOLD_ACRO_S = 1.5;
export const HOLD_AWAY_M = 4;
export const RATE_START = 0.95;
export const RATE_END = 0.55;
export const SETTLE_S = 0.16;
export const SETTLE_INV_S = 0.42;
export const MANEUVER_MAX_S = 4.5;
// A sustained rotation is not cut at MANEUVER_MAX_S: a turn about the vertical
// at Trippy's rate (a Trippy, a Yaw Spin) or a loop's pitch (a run of
// Powerloops) runs on while it keeps turning that way at SUSTAIN_HOLD of its
// rate over the last SUSTAIN_LOOK_S, up to MANEUVER_SUSTAIN_S.
export const MANEUVER_SUSTAIN_S = 10;
export const SUSTAIN_LOOK_S = 0.5;
export const SUSTAIN_HOLD = 0.8;
export const REC_CAP = 240;
export const REC_STRIDE = 12;
export const REC_KEYS = Object.freeze([
  't', 'ox', 'oy', 'oz', 'qx', 'qy', 'qz', 'qw', 'sr', 'sp', 'sy', 'thr',
]);
export const DEAD = 1.15;
// Rotation first (docs/sim-tricks.md "Flip, Roll, Powerloop"): a Flip is
// >= 300 degrees of pitch inside any FLIP_WIN_S window of the segment, a Roll
// >= 300 degrees of roll inside any ROLL_WIN_S window at a mean rate of at
// least 250 deg/s. The page samples the detector on the sim clock, every
// SAMPLE_S of sim time (sim.html onTrickSample), not per rendered frame.
export const SAMPLE_S = 0.004;
export const FLIP_WIN_S = 1.2;
export const ROLL_WIN_S = 1.5;
// A slow or stalled Flip (Acro only, d.acro; the owner's rulings of
// 2026-12-23): too slow for FLIP_WIN_S, it is a Flip when no trick stands
// ahead of it. >= 300 degrees of pitch one way (never back by more than
// `back`) inside winS, upside down for invMaxS of it at the most (the stall's
// cap: a half flip, a long inverted flight and a second half are not a Flip),
// the roll and the yaw each within `side` throughout (a roll or a yaw spin in
// the stall is not a stalled flip). The owner's own flips: upside down
// 0.65-1.08 s, 300 degrees in 0.82-1.97 s, roll within 31 degrees; the ones
// with a roll or a yaw spin inside turned 188-330.
export const SLOW_FLIP = Object.freeze({ winS: 2.5, invMaxS: 1.2, side: 1.047, back: 0.524 });
// The Matty on Acro (mattyStep): a front flip over an object, then back under
// that same object flying backwards, however slowly. deg: the forward turn from
// its start (the lowest, within slack) to the pass back under; the start is
// lead or less before the quad was last over the object, and the turn is under way (begun) late or less after.
// maxS: from last over the object to back under it. The owner's own fourteen
// (2026-12-23) took 0.7-1.9 s. side: the roll and the yaw in it, each at most.
// reach: its underside above the quad at the pass, at most (m). up: up-Z at
// the pass, at least: tilted 70 degrees or less (the owner's at 60.07 degrees
// was a Matty: Playground, 37.8 s of the third flights). fwd: a finished Front Flip waits for the pass unless it
// flies forward faster than this (m/s).
export const MATTY = Object.freeze({
  lo: 4.363, hi: 7.854, lead: 1.5, begun: 0.785, late: 0.5, slack: 0.175, maxS: 3, side: 1.047, reach: 6, up: 0.342, fwd: 0.5,
});
// The Matty's kin on Acro (wayStep): each its own shape, then a Matty's way out
// (mattyExit) backwards at outMs or more. Called stillS after the pass, still
// right side up (MATTY.up): a crash just after it is none, nor is a touch
// within touchS of it.
export const WAY = Object.freeze({ outMs: 1.5, stillS: 0.2, touchS: 0.05 });
// The Anti Matty (antiShape): a back flip over an object (MATTY's turn, lead,
// late and side, backwards), then back under it. over, overHi: how far it leaned
// back past level since it was upside down, at least and at most. maxS: from
// last over it to back under. The owner's five (2026-12-28) leaned back 29-43
// degrees at the most and 22-35 at the pass, 1.4-2.2 s after; the three of
// 2026-12-23 at the Depot 35-45 and 33-38, 1.9-3.1 s after. In runs they lean
// further than in reps: 35, 52 and 59 (Playground, 2026-12-29).
export const ANTI = Object.freeze({ over: 0.262, overHi: 1.134, maxS: 3.5 });
// The Power Matty (powerShape): a Matty with one more whole front flip in it: over
// the object as the first begins (MATTY's lead, late and side), lo to hi forwards in all, then
// back under it. A rest between the two flips, right side up and turning under rate
// for restS, ends the first: a Front Flip, then a Matty. The owner's five
// (2026-12-28) had turned 631-678 degrees at the pass, 0.9-2.3 s after they were last over it,
// and never turned slower than 180 a second between the flips.
export const POWER = Object.freeze({ lo: 9.599, hi: 14.137, rate: 1.047, restS: 0.1 });
// A whole roll flown nose down on Acro (diveRoll): from right side up (up) pitched
// forward in to inHi, then rolled lo to hi one way with the nose nose or more
// down (its height) and the pitch held within held. part: a roll this far on may
// still be one, and what its turning is called waits. leadS: from the start of
// the pitch to the roll; lateS: from the nose down to now; each at most.
export const DIVE_ROLL = Object.freeze({ nose: -0.5, in: 0.785, inHi: 2.793, lo: 5.5, hi: 7.854, part: 4.712, held: 0.524, up: 0.7, leadS: 1.5, lateS: 2, maxS: 3.5 });
// The Matty Twister (twistShape): a Matty with a whole roll inside its front
// flip: over the object the nose goes down (DIVE_ROLL), a whole roll there, and the
// flip goes on forwards, lo to hi in all, and back under the object. side: the
// yaw in it, and the roll after it, each at most. straight: how much of its
// speed back under is backwards, at least (its cosine): one that comes round crooked
// leaves sideways. A roll flown level before the flip is a Roll, then a Matty.
// The owner's five (2026-12-28) had pitched 60-116 degrees when the roll began, and left
// at 0.98 or more; four bad ones that came round to an object at 0.66-0.77. nose:
// in runs he rolls with it higher (28 degrees down, twice, 2026-12-29): so high is
// one too, but asked only where DIVE_ROLL's own finds none. (Asked first, it takes a
// bank on the way up for the roll's start, and loses one of the five.)
export const TWIST = Object.freeze({ nose: -0.42, lo: 4.014, hi: 7.33, side: 1.047, straight: 0.87, maxS: 3 });
// The Forani (foraniShape): a front flip with half a yaw spin in it while upside
// down, and out backwards under a freestanding object (mattyExit, free: the owner's five never flew over
// it first, and went on the way they came). From right side up (up), in or more forwards to
// upside down, there invS at most and as deep as deep, yaw to yawHi one way
// (slack back at most), and forwards round, lo to hi in all. side: the roll, and the yaw once it is
// over, each at most. lateS: from upside down to the pass. The five (2026-12-28) yawed 192-219
// degrees, had turned 297-324 at the pass, and took 0.4-0.9 s to it. In runs he
// yaws further and starts with the nose lower (2026-12-29: 267 degrees, from 49 of
// tilt, and 261 in a try before one of the five): up to 290, from 53. A Ham Spin is
// called from 300 about the vertical, less than that on the yaw axis when flown
// leaning (263 at least, scripted): check yawHi again when there are reps of it. A flip
// done, then a slow drift back under something (2.3 s), is a Front Flip.
export const FORANI = Object.freeze({ up: 0.6, in: 0.698, invS: 2, deep: -0.8, yaw: 2.618, yawHi: 5.061, slack: 0.349, lo: 4.014, hi: 7.33, side: 1.047, leadS: 1, lateS: 1.5 });
// The Eject Roll on Acro (ejectStep): up climb or more in front of an object
// (beside m or less from it, on its level), nose over at the top (nose: its
// height through the roll), a whole roll in the dive (DIVE_ROLL), then pulled back up out of it, back
// or more, to right side up (up), outS or less after the roll, with nothing
// touched, and flown on (WAY.stillS). The owner's five (2026-12-28) climbed 5.3-7.6 m, pitched 103-138
// degrees over, rolled 350-381 with the nose 62 or more down, and pulled back
// 68-120; one that hit the floor in the pull-out never came past up-Z 0.67.
export const EJECT = Object.freeze({ climb: 3, climbS: 2, beside: 2, nose: -0.82, back: 0.698, up: 0.85, outS: 1.5 });
// The Jump Rope on Acro (ropeStep): up one side of an object and down the
// other, side on to it. yaw to yawHi of yaw in the yawS before, then over it at sideMs
// or more sideways (fwd: along the nose, as a share of that, at most), leaned
// lean or more the way it goes as it comes over, from drop or more under its
// top; then leaned as far the other way, and drop under the top again beyond
// it, maxS after at most. Never upside down (up-Z up or more), with turn or less of
// pitch and of yaw from the top on. The owner's five (2026-12-28) yawed 79-100
// degrees, went over at 5.3-6.0 m/s leaned 40-73 degrees and came to 30-76 the other
// way; the bad ones yawed 11-61, or came over flat, or upside down.
export const ROPE = Object.freeze({ yaw: 1.222, yawHi: 2.356, yawS: 2.5, sideMs: 3, fwd: 0.35, lean: 0.349, drop: 0.3, climbS: 1.5, up: 0.1, turn: 0.785, maxS: 1.6, backS: 0.08 });
// The Double Dutch on Acro (dutchStep): a Jump Rope (ROPE's yaw, climb, drop and
// turn) with a whole roll at its top. Leaned lean or more towards the object on the way up, then
// rolled the other way, lo to hi in one go (back: turned back at most), begun leadS or
// less before it is over the object or lateS after, over it at sideMs or more
// sideways (fwd: along the nose, as a share of that), and down beyond all of it, leaned over or
// more the other way, maxS after at most. A rest in the roll (POWER's) before it is level again
// ends it, and so does a lean that rolls on round (ropeBack): a Roll, and what follows is another trick. part: a roll this far on may still be one. Called once
// it has stopped falling, or fallS after it is under the top, with nothing touched. The owner's
// five (2026-12-28) leaned 26-64 degrees, rolled 437-512 and came to 21-80 the other way; five bad ones hit
// the floor 0.31-0.58 s after coming down past the top, one came back over the object.
export const DUTCH = Object.freeze({ lean: 0.349, lo: 7.33, hi: 9.6, part: 5.236, back: 0.349, over: 0.262, leadS: 1, lateS: 0.3, sideMs: 1.2, fwd: 0.6, maxS: 2, fallS: 1 });
// The Half Matty on Acro (halfMattyRoll; the owner's correction of 2026-12-23,
// from four flown that day): right side up (up), half a roll to upside down, roll (from where the
// roll began: the end of a longer roll is not one), then half a flip forwards,
// pitch, at any speed, and out backwards under a freestanding object
// (mattyExit, FREE), as a Matty's pass (MATTY up, reach). cross: the pitch in the roll; side: the roll and the yaw
// after it, each at most. maxS: from the roll's start to the pass. The four
// rolled 158-196 degrees and had pitched 137-205 forwards at the pass.
export const HALF_MATTY = Object.freeze({
  rollLo: 2.356, rollHi: 3.927, lo: 2.356, hi: 4.363, cross: 0.785, side: 1.047, maxS: 4, still: 1.5, up: 0.5,
});
// The 540 Half Matty on Acro: the same with a roll and a half before the flip,
// and out backwards at outMs or more in open air: no object is asked for. The
// owner's five (2026-12-23) rolled 513-539 degrees and left at 5-7 m/s; a bad one,
// tilted 50 degrees as it pushed, 591.
export const HALF_MATTY_540 = Object.freeze({
  rollLo: 8.2, rollHi: 9.95, lo: 1.745, hi: 4.363, cross: 0.785, side: 1.047, maxS: 4, still: 1.5, up: 0.5, outMs: 1.5,
});
// The Mavvy Roll on Acro (mavvyStep): a Maverick Loop with a full roll at its
// top. Nose first under an object, back over it the other way, a whole roll
// since (roll to rollHi, one way), then nose first under the same object again,
// the way it first went. pitch: the net pitch from pass to pass, at most: more
// is a loop. maxS: pass to pass; reach: the underside above the quad at a pass;
// up: up-Z at a pass; yaw: from end to end since the pass, at most (more is a
// lap round it); nose: the cosine of nose to path at a pass;
// away: a Roll waits to be one no farther off than this; past: how far it gets
// clear of the object, level, between over it and under it again, at least. The
// owner's five (2026-12-23) rolled 353-421 degrees, took 2.4-3.3 s and got 1.1 m or
// more past; a bad one that dropped short and flew level back took 3.9 s. An Eject
// Roll (Playground, 2026-12-29) drifted over the bar and fell back under it 0.1 m past.
export const MAVVY = Object.freeze({ roll: 5.76, rollHi: 9.42, pitch: 2.62, yaw: 1.047, nose: 0.7, away: 4, past: 0.5, maxS: 3.6, reach: 6, up: 0.342 });
// The Whiplash on Acro (whipStep): flown at an object nose first (inMs), whipped
// round it, and out backwards (outMs) right side up (up) with the nose back on
// it. All inside winS: past it within near, level with it, sweep of its bearing
// round it, roll (to rollHi, and past rollOn no longer rolling: more is a Roll) and turn the same way (yaw net, yawAll from end to end), the
// nose within eye of it at the end, dist or less away. The owner's five
// (2026-12-23) swept 110-215 degrees, rolled 117-276 and passed 0.5-1 m off it.
export const WHIP = Object.freeze({ winS: 1.6, inMs: 1.5, outMs: 1.5, up: 0.7, near: 1.2, sweep: 1.571, roll: 1.745, rollHi: 5.76, rollOn: 5.236, still: 3.491, yaw: 0.611, yawAll: 1.571, eye: 0.873, dist: 4 });
// A Segmented Flip or Roll on Acro (segTurn): one whole turn on one axis, held
// still part way round. deg: the turn, lo to hi, begun and ended right side up,
// never back by more than back, the other axis and the yaw each within side.
// The hold: holdS at the least upside down with all turning under rate, stillS
// of it under still, part or more of the turn before it and after it. How long
// it is held is free (maxS: the whole trick). The owner's ten reps of 2026-12-23
// were held 0.38-0.70 s under 90 degrees a second, and 0.15-0.64 s of that
// under 30.
export const SEG = Object.freeze({
  lo: 5.236, hi: 7.854, back: 0.524, side: 1.047, holdS: 0.36, rate: 1.571, stillS: 0.1, still: 0.524, up: 0.5, part: 0.785, maxS: 6, late: 0.6,
});
// A Stall Matty Rewind on Acro (rewindFrom, rewindStep): fly past an object, a
// front flip held still upside down beyond it (SEG, but holdS at the least), and
// back past the same object backwards: beside it or under it both times, never
// over its top. inM, backM: how near it passes, level,
// going in and coming back, at most. leadS: the pass in to the flip; maxS: the
// flip's end to the pass back; turnS: how long it may still fly on nose first
// before it comes back; backMs: its speed back past, at least (theirs 2.3-6.4). tall, reach: the object's top above the floor at
// least, its underside above the quad at most. A touch right side up (up) does not end it: one of
// the owner's five slid back under along the floor. The five (2026-12-23) passed 0-0.26 m in,
// 0-0.86 m back, 2.0 s after the flip at most, held 0.29-0.42 s.
export const REWIND = Object.freeze({ holdS: 0.2, inM: 0.6, backM: 1, leadS: 1.5, maxS: 2.5, turnS: 0.8, backMs: 1.5, tall: 0.5, reach: 3, up: 0.342, spin: 3.4 });
// A Flip Invert or Roll Invert on Acro (invertStep): turned upside down on one
// axis, held there, and turned back the way it came, to right side up. in: the
// turn over, lo to hi; back: how far from where it began it may end; side, yaw:
// the other axis and the yaw in it, each at most; up, deep: up-Z at its two ends,
// at least, and upside down, at most. invS upside down at the least, holdS of it
// under rate. maxS, late, lead: the time upside down, from there to the call, and
// from its start to there, at most. No object is asked for: none of the owner's ten reps
// (2026-12-24) was over one. They turned over 107-163 degrees, stayed over 0.59-0.82 s
// and ended within 31 degrees of where they began.
export const INVERT = Object.freeze({
  lo: 1.5, hi: 3.75, back: 0.873, side: 1.047, yaw: 0.785, up: 0.7, deep: -0.5, invS: 0.4, holdS: 0.2, rate: 1.571, maxS: 4, late: 0.6, lead: 0.6,
});
// The Inverted Uh-uh on Acro (invertStep): half a flip to upside down (lo to hi),
// invS there at the least and as deep as deep, and yawed one way, the other and back again
// while over: three swings or more in turn, each swing or more (slack: less than
// that back is no turn of its own; ham or more is a Ham Spin). Then out right side up, on round or back the way it
// came (end), rolling side at most. Called stillS after, if nothing was
// touched. The owner's five (2026-12-24) swung 69-124, 135-184 and 47-74 degrees,
// upside down 1.1-1.4 s; the third swing of three bad ones was 28, 34 and 34.
export const UHUH = Object.freeze({ lo: 1.745, hi: 3.75, deep: -0.7, invS: 0.7, swing: 0.698, ham: 5.236, slack: 0.14, swings: 3, side: 1.047, end: 0.873, stillS: 0.3 });
// The Knife Edge on Acro (knifeStep): rolled onto its side to go between two
// things and rolled back. Tilted from up-Z up to up-Z up again, maxS at most, with
// the roll back within back of where it was, pitch and yaw side at most, never
// past deep (that is a Roll Invert). In it, rolled 60 degrees or more (tilt, its cosine; one
// side edge above the other, not only the nose down) at
// spd or faster (m/s), it goes between two boxes gapM apart or less: the free
// width level and square to its path, at its own height, on one side and on the
// other within alongM of path. The owner's five (2026-12-24) were rolled 83-109 degrees in gaps
// of 0.24 m (the Depot's rack posts, four) and 0.60 m. One brushed a post: a touch
// that does not turn it is let pass. keep: the share of its speed it still has at the
// end, at least (theirs 0.8 or more; one a post knocked level had 0.3).
export const KNIFE = Object.freeze({ up: 0.7, tilt: 0.5, deep: -0.75, roll: 0.436, back: 0.873, side: 0.611, maxS: 1.2, gapM: 0.75, spd: 1, alongM: 0.4, keep: 0.6, edge: 0.7 });
// Each segment's history, one row of HIST_W per step, for the windows and
// the phase matcher: t, pitch, roll, the yaw about the vertical (vyaw,
// below), the horizontal position in metres (x, z), the altitude (m), up-Z,
// velocity·nose (NaN below 0.85 m/s), the velocity along physics x (m/s),
// the objects at hand (PH_OVER: one below, PH_UNDER: one above, PH_NEAR:
// one within 2 m), the
// authored gaps passed so far, the velocity along physics y, the heading
// (rad), the yaw about the body's up axis and the twist (rad, each summed
// from the segment's start; the twist below, TWIST_SPD). MANEUVER_SUSTAIN_S
// at 1 ms steps fits.
export const HIST_CAP = 10240;
export const HIST_W = 16;
// Beside each history row (BH_W per row): the nose (its x, y and up
// components, in the sample's own frame, as the velocity columns 9 and 12),
// then the yaw's own turn about the vertical while inverted so far (rad):
// each step's yaw times the body's up-Z, while up-Z is below HAM_UPZ, so a
// yaw made upright or with the nose near vertical, or a flip about a banked
// axis, turns nothing in it (the Barani's heading).
export const BH_W = 4;
// Powerloop: >= 300 degrees of pitch inside any LOOP_WIN_S window (a loop is
// slower than a flip). The loops are counted over the segment's whole turn
// of pitch the loop's way: two from LOOP_TWO (600 degrees), then one more for
// each further 360 (loopCount); each loop scores the Powerloop's points.
export const LOOP_WIN_S = 3.5;
export const LOOP_MIN = 5.236;
export const LOOP_TWO = 10.472;
// Trippy Spin: >= 360 degrees of turn about the vertical at >= 150 deg/s (so
// inside 2.4 s) while the path orbits a centre 0.3 m or more away, a full
// turn, at >= 1 m/s, and for TRIPPY_TAIL of the orbit or more the quad is
// tilted back round the centre (the tail toward it: the nose points away
// from it, within NOSE_SIDE of the vertical plane through it) or upside down
// (body up-Z < 0). That is the picture upside down in the goggles whatever
// the cam tilt; an upright orbit, the nose and camera on the centre, is an
// Orbit. The body may roll as it spins.
// The orbit centre within POLE_NEAR_M of a pole or post (a collider at most
// POLE_W_M across and at least POLE_H_M tall) earns TRIPPY_POLE_MUL points
// (an Orbit's too).
export const TRIPPY_WIN_S = 2.4;
export const TRIPPY_TAIL = 0.7;
export const NOSE_SIDE = 0.7;
// Orbit: >= 360 degrees about the vertical inside ORBIT_WIN_S at >= ORBIT_RATE
// (90 deg/s: a lap in 4.0 s, inside the 4.5 s segment cap) while the path
// orbits a centre as Trippy's does, measured over the whole orbit at
// TRIPPY_HOLD of ORBIT_RATE, upright: ORBIT_TAIL of it or less tilted back or
// inverted. One orbit cut at the cap into segments scores once.
export const ORBIT_WIN_S = 4.4;
export const ORBIT_RATE = 1.571;
export const ORBIT_TAIL = 0.3;
// The spin's rate (150 deg/s), and the share of it the spin keeps while the
// orbit is measured over all of it.
export const TRIPPY_RATE = 2.618;
export const TRIPPY_HOLD = 0.8;
// The Open Trippy (Acro only, finishManeuver): a Trippy Spin round no object
// (roundObject), which used to be called and pay nothing. Its path may wander
// more: OPEN_TURN of its turning one way, not 0.8 (the owner's five of 2026-12-24:
// 0.67-1.00, a bad one 0.29).
export const OPEN_TURN = 0.6;
// It pays once a spin, however long that is held, and whatever else that was called first
// (the owner's rulings: finishManeuver, createTricks spinUp). The spin
// ends when the turn about the vertical has been slower than rate that way, stopped or
// reversed, for s: in the owner's reps it dipped under that for 0.34 s at the most.
// On Acro only (spinStep).
export const SPIN_END = Object.freeze({ rate: Math.PI / 2, s: 0.5 });
// One called a Yaw Spin, an Orbit or a Ham Spin goes on at SPIN_SLOW or more (a Yaw Spin is
// one from 80 degrees a second), and ends as well when the turn stops for as long as a pause between two tricks.
export const SPIN_SLOW = 1.309;
export const POLE_W_M = 0.5;
export const POLE_H_M = 1.0;
export const POLE_NEAR_M = 0.5;
export const TRIPPY_POLE_MUL = 1.25;
// Barani: the loop gate's (LOOP). The yaw made upside down, its band's low
// end (120 degrees: the owner's read 125-197).
export const BARANI_HD_LO = 2.094;
// The segment's twist (logged only): each step's turn about the body axis
// nearest the flight path, roll when the nose is along it, yaw when the up
// axis is; slower than TWIST_SPD (m/s), whichever of the two turns faster.
export const TWIST_SPD = 3;
// Ham Spin (the inverted yaw spin): >= HAM_MIN of turn about the vertical
// counted only while inverted, up-Z below HAM_UPZ (tilted more than 120
// degrees). The half flips in and out turn little about the vertical and
// count only while past HAM_UPZ, so they are allowed and score no Flip.
export const HAM_UPZ = -0.5;
export const HAM_MIN = 5.236;
// The phase matcher (PHASE_SPECS, measureSpec): outside a trick's phases,
// pitch and roll each turn at most PH_SLOP (rad), and inside a phase the
// other one at most PH_CROSS. One segment of at most MANEUVER_MAX_S, scanned
// on at most PH_ROWS rows of its history.
export const PH_SLOP = 0.785;
export const PH_CROSS = 0.785;
export const PH_ROWS = 200;
export const PH_OVER = 1;
export const PH_UNDER = 2;
export const PH_NEAR = 4;
// Maverick (the loop gate's): back out through the authored gap it came in
// by (passed at most MAV_GAP_S before the loop began, the same gap passed
// again after it climbed over the object) earns MAV_GAP_MUL points.
export const MAV_GAP_S = 1.5;
export const MAV_GAP_MUL = 1.25;
// Compound tricks across segments: consecutive segments with pauses under
// MERGE_GAP_S between them, none scored, are scored as one too (mergeFeat).
export const MERGE_GAP_S = 0.8;
// The detector's altitude ring, for the climb before a maneuver (steps).
export const ALT_RING = 512;
// Gap passes. A gap is not a trick and scores nothing (Gap Hunt,
// sim-gap-hunt.js, is what answers flying one); the detector still tracks
// each pass for the phase matcher's "through", the Maverick's way back out
// and the chain, and a pass holds Proximity off for its step.
// Without an authored volume: both sides of the opening within GAP_SIDE_K
// frame widths of the path, passed through at least GAP_MIN_DEPTH_M.
// FRAME_W_M when the page does not say the quad's width.
export const GAP_SIDE_K = 2.5;
export const GAP_MIN_DEPTH_M = 0.1;
export const FRAME_W_M = 0.09;
// One authored gap's pass counts again (for Proximity's hold) only after this long.
export const GAP_REPEAT_S = 1.0;
// No generic gap within this of an authored one (its walls start there).
export const GAP_NEAR_M = 0.3;
// Below this speed (m/s) the path has no direction to sweep (Powerloop).
export const SWEEP_MIN_SPD = 0.8;
// The recorder keeps one sample per REC_DT_S of segment time.
export const REC_DT_S = 1 / 60;
export const STREAK_CAP = 2;
export const SLOPPY_MUL = 0.65;
export const BUMP_MUL = 0.5;
// Yaw Spin: 360 degrees of yaw, less 5 for the sampling (rad).
export const YAW_SPIN_MIN = 6.196;
// The freestyle run (the score board's): RUN_S of sim time from takeoff.
// Inside a run each trick pays at most three times (varietyMul: 100, 75,
// 50 %), counted from the run's start; a Powerloop chain's every loop counts
// as one; Proximity pays once a surface (a wall's face, whatever boxes make
// it); back to back halves a trick only inside one combo.
export const RUN_S = 60;
// At RUN_S a trick flown before it and still waiting for its call (a
// Powerloop for its next loop, a Maverick's wait, a trick held for a loop or
// a Cradle half flown) is called first: the run ends once none is waiting,
// or RUN_CLOSE_S after its time at the most (LOOP.maxS: a loop half flown).
export const RUN_CLOSE_S = 4;
// Proximity's surface: faces this close to one plane (m) and touching are
// one surface. Touching: within PROX_TOUCH_M (m) along the face (the City
// tunnel's voxel cells sit 3.8 cm apart; no face on the public maps is split
// by a crack under 10 cm).
export const PROX_FACE_M = 0.1;
export const PROX_TOUCH_M = 0.05;
// A run's medal lines per mode and map: [bronze, silver, gold] run scores.
// Angle flies the Angle line (sim-angle-line.js; owner rulings 2026-12-10):
// gaps, Under, close passes, slides, perches and orbits, and of the old
// tricks only the Yaw Spin (once a run), the Cradle and the Dive. Its lines
// (round 4, re-pooled on the fixed ledger in commit 625911c): bronze
// where a new phone pilot earns it about one run in four, silver just above
// every decent run, gold what a very good run reaches. Those are provisional, priced on scored
// routes, not flown runs. Acro's are from flown runs (2026-12-30): 14 all-out
// runs of one pilot, two or three a map, scored at ACRO_SCORE_VER 3; bronze,
// silver and gold are 25, 55 and 85 % of the best one on the map, to the
// nearest 50. They replaced lines set before the scorer knew most of its
// tricks, and some bronzes and silvers went up: once only. From here on an Acro
// line only gets easier (owner, 2026-12-30). A map with none has no medals yet.
// A medal earned is kept (recordMedal never lowers one).
export const MEDAL_LINES = Object.freeze({
  angle: Object.freeze({
    rig: Object.freeze([110, 400, 500]),
    house: Object.freeze([80, 425, 575]),
    depot: Object.freeze([80, 375, 450]),
    bando: Object.freeze([100, 475, 575]),
    playground: Object.freeze([130, 275, 400]),   // gold 400 ruled 2026-12-14
  }),
  acro: Object.freeze({
    rig: Object.freeze([700, 1550, 2350]),
    house: Object.freeze([450, 1000, 1550]),
    depot: Object.freeze([1100, 2400, 3700]),
    bando: Object.freeze([500, 1050, 1650]),
    playground: Object.freeze([750, 1650, 2550]),
  }),
});
export const MEDAL_NAMES = Object.freeze(['', 'BRONZE', 'SILVER', 'GOLD']);

export function medalLines(map, mode) {
  const m = MEDAL_LINES[mode === 'angle' ? 'angle' : 'acro'];
  return (m && Object.prototype.hasOwnProperty.call(m, map) && m[map]) || null;
}

// The medal a score earns (0 none, 1 bronze, 2 silver, 3 gold).
export function medalRank(map, mode, score) {
  const l = medalLines(map, mode);
  if (!l) return 0;
  let r = 0;
  for (let i = 0; i < 3; i++) if (score >= l[i]) r = i + 1;
  return r;
}

// The next medal past the one held (held: a medal earned before, kept), as
// { rank, at }, or null at gold or on a map with no lines.
export function nextMedal(map, mode, score, held) {
  const l = medalLines(map, mode);
  if (!l) return null;
  const have = Math.max(Math.floor(+held || 0), medalRank(map, mode, score));
  return have >= 3 ? null : { rank: have + 1, at: l[have] };
}

// A map's geometry, for its run board: FNV-1a over every box a trick reads
// (the gates left out), corners in hundredths of a scene unit, the boxes
// sorted, as 8 hex digits. A map edit gives its board a new key, and only
// that map's.
export function geoHash(colliders) {
  const rows = [];
  for (const c of colliders || []) {
    if (!c || !c.min || !c.max || c._tag === 'gate') continue;
    rows.push([c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z].map((v) => Math.round(v * 100)).join(','));
  }
  rows.sort();
  const s = rows.join(';');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// The Angle board's scoring version (runBoardKey: '.s' + SCORE_VER on the
// Angle key only). 1 (2026-12-10): the Angle line (sim-angle-line.js). An
// Angle best scored before it is on the old key, so Angle bests start empty;
// Acro bests and every medal are untouched.
export const SCORE_VER = 1;
// The Acro board's scoring version (runBoardKey: '.a' + ACRO_SCORE_VER on the
// Acro key only; ruling G, 2026-12-17). 1 (2026-12-18): SLIDE DISARM and SLIDE
// RIDE pay on an Acro run (sim-angle-line.js o.acro). An Acro best scored
// before it is on the old key (kept in the store, never shown), so Acro bests
// start empty; Angle bests and every medal are untouched. 2 (2026-12-23): the
// Acro trick rules (det.acro: a Matty ends flying backwards, slow and stalled
// Flips pay); bests start empty again, Angle and medals untouched again. 3
// (2026-12-30): a Barani pays 400 / 425 (ACRO_POINTS), not 750 / 800; the same again.
export const ACRO_SCORE_VER = 3;
// A run board's key (the run's best): map, geometry, class, mode, physics
// (and on Angle the scoring version). A medal's key: map and mode only, so
// neither a map edit nor a physics release takes one away.
export function runBoardKey(map, geo, cls, mode, physVer) {
  return 'f.' + map + '.' + geo + '.' + cls + '.' + (mode === 'angle' ? 'angle' : 'acro') + '.p' + physVer
    + (mode === 'angle' ? '.s' + SCORE_VER : '.a' + ACRO_SCORE_VER);
}
// A run board key's mode ('angle', 'acro'; '' for none).
function boardMode(key) { return String(key || '').split('.')[4] || ''; }
export function medalKey(map, mode) {
  return 'm.' + map + '.' + (mode === 'angle' ? 'angle' : 'acro');
}

// The run's clock on the HUD: m:ss left, rounded up.
export function runClock(left) {
  const s = Math.max(0, Math.ceil(left - 1e-6));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

const INDOOR_IDS = Object.freeze({
  living: 1, garage: 1, warehouse: 1, office: 1, gym: 1, trainer: 1, room: 1, rig: 1, house: 1, depot: 1, bando: 1,
});

export const TRICK_LIST = Object.freeze([
  Object.freeze({ id: 'flip', name: 'Flip', tier: 'Beginner', points: 50, pointsIn: 75, type: 'Open Air' }),
  Object.freeze({ id: 'roll', name: 'Roll', tier: 'Beginner', points: 50, pointsIn: 75, type: 'Open Air' }),
  Object.freeze({ id: 'whiplash', name: 'Whiplash', tier: 'Intermediate', points: 300, pointsIn: 325, type: 'Pole Dancing' }),
  Object.freeze({ id: 'ejectroll', name: 'Eject Roll', tier: 'Intermediate', points: 200, pointsIn: 225, type: 'Open Air' }),
  Object.freeze({ id: 'segflip', name: 'Segmented Flip', tier: 'Beginner', points: 75, pointsIn: 100, type: 'Open Air' }),
  Object.freeze({ id: 'yawspin', name: 'Yaw Spin', tier: 'Beginner', points: 50, pointsIn: 75, type: 'Open Air' }),
  Object.freeze({ id: 'antimatty', name: 'Anti Matty', tier: 'Intermediate', points: 250, pointsIn: 275, type: 'Matty Flips' }),
  Object.freeze({ id: 'mattytwister', name: 'Matty Twister', tier: 'Intermediate', points: 350, pointsIn: 375, type: 'Matty Flips' }),
  Object.freeze({ id: 'powermatty', name: 'Power Matty', tier: 'Intermediate', points: 300, pointsIn: 325, type: 'Matty Flips' }),
  Object.freeze({ id: 'forani', name: 'Forani', tier: 'Intermediate', points: 475, pointsIn: 500, type: 'Matty Flips' }),
  Object.freeze({ id: 'halfmatty540', name: '540 Half Matty', tier: 'Intermediate', points: 450, pointsIn: 475, type: 'Matty Flips' }),
  Object.freeze({ id: 'maverick', name: 'Maverick Loop', tier: 'Beginner', points: 100, pointsIn: 100, type: 'Maverick Loops' }),
  Object.freeze({ id: 'knifeedge', name: 'Knife Edge', tier: 'Beginner', points: 150, pointsIn: 150, type: 'Wall Tricks' }),
  Object.freeze({ id: 'splits', name: 'Split-S', tier: 'Beginner', points: 100, pointsIn: 100, type: "Split S'" }),
  Object.freeze({ id: 'immelmann', name: 'Immelmann', tier: 'Beginner', points: 100, pointsIn: 100, type: "Split S'" }),
  Object.freeze({ id: 'dive', name: 'Building Dive', tier: 'Beginner', points: 100, pointsIn: 100, type: 'Wall Tricks' }),
  Object.freeze({ id: 'cradle', name: 'Cradle', tier: 'Beginner', points: 150, pointsIn: 150, type: 'Pole Dancing' }),
  Object.freeze({ id: 'orbit', name: 'Orbit', tier: 'Beginner', points: 75, pointsIn: 100, type: 'Pole Dancing' }),
  Object.freeze({ id: 'prox', name: 'Proximity', tier: 'Beginner', points: 150, pointsIn: 150, type: 'Wall Tricks' }),
  Object.freeze({ id: 'powerloop', name: 'Powerloop', tier: 'Novice', points: 200, pointsIn: 200, type: 'Powerloops' }),
  Object.freeze({ id: 'jumprope', name: 'Jump Rope', tier: 'Novice', points: 100, pointsIn: 125, type: 'Jump Ropes' }),
  Object.freeze({ id: 'doubledutch', name: 'Double Dutch', tier: 'Intermediate', points: 300, pointsIn: 325, type: 'Jump Ropes' }),
  Object.freeze({ id: 'sideloop', name: 'Side Loop', tier: 'Novice', points: 200, pointsIn: 225, type: 'Jump Ropes' }),
  Object.freeze({ id: 'matty', name: 'Matty Flip', tier: 'Novice', points: 200, pointsIn: 200, type: 'Matty Flips' }),
  Object.freeze({ id: 'juicyflick', name: 'Juicy Flick', tier: 'Novice', points: 200, pointsIn: 225, type: 'Open Air' }),
  Object.freeze({ id: 'snapback', name: 'Snapback', tier: 'Novice', points: 200, pointsIn: 225, type: 'Open Air' }),
  Object.freeze({ id: 'rubik', name: "Rubik's Cube", tier: 'Intermediate', points: 325, pointsIn: 450, type: 'Open Air' }),
  Object.freeze({ id: 'segroll', name: 'Segmented Roll', tier: 'Beginner', points: 75, pointsIn: 100, type: 'Open Air' }),
  Object.freeze({ id: 'flipinvert', name: 'Flip Invert', tier: 'Beginner', points: 75, pointsIn: 100, type: 'Open Air' }),
  Object.freeze({ id: 'rollinvert', name: 'Roll Invert', tier: 'Beginner', points: 75, pointsIn: 100, type: 'Open Air' }),
  Object.freeze({ id: 'rewind', name: 'Stall Matty Rewind', tier: 'Intermediate', points: 350, pointsIn: 375, type: 'Matty Flips' }),
  Object.freeze({ id: 'halfmatty', name: 'Half Matty', tier: 'Intermediate', points: 350, pointsIn: 350, type: 'Matty Flips' }),
  Object.freeze({ id: 'mavvyroll', name: 'Mavvy Roll', tier: 'Intermediate', points: 400, pointsIn: 425, type: 'Maverick Loops' }),
  Object.freeze({ id: 'halfmavvy', name: 'Half Mavvy', tier: 'Intermediate', points: 400, pointsIn: 400, type: 'Maverick Loops' }),
  Object.freeze({ id: 'cubik', name: "Cubik's Rube", tier: 'Intermediate', points: 350, pointsIn: 450, type: 'Open Air' }),
  Object.freeze({ id: 'ham', name: 'Ham Spin', tier: 'Intermediate', points: 300, pointsIn: 300, type: 'Open Air' }),
  Object.freeze({ id: 'uhuh', name: 'Inverted Uh-uh', tier: 'Intermediate', points: 325, pointsIn: 475, type: 'Open Air' }),
  Object.freeze({ id: 'opentrippy', name: 'Open Trippy', tier: 'Intermediate', points: 250, pointsIn: 250, type: 'Open Air' }),
  Object.freeze({ id: 'trippy', name: 'Trippy Spin', tier: 'Intermediate', points: 500, pointsIn: 500, type: 'Pole Dancing' }),
  Object.freeze({ id: 'barani', name: 'Barani', tier: 'Master', points: 750, pointsIn: 800, type: 'Powerloops' }),
]);

// Tricks no Acro flight is called: the Building Dive is Angle's alone (its DIVE,
// sim-angle-line.js). The picker and the menu's list are Acro's.
const ANGLE_ONLY = Object.freeze({ dive: 1 });
export const ACRO_TRICKS = Object.freeze(TRICK_LIST.filter((t) => !ANGLE_ONLY[t.id]));

const BY_ID = Object.create(null);
for (let i = 0; i < TRICK_LIST.length; i++) BY_ID[TRICK_LIST[i].id] = TRICK_LIST[i];
export const TRICK_BY_ID = BY_ID;

const DIVE_DROP = 3.4;
const DIVE_VZ = -6.5;
const PROX_M = 0.42;
const PROX_SPD = 7.5;
const COMBO_IDS = 16;
const PI = Math.PI;
const TAU = PI * 2;
const HALF = PI * 0.78;
const FULL = 5.2;
const QTR = 1.15;
// The segment's candidates. Barani, Powerloop and Maverick are the loop
// gate's (LOOP), never a segment's.
const CLASS_IDS = [
  'halfmavvy', 'rubik', 'cubik', 'immelmann', 'ham', 'trippy', 'orbit', 'sideloop', 'juicyflick', 'snapback', 'halfmatty',
  'matty', 'splits', 'flip', 'roll', 'yawspin',
];
const SPEC = {
  halfmavvy: 0.13, rubik: 0.12, cubik: 0.12, immelmann: 0.12, ham: 0.11, trippy: 0.11, orbit: 0.05, sideloop: 0.11, juicyflick: 0.11, snapback: 0.11,
  halfmatty: 0.10, matty: 0.11, splits: 0.10,
  flip: 0, roll: 0, yawspin: 0,
};
const LOOP_IDS = { matty: 1, splits: 1, halfmatty: 1, trippy: 1, sideloop: 1, halfmavvy: 1, immelmann: 1 };

function makeDlt() { return { r: 0, p: 0, y: 0 }; }
function makeClr() { return { up: 50, dn: 50, px: 50, nx: 50, pz: 50, nz: 50, near: 50, over: 50, nearI: -1 }; }

// Does a map pay the indoor points? The Bando, open to the sky, pays the
// outdoor ones on Acro (acro); on Angle its points stay the indoor ones.
export function mapIsIndoor(id, acro) {
  return !!INDOOR_IDS[id] && !(acro && id === 'bando');
}

// Acro's own points, over TRICK_LIST's: an Immelmann, the weak ones too, pays
// more than the Snapback it used to be called (owner, 2026-12-17). A Barani pays
// twice a Matty Flip, near a Power Matty (the pilot's ruling, 2026-12-30), not
// the 750 / 800 it had from the Tricktionary's tier.
export const ACRO_POINTS = Object.freeze({
  barani: Object.freeze({ points: 400, pointsIn: 425 }),
  immelmann: Object.freeze({ points: 250, pointsIn: 275 }),
});

export function trickPoints(id, indoor, acro) {
  const def = (acro && ACRO_POINTS[id]) || BY_ID[id];
  if (!def || (acro && ANGLE_ONLY[id])) return 0;
  return indoor ? (def.pointsIn || def.points) : def.points;
}

export function trickById(id) {
  return BY_ID[id] || null;
}

export function trickLineupText() {
  let s = '';
  for (let i = 0; i < ACRO_TRICKS.length; i++) {
    if (i) s += ' · ';
    s += ACRO_TRICKS[i].name;
  }
  return s;
}

export function formatScore(n) {
  const v = Math.max(0, Math.floor(n || 0));
  if (v < 1000) return String(v);
  if (v < 10000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  if (v < 100000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return Math.round(v / 1000) + 'k';
}

export function formatScoreFull(n) {
  const v = Math.max(0, Math.floor(n || 0));
  const s = String(v);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i && (s.length - i) % 3 === 0) out += ',';
    out += s.charAt(i);
  }
  return out;
}

export function comboMul(count) {
  if (count <= 1) return 1;
  const m = 1 + 0.5 * (count - 1);
  return m > MUL_CAP ? MUL_CAP : m;
}

export function varietyMul(priorSame) {
  if (priorSame <= 0) return 1;
  if (priorSame === 1) return 0.75;
  if (priorSame === 2) return 0.5;
  return 0;
}

export function b2bMul(consec) {
  if (consec <= 0) return 1;
  let m = 1;
  for (let i = 0; i < consec; i++) m *= 0.5;
  return m;
}

export function execMul(sloppy, bump) {
  let m = 1;
  if (sloppy) m *= SLOPPY_MUL;
  if (bump) m *= BUMP_MUL;
  return m;
}

export function nextStreak(streak, basePts) {
  const s = (streak == null ? 1 : streak) + (basePts || 0) / 10000;
  return s > STREAK_CAP ? STREAK_CAP : s;
}

export function uniqueBonus(uniqueN) {
  if (uniqueN >= 5) return 1.2;
  if (uniqueN >= 3) return 1.1;
  return 1;
}

export function scoreTrick(id, priorSame, chainCount, uniqueN, opts) {
  const def = BY_ID[id];
  if (!def) return 0;
  const o = opts || {};
  const base = trickPoints(id, !!o.indoor, !!o.acro);
  const raw = base
    * varietyMul(priorSame)
    * b2bMul(o.b2b || 0)
    * execMul(!!o.sloppy, !!o.bump)
    * comboMul(chainCount)
    * uniqueBonus(uniqueN)
    * (o.streak == null ? 1 : o.streak)
    * (o.bonus > 0 ? o.bonus : 1);
  if (raw <= 0) return 0;
  return Math.max(1, Math.round(raw));
}

// Proximity's surface: the face of the nearest box the quad was close to
// (its axis and side), with every face that way within PROX_FACE_M of its
// plane that touches it, and every face touching those, and so on: the boxes
// stacked in one wall are one surface; posts in a row, apart, are one each.
// Named by the axis, the side and the lowest box index in it. '' when there
// is none. The surfaces of a side are found once per colliders array. A
// gate's boxes (solid gates: _tag 'gate') are no part of them; a gate's face
// is named by its gate and its plane ('g', the gate, the side, the plane
// rounded to PROX_FACE_M), so the same side of one gate flown past again is
// the same wall, and another gate of the same height and size is another.
const proxMemo = typeof WeakMap === 'function' ? new WeakMap() : null;
// A solid gate's ring is boxes that overlap their neighbours (sim.html
// addGate: spaced 1.5 box widths): each 'gate' box's group of boxes touching
// within PROX_TOUCH_M, named by its lowest box index; -1 for any other box.
function proxGates(colliders, s) {
  const n = colliders.length, touch = PROX_TOUCH_M * s;
  const par = new Int32Array(n), idx = [];
  for (let k = 0; k < n; k++) {
    const c = colliders[k];
    par[k] = c && c._tag === 'gate' && c.min && c.max && c.min.x === c.min.x ? k : -1;
    if (par[k] >= 0) idx.push(k);
  }
  idx.sort((a, b) => colliders[a].min.x - colliders[b].min.x || a - b);
  const find = (k) => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
  for (let i = 0; i < idx.length; i++) {
    const a = idx[i], A = colliders[a];
    for (let j = i + 1; j < idx.length && colliders[idx[j]].min.x <= A.max.x + touch; j++) {
      const b = idx[j], B = colliders[b];
      if (B.min.y > A.max.y + touch || B.max.y < A.min.y - touch) continue;
      if (B.min.z > A.max.z + touch || B.max.z < A.min.z - touch) continue;
      const ra = find(a), rb = find(b);
      if (ra < rb) par[rb] = ra; else if (rb < ra) par[ra] = rb;
    }
  }
  const out = new Int32Array(n);
  for (let k = 0; k < n; k++) out[k] = par[k] < 0 ? -1 : find(k);
  return out;
}
function proxSurfaces(colliders, s, ax, lo) {
  const n = colliders.length;
  const u = ax === 'x' ? 'y' : 'x', v = ax === 'z' ? 'y' : 'z';
  const eps = PROX_FACE_M * s, touch = PROX_TOUCH_M * s;
  const pl = new Float64Array(n), par = new Int32Array(n), idx = [];
  for (let k = 0; k < n; k++) {
    par[k] = k;
    const c = colliders[k];
    if (!c || !c.min || !c.max || c._tag === 'gate') { par[k] = -1; continue; }
    const p = lo ? c.min[ax] : c.max[ax];
    if (!(p === p)) { par[k] = -1; continue; }
    pl[k] = p;
    idx.push(k);
  }
  idx.sort((a, b) => pl[a] - pl[b] || a - b);
  const find = (k) => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
  for (let i = 0; i < idx.length; i++) {
    const a = idx[i], A = colliders[a];
    for (let j = i + 1; j < idx.length && pl[idx[j]] - pl[a] <= eps; j++) {
      const b = idx[j], B = colliders[b];
      if (B.min[u] > A.max[u] + touch || B.max[u] < A.min[u] - touch) continue;
      if (B.min[v] > A.max[v] + touch || B.max[v] < A.min[v] - touch) continue;
      const ra = find(a), rb = find(b);
      if (ra < rb) par[rb] = ra; else if (rb < ra) par[ra] = rb;
    }
  }
  const out = new Int32Array(n);
  for (let k = 0; k < n; k++) out[k] = par[k] < 0 ? -1 : find(k);
  return out;
}
export function proxFace(colliders, i, wx, wy, wz, ws) {
  const b = colliders && i >= 0 ? colliders[i] : null;
  if (!b || !b.min || !b.max) return '';
  const s = ws || 3.5;
  const min = b.min, max = b.max;
  const dx = wx < min.x ? min.x - wx : (wx > max.x ? wx - max.x : 0);
  const dy = wy < min.y ? min.y - wy : (wy > max.y ? wy - max.y : 0);
  const dz = wz < min.z ? min.z - wz : (wz > max.z ? wz - max.z : 0);
  let ax = 'x', lo = wx < min.x, best = dx;
  if (dz > best) { ax = 'z'; lo = wz < min.z; best = dz; }
  if (dy > best) { ax = 'y'; lo = wy < min.y; }
  const side = ax + (lo ? '-' : '+');
  let memo = proxMemo ? proxMemo.get(colliders) : null;
  if (!memo || memo.n !== colliders.length || memo.ws !== s) {
    memo = { n: colliders.length, ws: s, sides: Object.create(null), gates: null };
    if (proxMemo) proxMemo.set(colliders, memo);
  }
  if (b._tag === 'gate') {
    const p = lo ? min[ax] : max[ax];
    const g = (memo.gates || (memo.gates = proxGates(colliders, s)))[i];
    return p === p && g >= 0 ? 'g' + g + side + Math.round(p / s / PROX_FACE_M) : '';
  }
  const surf = memo.sides[side] || (memo.sides[side] = proxSurfaces(colliders, s, ax, lo));
  return surf[i] < 0 ? '' : side + surf[i];
}

export function upZParts(x, y) {
  return 1 - 2 * (x * x + y * y);
}

export function headingParts(x, y, z, w) {
  const fx = 1 - 2 * (y * y + z * z);
  const fy = 2 * (x * y + w * z);
  return Math.atan2(fy, fx);
}

export function bodyFwdParts(x, y, z, w, out) {
  const o = out || { x: 0, y: 0, z: 0 };
  o.x = 1 - 2 * (y * y + z * z);
  o.y = 2 * (x * y + w * z);
  o.z = 2 * (x * z - w * y);
  return o;
}

export function upZOf(q) {
  if (!q) return 1;
  return upZParts(q.x || q.qx || 0, q.y || q.qy || 0);
}

export function headingOf(q) {
  return headingParts(q.x || q.qx || 0, q.y || q.qy || 0, q.z || q.qz || 0, q.w || q.qw || 1);
}

export function unwrapDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function bodyDeltaParts(ax, ay, az, aw, bx, by, bz, bw, out) {
  const o = out || makeDlt();
  const cx = -ax, cy = -ay, cz = -az, cw = aw;
  let x = cw * bx + cx * bw + cy * bz - cz * by;
  let y = cw * by - cx * bz + cy * bw + cz * bx;
  let z = cw * bz + cx * by - cy * bx + cz * bw;
  let w = cw * bw - cx * bx - cy * by - cz * bz;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z);
  if (s < 1e-12) { o.r = 0; o.p = 0; o.y = 0; return o; }
  const ang = 2 * Math.atan2(s, w);
  const k = ang / s;
  o.r = x * k; o.p = y * k; o.y = z * k;
  return o;
}

export function bodyDelta(q0, q1, out) {
  if (!q0 || !q1) {
    const o = out || makeDlt();
    o.r = 0; o.p = 0; o.y = 0;
    return o;
  }
  return bodyDeltaParts(q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w, out);
}

export function scanClearance(wx, wy, wz, colliders, out) {
  const o = out || makeClr();
  o.up = 50; o.dn = wy; o.px = 50; o.nx = 50; o.pz = 50; o.nz = 50; o.near = 50; o.over = 50; o.nearI = -1;
  if (!colliders || !colliders.length) return o;
  const n = colliders.length;
  for (let i = 0; i < n; i++) {
    const b = colliders[i];
    if (!b || !b.min || !b.max) continue;
    const min = b.min, max = b.max;
    const dx = wx < min.x ? min.x - wx : (wx > max.x ? wx - max.x : 0);
    const dy = wy < min.y ? min.y - wy : (wy > max.y ? wy - max.y : 0);
    const dz = wz < min.z ? min.z - wz : (wz > max.z ? wz - max.z : 0);
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < o.near) { o.near = dist; o.nearI = i; }
    const oy = wy >= min.y - 0.45 && wy <= max.y + 0.45;
    const oz = wz >= min.z - 0.45 && wz <= max.z + 0.45;
    const ox = wx >= min.x - 0.45 && wx <= max.x + 0.45;
    if (oy && oz) {
      if (min.x >= wx) { const d = min.x - wx; if (d < o.px) o.px = d; }
      else if (max.x <= wx) { const d = wx - max.x; if (d < o.nx) o.nx = d; }
    }
    if (ox && oy) {
      if (min.z >= wz) { const d = min.z - wz; if (d < o.pz) o.pz = d; }
      else if (max.z <= wz) { const d = wz - max.z; if (d < o.nz) o.nz = d; }
    }
    if (ox && oz && min.y > wy) {
      const d = min.y - wy; if (d > 0.12 && d < o.up) o.up = d;
    }
    if (ox && oz && max.y < wy) {
      const d = wy - max.y; if (d >= 0 && d < o.over) o.over = d;
    }
  }
  return o;
}

function emptyMapScores() {
  return { bestCombo: 0, bestSession: 0 };
}

export function emptyStore() {
  return {
    v: STORE_VER, hud: true, debug: false, maps: Object.create(null), runs: Object.create(null), medals: Object.create(null),
  };
}

// A run board's key, as the page names it (map, geometry, class, mode).
function okKey(k) {
  return typeof k === 'string' && k.length > 0 && k.length <= 80 && /^[a-z0-9._-]+$/i.test(k);
}

export function normalizeStore(raw) {
  const s = emptyStore();
  if (!raw || typeof raw !== 'object') return s;
  if (raw.hud === false) s.hud = false;
  if (raw.debug === true) s.debug = true;
  // A medal earned is kept whatever the version (medals: 1 bronze, 2
  // silver, 3 gold).
  const md = raw.medals;
  if (md && typeof md === 'object') {
    for (const k in md) {
      if (!Object.prototype.hasOwnProperty.call(md, k) || !okKey(k)) continue;
      const r = Math.floor(+md[k] || 0);
      if (r >= 1 && r <= 3) s.medals[k] = r;
    }
  }
  // Bests from before STORE_VER (no version: the first) are not kept.
  if (!((+raw.v || 0) >= STORE_VER)) return s;
  const runs = raw.runs;
  if (runs && typeof runs === 'object') {
    for (const k in runs) {
      if (!Object.prototype.hasOwnProperty.call(runs, k) || !okKey(k)) continue;
      const b = Math.max(0, Math.floor(+runs[k] || 0));
      if (b > 0) s.runs[k] = b;
    }
  }
  const maps = raw.maps;
  if (maps && typeof maps === 'object') {
    for (const k in maps) {
      if (!Object.prototype.hasOwnProperty.call(maps, k)) continue;
      const m = maps[k] || {};
      s.maps[k] = {
        bestCombo: Math.max(0, Math.floor(+m.bestCombo || 0)),
        bestSession: Math.max(0, Math.floor(+m.bestSession || 0)),
      };
    }
  }
  return s;
}

export function loadStore(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return emptyStore();
  try {
    const raw = store.getItem(TRICKS_KEY);
    if (!raw) return emptyStore();
    return normalizeStore(JSON.parse(raw));
  } catch (e) {
    return emptyStore();
  }
}

// Another tab may have saved since this one loaded: its run bests, medals
// and map bests are kept (the higher of the two), into state too.
export function saveStore(state, storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    let disk = null;
    try { const raw = store.getItem(TRICKS_KEY); if (raw) disk = normalizeStore(JSON.parse(raw)); } catch (e) { disk = null; }
    if (disk && state) {
      if (!state.runs) state.runs = Object.create(null);
      if (!state.medals) state.medals = Object.create(null);
      if (!state.maps) state.maps = Object.create(null);
      for (const k in disk.runs) if ((disk.runs[k] || 0) > (state.runs[k] || 0)) state.runs[k] = disk.runs[k];
      for (const k in disk.medals) if ((disk.medals[k] || 0) > (state.medals[k] || 0)) state.medals[k] = disk.medals[k];
      for (const k in disk.maps) recordBest(state, k, disk.maps[k].bestCombo, disk.maps[k].bestSession);
    }
    store.setItem(TRICKS_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

export function bestForMap(state, mapId) {
  const id = mapId || 'city';
  return (state && state.maps && state.maps[id]) || emptyMapScores();
}

export function recordBest(state, mapId, combo, session) {
  const id = mapId || 'city';
  if (!state.maps[id]) state.maps[id] = emptyMapScores();
  const m = state.maps[id];
  let changed = false;
  if (combo > m.bestCombo) { m.bestCombo = combo; changed = true; }
  if (session > m.bestSession) { m.bestSession = session; changed = true; }
  return changed;
}

// The run's best on one board (key), and keeping a new one. Written only at
// a run's end, never per trick.
export function runBest(state, key) {
  return (state && state.runs && okKey(key) && state.runs[key]) || 0;
}

export function recordRun(state, key, score) {
  if (!state || !okKey(key)) return false;
  if (!state.runs) state.runs = Object.create(null);
  const v = Math.max(0, Math.floor(+score || 0));
  if (v > (state.runs[key] || 0)) { state.runs[key] = v; return true; }
  return false;
}

// The best medal earned on one board (0 none, 1 bronze, 2 silver, 3 gold).
// Never lowered: a line that moves later takes no medal away.
export function medalFor(state, key) {
  return (state && state.medals && okKey(key) && state.medals[key]) || 0;
}

export function recordMedal(state, key, rank) {
  if (!state || !okKey(key)) return false;
  if (!state.medals) state.medals = Object.create(null);
  const r = Math.floor(+rank || 0);
  if (r < 1 || r > 3 || r <= (state.medals[key] || 0)) return false;
  state.medals[key] = r;
  return true;
}

// The medal an Acro board's saved best earns on the lines as they are now,
// kept: a line made easier pays a run flown before it. key: the run board's
// (its scoring version is in it, so a best scored on older rules is never
// read), medal: the medal's. Acro only: false on an Angle board.
export function medalFromBest(state, key, medal, map) {
  if (boardMode(key) !== 'acro' || !/\.a\d+$/.test(key)) return false;
  return recordMedal(state, medal, medalRank(map, 'acro', runBest(state, key)));
}

export function bestLine(state, mapId) {
  const m = bestForMap(state, mapId);
  if (!m.bestCombo && !m.bestSession) return '—';
  return formatScore(m.bestCombo) + ' · ' + formatScore(m.bestSession);
}

export function makeFeat() {
  return {
    dur: 0, n: 0,
    pitch: 0, roll: 0, yaw: 0,
    pathP: 0, pathR: 0, pathY: 0,
    peakP: 0, peakR: 0, peakY: 0, peakRate: 0,
    alt0: 0, alt1: 0, altMin: 0, altMax: 0,
    h0x: 0, h0z: 0, h1x: 0, h1z: 0, travel: 0, travelH: 0,
    head0: 0, head1: 0,
    followN: 0, againstN: 0, alignN: 0, followSum: 0,
    invFollowN: 0, invAgainstN: 0, invAlignN: 0,
    thrSum: 0, thrN: 0, thrMin: 1, thrMax: 0, thr0: 0, thr1: 0,
    upMin: 1, upMax: -1, invT: 0,
    spd0: 0, spd1: 0, spdPeak: 0, spdMin: 99,
    vzMin: 0, vzMax: 0,
    tRoll180: 99, tPitch180: 99, tYaw180: 99, tRoll360: 99, tPitch360: 99, tYaw360: 99,
    tRoll90: 99, tPitch90: 99, tYaw90: 99,
    underN: 0, overN: 0, objNearN: 0, objOrbitN: 0, under0: 0, over0: 0,
    bump: 0, seg: 0, oppRY: 0, radMax: 0,
    // Rotation windows (finishManeuver, spanWithin): the largest rise and
    // fall of the pitch angle inside any FLIP_WIN_S, of the roll angle inside
    // any ROLL_WIN_S, rad, and for roll the seconds between the two ends.
    flipUp: 0, flipDn: 0, rollUp: 0, rollDn: 0, rollUpT: 0, rollDnT: 0,
    // Powerloop: the largest rise and fall of the pitch angle inside any
    // LOOP_WIN_S, and the whole segment's largest turn of pitch the loop's
    // way (rad, the loops' count).
    loopUp: 0, loopDn: 0, loopTot: 0,
    // Path (Powerloop): the lowest altitude after the highest, m, and the
    // signed turn of the velocity in the vertical plane of the entry heading,
    // rad (+ climbing away from the entry heading, as a nose-up loop does).
    postMin: 0, sweep: 0, sweepTh: 0, sweepOn: 0,
    // Trippy: the largest rise and fall of the turn about the vertical inside TRIPPY_WIN_S
    // (rad) and the seconds between their ends; the circle the path fits over
    // that yaw (radius m, rms misfit over radius, angle swept round its centre
    // rad, mean horizontal speed m/s, its centre scene units) and whether a
    // pole or post stands at the centre.
    yawUp: 0, yawDn: 0, yawUpT: 0, yawDnT: 0,
    // The turn about the world vertical (rad): each step's body rotation
    // carried into the world, its up component. A tilted spin turns the
    // heading at the full rate while its body-axis yaw sees only cos(tilt).
    vyaw: 0,
    // The yaw's own turn about the vertical while inverted (rad): each step's
    // yaw times the body's up-Z, while up-Z is below HAM_UPZ (BH_W, the
    // Barani's heading).
    yawV: 0,
    // The twist (rad, summed): each step's turn about the body axis nearest
    // the flight path, roll or yaw (TWIST_SPD; logged only).
    twist: 0,
    orbitR: 0, orbitFit: 9, orbitSweep: 0, orbitTurn: 0, orbitSpd: 0, orbitCx: 0, orbitCz: 0, orbitPole: 0,
    // The orbit's window (s from the segment's start), for the debug log's
    // camera terms (sim-tricks-debug.js); nothing scores it.
    orbitTa: 0, orbitTb: 0,
    // Trippy: the share of the orbit's steps tilted back round its centre or
    // inverted (TRIPPY_TAIL).
    orbitTail: 0,
    // Orbit: the turn about the vertical inside ORBIT_WIN_S (as yawUp..yawDnT)
    // and the orbit over it, as Trippy's (ORBIT_RATE).
    slowUp: 0, slowDn: 0, slowUpT: 0, slowDnT: 0,
    orbit2R: 0, orbit2Sweep: 0, orbit2Turn: 0, orbit2Spd: 0, orbit2Tail: 0, orbit2Pole: 0,
    // Up-Z at the end.
    upEnd: 1,
    // Ham: the turn about the vertical while up-Z < HAM_UPZ (rad): its
    // running sum (invC) and that sum's lowest and highest so far (invLo,
    // invHi) give the largest rise and fall (invYawUp, invYawDn); invYawT is
    // the seconds spent there.
    invC: 0, invLo: 0, invHi: 0, invYawUp: 0, invYawDn: 0, invYawT: 0,
    // The phase matcher's scores, one per trick it defines (PHASE_SPECS,
    // 0-1), set when the segment finishes.
    phFlip: 0, phSplits: 0, phImmel: 0, phMatty: 0, phHMatty: 0, phHMavvy: 0,
    // The entry's horizontal direction of travel (unit, physics x and y; 0, 0
    // until it moves), authored gaps passed in the segment, and the Maverick's
    // gap: the volume it came in by (index + 1, 0: none) and that pass's entry
    // face, and whether it went back out through it (gapBack).
    u0x: 0, u0y: 0, gapN: 0, gapIn: 0, gapInFin: -1, gapBack: 0,
    // The altitude 1.0 s before the segment began (m), for a climb flown
    // before the rotation (the Matty's).
    alt1s: 0,
    // Acro only (0 on Angle): a slow or stalled Flip (slowFlip: the turn,
    // rad, + front; 0: none).
    slowFlip: 0,
    // Acro only (0 on Angle): the Cube the segment is (cubeOf): 1 a Rubik's
    // Cube, 2 a Cubik's Rube, -1 neither.
    cube: 0,
  };
}

export function resetFeat(f) {
  f.slowFlip = 0; f.cube = 0;
  f.dur = 0; f.n = 0;
  f.pitch = 0; f.roll = 0; f.yaw = 0;
  f.pathP = 0; f.pathR = 0; f.pathY = 0;
  f.peakP = 0; f.peakR = 0; f.peakY = 0; f.peakRate = 0;
  f.alt0 = 0; f.alt1 = 0; f.altMin = 0; f.altMax = 0;
  f.h0x = 0; f.h0z = 0; f.h1x = 0; f.h1z = 0; f.travel = 0; f.travelH = 0;
  f.head0 = 0; f.head1 = 0;
  f.followN = 0; f.againstN = 0; f.alignN = 0; f.followSum = 0;
  f.invFollowN = 0; f.invAgainstN = 0; f.invAlignN = 0;
  f.thrSum = 0; f.thrN = 0; f.thrMin = 1; f.thrMax = 0; f.thr0 = 0; f.thr1 = 0;
  f.upMin = 1; f.upMax = -1; f.invT = 0;
  f.spd0 = 0; f.spd1 = 0; f.spdPeak = 0; f.spdMin = 99;
  f.vzMin = 0; f.vzMax = 0;
  f.tRoll180 = 99; f.tPitch180 = 99; f.tYaw180 = 99; f.tRoll360 = 99; f.tPitch360 = 99; f.tYaw360 = 99;
  f.tRoll90 = 99; f.tPitch90 = 99; f.tYaw90 = 99;
  f.underN = 0; f.overN = 0; f.objNearN = 0; f.objOrbitN = 0; f.under0 = 0; f.over0 = 0;
  f.bump = 0; f.seg = 0; f.oppRY = 0; f.radMax = 0;
  f.flipUp = 0; f.flipDn = 0; f.rollUp = 0; f.rollDn = 0; f.rollUpT = 0; f.rollDnT = 0;
  f.loopUp = 0; f.loopDn = 0; f.loopTot = 0;
  f.postMin = 0; f.sweep = 0; f.sweepTh = 0; f.sweepOn = 0;
  f.yawUp = 0; f.yawDn = 0; f.yawUpT = 0; f.yawDnT = 0; f.vyaw = 0; f.yawV = 0; f.twist = 0;
  f.orbitR = 0; f.orbitFit = 9; f.orbitSweep = 0; f.orbitTurn = 0; f.orbitSpd = 0; f.orbitCx = 0; f.orbitCz = 0; f.orbitPole = 0;
  f.orbitTa = 0; f.orbitTb = 0; f.orbitTail = 0;
  f.slowUp = 0; f.slowDn = 0; f.slowUpT = 0; f.slowDnT = 0;
  f.orbit2R = 0; f.orbit2Sweep = 0; f.orbit2Turn = 0; f.orbit2Spd = 0; f.orbit2Tail = 0; f.orbit2Pole = 0;
  f.upEnd = 1;
  f.invC = 0; f.invLo = 0; f.invHi = 0; f.invYawUp = 0; f.invYawDn = 0; f.invYawT = 0;
  f.phFlip = 0; f.phSplits = 0; f.phImmel = 0; f.phMatty = 0; f.phHMatty = 0; f.phHMavvy = 0;
  f.u0x = 0; f.u0y = 0; f.gapN = 0; f.gapIn = 0; f.gapInFin = -1; f.gapBack = 0;
  f.alt1s = 0;
  return f;
}

export function copyFeat(src, dst) {
  const d = dst || makeFeat();
  d.dur = src.dur; d.n = src.n;
  d.slowFlip = src.slowFlip; d.cube = src.cube;
  d.pitch = src.pitch; d.roll = src.roll; d.yaw = src.yaw;
  d.pathP = src.pathP; d.pathR = src.pathR; d.pathY = src.pathY;
  d.peakP = src.peakP; d.peakR = src.peakR; d.peakY = src.peakY; d.peakRate = src.peakRate;
  d.alt0 = src.alt0; d.alt1 = src.alt1; d.altMin = src.altMin; d.altMax = src.altMax;
  d.h0x = src.h0x; d.h0z = src.h0z; d.h1x = src.h1x; d.h1z = src.h1z;
  d.travel = src.travel; d.travelH = src.travelH;
  d.head0 = src.head0; d.head1 = src.head1;
  d.followN = src.followN; d.againstN = src.againstN; d.alignN = src.alignN; d.followSum = src.followSum;
  d.invFollowN = src.invFollowN; d.invAgainstN = src.invAgainstN; d.invAlignN = src.invAlignN;
  d.thrSum = src.thrSum; d.thrN = src.thrN; d.thrMin = src.thrMin; d.thrMax = src.thrMax; d.thr0 = src.thr0; d.thr1 = src.thr1;
  d.upMin = src.upMin; d.upMax = src.upMax; d.invT = src.invT;
  d.spd0 = src.spd0; d.spd1 = src.spd1; d.spdPeak = src.spdPeak; d.spdMin = src.spdMin;
  d.vzMin = src.vzMin; d.vzMax = src.vzMax;
  d.tRoll180 = src.tRoll180; d.tPitch180 = src.tPitch180; d.tYaw180 = src.tYaw180;
  d.tRoll360 = src.tRoll360; d.tPitch360 = src.tPitch360; d.tYaw360 = src.tYaw360;
  d.tRoll90 = src.tRoll90; d.tPitch90 = src.tPitch90; d.tYaw90 = src.tYaw90;
  d.underN = src.underN; d.overN = src.overN; d.objNearN = src.objNearN;
  d.objOrbitN = src.objOrbitN;
  d.under0 = src.under0; d.over0 = src.over0;
  d.bump = src.bump; d.seg = src.seg; d.oppRY = src.oppRY; d.radMax = src.radMax;
  d.flipUp = src.flipUp; d.flipDn = src.flipDn; d.rollUp = src.rollUp; d.rollDn = src.rollDn;
  d.rollUpT = src.rollUpT; d.rollDnT = src.rollDnT;
  d.loopUp = src.loopUp; d.loopDn = src.loopDn; d.loopTot = src.loopTot;
  d.postMin = src.postMin; d.sweep = src.sweep; d.sweepTh = src.sweepTh; d.sweepOn = src.sweepOn;
  d.yawUp = src.yawUp; d.yawDn = src.yawDn; d.yawUpT = src.yawUpT; d.yawDnT = src.yawDnT; d.vyaw = src.vyaw; d.yawV = src.yawV; d.twist = src.twist;
  d.orbitR = src.orbitR; d.orbitFit = src.orbitFit; d.orbitSweep = src.orbitSweep; d.orbitTurn = src.orbitTurn; d.orbitSpd = src.orbitSpd;
  d.orbitCx = src.orbitCx; d.orbitCz = src.orbitCz; d.orbitPole = src.orbitPole;
  d.orbitTa = src.orbitTa; d.orbitTb = src.orbitTb; d.orbitTail = src.orbitTail;
  d.slowUp = src.slowUp; d.slowDn = src.slowDn; d.slowUpT = src.slowUpT; d.slowDnT = src.slowDnT;
  d.orbit2R = src.orbit2R; d.orbit2Sweep = src.orbit2Sweep; d.orbit2Turn = src.orbit2Turn; d.orbit2Spd = src.orbit2Spd;
  d.orbit2Tail = src.orbit2Tail; d.orbit2Pole = src.orbit2Pole;
  d.upEnd = src.upEnd;
  d.invC = src.invC; d.invLo = src.invLo; d.invHi = src.invHi;
  d.invYawUp = src.invYawUp; d.invYawDn = src.invYawDn; d.invYawT = src.invYawT;
  d.phFlip = src.phFlip; d.phSplits = src.phSplits; d.phImmel = src.phImmel;
  d.phMatty = src.phMatty; d.phHMatty = src.phHMatty; d.phHMavvy = src.phHMavvy;
  d.u0x = src.u0x; d.u0y = src.u0y; d.gapN = src.gapN; d.gapIn = src.gapIn; d.gapInFin = src.gapInFin; d.gapBack = src.gapBack;
  d.alt1s = src.alt1s;
  return d;
}

// The largest rise and fall of column k of a segment's history (rows of
// stride w: t, pitch, roll, yaw, ...) inside any window of win seconds, the
// time between the two ends of each and their rows: monotonic deques, O(n).
// out: { up, upT, upA, upB, dn, dnT, dnA, dnB }.
export function spanWithin(hist, n, k, win, out, dq, w) {
  const W = w || HIST_W;
  const o = out || {};
  o.up = 0; o.upT = 0; o.upA = 0; o.upB = 0; o.dn = 0; o.dnT = 0; o.dnA = 0; o.dnB = 0;
  const q = dq || new Int32Array(Math.max(1, n) * 2);
  const half = q.length >> 1;
  // q[0..half): indices of rising minima; q[half..): falling maxima.
  let h0 = 0, t0 = 0, h1 = half, t1 = half;
  for (let b = 0; b < n; b++) {
    const tb = hist[b * W], ab = hist[b * W + k];
    while (t0 > h0 && hist[q[t0 - 1] * W + k] >= ab) t0--;
    q[t0++] = b;
    while (hist[q[h0] * W] < tb - win) h0++;
    while (t1 > h1 && hist[q[t1 - 1] * W + k] <= ab) t1--;
    q[t1++] = b;
    while (hist[q[h1] * W] < tb - win) h1++;
    const lo = q[h0], hi = q[h1];
    const up = ab - hist[lo * W + k];
    if (up > o.up) { o.up = up; o.upT = tb - hist[lo * W]; o.upA = lo; o.upB = b; }
    const dn = hist[hi * W + k] - ab;
    if (dn > o.dn) { o.dn = dn; o.dnT = tb - hist[hi * W]; o.dnA = hi; o.dnB = b; }
  }
  return o;
}

// How the horizontal path (history columns 4, 5: metres) curves over rows
// a..b, into out:
// - sweep: how far the path's direction turned (|signed sum|, rad);
// - turn: that over the sum of its turns either way (1: one way throughout);
// - r: its radius of curvature, path length over sweep (m);
// - spd: mean horizontal speed (m/s);
// - cx, cz (m), kr (m), fit: the circle the path fits (Kasa's algebraic fit
//   about the mean): its centre (the orbit's, for a pole there), radius and
//   rms distance from it over that radius.
export function orbitFit(hist, a, b, out, w) {
  const W = w || HIST_W;
  const o = out || {};
  o.r = 0; o.fit = 9; o.sweep = 0; o.turn = 0; o.spd = 0; o.cx = 0; o.cz = 0; o.kr = 0;
  const n = b - a + 1;
  if (n < 8) return o;
  let mx = 0, mz = 0;
  for (let i = a; i <= b; i++) { mx += hist[i * W + 4]; mz += hist[i * W + 5]; }
  mx /= n; mz /= n;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (let i = a; i <= b; i++) {
    const u = hist[i * W + 4] - mx, v = hist[i * W + 5] - mz;
    suu += u * u; svv += v * v; suv += u * v;
    suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (!(Math.abs(det) > 1e-12)) return o;
  const ru = 0.5 * (suuu + suvv), rv = 0.5 * (svvv + svuu);
  const uc = (ru * svv - rv * suv) / det, vc = (rv * suu - ru * suv) / det;
  const kr = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  const cx = mx + uc, cz = mz + vc;
  let res = 0, path = 0, turnSum = 0, turnAbs = 0, haveDir = 0, dir = 0;
  let px = hist[a * W + 4], pz = hist[a * W + 5];
  for (let i = a; i <= b; i++) {
    const x = hist[i * W + 4], z = hist[i * W + 5];
    const dist = Math.hypot(x - cx, z - cz);
    res += (dist - kr) * (dist - kr);
    const step = Math.hypot(x - px, z - pz);
    // The direction of travel over each 2 cm of path or more (finer steps
    // are noise at 4 ms).
    if (step >= 0.02) {
      const nd = Math.atan2(z - pz, x - px);
      if (haveDir) {
        const dd = unwrapDelta(dir, nd);
        turnSum += dd; turnAbs += Math.abs(dd);
      }
      dir = nd; haveDir = 1;
      path += step;
      px = x; pz = z;
    }
  }
  const dt = hist[b * W] - hist[a * W];
  const sweep = Math.abs(turnSum);
  o.sweep = sweep; o.turn = turnAbs > 0 ? sweep / turnAbs : 0;
  o.r = sweep > 1e-6 ? path / sweep : 99;
  o.spd = dt > 0 ? path / dt : 0;
  o.cx = cx; o.cz = cz; o.kr = kr; o.fit = kr > 0 ? Math.sqrt(res / n) / kr : 9;
  return o;
}

// The share of history rows a..b tilted back round the orbit's centre or
// upside down: the nose pointing away from the centre, within NOSE_SIDE of
// the vertical plane through it, or the body's up-Z below 0 (TRIPPY_TAIL,
// ORBIT_TAIL). The centre is square to the horizontal velocity, on the side
// the path turns to over a..b (the velocity's own turn, not the yaw's: a
// spin of its own can go the other way); a row slower than 0.5 m/s has no
// centre to speak of.
export function tailShare(hist, bh, a, b) {
  const W = HIST_W;
  let turn = 0;
  for (let i = a + 1; i <= b; i++) {
    const p = (i - 1) * W, q = i * W;
    turn += hist[p + 9] * hist[q + 12] - hist[p + 12] * hist[q + 9];
  }
  const sg = turn >= 0 ? 1 : -1;
  let n = 0, k = 0;
  for (let i = a; i <= b; i++) {
    n++;
    if (hist[i * W + 7] < 0) { k++; continue; }
    const vx = hist[i * W + 9], vy = hist[i * W + 12], vh = Math.hypot(vx, vy);
    if (!(vh > 0.5)) continue;
    const ux = vx / vh, uy = vy / vh, j = i * BH_W, fx = bh[j], fy = bh[j + 1];
    const along = sg * (fy * ux - fx * uy), side = Math.abs(fx * ux + fy * uy);
    if (along < 0 && side < NOSE_SIDE) k++;
  }
  return n ? k / n : 0;
}

// Widen a spin's window a..b out, a 0.1 s piece at a time, while the turn
// about the vertical keeps going the way sg at min rad/s or more; into o.
function widenSpin(H, n, a, b, sg, min, o) {
  const W = HIST_W;
  while (a > 0) {
    let k = a - 1;
    while (k > 0 && H[a * W] - H[k * W] < 0.1) k--;
    const dt = H[a * W] - H[k * W];
    if (!(dt > 0) || sg * (H[a * W + 3] - H[k * W + 3]) < min * dt) break;
    a = k;
  }
  while (b < n - 1) {
    let k = b + 1;
    while (k < n - 1 && H[k * W] - H[b * W] < 0.1) k++;
    const dt = H[k * W] - H[b * W];
    if (!(dt > 0) || sg * (H[k * W + 3] - H[b * W + 3]) < min * dt) break;
    b = k;
  }
  o.a = a; o.b = b;
  return o;
}

// Orbit and Trippy round an object (issue 383 items 2 and 5; the forgiving
// test the run needs): over the orbit's rows of history the path winds
// OBJ_WIND or more round the middle of a collider at most OBJ_MAX_M across
// whose top reaches OBJ_DROP_M below the path's lowest point or higher and
// whose foot is below its highest. The circle's fitted centre is not used: on
// a drifting, held-stick circle it can sit over a metre off the post. A box
// the path is over (inside its footprint, above its top) for more than
// OBJ_OVER of the rows is flown over, not round: a floor plate, a low slab.
export const OBJ_WIND = 5.236;
export const OBJ_MAX_M = 5;
export const OBJ_DROP_M = 0.5;
export const OBJ_OVER = 0.2;
const OBJ_ROWS = 240;
export function roundObject(colliders, ws, H, a, b, w) {
  if (!colliders || !colliders.length || !H || !(b > a)) return 0;
  const W = w || HIST_W;
  const s = ws || 3.5;
  const stride = Math.max(1, Math.ceil((b - a) / OBJ_ROWS));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (let k = a; k <= b; k += stride) {
    const x = H[k * W + 4], z = H[k * W + 5], y = H[k * W + 6];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
    if (y < lo) lo = y; if (y > hi) hi = y;
  }
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c || !c.min || !c.max) continue;
    if (Math.max(c.max.x - c.min.x, c.max.z - c.min.z) > OBJ_MAX_M * s) continue;
    if (c.max.y / s < lo - OBJ_DROP_M || c.min.y / s > hi) continue;
    const cx = (c.min.x + c.max.x) * 0.5 / s, cz = (c.min.z + c.max.z) * 0.5 / s;
    // Wound round only if it stands inside the path's own box.
    if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
    const bx0 = c.min.x / s, bx1 = c.max.x / s, bz0 = c.min.z / s, bz1 = c.max.z / s, top = c.max.y / s;
    let wind = 0, prev = Math.atan2(H[a * W + 5] - cz, H[a * W + 4] - cx);
    let rows = 0, over = 0;
    for (let k = a; k <= b; k += stride) {
      const x = H[k * W + 4], z = H[k * W + 5];
      rows++;
      if (x >= bx0 && x <= bx1 && z >= bz0 && z <= bz1 && H[k * W + 6] >= top) over++;
      if (k === a) continue;
      const ang = Math.atan2(z - cz, x - cx);
      wind += unwrapDelta(prev, ang);
      prev = ang;
    }
    if (over > OBJ_OVER * rows) continue;
    if (Math.abs(wind) >= OBJ_WIND) return 1;
  }
  return 0;
}

// Is there a pole or post (a collider at most POLE_W_M across, at least
// POLE_H_M tall) within POLE_NEAR_M of the point (scene units x, z)?
export function poleNear(colliders, x, z, ws) {
  if (!colliders || !colliders.length) return 0;
  const s = ws || 3.5;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c || !c.min || !c.max) continue;
    const w = Math.max(c.max.x - c.min.x, c.max.z - c.min.z);
    if (w > POLE_W_M * s || c.max.y - c.min.y < POLE_H_M * s) continue;
    const dx = x < c.min.x ? c.min.x - x : (x > c.max.x ? x - c.max.x : 0);
    const dz = z < c.min.z ? c.min.z - z : (z > c.max.z ? z - c.max.z : 0);
    if (Math.hypot(dx, dz) <= POLE_NEAR_M * s) return 1;
  }
  return 0;
}

function atLeast(x, a, fade) {
  if (x >= a) return 1;
  if (x <= a - fade) return 0;
  return (x - (a - fade)) / fade;
}

function atMost(x, a, fade) {
  if (x <= a) return 1;
  if (x >= a + fade) return 0;
  return (a + fade - x) / fade;
}

function inBand(x, lo, hi, fade) {
  return atLeast(x, lo, fade) * atMost(x, hi, fade);
}

function mul() {
  let p = 1;
  for (let i = 0; i < arguments.length; i++) p *= arguments[i];
  return p;
}

// ---- The phase matcher ----
//
// A trick as ordered phases, one matcher for every trick defined so
// (docs/sim-tricks.md "Phase matcher"). A phase is a turn about one axis:
//   ax    'p' pitch, 'r' roll (body axes), 'v' the turn about the vertical
//   sg    the way: pitch +1 forward (nose down, a front flip's way), -1 back
//         (nose up, a Powerloop's); roll +1 right; 0 either way, the larger
//   lo, hi, fade   the turn that way (rad): atLeast(turn, lo, fade), and
//         atMost(turn, hi, fade) when hi is set
//   win   inside at most win seconds: the largest such turn anywhere in the
//         segment (spanWithin), for a trick of that one phase alone
// and, when asked:
//   climb  the climb in the phase (m): its highest point above the lowest
//          before it; with climbFrom 'pre', above the altitude 1.0 s before
//          the maneuver began, climbed into (no lower at the start than
//          then: a climb flown into the rotation, not one made inside it
//          after a descent)
//   up     it ends upright (1: up-Z >= 0.5) or inverted (-1: up-Z <= -0.5)
//   over   an object below the quad (PH_OVER) at or before its highest point
//   under  after that highest point, an object above it (PH_UNDER) or an
//          authored gap passed through
//   ag     the share of the phase flown against the nose (velocity·nose
//          under -0.18, of the steps it is known) at least this
// The phases follow one another. Before the first and after the last, pitch
// and roll each turn at most PH_SLOP (lead, trail; a trick's lead may allow
// more); inside a phase, the one of the two it does not turn about at most
// PH_CROSS (a trick's cross may allow more), and its own axis turns back
// against its way at most PH_CROSS (back: the phase is one turn, not a turn
// and part of the next). A trick may also ask:
//   tail  { dot, t }: from the last phase's start, a final stretch of t
//         seconds or more moving back along the entry's direction of travel
//         with velocity·nose at most dot on average (flying against the nose)
//   seg   terms on the whole maneuver, [value, '>=' | '<=', a, fade], on
//         featView's values and upEnd, rollFirst, pitch (net, rad), dur (s),
//         againstNose (the share flown against the nose, or of the inverted
//         part, the larger)
//   merge the trick may span consecutive segments (mergeFeat): a compound
//         trick the segmentation split at a pause
//   still across the phases, first to last, the roll and the yaw (about the
//         body's up axis) each turn at most this (rad, the most each turned
//         from its lowest to its highest): no twist in it
//   near  from the last phase's start to the end, this share of the steps or
//         more near an object (PH_NEAR: within 2 m), or an authored gap
//         passed through
// matchSpec scores one set of measured phases (0-1); measureSpec finds the
// best set in a history. The scores are the features classifyFeat reads
// (f.phFlip ... f.phHMavvy); the attempt-log replay scores logs that predate
// them with matchSpec on what the logs measured.
export const PHASE_SPECS = Object.freeze({
  // Flip: >= 300 degrees of pitch inside FLIP_WIN_S, either way.
  flip: Object.freeze({
    ph: [{ ax: 'p', sg: 0, lo: 5.236, win: FLIP_WIN_S }],
    seg: [['absR', '<=', 1.7, 0.6], ['absY', '<=', 1.9, 0.6]],
  }),
  // Split-S: a roll of 103-258 degrees, then a back pitch of 69-258, the
  // path dropping 0.35 m, flying with the nose.
  splits: Object.freeze({
    ph: [{ ax: 'r', sg: 0, lo: 1.8, hi: 4.5, fade: 0.45 }, { ax: 'p', sg: -1, lo: 1.2, hi: 4.5, fade: 0.45 }],
    seg: [['drop', '>=', 0.35, 0.25], ['inv', '>=', 0.06, 0.05], ['rollFirst', '>=', 0.02, 0.10], ['follow', '>=', 0.18, 0.12], ['absY', '<=', 2.4, 0.7], ['pathR', '<=', 5.4, 0.6]],
  }),
  // Immelmann, the Split-S's mirror: a back pitch of 180 +- 45 degrees
  // climbing 1 m, then a roll of 180 +- 45; upright, the heading turned
  // 180 +- 45, out higher than in.
  immelmann: Object.freeze({
    ph: [{ ax: 'p', sg: -1, lo: 2.356, hi: 3.927, climb: 1 }, { ax: 'r', sg: 0, lo: 2.356, hi: 3.927 }],
    seg: [['upEnd', '>=', 0.5, 0], ['head', '>=', 2.356, 0], ['drop', '<=', 0, 0]],
    merge: 1,
  }),
  // Matty, as the owner flies it: 250-400 degrees of forward pitch over an
  // object, climbed into (1 m from 1.0 s before the maneuver began to the
  // top), flown against the nose half the time or more, upright at the end.
  // Angle only: on Acro a Matty goes back under the object (mattyStep).
  matty: Object.freeze({
    ph: [{ ax: 'p', sg: 1, lo: 4.363, hi: 6.981, climb: 1, climbFrom: 'pre', over: 1 }],
    seg: [['upEnd', '>=', 0.5, 0], ['againstNose', '>=', 0.5, 0]],
    merge: 1,
  }),
  // Half Matty: a Matty's first 180 +- 45: over the object, inverted behind it.
  // Angle only: on Acro it is halfMattyStep's (HALF_MATTY).
  halfmatty: Object.freeze({
    ph: [{ ax: 'p', sg: 1, lo: 2.356, hi: 3.927, climb: 1, over: 1, up: -1 }],
    seg: [['upEnd', '<=', -0.5, 0]],
    merge: 1,
  }),
  // Half Mavvy, as the owner flies it: forward pitch, a roll of 180 +- 45
  // between its halves, forward pitch on to upright; 330-450 degrees of
  // forward pitch net, a climb of 3 m or more, 2 s or longer. The pull-up
  // before it may turn 120 degrees (lead); the pitch may run on through the
  // roll (cross 90). Through an object: under one (an object above, PH_UNDER)
  // a quarter of the maneuver or more, and after the roll flown against the
  // nose 0.3 of the time or more. Without that it is a Barani.
  halfmavvy: Object.freeze({
    ph: [{ ax: 'p', sg: 1, lo: 1.047 }, { ax: 'r', sg: 0, lo: 2.356, hi: 3.927 }, { ax: 'p', sg: 1, lo: 1.571, ag: 0.3 }],
    seg: [['pitch', '>=', 5.76, 0], ['pitch', '<=', 7.854, 0], ['loopRise', '>=', 3, 0], ['dur', '>=', 2, 0], ['upEnd', '>=', 0.5, 0], ['under', '>=', 0.25, 0]],
    lead: 2.094, cross: 1.571,
    merge: 1,
  }),
});
// A trick's phases: Acro's Immelmann may climb only 0.5 m in the pull, and
// still comes out no lower than it went in. Its half roll may stop short, at
// IMMEL_WEAK_ROLL (105 degrees) or more: under 135 it is a weak one, which
// pays as a sloppy trick does (SLOPPY_MUL).
export const IMMEL_WEAK_ROLL = 1.8326;
const IMMEL_FULL = Object.freeze({
  ...PHASE_SPECS.immelmann,
  ph: Object.freeze([Object.freeze({ ...PHASE_SPECS.immelmann.ph[0], climb: 0.5 }), PHASE_SPECS.immelmann.ph[1]]),
});
const IMMEL_ACRO = Object.freeze({
  ...IMMEL_FULL,
  ph: Object.freeze([IMMEL_FULL.ph[0], Object.freeze({ ...IMMEL_FULL.ph[1], lo: IMMEL_WEAK_ROLL })]),
});
// The spin after a hit is over (Acro, d.tumble) once the quad turns under rate,
// up-Z above up, for SETTLE_S: a turn flown on after a graze is no tumble.
// A sudden stop is a hit too, though no touch is reported: this much of its velocity (m/s) lost
// in one 4 ms sample, 76 g. No quad brakes so (the owner's ruling, 2026-12-24).
export const SLAM = 3;
export const TUMBLE = Object.freeze({ rate: 2.1, up: 0.5 });
export function phaseSpec(id, acro) { return acro && id === 'immelmann' ? IMMEL_ACRO : PHASE_SPECS[id]; }

// On Acro these are the loop gate's calls alone, no segment's.
const GATE_ONLY = Object.freeze({ matty: 1, halfmatty: 1 });

// The feature each trick's score goes to.
export const PHASE_FIELD = Object.freeze({
  flip: 'phFlip', splits: 'phSplits', immelmann: 'phImmel',
  matty: 'phMatty', halfmatty: 'phHMatty', halfmavvy: 'phHMavvy',
});
const PH_COL = { p: 1, r: 2, v: 3 };
const PH_TIE = 0.05;

// classifyFeat's rollFirst: seconds from the roll's quarter turn to the
// pitch's (+: the roll came first).
function rollFirstOf(f) {
  const tR = f.tRoll90 < 90 ? f.tRoll90 : (f.tRoll180 < 90 ? f.tRoll180 : 99);
  const tP = f.tPitch90 < 90 ? f.tPitch90 : (f.tPitch180 < 90 ? f.tPitch180 : 99);
  return (tR < 90 && tP < 90) ? (tP - tR) : (tR < 90 && tP >= 90 ? 0.5 : -0.5);
}

function segValue(name, f, v) {
  switch (name) {
    case 'upEnd': return f.upEnd;
    case 'rollFirst': return rollFirstOf(f);
    case 'pitch': return f.pitch;
    case 'dur': return f.dur;
    case 'againstNose': return Math.max(v.against || 0, v.invAg || 0);
    default: return v[name];
  }
}

function segTerm(g, f, v) {
  const x = segValue(g[0], f, v);
  return g[1] === '>=' ? atLeast(x, g[2], g[3]) : atMost(x, g[2], g[3]);
}

// One phase's terms on its measurement m: { turn, t, climb, up, over, under,
// ag, cross, back } (turn the phase's way, rad); crossMax: the trick's cross.
export function phaseTerm(ph, m, crossMax) {
  const fade = ph.fade || 0;
  let s = atLeast(m.turn, ph.lo, fade);
  if (ph.hi != null) s *= atMost(m.turn, ph.hi, fade);
  if (!(s > 0)) return 0;
  if (ph.win != null) return m.t > ph.win + 1e-9 ? 0 : s;
  if (ph.climb != null && !(m.climb >= ph.climb)) return 0;
  if (ph.up === 1 && !(m.up >= 0.5)) return 0;
  if (ph.up === -1 && !(m.up <= -0.5)) return 0;
  if (ph.over && !m.over) return 0;
  if (ph.under && !m.under) return 0;
  if (ph.ag != null && !(m.ag >= ph.ag)) return 0;
  if (!(m.cross <= (crossMax || PH_CROSS)) || !(m.back <= PH_CROSS)) return 0;
  return s;
}

// A trick's score (0-1) on measured phases ms: { ph: [m, ...], lead, trail,
// tail, still, near } and the maneuver's features.
export function matchSpec(spec, ms, f, v) {
  const ph = spec.ph;
  if (!ms || !ms.ph || ms.ph.length !== ph.length) return 0;
  let s = 1;
  for (let i = 0; i < ph.length; i++) s *= phaseTerm(ph[i], ms.ph[i], spec.cross);
  if (spec.seg) for (let i = 0; i < spec.seg.length; i++) s *= segTerm(spec.seg[i], f, v);
  if (spec.tail) s *= atLeast(ms.tail || 0, spec.tail.t, 0);
  if (spec.still != null) s *= atMost(ms.still || 0, spec.still, 0);
  if (spec.near != null) s *= (ms.near || 0) >= spec.near ? 1 : 0;
  if (ph[0].win == null) s *= atMost(ms.lead || 0, spec.lead || PH_SLOP, 0) * atMost(ms.trail || 0, PH_SLOP, 0);
  return s;
}

// Rows a..b of a history (stride HIST_W) as phase ph's measurement; pre:
// the altitude 1.0 s before the maneuver began.
function measurePhase(H, ph, a, b, pre, out) {
  const W = HIST_W, col = PH_COL[ph.ax];
  const m = out || {};
  const raw = H[b * W + col] - H[a * W + col];
  m.turn = ph.sg > 0 ? raw : ph.sg < 0 ? -raw : Math.abs(raw);
  m.sign = raw >= 0 ? 1 : -1;
  m.a = a; m.b = b;
  m.t = H[b * W] - H[a * W];
  let altMax = H[a * W + 6], apex = a, low = altMax, rise = 0, firstOver = -1, lastUnder = -1;
  let hiA = H[a * W + col], loA = hiA, ddUp = 0, ddDn = 0, aN = 0, agN = 0;
  for (let r = a; r <= b; r++) {
    const o = r * W;
    const A = H[o + col];
    const dot = H[o + 8];
    if (dot === dot) { aN++; if (dot < -0.18) agN++; }
    if (A > hiA) hiA = A; else if (hiA - A > ddUp) ddUp = hiA - A;
    if (A < loA) loA = A; else if (A - loA > ddDn) ddDn = A - loA;
    const alt = H[o + 6];
    if (alt > altMax) { altMax = alt; apex = r; }
    if (alt < low) low = alt; else if (alt - low > rise) rise = alt - low;
    if ((H[o + 10] & PH_OVER) && firstOver < 0) firstOver = r;
    if ((H[o + 10] & PH_UNDER) || (r > a && H[o + 11] > H[o - W + 11])) lastUnder = r;
  }
  m.climb = ph.climbFrom === 'pre' ? (H[6] >= pre ? altMax - pre : 0) : rise;
  m.up = H[b * W + 7];
  m.over = firstOver >= 0 && firstOver <= apex ? 1 : 0;
  m.under = lastUnder > apex ? 1 : 0;
  m.ag = aN ? agN / aN : 0;
  const dP = Math.abs(H[b * W + 1] - H[a * W + 1]), dR = Math.abs(H[b * W + 2] - H[a * W + 2]);
  m.cross = col === 1 ? dR : col === 2 ? dP : Math.max(dP, dR);
  m.back = ph.sg > 0 || (ph.sg === 0 && raw >= 0) ? ddUp : ddDn;
  return m;
}

// Across rows a..b, the most the roll and the yaw about the body's up axis
// each turned (from its lowest to its highest), the larger (rad).
function stillOf(H, a, b) {
  const W = HIST_W;
  let rLo = H[a * W + 2], rHi = rLo, yLo = H[a * W + 14], yHi = yLo;
  for (let r = a + 1; r <= b; r++) {
    const R = H[r * W + 2], Y = H[r * W + 14];
    if (R < rLo) rLo = R; else if (R > rHi) rHi = R;
    if (Y < yLo) yLo = Y; else if (Y > yHi) yHi = Y;
  }
  return Math.max(rHi - rLo, yHi - yLo);
}

// For each row u, the share of rows u..n-1 near an object (PH_NEAR), or 1
// when an authored gap is passed in them, into out (Float64Array(n)).
function nearFrom(H, n, out) {
  const W = HIST_W;
  let c = 0, gap = 0;
  for (let u = n - 1; u >= 0; u--) {
    const o = u * W;
    if (H[o + 10] & PH_NEAR) c++;
    if (u > 0 && H[o + 11] > H[o - W + 11]) gap = 1;
    out[u] = gap ? 1 : c / (n - u);
  }
  return out;
}

// Pitch and roll's turn between rows a and b, the larger.
function turnPR(H, a, b) {
  const W = HIST_W;
  return Math.max(Math.abs(H[b * W + 1] - H[a * W + 1]), Math.abs(H[b * W + 2] - H[a * W + 2]));
}

// For a tail asking velocity·nose at most dot: for each row u, the first
// row at or after it (n: none) from which the final stretch moves back along
// the entry's direction of travel (ux, uy: its mean along it < 0) with
// velocity·nose at most dot on average. Into okU (Int32Array(n)).
function tailFrom(H, n, dot, okU, ux, uy) {
  const W = HIST_W;
  let sD = 0, cD = 0, sH = 0;
  for (let u = n - 1; u >= 0; u--) {
    const o = u * W;
    const x = H[o + 8];
    if (x === x) { sD += x; cD++; }
    sH += H[o + 9] * ux + H[o + 12] * uy;
    okU[u] = cD > 0 && sD / cD <= dot && sH < 0 ? 1 : 0;
  }
  let next = n;
  for (let u = n - 1; u >= 0; u--) {
    if (okU[u]) next = u;
    okU[u] = next;
  }
  return okU;
}

// The best measurement of a trick's phases in a history (rows of HIST_W, n
// rows) with the maneuver's features f and view v; ctx: { ux, uy } the
// entry's direction of travel, pre the altitude 1.0 s before it began. One
// phase with win: the largest turn inside the window (spanWithin).
// Otherwise the phases' bounds on every PH_ROWS-th row, best first (each
// phase's score times the ones before it; among equals, the bounds that
// leave the least turning outside the phases and across them), within
// MANEUVER_MAX_S. Returns { score, ms, reached }: reached, how many phases
// in order matched (the score 0 short of all). The score is matchSpec's on
// the bounds found.
export function measureSpec(spec, H, n, f, v, dq, ctx) {
  const out = { score: 0, ms: null, reached: 0 };
  const ph = spec.ph, K = ph.length;
  if (!H || n < 2) return out;
  if (K === 1 && ph[0].win != null) {
    const sp = spanWithin(H, n, PH_COL[ph[0].ax], ph[0].win, {}, dq || null);
    const useUp = ph[0].sg > 0 || (ph[0].sg === 0 && sp.up >= sp.dn);
    const m = {
      turn: useUp ? sp.up : sp.dn, sign: useUp ? 1 : -1, t: useUp ? sp.upT : sp.dnT,
      a: useUp ? sp.upA : sp.dnA, b: useUp ? sp.upB : sp.dnB,
    };
    out.ms = { ph: [m], lead: 0, trail: 0, tail: 0 };
    out.reached = phaseTerm(ph[0], m) > 0 ? 1 : 0;
    out.score = matchSpec(spec, out.ms, f, v);
    return out;
  }
  let seg = 1;
  if (spec.seg) for (let i = 0; i < spec.seg.length; i++) seg *= segTerm(spec.seg[i], f, v);
  if (!(seg > 0) || f.dur > MANEUVER_MAX_S + 1e-6) return out;
  // The turn each axis has to make at the least.
  let needP = 0, needR = 0;
  for (let i = 0; i < K; i++) {
    const lo = ph[i].lo - (ph[i].fade || 0);
    if (ph[i].ax === 'p') needP += lo; else if (ph[i].ax === 'r') needR += lo;
  }
  if (v.pathP < needP - 1e-9 || v.pathR < needR - 1e-9) return out;
  const c = ctx || {};
  const ux = c.ux || 0, uy = c.uy || 0, pre = c.pre == null ? H[6] : c.pre;
  const leadMax = spec.lead || PH_SLOP, crossMax = spec.cross || PH_CROSS;
  // Climbed into: no lower at the start than 1.0 s before.
  const into = H[6] >= pre;
  const W = HIST_W;
  const stride = Math.max(1, Math.ceil(n / PH_ROWS));
  const m = Math.ceil((n - 1) / stride) + 1;
  const rowOf = (j) => (j >= m - 1 ? n - 1 : j * stride);
  let prev = new Float64Array(m), cur = new Float64Array(m);
  const arg = new Int32Array(K * m).fill(-1);
  // The ranking's tie-break: 1 - PH_TIE x each turn left outside or across
  // the phases over its limit.
  for (let j = 0; j < m; j++) {
    const lead = turnPR(H, 0, rowOf(j));
    prev[j] = lead <= leadMax ? 1 - PH_TIE * lead / leadMax : 0;
  }
  const nxt = spec.tail ? tailFrom(H, n, spec.tail.dot, new Int32Array(n), ux, uy) : null;
  const nearU = spec.near != null ? nearFrom(H, n, new Float64Array(n)) : null;
  const pm = {};
  for (let i = 0; i < K; i++) {
    const p = ph[i], col = PH_COL[p.ax], last = i === K - 1, fromPre = p.climbFrom === 'pre';
    cur.fill(0);
    let any = 0;
    for (let ja = 0; ja < m - 1; ja++) {
      const base = prev[ja];
      if (!(base > 0)) continue;
      const a = rowOf(ja), ao = a * W;
      const A0 = H[ao + col], P0 = H[ao + 1], R0 = H[ao + 2], alt0 = H[ao + 6], t0 = H[ao];
      let altMax = alt0, apex = a, low = alt0, rise = 0, firstOver = (H[ao + 10] & PH_OVER) ? a : -1, lastUnder = -1;
      let hiA = A0, loA = A0, ddUp = 0, ddDn = 0;
      const d0 = H[ao + 8];
      let aN = d0 === d0 ? 1 : 0, agN = d0 === d0 && d0 < -0.18 ? 1 : 0;
      const tailT = nxt ? (nxt[a] < n ? H[(n - 1) * W] - H[nxt[a] * W] : 0) : 0;
      let jb = ja + 1, rb = rowOf(jb);
      for (let r = a + 1; r < n; r++) {
        const o = r * W;
        const A = H[o + col];
        if (A > hiA) hiA = A; else if (hiA - A > ddUp) ddUp = hiA - A;
        if (A < loA) loA = A; else if (A - loA > ddDn) ddDn = A - loA;
        const alt = H[o + 6];
        if (alt > altMax) { altMax = alt; apex = r; }
        if (alt < low) low = alt; else if (alt - low > rise) rise = alt - low;
        const fl = H[o + 10];
        if ((fl & PH_OVER) && firstOver < 0) firstOver = r;
        if ((fl & PH_UNDER) || H[o + 11] > H[o - W + 11]) lastUnder = r;
        const dot = H[o + 8];
        if (dot === dot) { aN++; if (dot < -0.18) agN++; }
        if (r !== rb) continue;
        const raw = A - A0;
        pm.turn = p.sg > 0 ? raw : p.sg < 0 ? -raw : Math.abs(raw);
        pm.t = H[o] - t0;
        pm.climb = fromPre ? (into ? altMax - pre : 0) : rise;
        pm.up = H[o + 7];
        pm.over = firstOver >= 0 && firstOver <= apex ? 1 : 0;
        pm.under = lastUnder > apex ? 1 : 0;
        pm.ag = aN ? agN / aN : 0;
        const dP = Math.abs(H[o + 1] - P0), dR = Math.abs(H[o + 2] - R0);
        pm.cross = col === 1 ? dR : col === 2 ? dP : Math.max(dP, dR);
        pm.back = p.sg > 0 || (p.sg === 0 && raw >= 0) ? ddUp : ddDn;
        let sc = base * phaseTerm(p, pm, crossMax) * (1 - PH_TIE * (pm.cross / crossMax + pm.back / PH_CROSS));
        if (sc > 0 && last) {
          const trail = turnPR(H, r, n - 1);
          if (trail > PH_SLOP) sc = 0;
          else if (spec.tail && !(tailT >= spec.tail.t)) sc = 0;
          else if (nearU && !(nearU[a] >= spec.near)) sc = 0;
          else sc *= 1 - PH_TIE * trail / PH_SLOP;
        }
        if (sc > cur[jb]) { cur[jb] = sc; arg[i * m + jb] = ja; any = 1; }
        jb++;
        rb = rowOf(jb);
      }
    }
    if (!any) return out;
    out.reached = i + 1;
    const t = prev; prev = cur; cur = t;
  }
  let jb = -1, best = 0;
  for (let j = 0; j < m; j++) if (prev[j] > best) { best = prev[j]; jb = j; }
  if (jb < 0) return out;
  const ms = { ph: new Array(K), lead: 0, trail: 0, tail: 0 };
  let j = jb;
  for (let i = K - 1; i >= 0; i--) {
    const ja = arg[i * m + j];
    ms.ph[i] = measurePhase(H, ph[i], rowOf(ja), rowOf(j), pre, {});
    j = ja;
  }
  ms.lead = turnPR(H, 0, ms.ph[0].a);
  ms.trail = turnPR(H, ms.ph[K - 1].b, n - 1);
  if (spec.still != null) ms.still = stillOf(H, ms.ph[0].a, ms.ph[K - 1].b);
  if (nearU) ms.near = nearU[ms.ph[K - 1].a];
  if (nxt) {
    const a = ms.ph[K - 1].a;
    ms.tail = nxt[a] < n ? H[(n - 1) * W] - H[nxt[a] * W] : 0;
  }
  out.ms = ms;
  out.score = matchSpec(spec, ms, f, v);
  return out;
}

// How far the pitch ranged from row a on, before the quad had rolled 45 degrees.
function pitchRange(H, a, n) {
  const R0 = H[a * HIST_W + 2];
  let lo = H[a * HIST_W + 1], hi = lo;
  for (let r = a; r < n && Math.abs(H[r * HIST_W + 2] - R0) < PI / 4; r++) { const p = H[r * HIST_W + 1]; if (p < lo) lo = p; else if (p > hi) hi = p; }
  return hi - lo;
}

// Every PHASE_SPECS trick's score into the segment's features (f.phFlip
// ...); the measurements, by trick.
export function phaseFeat(d) {
  const f = d.feat;
  const v = featView(f);
  const ctx = { ux: f.u0x, uy: f.u0y, pre: f.alt1s };
  const rep = {};
  for (const id in PHASE_SPECS) {
    const r = measureSpec(phaseSpec(id, d.acro), d.hist, d.histN, f, v, d.dq, ctx);
    // Acro: a whole flip before the half roll is no Immelmann's half, in the
    // pull itself or before it (a front and a back flip there add up to none).
    if (d.acro && id === 'immelmann' && r.score > 0
      && Math.max(pitchRange(d.hist, 0, d.histN), pitchRange(d.hist, r.ms.ph[0].a, d.histN)) > PHASE_SPECS.immelmann.ph[0].hi + PH_SLOP) r.score = 0;
    // Nor is one whose roll was no short one a weak one: it missed on something else.
    if (d.acro && id === 'immelmann' && r.score > 0 && v.rollSpan >= IMMEL_FULL.ph[1].lo
      && !(measureSpec(IMMEL_FULL, d.hist, d.histN, f, v, null, ctx).score > 0)) r.score = 0;
    f[PHASE_FIELD[id]] = d.acro && GATE_ONLY[id] ? 0 : r.score;
    rep[id] = r;
  }
  return rep;
}

// A slow or stalled Flip in a history (SLOW_FLIP): { turn, dir (+1 front),
// t, inv, roll, yaw, back } with ok 1 when every limit holds. The largest turn
// of pitch inside winS is looked at first; if that breaks a limit, each
// shortest stretch of 300 degrees is, so a second flip, or a roll or a yaw
// made before or after the flip, does not count against it.
export function slowFlip(H, n, dq) {
  const W = HIST_W, S = SLOW_FLIP, MIN = 5.236;
  const sp = spanWithin(H, n, 1, S.winS, {}, dq || null);
  const up = sp.up >= sp.dn;
  const most = slowTurn(H, n, up ? sp.upA : sp.dnA, up ? sp.upB : sp.dnB, up ? 1 : -1);
  if (most.ok || !(most.turn >= MIN)) return most;
  const q = dq && dq.length >= n ? dq : new Int32Array(n);
  let hit = null;
  for (let sg = 1; sg >= -1; sg -= 2) {
    // The latest start for each end: a start is done with once an end is found.
    for (let b = 0, h = 0, t = 0; b < n; b++) {
      const p = sg * H[b * W + 1];
      let a = -1;
      while (t > h && p - sg * H[q[h] * W + 1] >= MIN) a = q[h++];
      if (a >= 0 && H[b * W] - H[a * W] <= S.winS) {
        const o = slowTurn(H, n, a, b, sg);
        if (o.ok) { if (!hit || b < hit.b) { hit = o; hit.b = b; } break; }
      }
      while (t > h && sg * H[q[t - 1] * W + 1] >= p) t--;
      q[t++] = b;
    }
  }
  return hit || most;
}

// Rows a..b of a history, the pitch turning sg's way, against SLOW_FLIP. The
// limits hold on to where the quad is upright at both ends: what is done while
// still upside down is in the stall, whatever the pitch has turned (the
// owner's Barani shape at Depot 19.2 s: 300 degrees, then the yaw). It goes
// upside down once, past 120 degrees over (a carve pulled in a steep bank
// never does), and is upright at both ends: two half turns with level flight
// between them, or a roll onto its back and a pull out of it, are not a Flip.
function slowTurn(H, n, a, b, sg) {
  const W = HIST_W, S = SLOW_FLIP;
  const o = { turn: sg * (H[b * W + 1] - H[a * W + 1]), dir: sg, t: H[b * W] - H[a * W], inv: 0, roll: 0, yaw: 0, back: 0, ok: 0 };
  while (a > 0 && H[a * W + 7] < 0) a--;
  while (b < n - 1 && H[b * W + 7] < 0) b++;
  let top = -Infinity, r0 = Infinity, r1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  let low = 1, was = 0, again = 0;
  for (let r = a; r <= b; r++) {
    const i = r * W, p = sg * H[i + 1], ro = H[i + 2], ya = H[i + 14];
    if (p > top) top = p; else if (top - p > o.back) o.back = top - p;
    if (ro < r0) r0 = ro;
    if (ro > r1) r1 = ro;
    if (ya < y0) y0 = ya;
    if (ya > y1) y1 = ya;
    const uz = H[i + 7];
    if (r > a && uz < 0) o.inv += H[i] - H[i - W];
    if (uz < low) low = uz;
    // Upright again after upside down (0.5: a wobble at the edge is not), then over again.
    if (uz < 0) { if (was === 2) again = 1; was = 1; } else if (uz > 0.5 && was === 1) was = 2;
  }
  const whole = H[a * W + 7] >= 0 && H[b * W + 7] >= 0 && low < -0.5 && !again;
  o.roll = r1 - r0; o.yaw = y1 - y0;
  o.ok = whole && o.turn >= 5.236 && o.inv <= S.invMaxS && o.roll <= S.side && o.yaw <= S.side && o.back <= S.back ? 1 : 0;
  return o;
}

// A flip that stalled to a stop (Acro): the segment ends at the stop, so the
// flip is in the chain. The slow Flip over the chain, as a merge; null: none.
function stalledFlip(d) {
  const S = d.chainSegs;
  if (!d.acro || S.length < 2) return null;
  const a = S[0].row;
  const o = slowFlip(d.chain.subarray(a * HIST_W, d.chainN * HIST_W), d.chainN - a, null);
  if (!o.ok) return null;
  return { id: 'flip', score: 1, k: 0, segs: S.length, t: d.chain[(d.chainN - 1) * HIST_W] - d.chain[a * HIST_W], ms: null, gapBack: 0, dir: o.dir, turn: o.turn };
}

// Acro: is the Immelmann just named a weak one, its half roll short of 135
// degrees? Over the segments it was named from.
function weakImmelmann(d) {
  const m = d.lastMerge, a = m ? d.chainSegs[m.k] : null;
  const H = a ? d.chain.subarray(a.row * HIST_W, d.chainN * HIST_W) : d.hist, n = a ? d.chainN - a.row : d.histN;
  const rv = rowView(H, n);
  return !(measureSpec(IMMEL_FULL, H, n, rv.f, rv.v, null, a ? { ux: a.ux, uy: a.uy, pre: a.pre } : null).score > 0);
}

// ---- Acro: a Cube, and tricks joined with no pause between them ----
//
// A Cube is a full turn on one axis between the two halves of a turn on the
// other: at the full turn's middle the half axis has turned one half and has
// the other to go, both the same way (CUBE.half to CUBE.halfHi), it stands
// still while the full turn passes (CUBE.still), and the quad is right side up
// (the full turn began upside down; a plain roll is upside down there). The
// second half is less than a flip or a roll of its own.
export const CUBE = Object.freeze({ winS: 1.5, half: 1.92, halfHi: 4.712, still: 2.094, up: 0.3, yaw: 2.4 });

// The Cube in a history: 1 a Rubik's Cube (the roll is the full turn), 2 a
// Cubik's Rube (the flip is), 0 none.
export function cubeOf(H, n) {
  const W = HIST_W, C = CUBE;
  for (const full of [2, 1]) {
    const half = 3 - full;
    for (const sg of [1, -1]) for (const w of fullTurns(H, n, full, sg, C.winS)) {
      // The whole of it, not only its quickest 300 degrees.
      const on = (r) => sg * (H[r * W + full] - H[(r - 1) * W + full]) >= JOIN.rate * (H[r * W] - H[(r - 1) * W]);
      let a = w.a, b = w.b;
      while (a > 0 && on(a)) a--;
      while (b < n - 1 && on(b + 1)) b++;
      const all = sg * (H[b * W + full] - H[a * W + full]);
      const at = (k) => { let r = a; while (r < b && sg * (H[r * W + full] - H[a * W + full]) < k * all) r++; return r; };
      const q1 = at(0.25), mid = at(0.5), q3 = at(0.75);
      if (H[mid * W + 7] < C.up || Math.abs(H[q3 * W + half] - H[q1 * W + half]) > C.still) continue;
      if (Math.abs(H[w.b * W + 14] - H[w.a * W + 14]) > C.yaw) continue;
      for (const way of [1, -1]) {
        const one = halfTurn(H, n, half, mid, -1, way), two = halfTurn(H, n, half, mid, 1, way);
        if (one >= C.half && one <= C.halfHi && two >= C.half && two < TURN_MIN) return full === 2 ? 1 : 2;
      }
    }
  }
  return 0;
}

// A Cube flown with a stop in it (Acro): the segment ends at the stop, so the
// whole of it is in the chain. As a merge; null: none, or part of it is paid.
function pausedCube(d) {
  const S = d.chainSegs, W = HIST_W, end = d.chain[(d.chainN - 1) * W];
  if (!d.acro || S.length < 2) return null;
  for (let k = 0; k < S.length - 1; k++) {
    const a = S[k].row, t = end - d.chain[a * W];
    if (S[k].cut || t > MANEUVER_MAX_S || Math.max(d.latePaid, d.paidTo) > d.clock - t + 1e-6) continue;
    const c = cubeOf(d.chain.subarray(a * W, d.chainN * W), d.chainN - a);
    if (c) return { id: c === 1 ? 'rubik' : 'cubik', score: 1, k, segs: S.length - k, t, ms: null, gapBack: 0 };
  }
  return null;
}

// A Cube's half on column col from row mid, back in time (to -1) or on (1),
// turning way's way: how far it turns before it all but stops (JOIN.rate) or
// turns back, once it has turned CUBE.half.
function halfTurn(H, n, col, mid, to, way) {
  const W = HIST_W, h = H[mid * W + col];
  let far = 0;
  for (let r = mid + to; r >= 0 && r < n; r += to) {
    const x = to * way * (H[r * W + col] - h), dt = Math.abs(H[r * W] - H[(r - to) * W]);
    if (far >= CUBE.half && x - far < JOIN.rate * dt) break;
    if (x > far) far = x;
  }
  return far;
}

// The turns of 300 degrees (TURN_MIN) on a history's column col, sg's way, each
// inside win s (and ok(a, b), when given), in order and apart: { a, b }, the
// quickest 300 degrees of each turn, so a lean the same way before it is not
// taken for its start.
const TURN_MIN = 5.236;
function fullTurns(H, n, col, sg, win, ok) {
  const W = HIST_W, q = new Int32Array(n), out = [];
  let cur = null;
  for (let b = 0, h = 0, t = 0; b < n; b++) {
    const x = sg * H[b * W + col];
    let a = -1;
    while (t > h && x - sg * H[q[h] * W + col] >= TURN_MIN) a = q[h++];
    if (a >= 0 && H[b * W] - H[a * W] <= win && !(cur && a < cur.b && H[b * W] - H[a * W] >= cur.t) && (!ok || ok(a, b))) {
      if (cur && a >= cur.b) { out.push(cur); cur = null; }
      cur = { a, b, t: H[b * W] - H[a * W] };
    }
    while (t > h && sg * H[q[t - 1] * W + col] >= x) t--;
    q[t++] = b;
  }
  if (cur) out.push(cur);
  return out;
}

// The flips and rolls in a history, in the order they were done:
// [{ id, dir, a, b, turn }]. A flip: 300 degrees inside FLIP_WIN_S, or a slow
// one (slowTurn). A roll: its fastest 300 degrees at ROLL_RATE or more, so a
// soft finish does not slow it, or one that flies a loop (LOOP_ROLL). Each is upright at both ends, with JOIN.side
// or less of roll or pitch and of yaw in it that is no part of the trick next
// to it, and JOIN.over or less of the next one's in its 300; what is flown before and after it counts neither for nor against it.
// Two that share more than half the shorter one's time are one turn, the first.
// The same trick the same way again with nothing between is not another one.
export const JOIN = Object.freeze({ side: 2.1, over: 2.62, share: 0.5, rate: 1.5 });
const ROLL_RATE = 4.363;
// A roll that flies a loop round nothing (Acro; the owner's ruling: a Side
// Loop's shape with no object in it is a Roll), at whatever rate. winS: its 300
// degrees; turn: how far the path turns, seen along the nose, at least; wide:
// how far it goes from side to side, at least (m); right side up at both ends (a
// stalled roll's second half and the banked turn after it are not one). It
// climbs, climb m at least, and falls fall times that at the most: a roll that
// hooks over and drops is none. The owner's three loops
// turned 262-285 degrees and 3.0-4.8 m wide in 1.4-1.9 s, with 36 degrees of yaw
// at the most; a roll, held still part way round or not, falls through 150-190
// and stays under 1.2 m.
export const LOOP_ROLL = Object.freeze({ winS: 3, turn: 3.84, wide: 2, climb: 1, fall: 2.5, pitch: 1.7, yaw: 1.7 });
function loopRoll(H, a, b) {
  const W = HIST_W, L = LOOP_ROLL, h = H[a * W + 13], lx = -Math.sin(h), ly = Math.cos(h);
  if (!(H[a * W + 7] > 0 && H[b * W + 7] > 0) || most(H, a, b, 1) > L.pitch || most(H, a, b, 14) > L.yaw) return false;
  let top = H[a * W + 6];
  for (let r = a; r <= b; r++) if (H[r * W + 6] > top) top = H[r * W + 6];
  const climb = top - H[a * W + 6];
  if (climb < L.climb || top - H[b * W + 6] > L.fall * climb) return false;
  let turn = 0, was = NaN, s = 0, s0 = 0, s1 = 0;
  for (let r = a + 1; r <= b; r++) {
    const i = r * W, dt = H[i] - H[i - W];
    if (!(dt > 0)) continue;
    const v = H[i + 9] * lx + H[i + 12] * ly, up = (H[i + 6] - H[i - W + 6]) / dt;
    s += v * dt; s0 = Math.min(s0, s); s1 = Math.max(s1, s);
    if (Math.hypot(v, up) < 0.5) continue;
    const g = Math.atan2(up, v);
    if (was === was) turn += unwrapDelta(was, g);
    was = g;
  }
  return Math.abs(turn) >= L.turn && s1 - s0 >= L.wide;
}
// The most column col changes over rows a..b.
function most(H, a, b, col) {
  let lo = Infinity, hi = -Infinity;
  for (let r = a; r <= b; r++) { const x = H[r * HIST_W + col]; if (x < lo) lo = x; if (x > hi) hi = x; }
  return hi - lo;
}
export function flipsAndRolls(H, n) {
  const W = HIST_W, all = [];
  for (const sg of [1, -1]) {
    const quick = fullTurns(H, n, 2, sg, TURN_MIN / ROLL_RATE);
    for (const w of quick) all.push({ id: 'roll', dir: sg, col: 2, ...w });
    for (const w of fullTurns(H, n, 2, sg, LOOP_ROLL.winS, (i, j) => loopRoll(H, i, j))) {
      if (!quick.some((x) => x.a < w.b && x.b > w.a)) all.push({ id: 'roll', dir: sg, col: 2, ...w });
    }
    const fast = fullTurns(H, n, 1, sg, FLIP_WIN_S);
    for (const w of fast) all.push({ id: 'flip', dir: sg, col: 1, ...w });
    for (const w of fullTurns(H, n, 1, sg, SLOW_FLIP.winS, (i, j) => slowTurn(H, n, i, j, sg).ok)) {
      if (!fast.some((x) => x.a < w.b && x.b > w.a)) all.push({ id: 'flip', dir: sg, col: 1, ...w });
    }
  }
  all.sort((x, y) => x.b - y.b);
  const T = (r) => H[r * W];
  const kept = [];
  for (const p of all) {
    // Out to where it is upright.
    let a = p.a, b = p.b;
    while (a > 0 && H[a * W + 7] < 0) a--;
    while (b < n - 1 && H[b * W + 7] < 0) b++;
    if (H[a * W + 7] < 0 || H[b * W + 7] < 0) continue;
    const other = 3 - p.col;
    let s = 0, y = 0, s0 = 0, s1 = 0, y0 = 0, y1 = 0;
    for (let r = a + 1; r <= b; r++) {
      if (all.some((x) => x.col === other && r > x.a && r <= x.b)) continue;
      s += H[r * W + other] - H[(r - 1) * W + other]; y += H[r * W + 14] - H[(r - 1) * W + 14];
      s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const side = s1 - s0, yaw = y1 - y0;
    if (side > JOIN.side || yaw > JOIN.side || most(H, p.a, p.b, other) > JOIN.over) continue;
    const last = kept[kept.length - 1];
    if (last) {
      const share = T(Math.min(last.b, p.b)) - T(Math.max(last.a, p.a));
      if (share > JOIN.share * Math.min(T(last.b) - T(last.a), T(p.b) - T(p.a))) continue;
      if (last.id === p.id && (last.dir === p.dir || p.id === 'roll')) continue;
    }
    // On to where it all but stops turning (JOIN.rate).
    let e = p.b;
    while (e < n - 1 && p.dir * (H[(e + 1) * W + p.col] - H[e * W + p.col]) >= JOIN.rate * (T(e + 1) - T(e))) e++;
    kept.push({ id: p.id, dir: p.dir, a: p.a, b: e, turn: p.dir * (H[e * W + p.col] - H[p.a * W + p.col]), t: T(p.b) - T(p.a) });
  }
  return kept;
}

// The tricks in what was just flown, as calls (the held trick's fields), or
// null: what the segment is called stands. Over the chain, so a flip stopped
// on its way round is there whole. until: only those done by then (clock).
function joined(d, until) {
  const W = HIST_W, whole = d.chainOn && d.chainSegs.length > 0;
  let H = whole ? d.chain : d.hist, n = whole ? d.chainN : d.histN, r0 = 0;
  if (n < 2) return [];
  const t0 = d.clock - H[(n - 1) * W];
  // From where a stopped flip called late (finishLoop) ended.
  while (r0 < n - 1 && t0 + H[r0 * W] < d.latePaid - 1e-6) r0++;
  if (r0) { H = H.subarray(r0 * W, n * W); n -= r0; }
  const out = [];
  for (const p of flipsAndRolls(H, n)) {
    const from = t0 + H[p.a * W], at = t0 + H[p.b * W];
    if (at > until || from < d.paidTo - 1e-6) continue;
    const def = BY_ID[p.id];
    out.push({
      id: p.id, dir: p.dir, from, at, loops: 0, pole: 0, obj: 0, gapBack: 0, sloppy: 0, bump: 0, merge: null, cont: 0, end: at,
      row: whole ? p.b + r0 : -1,
      why: trickName(p.id, p.dir, 1) + '  ' + def.tier + '  ' + def.points + '\n  ' + Math.round(p.turn * 180 / PI) + ' degrees, its fastest 300 in ' + p.t.toFixed(2) + ' s',
    });
  }
  return out;
}

// ---- Compound tricks across segments ----
//
// A trick the segmentation split at a pause (the Maverick's pull and its
// glide back, say) is one trick: the detector keeps one history across
// consecutive segments while each pause between them is under MERGE_GAP_S
// and none of them scored (d.chain), and when a segment finishes it scores
// the merge tricks (PHASE_SPECS merge) over the run from each earlier
// segment's start to now, at most MANEUVER_MAX_S (mergeFeat).

// What the phase matcher's segment terms read, from history rows 0..n-1:
// f: { dur, pitch, upEnd }; v: { pathP, pathR, loopRise, drop, head,
// against, invAg }, as the features count them.
export function rowView(H, n) {
  const W = HIST_W, e = (n - 1) * W;
  let pathP = 0, pathR = 0, altMax = H[6], aN = 0, agN = 0, iN = 0, iAg = 0;
  for (let r = 0; r < n; r++) {
    const o = r * W;
    if (r) { pathP += Math.abs(H[o + 1] - H[o - W + 1]); pathR += Math.abs(H[o + 2] - H[o - W + 2]); }
    if (H[o + 6] > altMax) altMax = H[o + 6];
    const dot = H[o + 8];
    if (dot === dot) {
      aN++; if (dot < -0.18) agN++;
      if (H[o + 7] < -0.2) { iN++; if (dot < -0.18) iAg++; }
    }
  }
  return {
    f: { dur: H[e] - H[0], pitch: H[e + 1] - H[1], upEnd: H[e + 7] },
    v: {
      pathP, pathR, loopRise: altMax - H[6], drop: H[6] - H[e + 6],
      head: Math.abs(unwrapDelta(H[13], H[e + 13])),
      against: aN ? agN / aN : 0, invAg: iN ? iAg / iN : 0,
    },
  };
}

// The merge tricks over the chain: for each earlier segment's start, the run
// from there to now; the best (by classifyFeat's ranking, at its pick
// floor), or null. { id, score, k, segs, t, ms }.
export function mergeFeat(d) {
  const S = d.chainSegs, n = d.chainN, W = HIST_W;
  if (!S || S.length < 2 || n < 2) return null;
  let best = null, bestSc = 0;
  for (let k = 0; k < S.length - 1; k++) {
    const a = S[k].row;
    const sub = d.chain.subarray(a * W, n * W), len = n - a;
    const rv = rowView(sub, len);
    if (rv.f.dur > MANEUVER_MAX_S + 1e-6) continue;
    const ctx = { ux: S[k].ux, uy: S[k].uy, pre: S[k].pre };
    for (const id in PHASE_SPECS) {
      const spec = phaseSpec(id, d.acro);
      if (!spec.merge || S[k].cut || (d.acro && GATE_ONLY[id])) continue;
      const r = measureSpec(spec, sub, len, rv.f, rv.v, null, ctx);
      const sc = r.score + (SPEC[id] || 0) * (r.score > 0.15 ? 1 : 0);
      if (r.score >= 0.42 && sc > bestSc) {
        bestSc = sc;
        best = { id, score: r.score, k, segs: S.length - k, t: rv.f.dur, ms: r.ms, gapBack: S[k].gapBack ? 1 : 0 };
      }
    }
  }
  return best;
}

// One row of the chain for this step: the chain's own time and its pitch,
// roll, turn about the vertical, body yaw and twist, summed from its first
// step.
function chainPush(d, dr, dp, dv, dy, dtw, step, alt, wx, wz, upZ, vx, vy, vz, head) {
  if (d.chainN >= HIST_CAP) { d.chainOn = 0; return; }
  const W = HIST_W, i = d.chainN * W, ws = d.ws || 3.5;
  if (d.chainN) { d.cT += step; d.cP += dp; d.cR += dr; d.cV += dv; d.cY += dy; d.cTw += dtw; }
  const H = d.chain;
  H[i] = d.cT; H[i + 1] = d.cP; H[i + 2] = d.cR; H[i + 3] = d.cV;
  H[i + 4] = wx / ws; H[i + 5] = wz / ws; H[i + 6] = alt; H[i + 7] = upZ;
  H[i + 8] = noseDot(d, vx, vy, vz); H[i + 9] = vx; H[i + 10] = objFlags(d.clr);
  H[i + 11] = d.cGapN; H[i + 12] = vy; H[i + 13] = head;
  H[i + 14] = d.cY; H[i + 15] = d.cTw;
  d.chainN += 1;
}

// The chain from its row r on, as one segment no merge trick begins with.
// 0 when nothing is left.
function chainCut(d, r) {
  if (r >= d.chainN - 1) return 0;
  d.chain.copyWithin(0, r * HIST_W, d.chainN * HIST_W);
  d.chainN -= r;
  d.chainSegs = [{ ...d.chainSegs[d.chainSegs.length - 1], row: 0, cut: 1 }];
  return 1;
}

// A segment begins: the chain goes on if the last one ended under
// MERGE_GAP_S ago unscored, else starts again; segments that began more than
// MANEUVER_MAX_S ago drop off its front.
function chainBegin(d, f, head) {
  if (!d.chainOn || d.chainGap >= MERGE_GAP_S) {
    d.chainN = 0; d.cT = 0; d.cP = 0; d.cR = 0; d.cV = 0; d.cY = 0; d.cTw = 0; d.cGapN = 0;
    d.chainSegs = [];
  } else if (d.chainSegs.length) {
    const W = HIST_W, now = d.chainN ? d.chain[(d.chainN - 1) * W] : 0;
    let k = 0;
    while (k < d.chainSegs.length && now - d.chain[d.chainSegs[k].row * W] > MANEUVER_MAX_S) k++;
    if (k) {
      const r0 = k < d.chainSegs.length ? d.chainSegs[k].row : d.chainN;
      d.chain.copyWithin(0, r0 * W, d.chainN * W);
      d.chainN -= r0;
      d.chainSegs = d.chainSegs.slice(k);
      for (const s of d.chainSegs) s.row -= r0;
    }
  }
  d.chainOn = 1;
  d.chainGap = 0;
  d.chainSegs.push({ row: d.chainN, ux: f.u0x, uy: f.u0y, pre: f.alt1s, gapIn: f.gapIn, gapInFin: f.gapInFin, gapBack: 0, head });
}

// The altitude seconds ago (the detector's altitude ring, ALT_RING steps):
// the newest sample at least that old, or the oldest kept.
function altAgo(d, ago) {
  const n = d.altN;
  if (!n) return NaN;
  const want = d.clock - ago;
  for (let k = 1; k <= n; k++) {
    const i = (d.altI - k + ALT_RING) % ALT_RING;
    if (d.altT[i] <= want) return d.altA[i];
  }
  return d.altA[(d.altI - n + ALT_RING) % ALT_RING];
}

export function featView(f) {
  const absP = Math.abs(f.pitch), absR = Math.abs(f.roll), absY = Math.abs(f.yaw);
  const head = Math.abs(unwrapDelta(f.head0, f.head1));
  const span = f.altMax - f.altMin;
  const drop = f.alt0 - f.alt1;
  const align = f.alignN || 0;
  const follow = align ? f.followN / align : 0;
  const against = align ? f.againstN / align : 0;
  const inv = f.dur > 0 ? f.invT / f.dur : 0;
  const hEnd = Math.hypot(f.h1x - f.h0x, f.h1z - f.h0z);
  const close = hEnd / Math.max(f.travelH, 0.35);
  const meanDot = align ? f.followSum / align : 0;
  const invA = f.invAlignN || 0;
  const invFol = invA ? f.invFollowN / invA : 0;
  const invAg = invA ? f.invAgainstN / invA : 0;
  const pathP = f.pathP || 0, pathR = f.pathR || 0, pathY = f.pathY || 0;
  const n = f.n || 1;
  const under = f.underN / n;
  const over = f.overN / n;
  const obj = f.objNearN / n;
  const objOrbit = (f.objOrbitN || 0) / n;
  const opp = (f.n && f.oppRY) ? f.oppRY / f.n : 0;
  const front = f.pitch > 0 ? 1 : 0;
  const rad = f.radMax || 0;
  // Rotation windows: the flip's size and way (+1 front: pitch rising, nose
  // down; -1 back), the roll's size and mean rate between its two ends.
  const flipUp = f.flipUp || 0, flipDn = f.flipDn || 0;
  const flipSpan = flipUp >= flipDn ? flipUp : flipDn;
  // A slow Flip (slowFlip) goes the way its own window turned.
  const flipDir = flipSpan < 5.236 && f.slowFlip ? (f.slowFlip > 0 ? 1 : -1) : flipUp >= flipDn ? 1 : -1;
  const rollUp = f.rollUp || 0, rollDn = f.rollDn || 0;
  const rollSpan = rollUp >= rollDn ? rollUp : rollDn;
  const rollT = rollUp >= rollDn ? (f.rollUpT || 0) : (f.rollDnT || 0);
  const rollRate = rollT > 0 ? rollSpan / rollT : 0;
  // Powerloop: the loop window's size and way, and the loops in the segment.
  const loopUp = f.loopUp || 0, loopDn = f.loopDn || 0;
  const loopSpan = loopUp >= loopDn ? loopUp : loopDn;
  const loopDir = loopUp >= loopDn ? 1 : -1;
  const loops = loopCount(f.loopTot || 0);
  // Path: the climb above the entry, how far it came back down below the
  // entry after the top (negative: it stayed above), and the velocity's turn
  // the way the loop turns.
  const loopRise = f.altMax - f.alt0;
  const loopRet = f.alt0 - (f.postMin == null ? f.altMax : f.postMin);
  const loopSweep = loopDir > 0 ? -(f.sweep || 0) : (f.sweep || 0);
  // Trippy: the yaw's size and mean rate between its two ends.
  const yawUp = f.yawUp || 0, yawDn = f.yawDn || 0;
  const yawSpan = yawUp >= yawDn ? yawUp : yawDn;
  const yawT = yawUp >= yawDn ? (f.yawUpT || 0) : (f.yawDnT || 0);
  const yawRate = yawT > 0 ? yawSpan / yawT : 0;
  // Orbit: the same inside ORBIT_WIN_S.
  const slowUp = f.slowUp || 0, slowDn = f.slowDn || 0;
  const slowSpan = slowUp >= slowDn ? slowUp : slowDn;
  const slowT = slowUp >= slowDn ? (f.slowUpT || 0) : (f.slowDnT || 0);
  const slowRate = slowT > 0 ? slowSpan / slowT : 0;
  // Ham: the turn about the vertical while inverted, the larger way.
  const invYaw = Math.max(f.invYawUp || 0, f.invYawDn || 0);
  return {
    absP, absR, absY, head, span, drop, follow, against, inv, close, hEnd, meanDot,
    invFol, invAg, pathP, pathR, pathY, under, over, obj, objOrbit, opp, front, rad,
    flipSpan, flipDir, rollSpan, rollRate, loopSpan, loopDir, loops, loopRise, loopRet, loopSweep,
    yawSpan, yawRate, slowSpan, slowRate, invYaw,
  };
}

// How many loops a turn of pitch (rad, one way) holds: one from LOOP_MIN
// (300 degrees), two from LOOP_TWO (600), then one more per further 360.
export function loopCount(tot) {
  if (!(tot >= LOOP_MIN)) return 0;
  if (tot < LOOP_TWO) return 1;
  return 2 + Math.floor((tot - LOOP_TWO) / TAU + 1e-9);
}

const _cls = { id: null, why: '', best: 0, second: 0, secondId: '' };
const _sc = Object.create(null);

// A trick's name as the pilot sees it: a Flip says which way it went, a
// Powerloop how many loops (Double Powerloop from two).
export function trickName(id, dir, loops) {
  if (id === 'flip') return dir < 0 ? 'Back Flip' : 'Front Flip';
  if (id === 'powerloop' && loops >= 2) {
    return (loops === 2 ? 'Double' : loops === 3 ? 'Triple' : loops + '×') + ' Powerloop';
  }
  const def = BY_ID[id];
  return def ? def.name : id;
}

function whyLine(id, f, v, secondId, second) {
  const def = BY_ID[id];
  const deg = (r) => Math.round(r * 180 / PI);
  return trickName(id, v.flipDir, v.loops)
    + (def ? ('  ' + def.tier + '  ' + trickPoints(id, false, !!f.cube)) : '')
    + '\n  P' + deg(f.pitch) + ' R' + deg(f.roll) + ' Y' + deg(f.yaw)
    + '  flip=' + deg(v.flipSpan) + ' roll=' + deg(v.rollSpan) + '@' + deg(v.rollRate) + '/s'
    + ' loop=' + deg(v.loopSpan) + ' rise=' + v.loopRise.toFixed(1) + ' sweep=' + deg(v.loopSweep)
    + '  fol=' + v.follow.toFixed(2) + ' ag=' + v.against.toFixed(2)
    + '  span=' + v.span.toFixed(1) + ' hd=' + deg(v.head)
    + '  inv=' + v.inv.toFixed(2) + ' cl=' + v.close.toFixed(2)
    + '  obj=' + v.obj.toFixed(2) + ' orb=' + (v.objOrbit || 0).toFixed(2)
    + ' rad=' + v.rad.toFixed(1)
    + (secondId ? '  (' + secondId + ' ' + second.toFixed(2) + ')' : '');
}

export function classifyFeat(f, out) {
  const o = out || _cls;
  o.id = null; o.why = ''; o.best = 0; o.second = 0; o.secondId = '';
  if (!f || f.n < 4 || f.dur < 0.12) return o;
  const v = featView(f);
  const absP = v.absP, absR = v.absR, absY = v.absY;
  const tiny = absP < 1.7 && absR < 1.7 && absY < 1.7
    && v.pathP < 1.6 && v.pathR < 1.6 && v.pathY < 1.6 && v.inv < 0.35;
  if (tiny) return o;

  const tR = f.tRoll90 < 90 ? f.tRoll90 : (f.tRoll180 < 90 ? f.tRoll180 : 99);
  const tP = f.tPitch90 < 90 ? f.tPitch90 : (f.tPitch180 < 90 ? f.tPitch180 : 99);
  const tY = f.tYaw90 < 90 ? f.tYaw90 : (f.tYaw180 < 90 ? f.tYaw180 : 99);
  const rollFirst = (tR < 90 && tP < 90) ? (tP - tR) : (tR < 90 && tP >= 90 ? 0.5 : -0.5);
  const pitchFirst = -rollFirst;
  const yawFirst = (tY < 90 && tR < 90) ? (tR - tY) : (tY < 90 && tR >= 90 ? 0.5 : -0.4);
  const objU = Math.max(v.under, f.under0 ? 0.35 : 0);

  _sc.rubik = mul(
    atLeast(v.pathP, 5.2, 0.7),
    atLeast(v.pathR, 5.2, 0.7),
    atLeast(absP, 4.4, 0.6),
    atLeast(absR, 4.4, 0.6),
    atLeast(pitchFirst, 0.0, 0.12),
    atLeast(v.inv, 0.12, 0.08),
    atMost(absY, 2.4, 0.7),
  );
  _sc.cubik = mul(
    atLeast(v.pathP, 5.2, 0.7),
    atLeast(v.pathR, 5.2, 0.7),
    atLeast(absP, 4.4, 0.6),
    atLeast(absR, 4.4, 0.6),
    atLeast(rollFirst, 0.0, 0.12),
    atLeast(v.inv, 0.12, 0.08),
    atMost(absY, 2.4, 0.7),
  );
  // Acro: a Cube is judged by where its full turn sits (cubeOf).
  if (f.cube) { _sc.rubik = f.cube === 1 ? 1 : 0; _sc.cubik = f.cube === 2 ? 1 : 0; }
  {
    // Trippy Spin: >= 360 degrees of turn about the vertical at >= 150 deg/s
    // between its two ends, while the path orbits a centre over the whole
    // spin: it curves at a radius of 0.3 m or more (no upper limit: the
    // distance does not decide it), its direction turns a full turn or more,
    // one way (80 % of its turning), at >= 1 m/s, and 70 % of it or more
    // tilted back round the centre or inverted (TRIPPY_TAIL): the picture
    // upside down, whatever the cam tilt. An upright orbit is an Orbit.
    // Rolling or not (no roll term); no object needed (one at the centre
    // earns TRIPPY_POLE_MUL).
    _sc.trippy = mul(
      atLeast(v.yawSpan, 6.2832, 0),
      atLeast(v.yawRate, 2.618, 0),
      atLeast(f.orbitR, 0.3, 0),
      atLeast(f.orbitSweep, 6.2832, 0),
      atLeast(f.orbitTurn, 0.8, 0),
      atLeast(f.orbitSpd, 1.0, 0),
      atLeast(f.orbitTail, 0.7, 0),
    );
    // Orbit: the upright orbit, the nose and camera on the centre, at its own
    // rate: >= 360 degrees about the vertical inside ORBIT_WIN_S at >= 90
    // deg/s, the path orbiting a centre as Trippy's over the whole orbit, and
    // 30 % of it or less tilted back or inverted (ORBIT_TAIL). One orbit cut
    // into segments scores once (finishManeuver).
    _sc.orbit = mul(
      atLeast(v.slowSpan, 6.2832, 0),
      atLeast(v.slowRate, 1.571, 0),
      atLeast(f.orbit2R, 0.3, 0),
      atLeast(f.orbit2Sweep, 6.2832, 0),
      atLeast(f.orbit2Turn, 0.8, 0),
      atLeast(f.orbit2Spd, 1.0, 0),
      atMost(f.orbit2Tail, 0.3, 0),
    );
    // Ham Spin, the inverted yaw spin: >= 300 degrees of turn about the
    // vertical counted only while inverted (up-Z < HAM_UPZ). A half flip in
    // and a half flip out are allowed: they turn little about the vertical,
    // and the segment is one Ham, not a Flip. A flip or roll that only passes
    // through inverted turns little about the vertical there. An inverted
    // orbit is a Trippy, a full Roll a Roll (the re-labels below).
    _sc.ham = mul(
      atLeast(v.invYaw, 5.236, 0),
    );
  }
  _sc.sideloop = mul(
    atLeast(Math.max(absR, v.pathR), 3.2, 0.7),
    atLeast(Math.max(absY, v.pathY), 1.15, 0.4),
    atLeast(v.span, 1.5, 0.5),
    atLeast(v.inv, 0.10, 0.08),
    atMost(absP, 2.4, 0.6),
    atMost(v.opp, 0.45, 0.15),
    atLeast(yawFirst, 0.0, 0.14),
    atLeast(f.dur, 0.45, 0.12),
    atLeast(f.spdPeak, 1.2, 0.4),
    atMost(v.close, 1.15, 0.15),
    Math.max(atLeast(objU, 0.08, 0.08), 0.58),
  );
  // Acro (f.cube is 0 on Angle only): the loop gate calls it (sideStep).
  if (f.cube) _sc.sideloop = 0;
  _sc.juicyflick = mul(
    atLeast(f.pitch, 2.0, 0.5),
    inBand(absP, 2.2, 4.6, 0.45),
    inBand(absR, 2.0, 4.6, 0.45),
    atLeast(pitchFirst, 0.02, 0.10),
    atLeast(v.inv, 0.08, 0.06),
    atMost(absY, 2.2, 0.6),
    atMost(v.pathP, 6.2, 0.8),
    atMost(v.pathR, 5.4, 0.6),
  );
  _sc.snapback = mul(
    atLeast(-f.pitch, 2.0, 0.5),
    inBand(absP, 2.2, 4.6, 0.45),
    inBand(absR, 2.0, 4.6, 0.45),
    atLeast(pitchFirst, 0.02, 0.10),
    atLeast(v.inv, 0.08, 0.06),
    atMost(absY, 2.2, 0.6),
    atMost(v.pathP, 6.2, 0.8),
    atMost(v.pathR, 5.4, 0.6),
  );
  // The phase matcher's tricks (PHASE_SPECS): each score is the matcher's,
  // set when the segment finished (phaseFeat). atLeast(x, 1, 1) is x itself
  // on 0-1.
  // Half Matty: a Matty's first 180 +- 45 degrees of forward pitch, climbing
  // 1 m over an object, inverted behind it.
  _sc.halfmatty = mul(
    atLeast(f.phHMatty, 1, 1),
  );
  // Half Mavvy: forward pitch, a half roll between its halves, forward on to
  // upright; 330-450 degrees of it, climbing 3 m, 2 s or longer. Above
  // Maverick and Matty.
  _sc.halfmavvy = mul(
    atLeast(f.phHMavvy, 1, 1),
  );
  // Immelmann: a back pitch of 180 +- 45 climbing 1 m, a half roll; upright,
  // the heading reversed, out higher than in. The Split-S's mirror.
  _sc.immelmann = mul(
    atLeast(f.phImmel, 1, 1),
  );
  // Matty: 250-400 degrees of forward pitch over an object, climbed into
  // (1 m from 1.0 s before), flown against the nose, upright at the end.
  _sc.matty = mul(
    atLeast(f.phMatty, 1, 1),
  );
  // Split-S: a half roll, then a back pitch of 69-258, dropping 0.35 m.
  _sc.splits = mul(
    atLeast(f.phSplits, 1, 1),
  );
  // Flip: >= 300 degrees of pitch inside FLIP_WIN_S, at any speed and any
  // travel, with roll and yaw limits (PHASE_SPECS.flip); front or back by the
  // way the pitch turned (v.flipDir).
  _sc.flip = mul(
    atLeast(f.phFlip, 1, 1),
  );
  // Roll: >= 300 degrees of roll inside ROLL_WIN_S at a mean rate of at
  // least 250 deg/s between its two ends. Slower turns are not tricks.
  _sc.roll = mul(
    atLeast(v.rollSpan, 5.236, 0),
    atLeast(v.rollRate, 4.363, 0),
    atMost(absP, 1.85, 0.6),
    atMost(absY, 2.05, 0.6),
  );
  // Yaw Spin: a full turn (issue 383 item 8), YAW_SPIN_MIN and up.
  _sc.yawspin = mul(
    atLeast(absY, 6.196, 0),
    atMost(absP, 1.05, 0.40),
    atMost(absR, 1.05, 0.40),
    atMost(v.pathR, 1.25, 0.40),
    atMost(v.pathP, 1.25, 0.40),
    atLeast(f.upMin, 0.25, 0.15),
  );

  let best = 0, bestId = '', second = 0, secondId = '';
  for (let i = 0; i < CLASS_IDS.length; i++) {
    const id = CLASS_IDS[i];
    const sc = (_sc[id] || 0) + (SPEC[id] || 0) * ((_sc[id] || 0) > 0.15 ? 1 : 0);
    if (sc > best) {
      second = best; secondId = bestId;
      best = sc; bestId = id;
    } else if (sc > second) {
      second = sc; secondId = id;
    }
  }
  o.best = best; o.second = second; o.secondId = secondId;
  if (best < 0.42 || !bestId) {
    // A flip's rotation is never nothing: with no trick ahead of it (its
    // roll or yaw too big for Flip's own terms), it is a Flip.
    if (v.flipSpan >= 5.236) {
      o.id = 'flip';
      o.why = whyLine('flip', f, v, secondId, second);
      return o;
    }
    // Nor is a slow or stalled one (Acro only: SLOW_FLIP). Behind every
    // trick: it pays only what nothing else took.
    if (f.slowFlip) {
      o.id = 'flip';
      o.why = whyLine('flip', f, v, secondId, second) + '  slow=' + Math.round(Math.abs(f.slowFlip) * 180 / PI);
      return o;
    }
    // Angle only (f.cube is 0 there and never on Acro).
    if (!f.cube && v.drop >= 3.2 && f.spdPeak > 8 && f.vzMin < -6.2 && absP < 3.2 && absR < 2.2 && v.pathY < 2.0) {
      o.id = 'dive';
      o.why = whyLine('dive', f, v, '', 0);
      return o;
    }
    return o;
  }
  if (bestId === 'flip' && _sc.matty > 0.55 && f.pitch > 0) { bestId = 'matty'; best = _sc.matty; }
  if (bestId === 'yawspin' && _sc.ham > 0.42) { bestId = 'ham'; best = _sc.ham; }
  if (bestId === 'ham' && _sc.trippy > 0.42) { bestId = 'trippy'; best = _sc.trippy; }
  if (bestId === 'ham' && _sc.roll > 0.42) { bestId = 'roll'; best = _sc.roll; }
  if (bestId === 'yawspin' && _sc.trippy > 0.42) { bestId = 'trippy'; best = _sc.trippy; }
  if (bestId === 'roll' && _sc.sideloop > 0.4) { bestId = 'sideloop'; best = _sc.sideloop; }
  if (bestId === 'yawspin' && _sc.sideloop > 0.4) { bestId = 'sideloop'; best = _sc.sideloop; }
  if (bestId === 'matty' && absR > 2.1 && pitchFirst > 0.02 && _sc.juicyflick > 0.3) { bestId = 'juicyflick'; best = _sc.juicyflick; }
  if (bestId === 'juicyflick' && rollFirst > 0.04 && _sc.halfmatty > 0.35) { bestId = 'halfmatty'; best = _sc.halfmatty; }
  if (bestId === 'snapback' && rollFirst > 0.04 && _sc.splits > 0.35) { bestId = 'splits'; best = _sc.splits; }
  if (bestId === 'juicyflick' && _sc.rubik > _sc.juicyflick + 0.04) { bestId = 'rubik'; best = _sc.rubik; }
  if (bestId === 'snapback' && _sc.cubik > _sc.snapback + 0.04) { bestId = 'cubik'; best = _sc.cubik; }
  if (bestId === 'rubik' && !f.cube && rollFirst > 0.06) { bestId = 'cubik'; best = Math.max(_sc.cubik, best); }
  if (bestId === 'cubik' && !f.cube && pitchFirst > 0.06) { bestId = 'rubik'; best = Math.max(_sc.rubik, best); }
  o.id = bestId;
  o.best = best;
  o.why = whyLine(bestId, f, v, secondId, second);
  return o;
}

// ---- The Cradle: a path event round a post ----
// The owner's Cradle (2026-11-20): a post close by (a pole, a column, a
// tree, a chair or table leg; never a wall, a floor or a ceiling). The quad
// passes it flying forward with the post on one side, pitches the nose up
// (never over the top), and passes it again travelling backwards, against
// the nose, with the post on the other side. Both passes round a post make a
// Cradle however far the nose comes up short of over the top; the Maverick
// is the open-air move. The Cradle is called at the second pass, with no
// wait, whatever a rotation segment is doing: an open segment closes there
// as the Cradle (its pull and push were the Cradle's), and a trick that
// finished while it was half flown (a Maverick's pull and push round the
// post) waits for it: the Cradle replaces it, or it is called when the
// Cradle comes to nothing. A touch, a crash, a disarm or a respawn between
// the passes voids it: a Cradle that ends in a crash does not score.
//
// A post: a group of boxes (groupBoxes) postW across or less, its short side
// postRatio of its long side or more, and either postH tall or more and
// standing (its foot within floorM of the floor, or on a box's top: a pole,
// a column, a tree; not a chain hanging from a header), or a leg: legH tall
// or more, on the floor, and slender (legK times its width or taller: a
// chair's, a table's or a stool's leg; not a pot, a nightstand or a mower).
// The two tiers keep the House's 28 furniture legs (0.36-0.90 m) and its 24
// tall posts (the yard's included), and no clutter on any map (the census of
// 2026-11-20: nothing floor-standing and slender under 0.34 m; the mower
// 0.35 m, but 0.5 wide).
//
// A pass: the post's centre crossing the line square to a level direction
// through the quad, with hyst of hysteresis, the quad within `over` of the
// post's height (beside it: not over a table or under a beam). Pass one:
// flying forward (level speed fwdSpd or more, within fwdDeg of the nose's
// level heading), the travel turned less than turnDot since the post was
// last ahead, the post outLat or less to the side in the frame of the nose's
// level heading then (F1), and no touch in the touchS before. Between the
// passes: the nose's elevation reaches noseUp; its pitch in F1's vertical
// plane never passes overTop (over the top); and the quad does not turn
// round (an orbit or a Trippy round the post turns it with the path): its
// net turn about the vertical never past yawTurn either way (a roll about
// the nose counts sin(nose) of itself), and it is not still turning at the
// second pass (yawRecent or less about the vertical in the yawWin before
// it: a Trippy over 180 deg/s yaws through it). Between the passes the
// nose's level heading is judged only through over the top (the nose up,
// its pitch in F1's plane past 90 is the heading more than 90 off F1), and
// logged (its most off F1 while it is under yawEl up): with the nose 50-65
// degrees up a yaw at the top (or a pull while banked) swings it far, a
// body yaw turning the heading about 1/cos(nose) of itself and the quad
// about the vertical cos(nose) of it; 56 and 58 degrees off F1 on two of
// the owner's Cradles that turned 40 and 27 about the vertical. Pass two,
// within maxS: the post's centre back across the line square to F1 (the
// post ahead again: the quad went back past it), on the other side, backLat
// out or less; travelling back along F1 at backSpd or more and backDeg or
// more off the nose's level heading (off F1 when the nose is over 60
// degrees from level, its heading within 90 of F1 and the level travel
// behind square of it: the heading is then a wobble; else off the heading:
// a turnaround, a hammerhead or a Split-S comes back nose side first; past
// 75 from level the heading is undefined, a void); not upside down (up-Z
// upZ or more; no cap on the nose but over the top). A pass back the other
// way flown forward is a first pass of its own. A touch (the quad's centre
// within hitM of the post, or of any box: the floor contact the detector
// reads is under the quad, so a clip on a post's side never sets it), a
// crash, a disarm or a respawn voids it. Posts are looked at within `near`
// (level). The owner's 18 Cradles (dumps 1 and 2 and fly 3, 2026-11-20,
// replayed through the gate: the attempt-log test): first pass 0.14-1.41 m
// out; nose up 39-77 deg; 11-40 deg of net turn about the vertical on fly 3
// (the dumps log positions only: their heading turned 7-38), against 63-80
// by the second pass for slow orbits round a post with the nose turning
// with the path 15-30 behind the radial (kinematic, the debug test; further
// behind, from 39, they turn 55 or less and most are Cradles, as with the
// old heading rule; at Trippy speed those 34-38 behind stay Trippies, the
// cap voiding the Cradle first: at 60 the Cradle would cut them short); 21
// deg of yaw at most in the
// quarter second before the second pass (the dumps' heading; 8 on fly 3;
// the Trippies a nose lag makes Cradles of, on the js core: 57-89); second
// pass 0.42-2.47 m out, 3.35-7.21 m/s back, 123-179 deg off the nose, up-Z
// 0.45 or more; 0.79-1.44 s apart.
export const CRADLE = Object.freeze({
  postW: 0.5, postRatio: 0.6, postH: 1.0, legH: 0.31, legK: 3, floorM: 0.05, cellM: 0.03,
  near: 4, hyst: 0.1, turnDot: 0.7, over: 0.05,
  fwdSpd: 1.0, fwdDeg: 60, outLat: 2.0,
  noseUp: 25, overTop: 90, yawEl: 70, yawTurn: 55, yawRecent: 45, yawWin: 0.25,
  backLat: 3.0, backSpd: 1.5, backDeg: 115, upZ: 0, maxS: 2.5,
  contact: 0.08, hitM: 0.06, touchS: 0.3,
});

// Boxes as objects: union the boxes face to face (touching on one axis
// within cellM, or 12 % of the smaller box's least extent, both thicker than
// that there) whose faces match (each overlap 80 % of the larger's on the
// other two). A sweep along x. B: n boxes (x0 y0 z0 x1 y1 z1 each; a NaN x0
// for a box to skip). Returns each box's object (obj), each object's bounds
// (box, 6 per object) and box count (cnt), and the object count (n).
export function groupBoxes(B, n, cellM) {
  const cm = cellM > 0 ? cellM : CRADLE.cellM;
  const par = new Int32Array(n);
  const least = (a) => Math.min(B[a + 3] - B[a], B[a + 4] - B[a + 1], B[a + 5] - B[a + 2]);
  for (let i = 0; i < n; i++) par[i] = i;
  const root = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const ord = [];
  for (let i = 0; i < n; i++) if (B[i * 6] === B[i * 6]) ord.push(i);
  ord.sort((a, b) => B[a * 6] - B[b * 6]);
  for (let u = 0; u < ord.length; u++) {
    const a = ord[u] * 6, la = least(a), tolA = Math.max(cm, 0.12 * la);
    for (let v = u + 1; v < ord.length; v++) {
      const b = ord[v] * 6;
      if (B[b] > B[a + 3] + tolA) break;
      const tol = Math.max(cm, 0.12 * Math.min(la, least(b)));
      let touch = -1, ok = 1;
      for (let ax = 0; ax < 3 && ok; ax++) {
        const ea = B[a + 3 + ax] - B[a + ax], eb = B[b + 3 + ax] - B[b + ax];
        const o = Math.min(B[a + 3 + ax], B[b + 3 + ax]) - Math.max(B[a + ax], B[b + ax]);
        if (Math.abs(o) <= tol && ea > tol && eb > tol) { if (touch >= 0) ok = 0; else touch = ax; }
        else if (o < -tol) ok = 0;
        else if (o < 0.8 * Math.max(ea, eb) - 1e-9) ok = 0;
      }
      if (ok && touch >= 0) { const ra = root(ord[u]), rb = root(ord[v]); if (ra !== rb) par[rb] = ra; }
    }
  }
  const obj = new Int32Array(n);
  const idOf = new Map();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    if (!idOf.has(r)) idOf.set(r, idOf.size);
    obj[i] = idOf.get(r);
  }
  const m = idOf.size;
  const box = new Float64Array(m * 6).fill(NaN);
  const cnt = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    if (B[i * 6] !== B[i * 6]) continue;
    const o = obj[i] * 6;
    cnt[obj[i]]++;
    for (let ax = 0; ax < 3; ax++) {
      if (!(box[o + ax] <= B[i * 6 + ax])) box[o + ax] = B[i * 6 + ax];
      if (!(box[o + 3 + ax] >= B[i * 6 + 3 + ax])) box[o + 3 + ax] = B[i * 6 + 3 + ax];
    }
  }
  return { obj, box, cnt, n: m };
}

// Is an object's bounds (x0 y0 z0 x1 y1 z1, m, z up) a post? rests: its foot
// on a box's top (cradlePostList finds it).
export function isPost(x0, y0, z0, x1, y1, z1, rests) {
  const C = CRADLE;
  const w = Math.max(x1 - x0, y1 - y0), w2 = Math.min(x1 - x0, y1 - y0), h = z1 - z0;
  if (!(w <= C.postW && w2 >= C.postRatio * w)) return false;
  const floor = z0 <= C.floorM;
  if (h >= C.postH) return floor || !!rests;
  return h >= C.legH && floor && h >= C.legK * w;
}

// The posts among the objects (groupBoxes' over the boxes B, n of them):
// each [x0, y0, z0, x1, y1, z1, obj]. An object off the floor rests when a
// box of another object has its top within cellM of the object's foot,
// under it.
export function cradlePostList(B, n, grp) {
  const C = CRADLE, X = grp.box, out = [];
  for (let o = 0; o < grp.n; o++) {
    const k = o * 6;
    if (X[k] !== X[k]) continue;
    const x0 = X[k], y0 = X[k + 1], z0 = X[k + 2], x1 = X[k + 3], y1 = X[k + 4], z1 = X[k + 5];
    const w = Math.max(x1 - x0, y1 - y0), w2 = Math.min(x1 - x0, y1 - y0);
    if (!(w <= C.postW && w2 >= C.postRatio * w)) continue;
    let rests = false;
    if (z0 > C.floorM && z1 - z0 >= C.postH) {
      for (let i = 0; i < n && !rests; i++) {
        const j = i * 6;
        if (B[j] !== B[j] || grp.obj[i] === o) continue;
        rests = Math.abs(B[j + 5] - z0) <= C.cellM
          && Math.min(x1, B[j + 3]) - Math.max(x0, B[j]) > 1e-6 && Math.min(y1, B[j + 4]) - Math.max(y0, B[j + 1]) > 1e-6;
      }
    }
    if (isPost(x0, y0, z0, x1, y1, z1, rests)) out.push([x0, y0, z0, x1, y1, z1, o]);
  }
  return out;
}

// The colliders (THREE.Box3, scene units) as sim-core boxes (x0 y0 z0 x1 y1
// z1, m: x forward, y left, z up; wx = -y, wz = -x), into B (6 per box).
export function simBoxes(cols, ws, B) {
  const n = cols && cols.length ? cols.length : 0;
  const out = B && B.length >= n * 6 ? B : new Float64Array(n * 6);
  for (let i = 0; i < n; i++) {
    const b = cols[i], k = i * 6;
    if (!b || !b.min || !b.max) { out[k] = NaN; continue; }
    out[k] = -b.max.z / ws; out[k + 1] = -b.max.x / ws; out[k + 2] = b.min.y / ws;
    out[k + 3] = -b.min.z / ws; out[k + 4] = -b.min.x / ws; out[k + 5] = b.max.y / ws;
  }
  return out;
}

// The Cradle's state. Posts (P_W per post: centre x y, bounds x0 y0 z0 x1
// y1 z1, the object id), rebuilt when the colliders' array, its length or
// its ends change. Per post: the side of the line square to the travel the
// post was last on (sgA: 1 ahead, -1 behind, 0 not looked at), that travel
// (ux, uy), when the quad last touched it (hitT); after a first pass (arm 1):
// its clock (t1), F1 (fx, fy), the side (lat1, m, + left of F1), the nose's
// most pitch in F1's plane and most elevation (pMax, elMax, deg), its net
// turn about the vertical since (yawP, rad, signed) and the most of it
// either way (yawX, rad), its level heading's most off F1 (yawD, deg; only
// logged), the side of the line square to F1 the post was last on (sgF).
// When the quad last touched anything (touchT).
// The turn about the vertical of the last steps (yrT, yrV: a ring of YR_N,
// yrH the next slot).
// The step's inputs (inp: the clock t, position x y z, m, velocity vx vy vz,
// m/s, the nose fx fy fz, up-Z, contact 0/1 (the floor, or any box within
// hitM), the turn about the vertical this step yr (rad), fresh 1 on the
// first step after a reset), and the verdicts: the last (last), the latest
// few (out, oldest first, for the debug log), and their count (seq).
const P_W = 9;
const CRADLE_OUT = 32;
const YR_N = 128;
function makeCradle() {
  return {
    cols: null, colsN: -1, col0: null, colL: null, ws: 0,
    B: new Float64Array(0), post: new Float64Array(0), postN: 0,
    sgA: new Int8Array(0), ux: new Float64Array(0), uy: new Float64Array(0), hitT: new Float64Array(0),
    arm: new Uint8Array(0), t1: new Float64Array(0), fx: new Float64Array(0), fy: new Float64Array(0),
    lat1: new Float64Array(0), pMax: new Float64Array(0), elMax: new Float64Array(0), yawP: new Float64Array(0),
    yawD: new Float64Array(0), yawX: new Float64Array(0), sgF: new Int8Array(0), armN: 0, touchT: -1e9,
    yrT: new Float64Array(YR_N).fill(-1e9), yrV: new Float64Array(YR_N), yrH: 0,
    have: 0, px: 0, py: 0, pz: 0,
    inp: { t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 1, fy: 0, fz: 0, upZ: 1, contact: 0, yr: 0, fresh: 0 },
    seq: 0, last: null, out: [],
  };
}

// The posts (each [x0, y0, z0, x1, y1, z1, obj], sim-core m): every pass
// state starts over.
function cradleSetPosts(g, list) {
  const m = list.length;
  g.post = new Float64Array(m * P_W); g.postN = m;
  for (let j = 0; j < m; j++) {
    const b = list[j], q = j * P_W;
    g.post[q] = (b[0] + b[3]) / 2; g.post[q + 1] = (b[1] + b[4]) / 2;
    for (let a = 0; a < 6; a++) g.post[q + 2 + a] = b[a];
    g.post[q + 8] = b[6] == null ? j : b[6];
  }
  g.sgA = new Int8Array(m); g.ux = new Float64Array(m); g.uy = new Float64Array(m); g.hitT = new Float64Array(m).fill(-1e9);
  g.arm = new Uint8Array(m); g.t1 = new Float64Array(m); g.fx = new Float64Array(m); g.fy = new Float64Array(m);
  g.lat1 = new Float64Array(m); g.pMax = new Float64Array(m); g.elMax = new Float64Array(m); g.yawP = new Float64Array(m);
  g.yawD = new Float64Array(m); g.yawX = new Float64Array(m); g.sgF = new Int8Array(m); g.armN = 0; g.touchT = -1e9;
}

// A Cradle on given posts (each [x0, y0, z0, x1, y1, z1, obj], sim-core m)
// and no colliders: to replay a cradle record's logged inputs (set inp, then
// cradleStep, each row; cradleReset on a row marked fresh).
export function makeCradleGate(posts) {
  const g = makeCradle();
  cradleSetPosts(g, posts || []);
  return g;
}

function cradleCancel(g) {
  if (!g.armN) return;
  for (let i = 0; i < g.postN; i++) g.arm[i] = 0;
  g.armN = 0;
}

// Start over (a crash, a respawn, a disarm, a jump: why). A first pass that
// had come to an attempt (the nose up) leaves a verdict, a miss, why.
export function cradleReset(g, why) {
  if (g.armN && why) {
    for (let i = 0; i < g.postN; i++) if (g.arm[i] && g.elMax[i] >= CRADLE.noseUp) cradleVerdict(g, i, null, why, null, g.inp);
  }
  cradleCancel(g);
  for (let i = 0; i < g.postN; i++) g.sgA[i] = 0;
  g.have = 0;
  g.touchT = -1e9;
  g.yrT.fill(-1e9);
}

// A trick held for the Cradle: a first pass made and the nose up since,
// nothing void yet (the Cradle is half flown).
function cradleHolds(g) {
  if (!g.armN) return false;
  for (let i = 0; i < g.postN; i++) if (g.arm[i] && g.elMax[i] >= CRADLE.noseUp) return true;
  return false;
}

// The posts, from the colliders (a change: every pass state starts over).
export function cradlePosts(g, cols, ws) {
  const n = cols && cols.length ? cols.length : 0;
  if (cols === g.cols && n === g.colsN && ws === g.ws && (!n || (cols[0] === g.col0 && cols[n - 1] === g.colL))) return false;
  g.cols = cols || null; g.colsN = n; g.ws = ws;
  g.col0 = n ? cols[0] : null; g.colL = n ? cols[n - 1] : null;
  g.B = simBoxes(cols, ws, null);
  const grp = groupBoxes(g.B, n, CRADLE.cellM);
  cradleSetPosts(g, cradlePostList(g.B, n, grp));
  g.have = 0;
  return true;
}

// A first pass of post i on this step (s), in the frame of the nose's level
// heading (nx, ny).
function cradleArm(g, i, s, rx, ry, nx, ny) {
  const C = CRADLE, D = 180 / Math.PI;
  g.arm[i] = 1; g.armN++;
  g.t1[i] = s.t; g.fx[i] = nx; g.fy[i] = ny; g.lat1[i] = -rx * ny + ry * nx;
  const el = Math.asin(s.fz > 1 ? 1 : s.fz < -1 ? -1 : s.fz) * D;
  g.pMax[i] = el; g.elMax[i] = el; g.yawP[i] = 0; g.yawD[i] = 0; g.yawX[i] = 0;
  const b = rx * nx + ry * ny;
  g.sgF[i] = b >= C.hyst ? 1 : b <= -C.hyst ? -1 : 0;
}

// One step of the Cradle on its inputs (g.inp; sim-core frame, m). Returns 1
// when the second pass makes a Cradle this step (g.last: the verdict), else
// 0. A first pass that comes to nothing leaves a verdict (a miss) only when
// it got as far as an attempt: the nose up noseUp.
export function cradleStep(g) {
  const s = g.inp, C = CRADLE, D = 180 / Math.PI;
  const spd = Math.hypot(s.vx, s.vy), nh = Math.hypot(s.fx, s.fy);
  const nx = nh > 1e-9 ? s.fx / nh : 0, ny = nh > 1e-9 ? s.fy / nh : 0;
  const cosVN = spd > 1e-9 && nh > 0.25 ? (s.vx * nx + s.vy * ny) / spd : NaN;
  const fwd = spd >= C.fwdSpd && cosVN >= Math.cos(C.fwdDeg / D);
  const el = Math.asin(s.fz > 1 ? 1 : s.fz < -1 ? -1 : s.fz) * D;
  const yr = s.yr || 0;
  g.yrT[g.yrH] = s.t; g.yrV[g.yrH] = yr; g.yrH = (g.yrH + 1) % YR_N;
  if (s.contact) g.touchT = s.t;
  const calm = s.t - g.touchT > C.touchS;
  const P = g.post;
  let award = 0;
  for (let i = 0; i < g.postN && !award; i++) {
    const q = i * P_W, rx = P[q] - s.x, ry = P[q + 1] - s.y;
    if (!g.arm[i] && (Math.abs(rx) > C.near || Math.abs(ry) > C.near || rx * rx + ry * ry > C.near * C.near)) { g.sgA[i] = 0; continue; }
    // A touch: the quad's centre within hitM of the post's box.
    const bx = s.x < P[q + 2] ? P[q + 2] : s.x > P[q + 5] ? P[q + 5] : s.x;
    const by = s.y < P[q + 3] ? P[q + 3] : s.y > P[q + 6] ? P[q + 6] : s.y;
    const bz = s.z < P[q + 4] ? P[q + 4] : s.z > P[q + 7] ? P[q + 7] : s.z;
    const touched = Math.hypot(bx - s.x, by - s.y, bz - s.z) <= C.hitM;
    if (touched) g.hitT[i] = s.t;
    const hOk = s.z <= P[q + 7] + C.over && s.z >= P[q + 4] - C.over;
    if (!g.arm[i]) {
      if (!fwd) { g.sgA[i] = 0; continue; }
      const ux = s.vx / spd, uy = s.vy / spd, a = rx * ux + ry * uy;
      const now = a >= C.hyst ? 1 : a <= -C.hyst ? -1 : 0;
      if (!now) continue;
      if (g.sgA[i] === 1 && now === -1 && ux * g.ux[i] + uy * g.uy[i] >= C.turnDot) {
        if (Math.abs(-rx * ny + ry * nx) <= C.outLat && hOk && nh > 0.25 && calm && s.t - g.hitT[i] > C.touchS) cradleArm(g, i, s, rx, ry, nx, ny);
      }
      g.sgA[i] = now; g.ux[i] = ux; g.uy[i] = uy;
      continue;
    }
    // A first pass made: watch for the second. Before the nose comes up, a
    // later pass forward is the first pass.
    if (fwd) {
      const ux = s.vx / spd, uy = s.vy / spd, a = rx * ux + ry * uy;
      const now = a >= C.hyst ? 1 : a <= -C.hyst ? -1 : 0;
      if (now) {
        const again = g.sgA[i] === 1 && now === -1 && ux * g.ux[i] + uy * g.uy[i] >= C.turnDot && g.elMax[i] < C.noseUp;
        g.sgA[i] = now; g.ux[i] = ux; g.uy[i] = uy;
        if (again && Math.abs(-rx * ny + ry * nx) <= C.outLat && hOk && nh > 0.25 && calm && s.t - g.hitT[i] > C.touchS) {
          g.arm[i] = 0; g.armN--;
          cradleArm(g, i, s, rx, ry, nx, ny);
          continue;
        }
      }
    } else g.sgA[i] = 0;
    const Fx = g.fx[i], Fy = g.fy[i];
    const p = Math.atan2(s.fz, s.fx * Fx + s.fy * Fy) * D;
    if (p > g.pMax[i]) g.pMax[i] = p;
    if (el > g.elMax[i]) g.elMax[i] = el;
    g.yawP[i] += yr;
    const yx = Math.abs(g.yawP[i]);
    if (yx > g.yawX[i]) g.yawX[i] = yx;
    if (el < C.yawEl && nh > 0.3) {
      let dh = Math.atan2(ny, nx) - Math.atan2(Fy, Fx);
      if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
      dh = Math.abs(dh) * D;
      if (dh > g.yawD[i]) g.yawD[i] = dh;
    }
    let why = '';
    if (touched) why = 'hit the post';
    else if (s.contact) why = 'contact';
    else if (g.yawX[i] * D > C.yawTurn) why = 'turned round';
    else if (p > C.overTop) why = s.fz >= 0.5 ? 'over the top' : 'turned round';
    else if (s.t - g.t1[i] > C.maxS) why = 'no second pass in ' + C.maxS + ' s';
    let m = null;
    if (!why) {
      const b = rx * Fx + ry * Fy, now = b >= C.hyst ? 1 : b <= -C.hyst ? -1 : 0;
      if (!now) continue;
      const back = g.sgF[i] === -1 && now === 1;
      g.sgF[i] = now;
      if (!back) continue;
      const lat = -rx * Fy + ry * Fx, vF = s.vx * Fx + s.vy * Fy;
      // Off the nose's level heading. Over 60 degrees from level, off F1
      // while the heading is within 90 of F1 (nose up, over the top keeps it
      // so) and the level travel behind square of it; else off the heading
      // (a turnaround, a hammerhead or a Split-S: back nose side first; past
      // 75 from level, NaN: a void).
      const cosOff = spd > 1e-9 ? (nh >= 0.5 || cosVN > 0 || s.fx * Fx + s.fy * Fy <= 0 ? cosVN : vF / spd) : (vF < 0 ? -1 : 1);
      const off = Math.acos(cosOff > 1 ? 1 : cosOff < -1 ? -1 : cosOff) * D;
      // The turn about the vertical in the last yawWin (net).
      let rec = 0;
      for (let k = 0; k < YR_N; k++) if (g.yrT[k] > s.t - C.yawWin - 1e-9) rec += g.yrV[k];
      rec = Math.abs(rec) * D;
      m = { lat2: lat, vBack: vF, offNose: off, upZ: s.upZ, dt: s.t - g.t1[i], z: s.z, rec };
      if ((lat > 0) === (g.lat1[i] > 0)) why = 'same side';
      else if (Math.abs(lat) > C.backLat) why = 'second pass too wide';
      else if (!(vF <= -C.backSpd)) why = 'not going back';
      else if (!(off >= C.backDeg)) why = 'not against the nose';
      else if (!(rec <= C.yawRecent)) why = 'still turning';
      else if (!(s.upZ >= C.upZ)) why = 'upside down';
      else if (!(g.elMax[i] >= C.noseUp)) why = 'nose not up';
      else if (!hOk) why = 'over or under the post';
    }
    if (why) {
      if (g.elMax[i] >= C.noseUp) cradleVerdict(g, i, null, why, m, s);
      g.arm[i] = 0; g.armN--;
      // A pass back the other way flown forward: a first pass of its own.
      if (m && fwd && Math.abs(-rx * ny + ry * nx) <= C.outLat && hOk && nh > 0.25 && calm && s.t - g.hitT[i] > C.touchS) {
        cradleArm(g, i, s, rx, ry, nx, ny);
        g.sgA[i] = -1; g.ux[i] = s.vx / spd; g.uy[i] = s.vy / spd;
      }
      continue;
    }
    cradleVerdict(g, i, 'cradle', '', m, s);
    award = 1;
  }
  if (award) cradleCancel(g);
  return award;
}

function cradleVerdict(g, i, result, why, m, s) {
  const q = i * P_W, P = g.post, r3c = (x) => Math.round(x * 1000) / 1000;
  g.seq++;
  g.last = {
    seq: g.seq, result, why: why || null, obj: P[q + 8],
    box: [P[q + 2], P[q + 3], P[q + 4], P[q + 5], P[q + 6], P[q + 7]].map(r3c),
    t1: r3c(g.t1[i]), t2: r3c(s.t), lat1: r3c(g.lat1[i]), pMax: Math.round(g.pMax[i]), elMax: Math.round(g.elMax[i]),
    yawDeg: Math.round(g.yawX[i] * 180 / Math.PI), yawDev: Math.round(g.yawD[i]), yawRecent: m ? Math.round(m.rec) : null,
    hd1: Math.round(Math.atan2(g.fy[i], g.fx[i]) * 180 / Math.PI),
    lat2: m ? r3c(m.lat2) : null, vBack: m ? r3c(m.vBack) : null, offNose: m ? Math.round(m.offNose) : null,
    upZ: m ? r3c(m.upZ) : null, dt: m ? r3c(m.dt) : r3c(s.t - g.t1[i]),
  };
  g.out.push(g.last);
  if (g.out.length > CRADLE_OUT) g.out.shift();
}

// ---- The loop gate: Barani, Powerloop and Maverick, round an object ----
// The owner's rulings (2026-11-24), on the Tricktionary's definitions
// (prowhooper.com): each is a loop round one object, judged on the path, not
// on a segment's rotation. Three passes:
// - U1: under an object (a box over the quad, its underside LOOP.underM
//   above or less), the quad level (up-Z LOOP.level or more) at LOOP.minSpd
//   or more. The loop starts at the step it leaves the object's underside.
//   (A climb that passes under something higher, the roof truss over the
//   stairs, is not level: it does not start the loop over.)
// - O: over the same object (over a box of it, its top LOOP.overM below or
//   less).
// - U2: under the same object again, LOOP.drop or more below the highest
//   point since U1, inside LOOP.maxS of U1.
// The same object: a box within LOOP.sameM of a U1 box across the floor (the
// gap between their footprints), its underside and its top each within
// LOOP.sameH of that box's: a staircase's steps and the mezzanine edge they
// join (the owner's first Barani came back under 1.4 m along the stairs);
// not a step 1.63 m on but 1.13 m higher, nor the roof truss 0.94 m from them
// across the floor and 4.4 m above. Provisional: fitted to the Warehouse's
// stairs; no verdict of the owner's 2026-11-24 re-fly turns on 1.5 or 2.0 m.
// A touch between U1 and U2 voids the loop, and nothing after U2 does: the
// physics core's own contact (the sample's contactFlags: the floor or a
// box) where the core gives it (the bf core), else the detector's (the
// floor within 0.08 m, or a box within CRADLE.hitM). A crash, a disarm or a
// respawn between the passes voids it too. At U2:
// - Barani: upside down (up-Z LOOP.inv or less) at some step; the yaw made
//   upside down (yawV: each step's body yaw times up-Z, while up-Z is below
//   HAM_UPZ) LOOP.hdLo to LOOP.hdHi either way; the horizon in view before
//   the yaw: where the body's yaw that way began (LOOP.twist0 turned from
//   its last low; LOOP.restS slower than LOOP.restRate starts it over), the
//   camera (the page's tilt) at no more than half the vertical FOV above
//   the horizon (the horizon in the frame, or the camera past it: above
//   that it sees only sky); LOOP.barBack or more of back pitch before the
//   yaw began, LOOP.barFwd or more forward after it; and through U2 upright
//   (up-Z LOOP.upright) flying against the nose (velocity·nose LOOP.backDot
//   or less): the Matty back under. The yaw in its band with anything else
//   short is nothing (no Power Swap in this change).
// - Powerloop: upside down at some step; the yaw made upside down under
//   LOOP.loopYaw; LOOP.loopBack or more of back pitch net; the roll net
//   LOOP.loopRoll or less. A loop on round the same object (its U1 the last
//   one's U2) is one more loop: the call waits for it LOOP.chainS after a
//   loop, and past that only while the next one is over the object upside
//   down; then it calls them all as one Powerloop of that many loops (a
//   Double Powerloop scores twice). Flying back over the object upright
//   after the last loop does not hold the call.
// - Maverick: never upside down (up-Z above LOOP.inv at every step; the
//   owner's dips to -0.2); LOOP.mavPull or more of back pitch, then above
//   the object's top a fast forward pitch, LOOP.mavPush or more inside
//   LOOP.mavPushS; then LOOP.mavGlide or more of gliding down backwards
//   before U2: descending, and across the floor moving back against the
//   nose's heading (LOOP.glideDot or less; velocity·nose itself is positive
//   there, the nose down as it falls: the owner's read 0.2-0.7). Called
//   LOOP.mavWaitS after U2, so a pass back out through the authored gap it
//   came in by (MAV_GAP_MUL points) is seen. The object in the camera's
//   view on the glide is logged (objView: the share of the glide's steps
//   with the object's nearest point or centre in the frame), not judged:
//   the logs to date (path rows 0.3 s apart, no roll) cannot measure it.
// A loop's pass under while another one is half flown (not yet over it)
// starts over from that object.
export const LOOP = Object.freeze({
  minSpd: 1.0, upright: 0.5, level: 0.9, underM: 2.5, overM: 6, sameM: 2.0, sameH: 1.0, drop: 2.0, maxS: 4.0,
  inv: -0.5, hdLo: BARANI_HD_LO, hdHi: 3.927, twist0: 0.262, restS: 0.15, restRate: 1.047, twistLock: 1.047,
  barBack: 2.356, barFwd: 1.571, backDot: -0.3,
  loopYaw: 1.571, loopBack: 4.712, loopRoll: 1.7, chainS: 1.6,
  mavPull: 0.873, mavPush: 1.047, mavPushS: 0.4, mavGlide: 0.3, glideDot: -0.5, mavWaitS: 0.3,
  holdPull: 0.785, maxBoxes: 32, seenMax: 64,
});

// The loop gate's state. Boxes (B: x0 y0 z0 x1 y1 z1 per box, sim-core m,
// n of them; rebuilt when the colliders' array, its length or its ends
// change). This step's boxes over the quad (up) and under it (dn). The
// step's inputs (inp: the clock t, position x y z, m, velocity vx vy vz, m/s,
// the nose fx fy fz and the body's up axis ux uy uz, this step's body pitch,
// roll and yaw dp dr dy, rad, contact 0/1, fresh 1 on the first step after a
// reset, the camera's tilt camDeg and vertical FOV vfov, deg, and the
// frame's aspect). The loop: on (a U1 made), run (still under the object),
// the U1 boxes (anc) and their highest top (ancTop), the boxes seen over or
// under since the loop (or the chain) began (seen, for the log), the run's
// start (tRun), U1 (t1, z1), the highest point since (zTop), O (over, tO),
// the verdict whose U2 began this loop (chainFrom); since U1 the body's
// pitch, roll and yaw (P, R, Y), the yaw made upside down (yawV), the
// lowest up-Z and pitch (upMin, pMin); the yaw's start each way (tw*: 0 for
// +, 1 for -; T its clock or -1, E the camera's elevation there, Back the
// back pitch before it, PMin the pitch's low since, Low the yaw's low it
// rose from, Lock once it has turned LOOP.twistLock); rest (s slower than
// LOOP.restRate); the Maverick's push (a ring of clock and pitch), pull,
// push and glide. pend: a Powerloop waiting for the next loop; queue: calls
// due ({ v, due }); the verdicts (lastV the latest, out the latest few,
// oldest first; seq) and the call taken (last).
const MT_CAP = 1024, MT_DT = 0.01;
// The Matty's memory (mattyStep): the turn so far (P pitch, R roll, Y yaw,
// summed), rows of it MT_DT apart (h: t, P, R, Y), each box flown over (over:
// the box, from when, to when), base: the turning before it is another trick's,
// and wait: a pass back under may still come. hu: the rows' up-Z, invT: when it
// was last upside down (halfMattyRoll), hf: the rows' nose, its height, hl: how far they lean left (leanTo); keep: when the turn
// began that may still be one of the Matty's kin (wayStep), Infinity for none. half: a Half Matty waiting for its push to end, overT: when it was last upside down (segStep). side: the passes level under a
// box a Side Loop may have begun at (sideStep). solo: the end of a held trick no invert may take from. held: the end of
// one held for a Power Matty or a Double Dutch. Both: stepDetector.
function makeMatty() {
  return { P: 0, R: 0, Y: 0, h: new Float64Array(MT_CAP * 4), hu: new Float64Array(MT_CAP), hx: new Float64Array(MT_CAP * 3), ha: new Float64Array(MT_CAP), hf: new Float64Array(MT_CAP), hl: new Float64Array(MT_CAP), keep: Infinity, keepW: null, rope: null, invT: -Infinity, overT: -Infinity, rewT: NaN, half: null, uh: null, hN: 0, hT: -1, hurt: -Infinity, solo: -Infinity, held: -Infinity, over: [], base: -Infinity, wait: 0, side: [], mav: [] };
}
const LG_PUSH = 128;
const LG_OUT = 32;
function makeLoop() {
  return {
    cols: null, colsN: -1, col0: null, colL: null, ws: 0,
    // The boxes; nA: with the trees' crowns, tree: which tree each is of (Acro).
    B: new Float64Array(0), n: 0, nA: 0, tree: null,
    up: new Int32Array(LOOP.maxBoxes), upN: 0, dn: new Int32Array(LOOP.maxBoxes), dnN: 0,
    have: 0, px: 0, py: 0, pz: 0, tPrev: -1,
    inp: {
      t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 1, fy: 0, fz: 0, ux: 0, uy: 0, uz: 1,
      dp: 0, dr: 0, dy: 0, contact: 0, fresh: 0, camDeg: 30, vfov: 90, aspect: 16 / 9,
    },
    on: 0, run: 0, anc: new Int32Array(LOOP.maxBoxes), ancN: 0, ancTop: 0,
    seen: new Int32Array(LOOP.seenMax), seenN: 0, tFrom: 0,
    tRun: 0, t1: 0, z1: 0, zTop: 0, over: 0, tO: 0, chainFrom: 0,
    P: 0, R: 0, Y: 0, yawV: 0, upMin: 1, pMin: 0,
    twT: new Float64Array(2), twE: new Float64Array(2), twBack: new Float64Array(2),
    twPMin: new Float64Array(2), twLow: new Float64Array(2), twFrom: new Float64Array(2), twLock: new Uint8Array(2), rest: 0,
    pT: new Float64Array(LG_PUSH), pP: new Float64Array(LG_PUSH), pH: 0, pN: 0,
    pull: 0, pushT: -1, pushDeg: 0, glideT: 0, glideN: 0, viewN: 0,
    pend: null, queue: [],
    seq: 0, lastV: null, last: null, out: [],
    acro: 0, mt: makeMatty(), rew: null, kn: null, way: null, shut: false,
  };
}

// A loop gate on given boxes (each [x0, y0, z0, x1, y1, z1], sim-core m) and
// no colliders: to replay a loop record's logged inputs (set inp, then
// loopStep, each row).
export function makeLoopGate(boxes) {
  const g = makeLoop();
  const m = boxes ? boxes.length : 0;
  g.B = new Float64Array(m * 6);
  for (let i = 0; i < m; i++) for (let a = 0; a < 6; a++) g.B[i * 6 + a] = boxes[i][a];
  g.n = m; g.nA = m;
  return g;
}

// The trees among the boxes B (n of them): a trunk (across as a post is,
// CRADLE.postW and postRatio, standing on the floor, CRADLE.postH tall or
// more) and the thin boxes (TREE.limbW across or less) that touch it or one
// another, off the floor, standing TREE.out or more out of it, in TREE.limbs
// or more separate limbs. Anything wider or on the floor that touches them,
// and it is none: a frame, a rack, a building. Each: { mem, its boxes, the
// trunk first; box, the bounds of its limbs, the crown }.
export const TREE = Object.freeze({ limbW: 0.5, limbs: 3, out: 0.2 });
export function treesOf(B, n) {
  const C = CRADLE, T = TREE, out = [];
  const wide = (i) => Math.max(B[i * 6 + 3] - B[i * 6], B[i * 6 + 4] - B[i * 6 + 1]);
  const touch = (a, b) => {
    for (let x = 0; x < 3; x++) if (B[a * 6 + x] > B[b * 6 + 3 + x] + C.cellM || B[b * 6 + x] > B[a * 6 + 3 + x] + C.cellM) return false;
    return true;
  };
  for (let i = 0; i < n; i++) {
    const k = i * 6, w = wide(i);
    if (B[k] !== B[k] || !(w <= C.postW) || Math.min(B[k + 3] - B[k], B[k + 4] - B[k + 1]) < C.postRatio * w) continue;
    if (B[k + 2] > C.floorM || B[k + 5] - B[k + 2] < C.postH) continue;
    const mem = [i], has = new Set(mem);
    let ok = true, limbs = 0;
    for (let u = 0; u < mem.length && ok; u++) {
      for (let j = 0; j < n && ok; j++) {
        if (has.has(j) || B[j * 6] !== B[j * 6] || B[j * 6 + 5] <= C.floorM || !touch(mem[u], j)) continue;
        if (wide(j) > T.limbW || B[j * 6 + 2] <= C.floorM) ok = false;
        else { has.add(j); mem.push(j); }
      }
    }
    if (!ok) continue;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], seen = new Set([i]);
    for (const m of mem) {
      if (seen.has(m)) continue;
      // One limb: the boxes that touch without the trunk between.
      const limb = [m], b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      seen.add(m);
      for (let u = 0; u < limb.length; u++) {
        for (let x = 0; x < 3; x++) { b[x] = Math.min(b[x], B[limb[u] * 6 + x]); b[3 + x] = Math.max(b[3 + x], B[limb[u] * 6 + 3 + x]); }
        for (const j of mem) if (!seen.has(j) && touch(limb[u], j)) { seen.add(j); limb.push(j); }
      }
      if (b[0] < B[k] - T.out || b[1] < B[k + 1] - T.out || b[3] > B[k + 3] + T.out || b[4] > B[k + 4] + T.out) limbs++;
      for (let x = 0; x < 3; x++) { box[x] = Math.min(box[x], b[x]); box[3 + x] = Math.max(box[3 + x], b[3 + x]); }
    }
    if (limbs >= T.limbs) out.push({ mem, box });
  }
  return out;
}

// The boxes, from the colliders (a change: the loop starts over). On Acro a
// tree is one object: its crown is a box of its own after the others (g.nA
// boxes with them), and g.tree tells which tree a box is of (0: none).
export function loopBoxes(g, cols, ws) {
  const n = cols && cols.length ? cols.length : 0;
  if (cols === g.cols && n === g.colsN && ws === g.ws && (!n || (cols[0] === g.col0 && cols[n - 1] === g.colL))) return false;
  g.cols = cols || null; g.colsN = n; g.ws = ws;
  g.col0 = n ? cols[0] : null; g.colL = n ? cols[n - 1] : null;
  g.B = simBoxes(cols, ws, null);
  g.n = n; g.nA = n; g.tree = null; g.slab = null;
  const trees = treesOf(g.B, n);
  if (trees.length) {
    const B = new Float64Array((n + trees.length) * 6);
    B.set(g.B.subarray(0, n * 6));
    g.tree = new Uint8Array(n + trees.length);
    trees.forEach((t, k) => { B.set(t.box, (n + k) * 6); g.tree[n + k] = k + 1; for (const i of t.mem) g.tree[i] = k + 1; });
    g.B = B; g.nA = n + trees.length;
  }
  loopReset(g, '');
  return true;
}

// Is box b (B: 6 per box) the same object as box a: within LOOP.sameM of it
// across the floor, its underside and its top each within LOOP.sameH of a's.
function sameBoxAt(B, a, b) {
  const A = a * 6, C = b * 6;
  const dx = Math.max(0, B[C] - B[A + 3], B[A] - B[C + 3]);
  const dy = Math.max(0, B[C + 1] - B[A + 4], B[A + 1] - B[C + 4]);
  return dx * dx + dy * dy <= LOOP.sameM * LOOP.sameM
    && Math.abs(B[A + 2] - B[C + 2]) <= LOOP.sameH && Math.abs(B[A + 5] - B[C + 5]) <= LOOP.sameH;
}

// The same object, for two boxes given as [x0, y0, z0, x1, y1, z1].
export function sameObject(a, b) {
  const B = new Float64Array(12);
  for (let i = 0; i < 6; i++) { B[i] = a[i]; B[6 + i] = b[i]; }
  return sameBoxAt(B, 0, 1);
}

// Are the gate's boxes a and b one object (Acro: or of one tree)?
function sameObj(g, a, b) {
  return a === b || sameBoxAt(g.B, a, b) || !!(g.acro && g.tree && g.tree[a] && g.tree[a] === g.tree[b]);
}

function loopAnchored(g, i) {
  for (let j = 0; j < g.ancN; j++) if (sameObj(g, g.anc[j], i)) return true;
  return false;
}

function loopAddAnc(g, i) {
  for (let j = 0; j < g.ancN; j++) if (g.anc[j] === i) return;
  if (g.ancN < LOOP.maxBoxes) g.anc[g.ancN++] = i;
  const top = g.B[i * 6 + 5];
  if (g.ancN === 1 || top > g.ancTop) g.ancTop = top;
}

function loopSee(g, i) {
  for (let j = 0; j < g.seenN; j++) if (g.seen[j] === i) return;
  if (g.seenN < LOOP.seenMax) g.seen[g.seenN++] = i;
}

// This step's boxes over and under the quad (their footprints over its
// point): over within LOOP.underM of their underside, under within
// LOOP.overM of their top.
function loopScan(g, s) {
  const B = g.B, L = LOOP;
  g.upN = 0; g.dnN = 0;
  for (let i = 0, n = g.acro ? g.nA : g.n; i < n; i++) {
    const k = i * 6, x0 = B[k];
    if (x0 !== x0) continue;
    if (s.x < x0 || s.x > B[k + 3] || s.y < B[k + 1] || s.y > B[k + 4]) continue;
    if (B[k + 2] > s.z) { if (B[k + 2] - s.z <= L.underM && g.upN < L.maxBoxes) g.up[g.upN++] = i; }
    else if (B[k + 5] < s.z) { if (s.z - B[k + 5] <= L.overM && g.dnN < L.maxBoxes) g.dn[g.dnN++] = i; }
  }
}

// The camera's elevation above the horizon (rad), at the page's tilt.
function loopCamEl(s) {
  const c = (s.camDeg || 0) * Math.PI / 180;
  const z = s.fz * Math.cos(c) + s.uz * Math.sin(c);
  return Math.asin(z > 1 ? 1 : z < -1 ? -1 : z);
}

// Is a point in the camera's frame (the page's tilt, vertical FOV, aspect)?
function loopInFrame(s, px, py, pz) {
  const c = (s.camDeg || 0) * Math.PI / 180, cc = Math.cos(c), sc = Math.sin(c);
  const ax = s.fx * cc + s.ux * sc, ay = s.fy * cc + s.uy * sc, az = s.fz * cc + s.uz * sc;
  const ux = s.ux * cc - s.fx * sc, uy = s.uy * cc - s.fy * sc, uz = s.uz * cc - s.fz * sc;
  const rx = ay * uz - az * uy, ry = az * ux - ax * uz, rz = ax * uy - ay * ux;
  const dx = px - s.x, dy = py - s.y, dz = pz - s.z;
  const zc = dx * ax + dy * ay + dz * az;
  if (!(zc > 1e-6)) return false;
  const tv = Math.tan((s.vfov > 0 ? s.vfov : 90) * Math.PI / 360);
  const th = tv * (s.aspect > 0 ? s.aspect : 16 / 9);
  return Math.abs((dx * ux + dy * uy + dz * uz) / zc) <= tv && Math.abs((dx * rx + dy * ry + dz * rz) / zc) <= th;
}

// The object in the frame: the nearest U1 box's nearest point or centre.
function loopObjInView(g, s) {
  const B = g.B;
  let best = -1, bd = Infinity;
  for (let j = 0; j < g.ancN; j++) {
    const k = g.anc[j] * 6;
    const qx = s.x < B[k] ? B[k] : s.x > B[k + 3] ? B[k + 3] : s.x;
    const qy = s.y < B[k + 1] ? B[k + 1] : s.y > B[k + 4] ? B[k + 4] : s.y;
    const qz = s.z < B[k + 2] ? B[k + 2] : s.z > B[k + 5] ? B[k + 5] : s.z;
    const dd = (qx - s.x) * (qx - s.x) + (qy - s.y) * (qy - s.y) + (qz - s.z) * (qz - s.z);
    if (dd < bd) { bd = dd; best = k; }
  }
  if (best < 0) return false;
  const k = best;
  const qx = s.x < B[k] ? B[k] : s.x > B[k + 3] ? B[k + 3] : s.x;
  const qy = s.y < B[k + 1] ? B[k + 1] : s.y > B[k + 4] ? B[k + 4] : s.y;
  const qz = s.z < B[k + 2] ? B[k + 2] : s.z > B[k + 5] ? B[k + 5] : s.z;
  return loopInFrame(s, qx, qy, qz)
    || loopInFrame(s, (B[k] + B[k + 3]) / 2, (B[k + 1] + B[k + 4]) / 2, (B[k + 2] + B[k + 5]) / 2);
}

// The loop's sums from this step (the step it is still under the object).
function loopZero(g, s) {
  g.t1 = s.t; g.z1 = s.z; g.x1 = s.x; g.y1 = s.y; g.zTop = s.z;
  g.P = 0; g.R = 0; g.Y = 0; g.yawV = 0; g.upMin = s.uz; g.pMin = 0;
  for (let w = 0; w < 2; w++) { g.twT[w] = -1; g.twLow[w] = 0; g.twLock[w] = 0; g.twPMin[w] = 0; g.twBack[w] = 0; g.twE[w] = 0; g.twFrom[w] = 0; }
  g.rest = 0;
  g.pH = 0; g.pN = 0;
  g.pull = 0; g.pushT = -1; g.pushDeg = 0; g.glideT = 0; g.glideN = 0; g.viewN = 0;
}

// A loop from this step's boxes over the quad (those of the same object as
// the last loop's, when it goes on from that one's U2: chainFrom).
function loopBegin(g, s, chainFrom) {
  const keep = [];
  for (let k = 0; k < g.upN; k++) if (!chainFrom || loopAnchored(g, g.up[k])) keep.push(g.up[k]);
  g.on = 1; g.run = 1; g.over = 0; g.tO = 0; g.ancN = 0; g.chainFrom = chainFrom || 0;
  if (!chainFrom) { g.seenN = 0; g.tFrom = s.t; }
  g.tRun = s.t;
  for (let k = 0; k < keep.length; k++) loopAddAnc(g, keep[k]);
  loopZero(g, s);
}

function r3l(x) { return Math.round(x * 1000) / 1000; }

// A verdict: result (an id, or null for a loop that came to nothing), why,
// and the numbers it was judged by. A call goes in the queue, due at due.
function loopVerdict(g, result, why, s, m, due) {
  const D = 180 / Math.PI, B = g.B;
  g.seq++;
  const v = {
    seq: g.seq, result: result || null, why: why || null,
    tFrom: r3l(g.tFrom), tRun: r3l(g.tRun), t1: r3l(g.t1), tO: g.over ? r3l(g.tO) : null, t2: r3l(s.t),
    z1: r3l(g.z1), zTop: r3l(g.zTop), z2: r3l(s.z),
    obj: [], boxes: [],
    upMin: r3l(g.upMin), yawVDeg: Math.round(g.yawV * D), pitchDeg: Math.round(g.P * D), rollDeg: Math.round(g.R * D),
    loops: 0, chainFrom: g.chainFrom,
  };
  for (let j = 0; j < g.ancN; j++) v.obj.push(g.anc[j]);
  for (let j = 0; j < g.seenN; j++) {
    const k = g.seen[j] * 6;
    v.boxes.push([g.seen[j], r3l(B[k]), r3l(B[k + 1]), r3l(B[k + 2]), r3l(B[k + 3]), r3l(B[k + 4]), r3l(B[k + 5])]);
  }
  if (m) for (const key in m) v[key] = m[key];
  g.lastV = v;
  g.out.push(v);
  if (g.out.length > LG_OUT) g.out.shift();
  if (result) g.queue.push({ v, due: due == null ? s.t : due });
  return v;
}

// The Powerloop waiting for the next loop: called now (its loops so far).
function loopFlush(g, s) {
  const p = g.pend;
  if (!p) return;
  g.pend = null;
  const v = p.v;
  v.loops = p.loops;
  if (p.loops > 1) v.why = p.loops + ' loops round the same object; ' + v.why;
  g.queue.push({ v, due: s.t });
}

// A Powerloop comes round and leaves nose first. One still waiting for its next loop
// that then went back under the object backwards was no Powerloop: its back flip is the
// Anti Matty's (begun at ta, before the loop was half round), and pays once. The loops
// before it stay. Till the Anti Matty is called or is none, the loop waits (antiWaits).
function loopBackOut(g, ta) {
  const p = g.pend;
  if (!p || ta > (p.v.tO + p.tU2) / 2) return;
  if (p.loops > 1) { p.loops--; return; }
  p.v.result = null; p.v.why = 'back under it backwards: an Anti Matty';
  g.pend = null;
}
function antiWaits(g) { return !!g.way && g.way.id === 'antimatty'; }

// U2: the loop's verdict.
function loopJudge(g, s, vd) {
  const L = LOOP, D = 180 / Math.PI;
  const inv = g.upMin <= L.inv;
  const hd = Math.abs(g.yawV);
  const m = {};
  if (inv && hd >= L.hdLo) {
    // The body's yaw the way the yaw made upside down went (yawV is the
    // yaw times up-Z, negative up-Z: the other sign).
    const w = g.yawV < 0 ? 0 : 1;
    const half = (s.vfov > 0 ? s.vfov : 90) / 2;
    const has = g.twT[w] >= 0;
    const eDeg = has ? g.twE[w] * D : NaN;
    const back = has ? g.twBack[w] : -g.pMin, fwd = has ? g.P - g.twPMin[w] : 0;
    m.twistT = has ? r3l(g.twT[w]) : null; m.camElDeg = has ? Math.round(eDeg) : null; m.halfFovDeg = Math.round(half * 10) / 10;
    m.backDeg = Math.round(back * D); m.fwdDeg = Math.round(fwd * D); m.upZ2 = r3l(s.uz); m.dot2 = vd === vd ? r3l(vd) : null;
    let why = '';
    if (hd > L.hdHi) why = 'yawed ' + Math.round(hd * D) + '° upside down (over ' + Math.round(L.hdHi * D) + ')';
    else if (!has) why = 'no start to the yaw';
    else if (!(eDeg <= half + 1e-9)) why = 'the horizon not in view before the yaw: the camera ' + Math.round(eDeg) + '° up (half the FOV ' + Math.round(half) + ')';
    else if (!(back >= L.barBack)) why = 'pulled back ' + Math.round(back * D) + '° before the yaw (needs ' + Math.round(L.barBack * D) + ')';
    else if (!(fwd >= L.barFwd)) why = 'forward ' + Math.round(fwd * D) + '° after the yaw (needs ' + Math.round(L.barFwd * D) + ')';
    else if (!(s.uz >= L.upright)) why = 'not upright back under it (up-Z ' + s.uz.toFixed(2) + ')';
    else if (!(vd <= L.backDot)) why = 'not flying back under it against the nose (' + (vd === vd ? vd.toFixed(2) : 'slow') + ')';
    if (g.pend) loopFlush(g, s);
    loopVerdict(g, why ? null : 'barani', why || 'under, over upside down, ' + Math.round(hd * D) + '° of yaw upside down, the horizon in view (camera ' + Math.round(eDeg) + '°), back under', s, m);
    return;
  }
  if (inv) {
    m.backDeg = Math.round(-g.P * D);
    let why = '';
    // Acro: a back flip over an object, then out backwards under it, is no
    // Powerloop, which flies back under it nose first: an Anti Matty (wayStep), or a Back Flip.
    if (hd >= L.loopYaw) why = 'yawed ' + Math.round(hd * D) + '° upside down (a loop: under ' + Math.round(L.loopYaw * D) + ', a Barani: ' + Math.round(L.hdLo * D) + ' or more)';
    else if (!(-g.P >= L.loopBack)) why = 'back pitch ' + Math.round(-g.P * D) + '° (needs ' + Math.round(L.loopBack * D) + ')';
    // (Across the floor: one sinking with its nose up still flies nose first.)
    else if (g.acro && s.vx * s.fx + s.vy * s.fy < 0) why = 'back under it backwards: a Back Flip';
    else if (!(Math.abs(g.R) <= L.loopRoll)) why = 'rolled ' + Math.round(Math.abs(g.R) * D) + '° (at most ' + Math.round(L.loopRoll * D) + ')';
    if (why) {
      if (g.pend) loopFlush(g, s);
      loopVerdict(g, null, why, s, m);
      return;
    }
    // A loop on from the last one's U2 adds a loop; else a new Powerloop.
    const chained = g.pend && g.chainFrom && g.chainFrom === g.pend.seq;
    if (g.pend && !chained) loopFlush(g, s);
    const v = loopVerdict(g, null, 'a loop round the object, upside down over it', s, m);
    v.result = 'powerloop';
    if (chained) { g.pend.loops++; g.pend.v = v; g.pend.seq = v.seq; g.pend.tU2 = s.t; v.loops = g.pend.loops; }
    else { g.pend = { v, loops: 1, seq: v.seq, tU2: s.t }; v.loops = 1; }
    return;
  }
  if (g.pend) loopFlush(g, s);
  m.pullDeg = Math.round(g.pull * D); m.pushDeg = Math.round(g.pushDeg * D); m.pushT = g.pushT >= 0 ? r3l(g.pushT) : null;
  m.glideS = r3l(g.glideT); m.objView = g.glideN ? r3l(g.viewN / g.glideN) : null;
  let why = '';
  if (g.pushT < 0) why = 'no fast forward pitch over the object (' + Math.round(L.mavPush * D) + '° inside ' + L.mavPushS + ' s)';
  else if (!(g.pull >= L.mavPull)) why = 'pulled back ' + Math.round(g.pull * D) + '° (needs ' + Math.round(L.mavPull * D) + ')';
  else if (!(g.glideT >= L.mavGlide)) why = 'glided down backwards ' + g.glideT.toFixed(2) + ' s (needs ' + L.mavGlide + ')';
  loopVerdict(g, why ? null : 'maverick', why || 'under, over it upright, a fast push at the top, the glide back down, back under', s, m, s.t + L.mavWaitS);
}

// Start over (a crash, a respawn, a disarm, a jump, new colliders: why). A
// loop that got over its object leaves a verdict, a miss, why. A Powerloop
// waiting for its next loop, and calls not yet due, are dropped.
export function loopReset(g, why) {
  if (g.on && !g.run && g.over && why) loopVerdict(g, null, why, g.inp, null);
  g.queue.length = 0;
  g.pend = null;
  g.on = 0; g.run = 0; g.ancN = 0; g.seenN = 0;
  g.have = 0; g.tPrev = -1;
  g.rew = null; g.kn = null; g.way = null;
  mattyReset(g);
}

// A trick held for a loop half flown: pulled back LOOP.holdPull since U1 or
// over the object, a Powerloop waiting for its next loop, or a call due.
export function loopHolds(g) {
  return !!g.pend || g.queue.length > 0 || !!g.mt.uh || !!g.way || (g.on && !g.run && (g.over || -g.pMin >= LOOP.holdPull));
}

// Only a loop half flown holds it: no Powerloop waiting, no call due.
function loopHalf(g) { return !g.pend && !g.queue.length && !!g.on && !g.run; }

// The loop half flown given up (why), as a touch gives it up; the rest of the
// gate goes on.
function loopDrop(g, why) {
  if (g.over) loopVerdict(g, null, why, g.inp, null);
  g.on = 0; g.run = 0;
}

// A call taken this step (g.last) put back: another call closed the segment.
export function loopUnpop(g) {
  if (g.last) g.queue.unshift({ v: g.last, due: g.inp.t });
}

// The Matty's memory cleared (a touch, a jump, a crash, a disarm).
function mattyReset(g) {
  const m = g.mt;
  m.P = 0; m.R = 0; m.Y = 0; m.invT = -Infinity; m.overT = -Infinity; m.half = null; m.uh = null; m.hN = 0; m.hT = -1; m.hurt = m.solo = m.held = -Infinity; m.over.length = 0; m.base = -Infinity; m.wait = 0; m.keep = Infinity; m.rope = null; m.side.length = 0; m.mav.length = 0;
}

// The front flip flown over o (a box flown over, from o.from to o.to), as far
// as it has turned: { ta its start, turn, side the most roll or yaw }, or null.
// dir -1: a back flip. lo, hi: how far it turned.
function mattyFlip(m, o, dir = 1, lo = MATTY.lo, hi = MATTY.hi, from = -Infinity) {
  const M = MATTY, H = m.h, t0 = Math.max(m.base, o.to - M.lead, from);
  let a = -1;
  const k0 = Math.max(0, m.hN - MT_CAP);
  for (let k = k0; k < m.hN; k++) {
    const i = (k % MT_CAP) * 4;
    if (H[i] >= t0 && (a < 0 || dir * H[i + 1] < dir * H[(a % MT_CAP) * 4 + 1])) a = k;
  }
  if (a < 0) return null;
  // Its start: the last time within slack of that, so no wobble before it is in it.
  const p0 = dir * m.h[(a % MT_CAP) * 4 + 1] + M.slack;
  for (let k = m.hN - 1; k > a; k--) if (dir * H[(k % MT_CAP) * 4 + 1] <= p0) { a = k; break; }
  const A = (a % MT_CAP) * 4, turn = dir * m.P - (p0 - M.slack);
  if (turn < lo || turn > hi) return null;
  let begun = -1, done = -1, r0 = m.R, r1 = m.R, y0 = m.Y, y1 = m.Y;
  for (let k = a; k < m.hN; k++) {
    const i = (k % MT_CAP) * 4, p = dir * H[i + 1] - (p0 - M.slack);
    if (begun < 0 && p >= M.begun) begun = H[i];
    if (done < 0 && p >= M.lo) done = H[i];
    if (H[i + 2] < r0) r0 = H[i + 2]; else if (H[i + 2] > r1) r1 = H[i + 2];
    if (H[i + 3] < y0) y0 = H[i + 3]; else if (H[i + 3] > y1) y1 = H[i + 3];
  }
  // Over the object while it turned, or just before.
  if (begun > o.to + M.late || (done >= 0 && o.from > done)) return null;
  const side = Math.max(r1 - r0, y1 - y0);
  return side <= M.side ? { ta: H[A], turn, side } : null;
}

// The half roll and the half flip forwards flown up to now (HALF_MATTY):
// { ta the roll's start, c the pitch the flip began at, roll, pitch, side }, or null.
const SEG_SLACK_S = 0.18;
function halfMattyRoll(m, t, S) {
  const H = m.h, from = Math.max(m.base, t - S.maxS), k0 = Math.max(0, m.hN - MT_CAP);
  const at = (k, c) => H[(k % MT_CAP) * 4 + c], up = (k) => m.hu[k % MT_CAP];
  // Upside down last: rows i0..i1.
  let i1 = m.hN - 1;
  while (i1 >= k0 && at(i1, 0) >= from && up(i1) >= 0) i1--;
  if (i1 < k0 || at(i1, 0) < from) return null;
  let i0 = i1, low = 0;
  while (i0 > k0 && up(i0) < 0) { if (up(i0) < low) low = up(i0); i0--; }
  if (low > -0.5 || up(i0) < 0) return null;
  // The flip begins where the pitch is lowest while upside down; the roll, back
  // from there, where it was last still for 0.05 s before it went over.
  let c = i0;
  for (let k = i0; k <= i1; k++) if (at(k, 1) < at(c, 1)) c = k;
  const p = at(c, 1) + 0.05;
  for (let k = i1; k > c; k--) if (at(k, 1) <= p) { c = k; break; }
  let a = i0;
  while (a - 5 >= k0 && Math.abs(at(a, 2) - at(a - 5, 2)) >= S.still * (at(a, 0) - at(a - 5, 0))) a--;
  // Begun before then, it is the end of a longer roll, or one already paid.
  // (A trick just before it may have been called after this roll began.)
  if (up(a) < S.up || at(a, 0) < from - SEG_SLACK_S) return null;
  const roll = Math.abs(at(c, 2) - at(a, 2)), pitch = m.P - at(c, 1);
  if (roll < S.rollLo || roll > S.rollHi || pitch < S.lo || pitch > S.hi) return null;
  let p0 = at(a, 1), p1 = p0, r0 = m.R, r1 = r0, y0 = m.Y, y1 = y0;
  for (let k = a; k <= c; k++) { const q = at(k, 1); if (q < p0) p0 = q; else if (q > p1) p1 = q; }
  for (let k = c; k < m.hN; k++) {
    const r = at(k, 2), y = at(k, 3);
    if (r < r0) r0 = r; else if (r > r1) r1 = r;
    if (y < y0) y0 = y; else if (y > y1) y1 = y;
  }
  // A Ham Spin inside the roll is no 540's.
  if (S === HALF_MATTY_540) for (let k = a; k < c; k++) { const y = at(k, 3); if (y < y0) y0 = y; else if (y > y1) y1 = y; }
  const side = Math.max(r1 - r0, y1 - y0);
  return p1 - p0 <= S.cross && side <= S.side ? { ta: at(a, 0), c: at(c, 1), roll, pitch, side } : null;
}

// The Half Matty (Acro): it passes under an object upright and backwards, when
// a half roll and a half flip forwards brought it there. Called once the push
// is over (HALF_MATTY.still): pushed on past hi it is a whole flip, a Cube's or
// a Half Mavvy's, and none. A touch, a crash or a disarm before then: none.
function halfMattyStep(g, s) {
  const M = MATTY, S = HALF_MATTY, B = g.B, m = g.mt;
  if (s.contact) return;
  if (m.half) {
    const h = m.half;
    let i = m.hN - 1;
    while (i > 0 && i > m.hN - 20 && s.t - m.h[(i % MT_CAP) * 4] < 0.02) i--;
    const k = (i % MT_CAP) * 4, slow = S.still * (s.t - m.h[k]);
    if (m.P - h.c > S.hi || m.base > h.ta + SEG_SLACK_S) m.half = null;
    // Over too when a roll or a yaw begins: that is the next trick's.
    else if (m.P - m.h[k + 1] < slow || Math.abs(m.R - m.h[k + 2]) > 2 * slow || Math.abs(m.Y - m.h[k + 3]) > 2 * slow) halfMattyCall(g, s);
    return;
  }
  if (s.uz < M.up || s.t - m.invT > S.maxS) return;
  const along = alongNose(s);
  // Flown off nose first after it: none.
  if (along > M.fwd) m.invT = -Infinity;
  if (!(along < 0)) return;
  const hit = mattyExit(g, s, along, (w) => halfMattyRoll(w, s.t, S), true);
  if (hit) {
    const { f, i: b } = hit;
    m.half = { ...f, b, t: s.t, z: s.z, back: -along, box: Array.from(B.subarray(b * 6, b * 6 + 6), r3l) };
  } else if (-along >= HALF_MATTY_540.outMs) {
    const w = halfMattyRoll(m, s.t, HALF_MATTY_540);
    if (w && w.ta >= m.hurt) m.half = { ...w, b: -1, t: s.t, z: s.z, back: -along, box: null };
  }
}

// The Half Matty waiting for its push to end, called now, as of its pass.
function halfMattyCall(g, s) {
  const m = g.mt, h = m.half, D = 180 / Math.PI;
  m.half = null;
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, h.b < 0 ? 'halfmatty540' : 'halfmatty', 'a roll of ' + Math.round(h.roll * D) + '° to upside down, ' + Math.round(h.pitch * D) + '° of pitch forwards, out backwards ' + (h.b < 0 ? '' : 'under the object ') + 'at ' + h.back.toFixed(1) + ' m/s', s, {
    tFrom: r3l(h.ta), tRun: r3l(h.ta), t1: r3l(h.ta), t2: r3l(h.t), z2: r3l(h.z), obj: h.b < 0 ? [] : [h.b], boxes: h.b < 0 ? [] : [[h.b, ...h.box]],
    rollDeg: Math.round(h.roll * D), pitchDeg: Math.round(h.pitch * D), backMs: r3l(h.back), sideDeg: Math.round(h.side * D),
  });
  m.base = s.t; m.invT = -Infinity; m.over.length = 0;
  g.on = 0; g.run = 0;
}

// The speed along the nose, level: under 0 is backwards.
function alongNose(s) {
  const n = Math.hypot(s.fx, s.fy);
  return n > 1e-6 ? (s.vx * s.fx + s.vy * s.fy) / n : 0;
}

// Is box i overhead, its underside reach or less above the quad?
function underBox(B, i, s, reach) {
  const k = i * 6;
  return s.x >= B[k] && s.x <= B[k + 3] && s.y >= B[k + 1] && s.y <= B[k + 4] && B[k + 2] > s.z && B[k + 2] - s.z <= reach;
}

// Room to fly over an object, for one the quad did not fly over first
// (freestanding): above, m of clear air over it; roof, m2: a slab this big is
// a building's floor, ceiling or roof (the House ceiling 222, the Bando floors 558; the
// Depot's mezzanine, 155, is an object); near: boxes this close are one.
export const FREE = Object.freeze({ above: 1.5, roof: 200, near: 0.05 });

// The slab box i is part of: the boxes of its underside and top that touch it, or one another.
function slabOf(g, i) {
  const memo = g.slab || (g.slab = []);
  if (memo[i]) return memo[i];
  const B = g.B, e = FREE.near, mem = [i], seen = new Set(mem);
  let m2 = 0;
  for (let q = 0; q < mem.length; q++) {
    const a = mem[q] * 6;
    m2 += (B[a + 3] - B[a]) * (B[a + 4] - B[a + 1]);
    for (let j = 0; j < g.n; j++) {
      const c = j * 6;
      if (Math.abs(B[a + 2] - B[c + 2]) <= e && Math.abs(B[a + 5] - B[c + 5]) <= e && B[a] <= B[c + 3] + e && B[c] <= B[a + 3] + e
        && B[a + 1] <= B[c + 4] + e && B[c + 1] <= B[a + 4] + e && !seen.has(j)) { seen.add(j); mem.push(j); }
    }
  }
  const out = { mem, m2 };
  for (const j of mem) memo[j] = out;
  return out;
}

// Is box i, overhead, freestanding (FREE)? Where the quad is, the boxes standing on it or on
// one another are one object with it: clear air over the top one, and none of them a roof.
function freeAbove(g, i, s) {
  const B = g.B, col = [];
  let top = B[i * 6 + 5], next = Infinity;
  for (let j = 0; j < g.n; j++) {
    const k = j * 6;
    if (j !== i && s.x >= B[k] && s.x <= B[k + 3] && s.y >= B[k + 1] && s.y <= B[k + 4] && B[k + 5] > top) col.push(j);
  }
  const mem = [i];
  for (const j of col.sort((a, b) => B[a * 6 + 2] - B[b * 6 + 2])) {
    if (B[j * 6 + 2] > top + FREE.near) { next = B[j * 6 + 2]; break; }
    mem.push(j);
    top = Math.max(top, B[j * 6 + 5]);
  }
  return next - top >= FREE.above && mem.every((j) => slabOf(g, j).m2 < FREE.roof);
}

// The way out every trick of the Matty family shares: upright (the caller's test), backwards,
// under an object. A trick is its shape. Which object, two ways:
// - over, then under (no free): the one the quad was over (m.over); shape(m, o),
//   what was flown over object o, or null when it was not that trick. The object
//   flown over last goes first. A pass forwards is no way out, and is done with that object:
//   for a Matty at any speed (gone), for its kin at WAY.outMs (a drift under it is not).
// - approached, then under (free): any freestanding one (freeAbove); shape(m).
//   The lowest goes first. A roof is none, nor is anything above it: what stands on a
//   roof is no way round it.
// { o, i, f }: the object flown over, the box overhead and the shape, or null.
function mattyExit(g, s, along, shape, free) {
  const m = g.mt, B = g.B;
  let hit = null, forward = 0, f = null;
  if (free) {
    if (!(along < 0)) return null;
    const over = [];
    for (let i = 0; i < g.nA; i++) if (underBox(B, i, s, MATTY.reach)) over.push(i);
    if (!over.length || !(f = shape(m))) return null;
    for (const i of over.sort((a, b) => B[a * 6 + 2] - B[b * 6 + 2])) {
      if (slabOf(g, i).m2 >= FREE.roof) return null;
      if (freeAbove(g, i, s)) return { o: null, i, f };
    }
    return null;
  }
  for (let i = 0; i < g.nA; i++) {
    if (!underBox(B, i, s, MATTY.reach)) continue;
    for (const o of m.over) {
      if (o.to >= s.t || !sameObj(g, o.b, i)) continue;
      if (!(along < 0)) { o.gone = 1; if (along >= WAY.outMs) forward = o.off = 1; continue; }
      f = shape(m, o);
      if (f && (!hit || o.to > hit.o.to)) hit = { o, i, f };
    }
  }
  if (forward) m.over = m.over.filter((o) => !o.off);
  return hit;
}

// The Matty (Acro): the first pass upright back under an object flown over
// decides, by the way it is flown. Backwards, after a front flip over that
// object, is a Matty, called there. Forwards is none, and the object is done with.
function mattyStep(g, s) {
  const M = MATTY, B = g.B, m = g.mt;
  m.wait = 0;
  if (s.contact) { mattyReset(g); return; }
  m.P += s.dp; m.R += s.dr; m.Y += s.dy;
  if (s.uz < 0) { m.invT = s.t; m.overT = s.t; }
  if (s.t - m.hT >= MT_DT) {
    const i = (m.hN % MT_CAP) * 4;
    m.h[i] = s.t; m.h[i + 1] = m.P; m.h[i + 2] = m.R; m.h[i + 3] = m.Y;
    m.hu[m.hN % MT_CAP] = s.uz;
    m.ha[m.hN % MT_CAP] = (s.vx * s.fx + s.vy * s.fy) / Math.max(1e-6, Math.hypot(s.fx, s.fy));
    m.hf[m.hN % MT_CAP] = s.fz; m.hl[m.hN % MT_CAP] = leanTo(s, 1);
    m.hx[(m.hN % MT_CAP) * 3] = s.x; m.hx[(m.hN % MT_CAP) * 3 + 1] = s.y; m.hx[(m.hN % MT_CAP) * 3 + 2] = s.z;
    m.hN++; m.hT = s.t;
  }
  for (let k = m.over.length - 1; k >= 0; k--) if (s.t - m.over[k].to > ANTI.maxS) m.over.splice(k, 1);
  for (let k = 0; k < g.dnN; k++) {
    const b = g.dn[k], o = m.over.find((x) => x.b === b);
    if (!o) m.over.push({ b, from: s.t, to: s.t, gone: 0, off: 0, side: alongSide(s), along: alongNose(s) });
    else { if (o.gone || s.t - o.to > 0.1) { o.from = s.t; o.gone = 0; o.side = alongSide(s); o.along = alongNose(s); } o.to = s.t; }
  }
  if (!m.over.length || s.uz < M.up) return;
  const along = alongNose(s), flip = (w, o) => {
    if (o.gone || s.t - o.to > M.maxS) return null;
    // Out too slowly for the Power Matty its first flip waits for (m.held): the second is a Matty.
    return mattyFlip(w, o) || (m.held > m.base && along > -WAY.outMs ? mattyFlip(w, o, 1, M.lo, M.hi, m.held) : null);
  };
  const hit = mattyExit(g, s, along, flip);
  if (hit) {
    const { o, i, f } = hit, D = 180 / Math.PI;
    if (g.pend) loopFlush(g, s);
    loopVerdict(g, 'matty', 'a front flip of ' + Math.round(f.turn * D) + '° over the object, back under it backwards at ' + (-along).toFixed(1) + ' m/s, ' + (s.t - o.to).toFixed(2) + ' s after it was last over it', s, {
      tFrom: r3l(f.ta), tRun: r3l(f.ta), t1: r3l(f.ta), tO: r3l(o.to), obj: [o.b, i],
      boxes: [...new Set([o.b, i])].map((b) => [b, ...Array.from(B.subarray(b * 6, b * 6 + 6), r3l)]),
      turnDeg: Math.round(f.turn * D), backMs: r3l(-along), backS: r3l(s.t - o.to), sideDeg: Math.round(f.side * D),
    });
    m.base = s.t; m.over.length = 0;
    return;
  }
  if (along < M.fwd) for (const o of m.over) if (flip(m, o)) { m.wait = 1; break; }
}

// The Matty's kin (WAY, WAYS), a step on: one that has passed back under waits
// out its stillS (g.way), and one that may still come back under holds what its
// turning was called (m.keep, mayPass).
function wayStep(g, s) {
  const m = g.mt, w = g.way;
  if (s.contact) m.keep = Infinity;
  if (w) {
    if (s.slam || (s.contact && s.t - w.t2 < WAY.touchS)) { g.way = null; if (w.sl) sidePay(g, s, w.sl); return; }
    // (Leaned over with nothing touched, the next trick has begun: two are two.)
    const on = w.back ? ropeBack(g, s, w.back) : 0;
    if (w.fall) {
      if (s.contact || on < 0) { g.way = null; if (w.sl) sidePay(g, s, w.sl); return; }
      // (Over again, or a half turn of yaw: the next trick has begun.)
      if (s.t < w.t2 + WAY.stillS || (s.vz < 0 && s.t - w.t2 < DUTCH.fallS && s.uz >= 0 && Math.abs(m.Y - w.Y) < FORANI.yaw)) return;
      w.fall = 0; w.dutch = 1;
    }
    if (s.contact) w.hit = 1;
    if (on < 0) g.way = null;
    if ((on && !w.dutch) || s.t < w.t2 + WAY.stillS) return;
    g.way = null;
    if (s.uz >= MATTY.up || !w.hit) { wayCall(g, s, w); return; }
  }
  if (s.contact) return;
  if (m.half || g.rew || g.shut) { m.keep = Infinity; return; }
  // (The pass is looked for on every step: a bar is gone under in one row's time.)
  const along = alongNose(s);
  if (s.uz >= MATTY.up && -along >= WAY.outMs) for (const W of WAYS) {
    if (!W.shape) continue;
    const hit = mattyExit(g, s, along, (k, o) => W.shape(g, s, o), W.free);
    if (hit) {
      const { o, i, f } = hit;
      g.way = {
        id: W.id, f, t2: s.t, z2: s.z, tO: o ? o.to : -1, obj: o ? [o.b, i] : [i], why: f.why + ', back under the object backwards at ' + (-along).toFixed(1) + ' m/s',
        more: { turnDeg: Math.round(f.turn * 180 / Math.PI), backMs: r3l(-along), sideDeg: Math.round(f.side * 180 / Math.PI), ...f.more },
      };
      m.keep = f.ta; m.keepW = W;
      return;
    }
  }
  if (m.hT !== s.t) return;
  m.keep = Infinity;
  for (const W of WAYS) {
    const t = W.may(g, s, along);
    if (t < m.keep) { m.keep = t; m.keepW = W; }
  }
}
// The two whose turning was called as a Front Flip or a Roll before, and is held for them.
const LONG_WAYS = Object.freeze({ powermatty: 1, doubledutch: 1 });
function wayCall(g, s, w) {
  const m = g.mt, B = g.B, f = w.f;
  if (m.base > f.ta + SETTLE_S) { if (w.sl && m.base <= w.sl.tFrom + SETTLE_S) sidePay(g, s, w.sl); return; }
  if (w.id === 'antimatty') loopBackOut(g, f.ta);
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, w.id, w.why, s, {
    tFrom: r3l(f.ta), tRun: r3l(f.ta), t1: r3l(f.ta), tO: w.tO >= 0 ? r3l(w.tO) : null, t2: r3l(w.t2), z2: r3l(w.z2), obj: w.obj,
    boxes: [...new Set(w.obj)].map((b) => [b, ...Array.from(B.subarray(b * 6, b * 6 + 6), r3l)]),
    ...w.more,
  });
  m.base = w.t2; m.invT = m.overT = -Infinity;
  // A Side Loop or a Mavvy Roll begun since the pass is the next trick's, whichever of them this is (ruled).
  m.side = m.side.filter((e) => e.t > w.t2); m.mav = m.mav.filter((e) => e.t > w.t2);
  // (kept: what is flown before and after such a loop keeps its own name and pay: stepDetector, whipStep, finishLoop.)
  if (!LONG_WAYS[w.id]) { for (const e of m.side) e.kept = 1; for (const e of m.mav) e.kept = 1; }
  // After a Power Matty or a Double Dutch, any other loop or flip begun since then is too.
  const cut = LONG_WAYS[w.id] ? w.t2 : Infinity;
  m.over = m.over.filter((o) => o.from > cut);
  if (!(g.on && g.t1 > cut)) { g.on = 0; g.run = 0; }
}

// Is there a loop still under way that wayCall kept, after any of them but LONG_WAYS?
function keptOver(m) { return m.side.some((e) => e.kept) || m.mav.some((e) => e.kept); }

// The Anti Matty's back flip over o (ANTI), as far as it has turned, or null.
function antiShape(g, s, o) {
  const m = g.mt;
  if (s.t - o.to > ANTI.maxS) return null;
  const f = mattyFlip(m, o, -1);
  if (!f) return null;
  let top = s.fz;
  for (let k = m.hN - 1; k >= Math.max(0, m.hN - MT_CAP) && m.hu[k % MT_CAP] >= 0; k--) top = Math.max(top, m.hf[k % MT_CAP]);
  const back = Math.asin(Math.min(1, top)), D = 180 / Math.PI;
  if (back < ANTI.over || back > ANTI.overHi) return null;
  f.why = 'a back flip of ' + Math.round(f.turn * D) + '° over the object, ' + Math.round(back * D) + '° past level';
  f.more = { pastDeg: Math.round(back * D), tiltDeg: Math.round(Math.asin(Math.max(-1, Math.min(1, s.fz))) * D) };
  return f;
}

// The Power Matty's two front flips over o (POWER), up to now, or null.
function powerShape(g, s, o, from) {
  const S = POWER, m = g.mt, at = (k, c) => m.h[(k % MT_CAP) * 4 + c];
  if (s.t - o.to > MATTY.maxS) return null;
  const f = mattyFlip(m, o, 1, S.lo, S.hi, from);
  if (!f || f.ta < m.hurt) return null;
  // No rest where the first flip comes round.
  const p0 = m.P - f.turn;
  for (let k = m.hN - 1, z = k; k >= Math.max(0, m.hN - MT_CAP) && at(k, 0) >= f.ta; k--) {
    const p = at(k, 1) - p0;
    if (p > MATTY.hi || m.hu[k % MT_CAP] < MATTY.up) { z = k - 1; continue; }
    if (p < Math.PI / 2) break;
    while (at(z, 0) - at(k, 0) > S.restS + 1e-6) z--;
    if (at(z, 0) - at(k, 0) >= S.restS - MT_DT / 2 && at(z, 1) - at(k, 1) < S.rate * (at(z, 0) - at(k, 0))) return p < MATTY.lo ? powerShape(g, s, o, at(z, 0)) : null;
  }
  // te: when it was done turning: what begins after that is another trick.
  let e = m.hN - 1;
  while (at(e, 0) > f.ta && at(e, 1) >= m.P - MATTY.slack) e--;
  f.more = { te: at(e, 0) };
  f.why = 'two front flips, ' + Math.round(f.turn * 180 / Math.PI) + '° over the object';
  return f;
}

// The last whole roll flown nose down (DIVE_ROLL; down: the nose's height at most), or null: ta the pitch's start,
// p0 its pitch there, in how far it had pitched when the roll began, roll, tz the roll's end,
// pz and rz the pitch and roll there, nose its highest in the roll, a and z the roll's rows.
function diveRoll(m, down = DIVE_ROLL.nose) {
  const S = DIVE_ROLL, H = m.h, n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP), at = (k, c) => H[(k % MT_CAP) * 4 + c], nose = (k) => m.hf[k % MT_CAP];
  const now = at(n, 0), from = Math.max(m.base, m.hurt);
  let e = n;
  while (e > k0 && nose(e) > down && now - at(e, 0) <= S.lateS) e--;
  if (nose(e) > down || at(e, 0) < from) return null;
  // The most roll one way while it was down: rows a to z, sg its way.
  let a = e, z = e, best = 0, sg = 1, lo = e, hi = e;
  for (let k = e; k >= k0 && nose(k) <= down && at(k, 0) >= from && at(e, 0) - at(k, 0) <= S.maxS; k--) {
    const r = at(k, 2);
    if (r < at(lo, 2)) lo = k;
    if (r > at(hi, 2)) hi = k;
    if (at(hi, 2) - r > best) { best = at(hi, 2) - r; a = k; z = hi; sg = 1; }
    if (r - at(lo, 2) > best) { best = r - at(lo, 2); a = k; z = lo; sg = -1; }
  }
  if (best < S.part || best > S.hi) return null;
  const ra = at(a, 2), rz = at(z, 2);
  while (a < z && sg * (at(a, 2) - ra) < 0.17) a++;
  while (z > a && sg * (rz - at(z, 2)) < 0.17) z--;
  let b = a;
  // (Back past level, the pitch still going the same way, is the trick before it.
  // level: the most upright so far, once the way in is long enough.)
  for (let k = a, level = 0; k >= k0 && at(a, 0) - at(k, 0) <= S.leadS && at(k, 0) >= from; k--) {
    const up = m.hu[k % MT_CAP];
    if (level && (up < S.up || (up < level - 0.02 && at(k, 1) < at(b, 1) - 0.1))) break;
    if (at(k, 1) < at(b, 1)) b = k;
    if (up >= S.up && at(a, 1) - at(k, 1) >= S.in) level = Math.max(level, up);
  }
  const p0 = at(b, 1), inn = at(a, 1) - p0;
  while (b < a && at(b + 1, 1) < p0 + MATTY.slack) b++;
  if (inn < S.in || inn > S.inHi || m.hu[b % MT_CAP] < S.up) return null;
  let p1 = Infinity, p2 = -Infinity, top = -1;
  for (let k = a; k <= z; k++) { const p = at(k, 1); if (p < p1) p1 = p; if (p > p2) p2 = p; if (nose(k) > top) top = nose(k); }
  if (p2 - p1 > S.held) return null;
  return { ta: at(b, 0), p0, in: inn, roll: best, tz: at(z, 0), pz: at(z, 1), rz, nose: top, a, z, b };
}

// The Matty Twister over o (TWIST), as far as it has turned, or null; part: any part of the flip.
function twistShape(g, s, o, part) {
  return twistAt(g, s, o, part, DIVE_ROLL.nose) || twistAt(g, s, o, part, TWIST.nose);
}
function twistAt(g, s, o, part, down) {
  const S = TWIST, m = g.mt, D = 180 / Math.PI;
  if (s.t - o.to > S.maxS) return null;
  const f = diveRoll(m, down);
  if (!f) return null;
  const turn = m.P - f.p0, y = (k) => m.h[(k % MT_CAP) * 4 + 3];
  if (turn > S.hi || (part ? m.P < f.pz - DIVE_ROLL.held : turn < S.lo || f.roll < DIVE_ROLL.lo)) return null;
  let y0 = m.Y, y1 = y0;
  for (let k = f.b; k < m.hN; k++) { if (y(k) < y0) y0 = y(k); else if (y(k) > y1) y1 = y(k); }
  const side = Math.max(y1 - y0, Math.abs(m.R - f.rz));
  // Over the object as it went round, or just before.
  if (side > S.side || f.ta > o.to + MATTY.late || o.from > f.tz + MATTY.late) return null;
  if (!part && -alongNose(s) < S.straight * Math.hypot(s.vx, s.vy)) return null;
  f.turn = turn; f.side = side;
  f.why = Math.round(f.in * D) + '° forwards over the object, ' + Math.round(f.roll * D) + '° of roll, and on round to ' + Math.round(turn * D) + '°';
  f.more = { inDeg: Math.round(f.in * D), rollDeg: Math.round(f.roll * D), noseDeg: Math.round(Math.asin(f.nose) * D) };
  return f;
}

// The Forani up to now (FORANI), or null; part: any of it, once the yaw is flown.
function foraniShape(g, s, part) {
  const S = FORANI, m = g.mt, H = m.h, n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP), D = 180 / Math.PI;
  const at = (k, c) => H[(k % MT_CAP) * 4 + c], up = (k) => m.hu[k % MT_CAP], from = Math.max(m.base, m.hurt);
  if (s.t - m.overT > S.lateS || n < 0) return null;
  let i1 = n;
  while (i1 > k0 && up(i1) >= 0) i1--;
  let i0 = i1, deep = 1, y0 = Infinity, y1 = -Infinity;
  for (; i0 > k0 && up(i0) < 0 && at(i1, 0) - at(i0, 0) <= S.invS; i0--) {
    if (up(i0) < deep) deep = up(i0);
    const y = at(i0, 3);
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const yaw = Math.abs(at(i1, 3) - at(i0, 3));
  if (up(i0) < 0 || at(i0, 0) < from || deep > S.deep || yaw < S.yaw || yaw > S.yawHi || y1 - y0 > yaw + S.slack) return null;
  let a = i0;
  for (let k = i0; k >= k0 && at(i0, 0) - at(k, 0) <= S.leadS && at(k, 0) >= from; k--) if (at(k, 1) < at(a, 1)) a = k;
  const p0 = at(a, 1), turn = m.P - p0;
  while (a < i0 && at(a + 1, 1) < p0 + MATTY.slack) a++;
  if (up(a) < S.up || at(i0, 1) - p0 < S.in || turn > S.hi || (!part && turn < S.lo)) return null;
  let r0 = m.R, r1 = r0, z0 = m.Y, z1 = z0;
  for (let k = a; k <= n; k++) {
    const r = at(k, 2), y = at(k, 3);
    if (r < r0) r0 = r; else if (r > r1) r1 = r;
    if (k > i1) { if (y < z0) z0 = y; else if (y > z1) z1 = y; }
  }
  const side = Math.max(r1 - r0, z1 - z0);
  if (side > S.side) return null;
  return {
    ta: at(a, 0), turn, side, why: 'a front flip of ' + Math.round(turn * D) + '° with ' + Math.round(yaw * D) + '° of yaw upside down',
    more: { yawDeg: Math.round(yaw * D), overS: r3l(at(i1, 0) - at(i0, 0)) },
  };
}

// How far it climbed to the top of dive f, in front of an object: { up, i the object }, or null (EJECT).
function ejectClimb(g, f) {
  const E = EJECT, m = g.mt, B = g.B, t = (k) => m.h[(k % MT_CAP) * 4], x = (k, j) => m.hx[(k % MT_CAP) * 3 + j], k0 = Math.max(0, m.hN - MT_CAP);
  let top = f.b, low = f.b;
  for (let k = f.b; k <= f.z; k++) if (x(k, 2) > x(top, 2)) top = k;
  for (let k = f.b; k >= k0 && t(f.b) - t(k) <= E.climbS; k--) if (x(k, 2) < x(low, 2)) low = k;
  const up = x(top, 2) - x(low, 2);
  if (up < E.climb) return null;
  for (let i = 0; i < g.nA; i++) {
    const o = i * 6;
    if (B[o + 5] - x(low, 2) < 1) continue;
    for (let k = low; k <= top; k += 5) if (x(k, 2) >= B[o + 2] && x(k, 2) <= B[o + 5] && levelTo(B, o, x(k, 0), x(k, 1)) <= E.beside) return { up, i };
  }
  return null;
}
// The Eject Roll so far: the dive's roll with the nose far enough down, not pitched on forwards.
function ejectDive(g, s) {
  const m = g.mt, f = diveRoll(m);
  return f && f.nose <= EJECT.nose && s.t - f.tz <= EJECT.outS && m.P - f.pz <= DIVE_ROLL.held ? f : null;
}
function ejectStep(g, s) {
  const E = EJECT, m = g.mt;
  if (s.contact || m.hT !== s.t || s.uz < E.up || g.way) return;
  const f = ejectDive(g, s);
  if (!f || f.roll < DIVE_ROLL.lo || f.pz - m.P < E.back || Math.abs(m.R - f.rz) > MATTY.side) return;
  const c = ejectClimb(g, f), D = 180 / Math.PI;
  if (!c) return;
  g.way = {
    id: 'ejectroll', f, t2: s.t, z2: s.z, tO: -1, obj: [c.i], why: 'up ' + c.up.toFixed(1) + ' m in front of the object, over ' + Math.round(f.in * D) + '° to nose down, ' + Math.round(f.roll * D) + '° of roll in the dive, and pulled out',
    more: { climbM: r3l(c.up), inDeg: Math.round(f.in * D), rollDeg: Math.round(f.roll * D), noseDeg: Math.round(Math.asin(f.nose) * D), outDeg: Math.round((f.pz - m.P) * D) },
  };
}

// How fast it flies to its left, level across the nose (m/s).
function alongSide(s) { const n = Math.hypot(s.fx, s.fy); return n > 1e-6 ? (s.vy * s.fx - s.vx * s.fy) / n : 0; }

// How far it leans the way sg (1 its left, -1 its right), level across the nose, rad.
function leanTo(s, sg) { return Math.atan2(sg * (s.uy * s.fx - s.ux * s.fy) / Math.max(1e-6, Math.hypot(s.fx, s.fy)), s.uz); }

// The lean back of a Jump Rope (b: rd its way, rx the most roll, rt when it last grew): 0 once
// it has stopped or turned round; 1 before; -1 when it went on round, one roll with it.
function ropeBack(g, s, b) {
  if (!b.rd) return 0;
  const r = b.rd * g.mt.R;
  if (r > b.rx + 0.035) { b.rx = r; b.rt = s.t; }
  if (b.rx - r > 0.087 || s.t - b.rt >= ROPE.backS) { b.rd = 0; return 0; }
  return s.uz < ROPE.up ? -1 : 1;
}

// The Jump Rope (ROPE). m.rope: the object just come over: { b, t, ta, sg its way
// across, x, y, ux, uy where and which way, P, Y the pitch and yaw then, lean, far the furthest lean back }.
function ropeStep(g, s) {
  if (g.shut) return;
  const S = ROPE, m = g.mt, B = g.B, w = m.rope, D = 180 / Math.PI;
  if (s.contact || s.uz < S.up) { m.rope = null; return; }
  if (w) {
    const k = w.b * 6;
    w.far = Math.min(w.far, leanTo(s, w.sg));
    if (s.t - w.t > S.maxS || Math.abs(m.P - w.P) > S.turn || Math.abs(m.Y - w.Y) > S.turn || m.base > w.t) { m.rope = null; return; }
    if (g.way || w.far > -S.lean || s.z > B[k + 5] - S.drop || (s.x - w.x) * w.ux + (s.y - w.y) * w.uy <= 0 || !levelTo(B, k, s.x, s.y)) return;
    m.rope = null;
    g.way = {
      id: 'jumprope', back: { rd: m.R > w.R ? 1 : -1, rx: -Infinity, rt: s.t }, f: { ta: w.ta }, t2: s.t, z2: s.z, tO: w.t, obj: [w.b],
      why: 'up one side of the object and down the other at ' + w.side.toFixed(1) + ' m/s sideways, leaned ' + Math.round(w.lean * D) + '° over it and ' + Math.round(-w.far * D) + '° back',
      more: { sideMs: r3l(w.side), leanDeg: Math.round(w.lean * D), backDeg: Math.round(-w.far * D), yawDeg: Math.round(w.yaw * D) },
    };
    return;
  }
  const lv = Math.hypot(s.fx, s.fy), side = lv > 1e-6 ? (s.vy * s.fx - s.vx * s.fy) / lv : 0, sg = side > 0 ? 1 : -1;
  if (Math.abs(side) < S.sideMs || Math.abs(alongNose(s)) > S.fwd * Math.abs(side) || leanTo(s, sg) < S.lean) return;
  for (const o of m.over) {
    if (o.from !== s.t) continue;
    // Back over the climb: right side up all the way, from under its top; and the yaw before it.
    const k0 = Math.max(0, m.hN - MT_CAP), t = (k) => m.h[(k % MT_CAP) * 4], z = (k) => m.hx[(k % MT_CAP) * 3 + 2];
    let low = m.hN - 1, yaw = 0, ok = true;
    for (let k = m.hN - 1; k >= k0 && s.t - t(k) <= S.yawS && t(k) >= m.base; k--) {
      if (s.t - t(k) <= S.climbS) { if (z(k) < z(low)) low = k; if (m.hu[k % MT_CAP] < S.up) ok = false; }
      yaw = Math.max(yaw, Math.abs(m.Y - m.h[(k % MT_CAP) * 4 + 3]));
    }
    if (!ok || yaw < S.yaw || yaw > S.yawHi || z(low) > B[o.b * 6 + 5] - S.drop) continue;
    const v = Math.hypot(s.vx, s.vy);
    m.rope = { b: o.b, t: s.t, ta: t(low), sg, x: s.x, y: s.y, ux: s.vx / v, uy: s.vy / v, P: m.P, R: m.R, Y: m.Y, side: Math.abs(side), lean: leanTo(s, sg), far: Infinity, yaw };
    return;
  }
}

// The Double Dutch's rope and roll over o (DUTCH), as far as it is flown, or null: ta the
// climb's start, a the row its roll began at, sg the way across (1 its left), roll, lean, yaw, x, y, ux, uy
// where and which way it came over.
function dutchRoll(g, s, o) {
  const S = DUTCH, R = ROPE, m = g.mt, n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP), at = (k, c) => m.h[(k % MT_CAP) * 4 + c], x = (k, c) => m.hx[(k % MT_CAP) * 3 + c];
  if (s.t - o.from > S.maxS || o.from < m.base) return null;
  // The row it came over at, and the way it went.
  let i = n;
  while (i > k0 && at(i, 0) > o.from) i--;
  if (i - 3 <= k0 || i + 3 > n) return null;
  const vx = x(i + 3, 0) - x(i - 3, 0), vy = x(i + 3, 1) - x(i - 3, 1), v = Math.hypot(vx, vy);
  if (v < 1e-6 || !(Math.abs(o.side) >= S.sideMs) || Math.abs(o.along) > S.fwd * Math.abs(o.side)) return null;
  const sg = o.side > 0 ? 1 : -1;
  // The roll's start: the least roll its way near there.
  let a = -1;
  for (let k = n; k > k0 && at(k, 0) >= Math.max(m.base, o.from - S.leadS); k--) if (at(k, 0) <= o.from + S.lateS && (a < 0 || sg * at(k, 2) < sg * at(a, 2))) a = k;
  if (a < 0) return null;
  const r0 = at(a, 2), lean = sg * m.hl[a % MT_CAP];
  if (lean < S.lean) return null;
  let top = 0;
  for (let k = a, z = a; k <= n; k++) {
    const r = sg * (at(k, 2) - r0);
    while (at(k, 0) - at(z, 0) > POWER.restS + 1e-6) z++;
    // (At rest before it is level, or upside down again.)
    if (top >= S.part && (top < S.lo ? sg * m.hl[k % MT_CAP] > MATTY.slack : m.hu[k % MT_CAP] < 0) && at(k, 0) - at(z, 0) >= POWER.restS - MT_DT / 2 && sg * (at(k, 2) - at(z, 2)) < POWER.rate * (at(k, 0) - at(z, 0))) return null;
    if (r > top) top = r;
    else if (top - r > S.back && top < S.lo) return null;
    if (Math.abs(at(k, 1) - at(a, 1)) > R.turn || Math.abs(at(k, 3) - at(a, 3)) > R.turn) return null;
  }
  if (top < S.part || top > S.hi) return null;
  // The climb before it, right side up from under the top; and the yaw.
  let low = a, yaw = 0;
  for (let k = a; k > k0 && at(a, 0) - at(k, 0) <= R.yawS && at(k, 0) >= m.base; k--) {
    if (at(a, 0) - at(k, 0) <= R.climbS) { if (x(k, 2) < x(low, 2)) low = k; if (m.hu[k % MT_CAP] < R.up) return null; }
    yaw = Math.max(yaw, Math.abs(at(a, 3) - at(k, 3)));
  }
  if (yaw < R.yaw || yaw > R.yawHi || x(low, 2) > g.B[o.b * 6 + 5] - R.drop) return null;
  return { ta: at(low, 0), a, sg, roll: top, lean, yaw, x: x(i, 0), y: x(i, 1), ux: vx / v, uy: vy / v };
}
function dutchStep(g, s) {
  const m = g.mt, B = g.B, D = 180 / Math.PI;
  if (g.shut || g.way || s.contact || m.hT !== s.t || !m.over.length || s.uz < ROPE.up) return;
  for (const o of m.over) {
    const top = B[o.b * 6 + 5] - ROPE.drop;
    if (s.z > top || s.t - o.from > DUTCH.maxS) continue;
    const f = dutchRoll(g, s, o);
    if (!f || f.roll < DUTCH.lo) continue;
    // Down beyond every part of it that it has been over: past the middle of each, and off it.
    if (!m.over.every((p) => {
      const k = p.b * 6;
      return !sameObj(g, p.b, o.b) || (levelTo(B, k, s.x, s.y) && (s.x - (B[k] + B[k + 3]) / 2) * f.ux + (s.y - (B[k + 1] + B[k + 4]) / 2) * f.uy > 0);
    })) continue;
    let far = 0;
    for (let k = m.hN - 1; k > f.a && f.sg * (m.h[(k % MT_CAP) * 4 + 2] - m.h[(f.a % MT_CAP) * 4 + 2]) >= DUTCH.part; k--) far = Math.max(far, -f.sg * m.hl[k % MT_CAP]);
    if (far < DUTCH.over) continue;
    g.way = {
      id: 'doubledutch', fall: 1, Y: m.Y, back: { rd: f.sg, rx: -Infinity, rt: s.t }, f, t2: s.t, z2: s.z, tO: o.from, obj: [o.b],
      why: 'up one side of the object and down the other at ' + Math.abs(o.side).toFixed(1) + ' m/s sideways, with ' + Math.round(f.roll * D) + '° of roll from ' + Math.round(f.lean * D) + '° of lean',
      more: { sideMs: r3l(Math.abs(o.side)), leanDeg: Math.round(f.lean * D), rollDeg: Math.round(f.roll * D), backDeg: Math.round(far * D), yawDeg: Math.round(f.yaw * D) },
    };
    m.rope = null;
    return;
  }
}

// The kin: shape(g, s, o), what was flown (over o) up to now, or null; may, when that turning
// began if a pass under would still make it one, else Infinity; calls(id, dir): what the
// turning may have been called by then, and waits; free: mattyExit's.
const WAYS = Object.freeze([
  { id: 'antimatty', shape: antiShape, free: false, calls: (id, dir) => id === 'flip' && dir < 0,
    may: (g, s, along) => (s.uz >= MATTY.up && along < MATTY.fwd ? g.mt.over.reduce((t, o) => Math.min(t, (antiShape(g, s, o) || NEVER).ta), Infinity) : Infinity) },
  { id: 'mattytwister', shape: twistShape, free: false, calls: (id, dir) => TWIST_CALLS[id] === 1 && (id !== 'flip' || dir > 0),
    may: (g, s, along) => (s.uz < MATTY.up || along < MATTY.fwd ? g.mt.over.reduce((t, o) => Math.min(t, (twistShape(g, s, o, true) || NEVER).ta), Infinity) : Infinity) },
  { id: 'powermatty', shape: powerShape, free: false, calls: (id, dir) => id === 'flip' && dir > 0,
    may: (g, s, along) => (s.uz < MATTY.up || along < MATTY.fwd ? g.mt.over.reduce((t, o) => Math.min(t, (powerShape(g, s, o) || NEVER).ta), Infinity) : Infinity) },
  { id: 'forani', shape: (g, s) => foraniShape(g, s), free: true, calls: (id, dir) => id === 'juicyflick' || (id === 'flip' && dir > 0),
    may: (g, s, along) => (s.uz < MATTY.up || along < MATTY.fwd ? (foraniShape(g, s, true) || NEVER).ta : Infinity) },
  // No kin, but it waits the same way: its roll, until it has pulled out.
  { id: 'doubledutch', calls: (id) => id === 'roll', may: (g, s) => g.mt.over.reduce((t, o) => Math.min(t, (dutchRoll(g, s, o) || NEVER).ta), Infinity) },
  { id: 'ejectroll', calls: (id) => id === 'roll', may: (g, s) => { const f = s.uz < EJECT.up ? ejectDive(g, s) : null; return f && ejectClimb(g, f) ? f.ta : Infinity; } },
]);
const NEVER = Object.freeze({ ta: Infinity });
const TWIST_CALLS = Object.freeze({ flip: 1, roll: 1, rubik: 1, cubik: 1, juicyflick: 1 });

// The loop gate's calls that know where their own turning began (v.t1).
// The Matty's kin: called a moment after the pass (WAY.stillS), maybe with the next trick under way.
const WAY_IDS = Object.freeze({ doubledutch: 1, antimatty: 1, mattytwister: 1, powermatty: 1, forani: 1, ejectroll: 1, jumprope: 1 });
export const OWN_START = Object.freeze({ matty: 1, doubledutch: 1, antimatty: 1, mattytwister: 1, powermatty: 1, forani: 1, ejectroll: 1, jumprope: 1, halfmatty: 1, halfmatty540: 1, sideloop: 1, segflip: 1, segroll: 1, rewind: 1, mavvyroll: 1, whiplash: 1, flipinvert: 1, rollinvert: 1, uhuh: 1, knifeedge: 1 });
// What a Roll already paid may share with a Side Loop's roll, s.
const SIDE_LEND_S = 0.1;
// The Side Loop (Acro; the owner's ruling of 2026-12-23): a full roll that
// takes the quad round an object. Level under it (up-Z LOOP.level, at
// LOOP.minSpd), over it, back under it, upside down on the way, with
// SIDE_LOOP.roll of roll one way from the last level step under it and SIDE_LOOP.pitch
// or less of pitch, inside LOOP.maxS, SIDE_LOOP.reach or less below it at the
// second pass (these loops fall 2-5 m). Called at the pass back under, or as
// the roll comes round up to SIDE_LOOP.lateS after it. The path goes round the
// object: up past one side of it and down past another (sideTurn): a roll
// between two shelves, or out over an edge and back, goes round nothing. A roll
// that goes round nothing is a Roll, however slow (LOOP_ROLL). No yaw is asked
// for. short: a Roll this far short waits for the rest while it still rolls at
// SIDE_LOOP.turning or more.
export const SIDE_LOOP = Object.freeze({ roll: 5.236, short: 0.524, turning: 0.262, pitch: 1.7, back: 0.52, lateS: 0.5, reach: 6, away: 3 });
// Does the path go round the object? Where the quad passes the middle height of
// the box it began under, up (e.px, e.py) and down again (e.qx, e.qy), against
// that box and each box of the object flown over since (e.o: a parasol's rim
// and spokes): up past one face of one of them and down past another, not the
// same one. How far it drifts along the box is no matter. Gone round, a bob
// back up over that height keeps the way it first came up.
function sideTurn(g, e, s) {
  const B = g.B, k = e.b * 6, z = s.z > (B[k + 2] + B[k + 5]) / 2 ? 1 : 0;
  if (e.over >= 0 && e.o.length < LOOP.maxBoxes) for (let i = 0; i < g.dnN; i++) if (!e.o.includes(g.dn[i]) && sameObj(g, e.b, g.dn[i])) e.o.push(g.dn[i]);
  if (z !== e.hi1) {
    if (!z) { e.qx = s.x; e.qy = s.y; } else if (!e.round) { e.px = s.x; e.py = s.y; }
    e.hi1 = z;
  }
  if (z) return e.round;
  return e.o.some((b) => {
    const c = b * 6, side = (v, a) => (v > B[c + 3 + a] ? 1 : v < B[c + a] ? -1 : 0);
    const ux = side(e.px, 0), uy = side(e.py, 1), dx = side(e.qx, 0), dy = side(e.qy, 1), x = ux * dx, y = uy * dy;
    return x < 0 || y < 0 || (!x && !y && !!(ux || uy) && !!(dx || dy));
  });
}

// A finished Roll may still be a Side Loop's: over the object and turned
// enough (or short of it by SIDE_LOOP.short at most, still rolling), not
// down past the wrong side, and not flown away from it.
function sideMay(g) {
  const B = g.B, s = g.inp, m = g.mt;
  if (!m.side.length) return false;
  let i = m.hN - 1;
  while (i > 0 && i > m.hN - 20 && s.t - m.h[(i % MT_CAP) * 4] < 0.05) i--;
  const k0 = (i % MT_CAP) * 4, need = SIDE_LOOP.roll - (Math.abs(m.R - m.h[k0 + 2]) > SIDE_LOOP.turning * (s.t - m.h[k0]) ? SIDE_LOOP.short : 0);
  return m.side.some((e) => {
    const k = e.b * 6;
    return e.over >= 0 && Math.max(e.hi, -e.lo) >= need && (e.hi1 || e.round)
      && Math.hypot(Math.max(B[k] - s.x, 0, s.x - B[k + 3]), Math.max(B[k + 1] - s.y, 0, s.y - B[k + 4])) <= SIDE_LOOP.away;
  });
}

// Not turned too far for a Mavvy Roll since the pass under (e, one of m.mav).
function mavvyFits(m, e) {
  const S = MAVVY;
  return Math.max(e.hi, -e.lo) <= S.rollHi && Math.abs(m.P - e.P) <= S.pitch && e.y1 - e.y0 <= S.yaw;
}
// A Roll just flown may be a Mavvy Roll's: rolled one way, the object still near.
function mavvyMay(g) {
  const B = g.B, s = g.inp;
  return g.mt.mav.some((e) => e.over >= 0 && Math.max(e.hi, -e.lo) >= SIDE_LOOP.roll && Math.min(e.hi, -e.lo) <= SIDE_LOOP.back
    && mavvyFits(g.mt, e) && levelTo(B, e.b * 6, s.x, s.y) <= MAVVY.away);
}

// The Mavvy Roll (MAVVY). m.mav: each box flown under nose first, as it was last
// under it: the velocity then, the roll since (hi, lo), and over: when it was
// first back over it the other way, past: how far it has got clear of the object
// since, level, from the nearest of its boxes.
function mavvyStep(g, s) {
  const S = MAVVY, B = g.B, m = g.mt, u = m.mav;
  if (s.contact) { u.length = 0; return; }
  for (let j = u.length - 1; j >= 0; j--) {
    const e = u[j], r = m.R - e.R;
    if (r > e.hi) e.hi = r; if (r < e.lo) e.lo = r;
    if (m.Y < e.y0) e.y0 = m.Y; if (m.Y > e.y1) e.y1 = m.Y;
    if (s.t - e.t > S.maxS || m.base > e.t) { u.splice(j, 1); continue; }
    if (e.over < 0 && s.vx * e.vx + s.vy * e.vy < 0) for (let k = 0; k < g.dnN; k++) if (sameObj(g, e.b, g.dn[k])) { e.over = s.t; break; }
    if (e.over >= 0 && e.past < S.past) {
      let d = Infinity;
      for (let k = 0; k < g.nA && d > e.past; k++) if (sameObj(g, e.b, k)) d = Math.min(d, levelTo(B, k * 6, s.x, s.y));
      if (d < Infinity) e.past = Math.max(e.past, d);
    }
  }
  if (s.uz < S.up || !(s.vx * s.fx + s.vy * s.fy > S.nose * Math.hypot(s.vx, s.vy) * Math.hypot(s.fx, s.fy))) return;
  for (let i = 0; i < g.nA; i++) {
    if (!underBox(B, i, s, S.reach)) continue;
    const e = u.find((x) => x.over >= 0 && s.vx * x.vx + s.vy * x.vy > 0 && sameObj(g, x.b, i)
      && Math.max(x.hi, -x.lo) >= S.roll && mavvyFits(m, x));
    // Dropped back under it with hardly a way past it: a pass under, no more.
    if (e && e.past < S.past) u.splice(u.indexOf(e), 1);
    else if (e) {
      const D = 180 / Math.PI, roll = Math.max(e.hi, -e.lo);
      // The gate may have called this same loop a Maverick a moment ago.
      g.queue = g.queue.filter((q) => !(q.v.result === 'maverick' && q.v.t1 >= e.t - 0.5 && q.v.t2 > e.over));
      if (g.pend) loopFlush(g, s);
      loopVerdict(g, 'mavvyroll', 'under the object, back over it, ' + Math.round(roll * D) + '° of roll, and under it again nose first', s, {
        tFrom: r3l(e.t), tRun: r3l(e.t), t1: r3l(e.t), tO: r3l(e.over), obj: [e.b, i],
        boxes: [...new Set([e.b, i])].map((b) => [b, ...Array.from(B.subarray(b * 6, b * 6 + 6), r3l)]),
        rollDeg: Math.round(roll * D), pitchDeg: Math.round((m.P - e.P) * D),
      });
      m.base = s.t; m.invT = m.overT = -Infinity; m.over.length = 0; m.side.length = 0; u.length = 0;
      g.on = 0; g.run = 0;
      return;
    }
    let o = u.find((x) => x.b === i);
    if (o && o.over >= 0 && s.t - o.over < S.maxS && Math.max(o.hi, -o.lo) >= S.roll) continue;
    if (!o) { if (u.length >= LOOP.maxBoxes) continue; u.push(o = { b: i }); }
    Object.assign(o, { t: s.t, R: m.R, P: m.P, vx: s.vx, vy: s.vy, hi: 0, lo: 0, over: -1, past: 0, y0: m.Y, y1: m.Y, kept: 0 });
  }
}

function sidePay(g, s, sl) {
  const m = g.mt;
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, 'sideloop', 'under, over and back under the object with ' + Math.abs(sl.rollDeg) + '° of roll', s, sl);
  m.side.length = 0; m.mav.length = 0;
  m.base = sl.tEnd;
  g.on = 0; g.run = 0;
}
function sideStep(g, s) {
  const S = SIDE_LOOP, L = LOOP, m = g.mt, u = m.side;
  if (s.contact) { u.length = 0; return; }
  for (let j = u.length - 1; j >= 0; j--) {
    const e = u[j], r = m.R - e.R, p = m.P - e.P;
    if (s.uz < e.up) e.up = s.uz;
    if (r > e.hi) e.hi = r; if (r < e.lo) e.lo = r;
    if (p > e.pHi) e.pHi = p; if (p < e.pLo) e.pLo = p;
    if (s.z > e.zTop) e.zTop = s.z;
    e.round = sideTurn(g, e, s);
    if (s.t - e.t > L.maxS || (e.back >= 0 && s.t - e.back > S.lateS) || e.pHi - e.pLo > S.pitch || Math.min(e.hi, -e.lo) > S.back) u.splice(j, 1);
  }
  for (const e of u) {
    if (e.over < 0) { for (let k = 0; k < g.dnN; k++) if (sameObj(g, e.b, g.dn[k])) { e.over = s.t; break; } }
    else if (e.back < 0 && e.up <= L.inv && e.round && !e.hi1) {
      for (let i = 0; i < g.nA; i++) {
        const k = i * 6, B = g.B;
        if (s.x >= B[k] && s.x <= B[k + 3] && s.y >= B[k + 1] && s.y <= B[k + 4] && B[k + 2] > s.z && B[k + 2] - s.z <= S.reach && sameObj(g, e.b, i)) { e.back = s.t; e.i = i; break; }
      }
    }
  }
  // (One that may be a Double Dutch waits (g.way.sl) until that has stopped falling, or has touched.)
  const e = u.find((x) => x.back >= 0 && Math.max(x.hi, -x.lo) >= S.roll);
  if (e) {
    const D = 180 / Math.PI, r = m.R - e.R;
    const sl = {
      tFrom: r3l(e.t), tRun: r3l(e.t), t1: r3l(e.t), tO: r3l(e.over), z1: r3l(e.z), zTop: r3l(e.zTop), obj: [e.b, e.i],
      boxes: [...new Set([e.b, e.i])].map((b) => [b, ...Array.from(g.B.subarray(b * 6, b * 6 + 6), r3l)]),
      rollDeg: Math.round(r * D), pitchDeg: Math.round((m.P - e.P) * D), upMin: r3l(e.up), tEnd: s.t,
    };
    sl.kept = e.kept;
    if (!(g.way && g.way.fall)) sidePay(g, s, sl);
    else if (!g.way.sl) g.way.sl = sl;
  }
  if (s.uz < L.level || Math.hypot(s.vx, s.vy, s.vz) < L.minSpd) return;
  for (let k = 0; k < g.upN; k++) {
    const b = g.up[k];
    let e = u.find((x) => x.b === b);
    if (!e) { if (u.length >= L.maxBoxes) continue; u.push(e = { b }); }
    Object.assign(e, { t: s.t, R: m.R, P: m.P, z: s.z, zTop: s.z, hi: 0, lo: 0, pHi: 0, pLo: 0, up: s.uz, over: -1, back: -1, i: b, hi1: 0, px: NaN, py: NaN, qx: NaN, qy: NaN, o: [b], round: false, kept: 0 });
  }
}

// The Whiplash (WHIP), called as the nose comes back on the object.
function whipStep(g, s) {
  const S = WHIP, m = g.mt, B = g.B, n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP), lv = Math.hypot(s.fx, s.fy);
  if (s.contact || m.hT !== s.t || s.uz < S.up || lv < 1e-6 || m.half || g.rew) return;
  const out = (s.vx * s.fx + s.vy * s.fy) / lv;
  if (out > -S.outMs) return;
  const at = (k, c) => m.h[(k % MT_CAP) * 4 + c], x = (k, c) => m.hx[(k % MT_CAP) * 3 + c], from = Math.max(s.t - S.winS, m.base, keptOver(m) ? m.solo : -Infinity, g.way && g.way.fall ? g.way.t2 : -Infinity);
  let a = n, y0 = m.Y, y1 = m.Y, into = -Infinity;
  while (a > k0 && at(a - 1, 0) >= from) {
    a--;
    const y = at(a, 3);
    if (y < y0) y0 = y; else if (y > y1) y1 = y;
    into = Math.max(into, m.ha[a % MT_CAP]);
  }
  // Its own roll, back to where that began: a roll before it is another trick's.
  let roll = 0, b = n;
  for (const dir of [1, -1]) {
    let far = 0, top = 0, f = n;
    for (let k = n - 1; k >= a; k--) {
      const t = dir * (m.R - at(k, 2));
      if (t > top) top = t;
      if (t - far >= 0.17) { far = t; f = k; }
      if (far >= S.roll && at(f, 0) - at(k, 0) > 0.1) break;
    }
    if (top > Math.abs(roll)) { roll = dir * top; b = f; }
  }
  // Nearly a whole one and still rolling: a Roll on its way round.
  if (Math.abs(roll) > S.rollOn && n >= k0 + 3 && Math.abs(m.R - at(n - 3, 2)) > S.still * (s.t - at(n - 3, 0))) return;
  const yaw = m.Y - at(a, 3);
  if (into < S.inMs || Math.abs(roll) < S.roll || Math.abs(roll) > S.rollHi || Math.abs(yaw) < S.yaw || roll * yaw < 0 || y1 - y0 < S.yawAll) return;
  let hit = null;
  for (let i = 0; i < g.nA; i++) {
    const o = i * 6, cx = (B[o] + B[o + 3]) / 2, cy = (B[o + 1] + B[o + 4]) / 2, dx = cx - s.x, dy = cy - s.y, d = Math.hypot(dx, dy);
    if (d > S.dist || d < 1e-6 || (dx * s.fx + dy * s.fy) / (d * lv) < Math.cos(S.eye)) continue;
    let near = Infinity, sweep = 0, p = NaN;
    for (let k = a; k <= n; k++) {
      const u = x(k, 0), v = x(k, 1), z = x(k, 2), b = Math.atan2(v - cy, u - cx);
      if (z >= B[o + 2] && z <= B[o + 5]) near = Math.min(near, levelTo(B, o, u, v));
      if (p === p) { const w = b - p; sweep += w - TAU * Math.round(w / TAU); }
      p = b;
    }
    // Over it or inside its outline is not round it.
    if (near > 0 && near <= S.near && Math.abs(sweep) >= S.sweep && (!hit || near < hit.near)) hit = { i, near, sweep };
  }
  if (!hit) return;
  const D = 180 / Math.PI, o = hit.i * 6;
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, 'whiplash', Math.round(Math.abs(hit.sweep) * D) + '° round the object, ' + hit.near.toFixed(2) + ' m off it, with ' + Math.round(Math.abs(roll) * D) + '° of roll, out backwards at ' + (-out).toFixed(1) + ' m/s with the nose on it', s, {
    tFrom: r3l(at(b, 0)), tRun: r3l(at(b, 0)), t1: r3l(at(b, 0)), obj: [hit.i], boxes: [[hit.i, ...Array.from(B.subarray(o, o + 6), r3l)]],
    rollDeg: Math.round(roll * D), yawDeg: Math.round(yaw * D), sweepDeg: Math.round(hit.sweep * D), nearM: r3l(hit.near), backMs: r3l(-out),
  });
  m.base = s.t; m.invT = m.overT = -Infinity; m.over.length = 0; m.side.length = 0; m.mav.length = 0;
}

// The whole turn flown up to now on column c of the Matty's rows (1 pitch, 2 roll),
// held still part way round (SEG): { ta, dir, turn, hold, th the hold's start,
// side }, or null.
function segTurn(m, c, holdS) {
  const S = SEG, H = m.h, n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP);
  const at = (k, j) => H[(k % MT_CAP) * 4 + j], up = (k) => m.hu[k % MT_CAP];
  const from = Math.max(m.base, m.hurt, at(n, 0) - S.maxS);
  for (const dir of [1, -1]) {
    // Back to where the turn began: the last row it was furthest from its end.
    let a = n, far = 0;
    for (let k = n - 1; k >= k0 && at(k, 0) >= from; k--) {
      const t = dir * (at(n, c) - at(k, c));
      if (t > far) { far = t; a = k; } else if (t < far - S.back) break;
      if (far >= S.lo && up(a) >= S.up && at(a, 0) - at(k, 0) > 0.1) break;
      if (far > S.hi) break;
    }
    if (far < S.lo || far > S.hi || up(a) < S.up) continue;
    let hold = 0, h0 = 0, b = -1, c0 = 0, still = 0;
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], o = 3 - c;
    for (let k = a; k <= n; k++) {
      for (const [j, q] of [[0, o], [1, 3]]) { const v = at(k, q); if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
      const dt = k > a ? at(k, 0) - at(k - 1, 0) : 0, t = dir * (at(k, c) - at(a, c));
      const w = dt > 0 ? Math.hypot(at(k, 1) - at(k - 1, 1), at(k, 2) - at(k - 1, 2), at(k, 3) - at(k - 1, 3)) / dt : Infinity;
      if (w < S.rate && up(k) < 0 && t >= S.part && far - t >= S.part) {
        if (b < 0) { b = k - 1; still = c0 = 0; }
        c0 = w < S.still ? c0 + dt : 0; still = Math.max(still, c0);
        if (still >= S.stillS && at(k, 0) - at(b, 0) > hold) { hold = at(k, 0) - at(b, 0); h0 = b; }
      } else b = -1;
    }
    const side = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
    if (hold >= holdS && side <= S.side) return { ta: at(a, 0), te: at(n, 0), dir, turn: far, hold, th: at(h0, 0), side };
  }
  return null;
}

// The Segmented Flip and Roll (Acro): called at 300 degrees (SEG.lo), right side up. One
// that may still be a Matty, or a loop half flown, is left to that first.
function segStep(g, s) {
  const S = SEG, m = g.mt;
  if (g.rew && !rewindStep(g, s)) { m.wait = 1; return; }
  // A wait over between two rows goes on to the next, where the turn is looked at.
  if (m.hT !== s.t && m.waited && !s.contact) m.wait = 1;
  m.waited = m.wait;
  if (s.contact || m.hT !== s.t || s.uz < S.up || s.t - m.overT > S.late + MATTY.maxS || m.half) return;
  for (const [c, id] of SEG_AXES) {
    // A roll on its way round an object is a Side Loop's first.
    if (c === 2 && sideMay(g)) continue;
    let f = segTurn(m, c, c === 1 ? REWIND.holdS : S.holdS);
    // A front one flown past an object may still go back past it: a Rewind.
    if (f && c === 1 && f.dir > 0 && f.ta !== m.rewT) {
      m.rewT = f.ta;
      if ((g.rew = rewindFrom(g, f, s))) { m.wait = m.waited = 1; return; }
    }
    if (f && f.hold < S.holdS) f = null;
    if (!f || (c === 1 && f.dir > 0 && m.wait) || f.te > m.keep || (g.on && !g.run && g.over)) continue;
    segCall(g, s, f, c, id);
    return;
  }
}
const SEG_AXES = [[1, 'segflip'], [2, 'segroll']];

function segCall(g, s, f, c, id) {
  const D = 180 / Math.PI, m = g.mt;
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, id, Math.round(f.turn * D) + '° ' + (c === 1 ? (f.dir > 0 ? 'forwards' : 'backwards') : (f.dir > 0 ? 'to the right' : 'to the left')) + ', held still ' + f.hold.toFixed(2) + ' s part way round', s, {
    tFrom: r3l(f.ta), tRun: r3l(f.ta), t1: r3l(f.ta), t2: r3l(f.te), obj: [], boxes: [], turnDeg: Math.round(f.turn * D), holdS: r3l(f.hold), tHold: r3l(f.th), sideDeg: Math.round(f.side * D),
  });
  m.base = f.te; m.invT = m.overT = -Infinity; m.over.length = 0;
}

// The objects flown past on the way into front flip f (REWIND), and the way it
// went: { f, ux, uy, box: [{ b, near, d }], end }, or null for none.
function rewindFrom(g, f, s) {
  const R = REWIND, m = g.mt, B = g.B, n = m.hN, k0 = Math.max(0, n - MT_CAP);
  const t = (k) => m.h[(k % MT_CAP) * 4], x = (k, j) => m.hx[(k % MT_CAP) * 3 + j];
  let a = n - 1;
  while (a > k0 && t(a) > f.ta) a--;
  let i = a, e = a;
  while (i > k0 && t(i) > f.ta - R.leadS) i--;
  while (e < n - 1 && t(e) < f.th) e++;
  const len = Math.hypot(x(e, 0) - x(i, 0), x(e, 1) - x(i, 1));
  if (len < 0.05) return null;
  const ux = (x(e, 0) - x(i, 0)) / len, uy = (x(e, 1) - x(i, 1)) / len, at = (k) => x(k, 0) * ux + x(k, 1) * uy, box = [];
  let far = -Infinity;
  for (let k = i; k < n; k++) far = Math.max(far, at(k));
  for (let b = 0; b < g.nA; b++) {
    const o = b * 6;
    if (B[o + 5] < R.tall || B[o + 2] > x(a, 2) + R.reach) continue;
    const c = (B[o] + B[o + 3]) / 2 * ux + (B[o + 1] + B[o + 4]) / 2 * uy, h = ((B[o + 3] - B[o]) * Math.abs(ux) + (B[o + 4] - B[o + 1]) * Math.abs(uy)) / 2;
    if (at(i) >= c - h || far <= c + h) continue;
    for (let k = i; k <= e; k++) if (x(k, 2) <= B[o + 5] && levelTo(B, o, x(k, 0), x(k, 1)) <= R.inM) {
      // How near it has passed on the way back: since it was furthest past it.
      let d = Infinity, r = e;
      for (let q = e; q < n; q++) if (at(q) >= at(r)) r = q;
      for (; r < n; r++) if (at(r) <= c + h && x(r, 2) <= B[o + 5]) d = Math.min(d, levelTo(B, o, x(r, 0), x(r, 1)));
      box.push({ b, near: c - h, far: c + h, d });
      break;
    }
  }
  return box.length ? { f, ux, uy, box, end: s.t + R.maxS, yaw: 0 } : null;
}
// How far a point is from a box, level.
function levelTo(B, o, x, y) { return Math.hypot(Math.max(B[o] - x, 0, x - B[o + 3]), Math.max(B[o + 1] - y, 0, y - B[o + 4])); }

// A front flip that may still be a Rewind, one step on: 1 when that is settled
// (called, or not one: then the Segmented Flip it was, if it was held long enough).
function rewindStep(g, s) {
  const R = REWIND, w = g.rew, m = g.mt, n = Math.hypot(s.fx, s.fy);
  const along = n > 1e-6 ? (s.vx * s.fx + s.vy * s.fy) / n : 0, at = s.x * w.ux + s.y * w.uy;
  // Something else was called since: its turning, not this one's.
  if (m.base > w.f.ta) { g.rew = null; return 1; }
  const spun = Math.abs(w.yaw += s.dy);
  let hit = null;
  for (const o of w.box) {
    if (at > o.far) o.d = Infinity;
    else if (s.z <= g.B[o.b * 6 + 5]) o.d = Math.min(o.d, levelTo(g.B, o.b * 6, s.x, s.y));
    if (at < o.near && o.d <= R.backM && (!hit || o.d < hit.d)) hit = o;
  }
  if (hit && along <= -R.backMs && s.uz >= R.up) {
    const D = 180 / Math.PI, f = w.f, k = hit.b * 6;
    g.rew = null;
    if (g.pend) loopFlush(g, s);
    loopVerdict(g, 'rewind', 'a front flip of ' + Math.round(f.turn * D) + '° held still ' + f.hold.toFixed(2) + ' s past the object, back past it backwards at ' + (-along).toFixed(1) + ' m/s', s, {
      tFrom: r3l(f.ta), tRun: r3l(f.ta), t1: r3l(f.ta), obj: [hit.b], boxes: [[hit.b, ...Array.from(g.B.subarray(k, k + 6), r3l)]],
      turnDeg: Math.round(f.turn * D), holdS: r3l(f.hold), tHold: r3l(f.th), backMs: r3l(-along), backM: r3l(hit.d), sideDeg: Math.round(f.side * D),
    });
    m.base = s.t; m.invT = m.overT = -Infinity; m.over.length = 0;
    return 1;
  }
  // Upside down again, or spun round, is the next trick: this one is called first.
  if (s.t < w.end && s.uz >= 0 && spun <= R.spin && !(along > MATTY.fwd && s.uz >= R.up && s.t > w.end - R.maxS + R.turnS) && !(s.contact && s.uz < R.up)) return 0;
  rewindEnd(g, s);
  return 1;
}
function rewindEnd(g, s) {
  const f = g.rew.f;
  g.rew = null;
  if (f.hold >= SEG.holdS) segCall(g, s, f, 1, 'segflip');
}

// The last spell upside down in the Matty's rows, back right side up now: a its
// start (the most upright row up to INVERT.lead before it), i0..i1 upside down; or null.
function overSpell(m) {
  const S = INVERT, base = Math.max(m.base, m.hurt, m.solo), n = m.hN - 1, k0 = Math.max(0, m.hN - MT_CAP), t = (k) => m.h[(k % MT_CAP) * 4], up = (k) => m.hu[k % MT_CAP];
  let i1 = n;
  while (i1 > k0 && up(i1) >= 0 && t(n) - t(i1) <= S.late) i1--;
  if (up(i1) >= 0 || t(i1) < base) return null;
  let i0 = i1;
  while (i0 > k0 && up(i0) < 0) i0--;
  if (up(i0) < 0 || t(i1) - t(i0) > S.maxS || t(i0) < base) return null;
  let a = i0;
  for (let k = i0; k > k0 && t(i0) - t(k) <= S.lead && t(k) >= base; k--) if (up(k) > up(a)) a = k;
  return up(a) >= 0.5 ? { a, i0, i1, n } : null;
}

// The yaw's swings from row a to row b, each way in turn (UHUH.slack), rad.
function yawSwings(m, a, b) {
  const y = (k) => m.h[(k % MT_CAP) * 4 + 3], out = [];
  let from = y(a), top = from, dir = 0;
  for (let k = a + 1; k <= b; k++) {
    const v = y(k);
    if (!dir) { if (Math.abs(v - from) > UHUH.slack) { dir = Math.sign(v - from); top = v; } }
    else if ((v - top) * dir > 0) top = v;
    else if ((top - v) * dir > UHUH.slack) { out.push(top - from); from = top; top = v; dir = -dir; }
  }
  if (dir) out.push(top - from);
  return out;
}

// An Inverted Uh-uh (UHUH) just come right side up: it waits out its stillS
// (m.uh). A touch, a crash or a disarm before then: none.
function uhuhFrom(g, s, w, lo, hi, deep, over) {
  const U = UHUH, m = g.mt, at = (k, c) => m.h[(k % MT_CAP) * 4 + c], end = Math.abs(at(w.n, 1) - at(w.a, 1));
  // The half flip in: the pitch as it was at its deepest.
  let d = w.i0;
  for (let k = w.i0; k <= w.i1; k++) if (m.hu[k % MT_CAP] < m.hu[d % MT_CAP]) d = k;
  const flip = Math.abs(at(d, 1) - at(w.a, 1));
  if (deep > U.deep || over < U.invS || flip < U.lo || flip > U.hi || hi[2] - lo[2] > U.side || (end > U.end && Math.abs(end - TAU) > U.end)) return;
  // The longest run of swings big enough.
  let run = [], best = run;
  for (const v of yawSwings(m, w.i0, w.i1)) { if (Math.abs(v) >= U.ham) return; if (Math.abs(v) >= U.swing) { run.push(v); if (run.length > best.length) best = run; } else run = []; }
  if (best.length < U.swings) return;
  const D = 180 / Math.PI;
  m.uh = { due: s.t + U.stillS, t2: r3l(s.t), z2: r3l(s.z), ta: r3l(at(w.a, 0)), overS: r3l(over), flipDeg: Math.round(flip * D), swingDeg: best.map((v) => Math.round(v * D)), sideDeg: Math.round((hi[2] - lo[2]) * D) };
}
function uhuhStep(g, s) {
  const m = g.mt, u = m.uh;
  if (!u) return;
  if (m.base > u.ta) { m.uh = null; return; }
  if (s.t < u.due) return;
  m.uh = null;
  if (g.pend) loopFlush(g, s);
  loopVerdict(g, 'uhuh', 'half a flip to upside down, yaw ' + u.swingDeg.map((v) => Math.abs(v) + '° ' + (v > 0 ? 'left' : 'right')).join(', ') + ', and out right side up', s, {
    tFrom: u.ta, tRun: u.ta, t1: u.ta, t2: u.t2, z2: u.z2, obj: [], boxes: [], overS: u.overS, flipDeg: u.flipDeg, swingDeg: u.swingDeg, sideDeg: u.sideDeg,
  });
  m.base = u.t2; m.over.length = 0;
}

// The inverts (INVERT), called as the quad comes right side up again.
function invertStep(g, s) {
  const S = INVERT, m = g.mt;
  if (s.contact || m.hT !== s.t || s.uz < S.up || s.t - m.overT > S.late || m.half || m.uh || g.rew) return;
  const w = overSpell(m);
  if (!w || w.i1 - w.i0 < 2) return;
  const at = (k, c) => m.h[(k % MT_CAP) * 4 + c], over = at(w.i1, 0) - at(w.i0, 0);
  if (over < S.invS) return;
  // From the start: how far each axis went, either way.
  const lo = [0, 0, 0, 0], hi = [0, 0, 0, 0];
  let deep = 1, hold = 0, h = 0;
  for (let k = w.a; k <= w.n; k++) {
    for (let c = 1; c < 4; c++) { const v = at(k, c) - at(w.a, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    deep = Math.min(deep, m.hu[k % MT_CAP]);
    if (k <= w.i0 || k > w.i1) continue;
    const dt = at(k, 0) - at(k - 1, 0);
    h = Math.hypot(at(k, 1) - at(k - 1, 1), at(k, 2) - at(k - 1, 2), at(k, 3) - at(k - 1, 3)) < S.rate * dt ? h + dt : 0;
    if (h > hold) hold = h;
  }
  if (hi[3] - lo[3] > S.yaw) { uhuhFrom(g, s, w, lo, hi, deep, over); return; }
  if (deep > S.deep || hold < S.holdS) return;
  for (const [c, id] of INVERT_AXES) {
    const o = 3 - c, dir = hi[c] > -lo[c] ? 1 : -1, turn = Math.max(hi[c], -lo[c]), end = at(w.n, c) - at(w.a, c);
    if (turn < S.lo || turn > S.hi || Math.min(hi[c], -lo[c]) > S.back || Math.abs(end) > S.back || hi[o] - lo[o] > S.side) continue;
    const D = 180 / Math.PI;
    if (g.pend) loopFlush(g, s);
    loopVerdict(g, id, 'turned ' + Math.round(turn * D) + '° ' + (c === 1 ? (dir > 0 ? 'forwards' : 'backwards') : (dir > 0 ? 'to the right' : 'to the left')) + ', upside down ' + over.toFixed(2) + ' s, and back the way it came', s, {
      tFrom: r3l(at(w.a, 0)), tRun: r3l(at(w.a, 0)), t1: r3l(at(w.a, 0)), obj: [], boxes: [],
      turnDeg: Math.round(turn * D), endDeg: Math.round(end * D), overS: r3l(over), holdS: r3l(hold), sideDeg: Math.round((hi[o] - lo[o]) * D),
    });
    m.base = s.t; m.invT = m.overT = -Infinity; m.over.length = 0;
    return;
  }
}
const INVERT_AXES = [[1, 'flipinvert'], [2, 'rollinvert']];

// The Knife Edge (KNIFE), called as it is level again. g.kn: the roll, pitch
// and yaw since it was last level (r, p, y and how far each went), the path (d) and what was last
// beside it on each side while on its side (hit).
function knifeStep(g, s) {
  const S = KNIFE, B = g.B, m = g.mt;
  let e = g.kn;
  if (s.uz >= S.up) {
    g.kn = null;
    if (!e || !e.gap) return;
    e.r += s.dr;
    if (s.t - e.t > S.maxS || Math.abs(e.r) > S.back || Math.max(e.rHi, -e.rLo) < S.roll || e.deep < S.deep || e.pHi - e.pLo > S.side || e.yHi - e.yLo > S.side || e.t < Math.max(e.base, m.base) || Math.hypot(s.vx, s.vy) < S.keep * e.v) return;
    const D = 180 / Math.PI, q = e.gap;
    if (g.pend) loopFlush(g, s);
    loopVerdict(g, 'knifeedge', 'rolled ' + Math.round(q.tilt * D) + '° through a gap ' + q.w.toFixed(2) + ' m wide at ' + q.spd.toFixed(1) + ' m/s, and rolled back', s, {
      tFrom: r3l(e.t), tRun: r3l(e.t), t1: r3l(e.t), obj: q.b, boxes: q.b.map((b) => [b, ...Array.from(B.subarray(b * 6, b * 6 + 6), r3l)]),
      gapM: r3l(q.w), tiltDeg: Math.round(q.tilt * D), tGap: r3l(q.t), rollBackDeg: Math.round(e.r * D),
    });
    m.base = s.t; m.invT = m.overT = -Infinity; m.over.length = 0;
    return;
  }
  if (!e) { e = g.kn = { t: s.t, r: 0, p: 0, y: 0, rLo: 0, rHi: 0, pLo: 0, pHi: 0, yLo: 0, yHi: 0, deep: 1, d: 0, x: s.x, y0: s.y, v: Math.hypot(s.vx, s.vy), hit: [null, null], gap: null, base: m.base }; return; }
  e.base = Math.max(e.base, m.base);   // a touch clears m.base
  e.r += s.dr; e.p += s.dp; e.y += s.dy;
  e.rLo = Math.min(e.rLo, e.r); e.rHi = Math.max(e.rHi, e.r); e.pLo = Math.min(e.pLo, e.p); e.pHi = Math.max(e.pHi, e.p); e.yLo = Math.min(e.yLo, e.y); e.yHi = Math.max(e.yHi, e.y);
  e.deep = Math.min(e.deep, s.uz);
  e.d += Math.hypot(s.x - e.x, s.y - e.y0); e.x = s.x; e.y0 = s.y;
  const v = Math.hypot(s.vx, s.vy);
  // Rolled that far (about the nose, however far it is down) and not only tilted.
  const rz = Math.abs(s.fx * s.uy - s.fy * s.ux), roll = Math.atan2(rz, s.uz);
  if (rz < S.edge || roll < Math.acos(S.tilt)) { e.hit[0] = e.hit[1] = null; return; }
  if (v < S.spd || s.t - e.t > S.maxS) return;
  const near = [null, null];
  for (let i = 0; i < g.n; i++) {
    const k = i * 6;
    if (!(B[k + 2] <= s.z && B[k + 5] >= s.z) || levelTo(B, k, s.x, s.y) > S.gapM) continue;
    for (const j of [0, 1]) {
      const w = rayTo(B, k, s.x, s.y, (j ? s.vy : -s.vy) / v, (j ? -s.vx : s.vx) / v);
      if (w <= S.gapM && (!near[j] || w < near[j].w)) near[j] = { w, b: i, d: e.d };
    }
  }
  for (const j of [0, 1]) if (near[j]) e.hit[j] = near[j];
  const [a, b] = e.hit;
  if ((near[0] || near[1]) && a && b && a.b !== b.b && Math.abs(a.d - b.d) <= S.alongM && a.w + b.w <= S.gapM && (!e.gap || a.w + b.w < e.gap.w)) e.gap = { w: a.w + b.w, b: [a.b, b.b], t: s.t, tilt: roll, spd: v };
}
// How far it is, level, from a point to the box at o along (ux, uy): Infinity past it.
function rayTo(B, o, x, y, ux, uy) {
  let a = 0, b = Infinity;
  for (const [p, u, lo, hi] of [[x, ux, B[o], B[o + 3]], [y, uy, B[o + 1], B[o + 4]]]) {
    if (Math.abs(u) < 1e-9) { if (p < lo || p > hi) return Infinity; continue; }
    const c = (lo - p) / u, d = (hi - p) / u;
    a = Math.max(a, Math.min(c, d)); b = Math.min(b, Math.max(c, d));
  }
  return a <= b ? a : Infinity;
}

// One step of the loop gate on its inputs (g.inp; sim-core frame, m).
// Returns 1 when a call is due this step (g.last: its verdict), else 0.
export function loopStep(g) {
  const s = g.inp, L = LOOP;
  if (s.fresh) { g.rew = null; g.kn = null; g.way = null; g.on = 0; g.run = 0; g.pend = null; g.queue.length = 0; g.tPrev = -1; }
  const dt = g.tPrev >= 0 ? s.t - g.tPrev : 0;
  g.tPrev = s.t;
  loopScan(g, s);
  if (!g.acro && (g.mt.hN || g.way)) { mattyReset(g); g.rew = null; g.kn = null; g.way = null; }
  if (g.acro) {
    // The spin a hit set off (d.tumble) is no part of a trick in open air.
    if (s.tumble) g.mt.hurt = s.t;
    mattyStep(g, s); wayStep(g, s); ejectStep(g, s); ropeStep(g, s); dutchStep(g, s); halfMattyStep(g, s); mavvyStep(g, s); sideStep(g, s); whipStep(g, s); segStep(g, s); invertStep(g, s); uhuhStep(g, s); knifeStep(g, s);
  }
  const spd = Math.hypot(s.vx, s.vy, s.vz);
  const vd = spd > 0.85 ? (s.vx * s.fx + s.vy * s.fy + s.vz * s.fz) / spd : NaN;
  if (s.contact) {
    // A touch voids the loop; a Powerloop already flown is called now.
    if (g.on && !g.run && g.over) loopVerdict(g, null, 'a touch', s, null);
    g.on = 0; g.run = 0;
    if (g.pend && !antiWaits(g)) loopFlush(g, s);
  } else {
    if (g.on) {
      for (let k = 0; k < g.upN; k++) loopSee(g, g.up[k]);
      for (let k = 0; k < g.dnN; k++) loopSee(g, g.dn[k]);
    }
    let anc = 0;
    if (g.on) for (let k = 0; k < g.upN && !anc; k++) if (loopAnchored(g, g.up[k])) anc = 1;
    const upright = s.uz >= L.level && spd >= L.minSpd;
    if (g.on && g.run) {
      if (anc) {
        for (let k = 0; k < g.upN; k++) if (loopAnchored(g, g.up[k])) loopAddAnc(g, g.up[k]);
        loopZero(g, s);
      } else g.run = 0;
    } else if (g.on && g.over && anc && s.z <= g.zTop - L.drop && s.t - g.t1 <= L.maxS && spd >= L.minSpd) {
      loopJudge(g, s, vd);
      loopBegin(g, s, g.lastV ? g.lastV.seq : 0);
    } else if (g.on && !g.over && anc) {
      // Back under the same object before climbing over it: from here.
      g.run = 1;
      for (let k = 0; k < g.upN; k++) if (loopAnchored(g, g.up[k])) loopAddAnc(g, g.up[k]);
      loopZero(g, s);
    } else if (g.upN && upright && (!g.on || (!g.over && !anc))) {
      loopBegin(g, s, 0);
      for (let k = 0; k < g.upN; k++) loopSee(g, g.up[k]);
    }
    if (g.on && !g.run) {
      g.P += s.dp; g.R += s.dr; g.Y += s.dy;
      if (s.uz < HAM_UPZ) g.yawV += s.uz * s.dy;
      if (s.uz < g.upMin) g.upMin = s.uz;
      if (g.P < g.pMin) g.pMin = g.P;
      if (s.z > g.zTop) g.zTop = s.z;
      if (!g.over) for (let k = 0; k < g.dnN; k++) if (loopAnchored(g, g.dn[k])) { g.over = 1; g.tO = s.t; break; }
      // The yaw's start, each way: LOOP.twist0 from its last low (a pause
      // starts it over), locked once it has turned LOOP.twistLock.
      if (dt > 0 && Math.abs(s.dy) < L.restRate * dt) g.rest += dt; else g.rest = 0;
      const e = loopCamEl(s);
      for (let w = 0; w < 2; w++) {
        const y = w ? -g.Y : g.Y;
        if (g.twLock[w]) { if (g.P < g.twPMin[w]) g.twPMin[w] = g.P; continue; }
        if (y < g.twLow[w] || g.rest >= L.restS) { g.twLow[w] = y; g.twT[w] = -1; }
        else if (g.twT[w] < 0 && y - g.twLow[w] >= L.twist0) {
          g.twT[w] = s.t; g.twE[w] = e; g.twBack[w] = -g.pMin; g.twPMin[w] = g.P; g.twFrom[w] = g.twLow[w];
        }
        if (g.twT[w] >= 0) {
          if (g.P < g.twPMin[w]) g.twPMin[w] = g.P;
          if (y - g.twFrom[w] >= L.twistLock) g.twLock[w] = 1;
        }
      }
      // The Maverick: the push over the object's top (the pitch's rise
      // inside LOOP.mavPushS), then the glide down backwards.
      const h = g.pH;
      g.pT[h] = s.t; g.pP[h] = g.P; g.pH = (h + 1) % LG_PUSH; if (g.pN < LG_PUSH) g.pN++;
      if (s.z > g.ancTop && (g.pushT < 0 || s.t - g.pushT <= L.mavPushS)) {
        let mn = g.P;
        for (let k = 0; k < g.pN; k++) {
          const j = (g.pH - 1 - k + LG_PUSH) % LG_PUSH;
          if (s.t - g.pT[j] > L.mavPushS + 1e-9) break;
          if (g.pP[j] < mn) mn = g.pP[j];
        }
        const push = g.P - mn;
        if (g.pushT < 0 && push >= L.mavPush) { g.pushT = s.t; g.pull = -g.pMin; }
        if (g.pushT >= 0 && push > g.pushDeg) g.pushDeg = push;
      }
      if (g.pushT >= 0 && s.vz < 0) {
        // The nose's heading across the floor (the body unrolled: the nose
        // levelled about the body's side axis).
        const c = Math.sqrt(Math.max(0, 1 - s.fz * s.fz));
        const hx = s.fx * c - s.ux * s.fz, hy = s.fy * c - s.uy * s.fz;
        const hn = Math.hypot(hx, hy), vh = Math.hypot(s.vx, s.vy);
        if (hn > 1e-6 && vh >= 0.5 && (s.vx * hx + s.vy * hy) / (hn * vh) <= L.glideDot) {
          g.glideT += dt; g.glideN++;
          if (loopObjInView(g, s)) g.viewN++;
        }
      }
      if (s.t - g.t1 > L.maxS) {
        if (g.over) loopVerdict(g, null, 'not back under it inside ' + L.maxS + ' s', s, null);
        g.on = 0;
      }
    }
    // The Powerloop waiting: called LOOP.chainS after its U2 unless the next
    // loop round the object is over it upside down by then.
    if (g.pend && !antiWaits(g) && !(g.on && g.chainFrom === g.pend.seq && (s.t - g.pend.tU2 <= L.chainS || (g.over && g.upMin <= L.inv)))) loopFlush(g, s);
  }
  if (g.queue.length && s.t >= g.queue[0].due - 1e-9) {
    g.last = g.queue.shift().v;
    g.last.calledT = r3l(s.t);
    return 1;
  }
  return 0;
}

export function makeDetector() {
  return {
    // Acro's rules (1) or Angle's (0). Angle scores by the rules its board
    // was opened on: what the Acro board changed from its version 2 on
    // (ACRO_SCORE_VER) is behind this. createTricks sets it every step.
    acro: 1,
    dlt: makeDlt(),
    clr: makeClr(), redo: null,
    fwd: { x: 0, y: 0, z: 0 },
    feat: makeFeat(),
    lastFeat: makeFeat(),
    lastWhy: '',
    lastId: '',
    lastDir: 0,
    lastLoops: 0,
    lastSloppy: 0,
    lastBump: 0,
    // The Cradle (a path event round a post: makeCradle), and the Cradle
    // record that closed the last segment (its seq; 0 when none did).
    cg: makeCradle(),
    lastCradleSeg: 0,
    // A trick held for a half-flown Cradle (cradleHolds): its id and the
    // last-trick fields it set; and the one the last Cradle replaced.
    held: null, lastCradleRepl: '',
    // Acro: the tricks joined to the one last called, still to call, in order
    // (joined: the held trick's fields); the one the call this step is, and
    // whether the last call was one of several (lastSplit: the names of those
    // the last segment held); and up to when (clock) the turning is paid for.
    more: [], before: [], lastBefore: [], piece: null, lastJoined: 0, lastSplit: null, lastEnd: 0, hitEnd: -1, paidTo: -Infinity, latePaid: -Infinity,
    // The loop gate (Barani, Powerloop, Maverick round an object: makeLoop),
    // the call that closed the last segment (its seq; 0 when none did), the
    // trick its call replaced, and the authored gaps passed lately (index,
    // clock; the Maverick's way back out).
    lg: makeLoop(),
    lastLoopSeg: 0, lastLoopRepl: '',
    gapLog: [],
    // The open segment's attitude history (t, pitch, roll, yaw per row) and
    // the scratch the rotation windows use.
    hist: new Float64Array(HIST_CAP * HIST_W),
    histN: 0,
    dq: new Int32Array(HIST_CAP * 2),
    span: { up: 0, upT: 0, dn: 0, dnT: 0 },
    // A sustained rotation past MANEUVER_MAX_S: the history column it turns
    // (0: not looked at yet, -1: none, 1: pitch, 3: the vertical), which way
    // (+1, -1) and the rate it must keep (rad/s).
    susCol: 0, susSg: 1, susMin: 0,
    recNextT: 0,
    live: 0,
    quiet: 0,
    haveQ: 0,
    qx: 0, qy: 0, qz: 0, qw: 1,
    px: 0, py: 0, pz: 0,
    hangT: 0, hangGot: 0, hangCd: 0,
    diveOn: 0, diveAlt: 0, diveDrop: 0, diveCd: 0,
    // Gap passes (not a trick). Authored (sample.gaps): per volume, the face
    // a pass came in by (-1: none, or in through a side) and when it last
    // counted; a pass during a rotation waits for its end (gapPend, the
    // volume's name). Generic: both sides near the path along one axis
    // (gapKind 1: x walls, moving along z; 2: z walls), from gapS0 to
    // gapAlong along it, moving gapSign.
    gapVols: null, gapFace: null, gapLastT: null, gapPend: '', gapPendT: 0, clock: 0,
    gapOn: 0, gapKind: 0, gapS0: 0, gapAlong: 0, gapSign: 1, gapCd: 0,
    gapSeq: 0, gapNote: '',
    // The last authored gap passed (index, entry face, clock), for the
    // Maverick's way back out; the phase matcher's measurements of the last
    // segment, by trick.
    gapPassI: -1, gapPassFin: -1, gapPassAt: -1e9, lastPhases: null, lastGapBack: 0,
    // Compound tricks: the chain of consecutive unscored segments and the
    // pauses between them (rows of HIST_W, its own time and summed turns),
    // each segment's start in it, the pause so far; the last merge scored.
    chain: new Float64Array(HIST_CAP * HIST_W), chainN: 0, chainOn: 0, chainGap: 0, chainSegs: [],
    cT: 0, cP: 0, cR: 0, cV: 0, cY: 0, cTw: 0, cGapN: 0, lastMerge: null,
    // The altitude ring: clock and altitude, the next slot, the count.
    altT: new Float64Array(ALT_RING), altA: new Float64Array(ALT_RING), altI: 0, altN: 0,
    // Trippy and Barani scratch; the colliders and scale of the last step.
    orb: { r: 0, fit: 9, sweep: 0, turn: 0, spd: 0, cx: 0, cz: 0, kr: 0 },
    orb2: { r: 0, fit: 9, sweep: 0, turn: 0, spd: 0, cx: 0, cz: 0, kr: 0 },
    wid: { a: 0, b: 0 },
    // The nose beside each history row (BH_W).
    bh: new Float64Array(HIST_CAP * BH_W),
    // An orbit scores once: when the last orbit segment ended (clock), and
    // whether the last segment was one going on (not scored again).
    orbitEnd: -1e9, orbitSg: 0, orbitObj: 0, lastCont: 0, lastSpin: 0, spinNo: 0, yawStop: { t: -Infinity, turn: 0, still: 0 }, spin: null, spinRun: [-Infinity, -Infinity],
    cols: null, ws: 3.5, lastPole: 0,
    // The orbit's rows (windowFeat), and whether it went round an object.
    orbA: 0, orbB: 0, orb2A: 0, orb2B: 0, lastObj: 0,
    proxT: 0, proxCd: 0, lastProxFace: '',
    // When the last call's trick was flown (the clock): a held trick's or a
    // loop's own time, not the step it was called on.
    callAt: 0, hitAt: -1,
    lockout: 0, lockQuiet: 0, tumble: 0, tumbleQuiet: 0, cut: 0, vel0: [NaN, NaN, NaN],
    airT: 0, landT: 0, armedPrev: 0, wasAir: 0,
    dbgT: 0,
    dbgLine: '',
    rec: new Float32Array(REC_CAP * REC_STRIDE),
    recN: 0,
    recJson: '',
  };
}

function recPush(d, t, ox, oy, oz, qx, qy, qz, qw, sr, sp, sy, thr) {
  if (!d || !d.rec) return;
  // One sample per REC_DT_S of segment time, at most REC_CAP: the detector
  // steps every 4 ms on the sim clock.
  if (d.recN >= REC_CAP || t < d.recNextT) return;
  d.recNextT = t + REC_DT_S - 1e-9;
  const n = d.recN;
  const b = d.rec;
  let i = n * REC_STRIDE;
  b[i] = t; b[i + 1] = ox; b[i + 2] = oy; b[i + 3] = oz;
  b[i + 4] = qx; b[i + 5] = qy; b[i + 6] = qz; b[i + 7] = qw;
  b[i + 8] = sr; b[i + 9] = sp; b[i + 10] = sy; b[i + 11] = thr;
  d.recN = n + 1;
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

export function encodeRecJson(d) {
  const n = d && d.recN ? d.recN : 0;
  const b = d && d.rec;
  const samples = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * REC_STRIDE;
    samples[i] = [
      round3(b[o]), round3(b[o + 1]), round3(b[o + 2]), round3(b[o + 3]),
      round3(b[o + 4]), round3(b[o + 5]), round3(b[o + 6]), round3(b[o + 7]),
      round3(b[o + 8]), round3(b[o + 9]), round3(b[o + 10]), round3(b[o + 11]),
    ];
  }
  const f = d && d.lastFeat ? d.lastFeat : makeFeat();
  const v = featView(f);
  return JSON.stringify({
    v: 1,
    kind: 'quadmath-trick-trace',
    id: (d && d.lastId) || '',
    why: (d && d.lastWhy) || '',
    n,
    keys: REC_KEYS,
    feat: {
      dur: round3(f.dur), pitch: round3(f.pitch), roll: round3(f.roll), yaw: round3(f.yaw),
      pathP: round3(v.pathP), pathR: round3(v.pathR), pathY: round3(v.pathY),
      inv: round3(v.inv), opp: round3(v.opp), obj: round3(v.obj), rad: round3(v.rad),
    },
    samples,
  });
}

export function resetDetector(d, sample) {
  d.haveQ = 0;
  d.live = 0;
  d.quiet = 0;
  resetFeat(d.feat);
  d.hangT = 0; d.hangGot = 0;
  d.diveOn = 0; d.diveDrop = 0;
  d.gapOn = 0; d.gapPend = '';
  d.gapVols = null; d.gHave = 0;
  d.gapPassI = -1; d.gapPassFin = -1; d.gapPassAt = -1e9;
  d.chainOn = 0; d.chainN = 0; d.chainSegs = []; d.lastMerge = null;
  d.altN = 0; d.altI = 0;
  d.proxT = 0;
  d.lockout = 0; d.tumble = 0; d.cut = 0; d.vel0.fill(NaN);
  d.landT = 0;
  d.airT = 0;
  d.wasAir = 0;
  d.recN = 0;
  d.recNextT = 0;
  d.histN = 0;
  d.susCol = 0;
  d.recJson = '';
  d.orbitEnd = -1e9; d.orbitSg = 0; d.orbitObj = 0; d.lastCont = 0; d.lastSpin = 0; d.yawStop.t = -Infinity; d.yawStop.turn = d.yawStop.still = 0; d.spin = null; d.spinRun[0] = d.spinRun[1] = -Infinity;
  d.lastSloppy = 0; d.lastBump = 0;
  if (d.cg) cradleReset(d.cg, 'reset');
  d.lastCradleSeg = 0;
  if (d.lg) loopReset(d.lg, 'reset');
  d.lastLoopSeg = 0;
  d.gapLog = [];
  d.redo = null; d.held = null; d.more.length = 0; d.before = []; d.lastBefore = []; d.piece = null; d.lastJoined = 0; d.paidTo = -Infinity; d.latePaid = -Infinity;
  if (sample) {
    d.qx = sample.qx || 0; d.qy = sample.qy || 0; d.qz = sample.qz || 0; d.qw = sample.qw == null ? 1 : sample.qw;
    d.haveQ = 1;
    d.px = sample.wx || 0; d.py = sample.wy || 0; d.pz = sample.wz || 0;
    d.armedPrev = sample.armed ? 1 : 0;
  }
}

function uniqueCount(ids, n) {
  let u = 0;
  for (let i = 0; i < n; i++) {
    const id = ids[i];
    let seen = 0;
    for (let j = 0; j < i; j++) if (ids[j] === id) { seen = 1; break; }
    if (!seen) u++;
  }
  return u;
}

export function makeCombo() {
  return {
    n: 0,
    ids: new Array(COMBO_IDS),
    points: 0,
    mul: 1,
    lastAt: 0,
    live: 0,
    unique: 0,
  };
}

export function resetCombo(c) {
  c.n = 0;
  c.points = 0;
  c.mul = 1;
  c.lastAt = 0;
  c.live = 0;
  c.unique = 0;
}

export function pushCombo(c, id, now, opts) {
  const o = opts || {};
  const priorCombo = (() => {
    let n = 0;
    for (let i = 0; i < c.n; i++) if (c.ids[i] === id) n++;
    return n;
  })();
  const prior = o.prior != null ? o.prior : priorCombo;
  const nextN = c.n + 1;
  const uniq = uniqueCount(c.ids, c.n) + (priorCombo === 0 ? 1 : 0);
  const pts = scoreTrick(id, prior, nextN, uniq, o);
  if (pts <= 0) return 0;
  if (c.n < COMBO_IDS) c.ids[c.n] = id;
  c.n = nextN;
  c.points += pts;
  c.mul = comboMul(nextN);
  c.lastAt = now;
  c.live = 1;
  c.unique = uniq;
  return pts;
}

export function comboRemain(c, now) {
  if (!c.live) return 0;
  const left = COMBO_WINDOW_S - (now - c.lastAt);
  return left > 0 ? left : 0;
}

// A step's segment against an axis-aligned volume (slab method): the entry
// and exit as fractions of the step and the face of each (axis 0 x, 1 y,
// 2 z, times 2, plus 1 for the max face). out.hit 0 when it misses.
const AX = ['x', 'y', 'z'];
function segBox(p0, p1, v, out) {
  let tIn = -Infinity, tOut = Infinity, fIn = -1, fOut = -1;
  for (let k = 0; k < 3; k++) {
    const a = AX[k], o = p0[a], dd = p1[a] - o, lo = v.min[a], hi = v.max[a];
    if (Math.abs(dd) < 1e-12) {
      if (o < lo || o > hi) { out.hit = 0; return out; }
      continue;
    }
    let t0 = (lo - o) / dd, t1 = (hi - o) / dd, f0 = k * 2, f1 = k * 2 + 1;
    if (t0 > t1) { const tt = t0; t0 = t1; t1 = tt; const ff = f0; f0 = f1; f1 = ff; }
    if (t0 > tIn) { tIn = t0; fIn = f0; }
    if (t1 < tOut) { tOut = t1; fOut = f1; }
  }
  out.hit = tIn <= tOut && tOut >= 0 && tIn <= 1 ? 1 : 0;
  out.tIn = tIn; out.tOut = tOut; out.fIn = fIn; out.fOut = fOut;
  return out;
}
const _seg = { hit: 0, tIn: 0, tOut: 0, fIn: -1, fOut: -1 };
const _p0 = { x: 0, y: 0, z: 0 };
const _p1 = { x: 0, y: 0, z: 0 };

// Authored gaps for one step: the volumes this step's segment passes into
// or out of. A pass goes in through one face across the volume's axis and
// out through the other; in or out through a side is a skim. Returns the
// passed volume, or null.
function authoredGapStep(d, vols, x0, y0, z0, x1, y1, z1) {
  if (d.gapVols !== vols) {
    d.gapVols = vols;
    d.gapFace = vols ? new Int8Array(vols.length).fill(-1) : null;
    d.gapLastT = vols ? new Float64Array(vols.length).fill(-1e9) : null;
  }
  if (!vols || !vols.length) return null;
  _p0.x = x0; _p0.y = y0; _p0.z = z0; _p1.x = x1; _p1.y = y1; _p1.z = z1;
  let passed = null;
  for (let i = 0; i < vols.length; i++) {
    const v = vols[i];
    const r = segBox(_p0, _p1, v, _seg);
    if (!r.hit) { if (d.gapFace[i] !== -1) d.gapFace[i] = -1; continue; }
    const ax = AX.indexOf(v.axis) * 2;
    if (r.tIn > 0) {
      // In this step: by an axis face, or a side.
      d.gapFace[i] = (r.fIn === ax || r.fIn === ax + 1) ? r.fIn : -2;
    } else if (d.gapFace[i] === -1) {
      d.gapFace[i] = -2;   // already inside (a respawn, a teleport): not a pass
    }
    if (r.tOut < 1) {
      // Out this step: through the far axis face is a pass.
      const fin = d.gapFace[i];
      const ok = fin >= 0 && (r.fOut === ax || r.fOut === ax + 1) && r.fOut !== fin;
      if (ok) {
        // For the phase matcher (through), and the Maverick's way back out.
        if (d.live) {
          const f = d.feat;
          f.gapN += 1;
          if (d.histN > 0) d.hist[(d.histN - 1) * HIST_W + 11] = f.gapN;
          if (f.gapIn === i + 1 && fin !== f.gapInFin) f.gapBack = 1;
          else if (!f.gapIn) { f.gapIn = i + 1; f.gapInFin = fin; }
        }
        // The chain's: its passes, and each segment's way back out.
        if (d.chainOn) {
          d.cGapN += 1;
          if (d.chainN > 0) d.chain[(d.chainN - 1) * HIST_W + 11] = d.cGapN;
          for (const sg of d.chainSegs) {
            if (sg.gapIn === i + 1 && fin !== sg.gapInFin) sg.gapBack = 1;
            else if (!sg.gapIn) { sg.gapIn = i + 1; sg.gapInFin = fin; }
          }
        }
        d.gapPassI = i; d.gapPassFin = fin; d.gapPassAt = d.clock;
      }
      d.gapSeq++;
      d.gapNote = (ok ? 'through ' : (fin === -2 ? 'skimmed (in by a side) ' : 'skimmed (out by a side) ')) + v.name;
      d.gapFace[i] = -1;
      if (ok && d.clock - d.gapLastT[i] >= GAP_REPEAT_S) { d.gapLastT[i] = d.clock; passed = v; }
    }
  }
  return passed;
}

// Within GAP_NEAR_M (margin, scene units) of an authored volume?
function nearAuthored(vols, x, y, z, margin) {
  if (!vols) return 0;
  for (let i = 0; i < vols.length; i++) {
    const v = vols[i];
    if (x >= v.min.x - margin && x <= v.max.x + margin && y >= v.min.y - margin && y <= v.max.y + margin
      && z >= v.min.z - margin && z <= v.max.z + margin) return 1;
  }
  return 0;
}

// Generic gap, the fallback: the walls on both sides of the path (along the
// axis it moves most along) within sideMax of it. 1: x walls, 2: z walls, 0.
function genericGapKind(clr, svx, svz, sideMax) {
  if (Math.abs(svz) >= Math.abs(svx)) return clr.px <= sideMax && clr.nx <= sideMax ? 1 : 0;
  return clr.pz <= sideMax && clr.nz <= sideMax ? 2 : 0;
}

// The nose at the step's attitude, and the yaw's turn about the vertical so
// far, into body-history row r (BH_W).
function bodyRow(d, r) {
  const x = d.qx, y = d.qy, z = d.qz, w = d.qw, i = r * BH_W, B = d.bh;
  B[i] = 1 - 2 * (y * y + z * z); B[i + 1] = 2 * (x * y + w * z); B[i + 2] = 2 * (x * z - w * y);
  B[i + 3] = d.feat.yawV;
}

function beginFeat(d, alt, wx, wz, head, speed, thr, upZ, vx, vy, vz) {
  d.recN = 0;
  d.recNextT = 0;
  const f = resetFeat(d.feat);
  f.alt0 = alt; f.alt1 = alt; f.altMin = alt; f.altMax = alt; f.postMin = alt;
  // The entry's direction of travel: its horizontal velocity, or its heading
  // when it hardly moves.
  const hs = Math.hypot(vx || 0, vy || 0);
  if (hs > 0.5) { f.u0x = vx / hs; f.u0y = vy / hs; } else { f.u0x = Math.cos(head); f.u0y = Math.sin(head); }
  // The authored gap it came in by, if one was passed just before.
  if (d.gapPassI >= 0 && d.clock - d.gapPassAt <= MAV_GAP_S) { f.gapIn = d.gapPassI + 1; f.gapInFin = d.gapPassFin; }
  const pre = altAgo(d, 1.0);
  f.alt1s = pre === pre ? pre : alt;
  const ws0 = d.ws || 3.5;
  d.hist[0] = 0; d.hist[1] = 0; d.hist[2] = 0; d.hist[3] = 0; d.hist[4] = wx / ws0; d.hist[5] = wz / ws0;
  d.hist[6] = alt; d.hist[7] = upZ == null ? 1 : upZ;
  d.hist[8] = noseDot(d, vx || 0, vy || 0, vz || 0);
  d.hist[9] = vx || 0;
  d.hist[10] = objFlags(d.clr);
  d.hist[11] = 0;
  d.hist[12] = vy || 0;
  d.hist[13] = head;
  bodyRow(d, 0);
  d.histN = 1;
  d.susCol = 0;
  f.h0x = wx; f.h0z = wz; f.h1x = wx; f.h1z = wz;
  f.head0 = head; f.head1 = head;
  f.spd0 = speed; f.spd1 = speed; f.spdPeak = speed; f.spdMin = speed;
  f.thr0 = thr; f.thr1 = thr; f.thrMin = thr; f.thrMax = thr;
  f.under0 = d.clr.up < 8 ? 1 : 0;
  f.over0 = d.clr.over < 8 ? 1 : 0;
  d.live = 1;
  d.quiet = 0;
}

// velocity·nose for the attitude the detector holds (NaN below 0.85 m/s).
function noseDot(d, vx, vy, vz) {
  const spd = Math.hypot(vx, vy, vz);
  if (!(spd > 0.85)) return NaN;
  bodyFwdParts(d.qx, d.qy, d.qz, d.qw, d.fwd);
  return (d.fwd.x * vx + d.fwd.y * vy + d.fwd.z * vz) / spd;
}

// The objects at hand for the phase matcher: one below (PH_OVER), one above
// (PH_UNDER), one within 2 m (PH_NEAR), as the features count them (overN,
// underN, objNearN).
function objFlags(clr) {
  return (clr.over < 8 ? PH_OVER : 0) | (clr.up < 8 ? PH_UNDER : 0) | (clr.near < 7 ? PH_NEAR : 0);
}

function accumFeat(d, sample, dr, dp, dy, step, alt, wx, wz, head, speed, upZ, thr, vx, vy, vz, dtw) {
  const f = d.feat;
  f.dur += step;
  f.n += 1;
  f.pitch += dp; f.roll += dr; f.yaw += dy;
  f.twist += dtw || 0;
  {
    // The world-up component of this step's rotation (the body axes' up
    // components from the step's attitude).
    const qx = d.qx, qy = d.qy, qz = d.qz, qw = d.qw;
    const yv = (1 - 2 * (qx * qx + qy * qy)) * dy;
    const dv = 2 * (qx * qz - qw * qy) * dr + 2 * (qy * qz + qw * qx) * dp + yv;
    f.vyaw += dv;
    // Ham: the same turn, counted only while inverted; the Barani's heading
    // the yaw's share of it alone.
    if (upZ < HAM_UPZ) {
      f.yawV += yv;
      f.invYawT += step;
      f.invC += dv;
      if (f.invC - f.invLo > f.invYawUp) f.invYawUp = f.invC - f.invLo;
      if (f.invHi - f.invC > f.invYawDn) f.invYawDn = f.invHi - f.invC;
      if (f.invC < f.invLo) f.invLo = f.invC;
      if (f.invC > f.invHi) f.invHi = f.invC;
    }
  }
  f.pathP += Math.abs(dp); f.pathR += Math.abs(dr); f.pathY += Math.abs(dy);
  const ar = Math.abs(sample.ox || 0), ap = Math.abs(sample.oy || 0), ay = Math.abs(sample.oz || 0);
  if (ap > f.peakP) f.peakP = ap;
  if (ar > f.peakR) f.peakR = ar;
  if (ay > f.peakY) f.peakY = ay;
  const rate = Math.hypot(ar, ap, ay);
  if (rate > f.peakRate) f.peakRate = rate;
  if (alt < f.altMin) f.altMin = alt;
  if (alt > f.altMax) { f.altMax = alt; f.postMin = alt; } else if (alt < f.postMin) f.postMin = alt;
  f.alt1 = alt;
  if (d.histN < HIST_CAP) {
    const hi = d.histN * HIST_W;
    const wsH = d.ws || 3.5;
    d.hist[hi] = f.dur; d.hist[hi + 1] = f.pitch; d.hist[hi + 2] = f.roll; d.hist[hi + 3] = f.vyaw;
    d.hist[hi + 4] = wx / wsH; d.hist[hi + 5] = wz / wsH;
    d.hist[hi + 6] = alt; d.hist[hi + 7] = upZ;
    d.hist[hi + 8] = noseDot(d, vx, vy, vz);
    d.hist[hi + 9] = vx;
    d.hist[hi + 10] = objFlags(d.clr);
    d.hist[hi + 11] = f.gapN;
    d.hist[hi + 12] = vy;
    d.hist[hi + 13] = head;
    d.hist[hi + 14] = f.yaw;
    d.hist[hi + 15] = f.twist;
    bodyRow(d, d.histN);
    d.histN += 1;
  }
  {
    // The velocity's direction in the vertical plane of the entry heading.
    const va = vx * Math.cos(f.head0) + vy * Math.sin(f.head0);
    if (Math.hypot(va, vz) > SWEEP_MIN_SPD) {
      const th = Math.atan2(vz, va);
      if (f.sweepOn) f.sweep += unwrapDelta(f.sweepTh, th);
      f.sweepTh = th;
      f.sweepOn = 1;
    }
  }
  const dxw = wx - d.px, dzw = wz - d.pz;
  f.travelH += Math.hypot(dxw, dzw);
  f.travel += Math.hypot(dxw, sample.wy != null ? (sample.wy - d.py) : 0, dzw);
  f.h1x = wx; f.h1z = wz;
  f.head1 = head;
  if (f.tPitch90 > 90 && Math.abs(f.pitch) >= QTR) f.tPitch90 = f.dur;
  if (f.tRoll90 > 90 && Math.abs(f.roll) >= QTR) f.tRoll90 = f.dur;
  if (f.tYaw90 > 90 && Math.abs(f.yaw) >= QTR) f.tYaw90 = f.dur;
  if (f.tPitch180 > 90 && Math.abs(f.pitch) >= HALF) f.tPitch180 = f.dur;
  if (f.tRoll180 > 90 && Math.abs(f.roll) >= HALF) f.tRoll180 = f.dur;
  if (f.tYaw180 > 90 && Math.abs(f.yaw) >= HALF) f.tYaw180 = f.dur;
  if (f.tPitch360 > 90 && Math.abs(f.pitch) >= FULL) f.tPitch360 = f.dur;
  if (f.tRoll360 > 90 && Math.abs(f.roll) >= FULL) f.tRoll360 = f.dur;
  if (f.tYaw360 > 90 && Math.abs(f.yaw) >= TAU) f.tYaw360 = f.dur;
  const rad = Math.hypot(wx - f.h0x, wz - f.h0z);
  if (rad > f.radMax) f.radMax = rad;
  if (dr * dy < -1e-6) f.oppRY += 1;
  if (d.clr.up < 8) f.underN += 1;
  if (d.clr.over < 8) f.overN += 1;
  if (d.clr.near < 7) f.objNearN += 1;
  if (d.clr.near < 14) f.objOrbitN += 1;
  f.upEnd = upZ;
  if (upZ < f.upMin) f.upMin = upZ;
  if (upZ > f.upMax) f.upMax = upZ;
  if (upZ < -0.35) f.invT += step;
  if (speed > f.spdPeak) f.spdPeak = speed;
  if (speed < f.spdMin) f.spdMin = speed;
  f.spd1 = speed;
  if (vz < f.vzMin) f.vzMin = vz;
  if (vz > f.vzMax) f.vzMax = vz;
  f.thr1 = thr;
  f.thrSum += thr; f.thrN += 1;
  if (thr < f.thrMin) f.thrMin = thr;
  if (thr > f.thrMax) f.thrMax = thr;
  const spd = Math.hypot(vx, vy, vz);
  if (spd > 0.85) {
    bodyFwdParts(d.qx, d.qy, d.qz, d.qw, d.fwd);
    const invs = 1 / spd;
    const dot = d.fwd.x * vx * invs + d.fwd.y * vy * invs + d.fwd.z * vz * invs;
    f.alignN += 1;
    f.followSum += dot;
    if (dot > 0.18) f.followN += 1;
    else if (dot < -0.18) f.againstN += 1;
    if (upZ < -0.2) {
      f.invAlignN += 1;
      if (dot > 0.18) f.invFollowN += 1;
      else if (dot < -0.18) f.invAgainstN += 1;
    }
  }
}

// The rotation windows of the open segment, into its features.
export function windowFeat(d) {
  const f = d.feat;
  const s = spanWithin(d.hist, d.histN, 1, FLIP_WIN_S, d.span, d.dq);
  f.flipUp = s.up; f.flipDn = s.dn;
  if (d.acro) {
    const sf = slowFlip(d.hist, d.histN, d.dq);
    f.slowFlip = sf.ok ? sf.dir * sf.turn : 0;
    f.cube = cubeOf(d.hist, d.histN) || -1;
  } else { f.slowFlip = 0; f.cube = 0; }
  // Powerloop: the loop window, then the segment's whole turn the loop's way.
  spanWithin(d.hist, d.histN, 1, LOOP_WIN_S, d.span, d.dq);
  f.loopUp = s.up; f.loopDn = s.dn;
  const loopUpWay = s.up >= s.dn;
  spanWithin(d.hist, d.histN, 1, 1e9, d.span, d.dq);
  f.loopTot = loopUpWay ? s.up : s.dn;
  spanWithin(d.hist, d.histN, 2, ROLL_WIN_S, d.span, d.dq);
  f.rollUp = s.up; f.rollUpT = s.upT; f.rollDn = s.dn; f.rollDnT = s.dnT;
  // Trippy: the yaw window, then the circle the path fits over it.
  spanWithin(d.hist, d.histN, 3, TRIPPY_WIN_S, d.span, d.dq);
  f.yawUp = s.up; f.yawUpT = s.upT; f.yawDn = s.dn; f.yawDnT = s.dnT;
  const up = s.up >= s.dn;
  let a = up ? s.upA : s.dnA, b = up ? s.upB : s.dnB;
  // The orbit is measured over the whole spin: out from that window, a
  // 0.1 s piece at a time, while the turn keeps going the same way at
  // TRIPPY_HOLD of TRIPPY_RATE or more.
  widenSpin(d.hist, d.histN, a, b, up ? 1 : -1, TRIPPY_RATE * TRIPPY_HOLD, d.wid);
  a = d.wid.a; b = d.wid.b;
  const o = orbitFit(d.hist, a, b, d.orb);
  d.orbA = a; d.orbB = b;
  f.orbitR = o.r; f.orbitFit = o.fit; f.orbitSweep = o.sweep; f.orbitTurn = o.turn; f.orbitSpd = o.spd;
  const ws = d.ws || 3.5;
  f.orbitCx = o.cx * ws; f.orbitCz = o.cz * ws;
  f.orbitPole = o.kr > 0 ? poleNear(d.cols, f.orbitCx, f.orbitCz, ws) : 0;
  f.orbitTa = d.histN ? d.hist[a * HIST_W] : 0; f.orbitTb = d.histN ? d.hist[b * HIST_W] : 0;
  f.orbitTail = o.kr > 0 ? tailShare(d.hist, d.bh, a, b) : 0;
  // Orbit: the same inside ORBIT_WIN_S, widened at TRIPPY_HOLD of ORBIT_RATE.
  spanWithin(d.hist, d.histN, 3, ORBIT_WIN_S, d.span, d.dq);
  f.slowUp = s.up; f.slowUpT = s.upT; f.slowDn = s.dn; f.slowDnT = s.dnT;
  {
    const up2 = s.up >= s.dn;
    widenSpin(d.hist, d.histN, up2 ? s.upA : s.dnA, up2 ? s.upB : s.dnB, up2 ? 1 : -1, ORBIT_RATE * TRIPPY_HOLD, d.wid);
    const a2 = d.wid.a, b2 = d.wid.b;
    d.orb2A = a2; d.orb2B = b2;
    const o2 = orbitFit(d.hist, a2, b2, d.orb2);
    f.orbit2R = o2.r; f.orbit2Sweep = o2.sweep; f.orbit2Turn = o2.turn; f.orbit2Spd = o2.spd;
    f.orbit2Tail = o2.kr > 0 ? tailShare(d.hist, d.bh, a2, b2) : 0;
    f.orbit2Pole = o2.kr > 0 ? poleNear(d.cols, o2.cx * ws, o2.cz * ws, ws) : 0;
  }
  return f;
}

// A call made: no maneuver begins for LOCKOUT_S (Acro: LOCKOUT_ACRO_S once
// the turning stops, stepDetector).
function lockOut(d) { d.lockout = LOCKOUT_S; d.lockQuiet = 0; }

// The tricks one spin can be called: it is one trick, whichever (SPIN_IDS).
const SPIN_IDS = Object.freeze({ yawspin: 1, orbit: 1, ham: 1, opentrippy: 1, trippy: 1 });
// The spin last called (d.spin): no, its number (the pay follows it: createTricks
// award), pts, the points of the best name it has had, top once that is an Open Trippy
// or a Trippy Spin; sg its way
// round, last when it last turned at SPIN_END.rate, over once it ended, and the turn since
// (net, lo, hi). dv: this step's turn about the vertical, all: its whole turn.
// Once that is paid, what is left of its spin is no part of the next
// trick: while it turns on, the same way up, and all but only about the vertical,
// the segment starts again (a turn made upside down half way through a flip is the flip's).
function spinStep(d, dv, all, step, upZ) {
  const r = SPIN_END.rate * step, p = d.spin;
  if (dv >= r) d.spinRun[0] = d.clock;
  if (-dv >= r) d.spinRun[1] = d.clock;
  // When the turn last stopped for as long as a pause between two tricks, and how far it had gone since the stop before.
  const w = d.yawStop;
  w.turn += dv;
  w.still = Math.abs(dv) < RATE_END * step ? w.still + step : 0;
  const stop = w.still >= (upZ < -0.22 ? SETTLE_INV_S : SETTLE_S);
  if (stop) { if (Math.abs(w.turn) >= PI) { w.t = d.clock; } w.turn = 0; }
  if (!p) return;
  if (!p.over && d.clock - p.last < SPIN_END.s && dv * p.sg >= (p.top ? r : SPIN_SLOW * step)) {
    p.last = d.clock; p.net = p.lo = p.hi = 0;
    if (p.top && d.live && dv * p.sg >= 0.8 * all && (upZ < -0.22) === p.inv) {
      resetFeat(d.feat);
      d.live = 0; d.quiet = 0; d.chainOn = 0; d.chainSegs = [];
    }
    return;
  }
  // One not yet a Trippy ends as soon as its turn stops: the next is a trick of its own.
  if (!p.top && stop) p.last = Math.min(p.last, d.clock - SPIN_END.s);
  p.net += dv; p.lo = Math.min(p.lo, p.net); p.hi = Math.max(p.hi, p.net);
  if (d.clock - p.last >= SPIN_END.s) p.over = 1;
}

// Is this just the called spin going on? A segment begun before the spin ended, without
// a whole turn (a Ham Spin's 300 degrees) made since.
function spinGoesOn(d, id) {
  const p = d.spin;
  if (!p || d.clock - d.lastFeat.dur > p.last) return false;
  if (!SPIN_IDS[id]) return false;
  return p.hi - p.lo < (id === 'ham' ? 5.236 : TAU);
}

// Is the segment a Trippy Spin but for how its path wanders (OPEN_TURN)?
function openTrippy(f) {
  const v = featView(f);
  return v.yawSpan >= TAU && v.yawRate >= TRIPPY_RATE && f.orbitR >= 0.3 && f.orbitSweep >= TAU && f.orbitTurn >= OPEN_TURN
    && f.orbitSpd >= 1 && f.orbitTail >= TRIPPY_TAIL;
}

function finishManeuver(d) {
  const turning = d.quiet === 0;
  d.lastCradleSeg = 0;
  d.lastLoopSeg = 0;
  windowFeat(d);
  d.lastPhases = phaseFeat(d);
  copyFeat(d.feat, d.lastFeat);
  d.live = 0;
  d.quiet = 0;
  const cls = classifyFeat(d.feat, _cls);
  let id = cls.id || '';
  let why = cls.why || '';
  // Acro: what a Flip, a Roll or a Yaw Spin is called of a wandering one.
  if (d.acro && (!id || id === 'flip' || id === 'roll' || id === 'yawspin') && openTrippy(d.feat)
    && !d.feat.orbitPole && !roundObject(d.cols, d.ws, d.hist, d.orbA, d.orbB)) id = 'opentrippy';
  // A compound trick split across segments: the merge's label stands over
  // this segment's own unless that is a matcher trick ranked above it.
  const mg = d.chainSegs.length > 1 && id !== 'opentrippy' ? mergeFeat(d) || (!id || id === 'flip' || id === 'roll' ? pausedCube(d) : null) || (id ? null : stalledFlip(d)) : null;
  d.lastMerge = null;
  // A weak Immelmann waits (weakWaits): with the rest of its roll it is a full one,
  // and what it was named from is no part of another trick.
  const weak = d.held && d.held.weak ? d.held : null;
  let on = true;
  if (weak) {
    d.lastMerge = mg;
    on = !!mg && mg.id === 'immelmann' && !weakImmelmann(d);
    d.lastMerge = null;
    if (on) d.held = null; else d.chainOn = 0;
  }
  if (mg && on && (!id || !PHASE_SPECS[id] || (SPEC[mg.id] || 0) >= (SPEC[id] || 0))) {
    id = mg.id;
    const def = BY_ID[id];
    why = (def ? def.name + '  ' + def.tier + '  ' + trickPoints(id, false, !!d.acro) : id)
      + '\n  merged ' + mg.segs + ' segments, ' + mg.t.toFixed(2) + ' s (this one alone: ' + (cls.id || 'none') + ')';
    d.lastMerge = mg;
  }
  // Acro: a segment that is nothing, a Flip or a Roll may hold more than one
  // trick, flown with no pause between them, or one what came after it hid.
  let first = null, paidRow = -1, left = 0;
  d.lastSplit = null;
  d.lastEnd = d.clock;
  // Part of this segment is a stopped flip already called: only what came after counts.
  const paid = d.acro && d.latePaid > d.clock - d.lastFeat.dur + 1e-6;
  if (d.acro && (!id || id === 'flip' || id === 'roll' || (paid && id === 'juicyflick')) && !(mg && !mg.dir)) {
    const J = joined(d, Infinity);
    if (paid && !J.length) {
      const H = d.hist, W = HIST_W, n = d.histN, t0 = d.clock - H[(n - 1) * W];
      let r = 0, lo = 0, hi = 0;
      while (r < n - 1 && t0 + H[r * W] < d.latePaid) r++;
      for (let k = r; k < n; k++) { const y = H[k * W + 14] - H[r * W + 14]; if (y < lo) lo = y; if (y > hi) hi = y; }
      id = Math.max(hi, -lo) >= YAW_SPIN_MIN ? 'yawspin' : '';
      why = id ? BY_ID[id].name + '  ' + BY_ID[id].tier + '  ' + BY_ID[id].points + '\n  after a stopped flip' : 'nothing after the stopped flip';
      d.lastMerge = null;
    }
    // One trick, as named: called once it had settled, but its turning ended here.
    if (J.length === 1 && J[0].id === id) d.lastEnd = J[0].at;
    if (J.length > 1 || (J.length && (!id || paid))) {
      paidRow = J[J.length - 1].row;
      d.lastSplit = J.map((x) => trickName(x.id, x.dir, 1));
      first = J.shift();
      id = first.id; why = first.why; d.lastMerge = null;
      first.bump = 0;
      d.more = d.more.concat(J);
      left = J.length;
    }
  }
  // An orbit scores once: a segment cut at the cap that goes on orbiting the
  // same way (the orbit went on to under MERGE_GAP_S before this one began)
  // is the same orbit, and scores nothing. So is one that goes on turning
  // that way at TRIPPY_HOLD of ORBIT_RATE, half a turn or more inside
  // ORBIT_WIN_S, the path still going round (half an orbit or more): a
  // slower piece of the same orbit, which alone is nothing or a Yaw Spin. It
  // carries the orbit on.
  d.lastCont = 0;
  let orbObj = -1;
  {
    const lf = d.lastFeat, on = d.clock - lf.dur - d.orbitEnd < MERGE_GAP_S;
    if (id === 'orbit') {
      const sg = (lf.slowUp || 0) >= (lf.slowDn || 0) ? 1 : -1;
      orbObj = d.feat.orbit2Pole ? 1 : roundObject(d.cols, d.ws, d.hist, d.orb2A, d.orb2B);
      // One round no object scores nothing (award): an orbit round a post
      // straight after it is one of its own, not that one going on.
      if (on && sg === d.orbitSg && (d.orbitObj || !orbObj)) {
        d.lastCont = 1; id = '';
        why = 'Orbit, going on: one orbit scores once';
        orbObj = d.orbitObj || orbObj;
      }
      d.orbitEnd = d.clock; d.orbitSg = sg; d.orbitObj = orbObj;
    } else if ((!id || id === 'yawspin') && on) {
      const sp = d.orbitSg > 0 ? lf.slowUp : lf.slowDn, st = d.orbitSg > 0 ? lf.slowUpT : lf.slowDnT;
      if (sp >= Math.PI && st > 0 && sp >= ORBIT_RATE * TRIPPY_HOLD * st && lf.orbit2Sweep >= Math.PI) {
        d.orbitEnd = d.clock;
        if (id) {
          d.lastCont = 1; id = '';
          why = 'Orbit, going on: one orbit scores once (alone, a Yaw Spin)';
        }
      }
    }
  }
  // Acro: a Trippy Spin round no object is an Open Trippy.
  if (d.acro && id === 'trippy' && !d.feat.orbitPole && !roundObject(d.cols, d.ws, d.hist, d.orbA, d.orbB)) id = 'opentrippy';
  if (id === 'opentrippy') {
    const f = d.lastFeat, def = BY_ID[id];
    why = def.name + '  ' + def.tier + '  ' + def.points + '\n  ' + Math.round(featView(f).yawSpan * 180 / PI) + '° round a circle ' + f.orbitR.toFixed(1) + ' m in radius, no object in it';
  }
  // Acro: a spin is one trick, whatever it is called. Going on, it is called again only as a
  // better one, and pays what that has over it (lastSpin, award).
  let goes = 0;
  d.lastSpin = 0;
  if (d.acro && !first && SPIN_IDS[id]) {
    const f = d.lastFeat, on = spinGoesOn(d, id), top = id === 'opentrippy' || id === 'trippy' ? 1 : 0;
    const none = !top && id === 'orbit' && !d.feat.orbit2Pole && !orbObj;
    const pts = none ? 0 : trickPoints(id, false, true);
    if (on && pts <= d.spin.pts) {
      goes = d.spin.top ? 2 : 1;
      d.lastCont = 1; id = '';
      why = 'the spin going on: one spin scores once';
    } else {
      const sg = id === 'orbit' ? d.orbitSg : (f.yawUp || 0) >= (f.yawDn || 0) ? 1 : -1;
      const no = on ? d.spin.no : ++d.spinNo;
      // (Called once it had stopped, it is over: what turns now is the next.)
      d.spin = { no, pts, top, up: on ? 1 : 0, sg, last: top ? d.spinRun[sg > 0 ? 0 : 1] : turning && d.yawStop.t < d.clock - f.dur ? d.clock : -Infinity, over: 0, net: 0, lo: 0, hi: 0, inv: f.upEnd < -0.22 };
      d.lastSpin = no;
    }
  }
  d.lastWhy = why;
  d.lastId = id;
  d.lastDir = first ? first.dir : d.lastMerge && d.lastMerge.dir ? d.lastMerge.dir : featView(d.feat).flipDir;
  d.piece = first;
  if (first) d.hitAt = first.at;
  d.hitEnd = first ? first.at : d.lastEnd;
  d.lastLoops = 0;
  d.lastPole = (id === 'trippy' && d.feat.orbitPole) || (id === 'orbit' && d.feat.orbit2Pole) ? 1 : 0;
  // Round an object (roundObject): an Orbit or Trippy with none scores nothing.
  d.lastObj = d.lastPole ? 1
    : id === 'trippy' ? roundObject(d.cols, d.ws, d.hist, d.orbA, d.orbB)
    : id === 'orbit' ? (orbObj >= 0 ? orbObj : roundObject(d.cols, d.ws, d.hist, d.orb2A, d.orb2B)) : 0;
  d.lastGapBack = 0;
  d.lastSloppy = (d.feat.seg && LOOP_IDS[id]) || (d.acro && id === 'immelmann' && weakImmelmann(d)) ? 1 : 0;
  d.lastBump = d.feat.bump ? 1 : 0;
  // A touch is at a segment's end: the last trick's.
  if (first && left && d.lastBump) { d.lastBump = 0; d.more[d.more.length - 1].bump = 1; }
  if (first) first.bump = d.lastBump;
  d.lastJoined = first && d.more.length ? 1 : 0;
  try { d.recJson = encodeRecJson(d); } catch (e) { d.recJson = ''; }
  resetFeat(d.feat);
  // A scored segment ends the chain; an unscored one leaves it open for
  // MERGE_GAP_S.
  // Acro: what was flown after the last of its joined tricks stays, the start
  // of the next one (a flip stopped on its way round).
  if (id || goes === 1) d.chainOn = paidRow >= 0 && chainCut(d, paidRow) ? 1 : 0;
  // (Not behind a trick already held: it is called at once.)
  const waits = d.acro && id === 'immelmann' && d.lastSloppy && d.lastMerge && !d.lastBump && !d.held;
  if (waits) d.chainOn = 1;
  if (d.chainOn || !id) d.chainGap = 0;
  if (waits) {
    const from = d.clock - Math.max(d.lastFeat.dur, d.lastMerge.t);
    d.held = {
      id, why: d.lastWhy, dir: d.lastDir, loops: 0, pole: 0, obj: 0, gapBack: 0, sloppy: 1, bump: 0,
      merge: d.lastMerge, cont: 0, at: d.clock, from, end: d.lastEnd, weak: 1,
    };
    d.lastId = '';
    return null;
  }
  if (id || goes === 1) {
    lockOut(d);
    // Acro: nor when a joined trick is paid with the next one's turning under
    // way (a segment cut at the cap).
    if (paidRow >= 0 && turning) d.lockout = 0;
    // Acro: none after a slow or stalled Flip whose turning has stopped, so
    // naming it costs the trick after it nothing.
    if (id === 'flip' && !d.lastBump && (d.lastMerge ? d.lastMerge.dir : d.lastFeat.slowFlip && Math.max(d.lastFeat.flipUp, d.lastFeat.flipDn) < 5.236)) d.lockout = 0;
    d.hangGot = 1;
    d.hangT = 0;
    d.diveOn = 0;
    d.diveCd = Math.max(d.diveCd, 2.4);
    d.gapOn = 0;
    d.proxT = 0;
    return id || null;
  }
  return null;
}

// The Cradle's call (cradleStep's second pass). An open segment closes here
// as the Cradle (its pull and push were the Cradle's: whatever it would have
// been alone is not scored), and the chain of unscored segments before it
// ends with it, as a scored segment ends it.
function finishCradle(d) {
  const v = d.cg.last;
  d.lastCradleSeg = 0;
  d.lastLoopSeg = 0;
  if (d.live) {
    windowFeat(d);
    d.lastPhases = phaseFeat(d);
    copyFeat(d.feat, d.lastFeat);
    d.live = 0;
    d.quiet = 0;
    d.lastCradleSeg = v ? v.seq : 1;
  }
  d.lastMerge = null;
  d.lastCont = 0;
  const def = BY_ID.cradle;
  d.lastWhy = def.name + '  ' + def.tier + '  ' + def.points + (v
    ? '\n  post ' + v.obj + ': out ' + Math.abs(v.lat1).toFixed(2) + ' m, nose ' + v.pMax + '°, back '
      + Math.abs(v.lat2).toFixed(2) + ' m the other side at ' + (-v.vBack).toFixed(1) + ' m/s, '
      + v.offNose + '° off the nose, ' + v.dt.toFixed(2) + ' s'
    : '');
  d.lastId = 'cradle';
  d.lastDir = 1; d.lastLoops = 0; d.lastPole = 0; d.lastObj = 0; d.lastGapBack = 0; d.lastSloppy = 0; d.lastBump = 0;
  if (d.lastCradleSeg) { try { d.recJson = encodeRecJson(d); } catch (e) { d.recJson = ''; } }
  d.lastCradleRepl = d.held ? d.held.id : '';
  d.held = null;
  d.more.length = 0; d.before = []; d.lastJoined = 0;
  if (d.lastCradleSeg) resetFeat(d.feat);
  d.chainOn = 0;
  lockOut(d);
  d.hangGot = 1;
  d.hangT = 0;
  d.diveOn = 0;
  d.diveCd = Math.max(d.diveCd, 2.4);
  d.gapOn = 0;
  d.proxT = 0;
  return 'cradle';
}

// Was a waiting trick done before a Matty's, a Half Matty's or a Side Loop's own turning began
// (v, its verdict)? By the end of its turning; a Roll may lend a Side Loop
// hardly any of its roll.
function doneBefore(x, v) {
  if (!OWN_START[v.result]) return false;
  return x.end <= v.t1 + (v.result !== 'matty' && x.id === 'roll' ? SIDE_LEND_S : SETTLE_S);
}

// The first flown of the waiting tricks done before the loop's (v): it is
// called before it. 'held', 'more' or ''.
function waitsBefore(d, v) {
  const h = d.held && doneBefore(d.held, v) ? d.held : null, x = d.more.length && doneBefore(d.more[0], v) ? d.more[0] : null;
  return h && (!x || h.end <= x.end) ? 'held' : x ? 'more' : '';
}

// Called now, before that loop.
function callBefore(d, which) {
  const id = which === 'held' ? releaseHeld(d) : takeJoined(d);
  d.before.push(trickName(id, d.lastDir, 1));
  return id;
}

// A trick of WAY_IDS is called some time after its pass, often with the next one under way
// in the same segment. d.redo: the steps since the pass (redoRow), and once it is paid the
// segment starts again on them (segFrom), so that no turning before the pass is in it.
function redoRow(d, sample, loopCall, r) {
  const w = d.lg.way, R = d.redo;
  if (w && (!R || R.w !== w)) { d.redo = { w, rows: [] }; return; }
  if (!R) return;
  if (!w && !loopCall && !d.lg.queue.length) { d.redo = null; return; }
  R.rows.push({
    ...r, clock: d.clock, clr: { ...d.clr }, at: [d.qx, d.qy, d.qz, d.qw, d.px, d.py, d.pz],
    s: { ox: sample.ox, oy: sample.oy, oz: sample.oz, wy: sample.wy, sr: sample.sr, sp: sample.sp, sy: sample.sy },
  });
}
function segFrom(d, R) {
  if (!R || d.live) return;
  const at = [d.qx, d.qy, d.qz, d.qw, d.px, d.py, d.pz], clr = d.clr, clock = d.clock;
  const put = (a) => { [d.qx, d.qy, d.qz, d.qw, d.px, d.py, d.pz] = a; };
  for (const r of R.rows) {
    const s = r.s;
    put(r.at); d.clr = r.clr; d.clock = r.clock;
    if (!d.live) {
      if (!r.ok || r.rate < RATE_START) continue;
      beginFeat(d, r.alt, r.wx, r.wz, r.head, r.speed, r.thr, r.upZ, r.vx, r.vy, r.vz);
      chainBegin(d, d.feat, r.head);
    }
    chainPush(d, r.dr, r.dp, r.dv, r.dy, r.dtw, r.step, r.alt, r.wx, r.wz, r.upZ, r.vx, r.vy, r.vz, r.head);
    accumFeat(d, s, r.dr, r.dp, r.dy, r.step, r.alt, r.wx, r.wz, r.head, r.speed, r.upZ, r.thr, r.vx, r.vy, r.vz, r.dtw);
    recPush(d, d.feat.dur, s.ox || 0, s.oy || 0, s.oz || 0, r.at[0], r.at[1], r.at[2], r.at[3], s.sr || 0, s.sp || 0, s.sy || 0, r.thr);
    d.quiet = r.rate < RATE_END ? d.quiet + r.step : 0;
  }
  put(at); d.clr = clr; d.clock = clock;
}

// The loop gate's call (loopStep: a Barani, a Powerloop, a Maverick; on Acro a Matty). An
// open segment that began before the pass back under (U2) closes here as the
// call (its rotation was the loop's); one begun after it (a call that waited
// for a Powerloop's next loop or a Maverick's gap) flies on, its own. The
// chain of unscored segments before it ends with it. The verdict notes the
// segment it closed (closed: its seq, 0 none). A trick held for
// the loop is replaced by it, but one begun after U2 (Acro) and a Half Mavvy, which holds a Maverick's
// loop and more: that stands, and the Maverick is not called.
function finishLoop(d) {
  const v = d.lg.last;
  d.lastBefore = d.before;
  if (d.before.length) d.before = [];
  d.lastCradleSeg = 0;
  d.lastLoopSeg = 0;
  // Acro: a stopped flip called late (it might have been a Rewind), or an
  // Inverted Uh-uh (its stillS), may be
  // called with the next trick under way in the same segment: that goes on.
  if (d.live && v && (v.result === 'segflip' || v.result === 'uhuh') && d.clock - v.t2 > 0.1) d.latePaid = d.paidTo = Math.max(d.paidTo, v.t2);
  else if (d.live && (!v || d.clock - d.feat.dur < (v.te ?? v.t2) + 1e-6)) {
    windowFeat(d);
    d.lastPhases = phaseFeat(d);
    copyFeat(d.feat, d.lastFeat);
    d.live = 0;
    d.quiet = 0;
    d.lastLoopSeg = v ? v.seq : 1;
  }
  d.lastMerge = null;
  d.lastCont = 0;
  d.lastJoined = 0;
  const h = d.held;
  d.hitAt = v && v.t2 === v.t2 ? v.t2 : d.clock;
  if (h && h.id === 'halfmavvy' && v && v.result === 'maverick') {
    d.hitAt = h.at;
    d.held = null;
    d.lastId = h.id; d.lastWhy = h.why + '\n  the Maverick inside it (the loop gate) not called';
    d.lastDir = h.dir; d.lastLoops = h.loops; d.lastPole = h.pole; d.lastObj = h.obj; d.lastGapBack = h.gapBack;
    d.lastSloppy = h.sloppy; d.lastBump = h.bump; d.lastLoopRepl = '';
  } else {
    const id = v ? v.result : 'powerloop';
    const def = BY_ID[id];
    d.lastId = id;
    d.lastWhy = def.name + '  ' + def.tier + '  ' + trickPoints(id, false, !!d.acro) + (v ? '\n  ' + v.why : '');
    d.lastDir = id === 'powerloop' ? -1 : 1;
    d.lastLoops = id === 'powerloop' ? Math.max(1, (v && v.loops) || 1) : 0;
    d.lastPole = 0; d.lastObj = 0; d.lastSloppy = 0; d.lastBump = 0;
    d.lastGapBack = id === 'maverick' && v ? loopGapBack(d, v) : 0;
    // Acro: a trick begun after the pass back under is not the loop's: it stays
    // held, called next unless another loop half flown by now takes it.
    // Nor is one done before a Matty's flip or a Side Loop's roll began part of it.
    const apart = (x) => x.from >= (v.te ?? v.t2) - 1e-6 || doneBefore(x, v);
    const own = d.acro && h && v && apart(h);
    d.lastLoopRepl = h && !own ? h.id : '';
    if (!own) d.held = null;
    if (d.more.length) d.more = v ? d.more.filter(apart) : [];
  }
  if (v) v.closed = d.lastLoopSeg ? v.seq : 0;
  if (d.lastLoopSeg) { try { d.recJson = encodeRecJson(d); } catch (e) { d.recJson = ''; } }
  if (d.lastLoopSeg) resetFeat(d.feat);
  // (One begun after the pass is the next trick's, and may yet pause on its way.)
  if (!(v && WAY_IDS[v.result] && d.live)) d.chainOn = 0;
  // Acro: a segment flying on past the call is not merged with the loop paid.
  if (d.acro) d.chainSegs = d.live ? d.chainSegs.slice(-1) : [];
  lockOut(d);
  // A Matty is called at the pass, often in the middle of the next trick's
  // start: that may begin at once.
  if (OWN_START[d.lastId] && (d.lastId !== 'sideloop' || (v && v.kept))) d.lockout = 0;
  d.hangGot = 1;
  d.hangT = 0;
  d.diveOn = 0;
  d.diveCd = Math.max(d.diveCd, 2.4);
  d.gapOn = 0;
  d.proxT = 0;
  if (v && WAY_IDS[v.result]) { if (d.lastLoopSeg) segFrom(d, d.redo); d.redo = null; }
  return d.lastId;
}

// A Maverick back out through the authored gap it came in by: that gap
// passed at most MAV_GAP_S before the loop began (or in it, before it
// climbed over the object) and again after it climbed over (the gate's
// clock; the call waits LOOP.mavWaitS for the second).
function loopGapBack(d, v) {
  const L = d.gapLog;
  for (let i = 0; i < L.length; i++) {
    const a = L[i];
    if (a.t < v.t1 - MAV_GAP_S || a.t > v.tO) continue;
    for (let j = i + 1; j < L.length; j++) if (L[j].i === a.i && L[j].t >= v.tO) return 1;
  }
  return 0;
}

// Past MANEUVER_MAX_S, does the segment's rotation go on? What turns is looked
// at once, at the cap: a turn about the vertical at Trippy's rate (>= 360
// degrees at >= TRIPPY_RATE in its window: a Trippy, a Yaw Spin) or a loop
// (>= LOOP_MIN of pitch inside LOOP_WIN_S, the velocity turned 270 degrees
// with it). Then, each step, it must have turned on that way at SUSTAIN_HOLD
// of that rate or more over the last SUSTAIN_LOOK_S.
function sustained(d) {
  if (!d.susCol) {
    const f = windowFeat(d);
    const v = featView(f);
    d.susCol = -1;
    if (v.yawSpan >= TAU && v.yawRate >= TRIPPY_RATE) {
      d.susCol = 3; d.susSg = f.yawUp >= f.yawDn ? 1 : -1; d.susMin = TRIPPY_RATE * SUSTAIN_HOLD;
    } else if (v.loopSpan >= LOOP_MIN && v.loopSweep >= 4.712) {
      d.susCol = 1; d.susSg = v.loopDir; d.susMin = LOOP_MIN / LOOP_WIN_S * SUSTAIN_HOLD;
    }
  }
  if (d.susCol < 0 || d.histN >= HIST_CAP) return false;
  const H = d.hist, W = HIST_W, b = d.histN - 1, tb = H[b * W];
  let a = b;
  while (a > 0 && tb - H[a * W] < SUSTAIN_LOOK_S) a--;
  const dt = tb - H[a * W];
  return dt > 0 && d.susSg * (H[b * W + d.susCol] - H[a * W + d.susCol]) >= d.susMin * dt;
}

// The held trick, called now.
// Acro: a weak Immelmann of more than one segment waits WEAK_WAIT.gap s after
// its roll, or while the quad turns on, WEAK_WAIT.s at the most: a roll that
// hesitated part way is then named by the whole of it.
export const WEAK_WAIT = Object.freeze({ gap: 0.4, s: 1.2 });
function weakWaits(d) {
  const h = d.held;
  return !!h && !!h.weak && d.clock - h.at < WEAK_WAIT.s && (d.live ? true : d.chainOn && d.chainGap < WEAK_WAIT.gap);
}

function releaseHeld(d) {
  const h = d.held;
  d.held = null;
  d.hitAt = h.at; d.hitEnd = h.end;
  d.lastId = h.id; d.lastWhy = h.why + '\n  held ' + (d.clock - h.at).toFixed(2) + (d.acro ? ' s for a Cradle, a loop or a Matty' : ' s for a Cradle or a loop') + ' that came to nothing';
  d.lastDir = h.dir; d.lastLoops = h.loops; d.lastPole = h.pole; d.lastObj = h.obj; d.lastGapBack = h.gapBack;
  d.lastSloppy = h.sloppy; d.lastBump = h.bump; d.lastMerge = h.merge; d.lastCont = h.cont; d.lastSpin = h.spin || 0;
  return h.id;
}

// May a finished trick x ({ id, dir, end }) still be part of a Matty (a Front Flip) or
// of one of its kin (its turning, m.keep)? It waits for the pass back under.
function mayPass(d, x) {
  const m = d.lg.mt;
  return (x.id === 'flip' && x.dir > 0 && m.wait > 0) || (x.end > m.keep + SETTLE_S && m.keepW.calls(x.id, x.dir));
}

// The next joined trick, when it can be called: not while another waits for a
// Cradle or a loop it may be part of too.
function nextJoined(d) {
  const x = d.more[0], h = d.held, front = mayPass(d, x);
  if (h && !front) {
    if (cradleHolds(d.cg) || loopHolds(d.lg) || (h.id === 'roll' && (sideMay(d.lg) || mavvyMay(d.lg)))) return null;
    // The one held was flown first, and nothing holds it now: it goes first.
    if (h.end <= x.end && !mayPass(d, h)) return null;
  }
  return takeJoined(d);
}

// The next of the joined tricks (d.more), called now.
function takeJoined(d) {
  const h = d.more.shift();
  d.hitAt = h.at; d.hitEnd = h.end; d.piece = h; d.lastJoined = 1;
  d.lastId = h.id; d.lastWhy = h.why; d.lastDir = h.dir; d.lastLoops = 0; d.lastPole = 0; d.lastObj = 0; d.lastGapBack = 0;
  d.lastSloppy = 0; d.lastBump = h.bump; d.lastMerge = null; d.lastCont = 0; d.lastSpin = 0;
  return h.id;
}

// The next trick already flown and still waiting for its call (pendingCalls),
// called now, for what is about to clear it: a crash, a respawn, a disarm, the
// run's end (createTricks payWaiting). A loop's own call replaces the trick
// held for it, as it does in flight. Null when none is left.
export function takeWaiting(d) {
  if (!pendingCalls(d)) return null;
  flushCalls(d);
  let id;
  const first = d.lg.queue.length && d.acro ? waitsBefore(d, d.lg.queue[0].v) : '';
  if (first) id = callBefore(d, first);
  else if (d.lg.queue.length) { d.lg.last = d.lg.queue.shift().v; id = finishLoop(d); }
  else if (d.held && !(d.more.length && d.more[0].end < d.held.end)) id = releaseHeld(d);
  else id = takeJoined(d);
  d.callAt = d.hitAt >= 0 ? d.hitAt : d.clock;
  return id;
}

export function stepDetector(d, sample, dt) {
  d.hitAt = -1; d.hitEnd = -1;
  if (!d || !sample) return null;
  const step = dt > 0 && dt < 0.12 ? dt : 0.016;
  if (d.lockout > 0) d.lockout -= step;
  const sx = sample.qx || 0, sy = sample.qy || 0, sz = sample.qz || 0, sw = sample.qw == null ? 1 : sample.qw;
  const ox = sample.ox || 0, oy = sample.oy || 0, oz = sample.oz || 0;
  let dr, dp, dy;
  if (d.haveQ) {
    bodyDeltaParts(d.qx, d.qy, d.qz, d.qw, sx, sy, sz, sw, d.dlt);
    dr = d.dlt.r; dp = d.dlt.p; dy = d.dlt.y;
  } else {
    dr = ox * step; dp = oy * step; dy = oz * step;
  }
  const wx = sample.wx || 0, wy = sample.wy || 0, wz = sample.wz || 0;
  const ws = sample.ws || 3.5;
  let vx = sample.vx, vy = sample.vy, vz = sample.vz;
  if (vx == null || vy == null) {
    const sdt = step > 1e-4 ? step : 0.016;
    vx = (wx - d.px) / ws / sdt;
    vz = (wy - d.py) / ws / sdt;
    vy = -(wz - d.pz) / ws / sdt;
  }
  if (vz == null) vz = 0;
  d.qx = sx; d.qy = sy; d.qz = sz; d.qw = sw; d.haveQ = 1;
  // This step's turn about the vertical (as accumFeat sums it), for the chain.
  const dv = 2 * (sx * sz - sw * sy) * dr + 2 * (sy * sz + sw * sx) * dp + (1 - 2 * (sx * sx + sy * sy)) * dy;
  // The twist: this step's turn about the body axis nearest the flight path,
  // the nose (roll) or the up axis (yaw); slower than TWIST_SPD, the one of
  // the two turning faster.
  let twYaw;
  if (Math.hypot(vx, vy, vz) > TWIST_SPD) {
    const nd = (1 - 2 * (sy * sy + sz * sz)) * vx + 2 * (sx * sy + sw * sz) * vy + 2 * (sx * sz - sw * sy) * vz;
    const ud = 2 * (sx * sz + sw * sy) * vx + 2 * (sy * sz - sw * sx) * vy + (1 - 2 * (sx * sx + sy * sy)) * vz;
    twYaw = Math.abs(ud) > Math.abs(nd);
  } else twYaw = Math.abs(dy) > Math.abs(dr);
  const dtw = twYaw ? dy : dr;
  // No jump guard: the page steps the detector every 4 ms of sim time, so a
  // step turns at most a few degrees, and every respawn resets the detector
  // (sim.html placeQuadAt, resetQuad); a portal keeps the attitude.

  const alt = sample.alt != null ? sample.alt : wy / ws;
  const speed = sample.speed != null ? sample.speed : Math.hypot(vx, vy, vz);
  const upZ = upZParts(sx, sy);
  const head = headingParts(sx, sy, sz, sw);
  const armed = !!sample.armed;
  const contact = (sample.clearance != null ? sample.clearance : 1) <= 0.08;
  const thr = sample.throttle || 0;
  const rate = Math.hypot(ox, oy, oz);
  // Acro: a trick is touched when the core says so, and only then: a wall
  // hit far above the floor is a touch, and within 0.08 m of what is under it
  // and clear of it is not. (A core with no contact flags: the clearance, as on Angle.)
  // Nor does every hit last to a sample: a quad whose velocity jumps by SLAM from one to
  // the next was stopped, or thrown back, by something.
  // (Not when it has jumped there: a portal.)
  const slam = d.acro && sample.contactFlags != null && Math.hypot(wx - d.px, wy - d.py, wz - d.pz) <= 2 * ws && Math.hypot(vx - d.vel0[0], vy - d.vel0[1], vz - d.vel0[2]) >= SLAM * Math.max(1, step / 0.004);
  d.vel0[0] = vx; d.vel0[1] = vy; d.vel0[2] = vz;
  const touch = slam || (d.acro && sample.contactFlags != null ? (sample.contactFlags & 7) !== 0 : contact);
  if (d.acro && d.lockout > 0) {
    if (rate < RATE_END) d.lockQuiet = 1;
    if (d.lockQuiet && d.lockout <= LOCKOUT_S - LOCKOUT_ACRO_S + 1e-9) d.lockout = 0;
  }

  if (contact) { d.airT = 0; } else { d.airT += step; if (d.airT > 0.25) d.wasAir = 1; }

  scanClearance(wx, wy, wz, sample.colliders, d.clr);
  d.cols = sample.colliders || null;
  d.ws = ws;
  if (!d.gHave) { d.gx = wx; d.gy = wy; d.gz = wz; d.gHave = 1; }

  // The Cradle: the posts, and this step's passes round them (cradleStep),
  // on the sim-core frame (m: x forward, y left, z up; wx = -y, wz = -x).
  // Looked at before any segment ends on this step: its second pass closes
  // an open segment as the Cradle.
  let cradle = 0;
  {
    const g = d.cg;
    cradlePosts(g, sample.colliders || null, ws);
    const I = g.inp;
    const px = -wz / ws, py = -wx / ws, pz = wy / ws;
    // A jump (a respawn the page did not reset the detector for): start over.
    if (g.have && Math.hypot(px - g.px, py - g.py, pz - g.pz) > 2) cradleReset(g, 'jump');
    I.fresh = g.have ? 0 : 1;
    I.t = d.clock; I.x = px; I.y = py; I.z = pz;
    if (sample.vx != null && sample.vy != null) { I.vx = sample.vx; I.vy = sample.vy; I.vz = sample.vz || 0; }
    else if (g.have) { I.vx = (px - g.px) / step; I.vy = (py - g.py) / step; I.vz = (pz - g.pz) / step; }
    else { I.vx = 0; I.vy = 0; I.vz = 0; }
    I.fx = 1 - 2 * (sy * sy + sz * sz); I.fy = 2 * (sx * sy + sw * sz); I.fz = 2 * (sx * sz - sw * sy);
    I.upZ = upZ;
    // Contact: the floor under the quad, or any box within hitM (a clip).
    I.contact = touch || d.clr.near / ws <= CRADLE.hitM ? 1 : 0;
    I.yr = dv;
    g.px = px; g.py = py; g.pz = pz; g.have = 1;
    if (armed) cradle = cradleStep(g);
    else { cradleReset(g, 'disarm'); d.held = null; d.more.length = 0; }
  }
  // The loop gate: the boxes, and this step on them (loopStep), on the same
  // frame and inputs as the Cradle's, with the body's up axis, this step's
  // turns and the camera (the page's tilt, vertical FOV and aspect). Its
  // call closes an open segment as the Barani, Powerloop, Maverick or (Acro) Matty.
  let loopCall = 0;
  {
    const g = d.lg, C = d.cg.inp;
    g.acro = d.acro;
    loopBoxes(g, sample.colliders || null, ws);
    const I = g.inp;
    if (g.have && Math.hypot(C.x - g.px, C.y - g.py, C.z - g.pz) > 2) loopReset(g, 'jump');
    I.fresh = g.have ? 0 : 1;
    I.t = C.t; I.x = C.x; I.y = C.y; I.z = C.z; I.vx = C.vx; I.vy = C.vy; I.vz = C.vz;
    I.fx = C.fx; I.fy = C.fy; I.fz = C.fz;
    I.ux = 2 * (sx * sz + sw * sy); I.uy = 2 * (sy * sz - sw * sx); I.uz = upZ;
    I.dp = dp; I.dr = dr; I.dy = dy;
    I.slam = slam;
    I.contact = slam ? 1 : sample.contactFlags != null ? ((sample.contactFlags & 3) ? 1 : 0) : C.contact;
    I.tumble = d.tumble;
    I.camDeg = sample.camDeg != null ? sample.camDeg : 30;
    I.vfov = sample.vfov > 0 ? sample.vfov : 90;
    I.aspect = sample.aspect > 0 ? sample.aspect : 16 / 9;
    g.px = C.x; g.py = C.y; g.pz = C.z; g.have = 1;
    g.mt.held = d.held && d.held.kin ? Math.min(d.held.end, d.held.at) : -Infinity;
    if (armed) loopCall = loopStep(g);
    else loopReset(g, 'disarm');
  }
  let loopUsed = 0;

  if (!armed || !d.acro) d.spin = null; else spinStep(d, dv, Math.hypot(dr, dp, dy), step, upZ);
  let hit = null;
  d.piece = null;
  let before = '';
  // The altitude ring: this step's, at the clock before it advances.
  d.altT[d.altI] = d.clock; d.altA[d.altI] = alt;
  d.altI = (d.altI + 1) % ALT_RING;
  if (d.altN < ALT_RING) d.altN += 1;
  const rotating = rate >= RATE_START;
  const diving = thr < 0.18 && rate < 1.55 && vz < -3.8;
  // Acro: the spin a hit sets off is no trick. After one mid-trick none begins
  // until the quad has steadied: as at a maneuver's end, or right side up and
  // turning no faster than a turn is flown (TUMBLE). At rest on something is steady too.
  if (d.tumble) {
    d.tumbleQuiet = rate < (upZ > TUMBLE.up ? TUMBLE.rate : RATE_END) ? d.tumbleQuiet + step : 0;
    if (d.tumbleQuiet >= (upZ < -0.22 ? SETTLE_INV_S : SETTLE_S) || !armed || !d.acro) d.tumble = 0;
  }
  const struck = d.acro && d.live && touch && (slam || sample.contactFlags == null || (sample.contactFlags & 3) !== 0);
  if (struck || slam) { d.tumble = 1; d.tumbleQuiet = 0; }
  if (armed && !contact && rotating && !d.live && !d.tumble && d.lockout <= 0 && !diving && !cradle) {
    beginFeat(d, alt, wx, wz, head, speed, thr, upZ, vx, vy, vz);
    chainBegin(d, d.feat, head);
  }
  if (d.acro) redoRow(d, sample, loopCall, { dr, dp, dy, dv, dtw, step, alt, wx, wz, head, speed, upZ, thr, vx, vy, vz, rate, ok: armed && !contact && !d.tumble && !diving });
  if (d.live || d.chainOn) chainPush(d, dr, dp, dv, dy, dtw, step, alt, wx, wz, upZ, vx, vy, vz, head);
  if (!d.live && d.chainOn) {
    d.chainGap += step;
    if (d.chainGap >= MERGE_GAP_S || !armed || touch) d.chainOn = 0;
  }
  if (d.live) {
    if (touch) d.feat.bump = 1;
    accumFeat(d, sample, dr, dp, dy, step, alt, wx, wz, head, speed, upZ, thr, vx, vy, vz, dtw);
    recPush(
      d, d.feat.dur, ox, oy, oz, sx, sy, sz, sw,
      sample.sr || 0, sample.sp || 0, sample.sy || 0, thr,
    );
    if (rate < RATE_END) d.quiet += step;
    else {
      if (d.quiet > 0.14 && d.feat.dur > 0.28) d.feat.seg = 1;
      d.quiet = 0;
    }
    const quietNeed = upZ < -0.22 ? SETTLE_INV_S : SETTLE_S;
    const timedOut = d.feat.dur >= MANEUVER_MAX_S
      && (d.feat.dur >= MANEUVER_SUSTAIN_S || !sustained(d));
    const settled = d.quiet >= quietNeed && d.feat.dur >= 0.22;
    // A flip or a roll flown straight into a Matty or a Side Loop is a trick of its own,
    // called on the step before it (the loop's call put back for the next).
    if (loopCall && !cradle && d.acro && OWN_START[d.lg.last.result] && d.clock - d.feat.dur < d.lg.last.t2 + 1e-6) {
      const n = d.more.length, after = n ? d.more[n - 1].end - 0.02 : -Infinity;
      const J = joined(d, d.lg.last.t1 + SETTLE_S).filter((x) => doneBefore(x, d.lg.last) && x.from >= after);
      if (J.length) { d.more = d.more.concat(J); d.paidTo = J[J.length - 1].at; }
    }
    if (loopCall && !cradle && d.acro) before = waitsBefore(d, d.lg.last);
    if (cradle) hit = finishCradle(d);
    else if (before) hit = callBefore(d, before);
    else if (loopCall) { hit = finishLoop(d); loopUsed = 1; }
    else if (settled || timedOut || ((touch || d.cut) && d.feat.dur > 0.2)) {
      const wait = d.more.length;
      hit = finishManeuver(d);
      // Joined tricks flown earlier still wait: this segment's queue behind them.
      if (wait && (d.piece || hit === 'flip' || hit === 'roll')) {
        d.more.splice(wait, 0, d.piece || {
          id: hit, dir: d.lastDir, from: d.clock - Math.max(d.lastFeat.dur, d.lastMerge ? d.lastMerge.t : 0), at: d.clock, end: d.lastEnd,
          bump: d.lastBump, why: d.lastWhy,
        });
        d.piece = null; d.hitAt = -1; hit = null;
      }
    }
    // Acro: a hit ends the trick under way, however short, and what came
    // before the hit is no part of a trick after it.
    // (A loop's call on this very step: the trick after the loop is named on the next.)
    const late = struck && d.live && !d.cut && (loopUsed || before) && d.feat.dur > 0.2;
    if ((struck || d.cut) && !late) {
      if (d.live) { resetFeat(d.feat); d.live = 0; d.quiet = 0; }
      d.chainOn = 0;
    }
    d.cut = late ? 1 : 0;
  }
  else if (loopCall && !cradle && d.acro) {
    before = waitsBefore(d, d.lg.last);
    if (before) hit = callBefore(d, before);
  }
  if (cradle && !hit) hit = finishCradle(d);
  else if (loopCall && !hit && !before) { hit = finishLoop(d); loopUsed = 1; }
  if (!hit && d.more.length) hit = nextJoined(d);
  // Both on one step: the loop's call waits for the next.
  if (loopCall && !loopUsed) loopUnpop(d.lg);
  // A trick finished while a Cradle or a loop is half flown waits for it
  // (cradleHolds, loopHolds): the call replaces it (finishCradle,
  // finishLoop), or it is called once neither is half flown. One at a
  // time; a disarm drops it.
  // Acro: a loop not over its object yet, and flown away from, holds it
  // HOLD_ACRO_S at the most, and is then given up (what it turned is being paid as the held trick).
  if (d.acro && d.held && d.clock - d.held.at >= HOLD_ACRO_S && loopHalf(d.lg) && !d.lg.over
    && Math.hypot(d.lg.inp.x - d.lg.x1, d.lg.inp.y - d.lg.y1) > HOLD_AWAY_M) loopDrop(d.lg, 'waited ' + HOLD_ACRO_S + ' s');
  // Acro: a finished Front Flip over an object waits while it can still be a Matty,
  // and any trick while its turning can still be one of the Matty's kin.
  const pass = hit ? mayPass(d, { id: hit, dir: d.lastDir, end: d.piece ? d.piece.at : d.lastEnd }) : !!d.held && mayPass(d, d.held);
  // And a finished Roll half round an object while it can still be a Side Loop.
  const side = d.acro && (hit ? hit === 'roll' : !!d.held && d.held.id === 'roll') && (sideMay(d.lg) || mavvyMay(d.lg));
  // What waits only for a pass is called before a trick flown after it.
  const kept = d.acro && !!hit && !pass && !!d.held && !d.held.weak && !loopUsed && mayPass(d, d.held) && !(d.held.id === 'flip' && d.held.dir > 0 && d.lg.mt.wait > 0) && !loopHolds(d.lg) && !cradleHolds(d.cg);
  const holding = weakWaits(d) || cradleHolds(d.cg) || loopHolds(d.lg) || pass || side;
  // Held for a Power Matty or a Double Dutch and nothing else: called as soon as it can be none.
  const kin = pass && d.lg.mt.keep < Infinity && LONG_WAYS[d.lg.mt.keepW.id] === 1, sole = kin && !(d.lg.mt.wait > 0) && !weakWaits(d) && !cradleHolds(d.cg) && !loopHolds(d.lg) && !side;
  if (!hit && d.held && sole) d.held.solo = 1;
  const from = d.piece ? d.piece.from : d.clock - Math.max(d.lastFeat.dur, d.lastMerge ? d.lastMerge.t : 0);
  // Acro: a Roll or a Yaw Spin begun after a Powerloop's pass back under is no
  // loop's turning, not the next one's either: called at once.
  // Nor is a joined trick done before the loop's pass under.
  const free = before || (d.piece && !side && !d.lg.way && d.lg.on && !d.lg.pend && !d.lg.queue.length && d.piece.at <= d.lg.t1 && !pass && !cradleHolds(d.cg))
    || d.acro && (hit === 'roll' || hit === 'yawspin') && !side && !pass && d.lg.pend && from >= d.lg.pend.tU2 - 1e-6 && !cradleHolds(d.cg);
  // One held for a Side Loop that came to nothing goes the same way.
  const past = d.acro && !hit && d.held && (d.held.id === 'roll' || d.held.id === 'yawspin') && !side && d.lg.pend
    && d.held.from >= d.lg.pend.tU2 - 1e-6 && !cradleHolds(d.cg);
  // Acro: what is held from before a Powerloop's pass back under is that loop's
  // turning, and goes with its call. A trick after it takes its place (it may
  // be the next loop's turning).
  const next = d.acro && d.held && d.lg.pend && d.held.from < d.lg.pend.tU2 - 1e-6;
  // Acro: a trick that may still be a Matty or its kin waits behind no other trick:
  // the one held is called now, and the flip is held.
  const mayMatty = !!hit && pass;
  // A weak Immelmann that waited is called before what came after it.
  const weakFirst = !!hit && !!d.held && !!d.held.weak;
  if (hit && hit !== 'cradle' && !loopUsed && (((!d.held || next || mayMatty) && holding) || (kept && from >= d.held.end - SETTLE_S) || weakFirst) && !free) {
    const prior = weakFirst || ((mayMatty || kept) && !next) ? d.held : null;
    const held = {
      id: hit, why: d.lastWhy, dir: d.lastDir, loops: d.lastLoops, pole: d.lastPole, obj: d.lastObj, gapBack: d.lastGapBack,
      sloppy: d.lastSloppy, bump: d.lastBump, merge: d.lastMerge, cont: d.lastCont, spin: d.lastSpin, at: d.piece ? d.piece.at : d.clock,
      from, end: d.piece ? d.piece.at : d.lastEnd,
      kin, solo: sole,
    };
    d.held = prior;
    hit = prior ? releaseHeld(d) : null;
    d.held = held;
  } else if (!hit && d.held && (!holding || past || (d.held.solo && !pass && !d.lg.way))) hit = releaseHeld(d);
  // (No invert is made of what such a trick turned, nor of a Roll that waits for a loop begun as one of the Matty's kin was called.)
  d.lg.mt.solo = d.held && (d.held.solo || (side && d.held.id === 'roll' && keptOver(d.lg.mt))) ? Math.min(d.held.end, d.clock) : -Infinity;

  d.px = wx; d.py = wy; d.pz = wz;

  if (d.acro) d.diveOn = 0;   // the dive is Angle's
  else if (!hit && !d.live && armed && d.diveCd <= 0) {
    if (!d.diveOn && vz < DIVE_VZ && speed > 8 && alt > 4) {
      d.diveOn = 1; d.diveAlt = alt; d.diveDrop = 0;
    }
    if (d.diveOn) {
      if (alt < d.diveAlt) d.diveDrop = d.diveAlt - alt;
      if (d.diveDrop >= DIVE_DROP && (speed > 5.5 || vz < -4.5)) {
        d.diveOn = 0; d.diveCd = 3.2;
        hit = 'dive';
        d.lastId = 'dive';
        d.lastSloppy = 0; d.lastBump = 0;
        d.lastWhy = (BY_ID.dive ? BY_ID.dive.name : 'Dive')
          + '  Beginner  ' + (BY_ID.dive ? BY_ID.dive.points : 100)
          + '  drop=' + d.diveDrop.toFixed(1) + 'm  v=' + speed.toFixed(1);
      }
      if (vz > -2 || contact) d.diveOn = 0;
    }
  } else if (d.diveCd > 0) d.diveCd -= step;

  // Gap passes. Authored volumes first; the generic rule only away from
  // them. A gap is not a trick: nothing is returned or scored. gapHeld is
  // the step a pass resolves (out of a rotation, or after one ends): it
  // holds Proximity off for that step and starts the gap cooldown, as when
  // a gap scored, so every other trick fires where it did. (A land or a
  // disarm on that step is returned now; a scored gap used to hide it.)
  d.clock += step;
  const passed = authoredGapStep(d, sample.gaps, d.gx, d.gy, d.gz, wx, wy, wz);
  d.angPassed = passed;   // the Angle line's Thread (sim-angle-line.js)
  // The authored gaps passed lately, on the gate's clock (the step's).
  if (passed && d.gapPassI >= 0) {
    d.gapLog.push({ i: d.gapPassI, t: d.clock - step });
    if (d.gapLog.length > 8) d.gapLog.shift();
  }
  let inAuthored = 0;
  if (d.gapFace) for (let i = 0; i < d.gapFace.length; i++) if (d.gapFace[i] !== -1) { inAuthored = 1; break; }
  if (!inAuthored) inAuthored = nearAuthored(sample.gaps, wx, wy, wz, GAP_NEAR_M * ws);
  let gapHeld = 0;
  if (passed) {
    if (!hit && !d.live && armed) { gapHeld = 1; d.gapCd = 1.0; }
    else if (armed) { d.gapPend = passed.name || 'gap'; d.gapPendT = d.clock; }
  }
  if (!hit && !gapHeld && !d.live && d.gapPend && armed) {
    if (d.clock - d.gapPendT <= 1.0) { gapHeld = 1; d.gapCd = 1.0; }
    d.gapPend = '';
  }
  {
    // The way it moves in the scene, from the scene positions themselves.
    const svx = wx - d.gx, svz = wz - d.gz;
    const sideMax = GAP_SIDE_K * (sample.frameW > 0 ? sample.frameW : FRAME_W_M) * ws;
    const k = !d.live && armed && !inAuthored ? genericGapKind(d.clr, svx, svz, sideMax) : 0;
    if (inAuthored && d.gapOn) {
      // An authored gap took over: its pass counts, not the generic one.
      d.gapOn = 0;
    } else if (k) {
      const along = k === 1 ? wz : wx;
      const vAl = k === 1 ? svz : svx;
      if (!d.gapOn || d.gapKind !== k) {
        d.gapOn = 1; d.gapKind = k; d.gapS0 = along; d.gapAlong = along; d.gapSign = vAl < 0 ? -1 : 1;
      } else d.gapAlong = along;
    } else if (d.gapOn) {
      // Out of the opening: through, if it went on the same way and covered
      // the minimum depth between the walls; otherwise a skim.
      const along = d.gapKind === 1 ? wz : wx;
      const depth = (d.gapAlong - d.gapS0) * d.gapSign;
      const onward = (along - d.gapAlong) * d.gapSign > 0;
      const ok = depth >= GAP_MIN_DEPTH_M * ws && onward && !d.live;
      d.gapSeq++;
      d.gapNote = ok ? 'through an opening (' + (depth / ws).toFixed(2) + ' m between walls)'
        : 'skimmed an opening (' + (depth / ws).toFixed(2) + ' m' + (onward ? '' : ', turned back') + ')';
      if (ok && !hit && !gapHeld && d.gapCd <= 0) { gapHeld = 1; d.gapCd = 1.0; }
      d.gapOn = 0;
    }
    if (d.gapCd > 0) d.gapCd -= step;
  }
  d.gx = wx; d.gy = wy; d.gz = wz;

  if (!hit && !gapHeld && !d.live && !d.tumble && armed && d.proxCd <= 0 && !d.gapOn && !inAuthored) {
    const nearM = d.clr.near / ws;
    const close = nearM < PROX_M && speed > PROX_SPD && !contact && (sample.clearance == null || sample.clearance > 0.12);
    if (close) {
      d.proxT += step;
      if (d.proxT > 0.16) {
        hit = 'prox';
        d.proxCd = 2.4;
        d.proxT = 0;
        d.lastId = 'prox';
        d.lastSloppy = 0; d.lastBump = 0;
        d.lastProxFace = proxFace(sample.colliders, d.clr.nearI, wx, wy, wz, ws);
        d.lastWhy = (BY_ID.prox ? BY_ID.prox.name : 'Proximity')
          + '  Beginner  ' + (BY_ID.prox ? BY_ID.prox.points : 150)
          + '  ' + nearM.toFixed(2) + 'm @' + speed.toFixed(1);
      }
    } else d.proxT = 0;
  } else if (d.proxCd > 0) d.proxCd -= step;

  let end = null;
  if (d.wasAir && contact && speed < 0.85 && upZ > 0.65 && thr < 0.2) {
    d.landT += step;
    if (d.landT > 0.28) { end = 'land'; d.wasAir = 0; d.landT = 0; }
  } else d.landT = 0;
  if (d.armedPrev && !armed) end = end || 'disarm';
  d.armedPrev = armed ? 1 : 0;

  if (hit) {
    d.callAt = d.hitAt >= 0 ? d.hitAt : d.clock;
    // What a call paid for is no part of a Matty after it.
    if (hit !== 'dive' && hit !== 'prox') {
      d.lg.mt.base = Math.max(d.lg.mt.base, d.acro && (hit === 'flip' || hit === 'roll') && d.hitEnd >= 0 ? Math.min(d.hitEnd, d.callAt) : d.callAt);
      // Nor of a Side Loop: the roll it paid. A Flip or a Yaw Spin pays none.
      const u = d.lg.mt.side, till = hit === 'roll' ? (d.hitEnd >= 0 ? d.hitEnd : d.callAt) - SIDE_LEND_S : d.callAt - SETTLE_S - 0.02;
      if (hit !== 'flip' && hit !== 'yawspin') for (let j = u.length - 1; j >= 0; j--) if (u[j].t < till) u.splice(j, 1);
    }
    return hit;
  }
  return end;
}

// A call waiting: a Powerloop for its next loop, a call not yet due (a
// Maverick's wait), a trick held for a loop or a Cradle half flown.
export function pendingCalls(d) {
  return !!(d && (d.held || d.more.length || (d.lg && (d.lg.pend || (d.lg.way && d.lg.way.sl) || (d.lg.rew && d.lg.rew.f.hold >= SEG.holdS) || d.lg.queue.length > 0))));
}

// The run's time is up: a Powerloop waiting for its next loop is called now
// (its loops so far), and a call not yet due is due now. Returns the cut:
// the clock now; a call whose trick was flown after it scores nothing.
export function flushCalls(d) {
  const g = d.lg;
  if (g) {
    if (g.pend) loopFlush(g, { t: d.clock });
    if (g.rew) rewindEnd(g, g.inp);
    if (g.way && g.way.sl) { const sl = g.way.sl; g.way = null; sidePay(g, g.inp, sl); }
    for (const q of g.queue) if (q.due > d.clock) q.due = d.clock;
  }
  return d.clock;
}

const HUD_CSS = '#trickHud{position:fixed;left:50%;top:20%;transform:translateX(-50%);z-index:14;pointer-events:none;text-align:center;display:none;font-family:Inter,system-ui,sans-serif;'
  + 'width:max-content;max-width:calc(100vw - 16px)}'
  + '#trickHud.on{display:block}'
  + '#trickPop{font-size:26px;font-weight:700;letter-spacing:.18em;color:#ff2bd6;text-transform:uppercase;'
  + 'text-shadow:0 0 16px rgba(255,43,214,.5),0 1px 8px rgba(0,0,0,.8);opacity:0;transform:scale(.94);'
  + 'transition:opacity 90ms linear,transform 140ms ease-out}'
  // In at full strength at once, with its multiplier (#trickMul has no fade):
  // only the scale moves. The fade is for going out.
  + '#trickPop.show{opacity:1;transform:scale(1);transition:transform 140ms ease-out}'
  + '#trickMul{font-family:\'JetBrains Mono\',ui-monospace,monospace;font-size:18px;font-weight:600;color:#00f0ff;'
  + 'text-shadow:0 0 12px rgba(0,240,255,.4),0 1px 6px rgba(0,0,0,.75);margin-top:4px;opacity:0}'
  + '#trickMul.show{opacity:1}'
  + '#trickBar{width:132px;height:3px;margin:8px auto 0;background:rgba(255,255,255,.1);border-radius:2px;overflow:hidden;opacity:0}'
  + '#trickBar.show{opacity:1}'
  + '#trickBar>i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff2bd6,#00f0ff);transform-origin:left center;transform:scaleX(0);will-change:transform}'
  + '#trickScore{position:fixed;top:36px;left:50%;transform:translateX(-50%);z-index:14;pointer-events:none;'
  + 'font-family:\'JetBrains Mono\',ui-monospace,monospace;font-size:12px;letter-spacing:.12em;color:#00f0ff;'
  + 'text-shadow:0 0 10px rgba(0,240,255,.35),0 1px 6px rgba(0,0,0,.8);display:none}'
  + '#trickScore.on{display:block}'
  + '#trickScore.wait{background:#ffb020;color:#140a00;font-size:18px;font-weight:700;letter-spacing:.06em;'
  + 'line-height:26px;padding:2px 14px;border-radius:6px;text-shadow:none;width:max-content;max-width:calc(100vw - 16px)}'
  + '#trickDbg{position:fixed;left:8px;top:92px;z-index:16;pointer-events:none;display:none;margin:0;'
  + 'font-family:\'JetBrains Mono\',ui-monospace,monospace;font-size:11px;line-height:1.45;letter-spacing:.02em;'
  + 'color:#00f0ff;background:rgba(8,6,18,.78);border:1px solid rgba(0,240,255,.28);padding:8px 10px;max-width:420px;'
  + 'text-shadow:0 1px 6px rgba(0,0,0,.8)}'
  + '#trickDbg.on{display:block}'
  + '#trickDbgText{margin:0;white-space:pre}'
  + '#trickDbgCopy{pointer-events:auto;margin-top:8px;display:none;font-family:inherit;font-size:11px;'
  + 'letter-spacing:.08em;text-transform:uppercase;color:#080612;background:#00f0ff;border:0;padding:5px 10px;cursor:pointer}'
  + '#trickDbgCopy.on{display:inline-block}'
  + '#trickDbgCopy.flash{background:#ff2bd6;color:#fff}'
  + 'body.menu-open #trickHud,body.menu-open #trickScore,body.builder-on #trickHud,body.builder-on #trickScore,'
  + 'body:has(#panel.open) #trickHud,body:has(#panel.open) #trickScore{opacity:0}'
  + 'body.menu-open #trickDbg,body.builder-on #trickDbg,body:has(#panel.open) #trickDbg{opacity:.35}';

function ensureHud(doc) {
  if (!doc || !doc.body) return null;
  let style = doc.getElementById('trickHudStyle');
  if (!style) {
    style = doc.createElement('style');
    style.id = 'trickHudStyle';
    style.textContent = HUD_CSS;
    doc.head.appendChild(style);
  } else if (style.textContent !== HUD_CSS) {
    style.textContent = HUD_CSS;
  }
  let hud = doc.getElementById('trickHud');
  if (!hud) {
    hud = doc.createElement('div');
    hud.id = 'trickHud';
    hud.innerHTML = '<div id="trickPop"></div><div id="trickMul"></div><div id="trickBar"><i></i></div>';
    doc.body.appendChild(hud);
  }
  let score = doc.getElementById('trickScore');
  if (!score) {
    score = doc.createElement('div');
    score.id = 'trickScore';
    doc.body.appendChild(score);
  }
  let dbg = doc.getElementById('trickDbg');
  if (dbg && dbg.tagName === 'PRE') {
    dbg.parentNode.removeChild(dbg);
    dbg = null;
  }
  if (!dbg) {
    dbg = doc.createElement('div');
    dbg.id = 'trickDbg';
    dbg.innerHTML = '<pre id="trickDbgText"></pre><button type="button" id="trickDbgCopy">Copy last trace</button>';
    doc.body.appendChild(dbg);
  }
  return {
    hud,
    pop: doc.getElementById('trickPop'),
    mul: doc.getElementById('trickMul'),
    bar: hud.querySelector('#trickBar'),
    fill: hud.querySelector('#trickBar>i'),
    score,
    dbg,
    dbgText: doc.getElementById('trickDbgText') || dbg,
    dbgCopy: doc.getElementById('trickDbgCopy'),
  };
}

function deg(r) { return Math.round((r || 0) * 180 / PI); }

export function createTricks(opts) {
  const o = opts || {};
  const doc = o.document || (typeof document !== 'undefined' ? document : null);
  const storage = o.storage || null;
  // How it looks and sounds (sim-trick-feel.js, from the page): told what is
  // called, paid and banked, and never asked. None: this file's own plain pop.
  const feel = o.feel || null;
  const nowFn = o.now || function () {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() * 0.001 : Date.now() * 0.001;
  };

  const store = loadStore(storage);
  if (o.debug === true) store.debug = true;
  const det = makeDetector();
  const combo = makeCombo();
  let hudEls = null;
  let copyBound = 0;
  let active = false;
  let mapId = 'city';
  let indoor = mapIsIndoor(mapId);
  let session = 0;
  let streak = 1;
  const sessionCount = Object.create(null);
  let sessionLast = '';
  let sessionB2b = 0;
  // Proximity's surfaces paid since the counts were last cleared.
  const proxFaces = Object.create(null);
  // The sim clock (s): the steps' dt summed. The combo window runs on it, so
  // a pause, the menu or a slow frame cannot end a combo.
  let simT = 0;
  // When the last of several joined tricks was called (simT).
  let joinedAt = -1;
  // The run (RUN_S from takeoff; the page starts it): 'idle', 'running' or
  // 'done'. Its score is what it banked; the result is kept until the next.
  const run = { state: 'idle', t: 0, score: 0, key: '', end: '', result: null, cut: -1 };
  // Tests only (_pend): a call waiting, as pendingCalls would see one.
  let testPend = false;
  // A Half Matty whose push is not over yet waits too, an Inverted Uh-uh (stillS), and a pass (WAY.stillS).
  function waiting() { return testPend || pendingCalls(det) || !!det.lg.mt.half || !!det.lg.mt.uh || !!det.lg.way; }
  // The page that runs them (o.runs) shows the run on the HUD's score line in
  // place of the session's: the clock and its score, then LAND TO GO AGAIN,
  // then between runs the board's best and the next medal (runInfo, from the
  // page: the board key, the medal key, the map and the mode).
  const runHud = o.runs === true;
  const runInfo = { key: '', medal: '', map: '', mode: 'angle' };
  let popName = '';
  let popUntil = 0;
  // The Angle line's pops (pushPop), first in, first out: a pop that lands
  // while one shows, or while one waits, waits behind them, and each shows
  // POP_S, or POP_QUEUED_S while another waits behind it. Its flow (the row's
  // multiplier) shows on #trickMul. popAng: the pop showing is an Angle pop.
  const popQ = [];
  let popStart = 0;
  let popFlow = 0;
  let popFlowUntil = -1;
  let popAng = false;
  // x, on an Acro run: what the call paid ({ pts, step, up, again, late }; the
  // names never carry it). cuts: the flow's resets when it was called.
  const cutsNow = () => (feel && angleRun() ? aline.flow(simT).cuts : 0);
  const tellPop = (name, t, x, flow, cuts) => { if (feel) feel.pop(name, t, x, flow, cuts, !!namesOnly); };
  function pushPop(name, t, flow, ang, x) {
    const a = ang !== false;
    if (t < popUntil || popQ.length) {
      popQ.push({ name, flow: flow || 0, ang: a, x, cuts: cutsNow() });
      const cut = Math.min(popUntil, Math.max(t, popStart + POP_QUEUED_S));
      if (popFlowUntil === popUntil) popFlowUntil = cut;
      popUntil = cut;
      return;
    }
    popName = name; popStart = t; popUntil = t + POP_S;
    popFlow = flow || 0; popFlowUntil = popUntil; popAng = a;
    tellPop(name, t, x, popFlow, cutsNow());
  }
  function advancePop(t) {
    while (popQ.length && t >= popUntil) {
      const n = popQ.shift();
      popName = n.name; popStart = t; popUntil = t + (popQ.length ? POP_QUEUED_S : POP_S);
      popFlow = n.flow; popFlowUntil = popUntil; popAng = n.ang;
      tellPop(n.name, t, n.x, n.flow, n.cuts);
    }
  }
  // An old-format pop (Acro, or a trick called outside a run): it takes the
  // one slot at once, as it always has, unless an Angle pop shows or waits;
  // then it waits behind them (none is cut off).
  function oldPop(name, t, x) {
    if (popQ.length || (popAng && t < popUntil)) { pushPop(name, t, 0, false, x); return; }
    popName = name; popStart = t; popUntil = t + POP_S;
    popFlow = 0; popFlowUntil = -1; popAng = false;
    tellPop(name, t, x, 0, 0);
  }
  // The pops still waiting are dropped (a run begun or voided); the one
  // showing finishes.
  function clearPops() {
    popQ.length = 0;
    popFlow = 0; popFlowUntil = -1;
  }
  // The tricks the run paid, for its result (topTricks). spin: the one it was
  // paid for (spinUp), so a better name takes its place.
  let tally = [];
  function notePaid(name, pts, spin) {
    if (run.state !== 'running' || !(pts > 0)) return;
    const was = spin ? tally.find((k) => k.spin === spin) : null;
    if (was) { was.name = name; was.pts += pts; } else tally.push({ name, pts, spin: spin || 0 });
  }
  // The Angle line (sim-angle-line.js) on a run begun on an Angle board on the
  // bf core (run.angle), until the run ends (a mode switch voids it). o.angle, from the page: the
  // Playground's perches, each map's start, the map box lists for UNDER_NEVER.
  const ao = o.angle || {};
  const angleRun = () => run.state === 'running' && run.angle === true;
  const angleBoard = () => angleRun() && !(run.cut >= 0);
  const aline = createAngleLine({
    perches: ao.perches || null,
    start: ao.start || null,
    proxFace,
    nearAuthored,
    underNever: (m) => underNeverBoxes(m, ao.underNever),
    onPay: (pts, kind, row) => {
      session += pts;
      if (run.state === 'running') run.score += pts;
      notePaid(angleRowName(row), pts);
      pushPop(angleRowPop(row), nowFn(), row.mul);
    },
    // A repeat, or past a cap: called for no points (ruled 2026-12-17: no silent refusals).
    onAgain: (row) => pushPop(angleAgainPop(row), nowFn(), 0),
  });
  // Free flight in Angle on the bf core (setAngleFlight, from the page): the
  // same elements are called, by name and for no points, so a pilot with no run
  // live sees what they flew. A ledger of its own: the run's is never touched.
  let angleFlight = false;
  let freeWas = false;
  const angleFree = () => angleFlight && active && run.state !== 'running';
  const freeLine = createAngleLine({
    free: true,
    perches: ao.perches || null,
    start: ao.start || null,
    proxFace,
    nearAuthored,
    underNever: (m) => underNeverBoxes(m, ao.underNever),
    onPay: (pts, kind, row) => pushPop(angleRowName(row), nowFn(), 0),
    onAgain: (row) => pushPop(angleRowName(row), nowFn(), 0),
  });
  // The Acro line (sim-angle-line.js o.acro): on a run begun on an Acro board,
  // the slide alone (SLIDE DISARM, SLIDE RIDE), flat into the run score; in
  // free flight (Angle not flown) the same calls, by name, for no points.
  // Angle's trick rules (det.acro 0): a run on an Angle board, on either
  // core, until the page is ready for the next, and an Angle flight outside one.
  // The mode flown outside a run (setAngleMode, from the page): Angle on the js
  // core has no Angle line, but its tricks keep Angle's rules all the same.
  let angleMode = null;
  const angleRules = () => (run.state !== 'idle' ? boardMode(run.key) === 'angle' : angleMode == null ? angleFlight : angleMode);
  const acroRun = () => run.state === 'running' && boardMode(run.key) !== 'angle';
  const acroBoard = () => acroRun() && !(run.cut >= 0);
  const acroLine = createAngleLine({
    acro: true,
    perchOn: false,
    onPay: (pts, kind, row) => {
      session += pts;
      if (run.state === 'running') run.score += pts;
      notePaid(angleRowName(row), pts);
      pushPop(angleRowPop(row), nowFn(), 0);
    },
    onAgain: (row) => pushPop(angleAgainPop(row), nowFn(), 0),
  });
  // Acro flown (setAcroFlight, from the page: not coached, not 3D, the mode actually flown); a caller that
  // never says reads it as Angle not flown.
  let acroFlight = null;
  let acroFreeWas = false;
  const acroFree = () => (acroFlight == null ? !angleFlight : acroFlight) && active && run.state !== 'running';
  const acroFreeLine = createAngleLine({
    acro: true,
    free: true,
    perchOn: false,
    onPay: (pts, kind, row) => pushPop(angleRowName(row), nowFn(), 0),
    onAgain: (row) => pushPop(angleRowName(row), nowFn(), 0),
  });
  // Free Fly (setNamesOnly, from the page: 'acro' or 'angle', the mode flown; ''
  // out of it): held where a finished run leaves it, so every trick is called by
  // name and scores nothing, no run begins and no best is kept. No score line.
  let namesOnly = '';
  function setNamesOnly(mode) {
    const next = mode ? String(mode) : '';
    if (!next && !namesOnly) return;
    if (next && !namesOnly) { voidRun('free'); bank('free'); bankFlashUntil = 0; }
    namesOnly = next;
    run.state = next ? 'done' : 'idle';
    run.score = 0;
    run.key = next === 'angle' ? '....angle' : ''; // the mode's trick rules (angleRules); no board
  }
  // Armed with no run live, what starts one (setNoRun, from the page): the
  // run's line says it until it is done.
  let noRun = '';
  let lastScoreCls = '';
  let scoreShown = '';
  let lastHudOn = -1;
  let lastDbgOn = -1;
  let bankFlashUntil = 0;

  function hudWanted() {
    return !!(store.hud && active);
  }

  function fallbackCopy(text) {
    try {
      if (!doc) return false;
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand && doc.execCommand('copy');
      doc.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function copyLastTrace() {
    const text = det.recJson || '';
    if (!text) return false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
        return true;
      }
    } catch (e) { /* fall through */ }
    return fallbackCopy(text);
  }

  function bindCopy() {
    if (copyBound || !hudEls || !hudEls.dbgCopy) return;
    copyBound = 1;
    hudEls.dbgCopy.onclick = function (ev) {
      try {
        if (ev && ev.preventDefault) ev.preventDefault();
        const ok = copyLastTrace();
        if (ok && hudEls.dbgCopy) {
          hudEls.dbgCopy.className = 'on flash';
          hudEls.dbgCopy.textContent = 'Copied';
          setTimeout(function () {
            if (hudEls && hudEls.dbgCopy) {
              hudEls.dbgCopy.className = det.recJson ? 'on' : '';
              hudEls.dbgCopy.textContent = 'Copy last trace';
            }
          }, 900);
        }
      } catch (e) { /* ignore */ }
    };
  }

  function paintDebug(t) {
    if (!doc || !store.debug) {
      if (hudEls && hudEls.dbg && lastDbgOn !== 0) {
        hudEls.dbg.className = '';
        lastDbgOn = 0;
      }
      return;
    }
    if (!hudEls) hudEls = ensureHud(doc);
    if (!hudEls || !hudEls.dbg) return;
    bindCopy();
    if (lastDbgOn !== 1) {
      hudEls.dbg.className = 'on';
      lastDbgOn = 1;
    }
    if (t - det.dbgT < 0.12 && !det.lastWhy) return;
    det.dbgT = t;
    const f = det.live ? det.feat : det.lastFeat;
    const v = featView(f);
    const recN = det.recN || 0;
    const hasJson = !!(det.recJson);
    const line = (det.live ? 'LIVE' : 'IDLE')
      + '  P' + deg(f.pitch) + ' R' + deg(f.roll) + ' Y' + deg(f.yaw)
      + '\nfol ' + v.follow.toFixed(2) + '  ag ' + v.against.toFixed(2)
      + '  span ' + v.span.toFixed(1) + 'm  hd ' + deg(v.head) + '°'
      + '\ninv ' + v.inv.toFixed(2) + '  close ' + v.close.toFixed(2)
      + '  u' + v.under.toFixed(2) + ' o' + v.over.toFixed(2)
      + '  n ' + f.n + '  ' + f.dur.toFixed(2) + 's'
      + '\nrec ' + recN + (hasJson ? '  JSON ready' : '')
      + '\nlast  ' + (det.lastWhy || '—');
    if (line !== det.dbgLine) {
      det.dbgLine = line;
      if (hudEls.dbgText) hudEls.dbgText.textContent = line;
      else hudEls.dbg.textContent = line;
    }
    if (hudEls.dbgCopy) {
      hudEls.dbgCopy.className = hasJson ? 'on' : '';
    }
  }

  // The HUD's line while the page runs them (runHud), on the Warehouse on
  // Angle (80 / 375 / 450): '0:42 · 240' in a run; 'RUN 420 · LAND TO GO
  // AGAIN' after it; between runs 'BEST 420 · SILVER · GOLD AT 450' (or
  // 'BRONZE AT 80' before a first).
  function runLine() {
    if (namesOnly) return '';
    if (run.state === 'running') {
      return runClock(RUN_S - run.t) + ' · ' + formatScoreFull(run.score + (combo.live ? combo.points : 0));
    }
    if (run.state === 'done') return 'RUN ' + formatScoreFull(run.score) + ' · LAND TO GO AGAIN';
    if (noRun) return 'NO RUN · ' + noRun;
    const best = runBest(store, runInfo.key);
    const held = medalFor(store, runInfo.medal);
    const nx = nextMedal(runInfo.map, runInfo.mode, best, held);
    const parts = [];
    if (best > 0) parts.push('BEST ' + formatScoreFull(best));
    if (held > 0) parts.push(MEDAL_NAMES[held]);
    if (nx) parts.push(MEDAL_NAMES[nx.rank] + ' AT ' + formatScoreFull(nx.at));
    return parts.join(' · ');
  }

  // What the HUD shows, for o.feel: one object, reused.
  const seen = { t: 0, on: false, active: false, show: false, running: false, angle: false, free: false, n: 0, mul: 1, left: 0, flow: 1, flowLeft: 0, cuts: 0 };
  function hudNow(t, on) {
    seen.t = t; seen.on = on; seen.active = active; seen.show = t < popUntil;
    seen.running = run.state === 'running'; seen.free = !!namesOnly;
    seen.n = combo.live ? combo.n : 0; seen.mul = combo.mul;
    seen.left = combo.live ? Math.max(0, comboRemain(combo, simT) / COMBO_WINDOW_S) : 0;
    const w = angleRun() ? aline.flow(simT) : null;
    seen.angle = !!w;
    seen.flow = w ? w.mul : 1; seen.flowLeft = w ? w.left : 0; seen.cuts = w ? w.cuts : 0;
    return seen;
  }

  function paintHud(t) {
    if (!doc) return;
    if (!hudEls) hudEls = ensureHud(doc);
    if (!hudEls) return;
    const on = hudWanted();
    let drawn = false;
    if (feel) { feel.attach(hudEls); drawn = feel.paint(hudNow(t, on)); }
    // .ang while an Angle run flies (the page's portrait touch column sizes
    // every pop alike: sim.html placeTrickCol).
    const hudCls = on ? (angleRun() ? 'on ang' : 'on') : '';
    if (hudCls !== lastHudOn) {
      lastHudOn = hudCls;
      hudEls.hud.className = hudCls;
    }
    // .wait: no run live until the pilot lands, loud (the CSS) in the clock's place.
    const scoreCls = on && !namesOnly ? (runHud && (run.state === 'done' || (run.state === 'idle' && noRun)) ? 'on wait' : 'on') : '';
    if (scoreCls !== lastScoreCls) { lastScoreCls = scoreCls; hudEls.score.className = scoreCls; }
    if (on && !drawn) {
      const remain = comboRemain(combo, simT);
      const showPop = t < popUntil;
      if (hudEls.pop.textContent !== popName) hudEls.pop.textContent = popName;
      hudEls.pop.className = showPop ? 'show' : '';
      const flowOn = showPop && popFlow > 1 && popFlowUntil === popUntil;
      const mulTxt = combo.live ? ('×' + combo.mul.toFixed(1)) : flowOn ? ('FLOW ×' + popFlow.toFixed(1)) : (bankFlashUntil > t ? 'BANKED' : '');
      if (hudEls.mul.textContent !== mulTxt) hudEls.mul.textContent = mulTxt;
      hudEls.mul.className = mulTxt ? 'show' : '';
      hudEls.bar.className = combo.live ? 'show' : '';
      const frac = combo.live ? Math.min(1, remain / COMBO_WINDOW_S) : 0;
      if (hudEls.fill) hudEls.fill.style.transform = 'scaleX(' + (frac < 0 ? 0 : frac).toFixed(3) + ')';
    }
    if (on) {
      const line = runHud ? runLine()
        : formatScoreFull(session) + (combo.live ? ('  +' + formatScoreFull(combo.points)) : '');
      if (line !== scoreShown) {
        scoreShown = line;
        hudEls.score.textContent = line;
      }
    }
    paintDebug(t);
  }

  function bank(reason) {
    // Back to back halves a trick only inside one combo: a new combo starts
    // the count over.
    sessionLast = '';
    sessionB2b = 0;
    if (!combo.live || combo.points <= 0) {
      resetCombo(combo);
      return 0;
    }
    const pts = combo.points;
    if (feel && run.state === 'running') feel.bank(combo.n, pts, reason, nowFn());
    session += pts;
    if (run.state === 'running') run.score += pts;
    recordBest(store, mapId, pts, session);
    saveStore(store, storage);
    resetCombo(combo);
    bankFlashUntil = nowFn() + 0.9;
    return pts;
  }

  function clearSessionHits() {
    streak = 1;
    sessionLast = '';
    sessionB2b = 0;
    for (const k in sessionCount) delete sessionCount[k];
    for (const k in proxFaces) delete proxFaces[k];
    spinPay = null;
  }

  // Outside a run, once the page has started one (run.state 'done' until it
  // is ready again): a trick is called, but scores nothing. suffix: why
  // (' · SAME WALL', ' · NO OBJECT'). On an Angle run (a trick flown after
  // its time) it pops as the Angle line's do, NAME +0.
  // Acro: tricks called one step after another each show, the next behind it.
  // x: what a run paid for it (pushPop), none outside one.
  function trickPop(name, t, x) {
    const paidFor = run.state === 'running' ? x : null;
    if (simT - joinedAt < 0.1) pushPop(name, t, 0, false, paidFor); else oldPop(name, t, paidFor);
    if (!angleRules()) joinedAt = simT;
  }

  function callOnly(id, t, suffix) {
    if (angleRun()) { pushPop(angleOldPop(id, 0), t, 0); return 0; }
    trickPop(trickName(id, det.lastDir, id === 'powerloop' ? Math.max(1, det.lastLoops || 1) : 1) + (suffix || ''), t, { pts: 0, late: !suffix });
    return 0;
  }

  // One spin, one pay (Acro): a spin called again as a better trick (the detector's
  // lastSpin, its number) pays up to what that would have paid in the first one's place,
  // and is that trick from then on: in the counts, in the combo. The first call: spinPay.
  let spinPay = null;
  function spinUp(id, t, pole, inPts) {
    const w = spinPay, b2b = w.last === id ? w.b2b + 1 : 0, o = { ...w.o, b2b, prior: sessionCount[id] || 0, sloppy: w.o.sloppy || !!det.lastSloppy, bump: w.o.bump || !!det.lastBump, bonus: pole ? TRIPPY_POLE_MUL : 1, indoor: inPts };
    const got = Math.max(0, scoreTrick(id, o.prior, w.n, w.uniq, o) - w.got);
    let k = combo.live ? combo.n - 1 : -1;
    while (k >= 0 && combo.ids[k] !== w.id) k--;
    if (got > 0 && !combo.live) { combo.n = 1; combo.mul = 1; combo.unique = 1; combo.live = 1; k = 0; }
    if (k >= 0) { combo.ids[k] = id; combo.unique = uniqueCount(combo.ids, combo.n); }
    if (got > 0) { combo.points += got; combo.lastAt = simT; }
    if (sessionCount[w.id] > 0) sessionCount[w.id] -= 1;
    sessionCount[id] = o.prior + 1;
    if (sessionLast === w.id || !sessionLast) { sessionLast = id; sessionB2b = b2b; }
    if (got > 0) streak = nextStreak(streak, trickPoints(id, inPts, true) - trickPoints(w.id, inPts, true));
    if (det.lastBump) streak = Math.max(1, streak * 0.5);
    spinPay = { ...w, id, o, got: w.got + got };
    trickPop(trickName(id, det.lastDir, 1) + (pole ? ' · POLE' : ''), t, { pts: got, step: combo.n, up: got > 0, again: !(got > 0) });
    notePaid(trickName(id, det.lastDir, 1), got, w.no);
    recordBest(store, mapId, combo.points, session);
    saveStore(store, storage);
    if (det.lastSloppy || det.lastBump || b2b > 0) bank('exec');
    return got;
  }

  function award(id) {
    const t = nowFn();
    // R1: on an Angle run only ANGLE_OLD_PAY pays; every other old trick
    // scores 0, counts as nothing and is not called (no pop).
    if (angleRun() && !ANGLE_OLD_PAY[id]) return 0;
    // Free flight in Angle calls what a run would, for nothing: no combo.
    if (angleFree()) {
      if (ANGLE_OLD_PAY[id]) pushPop(angleOldName(id), t, 0);
      return 0;
    }
    if (run.state === 'done') return callOnly(id, t);
    // After the time, only a trick flown before it scores.
    if (run.state === 'running' && run.cut >= 0 && det.callAt > run.cut + 2e-3) return callOnly(id, t);
    const remain = comboRemain(combo, simT);
    if (combo.live && remain <= 0) bank('timeout');
    // Proximity pays once a surface: the same wall again is called, scores
    // nothing and counts as nothing.
    const face = id === 'prox' ? det.lastProxFace : '';
    if (face && proxFaces[face]) return callOnly(id, t, ' · SAME WALL');
    // An Orbit or Trippy round no object (roundObject) is called, scores
    // nothing and counts as nothing.
    if ((id === 'orbit' || id === 'trippy') && !det.lastObj) return callOnly(id, t, ' · NO OBJECT');
    // F1: a Yaw Spin pays once an Angle run; the next is called, SPIN AGAIN +0.
    if (id === 'yawspin' && angleRun() && (sessionCount[id] || 0) >= ANGLE_YAWSPIN_PER_RUN) {
      pushPop(ANGLE_SPIN_AGAIN_POP, t, 0);
      return 0;
    }
    const prior = sessionCount[id] || 0;
    const b2b = combo.live && sessionLast === id ? sessionB2b + 1 : 0;
    const sloppy = !!det.lastSloppy;
    const bump = !!det.lastBump;
    const pole = (id === 'trippy' || id === 'orbit') && det.lastPole;
    // A Maverick back out through the gap it came in by.
    const gapBack = id === 'maverick' && det.lastGapBack;
    // A Double Powerloop (or more) scores the Powerloop's points per loop,
    // each loop counted as one more of it (varietyMul): a chain pays at most
    // what three Powerloops would.
    const loops = id === 'powerloop' ? Math.max(1, det.lastLoops || 1) : 1;
    let loopMul = loops;
    if (loops > 1) {
      const first = varietyMul(prior);
      let sum = 0;
      for (let k = 0; k < loops; k++) sum += varietyMul(prior + k);
      loopMul = first > 0 ? sum / first : 0;
    }
    const acro = !angleRules(), inPts = mapIsIndoor(mapId, acro);
    const spin = acro && SPIN_IDS[id] ? det.lastSpin : 0;
    // (Nothing paid for it yet: this is the first pay.)
    if (spin && spinPay && spinPay.no === spin && spinPay.got > 0) return spinUp(id, t, pole, inPts);
    const opts = { prior, b2b, sloppy, bump, indoor: inPts, acro, streak, bonus: pole ? TRIPPY_POLE_MUL : gapBack ? MAV_GAP_MUL : loopMul };
    const got = pushCombo(combo, id, simT, opts);
    if (spin) spinPay = { no: spin, id, o: opts, got, n: combo.n, uniq: combo.unique, last: combo.live && b2b === 0 ? sessionLast : b2b ? id : '', b2b: sessionB2b };
    if (face) proxFaces[face] = 1;
    sessionCount[id] = prior + loops;
    if (b2b > 0) sessionB2b += 1;
    else sessionB2b = 0;
    sessionLast = id;
    if (got > 0) streak = nextStreak(streak, trickPoints(id, inPts, acro));
    if (bump) streak = Math.max(1, streak * 0.5);
    if (angleRun()) pushPop(angleOldPop(id, got), t, 0);
    else {
      trickPop(trickName(id, det.lastDir, loops) + (pole ? ' · POLE' : '') + (gapBack ? ' · GAP' : ''), t, { pts: got, step: combo.n, again: !(got > 0) });
    }
    notePaid(angleRun() ? angleOldName(id) : trickName(id, det.lastDir, loops), got, spin);
    if (got > 0 && angleRun()) aline.noteTrick(simT, id);
    recordBest(store, mapId, combo.points, session);
    saveStore(store, storage);
    if (sloppy || bump || b2b > 0) bank('exec');
    return got;
  }

  // Acro: the tricks flown whose calls still wait (a loop or a Cradle half
  // flown, a Powerloop's next loop) are called before a crash, a respawn, a
  // disarm or the run's early end clears them. The rotation under way is not.
  let paid = [];
  function payWaiting() {
    if (!active || angleRules()) return;
    for (let id = takeWaiting(det); id; id = takeWaiting(det)) { award(id); paid.push(id); }
  }

  // The run. beginRun(key): at takeoff (the page decides), the counts start
  // over and the run's clock from 0; key names its board (map, geometry,
  // class, mode) for the best. endRun(why): early (a respawn, P), the score
  // kept; at RUN_S the step ends it ('time'). Both bank a live combo first.
  // voidRun(why): nothing kept (a map, class or build change; past the time
  // it ends the run by the time instead). runReady():
  // 'done' back to 'idle', so the next takeoff can begin one. opts.core: the
  // flying core's kind (the page's core.kind); only an Angle board on the bf
  // core (ANGLE_CORE) flies the Angle line (R5). With none, the old rules.
  function beginRun(key, opts) {
    paid = [];
    if (run.state !== 'idle') return false;
    // A board key the store would not keep: no run (its best could not be).
    if (key != null && key !== '' && !okKey(String(key))) return false;
    if ((key == null || key === '') && !okKey(mapId)) return false;
    if (combo.live) bank('run');
    resetCombo(combo);
    clearSessionHits();
    aline.reset();
    acroLine.reset();
    clearPops();
    run.angle = boardMode(key) === 'angle' && !!opts && opts.core === ANGLE_CORE;
    if (run.angle) det.gapVols = null; // a gap entered before the run is no pass in it
    run.state = 'running';
    run.t = 0;
    run.score = 0;
    run.key = key ? String(key) : mapId;
    run.end = '';
    run.result = null;
    run.cut = -1;
    tally = [];
    if (feel) feel.begin();
    return true;
  }

  function finishRun(why) {
    if (run.state !== 'running') return null;
    // An open Thread, Under, Skim or Slide pays before the bank.
    if (angleRun() && !(run.cut >= 0)) aline.flush(simT);
    if (acroRun() && !(run.cut >= 0)) acroLine.flush(simT);
    // Past its time (calls still coming): ended by the time, whatever ends it.
    if (run.cut >= 0) why = 'time';
    run.cut = -1;
    bank(why || 'end');
    run.state = 'done';
    run.end = why || 'end';
    // Another tab's best on this board first (saveStore merges it), so the
    // result's best and NEW BEST are against that one too.
    saveStore(store, storage);
    const best0 = runBest(store, run.key);
    const isBest = recordRun(store, run.key, run.score);
    if (isBest) saveStore(store, storage);
    run.result = {
      score: run.score, t: Math.min(run.t, RUN_S), end: run.end, key: run.key, best: Math.max(best0, run.score), prevBest: best0, isBest,
    };
    return run.result;
  }

  // The live combo is left alone: it still banks to the session's best (a
  // map change, leaving freestyle), never to the run's. Past its time (the
  // close: run.cut) the run is over: whatever would void it ends it by the
  // time instead, its score kept (false: not voided). 'mode': the flight
  // mode switched mid-run (rulings 2026-12-13: void, both directions, no
  // dual scoring); an Angle-line run's line points come off the session too,
  // as they were scored on the Angle rules.
  function voidRun(why) {
    if (run.state !== 'running') return false;
    if (run.cut >= 0) { payWaiting(); finishRun('time'); return false; }
    if (why === 'mode' && run.angle) { session -= aline.total(); aline.off(); run.angle = false; }
    clearPops();
    run.state = 'idle';
    run.end = why || 'void';
    run.score = 0;
    run.result = null;
    run.cut = -1;
    return true;
  }

  function runReady() {
    if (run.state === 'done') run.state = 'idle';
    return run.state;
  }

  function setActive(on, map) {
    const next = !!on;
    if (map) { mapId = map; indoor = mapIsIndoor(map); }
    if (active && !next) { voidRun('leave'); bank('leave'); }
    if (!active && next) {
      session = 0;
      resetCombo(combo);
      resetDetector(det, null);
      clearSessionHits();
      if (run.state === 'done') run.state = 'idle';
    }
    active = next;
    if (map) { mapId = map; indoor = mapIsIndoor(map); }
    lastHudOn = -1;
  }

  function setMap(id) {
    if (id && id !== mapId) {
      voidRun('map');
      if (active) bank('map');
      if (run.state === 'done') run.state = 'idle';
      session = 0;
      mapId = id;
      indoor = mapIsIndoor(id);
      resetCombo(combo);
      resetDetector(det, null);
      clearSessionHits();
    } else if (id) {
      mapId = id;
      indoor = mapIsIndoor(id);
    }
  }

  let lastEv = null;
  // step: one detector sample (the page calls it every 4 ms of sim time) and
  // its scoring; no drawing. frame: the HUD, once a rendered frame. tick:
  // both, for callers that step once a frame.
  const stepWrapped = function (sample, dt) {
    lastEv = null;
    try {
      advancePop(nowFn());
      if (dt > 0 && dt < 1e3) {
        simT += dt;
        if (run.state === 'running') {
          run.t += dt;
          // Time: a trick flown before it and waiting for its call is called
          // first (flushCalls; RUN_CLOSE_S at the most); then the live combo
          // banks. A trick flown after it is called, but scores nothing.
          if (run.t >= RUN_S && run.cut < 0) {
            if (angleRun()) aline.flush(simT);
            if (acroRun()) acroLine.flush(simT);
            if (active && waiting()) run.cut = flushCalls(det);
            else finishRun('time');
          }
        }
      }
      if (combo.live && comboRemain(combo, simT) <= 0) bank('timeout');
      if (active && sample) {
        det.acro = angleRules() ? 0 : 1;
        if (det.armedPrev && !sample.armed) payWaiting();
        det.lg.shut = run.state === 'running' && run.cut >= 0;   // a pass after time takes no trick flown before it
        const ev = stepDetector(det, sample, dt);
        lastEv = ev;
        if (angleRun()) aline.step({ t: simT, dt: dt > 0 && dt < 0.12 ? dt : ANGLE_DT_FALLBACK, sample, det, ev, indoor, running: angleBoard(), mapId });
        const free = angleFree();
        if (free && !freeWas) freeLine.reset();
        freeWas = free;
        if (free) freeLine.step({ t: simT, dt: dt > 0 && dt < 0.12 ? dt : ANGLE_DT_FALLBACK, sample, det, ev, indoor, running: true, mapId });
        if (acroRun()) acroLine.step({ t: simT, dt: dt > 0 && dt < 0.12 ? dt : ANGLE_DT_FALLBACK, sample, det, ev, indoor, running: acroBoard(), mapId });
        const afree = acroFree();
        if (afree && !acroFreeWas) acroFreeLine.reset();
        acroFreeWas = afree;
        if (afree) acroFreeLine.step({ t: simT, dt: dt > 0 && dt < 0.12 ? dt : ANGLE_DT_FALLBACK, sample, det, ev, indoor, running: true, mapId });
        if (ev === 'land' || ev === 'disarm') bank(ev);
        else if (ev && BY_ID[ev]) award(ev);
      }
      if (run.state === 'running' && run.cut >= 0 && (!active || !waiting() || run.t >= RUN_S + RUN_CLOSE_S)) finishRun('time');
    } catch (err) {
      try { if (typeof console !== 'undefined') console.warn('tricks', err); } catch (e) { /* #198: never blank the FPV frame */ }
    }
    return lastEv;
  };
  const frameWrapped = function () {
    try {
      const t = nowFn();
      if (combo.live && comboRemain(combo, simT) <= 0) bank('timeout');
      advancePop(t);
      paintHud(t);
    } catch (err) {
      try { if (typeof console !== 'undefined') console.warn('tricks', err); } catch (e) { /* #198: never blank the FPV frame */ }
    }
  };
  const tickWrapped = function (sample, dt) {
    const ev = stepWrapped(sample, dt);
    frameWrapped();
    return ev;
  };

  function noteCrash() {
    try {
      if (!active) return 0;
      payWaiting();
      streak = 1;
      if (angleRun()) aline.noteCrash(simT);
      else if (angleFree()) freeLine.noteCrash(simT);
      if (acroRun()) acroLine.noteCrash(simT);
      else if (acroFree()) acroFreeLine.noteCrash(simT);
      if (det.live) {
        det.live = 0;
        resetFeat(det.feat);
        det.lastId = '';
        det.lastWhy = 'crash 0';
      }
      det.chainOn = 0;
      // A Cradle half flown (one pass made) does not survive a crash, nor a
      // trick held for it.
      cradleReset(det.cg, 'crash');
      loopReset(det.lg, 'crash');
      det.held = null; det.more.length = 0;
      return bank('crash');
    } catch (e) { return 0; }
  }

  // A respawn (R, the touch RESPAWN, an automatic one): a run ends early,
  // its score kept.
  function noteReset() {
    try {
      payWaiting();
      if (run.state === 'running') finishRun('respawn');
      if (active) bank('reset');
      resetDetector(det, null);
      freeWas = false;
      acroFreeWas = false;
    } catch (e) { /* ignore */ }
  }

  function setHudOn(v) {
    store.hud = !!v;
    saveStore(store, storage);
    lastHudOn = -1;
  }

  function setDebugOn(v) {
    store.debug = !!v;
    saveStore(store, storage);
    lastDbgOn = -1;
  }

  function debugPop(name, mul, pts) {
    const t = nowFn();
    // Its made-up combo is never a run's: a run flying is voided.
    voidRun('debug');
    popUntil = t + 8;
    combo.live = 1;
    combo.n = Math.max(2, combo.n || 2);
    combo.mul = mul == null ? 2.5 : mul;
    combo.points = pts == null ? 1250 : pts;
    combo.lastAt = simT + 60;
    session = Math.max(session, 4200);
    let def = BY_ID.sideloop || BY_ID.powerloop;
    let id = 'sideloop';
    if (name) {
      for (let i = 0; i < TRICK_LIST.length; i++) {
        if (TRICK_LIST[i].name === name || TRICK_LIST[i].id === name) {
          def = TRICK_LIST[i];
          id = def.id;
          break;
        }
      }
    }
    det.lastId = id;
    const nm = (def && def.name) || name || 'Side Loop';
    popName = nm;
    const dummy = id === 'ham'
      ? '\n  P8 R10 Y420  fol=0.10 ag=0.08  span=0.4 hd=18  inv=0.96 cl=0.90  obj=0.00 rad=2.0  (yawspin 0.00)'
      : id === 'trippy'
      ? '\n  P5 R12 Y420  fol=0.12 ag=0.08  span=1.1 hd=20  inv=0.00 cl=0.98  obj=0.90 rad=1.1  (yawspin 0.22)'
      : '\n  P0 R360 Y90  fol=0.16 ag=0.08  span=4.2 hd=70  inv=0.28 cl=0.72  (roll 0.12)';
    det.lastWhy = nm + '  ' + (def ? def.tier : 'Novice') + '  ' + (def ? def.points : 200) + dummy;
    det.dbgT = 0;
    lastHudOn = -1;
    lastDbgOn = -1;
    try { paintHud(t); } catch (e) { /* ignore */ }
  }

  return {
    TRICKS_KEY,
    setActive,
    setMap,
    tick: tickWrapped,
    step: stepWrapped,
    // The Angle line (sim-angle-line.js): its rows, its total, whether this
    // run flies it, the never-Under boxes matched; the disarm's source
    // (the page: 'easy-landed', 'easy-crash', 'easy-stuck', 'button',
    // 'switch', 'pond'); the pop showing and those waiting, for tests.
    angleLog: () => aline.log(),
    angleTotal: () => aline.total(),
    // The map's one-time Angle work (sim-angle-line.js warm), before a run's
    // first step: the page calls it once a map's colliders and gaps are set.
    angleWarm: (cols, gaps, ws) => { aline.warm(cols, gaps, mapId, ws); freeLine.warm(cols, gaps, mapId, ws); acroLine.warm(cols, gaps, mapId, ws); acroFreeLine.warm(cols, gaps, mapId, ws); },
    angleBuilds: () => aline.builds(),
    angleRun: () => angleRun(),
    angleNever: () => aline.neverCount(),
    noteDisarm: (by) => { aline.noteDisarm(by); freeLine.noteDisarm(by); acroLine.noteDisarm(by); acroFreeLine.noteDisarm(by); },
    // The Acro line's rows (SLIDE DISARM, SLIDE RIDE and their refusals), run and free flight.
    acroLog: () => acroLine.log(),
    acroFreeLog: () => acroFreeLine.log(),
    // Angle flown on the bf core, run or not; and what starts a run when none
    // is live ('': nothing to say). The page, each step of the core.
    setAngleFlight: (on) => { angleFlight = !!on; },
    setAngleMode: (on) => { angleMode = !!on; },
    setAcroFlight: (on) => { acroFlight = !!on; },
    setNamesOnly,
    setNoRun: (why) => { noRun = why ? String(why) : ''; },
    freeLog: () => freeLine.log(),
    popText: () => popName,
    // A pop showing or waiting (the page holds the race offer's showing for it
    // where the offer would cover it: sim.html tickRaceOffer).
    popBusy: () => popQ.length > 0 || nowFn() < popUntil,
    popQueue: () => [popName, ...popQ.map((p) => p.name)],
    frame: frameWrapped,
    noteCrash,
    noteReset,
    setHudOn,
    setDebugOn,
    hudOn: function () { return store.hud !== false; },
    debugOn: function () { return store.debug === true; },
    isActive: function () { return active; },
    mapId: function () { return mapId; },
    session: function () { return session; },
    comboPoints: function () { return combo.points; },
    comboMul: function () { return combo.mul; },
    comboN: function () { return combo.n; },
    bestLine: function (id) { return bestLine(store, id || mapId); },
    bestFor: function (id) { return bestForMap(store, id || mapId); },
    store: function () { return store; },
    debugPop,
    copyTrace: copyLastTrace,
    lastTrace: function () { return det.recJson || ''; },
    lastWhy: function () { return det.lastWhy; },
    lastId: function () { return det.lastId; },
    lastDir: function () { return det.lastDir; },
    lastPole: function () { return det.lastPole; },
    lastLoops: function () { return det.lastLoops; },
    lastSloppy: function () { return det.lastSloppy; },
    lastBump: function () { return det.lastBump; },
    indoor: function () { return indoor; },
    streak: function () { return streak; },
    detector: function () { return det; },
    resetDetector: function (s) { resetDetector(det, s); },
    // The run (see beginRun).
    beginRun,
    // The ids payWaiting paid since last asked (the trick log's calls).
    takePaid: () => { const p = paid; paid = []; return p; },
    endRun: (why) => { payWaiting(); return finishRun(why); },
    voidRun,
    runReady,
    runState: function () { return run.state; },
    runTime: function () { return run.t; },
    runLeft: function () { return run.state === 'running' ? Math.max(0, RUN_S - run.t) : 0; },
    // The run's score so far, a live combo's points included.
    runScore: function () { return run.score + (run.state === 'running' && combo.live ? combo.points : 0); },
    runResult: function () { return run.result; },
    // The run's best paid tricks, [{ name, pts }], the most points first.
    topTricks: (n) => tally.slice().sort((a, b) => b.pts - a.pts).slice(0, n || 3).map((k) => ({ name: k.name, pts: k.pts })),
    // The run's result on its card (sim-trick-feel.js result, r as there): false where none is drawn.
    showResult(r) { return !!feel && feel.result(r, this.topTricks(3), nowFn()); },
    // A run's board never changes once it flies: a flight-mode switch voids
    // it (the page calls voidRun('mode'); rulings 2026-12-13).
    runKey: function () { return run.key; },
    // The HUD's run line as it reads now (runHud), for tests.
    runHudLine: function () { return runLine(); },
    // The board the HUD's line between runs reads (runHud).
    setRunInfo: function (i) {
      const v = i || {};
      runInfo.key = v.key ? String(v.key) : '';
      runInfo.medal = v.medal ? String(v.medal) : '';
      runInfo.map = v.map ? String(v.map) : '';
      runInfo.mode = v.mode === 'angle' ? 'angle' : 'acro';
      if (runInfo.mode === 'acro' && medalFromBest(store, runInfo.key, runInfo.medal, runInfo.map)) saveStore(store, storage);
    },
    runBest: function (key) { return runBest(store, key || run.key || mapId); },
    medalFor: function (key) { return medalFor(store, key); },
    recordMedal: function (key, rank) {
      const changed = recordMedal(store, key, rank);
      if (changed) saveStore(store, storage);
      return changed;
    },
    simTime: function () { return simT; },
    // Tests only: award a trick as if the detector had just called it (o:
    // loops, pole, obj, face, sloppy, bump, gapBack, spin), on the sim clock
    // moved on by o.dt first.
    _award: function (id, o) {
      const a = o || {};
      if (a.dt > 0) stepWrapped(null, a.dt);
      det.lastDir = 1;
      det.lastLoops = a.loops || 0;
      det.lastPole = a.pole ? 1 : 0;
      det.lastObj = a.obj || a.pole ? 1 : 0;
      det.lastProxFace = a.face || '';
      det.lastSloppy = a.sloppy ? 1 : 0;
      det.lastBump = a.bump ? 1 : 0;
      det.lastGapBack = a.gapBack ? 1 : 0;
      det.lastSpin = a.spin || 0;
      // late: flown after the run's time (its cut).
      det.callAt = a.late ? (run.cut >= 0 ? run.cut : det.clock) + 1 : det.clock;
      return BY_ID[id] ? award(id) : 0;
    },
    // Tests only: a call waiting (pendingCalls), or none.
    _pend: function (on) { testPend = !!on; },
    // Tests only: an Angle pop shown now (name as the line pops it, NAME +pts;
    // flow, its FLOW ×n on #trickMul), the queue and the one showing dropped.
    _pop: function (name, flow) {
      popQ.length = 0;
      popUntil = 0;
      pushPop(String(name), nowFn(), flow || 0);
      lastHudOn = -1;
      try { paintHud(nowFn()); } catch (e) { /* ignore */ }
      return popName;
    },
  };
}
