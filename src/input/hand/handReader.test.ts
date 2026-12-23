import { describe, expect, it, vi } from 'vitest';
import { createHandReader, KEEP_TWO, SECOND_EVERY } from './handReader';
import { makeOpenHand } from './testing';
import type { HandFrame } from './types';

const right = makeOpenHand({ handedness: 'Right', center: { x: 0.3, y: 0.5 } });
const left = makeOpenHand({ handedness: 'Left', center: { x: 0.7, y: 0.5 } });
/** Every hand found is the player's. */
const every = (found: HandFrame[]) => found;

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
    read: () => read(one, two, 1, every),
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
    while (s.read().length < 2 && frames <= SECOND_EVERY) frames++;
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

  it('keeps a hand in view when the quick tracker goes back to the one that comes back', () => {
    const s = setup();
    s.show(left);
    s.read();
    s.read();
    s.show(left, right);
    for (let i = 0; i < SECOND_EVERY; i++) s.read();
    s.show(right);
    expect(s.read()).toEqual([right]);
    // The quick tracker sees the left hand where it last followed it.
    s.show(left, right);
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([left, right]);
  });

  it('a hand in view is gone only when neither tracker sees it', () => {
    const s = setup();
    s.show(right);
    s.read();
    s.two.mockImplementation(() => []);
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([right]);
    // The trackers go on disagreeing.
    s.two.mockImplementation(() => [left]);
    for (let i = 0; i < SECOND_EVERY; i++) s.read();
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([left, right]);
    s.lose(true);
    expect(s.read()).toEqual([left]);
  });

  it('goes on looking for two for a while after one of them is missed', () => {
    const s = setup();
    s.show(right, left);
    s.read();
    s.show(right);
    s.read();
    s.show(right, left);
    expect(s.read()).toEqual([right, left]);
    s.show(right);
    s.read();
    s.one.mockClear();
    for (let i = 0; i < KEEP_TWO; i++) s.read();
    expect(s.one).not.toHaveBeenCalled();
    s.read();
    expect(s.one).toHaveBeenCalled();
  });

  it('a wrong label does not call for the slower tracker', () => {
    const s = setup();
    s.show(right);
    s.read();
    s.show({ ...right, handedness: 'Left' });
    expect(s.read()).toHaveLength(1);
    expect(s.two).toHaveBeenCalledTimes(1);
  });

  it('keeps a quick hand when another one appears where it was', () => {
    const s = setup();
    s.show(right);
    s.read();
    const moved = makeOpenHand({ handedness: 'Right', center: { x: 0.46, y: 0.5 } });
    const there = makeOpenHand({ handedness: 'Left', center: { x: 0.29, y: 0.5 } });
    s.two.mockImplementation(() => [there]);
    s.show(moved);
    expect(s.read()).toEqual([there, moved]);
  });

  it('keeps both hands when a wrong label makes one fit both', () => {
    const at = (handedness: 'Left' | 'Right', x: number) =>
      makeOpenHand({ handedness, center: { x, y: 0.5 } });
    const s = setup();
    s.show(at('Right', 0.4), at('Right', 0.51));
    s.read();
    const [a, b] = [at('Right', 0.4), at('Left', 0.51)];
    s.two.mockImplementation(() => [a]);
    s.one.mockImplementation(() => [b]);
    expect(s.read()).toEqual([a, b]);
  });

  it('gives one hand once when the trackers differ on its wrist', () => {
    const s = setup();
    s.show(right);
    s.read();
    const image = right.image.map((p, k) => (k === 0 ? { ...p, x: p.x - 0.16 } : p));
    const other = { ...right, image };
    s.one.mockImplementation(() => [other]);
    expect(s.read()).toEqual([other]);
    expect(s.one).toHaveBeenCalledTimes(1);
  });

  it('loses no hand in view at random, and asks no tracker twice for one frame', () => {
    let seed = 7;
    const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const read = createHandReader();
    let before: HandFrame[] = [];
    let kept = 0;
    for (let i = 0; i < 3000; i++) {
      const seen = [left, right].filter(() => chance() < 0.7);
      const single = [left, right].filter(() => chance() < 0.7).slice(chance() < 0.5 ? -1 : 0, 2);
      const one = vi.fn(() => single.slice(0, 1));
      const two = vi.fn(() => seen);
      const hands = read(one, two, 1, every);
      for (const hand of before) {
        if (!seen.includes(hand) && single[0] !== hand) continue;
        kept++;
        expect(hands).toContain(hand);
      }
      expect(new Set(hands).size).toBe(hands.length);
      expect(one.mock.calls.length).toBeLessThanOrEqual(1);
      expect(two.mock.calls.length).toBeLessThanOrEqual(1);
      before = hands;
    }
    expect(kept).toBeGreaterThan(1000);
  });

  it("does not stay with the tracker for one while it follows someone else's hand", () => {
    const other = makeOpenHand({ handedness: 'Right', center: { x: 0.8, y: 0.3 } });
    const mine = (found: HandFrame[]) => found.filter((hand) => hand !== other);
    const read = createHandReader();
    const one = vi.fn(() => [other]);
    const two = vi.fn(() => [right, other]);
    for (let i = 0; i < 3 * (KEEP_TWO + 1); i++) expect(read(one, two, 1, mine)).toEqual([right]);
    // A try now and then: MediaPipe's tracker for one stays on a hand while it is in view.
    expect(one.mock.calls.length).toBeLessThanOrEqual(3);
    one.mockImplementation(() => [right]);
    for (let i = 0; i < KEEP_TWO + 3; i++) read(one, two, 1, mine);
    two.mockClear();
    for (let i = 0; i < 3 * SECOND_EVERY; i++) expect(read(one, two, 1, mine)).toEqual([right]);
    expect(two.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('with one hand looked for, follows it with the tracker for one alone', () => {
    const read = createHandReader(1);
    const one = vi.fn(() => [right]);
    const all = vi.fn(() => [right]);
    for (let i = 0; i < 10 * SECOND_EVERY; i++) expect(read(one, all, 1, every)).toEqual([right]);
    expect(all).toHaveBeenCalledTimes(1);
  });

  it("looks wider only while someone else's hand fills the tracker for all", () => {
    const other = makeOpenHand({ handedness: 'Right', center: { x: 0.85, y: 0.2 } });
    const mine = (found: HandFrame[]) => found.filter((hand) => hand !== other);
    const read = createHandReader(2);
    const one = vi.fn(() => [right]);
    const all = vi.fn(() => [right, left]);
    const wide = vi.fn(() => [right, left, other]);
    // The player's two hands: never the wide tracker.
    for (let i = 0; i < 30; i++) expect(read(one, all, 1, mine, wide)).toEqual([right, left]);
    expect(wide).not.toHaveBeenCalled();
    // Someone else's hand took the place of the left one in the tracker for two, which follows it.
    all.mockImplementation(() => [right, other]);
    expect(read(one, all, 1, mine, wide)).toEqual([right, left]);
    all.mockClear();
    for (let i = 1; i < KEEP_TWO; i++) expect(read(one, all, 1, mine, wide)).toEqual([right, left]);
    expect(all).not.toHaveBeenCalled();
    // Then tried again, and left as soon as nothing is in the way.
    all.mockImplementation(() => [right, left]);
    wide.mockClear();
    for (let i = 0; i < 30; i++) expect(read(one, all, 1, mine, wide)).toEqual([right, left]);
    expect(wide).not.toHaveBeenCalled();
    expect(all).toHaveBeenCalledTimes(30);
  });

  it("asks no tracker twice for one frame with someone else's hand now and then in view", () => {
    const other = makeOpenHand({ handedness: 'Right', center: { x: 0.85, y: 0.2 } });
    const mine = (found: HandFrame[]) => found.filter((hand) => hand !== other);
    let seed = 11;
    const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const read = createHandReader(2);
    for (let i = 0; i < 3000; i++) {
      const seen = [left, other, right].filter(() => chance() < 0.6);
      const one = vi.fn(() => seen.slice(0, 1));
      const all = vi.fn(() => seen.slice(0, 2));
      const wide = vi.fn(() => seen);
      const hands = read(one, all, 1, mine, wide);
      expect(hands).not.toContain(other);
      for (const tracker of [one, all, wide])
        expect(tracker.mock.calls.length).toBeLessThanOrEqual(1);
    }
  });

  it('looks for both while no hand is in view', () => {
    const s = setup();
    for (let i = 0; i < 20; i++) expect(s.read()).toEqual([]);
    expect(s.one).not.toHaveBeenCalled();
  });
});
