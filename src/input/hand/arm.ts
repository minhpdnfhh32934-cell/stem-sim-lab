import { POSE, type Point3, type PoseFrame } from './types';

export interface Arm {
  shoulder: Point3;
  elbow: Point3;
  wrist: Point3;
  length: number;
  reach: number;
  visible: boolean;
}

export function sideForHand(handedness: 'Left' | 'Right'): 'left' | 'right' {
  return handedness === 'Left' ? 'left' : 'right';
}

function dist2Aspect(a: Point3, b: Point3, aspect: number): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function toPoint3(p: Point3): Point3 {
  return { x: p.x, y: p.y, z: p.z };
}

/**
 * Extracts shoulder, elbow, and wrist geometry and reach ratio for one arm.
 */
export function armOf(
  pose: PoseFrame,
  side: 'left' | 'right',
  aspect: number,
  minVisibility = 0.5,
): Arm | null {
  const shoulderIdx = side === 'left' ? POSE.LEFT_SHOULDER : POSE.RIGHT_SHOULDER;
  const elbowIdx = side === 'left' ? POSE.LEFT_ELBOW : POSE.RIGHT_ELBOW;
  const wristIdx = side === 'left' ? POSE.LEFT_WRIST : POSE.RIGHT_WRIST;

  const shoulder = pose.image[shoulderIdx];
  const elbow = pose.image[elbowIdx];
  const wrist = pose.image[wristIdx];
  if (!shoulder || !elbow || !wrist) {
    return null;
  }

  const length = dist2Aspect(shoulder, elbow, aspect) + dist2Aspect(elbow, wrist, aspect);
  const rawReach = length === 0 ? 0 : dist2Aspect(wrist, shoulder, aspect) / length;
  const reach = Math.min(1, Math.max(0, rawReach));

  const visible =
    (shoulder.visibility ?? 1) >= minVisibility &&
    (elbow.visibility ?? 1) >= minVisibility &&
    (wrist.visibility ?? 1) >= minVisibility;

  return {
    shoulder: toPoint3(shoulder),
    elbow: toPoint3(elbow),
    wrist: toPoint3(wrist),
    length,
    reach,
    visible,
  };
}
