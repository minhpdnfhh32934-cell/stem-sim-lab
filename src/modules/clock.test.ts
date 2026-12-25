import { afterEach, describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { UndoHistory } from '@/app/project/undo';
import { withReducedMotion } from '@/ui/three/testing';
import { bindStore, inputsOf } from './binding';
import { clockWrites, storeClock, type Track } from './clock';

const L = (vi: string) => ({ vi, en: vi });

/** A lesson 0 … 10 that takes 10 s, standing at 4. */
function lesson(o: Partial<Track> = {}, at = 4) {
  const store = createStore(() => ({ x: at, other: 1, on: true }));
  const clock = storeClock(
    store,
    (s) =>
      s.on
        ? { kind: 'time', at: s.x, from: 0, to: 10, step: 1, seconds: 10, text: L(''), ...o }
        : null,
    (x) => ({ x }),
    (patch) => {
      store.setState(patch);
    },
  );
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 20); i++) clock.advance(1 / 20);
  };
  return { store, clock, run, x: () => store.getState().x, playing: () => clock.get()?.playing };
}

describe('storeClock (#495)', () => {
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
  });

  it('opening plays from the start up to where the lesson stands, then stops there exactly', () => {
    const { clock, run, x, playing } = lesson({}, 4.03);
    clock.open();
    expect([x(), playing()]).toEqual([0, true]);
    run(2);
    expect(x()).toBeCloseTo(2, 9);
    run(3);
    expect([x(), playing()]).toEqual([4.03, false]);
  });

  it('the end of the bar is the end, also when it is no whole number of steps', () => {
    const store = createStore(() => ({ t: 0 }));
    const clock = storeClock(
      store,
      ({ t }) => ({
        kind: 'time',
        at: t,
        from: 0,
        to: 116.08,
        step: 5,
        seconds: 10,
        text: L(''),
      }),
      (t) => ({ t }),
      (patch) => {
        store.setState(patch);
      },
    );
    clock.seek(116.08);
    expect(store.getState().t).toBe(116.08);
    clock.seek(115);
    clock.step();
    expect(store.getState().t).toBe(116.08);
  });

  it('an opening run cut short by another opening keeps the lesson’s own moment', () => {
    const { store, clock, run, x, playing } = lesson({}, 8);
    clock.open();
    run(2);
    clock.open();
    run(1);
    // Another part, where nothing moves, and back.
    store.setState({ on: false });
    clock.open();
    store.setState({ on: true });
    clock.open();
    run(20);
    expect([x(), playing()]).toEqual([8, false]);
    // Paused by the learner: that is the moment now.
    clock.open();
    run(3);
    clock.play(false);
    clock.open();
    run(20);
    expect(x()).toBeCloseTo(3, 9);
  });

  it('a range that gets shorter while a parameter is typed never writes over the moment', () => {
    const store = createStore(() => ({ t: 0, T: 55 }));
    const clock = storeClock(
      store,
      ({ t, T }) => ({
        kind: 'time',
        at: t,
        from: 0,
        to: 5 * T,
        step: 1,
        seconds: 10,
        text: L(''),
      }),
      (t) => ({ t }),
      (patch) => {
        store.setState(patch);
      },
    );
    const run = (s: number) => {
      for (let i = 0; i < s * 20; i++) clock.advance(1 / 20);
    };
    clock.play(true);
    run(6);
    const t = store.getState().t;
    expect(t).toBeCloseTo(165, 0);
    for (const T of [1, 12, 120]) {
      store.setState({ T });
      run(0.1);
    }
    expect(store.getState()).toEqual({ t, T: 120 });
    // The same during an opening run: the lesson goes to the moment it stood at.
    store.setState({ t: 110, T: 55 });
    clock.open();
    run(0.5);
    store.setState({ T: 5 });
    run(8);
    expect(store.getState().t).toBe(110);
    clock.step();
    expect(store.getState().t, 'no step back to the end').toBe(110);
    // Shorter than where the run is by now: still the moment it stood at.
    store.setState({ t: 110, T: 55 });
    clock.open();
    run(3);
    expect(store.getState().t).toBeGreaterThan(50);
    store.setState({ T: 10 });
    run(1);
    expect(store.getState().t).toBe(110);
    // On its way from the start to an end that is gone: it stays where it is.
    store.setState({ t: 0, T: 55 });
    clock.open();
    run(3);
    const passing = store.getState().t;
    store.setState({ T: 5 });
    run(1);
    expect(store.getState().t).toBe(passing);
  });

  it('opening: a lesson at its start plays to the end; a step or a value the learner chose stays', () => {
    const start = lesson({}, 0);
    start.clock.open();
    start.run(2);
    // Cut short by another opening: it is still on its way to the end.
    start.clock.open();
    start.run(11);
    expect([start.x(), start.playing()]).toEqual([10, false]);
    const steps = lesson({ kind: 'steps' });
    steps.clock.open();
    steps.run(11);
    expect(steps.x()).toBe(4);
    const sweep = lesson({ kind: 'sweep' }, 0);
    sweep.clock.open();
    expect([sweep.x(), sweep.playing()]).toEqual([0, false]);
  });

  it('another part of the lesson opened during a run: the part left stands at its own moment', () => {
    const store = createStore<{ part: 'a' | 'b'; a: number; b: number }>(() => ({
      part: 'a',
      a: 6,
      b: 8,
    }));
    const clock = storeClock(
      store,
      (s) => ({ kind: 'time', at: s[s.part], from: 0, to: 10, step: 1, seconds: 10, text: L('') }),
      (at, s) => (s.part === 'a' ? { a: at } : { b: at }),
      (patch) => {
        store.setState(patch);
      },
    );
    clock.open();
    for (let i = 0; i < 40; i++) clock.advance(1 / 20);
    expect(store.getState().a).toBeCloseTo(2, 9);
    store.setState({ part: 'b' });
    clock.open();
    expect(store.getState()).toEqual({ part: 'b', a: 6, b: 0 });
    clock.rest();
    expect([store.getState().b, clock.get()?.playing]).toEqual([8, false]);
  });

  it('what is saved during an opening run is the lesson’s own moment, never the passing one', () => {
    const { store, clock, run, x } = lesson({}, 8);
    const state = bindStore(store, ['x', 'other']);
    const saved = () => inputsOf({ state, clock });
    clock.open();
    run(3);
    expect(x()).toBeCloseTo(3, 9);
    expect(saved()).toEqual({ x: 8, other: 1 });
    // The learner's own change beside it, and the learner's own moment.
    store.setState({ other: 2 });
    expect(saved()).toEqual({ x: 8, other: 2 });
    clock.play(false);
    expect(saved().x).toBeCloseTo(3, 9);
    // A run the learner started is where it is.
    clock.play(true);
    run(1);
    expect(saved().x).toBeCloseTo(4, 9);
    clock.open();
    store.setState({ x: 5.5 });
    expect(saved().x).toBe(5.5);
  });

  it('opening leaves alone: reduced motion, a value past the range, a part where nothing moves', () => {
    const past = lesson({}, 25);
    past.clock.open();
    expect([past.x(), past.playing()]).toEqual([25, false]);
    const still = lesson();
    still.store.setState({ on: false });
    still.clock.open();
    expect(still.clock.get()).toBeNull();
    restore = withReducedMotion();
    const calm = lesson();
    calm.clock.open();
    expect([calm.x(), calm.playing()]).toEqual([4, false]);
    // The learner may still play it.
    calm.clock.play(true);
    calm.run(1);
    expect(calm.x()).toBeCloseTo(5, 9);
  });

  it('play goes to the end; played again there, it starts over; the speed changes only the pace', () => {
    const { clock, run, x, playing } = lesson();
    clock.play(true);
    run(7);
    expect([x(), playing()]).toEqual([10, false]);
    clock.speed.set(2);
    clock.play(true);
    run(2);
    expect(x()).toBeCloseTo(4, 9);
    clock.play(false);
    run(1);
    expect(x()).toBeCloseTo(4, 9);
  });

  it('a periodic lesson goes round until paused', () => {
    const { clock, run, x, playing } = lesson({ loop: true });
    clock.open();
    run(23);
    expect(x()).toBeCloseTo(7, 9);
    expect(playing()).toBe(true);
  });

  it('scrubbing and stepping pause it; both stay inside the range', () => {
    const { clock, x, playing } = lesson({ step: 2 });
    clock.play(true);
    clock.seek(7.77);
    expect([x(), playing()]).toEqual([7.8, false]);
    clock.step();
    expect(x()).toBe(8);
    clock.step();
    clock.step();
    expect(x()).toBe(10);
    clock.seek(-3);
    expect(x()).toBe(0);
    clock.seek(6);
    clock.reset();
    expect(x()).toBe(0);
  });

  it('a value the learner sets while it plays stays on screen; another parameter does not stop it', () => {
    const { store, clock, run, x, playing } = lesson();
    clock.play(true);
    run(1);
    store.setState({ other: 2 });
    run(1);
    expect(playing()).toBe(true);
    store.setState({ x: 3.3 });
    run(1);
    expect([x(), playing()]).toEqual([3.3, false]);
  });

  it('undo keeps the learner’s changes only, not the seconds that went by', () => {
    const { store, clock, run, x } = lesson();
    const binding = bindStore(store, ['x', 'other']);
    const undo = new UndoHistory(
      {
        read: () => ({ kind: 'module', state: binding.get() }),
        write: (e) => {
          if (e.kind === 'module') binding.set(e.state);
        },
        subscribe: (cb) => binding.subscribe(cb),
      },
      () => undefined,
    );
    clock.play(true);
    run(3);
    expect(undo.undo()).toBe(false);
    store.setState({ other: 5 });
    run(1);
    expect(undo.undo()).toBe(true);
    expect(store.getState().other).toBe(1);
    expect(x()).toBeCloseTo(7, 9);
    expect(clockWrites()).toBe(false);
    // A scrub is the learner's own.
    clock.seek(2);
    expect(undo.undo()).toBe(true);
    expect(x()).toBeCloseTo(7, 9);
    undo.dispose();
  });

  it('undo during an opening run goes back to the lesson’s own moment, never to a passing one', () => {
    const { store, clock, run, x } = lesson({}, 8);
    const state = bindStore(store, ['x', 'other']);
    const undo = new UndoHistory(
      {
        read: () => ({ kind: 'module', state: inputsOf({ state, clock }) }),
        write: (e) => {
          if (e.kind === 'module') state.set(e.state);
        },
        subscribe: (cb) => state.subscribe(cb),
      },
      () => undefined,
    );
    for (const seconds of [0, 2]) {
      clock.open();
      run(seconds);
      store.setState({ other: 5 });
      expect(undo.undo()).toBe(true);
      expect(store.getState(), `${String(seconds)} s in`).toMatchObject({ x: 8, other: 1 });
    }
    expect(x()).toBe(8);
    undo.dispose();
  });
});
