import { describe, expect, it } from 'vitest';
import { createHandPlay, type HandPlay, type PlayHand } from './play';

const REACH = { w: 0.5, h: 0.5 };
const DT = 1 / 25;

/** A hand at `x`, `y` as the person sees it in the mirror: right is right. */
const hand = (pose: PlayHand['pose'], x = 0.5, y = 0.5): PlayHand => ({
  palm: { x: 1 - x, y },
  pose,
});
const fist = (x?: number, y?: number) => hand('grab', x, y);

function playing() {
  const play = createHandPlay();
  let t = 0;
  const show = (seconds: number, ...hands: (PlayHand | null | undefined)[]) => {
    let out = play.update(hands, REACH, t);
    for (const end = t + seconds; t < end;) out = play.update(hands, REACH, (t += DT));
    return out;
  };
  /** The palm going from one height to another at an even pace; the paces and runs met on the way. */
  const move = (
    seconds: number,
    from: number,
    to: number,
    pose: (y: number) => PlayHand['pose'],
  ) => {
    const seen: HandPlay[] = [];
    for (let k = 1; k * DT <= seconds; k++) {
      const y = from + ((to - from) * k * DT) / seconds;
      seen.push(show(0, hand(pose(y), 0.5, y)));
      t += DT;
    }
    return seen;
  };
  return { show, move, signs: () => play.signs() };
}

