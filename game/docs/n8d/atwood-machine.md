# N8d — atwood-machine

Branch `feat/n8d-atwood-machine`. One experiment, brought to the N8 standard (recipe items 1–5).
Nothing here was seen in a browser; no e2e was run.

## 1. Mistakes modelled (`src/simulation/models/atwood.ts`)

Four optional setup inputs, in the experiment's `initialConditions` (absent: as it should be; each
checked against its domain, refused with its reason otherwise). Test: `atwood.test.ts`, hand
calculations in the comments. Reference case: M = 0.2 kg, Δm = 0.02 kg, h = 0.6 m, g = 9.81 m/s²,
a = 0.02·9.81/0.42 = 0.467 142 857 m/s², gate beam at a fall of 0.54–0.56 m.

| Input       | Mistake                                        | Physics                                                                                                                                                                                                                                                          |
| ----------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trim`      | trim screw off its balance                     | net weight (as a mass, kg) left on the right side beside the rider: a = (Δm + trim)·g/(2M + Δm + μ). Below 0: friction not made up. Pulls differ by trim·g. The g estimate leaves it out, so it comes out ×(Δm + trim)/Δm. Drive ≤ 0: refused ("does not fall"). |
| `riderSide` | the pair hung half a turn round                | −1: the rider (and card, peg, trim screw) hang on the left: the heavier side falls away from the pad and gate; refused with the reason.                                                                                                                          |
| `stopLead`  | the pad's contact lead: 1 / 0 out / −1 crossed | The timer's stop socket sees the pad (lands at t) with its own lead; crossed, it sees the gate's beam: stops at t(h − 0.06) (the beam first cut), so a = 2h/t² reads ×h/(h − 0.06) high squared…; out: the timer never stops (fall time, a, g stay 0).           |
| `gateLead`  | the light gate's lead: 1 / 0 out / −1 crossed  | Out: the gate reads nothing (Δt, v stay 0). Crossed (with the contact lead crossed too): socket A sees the gate, socket B the pad's contact, which closes at landing and never opens: no Δt. One lead per socket, the contact lead's first.                      |

Hand numbers: trim −0.9 g (3 turns × 0.3 g): drive 0.0191 kg, a = 0.446 121 43 m/s², g estimate 9.36855
(= 9.81 · 0.955). Both leads crossed: t_stop = √(1.08/a), measured a = a·10/9 = 0.519 05 m/s², g = 10.9 m/s²
(= 9.81 · 10/9; 1.2 m / 1.08 m). Each is a measurement mistake, so readings differ from the theory,
which stays the machine's own (as for the pilots' gate and lead cases).

## 2. Data (`experiments/atwood-machine.json`)

- `balance` adjustment (the trim screw, `of: turn`): `shifts {input: trim, per: 0.0003}` — **0.3 g of
  net weight per turn of the screw** (an illustrative value: the screw starts 3 turns under, −0.9 g, so
  an unbalanced run is slowed by 0.9 g out of the rider's 20 g). Its old notice ("values are those of a
  balanced machine") was false once the run goes as it stands; rewritten (en/vi). `standard`:
  "within half a turn of its balance (±0.15 g)" (the adjustment's tolerance, 0.5 turn).
- Masses step: `mount: masses`, `fit {orient: reversible, mistake {riderSide −1}}`; the instruction says
  which way round (the card/peg/trim-screw mass on the right, facing the student).
- Timer step: `fit {orient: any, finish: [stop-lead (plug, input stopLead, wrong: into socket B),
gate-lead (plug, input gateLead, wrong: into socket A)]}`. Socket A is the pad's contact (stops the
  timer), socket B the light gate. Every label and notice en + vi.
- Every other attach/hang step names its mount (pulley, string, rider, pad, sensor): the assembly view
  aims at sockets. The pulley, string, rider, pad and sensor have no wrong way that changes the physics.
- `workspace.assembly`: purpose and five specifications (masses, riders, fall, light gate, timer).

## 3. Info texts (`items.json`)

`info` (what / does / use / specs, en + vi) for the stand, pulley, string, the three pairs, the four
riders and the pad. Facts only from the items' descriptions and the model (no box sizes). The shared
`digital-timer` info (from the pilots) already explains a lead in the wrong socket. The shared
`rotary-sensor` info is general (pendulum chuck, pulley axle, lever pivot).

## 4. Props (`src/platform/render/props/atwood-machine.ts`)

`ATWOOD_PROPS`, registered in `props/index.ts`; five new prop names in `gameplay/props.ts`; `visual.prop`
on the ten items. Fronts at +z, every `fit.yaw` stays 0.

- `atwood-pulley`: aluminium wheel with V groove and lightened web (revolved), steel bearing, axle with
  hex nuts (front end where the sensor goes), fork plates, clamp block with thumbscrew.
- `atwood-string`: a hank on a spool with a paper band, two trailing ends with small hooks.
- `atwood-masses`: one builder for the three pairs (height 40/55/70 mm by mass, label 100/150/200 on
  each): brass masses with chamfers, rings and hook eyes; the right-hand one carries the trim screw,
  the peg below, the 2 cm card on its flank.
- `atwood-rider`: slotted disc as thick as its mass (3/5/9/17 mm), slot to the front, mass engraved.
- `atwood-pad`: rubber pad with strike ring on a pole clamp (thumbscrew, index mark), post up to the
  gate: a fork opening to the front, lenses with bezels 5 cm above the pad's top, LED and socket on the
  front of an arm, a red and a black lead to banana plugs.

Rig (`bench/atwood-machine.ts`): the pair at `quarter` 2 draws the rider and card on the left mass.

## 5. Tests

- `atwood.test.ts` (model, hand numbers), `AtwoodStation.test.ts` (helper `fit` aims at the socket and
  squares the piece; `plugLeads`; one case per mistake: pair half round (refused), across (does not
  go in), leads out, only the contact lead, crossed, trim off by a turn too far; the unbalanced run's
  hand numbers), `props/atwood-machine.test.ts` (box, parts, triangles, fronts, details).

## Decisions for the owner

- 0.3 g per turn of the trim screw (illustrative).
- The pair hung round is **refused at RUN** (the room cannot show the rider falling away), the player
  reads the generic "model does not cover these settings"; the model's reason is in the log. A specific
  message in the station would be a small shared change (not done).
- The rider's item colour is red (a painted rider) though its text says brass: untouched.

## Limitations / left

- The rig still draws the pulley wheel, the masses, the pad, the gate and the timer as primitives; only
  the loose pieces (shelf, hand, studio) use the new props. Using the props in the rig is left.
- `e2e/atwood.spec.ts` was **not updated**: it fits the pair without squaring it and does not plug
  the timer's two leads; it will fail until it squares the pair (`squareHeld`) and presses E at the
  timer twice. Not run.
- Nothing was seen in a browser; no performance number.
