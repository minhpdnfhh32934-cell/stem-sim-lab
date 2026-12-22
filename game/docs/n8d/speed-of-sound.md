# N8d — speed-of-sound

One experiment: the resonance tube (`waves.resonance-tube`, station `waves-optics/tube`).

## 1. Mistakes modelled (`src/simulation/models/resonanceTube.ts`)

Both are optional setup inputs in `initialConditions` (default 0; absent = as it should be), refused
with a reason outside their domain.

| Input            | Mistake                                  | Physics                                                                                                                                                                                                                                                                                            | Domain        |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `tubeTilt` (°)   | the tube leans in its clamp              | the resonance is along the tube's axis: L_axial = λ/4 − e, 3λ/4 − e. The rule is vertical and the water level horizontal, so it reads cos θ × the axial lengths: L1, L2 and λ_read = 2(L2 − L1), v_read = f·λ_read are all cos θ of the true ones. Loudness peaks where the axial length is right. | \|θ\| ≤ 30°   |
| `zeroOffset` (m) | the rule's 0 is not at the mouth's level | every length read (column, L1, L2) is z more; λ = 2(L2 − L1) and v are unchanged (a good teaching point: the difference cancels it, as it cancels e).                                                                                                                                              | \|z\| ≤ 0.1 m |

Hand numbers (in the tests): f = 512 Hz, 20 °C, r = 1.5 cm → tilt 10°: L1 = 0.156176 m, L2 = 0.486255 m,
v_read ≈ 338.0 m/s against 343.2 (1.5 % low). In the world's station the tube is clamped 3° off: cos 3° = 0.998630,
v_read = 342.746 m/s. Zero 2 cm up: L1 = 0.178585, L2 = 0.513755 m, v unchanged.
`predict` stays the upright, zeroed theory (a wrong setup is compared with the true value).

## 2. Data (`experiments/speed-of-sound.json`)

- `upright` adjustment: `shifts {input: tubeTilt, per: 1}` (the tube's turn is in degrees: 1 per ° → no conversion),
  `standard` "Upright, within ±0.5°" (vi too); notice rewritten to say what the run did.
- New adjustment `scale-zero` (place `scale`, `of: slide`, `kind: zero`, tolerance 2 mm): `shifts {input: zeroOffset, per: 1}`
  (the slide is in metres → no conversion; the slide up = the 0 above the mouth = reads more), `standard` "0 level with
  the mouth, within ±2 mm". Never a gate for RUN. The rule's mount (`resonance-tube-rig` `scale`, items.json) got a
  `slide` (axis y, range ±5 cm, start 2 cm): fitted it starts 2 cm off and must be slid to 0.
- All four mounting steps (tube, fork, rule, microphone) have `fit.orient: any`: the tube is round, the fork's tines and
  the microphone's capsule work the same either way, the rule is clipped to a fixed face. Nothing here is a wrong
  _socket_, so no `fit.mistake`, no `finish`.
- `workspace.assembly`: purpose and five specs (en/vi), all from the items' descriptions and the model.

## 3. Items' `info` (en + vi)

`resonance-tube-rig`, `resonance-tube`, `tuning-fork-384/440/512`, `metre-rule`, `microphone`: what / does / use / specs,
only facts in the descriptions or the model. **`metre-rule` and `microphone` are shared with other experiments** (spring,
strings, oscilloscope): their `info` and new `prop` are written generally; other batches may touch the same lines.

## 4. Props (`src/platform/render/props/speed-of-sound.ts`, `SPEED_OF_SOUND_PROPS`)

New prop ids in `gameplay/props.ts`: `resonance-tube`, `metre-rule`, `tuning-fork-384/440/512`, `microphone`.

- Tube: open glass wall (outer and inner skin, fire-polished mouth bead at +x), rubber stopper, steel nipple and a hose
  at the foot (−x), two printed bands. Lies along x as its item box does (the bench rig draws the fitted tube itself).
- Rule: ticks every 5 mm (long each cm) as planes on the top face and the +z edge, tens of cm numbered on both, a red
  0 mark at +x (the mouth's end once clipped upright), steel end cap.
- Forks: foot peg, flat stem with the frequency stamped up it (+z), U bend and two round tines.
- Microphone: weighted base, stand, amplifier box with offset screw (slot) and power lamp, capsule pointing +z behind an
  aluminium grille, lead to the floor.
- At the merge into feat/n8-int only the tube was kept: the rule, the forks and the microphone are shared items
  that already had models (`metre-rule` from mech-a, `tuning-fork-*` and `bench-microphone` from sound-frequency),
  so this branch's three builders and their prop names were removed and the five items' info texts merged with the
  spring stand's, the string bench's and the oscilloscope bench's.
  Shared geometry helpers come from `pilot.ts` (`glyphs`, `tube`, `alongZ`, `assemble`); `fit.yaw` stays 0. Not done: the
  bench rig (`bench/resonance-tube-rig.ts`) is unchanged (water, reservoir, stand as before).

## 5. Tests

- `src/simulation/models/resonanceTube.test.ts`: tilt, zero, domain refusals (hand calculations in comments).
- `src/gameplay/experiment/SpeedOfSoundStation.test.ts`: fit helper aims at the socket (`aimAtMount`); `assembled` slides
  the rule to 0; one case each for the tilt (cos 3°, flag `upright`) and the rule zero (flag `scale-zero`, λ and v equal).
  `turnHeldTo` is not used: every piece is `any`.
- `src/platform/render/props/speed-of-sound.test.ts`: box, parts, triangles, fronts.
- e2e `speed-of-sound.spec.ts`: not run; its saved fits have the rule `slide: 0`, so it should still hold.

## Decisions for the owner

- The tilt is modelled as the rule reading cos θ of the axial length (rule vertical, tube leaning). Physically right but
  it means the "3° off" start gives a 0.14 % error — small by design of the world's clamp.
- The rule now starts 2 cm off its zero: a new, optional step before the run (never blocks RUN).
- No wrong-socket or wrong-way-round mistakes exist here; say if you want e.g. the fork stamped side wrongly modelled.

## Limitations

- The bench rig and the stand were not remodelled. The rule's slide is along world-vertical in the stand's frame.
