import { describe, expect, it } from 'vitest';
import { createHandMatcher } from './hands';
import { createHandPointer } from './pointer';
import { makeFistHand, makeOpenHand, makeSyntheticHand } from './testing';
import type { HandFrame } from './types';

type Side = HandFrame['handedness'];

/**
 * A hand with its wrist at (x, y) of the picture. It has no other joint, so that it goes on "joint
 * by joint" only at exactly the same place: elsewhere the place and the label decide.
 */
const at = (side: Side, x: number, y = 0.5): HandFrame => ({
  image: [{ x, y, z: 0 }],
  world: [],
  handedness: side,
});
/**
 * The learner's `own` hand with all its joints, open or in a fist, and MediaPipe's label for it. The
 * left hand is the mirror image of the right one.
 */
const FINGERS = { open: makeOpenHand(), shut: makeFistHand() };
const handAt = (own: Side, label: Side, x: number, y: number, shut: boolean): HandFrame => {
  const { image, world } = shut ? FINGERS.shut : FINGERS.open;
  const [wrist, side] = [image[0] ?? { x: 0, y: 0 }, own === 'Left' ? -1 : 1];
  return {
    image: image.map((p) => ({ x: x + side * (p.x - wrist.x), y: y + p.y - wrist.y, z: 0 })),
    world,
    handedness: label,
  };
};
const L = (x: number, y?: number) => at('Left', x, y);
const R = (x: number, y?: number) => at('Right', x, y);
/** Where the first hand is. */
const x = (hands: HandFrame[]) => hands[0]?.image[0]?.x;

/** The x of each pointer's hand (null: none), frame by frame. */
const follow = (frames: HandFrame[][], aspect = 1): (number | null)[][] => {
  const match = createHandMatcher();
  return frames.map((hands) => match(hands, aspect).map((got) => got?.hand.image[0]?.x ?? null));
};

