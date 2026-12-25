/**
 * What the 3D view of "Các định luật của khí lí tưởng" draws (pure, no three.js; tested against
 * the model): the same amount of gas in two cylinders, state 1 and the state on its way to 2. The
 * gas column is as tall as V (to scale between the two), the arrow pressing on each piston as long
 * as p, and the particles move as fast as the rms speed allows, ∝ √T (Bài 12: ½mv² ∝ T). Both
 * cylinders hold the same number of particles: n = pV/RT is the same in both states.
 */
import type { GasState } from './model';

/** Particles drawn per cylinder (illustration of the same amount of gas). */
export const PARTICLES = 90;

export interface Cylinder3D {
  state: GasState;
  /** Gas column height, piston arrow length and particle speed, as shares of the larger state's. */
  height: number;
  push: number;
  speed: number;
}

/**
 * State 1 and the state on screen (`now`, on the way to state 2). The scale is the same all the way:
 * the largest values of states 1, 2 and the intermediate one of a general change (`mid`).
 */
export function gas3d(
  s1: GasState,
  s2: GasState | null,
  now: GasState | null = s2,
  mid: GasState | null = null,
): Cylinder3D[] {
  const all = [s1, s2, mid].filter((s) => s !== null);
  const vMax = Math.max(...all.map((s) => s.V));
  const pMax = Math.max(...all.map((s) => s.p));
  const tMax = Math.max(...all.map((s) => s.T));
  return [s1, now]
    .filter((s) => s !== null)
    .map((state) => ({
      state,
      height: state.V / vMax,
      push: state.p / pMax,
      speed: Math.sqrt(state.T / tMax),
    }));
}

export interface DialScale {
  /** What a printed 1 stands for: `unit` × 10^`exp`, in the quantity's own unit. */
  one: number;
  exp: number;
  /** The last printed number and the distance of two numbers. */
  top: number;
  step: number;
}

/**
 * The scale of an instrument that has to read up to `max` (> 0): a whole step of 1, 2 or 5 and four
 * to ten of them; very small and very large quantities are printed with a power of ten.
 */
export function dialScale(max: number, unit = 1): DialScale {
  const x = max / unit;
  const exp = x >= 0.01 && x < 1e4 ? 0 : Math.floor(Math.log10(x));
  const m = x / 10 ** exp;
  const size = 10 ** Math.floor(Math.log10(m));
  const lead = m / size;
  const step = size * (lead > 5 ? 1 : lead > 2 ? 0.5 : 0.2);
  return { one: unit * 10 ** exp, exp, step, top: step * Math.ceil(m / step - 1e-9) };
}
