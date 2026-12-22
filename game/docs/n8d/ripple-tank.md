# N8d — ripple-tank

## 1. Models: mistakes modelled (`src/simulation/models/rippleTank.ts`)

One optional setup input, in the experiment's `initialConditions` (absent: as it should be). A
second one (`rulerAcross`: the ruler across S1S2, refused) was built and then **removed**: a ruler
cannot be fitted across in data without also counting a half turn (still along S1S2) as wrong, so it
would have been dead code or a false mistake. The ruler is `symmetric` (the seat takes it along,
either end first; across is refused with the reason).

| Input  | Mistake                                                                              | Physics                                                                                                                                                                                                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tilt` | Tank not levelled with its foot: the floor slopes front to back (m of height per m). | The water's surface is level, so at the dippers' line (0.10 m behind the centre, the bridge's mount) the depth is h + tilt·0.10 m. λ comes from the same dispersion relation at that depth (deeper: faster, longer waves). The theory is the water as it stands; the mistake shows against the levelled tank's λ and v. |

Hand-worked (10 Hz, ω² = 3948): h = 5 mm gives λ = 22.17 mm; tilt 0.02 (h = 7 mm) gives λ = 23.13 mm
(in `rippleTank.test.ts`). A tilt below the domain (depth < 2 mm) is refused.

## 2. Data (`experiments/ripple-tank.json`)

- `initialConditions.tilt: 0`.
- The level adjustment: `shifts {input: tilt, per: 6.313131e-6}`. Conversion: the foot raises its
  corner 1 mm a turn (the thread's pitch, as the air track's foot: a quarter turn 0.25 mm) over the
  0.44 m between the front and back legs (the foot's mount z = 0.22 m, the legs ±0.22 m):
  tilt = (1 mm / 360°) / 0.44 m = 6.313·10⁻⁶ per °. Standard "Bubble centred: within a quarter turn of
  the foot (±0.25 mm)"; a quarter turn off level: slope 5.7·10⁻⁴, 0.057 mm of depth at the dippers,
  λ longer by about 27 µm at 10 Hz (in tolerance, but it still shifts the run, as N8b decided). The
  full turn it starts at: slope 2.27·10⁻³, 0.23 mm deeper. The notice says how the run went.
- `fit`: foot and strobe `any` (screw, lamp: nothing changes turned); vibrator, dipper bar, ruler and
  probe `symmetric` (right either end first, across refused with the reason). No `mistake`: none of
  them changes the physics (see decisions).
- `workspace.assembly`: purpose and five specs, en/vi.

## 3. Info texts

`info` (what / does / use / specs, en + vi) for the tank, foot, vibrator, the three dipper bars,
stroboscope, ruler and probe, from the items' own descriptions only (no invented box sizes).
**Vietnamese for the lead's review.**

## 4. Props (`src/platform/render/props/ripple.ts`, `RIPPLE_PROPS`; props named in `gameplay/props.ts`)

Eight props, one per piece, front at +z (`fit.yaw` stays 0), shared per size by `PropCache`, merged
one geometry per finish: `ripple-foot` (rubber pad, stud, lock nut, 16-rib knurled knob with an
index mark), `ripple-vibrator` (motor can and cap, housing, frequency knob with its four marks, rocker
switch, lamp, bridge feet, hanger collar), `ripple-dippers-4/6/8` (bar, two tapered dippers in brass
collars S1S2 apart, hanging knob, a label with its figure), `strobe-lamp` (head with fins, bezel, lit
lens, knob, bracket, socket), `tank-ruler` (1 mm ticks on the front edge, 0.5 mm on the back, figures
each 5 cm, ~2.4k triangles), `ripple-probe` (carriage head with a display and LED, collet, stylus).
The bench rig draws the fitted pieces from the same models (the bar of the S1S2 set) and the waves
from the run's own depth and tilt. The pieces are `any`/`symmetric`, so no rig draws `quarter`.
Nothing was seen on screen (no browser): geometry is checked by tests only.

## 5. Tests

- `src/simulation/models/rippleTank.test.ts` (tilt hand-worked, refusals): PASS 10.
- `src/gameplay/experiment/RippleTankStation.test.ts` (fit helper aims and squares; foot a full turn
  out runs deeper with longer, faster waves and is flagged; a quarter turn off is in tolerance and
  still shifts; ruler across refused, half a turn accepted): PASS.
- `src/platform/render/props/ripple.test.ts`, `bench/ripple-tank-bench.test.ts`: PASS.
- Wide: `npx vitest run --maxWorkers=1 src/gameplay/experiment` PASS (58 files, 525 tests);
  `src/content src/game/content.test.ts src/platform/render/props` PASS (830); `src/platform/render/bench
src/platform/render/apparatusExtents.test.ts` PASS (432).
- e2e `e2e/optics-booth.spec.ts` (the ripple test squares the vibrator, bar and ruler before E): edited
  blind, **NOT RUN**.

## Decisions for the owner

- Depth at the dippers = h + tilt·0.10 m, with a tilt front to back and the dippers 0.10 m behind
  the tank's centre. Water speed varying across the field (a tilt along S1S2) is not modelled.
- No finishing actions: the items list no lead or screw for this apparatus.
- The ruler's "across S1S2" and the stroboscope's frequency are not modelled as mistakes (the
  strobe only freezes the picture; the maxima along S1S2 do not depend on it).
