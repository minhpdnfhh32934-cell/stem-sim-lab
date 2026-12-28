import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayback } from './playback';

/** Manual requestAnimationFrame queue: each `frames(n)` advances n frames (of 50 ms). */
let queue = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;
function frames(n: number, ms = 50) {
  for (let i = 0; i < n; i++) {
    now += ms;
    const due = [...queue.values()];
    queue = new Map();
    act(() => {
      for (const cb of due) cb(now);
    });
  }
}

beforeEach(() => {
  queue = new Map();
  now = performance.now();
  // The loop reads its first time from performance.now(): on the test's own clock too, so the
  // first frame lasts 50 ms however busy the machine is (it was the real gap before, a flake).
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    id += 1;
    queue.set(id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((k) => {
    queue.delete(k);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('usePlayback before the first picture', () => {
  it('waits at the start while the view is loading, then plays from there', () => {
    const view = document.createElement('div');
    view.className = 'bio3d__gl';
    view.dataset.waiting = 'Đang tải mô phỏng…';
    document.body.append(view);
    const { result } = renderHook(() => usePlayback(10, { start: 0, autoplay: true, seconds: 1 }));
    frames(10);
    expect(result.current.playing).toBe(true);
    expect(result.current.t).toBe(0);
    delete view.dataset.waiting;
    frames(4);
    expect(result.current.t).toBeCloseTo(2, 6);
    view.remove();
  });
});

describe('usePlayback for the picture and for React (#481)', () => {
  it('has the exact time every frame, and gives it to React ten times a second', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return usePlayback(8, { start: 0, autoplay: true });
    });
    renders = 0;
    for (let i = 1; i <= 60; i++) {
      frames(1, 1000 / 60);
      expect(result.current.now()).toBeCloseTo(i / 60, 9);
      expect(result.current.now() - result.current.t).toBeLessThan(0.1 + 1e-6);
    }
    expect(renders).toBeGreaterThan(8);
    expect(renders).toBeLessThanOrEqual(10);
  });

  it('is exact for both as soon as it is paused, scrubbed or put back', () => {
    const { result } = renderHook(() => usePlayback(8, { start: 0, autoplay: true }));
    const both = () => [result.current.t, result.current.now()];
    frames(8, 1000 / 60);
    const paused = result.current.now();
    expect(result.current.t).toBeLessThan(paused);
    act(() => {
      result.current.toggle();
    });
    expect(both()).toEqual([paused, paused]);
    act(() => {
      result.current.toggle();
    });
    frames(8, 1000 / 60);
    act(() => {
      result.current.setT(paused);
    });
    expect(both()).toEqual([paused, paused]);
    act(() => {
      result.current.reset();
    });
    expect(both()).toEqual([0, 0]);
  });

  it('a picture whose next span React has not shown yet stays at the end of its own', () => {
    const { result } = renderHook(() =>
      usePlayback(10, { start: 9.8, autoplay: true, seconds: 10, endless: true }),
    );
    const { now: old } = result.current;
    frames(5);
    expect(result.current.page).toBe(1);
    expect(old()).toBe(10);
    expect(result.current.now()).toBeCloseTo(0.05, 6);
    act(() => {
      result.current.replay();
    });
    expect([result.current.page, result.current.now()]).toEqual([0, 0]);
  });
});

describe('usePlayback endless (#205 C5)', () => {
  it('stops at the end of the span without it, as before', () => {
    const { result } = renderHook(() => usePlayback(10, { start: 0, autoplay: true, seconds: 1 }));
    frames(30);
    expect(result.current.playing).toBe(false);
    expect(result.current.t).toBe(10);
    expect(result.current.page).toBe(0);
  });

  it('plays the next span from where the last one ended, and a new run starts at page 0', () => {
    let runKey = 'a';
    const { result, rerender } = renderHook(() =>
      usePlayback(10, { start: 0, autoplay: true, seconds: 1, endless: true, runKey }),
    );
    // 20 frames of 50 ms = one span of 10 in 1 s; 50 frames = 2.5 spans.
    frames(50);
    expect(result.current.playing).toBe(true);
    expect(result.current.page).toBe(2);
    expect(result.current.t).toBeCloseTo(5, 6);
    runKey = 'b';
    rerender();
    expect(result.current.page).toBe(0);
    frames(25);
    expect(result.current.page).toBe(1);
    act(() => {
      result.current.replay();
    });
    expect(result.current.page).toBe(0);
    expect(result.current.t).toBe(0);
  });
});
