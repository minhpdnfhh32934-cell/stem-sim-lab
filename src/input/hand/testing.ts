import {
  HAND,
  POSE,
  type HandFrame,
  type Point3,
  type PoseFrame,
  type PoseLandmark,
} from './types';

/** A box of reach in the middle of the picture. */
export const BOX = { cx: 0.5, cy: 0.5, w: 0.6, h: 0.5 };

function rayPoint(angleRad: number, distance: number): Point3 {
  return {
    x: Math.cos(angleRad) * distance,
    y: Math.sin(angleRad) * distance,
    z: 0,
  };
}

function setFinger(
  world: Point3[],
  indices: readonly [number, number, number, number],
  angleRad: number,
  extended: boolean,
): void {
  const distances = extended
    ? ([0.1, 0.14, 0.17, 0.2] as const)
    : ([0.1, 0.14, 0.1, 0.06] as const);
  for (let i = 0; i < 4; i++) {
    const idx = indices[i];
    const dist = distances[i];
    if (idx !== undefined && dist !== undefined) {
      world[idx] = rayPoint(angleRad, dist);
    }
  }
}

export interface SyntheticHandOptions {
  handedness?: 'Left' | 'Right';
  /** Desired midpoint of image landmarks 4 and 8 in image-normalised coordinates. */
  center?: { x: number; y: number };
  /** Extended flags for index, middle, ring, pinky. */
  fingers?: { index: boolean; middle: boolean; ring: boolean; pinky: boolean };
  /** Place thumb and index tips close together so pinchRatio < PINCH_ON. */
  pinched?: boolean;
}

const FINGER_INDICES = {
  index: [HAND.INDEX_MCP, HAND.INDEX_PIP, 7, HAND.INDEX_TIP] as const,
  middle: [HAND.MIDDLE_MCP, HAND.MIDDLE_PIP, 11, HAND.MIDDLE_TIP] as const,
  ring: [13, HAND.RING_PIP, 15, HAND.RING_TIP] as const,
  pinky: [17, HAND.PINKY_PIP, 19, HAND.PINKY_TIP] as const,
};

/**
 * Builds a synthetic 21-landmark HandFrame with joints placed along straight rays from the wrist.
 */
export function makeSyntheticHand(options?: SyntheticHandOptions): HandFrame {
  const handedness = options?.handedness ?? 'Right';
  const center = options?.center ?? { x: 0.5, y: 0.5 };
  const fingers = options?.fingers ?? { index: true, middle: true, ring: true, pinky: true };
  const pinched = options?.pinched ?? false;

  const world: Point3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));

  // Middle ray points straight along +y so |0 - 9| = 0.10 m.
  setFinger(world, FINGER_INDICES.middle, Math.PI / 2, fingers.middle);
  setFinger(world, FINGER_INDICES.ring, Math.PI / 2 - 0.25, fingers.ring);
  setFinger(world, FINGER_INDICES.pinky, Math.PI / 2 - 0.5, fingers.pinky);

  if (pinched) {
    // Place thumb and index rays close together so |4 - 8| is small (~0.01 m) vs |0 - 9| (0.10 m).
    const thumbAngle = Math.PI / 2 + 0.03;
    const indexAngle = Math.PI / 2 - 0.03;
    const thumbDistances = [0.04, 0.08, 0.12, 0.16] as const;
    for (let i = 0; i < 4; i++) {
      const dist = thumbDistances[i];
      if (dist !== undefined) {
        world[i + 1] = rayPoint(thumbAngle, dist);
      }
    }
    const indexDistances = [0.1, 0.12, 0.14, 0.16] as const;
    for (let i = 0; i < 4; i++) {
      const idx = FINGER_INDICES.index[i];
      const dist = indexDistances[i];
      if (idx !== undefined && dist !== undefined) {
        world[idx] = rayPoint(indexAngle, dist);
      }
    }
  } else {
    const thumbDistances = [0.04, 0.07, 0.1, 0.13] as const;
    const thumbAngle = Math.PI / 2 + 0.7;
    for (let i = 0; i < 4; i++) {
      const dist = thumbDistances[i];
      if (dist !== undefined) {
        world[i + 1] = rayPoint(thumbAngle, dist);
      }
    }
    setFinger(world, FINGER_INDICES.index, Math.PI / 2 + 0.25, fingers.index);
  }

  const thumbWorld = world[HAND.THUMB_TIP] ?? { x: 0, y: 0, z: 0 };
  const indexWorld = world[HAND.INDEX_TIP] ?? { x: 0, y: 0, z: 0 };
  const midWorldX = (thumbWorld.x + indexWorld.x) / 2;
  const midWorldY = (thumbWorld.y + indexWorld.y) / 2;

  // Shift image landmarks so the midpoint of 4 and 8 sits exactly at `center`.
  const image: Point3[] = world.map((p) => ({
    x: center.x + (p.x - midWorldX),
    y: center.y - (p.y - midWorldY),
    z: p.z,
  }));

  return { image, world, handedness };
}

export function makeOpenHand(
  options?: Omit<SyntheticHandOptions, 'fingers' | 'pinched'>,
): HandFrame {
  return makeSyntheticHand({
    ...options,
    fingers: { index: true, middle: true, ring: true, pinky: true },
    pinched: false,
  });
}

export function makeFistHand(
  options?: Omit<SyntheticHandOptions, 'fingers' | 'pinched'>,
): HandFrame {
  return makeSyntheticHand({
    ...options,
    fingers: { index: false, middle: false, ring: false, pinky: false },
    pinched: false,
  });
}

export function makePointingHand(
  options?: Omit<SyntheticHandOptions, 'fingers' | 'pinched'>,
): HandFrame {
  return makeSyntheticHand({
    ...options,
    fingers: { index: true, middle: false, ring: false, pinky: false },
    pinched: false,
  });
}

export function makePinchedHand(
  options?: Omit<SyntheticHandOptions, 'fingers' | 'pinched'>,
): HandFrame {
  return makeSyntheticHand({
    ...options,
    fingers: { index: true, middle: true, ring: true, pinky: true },
    pinched: true,
  });
}

/**
 * Builds a synthetic 33-landmark PoseFrame with optional landmark overrides.
 */
export function makePoseFrame(overrides?: Record<number, PoseLandmark>): PoseFrame {
  const image: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  image[POSE.LEFT_SHOULDER] = { x: 0.6, y: 0.5, z: 0, visibility: 1 };
  image[POSE.RIGHT_SHOULDER] = { x: 0.4, y: 0.5, z: 0, visibility: 1 };
  image[POSE.LEFT_ELBOW] = { x: 0.7, y: 0.65, z: 0, visibility: 1 };
  image[POSE.RIGHT_ELBOW] = { x: 0.3, y: 0.65, z: 0, visibility: 1 };
  image[POSE.LEFT_WRIST] = { x: 0.8, y: 0.8, z: 0, visibility: 1 };
  image[POSE.RIGHT_WRIST] = { x: 0.2, y: 0.8, z: 0, visibility: 1 };

  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      const idx = Number(key);
      image[idx] = value;
    }
  }

  return { image };
}
