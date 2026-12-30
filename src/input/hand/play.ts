import { createOneEuro } from './oneEuro';
import { createSwings, type HandPlace, type Swing } from './swings';
import { DOUBT, LET_DOWN, MISSED, READINGS, RESTED, SAME_FIST, SAME_WALK, SHOWN } from './times';
import type { GameSignPose } from './types';

/** What the hands ask of SimLab 3D now. The game gets only this: no camera, no joints. */
export interface HandPlay {
  /** The number of this reading: a later one's is greater, over a change of person and a start too. */
  n: number;
  /**
   * Whose hands these are: another number after each change of person, and each start. The counts and
   * ways below go on from the person before: what they rose by in between is nobody's command.
   */
  person: number;
  /** 1 forward, -1 back, 0 standing or turning on the spot. Backward motion never runs. */
  walk: -1 | 0 | 1;
  run: boolean;
  /** Turning, walking or on the spot: −`TURN` left, `TURN` right, 0 straight on; always at one rate. */
  turn: number;
  /** How far open hands have drawn the view since the start, right and down, in widths and heights of reach. */
  lookX: number;
  lookY: number;
  /** How much of `lookY` is taken back if the arm turns out to be on its way down to rest. */
  fall: number;
  /** Fists closed since the start: each is one press of "use". */
  uses: number;
  /** Cumulative use id for each hand, so the game can keep fist ownership separate. */
  usesByHand: readonly [number, number];
  /** Each hand whose fist is still current: no other sign since, and read as one within SAME_WALK. */
  closed: readonly boolean[];
  /**
   * For each hand the last fist id seen to open while it was current (`closed`), without a swing; one only
   * lost from sight has not opened.
   */
  opened: readonly [number, number];
  /**
   * The fist closed now (its number as in `usesByHand`) and how far its palm has moved since it
   * closed, right and down as the player sees it, in widths and heights of reach: what it drags goes
   * along. While the fist is not read for sure its place waits. Null: no fist is closed; it opened or
   * was let down below the picture; it has not been read for sure as a fist for longer than
   * `SAME_FIST`, or not been seen for longer than `MISSED` (the pointer has given it up); or another
   * hand is in its place. One that slips open for no longer than `SAME_FIST` comes back with its number. A
   * later fist of the other hand does not take over one still closed.
   */
  hold: { hand: 0 | 1; id: number; x: number; y: number } | null;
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
   * Null: cannot be told, a part of the hand is outside the picture at a side or the top. 'low': the
   * palm is below it (and not yet back well above the edge), an arm let down, which asks for nothing.
   * 'unsure': no sign for certain.
   */
  pose: GameSignPose | 'low' | 'unsure' | null;
  /**
   * A joint is below the picture though the palm is not: a raised finger there still walks, but an open
   * hand is on its way down to rest (its wrist leaves the picture first) and looks no further.
   */
  cut?: boolean;
  /** The same hand for the swings of a fist (`swings.ts`). */
  place?: HandPlace | null;
}

/** A raised index finger walks, a raised V steps back, an open hand looks, a fist uses. */
export type Sign = 'walk' | 'back' | 'look' | 'use';
type MoveSign = Extract<Sign, 'walk' | 'back'>;

const isMoveSign = (sign: Sign | 'low' | null): sign is MoveSign =>
  sign === 'walk' || sign === 'back';

/**
 * Sideways from where the sign was made, in widths of reach: past `out` it turns, back inside `in` it
 * goes straight on again. An arm drifts 0.1 widths without meaning to: a border at 0.07 turned it 57°.
 */
const STRAIGHT = { in: 0.1, out: 0.14 };
/**
 * Out there, the way the arm went, in degrees above the side as in the room: under `side` it turns on
 * the spot, over `slant` it walks and turns; in between, as it did (a compass of 8 points: 22.5°).
 */
