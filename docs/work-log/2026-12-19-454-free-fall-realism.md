# PR 456 — Free-fall lesson realism

- **Goal:** Improve framing, reduce always-on 3D overlay coverage, and make apparatus materials and hands more realistic in the four place-based simulations without changing engine results.
- **Date/time:** 2026-12-19 15:31 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / `origin/feat/454-free-fall-places`

## Acceptance criteria

- At 1366×768, each initial simulation frame shows its moving body and measuring apparatus at least one-third of view height, with ground and place visible; verify via the shared framing helpers and preserve overview/camera choices and inset clearance.
- Always-on labels/chips cover no more than about 15% of the view area; retain lesson readouts and Science Card/HUD text, using label decluttering and no i18n key changes unless required.
- Tower/gate props use physically based materials; wood uses the existing texture. Medium/High sun shadows are enabled while software WebGL accent rules stay unchanged. Hands are opaque skin, terminate cleanly at sleeve/forearm, and retain post-processing shadows.
- Scene tests cover framing, overlay area, materials and shadows; existing draw-call/budget tests continue to pass. No computed values, trajectories, timings or bounce behavior change.
- Required verification: `npx.cmd vitest run src/physics src/ui/three src/biology/view3d`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run format:check`. Optional screenshots go to `.agent-logs/real1/` only if the requested local Playwright setup is available.

## Files

- Scenes and view wrappers: `src/physics/{projectile,fluid,timing}/`.
- Shared place props, tower, tests and test-only framing/overlay metrics: `src/physics/view3d/`.
- Updated scene assertions in the projectile, fluid, timing and place tests.

## Commands run (real results, summary lines only)

- `npx.cmd vitest run src/physics/projectile/throw3d.test.ts` before edits: 1 file, 10 tests passed.
- `npx.cmd vitest run src/physics src/ui/three src/biology/view3d`: 100 files passed, 2 skipped; 822 tests passed, 3 skipped.
- `npm.cmd run lint`: PASS.
- `npm.cmd run typecheck`: PASS.
- `npm.cmd run format:check`: PASS.
- `git diff --check`: PASS.

## Tests

- Scene tests assert frame fit, subject height share >= 1/3, overlay area <= 15%, PBR material values, opaque hands, and shadow flags. Existing motion and draw-call/budget tests pass in the full Vitest run.

## Errors and fixes

- The first full Vitest run overlapped three repository checks and hit worker-start/test timeouts; the isolated full rerun passed.
- Lint identified a redundant nullish fallback in the test metric helper; removed it and reran lint successfully.
- Screenshot capture was unavailable: `npx.cmd tsx` could not fetch from the npm registry (EACCES), and the installed Chromium process failed to spawn (EPERM) with the requested D3D11 flags. The Vite server was stopped; no screenshots were saved.

## Evidence

- At 1366x768, projected subject height / estimated label-and-chip area: freeFall 75.94% / 1.37%; gravityTiming 76.11% / 1.13%; fluidFall 76.52% / 1.42%; reactionRuler 76.26% / 0.97%.
- Framing uses `fitStanding`, `viewWindow` and `pointsInView` with the view insets. Overlay area unions projected 3D label boxes and conservative text-size estimates for the listed chips.
- No engine-computed number, trajectory, timing, motion rule, i18n key, or DATA_REVIEW entry changed.

## Next steps and limits

- Browser screenshots remain unverified because the local capture toolchain could not launch; scene framing and overlay coverage are verified by deterministic camera/text-box tests.
