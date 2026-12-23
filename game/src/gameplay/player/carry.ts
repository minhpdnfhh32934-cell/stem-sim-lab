import { clamp, type Vec3 } from '../../core/math';
import { runShare, STRIDE } from './gait';

/**
 * Carrying (Phase N8): what an object's real mass does to the player carrying it, and how the
 * hands swing with the gait. Pure and allocation-free: `CarrySystem` feeds it the held item's
 * mass and the gait's phase, `PlayerSystem` takes the speed/turn factors, the hold point takes
 * the hand's offset (`CarryPose`), the camera the footfall dip. Pacing and feel only: nothing
 * here is a model input or a measurement. Below LIGHT_KG every factor is exactly 1 and the
 * speed is not limited, so walking with nothing or a light piece is the plain walk; only the
 * hand (and so the object in it) swings.
 */

/** AFFORDANCE: from this mass (kg) the load slows the player. */
export const LIGHT_KG = 2;
/** AFFORDANCE: from this mass (kg) no sprinting. */
export const NO_SPRINT_KG = 5;
/** The heaviest a player lifts (config `maxCarryMassKg`'s default): the end of the scales. */
export const HEAVY_KG = 15;

/** A usable mass: 0 for none, NaN, negative or infinite (never reaches the maths below). */
export const sane = (massKg: number): number =>
  Number.isFinite(massKg) && massKg > 0 ? massKg : 0;

const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** 0 for a light object (< 2 kg) … 1 at 15 kg: how heavy the load feels. */
export function carryLoad(massKg: number): number {
  massKg = sane(massKg);
  return massKg <= LIGHT_KG ? 0 : smooth((massKg - LIGHT_KG) / (HEAVY_KG - LIGHT_KG));
}

/** The share of the pace kept: 1 up to 2 kg, 0.8 at 5 kg, 0.5 from 15 kg (piecewise linear). */
export function carrySpeedFactor(massKg: number): number {
  massKg = sane(massKg);
  if (massKg <= LIGHT_KG) return 1;
  if (massKg <= NO_SPRINT_KG) return 1 - (0.2 * (massKg - LIGHT_KG)) / (NO_SPRINT_KG - LIGHT_KG);
  return Math.max(0.5, 0.8 - (0.3 * (massKg - NO_SPRINT_KG)) / (HEAVY_KG - NO_SPRINT_KG));
}

/** Running is for loads under 5 kg. */
export function canSprint(massKg: number): boolean {
  return sane(massKg) < NO_SPRINT_KG;
}

/** The share of the look sensitivity kept (turning with a load): 1 up to 2 kg, 0.55 at 15 kg. */
export function carryTurnFactor(massKg: number): number {
  return 1 - 0.45 * carryLoad(massKg);
}

/** Acceleration (m/s²) of the walk with a load; Infinity (no limit) while light. */
export function carryAccel(massKg: number): number {
  massKg = sane(massKg);
  if (massKg <= LIGHT_KG) return Infinity;
  return 12 - 9 * clamp((massKg - LIGHT_KG) / (HEAVY_KG - LIGHT_KG), 0, 1);
}

/** Braking is easier than speeding up. */
const BRAKE = 1.5;

/**
 * Moves the velocity (`vel`, x and z) towards the wanted one by at most `accel`·dt (`BRAKE`× when
 * slowing down): a load does not reach its pace in one step. Infinite accel: the wanted velocity.
 */
export function approachVelocity(
  vel: [number, number],
  wantX: number,
  wantZ: number,
  accel: number,
  dt: number,
): void {
  if (!Number.isFinite(accel) || dt <= 0) {
    vel[0] = wantX;
    vel[1] = wantZ;
    return;
  }
  const dx = wantX - vel[0];
  const dz = wantZ - vel[1];
  const gap = Math.hypot(dx, dz);
  const slowing = Math.hypot(wantX, wantZ) < Math.hypot(vel[0], vel[1]);
  const reach = accel * (slowing ? BRAKE : 1) * dt;
  if (gap <= reach) {
    vel[0] = wantX;
    vel[1] = wantZ;
  } else {
    vel[0] += (dx / gap) * reach;
    vel[1] += (dz / gap) * reach;
  }
}

/** The camera's deepest dip (m) at a footfall: 0 up to 2 kg, 3.5 cm at 15 kg. */
export function stepDepth(massKg: number): number {
  return 0.035 * carryLoad(massKg);
}

/** A walking pace (config's 2.2 m/s): the step's dip and the hands' swing reach their size here. */
const WALK = 2.2;

/**
 * How far (m) the camera is down at gait `phase` (the legs' swing, rad) and `speed`: deepest as a
 * foot comes down (phase π/2 and 3π/2: sin²), none standing. Smooth, so no jump.
 */
export function stepDip(phase: number, speed: number, massKg: number): number {
  const depth = stepDepth(massKg);
  if (depth === 0) return 0;
  const s = Math.sin(phase);
  return depth * s * s * clamp(speed / WALK, 0, 1);
}

/** A footstep's gain factor: 1 up to 2 kg, 1.6 at 15 kg. */
export function stepGain(massKg: number): number {
  return 1 + 0.6 * carryLoad(massKg);
}

/** The hand's offset from its resting hold point, in the view's frame (m). */
export interface CarryPose {
  /** Mass (kg) of what is held right now, 0 with empty hands: the footsteps follow this. */
  heldKg: number;
  /** Mass (kg) of what is held (kept while the arms rise again after it), 0 with empty hands. */
  massKg: number;
  /** To the right of the view. */
  right: number;
  /** Up. */
  up: number;
  /** Ahead (along the heading). */
  forward: number;
  /** The swing's velocity (m/s) in the same frame: the hold drive carries the object with it. */
  vRight: number;
  vUp: number;
  vForward: number;
  /** How far (m) the arms are lowered, eased: a load carried low in both hands. */
  lower: number;
  /** The camera's dip (m) at this frame's footfall. */
  dip: number;
  /** 0…1: bending to set a heavy object down. */
  stoop: number;
  /** The object just set down that shivers (`settleShake`), its mass, and s since; or null. */
  shakeId: string | null;
  shakeKg: number;
  shakeT: number;
}

