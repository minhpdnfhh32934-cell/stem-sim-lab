import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { frameMeter, shownTime, useFrameLoop } from './loop';

/** Manual requestAnimationFrame queue: each `frames(n)` advances n frames of `ms`. */
let queue = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;
function frames(n: number, ms = 1000 / 60) {
  for (let i = 0; i < n; i++) {
    now += ms;
    const due = [...queue.values()];
    queue = new Map();
    act(() => {
      for (const cb of due) cb(now);
    });
  }
}
const fps = () => usePerfStore.getState().fps;

beforeEach(() => {
  queue = new Map();
  now += 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    id += 1;
    queue.set(id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((k) => {
    queue.delete(k);
  });
  usePerfStore.setState({ fps: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  usePerfStore.setState({ fps: null });
});

describe('useFrameLoop frame rate (#402)', () => {
  it('publishes the frame rate while a 3D scene runs, and null once it stops', () => {
    let running = true;
    const { rerender } = renderHook(() => {
      useFrameLoop(running, () => true);
    });
    frames(10);
    // Published on the 2D stage's rhythm (every 400 ms), not on every frame.
    expect(fps()).toBeNull();
    frames(30);
    expect(fps()).toBeCloseTo(60, 6);
    running = false;
    rerender();
    expect(fps()).toBeNull();
    expect(queue.size).toBe(0);
  });

  it('goes back to null when the view unmounts', () => {
    const { unmount } = renderHook(() => {
      useFrameLoop(true, () => true);
    });
    frames(40, 1000 / 30);
    expect(fps()).toBeCloseTo(30, 0);
    unmount();
    expect(fps()).toBeNull();
  });

  it('goes back to null when the scene ends its own loop', () => {
    let left = 40;
    renderHook(() => {
      useFrameLoop(true, () => --left > 0);
    });
    frames(30);
    expect(fps()).not.toBeNull();
    frames(10);
    expect(left).toBe(0);
    expect(fps()).toBeNull();
    expect(queue.size).toBe(0);
  });

  it('does not count the frames of a hidden page', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    renderHook(() => {
      useFrameLoop(true, () => true);
    });
    frames(40);
    expect(fps()).toBeNull();
  });
});

describe('the overload ladder of a 3D view with two loops (#481)', () => {
  afterEach(() => {
    usePerfStore.setState({ coarse: false, degraded: false });
  });

  it('half the pixels get their own 45 slow frames before the tier goes down', () => {
    usePerfStore.setState({ preference: 'medium', coarse: false, degraded: false });
    const [engine, picture] = [frameMeter(), frameMeter()];
    const slow = (n: number) => {
      for (let i = 0; i < n; i++) {
        now += 50;
        engine.frame(now, 0.05);
        picture.frame(now, 0.05);
      }
    };
    slow(45);
    expect(usePerfStore.getState()).toMatchObject({ coarse: true, degraded: false });
    slow(40);
    expect(usePerfStore.getState().degraded).toBe(false);
    slow(10);
    expect(usePerfStore.getState().degraded).toBe(true);
  });
});

it('shownTime: ten steps a second while it plays, the exact time when it stands', () => {
  expect(shownTime({ t: 1.2345, playing: true })).toBe(1.2);
  expect(shownTime({ t: 1.2345, playing: false })).toBe(1.2345);
});
