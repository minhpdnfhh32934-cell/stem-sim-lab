import { create } from 'zustand';
import { createVirtualPointers } from '@/app/sim/virtualPointer';
import { handControl } from '@/input/hand/handControl';
import { createHandPlay, SIGNS, type HandPlay, type PlayHand, type Sign } from '@/input/hand/play';
import { palmOf } from '@/input/hand/pointer';
import { signOf } from '@/input/hand/signs';
import { placeOf } from '@/input/hand/swings';
import type { TapFrame } from '@/input/hand/types';
import { useHandStore } from '@/input/hand/handStore';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';
import { useGameStore } from './gameStore';
import { createHandPractice, PRACTICE_START, type PracticeView } from './handPractice';

/**
 * Hand control of SimLab 3D (user decision 17/12/2026): SimLab reads the camera and gives the
 * game's frame only what the hands ask for (`HandPlay`), never a picture or a joint. The game's side:
 * game/src/platform/handInput.ts.
 */
export interface GameHand {
  /** From a button press in the game. */
  start: () => void;
  stop: () => void;
  /** The camera is on, or coming on. */
  on(): boolean;
  /**
   * What the hands ask for now; null while the camera is off. `shows`: where the game is, and only in
   * its world it heeds the hands.
   */
  play(shows?: 'world' | 'panel' | 'menu'): GameHandPlay | null;
}

/** What the game gets: the commands, and while a panel is shown, a pointer of one hand. */
export interface GameHandPlay extends HandPlay {
  /**
   * The readings of the last second in order, the last one last: the game goes through those that came
   * since its last frame one by one, so what they ask for is the same however they fall into frames.
   */
  readings?: readonly HandPlay[];
  /**
   * The reading the game counts from: what the hands did up to it was another person's, or done before
   * a panel or a menu was opened or closed. Which readings are still new is told by their numbers and
   * this one alone.
   */
  from: HandPlay;
  /**
   * Over a panel only: where the hand points on the game's view (0..1 from its top-left corner, as in
   * a mirror) and whether it is closed (a fist, a pinch, a hand closed as around a cup: `grasp.ts`).
   */
  cursor: { x: number; y: number; pressed: boolean; revision: number } | null;
  /** `cursor.revision` also while there is no cursor: only a hand that takes the pointer changes it. */
  pointer: number;
}

interface Signs {
  signs: readonly Sign[];
  walk: HandPlay['walk'];
  run: boolean;
  /** Turning, walking or on the spot. */
  turn: boolean;
  /** Why no sign is made: a hand let down below the picture, or one seen but not read for a while. */
  idle: 'low' | 'unclear' | null;
  /** A panel of the game is open: its buttons are where the camera's panel is. */
  panel: boolean;
  /** The practice before playing (`handPractice.ts`): null when none runs; its step null once passed. */
  practice: PracticeView | null;
  /** It has run to its end, or been skipped, since SimLab opened (memory only): later only when asked. */
  practised: boolean;
}
/** The last picture read is this old (ms): the worker hangs, and the player must not walk on for ever. */
const STALE = 1000;
/** A hand let down is soon lost from the picture: why the player stopped is said this long (s). */
const LOW_SAID = 3;
/** A hand seen but read as no sign for this long (s) is said to be unclear. */
const UNCLEAR = 1;
/** A palm let down below the picture stays so until it is back above this: no stutter at the edge. */
const RAISED = 0.97;
const NO_SIGNS: Omit<Signs, 'practised'> = {
  signs: [],
  walk: 0,
  run: false,
  turn: false,
  idle: null,
  panel: false,
  practice: null,
};

/** What the panel over the game says the hands are doing. */
export const useGameHandStore = create<Signs>()(() => ({ ...NO_SIGNS, practised: false }));

const pointers = createVirtualPointers();
let reader: ReturnType<typeof createHandPlay> | null = null;
let now: HandPlay | null = null;
/** The readings up to `now` that are not `STALE`, each with when its picture was taken. */
let recent: { readonly at: number; readonly play: HandPlay }[] = [];
/** `GameHandPlay.from`: null only while `now` is. */
let from: HandPlay | null = null;
/** When the picture behind `now` was taken. */
let takenAt = 0;
let untap: (() => void) | null = null;
/** When a hand was last let down below the picture, and since when every hand seen is unclear. */
let lowAt = Number.NEGATIVE_INFINITY;
let unclearSince: number | null = null;
/** Each hand let down below the picture, until raised above `RAISED`. */
const lowered = [false, false];
/** The hand the panels' pointer follows; null: none seen. */
let cursorHand: 0 | 1 | null = null;
/** That hand has been seen open since it became the pointer: only then may it press. */
let cursorOpen = false;
/** It became the pointer in the last reading: the game gets none, and lets go of any press. */
let cursorNew = false;
/** Changes whenever a new hand or person takes the panel pointer, even between game frames. */
let cursorRevision = 0;
/** Another hand takes the pointer only when this much larger in the picture (nearer): no flip-flop. */
const NEARER = 1.3;
/** Where the game was last shown; a return from a panel or menu needs a new walk sign. */
let lastShows: 'world' | 'panel' | 'menu' | null = null;
let practice: ReturnType<typeof createHandPractice> | null = null;

