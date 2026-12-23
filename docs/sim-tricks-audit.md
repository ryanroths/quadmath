# Trick detection on the bf core: audit, debug overlay, real logs

2026-11-04, against `main` at eb0344b (quadmath #305 merged: the 65 flies the
bf core on the Air65, the 75 the bf core on the Fractal75, the 85 the js
core) and sim-core v0.6.0 (754266f). Sections 1-4 are the audit of the
detector as it was (no threshold changed there). Section 5 is the tuning that
followed it: the detector on the sim clock, and Flip, Roll and Powerloop
classified by rotation first, with before/after tables on both logs.

## 1. What the detector reads, and where it comes from

The detector is `stepDetector(d, sample, dt)` (`sim-tricks.js:1007`). The page
fills one `trickSample` per frame (`sim.html:3280`, filled at
`sim.html:7863-7877`) and calls `tricks.tick(trickSample, dt)`. Every
physical input comes from `cs`, the core's state for the frame:
`cs = emptyState()` (`sim.html:3430`), filled once a frame by
`syncStateFromCore()` → `core.getState(cs)` (`sim.html:3437-3439`, called from
`stepCore`, `sim.html:7438`). `core` is the js core at boot
(`sim.html:3435`) and becomes the class's bf core once it loads
(`sim.html:7656-7657`). The bf core is the default (`sim-core-adapter.js:3-5`);
`?core=js` forces the js core.

| Input | `trickSample` field ← page (`sim.html`) | bf core: `getState` (`sim-core-adapter.js`) | js core: `getState` | Detector uses it for (`sim-tricks.js`) |
|---|---|---|---|---|
| Attitude | `qx..qw` ← `cs.quaternion` (7864-7865) | `sim.lerpState().quat`, render-interpolated (824, 838); `vendor/sim-core/sim-core.js:653-668` | `qp.quaternion`, interpolated (`lerpPose`, 242) | Body-frame rotation per step from consecutive quaternions (1014-1016); upZ/inverted (1041, 954-956); heading (1042); body-forward vs velocity (966-980) |
| Body rates | `ox, oy, oz` ← `cs.omega` (7864, 7866) | `s.omega`, latest tick, rad/s, body axes (839); sim-core `src/sc.h:102` | `qp.omega`, latest tick, rad/s, body axes (243; `quadphysics.js:504`) | Segment start and settle: `rate` (1046, 1053, 1065); peaks `peakP/R/Y` (924-929; Trippy and Ham gate `peakY`). Rotation from omega only before the first quaternion (1017-1018) |
| Position | `wx, wy, wz` ← `state.pos` = `toScene(cs.position)` (7867, 3439) | `s.pos`, interpolated (836) | `qp.position`, interpolated | Horizontal travel and path closure (933-936, 947-948); clearance scan against colliders (1050); gap travel (1104) |
| Altitude | `alt` ← `cs.position.z` (7868) | as position | as position | span, drop (930-932); dive (1081-1086) |
| Velocity, speed | `vx, vy, vz, speed` ← `cs.velocity` (7869-7870) | `s.vel`, interpolated (837) | `qp.velocity`, interpolated | follow/against (966-980); speed peaks (957-959); vz for dive and the `diving` start block (960-961, 1054, 1081) |
| Clearance | `clearance` ← `cs.clearance` (7871) | `s.groundClearance`: hull clearance, CG height above what is beneath less `hullBelow` (842; sim-core `src/plant/plant.c:1653-1655`, `src/plant/world.c:370-373`) | `qp.groundClearance`: CG height above the floor or the box top beneath, page colliders (3434, 3395-3404) | `contact` = clearance ≤ 0.08 m (1044): blocks segment start, ends a segment, sets bump, landing |
| Armed | `armed` ← `cs.armed` (7874) | `fc.armed`, Betaflight's (840) | `qp.armed` (244) | Segment start, dive, gap, disarm event |
| Throttle, sticks | `throttle, sr, sp, sy` ← `stick` (7872-7873) | the page's polled sticks, before Betaflight (`sim.html:3659`) | same | `diving` start block (thr < 0.18, 1054), landing (1138); sticks only recorded |
| World | `colliders` (7875) | the page's scene boxes (the same boxes are sent to sim-core as its world) | same | Under/over/near features (950-953), gap (1098), proximity (1121) |

**Verdict: on the bf core the detector reads the bf core's `getState()`
throughout. Nothing comes from `quadphysics.js`.** The adapter gives both
cores the same field names and frame (module frame: X forward, Y left, Z up;
quaternion body to world; omega in body rad/s), so `sim-tricks.js` reads either
core unchanged (`sim-core-adapter.js:141-156`). sim-core's body rates are
Betaflight's gyro axes in that frame: roll + right wing down, pitch + nose down,
yaw + nose left (sim-core `src/plant/plant.c:29-31`). That matches the
detector's sign convention (`docs/sim-tricks.md`: positive pitch is a front
flip). `qp` still exists on the bf core because the js core is always
constructed (`sim.html:3433`), but no `trickSample` field reads it. The only
non-core inputs are the page's own: sticks, colliders and `WS`.

Differences between the two cores that reach the detector, all small:

- **Clearance datum.** On the bf core, clearance is the CG's height above
  what is beneath, less `hullBelow`. On the js core it is the CG's height above
  the floor less the page's 1 cm pad (`FLOOR_CLEARANCE_M`), or above a box top
  with no pad. For the Air65 (`hullBelow` 10 mm) the two agree on the floor
  and differ by 10 mm on box tops. For the Fractal75 (3 mm) they differ by
  7 mm on the floor and 3 mm on boxes. Against the 8 cm `contact` threshold,
  that is noise.
- **Interpolated pose, latest-tick rates.** Both cores interpolate position,
  velocity and quaternion for render and report omega from the latest tick.
  This is the same on both cores.
- **Throttle is the pilot's stick, not Betaflight's.** On the bf core
  Betaflight's throttle curve sits after the stick (the Fractal75 flies
  `thr_mid` 65, `thr_expo` 35). The detector only uses throttle for the
  `diving` start block and landing, so the curve does not reach a trick label.

## 2. Things noticed, not changed

- **Frame-rate dependence (both cores; fixed in section 5).** The detector's `dt` is clamped to
  0.05 s (`sim.html:7817`), but the core advances by the real frame time, up
  to 250 ms (`sim-core-adapter.js:23`, `sim.html:7429`). Below 20 fps the
  detector's own clocks (segment duration, settle, `tYaw360`, lockout,
  cooldowns) run slower than sim time. Below about 5.4 fps, a 740 °/s rotation
  turns more than the 2.4 rad jump guard in one frame (`sim-tricks.js:1032`),
  so the segment is dropped as a teleport. I saw this in a hidden browser pane
  running at about 4 fps. On the real log, stepping at 30 Hz instead of 60 Hz
  moves one label (section 4).
- **The velocity fallback uses the wrong frame.** When `vx`/`vy` are missing,
  `stepDetector` derives velocity from scene positions with scene x as module
  x (`sim-tricks.js:1023-1028`). `toScene` maps module x to scene -z
  (`sim-core-adapter.js:30-33`). The sim always sends velocity
  (`sim.html:7870`), so this branch is dead in the sim.
- **No test flies tricks on the bf core.** `tools/test_sim_tricks.mjs` flies
  every physics maneuver on `QuadPhysics` (its line 20, `qpSample` at 40-57).

## 3. The `?tricks=debug` overlay

`sim.html?tricks=debug` loads `sim-tricks-debug.js` with a dynamic import.
Without the flag the file is never fetched and nothing changes. The overlay
reads the detector from outside, before and after each `tricks.tick`
(`tricks.detector()`), and writes nothing back.

