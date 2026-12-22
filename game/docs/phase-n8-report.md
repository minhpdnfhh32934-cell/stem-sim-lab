# Phase N8 report — the real lab (2026-12-05)

Status: **MERGED to `main`** (unit suite 6153 tests, typecheck and lint PASS; every e2e spec run on the final
code, headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11: PASS, four FLAKY, none failing; production specs PASS). Plan and running log:
`docs/phase-n8-real-lab.md`; per-experiment N8d notes: `docs/n8d/*.md`; earlier Physics Hall reports:
`docs/phase-n4-report.md`, `docs/phase-n5-report.md`.

## Summary

Phase N8 brings all 37 Physics Hall experiments (3 pilots, 34 N8d) to real-lab assembly and operation. Each
apparatus is taken from its store onto the bench, turned with the scroll wheel in 15° steps, and assembled in
a split-screen 3D view (left 3/4 interactive close-up with drag-and-drop from a tray of nearby pieces and a
"View the completed model" preview; right 1/4 column with purpose, specifications, parts, steps, standards
and notices). Pressing `F` while holding a piece opens a 3D inspect window beside its bilingual facts. Wrong
fittings, unfinished leads or clamps, and unadjusted screws or slides run physically wrong through
data-driven model setup inputs (`initialConditions`) rather than label-only flags, while readings stay
derived from the run. Procedural 3D props and bilingual `info` texts cover every Physics apparatus and piece;
loose pieces set down near an apparatus persist across Continue; 19 scaled mounts snap onto graduations with
`Shift` fine adjust; and a first visit now starts in Vietnamese.

## What was built

### N8a — engine, assembly view and inspect window (piloted on Ohm's law)

| Part                       | Where                                                                            | What                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Key bindings               | `core/config.ts`, `ControlsPanel`, `touchOffers`, `gamepad.ts`, content, e2e     | `F` is `examine` (inspect window on a held piece; gamepad right-stick press). All earlier `F` secondary actions moved to `G` across controls, touch prompts, bilingual content and 36 e2e specs.                                                                                                                                                                                                                    |
| Fit schema and pure API    | `simulation/experiment.ts`, `gameplay/item.ts`, `gameplay/experiment/fitting.ts` | Added `FitSchema` (`orient`: `any`, `free`, `reversible`, `keyed`, later `symmetric`; `alsoFits`; ordered `finish` actions), `AssemblySchema` (purpose, specs), `AdjustSchema.standard`, and item `info` (what, does, use, specs; en + vi). `fitVerdict` returns fitted right, fitted wrong (`socket`/`turned`), or refused (`socket`/`across`/`keyed`).                                                            |
| Detailed fitting by hand   | `StationSystem`                                                                  | Aim resolves the target socket (`fitAt`, `fit`, `unfit`, `posePiece`, `fitSockets`, `fitState`, `fitNotices`). Heading uses nearest quarter turn from the 15° scroll-wheel step. Wrong fits store entity states (`fit`, `fit.turn`) and emit notices; finishing actions (`finish`) offer ahead of piece actions on `E` and reset on removal.                                                                        |
| Shared aim ray             | `gameplay/interaction/aim.ts` (`aimRay`), `InteractionSystem`                    | Eye ray in the room and pointer ray through the close-up camera share one aim path (`session.aim`), so clicks in the view and `E` at the crosshair execute identical logic. `withHeld` offers sit on `G` beside `E`.                                                                                                                                                                                                |
| Assembly view and close-up | `AssemblySystem.ts`, `AssemblyView.ts`, `assemblyStage.ts`, `studioView.ts`      | `E` on a set-down apparatus opens Assemble (`G` grabs; `G` opens while holding a piece). World camera glides (0.45 s) to orbit the real apparatus; far plane and isolation create a plain studio backdrop (`#1d232b`) with outlined sockets. "View the completed model" and the inspect window draw copies in `studioView` onto the same canvas and device (scissor and viewport, depth cleared; WebGL and WebGPU). |
| Inspect window             | `InspectSystem.ts`, `InspectView.ts`                                             | `F` on a held piece opens a split modal: orbitable 3D prop on the left, bilingual facts on the right. `F`, `Esc`, Close, outside click or dropping the piece closes it.                                                                                                                                                                                                                                             |
| No indirect controls       | `ExplainView`, `experiments/ohms-law.json`                                       | Run/Reset buttons removed from `ExplainView` for stations with an assembly view. Ohm's law gained fit rules, column purpose/specs, zero standards and bilingual item `info`.                                                                                                                                                                                                                                        |

### N8b — Newton's second law, pendulum, wrong setups in physics and detailed models

Wrong setups are wired entirely by data in `StationSystem.asSetUp` with no per-experiment branches:
`adjust.shifts` (`{input, per}`) feeds slide or turn offsets into optional model setup inputs, `fit.mistake`
(`{input, value}`) applies wrong-socket or reversed-piece faults, and `finish[i].input` passes `1` (done),
`0` (undone) or `-1` (done wrong via `G`, stored in `finish.wrong`). Setup inputs live in `initialConditions`
so apparatus overrides never violate parameter bounds, and absent inputs keep legacy behaviour bit-identical.
The three pilot models (`airTrackCart.ts`, `pendulum.ts`, `circuit.ts`) gained setup inputs (see table
below), `simulation/csv.ts` notes when flagged runs ran as set up, and `items.json` received bilingual `info`
for the 20 Newton and pendulum pieces.

Procedural props (`src/platform/render/props/pilot.ts`, `PILOT_PROPS`, 104–1894 triangles each, fronts at +z
so `fit.yaw` stays 0, merged one geometry per finish and cached per size) replaced placeholder boxes for all
pilot apparatus pieces. Five palette finishes were added (`brass`, `display-dark`, `dial-white`, `acrylic`,
`led-red`). Ohm's law meters became analogue dials (`part-dial-ammeter`/`-voltmeter`, 30 divisions over 90°,
0.1 A / 0.5 V per division) whose needles show run values or live readings plus `meterZero` and pin past
their stops when reversed. The air-track and pendulum rigs draw their fitted pieces, LEDs/lamps and
`PieceState.quarter` turns.

### N8c — browser verification of the pilots

First browser runs of the three pilots on headless Edge, SwiftShader (`ANGLE (Google, Vulkan 1.3.0
(SwiftShader Device (Subzero)), SwiftShader driver)`; 5–24 FPS software rendering while walking, not a GPU
number) and screenshots at 1280×720 and 844×390 drove eight fixes: framing the close-up by the drawn view's
bounds (`assemblyStage`), isolating room shells and unrelated entities while keeping the bench top
(`WorldRenderer.isolate`), hiding the objective card and Explain hint inside the views, narrowing phone stage
width to `100% - max(25%, 260px)` above the hotbar, adding a soft studio back light for dark props, allowing
clicks on empty socket outlines (`AssemblySystem.fitAtPointer`), giving the pendulum light gate a U-shaped
aim (`aimBoxes`) with its beam 1 cm above the bob's bottom (`beamAt`, `BEAM_CUT_M`) and moving the air-track
timer clear of gate B (`x = 0.45 m, z = 0.13 m`). Fit and finishing faults were added to `RunRecord.flags`
(`<step>:place`, `<step>:turned`, `<step>:<action>:wrong`, `<step>:<action>:undone`) and CSV output, and
adopted cross-station pieces now re-adopt on Continue.

### Assembly by drag and drop and set-down pieces across Continue (2026-12-04)

Owner playtesting showed first-time players could not assemble from an empty bench: dragging selected page
text, dropped pieces tumbled and came back tipped off-heading, no tray held nearby pieces inside the view,
and no single line told the player what to do next. The drag-and-drop pass added `platform/ui/dragGuard.ts`
(preventing default selection and setting `.ui-dragging` during drags), self-levelling pick-up
(`hold.levelled`, `PhysicsSystem.grab` keeping heading while clearing pitch and roll), `E` set-down at aim
when nothing accepts the piece, nearby piece discovery (`nearby.ts`, `NEAR_M = 1.5 m` from the apparatus box),
and a slim tray at the stage foot with footprint-shaped colour swatches. Dragging from a tray tile or a loose
piece in the close-up leaves the physical piece in place while a translucent copy tracks the pointer onto
every mounting socket (`dropSockets`); sockets colour green when physically accepted (right or wrong alike,
so the run reveals mistakes) and red with a reason when refused. Releasing over a socket grabs and runs the
same attach path as `E`; scroll wheel and turn buttons rotate a loose dragged piece in place (`turnLoose`).
A single "Next" action (`AssemblySystem.next`, HUD `.hud-objective-next`) and a dismissible three-step coach
(`progression.seen`, optional save field, no version bump) guide first-time players, with plainer Vietnamese
texts (`f05ea7d`).

