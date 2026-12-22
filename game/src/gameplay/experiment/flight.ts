import type { Vec3 } from '../../core/math';

/** Where a swept ball first touched something (`FlightSensor.castBall`). Reused by the next sweep. */
export interface FlightHit {
  /** How far along the sweep it touched, 0 (its start) to 1 (its end). */
  fraction: number;
  /** The touched surface's outward unit normal (world). */
  readonly normal: Vec3;
  /** The entity touched, or null for a room (a wall, the floor, the ceiling). */
  entityId: string | null;
}

/**
 * The physics side of a launched ball (Phase N D2), implemented by the physics system: while the
 * model flies the ball (out of the simulation, through the `PoseDriver`), each frame's motion is
 * swept through what is solid; at its first touch the ball is handed to physics at the model's
 * velocity, which bounces it as it would anything, and its touches are reported (`BodyTouched`)
 * until it is no longer watched.
 */
export interface FlightSensor {
  /**
   * The first touch of the driven ball `ballId` (its own shape) moving in a straight line from
   * `from` to `to` (its centre, world), what `ignoreId` is (the launcher) left out; null if it
   * touches nothing. A touch it starts in is not one.
   */
  castBall(
    ballId: string,
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    ignoreId: string,
  ): FlightHit | null;
  /** Puts a driven body back into the simulation where its pose is, moving at `velocity` (m/s). */
  launch(entityId: string, velocity: Readonly<Vec3>): void;
  /** Starts (true) or stops reporting the body's new touches as `BodyTouched` events. */
  watchTouches(entityId: string, on: boolean): void;
}
