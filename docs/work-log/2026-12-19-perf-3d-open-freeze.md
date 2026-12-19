# PERF-3D-OPEN-FREEZE — Defer first 3D draw until shader compilation

- **Goal:** prevent shader-link stalls on first 3D draw; verify environment reuse per renderer; assess a short renderer cache against the stated size and safety limit.
- **Date/time:** 2026-12-19 11:13 +07:00
- **Status:** PASS
- **Branch / base:** `perf/3d-open-freeze` / `main`

## Acceptance criteria

- An async fake renderer proves the host does not draw before `compileAsync` resolves; missing or rejected compilation falls back to drawing, and stale or unmounted results do not draw.
- `createEnvironment` is called once per renderer and its texture is disposed with that renderer.
- Consider renderer reuse only if it remains about 80 lines and safely handles expiry, memory pressure, context loss, and existing disposal checks.

## Files

- `src/ui/three/useThreeHost.ts`: gates the first draw on async scene and postfx program compilation, runs both compilations sequentially on the shared renderer, and ignores stale or unmounted completions.
- `src/ui/three/postfx.ts`: compiles the pass materials through a synthetic scene before the chain's first draw.
- `src/ui/three/renderer.ts`: exposes optional compilation on test renderer fakes.
- `src/ui/three/useThreeHost.test.tsx`, `src/ui/three/postfx.test.ts`: cover awaited compilation, stale/unmounted scenes, rejection fallback, one environment per renderer, and pass material compilation.
- `docs/work-log/2026-12-19-perf-3d-open-freeze.md`: this record.

## Key decisions

- The host already creates one environment in its constructor and disposes it with its renderer. A regression test now checks it is not recreated when scenes change.
- Renderer reuse was not added. Safe reuse needs a renderer lease keyed to options, environment ownership that outlives a host, timer/watchdog disposal, and context-loss handling; this crosses the roughly 80-line limit and would require additional lifecycle/disposal tests.

## Commands run

- `npx.cmd vitest run src/ui/three/useThreeHost.test.tsx` — PASS, 1 file / 8 tests (pre-edit check).
- `npx.cmd vitest run src/ui/three` focused host/postfx tests — PASS, 2 files / 20 tests.
- `npx.cmd vitest run src/ui/three src/biology/view3d src/physics/view3d` — PASS, 32 files / 185 tests; 1 existing skipped test.
- `npm.cmd run lint` — PASS; final edited files also pass `npx.cmd eslint`.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd run format:check` — PASS.
- After the final compile sequencing edit, the requested Vitest scope, typecheck, and targeted ESLint check for the changed host passed again; `useThreeHost.ts` was formatted with Prettier.

## Tests

- Pre-edit `useThreeHost.test.tsx`: PASS.
- Requested scoped suites, lint, typecheck, and format check: PASS.
- Vitest logged two expected jsdom canvas `getContext()` notices; no test failed.

## Errors and fixes

- Typecheck initially found the three.js `compileAsync` return type (`Promise<Object3D>`); renderer typing and the postfx helper were adjusted.
- Full lint found unsafe material narrowing and optional-method checks; those were corrected. Final full lint and focused changed-file lint passed.

## Next steps and limits

- No renderer pooling: opening a new view still creates a renderer and its environment. Implementing the 30-second cache safely needs a separate lifecycle-focused change beyond this task's size limit.

## Measured on production builds (19/12/2026, Claude)

`vite build` of this branch and of main 4dc53c00, served by `vite preview`; Chromium on the RTX 5060
(D3D11), 1600×900, High tier; four 3D lessons opened one after another in one page, twice, the whole
script run twice per build; total time with frame gaps over 50 ms within 5 s of each open:

| Lesson (open)                | main         | this branch  |
| ---------------------------- | ------------ | ------------ |
| Uniform circular motion, 1st | 2218–2418 ms | 1915–1969 ms |
| Simple pendulum, 1st         | 364–1303 ms  | 79–1043 ms   |
| Spring pendulum, 1st         | 145–1091 ms  | 133–891 ms   |
| Mitosis, 1st                 | 2091–3236 ms | 1067–1183 ms |
| Any lesson opened again      | 236–3479 ms  | 127–285 ms   |

The first 3D view of a page still freezes about 2 s (three.js and the first programs).