const SLANT = { side: 15, slant: 30 };
/**
 * A hand turns at one rate, never more for an arm further out: × 1.6 rad/s in the game
 * (game/src/platform/handInput.ts), about 69° a second, a quarter turn in 1.3 s. Half the gamepad's
 * stick pushed all the way (2.6 rad/s): a hand cannot ease off before the aim, and the stop is told a
 * moment late (the picture's age, the filter).
 */
export const TURN = 0.75;
/** Straight up from there, in heights of reach: past `far` it runs, until `near`. */
const LEVEL = { far: 0.3, near: 0.2 };
/** The arm is at rest once it has stayed within this (heights of reach, up and down) for `RESTED`. */
const REST_BAND = 0.05;
const FILTER = { minCutoff: 1.5, beta: 20 };

/**
 * Only a whole fist uses: the pointer's grasp (`grasp.ts`) takes a raised finger seen from below for
 * a pinch, and would press E in the middle of a walk.
 */
export const SIGNS: Partial<Record<GameSignPose | 'low', Sign>> = {
  point: 'walk',
  two: 'back',
  open: 'look',
  grab: 'use',
};

/** 'down': the palm went below the picture, an arm let down: the player stands. */
type Pace = 'walk' | 'run' | 'down';
/** Where the hand is from where its movement sign was made: in the middle, beside, or up and aside. */
type Way = 'straight' | 'side' | 'slant';

interface Walk {
  sign: MoveSign;
  from: { x: number; y: number };
  reach: { w: number; h: number };
  t: number;
}

/** What the last pictures show ('low': a hand below the edge), since when, last when, in how many. */
interface Evidence {
  sign: Sign | 'low' | null;
  since: number;
  last: number;
  seen: number;
  reach: { w: number; h: number };
}

/**
 * One more picture: it shows `shown`, or for an unsure one the sign made before (`made`). An unsure
 * picture is no vote for that one while the hand is changing. But a fist is a press: it has to be shown
 * without a doubt in between.
 */
function weigh(
  before: Evidence,
  shown: Evidence['sign'],
  made: Sign | null,
  {
    t,
    reach,
    unsure,
    lost,
  }: { t: number; reach: Evidence['reach']; unsure: boolean; lost: boolean },
): Evidence {
  const { sign } = before;
  const changing = sign !== made && sign !== 'use';
  if (unsure && changing && !lost && t - before.last <= MISSED) return before;
  if (shown !== sign || lost) return { sign: shown, since: t, last: t, seen: 1, reach };
  return { ...before, last: t, seen: before.seen + 1 };
}

/** Exactly as long as a limit is neither longer nor shorter, whatever the last digit of a clock says. */
const HAIR = 1e-6;

/** Shown for long enough, and in enough pictures, to count. */
const isShown = (next: { since: number; seen: number }, t: number): boolean =>
  t - next.since >= SHOWN - HAIR && next.seen >= READINGS;

/**
 * Where the hand is from where its movement sign was made, `right` and `up` in widths and heights of
 * reach; near a border it stays the way it was.
 */
function wayOf(
  was: Way,
  right: number,
  up: number,
  reach: { w: number; h: number },
  aspect: number,
): Way {
  if (Math.abs(right) < STRAIGHT.in) return 'straight';
  if (was === 'straight' && Math.abs(right) <= STRAIGHT.out) return was;
  // As in the room: a box of reach is wider than high (mapping.ts).
  const slant = Math.atan2(Math.max(0, up) * reach.h, Math.abs(right) * reach.w * aspect);
  const deg = (slant * 180) / Math.PI;
  if (was === 'straight') return deg > (SLANT.side + SLANT.slant) / 2 ? 'slant' : 'side';
  return deg > SLANT.slant ? 'slant' : deg < SLANT.side ? 'side' : was;
}

