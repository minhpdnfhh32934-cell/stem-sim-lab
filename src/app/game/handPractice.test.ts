import { describe, expect, it } from 'vitest';
import { createHandPractice, PRACTICE_START, type PracticeStep } from './handPractice';

/** Readings `every` s apart from `from` for `seconds`; returns the time after the last one. */
function feed(
  practice: ReturnType<typeof createHandPractice>,
  shown: (i: number) => readonly PracticeStep[],
  from: number,
  seconds: number,
  every = 0.04,
): number {
  let t = from;
  for (let i = 0; t < from + seconds - 1e-9; i++, t += every) practice.read(shown(i), t);
  return t;
}

const fist = (x: number, id = 1, hand: 0 | 1 = 0) => ({ hand, id, x, y: 0 });

/** A practice at its fifth step, the fist of the fourth still closed and moved this far. */
function atDrag(x: number) {
  const practice = createHandPractice();
  let t = 0;
  for (const step of ['walk', 'back', 'look', 'use'] as const) t = feed(practice, () => [step], t, 0.6);
  expect(practice.read(['use'], t, fist(x)).step).toBe('drag');
  return practice;
}

describe('the practice before playing by hand', () => {
  it('asks for each sign in turn; each passes once read for half a second', () => {
    const practice = createHandPractice();
    expect(practice.read([], 0)).toEqual(PRACTICE_START);
    let t = 0.04;
    for (const step of ['walk', 'back', 'look', 'use', 'drag', 'rest'] as const) {
      expect(practice.read([], t).step).toBe(step);
      if (step === 'drag') {
        practice.read(['use'], t, fist(0));
        practice.read(['use'], t + 0.04, fist(0.3));
        practice.read(['look'], t + 0.08);
        t += 0.12;
        continue;
      }
      t = feed(practice, () => [step], t, 0.44);
      expect(practice.read([step], t).step).toBe(step);
      expect(practice.read([step], t + 0.04).held).toBeGreaterThan(0.9);
      t = feed(practice, () => [step], t + 0.08, 0.08);
    }
    expect(practice.read(['walk'], t)).toEqual({ step: null, held: 0, tip: false });
  });

  it('another sign, or the right one too briefly, does not pass', () => {
    const practice = createHandPractice();
    let t = feed(practice, () => ['look', 'use', 'rest'], 0, 2);
    expect(practice.read([], t)).toMatchObject({ step: 'walk', held: 0 });
    // Shown, gone, shown again: the time starts again.
    t = feed(practice, (i) => (i < 8 ? ['walk'] : []), t, 0.8);
    t = feed(practice, () => ['walk'], t, 0.3);
    expect(practice.read(['walk'], t).step).toBe('walk');
  });

  it('at 10 readings a second, a missed or misread picture or two do not start the time again', () => {
    const practice = createHandPractice();
    // Read, read, missed, misread, read…: half a second goes by with the sign shown.
    const shown = (i: number): readonly PracticeStep[] =>
      i % 4 === 2 ? [] : i % 4 === 3 ? ['look'] : ['walk'];
    let t = feed(practice, shown, 0, 0.6, 0.1);
    expect(practice.read([], t).step).toBe('back');
    t = feed(practice, (i) => (i % 4 === 2 ? [] : ['back']), t, 0.8, 0.1);
    expect(practice.read([], t).step).toBe('look');
    // Three in a row are too many.
    const again = createHandPractice();
    const u = feed(again, (i) => (i % 5 < 2 ? ['walk'] : []), 0, 3, 0.1);
    expect(again.read([], u).step).toBe('walk');
  });

  it('a step not passed within four seconds shows a tip; the next step starts without one', () => {
    const practice = createHandPractice();
    let t = feed(practice, () => [], 0, 3.9);
    expect(practice.read([], t).tip).toBe(false);
    t = feed(practice, () => [], t, 0.2);
    expect(practice.read([], t).tip).toBe(true);
    t = feed(practice, () => ['walk'], t, 0.6);
    expect(practice.read([], t)).toMatchObject({ step: 'back', tip: false });
  });

  it('the pull passes once the fist has been moved and then opened', () => {
    const practice = atDrag(0.4);
    // The fist of the step before goes on: what it moved until now does not count.
    expect(practice.read(['use'], 3, fist(0.4)).held).toBe(0);
    expect(practice.read(['use'], 3.1, fist(0.47)).held).toBeCloseTo(0.47, 1);
    expect(practice.read(['use'], 3.2, fist(0.6))).toMatchObject({ step: 'drag', held: 1 });
    // Held still, or brought back: it has been pulled.
    expect(practice.read(['use'], 3.3, fist(0.42)).held).toBe(1);
    expect(practice.read([null], 3.4, fist(0.42)).step).toBe('drag');
    expect(practice.read([null, 'look'], 3.5, fist(0.42)).step).toBe('drag');
    expect(practice.read(['look'], 3.6)).toEqual({ step: 'rest', held: 0, tip: false });
  });

  it('a fist opened in place, or a pull by a hand that is gone, does not pass', () => {
    const practice = atDrag(0);
    practice.read(['use'], 3, fist(0));
    practice.read(['use'], 3.1, fist(0.05));
    expect(practice.read(['look'], 3.2).step).toBe('drag');
    // Another fist counts from its own closing.
    expect(practice.read(['use'], 3.3, fist(0.1, 2)).held).toBe(0);
    expect(practice.read(['use'], 3.4, fist(0.4, 2)).held).toBe(1);
    // Another hand in its place.
    practice.reset([true, false]);
    expect(practice.read(['look'], 3.5)).toMatchObject({ step: 'drag', held: 0 });
  });

  it('gives back the same view while nothing it shows has changed', () => {
    const practice = createHandPractice();
    const first = practice.read([], 0);
    expect(practice.read(['use'], 0.04)).toBe(first);
    expect(practice.read(['walk'], 0.08)).toBe(first);
    expect(practice.read(['walk'], 0.12)).not.toBe(first);
  });
});
