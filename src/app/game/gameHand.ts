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
  play(shows?: 'world' | 'panel' | 'menu'): GameHandPlay | null;
}

/** What the game gets: the commands, and while a panel is shown, a pointer of one hand. */
export interface GameHandPlay extends HandPlay {
  /**
   * Over a panel only: where the hand points on the game's view (0..1 from its top-left corner, as in
   * a mirror) and whether it is closed (a fist, a pinch, a hand closed as around a cup: `grasp.ts`).
   */
  cursor: { x: number; y: number; pressed: boolean } | null;
}

interface Signs {
  signs: readonly Sign[];
  walk: HandPlay['walk'];
  run: boolean;
  /** A panel of the game is open: its buttons are where the camera's panel is. */
  panel: boolean;
}
/** The last picture read is this old (ms): the worker hangs, and the player must not walk on for ever. */
const STALE = 1000;
const NO_SIGNS: Signs = { signs: [], walk: 0, run: false, panel: false };

/** What the panel over the game says the hands are doing. */
export const useGameHandStore = create<Signs>()(() => NO_SIGNS);

const pointers = createVirtualPointers();
let reader: ReturnType<typeof createHandPlay> | null = null;
let now: HandPlay | null = null;
/** When the picture behind `now` was taken. */
let takenAt = 0;
let untap: (() => void) | null = null;
/** The hand the panels' pointer follows; null: none seen. */
let cursorHand: 0 | 1 | null = null;

function stop(): void {
  untap?.();
  untap = null;
  reader = null;
  now = null;
  cursorHand = null;
  useGameHandStore.setState(NO_SIGNS);
  handControl().stop();
}

function read(play: ReturnType<typeof createHandPlay>, frame: TapFrame): void {
  const hands = pointers.map((pointer, i): PlayHand | null | undefined => {
    if (!pointer.getState().source) return null;
    const hand = frame.tracked[i]?.hand;
    const palm = hand && palmOf(hand);
    if (!palm) return undefined;
    const whole = hand.image.every(({ x, y }) => x > 0 && x < 1 && y > 0 && y < 1);
    const low = hand.image.some(({ y }) => y >= 1);
    const pose = whole ? (signOf(hand.image, frame.aspect) ?? 'unsure') : low ? 'low' : null;
    return { palm, pose, place: placeOf(hand.image, frame.aspect, frame.sentAt / 1000) };
  });
  // The panels' pointer keeps to its hand while it is seen; else it takes the nearer one (the larger
  // palm), not a hand of someone passing behind.
  if (cursorHand === null || !pointers[cursorHand].getState().source) {
    const [a, b] = [hands[0]?.place?.palm ?? 0, hands[1]?.place?.palm ?? 0];
    cursorHand = a === 0 && b === 0 ? null : b > a ? 1 : 0;
  }
  now = play.update(hands, frame.boxes[0] ?? { w: 1, h: 1 }, frame.sentAt / 1000);
  takenAt = frame.sentAt;
  const { walk, run } = now;
  const signs = play.signs();
  // Playing by hand is use too: no key or mouse tells the break reminder.
  if (signs.length > 0) window.dispatchEvent(new Event(FRAME_ACTIVITY));
  const shown = useGameHandStore.getState();
  if (shown.signs.join() === signs.join() && shown.walk === walk && shown.run === run) return;
  useGameHandStore.setState({ signs, walk, run });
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
    if (!now || !isOn() || performance.now() - takenAt >= STALE) return null;
    const pointer = panel && cursorHand !== null ? pointers[cursorHand].getState() : null;
    return {
      ...now,
      cursor: pointer?.source ? { x: pointer.x, y: pointer.y, pressed: pointer.pressed } : null,
    };
  },
};
