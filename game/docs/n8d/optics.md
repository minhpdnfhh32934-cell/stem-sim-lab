# N8d — optics (reflection, refraction, converging lens)

## Reflection (plane mirror)

### 1. Mistakes modelled (`src/simulation/models/reflection.ts`)

Three optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values and rays
missing the mirror are **refused** with their reason.

| Input          | Mistake                                                | Physics                                                                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mirrorOffset` | mirror's face d (m, \|d\| ≤ 0.02) off the 90°–90° line | + towards the ray box. The ray still meets the face at i = θ + α, but the reflected ray leaves 2d·sin i beside the centre, parallel to the law's, and is read at the disc's rim (R_D = 0.13 m). i = 30°, d = 1 cm reads 25.59° (not 30°); d = −1 cm reads 34.4°; d = 0.6 mm (in tolerance) misreads by 0.2°–0.3°; 0° reads right. |
| `mirrorGlass`  | mirror fitted back to front (m, 0 ≤ t ≤ 0.02)          | The silver lies t behind crown glass (n = 1.52): the ray refracts in (sin r = sin i/1.52), reflects, and refracts out q = 2t·tan r further along the face (with `mirrorOffset`: q = 2t·tan r − d·tan i). Faint front-face reflection not modelled. i = 30°, t = 2 mm: q = 1.393 mm, reads 30.53°.                                 |
| `rayAway`      | ray box fitted facing away from the disc (1: ≥ 0.5)    | **Refused**: `"Reflection: the ray box faces away from the disc: its ray goes off the board and never meets the mirror; turn the ray box round"`.                                                                                                                                                                                 |

If `d ≠ 0` or `glass ≠ 0` and the hit or exit point exceeds the mirror's 50 mm half-width at worst case (θ + α),
the run is refused (`past its 50 mm half-width; slide the mirror back to the line`, e.g. θ = 60°, α = 15°, d = 2 cm
hits at 75 mm). The theory (`predict`) stays the law for a mirror on the line.

### 2. Data (`experiments/reflection.json`, `items.json` `mirror-board`)

- `initialConditions`: `sweepRate: 10`, `mirrorOffset: 0`, `mirrorGlass: 0`, `rayAway: 0`.
- `disc`: `fit.orient: "any"` (round disc).
- `mirror`: `fit.orient: "reversible"` with `mistake {input: "mirrorGlass", value: 0.002}` (half a turn off goes
  on back to front; quarter turn refused).
- `align` step (`mirror` on `board`, tolerance `0.001` m = ±1 mm): `shifts {input: "mirrorOffset", per: 1}` (both
  in m). `mirror-board`'s `mirror` mount has `slide {axis: [0, 0, 1], range: [-0.01, 0.01], start: 0.005,
notch: 0.001}` (starts 5 mm off the line). `standard`: `"Silvered face on the disc's 90°–90° line, within
±1 mm"`. Notice flags `align`; in-tolerance residuals (e.g. −0.6 mm) still shift the run.
- Graduations and fine adjust (`HandleSystem.ts`): `notch: 0.001` settles the mirror slide onto the nearest 1 mm
  graduation when let go within `notch / 3` (⅓ mm); holding Shift (`FINE_ADJUST = 0.25`) scales drag motion to
  0.25× along the track.
- `ray-box`: `fit.orient: "reversible"` with `mistake {input: "rayAway", value: 1}`. Fitted backwards, RUN is
  refused with the station's generic message (`"The apparatus as it is set up cannot run: a piece is fitted wrong
or off its mark (see the notices)."`), and the notice names the ray box.
- `workspace.assembly`: purpose and four specifications, en + vi.

### 3. Info texts (`items.json` `info`, en + vi)

`mirror-board`, `mirror-disc`, `pivot-mirror`, `ray-box` (shared with refraction). Facts from the items'
descriptions and the model (26 cm disc, 10 cm mirror, α = 0°/5°/10°/15°, stop 15°/30°/45°/60°, 1.5/0.15/0.25/0.5 kg).

### 4. Props (`platform/render/props/optics.ts`, `bench/mirror-board.ts`)

`OPTICS_PROPS` (13 props across the three optics experiments, registered in `props/index.ts`, named in
`gameplay/props.ts`): here `optics-disc-mirror`, `optics-pivot-mirror` (silver on +z, glass behind, normal pointer),
`optics-ray-box` (slit and red filter at +z, stop knob on +x, four rubber feet). All ≤ 3000 triangles (discs
≤ 4500), fronts at +z (`fit.yaw` stays 0). `bench/mirror-board.ts` draws the fitted pieces, the mirror slid along
its normal, `reachIn`, `exitX`/`exitY`, `reflectedDir`, and `mirror` at `quarter` 2 with glass in front of silver.

### 5. Tests

- `simulation/models/reflection.test.ts`: `mirrorOffset` (1 cm, −1 cm, 0.6 mm, 4 mm, 0°), `mirrorGlass` (2 mm,
  4 mm), combined, refusals.
