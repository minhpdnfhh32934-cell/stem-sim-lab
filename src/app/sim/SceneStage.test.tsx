import { act, cleanup, render, screen } from '@testing-library/react';
import { lazy } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '@/core/sim/runner';
import Throw3DView from '@/physics/projectile/Throw3DView';
import type { PhysicsScene } from '@/physics/types';
import type { SimulationHost } from '@/workers/host';
import { sim } from './runtime';
import { SceneStage } from './SceneStage';
import { usePerfStore } from '@/perf/perfStore';
import { useSimStore } from './simStore';

// The learner chose 3D (and the machine can draw it).
vi.mock('@/biology/view3d/support', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/biology/view3d/support')>()),
  useShow3d: () => ({ show3d: true, notice: undefined }),
}));

/** Manual requestAnimationFrame queue: the test drives the engine clock. */
let queue = new Map<number, FrameRequestCallback>();
let nextId = 0;
let now = 0;
function frames(n: number, ms = 1000 / 60) {
  act(() => {
    for (let i = 0; i < n; i++) {
      now = Math.max(now, performance.now()) + ms;
      const due = [...queue.values()];
      queue = new Map();
      for (const cb of due) cb(now);
    }
  });
}

/**
 * The frames a 3D view saw: like the real views, it renders again on every new frame (`tick`).
 * The real path (scene moved, chip redrawn) is tested in `Pendulum3DView.test.tsx`.
 */
let seen: (Frame | null)[] = [];
function View3D() {
  useSimStore((s) => s.tick);
  seen.push(sim.latest);
  return null;
}

beforeEach(async () => {
  queue = new Map();
  seen = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.set(++nextId, cb);
    return nextId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    queue.delete(id);
  });
  await sim.open('obliqueProjectile');
  const scene = useSimStore.getState().scene as PhysicsScene;
  render(<SceneStage scene={{ ...scene, view3d: View3D }} />);
  frames(3);
});

afterEach(() => {
  sim.shutdown();
  usePerfStore.setState({ coarse: false, degraded: false, fps: null });
  vi.restoreAllMocks();
});

function countRequests() {
  return vi.spyOn(Reflect.get(sim, 'host') as SimulationHost, 'requestFrame');
}

describe('the engine clock of a physics 3D view (#402)', () => {
  it('sends the engine nothing while paused, and keeps no frame loop going', () => {
    const requests = countRequests();
    frames(100);
    expect(requests).not.toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });

  it('ticks every frame while the run plays, then settles after a pause', () => {
    const requests = countRequests();
    act(() => {
      sim.togglePlay();
    });
    frames(30);
    expect(requests).toHaveBeenCalledTimes(30);
    act(() => {
      sim.togglePlay();
    });
    frames(3);
    requests.mockClear();
    frames(100);
    expect(requests).not.toHaveBeenCalled();
  });

  it('measures the frames while it plays: too slow, and 3D gives up pixels, then 3D (#481)', async () => {
    // A run that goes on until it is paused: a throw would be over first.
    await act(() => sim.open('simplePendulum'));
    frames(100, 50);
    expect(usePerfStore.getState()).toMatchObject({ coarse: false, fps: null });
    act(() => {
      sim.togglePlay();
    });
    frames(50, 50);
    expect(usePerfStore.getState()).toMatchObject({ coarse: true, degraded: false });
    expect(usePerfStore.getState().fps).toBeCloseTo(20, 0);
    frames(50, 50);
    expect(usePerfStore.getState().degraded).toBe(true);
    act(() => {
      sim.togglePlay();
    });
    frames(3);
    expect(usePerfStore.getState().fps).toBeNull();
  });

  it('a parameter changed while paused reaches the 3D view in a new frame', () => {
    act(() => {
      sim.togglePlay();
    });
    frames(30);
    act(() => {
      sim.togglePlay();
    });
    frames(3);
    const t = sim.latest?.t ?? 0;
    expect(t).toBeGreaterThan(0.4);
    const requests = countRequests();
    // g applies live to a projectile: the engine is told, the next frame says so.
    act(() => {
      sim.setParam('g', 20);
    });
    frames(5);
    expect(requests).toHaveBeenCalledTimes(1);
    const last = seen.at(-1);
    expect(last?.t).toBe(t);
    expect(last?.stats.intervened).toBe(true);
    requests.mockClear();
    frames(100);
    expect(requests).not.toHaveBeenCalled();
  });
});

/** Physics 3D views that draw the engine's state (`sim.renderState`). */
const VIEWS = import.meta.glob<string>('/src/physics/**/*3DView.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('a file or a problem with values the scene refuses', () => {
  it('builds no 3D view from them, and keeps one that stands while a slider passes them', async () => {
    cleanup();
    await sim.open('obliqueProjectile', { params: { h0: -1 }, sources: { h0: 'user' } });
    const scene = useSimStore.getState().scene as PhysicsScene;
    const { container } = render(<SceneStage scene={{ ...scene, view3d: View3D }} />);
    seen = [];
    frames(3);
    expect(seen).toEqual([]);
    expect(container.querySelector('canvas')).not.toBeNull();
    act(() => {
      sim.setParam('h0', 2);
    });
    frames(3);
    expect(seen.length).toBeGreaterThan(0);
    expect(container.querySelector('canvas')).toBeNull();
    act(() => {
      sim.setParams({ h0: 0, angle: 0 });
    });
    expect(useSimStore.getState().validation).not.toEqual([]);
    expect(container.querySelector('canvas')).toBeNull();
  });
});

describe('physics 3D views (#402)', () => {
  it('says that it is loading while the 3D view itself is fetched (#454)', () => {
    const scene = useSimStore.getState().scene as PhysicsScene;
    const View = lazy(() => new Promise<never>(() => {}));
    render(<SceneStage scene={{ ...scene, view3d: View }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải mô phỏng…');
  });

  it('says that it is loading until the pictures of its place are there (#454)', () => {
    render(<Throw3DView />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải mô phỏng…');
  });

  it('every view that draws the engine state moves its scene on each new frame', () => {
    const drawState = Object.entries(VIEWS).filter(([, src]) => src.includes('sim.renderState'));
    expect(drawState.length).toBeGreaterThan(10);
    for (const [file, src] of drawState) {
      // A paused run's new frame keeps its time: only `frame` makes the scene read it again.
      expect([
        file,
        /useSimStore\(\(s\) => s\.tick\)/.test(src) && /^\s+frame,$/m.test(src),
      ]).toEqual([file, true]);
    }
  });
});
