import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { GasStage } from './GasStage';
import { Gas2D } from './gas';
import { gasClock } from './gasClock';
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

describe('the gas on the time bar (#495)', () => {
  const moment = () => {
    const g = gasRuntime.gas;
    return [g?.time, ...Array.from(g?.x ?? [])];
  };

  it('opens running, and paused with reduced motion even when it was left running', () => {
    gasClock.open();
    expect(gasClock.get()?.playing).toBe(true);
    const restore = withReducedMotion();
    try {
      gasClock.open();
      expect(gasClock.get()?.playing).toBe(false);
    } finally {
      restore();
    }
  });

  it('paused, the panels are told of the moment the gas stands at', () => {
    gasClock.play(true);
    gasClock.advance(1 / 60);
    gasClock.advance(1 / 60); // too soon after the last word to the panels
    const { version } = useGasStore.getState();
    gasClock.play(false);
    expect(useGasStore.getState().version).toBeGreaterThan(version);
  });

  it('runs on to a later moment by the same steps; the only way back is the start', () => {
    useGasStore.setState({ mode: 'collision', n: 60 });
    resetGas();
    gasClock.play(true);
    for (let i = 0; i < 60; i++) gasClock.advance(1 / 60);
    gasClock.play(false);
    const played = moment();
    expect(played[0]).toBeCloseTo(6, 1);
    gasClock.seek(3);
    expect(moment()).toEqual(played);
    gasClock.seek(0);
    expect(gasRuntime.gas?.time).toBe(0);
    expect(gasRuntime.history.t).toEqual([0]);
    gasClock.seek(played[0] ?? NaN);
    expect(moment()).toEqual(played);
    expect(gasClock.get()?.text.vi).toBe('t = 6,0 τ');
    gasClock.reset();
    expect(gasRuntime.gas?.time).toBe(0);
  });

  it('never reaches the end of the bar: its range grows before', () => {
    useGasStore.setState({ mode: 'collision', n: 50 });
    resetGas();
    for (const t of [53, 59, 60, 113, 120]) {
      gasClock.seek(t);
      const frame = gasClock.get();
      expect(frame?.at).toBeCloseTo(t, 6);
      expect(frame?.to).toBeGreaterThan(t);
    }
    resetGas();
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
      act(() => {
        gasClock.play(true);
      });
      expect(queue.size).toBeGreaterThan(0);
      act(() => {
        gasClock.play(false);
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

describe('the gas on any screen (#481)', () => {
  it.each([60, 165, 240])('advances by the same steps on a %i Hz screen', (hz) => {
    useGasStore.setState({ mode: 'collision', n: 60 });
    resetGas();
    const steps: number[] = [];
    const advance = Object.getOwnPropertyDescriptor(Gas2D.prototype, 'advance')?.value as (
      this: Gas2D,
      dt: number,
    ) => void;
    vi.spyOn(Gas2D.prototype, 'advance').mockImplementation(function (this: Gas2D, dt) {
      steps.push(dt);
      advance.call(this, dt);
    });
    try {
      gasClock.play(true);
      for (let i = 0; i < hz * 2; i++) gasClock.advance(1 / hz);
      // 6 reduced units a second, in steps of 1/30: 360 steps in 2 s.
      expect(new Set(steps)).toEqual(new Set([1 / 30]));
      expect(Math.abs(steps.length - 360)).toBeLessThanOrEqual(1);
    } finally {
      gasClock.play(false);
      vi.restoreAllMocks();
    }
  });

  it('takes its samples at the same times after a restart and a pause', () => {
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) gasClock.advance(1 / 60);
    };
    gasClock.play(true);
    frames(7);
    resetGas();
    frames(7);
    gasClock.play(false);
    gasClock.play(true);
    frames(30);
    gasClock.play(false);
    const t = gasRuntime.history.t;
    expect(t.length).toBeGreaterThan(15);
    t.forEach((x, i) => {
      expect(x).toBeCloseTo(0.2 * i, 9);
    });
  });
});
