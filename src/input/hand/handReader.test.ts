import { describe, expect, it, vi } from 'vitest';
import { createHandReader, SECOND_EVERY } from './handReader';
import { makeOpenHand } from './testing';
import type { HandFrame } from './types';

const right = makeOpenHand({ handedness: 'Right', center: { x: 0.3, y: 0.5 } });
const left = makeOpenHand({ handedness: 'Left', center: { x: 0.7, y: 0.5 } });

/** Trackers that see what is in view: the first hand only, or both. */
function setup() {
  let inView: HandFrame[] = [];
  let lost = false;
  const one = vi.fn(() => (lost ? [] : inView.slice(0, 1)));
  const two = vi.fn(() => inView);
  const read = createHandReader();
  return {
    one,
    two,
    show: (...hands: HandFrame[]) => (inView = hands),
    /** The tracker for one follows a place the hand has left. */
    lose: (l: boolean) => (lost = l),
    read: () => read(one, two),
  };
}

describe('createHandReader', () => {
  it('follows a hand alone with the quick tracker and still finds the second one soon', () => {
    const s = setup();
    s.show(right);
    for (let i = 0; i < 1 + 10 * SECOND_EVERY; i++) expect(s.read()).toEqual([right]);
    expect(s.two).toHaveBeenCalledTimes(1 + 10);
    s.show(right, left);
    let frames = 1;
    while (s.read().length < 2) frames++;
    expect(frames).toBeLessThanOrEqual(SECOND_EVERY);
    s.one.mockClear();
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([right, left]);
    expect(s.one).not.toHaveBeenCalled();
  });

  it('loses no frame of a hand that only the tracker for two still sees', () => {
    const s = setup();
    s.show(right, left);
    s.read();
    s.show(left);
    s.lose(true);
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([left]);
  });

  it('looks for both while no hand is in view', () => {
    const s = setup();
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([]);
    expect(s.one).not.toHaveBeenCalled();
  });
});
