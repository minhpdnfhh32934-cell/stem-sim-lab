import { describe, expect, it } from 'vitest';
import { CATCH_UP_CHALLENGE, CATCH_UP_POE } from './learning';
import { catchUp } from './scenes';

const value = (params: Record<string, number>, answer: string) =>
  catchUp.solve(params, 'en').answers.find((item) => item.id === answer)?.value;

describe('catchUp learning', () => {
  it('starts the door challenge unsolved and reaches 6 m with a = 0.75 m/s²', () => {
    const start = { ...catchUp.defaults, ...CATCH_UP_CHALLENGE.start };
    const target = CATCH_UP_CHALLENGE.goal;
    if (target.kind !== 'target') throw new Error('The catch-up challenge needs a target');
    expect(value(start, target.answer)).not.toBeCloseTo(target.value, 1);
    expect(value({ ...start, a: 0.75 }, target.answer)).toBeCloseTo(6, 12);
    expect(value({ ...start, a: 0.7 }, target.answer)).toBeCloseTo(6.2142857143, 9);
    expect(value({ ...start, a: 0.8 }, target.answer)).toBeCloseTo(5.8125, 9);
  });

  it('predicts that doubling A acceleration leaves its catch speed unchanged', () => {
    const start = { ...catchUp.defaults, ...CATCH_UP_POE.start };
    const before = value(start, CATCH_UP_POE.answer);
    const after = value(
      { ...start, [CATCH_UP_POE.param]: start[CATCH_UP_POE.param]! * CATCH_UP_POE.factor },
      CATCH_UP_POE.answer,
    );
    expect(before).toBeCloseTo(1.6, 12);
    expect(after).toBeCloseTo(before!, 12);
    expect(CATCH_UP_POE.choices).toContainEqual({ kind: 'direction', dir: 'same' });
  });
});
