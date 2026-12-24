import { describe, expect, it } from 'vitest';
import { moreBelow } from './useScrollCue';

const box = (scrollTop: number, clientHeight: number, scrollHeight: number, padding = 0) => {
  const el = document.body.appendChild(document.createElement('div'));
  el.style.paddingBottom = `${String(padding)}px`;
  for (const [key, value] of Object.entries({ scrollTop, clientHeight, scrollHeight }))
    Object.defineProperty(el, key, { value });
  return el;
};

describe('scroll cue (UI-09, UI-10)', () => {
  it('shows while content is hidden below, not at the end or when everything fits', () => {
    expect(moreBelow(box(0, 150, 400))).toBe(true);
    expect(moreBelow(box(240, 150, 400))).toBe(true);
    expect(moreBelow(box(250, 150, 400))).toBe(false);
    expect(moreBelow(box(0, 150, 150))).toBe(false);
    // Only the bottom margin is left below: nothing to read there.
    expect(moreBelow(box(0, 150, 170, 24))).toBe(false);
    expect(moreBelow(box(0, 150, 190, 24))).toBe(true);
    // Sub-pixel rounding at the end does not keep the cue.
    expect(moreBelow(box(249, 150, 400.5))).toBe(false);
  });
});