- `gameplay/experiment/ReflectionStation.test.ts`: 5 mm off flagged `align` reading 27.80°, −0.6 mm unflagged with
  residual, mirror back to front reading 30.53°, ray box facing away refused, quarter turn of mirror refused.
- `gameplay/experiment/OpticsAssembly.test.ts`, `platform/render/props/optics.test.ts`,
  `platform/render/bench/mirror-board.test.ts`.
- e2e `e2e/optics-booth.spec.ts` ("reflection (plane mirror)"): **PASS** twice in `n8-int` (`ni-S1-1`, `ni-S2-1`)
  on the exact theory `45.000°`, once the slide settles on its 1 mm graduation (before the notches it failed:
  `dragAlong` left ±0.3–0.5 mm, `ni-R1-3`, `ni-R2-3`).

## Refraction

### 1. Mistakes modelled (`src/simulation/models/refraction.ts`)

Two optional setup inputs in `initialConditions` (absent: as it should be). Out-of-domain values and rays missing
the block are **refused** with their reason.

| Input       | Mistake                                             | Physics                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rayOffset` | ray line e (m, \|e\| ≤ 0.02) off the disc's centre  | + towards the ray box's side. Rays are traced (`trace`) to the block rim (R_B = 0.05 m) and disc rim (R_D = 0.13 m) and read from the centre. Entering (0°, e = 1 cm): refracted 11.54°, reflected 4.41°; 30° in n = 1.5, e = 5 mm: refracted 13.22° (not 19.47°), Snell slope > 1.5. Leaving (0°, n = 1.5, e = 1 cm): curved face bends by 3.875°, exits at 5.818°, reads 2.89°; TIR starts earlier at C − (θ_i − θ_t) = 37.94° (not 41.81°). |
| `rayAway`   | ray box fitted facing away from the disc (1: ≥ 0.5) | **Refused**: `"Refraction: the ray box faces away from the disc: its ray goes off the board and never meets the block; turn the ray box round"`.                                                                                                                                                                                                                                                                                               |

Other refusals: entering with `|e/cos α| ≥ 0.05` m (`beyond its 50 mm half-width`); leaving with `|e| ≥ 0.05` m
(`misses the block`), ray bent past flat face (`never reaches the flat face`), or reflected ray totally reflected
again at the curved face (`totally reflected again at the curved face`). The theory (`predict`) stays the law for
a ray through the centre.

### 2. Data (`experiments/refraction.json`, `items.json` `ray-optics-board`)

- `initialConditions`: `sweepRate: 10`, `rayOffset: 0`, `rayAway: 0`.
- `disc`: `fit.orient: "any"`.
- `block`: `fit.orient: "symmetric"` (right either way along; quarter turn refused as `"Turned across"`).
- `ray-box`: `fit.orient: "reversible"` with `mistake {input: "rayAway", value: 1}`.
- `align` step (`ray-box` on `board`, tolerance `0.001` m = ±1 mm): `shifts {input: "rayOffset", per: -1}` (slide
  +z is −y in the model). `ray-optics-board`'s `ray-box` mount has `slide {axis: [0, 0, 1], range: [-0.01, 0.01],
start: 0.004, notch: 0.001}` (starts 4 mm off, `rayOffset = −0.004` m). `standard`: `"The ray through the disc's
centre, within ±1 mm"`. Notice flags `align`.
- Graduations and fine adjust (`HandleSystem.ts`): `notch: 0.001` (1 mm graduations) + Shift fine adjust (0.25×).
- `workspace.assembly`: purpose and four specifications, en + vi.

### 3. Info texts (`items.json` `info`, en + vi)

`ray-optics-board`, `refraction-disc`, `block-water`, `block-acrylic`, `block-crown`, `block-flint`, `ray-box`.
Facts from descriptions and model (26 cm disc, 10 × 2 cm blocks, n and C values, stop 20°/40°/60°/80°).

### 4. Props (`platform/render/props/optics.ts`, `bench/ray-optics-board.ts`)

`optics-disc-refraction`, `optics-block-water` (walls + inner water), `optics-block-acrylic` / `-crown` / `-flint`
(flat face at −z, label on top), `optics-ray-box`. `bench/ray-optics-board.ts` draws the fitted pieces, the ray
box slid sideways, rays at `refractedDir`/`reflectedDir`, and `ray-box` at `quarter` 2 facing away (the bend at the
curved face when leaving is not drawn).

### 5. Tests

- `simulation/models/refraction.test.ts`: entering/leaving with `rayOffset`, early TIR, refusals.
- `gameplay/experiment/RefractionStation.test.ts`: 4 mm off flagged `align` reading 18.02°, −0.6 mm unflagged
  within 0.8° of 13.27°, ray box facing away refused, quarter turn of block refused.
- `gameplay/experiment/OpticsAssembly.test.ts`, `platform/render/props/optics.test.ts`,
  `platform/render/bench/ray-optics-board.test.ts`.
- e2e `e2e/refraction.spec.ts`: **PASS** twice in `n8-int` (`ni-S1-1`, `ni-S2-1`) on the exact theory
  (`25.017°`) with the notched slide (before: FAIL, `ni-R1-2`, `ni-R2-2`, the same ±0.3–0.5 mm residual).

