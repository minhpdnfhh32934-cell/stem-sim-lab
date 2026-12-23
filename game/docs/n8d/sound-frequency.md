# N8d — sound-frequency

Batch `sound-frequency`: one experiment, the oscilloscope bench (fork, microphone, oscilloscope,
cursor readout).

## 1. Models: the setup mistakes (`src/simulation/models/soundFrequency.ts`)

Each is an optional initial condition (absent: as it should be), refused with a reason outside its
domain, tested in `soundFrequency.test.ts` with the hand calculation in a comment.

| Input          | Mistake                                                                                                                    | Effect (440 Hz, 0.5 ms/div)                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sweepCal` 0   | the time base's fine knob left off its CAL click                                                                           | each division stands for 1.25 × the time base (`UNCALIBRATED_SWEEP`, **illustrative**): n = 1/(f·1.25·TB) = 3.636, read T = n·TB = 1.818 ms, f = 1/T = 550 Hz (1.25 f). The theory stays 1/f, f (the fork's) |
| `micLead` 0/−1 | the microphone's lead not plugged in, or in the external-trigger socket                                                    | a flat line: envelope, T, n and f are 0 (unknown); the theory stands                                                                                                                                         |
| `traceOffset`  | the trace off the middle line (the mic's offset screw: 1 V a turn = one division at 1 V/div, as the bench already drew it) | the top of the trace read against the middle line is v + offset (starting 2 turns up: +2 V); the period, between like points of the wave, is unchanged                                                       |

The screen's refusal uses the real sweep (10 × 1.25 TB when off CAL).

The theory is the physics of the fork (T = 1/f, f); the divisions are what the screen really shows.
Mistakes in the reading therefore show as measured ≠ theory, as the pilots' "measuring" mistakes do.

## 2. Data (`src/content/experiments/sound-frequency.json`)

- `initialConditions`: `traceOffset` 0, `micLead` 1, `sweepCal` 1.
- `centre` adjustment: `shifts {input: traceOffset, per: 1}` — **unit conversion: 1 V per turn of the
  microphone's offset screw** (the bench already drew one division a turn; at 1 V/div that is 1 V);
  it starts 2 turns up, standard ±0.5 turn. The notice now says what happens (loudness read against
  the middle line is off by the offset; the period is not). Flagged `centre` as before.
- Oscilloscope step: `fit.finish` = `mic-lead` (plug; wrong: into EXT TRIG; `micLead` 1/−1/0) and
  `sweep-cal` (screw: the fine knob clicked into CAL; `sweepCal` 1, left undone 0).
- Fork, microphone, scope, readout: `orient: any`. Decision for the owner: no quantified physics for a
  fork/microphone turned the wrong way (a microphone's pick-up pattern, a box's open end) is given by the
  items, so none was invented; a wrong heading with no consequence is not a wrong way (recipe).

## 3. Assembly column and info

`workspace.assembly` (purpose; specs: forks, screen, time base, readout step) and `info` (what / does /
use / specs, en + vi) for the bench, the five forks, the microphone, the oscilloscope and the readout.
The oscilloscope's description gained its INPUT / EXT TRIG sockets and the fine knob's CAL click (they
are the finishing actions). Specs are only what the items already said (screen divisions, time bases,
steps, masses, the screw's 0–3 turns).

## 4. Props (`src/platform/render/props/sound-frequency.ts`, registered in `props/index.ts`)

Five forks (`tuning-fork-256…512`: round prongs on a half-circle bend, a flat shank with the frequency
stamped on its front, a button at the foot), `bench-microphone` (amplifier box on four feet with the
offset screw — slot and four marks — a label strip and an LED, steel stem, head with foam windscreen
towards −x, a cable out of the rear ending in a BNC plug), `bench-oscilloscope` (case on feet with a
handle; bezelled screen with its 10 × 8 grid; the time base's knob with 5 · 1 · 2 and the red fine
knob with its CAL mark; volts/div and two position knobs; two BNC sockets, INPUT with one bar under it
and EXT TRIG with two; power rocker and lamp; a mains socket at the rear) and `cursor-readout`
(case with its display window — three dashes, no reading until a run — two cursor buttons, the step
knob, a steel clip plate and thumbscrew at the back). All front +z (so `fit.yaw` is 0), at most 7
parts each, shared finishes from the palette, nothing per frame. `PROPS` (gameplay/props.ts) gained the
eight names; the items' `visual.prop` point at them. Only the fork's stamp can say its frequency, so
each fork is its own prop.

The bench's rig (`bench/oscilloscope-bench.ts`) now draws the fitted oscilloscope from the same pieces
(its screen 0.14 × 0.112 m, 0.014 m a division — before, 0.2 × 0.16 — the trace and the microphone's
offset, one division a turn, follow), and draws a run's setup: the fine knob off CAL stretches the
divisions (5.5 periods on the screen instead of 4.4 at 440 Hz, 1 ms/div), a microphone lead out of
INPUT is a flat line on the middle line, and the trace's offset is taken out of the envelope when
scaling the wave (the envelope read against the middle line holds it). `PieceState.quarter` is not
used: no piece here has a wrong way round (`orient: any`).

## 5. Tests

- `soundFrequency.test.ts` (model): sweep off CAL (440 Hz, 0.5 ms: n 3.636, T 1.818 ms, f 550 Hz), the
  screen's refusal with the real sweep, lead out / in EXT TRIG (flat), trace offset (+2 V on the
  envelope, T unchanged), refusals.
- `SoundFrequencyStation.test.ts`: the fit helper aims at the socket and squares the piece
  (`aimAtMount`, `turnHeldTo`), the scope's two finishing actions (`finish`, `finish-wrong`); cases: fine
  knob undone (f 550, flag `scope:sweep-cal:undone`), lead out / wrong (zeros, flag
  `scope:mic-lead:…`), the screw's offset reaching the run.
- `props/sound-frequency.test.ts`, `bench/oscilloscope-bench.test.ts` (the screen's new size, the
  run's setup drawn).
- `e2e/sound-frequency.spec.ts`: its save now has the scope's finishing actions done (`finish: 2`).
  **Not run** (the lead runs e2e).

## Limitations / decisions for the owner

- `UNCALIBRATED_SWEEP` = 1.25 and the offset screw's 1 V a turn are illustrative, as τ = 3 s is.
- No wrong way round for any piece (`orient: any`): the items give no pick-up pattern or box
  orientation to quantify one.
- The screw turns in whole turns (standard ±0.5 turn), so the offset is 2 V, 1 V or 0 (a flagged
  mistake at 1 and 2).
- Nothing was seen on screen (no browser run): geometry is checked by tests and by hand.
- Finishing actions left undone are said at RUN and flagged, as in the pilots; RUN is not blocked.