/** A fist from its closing on: what `HandPlay.hold` is told from. */
interface Held {
  id: number;
  from: { x: number; y: number };
  reach: { w: number; h: number };
  x: number;
  y: number;
  /** When it closed, or closed again after a slip: the other hand's may be the earlier one. */
  since: number;
  /** When it was last read for sure as a fist; and last so not alone among doubts (`MISSED`). */
  read: number;
  borne: number;
}

interface HandRest {
  x: number;
  y: number;
  since: number;
}

interface HandState {
  sign: Sign | null;
  /** The reliable sign actually shown in this reading, not one kept through uncertainty. */
  observed: Sign | null;
  next: Evidence;
  /** The palm where the sign was made, and now. */
  from: { x: number; y: number };
  /** The reach box when the current movement sign began. */
  walkReach: { w: number; h: number };
  at: { x: number; y: number };
  /** Where an open hand has drawn the view to: a picture misread in between loses nothing of the way. */
  open: { x: number; y: number };
  /** Where the palm has stayed (`REST_BAND`), and since when. */
  rest: { y: number; since: number };
  /** When a picture last bore the sign out. */
  borne: number;
  /** Since when the hand has been unsure (null: not), its sign not shown for certain meanwhile. */
  doubt: number | null;
  /** The arm has come to rest since the walk was made: up, down and aside count from there. */
  settled: boolean;
  /** The arm has rested since it was last away: up and down of an open hand count. */
  steady: boolean;
  /** When it was last low, running, or held far below where its finger was raised. */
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
  way: Way;
}

/**
 * A sign made over a panel or a menu: it does nothing more until the hand shows another steady sign or
 * is truly away.
 */
interface Gate {
  sign: Sign;
  /** Its next fist is no press either: the hand has not been seen open since. */
  fist: boolean;
  /** Where a gated hand seen open since then has stayed, and since when. */
  rest: HandRest | null;
}

/** What was last told for certain of the fist in a slot, whoever's it is; kept when the hand leaves. */
interface LastFist {
  /** Since which picture it is none any more (-∞: there never was one, ∞: it is one). */
  over: number;
  /** The pictures that show a fist again, from the first one on, unless one after it told otherwise. */
  back: { since: number; seen: number } | null;
  /** Since when the hand has been unsure, no fist seen for certain meanwhile (null: not). */
  doubt: number | null;
  /** Another sign was made since `over`: it was not only lost, or misread for a picture or two. */
  opened: boolean;
  /** It has swung: lost from sight by its own swing, it comes back as the same fist. */
  swung: boolean;
}

/** All that is known of the hand in one slot. What `startAnew` does not carry over goes with the hand. */
interface Slot {
  state: HandState | null;
  filter: { x: ReturnType<typeof createOneEuro>; y: ReturnType<typeof createOneEuro> };
  swings: ReturnType<typeof createSwings>;
  /** Where its movement sign was made, and when it was last seen; kept when the hand leaves. */
  walk: Walk | null;
  /** Last confirmed sign, retained only long enough to gate a hand briefly out of view. */
  lastSign: Sign | null;
  gate: Gate | null;
  /** Since when it is absent; one missed reading does not make it a new hand. */
  awaySince: number | null;
  fist: LastFist;
  /** Its fist still closed, by its number (0: none, or it has swung). */
  closed: number;
  held: Held | null;
  /**
   * Since when, in how many pictures and when last it was read as a fist; begun anew over `SAME_WALK`
   * without one, and until it has been shown for long enough after any other picture. Null: never, or
   * another steady sign came after.
   */
  clenched: { since: number; seen: number; last: number } | null;
}

const newSlot = (): Slot => ({
  state: null,
  filter: { x: createOneEuro(FILTER), y: createOneEuro(FILTER) },
  swings: createSwings(),
  walk: null,
  lastSign: null,
  gate: null,
  awaySince: null,
  fist: { over: Number.NEGATIVE_INFINITY, back: null, doubt: null, opened: false, swung: false },
  closed: 0,
  held: null,
  clenched: null,
});

