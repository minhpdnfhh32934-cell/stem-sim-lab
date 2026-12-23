# N8d — hookes-law

Hooke's law (`experiments/hookes-law.json`, model `mechanics.spring`).

## 1. Mistakes modelled (`src/simulation/models/spring.ts`)

Two optional setup inputs in `initialConditions` (absent: as it should be), applied via
`ruleReading(x, inputs) = ruleSense · (x + ruleZero)`. The spring's own motion (`extension`, `displacement`,
`velocity`, `length`, `force`, `ratio`) and the theory (`predict`) are unchanged; only the rule's outputs
(`ruleExtension`, `ruleLength = L₀ + ruleExtension`, `ruleRatio = m·g / ruleExtension`) carry the mistake. No setup
input throws a refusal in the model (elastic-limit / slack checks live in the station).

| Input       | Mistake                                                         | Physics                                                                                                                                                                                                                                                                         |
| ----------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ruleZero`  | rule's 0 not level with the unloaded pointer's mark (m)         | Pointer already reads `ruleZero` with nothing hanging, so `ruleExtension = x + ruleZero`. Held at rest (`m = 0.2 kg`, `k = 50 N/m`, `L₀ = 0.2 m`, `Δl = 0.03924 m`, `m·g = 1.962 N`), `ruleZero = 0.03 m` reads `Δl = 0.06924 m`, `L = 0.26924 m`, `k = 28.336 N/m` (not `50`). |
| `ruleSense` | rule clipped on end for end (`1` right, `−1` numbers rising up) | Extension read with the wrong sign: `ruleExtension = −(x + ruleZero)`. At `ruleSense = −1` alone: `Δl = −0.03924 m`, `L = 0.16076 m`, `k = −50 N/m`. Combined with `ruleZero = 0.01 m`: `Δl = −0.04924 m`, `k = −39.846 N/m`.                                                   |

Tests: `src/simulation/models/spring.test.ts` (hand calculations in comments).

## 2. Data (`experiments/hookes-law.json`, `items.json`)

- `initialConditions`: `gravity: 9.81`, `naturalLength: 0.2`, `ruleZero: 0`, `ruleSense: 1`.
- Pieces (cabinets C4, A1, B4, C3, A4 on `spring-stand` corner stand): `spring` (`spring-k5`…`spring-k200`, owns
  `stiffness`), `rule` (`metre-rule`, owns `resolution`), `hanger` (`slotted-hanger`, 50 g, owns `mass`, `offset`),
  `mass` (`slotted-mass-50g`…`slotted-mass-2kg`, optional, sums into `mass`), `vane` (`damping-vane-005`…`2`, owns
  `damping`), `motion-sensor` (`motion-sensor`, optional).
- Setup steps:
  - `spring` (`attach` on `frame`, mount `spring`).
  - `rule` (`attach` on `frame`, mount `rule`): `fit.orient: "reversible"` with `mistake {input: "ruleSense",
value: -1}` (half a turn off clips it on end for end; quarter turn refused).
  - `zero` (`adjust` `rule` on `frame`, `kind: "zero"`, `of: "slide"`, tolerance `0.002` m = ±2 mm, `after
["rule"]`): `shifts {input: "ruleZero", per: 1}`. `spring-stand`'s `rule` mount has `slide {axis: [0, 1, 0],
range: [-0.05, 0.05], start: 0.03, notch: 0.001}` (starts 3 cm off; 1 mm graduation notches, Shift 0.25× fine
    adjust; tilted 90° about z). `standard`: `"0 level with the unloaded pointer's mark, within ±2 mm"`.
  - `hanger` (`hang` on `spring`, `sums {parameter: "mass", anyOrder: true}`), `masses` (`hang` on `hanger`,
    optional, `sums {parameter: "mass", anyOrder: true}`), `vane` (`attach` on `hanger`), `sensor` (`attach` on
    `frame`, mount `sensor`, optional).
- Procedure steps: `read`, `assemble`, `zero`, `run` (`release {place: "hanger", parameter: "offset"}`), `results`,
  `reset`.
- `workspace.assembly`: purpose and five specifications (springs, elastic limit, load, rule, damping vane),
  en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`spring-stand`, `spring-k5`/`-k10`/`-k20`/`-k50`/`-k100`/`-k200`, `metre-rule`, `slotted-hanger`,
`slotted-mass-50g`/`-100g`/`-200g`/`-500g`/`-1kg`/`-2kg`, `damping-vane-005`/`-01`/`-02`/`-05`/`-1`/`-2`,
`motion-sensor`. Facts from descriptions and model (k = 5–200 N/m, L₀ = 0.20 m, 0.60 m elastic limit, m = 0.05–5 kg,
0.7 m rule on 1/5/10 mm edges, ζ = 0.05–2).

## 4. Props (`platform/render/props/mech-a.ts`, `platform/render/hookeModel.ts`)

`MECH_A_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `spring-coil` (coil along y between
two eyes, tag at +z), `slotted-hanger` (base disc, pointer collar, top eye), `slotted-mass` (slotted disc with
engraved mass), `metre-rule` (0.7 m rule with ticks and figures), `damping-vane`. All ≤ 3500 triangles, fronts at
+z. `motion-sensor` is a shared prop from `pilot.ts`.

The stand rig (`src/platform/render/hookeModel.ts`) draws the column, 14-turn coil spread in place to the spring's
length, hanger and slotted discs shown only when fitted, red pointer and ruler.

## 5. Tests

- `src/simulation/models/spring.test.ts`: statics and damped/overdamped dynamics, period/decay measurements, N8d
  rule setup mistakes (`ruleZero` 3 cm reading `Δl = 0.06924 m` and `k = 28.336 N/m`, `ruleSense = −1` reading
  `k = −50 N/m`, combined `k = −39.846 N/m`, motion sensor samples unchanged).
- `src/gameplay/experiment/HookeStation.test.ts`: assembly order and interchangeable 50 g/100 g masses, rule edge
  presets, release/catch/steady, static measurement, rule off zero (flagged D5), rule clipped end for end
  (`k` negative), elastic limit refusal, 30/144 fps determinism, Continue save/restore and checklist.
- `src/platform/render/props/mech-a.test.ts`, `src/platform/render/hookeModel.test.ts`.
- e2e `e2e/hooke.spec.ts` ("hooke's law by hand: assemble from the cabinets, zero the rule, hang the masses, let go,
  read Δl, reload"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-R1-7`, `ni-R2-7`; also second pass `ni-S1-2`, `ni-S2-2`).