describe('hands as a game pad', () => {
  it('a raised index finger walks; another sign, or no hand, stands still', () => {
    const { show, signs } = playing();
    expect(show(0.3, hand('open')).walk).toBe(0);
    expect(show(0.3, hand('point'))).toMatchObject({ walk: 1, run: false, turn: 0 });
    expect(signs()).toEqual(['walk']);
    expect(show(0.3, hand('open')).walk).toBe(0);
    expect(show(0.3, hand('point')).walk).toBe(1);
    expect(show(0, null).walk).toBe(0);
  });

  it('a misread frame, or a hand missed for a moment, does not stop the walk', () => {
    const { show } = playing();
    show(0.3, hand('point'));
    expect(show(DT, hand('open')).walk).toBe(1);
    expect(show(0.2, hand('point')).walk).toBe(1);
    expect(show(0.3, undefined).walk).toBe(1);
  });

  it('a misread frame does not start one either', () => {
    const { show } = playing();
    show(0.3, hand('none'));
    expect(show(DT, hand('point')).walk).toBe(0);
    expect(show(0.2, hand('none')).walk).toBe(0);
  });

  it('the arm moved sideways turns, from wherever the sign was made', () => {
    for (const x of [0.3, 0.7]) {
      const { show } = playing();
      show(0.3, hand('point', x));
      expect(show(0.3, hand('point', x + 0.02)).turn).toBe(0);
      const some = show(0.4, hand('point', x + 0.1)).turn;
      expect(some).toBeGreaterThan(0.1);
      expect(show(0.6, hand('point', x + 0.25)).turn).toBe(1);
      expect(show(0.6, hand('point', x - 0.25)).turn).toBe(-1);
    }
  });

  it('raised it runs, lowered it steps back, and both end near the start', () => {
    const { show } = playing();
    show(0.3, hand('point'));
    expect(show(0.5, hand('point', 0.5, 0.3))).toMatchObject({ walk: 1, run: true });
    expect(show(0.5, hand('point', 0.5, 0.375)).run).toBe(true);
    expect(show(0.5, hand('point', 0.5, 0.45)).run).toBe(false);
    expect(show(0.5, hand('point', 0.5, 0.7))).toMatchObject({ walk: -1, run: false });
    expect(show(0.5, hand('point', 0.5, 0.5)).walk).toBe(1);
  });

  it('an arm let down to rest stops the player, who never steps back', () => {
    for (const seconds of [0.4, 0.8]) {
      const { show, move, signs } = playing();
      show(0.4, hand('point'));
      const seen = move(seconds, 0.5, 0.95, (y) => (y > 0.8 ? 'low' : 'point'));
      expect(seen.some((p) => p.walk < 0)).toBe(false);
      expect(seen.at(-1)?.walk).toBe(0);
      expect(show(2, hand('low', 0.5, 0.95)).walk).toBe(0);
      expect(signs()).toEqual([]);
    }
    const { show, move } = playing();
    show(0.4, hand('point'));
    move(0.4, 0.5, 0.8, () => 'point');
    expect(show(0.3, undefined).walk).toBe(0);
  });

  it('an open hand let down leaves the view where it was', () => {
    const { show, move } = playing();
    show(0.4, hand('open'));
    const before = show(0.6, hand('open', 0.6, 0.4));
    move(0.5, 0.4, 0.95, (y) => (y > 0.8 ? 'low' : 'open'));
    expect(show(0.3, hand('low', 0.5, 0.95)).lookY).toBeCloseTo(before.lookY, 1);
  });

  it('a finger held up while the arm still rises walks, and runs only when raised again', () => {
    for (const seconds of [0.5, 1, 1.5]) {
      const { show, move } = playing();
      const seen = move(seconds, 1.1, 0.5, (y) => (y > 0.8 ? 'low' : 'point'));
      seen.push(show(0.5, hand('point')));
      expect(seen.some((p) => p.run)).toBe(false);
      expect(seen.at(-1)?.walk).toBe(1);
      expect(show(0.5, hand('point', 0.5, 0.3)).run).toBe(true);
    }
  });

  it('a hand partly outside the picture goes on with its sign, and makes no new one', () => {
    const { show } = playing();
    expect(show(0.4, hand(null)).walk).toBe(0);
    show(0.3, hand('point'));
    expect(show(1, hand(null, 0.5, 0.2))).toMatchObject({ walk: 1, run: true });
  });

  it('an open hand draws the view along and leaves it where it stops', () => {
    const { show } = playing();
    show(0.4, hand('open', 0.4, 0.5));
    const moved = show(1, hand('open', 0.6, 0.4));
    expect(moved.lookX).toBeCloseTo(0.4, 1);
    expect(moved.lookY).toBeCloseTo(-0.2, 1);
    // The way back with the fingers closed turns nothing: like lifting a mouse.
    show(0.4, hand('none', 0.6, 0.4));
    const back = show(0.5, hand('none', 0.4, 0.5));
    expect(back.lookX).toBeCloseTo(moved.lookX, 1);
    // A hand that comes in elsewhere does not swing the view.
    show(0, null);
    expect(show(0.4, hand('open', 0.9, 0.9)).lookX).toBeCloseTo(back.lookX, 5);
  });

  it('seen again elsewhere after a miss, an open hand does not swing the view', () => {
    const { show } = playing();
    const before = show(0.4, hand('open', 0.3)).lookX;
    show(0.2, undefined);
    expect(show(0.4, hand('open', 0.7)).lookX).toBeCloseTo(before, 5);
  });

  it('two glimpses of a fist around a miss are no fist', () => {
    const { show } = playing();
    show(0.4, hand('open'));
    show(0, fist());
    show(0.2, undefined);
    expect(show(0, fist()).uses).toBe(0);
  });

  it('each fist is one use; one that slips open for a moment is the same fist', () => {
    const { show } = playing();
    expect(show(0.3, hand('open')).uses).toBe(0);
    expect(show(1, fist()).uses).toBe(1);
    show(0.3, hand('open'));
    expect(show(0.5, fist()).uses).toBe(1);
    show(0.3, hand('open'));
    show(DT, null);
    expect(show(0.2, fist()).uses).toBe(1);
    show(0.42, hand('open'));
    expect(show(0.5, fist()).uses).toBe(1);
    show(0.6, hand('open'));
    expect(show(0.5, fist()).uses).toBe(2);
  });

  it('two hands: one walks while the other looks and uses', () => {
    const { show, signs } = playing();
    show(0.4, hand('point', 0.3), hand('open', 0.6));
    const out = show(0.6, hand('point', 0.3), hand('open', 0.7));
    expect(out).toMatchObject({ walk: 1, turn: 0 });
    expect(out.lookX).toBeGreaterThan(0.15);
    expect(show(0.3, hand('point', 0.3), fist(0.7))).toMatchObject({ walk: 1, uses: 1 });
    expect(signs()).toEqual(['walk', 'use']);
  });
});
