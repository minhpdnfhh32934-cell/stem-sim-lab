import type { Vec3 } from '@/ui/three/camera';
import { PS } from './engine';

export type ThrowCameraMode = 'overview' | 'follow';

/** A close view with several metres of ground around the moving ball. */
export const THROW_FOLLOW_OFFSET: Vec3 = [2.5, 1.6, 8];

/** Close views of horizontal throws stay perpendicular to their x-y plane. */
export const THROW_DRONE_FOLLOW_OFFSET: Vec3 = [0, 0.5, 2];
export const THROW_TABLE_FOLLOW_OFFSET: Vec3 = [0, 0.12, 0.5];

/**
 * The whole throw is the picture; the close view comes only when the learner asks for it, and goes
 * back to the whole when the body has landed.
 */
export function throwCameraMode(state: {
  followRequested: boolean;
  playing: boolean;
  time: number;
  landed: boolean;
  reducedMotion: boolean;
  lowTier: boolean;
}): ThrowCameraMode {
  const moving = (state.playing || state.time !== 0) && !state.landed;
  return state.followRequested && moving && !state.reducedMotion && !state.lowTier
    ? 'follow'
    : 'overview';
}

/** Copies the engine's ball coordinates into a reusable camera target without making an array. */
export function setThrowFollowTarget(renderState: Float64Array | null, out: Vec3): boolean {
  if (!renderState || renderState.length <= PS.y) return false;
  out[0] = renderState[PS.x] ?? 0;
  out[1] = renderState[PS.y] ?? 0;
  out[2] = 0;
  return true;
}