- **Panel (top right, below the OSD):**
  - the segment-start gates live: armed, airborne, rate ≥ 0.95, lockout,
    `diving` block;
  - the open segment's pitch, roll and yaw;
  - the last attempt with its features (travelH, close, span, drop,
    follow/against, inverted fraction, peak speed);
  - one row per candidate: Flip, Roll, Powerloop, Split-S, Matty Flip, Trippy
    Spin, Juicy Flick, Inverted yaw spin (Ham), Dive, Gap. Each row shows the
    score and either "fired", or the weakest threshold with its value, need
    and factor, plus how many other thresholds failed;
  - the other classifier candidates as one line of scores, and any re-label
    rule that applied.
- **Console:** one line of JSON per attempt (`kind: 'quadmath-trick-attempt'`):
  - `maneuver`: every candidate's every term (feature, value, need, fade,
    factor), the pick, the re-labels and the dive fallback;
  - `abort`: a segment dropped by a crash or a reset (before section 5, also
    by the jump guard);
  - `dive`: a dive the detector armed, or a descent past −3.8 m/s it never
    armed, with which start gate failed;
  - `gap`: a pass through a gap zone, fired or missed.

  `window._trickDebug.attempts()` returns the last 200 attempts.
- **Staying in step with the detector.** The overlay keeps a copy of
  `classifyFeat`'s score terms. `tools/test_sim_tricks_debug.mjs` parses
  `classifyFeat`'s source and fails if any feature, number, order or re-label
  rule differs. It also checks that the copy picks what `classifyFeat` picks
  (label, best and second) on 150,000 random segments. At run time each record
  carries `classifyFeat`'s own label, and `mismatch: true` flags any
  disagreement.

**Checked in a browser.** I flew the bf core (Air65, the Rig) in headless
Chrome at 76 fps with keyboard input:
- a front flip while climbing at speed logged as Matty Flip (score 0.83);
- a gap pass fired;
- dive misses logged their reasons ("speed never > 8");
- every attempt logged one JSON line.

Without the flag, no `sim-tricks-debug.js` request was made and there was no
overlay.

## 4. The detector on the owner's logs

**Method:**
- **Decoding.** sim-core's `readLog` (`tools/hover-from-log.mjs`, sim-core
  main a076865) with quadmath's vendored decoder, the logs read from
  `SIM_CORE_LOGS` (`D:/IGOW6/sim-core`).
- **Attitude.** The logged gyro (`gyroADC`, deg/s) integrated at the log
  rate. The start is level, read off the accelerometer, and the gyro's mean
  over the first 0.25 s on the ground is removed.
- **Stepping.** The detector runs at 60 Hz, like the sim's frame loop.
- **No world, no contact.** No colliders, clearance 1 m (no contact),
  armed throughout.

**Position is the catch.** A blackbox log has no position or velocity, and
many gates need them (Flip's `close ≥ 0.35` and `travelH ≤ 9.5`; Powerloop,
Matty, Split-S, Dive, Gap). So each log is run twice:

- **Held in place:** no travel, no speed. Only the attitude gates have real
  inputs.
- **Dead-reckoned:** velocity integrated from `accSmooth` through the gyro
  attitude, less gravity (as sim-core's `tools/punch-inflow.mjs` does), with a
  2 s leak to bound drift. This is a rough guess, not a measurement. Peak
  speeds came out at 16 m/s (Air65) and 14 m/s (Fractal75).

Trippy Spin and Gap need nearby objects. With no world they cannot fire on a
log, by construction.

### Air65 freestyle

`BTFL_..._20261023_143354`, log 1: 123.7 s, acro, 1971 Hz.
- Gyro bias at rest: 0.02, 0.06, 0.55 °/s.
- The gyro clips at 2000 °/s only at 98.5 s (a crash) and 123.3 s (the end).

68 rotation segments. Every segment with ≥ 270° on an axis is listed, plus
every labelled segment:

| t0 (s) | dur (s) | pitch° | roll° | yaw° | gyro shape | label, held in place | label, dead-reckoned |
|---:|---:|---:|---:|---:|---|---|---|
| 6.8 | 0.87 | 0 | -364 | -1 | roll | roll | roll |
| 11.1 | 0.75 | 0 | 376 | -1 | roll | roll | roll |
| 16.5 | 0.78 | 378 | 1 | -1 | front flip | — | flip |
| 18.8 | 0.68 | 314 | 1 | 0 | front flip | — | matty |
| 22.0 | 0.73 | 355 | -1 | -1 | front flip | — | flip |
| 25.6 | 0.70 | 1 | 348 | -1 | roll | roll | roll |
| 27.7 | 0.72 | 0 | 359 | 0 | roll | roll | roll |
| 29.6 | 0.70 | -2 | 349 | -1 | roll | roll | roll |
| 33.3 | 0.80 | -1 | -353 | -1 | roll | roll | roll |
| 35.0 | 0.72 | -1 | -360 | 1 | roll | roll | roll |
| 36.3 | 0.78 | 0 | -368 | 1 | roll | roll | roll |
| 40.7 | 0.92 | -377 | -3 | 0 | back flip | — | — |
| 42.1 | 0.70 | -345 | 0 | 0 | back flip | — | — |
| 43.1 | 0.97 | -387 | 3 | 0 | back flip | — | — |
| 48.4 | 2.33 | -341 | -64 | 2 | back flip | — | — |
| 56.8 | 4.52 | -275 | 37 | 59 | back flip (slow, timed out) | — | — |
| 62.0 | 4.52 | -106 | -279 | 376 | combined | — | — |
| 66.5 | 3.03 | 247 | -105 | -50 | under 270° | — | matty |
| 72.3 | 1.75 | -141 | -190 | -25 | under 270° | snapback | snapback |
| 75.0 | 2.17 | 37 | -56 | 506 | yaw spin | yawspin | yawspin |
| 77.6 | 0.87 | -1 | 14 | -423 | yaw spin | yawspin | yawspin |
| 78.9 | 1.03 | 94 | 18 | -37 | under 270° | — | cradle |
| 82.6 | 1.85 | -186 | -185 | 18 | under 270° | — | splits |
| 89.0 | 1.50 | 198 | -195 | 5 | under 270° | juicyflick | juicyflick |
| 98.3 | 0.77 | 41 | 74 | -323 | yaw spin (crash, gyro clipped) | — | — |
| 104.9 | 0.97 | 2 | 1 | -494 | yaw spin | yawspin | yawspin |
| 106.9 | 0.97 | 0 | -2 | 476 | yaw spin | yawspin | yawspin |
| 109.6 | 0.73 | 338 | 3 | -1 | front flip | — | flip |
| 111.1 | 0.75 | 334 | 0 | 0 | front flip | — | flip |
| 112.6 | 0.78 | -1 | -374 | -1 | roll | roll | roll |
| 116.1 | 0.70 | -1 | 348 | -1 | roll | roll | roll |
| 120.5 | 1.70 | 178 | -142 | -31 | under 270° | juicyflick | juicyflick |

| Detected | Held in place | Dead-reckoned |
|---|---:|---:|
| Roll | 10 | 10 |
| Yaw Spin | 4 | 4 |
| Juicy Flick | 2 | 2 |
| Snapback | 1 | 1 |
| Flip | 0 | 4 |
| Matty Flip | 0 | 2 |
| Split-S | 0 | 1 |
| Cradle | 0 | 1 |
| **Total labelled** | **17** | **25** |

What the gyro shows against what was labelled:
- **Rolls: 10 of 10, in both runs.**
- **Yaw spins: 4 of 5.** The miss at 98.3 s is a crash: 186° of roll path
  against Yaw Spin's `pathR ≤ 72°`, and the gyro clipped.
- **Front flips: 0 of 5 held in place, 5 of 5 dead-reckoned** (4 Flip, 1
  Matty). In place, each fails only Flip's `close ≥ 0.35`; every other Flip
  term passes. `close` is net horizontal displacement over path length, with
  the path floored at 0.35 scene units. So a flip that ends within about
  3.5 cm of where it started can never score; held in place, `close` is 0.
- **Back flips: 0 of 5, in both runs.**
  - **40.7, 42.1, 43.1 s:** clean, 345-387°, 0.7-0.97 s. Held in place they
    fail Flip's `close` as above. Dead-reckoned (6.9-8.8 m/s forward),
    `travelH` is 14.6-25.5 scene units (4-7 m). They fail Flip's
    `travelH ≤ 9.5` and Powerloop's `close ≤ 0.38` (their paths are
    straight, close ≈ 0.98). The second part does not depend on the
    dead-reckoned speed. Flip allows at most 2.7 m of travel during the
    rotation, and Powerloop needs the path to curve back. A flip flown faster
    than about 3.5 m/s that does not loop back (2.7 m in a 0.75 s flip) fits
    neither, and gets no label.
  - **48.4 s and 56.8 s:** slower, mixed with roll, or timed out at 4.5 s.
