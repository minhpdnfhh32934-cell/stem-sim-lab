import { describe, expect, it } from 'vitest';
import { L } from '../../common';
import { gone, stepAt, storySeconds, storyTime } from './story';

describe('story steps', () => {
  const steps = [2, 3, 1].map((seconds) => ({ seconds, text: L('a', 'a') }));

  it('names the step at each place; where one ends it is still that one', () => {
    expect([0, 0.5, 1, 1.01, 2, 3, null].map((at) => stepAt(steps, at))).toEqual([
      0, 0, 0, 1, 1, 2, 2,
    ]);
  });

  it('a place in steps is a place in the story’s own seconds, its end the outcome', () => {
    expect(storySeconds(steps)).toBe(6);
    expect([0, 0.5, 1, 2.5, 3, 9, null].map((at) => storyTime(steps, at))).toEqual([
      0, 1, 2, 5.5, 6, 6, 6,
    ]);
    expect([gone(1.25, 0), gone(1.25, 1), gone(1.25, 2), gone(null, 2)]).toEqual([1, 0.25, 0, 1]);
  });
});
