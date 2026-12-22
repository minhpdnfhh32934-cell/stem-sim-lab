# Phase N2 report — the engine, the room, the tablet; the pendulum by hand (2026-12-01)

Status: **IN PROGRESS** on `feat/n2`. Design: `docs/phase-n2-design.md`; contract:
`docs/phase-n-physics-hall-contract.md` (decisions §11); the hall it builds on:
`docs/phase-n1-report.md`. N2 proves the engine on three experiments: the **pendulum** is here;
**Newton II** and **Ohm's law** by hand come from `feat/n2-newton` and `feat/n2-ohm`, merged and
wired to the cabinets on `feat/n2-slices` (§1, last part). Every other station keeps its desk until
N3–N5.

## 1. What N2 contains now

| Part                                                     | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Engine** (`feat/n2-engine`, a6003e0, 8775beb, 8cbba70) | Item **mounts** (point, `accepts`, `slide`, `turn`, `drawn`); setup steps `attach`, `hang`, `slide` (a parameter set by sliding), `turn`, `adjust` (`level`/`zero`/`align` within a tolerance), optional extras; a workspace **release** (RUN is letting go of a piece; caught = STOP, steadied = RESET). Adjustments never gate RUN (**D5**): the run goes, a notice names what is off, `RunRecord.flags` keeps it (CSV `# Flags`, run-history field optional: no store version change). A reading needs its instrument (**Q1**): measurements, results and graphs name their piece, `StationView.offered` lists what the fitted pieces read. `StationSystem.simulate` for simulated parameters (**D6**). |
| **The pendulum by hand** (8775beb)                       | The tall-rig corner's frame is the work position (desk, dials, buttons, display and monitor removed). Eight pieces (boss and clamp, chuck, string, bob, protractor, light gate, timer, rotary sensor) start in the hall's cabinets (A1–A3, B2, B3, C4), are fitted where their steps put them, L slid on the scale, the protractor zeroed and the gate aligned (adjustments), RUN by letting the bob go. Model, inputs and results unchanged; the timer reads the period, the rotary sensor the graphs.                                                                                                                                                                                                    |
| **Room** (`feat/n2-room`)                                | Glass-fronted cabinets **A–H** on the hall's walls (G in the booth), shelves labelled A1…H4, stock seeded from data (`params.shelf`); `StockSystem`: a piece in stock is no entity (drawn instanced with the decor), taking one spawns and holds it, putting it back despawns it, counted never required (**D8**), what is out is entity state `stock.out`. The **wall screen** (hall's north-west corner): experiments by topic, each with its equipment (piece, count, shelf), its steps, and **Guide me**: a guided task generated from the definition, ticked from the real state (**D7**).                                                                                                            |
| **Tablet** (`feat/n2-tablet`)                            | Six lab tablets (A3, A4): held like the phone, opened like the laptop; tabs Connect (desk stations as connected rigs, **N2-2**; a by-hand station once an instrument that reads it is fitted), Graph (one live graph shared with the results panel), Runs, Guide, Simulation (g presets, marked simulated, Earth by default, set through `StationSystem.simulate`, **D6**). Touch buttons for a held tablet.                                                                                                                                                                                                                                                                                               |

### Integration decisions (the integrator's commits 164f832..416722a)

- **164f832** — the engine, room and tablet wired together: the pendulum's 8 pieces and the six
  tablets start in the cabinets (the pendulum's temporary bench and the tablets' table gone); a
  piece keeps a placement in its own room by the frame (content keeps a placement in its room).
  `StationSystem` binds a piece spawned after its scene attached (taken from its stock) and forgets
  one despawned (put back); a stock piece's placement is no work point of its station.
  `StockSystem.placed`: a piece fitted to its station's mount (entity state `mount`) spawns when
  its scene loads, so an assembly comes back fitted. The tablet's Simulation tab sets g through
  `StationSystem.simulate`; Connect reads a by-hand station only once an instrument that reads it is
  fitted (`tabletRules.readableNow`). The wall screen lists the pendulum by hand with its pieces'
  shelves. Counts: physics-lab 196 bodies, 298 colliders; 599 entities; 687 placements.
