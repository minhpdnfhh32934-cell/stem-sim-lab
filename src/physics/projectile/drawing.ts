/** Radius of the ping-pong ball cited for the place-based free-fall picture. */
export const FREE_FALL_BALL_RADIUS = 0.02;

export type ThrowCameraMode = 'overview' | 'follow';
export type ThrowDotCoverage = 'none' | 'down' | 'up-and-down' | 'trajectory';

export interface ThrowDrawingState {
  ballRadius: number;
  accelerationArrow: boolean;
}

/** The exact sphere radius used by the scene in its current camera window. */
export function drawnThrowBallRadius(
  sceneScale: number,
  mode: ThrowCameraMode,
  followWindowHeight: number,
): number {
  const overviewRadius = Math.max(0.11, 0.022 * sceneScale);
  return mode === 'follow' && followWindowHeight > 0
    ? Math.min(overviewRadius, 0.02 * followWindowHeight)
    : overviewRadius;
}

export function isThrowBallEnlarged(drawnRadius: number): boolean {
  return drawnRadius > FREE_FALL_BALL_RADIUS;
}

/**
 * Select the same formula samples the scene draws. A vertical path in a place uses only its
 * falling half so equal-time dots do not overlap on the way up and down.
 */
export function throwDotCoverage(state: {
  showPath: boolean;
  place: boolean;
  vertical: boolean;
  upward: boolean;
}): ThrowDotCoverage {
  if (!state.showPath) return 'none';
  if (state.place && state.vertical) return 'down';
  if (state.vertical && state.upward) return 'up-and-down';
  return 'trajectory';
}
