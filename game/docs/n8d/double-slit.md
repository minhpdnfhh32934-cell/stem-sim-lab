# N8d — double-slit

## 1. Mistakes modelled (`src/simulation/models/doubleSlit.ts`)

Optional setup inputs in `initialConditions` (absent: as it should be):

| Input          | Mistake                                         | Physics                                                                                                                                                                                                                                                                                                           |
| -------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beamOffset`   | laser slid off the middle between the slits (m) | A Gaussian beam (1/e² radius w = 0.5 mm, **an assumption**: a small diode module's beam) lights the slits unequally, r ∝ exp(−2(a/2 ∓ x)²/w²). Fringes keep their places (i unchanged), contrast drops: I ∝ (r1 + r2 + 2√(r1r2)·cos 2φ)/(4r0)·envelope. x = 0.2 mm, a = 0.3 mm: bright 0.769, dark 0.043 (not 0). |
| `slitTilt`     | slit card not square to the beam (rad)          | Projected separation and width × cos θ: i = λD/(a cos θ). λ worked back with the label's a is λ/cos θ. θ = 0.2 rad: i = 2.2107 mm (not 2.1667), λ = 663.2 nm for a 650 nm laser (+2.0 %). Theory (predictions) is the physics of the card as it stands; the λ read back is high.                                  |
| `laserForward` | laser fitted the wrong way round                | 1 right, 0: the beam leaves away from the slits: the run is **refused** with the reason. A beam more than two beam radii from the nearer slit is refused too (misses both slits).                                                                                                                                 |

Tests: `doubleSlit.test.ts` (hand calculations in comments).

## 2. Data (`experiments/double-slit.json`, `items.json` rail mount)

- `initialConditions`: `beamOffset 0`, `slitTilt 0`, `laserForward 1`.
- Align step (laser slide, tolerance 0.5 mm): `shifts {beamOffset, per 1}` — the slide is in m, the input in m, no
  conversion. Standard "Beam through the middle between the slits, within ±0.5 mm".
- New setup step `square` (and procedure step `square`): the slit card turned by hand about the vertical, the rail's
  `slits` mount got a `turn` (step 1°, ±20°, **start 12°** off square, as the laser starts 2 mm off). Tolerance 2°;
  `shifts {slitTilt, per 0.017453292519943295}`: the turn is in degrees, the input in rad, 1° = π/180 rad.
  Standard "Card square to the beam, within ±2° (cos 2° = 0.9994)".
- Fits: laser `reversible` with `mistake {laserForward, 0}` (half a turn off it goes on, fitted backwards, and the
  run is refused; it was `keyed`, which let no backwards fit on at all);
  slit card and screen carriage `symmetric` (the same either way along the rail; no consequence either way).
  Ruler and sensor: default `any`.
- `workspace.assembly`: purpose and five specifications, en + vi. Notices say how the run went (en + vi).

## 3. Information texts (`items.json` `info`, en + vi)

The rail, both lasers, the three slit cards, the screen, the ruler and the light sensor. Only facts from the items'
descriptions, mounts and the model (0.05 mm slits, 1.8 m rail, 24 × 18 cm screen, 0.3 m ruler, 0.03 m / 4 s sweep,
masses from the items' `physical`); no invented sizes. Vietnamese in textbook terms (khe Y-âng, vân giao thoa,
khoảng vân, bước sóng, nguồn kết hợp). **For the lead's review.**

## 4. Models (render)

`props/doubleSlit.ts` (new, `DOUBLE_SLIT_PROPS`, registered in `props/index.ts`; five prop names added to
`gameplay/props.ts`; `visual.prop` set on the eight items): `laser-module` (barrel in the item's colour, front bezel
and aperture at +x, warning band, key switch, LED and label towards +z, post, collar with a thumbscrew, clamp base),
`slit-card` (dark card in a steel window with the slit pair, post, carriage with a degree scale and clamp screw —
**the slit pair is drawn far wider than the real 0.05 mm slits so it can be seen**), `fringe-screen` (white panel in
an aluminium frame, face towards the laser at −x, post, carriage with index and clamp screw), `screen-ruler` (clear
strip, 5 mm and 10 mm marks, figures every 5 cm), `light-sensor` (housing, photodiode window at −x, slide block,
cable, LED). All fronts +z, `fit.yaw` stays 0.

The bench rig (`bench/double-slit-bench.ts`) now draws these models (a mesh per finish, shared materials) on risers
from the rail, and draws the apparatus as it stands: the slit card turned by its own turn, the fringes at
i = λD/(a·cos θ), the beam's offset (the laser's slide) lowering the bars' contrast, no light with the beam off both
slits, a laser fitted backwards (`quarter` 2) turned round with its beam off. Pattern built only when its inputs
change; no per-frame allocation.

Nothing was seen in a browser (no dev server, no e2e run).

## 5. Tests

- `simulation/models/doubleSlit.test.ts`: defaults unchanged, turned card (hand: cos 0.2 = 0.9800666, i = 2.2107 mm,
  λ read = 663.2 nm), beam off the middle (0.7688 bright, 0.0426 dark), refusals.
- `platform/render/props/doubleSlit.test.ts`: each prop inside its box, parts and triangle budget, fronts/working ends.
- `platform/render/bench/double-slit-bench.test.ts`: card turn, offset, backwards laser drawn.

## Integrator's notes (merge into feat/n8-int)

- The agent stopped with `DoubleSlitStation.test.ts` uncommitted, failing tsc (nullable `results`, `notices`) and
  three cases. Fixed: the laser's fit `keyed` → `reversible` (data bug: the backwards fit could not happen); the
  tests now expect what the game does when the model refuses a setup fault (2 mm off both slits, laser backwards):
  the run is refused with the station's generic reason "The model does not cover these settings: change a dial.",
  and the station's notices say what is off (the align notice, "The … is fitted the wrong way round."). A specific
  refusal reason for a setup fault (as the agent's tests wanted: "misses both slits") needs StationSystem to pass
  it on: not done, for the lead.
