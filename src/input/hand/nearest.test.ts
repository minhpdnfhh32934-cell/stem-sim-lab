import { describe, expect, it } from 'vitest';
import { createNearest } from './nearest';
import { makeOpenHand, makePoseFrame } from './testing';
import { HAND, POSE, type HandFrame, type PoseFrame } from './types';

/** An open hand with its wrist at (x, y), `scale` times the usual size (a palm 0.1 long). */
function handAt(x: number, y: number, scale = 1, handedness: 'Left' | 'Right' = 'Right') {
  const hand = makeOpenHand({ handedness });
  const wrist = hand.image[HAND.WRIST] ?? { x: 0, y: 0, z: 0 };
  const image = hand.image.map((p) => ({
    x: x + (p.x - wrist.x) * scale,
    y: y + (p.y - wrist.y) * scale,
    z: p.z,
  }));
  return { ...hand, image };
}

type At = readonly [number, number];

/** A person: shoulders `w` apart around x at the height y, their wrists where given. */
function personAt(x: number, y: number, w: number, wrists: { left: At; right: At }): PoseFrame {
  const at = ([px, py]: At) => ({ x: px, y: py, z: 0, visibility: 1 });
  return makePoseFrame({
    // Not mirrored: the person's left shoulder is on the right of the picture.
    [POSE.LEFT_SHOULDER]: at([x + w / 2, y]),
    [POSE.RIGHT_SHOULDER]: at([x - w / 2, y]),
    [POSE.LEFT_WRIST]: at(wrists.left),
    [POSE.RIGHT_WRIST]: at(wrists.right),
  });
}

const wristOf = (hand: HandFrame): At => {
  const p = hand.image[HAND.WRIST];
  return [p?.x ?? 0, p?.y ?? 0];
};

/** The player at a laptop: wide shoulders, the right hand up, the left one down. */
const playerHand = handAt(0.3, 0.5);
const player = personAt(0.5, 0.85, 0.4, { left: [0.75, 1.1], right: wristOf(playerHand) });
/** Someone sitting behind: narrower shoulders, a smaller hand raised at their own wrist. */
const otherHand = handAt(0.8, 0.3, 0.5);
const other = personAt(0.82, 0.5, 0.16, { left: [0.9, 0.6], right: wristOf(otherHand) });

