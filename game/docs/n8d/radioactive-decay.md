# N8d — radioactive-decay (batch `radioactive-decay`)

A simulation (no real source): a Geiger–Müller tube, a counter, a timer, source tongs and a
protactinium generator on the decay bench. Model: `simulation/models/decayCounter.ts`.

## 1. Models first — the setup inputs

All optional, absent = as it should be, in `initialConditions`, refused with the reason when
outside their domain (`SETUP` table in the model). Tests: `decayCounter.test.ts`, "set up wrong".

| Input                       | Mistake                                                     | Physics                                                                                                                                                                                                           |
| --------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backgroundError` (1/s)     | The counter's BACKGROUND knob not at the background counted | The tube's clicks are unchanged; the fit takes off `max(0, B + error)·Δt` instead of `B·Δt`. Too high: the half-life reads short (and late intervals drop out); too low: long. Theory stays the source's.         |
| `tubeFacing` 1/0            | Tube turned window-away from the source                     | Only `BACK_OF_TUBE_SHARE` = 0.1 of the source's rate is seen. Illustrative (simulated) number — **owner to confirm**. Theory is the setup's own (mean 0.1·380.650 + 4 = 42.065 for λ = 0.01/s, R0 = 40, Δt = 10). |
| `sourceFacing` 1/0          | Source's open side away from the tube (lead between)        | `BEHIND_LEAD_SHARE` = 0.02 leaks through (mean 0.02·380.650 + 4 = 11.613). Both away: 4.761. Illustrative.                                                                                                        |
| `tubeLead`, `timerLead` 1/0 | A lead not plugged in                                       | Nothing is counted (counts 0, no fit: `halfLifeSeen` 0). Theory stays the right counter's (a counting failure, not the source's).                                                                                 |

Hand calculations are in the test comments (λ = 0.01 s⁻¹ via T½ = 100·ln 2; two-point fit
T½ = −10·ln 2/(ln(n₂ − b) − ln(n₁ − b)), with n read from the run's own counts).

## 2. Data (`experiments/radioactive-decay.json`)

- `initialConditions`: the five setup inputs at their right values (an apparatus may only override
  initial conditions).
- Fit: the tube `reversible` + `mistake tubeFacing 0` (half a turn = window away; a quarter turn
  does not go in); the source `reversible` + `mistake sourceFacing 0`; the counter and the timer
  `any` (no physical consequence) each with a finishing **plug** (`tube-lead` → `tubeLead`,
  `timer-lead` → `timerLead`; no `wrong` socket: a real counter's tube and timer sockets differ,
  and no consequence was quantified). The tongs: no fit (nothing changes).
- Adjustment "background": the counter's BACKGROUND knob, a turn of **clicks** (the item's `screw`:
  step 1, range ±3, starts 3 up). `shifts {backgroundError, per 0.1}`: **0.1 counts/s a click**
  (unit conversion: clicks × 0.1 /s). Standard "at 0, within half a click (±0.05 counts/s)" (the
  tolerance 0.5 click). Starting 3 clicks up it runs 0.3 /s high until zeroed. The old notice
  ("values are those of a count with the background counted first") was a label only; it now says
  what the run did. Flag `background` as before.
- `workspace.assembly`: purpose, five specifications (source, R0, Δt, background, count), en + vi.

## 3. Info texts (`items.json`)

`info` en + vi for the decay bench, the GM tube, the counter, the protactinium generator and the
tongs (the digital timer already had one from N8b). Facts only from the items' descriptions and the
model (no box sizes). **For the lead's review** (Vietnamese: "ống đếm Geiger–Müller", "phông nền",
"kẹp gắp", "chu kì bán rã").

## 4. Props (`props/radioactive-decay.ts`, registered in `props/index.ts`; names in `gameplay/props.ts`)

- `gm-tube`: steel shell, rimmed mica window at +y (the bench's tilt turns it to face −x, the
  source), black cap, flange, white label band, BNC-style connector at the back.
- `scaler-counter`: case with front panel, 4-digit LED display (`0000`), count lamp with bezel,
  BACKGROUND knob with pointer and 0…3 scale, two hex-nut sockets (tube, timer), rocker, label
  strip, vents, rubber feet; face at +z.
- `pa-generator`: glass bottle of amber liquid in a steel foot, yellow cap, yellow label band and a
  black radiation trefoil on the **+x side** (the open side, towards the tube at yaw 0: so
  `fit.yaw` stays 0).
- `source-tongs`: two steel arms hinged at −x (brass rivet), black grips, rubber jaw pads at +x.
- The timer is the existing `digital-timer` prop. 4 props, ≤ 8 parts each, test
  `props/radioactive-decay.test.ts` (box, parts, triangles, working faces).

## 5. Tests

- Model: `decayCounter.test.ts` (12).
- Station: `RadioactiveDecayStation.test.ts` (12): helper aims at the socket, squares the piece,
  plugs both leads; tube turned half a round (total ≈ 501 counts by hand vs ≈ 3930 right), source
  turned (≈ 196), each lead out (0 counts, no fit, theory kept), a quarter turn refused, the
  knob 3 clicks up (same counts, shorter fitted half-life; flag `background`).
- `e2e/radioactive-decay.spec.ts` updated (squares the tube and source with `squareHeld`, plugs
  both leads): **NOT RUN**.

## Decisions for the owner

- `BACK_OF_TUBE_SHARE` 0.1 and `BEHIND_LEAD_SHARE` 0.02 are illustrative simulated numbers (not from
  a reference): please confirm or give sources.
- 0.1 counts/s per knob click (the knob is a zeroing aid; the real counter has no such scale).
- The knob's old "tolerance" semantics kept; its start (3 clicks up) means an unzeroed run is
  always 0.3 /s off.

## Limitations

- Nothing was seen on screen (props and the trefoil's orientation checked by bounds only).
- The tube's lead and the timer's lead are not drawn as cables (the tube's box is only 22 mm wide
  and the bench draws no leads); the plug actions are in the prompts, notices and the run.
- The decay bench model itself (`bench/decay-counter-bench.ts`: lead block, clamp, scale) was
  left as it was.
- `graphify update .` not run (no `graphify-out/`).
