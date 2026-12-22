# Phase N8d — collisions

Experiment `collisions` (model `mechanics.collision`), brought to the N8 standard. Written
incrementally; see the sections below for what is done.

## 1. Models: the mistakes modelled

Setup inputs live in `initialConditions` (absent = as it should be); `src/simulation/models/collision.ts`.

| Mistake                              | Input                                      | Physics                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Hand numbers (test)                                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Track not level (levelling foot off) | `tilt` = sin θ, + down towards the far end | Both gliders feel α = g·sin θ (g = 9.81, as the other air-track experiment), **B too while it waits**: x = x₀ + v₀t + ½αt². The gap closes at u whatever α is, so the impact is still at T = (x_B0 − ℓ − x_A0)/u, A meets B at u + αT, B has drifted ½αT². Impact: Newton's restitution about the centre of mass with the approach speed u. The slope keeps pulling afterwards, so momentum at the run's end ≠ momentum just after the impact (an external impulse M·α·t). | α = ±0.01, equal 0.3 kg gliders, e = 1, u = 0.4: T = 1.125 s; v_B,end = √0.181 = 0.425441; p′ = 0.12 + 0.6·0.01·(1.125 + 1.41909) = 0.135265. Gate 1 time 0.246934 s instead of 0.25 s. Up-slope: p′ = 0.103696. |
| Gate lead not plugged in             | `gate1Lead`/`gate2Lead` = 0                | that timer socket shows 0                                                                                                                                                                                                                                                                                                                                                                                                                                                  | e = 0.5, 0.3 kg at 0.4 m/s: Δt₂ = 0.1/0.3 s, Δt₁ = 0                                                                                                                                                             |
| Leads in each other's sockets        | `gate1Lead`/`gate2Lead` = −1               | the timer's socket 1 shows gate 2's time and vice versa (each socket takes one lead; gate 1's own wins socket 1, gate 2's own wins socket 2)                                                                                                                                                                                                                                                                                                                               | Δt₁ shown 0.1/0.3 s, Δt₂ shown 0.25 s                                                                                                                                                                            |

Refused with a reason: a slope up towards the far end that stops A before it reaches B ("the track
slopes up towards the far end: glider A would stop and roll back…") or B before the far end; gate 1/2
layouts using B's drifted position; `tilt` outside (−1, 1); a lead not 1/0/−1.

The theory (`predict`) stays the level, correctly wired experiment's: the mistake is in the
apparatus. The level track's results are bit-identical to before (tested: stated defaults = absent).

Readings: the model's `gateTimeA`/`gateTimeB` are what the timer's sockets show (derived from the
gates' own `gate1Time`/`gate2Time`); nothing is rounded or relabelled.

Limitation: `velocityA/B` "after the collision" are read at the end of the run; on a tilted
track they include the slope's gain since the impact (they differ from the instant after).

Naming: in the model the timer's sockets are "1" and "2" (gate 1's own, gate 2's own); on the
timer's prop and in the texts they are **A** and **B** (the shared pilot timer's labels).

## 2. Data (`experiments/collisions.json`)

- `initialConditions`: `tilt 0`, `gate1Lead 1`, `gate2Lead 1` (as it should be).
- Level step: `adjust.shifts {input: tilt, per: 0.000001984}` — **unit conversion**: the levelling
  foot moves its end 0.25 mm a quarter turn (item `air-track-foot`); over the 1.4 m between the
  track's feet (the same 1.5 m air track as `newtons-second-law`) sin θ = 0.00025/1.4 per 90°
  = 1.786·10⁻⁴ per 90° = 1.984·10⁻⁶ per ° of the foot. The foot starts 360° off, so an
  untouched track has sin θ = 7.14·10⁻⁴ (α = 7.0 mm/s²). `standard`: "Bubble centred: within a
  quarter turn of the foot (±0.25 mm)". The notice says how the run went (slope pulled both
  gliders, the slope is an outside force so p′ ≠ p).
- Mounts named on the steps (foot, launcher, bumper, timer, sensor).
- Fits: glider A and B `symmetric`; gates 1 and 2 `symmetric` (astride the rail, never across);
  timer `any` with two finishing plugs: gate 1's lead into socket A (wrong: B → `gate1Lead` −1),
  gate 2's into socket B (wrong: A → `gate2Lead` −1); unplugged → 0. Every label en + vi.
- `workspace.assembly`: purpose and six specifications (track, gliders, launcher, bumpers, gates,
  timer), en + vi.
- Items' `info` (what / does / use / specs, en + vi) for the air track, launcher spring, gliders
  A and B and the four bumpers (new); the foot, gate, timer, masses and sensor already had them
  (N8b). Only facts of each item's description (no box sizes); the air track's 8 kg is its item's
  mass.

## 3. Props (`props/collisions.ts`, registered in `props/index.ts`, `gameplay/props.ts`)

Launcher spring (barrel, thumb knob, coil, plunger and cap, white scale with four notch ticks),
glider A and B (aluminium sleeve, card in clips, mass pegs, a white letter on the front skirt, a
steel bumper holder with socket at the end facing the partner, a rubber stop at the other), the
elastic and spring bumpers (three stacked wire ovals tied by struts: bright / blued by the item's
colour), the soft pad (rubber on a plate, ribbed) and the Velcro pad (hook field). Fronts +z
(letters, speed scale); the working ends are at ±x as the track's mounts need (documented in the
file). All inside their boxes, 7 or fewer parts, far under 3000 triangles. Not yet seen in a
browser.

## 4. Tests

- `src/simulation/models/collision.test.ts` (27): tilt down and up, gate leads, refusals, defaults
  bit-identical.
- `src/gameplay/experiment/CollisionsStation.test.ts` (16): `fit` aims at the socket and squares
  the piece (`aimAtMount`, `turnHeldTo`), the timer's plugs; one case per mistake (track left 360°
  off with an independent closed form, glider across refused, lead out, leads crossed).
- `src/platform/render/props/collisions.test.ts` (13).
- e2e `e2e/collisions.spec.ts` updated (squares gliders and gates with `squareHeld`, plugs the
  timer): **NOT RUN**.

## Decisions for the owner

- The gliders are `symmetric`: turned end for end they would show the bumper half away; no value
  for a bare-glider restitution is in the model, so none is invented.
- A bumper fitted on the wrong glider end is not modelled for the same reason.
- The theory stays the level, correctly wired experiment's; the mistakes show in the comparison.
- The foot's 1.4 m lever and the 0.25 mm quarter turn are Newton's (same track, same foot item).

## Limitations / left

- The air track's **rig** (`bench/air-track.ts`, N3) still draws its own detailed gliders and
  bumpers once fitted; the new props are what the pieces look like in the cabinet, in the hand,
  in the inspect window and the studio. Moving the rig onto the props is a follow-up.
- Velocities "after the collision" are the end-of-run ones (see §1).
- Nothing seen on screen; no performance number.