describe('createNearest: whose pose', () => {
  it('reports once when a nearer person takes over, not while the first person is selected', () => {
    const near = createNearest(2);
    const at = (w: number) => personAt(0.2, 0.6, w, { left: [0.3, 0.5], right: [0.1, 0.5] });
    const first = at(0.4);
    const rival = at(0.56);
    near.person([first], 0, 1);
    expect(near.takePersonChanged()).toBe(false);
    near.person([rival, first], 0.1, 1);
    expect(near.takePersonChanged()).toBe(false);
    for (let t = 0.2; t < 1; t += 0.1) {
      near.person([rival, first], t, 1);
      expect(near.takePersonChanged()).toBe(false);
    }
    expect(near.person([rival, first], 1.101, 1)).toBe(rival);
    expect(near.takePersonChanged()).toBe(true);
    expect(near.takePersonChanged()).toBe(false);
  });

  it('chooses the person widest across the shoulders, whatever MediaPipe gives first', () => {
    const near = createNearest(2);
    expect(near.person([other, player], 0, 1)).toBe(player);
    expect(near.person([player, other], 0.1, 1)).toBe(player);
  });

  it('measures the shoulders in picture widths', () => {
    const near = createNearest(2);
    // 0.2 wide and 0.3 high on a 16:9 picture: 0.26 across, wider than 0.25.
    const tilted = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.4, y: 0.3, z: 0 },
      [POSE.RIGHT_SHOULDER]: { x: 0.2, y: 0.6, z: 0 },
    });
    const level = personAt(0.7, 0.5, 0.25, { left: [0.8, 0.6], right: [0.6, 0.6] });
    expect(near.person([level, tilted], 0, 16 / 9)).toBe(tilted);
    expect(createNearest(2).person([level, tilted], 0, 4)).toBe(level);
  });

  it('keeps the person chosen until another is clearly wider for a second', () => {
    const near = createNearest(2);
    const at = (w: number) => personAt(0.2, 0.6, w, { left: [0.3, 0.5], right: [0.1, 0.5] });
    near.person([player], 0, 1);
    // A little wider: never.
    for (let t = 0.1; t < 3; t += 0.1) expect(near.person([at(0.48), player], t, 1)).toBe(player);
    // Clearly wider, but for less than a second, then not.
    for (let t = 3; t < 3.85; t += 0.1) expect(near.person([at(0.56), player], t, 1)).toBe(player);
    expect(near.person([at(0.5), player], 3.9, 1)).toBe(player);
    for (let t = 4; t < 4.85; t += 0.1) expect(near.person([at(0.56), player], t, 1)).toBe(player);
    // For a whole second: they take over, and keep it.
    const rival = at(0.56);
    expect(near.person([rival, player], 5.05, 1)).toBe(rival);
    expect(near.person([at(0.56), player], 5.2, 1)?.image[POSE.LEFT_SHOULDER]?.x).toBeCloseTo(0.48);
  });

  it('does not give a new challenger the previous challenger’s elapsed time', () => {
    const near = createNearest(2);
    const at = (x: number, w: number) =>
      personAt(x, 0.6, w, { left: [x + 0.1, 0.5], right: [x - 0.1, 0.5] });
    const player = at(0.2, 0.4);
    const challengerB = at(0.8, 0.56);
    const challengerC = at(0.3, 0.6);
    near.person([player], 0, 1);

    for (let t = 0.1; t <= 0.8; t += 0.1) near.person([challengerB, player], t, 1);
    expect(near.person([challengerC, challengerB, player], 0.9, 1)).toBe(player);
    // C has only been clearer for 0.3 s, even though B was clear for 0.8 s.
    expect(near.person([challengerC, challengerB, player], 1.2, 1)).toBe(player);
    expect(near.person([challengerC, challengerB, player], 1.91, 1)).toBe(challengerC);
  });

  it('keeps challenger time only when that same body follows the last challenger', () => {
    const near = createNearest(2);
    const at = (x: number, w: number) =>
      personAt(x, 0.6, w, { left: [x + w / 2, 0.5], right: [x - w / 2, 0.5] });
    const player = at(0.2, 0.3);
    const challengerB = at(0.72, 0.4);
    const challengerC = at(0.6, 0.42);
    near.person([player], 0, 1);
    expect(near.person([player, challengerB], 0.4, 1)).toBe(player);
    expect(near.person([player, challengerB], 0.8, 1)).toBe(player);

    // B remains visible, and is the closer match to the previous B. C cannot inherit B's time.
    expect(near.person([player, challengerB, challengerC], 0.9, 1)).toBe(player);
    expect(near.person([player, challengerB, challengerC], 1.4, 1)).toBe(player);
    expect(near.person([player, challengerB, challengerC], 1.89, 1)).toBe(player);
    expect(near.person([player, challengerB, challengerC], 1.91, 1)).toBe(challengerC);
  });

  it('restarts challenger time after a reading with no challenger body', () => {
    const near = createNearest(2);
    const at = (x: number, w: number) =>
      personAt(x, 0.6, w, { left: [x + w / 2, 0.5], right: [x - w / 2, 0.5] });
    const player = at(0.2, 0.3);
    const challenger = at(0.72, 0.4);
    near.person([player], 0, 1);
    expect(near.person([player, challenger], 0.4, 1)).toBe(player);
    expect(near.person([player, challenger], 0.8, 1)).toBe(player);

    expect(near.person([], 1.2, 1)).toBeNull();
    expect(near.person([player, challenger], 1.6, 1)).toBe(player);
    expect(near.person([player, challenger], 2.59, 1)).toBe(player);
    expect(near.person([player, challenger], 2.61, 1)).toBe(challenger);
  });

  it('keeps the near person while the far one crosses behind them', () => {
    const near = createNearest(2);
    near.person([player], 0, 1);
    for (let i = 0; i <= 20; i++) {
      const x = 0.1 + 0.04 * i;
      const passer = personAt(x, 0.55, 0.24, { left: [x + 0.15, 0.7], right: [x - 0.15, 0.7] });
      expect(near.person([passer, player], 0.1 * (i + 1), 1)).toBe(player);
    }
    // MediaPipe misses the player once, with the other right behind: no one is chosen then.
    const behind = personAt(0.5, 0.8, 0.24, { left: [0.65, 0.9], right: [0.35, 0.9] });
    expect(near.person([behind], 2.2, 1)).toBeNull();
    expect(near.person([behind, player], 2.3, 1)).toBe(player);
  });

  it('chooses the far person a second after the near one has left', () => {
    const near = createNearest(2);
    near.person([player, other], 0, 1);
    expect(near.hands([otherHand], [], 0.05, 1)).toEqual([]);
    for (let t = 0.1; t < 1; t += 0.1) {
      expect(near.person([other], t, 1)).toBeNull();
      // Not the player's: their hand stays out while the player may only have been missed.
      expect(near.hands([otherHand], [], t + 0.05, 1)).toEqual([]);
    }
    expect(near.person([other], 1.05, 1)).toBe(other);
    expect(near.hands([otherHand], [], 1.1, 1)).toEqual([otherHand]);
  });
});

