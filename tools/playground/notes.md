# The Playground: Part 0 design report

Date: 2026-12-01. Status: a design only. Nothing in `files` has changed: no worktree, no branch, no commit.

**Files in this folder:**

| File | What |
|---|---|
| `plan.png` / `.svg` | Top-down plan, to scale (1 m = 26 px), every feature labelled |
| `sections.png` / `.svg` | Side view: sections A-A, B-B and C-C (1 m = 30 px) |
| `lines.png` / `.svg` | The three example lines on the plan |
| `layout.py` | The layout as data, the slide and dive models, and checks against the detectors' rules. It writes `layout.json` and `checks.md` |
| `render.py`, `draw.py` | Draw the images from `layout.py`. Only the labels are placed by hand |
| `colour.py` → `colour.md` | Palette distance to every reserved colour, and contrast tables |
| `checks.md` | Generated: counts, authoring rules, posts, loop objects, all 118 gap volumes, slides, dives, line clearance |
| `readers/*.md` | The seven code-reading reports this design rests on, with file:line cites |
| `review.md` | The adversarial review of the first draft: 47 findings, each with a skeptic's verdict |

**Coordinates.** Metres; x east, y up, z south; north is −z; the floor is y = 0. These are the axes of the data-driven maps, in the House/Bando record shape `{min:[x,y,z], max:[x,y,z]}`, plus a `ramp` record.

**Scale.** The Air65: wheelbase 0.065 m, duct radius 0.0181 m, footprint about 0.10 m. The yard's sizing rule exists only for the 75; applied to the 65 it gives that footprint.

---

## 1. Plan and side view

![plan](plan.png)

![sections](sections.png)

**Footprint and boundary.**
- **Play area:** 44 × 30 m inside a hedge 1.0 m tall and 0.6 m thick.
- **Soft bounds:** 3 m past the hedge (x ±25, z ±18), with a **16 m ceiling** (the dives need it, §3). Leaving them toasts TURN BACK.
- **Respawn bounds:** a further 3 m out. Crossing them resets the quad. This is the House yard's rule, generalised (§5).
- **Position limit:** every collider is within 22.6 m of the origin; room poses clamp at ±36.6 m.

**Heights at a glance.**

| | m |
|---|---|
| Loop objects, clear underneath | 0.8 (H1), 1.2 (arch A2), 1.5 (H2, bridge deck), 1.6 (arch A1), 2.32 (monkey ladder), 2.5 (H3, swing beam), 2.2-3.0 (flower heads), 3.5 / 4.6 / 5.7 (parasols) |
| Tower | decks 1.6, 3.1 and 4.6; crown 6.4-6.6; mast to 8.6 |
| Dive roll-in | 12-13 m with a full punch; 10.3 m at half throttle (§3) |
| Stacks | slots 0.38-0.98, 1.06-1.66 and 1.74-2.34; frame top 2.42 |

**Zones** (north up):
- **NW:** the pond, with the bridge across it and reeds on its south-east bank.
- **N:** the tower. The bridge leaves it west at 1.6 m, the open slide east at 3.1 m and the tube slide south at 4.6 m.
- **NE:** three parasols, stepped 3.5, 4.6 and 5.7 m. The cactus garden is south of them.
- **Centre:** the open plaza, with the portal arches, a second reed cluster and two single reeds.
- **SW:** the giant flowers, and the hop-bar trio at 0.8, 1.5 and 2.5 m.
- **S:** the start pad, the culvert straight ahead of it, and the peek panel.
- **SE:** the monkey-bar stack, the climbing cube and the swing frame.

**Not a copy of either photo.**
- The canopies are square, open, cross-spoked frames at three heights.
- There is no heron slide.
- The "wavy posts" are reeds at a pond.
- The ground bands are blue and lilac, not green (§7 says why).
- The House yard already has a small domestic slide, tube, monkey bars, jungle gym, swing and pool. The Playground is a public park at 3 to 5 times that scale, with smooth slides.

---

## 2. Feature list

| Feature | Size | Tricks it is for |
|---|---|---|
| **Lookout tower** | 2.4 × 2.4 m; decks 1.6/3.1/4.6; crown 6.6; mast 8.6; 1.2 m chimney through every level | Mast dive (D1); Cradle/Trippy round the mast at 7-8.6 m; chimney climb and drop through 4 hatch gaps (**not** a scoring Dive, §3); fly-through base |
| **Walkway bridge** | 15.9 × 1.2 m deck, underside 1.5 m; railings to 2.56 m with 0.42/0.38 m slots; 4 pier pairs; stairs at the west end; about 11 m over water | Powerloop/Barani/Maverick round the deck; Matty over the rail then back under; underpass through 4 pier gates into the tower base; 32 railing-slot gaps |
| **Pond** | 11 × 7.6 m ellipse; water 0-0.06 m, a hazard volume, not a collider; 3 lily pads 0.6 m | Splash risk; skim spray; lily-pad landings |
| **Open steel slide** | bed 0.9 m, lips 0.25 m; 3.1 m deck to a 0.27 m lip; 40/32/26/21/12°; 5.2 m of run | Slide down it motors-off (it leaves the lip moving, §4); under-slide gap 1.8 × 1.58 m; bed skims |
| **Tube slide** | bore 0.62 × 0.62 m measured across the slope, drawn as a rounded square; 4.6 m deck to a 0.41 m mouth, then a 0.5 m open tray; 30/26/22/18°; **9.5 m on the slope, the longest tunnel** | Fly in at the mouth and climb it to the 4.6 m deck; slide down it; Proximity held off along the bore by 17 gap volumes (§9 Q6) |
| **Parasols** P1/P2/P3 | 3.6 m square frames on 0.30 m columns; undersides 3.5/4.6/5.7 m; four 1.64 m windows each | Powerloop round a canopy rim, in a lane beside the column; Matty over then back under; window dive D2 (P3); 12 window gaps; Cradle/Orbit round the columns |
| **Hop bars** H1/H2/H3 | 2.4 m bars, 0.08 m; clear 0.8/1.5/2.5 m; 6 m apart | Powerloop, Barani, Maverick at the three heights; Matty |
| **Monkey-bar stack** (two TGS) | two end frames 3.6 m apart, each a triple gate stack: openings 0.711 m square at 0.06 / 0.83 / 1.60 m, bars 0.06 m, 2.373 m tall; monkey-bar ladder across the tops, rungs 0.40 m apart (0.34 m gaps) | 6 TGS openings (in low, out high), 7 rung gaps, loop over the ladder, under-ladder corridor (0.711 m wide) |
| **Stack tower** (four TGS; was the climbing cube) | 0.911 m square, 2.373 m tall, at (16.3, 0): a TGS on every face round an open 0.711 m shaft | In one face, out any other at any level (12 openings); in line with the swing bay |
| **Swing frame** | 6.7 m beam, underside 2.5 m; swings in the outer bays; middle bay open 2.08 m | Powerloop/Barani/Maverick round the beam through the open bay; Matty |
| **Portal arches** | 3 arches on a curve, openings 1.6/1.2/0.8 m | Three gap sizes in one run; loops over the tops (apex at least 2 m above the pass under, as for every loop) |
| **Giant flowers** | 4 stems 0.12 m, 2.2-3.0 m; 1.0 m heads (a plus of two boxes) | Trippy/Orbit with the pole bonus, Cradle, full-size loops round the heads in a lane beside the stem, slalom |
| **Reeds (wavy posts)** | 9 on the pond bank, 7 on the plaza, 2 singles; 0.16-0.22 m, 1.2-2.5 m; **one straight collider each, with the wave drawn inside it** | Cradle, Trippy, Orbit (pole bonus), weaves |
| **Cacti** | 3 trunks 0.40 m, 2.6/3.0/3.4 m, two arms each | Cradle/Trippy with arms to dodge, Orbits |
| **Culvert** | 3.0 m box culvert, bore 0.8 × 0.8 m | The first gap off the pad. Its gap volume runs the whole bore, which holds Proximity off |
| **Peek panel** | 4.0 × 2.0 m wall, holes 0.30/0.45/0.60 m at 1.0 m | Gap passes at three widths |
| **Park trees** | 4 trunks 0.35 m to 2.4 m, canopy 3.0 m to 4.6 m | Orbit/Cradle under a canopy; dark backdrop for gates (§7) |
| **Hedge** | 1.0 m | A boundary you can hop |

**Counts (generated, `checks.md`).**
- **Core list:** 293 colliders, 259 boxes + 34 ramps.
- **Detector list:** 703, which is 259 boxes + 444 ramp proxy slices (§4).
- **Gap volumes:** 118.
- **Colours on colliders:** 11.
- **Posts:** 33 placed on purpose, and all pass `isPost` on the detector list: the mast, 3 columns, 3 cacti, 4 flowers, 18 reeds and 4 trunks.

**Gap widths:** 0.30, 0.34, 0.38/0.42 (railing), 0.45, 0.60, 0.62 (tube), 0.80, 1.0-1.05, 1.2, 1.6, 1.64, 2.08 m.

### What the checks enforce (`layout.py`, rules from `readers/tricks.md` and the review)

