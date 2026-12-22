# Phase N report (Chemistry) — the Chemistry hall, N0 and N1 (2026-12-01)

Phú's idea for the Physics Lab (`docs/phase-n-physics-hall-contract.md`, his decisions D1–D10),
applied to the Chemistry Lab: one large hall instead of a room and a practice room, the apparatus in
labelled cabinets, an O-bench with a lift-up flap in the middle, a wall screen in a corner (later),
a tablet (later), real assembly steps (later). Branch `feat/chemistry-hall` (worktree
`D:\SimLab-wt-chem`, from `main` `c7ab4ac`).

Status: N0 (paper) and N1 (the hall built with today's rigs) done on the branch, for Phú's review
and look; nothing merged. Results of every check in §5.

## 1. N0 — the plan

`docs/phase-n-chemistry-hall-plan.md` and its drawing `docs/plans/chemistry-hall.svg` (1 m = 25 px,
north up, Vietnamese labels): the hall 26 × 20 m and 5.5 m high (size proportional to the content:
the Physics hall's 23 m² per experiment for 21 experiments, plus wall space for hoods, locked
reagents and sinks; the height so its one key light reaches every corner at bench height), the
O-bench (13.6 × 8 m, 19 work positions, the flap in its east side), nine cabinets A–H and M with
their shelves (reagents locked and vented: E acids and bases, F salts and test solutions, H
halogens and NO₂ by the two fume hoods), the models and simulations row, the wall screen's corner,
the rules (a reading needs its instrument, the model's values only, D5 notices, simulations marked)
and the table of all 21 experiments (pieces and shelf, assembly and adjustment, settings by hand,
trigger, tablet readings, notice when an adjustment is off, position). No dark booth: no chemistry
experiment needs darkness. Open questions Q1–Q6 for Phú (§3 below).

## 2. N1 — the hall built

- **One room** `chemistry-lab`, x −13…13, z −16…4, 5.5 m high (`rooms.json`); the room
  `chemistry-annex` (the practice room) and the starship door between the two are gone
  (`scenes.json`, `laboratories.json`: rooms `["chemistry-lab"]`). The south wall, the hub door
  (x 0) and the spawn are where they were; the campus test shows the hall touching the hub and the
  Physics Lab's pendulum bay one wall apart, overlapping nothing.
- **Every station moved as one rigid cluster** (station, controls, desk, bench, displays, monitor,
  instructions; generated, `layout.cjs` in the agent's scratch, from the Physics lead's tooling):
  - tied to a wall, moved with it: the titration (3 m west: its monitor on the west wall, its board
    on the south wall), the reaction rate and the dilution with its reagent cabinet, monitor and
    board (5 m north), the heating curve (3 m east, 4 m south: its board on the east wall);
  - on the O-bench, worked from outside: south row (positions 15…10) pH, ions, separation,
    neutralisation, corrosion, soap; north row (positions 1, 2, 5, 6) equilibrium, galvanic cell,
    electrolysis, solubility — 3 and 4 left free in front of the dilution bench;
  - the halogens on the north wall beside the two fume hoods;
  - the six simulation tables along the south wall (the molecule-shapes and balancing tables
    turned a quarter to face north like the others; the rest moved without turning).
    Today's controls and desks are kept: everything works as before.
- **The O-bench** from today's lab benches (2 × 0.8 m) and two new pieces (`chem-bench-section`
  1.2 m, `chem-bench-corner` 0.8 m, both work surfaces), the lift-up flap drawn raised on the bench
  end at its gap (`chem-bench-flap`; lowering it is planned and its description says so).
- **Cabinets** closed (decor until N2, inspectable, their description saying "closed for now"):
  glass-fronted `chem-cabinet-glass` (A B C D M), vented and locked `chem-cabinet-vented` (F H), the
  existing corrosives (E) and flammables (G) cabinets moved; a label on the wall above each
  (`sign-chem-cabinet-a` … `-m`, English and Vietnamese). A second fume hood beside the first. The
  wall screen's corner is left free (Planned).
- **Light**: one key (3.8, reach height 0.9 m, penumbra 0.25) and six fills (3.2) under seven
  ceiling lights and housings — the scene's share of the renderer's pool with the hub (2 keys, 9
  others with the hub's: within 4 and 8); the key reaches every corner at bench height (75° cone).
- **Dropped** (decor): the east island and its four stools, the door between the rooms.
- **Floor paths**: `navGrid.ts`'s leg check now walks every cell a leg crosses (it sampled every
  half cell and could step over a blocked corner: in the hall the way to the reagent cabinet clipped
  the soap station's desk). The guided tasks (six, all chemistry) name the same objects; their
  texts stay true (the boards are still on the east, back and south walls).

### Ids and the save (v14)

- Every `chemistry-lab/<id>` keeps its id; every `chemistry-annex/<id>` becomes
  `chemistry-lab/<id>` (no placement id is shared by the two rooms); dropped: the annex door's
  frame and two leaves, `island-east`, `stool-5`…`stool-8`. New ids: `obench-*`, `fume-hood-2`,
  `cabinet-*`, `sign-cabinet-*`, `light-6`, `light-7`, `housing-6`, `housing-7`, `diffuser-3`.
- `SAVE_VERSION` 14 (`src/persistence/saveData.ts`). Step 12 → 13 is a no-op placeholder: v13 is
  the Physics hall's (branch `feat/physics-hall`); merging puts its migration there. Step 13 → 14
  is its own function, `migrateChemistryHall`: entity states, any state naming an entity, contents
  and carried stacks' placements follow the rename; what was dropped goes; moved objects in the hall
  go home and a player in the scene stands at its hub door (every pose moved), as v8 did. Test:
  `persistence.test.ts` "upgrades a version 13 save (Phase N1)".
- Run history (`src/persistence/runHistory.ts`): `CHEMISTRY_HALL_STATIONS` relabels a run kept
  under `chemistry-annex/<station>` to `chemistry-lab/<station>` (16 stations); test in
  `src/game/runHistory.test.ts` (each is a station of the shipped hall).

### Tests changed with the layout

Unit: `stationZones` (the chemistry zones and stand points moved by their clusters' moves, the
scene's 324 placements), `layoutSweep` (doorway walls, 125 bodies / 141 colliders), `layout`
(the fume hood through a 5.5 m ceiling), `campus`, `doorBands` (the simulation tables kept 2 m
from the hub door), `navGrid`, `apparatusExtents`, `content` (light pool, reach height, campus
overlap), `catalog`, `residencyRooms`, `quality` (the light switch now darkens the whole hall),
`titrationBench`, `dilutionSlice`, `reagentCabinet`, `HeatingCurveStation`,
`ReactionRateStation`, `physicalLab`/`persistence` (the version). E2E: `physical-lab`,
`titration-physical`, `guided-task` (its walk now goes round the O-bench's east side),
`heating-curve`, `reaction-rate`, `physics-benches` (solubility), `practice-rooms` (reads the
hall's tables from the content); the benches `labs.bench.ts` and `gallery.bench.ts` (not run).

## 3. Decisions for Phú

- **N0's Q1–Q6** (`docs/phase-n-chemistry-hall-plan.md` §6): readings need their instrument; the
  numbering of the 19 positions; pre-weighed sachets for a solid's mass; halogens and NO₂ only in
  a hood; the titration and dilution on their wall benches in N1; the reaction rate and heating
  curve wait for SPEC GAPs G15 and G18.
- **The hall's size and height**: 26 × 20 m, 5.5 m (the lighting test's key cone sets the height;
  a 5 m room would have to be at most about 24 × 17 m).
- **The simulation tables** stand along the south wall either side of the door (a "models row"),
  not on the O-bench, marked as simulations.
- **What N1 dropped**: the east island and its stools (decor) — or keep them somewhere (the
  inner court of the O-bench?).

## 4. Known limitations

- N1 is the hall with today's rigs: the cabinets are closed decor, the flap does not move, the wall
  screen and the tablet are not built, nothing is assembled from the cabinets yet (N2).
- The titration, dilution, reaction rate and heating curve stand at the walls, not on the O-bench
  (Q5, Q6).
- No GPU bench and no draw-call count for the hall (the cabinets and flap are separate meshes, not
  merged decor: a few more draws than the room and practice room had).
- Merging with the Physics hall: `SAVE_VERSION` (13 there, 14 here), the campus test's touching
  list (the pendulum bay moves), `content.test`'s campus overlap case and the light-pool case.

## 5. Checks

The machine ran out of memory several times while other agents worked (`npm run check`'s lint step
died with "JavaScript heap out of memory"; the first e2e attempt's browser closed in the warm-up).
On the coordinator's rule (2026-12-01) every check below is run file by file and all e2e is left to
the lead's queue.

- PASS `npx tsc --noEmit -p .`
- PASS `npx eslint .` (run alone, once memory was free)
- PASS `npx prettier --check .`; and on every file the branch changes (the SVG has no parser)
- PASS, one file at a time, `npx vitest run --maxWorkers=1 --testTimeout=120000 <file>`:
  stationZones (74), layout (47), campus (8), doorBands (22), lighting (5), navGrid (5), doors (20),
  layoutSweep (45), apparatusExtents (2), catalog (8), content (49), labPack (8), persistence (28),
  runHistory (13), dilutionSlice (12), reagentCabinet (3), titrationBench (12), HeatingCurveStation
  (5), ReactionRateStation (5), physicalLab (10), residencyRooms (3), quality (39), residency (23),
  props/content (299), EmergencySystem (13), WorkspaceStation (11), chemistryWorkspaces (6),
  workspace (11), arrival (9), npc/schedule (4).
- NOT RUN `npm run check` as one command (the whole suite at once, forbidden by the coordinator's
  memory rule). An earlier full `npx vitest run` under load had 63 timeouts and, beside them, only
  failures in the files above (all fixed since); the timed-out files passed when rerun alone.
- NOT RUN, every e2e (for the lead's queue; SwiftShader, never GPU numbers):
  - `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/physical-lab.spec.ts e2e/titration-physical.spec.ts e2e/guided-task.spec.ts e2e/heating-curve.spec.ts e2e/reaction-rate.spec.ts`
  - `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/practice-rooms.spec.ts e2e/physics-benches.spec.ts e2e/doors.spec.ts --grep "chemistry-lab|solubility: Continue"`
- NOT RUN the GPU bench (`npm run bench`) and the leak probe.
- An accident to know of: writing this section through a shell, its backquoted commands were run
  by the shell (2026-12-01 ~12:20): `npm run check` and `npm run bench` failed at once on a stray
  quote, `eslint .` ran (read-only), `graphify update .` rebuilt this worktree's ignored
  graphify-out, and one `npx playwright test` started outside the e2e lock and died within seconds
  (EPIPE). Port 5199 was then held by the Physics hall worktree's vite, which that run (its config
  reuses a running server) may have reached for those seconds. Nothing of this branch was left
  running; no result of it is reported.