- **Juicy Flick (2) and Snapback (1)** are labelled the same in both runs.
- **The dead-reckoned extras** (Matty at 18.8 and 66.5 s, Split-S at 82.6 s,
  Cradle at 78.9 s) depend on the guessed velocity. They should not be read as
  ground truth.

**Frame rate.**
- At 144 Hz every label is the same as at 60 Hz.
- At 30 Hz:
  - the 4.5 s combined segment at 52.3 s (roll -244°, pitch 79°) becomes a
    Roll. It scored 0.375 at 60 Hz;
  - the 98.3 s crash trips the jump guard.

### Fractal75

`BTFL_..._CHOP_CHOP_20261103_111727`: 209.1 s, acro, 1991 Hz, 3,368 corrupt
frames dropped.
- The peak gyro is 272 / 172 / 272 °/s: a hover and punch flight, with no
  freestyle tricks.
- Gyro bias at rest: 0.10, 0.01, 0.11 °/s.
- The integrated attitude drifts 16-21° from the accelerometer's level by
  130-204 s, checked in steady hovers. This affects only the inverted gates.
  The per-segment rotations are body deltas and do not depend on it.

15 segments. Every segment with ≥ 180° on an axis is listed, plus every
labelled segment:

| t0 (s) | dur (s) | pitch° | roll° | yaw° | gyro shape | label, held in place | label, dead-reckoned |
|---:|---:|---:|---:|---:|---|---|---|
| 63.6 | 3.42 | -125 | -316 | 152 | combined | — | — |
| 95.2 | 2.10 | 98 | -49 | 0 | under 180° | — | dive |
| 97.4 | 4.52 | -231 | 268 | -198 | combined | — | — |
| 139.9 | 4.52 | -35 | -308 | 115 | combined | roll | roll |
| 188.3 | 2.23 | 106 | -67 | 0 | under 180° | — | dive |
| 190.7 | 4.52 | -136 | -406 | 214 | combined | — | — |

- **The large rotations come right after the four punches.** sim-core puts
  the punches at 61.75, 93.9, 138.3 and 186.8 s. Each turnaround is a slow
  rotation of 300-400° on mixed axes at ≤ 272 °/s, and three of them run to
  the 4.5 s segment limit.
- **One is labelled Roll (139.9 s).** It has 308° of roll and 115° of yaw over
  4.5 s. Roll has no rate or duration term (`sim-tricks.js:678-682`), so a
  slow rolling turnaround passes. The pilot can say whether it was a roll.
- **The others** fail Roll's `absP ≤ 106°` or `absY ≤ 117°`.
- **The two dead-reckoned Dives** (95.2 and 188.3 s, after the punches) come
  from `classifyFeat`'s dive fallback on guessed speeds and drops. They are
  plausible, but not measured.

## 5. Tuning: rotation first, path second

The owner's brief after the audit was to classify by rotation first and path
second.

### What changed

- **The detector runs on the sim clock.** While tricks are on, the core
  calls `onTrickSample` each time its clock reaches a multiple of 4 ms
  (`sim-core-adapter.js` `SAMPLE_US`, `advance(..., onSample)`). The detector
  reads that tick's state (`tickState`, not render-interpolated) and steps
  with `dt` = 4 ms.
  - On the js core the hook is called inside its tick loop.
  - On the bf core the frame time is fed to sim-core in pieces that end on
    each 4 ms boundary. Whole ticks are unchanged, and a sliced and an
    unsliced flight end byte-identical in sim-core's state and Betaflight
    blocks.
  - The HUD draws once a frame (`tricks.frame()`).
  - A frame of 249 ms or more is a pause (sim-core drops the excess beyond 250
    ticks). It advances unsampled, and the detector starts over at the next
    sample.
  - The 2.4 rad jump guard is gone. At 4 ms a sample turns a few degrees at
    most, respawns already reset the detector, and a portal keeps the
    attitude.
- **Flip:** at least 300° of pitch inside any 1.2 s window of the segment, at
  any speed and any travel. Flip's straight-path minimum (`close ≥ 0.35`) and
  its 2.7 m travel maximum are dropped. Front or back is read from the way the
  pitch turned, and the pop says "Front Flip" or "Back Flip" (same id, same
  points). A pitch rotation that big is never nothing: if no trick reaches
  0.42, it is a Flip.
- **Powerloop:** a Flip whose path also loops. The path must:
  - climb at least 1.5 m above the entry;
  - come back down to the entry height or below after its top;
  - turn its velocity through at least 270° in the vertical plane of the
    entry heading, the way the flip turns.

  The 270° is my reading of "path curvature consistent with a loop".
  Otherwise the segment is a Flip. The two re-labels that leaned on travel
  (`flip→powerloop` and `powerloop→flip`) are gone.
- **Roll:** at least 300° of roll inside any 1.5 s window, at a mean rate of
  at least 250 °/s between the window's two ends.
- **Windows.** The windows come from the segment's attitude history (`hist`,
  `spanWithin`, monotonic deques). Nothing else in the classifier changed.

### Ground truth: the logs replayed through sim-core

`tools/test_sim_tricks_logs.mjs` replays each log's sticks through sim-core
with the owner's diff:
- The fixtures were built by `tools/trick_log_fixture.mjs`: rcCommand inverted
  to channels on a probe instance, as sim-core's `sim-vs-log.mjs` does, at
  4 ms. They are 73 KB and 68 KB.
- The quad is armed on the floor, then flown 1000 m up in open air.
- The detector runs on the sim's state, as the page runs it.

| Air65 freestyle (log 1) | Gyro shows | Before (per 16 ms frame) | After (4 ms sim clock) |
|---|---:|---:|---:|
| Roll | 10 | 10 | 10 |
| Front flip | 5 | 5 (as Flip) | 5 |
| Back flip | 5 | 2 (as Flip) | 4 |
| Yaw spin | 4-5 | 4 | 4 |
| Matty, Snapback, Cradle, Split-S | | 1 each | 1 each |
| Juicy Flick | | 2 | 2 |

The test requires each count within one of the log (yaw spins 3-6), and
passes.
- The back flips found are at 41.5, 42.8, 44.1 and 98.2 s. Before, the ones at
  44.1 s and 98.2 s got no label.
- The fifth back flip in the log (48.4 s) turns only 273° inside 1.2 s; its
  341° are spread over 2.3 s.
- The 66.5 s segment is a front flip by its window (310°), and Matty wins it.

| Fractal75 (hover and punch) | Gyro shows | Before | After |
|---|---:|---:|---:|
| Roll | 0 (four slow post-punch turnarounds) | 1 (144.4 s) | 0 |

On the replay, the turnaround that was a Roll reaches only 145° of roll inside
1.5 s.

### The same, on the logs' gyro attitude

This is the audit's method (section 4): attitude integrated from the logged
gyro. Before is the old detector at 60 Hz; after is the new one at 4 ms.

Air65 freestyle, held in place (no position):

