# N8d — specific-heat

The specific heat capacity of water (`experiments/specific-heat.json`, model `thermal.specific-heat`).

## 1. Mistakes modelled (`src/simulation/models/calorimetry.ts`)

Five optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values and runs that
would bring the water above 95 °C are **refused** with their reason. Worked numbers below use `P = 60 W`,
`waterMass = 0.1 kg`, `heatingTime = 300 s` (`E = 18 000 J`), `C = 45 J/K`, `k = 0.1 W/K`, `T0 = 20 °C`,
`c = 4181 J/(kg·K)` (right: `ΔT = 37.636 K`, `c_seen = 4332.6 J/(kg·K)`).

| Input                | Mistake                                                      | Physics                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `joulemeterZero`     | joulemeter zero knob left off 0 (J, finite)                  | Meter starts at and adds `joulemeterZero` (`E = sign·delivered·t + joulemeterZero`); water rise unchanged. `−150 J` (knob 1.5 turns under): `E = 17 850 J`, `ΔT = 37.636 K`, `c_seen = 4292.7 J/(kg·K)`. Theory `energy` stays `18 000 J`. |
| `joulemeterReversed` | joulemeter fitted turned round, input/output swapped (1 / 0) | Counts energy negative (`sign = −1`), water still warms (`ΔT = 37.636 K`): `E = −18 000 J`, `c_seen = −5232.6 J/(kg·K)`.                                                                                                                   |
| `heaterLead`         | heater leads not plugged into joulemeter output (1 / 0)      | `delivered = 0`: heater gets nothing, `E = 0`, `ΔT = 0`, `T = 20 °C`, `c_seen = 0`.                                                                                                                                                        |
| `supplyLead`         | supply lead not plugged into joulemeter input (1 / 0)        | Same as `heaterLead = 0`: `delivered = 0`, `E = 0`, `ΔT = 0`, `T = 20 °C`, `c_seen = 0`.                                                                                                                                                   |
| `lidOn`              | calorimeter lid not pressed down (1 / 0)                     | Heat loss coefficient multiplied by `LID_OFF_LOSS = 4` (illustrative, `k = 0.4 W/K`): `ΔT = 34.241 K` (3.4 K lower), `E = 18 000 J`, `c_seen = 4806.9 J/(kg·K)`.                                                                           |

Refusals:

- `joulemeterZero` non-finite: `Calorimetry input "joulemeterZero" must be a finite count in J, got …`.
- `joulemeterReversed`: `Calorimetry input "joulemeterReversed" must be 1 (turned round) or 0, got …`.
- `heaterLead` / `supplyLead`: `Calorimetry input "<id>" must be 1 (plugged in) or 0 (out), got …`.
- `lidOn`: `Calorimetry input "lidOn" must be 1 (lid down) or 0 (lid off), got …`.
- Water above 95 °C: `Specific heat: the water would reach <T> °C and start to boil away; heat it less (lower power,
shorter time or more water)`.
- Theory (`predict`) reflects `delivered` and `lidOn` (real heat delivered and real cooling loss), while ignoring
  `joulemeterZero` and `joulemeterReversed`.

Tests: `src/simulation/models/calorimetry.test.ts` (hand calculations in comments).

## 2. Data (`experiments/specific-heat.json`, `items.json`)

- `initialConditions`: `heatingTime: 300`, `roomTemperature: 20`, `calorimeterCapacity: 45`,
  `lossCoefficient: 0.1`, `timeLapse: 30`, `joulemeterZero: 0`, `joulemeterReversed: 0`, `heaterLead: 1`,
  `supplyLead: 1`, `lidOn: 1`.
- Pieces (cabinet E1 on `joulemeter-calorimeter` bench): `water` (`water-beaker-100`/`-200`/`-300`, owns
  `waterMass`), `heater` (`immersion-heater`), `thermometer` (`lab-thermometer`, owns `thermometerResolution`),
  `joulemeter` (`joulemeter-1j`/`-100j`, owns `joulemeterResolution`), `supply` (`heater-supply`, owns `power`).
