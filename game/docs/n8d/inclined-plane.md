# N8d — inclined-plane

Friction on an inclined plane (`experiments/inclined-plane.json`, model `mechanics.incline`).

## 1. Mistakes modelled (`src/simulation/models/incline.ts`)

One optional setup input in `initialConditions` (absent: as it should be). The ramp stands at
`rampAngle = angle + baseTilt` (°), and every formula — including `predict` — uses that real slope (the mistake
shows against the angle read on the protractor).

| Input      | Mistake                                         | Physics                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `baseTilt` | ramp base not levelled by its foot (°, + steep) | Shifts the real slope to `θ + baseTilt`. Wood (`μs = 0.35`, `μk = 0.2`, `θ_c = 19.29°`): at `30°`, four quarter turns (1 mm over the 1.8 m base) give `baseTilt = −0.031831°`, lowering `a` from `3.205858` to `3.200593 m/s²`. Near `θ_c` at `20°` (`a = 1.51154 m/s²`): `+5°` gives `2.36774 m/s²`, while `−1°` (`19° < 19.29°`) holds the block at rest (`distance = 0`, `f = 1.59696 N`). |

Refusals:

- `rampAngle` outside `[0, 90]`°: `Incline input "angle" must be from 0 to 90 degrees, got …` (e.g. `angle: 0` with
  `baseTilt: -0.03`, or `angle: 60` with `baseTilt: 31`).

Tests: `src/simulation/models/incline.test.ts` (hand calculations in comments).

## 2. Data (`experiments/inclined-plane.json`, `items.json`)

- `initialConditions`: `gravity: 9.81`, `baseTilt: 0`.
- Pieces (cabinets C2, A1 on `incline-ramp` corner stand): `support` (`ramp-support`, owns `angle`), `foot`
  (`incline-foot`), `strip` (`surface-strip-teflon`/`-oiled`/`-wood`/`-steel`, owns `surface`), `stop`
  (`release-stop`, owns `length`), `block` (`incline-block`, 0.1 kg, owns `mass`), `plate`
  (`brass-plate-400g`/`-500g`/`-1kg`, optional, sums into `mass`), `logger` (`data-logger`, optional),
  `motion-sensor` (`motion-sensor`, optional).
- Setup steps:
  - `support` (`attach` on `ramp`, mount `support`): `fit.orient: "keyed"` (cross rod goes under the ramp one way
    only).
  - `foot` (`attach` on `ramp`), `level` (`adjust` `foot` on `ramp`, `kind: "level"`, `of: "turn"`, tolerance `90`°
    = ±0.25 mm, `after ["foot"]`): `shifts {input: "baseTilt", per: -0.0000884}` (0.25 mm per 90° quarter turn over
    the 1.8 m base). `incline-ramp`'s `foot` mount has `turn {axis: [0, 1, 0], step: 90, range: 1080, start: 360}`
    (starts 1 full turn = 4 quarter turns off; stepped turn, so `notch` and Shift fine adjust do not apply).
    `standard`: `"Bubble centred: within a quarter turn of the foot (±0.25 mm)"`.
  - `strip` (`attach` on `ramp`, mount `strip`): `fit.orient: "symmetric"` (either way along, across refused).
  - `stop` (`attach` on `ramp`, mount `stop`): `fit.orient: "symmetric"`.
  - `length` (`slide` `stop` on `ramp`, `slides {parameter: "length"}`, `range [0.5, 1.5]`, `start 1`, no `notch` —
    snaps to presets 0.5, 1, 1.5 m, `after ["stop"]`).
  - `block` (`attach` on `stop`, `after ["strip", "stop"]`, `sums {parameter: "mass"}`), `plates` (`attach` on
    `block`, optional, `sums {parameter: "mass"}`), `logger` and `sensor` (optional).
- Procedure steps: `read`, `assemble`, `level`, `angle`, `run` (`release {place: "block", variable: "distance"}`),
  `results`, `reset`.
- `workspace.assembly`: purpose and five specifications (ramp, angle, surfaces, sliding distance, block), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`incline-ramp`, `ramp-support`, `incline-foot`, `surface-strip-teflon`, `surface-strip-oiled`,
`surface-strip-wood`, `surface-strip-steel`, `release-stop`, `incline-block`, `brass-plate-400g`,
`brass-plate-500g`, `brass-plate-1kg`, `data-logger`, `motion-sensor`. Facts from descriptions and model (1.8 m
aluminium ramp, θ = 10°/20°/30°/45° detents, four surface strips with Serway & Jewett Table 5.1 μs/μk, L = 0.5/1/
1.5 m, 0.1 kg block + 0.4/0.5/1 kg plates).

## 4. Props (`platform/render/props/mech-a.ts`, `bench/incline-ramp.ts`)

`MECH_A_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `ramp-support`, `incline-foot`,
`surface-strip`, `release-stop`, `incline-block`, `brass-plate` (slotted to slip over the block's peg, mass
engraved on top). All ≤ 3500 triangles, fronts at +z. `elec-data-logger` and `motion-sensor` are shared props.

The bench rig (`bench/incline-ramp.ts`, `inclineRamp`, registered as `incline-ramp`) draws the hinged ramp tilted
to `angle` on the cross rod, clear acrylic protractor, fitted surface strip, release stop at `L`, block with stacked
brass plates sliding by `distance`, and light gate at the foot.

## 4b. Phase N8e: knob, solid ramp, guide

- The `support` mount sits on the clamp's knob (`at [0.088, 0.017, −0.14]`) and `hinge.rides: 0.05` lifts it
  straight up the stand's rod to the ramp's underside (`assembly.ts` `throughHinge`) instead of swinging it round the
  hinge, so the hit box (`ramp-support` `aimBoxes`, 5 cm) stays on the drawn knob at every angle.
- `incline-ramp.tilting` (items.json): the board and rails are massless colliders of the ramp's own body, turned about
  the hinge as `angle` changes (`PhysicsSystem.turnTilts`, rule plugged in by `StationSystem.settingOf`), plus the
  stand's rod (`still`). Objects held, dropped or set down meet the raised board.
- `guideNotes` (experiment definition): the angle on the knob, the start check, the release, the sensors, record,
  repeat and compare with theory, after the generic steps of the wall-screen guide.
- **Planned, not done:** the reaching/turning hand animation with the ramp easing in sync, and climbing onto the
  bench for a knob above reach (the angle is still set with E/G; the ramp changes angle at once).

## 5. Tests

- `src/simulation/models/incline.test.ts`: theory across all four surfaces, work–energy balance, critical angles,
  refusals, N8d `baseTilt` (4 quarter turns `−0.031831°` → `3.200593 m/s²`, `+5°` → `2.36774 m/s²`, `−1°` held at
  rest, angle outside 0–90° refused).
- `src/gameplay/experiment/InclinedPlaneStation.test.ts`: assembly order and detents, brass plate mass sum, release
  stop slide and HandleSystem drag, steel 45° slide vs 30° hold, unlevelled base noticed and flagged (D5), `keyed`
  support and `symmetric` strip/stop fits, work–energy and heat line fits, Continue save/restore.
- `src/platform/render/props/mech-a.test.ts`, `src/platform/render/bench/incline-ramp.test.ts`.
- e2e `e2e/inclined-plane.spec.ts` ("inclined plane by hand: fetch and fit, level, L and θ by hand, let go, read the
  logger, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-R1-7`, `ni-R2-7`).
