import { describe, expect, it } from 'vitest';
import { createHandPlay, type HandPlay, type PlayHand } from './play';

const REACH = { w: 0.5, h: 0.5 };
const DT = 1 / 25;
const RATES = [10, 20, 30];

/** A hand at `x`, `y` as the person sees it in the mirror: right is right. */
const hand = (pose: PlayHand['pose'], x = 0.5, y = 0.5): PlayHand => ({
  palm: { x: 1 - x, y },
  pose,
});
const fist = (x?: number, y?: number) => hand('grab', x, y);

function playing(dt = DT) {
  const play = createHandPlay();
  let t = 0;
  const show = (seconds: number, ...hands: (PlayHand | null | undefined)[]) => {
    let out = play.update(hands, REACH, t);
    for (const end = t + seconds; t < end;) out = play.update(hands, REACH, (t += dt));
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
    for (let k = 1; k * dt <= seconds; k++) {
      const y = from + ((to - from) * k * dt) / seconds;
      seen.push(show(0, hand(pose(y), 0.5, y)));
      t += dt;
    }
    return seen;
  };
  const skip = (seconds: number) => {
    t += seconds;
  };
  return { show, move, skip, signs: () => play.signs() };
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

  it.each(RATES)('an arm let down to rest never steps back (%i readings a second)', (hz) => {
    for (const seconds of [0.4, 0.8, 1.5, 2.5]) {
      const { show, move, signs } = playing(1 / hz);
      show(0.4, hand('point'));
      const seen = move(seconds, 0.5, 0.95, (y) => (y > 0.8 ? 'low' : 'point'));
      expect(seen.some((p) => p.walk < 0)).toBe(false);
      // Below the picture at once: not even the turn goes on.
      expect(seen.at(-1)).toMatchObject({ walk: 0, turn: 0 });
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

  it('so does one let down too fast to be seen low', () => {
    const { show, move } = playing();
    const before = show(0.6, hand('open', 0.5, 0.45)).lookY;
    expect(move(0.3, 0.45, 0.9, () => 'open').at(-1)?.lookY).toBeGreaterThan(before + 0.4);
    show(0.26, undefined);
    expect(show(0.1, null).lookY).toBeCloseTo(before, 1);
  });

  it('a view drawn down on purpose stays down when the arm rests afterwards', () => {
    const { show, move } = playing();
    show(0.4, hand('open', 0.5, 0.4));
    move(0.4, 0.4, 0.6, () => 'open');
    const aimed = show(0.5, hand('open', 0.5, 0.6)).lookY;
    expect(aimed).toBeGreaterThan(0.3);
    move(0.4, 0.6, 0.95, (y) => (y > 0.8 ? 'low' : 'open'));
    expect(show(0.3, hand('low', 0.5, 0.95)).lookY).toBeCloseTo(aimed, 1);
  });

  it.each(RATES)('a finger up while the arm still rises walks, never runs (%i a second)', (hz) => {
    for (const seconds of [0.5, 1, 1.5, 2.5]) {
      const { show, move } = playing(1 / hz);
      const seen = move(seconds, 1.1, 0.5, (y) => (y > 0.8 ? 'low' : 'point'));
      seen.push(show(0.6, hand('point')));
      expect(seen.some((p) => p.run)).toBe(false);
      expect(seen.at(-1)?.walk).toBe(1);
      expect(show(0.5, hand('point', 0.5, 0.3)).run).toBe(true);
    }
  });

  it('one height read twice on the way down is no rest, and going further down ends a step back', () => {
    const { show, move } = playing(1 / 20);
    show(0.5, hand('point'));
    const seen = [
      ...move(0.3, 0.5, 0.68, () => 'point'),
      show(0.05, hand('point', 0.5, 0.68)),
      ...move(0.3, 0.68, 0.8, () => 'point'),
    ];
    expect(seen.some((p) => p.walk < 0)).toBe(false);
    expect(show(0.6, hand('point', 0.5, 0.7)).walk).toBe(-1);
    expect(move(0.2, 0.7, 0.8, () => 'point').at(-1)?.walk).toBe(0);
  });

  it.each(RATES)('a sign the pictures no longer show ends, misses or not (%i a second)', (hz) => {
    const dt = 1 / hz;
    const { show } = playing(dt);
    show(0.5, hand('point'));
    let walk = 1;
    for (let k = 0; k < hz; k += 3) {
      show(dt / 2, hand('open'));
      show(dt / 2, hand('open'));
      walk = show(dt / 2, undefined).walk;
    }
    expect(walk).toBe(0);
  });

  it('a hand missed in every other picture still makes its sign', () => {
    const { show } = playing(1 / 20);
    let walk = 0;
    for (let k = 0; k < 5; k++) {
      show(0.04, hand('point'));
      walk = show(0.04, undefined).walk;
    }
    expect(walk).toBe(1);
  });

  it('a walk lost for a moment at the edge of the picture keeps its middle', () => {
    const { show, skip } = playing(1 / 10);
    show(0.8, hand('point'));
    expect(show(0.5, hand('point', 0.2)).turn).toBeLessThan(-0.3);
    expect(show(0.5, undefined).walk).toBe(0);
    show(0.1, null);
    expect(show(0.5, hand('point', 0.2)).turn).toBeLessThan(-0.3);
    expect(show(0.5, hand('point')).turn).toBe(0);
    // Away for longer, or another sign made since: the walk is made anew, here.
    skip(1.2);
    expect(show(0.5, hand('point', 0.2)).turn).toBe(0);
    show(0.4, hand('open', 0.2));
    expect(show(0.5, hand('point')).turn).toBe(0);
    show(0.2, hand('low', 0.5, 0.95));
    expect(show(0.5, hand('point', 0.2)).turn).toBe(0);
  });

  it('two bad pictures press nothing, however slowly they come', () => {
    const { show } = playing(1 / 7);
    const before = show(1, hand('point')).uses;
    show(0.14, hand('grab'));
    expect(show(0.5, hand('point')).uses).toBe(before);
    expect(show(0.5, hand('grab')).uses).toBe(before + 1);
  });

  it.each(RATES)('one dip under the edge does not end a step back (%i a second)', (hz) => {
    const { show, move } = playing(1 / hz);
    show(0.6, hand('point', 0.5, 0.6));
    move(0.4, 0.6, 0.84, () => 'point');
    expect(show(0.8, hand('point', 0.5, 0.84)).walk).toBe(-1);
    expect(show(0, hand('low', 0.5, 0.855)).walk).toBe(0);
    show(0.1, hand('point', 0.5, 0.78));
    expect(show(0.6, hand('point', 0.5, 0.84)).walk).toBe(-1);
    const up = move(0.4, 0.84, 0.6, () => 'point');
    up.push(show(0.5, hand('point', 0.5, 0.6)));
    expect(up.some((p) => p.run)).toBe(false);
    expect(up.at(-1)?.walk).toBe(1);
  });

  it('a hand held low that sinks a little steps back without a halt', () => {
    const { show, move } = playing();
    show(0.6, hand('point', 0.5, 0.5));
    move(0.4, 0.5, 0.75, () => 'point');
    show(0.5, hand('point', 0.5, 0.75));
    expect(move(3, 0.75, 0.8, () => 'point').every((p) => p.walk === -1)).toBe(true);
  });

  it('a fist kept closed while no picture comes is one use', () => {
    for (const gap of [0.4, 0.6, 0.9, 1.5]) {
      const { show, skip } = playing(1 / 10);
      show(0.5, hand('open'));
      const used = show(0.6, hand('grab')).uses;
      skip(gap);
      expect(show(0.6, hand('grab')).uses).toBe(used);
    }
  });

  it('an open hand raised to look does not throw the view up', () => {
    const { show, move } = playing();
    move(0.6, 1.1, 0.5, (y) => (y > 0.85 ? 'low' : 'open'));
    expect(show(0.5, hand('open')).lookY).toBeCloseTo(0, 1);
    expect(show(0.5, hand('open', 0.5, 0.35)).lookY).toBeLessThan(-0.2);
  });

  it('a look that faded out keeps its view when the arm goes down later', () => {
    const { show, move, skip } = playing(1 / 10);
    show(0.8, hand('open', 0.5, 0.45));
    const aimed = move(0.3, 0.45, 0.6, () => 'open').at(-1)?.lookY ?? 0;
    expect(aimed).toBeGreaterThan(0.15);
    for (let k = 0; k < 6; k++) {
      show(0, k % 2 ? undefined : hand('none', 0.5, 0.6));
      skip(0.1);
    }
    show(1.2, hand('none', 0.5, 0.6));
    expect(show(0.5, hand('low', 0.5, 0.9)).lookY).toBeCloseTo(aimed, 1);
  });

  it('an arm let down out of sight and raised again at once walks from its new place', () => {
    const { show, move } = playing(1 / 10);
    show(0.8, hand('point'));
    move(0.4, 0.5, 0.82, () => 'point');
    show(0.3, undefined);
    show(0.1, null);
    expect(show(0.6, hand('point', 0.7)).turn).toBe(0);
  });

  it('nothing seen before a long gap between pictures counts after it', () => {
    const { show, skip } = playing();
    show(0.4, hand('point'));
    skip(1.2);
    expect(show(0, hand('open')).walk).toBe(0);
    skip(1.2);
    show(0, hand('point'));
    skip(1.2);
    expect(show(0, hand('point')).walk).toBe(0);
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
