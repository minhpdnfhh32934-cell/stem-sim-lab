import type { HandFrame, Point3, PoseFrame, PoseLandmark } from './types';

/** The slice of MediaPipe's HandLandmarkerResult the app reads (one hand, numHands = 1). */
export interface RawHandResult {
  landmarks: readonly (readonly Point3[])[];
  worldLandmarks: readonly (readonly Point3[])[];
  handedness: readonly (readonly { categoryName: string }[])[];
}

/** The slice of MediaPipe's PoseLandmarkerResult the app reads. */
export interface RawPoseResult {
  landmarks: readonly (readonly (Point3 & { visibility?: number })[])[];
}

const point = (p: Point3): Point3 => ({ x: p.x, y: p.y, z: p.z });

/**
 * First detected hand as plain numbers (structured-clone safe). The camera image is not
 * mirrored, so MediaPipe's "Left"/"Right" name the learner's own hand. Null when no hand or a
 * landmark list is incomplete (21 points).
 */
export function handFrameOf(r: RawHandResult): HandFrame | null {
  const image = r.landmarks[0];
  const world = r.worldLandmarks[0];
  const side = r.handedness[0]?.[0]?.categoryName;
  if (!image || !world || image.length !== 21 || world.length !== 21) return null;
  if (side !== 'Left' && side !== 'Right') return null;
  return { image: image.map(point), world: world.map(point), handedness: side };
}

/** First detected body's 33 image landmarks, or null. */
export function poseFrameOf(r: RawPoseResult): PoseFrame | null {
  const image = r.landmarks[0];
  if (!image || image.length !== 33) return null;
  return {
    image: image.map((p): PoseLandmark => {
      const out: PoseLandmark = point(p);
      if (p.visibility !== undefined) out.visibility = p.visibility;
      return out;
    }),
  };
}