## Converging lens

### 1. Mistakes modelled (`src/simulation/models/lens.ts`)

Three optional setup inputs in `initialConditions` (absent: as it should be), each bounded to `±0.02` m (refused
beyond or non-finite).

| Input         | Mistake                                            | Physics                                                                                                                                                                                                                                        |
| ------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lensHeight`  | lens centre δ (m) above the bench's axis           | Image keeps its v, f, k, but its foot lands `imageFootHeight = δ·(1 + s/u)` above the axis (`screenImageHeight` shifted alike). f = 0.15 m, u = 0.30 m (s = v = 0.30 m), δ = 2 mm: foot at +4 mm, top at −26 mm (image still 30 mm tall).      |
| `objectShift` | object slide back to front (arrow farther by this) | Real u is `u + objectShift`; image forms for that, while `…Read` variables use the scale's u. f = 0.15 m, u_scale = 0.300 m, `objectShift` = 3 mm: v = 0.29706 m, `focalLengthRead` = 0.14926 m (0.5 % low). `u + objectShift = f` is refused. |
| `screenIndex` | screen back to front (red index off the card)      | Screen stops at real v, while `imageDistanceRead = v + screenIndex` (only when v > 0; virtual images have no screen). u = 0.30 m, f = 0.15 m, `screenIndex` = −3 mm: v_read = 0.297 m, `focalLengthRead` = 0.149246 m; with both, 0.14850 m.   |

The theory (`predict`) stays the law for an apparatus as it should be (`lensHeight = objectShift = screenIndex = 0`).

### 2. Data (`experiments/converging-lens.json`, `items.json` `optical-bench`)

- `initialConditions`: `objectHeight: 0.03`, `benchLength: 1`, `apertureDiameter: 0.04`, `screenStart: 0.05`,
  `screenSpeed: 0.1`, `lensHeight: 0`, `objectShift: 0`, `screenIndex: 0`.
- `object`: `fit.orient: "reversible"` with `mistake {input: "objectShift", value: 0.003}`.
- `lens`: `fit.orient: "symmetric"` (quarter turn refused; half turn accepted, no mistake).
- `distance` step (`lens` on `bench`): `by: "slide"`, `slides {parameter: "objectDistance"}`. `optical-bench`'s
  `lens` mount has `slide {axis: [1, 0, 0], range: [0.08, 0.6], start: 0.3}` (no `notch`, snaps to `objectDistance`
  presets 0.08, 0.25, 0.30, 0.40, 0.60 m; Shift fine adjust 0.25× applies to the drag).
- `centre` step (`lens` on `bench`, tolerance `90`° = ±0.5 mm): `by: "adjust"`, `kind: "align"`, `of: "turn"`,
  `shifts {input: "lensHeight", per: 0.0000055555556}` (0.5 mm per 90° quarter turn). `lens` mount's `turn` has
  `step: 90, range: 720, start: 360` (starts a full turn = 2 mm high; stepped by click/key, so `notch` and Shift
  fine adjust do not apply). `standard`: `"Lens centre on the axis, within a quarter turn of the screw (±0.5 mm)"`.
- `screen`: `fit.orient: "reversible"` with `mistake {input: "screenIndex", value: -0.003}`.
- `workspace.assembly`: purpose and four specifications, en + vi.

### 3. Info texts (`items.json` `info`, en + vi)

`optical-bench`, `object-slide`, `lens-f10`, `lens-f15`, `lens-f20`, `lens-screen`. Facts from descriptions and
model (1 m bench, 3 cm arrow, 40 mm crown glass lenses, 14 cm square white screen, 0.5 mm per quarter turn).

### 4. Props (`platform/render/props/optics.ts`, `bench/optical-bench.ts`)

`optics-object-slide` (arrow on +z), `optics-lens-f10`/`f15`/`f20` (biconvex crown glass with sag from f, red
index at x = 0, height screw), `optics-lens-screen` (white card towards −x, red index in card's plane).
`bench/optical-bench.ts` draws the fitted pieces, `lensHeight` via `imageFootHeight`, and `object` at `quarter` 2
with its arrow 3 mm behind the slide.

### 5. Tests

- `simulation/models/lens.test.ts`: `objectShift`, `screenIndex`, both, virtual image, `lensHeight`, refusals.
- `gameplay/experiment/ConvergingLensStation.test.ts`: 2 mm high flagged `centre` (foot 3.2 mm vs 0.5 mm unflagged
  0.8 mm), object back to front flagged `object:turned` (f read 0.14958 m), screen back to front flagged
  `screen:turned` (v read 0.237 m, f read 0.14882 m), lens quarter turn refused.
- `gameplay/experiment/OpticsAssembly.test.ts`, `platform/render/props/optics.test.ts`,
  `platform/render/bench/optical-bench.test.ts`.
- e2e `e2e/optics-booth.spec.ts` ("converging lens"): **PASS** in `n8-int` (`ni-R1-3`, `ni-R2-3`).
