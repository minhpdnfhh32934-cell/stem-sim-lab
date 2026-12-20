# L10A-less-text — Shorter 3D captions and delayed explanations

- **Goal:** Reduce text over physics illustrations, correct projectile framing and table-edge ruler
  alignment, and show a delayed explanation card after finite physics runs.
- **Date/time:** 2026-12-20 16:22 +07:00
- **Status:** PASS
- **Branch / base:** `feat/454-l10a-less-text` / basketball branch

## Files

- `src/app/sim/SceneExplanation.tsx`, `SceneExplanation.test.tsx`, `SceneStage.tsx`,
  `SolutionPanel.tsx`, and `sim.css` — delayed explanation card, lifecycle, shared solution-step
  renderer, and layout/motion.
- `src/app/i18n/locales/vi.ts` and `en.ts` — matching explanation strings.
- `src/physics/view3d/CaptionSummary.tsx`, `captionFormat.ts`, and `captionFormat.test.ts`; all
  physics 3D view files that pass captions to `Bio3DView` — concise summaries and rounded factors.
- `src/physics/projectile/Throw3DView.tsx`, its tests, `projectile3d.ts`, `scene3d.ts`, and the
  table-edge/fluid/timing view and test files — camera, ruler, dot, caption, and chip changes.
- `src/biology/view3d/Bio3DCanvas.tsx`, `kit.ts`, and `src/ui/three/labelDeclutter.ts` plus its
  tests — label priorities and overlap handling.
- This work-log record.

## Key decisions

- The card waits for the finite-run `finished` state, reads active parameters and `scene.solve()`
  output, and reuses `SolutionSteps` for the first solution steps.
- Projectile framing and table-edge projection checks use the shared production projection and
  inset helpers. Label overlaps hide the lower-priority label; distance marks are capped at three.
- No E2E run, package install, or protected basketball answer/physics file edit.

## Commands run (real results, summary lines only)

- `npx.cmd vitest run src/physics/registry.test.ts` — PASS, 1 file / 8 tests (pre-edit baseline).
- `npx.cmd vitest run src/physics src/app src/biology/view3d src/learn` — first run FAIL: one
  15-second timeout in `src/app/project/snapshot.test.ts`; rerun PASS: 181 files passed, 1
  skipped; 1,503 tests passed, 2 skipped.
- `npx.cmd vitest run src/app/project/snapshot.test.ts` — PASS, 1 file / 8 tests after the broad
  run timeout.
- `npx.cmd vitest run src/app/sim/SceneExplanation.test.tsx` — PASS, 1 file / 7 tests.
- Focused caption, label, projectile, fluid, timing, and explanation Vitest run — PASS, 7 files /
  66 tests.
- `npx.cmd eslint src/app/sim/SceneExplanation.test.tsx` — PASS.
- `npm.cmd run lint` — PASS.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd run format:check` — PASS before this final work-log update; the updated record will
  receive a focused Prettier check.
- E2E — SKIPPED per user instruction; Claude owns the E2E suite.

## Tests

- Captions have summaries and rounded enlargement factors; the redundant current-time chips are
  absent; label priority and distance-mark limits are covered.
- The oblique projectile frame and table-edge ruler/landing alignment are checked through shared
  production projection helpers.
- Explanation timing, solve-derived values, reset/parameter/scene changes, dismissal, reduced
  motion, intervention wording, and endless-scene behavior are covered.
- Broad requested suites pass on rerun. The isolated snapshot test also passes; its first broad-run
  timeout occurred while lint ran concurrently.

## Errors and fixes

- The first broad suite run timed out in the module-topic snapshot test. That test passed alone, and
  the broad suite passed when rerun without concurrent lint.
- Full lint first found `require-await` errors in async test callbacks. The callbacks now await the
  state updates inside `act`; focused ESLint and full lint both pass.
- PowerShell blocks `.ps1` shims, so all npm/npx commands used `.cmd` as requested. Git also emitted
  a global-ignore permission warning; it did not prevent any check from running.

## Evidence

- Scene explanations are populated from the open scene and live simulation store; tests compare the
  displayed answers with that scene's `solve()` result.
- The production projection tests assert projectile coverage/ball size and that the marble landing
  projects onto the ruler segment.

## Next steps and limits

- Requested implementation and checks are complete. E2E remains skipped by instruction.

## Follow-up: measured card placement and oblique field view

- **Status:** IN_PROGRESS
- **Acceptance:** the result card begins after measured stage/3D top controls and stays above the measured caption with its height bounded by the remaining stage area; row values stay on one line with default badges below; caption summary capitalizes the text after the middle dot in both locales; the oblique path and landing render over the field photo's open-grass sector in the side view; the 0 m tick and L label keep value-label priority.
- **Pre-edit gate:** `npx.cmd vitest run src/app/sim/SceneExplanation.test.tsx` — PASS, 1 file / 7 tests.
- **Checks:** run the requested sim/physics/biology/three Vitest suite, lint, typecheck, and format check after edits. E2E remains skipped per instruction.

## Follow-up: compact results and stage-aware explanation insets

- **Date/time:** 2026-12-20 21:56:45 +07:00
- **Status:** PASS
- **Acceptance:** the card orders results, steps, then compact parameters; shows no more than three one-line answers; marks default parameters with visible text; remains hidden and out of the inset calculation until shown; measures right and bottom insets; uses a bottom sheet capped at 45% of a compact stage; and animates the card and answer rows unless reduced motion is selected.
- **Files:** `src/app/sim/SceneExplanation.tsx`, `SceneExplanation.test.tsx`, `sim.css`, `src/app/i18n/locales/vi.ts`, `en.ts`, `src/biology/view3d/Bio3DCanvas.tsx`, and `src/ui/three/insets.test.ts`.

### Commands

- `npx.cmd vitest run src/app/sim/SceneExplanation.test.tsx` — PASS, 1 file / 13 tests.
- `npx.cmd vitest run src/ui/three/insets.test.ts` — PASS, 1 file / 2 tests.
- `npx.cmd vitest run src/app/sim src/biology/view3d src/ui/three --maxWorkers=4` — PASS, 55 files / 442 tests passed, 1 skipped.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd run lint` — PASS.
- `npx.cmd prettier --check` on the changed source, test, locale, CSS, and this work-log file — PASS.
- E2E — SKIPPED per instruction.

### Evidence and limits

- Tests check section order, the three-answer cap, all/some/no default markers, the hidden-to-visible inset flag, compact height, and measured right/bottom safe areas.
- 3D inset changes reuse `frame(h, null, insetsChanged)`, retaining the learner's current view direction and using the kit's animated `place` tween (instant with reduced motion).
- `StageCanvas`'s 2D `Camera.fit()` has no inset support, so the 2D fit remains unchanged.
- The first full suite run exposed a declaration-order error in the explanation component; moving the solve memo before the layout effect fixed it. A single `LessonSims` failure in that run passed when isolated and the final full requested suite passed.

## Follow-up by Claude (checked on screenshots, RTX, High, 1366×768)

- Ném xiên is thrown toward the open side of the photo (156°, chosen among 15 directions).
- The card shows only steps with a formula (4 at most), solves only while it shows, and keeps the
  steps of a typed-in problem behind the button (hints first).
- The 2D picture is fitted clear of the card too, unless the learner moved the view.
- Shot put: three marks spread over the throw (5, 10, 15 m); marble, 2D: ruler numbers no longer
  overlap.
