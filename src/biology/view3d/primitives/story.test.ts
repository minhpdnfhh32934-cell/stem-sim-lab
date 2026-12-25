import { describe, expect, it } from 'vitest';
import { L } from '../../common';
import { stepAt, storySeconds } from './story';

describe('story steps', () => {
  it('names the step at each moment, the last one at the end', () => {
    const steps = [2, 3, 1].map((seconds) => ({ seconds, text: L('a', 'a') }));
    expect(storySeconds(steps)).toBe(6);
    expect([0, 1.9, 2, 4.9, 5, 6, 99].map((t) => stepAt(steps, t))).toEqual([0, 0, 1, 1, 2, 2, 2]);
  });
});
