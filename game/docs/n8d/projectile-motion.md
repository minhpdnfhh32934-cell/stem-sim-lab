# N8d — projectile-motion

Projectile motion (`experiments/projectile-motion.json`, model `kinematics.projectile`).

## 1. Mistakes modelled (`src/simulation/models/projectile.ts`)

Two optional setup inputs in `initialConditions` (absent: as it should be), applied via
`tapeReading(x, inputs) = (x − tapeZero)·cos(tapeSkew)`. Both change only what the tape reads (`tape`, reported as
`range`); the flight (`x`, `y`, `vx`, `vy`, `speed`), the camera's graphs and the theory (`predict`) are unchanged.
Worked numbers below use `v₀ = 10 m/s`, `θ = 30°`, `g = 9.81 m/s²`, `h = 0` (true `R = 8.82799 m`, `T = 1.01937 s`).

| Input      | Mistake                                                        | Physics                                                                                                                              |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `tapeZero` | tape's 0 mark slid past/behind the launcher's foot (m, finite) | Tape reads `R − tapeZero`. `tapeZero = 0.15 m` reads `8.67799 m` (0.15 m short); `tapeZero = −0.1 m` reads `8.92799 m` (0.1 m long). |
| `tapeSkew` | tape turned off the line of flight about its hook (°, `        | φ                                                                                                                                    | < 90`) | Tape reads `(R − tapeZero)·cos φ` (lateral offset not modelled). `tapeSkew = ±20°`: `8.29560 m` (0.53 m short); `60°`: `4.41400 m` (half); combined `tapeZero = 0.15 m`, `tapeSkew = 20°`: `8.15464 m`. |

Refusals:

- `tapeZero` non-finite: `Projectile input "tapeZero" must be a finite distance in m, got …`.
- `|tapeSkew| ≥ 90°`: `Projectile input "tapeSkew" must be an angle between −90° and 90° (a tape across the flight
reads nothing), got …`.

Tests: `src/simulation/models/projectile.test.ts` (hand calculations in comments).

## 2. Data (`experiments/projectile-motion.json`, `items.json`)

- `initialConditions`: `height: 0`, `tapeZero: 0`, `tapeSkew: 0`.
- Pieces (`projectile-launcher` portable anywhere; cabinet A2): `tape` (`tape-measure`, optional, owns `resolution`),
  `camera` (`video-camera`, optional).
- Setup steps:
  - `tape` (`attach` on `launcher`, mount `tape`, optional): `fit.orient: "free"` with `mistake {input: "tapeSkew",
value: 30}` (fitted turned off the flight line sets `tapeSkew = 30°`).
  - `tape-zero` (`adjust` `tape` on `launcher`, `kind: "align"`, `of: "slide"`, tolerance `0.003` m = ±3 mm,
    `after ["tape"]`): `shifts {input: "tapeZero", per: 1}`. `projectile-launcher`'s `tape` mount has
    `slide {axis: [1, 0, 0], range: [-0.1, 0.1], start: 0, notch: 0.001}` (1 mm graduation notches, Shift 0.25×
    fine adjust). `standard`: `"0 mark on the launcher's foot, within ±3 mm"`.
  - `camera` (`attach` on `launcher`, mount `camera`, optional): `fit.orient: "symmetric"`.
- Procedure steps: `read`, `load` (`projectile-ball` from cart or C4), `configure` (speed knob and barrel tilt),
  `run` (`trigger.place: "launcher"`), `results`.
- `workspace.assembly`: purpose and five specifications (launch speed, launch angle, launch point, ball, tape
  resolution), en + vi.

## 3. Info texts (`items.json` `info`, en + vi)

`projectile-launcher`, `projectile-ball`, `tape-measure`, `video-camera`. Facts from descriptions and model
(v₀ = 1–15 m/s, θ = 0–90° in 5° ticks, launch pivot 0.62 m above the surface it stands on, 60 mm / 130 g nylon ball,
tape resolution 0.001 / 0.01 / 0.1 m).

## 4. Props (`platform/render/props/projectile-motion.ts`, `platform/render/launcherModel.ts`)

`PROJECTILE_MOTION_PROPS` (registered in `props/index.ts`, named in `gameplay/props.ts`): `tape-measure` (steel hook
at −x, case at +x, ribbon, figure on +z) and `video-camera` (steel ring and glass lens at +z, dark display, red LED,
rubber feet). Both ≤ 3000 triangles, fronts at +z.

The launcher rig (`src/platform/render/launcherModel.ts`) draws the spring barrel tilted about z by θ, the 5° angle
scale on the near cheek with its turning pointer, and the speed knob on its slide.

## 5. Tests

- `src/simulation/models/projectile.test.ts`: analytical solution across angles/heights/gravities, determinism and
  frame-rate invariance, N8d tape setup (`tapeZero` 0.15 m and −0.1 m, `tapeSkew` ±20° and 60°, combined, `tapeSkew`
  90° and `tapeZero` NaN refusals).
- `src/gameplay/experiment/ProjectileLanding.test.ts`: launcher carried and fired anywhere, wall bounce (red note
  and flag), bench-to-floor height mismatch (red note and flag), pickup refusal while loaded/flying, Continue
  save/restore. `src/gameplay/experiment/StationSystem.test.ts` covers generic station runs on `projectile-motion`
  (with `tapeZero: 0`, `tapeSkew: 0`); there is no separate `ProjectileMotionStation.test.ts` testing tape setup
  mistakes through `StationSystem`.
- `src/platform/render/props/projectile-motion.test.ts`, `src/platform/render/launcherModel.test.ts`.
- e2e `e2e/projectile-by-hand.spec.ts` ("projectile by hand: the tape (A1) and the camera (B1), v₀ and θ on the
  launcher, the cord pulled"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int`
  regression (`ni-R1-9`, `ni-R2-9`).
- e2e `e2e/projectile-landing.spec.ts` ("projectile launcher carried anywhere: fired at a wall, the landing drawn
  with a red note"): **PASS** twice on headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11 in the `n8-int` regression
  (`ni-R2-12`, `ni-R5-4`).