describe('createHandMatcher', () => {
  it('new hands take the pointers in order', () => {
    expect(follow([[]])).toEqual([[null, null]]);
    expect(follow([[L(0.2)]])).toEqual([[0.2, null]]);
    expect(follow([[R(0.8), L(0.2)]])).toEqual([[0.8, 0.2]]);
  });

  it('a hand keeps its pointer when the order swaps, and a newcomer takes the free one', () => {
    expect(follow([[R(0.8)], [L(0.2), R(0.75)], [R(0.7), L(0.25)], [L(0.3)]]).slice(1)).toEqual([
      [0.75, 0.2],
      [0.7, 0.25],
      [null, 0.3],
    ]);
  });

  it('crossing hands keep their pointers, on a wide picture too', () => {
    const cross = [
      [L(0.42), R(0.58)],
      [R(0.43), L(0.57)],
    ];
    expect(follow(cross)[1]).toEqual([0.57, 0.43]);
    const wide = [
      [L(0.44, 0.4), R(0.56, 0.6)],
      [R(0.45, 0.4), L(0.55, 0.6)],
    ];
    expect(follow(wide, 16 / 9)[1]).toEqual([0.55, 0.45]);
  });

  it('a wrong label for a moment changes nothing', () => {
    // Both wrong, far apart.
    expect(
      follow([
        [L(0.2), R(0.8)],
        [R(0.2), L(0.8)],
      ])[1],
    ).toEqual([0.2, 0.8]);
    // The only hand left, with the hidden one's place near by.
    const near = [[L(0.3), R(0.45)], [R(0.45)], [L(0.45)], [L(0.45)], [R(0.45)]];
    expect(follow(near).slice(1)).toEqual(near.slice(1).map(() => [null, 0.45]));
    // Then the hidden hand comes back.
    const back = [[L(0.35), R(0.6)], [R(0.6)], [L(0.6)], [R(0.6), L(0.35)]];
    expect(follow(back)[3]).toEqual([0.35, 0.6]);
  });

  it('a hand keeps its pointer when it moves to where the hidden one was', () => {
    expect(follow([[L(0.3), R(0.15)], [R(0.3)]])[1]).toEqual([null, 0.3]);
  });

  it('another hand does not inherit the pointer from afar', () => {
    expect(follow([[R(0.8)], [L(0.2)]])[1]).toEqual([null, 0.2]);
    expect(follow([[L(0.5, 0.3)], [R(0.5, 0.7)]], 16 / 9)[1]).toEqual([null, 0.5]);
    // Nor where the hand it comes back for is remembered.
    const away = [[L(0.1, 0.7), R(0.6, 0.7)], [R(0.6, 0.7)], [L(0.6, 0.3)]];
    expect(follow(away, 4 / 3)[2]).toEqual([0.6, null]);
  });

  it('a label wrong from the start is corrected on the same pointer, empty for one frame', () => {
    // It may be another hand, which must let go of what the first one held.
    const one = [[L(0.5)], [R(0.51)], [R(0.51)], [R(0.51)]];
    expect(follow(one)).toEqual(one.map((hands, i) => [i === 1 ? null : x(hands), null]));
    const later = [[L(0.5)], [L(0.5)], [R(0.51)], [R(0.51)], [R(0.51)], [R(0.51)]];
    expect(follow(later)).toEqual(later.map((hands, i) => [i === 4 ? null : x(hands), null]));
    const both = [[L(0.2), L(0.8)], ...Array.from({ length: 9 }, () => [R(0.81)])];
    expect(follow(both)).toEqual([
      [0.2, 0.8],
      [null, null],
      ...both.slice(2).map(() => [null, 0.81]),
    ]);
  });

  it('the hidden hand at the same place is taken for the other one for two frames at most', () => {
    const turns = [[L(0.5), R(0.9)], [L(0.5)], [R(0.51)], [R(0.51)], [R(0.51)], [R(0.51)]];
    expect(follow(turns).slice(2)).toEqual([
      [0.51, null],
      [0.51, null],
      [null, 0.51],
      [null, 0.51],
    ]);
  });

  it('hands hidden in turn come back to their own pointers', () => {
    const turns = [[L(0.45), R(0.55)], [L(0.45)], [R(0.55)], [R(0.55), L(0.45)]];
    expect(follow(turns)[3]).toEqual([0.45, 0.55]);
  });

  it.each([1, 2, 3, 8])('labels reversed for %i frames at a time change nothing', (times) => {
    const block = (hands: HandFrame[]) => Array.from({ length: times }, () => hands);
    const right = block([L(0.25), R(0.75)]);
    const reversed = block([R(0.25), L(0.75)]);
    const frames = [...right, ...reversed, ...right, ...reversed, ...right];
    expect(follow(frames)).toEqual(frames.map(() => [0.25, 0.75]));
  });

  it('nor when the labels come back as the hands move', () => {
    const still = (hands: HandFrame[]) => Array.from({ length: 3 }, () => hands);
    const right = still([L(0.3, 0.4), R(0.65, 0.4)]);
    const reversed = still([R(0.3, 0.4), L(0.65, 0.4)]);
    const frames = [...right, ...reversed, [R(0.65, 0.52), L(0.3, 0.52)]];
    expect(follow(frames)).toEqual(frames.map(() => [0.3, 0.65]));
  });

  it('nor when one of them jumps', () => {
    const both = [L(0.3), R(0.66)];
    const frames = [both, both, [R(0.3), L(0.66, 0.69)], [L(0.3, 0.64), R(0.66, 0.83)]];
    expect(follow(frames)).toEqual(frames.map(() => [0.3, 0.66]));
  });

  it('a hand alone is the same one whatever its label, while its joints go on', () => {
    for (const run of [1, 3, 10]) {
      const match = createHandMatcher();
      const seen = Array.from({ length: 40 }, (_, i) => {
        const handedness = Math.floor(i / run) % 2 ? 'Left' : 'Right';
        const center = { x: 0.3 + 0.01 * i, y: 0.5 };
        // Missed now and then.
        const hands = i % 9 === 8 ? [] : [makeSyntheticHand({ handedness, center })];
        return { hand: hands[0], got: match(hands, 4 / 3) };
      });
      for (const { hand, got } of seen) {
        expect(got[0]?.hand).toBe(hand);
        expect(got[1]).toBeNull();
      }
      // Its first frame may be anyone's; from then on it can take hold at any time.
      expect(seen.filter(({ hand, got }) => hand && !got[0]?.sure)).toHaveLength(1);
    }
  });

  it('a hand alone keeps what it holds in a quick move with wrong labels', () => {
    const match = createHandMatcher();
    const letGo: number[] = [];
    const frame = (label: Side, at: number) =>
      match([handAt('Right', label, at, 0.6, true)], 4 / 3, (i) => letGo.push(i));
    for (let i = 0; i < 4; i++) frame('Right', 0.3);
    for (let i = 1; i <= 5; i++) {
      const got = frame('Left', 0.3 + 0.1 * i);
      expect(got[0]?.sure).toBe(true);
      expect(got[1]).toBeNull();
    }
    expect(letGo).toEqual([]);
  });

  it('but the other hand at that place lets go of it', () => {
    const match = createHandMatcher();
    const letGo: number[] = [];
    const frame = (own: Side, at: number) =>
      match([handAt(own, own, at, 0.6, true)], 4 / 3, (i) => letGo.push(i));
    for (let i = 0; i < 4; i++) frame('Right', 0.3);
    for (let i = 0; i < 4; i++) frame('Left', 0.4);
    expect(letGo).toEqual([0]);
  });

  it('seen edge on too, where both hands look much alike', () => {
    const narrow = (own: Side, at: number): HandFrame => {
      const full = handAt(own, own, 0, 0.6, true);
      return { ...full, image: full.image.map((p) => ({ ...p, x: at + 0.3 * p.x })) };
    };
    const match = createHandMatcher();
    const letGo: number[] = [];
    const frame = (own: Side, at: number) => match([narrow(own, at)], 4 / 3, (i) => letGo.push(i));
    for (let i = 0; i < 4; i++) frame('Right', 0.35);
    for (let i = 0; i < 4; i++) frame('Left', 0.45);
    expect(letGo).toEqual([0]);
  });

  it('two hands near each other stay apart while both labels are wrong', () => {
    const match = createHandMatcher();
    const frame = (i: number, right: 'Left' | 'Right', left: 'Left' | 'Right') =>
      [
        makeSyntheticHand({ handedness: right, center: { x: 0.4 + 0.005 * i, y: 0.5 } }),
        makeSyntheticHand({ handedness: left, center: { x: 0.55 + 0.005 * i, y: 0.5 } }),
      ] as const;
    for (let i = 0; i < 20; i++) {
      const wrong = i >= 5 && i < 12;
      const [a, b] = wrong ? frame(i, 'Left', 'Right') : frame(i, 'Right', 'Left');
      const got = match(i % 2 ? [a, b] : [b, a], 4 / 3);
      expect(got.map((g) => g?.hand)).toEqual([b, a]);
      if (i > 1) expect(got.map((g) => g?.sure)).toEqual([true, true]);
    }
  });

  it('a new hand, or one that may be the other one, is not sure', () => {
    const sure = (frames: HandFrame[][]) => {
      const match = createHandMatcher();
      return frames.map((hands) => match(hands, 1).map((got) => got?.sure ?? null));
    };
    const both = [L(0.45), R(0.6)];
    expect(sure([[L(0.45)], [L(0.45)], [R(0.5)], both, both])).toEqual([
      [false, null],
      [true, null],
      [false, null],
      // Its own label twice in a row, to be believed again.
      [false, false],
      [true, true],
    ]);
    // Far from the hand just hidden, with its label: new too.
    expect(sure([[L(0.2)], [L(0.2)], [L(0.8)], [L(0.8)]]).map(([first]) => first)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    // The hands of two people.
    const rights = [R(0.2), R(0.8)];
    expect(sure([rights, rights])[1]).toEqual([true, true]);
  });

  it('a hand with a wrong label at first, then hidden, comes back to its own pointer', () => {
    const frames = [[L(0.7), L(0.3)], [L(0.7)], [L(0.7), R(0.3)], [R(0.3), L(0.7)]];
    expect(follow(frames)).toEqual([
      [0.7, 0.3],
      [0.7, null],
      [0.7, 0.3],
      [0.7, 0.3],
    ]);
  });

  it('a hand that comes back far away with a wrong label does not take the other pointer', () => {
    const frames = [
      ...[0, 1].map(() => [L(0.3), R(0.5)]),
      ...[0.38, 0.46, 0.54].map((x) => [L(x)]),
      [L(0.46), L(0.86)],
      [L(0.46), R(0.86)],
      [R(0.86), L(0.46)],
    ];
    expect(follow(frames).slice(5)).toEqual([
      [0.46, 0.86],
      [0.46, 0.86],
      [0.46, 0.86],
    ]);
  });

  it('one wrong label does not give a hand in doubt more time on the other pointer', () => {
    const frames = [[L(0.35)], [L(0.35)], [R(0.48)], [R(0.61)], [L(0.74)], [R(0.74)]];
    expect(follow(frames)[5]?.[0]).toBeNull();
  });

  it('a second right hand does not keep the first one, misread a moment ago, from taking hold', () => {
    const match = createHandMatcher();
    const alone = [R(0.2), R(0.2), L(0.2), R(0.2)].map((hand) => [hand]);
    const two = Array.from({ length: 4 }, () => [R(0.2), R(0.8)]);
    const got = [...alone, ...two].map((hands) => match(hands, 1));
    expect(got.at(-1)?.map((g) => [g?.hand.image[0]?.x, g?.sure])).toEqual([
      [0.2, true],
      [0.8, true],
    ]);
  });

  describe('whatever was misread before', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const any = (x: number) => at(random() < 0.5 ? 'Left' : 'Right', x);
    /** A matcher that saw up to 11 frames of hands coming and going with any label. */
    const confused = () => {
      const match = createHandMatcher();
      for (let frame = Math.floor(12 * random()); frame > 0; frame--)
        match([0.2, 0.8].filter(() => random() < 0.7).map(any), 1);
      return match;
    };

    it('hands that stay in view can soon take hold and keep it', () => {
      const ends = [[L(0.2)], [R(0.2)], [L(0.2), R(0.8)], [R(0.2), R(0.8)], [L(0.2), L(0.8)]];
      for (const end of ends)
        for (let run = 0; run < 2000; run++) {
          const match = confused();
          const got = Array.from({ length: 16 }, () => match(end, 1)).slice(8);
          for (const now of got) {
            expect(now).toEqual(got[0]);
            expect(now.filter((g) => g?.sure)).toHaveLength(end.length);
          }
        }
    });

    it('a second hand that flickers with any label does not keep the first one from it for good', () => {
      for (const hand of [L(0.2), R(0.2)])
        for (let run = 0; run < 2000; run++) {
          const match = confused();
          const often = random();
          const got = Array.from({ length: 60 }, (_, frame) => {
            const there = run % 2 ? frame % 2 === 0 : random() < often;
            const second = run % 4 === 1 ? at(hand.handedness, 0.8) : any(0.8);
            const hands = there ? [hand, second] : [hand];
            if (random() < 0.5) hands.reverse();
            return match(hands, 1).map((g) => (g?.hand === hand ? g.sure : null));
          }).slice(40);
          for (const now of got) expect(now).toEqual(got[0]);
          expect(got[0]).toContain(true);
        }
    });
  });

  it('a hand first seen where another one was last does not take its side', () => {
    const frames = [[L(0.2)], [], [], [R(0.2), L(0.6)], [L(0.6)], [L(0.6)], [L(0.5), R(0.65)]];
    const got = follow(frames);
    expect(got[6]).toEqual(got[5]?.[0] === 0.6 ? [0.5, 0.65] : [0.65, 0.5]);
  });

  it('a hand never seen before does not keep the pointer of the one it hides', () => {
    const held = Array.from({ length: 4 }, () => [L(0.45)]);
    const frames = [...held, [R(0.55)], [R(0.55)], [R(0.55)], [R(0.55)], [R(0.55), L(0.45)]];
    expect(follow(frames).slice(6)).toEqual([
      [null, null],
      [0.55, null],
      [0.55, 0.45],
    ]);
  });

  it('nor when the hidden one comes back far from where it was', () => {
    const held = Array.from({ length: 4 }, () => [L(0.4)]);
    const both = [R(0.5), L(0.15)];
    expect(follow([...held, [R(0.5)], both, both]).slice(5)).toEqual([
      [0.15, 0.5],
      [0.15, 0.5],
    ]);
  });

  it.each([
    { wrong: 0, room: 1, step: 0.15, apart: 0, most: 0 },
    { wrong: 0, room: 0.3, step: 0.15, apart: 0, most: 0 },
    { wrong: 0.05, room: 1, step: 0.15, apart: 0, most: 0.02 },
    { wrong: 0.05, room: 0.3, step: 0.15, apart: 0, most: 0.02 },
    // Each hand on its own side, at an ordinary speed.
    { wrong: 0.01, room: 0.3, step: 0.04, apart: 0.7, most: 0.0005 },
  ])(
    'a hand in view keeps its own pointer (random walks: $wrong of the labels wrong, $room of the picture, $apart apart)',
    ({ wrong, room, step: longest, apart, most }) => {
      // A small fixed-seed generator: the same walks every time.
      let seed = 1;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const sides = ['Left', 'Right'] as const;
      let followed = 0;
      let changed = 0;
      let lost = 0;
      let inherited = 0;
      for (let run = 0; run < 2000; run++) {
        const match = createHandMatcher();
        const walk = sides.map(() => ({ x: room * random(), y: room * random(), turn: 0 }));
        const pointer = [-1, -1];
        const inView = [0, 0];
        // A hand may be out of view from the start.
        const hidden = sides.map(() => (random() < 0.5 ? Math.ceil(12 * random()) : 0));
        const closed = [false, false];
        const pointers = [createHandPointer(), createHandPointer()] as const;
        /** The hand that took hold with each pointer. */
        const holder: (number | null)[] = [null, null];
        for (let frame = 0; frame < 60; frame++) {
          // Often one goes just as the other comes: the hardest case.
          if (random() < 0.1) hidden.reverse();
          const hands = sides.map((side, i): HandFrame | null => {
            const p = walk[i] ?? { x: 0, y: 0, turn: 0 };
            // Half of the walks go nearly straight, so that a hidden hand comes back far away.
            if (run % 2 === 0 || random() < 0.2) p.turn = 2 * Math.PI * random();
            const step = longest * random();
            p.x = Math.min(room, Math.max(0, p.x + step * Math.cos(p.turn)));
            p.y = Math.min(room, Math.max(0, p.y + step * Math.sin(p.turn)));
            const label = random() < wrong ? (side === 'Left' ? 'Right' : 'Left') : side;
            const left = hidden[i] ?? 0;
            if (left > 0) {
              hidden[i] = left - 1;
              return null;
            }
            if (random() < 0.05) hidden[i] = Math.ceil(12 * random());
            // Never both at exactly the same place, as in a corner.
            return handAt(side, label, p.x + i * (apart + 1e-6), p.y, closed[i] ?? false);
          });
          const shut = [...closed];
          const seen = hands.filter((hand) => hand !== null);
          if (random() < 0.5) seen.reverse();
          const got = match(seen, 1, (i) => {
            pointers[i].reset();
          });
          const before = [...holder];
          for (const i of [0, 1] as const) {
            const now = got[i] ? hands.indexOf(got[i].hand) : -1;
            const { pointer: out } = pointers[i].update(
              got[i]?.hand ?? null,
              { cx: 0.5, cy: 0.5, w: 1, h: 1 },
              frame / 25,
              got[i]?.sure,
            );
            holder[i] = out?.pressed ? (holder[i] ?? now) : null;
          }
          for (const i of [0, 1] as const) if (random() < 0.1) closed[i] = !closed[i];
          hands.forEach((hand, i) => {
            if (!hand) {
              inView[i] = 0;
              return;
            }
            const now = got.findIndex((g) => g?.hand === hand);
            // From its fourth frame in view: before, it may still be taken for the other hand.
            if ((inView[i] ?? 0) >= 3) {
              followed++;
              if (now !== pointer[i]) changed++;
              if ((holder[now] ?? i) !== i) inherited++;
              if (before.includes(i) && !holder.includes(i) && shut[i]) lost++;
            }
            if (now >= 0) pointer[i] = now;
            inView[i] = (inView[i] ?? 0) + 1;
          });
        }
      }
      expect(followed).toBeGreaterThan(5000);
      expect(changed / followed).toBeLessThanOrEqual(most);
      expect(lost / followed).toBeLessThanOrEqual(most);
      expect(inherited / followed).toBeLessThanOrEqual(most);
    },
  );
});
