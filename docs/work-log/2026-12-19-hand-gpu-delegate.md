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

## HAND-GPU-DELEGATE — PR #463 MUST-FIX corrections

- **Goal:** Close the three GPU-safety and recovery findings for PR #463.
- **Date/time:** 2026-12-19 14:02 +07:00
- **Status:** PASS
- **Branch / base:** `perf/hand-gpu-delegate` / `main`

### Acceptance criteria

- `knownDiscrete` accepts only named discrete NVIDIA, AMD and Intel Arc models; masked, integrated, software and unknown renderers stay CPU. `gpuClass` and post-processing behavior stay unchanged.
- Each actual MediaPipe task gets a separate OffscreenCanvas for GPU; every task canvas's WebGL2 renderer must be known discrete, and each canvas is passed to that task. CPU and `cpuOnly` initialization pass no canvases; `cpuOnly` does not probe.
- Task creation uses `Promise.all`. GPU failure closes each fulfilled instance once and reports `gpuFailed` on init id -1; the page terminates that worker and makes one fresh CPU-only attempt. CPU and second failures follow the existing error path.
- Regression tests cover named and masked renderers, per-instance closes, and fresh CPU-only recovery. Runtime/performance docs describe the named-discrete rule, one-machine measurements and unprofiled first-read delay; HAND_SIGNS scopes `--gestures` to its experimental branch.
- Preserve the network guard, one frame in flight and stop/cleanup paths.

### Commands run

- `npx.cmd vitest run src/input/hand/tracker.worker.test.ts` — PASS before edits (1 file, 7 tests).
- `npx.cmd vitest run src/input/hand src/ui/three` — PASS (61 files, 805 tests; 1 existing skipped file and test).
- `npm.cmd run lint` — first run found 3 lint errors; final run PASS.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd run format:check` — first run flagged 2 files; final run PASS after `npx.cmd prettier --write src/input/hand/tracker.worker.test.ts src/ui/three/gpuInfo.shared.ts`.

### Files

- `src/ui/three/gpuInfo.shared.ts`, `src/ui/three/gpuInfo.test.ts`
- `src/input/hand/tracker.worker.ts`, `src/input/hand/tracker.worker.test.ts`
- `src/input/hand/protocol.ts`, `src/input/hand/handControl.ts`, `src/input/hand/handControl.test.ts`
- `CLAUDE.md`, `docs/PERFORMANCE.md`, `docs/HAND_SIGNS.md`

### Tests

- Required scoped Vitest suite: PASS (61 files, 805 passed, 1 skipped).
- E2E: SKIPPED as instructed.

### Errors and fixes

- Initial lint found three style-rule issues; fixed the cancellation callback, WebGL2 type assertion and GPU failure error type.
- Initial format check flagged the worker test and classifier helper; formatted both and the final check passed.

### Evidence

- The worker passes MediaPipe each verified task canvas and does not lose GPU contexts; CPU-only startup creates no probe canvas.
- GPU initialization errors are marked on id -1; the page terminates that worker and sends one `cpuOnly: true` init to a fresh worker.
- `gpuClass` and post-processing classification are unchanged. Measurements are documented as one-machine results; the first-read delay is described as probably card program compilation, not profiled.

### Next steps and limits

- No requested work remains. No E2E, package install, commit, push or other Git write was run.
