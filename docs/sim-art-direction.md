# QuadMath sim art direction (Phase 1)

Plan plus one playable prototype. Visual only. Gate numbers, colliders on the
race line, leaderboard keys, ghosts, and daily/weekly seeds stay frozen.
Nothing here is copied from a game, and nothing is taken from WebFPV (GPL).

**Studio lock: Felt Scale.** See `docs/sim-art-felt-scale.md`. Materials
unify (matte, MeshBasic indoors, metalness ≤ 0.05). Per-map palettes stay.
Night maps keep their hour. Living Room is the reference map. Phone Low has
no bloom, no AO, and no extra post passes.

Phase 1 ships **Neon Current** on the City map (City Loop / Mesa Zigzag).
**Clay Parlor** ships on Living Room, **Volt Stall** ships on Garage, and
**Ion Nave** ships on Warehouse.
**Amber Court** ships on Gym.
**Paper Sun** ships on Office.
**Licorice Grid** ships on Tiny Trainer.
**Ryan's Yard** ships on Backyard.
**Pocket Stage** ships on Your Room.
**Soft Industrial** ships on The Rig: the sim look (`sim-look.js`), an exception to Felt Scale (below).
**Afternoon House** ships on The House, the second map on the look.
**Morning Warehouse** ships on The Warehouse (map id `depot`), the third map on the look.
**Overcast Bando** ships on The Bando, the fourth map on the look and its first open one.
**Clear Afternoon Playground** ships on The Playground (public with v0.10.0), the fifth map on the look and its second open one.
Remaining maps keep their current procedural rooms and pick up their vibe
one map per PR.

## Inventory (today)

### Maps

