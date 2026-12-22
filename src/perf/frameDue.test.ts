import { afterEach, describe, expect, it } from 'vitest';
import { coverPage, frameDue } from './frameDue';

/** Runs `seconds` of a screen's frames: how many are drawn, and the steps a loop would take (ms). */
function run(hz: number, seconds: number, from = 0) {
  const steps: number[] = [];
  let last = from;
  for (let i = 1; i <= hz * seconds; i++) {
    const now = from + (i * 1000) / hz;
    if (!frameDue(now)) continue;
    steps.push(now - last);
    last = now;
  }
  return { fps: steps.length / seconds, steps, last };
}

describe('frameDue', () => {
  afterEach(() => {
    coverPage(false);
  });

  it.each([
    [30, 30],
    [60, 60],
    [120, 60],
    [144, 60],
    [165, 60],
    [240, 60],
  ])('a %i Hz screen draws %i frames a second', (hz, fps) => {
    frameDue(-1); // the clock starts anew
    expect(Math.abs(run(hz, 10).fps - fps)).toBeLessThanOrEqual(0.2);
  });

  it('leaves out frames, never time: the steps add up to the real time', () => {
    frameDue(-1);
    const { steps, last } = run(165, 10);
    expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(last, 6);
    expect(last).toBeGreaterThan(10_000 - 1000 / 60);
    expect(Math.max(...steps.slice(1))).toBeLessThan(1000 / 60 + 1000 / 165);
  });

  it('gives every loop of a frame the same answer', () => {
    frameDue(-1);
    for (let i = 1; i < 60; i++) {
      const now = (i * 1000) / 165;
      expect(frameDue(now)).toBe(frameDue(now));
    }
  });

  it('after a pause goes on at once, without a burst', () => {
    frameDue(-1);
    run(165, 1);
    const { fps, steps } = run(165, 1, 60_000);
    expect(steps[0]).toBeLessThan(7);
    expect(fps).toBeLessThanOrEqual(61);
  });

  it('draws nothing while the game covers the page', () => {
    frameDue(-1);
    coverPage(true);
    expect(run(60, 1).fps).toBe(0);
    coverPage(false);
    expect(run(60, 1, 2000).fps).toBeGreaterThan(58);
  });
});
