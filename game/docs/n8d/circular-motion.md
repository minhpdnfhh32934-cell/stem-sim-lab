# N8d — circular-motion (batch `circular-motion`)

Uniform circular motion: a rubber bung whirled on a nylon string over a tube, the hanger's weight
M·g the tension. Model `mechanics.circular-motion` (`src/simulation/models/circular.ts`).

## 1. Mistakes modelled (setup inputs in `initialConditions`, absent = as it should be)

| Input            | Mistake                                                         | Physics                                                                                                                                                                                                                                   | Hand numbers (M 0.2 kg, m 0.04 kg, L set 0.30 m, g 9.81)                                                                                                           |
| ---------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `clipGap` (m)    | The marker clip is left below the tube instead of just under it | The clip stays a fixed string length from the bung, so a clip s below the tube has drawn s of string down through it: the bung whirls on L − s. ω² = M·g/(m·(L − s)); r = (L − s)·cos β; the circle is (L − s)·sin β below the tube's top | s = 0.05 m: L = 0.25 m, ω² = 1.962/0.01 = 196.2 rad²/s², T² = 4π²/ω² = 0.2012152 s², r = 0.25·√0.96 = 0.244949 m, drop 0.05 m; ten turns 4.4857 s against 4.9138 s |
| `clipGrip` (1/0) | The marker clip is not squeezed shut on the string              | An unsqueezed clip holds nothing: the hanger draws the string down until the bung is at the tube, so there is no length to whirl on                                                                                                       | Refused with its reason (a run the room cannot show)                                                                                                               |

Decision for the owner: the **theory** (`predict`) stays that of the L the player _set_ (the clip
just under the tube), so the measured values show the error against it (T_measured/T_theory =
√(0.25/0.30) = 0.913 for the example). The pendulum pilot instead makes the theory the real
swing's; here a student's calculation is from the L they wrote down, which is what the theory
panel plays. Domain: 0 ≤ clipGap < L; `clipGrip` 0 or 1, else refused.

## 2. Data (`experiments/circular-motion.json`)

- `initialConditions`: `clipGap` 0, `clipGrip` 1.
- Adjustment `clip-at-tube` (the hanger's slide, m; 0 = the clip just under the tube, tolerance
  5 mm): `shifts {input: clipGap, per: 1}`. Unit conversion: the hanger's slide is already in
  metres of clip below the tube, so 1 m of slide = 1 m of `clipGap`. `standard`: "Clip just under
  the tube, within ±5 mm". The hanger's slide starts at 3 cm, so a hanger not drawn down runs on
  L − 0.03 m (flagged `clip-at-tube`, the notice says how). Within the tolerance the shift still
  applies (e.g. 4 mm: L − 0.004 m) without a flag, as a real clip 4 mm low would.
- The marker clip step has a mount (`clip`) and `fit` with the finishing action `clamp`
  "Squeeze the clip shut on the string" feeding `clipGrip` (1 done, 0 not done): RUN is refused
  until it is done. The string, bung, hanger, stopwatch and camera have `fit.orient: any`
  (nothing changes whichever way round they stand, so no wrong way). The slotted masses have
  none (they slip down a stem, any socket).
- Every label en + vi; the e2e `e2e/whirl.spec.ts` presses the squeeze (NOT RUN).

## 3. Assembly and info

- `workspace.assembly`: purpose and five specifications (L 0.20–0.40 m, bung 30/40/50 g, M
  0.1–0.4 kg, N = 10 turns, stopwatch 0.01–0.2 s), en + vi; `standard` on the one adjustment.
- `info` (what / does / use / specs, en + vi) on: whirling frame, nylon string, the three bungs,
  the hanger, the marker clip, the overhead camera, and the shared stopwatch and 100 g slotted
  mass. The stopwatch and slotted mass are shared with other experiments (the capacitor, the
  spring stand): a merge conflict there is possible; keep one `info`.
- No box sizes were invented: specifications only from the items' descriptions and physical
  masses and the model's ranges.

## 4. Props (`src/platform/render/props/circular-motion.ts`)

Registered in `props/index.ts` and `gameplay/props.ts` (`PROPS`, seven names), used through the
items' `visual.prop`. Each in its item's box, floor at −h/2, one body part, front at +z (so
`fit.yaw` stays 0; every piece here is `orient: any`, so no rig draws `PieceState.quarter`):

- `rubber-bung`: tapered plug in the item's own width (30/40/50 g differ), dark string hole on top.
- `whirl-string`: a hank on a wooden spool lying flat, wound turns, a trailing end with a tied loop.
- `whirl-hanger`: flange, stem for the slotted masses, steel collar and eye.
- `marker-clip`: a paper clip's two nested wire loops lying flat.
- `overhead-camera`: housing, lens (+z) with LED, ball joint, boom and a screw clamp at −x.
- The shared stopwatch and 100 g slotted mass: this branch drew its own (`whirl-stopwatch`,
  `slotted-brass-mass`); at the merge into feat/n8-int they were dropped for the existing shared
  models, `elec-stopwatch` (elec batch) and `slotted-mass` (mech-a batch), and their info texts
  were merged with the capacitor's and the spring stand's.

The whirling frame keeps its existing bench model (`bench/whirling-apparatus.ts`, not touched).
Test: `props/circular-motion.test.ts` (each prop in its box, parts, triangles, fronts).

## 5. Tests

- `src/simulation/models/circular.test.ts`: the clip gap (hand numbers in the comment), the theory
  kept at the L set, the refusals (PASS).
- `src/gameplay/experiment/WhirlStation.test.ts`: the fit helper aims at each socket and squeezes
  the clip; one case per mistake (clip below the tube: results and flags; clip not squeezed: RUN
  refused) (PASS).
- `src/platform/render/props/circular-motion.test.ts`: boxes, parts, triangles, fronts, info
  cards in both languages (PASS).
- `npx vitest run --maxWorkers=1 src/content src/gameplay/experiment src/platform/render/props
src/simulation/models/circular.test.ts src/platform/render/bench/whirling-apparatus.test.ts`:
  1319 PASS, 1 FAIL: `NewtonStation.test.ts` "runs the same at any frame rate" timed out at 5 s on
  the loaded machine (a pilot test, nothing of this batch's; not rerun alone).
- e2e `e2e/whirl.spec.ts`: a step pressing the squeeze was added, NOT RUN.

## Limitations

- The refusal for an unsqueezed clip shows the generic "change a dial" text to the player.
- The frame (`bench/whirling-apparatus.ts`) and its rig were not remodelled.

## Decisions for the owner

- The theory stays at the L set (above).
- The unsqueezed clip is a model refusal, not a run that goes wrong: with nothing holding the
  string the hanger would pull the bung into the tube. The player is shown the generic "model does
  not cover these settings: change a dial" and the column's "Squeeze the clip shut on the string".
  The model's own English reason goes only to the log.
