# N8d — force-composition (batch `force-composition`)

One experiment: **force-composition** (the force board: ring, ring clamp, three spring balances).

## 1. Models first — `simulation/models/concurrentForces.ts`

Optional setup inputs (absent: as it should be), in the experiment's `initialConditions`, refused with a reason out of their domain:

| Input                                      | Mistake                                                     | Physics                                                                                                                                                                                                                                                               |
| ------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zero1`, `zero2`, `zero3` (N, within ±0.5) | A balance not zeroed (its screw starts 0.15 N under)        | The dial reads its zero error on top of the force: reading_i = force_i + z_i. The pulls are those set, so R and the theory are unchanged and the reading differs from them (a mistake in the measuring). Balance 3: F3 = R + z3, F3² = (R + z3)².                     |
| `protractorFlip` (0/1)                     | The clamp's angle read from the wrong end of the protractor | The ring is really pulled at 180° − α. R, θ and the settling are those of that angle (the theory is the physics of the setup as it stands, N8b decision); cos α, what the student plots, is the set one, so F3² against cos α has slope −2·F1·F2 instead of +2·F1·F2. |

Hand calculations are in the comments of `concurrentForces.test.ts`: 3 N and 4 N at 90° with z = (−0.15, +0.10, +0.15) read 2.85, 4.10, 5.15 N (F3² = 26.5225); 3 N and 4 N, 60° set but flipped → 120°: R² = 9 + 16 + 24·cos 120° = 13, θ = 73.898°, cos α stays 0.5; the F3²–cos α points lie on 25 − 24·cos α.

## 2. Data — `experiments/force-composition.json`

- `initialConditions`: `zero1..3: 0`, `protractorFlip: 0`.
- The three zero adjustments: `shifts {input: zeroN, per: 1}`. Unit conversion: the balance's zero screw (`screw` on the item) is in **newtons** (step 0.05 N, range ±0.3 N, start −0.15 N), so the screw's value is already the zero error in N: `per` = 1 N/N. `standard`: "Reads 0 with nothing pulling it, within ±0.025 N" (en + vi); notices rewritten to say how the run went (the dial adds its error; the pull itself is as set).
- The ring clamp's step: `mount: rim`, `fit {orient: reversible, mistake {protractorFlip: 1}}` (fitted half a turn round it reads the other end; across the protractor it does not go in). The ring and the three balances: named mounts, `orient: any` (no consequence either way).
- No plugs or leads in this experiment, so no `finish`.

## 3. Assembly column and info

`workspace.assembly` (purpose, five specifications, en/vi) — offers Assemble. `info` (what / does / use / specs, en + vi) for the force board, the ring, the ring clamp and the three balances (0.05 / 0.1 / 0.2 N). Specs only from the items' descriptions and the model (50 N/m, 10 N, divisions, mass). **For the lead's review (Vietnamese).**

## 4. Models (render) — `platform/render/props/force-composition.ts` (registered in `props/index.ts`, `FORCE_PROPS`)

- **Spring balance** (3 props: `spring-balance`, `-fine`, `-coarse`): yellow barrel, white scale strip on the front with a tick for every division of that version (51 / 101 / 201 ticks), longer at half and whole newtons, figures 0–10 every 2 N, black caps, slotted zero screw under the barrel, steel hook at the foot, pin eye at the head, red indicator ring at 0. 1 cm a newton (`BALANCE_SCALE`).
- **Ring clamp**: back plate and front jaw joined by a web, red pointer line on the front, knurled thumbscrew, steel peg for the balance.
- **Light steel ring** with its three strings and knots (the rig draws its own strings).
- `bench/force-board.ts`: the rig draws these models (the ring, the clamp at α on the board's face, each balance along its line, balance 3 in the divisions chosen), the indicator moving along the scale: 0 N at the pin end, 1 cm a newton, pinned at its ends. Fronts at +z; `fit.yaw` stays 0. Gaps: the board itself (white board, protractor ring and ticks) is the old primitive frame, not remodelled.
- `Prop` union gained five names (`gameplay/props.ts`); five items got `visual.prop`.

## 5. Tests

- `simulation/models/concurrentForces.test.ts` (+5 cases: zero errors, at the start of a run, flip, unchanged at 90° / absent, refusals).
- `gameplay/experiment/ForceBoardStation.test.ts`: the `fit` helper aims at the socket and squares the piece (`aimAtMount`, `turnHeldTo`); unzeroed balances now run off by the zero error (F3 = √13 − 0.15); one balance off; the clamp half a turn round runs at 180° − α with its flag `clamp:turned` and notice; across does not go in.
- `props/force-composition.test.ts` (new), `bench/force-board.test.ts` (+2).

## Decisions for the owner

- The zero error shifts the reading, not the pull (it is a dial error). So F3 differs from the theory by exactly z3; F1 and F2 read on balances 1 and 2 differ from what was set.
- "Wrong protractor end" is modelled as the supplement (180° − α); the board's printed protractor has no figures to read it from, only ticks.
- The ring, board and balances 1/2 fitted another way carry no mistake (any).

## Limitations / not done

- Nothing was seen in a browser; no performance number.
- e2e `e2e/force-board.spec.ts` was **not updated and NOT RUN**: its `fit` now needs the piece aimed at its socket (the clamp squared with `squareHeld`); the spec aims at a fixed board spot.
- The board's frame has no numerals on the protractor.
