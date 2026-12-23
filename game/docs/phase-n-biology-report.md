# Phase N (Biology) report — the Biology hall, N0 and N1 (2026-12-01)

Branch `feat/biology-hall` (from `main` c7ab4ac). Plan and per-experiment table:
`docs/phase-n-biology-hall-plan.md`; drawing: `docs/plans/biology-hall.svg`. The Physics hall
contract (`docs/phase-n-physics-hall-contract.md`, Phú's D1–D10) is applied to Biology in spirit.

## N0 — on paper

A hall of 25 × 18 m, 5.5 m high (`biology-lab`), and a glazed greenhouse of 8 × 10 m beside it
(`biology-annex`, renamed), in place of today's two 20 × 15 m rooms. Cabinets A–F on the north
wall (microscopes; slides and stains; glassware; measuring instruments and the tablets' dock;
reagents; models and genetics kits), the fridge G and incubator H on the south wall, today's
specimen cabinet I; the O-bench of 12 × 8 m with its lift-up flap in the west side and 30 work
positions (outside 1–16, inside T1–T14, numbered as Phú chose for Physics); the wall screen across
the south-east corner. The 21 experiments each with pieces and shelves, assembly and adjustments,
settings by hand, trigger, tablet readings and the notice when an adjustment is off. Open questions
Q1–Q5 for Phú (plan §5).

## N1 — built

What changed (content only, no code but the save migration and the run history map):

- **Rooms** (`rooms.json`): `biology-lab` x −20…5, z −7.5…10.5, 5.5 m high (was x −15…5,
  z −7.5…7.5, 4.5 m): the east wall and the hub door unchanged, the north wall unchanged (the
  Chemistry practice room 1.75 m beyond it), 3 m more south and 5 m more west. `biology-annex`
  becomes the greenhouse, x −28.25…−20.25, z −1.5…8.5 (was x −35.25…−15.25, z −7.5…7.5),
  "Greenhouse" / "Nhà kính". The glass double door between them kept (moved 5 m west with the
  wall). Lights: the hall's key in the middle and five fills (one more than the lab had, in the
  slot the smaller greenhouse freed: the north aisle in front of the cabinets), the greenhouse a key
  and a fill — the pool of 4 keys and 8 others is full with the hub, as before. The height: the
  key's cone must reach the corners at bench height within 75° (lighting tests); 5.5 m does for
  25 × 18 m.