function stop(): void {
  untap?.();
  untap = null;
  reader = null;
  practice = null;
  now = null;
  recent = [];
  from = null;
  lowAt = Number.NEGATIVE_INFINITY;
  unclearSince = null;
  lowered.fill(false);
  cursorHand = null;
  cursorNew = false;
  lastShows = null;
  useGameHandStore.setState(NO_SIGNS);
  handControl().stop();
}

function read(play: ReturnType<typeof createHandPlay>, frame: TapFrame): void {
  const t = frame.sentAt / 1000;
  if (frame.newPerson) lowered.fill(false);
  practice?.reset(frame.newPerson ? [true, true] : (frame.first ?? [false, false]));
  const hands = pointers.map((pointer, i): PlayHand | null | undefined => {
    if (!pointer.getState().source) {
      lowered[i] = false;
      return null;
    }
    const hand = frame.tracked[i]?.hand;
    const palm = hand && palmOf(hand);
    if (!palm) return undefined;
    // Only a palm below the picture is an arm let down. Cut off only at the bottom, the sign is read
    // from where MediaPipe puts the joints it does not see; at a side or the top it is not.
    lowered[i] = palm.y >= 1 || (!!lowered[i] && palm.y > RAISED);
    const inside = hand.image.every(({ x, y }) => x > 0 && x < 1 && y > 0);
    const pose = lowered[i] ? 'low' : inside ? (signOf(hand.image, frame.aspect) ?? 'unsure') : null;
    const cut = hand.image.some(({ y }) => y >= 1);
    return { palm, pose, cut, place: placeOf(hand.image, frame.aspect, t) };
  });
  followCursor(hands, frame);
  const fallbackReach = frame.boxes[0] ?? { w: 1, h: 1 };
  const reaches: readonly [{ w: number; h: number }, { w: number; h: number }] = [
    frame.slotBoxes?.[0] ?? fallbackReach,
    frame.slotBoxes?.[1] ?? fallbackReach,
  ];
  const person = now?.person;
  now = play.update(hands, reaches, t, frame.aspect, frame.newPerson === true, frame.first);
  if (now.person !== person) from = now;
  takenAt = frame.sentAt;
  recent = [...recent.filter(({ at }) => takenAt - at < STALE), { at: takenAt, play: now }];
  const { walk, run } = now;
  const turn = now.turn !== 0;
  const signs = play.signs();
  // Playing by hand is use too: no key or mouse tells the break reminder.
  if (signs.length > 0) window.dispatchEvent(new Event(FRAME_ACTIVITY));
  const idle = idleOf(hands, signs, t);
  const shown = useGameHandStore.getState();
  let drill = shown.practice;
  // Over a game panel the hand is its pointer, and the practice is not shown: it waits.
  if (practice && !shown.panel) {
    // The arm let down: no hand left in the picture, or only below its edge.
    const away = hands.every((hand) => hand === null || hand?.pose === 'low');
    // Only what this picture shows, and the game reads too: the game keeps a sign through a hand
    // cut off by the edge or one the net is unsure of, which has not shown it.
    const confirmed = play.signsForHands();
    const seen = hands.map((hand, i) => {
      const sign = hand?.pose && hand.pose !== 'unsure' ? SIGNS[hand.pose] : undefined;
      return sign && confirmed[i] === sign ? sign : null;
    });
    drill = practice.read(away ? ['rest', null] : seen, t, now.hold);
    if (!drill.step) {
      practice = null;
      useGameHandStore.setState({ practised: true });
    }
  }
  const same = shown.walk === walk && shown.run === run && shown.turn === turn;
  if (same && shown.signs.join() === signs.join() && shown.idle === idle && shown.practice === drill)
    return;
  useGameHandStore.setState({ signs, walk, run, turn, idle, practice: drill });
}

