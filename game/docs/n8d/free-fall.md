# N8d — free-fall

Free fall (`experiments/free-fall.json`, model `kinematics.free-fall`).

## 1. Mistakes modelled (`src/simulation/models/freeFall.ts`)

Four optional setup inputs in `initialConditions` (absent: as it should be), checked by `timerWorks(inputs)`. The
ball's motion (`y`, `v`, `a`, `clock`) and the theory (`predict`) are always the true fall; the timer shows `timer`
and `timedSpeed` only when `timerWorks` is true, else both are `0`. No setup input throws a refusal in the model.

| Input        | Mistake                                                        | Physics                                                                                       |
| ------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `gateOffset` | light gate slid aside of the ball's vertical path (m)          | A sphere of radius `ballRadius` (default `0.025` m, 50 mm ball) cuts the beam while `         | gateOffset | < ballRadius` (`4 mm`or`−24 mm`still times`T = √(2h/g) = 0.553 s`, `v = −5.4249 m/s`for`h = 1.5 m`, `g = 9.81 m/s²`). At ` | gateOffset | ≥ 0.025 m` (`25`, `30`, `−50 mm`), the ball misses the beam: `fall-time`and`impact-velocity`read`0`, while `y`, `v`and`clock` finish normally. |
| `magnetLead` | electromagnet lead unplugged (`0`) or in timer socket B (`−1`) | Timer never starts (or starts on landing when crossed): `timer = 0`, `timedSpeed = 0`.        |
| `gateLead`   | light gate lead unplugged (`0`) or in timer socket A (`−1`)    | Timer never stops (or waits for a stop that already passed): `timer = 0`, `timedSpeed = 0`.   |
| `ballRadius` | ball radius (m, default `0.025`)                               | Sets the miss threshold for `gateOffset` (a 50 mm radius ball still cuts a gate 30 mm aside). |

Tests: `src/simulation/models/freeFall.test.ts` (hand calculations in comments).

## 2. Data (`experiments/free-fall.json`, `items.json`)

- `initialConditions`: `initialVelocity: 0`, `ballRadius: 0.025`, `gateOffset: 0`, `magnetLead: 1`, `gateLead: 1`.
- Pieces (cabinets C4, B1 on `drop-tower` corner stand): `magnet` (`electromagnet`, owns `height`), `ball`
  (`drop-ball`), `light-gate` (`light-gate`), `timer` (`digital-timer`, owns `resolution`), `motion-sensor`
  (`motion-sensor`, optional).
- Setup steps:
  - `magnet` (`attach` on `tower`), `ball` (`hang` on `magnet`, `after ["magnet"]`), `height` (`slide` `magnet` on
    `tower`, `slides {parameter: "height"}`, `range [0.2, 3]`, `start 1.5`, no `notch`, `after ["ball"]`).
  - `gate` (`attach` on `tower`, mount `gate`): `fit.orient: "symmetric"` (either way along its beam, quarter turn
    across refused).
  - `gate-plumb` (`adjust` `light-gate` on `tower`, `kind: "align"`, `of: "slide"`, tolerance `0.005` m = ±5 mm,
    `after ["gate", "magnet"]`): `shifts {input: "gateOffset", per: 1}`. `drop-tower`'s `gate` mount has
    `slide {axis: [1, 0, 0], range: [-0.05, 0.05], start: 0.03, notch: 0.001}` (starts 30 mm off — past the 25 mm
    ball radius so an unaligned gate misses the ball; 1 mm graduation notches, Shift 0.25× fine adjust). `standard`:
    `"Straight under the electromagnet, within ±5 mm"`.
  - `timer` (`attach` on `tower`, mount `timer`, `after ["magnet", "gate"]`): `fit.orient: "any"` with two `finish`
    plugs — `magnet-lead` (`"Plug the electromagnet's lead into the timer's socket A (start)"`, wrong on G: `"Plug
the electromagnet's lead into socket B"`, `input: "magnetLead"`) and `gate-lead` (`"Plug the light gate's lead
into the timer's socket B (stop)"`, wrong on G: `"Plug the light gate's lead into socket A"`,
    `input: "gateLead"`), en + vi.
  - `sensor` (`attach` `motion-sensor` on `tower`, optional).
- Procedure steps: `read`, `assemble`, `height`, `run` (`trigger.place: "magnet"`), `results`, `reset`.
- `workspace.assembly`: purpose and four specifications (drop height, ball, release, timer), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`drop-tower`, `electromagnet`, `drop-ball`, `light-gate`, `digital-timer`, `motion-sensor`. Facts from the items'
descriptions and model (h = 0.2–3 m to the ball's lowest point, 50 mm / 0.51 kg steel ball, timer resolution 1 ms
to 100 ms, simulated gravity presets on the tablet).

## 4. Props (`platform/render/props/mech-a.ts`, `platform/render/towerModel.ts`)

`MECH_A_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `electromagnet` (lamp and label on
+z, pole disc at the bottom, knob at −x) and `drop-ball` (25 mm radius steel sphere), ≤ 3500 triangles, fronts at
+z. `light-gate`, `digital-timer`, and `motion-sensor` are shared props from `pilot.ts`.

The tower rig (`src/platform/render/towerModel.ts`) draws the column, height scale from the floor, carriage with
electromagnet jaws and lamp (jaws open and lamp goes out on release), and falling ball.

## 5. Tests

- `src/simulation/models/freeFall.test.ts`: textbook theory and upward throw, stepped runs across h and g presets,
  N8d setup inputs (4 mm / −24 mm still cut, 25 / 30 / −50 mm missed giving 0, 50 mm ball radius threshold, leads
  out or crossed giving 0, live timer clock).
- `src/gameplay/experiment/FreeFallStation.test.ts`: assembly order and refusals, instrument-gated readings, timer
  range switch and simulated g, electromagnet release to run, unplumbed gate noticed/flagged (missed vs < 25 mm
  still timing), gate `symmetric` orient, leads out or crossed, room/column height refusal, frame-rate invariance,
  Continue save/restore.
- `src/platform/render/props/mech-a.test.ts`, `src/platform/render/towerModel.test.ts`.
- e2e `e2e/free-fall.spec.ts` ("free fall by hand: assemble the tower, set h, plumb the gate, switch off, read t,
  put back, run again"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int`
  regression (`ni-R1-7`, `ni-R2-7`).
