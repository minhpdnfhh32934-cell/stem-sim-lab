# Phase N2 design — the engine and the slice (2026-12-01)

Status: **IN PROGRESS** (lead's technical design for the N2 agents). Contract:
`docs/phase-n-physics-hall-contract.md` (D1–D10 §11), paper plan `docs/phase-n0-physics-hall-plan.md`
(Q1–Q4 §6), the hall: `docs/phase-n1-report.md`. Base branch `feat/n2` (from `feat/physics-hall`).

N2 builds what turns a rig with a desk into apparatus taken from cabinets, assembled and run by hand,
read on a tablet, guided from a wall screen — and proves it on three experiments: **pendulum**,
**newtons-second-law**, **ohms-law**. The other 34 stations keep their desks until N3–N5.

## 1. Principle: extend the physical lab, do not build beside it

Chemistry's bench-by-hand (`docs/physical-lab-architecture.md`) already has what N2 needs, and N2
uses it as is: an experiment's **pieces** and **materials** (the step vocabulary, `workspace` in its
definition), placements **bound** to a station by `params.station`, `piece`, `material`; **setup
steps** (`place` onto `onto`, `after`, `phase`, `when`, `locks`, `by`) checked by the pure
`setupGate.ts`; **seats** and **clamps** on items; a material's **`sets`** as the only way a choice
becomes a model input; `StationSystem` the one rule authority (an action guard), the bus closed for
physical stations; holding by `Hands` + `ObjectHolder`; hand slides by `HandleSystem`. What N2 adds
is listed below; anything else goes through those.

## 2. What N2 adds (by part, with its owner)

### 2.1 Engine (agent **N2-engine**: `src/simulation/experiment.ts` step schema, `src/gameplay/experiment/*`, `src/gameplay/item.ts` mounts, the three experiments' JSON and pieces)

- **The slice stations are fixed work positions** (Decision N2-1): each of the three is one O-bench
  work position (its station placement replaces today's rig cluster: desk, dials, buttons, display
  and monitor removed); its pieces start in the cabinets, bound to it by `params.station`. Any free
  position for any experiment (dynamic stations) is N3's.
