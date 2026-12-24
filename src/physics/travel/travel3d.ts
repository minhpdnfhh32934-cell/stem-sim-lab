/**
 * How the bench of "Sóng cơ: sóng ngang, sóng dọc" draws the wave (pure, no three.js; tested against
 * the model): the drawn length of Ox (`viewLength`, up to hundreds of metres) is shrunk or enlarged to
 * a rope `LENGTH` long, and the displacements are enlarged on top of that by a round factor.
 */
import { roundFactor } from '../wave/waveScale';
import { shiftScale, viewLength } from './draw';
import { KIND, displacement, wavelength, type Travel } from './model';

/** The rope or the spring on the bench (m of the picture). */
export const LENGTH = 1.8;

/** Metres of the picture for one metre of the lesson. */
export const sceneScale = (q: Travel) => LENGTH / viewLength(q);

/**
 * How many times the displacements are enlarged. Transverse: the 2D picture's rule (crests up to 8 %
 * of the drawn length), but never higher than 0,3 λ, or a rope with many waves would fold on itself;
 * under 1 when the amplitude is far longer than the wave. Longitudinal: the 2D picture's; for an
 * amplitude the lesson refuses (2πA/λ ≥ 1) shrunk to the same 2πA/λ ≤ 0,6, or the crank would
 * outgrow the room.
 */
export function riseScale(q: Travel): number {
  if (q.kind === KIND.transverse)
    return roundFactor(Math.min(0.08 * viewLength(q), 0.3 * wavelength(q)) / q.A);
  const kA = (2 * Math.PI * q.A) / wavelength(q);
  return kA >= 1 ? roundFactor(0.6 / kA) : shiftScale(q);
}

/** How far the part of rest place x is drawn from it at time t, in the picture (m). */
export const drawnShift = (q: Travel, x: number, t: number) =>
  displacement(q, x, t) * riseScale(q) * sceneScale(q);
