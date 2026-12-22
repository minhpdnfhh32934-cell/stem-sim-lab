import { describe, expect, it } from 'vitest';
import { sliceAfter, Slicer } from './slicer';

// 2026-12-13 (N11 loading): work cut into slices, a frame let through once a slice's time is up;
// a slice is a share of the time, so slow frames do not stretch the work out.
describe('Slicer', () => {
  it('lets a frame through only once the slice is up, then sizes the next by that pause', async () => {
    let t = 0;
    const frames: number[] = [];
    const slicer = new Slicer(
      40,
      () => {
        frames.push(t);
        t += 10; // a quick frame
        return Promise.resolve();
      },
      { now: () => t },
    );
    await slicer.tick(); // nothing done yet
    expect(frames).toEqual([]);
    t += 39;
    await slicer.tick();
    expect(frames).toEqual([]);
    t += 1; // 40 ms of work
    expect(slicer.due).toBe(true);
    await slicer.tick();
    expect(frames).toEqual([40]);
    expect(slicer.due).toBe(false); // the slice starts again after the frame
    t += 40; // a 10 ms pause gives 30 ms at 3/4: the least, 40, holds
    await slicer.tick();
    expect(frames).toEqual([40, 90]);
    expect(slicer.pauses).toBe(2);
  });

  it('takes longer slices between slow frames, never past the most', () => {
    expect(sliceAfter(10, 40)).toBe(40);
    expect(sliceAfter(16, 40)).toBe(48); // a 60 Hz frame
    expect(sliceAfter(60, 40)).toBe(180); // a frame of a CPU slowed 4×
    expect(sliceAfter(500, 40)).toBe(600); // never a frame of more than ~0.6 s of it
    expect(sliceAfter(60, 40, { share: 0.5, maxMs: 100 })).toBe(60);
  });

  it('spends about its share of the time on the work when frames are slow', async () => {
    let t = 0;
    let work = 0;
    const slicer = new Slicer(
      40,
      () => {
        t += 60; // each frame between slices takes 60 ms
        return Promise.resolve();
      },
      { now: () => t },
    );
    for (let i = 0; i < 400; i++) {
      await slicer.tick();
      t += 5; // a step of 5 ms
      work += 5;
    }
    expect(work / t).toBeGreaterThan(0.7);
  });
});
