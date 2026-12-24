import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { GasStage } from './GasStage';
import { Gas2D } from './gas';
import { gasRuntime, resetGas, useGasStore } from './gasStore';
import { maxwellBoltzmann } from './modules';

describe('a hand-edited file', () => {
  it('cannot leave the gas lessons a gas they cannot show', () => {
    const before = useGasStore.getState();
    try {
      maxwellBoltzmann.state?.set({ n: -5, T: -1, gas: 'Xx', start: 'x', eaKJ: 1e9 });
      expect(useGasStore.getState()).toMatchObject({
        n: 50,
        T: 100,
        gas: before.gas,
        start: before.start,
        eaKJ: 30,
      });
      maxwellBoltzmann.state?.set({ n: 320.4, T: 450, gas: 'He' });
      expect(useGasStore.getState()).toMatchObject({ n: 320, T: 450, gas: 'He' });
    } finally {
      useGasStore.setState(before);
      resetGas();
    }
  });
});

describe('GasStage on open (#205 C3)', () => {
  it('runs, as before', () => {
    useGasStore.setState({ running: false });
    render(<GasStage mode="maxwell" />);
    expect(useGasStore.getState().running).toBe(true);
  });

  it('opens paused with reduced motion, even when it was left running', () => {
    const restore = withReducedMotion();
    try {
      useGasStore.setState({ running: true });
      render(<GasStage mode="collision" />);
      expect(useGasStore.getState().running).toBe(false);
    } finally {
      restore();
    }
  });
});

describe('GasStage paused (#402)', () => {
  it('keeps no frame loop while paused and still draws a reset model', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const queue = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((n) => {
      queue.delete(n);
    });
    let drawn = 0;
    // A 2D context that draws nothing and counts the pictures (each one starts with a clear).
    const ctx = new Proxy(
      {},
      {
        get: (_, key) =>
          key === 'clearRect'
            ? () => {
                drawn++;
              }
            : () => {},
        set: () => true,
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    try {
      render(<GasStage mode="maxwell" />);
      expect(useGasStore.getState().running).toBe(true);
      expect(queue.size).toBeGreaterThan(0);
      act(() => {
        useGasStore.setState({ running: false });
      });
      expect(queue.size).toBe(0);
      const before = drawn;
      act(() => {
        resetGas();
      });
      expect(drawn).toBe(before + 1);
      expect(queue.size).toBe(0);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});

describe('GasStage on any screen (#481)', () => {
  it.each([60, 165, 240])('advances by the same steps on a %i Hz screen', (hz) => {
    let queue = new Map<number, FrameRequestCallback>();
    let id = 0;
    let now = performance.now() + hz * 100_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((n) => {
      queue.delete(n);
    });
    const steps: number[] = [];
    vi.spyOn(Gas2D.prototype, 'advance').mockImplementation((dt) => {
      steps.push(dt);
    });
    try {
      const view = render(<GasStage mode="collision" />);
      act(() => {
        for (let i = 0; i < hz * 2; i++) {
          now += 1000 / hz;
          const due = [...queue.values()];
          queue = new Map();
          for (const cb of due) cb(now);
        }
      });
      view.unmount();
      // 6 reduced units a second, in steps of 1/30: 360 steps in 2 s.
      expect(new Set(steps)).toEqual(new Set([1 / 30]));
      expect(Math.abs(steps.length - 360)).toBeLessThanOrEqual(6);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('GasStage samples (#481)', () => {
  it('fall on the same times after a restart and a pause', () => {
    let queue = new Map<number, FrameRequestCallback>();
    let id = 0;
    let now = performance.now() + 1e8;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((n) => {
      queue.delete(n);
    });
    const frames = (n: number) => {
      act(() => {
        for (let i = 0; i < n; i++) {
          now += 1000 / 60;
          const due = [...queue.values()];
          queue = new Map();
          for (const cb of due) cb(now);
        }
      });
    };
    try {
      const view = render(<GasStage mode="collision" />);
      frames(7);
      act(() => {
        resetGas();
      });
      frames(7);
      act(() => {
        useGasStore.setState({ running: false });
      });
      act(() => {
        useGasStore.setState({ running: true });
      });
      frames(30);
      const t = gasRuntime.history.t;
      expect(t.length).toBeGreaterThan(15);
      t.forEach((x, i) => {
        expect(x).toBeCloseTo(0.2 * i, 9);
      });
      view.unmount();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
