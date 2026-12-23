import { describe, expect, it } from 'vitest';
import { GO_AND_RETURN_CHALLENGE, GO_AND_RETURN_POE } from './learning';
import { goAndReturn } from './scenes';

const value = (params: Record<string, number>, answer: string) =>
  goAndReturn.solve(params, 'en').answers.find((item) => item.id === answer)?.value;

describe('goAndReturn learning', () => {
  it('leaves the challenge unsolved at its start and solves it with the computed return speed', () => {
    const start = { ...goAndReturn.defaults, ...GO_AND_RETURN_CHALLENGE.start };
    const target = GO_AND_RETURN_CHALLENGE.goal;
    if (target.kind !== 'target') throw new Error('The average-speed challenge needs a target');
    const initial = value(start, target.answer);
    const solved = value({ ...start, v2: 1.5 }, target.answer);
    expect(initial).not.toBeCloseTo(target.value, 3);
    expect(solved).toBeCloseTo(target.value, 12);
    expect(value({ ...start, v2: 1.4 }, target.answer)).toBeCloseTo(1.1666666667, 9);
  });

  it('computes the prediction as a decrease when the return leg doubles', () => {
    const start = { ...goAndReturn.defaults, ...GO_AND_RETURN_POE.start };
    const before = value(start, GO_AND_RETURN_POE.answer);
    const after = value(
      {
        ...start,
        [GO_AND_RETURN_POE.param]: start[GO_AND_RETURN_POE.param]! * GO_AND_RETURN_POE.factor,
      },
      GO_AND_RETURN_POE.answer,
    );
    expect(before).toBe(3);
    expect(after).toBe(0);
    expect(GO_AND_RETURN_POE.choices).toContainEqual({ kind: 'direction', dir: 'down' });
  });
});
