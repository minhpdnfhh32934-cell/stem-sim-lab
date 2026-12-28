/**
 * What the 3D view of "Cường độ dòng điện" draws (pure, no three.js; tested): a piece of the
 * wire four diameters long (to scale, as in 2D), enlarged to a model on the bench, fixed positive ions, and free electrons that
 * drift against the current by the engine's distance s (`WR.s`, at the model's real drift speed)
 * — the same rule as the 2D picture, wrapped round the piece. Each dot stands for very many
 * electrons; where they sit across the section is illustration.
 */
import { jitter } from '../common/jitter';
import { lengthOf } from './model';

export const ELECTRONS = 60;
/** Ions: slices along the wire, each one ion in the middle of six, turned from slice to slice. */
export const ION_COLS = 14;
export const ION_RING = 6;

export const wireLength = (d: number) => lengthOf(d);

/** x of electron k after the electrons drifted s (m) against the current (in [0, Lw)). */
export function electronX(k: number, s: number, Lw: number): number {
  const x0 = jitter(k, 1) * Lw;
  return (((x0 - s) % Lw) + Lw) % Lw;
}

/** Where electron k sits across the wire (y, z), within 0,76 of the radius r. */
export function electronYZ(k: number, r: number): [number, number] {
  const rho = 0.76 * r * Math.sqrt(jitter(k, 2));
  const phi = 2 * Math.PI * jitter(k, 3);
  return [rho * Math.cos(phi), rho * Math.sin(phi)];
}

/** Where the ions stand in a piece Lw long of radius r: [x in (0, Lw), y, z]. */
export function ionSpots(Lw: number, r: number): [number, number, number][] {
  return Array.from({ length: ION_COLS }, (_, i) => {
    const x = ((i + 0.5) * Lw) / ION_COLS;
    const ring = Array.from({ length: ION_RING }, (_, j): [number, number, number] => {
      const phi = (2 * Math.PI * (j + (i % 2) / 2)) / ION_RING;
      return [x, 0.62 * r * Math.cos(phi), 0.62 * r * Math.sin(phi)];
    });
    return [[x, 0, 0] as [number, number, number], ...ring];
  }).flat();
}

/** Electrons that leave a trail: the crowd's slow common drift is followed on them. */
export const TRAILS = 6;
/** A trail is the way the electron has come in this time (s of the lesson), at most this share of the piece. */
const TRAIL_TIME = 5;
const TRAIL_MAX = 0.12;

/** The electrons nearest to the front of the opened wire, where nothing hides them. */
export const trailed = (r: number): number[] =>
  Array.from({ length: ELECTRONS }, (_, k) => k)
    .sort((a, b) => electronYZ(b, r)[1] - electronYZ(a, r)[1])
    .slice(0, TRAILS);

/**
 * Length of the trail of an electron at x (m of the real wire) that has drifted s at speed v, as
 * drawn: it lies on the side the electron came from and ends at the piece's end or at the start.
 */
export const trailLength = (x: number, s: number, v: number, Lw: number): number =>
  Math.max(0, Math.min(s, v * TRAIL_TIME, TRAIL_MAX * Lw, Lw - x));

/** Diameter of the model on the bench (m): the real wire is a few millimetres thick at most. */
export const MODEL_D = 0.16;
/** How many times the real wire is enlarged. */
export const enlargement = (d: number) => MODEL_D / d;

/** Fastest drift one can still follow, in lengths of the piece per second. */
const FOLLOW = 0.4;
/**
 * How many times slower than real the drift is drawn: 1 (the real speed, enlarged like the wire)
 * for any ordinary wire, else the power of ten that brings it within `FOLLOW`. Faster, the dots
 * would seem to stand still or run backwards from one picture to the next.
 */
export function slowdown(v: number, Lw: number): number {
  const rate = v / Lw / FOLLOW;
  return rate > 1 ? 10 ** Math.ceil(Math.log10(rate) - 1e-9) : 1;
}
