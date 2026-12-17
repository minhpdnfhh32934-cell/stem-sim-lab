import { create } from 'zustand';
import { createVirtualPointers } from '@/app/sim/virtualPointer';
import { handControl } from '@/input/hand/handControl';
import { classifyHand } from '@/input/hand/gestures';
import { createHandPlay, type HandPlay, type PlayHand, type Sign } from '@/input/hand/play';
import { palmOf } from '@/input/hand/pointer';
import type { TapFrame } from '@/input/hand/types';
import { useHandStore } from '@/input/hand/handStore';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';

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
  /** What the hands ask for now; null while the camera is off. */
  play(): HandPlay | null;
}

interface Signs {
  signs: readonly Sign[];
  walk: HandPlay['walk'];
  run: boolean;
}
/** No reading for this long (ms): the worker hangs, and the player must not walk on for ever. */
const STALE = 1000;
const NO_SIGNS: Signs = { signs: [], walk: 0, run: false };

/** What the panel over the game says the hands are doing. */
export const useGameHandStore = create<Signs>()(() => NO_SIGNS);

const pointers = createVirtualPointers();
let now: HandPlay | null = null;
let readAt = 0;
let untap: (() => void) | null = null;

function stop(): void {
  untap?.();
  untap = null;
  now = null;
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
    return { palm, pose: whole ? classifyHand(hand.world, false) : null };
  });
  now = play.update(hands, frame.boxes[0] ?? { w: 1, h: 1 }, frame.sentAt / 1000);
  readAt = performance.now();
  const { walk, run } = now;
  const signs = play.signs();
  const shown = useGameHandStore.getState();
  if (shown.signs.join() === signs.join() && shown.walk === walk && shown.run === run) return;
  useGameHandStore.setState({ signs, walk, run });
  // Playing by hand is use too: no key or mouse tells the break reminder.
  window.dispatchEvent(new Event(FRAME_ACTIVITY));
}

const isOn = (): boolean => {
  const { status } = useHandStore.getState();
  return status === 'on' || status === 'starting';
};

export const gameHand: GameHand = {
  start() {
    // A lesson's camera, or a try that failed, ends first.
    stop();
    const play = createHandPlay();
    untap = handControl().tap((frame) => {
      read(play, frame);
    });
    void handControl().start(2, pointers);
  },
  stop,
  on: isOn,
  play: () => (isOn() && performance.now() - readAt < STALE ? now : null),
};
