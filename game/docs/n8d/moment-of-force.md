# N8d — moment-of-force (the lever balance)

Batch `moment-of-force`, one experiment. Notes for the owner and the lead.

## 1. Mistakes modelled (`src/simulation/models/lever.ts`)

Two optional setup inputs, in `initialConditions` (absent / 0: the lever as it should be; refused
with a reason beyond ±0.3 m / ±1 N·m). `netMoment` is now the whole moment turning the bar at level
(M2 − M1 plus the two below, so the same as before when both are 0); `moment1`/`moment2` are the
masses' moments about the pivot as they hang. The bar's mass (0.25 kg) is the `lever-bar` item's.

| Mistake                                            | Input                                                              | Physics                                                                                                                                         | Hand numbers (in the tests)                                                                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The balancing nut left off its place               | `barMoment` (N·m, + right end down)                                | The nut moves the bar's own centre of mass; the empty bar's weight keeps a moment M_bar.                                                        | 20 g nut, 2 mm pitch: 0.02·9.81·2e-3/360 = 1.09e-6 N·m per ° of turn; 270° off → 2.943e-4 N·m. With the balanced 100 g·15 cm / 50 g·30 cm, J = 0.01675: θ(4 s) = (M/c)(t − τ(1−e^(−t/τ))) = 2.672°, right end creeping down instead of staying level |
| The bar hung by another hole (5 cm off its middle) | `pivotOffset` e (m, + when the bar's middle is right of the pivot) | The marks are read from the bar's middle: masses at d1 − e and d2 + e from the pivot; the bar's own weight turns it m_bar·g·e; I gains m_bar·e² | e = 0.05, 100 g at mark 15 / 50 g at mark 30: M1 = 0.0981, M2 = 0.171675, M_bar = 0.122625, whole = 0.1962 N·m: right end to its stop though by the marks it "balances"                                                                              |

Tests: `lever.test.ts` (3 new cases + refusals + "absent = 0 gives the same run").

## 2. Data (`experiments/moment-of-force.json`, `items.json`)

- `balance` adjustment: `shifts {input: barMoment, per: 0.00000109}` — **unit conversion**: the
  nut's `turn` is in ° off its place, `per` is N·m per ° = m_nut·g·pitch/360 = 0.02·9.81·0.002/360
  = 1.09e-6. Notice rewritten (en + vi) to say how the run went; `standard` en + vi.
- `bar` step: `mount: bar`, `fit {orient: keyed, alsoFits: [bar-hole], mistake {pivotOffset, 0.05}}`.
  The pivot item (`lever-balance`) got a second mount `bar-hole` at x = +0.05 m (the bar hung by the
  hole 5 cm left of its middle). Turned half round, the bar is refused (`keyed`: pointer and nut end
  are one way round).
- `nut` step: `mount: nut`, `fit {orient: any}` (a hex nut screws on either way: no consequence).
- Hangers/masses/sensor: no `fit` (they have no wrong way that changes the physics).
- `workspace.assembly`: purpose + 5 specs (en/vi) from the items' descriptions only.
- `info` (what/does/use/specs, en + vi) on `lever-balance`, `lever-bar`, `lever-nut`,
  `lever-hanger`, `slotted-mass-50g`. The rotary sensor already had one.

## 3. Props (`src/platform/render/props/moment-of-force.ts`, registered in `props/index.ts`)

`lever-bar` (wood bar, 13 holes with engraved cm numbers and ticks, red middle line, steel bush,
ringed thread on the right end), `lever-nut` (brass hex nut, ringed bearing faces, dark bore),
`lever-hanger` (flange engraved 50, stem, collar, open steel hook ring in the y–z plane). Prop names
added to `src/gameplay/props.ts`; the items got `visual.prop`. This branch also drew its own
`slotted-mass-50g`; at the merge into feat/n8-int it was dropped for the shared `slotted-mass`
(mech-a, all six slotted masses), whose `slottedMassPieces` the lever rig now draws at `MASS_SIZE`
(slot towards +z, so the rig no longer turns each mass), and the 50 g mass's info was merged with
the spring stand's. Fronts at +z, `fit.yaw` stays 0.
`leverFramePieces`: pivot shoulder and slotted cap, bearing plate, base screws, a ticked and
numbered ±10° scale — used by `bench/lever-balance.ts`, whose rig now draws the bar, nut, hangers
and masses from the pieces' own models (the hook rides in the bar's hole; slotted masses stack on
the flange, the hanger's own 50 g not drawn as a slot), the bar off centre when hung by the wrong
hole, the nut 2 mm per turn out on its thread.

## 4. Tests (all PASS; commands below)

- `LeverStation.test.ts`: the fit helper aims at each socket and squares the piece
  (`aimAtMount`, `turnHeldTo`); new cases: nut left off (notice, flag, hand numbers), bar in the
  wrong hole (flag `bar:place`, results by hand, `PieceState.mistaken`), bar half turned refused.
- `props/moment-of-force.test.ts`; `bench/lever-balance.test.ts` (new cases for the off-centre bar
  and the nut's thread).

## Shared files touched

`StationSystem.ts` (`PieceState.mistaken`, set in `refreshPieces`: 2 lines), `gameplay/props.ts`
and `props/index.ts` (4 names / 1 spread), `items.json` (my 5 items + `bar-hole` on `lever-balance`).

## Decisions for the owner

1. The nut's thread pitch (2 mm) and nut mass (20 g, the item's) give 1.09 µN·m per °: honest but
   small — it matters when the moments balance (the bar creeps ~2.7° in 4 s), not otherwise. The pitch
   is my assumption (not in the item): it is in the notice and here, not in the item's `info`.
2. `netMoment` is the whole turning moment (includes the bar's own), so with a mistake it is not
   exactly the label "M2 − M1"; the notices say so.
3. The bar's hole at +30 cm (right) is the threaded end where the nut screws on: not drawn as a hole.
4. Not modelled: hangers on the wrong sides (the same item either way, slide ranges differ).

## Not run

e2e (`e2e/lever.spec.ts`, which uses `byHand.fit` aimed at the post: the bar now goes in at the
`bar` socket; nut and hangers at the bar's sockets). It already failed before N8 (N8c table:
expects `configured` right after fitting while d1 gates RUN). Not changed, NOT RUN.
