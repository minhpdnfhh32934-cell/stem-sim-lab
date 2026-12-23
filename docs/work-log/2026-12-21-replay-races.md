# REPLAY-RACES — Pause, Step and the first tick when the worker answers late

- **Goal:** fix three timing races of the shared pause / Step / first-tick path that a review of #471 found on `main` (Refs #454). No new feature; resuming a replay still starts from the last recorded sample.
- **Date/time:** 2026-12-21 17:08 +0700
- **Status:** PASS for the checks below; the whole test suite and CI: see the PR
- **Branch / base:** `claude/recursing-satoshi-bcc163` / `main` (e480daac)

## Files

`src/app/sim/runtime.ts`, `src/workers/host.ts`, `src/core/sim/runner.ts` and their tests.

## Key decisions

- **Pause:** `resumeFromScrub` moves `latest` to the sample the engine was sent to. Pause takes `latest` only when the run has a sample (else it starts the run over) and calls the new `SimulationHost.hold`: play still on its way is dropped, so a Step pressed next cannot let it through. The engine is left alone when nothing was on its way.
- **Step:** the worker host keeps one merged amount of time and one owed paused frame. A paused ask no longer replaces a Step or adds its seconds to one, and nothing piles up. An engine error stops the time that waits, but an error from before a seek or reset is dropped like its frames.
- **First tick:** a frame drawn at `curr` (`alpha` 1) makes `prev` the same state, so the next frame cannot draw an older one.
- `latest` is not cleared by a reset: the canvas would draw the old state at the new time for one frame.

## Tests

- New tests run the real `WorkerHost` over a worker that answers late; 10 of them fail on `main`'s source. The tests that were there are unchanged.
- `npm run typecheck`, ESLint and Prettier on the changed files: PASS.

## Next steps and limits

Found by the review, already on `main`, not changed here:

- On the Low tier the graph can keep its last picture: `GraphPanel` skips a refresh that comes within its interval and none follows once the run sleeps.
- The run log can say "not touched" when Pause comes before the worker has confirmed a drag or a live parameter.
- Step then Reset before the next animation frame: the new run advances one step. Step while the worker is still loading is lost.
- Step then Play at another speed within one answer: the Step runs at that speed too.