| Map id | Name | Kind | Builder | Tracks |
|---|---|---|---|---|
| `city` | City | Outdoor, open class | `sim.html` procedural grid + optional Kenney / costoWRLD GLBs | `city-loop` (legacy 0), `city-zigzag` (legacy 1) |
| `living` | Living Room | Indoor whoop | `sim-maps.js` `buildLiving` | `living-sofa`, `living-circuit` |
| `garage` | Garage | Indoor whoop | `buildGarage` | `garage-bench`, `garage-rafters`, `garage-shelf`, `garage-orbit`, `garage-door` |
| `warehouse` | Warehouse | Indoor whoop | `buildWarehouse` | `warehouse-aisle`, `warehouse-catwalk` |
| `backyard` | Backyard (Ryan's) | Outdoor whoop | `buildBackyard` | `backyard-gate`, `backyard-pool`, `backyard-alley`, `backyard-spin` |
| `office` | Office | Indoor whoop (W3) | `buildOffice` | `office-cubicles`, `office-hallway`, `office-desks` |
| `gym` | School Gym | Indoor whoop (W3) | `buildGym` | `gym-court`, `gym-bleachers`, `gym-hoops` |
| `trainer` | Tiny Trainer | Indoor whoop (W3) | `buildTrainer` | `trainer-figure8`, `trainer-slalom`, `trainer-hairpin` |
| `room` | Your Room | Indoor whoop (W3) | `sim-room.js` + `buildRoom` | `room-practice` (generated from L×W×H) |
| `rig` | The Rig | Indoor whoop, on the look | `buildRig` | `rig-loop` |
| `house` | The House | Indoor whoop, on the look | `buildHouse` | `house-loop` (`tools/build_house_loop.mjs`, from `houseLine`) |
| `depot` | The Warehouse | Indoor whoop, on the look | `buildDepot` | `depot-loop` (`tools/build_depot_loop.mjs`) |
| `bando` | The Bando | Open frame and courtyard, whoop, on the look | `buildBando` | `bando-loop-v2` (`tools/build_bando_loop.mjs`, from `bandoLine`) |
| `playground` | The Playground | Outdoor whoop park, on the look (Part 2, public with v0.10.0; the 65 and 75 on the Betaflight core only; slides drawn smooth from their ramps, the bf core's colliders; a core without ramps collides with stepped slices) | `buildPlayground`, data in `sim-playground.js` | `playground-loop`, `playground-sprint` (`tools/build_playground_tracks.mjs`) |

Orbit and lighting knobs live in `MAP_ORBIT` / `MAP_LOOKS` (`sim-maps.js`).
City fallback lighting is the `LIGHTING` block in `sim.html`. Quality, HDRI,
PBR, bloom, AO, and the FPV lens live in `sim-looks.js`.

### Generated courses (not extra maps)

| Id pattern | Source | Map |
|---|---|---|
| `daily-YYYY-MM-DD` | `dailyTrackFor` in `sim-retention.js` | Rotates over `DAILY_MAPS` (living, garage, warehouse, office, gym, trainer). Deterministic from the UTC date. |
| `weekly-YYYY-Www` | `weeklyTrackFor` | Same indoor set, UTC week seed. |
| Custom tracks | `quadmathSimCustomTracks` | Whatever map the builder saved. |

Daily and weekly **inherit the host map's vibe**. Do not restyle them as their
own world — that would break the "same room, new tape" read and is unused by
the seed.

### Current city assets (the cookie-cutter pile)

Loaded by `_tryAssets` in `sim.html` after first paint.

| Asset | License | Notes |
|---|---|---|
| `assets/Models/GLB-format/low_poly_city_game-ready.glb` | CC BY 4.0, **costoWRLD** (Sketchfab) | Distant skyline only. Credit was in the sim footer. ~46 MB. |
| Kenney City Kit GLBs (`building-*.glb`, `tree-*.glb`, `truck-*.glb`, bridges, dumpsters, scaffolding, stairs, pallets, benches, awnings, sample towers) | CC0, Kenney (`assets/License.txt`) | Scattered on the city grid + Dreamland dressing. |
| Procedural beige boxes + palms in `sim.html` | Original | Fallback when GLTF fails; swapped out when the kit loads. |
| Poly Haven HDRI + PBR (`assets/sim-looks/`) | CC0 1.0 | Dawn HDRI (`kiara_1_dawn`), asphalt / grass / concrete / plaster. |
| Inter + JetBrains Mono | OFL 1.1 | HUD / OSD only. |
| Indoor maps | Original procedural boxes | Reuse the Poly Haven sets. No extra binaries. |
| three.js r180 post (bloom, GTAO, FPV shader) | MIT, jsDelivr addons | Already shipped. |

Phase 1 **stops loading** the Kenney kit and the costoWRLD city on the playable
City map. Files stay in the tree so a revert is one flag; Phase 2 can delete
unused GLBs. Indoor maps still use the CC0 PBR sets.

No new third-party models. No WebFPV assets.

## Performance budget

Targets: **60 fps** desktop, **45+** on mid phones (W6 touch). The city used
to pull ~40 GLBs including a 46 MB skyline; that fight with first paint is
why GLTF already waited a frame.

| Knob | Low (phones / Auto fallback) | Med | High |
|---|---|---|---|
| Bloom / UnrealBloom | **off** | on, 0.75 scale | on, full |
| AO (GTAO) | off | on | on |
| MSAA post samples | 0 | 2 | 4 |
| Extra neon point lights | 0 | 4 | 6 |
| Skyline instances | 48 | 96 | 140 |
| Street dressing instances | 80 | 160 | 220 |
| Shadows | 512, on | 1024 | 2048 |
| Pixel ratio cap | 1 | 1.25 | 1.5 |

Rules for every vibe implementation:

- Share materials. Instance repeated props (`InstancedMesh`).
- Merge one-off trim into the instance pools; do not add a Mesh per window.
- Emissive materials sell neon. Point lights are a cap, not a flood.
- New dressing is **visual-only** unless it replaces an existing collider box.
- Do not touch `FROZEN_CITY`, track JSON, `DAILY_MAPS` sizes, or storage keys.
- Auto quality already drops Med → Low when the rolling fps sits under 55.

City visuals are **instanced cores + merged trim + instanced props**. Stock
building/palm meshes stay as collider authors but are hidden. Measure with
`window._sim.artStats()` (skips `visible:false`). Phase 1 density measured
`callsEst` **186 High** / **181 Low** (SwiftShader). The City finish pass
measures **193 High** / **193 Med** / **185 Low**. High has 1913 instances
on 42 `InstancedMesh` plus rain/steam/stars; Low drops to 840 instances,
turns bloom, the wet overlay, and particles off, and stays within a few
instanced batches of the earlier Low. Landmark meshes still dominate the
unique mesh count. Target remains **120–200** on High.

Headless SwiftShader fps is a software-renderer floor, not a device number.
The product target stays **60 fps desktop / 45+ mid phone**.

## Vibe per map

Every row is original. Palette hex is the locked brand for that map. City
(**Neon Current**), Living Room (**Clay Parlor**), Garage (**Volt Stall**), and
Warehouse (**Ion Nave**), Gym (**Amber Court**), Office (**Paper Sun**), Tiny Trainer (**Licorice Grid**), Backyard (**Ryan's Yard**), and Your Room (**Pocket Stage**) are implemented. Remaining maps wait their turn.

### City — Neon Current (prototype)

- **Tracks:** City Loop, Mesa Zigzag (same map).
- **Time:** Night, after a heat-storm. Moon is a cold disc, not the dawn HDRI.
- **Palette:** `#070014` void, `#1a0533` zenith, `#ff2bd6` magenta horizon, `#00f0ff` cyan, `#ff7a18` ember, `#0c0a12` asphalt, `#ff3cac` lane, `#120816` facade.
- **Sky:** Procedural gradient sphere + sparse stars. HDRI hidden on this map.
- **Fog:** `#1a0830` exp2, density `0.00105`.
- **Lighting:** Dim cool key (`#88a0ff`, ~0.3), magenta fill, purple hemi. Exposure ~0.62.
- **Signature props:** Instanced night towers, roof neon strips, street lamps, distant skyline ring, hanging NEON banner, Stack Roof / Current Well dressing. Palms restyled as neon fronds. Mesas get a night-rock wash so Zigzag still reads as the same world. #212 cars stay.
- **Gates:** Brand orange / green kept (leaderboard / HUD language) with a second emissive halo and hotter bloom. Pulse unchanged.
- **Post:** Bloom on Med/High (threshold ~0.82 so only emissives catch). Off on Low. FPV barrel stays.
- **Not:** Vice City, Outrun box art, or any licensed skyline.

### Living Room — Clay Parlor (Felt Scale reference)

- **Time:** Overcast afternoon through a felt window.
- **Palette:** `#f4d6c6` plaster, `#7ec8e3` clay sky, `#ff6b9a` cushion, `#ffe08a` lamp, `#6b3f2a` walnut.
- **Sky / fog:** No sky (indoor). Fog `#f0e4d4` at `0.0052`.
- **Lighting:** Soft felt bounce, hemi high, env low. Dawn HDRI cannot wash MeshBasic furniture.
- **Props:** Felt-nap sofa, gummy lamp, wooden-block bookshelf.
- **Gates:** Soft rounded clay rings, pastel, no metal.
- **Post:** Warm lift, light vignette, bloom off at every quality. Low: no lanterns / steam / glow.

### Garage — Volt Stall (shipped)

- **Time:** Night, door cracked on a wet alley.
- **Palette:** `#14161c` oil, `#ffb347` sodium, `#2de2e6` tube, `#3d4654` steel, `#c45a22` tool chest.
- **Lighting:** Sodium key + cyan work-tube fill. Sun almost off.
- **Props:** Instanced tube lights, parked wedge car, wet-floor striping.
- **Gates:** Square neon frames, sodium / cyan alternate.
- **Post:** Thin bloom on tubes only. Low = tubes as emissive meshes, no bloom.

### Warehouse — Ion Nave (shipped)

- **Time:** Windowless, bioluminescent.
- **Palette:** `#0b1218` dark, `#1b3a4a` rack, `#39ffb0` spore, `#7a5cff` aisle, `#c45a22` pallet.
- **Lighting:** Cool overhead cans + teal aisle runners.
- **Props:** Emissive aisle arrows, glowing rack edges, spore cans, hanging ION banner, Spore Loft / Dock Crypt dressing.
- **Gates:** Hex frames with teal core.
- **Post:** Small bloom on runners. Fog `#0b1218` at `0.0018`.

### Backyard — Ryan's Yard (shipped)

- **Time:** Overcast Phoenix afternoon.
- **Palette:** `#c4a882` stucco, `#c45a32` terracotta, `#2ec4b6` pool, `#3f8a4a` turf, `#c2b39a` pebble.
- **Sky:** Warm overcast gradient, no hard sun sprite.
- **Props:** PVC practice gate, kidney pool, full-yard mesh fence, ficus planter, umbrella arch, yellow canopy, west side alley + wood gate + AC. Patio planters and pavers, no furniture. No clutter, faces, or dog.
- **Gates:** Stucco hoops with terracotta caps.
- **Post:** Warm grade, bloom off.

### Office — Paper Sun (shipped)

- **Time:** 10 a.m. cartoon sun through blinds.
- **Palette:** `#fff4d2` paper, `#ff5c5c` chair, `#3d7dff` screen, `#2ae59b` plant, `#1a1a1a` outline.
- **Lighting:** Hard toon sun, bright hemi, almost no fog.
- **Props:** Flat-shaded cubicles, bold shadow decals.
- **Gates:** Primary-color hoops with a black outline mesh.
- **Post:** No bloom. Optional toon ramp on High.

### School Gym — Amber Court (shipped)

- **Time:** Golden hour through high windows.
- **Palette:** `#f0b14b` sun, `#6a4224` court, `#fff6d8` line, `#c45a22` rim, `#8a8e94` truss.
- **Lighting:** Long warm key, bright fill so the paint stays readable (do not regress the court-black bug).
- **Props:** Honey bleachers, glowing rims, dust-mote sprites on High.
- **Gates:** Wood-and-brass rings.
- **Post:** Gentle bloom on rims only.

### Tiny Trainer — Licorice Grid (shipped)

- **Time:** Indoor night meet, tape still sticky.
- **Palette:** `#1a1020` floor, `#ff4d8d` tape, `#f2f0ea` PVC, `#ffe08a` bulb, `#00e5ff` next-gate.
- **Props:** Candy tape, clay cones, gummy spare frames on the bench.
- **Gates:** Frosted candy toruses.
- **Post:** Tiny bloom on tape. Low = saturated albedo only.

### Your Room — Pocket Stage (shipped)

- **Time:** Desk lamp + hallway spill.
- **Palette:** `#eee8de` wall, `#7a5130` furniture, `#ffb3c7` felt, `#7ec8e3` night-window.
- **Props:** Same furniture AABBs, clay/felt materials. Track still generated.
- **Gates:** Soft felt rings sized by the room planner.
- **Post:** None. Keep the cell readable at whoop scale.

### The Rig — Soft Industrial (shipped)

- **Owner's spec (the art direction pass):** one look, defined once, every future map inherits it. One HDRI for fill and one hard key for shadows, ACES, exposure set once; PBR throughout; contact shadows and PCF soft shadows; bloom on gates and edge lines only, a subtle vignette, slight film grain, edge lines at 60%; the Air65's lens with a touch of barrel and mild yaw blur; 60 fps at 1080p on an RX 9060 XT, under 60 draw calls and 24 MB of textures. The Rig's geometry, gaps and loop are unchanged.
- **The look is `sim-look.js` (`LOOK`).** It sits beside `sim-looks.js`: that module stays the quality, HDRI-loading and post-chain engine every map uses; `sim-look.js` is the art direction a map opts into. A map is on the look when its vibe is `lookVibe({...})` (`sim-art.js`) and its builder makes its surfaces with `lookMaterial` (`sim-maps.js`). No lighting numbers live in the map: the vibe's lighting, looks and post all come from `LOOK`.
- **Lighting:** Poly Haven `autoshop_01` HDRI (CC0, the 1k box-filtered to 512: a fill needs no detail), prefiltered once, environment intensity 0.5 as the fill; never the background (the room is closed). One key (3.2, elevation 62°, azimuth 128°), the only shadow caster, PCF soft shadows. ACES, exposure 1.0. No fill light, no hemisphere, no fog.
- **Surfaces (`LOOK.surfaces` over `LOOK.sets`, Poly Haven CC0 sets built by `tools/build_sim_look_textures.py`; the floor 1k, the zone sets 512):** concrete floor (`concrete_floor_worn_001`, 1k albedo + normal + roughness) with saw-cut joints every metre and wider ones every 5 m; painted block walls (the same concrete, light grey paint); painted deck ceiling; painted steel scaffold, lemon `#f2d10a` (`blue_metal_plate`, greyed); galvanised pipe, blue `#6f9be0` (`corrugated_iron_02`, corrugation removed); plywood crates, `#d9a066` (`plywood`); enamelled sheet steel tunnel, violet `#9466e0`; rubber matting on the loft, raspberry `#d0306a` (`rubber_tiles`). Each zone hue is a paint tint over a grey albedo; the roughness map varies each surface about its own mean roughness. A support wears the hue of what it holds. Gates keep brand `#ff4d1a` / `#3ddc97`, and no zone takes those hues.
- **Grounding:** soft AO under every box, baked into the floor from the Rig's own boxes at load (`floorAo`); the screen-space contact AO in the creases; the key's PCF soft shadows from every box and gate, cast through one merged shadow proxy.
- **Post:** bloom on the gates and the edge lines only (they mark themselves in the frame's alpha; the bright pass takes nothing else), vignette 0.22, film grain ±3%. Edge lines `#f2f0ea` at 60%.
- **Camera:** the Air65's C03, 2.1 mm lens, 125° diagonal (the goggles crop the sensor; wider fisheyes the gaps), 86.6° vertical at 16:9, rendered rectilinear with a touch of barrel that keeps the corners in frame. Any FOV saved from the slider, old or new, wins. Horizontal blur on yaw above 240°/s, full (14 px at 1080p) at 900°/s.
- **Props:** None. The six features (scaffold tower, ceiling pipe run, crate stacks, tunnel, loft, straight) are the map.
- **Gates:** Plain brand rings, not solid, on the Rig Loop (17 gates, 57 m). Every feature is on the loop; `tools/test_sim_rig.mjs` holds the clearances and the radius.

### The House — Afternoon House (shipped, beside the Rig)

- **Owner's spec:** a one-storey home, about 18 × 12 × 2.7 m, whoop scale, every object a flight line; `sim-look.js` inherited, no new materials unless a surface type is genuinely new. Entry hall, living room, kitchen, a hallway with three doorways, bedroom, bathroom, and out through a sliding door to a covered patio. Real sizes: doors 0.8 × 2.0, table 0.75, chair backs 0.9, counters 0.9, sofa seat 0.45, bed 0.55. One key through the patio sliding door (afternoon sun), the HDRI for fill, a warm interior. Same bounce walls and crash threshold as the Rig; the Rig's budget.
- **Plan (`sim-maps.js` `HOUSE_PLAY`, metres):** the rooms ring a core. Street side: the entry hall, the living room (a free-standing bookshelf divider with an open bay, the sofa facing the TV, the ceiling fan over its back, a coffee table, an armchair), the kitchen (an island with a steel top and three stools, open shelves either side of the range hood, the fridge). The hallway's three doors lead north to the bedroom (the bed's head on the back wall, nightstands, a dresser), a walk-through closet, the bathroom (a free-standing tub mid-room, vanity, WC) and the back hall with the sliding door. The patio is the west strip under the roof's edge, glass over a 0.9 m garden wall, its table and two chairs; the garden door leads back into the entry hall. Boxes only, the Rig's rules (6 cm and thicker, no 4–10 cm slot).
- **The look, inherited:** the same HDRI fill, ACES, exposure, post, lens, edge lines, floor AO and contact AO, the brand gates. The map's own: where the one key comes from and how strong (`HOUSE_KEY`: a low sun, 25° from the west-north-west, warm `#ffd9a8`, 9, so its patches on the floor read about three times the fill round them as the Rig's key does); the fill's balance on its surfaces (`opts.fill`, warmer and up, the rooms the low sun only reaches in patches; the ceilings a floor bounce up again). Walls, roof and ceiling cast; the glass does not, so the sun lands through the sliding door and the garden door only.
- **Surfaces:** warm white plaster walls and ceilings (`plaster`, the painted steel set with its plate marks painted out); oak floorboards (plywood, boards 18 cm × 1.2 m, staggered); glazed tile in the kitchen and hallway (60 cm) and the bathroom (30 cm, aqua); terracotta tile on the patio (40 cm); white lacquer, brushed steel, oiled oak, blue paint, terracotta paint, black gloss. New to the look: the fabric set (Poly Haven `rough_linen`, 256: linen upholstery and blue bedding), and glass (no texture). Zone hues as tints: living warm neutral, kitchen white and steel, bedroom blue, bathroom aqua tile, patio terracotta.
- **Loop:** the House Loop is a designed line (`houseLine`, straights and arcs with height pins) and its 20 gates mark it: 65 m flown, 60 m gate to gate, tightest radius 1.58 m. Through the arch, through the bookshelf gap and round its end, over the sofa back under the fan, over the island and down over the stools, a climb through the hallway's three doors, over the bed, through the closet, once round the tub climbing, out the sliding door, past a chair, under the table, past the other chair, in at the garden door. `tools/test_sim_house.mjs` holds it.
- **Menus:** the main screen has two buttons, FREESTYLE RUN and FREE FLY, over a tile of the last map flown; the rest is under MENU. The tile opens a map chooser, The Rig and The House with their thumbnails (`assets/sim-thumbs/`), the last map flown marked; Tracks has a House tab. Both without `?dev=1`. Daily, Boards and Coach stay on the Rig.

### The Warehouse — Morning Warehouse (shipped, beside the Rig and the House)

- **Owner's spec:** a warehouse interior, 45 × 30 × 9 m, at micro-class scale: built for the 75 and 85 whoops, and fine for a 65. Pallet racking, a mezzanine with a stair and a drop-through hatch, a forklift and stacked pallets, chain curtains at a loading dock, two half-open roll-up doors, a 25 m centre run, overhead trusses with 60 cm gaps, and a spin pole. Morning sun shafts through high clerestory windows, the HDRI for fill. `sim-look.js` inherited; the two new surfaces come from sets the look already ships. Same bounce walls and crash threshold as the Rig. The map id is `depot`: `warehouse` is the archived map (Ion Nave, above), and no `warehouse*` name or key is reused.
- **Plan (`sim-maps.js` `buildDepot`, metres):** the centre run, the racking, the mezzanine with its stair and hatch, the dock with its chain curtains and the two roll-up doors, the trusses overhead. Boxes only, the Rig's rules (6 cm and thicker, no 4–10 cm slot); the chain curtains, the racking and the trusses are boxes too, and the spin pole collides as a square post and is drawn round, as the Rig's.
- **The look, inherited:** the same HDRI fill, ACES, exposure, post, lens, edge lines, floor AO and contact AO, the brand gates. The map's own: where the one key comes from and how strong (`DEPOT_KEY`: a low morning sun, warm, in through the clerestories only, so it lands in shafts across the floor and the racking) and its shadow box, fitted to the hall (`DEPOT_SHADOW`). The clerestory glass does not cast, as the House's glass does not.
- **Surfaces:** new to the look, corrugated steel and pallet wood, both made in the shader from the sets the look already ships: no new texture bytes, so the 24 MB texture budget is unchanged. The rest are surfaces the Rig and the House already use. Gates keep brand `#ff4d1a` / `#3ddc97`.
- **Loop:** the Warehouse Loop (`depot-loop`) is a designed line, as the House's, and its gates mark it; it starts on its pad on the centre run, nose down it, where freestyle starts too. `tools/test_sim_depot.mjs` holds it. It is not in the Daily's pool.
- **More lines (owner's second pass), off the Loop, sized for the 85:** a second aisle south of the centre run (run C, seven bays, three levels as the first) with a crossing gap, the same 60 cm over the floor loads, through run C and run B in line; three cable trays over that aisle, 40 cm apart and 40 cm under the trusses' bottom chords; a 20 ft shipping container, both ends' doors swung open, to fly through; a scissor lift half raised, its diamond between the stages to fly across; a cargo net hung flat at 4 m with a 1 m hole to dive through; a stack of truck tyres (3, 2, 1) with 56 cm bores to thread; two more spin poles, each 1.5 m clear. The tall ones are out of the sun shafts' way and the low ones under them, so every shaft still lands. No new surface: the container is the roll-up doors' ribbed blue-violet, the tyres the forklift wheels' dark steel (rubber would add a 2.8 MB set), the net and the lift safety amber. `DEPOT_PLAY.lines` is a pass through each, and the test holds every one 15 cm clear of everything. The menu camera circles at 6 m, over the new racking.
- **Menus:** Fly's map chooser holds three cards, The Rig, The House and The Warehouse, in a row (two columns on a narrow phone); Tracks has a Warehouse tab. Both without `?dev=1`. A pilot with no saved map starts on The Playground with the 65 or 75 (`sim.html` `classMap`); the 85, and every class on `?core=js`, on the class's own map (`sim-tracks.js` `CLASS_MAPS`); a class switch before the first flight moves the map behind the menu with it. A saved map and an explicit `?map=` or `?track=` win, and every archive or unknown-map fallback is still The Rig. Daily, Boards and Coach stay on their own maps.

### The Bando — Overcast Bando (shipped, beside the Rig, the House and the Warehouse)

- **Owner's spec:** a gutted three-storey concrete building, about 30 × 20 m, 3.5 m a storey, an open roof and a ground-level courtyard, at the Warehouse's 75/85 class scale and fine for a 65. Vertical first: ragged floor holes (1–2 m) on every level, stacked offset so a dive goes through two in a row; an open switchback stair with no rails; a 1.6 × 1.6 m lift shaft top to bottom with a door gap on each floor; empty window frames (0.9–1.2 m) on every facade; broken interior walls with rebar gaps (30–60 cm) and door openings; columns on a grid; one collapsed slab leaning at 30° to fly under; a parapet gap on the roof's edge to dive into the courtyard, where a rusted car, pallets and a dead tree stand. An overcast HDRI fill, sun shafts through the holes and windows, `sim-look.js` inherited; new materials only if needed (raw concrete with stains, rusted rebar, original graffiti with no real names or logos). An authored gap volume for every intentional gap. The Warehouse's bounce and crash profile. Under 60 draw calls, shared textures under 24 MB, 60 fps at 1080p.
- **Plan (`sim-maps.js` `BANDO_PLAY`, metres):** the frame (x −15..15, z −16..4) and the courtyard south of it (to z 18) inside a 36 × 36 m lot with a 2.4 m block wall. Walls and slabs are panels with their openings cut (`bandoPanel`): they collide as strips and are drawn whole on their cell grid (`bandoPanelMesh`), so no seam shows. Every other piece is a box, by the Rig's rules (6 cm and thicker, no slot of 10 cm or less, on the ground or 15 cm over it); the leaning slab collides as 34 steps under the slab drawn at 30°, the dead tree's limbs as stepped stems under tapered branches, the rebar and the van's wheels as boxes drawn round.
- **The look, inherited:** ACES, exposure, post, lens, edge lines, floor AO and contact AO, the brand gates. New to the look and the map's own: its fill is an overcast sky, not the rooms' HDRI (`LOOK.lighting.overcast`, a CIE standard overcast sky generated by `tools/build_sim_look_textures.py --overcast`, 128 wide, its up-facing irradiance the room HDRI's; `lookVibe` `hdri: 'overcast'`), dimmed under the roof and eased up toward the facades (`opts.shelter`), the slabs' undersides lit by the floors' bounce; one pale key low in the south (`BANDO_KEY`: 35°, azimuth 20°, `#fff0dc`, 4.2) breaking through it, in at the courtyard face's windows and down the roof's holes, its shadows soft (`shadowIntensity` 0.8), its shafts drawn where the light falls clear (`bandoShafts`). The sky past the windows and over the roof is an unlit overcast dome with a grey town round the lot.
- **Surfaces:** raw concrete (the floor's set) weathered in the shader (`opts.stains`: mottle, streaks washed down from every slab edge, rising damp, old puddles); pale painted block; rusted steel (`rust`, the painted steel set at a small tile, its blotches raised); perished rubber; weathered pallet wood; dead wood. Graffiti (`lookGraffiti`): original pieces drawn in the shader from shapes (bubble blobs, a star burst, zigzag strokes), outlined, drop-shadowed, drippy and flaked; no letters, names, tags or logos, and no texture. The only new texture bytes are the overcast fill's PMREM (0.34 MB): every look set and both fills together are 23.59 MB.
- **Loop:** the Bando Loop (`bando-loop-v2`; relaid from the roof, so the first course's id, `bando-loop`, is retired and its links open this one) is a designed line in 3D (`bandoLine`: straights, turns, pitch arcs, a helix; every pitch arc 2.5 m, every turn 2.75 m) and its 21 gates mark it, 148.5 m flown: from the pad on the roof beside the shaft's top, south over the roof, through the parapet gap and down into the courtyard, between the pallets and through the van, a climbing turn and a quarter round the dead tree, in at a second-floor window, round a column, through a rebar gap, down through two floor holes in one dive, under the leaning slab, through a door, in at the shaft's door and up it to the finish over its top, by the pad. The Coach autopilot flies it on the bf core, three laps, no touch. `tools/test_sim_bando.mjs` holds it. It is not in the Daily's pool.
- **Menus:** Fly's map chooser holds four cards, a row of four (two by two on a narrow phone); Tracks has a Bando tab. Without `?dev=1`. The 85 still launches into The Warehouse. With The Playground (v0.10.0), five: a row of five, three over two beside the launch card, two columns on a narrow phone.

### The Playground — Clear Afternoon Playground (Part 2, public with v0.10.0)

- **Owner's spec:** a colourful, vibrant outdoor whoop park, original (photos only for mood), dense and at its greybox's scale (44 × 30 m inside a hedge): lookout tower, open and tube slides, a pond and its bridge, true-size triple gate stacks (28 × 28 in openings, three straight up), parasols, reeds, flowers, cacti, trees. Design and checks in `notes/playground` (not in the repo); the data is generated into `sim-playground.js` by its `export_js.py`.
- **The look, inherited:** the Bando's overcast fill (`hdri: 'overcast'`) balanced as a blue sky's (`opts.fill` `[1.15, 1.3, 1.6]`: the shade side blue, the sun's side neutral), one clear afternoon key (`PLAYGROUND_KEY`: 50°, azimuth 315°, so south-west, behind the pilot on the pad, `#fff1e0`, 5.0), its shadow box the site's half diagonal round the camera. A shelter box over the whole park with its fill unchanged lifts every face looking down (decks, parasols, the bridge) by the ground's bounce. The sky is one unlit vertex-coloured box (zenith `#3F7FD8` to horizon `#DCEBF8` on screen) with the far lawn in it.
- **Surfaces:** every colour of the data a look surface on a tinted set: navy powder-coated steel and lime paint (`paintedSteel`); sunny yellow, ruby and pink enamel; galvanised steel; cedar (`plywood`); violet canvas, hedge, leaves and cactus (`fabric`). The ground is one rubber patch painted in the shader (`opts.bands`, new to the look): cobalt with sky-blue and lilac wave bands inside the hedge, the pond's dark bed, the lawn round it out under the tree line. The pond is one water mesh whose reflection is tinted the blue sky's. Thin uprights are drawn round over their box colliders; the triple gate stacks stay square tube. Edge lines on the broad parts only (decks, crown, culvert, panels): on a 6 cm bar they would turn it white. No new texture bytes.
- **Tree line:** two rows of box trees beyond the respawn bounds, drawn only, on the park's own leaves and bark, so it adds no draw. At whoop height a gate's or a post's backdrop is foliage, not the pale horizon.
- **Budget:** 15 draw objects after the merge (11 colours, the ground, the water, the sky, the edges), cap 16; `tools/test_sim_playground.mjs` holds it.

### Daily / weekly

No unique world. Use the host indoor vibe above. Seed, gate count, and
`dailyTrackValid` stay as they are.

## Proposed later maps (not in catalog)

Ideas that did not win a current slot. Keep them for a new map, do not paste
them onto an existing room.

| Name | Palette hook | Why later |
|---|---|---|
| Copper Wash | `#e8a04a` / `#6a2a12` | Golden-hour desert canyon. Mesa Zigzag already lives on City; splitting it is a new map + new leaderboard, not a Phase 1 paint. |
| Aurora Drift | `#7af0ff` / `#d0a0ff` | Snowfield. Needs a new outdoor shell. |
| Tide Hollow | `#031820` / `#3cffc8` | Underwater cave. Needs a water pass and a new collider set. |
| Afterimage Plaza | `#ff71ce` / `#01cdfe` | Vaporwave rooftop. Better as a city rooftop DLC than a living-room skin. |

## Phase 1 prototype (shipped in this PR)

City map only:

1. Skip Kenney / costoWRLD GLTF load (`_tryAssets` is dressing + snap).
2. Hide stock building/palm meshes. Collider boxes stay. Visuals are a
   merged window-shader core, setbacks/trim, and instanced rooftop/street
   props. New dressing **does not add colliders** and is keep-out tested
   against `FROZEN_CITY` race lines and gate openings.
3. World-Y neon sky shader (no UV seam) plus moon glow. Orange horizon
   slabs and the dawn sun sprite are gone on City. Cheap fake wet-road
   shader on Med/High (off on Low). Dawn HDRI stays for other maps.
4. Each City Loop gate gets a unique neon frame. Next gate pulses white;
   passed gates shift to violet. Positions unchanged.
5. Quality Low disables bloom, AO, reflections, and particles. Rain is a
   separate toggle (`quadmathSimRain`).
6. Canopy default stays off. HUD / OSD / footer chrome stay. Color grade +
   slight vignette/CA ride the existing FPV pass so bloom does not wash OSD.
7. Dreamland gets original instanced pillars instead of Kenney trees.

Landmarks that must still be there and still collide: triple stack, windmill,
tunnel, dive shaft, wall ride, portals, mesas (visual), zigzag gates.

Leftovers restyled in the City finish pass (visual only, colliders stay):

- Dive shaft sand walls + orange LED rings → night walls and cyan/magenta rings.
- Plain orange box arches → magenta neon posts plus a cyan hoop.
- Sandstone wall-ride slab → night facade wash.
- 900×180 magenta fog planes removed.

## What Phase 1 must not do

- Edit `content/guides/` or other guide HTML.
- Move a gate, change `FROZEN_CITY`, or rewrite track JSON.
- Change daily/weekly mulberry seeds or `DAILY_MAPS` sizes.
- Import WebFPV code or models.
- Add a non-CC0 third-party mesh.
- Turn the canopy on, or hide the HUD.
- Delete the unused GLBs in this PR (call that out for Phase 2).