/** Why the hands ask for nothing, said over the game: text only, it changes nothing in the game. */
function idleOf(
  hands: readonly (PlayHand | null | undefined)[],
  signs: readonly Sign[],
  t: number,
): Signs['idle'] {
  if (signs.length > 0) {
    lowAt = Number.NEGATIVE_INFINITY;
    unclearSince = null;
    return null;
  }
  const seen = hands.filter((hand) => !!hand);
  if (seen.some(({ pose }) => pose === 'low')) lowAt = t;
  // A hand missed for a moment changes nothing; one read as something does.
  if (seen.some(({ pose }) => pose !== 'unsure' && pose !== null)) unclearSince = null;
  else if (seen.length > 0) unclearSince ??= t;
  else if (hands.every((hand) => hand === null)) unclearSince = null;
  if (t - lowAt < LOW_SAID) return 'low';
  return unclearSince !== null && t - unclearSince >= UNCLEAR ? 'unclear' : null;
}

/**
 * Which hand the panels' pointer follows. A hand raised in view (not lowered below the picture) and
 * nearer to the camera (the larger palm) goes first; the pointer keeps to it while it is closed, and
 * goes to the other hand when this one is lost or lowered, or the other is clearly nearer. Each change
 * of hand lets go, without a click, and the new hand presses only once it has been seen open.
 */
function followCursor(hands: readonly (PlayHand | null | undefined)[], frame: TapFrame): void {
  const seen = (i: 0 | 1) => !!hands[i];
  const low = (i: 0 | 1) => hands[i]?.pose === 'low';
  const size = (i: 0 | 1) => hands[i]?.place?.palm ?? 0;
  const followed = cursorHand === null ? null : pointers[cursorHand].getState();
  let next = cursorHand;
  if (next === null || !followed?.source) {
    next =
      ([0, 1] as const)
        .filter(seen)
        .sort((i, j) => Number(low(i)) - Number(low(j)) || size(j) - size(i))[0] ?? null;
  } else if (seen(next) && !followed.pressed) {
    const other = next === 0 ? 1 : 0;
    if (seen(other) && !low(other) && (low(next) || size(other) > NEARER * size(next))) next = other;
  }
  cursorNew =
    next !== cursorHand ||
    (next !== null && frame.first?.[next] === true) ||
    frame.newPerson === true;
  if (cursorNew && next !== null) cursorRevision++;
  cursorHand = next;
  if (cursorNew) cursorOpen = false;
  const pointer = next === null ? null : pointers[next].getState();
  if (pointer?.source && !pointer.pressed && (pointer.closure ?? 0) < 1) cursorOpen = true;
}

function practise(): void {
  practice = createHandPractice();
  useGameHandStore.setState({ practice: PRACTICE_START });
}

/** "Bỏ qua": the hands play at once. */
export function skipPractice(): void {
  practice = null;
  useGameHandStore.setState({ practice: null, practised: true });
}

/** "Làm quen lại", while the camera is on. */
export function practiseAgain(): void {
  if (reader) practise();
}

const isOn = (): boolean => {
  const { status } = useHandStore.getState();
  return status === 'on' || status === 'starting';
};

export const gameHand: GameHand = {
  start() {
    // Without the game there is nothing to say that the camera is on.
    if (!useGameStore.getState().open) return;
    // A try that failed ends first.
    stop();
    const play = createHandPlay();
    reader = play;
    untap = handControl().tap((frame) => {
      read(play, frame);
    });
    void handControl().start(2, pointers);
    if (!useGameHandStore.getState().practised) practise();
  },
  stop,
  on: isOn,
  play(shows = 'world') {
    if (shows !== 'world') reader?.settle();
    const hiddenEdge =
      (shows !== 'world' && (lastShows === null || lastShows === 'world')) ||
      (shows === 'world' && lastShows !== null && lastShows !== 'world');
    if (hiddenEdge) {
      reader?.requireNewWalk();
      if (now) from = now = { ...now, walk: 0, run: false, turn: 0, hold: null };
      useGameHandStore.setState({ signs: [], walk: 0, run: false, turn: false });
    }
    lastShows = shows;
    const panel = shows === 'panel';
    if (panel !== useGameHandStore.getState().panel) {
      useGameHandStore.setState({ panel });
      // A panel opens: its pointer takes the hand that suits it now, not the one chosen before.
      if (panel) cursorHand = null;
    }
    // While practising the world gets nothing, so the player does not walk off; a panel gets its
    // pointer, as the camera panel says.
    const off = !isOn() || (practice && !panel) || performance.now() - takenAt >= STALE;
    if (!now || !from || off) return null;
    const pointer =
      panel && cursorHand !== null && !cursorNew ? pointers[cursorHand].getState() : null;
    // Not yet seen open, the hand counts as closed: the game waits for it to open before a press.
    const pressed = !!pointer?.pressed || !cursorOpen;
    return {
      ...now,
      readings: recent.map(({ play }) => play),
      from,
      cursor: pointer?.source
        ? { x: pointer.x, y: pointer.y, pressed, revision: cursorRevision }
        : null,
      pointer: cursorRevision,
    };
  },
};