| t0 (s) | pitch° | roll° | yaw° | Gyro shape | Before | After |
|---:|---:|---:|---:|---|---|---|
| 6.8, 11.0, 25.6, 27.7, 29.6, 33.3, 35.0, 36.3, 112.6, 116.1 | | ±348..376 | | roll ×10 | roll ×10 | roll ×10 |
| 16.5 | 378 | 1 | -1 | front flip | — | front flip |
| 18.8 | 314 | 1 | 0 | front flip | — | front flip |
| 22.0 | 355 | -1 | -1 | front flip | — | front flip |
| 109.6 | 338 | 3 | -1 | front flip | — | front flip |
| 111.1 | 333 | 0 | 1 | front flip | — | front flip |
| 66.5 | 247 | -105 | -50 | combined (310° in 1.2 s) | — | front flip |
| 40.7 | -376 | -3 | 0 | back flip | — | back flip |
| 42.1 | -345 | 0 | 0 | back flip | — | back flip |
| 43.3 | -392 | -1 | 0 | back flip | — | back flip |
| 48.4 | -341 | -64 | 2 | back flip, slow (271° in 1.2 s) | — | — |
| 94.7 | -370 | -53 | 8 | back flip (299° in 1.2 s) | — | — |
| 56.7 | -275 | 35 | 60 | slow, 4.5 s | — | — |
| 75.0, 77.6, 104.9, 106.9 | | | ±423..506 | yaw spin ×4 | yawspin ×4 | yawspin ×4 |
| 98.3 | 38 | 74 | -321 | yaw spin (crash, gyro clipped) | — | — |
| 72.3 / 89.0 / 120.5 | | | | | snapback / juicy / juicy | the same |

- **Held in place.** Before, held in place, no flip could score: `close` was
  0. Now every flip found by the window scores.
- **The two misses at 94.7 s and 48.4 s are honest misses.** The 94.7 s flip
  is 1° short of 300° in the gyro's 1.2 s window; the sim's replay of it makes
  303° and labels it. The 48.4 s flip is too slow.
- **Dead-reckoned** (velocity integrated from the accelerometer, a rough
  guess):
  - Before, it had Flip on 4 of the 5 front flips and Matty on the 18.8 s
    one; after, all 5 are front flips.
  - Back flips: 0 → 3, as held in place.
  - Matty, Split-S and Cradle as before.

Fractal75: the four turnarounds before and after, the same either way:

| t0 (s) | pitch° | roll° | yaw° | Best roll in 1.5 s | Before | After |
|---:|---:|---:|---:|---|---|---|
| 63.6 | -126 | -316 | 153 | 254° at 170 °/s | — | — |
| 97.4 | -231 | 268 | -198 | 158° at 105 °/s | — | — |
| 139.9 | -35 | -308 | 115 | 147° at 98 °/s | roll | — |
| 190.7 | -135 | -406 | 213 | 178° at 119 °/s | — | — |

### Tests

- **`tools/test_sim_tricks.mjs`:**
  - **Each trick type on the bf core.** 20 flights covering all 19 trick
    types, on sim-core with the owner's Air65 diff and sampled every 4 ms
    through the adapter. Each must be its one label, and the two flips must
    say front and back. Eighteen are the library's own maneuvers, sticks
    through the diff's rates. Two are the bf core's own:
    - the library's powerloops climb under 1.5 m at its throttle on the
      Air65, and full throttle loops;
    - its matty flips turn a full flip on Betaflight, where the js core lags,
      so the bf matty uses a shorter flip.
  - **Frame rate.** A flight advanced in 16 ms frames and in 80 ms frames
    gives the same labels and byte-identical segment features.
  - **The js library still passes.** The library flown on `QuadPhysics` passes
    unchanged, the powerloops included.
- **`tools/test_sim_tricks_logs.mjs`:** the two log replays above (2.7 s).
- **`tools/test_sim_tricks_debug.mjs`:** the overlay's copy of the classifier
  follows the new terms (the source-parse test and the 150k-segment replica
  check pass).

## 6. Fixes from flying: Trippy, Barani, Gap, the trick log

### The gap rule as it was

`stepDetector` (before this change) called a step a gap zone (`inGap`) when
the clearance scan found any of:
- walls on both x sides, each under 3.2 scene units (0.91 m) away and under
  7 (2.0 m) together;
- the same on z;
- **anything overhead within 14 scene units (4.0 m)** (`clr.up < GAP_UP_W`).

A box counted as a side when it overlapped the quad's height and its
position along the path within 0.45 scene units (13 cm). It counted as
overhead when it overlapped in x and z and sat more than 0.12 above.

A gap started in such a zone at more than 2.8 m/s. It scored on leaving the
zone if the quad had moved more than 4.2 scene units (1.2 m) through it at a
peak above 3.4 m/s, with no rotation open and a 2.2 s cooldown.

The overhead clause is what fired at random. In the House the ceiling is at
2.7 m, so every fast straight run indoors was in a gap zone. In the Rig and
the Warehouse (ceilings at 6 m) any flight above 2 m was in one, and so was
any run under the loft, a tower deck, a shelf or a table. The side clause
took openings up to 2 m wide (corridors, doorways), while the 3.4 m/s peak
missed slow passes through real slots.

On the bf core in the Rig, the old rule:
- scored a Gap flying under the loft's slab and out past its edge (4.5 m/s);
- scored nothing through the three crate slots at 3.2 m/s.

The new rule scores the reverse: the three crate slots, and nothing under the
loft.

### What changed

- **Gap, authored first.** The Rig (17), the House (3) and the archived
  Warehouse (`warehouse`, 50; The Warehouse, `depot`, got its own 28 later)
  carry their intentional gaps as volumes (`sim-maps.js` `mapGaps`,
  scene units, each with the axis it is flown along):
  - Rig: crate slots, pipe slits and riser slits, the tunnel, the loft hole;
  - House: the bookshelf gap, under the patio table (either way);
  - Warehouse: every rack's shelf levels, the gap, the Ion hoop.

  A pass goes in through one face across the axis and out through the
  opposite face; in or out through a side is a skim. With no authored volume
  near (0.3 m), the generic rule needs walls on both sides of the path, each
  within 2.5 frame widths (the page passes the quad's width: the Air65 is
  8.2 cm, so 0.21 m). It also needs at least 10 cm of the opening flown
  through and out the far end. A floor or ceiling is never a side. No speed
  floor.
- **Trippy**, by the owner's definition: at least 720° of yaw at 300 °/s or
  more while the path orbits a centre. The orbit's radius is 0.3-2.5 m (the
  path's curvature), its direction turns a full turn (360°) or more one way,
  at 1 m/s or more. The orbit is measured over the whole spin: out from the
  720° window for as long as the yaw keeps turning the same way at 80 % of
  300 °/s, since a full orbit usually takes longer than the 2.4 s that 720°
  needs.
  - **Yaw.** It is measured about the vertical: in a tilted spin the
    body-axis yaw sees only cos(tilt) of the turn.
  - **Upright or inverted.** An inverted spin that orbits is a Trippy (the
    old `trippy→ham` re-label is now `ham→trippy`).
  - **Pole bonus.** A pole or post (a collider at most 0.5 m across and 1 m
    tall) within 0.5 m of the orbit's centre earns 1.25× the points.
  - **In-place spins.** A spin in place by a pole, the old Trippy, is now a
    Yaw Spin.
