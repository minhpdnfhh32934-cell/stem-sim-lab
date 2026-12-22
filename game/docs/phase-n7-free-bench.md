# Phase N7 — the free bench (2026-12-03)

Phú (2026-12-03): "phải làm bàn trống và người dùng có thể cầm từng thiết bị thí nghiệm ra để làm" —
the O-bench starts **empty**; every experiment's base apparatus is stored and **carried out** like its
pieces, set down at a free place on a bench, and the experiment is assembled there.

After N2–N5 every Physics experiment is worked by hand, but each station's **apparatus** (the base the
pieces are fitted on: a track, a work mat, a lever stand) still stands at a fixed place on the O-bench.
N7 makes the apparatus portable. Models, inputs, results, the honesty rules and D5/Q1 are unchanged.

## 1. What moves, what stays

| Group                                 | Apparatus                                                                                                                                                                                                              | Where it is kept                                                     | How it is carried                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------- |
| Tall or heavy rigs                    | pendulum stand (45 kg), drop tower (30 kg), spring stand (25 kg), Atwood machine (tall pole)                                                                                                                           | stay **fixed** in the tall-rig corner, as in a real lab              | —                                      |
| Long (1.5–1.8 m)                      | air-track-pulley, air-track, energy-track, photogate-rail, optical-bench, double-slit-bench                                                                                                                            | a **long-item rack** on a hall wall (horizontal cradles)             | in both hands, level ("long" handling) |
| Medium                                | ripple-tank-bench, pressure-tank, ac-generator, projectile-launcher, incline-ramp, whirling-apparatus, buoyancy-rig, string-vibrator, resonance-tube-rig, oscilloscope-bench, electric-field-display, resonance-rig, … | **deep shelves** (open floor units beside the cabinets, ~0.6 m deep) | upright                                |
| Small (≤ ~3 kg, fits a cabinet shelf) | work mats and baseboards, lever, force board, current balance, induction coil, boyle syringe, calorimeter, ice funnels, decay counter, gas column, ray-optics and mirror boards, …                                     | cabinets A–H (G in the booth), like the pieces                       | upright / set-down                     |

The split is data: an apparatus item gains `portable` (with its storage), the fixed ones don't. Exact
membership is decided from each item's mass and box when building it (carry limit 15 kg; a cabinet
shelf holds ≤ 0.33 m deep).

## 2. Engine (one change, made general)

The projectile launcher (D2) already is a carried station: its station reads the launcher's frame at
load/RUN, and pieces fitted on a carried apparatus follow it (N3-A). N7 makes that the rule for every
portable apparatus:

1. **Station follows its apparatus.** Station id stays the apparatus entity id. Everything derived
   from the apparatus pose is recomputed when it moves (on set-down, on load): mounts (already in the
   apparatus frame), the bench footprint and work points (`activeStation`), aim boxes, the rig's
   drawing anchor, colliders (the dynamic body). Nothing is recomputed per frame; no allocation per
   frame.
