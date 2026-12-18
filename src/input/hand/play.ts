import { createOneEuro } from './oneEuro';
import { createSwings, type HandPlace, type Swing } from './swings';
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
  /** How much of `lookY` is taken back if the arm turns out to be on its way down to rest. */
  fall: number;
  /** Fists closed since the start: each is one press of "use". */
  uses: number;
  /**
   * For each hand the last fist (its number in `uses`) seen to open without a swing; one only lost from
   * sight has not opened.
   */
  opened: readonly number[];
  /** Swings of a fist since the start: forward (a throw), quickly up (a jump). */
  throws: number;
  jumps: number;
  /** Sideways swings of a fist: to the right less to the left, one hotbar slot each. */
  items: number;
}

/** A hand seen in this frame: its palm in the picture (0..1, not mirrored) and what it shows. */
export interface PlayHand {
  palm: { x: number; y: number };
  /**
   * Null: cannot be told, a part of the hand is outside the picture. 'low': that part is below it,
   * an arm let down, which asks for nothing. 'unsure': whole in the picture, but no sign for certain.
   */
  pose: HandPose | 'low' | 'unsure' | null;
  /** The same hand for the swings of a fist (`swings.ts`). */
  place?: HandPlace | null;
}

/** The sign a hand makes: a raised index finger walks, an open hand looks, a closing hand uses. */
export type Sign = 'walk' | 'look' | 'use';

/** A sign counts once it has been shown this long (s): a misread frame neither walks nor stops. */
const SHOWN = 0.12;
/** In that time it was read this often at least: at 10 pictures a second two bad ones last as long. */
const READINGS = 3;
/** A fist that opens for less than this (s) is the same fist: what it holds is not put down. */
const SAME_FIST = 0.5;
/** A walk lost for less than this (s), by a hand not seen or misread, goes on from where it was made. */
const SAME_WALK = 1;
/** Sideways from where the sign was made, in widths of reach: so far nothing, so far a full turn. */
const TURN = { none: 0.07, full: 0.4 };
/** Up and down from there, in heights of reach: past `far` it runs or steps back, until `near`. */
const LEVEL = { far: 0.3, near: 0.2 };
/** The arm is at rest once it has stayed within `band` (heights of reach, up and down) for `time` (s). */
const REST = { band: 0.05, time: 0.25 };
/** A sign no picture has shown for this long (s) is over, whatever was seen meanwhile. */
const HOLD = 0.35;
/** Unsure for this long (s), a hand has lost its sign: a held fist seen badly takes half a second. */
const DOUBT = 1;
/** An arm let down is below the picture within this (s) of its open hand last drawing the view. */
const LET_DOWN = 1.2;
const FILTER = { minCutoff: 1.5, beta: 20 };

/**
 * Only a whole fist uses: the pointer's grasp (`grasp.ts`) takes a raised finger seen from below for
 * a pinch, and would press E in the middle of a walk.
 */
export const SIGNS: Partial<Record<HandPose | 'low', Sign>> = {
  point: 'walk',
  open: 'look',
  grab: 'use',
};

/** 'down': going down, to step back or to rest the arm: until it is still, the player stands. */
type Pace = 'walk' | 'run' | 'down' | 'back';
const WALK = { walk: 1, run: 1, down: 0, back: -1 } as const;

interface Walk {
  from: { x: number; y: number };
  t: number;
}

