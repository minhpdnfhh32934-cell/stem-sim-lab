# Phase N11 — loading: game start and room entry (2026-12-13/14)

Branch `feat/n11-load` (from `main` 788ebc7). Owner's request: "Xem tiếp lúc vào khởi động game và
lúc vào phòng game thì có thể tối ưu thêm nữa không, tối ưu đến mức tối đa đi" — make the game's
start (launch → menu → Continue/New game → the world shown and playable) and entering rooms
(walk-through doors that attach the next scene; rooms waking) as fast and smooth as possible.
Starting point: the weak-machine study (`n11-perf-report.md`, §2.1 and H3). Work done by Claude
(Opus 5.5) alone in this worktree; nothing was delegated.

Not in this branch, because another branch (`feat/n11-perf1`) does it: integrated-GPU detection
and quality defaults, the frame-rate watch, the material twins for instanced meshes, the lazy hub
city and the decal double fetch, the character page's idle pre-build at an entry, Rapier's separate
`.wasm`, depth-only shadow maps. Content JSON untouched.

## Answer first

`main` (788ebc7) → this branch (0227bc2; 274bd7f after it changes only the path without a page), interleaved pairs on the same machine, medians (§ How it
was measured). Continue from a save, 1.5 s on the menu first.

- **RTX 5070 Laptop (D3D11): the overlay is gone 2.6–3.0 s after Continue at Low** (was 3.9–4.2 s)
  and **2.6–3.9 s at Medium** (was 4.2–5.5 s); the world is loaded and the light rising at 1.0–1.4 s
  (was 2.0–2.9 s). The longest frame of an entry is 0.17–0.69 s (was 0.73–1.24 s), and every frame
  after the light clears is ≤ 44 ms: no shader program is linked in a visible frame any more (`main`
  linked 8–12 in the first frames).
- **Radeon 610M (D3D11)**: Medium 6.53 → 4.66 s, longest frame 2.43 → 0.79 s. **Low got slower:
  4.73 → 5.67 s**, longest frame 2.44 → 1.22 s. The entry now draws its first whole frames under the
  light and waits for the GPU to finish them; on this GPU that is ~1–1.5 s (the Physics Lab's ~1400
  first draws and ~50 MB of label textures), which `main` spent in frames under its light too, but
  overlapped with other work. Without that wait the world appeared with a 1.0–1.5 s frame (measured).
- **Radeon 610M + CPU 4×**: the world is loaded and lit in 2.0–3.0 s (was 8.9–10.0 s); **no entry
  frame over 1.8 s** (was 5.5–7.6 s; the target of 1 s is met only in some runs: 0.83–1.95 s). The
  overlay goes at 10.2 s in the hall (was 14.6 s), and at 14.0 s in the Physics Lab (13.7 s): there
  the build is now in slices with frames between, the same work in more wall time.
- **Doors (RTX)**: frames over 50 ms while walking up to the Physics Lab's door 4 → 1 (Low) and
  4 → 3 (Medium); walking through, 15 → 2 at Medium. One frame of ~0.25–0.31 s remains as the scene
  behind attaches: the GPU process compiling that lab's 8 new programs (13–40 ms of script in it).
- **SwiftShader (software, not a GPU result)**: overlay gone 5.55 → 5.34 s, loaded 3.05 → 1.06 s.
- **Menu**: unchanged (0.17–0.43 s RTX); `main`'s menu does nothing ahead. Here the world's chunks,
  Rapier and the lab pack load from the menu after the first pointer move: 0.1–0.3 s frames on the
  menu (RTX), 0.5–1 s under CPU 4×.

## How it was measured

- **Builds**: production `npx vite build`, served by `vite preview` (this branch on port 5361;
  `main` 788ebc7 built into a scratch folder and served on 5362). For attribution, an unminified
  production build (`build.minify: false`) on 5363, profiled with the CDP sampling profiler
  (250 µs; 1 ms under CPU 4×).
