# Phase N5 report — heat, gases, fluids; waves and optics; radioactivity by hand (2026-12-03)

Status: **INTEGRATED on `feat/n45`** (e2e NOT RUN) — agents in parallel (`feat/n5-a`, `feat/n5-b`, `feat/n5-c`), one section
each. Contract: `docs/phase-n-physics-hall-contract.md` (decisions §11); paper plan:
`docs/phase-n0-physics-hall-plan.md` (§2 shelves, §4 "N5", Q1–Q4 §6); the engine and the
interchangeable pieces: `docs/phase-n2-report.md`, `docs/phase-n3-report.md` (Integration).

## N5-A — specific heat, latent heat, Boyle, Charles, liquid pressure (`feat/n5-a`)

Commits: 48ed3b0 (content, rigs, station tests), 18841a7 (generic tests off the desks, counts,
stand zones), 8fc7d28 (e2e, written blind), and this report.

Each is worked by hand like the N2/N3 stations: its desk, dials, RUN/STOP/RESET buttons, display
and wall monitor gone from content (46 placements); its pieces start in cabinet E (and A1); each is
fitted aimed at the apparatus (its step decides where); every model input is made with the
apparatus; RUN is the real trigger; an adjustment off never stops the run (D5: notice, `RunRecord`
flag, CSV `# Flags`); a reading needs its instrument (Q1). Models, inputs and results are unchanged;
no measured value is adjusted (each D5 test checks the flagged run's results equal the adjusted
run's). The boards and apparatus descriptions name the shelves; the wall screen and the tablet list
them from data (no change needed). **No engine change was needed**: every mechanism is N2/N3's.

| Experiment (station)                        | Pieces (shelf)                                                                                                                       | Set by hand                                                                                                                                                  | Adjustment (D5)                                                               | RUN / RESET                                                                         | Readings (Q1)                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| specific-heat (`physics-lab/calorimeter`)   | beakers of water 100/200/300 g, immersion heater, electronic thermometer, joulemeters 1 J and 0.1 kJ display, heater supply (all E1) | m = the beaker poured in (its label); P = the supply's knob (20/40/60 W); d_E = the joulemeter chosen; d_T = the thermometer's button                        | the joulemeter's zero knob (turn, ±0.25) — flag `zero`                        | the supply switched on; off while running = STOP; on again after a run resets first | thermometer: T, ΔT, c and T(t); joulemeter: E                                                          |
| latent-heat (`physics-lab/ice`)             | immersion heater, two electronic balances, joulemeters 1 J / 0.1 kJ, heater supply (E1); digital timer (A1)                          | P = the supply's knob (24/36/48 W); t = the timer turned (2/4/6 min); d_m = the heated funnel's balance's button; d_E = the joulemeter chosen                | the joulemeter's zero knob — flag `zero`                                      | the supply switched on; the timer ends the run; off sooner = STOP                   | heated balance: m₁, E/m₁; control balance (optional step): m₂, m₁ − m₂, λ and the graph; joulemeter: E |
| boyle (`physics-lab/boyle`)                 | 60 mL glass syringes with 1 / 2 mL divisions, piston, volume stop, pressure gauge (E2)                                               | d_V = the syringe chosen; V0 = the piston drawn out with the nozzle open (40/60 mL); V = the stop slid along the barrel (50–20 mL); d_p = the gauge's switch | none (N0: the valve is a refusal, not a notice)                               | the piston pushed in (trigger); drawn back after a run = RESET                      | syringe: V, 1/V; gauge: p, p·V and both graphs                                                         |
| charles (`waves-optics/charles`, the booth) | air-column tubes 8/10/12 cm at 20 °C, ruler 0.25 m, bath thermostat (E2); electronic thermometer (E1)                                | L0 = the tube chosen; t = the thermostat's knob (0/40/60/80 °C); d_L = the ruler turned to an edge; d_T = the thermometer's button                           | the ruler slid until its 0 is at the tube's foot (slide, ±0.5 mm) — `zero`    | the thermostat switched on; off = STOP                                              | thermometer: t; ruler: L; the graph needs both                                                         |
| liquid-pressure (`physics-lab/pressure`)    | bottles of water, salt water, ethanol (E4: the buoyancy bottles' items, interchangeable), pressure probe, U-tube manometer (E3)      | the liquid = the bottle that filled the tank; h = the probe's depth stop slid on the tank's scale (5–25 cm); d = the manometer's scale turned to an edge     | the manometer's scale slid to its zero at both levels (slide, ±1 mm) — `zero` | the probe lowered (trigger); raised after a run = RESET                             | manometer: Δh, ρ·g·h, p and the graph                                                                  |

Refusals kept as the plan says: Boyle's RUN waits for the gauge's tube on the nozzle ("with the
nozzle open no air is trapped"), and V0 is locked (`locks`) while the gauge is on — taken off, the
nozzle is open again. A heater is fitted only after the water (specific heat). Rigs
(`thermal-benches.ts`, `gas-benches.ts`, `pressure-tank.ts`) draw each part only once its piece is
fitted: thermometer and heater; beakers raised onto their balances; syringe, plunger (at V0 before a
run), gauge; capillary (bead at L0 before a run), ruler where slid, thermometer; liquid, probe with
its depth-stop marker, manometer with its scale where slid.

### Generic tests off the desks

`frameCap`, `pause`, `progress` and `quality`'s preset test drove Boyle's desk ("a desk until N5").
They now continue from a **save of Boyle's law assembled by hand** (`src/game/handBenchTesting.ts`
`boyleSave`, made once per file and copied) and push the piston (`pushPiston`); no desk is a harness.
`progress`'s stopped run uses the station's STOP command (`game.experiments.stop`: a push has no
STOP by hand — leaving the scene or a LAN player gives that command). No e2e spec drove these
desks except `physics-benches.spec` (entries removed).

### Shelves used

E1 heat (heaters, supplies, joulemeters, thermometers, balances, beakers), E2 gases (syringes,
piston, stop, gauge; Charles's tubes, ruler, thermostat), E3 the probe and the manometer (after the
cubes), E4 three more bottles in buoyancy's slots, A1 an eighth digital timer. Off N0: the
thermometers, balances and joulemeters belong on A4, which is full — E1 is the nearest sensible
free shelf; the heater supplies stay with the heaters on E1 rather than D1 (N4's shelf), so no
other branch's shelf moves. Exclusive new slots are placed after each station's own placements;
the shared slots (A1, E4) and E3's new slots at the end of the hall's placements, so no piece
already on a shelf moved (`stock.test` checks positions; it now counts 8 timers and the E pieces).

### Checks (this machine, one file at a time, each after `memgate.sh 2.5`)

| Command (`npx vitest run <file> --testTimeout=90000`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Result                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `SpecificHeatStation` 9, `LatentHeatStation` 9, `BoyleStation` 8, `CharlesStation` 9, `LiquidPressureStation` 9 (new: assembly, refusals, Q1, knobs, RUN vs theory, STOP/RESET, D5 flag + CSV, 30/144 fps, Continue; liquid pressure also a buoyancy bottle serving the tank)                                                                                                                                                                                                                                                                | PASS                                               |
| rigs: `heat-gas-by-hand` 4 (new), `pressure-tank` 4, `grade12-benches` 7, `bench/registry` 157, `apparatusExtents` 2, `explainAnchors` 1                                                                                                                                                                                                                                                                                                                                                                                                     | PASS                                               |
| moved off Boyle's desk: `frameCap` 3, `pause` 6, `progress` 7, `quality` 39                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | PASS                                               |
| counts (each FAIL on its old count first): `hold` 21 (406 entities), `PhysicsSystem` 47 and `layoutSweep` 38 (physics-lab 177 bodies, 279 colliders), `stationZones` 103 (699 placements; ten new e2e stand zones)                                                                                                                                                                                                                                                                                                                           | PASS                                               |
| `stock` 15, `StockSystem` 30, `content` 50, `strings` 4, `WallScreenSystem` 14, `TabletSystem` 20, `activeStation` 7, `InterchangeablePieces` 1, `BuoyancyStation` 10, `StationHistory` 4, `assemblySchema` 12, `Game` 44, `physicalLab` 10, `residency` 24, `continuePose` 11, `catalog` 8, `labPack` 8, `benchContent` 5, `physicalLabContent` 8, `worldPreparation` 6, `decor` 173, `cues` 16, `ExperimentView` 2, `WorldRenderer` 13, `decorBatches` 7, `residencyRooms` 3, `physicalPrompts` 6, `touchOffers` 7, `workspace/registry` 3 | PASS                                               |
| `npx tsc --noEmit`; `npx eslint` and `npx prettier --check` on every changed file                                                                                                                                                                                                                                                                                                                                                                                                                                                            | PASS                                               |
| `npx playwright test --list e2e/specific-heat.spec.ts e2e/latent-heat.spec.ts e2e/boyle.spec.ts e2e/charles.spec.ts e2e/liquid-pressure.spec.ts e2e/physics-benches.spec.ts --project=dev`                                                                                                                                                                                                                                                                                                                                                   | PASS (they load: 26 tests)                         |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | NOT RUN (one file at a time on the shared machine) |

E2E — written blind, **NOT RUN** (the lead's lane):

```
npx playwright test e2e/specific-heat.spec.ts e2e/latent-heat.spec.ts e2e/boyle.spec.ts
npx playwright test e2e/charles.spec.ts e2e/liquid-pressure.spec.ts e2e/physics-benches.spec.ts
npx playwright test e2e/progress.spec.ts e2e/pause.spec.ts   (unchanged here: they use the spring stand)
```

First moves no spec had made before (watch them): dragging a piston and a stop along a syringe
(0.03 m and 0.008 m tracks), the probe's stop and the manometer's scale; walking pieces through the
booth's sliding door (the unit test waits 1.5 s before it); the piston and the probe are aimed at
their parts above the syringe and the tank (their hidden boxes; the syringe's box covers the barrel).

### Defaults chosen (the lead's, for Phú)

- **Water mass by a beaker chosen** (100/200/300 g "weighed on the balance", on its label), not
  water from the sink poured onto a balance: the container system's volumes are not a parameter
  source today; making them one is an engine change. No balance at the calorimeter.
- **Resolutions by the instrument chosen where the piece already has a screw**: a piece turns either
  its zero screw or its setting, so the joulemeters (zero screw) come as 1 J and 0.1 kJ displays and
  the syringes as 1 and 2 mL divisions; the other instruments have a range button.
- **Latent heat's adjustment is the joulemeter's zero**; the plan's "both funnels dripping steadily"
  has no hand action, and "control funnel missing" became Q1: without the control's balance only
  m₁, E and E/m₁ are offered (the teaching point "without the control"); λ needs it.
- **The heating time on the digital timer** (A1, interchangeable with the mechanics stations'
  timers): the supply is plugged into it and it switches the heater off.
- **Boyle has no D5 notice** (the plan's valve is a refusal); the stop is a collar on the barrel.
- **Charles's 0 °C** is the thermostat's ice-jacket setting (the model's preset "0 °C (ice)").
- **Fixed work positions**: each apparatus base stays where its rig stood; stand points where the
  desks stood; Charles's stock placements stand under its bench (outside the e2e stand zone).
- Plain boxes and cylinders for the new pieces' own meshes; drawn ones by their rigs.

### Limitations and next steps

- Merge notes: `items.json` (new pieces in one block after the calorimeter), `lab-placements.json`
  (blocks after each station's own placements; one block at the end of the hall's list),
  `stationZones`/`hold`/`PhysicsSystem`/`layoutSweep` count lines and `stock.test`'s A1 timer count
  will need summing with N4/N5-b/N5-c; positions on A1/E4 must be recomputed if another branch adds
  to those slots.
- A fitted piece's hidden box stays at its mount (the piston at V0 while the rig draws it moving).
- The station's checklist is not restored from a save (N3 leftover), as for every by-hand station.
- `docs/experiments.md` and N0's table still describe the desks for these five (the lead's docs).
- e2e NOT RUN.

## N5-B — refraction, reflection, converging lens, double slit, ripple tank (`feat/n5-b`)

Branch `feat/n5-b`, from `feat/n3` 104616c. Commits: f0b1008 (engine), 9bdc071 (the five
experiments), c2a3339 (tests and counts), 3b0e0f7 (floor grid), 2f26fd9 (the booth re-laid), and a
last commit with the e2e specs and this section.

The five experiments are worked by hand in the dark booth (`waves-optics`). Their desk, dials,
RUN/STOP/RESET buttons, display and wall monitor are gone (47 placements). Their 30 pieces start in
the cabinets. Each piece is fitted where its step puts it: press E with the piece held, aimed at the
apparatus. Each adjustment is made by hand. If one is off, the run still goes (D5): a notice names
it, and the run's record and CSV keep its flag. Every setting is made with the apparatus. RUN is
the real trigger. A reading needs its instrument (Q1). The boards and the apparatus descriptions
send the player to the cabinets, and the wall screen and the tablet list the experiments from data.
The models, their inputs and their results are unchanged, and no measured value is adjusted. Each
D5 test checks that a flagged run's results equal the aligned run's. The booth stays dark, and its
door stays.

### What works by hand

| Experiment          | Pieces (shelf)                                                                                                           | Adjustment (D5)                                                                                    | Set by hand                                                                                                                                                                   | RUN                                                                                                                                            | Readings (Q1)                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **refraction**      | protractor disc, 4 semicircular blocks (water 1.33, acrylic 1.49, crown 1.52, flint 1.62), ray box (G1)                  | ray box slid sideways until its ray passes through the disc's centre (slide, ±1 mm) — flag `align` | n = the block chosen (its label); direction = the block turned round (F); i = the ray box's stop turned (F: 20/40/60/80°); d = the disc's reading ring turned (F: 0.5/1/2/5°) | ray box switched on (E); it is swung from 0° to i, as the model has it; switched off while it turns = STOP; on again after a run = reset + run | the disc reads all angles, TIR and R, and every graph                              |
| **reflection**      | protractor disc (mirror), mirror on its turntable, ray box (G1; the ray box slot is shared with refraction)              | mirror slid until its face lies on the 90°–90° line (slide, ±1 mm) — flag `align`                  | θ = the ray box's stop (F); α = the turntable turned (E/F); d = the disc's ring                                                                                               | ray box switched on                                                                                                                            | the disc reads i, i′, φ and the angle between the rays                             |
| **converging lens** | object slide, lenses f 0.10/0.15/0.20 m, white screen on a rider (G2)                                                    | the lens's height screw (turn, within a quarter turn of the axis) — flag `centre`                  | f = the lens chosen; u = the lens slid along the rail (snapped to 0.08–0.60 m); d = the screen turned (F)                                                                     | the bench's lamp switched on (E on the bench, the item's trigger); switched off = RESET                                                        | the screen reads v, f, k, h′ and the blur graph                                    |
| **double slit**     | lasers red 650 nm and green 532 nm, slits a = 0.2/0.3/0.5 mm, white screen, its ruler, light sensor (G3)                 | laser slid across until the beam is centred on the slits (slide, ±0.5 mm) — flag `align`           | λ = the laser chosen; a = the slide chosen; D = the screen slid along the rail (0.5/1.0/1.5 m; the ruler clipped on it goes with it); d = the ruler turned                    | laser switched on                                                                                                                              | the ruler reads L, i and λ; the light sensor (optional) gives the intensity graph  |
| **ripple tank**     | levelling foot, vibrator, dipper bars S1S2 = 4/6/8 cm, stroboscope, ruler, wave probe (**F3**, in the hall, as N0 plans) | the foot turned until the tank is level (turn, within a quarter turn) — flag `level`               | f = the vibrator's knob (F: 10/15/20/25 Hz); S1S2 = the dipper bar chosen; d = the ruler turned                                                                               | vibrator switched on                                                                                                                           | the ruler reads n, L, λ/2, λ and v; the probe (optional) gives the amplitude graph |

The rigs draw each part only once its piece is fitted (`pose.piece`). The disc moved from the
boards' frames into their rigs, with the same meshes and the same draw count (12 and 15 in all).
On the ray-optics board, turning the block round turns its optics group by π, so the ray box always
stands where its mount is. A slid ray box draws its ray parallel to the true line, meeting the face
off the centre. A slid mirror, a raised lens and a slid laser are drawn where the hand left them.
These are visual only: the rays, images and fringes stay the model's. The double slit's beam and
fringes show only while a run exists. The ripple tank's motor, dippers, lamp, ruler and probe are
pieces.

### Engine additions (small, additive)

- **What is fitted on a piece slid by hand goes with it** (`StationSystem.poseHeldOn`, after
  `slideByHand`): for example, the ruler clipped on the double slit's screen. It reuses one
  `Fitted` and allocates nothing.
- **A sliding door leaf is no obstacle on the floor grid** (`navGrid.stands`, `item.slider`), just
  as a scene-change door's leaf already was not. The booth's starship door closed its own doorway
  on the grid, so the guide could plan no path into the booth. The navGrid, NPC schedule, NpcSystem
  and EmergencySystem tests pass with this change.
- e2e: `HandStation.wayOut` (`e2e/byHand.ts`) sets how far out from a cabinet its way runs. It is
  needed for cabinet G, which has the booth's front row 2.5 m in front of it.

No schema version, save version or event changes.

### The booth re-laid (reachable on foot)

N5-C found that the booth's back row and north aisle could not be reached on foot. The 0.5 m gaps
between the benches are narrower than the player (0.62 m), and the grid blocked the doorway.

- The front row (refraction, mirror, lens) moved 0.7 m south (z 7.15 → 6.45: its benches, apparatus
  and boards). This leaves a **0.9 m aisle between the rows**.
- The middle column (the mirror's and the ripple tank's benches) now uses 1.2 m benches
  (`lab-bench-short`, a new furniture item) at x 27. This leaves a **0.9 m aisle each side of it**
  between the columns, from the front to the back row.
- With the grid fix, the doorway is walkable.

`src/world/navGridBooth.test.ts` reads the booth's stations from the content: every apparatus
placement in the booth, on its bench. It checks three things on the scene's floor grid, with the
player's clearance (0.35 m):

- the doorway cells are free;
- a path leads from the hall's side of the door to the front of each of the booth's 10 stations
  (the bench's front is set by its turn; where a desk stands, the floor beyond it is used);
- the benches of successive rows are at least 0.8 m apart.

**Positions for the other booth stations: no move needed.** N5-C's string (29.5, 8.15), resonance
tube (24.5, 11.6), oscilloscope (27, 11.6) and electric field (29.5, 11.6) keep their benches, and
so does N5-A's Charles's law (27, 3.65). When their desks go, stand at:

| Station       | Stand at      |
| ------------- | ------------- |
| string        | (29.5, 9.35)  |
| tube          | (24.5, 10.45) |
| sound         | (27, 10.45)   |
| field         | (29.5, 10.45) |
| Charles's law | (27, 4.9)     |

The test computes these same fronts from their benches. It must be re-run after the merge, because
it reads whatever stands in the booth then.

### Shelves used

- **G1–G3** (cabinet G, in the booth, empty until now) hold the optics pieces as N0 §2 plans. G4 is
  still free.
- **F3** holds the ripple tank's parts (N0: "the ripple tank, dippers, lamp"). It now has 8 groups
  ending at 0.373 m of its 1.56 m, so there is room for N5-C's strings.
- The light sensor is on **G3**, not A3 as N0 plans: A3 is full (tablets, motion sensors, rotary
  sensors, loggers).
- The positions of the G pieces are computed by the stock's own layout, ported to the content
  script. `stock.test` passes.

### Checks

Unit tests were run one file at a time, each gated by memory:
`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`. Every result below is from this
machine.

| Check                                                                                                                                                                                                                                          | Result                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `RefractionStation.test.ts` (rewritten: by hand)                                                                                                                                                                                               | PASS 12/12                                                                                  |
| `ReflectionStation.test.ts`, `ConvergingLensStation.test.ts`, `DoubleSlitStation.test.ts`, `RippleTankStation.test.ts` (new)                                                                                                                   | PASS 6/6, 6/6, 5/5, 5/5                                                                     |
| `src/world/navGridBooth.test.ts` (new)                                                                                                                                                                                                         | FAIL 2/3 before the grid fix (doorway blocked, all 10 stations unreachable); PASS 3/3 after |
| renderer tests: ray-optics-board 11, mirror-board 11, optical-bench 8, double-slit-bench 3, ripple-tank-bench 3 (by-hand cases added)                                                                                                          | PASS                                                                                        |
| `PhysicsBenchStations.test.ts` (mirror and lens cases removed)                                                                                                                                                                                 | PASS 4/4                                                                                    |
| counts from runs: stationZones 96 (697 placements), hold 21 (405 entities), PhysicsSystem 47 and layoutSweep 38 (177 bodies, 279 colliders)                                                                                                    | PASS (each FAILed on its old count first)                                                   |
| stock 15, content 50, explainAnchors 1, quality 39, bench registry 157, WallScreenSystem 14, TabletSystem 20, assemblySchema 12, apparatusExtents 2, StationSystem 17, HandleSystem 8, navGrid 6, schedule 4, NpcSystem 14, EmergencySystem 16 | PASS                                                                                        |
| `npx tsc --noEmit`                                                                                                                                                                                                                             | PASS                                                                                        |
| `npx eslint` and `npx prettier --check` on every changed file                                                                                                                                                                                  | PASS                                                                                        |
| the whole unit suite, `npm run check`                                                                                                                                                                                                          | NOT RUN (one file at a time on the shared machine)                                          |

### e2e (written blind, NOT RUN)

```
npx playwright test e2e/refraction.spec.ts e2e/optics-booth.spec.ts
npx playwright test e2e/physics-benches.spec.ts
```

- `refraction.spec` is rewritten by hand. It fetches from G1, slides the ray box onto the centre
  line, turns the stop to 40°, switches on, then checks the disc's reading and the catalog.
- `optics-booth.spec` is new, with four tests: the mirror; the lens (slid to 0.4 m and centred, the
  lamp on, v = 0.240 m); the double slit (the screen slid to 1.5 m, the laser aligned, ten fringes
  of 32.5 mm); and the ripple tank (from F3 through the booth's door, levelled, 25 Hz).
- `physics-benches.spec` no longer has the double slit, ripple tank, reflection or lens entries.

They load: `npx playwright test --list e2e/refraction.spec.ts e2e/optics-booth.spec.ts
e2e/physics-benches.spec.ts --project=dev` — PASS, 27 tests in 4 files.

### Defaults chosen (the lead's, for Phú)

- **The angle is the ray box's stop.** The model sweeps the ray box from 0° to i during a run. By
  hand, i is the stop on its arm, turned through the model's presets, and the run swings the box to
  it. The plan's alternative was to turn the disc.
- **The direction is the block turned round** (block → air), not the ray box moved to the other side.
- **The resolution is a reading ring or edge turned** (disc ring, screen reading, rulers' two edges),
  as in N3, rather than one instrument per resolution.
- **The lens's lamp stays part of the optical bench.** It is switched on with the bench's own trigger
  (RUN), and switching it off is RESET. The plan's lamp-object became an object slide, which is a
  piece. The screen is moved by the run, as the model has it: the plan's "screen slid to the sharp
  image" would be a different model.
- **The tank comes filled**, so there is no water from the sink. **No goggles step** before the
  laser: there is no worn-equipment gate in the engine.
- **The light sensor and the wave probe are optional**: they give only the graphs. The stroboscope
  is required.
- **The reflected fraction R** (refraction) is tagged with the disc, like the angles. It is the
  model's Fresnel value, and the plan has no light meter for it.
- **Stand points**: the front row is worked from z 5.4–5.5; the mirror's stand is nearer its board
  than Charles's desk. The back row is worked from z 9.35, nearer it than the row-3 desks behind.

### Limitations, next steps

- **Drawn pieces whose aim box is not where they are drawn.** The ray box's aim box stays at its
  mount while the box swings. The lens screen's aim box is at the bench's 0.5 m mark, while the
  screen is drawn at u + s. The light sensor's aim box stays at its mount on the screen. Aim at the
  mount points.
- e2e and the bench are NOT RUN. The specs' key choices are E = primary and F = next action, as in
  N3. For example, F on the laser would take it off.
- **Merge notes.** My new items form one block at the end of `items.json`. My stock pieces form one
  block after the cabinet G labels in the booth's placements. The booth benches' row and column
  changes touch the refraction, mirror, lens and ripple entries. `PhysicsBenchStations.test` now has
  only electrical-power's case. The counts in hold, PhysicsSystem, layoutSweep and stationZones
  must be summed with the other N5 branches. Run `navGridBooth.test` after merging N5-C's booth
  stations.

## N5-C — standing waves, the speed of sound, the frequency of a sound, the electric field, radioactive decay (`feat/n5-c`)

Branch `feat/n5-c` from `feat/n3` 104616c. Commits: 5b08b78 (content, rigs), 0bc9e14 (unit
tests), f978666 (e2e, written blind), and this report.

Each of the five is worked by hand like the N2/N3 stations: its desk, dials, RUN/STOP/RESET
buttons, display and wall monitor are gone from content (string, tube, sound, field: 9 placements
each; decay: 10); its pieces start on the cabinets' shelves; it is assembled step by step (E aimed
at the apparatus: the step decides the mount); the plan's adjustment is made by hand and, when off,
the run still goes with a notice and a run flag (D5, CSV `# Flags:`); every setting is made with
the apparatus; RUN is the real trigger; a reading needs its instrument (Q1); the instructions boards
and the apparatus descriptions send the player to the cabinets; the wall screen and the tablet list
them from data (no code). The models, their inputs and results are unchanged; no measured value is
adjusted (each D5 test checks the flagged run's results equal the adjusted run's).

### What works by hand

| Experiment                                                    | Pieces (shelf)                                                                                                                                                                                                                    | Assembly; adjustment (D5)                                                                                                                                                                                                                                                                                                          | Settings by hand                                                                                                                                                                                      | RUN / STOP / RESET                                                                                       | Readings (Q1)                                                                                     |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **standing-wave** (the booth's string bench)                  | vibration generator, signal generator (F1: resonance's items), bench pulley and string (B3: the air track's items), 100 g hanger and three 100 g slotted masses (B4: the whirling set's items), the 0.7 m rule (A2: Hooke's item) | generator clamped at the left end, pulley on the right-hand post, string from the spindle over the pulley, hanger on its loop, masses on the hanger, signal generator plugged in, rule along the string; **level**: the pulley slid on its post until the string is level (±2 mm, starts 15 mm high)                               | m = hanger + masses added up **in any order** (0.3 kg hung: RUN waits, "no setting of m"); n = the signal generator's knob (it sweeps up to n loops); d = the rule turned to its 1 mm / 5 mm edge     | the signal generator switched on; off while it runs = STOP; on again after a run resets first            | the generator: f_n (and f(t)); the rule: λ, v, the swing; the amplitude–frequency graph with both |
| **speed-of-sound** (the booth's tube stand)                   | the glass tube, tuning forks 384/440/512 Hz (one item each), an optional microphone (F2); the 0.7 m rule (A2)                                                                                                                     | tube in the stand's clamp, a fork clamped over its mouth (after the tube), the rule upright beside it; **upright**: the tube turned in its clamp (starts 3° off; ±0.5°)                                                                                                                                                            | f = the fork clamped (its stamp; taken off → the default again); d = the rule's edge; the temperature on the tablet's Simulation tab (Q4: the room is 20 °C)                                          | the fork struck; after a run, damped (RESET)                                                             | the rule: L1, L2, λ, v (and the column); the microphone: the loudness and its graph               |
| **sound-frequency** (the booth's oscilloscope bench)          | tuning forks 256/320/384/440/512 Hz (F2, the 384–512 ones shared with the tube: one slot per frequency), the microphone (F2), the oscilloscope and the cursor readout (F3)                                                        | a fork on the resonance box, the microphone before it, the oscilloscope with it plugged in (after the microphone), the readout clipped on (after the scope); **centre**: the microphone's offset screw turned until the trace sits on the middle line (starts 2 turns up; ±0.5)                                                    | f = the fork stood on the box; time base = the oscilloscope's knob; the period's resolution = the readout's step (turned)                                                                             | the fork struck; damped (RESET)                                                                          | the scope: the trace (envelope graph), the divisions; the readout: T and f                        |
| **electric-field** (the booth's field display, a simulation)  | the field probe (F4)                                                                                                                                                                                                              | the probe clipped on the display's rail; **zero**: its zero screw (starts 2 turns off; ±0.5)                                                                                                                                                                                                                                       | r = the probe slid along the rail (5/10/20 cm, snapped); Q1 and Q2 on the tablet's Simulation tab (D6: no lab places nanocoulombs by hand)                                                            | the display's SCAN key (a trigger on the apparatus); after a run, "Bring the probe's point back" (RESET) | the probe: E1, E2, E, F and the field–distance graph                                              |
| **radioactive-decay** (the hall, O-bench south, a simulation) | the GM tube and the counter (H1), the protactinium generator and the source tongs (H2), a digital timer (A1: the timers' slot, interchangeable)                                                                                   | tube on its slide, counter plugged in (after the tube), timer by it (after the counter), tongs on their rest by the holder, the source in the holder (**its step waits for the tongs**: "a source is handled only with tongs, never by hand"); **background**: the counter's BACKGROUND knob turned down to 0 (starts 3 clicks up) | R0 = the tube slid to its mark (10/40/60 /s, nearer = faster: 1 mm a count per second); Δt = the timer's switch (5/10/20 s); the 30 s / 150 s sources and the count number on the Simulation tab (D6) | the counter switched on (5 min, 10 s a second); off while it counts = STOP                               | the counter: the counts, the rate, the fitted half-life; the rate–time graph with the timer too   |

The rigs draw each part once its piece is fitted (`pose.piece`): the string bench's generator, its
pulley at the slid height with the string sloping to it, the hanger and masses; the tube (leaning by
the hand's turn) and its water; the oscilloscope and its trace (shifted a division a screw turn);
the probe's point at the slid r; the counter's lamp. At a desk station (none of these any more) the
renderers draw everything, as before.

### Engine additions

None. Everything is data on the N2/N3 engine: mounts (slide, turn, tilt, `slide.per` for the GM
tube), `sums.anyOrder`, materials (forks), `workspace.power` (signal generator, counter),
`workspace.trigger` (a fork; the field display itself), screws on pieces (microphone, probe,
counter), `simulated` parameters on the tablet (temperature, Q1/Q2, half-life, count number), the
interchangeable pieces of the N3 integration (generators, pulley, string, hanger and masses, rule,
timer, forks). Shared items' texts were made general (signal and vibration generators, rule,
timer, string, pulley, 100 g hanger); the track string's loop also takes the 100 g hanger.

### Shelves used

- **F1**: the string bench's vibration and signal generators, in resonance's slots (2 each).
- **B3**: its bench pulley and string, in the air track's slots (2 each).
- **B4**: its 100 g hanger and three 100 g masses, in the whirling set's slots (2 and 6).
- **A2**: the 0.7 m rule for the string and the tube, in Hooke's slot (3).
- **A1**: the decay's interval timer, the eighth in the timers' slot.
- **F2**: the forks (256 ×1, 320 ×1, 384/440/512 ×2: the tube's and the oscilloscope bench's), the
  resonance tube, the two microphones (the plan's F2). **F3**: the oscilloscope and its cursor
  readout (F2 kept for the forks; the plan's F3 has the ripple tank, the booth agent's).
- **F4**: the field probe — nearest sensible free shelf: D (electricity, the plan's cabinet) is the
  N4 agents' and full (D1–D4).
- **H1**: the GM tube and the counter; **H2**: the protactinium generator and the tongs (the plan's H).
- Placements in the hall (decay) stand where the stock draws them (`stock.test`); the booth's pieces
  keep a placement in their own room by their station. Every new piece is appended after the
  existing ones, so no piece already on a shelf moved; every slot still fits (`stock.test`).

### Defaults chosen (the lead picks; for Phú)

- **Standing waves' loops on the signal generator's knob**: the model's input is n (its run sweeps
  the frequency up to f_n), so the knob chooses how many loops to sweep up to; the frequency is read
  on the generator. m is summed from the whirling set's 100 g hanger and masses (0.1/0.2/0.4 kg).
- **Standing waves' adjustment**: "string horizontal" is the pulley slid on its post (the string
  level from the spindle).
- **Speed of sound**: the tube is a piece (turned upright in its clamp); the reservoir is lowered
  by the run (drawn), not by a hand slide (the model's run is the lowering); no thermometer piece
  (the temperature is a simulated input, 20 °C by default, Q4); the microphone is optional (the
  loudness graph only).
- **The frequency of a sound**: the trace's centring is the microphone's amplifier offset screw and
  the period's reading step is a **cursor readout** clipped on the oscilloscope: the engine turns
  one parameter (or one screw) per piece, and the oscilloscope's knob is the time base. The forks
  are struck (no signal generator option: the model's input is the fork's f).
- **Electric field**: the charges are both on the Simulation tab (the display is a simulation, D6);
  the probe is the instrument (Q1) and its zero screw the adjustment; SCAN is a trigger on the
  display itself.
- **Radioactive decay**: Δt on a digital timer beside the counter (A1, interchangeable), since the
  counter's knob is the background adjustment ("background counted first" as a BACKGROUND knob
  turned down to 0: an adjustment needs a slide or a turn); the count number (the random draw) and
  the 30 s / 150 s sources are simulated (D6), the protactinium generator (69.5 s) the real
  default; tongs are data: the source's step waits for the tongs laid on their rest (no new safety
  system). R0's slide is linear (1 mm a count per second towards the source): marks, not an
  inverse-square law.
- Pieces' meshes are plain boxes and cylinders (their item visuals); the rigs draw the parts that
  move or show readings.

### Checks

Unit tests one file at a time (`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`),
on this machine:

| Check                                                                                                                                                                                                                   | Result                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `src/gameplay/experiment/StandingWaveStation.test.ts` (new)                                                                                                                                                             | PASS 9/9                                                                                |
| `src/gameplay/experiment/SpeedOfSoundStation.test.ts` (new)                                                                                                                                                             | PASS 8/8                                                                                |
| `src/gameplay/experiment/SoundFrequencyStation.test.ts` (new)                                                                                                                                                           | PASS 8/8                                                                                |
| `src/gameplay/experiment/ElectricFieldStation.test.ts` (new)                                                                                                                                                            | PASS 6/6                                                                                |
| `src/gameplay/experiment/RadioactiveDecayStation.test.ts` (new)                                                                                                                                                         | PASS 8/8                                                                                |
| rigs: `string-vibrator` 3, `resonance-tube-rig` 2, `oscilloscope-bench` 3, `field-display` 5, `decay-counter-bench` 1 (new), `grade12-benches` 7, `registry` 157, `apparatusExtents` 2, `explainAnchors` 1              | PASS                                                                                    |
| `stock.test` (the new and shared slots)                                                                                                                                                                                 | FAIL 13/15 first (counts, positions), PASS 15/15 after                                  |
| layout counts from runs: `hold` 21 (406 entities), `layoutSweep` 38 (177 bodies, 279 colliders), `stationZones` 93 (697 placements), `PhysicsSystem` 47                                                                 | each FAIL on its old count first (PhysicsSystem: edited with layoutSweep's), PASS after |
| `TabletSystem` 20 (its far station is now the lever)                                                                                                                                                                    | FAIL 19/20 first, PASS after                                                            |
| `WallScreenSystem` 19 (the five listed by hand, new cases)                                                                                                                                                              | PASS                                                                                    |
| `content` 50, `strings` 4, `catalog` 8, `labPack` 8, `benchContent` 5, `physicalLabContent` 8, `assemblySchema` 12, `StockSystem` 30, `activeStation` 7                                                                 | PASS                                                                                    |
| shared slots' stations: `ResonanceStation` 9, `WhirlStation` 10, `NewtonStation` 14, `HookeStation` 13, `InterchangeablePieces` 1, `StationSystem` 17, `PhysicsBenchStations` 10, `StationHistory` 4, `ExplainSystem` 5 | PASS                                                                                    |
| `residency` 24, `dormancy` 8, `Game` 44, `experimentRuns` 79, `runHistory` 16, `worldPreparation` 6, `decor` 173, `questions` 2, `quality` 39, `physicalLab` 10, `persistence` 30, `progress` 7, `pause` 6              | PASS                                                                                    |
| `HandleSystem` 8, `OhmsLawStation` 14, `PendulumStation` 15, `assembly` 8, `cues` 16, `ExperimentView` 2, `WorldRenderer` 13, `stockView` 3, `workedExample` 4, `continuePose` 11                                       | PASS                                                                                    |
| `npx tsc --noEmit`                                                                                                                                                                                                      | PASS                                                                                    |
| `npx eslint <changed .ts>`, `npx prettier --check <changed files>`                                                                                                                                                      | PASS                                                                                    |
| `npx playwright test --list e2e/standing-wave.spec.ts e2e/speed-of-sound.spec.ts e2e/sound-frequency.spec.ts e2e/electric-field.spec.ts e2e/radioactive-decay.spec.ts e2e/physics-benches.spec.ts --project=dev`        | PASS (they load: 26 tests in 7 files)                                                   |
| The whole unit suite, `npm run check`                                                                                                                                                                                   | NOT RUN (one file at a time on the shared machine)                                      |

### e2e (written blind, NOT RUN — the lead's lane)

```
npx playwright test e2e/radioactive-decay.spec.ts
npx playwright test e2e/standing-wave.spec.ts e2e/speed-of-sound.spec.ts e2e/sound-frequency.spec.ts e2e/electric-field.spec.ts
npx playwright test e2e/physics-benches.spec.ts   (the five desk entries removed)
```

`radioactive-decay.spec` fetches every piece from H1, H2 and A1 and works the station by hand. The
four booth specs continue from saves of their station assembled by hand (the entity states a hand
assembly keeps, as each unit test's Continue) and work the adjustment, a setting, RUN and the
reading by hand, then reload: see the first limitation. Key choices (E/F, a left click on a screw)
follow the N3 specs' conventions and the actions' order, unverified in the app.

### Limitations, next steps

- **The dark booth's south aisle cannot be walked to.** Every gap in its two bench rows (refraction,
  mirror, lens at z 7.15; double slit, ripple tank, string at z 8.15) and between them and its
  walls is 0.5 m, under the 0.62 m the player's capsule (0.3 m + skin) needs; the floor grid agrees
  (`buildNavGrid` with clearance 0.31: no path from the booth's north aisle to the string, tube or
  sound stands; a throwaway check, not committed). The tube, sound and field benches (z 11.6) and
  the string's working side are only reached today by a save. The unit tests carry pieces there with
  `stockTesting.walk`, whose steps place the player (they pass through the 0.5 m gap): they test the
  station, not the walk. The booth's layout is the booth agent's (N5-B) or the lead's to re-lay
  (e.g. a 1.2 m way between the rows); my benches can move with it. Until then the four booth e2e
  specs start from assembled saves.
- On the nav grid the booth's own door cell (22.875, 4.6) is blocked too (seen in the same check);
  not investigated (the door's frame, likely).
- The checklist's progress is not in the save (as N3's Leftovers): from an assembled save the
  objective asks to assemble again.
- Standing waves: the slotted masses are drawn from the setting (round(m / 0.1) discs), not from
  what hangs while RUN waits on a sum that is no setting.
- The string bench's, the tube's and the oscilloscope's hidden pieces are aimed at by their item
  boxes at their mounts (the tube's box is not tilted with the drawn lean).
- `docs/experiments.md` and N0's table still describe the five desks (the lead's docs).

## Integration (`feat/n45`, the N4–N5 integrator)

`feat/n45` (from `feat/n3` 67ef1b4) merges `feat/n4-a`, `feat/n4-b`, `feat/n5-a`, `feat/n5-b` and
`feat/n5-c` in that order (all from `feat/n3` 104616c), then fixes the shelves and does the lead's
defaults (the N4 side, the cabinet H sign and the meter faces: `docs/phase-n4-report.md`,
Integration). Commits: c325e5c, 25cf10e (N4), c006056 (merge N5-A), 74d86a6 (merge N5-B), 214f598
(merge N5-C), 07548cd (shelves, the sign), e5ad264 (the meter faces), 3284cd5 (experiments.md, N0),
3b67618 (grade12-benches), 07bc851 (merge `feat/n2`: its by-hand specs' first real run), and these
report sections.

### Merges: conflicts and how they were resolved (N5)

- **`items.json`, `lab-placements.json`, `strings.json`**: merged by id/key (`merge-json.cjs`),
  no field clash. Two semantic fixes: N5-C placed the string bench's three 100 g masses as
  `slotted-mass-100`, an item gone since 88cdbe5 — now `slotted-mass-100g` (its tags keep the
  hanger's rule); the digital timer's description now covers the latent heat's heating time too
  (N5-A uses it, N5-C's text did not say so).
- **`physics-benches.spec`**: each branch removed its own desk entries; the union removes them all.
  No Physics desk is left in the content (no `-run` placement in the hall), so the spec keeps only
  the Biology wing's six desks and one comment listing where each Physics experiment's own spec is.
- **`PhysicsBenchStations.test`**: the mirror's and the lens's cases (N5-B) and electrical power's
  (N4-A) were all that was left; with none the desk `describe.each` and its helpers are gone; the
  range's layout check stays.
- **`TabletSystem.test`**: N5-C's far station (the lever: radioactive decay is by hand) with N4-A's
  electrical power as the station without a simulated setting.
- **Counts**: summed from each branch's difference to the base, then checked by runs: physics-lab
  164 bodies, 266 colliders (`PhysicsSystem`, `layoutSweep`), 258 entities (`hold`), 663 placements
  (`stationZones`) — each PASS at the summed value.
- **Generic tests**: N5-A's by-hand Boyle save (`src/game/handBenchTesting.ts`: `frameCap`, `pause`,
  `progress`, `quality`'s preset test) and N4-A's galvanic desk (`Game`, `StationHistory`, `Peers`,
  `content`, `assemblySchema`) are both kept; neither uses a Physics desk.
- **The report**: one file, the three branch sections in order.
- **`grade12-benches.test`** (not in N4-B's run list) still posed the current balance's ammeter
  needle, gone from the rig since N4-B (the ammeter is a piece): FAIL 1/7 on the merge; the case now
  checks the magnet's angle and that no needle is drawn — PASS 7/7.
- **`feat/n2`** (0d3180e: the N2 by-hand specs through their first real run; 730a993, c1fcba0 the
  pendulum's protractor and light gate) merged last: `StationSystem` keeps N3's pose-every-frame
  terms with N2's `onSwing` (only a piece hung from another piece follows the swing) and the gate's
  slide at its own height after N3's `mountLine`; `ohms-law.spec` keeps N3's D4 meters with N2's
  set-down by E; `pendulum.spec` and `newton.spec` merged clean (N3's helper and shared slots, N2's
  slot approach, saved yaw/pitch, `idle` until the slide steps, timeouts).

### The booth (N5-B's layout with N5-C's benches)

N5-C's benches keep their places, as N5-B said. `navGridBooth.test` (which reads every station of
the booth from the content) re-run after the merge: PASS 3/3 — the doorway free, a path from the
hall's side of the door to the front of each of the booth's stations (N5-B's five, N5-C's four,
Charles's law), rows ≥ 0.8 m apart. `stationZones` gained the stand points N5-B gave for them:
the string (29.5, 9.35); the tube, the oscilloscope and the field display at z 10.45; Charles's law
(27, 4.9) — each holds no placement (PASS).

### Shelves (N5)

Every slot holds one item and one workspace-piece kind (`stock.test` PASS):

| Shelf | Now (N5 and the shared slots)                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------ |
| A1    | 9 digital timers (the 7 mechanics, latent heat's, the decay's), 2 stopwatches (whirl, capacitor), the tape measure |
| A2    | 3 metre rules (Hooke's, the string's, the tube's), the protractor, the resonance scale                             |
| B3    | 2 bench pulleys and 2 track strings (the air track's, the string bench's), the pendulum string, the Atwood kit     |
| B4    | 2 × 100 g hangers (whirl, string), 7 × 50 g and 8 × 100 g slotted masses, the other masses and plates              |
| E1–E4 | N5-A's heat and gas kits; E4 the liquids, buoyancy's and the pressure tank's bottles in one slot per liquid        |
| F1    | 2 signal and 2 vibration generators (resonance, string), resonance's spring and cards                              |
| F2    | the forks (256, 320; 384/440/512 × 2: the tube's and the oscilloscope bench's), the resonance tube, 2 microphones  |
| F3    | the ripple tank's foot, vibrator, dippers, stroboscope, ruler, probe                                               |
| F4    | **the oscilloscope and its cursor readout** (from F3: it overflowed — the ruler and probe did not fit), the probe  |
| G1–G3 | the optics pieces (N5-B)                                                                                           |
| H1    | the GM tube and counter; the capacitor's own parts (N4, from H3)                                                   |
| H2    | the protactinium generator and tongs; the cells and the rheostat (N4)                                              |

The sound frequency's board, its apparatus description and its workspace slots name F4 (en, vi).
Positions recomputed with `stock.ts`'s layout (A1, B4 and H1–H3 moved; booth pieces keep their
placements by their stations).

### Checks

Unit tests one file at a time on this machine, each after `sh …/memgate.sh 2.5`:
`npx vitest run <file> --testTimeout=90000`, after the last code change unless said.

| Check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Result                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| N4 stations: ElectricalPower 13, CellEmf 11 (1 new: the meter faces), Capacitor 9, MagneticForce 9, Induction 9, AcGenerator 9; OhmsLaw 14                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | PASS                                                                              |
| N5 stations: SpecificHeat 9, LatentHeat 9, Boyle 8, Charles 9, LiquidPressure 9, Refraction 12, Reflection 6, ConvergingLens 6, DoubleSlit 5, RippleTank 5, StandingWave 9, SpeedOfSound 8, SoundFrequency 8, ElectricField 6, RadioactiveDecay 8                                                                                                                                                                                                                                                                                                                                                                                                                                              | PASS                                                                              |
| the other `*Station.test`: Atwood 11, Bench 4, Buoyancy 10, Collisions 12, EnzymeActivity 5, ForceBoard 9, FreeFall 9, HeatingCurve 5, Hooke 15, InclinedPlane 14, Lever 10, MeasuringSpeed 7, MechanicalEnergy 11, Microscope 7, Newton 14, Osmosis 4, Pendulum 17, Photosynthesis 4, PhysicsBenchStations 1, ReactionRate 5, Resonance 9, Whirl 10, Workspace 11, StationHistory 4, StationSystem 17, activeStation 7                                                                                                                                                                                                                                                                        | PASS (Pendulum, StationSystem, MeasuringSpeed again after the `feat/n2` merge)    |
| InterchangeablePieces 1, stock 15, StockSystem 30, WallScreenSystem 21, TabletSystem 20, content 50, strings 4, Game 44, Peers 4, persistence 30, saveSlots 5, runHistory 16, residency 24, residencyRooms 3, quality 39, frameCap 3, pause 6, progress 7, assemblySchema 13, catalog 8, labPack 8, benchContent 5, physicalLabContent 8, experimentRuns 79, decor 173, worldPreparation 6, continuePose 11, cues 16, physicalLab 10, physicalPrompts 6, touchOffers 7, HandleSystem 8, assembly 8 + 3, dormancy 8, schedule 4, NpcSystem 14, EmergencySystem 16                                                                                                                               | PASS (stock, InterchangeablePieces, HandleSystem again after the `feat/n2` merge) |
| circuit: loop 10, CircuitSystem 2, circuitView 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | PASS                                                                              |
| floor and layout: navGrid 6, navGridBooth 3 (with N5-C's benches in), hold 21 (258 entities), PhysicsSystem 47 and layoutSweep 38 (164 bodies, 266 colliders), stationZones 125 (663 placements; 5 stand zones added)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | PASS (the summed counts, first run)                                               |
| renderers: apparatusExtents 2, explainAnchors 1, WorldRenderer 13, ExperimentView 2, stockView 3, bench/registry 157 and the physics rigs (ac-generator 3, air-track 9, benchWiring 3, buoyancy-rig 9, decay-counter-bench 1, demoBoard 3, double-slit-bench 3, energy-track 15, field-display 5, force-board 4, gas-syringe-rig 13, heat-gas-by-hand 4, incline-ramp 17, lever-balance 5, magnet-benches 5, meter-boards 2, mirror-board 11, newton-benches 6, optical-bench 8, oscilloscope-bench 3, photogate-rail 3, power-board 7, pressure-tank 4, ray-optics-board 11, resonance-rig 3, resonance-tube-rig 2, ripple-tank-bench 3, string-vibrator 3, whirling-apparatus 9, work-mat 1) | PASS                                                                              |
| `bench/grade12-benches.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | FAIL 1/7 on the merge (N4-B's needle), PASS 7/7 after                             |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | PASS (after the `feat/n2` merge)                                                  |
| `npx eslint` and `npx prettier --check` on every file changed since 67ef1b4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | PASS                                                                              |
| `npx playwright test --list e2e --project=dev`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | PASS: 191 tests in 95 files                                                       |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | NOT RUN (one file at a time on the shared machine)                                |

### e2e (NOT RUN — the lead's lane)

`npx playwright test --list e2e --project=dev`: PASS, 191 tests in 95 files (every spec loads).
Run (one at a time, the lead's lane), every spec the five branches and this integration touch:

```
npx playwright test e2e/electrical-power.spec.ts e2e/cell-emf.spec.ts e2e/capacitor.spec.ts e2e/ohms-law.spec.ts
npx playwright test e2e/magnetic-force.spec.ts e2e/induction.spec.ts e2e/ac-generator.spec.ts e2e/practice-rooms.spec.ts
npx playwright test e2e/specific-heat.spec.ts e2e/latent-heat.spec.ts e2e/boyle.spec.ts e2e/charles.spec.ts e2e/liquid-pressure.spec.ts
npx playwright test e2e/refraction.spec.ts e2e/optics-booth.spec.ts
npx playwright test e2e/standing-wave.spec.ts e2e/speed-of-sound.spec.ts e2e/sound-frequency.spec.ts e2e/electric-field.spec.ts e2e/radioactive-decay.spec.ts
npx playwright test e2e/pendulum.spec.ts e2e/newton.spec.ts e2e/ohms-law.spec.ts
npx playwright test e2e/physics-benches.spec.ts e2e/cabinets.spec.ts e2e/wall-screen.spec.ts e2e/tablet.spec.ts e2e/progress.spec.ts e2e/pause.spec.ts
npx playwright test e2e/whirl.spec.ts e2e/hooke.spec.ts e2e/newton.spec.ts e2e/collisions.spec.ts e2e/buoyancy.spec.ts e2e/resonance.spec.ts
```

Watch: the capacitor's parts now come from H1 and the oscilloscope from F4 (`capacitor.spec`,
`sound-frequency.spec` take them where the content says); shared slots hand out the first in stock
(the string bench's generators, pulley, string, hanger, masses and rule; the decay's and latent
heat's timers; D4's meters), so the last line's specs see the same first pieces as before but
more of them on each shelf.

### Defaults chosen (the integrator's, for Phú)

- **Overflow moves**: the capacitor's own parts to H1 (not split across H2 and H4: one shelf for
  one kit; H stays the N4 and radioactivity cabinet); the oscilloscope and readout to F4 (the
  waves cabinet; F3 stays the ripple tank's as N0 plans).
- **The completed run on the faces** stays until RESET (or the next run), even with K opened.

### Leftovers

- N5-C's four booth specs still start from assembled saves; since N5-B the booth is reached on foot,
  so they can take their pieces from the cabinets like the others (not changed here).
- e2e and the bench NOT RUN.
- The whole unit suite and `npm run check` NOT RUN (one file at a time on the shared machine).