To stop fetched parts from snapping back to cabinets on reload, `ContainerSave`
(`persistence/containerSave.ts`, `22c229f`) now saves poses of loose store pieces in the existing
`world.objects` map at save version 17 (no schema or version change). On Continue, `StockSystem.away` spawns
them where they lay, shelf counts stay accurate, and `loosePieces` lists them in the assembly tray at once.
Held pieces, fitted pieces, circuit board parts and out-of-world poses are excluded or returned to their
shelves.

### N8d — the 34 remaining Physics experiments (plus the 3 pilots)

All 34 remaining Physics experiments were brought to the N8 standard across 24 feature branches merged into
`feat/n8-int`: model setup inputs, `shifts`/`fit`/`finish` data, `workspace.assembly`, bilingual item `info`,
procedural props in `src/platform/render/props/`, and station/model/prop tests. Shared props (`elec-data-logger`,
`elec-voltage-sensor`, `elec-stopwatch`, `slotted-mass`, `metre-rule`, `vibration-generator`,
`signal-generator`, `whirl-hanger`, `tuning-fork-*`, `bench-microphone`) were deduplicated at merge time.

Pilots (documented in `docs/phase-n8-real-lab.md`):

| Experiment           | Mistakes modelled (input names)                               | e2e result (headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11) |
| -------------------- | ------------------------------------------------------------- | ------------------------------------------------------------ |
| `newtons-second-law` | `tilt`, `hangerFree`, `gateAOffset`, `gateALead`, `gateBLead` | PASS twice (`newton.spec`: ni-R1-5, ni-R2-5)                 |
| `ohms-law`           | `plusLead`, `minusLead`, `ammeterZero`, `voltmeterZero`       | PASS twice (`ohms-law.spec`: ni-R1-8, ni-R2-8)               |
| `pendulum`           | `angleOffset`, `gateOffset`, `gateLead`                       | PASS twice (`pendulum.spec`: ni-R1-9, ni-R2-9)               |

N8d experiments (`docs/n8d/*.md` covers 25 experiments across 21 files; the 9 marked `*` have no individual
`docs/n8d/*.md` file and their input names come directly from `src/content/experiments/<id>.json`):

| Experiment            | Mistakes modelled (input names)                                                    | e2e result (headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11)                                                 |
| --------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `ac-generator`        | `poleOrder`, `centreOffset`, `beltTight`, `sensorLead`, `loggerPlug`               | PASS twice (ni-R2-3, ni-R3-1; pass 2: ni-S1-2, ni-S2-2)                                                      |
| `atwood-machine`      | `riderSide`, `trim`, `stopLead`, `gateLead`                                        | PASS twice (`atwood.spec`: ni-R1-6, ni-R2-6)                                                                 |
| `boyle` *             | `tubeSealed`                                                                       | PASS twice (`boyle.spec`: ni-R1-6, ni-R2-6)                                                                  |
| `buoyancy`            | `sensorLead`, `zeroOffset`, `fillShortfall`                                        | PASS twice (`buoyancy.spec`: ni-R1-6, ni-R2-6)                                                               |
| `capacitor`           | `plusLead`, `minusLead`, `voltageSensor`, `currentSensor`, `startVoltage`          | PASS twice (`capacitor.spec`: ni-R1-3, ni-R2-3)                                                              |
| `cell-emf`            | `ammeterZero`, `voltmeterZero`                                                     | PASS twice (`cell-emf.spec`: ni-R1-3, ni-R2-3)                                                               |
| `charles` *           | `rulerZero`, `plateLead`, `probeIn`                                                | FAIL pass 1 (ni-R2-2); PASS twice pass 2 with notched slide (ni-S1-1, ni-S2-1)                               |
| `circular-motion`     | `clipGrip`, `clipGap`                                                              | PASS twice (`whirl.spec`: ni-R2-1, ni-R5-1)                                                                  |
| `collisions`          | `tilt`, `gate1Lead`, `gate2Lead`                                                   | PASS twice (`collisions.spec`: ni-R1-4, ni-R2-4)                                                             |
| `converging-lens`     | `objectShift`, `lensHeight`, `screenIndex`                                         | PASS twice (`optics-booth.spec`: ni-R1-3, ni-R2-3; pass 2: ni-S1-1, ni-S2-1)                                 |
| `double-slit`         | `laserForward`, `beamOffset`, `slitTilt`                                           | PASS twice (`optics-booth.spec`: ni-R1-3, ni-R2-3; pass 2: ni-S1-1, ni-S2-1)                                 |
| `electric-field`      | `probeSense`, `zeroError`                                                          | PASS twice (`electric-field.spec`: ni-R1-4, ni-R2-4)                                                         |
| `electrical-power`    | `plusLead`, `minusLead`, `ammeterZero`, `voltmeterZero`                            | PASS twice (`electrical-power.spec`: ni-R1-4, ni-R2-4)                                                       |
| `force-composition`   | `zero1`, `zero2`, `zero3`, `protractorFlip`                                        | PASS twice (`force-board.spec`: ni-R3-3, ni-R4-1; pass 2: ni-S2-3, ni-T5, ni-T6)                             |
| `free-fall` *         | `gateOffset`, `magnetLead`, `gateLead`                                             | PASS twice (`free-fall.spec`: ni-R1-7, ni-R2-7)                                                              |
| `hookes-law` *        | `ruleSense`, `ruleZero`                                                            | PASS twice (`hooke.spec`: ni-R1-7, ni-R2-7; pass 2: ni-S1-2, ni-S2-2)                                        |
| `inclined-plane` *    | `baseTilt`                                                                         | PASS twice (`inclined-plane.spec`: ni-R1-7, ni-R2-7)                                                         |
| `induction`           | `tilt`, `sensorLead`, `loggerLead`                                                 | PASS twice (`induction.spec`: ni-R1-4, ni-R2-4)                                                              |
| `latent-heat` *       | `heaterBuried`, `joulemeterReversed`, `heaterLead`, `joulemeterZero`, `supplyLead` | PASS twice (`latent-heat.spec`: ni-R1-8, ni-R2-8)                                                            |
| `liquid-pressure`     | `fillLevel`, `tubeSeal`                                                            | PASS twice (`liquid-pressure.spec`: ni-R2-5, ni-R3-1)                                                        |
| `magnetic-force`      | `fieldDirection`, `tareOffset`, `supplyLead`                                       | PASS twice (`magnetic-force.spec`: ni-R1-5, ni-R2-5)                                                         |
| `measuring-speed`     | `releaseOffset`, `gateAOffset`, `gateALead`, `gateBLead`                           | PASS twice (ni-R1-2, ni-R2-2; pass 2: ni-S1-1, ni-S2-1)                                                      |
| `mechanical-energy` * | `gateAOffset`, `gateBRise`, `gateALead`, `gateBLead`                               | PASS twice (`energy-track.spec`: ni-R1-2, ni-R2-2; pass 2: ni-S1-2, ni-S2-2)                                 |
| `moment-of-force`     | `pivotOffset`, `barMoment`                                                         | PASS twice (`lever.spec`: ni-R1-8, ni-R2-8)                                                                  |
| `projectile-motion` * | `tapeSkew`, `tapeZero`                                                             | PASS twice (`projectile-by-hand.spec`: ni-R1-9, ni-R2-9; `projectile-landing.spec`: ni-R2-12, ni-R5-4)       |
| `radioactive-decay`   | `tubeFacing`, `sourceFacing`, `tubeLead`, `timerLead`, `backgroundError`           | PASS twice (`radioactive-decay.spec`: ni-R1-9, ni-R2-9)                                                      |
| `reflection`          | `mirrorGlass`, `mirrorOffset`, `rayAway`                                           | FAIL pass 1 (`optics-booth.spec`: ni-R1-3, ni-R2-3); PASS twice pass 2 with notched slide (ni-S1-1, ni-S2-1) |
| `refraction`          | `rayAway`, `rayOffset`                                                             | FAIL pass 1 (ni-R1-2, ni-R2-2); PASS twice pass 2 with notched slide (ni-S1-1, ni-S2-1)                      |
| `resonance`           | `driveLead`, `scaleZero`                                                           | PASS twice (ni-R2-6, ni-R3-1; pass 2: ni-S1-2, ni-S2-2)                                                      |
| `ripple-tank`         | `tilt`                                                                             | PASS twice (`optics-booth.spec`: ni-R1-3, ni-R2-3; pass 2: ni-S1-1, ni-S2-1)                                 |
| `sound-frequency`     | `micLead`, `sweepCal`, `traceOffset`                                               | PASS twice (`sound-frequency.spec`: ni-R1-9, ni-R2-9)                                                        |
| `specific-heat` *     | `lidOn`, `joulemeterReversed`, `heaterLead`, `joulemeterZero`, `supplyLead`        | PASS twice (`specific-heat.spec`: ni-R1-10, ni-R2-10)                                                        |
| `speed-of-sound`      | `tubeTilt`, `zeroOffset`                                                           | PASS twice (`speed-of-sound.spec`: ni-R1-10, ni-R2-10)                                                       |
| `standing-wave`       | `vibratorClamp`, `hangerFree`, `driveLead`, `pulleyHeight`                         | PASS twice (`standing-wave.spec`: ni-R1-10, ni-R2-10)                                                        |