- **Probe** (`probe-load/`, not committed, like the study's probe): Playwright 1.63, Microsoft Edge
  headless, 1280×720, a fresh context (cold cache) per run. An init script timestamps in the page:
  the menu's Play button shown, the Continue click, the entering transition's states (`whiteout`
  = the world loaded and the light rising: **shown**; `clearing`; the overlay removed: **gone**),
  every rAF callback (its interval and its own CPU time), draw calls and shader links on the page's
  canvas (and whether a link happened inside a frame), long animation frames with their scripts,
  and the game's log lines. Each scenario: the menu, a pointer move and a real key on the page (the
  sound starts, as at a player's first key; the world's made-ahead steps arm), 1.5 s on the menu,
  Play → Single player → Continue as DOM clicks (no pointer over the menu: the menu's own
  character-room warm-up, which the other branch stops at an entry, stays out), then 2.5 s more.
  Saves: the study's Physics Lab, hall (`simlab-hub`) and Chemistry Lab views. **Door**: Continue
  in the hall 7 m from the Physics Lab's door, facing it; 3 s; walk 3.3 s (the scene behind is
  attached ahead at 5 m), E, 2.5 s, walk through 3.5 s.
- **Renderers** (every number names one):

  | Name here     | Renderer string                                                                                   | Notes                                                                                        |
  | ------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
  | RTX           | `ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D58) Direct3D11 vs_5_0 ps_5_0, D3D11)` |                                                                                              |
  | 610M          | `ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)`                   | `--use-adapter-luid=0,78697`                                                                 |
  | 610M + CPU 4× | same                                                                                              | CDP `Emulation.setCPUThrottlingRate 4`: a **proxy** for a weak CPU, not a measurement of one |
  | SwiftShader   | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) …), SwiftShader driver)`               | software rasteriser, **not a GPU result**                                                    |

- **The machine was shared.** Other agents ran their own GPU probes, unit tests and builds on the
  same laptop the whole time (CPU load 70–80 % measured once). The same build differed by up to
  ±40 % between runs, more under CPU 4×. So every before/after below comes from **interleaved
  pairs**: `main` and this branch alternately, run after run, under the same load; medians given.
  Absolute numbers are higher than on a quiet machine (the first baseline on a quieter machine:
  RTX Physics Low overlay gone 4.4–4.8 s).
- Raw JSON lines and profiles: scratchpad `load/*.jsonl`, `load/profiles/*.cpuprofile`.

## What changed, one commit each, and what it bought

| #   | Commit  | What                                                                                                                                                                                                                                                                                                                                                                                          | Measured when it was made (production build unless a profile is named; RTX unless said)                                                                                                                                                                                                                                              |
| --- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | ee57a46 | The world preparations (renderer, physics, lab pack) start when the entering transition opens, not when it has covered the screen; from the player's first pointer or key at the menu, the renderer's chunk, Rapier and the lab pack load ahead, one step per idle moment (`WorldAhead`)                                                                                                      | RTX Physics Low click→shown 2.45–2.52 → 1.51–1.59 s; 610M + CPU 4× 8.6–10.8 → 3.7–4.5 s, longest entry frame 5.5–6.6 → 2.9–3.8 s. Cost: menu frames of 110–320 ms (RTX), 450–670 ms (610M + 4×) after the first pointer move                                                                                                         |
| 2   | 0f35ece | The scene's first frame prepared under the entering light (`prepareEntry`): everything drawn held out of sight while all its programs compile in parallel (`compileAsync`, no fixed sleep), then its first draws in batches timed to 40 ms a frame; the light clears only when it is ready (`Game.worldReady`, `EnterTransition.done(ready)`); the player's body built before the first frame | RTX: frames after the light clears 10–61 ms (before: the first frames stalled 0.24–1.16 s, `getProgramParameter` 0.43–0.65 s); 610M + 4×: 45–64 ms (before 1.0–1.2 s)                                                                                                                                                                |
| 3   | aeb7131 | The scene's build sliced over frames under the transition: placements spawned a slice at a time (`SceneManager.spawnLoaded`), then the decor a batch a step, the people one at a time (`buildEntry`); nothing drawn while a scene loads or builds; slices take three quarters of the time against the frames between (`Slicer`, 40 ms…0.6 s)                                                  | RTX longest entry frame 0.62–1.40 → 0.14–0.47 s; 610M + 4× 6.0–8.0 → 0.68–1.29 s, overlay gone 11.1–15.8 → 8.6–12.9 s                                                                                                                                                                                                                |
| 4   | 31ad199 | Label text measured once per text and scaled (`TextWidths`: canvas text measures linearly, checked 0.00 % apart at 9–61 px); labels made while a scene loads painted while its shaders compile                                                                                                                                                                                                | profile (RTX): `drawFormula` 229–285 → 169–200 ms of an entry, its measuring 33 ms; world shown 0.10–0.15 s (RTX) and ~1.2 s (610M + 4×) sooner                                                                                                                                                                                      |
| 5   | a667efb | The world loads under the transition's opening (950 ms) instead of after it                                                                                                                                                                                                                                                                                                                   | RTX medians, overlay gone: Physics Low 3.73 → 2.94 s, Physics Medium 5.42 → 3.99 s, hub Low 2.89 → 2.59 s, hub Medium 4.30 → 3.24 s                                                                                                                                                                                                  |
| 6   | 311124c | Synthesised sounds and rooms' reverbs rendered in a module worker (`synthWorker.ts`, `SynthAhead`)                                                                                                                                                                                                                                                                                            | profiles (RTX): 64–116 ms of `renderSynth` and 34–70 ms of `impulseResponse` gone from the page's thread at a door; an entry's 133 ms of `renderSynth` too                                                                                                                                                                           |
| 7   | 72667d5 | Doors: the neighbour scenes' room dressings built ahead (`SceneManager.frameOffsetOf`); the attached scene's decor a batch a step in its settling, held out of sight (children too); whatever of it was never compiled (glassware, boards) compiled before it is shown                                                                                                                        | RTX approach frames over 50 ms 3 (Low) / 3–9 (Medium) → 1–3; no program linked in a frame any more at the door (before: one 0.32–1.18 s frame)                                                                                                                                                                                       |
| 8   | 9d76fdc | The displays that look for their entity once a second (wall screen, progress board, periodic table, laptop) found before the entry compiles; warm-up shadow passes keyed by depth-program kind (`shadowKind`); the entry's first whole frames drawn under the light, then a GPU fence awaited before it clears; the neighbours' prewarm made only while the entry still compiles              | programs linked in a frame after the light cleared: RTX hall 1–2 → 0, Physics Medium 1 → 0; 610M Physics Low longest frame after the light cleared 1231 ms (before its GPU wait) → 139 ms (medians of 2); 610M + 4× hall overlay gone 19.1 s → 5.8 s (the drain of four neighbours' prewarm had made it slower than `main`'s 13.7 s) |
| 9   | 0227bc2 | No whole frames and GPU wait under the light on a software rasteriser (SwiftShader: the GPU is the CPU)                                                                                                                                                                                                                                                                                       | SwiftShader (not a GPU result): overlay gone 15.24 s against `main`'s 10.01 s with the wait; 5.34 s against 5.55 s without it, in the next pair                                                                                                                                                                                      |
| —   | bb014ca | A test only (lint)                                                                                                                                                                                                                                                                                                                                                                            | —                                                                                                                                                                                                                                                                                                                                    |
| —   | 274bd7f | Tests without a page: a door handler no longer awaits `requestAnimationFrame` there (8 unhandled rejections in a full run)                                                                                                                                                                                                                                                                    | —                                                                                                                                                                                                                                                                                                                                    |

## Before and after: the entry timeline

`main` → **this branch**, medians; "shown" = the world loaded and the light rising; "overlay gone" =
the entering transition removed; frames > 50 ms are mostly under the transition (slices); the last
column is what the player sees. n = runs of each.

| Renderer      | Scene         | Tier   | n   | Menu (s)        | Click→shown (s)  | Click→overlay gone (s) | Longest entry frame (s) | Frames > 50 ms | Longest frame after the light cleared (ms) |
| ------------- | ------------- | ------ | --- | --------------- | ---------------- | ---------------------- | ----------------------- | -------------- | ------------------------------------------ |
| RTX           | Chemistry Lab | low    | 2+2 | 0.18 → **0.18** | 2.03 → **1.01**  | 3.88 → **2.60**        | 0.73 → **0.28**         | 6 → **3**      | 9 → **9**                                  |
| RTX           | Chemistry Lab | medium | 2+2 | 0.18 → **0.17** | 2.15 → **1.33**  | 4.21 → **3.10**        | 0.98 → **0.37**         | 13 → **8**     | 16 → **22**                                |
| RTX           | Hall          | low    | 2+2 | 0.19 → **0.18** | 2.08 → **0.96**  | 4.08 → **2.59**        | 0.98 → **0.17**         | 4 → **8**      | 26 → **44**                                |
| RTX           | Hall          | medium | 2+2 | 0.19 → **0.17** | 2.18 → **1.05**  | 4.21 → **2.64**        | 0.95 → **0.29**         | 14 → **10**    | 36 → **34**                                |
| RTX           | Physics Lab   | low    | 2+2 | 0.43 → **0.43** | 2.10 → **1.38**  | 4.15 → **2.97**        | 0.77 → **0.58**         | 7 → **6**      | 19 → **16**                                |
| RTX           | Physics Lab   | medium | 2+2 | 0.17 → **0.18** | 2.86 → **1.18**  | 5.46 → **3.90**        | 1.24 → **0.69**         | 15 → **11**    | 31 → **21**                                |
| 610M          | Physics Lab   | low    | 2+2 | 0.29 → **0.30** | 2.25 → **1.32**  | 4.73 → **5.67**        | 2.44 → **1.22**         | 10 → **21**    | 74 → **187**                               |
| 610M          | Physics Lab   | medium | 2+2 | 0.25 → **0.20** | 3.09 → **1.19**  | 6.53 → **4.66**        | 2.43 → **0.79**         | 17 → **13**    | 72 → **62**                                |
| 610M + CPU 4× | Hall          | low    | 2+2 | 0.91 → **1.10** | 10.04 → **1.98** | 14.59 → **10.19**      | 7.61 → **1.78**         | 18 → **36**    | 235 → **180**                              |
| 610M + CPU 4× | Physics Lab   | low    | 2+2 | 0.93 → **1.15** | 8.86 → **3.00**  | 13.71 → **13.97**      | 5.49 → **1.48**         | 45 → **75**    | 215 → **237**                              |
| SwiftShader   | Physics Lab   | low    | 2+2 | 0.48 → **0.51** | 3.05 → **1.06**  | 5.55 → **5.34**        | 2.38 → **1.42**         | 12 → **23**    | 668 → **1307**                             |

| Renderer      | Tier   | n   | Approach: longest frame (ms) | Approach: frames > 50 ms | Through the door: longest frame (ms) | Through: frames > 50 ms |
| ------------- | ------ | --- | ---------------------------- | ------------------------ | ------------------------------------ | ----------------------- |
| RTX           | low    | 2+2 | 274 → **250**                | 4 → **1**                | 48 → **52**                          | 1 → **1**               |
| RTX           | medium | 2+2 | 407 → **308**                | 4 → **3**                | 79 → **56**                          | 15 → **2**              |
| 610M + CPU 4× | low    | 1+1 | 580 → **222**                | 14 → **24**              | 486 → **215**                        | 66 → **40**             |

Doors: the hall, 7 m from the Physics Lab's door, walk, E, walk through (above). The 610M + CPU 4× door row is one run each.

## Tried and dropped

- **Fixed 40 ms slices.** Under CPU 4× each frame between slices took ~50–180 ms, so a fixed slice
  doubled the build's length (overlay gone 6.4–7.5 s → 9.3–10.4 s in one comparison). Replaced by
  slices that take a share of the time (`Slicer`).
- **Compiling the scene's existing objects at the start of its build**, so the GPU process works
  while decor and people are built: with the compile repeated at the end, it cost main-thread time
  on the slow CPU and showed no gain there (610M + 4×: overlay gone 9.07 vs 10.06 s means, noise
  ±2 s). Removed.
- **The whole scene in a door's precompile**: a 70 ms task (three's compile walks the scene's
  lights per batch); replaced by only what was never compiled.
- **Draining every neighbour's props, labels and dressings during the entry's compile**: the hall's
  four neighbours took 7–12 s with the CPU slowed 4×. Now only while it still compiles, the rest in
  idle time.
- **Validating the lab pack (and the core content) at build time instead of at runtime**: not done.
  `CLAUDE.md` makes "validated with Zod and cross-checked before use" a rule, and the lab pack's
  validation now runs on the menu ahead (`WorldAhead`), off the entry. Its cost is still there for a
  player who presses Continue at once (~0.19 s RTX, ~0.75 s with the CPU slowed 4×), and on the menu.
- **Precompiling shadow depth programs with stand-in `MeshDepthMaterial`s**: matching three's
  private depth material variants (clones per material, render-target state) was too fragile; the
  warm-up now draws a shadow pass for each depth-program kind instead (commit 8).
- **Caching generated geometry (bodies, props, dressings) in IndexedDB**: not done. Slicing removed
  the long frames; a cache would still cut ~0.3–0.5 s of an RTX entry's total and ~1.5–2 s under CPU
  4×, but needs a stable serialised form of `BodyModel`'s skinned output and a content-hash key.

## Findings for other branches (not changed here)

- **The boot's WebGL check costs ~0.23 s** (RTX, profile): `RendererHost.init` creates a throwaway
  WebGL 2 context (`webgl2Available`; `webgl2Gpu` in `feat/n11-perf1`, which also reads the GPU's
  name there) before the menu shows. On weaker GPUs it is more. Reusing that context for the
  renderer, or checking lazily, would take it off the menu's path.
- **Core content validation at boot**: ~0.08 s of the menu (RTX), ~0.3 s under CPU 4×.
- **At a door the GPU process still compiles the attached lab's ~8 new programs** (glassware, map
  variants of labels and screens) while the player walks: one frame of 0.19–0.29 s on the RTX
  (13–40 ms of script in it). Compiling those variants at the hall's entry (stand-ins of the
  neighbours' materials) would move it under the transition.
- The menu-time preparation (`WorldAhead`) makes 0.1–0.3 s frames on the menu (RTX) after the
  first pointer move, ~0.5–1 s under CPU 4×: the lab pack's module evaluation and Zod parse in one
  task.

## After merging main (2026-12-14)

Merged `main` twice: a3c1991 (perf1 tier 1, the rebuilt Physics wing, the e2e rewrite, phase 1b;
b11c96a) and 9e833d5 (perf2 tier 2: static BatchedMesh decor at Low, lite light budget, dynamic
resolution, shared-wall door trim; ad94e12). The entry's sliced build and a door's settling now
build the decor a room a step with perf2's `DecorBatches.buildRoom` (no one-shot decor build at
entry), so the batches are compiled and warmed under the white light with the rest; the warm-up's
shadow kinds tell batched meshes apart.

One interleaved pair (RTX 5070 Laptop D3D11, the Kinematics room from its launcher, `main` →
branch): after the first merge Low 3.34 → 2.59 s and Medium 3.73 → 2.95 s to the overlay gone
(longest entry frame 0.54 → 0.22 s, 0.91 → 0.63 s); after the second, Low 3.24 → 2.62 s and
Medium 4.64 → 2.79 s (0.47 → 0.26 s, 0.86 → 0.56 s); no shader linked in a visible frame either way.

e2e on this worktree's dev server (lane runner, RTX headless GPU, one worker): game, doors,
room-sleep, resources, measuring-speed, ohm's law, multiplayer-world, teacher-demo and production
PASS but for two specs that **fail on `main` 9e833d5 too** (run there the same way):
`resources.spec.ts` ("still changing 10 frames after arrival", draws) and the room-sleep "five
wakes and sleeps" cycle (GL counts of the last two cycles differ; on `main` 1861/1862 buffers, here
2001/1446; both show ~555-buffer jumps between cycles). `game.spec.ts`'s first test checked "Rapier
not loaded" after clicking through the menu, which `WorldAhead` now loads ahead: the check moved
before any input (d195810).

## Merging with `feat/n11-perf1`

Expected overlaps (that branch started from 960d7f5, this one from 788ebc7; a merge not tried here):
`MainMenu.enter` (that branch adds `syncBackground()` after `await shown.covered`, where this one
starts the action before the cover and awaits it after: keep both, the background synced once the
screen is covered); `RendererHost` (that branch changes `init`/`webgl2Gpu`, this one adds
`fetchAhead`/`chunk` and `start`: separate hunks); `WorldRenderer` imports and `makeWebgl`
(separate hunks). Its "nothing made ahead for the menu during an entry" and this branch's
`WorldAhead` (the world's chunks, Rapier, the lab pack from the menu) are different work and fit
together.

## Tests

| Check            | Command                                             | Result                                                                                                                                                                                             |
| ---------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests (all) | `npx vitest run --maxWorkers=2 --testTimeout=30000` | **PASS**: 496 files, 6649 tests, no unhandled errors (at HEAD; the run before the last commit passed every test but logged 8 unhandled rejections from a door handler without a page, fixed there) |
| Typecheck        | `npx tsc --noEmit`                                  | **PASS**                                                                                                                                                                                           |
| Lint             | `npx eslint <the 28 changed files>`                 | **PASS** (0 problems)                                                                                                                                                                              |
| Format           | `npx prettier --check <the changed files>`          | **PASS**                                                                                                                                                                                           |
| Build            | `npx vite build`                                    | **PASS** (the usual >500 kB chunk warning; new chunk `synthWorker-*.js` 2.5 kB)                                                                                                                    |
| e2e suite        | `npm run test:e2e`                                  | **NOT RUN** (by instruction; one e2e lane is the lead's)                                                                                                                                           |

New unit tests (dated 2026-12-13): `core/slicer.test.ts` (slices by share of the time),
`core/timeout.test.ts`, `platform/worldAhead.test.ts` (idle steps, arming, stop),
`RendererHost.test.ts` (the chunk fetched ahead, a failed one retried), `worldPreparation.test.ts`
(preparations at the opening, `worldReady`), `world/loadSlices.test.ts` (a load's spawning over
pauses, disposal), `decorBatches.test.ts` (build steps), `formulaCanvas.test.ts` (`TextWidths`),
`audio/synthAhead.test.ts` (order, worker samples equal to the page's, reverbs),
`WorldRenderer.test.ts` (`entryWarmBatch`, `shadowKind`), `residency.test.ts` (`frameOffsetOf`).

**Things the e2e suite should watch when the lead runs it** (not run here): the menu's JS byte
checks are taken before any input, and `WorldAhead` starts only at the first pointer or key, so they
should hold; the failed-renderer-download spec relies on a failed import being retried, which
`RendererHost.fetchAhead` keeps (unit-tested); every world entry now keeps its overlay until the
scene's first frame is ready, so SwiftShader entries wait under the overlay instead of in slow first
frames.

## Limitations and next steps

- Under CPU 4× the entry is still 8–20 s on this loaded machine; most of it is now the scene's
  build in slices (decor, people, labels: generated geometry and canvas text) and the warm-up of
  ~1400 first draws. Next: the geometry cache above, and static batching (study §4 item 4), which
  also cuts the first draws.
- SwiftShader (software): the first frames and the GPU wait are skipped there (0227bc2): with
  them the overlay stayed 15.2 s against `main`'s 10.0 s; a frame of 1–4 s still follows the light
  clearing (the overlay's animation composited by the CPU), as on `main` (0.7 s in that pair).
- Radeon 610M at Low: slower than `main` by ~1 s (above). A better trade would cut the first
  frames' GPU work itself (smaller or fewer label textures; static batching).
- Rooms waking inside a scene (roomSleep's warm-up) were not measured on their own; the door walk
  includes the Physics Lab's rooms waking as its door opens. The warm-up's shadow passes now cover
  every depth-program kind (commit 8), which a waking room uses too.
- Targets: RTX "Continue → world playable ≤ 3 s" is met for the world loaded and lit (1.0–1.4 s
  everywhere) and for the overlay gone at Low (2.6–3.0 s), not at Medium in the Physics Lab (3.9 s).
  "No entry frame > 1 s on CPU 4×": 1.48–1.78 s medians (0.83–1.95 s single runs). "Doors: no frame
  > 50 ms on the RTX": one ~0.25–0.31 s frame remains (the GPU process compiling, above).
- The probe is a proxy: headless Edge, a DOM click for Continue; a phone's WebView not measured.
  It lives uncommitted in `probe-load/` of this worktree (`load.config.ts`, `load-entry.spec.ts`,
  `load-profile.spec.ts`, `recorder.ts`, `menu.ts`, `vite.prof.config.ts`).
