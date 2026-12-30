import { describe, expect, it } from 'vitest';
import { createHandPlay, type HandPlay, type PlayHand, SIGNS, TURN } from './play';

/** A box of reach 1.6 times as wide as high in the room, as mapping.ts makes it. */
const REACH = { w: 0.5, h: 0.5 };
const ASPECT = 1.6;
const DT = 1 / 25;
const RATES = [10, 20, 30];
/** Slow computers, and the camera's own rate. */
const SLOW_TO_FULL = [7, 10, 25];

/** The palm's height from which a hand's wrist is below the picture, as gameHand.ts tells `cut`. */
const CUT = 0.845;
/** A hand at `x`, `y` as the person sees it in the mirror: right is right. */
const hand = (pose: PlayHand['pose'], x = 0.5, y = 0.5): PlayHand => ({
  palm: { x: 1 - x, y },
  pose,
  cut: y > CUT,
});
/** What gameHand.ts reads of a hand making `pose` with its palm at `y`: below the picture, 'low'. */
const down = (pose: PlayHand['pose']) => (y: number) => (y >= 1 ? 'low' : pose);
const fist = (x?: number, y?: number) => hand('grab', x, y);

function playing(dt = DT) {
  const play = createHandPlay();
  let t = 0;
  const read = (...hands: (PlayHand | null | undefined)[]) =>
    play.update(hands, REACH, (t += dt), ASPECT);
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
  /** One picture in which the first slot has another hand than before (`TapFrame.first`). */
  const another = (seen: PlayHand | null | undefined) =>
    play.update([seen], REACH, (t += dt), ASPECT, false, [true, false]);
  return {
    read,
    another,
    show,
    move,
    swing,
    skip,
    signs: () => play.signs(),
    signsForHands: () => play.signsForHands(),
    settle: () => {
      play.settle();
    },
    requireNewWalk: (shown?: boolean) => {
      play.requireNewWalk(shown);
    },
  };
}

