import type { Vec3 } from '@/ui/three/camera';
import { PS } from './engine';

export type ThrowCameraMode = 'overview' | 'follow';

export type ThrowLessonId =
  'freeFall' | 'horizontalProjectile' | 'droneDrop' | 'tableEdge' | 'obliqueProjectile';

/** A close view with several metres of ground around the moving ball. */
export const THROW_FOLLOW_OFFSET: Vec3 = [2.5, 1.6, 8];

/** Selects the automatic camera mode, with a learner-selected overview taking precedence. */
export function throwCameraMode(
  playing: boolean,
  time: number,
  reducedMotion: boolean,
  lowTier: boolean,
  overviewRequested: boolean,
): ThrowCameraMode {
  if (reducedMotion || lowTier || overviewRequested || (!playing && time === 0)) return 'overview';
  return 'follow';
}

/** Only the vertical-drop lesson follows its ball; throws keep their useful overview. */
export function throwLessonCameraMode(
  lesson: ThrowLessonId,
  playing: boolean,
  time: number,
  reducedMotion: boolean,
  lowTier: boolean,
  overviewRequested: boolean,
): ThrowCameraMode {
  return lesson === 'freeFall'
    ? throwCameraMode(playing, time, reducedMotion, lowTier, overviewRequested)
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
