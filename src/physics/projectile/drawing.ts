/** Radius of the ping-pong ball cited for the place-based free-fall picture. */
export const FREE_FALL_BALL_RADIUS = 0.02;

export type ThrowCameraMode = 'overview' | 'follow';
export type ThrowDotCoverage = 'none' | 'down' | 'up-and-down' | 'trajectory';

export interface ThrowDrawingState {
  ballRadius: number;
  ballScale: number;
  deliverySetScale: number;
  groundMarkStep: number | null;
  groundOffset: boolean;
  cameraMode: ThrowCameraMode;
  accelerationArrow: boolean;
}

/** Fractions of the throw scene's scale used as the overview's minimum visible extents. */
export const THROW_MARBLE_RADIUS_SHARE = 0.045;
/** Minimum parcel height as a share of the throw view's scene scale in overview. */
export const THROW_DELIVERY_SET_HEIGHT_SHARE = 0.087;

/** Enlarge an illustrative object enough to read in an overview; follow views use true size. */
export function throwIllustrationScale(
  actualExtent: number,
  sceneScale: number,
  overviewShare: number,
  mode: ThrowCameraMode,
  followWindowHeight: number,
): number {
  if (mode === 'follow' && followWindowHeight > 0) return 1;
  return Math.max(1, (sceneScale * overviewShare) / actualExtent);
}

/** One overview scale for the drone and the parcel, sized from the parcel's view height. */
export function throwDeliveryIllustrationScale(
  parcelHeight: number,
  sceneScale: number,
  mode: ThrowCameraMode,
  followWindowHeight: number,
): number {
  return throwIllustrationScale(
    parcelHeight,
    sceneScale,
    THROW_DELIVERY_SET_HEIGHT_SHARE,
    mode,
    followWindowHeight,
  );
}

export function drawnThrowObjectRadius(
  actualRadius: number,
  sceneScale: number,
  mode: ThrowCameraMode,
  followWindowHeight: number,
  overviewShare = THROW_MARBLE_RADIUS_SHARE,
): number {
  return (
    actualRadius *
    throwIllustrationScale(actualRadius, sceneScale, overviewShare, mode, followWindowHeight)
  );
}

export function isThrowObjectEnlarged(drawnExtent: number, actualExtent: number): boolean {
  return drawnExtent > actualExtent * (1 + 1e-9);
}

/** The tower is drawn only for elevated launches that do not already have their own apparatus. */
export function hasThrowTower(h0: number, sceneId?: string): boolean {
  return (
    h0 > 0 &&
    sceneId !== 'droneDrop' &&
    sceneId !== 'tableEdge' &&
    sceneId !== 'shotPut' &&
    sceneId !== 'basketShot' &&
    sceneId !== 'basketShotDrag'
  );
}

/**
 * The exact sphere radius used by the scene in its current camera window. A tall fall fills only
 * the height of the picture, so its ball is a larger share of the scene.
 */
export function drawnThrowBallRadius(
  sceneScale: number,
  mode: ThrowCameraMode,
  followWindowHeight: number,
  vertical = false,
): number {
  const overviewRadius = Math.max(0.11, (vertical ? 0.04 : 0.022) * sceneScale);
  return mode === 'follow' && followWindowHeight > 0
    ? Math.min(overviewRadius, 0.02 * followWindowHeight)
    : overviewRadius;
}

export function isThrowBallEnlarged(drawnRadius: number): boolean {
  return isThrowObjectEnlarged(drawnRadius, FREE_FALL_BALL_RADIUS);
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
