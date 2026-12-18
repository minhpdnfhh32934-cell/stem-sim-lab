import { create } from 'zustand';
import { createVirtualPointers } from '@/app/sim/virtualPointer';
import { handControl } from '@/input/hand/handControl';
import { createHandPlay, type HandPlay, type PlayHand, type Sign } from '@/input/hand/play';
import { palmOf } from '@/input/hand/pointer';
import { signOf } from '@/input/hand/signs';
import { placeOf } from '@/input/hand/swings';
import type { TapFrame } from '@/input/hand/types';
import { useHandStore } from '@/input/hand/handStore';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';
import { useGameStore } from './gameStore';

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
  play(shows?: 'world' | 'panel' | 'menu'): HandPlay | null;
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
}
/** The last picture read is this old (ms): the worker hangs, and the player must not walk on for ever. */
const STALE = 1000;
/** A hand let down is soon lost from the picture: why the player stopped is said this long (s). */
const LOW_SAID = 3;
/** A hand seen but read as no sign for this long (s) is said to be unclear. */
const UNCLEAR = 1;
/** A palm let down below the picture stays so until it is back above this: no stutter at the edge. */
const RAISED = 0.97;
const NO_SIGNS: Signs = { signs: [], walk: 0, run: false, turn: false, idle: null, panel: false };

/** What the panel over the game says the hands are doing. */
export const useGameHandStore = create<Signs>()(() => NO_SIGNS);

const pointers = createVirtualPointers();
let reader: ReturnType<typeof createHandPlay> | null = null;
let now: HandPlay | null = null;
/** When the picture behind `now` was taken. */
let takenAt = 0;
let untap: (() => void) | null = null;
/** When a hand was last let down below the picture, and since when every hand seen is unclear. */
let lowAt = Number.NEGATIVE_INFINITY;
let unclearSince: number | null = null;
/** Each hand let down below the picture, until raised above `RAISED`. */
const lowered = [false, false];

function stop(): void {
  untap?.();
  untap = null;
  reader = null;
  now = null;
  lowAt = Number.NEGATIVE_INFINITY;
  unclearSince = null;
  lowered.fill(false);
  useGameHandStore.setState(NO_SIGNS);
  handControl().stop();
}

function read(play: ReturnType<typeof createHandPlay>, frame: TapFrame): void {
  const t = frame.sentAt / 1000;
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
  now = play.update(hands, frame.boxes[0] ?? { w: 1, h: 1 }, t, frame.aspect);
  takenAt = frame.sentAt;
  const { walk, run } = now;
  const turn = now.turn !== 0;
  const signs = play.signs();
  // Playing by hand is use too: no key or mouse tells the break reminder.
  if (signs.length > 0) window.dispatchEvent(new Event(FRAME_ACTIVITY));
  const idle = idleOf(hands, signs, t);
  const shown = useGameHandStore.getState();
  const same = shown.walk === walk && shown.run === run && shown.turn === turn;
  if (same && shown.signs.join() === signs.join() && shown.idle === idle) return;
  useGameHandStore.setState({ signs, walk, run, turn, idle });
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
  },
  stop,
  on: isOn,
  play(shows = 'world') {
    if (shows !== 'world') reader?.settle();
    const panel = shows === 'panel';
    if (panel !== useGameHandStore.getState().panel) useGameHandStore.setState({ panel });
    return isOn() && performance.now() - takenAt < STALE ? now : null;
  },
};
