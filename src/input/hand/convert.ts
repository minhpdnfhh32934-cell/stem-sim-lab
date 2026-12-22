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
  return !(apartInPalms(first, hand, aspect) > 1 / 2);
}

/**
 * The same shape seen the same way, wherever it is: its joints, taken from the wrist, lie within a
 * quarter of a palm of the first one's, and nearer than in a mirror: seen edge on, the other hand,
 * its mirror image, looks much alike.
 */
export function sameShape(first: HandFrame, hand: HandFrame, aspect: number): boolean {
  const [a, b] = [first.image[HAND.WRIST], hand.image[HAND.WRIST]];
  if (!a || !b) return false;
  const apart = (side: 1 | -1) => {
    const there = (p: Point3) => ({ x: a.x + side * (p.x - b.x), y: a.y + p.y - b.y, z: p.z });
    return apartInPalms(first, { ...hand, image: hand.image.map(there) }, aspect);
  };
  return apart(1) < Math.min(1 / 4, apart(-1));
}

/** The mean distance of the joints, in palms of `first`. */
function apartInPalms(first: HandFrame, hand: HandFrame, aspect: number): number {
  const gap = (a: Point3 | undefined, b: Point3 | undefined) =>
    a && b ? Math.hypot((a.x - b.x) * aspect, a.y - b.y) : 0;
  const palm = gap(first.image[HAND.WRIST], first.image[HAND.MIDDLE_MCP]);
  const apart = hand.image.reduce((sum, p, k) => sum + gap(p, first.image[k]), 0);
  return apart / hand.image.length / palm;
}

/** The detected hands. Looking for several, MediaPipe can report one hand twice. */
export function handFramesOf(r: RawHandResult, aspect: number): HandFrame[] {
  const found: HandFrame[] = [];
  for (let i = 0; i < r.landmarks.length; i++) {
    const hand = handFrameOf(r, i);
    if (hand && !found.some((first) => sameHand(first, hand, aspect))) found.push(hand);
  }
  return found;
}

/** Every detected body's 33 image landmarks; a body with fewer is left out. */
export function posesOf(r: RawPoseResult): PoseFrame[] {
  return r.landmarks.flatMap((image) =>
    image.length === 33
      ? [
          {
            image: image.map((p): PoseLandmark => {
              const out: PoseLandmark = point(p);
              if (p.visibility !== undefined) out.visibility = p.visibility;
              return out;
            }),
          },
        ]
      : [],
  );
}
