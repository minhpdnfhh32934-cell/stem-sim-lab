import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelFrame, coverPage, frameClock, pageCovered, requestFrame } from '@/perf/frames';

/** A screen: `run` shows it `seconds` of frames at `hz`. */
let queue = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;
function run(hz: number, seconds: number) {
  for (let i = 0; i < Math.round(hz * seconds); i++) {
    now += 1000 / hz;
    const due = [...queue.values()];
    queue = new Map();
    for (const cb of due) cb(now);
  }
}

/** A loop that goes on until `stop`: the times it ran at. */
function loop() {
  const times: number[] = [];
  let raf = 0;
  const step = (t: number) => {
    times.push(t);
    raf = requestFrame(step);
  };
  raf = requestFrame(step);
  return {
    times,
    stop: () => {
      cancelFrame(raf);
    },
  };
}

beforeEach(() => {
  queue = new Map();
  now += 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.set(++id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((k) => {
    queue.delete(k);
  });
});

afterEach(() => {
  coverPage(false);
  vi.restoreAllMocks();
});

describe('the shared beat of the animation loops', () => {
  it.each([
    [30, 30],
    [60, 60],
    [120, 60],
    [144, 60],
    [165, 60],
    [240, 60],
  ])('a %i Hz screen runs a loop %i times a second, all loops on the same frames', (hz, fps) => {
    const a = loop();
    const b = loop();
    run(hz, 10);
    expect(Math.abs(a.times.length / 10 - fps)).toBeLessThanOrEqual(0.2);
    expect(b.times).toEqual(a.times);
    a.stop();
    b.stop();
    // Nobody waits: the page sleeps.
    expect(queue.size).toBe(0);
  });

  it('leaves out frames, never time', () => {
    const a = loop();
    const from = frameClock();
    run(165, 10);
    a.stop();
    expect((a.times.at(-1) ?? 0) - from).toBeGreaterThan(10_000 - 1000 / 60 - 1000 / 165);
  });

  it('draws a picture in the beat of the step that asked for it, once', () => {
    const log: string[] = [];
    const draw = () => {
      log.push('draw');
    };
    const step = () => {
      log.push('step');
      requestFrame(draw);
      requestFrame(draw);
      if (log.length < 3) requestFrame(step);
    };
    requestFrame(step);
    run(165, 1 / 165);
    expect(log).toEqual(['step', 'draw']);
    run(165, 3 / 165);
    // The second request of the first beat is the second beat's own.
    expect(log.slice(2, 4).sort()).toEqual(['draw', 'step']);
    run(165, 1 / 10);
    expect(queue.size).toBe(0);
  });

  it('a loop that fails does not stop the others', () => {
    const bad = requestFrame(() => {
      throw new Error('bad');
    });
    const a = loop();
    expect(() => {
      run(60, 1 / 60);
    }).toThrow('bad');
    run(60, 0.5);
    expect(a.times.length).toBeGreaterThan(25);
    cancelFrame(bad);
    a.stop();
  });

  it('runs nothing while the game covers the page, and no loop sees the gap', () => {
    const a = loop();
    run(165, 1);
    const before = a.times.length;
    coverPage(true);
    expect(pageCovered()).toBe(true);
    expect(queue.size).toBe(0);
    const at = frameClock();
    run(165, 0.5);
    expect(frameClock()).toBe(at);
    expect(a.times.length).toBe(before);
    // Asked for while covered: kept for later.
    const b = loop();
    expect(queue.size).toBe(0);
    coverPage(false);
    run(165, 1);
    a.stop();
    b.stop();
    expect(b.times.length).toBeGreaterThan(55);
    const gaps = a.times.slice(1).map((t, i) => t - (a.times[i] ?? t));
    expect(Math.max(...gaps)).toBeLessThan(1000 / 60 + 2000 / 165);
  });
});