/** Back at `t` it is the same fist after a slip: no new press, whatever has become of the hand since. */
const isSame = ({ over, back, swung }: LastFist, t: number): boolean =>
  (back?.since ?? t) - over <= (swung ? SAME_WALK : SAME_FIST) + HAIR;

/** At `t` it is still told as closed: last read as a fist, once at least, within `SAME_WALK`. */
const isClosed = (
  clenched: Slot['clenched'],
  t: number,
): clenched is NonNullable<Slot['clenched']> => !!clenched && t - clenched.last <= SAME_WALK + HAIR;

const stillFist = (fist: LastFist): void => {
  fist.over = Number.POSITIVE_INFINITY;
  fist.back = null;
  fist.opened = false;
};

const noFist = (fist: LastFist, t: number): void => {
  fist.over = Math.min(fist.over, t);
  fist.back = null;
};

/** One number for every person and every start, and one for every reading, so that none comes twice. */
let people = 0;
let readings = 0;

/**
 * Hands and arms as a game pad for SimLab 3D. Both hands mean the same, so one hand is enough: an
 * index finger held up walks (user decision 18/12/2026: the arm up and aside walks and turns, to a
 * side turns on the spot, straight up runs, lowered it still walks), a V steps back (never runs), an
 * open hand draws the view along, a fist is the E key. Places count from where the sign was made, so nobody has to find a
 * middle; a palm let down below the picture stops.
 */
