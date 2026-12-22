import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { GasStage } from './GasStage';
import { resetGas, useGasStore } from './gasStore';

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