describe('createNearest: whose hands', () => {
  it("keeps the near person's hands and drops the one at the far person's wrist", () => {
    const near = createNearest(2);
    near.person([other, player], 0, 1);
    // Reaching toward the camera, 0.7 as large as the player's: the far person's wrist is right there.
    const raised = handAt(...wristOf(otherHand), 0.7);
    expect(near.hands([raised, playerHand], [], 0.02, 1)).toEqual([playerHand]);
    const leftHand = handAt(0.72, 0.55, 1, 'Left');
    expect(near.hands([otherHand, leftHand, playerHand], [playerHand], 0.05, 1)).toEqual([
      playerHand,
      leftHand,
    ]);
  });

  it("drops the far person's hand that comes close to the near person's hand", () => {
    const near = createNearest(2);
    near.person([other, player], 0, 1);
    const [x, y] = wristOf(playerHand);
    const reaching = handAt(x + 0.04, y - 0.03, 0.4);
    const reach = personAt(0.82, 0.5, 0.16, { left: [0.9, 0.6], right: wristOf(reaching) });
    near.person([reach, player], 0.1, 1);
    expect(near.hands([reaching, playerHand], [playerHand], 0.12, 1)).toEqual([playerHand]);
    // The player's hand missed in this frame: the far one does not take its place.
    expect(near.hands([reaching], [playerHand], 0.15, 1)).toEqual([]);
    // Their body unseen: by its size alone.
    const unseen = createNearest(2);
    unseen.person([player], 0, 1);
    expect(unseen.hands([reaching, playerHand], [playerHand], 0.05, 1)).toEqual([playerHand]);
    // Taken for the player's hand while that one was missed, it gives way as soon as it is back.
    expect(unseen.hands([reaching, playerHand], [reaching], 0.1, 1)).toEqual([playerHand]);
  });

  it('with no pose at all keeps the largest hands, not one under half as large', () => {
    const near = createNearest(2);
    const big = handAt(0.3, 0.6);
    const fair = handAt(0.7, 0.6, 0.6, 'Left');
    const small = handAt(0.5, 0.3, 0.4, 'Left');
    expect(near.hands([small, big], [], 0, 1)).toEqual([big]);
    expect(near.hands([small, fair, big], [], 0.1, 1)).toEqual([big, fair]);
    expect(createNearest(1).hands([small, fair, big], [], 0, 1)).toEqual([big]);
    // A small hand alone right after the large one was lost: while that one may still be there.
    expect(near.hands([small], [big], 0.2, 1)).toEqual([]);
    expect(near.hands([small], [], 0.5, 1)).toEqual([]);
    expect(near.hands([small], [], 0.6, 1)).toEqual([small]);
  });

  it('keeps a hand that goes on though its reading shrinks for a frame', () => {
    const near = createNearest(2);
    const shrunk = handAt(0.31, 0.5, 0.45);
    expect(near.hands([shrunk], [playerHand], 0, 1)).toEqual([shrunk]);
    // Not next to a hand twice its size: someone nearer's, or the player's own reaching forward.
    expect(near.hands([shrunk, handAt(0.7, 0.5, 1, 'Left')], [playerHand], 0.1, 1)).toHaveLength(1);
  });

  it('keeps the hands that go on first, then the largest, at most as many as asked', () => {
    const one = createNearest(1);
    const right = handAt(0.3, 0.6, 0.8);
    const left = handAt(0.7, 0.6, 1, 'Left');
    expect(one.hands([right, left], [right], 0, 1)).toEqual([right]);
    expect(one.hands([right, left], [], 0.1, 1)).toEqual([left]);
    const two = createNearest(2);
    expect(two.hands([left, right], [right], 0, 1)).toEqual([right, left]);
  });

  it('keeps a quick hand of the player away from its wrist, read four frames before', () => {
    const near = createNearest(2);
    let before: HandFrame[] = [];
    for (let i = 0; i < 60; i++) {
      const t = i / 30;
      // Across the picture and back in two seconds, faster than the pose follows it.
      const x = 0.2 + 0.6 * Math.abs(Math.sin((Math.PI * i) / 60));
      const mine = handAt(x, 0.5 + 0.1 * Math.sin(i / 3));
      if (i % 4 === 0) {
        const read = personAt(0.5, 0.85, 0.4, { left: [0.75, 1.1], right: wristOf(mine) });
        near.person([other, read], t, 1);
      }
      const found = i % 7 === 3 ? [otherHand] : [otherHand, mine];
      const hands = near.hands(found, before, t + 0.001, 1);
      // Missed now and then, the player's hand is not replaced by the other one.
      expect(hands).toEqual(found.includes(mine) ? [mine] : []);
      before = hands;
    }
  });

  it('a pose reading older than a second says nothing of whose hand it is', () => {
    const near = createNearest(2);
    near.person([player, other], 0, 1);
    const raised = handAt(...wristOf(otherHand), 0.7);
    expect(near.hands([raised], [], 0.5, 1)).toEqual([]);
    expect(near.hands([raised], [], 1.5, 1)).toEqual([raised]);
  });

  it('keeps the hands of a player alone who steps between two pose readings', () => {
    for (const hz of [10, 20, 30]) {
      const near = createNearest(2);
      let before: HandFrame[] = [];
      for (let i = 0; i < 3 * hz; i++) {
        const t = i / hz;
        // A step of 0.6 shoulder widths at one second: each shoulder moves more than FOLLOW.
        const x = t < 1 ? 0.5 : 0.65;
        const mine = handAt(x - 0.2, 0.5);
        const body = personAt(x, 0.85, 0.25, { left: [x + 0.25, 1.1], right: wristOf(mine) });
        // The pose every fourth frame, as in the lessons and the game.
        if (i % 4 === 0) near.person([body], t, 1);
        const hands = near.hands([mine], before, t + 0.001, 1);
        expect(hands, `${hz} Hz, t = ${t.toFixed(2)}`).toEqual([mine]);
        before = hands;
      }
      // Found again by the time they could have left.
      expect(
        near.person([personAt(0.65, 0.85, 0.25, { left: [0.9, 1.1], right: [0.45, 0.5] })], 3, 1),
      ).not.toBeNull();
    }
  });

  it("keeps the near person's hand next to someone else's while it cannot be matched", () => {
    const near = createNearest(2);
    const beside = personAt(0.95, 0.85, 0.36, { left: [1.05, 1.1], right: [0.78, 0.62] });
    near.person([player, beside], 0, 1);
    // The player bends toward the other one: each shoulder moves more than FOLLOW.
    const [x, y] = [0.6, 0.6];
    const mine = handAt(x, y);
    const bent = personAt(0.75, 0.9, 0.4, { left: [1, 1.1], right: [x, y] });
    const theirs = handAt(0.78, 0.62, 0.9, 'Left');
    expect(near.person([beside, bent], 0.2, 1)).toBeNull();
    expect(near.hands([mine, theirs], [playerHand], 0.25, 1)).toEqual([mine]);
  });

  it("keeps the player's quick hand passing over the wrists of someone sitting behind", () => {
    for (const hz of [10, 30]) {
      const near = createNearest(2);
      const behind = personAt(0.52, 0.55, 0.16, { left: [0.6, 0.72], right: [0.45, 0.72] });
      let before: HandFrame[] = [];
      for (let i = 0; i < hz; i++) {
        const t = i / hz;
        // Across the picture in a second, the arm sideways: the game turns.
        const mine = handAt(0.2 + (0.6 * i) / hz, 0.7);
        if (i % 4 === 0) {
          const read = personAt(0.5, 0.9, 0.4, { left: [0.75, 1.1], right: wristOf(mine) });
          near.person([behind, read], t, 1);
        }
        const hands = near.hands([mine], before, t + 0.001, 1);
        expect(hands, `${hz} Hz, t = ${t.toFixed(2)}`).toEqual([mine]);
        before = hands;
      }
    }
  });

  it("gives back the place of the player's hand taken by someone's while it was missed", () => {
    const right = handAt(0.3, 0.5);
    const left = handAt(0.7, 0.5, 1, 'Left');
    // Someone whose body is not seen, their hand next to the player's right one.
    const stranger = handAt(0.41, 0.5, 0.6);
    const two = createNearest(2);
    const taken = two.hands([stranger, left], [right, left], 0, 1);
    expect(taken).toEqual([stranger, left]);
    expect(two.hands([right, left, stranger], taken, 0.03, 1)).toEqual([right, left]);
    // The recording page, one hand.
    const one = createNearest(1);
    expect(one.hands([stranger], [right], 0, 1)).toEqual([stranger]);
    expect(one.hands([right, stranger], [stranger], 0.03, 1)).toEqual([right]);
  });

  it('does not take the player leaning in for someone else', () => {
    const near = createNearest(2);
    near.person([player], 0, 1);
    const [x, y] = wristOf(playerHand);
    const leaning = personAt(0.5, 0.85, 0.56, { left: [0.85, 1.1], right: [x, y] });
    expect(near.person([leaning], 0.1, 1)).toBeNull();
    expect(near.hands([playerHand], [playerHand], 0.12, 1)).toEqual([playerHand]);
    expect(near.person([leaning], 1.05, 1)).toBe(leaning);
  });
});
