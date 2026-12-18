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

describe('the practice before playing by hand', () => {
  it('asks for each sign in turn; each passes once read for half a second', () => {
    const practice = createHandPractice();
    expect(practice.read([], 0)).toEqual(PRACTICE_START);
    let t = 0.04;
    for (const step of ['walk', 'back', 'look', 'use', 'rest'] as const) {
      expect(practice.read([], t).step).toBe(step);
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

  it('gives back the same view while nothing it shows has changed', () => {
    const practice = createHandPractice();
    const first = practice.read([], 0);
    expect(practice.read(['use'], 0.04)).toBe(first);
    expect(practice.read(['walk'], 0.08)).toBe(first);
    expect(practice.read(['walk'], 0.12)).not.toBe(first);
  });
});
