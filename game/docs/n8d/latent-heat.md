# N8d — latent-heat

The specific latent heat of fusion of ice (`experiments/latent-heat.json`, model `thermal.latent-heat`).

## 1. Mistakes modelled (`src/simulation/models/calorimetry.ts`)

Five optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values and runs that
would melt more than `iceMass` are **refused** with their reason. Worked numbers below use `P = 36 W`,
`heatingTime = 240 s` (`E = 8640 J`), `roomHeatGain = 1.5 W`, `λ = 333 600 J/kg` (right: `m₁ = 26.978 g`,
`m₂ = 1.079 g`, `m₁ − m₂ = 25.899 g`, `λ = 333 600 J/kg`).

| Input                | Mistake                                                      | Physics                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `joulemeterZero`     | joulemeter zero knob left off 0 (J, finite)                  | Meter reads `E = sign·delivered·t + joulemeterZero`; melt is unchanged. `+200 J`: reads `8840 J`, `λ = 333 600·8840/8640 = 341 322 J/kg`. Theory `energy` stays `8640 J`.                                      |
| `joulemeterReversed` | joulemeter fitted turned round, input/output swapped (1 / 0) | Counts energy negative (`sign = −1`), melt unchanged: `E = −8640 J`, `λ = −333 600 J/kg`.                                                                                                                      |
| `heaterLead`         | heater leads not plugged into joulemeter output (1 / 0)      | `delivered = 0`: heater gives nothing, `E = 0`, both funnels melt `P_room·t/λ = 1.079 g`, `m₁ − m₂ = 0`, `latentHeatSeen = 0`.                                                                                 |
| `supplyLead`         | supply lead not plugged into joulemeter input (1 / 0)        | Same as `heaterLead = 0`: `delivered = 0`, `E = 0`, both funnels melt `1.079 g`, `m₁ − m₂ = 0`, `latentHeatSeen = 0`.                                                                                          |
| `heaterBuried`       | heater not pushed down into the ice (1 / 0)                  | Share `HEATER_AIR_SHARE = 0.15` (illustrative) warms the air instead of the ice (`toIce = 0.85·P = 30.6 W`). `m₁ = 23.094 g`, `m₁ − m₂ = 22.014 g`, `E = 8640 J`: `λ = 333 600/0.85 = 392 471 J/kg` (+17.6 %). |

Refusals:

- `joulemeterZero` non-finite: `Calorimetry input "joulemeterZero" must be a finite count in J, got …`.
- `joulemeterReversed`: `Calorimetry input "joulemeterReversed" must be 1 (turned round) or 0, got …`.
- `heaterLead` / `supplyLead`: `Calorimetry input "<id>" must be 1 (plugged in) or 0 (out), got …`.
- `heaterBuried`: `Calorimetry input "heaterBuried" must be 1 (pushed right down) or 0 (standing out of the ice), got …`.
- Melting past `iceMass`: `Latent heat: <melted> g of ice would melt, more than the <ice> g in the funnel; heat it for less time or at a lower power`.
- Theory (`predict`) reflects `delivered` and `toIce` (what really reached the ice), while ignoring `joulemeterZero`
  and `joulemeterReversed`.

Tests: `src/simulation/models/calorimetry.test.ts` (hand calculations in comments).

## 2. Data (`experiments/latent-heat.json`, `items.json`)

- `initialConditions`: `roomHeatGain: 1.5`, `iceMass: 0.3`, `timeLapse: 24`, `joulemeterZero: 0`,
  `joulemeterReversed: 0`, `heaterLead: 1`, `supplyLead: 1`, `heaterBuried: 1`.
- Pieces (cabinets E1, A1 on `ice-funnels` bench stand): `heater` (`immersion-heater`), `balance-heated`
  (`electronic-balance`, owns `balanceResolution`), `balance-control` (`electronic-balance`, optional), `joulemeter`
  (`joulemeter-1j`/`-100j`, owns `joulemeterResolution`), `supply` (`heater-supply`, owns `power`), `timer`
  (`digital-timer`, owns `heatingTime`).
