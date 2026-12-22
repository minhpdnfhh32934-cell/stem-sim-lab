import { describe, expect, it } from 'vitest';
import {
  DOWN_WINDOWS,
  DynamicResolution,
  INTEGRATED_RESOLUTION_STEPS,
  RESOLUTION_STEPS,
  resolutionStepsFor,
  SETTLE_FRAMES,
  UP_WINDOWS,
  WINDOW_FRAMES,
} from './dynamicResolution';

// 2026-12-13 (N11 Tier 2, item B): the drawing buffer follows the GPU's time a frame in steps,
// with hysteresis — a step down when it stays over the budget, a step up only when the step above
// is predicted to fit with room; never back and forth.

/** A GPU whose time a frame is `fullMs` at the full buffer and follows the pixels (fill-bound). */
function fillBound(fullMs: number, vertexMs = 0) {
  return (scale: number) => vertexMs + (fullMs - vertexMs) * scale * scale;
}

/** Feeds `frames` frames of a GPU (its time by scale), counting the scale's changes. */
function run(res: DynamicResolution, gpu: (scale: number) => number, frames: number): number[] {
  const scales: number[] = [];
  for (let i = 0; i < frames; i++) if (res.frame(gpu(res.scale))) scales.push(res.scale);
  return scales;
}

const windows = (n: number) => SETTLE_FRAMES + n * WINDOW_FRAMES;

describe('dynamic resolution (dynamicResolution.ts)', () => {
  it('keeps the full buffer while the GPU holds the frame', () => {
    const res = new DynamicResolution();
    expect(run(res, fillBound(14), windows(40))).toEqual([]);
    expect(res.scale).toBe(1);
  });

  it('steps down after DOWN_WINDOWS slow windows, once, and stays there (the 610M at Medium)', () => {
    const res = new DynamicResolution();
    // 18 ms at the full buffer: 13 ms at 0.85, under the budget — and never predicted to fit above.
    const changes = run(res, fillBound(18), windows(DOWN_WINDOWS) - 1);
    expect(changes).toEqual([]);
    expect(run(res, fillBound(18), 1)).toEqual([RESOLUTION_STEPS[1]]);
    expect(run(res, fillBound(18), windows(200))).toEqual([]); // no see-saw
    expect(res.scale).toBe(0.85);
  });

  it('goes down a second step for a GPU too slow even at the first, and no further', () => {
    const res = new DynamicResolution();
    expect(run(res, fillBound(30), windows(100))).toEqual([0.85, 0.7]);
  });

  it('a single slow window (a door, a first program) is not enough', () => {
    const res = new DynamicResolution();
    let frame = 0;
    // Every fourth window slow, the others fast.
    const gpu = () => (Math.floor(frame++ / WINDOW_FRAMES) % 4 === 0 ? 30 : 10);
    expect(run(res, gpu, windows(80))).toEqual([]);
  });

  it('grows back once the load is gone, after UP_WINDOWS windows with room above', () => {
    const res = new DynamicResolution();
    run(res, fillBound(30), windows(20));
    expect(res.scale).toBe(0.7);
    // The lab emptied: 8 ms at the full buffer.
    const up = run(res, fillBound(8), SETTLE_FRAMES + UP_WINDOWS * WINDOW_FRAMES);
    expect(up).toEqual([0.85]);
    expect(run(res, fillBound(8), windows(UP_WINDOWS + 1))).toEqual([1]);
  });

  it('a step up undone soon after (the view turned heavy again) makes the next wait twice as long', () => {
    const res = new DynamicResolution();
    // Ten windows looking at a heavy corner (18 ms at the full buffer), ten at a light one (8 ms).
    let frame = 0;
    const gpu = (scale: number) => {
      const heavy = Math.floor(frame++ / (10 * WINDOW_FRAMES)) % 2 === 0;
      return fillBound(heavy ? 18 : 8)(scale);
    };
    const changes = run(res, gpu, windows(400));
    // Down, up in the light phase, down again at once: then the next step up needs 12 windows,
    // more than a light phase lasts — it stays a step down, not toggling every phase.
    expect(changes).toEqual([0.85, 1, 0.85]);
  });

  it('reset: the full buffer again, settling first', () => {
    const res = new DynamicResolution();
    run(res, fillBound(30), windows(20));
    res.reset();
    expect(res.scale).toBe(1);
    expect(run(res, fillBound(30), SETTLE_FRAMES + WINDOW_FRAMES)).toEqual([]);
  });

  it('holds a lower frame rate when capped under 60 fps (its budget)', () => {
    const res = new DynamicResolution();
    res.budgetMs = 1000 / 30;
    expect(run(res, fillBound(25), windows(40))).toEqual([]);
  });

  // N11, 2026-12-14: Medium on integrated GPUs allows one deeper step (0.55) with the same hysteresis.
  it('picks the deeper ladder only for Medium on integrated GPUs, never software or discrete', () => {
    const igpu = 'ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const intel = 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const sw = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))';
    const dgpu = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0 ps_5_0)';
    expect(resolutionStepsFor('medium', igpu)).toBe(INTEGRATED_RESOLUTION_STEPS);
    expect(resolutionStepsFor('medium', intel)).toBe(INTEGRATED_RESOLUTION_STEPS);
    expect(resolutionStepsFor('medium', sw)).toBe(RESOLUTION_STEPS);
    expect(resolutionStepsFor('medium', dgpu)).toBe(RESOLUTION_STEPS);
    expect(resolutionStepsFor('medium', '')).toBe(RESOLUTION_STEPS);
    expect(resolutionStepsFor('high', igpu)).toBe(RESOLUTION_STEPS);
    expect(resolutionStepsFor('low', igpu)).toBe(RESOLUTION_STEPS);
  });

  it('steps down to 0.55 on an integrated GPU without see-sawing, and grows back when room returns', () => {
    const res = new DynamicResolution(INTEGRATED_RESOLUTION_STEPS);
    // 40 ms at full buffer: 28.9 ms at 0.85, 19.6 ms at 0.7 (over 15 ms), 12.1 ms at 0.55 (holds).
    expect(run(res, fillBound(40), windows(120))).toEqual([0.85, 0.7, 0.55]);
    expect(res.scale).toBe(0.55);
    // Still 12.1 ms at 0.55: predicted 19.6 ms at 0.7, never under 12.5 ms — no see-saw.
    expect(run(res, fillBound(40), windows(200))).toEqual([]);
    // Scene lightens (8 ms at full buffer): climbs all the way back to 1 with hysteresis.
    expect(run(res, fillBound(8), windows(UP_WINDOWS * 4))).toEqual([0.7, 0.85, 1]);
  });

  it('clamps the active step when switching from the integrated ladder back to the regular one', () => {
    const res = new DynamicResolution(INTEGRATED_RESOLUTION_STEPS);
    run(res, fillBound(40), windows(100));
    expect(res.scale).toBe(0.55);
    expect(res.setSteps(INTEGRATED_RESOLUTION_STEPS)).toBe(false);
    expect(res.setSteps(RESOLUTION_STEPS)).toBe(true);
    expect(res.scale).toBe(0.7);
  });
});