- **eafffa0** — e2e: the pendulum's station is read before its frame, where it is the nearest station
  (at the board the spring stand is).
- **840fa58** — `residency.test` runs the Atwood machine (the corner's long run) instead of the
  pendulum's desk RUN; `physicalLab.test` reads save **v15** (integrate/n1's Biology hall).
- **dc70876** — the wall screen 0.1 m east (x −3.0), clear of the west wall's dressing.
- **416722a** — `integrate/n1` merged (pointer lock emulated under automation, e2e waits);
  `e2e/pendulum.spec.ts` kept as the by-hand spec.

### Follow-up fixes on `feat/n2` (this pass)

- **2179268 — a piece taken from a shelf starts out of its cabinet.** A held piece is swept from where
  it is towards the hold point; taken from cabinet A's top shelf while looking level or down, it was
  swept into the shelf it stood on, stayed there past the hold's reach, and the hold broke. The take
  now spawns it straight out of the cabinet, its back 2 cm before the cabinet's front, at the height
  it stood (`stock.ts takenOut`; the open doors, hinged at the sides and 110° open, stand beside the
  front). Reproduced first: both new cases of `StockSystem.test.ts` (level, looking down) FAILED
  before the fix (`heldId` null after 1.5 s), PASS after. `PendulumStation.test` and
  `pendulum.spec` no longer aim above the shelf before taking.
- **adeb123 — the floor path leads through an opening between two rooms.** `buildNavGrid` kept each
  room's floor clear of all its walls, openings included, so no path left a room (a 1 m band at
  x 22.4–23.35 between the hall and the corner). An opening both rooms list on their facing walls
  (at most 1 m apart) is now floor across its width less the clearance at its sides; one into another
  scene leads nowhere. The NPC walker and the emergency squads use the same grid: they may now plan a
  path between rooms of one scene where they walked straight before (their tests pass).
- **6325d29 — a task step may lead to a placement in another room of its lab.** A step object is a
  placement id of the task's room, or `<room>/<placement>` in another room of the same world scene
  (`task.ts TaskObjectSchema`, `taskObjectEntity`; `TaskSystem` resolves it, so `TaskGuide` outlines
  it and walks the path to it; the wall screen's ticks read it the same way; content checks the room
  is in the task's lab and the placement in it). The guide generator looks for a piece's cabinet in
  every room of its lab: the pendulum's take steps (task room `pendulum-bay`) now name
  `physics-lab/cabinet-a…c`, and the guide outlines cabinet B and draws a path to it from the corner.
- **3fc5f90 — the pendulum desk's specs moved** (the desk is gone): `history.spec` (two runs compared
  and exported → free-fall tower, two heights; three/four runs, a STOPped fifth, 1280→430 px → the
  spring stand, whose run of 8–12 s is long enough to STOP; its measured rest extension is checked
  within the model's settle criterion, 0.1 %, its theory exactly; the keys test stands at the tower),
  `measurement.spec` (the fall time read by the tower's timer at 0.1 s and 0.001 s),
  `results-view.spec` (refusal, kept run after RESET and reload, desk screen → tower),
  `physics-lab.bench.ts` (the pendulum bay scenario continues from a save with the pieces fitted — the
  entity states an assembly's save keeps, checked in a throwaway unit test to load assembled and run,
  T = 2.4997 s — and lets the bob go from 30° by hand; the run-history scenario at the tower).

### Newton II and Ohm's law by hand (`feat/n2-slices`: ec7e6f1, 6fcfc29, 881fb41)

- **Merges.** `feat/n2-newton`: masses that add up (`sums`), a release drawn back along a slide
  (`variable`), `BenchPose.piece`, `assembled()` = fitted **and** connected (every step the
  fitting waits for done: a timer reads nothing without its gates). `feat/n2-ohm`: `connect` and
  `switch` steps read from the circuit system's board (`WorkspaceSchema.circuit`, `circuit/loop.ts`),
  the switch is RUN/STOP, a meter's zero screw. Both kept in `StationSystem`: a piece is assembled
  when fitted and connected, or wired where its step says; after a refit both the summed masses and
  the circuit are read again; one `EntitySpawned` handler binds a piece taken from its shelf and a
  part taken off its board. `PendulumStation.test` passes unchanged.
- **Shelves.** The slices' hints kept where they fit: newton C1 (foot, blower, hose, glider, two
  glider masses), B3 (pulley, string), B4 (hanger, three riders), A3 (motion sensor); Ohm D1
  (supply), D3 (leads). Moved: newton's **gates and timer A1 → A2** (A1's light gate and timer are
  the pendulum's: one slot per item, the first in stock is the one taken, so a gate taken for one
  station would be the other's — `stock.test` now checks no slot mixes stations); Ohm's **meters
  A4 → A3** (with them A4 overflowed and pushed the tablets off); Ohm's **switch and resistors
  D2 → D4** (D2 overflowed). The **baseboard** (0.36 m deep) fits no shelf's stock (0.334 m, the
  bottom 0.354 m): it waits on the mat beside where it is laid (`stationZones` lists it in the work
  position). The slices' placements follow the hall's own stock, so every piece already on a shelf
  keeps its place. The two temporary tables are gone.
