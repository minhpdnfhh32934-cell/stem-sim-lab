# PR 456 — Place captions and projectile follow camera

- **Goal:** Reduce caption coverage in the four place-based views and add a close camera that follows the projectile engine's ball during playback.
- **Date/time:** 2026-12-19 15:53 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / `0e48033d`

## Acceptance criteria

- Only `freeFall`, `fluidFall`, `gravityTiming` and `reactionRuler` use a short, collapsed-by-default caption. The short line names illustrative objects and says the background is a real photo; the full caption expands with an i18n button of at least 40 px and remains available to screen readers while collapsed.
- Other lessons and the other projectile views keep their existing captions. The four new short captions and control labels are in `vi.ts` and `en.ts`; the wording is recorded alongside PLACE in `docs/DATA_REVIEW.md` with `review_status: "pending"`.
- The projectile view follows the engine ball during eligible playback, using only `sim.renderState`. Overview is used at paused `t = 0`, with reduced motion, on Low tier, or when selected; overview remains one click away. Frame updates allocate no new camera vectors or pose arrays.
- Tests verify camera mode choice, that the follow target reads the engine's ball coordinates, and caption expand/collapse/accessibility.
- Required verification: `npx.cmd vitest run src/physics src/ui/three src/biology/view3d src/app`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`. E2E is not run per the task constraints.

## Commands run

- `npx.cmd vitest run src/physics/registry.test.ts --reporter=dot` before edits: PASS, 1 file and 7 tests.
- `npx.cmd vitest run src/physics src/ui/three src/biology/view3d src/app`: PASS, 181 files passed and 2 skipped; 1,390 tests passed and 3 skipped.
- `npm.cmd run lint`: PASS after changing two event-handler callbacks to block bodies.
- `npm.cmd run typecheck`: PASS after replacing indexed tuple writes with explicit coordinates.
- `npm.cmd run format:check`: PASS after formatting the three files Prettier initially flagged.
- `git diff --check`: PASS.

## Evidence and limits

- Camera unit tests cover automatic follow, paused-at-zero/reduced-motion/Low/selected overview, and copying the engine ball from `renderState` into the reusable target. The host test verifies close tracking keeps its offset as the engine target moves.
- Caption test verifies collapsed state, full text available to screen readers, expansion, and the large target class. Only the requested four lesson ids pass a summary.
- E2E and browser screenshots were not run in this pass.

# PR 456 follow-up — camera scope and truthful captions

- **Goal:** Address the review findings on follow-camera scope and paused resizing, reduced motion, current-state captions, and narrow caption visibility.
- **Date/time:** 2026-12-19 19:43 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / current PR head

## Acceptance criteria

- Only `freeFall` can follow; changing the resolved motion preference while paused returns it to overview.
- Follow drawing sizes refresh on orbit and zoom while paused, without waking the simulation or losing render-on-demand sleep.
- Short and full captions name only objects currently drawn; Vietnamese and English strings remain aligned, and DATA_REVIEW stays pending with the follow-size limit recorded.
- The short place caption wraps without truncation and keeps a token-sized control target.
- Follow toggle has a fixed accessible name and pressed state; the E2E helper checks label boxes against the view box.
- Verification: requested Vitest folders, lint, typecheck, format check; E2E remains unrun.

## Files

- `src/physics/projectile/{Throw3DView.tsx,camera.ts,throw3d.test.ts}` and `src/physics/view3d/placeCaptions{.ts,.test.ts}`.
- `src/physics/fluid/FluidFall3DView.tsx`, `src/biology/{bio.css,view3d/Bio3DCanvas.tsx,Bio3DCanvas.test.tsx,Bio3DView.test.tsx}`, `src/ui/three/useThreeHost.ts`.
- `src/app/i18n/locales/{vi.ts,en.ts}`, `tests/e2e/mechanics-phys3d.spec.ts`, `docs/DATA_REVIEW.md`.

## Key decisions

- Restrict follow mode and its toggle to `freeFall`; use `useResolvedMotion()` so paused setting changes recalculate camera mode.
- OrbitControls changes refresh the follow drawing before the host's requested frame. No simulation wake is issued.
- Caption tokens drive both full and short content. Fluid tubes/pump/vacuum and enlarged balls appear only for matching scene states; the projectile tower appears only for `h₀ > 0`.
- Compact captions wrap with a token-sized control; the data review clarifies the follow camera's radius cap and remains pending.

## Commands run

- Pre-edit gate `npx.cmd vitest run src/physics/projectile/throw3d.test.ts`: PASS, 1 file and 12 tests.
- Focused final Vitest files: PASS, 4 files and 33 tests.
- Requested Vitest scope `src/physics src/ui/three src/biology/view3d src/app`: PASS, 184 files and 1,548 tests; 2 files and 3 tests skipped by the suite.
- `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`, `git diff --check`: PASS after fixes.
- Initial lint/type/format runs caught token typing, callback style and formatting issues; all were corrected before the passing reruns.
- E2E was not run per instruction; its label-box assertion was updated.

## Next steps and limits

- E2E and browser screenshots remain for the lead agent's requested pre-merge pass.

# PR 456 — Follow-window drawing and caption pill

- **Goal:** Make the projectile's ball, vectors and trajectory dots fit the follow camera's view, and constrain the place caption to a small bottom-left pill without changing computed values or overview rendering.
- **Date/time:** 2026-12-19 16:33 (+0700)
- **Status:** FAIL
- **Branch / base:** `feat/454-free-fall-places` / `c4fb6587`

## Acceptance criteria

- Follow-mode ball, arrows and dots use the follow camera window: the ball stays modest and does not exceed its overview illustrative radius; vector lengths share one drawing factor and fit within about one-third of the view height; shafts are slim; dots are only a few pixels. Overview sizes and all model values/paths remain unchanged.
- The velocity/acceleration ratio remains the model's vector-scale ratio, and no user-facing scale statement becomes inaccurate.
- The collapsed place caption is bottom-left, one line, at most 44 px high including its ≥ 40 px button, and only expands over the view while open. Test the DOM class/structure and size-mode behavior.
- Run the requested Vitest folders, lint, typecheck and format checks; do not run E2E.

## Files

- `src/physics/projectile/scene3d.ts`, `src/physics/view3d/arrow.ts`, `src/biology/view3d/{kit.ts,Bio3DCanvas.tsx,Bio3DView.tsx,Bio3DView.test.tsx,bio.css}`, `src/physics/projectile/throw3d.test.ts`.
- This work-log record.

## Key decisions

- Follow sizing uses the camera's current distance, FOV and visible view-offset height; overview drawing retains the original geometry. Current velocity and acceleration receive the same follow-mode length factor, so their visual ratio remains the model's ratio.
- The Science Card reports computed physics values and has no rendering-scale statement to change. No computed values, trajectories or i18n text changed.

## Commands run

- `npx.cmd vitest run src/physics/registry.test.ts`: PASS, 1 file and 7 tests before edits.
- `npx.cmd vitest run src/physics/projectile/throw3d.test.ts src/biology/view3d/Bio3DView.test.tsx`: PASS, 2 files and 13 tests.
- `npx.cmd vitest run src/physics src/ui/three src/biology/view3d src/app`: FAIL, 180 files passed and 2 skipped; 1,390 tests passed, 3 skipped; `src/app/project/snapshot.test.ts` timed out at 15 s during the 416.23 s run.
- `npx.cmd vitest run src/app/project/snapshot.test.ts`: PASS, 1 file and 7 tests with no code change after the suite timeout.
- `npm.cmd run lint`: PASS.
- `npm.cmd run typecheck`: PASS.
- `npm.cmd run format:check`: first reported the two changed TypeScript files; after formatting them, PASS.
- `git diff --check`: PASS.

## Next steps and limits

- Requested implementation and checks are complete. The one full-suite timeout did not reproduce in isolation; rerun the full suite under lower machine load if a fully green aggregate result is needed. E2E and browser screenshots were not run per task constraints.

# PR 456 follow-up — captions share draw state

- **Goal:** Fix the remaining caption mismatches and make the reduced-motion regression test exercise the production view.
- **Date/time:** 2026-12-19 20:07 (+0700)
- **Completed:** 2026-12-19 20:53 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / current PR head

## Acceptance criteria

- Enlargement wording is present exactly when the radius the current camera mode applies exceeds the true radius, including follow mode.
- The acceleration-arrow caption follows the arrow's actual visibility; upward plain-stage throws identify dots on both the way up and down.
- The tube caption uses singular or plural from the number of tubes the scene draws, with matching Vietnamese and English strings.
- A reduced-motion regression test renders `Throw3DView` and changes `prefers-reduced-motion` through the app's system-preference resolution; it fails if the production view does not react.
- Unit tests assert the drawn geometry/visibility and the caption state against shared drawing inputs. Required checks: requested Vitest folders, lint, typecheck and format check; no E2E.

## Commands run

- `npx.cmd vitest run src/physics/projectile/throw3d.test.ts --reporter=dot` before edits: PASS, 1 file and 14 tests.
- Focused changed tests: PASS, 5 files and 31 tests.
- `npx.cmd vitest run src/physics src/biology/view3d src/app --reporter=dot`: PASS, 166 files and 1,375 tests; 1 file and 2 tests skipped by the suite.
- `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`, `git diff --check`: PASS.
- E2E: SKIPPED per task instruction.

## Errors and fixes

- The first concurrent aggregate run timed out `snapshot.test.ts` and found that jsdom lacked `window.matchMedia` in the new system-preference test. The fixture now installs and restores the media query; the final aggregate run was isolated and passed, including the snapshot test.

## Next steps and limits

- Implementation and requested checks are complete. E2E remains for the lead agent's pre-merge pass.

# PR 456 follow-up — caption after hold, release and reset

- **Goal:** Keep the acceleration-arrow caption synchronized with the arrow after holding, releasing, resetting and holding again.
- **Date/time:** 2026-12-19 21:12 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / current PR head

## Acceptance criteria

- Regression test runs the hold → release → reset → hold-again sequence and verifies the caption omits the acceleration arrow when the real scene hides it.
- A rebuilt scene reports its initial drawing state so a prior state with the same `buildKey` cannot remain active.
- No drawing or computed physics value changes.
- Required verification: `npx.cmd vitest run src/physics/projectile src/physics/view3d`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`; no E2E.

## Key decisions

- The first held scene and the later held scene share a `buildKey`. The scene builder's reported-state
  baseline matched the later scene's hidden arrow, so it sent no update and the view reused the first
  hold's visible-arrow state. Every built scene now reports its initial drawing state.
- The fix changes only drawing-state reporting; scene geometry and computed physics values are
  unchanged.

## Commands run

- `npx.cmd vitest run src/physics/projectile/Throw3DView.test.tsx` before edits: PASS, 1 file and 1
  test.
- Regression test before the source fix: FAIL at the final hold because the caption included the
  acceleration arrow while the built scene hid it; after the fix it passes.
- `npx.cmd vitest run src/physics/projectile src/physics/view3d`: PASS, 7 files and 54 tests.
- `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`, `git diff --check`: PASS.
- E2E: SKIPPED per task instruction.

## Next steps and limits

- Implementation and required checks are complete. E2E remains for the lead agent's pre-merge pass.