- Setup steps:
  - `heater` (`attach` on `funnels`, mount `heater`): `fit.orient: "any"` with `finish` clamp `bury` (`"Lower the
heater's clamp until its element is buried in the ice"`, `input: "heaterBuried"`).
  - `balance` (`attach` `balance-heated` on `funnels`), `control` (`attach` `balance-control` on `funnels`,
    optional).
  - `joulemeter` (`attach` on `funnels`, mount `joulemeter`, `after ["heater"]`): `fit.orient: "reversible"` with
    `mistake {input: "joulemeterReversed", value: 1}` (quarter turn refused) and `finish` plug `heater-lead`
    (`"Plug the heater's leads into the joulemeter's output"`, `input: "heaterLead"`).
  - `zero` (`adjust` `joulemeter` on `funnels`, `kind: "zero"`, `of: "turn"`, tolerance `0.25` turns = ±25 J,
    `after ["joulemeter"]`): `shifts {input: "joulemeterZero", per: 100}`. `joulemeter-1j`/`-100j` carry
    `screw {step: 0.5, range: 3, start: -1.5}` (starts −1.5 turns = −150 J off; stepped knob, no `notch`).
    `standard`: `"Reads 0 J, within a quarter turn of the knob (±25 J)"`.
  - `supply` (`attach` on `funnels`, mount `supply`, `after ["joulemeter"]`): `fit.orient: "any"` with `finish` plug
    `supply-lead` (`"Plug the supply's lead into the joulemeter's input"`, `input: "supplyLead"`).
  - `timer` (`attach` on `funnels`, mount `timer`, `after ["supply"]`).
- Procedure steps: `read`, `assemble`, `zero`, `power`, `time`, `run` (`power.place: "supply"`), `results`, `reset`.
- `workspace.assembly`: purpose and six specifications (heater power, heating time, ice, heat from the room,
  balances, joulemeter), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`ice-funnels`, `immersion-heater`, `electronic-balance`, `joulemeter-1j`, `joulemeter-100j`, `heater-supply`,
`digital-timer`. Facts from descriptions and model (24/36/48 W, 2/4/6 min, 0.3 kg crushed ice at 0 °C, 1.5 W room
heat gain, 0.1 or 1 g balance, 1 J or 0.1 kJ joulemeter, 24× time lapse).

## 4. Props (`platform/render/props/heat.ts`, `bench/thermal-benches.ts`)

`HEAT_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `immersion-heater`,
`electronic-balance`, `joulemeter` (input sockets left, output right, zero knob between, 4-digit display at +z),
`heater-supply` (5 settings 20–60 W, display, knob and posts at +z). All ≤ 3000 triangles, fronts at +z.
`digital-timer` is a shared prop from `pilot.ts`.

The bench rig (`bench/thermal-benches.ts`, `iceFunnels`, registered as `ice-funnels`) draws the twin funnels and
beakers, shows the immersion heater only once fitted, and stands each beaker on its balance; the joulemeter, supply,
balances and timer are drawn as themselves on their mounts.

## 5. Tests

- `src/simulation/models/calorimetry.test.ts`: control-funnel melt (`26.98 g` vs `1.08 g`, λ and uncorrected λ'),
  over-melt refusal, N8d wrong setups (`joulemeterZero +200 J` → `341 322 J/kg`, `joulemeterReversed` →
  `−333 600 J/kg`, `heaterLead`/`supplyLead` out, `heaterBuried: 0` → `392 471 J/kg`, setup refusal).
- `src/gameplay/experiment/LatentHeatStation.test.ts`: assembly order and optional control balance, instrument-gated
  readings (`λ` and `m₂` need control balance), preset knobs, switch-on/off, joulemeter not zeroed (flagged D5),
  joulemeter turned round (negative λ), quarter turn refused, heater not buried (`1/0.85` too high), 30/144 fps
  determinism, Continue save/restore.
- `src/platform/render/props/heat.test.ts`, `src/platform/render/bench/heat-gas-by-hand.test.ts`.
- e2e `e2e/latent-heat.spec.ts` ("latent heat by hand: assemble from both walls, zero, 48 W for 6 min, switch on,
  read λ, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-R1-8`, `ni-R2-8`).