2. **Carrying.** Picking an apparatus up is refused while a run is running ("Wait until the run has
   finished."). Fitted pieces come with it (N3 rule) — or, when that is not physical (wired boards),
   picking up is refused until they are taken off, with the reason. A new `long` handling carries a
   long item level in both hands without blocking the view; hold sweeps treat it as its box.
3. **Setting down on a bench.** Set down at the aim on a bench top: the apparatus **snaps** to the
   nearest free **work position** within 0.4 m (positions are data on bench items: the O-bench's 20,
   the booth's benches, side benches), squared to the bench edge and level. A taken position refuses
   ("Another experiment stands there."). Elsewhere (floor, a trolley) it is a plain set-down; the
   experiment can be assembled anywhere it stands upright, as the launcher can.
4. **Storage.** The stock gains two storage kinds besides cabinet shelves: a **long rack** (cradles)
   and **deep shelves**; taking and putting back work as for pieces (`StockSystem`), slot rules
   unchanged (one item and kind per slot).
5. **Saves.** The apparatus pose is saved like a carried launcher (generalise `ContainerSave`'s
   tracking to every portable apparatus). Old saves (≤ v15) keep each apparatus where it stood: a
   migration (SAVE_VERSION 16) writes its old O-bench pose into the save, so a Continue finds the
   player's assembly as it was. New games start with the O-bench empty.
6. **Guide and wall screen.** A by-hand experiment's first step becomes "take the base from <store>,
   set it at a free place on the bench"; the wall screen outlines the store and then free positions.
   Instructions boards stay on the walls/boards near the stores, not at fixed bench places.

## 3. Content

- Remove each portable apparatus's fixed placement on the bench; place it in its store (positions
  from the stock's own layout). The fixed tall rigs keep theirs.
- Benches get `workPositions`; the O-bench ring keeps its 20, the booth's benches theirs.
- Boards and descriptions (en/vi) name the store of the base.

## 4. Tests and e2e

- Unit: a station carried from its store to a bench position and back, its mounts, readings, active
  station and footprint following; snapping and refusals; long handling through a doorway; save and
  Continue keep its place; the v15→v16 migration.
- e2e: a new spec takes a base from the long rack and one from a cabinet, sets them down, assembles and
  runs. Existing by-hand specs start from saves that place the base where it stood before N7
  (`e2e/byHand.ts`), so they keep testing what they test.

## 5. Delivery

N7a engine + three proofs (air-track-pulley: long; ohms-law's work mat: small; lever: cabinet) —
N7b content for every other portable apparatus — N7c e2e. Each step: unit tests one file at a time,
tsc/lint/format, e2e in the lead's lane.

## 6. N7a as built (2026-12-03)

Phú's changes to §2 are in: rotation is **free**, with the mouse wheel in 15° steps (`TURN_STEP`), on
what is held or on a portable apparatus set down and aimed at; there is no "squared to the bench
edge". A bench set-down snaps to the nearest free work position within 0.4 m (`WORK_SNAP_M`) and
keeps the heading the player gives it; a taken position is refused.

### Engine

| Part            | Where                                                       | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Item schema     | `gameplay/item.ts`                                          | `portable: { store: cabinet \| rack \| deep }` (needs a dynamic body, `grab`, handling `upright` or `long`); `storage: rack \| deep` (an open store: static, its `colliders`' flat panels are its shelves); `stowed` (the box it takes in a store: a mat rolled, a board on its edge); `workPositions` (on a static bench, inside its top); `handling: long`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Holding         | `interaction/hold.ts`, `physics/PhysicsSystem.ts`           | `long`: carried level at `LONG_CARRY_HEIGHT` (1 m), its length along the view (`longHeading`: through a doorway end first), standing upright like `upright`. `turnHeld(rad)`: the held heading grows by a step. `turnBody(id, rad)`: a free dynamic body at rest turned where it stands, refused when, turned, it overlaps anything but what it stands on; it settles to 0.0005 rad of its step (steps add up exactly), then `ObjectSettled`. Set-down planning snaps a portable apparatus to a bench's work position (`workPlaceAt`; `place` in the plan) and asks `PlaceTaken` (StationSystem's rule, `setPlaceRule`).                                                                                                                                                                                                                                  |
| The wheel       | `InteractionSystem.turn`, `Hud`                             | Held: turns it. Empty hands, aimed at a portable dynamic apparatus: turns it unless a guard refuses `rotate`. It returns whether the wheel was taken for a turn, and then the hotbar does not step: **the turn takes precedence** while holding or aiming at a rotatable item (the controls panel says so). One step per wheel event.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Stations        | `StationSystem.ts` (section "Phase N7")                     | A stored base is no entity, so its station is not there until it is taken out: `spawned` → `attachLate` (made as `attach` makes one: its pieces bound, the board and controls it is worked from, its bench, the pieces placed for it, refit). Put back (`despawned`): the station goes (`drop`). Lifted (`ObjectGrabbed`): on no bench, `atWork` false. Set down or turned (`ObjectSettled`): `settled` recomputes its bench and its room neighbours' (`findBench`, `relocateRoom`), `atWork` (`workPositions.ts`), a launcher's frame (`aim`) and its fitted pieces' poses — once per move, nothing per frame, no allocation per frame. Mounts stay in the apparatus frame; pieces fitted on a dynamic apparatus are posed with it every frame (D2's `movesWith`, unchanged). `stationAlong` and `activeStation` read the live pose.                     |
| Refusals        | `StationSystem.guard`, `carryBlock`, `storeBlock`           | `grab` and `rotate` of an apparatus whose run goes (or a launcher's ball in flight): "Wait until the run has finished." Carrying: what is fitted on it comes along (N3-A), except a piece on its own mount that stands **beside** it (a mount more than 5 cm outside its box: the air track's pulley at the bench end, its blower): "Take the {piece} off first: it stands beside it." **Wired boards: refused.** A station with a circuit is not carried with anything fitted ("Take the circuit apart first: a wired board is not carried."): the circuit system's leads and parts belong to the board and are never moved with a mat. It goes back into its store only with nothing fitted ("Take its pieces off first.", `StockSystem.keeps`). A taken work position: "Another experiment stands there." No room to turn: "No room to turn it there." |
| Taken positions | `StationSystem.placeTaken`                                  | A station's apparatus on that bench's top whose box covers the position, or whose centre is within 0.4 m of it; a carried one is on none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Orphan pieces   | `StationSystem.heldPiece`, `adopt`, `partRole`              | In a new game a piece placed for a stored base's station (the air track's foot, Ohm's law's ammeter: a slot hands out its first in stock) has no station; offered to another station's apparatus it is adopted as that station's piece of the same item (N3's interchangeable rule); a part on a board serves that board's station by its item. Adopted on the prompt, it stays bound while out of its stock.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Stock           | `storage/stock.ts`, `StockSystem.ts`, `render/stockView.ts` | `StockShelf.kind`; open stores have no doors to open; slots lay out `stockSize` (stowed); the view draws a stowed item as its stowed box (no prop, no bench frame). One item and kind per slot, unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Stores          | `items.json`, `props/storage.ts`                            | `long-rack` (2 × 1.5 × 0.3 m, cradles L1–L3, on the hall's north wall at x 11.5) and `deep-shelf` (1.6 × 1.8 × 0.6 m, shelves S1–S3, at x 14.5, empty for N7b); `longRackLayout` and `deepShelfLayout` are the one source of their colliders (tested).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Saves           | `persistence/containerSave.ts`, `phaseN7.ts`, `saveData.ts` | A portable apparatus's pose (position and heading) is kept as a carried launcher's (`kept`); the scene offset comes from the world's room (`World.room`), right for one spawned out of a store. `SAVE_VERSION` 16: `placeBasesAsBefore` writes each N7a base's old O-bench pose and `stock.out` into an older save, and puts Ohm's law's baseboard out of its stock (back on H2 unless the save has it fitted). New games start with the O-bench's three places empty.                                                                                                                                                                                                                                                                                                                                                                                    |
| Guide           | `storage/guide.ts`                                          | A by-hand station whose placement names a shelf and whose item is portable starts with `take.base` ("Take {piece} from {store} ({shelf}).", outlining the store, done on `stock.out`) and `place.base` ("Set {piece} at a free place on a bench: it snaps to the place, the mouse wheel turns it.", outlining the benches with a work position no apparatus stands at in the data, `freeBenches`, done on `atWork`). Its equipment lists the base with its shelf. Data-driven, never by id.                                                                                                                                                                                                                                                                                                                                                               |
| Debug           | `ui/DebugPanel.ts`                                          | The Dynamic lines show each body's heading (`yaw N°`), for e2e.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Fitting         | unchanged API                                               | E at the aim → `PieceRequested` `attach` → `pieceBlock` / `fit` (`attachPlan`): the one fit API N8's detailed fitting builds on. No new F-key use.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### The three proofs

| Experiment         | Base                                                                                                            | Store                                                                                                     | Carried   |
| ------------------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------- |
| newtons-second-law | `air-track-pulley` (6 kg)                                                                                       | long rack, L1                                                                                             | `long`    |
| ohms-law           | `circuit-work-mat` (1 kg; the item is shared: power's and EMF's mats are portable too but stay at their places) | cabinet E, E4, rolled `[0.62, 0.13, 0.13]`; its `circuit-baseboard` on its edge in H2 `[0.5, 0.36, 0.03]` | `long`    |
| moment-of-force    | `lever-balance` (3 kg)                                                                                          | cabinet F, F4                                                                                             | `upright` |

Every lab bench has one work position at its middle (`lab-bench.workPositions`): the ring keeps N1's
20 places (17 taken by fixed apparatus; the lever's, the air track's and Ohm's law's free). The
boards (en/vi) name each base's store; their placements did not move (see Limitations). The mat and
its baseboard are last in the hall's placements, so the pieces already on E4 and H2 keep their places.

**Choice — the lever in a cabinet.** Upright, its box (0.7 × 0.48 × 0.12 m) is taller than a cabinet
shelf's 0.474 m clearance; lying down it is deeper than a shelf. It is kept with its post unscrewed
from its base (`stowed` 0.7 × 0.06 × 0.16 m, said in its description; screwed in as it is taken out —
an AFFORDANCE, no assembly step). The alternative is the deep shelves (Phú to choose).

### Tests

Unit (one file at a time): `FreeBench.test.ts` (a new game: the bases stored, no station; the lever
taken out, set at a free place, turned by the wheel with its bar, assembled, run and read; turning
and carrying refused while it runs; carried with its bar, not put back with it; a taken place
refused; the air track carried level from the rack, turned a quarter turn and set along a bench, a
save and Continue keep its place and heading; an orphan piece serves another station);
`persistence.test.ts` (v15→v16, and every older save upgraded through it); `stock.test.ts`;
`WallScreenSystem.test.ts` (the take-and-place steps); `props/storage.test.ts`. The station,
tablet, active-station, handle and interchangeable tests start from `basesAsBefore`.

e2e: `withBasesAsBefore` (byHand.ts) writes the v16 migration's state into a save; lever, newton,
hand-slide and ohms-law start from it (ohms-law also takes its baseboard from cabinet H). New:
`free-bench.spec.ts` (written blind: the air track from the rack and the lever from cabinet F, set
down, turned with the wheel, the lever assembled and run). Only `--list` was run.

### Limitations

- Station data follows **set-downs, turns and loads** only: an apparatus pushed by the player's
  capsule or knocked by a body is not re-read until it is next set down or turned.
- The boards (`*-instructions`) still hang above the three benches the bases stood on; a base set at
  another bench is still "worked from" its board there (`activeStation`'s work points). Move them to
  the stores in N7b.
- Aiming at a fitted piece (not the apparatus itself) with empty hands, the wheel keeps its hotbar
  use: only the apparatus turns.
- `place.base` outlines whole benches; free positions are not drawn as markers yet.
- Power's and EMF's work mats are portable (the item is shared) but stand at their placements with no
  shelf: they can already be carried; N7b stores them.
- No e2e was run (the lead's lane); `free-bench.spec` is blind.

### Recipe for N7b (each other portable apparatus)

1. **Item** (`items.json`): `physical.body: "dynamic"` with friction, restitution and damping like the
   N7a bases', `handling: "long"` (1.5 m or more) or `"upright"`; add `"grab"` to `interactions`;
   `portable: { "store": "rack" | "deep" | "cabinet" }`; `stowed` if it lies otherwise in its store.
   Check its mass (15 kg at most) and, for a cabinet, a stored box under 0.474 m high and 0.33 m deep.
2. **Placement** (`lab-placements.json`): add `"shelf": "<L|S|A–H><n>"` and set its position to the
   stock's own (`stock.test` "seeds its placements" fails until they agree; put the placement last in
   its room's list if its shelf already holds pieces, so they do not move).
3. **Snapshot**: add its old pose (its centre: placement y + half its box's height; the rotation of
   its `rotationY`) to a new `phaseN7` list and a v17 migration (a copy of v16's step with the new
   ids: v16 saves exist); pieces that lay on its bench go out of their stock there too.
4. **Mounts beside it**: a mount more than 5 cm outside its box makes carrying refuse until that piece
   is off — right for a pulley clamped to the bench; move a mount onto the apparatus if it rides on it.
5. **Boards**: name the store in the instructions (en/vi); move the board's placement to the store's
   wall (update `stationZones` and the station tests' board points).
6. **Tests**: its station test's `lab()` calls `basesAsBefore` (once the snapshot has it); the counts
   (hold, PhysicsSystem, layoutSweep, stationZones) drop by one body each; its e2e spec's save goes
   through `withBasesAsBefore`.

## 7. N7b as built (2026-12-03)

Every other portable apparatus of §1 is kept in a store and carried out (30 in all). `SAVE_VERSION` 17.
Method per the N7a recipe (item, placement with `shelf`, v17 snapshot, mounts beside, boards' texts,
tests), one commit per group: `5cfa0ba` (air track, energy track), `eb951ab` (ramp, optical bench,
double-slit bench; rack M), `22a0963` (whirling apparatus, generator, pressure tank, launcher, photogate
rail; deep units T and U), `8c0b04f` (buoyancy rig and the booth's and bay's rigs), `adecd4d` (seven small
apparatus; cabinet I), `d463014` (the three work mats and baseboards; the booth's boards and gas column)
and the closing commit (tests, this section).

### What went where

| Store (shelf)                | Apparatus (experiment)                                                                                                                                                                                                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Long rack L (L2, L3)         | air track with two gliders (collisions), energy track (mechanical energy); `long`. L1 is N7a's air track.                                                                                                                                                                                                                                         |
| Long rack **M** (M1-M3), new | incline ramp (the bay's), optical bench and double-slit bench (the booth's; the latter `stowed` 1.9 x 0.14 x 0.22: screen and slit holders unscrewed); `long`. At x 6.4 on the north wall, beside cabinet C.                                                                                                                                      |
| Deep shelves S (S1-S3)       | S1 whirling apparatus (`stowed` 0.9 x 0.3 x 0.5, arm unscrewed) and AC generator; S2 pressure tank (`stowed` 0.8 x 0.5 x 0.3, gauge arm off) and projectile launcher; S3 photogate rail (1.1 m, flat: `long` handling, but it fits a shelf, so no rack cradle).                                                                                   |
| Deep units **T**, **U**, new | T1 buoyancy rig (`stowed` 0.45 x 0.5 x 0.25) and the booth's oscilloscope bench, T2 string vibrator (`long`), T3 electric-field display; U1 ripple tank (`stowed` 0.9 x 0.3 x 0.5), U2 resonance tube rig (lying, `stowed` 1.05 x 0.3 x 0.5), U3 the bay's resonance rig (lying, `stowed` 0.9 x 0.2 x 0.5). At x 16.4 and 18.1 on the north wall. |
| Cabinet **I**, new (I1-I4)   | I1 force board (`stowed` 0.7 x 0.33 x 0.12, folded) and current balance; I2 induction coil and decay counter; I3 calorimeter, ice funnels and Boyle syringe; I4 the power, EMF and capacitor work mats (rolled, `stowed` 0.62 x 0.13 x 0.13). South wall at x 6.0, with its sign and four shelf labels.                                           |
| Cabinet E (E2)               | the power, EMF and capacitor baseboards, on edge (as Ohm's, in H2).                                                                                                                                                                                                                                                                               |
| Cabinet G (G4), the booth's  | ray-optics board and plane-mirror board (on edge, `stowed` 0.38 x 0.38 x 0.075 / 0.08), gas column (Charles).                                                                                                                                                                                                                                     |

Fixed, as in §1: the pendulum stand, drop tower, spring stand and Atwood machine. The Chemistry and
Biology halls' apparatus are **not** converted: §1's list is the Physics hall's, and their stores are
another design (recorded, not done).

### Decisions

- **Stores per room.** A station is its apparatus's _placement's room_: it is active, finds its bench
  and takes a work position only there. So a bay or booth apparatus keeps its placement (and entity id)
  in its own room, its position unchanged (content keeps a placement inside its room; the stock draws it
  at its shelf), and is stored in the hall's stores, as their pieces already are; it is worked at its own
  room's benches, carried through the door (the booth's is 2 m wide, long items go end first). Only the
  booth's three small apparatus have a store in the booth (cabinet G). An apparatus carried to another
  room's bench is simply set down there, working nothing.
- **New stores** because the N7a ones ran out: rack M, deep units T and U, cabinet I (cabinets A-H had
  free widths of 0.0-0.6 m on fragmented shelves). Same layout code and items (`long-rack`,
  `deep-shelf`, `phys-glass-cabinet`; new sign and label items for I); the rack's and the deep shelf's
  texts say the hall's units are lettered. A placement stays last in its room's list, so no existing
  piece moved (`stock.test` "seeds its placements" holds).
- **`stowed` boxes** are the lever's idea again (a post unscrewed, a mat rolled): said in each item's
  description (en, vi), an AFFORDANCE with no assembly step; the carried box is the item's own.
- **Mounts beside** (a piece lying on the bench, more than 5 cm outside the box: carrying refuses until
  it is off, "Take the {piece} off first: it stands beside it."): the ramp's data logger, the generator's
  logger, the launcher's tape and camera, the string vibrator's and resonance rig's signal generator, the
  ice funnels' supply and timer, the decay counter's timer, the gas column's thermostat. None was moved
  onto its apparatus. A station with a circuit (the mats) is not carried with anything fitted.
- **Short lab bench** (the booth's ripple and mirror benches) got its one `middle` work position, as the
  long bench has.
- **Launcher**: already a dynamic carried body (N3/D2); it keeps its physical numbers and gains
  `portable` and a shelf; a v16 save's launcher out on the floor stays where it was left.
- **Whirling apparatus** is 0.9 m deep on a 0.8 m bench: it settles a little off its place (tested to
  0.15 m), as it overhung the bench before.
- **Old saves.** `PHASE_N7B_BASES` (30 bases: old pose = placement y + half the box, rotation from
  `rotationY`) and `PHASE_N7B_STOCKED` (the three baseboards) in `persistence/phaseN7.ts`; `saveData.ts`
  v17 (`from: 16`) writes them with `placeN7bBasesAsBefore`; `placeBasesAsBefore` stays N7a's v16 step,
  `placeAllBasesAsBefore` is both (e2e `withBasesAsBefore`, tests' `basesAsBefore`). A pose the save
  already has is kept.
- **Boards not moved (deviation from the recipe's step 5).** Their texts (en, vi) and descriptions now
  name each base's store and shelf, but their placements still hang above the O-bench's, the bay's and
  the booth's benches. Moving them needs a board-wall layout (about 30 boards; the north wall is full of
  stores) and changes every by-hand e2e spec's start point (`labSave(stand, boardFace)`), which cannot be
  run in this lane: left for N7c with the e2e pass, as one change. (A bay or booth board could not leave
  its room anyway: a station's board is a placement of its own room.)
- **Layout rules** (`world/layout.ts`): a placement on a shelf is checked at its `stowed` box and an open store as its posts and boards (hollow, like a cabinet), as N7a's stowed items needed (P3a failed for the whirling apparatus and a mat otherwise). `layout.test` P4 and its two well-formed-layout cases still fail on older piece overlaps (springs, vanes, the Charles tubes: N3/N5 pieces placed at their benches), not on N7b: FAIL, not fixed here.
- Not done: markers for free places (N7a's limitation), Chemistry/Biology apparatus, boards.

### Tests

Unit, one file at a time, gated on free RAM (`sh .../memgate.sh 2.5 && npx vitest run <file>
--testTimeout=90000`): `stock.test.ts`, `StockSystem.test.ts`, `WallScreenSystem.test.ts` (the
take-and-place steps for every base), `persistence.test.ts` (v16 to v17, and older saves upgraded through
it), `FreeBench.test.ts` (all 30 stored, taken out with their station and put back; a medium apparatus
carried from the deep shelves and set at a bench), `stationZones.test.ts`, `layoutSweep.test.ts`,
`PhysicsSystem.test.ts`, `hold.test.ts`, `apparatusExtents.test.ts`, `physicalLab.test.ts`,
`InventorySystem.test.ts`, and the station tests of every converted experiment, each starting from
`basesAsBefore` (`circuitBench` uses `basesAsBefore(game, 'n7b')`). Counts (hall bodies, colliders,
entities, zone placements) follow the stores: minus the N7b bases, plus the rack, deep units and cabinet.
`physicalLab.test` had a stale save-version and kept-poses expectation (failing since N7a): it now reads
`SAVE_VERSION` and the kept bases.

e2e: only `--list` run. Specs that now start from `withBasesAsBefore` (to run): collisions, energy-track,
inclined-plane, optics-booth, physics-benches, whirl, ac-generator, liquid-pressure, measuring-speed,
projectile-by-hand, buoyancy, sound-frequency, standing-wave, speed-of-sound, electric-field, resonance,
force-board, magnetic-force, induction, radioactive-decay, specific-heat, latent-heat, boyle, capacitor,
cell-emf, electrical-power, mirror, refraction, charles. Not touched, may need a look: practice-rooms,
cabinets, wall-screen, free-bench (blind), topics.