Game bugs fixed during the N8d e2e pass (each backed by a unit test): a click without drag on a sliding piece
now turns its own screw (`57a3ba1`, `ElectricFieldStation.test.ts`); aim through an apparatus reaches nested
pieces fitted on another piece (`28b65f6`, `ForceBoardStation.test.ts`); the force board's ring clamp mount
hinges by `angle` (`b9d984f`, `ForceBoardStation.test.ts`); the HUD prompt preserves the second key and E's
refusal reason while a drag is offered (`b7955f5`, `promptKeys.test.ts`); and the debug panel lists nearest
dynamic bodies after the held/focused one while the teacher's sink dropped its stale "not usable" text
(`21af90d`).

### Additions on 2026-12-05 (`integrate/n8-final`)

**First visit starts in Vietnamese (`0b69bd1`, merged `ebf788f`).** For the school submission submission,
`src/core/i18n.ts` adds `FIRST_VISIT_LANGUAGE = 'vi'` as the fallback used by `src/persistence/settings.ts`
when no language is stored, while `DEFAULT_LANGUAGE` stays `'en'` as the authoring language and missing-key
fallback. `bootTestGame` (`src/game/testing.ts`) defaults to English unless a test passes
`defaultLanguage: null` to verify a true first visit. `playwright.config.ts` seeds
`simlab.settings.language = 'en'` through `storageState` for both dev and preview origins so the e2e suite
stays in English, and `e2e/settings.spec.ts` clears that key once to assert the Vietnamese first visit.

**RUN refused for a wrong setup shows the model's own reason (`f890811`, merged `c29ea9f`).** Previously,
when a setup mistake caused a model refusal (for example an Atwood pair hung round, an unsqueezed whirl clip,
or a backwards ray box or laser), the player saw only a generic setup message while the model's explanation
went to the console log. `StationSystem.ts` now renders the model's refusal string inside the localised frame
`station.cannotRunReason` (`src/content/strings.json`), falling back to the generic message only when a
refusal provides no reason, and forwards the press flag through release, switch-on and trigger so the warning
logs once per press.

**Assembly view polish (`7bd1292`, merged `51d2b23`).** Reviewing the `assembly-dnd` screenshots led to three
UI improvements in `AssemblyView.ts`, `styles.css` and `strings.json`. An empty tray now renders a "Go to the
cabinets for parts (Esc)" button (vi: "Ra tủ lấy dụng cụ (Esc)") that leaves the view like `Esc` and Close.
The rotation buttons are explicitly labelled "⟲ Turn left" and "⟳ Turn right" with the ±15° step beside them
and the scroll wheel named in tooltips. The quiet hint line under NEXT hides while the first-time coach card
is open (reappearing once dismissed or in the completed-model view), controlled by pure helpers in
`src/platform/ui/assemblyViewState.ts` with unit tests.

**Shared items' info texts reviewed (`2cf20d7`, merged `61a1681`).** All 264 items with `info` texts (en + vi)
in `src/content/items.json` were reviewed and 12 were fixed. Shared instruments (`rotary-sensor`,
`motion-sensor`, `bench-pulley`, `track-string`, and the three liquid bottles) were generalised so their text
holds for every station they serve. `laser-red`, `laser-green` and `gm-tube` had "goes on one way only"
removed where it contradicted their `reversible` fit. Three Vietnamese phrases (`atwood-pulley`,
`lever-hanger`, salt water) were corrected.

**Optics N8d documentation (`9596044`, `8226db0`, merged `9aaaaff`).** Added `docs/n8d/optics.md` covering
reflection (plane mirror), refraction and converging lens in the same format as the other N8d docs: all seven
modelled mistake inputs (`mirrorOffset`, `mirrorGlass`, `rayAway`, `rayOffset`, `lensHeight`, `objectShift`,
`screenIndex`), experiment data and shift/notch settings, bilingual info items, the 13 `OPTICS_PROPS` models
and bench rigs, unit test coverage, and the updated e2e verdict once notched slides made reflection and
refraction pass twice on their exact checks.

**Slide notches with Shift fine adjust, force board balance aim boxes, and hidden world prompt (`cb98a1e`,
`95f89d6`, `fe4eb7e`, `c61ca26`, logged in `be95c05`).** Nineteen mounts in `items.json` gained `slide.notch`
(1 mm for rulers, scales, gates, mirror, ray box and tape; 0.5 mm for the double-slit laser): releasing
within a third of a graduation snaps the piece onto that graduation (`snapToNotch` in `HandleSystem.ts`,
crosshair tick in `Hud.ts`, click cue via `HandleSnapped`), while releasing farther away leaves it off-mark
so unaligned runs still run wrong. Holding `Shift` during a slide drag scales view motion by `FINE_ADJUST =
0.25` without mid-drag jumps (prompt "Hold Shift for fine adjust" / "Giữ Shift để chỉnh tinh"), and e2e
`dragAlong` reads the debug panel's "Slide:" line to settle on graduations. For the force board,
`src/gameplay/experiment/benchPiecePoses.ts` (`FORCE_BOARD`, `balanceDirections`) shares geometry between
`StationSystem` and `bench/force-board.ts` so all three balances' aim boxes follow their drawn strings as F1,
F2 and α change. Finally, `worldPromptShown` (`promptKeys.ts`, `Hud.ts`) hides the world interaction prompt
while dragging a piece from the assembly tray.

## Owner's decisions (2026-12-05)

1. **First-visit language:** Phú chose Vietnamese (`FIRST_VISIT_LANGUAGE = 'vi'`) for first-time players and
   examiners, keeping English as the authoring language and the e2e suite's default via Playwright
   `storageState` (`0b69bd1`).
2. **Notched slides with Shift fine adjust (option b) for mirror, refraction and Charles's law:** Phú chose
   graduated slide notches (`slide.notch`) plus `Shift` fine adjust (`cb98a1e`) rather than relaxing exact
   theory checks, keeping off-mark setups running off-mark outside the ⅓-graduation zone.
3. **Force board aim boxes and tray drag prompt:** Phú approved aligning the force board's balance aim boxes
   with their drawn strings (`95f89d6`) and hiding the world prompt during a tray drag (`cb98a1e`).
4. **E2E scope:** Phú deferred the remaining 39 non-touched specs to the second e2e lane / overnight run
   ahead of submission, running the focused regression twice on GPU first (`docs/phase-n8-real-lab.md`).