- **Wall screen, tablet.** Both are listed by hand with their pieces' shelves; their take steps name
  the cabinet (`cabinet-a…d`, the hall is their own room) and the pieces. `readableNow`: a station
  whose definition names instrument pieces is read once one of them reads something — the air
  track's F = m·g from its settings alone is no reading (timer with both gates, or the motion
  sensor; Ohm's ammeter or voltmeter in the circuit); desk stations as before.
- **Where a desk stood** the neighbour's controls were nearer (the lever's dials by the air
  track, the power station's by Ohm's bench); fixed in the polish pass below.
- **Counts** (from runs): physics-lab 195 bodies, 297 colliders; 580 entities; 697 placements.
- **Tests** take each piece from its cabinet and carry it (`src/game/stockTesting.ts`:
  `takeFromShelf`, `walk`); `newton.spec` and `ohms-law.spec` fetch from the cabinets
  (written blind, NOT RUN); `hand-slide.spec`'s save marks its pieces out of stock;
  `wall-screen.spec` checks both by hand.

### Polish (on `feat/n2`: 03e0083, ef410e8, a883df0, e4c1ed0, 5da7095)

- **`physicalLab.test` (9/10 → 10/10).** The save's scope was right, the test stale: since the
  projectile merge `ContainerSave` also keeps a carried launcher's pose (Phú's D2). The test now
  expects `physics-lab/launcher` beside the four containers and checks it comes back where saved.