- **Authoring rules** (core list; sim-core issue #5): every box is at least 6 cm, and ramps are measured across the slope. Everything sits on the ground or at least 15 cm up. No slot is 10 cm or less. **None broken.**
- **Posts** (detector list, `groupBoxes` + `isPost`): every post is one straight box no wider than 0.5 m. Arms, heads and spokes overlap it by less than 80%, so they don't merge.
- **Loop same object.** This is `sameBoxAt`, taken directly against the box the quad passes under, as the code does it.
  - The bars are 6 m apart, and the parasols differ by 1.1 m in height, so neither merges.
  - No ground box is within 2 m of the 0.8 m bar.
  - The bridge deck is one box per span, and the top rail sits within 1.0 m of the deck, so the railing is part of the deck's object.
  - **One join is deliberate:** the bridge's east span and the tower's 1.6 m deck are one object, because they are joined.
- **Loop room:** 1.5 m out either side and 1.5 m over the top, from 2.5 m under the underside up. Every box outside the object counts as an intruder, own feature included (the first draft skipped own-feature boxes). Parasol and flower loops are declared in a lane beside the column or stem. **No intruders.**
- **Gap volumes:** the repo's rule (`tools/test_sim_tricks.mjs`), run on the detector list, proxies included: no AABB overlap, a wall on a side, a unique name, depth ≥ 0.10 m. **All 118 pass.** The railings are 0.10 m thick so that their slots are deep enough.
- **Lines:** plan clearance from every segment to standing posts, stems, legs and trunks. **None is under 0.25 m.**

---

## 3. Three example lines

![lines](lines.png)

**Line 1, "Up the tube" (the signature line):**
- Off the pad, nose north, low through the culvert.
- Jink left into the tube mouth. Climb all 9.5 m of tube, throttle feathered, and pop out onto the 4.6 m deck.
- Climb the chimney easily: no punch, about 5 m/s or less through the crown. That leaves the 2 m band above the crown for the Cradle.
- Cradle the mast between 6.6 and 8.6 m: past it on the left, nose up, back past it on the right.
- Climb to 12-13 m along the north hedge (the table below needs 12 m at full punch). Half-roll inverted, with no pull-through, and punch. D2: down through the **outer half** of P3's north-east window.
- Pull out heading south, staying at x ≥ 20.2 to clear the column. Turn south-west only once past the south rim.
- Orbit C2, Trippy C1, then drop under the monkey ladder from the north frame and out through the south frame's bottom slot.

**Line 2, "Water run":**
- Powerloop H3 (2.5 m), swing west, Barani H2 (1.5 m), then Maverick H1 (0.8 m): fast pitch forward at the top, glide back down, never upside down.
- Slalom the flower stems and weave the reed bank through its 1 m gaps.
- Climb to 12-13 m east of the pond. Splash dive D4, flown along x: roll in over the pond's north half, punch, pull out heading west low over the water for spray.
- Turn in under the deck at the west end. Fly east through the four pier gates and the tower base, out under the open slide.
- Come back west, under the tube's high end. Matty over the bridge railing over land: over it nose-up, flip back, out under the deck.

**Line 3, "Stack and swing":**
- From the south-east, straight through the peek panel's 0.60 m hole.
- Monkey-bar stack: in through the north frame's bottom slot, climb in the corridor, out through the south frame's top slot.
- Into the cube's west face (north column, bottom slot). Turn inside, and out of the east face's south column, top slot.
- Swing-bay powerloop round the 2.5 m beam, twice. The two chain only if the second loop is over the beam upside down within 1.6 s of the first loop's pass back under.
- Back north through the cube, south face to north face. Trippy round reed R2-3 (r about 0.7 m; the next reed is 1.1 m away), then Cradle the single reed L2.

### Dives (model in `layout.py`; Part 1 measures them)

What the first draft got wrong, and the review found:
- **Drag.** With the core's drag (air65.json cdAPlan/cdAFront), terminal fall speed is about 6.5-6.9 m/s. **An unpowered fall never reaches the Dive's 8 m/s**, so every dive is a roll inverted and a punch.
- **The detector gate.** The roll-in opens a rotation segment, and the Dive detector waits until it settles (0.42 s inverted).
- **Split-S risk.** A roll plus pull-through scores a Split-S, and that sets a 2.4 s Dive cooldown. So the roll-in is a plain half roll.

The model: roll in 0.25 s motors off, settle 0.42 s, then inverted thrust at a fraction of the measured 3.85 g punch, starting at 3 m/s forward. Recovery is 0.25 s to roll upright, then full thrust.

| Throttle | Trigger below roll-in | Score below | Speed at score | Pull-out bottom below roll-in |
|---|---|---|---|---|
| 0.5 × 3.85 g | 3.1 m | 6.5 m | 10.9 m/s | 9.8 m |
| 0.75 × | 3.6 m | 7.0 m | 12.6 m/s | 10.7 m |
| 1.0 × | 4.1 m | 7.5 m | 14.1 m/s | 11.5 m |

| Dive | Where | Roll-in height for 0.5 m margin (throttle 0.5 / 0.75 / 1.0) |
|---|---|---|
| D1 | mast dive, down the tower's north face, pull out north or east | 10.3 / 11.2 / 12.0 m |
| D2 | P3 north-east window, outer half; pull out south at x ≥ 20.2 | 10.3 / 11.2 / 12.0 m |
| D4 | over the pond's north half, along x; pull out heading west over water | 10.3 / 11.2 / 12.0 m |

- **Where the scores land.** From a 12-13 m roll-in the score comes at about 4.5-6.5 m, so near the 5.7 m canopy, not reliably under it. The first draft's "scores under the canopy" claim is dropped.
- **D3, the chimney, is dropped as a scoring Dive.** It would score 1-2 m above the ground inside a 1.2 m shaft. The chimney stays as a climb or drop through the four hatch gaps.

---

## 4. Smooth slides

**Today.** sim-core v0.9.0 has the floor plane, axis-aligned boxes and triggers, nothing else. Every support normal is vertical, so a stepped slide cannot slide: a quad only coasts and stops. A rotated mesh collides as its AABB.

**v0.9.0 friction.** Coulomb μ 0.2 applies on any contact normal with z > 0.5. The core's ground brake, f_xy −= 0.55·m·v (plant.c:2032-2035), applies when clearanceWith gives ≤ 15 mm, and quadratic drag acts every tick. On a real slope a quad holds below atan 0.2 = 11.3°.

### Options (re-costed after the review)

| | What | Records | Frame cost | Slides? | Build cost |
|---|---|---|---|---|---|
| A | Fine AABB steps, 2 cm rise (Bando-slab style) | ≈ 1,350 more boxes, about 1,640 in all, more than the Warehouse | ≈ 5 × this map's O(N) scans | **No**: it coasts to a stop and bumps every edge | None |
| **B (pick)** | **Ramp:** axis-aligned footprint, top and bottom planes sloped along x or z, sides vertical | 34 ramps; the page holds 444 proxy slices for the detectors and the js core | negligible in the core; detectors scan 703 boxes (Bando 502, Warehouse 1,543) | **Yes** | **A sim-core project of its own** (below) |
| C | General OBB | about 60 | similar | Yes; a round-ish tube and curved plans | Everything in B, plus the side points (`WALL_NORMALS`, `sc_world_face_bit`) and every vertical-edge assumption |
| D | Pipe primitive + B | B + 3 | negligible | Yes, a truly round tube | A second contact path; a later upgrade |
| E | Triangle mesh + BVH | 1 | heavier per test | Yes | Largest |
| F | Page-side "slide assist" | 0 | 0 | Fake | Rejected: fights the core, and the bf and js cores diverge |

**Why B is still the pick.** The layout only needs straight runs along x or z. The tube's L-bend was removed for this reason. Keeping the sides vertical means B never touches the side points or face snapping. C needs all of B and those too.

**What B really costs.** The first draft understated it. The full list, from the review against v0.9.0 world.c and plant.c:

- **Ramps become unmerged single-piece solids,** never merged, but still listed by `sc_world_near` and `sc_world_hull`. Skipping them in `buildSolids` would hide them from the side points, edges, hull and speculative rows.
- **world.c, a ramp branch in:**
  - `boxFromUm`/add: the module axis swap flips the slope axis and which end is high.
  - `resolvePoint`: it must push along the plane normal and clamp the speed along it. A vertical lift gives a +z normal and nothing slides.
  - `contains`, `insideAnother`, `alongFace`, `nearBox`, `grounded`.
  - `covered`, `crossedInside`, `crossedInOpen`, `deepInSolid`: they sample one plane position, and a slope has none.
  - `touchFace`; `clearanceWith`; `sc_world_gap_below`.
  - `sc_world_near_edges`: each corner needs its own height span.
  - `near_levels`; `sc_world_point_in`, `sc_world_in_solid`, `sc_world_inside`, `sc_world_edge_open`.
- **Hull:**
  - `hullDepth` needs 9 more axes: the slope normal, and the slope direction × the 8 hull edges.
  - `satOverlap` needs a support function for the sheared prism.
  - `clipBox`, the holdPoints edges, `pointIn` and `drivesIn` need the ramp's real geometry.
  - `sc_world_hull_hit` must use the slope normal on a soft ramp top. It now forces (0,0,1).
- **plant.c:**
  - The speculative and pulse rows need the plane normal, with gap and speed measured along it and the support bounce taken on the normal speed. They now hard-code a vertical normal, so a rim just off a 38° slope would be answered as a hard landing.
  - The level-point block (`waveCrossing`) must cross a sloped plane.
- **ABI and JS:** a new export pinned in `abi-exports.json`; `sim-core.js` `#quantiseWorld`, `#sendPlant` and `configure()`.
- **Bonus:** the clearanceWith plane branch also turns on the brake (for slopes under about 66°), ground effect, and the right `airborne` flag over ramps.

**Release (your call).**
- I'd keep ramps out of v0.10.0, which already waits on the wall and slide clips, and ship them as their **own release**.
- Existing maps hold no ramps, so their path is untouched. The A/B harness proves them bit-identical. If it does, **PHYS_VER need not move and no board resets.** That last point is an inference from how boards key on PHYS_VER.
- **Recommended Part 1 order:**
  - **1a:** the greybox now. Its placeholder slides are the 444 proxy slices sent to the core as plain boxes, so you fly the layout. They pass the authoring rules (`checks.md`) and every gap volume stays valid. They are stepped, so they don't slide.
  - The ramp core work runs alongside in a sim-core worktree.
  - **1b:** swap in the real slides on a locally built wasm, as `files-ab-v010` serves B today.

**Page side: three lists.** The first draft's single shared list would have sent ramp bounds to the core as solid blocks.

| List | What is in it | Who reads it |
|---|---|---|
| Core | boxes + ramps | `bfWorld`, plus a new `built.ramps` from `buildMap`. A new `rampToModule` in sim-core-adapter.js remaps the slope axis and its sign (scene x → module −y, z → −x). `bfWorldSig` includes the ramps |
| Detectors and js core | boxes + proxy slices tagged `_tag:'rampProxy'` (each ≤ 0.25 m long and ≤ 6 cm of rise; 444 here) | `trickSample.colliders`, `jsContact`/`jsSupportZ`, `groundClearance`, `nearestWallDistSI`. `bfWorld` skips the tag |
| Ramp bounding boxes | **nowhere** | n/a |

**A silent-failure guard.** The vendored v0.9.0 `#quantiseWorld` destructures `{floorZ, boxes, triggers}` and **drops an unknown `ramps` key with no error**.
- Part 1 page code must not merge before the ramp core is vendored: VERSION, `SIM_CORE_VERSION`, and the `test_sim_core` pin.
- Add a guard: the page refuses to build ramps on an older core.
- Add a Node test: it boots the playground world on the vendored core and checks the ramp count.

**Does it keep moving?**
- **The model:** Coulomb μ, the 0.55·v brake, and the core's quadratic drag of 0.206·v² m/s².
- **Check against the core's own number:** a 2 m/s level slide at μ 0.2 stops in **0.661 m**; air65.json says 0.66 m.

| Slide | μ | Exit, motors off from rest | Crease impacts |
|---|---|---|---|
| Open | 0.20 | **2.0 m/s** off the 0.27 m lip | ≤ 0.40 m/s |
| Open | 0.32 | 0.8 m/s | ≤ 0.36 m/s |
| Tube + tray | 0.20 | **1.9 m/s** off the tray's end | ≤ 0.20 m/s |
| Tube + tray | 0.32 | 0.6 m/s | ≤ 0.16 m/s |

- **Every bed is 18° or more,** except the open slide's 0.4 m lip at 12°. The quad starts sliding from rest on them for any μ up to tan 18° = 0.32. That covers the "provisional" μ 0.2 moving after your slide clips. The tube's easing and tray are 18°, not flat: a flat tray made a 0.84 m/s crease, over v0.10.0's cutoff.
- **Creases.** Every slope change flattens going down, and each crease impact is under v0.10.0's 0.76 m/s bounce cutoff and v0.9.0's 1.29 m/s.
- **The roof.** It is sized across the slope, so it steps 1.7-2.6 cm (pointing down) at the tube's three joints. Part 1 can add a short transition piece.
- **Part 1b's first step:** a Node harness on the local wasm drops the Air65 at each slide's top and logs the real exit speeds.

---

## 5. Water

**What exists.** The House pool (`HOUSE_YARD.hazards`, kind `'water'`, handled by `yardWatch` at sim.html:4552-4584) does this:
- It checks the CG once a frame on both cores.
- On entry while armed: `hitEffects`, the contact thud, `coreDisarm()`, the radio ARM hold, and the toast `SPLASH — CRASHED`.

What it lacks: there is no splash effect and no sound, and a drowned quad sits upright, so the FLIPPED hint never comes.

**Your default works:** shallow water that splashes, disarms and shows the respawn hint.

| | Change |
|---|---|
| Gates | Generalise **both** House gates: `yardWatch` (sim.html:4553) and the `_sim.yardState` debug hook (:12136). Both read `buildMap().yard`'s `hazards` and `bounds` |
| Shape | An ellipse or polygon hazard kind. An AABB union would splash 0.3-0.5 m off the drawn bank. Water 0-0.06 m, page-side, per frame. The quad can't go below the floor, so a touch always ends a frame inside the slab |
| Wording | `SPLASH — R TO RESPAWN` / touch `SPLASH — TAP RESPAWN`. The respawn toast `OUT OF THE YARD` becomes per-map, for example `OUT OF BOUNDS` |
| Lily pads | Three 0.6 m pads, collider 0-0.08 m. A landed Air65's CG sits about 0.09 m up, above the water's top |
| Test | The only behavioural test, `test_sim_house_yard_page.mjs`, is Chrome-only and skipped in CI (`SKIP_CHROME_BOOT`). Run it locally before merging. Giving it a page entry would be a `sim-tests.yml` edit: I'd ask first |

**Better, and cheap** (each is your call):
1. **Spray instead of sand dust.** The dust emitter puts sand-coloured dust at y 0.05 everywhere, ungated by surface (sim.html:10689-10815). Make it white spray over water and none over rubber, which rewards skims.
2. **Splash burst plus sound** on entry, in the same Points system. The pool gains them too.
3. **Respawn at the bank** after a splash: R now goes to the pad, about 20 m away. Later, not Part 1.

---

## 6. Performance (phones first)

All baselines here are counted the way the repo's map tests count: kits and edge lines inside the cap. Triangles exclude edge lines; the first draft's numbers had edge-line vertices folded in.

| | Playground | Warehouse (`depot`) | House + yard | Bando |
|---|---|---|---|---|
| Core records | **293** (259 + 34 ramps), computed | 1,543 | 555 | 502 |
| Detector-side boxes | **703** (with 444 proxies), computed | 1,543 | 555 | 502 |
| Draw objects after merge | **15**: 11 colours + floor + sky + water + edge lines. Target ≤ 16, every kit counted | 16 (cap 16) | 37 (cap 40) | 14 incl. 3 kits (cap 14) |
| Triangles, merged / instanced | target ≤ 19k / ≤ 10k, any band geometry included | 18,842 / 0 | 7,010 / 0 | 19,210 / 10,188 |
| Whole-frame GL draws (shadow + scene + post) | target ≤ 45 on phone Low | n/a | asserted < 60 | n/a |
| Static texture bytes | **0 new** | n/a | n/a | n/a |

**Physics.**
- Measured at 1,064 boxes (desktop, Node): 13-15 µs a tick in open air, up to 33 µs against a wall.
- The Playground sends 293 records to the core.
- The page's 250 Hz detector scans walk 703 boxes, half the Warehouse's 1,543. If that matters on phones, the 6 cm proxy rise can be coarsened.

**Frame-rate target: 60 fps desktop, 45+ fps on a mid phone** (docs/sim-art-direction.md). **The phone target has never been measured on any device.**
- **Low** is the tier for unknown GPUs **and** known low-tier ones (Adreno < 600, most Mali, PowerVR, non-Xe Intel). Med drops to Low under 55 fps when frames are jittery.
- **Low has no composer and no bloom.**
- Part 2 measures on your phone at Med and at Low, against the House the same day.

**What the art pass costs in shared code** (first draft had these wrong):
- **Floor bands are new shared code.** They need a two-colour `bands` pattern in sim-look.js; every existing pattern only darkens one colour. That means new program keys and their pins in `test_sim_look.mjs`. The Bando's graffiti is a decal texture, not a precedent.
- **The floor AO DataTexture** adds about 0.24 MB at runtime, outside the 24 MB static sum. The House yard test counts it in its own check.
- **Shadows.** Instanced kits cast no shadow through the merged shadow proxy (it ignores instance matrices). So the reeds and flower heads, which are trick posts and loop objects, are ordinary merged meshes on their existing colours. Kits only for any backdrop trees beyond the hedge.
- **The backdrop tree line (§7 rule 4) is a Part 2 item.** It is a ring of trees beyond the hedge, drawn only (no colliders: soft bounds turn the pilot back first). On the park trees' canopy and bark materials, merged, it adds **0 draw objects**. It costs about 6-10k triangles, plus their shadow-proxy triangles if they cast shadows. As instanced kits they would cast no shadow.
- **Vertex colours can't be the fallback.** `mergeArtGroup` drops the `color` attribute, and one look material can't span several surfaces. The palette was cut to 11 colours instead.

---

## 7. Colour

**Reserved colours.** The first draft missed the ghost colours, the edge lines and the toasts. The full set:

| Group | Colours |
|---|---|
| Gates | orange `#FF4D1A`, green `#3DDC97` (also the stick-overlay dot), next-gate white, beacon `#AAFFFF` |
| Trick HUD | magenta `#FF2BD6`, cyan `#00F0FF` |
| Ghosts | ghost-room slots `#FF3DF2`, `#9DFF3D`, `#FFD23D`, `#8A7DFF`; own ghost `#00E5FF` |
| Other | look edge lines `#F2F0EA`, secret-gap toast `#FFD400`, LAND NOW `#FF3B2F` |

**Palette (11 collider colours, plus 4 floor tints and water):**

| Role | Hex | Nearest reserved colour |
|---|---|---|
| Floor bands | cobalt `#2E5AAC`, sky `#5AA9E6`, lilac `#B39DDB`, stripe `#FBEAA0` | ΔE 34-40 |
| Structure | navy `#232B4A`, butter `#FFEC99`, violet `#5B2E9E`, ruby `#B5174E` (crown, peek panel, seats), steel `#C8CED8`, cedar `#9C6B42` | ΔE 31-67; steel is 15 from the edge lines, see below |
| Plants | lime `#9CBF2B`, hedge `#41651F`, sage `#86A23C`, canopy `#4A7128`, pink `#EC5C9F` | ΔE 34-52 |
| Water | `#2F8FC0` | ΔE 38 |
| Sky (proposed vertex box) | zenith `#3F7FD8`, mid `#7DB3EE`, horizon `#DCEBF8` | n/a |

**What changed and why:**
- The yellow moved to butter, because the old one was ΔE 5 from the ghost-room yellow.
- Violet went deeper and the lime moved, both off ghost colours.
- White is gone: it was ΔE 6 from the next gate and ΔE 1 from the edge lines.
- Leaf, bark and concrete were folded in to hit the draw cap.
- Steel sits ΔE 15 from the edge lines, but the lines draw at ×0.6, so they are darker. Check on screen.

**Rules:**
1. **Every palette colour is at least ΔE 31 from every reserved colour** (steel against the edge lines excepted, above).
2. **Thin flyable parts, coloured by what is usually behind them** (`colour.md`'s thin-part table counts them from the data):
   - **Seen against the sky, dark:** ladder rungs and rails, the top bar of each stack face, H3, the swing beam, the mast and the tower and bridge rails are navy (3.5-11.4:1 on every sky band). The parasol rims and spokes are deep violet (2.2-7.4:1).
   - **Seen against the ground and backdrop, butter:** stack and cube posts and lower bars, arches, H1/H2 and the hop-bar and swing posts (5.6:1 on cobalt, 4.8:1 against the tree line). They are weak on the light bands (2.0-2.1:1) and the pale stripe (1.0:1).
   - **Plants keep plant colours:** reeds and flower stems lime (3.1:1 on cobalt, 2.7:1 against the tree line, but 1.1-1.2:1 on the light bands), cacti sage. The floor-band layout keeps cobalt under the post clusters.
   - The look's light edge lines outline everything.
   - A two-colour `bands` pattern is the Part 2 option if screenshots need it. It is new shared shader code (§6), not free.
3. **The ground is cobalt-dominant, about 70%.**
   - Gates read best there: orange 2.0:1, green 3.7:1, white 6.6:1.
   - On the light bands, the rings are luminance-close at 1.3-1.4:1 and lean on hue (ΔE 79-124) and on emissive 2.2.
   - **On Low there is no bloom.** So track gates in Part 3 stand over cobalt or against the tree line.
4. **A dark tree line all round (Part 2, §6: 0 extra draw objects).** At whoop height a gate's or butter post's background is then foliage, not the pale horizon. The white next gate is 5.7:1 on the canopy green and 1.2:1 on the horizon; butter is 4.8:1 and 1.0:1. **Without it, rules 2 and 3 lose their backdrop**, so it isn't optional.
5. **No emissive map surfaces.** On the look, bloom takes the gates and the edge lines (lookLines `markBloom`).

**Caveats (`colour.md`):**
- **The stick overlay is safe.** It sits on its own dark box, and no orange ground was kept.
- **HUD text is global, not this map's to fix.**
  - The trick call-outs sit over the sky at 1.2-2.8:1 and lean on their dark shadow.
  - The page toasts (`TURN BACK`, `SPLASH`) are orange with only an orange glow and no dark shadow: 1.1-2.7:1 against sky and water.
  - A dark text-shadow on `#toast` is a separate, global decision.
- **The beacon** is 1.1:1 on the pale horizon. Check on screen in Part 2.
- **These hexes are design intent.** On the look, a surface hex is a tint over grey albedo, times a fill, then ACES.

---

## 8. What a new map needs elsewhere (list only)

Templates: Rig #278, House #290, Warehouse #300, Bando #316 (37-48 files each).

### Part 1: greybox behind `?dev=1`, from a worktree

- **Geometry and look:**
  - `sim-maps.js`: `MAP_IDS`, `BUILDERS`, `LAYOUT`, `MAP_ORBIT`, `MAP_LOOKS`.
  - `buildMap` gains `ramps`.
  - A new `sim-playground.js` for the records, as `sim-house-yard.js`. It needs a `FIRST_PARTY_ASSETS` entry.
  - The stamp cascade touches about 12 importers by `?v=` only.
- **Registries:**
  - `sim-tracks.js` `MAPS` (`{id:'playground', name:'The Playground', class:'whoop', indoor}`), `tracks/catalog.json maps[]`, and `freestyleStart`.
  - `sim-art.js` `VIBES` + `MAP_VIBE_IDS`.
  - `sim-looks.js` `LOOK_SPOTS`.
  - `sim-secrets.js` `SECRET_MAP_IDS`, or the test exclusion.
- **Settings that need your answer:**
  - **Indoor/outdoor is one decision in three places:** `MAPS.indoor`, the `catalog.json` entry and `sim-tricks.js` `INDOOR_IDS`. `test_sim_tricks.mjs:485` holds them equal.
  - `sim-whoop.js` `BOUNCE_MAPS`: crash ×4 recommended. Without it the Air65 crashes at 2.65 m/s instead of 10.6.
- **Gaps:**
  - **`MAP_GAPS` belongs in Part 1, not Part 3.** The detector reads `built.gaps` at load, and Proximity's hold-off and every gap pass need it.
  - Add 'playground' to the gap-volume test's map list (`test_sim_tricks.mjs:1936`). That test reads the detector list, proxies included, and the 118 volumes pass against it.
  - Add the `docs/sim-tricks.md` gap line.
  - Only Gap Hunt (`HUNTS` + its test pin) waits for Part 3.
- **sim.html:**
  - Both House gates generalised (§5), the water wording and spray, the credit line.
  - `bfWorld` ramp upload and its tag skip; `bfWorldSig` covers ramps.
- **sim-core-adapter.js:** `rampToModule`, with its own test, plus the stamp.
- **`CUSTOM_TRACK_MAPS`** is forced by `test_sim_track_boards`. The Worker answers `BAD MAP` to `?dev=1` builders until the Part 3 deploy. That window is deliberate.
- **Core:**
  - The ramp release (§4).
  - **Merge gate:** Part 1 page code lands only with or after the vendored core (VERSION, `SIM_CORE_VERSION`, the `test_sim_core` pin), plus the guard and the ramp-count test.
  - Part 1a can merge without ramps.
- **Tests:**
  - New `tools/test_sim_playground.mjs`, a port of `layout.py`'s checks on the same detector list.
  - Updates to `test_sim_map_boot`, `test_sim_art`, `test_sim_secrets`, `test_sim_track_boards`, `test_sim_whoop`, `sim-tracks-test`, `test_sim_lighting` and `test_sim_tricks`.
  - A local run of `test_sim_house_yard_page.mjs`.
- **CI shards.** `pickShard` splits any count: bf 22 (8/7/7), js 14 (7/7).
  - **Only the yml comments go stale. The matrix needs no edit.**
  - The js shard 2/2 also flies two tours, now of 14 maps, against a 12-minute budget. Time it locally before pushing. If it is tight, a third js shard is a yml edit: ask first, in its own commit.
- **Test runs:** one session runs full sim tests at a time, and I ask before each run.

### Part 2: art pass

- The vibe and surfaces as tints.
- The floor `bands` pattern + `test_sim_look` pins.
- The sky box.
- The backdrop tree line beyond the hedge (merged on the park trees' materials).
- A dressing module (reeds and flower heads as merged meshes), with **its own `FIRST_PARTY_ASSETS` entry**, or it is never stamped.
- The `mergeStaticArt` budget test, counted the repo's way (≤ 16).
- `bench_house_boot.mjs --calls` for whole-frame draws.
- The phone fps reading at Med and Low.
- `docs/sim-art-direction.md`.

### Part 3 + going public: one ordered change

`test_leaderboard_builtin_boards.mjs:92` requires the board maps to equal `PUBLIC_MAPS`, so these land in **one commit**, in this order:
1. Tracks and ghosts: `tracks/playground-loop.json` (and a sprint), the **`catalog.json tracks[]` entries**, `BUILTIN_TRACK_FILES`, `BUILTIN_SPRINTS`, `tools/build_playground_loop.mjs`.
2. `PUBLIC_MAPS`.
3. `node tools/build_builtin_boards.mjs --write`.
4. The `:91` board-id pin.

In the same change:
- **Pins:** `test_sim_house.mjs:83`, `sim-tracks-test.mjs:256`, `test_sim_archive_routes`, `test_sim_csp`, `test_sim_mobile_launch`, and `test_sim_race_offer_page.mjs:688` if a sprint is added.
- `FLY_THUMBS` + `assets/sim-thumbs/playground.jpg`. **There is no five-card Fly CSS rule yet.** (Built in (d), §16 "Release".)
- **Daily Line:** keep the new track out of `DAILY_LINE_TRACKS` (the test exclusion, as depot and bando), or give it a `from` day after the Worker deploy.
- Gap Hunt `HUNTS` + `test_sim_gap_hunt.mjs:80`. **Deferred (Ryan, 2026-12-04): not in the release.**
- `DEPLOY.md`, `SIM-LINKS.md`, `docs/sim-tricks.md`.

**Then the Worker deploy (you deploy; the predeploy guard):** `CUSTOM_TRACK_MAPS` and the new built-in boards. Until then: `NO BOARD` / `BAD MAP`. No D1 change.

### Nothing needed

Music, OG image, sitemap, CSP, coach lines, the sim-rooms Worker, D1.

---

## 9. Open questions for you

1. **Slides:** ramps as their own sim-core release, not inside v0.10.0? And Part 1a (stepped placeholder slides) first, with Part 1b on a local wasm?
2. **Stack slot size:** 1.0 × 0.60 m (cube 1.05 × 0.60), three high to 2.42 m. City's open-class stack is 4.0 m wide with 0.63 m slots. Is that a real whoop triple stack to you?
3. **Tube:** a square 0.62 m bore, drawn rounded, OK? Or a round tube (a pipe primitive) later?
4. **Scoring column:** outdoor (Flip 50) or indoor (75, as the Bando)? And crash ×4: yes?
5. **Stacks score nothing by themselves.** Slots are gap passes (Gap Hunt, the Maverick's ×1.25). Enough for now?
6. **Proximity in the tube and the culvert:** held off by default, with gap volumes along both bores. Or allow it, as free 150-point Proximities on fast runs?
7. **Water extras:** spray, a splash effect and sound, the new wording on the House pool too. Which?
8. **HUD:** a dark text-shadow on the page toasts? This is global, separate from this map.
9. **Map id `playground`?**

## Review log

- **The adversarial review** of the first draft: 5 lenses, each with a skeptic, all read-only. It made 47 findings: 44 confirmed, 1 unsure, 2 refuted. **Every confirmed finding is fixed above or stated as a decision.** Details are in `review.md`.
- **The biggest changes:**
  - the true cost of the ramp core;
  - drag in the slide and dive maths;
  - three page-side collider lists;
  - the dive mechanics;
  - the staging of `MAP_GAPS`, public and boards, and the core vendor gate;
  - the ghost and edge-line colours;
  - the corrected triangle baselines.

The readers read `C:/Users/Risfo/sim-core-v090`, which is checked out at v0.8.0-4. They cited `git show v0.9.0:` instead. Don't trust that worktree as v0.9.0.

---

## 10. Slide disarm (Ryan, 2026-12-01)

The slides are for slide disarms: fly onto the slide, disarm, slide down dead, re-arm before the end, fly away. Both are reshaped for it. They are still stepped placeholders in the greybox.

| | Open slide | Tube slide |
|---|---|---|
| Entry | Fly west to east through the tower's 3.1 m level (its west rail removed: a 2.4 m wide, 1.4 m tall pass) and set down on the 34° entry | Fly north to south through the tower's 4.6 m level (its north rail removed: 2.4 wide, 1.8 m tall) and set down in the open trough: 1.4 m at 30°, low 0.25 m sides, no roof |
| Body | 30, 25, 21° | Enclosed bore 28, 24, 20°, 7.5 m long (still the longest tunnel) |
| Run-out | 15°, 1.7 m, ending 0.26 m up; open air east for about 3 m before P1 | Open tray 15°, 1.6 m, ending 0.24 m up; open lane south for about 13 m |

**Timing (model, `checks.md`).** Touch down half way down the entry at 1-2 m/s and disarm:

| Slide | Dead sliding before the run-out | On the run-out, friction 0.2 | On the run-out, friction 0.32 |
|---|---|---|---|
| Open | 1.8-2.6 s | about 1 s, leaving the end at 1.4 m/s | stops 0.8-0.9 m in, still on the slide |
| Tube | 3.4-5.2 s | about 1 s, leaving the end at 1.3 m/s | stops about 0.5 m in, still on the slide |

- At least 1.5 s at either friction, against your 1.5 s ask.
- Angles only flatten going down: no crease kicks a dead quad off, and every crease impact is 0.24 m/s or less.

**Page rules, for Part 1b:** instant switch re-arm mid-slide, Easy mode included; no crash, stuck or turtle prompts while sliding. They are written to `ramp-contract.md`, which isn't on disk yet. The quad slides only once the core has the ramp collider.

**Issue #383:** stack-aware scoring and Slide Disarm as a new trick are added there.


---

## 11. Triple gate stacks to the standard (Ryan, 2026-12-01)

A triple gate stack is a fixed standard: three gates stacked straight up, each opening 28 × 28 in (0.711 m square), the same at every level, no stagger.

| | Value |
|---|---|
| Opening | 0.711 × 0.711 m, all three vertically aligned |
| Bar between gates (and under and over) | 0.06 m: the sim's thinnest box. The bottom bar is on the ground |
| Frame depth along the flight | 0.10 m (a gap volume needs 0.10) |
| Openings at | 0.06-0.771, 0.831-1.542, 1.602-2.313 m |
| Total height | 2.373 m |
| Frame width | 0.831 m (monkey-bar frames, 0.06 posts); 0.911 m (tower, 0.10 corner posts) |

- **Monkey-bar stack:** both end frames are TGS. The ladder rungs run between them at 2.27-2.37 m.
- **The climbing cube is now the stack tower:** a TGS on all four faces round a 0.711 m shaft. So it is a stack, not a look-alike. It sits at x 16.3, in line with the swing's open bay.
- **Loop clearances rechecked** (`checks.md`): every loop room is clear, and the monkey ladder loop is now 2.27 m underneath. No slot of 10 cm or less, all 103 gap volumes valid. `tools/test_sim_playground.mjs` pins the 0.711 m openings and the vertical alignment.

## 12. Part 2 build spec: the art pass (2026-12-01)

Research behind it: `readers2/` (onboarding, surfaces, skysun, budget). Slides and tube stay stepped placeholders, drawn as their slices (Ryan: "what I see matches what I hit").

| Item | Choice |
|---|---|
| Vibe | `lookVibe`, `hdri: 'overcast'` (the cheaper fill; no sky HDRI fits the 24 MB budget) |
| Key | elevation 50, azimuth 315 (sun SW, behind-left of the nose-north pad), 0xfff1e0, intensity 5.0; shadowIntensity 1 |
| Shadow box | viewR 97 wu (≥ the site's half diagonal 96.1, the Bando rule), height 32 wu (> mast 30.1). Phone texel ≈ 12 cm: check bar shadows on screen |
| Fill | `[1.15, 1.3, 1.6]` (cool sky in the shade), site-wide shelter `{fill 1, ramp 1 m, soffit 3}` so undersides don't go black |
| Surfaces | floor rubber + `bands`; navy paintedSteel; butter, ruby, pink enamel; steel galvanised; cedar plywood; hedge, canopy, sage, violet fabric; lime paintedSteel |
| Floor | one `lookFloorPatch`: cobalt with skyblue/lilac wave bands inside the hedge, lawn green outside it (same draw, so the quad's shadow shows on the lawn); floorAo texel 0.1 |
| `bands` | new shared pattern in sim-look.js: up to 4 box-filtered wave bands over a base colour, plus an outer colour beyond a frame rect. Linear colour uniforms, material colour white |
| Water | one mesh, yard-style transparent material, `looksSkip`; pond bed dropped |
| Sky | one unlit vertex-colour box (R 280, Y 220 wu): zenith [0.04,0.18,0.77], mid [0.08,0.36,1.54], horizon [0.58,1.37,3.34]; lawn ground quads out to the dome |
| Tree line | ring of box trees beyond the respawn bounds, drawn only, on the park's canopy and cedar materials, casting: 0 draws |
| Round | posts, piers, trunks, cacti, reeds, stems, chains as cylinders over their box colliders; rungs and round bars along x/z. Flags exported from layout.py |
| Edges | `lookLines` on structural features only (no plants, no slide or tube slices, no hedge) |
| Draws | 11 colours + floor + water + sky + edges = **15** (cap 16) |
| Texture bytes | 0 new |
| Phone fps | dev-gated `?perf=<s>` sampler: median fps, p95/p99 ms, % over 22.2 ms, on-screen box. Playground vs Warehouse (`depot`), Low (second load) and Med, interleaved |

### 12.1 Built (2026-12-01), as measured

| | Playground | Warehouse (`depot`) |
|---|---|---|
| Draw objects after merge | **15** (11 colours, ground, water, sky, edges); test cap 16 | 16 |
| Whole-frame GL draws, desktop, from the pad spot | **16** Low / **32** Med | 17 / 33 |
| Texture load (sets + fill) | 10.83 MB WebP (0 new bytes) | n/a |

Changes from the spec after the screenshots:
- **Edge lines only on broad parts** (decks, crown, culvert, peek panels, pad, bridge deck and steps: 42 boxes). On a 6 cm bar the light lines covered it and turned the stacks white; thin parts keep their paint (rule 2's contrast).
- **Tints, judged on screen** (`look_model.py`: ACES of tint x 0.8 x light): butter `#FFEC99` → **`#FFE066`** (sunlit top s16 → s31, reads yellow; rendered 29-35 from the ghost yellow and the edge white). Lilac band → **`#C896E6`**. Pastels can't go much further: ACES's shoulder takes their chroma; a stronger yellow lands on the ghost yellow `#FFD23D`.
- **Water:** reflection tinted the blue sky's (`sky` [0.35, 0.7, 1.4]), opacity 0.72 over a dark bed painted in the ground's bands shader.
- **Tree line:** 75 box trees in two rows, 4.5 and 9 m beyond the respawn bounds, ≤ 8.4 m tall (inside the 32 wu shadow box).
- **Rounds:** 97 records (posts, legs, piers, stems, reeds, trunks, chains, cactus arms); CUBE and MONKEY stay square tube.

Phone protocol (Ryan's Galaxy S25): same build, same day, interleaved (Warehouse, Playground, Warehouse, Playground per tier), 60 s each, hands off, the same charging state for every run (on the USB cable if that is the route), battery saver off, screen timeout ≥ 2 min.
- `sim.html?dev=1&map=depot&track=freestyle&quality=low&look=depotStart&perf=60`, then `sim.html?dev=1&map=playground&track=freestyle&quality=low&look=playgroundStart&perf=60`; then both at `quality=med`. The box's post label uses the render loop's own rule; if a Low run says `+post: RELOAD`, reload.
- Checked in the pane at a 375 x 812 phone size: the sampler starts with no tap, from the look spot, menu closed.
- `?quality=` saves the tier: set Quality back to Auto afterwards.

## 13. Part 1b inputs: the ramp contract (received 2026-12-01)

Contract: `C:\Users\Risfo\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_c144803c-d9f6-4bea-a3a5-6ee93f74455c\ramp-contract.md` (from the ramp-core session; R0 built on sim-core `contact/ramp`, ramps act on nothing until R1). Line refs in it are quadmath 0fcd79e: re-check them when Part 1b starts.

Page-side work it gives this map (not before R1 lands and Ryan says go):
- `rampToModule` beside `boxToModule`: scene x → module −y, z → −x, ÷ WS; slope axis 'x' → 1, 'z' → 0; layout `top0` → `topAtMax`, `top1` → `topAtMin`; send `thick` (vertical), not `tperp`. Friction is per slide, the page's (slick plastic).
- Guard: build ramps only when `WORLD_KEYS?.includes('ramps')` (the vendored v0.9.0 wrapper drops the key). `bfWorldSig` includes ramps; `bfWorld` skips `_tag:'rampProxy'`.
- **Old maps upload byte for byte as before** (this session's check): dump `#quantiseWorld` for all 12 `MAP_IDS` on main and on the branch; no diff, no `ramps` key on old maps.
- Slide-disarm rules: Easy-mode switch rising edge while disarmed on a slide ramp arms at once; while disarmed on a slide ramp, no `noteCrash`, no stuck check, no turtle prompt, no respawn hint; hold the Tune-change and collider-signature reboots (`bfRatesWatch`, `bfWorldWatch`) until off the ramp and still (a reboot zeroes velocity mid-slide); a disarm banks the combo, so Slide Disarm must survive its own disarm (not to build yet, issue 383).
- R1 proposal: CONTACT events carry the ramp id; `contactFlags` bit 4 = a ramp.

**Fixture status:** the shared `sim-core-ramp/tests/fixtures/maps/playground.json` was built from the 15:23 layout (sha d288193d…). The tube bore (0.75), the TGS rebuild and the cube move landed after: 18 of 33 ramps (all TUBE) and 61 boxes differ from layout.json (sha ffc05d3b… now). Told the ramp session to regenerate; layout.json's sha also moves on palette-only edits. **Fixed:** regenerated at layout_version 62ec3c696c83 (sim-core contact/ramp 58ae5e0, local), and the fixture now records `layoutVersion`; checked here: 255 boxes + 33 ramps, 0 differences from layout.json.

**Phone run route (Ryan, 2026-12-01): USB cable + desktop Chrome port forwarding.** Launcher (gitignored, served by the worktree server): `http://localhost:8797/.claude/perf-run.html` on the phone, eight runs in order plus "Quality back to Auto". Forward phone port 8797 to `127.0.0.1:8797` (the server binds 127.0.0.1 only; `localhost` can resolve to ::1). Checked in the pane at 375 x 812: links, Back, the box; a first Low load after Med shows `+post: RELOAD for true Low` (the gotcha is real), a Med load after Low builds its post chain.

## 14. Additions after the first flight (Ryan, 2026-12-02): built

Ryan flew Part 2 ("love it") and asked for five additions. He saw the plan and counts (layout b577b8ed2065) and said "Build it as shown", with five changes: the dive gate flat, facing up, dived down through; the open slide's fly-out clear of P1's column; the tube run-out its own lane about 1 m from the beginner patch; a dive-gate pass counts as a gap pass for now (scoring it is on #383); keep the standard-setups side view (`setups.png` / `setups.svg`, true size, for showing the map to other pilots). **Built at layout 64d917e730ed**; the worktree's `sim-playground.js` was regenerated from it and restamped.

| # | Ask | Built |
|---|---|---|
| 1 | Standard setups, true size, open air | **Single gate** (14.6, -11.5): 0.711 m opening, 0.06 m bars, 0.831 m tall, flown east-west, gap `gate-single`. **Gate cube** (-14.5, 5.3): 0.711 m openings on four sides and the top round a 0.711 m cube of air, 0.911 m square, 0.871 m tall, gaps `gcube-N/S/W/E/top`. **Dive gate** (14.2, 7.0): flat 0.711 m opening facing up, frame 1.90-2.00 m (6.2-6.6 ft), on one 0.12 m post on its north side, gap `dive-gate` (axis y). Nearest other collider 3.93 m (P2's column), 3.14 m (F3's head), 3.38 m (the monkey stack's rail, also the nearest stack). |
| 2 | Beginner patch | Open floor x -1.045..2.4, z 1.5..11.8 (pad to culvert, checked clear to 4 m) with one **wide low arch** 2.4 x 1.2 m (0.12 m bars, gap `arch-begin`) at (0.3, 6.5), on the pad's line. The culvert moved to z -1.6..1.4, the patch's far end. |
| 3 | Perches | Hub pads 0.6 m square on each canopy (3.62 / 4.72 / 5.82 m; windows now 1.64 x 1.40 m), the tower's 4.6 m deck and 6.6 m crown, the four flower heads (1.0 m crosses, 2.3-3.1 m), the culvert roof (1.04 m). `PLAYGROUND.perches` lists them; the test is below. |
| 4 | Landmark | The whole tower is ruby, and ruby is on nothing else (peek panel and swing seats went pink). Crown or mast in sight from 95% of the site at 1 m (blind mostly under the bridge deck), 98% at 2 m. |
| 5 | Scenery inside | Unchanged: 4 park trees, 3 cacti, 4 giant flowers, 18 reeds, the bridge about 11 m over the pond. |

**Slide exits** (what a quad flying straight out of each end meets, 10 m ahead, below 3 m, within 3 m of the line; `checks.md`):

| Exit | Before | Built |
|---|---|---|
| Open slide | P1's column 4.35 m ahead, 0.85 m off the centre line (0.32 m off the bed edge): a quad leaving a little off line clips it | **P1 moved 1.0 m north** (cz -10.0 to -11.0): its column 1.85 m off the centre line, 1.32 m off the bed edge; next, P2's column 9.55 m ahead, also 1.85 m off. The slide itself did not move (its ramps are unchanged). |
| Open slide, overhead (the check run again to 6 m) | P1's canopy over the line too (its south rim 0.68 m off centre, same 3.5 m) | P1's south rim runs along the line 0.2 m off centre, 2.7-6.3 m ahead, underside 3.5 m (3.2 m over the slide's 0.26 m end); P2's north rim 7.9 m ahead at 4.6 m. Out at slide height it is open air; a hard climb straight out meets the canopy. Not moved: Ryan asked about the column. |
| Tube slide | the patch (x -2.0..2.4) began 0.05 m east of the run-out tray: a sliding quad and a beginner shared floor | **Run-out lane** x -2.955..-2.045, z 2.0..10.0; the patch's west edge is 1.0 m east of it (`TUBE_LANE`, `PATCH`). The arch moved 0.3 m east to stay inside the patch: its west post is 4.44 m ahead of the tube's end, 1.48 m off its line (1.02 m off the tray edge). |

**Dive gate scoring:** a pass down through `dive-gate` counts as a gap pass (no points; feeds Gap Hunt and the gap bonuses). The Building Dive cannot fire there (it arms above 4 m). Added to #383: https://github.com/ryanroths/quadmath/issues/383#issuecomment-7357688611 (a dive through a dive gate scores as its own setup; to settle: how the detector knows a dive gate, what counts as a dive, the points).

**Perch test** (`tools/test_sim_playground_perch.mjs`, Node, picked up by CI's test glob): the bf core with the map's own colliders (as `bfWorld()` sends them) and its contact plant; the quad armed on the floor, set down 2 cm over the perch, idle 5 s with the page's Easy-mode order each 4 ms sample (stepStuck, stepEasyArm). Asserts it rests at perch top + hullBelow (not the floor below), box contact set, upright, landed, never stuck, no disarm, still armed. **Fractal75: 10 perches x centre + 4 corners of the 0.30 m square (0.09 m off) = 50 drops; Air65: 10 centre drops. All pass.** Mutation: drops 0.40 m off centre fail (the deck drop falls to the floor).

**Counts, measured** (build at 64d917e730ed; the Warehouse is `depot`):

| | Playground before | Playground built | Warehouse |
|---|---|---|---|
| Colliders sent to sim-core (slides stepped) | 687 | **717** | 1,543 |
| Colliders once the ramp core lands | 288 | **318** | 1,543 |
| Draw objects after merge | 15 | **15** | 16 |
| Triangles (map, after merge) | | **14,546** | 30,986 |
| Gap volumes | 103 | 111 | 28 |
| GL draw calls per frame at spawn, Low / Med (page, `renderer.info` summed over the frame) | 16 / 32 | **16 / 32** | 17 / 33-34 |

The ramp-core fixture (`C:/Users/Risfo/sim-core-ramp/tests/fixtures/maps/playground.json`, layoutVersion 62ec3c696c83): its 33 ramps compared field by field against layout.json at 64d917e730ed: 0 differences. Its box list is the pre-additions one (255 boxes; 285 now), so it needs regenerating before the ramp core is tested against the built map.

**Dive gate pass:** `test_sim_playground.mjs` drops a quad nose-down straight through the dive gate's centre at 3 and 8 m/s with the detector at the 4 ms sample: one pass each, `through dive-gate`; a drop 0.6 m east of the centre passes nothing.

**Tests run on the build:** all 90 Node test files as CI runs them (`SKIP_CHROME_BOOT=1`): 0 failed (the perch test and `test_sim_playground.mjs` among them). Browser suites held, as Ryan asked.

**Fixture, later (2026-12-02):** regenerated again at layout 64d917e730ed (sim-core `contact/ramp` 6c8c2bb): 285 boxes + 33 ramps, all equal to the committed layout.json. Ramp-core reported `run-all --quick` 32 pass / 2 skipped and the zero-ramp replay 88/88 identical to v0.10.

## 15. Part 3: tracks, boards, freestyle numbers (2026-12-02)

Map locked at layout 64d917e730ed ("No changes"). `tools/playground/tracks.py` holds the gate list and the flown line. It writes `tracks.md` (the per-gate table), `tracks.png` / `tracks.svg` (the plan with both lines, the gate list and the dive profile) and `line.json`. `node tools/build_playground_tracks.mjs --write` builds the track files and the pace ghosts from `line.json`. Research behind this section: read-only reports, each checked by a second agent.

### 15.0 Rulings (Ryan, 2026-12-02) and what was done
1. **Sprint finishes at Portal A3: 5 gates.** The stack tower's 28 in face stays in the loop only. Done.
2. **Pass zones: a quad that goes through a square opening without touching the frame has passed.** Built for every 28 in frame used as a gate: the zone is the whole opening less the quad's half-width (§15.1). The before/after table is in `tracks.md`. Live maps: the same problem exists in a milder form (§15.1). Reported only; nothing changed there.
3. **Loop: add the dive gate if it fits the line between the stack tower and the single gate, diving down through it.** Added as gate 6, down through it only (§15.3). It does not sit on the tower-to-single-gate line: reaching it from above means going out the tower's E face, climbing and turning back south over it. That adds 22.8 m to the run (135.9 m against 113.1 m without it, about 20%). **Ryan flew it (2026-12-03): "Worth the detour." It stays.** Tube and slides stay out of the race.
4. **Unlisted: don't build it.** The map and both tracks stay behind `?dev=1` until public release. The tracks are in now, with the two test exemptions and the race-offer guard (§15.5, §15.7).
5. **Boards: open the Playground's boards in the same Worker deploy as the v0.10.0 physics bump, with the ramp physics frozen first.** Nothing is registered in `PUBLIC_MAPS` before that (§15.6).
6. **Medal lines:** recomputed on the outdoor column and sent, Angle and Acro sets, to the freestyle-board session (§15.8). Ryan ruled them there.
7. **Commit the track files and notes.** Done.

**Flown (Ryan, 2026-12-03), both tracks, Angle and Acro: "Both good, no changes."** Sprint 17 s; loop about 60 s, finished after one pass of the gates. A race on a named track is one pass, never 3 laps (§15.3, §15.10). The floors and the pace ghosts are locked from that (§15.2, §15.3, §15.5). Next: the browser suites (Ryan's go 2026-12-03), then the phone frame-rate run on the live site through `?dev=1` once this is merged dev-only.

### 15.1 How a race gate works now
- **A ring gate** (every live gate; the Playground's other 12): a torus, `size` is the centre-line radius, tube 0.07 x size, yaw only (`ry`). A pass is entering a sphere of 0.8 x size, rising edge, in order, any direction. Entering another gate's sphere is a miss (+2 s). Unchanged.
- **A square gate** (new; track JSON `zone: 'square'`, `open`, `flat`, `dir`): a frame on the map used as a gate. The quad has passed when its step (last frame to this one) crosses the frame's plane inside the opening less its own half-width (`sim-tracks.js` `squareCrossing`). The test is per step, not per sample point, so a slow frame cannot step over it.
  - `flat`: the frame lies flat and faces up (the dive gate).
  - `dir`: the one way through it, or 0 for either way. The dive gate is -1, down only; up through it is neither a pass nor a miss.
  - Crossing another square gate's opening out of turn is a miss, except the gate just passed. R respawns the quad at that gate's centre, on its plane, and it flies out through it.
  - The page draws a ring inside the frame, r 0.30 m: its LED at the pulse's 1.06 x is 0.342 m, inside the 0.3555 m half-opening. It lies flat in the dive gate.
- **Quad half-width** (`QUAD_HALF_WIDTH_M`, metres): 65 0.0506 (Air65: 0.065 m motor to motor across the diagonal, 0.0181 m duct radius); 75 0.0601 (Fractal75: 0.075 m, 0.0226 m). The 85 is a point in the js core with no hull, so it takes the 75's (a choice, flagged to Ryan).
- **Before / after in a 28 in frame** (furthest off-centre the quad's centre can be and the pass still counts, metres):

| Class | Before: ring r 0.32 in the frame, sphere 0.8 r | After, edge-on | After, into a corner |
|---|---|---|---|
| 65 | 0.256 (any direction) | 0.305 | 0.431 |
| 75 | 0.256 | 0.295 | 0.418 |
| 85 | 0.256 | 0.295 | 0.418 |

- **The Worker** (`sim-retention.js`, a copy; boards later): `lineRunPasses` sweeps each step between samples. A square gate counts when the step crosses its opening in its own direction. The Worker subtracts the smallest class's half-width (`LINE_SQUARE_HW`, 0.0506 m) and adds the sweep slack, so no class's pass that the page counts falls outside it. A run starts and finishes on a ring; both tracks do.
  - The page checks every frame, the Worker every sample (15 Hz). A quad whose centre goes through the plane and comes back between two samples has passed on the page. So the Worker also credits a sample within the slack of the plane, inside the opening, on a step that moves the gate's way (review finding, fixed).
- **Board key:** `customTrackCanon` adds `['s', open, flat, dir]` to a square gate's row only. Every ring-only track keeps its key: the 8 live board hashes are unchanged (b743faf1d03a362c ... 143cc58669f28608). `tools/build_builtin_boards.mjs` carries the square fields through.
- **Live maps, the same question (reported, not changed):**
  - Every live gate is a ring whose opening is 0.93 x size, but whose pass sphere is 0.8 x size.
  - Edge-on, a clean pass through the ring's outer band is not counted by up to 3.7 cm for the 65 (on the 11 of 91 unique gates of 0.5 m and up), 2.9 cm for the 75 and 7.8 cm for the 85.
  - Below centre the band is 2.6-6.8 cm for the 65 on 90 of the 91 gates.
  - The target ring's ±6% pulse moves its visible edge by up to 3.4 cm.
  - The opposite case also exists: at the backyard shed door, shed window and trampoline zipper, and at the Rig-mix crate slots and tunnel mouths, the sphere credits a quad that is still beside the opening.
  - The Rig's Daily and Weekly courses have square openings (loft hole, pipe slit) passed by sphere.

### 15.2 Sprint (gates 0-4 of the loop, from the loop's pad)
Beginner arch, Reed turn (added), Portal A1 1.6 m, A2 1.2 m, A3 0.8 m.
- 19.2 m gate to gate straight; 19.5 m on the clock (gate 0 starts it; the pad leg is off it).
- Ryan: 17 s (1.14 m/s). Pace bot: 28.9 s (0.67 m/s), 1.7 x his time.
- Floors 1539 / 1273 ms (65 / 75), locked (pinned in `test_sim_playground.mjs`), all under 2500 ms as the board test needs for a sprint. No 85 board on the Playground (ruling 2026-12-04, §16 class guard). The 2.5 s hard minimum is the real gate.

### 15.3 Loop (16 gates)
After the sprint gates:
- Stack tower W face low (28 in, square)
- Dive gate (flat 28 in, square, down only)
- Single gate (28 in, square)
- Under P1 canopy (added)
- Behind the tower (added)
- Under the bridge, through piers 2 and 3
- Gate cube N face (28 in, square)
- Hop bars H1, H2, H3

Numbers:
- A race is one pass: gate 0 starts the clock and the last gate (H3) stops it (`isLineTrackId`, `afterLinePass`).
- 112.1 m gate to gate straight; 135.9 m on the clock.
- Ryan: about 60 s (2.27 m/s). Pace bot: 102 s (1.33 m/s), 1.7 x his time.
- Floors 8994 / 7444 ms (65 / 75), locked (pinned), all over 2500. No 85 board.
- A board run must finish inside 180 s (`validateSubmittedRun`). The loop needs 0.76 m/s on average to post; Ryan's 60 s and the pace bot's 102 s are both well inside.
- (Corrected 2026-12-03: commit 5138933 had called the run 3 laps and 427.7 m, with 2.38 m/s needed. That was wrong; see §15.10.)

**The dive gate's line:**
- In the tower's W face, out the E face.
- Hard right and climb to about 3.2 m, over the gate heading south.
- Dive down through it at about 54° nose-down. Its post is on the north side, clear of the line.
- Pull out south, swing east and north up the east side, then west through the single gate.

Cost: tower to dive gate 10.9 m, dive gate to single gate 27.9 m. It adds about 22.8 m on the clock over the loop without it (113.1 m). Ryan flew it and kept it. The cheaper variant B (A3, dive gate, tower S face out north, single gate) adds 16.1 m, but it changes the gate order and the tower face. It was not built.

**Checks in `tracks.py`:**
- No spline point enters another gate's zone or crosses another frame's opening.
- The lowest point is 0.35 m.
- The nearest collider on every leg is in `tracks.md`.

### 15.4 Map obstacle or added
- 13 of 16 gates double as map obstacles:
  - Four are 28 in frames used as square gates: `tower-W1`, `dive-gate`, `gate-single`, `gcube-N`.
  - The rest are openings with a ring sized to them: `arch-begin`, `arch-A1..A3`, `bridge-pier-2/3`, `H1..H3-under`.
- Added for the track: three 28 in rings in open air (Reed turn, Under P1 canopy, Behind the tower). Nothing is added to the map.

### 15.5 What went in (dev only)
- `tracks/playground-loop.json` and `tracks/playground-sprint.json` (the loop's first 5 gates, same pad, same keys), and their `tracks/catalog.json` entries.
- In `sim-tracks.js`: the `BUILTIN_TRACK_FILES` entries (loop, then sprint, after the Bando Loop) and the `BUILTIN_SPRINTS` entry.
- Pace ghosts `ghosts/playground-{loop,sprint}.json`: the line itself, with its vias, so the loop ghost dives down through the dive gate. Each flies once, from gate 0 to the track's last gate (A3, H3), at a steady speed, 8 Hz. Its time is `line.json`'s `pace_ms`: 1.7 x Ryan's flown time (`tracks.py` `FLOWN_S`, `PACE_FACTOR`; 1.7 is the coach's bronze factor, `sim-coach.js` `MEDAL_FACTORS`), so a beginner's pace: sprint 28.9 s, loop 102 s. The HUD's "VS PACE BOT" shows that time. Do not run `tools/gen_whoop_ghosts.mjs`.
- Every page boot now fetches the two track files and the two ghosts. The fetch is all-or-nothing, so all four must ship together (Pages publishes tracked files only).
- Test exemptions:
  - `test_sim_retention.mjs`: the Daily Line pool skips map `playground`.
  - `test_sim_race_offer_page.mjs`: a sprint on a closed map must have no board.
- New tests in `test_sim_playground.mjs`:
  - registered dev-only;
  - the files are the generator's;
  - square gates on their openings;
  - edge and corner limits per class;
  - the dive gate down only;
  - out-of-turn miss and the just-passed exemption;
  - one long frame still passes;
  - page/Worker parity;
  - a Worker run along the line passes all 16, and one up through the dive gate stops there;
  - ring canon unchanged;
  - the race-offer guard;
  - the page wiring (`spawnTrackData` and `updateGates`, run on the loop: the class reaches the check, only the dive ring is flat);
  - shared codes naming a Playground track;
  - the Worker crediting a through-and-back between samples;
  - the floors (pinned) and the pace bots: 1.7 x Ryan's times, one pass each, raced as the page runs a line (starts at gate 0, every gate in order, no miss, one finish just before its time).
  Mutation checks: dropping the zone in `updateGates`, the flat ring, the share-code guard, the Worker's near-plane credit or its direction check each fails a test, and so does putting back the old 3-circuit loop ghost.
- Not touched: `PUBLIC_MAPS`, `DAILY_LINE_TRACKS`, `FLY_THUMBS`, builder and share (`PUBLIC_MAPS` and `FLY_THUMBS` changed in (d); builder and share still not, §16 "Release"). These drop the square fields, so a builder copy of a Playground track (dev only) flies its frames as rings: the old 0.84 u sphere, the dive ring upright, the dive gate either way. The built-in tracks are unaffected.

### 15.6 Boards and the Worker deploy
- No Playground board until release (done in (d): ten board tracks). `build_builtin_boards.mjs` keys on `PUBLIC_MAPS`; the page's `builtinBoardTrack` needs `mapOpen(map,false)`; the Worker answers NO BOARD.
- At the v0.10.0 deploy, after the ramp physics is frozen:
  - Add `'playground'` to `PUBLIC_MAPS`, run `node tools/build_builtin_boards.mjs --write`, and update the board id pin (`test_leaderboard_builtin_boards.mjs:91`, 8 today, 10 after).
  - The square-gate Worker code is already in `sim-retention.js`, so it ships with whichever Worker deploy comes next. The 8 live boards are ring-only, so nothing changes for them. Custom submit takes a gate's `zone` from the POST, so a custom track posted with a square gate gets the square check on its own board. Custom tracks are insert-only and the square row changes the board key, so that only makes a new board; no existing board changes (review finding, checked).
  - **Through-and-back between samples** (the review's repro, `lineRunPasses` against the page's frame check, 40 sample offsets per case). Seven brake cases, crossing 0.3-1.0 m/s, 2-11 mm past the plane: before the fix the Worker missed 14-26 of 40, now 0. Creeping cases, crossing 0.06-0.14 m/s with braking, 0.3-0.9 mm past: 0 of 40.
  - **What is left: a poke shorter than one page frame.** Paired check: the page flies 60 Hz frames and the Worker gets every 4th frame of the same flight (256 flights a case). When the centre stays past the plane for 23 ms or more (two frames), the Worker misses no page pass. When it is past for 3-12 ms, the page counts the pass only when a frame happens to land there (48-180 of 256), and the Worker misses 12-25% of those (12-22). The speed doesn't matter: 0.1 m/s with a 0.3 mm poke and 1 m/s with a 2.9 mm poke both last 11.7 ms and give the same 22 of 180. Those pokes need a stop of 1.7 g at 0.1 m/s or 17 g at 1 m/s. Left as is. Repro: `poke_sweep.mjs` and `poke_paired.mjs` in the session scratchpad (not committed).
  - Each track adds 2 boards (65/75): no 85 board on the Playground (`sim-retention.js` `boardClassesFor`; ruling 2026-12-04, §16 class guard). Key: `b.` + sha256(canon) + `.p` + PHYS_VER.
- **Deploy:** Ryan runs it from `C:/Users/Risfo/Claude Code/files` on main after the merge:
  1. `git pull --ff-only`
  2. `cd workers/sim-leaderboard`
  3. `npm run predeploy` (it checks PHYS_VER against the live page)
  4. `npm run deploy`

  Never `migrations apply`.
- PHYS_VER bumps when physics on an existing map changes, so a ramp fix after the boards open resets every board. That is why the boards open with v0.10.0.

### 15.7 Race offer and Tracks picker (built)
- `mapRace` returns null on a closed map (`mapOpen(mapId, DEV_UI)`), so the offer, T and RACE gave no Playground race without `?dev=1` until (d); now public, they give the Playground Sprint.
- `flyPickedTrack` sends a closed map's track to the Rig (`archivedToRig`), as an archived map's link.
- Shared codes (line links, duel codes, track links, Import): the page flies the track the code's id finds, built-ins first, whatever map the code names. So a hand-made code could name `playground-loop` under the Rig's map. `closedTrackRef` sends such a code to the Rig. The hole was older than the Playground (it reached every closed map's tracks); the review found it.
- Tracks picker: the tabs are filtered by `mapOpen(id, DEV_UI)`. With `?dev=1` the Playground lists Freestyle, Playground Sprint and Playground Loop.

### 15.8 Freestyle numbers (sent to the freestyle-board session)
**Ruled (Ryan, 2026-12-03): Angle 180 / 450 / 1,100; Acro 500 / 1,700 / 4,500.** They are in PR C (ryanroths/quadmath#405, commit af5cf82), `MEDAL_LINES['playground']`; `test_sim_fs_run.mjs` asserts them and that `mapIsIndoor('playground')` is false. Every map's lines are provisional: once PR C is live, Ryan flies five runs per mode per map and the lines are reset from those. The proposal below is kept for the record.

Points column: outdoor (`playground` is not in `INDOOR_IDS`). Scored on PR A's run scorer; the 18 indoor pins reproduce.

| | Bronze | Silver | Gold |
|---|---|---|---|
| Angle, proposed | 200 (B1 201) | 450 (S2 487) | 1,100 (G2 1,156) |
| Acro, proposed | 500 (A1a 590) | 1,700 (A2a 2,012) | 4,500 (A3a 4,847; owner gaps 4,640) |
| Current (indoor maps) | Angle 200 / Acro 600 | 500 / 2,000 | 1,300 (House 1,100) / 5,000 (House 4,000) |

- Alternatives: Angle bronze 180 (B1 clears 200 by only 1 point); Acro silver 1,800 or 2,000.
- Corrections to §15.8 of the proposal:
  - Posts with >= 1 m clear: 17, not 19 (the H3 posts have 0.06 m clear).
  - `cradlePostList`: 85, not 91.
  - Clean 0.30 m Proximity faces: 11 / 14 / 42 depending on the counting rule (hedges, culvert walls, T1-T4 canopies); no route uses more than 4 a run.
  - Loop objects: 27 by the geometry test (13 by hand).
  - Matty objects: 28. Dive room: 1,492 m². Dive routes are unflown.
- Blockers on the freestyle side:
  - `files-fsrun-c/tools/test_sim_fs_run.mjs:66` asserts no Playground lines.
  - `files-fsrun-c` lacks the Playground map.
  - The Acro routes came from another session's scratchpad.
- Side finding: Bando is in `INDOOR_IDS` although it is outdoors.

### 15.9 Unlisted: not built (ruling 4)
- **Done in (d), v0.10.0 (2026-12-05): public.** The list below is what it took; §16 "Release" has what was built.
- The map stays `?dev=1` only until public release. `?map=playground` without it lands on the Rig.
- **Release** (one commit, then one deploy, with v0.10.0):
  - `PUBLIC_MAPS`;
  - `build_builtin_boards --write` and the board id pin;
  - `FLY_THUMBS` and `assets/sim-thumbs/playground.jpg` (missing);
  - test pins (`test_sim_csp`, `test_sim_mobile_launch`, `test_sim_archive_routes`);
  - copy (`index.html`, `sim.html` comments, the placeholder slides' credit line);
  - drop the two exemptions;
  - restamp, merge, Worker deploy.
- **Still to do:**
  - Ryan flew the sprint and the loop (2026-12-03); the floors and the pace ghosts are locked. Done.
  - Browser suites (Ryan's go 2026-12-03; one session at a time).
  - The phone frame-rate run on the live site (no `?dev=1` needed after (d)'s deploy).
  - The page-side ramp wiring when Ryan says go.

### 15.10 Where the 3-lap reading came from (2026-12-03)
Ryan flew the loop and it finished after one pass. Every named track is one pass: `sim-tracks.js` `isLineTrackId` is true for everything but blank, freestyle and the legacy City tracks, and `afterLinePass` starts the clock on gate 0 and stops it on the last gate. `sim.html` `RUN_LAPS = 3` applies only to the legacy City loops. The Worker agrees: `validateSubmittedRun` runs a line through `lineRunPasses`, one pass. A read-only audit, checked by a second agent, found where the 3-lap idea lives.

**In this branch (fixed):**
- `tools/build_playground_tracks.mjs` built the loop ghost as 3 closed circuits (`laps = 3`, 886a5c8), copied from the other loop builders.
- `tools/playground/tracks.py` `RUN_LAPS = 3` (5138933) read `sim.html`'s City-only `RUN_LAPS` as the loop's run. That produced the 427.7 m run and the 2.38 m/s board figure.
- `test_sim_playground.mjs` cut the loop ghost's "first lap" at `lapTime / 3`.
- No track file has a laps field (all 45 `tracks/*.json`).

**Elsewhere (reported, not changed; Ryan's call):**
- **Ghost files.** Before this fix, 38 of the 44 files in `ghosts/` flew 3 circuits on one-pass tracks; 37 still do. The HUD's "VS PACE BOT" shows the file's `lapTime`, about 3x the bot's real finish, and a pilot slower than the bot sees it fly on past the finish.
  - Public maps:

    | Track | HUD shows (s) | Bot finishes (s) |
    |---|---|---|
    | Rig Loop | 97.9 | 31.3 |
    | House Loop | 113.3 | 35.9 |
    | Backyard Lap | 177.7 | 48.3 |
    | Warehouse Loop | 249.5 | 79.0 |
    | Bando Loop | 259.9 | 84.1 |

  - The other 32 are on archived maps. Their Daily Line pool is reachable without `?dev=1` through `?dailyline=1`, and a Pace chase day races the hosted ghost.
  - Right already: the four sprints (rig, house, depot, playground), which are one pass, and the legacy `track_0` / `track_1` City ghosts, which are really 3 laps.
  - The backyard ghosts fly 7.5 u/s: commit 09804f2 scaled their positions x1.25 without retiming them.
- **Builders.** Each sets laps 3: `gen_whoop_ghosts.mjs:13`, `build_depot_loop.mjs:74`, `build_house_loop.mjs:71`, `build_bando_loop.mjs:77` and `build_house_yard_lap.mjs:72`. Re-running `gen_whoop_ghosts.mjs` would also rewrite every file's `phys` tag (never run it).
- **Tests that pin the 3-circuit ghosts:**
  - `test_sim_house_yard.mjs:894-905` pins `house-loop`'s ghost by sha256; `:783` pins the yard lap ghost to its builder.
  - `test_sim_depot.mjs:492-499`, `test_sim_bando.mjs:396-403` and `test_sim_house.mjs:273-279` pin each ghost to its builder.
  - `test_sim_rig_daily.mjs:204-215` says "the page counts three laps" for the Rig Daily, which the page runs as one pass. The Daily lap bounds (`sim-retention.js:521-526`) are reasoned per lap.
  - The 3-lap autopilot flights in the bando, depot and house-yard tests are flight checks, not run claims: fine.
- **Page copy.**
  - Live: the How-to menu (`sim.html:8034`) says "A 3-lap run starts at gate 1"; a run is one pass from gate 0.
  - `sim-promo-section.html:15` and `:33`, and `CLAUDE-CODE-HANDOFF.md:25`, say "3-lap race".
  - Comments: `sim.html:2380-2387` and `:2605`.
- **Latent defaults:**
  - `makePaceGhost` defaults to `laps || 3` (`sim-tracks.js:861`), and so does `pacePositions` (`sim-retention.js:3660`). Every caller passes laps today.
  - `lapLength` / `lapLengthMetres` (`sim-tracks.js:435`) measure a closed lap, including the closing leg. They feed the builder's length readout.
- **Not affected:** floors (`builtinFloorMs`, one pass, no laps), the Worker's line runs and boards, the medals and the result card.

## 16. Part 1b: the page-side ramp wiring (built 2026-12-03, local)

Worktree `files-ramp1b`, branch `sim/playground-ramp-wiring` off 4400b01, not pushed. Layout 64d917e730ed (unchanged: friction lives page-side, since a friction key in layout.py's records moves layout_version).

**Commits**
- eab99a8 wiring: `rampToModule`, `coreWorld`, `CORE_RAMP_ID0` (1,000,000 + i, explicit ramp ids), `coreRampOf` in sim-core-adapter.js; buildMap returns `ramps`; buildPlayground's 33 ramps carry `PLAYGROUND_SLIDE_FRICTION` (0.1 both, PROVISIONAL); the 432 '~' stepped slices tagged `_tag:'rampProxy'` and dropped from the core's list only (the js core and the page keep them); `bfWorldKeys` from the core module's `WORLD_KEYS` (v0.9.0 has none: ramps never sent, stepped slides stay); ramps in `bfWorldSig`; coach_rig_pilot's mapWorld goes through `coreWorld`.
- fb06ae5 slide rules (ramp-contract.md): latch = contact flag 4 on a slides-only map, or a CONTACT naming a slide's ramp, 300 ms of sim time; dead slide = on a slide with Betaflight disarmed: no noteCrash (coach, tricks), no stuck read, no turtle or respawn prompt; Easy arm switch's rising edge arms at once mid-slide (tryArm fromAuto); Betaflight reboots (Tune load, collider resend) held until off the slide and still (< 0.1 m/s, < 1 rad/s).
- e2531a2 LOCAL ONLY: vendor of fly bundle r4c-bb9e1f5 (VERSION v0.9.0-34-gbb9e1f5, wasm sha256 a389c2a0…). Carries v0.10.0's unreleased contact law: landings change on every map. Swap for R5.
- R5 swap (LOCAL ONLY, like e2531a2): fly bundle r5-80a89d6 (sim-core contact/ramp-r5 80a89d6, VERSION v0.9.0-36-g80a89d6, wasm sha256 aa60ac72…). Only VERSION and the wasm differ from r4c. A near-flat touchdown on a ramp's top lands as on a box top. Old maps 12/12 identical on it; the Playground sends the same 285 boxes + 33 ramp calls as on r4c; the page loads it (console: 285 world boxes, 33 ramps). Node: 89 pass, 3 known (coach and rig_daily: VERSION; house_yard: compares ghosts/house-loop.json with origin/main, which #407 cut to one pass). Both LOCAL ONLY commits come out before any merge. Fly it: launch config `quadmath-ramp1b`, http://localhost:8798/sim.html?dev=1&map=playground&track=freestyle.
- 197d9d0 + 4d7de77 board guard: `coreLocalBuild()` makes the four maybeSubmit* return early. The local page otherwise posts to the production Worker. Fails closed (4d7de77): only a plain release tag `vX.Y.Z` posts (every sim-core VERSION on main so far has that shape); a describe, `-dirty`, `-rc1` do not. Two commits: drop both if unwanted. If the branch picks up main, check PR 404's freestyle submit for a fifth path.
- f383fed review fixes (two read-only review workflows, every finding adversarially verified):
  - dead = Betaflight's own `cs.armed`, not the page's intent (`coreArmed()` keeps the switch's arm after Betaflight disarms itself, e.g. runaway takeoff after a tilted re-arm), and not in a turtle;
  - a dead touch sets the reboot hold at once (`slideTouch`): the 2 Hz disarmed watch could first look after the 300 ms latch went cold, the quad still skidding off the end;
  - `bfPendAfter`: a Tune edit made disarmed mid-slide is kept (with or without kept ones) instead of loading or flushing (both reboot Betaflight and stop the slide dead); bfPend says "APPLIES OFF THE SLIDE" for it. Contract rule 3 names only edits made while armed: holding one with nothing kept is this session's addition (Ryan's call; to undo, swap bfPendAfter's first two lines back). No ramp is under 15° (atan 0.1 = 5.7°), so no quad rests on one and an edit never waits on a parked quad;
  - 6cee6c7: a re-arm (Betaflight armed again) ends the hold, so a later disarm far from any slide is not held;
  - tests: each fix, the two vacuous Easy-switch assertions made real, the pilot's whole off-then-on re-arm sequence; 11 mutations, all caught.

**Old maps byte for byte** (scratchpad `core_world_dump.mjs`: logs every `sc_world_*` call with its int32 payload, from each tree's own sim.html `bfWorld`): base 0fcd79e vs branch (first at fb06ae5, again at 6cee6c7), 12/12 MAP_IDS identical on the v0.9.0 core and on the bundle; no ramp calls on old maps; control (Rig box 0 moved 1.5 µm) caught. City is built by the page (not in MAP_IDS): covered by reading only. Playground on the bundle: 285 boxes + 33 `sc_world_ramp` calls.

**Browser suites on the Playground tip 4400b01** (Ryan's go 2026-12-03): 129 pass, 5 fail. Each failure re-run alone, and the four still failing A/B'd alone on base 0fcd79e (no Playground):
- sound: the full run failed "beeper voice 0"; alone, both trees pass the beeper (it comes first) and fail "steady-speed wind samples" (4 on 4400b01, 6 on base). Wind fails on base too; the beeper miss did not repeat.
- easy_mode: the full run failed "upside down on the bridge, clearance 27 mm" (that run's quad came to rest at upZ 0.38 on the 100 mm bridge; alone, both trees rest it upside down at 88 mm). Alone, both trees fail on "no CDP page", in different tests. The bridge miss did not repeat.
- keys_hover: passed alone.
- rooms_wrangler: A/B back to back: 4400b01 pass, pass; base pass, FAIL ("NO SUCH ROOM": 6 s room TTL vs 12 back-to-back creates under load). No rooms code differs between them.
- share: 1 of 3 on 4400b01, 2 of 2 on base. The two misses were "no CDP page" in a different test each run, and the third pair (back to back, gated on a quiet machine) passed 19/19 on both.
Nothing here points at the Playground (these tests, sim-3d, sim-core-adapter and the sound and share code are unchanged between the trees, sim-feel by a cache stamp only; sim.html and sim-maps.js carry the map and its tracks), and no failure repeated on the tip that did not also fail on base or pass on a re-run. Not covered: 1b itself in a browser (needs the bundle; Ryan flies it).

**Node tests on the bundle** (at 197d9d0 and at f383fed; 4d7de77/6cee6c7: their two test files and 13 mutations only): 90 pass; test_sim_coach (RIG_LINES_CORE must equal VERSION) and test_sim_rig_daily (VERSION in its block) fail by design. Physics-pinned ones (stuck, easy_mode Node parts, perch) pass on the new contact law.

**Smooth slides (Ryan flew R5 2026-12-03: "every notch in the slide ... covers 40 to 50% of the FPV view"; 869c0a0, layout 64d917e730ed unchanged)**
- Drawing: `playgroundRampSlab` (sim-maps.js) draws each of the 33 ramps once as the solid sim-core collides with (a BoxGeometry with its corners moved: top top0 at a0 to top1 at a1, underside `thick` below, vertical), same materials, shadows, `lookBoxUv` tiling, merges as before. The 432 '~' slices keep their colliders (`box()` pushes it, `_tag:'rampProxy'`) and their meshes are removed. Nothing raised on the beds existed: the notches were the slices.
- Unchanged: colliders (one per record), core world uploads byte-identical on all 13 maps (Playground callsSha 633bdef429d6), layout version. The js core still rides the slices, up to 5.7 cm above the drawn surface (drawn never above physics on either core).
- Test (test_sim_playground.mjs, 21 pass): each ramp drawn once, every slab corner on its ramp's prism (1e-4 world), and every other drawn triangle and edge line, cut to each ramp's footprint less 1 mm, no more than 1 mm above the ramp top. 9 mutations caught (slices drawn, slab +2 mm, flat, ends swapped, wrong axis, underside up, lips missing, a raised chevron, a 2.5 mm seam strip).
- Old drawing measured: 854 triangle/footprint pairs up to 5.7 cm above the ramps; new: 0.
- Pilot's eye (scratchpad slide/eye.mjs: sim-core R5 slides each quad disarmed from the top segment, nose downhill and uphill; at the midpoint the page camera, pos + q x tilt about +X, lens vfov 86.6 at 16:9, raycast 64x36): camera (CG) 10 mm above the bed on the Air65, 14 mm on the Fractal75, body flat on the bed, contacts on it. Stepped drawing covered 17-60% of the view (Air65 fwd 48/41/24% at 0/30/45 deg; Fractal75 fwd 60/38/25%); smooth 0% in all 24 views. Open slide 30 deg fwd: sky 41, lips 27, bed 21, park beyond the end 8, ground 3. Tube 30 deg: walls 65, floor 19, roof 15, the exit or entry beyond; no near-plane clip (bed >= 14 mm along the lowest ray at 0 deg).
- Seen and left (colliders, so a layout change): lip tops step 1-13 mm at the open slide's bends; the tube roof's underside steps ~28 mm at its bends (the ramps' thickness is vertical and changes with slope). Both drawn exactly as the physics has them.
- Shots: headless Chrome on the GPU, page on the bf core, quad teleported to the midpoint pose, camera 30 deg, one frame, rAF frozen (scratchpad slide/shots.mjs; HUD, legend, toasts hidden). Air65 and Fractal75, both slides, fwd and back, sent to Ryan 2026-12-03.
- Restamp: sim-maps.js changed, 16 files' ?v= stamps.

**R6 swap (Ryan, 2026-12-04; 60ef815 LOCAL ONLY, like e2531a2/f074540)**: fly bundle r6-1da5444, VERSION v0.9.0-47-g1da5444, wasm sha256 b24dd04c (the wasm v0.10.0 ships). Against R5 only VERSION and sim-core.wasm differ. Node: 89 pass + the 3 known. Its one change (HULL-FLAG4): a ramp held by the hull alone sets contactFlags 6 (2|4), where R5 said 2.
- What reads it: the only bit-4 test in the page is noteSlideFlags (sim.html, once a frame on the frame's last tick) -> slideTouch -> the 300 ms slide latch. Every other reader masks bits 0-1 (scrape sound `&2`, stuck `&3`/`&2`, tricks contact `&3`, keys hover / count / Easy `&2`), so 2 and 6 read the same there. No equality test, no stored or hashed flag. Proximity (tube/culvert) is geometry, not flags. Old maps never set bit 4.
- What the latch gates, disarmed only (slideDead needs !cs.armed and no turtle): crash events skip coach/tricks noteCrash; stuck resets (no STUCK hint, stuck turtle / F flip); noteFlip's FLIPPED/STUCK hold; the Easy arm switch's rising edge arms at once; the Betaflight reboot hold (Tune rates/throttle/CLI 'APPLIES OFF THE SLIDE', kept edits wait, collider resend waits). Armed: nothing (the hold is cleared every armed frame).
- Measured, in motion (scratchpad slide/flags.mjs: R5 vs R6 wasm on the page's world, 36 scripted runs: both quads, both slides, full runs fwd/back, crest crossings, upright and inverted drops, off the end at 3 m/s; page latch modelled at 30-240 Hz, every phase): physics and events identical in all; 2->6 at slide ends and crests (Air65; Fractal75 only after inverted drops); R5 already latched at every one of those moments (a CONTACT with the ramp's id at first touch, bit 4 from the rims/bed); R6 never starts a latch R5 lacked, it keeps one on at most 34 ms longer. The review's tracer: tails median 17 ms, max 50-67 ms. Nothing the pilot can notice (stuck needs 1 s, the flip hint 1.5 s).
- New, at rest (the review's verifier found it; reproduced): an Air65 parked disarmed on the deck with its centre 1-3 cm before a crest line (SLIDE x -1.33..-1.31, TUBE z -7.82..-7.81) rests with its hull on the ramp's top edge: R6 reads 6 every tick, latch on 125/125 frames for as long as it sits; R5: 2, one ramp CONTACT at 16 ms, latch off after 300 ms. So parked there disarmed: Tune edits wait with 'APPLIES OFF THE SLIDE', edits kept from flight do not load on that landing, the Easy switch arms at once, stuck and flip hints stay off. Fractal75: not reproduced (flags 2). Placed by teleport, not flown. Fix offered (Ryan's call): bit 4 latches only while the quad moves (|v| >= 0.1 m/s or |w| >= 1 rad/s, the hold's own stillness test); a CONTACT with a ramp id still latches. Ruled and built 2026-12-04: the motion gate below.
- Rest sweep (2026-12-04, scratchpad slide/rest.mjs: the page's world and contactPlant, R5 vs R6, disarmed, run until still 2.5 s, the page latch over the last 2 s): 5,576 rests, both quads, both slides. Releases every 0.2 m down every bed and floor (3 across, 4 yaws); the last 0.2 m of each bed; drops on the ground from 0.3 m before to 0.5 m past each low end; the deck 10 cm before each crest (0.5 cm steps, 3 across, 4 yaws). Physics identical in all. Neither slide holds a disarmed quad: every release slid off the low end and stopped on the ground 0.1-1 m past it, flags 1 on both builds, so slide ends at rest: nothing new. The one new class is the crests: an Air65 parked on the deck 0.5-3.5 cm before either crest line, any yaw, anywhere across: R6 6 and the latch on 125/125 frames, R5 2 and off. Fractal75: none. Not swept: inverted rests at a crest, lip tops.
- Replay-wide check (any 2->6 tick more than 300 ms from every R5 latch source, over the core's 7,766): Ryan (2026-12-04) wants "nothing new in motion" to rest on those ticks, not on the 36 runs. The ramp session is exporting them (r6-flag-ticks.json, with the 300 ms latch distance; its test world uses layout ids, ramps 79..117, and marks which CONTACT ids are ramps); not replayed yet. Until then the in-motion claim above rests on the 36 runs.
- Harness trap (the verifier's): tools/coach_rig_pilot.mjs mapWorld() sends no ramps unless worldKeys is passed; test_sim_playground_perch.mjs uses that default, so it never sees ramps.

**Review of the smooth slides (2 lenses) and what changed**
- Fixed: slab tops steeper than 30 deg along x (bed1, lips 1-2) took lookBoxUv's wall projection (steel turned 90 deg, stretched 1.8-2x, a seam at the bed1/bed2 bend): `playgroundRampUv` tiles every slab's top and underside as a floor, (x, z) / tile.
- Test hardened: scans the whole map group (not only vis), skips only the sky by name (artKeep skipped edge lines and any artKeep decor), takes Line, LineLoop, Points and InstancedMesh (each instance), checks 8 distinct corners, visible, top winding up, underside down, top uv (x, z). 18 mutations, all caught by the slides test (the 9 before plus: lips at zero thickness, slab invisible, inside out, tops by lookBoxUv only, artKeep decor, decor in the map group, an instanced decor lifted 5 cm, a Line and Points 5 cm over bed2).
- Stale text fixed: the Playground credit line ('stepped placeholder slides'), the no-ramps console note, the buildPlayground header, the slab comment (lips, walls and roof step 1-3 cm at bends, as the physics), docs/sim-art-direction.md, export_js.py's header comments (sim-playground.js regenerated: comments only, layout 64d917e730ed).
- Texture check (0ead4a8): bed1 from the top, Air65, camera 30 (scratchpad slide/shots_top): the steel runs straight down across the bed1/bed2 bend, no seam, no notches. The proof of the projection fix is the test (top uv (x, z) / tile) and its 'tops by lookBoxUv only' mutation; the steel is too plain in frame to show its orientation.
- Left, Ryan's call: on a core without ramps (the 85 class, which flies the classic core; ?core=js; a failed bf load) the quad collides with the slices it can no longer see, up to 5.8 cm above the drawn slide (drawn below the physics, never above). Ruled 2026-12-04: none of the three flies the Playground (class guard below).

**Motion gate (Ryan's ruling 1, 2026-12-04; worktree `files-ramp1b-motion`, branch `sim/playground-latch-motion` off fb5cdd6)**
- Rule: the ramp flag (contactFlags & 4) latches only while the quad moves, |v| >= 0.1 m/s or |w| >= 1 rad/s (`slideStill()`: cs at the frame's end, the velocity interpolated, w the last tick; lengths of the vectors, not an axis). A CONTACT naming a slide's ramp latches moving or not (a touchdown on a slide still gets its 300 ms). The reboot hold ends on the same `slideStill()`.
- Effect: an Air65 parked disarmed on the deck before a crest is off the slide 300 ms after it stops settling: Tune edits made there load at once, the Easy switch does not arm at once, stuck and flip hints work there. A dead slide in motion: unchanged (on the real core, the gated latch equals the ungated one on every frame of every run below).
- Unit (test_sim_slide_rules.mjs, the page's functions over stubs; the stub quad now moves 1.5 m/s unless a test says still): a new test for the line (boundary rows on vector lengths), parked after sliding in (off within 300 ms of stopping, the hold goes, a Tune load applies, no Easy arm), a CONTACT while still (300 ms, then off), armed, the js core; wiring pins for the gated line and the hold's stillness. 9/9.
- Real core (new tools/test_sim_slide_latch_core.mjs: the bf core on the page's Playground world, frames as stepCore runs them, the page's slide block and tickEasyArmSwitch cut from sim.html, bfWorldWatch's hold asks at 2 Hz; skipped on a core without ramps, so on v0.9.0 once the LOCAL ONLY vendor commits go):
  - parked 0.5 / 2 / 3.5 cm before each crest, 4 yaws, 3 across, both quads, 3 s: on the slide no later than 300 ms after its last moving frame or ramp CONTACT, off the slide the last 2 s, no hold once parked; every Air65 spot parks; the flag at rest still seen at both crests (Air65), so the test still sees the case;
  - a dead slide from just below each first bed's top, both quads, both slides, 30 / 60 / 144 Hz, 3 across, to rest on the ground: on the slide every frame from the first ramp touch to the last, the same frames as the flag alone would give, off 300 ms after; the hold from the first touch (set by the touch, not by an ask) until still, gone at the first ask after;
  - the slide disarm: the Easy switch arms the quad on the slide, disarms it (dead and held at once), 300 ms dead (150 ms on the tube's 1.4 m first floor), its rising edge re-arms mid-bed (within 300 ms; a pending Easy crash wait cleared), 1.5 s flown out armed, off the slide 300 ms after its last touch; both quads, both slides.
  - About 70-80 s here (the parked sweep is most of it).
- Expected (Ryan's ruling 2026-12-04, he flew it: real pack behaviour): a Fractal75 with any of its pack over a crest tips over and slides down the slide, on the slide as it goes. The test asserts it: 36 of the 72 crest spots tip (every 0.5 cm spot, and the 2 cm ones with the pack across the crest; `packOver` from the pack's length, width and heading), the other 36 park. The physics session's cause: the pack is its 4 corner points and the edge hull is the rims and canopy only, so an overhang has nothing under it.
- Stay-put distances (Node, 2026-12-04, R6 v0.9.0-47-g1da5444, layout 64d917e730ed; notes/physics-v010/playground-park/README.md): every authored perch's box, each side's drop and crest runs and its convex corners (99 points), the quad level, 8 headings, from 1 mm over the top, 3 s of 60 Hz frames, 2 mm steps; parked = still the last 1 s at its rest height. How far in the centre must be, worst heading (best):

| Spot | A v0.9.0 Fractal75 | B R6 Air65 | B R6 Fractal75 |
|---|---|---|---|
| slide and tube crests | (no ramps) | 2 mm | 32 mm, pack across (8 mm along) |
| plain edges: hub pads P1-P3, flower heads F1-F4, tower crown and top deck, culvert roof (61 points) | 2 mm | 2 mm | 8 mm, pack along (4 mm across) |
| convex corners, in from both edges (34 points) | | | 4 mm (0 mm) |

  Every box top in the layout (254 open ones) holds both quads at its centre at all 8 headings, but the slide's and tube's legs (8-10 cm posts), which hold neither. No perch is closed to a 75. The top deck's two corners by the tube crest are the tower's SW and SE posts (14 cm square), not a perch corner.
- R6's flags against R5's through the page latch (Ryan's ruling 3; the ramp session's r6-flag-ticks.json: 409 flights, 7,766 changed ticks; the slide block at 1b4284e, 30 / 60 / 120 / 144 / 240 Hz, 4 phases each): no latched frame lost. R6 latches 214 / 445 / 885 / 1,172 / 1,870 frames R5 does not; 159 / 352 / 739 / 807 / 1,671 of them are more than 300 ms from every R5 latch source (up to 385 ms). Each is the tail of a latch R5 also has: R6 reads ramp (flags 6) where R5 reads box (2), at most 85 ms after an R5 ramp touch, always moving; no R6 touch starts a latch alone. Effect: a dead slide lasts up to 85 ms longer; armed, a Tune edit made then is pended up to 85 ms longer. **Accepted (Ryan, 2026-12-04).**
- Harness fix: the test's place() now sets the centre at the true rest height (hullBelow + packDrop). It used hullBelow only, which on v0.10.0 starts a Fractal75's pack 7 mm inside the top; rest.mjs did the same. Re-measured both ways: crests unchanged, box tops 8 vs ~15 mm.
- Mutations (scratchpad slide/mutate_gate.py, sim.html restored byte for byte): 13, all caught by the unit test; the real-core test alone catches 8 of them (the gate removed or inverted, speed on one axis, the speed line at 0.5, the hold never ending, the hold ending while still moving, a touch not setting the hold, the switch not re-arming). The 5 it misses (spin on one axis, the spin line at 0.1, <= for <, no spin test, a CONTACT gated too) never come up in these flights; the unit test pins them.
- Review: three read-only lenses (page behaviour, test fidelity, ruling and text), 7 findings, each put to two skeptics. One survived: this file's "Not built / known" line on parked Tune edits (fixed). Four refuted ones were acted on anyway: the core test's hold checks followed from "on" (now the raw hold, asked at 2 Hz), the at-rest guard pooled both crests (now per crest), the easyCrashAt check was always true (now a real one), a stub comment.
- Node: 93 files, 90 pass; the 3 known fail (coach and rig_daily: the vendored VERSION; house_yard: origin/main's house-loop ghost). Stamps current.

**Not built / known**
- An armed quad idling on the 34° entry can still read stuck after 1 s (Easy 'stuck' disarm).
- Reboot paths still unheld mid-slide: bfRatesFromLink (calls bfApplyRates directly), newPack (`LAND FOR A NEW PACK` passes on a ramp), takeover / class switch.
- A disarmed Tune edit made mid-slide waits until the quad is off the slide and still (as bfRatesWatch's own loads already did). Since the motion gate, one made while parked still on a crest's edge (flags 6, nothing moving) loads at once: the flag alone no longer holds a still quad.
- Slide Disarm combo surviving its own disarm (issue 383, not to build).
- Friction 0.1 provisional: Ryan sets it when he flies.

**Class and core guard (Ryan's rulings 2026-12-04; branch `sim/playground-85-block` off the motion gate)**
- Rule: the Playground flies on the Betaflight core only. Refused there: the 85 (classic physics), `?core=js`, and a 65 or 75 whose Betaflight did not load. The js core has no ramps, so the quad floats over a slide.
  - `sim-retention.js` `BF_ONLY_MAPS` (`['playground']`).
  - `sim.html` `mapRefusal(map, type)`, keyed on the class (`droneType` and `BF_CLASSES`). Never on the build, the frame or the Preset list.
- Wording, checked in this order (the core first: on `?core=js` no class flies it, so it names none):
  - `?core=js`: "THE PLAYGROUND NEEDS THE BETAFLIGHT CORE — NOT ON ?core=js"
  - the 85: "THE 85MM CLASS CAN'T FLY THE PLAYGROUND — PICK THE 65 OR 75" (Ryan's)
  - a failed load: "BETAFLIGHT DID NOT LOAD — THE PLAYGROUND NEEDS IT"
- Picks are refused where the pilot is, and say why:
  - Fly: its card greyed, "Needs the 65 or 75" / "Needs the Betaflight core".
  - The Tracks picker: the tab greyed, the reason over the list, its rows, Build on this map.
  - Builder Import and Fly (the track still saved).
  - Drone type: the 85 greyed and refused, the picker put back.
  - Your build's preset and frame: `applyBuild` refuses before anything is set or saved.
  - A ghost or duel code pasted in Tune.
  - A ghost room: the join is refused through the same toast, and the room closed. The pilot stays where they are.
- Links, reloads and boots land on the class's own map (`classMap`: the 85's is The Warehouse, the 65's the Rig), unsaved, with the refusal:
  - `setMap` (every way onto a map), `?map=`, a saved map, a track link (its track kept this session), a line link, a spot link;
  - `?build=`: the build applies, then the map gives way;
  - a failed Betaflight load while on the Playground.
  - The closed-map rule still comes first (until (d): without `?dev=1` a Playground link went to the Rig with ARCHIVE_TOAST). Public from (d), the refusal applies without `?dev=1` too; the archive-first order is pinned on the Gym with a refusing stub.
- Boot order:
  - The early boot (before the tracks and `?build=`) lands a refused map quietly. `applyQueryBoot` says the refusal, last of its toasts (after RESET and a build's announce).
  - A link whose `?build=` can fly the map (a 75's Playground link opened on the 85) flies it after all, unsaved, with nothing said.
  - A later boot step that flies something else (a daily, weekly, drill, spot or secret link) has the last word, not the refusal.
- FLY THE 75: on the refusal when the flying class is refused and the 75 can fly the map (not for a 65 or 75 refused an 85 build).
  - It runs Drone type's own change (`droneSel.onchange`: the 75's build, PIDs, camera and core, saved), then the refused target: the map and track, the room (joined), or the duel (its map and pad, then the duel, and a line link's banner).
- Boards:
  - `boardClassesFor(map)`: the 65 and 75 on the Playground, all three elsewhere.
  - `builtinBoardTrack(tracks, id, class)` answers null for an 85 on a Playground track. So `normalizeBuiltinSubmit` (the page's check, the Worker's POST, a Daily Line's run on a built-in track) says NO BOARD; the Worker's board and ghost GETs answer NO BOARD (404); tops lists no 85 row.
  - tracks.py / tracks.md give the 65 and 75 floors only.
  - Nothing deployed: the Playground's tracks join the boards with the v0.10.0 deploy.
- Not touched: the Meteor75 Pro preset; the 85's half-width rows (gate geometry, not boards).
- Tests:
  - New tools/test_sim_playground_class_guard.mjs (14 tests): the page's functions cut from sim.html over stubs (mapRefusal, sayRefused / unsayRefused, refusedToClassMap, flyThe75, syncClassGuardUI, setMap's guard, Drone type, applyBuild, startFreestyle, flyMapChoices, applyTrackLink); text pins for the rest (rooms, duels, boot, the Worker's GETs); the boards on the shared code.
  - test_sim_playground.mjs: the Playground's boards are 65 and 75.
  - test_sim_build / test_sim_qa: the `?build=` boot pins.
  - test_sim_map_boot.mjs: no `?core=js` case or tour stop on a Betaflight-only map.
- Mutations: 74 (scratchpad block/mutate_block.py; the files restored and sha-checked after each): all caught by test_sim_playground_class_guard.mjs, the rooms, duels, boot and Worker paths by its text pins.
- Review: two read-only passes, each finding put to two skeptics. The first (page, tests, ruling and text): 7 survived, all fixed (the boot refusal covered by RESET; `?build=` judged with the old class; the room refusal a plain, upper-cased toast; a Tune paste moving the pilot; this section missing; the boards test's name; tracks.md's 85 floors). The second, on the fixes: 6 survived, all fixed (the early boot's refusal before `?build=`; FLY THE 75 on a duel with no pad and no line banner; a later boot step covered by the refusal; FLY THE 75 offered to a 65 or 75; test_sim_map_boot.mjs's `?core=js` cases on the Playground; this section).
- Node: 93 files, 90 pass; the 3 known fail (coach and rig_daily: the vendored VERSION; house_yard: origin/main's house-loop ghost). Stamps current.
- Browser (Ryan's go 2026-12-05, TX16S unplugged; scratchpad block/browser_checks.mjs, judged by judge_browser.py): 31 of 31.
  - A, a saved 85 with the Playground saved: boots The Warehouse, unsaved, the refusal the last toast with FLY THE 75; Fly's card and the Tracks tab greyed ("Needs the 65 or 75", the reason over the list), no other; a card, tab row pick refused in place.
  - B, a 65 `?core=js` Playground link: the Rig on the js core, the core's wording last, no FLY THE 75; Fly's card "Needs the Betaflight core".
  - C, an 85 Playground link: The Warehouse, unsaved, RESET then the refusal; FLY THE 75 flies the Playground on the 75, bf core, Drone type's change saved, the 85 greyed there; Drone type 85 refused, the picker put back.
  - D, a saved 85 reloaded twice: The Warehouse each time, the Playground still saved, the refusal last; FLY THE 75 from there.
  - E, `?build=` links: a 75 build on the 85 flies the Playground, unsaved, nothing said; an 85 build on the 65 applies and the map gives way, the refusal last (its build announce is overwritten by RESET in the same task: only the refusal shows).
  - F, control: a `?map=` link saves its map anyway.
  - `test_sim_map_boot.mjs`'s js tours: pass.

**Release: (c) and (d) on `sim/v010-release-pg` (2026-12-05; worktree `files-release-pg`, off 7915e48)**
- Ryan flew the fly tree 2026-12-04/05 on the R6 bundle: slide disarm on both slides, a Tune edit on the deck applies, the 85 refused with FLY THE 75.
- (c) f9f0f35: 0fcd79e..02b0985 squashed onto (a)+(b), as `notes/physics-v010/v010-release-report.md` step 7 items 1-8 say. The LOCAL ONLY bundles (e2531a2, f074540, 60ef815) dropped; vendor/ is (a)'s v0.10.0 (the R6 wasm, b24dd04c). Pace ghosts rebuilt for PHYS 9 (`phys` 8 to 9 only). Its tree is the dry run's: Node 99 of 99.
- (d) going public, layout 64d917e730ed (no layout change):
  - `PUBLIC_MAPS` gains `'playground'`; `node tools/build_builtin_boards.mjs --write`: ten board tracks (`playground-loop` with its four frames' square fields, `playground-sprint`); the 85 has none there at run time (`boardClassesFor`): 28 boards.
  - `FLY_THUMBS.playground`, `assets/sim-thumbs/playground.jpg` (480x270, q84; `sim-looks.js` `playgroundThumb`, shot at 960x540 with the UI hidden).
  - Fly's five-card chooser (`.five`, only at more than four cards; `.four` only at exactly four): a row of five in a 952 px layer, 160x90 thumbnails; three over two, centred, at 572 px beside the launch card (559 < width < 1416, height 500 or more; 156 px thumbnails on a desktop, as the three were); a row of five at 764 px with 6 px gaps on a short landscape phone (128x72 at 844x390, about 100 px at 667x375, where the longer names wrap); two columns at 559 px or less, the fifth centred, each card a whole number of pixels tall (the thumbnail's height rounded through container units, its lines 16 and 12 px). With `?dev=1` and six cards, two rows of three.
  - Comments that called the Playground closed now say "an archived map's"; the closed-map tests use the Gym (`gym-court`) as the stand-in.
  - Both exemptions dropped (the Daily Line pool keeps the Playground out, now as for The Warehouse and The Bando: none asked for; a sprint's board is checked on every map).
  - Pins: `test_leaderboard_builtin_boards` (ids, square fields kept, the honest run through the dive gate from above), `test_sim_playground`, the class guard, `sim-tracks-test`, `test_sim_house`, `test_sim_archive_routes` (five cards), `test_sim_csp` (five maps; the js core's Playground row refused in place; back on the Rig before the room), `test_sim_mobile_launch` (five cards), `test_sim_race_offer_page` (the longest name now RACE THE PLAYGROUND), `smoke_sim_headed` (a greyed card refused in place).
  - Copy: `index.html`, `SIM-LINKS.md`, `workers/sim-leaderboard/DEPLOY.md`, `docs/sim-art-direction.md`, `docs/sim-tricks.md` (the Playground's 111 gap volumes).
- Browser (2026-12-05, after the physics session's "clear"; one at a time, 0 leftovers after each). The block's checks ran on (d) before the whole-pixel cards (a CSS rule for phones 559 px wide or less, nothing they read); the rest on the tip:
  - The block's checks: 31 of 31 without `?dev=1` (scratchpad block/browser_checks_pub.mjs) and 31 of 31 with it.
  - `test_sim_mobile_launch`: 2 of 2, twice. Before the whole-pixel cards, portrait 390x844 failed: the probe's point 3 px in from Close's bottom-right corner sits 9.9 px from the centre of its 10 px radius, so a fractional row (78.19 px thumbnails) put it outside.
  - `test_sim_archive_routes` 1 of 1; `test_sim_csp` 11 pass, 1 skipped (no Playwright), its rooms run through `WRANGLER=` (files' leaderboard install; `wrangler dev`, nothing deployed): the room made on the Rig, joined from the js tab; `test_sim_race_offer_page` 9 pass, 1 skipped (the RO_WORKER_ROOT probe).
  - Fly sweep (scratchpad block/fly_sweep.mjs: the test's phone emulation and probe at 14 sizes, against fd3add8's four cards). The 3 px corner probe already missed before (d) at 360, 375, 393, 414 and 430 wide, 812x375, and on Close at every desktop size. Now Close is clean at every phone size and at 1440 wide and up. Corner misses remain at 375, 412, 414 and 812x375 (fractional card widths) and on the top cards at 1280-1366 (87.75 px thumbnails). At 1024x768 the chooser sits under the launch card and scrolls, as the four did (Close at y 842, was 943). Not changed: no test covers them, and a tap there still lands.
- Known, not changed:
  - Between the Pages publish and the Worker deploy a Playground run gets `NO BOARD`.
  - A hand-made code naming `playground-loop` under another open map's id flies the built-in track its id finds, as for every public map's tracks (`closedTrackRef` covers closed maps only); `setMap`'s guard still refuses the 85 and the js core on the Playground.
  - The 667x375 phone gets about 100 px thumbnails in the row of five (under the 120 px the four kept).
  - Builder and share still drop square-gate fields (`openBuilder`, `sim-tracks.js` `sharePayload` / `fromSharePayload`, `saveCustomTracks`). Now that the map is public, a pilot's builder copy of Playground Loop flies its four frames as rings (0.84 u sphere, the dive ring upright, either way) on its own custom board; the built-in tracks and boards are unaffected. Review finding 2026-12-05; Ryan's call.
