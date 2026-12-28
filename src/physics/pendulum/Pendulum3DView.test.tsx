import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { usePerfStore } from '@/perf/perfStore';
import type { SimulationHost } from '@/workers/host';
import { fmtQty } from '../common/tex';
import { PE } from './engine';
import Pendulum3DView from './Pendulum3DView';

// jsdom has no WebGL: the view's renderer is a stand-in (the scene itself is the real one).
vi.mock('@/ui/three/renderer', async (importOriginal) => {
  const { fakeRenderer } = await import('@/ui/three/testing');
  return {
    ...(await importOriginal<typeof import('@/ui/three/renderer')>()),
    webglRenderer: fakeRenderer().factory,
  };
});

// Nor can it decode the photo of the workshop: the plain stage.
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

/** The angle the 3D scene draws the bob at now (its own `state()`, read through the debug hook). */
function drawnAngle(): number | undefined {
  return (window.__simlabBio3d?.state() as { th: number } | null)?.th;
}

/** The worker answers later than the request, like the real one (in jsdom it answers at once). */
let owed: (() => void)[] = [];
function lateWorker() {
  const host = Reflect.get(sim, 'host') as SimulationHost;
  const answer = host.requestFrame.bind(host);
  vi.spyOn(host, 'requestFrame').mockImplementation((...args) => {
    owed.push(() => {
      answer(...args);
    });
  });
}
function workerAnswers() {
  act(() => {
    const due = owed;
    owed = [];
    for (const f of due) f();
  });
}

beforeEach(async () => {
  owed = [];
  usePerfStore.setState({ preference: 'medium', degraded: false });
  await sim.open('simplePendulum');
});

afterEach(() => {
  sim.shutdown();
  vi.restoreAllMocks();
  usePerfStore.setState({ preference: 'auto', degraded: false });
});

describe('the simple pendulum in 3D (#402)', () => {
  it('a parameter changed while paused moves the bob and its chip once the new frame comes', async () => {
    render(<Pendulum3DView />);
    const before = useSimStore.getState().params.theta0 ?? 0;
    await waitFor(() => {
      expect(drawnAngle()).toBeCloseTo(before, 12);
    });
    lateWorker();
    const after = Math.PI / 6;
    // α₀ is not live: the run is reset; the picture is rebuilt before the engine's new frame.
    act(() => {
      sim.setParam('theta0', after);
    });
    workerAnswers();
    expect(sim.latest?.t).toBe(0);
    expect(drawnAngle()).toBeCloseTo(after, 12);
    expect(screen.getByText(`α = ${fmtQty('vi', after, 'deg', 3)}`)).toBeTruthy();
  });

  it('says, as the 2D picture does, that a real string would go slack where a drag has put it', () => {
    /** The engine's frame with the bob at `th` (rad), turning at `om` (rad/s). */
    const frame = (th: number, om: number) => {
      act(() => {
        const s = new Float64Array(6);
        s[PE.th] = th;
        s[PE.om] = om;
        sim.renderState = s;
        useSimStore.setState((o) => ({ tick: o.tick + 1 }));
      });
    };
    render(<Pendulum3DView />);
    const slack = () => screen.queryByText(/dây thật sẽ bị chùng/);
    frame(Math.PI / 3, 0);
    expect(slack()).toBeNull();
    frame((150 * Math.PI) / 180, 0);
    expect(slack()).not.toBeNull();
    // A throw that carries it above 90°: said there, not while the string is still taut.
    frame(Math.PI / 3, 4);
    expect(slack()).toBeNull();
    frame((100 * Math.PI) / 180, 1);
    expect(slack()).not.toBeNull();
    frame(0, 1);
    expect(slack()).toBeNull();
  });

  it('writes the starting angle with its own symbol: α₀ is the amplitude in the solution', () => {
    act(() => {
      sim.setParam('theta0', Math.PI / 6);
      sim.setParam('omega0', 2);
    });
    render(<Pendulum3DView />);
    expect(screen.getByText(/ℓ = /).textContent).toContain(
      `α_bđ = ${fmtQty('vi', Math.PI / 6, 'deg', 3)}`,
    );
    expect(screen.queryByText(/α₀/)).toBeNull();
  });
});
