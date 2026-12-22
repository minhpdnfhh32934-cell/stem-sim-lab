import type { GraphicsQuality } from '../../persistence/settings';

/** WebGL renderer names of rasterisers that run on the CPU (the bench tells them apart the same way). */
export const SOFTWARE_RENDERER = /SwiftShader|llvmpipe|Software|Basic Render/i;

/**
 * Graphics built into the processor (a laptop's Intel HD/UHD/Iris, an AMD APU's Radeon Graphics or
 * Vega): Low is their default (quality.ts), unless the player picked a preset. Not Intel Arc, nor
 * the larger APUs (Radeon 680M/780M), which hold Medium
 * (the former High since 2026-11-18; the frame-rate watch steps down from it when too slow).
 *
 * 2026-12-13 (N11 weak-machine study, docs/phase-n11-perf.md): the small APUs that name their model
 * instead of "Radeon Graphics" — the Radeon 610M (2 compute units: 29–51 fps at Medium against
 * 98–158 at Low, measured) and the 740M (4 units) — the older APUs' "Radeon R2–R7 Graphics", and
 * Intel's plain "Intel(R) Graphics" (the UHD-class graphics of recent Core 3/5 and of Meteor Lake
 * on one memory channel). The 660M (6 units) and 760M (8 units) are not measured: Medium, with the
 * frame-rate watch to step down.
 */
export const INTEGRATED_GPU =
  /Intel\(R\) (HD|UHD|Iris)|Intel.*\b(HD|UHD|Iris)\b.*Graphics|Intel\(R\) Graphics\b|Radeon\(TM\) (Vega \d+ )?Graphics|Radeon Vega|Radeon(\(TM\))? (610M|740M)\b|Radeon(\(TM\))? R[2-7] Graphics|Mali|Adreno|PowerVR/i;

/**
 * Why a GPU starts at Low by default (a software renderer or graphics built into the processor),
 * or null for one that starts at the default preset. The same answer at boot (RendererHost, before
 * the menu) and when the world renderer starts.
 */
export function lowByDefault(gpuName: string): string | null {
  if (SOFTWARE_RENDERER.test(gpuName)) return `a software renderer (${gpuName})`;
  if (INTEGRATED_GPU.test(gpuName)) return `graphics built into the processor (${gpuName})`;
  return null;
}

/**
 * The graphics quality preset the boot actually picks on `gpuName` (N11, 2026-12-14): the stored
 * preset when the player picked one (`chosen`), else Low on a software renderer or graphics built
 * into the processor (`lowByDefault`), else `stored` (the default preset). Shared by AppIntro and
 * the boot so the opening never puts up a cover for a rocket prologue that Low will not draw.
 */
export function bootGraphicsQuality(
  stored: GraphicsQuality,
  chosen: boolean,
  gpuName: string | null,
): GraphicsQuality {
  if (chosen) return stored;
  if (gpuName !== null && lowByDefault(gpuName) !== null) return 'low';
  return stored;
}

/** Below this many frames a second (the window's median), a lower preset is taken. */
export const SLOW_FPS = 40;
/** The window a median is taken over (s of play). */
export const WINDOW_S = 5;
/** Not counted after a scene comes in or the preset changes (s): its programs and uploads. */
export const SETTLE_S = 3;
/**
 * 2026-12-13 (N11): the median alone let the Radeon 610M stay at Medium in the labs (43–55 fps,
 * 18–24 ms of GPU a frame), stepping down only in the hall (29 fps). A screen's refresh hides a
 * GPU that cannot keep up: at 60 Hz such frames take 16.7 or 33.3 ms, so the median stays at 60 fps.
 * Two more signs, each SLOW_WINDOWS windows in a row, also take a lower preset:
 * - one frame in twenty (the window's 95th percentile) over SLOW_P95_S: 30 ms, between a 60 Hz
 *   screen's missed refresh (33.3 ms) and the longest frame a healthy game shows (a 75 Hz screen
 *   at the 60 fps cap: 13.3 and 26.7 ms; 144 Hz: 13.9 and 20.8 ms); a hitch now and then (a door,
 *   a first program) stays far under one in twenty;
 * - the GPU's own time a frame (gpuFrameTime.ts, where the browser times it), the window's median,
 *   over SLOW_GPU_MS: a 60 Hz frame, whatever the screen and the pacing show.
 */
