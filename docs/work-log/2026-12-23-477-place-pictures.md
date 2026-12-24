# #477 phase 0 - Physics 3D picture corrections

- **Goal:** Correct place-scene materials, contact shadows and force arrows; audit neighboring 3D arrows against their 2D drawings.
- **Date/time:** 2026-12-23 06:25 UTC
- **Status:** DONE
- **Branch / base:** `fix/477-place-pictures`

## Acceptance

- Basketball shots use the ball token and rough, non-metallic material with instanced seams; the shot put remains metal. Other projectile and drop bodies are checked against their lesson names.
- A shared batched contact-shadow helper follows moving bodies without per-frame allocations, fades and widens with height, removes the projectile's hard disc, and keeps tested place views within `PLACE_BUDGET`.
- Cart 2D and 3D drawings show applicable arrows, locale symbols, matching colours and zero-force visibility. 3D arrow values are checked against engine states at start, middle and end, including slider extremes; labels clear the cart and one another.
- Other `dynamicsScene.ts` and `fluid/scene3d.ts` arrows match their 2D counterparts, or remaining discrepancies are reported.
- Requested targeted Vitest, typecheck, ESLint and Prettier checks pass.

## Files

- Projectile, fluid, dynamics, timing and place-view sources and tests.
- `docs/work-log/2026-12-23-477-place-pictures.md`.

## Key decisions

- Cart 2D initially showed `v` for coasting and `F` plus `v` for cargo towing, but no `P` or `N`. Add contact forces to both drawings for parity; both course engines have zero friction.
- The fluid 3D upthrust visibility threshold was stricter than the 2D threshold. Align it to the existing 2D rule.
- Keep place lighting data unchanged; the court's `shade: 1.0` is pinned by `place.test.ts` and the place review record.
- Reuse the existing contact-shadow texture and basketball seam geometry. Height shadow values affect only the illustration.

## Commands run

- `npx.cmd vitest run src/physics/view3d/place.test.ts` - PASS, 1 file and 35 tests (preflight before edits).
- `npx.cmd vitest run src/physics/projectile src/physics/fluid src/physics/view3d src/physics/timing --maxWorkers=3 --testTimeout=60000` - PASS, 31 files and 276 tests.
- `npm.cmd run typecheck` - PASS.
- `npx.cmd eslint` on all changed TypeScript source and test files - PASS.
- `npx.cmd prettier --check` on all changed source, test and work-log files - PASS.

## Tests and initial failures

- The material regression test first reported the basketball's old roughness as `0.22` instead of the required `0.75`. It now checks the ball token, rough non-metallic material and seams, and the other supported projectile body materials.
- The contact-shadow test first failed to resolve the not-yet-added `placeShadows` module. With the helper present, it checks height opacity, spread, fade-out and stable preallocated instance data; scene tests check integration and budgets.
- The cart 3D regression test first failed on the missing `cart-pull-arrow` at the opening state. It now checks values, symbols, colours, labels and slider extremes at start, middle and end. The 2D parity test first found the old drawings lacked `P` and `N`.
- The fluid regression test first found 3D upthrust hidden when the 2D rule displayed it; it now pins the shared visibility threshold.
- Final affected-folder run: 31 files, 276 tests passed.

## Errors and fixes

- Typecheck caught readonly basketball seam positions passed to a mutable tuple API; the helper now accepts readonly coordinate tuples.
- ESLint caught optional access to guaranteed test attributes and untyped `userData` propagation. Tests access guaranteed scene attributes directly, and the shadow batch uses the explicit `LAYER.FX` token.
- Prettier formatted 16 changed source and test files; the final format check passed.

## Evidence and audit

- The worktree is on `fix/477-place-pictures`; no branch or history operations were run.
- `buildThrowScene` supports the table-tennis sphere, parcel, marble, shot-put sphere and basketball. The old place branch made basketball shots steel. The parcel is carton, the marble is translucent, and the shot remains steel after the fix. Bowling ball, stone and ruler are not body types or callers of this function; the ruler belongs to the timing scene.
- `places.json` keeps the court at `shade: 1.0`, consistent with `PLACE-COURT` and the existing test. Its moving-object contact shadows are a separate batched mesh using the existing kit contact-shadow texture.
- Cart arrows use engine state and match the 2D symbols and colours. The cart friction coefficient is zero in both lessons, so no friction arrow appears in their current runs.
- Spring-launcher, dump-bed and bag-slide arrows agree with their 2D symbols, colours and zero-force visibility. Fluid upthrust threshold was the one-line mismatch and now follows the 2D threshold.
- Shadow updates reuse preallocated vectors and instance buffers. The cart-vector helper keeps `dynamicsScene.ts` at 488 lines. No physics values or place shade values were changed.

## Visual review and limits

The rendered views still need human visual review because this worktree cannot inspect them. Inspect:

- `basketShot` and `basketShotDrag` on the court: rubber basketball with seams, one soft contact shadow, readable labels. `shotPut`: preserved metallic sphere.
- `freeFall`: table-tennis ball. `tableEdge`: translucent marble. `droneDrop`: carton parcel with a shadow that fades and widens as it rises.
- `coastingCart` on the court and `cargoTow` in the workshop at opening, mid-run and finish, including slider ends: `P` and `N`, applicable pull and velocity arrows, hidden zero values, clear labels and a soft contact shadow.
- `fluidFall` and `ballRise`; `fallMarker` and `twinDrop`; `gravityTiming` and `reactionRuler`; `springLauncher`, `dumpBed` and `bagSlide`: soft shadows without a duplicate hard disc.

No E2E, Playwright, dev server, package install, commit, push or branch operation was run.

## Reviewed and changed by Claude (pictures on the RTX 5060, High)

- The cart arrows stood beside the cart (`P` behind it, `N` in front). They now act on it: `P` and `N` from the middle of the load, the pull along the rope, `v` at its front. One rule for 2D and 3D (`cartVectors`), one scale for all forces (before, `P` and `N` were cut at 0.55 m while the pull was not, so the lengths did not compare).
- The upthrust of the table-tennis ball in air stays hidden in 3D, as the caption says: its name covered the others.
