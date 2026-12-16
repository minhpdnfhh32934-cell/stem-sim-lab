import { armOf, sideForHand, type Arm } from './arm';
import { classifyHand, createPinch, pinchRatio } from './gestures';
import { boxFromShoulders, DEFAULT_BOX, toCanvas } from './mapping';
import { createOneEuro, type OneEuroOptions } from './oneEuro';
import { HAND, type HandFrame, type HandPointer, type HandPose, type PoseFrame } from './types';

/**
 * Stateful hand-and-pose processor that outputs a smoothed 0..1 canvas pointer, gesture, and arm.
 */
export function createHandPointer(o?: {
  filter?: OneEuroOptions;
  pinch?: { on?: number; off?: number };
  scale?: number;
}): {
  update(
    hand: HandFrame | null,
    pose: PoseFrame | null,
    tSeconds: number,
    aspect: number,
    mayPress?: boolean,
  ): { pointer: HandPointer | null; pose: HandPose; arm: Arm | null };
  reset(): void;
} {
  const filterX = createOneEuro(o?.filter);
  const filterY = createOneEuro(o?.filter);
  const pinch = createPinch(o?.pinch);

  const reset = (): void => {
    filterX.reset();
    filterY.reset();
    pinch.reset();
  };

  return {
    update(
      hand: HandFrame | null,
      pose: PoseFrame | null,
      tSeconds: number,
      aspect: number,
      mayPress = true,
    ): { pointer: HandPointer | null; pose: HandPose; arm: Arm | null } {
      if (!hand) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }

      const thumbTip = hand.image[HAND.THUMB_TIP];
      const indexTip = hand.image[HAND.INDEX_TIP];
      if (!thumbTip || !indexTip) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }

      const point = {
        x: (thumbTip.x + indexTip.x) / 2,
        y: (thumbTip.y + indexTip.y) / 2,
      };
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        reset();
        return { pointer: null, pose: 'none', arm: null };
      }
      const box = (pose ? boxFromShoulders(pose, aspect, o?.scale) : null) ?? DEFAULT_BOX;
      const mapped = toCanvas(point, box, true);

      const x = filterX.filter(mapped.x, tSeconds);
      const y = filterY.filter(mapped.y, tSeconds);
      const pressed = pinch.update(pinchRatio(hand.world), mayPress);
      const handPose = classifyHand(hand.world, pressed);
      const arm = pose ? armOf(pose, sideForHand(hand.handedness), aspect) : null;

      return {
        pointer: { x, y, pressed },
        pose: handPose,
        arm,
      };
    },

    reset,
  };
}