- **Barani**, new (Novice, 100 / 125 indoors, above Flip's 50 / 75): at
  least 300° of pitch and 180 ± 45° of roll inside one 1.5 s window, ending
  upright. The overlay lists it among its candidates.
- **Copy trick log**: a button on the `?tricks=debug` overlay copies every
  attempt it logged, one JSON line each.

### Checks

- **bf core in the Rig** (sim-core with the Rig's colliders, the page's
  4 ms sampling):
  - A Trippy round the spin pole (a pilot holding 0.7 m round it in angle
    mode, yawing at 6.2 rad/s) scores Trippy with the pole bonus, clear of
    the pole.
  - A Barani (pitch to vertical, half twist, pitch to upright) scores
    Barani.
  - Through the crate slots: three Gaps, one per slot. Under the loft and out
    past its edge: none. Past the crate walls' open end (one side): none.
- **Volumes.** Every authored gap volume is clear of every collider and has
  a wall.
- **The owner's logs.** Replayed on the bf core, the counts are unchanged:
  rolls 10, front flips 5, back flips 4, yaw spins 4. On the Fractal75,
  nothing.
  - The segment at 66.5 s in the Air65 freestyle (Flip after #307, Matty when
    dead-reckoned) is now a Barani. On the logged gyro it turns 310° of pitch
    with a 180° roll inside 1.5 s and ends upright.
  - Neither log has a Trippy (no orbiting spins).

## 7. Fixes from the trick log: Powerloop, Trippy, long tricks

The owner flew 90 attempts in the Warehouse on the bf core with
`?tricks=debug` and copied the log. It is a fixture now
(`tools/fixtures/tricklog-depot-bf-1.jsonl.gz`, replayed by
`tools/test_sim_tricks_attempt_log.mjs`).

### What the log showed

- **Powerloops scored nothing.** Seq 4 (701° of pitch), 59 (606°) and 79
  (372°) are loops at 150-200°/s:
  - none turns 300° inside Flip's 1.2 s window (286°, 224°, 233°);
  - 4 and 59 also end 0.5-0.8 m above their entry, and the old rule wanted
    the path back at the entry height or below.
- **The trippy scored nothing.** Seq 22, 23 and 24 are one trippy cut into
  4.5 s segments. Each turns 460-590° about the vertical at 190-245°/s
  round a 1.3-1.7 m orbit, rolling 600-780°. The old rule wanted 720° at
  300°/s.
- **Long tricks were cut at 4.5 s**: the trippy above, and both double loops
  (dur 4.504, the cap).

### The fixes

- **Powerloop**, the owner's definition:
  - at least 300° of pitch inside its own window of up to 3.5 s
    (`LOOP_WIN_S`), not Flip's 1.2 s;
  - after its top the path comes back down to at most 1.5 m above the entry
    (`loopRet ≥ -1.5`); the climb (≥1.5 m) and the velocity's turn (≥270°,
    now the way the loop's pitch turns) stay;
  - loops are counted over the segment's whole turn of pitch the loop's way
    (`loopTot`): 600° or more is a **Double Powerloop**, then one more per
    further 360°. Each loop scores the Powerloop's 200 points (`bonus` of
    `scoreTrick`), and the pop says Double / Triple Powerloop.
- **Trippy**, the owner's definition: at least 360° about the vertical at
  150°/s or more while the path orbits 360° or more at a radius of
  0.3-2.5 m. No roll term, so a rolling trippy counts. The orbit is still
  measured over the whole spin, now while the yaw keeps 80 % of 150°/s, and
  it still needs to turn one way (80 % of its turning) at 1 m/s or more.
- **Long tricks**: a segment that reaches 4.5 s while turning about the
  vertical at Trippy's rate, or looping (300° in 3.5 s, the velocity turning
  with it), runs on while it keeps 80 % of that rate over the last 0.5 s,
  up to 10 s (`MANEUVER_SUSTAIN_S`). The history holds 10 s at 1 ms steps.

### The log, replayed

The log carries what each segment saw and every gate's value, but not the
new loop window. The replay rebuilds each maneuver's features from them
(checked against every logged gate value) and bounds the loop window from
below: for seq 4, 59 and 79 the pitch turned one way only (`pathP` =
`|pitch|`), so their whole turn is exact, and their last 3.5 s hold at least
531°, 425° and 372°.

- Seq 4, 59 and 79: Powerloop; 4 and 59 Double Powerloops.
- Seq 22, 23 and 24: Trippy.
- The 16 labels the log fired are unchanged.
- Two more change: seq 25, the same trippy's last 4.4 s, is a Trippy; seq
  75, a front loop of 309° that climbed 2.1 m and ended 0.5 m above its
  entry, is a Powerloop.
- The log has no traces, so the longer segments are not replayed: flown
  again, the spin of seq 22-25 would run on past 4.5 s (up to 10 s) while it
  keeps turning, and so would seq 4 and 59 while their pitch keeps turning.

A camera-lock orbit (one turn of yaw per orbit) at 150°/s or more inside
2.5 m is now a Trippy, as the definition says; wider or slower ones are not.

## 8. Ham Spin, the inverted yaw spin, from the second trick log

The owner flew a second log (89 attempts, Warehouse, bf core) and copied it
with "Copy trick log". It is a fixture now
(`tools/fixtures/tricklog-depot-bf-2.jsonl.gz`, verbatim), replayed with the
first by `tools/test_sim_tricks_attempt_log.mjs`.

### What the log showed

- **The inverted yaw spins scored nothing, or a Flip.** Seq 9, 20, 26 and 77
  are a half flip in, a yaw while inverted and a half flip out: 331-383° of
  pitch, 304-318° of turn about the vertical, below up-Z -0.35 for 56-67 %
  of the segment, upright at both ends. Ham wanted the pitch under 69° and
  the craft inverted the whole time, so it never fired; seq 26 scored Flip
  (301° of pitch in 1.2 s).
- **Body yaw would not do.** Seq 9 turned 228° of body yaw in all and seq 20
  289°, but 318° and 311° about the vertical: yaw made while tilted, then
  pitched round, turns the heading further than the yaw axis does.

### The fix

- **Ham Spin**, the owner's definition: ≥300° of yaw counted only while
  inverted, up-Z below -0.5 (`HAM_UPZ`, `HAM_MIN`). The yaw is the turn
  about the vertical, as for Trippy (`invYaw`: the largest one-way turn of
  that sum, over the steps past up-Z -0.5). The half flips in and out turn
  little about the vertical and count only while past -0.5, so they are
  allowed, and the maneuver is one Ham (300 points), not a Flip. Ham's old
  terms (≥360° of body yaw in 1.8 s, pitch and roll small, inverted the
  whole time) are gone; an in-place inverted spin still is a Ham.
- **Re-labels:** an inverted spin that orbits is a Trippy (as before); a
  full Roll (≥300° in 1.5 s at ≥250°/s) that also turned about the
  vertical is a Roll. Log 1's seq 42 is such a roll: 318° about the
  vertical, 372° of roll.
- **The overlay** shows Ham's one gate (`invYaw`) and logs `invYawDeg` and
  `inv50` (the share of the segment past up-Z -0.5), so the next log
  replays it exactly.

### Flown

On both cores (`tools/test_sim_tricks.mjs`): a half back flip at 600°/s,
330° of yaw while inverted and a half flip out is one Ham, front or back;
260° of yaw is a Flip; with the yaw run 0.1-0.15 s into each flip,
340-350° of stick yaw turns only 190-275° about the vertical and it is a
Flip. In all
eight flights the turn past up-Z -0.5 comes within 5° of the segment's
whole turn about the vertical (`v.yawSpan`).

### The logs, replayed

Both logs predate the inverted turn. A segment that never went below up-Z
-0.5 has none, exactly. For the others the replay takes the segment's whole
turn about the vertical (the logged `vyawDeg`, its largest in 2.4 s), which
is what the flights above show for a half flip, a yaw and a half flip.

- Log 2: seq 9, 20, 26 and 77 are Ham Spins; seq 29 and 30 Trippy; seq 4 a
  Powerloop (554° of pitch, one loop).
- Of the 30 labels the two logs fired, one changes: log 2's seq 26, Flip,
  is a Ham Spin.
