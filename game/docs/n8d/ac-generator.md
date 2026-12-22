# N8d — ac-generator

The batch's agent stopped before writing its notes; these were written at the merge into
feat/n8-int from the branch's code and commits (dc5d798, 5e650b2, 454f906, 90ebde7, 07ba82d).

## 1. Model: the setup mistakes (`src/simulation/models/acGenerator.ts`)

Each input is optional (absent: set up as it should be); the theory stays the textbook's from the
settings, so a run shows how far the setup is off it.

- `centreOffset` (m): the coil slid along the axle off the middle of the poles; ε and NΦ scale by
  the share of its area still between them (`fieldShare`).
- `beltTight` 0: a slack belt slips, the coil turns at `SLACK_BELT_RATIO` = 0.9 of the motor's
  speed (peak and frequency fall; a run of `periods` turns lasts longer).
- `poleOrder` −1: the magnet pair fitted end for end, the field reversed.
- `sensorLead` 1 / −1 / 0 (clips on the right brushes / swapped / not on) and `loggerPlug` 0 (not
  plugged in): reversed, the trace is upside down with the same peak; unconnected, 0 V.

## 2. Data, info and props

`src/content/experiments/ac-generator.json`: shifts, orientations, finishing actions (the sensor's
`clips`, the logger's `sensor-plug`, the belt) and fit mistakes; assembly purpose and specs; `info`
for the apparatus and its pieces (en + vi). Props (`props/ac-generator.ts`): the three magnet pairs,
the tapped coil and the geared motor; the bench rig (`bench/ac-generator.ts`) draws them (belt,
quarter turns, the coil sliding along the vertical axle).

The branch also drew its own `voltage-sensor` and `data-logger`; at the merge they were dropped for
the shared `elec-voltage-sensor` and `elec-data-logger` (elec batch), and the two items' info texts
were merged with the capacitor's and the induction track's.

## 3. Tests

`acGenerator.test.ts` (model), `AcGeneratorStation.test.ts` (wrong-way magnets, coil off centre,
undone finishing actions, slack belt; left uncommitted by the agent with type errors, fixed in
07ba82d), `props/ac-generator.test.ts`, `bench/ac-generator.test.ts`. e2e: NOT RUN.