export function createHandPlay(): {
  /** `undefined`: the hand is missed for a moment only, and goes on as it was. */
  update(
    hands: readonly (PlayHand | null | undefined)[],
    reach: { w: number; h: number } | readonly [{ w: number; h: number }, { w: number; h: number }],
    tSeconds: number,
    /** The picture's width over its height: turns are told by the arm's way in the room. */
    aspect: number,
    /** A different person: both hands start afresh. */
    newPerson?: boolean,
    /** `TapFrame.first`: maybe another hand from this reading on (`startAnew`). */
    first?: readonly [boolean, boolean],
  ): HandPlay;
  signs(): readonly Sign[];
  /** The reliable, current sign for each hand slot, without borrowing the other hand's sign. */
  signsForHands(): readonly [Sign | null, Sign | null];
  /** Gate each hand with its current sign: its world is gone. `shown`: for the next, an open hand's fist is new. */
  requireNewWalk(shown?: boolean): void;
  /**
   * The game shows nothing of the hands now: what they have drawn is not given back. A pause in the
   * middle of an arm let down so leaves the view where it was: nobody can tell that from a look down.
   */
  settle(): void;
} {
  const slots: [Slot, Slot] = [newSlot(), newSlot()];
  const drawn = { x: 0, y: 0 };
  /** The last picture before `requireNewWalk`: a sign begun by then is gated too. */
  let hidden = Number.NEGATIVE_INFINITY;
  let uses = 0;
  const usesByHand: [number, number] = [0, 0];
  /** Each hand's last fist opened, by its number. */
  const opened: [number, number] = [0, 0];
  const swung: Record<Swing, number> = { push: 0, left: 0, right: 0, raise: 0 };
  let last = 0;
  let person = ++people;

  /**
   * Maybe another hand from this picture on: it neither finishes a sign the one before it began, nor
   * holds or opens what that one closed; a fist where one was a moment ago is no new press, and the
   * gate of a panel stops only the walk or the look it was shut for. More often it is the same hand
   * after a quick move, so a walk and a swing go on as after any miss (stopped here, walks broke off
   * 10-16 % more often and 12-15 % fewer swings were told: docs/HAND_SIGNS.md).
   */
  const startAnew = (i: 0 | 1, t: number): void => {
    const { state: s, gate, swings, walk, lastSign, awaySince, fist } = slots[i];
    slots[i] = {
      ...newSlot(),
      swings,
      walk,
      lastSign,
      awaySince,
      fist,
      state: s && {
        ...s,
        missed: true,
        next: { ...s.next, sign: null, since: t, last: t, seen: 0 },
      },
      gate: gate && gate.sign !== 'use' ? { sign: gate.sign, fist: false, rest: null } : null,
    };
  };

  /**
   * No picture for longer than `SAME_WALK`: nothing seen before it goes on. But nobody saw a fist open
   * meanwhile: that time does not count.
   */
  const afterStall = (i: 0 | 1, gap: number): void => {
    const { swings, fist, closed, clenched } = slots[i];
    fist.over += gap;
    if (fist.back) fist.back.since += gap;
    fist.doubt = null;
    if (clenched) {
      clenched.since += gap;
      clenched.last += gap;
    }
    slots[i] = { ...newSlot(), swings, closed, clenched, fist };
  };

  const one = (
    i: 0 | 1,
    hand: PlayHand,
    reach: { w: number; h: number },
    t: number,
    aspect: number,
  ): void => {
    const slot = slots[i];
    const { filter, fist } = slot;
    let s = slot.state;
    const anew = !s;
    if (!s || s.missed) {
      filter.x.reset();
      filter.y.reset();
    }
    const at = { x: filter.x.filter(hand.palm.x, t), y: filter.y.filter(hand.palm.y, t) };
    s ??= {
      sign: null,
      observed: null,
      next: { sign: null, since: t, last: t, seen: 0, reach },
      from: at,
      walkReach: reach,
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
      way: 'straight',
    };
    slot.state = s;
    // An open hand cut off at the bottom is being let down: it draws nothing more (below).
    const letDown = !!hand.cut && s.sign === 'look';
    // What an open hand did unseen does not swing the view.
    if (s.missed || s.sign !== 'look' || letDown) s.open = at;
    if (!s.missed) s.aside = Math.abs(at.x - s.at.x) > Math.abs(at.y - s.at.y);
    s.at = at;
    const lost = anew || (s.missed && t - s.seen > SHOWN);
    s.seen = t;
    const sunk = (at.y - s.rest.y) / reach.h;
    if (lost || Math.abs(sunk) > REST_BAND) s.rest = { y: at.y, since: t };
    const still = t - s.rest.since >= RESTED;
    // Once shown it is that fist, read now and then. Until then it is shown as one that presses is
    // (`weigh`), without a doubt in between: a few misread pictures make up no fist that then opens.
    const was = slot.clenched;
    const sure = !!was && isShown(was, was.last);
    if (hand.pose === 'grab') {
      slot.clenched =
        isClosed(was, t) && (sure || !lost)
          ? { ...was, seen: was.seen + 1, last: t }
          : { since: t, seen: 1, last: t };
    } else if (!sure) slot.clenched = null;

    // The arm let down to rest: the player stands at once, and the view an open hand drew on the way
    // goes back. Its sign ends a moment later: a hand held low may dip under the edge once.
    if (hand.pose === 'low') {
      s.observed = null;
      drawn.y -= s.fall;
      s.fall = 0;
      s.missed = false;
      s.steady = false;
      s.away = t;
      s.pace = 'down';
      s.next = weigh(s.next, 'low', s.sign, { t, reach, unsure: false, lost: false });
      noFist(fist, t);
      if (s.next.seen >= READINGS) {
        s.sign = null;
        fist.opened = true;
        slot.walk = null;
      }
      if (hand.place) slot.swings.read(hand.place, false);
      return;
    }
    // Its wrist below the picture, an open hand rests as a palm below it does, the sign kept: the view
    // it drew on the way down goes back, and the way up again draws nothing until the arm is still.
    if (letDown) {
      drawn.y -= s.fall;
      s.fall = 0;
      s.steady = false;
      s.away = t;
    }
    // An arm raised to run takes the fingertip out of the picture: the sign made before goes on.
    // One that cannot be told does too, but not for long, nor once it has been missed for too long.
    const unsure = hand.pose === 'unsure';
    const pose = hand.pose === 'unsure' ? null : hand.pose;
    s.observed = pose ? (SIGNS[pose] ?? null) : null;
    if (unsure) {
      s.doubt ??= t;
      if (t - s.doubt >= DOUBT || (s.missed && t - s.borne > MISSED)) s.sign = null;
    } else if (pose && SIGNS[pose] === s.sign) s.doubt = null;
    const shown = pose ? (SIGNS[pose] ?? null) : s.sign;
    s.next = weigh(s.next, shown, s.sign, { t, reach, unsure, lost });
    s.missed = false;
    // Cut off by the edge, or unsure for less than `DOUBT`, it tells nothing: a fist lost for no longer
    // than a slip, and not seen to open, is back as it was.
    const doubted = unsure && t - (fist.doubt ??= t) >= DOUBT;
    if (doubted) fist.opened = true;
    if (doubted || (pose && pose !== 'grab')) noFist(fist, t);
    else if (pose) {
      fist.doubt = null;
      fist.back = { since: fist.back?.since ?? t, seen: (fist.back?.seen ?? 0) + 1 };
      if (isShown(fist.back, t) && isSame(fist, t)) stillFist(fist);
    } else if (s.next.sign === s.sign && !fist.opened && isSame(fist, t)) stillFist(fist);
    const { gate } = slot;
    if (gate?.sign === 'look' && s.sign === 'look' && pose === 'open') {
      // Back from the button it pressed it draws no view: it looks again once it has come to rest.
      gate.fist = false;
      const kept = (gate.rest ??= { ...at, since: t });
      const way = Math.max(Math.abs(at.x - kept.x) / reach.w, Math.abs(at.y - kept.y) / reach.h);
      if (way > REST_BAND) gate.rest = { ...at, since: t };
      else if (t - kept.since >= RESTED) {
        slot.gate = null;
        s.open = at;
      }
    }
    if (shown !== s.sign && isShown(s.next, t)) {
      // Begun in the world before: as a sign made by then.
      const begun = s.next.since <= hidden;
      const gated = begun || slot.gate?.fist;
      if (begun) slot.gate = shown && { sign: shown, fist: true, rest: null };
      else if (shown !== slot.gate?.sign) slot.gate = null;
      if (shown !== 'use') {
        // Over a second after the last picture of the fist nobody knows what it did, and one misread
        // picture since then is no fist.
        const { clenched } = slot;
        const shut = isClosed(clenched, s.next.since) && isShown(clenched, clenched.last);
        if (slot.closed && shut) opened[i] = slot.closed;
        slot.closed = 0;
        fist.opened = true;
        fist.swung = false;
        slot.swings.forget();
      } else if (!gated && !isSame(fist, s.next.since)) {
        slot.closed = ++usesByHand[i];
        slot.held = { id: slot.closed, from: at, reach, x: 0, y: 0, since: t, read: t, borne: t };
        uses++;
        fist.swung = false;
        slot.swings.forget();
      } else if (slot.held) slot.held = { ...slot.held, since: t, read: t, borne: t };
      s.sign = shown;
      if (shown !== null && shown !== 'use') slot.clenched = null;
      s.doubt = null;
      s.way = 'straight';
      const made = slot.walk;
      const walk = isMoveSign(shown) && made?.sign === shown ? made : null;
      const same = !!walk && s.next.since - walk.t < SAME_WALK;
      s.from = same ? walk.from : at;
      s.walkReach = same ? walk.reach : s.next.reach;
      s.settled = same;
      if (isMoveSign(shown)) slot.walk = null;
      // A fist is a press made on the spot. An open hand shown for longer than a misread is a new start.
      else if (shown === 'look' && made)
        made.t = Math.min(made.t, s.next.since + MISSED - SAME_WALK);
      // A look that went on to another sign was meant.
      if (shown && shown !== 'look') s.fall = 0;
    } else if (slot.gate === null && s.sign === 'look' && shown === 'look' && !unsure) {
      // Not while it is unsure: a closing hand moves too, and the thing aimed at would be left before
      // the fist is read. Open again it catches up; a fist drops what waited.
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
    if (shown !== null && shown === s.sign && shown !== 'use' && isShown(s.next, t))
      slot.clenched = null;
    if (shown === s.sign) slot.lastSign = s.sign;
    if (pose === 'grab' && s.sign === 'use') stillFist(fist);
    const hold = slot.held;
    // Only a fist read for sure: cut off by the edge it may have opened there, and the palm moves as
    // the fingers open (what was set by dragging stays as it was).
    if (hold && pose === 'grab' && s.sign === 'use') {
      if (t - hold.read <= MISSED) hold.borne = t;
      hold.read = t;
      // The picture is not mirrored: a hand going to the person's right goes left in it.
      hold.x = (hold.from.x - at.x) / hold.reach.w;
      hold.y = (at.y - hold.from.y) / hold.reach.h;
    }
    // A fist is seen badly while it is quick: one closed a moment ago is one still, unless it shows
    // something else for certain. The first picture of it opening still ends the swing it lets go with.
    const opening = pose === 'open' && s.next.seen === 1;
    const isFist =
      slot.gate === null && (!pose || pose === 'grab' || opening) && t - fist.over < MISSED;
    const swing = hand.place ? slot.swings.read(hand.place, isFist) : null;
    if (swing) {
      swung[swing]++;
      slot.closed = 0;
      fist.swung = true;
    }

    // The sign is often made on the way up, often aside: the rest of that way is not yet a run or a turn.
    s.settled ||= still;
    s.steady ||= still && t - s.away >= RESTED;
    if (!s.settled) s.from = at;
    if (isMoveSign(s.sign) && shown === s.sign && s.settled)
      slot.walk = { sign: s.sign, from: s.from, reach: s.walkReach, t };
    // The picture is not mirrored: + is the person's right.
    const right = (s.from.x - at.x) / s.walkReach.w;
    const up = (s.from.y - at.y) / s.walkReach.h;
    s.way = wayOf(s.way, right, up, s.walkReach, aspect);
    const runs =
      s.sign === 'walk' && s.way === 'straight' && up > (s.pace === 'run' ? LEVEL.near : LEVEL.far);
    s.pace = runs ? 'run' : 'walk';
    // A hand that opens on its way home from there does not draw the view with the rest of the way.
    // One already open has not been there: it looks. One cut off by the edge may be open: not while it moves.
    const seen = pose !== null || still || !s.steady;
    const away = s.pace === 'run' || up < -LEVEL.far;
    if (isMoveSign(s.sign) && shown === s.sign && seen && away) {
      s.steady = false;
      s.away = t;
    }
  };

  return {
    update(hands, reach, t, aspect, newPerson, first) {
      const reaches: readonly [{ w: number; h: number }, { w: number; h: number }] = Array.isArray(
        reach,
      )
        ? (reach as readonly [{ w: number; h: number }, { w: number; h: number }])
        : [reach as { w: number; h: number }, reach as { w: number; h: number }];
      if (newPerson) {
        person = ++people;
        slots[0] = newSlot();
        slots[1] = newSlot();
      }
      for (const i of [0, 1] as const) {
        const hand = hands[i];
        if (t - last > SAME_WALK) afterStall(i, t - last);
        const before = slots[i].state;
        if (before && t - before.drew > LET_DOWN) before.fall = 0;
        if (first?.[i]) startAnew(i, t);
        const slot = slots[i];
        const s = slot.state;
        if (hand) {
          // A picture kept below for what comes next: nothing came for longer than a slip.
          if (slot.awaySince !== null && t - slot.awaySince > SAME_FIST + HAIR) {
            slot.fist.back = null;
          }
          slot.awaySince = hand.pose === 'low' ? (slot.awaySince ?? t) : null;
          one(i, hand, reaches[i], t, aspect);
        } else {
          slot.awaySince ??= t;
          const { fist } = slot;
          // One picture of a fist after an opened hand may be misread: what comes next tells.
          if (!fist.opened || fist.back?.seen !== 1) {
            // Lost before its third reading, it was that fist again all the same.
            if (fist.back && isSame(fist, t)) stillFist(fist);
            noFist(fist, t);
          }
          if (s) s.observed = null;
          if (hand === null) {
            // Gone as an open hand drew the view down: the arm let down too fast to be seen low. Not
            // when it left by the side.
            if (s && !s.aside) drawn.y -= s.fall;
            slot.state = null;
            slot.held = null;
            slot.swings.reset();
          } else if (s) {
            // Lost on its way down: an arm let down, not a walk that goes on.
            if (!s.missed && s.pace === 'down') slot.walk = null;
            s.missed = true;
          }
        }
        if (slot.held && slot.state?.sign === 'use' && t - slot.held.borne > SAME_FIST + HAIR)
          slot.held = null;
        if (slot.gate && slot.awaySince !== null && t - slot.awaySince > SAME_WALK) {
          slot.gate = null;
          slot.lastSign = null;
        }
        if (slot.state && t - slot.state.borne > MISSED) slot.state.sign = null;
      }
      last = t;
      // Not a hand on its way down while the other walks.
      const walker = slots.find(
        ({ state: s, gate }) => s && !gate && isMoveSign(s.sign) && s.pace !== 'down',
      )?.state;
      const way = walker?.way ?? 'straight';
      const right = walker ? walker.from.x - walker.at.x : 0;
      const [h0, h1] = slots.map((slot) => (slot.state?.sign === 'use' ? slot.held : null));
      const hand = h1 && !(h0 && h0.since <= h1.since) ? 1 : 0;
      const hold = hand ? h1 : h0;
      return {
        n: ++readings,
        person,
        walk: walker && way !== 'side' ? (walker.sign === 'back' ? -1 : 1) : 0,
        run: walker?.sign === 'walk' && walker.pace === 'run',
        turn: way === 'straight' ? 0 : right < 0 ? -TURN : TURN,
        lookX: drawn.x,
        lookY: drawn.y,
        fall: slots.reduce((sum, { state }) => sum + (state?.fall ?? 0), 0),
        uses,
        usesByHand: [...usesByHand],
        closed: slots.map(({ clenched }) => isClosed(clenched, t)),
        opened: [...opened],
        hold: hold ? { hand, id: hold.id, x: hold.x, y: hold.y } : null,
        throws: swung.push,
        jumps: swung.raise,
        items: swung.right - swung.left,
      };
    },
    requireNewWalk(shown = false) {
      hidden = last;
      for (const slot of slots) {
        const { state: s, awaySince } = slot;
        const away = awaySince !== null && last - awaySince > SAME_WALK;
        const sign = away ? null : (s?.sign ?? slot.lastSign ?? slot.gate?.sign);
        const open = s?.next.sign === 'look' && isShown(s.next, last);
        slot.gate = sign ? { sign, fist: !(shown && open), rest: null } : null;
        slot.walk = null;
        slot.held = null;
        if (s) {
          s.settled = false;
          s.way = 'straight';
          s.pace = 'walk';
        }
      }
    },
    signs: () =>
      slots.flatMap(({ state: s }) =>
        s?.sign && !(isMoveSign(s.sign) && s.pace === 'down') ? [s.sign] : [],
      ),
    signsForHands: () =>
      slots.map(({ state: s, gate }) =>
        !gate && s?.observed && s.sign === s.observed ? s.sign : null,
      ) as [Sign | null, Sign | null],
    settle() {
      for (const { state, swings } of slots) {
        if (state) state.fall = 0;
        swings.reset();
      }
    },
  };
}