- Five unlabelled maneuvers change:
  - log 1's seq 12, 40 and 67 are Ham Spins: back flips of 335-423° with
    328-415° of yaw and 313-321° about the vertical, the same maneuver;
  - log 2's seq 82 and 84 are Ham by the estimate only: one tumble of 7.8 s
    (pitch, roll and yaw together, gyro peaks of 2500-5000°/s) that turned
    339° and 343° about the vertical. 84 was below up-Z -0.35 for 0.39 s,
    so it likely turned far less while inverted.
- The Air65 and Fractal75 replays (`tools/test_sim_tricks_logs.mjs`) give
  the same labels at the same times.

The owner's spins sit near the line: 304-318° about the vertical, and seq
26 and 77 at 305° and 304°. Flown, the inverted part comes 0-4° under the
whole turn, so a spin of 300-305° can fall either side of 300.

## 9. The phase matcher: the owner's tricks as ordered phases

The owner defined Maverick, Matty, Half Matty, Half Mavvy and Immelmann as
phase sequences, and asked for one matcher in `sim-tricks.js` with Split-S,
Powerloop and Flip re-expressed through it, firing exactly where they did on
both owner logs.

### The matcher

- **Phases** (`PHASE_SPECS`): a turn about one axis (pitch, roll or the turn
  about the vertical), a way (pitch back = nose up, the Powerloop's way;
  forward = nose down) and a size (180 ± 45° unless the trick says
  otherwise); optionally a climb, an end state (upright, inverted) and an
  object over (below the quad at or before the phase's top) or under /
  through (after it: one above, or an authored gap passed).
- **Between the phases**: before the first and after the last, pitch and
  roll turn at most 45°; inside a phase the other turns at most 45°, and
  its own axis turns back against its way at most 45°. Without that last
  rule a phase could end early and leave its extra turn in the next (a
  210° bound would not bite).
- **The whole segment**: end state, heading change, climb or drop from entry
  to exit, and the Maverick's tail (the last stretch flown back towards the
  entry against the nose, velocity·nose ≤ −0.3).
- **The search** (`measureSpec`): each phase's bounds in the segment's
  history (now 12 columns a row: altitude, up-Z, velocity·nose, the velocity
  along the entry's direction, the objects at hand, the gaps passed), on at
  most 200 rows, best first; ties go to the bounds that leave the least
  turning outside and across the phases. One segment of at most 4.5 s.
  Worst case 1.3 ms at a segment's end on a 4.4 s tumble.
- **The score** (0–1) is each trick's one term in `classifyFeat`
  (`f.phFlip` … `f.phHMavvy`). The overlay explains a miss by the trick's
  segment terms and how many phases matched, and logs every trick's
  measured phases (`phases`) and scores (`saw.ph`), so the next log
  replays them exactly.

### The tricks

- **Flip** and **Powerloop**: one phase, the largest turn of pitch inside
  1.2 s and 3.5 s, with their roll, yaw and path terms. **Split-S**: a roll
  of 103–258°, then a back pitch of 69–258°, with its drop, order and
  flying-with-the-nose terms. Their scores are their old terms exactly
  (tested on 4000 random segments).
- **Maverick**: back 150–210° climbing 1 m to an inverted top, forward
  ≥60°, then back towards the entry against the nose for 0.3 s. Out through
  the authored gap it came in by: 1.25× points (`MAV_GAP_MUL`).
- **Matty**: forward ≥300° climbing 1 m over an object, down behind and
  under or through it, upright. Without the object it is a Flip.
- **Half Matty**: forward 180 ± 45° climbing 1 m over the object, ending
  inverted.
- **Half Mavvy** (new, 400, Intermediate, above Maverick and Matty): back
  60–225° climbing 1 m, a roll of 180 ± 45°, forward 60–225° down under or
  through the object, upright. As written (back ~180, roll 180, forward
  ~180, upright) it cannot happen: the three compose to a plain half roll,
  inverted, facing the entry way. The owner's account (roll to inverted,
  then a slow forward pitch blind through the object like a Matty) holds
  when the two pitches add to about 180°: a pull to the vertical, the roll
  there, the fall over the other way. Upright needs 120–240° between them.
- **Immelmann** (new, 100, Beginner, the Split-S's tier): back 180 ± 45°
  climbing 1 m, a roll of 180 ± 45°, upright, the heading reversed (≥135°),
  out higher than in. It scores above Snapback where both match.

### Flown

On the bf core (`tools/test_sim_tricks.mjs`), each the trick and its near
miss not:

| Trick | Phases measured | Near miss |
|---|---|---|
| Maverick | back 181° (climb 1.36 m, inverted), forward 154°, 0.96 s against the nose; through a gap and back out: the bonus | back about 120°: nothing |
| Matty | forward 328° (climb 1.77 m), over the bar and under it | over a solid block, or open air: Flip |
| Half Matty | forward 181° (climb 1.78 m), over the bar, inverted | open air: nothing |
| Half Mavvy | back 72° (climb 1.09 m), roll 174°, forward 76° under the bar, upright | no bar: nothing; back 180, roll, forward 180: ends inverted |
| Immelmann | back 182° (climb 1.34 m), roll 172°, heading 179°, out 0.89 m higher | the same turns sinking: Snapback |

On the js core the library has three of each (two Half Mavvies, the roll
either way) and pilot traces of the Matty and the Maverick (Actual and KISS
rates, noisy sticks).

### The logs, replayed

Neither log has the matcher's phases. The replay scores Flip and Powerloop
on their logged windows and Split-S on the whole roll and net pitch, which
are their old terms exactly; the others are estimated from the logged
totals (back B and forward F from the pitch's whole turn and net, the roll's
whole turn, the climb as the top above the entry, objects over and under on
any step; the tail only when the segment flew against the nose more than
with it).

- Flip (log 1 seq 7, 86; log 2 seq 55, 67, 78), Split-S (log 1 seq 19, log 2
  seq 19) and the Powerloops (log 1 seq 4, 59, 75, 79; log 2 seq 4) fire
  exactly where they did.
- Eight labels change, all fired ones:
  - log 1 seq 14 and 21, log 2 seq 51 and 71, Maverick: none topped out
    inverted after 150–210° back (back 117°, 260°, 63°, 85°; 14, 51 and 71
    never went inverted). No label.
  - log 1 seq 33, Matty: 202° of forward pitch, no climb. No label.
  - log 1 seq 80, Snapback: back 171°, roll 163°, a climb of 1.26 m, out
    0.26 m higher, heading 168°. An Immelmann (by the estimate: the climb
    is the top above the entry, not measured in the half loop).
  - log 1 seq 82 and log 2 seq 73, Half Matty: a half roll then a forward
    pitch, the old Half Matty. Not the owner's (a forward half loop over an
    object ending inverted): 82 is a Cradle, its next best, 73 nothing.
- The two Matties that stay (log 1 seq 49, log 2 seq 16) are forward loops
  of 321° and 301° climbing 3.6 and 2.0 m, over an object and under one, by
  the estimate.
- The Air65 and Fractal75 replays (`tools/test_sim_tricks_logs.mjs`) give
  the same labels at the same times as before.

## 10. The third trick log: the owner's tricks as flown, and compound tricks

The owner flew a third log (68 attempts, Warehouse, bf core) after the phase
matcher shipped, in this order: Immelmanns (28-48 s), Half Mavvies
(57-70 s), Matties (113-124 s), Mavericks (148-153 s). It is a fixture now
(`tools/fixtures/tricklog-depot-bf-3.jsonl.gz`, verbatim), replayed with the
other two.

### What the log showed

- **The Immelmanns scored** (seq 6, 10, 18): 3 of 3.
- **The Mavericks split in two and scored Cradle.** At 151.4 + 152.0: seq 65
  pulls back 138° (never inverted: up-Z no lower than 0.32), and 0.08 s later
  seq 66 pushes 131° forward, flying against the nose (0.87). Alone, the push
  is a Cradle. At 148.2: seq 61 pulls back about 152° and pitches forward,
  seq 62 pulls 27° climbing, seq 63 pushes 121° against the nose; the pauses
  0.57 and 0.07 s. The owner's Maverick does not go inverted, and pauses.