interface HandState {
  sign: Sign | null;
  /** What the last pictures show ('low': a hand below the edge), since when, and in how many. */
  next: { sign: Sign | 'low' | null; since: number; seen: number };
  /** The palm where the sign was made, and now. */
  from: { x: number; y: number };
  at: { x: number; y: number };
  /** Where an open hand has drawn the view to: a picture misread in between loses nothing of the way. */
  open: { x: number; y: number };
  /** Where the palm has stayed (`REST`), and since when. */
  rest: { y: number; since: number };
  /** When a picture last bore the sign out. */
  borne: number;
  /** Since when the hand has been unsure (null: not), its sign not shown for certain meanwhile. */
  doubt: number | null;
  /** The arm has come to rest since the walk was made: up and down count from there. */
  settled: boolean;
  /** The arm has rested since it was last away: up and down of an open hand count. */
  steady: boolean;
  /** When it was last low, or so far up or down that its finger ran or stepped back. */
  away: number;
  /** It was going more to a side than up or down when last seen. */
  aside: boolean;
  /** How far the view has been drawn down since the arm last rested, and when an open hand last drew. */
  fall: number;
  drew: number;
  /** When it was last seen; missed: not in the last picture, and it may come back elsewhere. */
  seen: number;
  missed: boolean;
  pace: Pace;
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
  /**
   * The game shows nothing of the hands now: what they have drawn is not given back. A pause in the
   * middle of an arm let down so leaves the view where it was: nobody can tell that from a look down.
   */
  settle(): void;
} {
  const states: (HandState | null)[] = [null, null];
  const filters = states.map(() => ({ x: createOneEuro(FILTER), y: createOneEuro(FILTER) }));
  const drawn = { x: 0, y: 0 };
  /** When each hand was last a fist; kept when the hand leaves. */
  const fists: [number, number] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  /** Where each hand's walk was made, and when it was last seen; kept when the hand leaves. */
  const walks: [Walk | null, Walk | null] = [null, null];
  let uses = 0;
  /** Each hand's fist still closed, by its number (0: none, or it has swung), and the last one opened. */
  const closed: [number, number] = [0, 0];
  const opened: [number, number] = [0, 0];
  /** Hands whose fist has swung: lost from sight by its own swing, it comes back as the same fist. */
  const hasSwung: [boolean, boolean] = [false, false];
  const swings = [createSwings(), createSwings()] as const;
  const swung: Record<Swing, number> = { push: 0, left: 0, right: 0, raise: 0 };
  let last = 0;

  const one = (i: 0 | 1, hand: PlayHand, reach: { w: number; h: number }, t: number): void => {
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
      next: { sign: null, since: t, seen: 0 },
      from: at,
      at,
      open: at,
      rest: { y: at.y, since: t },
      borne: t,
      doubt: null,
      settled: false,
      steady: false,
      away: t,
      aside: false,
      fall: 0,
      drew: t,
      seen: t,
      missed: false,
      pace: 'walk',
    };
    states[i] = s;
    // What an open hand did unseen does not swing the view.
    if (s.missed || s.sign !== 'look') s.open = at;
    if (!s.missed) s.aside = Math.abs(at.x - s.at.x) > Math.abs(at.y - s.at.y);
    s.at = at;
    const lost = s.missed && t - s.seen > SHOWN;
    s.seen = t;
    const sunk = (at.y - s.rest.y) / reach.h;
    if (lost || Math.abs(sunk) > REST.band) {
      // Only a fall ends a step back: a hand held low for long sinks a little too.
      if (sunk > 0 && s.pace === 'back' && t - s.rest.since < REST.time) s.pace = 'down';
      s.rest = { y: at.y, since: t };
    }
    const still = t - s.rest.since >= REST.time;

    // The arm let down to rest: the player stands, and the view an open hand drew on the way goes
    // back. Its sign ends a moment later: a hand held low may dip under the edge once.
    if (hand.pose === 'low') {
      drawn.y -= s.fall;
      s.fall = 0;
      s.missed = false;
      s.steady = false;
      s.away = t;
      s.pace = 'down';
      if (s.next.sign !== 'low') s.next = { sign: 'low', since: t, seen: 0 };
      if (++s.next.seen >= READINGS) {
        s.sign = null;
        walks[i] = null;
      }
      if (hand.place) swings[i].read(hand.place, false);
      return;
    }
    // An arm raised to run takes the fingertip out of the picture: the sign made before goes on.
    // One that cannot be told does too, but not for long, nor once it has been missed for too long.
    const pose = hand.pose === 'unsure' ? null : hand.pose;
    if (hand.pose === 'unsure') {
      s.doubt ??= t;
      if (t - s.doubt >= DOUBT || (s.missed && t - s.borne > HOLD)) s.sign = null;
    } else if (pose && SIGNS[pose] === s.sign) s.doubt = null;
    const shown = pose ? (SIGNS[pose] ?? null) : s.sign;
    if (shown !== s.next.sign || lost) s.next = { sign: shown, since: t, seen: 0 };
    s.next.seen++;
    s.missed = false;
    if (shown !== s.sign && t - s.next.since >= SHOWN && s.next.seen >= READINGS) {
      if (shown !== 'use') {
        // Opened within a second of the last picture of the fist: later, nobody knows what it did.
        if (closed[i] && s.next.since - fists[i] < SAME_WALK) opened[i] = closed[i];
        closed[i] = 0;
        hasSwung[i] = false;
        swings[i].forget();
      } else if (s.next.since - fists[i] > (hasSwung[i] ? SAME_WALK : SAME_FIST)) {
        closed[i] = ++uses;
        hasSwung[i] = false;
        swings[i].forget();
      }
      s.sign = shown;
      s.doubt = null;
      const walk = shown === 'walk' ? walks[i] : null;
      const same = !!walk && s.next.since - walk.t < SAME_WALK;
      s.from = same ? walk.from : at;
      s.settled = same;
      const kept = walks[i];
      if (shown === 'walk') walks[i] = null;
      // A fist is a press made on the spot. An open hand shown for longer than a misread is a new start.
      else if (shown === 'look' && kept) kept.t = Math.min(kept.t, s.next.since + HOLD - SAME_WALK);
      // A look that went on to another sign was meant.
      if (shown && shown !== 'look') s.fall = 0;
      s.pace = 'walk';
    } else if (s.sign === 'look' && shown === 'look') {
      // The picture is not mirrored: a hand going to the person's right goes left in it.
      drawn.x -= (at.x - s.open.x) / reach.w;
      const down = (at.y - s.open.y) / reach.h;
      s.open = at;
      // The rest of the way up to where it opened does not count.
      if (s.steady) {
        drawn.y += down;
        s.fall = Math.max(0, s.fall + down);
      }
      s.drew = t;
    }
    // What was drawn before the arm last stood still stays.
    if (still) s.fall = Math.min(s.fall, Math.max(0, sunk));
    if (shown === s.sign) s.borne = t;
    if (shown === 'use' && s.sign === 'use') fists[i] = t;
    // A fist is seen badly while it is quick: one closed a moment ago is one still, unless it shows
    // something else for certain. The first picture of it opening still ends the swing it lets go with.
    const opening = pose === 'open' && s.next.seen === 1;
    const fist = (!pose || pose === 'grab' || opening) && t - fists[i] < SAME_FIST;
    const swing = hand.place ? swings[i].read(hand.place, fist) : null;
    if (swing) {
      swung[swing]++;
      closed[i] = 0;
      hasSwung[i] = true;
    }

    // The sign is often made on the way up: the rest of that way is not yet a run.
    s.settled ||= still;
    s.steady ||= still && t - s.away >= REST.time;
    if (!s.settled) s.from = { x: s.from.x, y: at.y };
    if (shown === 'walk' && s.sign === 'walk' && s.settled) walks[i] = { from: s.from, t };
    const up = (s.from.y - at.y) / reach.h;
    if (up > LEVEL.far) s.pace = 'run';
    else if (up < -LEVEL.far) s.pace = still || s.pace === 'back' ? 'back' : 'down';
    else if ((s.pace === 'run' ? up : -up) < LEVEL.near) s.pace = 'walk';
    // A hand that opens on its way home from there does not draw the view with the rest of the way.
    // One already open has not been there: it looks. One cut off by the edge may be open: not while it moves.
    const seen = pose !== null || still || !s.steady;
    if (shown === 'walk' && seen && s.sign === 'walk' && s.pace !== 'walk') {
      s.steady = false;
      s.away = t;
    }
  };

  return {
    update(hands, reach, t) {
      // No picture for so long: nothing seen before it counts, but a fist still closed is the same one.
      if (t - last > SAME_WALK) {
        for (const i of [0, 1] as const) if (states[i]?.sign === 'use') fists[i] = t;
        states.fill(null);
      }
      last = t;
      ([0, 1] as const).forEach((i) => {
        const s = states[i];
        const hand = hands[i];
        if (s && t - s.drew > LET_DOWN) s.fall = 0;
        if (hand) one(i, hand, reach, t);
        else if (hand === null) {
          // Gone as an open hand drew the view down: the arm let down too fast to be seen low. Not
          // when it left by the side.
          if (s && !s.aside) drawn.y -= s.fall;
          states[i] = null;
          swings[i].reset();
        } else if (s) {
          // Lost on its way down: an arm let down, not a walk that goes on.
          if (!s.missed && s.pace === 'down') walks[i] = null;
          s.missed = true;
          if (s.pace === 'back' && t - s.seen > SHOWN) s.pace = 'down';
        }
      });
      for (const s of states) if (s && t - s.borne > HOLD) s.sign = null;
      // Not a hand on its way down while the other walks.
      const walker = states.find((s) => s?.sign === 'walk' && s.pace !== 'down');
      const aside = walker ? (walker.from.x - walker.at.x) / reach.w : 0;
      const turn = Math.min(1, Math.max(0, Math.abs(aside) - TURN.none) / (TURN.full - TURN.none));
      return {
        walk: walker ? WALK[walker.pace] : 0,
        run: walker?.pace === 'run',
        turn: aside < 0 ? 0 - turn : turn,
        lookX: drawn.x,
        lookY: drawn.y,
        fall: states.reduce((sum, s) => sum + (s?.fall ?? 0), 0),
        uses,
        opened: [...opened],
        throws: swung.push,
        jumps: swung.raise,
        items: swung.right - swung.left,
      };
    },
    signs: () =>
      states.flatMap((s) => (s?.sign && !(s.sign === 'walk' && s.pace === 'down') ? [s.sign] : [])),
    settle() {
      for (const s of states) if (s) s.fall = 0;
      for (const s of swings) s.reset();
    },
  };
}
