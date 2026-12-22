# Phase N report — the Physics hall (2026-12-03)

Contract: `docs/phase-n-physics-hall-contract.md`; paper plan: `docs/phase-n0-physics-hall-plan.md`.
Phase N rebuilt the Physics lab: the old desks, dials, RUN / STOP / RESET buttons, desk displays and
wall monitors are gone, and every experiment is worked by hand.

## What the hall is now

- **One hall** (`physics-lab`, 6 m high) with two annexes opening onto it: the tall-rig corner
  (`pendulum-bay`: free-fall tower, spring stand, inclined plane, long pendulum, Atwood machine,
  resonance rig) and the dark **booth** (`waves-optics`: refraction, reflection, lens, double slit,
  ripple tank, string, resonance tube, oscilloscope, field, Charles's law). The projectile range
  room is gone; its launcher stands on the hall's floor.
- **The O-bench**: a ring of work positions on the hall's floor, worked from both sides through a
  gap with a lift-up flap. Each experiment has its position; some tall rigs have theirs in the corner
  or the booth.
- **Cabinets A–H**: glass-fronted, shelves A1…H4, stocked from data. A piece in stock is not an
  entity; taking one spawns and holds it, putting it back despawns it (`StockSystem`). Cabinet G is
  in the booth.
- **The wall screen** (north-west corner of the hall): experiments by topic, each with its equipment
  (piece, count, shelf) and steps, and **Guide me**, a guided task generated from the definition and
  ticked from the real state.
- **The tablet**: a handheld in cabinet A's dock, held like the phone; opened, it reads an apparatus
  live (readings, graphs) and sets simulation parameters.
- **Interchangeable pieces** (N3): a piece fits any station that asks for its kind, so pieces are
  taken from the cabinets and carried; a station's pieces are not tied to one shelf.
- **37 experiments by hand**: pieces taken from the cabinets, fitted where the steps put them,
  adjusted, then RUN by the action itself (letting the ball go, closing the switch). Each control sits
  at the piece that owns it.

## Steps and reports

| Step | Report                                                                 | What                                                                                                    |
| ---- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| N1   | [phase-n1-report.md](phase-n1-report.md)                               | The hall built; the 37 rigs moved with their desks; save migration (version 13)                         |
| N2   | [phase-n2-report.md](phase-n2-report.md), [design](phase-n2-design.md) | Cabinets, stock, wall screen, tablet, assembly by hand; first stations (pendulum, Ohm's law, free fall) |
| N3   | [phase-n3-report.md](phase-n3-report.md)                               | Mechanics by hand, pieces made interchangeable                                                          |
| N4   | [phase-n4-report.md](phase-n4-report.md)                               | Electricity and magnetism by hand                                                                       |
| N5   | [phase-n5-report.md](phase-n5-report.md)                               | Heat, gases, light, waves, field, radioactivity by hand; the N4–N5 integration                          |
| N6   | this report                                                            | Cleanup: unused items and renderers removed, docs                                                       |

## N6 cleanup

- Removed from `src/content/items.json` (no placement, room, laboratory, scene, experiment, code or
  test used them): `station-display-tall`, `sign-projectile-range`, `sign-pendulum-bay`,
  `sign-pendulum`, `sign-waves-optics`, `cell-board`, `rc-board` and the 19 `planned-*` items.
- Removed with them: `bench/meter-boards.ts` (the cell and RC board views), its test, and their two
  bench-registry entries.
- Also removed (lead, after the unit checks): `power-board` — the item, its laboratory equipment entry,
  `bench/power-board.ts`, its test and its registry entry; nothing placed it since N4.
- Kept: `test-paper` and `phone` (code uses them); `sign-projectile-motion` (placed).
- Saves: no migration. Unknown items in a save are dropped with a warning on load
  (`InventorySystem.sanitize`, `ContainerSave.sanitize`); the removed items were never placed, so no
  entity id of a save names them.
- Chemistry and Biology were not touched.

## Open items (from the reports)

- **N2**: the tablet's g is not relayed over LAN; the guided-tasks contract
  (`docs/phase-a-guided-tasks-contract.md`) still says step objects are of one room
  ([N2 §3](phase-n2-report.md)).
- **N3**: container steps of a physical lab (a pour, a set-down) keep their saved setup flags on
  load; the 10 kB save-size bound in `run-history.spec` was not re-measured with by-hand states;
  `docs/experiments.md` and N0's tables may still describe the desks of the first thirteen
  ([N3 Leftovers](phase-n3-report.md)).
- **N4**: a completed run stays on the faces after K is opened again; the current balance's ammeter
  has no face ([N4 Leftovers](phase-n4-report.md)).
- **N5**: the four booth specs still start from assembled saves; a station's checklist progress is
  not in the save, so from an assembled save the checklist starts again
  ([N5 Leftovers](phase-n5-report.md)).
- **Not run**: the full e2e run on the final branch and `npm run bench -- e2e/physics-lab.bench.ts`
  (needs a visible real-GPU window); the whole unit suite and `npm run check` were not run on the
  shared machine, only file by file.