- **The Matties climbed before the flip, not in it** (seq 50, 53): 286° and
  296° of forward pitch over an object, against the nose (0.80), but rising
  0.26 and 0.10 m inside the segment. The climb is in the second before.
- **The Half Mavvies scored Barani** (seq 20, 27): a pull-up, forward pitch,
  a half roll, forward pitch on to upright: 427° and 364° forward net, roll
  203° and 179°, climbing 6.6 and 5.3 m over 3.1 s. The flip-and-twist fits
  a Barani's 1.5 s window; nothing said a Barani is low.

### The changes

- **Compound tricks** (`mergeFeat`, `MERGE_GAP_S` = 0.8 s): the detector
  keeps one history across consecutive segments while each pause is under
  0.8 s and none of them scored, and when a segment finishes it scores the
  matcher's tricks (all but Flip, Powerloop and Split-S) over the run from
  each earlier segment's start, at most 4.5 s. A match stands over the
  segment's own label unless that is a matcher trick ranked above it.
- **Maverick**, as the owner flies it: a pull back of 120-225° climbing 1 m
  (the 138° pull), forward 60° or more, then 0.3 s against the nose; no
  inverted top.
- **Matty**, as the owner flies it: 250-400° of forward pitch over an object,
  against the nose half the time or more (or of the inverted part), upright,
  climbed into: its top 1 m or more above the altitude 1.0 s before the
  maneuver began (an altitude ring, `ALT_RING`), and no lower at the start
  than then. Under or through the object is no longer asked (seq 50 passed
  over nothing below it afterwards).
- **Half Mavvy**, as the owner flies it: forward, a roll of 180 ± 45° between
  the halves, forward on to upright; 330-450° forward net, a climb of 3 m,
  2 s or longer. The pull-up before it may turn 120°, the pitch may run on
  through the roll (90°). The previous Half Mavvy (pull to the vertical,
  half roll, fall over the other way) is gone.
- **Barani** climbs under 2 m. Its flip and twist were already inside 1.5 s.
  (A segment limit of 1.5 s would have turned the Air65 log's Barani at
  69.55 s, a longer segment, into a Flip.)
- A phase's **climb** is from its low: a dive and a pull climbs from the
  dive's bottom (the Maverick at 151.4 dived 3.3 m first).
- The overlay logs each merge (`merged`: the trick, the segments, the
  seconds, this one alone) and `saw.alt1s`.

### Flown

On the bf core (`tools/test_sim_tricks.mjs`):

- A Maverick flown as a pull (137°), a pause (0.42 s to settle, 0.28 s more)
  and a push (132° against the nose): one Maverick, merged from 2 segments;
  the push alone is a Cradle and does not fire. With 1.08 s between them:
  a Cradle, no Maverick.
- A Matty punched into: 328° forward over the bar, upright, against the nose
  0.89. The same over a solid block: still a Matty. In open air, or without
  the punch (topping out level with the entry over a block): a Flip.
- The owner's Half Mavvy: 363° forward net, roll 178°, climbing 4.0 m over
  2.4 s, upright. The library's quick, low Barani is still a Barani.

### The logs, replayed

The replay (`replayLog`) scores each log as the detector does now, merges
included. Logs before the matcher have no phases, and log 3's were the old
definitions': the replay estimates the changed tricks from the logged totals
(the Matty's climb from the records around 1.0 s before; merges for the
pitch-only Maverick and Matty), and replays Flip, Powerloop, Split-S and
Immelmann as logged.

- **Log 3**: six labels change, the owner's six. Seq 20 and 27 Barani to
  Half Mavvy; seq 50 and 53 nothing to Matty (climbed 1.2 and 1.7 m into
  them); seq 63 Cradle to Maverick (merged with 61 and 62); seq 66 Cradle to
  Maverick (merged with 65). The Immelmanns stay. Seq 56 (forward 260° net
  with a half roll and 85° back inside it, cut at 4.5 s) is not a Matty.
- **Logs 1 and 2**: unchanged. Two Flip and Powerloop segments there (log 1
  seq 7 and 75) fit the new Matty but for the climb: each came down into
  the flip and climbed inside it, so they stay a Flip and a Powerloop.
- The Air65 and Fractal75 replays (`tools/test_sim_tricks_logs.mjs`) give
  the same labels at the same times as before.

## 11. The fourth trick log: the owner's Baranis

The owner flew a Barani log (11 attempts, Warehouse, bf core): Baranis at
28.6, 34.2 and 38.1 s. It is a fixture now
(`tools/fixtures/tricklog-depot-bf-4.jsonl.gz`, verbatim).

### What the log showed

- **The Barani's terms read 0 on every segment** (`baraniPitchDeg`,
  `baraniTwistDeg`). The detector looked for a Barani only where a 1.5 s
  window held 300° of **net** pitch, and counted **roll** alone as the twist.
  None of the three had that:
  - 28.6 and 34.2 s twisted by **yaw** (202° and 184°, roll 22° and 28°).
    A half twist turns the body round, so the flip that goes on pitches the
    body the other way: net pitch −8° and −51° of 466° and 397° turned.
    Each way turned under 300° (back 237 and 224, forward 229 and 173).
  - 38.1 s turned 299° of pitch one way with a roll of 180°, but over 3.3 s
    (its 1.2 s window held 220°), and ended at up-Z 0.595, under the
    Barani's 0.6.
- **34.2 s fired Maverick**: back 224° climbing 5.7 m, forward 173°, 0.93 s
  against the nose, with the yaw of 184° between: a Barani twisted by yaw
  at its top pitches the body as a Maverick does.

### The changes

- **Barani**, as the owner flies it: ≥300° of **pitch path** (faded over
  20°) with a **half twist of 180 ± 45° inside it**, ending upright (up-Z
  0.5, as the Half Mavvy's and the Immelmann's). Any climb (the 2 m limit is
  gone), any time (the 1.5 s window too). `baraniWithin` finds the stretch
  of the segment (ends on every 200th row) that scores best, the twist inside
  the pitch: 60° or more of pitch path before the twist is half done, and
  after.
- **The twist**: a new history column, each step's turn about the **body
  axis nearest the flight path**, roll (the nose) or yaw (the up axis). At
  under 3 m/s (`TWIST_SPD`) the path is no direction to speak of, and the
  axis turning faster counts. The twist is the body rate's own way: signed
  along the path, a yaw at the top of a vertical punch turned back on itself
  as the velocity reversed (186° read 58°, flown).