export const SLOW_P95_S = 0.03;
/** The GPU time a frame (ms, the window's median) over which the GPU cannot hold 60 fps. */
export const SLOW_GPU_MS = 1000 / 60;
/** Windows in a row with a slow tail or a slow GPU before a lower preset is taken. */
export const SLOW_WINDOWS = 2;

/** The preset one step below `quality`, or null at Low. */
export function lowerQuality(quality: GraphicsQuality): GraphicsQuality | null {
  switch (quality) {
    case 'high':
      return 'medium';
    case 'medium':
      return 'low';
    case 'low':
      return null;
  }
}

/**
 * Watches the frame intervals while the player plays (the renderer feeds it, and the GPU's time a
 * frame where it has it: `gpu`): when the median over WINDOW_S is slower than SLOW_FPS, or the
 * 95th percentile or the GPU's median time has been too slow SLOW_WINDOWS windows in a row,
 * `frame` says so once and starts over. Percentiles, so a door's or a first program's hitch alone
 * never counts; the first SETTLE_S after a start are left out. Allocation-free per frame.
 */
export class QualityWatch {
  private readonly frames = new Float32Array(1024);
  private count = 0;
  private time = 0;
  private settle = SETTLE_S;
  /** The window's GPU times a frame (ms), as they come in. */
  private readonly gpuTimes = new Float32Array(1024);
  private gpuCount = 0;
  /** Windows in a row with a slow tail or a slow GPU. */
  private slowTails = 0;
  /** The last window's median frame rate (frames a second), 0 before one ended. */
  lastFps = 0;
  /** Why the last window said too slow (for the log), '' before one did. */
  why = '';

  /** Starts over, settling first (a scene came in, the preset changed, play paused). */
  reset(): void {
    this.lastFps = 0;
    this.count = 0;
    this.time = 0;
    this.settle = SETTLE_S;
    this.slowTails = 0;
    this.gpuCount = 0;
  }

  /** One frame's GPU time (ms), a frame or two after it was drawn (gpuFrameTime.ts). */
  gpu(ms: number): void {
    if (this.settle > 0 || this.gpuCount >= this.gpuTimes.length) return;
    this.gpuTimes[this.gpuCount++] = ms;
  }

  /** One frame's interval (s) in play; true when the window just ended too slow. */
  frame(dt: number): boolean {
    if (this.settle > 0) {
      this.settle -= dt;
      return false;
    }
    if (this.count < this.frames.length) this.frames[this.count++] = dt;
    this.time += dt;
    if (this.time < WINDOW_S) return false;
    const window = this.frames.subarray(0, this.count).sort();
    const median = window[window.length >> 1] ?? 0;
    const p95 = window[Math.min(window.length - 1, Math.floor(window.length * 0.95))] ?? 0;
    if (median > 0) this.lastFps = 1 / median;
    const gpus = this.gpuTimes.subarray(0, this.gpuCount).sort();
    const gpu = gpus.length > 0 ? (gpus[gpus.length >> 1] ?? 0) : 0;
    this.count = 0;
    this.time = 0;
    this.gpuCount = 0;
    const tail = p95 > SLOW_P95_S;
    const heavy = gpu > SLOW_GPU_MS;
    this.slowTails = tail || heavy ? this.slowTails + 1 : 0;
    if (median > 1 / SLOW_FPS) {
      this.why = `under ${SLOW_FPS} fps for ${WINDOW_S} s`;
    } else if (this.slowTails >= SLOW_WINDOWS) {
      const seconds = SLOW_WINDOWS * WINDOW_S;
      this.why = heavy
        ? `the GPU over ${SLOW_GPU_MS.toFixed(1)} ms a frame for ${seconds} s`
        : `one frame in 20 over ${SLOW_P95_S * 1000} ms for ${seconds} s`;
    } else return false;
    this.slowTails = 0;
    return true;
  }
}
