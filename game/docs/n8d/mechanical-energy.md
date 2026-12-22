# N8d — mechanical-energy

Conservation of mechanical energy (`experiments/mechanical-energy.json`, model `mechanics.energy-track`).

## 1. Mistakes modelled (`src/simulation/models/energy.ts`)

Four optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values and gates placed
off the flat or far ramp are **refused** with their reason.

| Input         | Mistake                                                        | Physics                                                                                                                                                                                                                                                                                                     |
| ------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gateAOffset` | gate A slid off the middle of the flat (m, + towards far ramp) | Timed where it stands (`sA = gateAOffset`). With rolling resistance (`μ_r = 0.003`, no air), `dv²/ds = −2μ_r·g` on the flat: `+0.02 m` lowers entry `v₁²` by `2·0.003·9.81·0.02 = 0.0011772 m²/s²` (`speedA` slower); `−0.02 m` is faster by the same amount. Lossless: unchanged (`√(2gh)`).               |
| `gateBRise`   | gate B slid off its 0.06 m height mark on the far ramp (m)     | Beam stands at `gateHeight + gateBRise`, timed there, but the timer computes `E_B = m·(g·gateHeight + ½v_B²)` using the mark's `0.06 m`. Lossless (`h = 0.2 m`, `m = 0.5 kg`), `gateBRise = 0.01 m`: `v₁ = 1.635 m/s`, `v̄ ≈ 1.5966 m/s`, `E_B` reads short of the theory by `m·g·0.01 = 0.04905 J` exactly. |
| `gateALead`   | gate A's lead unplugged (`0`) or in timer socket B (`−1`)      | Unplugged: socket A reads `0` (`gateTimeA`, `speedA`, `kineticA`), gate B still reads. Both leads crossed (`−1`, `−1`): socket A shows gate B and socket B shows gate A (`E_B` uses `h_B = 0.06 m` with `speedA`).                                                                                          |
| `gateBLead`   | gate B's lead unplugged (`0`) or in timer socket A (`−1`)      | Unplugged: socket B reads `0` (`gateTimeB`, `speedB`, `energyB`), gate A still reads. One lead crossed into the other's occupied socket: gate A's lead (plugged first) holds the socket and gate B's finds no room (reads `0`).                                                                             |

Refusals:

- `gateAOffset` / `gateBRise` non-finite: `Energy track input "<id>" must be a finite distance/height in m, got …`.
- `gateALead` / `gateBLead` not in `{1, 0, −1}`: `Energy track input "gateALead" must be 1 (in socket A), 0 (not
plugged in) or −1 (in socket B), got …` (and symmetric for `gateBLead`).
- Gate A's flag past the flat (`|sA| + w/2 ≥ flatLength/2`, e.g. `0.14 m` with `w = 0.025`, `a = 0.15`): `Energy
track: light gate A stands <sA> m from the middle of the level section: its flag must pass the beam on the level
section`.
- Gate B's flag off the straight far ramp (e.g. `gateBRise = −0.02 m` putting beam below arc top `0.0402 m`):
  `Energy track: light gate B's flag must pass on the straight far ramp`.
- Cart stops before clearing gate B: `Energy track: the cart would stop before its flag clears light gate B at
<gateHeight> m; raise the release height or lower the losses`.
- Theory (`predict`) is of the track as it stands (gates at `sA` and `gateHeight + gateBRise`, never the timer's
  wrong `h_B` or crossed leads).

Tests: `src/simulation/models/energy.setup.test.ts` (hand calculations in comments) and `energy.test.ts`.

## 2. Data (`experiments/mechanical-energy.json`, `items.json`)

- `initialConditions`: `gravity: 9.81`, `flagWidth: 0.025`, `gateHeight: 0.06`, `rampAngle: 30`, `arcRadius: 0.3`,
  `flatLength: 0.3`, `rampLength: 0.72`, `rollingResistance: 0.003`, `cartDragArea: 0.005`,
  `sailDragCoefficient: 1.17`, `airDensity: 1.2`, `gateAOffset: 0`, `gateBRise: 0`, `gateALead: 1`, `gateBLead: 1`.
- Pieces (cabinet C3 on `energy-track` bench): `cart` (`energy-cart`, 0.25 kg, owns `releaseHeight`, `mass`), `bar`
  (`mass-bar`, 0.25 kg each, optional, sums into `mass`), `sail` (`card-sail-10`/`-15`/`-20`, optional, owns
  `sailArea`), `gate-a` and `gate-b` (`light-gate`), `timer` (`digital-timer`, owns `timerResolution`),
  `motion-sensor` (`motion-sensor`, optional).
