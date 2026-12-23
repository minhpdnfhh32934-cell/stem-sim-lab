# Phase N11 perf: Tier 1 of the weak-machine plan (2026-12-13)

Branch `feat/n11-perf1` (from `main` 960d7f5). The study this follows, its method and its ranked plan:
the N11 weak-machine report (`n11-perf-report.md`, kept with the session's notes; its "Tier 1 done"
section points here). This phase does its Tier 1 (items 1–4) and Tier 2 item 7.

Every number names its WebGL renderer. All numbers below are from this laptop's **AMD Radeon 610M**
(2 RDNA2 compute units), forced in Edge with `--use-adapter-luid=0,78697`:
`ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)`. "CPU 4×" is the
same GPU with Chrome's CPU throttling at 4 (CDP `Emulation.setCPUThrottlingRate`), a **proxy** for a
weak CPU, not a measurement of one. Nothing here was measured on SwiftShader.

## 1. What changed

| #   | Item                                                              | Where                                                                                                                                                  | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | GPU detection and defaults                                        | `render/qualityWatch.ts`, `render/RendererHost.ts`, `render/quality.ts`, `render/gpuFrameTime.ts`, one line in `WorldRenderer.makeWebgl` and `tooSlow` | `INTEGRATED_GPU` knows the Radeon 610M and 740M, the older Radeon R2–R7 Graphics and Intel's plain "Intel(R) Graphics"; `lowByDefault` gives the same answer **at boot** (RendererHost's WebGL 2 check, so the menu starts at Low too) and in the world renderer. The frame-rate watch also steps down when, two 5 s windows in a row, the 95th-percentile frame is over 30 ms or the GPU's median time a frame (timer queries) is over 16.7 ms. Medium gets Phase V's `maxPixelRatio: 1.5` and `shadowRateHz: 30` back. |
| 2   | Split the shared materials                                        | `render/instancedTwins.ts`, `render/finishes.ts`, `WorldRenderer.repaint`                                                                              | `Finishes.adopt` gives an instanced mesh the twin of a shared material (palette finishes and surfaces, entity paints, assemblies' shared looks, the glassware sheen) and a plain mesh its source, so three never re-derives a program for a draw of the other kind. Twins share the source's notes (userData), follow its colour and glow each frame, and are freed with it.                                                                                                                                             |
| 3   | Nothing heavy made ahead during a world entry; city pictures once | `ui/MainMenu.ts`, `ui/menuAhead.ts`, `ui/liveMenu.ts`, `wallpaper/Wallpaper.ts`, `render/city/sharedFetches.ts`, `render/city/CityView.ts`             | The menu's live background (the wallpaper and its city) neither starts nor stays once a world entry is under way (disposed when the transition covers the menu, its downloads aborted); the character page's idle pre-build stops at the entry and never starts at Low. While the city's models load, three's loader cache is on, so a picture several models share is fetched once. (The world renderer already loads its own city only in the hub's glass room.)                                                       |
| 4   | Rapier's WebAssembly as a file                                    | `vite.config.ts`, `physics/rapierWasmPlugin.ts`, `physics/rapierWasmSource.ts`                                                                         | A build-only Vite plugin takes the compat package's inlined WebAssembly out of its script into `assets/rapier_wasm3d_bg-<hash>.wasm`; the bindings' init gets it through `wasmSource`: streamed where served as `application/wasm`, validated bytes otherwise, and the base64 after all (its own chunk, fetched only then) where the file cannot be fetched.                                                                                                                                                             |
| 7   | Depth-only shadow maps                                            | `render/depthOnlyShadows.ts`, one line in `WorldRenderer.makeWebgl`                                                                                    | Once three has made a PCF shadow map's framebuffer, its unread RGBA8 colour texture is detached and shrunk to one texel through three's state cache; the depth texture (the shadows) is untouched. No three.js patch.                                                                                                                                                                                                                                                                                                    |

Commits (one per item, two follow-ups after measuring): 5091591 (1), 172daac (2), e2a4621 (3),
3a5110c (4), bb183ca (7), dc63ba9 (1, follow-up: GPU time and the 30 ms tail), 3518f9e (3, follow-up:
the live menu's downloads aborted). Not touched: `world/dormancy.ts`, `render/roomSleep.ts`, the
content JSON, `lightShow*`. `WorldRenderer.ts`: small local edits only (imports, `SOFTWARE_RENDERER`
moved to `qualityWatch.ts`, `tooSlow`'s reason, the repaint's comparison, two lines in `makeWebgl`).

## 2. How it was measured

The study's probe (Playwright 1.63, Microsoft Edge headless, 1280×720, pixel ratio 1, cold cache per
scenario; Continue from a save, 4 s settle, 6 s measured, the view held; uncapped: no vsync, no frame
limit, the game's cap off), on **production builds** (`vite build`, served by `vite preview` on port
5351), one build per state with the probe's throwaway hooks applied for the build only:

| State | Code                                |
| ----- | ----------------------------------- |
| S0    | `main` 960d7f5 (before)             |
| S1    | + item 1 (5091591)                  |
| S2    | + item 2                            |
| S3    | + item 3                            |
| S4    | + item 4                            |
| S5    | + item 7                            |
| S7    | + both follow-ups: the final branch |

Added to the probe for this phase: an `auto` tier (no preset stored: the game's own default), the
game's frame cap as an option, a calibration loop (a fixed JS loop timed in the page), the fetch
start of each file against the menu click, a no-detection build (watch test only), and PNG stills
compared in the page.

**How far to trust the numbers.** GPU-bound numbers (Medium and High on the 610M) repeated within
±10 %. CPU-bound ones (Low, ~970 draws) moved ±30 % between runs of the same build, and the CPU 4×
project far more: the same build's Physics Lab at Low ran 17–56 fps under it, while the calibration
loop always showed 4–5.5× (Chrome's throttling does not slow the frame's work as steadily as it slows
plain JS). Frame rates below are therefore single runs to be read as such; the deterministic results
(the default preset, materials, bytes fetched, GPU memory) carry the conclusions, and item 2's CPU
effect was measured by interleaved A/B runs (§3.2).

## 3. Results

### 3.1 Item 1: detection, the watch, Medium's caps

The Radeon 610M's default preset (`auto`: nothing stored), 610M D3D11, 1280×720:

| Scene         | S0: preset · fps · main ms · GPU ms (uncapped) | S1: preset · fps · main ms · GPU ms (uncapped) | S0 at the 60 fps cap, vsync on             | S1 at the 60 fps cap, vsync on |
| ------------- | ---------------------------------------------- | ---------------------------------------------- | ------------------------------------------ | ------------------------------ |
| Physics Lab   | Medium · 52.0 · 19.0 · 18.8                    | **Low** · 186.6 · 5.1 · 3.4                    | 47.0 fps (stayed at Medium)                | 60.0 fps (Low from the start)  |
| Hall          | Medium · 47.3 · 22.7 · 28.1                    | **Low** · 230.9 · 4.4 · 4.2                    | 59.9 fps (the watch stepped down to Low)   | 60.0 fps                       |
| Chemistry Lab | Medium · 43.0 · 22.8 · 22.6                    | **Low** · 313.3 · 3.1 · 2.9                    | 60.0 fps (stepped down to Low in this run) | 60.0 fps                       |

The menu: since the boot's WebGL check now names the GPU, the 610M starts at Low before the menu
too: the menu shows its still picture, not the live scene with its city (1.75 MB fetched for the
menu at Low against 2.32 MB at Medium, plus the city when the live scene builds).

**The frame-rate watch** (a build with detection off, so the 610M starts at Medium; vsync on, the
game's 60 fps cap, 21 s of play):

| Watch                                                    | Physics Lab                           | Hall                | Chemistry Lab                         |
| -------------------------------------------------------- | ------------------------------------- | ------------------- | ------------------------------------- |
| S0: the median under 40 fps                              | stayed Medium (47 fps)                | stepped down to Low | stepped down to Low                   |
| S1: + the 95th percentile over 25 ms                     | stayed Medium (53.7 fps, p95 22.8 ms) | Low                 | stayed Medium (53.0 fps, p95 22.5 ms) |
| Final: + p95 over 30 ms or the GPU's median over 16.7 ms | **Low**                               | Low                 | **Low**                               |

Headless Edge does not pace frames by a real screen's refresh, so the p95 rule could not be seen
working here; on a 60 Hz screen a GPU taking 18 ms shows 33.3 ms frames, which it catches. The unit
tests check it on paced intervals (60 Hz with a refresh missed one time in eight: steps down; a
healthy game at the 60 fps cap on 75 Hz and 144 Hz screens, 26.7 and 20.8 ms frames: never). The
25 ms first chosen would have stepped down that healthy 75 Hz case: hence 30 ms.

**Medium's pixel-ratio cap** on a 2× screen (Edge's `deviceScaleFactor: 2`), Physics Lab, Medium,
610M: drawing buffer 1280×720 → 960×540, GPU 18.2 → 11.3 ms, 53.8 → 86.4 fps. (Headless Edge
reports the canvas's device-pixel box in CSS pixels under this emulation, so both buffers are half a
real 2× screen's; the cap's share, 0.75 a side, 56 % of the pixels, is what it shows.)
`shadowRateHz: 30` changes nothing in a still view (cached maps, 0 redraws a second); it limits the
redraws while something moves.

### 3.2 Item 2: the shared materials

Physics Lab, the study's `n11-mixed` probe, 610M:

|                                                        | S1                     | S2 (and S3, S4, S5)      |
| ------------------------------------------------------ | ---------------------- | ------------------------ |
| Materials drawn by plain **and** instanced meshes, Low | **16** (on 841 meshes) | **0**                    |
| Same, Medium                                           | 16                     | **0**                    |
| Materials drawn (Low / Medium)                         | 319 / 320              | 335 / 336 (the 16 twins) |

Interleaved A/B (S1 and S2 served side by side, runs alternated, three each; medians), 610M:

| Physics Lab                                   | S1       | S2           | Change                                     |
| --------------------------------------------- | -------- | ------------ | ------------------------------------------ |
| Low: JS heap allocated a frame                | 0.302 MB | **0.193 MB** | **−36 %**                                  |
| Low: main-thread ms a frame                   | 8.23     | 7.62         | −7 % (within the runs' spread: 4.6–9.2 ms) |
| Medium: JS heap allocated a frame             | 0.661 MB | **0.491 MB** | **−26 %**                                  |
| Medium: main-thread ms a frame                | 18.0     | 18.5         | none (GPU-bound)                           |
| Low, CPU 4×: allocated a frame                | 0.408 MB | 0.244 MB     | −40 %                                      |
| Chemistry Lab, Low, CPU 4×: allocated a frame | 0.484 MB | 0.396 MB     | −18 %                                      |

(Main-thread time under CPU 4× was bimodal in both builds, 19–43 ms, so it is not compared.)

CPU profile of the steady view (the study's `n11-profile` on the dev server, unminified three.js;
port 5352; 610M; 6.5 s sampled): "before" is the final branch with items 2 and 3 reverted for the
run (`git revert --no-commit`, then `--abort`).

| Physics Lab                                         | Before                 | After     |
| --------------------------------------------------- | ---------------------- | --------- |
| Low: `getParameters` + program cache key, self time | 142 ms of 6505 (2.2 %) | **0**     |
| Medium: same                                        | 98 ms of 6601 (1.5 %)  | **0**     |
| Low / Medium: allocation in those stacks            | 7.7 / 5.4 MB/s         | **0 / 0** |

### 3.3 Item 3: what the menu makes ahead, the city's pictures

Bytes fetched (decoded) from page load to 2 s after the world shows, cold cache, 610M:

| Scene, preset         | S2                  | S3                      |
| --------------------- | ------------------- | ----------------------- |
| Physics Lab, Medium   | 26.33 MB, 128 files | **21.29 MB, 79 files**  |
| Chemistry Lab, Medium | 26.32 MB, 128 files | **21.29 MB, 80 files**  |
| Hall, Medium          | 41.12 MB, 204 files | **31.05 MB, 107 files** |
| Any scene, Low        | 10.67 MB            | 10.66 MB                |

The city's pictures are now fetched once each: `T_Street_Decals.png` 2 → 1, the brick's normal map
3 → 1, the metal-concrete normal map 5 → 1 (−5.0 MB at Medium). What remains at Medium in the labs
(7.8 MB: the three buildings' geometry and their pictures) is the **menu's live background**, not
the world: the live scene starts building after the menu's entrance, and its city's files start
~1.6 s after the probe's first click on the menu, while the world entry's own chunks start ~1.3 s
later (resource timing, S4 and S7). The world renderer loads its own city only in the hub's glass
room (it did before). Once an entry is under way the live background no longer starts, is disposed
as the transition covers the menu, and its downloads in flight are aborted (S7). A player who
presses Continue after the menu's entrance at Medium therefore still fetches the live scene's
city, at the menu; making the live scene wait longer would change the owner's menu (it fades in
over its still picture after the entrance), so it is left as a choice (§5). At Low (now every
detected iGPU, from the boot) the menu shows the still picture and fetches no city at all.

The character page's pre-build: at Low it no longer starts (no `CharacterStage` chunk fetched in any
Low run); at Medium it starts on the first pointer move at the menu and is stopped when the entry
begins. Long animation frames during the entry (Continue → world + 2 s), Physics Lab at Low:
3.8–4.5 s (S0–S2) → 2.0–2.7 s (S3–S5) on the 610M; 11–12.8 s → 7.0–7.7 s under CPU 4× (single runs).

The entry profile (the study's `n11-entry` on the dev server: sampled from 1.5 s after the menu shows,
through the clicks to Continue, to 3 s after the world shows; same before/after as above):

| Physics Lab                                          | Before   | After                                                  |
| ---------------------------------------------------- | -------- | ------------------------------------------------------ |
| Low: `CharacterStage.build` in the window            | 1,597 ms | **0**                                                  |
| Medium: `CharacterStage.build` in the window         | 1,054 ms | 671 ms (started at the menu, stopped at the entry)     |
| Medium: the live background's own code in the window | 337 ms   | 332 ms (built while the probe clicks through the menu) |

### 3.4 Item 4: Rapier's WebAssembly

|                                    | S3 (compat, inlined)                            | S4 (its own file)                                                                             |
| ---------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Rapier fetched per first entry     | `rapier-*.js` 4.13 MiB (1.57 gzip, 1.14 brotli) | `rapier-*.js` 0.21 MiB + `rapier_wasm3d_bg-*.wasm` 2.94 MiB (1.16 gzip, 0.84 brotli together) |
| Bytes fetched, any scene at Low    | 10.66 MB                                        | **9.68 MB**                                                                                   |
| Base64 decoded at each entry       | 4.1 MB of text                                  | none: compiled while it downloads (`instantiateStreaming`)                                    |
| The inline fallback chunk (4.1 MB) | –                                               | in `dist/`, never fetched in any run (only where the file cannot be had)                      |

Served correctly by: `vite preview` (`Content-Type: application/wasm`, checked with curl; the game
loaded Rapier from it in every S4–S7 run, no page error); the desktop app (`electron/main.mjs` serves
`dist-app/` with Vite's own preview server, the same server); the dev server and the unit tests keep
the compat package (the plugin is build-only). There is no Tauri or Android project in this repo to
check; a WebView serving the file with another type gets the checked bytes, one from disk (`file:`)
gets the inline copy.

### 3.5 Item 7: depth-only shadow maps

GPU memory estimate (texture allocations summed at the GL calls), 610M:

| Scene         | Medium: S4 → S5  | High: S4 → S5                                      |
| ------------- | ---------------- | -------------------------------------------------- |
| Physics Lab   | 222 → **158 MB** | 1300 → **1044 MB**                                 |
| Hall          | 290 → **226 MB** | 1562 → **1242 MB** (also the city sun's 4096² map) |
| Chemistry Lab | 323 → **259 MB** | 1514 → **1258 MB**                                 |

−64 MB at Medium and −256 MB at High, as the study computed. The shadows look the same: a still
of each scene at Medium (PNG, the same view 8 s after Continue) compared in the page, S4 against S5:
Physics and Chemistry Labs **identical** (0 of 921,600 pixels differ); the hall 6 pixels (S4 against
another S4 run: 2; something there moves). GPU time at High, single runs:
84 → 70 ms (Physics), 112 → 103 ms (hall), 87 → 70 ms (Chemistry).

### 3.6 Before and after, every scene

S0 (`main`) against S7 (this branch), each cell: fps · main-thread ms a frame · GPU ms a frame ·
MB fetched · texture MB (GPU estimate) · Continue → world (s). Renderer: 610M D3D11 (above);
"CPU 4×" the same with Chrome's CPU throttle (unsteady, §2). Single runs; uncapped; explicit presets
(the `auto` default is in §3.1).

| Renderer      | Scene         | Preset | S0                                    | S7                                    |
| ------------- | ------------- | ------ | ------------------------------------- | ------------------------------------- |
| 610M          | Physics Lab   | Low    | 137.3 · 7.0 · 4.0 · 10.7 · 82 · 6.8   | 73.8 · 13.0 · 5.5 · 9.7 · 82 · 7.8    |
| 610M          | Physics Lab   | Medium | 48.2 · 20.4 · 20.4 · 26.3 · 222 · 8.6 | 49.2 · 19.8 · 19.6 · 20.3 · 158 · 8.4 |
| 610M          | Hall          | Low    | 222.0 · 4.6 · 4.3 · 10.6 · 30 · 5.4   | 186.0 · 5.5 · 5.0 · 9.6 · 30 · 7.3    |
| 610M          | Hall          | Medium | 34.3 · 32.8 · 32.0 · 41.1 · 290 · 8.0 | 44.6 · 24.6 · 31.7 · 30.1 · 226 · 8.1 |
| 610M          | Chemistry Lab | Low    | 309.4 · 3.1 · 2.9 · 10.7 · 79 · 7.7   | 216.1 · 4.5 · 3.4 · 9.7 · 79 · 7.2    |
| 610M          | Chemistry Lab | Medium | 53.3 · 18.9 · 18.5 · 26.3 · 323 · 7.5 | 50.6 · 19.5 · 19.5 · 20.3 · 259 · 8.0 |
| 610M + CPU 4× | Physics Lab   | Low    | 47.1 · 20.4 · – · 10.7 · 82 · 10.4    | 43.5 · 22.2 · – · 9.7 · 82 · 10.3     |
| 610M + CPU 4× | Physics Lab   | Medium | 21.6 · 44.9 · – · 26.3 · 222 · 15.6   | 16.4 · 58.5 · – · 20.3 · 158 · 12.9   |
| 610M + CPU 4× | Hall          | Low    | 115.4 · 7.6 · – · 10.6 · 30 · 10.2    | 73.6 · 11.7 · – · 9.6 · 30 · 12.4     |
| 610M + CPU 4× | Hall          | Medium | 43.5 · 21.8 · – · 41.1 · 290 · 15.8   | 35.1 · 26.5 · – · 30.1 · 226 · 16.2   |
| 610M + CPU 4× | Chemistry Lab | Low    | 40.8 · 23.2 · – · 10.7 · 79 · 9.3     | 28.3 · 33.6 · – · 9.7 · 79 · 12.9     |
| 610M + CPU 4× | Chemistry Lab | Medium | 22.7 · 42.6 · – · 26.3 · 323 · 14.5   | 19.4 · 49.5 · – · 20.3 · 259 · 15.9   |

Fetched bytes and texture memory are the same in every run of a build; the frame rates are not.
The same scenarios run in every state (S0 to S7, 77 runs) spread like this at Low on the 610M:
Physics Lab 74–232 fps (4.2–13.0 ms main), Chemistry Lab 120–311 fps; at Medium 48–56 and 49–53 fps.
The S7 Low row sits at the slow end of that spread. The one per-frame addition after S5, the GPU
timer, was checked by an interleaved A/B with the probe's own timer queries off (so the game's run):
Physics Lab at Low, S5 102.7 fps / 9.37 ms main against S7 100.8 fps / 9.51 ms (medians of three);
at Medium 51.1 / 19.4 against 51.1 / 19.3. No cost that the runs can tell apart.

## 4. Tests

| Command                                                                                               | Result                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `npx tsc --noEmit`                                                                                    | PASS                                    |
| `npx vitest run --maxWorkers=2 --testTimeout=30000`                                                   | **PASS: 494 files, 6629 tests** (620 s) |
| `npx eslint` and `npx prettier --check` on the 28 changed or added TypeScript files and this document | PASS                                    |
| e2e suite (`npm run test:e2e`)                                                                        | NOT RUN (not asked for this phase)      |

39 new unit tests, dated 2026-12-13: detection patterns, the boot's default, the watch's tail and GPU
rules on paced intervals (`qualityWatch.test.ts`, `RendererHost.test.ts`); Medium's caps and no
material drawn both ways in any world scene at Low and Medium (`quality.test.ts`); the twins
(`instancedTwins.test.ts`); depth-only shadow maps on a stand-in renderer (`depthOnlyShadows.test.ts`);
the GPU timer on a stand-in context (`gpuFrameTime.test.ts`); Rapier's split against the installed
package and the source's fallbacks (`rapierWasmPlugin.test.ts`, `rapierWasmSource.test.ts`); the
city's fetch window (`sharedFetches.test.ts`); the menu's make-ahead rules (`menuAhead.test.ts`).
`propsWiring.test.ts` now reads a batch's material through its twin.

Measurement runs (production builds, headless Edge, 610M; probe kept outside the repo): 77 matrix
runs over S0–S7, the watch test, two interleaved A/B sets, 6 stills, 8 dev-server profiles. No page
error or console error in any run.

## 5. Limitations and next steps

- **The live menu's city** is still fetched by a player who presses Continue after the menu's
  entrance at Medium (§3.3). If wanted: build the live scene only after a few seconds at the menu
  without the Play pages open, or build its city last.
- **CPU 4× is not a steady proxy** in headless Edge here (§2); a real low-end laptop or phone
  remains the check that counts (the study's Tier 3 item 11).
- The p95 rule is verified on paced intervals in unit tests, not on a real 60 Hz screen.
- The non-compat `@dimforge/rapier3d` package was not used: it needs WebAssembly ESM integration,
  which Vite does not do without a plugin; the same split is had from the compat package's own
  bytes.
- Next (Tier 2 of the study): static batching per room and material (draws 968 → ~400 in the Physics
  Lab), a lighting budget for weak GPUs, dynamic resolution, a time-sliced scene build.

---

# Tier 2 (2026-12-13/14, branch `feat/n11-perf2`)

Branch `feat/n11-perf2` from `main` 4e77997 (the rebuilt Physics wing and Tier 1). The study's Tier 2
items 5 (static batching) and 6 (a light budget for weak GPUs, dynamic resolution), and one fix (C).
Every number names its renderer: the **Radeon 610M** is
`ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)` (forced with
`--use-adapter-luid=0,78697`), the **RTX** is
`ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D58) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
"CPU 4×" is Chrome's CPU throttle on the page (a proxy, not a weak CPU). Nothing here was measured
on SwiftShader.

## T2.1 What changed

| Item                     | Where                                                                                                                                                               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A** Static batching    | `render/decorBatches.ts`, `render/finishes.ts`, `render/shadowCache.ts`, a few lines in `WorldRenderer.ts`                                                          | At **Low**, where the browser has WEBGL_multi_draw (and `simlab.dev.staticBatches` is not `off`), decor is drawn per room in one `BatchedMesh` per material (and shadow flag and vertex layout): every part in that look of an item with at most four copies in the room (`BATCHED_COPIES`), whatever the item — decor items, the controls' trims, the bodies batched by their look. Items with more copies keep one instanced draw each (in a batch each copy is a sub-draw, which cost the page more: measured in the Biology hall); see-through parts keep theirs. A batch keeps three's instancing maths (the same 32-bit matrix, the same multiply), is never culled or sorted per instance (no work a frame), and is per room, so `RoomSleep` and door-gated visibility hide it with its room; one drawn again later is laid asleep or hidden with its room. A copy is pulled out (hidden, or a body drawn by its own view while focused, lit or outlined) by drawing it at no size in place, as before; a copy taken out frees its instance, one added takes a free one. Buildable room by room (`buildRoom`, `roomsOf`; `build` finishes the rest) for a load that spreads its work over frames. From **Medium up** decor is drawn instanced as before: batches drew their copies in their own order, not front to back, and a GPU shading the room lights paid for the overdraw (Biology hall +6.6 ms, hall +6.7 ms of GPU a frame on the 610M). Batches draw a twin of every look they hold (a third program kind, as Tier 1's instanced twins); the shadow cache sees a batch's instances change. Decor meshes and the views of bodies physics moves (asleep nearly always) keep their matrices until something changes them (`stillMatrices.ts`). |
| **B** Light budget       | `render/quality.ts` (`LightBudget`, `FULL_LIGHTS`, `LITE_LIGHTS`, `lightBudget`), `render/roomLights.ts` (`budget`), `WorldRenderer.applyQuality`/`placeRoomLights` | **Medium on processor graphics** (`INTEGRATED_GPU`; not a software renderer) draws a lite budget of the room light pool: 2 key spots, the first alone casting, and 6 other spots (was 4 + 8, all 4 keys casting): 8 spots and 1 shadow lookup a pixel instead of 12 and 4. Every lab's own lights still fit (Chemistry 1 + 6, Biology with its annex and the Physics wing 2 + 6: checked by a test over the content); the casting key is the player's room's, following the player; a neighbour seen through an open door may lose fills. The developer preference `simlab.dev.lightBudget` = `full` / `lite` forces either.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **B** Dynamic resolution | `render/dynamicResolution.ts`, `render/gpuFrameTime.ts`, `WorldRenderer.followResolution`/`resize`                                                                  | From **Medium up** on a GPU (not a software renderer, not WebGPU), while playing: when the GPU's median time a frame (timer queries) stays over 90 % of the frame budget (16.7 ms, or the cap's) for two half-second windows, the drawing buffer shrinks a step (0.85, then 0.7 a side); it grows back only when the step above is predicted to fit under 75 % of the budget for six windows (doubled after a step up undone soon after). A preset or scene change starts again at the full buffer. The GPU timer now drops a frame one of whose renders went untimed (its sum was a part of its time: on the 610M, uncapped, a third of the hall's frames read 4 ms of 20). `simlab.dev.dynamicResolution` = `off` turns it off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **C** Door-frame trim    | `world/dormancy.ts` (`footprintOf`, `sharedWall`, `wallShown`), `DecorBatches.add(…, shared)`, `WorldRenderer.showWalls`/`objectsOf`                                | Decor whose footprint reaches into the floor of two rooms of its scene (in the shipped content exactly the wing's three doorway frames) is batched apart, left out of either room's sleep, and shown while either room is drawn (on a change of the rooms drawn). From inside Kinematics with its door shut, the doorway's inner trim is drawn again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Commits: 75259d6 (C), b2c797b (A), e13e7c7 (A: items of more than four copies instanced), a692d14
(A: Low only; twins of every batched look), 9281a46 (B), 090b6a4 (A: only with WEBGL_multi_draw;
`simlab.dev.staticBatches` = `off` turns batches off). Not touched: `e2e/`, content JSON,
`world/SceneManager.ts`. (9281a46's message quotes vsync frame rates of an earlier build, with batches
at Medium too and the GPU timer before its fix; the final build's are in T2.4.)
`WorldRenderer.ts`: local edits only (the decor wiring, the light budget, the dynamic resolution, the
shared-wall trim).

## T2.2 How it was measured

The study's probe (kept outside the repo), on production builds served by `vite preview` (ports
5381–5383): Playwright 1.63, Microsoft Edge headless, 1280×720, pixel ratio 1, a cold cache per run,
Continue from a save, 4 s settle, 6 s measured, the view held; uncapped (no vsync, no frame limit,
the game's cap off) unless "vsync" says otherwise. New for Tier 2:

- **Views** (saves of the current version): the wing's **gallery** from its west end, down its length;
  **Kinematics** from 2.9 m inside its shut door, down the room (the gallery hidden); **Kinematics door**,
  inside Kinematics looking back at its shut door (item C); **Electricity** across its benches (the
  wing's busiest room, 204 placements); the **hall** from its spawn; **Chemistry** (the study's view);
  **Biology** from its spawn, down the hall.
- **Draw calls** counted at the GL calls as before; a `WEBGL_multi_draw` call counts as **one** draw
  call, its sub-draws reported apart.
- **Builds:** _base_ = `main` 4e77997; _final_ = this branch; plus the same final build with
  `simlab.dev.staticBatches` = `off` / on, and `simlab.dev.lightBudget` / `simlab.dev.dynamicResolution`
  to isolate B's two parts. Runs of the compared builds interleaved, medians.
- **Stills:** PNG of the canvas 8 s after Continue, on the RTX (fast to load High's textures), compared
  pixel by pixel in the page; two runs of _base_ give the noise floor.

**How far to trust the numbers.** As in Tier 1, uncapped runs at Low on the 610M spread ±30 % between
runs of one build (its frames block on the GPU's queue, so "main ms" holds GPU waits), and CPU 4× far
more: its runs are bimodal (the same build 51 or 108 fps in the gallery). Another agent's probes ran
on this laptop during some of these runs. The deterministic results (draw calls, objects, pixels)
and the same-build A/B carry the conclusions; single numbers are single runs.

## T2.3 Item A: static batching

**Draw calls a frame at Low** (deterministic; Radeon 610M, the same on the RTX), and the scene:

| View                  | Draw calls: base → final | Sub-draws inside the final multi-draw calls |
| --------------------- | ------------------------ | ------------------------------------------- |
| Gallery               | 86 → 89                  | (26)                                        |
| Kinematics            | 161 → **124**            | (110)                                       |
| Electricity (busiest) | 345 → **262**            | (305)                                       |
| Hall                  | 152 → **121**            | (133)                                       |
| Chemistry             | 154 → 154                | (35)                                        |
| Biology               | 286 → 264                | (61)                                        |

| Scene (Low)  | Instanced meshes: base → final                   | Static batches (copies held) | Scene objects |
| ------------ | ------------------------------------------------ | ---------------------------- | ------------- |
| Physics wing | 359 (197 drawing one copy, 130 two to four) → 47 | 122 (492)                    | 1536 → 1351   |
| Hall         | 93 → 10                                          | 43 (138)                     | 574 → 534     |
| Chemistry    | 79 → 33                                          | 32 (65)                      | 1678 → 1664   |
| Biology      | 123 → 49                                         | 45 (102)                     | 1415 → 1386   |

The busiest view was already under the ~450 budget before this branch (the wing's rebuild and
door-gated visibility took the old Physics Lab's 968 to 86–345 a view); batching takes it to 262.

**Static batches off and on in one build** (final build, `simlab.dev.staticBatches`; Radeon 610M, Low,
uncapped; interleaved, two runs each, medians):

| View        | fps off → on          | main ms off → on | GPU ms off → on |
| ----------- | --------------------- | ---------------- | --------------- |
| Gallery     | 319 → 356             | 3.10 → 3.00      | 2.92 → 2.82     |
| Kinematics  | 332 → **421** (+27 %) | 3.27 → 2.50      | 3.04 → 2.31     |
| Electricity | 303 → **394** (+30 %) | 3.45 → 2.72      | 3.22 → 2.51     |
| Hall        | 218 → 221             | 5.05 → 4.85      | 4.76 → 4.60     |
| Chemistry   | 281 → 283             | 3.74 → 3.78      | 3.50 → 3.67     |
| Biology     | 200 → **160** (−20 %) | 5.87 → 6.61      | 4.23 → 4.72     |

The longest frame of the entry (Continue → world + 2 s) is the same either way (e.g. Electricity
1269 / 750 ms off, 762 / 661 ms on). **CPU 4×**, same build off → on, the fps of each run: Kinematics 82, 60 → 57, 97; Electricity 55, 52 →
48, 72; the hall 77, 88 → 83, 224; Biology 42, 104 → 40, 50. The runs are bimodal: no separation.

**Base (`main`) against the final branch** (A, B and C together; interleaved, three runs each, medians):

| View        | RTX, Low: fps (main ms) base → final | 610M, Low: fps base → final | 610M + CPU 4×, Low: fps of each run, base → final |
| ----------- | ------------------------------------ | --------------------------- | ------------------------------------------------- |
| Gallery     | 1018 (0.87) → 1125 (0.78)            | 282 → 257                   | 51, 108 → 62, 63                                  |
| Kinematics  | 848 (1.06) → 865 (1.04)              | 286 → 305                   | 43, 76 → 54, 65                                   |
| Electricity | 575 (1.62) → 588 (1.57)              | 269 → 238                   | 35, 62 → 55, 51                                   |
| Hall        | 1262 (0.69) → 1259 (0.69)            | 189 → 178                   | 51, 118 → 85, 89                                  |
| Chemistry   | 453 (2.07) → 446 (2.11)              | 217 → 170                   | 30, 38 → 44, 38                                   |
| Biology     | 436 (2.15) → 461 (2.04)              | 131 → 118                   | 35, 37 → 106, 41                                  |

On the RTX (where the GPU never holds the page up, so main ms is CPU work) the frame is the same
within the runs' spread; across the two builds on the 610M the spread (±30 %) hides the same-build
gains of the table above; CPU 4× does not separate the builds. **The target of twice the frame rate
under 610M + CPU 4× at Low is not met**: the draw calls are no longer what holds a frame back at
Low. The study's profile shape still holds after batching (Kinematics, Low, dev server, 610M): three's
matrix update and scene walk over all of the wing's ~1350 objects (hidden and sleeping rooms too) are
~35 % of the frame, the draw submission ~25 %, the rest the game's systems.

**Medium:** an earlier build batched at Medium too (one run each, 610M, GPU ms a frame): Kinematics
18.9 → 13.8, Chemistry 25.3 → 23.2, Electricity 14.4 → 14.5, but **Biology 23.5 → 30.1 and the hall
25.3 → 32.0**: a batch draws its copies in its own order, where three sorts separate meshes of one
material front to back, and with Medium's lights the overdraw costs more than the draws saved. From
Medium up decor is drawn instanced as before (the final build's Medium is the base's: T2.4, "full").
Two fixes came of the measurements: items of more than four copies keep their instanced draw (each
copy in a batch is a sub-draw: the Biology hall's main thread 6.9 against 5.5 ms with its many-copy
decor batched, dev server), and a batch draws a twin of every look it holds (a control's trim drawn by
batches and instanced meshes had made three derive its program on each switch).

**Pictures** (RTX, final against base; base against a second base run in brackets: the noise):

| View            | Low: pixels differing (of 921,600), max difference | Medium                     | High: pixels over 8 levels |
| --------------- | -------------------------------------------------- | -------------------------- | -------------------------- |
| Gallery         | 4, max 1 (4, max 1)                                | 3, max 1 (3)               | 2412 (2583)                |
| Kinematics      | **2, max 39** (1, max 1)                           | 0 (0)                      | 6937 (6859)                |
| Electricity     | 0 (0)                                              | 0 (0)                      | 3365 (3502)                |
| Hall            | 17, max 47 (17, max 47)                            | 4854, max 1 (3043, max 54) | 4894 (7384)                |
| Chemistry       | 11, max 1 (8, max 1)                               | 10, max 1 (5, max 1)       | 7588 (6775)                |
| Biology         | 6, max 1 (6, max 1)                                | 10, max 13 (15, max 13)    | 5103 (11547)               |
| Kinematics door | 44,755: **the doorway's frame, item C**            | 44,755 (C)                 | 44,271 (C)                 |

Batching changes no picture but two pixels at Low (in Kinematics, against both base runs); Medium is
unchanged; High differs between any two runs (its post chain: 168k–702k pixels by a level or more),
the final build within that noise.

## T2.4 Item B: the light budget and dynamic resolution

**GPU time a frame at Medium** (Radeon 610M, uncapped, one run each; "full" = the final build with
the lite budget and the dynamic resolution off, i.e. Medium as before):

| View        | base             | full | lite          | lite + dynamic resolution |
| ----------- | ---------------- | ---- | ------------- | ------------------------- |
| Kinematics  | 14.8 ms (63 fps) | 14.5 | **11.4** (77) | 10.3 (94)                 |
| Electricity | 16.0 (59)        | 17.2 | **10.2** (95) | 9.9 (99)                  |
| Chemistry   | 26.7 (37)        | 24.2 | **19.6** (54) | 18.2 (50)                 |
| Biology     | 23.7 (32)        | 22.5 | **20.8** (41) | 14.1 (57)                 |
| Hall        | 27.8 (38)        | 28.3 | **19.9** (53) | 24.8 (45)                 |

The lite budget: −12 % (Biology) to −41 % (Electricity) of the GPU frame against "full". **Its
pictures are the same**: stills at Medium on the 610M, lite against full (dynamic resolution off),
Chemistry and Kinematics: **0 of 921,600 pixels differ** (those views see one room's lights; the slots
dropped were dark or a second room's). The dynamic resolution's column moves within a run (it steps
while measured, uncapped); its effect shows at a real display's pacing:

**vsync and the game's 60 fps cap** (as a player has it; Radeon 610M, Medium, 10 s measured, one run
each), base → final:

| View        | fps             | frame p95      | frames over 33 ms |
| ----------- | --------------- | -------------- | ----------------- |
| Kinematics  | 55.4 → **60.0** | 27.9 → 20.0 ms | 5 → 0             |
| Electricity | 59.8 → **60.0** | 20.0 → 19.9    | 0 → 0             |
| Chemistry   | 39.5 → **59.9** | 29.0 → 20.0    | 0 → 0             |
| Biology     | 30.4 → **60.0** | 38.2 → 19.9    | 124 → 0           |
| Hall        | 32.9 → **60.0** | 34.2 → 19.9    | 51 → 0            |

**Targets met: the labs at 60 fps, the hall at 60 (≥ 45 asked).** The drawing buffer was seen stepping
1280×720 → 1088×612 → 896×504 within ~10 s in the hall and Chemistry (uncapped). Before the GPU
timer's fix the hall never stepped down uncapped: a third of its frames were handed on as 4 ms of their
20 (a render left untimed with every query in flight).

## T2.5 Item C: the doorway's frame from inside a shut room

Kinematics door view (inside Kinematics, its door shut, the gallery hidden): the frame's jambs,
header, light strip and side lights are drawn again (44,755 pixels, at Low, Medium and High); every
other view is unchanged (T2.3's pixel table). The three frames of the wing are the only decor the
rule finds in a shared wall (a test over the content).

## T2.6 Tests

| Command                                                                                   | Result                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `npx tsc --noEmit`                                                                        | PASS                                                |
| `npx vitest run --maxWorkers=2 --testTimeout=30000`                                       | **PASS: 501 files, 6749 tests** (537 s, on 090b6a4) |
| `npx eslint` and `npx prettier --check` on the changed TypeScript files and this document | PASS                                                |
| `npx vite build`                                                                          | PASS (exit 0; the usual chunk-size warning)         |
| e2e suite                                                                                 | NOT RUN (not asked; another agent rewrites `e2e/`)  |

New unit tests, dated 2026-12-13: shared walls (`dormancy.test.ts`: the wing's frames and only them,
footprints, the either-room rule; `decorBatches.test.ts`: the batch apart); static batches
(`decorBatches.test.ts`: one batch per room and material, many-copy items and see-through parts kept
instanced, per-room build and hide, hide and pull-out in place, take out / add in place and the rebuild
when full, the mode switch and disposal, layouts and looks; `shadowCache.test.ts`; `instancedTwins.test.ts`:
batched twins); the light budget (`quality.test.ts`: by preset and GPU, every world scene's lights
within lite, the renderer laying it; `roomLights.test.ts`: slots drawn and casting, the first key
casting, the last lights left out); dynamic resolution (`dynamicResolution.test.ts`: hysteresis, no
see-saw, a single slow window, growing back, a step up undone doubling the wait, reset, a capped budget;
`quality.test.ts`: the renderer's resize; `gpuFrameTime.test.ts`: a partly timed frame dropped). The
renderer's decor wiring tests (`propsWiring.test.ts`) now run at Medium (instanced) and Low (batched),
and the no-mixed-materials check at Low with batches off and on.

## T2.7 Limitations and next steps

- **Twice the frame rate under CPU 4× at Low: not reached.** After the wing's rebuild the views draw
  86–345 calls, and the frame's CPU time is mostly three's matrix update and scene walk over every
  resident object, hidden rooms included. Next: rooms as their own groups, made invisible (not only
  moved to another layer) while hidden or asleep, so three skips them in its walk; a still subtree's
  matrices skipped as a whole.
- **Biology loses with batches at Low** (−20 % fps on the 610M, same-build A/B); not explained yet
  (suspects: the room-wide batches of its large decor, drawn whole and unsorted). The developer
  preference `simlab.dev.staticBatches` = `off` turns batches off for a check on a real device.
- **Static batches at Low only**; from Medium up the overdraw of unsorted batches cost more than the
  draws saved.
- **The lite budget** shadows only the player's room's key: a second lit room seen through an open
  door (the wing's gallery between Kinematics and Electricity) shows its key's light without its
  shadows; a neighbour scene seen through a door may lose fills. Not reviewed by eye on the game's
  own screens yet (stills of two views compared: identical).
- **Dynamic resolution** needs GPU timer queries (Chrome/Edge on Windows have them; Firefox and Safari
  may not, WebGPU has none here); off at Low and on software renderers (the e2e suite's pictures stay as
  drawn).
- **For the load work (P3):** `DecorBatches.buildRoom` / `roomsOf` build one room's batches at a time
  (`build` finishes the rest); the renderer still builds a scene's decor in one go on `SceneLoaded`.
- A real low-end laptop or phone remains the check that counts (the CPU 4× proxy is bimodal here).

---

# Round 4 (2026-12-14, branch `feat/n11-perf4`)

Branch `feat/n11-perf4` from `main` 0c79711 (the rebuilt wing, door-gated visibility, Tiers 1–2, the
start-up and entry loading). Four items, in the order asked. Every number names its renderer: the
**RTX** is `ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D58) Direct3D11 vs_5_0 ps_5_0,
D3D11)`, the **610M** `ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)`
(forced with `--use-adapter-luid=0,78697`); "CPU 4×" is Chrome's CPU throttle on the page (a proxy).
The e2e lane runs headless on the RTX at the game's default preset there (**Medium**). Nothing here
was measured on SwiftShader.

Commits: 4e31bfd (1), e38557e (2), b5c4726 (4); item 3 changed no code (below).

## R4.1 The two e2e failures (fix 1)

Both failed on `main` 0c79711, and neither came from the static batches: the lane runs at Medium on
the RTX, where decor is instanced. `resources` failed the same way on a3c1991, before the perf2
merge (run here: hub[1], draws 225 → 136); `room-sleep` passed there by chance.

- **resources, "still changing 10 frames after arrival"**: the arrival's two readings differed only
  in `draws`, 136 or 225 in the same still view of the hub. Per-frame draws in that view (probe):
  every 7th frame drew 89 more — a key light's shadow map drawn again, caused (debug panel) by a
  person's `body-shadow` moving: at Medium a map is drawn again (30 times a second at most) whenever
  someone in a lit room moves, so one frame's draws said when the last map was drawn. The spec now
  reads the least draws of 6 frames (the view's own); the GL object counts are read as before.
- **room-sleep, "five wakes and sleeps"**: its stops, 10 m and 4.6 m from the booth's door, are 7.00
  m from Kinematics' door (its wake distance, exactly) and ~9 m from the gallery's (its sleep
  distance) once the walk's 0–0.6 m overshoot is added. So Kinematics (~555 buffers) woke or not, and
  its warm-up was or was not done, at either reading: the "leak" between cycles was a whole room. The
  stops are now 9.1 m and 6 m (Kinematics 7.2–7.8 and 10.8 m from its door, asleep throughout; the
  gallery 3.5–4.1 and 7.2–7.8 m from its door, awake and hidden), each reading waits for the player
  to stop and nothing to be waking, and the rooms' states are checked. Five cycles (RTX, dev
  server), final branch: asleep 2139, 1995, 1995, 1995, 1995 buffers, awake 2143 × 5 (another run,
  at fix 2: 1825, 1757 × 4 and 1905 × 5: what was made ahead before the cycles differs from run to
  run). No leak: the counts repeat from the second cycle on.
- **Shadow cache** (`shadowCache.ts`): a skeleton's bones now change a map only past 5 mm of a joint's
  place or 0.01 of its axes (was 0.1 mm for everything). An actor breathes (`actor.ts`: the chest
  ±0.02 rad, head and hands ±7–8 mm), which redrew the key light's whole map up to 30 times a second
  at Medium and every frame from High up, for a shadow moved by about a texel. Hub at Medium, standing
  still after turning to the teacher, RTX: 5.9 and 6.7 → 2.7 and 3.0 maps drawn a second (two
  pairs; what the teacher does varies). Unit test: one breath at 60 frames a second, 228 maps → at
  most 8; a nod still draws at once.

## R4.2 Rooms not drawn leave three's walk (fix 2)

Rooms asleep or hidden behind a shut door stood on `ASLEEP_LAYER`, but every frame three still updated
their matrices and walked them for its render lists and shadow passes (and the shadow cache walked
them too). `OutOfWalk` (`outOfWalk.ts`) shows three, between the start and the end of the frame's
renders, each parent's child list without the roots of those rooms — the swap `effectsPass.ts` makes
for a glass mesh's children — and puts the parent's own list back after. The scene graph is not
changed: outside that window every traversal (the room sleep's buffer accounting, a preset's
finishes, the warm-up's compile) sees everything, and an owner's `add`/`remove` (from inside a render
too) go to the parent's own list. `RoomSleep` takes a room's roots out when it falls asleep or is
hidden, and puts them back as its warm-up starts (the warm-up draws them) or on the very frame it is
shown (door-gated visibility stays instant: unit-tested, and the doors and room-sleep specs pass).
There is no walk window while a warm-up runs. Physics and the simulation are untouched.

Same production build, the window off (a probe-only switch) against on, interleaved, Low, medians of
3 runs (fps · CPU ms of the page's frame callbacks):

| View        | 610M + CPU 4×: off → on | RTX + CPU 4×: off → on (CPU-bound)  |
| ----------- | ----------------------- | ----------------------------------- |
| Kinematics  | 172 · 5.30 → 178 · 5.10 | 180 · 5.10 → **211 · 4.20** (−18 %) |
| Gallery     | 186 · 5.00 → 215 · 4.30 | 225 · 4.00 → **290 · 3.00** (−25 %) |
| Electricity | –                       | 136 · 6.60 → **153 · 6.00** (−9 %)  |
| Hall        | 216 · 3.20 → 218 · 3.20 | 272 · 2.70 → 269 · 2.70             |
| Chemistry   | 107 · 8.50 → 104 · 9.00 | 127 · 7.20 → 132 · 7.00             |
| Biology     | 116 · 7.80 → 119 · 7.60 | 137 · 6.60 → 148 · 6.10             |

The wing gains (most of its objects are in rooms not drawn from any one view); the hall, Chemistry
and Biology have few such rooms and do not change beyond the runs' spread. On the 610M the views at
Low are GPU-bound near 216 fps (the hall, the gallery: "CPU ms" there holds the GPU wait), and its
CPU 4× runs spread more (Kinematics off 4.2–12.5 ms), so the RTX + CPU 4× column is the clean CPU
measure.

## R4.3 Biology with static batches (item 3: not reproduced, no change)

Tier 2 reported Biology −20 % at Low with static batches (610M, same build). On this branch the same
A/B (`simlab.dev.staticBatches` = `off` against on, same production build, interleaved):

| Renderer, Low | Biology off → on                                                           | Electricity off → on | Kinematics off → on |
| ------------- | -------------------------------------------------------------------------- | -------------------- | ------------------- |
| 610M          | 201 · 4.90 → 200 · 4.95 (fps · ms; runs 201,201 / 202,199)                 | 323 → **394** fps    | 353 → **422** fps   |
| 610M + CPU 4× | 119 · 7.70 → 123 · 7.45                                                    | 121 → 137            | 180 → 186           |
| RTX + CPU 4×  | 142 · 6.40 → 145 · 6.25 (4 pairs; 2 earlier pairs 145 · 6.35 → 134 · 6.80) | 149 → 155            | 218 → 220           |

and a CPU profile of the Biology view (dev server, RTX + CPU 4×, two pairs) shows the same frame (7.63
and 8.13 ms off, 7.67 and 7.85 ms on) with no batch-specific cost (`multiDrawElementsWEBGL` 54 µs a
frame). Tier 2's own raw runs explain the figure: Biology "off" ran at 164 and 200 fps and "on" at
160 and 146 on a machine other agents were loading — a spread as large as the effect. What Biology
does show is that batching buys little there: 29 of its 45 batches hold one instance (draw calls 286 →
264). Batches holding fewer than 2 or 3 instances were tried as instanced draws instead (a
`minBatched` rule): Biology unchanged (202 and 201 fps), Electricity 394 → 379 fps, so it was dropped.
Batch groups by size at Low (instances: count): wing 1:71 2:9 3:15 4:10 … (127 batches), hall 1:20 …
(43), Chemistry 1:23 … (32), Biology 1:29 2:4 3:1 4:7 … (45).

## R4.4 The door's long frame (fix 4)

Walking up to the hub's Physics door, on this branch the long frame was at **Medium** only: 224–231 ms,
~0.25 s before the attach settled, with the program of the wing's **coming-soon sign** (a lit, mapped,
emissive `MeshStandardMaterial`) linked inside that frame — found by listing, frame by frame, the
objects whose program was new. The scene's views and decor were already held out of sight until
compiled (`precompile`), the signs (`ComingSoonSigns`) and `ExperimentView`'s station marks (a
launcher's trail, its LineBasicMaterial linked in-frame just after) were not. Everything made for a room
of a scene being attached, from `SceneAttaching` until its precompile, now goes through
`holdForAttach` (PENDING_LAYER), and is compiled and warmed with the rest.

Hub → Physics door (the loading probe's door scenario: 7 m from the door, walk, E, walk through),
production builds, before = fix 2, after = fix 4, interleaved, 3 runs each, RTX:

| Tier   | Approach: longest frame (ms)   | Frames > 50 ms    | Programs linked in a frame     | Through the door: longest |
| ------ | ------------------------------ | ----------------- | ------------------------------ | ------------------------- |
| Medium | 224, 227, 231 → **53, 56, 51** | 2, 2, 2 → 1, 1, 1 | 3 → 1 (a shadow depth program) | 12–23 → 11–25 ms          |
| Low    | 51, 43, 55 → 56, 49, 52        | 1, 0, 1 → 1, 0, 1 | 2 → 0                          | 10–11 → 10–11 ms          |

The 0.25–0.31 s frame of the loading report is gone at both tiers (at Low it had already gone before
this fix). What is left is one frame of 49–59 ms during the attached scene's first draws (its long
animation frame lists no script: GPU-process work for the warm-up's batch), as before at Low.

## R4.5 Tests

| Command                                                                                   | Result                                      |
| ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| `npx tsc --noEmit`                                                                        | PASS                                        |
| `npx vitest run --maxWorkers=2 --testTimeout=30000`                                       | **PASS: 512 files, 6809 tests** (434 s)     |
| `npx eslint` and `npx prettier --check` on the changed TypeScript files and this document | PASS                                        |
| `npx vite build` (into a scratch `--outDir`)                                              | PASS (exit 0; the usual chunk-size warning) |
| e2e, lane runner (RTX headless, dev server on 5401; `--prod`: production build)           | see below                                   |

e2e runs on the final branch (lane runner, one at a time, RTX headless D3D11; counts only, no timings):

| Run                   | Specs                                                       | Result                                                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| p4-final1             | resources, room-sleep (5), doors, draw-calls                | **PASS 24/24**                                                                                                                                                                                                                       |
| p4-final2 (`--timed`) | game (3), grab                                              | **PASS 4/4**                                                                                                                                                                                                                         |
| p4-final3             | measuring-speed, ohms-law, free-fall, projectile-by-hand    | **PASS 4/4**                                                                                                                                                                                                                         |
| p4-final4             | circuit-bench, teacher-demo, multiplayer-world, wall-screen | **PASS 10/10**                                                                                                                                                                                                                       |
| p4-final5 (`--prod`)  | production                                                  | FAIL 0/1: 71 console errors `THREE.GLTFLoader: Couldn't load texture …` (the hub city's textures, which the menu's live background loads at Medium; this branch does not touch the menu or the city). Rerun **p4-final5b: PASS 1/1** |

Earlier on this branch: p4-fix1a (resources, room-sleep) PASS 6/6 after fix 1; p4-fix2a (room-sleep,
doors, draw-calls, resources) PASS 24/24 after fix 2.

New unit tests, dated 2026-12-14: `shadowCache.test.ts` (a person breathing draws the map a few times
a breath, a gesture at once); `outOfWalk.test.ts` (4: the walk without the roots, the graph whole
outside it, matrices brought up to date when back, an owner's add/remove inside and outside a draw,
no allocation a frame, idempotent leave/join); `roomSleep.test.ts` (2: asleep/hidden out of the walk,
waking/shown back at once, adopted with its room, forgotten; a hidden room walked again on the frame
its leaf opens); `WorldRenderer.test.ts` (what is made for a scene being attached held until its
precompile, then shown; not held elsewhere or later). The e2e specs changed: `resources.spec.ts` (the
draws read as the least of 6 frames), `room-sleep.spec.ts` (the five cycles' stops, settling, the
rooms' states checked).

Probes (kept outside the repo, like the earlier rounds'): `probe4/p4-frame.spec.ts` (steady frames
per view and build or storage variant, interleaved: the page's frame-callback CPU time, draw calls,
sub-draws, triangles), `probe4/p4-prof.spec.ts` (CPU profile of a view), the loading probe's door
scenario and a traced variant, and throwaway dev-server specs (per-frame draws and shadow causes,
room-sleep cycles in detail, the objects whose program is new in a frame, batch groups by size).

## R4.6 Limitations and next steps

- **One ~50–59 ms frame** remains on the walk to a lab's door (RTX, both tiers), during the attached
  scene's first draws: no script in it (GPU-process work for a warm-up batch). Smaller warm-up
  batches or texture budgets (`WARM_BATCH`, `WARM_BYTES`) are the next thing to try; not measured here.
- **Medium: one shadow depth program** still links inside a frame on that walk (~950 ms in, after
  the fix): a depth-program kind the warm-up's shadow passes do not cover yet.
- **Biology**: no regression to fix on this branch (R4.3); its batches are mostly single instances,
  so batching gains little there either way.
- **Room sleep frees less at its first sleep** after a load than later: the five cycles read 2139
  buffers with the booth asleep the first time, 1995 from the second on (awake 2143 each time; RTX).
  Objects made ahead keep some of the booth's geometries in use at first. Not a leak (the counts
  repeat), not changed.
- The 610M with the CPU slowed 4× is GPU-bound at Low in the lighter views; the clean CPU figures are
  the RTX ones with the CPU slowed 4×. A real weak laptop remains the check that counts.

# High gets Ultra's effects (2026-12-14, branch `feat/n11-high`)

Owner, 2026-12-14: "Đầu tư ở phần đồ họa high đi, các hiệu ứng ở ultra sẽ có ở high nhưng riêng
texture và đổ bóng cực nặng ở ultra thì không xuống." Ultra's effects come down to High; its textures
and its heaviest shadows stay Ultra's. Branch `feat/n11-high` from `main` 8d4e6cc; commit b27690f.

## H.1 What changed

`QUALITY.high` (quality.ts), before and after; Ultra unchanged:

| Flag           | High before | High after | Ultra | What it is                                                           |
| -------------- | ----------- | ---------- | ----- | -------------------------------------------------------------------- |
| `grade`        | false       | **true**   | true  | the room's colour grade pass (postLook.ts)                           |
| `motion`       | false       | **true**   | true  | hair and clothes follow bodies (body/motion.ts)                      |
| `effects`      | false       | **true**   | true  | refracting glass, soft particles, steam's mist (effectsPass.ts)      |
| `liquids`      | false       | **true**   | true  | the meniscus rim and ripples (ContainerView.ts)                      |
| `aoSamples`    | 16          | **24**     | 24    | GTAO samples a pixel                                                 |
| `wear`         | false       | false      | true  | Max's texture set: wear.png on surfaces, now also fabric.png (below) |
| `shadowRadius` | 4           | 4          | 6     | the 12-tap penumbra (shadowTaps.ts)                                  |

Ultra-only effects outside `QualityConfig`, found by `'ultra'` in `src`:

- **The capacitor flash** (capacitorBlast.ts): its physical look (a tenth of the light,
  `FLASH_ULTRA`, and a third of the core, 0.35) now at High and Ultra (`highOrMore`).
- **The fire's billowing smoke** (fireView.ts `soot`, Max's smoke lit by its flames): High too.
- Left as they are: the per-preset particle **counts** (fire, capacitor shreds, breach, the
  emergency's water), a quantity scale per level rather than an effect; the periodic board's
  texels per metre (a texture density).

**The cloth's weave.** `motion` used to load `max/textures/fabric.png` (2.3 MB) with the motion.
The weave is one of Max's textures, so it stays Ultra's: it follows `wear` now
(`Actor.setMotion(motion, wear)`). The clothes' programs always carry the weave's code behind a
uniform (`uFabricOn`, the texture bound or none), so a change between High and Ultra swaps it without
compiling again; at High no texture is fetched or read.

**Settings.** High's and Ultra's dialog intros and the levels' hints (en, vi) say what each has:
High "…and Ultra's effects: glass that bends light, liquids in detail, hair and clothes that move
and each room's colour grade"; Ultra "everything High draws, and the heaviest detail on top: worn
surfaces…, woven cloth… and the softest shadows". The minimum against this computer is unchanged.
`e2e/settings.spec.ts` checks none of these strings.

## H.2 How it was measured

The round-4 probe (outside the repo, `probe-high/`), on production builds served by `vite preview`
(5410: _before_ = `main` 8d4e6cc; 5411: _after_ = this branch; 5412: _after_ with High's
`aoSamples` back at 16, for the AO pass alone): Playwright, Microsoft Edge headless, 1280×720, pixel
ratio 1, cold cache per run, Continue from a save, 4 s settle, 6 s measured, the view held; uncapped
(no vsync, no frame limit, the game's cap off). Every row's renderer: `ANGLE (NVIDIA, NVIDIA GeForce
RTX 5070 Laptop GPU (0x00002D58) Direct3D11 vs_5_0 ps_5_0, D3D11)`. New: the **GPU time** of each
frame, an `EXT_disjoint_timer_query_webgl2` query round the whole frame callback (the game's own
per-render timer then stands aside). Views as in round 4 (Kinematics, Electricity, Chemistry,
Biology, hub). Builds interleaved in each round (before, after, ao16, Ultra on _after_; rotated each
round), 3 rounds; medians over the rounds; deltas are paired by round. Other agents' Node processes
were watched during the runs: none loaded the CPU.

## H.3 Results

High before and after, and Ultra on the same build (ms; median over 3 rounds of each run's median
and 95th percentile; RTX):

| View        | High before: frame (med / p95) | GPU (med / p95) | High after: frame | GPU         | Ultra: frame | GPU         |
| ----------- | ------------------------------ | --------------- | ----------------- | ----------- | ------------ | ----------- |
| Kinematics  | 2.50 / 3.20                    | 2.21 / 2.56     | 2.60 / 3.30       | 2.37 / 2.74 | 3.10 / 4.10  | 2.93 / 3.34 |
| Electricity | 4.00 / 4.90                    | 2.18 / 2.67     | 4.00 / 4.90       | 2.41 / 2.80 | 3.60 / 4.70  | 3.22 / 3.49 |
| Chemistry   | 3.40 / 4.40                    | 3.04 / 3.30     | 3.60 / 4.80       | 3.33 / 3.72 | 4.20 / 5.20  | 4.11 / 4.57 |
| Biology     | 3.90 / 5.80                    | 3.15 / 3.63     | 4.00 / 5.10       | 3.65 / 3.84 | 4.40 / 5.90  | 4.40 / 4.96 |
| Hub         | 3.40 / 4.40                    | 3.29 / 3.89     | 3.50 / 4.80       | 3.41 / 4.10 | 3.60 / 8.20  | 3.92 / 4.06 |

Paired deltas (median of the three rounds' differences, ms):

| View        | Frame: after − before | GPU: after − before | GPU: AO 24 − 16 | GPU: Ultra − High after |
| ----------- | --------------------- | ------------------- | --------------- | ----------------------- |
| Kinematics  | +0.1                  | +0.16               | +0.15           | +0.57                   |
| Electricity | −0.2                  | +0.24               | +0.15           | +0.80                   |
| Chemistry   | +0.2                  | +0.34               | +0.23           | +0.65                   |
| Biology     | +0.1                  | +0.49               | +0.61           | +0.78                   |
| Hub         | +0.2                  | +0.17               | +0.14           | +0.51                   |

- **High costs 0.2–0.5 ms more GPU a frame**, nearly all of it the AO's 24 samples (the _ao16_ build
  is within ±0.1 ms of _before_): the grade, the motion, the glass and liquids add next to nothing
  in these views (no stirred liquid, a neutral or near-neutral grade, few people in view). Frame
  times move by ±0.2 ms, inside the run-to-run spread (Electricity is CPU-bound: 4.0 ms a frame on
  2.2–2.4 ms of GPU).
- **AO at 24 samples: kept.** Its cost is 0.1–0.6 ms of GPU (most in Biology, the heaviest lab), under
  the 1.5 ms limit set for it.
- **Ultra stays 0.5–0.8 ms of GPU above High** (the wear textures, the weave, the 12-tap penumbra);
  its frame 0.1–0.6 ms longer (Electricity's CPU-bound frame does not show it).

**60 fps at the cap.** High (_after_), the game's cap at 60, Edge headless with its own frame pacing
(no flags: `requestAnimationFrame` at ~218 Hz there), RTX, 2 rounds: frames drawn **60.0–60.1 fps in
every view** (the gallery, Kinematics, Electricity, Chemistry, Biology, the hub), the longest gap
between drawn frames 19.9–20.7 ms (one display tick skipped at most), the GPU 3.5–5.2 ms a drawn
frame at its 95th percentile. With the uncapped flags on as well (rAF unpaced, ~75–110 Hz), the cap
drew 50–54 fps in the labs in one round and 59.7–60.0 in the other: that mode's rAF ticks fall
irregularly, so the cap skips more than it needs; not a case a player meets.

## H.4 Stills

At High after the change and at Ultra, same views, from the _after_ build (in the lead's scratchpad,
`n11-high-shots/`, not in the repo): `chemistry-{high,ultra}.png` and `-crop.png` (the copper sulfate
electrolysis cell's beaker and liquid, from 2.4, −10.9 m), `walk-{high,ultra}.png` (Mr. Quang
walking in the hub, 67 s after Continue; the burst of frames 52–76 s in `walk-burst/`),
`gallery-{high,ultra}.png` (the Physics wing's gallery).

## H.5 Tests

| Command                                                      | Result                                  |
| ------------------------------------------------------------ | --------------------------------------- |
| `npx tsc --noEmit`                                           | PASS                                    |
| `npx vitest run --maxWorkers=2 --testTimeout=30000`          | **PASS: 512 files, 6813 tests** (581 s) |
| `npx eslint` and `npx prettier --check` on the changed files | PASS                                    |
| `npx vite build` (into a scratch `--outDir`)                 | PASS (the usual chunk-size warning)     |
| e2e                                                          | not run here (the lead's lane)          |

New or changed unit tests, dated 2026-12-14: `quality.test.ts` (High has the grade, motion, effects,
liquids and 24 AO samples, Low and Medium none; `wear` Ultra's alone; High and Ultra differ in
`wear` and `shadowRadius` only), `finishes.test.ts` (steam's mist soft and torn at High and Ultra, as
built at Medium), `fireView.test.ts` (the billowing smoke at High and Ultra, the plain smoke at
Medium), `capacitorBlast.test.ts` (the flash's light at High and Ultra a tenth of Medium's),
`body/motion.test.ts` (the weave read only when given its texture, no new program either way).

## H.6 Limitations

- The views hold still: no stirred liquid (ripples), a near-neutral grade, the teacher out of view
  in the timed runs. A busy moment (a stream into a beaker, people walking) costs more at High now
  than before; not measured.
- Only the RTX: High is chosen by the player after its dialog and never by default, so weak machines
  meet it only by choice. The dialog's minimum is unchanged.

## Ultra removed (owner, 2026-12-14)

The owner removed the Ultra graphics preset. High is now the top preset (`low | medium | high`).

**Removed:** the preset itself (`quality.ts`, the settings tile, its consent dialog, the "measured
while playing here" line and their strings); the `wear` set (`public/max/textures`, the cloth weave
`fabric.png`, `Actor.setMotion(motion, wear)`, `uFabricOn`, the surface and finish wear shaders);
the wider shadow penumbra (`shadowRadius` 6, `shadowTaps.ts`); the dev-only WebGPU path
(`simlab.dev.ultraRenderer`, `WorldRenderer.wantsGpu`, `src/platform/render/gpu/*`).

**High keeps:** grade, motion, effects, liquids, 24 AO samples, the light show, the surface sets
(`public/ultra/textures`), model detail, `shadowRadius` 4, and its own ask-first dialog with the
minimum-spec table (`ultraCheck.ts`; the `menu.ultra*` keys and `.ultra-*` CSS names stay because
that dialog uses them).

**Migration:** a stored `'ultra'` (and the older `'max'`) loads as `'high'` and is rewritten quietly
(`settings.ts` `RENAMED`, `moveOldGraphics`); unknown values still fall back to Medium with a
warning. Tests: `persistence.test.ts`, `Game.test.ts`, `quality.test.ts`.

## Entering the wing (2026-12-14)

The owner felt a stutter on first entering the Physics wing: hub → open the Physics door → into the
gallery corridor (`physics-lab`, `future-gallery`). A frame probe walked that path: Continue 7 m
from the hub's door, walk up, E, through, down the gallery, into Kinematics, then into Dynamics. It
recorded per frame the interval, main-thread time, draws, programs linked, texture/buffer uploads and
2D canvas paints, plus long-animation-frame scripts and, on request, a CPU profile. Renderer for every
number here: **ANGLE (NVIDIA GeForce RTX 5070 Laptop GPU, Direct3D11)**, Microsoft Edge headless,
1280×720, frame cap off. Builds: production unless "dev" is named. The probe scripts stay untracked.

**Causes found (each traced to the object and program in the frame):**

1. **keepPrograms took programs still linking.** A compile kept every program the renderer knew,
   including ones another compile had issued and the GPU process was still linking: a room waking,
   the neighbours' idle compile, the show's copies. Its `getUniforms` then waited for the link inside
   the task: 0.19–0.49 s of one frame on the walk up to the door (Medium; intermittent).
   `WorldRenderer.keepPrograms` now keeps only programs that are ready (`programReady`: three's
   `isReady`, KHR_parallel_shader_compile, without waiting). The compile that issued a program keeps
   it once linked.
2. **The attached scene's room shells were drawn before they were compiled.** The shells (floors,
   walls, ceilings) were shown from the attach frame, before precompile held them back. High's
   terrazzo and concrete floor surfaces, programs the hub never uses, linked in that frame: 0.25–0.36 s
   at High, ~50 ms at Medium. They are now held out of sight with the attach's other objects
   (`holdForAttach`, SceneAttached) until compiled.
3. **The lights-on show's stand-ins lacked `position`.** Its four programs were compiled under a key
   the drawn ones did not share (three keys on hasPositionAttribute), so they linked again in the
   door-open frame (~0.1 s, High). `lightShow.ts` standIns now has an empty position attribute.
4. **High's see-through pass had programs no compile made.** `EffectsPass` draws each glass mesh as
   a scene of its own, so with no lights. Its programs (glass, instanced glass, the sheen twin, the
   depth copy) differ from every world-pass program and linked as a lab's glass came into view: 3
   programs, ~0.09 s, a few metres into the gallery. `EffectsPass.standIns` (through `Post.standIns`)
   gives what the pass draws. Precompile and an entry's compile compile it alongside, in an empty
   scene (`lightless`).
5. **The show's preparation was one ~0.12 s idle task, and it could start late.** It now builds one
   room per idle task and compiles in batches of 8 (`SHOW_COMPILE_BATCH`). It issues every batch
   before any wait (`issueAll`), so all the show's programs have begun before a door can open: when
   the batches waited their turn, a door opened early linked 0.14–0.28 s programs in-frame.
   `compileOnly` also yields to the frame after 6 ms of program choice in one task (`COMPILE_SLICE_MS`).
6. **Wall screens were painted in the first frame in their room.** Each screen's 1248×688 canvas
   was painted and uploaded on the spot (57–77 ms, the first Kinematics visit). Precompile now paints
   each resident screen ahead, one per frame (`WallScreenView.paintAhead`), and uploads it the next
   frame (`initTexture`). Entering only shows it; it is painted again only if its content changed.

**Dynamics draw calls.** From its door looking at Atwood (draw-calls.spec's `d-centre`, Medium),
one frame drew 426 calls. 242 of them were decor: 67 items with 1–6 copies each, one draw per part
of each item. 217 of those draws were items ≤ 0.5 m: a station shelf's masses, vanes, springs and
sensors, plus the benches' timers and loggers. Static batches had stayed Low-only because unsorted
batches made a fill-bound GPU pay for the furniture's overdraw at Medium (Radeon 610M, Tier 2).
Medium now batches **only the small items** (`DecorMode` `small`, `SMALL_DECOR_M` = 0.5 m): one
batch per room and material, as at Low. Furniture and fittings stay instanced; High stays instanced
for its model detail. Materials and geometry are the same. Result: **d-centre 426 → 249 draws**
(one frame counted per draw call, dev build, Medium). The rest of d-centre: 28 room-shell meshes, 30
draws for the six shelf header signs (5 meshes each), 36 for the 18 tier chips, and the apparatus.
A next step would be instancing the signs' frames and the chips' bodies, about −37 more. Not
measured on the Radeon 610M: the small parts' overdraw there is an expectation, not a number.

draw-calls.spec through the e2e lane (one frame, shadow pass included, the GPU above, Medium; before
from docs/phase-n11-physics-wing.md): **d-centre 425 → 213**, k-lane 162 → 114, k-stations 107 → 86,
e-centre 195 → 137, booth 65 → 59, physics-lab spawn 112 → 112; Low unchanged (k-stations 83,
e-centre 118, k-lane 109). The spec now asserts one ceiling, d-centre at Medium ≤ 250 (CEILING), so
losing the batches fails it; every other view still records its baseline only.

**Before / after.** Builds: main 687b1a9 vs this branch. Mid-session the machine's speed dropped for
both builds alike: the median frame went from 1.4–3 ms to 6–36 ms, and `uniformMatrix4fv` stalled
60–88 ms waiting on the GPU process. So only runs taken back to back are compared, and maxima are
noisy. The firm signal is **programs linked inside a frame** (the probe counts them) and the
specific long frames above, now gone.

| Run (cold, 1×CPU)                               | max frame start→gallery | frames >100 ms | in-frame links, start→gallery / gallery→Dynamics |
| ----------------------------------------------- | ----------------------- | -------------- | ------------------------------------------------ |
| High + show, before (b-highshow, quiet machine) | 322 ms                  | 5              | 7 / 5                                            |
| High + show, before (b4, loaded machine)        | 284 ms                  | 5              | 7 / 4                                            |
| High + show, after (a2, loaded machine)         | 126 ms                  | 2              | 1 / 1                                            |
| High + show, after (dev d7, quiet machine)      | 57 ms                   | 0              | 1 / 1                                            |
| Medium, before (first run / b-med, quiet)       | 193 / 48 ms             | 1 / 0          | 1 / 0                                            |
| Medium, before (b3, loaded)                     | 114 ms                  | 1              | 3 / 0                                            |
| Medium, after (a2, loaded)                      | 212 ms                  | 3              | 2 / 0                                            |

The one link left on the start segment is the hub's own first view. After, the >100 ms frames left
on a loaded machine are **not** links. They are (a) the attach's first-draw warm-up (`warmDraw`,
~1000 first draws over 30–60 frames of 50–80 ms each, as before, when it was 28 frames of ~80 ms),
(b) `uniformMatrix4fv` stalls on the busy GPU process, and (c) once, 57 ms of `AudioView.room` on
entering Kinematics. None of these was changed here. The Kinematics wall screen's 57–77 ms paint
frame is gone: downGallery→inKinematics max 77 → 37–45 ms on Medium.

**Draws on the walk** (the probe's median per segment, production): in Dynamics at Medium,
191–211 → 140. In the gallery and Kinematics: unchanged within noise (179–206, 157–167). High:
unchanged (406–410 in Dynamics), as High stays instanced.

**Left and uncertain.**

- One batched program (`raw[batching,shadowmap]`) was once seen used before its link was done, during
  the attach's warm-up at Medium (56 ms, 1 run of 3; 0 ms in another). Not traced further.
- The attach's first-draw warm-up remains the longest stretch at the hub door when the GPU process
  is busy.
- CPU×4 was not re-measured after the change: the probe's door walk stuck on the jamb under
  throttling; its script now backs out and retries.

Tests: `WorldRenderer.test` (keepPrograms keeps only linked programs), `effectsPass.test` (the
stand-ins), `lightShow.test` (stand-ins keyed as drawn), `wallScreenView.test` (painted ahead, then
shown without painting), `decorBatches.test` (small mode), `quality.test` (no material drawn by
plain, instanced and batched meshes alike, Medium with batches). `npx vitest run --maxWorkers=2`:
512 files, 6,943 tests PASS.

e2e through the lane (`--project=dev`, the GPU above): room-sleep + resources PASS 7/7, doors +
draw-calls PASS 19/19 (before the d-centre ceiling was added; its reading, 213, is under it),
transitions + world PASS 2/2, station-shelves + wall-screen PASS 4/4. NOT RUN: atwood + lever (the
memory reaper stopped the run and the dev server partway), `--timed` game + grab, `--prod`
production, and draw-calls again with its new ceiling.
