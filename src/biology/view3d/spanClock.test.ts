import { afterEach, describe, expect, it } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { logisticClock, lvClock } from '../ecology/clock';
import { useLogistic3D } from '../ecology/logistic3d/store';
import { useLogistic, useLv } from '../ecology/store';
import { useLv3D } from '../ecology/lv3d/store';
import { driftClock, hwClock } from '../genetics/clock';
import { useDrift3D } from '../genetics/drift3d/store';
import { useDrift, useHw } from '../genetics/store';
import { geneticDrift, hardyWeinberg, logisticGrowth, lotkaVolterra } from '../modules';

const clocks = { logisticClock, lvClock, driftClock, hwClock };
const start = {
  logistic: useLogistic.getState(),
  lv: useLv.getState(),
  drift: useDrift.getState(),
  hw: useHw.getState(),
};

afterEach(() => {
  useLogistic.setState(start.logistic);
  useLv.setState(start.lv);
  useDrift.setState(start.drift);
  useHw.setState(start.hw);
  for (const clock of Object.values(clocks)) clock.reset();
});

const play = (clock: (typeof clocks)[keyof typeof clocks], seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) clock.advance(1 / 60);
};

describe('population lessons on the time bar (#495)', () => {
  it('growth and predators run on, span after span, until paused', () => {
    logisticClock.open();
    play(logisticClock, 25);
    expect(logisticClock.get()?.playing).toBe(true);
    expect(useLogistic3D.getState().page).toBe(2);
    // 30 time units in 10 s.
    expect(useLogistic3D.getState().t).toBeCloseTo(15, 0);
    expect(logisticClock.get()?.text.vi).toMatch(/^t = 7[45],\d$/);
    logisticClock.play(false);
    logisticClock.reset();
    expect(useLogistic3D.getState()).toMatchObject({ t: 0, page: 0 });
  });

  it('a scrub stays in the span shown; Play at its end goes on to the next one', () => {
    lvClock.goTo(64);
    expect(useLv3D.getState()).toMatchObject({ page: 2, t: 4 });
    lvClock.seek(30);
    expect(useLv3D.getState()).toMatchObject({ page: 2, t: 30 });
    expect(lvClock.get()?.text.en).toBe('t = 90.0');
    lvClock.play(true);
    expect(useLv3D.getState()).toMatchObject({ page: 3, t: 0 });
    lvClock.play(false);
    lvClock.seek(30);
    lvClock.step();
    // A step is 1/32 of the span: 25 of its 800 computed samples.
    expect(useLv3D.getState()).toMatchObject({ page: 4, t: 30 / 32 });
  });

  it('other inputs are another run: its first span, at the same share of it', () => {
    logisticClock.goTo(75);
    useLogistic.setState({ r: 0.8 });
    expect(useLogistic3D.getState()).toMatchObject({ page: 0, t: 15 });
    useLogistic.setState({ tEnd: 60 });
    expect(useLogistic3D.getState().t).toBe(30);
  });

  it('generations go from 0 to the last one, whole on every step, and stop', () => {
    driftClock.open();
    play(driftClock, 13);
    expect(driftClock.get()).toMatchObject({ playing: false, at: 150, kind: 'steps' });
    expect(driftClock.get()?.text.vi).toBe('Thế hệ 150/150');
    driftClock.seek(7);
    expect(useDrift3D.getState().t).toBe(7);
    driftClock.step();
    expect(driftClock.get()?.text.vi).toBe('Thế hệ 8/150');
    hwClock.step();
    expect(hwClock.get()?.text.vi).toBe('Thế hệ 1/10');
  });

  it('a change of the model by the learner stops a run of generations', () => {
    driftClock.open();
    play(driftClock, 3);
    useDrift.setState({ generations: 60 });
    expect(driftClock.advance(1 / 60)).toBe(false);
    expect(useDrift3D.getState().t).toBeLessThan(60);
  });

  it('files keep the inputs only: one from before opens at the start', () => {
    logisticGrowth.state?.set({ N0: 42, r: 1.25, K: 500, tEnd: 20 });
    expect(logisticClock.get()).toMatchObject({ at: 0, to: 20 });
    for (const view of [logisticGrowth, lotkaVolterra, geneticDrift, hardyWeinberg]) {
      const keys = Object.keys(view.state?.get() ?? {});
      expect(keys).not.toContain('t');
      expect(keys).not.toContain('page');
    }
  });

  it('nothing starts by itself with reduced motion', () => {
    const restore = withReducedMotion();
    try {
      for (const clock of Object.values(clocks)) {
        clock.open();
        expect(clock.get()).toMatchObject({ playing: false, at: 0 });
      }
    } finally {
      restore();
    }
  });
});
