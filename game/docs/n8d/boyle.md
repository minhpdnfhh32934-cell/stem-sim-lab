# N8d — boyle

Boyle's law: pressure and volume of a gas (`experiments/boyle.json`, model `gases.boyle`).

## 1. Mistakes modelled (`src/simulation/models/gasLaws.ts`)

One optional setup input in `initialConditions` (absent: as it should be). Out-of-domain values and squeezes past
the gauge's 300 kPa full scale are **refused** with their reason.

| Input        | Mistake                                             | Physics                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tubeSealed` | gauge tube left loose on the syringe nozzle (1 / 0) | Joint leaks at `BOYLE_LEAK = 1.5e-6` m³/s (illustrative): `X = p·V` falls at `a·(p − p0)`, giving `p = p0·(q − (V/V0)^(q−1))/(q − 1)` with `q = a/r` (`r = (V0 − V)/duration`), limit `p0·(1 − ln(V/V0))` at `q = 1`. 60 → 30 mL in 10 s (`q = 0.5`): `p = 185 265 Pa` (not `202 650`), `p·V = 5.558 J` (not `6.0795 J`, −8.6 %). 60 → 45 mL (`q = 1`): `130 475 Pa`. Drawn out 40 → 60 mL (`q = −0.75`): air leaks in, `71 904 Pa` (above `67 550 Pa`). Unchanged volume: `101 325 Pa`. |

Refusals:

- `tubeSealed` not 0 or 1: `Gas law input "tubeSealed" must be 1 (pushed on) or 0 (loose), got …`.
- Push past full scale: `Boyle: squeezing <V0> mL to <V> mL would take the gauge past its 300 kPa; squeeze less`.
- The theory (`predict`) stays Boyle's law (`p = p0·V0/V`, `p·V = p0·V0`) so a leak shows as a departure from it.

Tests: `src/simulation/models/gasLaws.test.ts` (hand calculations in comments).

## 2. Data (`experiments/boyle.json`, `items.json`)

- `initialConditions`: `atmosphericPressure: 101325`, `duration: 10`, `tubeSealed: 1`.
- Pieces (cabinet E2 on `boyle-syringe` bench stand): `syringe` (`gas-syringe-1ml` / `gas-syringe-2ml`, owns
  `syringeResolution`), `piston` (`syringe-piston`, owns `startVolume`), `stop` (`volume-stop`, owns `endVolume`),
  `gauge` (`pressure-gauge`, owns `gaugeResolution`).
- Setup steps:
  - `syringe` (`attach` on `stand`, mount `clamp`), `piston` (`attach` on `syringe`, mount `piston`), `start`
    (`slide` `piston` on `syringe`, `slides {parameter: "startVolume"}`, `range [0.00004, 0.00006]`, `start 0.00006`,
    `per 1514`, no `notch` — snaps to presets 40 or 60 mL), `stop` (`attach` on `syringe`, mount `stop`), `volume`
    (`slide` `stop` on `syringe`, `slides {parameter: "endVolume"}`, `range [0.00002, 0.00006]`, `start 0.00003`,
    `per 1514`, no `notch` — presets 20, 25, 30, 40, 50 mL).
  - `gauge` (`attach` on `stand`, mount `gauge`, `after ["start"]`, `locks ["startVolume"]`): `fit.orient: "any"`
    with `finish` plug `tube` (`"Push the gauge's tube firmly onto the syringe's nozzle"`, `input: "tubeSealed"`,
    en + vi). No `adjust` step or `shifts`.
- Procedure steps: `read`, `assemble`, `start`, `volume`, `seal`, `run` (`trigger.place: "piston"`), `results`,
  `reset`.
- `workspace.assembly`: purpose and four specifications (syringe, air at the start, pushed to, pressure gauge),
  en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`boyle-syringe`, `gas-syringe-1ml`, `gas-syringe-2ml`, `syringe-piston`, `volume-stop`, `pressure-gauge`. Facts
from the items' descriptions and model (60 mL glass syringe, 1 or 2 mL divisions, V₀ = 40 or 60 mL at 101 325 Pa,
V = 20–60 mL pushed over 10 s, 0–300 kPa gauge at 1 or 5 kPa resolution).

## 4. Props (`platform/render/props/heat.ts`, `bench/gas-benches.ts`)

`HEAT_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `gas-syringe`, `gas-syringe-coarse`,
`syringe-piston`, `volume-stop`, `pressure-gauge`. All ≤ 3000 triangles, fronts at +z.

The bench rig (`bench/gas-benches.ts`, `boyleSyringe`, registered as `boyle-syringe`) draws the stand, syringe,
plunger at the drawn `V0` (and pushed to `V`), and the gauge only once fitted; the volume stop is drawn as itself
on its mount.

## 5. Tests

- `src/simulation/models/gasLaws.test.ts`: Boyle's law defaults, `p` vs `1/V`, 300 kPa refusal, loose tube leak
  (60 → 30 mL `185 265 Pa` / `5.558 J`, `q = 1` `130 475 Pa`, drawn out `71 904 Pa`, unchanged `101 325 Pa`,
  `tubeSealed` refusal).
- `src/gameplay/experiment/BoyleStation.test.ts`: assembly order and locking `V0` until the gauge comes off,
  instrument-gated readings, gauge range switch, push-to-run and draw-back reset, loose tube leak ("the gauge's
  tube not pushed on firmly: it leaks, the run says so and p falls short of the law"), 30/144 fps determinism,
  Continue save/restore.
- `src/platform/render/props/heat.test.ts`, `src/platform/render/bench/heat-gas-by-hand.test.ts`.
- e2e `e2e/boyle.spec.ts` ("Boyle's law by hand: syringe, V0 with the nozzle open, the stop at V, the gauge on,
  push, read p, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int`
  regression (`ni-R1-6`, `ni-R2-6`).
