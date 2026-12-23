import type { StumblePose } from '../../../gameplay/player/stumble';

/** What a person's arms and head do (`actor.ts` animates each). */
export type Gesture =
  | 'idle'
  | 'talk'
  | 'listen'
  | 'type'
  | 'write'
  | 'drink'
  | 'read'
  | 'phone'
  | 'pose'
  | 'wait'
  /** Another player (2026-11-12): looking at their hands, dialling at the chest, doing a test. */
  | 'hands'
  | 'dial'
  | 'test'
  /**
   * The emergency squad (Phú 2026-11-13): both hands up on a rope, the legs gripping it; landed
   * off it, knees bent; a lance held out in both hands; a hand scratching the head, puzzled.
   */
  | 'rope'
  | 'land'
  | 'lance'
  | 'scratch'
  /** Startled (a blast): both hands over the head, the head down, the knees giving. */
  | 'guard'
  /** Climbing onto or down from a bench/table: hands pressing edge, knee up, trailing leg follows. */
  | 'climb';

/** A stumble in progress, as drawn (another player's: `stumble.ts` sampled for them). */
export interface StumbleView {
  readonly kind: 'brace' | 'fall';
  /** The way the body faces at the stumble's start (yaw). */
  readonly facing: number;
  /** How far (0…1) the body is turned to `facing` from the heading. */
  readonly blend: number;
  readonly pose: Readonly<StumblePose>;
}

/** A person as drawn this frame: the character page's people and the world's (Phase Y). */
export interface PersonView {
  readonly id: string;
  readonly x: number;
  /** Feet height (m, default 0: floor; non-zero when standing or climbing on a bench). */
  readonly y?: number;
  readonly z: number;
  /** Where the body faces (rad): 0 away from the camera (−z), π towards it. */
  readonly heading: number;
  /** Walking speed (m/s; 0 standing or seated). */
  readonly speed: number;
  readonly sit: boolean;
  readonly gesture: Gesture;
  /** Who or what they look at: a person's id, 'camera', or nothing in particular. */
  readonly look: string | null;
  /** Chosen: lit up. */
  readonly called: boolean;
  /** The walk's swing (rad) when their steps are heard (the world's people): the legs follow it. */
  readonly stride?: number;
  /** A key card in the right hand (tapping a door's reader). */
  readonly card?: boolean;
  /** A sheet of paper in the right hand (a test given or taken, Phase Y-5): the arm aims, NpcActors draws it. */
  readonly paper?: boolean;
  /** A pen in the right hand, and its ink. */
  readonly pen?: 'blue' | 'red' | null;
  /** Where the head looks up (+) or down (−), rad (another player's view): the head follows. */
  readonly pitch?: number;
  /** A stumble going on: the body is drawn in its pose (a brace on a bench, a fall). */
  readonly stumble?: StumbleView | null;
}