5. **Agent decisions in `docs/phase-n8-real-lab.md` approved as written:**
   - _N8a (`docs/phase-n8-real-lab.md`, "N8a as built / Decisions"):_ world stays unpaused in assembly view
     and inspect window; close-up uses the real apparatus in the room; scroll wheel turns held pieces while
     `Ctrl`+wheel or empty hands zoom; `E` on a set-down apparatus opens Assemble (`G` grabs, `E` fits when
     holding); orientation judged by nearest quarter turn (15° steps); finishing actions do not gate RUN
     (D5); single accent token (`--accent`) on neutral panels; completed model fills all sockets.
   - _N8b (`docs/phase-n8-real-lab.md`, "N8b as built / Decisions"):_ wrong fits exist only where physics
     changes (`symmetric`/`any` otherwise); supply leads are reversed by finishing actions (`G` wrong socket)
     rather than heading; theory reflects the setup as it stands except for measurement faults (gate offset,
     lead out, meter zeros); setup inputs live in `initialConditions`; in-tolerance residuals still shift the
     run; pendulum string length has no misread step and chuck has no finishing screw; timer finishing
     actions appear ahead of Read the results.
   - _Drag and drop (`docs/phase-n8-real-lab.md`, "Assembly by drag and drop / Decisions"):_ `NEAR_M = 1.5 m`
     from the apparatus box; foot tray with dimmed (never hidden) colour swatches; releasing off a socket
     leaves the piece where it lay; no physical grab until drop; no amber pre-drop hint (green for any
     physically accepted socket so the run reveals wrong fits — lead override 2026-12-04); no new keys.
   - _Set-down persistence (`docs/phase-n8-real-lab.md`, "Set-down pieces kept across Continue / Decisions"):_
     no new save field or version step (v17 `world.objects`); held pieces return to shelf on save; fitted
     pieces keep no loose pose; out-of-world poses return to shelf with a warning; circuit parts excluded;
     taking from a shelf clears any leftover saved pose.
6. **Illustrative constants and experiment defaults approved as written:**
   - `docs/n8d/ac-generator.md`: `SLACK_BELT_RATIO = 0.9`.
   - `docs/n8d/atwood-machine.md`: 0.3 g per turn of the trim screw; reversed pair refused at RUN.
   - `docs/n8d/buoyancy.md`: 0.02 N per tare turn; bottle turn as pour metaphor (2 mm per turn; over-pour
     clamped to 0).
   - `docs/n8d/circular-motion.md`: theory kept at the set `L`; unsqueezed clip refused at RUN.
   - `docs/n8d/collisions.md`: gliders `symmetric` (no bare-glider restitution invented); 1.4 m foot lever
     and 0.25 mm quarter turn matching Newton's track.
   - `docs/n8d/double-slit.md`: Gaussian diode beam 1/e² radius `w = 0.5 mm`.
   - `docs/n8d/elec.md`: crossed capacitor supply leads refused (electrolytic damage); entity state `charge`
     stores voltage in volts; sensors reversed log negative values; no invented contact resistance.
   - `docs/n8d/electric-field.md`: 100 V/m per screw step; reversed probe negates vector readings.
   - `docs/n8d/force-composition.md`: dial zero shifts reading only; wrong protractor end modelled as
     `180° − α`.
   - `docs/n8d/induction.md`: 0.6 m lever length for tilt conversion; red/black leads and logger inputs 1/2.
   - `docs/n8d/liquid-pressure.md`: `FILL_MISS = ±2 cm` for short/over-filled tank; manometer zero not
     shifted (cancels in Δh).
   - `docs/n8d/magnetic-force.md`: 0.02 g per degree of tare knob.
   - `docs/n8d/moment-of-force.md`: 2 mm pitch on the 20 g balancing nut (1.09 µN·m/°); `netMoment` includes
     the bar's own moment.
   - `docs/n8d/radioactive-decay.md`: `BACK_OF_TUBE_SHARE = 0.1`, `BEHIND_LEAD_SHARE = 0.02`, 0.1 counts/s
     per BACKGROUND knob click.
   - `docs/n8d/resonance.md`: SYNC socket carries no drive; no invented edge-on card damping factor.
   - `docs/n8d/ripple-tank.md`: depth at dippers `h + tilt·0.10 m`; no finishing actions; strobe frequency
     not a mistake.
   - `docs/n8d/sound-frequency.md`: `UNCALIBRATED_SWEEP = 1.25`; 1 V per turn of the offset screw; pieces
     `orient: any`.
   - `docs/n8d/speed-of-sound.md`: vertical rule reading `cos θ` of axial length; rule starts 2 cm off zero.
   - `docs/n8d/standing-wave.md`: `LOOSE_CLAMP = 500 N/m`; resting hanger yields `T = 0`, `f_n = 0`,
     amplitude 0.4 mm.

## Tests

### Unit suite, typecheck and lint (merged branch `integrate/n8-final`, 2026-12-05)

| Command                                                                                    | Result                           |
| ------------------------------------------------------------------------------------------ | -------------------------------- |
| `sh D:/SimLab-worktrees/memgate.sh 3 && npx vitest run --maxWorkers=2 --testTimeout=30000` | **PASS** — 436 files, 6151 tests |
| `npx tsc --noEmit -p tsconfig.json`                                                        | **PASS**                         |
| `npx eslint .`                                                                             | **PASS**                         |

Earlier `feat/n8-int` full-suite checkpoints (`docs/phase-n8-real-lab.md`): `c5c16b3` PASS 435 files, 6139
tests (318 s); `ec3f57d` PASS 435 files, 6148 tests (both `tsc` and `eslint` PASS).

### E2E — N8c pilot browser check (2026-12-04)

Renderer: **headless Edge, SwiftShader, ANGLE Vulkan 1.3.0** (`SwiftShader Device (Subzero)`, 5–24 FPS while
walking — software rendering, not a GPU number). Command:

```
E2E_DIR=/d/SimLab-worktrees/n8 SIMLAB_DEV_ONLY=1 sh lead-e2e.sh <log> <specs> --project=warmup --project=dev --workers=1
```

`assembly-view`, `assembly-pilots`, `newton`, `pendulum`, `ohms-law`, `controls`, `measurement` (2),
`physical-lab`, `physics-benches` (6) and `results-view` (2): **PASS** (`n8c-final-a`, `n8c-final-b`,
`n8c-shots5`). Pre-existing failures observed on `history` (3/6), `atwood`, `lever`, `free-bench` and `tablet`
were fixed and re-verified in the N8d GPU runs below.

### E2E — focused GPU regression on `feat/n8-int` (2026-12-04/05)

Renderer: **headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11**, `--workers=1`, batches of four or fewer.
Commands:

```
SIMLAB_E2E_GPU=1 E2E_DIR=D:/SimLab-worktrees/n8-int SIMLAB_DEV_ONLY=1 sh lead-e2e.sh <run> <specs…> --project=warmup --project=dev --workers=1
SIMLAB_E2E_GPU=1 E2E_DIR=D:/SimLab-worktrees/n8-int SIMLAB_DEV_ONLY=1 sh lead-e2e.sh <run> e2e/game.spec.ts e2e/grab.spec.ts --project=dev-timed --no-deps --workers=1
```

Every tested spec ran twice on the final code with zero FLAKY outcomes:

