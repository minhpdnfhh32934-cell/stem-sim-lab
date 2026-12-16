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
 * The same hand found twice in one picture: its joints lie, on average, within half a palm of the
 * first one's (two crossing hands share a wrist at most). `aspect` is the picture's width / height:
 * x and y are fractions of each.
 */
export function sameHand(first: HandFrame, hand: HandFrame, aspect: number): boolean {
  // A joint that is no number: not proved to be another hand.
  return !(apartInPalms(first, hand, aspect, { x: 0, y: 0 }) > 1 / 2);
}

/**
 * The same shape seen the same way, wherever it is: its joints, taken from the wrist, lie within a
 * quarter of a palm of the first one's. The other hand, its mirror image, does not.
 */
export function sameShape(first: HandFrame, hand: HandFrame, aspect: number): boolean {
  const [a, b] = [first.image[HAND.WRIST], hand.image[HAND.WRIST]];
  if (!a || !b) return false;
  return apartInPalms(first, hand, aspect, { x: b.x - a.x, y: b.y - a.y }) < 1 / 4;
}

/** The mean distance of the joints, in palms of `first`, once `hand` is moved back by `by`. */
function apartInPalms(
  first: HandFrame,
  hand: HandFrame,
  aspect: number,
  by: { x: number; y: number },
): number {
  const gap = (a: Point3 | undefined, b: Point3 | undefined, dx = 0, dy = 0) =>
    a && b ? Math.hypot((a.x - b.x - dx) * aspect, a.y - b.y - dy) : 0;
  const palm = gap(first.image[HAND.WRIST], first.image[HAND.MIDDLE_MCP]);
  const apart = hand.image.reduce((sum, p, k) => sum + gap(p, first.image[k], by.x, by.y), 0);
  return apart / hand.image.length / palm;
}

/** The detected hands. Looking for two, MediaPipe can report one hand twice. */
export function handFramesOf(r: RawHandResult, aspect: number): HandFrame[] {
  const found = r.landmarks
    .map((_, i) => handFrameOf(r, i))
    .filter((hand): hand is HandFrame => hand !== null);
  return found.filter((hand, i) => i === 0 || !found[0] || !sameHand(found[0], hand, aspect));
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
