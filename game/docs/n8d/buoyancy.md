# Phase N8d — buoyancy (batch "buoyancy")

One experiment: `buoyancy` (density and buoyancy by Archimedes' principle).

## 1. Models: the mistakes a real lab makes

Three optional setup inputs in `initialConditions` (absent: as it should be), in
`src/simulation/models/buoyancy.ts`, each checked (`SETUP_DOMAIN`) and refused with a reason when
out of its domain. The theory (`predict`) is always the right setup's.

| Input               | Mistake                                   | Physics                                                                                                                                                                                                                                 | Hand numbers (Al cube 30 mm, water)                                                       |
| ------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `zeroOffset` (N)    | force sensor not tared                    | reads F + offset; W, W′ and m = (W + offset)/g are off, so ρ = m/V is too; F_b and V are the liquid's own                                                                                                                               | +0.05 N: W 0.765149, W′ 0.500756, m 0.077997 kg, ρ 2888.77 (not 2700)                     |
| `fillShortfall` (m) | can not filled to the spout               | the level stands δ under the spout and rises by a²u/A as u of the cube is under it (u = (h − δ)/(1 − a²/A)) until it reaches the spout, then the liquid runs over; V collected = a²u − Aδ, A = π·0.0485² (the rig's can, inner Ø 95 mm) | δ = 2 mm: V = 1.222e-5 m³ (not 2.7e-5), ρ = 5965 kg/m³; F_b and W′ right; δ = 5 mm: V = 0 |
| `sensorLead` (0/1)  | sensor's lead not plugged into the logger | the logger shows 0 for reading, m, ρ, sign; the liquid still pushes and runs into the cylinder                                                                                                                                          | all readings 0                                                                            |

Decisions / honesty notes:

- A level above the spout (negative `fillShortfall`, from turning the pour past the mark) cannot
  stay: the liquid runs into the tray, so it counts as 0 (documented in the domain rule).
- `sinkOrFloat` is the sign of the _reading_, so an untared sensor can mislead near 0 N.
- Refused: a cube that does not go into the can (a√2 ≥ 0.097 m) with a short can; a shortfall
  that leaves the cube not fully under at the end of the run.
- Tests: `src/simulation/models/buoyancy.test.ts`, "set up wrong (Phase N8d)".

## 2. Data (`experiments/buoyancy.json`, `items.json`)

- **Tare** (existing step): `shifts {input: zeroOffset, per: 0.02}`. The sensor's screw (item
  `screw`: starts 1 turn off, 0.5 a turn) turns 0.02 N per turn, so the skipped tare is +0.02 N and
  the standard (¼ turn) is ±0.005 N, below the finest resolution (0.01 N). Notice and standard en + vi.
- **Pour** (new adjustment step `pour`, after `liquid`): the bottle fitted at the can is turned
  (`turn` on the rig's `can` mount: start 1 turn, 0.5 a turn, range 3) and `shifts {fillShortfall,
per: 0.002}`: 2 mm of liquid under the spout per turn; standard ±0.5 mm (¼ turn). Never a gate
  for RUN (like the tare).
- **Logger**: `fit.finish` plug `sensor-lead` (`input: sensorLead`, 1 done / 0 not). No `wrong`
  socket: the logger has a single sensor socket in the item's facts.
- **Sensor, bottle**: `fit.orient: any` (the same either way). The cube `hang`s on the rod (no
  mount: `fit` is not allowed there) and is the same any way up.
- Not given an `orient` consequence: a sensor turned round (we have no model of the sign
  convention being reversed that would not make the results meaningless).

## 3. Assembly and info

`workspace.assembly` (purpose, five specs) en + vi; `info` (what / does / use / specs, en + vi) on the
rig, force sensor, 12 cubes (material, density, edge, volume, mass = ρa³), 4 bottles and the data
logger. The can's inner Ø 95 mm is the rig's drawn can (`buoyancy-rig.ts`) and the model's
`CAN_INNER_RADIUS`; the rig info says so as a spec.

## 4. Props (`src/platform/render/props/buoyancy.ts`, registered in `props/index.ts`)

- `buoyancy-cube` (12 items): softened solid cube in the item's own colour, threaded bore with a
  steel ring in the top face, its edge in mm engraved flush on the front.
- `force-sensor`: case with LCD (zero digits) and two buttons on the front, slotted tare screw,
  lead socket on the left end, stud on top, hex nut, 3 mm rod and the hook's eye below.
- `data-logger` (shared item): this branch drew its own; at the merge into feat/n8-int it was dropped
  for the shared `elec-data-logger` (elec batch; it draws three numbered inputs, while the plug step here
  still has no wrong socket), and the logger's info was merged with the other
  stations' (its force-resolution spec kept).
- `liquid-bottle` (4 items, shared with liquid-pressure): glass shell with liquid, label band and
  ink rings, blue ribbed cap.
- Names added to `Prop` in `src/gameplay/props.ts`. Test: `props/buoyancy.test.ts`.

## 5. Tests

`BuoyancyStation.test.ts` (fit helper aims at the socket and squares the piece; plug and pour
helpers; tests: untared +0.02 N run, can short of the spout, unplugged lead, each flagged).

## Decisions for the owner

- The pour as a turn of the bottle is an interaction metaphor (no pouring animation). The can's
  drawn liquid level (bench rig) stays at the spout for a short can: the physics is wrong, the
  picture is not yet.
- Defaults (nothing done) now run wrong: untared +0.02 N, can 2 mm short (V and ρ visibly off),
  as the other pilots do.

## Limitations / not run

- e2e `e2e/buoyancy.spec.ts` NOT updated and NOT run: it needs a plug (E at the logger) and a pour
  (turn the bottle twice) before RUN, and its expected values then hold.
- Shared files touched: `items.json` (rig `can` mount turn; info on the logger and the bottles,
  which liquid-pressure shares; `visual.prop` on those), `gameplay/props.ts`, `props/index.ts`.