| Specs (tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Verdict                                                         | Runs (headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11)                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Pass 1 — all focused Physics & assembly specs (`ac-generator`, `analysis`, `assembly-dnd`, `assembly-pilots`, `assembly-view`, `atwood`, `boyle`, `buoyancy`, `cabinets`, `capacitor`, `cell-emf`, `circuit-bench` [2], `circuit-fire`, `collisions`, `electric-field`, `electrical-power`, `energy-track`, `experiment`, `force-board`, `free-bench`, `free-fall`, `hand-slide`, `heating-curve`, `history` [6], `hooke`, `inclined-plane`, `induction`, `latent-heat`, `lever`, `liquid-pressure`, `magnetic-force`, `measuring-speed`, `measurement` [2], `mirror`, `newton`, `ohms-law`, `optics-booth` [lens, double slit, ripple], `oscillation`, `pause` [3], `pendulum`, `physical-lab`, `physics-benches` [6], `progress` [2], `projectile-by-hand`, `projectile-landing`, `radioactive-decay`, `resonance`, `results-view` [2], `run-history` [2], `settings` [7], `sound-frequency`, `specific-heat`, `speed-of-sound`, `standing-wave`, `tablet` [2], `vietnamese` [2], `whirl`) | **PASS**                                                        | `ni-R1-*` through `ni-R5-*` (two runs each)                                                                                                |
| Pass 1 failures — `charles`, `optics-booth` (reflection), `refraction`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **FAIL**                                                        | `ni-R1-2`, `ni-R2-2`, `ni-R1-3`, `ni-R2-3` (sub-mm slide residual before notches)                                                          |
| Pass 2 (after owner's decisions `cb98a1e`, `95f89d6`, `fe4eb7e`, `ec3f57d`) — `optics-booth` (4: reflection, lens, double slit, ripple), `refraction`, `charles`, `measuring-speed`, `energy-track`, `hooke`, `resonance`, `ac-generator`, `assembly-dnd`, `assembly-view`, `circuit-bench` (2), `force-board`, `free-bench`, `menu` (4), `canvas` (2), `topics` (5), `play-menu` (2), `game` (3), `grab`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **PASS**                                                        | `ni-S1-1`..`ni-S1-4`, `ni-S2-1`..`ni-S2-4`, `ni-T4`..`ni-T6` (two runs each); `assembly-dnd-dragging` verified no world prompt during drag |
| The 2026-12-05 post-regression branches (`0b69bd1` `settings.spec.ts`, `f890811`, `7bd1292`, `2cf20d7`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **NOT RUN** (e2e)                                               | Covered by the 436-file / 6151-test unit run; browser run queued with the second lane                                                      |
| `e2e/production.spec.ts`, `e2e/renderer.production.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **PASS** (after the menu guard was raised to 1.4 MB, `f2bbf1f`) | production project, `lane-G4`; earlier FAIL on the menu JS size, 1,174,943 B                                                               |

## e2e: the second lane (the 39 specs not run before)

All runs headless Edge, RTX 5070 Laptop GPU, ANGLE D3D11, one worker, batches of four or fewer, against a dev
server of the branch under test (`node lane-run.cjs <run> <specs…>`, i.e. `SIMLAB_E2E_GPU=1 SIMLAB_DEV_ONLY=1
SIMLAB_DEV_PORT=5300 npx playwright test <specs> --project=dev --no-deps --workers=1`; `--project=dev-timed` for game and
grab, `--project=production` for the production specs).

| Run                                                                                | Specs                                                                                                                                                                                                        | Verdict                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lane 2 on `n8-int` (Claude Pro side profile)                                       | the 39 specs not run since N8, twice each                                                                                                                                                                    | 36 PASS (5 specs brought up to date, `4d83950`); resources FAIL (a real GL leak); draw-calls, room-sleep FLAKY                                                                                |
| Final check on `integrate/n8-final` (Claude Pro)                                   | settings, vietnamese, menu, wall-screen, optics-booth, refraction, atwood, whirl, capacitor, force-board, assembly-dnd, assembly-view, assembly-pilots, circuit-bench, physics-benches, cabinets, twice each | PASS                                                                                                                                                                                          |
| `lane-G1`..`lane-G4` on `integrate/n8-final`                                       | resources (after `54f625a`), draw-calls, room-sleep, game, grab, production, renderer.production                                                                                                             | PASS (the GL leak is gone)                                                                                                                                                                    |
| `lane-FA*`, `lane-FB*`, `lane-FC*`, `lane-G5-*`, `lane-H*` on `integrate/n8-final` | the remaining 79 specs, once each                                                                                                                                                                            | PASS, except hooke (FAIL once under three parallel lanes, PASS in `lane-FC*`) and room-chat-voice, tablet (FAIL once in `lane-H2`/`lane-H4`, PASS twice alone in `lane-R1`, `lane-R2`): FLAKY |

Game bugs found and fixed here: the GL leak (city instanced meshes and glass sheen twins never disposed,
`54f625a`). The menu-size guard was raised, not the menu made smaller (owner's 2026-11-05 rule: the size is not
limited; three.js is still kept out of the menu).

## Limitations

- **FLAKY specs:** draw-calls and room-sleep (late GL allocations, counts off by one or two), room-chat-voice
  and tablet (failed once on a cold dev server under load, passed twice alone). The teacher spec checks every
  listed body above the floor rather than the lamp every time (the debug panel lists four nearby bodies).
- **Quality tiers and WebGPU:** the assembly close-up, `WorldRenderer.isolate` and `studioView` were seen
  only at default quality on SwiftShader (N8c) and ANGLE D3D11 (N8d), not under Ultra/Max post-processing or
  WebGPU.
- **Close-up framing and isolation edge cases:** on phones (844×390), the pendulum's 3.7 m stand exceeds the
  close-up's 4.5 m distance cap until zoomed out and the air track's blower sits near the left edge.
  `WorldRenderer.isolate` hides entity views and room shells, so geometry drawn by other systems (neighbouring
  board posts, cabinet stock) can still appear as specks inside the cut.
- **Assembly interaction edges:** pressing `E` with the pointer over an empty socket in mid-air does nothing
  inside the assembly view (clicking falls back to `fitAtPointer`, whereas `E` reads interaction focus).
  Tray tiles show footprint swatches rather than rendered thumbnails. Rotating a loose dragged piece in place
  with the scroll wheel refuses if another piece blocks it.
- **Circuit live solve vs run model:** the live board solve has no polarity, so crossed supply leads on
  Ohm's law and electrical power show positive live values until a run takes over the meter faces; loose
  meters show their needle at 0 until placed on the board; rheostat and two-way switch keep generic on-board
  meshes.
- **Bench rig parity:** several N8d rigs (Atwood, collisions, resonance, liquid pressure, speed of sound,
  radioactive decay, buoyancy's short can level, standing-wave pulley) still draw older primitive or static
  rig meshes once fitted, while the cabinet, hand, inspect window and studio show the new procedural props.
- **CSV setup inputs:** setup inputs appear in run inputs and CSV exports alongside user parameters (e.g.
  `plusLead 1`).
- `graphify update .` was not run (no `graphify-out/` in N8 worktrees).

## Next steps

1. Make draw-calls and room-sleep deterministic (wait for late GL allocations to settle).
2. Spot-check the assembly view and studio backdrop under Ultra/Max post-processing and WebGPU.
3. Merge `integrate/n8-final` and `docs/n8-report` into `main` ahead of the submission (week of
   2026-12-07).
4. Post-submission clean-up: migrate remaining bench rigs to draw the procedural props and visual mistake
   states; split the stations and assembly code out of the menu chunk.

## Beginner guide card, phase 1 (2026-12-08, branch `feat/n8-guide2`)

Owner: guidance scattered and wordy; a beginner cannot tell what to do now, where, with which key.

- **Audit.** At a bench up to four guides spoke at once (task panel step, HUD procedure step plus its
  "Next" line, the interaction prompt, the board); the assembly view repeated the next action in a
  long sentence, under a grey line of eleven controls, beside a column of specs, pieces, long steps,
  adjustments and a three-line notice. Sentences ran to 40+ words; keys were buried in them
  ("aim at … and press E …"); no ✓ when a step was done; a hand step (slide the magnet, plumb the
  gate) was asked for inside the assembly view where a drag turns the view, so it could not be done
  there; the two counters "2/6" and "Step 3 of 6" disagreed by one.
- **Design** (`docs/guide-style.md`): one card everywhere — "Step n of N", a key chip, one short
  action, a folded "Why?" (unfolds by itself after 20 s), "✓ Done" then the next step; the piece or
  place pulses on the model (a hand step now points at its piece too: `NextAction.entityId`). In the
  view the keys line and the specifications are folded, the steps come first. The HUD shows one
  count and no card while the experiment's own wall-screen guide is followed (the task panel's card
  is the one card).
- **Data** (optional, other experiments unchanged): `key`, `why`/`vi.why` on procedure steps, setup
  steps and guide notes; `target` on setup steps; `key`/`why` on task steps. Pilots rewritten:
  free-fall (and four results notes), inclined-plane, their boards and notices.
- **Tests** (2026-12-08): `npx vitest run --maxWorkers=2 src/game` (also matches `src/gameplay`):
  PASS, 124 files / 1535 tests; `npx vitest run --maxWorkers=2 src/platform/ui src/content
src/gameplay/experiment/guideCard.test.ts src/game/strings.test.ts src/game/content.test.ts`:
  PASS, 43 files / 375 tests; `npx tsc --noEmit`, eslint and prettier on the changed files: PASS.
  e2e: NOT RUN (expectations updated in `e2e/vietnamese.spec.ts`).
- **Limitations.** The card was not seen in a browser yet; the generic take/place/run sentences of
  the wall-screen guide (`guide.ts`) are still long for experiments without `key`; teacher tips
  keep their own wording; 35 experiments still use the fallback.

## The optics darkroom (2026-12-11, branch `feat/n8-optics-room`)

Phú: "Ở phòng quang học làm thiết kế ấn tượng lên, rộng ra xí."

- **Bigger.** `waves-optics` 8 × 8.75 m → 10 × 8.75 m (x 23–33; +25 % floor): east, the only free
  side (the hall west, the tall-rig corner north; no other scene there in the campus frame, which
  `campus.test.ts` checks). Every bench, cabinet, station, light and opening stays where it was; the
  new 2.5 m strip east of the benches is the gallery.
- **Style `optics-darkroom`** (`dress/darkroom.ts`, merged per finish like the other styles): navy
  acoustic panels on charcoal walls, a six-colour spectrum cornice, ray diagrams on the upper walls
  (lens at 2f, reflection, refraction, two slits, a wave), a blackout curtain beside the doorway; on
  the east wall a prism mural (beam, glass prism, spectrum fan, a 380–750 nm bar), a lit case of
  lenses and mirrors, a lamp–lens–screen rail with a real image; a green laser zigzagging between
  mirrors above the gallery; blue glow under the benches and a cyan line at each work front. Nothing
  of it lights the room (the dark booth keeps its one 2.4 lux fill); a dark room's ceiling is now
  matte black and unlit (`WorldRenderer`).
- **Benches** `optics-bench`, `optics-bench-short`: the lab bench's size, body and work positions,
  drawn with the `wall-bench` prop (cupboards, black epoxy top). **Signs** with the new label flag
  `lit` (self-lit): the room's name, the spectrum's caption, a laser warning, and a red "darkroom"
  sign over its door in the hall (+4 placements: `stationZones.test.ts` 674 → 678).
- **Cost.** 17 dress draws (one per finish), +3 per bench (10 benches), 4 sign draws; drawn only
  while the booth is awake (its door closes it). No light, shadow or per-frame work added.
- **Checks** (2026-12-11): `npx tsc --noEmit -p .`, eslint and prettier on the changed files, `git
diff --check`: PASS. `npx vitest run src/world src/content --maxWorkers=1`: PASS, 21 files / 342
  tests; `npx vitest run src/platform/render --maxWorkers=1`: PASS after re-pinning two
  characterizations to the wider wing (the low-quality sun and fill fitted to x −5 … 33, the lens's
  and string's margins now to the floor), 152 files; `src/game/{content,strings,catalog,labPack}` and
  `src/physics`: PASS, 12 files / 187 tests. e2e `refraction.spec.ts` (GPU, own dev port 5320,
  `--workers=1`): PASS. Looked at in Medium and Ultra on the GPU (door, hall, each wall, two
  stations, the gallery): no z-fighting or clipping seen; Ultra's exit sign sits over the curtain rail.
- **Limitations.** The booth is dark by design: on Ultra the bench fronts read only faintly; the
  laser and the spectrum are still (no animation). Draw counts were not measured before the change on
  the same view, so the cost above is counted from the parts, not measured.

### Darkroom polish (2026-12-11, branch `feat/n8-optics-polish`)

Phú's answers: brighter bench fronts, still a darkroom; the laser and the spectrum gently animated.

- **Light.** The booth's one fill moved from over its front row (z 5.6, its cone kept inside the
  walls reached only that row) to over its benches' middle (z 7.6, in the light housing there) and
  raised 2.4 → 3.4 lux; the bench bodies a lighter slate (`#5a687a`); a lit line under each bench's
  front lip (the dress's `glow-cool`, no extra draw). A second fill was tried and refused by the
  content check: the hall and the hub together would need 9 of the renderer's 8 other-light slots.
- **Motion** (`render/darkroomGlow.ts`): the six spectrum finishes breathe in a wave flowing red to
  violet (7 s round, 72–100 % glow), the laser shimmers (two sines on its glow), and a spark (one
  small sphere, one draw) runs mirror to mirror along the laser's path (`laserPath`, shared with the
  dress) at 2.4 m/s. Material intensities and one position only, nothing allocated per frame,
  nothing done while no darkroom is awake; with the system's reduced motion nothing moves and the
  spark is not drawn.
- **Checks.** `npx tsc --noEmit -p .`, eslint and prettier on the changed files: PASS. e2e
  `refraction.spec.ts` (GPU, port 5320, `--workers=1`): PASS. Unit results in the report to the Lead.
  Tests re-pinned: the booth fill's place (`WorldRenderer.test.ts`, `residencyRooms.test.ts`, which
  also counts the spark's mesh and material); new `darkroomGlow.test.ts`.

### Darkroom light and haze (2026-12-12, branch `fix/n9-optics`)

Lead: the booth still too dark on Ultra, and a light-cone haze near its ceiling.

- **Why dark on High and Ultra.** The hemisphere gives way to the room light (0.8 − 4.9 × 0.08 =
  0.408), but there the room light is the room's own capture (`roomReflections`), and the booth's
  is near black: its navy and charcoal walls had 0.408 of ambient and almost nothing else (its one
  fill keeps inside the walls, over the benches). Now, while the player stands in a `dark` room
  with room lights (Medium up), the hemisphere is `DARK_ROOM_AMBIENT` 1.6 and gives no way
  (`WorldRenderer.applyAmbient`); elsewhere unchanged. Low unchanged (1.25, its sun and fill). The
  booth's fill 3.4 → 6 lux (82 → 145 cd at 4.92 m): its benches lit a little above the walls. No
  light, shadow, draw or pass added; the hemisphere is one uniform. It changes at the booth's door
  (the hall seen from inside is lit by 1.6 too), as the reflections already do.
- **The haze.** Not a light volume (WebGL draws none): the overhead instruction panels
  (`reveal.ts`, kind `overhead`). Their pale blue glass (`#8fd3ff`, 8 % opaque, roughness 0.08),
  lit by the lamp above it, glowed against the black ceiling as soft teal wedges and, seen edge-on,
  a cone; on a glossy face it caught the fill as a bloomed hot spot. In a dark room the glass is
  now smoked as a results screen's (`#0b1a26`) and matte (roughness 1: at 0.35 the glint spread
  into a wide glow); the label and its frame are as before.
- **Checks.** See the report to the Lead (screenshots RTX 5070 Laptop, ANGLE D3D11, headless Edge,
  1280 × 720: Ultra, High, Medium, Low, eight views, before and after).

## The video camera in detail (2026-12-12, branch `feat/n8-camera-detail`)

Owner's request: the most detailed model in the game for the projectile launcher's video camera,
showing connector pins, wires and the parts inside. The inspect window now shows a camcorder of its
own (`render/explode/cameraParts.ts`, `cameraGeometry.ts`, `cameraModel.ts`). It sits in the world
model's envelope (body 44 × 40 × 70 mm, lens +z, screen +x, short stand) and implements the
studio's `ExplodeRig` contract, so main's fit-in-pane and callout labels work for it unchanged.
`internalsModel.ts` builds it for the `video-camera` prop (`DETAILED`), and its generic entry is
gone from `internals.json`. Its texts are in `content/camcorder.json`: 38 parts and 7 cables
(vi + en), 15 callouts with main's callout fields, validated by `gameplay/experiment/camcorder.ts`.

- **Parts (38).** Outside: two housing halves (screw bosses and posts, ribs, light-seal foam,
  graphite heat sheet, brass 1/4"-20 tripod insert with its thread), four M1.6 screws (cross
  recess, thread), the hand strap (stitched), a tulip lens hood, the top cover (zoom rocker,
  photo button, speaker grille), the microphone grille, the hinged battery door, the screen on
  its hinge, and the stand (thread, knurled collar, ball head, legs). Screen: hinge, back cover,
  backlight (4 LEDs, dot-printed light guide), LCD panel (driver chip on its ledge, bonded flex
  contacts, a picture), frame and cover glass. Inside: main board (FR-4, painted copper, vias,
  pads, silk screen; SoC with a nickel heat spreader, LPDDR4X, eMMC, PMIC, charger, codec,
  crystals, inductors, tantalum and polymer capacitors, about 255 instanced SMDs, test points,
  plated mounting holes, BGA balls at level 2, shield fences), shield-can lids (vents), thermal
  pad, microSD card, ports board (USB-C with 24 contacts, micro-HDMI with 19, a 3.5 mm jack, ESD
  chips), button board, speaker, two electret microphones, battery pack (tray, labelled lid, two
  Li-ion cells with nickel strips and welds, protection board with 3 gold contacts). Lens:
  barrel (focus-ring ridges, baffles, painted name ring, guide rods), front group (meniscus and
  cemented pair), zoom group (nut on the lead screw), seven-blade iris and its galvanometer, OIS
  (coils, Hall sensors, suspension wires), focus group on a voice-coil motor (coil, magnets,
  yoke, leaf springs), rear element, zoom stepper (pinion, gear, threaded lead screw). Sensor:
  IR-cut filter, cover glass, ceramic package (bond shelf, 80 gold fingers, 48 LGA pads), a die
  with its Bayer mosaic and pads, 80 gold bond wires at level 2 (25 µm drawn 40 µm), and the
  sensor board.
- **Connectors and cables.** 21 connectors draw their pins (instanced, counted per connector
  in the test). The 7 cables (5 flexes, the microphones' two coax, the speaker's pair) are
  laid between their two parts' connectors and laid again in place as the parts move (Bézier,
  parallel-transported frame, no allocation).
- **Levels of detail.** Level 0 is built with the model. Levels 1 and 2 are built the first time
  the eye comes near that part (by its distance in model units, before the quality factor:
  0.75 Low, 1 Medium, 1.35 High, 1.8 Ultra), shown only while near, and kept. Painted surfaces
  (12 DataTextures: 7 board faces, chip markings atlas, flex tracks, die, screen picture, lens
  ring) are made at the first level that needs them, 2× size on Ultra. Counted from the model,
  not measured on a GPU: closed 40 draws / 46.6 k triangles; fully apart at level 0, 134 /
  76.6 k; every part at level 1, 251 / 134 k; every part at level 2, 254 / 166 k (a close view
  shows only a few parts at their finer levels).
- **Explode.** Six layers, the order asked for. Layer 0: screws, strap, hood, stand. Layer 1:
  housing halves (moved diagonally, so the boards are open to the side views), top cover, mic
  grille, battery door swung open, screen swung out. Layer 2: shield lids, thermal pad, battery,
  card, top insides. Layer 3: boards and battery insides. Layer 4: lens group in a row along the
  axis. Layer 5: sensor stack. Fit: the studio's (`fit`, `bounds`). The camera adds `nearest`
  (0.012 radii, not 0.25) so the view can reach the bond wires; the studio uses it for its zoom
  limit and its near plane (`studioView.ts`, 4 lines). Callout anchors are on each part's surface
  facing the first view (or set: the USB-C mouth), and on the screen flex's middle.
- **Checks.** `npx tsc --noEmit -p .`, eslint and prettier on the changed files: PASS.
  `npx vitest run src/platform/render/explode/cameraModel.test.ts --maxWorkers=1`: PASS, 10
  tests: content (vi/en, callouts), layer order, every connector's pins, cables attached at every
  step, closed/apart/back exactly, lazy levels in and out, fit inside the studio's window clear of
  the label columns at every step (real `StudioView`, 480 × 556 and 420 × 330), picking and
  highlight, everything handed to the studio to free. Screenshots (GPU, D3D11 headless, Medium,
  Ultra, 844 × 390): in the Lead's report.
- **Limitations.** The screen's picture faces the operator once the screen opens, and from the
  default views it is seen only at a grazing angle. Callouts whose part is hidden behind another
  are hidden, as for the capacitor, so the first view shows 8 to 10 of the 15. The world's prop is
  unchanged: the detailed camera exists only in the inspect window, so the window shows a little
  more than the world (screen-side ports, strap).

## Capacitor burst and callouts, follow-ups (2026-12-12, branch `fix/n9-capacitor`)

Three gaps left by the capacitor burst and its inspect callouts (commit 0c1dc47), closed.

- **The can's top is thrown.** A radial electrolytic capacitor vents at its scored top. When the
  gas comes faster than the score lets it out, the top tears at its crimp and is blown off whole,
  while the can stays on its bung and leads (a bottom-vent part would throw the bung instead).
  `render/lidFlight.ts` is pure and deterministic: a ballistic arc with drag neglected (a 3 cm
  disc at 2.4–3.7 m/s), a steady tumble and turn, a landing on the board or the bench under it,
  one bounce (restitution 0.3), falling flat, lying 8 s, fading over 1.2 s. `CapacitorBlasts`
  draws it from two pooled tops and allocates nothing per frame. With reduced motion
  (`prefersReducedMotion`) the top is not thrown: it lies by the can from the first frame.
- **Keys and pad on the callouts.** Tab and Shift+Tab go through the labels in reading order,
  then the close button, and wrap round. The arrows move up and down a side and across. The
  gamepad's d-pad or left stick move the same way (`GamepadInput.focus`: while the window shows
  labels, the d-pad, the left stick, A and B are its own, and a button pressed for it holds no
  game action until let go). A focused label opens its card as hover does. Enter, A or a click
  pins the card open (`aria-pressed`). Esc or B leaves the labels, and a second press closes the
  window. There is a focus ring, a group label and `aria-controls`. Each part keeps one label,
  so focus and pin stay on that part as the model turns.
