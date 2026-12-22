import type { ViewBobLevel } from '../../core/config';
import { clamp } from '../../core/math';
import type { StumbleState } from '../../game/GameState';
import { FALL_IMPACT_S, FALL_S } from './stumble';

/**
 * Taking damage from a fall (owner, 2026-12-10), pure and unit-tested: after slipping on a small
 * round object the back hits the floor (`FALL_IMPACT_S` into the fall) — a hard landing, never a
 * brace on a bench. From that moment the screen's edges pulse red and fade over about a second,
 * the view jolts the way the body fell, the picture blurs and splits its colours for an instant,
 * and getting up the view sways a little (the get-up itself is slower: `RISE_SLOW_S`). Only the
 * player's own view (the renderer and the HUD read these); the settings can turn it off
 * (`controls.hurtEffect`), and the motion in it follows the view bob's level.
 */

/** How long (s) after the impact the red edges take to fade. */
export const HURT_S = 1.1;
/** How long (s) the jolt, the blur and the colour split last after the impact. */
export const JOLT_S = 0.4;
export const BLUR_S = 0.45;
export const SPLIT_S = 0.35;
/** The jolt's size: this far (m) along the fall and this much (rad) of pitch, at its first swing. */
export const JOLT_M = 0.035;
export const JOLT_PITCH = 0.04;
/** The blur (CSS px) and the colour split (px) at the impact, at full strength. */
export const BLUR_PX = 3.5;
export const SPLIT_PX = 3;
/** Getting up: the view's sway (rad of roll), from sitting propped up (s into the fall) to standing. */
export const SWAY_RAD = 0.03;
export const SWAY_FROM = 2.35;

/** How much of the effect's motion (the jolt, the sway) the view bob's level lets through. */
export const hurtMotion = (level: ViewBobLevel): number =>
  level === 'full' ? 1 : level === 'reduced' ? 0.5 : 0;

/** One moment of the effect (written in place: per frame without allocation). */
export interface HurtFrame {
  /** The red at the screen's edges (0…1). */
  vignette: number;
  /** The view moved along the way the body fell (m), and pitched (rad). */
  jolt: number;
  kick: number;
  /** The picture's blur and colour split (px). */
  blur: number;
  split: number;
  /** The view's roll getting up (rad). */
  sway: number;
}

export function createHurtFrame(): HurtFrame {
  return { vignette: 0, jolt: 0, kick: 0, blur: 0, split: 0, sway: 0 };
}

/** How hard (0…1) a stumble hurts: a fall, harder the faster it ran (0.7…1); a brace not at all. */
export function hurtStrength(stumble: Readonly<StumbleState> | null): number {
  if (!stumble || stumble.kind !== 'fall') return 0;
  return 0.7 + 0.3 * clamp((stumble.speed - 2.75) / 1.75, 0, 1);
}

/** The red edges `s` s after the impact (0…1): in at once, two heartbeats' pulse, out in HURT_S. */
export function hurtVignette(s: number): number {
  if (s < 0 || s >= HURT_S) return 0;
  const attack = Math.min(1, s / 0.05);
  const fade = 1 - s / HURT_S;
  return attack * fade * fade * (0.75 + 0.25 * Math.cos(2 * Math.PI * 2 * s));
}

/** The jolt `s` s after the impact (−1…1 of its size): a quick swing, settling. */
export function hurtJolt(s: number): number {
  if (s < 0 || s >= JOLT_S) return 0;
  return Math.exp(-s / 0.09) * Math.sin(2 * Math.PI * 11 * s + Math.PI / 2) * (1 - s / JOLT_S);
}

/** How much of the blur or the split is left `s` s after the impact, over `span` s (0…1). */
export function hurtFade(s: number, span: number): number {
  if (s < 0 || s >= span) return 0;
  const u = 1 - s / span;
  return u * u;
}

/** The sway (−1…1) at `t` s into a fall: getting up, from SWAY_FROM to its end; none before. */
export function riseSway(t: number, duration = FALL_S): number {
  if (t <= SWAY_FROM || t >= duration) return 0;
  const u = (t - SWAY_FROM) / (duration - SWAY_FROM);
  return Math.sin(Math.PI * u) * Math.sin(2 * Math.PI * 0.9 * (t - SWAY_FROM));
}

/**
 * The effect for the player's stumble now (null: none), the motion in it × `motion` (the view
 * bob's level: 1 full, 0.5 reduced, 0 off). Written into `out`.
 */
export function sampleHurt(
  stumble: Readonly<StumbleState> | null,
  motion: number,
  out: HurtFrame,
): HurtFrame {
  const k = hurtStrength(stumble);
  if (!stumble || k <= 0) {
    out.vignette = out.jolt = out.kick = out.blur = out.split = out.sway = 0;
    return out;
  }
  const s = stumble.t - FALL_IMPACT_S;
  const jolt = hurtJolt(s) * k * motion;
  out.vignette = hurtVignette(s) * k;
  out.jolt = jolt * JOLT_M;
  out.kick = jolt * JOLT_PITCH;
  out.blur = hurtFade(s, BLUR_S) * BLUR_PX * k;
  out.split = hurtFade(s, SPLIT_S) * SPLIT_PX * k;
  out.sway = riseSway(stumble.t, stumble.duration) * SWAY_RAD * k * motion;
  return out;
}

// ---- a capacitor bursting near the player (owner, 2026-12-11) ----------------------------------

/** Within this distance (m) of a burst the player flinches; within BLAST_HURT_M it hurts. */
export const BLAST_FLINCH_M = 3;
export const BLAST_HURT_M = 0.7;

/**
 * How hard (0…1) the player flinches at a burst `distance` m from the eye: fully within 0.4 m,
 * falling off as 1/d (the bang's loudness) to nothing at BLAST_FLINCH_M.
 */
export function blastFlinch(distance: number): number {
  if (!(distance < BLAST_FLINCH_M)) return 0;
  const near = Math.min(1, 0.4 / Math.max(0.4, distance));
  return near * (1 - distance / BLAST_FLINCH_M);
}

/** The flinch `s` s after the bang (0…1 of its size): the head jerked at once, settling fast. */
export function blastJolt(s: number): number {
  if (s < 0 || s >= 0.5) return 0;
  return Math.exp(-s / 0.07) * Math.cos(2 * Math.PI * 7 * s) * (1 - s / 0.5);
}

/**
 * The hurt of a burst `distance` m from the eye, `s` s after it (none unless within BLAST_HURT_M:
 * hot electrolyte and shreds in the face), into `out` — the red edges and the blur only, lighter
 * than a fall's; no motion (the flinch is the camera's own). The settings decide whether it is shown.
 */
export function sampleBlastHurt(s: number, distance: number, out: HurtFrame): HurtFrame {
  const k = distance < BLAST_HURT_M ? 0.75 * (1 - distance / BLAST_HURT_M) : 0;
  out.jolt = out.kick = out.sway = 0;
  out.vignette = k > 0 ? hurtVignette(s) * k : 0;
  out.blur = k > 0 ? hurtFade(s, BLUR_S) * BLUR_PX * k : 0;
  out.split = k > 0 ? hurtFade(s, SPLIT_S) * SPLIT_PX * k : 0;
  return out;
}
