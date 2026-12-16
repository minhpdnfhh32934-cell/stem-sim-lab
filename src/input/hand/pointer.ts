import { armOf, sideForHand, type Arm } from './arm';
import { classifyHand, createPinch, pinchRatio } from './gestures';
import { boxFromShoulders, DEFAULT_BOX, type ReachBox, toCanvas } from './mapping';
import { createOneEuro, type OneEuroOptions } from './oneEuro';
import { HAND, type HandFrame, type HandPointer, type HandPose, type PoseFrame } from './types';

/**
 * Smooth at rest, quick on the move: about 10 ms behind a reach of half the canvas in half a
 * second. Without `beta` the filter stays at 1 Hz and the pointer trails by 150 ms.
 */
const FILTER: OneEuroOptions = { minCutoff: 1, beta: 20 };

/**
 * The pointer looks ahead by the age of its picture, but never further (s): a guess runs past a
 * stop. The speed is the wrist's, in picture sizes: closing or opening the fingers, or a new box of
 * reach, is not a move of the hand.
 */
const MAX_LEAD = 0.06;
const WRIST_FILTER: OneEuroOptions = { minCutoff: 1, beta: 33 };

/** The box of reach follows the body, not each reading of the shoulders. */
const BOX_FILTER: OneEuroOptions = { minCutoff: 0.1, beta: 0 };

/**
 * Stateful hand-and-pose processor that outputs a smoothed 0..1 canvas pointer, gesture, and arm.
 */
export function createHandPointer(o?: {
  filter?: OneEuroOptions;
  pinch?: { on?: number; off?: number };
  scale?: number;
  box?: OneEuroOptions;
}): {
  update(
    hand: HandFrame | null,
    pose: PoseFrame | null,
    tSeconds: number,
    aspect: number,
    mayPress?: boolean,
    /** How old the picture of `tSeconds` is by now (s). */
    age?: number,
  ): { pointer: HandPointer | null; pose: HandPose; arm: Arm | null };
  reset(): void;
} {
  const filterX = createOneEuro(o?.filter ?? FILTER);
  const filterY = createOneEuro(o?.filter ?? FILTER);
  const wristX = createOneEuro(WRIST_FILTER);
  const wristY = createOneEuro(WRIST_FILTER);
  const pinch = createPinch(o?.pinch);
  const boxFilter = () => createOneEuro(o?.box ?? BOX_FILTER);
  const boxFilters = { cx: boxFilter(), cy: boxFilter(), w: boxFilter(), h: boxFilter() };

  let box = DEFAULT_BOX;
  let pressed = false;
  /** The wrist in the last picture. */
  let last: { x: number; y: number; t: number } | null = null;

  const reset = (): void => {
    box = DEFAULT_BOX;
    pressed = false;
    last = null;
    filterX.reset();
    filterY.reset();
    wristX.reset();
    wristY.reset();
    pinch.reset();
    for (const f of Object.values(boxFilters)) f.reset();
  };

  return {
    update(
      hand: HandFrame | null,
      pose: PoseFrame | null,
      tSeconds: number,
      aspect: number,
      mayPress = true,
      age = 0,
    ): { pointer: HandPointer | null; pose: HandPose; arm: Arm | null } {
      if (!hand) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }

      const thumbTip = hand.image[HAND.THUMB_TIP];
      const indexTip = hand.image[HAND.INDEX_TIP];
      const wrist = hand.image[HAND.WRIST];
      if (!thumbTip || !indexTip || !wrist) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }

      const point = {
        x: (thumbTip.x + indexTip.x) / 2,
        y: (thumbTip.y + indexTip.y) / 2,
      };
      if (![point.x, point.y, wrist.x, wrist.y].every(Number.isFinite)) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }
      // Never under a held body: the hand has not moved. Fed with its own place meanwhile, the box
      // glides on from there after the release.
      const next = pressed ? box : pose && boxFromShoulders(pose, aspect, o?.scale);
      if (next) {
        const smooth = (key: keyof ReachBox) => boxFilters[key].filter(next[key], tSeconds);
        box = { cx: smooth('cx'), cy: smooth('cy'), w: smooth('w'), h: smooth('h') };
      }
      const mapped = toCanvas(point, box, true);

      const x = filterX.filter(mapped.x, tSeconds);
      const y = filterY.filter(mapped.y, tSeconds);
      const dt = last ? tSeconds - last.t : 0;
      const lead = dt > 0 ? Math.min(age, MAX_LEAD) / dt : 0;
      const wx = wristX.filter(wrist.x, tSeconds);
      const wy = wristY.filter(wrist.y, tSeconds);
      // At the edge the hand is outside the box, who knows how far: the pointer waits there.
      const ahead = (now: number, move: number, at: number) =>
        at <= 0 || at >= 1 ? now : Math.min(1, Math.max(0, now + move * lead));
      // The canvas is mirrored.
      const pointer = {
        x: ahead(x, ((last?.x ?? wx) - wx) / box.w, mapped.x),
        y: ahead(y, (wy - (last?.y ?? wy)) / box.h, mapped.y),
      };
      last = { x: wx, y: wy, t: tSeconds };
      pressed = pinch.update(pinchRatio(hand.world), mayPress);
      const handPose = classifyHand(hand.world, pressed);
      const arm = pose ? armOf(pose, sideForHand(hand.handedness), aspect) : null;

      return {
        pointer: { ...pointer, pressed },
        pose: handPose,
        arm,
      };
    },

    reset,
  };
}
