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
/** That hand has been seen open since it became the pointer: only then may it press. */
let cursorOpen = false;
/** It became the pointer in the last reading: the game gets none, and lets go of any press. */
let cursorNew = false;
/** Another hand takes the pointer only when this much larger in the picture (nearer): no flip-flop. */
const NEARER = 1.3;

function stop(): void {
  untap?.();
  untap = null;
  reader = null;
  now = null;
  cursorHand = null;
  cursorNew = false;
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
  followCursor(hands, frame);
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
  cursorNew = next !== cursorHand || (next !== null && frame.first?.[next] === true);
  cursorHand = next;
  if (cursorNew) cursorOpen = false;
  const pointer = next === null ? null : pointers[next].getState();
  if (pointer?.source && !pointer.pressed && (pointer.closure ?? 0) < 1) cursorOpen = true;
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
    if (panel !== useGameHandStore.getState().panel) {
      useGameHandStore.setState({ panel });
      // A panel opens: its pointer takes the hand that suits it now, not the one chosen before.
      if (panel) cursorHand = null;
    }
    if (!now || !isOn() || performance.now() - takenAt >= STALE) return null;
    const pointer =
      panel && cursorHand !== null && !cursorNew ? pointers[cursorHand].getState() : null;
    // Not yet seen open, the hand counts as closed: the game waits for it to open before a press.
    const pressed = !!pointer?.pressed || !cursorOpen;
    return { ...now, cursor: pointer?.source ? { x: pointer.x, y: pointer.y, pressed } : null };
  },
};
