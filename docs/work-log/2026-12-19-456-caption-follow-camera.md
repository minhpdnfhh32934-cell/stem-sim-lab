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