- **Mounts**: an item may declare `mounts` (id, point in its frame, `accepts` tags, optional `slide`
  along an axis between two limits with a scale step) — a stand's rod, a clamp's jaw, a track's
  slots. A held piece put on a mount snaps there (as a clamp does today), and the step `by: 'attach'`
  marks it. A sliding mount's position is a hand slide (`HandleSystem`), its value a model input only
  through a parameter the step names (`sets`-like `slides: { parameter }`, presets/steps of the
  model's range).
- **New step kinds** (`by`): `attach` (onto a mount), `hang` (a hanger/mass/bob onto a hook mount;
  masses add up: the hung set's sum is the parameter, from presets), `connect` (a lead between two
  terminals: for ohms-law, the existing CircuitSystem — the step is satisfied by the circuit's state),
  `slide` (a mount slid to a value), `turn` (a knob/screw turned to a value), `switch` (on/off).
- **Adjustments** (`adjust` steps, D5): `level`, `zero`, `align` — a quantity of the assembly with a
  tolerance (the track's tilt from its two screw feet, a meter's offset, a protractor's 0 against the
  hanging string). **Out of tolerance does not block RUN** (D5): the run goes, a notice names the
  adjustment ("the track is not level: the values are those of a level track"), and the run's
  record keeps the flag (`RunRecord.flags: string[]`, frozen with the run; CSV column `flags`;
  run history store: a new optional field, no version change needed if optional — check
  `persistence/runHistory.ts`).
- **RUN is the trigger** (a physical action): the bob let go (a `release` action on the held bob at
  its drawn angle), the glider released, the switch closed. STOP/RESET are physical too (catch the
  bob; switch off; put back). `StationSystem` maps them to the session's run/stop/reset.
- **Readings need their instrument** (Q1): a station's `measurements` are shown only for the
  instruments present and connected — data: each measurement or graph names the instrument piece
  that reads it (`instrument: <piece id>`), checked at content load.

### 2.2 Stock and cabinets, the wall screen (agent **N2-room**: cabinet items, `src/gameplay/storage/*` new, the stock's render, the wall screen's item and DOM panel, the Physics hall's placements for both)

- **Cabinets A–H** as items (glass doors: `hinged`, `openable`), shelves with labels (A1…H), placed
  along the walls as in `docs/plans/physics-hall.svg` — **adapted to the built hall**
  (`docs/phase-n1-report.md`: the hall is x −5…22.75; the corner and booth are their own rooms).
- **Stock**: a shelf lists the pieces it holds (item id, count, the placements they spawn as).
  Stored pieces are drawn instanced (as decor is); taking one spawns its entity (bound to its
  station by its placement's params) and holds it; putting one back (aimed at its shelf) despawns
  it into the stock. Counted, never required (D8). Saved as world state (counts per shelf;
  `SAVE_VERSION` +1 only if needed — coordinate with the lead).
- **Wall screen** (a large panel item in the hall's north-west corner; E opens a DOM panel, the
  world screen mirrors its choice): experiments by topic (`topics.json`), each with its equipment
  (from its pieces: item, count, **shelf**), its steps (from its definition), and **Guide me**: a
  guided task generated from the definition (`TaskSystem`: go to the shelf, take the piece, put it
  on, adjust…), each step ticked from the real state (D7: unguided work ticks it too). Experiments
  not yet by hand show "at its desk" and their station's place.

### 2.3 The tablet (agent **N2-tablet**: the tablet item, `src/gameplay/tablet/*` new, `src/platform/render/tabletView.ts`, `src/platform/ui/tablet/*`)

- An item in cabinet A's dock (six), held like the phone (`PhoneSystem`/`phoneView` are the pattern:
  a canvas-texture screen while held; E/Use opens a DOM panel like the laptop's).
- Tabs: **Connect** (stations within reach with something to read: today's desk stations count as
  connected rigs, the slice's by their instrument pieces), **Graph** (live and finished runs — the
  existing results panel's `plot.ts` / `results.ts` / `LiveGraph`, moved or reused, not rewritten),
  **Runs** (run history, comparison, CSV — as today), **Guide** (the wall screen's steps for the
  connected station), **Simulation** (D6: gravity presets etc., marked as simulated, Earth by
  default; a `set` through the station's validation only).
- Touch and phone (844 × 390): every tab usable by touch.

## 3. Ownership and order

| Agent     | Owns (only these)                                                                                                                                                                  | Starts                                            |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| N2-engine | step/mount schema, StationSystem and setupGate additions, RunRecord flags, the three experiments' definitions, piece items, their station placements (the three clusters replaced) | now                                               |
| N2-room   | cabinet items and placements, storage system, stock render, wall screen item/placement/panel, guide generation                                                                     | now (stub the pieces: read them from definitions) |
| N2-tablet | tablet item, tablet system, view and panel; the results panel's reuse                                                                                                              | now (Connect to today's stations first)           |

Shared files (`items.json`, `lab-placements.json`, `strings.json`, `GameEvents.ts`, `Game.ts`):
each agent adds its own entries only (new keys, new placements in a block of its own), never edits
another's; the lead merges. No agent changes the hall's layout (N1) beyond the three slice clusters
(engine) and the cabinets/screen (room).

## 4. Rules for every N2 agent

`CLAUDE.md` (layers, events, content as data, Texts with Vietnamese, honesty: readings from the
model's run only, never adjusted), graphify before searching, no per-frame allocation. **The
machine is shared and short of memory**: no Playwright runs (the lead runs e2e in one queue); unit
tests one file at a time; your own scratch subfolder only. Commit on your branch with the
Co-Authored-By line; do not push or merge.

## 5. Decisions taken here (for Phú)

- **N2-1**: the three slice experiments are worked at fixed work positions; any free position for any
  experiment comes with N3 (it needs stations made at run time).
- **N2-2**: today's desk stations stay connectable on the tablet (their readings shown as now), so the
  tablet is useful from N2 on.
