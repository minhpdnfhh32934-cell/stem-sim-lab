import { HAND, type HandPose, type Point3 } from './types';

export const PINCH_ON = 0.25; // initial value, tuned on real hands later
export const PINCH_OFF = 0.35; // initial value, tuned on real hands later

function dist3(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Normalised thumb-tip to index-tip distance |4-8| / |0-9| in 3D world space.
 * Returns Infinity when the palm reference length is 0 or any landmark is missing.
 */
export function pinchRatio(world: Point3[]): number {
  const wrist = world[HAND.WRIST];
  const thumbTip = world[HAND.THUMB_TIP];
  const indexTip = world[HAND.INDEX_TIP];
  const middleMcp = world[HAND.MIDDLE_MCP];
  if (!wrist || !thumbTip || !indexTip || !middleMcp) {
    return Infinity;
  }

  const palmLength = dist3(wrist, middleMcp);
  if (palmLength === 0) {
    return Infinity;
  }

  return dist3(thumbTip, indexTip) / palmLength;
}

/**
 * Hysteresis latch for pinch detection: presses below `on` (if it `mayStart`), releases above `off`.
 */
export function createPinch(o?: { on?: number; off?: number }): {
  update(ratio: number, mayStart?: boolean): boolean;
  reset(): void;
} {
  const on = o?.on ?? PINCH_ON;
  const off = o?.off ?? PINCH_OFF;
  if (on >= off) {
    throw new RangeError(`Pinch thresholds require on < off (received on=${on}, off=${off})`);
  }

  let pressed = false;

  return {
    update(ratio: number, mayStart = true): boolean {
      // No usable reading: let go rather than keep a grab that may never end.
      if (!Number.isFinite(ratio)) {
        pressed = false;
      } else if (ratio < on) {
        pressed ||= mayStart;
      } else if (ratio > off) {
        pressed = false;
      }
      return pressed;
    },

    reset(): void {
      pressed = false;
    },
  };
}

/**
 * Checks whether a finger is extended by comparing tip vs PIP distance from the wrist.
 */
export function fingerExtended(world: Point3[], tip: number, pip: number): boolean {
  const wrist = world[HAND.WRIST];
  const tipPoint = world[tip];
  const pipPoint = world[pip];
  if (!wrist || !tipPoint || !pipPoint) {
    return false;
  }
  return dist3(wrist, tipPoint) > dist3(wrist, pipPoint);
}

/**
 * Classifies the hand pose from pinch state and the four non-thumb fingers.
 */
export function classifyHand(world: Point3[], pressed: boolean): HandPose {
  if (pressed) {
    return 'pinch';
  }
  const needed: number[] = [
    HAND.WRIST,
    HAND.INDEX_TIP,
    HAND.INDEX_PIP,
    HAND.MIDDLE_TIP,
    HAND.MIDDLE_PIP,
    HAND.RING_TIP,
    HAND.RING_PIP,
    HAND.PINKY_TIP,
    HAND.PINKY_PIP,
  ];
  // Missing landmarks read as folded fingers, which would look like a grab.
  if (needed.some((i) => !world[i])) {
    return 'none';
  }

  const index = fingerExtended(world, HAND.INDEX_TIP, HAND.INDEX_PIP);
  const middle = fingerExtended(world, HAND.MIDDLE_TIP, HAND.MIDDLE_PIP);
  const ring = fingerExtended(world, HAND.RING_TIP, HAND.RING_PIP);
  const pinky = fingerExtended(world, HAND.PINKY_TIP, HAND.PINKY_PIP);

  if (index && middle && ring && pinky) {
    return 'open';
  }
  if (!index && !middle && !ring && !pinky) {
    return 'grab';
  }
  if (index && !middle && !ring && !pinky) {
    return 'point';
  }
  return 'none';
}
