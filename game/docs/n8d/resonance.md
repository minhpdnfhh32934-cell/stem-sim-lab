# N8d — resonance (batch `resonance`)

Forced oscillation and resonance (`experiments/resonance.json`, model `oscillations.resonance`).

## 1. Mistakes modelled (`simulation/models/resonance.ts`)

Both are optional setup inputs in `initialConditions` (absent = as it should be), refused with a reason
out of their domain.

| Input                          | Mistake                                                                   | Physics                                                                                                                                    | Hand numbers (test)                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scaleZero` z (m, \|z\| ≤ 0.1) | the scale's 0 is not level with the mass at rest                          | the amplitude read is the largest \|x − z\| over the last period = A + \|z\| (x reaches −A); the motion itself is unchanged                | at f₀, ζ = 0.05, a = 1 cm: A = a/2ζ = 0.1 m; z = 3 mm reads 0.103 m, A/a = 10.3; the theory stays 0.1. z = 4 mm at 1 Hz, ζ = 0.2 (A/a = 1/√(0.75² + 0.2²) = 1.288): A + 4 mm |
| `driveLead` 1 / 0 / −1         | the vibration generator's lead not plugged / plugged into the SYNC socket | the motor gets no drive: a_eff = 0, x ≡ 0, A = 0, A/a = 0; the theory is the fed apparatus's (0.1 m) so the run shows 0 against the theory | run at f₀: displacement, driver, amplitude, ratio all 0, steady amplitude 0.1                                                                                                |

Readings stay derived from the run (the scale's resolution rounding is unchanged).

## 2. Data

- `scale` zero step: `shifts {input: scaleZero, per: 1}` — the slide is in m and the input is in m, so the
  conversion is 1 (a scale slid 2 cm from its true 0 — where it is clipped — reads 2 cm too much).
  `standard`: "Its 0 level with the mass at rest, within ±1 mm" (the step's tolerance). The notice now says
  how the run went. In-tolerance residuals count (0.8 mm reads +0.8 mm).
- `generator` step: `fit.orient: any` and a `finish` plug `drive-lead` ("into the OUT socket", wrong: "into
  the SYNC socket", `input: driveLead`, en + vi). The vibrator and the scale are `any` (nothing changes
  whichever way round). The spring and card have no mount (no fit).
- `workspace.assembly`: purpose and five specifications, en + vi.
- Items' `info` (en + vi): resonance-rig, vibration-generator, signal-generator, driven-spring, the three
  damping cards, resonance-scale. Facts only from the descriptions and the model (k = 39.5 N/m, 250 g,
  f₀ = 2 Hz, 1 cm stroke, 1–3 Hz, ζ values, 0.3 m, 0.5/1/2 mm edges, masses already in the items); no box sizes.
  The signal generator's `info` is general (it also serves the string bench).

## 3. Props (`platform/render/props/resonance.ts`, `RESONANCE_PROPS`, registered in `props/index.ts`;

names added to `PROPS` in `gameplay/props.ts`; `visual.prop` set on the seven items)

Vibration generator (housing, aluminium end caps on the motor axis, lead socket and label at +z, clamp plate
and knob at the back, cooling slots, feet), signal generator (front panel with a 7-segment "1.5" display,
ringed knob with a 270° scale and pointer, red OUT and black SYNC sockets, rocker with lamp, vents, feet),
spring with mass (steel coil of 10 turns, stalk and eye, chamfered brass mass with two bands and a cross-pin),
the three damping cards (clip at the top, ζ figures 0.05 / 0.1 / 0.2 on the front), the 0.3 m scale (cm and
5 mm ticks, figures 5 and 10 cm each side, red 0 at the middle, clip block at the back; graduated face is +y
because it stands on edge on its mount). All at most 3000 triangles, one part per finish. At the merge
into feat/n8-int the vibration generator was dropped for standing-wave's `vibration-generator` (its
string bench's rig draws that model); the item's and the signal generator's info texts now cover the
string bench too.

## 4. Tests

- `simulation/models/resonance.test.ts`: scale zero (±), lead out / SYNC, refusals.
- `gameplay/experiment/ResonanceStation.test.ts`: helpers aim at the socket and square the piece
  (`aimAtMount`, `turnHeldTo`) and plug the lead; cases: scale off (reads A + 2 cm vs A + 0.8 mm), lead out,
  lead in the SYNC socket (G), lead right.
- `platform/render/props/resonance.test.ts`: boxes, parts, triangles, fronts, spring, cards, scale.
- e2e `resonance.spec.ts`: plugs the lead (E at the signal generator) — **not run**.

## Decisions for the owner

- The SYNC socket is an illustrative second output that carries no drive; no phase-reversed output is modelled
  (a reversed phase would change nothing in the amplitude, so not a mistake).
- A card edge-on to the air (damping changes) was not modelled: any factor would be invented.
- The bench rig (`bench/resonance-rig.ts`) still draws the motor, spring, mass, vane and scale with its own
  primitives; the new props are what the studio, the inspect window and the stored/held pieces show. Making the
  rig draw the props (as the air track's does) is left.

## Limitations

- Nothing seen on screen. The stand (`resonance-rig`) has no detailed prop of its own.
- The scale's 0.5/1/2 mm edges are not drawn (5 mm ticks at most).