- **No label left out on a phone.** `calloutLayout.ts` now takes the roomiest of five label sizes
  that holds every shown label: the roomy one, a shorter one, then two staggered columns a side
  in the same gutter. In the staggered columns each outer label sits level with a gap of the
  inner column, so its leader runs out through that gap. Leaders are polylines that turn at the
  side's inner edge. Only a pane too small for the tightest size packs its labels closer.
- **Checks.** PASS: `npx vitest run` on `lidFlight`, `capacitorBlast`, `calloutLayout`,
  `gamepad`, `studioView`, `strings` and `i18n` tests. PASS: `npx tsc --noEmit`, plus eslint and
  prettier on the changed files. Headless Edge (D3D11, the dev server on 5312) on the real app:
  the burst with the top in flight and then lying, and the reduced-motion run. Inspect at
  1280 × 720 with Tab, arrows, Enter and Esc, at 844 × 390 and at 740 × 360 with an emulated
  pad. Every shown label was placed and none overlapped (16, 17 and 18 shown). E2E: NOT RUN
  (the lead's lane).
- **Limitations.** At 740 × 360 the right label column covers the window's close button. This
  was already so before this branch, and Esc, G, F and B still close the window. The pad's hint
  is in the line of hints for everyone, pad or not.

## The O-desk closed all round (2026-12-12, branch `fix/n9-odesk`)

Owner's request: the Physics Lab's O-shaped desk should read as one continuous O, with no
opening. The 1.8 m way in on its west side (between `calorimeter-bench` and `ice-bench`) is now
closed. The other option was a lift-up flap. It was not needed: every ring station's work front
faces out (all 20 work points are on the outer side), no guide, task or person needs to stand
inside, and the inner strip of a bench is within reach from outside (1.4 m in, reach 2.2 m). The
middle can still be reached by climbing over the band (`climb.spec` walks off the inner edge into
it).

- **Geometry.** `ringOutline()` is the outer rounded rectangle with the middle as a hole.
  `ringWalls()` draws both loops, each wall facing away from the band. There are still 4 meshes,
  so no draw call was added.
- **Colliders.** A sixth joint, `ring-desk-joint-wide` (1.067 × 0.9 × 1.8 m, joined), is placed as
  `ring-desk-joint-w` at (4.533, 0, 0). Physics Lab: 141 bodies and 293 colliders (+1 each), 243
  world entities, 685 zone placements.
- **Navigation.** `NavGrid.region` labels each walkable part of the floor. `regionAt()` and the
  `region` argument of `nearestFree()` stop the guide's stand point and the walker's goal from
  falling inside a closed-in floor. `TaskGuide` falls back to a 1.6 m reach over a bench for a slot
  on the far side of the band.
- **Specs edited.** `game` and `grab`: 141 · 293. `obench`: sets the piece down on the inner strip
  from outside, the way the lever's own walk goes. `canvas` and `draw-calls` (lab-ceiling): stand
  at x 3.5 instead of 3.967, because the new joint now covers the old point.
- **Checks.** `npx tsc --noEmit`, eslint and prettier on the changed files: PASS. `npx vitest run`
  (full suite, 491 files, 6610 tests): the ring, nav, count and pose tests PASS. The suite timed
  out on this loaded machine: 42 files hit the 5 s timeout, and their tests are slow station
  tests. Those 42 files, rerun with `--maxWorkers=3 --testTimeout=30000`: PASS, 545 tests. E2E:
  NOT RUN (left to the lead). Screenshots: GPU, D3D11 headless, RTX 5070 Laptop. They are in the
  lead's report.

## Inspect fit on phones and the camera's flex cables (2026-12-12, branch `fix/n9-camera`)

Owner's review of the camera's inspect window: on a phone the model was drawn far too small, and
its flex cables read as wood grain up close.

- **Fit (all inspect models).** The framing maths is pure and tested in `core/studioFit.ts`:
  the free area is the model box less the line of hints at its foot (`InspectView` passes it as
  `StudioRect.insets`) and a 10 px edge; a model fills a share of it across or up, whichever is
  tighter, exact under perspective, and the picture is shifted (a lens shift, `setViewOffset`) so
  the model is centred in the free area. A model that does not fit by scale is first framed by its
  bounds' corners from the first view (85 %, aspect counted: a narrow upright box frames by its
  width), worked out again when the box, its chrome or the kind of model changes, the view scaled
  with it. A model that fits (`rig.fit`: the camera, the capacitor) fills 90 % of the free area
  with its parts' own boxes (`rig.hull`, new, a closer hull than the one box), so a little less on
  the screen. The label columns keep it out only once their labels show (all of them when a label
  shows on the closed model), and on a phone's box (`smallBox`: under 520 × 300) only a strip of
  10 % of the width: the labels lie over the model's edges there, as on a phone there is no room
  for both.
