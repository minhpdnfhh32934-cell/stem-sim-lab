import type { ReachBox } from './mapping';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface PoseLandmark extends Point3 {
  visibility?: number;
}

export interface HandFrame {
  image: Point3[];
  world: Point3[];
  handedness: 'Left' | 'Right';
}

/** A pointer's hand in this frame; not sure: new, or by its label it may be the other hand. */
export interface AssignedHand {
  hand: HandFrame;
  sure: boolean;
}

export interface PoseFrame {
  image: PoseLandmark[];
}

export interface ArmSample {
  wx: number;
  wy: number;
  wz: number;
  ex: number;
  ey: number;
  hs: number;
  reach: number;
}

export type ArmMotion = 'push' | 'pull' | 'swipeLeft' | 'swipeRight' | 'raise';

export type TapFrame = {
  sentAt: number;
  /** The first hand: the one the recording page keeps. */
  hand: HandFrame | null;
  /** Every hand in view. */
  hands: HandFrame[];
  /** The hand of each virtual pointer. */
  tracked: readonly [AssignedHand | null, AssignedHand | null];
  /**
   * Each pointer's first reading of its hand (`PointerReading.first`): another hand from now on, or
   * one back too late or too far away. Absent: none.
   */
  first?: readonly [boolean, boolean];
  /** The tracker identified a different person in the camera frame. */
  newPerson?: true;
  pose: PoseFrame | null;
  /** The part of the picture that stands for the whole stage, for each hand in use; with none, for the next. */
  boxes: readonly ReachBox[];
  /** Reach boxes by hand slot; unlike `boxes`, empty slots are kept so slot numbers never shift. */
  slotBoxes?: readonly [ReachBox | null, ReachBox | null];
  aspect: number;
  latencyMs: number;
};

export interface HandPointer {
  x: number;
  y: number;
  pressed: boolean;
  /** How closed the hand is: 0 open, 1 closed enough to take hold. */
  closure: number;
}

export type HandPose = 'pinch' | 'grab' | 'point' | 'open' | 'none';

/** Signs returned by the SimLab 3D network; lessons continue to use HandPose. */
export type GameSignPose = HandPose | 'two';

export const HAND = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_TIP: 20,
} as const;

export const POSE = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
} as const;
