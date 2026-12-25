import { projectile } from './analytic';

/**
 * Illustrative object dimensions and starting values for the L10A horizontal-throw lesson.
 * Physical dimensions, densities and drag coefficients are assumptions pending teacher review
 * (see docs/DATA_REVIEW.md); they are not measured properties of a particular drone or parcel.
 */
export const DRONE_BOX = {
  width: 0.2,
  depth: 0.15,
  height: 0.1,
  mass: 2,
  cd: 1.05,
  /** Face-on area for the assumed orientation. */
  area: 0.2 * 0.15,
} as const;

/** New-scene starting inputs; runtime.open marks these parameters as source `default`. */
export const DRONE_DROP_DEFAULTS = {
  v0: 6,
  h0: 15,
  m: DRONE_BOX.mass,
  g: 9.81,
} as const;

/** Illustrative square target; its centre is solved from the default launch conditions. */
export const DRONE_LANDING_MAT = {
  width: 1,
  depth: 1,
  thickness: 0.04,
} as const;

/** The scored range is the mat's real half-width either side of its centre. */
export const DRONE_LANDING_TOLERANCE = DRONE_LANDING_MAT.width / 2;

export const DRONE_LANDING_MAT_DISTANCE = projectile({
  ...DRONE_DROP_DEFAULTS,
  angle: 0,
}).range;

export const DELIVERY_DRONE_WIDTH = 0.6;

export const TABLE_BENCH = {
  width: 1.5,
  depth: 0.65,
} as const;

export const GLASS_MARBLE = {
  diameter: 0.016,
  density: 2500,
  cd: 0.47,
  get mass() {
    return (4 / 3) * Math.PI * (this.diameter / 2) ** 3 * this.density;
  },
} as const;

/** Men's competition shot specifications and illustrative aerodynamic inputs; pending review. */
export const SHOT_PUT = {
  mass: 7.26,
  diameter: 0.12,
  cd: 0.47,
  circleInsideDiameter: 2.135,
  sectorAngle: (34.92 * Math.PI) / 180,
} as const;

/** New-scene starting inputs; runtime.open marks these parameters as source `default`. */
export const SHOT_PUT_DEFAULTS = {
  v0: 12,
  angle: (40 * Math.PI) / 180,
  h0: 2,
  m: SHOT_PUT.mass,
  g: 9.81,
} as const;

export const SHOT_PUT_GROUND_MARK_STEP = 2;

/** Basketball and court dimensions used as pending lesson assumptions (docs/DATA_REVIEW.md). */
export const BASKETBALL = {
  mass: 0.62,
  circumference: 0.765,
  cd: 0.47,
  get diameter() {
    return this.circumference / Math.PI;
  },
} as const;

export const BASKET_COURT = {
  ringHeight: 3.05,
  ringInnerDiameter: 0.45,
  basketFromEndLine: 1.575,
  freeThrowFromEndLine: 5.8,
  airDensity: 1.2,
  backboardWidth: 1.8,
  backboardHeight: 1.05,
  backboardBottom: 2.9,
  backboardThickness: 0.03,
  backboardBehindRing: 0.25,
  poleBehindRing: 1.05,
  poleRadius: 0.09,
  poleAboveBoard: 0.2,
  netDrop: 0.52,
  /** Radius of the net's lower end, as a share of the ring's. */
  netNarrowing: 0.36,
} as const;

/** Computed from the two court distances; release is directly above the free-throw line. */
export const BASKET_SHOT_DISTANCE =
  BASKET_COURT.freeThrowFromEndLine - BASKET_COURT.basketFromEndLine;

export const BASKET_SHOT_MAX_SPEED = 10;

export const BASKET_RING_SCORING_MARGIN =
  BASKET_COURT.ringInnerDiameter / 2 - BASKETBALL.diameter / 2;

export const BASKET_DRAG_CHECK_TOL = 1e-4;

/** Relative error below this level is small compared with the scene's displayed precision. */
export const NEGLIGIBLE_DRAG_ERROR_PERCENT = 1;
