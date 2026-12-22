import type { GraphicsQuality } from '../../persistence/settings';
import { INTEGRATED_GPU, SOFTWARE_RENDERER } from './qualityWatch';

/**
 * Dynamic resolution (N11 Tier 2, 2026-12-13; docs/phase-n11-perf.md): when the GPU cannot draw a
 * frame in its budget (a weak integrated GPU at Medium: the Radeon 610M took 18–24 ms there), the
 * drawing buffer shrinks a step (each side × 0.85, then × 0.7: 72 % and 49 % of the pixels; a
 * fill-bound frame's GPU time follows the pixels), the HUD and menus staying sharp (HTML); it grows
 * back when the step above is predicted to fit with room to spare.
 *
 * Hysteresis, so it never see-saws: a step down after DOWN_WINDOWS windows in a row whose median
 * GPU time is over DOWN_AT of the budget; a step up only after `upWindows` windows in a row whose
 * time, scaled to the step above by its pixels, is under UP_AT of it — a frame that just stepped
 * down for 15 ms is predicted at 15 ms again above, never under 12.5 ms. A step up undone within
 * REVERT_WINDOWS (the GPU did not follow the pixels) doubles the windows the next one needs. The
 * frames after a change are left out (SETTLE_FRAMES: the buffer and targets made again).
 *
 * The renderer runs it where the GPU's load is the lights' and pixels' (Medium and up): at Low a
 * weak machine is held back by its CPU, whose slow submissions the GPU's timer counts as its own
 * time (measured under the CPU 4× proxy), which a smaller buffer would not shorten. Pure and
 * allocation-free per frame: the renderer feeds it each frame's GPU time (gpuFrameTime.ts) and
 * resizes when `frame` says so.
 */

/** The buffer's scale per step: each side's share of the preset's pixel ratio. */
export const RESOLUTION_STEPS = [1, 0.85, 0.7] as const;
/**
 * Medium on graphics built into the processor (N11, 2026-12-14): a maximized laptop window left
 * the Radeon 610M GPU-bound (19–33 ms, 26–42 fps) even at 0.7 a side; one lower step (0.55 a
 * side, ~30 % of pixels) gives the hysteresis ladder room to reach 60 fps while keeping the HUD
 * crisp in HTML.
 */
export const INTEGRATED_RESOLUTION_STEPS = [1, 0.85, 0.7, 0.55] as const;

/**
 * The dynamic-resolution ladder for `quality` on `gpuName` (N11, 2026-12-14): Medium on graphics
 * built into the processor (qualityWatch.ts `INTEGRATED_GPU`; software renderers keep the regular
 * ladder) allows the extra 0.55 step; every other GPU and preset stops at 0.7.
 */
export function resolutionStepsFor(quality: GraphicsQuality, gpuName: string): readonly number[] {
  if (quality === 'medium' && INTEGRATED_GPU.test(gpuName) && !SOFTWARE_RENDERER.test(gpuName)) {
    return INTEGRATED_RESOLUTION_STEPS;
  }
  return RESOLUTION_STEPS;
}
/** GPU times a window takes its median over (~0.5 s at 60 fps). */
export const WINDOW_FRAMES = 30;
/** A window over this share of the budget is too slow. */
export const DOWN_AT = 0.9;
/** Windows in a row too slow before a step down (~1 s). */
export const DOWN_WINDOWS = 2;
/** A window whose time scaled to the step above is under this share of the budget has room. */
export const UP_AT = 0.75;
/** Windows in a row with room before a step up (~3 s), doubled each time one is undone. */
export const UP_WINDOWS = 6;
const UP_WINDOWS_MAX = 96;
/** A step down this many windows after a step up undoes it. */
export const REVERT_WINDOWS = 6;
/** Frames left out after a change. */
export const SETTLE_FRAMES = 20;

export class DynamicResolution {
  /** The frame budget (ms): 1000 / the frame rate to hold. */
  budgetMs = 1000 / 60;
  private steps: readonly number[];
  private step = 0;
  private readonly times = new Float32Array(WINDOW_FRAMES);
  private count = 0;
  private slow = 0;
  private roomy = 0;
  private upWindows = UP_WINDOWS;
  /** Windows since the last step up (Infinity: none yet). */
  private sinceUp = Infinity;
  private settle = SETTLE_FRAMES;

  constructor(steps: readonly number[] = RESOLUTION_STEPS) {
    this.steps = steps;
  }

  /** The buffer's scale now (`this.steps`). */
  get scale(): number {
    return this.steps[this.step] ?? 1;
  }

  /**
   * Switches the step ladder (e.g. `resolutionStepsFor` when the GPU or preset changes; N11,
   * 2026-12-14). Clamps the active step if the new ladder is shorter; returns true when the
   * current scale changed so the caller resizes the buffer.
   */
  setSteps(steps: readonly number[]): boolean {
    if (steps === this.steps) return false;
    const before = this.scale;
    this.steps = steps;
    if (this.step >= steps.length) this.step = Math.max(0, steps.length - 1);
    if (this.scale !== before) return this.changed();
    return false;
  }

  /** Back to the full buffer, settling first (a preset or scene changed). */
  reset(): void {
    this.step = 0;
    this.count = 0;
    this.slow = 0;
    this.roomy = 0;
    this.upWindows = UP_WINDOWS;
    this.sinceUp = Infinity;
    this.settle = SETTLE_FRAMES;
  }

  /** One frame's GPU time (ms); true when the scale just changed (the caller resizes the buffer). */
  frame(gpuMs: number): boolean {
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    this.times[this.count++] = gpuMs;
    if (this.count < WINDOW_FRAMES) return false;
    this.count = 0;
    const median = this.times.sort()[WINDOW_FRAMES >> 1] ?? 0;
    this.sinceUp++;
    const above = this.steps[this.step - 1];
    const here = this.scale;
    if (median > this.budgetMs * DOWN_AT) {
      this.slow++;
      this.roomy = 0;
    } else if (above !== undefined && median * (above / here) ** 2 < this.budgetMs * UP_AT) {
      this.roomy++;
      this.slow = 0;
    } else {
      this.slow = 0;
      this.roomy = 0;
    }
    if (this.slow >= DOWN_WINDOWS && this.step < this.steps.length - 1) {
      if (this.sinceUp <= REVERT_WINDOWS) {
        this.upWindows = Math.min(this.upWindows * 2, UP_WINDOWS_MAX);
      }
      this.step++;
      return this.changed();
    }
    if (this.roomy >= this.upWindows && this.step > 0) {
      this.step--;
      this.sinceUp = 0;
      return this.changed();
    }
    return false;
  }

  private changed(): boolean {
    this.slow = 0;
    this.roomy = 0;
    this.settle = SETTLE_FRAMES;
    return true;
  }
}
