# Phase N4 report — electricity and magnetism by hand (2026-12-03)

Status: **INTEGRATED on `feat/n45`** (e2e NOT RUN) — agents in parallel, one section each (`feat/n4-a`: electrical power, cell
emf, capacitor; `feat/n4-b`: magnetic force, induction, AC generator). Contract:
`docs/phase-n-physics-hall-contract.md` (decisions §11); paper plan:
`docs/phase-n0-physics-hall-plan.md` (§2 shelves, §4 "N4", Q1–Q4 §6); the engine and the
interchangeable pieces: `docs/phase-n2-report.md`, `docs/phase-n3-report.md` (Integration).

## N4-A — electrical power, a cell's EMF, the capacitor (`feat/n4-a`)

Each is worked by hand like Ohm's law: its desk, dials, buttons, display and wall monitor gone from
content (29 placements); its bench a work mat with its baseboard waiting on it (too deep for a
shelf, as Ohm's); its pieces start on the cabinets' shelves; assembly and wiring with the circuit
system's own actions; the plan's adjustments with a notice and a run flag when off (D5); every
setting made with the apparatus; RUN the real trigger; readings only with their instruments (Q1);
the instruction boards (en, vi) send the player to the cabinets. Models, inputs and results are
unchanged; no measured value is adjusted. Commits: ec31dd2 (engine), 92d257e (content, tests),
9783e03 (e2e), and this report.

### What works by hand

| Experiment                       | Pieces (shelf)                                                                                                                                                                        | Assembly, adjustment                                                                                                                                                                                                                                                                                                                                                                                                        | Settings by hand                                                                                                                                                                                                                           | RUN                                                            | Readings (Q1)                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **electrical-power** (bench x 7) | DC supply (D1), R1 10 Ω and R2 20 Ω 25 W (D2), leads (D3), switch K, ammeter, voltmeter (D4, Ohm's slots); baseboard on the bench                                                     | board, supply, leads on the mat; K, ammeter in series (+ to +), R1 (and R2) led into the loop, voltmeter across (optional); **adjust**: each meter zeroed with its screw — notice + flags `zero-ammeter`, `zero-voltmeter`                                                                                                                                                                                                  | U: the supply's knob (3/6/9/12 V); circuit: the links (R1 alone / series / parallel; R2 alone is refused: R1 and R2 are the model's fixed 10 Ω and 20 Ω, either order); d_I: the ammeter's range switch on the board (F: 0.001/0.01/0.1 A) | close K (open: STOP; closed again after a run: RESET + RUN)    | I: ammeter; U, U², P, P1, P2, larger power: voltmeter (P1, P2 are labelled "model") |
| **cell-emf** (bench x 9)         | new cell, used cell, two new cells 3 V, 10 Ω rheostat (H2); leads (D3); K, ammeter, voltmeter (D4)                                                                                    | board, leads; the cell plugged in **is the source** (no supply on this board), K, ammeter, rheostat round one loop, the voltmeter across the cell's terminals (across the rheostat is refused); **adjust**: meters zeroed (D5)                                                                                                                                                                                              | cell: the one plugged in (its placement's material); R: the rheostat's slider on the board (E up, F down a tenth; only its marks 1/2/4/6/10 Ω are settings — between them RUN waits, with why); d_U, d_I: the meters' range switches       | close K                                                        | U: voltmeter; I: ammeter                                                            |
| **capacitor** (bench x 11)       | resistors 1/2.2/4.7 kΩ, capacitors 470/1000/2200 µF, two-way switch, data logger, voltage and current sensors (H3); supply (D1); leads (D3); stopwatch (A1, beside circular motion's) | board, supply, leads; two-way switch, R, C in one loop; **a capacitor wired backwards is refused** (safety, not a notice; E on it turns it round); logger, sensors (after the logger) and stopwatch optional; **adjust**: "discharged first" — a run stopped halfway leaves the capacitor charged until a lead across its sockets (then taken off) discharges it; a full run ends it discharged — notice + flag `discharge` | R and C: the parts plugged in; E: the supply's knob (3/6/9 V); d_t: the stopwatch turned (0.01/0.1 s)                                                                                                                                      | throw the two-way switch to charge (back before the end: STOP) | τ: stopwatch; U_C(t), U_max: voltage sensor; I(t), I_0: current sensor              |

### Engine additions (small, additive)

- **`circuit/loop.ts`**: a cell plugged into the board is the loop's source (posts unused; two
  cells, or a cell led to the posts, make no loop); a rheostat is a resistor of the load; a
  capacitor a part in series with its polarity; `acrossSource` (meters across the source);
  `partShorted` (a part's terminals joined by leads).
- **Schema** (`experiment.ts`): `circuit.supply`/`volts` optional (both or neither); `connect.as:
"source"`, `of: "source"` for an across piece, `range` (the resolution parameter a meter's
  range switch sets); a load without `configuration` is one resistor alone; a load's resistances
  may be initial conditions (the resistor must be that value); adjust `kind: "discharge"`,
  `of: "charge"`. Checks for each.
- **StationSystem**: reads the above; a wired piece's material sets its parameter; **board parts
  are interchangeable** (`Wired.roles`: a part plugged into a station's board serves that station,
  whichever it was placed for — Ohm's ammeter on the power board is its ammeter); the charge left by
  a stopped run (entity state `charge` on the part), cleared by a short or a completed run.
- **Circuit system**: part kind `capacitor` (open in the steady state the board is solved in); a
  meter's `ranges` (F on it turns its range switch; its display shows that resolution); prop
  `part-capacitor`. The board meters' items (`board-ammeter`, `board-voltmeter`) gained ranges
  0.001/0.01/0.1.

### Shelves used

- **D1**: the power and capacitor supplies in Ohm's `dc-supply` slot (interchangeable, mount).
- **D2**: R1 and R2 (the plan's resistor shelf).
- **D3**: the three benches' leads in Ohm's `lead-set` slot.
- **D4**: power's and the cell EMF's switches and meters in Ohm's slots (count only: no group on D4
  moved; D4 is N4-B's coils and magnets otherwise).
- **H2** (nearest sensible free): the cells and the rheostat. **H3**: the capacitor's whole kit
  (resistors, capacitors, two-way switch, logger, sensors). D1–D3 are filled by the circuit
  corner's 38 parts (after the above, D1 has 0.2 m, D2 0.09 m, D3 0.19 m left) and D4 is N4-B's;
  E is N5-A's; H holds only radioactivity's few pieces (N5-C).
- **A1**: the capacitor's stopwatch, in circular motion's `stopwatch` slot (its description now
  covers both). Placements follow the stock's own layout, appended after the existing ones: no
  piece already on a shelf moved (`stock.test` passes).

### Checks (this machine, one file at a time, each gated by `memgate.sh 2.5`)

| Check (`npx vitest run <file> --testTimeout=90000`)                                                                                                                                                                                                                                                                              | Result                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `src/gameplay/experiment/ElectricalPowerStation.test.ts` (new)                                                                                                                                                                                                                                                                   | PASS 13/13                                         |
| `src/gameplay/experiment/CellEmfStation.test.ts` (new)                                                                                                                                                                                                                                                                           | PASS 10/10                                         |
| `src/gameplay/experiment/CapacitorStation.test.ts` (new; one assertion corrected after a FAIL)                                                                                                                                                                                                                                   | PASS 9/9                                           |
| `src/gameplay/circuit/loop.test.ts` (4 new cases)                                                                                                                                                                                                                                                                                | PASS 10/10                                         |
| OhmsLawStation 14, stock 15, assemblySchema 13, content 50, Game 44, StationHistory 4 (rewritten onto the galvanic desk), Peers 4, WallScreenSystem 15, TabletSystem 20, PhysicsBenchStations 7, activeStation 7, stationZones 96, hold 21, PhysicsSystem 47, layoutSweep 38, CircuitSystem 2, circuitView 3, apparatusExtents 2 | PASS                                               |
| Counts (from the runs): physics-lab 182 bodies, 284 colliders (unchanged); 426 entities; 716 placements                                                                                                                                                                                                                          | recomputed                                         |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                               | PASS                                               |
| `npx eslint <changed files>`, `npx prettier --check <changed files>`                                                                                                                                                                                                                                                             | PASS                                               |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                            | NOT RUN (one file at a time on the shared machine) |
| `npx playwright test --list e2e/electrical-power.spec.ts e2e/cell-emf.spec.ts e2e/capacitor.spec.ts e2e/physics-benches.spec.ts e2e/ohms-law.spec.ts --project=dev`                                                                                                                                                              | PASS (they load: 27 tests in 6 files)              |

The station tests were last run before a prettier pass that changed only their formatting.

### e2e (written blind, NOT RUN — the lead's lane)

```
npx playwright test e2e/electrical-power.spec.ts e2e/cell-emf.spec.ts e2e/capacitor.spec.ts
npx playwright test e2e/physics-benches.spec.ts e2e/ohms-law.spec.ts
```

Shared helper `e2e/circuitByHand.ts` (on `e2e/byHand.ts`). `physics-benches.spec` lost the three
desk entries. Untried moves to watch: F on a plugged meter (range switch), F on a rheostat, the
baseboards' rims and the stopwatch's aim point at x 9 and 11 (copied from Ohm's at x 5).

### Defaults chosen (the lead's, for Phú)

- **Resistors, not lamps, for electrical power** (the plan: "lamps and holders"): the model is R1 =
  10 Ω and R2 = 20 Ω, ohmic; a filament lamp is not. Two 25 W power resistors.
- **Resolution = the meter's range switch on the board** (F), not separate meters per resolution;
  plugged in on its first range (0.001); the parameter follows the switch.
- **P1, P2 and the larger power read with the voltmeter** (with the required ammeter), labelled
  "model" as before; Ohm's branch-meter piece was not copied.
- **cell-emf's voltmeter is required** (U is the experiment); electrical power's is optional (as Ohm's).
- **Capacitor**: RUN is throwing the two-way switch to charge; the discharge at 5τ is the model's
  (the board's switch stays thrown: the model has no input for it); the sensors and the stopwatch
  are optional instruments; "discharged first" is a short with a lead (no timed discharge).
- **Generic desk tests** (Game, StationHistory, Peers, content, assemblySchema) moved to the
  Chemistry Lab's galvanic desk, which no N4/N5 agent converts.
- Unused items `power-board`, `cell-board`, `rc-board` and their renderers left in place (N6's).

### Limitations, next steps

- **The board meters' faces are the circuit system's own solve** (lead 0.02 Ω, ammeter 0.1 Ω,
  switch 0.005 Ω), the readings the model's ideal circuit: with the cell EMF at 1 Ω the face shows
  some 13 % less current than the reading (electrical power ~1 %, Ohm's < 0.1 %). Lead's call:
  ideal board parts, or faces that show the run's readings.
- The model's discharge half is not drawn on the two-way switch.
- A stopped capacitor's charge is a flag (1), not the voltage it reached; it does not decay with
  time while the switch is open.
- Merge notes: `items.json`, `lab-placements.json` gain blocks of their own (the D1/D3/D4/A1 slot
  counts grow; positions of existing pieces unchanged); one string `circuit.rangeSwitch`;
  `StationSystem` circuit section; count tests (hold, stationZones) need summing with N4-B's.

## N4-B — magnetic force, induction, AC generator (`feat/n4-b`)

Commits: 23331e6 (content and rigs), d9c0076 (unit tests, counts), c376d57 (e2e, written blind), and
this report.

Each of the three is worked by hand like the N2/N3 stations: its desk, dials, RUN/STOP/RESET
buttons, display and wall monitor are gone from content (29 placements: 10, 10 and 9); its pieces
start on the cabinets' shelves; assembly steps; the plan's adjustment, off → the run goes, a notice
names it and the run's record keeps the flag (D5, CSV `# Flags:`); every setting is made with the
apparatus; RUN is the real trigger; a reading needs its instrument (Q1). The instruction boards and
the apparatus descriptions send the player to the cabinets; the wall screen and the tablet list
and read them from data (no code change). Models, inputs and results are unchanged; no measured
value is adjusted (each D5 test checks the flagged run's results equal the adjusted run's).

### What works by hand

| Experiment (station)                                                                                                | Pieces (shelf)                                                                                                                                                                               | Assembly                                                                                                                                                                                            | Adjustment (D5)                                                                                                | Set by hand                                                                                                                                                       | RUN, STOP, RESET                                                                                                                                                                | Readings (Q1)                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **magnetic-force** (`physics-lab/balance`, the current balance's base, stand and arm stay on the bench)             | electronic balances 0.01 g and 0.001 g, protractor turntable, U-magnet, wire loops 2/4/8 cm, current-controlled supply (H4); ammeter (D4, Ohm's law's `board-ammeter` item: interchangeable) | a balance on the base under the arm, the turntable on its pan, the U-magnet on the turntable, a loop hung from the arm into the gap, the supply, the ammeter (after the supply and the loop)        | `tare`: the balance's tare knob (screw, starts 3 clicks off; a left click down) with the magnet on, ±0.5 click | d = the balance chosen (material); L = the loop chosen (material); α = the turntable turned (90/60/30°); I = the supply's knob (1/2/3 A)                          | the supply switched on (its switch K closes 0.5 s later; 2 s); switched off while it runs = STOP; on again after a run resets first                                             | balance: Δm, F = Δm·g and the reading graph; ammeter: I                                                                                 |
| **induction** (`physics-lab/induction`, the track with its coil saddle and galvanometer stays)                      | levelling foot (C1, the air tracks' `air-track-foot`: interchangeable); coils 200/400/800 turns, magnet launcher, magnet carriage, bar magnet, voltage sensor, data logger (H3)              | foot, a coil on the saddle, the launcher at the near end, the carriage against it (after the launcher), the bar magnet in its cradle, the voltage sensor on the coil, the logger (after the sensor) | `level`: the foot's turn (360° off, 90° a turn), ±90°                                                          | N = the coil chosen (material); v = the launcher's notch (0.2/0.5/1 m/s); the pole first = the magnet turned round on the carriage; d = the logger's range switch | the carriage drawn back against the launcher and let go (`release.variable`: it rides where the model has the magnet); caught = STOP, steadied = RESET (it stays past the coil) | logger (with the sensor): e(t), e against z, both peaks and their size; the track's own galvanometer: the current; the track's scale: z |
| **ac-generator** (`physics-lab/generator`, the base with its bearing, slip rings, centre-zero meter and bulb stays) | magnet pairs 0.05/0.2/0.5 T, tapped coil (D4); motor with speed knob, voltage sensor, data logger (H3)                                                                                       | a magnet pair on the yoke, the coil on the axle (after the pair), the motor (after the coil), the voltage sensor on the brushes, the logger (after the sensor)                                      | `centre`: the coil slid along the axle (starts 12 mm off), ±2 mm                                               | B = the pair chosen (material); N = the coil's tap (50–500 in 50s); f = the motor's knob (0.5–3 Hz in 0.5s)                                                       | the motor switched on (three turns); off while it runs = STOP; on again after a run resets first                                                                                | logger (with the sensor): ε(t), NΦ(t), E₀, E (rms), NΦ₀                                                                                 |

The rigs draw each part once its piece is fitted (`pose.piece`): the current balance's U-magnet
(turned to α) and wire loop (L long); the induction track's coil (longer for more turns: a look
only), carriage and bar magnet (at the run's `magnetPosition`, the hand's before a run, the magnet
turned by the pole); the generator's magnet pair with its field lines and the coil (where it is
slid along the axle). The centre-zero galvanometer (induction) and voltmeter and bulb (generator)
stay the apparatus's own, as they are wired into it.

### Engine additions

None. Every step is one the N2/N3 engine has: `attach`/`hang` onto mounts, materials that set a
preset, a turned owned parameter, a screw on the piece (`adjust` of `turn`), a mount turn
(`adjust` of `turn`), a slid adjustment (`adjust` of `slide`), `workspace.power` (switch-on RUN),
`workspace.release.variable` (drawn back against a launcher), interchangeable pieces. Content only:
items (20 new; the three apparatus given mounts and the `piece` interaction), placements, the three
definitions (`presentation: physical-lab`, `workspace`, `instrument` on measurements and results),
and the three bench renderers.

### Shelves used

- **D4** (N0 §2's magnetism shelf): the AC generator's three magnet pairs and its coil — as much of
  the plan's D4 kit as fits beside Ohm's law's switch, resistors and meters; the current balance's
  ammeter in the ammeter's slot (interchangeable, so the slot's layout is unchanged).
- **H3** (nearest free shelf: D1–D3 hold the circuit corner's stock and are N4-A's): induction's
  coils, launcher, carriage and bar magnet; the generator's motor (D4 overflowed by it); both
  stations' voltage sensors and data loggers (A3, the plan's shelf for sensors and loggers, is full).
- **H4**: the current balance's kit (balances, turntable, U-magnet, loops, supply).
- **C1**: induction's levelling foot in the air tracks' feet slot (3 now; same column).
- Cabinet H's first shelves (H1, H2) are left for the radioactivity kit (N0 §2: one shelf). Its
  sign still says RADIOACTIVITY; the boards and the wall screen name H3/H4 for these pieces.
- New placements come after the hall's own, so no piece already on a shelf moved (`stock.test`).

### Checks

Unit tests one file at a time (`sh …/memgate.sh 2.5 && npx vitest run <file> --testTimeout=90000`),
on this machine, after the last code change unless said:

| Check                                                                                                                                                                                                                                                                                                                                                                                       | Result                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `MagneticForceStation.test.ts` (new: assembly and refusals, Q1, α and I by hand, RUN = supply on with Δm = B·I·L·sin α/g written out, STOP, tare flag + CSV with equal results, 30/144 fps, Continue)                                                                                                                                                                                       | PASS 9/9                                                                           |
| `InductionStation.test.ts` (new: assembly and refusals, Q1, v / pole / d by hand, RUN = carriage let go riding `magnetPosition`, both peaks ±3·μ0·m·N·v/(4a²(5/4)^(5/2)) written out, the pole reversed, let go off the latch, catch = STOP, level flag + CSV with equal results, 30/144 fps, Continue)                                                                                     | PASS 9/9                                                                           |
| `AcGeneratorStation.test.ts` (new: assembly, another pair swapped in, Q1, N and f by hand, RUN = motor on with E₀ = NBAω, E₀/√2, NBA written out, STOP, centre flag + CSV with equal results, 30/144 fps, Continue)                                                                                                                                                                         | PASS 9/9                                                                           |
| rigs: `bench/magnet-benches.test.ts` 5 (new), `bench/ac-generator.test.ts` 3 (new), `bench/registry` 157, `apparatusExtents` 2, `explainAnchors` 1                                                                                                                                                                                                                                          | PASS                                                                               |
| layout counts (each FAIL on its old count first): `hold` 21 (423 entities), `PhysicsSystem` 47 and `layoutSweep` 38 (physics-lab 179 bodies, 281 colliders), `stationZones` 104 (710 placements; e2e stand zones added)                                                                                                                                                                     | PASS                                                                               |
| `stock` 15 (FAIL first: C1's feet 2 → 3; then D4's ammeters 1 → 2 and the N4-B shelves added), `StockSystem` 30, `WallScreenSystem` 15 (FAIL first: Ohm's ammeter take now also names the current balance's, the slot they share; a case for the three added), `TabletSystem` 20, `activeStation` 7, `InterchangeablePieces` 1                                                              | PASS                                                                               |
| `content` 50, `strings` 4, `catalog` 8, `labPack` 8, `assemblySchema` 12, `Game` 44, `residency` 24, `StationHistory` 4, `PhysicsBenchStations` 10, `quality` 39, `cues` 16, `physicalLab` 10, `physicalLabContent` 8, `benchContent` 5                                                                                                                                                     | PASS (content and strings after the last content change, the others before it)     |
| `OhmsLawStation` 14 (shares the ammeter slot), `CollisionsStation` 12 and `NewtonStation` 14 (share the feet slot), `ResonanceStation` 9, `PendulumStation` 15, `StationSystem` 17, `HandleSystem` 8, `assembly` 8, `WorkspaceStation` 11, `BenchStation` 4                                                                                                                                 | PASS (before the last content change: the magnet pair's mount moved onto the yoke) |
| `ExperimentView` 2, `WorldRenderer` 13, `stockView` 3, `touchOffers` 7, `physicalPrompts` 6, `continuePose` 11, `persistence` 30, `saveSlots` 5, `runHistory` 16, `experimentRuns` 79, `questions` 2 + 5, `workedExample` 4, `decor` 173, `worldPreparation` 6, `InventorySystem` 16, `ProcedureSystem` 21, `progress` 7, `pause` 6, `frameCap` 3, `ExperimentSession` 20, `measurement` 34 | PASS (before the same change)                                                      |
| `npx tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                          | PASS                                                                               |
| `npx eslint` and `npx prettier --check` on every changed file                                                                                                                                                                                                                                                                                                                               | PASS                                                                               |
| `npx playwright test --list e2e/magnetic-force.spec.ts e2e/induction.spec.ts e2e/ac-generator.spec.ts e2e/physics-benches.spec.ts e2e/practice-rooms.spec.ts --project=dev`                                                                                                                                                                                                                 | PASS (they load)                                                                   |
| `npx playwright test --list e2e --project=dev`                                                                                                                                                                                                                                                                                                                                              | PASS: 191 tests in 81 files                                                        |
| The whole unit suite, `npm run check`                                                                                                                                                                                                                                                                                                                                                       | NOT RUN (one file at a time on the shared machine)                                 |

### e2e (written blind, NOT RUN — the lead's lane)

```
npx playwright test e2e/magnetic-force.spec.ts
npx playwright test e2e/induction.spec.ts
npx playwright test e2e/ac-generator.spec.ts
npx playwright test e2e/physics-benches.spec.ts e2e/practice-rooms.spec.ts
```

- `magnetic-force.spec` (new): the fine balance, turntable, U-magnet, 8 cm loop and supply from H4,
  the ammeter from D4 (the slot hands out Ohm's first: `pieceFor`), tare by three left clicks,
  3 A (F), switch on (E), F and the balance's Δm read, reload.
- `induction.spec` (new): the foot from C1 round the hall's west side, the 800-turn coil and the rest
  from H3, level (F ×4), 1 m/s (E), the carriage taken hold of against the launcher and let go,
  both peaks read on the logger, reload.
- `ac-generator.spec` (new): the 0.5 T pair and the coil from D4, the motor, sensor and logger from
  H3, the coil dragged onto the centre, 300 turns (E ×2), 2 Hz (F ×2), motor on, E₀ and E read,
  reload.
- `physics-benches.spec`: the magnetic force's and induction's desk entries removed.
  `practice-rooms.spec`: the Physics hall has no desk station there any more (the generator's case
  went with its desk).

Aim points come from the items' mounts (`onApparatus`), the shelves from the stock's own layout,
the stand points from `stationZones` (zones added for them, cabinet H and the walks).

### Defaults chosen (the lead's, for Phú)

- **Fixed work positions** (N2-1, as N3-D): each apparatus base stays on its bench where its desk's
  station stood; only its pieces are in the cabinets.
- **Magnetic force — the angle** by a protractor turntable under the U-magnet (N0's "angle holder"):
  it turns the field against the fixed wire (what the rig always drew), so a long wire never
  crosses a pole at 30°. **The resolution** is the balance chosen (0.01 g or 0.001 g): a balance's
  own knob is its tare, and a piece turns one thing. **The supply** is current-controlled, its knob
  the model's 1/2/3 A; the ammeter (required, in series) reads I. Taring is a knob turned, ±0.5
  click (it starts 3 clicks off).
- **Induction — a horizontal track and a spring launcher**, not N0's drop tube: the model moves the
  magnet at a steady speed, which a coasting carriage on a level low-friction track does and a
  dropped magnet does not (it accelerates); the apparatus was always this track. The tube's
  "vertical" adjustment became the track's **level** (its screw foot, the air tracks' item). The
  pole first: the bar magnet turned round in its cradle. The galvanometer is the track's own
  (`instrument: "track"`, as the lever's pointer): the current needs no extra piece, the emf the
  sensor and logger.
- **AC generator — field presets added** to the definition (0.05, 0.2, 0.5 T: three magnet pairs;
  only a preset may be a piece; the range, the step, the default 0.2 T and every worked example's
  value unchanged or in range). **The turns** by a tapped coil (a tap every 50 turns: the model's
  whole step grid). The kit's own centre-zero voltmeter and bulb stay drawn (wired through the
  brushes); the tablet's readings come only from the voltage sensor and logger (NΦ from the logger,
  which integrates the sensor's emf).
- **Required instruments**: the balance and the ammeter; both voltage sensors and loggers — each
  is its experiment's reading. None is optional.
- **Reuse** (interchangeable, one item and one kind): Ohm's `board-ammeter`, the air tracks'
  `air-track-foot`, the `data-logger`. New: the voltage sensor (2), the magnetism kits.
- **Shelves**: D4 as far as it fits, then H3/H4 (see Shelves used).

### Limitations and next steps

- **e2e written blind, NOT RUN.** First moves no spec had made: a screw clicked on a fitted
  instrument (the balance), a release drawn back on a bench apparatus whose rig draws it (the
  carriage), a coil slid as an adjustment along an axle.
- **Cabinet H** holds the magnetism kits on H3/H4 under a sign that says RADIOACTIVITY: the
  integrator's call (a second D cabinet, or the sign). **D4** is now 1.51 of 1.56 m: N4-A's pieces
  need other shelves, and if N4-A adds meters to D4's ammeter slot, positions there are recomputed
  on the merge (`stock.test`).
- **Merge notes**: `items.json` and `lab-placements.json` gain entries in blocks of their own (no
  `strings.json` change); the layout counts (`hold`, `PhysicsSystem`, `layoutSweep`,
  `stationZones`) need summing with N4-A's desks.
- Looks: the new pieces are plain boxes (the item visuals); the current balance's ammeter has no
  needle and the balance no digits (the readings are on the tablet and the results panel); drawn
  pieces (the loop, the U-magnet, the coils, the carriage, the magnet pair) are aimed at by their
  item boxes at their mounts — the magnet pair's box sits on the yoke under the coil so the coil
  can be aimed at.
- The AC generator offers three fields of the model's ten steps (the pairs); N0's "coil (50–500
  turns)" is one tapped coil.
- `docs/experiments.md` and N0's table still describe these three at their desks (the lead's docs).

## Integration (`feat/n45`, the N4–N5 integrator)

`feat/n45` (from `feat/n3` 67ef1b4: the N3 integration and its two leftovers fixed) merges both N4
branches and the three N5 branches, then fixes the shelves and does the lead's three defaults.
This section has the N4 side; the merges of N5, the booth, the shared checks and the e2e list are
in `docs/phase-n5-report.md` (Integration). Commits: c325e5c (merge N4-A: no conflict), 25cf10e
(merge N4-B), 07548cd (shelves, cabinet H's sign), e5ad264 (the meter faces), 3b67618
(grade12-benches: the current balance's needle gone since N4-B).

### Merges: conflicts and how they were resolved (N4)

- **`voltage-sensor`**: both branches added the item (N4-A for the capacitor, N4-B for induction
  and the generator), same id and tag, different size and text. One item (N4-B's size and mass),
  one description (en, vi) covering the capacitor, a coil and a generator's brushes: the three
  sensors are interchangeable (one item, one workspace-piece kind) and share H3's slot.
- **`items.json`, `lab-placements.json`**: merged by id (`merge-json.cjs`), no other clash.
- **Counts** (`hold`, `stationZones`, later `PhysicsSystem`, `layoutSweep`): summed from both
  sides' differences to the base, then checked by runs (each PASS at the summed value).
- **`stock.test`**: D4's ammeters 4 (Ohm's, power's, the cell EMF's, the current balance's),
  voltmeters 3; H3's voltage sensors and loggers 3 each. **`WallScreenSystem.test`**: Ohm's take
  steps tick when any of D4's interchangeable meters leaves (both branches' comments, one test).
- **Generic tests** stay on N4-A's Chemistry galvanic desk (`Game`, `StationHistory`, `Peers`,
  `content`, `assemblySchema`); no Physics desk is used by any of them.

### Shelves (N4)

D1 3 supplies, D2 R1 and R2, D3 4 lead sets, D4 Ohm's and N4-A's switches and meters with the
current balance's ammeter (4 ammeters, 3 voltmeters, 3 switches) and the generator's magnet pairs
and coil; **H1** the capacitor's own parts (resistors 1/2.2/4.7 kΩ, capacitors 470/1000/2200 µF,
the two-way switch, the current sensor) beside the decay counter — H3 overflowed with both
branches' kits (the capacitor's capacitors, switch and current sensor did not fit: `stock.test`
FAIL `index.problems`); H2 the cells and the rheostat (with the decay's source and tongs); H3
induction's coils, launcher, carriage and magnet, the generator's motor, the three voltage
sensors and three loggers; H4 the current balance's kit; A1 the capacitor's stopwatch in the
stopwatch slot; C1 induction's foot in the feet slot. The capacitor's board, description and
workspace slots name H1 (en, vi). Positions of every shared slot recomputed with `stock.ts`'s own
layout (`stock.test` PASS).

**Cabinet H's sign** (the lead's default 1): "CABINET H / ELECTROMAGNETISM · RADIOACTIVITY", vi
"TỦ H / ĐIỆN TỪ · PHÓNG XẠ" (`phys-cabinet-sign-h`, the drawn sign's label: it fits its line by
itself).

### The meters' faces show the run's readings (the lead's default 2)

A board meter's face showed the circuit system's own solve (leads 0.02 Ω, the ammeter's 0.1 Ω, the
switch's 0.005 Ω), not the run's ideal reading: some 13 % less current for the cell EMF at 1 Ω,
~1 % for electrical power, < 0.1 % for Ohm's law. Now, while a station's run is running or its
completed run is shown, `CircuitView` asks `StationSystem.boardMeter(board, index, out)`: for a
meter on the board of a station whose run that is, plugged in as one of the station's pieces
(interchangeable: any station's meter serves the board it is on) and wired where its step puts it,
it writes the run's own value — `run.value(variable)`, the value the tablet and the results show,
never adjusted — of what that piece reads, found from the definition (data, cached per definition):
its first measurement, else result, whose `instrument` is the piece and whose unit is the meter's
(A, V). Otherwise (no run, a reset, a stopped run, a meter not wired where its step says) the face
keeps the circuit system's live value. The display still shows the reading at the meter's range
(`meterText`). Nothing is allocated per frame (map lookups, a loop over the station's steps, one
reused `Reading`). New case in `CellEmfStation.test`: at 1 Ω, no run → the faces are the circuit's
(`boardMeter` false, also for the rheostat); every frame of the run the ammeter's and voltmeter's
faces equal `run.value('current')`, `run.value('voltage')`; completed, they equal the record's I
and U (E/(R + r) written out) while the circuit's own solve is 80–90 % of that current; after
RESET the circuit's again.

### Leftovers (N4)

- A completed run is shown on the faces even after K is opened again (as asked: "a completed run
  shown"); a stopped run's faces go back to the circuit (the switch open reads 0).
- The current balance's ammeter is a fitted piece, not a board part: it has no face (as N4-B).
- e2e NOT RUN (the list is in the N5 report's Integration).
