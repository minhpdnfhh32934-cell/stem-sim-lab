/**
 * What the ripple tank of "Giao thoa sóng hai nguồn" draws (pure, no three.js; tested against the
 * model and the engine): the 2D view's region on a tank `TANK` wide, its height at every point
 * u/(2a) = ½[cos(ω₁t − k₁r₁) + cos(ω₂t − k₂r₂)] from the model's `waveAt`, enlarged by a round factor.
 * Too fine a wave never shows false fringes: its shading, reckoned for every pixel, leaves out what the
 * pixels cannot show (`FADE` in water.ts), and past `surfaceGrid` the whole water is drawn flat.
 */
import type { WorldBounds } from '../types';
import { roundFactor } from '../wave/waveScale';
import { waveAt, type Source } from './model';

/** Points per wavelength the grid aims for, and the fewest it accepts. */
export const PER_LAMBDA = 6;
export const MIN_PER_LAMBDA = 4;

/** Width of the water in the tank (m of the picture). */
export const TANK = 0.72;
/** A crest of 2a: this share of the wavelength, and never more than this share of the view. */
const STEEP = 0.1;
const HIGHEST = 0.025;

/**
 * λ as a share of the view's width under which the opening picture of a laptop's stage, one pixel per
 * CSS pixel, leaves out some of the waves (`FAINT_SIZE`) or of the lines on S₁S₂ (`CROWDED_SIZE`):
 * the page says so.
 */
export const FAINT_SIZE = 0.04;
export const CROWDED_SIZE = 0.065;

export interface Grid {
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  step: number;
}

/** The surface grid over `view` for the shortest wavelength, at most `maxCells` per side. */
export function surfaceGrid(view: WorldBounds, lambdaMin: number, maxCells: number): Grid | null {
  const w = view.xMax - view.xMin;
  const h = view.yMax - view.yMin;
  if (!(lambdaMin > 0) || !(w > 0) || !(h > 0)) return null;
  const longest = Math.max(w, h);
  if (longest / (lambdaMin / MIN_PER_LAMBDA) > maxCells) return null;
  const step = Math.max(lambdaMin / PER_LAMBDA, longest / maxCells);
  return {
    nx: Math.ceil(w / step),
    ny: Math.ceil(h / step),
    x0: view.xMin,
    y0: view.yMin,
    step,
  };
}

/** Metres of the picture for one metre of the lesson. */
export const sceneScale = (view: WorldBounds) => TANK / (view.xMax - view.xMin);

/** The tallest crest worth drawing for this wavelength (metres of the lesson). */
export const crestRoom = (view: WorldBounds, lambdaMin: number) =>
  Math.min(STEEP * lambdaMin, HIGHEST * (view.xMax - view.xMin));

/** How many times higher the water is drawn: a crest of 2a fills the room it has. */
export const riseScale = (view: WorldBounds, lambdaMin: number, a: number) =>
  roundFactor(crestRoom(view, lambdaMin) / (2 * a));

/**
 * Cells along x and y of the moving mesh: ten per wavelength, at most `most` in all. None when that
 * leaves under 4 per wavelength: the mesh stays flat and only its shading, reckoned for every pixel,
 * shows the waves (they are a millimetre high there).
 */
export function meshCells(
  view: WorldBounds,
  lambdaMin: number,
  most: number,
): { nx: number; ny: number } | null {
  const w = view.xMax - view.xMin;
  const h = view.yMax - view.yMin;
  const step = Math.min(w / 24, Math.max(lambdaMin / 10, Math.sqrt((w * h) / most)));
  if (step > lambdaMin / MIN_PER_LAMBDA) return null;
  return { nx: Math.floor(w / step), ny: Math.floor(h / step) };
}

/** u/(2a) at (x, y) and time t: the two waves of `waveAt` with amplitude ½ each. */
export function heightAt(s1: Source, s2: Source, x: number, y: number, t: number): number {
  const r1 = Math.hypot(x - s1.x, y - s1.y);
  const r2 = Math.hypot(x - s2.x, y - s2.y);
  return waveAt(s1, 0.5, r1, t) + waveAt(s2, 0.5, r2, t);
}