- **The active station where the desks stood.** A by-hand station (physical-lab, its apparatus has
  mounts) now also counts its instructions board (a placement of the item its procedure says to
  inspect), its fitted pieces where they are now (a per-station list rebuilt only when a piece is
  fitted, taken off, bound or forgotten; read without allocation) and the bench it is worked
  across (the footprint of the static body its apparatus stands on, found when its scene
  attaches, unless another station's apparatus stands on it too). Pieces on a shelf, carried or
  loose do not count. Boards and fitted pieces alone were not enough: with every piece fitted the
  lever's dial (1.32 m) still beat the track's nearest point (1.38 m) at (19, −5.1), the power
  dials (1.21 m) the mat's (1.39 m) at (5.1, 5.05); the benches' front edges are 1.1 m and
  1.05 m away. Desk stations are unchanged. `NewtonStation`'s Continue and `OhmsLawStation`'s
  active-station case, `newton.spec` and `ohms-law.spec` stand where the desks stood again;
  `pendulum.spec` checks the station and the step read at the board.
- **A piece taken while the doors still open.** Not a low-shelf problem as such: the doors swing
  for 0.5 s, and the hold point of a player looking down at a shelf (any shelf) or at a low one
  lies in their sweep, so a piece taken at once (E to open, E to take, as the unit helpers did)
  was swept out of the hands by a door and left behind it on the walk away. A take asked while
  the cabinet's doors are still opening now waits and hands the piece out the frame they are open
  (dropped if the cabinet is shut, the hands fill or the player goes beyond reach). The helper
  takes at once again, without looking up first.
- **A cabinet opened with a piece in the hands.** Its doors now wait while what the player holds (a cylinder round its bounding sphere, + MARGIN_M, as the player's capsule) is in their way and swing on once it moves away, instead of knocking it out of the hands (`StockSystem.test`: cabinets A–C × left/right door, 6 cases FAIL before, PASS after).
- **Unused items.** `pieces-table` (the two temporary tables) and the desk-era `circuit-board`
  item with its bench model went; the 7-segment glyphs and the voltmeter scale the power board
  shares moved into `power-board.ts`; the lab's equipment list names `circuit-work-mat`. Saves
  keep entity ids, never item ids, and no migration names either. The three by-hand boards and the
  work mat's description no longer send the player to a table: the pieces are in the cabinets.

### The by-hand specs' first real run (n2fix: f708b6f..)

The blind-written specs first loaded at b6f8a84; their failures, each found from the run's debug
panel, a diagnostic run or a throwaway unit test:

- **Game: a slot's aim box reached over its neighbours' (f708b6f).** Widened to the least aim
  size round its own centre, B3's pulley and pendulum-string boxes covered all but 2 cm of the
  track string's, B2's chuck most of the boss and clamp's; the nearer face wins, so a player a
  little aside got the neighbour (newton, pendulum). A box now stops at the middle of the gap.
- **Game: the protractor's aim box sat on the rod (730a993).** Every piece on a drawn mount of a
  pendulum was posed on the swing; the protractor's mount is the frame's own, drawn under the
  beam. Only a piece hung from another piece (string, bob) follows the swing now.
- **Game: the light gate's hand slide ran at its mount's foot (c1fcba0),** 0.24 m up, while the
  gate follows the bob (1.97 m up at L = 1.5 m): aimed at as seen it offered no drag.
- **Specs.** A station is idle, not configured, until its slide step is done (gate B, L); a held
  piece is set down with E (F does nothing in the hands); the aim starts from the save's exact view
  (the panel's whole degrees missed the baseboard's 2 cm sockets); the player stands level with a
  slot (0.15 m); the string goes with the hand (0.84 → 1.34 m below the pivot sets L = 1.5 m) and
  the bob's drag aims from where the player stands; after a run the bob rests back at 30°;
  the launcher is set down from within reach (the grab leaves the player by it); the tablet's E
  puts it back while aimed at its shelf (kept: a target that takes the held piece wins, as for
  every piece), so the spec looks away first; the opening's flight runs over the game's own
  background (the live one hides the menu's emblem) and is checked frame by frame in the page.
  pendulum.spec's timeout 25 → 45 min (one run passed 25 min still fitting pieces). One pendulum
  run (n2fix-round7) lost its page twice to reloads of unknown cause (no file changed, no
  dependency re-optimised; free memory then unlogged); the next runs did not.

## 2. Checks

Unit tests one file at a time (`npx vitest run <file> --testTimeout=90000`), on this machine:

| Check                                                                                                                                                                                                                                                                                                                   | Result                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `npx vitest run src/gameplay/storage/StockSystem.test.ts`                                                                                                                                                                                                                                                               | FAIL before the fix (2 new cases), PASS after: 7/7                                            |
| `npx vitest run src/gameplay/storage/stock.test.ts`                                                                                                                                                                                                                                                                     | PASS 13/13                                                                                    |
| `npx vitest run src/platform/render/stockView.test.ts`                                                                                                                                                                                                                                                                  | PASS 3/3                                                                                      |
| `npx vitest run src/gameplay/experiment/PendulumStation.test.ts`                                                                                                                                                                                                                                                        | PASS 15/15                                                                                    |
| `npx vitest run src/world/navGrid.test.ts`                                                                                                                                                                                                                                                                              | PASS 6/6                                                                                      |
| `npx vitest run src/gameplay/storage/WallScreenSystem.test.ts`                                                                                                                                                                                                                                                          | PASS 8/8                                                                                      |
| `npx vitest run src/game/content.test.ts`                                                                                                                                                                                                                                                                               | PASS 50/50                                                                                    |
| `npx vitest run src/game/dilutionSlice.test.ts`                                                                                                                                                                                                                                                                         | PASS 12/12                                                                                    |
| `npx vitest run src/game/titrationBench.test.ts`                                                                                                                                                                                                                                                                        | PASS 12/12                                                                                    |
| `npx vitest run src/gameplay/procedure/ProcedureSystem.test.ts`                                                                                                                                                                                                                                                         | PASS 21/21                                                                                    |
| `npx vitest run src/gameplay/tablet/TabletSystem.test.ts`                                                                                                                                                                                                                                                               | PASS 16/16                                                                                    |
| `npx vitest run src/gameplay/npc/schedule.test.ts`                                                                                                                                                                                                                                                                      | PASS 4/4                                                                                      |
| `npx vitest run src/gameplay/npc/NpcSystem.test.ts`                                                                                                                                                                                                                                                                     | PASS 14/14                                                                                    |
| `npx vitest run src/gameplay/emergency/EmergencySystem.test.ts`                                                                                                                                                                                                                                                         | PASS 16/16                                                                                    |
| feat/n2-slices, after merging feat/n2: NewtonStation, OhmsLawStation, PendulumStation, HandleSystem, StationSystem, stock, StockSystem, WallScreenSystem, TabletSystem, content, strings, Game, hold, layoutSweep, PhysicsSystem, stationZones, cues and 13 more                                                        | PASS (one file at a time)                                                                     |
| feat/n2-slices: `npx vitest run src/gameplay/lab/physicalLab.test.ts`                                                                                                                                                                                                                                                   | FAIL 9/10 before the polish; PASS 10/10 after (03e0083)                                       |
| Polish: `npx vitest run src/gameplay/experiment/activeStation.test.ts`                                                                                                                                                                                                                                                  | 3 new cases FAIL before ef410e8, PASS 7/7 after                                               |
| Polish: `npx vitest run src/gameplay/storage/StockSystem.test.ts`                                                                                                                                                                                                                                                       | 6 new cases FAIL before a883df0 (5 of the 16-case matrix, the waiting case), PASS 24/24 after |
| Polish, one file at a time: NewtonStation 14, OhmsLawStation 14, PendulumStation 15, PhysicsBenchStations 22, Hooke 9, InclinedPlane 5, StationSystem 15, HandleSystem 8, TabletSystem 19, WallScreenSystem 10, stock 13, Game 44, cues 16, stationZones 90                                                             | PASS                                                                                          |
| Polish, one file at a time: physicalPrompts 6, answerViews 11, titrationBench 12, dilutionSlice 12, residency 23, doors 20, content 50, strings 4, labPack 8, benchContent 5, physicalLabContent 8, bench registry 157, power-board 7, work-mat 1, apparatusExtents 2, explainAnchors 1, benchWiring 3, continuePose 11 | PASS                                                                                          |
| n2fix, one file at a time: stock 15 (2 new: FAIL before f708b6f), PendulumStation 17 (2 new: FAIL before 730a993, c1fcba0), StockSystem 30, stockView 3, NewtonStation 14, OhmsLawStation 14, WallScreenSystem 10, TabletSystem 19, StationSystem 15, HandleSystem 8, activeStation 7, pendulumModel 252                | PASS                                                                                          |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                      | PASS                                                                                          |
| `npx eslint <changed files>`, `npx prettier --check <changed>`                                                                                                                                                                                                                                                          | PASS                                                                                          |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                   | NOT RUN (one file at a time on the shared machine)                                            |
| `npx playwright test e2e/history.spec.ts`                                                                                                                                                                                                                                                                               | NOT RUN (one shared e2e lane, the lead's)                                                     |
| `npx playwright test e2e/measurement.spec.ts`                                                                                                                                                                                                                                                                           | NOT RUN                                                                                       |
| `npx playwright test e2e/results-view.spec.ts`                                                                                                                                                                                                                                                                          | NOT RUN                                                                                       |
| `e2e/pendulum.spec.ts` (lead-e2e.sh n2fix-round10)                                                                                                                                                                                                                                                                      | PASS (22.0 min)                                                                               |
| `e2e/cabinets.spec.ts e2e/wall-screen.spec.ts` (the lead's n2-room run)                                                                                                                                                                                                                                                 | PASS                                                                                          |
| `e2e/tablet.spec.ts` (n2fix-round1, both tests)                                                                                                                                                                                                                                                                         | PASS                                                                                          |
| `e2e/newton.spec.ts e2e/ohms-law.spec.ts e2e/projectile-landing.spec.ts` (n2fix-round3)                                                                                                                                                                                                                                 | PASS (newton, ohms-law, projectile-landing)                                                   |
| `e2e/hand-slide.spec.ts` (the lead's n2-byhand run)                                                                                                                                                                                                                                                                     | PASS                                                                                          |
| `e2e/play-menu.spec.ts` (n2fix-round2short)                                                                                                                                                                                                                                                                             | PASS (both tests; the opening one failed on main too)                                         |
| `npm run bench -- e2e/physics-lab.bench.ts`                                                                                                                                                                                                                                                                             | NOT RUN (real GPU, visible window)                                                            |

The e2e specs above were written blind: stand points, targets and ids come from the content
(`lab-placements.json`) and the specs that already work those desks (`free-fall.spec`,
`oscillation.spec`, `progress.spec`). Their first runs (n2fix-*): the lead's runner
`E2E_DIR=/d/SimLab-worktrees/n2 SIMLAB_DEV_ONLY=1 sh lead-e2e.sh <name> <specs> --project=warmup
--project=dev --workers=1` (SwiftShader, headless Edge), its log `scratchpad/lead-e2e-<name>.txt`.

## 3. Open items

- **Ohm's baseboard** has no shelf (Decisions). The by-hand specs PASS (§2).
- **The tablet's g is not relayed over LAN**: a Simulation-tab change is local (`StationSystem.simulate`
  sets the parameter itself and publishes no `ExperimentCommand`, the event `LanRooms` relays); N2 is
  single-player (**D9**), shared assembly is N3's.
- The guided-tasks contract (`docs/phase-a-guided-tasks-contract.md`) still says step objects are of
  one room; `task.ts` now documents `<room>/<placement>` (the lead's doc to update).
- Free work positions for any experiment (dynamic stations) are N3's (**N2-1**).

## 4. Decisions for Phú

- **Taking a piece**: it appears just in front of its cabinet (2 cm clear of the front) as it is
  taken, rather than being drawn out of the shelf by the hold. Alternative: keep it on the shelf and
  let the hold ignore that cabinet for the first instants (the piece would then slide along the
  shelf and could catch on the door frame).
- **Paths between rooms**: guides, NPCs and the emergency squads now plan paths through openings
  between rooms of one scene (doorways included: a door is never an obstacle on the floor grid).
- **Ohm's baseboard** is too deep for a shelf's stock: it waits on its bench. Alternatives: a
  deeper bottom shelf (the stock keeps 8 cm behind for the doors' aim box), a board rack, or a
  0.33 m board.
- **Shared items on one shelf**: a slot hands out its first piece in stock, whatever station it is
  bound to, so two stations' identical pieces (the pendulum's and the air track's light gates) are
  kept on different shelves until pieces are interchangeable (N3).
- **The active station** of a by-hand station counts the bench its apparatus stands on (its own,
  not shared), its board and its fitted pieces; a desk station only its desk's parts. Alternative:
  data naming each by-hand station's work position (a placement param) instead of the bench found
  by geometry.
- **A take while the doors open** waits for them (≤ 0.5 s) instead of handing the piece out at
  once. Alternatives: refuse it with a reason ("Wait until the doors are open."), or let a held
  piece pass through a swinging door (physics collision groups).
- **The pendulum desk's tests** moved to the free-fall tower and the spring stand; the pendulum's own
  runs are tested by hand (`pendulum.spec`, `PendulumStation.test`). When the tower and the spring
  go by hand (N3), these specs move again.