- **Maverick**: no twist (`still`): across its phases the roll and the yaw
  each turn under 60° (the owner's uses no yaw: a pull back to start the
  loop, a sharp push forward while it floats on backwards). Ends travelling
  against the nose, as before. The owner, after: it **drops back under or
  through an object**, so the push and glide back must be near one (within
  2 m, the clearance scan's `near`, a new history flag `PH_NEAR`) for a
  quarter of their steps or more, or go back out through an authored gap
  (`near`). Log 3's Mavericks were near one for 95-100 % of theirs.
- **Half Mavvy** goes **through an object**: under one (an object above,
  within 2.3 m) a quarter of the maneuver or more, and flown against the
  nose 0.3 of the time or more after the roll (a phase's `ag`). Without
  it, the same flight is a Barani.
- The record logs the segment's twist (`saw.twistDeg`), each phase's
  against share (`ag`) and the Maverick's twist (`stillDeg`).

### Flown

On the bf core (`tools/test_sim_tricks.mjs`):

- The 28.6/34.2 s Barani: a punch, a half flip back, a yaw of 186° falling
  inverted, a half flip on (forward in the body): Barani, net pitch about 0,
  360° of path; not a Maverick.
- The 38.1 s Barani: fast forward, a front flip past inverted, a half roll
  there, on to upright: Barani.
- The bf Maverick with a 181° yaw at its top: Barani, the Maverick's phases
  there but its twist 181°. With 41° of yaw: a Maverick still.
- The bf Maverick drops back under a bar (near it 0.4 of its push and
  glide): a Maverick; in open air, not one; in and back out through an
  authored gap, a Maverick with the bonus. The library's and the pilot
  traces' Mavericks fly beside a wall 1 m off their path (the js `mav-gap`
  passes its gap during the pull only, so it has the wall too).
- The Half Mavvy under a slab 1 m above its climb: Half Mavvy (under it 42 %
  of the time). The same flight in open air: Barani.
- The js library's Barani rolled nose down while its thrust carried it along
  its up axis: by the owner's twist that roll turns across the path, and it
  read a Flip. Its Baranis twist by yaw there now, and two fly the 38.1 s
  roll Barani. Its Half Mavvies fly under the slab; one more flies it in open
  air, a Barani.

### The logs, replayed

The logs predate the twist: the replay (`baraniFrom`) takes the segment's
pitch path, and for the twist the roll whole or the yaw as far as the turn
about the vertical it made (a twist by yaw is made with the up axis along
the path, punched up or falling inverted, so it turns the heading about as
far; a yaw made on its side turns it little), the larger. Whether the twist
was inside the pitch is not in the logs: taken as inside. Log 4 was flown
under the compound tricks' definitions: its Maverick and Half Mavvy scores
replay as logged, times the twist and object terms.

- **Log 4**: 28.6, 34.2 and 38.1 s are Baranis (twisted by yaw, yaw and
  roll); 34.2 s is not a Maverick (yaw 184°). Seq 4 (23.9 s, not labelled by
  the owner) reads Barani too: back about 190°, a yaw of 187° (the heading
  turned 160°), forward 244°, up-Z 0.66 at the end.
- The Maverick's object moves no label: log 3's two Mavericks stay (their
  records within 2 m of an object 0.95-1.0 of their steps), logs 1 and 2
  have none left.
- **Logs 1-3**: three labels move, none of them fired before, all to
  Barani by the estimate:
  - log 2 seq 33 and 40 (82.6 and 91.4 s): back about 240° and 200°, a yaw
    of 165° and 171° (the heading turned as far), forward, upright. The
    shape of the 34.2 s Barani, flown in the inverted yaw spin log.
  - log 3 seq 56 (124.0 s, flown as a Matty, which it is not): 429° of
    pitch path with a roll of 171°, upright. The roll came 2.9 s after the
    pitch's quarter turn; the detector also asks that the twist be inside
    the pitch, which the log cannot show.
  - Everything else is unchanged: log 1 entirely; log 2's Ham Spins (seq 9
    yawed 227°, over the band) and its Flip seq 67 (a yaw of 159° that turned
    the heading 80°, made on its side); log 3's Half Mavvies (under an object
    0.44 and 0.28 of the time).
- The Air65 and Fractal75 replays (`tools/test_sim_tricks_logs.mjs`) give
  the same labels as before.

## 12. The Acro flights of 2026-12-23: false Matties, unpaid flips

Two Acro runs by the owner (Depot, Bando), saved with SAVE TRICK LOG and
replayed. The moments are in `tools/fixtures/acro-20261223.clips.json.gz`
(cut by `tools/cut_trick_clips.mjs`) and flown again by
`tools/test_sim_tricks_acro.mjs`.

| Moment | What it was | Before | Now (Acro) |
|---|---|---|---|
| Depot 28.9 s | Matty round the catwalk | Matty | Matty (back under it, backwards) |
| Depot 48.0 s | front flip stalled over the stairs | Matty | Front Flip (left forwards, never under) |
| Bando 13.4 s | front flip stalled over nothing | Front Flip | Front Flip |
| Depot 22.1 s | slow back flip, 300° in 1.50 s | nothing | Back Flip |
| Bando 58.1 s | slow back flip, 300° in 1.97 s | nothing | Back Flip |
| Bando 3.9 s | half flip, a full roll, half flip | nothing | nothing, and never a Flip |

Time upside down: clean flips 0.25-0.50 s, stalled 0.65 and 0.70 s, slow 0.67
and 1.08 s. The cap is 1.2 s. The three maneuvers with a roll or a yaw spin
inside turned 188-330° on that axis; the slow flips rolled 31° at the most
in the 300° that made them Flips.

The Bando back flip ended at 9.7 s and popped at 12.9: it had waited for a
loop round a beam it never flew. On Acro it pops at 11.2 s (1.5 s at the
most). The rest of the two flights' calls stand.

Three more runs were flown on the first build of these rules (Depot, Bando,
Playground; `acro-20261223b.clips.json.gz`). That build asked a Matty to leave
at 1 m/s backwards, and judged it when its segment ended. It called nine Mattys
Front Flips or nothing: a slow one (near 0 m/s as the flip ended), and those
flown straight into the next trick, whose segment ended on something else. The
rule is now the pass back under the object, judged there:

| Moment | Object | Logged | Now |
|---|---|---|---|
| Depot 12.0 s | the deck, slowly | Front Flip | Matty |
| Depot 24.8 s | the hanging wall | Front Flip | Matty |
| Bando 38.8 s | the upper floor's edge | Front Flip | Matty |
| Playground 5.9, 49.8 s | the slide | Front Flip | Matty |
| Playground 17.9 s | the monkey bars | Front Flip | Matty |
| Playground 36.9, 39.8, 42.5 s | the swing frame | two Front Flips | three Mattys |
| Playground 56.4 s | over the slide, never under | Front Flip | Front Flip |
| Bando 19.3 s | none | Front Flip | Front Flip |

From last over the object to back under it: 0.72-1.90 s in all fourteen.

Three more runs on that build (two Playground, one Bando;
`acro-20261223c.clips.json.gz`). One Matty, back under the parasol's rim at
5.6 m/s 0.80 s after it, was tilted 60.07 degrees there and the pass asked for
60 or less, so it was a Front Flip 2.2 s later. The limit is now 70. A
Front Flip that stopped 0.86 m short of the rim, one that hit a rail 4 cm short
and one that hit a wall are none, as before.

Bando 15.2 and 17.9 s of the third run are Mattys round the dead tree, whose
trunk and branches are 13 boxes: under one branch and over another were
not one object. The tree is now one. Over the eight flights no other call
moved.

Side Loops: the owner has flown none round an object yet. The one the
eight flights logged (Bando 9.3 s, third run) was a half loop with a twisted
roll out of it, then a hit that tumbled the quad; it is nothing now.

The Half Matty rolled or pitched out of at once, and an Immelmann that climbs
0.5-1 m, come from scripted flights: the eight logs hold neither, and no call in
them moved. (Since 2026-12-23 that Half Matty is Angle's alone:
docs/sim-tricks.md, "Split-S vs Half Matty".)

Joined tricks, from the same eight flights (`acro-20261223d.clips.json.gz`):

| Moment | What it was | Before | Now (Acro) |
|---|---|---|---|
| Bando 3.9 s | half flip, a full roll, half flip | nothing | Rubik's Cube |
| Bando 19.3 s (2nd) | a roll with a soft finish, 243°/s to its end | nothing | Roll |
| Bando 41.6 s (2nd) | the same, then a banked turn of 140° | nothing | Roll |
| Playground 43.7 s | the same | nothing | Roll |
| Bando 19.1 s (3rd) | the same | nothing | Roll |
| Depot 8.0 s (2nd) | a slow back flip straight into a Matty | Matty | Back Flip, Matty |
| Playground 14.0 s | the same | Matty | Back Flip, Matty |
| Playground 7.8 s (4th) | a stalled front flip, levelled out late, then a roll | Roll | Front Flip, Roll |