describe('hands as a game pad', () => {
  it.each(RATES)('a new person starts with no sign or walk origin (%i readings a second)', (hz) => {
    const play = createHandPlay();
    let t = 0;
    const read = (handNow: PlayHand | undefined, newPerson = false) =>
      play.update([handNow, null], REACH, (t += 1 / hz), ASPECT, newPerson);
    for (let i = 0; i < hz; i++) read(hand('point'));
    expect(read(hand('unsure', 0.96), true)).toMatchObject({ walk: 0, turn: 0 });

    let out: HandPlay | undefined;
    for (let i = 0; i < hz * 2; i++) {
      if (i % 5 === 4) out = read(undefined);
      else if (i % 7 === 6) out = read(hand('open', 0.96));
      else out = read(hand('point', 0.96));
    }
    expect(out).toMatchObject({ walk: 1, turn: 0 });
  });

  it('a person change resets both walks without opening either held fist', () => {
    const play = createHandPlay();
    let t = 0;
    const read = (hands: readonly [PlayHand | null, PlayHand | null], newPerson = false) =>
      play.update(hands, REACH, (t += DT), ASPECT, newPerson);

    let before: HandPlay | undefined;
    for (let i = 0; i < 12; i++) before = read([hand('point'), fist()]);
    expect(before).toMatchObject({ walk: 1, uses: 1, opened: [0, 0] });

    const after = read([hand('point', 0.5, 0.1), fist()], true);
    expect(after).toMatchObject({ walk: 0, run: false, turn: 0, uses: 1, opened: [0, 0] });
  });

  it.each(RATES)(
    'a fist lost longer than SAME_WALK is no longer closed, but has not opened (%i readings a second)',
    (hz) => {
      const { read, show } = playing(1 / hz);
      let out = show(0.5, hand('none'), fist());

      for (let i = 0; i < hz * 2; i++) out = read(hand('none'), undefined);

      expect(out).toMatchObject({ closed: [false, false], opened: [0, 0] });
    },
  );

  it.each(RATES)(
    'a hand in the picture, but read as a fist no more, is not closed after SAME_WALK (%i readings a second)',
    (hz) => {
      for (const kind of ['unsure', null] as const) {
        const { show } = playing(1 / hz);
        expect(show(1, fist()).closed).toEqual([true, false]);
        expect(show(0.8, hand(kind)).closed).toEqual([true, false]);
        expect(show(0.5, hand(kind))).toMatchObject({ closed: [false, false], opened: [0, 0] });
      }
    },
  );

  it.each([7, 10, 15, 20, 25, 30])(
    'nor is it told to have opened as it comes back open, or once read as a fist: only closed again (%i readings a second)',
    (hz) => {
      for (const away of [hand(null), hand('unsure'), undefined])
        for (const seconds of [1.2, 1.5, 3]) {
          const { read, show } = playing(1 / hz);
          show(1, fist());
          expect(show(seconds, away).closed).toEqual([false, false]);
          expect(show(0.5, hand('open')).opened).toEqual([0, 0]);

          const misread = playing(1 / hz);
          misread.show(1, fist());
          misread.show(seconds, away);
          misread.read(fist());
          expect(misread.show(0.5, hand('open')).opened).toEqual([0, 0]);

          show(0.6, hand('open'));
          const { uses, closed } = show(0.6, fist());
          expect([uses, closed]).toEqual([2, [true, false]]);
          expect(read(hand('open')).opened).toEqual([0, 0]);
          expect(show(0.5, hand('open')).opened).toEqual([2, 0]);
        }
      // At the edge for as long, then seen closed: the same fist, and it opens.
      const { show } = playing(1 / hz);
      show(1, fist());
      show(3, hand(null));
      expect(show(0.5, fist())).toMatchObject({ uses: 1, closed: [true, false] });
      expect(show(0.5, hand('open')).opened).toEqual([1, 0]);
    },
  );

  it.each([7, 10, 15, 20, 25, 30])(
    'nor once it is read as a fist often enough in all, but never in a row (%i readings a second)',
    (hz) => {
      const lost = Math.floor(0.12 * hz) + 1;
      const between: [string, (p: ReturnType<typeof playing>) => void][] = [
        ['unsure', ({ read }) => read(hand('unsure'))],
        ['cut off by the edge', ({ read }) => read(hand(null))],
        ['no sign', ({ read }) => read(hand('none'))],
        ['open', ({ read }) => read(hand('open'))],
        ['below the picture', ({ read }) => read(hand('low', 0.5, 1.02))],
        ['missed for longer than a sign takes', ({ show }) => show(lost / hz, undefined)],
        ['given up', ({ read }) => read(null)],
        [
          'no picture for longer than a second',
          ({ skip }) => {
            skip(1.5);
          },
        ],
      ];
      for (const away of [hand('unsure'), hand(null), undefined])
        for (const [what, interrupt] of between) {
          const p = playing(1 / hz);
          p.show(1, fist());
          p.show(3, away);
          for (const pause of [interrupt, () => undefined]) {
            p.read(fist());
            p.read(fist());
            pause(p);
          }
          const { uses, opened } = p.show(0.6, hand('open'));
          expect([what, uses, opened]).toEqual([what, 1, [0, 0]]);
          // Shown for as long without a doubt in between, it is a fist, and it opens.
          const { usesByHand } = p.show(0.6, fist());
          expect(p.show(0.6, hand('open')).opened).toEqual(usesByHand);
          expect(usesByHand).toEqual([2, 0]);
        }
    },
  );

  it.each(RATES)(
    'changing the reach for a second hand does not move a straight walk border (%i readings a second)',
    (hz) => {
      const play = createHandPlay();
      let t = 0;
      let n = 0;
      const read = (
        walker: PlayHand | undefined,
        other: PlayHand | null | undefined,
        reach: { w: number; h: number },
      ) => {
        n++;
        const miss = n % 5 === 0;
        const misread = n % 7 === 0;
        const seen = miss
          ? undefined
          : misread && walker
            ? { ...walker, pose: 'open' as const }
            : walker;
        return play.update([seen, other], reach, (t += 1 / hz), ASPECT);
      };
      const wide = { w: 0.7, h: 0.7 };
      const split = { w: 0.56, h: 0.56 };
      for (let i = 0; i < hz; i++) read(hand('point'), null, wide);
      const drifted = hand('point', 0.41);
      for (let i = 0; i < hz / 2; i++) read(drifted, null, wide);
      const changed = Array.from({ length: hz }, () => read(drifted, fist(0.8), split));
      const restored = Array.from({ length: hz }, () => read(drifted, null, wide));
      expect(changed.every((out) => out.walk === 1 && out.turn === 0)).toBe(true);
      expect(restored.every((out) => out.walk === 1 && out.turn === 0)).toBe(true);
    },
  );

  it('a raised index finger walks; another sign, or no hand, stands still', () => {
    const { show, signs } = playing();
    expect(show(0.3, hand('open')).walk).toBe(0);
    expect(show(0.3, hand('point'))).toMatchObject({ walk: 1, run: false, turn: 0 });
    expect(signs()).toEqual(['walk']);
    expect(show(0.3, hand('open')).walk).toBe(0);
    expect(show(0.3, hand('point')).walk).toBe(1);
    expect(show(0, null).walk).toBe(0);
  });

  it('an upright V walks back, sideways turns, and slanted up walks back while turning', () => {
    const from = { x: 0.45, y: 0.55 };
    const at = (x: number, y: number) => {
      const { show } = playing();
      show(0.4, hand('two', from.x, from.y));
      return show(0.5, hand('two', x, y));
    };

    expect(at(0.45, 0.55)).toMatchObject({ walk: -1, run: false, turn: 0 });
    expect(at(0.7, 0.55)).toMatchObject({ walk: 0, run: false, turn: TURN });
    expect(at(0.6, 0.4)).toMatchObject({ walk: -1, run: false, turn: TURN });
  });

  it('a V never runs, even when the hand is raised well above its origin', () => {
    const { show } = playing();
    show(0.4, hand('two'));
    expect(show(0.5, hand('two', 0.5, 0.1))).toMatchObject({
      walk: -1,
      run: false,
      turn: 0,
    });
  });

  it.each(RATES)(
    'back survives one miss in five and one misread in seven (%i readings a second)',
    (hz) => {
      const { read } = playing(1 / hz);
      let out: HandPlay | undefined;
      for (let i = 0; i < hz * 3; i++) {
        const seen = i % 5 === 4 ? undefined : i % 7 === 6 ? hand('open') : hand('two');
        out = read(seen);
      }
      expect(out).toMatchObject({ walk: -1, run: false, turn: 0 });
    },
  );

  it('switching between forward and back makes a new origin for each sign', () => {
    const { show } = playing();
    show(0.4, hand('point'));
    expect(show(0.4, hand('point', 0.65))).toMatchObject({ walk: 0, turn: TURN });
    expect(show(0.4, hand('two', 0.65))).toMatchObject({ walk: -1, turn: 0 });
    expect(show(0.4, hand('point', 0.65))).toMatchObject({ walk: 1, turn: 0 });
  });

  it('a new person resets a held back sign', () => {
    const play = createHandPlay();
    let t = 0;
    const read = (handNow: PlayHand, newPerson = false) =>
      play.update([handNow, null], REACH, (t += DT), ASPECT, newPerson);
    let before: HandPlay | undefined;
    for (let i = 0; i < 12; i++) before = read(hand('two'));
    expect(before?.walk).toBe(-1);
    expect(read(hand('two', 0.5, 0.1), true)).toMatchObject({ walk: 0, run: false, turn: 0 });
  });

  it('back uses the reach box of its own hand slot', () => {
    const play = createHandPlay();
    const first = { w: 2, h: 2 };
    const second = { w: 0.5, h: 0.5 };
    let t = 0;
    const read = (handNow: PlayHand) =>
      play.update([null, handNow], [first, second], (t += DT), ASPECT);
    for (let i = 0; i < 12; i++) read(hand('two'));
    expect(read(hand('two', 0.6))).toMatchObject({ walk: 0, turn: TURN });
  });

  it('back stops when lowered or replaced by another sign, then starts again when shown anew', () => {
    const { show, requireNewWalk } = playing();
    expect(show(0.4, hand('two')).walk).toBe(-1);
    expect(show(0.2, hand('open')).walk).toBe(0);
    expect(show(0.4, hand('two')).walk).toBe(-1);
    expect(show(0.2, hand('low', 0.5, 1.02)).walk).toBe(0);
    expect(show(0.4, hand('two')).walk).toBe(-1);

    requireNewWalk();
    expect(show(0.4, hand('two')).walk).toBe(0);
    show(0.2, hand('open'));
    expect(show(0.4, hand('two')).walk).toBe(-1);
  });

  it.each(RATES)(
    'a cached walk after a missed hand needs its sign made anew (%i readings a second)',
    (hz) => {
      const { read, requireNewWalk } = playing(1 / hz);
      const noisy = (count: number) => {
        let out: HandPlay | undefined;
        for (let i = 0; i < count; i++) {
          if (i % 5 === 4) out = read(undefined);
          else if (i % 7 === 6) out = read(hand('open'));
          else out = read(hand('point'));
        }
        return out;
      };

      expect(noisy(hz * 2)?.walk).toBe(1);
      for (let i = 0; i < Math.ceil(hz * 0.4); i++) read(undefined);
      requireNewWalk();
      expect(noisy(hz * 2)?.walk).toBe(0);
    },
  );

  it.each(RATES)(
    'a brief dip below the picture does not open a panel gate (%i readings a second)',
    (hz) => {
      const { read, show, requireNewWalk } = playing(1 / hz);
      show(0.5, hand('point'));
      requireNewWalk();
      for (let i = 0; i < Math.ceil(0.4 * hz); i++) read(hand('low', 0.5, 1.02));
      let out: HandPlay | undefined;
      for (let i = 0; i < hz; i++) out = read(hand('point'));
      expect(out?.walk).toBe(0);
    },
  );

  it.each(RATES)('an unsure reading cannot open a fist gate (%i readings a second)', (hz) => {
    const { read, show, requireNewWalk } = playing(1 / hz);
    show(0.5, hand('open'));
    requireNewWalk();
    for (let i = 0; i < 2; i++) read(fist());
    for (let i = 0; i < 3; i++) read(hand('unsure'));
    let out: HandPlay | undefined;
    for (let i = 0; i < hz; i++) out = read(fist());
    expect(out?.uses).toBe(0);
  });

  it.each(RATES)('a seen point unsure over a panel stays gated (%i readings a second)', (hz) => {
    const { read, show, requireNewWalk } = playing(1 / hz);
    show(0.5, hand('point'));

    requireNewWalk(); // the panel opens
    for (let i = 0; i < hz * 2; i++) read(hand('unsure'));
    requireNewWalk(); // the panel closes while the same seen hand is unsure
    let after: HandPlay | undefined;
    for (let i = 0; i < hz; i++) after = read(hand('point'));

    expect(after?.walk).toBe(0);
  });

  it.each(RATES)('a seen fist unsure over a panel stays gated (%i readings a second)', (hz) => {
    const { read, show, requireNewWalk } = playing(1 / hz);
    const before = show(0.5, fist());

    requireNewWalk(); // the panel opens
    for (let i = 0; i < hz * 2; i++) read(hand('unsure'));
    requireNewWalk(); // the panel closes while the same seen hand is unsure
    let after: HandPlay | undefined;
    for (let i = 0; i < hz; i++) after = read(fist());

    expect(after?.uses).toBe(before.uses);
  });

  it.each(RATES)(
    'an open palm gated by a panel gives no look as it returns to centre (%i readings a second)',
    (hz) => {
      const { read, show, requireNewWalk } = playing(1 / hz);
      show(0.5, hand('open', 0.3));

      requireNewWalk(); // panel opens
      requireNewWalk(); // panel closes with the same palm still shown
      let after: HandPlay | undefined;
      for (let i = 1; i <= hz; i++) after = read(hand('open', 0.3 + (0.2 * i) / hz));

      expect(after?.lookX).toBeCloseTo(0, 5);
      expect(after?.lookY).toBeCloseTo(0, 5);
    },
  );

  it.each(RATES)(
    'a hand seen open after a panel closed: its next fist is a new one (%i readings a second)',
    (hz) => {
      const { show, requireNewWalk } = playing(1 / hz);
      show(0.5, hand('open'));
      const before = show(0.5, fist()); // presses a button of the panel
      show(0.6, hand('open'));
      requireNewWalk(); // which closes with that
      expect(show(0.2, hand('open')).uses).toBe(before.uses);
      expect(show(0.5, fist())).toMatchObject({ uses: before.uses + 1, hold: { hand: 0 } });
    },
  );

  it.each(SLOW_TO_FULL)(
    'one misread fist as a panel closes takes neither the look nor the next fist (%i a second)',
    (hz) => {
      for (const over of ['open', 'none'] as const) {
        const { read, show, requireNewWalk } = playing(1 / hz);
        show(1, hand(over));
        requireNewWalk(); // the panel opens
        show(1, hand(over));
        read(fist());
        requireNewWalk(); // it closes
        show(1, hand(over));
        const { lookX } = show(1, hand(over, 0.7));
        expect(lookX).toBeCloseTo(over === 'open' ? 0.4 : 0, 1);
        expect(show(1, fist(0.7))).toMatchObject({ uses: 1, hold: { id: 1 } });
      }
    },
  );

  it.each(SLOW_TO_FULL)(
    'the next fist of a hand open as the world comes back is a press, also at once (%i a second)',
    (hz) => {
      const [open, unsure] = [hand('open'), hand('unsure')];
      for (const [uses, ...over] of [
        [1, open],
        [1, unsure],
        // Closed over the panel, and misread as the world comes back.
        [0, fist(), fist(), open],
        [0, fist(), fist(), unsure],
      ] as const) {
        const { read, show, requireNewWalk } = playing(1 / hz);
        show(1, open);
        requireNewWalk(); // the panel opens
        show(1, open);
        for (const seen of over) read(seen);
        requireNewWalk(true); // it closes
        expect(show(1, fist()).uses).toBe(uses);
      }
    },
  );

  it.each(SLOW_TO_FULL)('a sign begun over a panel is none after it (%i a second)', (hz) => {
    for (const pose of ['grab', 'point'] as const) {
      const { read, show, requireNewWalk } = playing(1 / hz);
      requireNewWalk();
      read(hand('none'));
      read(hand(pose));
      requireNewWalk();
      expect(show(1, hand(pose))).toMatchObject({ uses: 0, walk: 0, hold: null });
      show(1, hand('open'));
      expect(show(1, hand(pose))).toMatchObject(pose === 'grab' ? { uses: 1 } : { walk: 1 });
    }
  });

  it('the first fist after a panel closed over an open hand swings too', () => {
    const { show, swing, requireNewWalk } = playing();
    show(0.5, hand('open'));
    requireNewWalk();
    show(0.2, hand('open'));
    show(0.5, fist());
    expect(swing('grab', { dx: -5 }).items).toBe(1);
  });

  it.each(RATES)(
    'an open hand looks again once it is at rest after a panel closed (%i readings a second)',
    (hz) => {
      const { read, show, requireNewWalk } = playing(1 / hz);
      show(0.5, hand('open', 0.3));
      requireNewWalk();
      for (let i = 1; i <= hz; i++) read(hand('open', 0.3 + (0.2 * i) / hz));
      expect(show(0.8, hand('open', 0.5)).lookX).toBeCloseTo(0, 2);
      expect(show(0.8, hand('open', 0.6)).lookX).toBeCloseTo(0.2, 1);
    },
  );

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
    expect(show(0.5, hand('low', 0.5, 1.02)).opened).toEqual([2, 0]);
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
    expect(show(0.5, hand('open'), hand('open')).opened).toEqual([1, 1]);
    show(0.6, fist());
    expect(swing('grab', { grow: 1.8 })).toMatchObject({ uses: 3, throws: 1 });
    expect(show(0.5, hand('open')).opened).toEqual([1, 1]);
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

  it('five ways from wherever the sign was made: a side turns on the spot, up and aside walks and turns', () => {
    for (const x of [0.3, 0.7]) {
      const { show } = playing();
      show(0.3, hand('point', x));
      expect(show(0.3, hand('point', x + 0.04))).toMatchObject({ walk: 1, turn: 0 });
      // Turning has one rate, however far out the arm is.
      for (const dx of [0.1, 0.2, -0.1, -0.2]) {
        const turn = dx > 0 ? TURN : -TURN;
        expect(show(0.6, hand('point', x + dx))).toMatchObject({ walk: 0, run: false, turn });
        expect(show(0.6, hand('point', x + dx, 0.3))).toMatchObject({ walk: 1, run: false, turn });
      }
      expect(show(0.6, hand('point', x, 0.35))).toMatchObject({ walk: 1, run: true, turn: 0 });
      expect(show(0.6, hand('point', x, 0.5))).toMatchObject({ walk: 1, run: false, turn: 0 });
    }
  });

  it('raised straight up it runs and ends near the start; lowered it walks on, never back', () => {
    const { show } = playing();
    show(0.3, hand('point'));
    expect(show(0.5, hand('point', 0.5, 0.3))).toMatchObject({ walk: 1, run: true });
    expect(show(0.5, hand('point', 0.5, 0.375)).run).toBe(true);
    expect(show(0.5, hand('point', 0.5, 0.45)).run).toBe(false);
    expect(show(0.5, hand('point', 0.5, 0.7))).toMatchObject({ walk: 1, run: false, turn: 0 });
    expect(show(2, hand('point', 0.5, 0.84))).toMatchObject({ walk: 1, run: false, turn: 0 });
    expect(show(0.5, hand('point', 0.5, 0.5)).walk).toBe(1);
    // Up and aside, past the height of a run: it walks and turns, it does not run.
    expect(show(0.5, hand('point', 0.6, 0.3))).toMatchObject({ walk: 1, run: false, turn: TURN });
  });

  it.each(RATES)(
    'an arm let down walks on until the palm is below the picture (%i a second)',
    (hz) => {
      for (const seconds of [0.4, 0.8, 1.5, 2.5]) {
        const { show, move, signs } = playing(1 / hz);
        show(0.4, hand('point'));
        const seen = move(seconds, 0.5, 1.02, down('point'));
        const last = seen.findIndex((p) => p.walk === 0);
        // Walking all the way down; below the picture at once: not even a turn goes on.
        expect(seen.slice(0, last).every((p) => p.walk === 1 && !p.run)).toBe(true);
        expect(seen.slice(last).every((p) => p.walk === 0 && p.turn === 0)).toBe(true);
        expect(signs()).toEqual([]);
        expect(show(2, hand('low', 0.5, 1.02)).walk).toBe(0);
      }
      // Too fast to be seen below the picture: it stops once missed for longer than a moment.
      const { show, move } = playing();
      show(0.4, hand('point'));
      move(0.4, 0.5, 0.9, () => 'point');
      expect(show(0.2, undefined).walk).toBe(1);
      expect(show(0.2, undefined).walk).toBe(0);
    },
  );

  it('an open hand let down leaves the view where it was, its palm in the picture or below it', () => {
    for (const rest of [0.95, 1.02]) {
      const { show, move } = playing();
      show(0.4, hand('open'));
      const before = show(0.6, hand('open', 0.6, 0.4));
      move(0.5, 0.4, rest, down('open'));
      expect(show(0.3, hand(down('open')(rest), 0.5, rest)).lookY).toBeCloseTo(before.lookY, 1);
    }
  });

  it.each(RATES)(
    'an open hand rested with its palm low in the picture leaves the view where it was (%i a second)',
    (hz) => {
      for (const rest of [0.9, 0.93, 0.96, 0.99]) {
        const { read, show } = playing(1 / hz);
        const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
        // The wrist out of the picture, the sign is often unsure, or missed.
        const seen = (k: number, y: number) =>
          read(k % 5 === 2 ? undefined : hand(y > CUT && k % 3 === 1 ? 'unsure' : 'open', 0.5, y));
        const n = Math.round(0.5 * hz);
        for (let k = 1; k <= n; k++) seen(k, 0.45 + ((rest - 0.45) * k) / n);
        let out = show(0, hand('open', 0.5, rest));
        for (let k = 0; k < 2 * hz; k++) out = seen(k, rest);
        expect(out.lookY).toBeCloseTo(before, 1);
      }
    },
  );

  it('so does one let down too fast to be seen low', () => {
    const { show, move } = playing();
    const before = show(0.6, hand('open', 0.5, 0.45)).lookY;
    expect(move(0.3, 0.45, 0.84, () => 'open').at(-1)?.lookY).toBeGreaterThan(before + 0.4);
    show(0.26, undefined);
    expect(show(0.1, null).lookY).toBeCloseTo(before, 1);
  });

  it('a view drawn down on purpose stays down when the arm rests afterwards', () => {
    const { show, move } = playing();
    show(0.4, hand('open', 0.5, 0.4));
    move(0.4, 0.4, 0.6, () => 'open');
    const aimed = show(0.5, hand('open', 0.5, 0.6)).lookY;
    expect(aimed).toBeGreaterThan(0.3);
    move(0.4, 0.6, 0.95, () => 'open');
    expect(show(0.3, hand('open', 0.5, 0.95)).lookY).toBeCloseTo(aimed, 1);
    expect(show(0.3, hand('low', 0.5, 1.02)).lookY).toBeCloseTo(aimed, 1);
  });

  it.each(RATES)('a finger up while the arm still rises walks, never runs (%i a second)', (hz) => {
    for (const seconds of [0.5, 1, 1.5, 2.5]) {
      const { show, move } = playing(1 / hz);
      const seen = move(seconds, 1.1, 0.5, down('point'));
      seen.push(show(0.6, hand('point')));
      expect(seen.some((p) => p.run)).toBe(false);
      expect(seen.at(-1)?.walk).toBe(1);
      expect(show(0.5, hand('point', 0.5, 0.3)).run).toBe(true);
    }
  });

  it('a hand lowered in steps, or below where the walk was made aside, never stops', () => {
    const { show, move } = playing(1 / 20);
    show(0.5, hand('point'));
    const seen = [
      ...move(0.3, 0.5, 0.68, () => 'point'),
      show(0.05, hand('point', 0.5, 0.68)),
      ...move(0.3, 0.68, 0.8, () => 'point'),
      show(0.6, hand('point', 0.5, 0.8)),
    ];
    expect(seen.every((p) => p.walk === 1 && p.turn === 0)).toBe(true);
    // Low and to a side it turns on the spot, as at the height where it was made.
    expect(show(0.6, hand('point', 0.75, 0.8))).toMatchObject({ walk: 0, turn: TURN });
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
    show(0.3, hand('low', 0.5, 1.02));
    expect(show(0.5, hand('point', 0.2)).turn).toBe(0);
  });

  it('two bad pictures press nothing, however slowly they come', () => {
    const { show } = playing(1 / 7);
    const before = show(1, hand('point')).uses;
    show(2 / 7, hand('grab'));
    expect(show(0.5, hand('point')).uses).toBe(before);
    expect(show(0.5, hand('grab')).uses).toBe(before + 1);
  });

  it.each(RATES)(
    'one dip of the palm under the edge stops for that reading only (%i a second)',
    (hz) => {
      const { show, move } = playing(1 / hz);
      show(0.6, hand('point', 0.5, 0.6));
      move(0.4, 0.6, 0.97, () => 'point');
      expect(show(0.8, hand('point', 0.5, 0.97)).walk).toBe(1);
      expect(show(0, hand('low', 0.5, 1.01))).toMatchObject({ walk: 0, turn: 0 });
      show(0.1, hand('point', 0.5, 0.95));
      expect(show(0.6, hand('point', 0.5, 0.97)).walk).toBe(1);
      const up = move(0.4, 0.97, 0.6, () => 'point');
      up.push(show(0.5, hand('point', 0.5, 0.6)));
      expect(up.every((p) => p.walk === 1 && !p.run)).toBe(true);
    },
  );

  it('a lowered walk goes on while the hand is missed for a moment', () => {
    const { show, move } = playing(1 / 20);
    show(0.6, hand('point'));
    move(0.4, 0.5, 0.75, () => 'point');
    expect(show(0.6, hand('point', 0.5, 0.75)).walk).toBe(1);
    expect(show(0.3, undefined).walk).toBe(1);
    expect(show(0.4, hand('point', 0.5, 0.75)).walk).toBe(1);
  });

  it('a run lost for a moment is a run again, and ends where the walk was made', () => {
    const { show } = playing(1 / 20);
    show(0.6, hand('point'));
    expect(show(0.4, hand('point', 0.5, 0.25)).run).toBe(true);
    show(0.4, null);
    expect(show(0.3, hand('point', 0.5, 0.25)).run).toBe(true);
    expect(show(0.6, hand('point'))).toMatchObject({ walk: 1, run: false });
  });

  it('misreads and a dip together do not end a walk either', () => {
    const { read, show, move } = playing(1 / 20);
    show(0.6, hand('point', 0.5, 0.6));
    move(0.4, 0.6, 0.97, () => 'point');
    expect(show(0.8, hand('point', 0.5, 0.97)).walk).toBe(1);
    read(hand('none', 0.5, 0.97));
    read(hand('none', 0.5, 0.97));
    read(hand('low', 0.5, 1.01));
    expect(show(0.6, hand('point', 0.5, 0.97)).walk).toBe(1);
  });

  it('a hand held low that sinks walks on without a halt', () => {
    const { show, move } = playing();
    show(0.6, hand('point', 0.5, 0.5));
    move(0.4, 0.5, 0.75, () => 'point');
    show(0.5, hand('point', 0.5, 0.75));
    expect(move(3, 0.75, 0.95, () => 'point').every((p) => p.walk === 1)).toBe(true);
  });

  it.each(SLOW_TO_FULL)(
    'a fist kept closed while no picture comes is one use, missed just before or not (%i a second)',
    (hz) => {
      for (const missed of [0, 1, 2]) {
        for (const gap of [0.4, 0.6, 0.9, 1.2, 2]) {
          const { read, another, show, skip } = playing(1 / hz);
          show(1, hand('open'));
          expect(show(1, fist()).uses).toBe(1);
          for (let k = 0; k < missed; k++) read(undefined);
          skip(gap);
          // Missed and back so late, the pointer tells it as maybe another hand.
          (missed ? another : read)(fist());
          expect(show(1, fist()).uses).toBe(1);
          show(0.6, hand('open'));
          expect(show(1, fist()).uses).toBe(2);
        }
      }
    },
  );

  it.each(SLOW_TO_FULL)(
    'nor when it comes back badly seen, or was lost just before: only an opening is one (%i a second)',
    (hz) => {
      // Lost before the pictures stopped: not at all, for a moment, and until its pointer gave it up.
      for (const lost of [0, 0.2, 0.36])
        for (const back of [null, 'unsure'] as const)
          for (const stall of [0, 1.2])
            // The pointer that comes back late, or elsewhere, is marked as maybe another hand.
            for (const marked of [false, true]) {
              const { read, another, show, skip } = playing(1 / hz);
              show(1, hand('open'));
              expect(show(1, fist()).uses).toBe(1);
              const gone = Math.ceil(lost * hz);
              for (let k = 1; k <= gone; k++) read(k / hz > 0.35 ? null : undefined);
              skip(stall);
              (marked ? another : read)(hand(back));
              show(0.6, hand(back));
              expect(show(1, fist()).uses).toBe(1);
              show(0.6, hand('open'));
              expect(show(1, fist()).uses).toBe(2);
            }
    },
  );

  // Found by the random histories at the end of this file: what had been read of the fist when something
  // else began was forgotten, so the slip looked longer than it was.
  const LOW = hand('low', 0.6, 1.02);
  it.each<[string, number, [n: number, seen: PlayHand | null | undefined | 'stall', 'new'?][]]>([
    [
      'back after half a second, and twice marked as maybe another',
      10,
      [
        [3, undefined],
        [2, null],
        [2, fist(), 'new'],
        [3, fist(), 'new'],
      ],
    ],
    [
      'back among doubts',
      25,
      [
        [4, hand('two')],
        [3, fist()],
        [17, hand('unsure')],
        [2, fist()],
        [1, LOW],
        [4, fist()],
      ],
    ],
    [
      'sure once in the middle of a doubt',
      7,
      [
        [1.1, 'stall'],
        [6, hand('unsure')],
        [1, fist()],
        [7, hand('unsure')],
        [3, fist()],
      ],
    ],
    [
      'sure twice among doubts, after half a second open',
      10,
      [
        [5, hand('open')],
        [2, fist()],
        [9, hand('unsure')],
        [2, fist()],
        [7, hand('unsure')],
        [2, fist()],
        [1, hand(null)],
        [1, hand('open')],
        [3, fist()],
      ],
    ],
    [
      'back as the pictures stop',
      10,
      [
        [5, LOW],
        [2, fist()],
        [1.6, 'stall'],
        [2, fist()],
        [2, hand('open')],
        [3, fist()],
      ],
    ],
  ])('nor when it is %s', (_, hz, steps) => {
    const { read, another, show, skip } = playing(1 / hz);
    expect(show(1, fist()).uses).toBe(1);
    for (const [n, seen, isNew] of steps) {
      if (seen === 'stall') skip(n);
      else for (let k = 0; k < n; k++) (isNew && k === 0 ? another : read)(seen);
    }
    expect(read(fist()).uses).toBe(1);
    show(0.7, hand('open'));
    expect(show(1, fist()).uses).toBe(2);
  });

  it.each([...SLOW_TO_FULL, 30])(
    'an opened hand misread once as a fist, then missed once, gives the next press all the same (%i a second)',
    (hz) => {
      for (const more of [0, 1, 2]) {
        const { read, show } = playing(1 / hz);
        expect(show(1, fist()).uses).toBe(1);
        const until = Math.ceil(0.51 * hz);
        const told = Math.max(3, Math.ceil(0.12 * hz) + 1) + more;
        for (let k = 0; k < told; k++) read(hand('open'));
        read(fist());
        read(undefined);
        for (let k = told + 2; k < Math.max(until, told + 3); k++) read(hand('open'));
        expect(show(0.6, fist()).uses).toBe(2);
      }
    },
  );

  it('an open hand raised to look does not throw the view up', () => {
    const { show, move } = playing();
    move(0.6, 1.1, 0.5, down('open'));
    expect(show(0.5, hand('open')).lookY).toBeCloseTo(0, 1);
    expect(show(0.5, hand('open', 0.5, 0.35)).lookY).toBeLessThan(-0.2);
  });

  it('nor one that comes up again from under the picture', () => {
    for (const rest of [0.94, 1.02]) {
      const { show, move } = playing(1 / 20);
      const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
      move(0.5, 0.45, rest, down('open'));
      show(0.6, hand(down('open')(rest), 0.5, rest));
      move(0.6, rest, 0.45, down('open'));
      expect(show(0.5, hand('open', 0.5, 0.45)).lookY).toBeCloseTo(before, 1);
    }
  });

  it('nor one whose wrist, or palm, dips under the picture for two readings', () => {
    for (const dip of [0.87, 1.01]) {
      const { read, show, move } = playing(1 / 10);
      const before = show(0.8, hand('open', 0.5, 0.45)).lookY;
      move(0.3, 0.45, 0.84, () => 'open');
      read(hand(down('open')(dip), 0.5, dip));
      read(hand(down('open')(dip), 0.5, dip));
      move(0.3, 0.84, 0.45, () => 'open');
      expect(show(0.5, hand('open', 0.5, 0.45)).lookY).toBeCloseTo(before, 1);
    }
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
    expect(show(0.3, hand('grab', 0.5, 0.9)).lookY).toBeCloseTo(aimed, 1);
    expect(show(0.3, hand('low', 0.5, 1.02)).lookY).toBeCloseTo(aimed, 1);
  });

  // Every one or two bad readings, at every moment: what a reviewer finds one by one.
  describe('one or two bad readings at any moment', () => {
    const BAD = ['none', 'low', 'miss', 'point', 'open', 'grab', null] as const;
    const noises = BAD.flatMap((a) => [[a], ...BAD.map((b) => [a, b])]);
    /** Heights of the palm: [seconds, from, to]. */
    type Leg = readonly [number, number, number];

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
            return read(hand(bad === undefined ? down(pose)(y) : bad, 0.5, y));
          });
          check(seen, start);
        }
      }
    };

    it.each(RATES)(
      'a walk with the arm held low goes on, never runs or turns (%i a second)',
      (hz) => {
        const legs: Leg[] = [[0.8, 0.6, 0.6], [0.4, 0.6, 0.84], [0.8, 0.84, 0.84], [0.4, 0.84, 0.84], [0.8, 0.84, 0.84]]; // prettier-ignore
        sweep(hz, 'point', legs, 3, (seen, start) => {
          expect(seen.slice(start).some((p) => p.run || p.turn !== 0)).toBe(false);
          expect(seen.at(-1)).toMatchObject({ walk: 1, run: false, turn: 0 });
        });
      },
    );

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
    expect(show(0.5, hand('low', 0.5, 1.02)).lookY).toBeCloseTo(aimed, 1);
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
    expect(show(0.3, hand('low', 0.5, 1.02)).lookY).toBeCloseTo(aimed, 1);
  });

  it('an arm let down out of sight is a walk lost for a moment; one seen below the picture is over', () => {
    for (const low of [false, true]) {
      const { show, move } = playing(1 / 10);
      show(0.8, hand('point'));
      move(0.4, 0.5, 0.95, () => 'point');
      if (low) show(0.1, hand('low', 0.5, 1.02));
      show(0.3, undefined);
      show(0.1, null);
      // Raised again within a second: from where the walk was made, or from its new place.
      expect(show(0.6, hand('point', 0.7)).turn).toBe(low ? 0 : TURN);
    }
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

  it.each(SLOW_TO_FULL)(
    'a hand seen to open and then badly seen while it closes is a new fist (%i a second)',
    (hz) => {
      for (const badly of [null, 'unsure'] as const) {
        const { show } = playing(1 / hz);
        show(1, fist());
        show(0.45, hand('none'));
        show(0.3, hand(badly));
        expect(show(1, fist()).uses).toBe(2);
      }
    },
  );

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
          [0.5, 0.75, { walk: 1, run: false, turn: 0 }],
          [0.5, 0.3, { walk: 1, run: true, turn: 0 }],
          [0.75, 0.5, { walk: 0, run: false, turn: TURN }],
          [0.65, 0.35, { walk: 1, run: false, turn: TURN }],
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

  it.each(RATES)(
    'the view waits while the hand is not surely open: open again it catches up, a fist drops it (%i a second)',
    (hz) => {
      const { read, show } = playing(1 / hz);
      const before = show(1, hand('open', 0.4, 0.4));
      // The hand moves as its fingers close.
      for (let k = 1; k <= 3; k++) {
        const out = read(hand('unsure', 0.4 + 0.02 * k, 0.4 + 0.02 * k));
        expect(out).toMatchObject({ lookX: before.lookX, lookY: before.lookY });
      }
      const after = show(0.6, fist(0.46, 0.46));
      expect(after).toMatchObject({ uses: 1, lookX: before.lookX, lookY: before.lookY });
      // The fist opens where it is: what waited does not come back.
      expect(show(0.6, hand('open', 0.46, 0.46)).lookX).toBeCloseTo(before.lookX, 3);
      // The same, and it was no fist: the whole way counts.
      for (let k = 1; k <= 3; k++) read(hand('unsure', 0.46 + 0.02 * k, 0.46 + 0.02 * k));
      const { lookX, lookY } = show(0.5, hand('open', 0.52, 0.52));
      expect(lookX - before.lookX).toBeCloseTo(0.12, 2);
      expect(lookY - before.lookY).toBeCloseTo(0.12, 2);
    },
  );

  it.each(RATES)(
    'an open hand with its fingertips above the picture still draws the view (%i a second)',
    (hz) => {
      const { show } = playing(1 / hz);
      const before = show(1, hand('open'));
      show(0.5, hand('open', 0.5, 0.3));
      const { lookY } = show(0.5, hand(null, 0.5, 0.15));
      expect(lookY - before.lookY).toBeCloseTo(-0.7, 1);
    },
  );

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
    expect(read(end && hand(end, 0.5, 1.02)).lookY).toBeCloseTo(drawn, 5);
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

  it.each(['point', 'two', 'open'] as const)(
    'an unsure picture in between does not start the count of a new sign again (%s)',
    (pose) => {
      for (const from of ['none', 'grab'] as const) {
        const { read, show, signs } = playing(1 / 30);
        show(1, hand(from));
        for (const seen of [pose, pose, 'unsure', pose] as const) read(hand(seen));
        expect(signs()).toEqual(from === 'grab' ? ['use'] : []);
        read(hand(pose));
        expect(signs()).toEqual([SIGNS[pose]]);
      }
    },
  );

  it('unsure pictures count for no sign, and a long doubt between two glimpses makes none', () => {
    const { read, show, signs } = playing(1 / 30);
    show(1, hand('none'));
    read(hand('point'));
    read(hand('point'));
    show(0.1, hand('unsure'));
    expect(signs()).toEqual([]);
    show(0.4, hand('unsure'));
    read(hand('point'));
    expect(signs()).toEqual([]);
  });

  it('nor that of a hand making no sign any more: the walk ends', () => {
    const { read, show } = playing(1 / 30);
    show(1, hand('point'));
    for (const seen of ['none', 'none', 'unsure', 'none'] as const) read(hand(seen));
    expect(read(hand('none')).walk).toBe(0);
  });

  it('a fist is a press: it has to be shown without a doubt in between', () => {
    const { read, show, signs } = playing(1 / 30);
    show(1, hand('point'));
    for (const seen of ['grab', 'grab', 'unsure', 'grab', 'grab'] as const)
      expect(read(hand(seen)).uses).toBe(0);
    expect(signs()).toEqual(['walk']);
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

  describe('the five ways, at 10 to 30 readings a second, shaken, missed and misread', () => {
    /**
     * Seeded readings of a raised finger at `x`, `y` (as in `hand`): the palm shaken by up to 0.006 of
     * the picture, one reading in ten missed, about one in twelve read as no sign, unsure or open;
     * below the picture, 'low'.
     */
    const shaky = (hz: number, seed: number) => {
      const { read } = playing(1 / hz);
      let s = seed;
      const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const at = (x: number, y: number): HandPlay => {
        const [dx, dy, r] = [rand() * 2 - 1, rand() * 2 - 1, rand()];
        if (r < 0.1) return read(undefined);
        const pose = r < 0.13 ? 'none' : r < 0.16 ? 'unsure' : r < 0.18 ? 'open' : 'point';
        return read(hand(down(pose)(y + 0.006 * dy), x + 0.006 * dx, y + 0.006 * dy));
      };
      /** From (x0, y0) to (x1, y1) in so many seconds, then held there for `hold` seconds. */
      const go = (seconds: number, [x0, y0]: Pt, [x1, y1]: Pt, hold = 0) =>
        Array.from({ length: Math.round((seconds + hold) * hz) }, (_, k) => {
          const part = Math.min(1, (k + 1) / (seconds * hz));
          return at(x0 + (x1 - x0) * part, y0 + (y1 - y0) * part);
        });
      return go;
    };
    type Pt = readonly [number, number];
    const O: Pt = [0.5, 0.5];
    const SEEDS = [1, 7, 42];
    /** How often what the game is asked for changes. */
    const changes = (seen: HandPlay[]) =>
      seen.filter((p, k) => k > 0 && JSON.stringify(seen[k - 1]) !== JSON.stringify(p)).length;
    const asked = ({ walk, run, turn }: HandPlay) => ({ walk, run, turn }) as HandPlay;

    it.each(RATES)('an arm drifting 0.1 widths of reach aside never turns (%i a second)', (hz) => {
      for (const seed of SEEDS) {
        const go = shaky(hz, seed);
        go(0, O, O, 1);
        const seen = [
          ...go(2, O, [0.55, 0.53], 3),
          ...go(4, [0.55, 0.53], [0.45, 0.47], 3),
          ...go(2, [0.45, 0.47], O, 1),
        ];
        expect(seen.every((p) => p.walk === 1 && p.turn === 0 && !p.run)).toBe(true);
      }
    });

    it.each(RATES)('each way asks for its own, and only that, once there (%i a second)', (hz) => {
      const ways: [Pt, Partial<HandPlay>][] = [
        [[0.65, 0.5], { walk: 0, run: false, turn: TURN }],
        [[0.35, 0.5], { walk: 0, run: false, turn: -TURN }],
        [[0.6, 0.35], { walk: 1, run: false, turn: TURN }],
        [[0.4, 0.35], { walk: 1, run: false, turn: -TURN }],
        [[0.5, 0.3], { walk: 1, run: true, turn: 0 }],
        [[0.5, 0.75], { walk: 1, run: false, turn: 0 }],
        [[0.65, 0.7], { walk: 0, run: false, turn: TURN }],
      ];
      for (const seed of SEEDS)
        for (const [to, want] of ways) {
          const go = shaky(hz, seed);
          go(0, O, O, 1);
          const seen = go(0.5, O, to, 2).slice(Math.round(1.3 * hz));
          for (const p of seen) expect(asked(p)).toEqual(want);
        }
    });

    it.each(RATES)(
      'a finger read as the arm rises aside into the picture walks straight once it rests (%i)',
      (hz) => {
        for (const seed of SEEDS)
          for (const dx of [-0.2, 0.2]) {
            const go = shaky(hz, seed);
            go(0, [0.5, 1.05], [0.5, 1.05], 0.5);
            const seen = go(0.6, [0.5, 1.05], [0.5 + dx, 0.55], 2).slice(Math.round(1.2 * hz));
            for (const p of seen) expect(asked(p)).toEqual({ walk: 1, run: false, turn: 0 });
          }
      },
    );

    it.each(RATES)(
      'a hand held on a border, and moved over it, changes the way once (%i)',
      (hz) => {
        // Where it starts, a point on the border, and one well past it.
        const borders: [Pt, Pt, Pt][] = [
          [O, [0.56, 0.5], [0.6, 0.5]], // straight on | turning on the spot: 0.12 widths of reach
          [
            [0.6, 0.5],
            [0.6, 0.4337],
            [0.6, 0.38],
          ], // turning on the spot | walking and turning: 22.5°
          [O, [0.5, 0.375], [0.5, 0.32]], // walking | running: 0.25 heights of reach
        ];
        for (const seed of SEEDS)
          for (const [from, border, far] of borders) {
            const go = shaky(hz, seed);
            go(0, O, O, 1);
            go(1, O, from, 1);
            const seen = [
              ...go(1, from, border, 3),
              ...go(1, border, far, 1),
              ...go(1, far, border, 3),
              ...go(1, border, from, 1),
            ];
            expect(changes(seen.map(asked))).toBe(2);
          }
      },
    );
  });

  it('two hands: one arm is let down while the other walks, and the player does not stop', () => {
    for (const tired of [0, 1]) {
      const { read, show } = playing(1 / 20);
      const both = (y: number | null): [PlayHand | null, PlayHand | null] => {
        const low = y === null ? null : hand(down('point')(y), 0.3, y);
        return tired === 0 ? [low, hand('point', 0.7)] : [hand('point', 0.7), low];
      };
      expect(show(0.8, ...both(0.5)).walk).toBe(1);
      for (let k = 1; k <= 16; k++) expect(read(...both(0.5 + 0.035 * k)).walk).toBe(1);
      expect(show(0.5, ...both(null)).walk).toBe(1);
    }
  });
});

describe('the fist held closed (what the game drags with)', () => {
  const near0 = expect.closeTo(0, 2) as number;
  it.each(RATES)(
    'closes with the press, at its place, and follows the palm (%i a second)',
    (hz) => {
      const { read, show } = playing(1 / hz);
      expect(show(0.5, hand('open')).hold).toBeNull();
      let out = read(fist());
      while (out.uses === 0) {
        expect(out.hold).toBeNull();
        out = read(fist());
      }
      expect(out).toMatchObject({ usesByHand: [1, 0], hold: { hand: 0, id: 1 } });
      expect(out.hold?.x).toBeCloseTo(0, 2);
      expect(out.hold?.y).toBeCloseTo(0, 2);
      // Right and down as the player sees it, in widths and heights of reach.
      const { hold } = show(1, fist(0.6, 0.7));
      expect(hold).toMatchObject({ hand: 0, id: 1 });
      expect(hold?.x).toBeCloseTo(0.2, 2);
      expect(hold?.y).toBeCloseTo(0.4, 2);
      expect(show(1, fist(0.45, 0.5)).hold?.x).toBeCloseTo(-0.1, 2);
    },
  );

  it.each(RATES)('ends when the hand opens; the opening hand moves nothing (%i a second)', (hz) => {
    const { read, show } = playing(1 / hz);
    show(0.5, fist());
    const before = show(1, fist(0.6)).hold;
    for (const pose of ['unsure', 'open', 'open'] as const)
      expect(read(hand(pose, 0.6, 0.6)).hold).toEqual(before);
    expect(show(0.4, hand('open', 0.6, 0.6)).hold).toBeNull();
    expect(show(0.7, hand('open')).hold).toBeNull();
    expect(show(0.5, fist()).hold).toMatchObject({ id: 2, x: near0, y: near0 });
  });

  it.each(RATES)(
    'a fist seen badly for a moment waits, then is where it is (%i a second)',
    (hz) => {
      const { show } = playing(1 / hz);
      show(0.5, fist());
      expect(show(0.4, hand('unsure', 0.6)).hold).toMatchObject({ id: 1, x: 0 });
      expect(show(1, fist(0.6)).hold?.x).toBeCloseTo(0.2, 2);
    },
  );

  it.each(RATES)(
    'missed for a moment it is the same hold, for longer it is over (%i a second)',
    (hz) => {
      const { show } = playing(1 / hz);
      show(0.5, fist());
      const before = show(1, fist(0.6)).hold;
      expect(show(0.2, undefined).hold).toEqual(before);
      expect(show(0.3, fist(0.7)).hold?.x).toBeCloseTo(0.4, 1);
      // Given up by the pointer: over at once. Back within the moment a fist survives it is no press.
      show(0.2, undefined);
      expect(show(0.1, null).hold).toBeNull();
      expect(show(0.6, fist(0.7))).toMatchObject({ uses: 1, hold: null });
      show(0.3, undefined);
      expect(show(0.4, null).hold).toBeNull();
      // Closed anew: another number, from its own place.
      expect(show(0.5, fist(0.7))).toMatchObject({
        uses: 2,
        hold: { hand: 0, id: 2, x: near0, y: near0 },
      });
      expect(show(0.7, hand('low', 0.7, 1.02)).hold).toBeNull();
    },
  );

  it.each(RATES)(
    'a fist cut off by the edge of the picture may have opened there: it holds no longer (%i a second)',
    (hz) => {
      const { show } = playing(1 / hz);
      show(0.5, fist());
      const before = show(0.5, fist(0.5, 0.2));
      expect(show(0.3, hand(null, 0.5, 0.15)).hold).toEqual(before.hold);
      expect(show(0.4, hand(null, 0.5, 0.15)).hold).toBeNull();
      // It has not been seen to open, nor is it a second press when it comes back.
      expect(show(1.3, hand(null, 0.5, 0.15))).toMatchObject({ uses: 1, opened: [0, 0] });
      expect(show(0.5, fist())).toMatchObject({ uses: 1, hold: null });
      show(0.6, hand('open'));
      expect(show(0.5, fist()).hold).toMatchObject({ id: 2 });
    },
  );

  it('a fist that slips open for a moment goes on with its number, from the same place', () => {
    const { show } = playing();
    show(0.5, fist());
    expect(show(0.3, hand('none')).hold).toBeNull();
    const again = show(0.6, fist(0.6));
    expect(again).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
    expect(again.hold?.x).toBeCloseTo(0.2, 2);
  });

  it.each([...SLOW_TO_FULL, 7.5])(
    'a fist that slips open for up to half a second is the same one, and drags on (%s a second)',
    (hz) => {
      // How long it was open: from the first picture of it open to the first of it closed again. At 7 or
      // 7.5 a second three pictures (0.43 or 0.40 s), at 10 four, at 25 twelve; one more is a new fist.
      const longest = { 7: 3, 7.5: 3, 10: 4, 25: 12 }[hz] ?? 0;
      for (let pictures = 1; pictures <= longest; pictures++) {
        const { read, show } = playing(1 / hz);
        show(1, fist());
        for (let k = 0; k < pictures; k++) read(hand('open'));
        expect(show(1, fist(0.6))).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
        expect(show(0.5, fist(0.6)).hold?.x).toBeCloseTo(0.2, 2);
      }
      const { read, show } = playing(1 / hz);
      show(1, fist());
      for (let k = 0; k < Math.ceil(0.51 * hz); k++) read(hand('open'));
      expect(show(1, fist())).toMatchObject({ uses: 2, hold: { hand: 0, id: 2 } });
    },
  );

  it.each(SLOW_TO_FULL)(
    'exactly half a second open is one fist, a millisecond more is two (%i a second)',
    (hz) => {
      const usesAfter = (start: number, open: number) => {
        const play = createHandPlay();
        const read = (seen: PlayHand, ms: number) => play.update([seen], REACH, ms / 1000, ASPECT);
        const step = 1000 / hz;
        for (let ms = start - 5 * step; ms < start - 1; ms += step) read(fist(), ms);
        for (let ms = 0; ms < open - 1; ms += step) read(hand('open'), start + ms);
        let uses = 0;
        for (let k = 0; k < 6; k++) ({ uses } = read(fist(), start + open + k * step));
        return uses;
      };
      const holdsAfter = (start: number, doubt: number) => {
        const play = createHandPlay();
        const read = (seen: PlayHand, ms: number) => play.update([seen], REACH, ms / 1000, ASPECT);
        const step = 1000 / hz;
        for (let ms = start - 5 * step; ms <= start + 1; ms += step) read(fist(), ms);
        for (let ms = step; ms < doubt - 1; ms += step) read(hand('unsure'), start + ms);
        return read(hand('unsure'), start + doubt).hold !== null;
      };
      for (let start = 1000; start < 2000; start += 7) {
        // Nor does half a second of doubt let go of what it holds.
        expect([start, holdsAfter(start, 500)]).toEqual([start, true]);
        expect([start, holdsAfter(start, 501)]).toEqual([start, false]);
        expect([start, usesAfter(start, 500)]).toEqual([start, 1]);
        expect([start, usesAfter(start, 501)]).toEqual([start, 2]);
      }
    },
  );

  it.each(SLOW_TO_FULL)(
    'open for longer than that it is a new fist, one of its first pictures unsure or not (%i a second)',
    (hz) => {
      for (const unsure of [1, 2]) {
        const { read, show } = playing(1 / hz);
        show(1, fist());
        for (let k = 0; k < Math.ceil(0.51 * hz); k++) read(hand(k === unsure ? 'unsure' : 'open'));
        expect(show(1, fist())).toMatchObject({ uses: 2, hold: { hand: 0, id: 2 } });
      }
    },
  );

  it.each(SLOW_TO_FULL)(
    'a closed hand that comes back one picture at a time among unsure ones holds nothing (%i a second)',
    (hz) => {
      const { read, show, signs } = playing(1 / hz);
      expect(show(1, fist()).hold).toMatchObject({ id: 1 });
      for (let k = 0; k < 12; k++) read(hand('unsure'));
      for (let k = 0; k < 5 * hz; k++) {
        const { hold } = read(k % 4 === 0 ? fist() : hand('unsure'));
        expect(hold).toBeNull();
      }
      show(1.2, hand('unsure'));
      expect(signs()).toEqual([]);
    },
  );

  it.each([7, 10])('nor does it from the start (%i a second)', (hz) => {
    const { read, show } = playing(1 / hz);
    show(1, fist());
    let out = read(hand('unsure'));
    for (let k = 1; k < hz; k++) out = read(k % 4 === 3 ? fist() : hand('unsure'));
    expect(out.hold).toBeNull();
  });

  it.each(SLOW_TO_FULL)(
    'a fist unsure in every other picture drags on; unsure for half a second it is let go (%i a second)',
    (hz) => {
      const { read, show } = playing(1 / hz);
      show(1, fist());
      let out = read(hand('unsure'));
      for (let k = 0; k < 3 * hz; k++) out = read(k % 2 === 0 ? fist(0.6) : hand('unsure', 0.6));
      expect(out.hold).toMatchObject({ id: 1 });
      show(0.3, fist(0.6));
      for (let k = 1; k / hz < 0.49; k++) expect(read(hand('unsure')).hold).not.toBeNull();
      show(2 / hz, hand('unsure'));
      expect(read(hand('unsure')).hold).toBeNull();
    },
  );

  it.each(SLOW_TO_FULL)(
    'given up by the pointer, it is let go in that picture (%i a second)',
    (hz) => {
      const { read, show } = playing(1 / hz);
      show(1, fist());
      for (let k = 1; k / hz <= 0.35; k++) expect(read(undefined).hold).not.toBeNull();
      expect(read(null).hold).toBeNull();
      expect(show(0.5, null).hold).toBeNull();
    },
  );

  it.each(SLOW_TO_FULL)(
    'another hand in its place does not finish the press of the one before (%i a second)',
    (hz) => {
      // One picture short of a press, whatever the rate.
      let short = 0;
      for (const { read } = playing(1 / hz); read(fist()).uses === 0;) short++;
      const { read, show, another } = playing(1 / hz);
      show(0.5, hand('open'));
      for (let k = 0; k < short; k++) expect(read(fist()).uses).toBe(0);
      expect(another(fist())).toMatchObject({ uses: 0, hold: null });
      // As a hand that has just come into view: a press once shown for its own time.
      for (let k = 1; k < short; k++) expect(read(fist()).uses).toBe(0);
      expect(show(0.3, fist()).uses).toBe(1);
    },
  );

  it.each(SLOW_TO_FULL)(
    'another hand opens nothing the one before it held; closed, it presses only anew (%i a second)',
    (hz) => {
      const open = playing(1 / hz);
      open.show(1, fist());
      expect(open.another(hand('open'))).toMatchObject({ closed: [false, false], hold: null });
      expect(open.show(1, hand('open')).opened).toEqual([0, 0]);
      expect(open.show(1, fist())).toMatchObject({ uses: 2, hold: { id: 2 } });

      const closed = playing(1 / hz);
      closed.show(1, fist());
      expect(closed.another(fist(0.9)).hold).toBeNull();
      expect(closed.show(2, fist(0.9))).toMatchObject({ uses: 1, hold: null });
      expect(closed.show(1, hand('open', 0.9)).opened).toEqual([0, 0]);
      expect(closed.show(1, fist(0.9))).toMatchObject({ uses: 2, hold: { id: 2 } });
    },
  );

  it.each(SLOW_TO_FULL)(
    'the gate of a panel is not for the fist of another hand (%i a second)',
    (hz) => {
      for (const over of ['open', 'point', 'none'] as const) {
        const { read, show, another, requireNewWalk } = playing(1 / hz);
        show(1, hand(over));
        requireNewWalk(); // the panel closes over it
        read(undefined);
        another(fist());
        expect(show(1, fist())).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
      }
      // A walk it was making stays gated: most often it is the same hand after a quick move.
      const { read, show, another, requireNewWalk, signsForHands } = playing(1 / hz);
      show(1, hand('point'));
      requireNewWalk();
      read(undefined);
      another(hand('point'));
      expect(show(1, hand('point')).walk).toBe(0);
      // And a fist closed over the panel is no press after it, whoever holds it.
      show(1, hand('open'));
      const { uses } = show(1, fist());
      requireNewWalk();
      read(undefined);
      another(fist());
      expect(show(1, fist())).toMatchObject({ uses, hold: null });
      // Gone for longer than a slip it is a press like any other: nothing of the panel is left.
      show(0.7, null);
      another(fist());
      expect(show(1, fist())).toMatchObject({ uses: uses + 1, hold: { hand: 0 } });
      expect(signsForHands()[0]).toBe('use');
    },
  );

  it('a later fist of the other hand does not take over; it is told once the first is open', () => {
    const { show } = playing();
    show(0.5, hand('open'), fist());
    expect(show(0.5, fist(), fist(0.6))).toMatchObject({ uses: 2, hold: { hand: 1, id: 1 } });
    expect(show(0.5, fist(), hand('open', 0.6)).hold).toMatchObject({ hand: 0, id: 1 });
    // The first hand closes again: now it is the later one.
    show(0.6, fist(), hand('open', 0.6));
    expect(show(0.5, fist(), fist(0.6))).toMatchObject({ uses: 3, hold: { hand: 0, id: 1 } });
  });

  it('a panel or a menu opened meanwhile ends it: only a fist closed afterwards holds', () => {
    const { read, show, requireNewWalk } = playing();
    show(0.5, fist());
    requireNewWalk();
    expect(read(fist()).hold).toBeNull();
    expect(show(1, fist(0.6)).hold).toBeNull();
    // Closed anew over the panel, which then closes.
    show(0.6, hand('open'));
    expect(show(0.5, fist()).hold).toMatchObject({ id: 2 });
    requireNewWalk();
    expect(show(0.5, fist()).hold).toBeNull();
    show(0.6, hand('open'));
    expect(show(0.5, fist()).hold).toMatchObject({ id: 3 });
  });

  it('another person holds nothing', () => {
    const play = createHandPlay();
    let t = 0;
    const read = (newPerson = false) =>
      play.update([fist(), null], REACH, (t += DT), ASPECT, newPerson);
    for (let k = 0; k < 12; k++) read();
    expect(read().hold).toMatchObject({ id: 1 });
    expect(read(true).hold).toBeNull();
  });

  it('a swing is told beside it: the fist is still closed, and the game decides', () => {
    const { show, swing } = playing();
    show(0.5, fist(0.4));
    const out = swing('grab', { dx: 5 });
    expect(out).toMatchObject({ items: -1, hold: { hand: 0, id: 1 } });
  });

  it('no picture for longer than a hold lives: the same fist holds nothing until it opens', () => {
    const { read, show, skip } = playing();
    show(0.5, fist());
    skip(1.5);
    expect(read(fist()).hold).toBeNull();
    expect(show(1, fist())).toMatchObject({ uses: 1, hold: null });
  });
});

/*
 * Random histories, so that no one has to think of the sequence: whatever happens to one or two hands,
 * three rules hold. What the pictures told is judged here on its own, never by asking `play.ts`.
 */
describe('whatever happens to the hands', () => {
  const KINDS = ['open', 'grab', 'point', 'two', 'none', 'unsure', 'cut', 'low', 'missed'] as const;
  type Kind = (typeof KINDS)[number];
  /** Fists and open hands more often than the rest: the rules are about them. */
  const DEAL = [...KINDS, 'grab', 'grab', 'grab', 'open', 'open', 'cut', 'missed'] as const;
  const GIVEN_UP = 0.35;
  const HALF = 0.5;

  /** What the readings of one hand told of its fist, up to now. */
  class Witness {
    /** Since when it is told to be no fist (null: it is one, as far as told), and the longest so far. */
    private since: number | null = null;
    private longest = Number.POSITIVE_INFINITY;
    /** The readings of a fist since then: fewer than it takes are a misread, if an open hand follows. */
    private back: { t: number; n: number } | null = null;
    private doubt: number | null = null;
    /** The last picture of a fist. */
    fist = Number.NEGATIVE_INFINITY;

    see(kind: Kind, t: number, stall: number): void {
      // No picture for a second: nobody saw it open.
      if (this.since !== null) this.since += stall;
      if (this.back) this.back.t += stall;
      if (kind === 'unsure') this.doubt ??= t;
      if (kind === 'grab') {
        this.doubt = null;
        this.fist = t;
        this.back ??= { t, n: 0 };
        if (++this.back.n >= 3 && t - this.back.t >= 0.12 - 1e-6) this.closes();
        return;
      }
      if (kind === 'missed' && this.back) this.closes();
      // Cut off by the edge, or unsure for up to a second, it goes on as what it was told to be.
      const tells = kind === 'unsure' ? t - (this.doubt ?? t) >= 1 - 1e-6 : kind !== 'cut';
      if (!tells) return;
      this.back = null;
      this.since ??= t;
    }

    private closes(): void {
      if (this.back && this.since !== null)
        this.longest = Math.max(this.longest, this.back.t - this.since);
      this.since = null;
      this.back = null;
    }

    /** A use: how long it was told to be no fist since the last one. */
    use(): number {
      const { longest } = this;
      this.longest = 0;
      return longest;
    }
  }

  it.each(SLOW_TO_FULL)('a fist is one use, an opened hand gives the next (%i a second)', (hz) => {
    let seed = 20261229;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const oneOf = <T>(all: readonly T[]) => all[Math.floor(rand() * all.length)] as T;
    /** Mostly short, some long (s). */
    const lasts = () => (rand() < 0.4 ? rand() * 0.3 : rand() * 1.4);
    let sureOpenings = 0;

    for (let history = 0; history < 1000; history++) {
      const play = createHandPlay();
      const twoHands = history % 2 === 1;
      let t = 0;
      let before: HandPlay | null = null;
      const slots = ([0, 1] as const).map((i) => ({
        i,
        kind: oneOf<Kind>(DEAL),
        until: 0,
        x: 0.3 + 0.4 * i,
        witness: new Witness(),
        /** Since when it is missed, and whether its pointer has given it up. */
        lost: null as number | null,
        gone: true,
        /** The sure opening going on, its end, and the pictures of a fist since then. */
        open: null as number | null,
        opened: 0,
        shut: null as { t: number; n: number; uses: number } | null,
      }));
      const log: string[] = [];
      for (let k = 0; k < 9 * hz; k++) {
        const stall = rand() < 0.012 ? rand() * 2 : 0;
        t += 1 / hz + stall;
        const newPerson = rand() < 0.004;
        if (rand() < 0.012) {
          play.requireNewWalk(); // a panel opens or closes
          log.push('panel');
          // It has to be seen open after it.
          for (const s of slots) s.open = s.shut = null;
        }
        const first: [boolean, boolean] = [false, false];
        const hands = slots.map((s): PlayHand | null | undefined => {
          if (s.i === 1 && !twoHands) return null;
          if (t >= s.until) {
            s.kind = oneOf(DEAL);
            s.until = t + lasts();
          }
          const replaced = newPerson || rand() < 0.008;
          if (newPerson) s.witness = new Witness();
          s.witness.see(s.kind, t, stall + 1 / hz > 1 ? stall + 1 / hz : 0);
          // An opening every picture of which is sure, and the fist after it.
          if (stall || replaced || (s.kind !== 'open' && s.kind !== 'grab')) {
            s.open = null;
            s.shut = null;
          } else if (s.kind === 'open') {
            s.open ??= t;
            s.shut = null;
          } else {
            s.shut ??= {
              t,
              n: 0,
              uses:
                s.open !== null && t - s.open >= 0.7 - 1e-6 ? (before?.usesByHand[s.i] ?? 0) : -1,
            };
            s.shut.n++;
            s.open = null;
          }
          if (s.kind === 'missed') {
            s.lost ??= t - 1 / hz - stall;
            s.gone ||= t - s.lost > GIVEN_UP;
            return s.gone ? null : undefined;
          }
          first[s.i] = replaced || s.gone;
          s.lost = null;
          s.gone = false;
          return hand(s.kind === 'cut' ? null : s.kind, s.x, s.kind === 'low' ? 1.02 : 0.5);
        });
        log.push(slots.map((s) => `${s.kind}${first[s.i] ? '*' : ''}`).join('+') + (stall ? ` after ${stall.toFixed(2)}` : '')); // prettier-ignore
        const out = play.update(hands, REACH, t, ASPECT, newPerson, first);
        const say = () => `history ${history}, picture ${k}: ${log.slice(-40).join(' ')}`;
        for (const s of slots) {
          if (out.usesByHand[s.i] > (before?.usesByHand[s.i] ?? 0))
            expect(s.witness.use(), `a second use of one fist, ${say()}`).toBeGreaterThan(HALF);
          if (s.shut && s.shut.n >= 3 && t - s.shut.t >= 0.121 && s.shut.uses >= 0) {
            sureOpenings++;
            expect(out.usesByHand[s.i], `a fist after an opening, ${say()}`).toBe(s.shut.uses + 1);
            s.shut.uses = -1;
          }
          if (out.hold?.hand === s.i)
            expect(t - s.witness.fist, `held without a fist, ${say()}`).toBeLessThan(0.7);
        }
        before = out;
      }
    }
    expect(sureOpenings).toBeGreaterThan(100);
  });
});
