# N8d — charles

Charles's law: volume and temperature of a gas (`experiments/charles.json`, model `gases.charles`).

## 1. Mistakes modelled (`src/simulation/models/gasLaws.ts`)

Three optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values are **refused**
with their reason.

| Input       | Mistake                                               | Physics                                                                                                                                                                                                                                                                                          |
| ----------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rulerZero` | ruler's 0 off the tube's sealed foot (m, finite)      | True column `L` (what the bead does) is unchanged, while `lengthRead = L + rulerZero`. The slope `L0/(t0 + 273.15)` is unchanged, but the intercept shifts so the extrapolated zero moves from −273.15 °C. `L0 = 0.1 m`, `rulerZero = 0.004 m`: reads `+4 mm` over, line meets 0 at −284.876 °C. |
| `plateLead` | hot plate's lead not plugged into thermostat (1 / 0)  | Heating (`set > start`) does nothing: bath stays at `startTemperature = 20 °C`, `L = 0.1 m` (`plateLead: 0` beats `probeIn: 0`). Cooling to 0 °C uses the ice jacket and still reaches 0 °C (`L = 9.318 cm`).                                                                                    |
| `probeIn`   | thermostat's probe not lowered into the water (1 / 0) | Thermostat never sees the set temperature: for `set > start`, the plate heats on for 20 min of lab time (0.05 K/s · 1200 s = 60 K) to `BATH_TOP = 80 °C` (e.g. set 60 °C heats to 80 °C, `L = 12.047 cm`). Cooling to 0 °C (ice jacket) is unaffected.                                           |

Refusals:

- `rulerZero` non-finite: `Gas law input "rulerZero" must be a finite offset in m, got …`.
- `plateLead` not 0 or 1: `Gas law input "plateLead" must be 1 (plugged in) or 0 (out), got …`.
- `probeIn` not 0 or 1: `Gas law input "probeIn" must be 1 (in the water) or 0 (out), got …`.
- Bath temperature outside 0–95 °C: `Gas law input "bathTemperature" must be 0–95 °C (a water bath), got …`.
- Theory (`predict`) uses the real bath target (`20 °C` with `plateLead: 0`, `80 °C` with `probeIn: 0`) and the true
  column length (ignoring `rulerZero`, so `absoluteZero` stays `−273.15 °C`).

Tests: `src/simulation/models/gasLaws.test.ts` (hand calculations in comments).

## 2. Data (`experiments/charles.json`, `items.json`)

- `initialConditions`: `startTemperature: 20`, `heatingRate: 0.05`, `timeLapse: 100`, `rulerZero: 0`,
  `plateLead: 1`, `probeIn: 1`.
- Pieces (cabinet E1/E2 on `gas-column` water bath): `tube` (`gas-column-tube-8`/`-10`/`-12`, owns `startLength`),
  `ruler` (`column-ruler`, owns `rulerResolution`), `thermometer` (`lab-thermometer`, owns `thermometerResolution`),
  `thermostat` (`bath-thermostat`, owns `bathTemperature`).
- Setup steps:
  - `tube` (`attach` on `bath`, mount `tube`), `ruler` (`attach` on `bath`, mount `ruler`, `after ["tube"]`).
  - `zero` (`adjust` `ruler` on `bath`, `kind: "zero"`, `of: "slide"`, tolerance `0.0005` m = ±0.5 mm):
    `shifts {input: "rulerZero", per: 1}`. `gas-column`'s `ruler` mount has `slide {axis: [0, 1, 0],
range: [-0.01, 0.01], start: 0.006, notch: 0.001}` (starts 6 mm off; 1 mm graduation notches, settles within
    ⅓ mm, Shift 0.25× fine adjust). `standard`: `"0 level with the tube's sealed foot, within ±0.5 mm"`.
  - `thermometer` (`attach` on `bath`, mount `thermometer`).
  - `thermostat` (`attach` on `bath`, mount `thermostat`): `fit.orient: "any"` with two `finish` actions — plug
    `plate-lead` (`"Plug the hot plate's lead into the thermostat"`, `input: "plateLead"`) and clamp `probe`
    (`"Lower the thermostat's probe into the water"`, `input: "probeIn"`), en + vi.
- Procedure steps: `read`, `assemble`, `zero`, `temperature`, `run` (`power.place: "thermostat"`), `results`,
  `reset`.
- `workspace.assembly`: purpose and five specifications (air column, water bath, ruler, thermometer, run), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`gas-column`, `gas-column-tube-8`, `gas-column-tube-10`, `gas-column-tube-12`, `column-ruler`, `lab-thermometer`,
`bath-thermostat`. Facts from the items' descriptions and model (8/10/12 cm columns at 20 °C, 0/40/60/80 °C bath at
0.05 K/s, 0.25 m ruler at 1 or 0.5 mm, thermometer at 0.1 or 1 °C, 100× time lapse).

## 4. Props (`platform/render/props/heat.ts`, `bench/gas-benches.ts`)

`HEAT_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `gas-column-tube-8`,
`gas-column-tube-10`, `gas-column-tube-12`, `column-ruler`, `lab-thermometer`, `bath-thermostat`. All ≤ 3000
triangles, fronts at +z.

The bench rig (`bench/gas-benches.ts`, `gasColumn`, registered as `gas-column`) draws the tube at `L0`, the ruler
shifted by `r.slide`, and the thermometer only once fitted; the thermostat is drawn as itself on its mount.

## 5. Tests

- `src/simulation/models/gasLaws.test.ts`: Charles's law 20 → 80 °C (`12.047 cm`), line to −273.15 °C, 120 °C
  refusal, `rulerZero` 4 mm (−284.876 °C), `probeIn` 0 (heats to 80 °C), `plateLead` 0 (stays 20 °C, ice bath still
  reaches 0 °C), setup input refusals.
- `src/gameplay/experiment/CharlesStation.test.ts`: assembly and presets, ruler notches and Shift fine adjust
  ("let go within a third of a millimetre of its 0, it settles exactly on it, with a tick", farther stays off mark,
  Shift 0.25×), thermostat switch-on/off, ruler zero off (flagged D5), plate unplugged, probe out (80 °C), 30/144 fps
  determinism, Continue save/restore.
- `src/platform/render/props/heat.test.ts`, `src/platform/render/bench/heat-gas-by-hand.test.ts`.
- e2e `e2e/charles.spec.ts` ("Charles's law by hand: tube, ruler zeroed, thermometer, thermostat at 80 °C, switch
  on, read L, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-S1-1`, `ni-S2-1`) once the ruler's 1 mm notches and Shift fine adjust landed (before: FAIL, `ni-R2-2`).
