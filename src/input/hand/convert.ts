import { HAND, type HandFrame, type Point3, type PoseFrame, type PoseLandmark } from './types';

/** The slice of MediaPipe's HandLandmarkerResult the app reads. */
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
 * One detected hand as plain numbers (structured-clone safe). The camera image is not
 * mirrored, so MediaPipe's "Left"/"Right" name the learner's own hand. Null when there is no such
 * hand or a landmark list is incomplete (21 points).
 */
function handFrameOf(r: RawHandResult, i: number): HandFrame | null {
  const image = r.landmarks[i];
  const world = r.worldLandmarks[i];
  const side = r.handedness[i]?.[0]?.categoryName;
  if (!image || !world || image.length !== 21 || world.length !== 21) return null;
  if (side !== 'Left' && side !== 'Right') return null;
  return { image: image.map(point), world: world.map(point), handedness: side };
}

/**
 * The detected hands. Looking for two, MediaPipe can report one hand twice: a second hand whose
 * joints lie, on average, within half a palm of the first one's is that same hand (two crossing
 * hands share a wrist at most). `aspect` is the picture's width / height: x and y are fractions of
 * each.
 */
export function handFramesOf(r: RawHandResult, aspect: number): HandFrame[] {
  const found = r.landmarks
    .map((_, i) => handFrameOf(r, i))
    .filter((hand): hand is HandFrame => hand !== null);
  return found.filter((hand, i) => {
    const first = found[0];
    if (i === 0 || !first) return true;
    const gap = (a: Point3 | undefined, b: Point3 | undefined) =>
      a && b ? Math.hypot((a.x - b.x) * aspect, a.y - b.y) : 0;
    const palm = gap(first.image[HAND.WRIST], first.image[HAND.MIDDLE_MCP]);
    const apart = hand.image.reduce((sum, p, k) => sum + gap(p, first.image[k]), 0);
    return apart / hand.image.length > palm / 2;
  });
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
