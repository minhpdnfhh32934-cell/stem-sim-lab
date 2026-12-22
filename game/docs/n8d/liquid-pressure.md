# N8d — liquid-pressure

Experiment `liquid-pressure` (model `fluids.liquid-pressure`), brought to the N8 standard. Batch name
`liquid-pressure`, branch `feat/n8d-liquid-pressure`.

## 1. Mistakes modelled (`src/simulation/models/liquidPressure.ts`)

Both are optional setup inputs in `initialConditions` (absent: as it should be), refused with a reason
out of their domain, and the **theory (`predict`) stays that of the settings** — what the student
expects — so a wrong setup shows as a run off its theory.

| Input       | Values                                              | Physics                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fillLevel` | 1 to the mark · 0 not topped up · −1 poured past it | The surface stands 0 / −2 cm / +2 cm from the tank's mark (the 0 of its depth scale). The probe goes down h on the scale from the mark, so the membrane is `max(0, travel + rise)` under the surface: ρ·g·depth and Δh are those of that depth, not of h. h = 20 cm of water: 18 cm → ρ·g·h = 998.2·9.81·0.18 = 1762.62 Pa, Δh = 0.18 m; 22 cm → 2154.32 Pa, Δh = 0.22 m. With the surface 2 cm low the membrane is dry (0 Pa) until the probe has gone 2 cm. |
| `tubeSeal`  | 1 sealed · 0 leaks                                  | A tube not pushed home on the probe's rod: the air stays at the room's pressure, the manometer's levels stay level. Δh = 0, ρ·g·h read as 0, p = p0. The probe's own depth is unchanged.                                                                                                                                                                                                                                                                      |

Not modelled, on purpose: the manometer's **zero offset**. Both levels are read off the scale by the same
offset, so it cancels in the difference Δh — the existing notice already says so. The adjustment gets a
`standard` but no `shifts` (inventing an effect would be dishonest). The probe's heading and the
bottle's are the same either way (Pascal: a liquid presses equally in every direction): `orient: any`.

Unit tests (`liquidPressure.test.ts`, "wrong setups"): hand calculations in comments; 13 tests PASS.

## 2. Data (`experiments/liquid-pressure.json`)

- `initialConditions`: `tubeSeal: 1`, `fillLevel: 1`.
- Liquid step: `fit.finish[fill]` ("Pour in until the surface is level with the tank's mark"), `wrong`
  ("Pour in past the tank's mark (the surface 2 cm too high)"), `input: fillLevel`. Done 1, done wrong −1,
  not done 0 (the tank is short). Kind `clamp` is a label only (the schema has screw/plug/clamp).
- Manometer step: `fit.finish[tube]` (`plug`: "Push the manometer's tube home on the probe's rod"),
  `input: tubeSeal` (not done → 0, leak).
- Probe step: `fit: {orient: any}`. Every label en + vi. Flags in the record: `liquid:fill:undone`,
  `liquid:fill:wrong`, `manometer:tube:undone`; notices are the engine's generic ones.
- `zero` adjustment: `standard` "0 level with both water levels, within ±1 mm" (en + vi).
- `workspace.assembly`: purpose and four specifications (tank, liquids, probe, manometer), en + vi.

## 3. Info (`items.json`)

`info` (what / does / use / specs, en + vi) for `pressure-tank`, `thistle-probe`, `u-tube-manometer`;
only facts from the items' descriptions and the model. The liquid bottles are shared with buoyancy
(`bottle-water`, …): not touched here.

## 4. Props (`src/platform/render/props/liquid-pressure.ts`, registered in `props/index.ts`)

New prop names `thistle-probe` and `u-tube-manometer` in `gameplay/props.ts`, set on the two items'
`visual.prop`.

- Probe (0.05 × 0.3 × 0.05): glass thistle funnel, rubber band and stretched membrane at its mouth,
  steel neck collar and rod, red depth stop with thumbscrew to the front (+z), hose barb and rubber hose
  to the side, top cap.
- Manometer (0.5 × 0.16 × 0.02, lying along x like its item; fitted it is turned a quarter about z, bend
  down): white board with aluminium edges, glass U-tube with its water at one level in both limbs, scale
  with a tick each cm and figures every 5 cm, rubber sleeve on the open limb, two studs behind.
  Tests: `props/liquid-pressure.test.ts` (6 tests PASS).

Not done: the tank has no new prop — its bench rig (`bench/pressure-tank.ts`) already draws tank,
scale, stand and the fitted probe/manometer, and the rig was not changed to use the new props.

## 5. Station tests (`LiquidPressureStation.test.ts`)

`assembled()` now takes `fill` (`mark`/`short`/`over`) and `sealed`, doing the finishing actions
(`finish`, `finish-wrong`); four new cases (short, over, leaking, all right) with numbers, flags, notices
and CSV. 13 tests PASS. No orientation helper is needed (`orient: any`).

## Decisions for the owner

- The fill and the tube are finishing actions; an unfinished action does not block RUN (engine rule), the
  run goes wrong and is flagged.
- ±2 cm for a short / over-filled tank is a chosen, plausible size (`FILL_MISS`).
- `clamp` as the kind of the fill action is a stand-in.
- The e2e `e2e/liquid-pressure.spec.ts` was **not** updated and **not run**: it must press E at the bottle
  and at the manometer after fitting them (their finishing actions) or its results will be those of a
  short, leaking set-up.

## Limitations

The bench rig shows the liquid at the mark and the manometer's levels from the run; it does not draw a
short or over-full tank, or a loose tube.
