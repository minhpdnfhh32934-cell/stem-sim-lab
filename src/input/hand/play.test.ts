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
  const read = (...hands: (PlayHand | null | undefined)[]) => play.update(hands, REACH, (t += dt));
  /** The same hands in every picture of so many seconds, one at least. */
  const show = (seconds: number, ...hands: (PlayHand | null | undefined)[]) => {
    let out = read(...hands);
    for (let k = 1; k < Math.round(seconds / dt); k++) out = read(...hands);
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
      seen.push(read(hand(pose(y), 0.5, y)));
    }
    return seen;
  };
  /** Still, then in 0.3 s moved so many hand sizes and grown, then still: seen as these signs. */
  const swing = (
    still: PlayHand['pose'],
    { dx = 0, dy = 0, grow = 1, palm }: { dx?: number; dy?: number; grow?: number; palm?: number },
    moving = still,
    after = still,
    halfway?: () => void,
  ) => {
    const begin = t;
    let out = read();
    while (t - begin < 1.4) {
      const at = t + dt - begin;
      if (at - dt < 0.95 && at >= 0.95) halfway?.();
      const part = Math.min(1, Math.max(0, (at - 0.8) / 0.3));
      const [x, y] = [0.6 + dx * 0.1 * part, 0.5 + dy * 0.1 * part];
      out = read({
        ...hand(part === 0 ? still : part < 1 ? moving : after),
        place: { t: t + dt, x, y, size: 0.1 * grow ** part, palm: 0.05 * (palm ?? grow) ** part },
      });
    }
    return out;
  };
  const skip = (seconds: number) => {
    t += seconds;
  };
  return {
    read,
    show,
    move,
    swing,
    skip,
    signs: () => play.signs(),
    settle: () => {
      play.settle();
    },
  };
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

  it('the swings of a fist are counted, also while it is seen badly; those of another hand are not', () => {
    const { show, swing } = playing();
    expect(swing('open', { dx: -5 })).toMatchObject({ throws: 0, jumps: 0, items: 0 });
    show(0.5, fist());
    expect(swing('grab', { dx: -5 })).toMatchObject({ throws: 0, jumps: 0, items: 1 });
    expect(swing('grab', { dy: -5 })).toMatchObject({ throws: 0, jumps: 1, items: 1 });
    expect(swing('grab', { grow: 1.8 }, 'unsure')).toMatchObject({ throws: 1, jumps: 1, items: 1 });
    show(2, fist());
    expect(swing('grab', { dx: 5 })).toMatchObject({ throws: 1, jumps: 1, items: 0, uses: 1 });
    expect(swing('point', { grow: 1.8 })).toMatchObject({ throws: 1, jumps: 1, items: 0, uses: 1 });
  });

  it('a fist that opens lets go, it does not swing: its fingers grow, not its palm', () => {
    for (const hz of RATES) {
      const { show, swing } = playing(1 / hz);
      show(0.5, fist());
      const out = swing('grab', { grow: 1.8, palm: 1 }, 'unsure', 'open');
      expect(out).toMatchObject({ throws: 0, jumps: 0, items: 0, opened: [1, 0] });
    }
  });

  it('a swing of which a part was made while the game showed something else does not count', () => {
    const { show, swing, settle } = playing();
    show(0.5, fist());
    expect(swing('grab', { grow: 1.8 }, 'grab', 'grab', settle).throws).toBe(0);
    show(1, fist());
    expect(swing('grab', { grow: 1.8 }).throws).toBe(1);
  });

  it('a fist is told to open once it is seen open: not when lost, nor when it comes back late', () => {
    const { read, show } = playing();
    expect(show(0.5, fist()).opened).toEqual([0, 0]);
    expect(show(0.5, hand('open')).opened).toEqual([1, 0]);
    show(0.5, fist());
    expect(show(0.5, undefined).opened).toEqual([1, 0]);
    expect(show(0.5, hand('open')).opened).toEqual([2, 0]);
    show(0.5, fist());
    show(1.2, undefined);
    expect(show(0.5, hand('open'))).toMatchObject({ uses: 3, opened: [2, 0] });
    show(0.5, fist());
    expect(show(0.5, hand('low')).opened).toEqual([2, 0]);
    show(0.5, fist());
    show(0.4, undefined);
    // One picture that shows no sign, or an open hand, is no opening yet.
    expect(read(hand('none')).opened).toEqual([2, 0]);
    expect(read(hand('open')).opened).toEqual([2, 0]);
  });

  it('each hand opens its own fist, and one that has swung opens as none', () => {
    const { show, swing } = playing();
    show(0.5, fist(), hand('open'));
    expect(show(0.5, fist(), fist()).uses).toBe(2);
    expect(show(0.5, hand('open'), fist()).opened).toEqual([1, 0]);
    expect(show(0.5, hand('open'), hand('open')).opened).toEqual([1, 2]);
    show(0.6, fist());
    expect(swing('grab', { grow: 1.8 })).toMatchObject({ uses: 3, throws: 1 });
    expect(show(0.5, hand('open')).opened).toEqual([1, 2]);
  });

  it('a fist lost from sight by its own swing comes back as the same fist: no second press', () => {
    const { show, swing } = playing();
    show(0.5, fist());
    expect(swing('grab', { grow: 1.8 })).toMatchObject({ uses: 1, throws: 1 });
    show(0.7, undefined);
    expect(show(0.5, fist()).uses).toBe(1);
    // A fist that has not swung, or is gone for longer, is closed anew.
    show(1.2, undefined);
    expect(show(0.5, fist()).uses).toBe(2);
    show(0.7, undefined);
    expect(show(0.5, fist()).uses).toBe(3);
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
      show(0.4, hand('point', 0.2));
      expect(show(0.4, hand('point')).turn).toBeGreaterThan(0.3);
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
    const { read, show } = playing(1 / hz);
    expect(show(0.5, hand('point')).walk).toBe(1);
    // Never the same for long enough to be a sign of its own.
    const others = [hand('open'), hand('none'), undefined];
    const seen = Array.from({ length: hz }, (_, k) => read(others[k % 3]).walk);
    expect(seen[0]).toBe(1);
    expect(seen.slice(Math.ceil(0.4 * hz))).not.toContain(1);
  });

  it('a hand missed in every other picture still makes its sign', () => {
    const { read } = playing(1 / 20);
    let walk = 0;
    for (let k = 0; k < 5; k++) {
      read(hand('point'));
      walk = read(undefined).walk;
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
    // 0.9 s away: the time it takes to tell the sign again does not count.
    show(0.5, hand('point', 0.2));
    show(0.8, hand('none', 0.2));
    expect(show(0.5, hand('point', 0.2)).turn).toBeLessThan(-0.3);
    expect(show(0.5, hand('point')).turn).toBe(0);
    // Away for longer, or another sign made since: the walk is made anew, here.
    skip(1.2);
    expect(show(0.5, hand('point', 0.2)).turn).toBe(0);
    show(0.4, hand('open', 0.2));
    expect(show(0.5, hand('point')).turn).toBe(0);
    show(0.3, hand('low', 0.5, 0.95));
    expect(show(0.5, hand('point', 0.2)).turn).toBe(0);
  });

  it('two bad pictures press nothing, however slowly they come', () => {
    const { show } = playing(1 / 7);
    const before = show(1, hand('point')).uses;
    show(2 / 7, hand('grab'));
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

  it('a step back does not go on while the hand is not seen', () => {
    const { show, move } = playing(1 / 20);
    show(0.6, hand('point'));
    move(0.4, 0.5, 0.75, () => 'point');
    expect(show(0.6, hand('point', 0.5, 0.75)).walk).toBe(-1);
    expect(show(0.1, undefined).walk).toBe(-1);
    expect(show(0.1, undefined).walk).toBe(0);
    expect(show(0.4, hand('point', 0.5, 0.75)).walk).toBe(-1);
  });

  it('a run lost for a moment is a run again, and ends where the walk was made', () => {
    const { show } = playing(1 / 20);
    show(0.6, hand('point'));
    expect(show(0.4, hand('point', 0.5, 0.25)).run).toBe(true);
    show(0.4, null);
    expect(show(0.3, hand('point', 0.5, 0.25)).run).toBe(true);
    expect(show(0.6, hand('point'))).toMatchObject({ walk: 1, run: false });
  });

  it('misreads and a dip together do not either', () => {
    const { read, show, move } = playing(1 / 20);
    show(0.6, hand('point', 0.5, 0.6));
    move(0.4, 0.6, 0.84, () => 'point');
    expect(show(0.8, hand('point', 0.5, 0.84)).walk).toBe(-1);
    read(hand('none', 0.5, 0.84));
    read(hand('none', 0.5, 0.84));
    read(hand('low', 0.5, 0.85));
    expect(show(0.6, hand('point', 0.5, 0.84)).walk).toBe(-1);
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

  it('nor one that comes up again from under the picture', () => {
    const { show, move } = playing(1 / 20);
    const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
    move(0.5, 0.45, 0.94, (y) => (y > 0.845 ? 'low' : 'open'));
    show(0.6, hand('low', 0.5, 0.86));
    move(0.6, 0.84, 0.45, () => 'open');
    expect(show(0.5, hand('open', 0.5, 0.45)).lookY).toBeCloseTo(before, 1);
  });

  it('nor one that dips under the picture for two readings', () => {
    const { read, show, move } = playing(1 / 10);
    const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
    move(0.3, 0.45, 0.84, () => 'open');
    read(hand('low', 0.5, 0.87));
    read(hand('low', 0.5, 0.87));
    move(0.3, 0.84, 0.45, () => 'open');
    expect(show(0.5, hand('open', 0.5, 0.45)).lookY).toBeCloseTo(before, 1);
  });

  it.each(RATES)('a hand that goes limp on its way down leaves the view as it was (%i)', (hz) => {
    for (const limp of [0.1, 0.4]) {
      const { show, move } = playing(1 / hz);
      const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
      move(0.4, 0.45, 0.7, () => 'open');
      move(limp, 0.7, 0.84, () => 'none');
      show(0.35, undefined);
      expect(show(0, null).lookY).toBeCloseTo(before, 1);
    }
  });

  it('a look down that became a fist stays when the arm goes down', () => {
    const { show, move } = playing();
    show(0.8, hand('open', 0.5, 0.45));
    const aimed = move(0.2, 0.45, 0.6, () => 'open').at(-1)?.lookY ?? 0;
    expect(aimed).toBeGreaterThan(0.15);
    show(0.2, hand('grab', 0.5, 0.6));
    expect(show(0.3, hand('low', 0.5, 0.9)).lookY).toBeCloseTo(aimed, 1);
  });

  // Every one or two bad readings, at every moment: what a reviewer finds one by one.
  describe('one or two bad readings at any moment', () => {
    const BAD = ['none', 'low', 'miss', 'point', 'open', 'grab', null] as const;
    const noises = BAD.flatMap((a) => [[a], ...BAD.map((b) => [a, b])]);
    /** Heights of the palm: [seconds, from, to]. */
    type Leg = readonly [number, number, number];
    const EDGE = 0.845;

    /** The readings of `legs` with the noise put in at each place of the leg `at`. */
    const sweep = (
      hz: number,
      pose: 'point' | 'open' | 'grab',
      legs: readonly Leg[],
      at: number,
      check: (seen: HandPlay[], start: number) => void,
    ) => {
      const heights = legs.map(([s, from, to]) => {
        const n = Math.round(s * hz);
        return Array.from({ length: n }, (_, k) => from + ((to - from) * (k + 1)) / n);
      });
      const start = heights.slice(0, at).flat().length;
      for (const noise of noises) {
        for (let k = 0; k + noise.length <= (heights[at]?.length ?? 0); k++) {
          const { read } = playing(1 / hz);
          const seen = heights.flat().map((y, i) => {
            const bad = noise[i - start - k];
            if (bad === 'miss') return read(undefined);
            return read(hand(bad === undefined ? (y > EDGE ? 'low' : pose) : bad, 0.5, y));
          });
          check(seen, start);
        }
      }
    };

    it.each(RATES)('a step back goes on, never forward (%i a second)', (hz) => {
      const legs: Leg[] = [[0.8, 0.6, 0.6], [0.4, 0.6, 0.84], [0.8, 0.84, 0.84], [0.4, 0.84, 0.84], [0.8, 0.84, 0.84]]; // prettier-ignore
      sweep(hz, 'point', legs, 3, (seen, start) => {
        expect(seen.slice(start).some((p) => p.walk === 1)).toBe(false);
        expect(seen.at(-1)?.walk).toBe(-1);
      });
    });

    it.each(RATES)('an open hand let down and raised again moves no view (%i a second)', (hz) => {
      const legs: Leg[] = [[0.8, 0.45, 0.45], [0.5, 0.45, 0.94], [0.6, 0.94, 0.94], [0.5, 0.94, 0.45], [0.6, 0.45, 0.45]]; // prettier-ignore
      for (const at of [1, 3])
        sweep(hz, 'open', legs, at, (seen) => {
          expect(seen.at(-1)?.lookY).toBeCloseTo(0, 1);
        });
    });

    it.each(RATES)('an arm let down does not step back, raised it does not run (%i)', (hz) => {
      const legs: Leg[] = [[0.8, 0.45, 0.45], [0.5, 0.45, 0.94], [0.6, 0.94, 0.94], [0.5, 0.94, 0.45], [0.6, 0.45, 0.45]]; // prettier-ignore
      for (const at of [1, 3])
        sweep(hz, 'point', legs, at, (seen) => {
          expect(seen.some((p) => p.walk < 0 || p.run)).toBe(false);
          expect(seen.at(-1)?.walk).toBe(1);
        });
    });

    it.each(RATES)('a fist is one press (%i a second)', (hz) => {
      const legs: Leg[] = [[0.6, 0.5, 0.5], [0.5, 0.5, 0.5], [0.8, 0.5, 0.5]]; // prettier-ignore
      sweep(hz, 'grab', legs, 1, (seen) => {
        expect(seen.at(-1)?.uses).toBe(1);
      });
    });
  });

  it('a look that faded out keeps its view when the arm goes down later', () => {
    const { read, show, move } = playing(1 / 10);
    show(0.8, hand('open', 0.5, 0.45));
    const aimed = move(0.3, 0.45, 0.6, () => 'open').at(-1)?.lookY ?? 0;
    expect(aimed).toBeGreaterThan(0.15);
    for (let k = 0; k < 6; k++) read(k % 2 ? undefined : hand('none', 0.5, 0.6));
    show(1.2, hand('none', 0.5, 0.6));
    expect(show(0.5, hand('low', 0.5, 0.9)).lookY).toBeCloseTo(aimed, 1);
  });

  it('nor does it come back a second later, though the hand never rested', () => {
    const { show, move } = playing();
    show(0.8, hand('open', 0.5, 0.45));
    const aimed = move(0.3, 0.45, 0.6, () => 'open').at(-1)?.lookY ?? 0;
    expect(aimed).toBeGreaterThan(0.15);
    for (let k = 0; k < 4; k++) {
      move(0.2, 0.6, 0.5, () => 'none');
      move(0.2, 0.5, 0.6, () => 'none');
    }
    expect(show(0.3, hand('low', 0.5, 0.9)).lookY).toBeCloseTo(aimed, 1);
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

  it('a hand nobody is sure of goes on with its sign for a second, then asks for nothing', () => {
    for (const hz of RATES) {
      const { show, signs } = playing(1 / hz);
      show(0.5, hand('point'));
      expect(show(0.9, hand('unsure')).walk).toBe(1);
      expect(show(0.2, hand('unsure')).walk).toBe(0);
      expect(signs()).toEqual([]);
      // It makes no sign of its own, and a hand that steers is no longer kept from it.
      expect(show(0.4, hand('unsure'), hand('point')).walk).toBe(1);
      expect(show(0.4, hand('unsure'), hand('point', 0.8)).turn).toBeGreaterThan(0.5);
    }
  });

  it('nor does doubt go on for ever with a picture cut off or without a sign in between', () => {
    for (const other of [null, 'none'] as const) {
      const { read, show } = playing(0.1);
      show(0.5, hand('point'));
      for (let k = 0; k < 2; k++) {
        show(0.8, hand('unsure'));
        read(hand(other));
      }
      expect(read(hand('unsure')).walk).toBe(0);
    }
    // The sign shown again in between, it goes on.
    const { show } = playing(0.1);
    show(0.5, hand('point'));
    for (let k = 0; k < 4; k++) {
      expect(show(0.8, hand('unsure')).walk).toBe(1);
      show(0.1, hand('point'));
    }
    // A raised arm, its fingertip long out of the picture, is not in doubt when it comes back.
    show(3, hand(null));
    expect(show(0.5, hand('unsure')).walk).toBe(1);
  });

  it('a hand missed for too long does not bring its sign back unsure', () => {
    const { read, show } = playing(0.1);
    show(0.5, hand('point'));
    show(0.3, undefined);
    expect(read(hand('unsure')).walk).toBe(0);
  });

  it('however seldom the pictures come, one missed ends neither a fist nor a run', () => {
    const slow = playing(1 / 3);
    expect(slow.show(2, fist()).uses).toBe(1);
    slow.read(undefined);
    expect(slow.show(2, fist()).uses).toBe(1);
    const { read, show } = playing(1 / 5);
    show(1, hand('point'));
    expect(show(1, hand('point', 0.5, 0.2)).run).toBe(true);
    read(undefined);
    expect(show(1, hand(null, 0.5, 0.15)).run).toBe(true);
  });

  it('a fist seen badly for a moment is the same fist, for long it is not', () => {
    for (const hz of RATES) {
      const { show } = playing(1 / hz);
      expect(show(0.5, fist()).uses).toBe(1);
      show(0.7, hand('unsure'));
      expect(show(0.5, fist()).uses).toBe(1);
      show(2, hand('unsure'));
      expect(show(0.5, fist()).uses).toBe(2);
    }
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

  it.each(RATES)(
    'a hand that opens and moves at once looks up and down too (%i a second)',
    (hz) => {
      for (const before of ['point', 'grab', 'none'] as const) {
        const { show, move } = playing(1 / hz);
        show(0.8, hand(before, 0.5, 0.4));
        move(0.5, 0.4, 0.65, () => 'open');
        const drawn = show(0.4, hand('open', 0.5, 0.65)).lookY;
        expect(drawn).toBeGreaterThan(0.1);
        // Like lifting a mouse: back with the fingers closed, and on.
        move(0.4, 0.65, 0.4, () => 'none');
        move(0.5, 0.4, 0.65, () => 'open');
        expect(show(0.4, hand('open', 0.5, 0.65)).lookY).toBeGreaterThan(drawn + 0.1);
      }
    },
  );

  it.each(RATES)('a wide look straight out of a walk goes up and down too (%i a second)', (hz) => {
    for (const [from, to] of [
      [0.7, 0.25],
      [0.3, 0.75],
    ] as const)
      for (const between of ['open', 'none'] as const) {
        const { show, move } = playing(1 / hz);
        show(0.8, hand('point', 0.5, from));
        move(0.1, from, from, () => between);
        move(0.4, from, to, () => 'open');
        const { lookY } = show(0.4, hand('open', 0.5, to));
        expect(lookY * Math.sign(to - from)).toBeGreaterThan(0.2);
      }
  });

  it('a wide look out of a walk, the hand cut off by the edge in one picture', () => {
    const { read, show } = playing(1 / 10);
    show(0.8, hand('point', 0.5, 0.7));
    for (let k = 1; k <= 8; k++) read(hand(k === 3 ? null : 'open', 0.5, 0.7 - 0.056 * k));
    expect(show(0.4, hand('open', 0.5, 0.25)).lookY).toBeLessThan(-0.2);
  });

  it('a raised arm that ran with its fingertip out of the picture comes home without a look', () => {
    const { show, move } = playing(1 / 20);
    show(0.8, hand('point', 0.5, 0.5));
    move(0.3, 0.5, 0.2, () => 'point');
    expect(show(0.8, hand(null, 0.5, 0.15)).run).toBe(true);
    move(0.15, 0.15, 0.3, () => 'none');
    move(0.3, 0.3, 0.5, () => 'open');
    expect(show(0.4, hand('open')).lookY).toBeCloseTo(0, 1);
  });

  it('the same, the fingertip already out when the run began', () => {
    const { read, show, move } = playing(1 / 20);
    show(0.8, hand('point', 0.5, 0.4));
    for (const y of [0.35, 0.25, 0.18]) read(hand(y > 0.25 ? 'point' : null, 0.5, y));
    expect(show(0.8, hand(null, 0.5, 0.15)).run).toBe(true);
    move(0.8, 0.15, 0.4, (y) => (y < 0.25 ? null : y < 0.3 ? 'none' : 'open'));
    expect(show(0.4, hand('open', 0.5, 0.4)).lookY).toBeCloseTo(0, 1);
  });

  it.each([10, 18, 25, 30])(
    'a press or a misread does not move where the walk was made (%i)',
    (hz) => {
      const fist = Array<'grab'>(Math.round(0.4 * hz)).fill('grab');
      const shown: ('open' | 'grab')[][] = [
        Array<'open'>(Math.min(4, Math.round(0.3 * hz))).fill('open'),
        Array<'grab'>(4).fill('grab'),
        fist,
        [...fist, ...Array<'open'>(Math.round(0.2 * hz)).fill('open')],
      ];
      for (const poses of shown)
        for (const [x, y, walks] of [
          [0.5, 0.75, { walk: -1, turn: 0 }],
          [0.5, 0.3, { walk: 1, run: true, turn: 0 }],
          [0.75, 0.5, { walk: 1, run: false, turn: 1 }],
        ] as const) {
          const { read, show } = playing(1 / hz);
          show(0.8, hand('point'));
          expect(show(0.8, hand('point', x, y))).toMatchObject(walks);
          for (const pose of poses) read(hand(pose, x, y));
          expect(show(0.5, hand('point', x, y))).toMatchObject(walks);
          expect(show(0.8, hand('point'))).toMatchObject({ walk: 1, run: false, turn: 0 });
        }
    },
  );

  it('a picture misread in the middle of a look loses nothing of the way', () => {
    for (const bad of [[], [4], [4, 5]]) {
      const { read, show } = playing(1 / 18);
      const before = show(1, hand('open', 0.4, 0.4));
      for (let k = 1; k <= 7; k++)
        read(hand(bad.includes(k) ? 'none' : 'open', 0.4 + 0.03 * k, 0.4 + 0.03 * k));
      const { lookX, lookY } = show(0.5, hand('open', 0.61, 0.61));
      expect(lookX - before.lookX).toBeCloseTo(0.42, 1);
      expect(lookY - before.lookY).toBeCloseTo(0.42, 1);
    }
  });

  it('a hand that opens as the arm comes home from a run or a step back does not move the view', () => {
    for (const away of [0.15, 0.8]) {
      const { show, move } = playing(1 / 20);
      show(0.8, hand('point'));
      move(0.3, 0.5, away, () => 'point');
      const before = show(0.6, hand('point', 0.5, away)).lookY;
      move(0.15, away, (away + 0.5) / 2, () => 'none');
      move(0.35, (away + 0.5) / 2, 0.5, () => 'open');
      expect(show(0.4, hand('open')).lookY).toBeCloseTo(before, 1);
    }
  });

  it('what the game did not show is not given back when the arm is gone', () => {
    const { show, move, settle } = playing(1 / 20);
    show(0.8, hand('open', 0.5, 0.45));
    const { lookY: drawn = 0, fall } = move(0.3, 0.45, 0.65, () => 'open').at(-1) ?? {};
    expect(drawn).toBeGreaterThan(0.2);
    expect(fall).toBeCloseTo(drawn, 5);
    settle();
    show(0.2, hand('none', 0.5, 0.75));
    show(0.3, undefined);
    expect(show(0, null).lookY).toBeCloseTo(drawn, 5);
  });

  it('an open hand let down slowly, misread and lost on the way, leaves the view as it was', () => {
    const { read, show, move } = playing(1 / 8);
    show(0.8, hand('open', 0.5, 0.45));
    move(0.3, 0.45, 0.55, () => 'open');
    move(0.75, 0.6, 0.8, () => 'none');
    show(0.25, undefined);
    expect(read(null).lookY).toBeCloseTo(0, 1);
  });

  it.each(['low', null] as const)('nor what was drawn long ago (%s)', (end) => {
    const { read, show, move, skip } = playing(1 / 10);
    show(0.8, hand('open', 0.5, 0.35));
    const drawn = move(0.4, 0.35, 0.55, () => 'open').at(-1)?.lookY ?? 0;
    for (let k = 1; k <= 11; k++) read(hand('none', 0.5, 0.55 + 0.026 * k));
    skip(0.1);
    expect(read(end && hand(end, 0.5, 0.85)).lookY).toBeCloseTo(drawn, 5);
  });

  it('a look that leaves by the side of the picture stays', () => {
    const { read, show } = playing(1 / 20);
    show(0.8, hand('open', 0.5, 0.45));
    let out = 0;
    for (let k = 1; k <= 10; k++) out = read(hand('open', 0.5 + 0.045 * k, 0.45 + 0.02 * k)).lookY;
    expect(out).toBeGreaterThan(0.2);
    show(0.35, undefined);
    expect(show(0, null).lookY).toBeCloseTo(out, 5);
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
    show(2 * DT, fist());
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

  it('two hands: one arm is let down while the other walks, and the player does not stop', () => {
    for (const tired of [0, 1]) {
      const { read, show } = playing(1 / 20);
      const both = (y: number | null): [PlayHand | null, PlayHand | null] => {
        const pose = y !== null && y > 0.845 ? 'low' : 'point';
        const down = y === null ? null : hand(pose, 0.3, y);
        return tired === 0 ? [down, hand('point', 0.7)] : [hand('point', 0.7), down];
      };
      expect(show(0.8, ...both(0.5)).walk).toBe(1);
      for (let k = 1; k <= 12; k++) expect(read(...both(0.5 + 0.035 * k)).walk).toBe(1);
      expect(show(0.5, ...both(null)).walk).toBe(1);
    }
  });
});
