# N8d — measuring-speed

Batch `measuring-speed`: one experiment, brought to the N8 standard (recipe in
`docs/phase-n8-real-lab.md`). Notes written as the work went; see "Tests" for what was run.

## 1. Mistakes modelled (`src/simulation/models/photogateSpeed.ts`)

Optional setup inputs, in the experiment's `initialConditions` (absent: as it should be). a =
(5/7)·g·sin α = 1.21678 m/s² at 10°; t(s) = √(2s/a) is when the ball's centre has rolled s.

| Mistake                                         | Input                        | Physics                                                                                                                                                                                                                                              |
| ----------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gate A not on its 0.30 m mark                   | `gateAOffset` (m)            | The gate times where it stands; t_AB and Δt_A are those of that place, but the average speed is worked out with the marks (x_B − x_A). 1 cm past: Δt_A 0.02303 s (right 0.02343), t_AB 0.43732 s (0.44912), average 1.143 m/s (right 1.113, +2.7 %). |
| Electromagnet (ball) off the rail's 0 mark      | `releaseOffset` (m)          | The ball rolls x₀ less to every gate, so v² = 2·a·(x − x₀): the v_B²-against-x_B line keeps its slope 2a but crosses the axis at x₀ (a classic systematic error). 2 cm: v_B² at x_B = 0.5 m is 1.168 (right 1.217).                                  |
| A gate's lead not plugged in                    | `gateALead`/`gateBLead` = 0  | That timer socket reads nothing (its results stay 0); the run still ends when the ball leaves gate B.                                                                                                                                                |
| Leads in the wrong sockets (A's in B, B's in A) | `gateALead`/`gateBLead` = −1 | The timer's "A" is gate B (Δt 0.01433 s) and its "B" is gate A (0.02343 s); "B" is blocked first, so t_AB never comes. Each socket takes one lead, gate A's first (as the air track).                                                                |

Refused with a reason: an offset that is not a distance (|x| ≥ 0.1 m or not finite), a lead value other than
1/0/−1, a ball released inside gate A's beam. Each case is a unit test with the hand calculation in a comment
(`photogateSpeed.test.ts`, 17 tests PASS).

The speeds `d/Δt` stay derived from the run's own beam times; nothing is rounded or invented.
