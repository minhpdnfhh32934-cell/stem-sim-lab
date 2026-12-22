# N8d — standing-wave

Batch `standing-wave`, experiment `standing-wave` (model `waves.standing-string`).

## 1. Mistakes modelled (`src/simulation/models/standingWave.ts`, `SETUP`)

Each is an optional input in `initialConditions` (absent: as it should be); tests in
`standingWave.test.ts` with the hand calculation in comments.

| Input                | Mistake                                                              | Physics                                                                                                                                            | Numbers (n = 2, L = 1 m, μ = 1 g/m)                                                                                        |
| -------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pulleyHeight` h (m) | the pulley's clamp not slid level                                    | the string runs spindle → pulley top, L′ = √(L² + h²); T = m·g unchanged; f_n = n·v/(2L′), λ = 2L′/n                                               | h = 0.2 m: L′ = 1.0198 m, f₂ = 30.7127 Hz (31.3209 Hz level). At the clip's start (15 mm): L′ = 1.0001125 m, only −0.011 % |
| `hangerFree` 1/0     | pulley clamped turned back over the bench                            | the hanger rests on the bench: string slack, T = 0, v = 0, f_n = 0, no resonance; the string only follows the spindle's 0.4 mm                     | f_n = 0, v = 0, A = 0.4 mm                                                                                                 |
| `vibratorClamp` 1/0  | the generator's clamp screw not tightened                            | the case rocks: the spindle end is a spring k, the string behaves as longer by T/k (first order). k = 500 N/m is **illustrative** (decision below) | m = 400 g: T = 3.924 N, δ = 7.848 mm, f₂ = 62.154 Hz (62.642 Hz tight)                                                     |
| `driveLead` 1/0      | the vibration generator's lead not plugged into the signal generator | nothing shakes the spindle: amplitude 0 for the whole sweep                                                                                        | A = 0; the f_n, λ, v of the run are the string's own (not found by this run, the notice says so)                           |

Out-of-domain values are refused with the input named (|h| ≥ 0.5 m, flags not 0/1).

## 2. Data (`src/content/experiments/standing-wave.json`)

- `initialConditions`: `pulleyHeight` 0, `hangerFree` 1, `vibratorClamp` 1, `driveLead` 1.
- `level` adjustment (the pulley's slide): `shifts {input: pulleyHeight, per: 1}` — the slide is in
  m and `pulleyHeight` is in m, so no conversion (per = 1). The post slides ±3 cm (mount range) and
  starts 15 mm high, so even the worst case is L′ = 1.00045 m (−0.045 %): honest, but a small
  effect. Notice and `standard` ("string level from the spindle, within ±2 mm") en + vi.
- `vibrator` step: `fit.orient keyed` (only one way goes in: spindle towards the pulley; no
  mistake input, it simply does not go in the other way), `finish` screw `clamp-screw` →
  `vibratorClamp` (1 tight, 0 loose).
- `pulley` step: `fit.orient reversible`, `mistake {hangerFree: 0}` (turned back over the bench:
  the hanger rests on it; a quarter off does not go in).
- `generator` step: `fit.orient any`, `finish` plug `drive-lead` → `driveLead`.
- `rule` step: `fit.orient symmetric` (the same either end first).
- `workspace.assembly`: purpose and five specifications, en + vi.

## 3. Info (`src/content/items.json`)

`info` (what / does / use / specs, en + vi) for the string bench (`string-vibrator`), the vibration
generator, the signal generator, the 100 g hanger (`whirl-hanger`), the 100 g slotted mass and the
metre rule. The bench pulley and the string already had `info` from the pilots. No box sizes; only
masses, the 1 m / 1.0 g/m / ±3 cm figures of the item and the model's 0.4 mm swing.

## 4. Props (`src/platform/render/props/standing-wave.ts`, registered in `props/index.ts`, names in `gameplay/props.ts`)

`vibration-generator` (clamp plate with a knurled screw at +z, vented case, label plate, brass
bearing collar and spindle out of +x, strain relief and lead out of −x), `signal-generator`
(aluminium panel, display window, knob with index and scale ticks, red switch, + / − posts, vent
slots, feet), `whirl-hanger` (base disc, stem, brass collar, wire hook), `slotted-mass-100` (flat
brass disc with its slot to −z and "100" engraved on top), `metre-rule` (strip with cm and half-cm
marks, numerals every 10 cm, steel back edge). At the merge into feat/n8-int only
`vibration-generator` was kept from this list (the string bench's rig draws it, and it replaced
resonance's); the four others are shared items that already had models — `signal-generator`
(resonance), `whirl-hanger` (circular-motion), `slotted-mass` and `metre-rule` (mech-a) — so this
branch's were removed and the five items' info texts merged with the other experiments'. The bench rig (`bench/string-vibrator.ts`) draws a
fitted generator from `vibratorPieces()` on its clamp block and, for a pulley fitted with
`quarter` 2, lets the hanger down to rest on the board.

## 5. Tests

- `standingWave.test.ts` (model, hand numbers), `StandingWaveStation.test.ts` (fit helper aims at
  the socket and squares the piece; finishing actions; one case per mistake: level, pulley turned
  back / a quarter off / vibrator keyed, loose screw, lead not plugged),
  `props/standing-wave.test.ts` (box, triangles, fronts), `bench/string-vibrator.test.ts` (turned
  pulley).
- e2e `e2e/standing-wave.spec.ts`: **not run, not changed.** It continues from a save made of
  entity states without the `finish` states, so its run is now flagged (clamp screw and lead
  undone: f_n changes by 0.4 % at 200 g, within the spec's 0.5 Hz tolerance); the lead can
  be added to the save (or E-pressed) when the lead runs it.

## Decisions for the owner

- `LOOSE_CLAMP` = 500 N/m is an illustrative stiffness (as ζ = 0.02 is): the loose clamp's effect
  T/k is real physics, its size is not measured.
- A hanger resting on the bench gives T = 0, f_n = 0 and a flat amplitude (the model runs, it does
  not refuse: a refusal would only say "the model does not cover these settings").
- With the lead out, the run's f_n, λ, v are the string's own values; the swing is 0 all through,
  which is the evidence. They are listed in the run's flags (`generator:drive-lead:undone`).

## Limitations

- The pulley's slide changes f_n by at most 0.045 % (±3 cm over 1 m): correct, but hard to see.
- The pulley itself (pilot `bench-pulley` prop) is still drawn in the rig by its simple cylinder
  and post; its turned-back state shows through the hanger, not the wheel.
- Not seen in a browser (no e2e / dev server here).
