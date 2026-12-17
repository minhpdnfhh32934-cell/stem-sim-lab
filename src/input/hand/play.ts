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
  /**
   * Null: cannot be told, a part of the hand is outside the picture. 'low': that part is below it,
   * an arm let down, which asks for nothing.
   */
  pose: HandPose | 'low' | null;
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
/** Slower than this up and down (heights of reach a second) the arm is at rest. */
const STILL = 0.4;
const FILTER = { minCutoff: 1.5, beta: 20 };

/**
 * Only a whole fist uses: the pointer's grasp (`grasp.ts`) takes a raised finger seen from below for
 * a pinch, and would press E in the middle of a walk.
 */
const SIGNS: Partial<Record<HandPose | 'low', Sign>> = { point: 'walk', open: 'look', grab: 'use' };

/** 'down': going down, to step back or to rest the arm: until it is still, the player stands. */
type Pace = 'walk' | 'run' | 'down' | 'back';
const WALK = { walk: 1, run: 1, down: 0, back: -1 } as const;

interface HandState {
  sign: Sign | null;
  /** Another sign than `sign`, and since when it has been seen. */
  next: { sign: Sign | null; since: number };
  /** The palm where the sign was made, and now. */
  from: { x: number; y: number };
  at: { x: number; y: number };
  t: number;
  /** The arm has come to rest since the sign was made: up and down count from there. */
  settled: boolean;
  /** How far the view has been drawn down in one go. */
  fall: number;
  /** Not seen in the last picture: it may come back elsewhere. */
  missed: boolean;
  pace: Pace;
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
    if (!s || s.missed) {
      filter.x.reset();
      filter.y.reset();
    }
    const at = { x: filter.x.filter(hand.palm.x, t), y: filter.y.filter(hand.palm.y, t) };
    s ??= {
      sign: null,
      next: { sign: null, since: t },
      from: at,
      at,
      t,
      settled: false,
      fall: 0,
      missed: false,
      pace: 'walk',
      lastFist: fists[i] ?? Number.NEGATIVE_INFINITY,
    };
    states[i] = s;
    // What an open hand did unseen does not swing the view.
    const was = s.missed ? at : s.at;
    const down = (at.y - was.y) / reach.h;
    const still = !s.missed && Math.abs(down) < STILL * (t - s.t);
    s.at = at;
    s.t = t;

    // An open hand let down to rest: the view goes back to where it was.
    if (hand.pose === 'low') {
      drawn.y -= s.fall;
      s.fall = 0;
    }
    // An arm raised to run takes the fingertip out of the picture: the sign made before goes on.
    const shown = hand.pose ? (SIGNS[hand.pose] ?? null) : s.sign;
    if (shown !== s.next.sign || s.missed) s.next = { sign: shown, since: t };
    s.missed = false;
    if (shown !== s.sign && t - s.next.since >= SHOWN) {
      if (shown === 'use' && s.next.since - s.lastFist > SAME_FIST) uses++;
      s.sign = shown;
      s.from = at;
      s.settled = false;
      s.fall = 0;
      s.pace = 'walk';
    } else if (s.sign === 'look' && shown === 'look') {
      // The picture is not mirrored: a hand going to the person's right goes left in it.
      drawn.x -= (at.x - was.x) / reach.w;
      drawn.y += down;
      s.fall = Math.max(0, s.fall + down);
    }
    if (shown === 'use' && s.sign === 'use') s.lastFist = fists[i] = t;

    // The sign is often made on the way up: the rest of that way is not yet a run.
    s.settled ||= still;
    if (!s.settled) s.from = { x: s.from.x, y: at.y };
    const up = (s.from.y - at.y) / reach.h;
    if (up > LEVEL.far) s.pace = 'run';
    else if (up < -LEVEL.far) s.pace = still || s.pace === 'back' ? 'back' : 'down';
    else if ((s.pace === 'run' ? up : -up) < LEVEL.near) s.pace = 'walk';
  };

  return {
    update(hands, reach, t) {
      states.forEach((s, i) => {
        const hand = hands[i];
        if (hand) one(i, hand, reach, t);
        else if (hand === null) states[i] = null;
        else if (s) {
          s.missed = true;
          if (s.pace === 'back') s.pace = 'down';
        }
      });
      const walker = states.find((s) => s?.sign === 'walk');
      const aside = walker ? (walker.from.x - walker.at.x) / reach.w : 0;
      const turn = Math.min(1, Math.max(0, Math.abs(aside) - TURN.none) / (TURN.full - TURN.none));
      return {
        walk: walker ? WALK[walker.pace] : 0,
        run: walker?.pace === 'run',
        turn: aside < 0 ? 0 - turn : turn,
        lookX: drawn.x,
        lookY: drawn.y,
        uses,
      };
    },
    signs: () =>
      states.flatMap((s) => (s?.sign && !(s.sign === 'walk' && s.pace === 'down') ? [s.sign] : [])),
  };
}