export function createCarryPose(): CarryPose {
  return {
    heldKg: 0,
    massKg: 0,
    right: 0,
    up: 0,
    forward: 0,
    vRight: 0,
    vUp: 0,
    vForward: 0,
    lower: 0,
    dip: 0,
    stoop: 0,
    shakeId: null,
    shakeKg: 0,
    shakeT: 0,
  };
}

/** Seconds a set-down's shiver lasts. */
export const SHAKE_S = 0.8;

/** Advances the shiver by `dt`; it ends (id null) after SHAKE_S. */
export function stepShake(pose: CarryPose, dt: number): void {
  if (pose.shakeId === null) return;
  pose.shakeT += dt;
  if (pose.shakeT >= SHAKE_S) pose.shakeId = null;
}

/** How far (m) the arms hang lower, as a load grows: 0 up to 2 kg, 0.3 m from 8 kg. */
export function armLower(massKg: number): number {
  return 0.3 * smooth((sane(massKg) - LIGHT_KG) / 6);
}

/** AFFORDANCE: the hand's swing at a walk: up/down (per step), along and across (per stride). */
const SWING_UP = 0.012;
const SWING_FORWARD = 0.03;
const SWING_SIDE = 0.012;

/**
 * The hand's swing at gait `phase` and `speed`, written to `pose`: it bobs down at each footfall,
 * swings along the heading once per stride and sways across it, more when running, damped by the
 * load (both hands steady a heavy one). The same hand moves the object, so it stays in the hand.
 */
export function swingHand(pose: CarryPose, phase: number, speed: number, massKg: number): void {
  massKg = sane(massKg);
  if (massKg <= 0) {
    pose.right = 0;
    pose.up = 0;
    pose.forward = 0;
    pose.vRight = 0;
    pose.vUp = 0;
    pose.vForward = 0;
    return;
  }
  const size =
    clamp(speed / WALK, 0, 1) * (1 + 0.8 * runShare(speed)) * (1 - 0.7 * carryLoad(massKg));
  pose.up = SWING_UP * size * Math.cos(2 * phase);
  pose.forward = SWING_FORWARD * size * Math.sin(phase);
  pose.right = SWING_SIDE * size * Math.cos(phase);
  // The phase turns at π per STRIDE of travel: the swing's rate of change (the size varies slowly).
  const rate = (speed * Math.PI) / STRIDE;
  pose.vUp = -2 * rate * SWING_UP * size * Math.sin(2 * phase);
  pose.vForward = rate * SWING_FORWARD * size * Math.cos(phase);
  pose.vRight = -rate * SWING_SIDE * size * Math.sin(phase);
}

/** AFFORDANCE: seconds the arms take to lower or lift (1 − 1/e of the way). */
const LOWER_EASE_S = 0.25;
/** AFFORDANCE: seconds the stoop takes to come and go. */
const STOOP_EASE_S = 0.3;

/** One frame of the pose: the swing from the gait, the arms eased down for a load. */
export function updateCarryPose(
  pose: CarryPose,
  massKg: number,
  phase: number,
  speed: number,
  stoopWanted: boolean,
  dt: number,
): void {
  massKg = sane(massKg);
  pose.heldKg = massKg;
  if (massKg > 0) pose.massKg = massKg;
  else if (pose.lower < 0.001) pose.massKg = 0;
  swingHand(pose, phase, speed, massKg);
  pose.dip = stepDip(phase, speed, massKg);
  if (dt > 0) {
    pose.lower += (armLower(massKg) - pose.lower) * (1 - Math.exp(-dt / LOWER_EASE_S));
    if (pose.lower < 0.0005 && massKg <= 0) pose.lower = 0;
    pose.stoop += ((stoopWanted ? 1 : 0) - pose.stoop) * (1 - Math.exp(-dt / STOOP_EASE_S));
    if (pose.stoop < 0.001) pose.stoop = 0;
  }
}

/** The stoop's reach (m, the eye's lean along the view) at 1. */
export const STOOP_REACH = 0.3;

/** A heavy object's set-down: the table shivers (m, vertical, `t` s after) and settles. */
export function settleShake(t: number, massKg: number): number {
  const load = carryLoad(massKg);
  if (load === 0 || t < 0) return 0;
  return 0.002 * load * Math.exp(-t / 0.12) * Math.sin(2 * Math.PI * 14 * t);
}

/** The swing's velocity in the world (m/s) for the view of heading `yaw`, written to `out`. */
export function carryVelocity(pose: Readonly<CarryPose>, yaw: number, out: Vec3): Vec3 {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  out[0] = cos * pose.vRight - sin * pose.vForward;
  out[1] = pose.vUp;
  out[2] = -sin * pose.vRight - cos * pose.vForward;
  return out;
}

/** Moves `out` (a hold point) by the pose's swing and lowering, in the view of heading `yaw`. */
export function applyCarry(
  pose: Readonly<CarryPose>,
  yaw: number,
  out: Vec3,
  lowered = true,
): Vec3 {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  out[0] += cos * pose.right - sin * pose.forward;
  out[1] += pose.up - (lowered ? pose.lower : 0);
  out[2] += -sin * pose.right - cos * pose.forward;
  return out;
}
