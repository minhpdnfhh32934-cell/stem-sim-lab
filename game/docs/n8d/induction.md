# N8d — batch "induction" (experiment: `induction`)

Electromagnetic induction: a bar magnet on a carriage through a coil (`magnetism.induction`).

## 1. Mistakes modelled (`src/simulation/models/magnetism.ts`, tests in `magnetism.test.ts`)

Optional setup inputs in `initialConditions` (absent: as it should be; a parameter is never
overridden). The theory (`predict`) is always the level track with the leads right.

| Input                                                      | Mistake                                              | Physics                                                                                                                                                                                                                                                                           | Hand numbers (test)                                                                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `tilt` (sin θ, + down towards the far end), `gravity` 9.81 | track not level (levelling foot off)                 | the slope pulls with acc = g·sin θ: z = −z0 + v·t + ½·acc·t², u(z)² = v² + 2·acc·(z + z0); e = 3·N·u·k·z/(z²+a²)^(5/2), so the pulses are larger/smaller and unequal. Too steep an uphill slope (v² + 4·acc·z0 ≤ 0: the magnet would stop in the coil) is refused with its reason | g = 10, sin θ = 0.01 → acc 0.1: u₁² = 0.298, u₂² = 0.302 → peaks ×1.09179 / ×1.09909, leaves after 0.91608 s; uphill ×0.89889 |
| `sensorLead` 1 / −1 / 0                                    | voltage sensor's leads clipped crossed / not clipped | the logger shows e with its sign reversed (first pulse +, not −) / nothing (0). The galvanometer's current is the true e/R either way                                                                                                                                             | crossed: firstPeak = +PEAK, secondPeak = −PEAK; not clipped: logger 0, galvanometer top PEAK/R = 5.397 mA                     |
| `loggerLead` 1 / 0 / −1                                    | sensor plugged into input 1 / not plugged / input 2  | input 2 (and not plugged) record nothing, like an unclipped sensor                                                                                                                                                                                                                | as above                                                                                                                      |

Unit conversion for the foot's shift (`adjust.shifts`, JSON has no comments): the foot under the near
end moves it 1 mm per turn (0.25 mm per quarter turn, the item's own spec), the track is 0.6 m
long, so sin θ = 0.001/360/0.6 = 4.6296296e-6 per degree of turn (`per`). The foot starts 360° off
(1 mm, sin θ = 1/600, acc = 0.01635 m/s²) and the quarter-turn tolerance is 0.25 mm. Sign: raising
the near end = down towards the far end = + (as in Newton's air track; the lever is taken as the
track's full 0.6 m although the foot stands 3 cm in from the end).

## 2. Data (`experiments/induction.json`)

- `level` adjust: `shifts {tilt, 4.6296296e-6}`, `standard` (en + vi), a new notice saying how the run went.
- Steps' `fit`: coil `symmetric`, launcher `keyed`, carriage `symmetric`; sensor `any` with finish
  `clip-leads` (clamp; `wrong` = crossed → `sensorLead` −1; not done → 0); logger `any` with finish
  `sensor-lead` (plug into input 1; `wrong` = input 2 → `loggerLead` −1; not done → 0). Labels en + vi.
  Foot and bar magnet keep their Phase-N fit (the magnet's heading is the `polarity` parameter).
- `workspace.assembly`: purpose and six specs (en + vi), facts from the items' descriptions and the model.

## 3. Items' `info` (`items.json`)

`induction-coil`, `coil-200/400/800-turns`, `magnet-launcher`, `magnet-carriage`, `bar-magnet`,
`voltage-sensor`, `data-logger` (en + vi); `air-track-foot` already had its info (shared with the
air track). `voltage-sensor` and `data-logger` are shared with other stations — their `info` and
their new props are written generically; the lead should reconcile if another batch also adds them.

## 4. Props (`src/platform/render/props/induction.ts`, registered in `props/index.ts`, names in `gameplay/props.ts`)

Six props, front at +z, `fit.yaw` stays 0: `search-coil-200/400/800` (copper winding with wire
ridges, longer for more turns, two cheeks, dark bore ends, a label with the turns, red and black
terminal posts on a plate), `magnet-launcher` (case, spring plunger with five turns and rubber pad
at +x, notch knob with three marks and pointer), `magnet-carriage` (plate on four wheels with hubs
and axles, post, cradle of two rails and uprights, bumper at −x, label), `bar-magnet` (north half
red at +x, south blue, seam, N and S on top). The bench rig (`bench/magnet-benches.ts`) draws the
carriage and the bar magnet from the same pieces
(names `carriage`, `magnet` kept). This branch also drew its own `voltage-sensor` and `data-logger`;
at the merge into feat/n8-int they were dropped for the shared `elec-voltage-sensor` and
`elec-data-logger` (elec batch), whose inputs are numbered 1–3, so the logger's finish now says
input 1 (right) / input 2 (wrong) where it said channel A / B, and the two items' info texts were
merged with the capacitor's.

## 5. Tests

- `magnetism.test.ts` (4 new cases), `InductionStation.test.ts` (fit helper aims and squares;
  finishing actions; tilted, crossed, unclipped, input-2 cases; the old "measured values unchanged"
  assertion of an unlevelled run was replaced by the hand-computed tilted values — it stated the
  pre-N8 behaviour), `props/induction.test.ts`.
- `InductionStation.test.ts` sets `vi.setConfig({ testTimeout: 60_000 })`: building the whole track by hand
  takes more than 5 s on a busy machine.

## Decisions for the owner

- Track length for the tilt conversion 0.6 m (foot at the very end). Foot lever 0.57 m would change tilt by 5 %.
- Red/black leads and inputs 1/2 are conventions of this game's kit, stated in the sensor/logger `info`.
- `gravity` 9.81 added to `initialConditions` (it is only used with a tilt).
- Prop name `bar-magnet` is generic: other batches may want it.

## Limitations

- With a tilt, the pulse peaks are read at z = ∓a/2 as before; the true tops move very slightly. `peakEmf` is the largest |e| seen.
- The coil's loose model and the bench rig's coil (winding drawn as one scaled cylinder, radius 3 cm) were not redrawn; the rig coil looks simpler than the loose coil piece.
- `e2e/induction.spec.ts` was **not** updated: its fits need `squareHeld` for coil/launcher/carriage and two finishing presses (sensor, logger) — NOT RUN.
- Nothing was seen in a browser (no e2e / dev server).
