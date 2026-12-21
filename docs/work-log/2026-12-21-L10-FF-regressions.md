# L10-FF — Projectile lesson regression fixes

- **Goal:** Fix the reviewed fallMarker, scrub-resume, event-reading, accessible-label, and twinDrop layout regressions.
- **Date/time:** 2026-12-21 05:12:26 UTC
- **Status:** PASS
- **Branch / base:** `feat/454-l10-ff` / working tree from `main`

## Acceptance

- Restored `src/physics/projectile/engine.ts` byte-for-byte to its parent commit. fallMarker retains impact velocity and gravity after landing; finished runs have an exact Science Card across the slider range and the landed object panel names its impact speed.
- Only `s === 0` and `s === H` are endpoints. All requested interior markers keep nonzero intervals. DOPRI5 checks both distance-fallen events without a terminal ground event, then checks the lower interval in a local time origin so sub-ULP absolute event-time subtraction does not turn it into zero. All requested `s × g` cases pass `compareCheck`; `CHECK_TOL` is unchanged.
- Untouched scenes with `exactState` resume at the scrubbed time on Play and Step. Other scenes keep the recorded-history fallback. Existing runtime and Newton regressions pass.
- Recorded fallMarker finishes count as landed across a 13-point slider sweep plus the default g; fallMarker and twinDrop event readings use state flags or a relative margin.
- twinDrop 3D labels retain displayed precision. Both views space pads by pad width, and the 2D pad stroke is drawn behind landed spheres.

## Files

- `src/app/sim/runtime.ts`, `src/app/sim/runtime.test.ts`
- `src/physics/projectile/engine.ts`
- `src/physics/projectile/fallMarker/model.ts`, `scenes.ts`, `scene3d.ts`, `fallMarker.test.ts`, `scene3d.test.ts`
- `src/physics/projectile/twinDrop/View3D.tsx`, `draw.ts`, `scene3d.ts`, `scenes.ts`, `variants.ts`, `presentation.ts`, `presentation.test.ts`, `draw.test.ts`, `scene3d.test.ts`
- `src/physics/thirdlaw/engine.ts`
- This work-log record

## Key decisions

- Use a stable equivalent of `T - t₁` for the analytic lower interval.
- Keep the prescribed two non-terminal distance-fallen events and run a local-origin DOPRI5 lower-interval check, preserving a positive check for very short intervals.
- Give the Newton exact-time engine a fractional base time on seek so its existing spring-launcher replay resumes at the scrubbed instant.
- Keep visible and accessible twinDrop heights on the same `fmtQty` path.

## Commands run

- `npx.cmd vitest run src/physics/projectile/fallMarker/fallMarker.test.ts` — PASS, preflight 1 file / 7 tests.
- Focused projectile/runtime regressions — PASS, 7 files / 57 tests.
- `npx.cmd vitest run src/physics/projectile/fallMarker/fallMarker.test.ts` after the local DOPRI refinement — PASS, 1 file / 8 tests.
- `npm.cmd run typecheck` — PASS.
- `npx.cmd eslint` on all 18 changed TypeScript files — PASS.
- `npx.cmd prettier --check` on all 19 changed files — PASS.
- Requested broad Vitest set (`src/physics/projectile src/app/sim src/workers src/learn src/physics/registry.test.ts src/physics/incline src/physics/thirdlaw tests/app-guide.test.ts`) — PASS, 48 files / 462 tests.
- `git diff --check` — PASS.
- `git diff HEAD~1 -- src/physics/projectile/engine.ts` — empty; engine matches the parent commit.
- E2E — SKIPPED as instructed.

## Errors and fixes

- Early endpoint checks exposed cancellation and absolute-time resolution loss near the ground. The analytic expression and DOPRI check now resolve the lower interval from the marker with a local time origin; the regression asserts every interior DOPRI interval is positive and checks all answer/check pairs with `compareCheck`.
- The Newton spring-launcher runtime test exposed whole-step rounding in `ThirdLawEngine.writeState`; its seek now preserves fractional time. Existing Newton runtime tests pass.
- The old fallMarker runtime assertion expected zero impact velocity; it now checks the required impact velocity and acceleration. Newton test expectations were left unchanged.

## Next steps and limits

- No scoped implementation or verification work remains. E2E was not run, per instruction.

## Lead boundary and numeric/view regressions

- **Goal:** Restore the shared runtime and Newton engine to `origin/main`, remove scrub-resume expectations while retaining exact-state coverage, and fix the three requested fallMarker/twinDrop regressions.
- **Date/time:** 2026-12-21 (Asia/Saigon)
- **Status:** PASS
- **Branch / base:** `feat/454-l10-ff` / `origin/main`

### Acceptance

- `runtime.ts` and `thirdlaw/engine.ts` match `origin/main`; runtime tests from `origin/main` remain unchanged, with only scrub-resume expectations removed or rewritten and exact-state coverage retained.
- `projectile/engine.ts` has no diff from `origin/main`.
- fallMarker uses the factored equal-time difference, returns exactly zero for `s = H/4` over all 2401 gravity slider values, and the equal-time challenge reads zero.
- Science Card confidence applies `compareCheck` to each answer and stays exact near both marker endpoints across samples spanning the gravity slider.
- fallMarker and twinDrop 3D event readings clear immediately at time zero even if their read state is stale and landed.
- Requested typecheck, changed-file lint/format checks, and broad Vitest set pass. E2E remains unrun as instructed.

### Commands run

- `npx.cmd vitest run src/physics/projectile/fallMarker/fallMarker.test.ts` — PASS, 1 file / 8 tests (permission preflight).
- Regression tests before the fixes — expected failures for the nonzero equal-time gap, approximate card confidence, and stale reset readings.
- Focused fallMarker, 3D reading, and runtime tests after the fixes — PASS, 4 files / 49 tests.
- `npm.cmd run typecheck` — PASS.
- `npx.cmd eslint` on changed TypeScript files — PASS.
- `npx.cmd prettier --check` on all 44 files changed from `origin/main` — PASS.
- Requested broad Vitest set — PASS, 48 files / 464 tests.
- `git diff --check` — PASS.
- `git diff origin/main -- src/app/sim/runtime.ts src/physics/thirdlaw/engine.ts src/physics/projectile/engine.ts` — empty.
- E2E — SKIPPED as instructed.

### Next steps and limits

- No scoped implementation or verification work remains.
- No E2E, package install, commit, push, or branch operation.
