# N8d — batch "elec": electrical power, a cell's EMF, the capacitor

The three circuits on a work mat brought to the N8 standard, following Ohm's law (the pilot). Branch
`feat/n8d-elec` (from `feat/n8`). Nothing here was seen on screen and no e2e was run (see the end).

## What the three share

- **The supply's leads** (electrical power, capacitor): the supply step has the two finishing
  actions of Ohm's law's — "Plug the red lead into the + post" / "… black lead into the − post", each
  with a wrong version on G ("… into the − post"). They feed `plusLead` / `minusLead` (1 right, 0 not
  plugged, −1 in the other post) — `initialConditions` 1 and 1. Both wrong = crossed; one wrong =
  both leads in one post. The circuit system's live board is fed only with both in (`supplyFeeds`,
  unchanged).
- **The board** `symmetric` (half a turn the same, a quarter refused), **the supply** `any`
  (+ `alsoFits: ["leads"]` as Ohm's), **the leads** `any`.
- **The meters' zero screws** (power, EMF): `shifts` on both adjustments, with the standard "Needle on 0,
  within ±0.25 of a division". Unit conversion (as Ohm's law's, the same instruments): the ammeter's
  dial is 3 A over 30 divisions, so **0.1 A per division** of the screw (`ammeterZero`, A); the
  voltmeter's 15 V over 30, so **0.5 V per division** (`voltmeterZero`, V). A screw off by 1.5
  divisions: +0.15 A; −1 division: −0.5 V.
- Every adjustment's `notice` says how the run went; every label, notice and standard en + vi; each
  experiment's `workspace.assembly` (purpose, four specifications) is the column's.

## Electrical power (`electric.power`)

**Models.** The power model reuses `electric.dc-circuit`, which already took the setup inputs of the
Ohm's law pilot (leads, zeros); no model code changed — new tests in `power.test.ts` run them wrong
by hand (series, 12 V, R_eq = 30 Ω):

| Mistake                                                  | Physics                                                                      | Numbers                                                                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leads crossed (−1, −1)                                   | the board is fed reversed                                                    | I = −0.4 A, U = −12 V; P = (−12)(−0.4) = 4.8 W (a product of two negatives: the power does not change sign), P1 = 1.6 W, P2 = 3.2 W                              |
| One lead out, or both in one post                        | the board is unfed                                                           | every reading 0 (the theory is the circuit as it stands: 0 too)                                                                                                  |
| Ammeter 1.5 div off (+0.15 A), voltmeter −1 div (−0.5 V) | each meter reads its offset, also with K open; P = U·I from the **readings** | I read 0.55 A, U read 11.5 V, P = 6.325 W instead of 4.8 W; P1 and P2 (each from its own resistor's U and I) stay 1.6 / 3.2 W; open: P = (−0.5)(0.15) = −0.075 W |

**Station test** (`ElectricalPowerStation.test.ts`, 17 tests): the board, supply and leads fitted by `fitAt`
(aim at the socket, square with the wheel); the knob's board volts 0 until the leads are plugged,
then 12; R1 alone at 12 V not zeroed: read 1.35 A, 11.5 V, P = 15.525 W vs 14.4 W; crossed leads:
−0.4 A, −12 V, P 4.8 W, flags `supply:red-lead:wrong`, `supply:black-lead:wrong`; one wrong and none
plugged: all 0; the board a quarter refused, half a turn accepted, the supply fitted a quarter turned
(no wrong fit).

## A cell's EMF (`electric.cell-emf`)

**Model** (`cellEmf.ts`): optional `ammeterZero` (A), `voltmeterZero` (V) — the readings carry the
offsets, the open voltmeter reads E + zeroV, the power is the product of the readings; theory = the
cell's own. Hand numbers in `cellEmf.test.ts` (new cell, E = 1.5 V, r = 0.3 Ω, R = 2 Ω; ammeter +0.15 A,
voltmeter −0.5 V): open 1.0 V and 0.15 A; closed I = 1.5/2.3 = 0.652174 A read 0.802174 A, U =
1.304348 V read 0.804348 V. **The teaching point**, tested by hand and through the station: runs read
on such meters still lie on a line of **slope −r**, but it cuts the U axis at **E + zeroV + r·zeroA**
(used cell: 1.5 − 0.5 + 1.2 × 0.15 = 1.18 V, not 1.5 V).

No other setup mistake is modelled: on this board the cell, rheostat and meters are plugged by the
circuit system (its polarity and ammeter-across-the-load rules already refuse or short), the leads
join sockets, and a contact resistance of a loose plug would be a number invented from nothing.

## The capacitor (`electric.rc-circuit`)

**Model** (`rcCircuit.ts`), optional setup inputs, each with hand numbers in `rcCircuit.test.ts`
(E = 6 V, R = 1 kΩ, C = 1000 µF, τ = 1 s):

| Input                                 | Mistake                                                                     | Physics                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startVoltage` U_0 (V)                | the capacitor not discharged after a run stopped halfway                    | U_C = E − (E − U_0)e^(−t/τ); first current (E − U_0)/R: with U_0 = 2 V, 4 mA not 6 mA; U_C(τ) = 6 − 4/e = 4.5285 V not 3.7927 V; **time to 63 % of E = τ(1 + ln(1 − U_0/E))** = 0.5945 s, not τ (0 from 63 % up: the stopwatch is already past it); half of E at τ·ln(2(1 − U_0/E)). τ itself stays R·C. U_0 ≥ E is refused ("discharge it first"). |
| `plusLead`, `minusLead`               | the supply's leads                                                          | crossed: refused — the electrolytic capacitor would be charged the wrong way round and damaged (as a capacitor wired backwards already is); one out / both in one post: refused — the loop is open, nothing would charge it                                                                                                                         |
| `voltageSensor`, `currentSensor` (±1) | a sensor fitted half a turn round (its clips swapped; in the loop reversed) | the logger records the negative: `voltage` is −U_C, `current` −I (the charge is the capacitor's own); the largest "charging" current read is then the discharge's, 5.973 mA instead of 6 mA                                                                                                                                                         |

**Engine, small and generic** (`StationSystem.ts`, called out): (1) a run stopped halfway now leaves
on the part the **voltage U_C it was at** (entity state `charge` was the flag 1; it is now the volts,
0 for none; "charged" is `> 0`) so the next run really starts from it — the discharge adjustment's
`shifts {startVoltage, per 1}`, its tolerance 0.005 V, standard "0 V across the capacitor…"; (2) a
circuit station whose run is refused by its model **because of how the hand set it up** (an input
away from its initial condition) says so — `station.cannotRunAsBuilt` (en/vi: "The circuit as it
stands cannot run: a lead is out, in the wrong post or crossed, or the capacitor is still charged to the
supply's voltage (see the notices)") instead of "change a dial".

**Data:** board `symmetric`, supply `any` + the two plugs, leads `any`, the logger `any`, the two
sensors `reversible` with `mistake` (`voltageSensor` / `currentSensor` −1), the stopwatch `any`. A
sensor turned half is flagged `<step>:turned`.

**Station test** (`CapacitorStation.test.ts`, 16 tests, 6 of them new): the left charge (stopped at 0.2 s:
the stored voltage equals 6(1 − e^(−t/τ)); the next run starts from it; **time to 63 % = τ − t_stop**,
exactly, because the capacitor had already been charging for t_stop; first current (E − U_0)/R); the
three lead cases refused with the as-built reason; both sensors turned (the logged voltage at τ is
−3.79 V, the peak 0; the peak current 5.97 mA); board a quarter refused.

## Information texts (`items.json` `info`, en + vi)

Written by me (not Gemini), short, only facts in the item's description and the model: the two power
resistors, the three cells (internal resistance: "to be found from the U–I line" — never the hidden
value), the rheostat, the 2.2 and 4.7 kΩ resistors, the three capacitors, the two-way switch, the
capacitor's mat, the data logger, the voltage and current sensors, the stopwatch. **For the lead's
review** (Vietnamese in textbook terms: điện dung, hằng số thời gian, suất điện động, điện trở trong,
tụ hóa, biến trở, nạp / phóng điện). The data logger, both sensors and the stopwatch are shared with
other experiments (induction, the AC generator, the whirl) — their `info` and prop are written for
all their uses; **expect a merge conflict in `items.json` if another batch touched them**.

## Models (render) — `src/platform/render/props/elec.ts`, `ELEC_PROPS`

14 props, all in their item's box (floor at −h/2, working face +z, `fit.yaw` stays 0), merged one geometry
per finish, shared by every copy, 496–2180 triangles:

- **Plug-in parts** keep the circuit bench's base and posts where `props/circuit.ts` puts them (±(w/2 −
  8 mm), 1 cm in from the front: the board's view and leads rely on it), the + post red at −x:
  cells (holder, end walls, contact plates and springs, wrapper in the item's colour, white label with
  +; the used cell dull with a tarnished nipple; the pack: two cells side by side in series, strapped,
  a handle bar, "3V" on the base), electrolytic capacitors (can, rubber seat, crimped top with scored
  vent, a pale stripe with three minus signs on the − side, leads, the capacitance printed), power
  resistors (finned aluminium housing on a flange with four screws, ceramic end caps, lugs, the value
  and an Ω printed), wire-wound resistors (ceramic body, steel caps, eight turns of winding, the colour
  code: 2.2 kΩ red-red-red, 4.7 kΩ yellow-violet-red, gold).
- **Instruments:** the data logger (case on feet with vents, brushed panel with its display and 000,
  three sensor inputs 1–3, the range knob with pointer and 7 ticks, record button and lamp), the voltage
  sensor (case with a V, red and black leads lying in front ending in crocodile clips, a strain-relieved
  stub at the back), the current sensor (case with + and − terminals, A and + printed, an arrow along the
  positive current), the stopwatch (round case lying flat, bezel and glass, the face with 0000 and a
  ring of ticks facing up, crown and two buttons).
- Not remodelled: the **rheostat** and the **two-way switch** are drawn on the board by
  `circuitView` from `rheostatParts` / `switchParts` by the circuit's kind, so a new prop would show only
  loose; they got `info` but no new model. The mats, board, supply, leads and meters are Ohm's law's.

**Tests:** `elec.test.ts` (39: each prop inside its box, ≤ 3000 triangles, scales; the bench's base and
posts; the + post red at −x; fronts; colour codes; the sensors' leads in front, red at −x) and a
winding audit that found a real fault (an inside-out end cap on the wire-wound resistor). The audit
is in `zzscratch.test.ts` — that was its scratch name and the sandbox cannot delete or rename a file:
**rename it** (e.g. `elec.winding.test.ts`).

## Shared files touched (all small)

`items.json` (info, `visual.prop` of 14 items), `gameplay/props.ts` (14 names), `props/index.ts`
(registration), `StationSystem.ts` (the stopped capacitor's voltage; `cannotRunAsBuilt`),
`strings.json` (`station.cannotRunAsBuilt`), `game/circuitBenchTesting.ts` (`fitAt`, `plugSupply`),
`AssemblyView.test.ts` (the "power's mat keeps the Phase N fit" case is now "fits in detail too", plus
the circuit benches' columns), `e2e/circuitByHand.ts`, `e2e/capacitor.spec.ts`,
`e2e/electrical-power.spec.ts`.

## Decisions for the owner to confirm

- Crossed supply leads on the **capacitor** are **refused** (as a backwards capacitor is), not run with
  negative readings as Ohm's law does: an electrolytic capacitor charged backwards at 3–9 V is damaged,
  and the ideal model has no damage to show. The reason is the generic as-built message.
- The capacitor's left charge is **volts** in the entity state `charge` (was a flag) so the run starts
  from what really was there; a supply knob lowered below it refuses the run.
- The sensors "turned half a turn" log the negative: my reading of a sensor whose clips / loop direction
  are fixed to its box. A held sensor must be squared with the wheel like the rest.
- No contact-resistance / loose-plug mistake (no honest number), no rheostat or cell-polarity input
  for the EMF (the circuit system already handles them).

## Limitations / left

- Nothing on screen was seen; no performance number; props checked by geometry and tests only.
- **e2e: NOT RUN.** `e2e/circuitByHand.ts` (`fitBoard` and `fit` square the piece with the wheel before E,
  `plugSupply`), `capacitor.spec.ts`, `electrical-power.spec.ts` updated blind (`cell-emf.spec.ts` only
  through the helper). No new e2e for the assembly view of these three.
- The supply's knob on the board still reads the circuit system's live solve (no polarity): with crossed
  leads on power the live board faces show positive values while the run's model is negative.
- The rheostat's and two-way switch's on-board look is the generic one.