- Setup steps:
  - `water` (`attach` on `calorimeter`, mount `water`), `heater` (`attach` on `calorimeter`, mount `heater`,
    `after ["water"]`).
  - `thermometer` (`attach` on `calorimeter`, mount `thermometer`, `after ["water"]`): `fit.orient: "any"` with
    `finish` clamp `lid` (`"Press the calorimeter's lid down over the heater's lead and the thermometer"`,
    `input: "lidOn"`).
  - `joulemeter` (`attach` on `calorimeter`, mount `joulemeter`, `after ["heater"]`): `fit.orient: "reversible"`
    with `mistake {input: "joulemeterReversed", value: 1}` (quarter turn refused) and `finish` plug `heater-lead`
    (`"Plug the heater's leads into the joulemeter's output"`, `input: "heaterLead"`).
  - `zero` (`adjust` `joulemeter` on `calorimeter`, `kind: "zero"`, `of: "turn"`, tolerance `0.25` turns = ±25 J,
    `after ["joulemeter"]`): `shifts {input: "joulemeterZero", per: 100}`. `joulemeter-1j`/`-100j` carry
    `screw {step: 0.5, range: 3, start: -1.5}` (starts −1.5 turns = −150 J off; stepped knob, no `notch`).
    `standard`: `"Reads 0 J, within a quarter turn of the knob (±25 J)"`.
  - `supply` (`attach` on `calorimeter`, mount `supply`, `after ["joulemeter"]`): `fit.orient: "any"` with `finish`
    plug `supply-lead` (`"Plug the supply's lead into the joulemeter's input"`, `input: "supplyLead"`).
- Procedure steps: `read`, `assemble`, `zero`, `power`, `run` (`power.place: "supply"`), `results`, `reset`.
- `workspace.assembly`: purpose and six specifications (heater power, water, calorimeter, heating time, thermometer,
  joulemeter), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`joulemeter-calorimeter`, `water-beaker-100`, `water-beaker-200`, `water-beaker-300`, `immersion-heater`,
`lab-thermometer`, `joulemeter-1j`, `joulemeter-100j`, `heater-supply`. Facts from descriptions and model
(20/40/60 W, 100/200/300 g water, C = 45 J/K, 5 min at 30× time lapse, 0.1 or 1 °C thermometer, 1 J or 0.1 kJ
joulemeter).

## 4. Props (`platform/render/props/heat.ts`, `bench/thermal-benches.ts`)

`HEAT_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `water-beaker`, `immersion-heater`,
`lab-thermometer`, `joulemeter`, `heater-supply`. All ≤ 3000 triangles, fronts at +z.

The bench rig (`bench/thermal-benches.ts`, `joulemeterCalorimeter`, registered as `joulemeter-calorimeter`) draws
the insulated calorimeter can, lid and stirrer, and shows the thermometer (with red liquid rising by °C) and heater
only once fitted; the poured beaker, joulemeter and supply are drawn as themselves on their mounts.

## 5. Tests

- `src/simulation/models/calorimetry.test.ts`: lossless and Newton-cooling runs, 300 s stop, boiling refusal, N8d
  wrong setups (`joulemeterZero −150 J` → `4292.7 J/(kg·K)`, `joulemeterReversed` → `−5232.6 J/(kg·K)`,
  `heaterLead`/`supplyLead` out, `lidOn: 0` → `34.241 K` / `4806.9 J/(kg·K)`, setup refusals).
- `src/gameplay/experiment/SpecificHeatStation.test.ts`: assembly order (heater only in water), instrument-gated
  readings, supply and thermometer presets, switch-on/off, joulemeter not zeroed (flagged D5), joulemeter turned
  round (negative energy), quarter turn refused, unplugged lead, lid not pressed down (`12.73 K` vs `13.39 K`),
  30/144 fps determinism, Continue save/restore.
- `src/platform/render/props/heat.test.ts`, `src/platform/render/bench/heat-gas-by-hand.test.ts`.
- e2e `e2e/specific-heat.spec.ts` ("specific heat by hand: assemble, zero the joulemeter, 60 W, switch on, read c,
  reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-R1-10`, `ni-R2-10`).
