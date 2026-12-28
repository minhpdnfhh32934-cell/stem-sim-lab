/**
 * How the bench of "Sóng dừng trên dây" draws the string (pure, no three.js; tested against the
 * model): its real length when that fits the bench, else a drawn length with a rule that reads the
 * true one; the height enlarged (or shrunk) by a round factor; the weights that make the tension.
 */
import { MAX_LOOPS, waveOf, type StandingInput } from './engine';
import type { Wave } from './model';
import { roundFactor } from './waveScale';

/** The shortest and the longest string on the bench (m of the picture). */
export const SHORTEST = 0.6;
export const LONGEST = 2;

export const drawnLength = (q: StandingInput) => Math.min(LONGEST, Math.max(SHORTEST, q.L));

/**
 * Metres of the picture for one metre of the lesson: 1 when the string fits the bench, and for a
 * length that is none (0 or negative, from a typed problem or a file).
 */
export const sceneScale = (q: StandingInput) => (q.L > 0 ? drawnLength(q) / q.L : 1);

/** The wave the bench shows; null (a string at rest) without one, or past the loops SimLab draws. */
export const drawnWave = (q: StandingInput): Wave | null =>
  (q.n ?? 0) <= MAX_LOOPS ? waveOf(q) : null;

/**
 * How many times taller the swing is drawn: antinodes up to 12 % of the string (as in 2D) and up to
 * 0,6 of a loop's length, so that twenty loops stay loops; under 1 for a swing longer than its loop.
 */
export const riseScale = (q: StandingInput) =>
  roundFactor(Math.min(0.12 * q.L, (0.6 * q.L) / (q.n ?? 1)) / (2 * q.A));

/**
 * The slotted weights whose sum is the tension F (N), the heaviest first: a 2 · 1 · 5 set as in a
 * school's box, at most `MOST` of them; the last one takes what is left, so that they always add up.
 * Never under four: the heaviest is halved until there are, so that they look like a stack.
 */
const MOST = 5;
const FEWEST = 4;
export function weightsOf(F: number): number[] {
  const out: number[] = [];
  let left = F;
  while (left > 1e-6 * F && out.length < MOST - 1) {
    const w = roundFactor(left);
    // One heavy weight is drawn as several: 5 = 2 + 2 + 1.
    const next =
      Number((w / 10 ** Math.floor(Math.log10(w) + 1e-9)).toFixed(0)) === 5 ? 0.4 * w : w;
    out.push(next);
    left -= next;
  }
  if (left > 1e-6 * F) out.push(left);
  out.sort((a, b) => b - a);
  while (out.length > 0 && out.length < FEWEST) {
    const half = (out.shift() ?? 0) / 2;
    out.push(half, half);
    out.sort((a, b) => b - a);
  }
  return out;
}

/**
 * How many times larger than iron the weights are drawn: twice for a small tension, and past 500 N
 * (the slider's end) only as much iron as 500 N, or they would hang through the floor.
 */
export const weightScale = (F: number) => (F <= 10 ? 2 : Math.min(1, Math.cbrt(500 / F)));

/**
 * Size of a weight of `N` newtons (m), about that of an iron one (ρg ≈ 77 kN/m³; for the drawing
 * only) enlarged `scale` times: a flat disc, growing taller once it is as wide as the hanger allows.
 */
export function weightSize(N: number, scale = 1): { radius: number; height: number } {
  const volume = (N / 77e3) * scale ** 3;
  const radius = Math.min(0.07, Math.cbrt(volume / (0.35 * Math.PI)));
  return { radius, height: volume / (Math.PI * radius ** 2) };
}
