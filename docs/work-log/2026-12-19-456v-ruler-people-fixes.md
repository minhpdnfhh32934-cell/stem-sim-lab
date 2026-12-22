# PR 456v — Ruler people review fixes

- **Goal:** Fix all three MUST-FIX and two SHOULD-FIX findings in `.agent-logs/review-456v.md`.
- **Date/time:** 2026-12-20 00:11 (+0700)
- **Status:** PASS
- **Branch / base:** `feat/454-free-fall-places` / PR #456 head

## Acceptance criteria

- Reject and clean up a person if any material texture map is not decoded; preserve the hand fallback.
- Close model-owned `ImageBitmap`s, including assets that resolve after scene disposal.
- Check hand contact independently from baked fingertip vertices in the GLB world positions.
- Count the five ruler label leaders in Low and Medium/High budget assertions and document measured totals.
- Test paused-load redraw and late-load cleanup in the timing 3D flow.
- Run the requested Vitest, lint, typecheck, and format checks; do not run E2E or Python.

## Files

- `src/physics/timing/people.ts`, `people.test.ts`, `Timing3DView.test.tsx`, `timing3d.test.ts`
- `scripts/places/build_people.py`
- `docs/PERFORMANCE.md`
- `docs/work-log/2026-12-19-456v-ruler-people-fixes.md`

## Commands run

- Pre-edit gate `npx.cmd vitest run src/physics/timing/timing3d.test.ts`: PASS, 1 file and 8 tests.
- Requested `npx.cmd vitest run src/physics/timing src/physics/view3d`: PASS, 7 files and 47 tests.
- `npm.cmd run lint`: PASS. The first run found lint errors in the new code; they were fixed before this passing run.
- `npm.cmd run typecheck`: PASS.
- `npm.cmd run format:check`: PASS. The first run flagged two edited TypeScript files; they were formatted before this passing run.
- `npx.cmd eslint` on the four changed TypeScript files: PASS.
- `git diff --check`: PASS.

## Tests

- Missing texture map rejects the people pair and preserves the hand fallback.
- Shared and distinct `ImageBitmap`s close once; late-loaded models close their bitmaps after kit disposal.
- A paused people load advances the frame prop so the view redraws.
- Budget test includes five leader lines: Low 14 calls / 2,372 triangles; Medium and High 18 calls / 17,160 triangles.

## Errors and fixes

- First budget run expected five entries in `drawStats.lines`; leaders are tube meshes, so the line count is 0 while their 5 calls and 30 triangles are included in totals. Corrected the assertion to the measured renderer stats.
- First full lint and format runs reported issues in the edited TypeScript files; fixed and reran both successfully.

## Key decisions

- The generator writes and validates the same baked world positions; the JSON contact point comes from the baked thumb/index vertex midpoint.
- No E2E or Python run; the user assigned the generator run to Claude.

## Next steps and limits

- Claude runs the generator and inspects its generated GLBs/maps and preview.
