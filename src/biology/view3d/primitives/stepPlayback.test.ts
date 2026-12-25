import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { useStepPlayback } from './stepPlayback';

describe('useStepPlayback', () => {
  const open = () =>
    renderHook(({ run, value }) => useStepPlayback(10, run, value), {
      initialProps: { run: 'a', value: 1 },
    });

  it('plays when the view opens, and again for another run', () => {
    const { result, rerender } = open();
    expect(result.current).toMatchObject({ t: 0, playing: true });
    act(() => {
      result.current.setT(10);
    });
    rerender({ run: 'b', value: 1 });
    expect(result.current).toMatchObject({ t: 0, playing: true });
  });

  it('another value of the same run shows the finished picture at once', () => {
    const { result, rerender } = open();
    rerender({ run: 'a', value: 2 });
    expect(result.current).toMatchObject({ t: 10, playing: false });
  });

  it('reduced motion shows the finished picture, also for another run', () => {
    const restore = withReducedMotion();
    try {
      const { result, rerender } = open();
      expect(result.current).toMatchObject({ t: 10, playing: false });
      rerender({ run: 'b', value: 1 });
      expect(result.current).toMatchObject({ t: 10, playing: false });
    } finally {
      restore();
    }
  });
});
