# L10C cross-review repairs

- **Goal:** Fix the 15 listed dump-bed and bag-slide review findings with regression coverage.
- **Date:** 2026-12-21 (Asia/Saigon)
- **Status:** PASS
- **Branch / base:** `feat/454-l10c-friction` / `origin/main`

## Findings

1. **PASS** Replay starts from the engine input position and matches engine samples through and after the tail event.
2. **PASS** Replay retains the tail-edge velocity; the solution says the crate leaves at that speed and the run ends at the edge.
3. **PASS** A learner changing kinetic friction leaves static friction unchanged; problem-supplied paired coefficients still pair.
4. **PASS** The exact critical angle is static; solve, engine and replay share the same slide rule.
5. **PASS** Dump-bed engine end time is the closed-form edge time plus a margin.
6. **PASS** Bag-slide engine length extends beyond the closed-form stopping distance; the old 100 m cutoff is removed.
7. **PASS** The engine and replay stop at the closed-form stop time with zero speed, friction and acceleration.
8. **PASS** Dump-bed geometry consumes radians once; the remaining conversions are degree display/default/threshold conversions, not parameter re-conversions.
9. **PASS** Both static-friction checks use independent force-balance expressions.
10. **PASS** The 22.5 degree entry does not satisfy the first-whole-degree challenge.
11. **PASS** Regression tests check one-unit 3D and 2D start/target labels.
12. **PASS** The true-size 0.22 m bag measures at least 40 px at 808x385 while start, target and stop remain in view.
13. **NOT A FAULT** The picture glides clear of the explanation card on purpose (it would hide where the bag stopped). A first fix that froze the camera was taken back; `Bio3DCanvas` keeps the glide of `main` and only learns `fitEye` / `fitMargin`.
14. **PASS** The tipper uses shared 2D/3D layout constants, connected rails/axles/cab/bed/cylinder, ground-contact wheels and tested label clearance.
15. **PASS** The 2D bag draw tests the court span, start/target lines and target box at L; dump-bed drawing uses the shared truck layout.

## Files changed

- `src/app/i18n/locales/en.ts`, `src/app/i18n/locales/vi.ts`
- `src/biology/view3d/Bio3DCanvas.tsx`, `src/biology/view3d/prefs.ts`, `src/biology/view3d/kit.ts`
- `src/physics/incline/bagSlide/draw.ts`, `src/physics/incline/bagSlide/scenes.test.ts`, `src/physics/incline/bagSlide/scenes.ts`, `src/physics/incline/bagSlide/variants.ts`
- `src/physics/incline/dumpBed/draw.ts`, `src/physics/incline/dumpBed/scenes.test.ts`, `src/physics/incline/dumpBed/scenes.ts`, `src/physics/incline/dumpBed/variants.ts`
- `src/physics/incline/engine.ts`
- `src/physics/view3d/Dynamics3DView.tsx`, `src/physics/view3d/dynamics.test.ts`, `src/physics/view3d/inclinePlaceScene.ts`, `src/physics/view3d/placeTesting.ts`
- `src/ui/three/frame.ts`
- This work-log entry.

## Verification

- Pre-edit baseline: `npx.cmd vitest run src/physics/registry.test.ts` - PASS (1 file, 8 tests).
- `npm.cmd run typecheck` - PASS.
- `npx.cmd eslint` on all changed code files - PASS.
- `npx.cmd prettier --check` on all changed files - PASS.
- Requested Vitest scope (`src/physics/incline src/physics/view3d src/app/sim src/workers src/learn src/physics/registry.test.ts tests/app-guide.test.ts src/app/catalog.test.ts`) - PASS (42 files, 393 tests).
- `git diff --check` - PASS.
- No E2E run, package install, network operation, or Git mutation was performed. `src/ai/numbers.ts` and `src/physics/tolerance.ts` were not changed.

## Notes

- PowerShell does not expose `rg`; reads used PowerShell built-ins and `git grep`.
- Git printed a permission warning for the user's global ignore file; worktree status remained readable.
- Vitest emitted existing jsdom canvas and React `act()` warnings; all requested tests passed.

## After looking at pictures (Claude)

- The truck: dark chassis, tank, mudguards, a cab with a leaning windscreen, side windows, mirrors and grille; headboard.
- Force names stand at their arrows and θ in its angle; friction is drawn from the upper edge of the crate's base.
- The mark of the stopping point shows only once the bag has stopped (before, it gave the answer away), in 2D and 3D.
- Both simulations were missing from `OPT_IN_3D`: they opened in 3D and did not remember the choice. `registry.test.ts` now checks every scene with a 3D view.
- E2E `mechanics-phys3d` "the Newton simulations open…" (five simulations): PASS, 1.2 min.
