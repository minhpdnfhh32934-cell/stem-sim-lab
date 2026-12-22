import { VIEW_BOB_LEVELS, type ViewBobLevel } from '../../core/config';
import { runShare } from './gait';

/**
 * The view's bob and sway with the steps (owner, 2026-12-08): the head rises and falls twice a
 * stride (lowest as a foot comes down, highest over the standing leg) and sways once a stride
 * towards the standing foot, more running than walking. Drawing only: the renderer adds it to the
 * camera; the player's position, yaw, pitch and every aim or interaction ray stay at the unbobbed
 * eye. Pure, per frame without allocation.
 *
 * In time with the gait (`gait.ts`): its phase turns π per step, a foot down at π/2 (left) and
 * 3π/2 (right). Measured head motion: about 4–5 cm up and down walking, 2–3 cm side to side; the
 * defaults are a little under that (the eye steadies itself), about twice that running.
 */

// The settings' levels (full, reduced, off) live in core, where persistence reads them too.
export { VIEW_BOB_LEVELS, type ViewBobLevel };

/** How much of the bob each level draws. */
export const BOB_SCALE: Readonly<Record<ViewBobLevel, number>> = { full: 1, reduced: 0.4, off: 0 };

/** Half the rise and fall (m), walking and running. */
export const WALK_BOB = 0.016;
export const RUN_BOB = 0.032;
/** Half the sway side to side (m). */
export const WALK_SWAY = 0.01;
export const RUN_SWAY = 0.016;
/** The view's roll with the sway (rad) and its nod with the steps (rad). */
export const WALK_ROLL = 0.004;
export const RUN_ROLL = 0.009;
export const WALK_NOD = 0.003;
export const RUN_NOD = 0.007;
/** The walking speed (m/s) at which the walk's bob is full (config player.walkSpeed). */
export const FULL_WALK_SPEED = 2.2;
/** How fast (1/s) the bob's size follows the speed: in and out over a step, never at once. */
export const BOB_EASE = 6;

/** The bob this frame: offsets in the view's own frame (m, rad). */
export interface BobOffset {
  /** Up (m). */
  y: number;
  /** To the right (m). */
  x: number;
  /** Roll (rad, positive tips the view's top to the left, as three's rotation.z). */
  roll: number;
  /** Nod (rad, added to the pitch). */
  pitch: number;
}

/** How big the bob is at `speed` (m/s): 0 standing … 1 at a walk, the run's share beyond. */
export function bobAmount(speed: number): { walk: number; run: number } {
  const walk = Math.min(1, Math.max(0, speed) / FULL_WALK_SPEED);
  return { walk, run: runShare(speed) };
}

/** The bob at gait phase `phase` for sizes `walk` (0…1) and `run` (0…1) scaled by `scale`. */
export function bobAt(
  phase: number,
  walk: number,
  run: number,
  scale: number,
  out: BobOffset,
): BobOffset {
  const mix = (a: number, b: number) => (a * walk + (b - a) * run) * scale;
  // Lowest as a foot comes down (π/2, 3π/2): cos 2φ = −1 there; highest over the standing leg.
  const twice = Math.cos(2 * phase);
  // Over the standing foot: the left at π/2 (sway left, −x), the right at 3π/2.
  const once = -Math.sin(phase);
  out.y = mix(WALK_BOB, RUN_BOB) * twice;
  out.x = mix(WALK_SWAY, RUN_SWAY) * once;
  // Rolls into the sway a little (the top of the view towards the standing side).
  out.roll = -mix(WALK_ROLL, RUN_ROLL) * once;
  // Nods down as the foot lands (the head's own pitch follows the rise a step behind).
  out.pitch = mix(WALK_NOD, RUN_NOD) * Math.sin(2 * phase);
  return out;
}

/**
 * The bob as drawn: its size eased towards what the speed asks (a stop, a jump, a climb fade it
 * out over a step, never at once), its shape from the gait's phase.
 */
export class ViewBob {
  readonly offset: BobOffset = { y: 0, x: 0, roll: 0, pitch: 0 };
  private walk = 0;
  private run = 0;

  /**
   * One frame: `phase` and `speed` the gait's, `stepping` whether the feet walk now (on the
   * ground, not climbing, seated or down), `level` the setting.
   */
  update(
    dt: number,
    phase: number,
    speed: number,
    stepping: boolean,
    level: ViewBobLevel,
  ): BobOffset {
    const want = stepping ? bobAmount(speed) : null;
    const k = 1 - Math.exp(-BOB_EASE * Math.max(0, dt));
    this.walk += ((want?.walk ?? 0) - this.walk) * k;
    this.run += ((want?.run ?? 0) - this.run) * k;
    return bobAt(phase, this.walk, this.run, BOB_SCALE[level], this.offset);
  }

  /** At rest at once (a scene change: nothing walked into it). */
  reset(): void {
    this.walk = 0;
    this.run = 0;
    this.offset.y = 0;
    this.offset.x = 0;
    this.offset.roll = 0;
    this.offset.pitch = 0;
  }
}