- **Fit, measured** in the real app (dev server, headless Edge, SwiftShader, Medium; the drawn
  model's extent over the free area — the model box less the hints and a 10 px edge — across /
  up; just closed, and just fully apart; labels and hints hidden for the measure). No clipping in
  any of the twelve shots after.

  | View (model box)                 | Camera closed         | Camera apart          | Capacitor closed      | Capacitor apart       |
  | -------------------------------- | --------------------- | --------------------- | --------------------- | --------------------- |
  | Desktop 1280×720 (839×612)       | 0.36/0.62 → 0.40/0.70 | 0.34/0.57 → 0.47/0.76 | 0.43/0.43 → 0.39/0.39 | 0.46/0.83 → 0.46/0.83 |
  | Phone upright 390×844 (356×475)  | 0.21/0.22 → 0.70/0.70 | 0.20/0.20 → 0.71/0.68 | 0.26/0.14 → 0.65/0.37 | 0.26/0.27 → 0.76/0.78 |
  | Phone sideways 844×390 (510×282) | 0.26/0.70 → 0.26/0.71 | 0.24/0.65 → 0.34/0.86 | 0.31/0.48 → 0.41/0.66 | 0.29/0.78 → 0.36/0.98 |

  The capacitor closed on the desktop is a little smaller (its label shows closed, so its columns
  are kept, now with exact perspective); the sideways phone's camera was already height-bound. The
  sideways capacitor's 0.98 apart is its shell still sliding out of the frame as it fades (outside
  its `bounds` by design).

