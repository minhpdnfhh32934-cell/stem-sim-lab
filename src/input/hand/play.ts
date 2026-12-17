import { createOneEuro } from './oneEuro';
import type { HandPose } from './types';

/** What the hands ask of SimLab 3D now. The game gets only this: no camera, no joints. */
export interface HandPlay {
  /** 1 forward, −1 back, 0 standing. */
  walk: -1 | 0 | 1;
  run: boolean;
  /** Turning while walking: −1 left … 1 right. */
  turn: number;
  /** How far open hands have drawn the view since the start, right and down, in widths and heights of reach. */
  lookX: number;
  lookY: number;
  /** Fists closed since the start: each is one press of "use". */
  uses: number;
}

/** A hand seen in this frame: its palm in the picture (0..1, not mirrored) and what it shows. */
export interface PlayHand {
  palm: { x: number; y: number };
  /** Null: cannot be told, a part of the hand is outside the picture. */
  pose: HandPose | null;
}

/** The sign a hand makes: a raised index finger walks, an open hand looks, a closing hand uses. */
export type Sign = 'walk' | 'look' | 'use';

/** A sign counts once it has been shown this long (s): a misread frame neither walks nor stops. */
const SHOWN = 0.12;
/** A fist that opens for less than this (s) is the same fist: what it holds is not put down. */
const SAME_FIST = 0.5;
/** Sideways from where the sign was made, in widths of reach: so far nothing, so far a full turn. */
const TURN = { none: 0.07, full: 0.4 };
/** Up and down from there, in heights of reach: past `far` it runs or steps back, until `near`. */
const LEVEL = { far: 0.3, near: 0.2 };
const FILTER = { minCutoff: 1.5, beta: 20 };

/**
 * Only a whole fist uses: the pointer's grasp (`grasp.ts`) takes a raised finger seen from below for
 * a pinch, and would press E in the middle of a walk.
 */
const SIGNS: Partial<Record<HandPose, Sign>> = { point: 'walk', open: 'look', grab: 'use' };

interface HandState {
  sign: Sign | null;
  /** Another sign than `sign`, and since when it has been seen. */
  next: { sign: Sign | null; since: number };
  /** The palm where the sign was made, and now. */
  from: { x: number; y: number };
  at: { x: number; y: number };
  level: -1 | 0 | 1;
  lastFist: number;
}

/**
 * Hands and arms as a game pad for SimLab 3D. Both hands mean the same, so one hand is enough: an
 * index finger held up walks (the arm moved sideways turns, raised runs, lowered steps back), an
 * open hand draws the view along, a fist is the E key. Places count from where the sign was made,
 * so nobody has to find a middle.
 */
export function createHandPlay(): {
  /** `undefined`: the hand is missed for a moment only, and goes on as it was. */
  update(
    hands: readonly (PlayHand | null | undefined)[],
    reach: { w: number; h: number },
    tSeconds: number,
  ): HandPlay;
  signs(): readonly Sign[];
} {
  const states: (HandState | null)[] = [null, null];
  const filters = states.map(() => ({ x: createOneEuro(FILTER), y: createOneEuro(FILTER) }));
  const drawn = { x: 0, y: 0 };
  const fists = states.map(() => Number.NEGATIVE_INFINITY);
  let uses = 0;

  const one = (i: number, hand: PlayHand, reach: { w: number; h: number }, t: number): void => {
    const filter = filters[i];
    if (!filter) return;
    let s = states[i];
    if (!s) {
      filter.x.reset();
      filter.y.reset();
    }
    const at = { x: filter.x.filter(hand.palm.x, t), y: filter.y.filter(hand.palm.y, t) };
    s ??= {
      sign: null,
      next: { sign: null, since: t },
      from: at,
      at,
      level: 0,
      lastFist: fists[i] ?? Number.NEGATIVE_INFINITY,
    };
    states[i] = s;
    const was = s.at;
    s.at = at;

    // An arm raised to run takes the fingertip out of the picture: the sign made before goes on.
    const shown = hand.pose ? (SIGNS[hand.pose] ?? null) : s.sign;
    if (shown !== s.next.sign) s.next = { sign: shown, since: t };
    if (shown !== s.sign && t - s.next.since >= SHOWN) {
      if (shown === 'use' && t - s.lastFist > SAME_FIST) uses++;
      s.sign = shown;
      s.from = at;
      s.level = 0;
    } else if (s.sign === 'look' && shown === 'look') {
      // The picture is not mirrored: a hand going to the person's right goes left in it.
      drawn.x -= (at.x - was.x) / reach.w;
      drawn.y += (at.y - was.y) / reach.h;
    }
    if (shown === 'use' && s.sign === 'use') s.lastFist = fists[i] = t;

    const up = (s.from.y - at.y) / reach.h;
    if (Math.abs(up) > LEVEL.far) s.level = up > 0 ? 1 : -1;
    else if (up * s.level < LEVEL.near) s.level = 0;
  };

  return {
    update(hands, reach, t) {
      states.forEach((_, i) => {
        const hand = hands[i];
        if (hand) one(i, hand, reach, t);
        else if (hand === null) states[i] = null;
      });
      const walker = states.find((s) => s?.sign === 'walk');
      const aside = walker ? (walker.from.x - walker.at.x) / reach.w : 0;
      const turn = Math.min(1, Math.max(0, Math.abs(aside) - TURN.none) / (TURN.full - TURN.none));
      return {
        walk: walker ? (walker.level < 0 ? -1 : 1) : 0,
        run: walker?.level === 1,
        turn: aside < 0 ? 0 - turn : turn,
        lookX: drawn.x,
        lookY: drawn.y,
        uses,
      };
    },
    signs: () => states.flatMap((s) => (s?.sign ? [s.sign] : [])),
  };
}