- **Stations** (`lab-placements.json`), each moved as one rigid cluster (station, desk, dials,
  buttons, display, monitor, bench, board), by `layout.cjs` (a copy of the Physics lead's tool,
  adapted; overlap check against every other placement's box: none but the greenhouse door's own
  frame and leaves, as today):
  - O-bench, outside positions, desks outside: north 1–6 karyotype, cell division, protein
    synthesis, DNA extraction, Mendel's cross, food tests; south 7–12 plasmolysis, agar diffusion,
    logistic growth, population genetics, predator–prey, mark and recapture; east 13–14 heart rate,
    fermentation; west 15–16 transpiration, respiration, the flap's 1.8 m gap between them (open
    in N1: the hinged flap comes with N2's engine).
  - Along the walls, translated so each keeps its board on its wall: osmosis (5 m west, 5 m north:
    the west wall's north end), photosynthesis with its bench and the decor microscope (8.386 m
    east: the north wall's east end), enzyme in place (north wall), the digital microscope with
    its bench (3 m west, 3 m south: the south wall).
  - The seedling box (tropism) stays in the greenhouse, against its north wall.
- **Furniture**: cabinets A–F (`bio-cabinet-microscopes`, `-slides`, `bio-glassware-shelf`,
  `bio-cabinet-measuring`, `-reagents`, `-models`) and the incubator (`bio-incubator`), new items,
  closed decor with English and Vietnamese names, drawn by existing props (`cabinet-doors`,
  `glassware-shelf`, `refrigerator`); the plant shelf moved into the greenhouse with three more,
  and a potting sink; the microscopy island and its stools by the microscope; sink, fridge and
  specimen cabinet with the south wall. The wall screen is not placed (N2: a screen with no list
  behind it would be a fake).
- **Ids and the save**: 126 entity ids change room, all the practice room's eleven tables but the
  seedlings' (`biology-annex/<id>` → `biology-lab/<id>`, placement ids unchanged), and the plant
  shelf (`biology-lab/plant-shelf` → `biology-annex/plant-shelf`, decor: no state). The greenhouse's
  third light (`biology-annex/light-3`) is gone. **SAVE_VERSION 15** (`saveData.ts`): its own step
  `biologyHall` (from 14) renames the moved tables' entity states, container contents and carried
  placements, sends home every saved pose in the two rooms and stands a player in the Biology scene
  at its hub door; steps 12→13 and 13→14 are placeholders for the Physics and Chemistry halls'
  v13 and v14 (they change nothing here and are replaced on merge). **Run history**:
  `BIOLOGY_HALL_STATIONS` (`runHistory.ts`) brings a run kept under an old table id back under its
  new one.

Tests updated with the clusters' transforms: `stationZones.test.ts` (the workspace stations' zones
and stand points moved with them; a new zone keeps the flap's gap clear; 268 placements),
`apparatusExtents.test.ts`, `layoutSweep.test.ts` (85 bodies, 101 colliders: the eleven new
furniture solids; the greenhouse door's north side in the hall now free to probe), `layout.test.ts`
(the microscope on its moved bench), `residency.test.ts` (the hall's and greenhouse's bounds, a
walk to the new west wall), `catalog.test.ts`, the four workspace station tests and `hold.test.ts`
(stand points), `persistence.test.ts` (v15 and its migration test), `runHistory.test.ts` (the
relabel against the shipped hall). E2E: `osmosis`, `photosynthesis`, `microscope` and
`physics-benches` (the five biology benches) moved by the same transforms; `practice-rooms` now
also tests the tables in the hall (`-table` stations of `biology-lab`); `labs.bench.ts` (the
microscope stand point).

## Checks

| Check                                    | Command                                                                                                                                                                              | Result                                                                                                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Typecheck                                | `npx tsc --noEmit`                                                                                                                                                                   | PASS                                                                                                                                                                                                                                                               |
| Lint, changed files                      | `npx eslint <the changed .ts files>`                                                                                                                                                 | PASS                                                                                                                                                                                                                                                               |
| Format, changed files                    | `npx prettier --check <the changed files>`                                                                                                                                           | PASS                                                                                                                                                                                                                                                               |
| Unit tests, each touched file alone      | `npx vitest run <file>` for the 12 touched test files                                                                                                                                | PASS (each)                                                                                                                                                                                                                                                        |
| Unit tests, content-affected files alone | `npx vitest run <file>` for content, lighting, campus, doors, props content and labs, dress, fittings, propsWiring, biologyWorkspaces, EnzymeActivityStation, InventorySystem, books | PASS (each)                                                                                                                                                                                                                                                        |
| Full unit suite                          | `npx vitest run`                                                                                                                                                                     | NOT RUN to the end: the last two attempts died of the machine's memory (other agents; worker exits 134, "out of memory"); an earlier full run, before the last test fixes, failed only on the files fixed since and on 5 s timeouts under 90 % CPU that pass alone |
| `npm run check`                          | `npm run check`                                                                                                                                                                      | NOT RUN to the end: prettier died of out-of-memory twice (machine-wide), then the lead's rule (2026-12-01) forbids it on the shared machine; its parts were run on the changed files (above)                                                                       |
| E2E, Biology specs                       | see below                                                                                                                                                                            | NOT RUN: one attempt (`SIMLAB_DEV_ONLY=1 npx playwright test --project=dev …`, under the lock) lost its dev server to "JavaScript heap out of memory" (machine-wide) — no result; the second never got the lock and was stopped by the lead's rule                 |

E2E for the lead's queue (dev project, SwiftShader):

- `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/osmosis.spec.ts e2e/photosynthesis.spec.ts e2e/microscope.spec.ts e2e/enzyme-activity.spec.ts`
- `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/physics-benches.spec.ts -g "(transpiration|seed-respiration|mendelian-cross|mark-recapture|food-tests): Continue"`
- `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/practice-rooms.spec.ts -g "biology-"`
- `SIMLAB_DEV_ONLY=1 npx playwright test --project=dev e2e/doors.spec.ts e2e/inventory.spec.ts -g "biology|inventory"`

## Known limitations

- The O-bench is today's lab benches set in a ring; the flap's gap is open (no hinged flap yet);
  work positions are not stations until N2.
- The workspace stations stand against the walls, not on the O-bench (plan Q2).
- Cabinets are closed decor: nothing is taken from them yet; no shelf labels in 3D.
- The wall screen and the tablet are N2.
- The Physics and Chemistry halls also bump SAVE_VERSION: the placeholders for v13 and v14 must be
  replaced by their steps on merge (the Biology step stays a separate function).

## Decisions for Phú

The plan's Q1–Q5 (greenhouse beside the hall; workspace stations along the walls until N2; the
Simulation tab for population rates, the drift tray of 2000, the heart-rate volunteer and a season's
cross; compressed time shown on the tablet; the hall 5.5 m high).