- **Flex cables.** The painting is 1024 × 4 px (× 2 on Ultra), the same all along the cable, so
  nothing can read as grain: amber polyimide, 24 copper traces evenly pitched, all the same width,
  lighter than the film (copper seen through the cover layer), a clearer rim at each edge. A
  roughness and metalness map (`flex-surface`, a data texture, not sRGB) gives the film a satin
  sheen and the copper a slight metal one (a glossier film washed out face on under the studio's
  key light). Each flex has a stiffener at both ends: a 3.5 mm long, 0.2 mm thick polyimide plate
  under its back, laid with it as the parts move (`FlexBand.stiffeners`, no allocation), lit and
  picked with its cable. Paintings stay made once per window and freed with it.
- **Checks.** `npx tsc --noEmit`, eslint and prettier on the changed files: PASS. Unit tests in
  `core/studioFit.test.ts` (7), `studioView.test.ts` (+3: first framing on desktop and both
  phones, re-framing when placed late, a fitting model on a phone) and `cameraModel.test.ts` (its
  fit check now on five boxes incl. both phones, against the strip-or-column rule, each mesh's own
  box projected). `npx vitest run`: PASS, 492 files, 6619 tests. E2E: NOT RUN (the lead runs it).
- **Limitations.** On a phone the labels lie over the model's outer edges once it is apart. The
  fit still uses boxes, so a model with much empty room in its boxes (the camera's stand) is drawn
  at about 70 % of the free area rather than the 90 % its boxes fill.
- **Calorimeter supply moved (2026-12-12, `fix/n9-odesk-e2e`).** The heater supply's mount stood
  35 mm in front of the joulemeter. Its zero knob could be seen only along the gap between them,
  from the bench's south end, and that spot was the O-desk's old way in. The supply now stands on
  the bench beside the calorimeter's base, at `[0.325, -0.085, -0.065]`, in line with the
  joulemeter. The knob and the supply's knob and switch are all aimed at from the bench's work
  front (`SpecificHeatStation.test`: from the front's middle and 0.4 m to either side). The
  `specific-heat` spec zeroes the knob from there. The `teacher-demo` spec now waits for the
  teacher to stop before walking to him; it had failed this way before the O-desk too.

## The lights-on show at High too (2026-12-13, branch `feat/n11-glow`)

Owner's request: the lights-on show (glowing LED lines, scan, sparks, the ceiling tubes striking)
played only at Ultra. It should play at High too, looking the same, not a reduced version.

- **What High lacked.** Nothing the show draws on. High already has the room lights (the show
  dims and relights them), WebGL, ACES tone mapping and the same post chain as Ultra: half-float
  target, GTAO, `UnrealBloomPass` at `POST.bloom` (strength 0.35, radius 0.45, threshold 2),
  OutputPass and SMAA. The LED lines carry their halo in their own shader, and their brightest
  parts (`PEAK` 2.2, above the threshold) bloom in that pass. What Ultra adds over High (24 AO
  samples, a wider shadow blur, wear, the glass and particle effects pass, the grade, which is
  neutral in the labs) does not touch the show's draws. Only the gate was in the way:
  `WorldRenderer.showSupported()` checked `graphicsQuality === 'ultra'`, and the setting's switch
  was shown at Ultra only.
- **Change.** A preset flag, `QualityConfig.lightShow` (`quality.ts`: true at High and Ultra,
  false at Medium and Low), gates the show (`showSupported`) and the switch (`settings.ts`). The
  help text now says "High and Ultra" (English and Vietnamese). No pass, shader or timeline
  changed: High plays the same show as Ultra. Medium has no bloom pass, so it stays without the
  show. The cut conditions are unchanged: pause, hidden tab, a LAN peer in the room, the switch
  off, the door shut with the player outside, WebGPU, and any change of preset
  (`GraphicsQualityChanged` ends it, Ultra to High included).
- **Look, measured.** Dev server, headless Edge, ANGLE D3D11 on the RTX 5070 Laptop GPU,
  1920×1080. The show was held at the same moments (1.0 to 6.6 s) from the Physics Lab's spawn
  by its west door. Pixels of High against Ultra differing by more than 8 levels: 0.2 to 0.9 % of
  the frame during the show. The lit room alone differs by 2.1 % (AO, shadow blur, wear). The
  halos and bloom are the same in a 1:1 crop. A player's door also starts it at High: walking up
  to the darkroom's sliding door from the Physics Lab started the show beyond it (with
  `simlab.dev.lightShow` = `force`, as under automation it must be).
- **Frame time at High, measured** (same GPU and setup, vsync and the frame cap off, lit room and
  show run interleaved three times per session, GPU time from `EXT_disjoint_timer_query_webgl2`
  around each frame):

  | High, Physics Lab spawn   | Frame interval, median | GPU per frame, median |
  | ------------------------- | ---------------------- | --------------------- |
  | Session 1: lit / show run | 15.9 / 15.9 ms         | 12.5 / 11.5 ms        |
  | Session 2: lit / show run | 22.2 / 22.5 ms         | 15.5 / 14.9 ms        |

  The show's own four draws, held at 1.8, 2.6 and 4.6 s and switched on and off every 1.2 s:
  GPU 16.1/16.8, 12.2/12.6 and 6.4/6.6 ms (drawn/hidden). So there is no cost above this
  machine's noise. At Ultra, the same way: lit 16.1 ms GPU, show run 17.0 ms.

- **Checks.** `npx tsc --noEmit`: PASS. eslint and prettier on the changed files: PASS. Unit
  tests: `lightShow.test.ts` 8 (each case at High and Ultra, any change of preset cuts it, none at
  Medium or Low; 4 of them fail without the change), `lightShowTimeline.test.ts` 11,
  `quality.test.ts` 41, 2 of them new (the presets with the show; each has the room lights and
  the bloom pass, and `PEAK` is above the bloom threshold). Full suite,
  `npx vitest run --maxWorkers=3 --testTimeout=30000`: PASS, 493 files, 6651 tests. E2E: NOT RUN.
- **Limitations.** The machine was shared (Wallpaper Engine on the GPU, other work), and the
  GPU's clocks moved: the same view measured 6 to 17 ms of GPU time in different windows. Only
  interleaved comparisons are given, never one number against another session's. Not measured on
  a weaker High-class GPU. At High, a lab scene now also compiles the show's darkened material
  copies in idle time as it comes in (`prepareShow`), as at Ultra.
