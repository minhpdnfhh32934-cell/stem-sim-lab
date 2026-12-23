# N8d — electric-field

Experiment `electric-field` (model `electric.point-charges`, a simulation: a field display and a
field probe clipped on its rail). Two pieces: the display (`frame`) and the probe.

## 1. Mistakes modelled (`src/simulation/models/pointCharges.ts`)

Both are faults of the **meter**, not of the field: the theory (`predict`) stays the real field and
the run's readings differ from it, as a real instrument's would. Both are optional setup inputs in
`initialConditions` (absent: as it should be), refused with a reason when out of domain.

| Input        | Mistake                                     | Effect                                                                                                              |
| ------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `zeroError`  | the probe's zero screw left off 0 (V/m)     | added to the readings of E (`field`, `fieldSum`), so to F = q·E; E1 and E2 are the computer's split and not shifted |
| `probeSense` | probe clipped the wrong way round (+1 / −1) | every reading changes sign (`field`, E1, E2, E, F); the field itself is unchanged                                   |

Hand calculation (tests): Q1 = 5 nC at 0.1 m: E = k·Q/r² = 4493.8 V/m; a zero screw 2 steps off =
+200 V/m, F = 1 nC·(4493.8 + 200) V/m. Q1 = +5 nC, Q2 = −5 nC, d = 0.2 m: E1 = +4493.8, E2 =
−499.3, E = 3994.5 V/m; reversed the meter reads −4493.8, +499.3, −3994.5 V/m and F = −3.9945 µN.

## Unit conversion (adjustment `shifts`)

The probe's zero screw (item `screw`: step 1, range ±3, start 2): its `turn` is the screw's offset
from zero in steps. **1 step = 100 V/m** on the meter (`shifts.per = 100`): a probe left at its
starting 2 steps reads 200 V/m too much (4.5 % of 5 nC at 10 cm). Decision for the owner: 100 V/m
per step is a choice, not a measured figure.

## 2. Data (`electric-field.json`)

- `initialConditions`: `zeroError` 0, `probeSense` 1 (as it should be).
- Step `probe` (attach): `fit.orient: reversible`, `fit.mistake {probeSense, −1}` — half a turn
  round the rail the probe runs wrong (notice "The Field probe is fitted the wrong way round.",
  flag `probe:turned`); a quarter turn does not go in (refused with the reason).
- Step `zero` (adjust): `shifts {zeroError, per 100}`, `standard` en + vi, the notice rewritten to
  say how the run went (E and F read too much or too little by 100 V/m per screw step off).
- The slide step is unchanged (r is the model's parameter `probeDistance`).

## 3. Assembly and info

`workspace.assembly` (purpose, four specs, en + vi); `info` (what / does / use / specs, en + vi) on
`electric-field-display` and `field-probe`; only facts from the items' descriptions and the model
(0.9 m screen, 0.2 m separation, 3 to 25 cm in 6 s, 5–20 cm rail, ±3 screw steps).

## 4. Props (`src/platform/render/props/electric-field.ts`)

`field-probe` (a new `Prop` name in `src/gameplay/props.ts`, registered in `props/index.ts`, the
item's `visual.prop`): aluminium carriage with rubber pads and a thumbscrew, yellow housing,
centre-zero meter (21 ticks, bezel, needle, glass) and a slotted zero screw at +z, sensing boom and
plate at −z, a direction arrow on top. The display is an existing bench model
(`bench/field-display.ts`, not changed). The prop is static (the screw's turn is not drawn).

## 5. Tests

- `pointCharges.test.ts` (4 new cases); `ElectricFieldStation.test.ts` (the fit helper turns the
  probe a step back from the display, where the wheel has room, then aims at the rail and attaches;
  new cases: zero error numbers, reversed probe reads −E, across refused);
  `props/electric-field.test.ts`.
- e2e `electric-field.spec.ts` starts from a save with the probe already fitted: no change needed
  (NOT RUN).

## Decisions for the owner

- 100 V/m per screw step is a choice. A reversed probe reading −E is modelled as a vector probe's
  sign; E1 and E2 (the computer's split) carry the sign but not the zero error.
- The wheel is refused close to the display ("no room to turn"): a student turns the probe a step
  back from the display before clipping it.

## Limitations

The probe prop does not turn its needle or screw; the display's rail is not redrawn.
