import { afterEach, describe, expect, it } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { bohrClock, shellAngle } from './bohrClock';
import { useBohrStore } from './bohrStore';
import { bohrModel } from './modules';

afterEach(() => {
  bohrClock.reset();
  useBohrStore.setState({ nLower: 2, nUpper: 3 });
});

describe('the Bohr model on the time bar (#495)', () => {
  it('goes round until paused, and shows no time', () => {
    bohrClock.open();
    for (let i = 0; i < 76 * 60; i++) bohrClock.advance(1 / 60);
    const frame = bohrClock.get();
    expect(frame).toMatchObject({ kind: 'steps', playing: true });
    expect(frame?.at).toBeCloseTo(1 / 75, 3);
    expect(frame?.text.vi).not.toMatch(/\d/);
  });

  it('every shell ends where an electron of it stood: no jump where the round starts again', () => {
    for (let i = 0; i < 7; i++)
      for (const count of [1, 2, 3, 8, 18, 32]) {
        const places = (shellAngle(1, i, count) * count) / (2 * Math.PI);
        expect(places).toBeCloseTo(Math.round(places), 9);
        expect(places).toBeGreaterThanOrEqual(1);
      }
    expect(shellAngle(1, 0, 2)).toBeGreaterThan(shellAngle(1, 3, 2));
  });

  it('another transition does not stop it, and a file keeps its levels only', () => {
    bohrClock.play(true);
    bohrClock.advance(1);
    useBohrStore.setState({ nUpper: 5 });
    expect(bohrClock.advance(1)).toBe(true);
    expect(bohrModel.state?.get()).toMatchObject({ levels: { nLower: 2, nUpper: 5 } });
    bohrModel.state?.set({ element: { selected: 1 }, levels: { nLower: 1, nUpper: 2 } });
    expect(useBohrStore.getState()).toMatchObject({ nLower: 1, nUpper: 2 });
  });

  it('stands still with reduced motion', () => {
    const restore = withReducedMotion();
    try {
      bohrClock.open();
      expect(bohrClock.get()?.playing).toBe(false);
    } finally {
      restore();
    }
  });
});
