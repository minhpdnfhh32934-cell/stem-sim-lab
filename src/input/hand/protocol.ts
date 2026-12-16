import type { HandCount } from './hands';
import type { HandFrame, PoseFrame } from './types';

/** Page → tracker worker. */
export type TrackerIn =
  | { kind: 'init'; base: string; hands: HandCount }
  | { kind: 'frame'; id: number; bitmap: ImageBitmap; t: number }
  | { kind: 'close' };

/** Tracker worker → page. `id` -1 answers `init`; a frame error answers on the frame's id. */
export type TrackerOut =
  | { kind: 'ready' }
  | { kind: 'result'; id: number; hands: HandFrame[]; pose: PoseFrame | null }
  | { kind: 'error'; id: number; message: string }
  | { kind: 'closed' };

/** The two pinned models (scripts/mediapipe/fetch-models.mjs), served from public/mediapipe/. */
export const MODEL_FILES = {
  hand: 'mediapipe/hand_landmarker.task',
  pose: 'mediapipe/pose_landmarker_lite.task',
} as const;
