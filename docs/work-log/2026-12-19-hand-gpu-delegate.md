# HAND-GPU-DELEGATE — Discrete GPU delegate for hand tracking

- **Goal:** Use the GPU delegate only when this worker's WebGL renderer identifies a discrete GPU; otherwise use CPU, and recreate all tasks on CPU after GPU task creation fails.
- **Date/time:** 2026-12-19 13:31 +07:00
- **Status:** BLOCKED
- **Branch / base:** `perf/hand-gpu-delegate` / `main`

## Acceptance criteria

- The tracker remains HandLandmarker + PoseLandmarker only, with no recognizer init option, label, wrapper or camera query flag.
- A discrete worker WebGL renderer selects GPU; integrated, software, unknown and unavailable WebGL select CPU. Tests verify the delegate for every created task.
- GPU creation failure closes every fulfilled GPU task and recreates the full task set on CPU.
- Runtime and performance documentation records the delegate rule and the supplied measurements.

## Files

- `src/input/hand/tracker.worker.ts`
- `src/input/hand/tracker.worker.test.ts`
- `src/ui/three/gpuInfo.shared.ts`
- `src/ui/three/gpuInfo.ts`
- `CLAUDE.md`
- `docs/HAND_SIGNS.md`
- `docs/PERFORMANCE.md`
- `docs/work-log/2026-12-19-hand-gpu-delegate.md`

## Commands run

- `npx.cmd vitest run src/ui/three/gpuInfo.test.ts` — PASS (1 file, 21 tests; pre-edit check).
- `npx.cmd vitest run src/input/hand/tracker.worker.test.ts` — PASS (1 file, 7 tests).
- `npx.cmd vitest run src/input/hand 'src/ui/three/gpuInfo*'` — PASS (42 files, 648 tests).
- `npm.cmd run lint` — PASS.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd run format:check` — PASS after formatting the three flagged files with `npx.cmd prettier --write`.
- `git grep -n -E 'GestureRecognizer|gesture_recognizer|handSigns' -- src CLAUDE.md docs scripts ':!scripts/data/gesture_training/**'` — no matches.
- `git add -A -- ...` — BLOCKED: the worktree index under `D:/Projects/stem-sim-lab/.git` is outside the writable root (`index.lock: Permission denied`).

## Tests

- Pre-edit existing test, tracker worker test, full requested scope, lint, typecheck and final format check: PASS.

## Errors and fixes

- The first format check flagged `docs/HAND_SIGNS.md` and the two worker files; formatted them and the final format check passed.
- Staging the resolved files was denied because the Git worktree index is outside the writable root. The source files are conflict-free, but the index still records the two paths as unmerged.

## Evidence

- The worker probes its own OffscreenCanvas WebGL renderer and uses the shared `gpuClass` and `rendererString` helpers.
- The performance measurements in `docs/PERFORMANCE.md` were supplied by the user; hardware timings were not independently repeated.

## Next steps and limits

- Stage the resolved files once the Git worktree index is writable, then confirm `git diff --cached origin/main --stat` contains only the GPU delegate implementation, tests and documentation.