- Setup steps:
  - `cart` (`attach` on `track`, mount `cart`, `fit.orient: "symmetric"`, `sums {parameter: "mass"}`; `energy-track`
    `cart` mount has `slide {axis: [-0.866025, 0.5, 0], range: [0.1, 0.3], start: 0.2, per: 2}`, no `notch`), `bars`
    and `sail` (optional on `cart`).
  - `gate-a` (`attach` on `track`, mount `gate-a`, `fit.orient: "symmetric"`), `gate-a-mark` (`adjust`,
    `kind: "align"`, `of: "slide"`, tolerance `0.003` m = ±3 mm): `shifts {input: "gateAOffset", per: 1}`,
    `slide {axis: [1, 0, 0], range: [-0.03, 0.03], start: 0.015, notch: 0.001}` (starts 15 mm off; 1 mm notches,
    Shift 0.25× fine adjust). `standard`: `"On its mark, the middle of the level section, within ±3 mm"`.
  - `gate-b` (`attach` on `track`, mount `gate-b`, `fit.orient: "symmetric"`), `gate-b-mark` (`adjust`,
    `kind: "align"`, `of: "slide"`, tolerance `0.003` m = ±3 mm): `shifts {input: "gateBRise", per: 0.57735}`
    (`tan 30°`, horizontal x slide to rise), `slide {axis: [1, 0, 0], range: [-0.03, 0.03], start: -0.015,
notch: 0.001}` (starts −15 mm off; 1 mm notches, Shift 0.25× fine adjust). `standard`: `"On its mark, where the
far ramp is 0.06 m up, within ±3 mm"`.
  - `timer` (`attach` on `track`, mount `timer`, `after ["gate-a", "gate-b"]`): `fit.orient: "any"` with two
    `finish` plugs — `gate-a-lead` (`"Plug gate A's lead into the timer's socket A"`, wrong on G: `"Plug gate A's
lead into socket B"`, `input: "gateALead"`) and `gate-b-lead` (`"Plug gate B's lead into the timer's socket B"`,
    wrong on G: `"Plug gate B's lead into socket A"`, `input: "gateBLead"`), en + vi.
  - `sensor` (`attach` `motion-sensor` on `track`, optional).
- Procedure steps: `read`, `assemble`, `mark-a`, `mark-b`, `height`, `run` (`release {place: "cart",
parameter: "releaseHeight"}`), `results`, `reset`, `sail`.
- `workspace.assembly`: purpose and six specifications (track, cart, flag, light gates, release height, timer),
  en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`energy-track`, `energy-cart`, `mass-bar`, `card-sail-10`, `card-sail-15`, `card-sail-20`, `light-gate`,
`digital-timer`, `motion-sensor`. Facts from descriptions and model (1.85 m valley track with 30° ramps, 0.3 m arcs
and 0.3 m flat, 0.25 kg cart + 0.25 kg steel bars, 0.025 m flag, 10/15/20 cm sails, h = 0.10–0.30 m, 0.1–10 ms
timer).

## 4. Props (`platform/render/props/mechanical-energy.ts`, `bench/energy-track.ts`)

`MECHANICAL_ENERGY_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `energy-cart` (four rubber
tyres, 0.025 m flag centred above body, front label), `steel-bar` (mass stamped on top), `card-sail` (printed +x
face, steel clip at foot). All ≤ 3000 triangles, fronts at +z. `light-gate`, `digital-timer`, and `motion-sensor`
are shared props from `pilot.ts`.

The bench rig (`bench/energy-track.ts`, `energyTrack`, registered as `energy-track`) sweeps the valley track from
`trackPoint`, draws the cart (spinning wheels, stacked bars, sized sail), both gates at their slid positions with
beam LEDs, and the timer panel only once fitted.

## 5. Tests

- `src/simulation/models/energy.setup.test.ts` (and `energy.test.ts`): `gateBRise 0.01 m` (`0.04905 J` short),
  `gateAOffset ±0.02 m` with rolling resistance, unplugged/crossed/colliding leads, refusals.
- `src/gameplay/experiment/MechanicalEnergyStation.test.ts`: assembly, bar mass sum and sail presets, release/catch/
  steady, gates off marks flagged (D5), leads unplugged and crossed, `symmetric` orient on cart and gates, sail
  losses, HandleSystem drag of cart to release height, Continue save/restore.
- `src/platform/render/props/mechanical-energy.test.ts`, `src/platform/render/bench/energy-track.test.ts`.
- e2e `e2e/energy-track.spec.ts` ("energy track by hand: fetch and fit, gates on their marks, draw the cart to h,
  let go, read the timer, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the
  `n8-int` regression (`ni-R1-2`, `ni-R2-2`; also second pass `ni-S1-2`, `ni-S2-2`).
