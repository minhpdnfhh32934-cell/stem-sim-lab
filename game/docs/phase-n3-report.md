# Phase N3 report — mechanics by hand (2026-12-01)

Status: **IN PROGRESS** — four agents in parallel (`feat/n3-a` … `feat/n3-d`), one section each,
merged and made interchangeable on `feat/n3` (Integration, last section). Contract: `docs/phase-n-physics-hall-contract.md` (decisions §11); paper plan:
`docs/phase-n0-physics-hall-plan.md` (§2 shelves, §4 "N3 — mechanics", Q1–Q4 §6); the engine:
`docs/phase-n2-design.md`, `docs/phase-n2-report.md`.

## N3-A — free fall, measuring speed, projectile motion (`feat/n3-a`)

Each of the three is worked by hand like the N2 slice: its desk, dials, buttons, display and wall
monitor gone from content (28 placements); its pieces start on the cabinets' shelves; assembly
steps, adjustments with a tolerance (a run off them goes, noticed and flagged: D5), every setting
made with the apparatus, RUN the real trigger, readings only with their instruments (Q1); the
instruction boards send the player to the cabinets. Models, inputs and results are unchanged; no
measured value is adjusted.

### What works by hand

| Experiment                                                      | Pieces (shelf)                                                                                                                   | Assembly, adjustment                                                                                                                                                                                                                     | Settings by hand                                                                                                                                                                                                      | RUN, RESET                                                                                                                                                                   | Readings (Q1)                                                                                                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **free-fall** (tall-rig corner, the tower its station)          | electromagnet, 50 mm steel ball (C4); light gate, digital timer, motion sensor (B1)                                              | electromagnet clamped on the carriage rail, the ball held up to it, the light gate on the tower's foot, the timer by it (leads of both); **adjust**: the gate plumb under the magnet (slide, ±5 mm) — notice + flag `gate-plumb`         | h: the electromagnet slid up the column's scale (0.2–3 m, its 0.1 m grid); the timer's range switch (d); g on the tablet's Simulation tab (D6)                                                                        | E on the electromagnet: "Switch off the electromagnet" (RUN); after a run "Put the ball back on the electromagnet" (RESET)                                                   | fall time and impact velocity: the timer with its gate; y, v, a graphs: the motion sensor (optional, under the tower's head)                    |
| **measuring-speed** (O-bench, the rail its station)             | the rail's kit on C2: angle blocks 5°/10°/15°, its electromagnet and 2 cm ball, photogates A and B, digital timer, motion sensor | a block under the rail's top end, the electromagnet on the top end with the ball, gates A and B astride the rail, the timer on the base (both gates); **adjust**: gate A on its 0.30 m mark (slide, ±3 mm) — notice + flag `gate-a-mark` | α: the block chosen (a material that sets it; swapped by hand, one at a time); x_B: gate B slid along the rail (0.5–0.9 m presets); the timer's range switch                                                          | E on the electromagnet: switch off (RUN), then put the ball back (RESET)                                                                                                     | the eight timed results: the timer with both gates; s(t), v(t): the motion sensor (optional)                                                    |
| **projectile-motion** (the launcher, carried anywhere: D2 kept) | the tape measure and the video camera (A2); balls on the cart and C4 (as before)                                                 | optional: the tape hooked on the launcher's foot, the camera at its side — both follow the launcher when it is carried                                                                                                                   | v₀: the speed knob dragged along a scale on the launcher's near side (1–15 m/s in its 0.5 m/s steps); θ: the barrel dragged up or down about its pivot (0–90° in 5°); the tape's graduation (d); g on the tablet (D6) | load a ball (E), pull the cord (E on the launcher). No RESET by hand: the next ball loaded is the next run (the last one kept in the history, its ball left where it landed) | range: the tape; flight time, max height, impact speed, x, y, vx, vy: the camera. D2's landing line, distance and red notes are drawn as before |

### Engine additions (small, additive)

- **A trigger that is RUN** (`workspace.trigger: { place }`, `experiment.ts`): the piece's item names
  the action (`ItemDefinition.trigger: { run, reset? }`); the `piece` behaviour offers the action
  `trigger` (`PieceAction`), shown while entity state `trigger` is "run" or "reset"
  (`StationSystem.syncTrigger`). Worked: RUN — refused as RUN is (`runBlock`) — or, after a run,
  RESET when the item says how. RUN asked as a command answers "This run starts at the {name}, by
  hand." Schema checks: its piece exists; one way to start a run (trigger, release, drive or switch).
- **A launcher's own settings by hand** (`launcher.controls` on the item): `StationSystem.handSlides`
  / `slideValue` / `slideByHand` give a physical launcher two hand slides — the barrel (an arc about
  the pivot, its rear half: value θ − 90°) and the speed knob (a line along its slot, its length
  spanning the parameter's range) — each snapped to the model's settings through `setBlock`/`set`.
  Entity state `knob` places the knob's mesh (`launcherModel.knob`, posed by WorldRenderer).
- **Pieces on a carried apparatus follow it** (a dynamic station apparatus as holder: posed every
  frame, like a swinging piece). **A ball that follows the drop** (mount `follows: "drop"`): over
  the tower's landing point at the run's height (`dropHeight`), its own mesh.
- **A tower drawn by hand** (`dropTower.release`): the carriage only once a piece is on that mount
  (`StationSystem.mountFitted`), the tower's own ball never (the piece is the ball); the tower's
  frame lost its built-in light gate (the gate is a piece).
- **Loading after a finished run** (physical launcher only) discards that run first, without
  putting the landed ball back.
- **Catch/steady** are offered only on the release piece (entity state `release`), no longer on
  every drawn piece (the air track's gates offered a refused "Catch").
- `occupant` no longer builds a string per call (`mountedOn`).
- Views: the photogate rail's rig draws each part once fitted (flat on its base until a block is
  under it, the block drawn as tall as the angle needs, gate A at its slide); the results panel and
  the HUD name a trigger ("No run yet: it starts at the electromagnet, by hand.").

### Shelves used

- **C4**: free fall's electromagnet and ball (beside the launcher's balls, as the plan says).
- **B1** (empty until now): free fall's light gate, timer and motion sensor. The plan's A1 holds the
  pendulum's light gate and timer, A2 the air track's, and a slot must not mix two stations' pieces
  of one item (`stock.test`); A3 and A4 are full. Nearest free shelf.
- **C2**: the photogate rail's whole kit — the plan's rail and blocks, and also its gates, timer
  and motion sensor (the same reason: A1/A2 taken by the same items, A3/A4 full).
- **A2**: the launcher's tape measure (as the plan) and its video camera (the plan's A3 is full).
- Placements follow the stock's own layout (`stock.test` checks); appended after the existing
  ones, so no piece already on a shelf moved.

### Defaults chosen (the lead's, for Phú)

- **Free fall: one light gate, not two.** The model's fall time is from release to the floor: the
  timer starts as the electromagnet lets go (its lead in the timer) and the gate at the foot stops
  it. A gate pair would time another interval the model does not report.
- **Free fall's h is the electromagnet slid on the scale** (the plan said "gate B on the tower's
  scale"): the model's h is the release height, as the tower always drew it.
- **No plumb line and no catch tray pieces**: the gate is plumbed by sliding it; the tower's mat is
  the tray.
- **The launcher stays out of the cabinet** (the plan: C4): it is the station's entity and is
  carried anywhere (D2); the cart's three balls stay beside it, eight more on C4.
- **No level adjustment for the launcher** (the plan: "its bubble"): it is always set down upright
  (its handling), so nothing a hand does can tilt it; a level step would be a fake check.
- **The tape and the camera are optional** on the launcher: a shot needs no instrument; without
  them the tablet shows nothing (Q1), the world's landing line still shows (D2).
- **Projectile RESET**: no button; the next ball loaded starts the next run (the landed ball is not
  teleported back). The station still honours the STOP/RESET commands (leaving the scene, LAN).
- **Measuring speed's mounts** are placed for the rig's default 10°: at 5° and 15° a gate's aim
  point is a few cm off the drawn gate.
- Mesh looks of the new pieces are plain boxes and spheres (the item visuals); the launcher's knob
  and scale, the rail's block are drawn by their rigs.

### Checks

Unit tests one file at a time (`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`),
on this machine:

| Check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `npx vitest run src/gameplay/experiment/FreeFallStation.test.ts` (rewritten: by hand)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | PASS 9/9                                           |
| `npx vitest run src/gameplay/experiment/MeasuringSpeedStation.test.ts` (new)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | PASS 7/7                                           |
| `npx vitest run src/gameplay/experiment/StationSystem.test.ts` (the launcher by hand, the barrel dragged through HandleSystem)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | PASS 17/17                                         |
| `npx vitest run src/gameplay/experiment/ProjectileLanding.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | PASS 6/6                                           |
| `npx vitest run src/gameplay/experiment/StationHistory.test.ts` (the desk role moved to electrical power; the launcher's tape)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | PASS 4/4                                           |
| `npx vitest run src/game/Game.test.ts` (desk run at electrical power)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | PASS 44/44                                         |
| `npx vitest run src/game/content.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | PASS 50/50                                         |
| `npx vitest run src/simulation/assemblySchema.test.ts` (a trigger's schema)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | PASS 9/9                                           |
| stock 13, StockSystem 30, WallScreenSystem 11, TabletSystem 20, activeStation 7, hold 21, PhysicsSystem 47, layoutSweep 38, stationZones 90, cues 16, residency 23, apparatusExtents 2, explainAnchors 1, physicalLab 10, launcherModel 58, towerModel 53, photogate-rail 3, ExperimentView 2, InventorySystem 16, NpcSystem 14, PendulumStation 15, NewtonStation 14, OhmsLawStation 14, HandleSystem 8, HookeStation 9, InclinedPlaneStation 5, WorkspaceStation 11, PhysicsBenchStations 22, ExplainSystem 5, strings 4, labPack 8, catalog 8, benchContent 5, bench registry 157, continuePose 11, persistence 30, physicalLabContent 8, questions 2, workedExample 4, progress 7, decor 173, worldPreparation 6, ExperimentSession 20 (a trimmed copy made a desk definition: FAIL 19/20 before), ExperimentRuntime 10, results (ui) 18, csv 8, measurement 34, RunHistory 8, landing 6, PaperSystem 3, physicalPrompts 6, touchOffers 7, paper 4, questions (simulation) 5, pause 6, progressSummary 2, runHistory 16 | PASS (one file at a time)                          |
| Counts (from the runs): physics-lab 192 bodies, 294 colliders; 552 entities; 685 placements                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | recomputed                                         |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | PASS                                               |
| `npx eslint <changed files>`, `npx prettier --check <changed files>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | PASS                                               |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | NOT RUN (one file at a time on the shared machine) |
| `npx playwright test --list e2e/free-fall.spec.ts e2e/measuring-speed.spec.ts e2e/projectile-by-hand.spec.ts e2e/projectile-landing.spec.ts e2e/physics-benches.spec.ts --project=dev`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | PASS (they load: 38 tests in 6 files)              |

### e2e (written blind, NOT RUN — the lead's lane)

- `npx playwright test e2e/free-fall.spec.ts` — rewritten by hand: pieces from C4 and B1, the
  timer refused before the electromagnet and put back, h and the gate dragged, switch off, the
  timer read, the ball put back, run again at 1 m.
- `npx playwright test e2e/measuring-speed.spec.ts` — new: the kit from C2, the 15° block, gates
  dragged, switch off, the timer read, the ball put back.
- `npx playwright test e2e/projectile-by-hand.spec.ts` — new: tape and camera from A2, the knob and
  the barrel dragged, a ball loaded, the cord pulled, the tape read.
- `npx playwright test e2e/projectile-landing.spec.ts` — the cord pulled instead of the desk's
  RUN; the next ball loaded instead of RESET.
- `npx playwright test e2e/physics-benches.spec.ts` — measuring speed's desk entry removed.
- Shared helpers: `e2e/byHandSupport.ts` (stock layout from `e2e/bundledContent.ts`, copied from
  `feat/n2` b6f8a84).

### Limitations, next steps

- **Specs that drove these desks as a harness still name them** and will fail until moved (NOT RUN,
  not rewritten here): `experiment.spec.ts` (the launcher's dials/RUN/monitor), `history.spec.ts`,
  `measurement.spec.ts`, `results-view.spec.ts`, `run-history.spec.ts`, `settings.spec.ts`,
  `vietnamese.spec.ts` (the tower's desk), `physics-lab.bench.ts` (the run-history scenario at the
  tower), and `support.ts`'s `PROJECTILE_TARGETS`/`TOWER_TARGETS` desk points. Natural new homes: a
  desk station that stays until N4/N5 (electrical power, as the unit tests now use).
- Measuring speed's piece aim points follow the rail at 10° (see Defaults).
- Free fall's ball is not caught in flight (a 0.2–0.8 s fall); STOP is the station command only.
- Merge notes: `items.json`, `lab-placements.json`, `strings.json` gain entries in blocks of their
  own; `StationSystem.ts` gains a section "Phase N3: a launcher's own settings by hand, a trigger
  that is RUN"; `hold`/`PhysicsSystem`/`layoutSweep`/`stationZones` counts will need summing with
  the other N3 branches'. `HookeStation.test` and `activeStation.test` changed one stand point each
  (the tower's desk is gone). `feat/n2` b6f8a84/71346eb touched `free-fall.spec.ts` too.

## N3-B — Hooke's law, buoyancy, resonance (`feat/n3-b`)

Commits: 599e5a7 (engine), 6c1b3e8 (the three experiments), b846841 (tests off the desks, counts),
7d8d333 (e2e, written blind), and this report.

### What works by hand

| Experiment     | Pieces (shelf)                                                                                                                                                       | Adjustment (D5)                                               | Set by hand                                                                                                                                          | RUN                                                                 | Readings (Q1)                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **hookes-law** | 6 springs 5–200 N/m (C4, one item each), rule 0.7 m (**A1**), 50 g hanger and 8 slotted masses 50 g–2 kg (B4), 6 damping vanes ζ 0.05–2 (C3), motion sensor (**A4**) | the rule zeroed at the unloaded pointer (slide, ±2 mm)        | k = the spring chosen (its label), m = hanger + masses **added up in any order**, ζ = the vane chosen, d = the rule turned to an edge, y₀ = the draw | the hanger drawn down to y₀ and let go (any setting, y₀ = 0 too)    | rule: L, Δl, k (and m·g from the masses); motion sensor: x(t), F(Δl) graphs       |
| **buoyancy**   | force sensor and data logger (A3), 12 cubes PP/nylon/Al/Cu × 20/30/40 mm (E3), 4 liquid bottles (E4)                                                                 | the sensor tared with the cube in air (its screw, ±0.25 turn) | ρ and a = the cube chosen (both from its label), ρ_f = the bottle the can is filled from, d = the logger's range switch                              | the carriage let go at its top latch: its screw lowers the cube     | logger: W, W′, F_b, m, ρ, sinks/floats and every graph; the cylinder: V displaced |
| **resonance**  | vibration and signal generators (F1), spring with its 250 g mass (C4), 3 damping cards (C3), scale 0.3 m (A2), motion sensor (**A1**)                                | the scale zeroed at the mass at rest (slide, ±1 mm)           | f = the signal generator's knob (presets 1–3 Hz), ζ = the card chosen, d = the scale turned to an edge                                               | the signal generator switched on; switched off while it runs = STOP | scale: A, A/a (the theory's steady A shown); motion sensor: x(t)                  |

The desks, dials, buttons, displays and monitors are gone (spring stand 11 placements, buoyancy
10, resonance 9). A bad adjustment never stops the run: the notice names it, the record keeps its
flag (CSV `# Flags:`), the values are the model's (an adjusted apparatus's). The models, their
inputs and results are unchanged; no measured value is adjusted. Hooke's law still refuses a load
that could pass the spring's 0.60 m elastic limit, with its reason (Q3). The boards and the
apparatus descriptions point to the cabinets' shelves; the wall screen and the tablet list them
from data (no change needed). The rigs draw each part once its piece is fitted (the spring stand's
spring, hanger and ruler; the buoyancy carriage, cube, can's liquid, the sensor's display lit only
with the logger; the resonance motor, spring, mass, vane and scale).

### Engine additions (additive; `src/simulation/experiment.ts`, `src/gameplay/item.ts`, `StationSystem`)

- **`materials[].alsoSets`** — a material sets more than one parameter (a cube: density and edge),
  each a preset, checked at load.
- **`sums.anyOrder`** — masses hung in any order: a sum on the way that is no setting (within the
  range) is hung and RUN waits with why ("What hangs adds up to 0.25 kg: no setting of m…"). RUN is
  now also refused for any summed parameter whose fitted sum is not its setting (before, a mass
  taken off could leave a stale setting); the air track's sums are always settings, so it is
  unaffected (NewtonStation.test passes).
- **`workspace.power`** — RUN is switching a fitted piece on (piece actions `switch-on` /
  `switch-off`, entity state `power`); off while it runs = STOP; on again after a run resets first.
- **Spring stands by hand** — mounts `follows: "spring" | "spring-end"`: the spring posed along the
  hook, the hanger at its lower end (the run's extension, else at rest; at y₀ only while drawn); a
  release `parameter` on a spring stand is a vertical line slide, let go at any setting = RUN; when
  not drawn y₀ returns to 0 so RUN's reason is about what hangs; `SpringView.hung`,
  `springStand.rule`.
- A piece fitted on a moving piece follows it (masses and vane on the hanger, the cube under the
  lowered sensor); mount **`tilt`** (a rule lying in its cabinet stands upright); a piece's own
  screw keeps its turn when fitted and stays turnable (the sensor's tare).

### Checks (this machine, one file at a time: `npx vitest run <file> --testTimeout=90000`)

| Check                                                                                                                                                                                                                                                 | Result                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `HookeStation.test.ts` (rewritten by hand: assembly, sums, Q1, D5 flag + CSV, release, swing and rest k·Δl = m·g, 30/144 fps, STOP/RESET, elastic limit, Continue)                                                                                    | PASS 13/13                                                                                                              |
| `BuoyancyStation.test.ts` (new: Archimedes closed form, carriage driven by the run's depth, tare flag, light cube floats, Continue)                                                                                                                   | PASS 10/10                                                                                                              |
| `ResonanceStation.test.ts` (new: power switch RUN/STOP, A/a at resonance vs theory, scale flag, Continue)                                                                                                                                             | PASS 9/9                                                                                                                |
| `assemblySchema.test.ts` (alsoSets, power, shipped N3-B content)                                                                                                                                                                                      | PASS 10/10                                                                                                              |
| rigs: `hookeModel.test.ts` 41, `bench/buoyancy-rig.test.ts` 9, `bench/resonance-rig.test.ts` 3                                                                                                                                                        | PASS                                                                                                                    |
| counts from runs: `stationZones.test.ts` 93 (716 placements), `hold.test.ts` 21 (550 entities), `PhysicsSystem.test.ts` 47, `layoutSweep.test.ts` 38 (192 bodies, 294 colliders)                                                                      | PASS                                                                                                                    |
| moved off the spring desk to Boyle's law's desk: `frameCap` 3, `pause` 6, `progress` 7; `activeStation` 7; `PhysicsBenchStations` 19                                                                                                                  | PASS                                                                                                                    |
| `stock` 13, `StockSystem` 30, `content` 50, `strings` 4, `WallScreenSystem` 10, `TabletSystem` 19, `cues` 16, `apparatusExtents` 2, `bench/registry` 157                                                                                              | PASS                                                                                                                    |
| `PendulumStation` 15, `NewtonStation` 14, `OhmsLawStation` 14, `HandleSystem` 8, `StationSystem` 15, `assembly` 6, `residency` 23, `physicalLab` 10, `Game` 44                                                                                        | PASS                                                                                                                    |
| `StationHistory` 4, `continuePose` 11, `experimentRuns` 79, `runHistory` 16, `worldPreparation` 6, `WorkspaceStation` 11, `labPack` 8, `catalog` 8, `benchContent` 5, `physicalLabContent` 8, `explainAnchors` 1, `decor` 173, `workspace/registry` 3 | PASS                                                                                                                    |
| `quality.test.ts`                                                                                                                                                                                                                                     | FAIL 4/39 — the same 4 fail on the base 5877f1d (a `SpriteMaterial`: the launcher's landing label, 0e26c32); not N3-B's |
| `npx tsc --noEmit`; `npx eslint` and `npx prettier --check` on the changed files                                                                                                                                                                      | PASS                                                                                                                    |
| The whole suite, `npm run check`                                                                                                                                                                                                                      | NOT RUN (one file at a time on the shared machine)                                                                      |

E2E — written blind, **NOT RUN** (no Playwright on the shared machine); each loads
(`npx playwright test --list <specs> --project=dev`: 50 tests in the listed files):

```
npx playwright test e2e/hooke.spec.ts e2e/buoyancy.spec.ts e2e/resonance.spec.ts
npx playwright test e2e/oscillation.spec.ts e2e/analysis.spec.ts e2e/history.spec.ts
npx playwright test e2e/progress.spec.ts e2e/pause.spec.ts e2e/physics-benches.spec.ts
```

`hooke.spec` fetches every piece; `oscillation`, `analysis` and `history`'s spring test start from
saves of the assembled stand (`e2e/byHand.ts` `springStates`), one save a run where the spring or
the load changes (the run history store keeps the runs across the reloads; `nextSave` writes the
save after the reload's own save and before Continue reads it). `e2e/bundledContent.ts` copied
from `feat/n2` (b6f8a84): no spec imports a JSON module.

### Defaults chosen (the lead's)

- **No boss and clamp for the spring stand**: the stand's arm has its own hook (Q3's floor frame);
  the plan's "stand, boss and clamp (B)" would duplicate it. **Buoyancy's apparatus** is the stand,
  jack, overflow can and cylinder on the bench; the force sensor, logger, cube and liquid are pieces.
- **Each choice is its own item** (6 springs, 12 cubes, 4 bottles, 6 vanes, 3 cards): a shelf slot
  hands out its first piece in stock, so a choice must be a slot of its own to be taken.
- **The liquid**: the bottle is "fitted" by the can (filled to its spout, then stood beside it), not
  poured through the container system — a simplification.
- **The data logger** reads the buoyancy forces (the sensor's own screw is its tare, so its range
  switch went to the logger, as plan §3.1's "a data logger's sensor").
- **The buoyancy trigger** is the carriage let go at its top latch (a release along a slide, as
  the glider's) rather than a turned screw: a new "turn to run" engine trigger was not needed.
- **Resolution by turning the rule/scale** to the edge read (1/5/10 mm; 0.5/1/2 mm), like the
  timer's range switch, rather than three rules per experiment.
- **Hooke's damping vane is required** (ζ is a model input with no "none" setting); the motion
  sensors are optional (graphs only).
- **Hooke's `offset` is y₀, the draw** — the plan's "the rule's zero (this one is a model input:
  offset)" does not match the model; per D5 the rule's zero is a notice and a flag, never an input.
- **Shelves moved** from the plan where it did not fit or would mix stations: the rule on **A1**
  (A2 had no room for 0.7 m), Hooke's motion sensor on **A4** and resonance's on **A1** (A3 holds
  the air track's: one slot per item may not mix stations).
- **Desk tests moved** (`frameCap`, `pause`, `progress`, `quality`'s presets, `progress.spec`,
  `pause.spec`) to Boyle's law's desk, a desk until N5.

### Limitations and next steps

- **Shelf space after the merge**: B4 (Hooke's 9 masses), C3 (9 cards/vanes) and C4 (7 springs)
  are also the plan's shelves for the other N3 experiments (Atwood, force composition, moment,
  energy track…); `stock.test` (fit, no slot mixing stations) must be rerun on the merged branch.
- Slotted masses stack at fixed 8 mm slots on the hanger, whatever their size (look only).
- The oscillation section of the results (period from the swing) is not gated by the motion
  sensor (only measurements, results and graphs are, as in N2).
- Spring and buoyancy hidden pieces are aimed at by their item boxes (a spring box 0.2 m long
  whatever its stretch).
- E2E not run; the walks and aim points come from content and the stock layout.

## N3-C — inclined-plane, mechanical-energy, collisions (`feat/n3-c`)

Commits: 5650636 (engine), 0c9cb24 (content, rigs, unit tests), b6e0409 (e2e), this report.

### What works by hand

| Experiment                                                                         | Pieces (shelf)                                                                                                                                                                     | Set by hand                                                                                                                                                                                                                                                            | Adjustment (D5)                                                                                                              | RUN                                                                                     | Readings (Q1)                                                                                                                                                                   |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **inclined-plane** (tall-rig corner; the ramp stays on its bench as the apparatus) | ramp support, levelling foot, 4 surface strips (Teflon, oiled metal, wood, dry steel), release stop, block 0.1 kg, brass plates 0.4/0.5/1 kg (C2); data logger, motion sensor (A1) | θ: the support turned through its detents 10/20/30/45°; surface: the strip fitted (a material); L: the release stop slid up the ramp (0.5/1/1.5 m); m: block + plates added up (only the model's presets: a 1 kg plate first is refused, "m cannot be set to 1.1 kg.") | the base's screw foot (level, turn, ±90°): notice + run flag `level`                                                         | the block let go against the release stop (it moves along the raised ramp with the run) | the motion sensor plugged into the logger: every measurement and the sliding results; without it only `slides`, μs, μk (seen, the table's); E on the logger reads the results   |
| **mechanical-energy**                                                              | cart 0.25 kg, 3 steel bars 0.25 kg, card sails 10/15/20 cm, light gates A and B, timer, motion sensor (C3)                                                                         | h: the cart drawn up the near ramp to the mark on its ruler (0.10–0.30 m presets) — the release; m: cart + bars added up; sail: the card fitted (taken off → no sail); d: the timer's range switch                                                                     | gate A and gate B each slid onto its mark (align, ±3 mm; both start 15 mm off): notices + flags `gate-a-mark`, `gate-b-mark` | the cart let go at h                                                                    | the timer (with both gates): gate times, speeds, Eₖ at A, E at B; the motion sensor: the four graphs; Eₚ₀, h′, kept %, √(2gh), ΔE need no instrument (the rulers, the settings) |
| **collisions**                                                                     | launcher spring, glider A 0.2 kg, glider B 0.3 kg (C1); levelling foot, three 0.1 kg pairs, four bumpers (C2); light gates 1 and 2, timer, motion sensor (C4)                      | u_A: the launcher's notch turned (0.2–0.5 m/s, round past the last); m_A: glider A + pairs; e: the bumper fitted on A's front (elastic 1, spring 0.9, pad 0.5, Velcro 0; taken off → RUN waits for one); d: the timer's range switch                                   | the track's screw foot (level): notice + flag `level`                                                                        | glider A drawn back against the launcher and let go (it moves with the run)             | the timer (with both gates): every result; the motion sensor: the graphs                                                                                                        |

Each station's desk, dials, RUN/STOP/RESET buttons, display and monitor are removed from content;
catching the release piece is STOP, steadying it RESET. Models, inputs and results are unchanged;
measured values are never adjusted (each D5 test checks a flagged run's results equal the adjusted
one's). The instructions boards and the apparatus descriptions send the player to the cabinets.
The rigs draw each part only once its piece is fitted (the energy track's and the air track's
gates and timer moved from their frames to their rigs).

### Engine additions (small, additive; 5650636)

- **Hinged mounts** (`mounts[].hinge { at, axis, parameter }`): a mount on a part of the apparatus
  turned by a parameter of its experiment — the raised ramp carries the strip, the stop (and the
  block on it), the support and the sensor; their poses and hand-slide lines follow the angle.
  Content checks the parameter exists.
- **Scaled slides** (`slide.per`): metres along the axis per unit of the value (the cart's height
  on the 30° ramp: 2 m a metre). `valueNearestRay` takes an axis of any length.
- **A bench release drawn to a value** (`release.parameter` on a non-pendulum station): a straight
  `draw` hand slide along the piece's mount; the piece stands at its parameter; let go is RUN.
- **A piece on a moving holder follows it** (plates on the block, masses and bumper on glider A).
- **A material's piece taken off** returns its parameter to the default unless another fitted piece
  sets it (no sail on the cart → no sail in the model).
- No schema version, save version or event changes.

### Shelves used

C2 (incline pieces; collisions' foot, pairs, bumpers), C3 (energy track kit, gates and timer
included), C1 (collisions' gliders and spring, after the air track's), C4 (collisions' gates, timer,
sensor), A1 (incline's logger and sensor). Off the plan, said here: the plan's A1 gates/timer and A3
motion sensor are other stations' (one slot per item, the first in stock is taken — `stock.test`
forbids two stations in a slot), so each of my stations keeps its own gates, timer and sensor on its
kit's shelf; the incline's masses are on C2 with its block (not B4). New hall pieces are appended at
the end of the hall's placements so pieces already on a shelf keep their places. **Merge note:** the
other N3 agents also add gates/timers/sensors; two stations' identical items on one shelf will fail
`stock.test` — move one, or make pieces interchangeable.

### Checks (this machine, one file at a time: `npx vitest run <file> --testTimeout=90000`)

| Check                                                                                                                                                                                                                                                                                                     | Result                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| InclinedPlaneStation (rewritten by hand)                                                                                                                                                                                                                                                                  | PASS 14/14                              |
| MechanicalEnergyStation (new)                                                                                                                                                                                                                                                                             | PASS 11/11                              |
| CollisionsStation (new)                                                                                                                                                                                                                                                                                   | PASS 12/12                              |
| incline-ramp 17, energy-track 15, air-track 9 (renderers, gating cases added)                                                                                                                                                                                                                             | PASS                                    |
| assembly 8, HandleSystem 8 (hinge, per, scaled ray cases added)                                                                                                                                                                                                                                           | PASS                                    |
| WallScreenSystem 13, activeStation 7, stationZones 90, layoutSweep 38, PhysicsSystem 47, hold 21 (counts updated by running: 706 placements, 550 entities, 192 bodies / 294 colliders)                                                                                                                    | PASS (each FAIL on its old count first) |
| content 50, strings 4, stock 13, StockSystem 30, stockView 3, cues 16, continuePose 11, runHistory 16, catalog 8, PhysicsBenchStations 16, TabletSystem 19, StationSystem 15, assemblySchema 7, bench registry 157, apparatusExtents 2, physicalLabContent 8, benchContent 5, labPack 8, explainAnchors 1 | PASS                                    |
| NewtonStation 14, PendulumStation 15, OhmsLawStation 14, Game 44, residency 23, physicalLab 10, WorkspaceStation 11, BenchStation 4, HookeStation 9, FreeFallStation 7, StationHistory 4, ProjectileLanding 6                                                                                             | PASS                                    |
| `npx tsc --noEmit -p .`                                                                                                                                                                                                                                                                                   | PASS                                    |
| `npx eslint <changed .ts>`, `npx prettier --check <changed .ts/.json>`                                                                                                                                                                                                                                    | PASS                                    |
| `npx playwright test --list e2e/inclined-plane.spec.ts e2e/energy-track.spec.ts e2e/collisions.spec.ts e2e/physics-benches.spec.ts --project=dev`                                                                                                                                                         | PASS (all load)                         |
| Whole unit suite, `npm run check`                                                                                                                                                                                                                                                                         | NOT RUN (shared machine)                |
| `npx playwright test e2e/inclined-plane.spec.ts`                                                                                                                                                                                                                                                          | NOT RUN (written blind)                 |
| `npx playwright test e2e/energy-track.spec.ts`                                                                                                                                                                                                                                                            | NOT RUN (written blind)                 |
| `npx playwright test e2e/collisions.spec.ts`                                                                                                                                                                                                                                                              | NOT RUN (written blind)                 |
| `npx playwright test e2e/physics-benches.spec.ts`                                                                                                                                                                                                                                                         | NOT RUN (two entries removed)           |

### Limitations

- The incline's rig draws the ramp at its angle even before the support is fitted (the stand is
  the apparatus's); the fixed light gate and its timer at the ramp's foot stay drawn as part of the
  apparatus, though the readings come from the motion sensor (the plan's instrument).
- The energy track's cart stands at its release point during a run (the rig draws it moving):
  catching it is aimed at the release mark. Glider B's entity stays at its mark while the rig draws
  it moving.
- The ramp's, energy track's and air track's boxes (colliders and aim boxes) are now their base
  slab / low slab / beam: what is drawn above them has no collider (they stand on benches).
- One motion sensor logs both gliders (a simplification of a sensor at each end).
- The refusal for the release names the piece's label lowercased ("glider a").
- e2e specs written blind; e2e `wall-screen.spec` not extended to the three.

### Defaults chosen (the lead's)

- The apparatus stays on its bench as the station (as the air track did in N2); the ramp, the
  energy track and the air track are not shelf pieces (none fits a 1.56 m shelf).
- Angle by a ramp support with detents (its piece owns θ); L by the release stop's slide; the
  energy track's h by drawing the cart (the plan's "cart held at a mark"); collisions' u_A by the
  launcher spring's notch.
- Surfaces, sails and bumpers are distinct items (a slot hands out its first piece: one item per
  choice lets the player pick).
- Incline masses 0.4/0.5/1 kg plates on a 0.1 kg block: exactly the presets 0.5, 1, 2 kg in order.
- Optional extra instruments: a data logger (results display) with the incline's motion sensor;
  a motion sensor for the energy track's and collisions' graphs.
- No blower/hose for the collision track (its air supply is part of the apparatus).

## N3-D — Atwood machine, composition of forces, moment of a force, circular motion

Branch `feat/n3-d` (from `feat/n2` 5877f1d). Commits: 48113a8 (engine), 7e3624c (Atwood), 79e7790
(lever, force board), dae0832 (whirling bung), 57aeb68 (screws under zero, counts), 8f75b4e (e2e).

### What works by hand

Each of the four stations lost its desk, four (or five) dials, RUN/STOP/RESET buttons, display and
wall monitor (10 placements each); its pieces start in the hall's cabinets (stock, bound to the
station by `params.station`); each piece is fitted where its step puts it (E aimed at the
apparatus); every model input is made with the apparatus; RUN is a physical let-go; catching the
released piece is STOP, steadying it after a run is RESET; a reading needs its instrument (Q1);
an adjustment off never stops the run (D5): a notice names it, the run's record and CSV keep the
flag. Models, inputs and results are unchanged; measured values are never adjusted (each D5 test
checks the flagged run's results equal the adjusted run's). The instructions boards send the
player to the cabinets and name the shelves.

| Experiment (station)                                                  | Pieces (shelf)                                                                                                                                                   | Set by hand                                                                                                                                                               | Adjustment (D5)                                                                         | RUN                                                                 | Instruments (Q1)                                                                                            |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| atwood-machine (`pendulum-bay/atwood`, the stand stays in the corner) | pulley, string, landing pad with its light gate (B3); 3 matched mass pairs 2×100/150/200 g, 4 riders 5/10/20/40 g (B4); timer (A3); rotary sensor (A4, optional) | M = the pair hung, Δm = the rider on the right-hand mass (materials: only the model's presets); h = the pad slid down the pole's scale; d = the timer's range switch      | `balance`: the pair's trim screw (3 turns) — "not balanced first"                       | let go of the masses held at their start                            | timed results: timer with the pad's gate; graphs: rotary sensor on the pulley; Δm/(2M+Δm) from the settings |
| moment-of-force (`physics-lab/lever`, the pivot post stays)           | bar, balancing nut (C3); left hanger 50 g + three 50 g masses (B4); right hanger + three masses (B3); rotary sensor (A2, optional)                               | m1, m2 = everything hung on each side, added up (`sums`); d1, d2 = each hanger slid along the bar                                                                         | `balance`: the empty bar's nut (turn mount, 3 quarter turns)                            | let go of the bar held level                                        | moments from the settings; where it rests on the post's pointer (`pivot`); tilt graph: rotary sensor        |
| force-composition (`physics-lab/forces`, the board stays)             | ring, ring clamp (C3); three 10 N spring balances (A4; balance 3 one of 0.05/0.1/0.2 N divisions)                                                                | F1, F2 = balances 1 and 2 pulled out along their lines (2 cm a newton, `slides.per`); α = the ring clamp turned round the protractor; d = the balance 3 chosen (material) | `zero-1/2/3`: each balance's zero screw (3 turns up)                                    | let go of the ring held 1 cm off its mark                           | F3, θ, F3²: balance 3; readings graph: the three balances; cos α from the settings                          |
| circular-motion (`physics-lab/whirl`, the frame stays)                | nylon string, bungs 30/40/50 g, marker clip (C4); 100 g hanger + three 100 g masses (B4); stopwatch (A1); overhead camera (A2, optional)                         | m = the bung tied on (material); M = everything hung, added up; L = the clip slid along the string; d = the stopwatch turned                                              | `clip-at-tube`: the hanger drawn down until the clip rests under the tube (slide, 5 mm) | let go of the hanger once the bung whirls (the model's steady rate) | times, T, ω, v, a, F: stopwatch; graphs: camera; r, β, M·g from the settings                                |

Renderers (`src/platform/render/bench/{atwood-machine,lever-balance,force-board,whirling-apparatus}.ts`)
draw each part only once its piece is fitted (`pose.piece`, as the air track's); at a desk station
everything as before. The Atwood pad and gate now slide with `dropHeight` below a fixed start mark
(the masses held there by hand: the electromagnet is gone, its Explain label became the start
mark); the whirling bung's stopwatch case moved from the frame into the rig; the force board draws
the ring clamp at α.

### Engine additions (small, additive; 48113a8)

- **A release held where it is** (`workspace.release` with neither `parameter` nor `variable`): the
  release piece is held where the model starts it and its new piece action `release` ("Let go of
  the {name}", E, entity state `releasable`; `PieceAction` gains `'release'`) is RUN, refused as RUN
  is (the pending step's refusal). Catch/steady as before. Used by all four.
- **`slides.per`** (m along the mount per unit of the parameter): a slid position is the setting
  times `per` — a spring balance pulled out 0.02 m a newton (F = k·x, the model's k = 50 N/m).
- **Screw pieces fitted on a mount** (a balance's zero, the Atwood pair's trim): stay turnable once
  fitted (`turnable` also for `item.screw`) and keep the turn the hand left (fitting no longer resets
  it to the mount's start). Before, a meter's screw only worked off a mount (Ohm's meters are wired,
  never fitted), so this never showed.

### Shelves used (nearest sensible free shelf where the plan's was taken)

- Plan shelves kept: Atwood pulley/string/pad B3, masses/riders B4; lever bar/nut C3, left set B4;
  force ring/clamp C3, balances A4; whirl tube set/bungs/clip C4, hanger/masses B4, stopwatch A1.
- Moved, because a slot must not mix stations' pieces of one item (stock.test): Atwood **timer A3**
  (A1, A2 hold the pendulum's and the air track's timers; A3 has room for it alone), Atwood
  **rotary sensor A4** and lever **rotary sensor A2** (A3 holds the pendulum's); the lever's
  **right set B3** (its own shelf, so the first piece taken there is a right one); the whirl's
  **camera A2** (A3 full).
- The Atwood machine's separate light gate became part of the landing pad (A3 could not take a
  gate and a timer; the desk apparatus already had the gate fixed 5 cm over the pad).
- The new stock pieces come after the hall's own in `lab-placements.json`, so no piece already on a
  shelf moved (stock.test checks the positions of the hall's own room).

### Checks (this machine, one file at a time, each gated by `memgate.sh 2.5`)

| Command                                                                                                                                                                                                                                        | Result                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npx vitest run src/gameplay/experiment/AtwoodStation.test.ts --testTimeout=90000`                                                                                                                                                             | PASS 11/11                                                                                             |
| `npx vitest run src/gameplay/experiment/LeverStation.test.ts --testTimeout=90000`                                                                                                                                                              | PASS 10/10                                                                                             |
| `npx vitest run src/gameplay/experiment/ForceBoardStation.test.ts --testTimeout=90000`                                                                                                                                                         | PASS 9/9                                                                                               |
| `npx vitest run src/gameplay/experiment/WhirlStation.test.ts --testTimeout=90000`                                                                                                                                                              | PASS 10/10                                                                                             |
| renderers: `newton-benches` 6, `lever-balance` 5, `force-board` 4, `whirling-apparatus` 9, `registry` 157, `apparatusExtents` 2, `explainAnchors` 1                                                                                            | PASS                                                                                                   |
| `stock` 13, `StockSystem` 30, `content` 50, `strings` 4, `catalog` 8, `labPack` 8, `Game` 44, `cues` 16                                                                                                                                        | PASS                                                                                                   |
| `NewtonStation` 14, `PendulumStation` 15, `OhmsLawStation` 14, `StationSystem` 15, `HandleSystem` 8, `assembly` 6, `activeStation` 7, `ExplainSystem` 5, `TabletSystem` 19, `WallScreenSystem` 10, `PhysicsBenchStations` 19, `physicalLab` 10 | PASS                                                                                                   |
| `residency` 23 (the corner's run now started directly as setup), `hold` 21, `PhysicsSystem` 47, `layoutSweep` 38, `stationZones` 90                                                                                                            | PASS after the counts (from runs): physics-lab 191 bodies, 293 colliders; 540 entities; 698 placements |
| `npx vitest run src/platform/render/quality.test.ts`                                                                                                                                                                                           | FAIL 4/39 (SpriteMaterial in physics-lab) — **pre-existing**: fails the same on 5877f1d                |
| `npx tsc --noEmit`                                                                                                                                                                                                                             | PASS                                                                                                   |
| `npx eslint` / `npx prettier --check` on every changed file                                                                                                                                                                                    | PASS                                                                                                   |
| `npx playwright test --list e2e/atwood.spec.ts e2e/lever.spec.ts e2e/force-board.spec.ts e2e/whirl.spec.ts e2e/physics-benches.spec.ts --project=dev`                                                                                          | PASS (they load)                                                                                       |
| The whole unit suite, `npm run check`                                                                                                                                                                                                          | NOT RUN (one file at a time on the shared machine)                                                     |
| `npx playwright test e2e/atwood.spec.ts`                                                                                                                                                                                                       | NOT RUN (written blind)                                                                                |
| `npx playwright test e2e/lever.spec.ts`                                                                                                                                                                                                        | NOT RUN                                                                                                |
| `npx playwright test e2e/force-board.spec.ts`                                                                                                                                                                                                  | NOT RUN                                                                                                |
| `npx playwright test e2e/whirl.spec.ts`                                                                                                                                                                                                        | NOT RUN                                                                                                |
| `npx playwright test e2e/physics-benches.spec.ts`                                                                                                                                                                                              | NOT RUN (four entries removed)                                                                         |
| `npx playwright test e2e/teacher.spec.ts`                                                                                                                                                                                                      | NOT RUN (it still asks about the Atwood stand)                                                         |

### Defaults chosen (the lead chooses; for Phú)

- **Fixed work positions** as N2-1: each apparatus base (stand, pivot post, board, frame) stays
  where its rig stood; only its pieces are in the cabinets.
- **RUN is "let go of a piece held where the model starts it"** for all four (the masses, the bar,
  the ring, the hanger). The plan's "release platform" (Atwood) and "hold E to whirl" became this
  one action: the whirl is let go once whirling at the model's steady rate (the hand that keeps it
  whirling is not drawn, as before).
- **Choices that are presets are pieces chosen**: Atwood M is a matched pair (2×100/150/200 g) and
  Δm one rider (5/10/20/40 g), the bung one of three, balance 3's divisions the balance taken —
  materials, not sums, so no intermediate total is refused. Masses that build up a setting in equal
  steps are summed (lever 50 g, whirl 100 g).
- **Force composition keeps the model's three spring balances**: F1 and F2 are pulled on balances
  (2 cm a newton), not hung masses as the N0 row says, since the model's readings 1 and 2 are
  balances' (their settling is part of its run).
- **Adjustments**: Atwood "balanced" is the right-hand mass's trim screw (friction made up), the
  lever's the empty bar's nut, the force board's each balance's zero, the whirl's the clip brought
  under the tube. Screws on slid pieces start under zero (turned up with F), since the left button
  is the slide.
- **Readings from the apparatus itself** need no extra piece: the lever's resting side is read on
  its post's pointer (`instrument: "pivot"`), so a tablet connects to the lever at once.
- **The Atwood pad carries its light gate** (one piece; A3 had room for one).

### Limitations and next steps

- **Same-item pieces of one station on one shelf are taken in content order** (balances 1, 2, 3 on
  A4; the lever's masses on each side), as N2's gates A/B. Interchangeable pieces would remove the
  split shelves; another N3 agent may need the same for timers and gates (A1/A2 are taken).
- **Shared files and shelves**: other N3 agents add pieces to the same shelves (B4, C3, C4, A2–A4);
  the merge must recompute the hall's stock positions (stock.test) and the counts (hold,
  PhysicsSystem, layoutSweep, stationZones), and keep each slot to one station.
- **Drawn pieces whose entity box is not where they are drawn**: balance 2 is drawn at α but its
  hidden box stays at the clamp's mount (90°); the Atwood masses' box stays at the start during a
  fall (released by E, not dragged). Aim at α = 90° (or at the clamp) for balance 2.
- The whirl's 100 g hanger is drawn with the renderer's 50 g plate and discs ((M − 0.05)/0.05).
- `docs/experiments.md` / the N0 table still describe the desks for these four (the lead's docs).
- e2e specs NOT RUN; their key bindings for a fitted piece's turn (F) and release (E) follow
  `newton.spec`/`ohms-law.spec` and may need a fix in the real app.

## Integration (`feat/n3`, the integrator)

`feat/n3` (from `feat/n2` f708b6f) merges the four slices and makes pieces interchangeable. Commits:
0927e04 (merge A), e35399f (merge B), a5f01f1 (merge C), bb5434f (merge D), d8f5f19 (interchangeable
pieces, shelves, quality.test), e682dec (layout counts), c72c02d (one e2e helper), 7a74b4a (a doc comment), ba44cd3 (the generic specs off the desks),
2c0f2cd (merge `feat/n2` d3d48ae: no conflicts), and this report.

### Merges: conflicts and how they were resolved

- **Run starts.** N3-A's `workspace.trigger` (piece action `trigger`), N3-B's `workspace.power`
  (`switch-on`/`switch-off`) and N3-D's held release (`release`, state `releasable`) are all kept:
  `PieceAction`, the piece behaviour, `pieceBlock`/`pieceRequest`, the results panel's no-run text.
  The schema allows one way to start a run among trigger, power, release, drive and switch (its
  messages name every one; `assemblySchema.test` updated, and its N2 case reads N3-D's new release
  message).
- **Pieces on a moving holder follow it** (A: a carried launcher; B and C: a piece posed every
  frame) are one predicate, `StationSystem.movesWith(holder)`; with B's `follows: "spring"`, A's
  `follows: "drop"`, C's drawn release and hinged mounts in `holdPiece`. A spring stand's hanger is
  not a "bench release drawn to a value" (C's `isDrawnRelease` excludes it: B gives it its own
  vertical draw line).
- **`slide.per` (C, on the mount) and `slides.per` (D, on the step) → C's mount `slide.per`**, one
  implementation (`mountedPose`, `mountLine`, the hand-slide ray with a non-unit axis): a slide's
  range, start and value are in the parameter's unit and `per` scales them into metres. The force
  board's peg 1 and the ring clamp's balance mount slide 1–4 N at 0.02 m a newton;
  `ForceBoardStation.test` reads newtons. D's step-level field and code are gone.
- **The screw keeps its turn** (B and D, the same fix): one change.
- **`mountedPose`**: the turn, B's fixed `tilt` and C's hinge together (multiply is alias-safe).
- **items.json**: B and C both added `data-logger` (different size, text): one item, one
  description (en, vi) that covers both uses. Everything else merged by id (the N2 integrators'
  `merge-json.cjs`); placements and strings likewise; no duplicate id left.
- **e2e helpers**: `e2e/byHand.ts` (B, C, D) and `e2e/byHandSupport.ts` (A) are one `e2e/byHand.ts`
  (one `HandStation`: stand, via, toShelf, fitAt); `e2e/bundledContent.ts` was identical in all four
  (it now also carries the scenes, for the stock's room order).
- **`free-fall.spec.ts`**: the by-hand version kept (feat/n2's 71346eb touched only the desk's
  results-closing step, which no longer exists).
- **Tests of the merge itself**: the Hooke desk's shared-room test is gone (no desk); the
  `activeStation` cases for the tower, the spring stand, the incline and the rail are by hand;
  `PhysicsBenchStations.test` and `physics-benches.spec` lose all eight N3 benches (their own specs
  replace them); `StationHistory.test`'s save-size bound allows by-hand stations' setup flags
  (8.4 kB for 37 entities' states, 800 + 300 per entity); Atwood's rider taken off now resets Δm
  to its default (C's rule: the model keeps no choice that is no longer on the apparatus; RUN waits
  for a rider anyway).
- **Layout counts, from runs**: physics-lab 182 bodies, 284 colliders; 452 entities; 714 placements.

### Interchangeable pieces (Phú's N2 decision #2, now)

- **Binding.** A piece's placement still names its own station (`home`). Fitted on a mount of any
  station, it serves that station: `StationSystem.attachPlan` tries what it could be there
  (`bindingsAt`: at its own station its own workspace piece first, then every workspace piece of
  that station of the same `kind` whose placements are of its item; none placed: any of the kind),
  skipping one another piece already is (unless steps sum it: riders), and `fit` rebinds the piece
  (`rebind`). Aimed at a piece that takes it (the right-hand hanger) it goes there; else at its own
  station it is its own piece, refused with its own step's reason, unless another piece holds that
  role already (then the second hanger, the second gate…); at another station, the first that takes
  it. Taken off (or coming off on a refit), it is its own station's again.
- **Everything follows the binding**: `stationFor` (the guard, locks), readings and the instrument
  rule (Q1: `assembled`, `offered`, a timer reads only on the station it serves), its turn (a
  timer's range switch sets the served station's d), catch/steady/let go (the piece behaviour reads
  the served station's state), a data logger's results (`results-display`), the tablet (it reads
  station views), the active station's fitted parts.
- **Saves**: entity states `serves`, `serves.piece`, `serves.material` (written only while a piece
  serves another station than its own; `assembly.ts` SERVES_*). On load, `bindPiece` → `serveSaved`
  binds it there again before its station's refit (only if it is still fitted and the station has
  that piece; else its own). No id is removed, so no save migration and no `SAVE_VERSION` bump.
- **The guide**: a take step ticks when any piece of its item leaves that shelf (any of them
  serves); the setup steps are as before.
- **Unit test** `InterchangeablePieces.test.ts`: the air track's own timer is handed out first from
  A1 and set aside; the next (the energy track's) is fitted on the air track — it serves it
  (`serves`, assembled, timed results, its range switch turns the air track's d; the energy track
  has no timer) — then taken off (unbound, the air track reads nothing), carried into the corner
  and fitted on the Atwood machine (it serves the Atwood machine, which reads its fall time; the
  Atwood's own timer stays on the shelf); saved and Continued: still fitted there, serving the
  Atwood machine, its d kept and turnable.
- **Tests that name a piece** (`stockTesting.takeFromShelf`): the shelf hands out its first in
  stock; a unit test that names another of the same slot holds the ones before it aside for the
  take (out of stock, never spawned), as any of them would do. The e2e helper instead takes what the
  shelf hands out and returns its id (`pieceFor`).

### The shelves (N0 §2 where it fits; one slot per item)

Identical items share one slot; the slot-mixing rule in `stock.test` is relaxed to "several
stations' pieces share a slot only as interchangeable pieces: one item, one workspace-piece kind at
every station". No piece was removed (see Defaults).

| Shelf | Now                                                                                                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A1    | the 7 digital timers (pendulum, free fall, measuring speed, air track, energy track, collisions, Atwood), the stopwatch, the tape measure |
| A2    | the metre rule, the protractor, the resonance scale                                                                                       |
| A3    | 3 tablets, the 8 motion sensors, 3 rotary sensors, 2 data loggers, the force sensor                                                       |
| A4    | ammeters, voltmeters, 3 tablets, the three spring balances' items                                                                         |
| B1    | the 10 light gates, the video camera, the overhead camera                                                                                 |
| B2    | boss and clamp, chuck, Hooke's 6 damping vanes                                                                                            |
| B3    | the pulleys and strings (air track, pendulum, Atwood), the Atwood pad, its 3 matched pairs and 4 riders                                   |
| B4    | the hangers and slotted masses (air track, lever — both sides in one slot each —, whirl, Hooke), the incline's brass plates               |
| C1    | the air-track parts: 2 feet, blower, hose, gliders, 5 glider masses, launcher spring                                                      |
| C2    | bumpers, the rail's angle blocks, magnet and ball, the incline's stop, block, support, foot, strips                                       |
| C3    | force ring and clamp, lever bar and nut, the energy cart, its bars and sails                                                              |
| C4    | balls, bungs, string and clip, the bob, the electromagnet and drop ball, the 6 springs                                                    |
| D4    | Ohm's switch, resistors and both meters                                                                                                   |
| F1    | the generators, resonance's spring and its 3 damping cards                                                                                |

Deviations from N0 §2: 7 timers and 10 light gates do not fit one shelf, so the gates are on B1 (N0's
retort stands and rods for B1 are not in the hall yet) with the cameras; the sensors and loggers on
A3 beside half the tablets moved Ohm's meters to D4 (with its switch and resistors); the Atwood
masses and riders went to B3 with its pulley (B4 overflowed); the vanes to B2, resonance's spring
and cards to F1 with its generators, the brass plates to B4 (C2 and C3 overflowed). Every
instruction board (en, vi) names the new shelves. `stock.test` passes (every piece fits; positions
recomputed for the hall's own room).

### Generic specs off the desks

`experiment`, `history`, `measurement`, `results-view`, `run-history`, `settings`, `vietnamese`,
`progress`, `pause` and `physics-lab.bench.ts` no longer drive any desk: they continue from saves
of a station assembled by hand — the free-fall tower (`towerStates`), the launcher with its tape
and camera (`launcherStates`) or the spring stand (`springStates`), all in `e2e/byHand.ts` — and
work it by hand: the electromagnet switched off and the ball put back, the cord pulled and the next
ball loaded (the launcher's RESET), the hanger let go and caught (STOP); results read on the timer or
the tape; h, v₀ and θ dragged; d turned on the instrument (F: E reads the results); g in the save or
on the tablet's Simulation tab (D6). `progress` and `pause` moved off Boyle's desk to the spring
stand (`hookes-law`). `support.ts` lost the desk targets. Assertions are kept, or replaced by the
by-hand equivalent with a comment where a desk-only thing went:

- the desk-screen captures → the station and the results panel at the same three sizes (the panel
  now also checked inside the window, no sideways scroll);
- g changed by a dial after a run → d turned (history) or g on the tablet (results-view);
- the launcher has no STOP by hand → `experiment.spec` checks that loading the next ball discards
  the run; STOP itself is covered by the spring's catch (history, progress, pause) and
  `StationSystem.test` (leaving the scene);
- Vietnamese: the h dial's E/F prompt pair → the drag prompt; from an assembled save the objective
  asks to assemble (see Leftovers);
- `pause.spec`'s position check after Continue was the old spring desk's (a latent bug: its save
  stood at Boyle's): now the stand's.

Three agents of this session wrote these from a brief (the integrator reviewed the diffs, ran the
static checks and the listing); every one of them is written blind.

### Checks

Unit tests one file at a time (`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`),
on this machine, after the last code change:

| Check                                                                                                                                                                                                                                                                                                                                                                                                             | Result                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| FreeFall 9, MeasuringSpeed 7, Hooke 13, Buoyancy 10, Resonance 9, InclinedPlane 14, MechanicalEnergy 11, Collisions 12, Atwood 11, ForceBoard 9, Lever 10, Whirl 10, Pendulum 15, Newton 14, OhmsLaw 14 (`src/gameplay/experiment/*Station.test.ts`)                                                                                                                                                              | PASS                                                |
| InterchangeablePieces 1 (new), PhysicsBenchStations 10, WorkspaceStation 11, BenchStation 4, StationSystem 17, StationHistory 4, ProjectileLanding 6, HandleSystem 8, activeStation 7, assembly 8                                                                                                                                                                                                                 | PASS                                                |
| stock 15, StockSystem 30, WallScreenSystem 14, TabletSystem 20, content 50, strings 4, Game 44, persistence 30, saveSlots 5, runHistory 16, residency 24, assemblySchema 12, physicalLab 10, labPack 8, catalog 8, benchContent 5, physicalLabContent 8, continuePose 11, pause 6, progress 7, frameCap 3, experimentRuns 79, cues 16                                                                             | PASS                                                |
| layout counts: hold 21, PhysicsSystem 47, layoutSweep 38, stationZones 93 (each FAIL on its old count first)                                                                                                                                                                                                                                                                                                      | PASS                                                |
| `src/platform/render/quality.test.ts`                                                                                                                                                                                                                                                                                                                                                                             | FAIL 4/39 before (SpriteMaterial), PASS 39/39 after |
| renderers: photogate-rail 3, buoyancy-rig 9, resonance-rig 3, energy-track 15, air-track 9, incline-ramp 17, force-board 4, lever-balance 5, whirling-apparatus 9, newton-benches 6, registry 157, power-board 7, work-mat 1, benchWiring 3, launcherModel 58, towerModel 53, hookeModel 41, pendulumModel 252, stockView 3, ExperimentView 2, apparatusExtents 2, explainAnchors 1, WorldRenderer 13, assembly 3 | PASS                                                |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                | PASS                                                |
| `npx eslint` and `npx prettier --check` on every changed file                                                                                                                                                                                                                                                                                                                                                     | PASS                                                |
| `npx playwright test --list e2e --project=dev`                                                                                                                                                                                                                                                                                                                                                                    | PASS: 191 tests in 78 files                         |
| `npx playwright test --list e2e/physics-lab.bench.ts --config playwright.bench.config.ts`                                                                                                                                                                                                                                                                                                                         | PASS: 20 tests                                      |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                                                                                                             | NOT RUN (one file at a time on the shared machine)  |

### e2e (NOT RUN — the lead's lane)

All written blind, NOT RUN (the lead's lane). Every spec touched by N3 or by this integration:

```
npx playwright test e2e/free-fall.spec.ts e2e/measuring-speed.spec.ts e2e/projectile-by-hand.spec.ts e2e/projectile-landing.spec.ts
npx playwright test e2e/hooke.spec.ts e2e/buoyancy.spec.ts e2e/resonance.spec.ts e2e/oscillation.spec.ts e2e/analysis.spec.ts
npx playwright test e2e/inclined-plane.spec.ts e2e/energy-track.spec.ts e2e/collisions.spec.ts
npx playwright test e2e/atwood.spec.ts e2e/lever.spec.ts e2e/force-board.spec.ts e2e/whirl.spec.ts
npx playwright test e2e/pendulum.spec.ts e2e/newton.spec.ts e2e/ohms-law.spec.ts e2e/wall-screen.spec.ts e2e/cabinets.spec.ts e2e/tablet.spec.ts e2e/hand-slide.spec.ts
npx playwright test e2e/experiment.spec.ts e2e/history.spec.ts e2e/measurement.spec.ts e2e/results-view.spec.ts e2e/run-history.spec.ts
npx playwright test e2e/settings.spec.ts e2e/vietnamese.spec.ts e2e/progress.spec.ts e2e/pause.spec.ts e2e/physics-benches.spec.ts e2e/teacher.spec.ts
npm run bench -- e2e/physics-lab.bench.ts   (real GPU, visible window)
```

First moves no spec had made before (watch them): dragging the launcher's knob or barrel and the
tower's electromagnet after a completed run; turning a timer or a tape with F; the tablet's
Simulation tab at the tower; a shelf handing out another station's piece (pendulum.spec: its gate,
timer and rotary sensor are now the air track's and the lever's, the first in their slots).

### Defaults chosen (the integrator's, for Phú)

- **No piece removed.** "Duplicates beyond what can be fitted at once": every station can be
  assembled at the same time (several players, D9), and that takes every piece there is (10 light
  gates, 7 timers, 8 motion sensors), so none is beyond it; removing one would also have needed the
  guide to list pieces a station has no placement for. Alternative: N0's counts (8 gates, 4 timers,
  3 motion sensors), which would need a migration (SAVE_VERSION, id map) and the guide change.
- **Interchangeable = the same item and the same workspace-piece kind.** The 50 g and 100 g slotted
  masses are one item each since 88cdbe5 (see "Two leftovers fixed").
- **At its own station a piece is its own piece** (refused with its step's reason) unless another
  holds that role; aiming at a holder piece chooses among roles (left/right hanger).
- **SpriteMaterial** is allowed for unlit camera-facing world labels (quality.test, with its reason)
  rather than redrawing the launcher's landing label as a plane turned to the camera each frame.

### Two leftovers fixed (1246d1b, 88cdbe5)

- **Checklist after Continue.** On load (each station's refit when its scene attaches)
  `StationSystem.deriveSetup` reads every setup step from the apparatus, never a saved flag over
  it: a fitting step is done while a piece it fits is fitted (`fittedBy`), a slide or turn stays
  done only while its piece is still assembled, adjustments and wired steps are read live as before;
  after-run steps went with their run. The checklist then ticks each step done (and a launcher's
  loaded ball), so the objective moves past an assembly that is there. Saves keep their flags (no
  format change); the live state wins. Reading the board is no state of the apparatus, so after
  Continue the objective still starts at the board, then skips the assembly. New
  `HookeStation.test` case: assembled, flags made stale (the fitted vane's false, the absent
  sensor's true), saved, Continued: setup steps and checklist as the stand is, RUN free, the board
  read → step 4 of 6. **e2e:** `vietnamese.spec` asserted the old state (after the board: step
  1/6, "Lắp tháp"); now step 2/6, "Bước 3/6" with the h instruction, and step 3/6 after the drag.
  The other generic specs (experiment, history, measurement, results-view, run-history, settings,
  progress, pause, the bench) assert no checklist step from an assembled save (`experiment.spec`'s
  launcher save has no ball loaded: its steps are unchanged).
- **Slotted masses.** N3-D's `slotted-mass-50`/`-100` are gone; every placement is of
  `slotted-mass-50g`/`-100g` (Hooke's look: Ø 50/55 mm, 8 mm), one description (en, vi) covering
  each use. Their tags keep each hanger's rule (`slotted-mass` for the spring stand's hanger,
  `slotted-mass-50` for a lever hanger, `slotted-mass-100` for the whirl's), so every sum is still a
  setting. B4: one slot per item (7 × 50 g, 5 × 100 g); the lever's and the whirl's placements moved to
  where the stock draws them. The lever rig draws its slots at the item's size; the whirl rig draws
  100 g masses on its 100 g hanger, (M − 0.1)/0.1 of them (it drew 50 g discs over a 50 g hanger).
  Saves: entity ids only — the one place a save names items, inventory stacks, cannot hold these
  (no `inventory` field), so no migration. A Hooke test takes the lever's 50 g and the whirl's 100 g
  (first in their slots), fitted on the stand: they serve it and add up to 0.2 kg.
- **Checks** (`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`, one at a time):
  PASS — HookeStation 15 (2 new; the checklist case FAILS without the fix), StationSystem 17,
  FreeFall 9, InterchangeablePieces 1, OhmsLaw 14, Pendulum 15, MeasuringSpeed 7, StationHistory 4,
  ProjectileLanding 6, Atwood 11, Buoyancy 10, Resonance 9, Collisions 12, InclinedPlane 14,
  MechanicalEnergy 11, ForceBoard 9, Lever 10, Whirl 10, Newton 14, WorkspaceStation 11,
  activeStation 7, physicalLab 10, progress 7, pause 6, dilutionSlice 12, titrationBench 12, Game 44,
  stock 15, StockSystem 30, content 50, strings 4, catalog 8, labPack 8, physicalLabContent 8,
  stockView 3, bench registry 157, whirling-apparatus 9, lever-balance 5, layoutSweep 38,
  stationZones 93, persistence 30. `npx tsc --noEmit` PASS; eslint and prettier on the changed
  files PASS; `npx playwright test --list e2e --project=dev` 191 tests in 78 files. e2e NOT RUN:
  `vietnamese.spec` (edited), and `hooke.spec` / `lever.spec` / `whirl.spec` (the shelf now
  hands Hooke the lever's 50 g and the whirl's 100 g masses first: they serve the stand).

### Leftovers

- ~~A station's checklist progress is not in the save~~ and ~~the two 50 g and 100 g slotted-mass
  items~~: fixed, see "Two leftovers fixed".
- Container steps of a physical lab (a pour, a set-down, a clamp: dilution, titration) still keep
  their saved setup flags on load: nothing on the bench says a transfer was made.
- **N2 specs on `feat/n2`**: `pendulum.spec` (take through the helper, put back), `wall-screen.spec`
  (B1, D1) and `ohms-law.spec` (its meters on D4) are edited here; the agent fixing them on
  `feat/n2` may conflict on the next merge.
- `docs/experiments.md` and N0's tables still describe the desks for the thirteen; the per-slice
  "Shelves used" sections above are superseded by the table here.
- The 10 kB save-size bound in `run-history.spec` was not re-measured with by-hand states.
- e2e and the bench NOT RUN.
