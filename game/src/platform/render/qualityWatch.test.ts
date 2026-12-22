import { describe, expect, it } from 'vitest';
import {
  bootGraphicsQuality,
  INTEGRATED_GPU,
  lowByDefault,
  lowerQuality,
  QualityWatch,
  SETTLE_S,
  SLOW_GPU_MS,
  SLOW_P95_S,
  SLOW_WINDOWS,
  WINDOW_S,
} from './qualityWatch';

const run = (watch: QualityWatch, seconds: number, dt: number) => {
  let said = 0;
  for (let t = 0; t < seconds; t += dt) if (watch.frame(dt)) said++;
  return said;
};

describe('the graphics preset fitted to the machine', () => {
  it('knows graphics built into the processor from a graphics card', () => {
    for (const name of [
      'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0)',
      'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Mali-G78',
      // 2026-12-13 (N11): the 2-unit APU of the weak-machine study, as Edge's ANGLE names it, and
      // as Linux names it; the 4-unit 740M; older APUs; Intel's plain "Graphics".
      'ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'AMD Radeon 610M (radeonsi, raphael_mendocino, LLVM 17.0.6, DRM 3.54)',
      'ANGLE (AMD, AMD Radeon(TM) 740M Graphics (0x00001900) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon(TM) R7 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Graphics (0x00007D45) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ]) {
      expect(INTEGRATED_GPU.test(name), name).toBe(true);
    }
    for (const name of [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D58) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon RX 7600 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      // 2026-12-13 (N11): the larger APUs hold Medium (the watch steps down), as do discrete
      // laptop Radeons whose names end in M, and Intel's Arc graphics, built in or not.
      'ANGLE (AMD, AMD Radeon(TM) 660M (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon(TM) 680M (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon(TM) 760M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon RX 6500M Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon R7 200 Series Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Arc(TM) Graphics (0x00007D55) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ]) {
      expect(INTEGRATED_GPU.test(name), name).toBe(false);
    }
  });

  it('says why a GPU starts at Low, the same at boot and in the world (2026-12-13)', () => {
    expect(lowByDefault('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))')).toMatch(
      /^a software renderer/,
    );
    expect(lowByDefault('ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11)')).toMatch(
      /^graphics built into the processor/,
    );
    expect(lowByDefault('ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU)')).toBeNull();
  });

  // N11, 2026-12-14: shared boot preset resolution so AppIntro and RendererHost agree.
  it('resolves the effective boot preset: Low on integrated/software GPUs unless player chose one', () => {
    const igpu = 'ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const sw = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))';
    const dgpu = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0 ps_5_0)';
    expect(bootGraphicsQuality('medium', false, igpu)).toBe('low');
    expect(bootGraphicsQuality('medium', false, sw)).toBe('low');
    expect(bootGraphicsQuality('medium', false, dgpu)).toBe('medium');
    expect(bootGraphicsQuality('medium', false, '')).toBe('medium');
    expect(bootGraphicsQuality('medium', false, null)).toBe('medium');
    // Explicit player choice always wins over the hardware default.
    expect(bootGraphicsQuality('medium', true, igpu)).toBe('medium');
    expect(bootGraphicsQuality('high', true, sw)).toBe('high');
    expect(bootGraphicsQuality('low', true, dgpu)).toBe('low');
  });

  it('steps down one preset at a time, never below Low', () => {
    expect(['high', 'medium', 'low'].map((q) => lowerQuality(q as 'low'))).toEqual([
      'medium',
      'low',
      null,
    ]);
  });

  it('says so once a window whose median is under 40 fps, after settling', () => {
    const watch = new QualityWatch();
    expect(run(watch, SETTLE_S + WINDOW_S - 0.2, 1 / 30)).toBe(0); // not a whole window yet
    expect(run(watch, 0.4, 1 / 30)).toBe(1);
    expect(run(watch, WINDOW_S + 0.1, 1 / 30)).toBe(1); // still slow: once more a window
  });

  it('never for a smooth game, nor for hitches alone', () => {
    const watch = new QualityWatch();
    expect(run(watch, 30, 1 / 60)).toBe(0);
    // A door's hitch now and then: the median stays at 60 fps.
    let said = 0;
    for (let i = 0; i < 3000; i++) if (watch.frame(i % 50 === 0 ? 0.3 : 1 / 60)) said++;
    expect(said).toBe(0);
  });

  // 2026-12-13 (N11): the Radeon 610M's labs at Medium ran 43–51 fps (median over 40) with one
  // frame in twenty at 24–30 ms: the 95th percentile, sustained, steps down there too.
  /** Frames at 60 fps, every `every`-th one `slow` s instead, for `seconds`. */
  const tail = (watch: QualityWatch, seconds: number, every: number, slow: number) => {
    let said = 0;
    for (let i = 0, t = 0; t < seconds; i++) {
      const dt = i % every === 0 ? slow : 1 / 60;
      t += dt;
      if (watch.frame(dt)) said++;
    }
    return said;
  };

  it('says so when one frame in ten is under 40 fps for two windows in a row', () => {
    const watch = new QualityWatch();
    expect(SLOW_WINDOWS).toBe(2);
    expect(tail(watch, SETTLE_S + WINDOW_S + 0.5, 10, 1 / 30)).toBe(0); // one window: not yet
    expect(tail(watch, WINDOW_S, 10, 1 / 30)).toBe(1);
    expect(watch.why).toMatch(/one frame in 20/);
    expect(watch.lastFps).toBeGreaterThan(40); // the median alone would not have
  });

  it('never for slow frames rarer than one in twenty, nor for one slow window alone', () => {
    const watch = new QualityWatch();
    expect(tail(watch, 60, 25, 1 / 20)).toBe(0); // 4 %: a door's hitch, a program, now and then
    const again = new QualityWatch();
    expect(tail(again, SETTLE_S + WINDOW_S + 0.5, 10, 1 / 30)).toBe(0);
    expect(tail(again, WINDOW_S, 1_000_000, 1 / 60)).toBe(0); // smooth again: the count starts over
    expect(tail(again, WINDOW_S, 10, 1 / 30)).toBe(0);
  });

  // 2026-12-13 (N11): a screen's refresh paces the frames: at 60 Hz a GPU that cannot keep up
  // shows frames of 16.7 and 33.3 ms (the median stays at 60 fps); healthy games at the 60 fps cap
  // on 75 Hz and 144 Hz screens show 26.7 and 20.8 ms frames, which must never count.
  /** `seconds` of frames repeating `pattern` (s each). */
  const paced = (watch: QualityWatch, seconds: number, pattern: readonly number[]) => {
    let said = 0;
    for (let i = 0, t = 0; t < seconds; i++) {
      const dt = pattern[i % pattern.length] ?? 0;
      t += dt;
      if (watch.frame(dt)) said++;
    }
    return said;
  };
  const HZ60 = 1 / 60;

  it('steps down where a 60 Hz screen shows a GPU missing one refresh in eight (≈53 fps)', () => {
    expect(SLOW_P95_S).toBe(0.03);
    const watch = new QualityWatch();
    const missing = [HZ60, HZ60, HZ60, HZ60, HZ60, HZ60, HZ60, 2 * HZ60];
    expect(paced(watch, SETTLE_S + 2 * WINDOW_S + 0.5, missing)).toBe(1);
    expect(watch.lastFps).toBeCloseTo(60, 0); // the median alone saw 60 fps
  });

  it('never for a healthy game at the 60 fps cap on 75 Hz and 144 Hz screens', () => {
    const at75 = [2 / 75, 1 / 75, 1 / 75, 1 / 75]; // 26.7, 13.3, 13.3, 13.3 ms
    const at144 = [3 / 144, 2 / 144]; // 20.8, 13.9 ms
    expect(paced(new QualityWatch(), 60, at75)).toBe(0);
    expect(paced(new QualityWatch(), 60, at144)).toBe(0);
  });

  it('steps down when the GPU takes over a 60 Hz frame for two windows, whatever the pacing', () => {
    expect(SLOW_GPU_MS).toBeCloseTo(16.67, 2);
    const watch = new QualityWatch();
    let said = 0;
    for (let t = 0; t < SETTLE_S + 2 * WINDOW_S + 0.5; t += HZ60) {
      watch.gpu(18); // the Radeon 610M's labs at Medium: 18–24 ms
      if (watch.frame(HZ60)) said++;
    }
    expect(said).toBe(1);
    expect(watch.why).toMatch(/GPU over 16.7 ms/);
  });

  it('never for a GPU with time to spare, nor for GPU times from before it settled', () => {
    const spare = new QualityWatch();
    let said = 0;
    for (let t = 0; t < 60; t += HZ60) {
      spare.gpu(12);
      if (spare.frame(HZ60)) said++;
    }
    expect(said).toBe(0);
    const early = new QualityWatch();
    for (let i = 0; i < 500; i++) early.gpu(40); // during the settling: not counted
    expect(paced(early, SETTLE_S + 2 * WINDOW_S + 0.5, [HZ60])).toBe(0);
  });

  it('starts over, settling again, when reset', () => {
    const watch = new QualityWatch();
    run(watch, SETTLE_S + WINDOW_S - 1, 1 / 30);
    watch.reset();
    expect(run(watch, SETTLE_S + WINDOW_S - 0.2, 1 / 30)).toBe(0);
    // A slow tail's window before the reset does not count after it (2026-12-13).
    const tails = new QualityWatch();
    tail(tails, SETTLE_S + WINDOW_S + 0.5, 10, 1 / 30);
    tails.reset();
    expect(tail(tails, SETTLE_S + WINDOW_S + 0.5, 10, 1 / 30)).toBe(0);
  });
});
