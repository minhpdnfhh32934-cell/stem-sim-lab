/**
 * What the 3D view of "Orbital nguyên tử hydrogen" draws (pure, no three.js; tested against the
 * model): a cloud of points sampled from |ψ|² of the lesson's own exact hydrogen orbital
 * (`psi`), inside the cube whose half side holds 99 % of the probability (`radiusContaining`). Denser points = higher probability of finding the electron there; each
 * point keeps the sign of ψ (the 2D picture's colours). Not a path of the electron. The sample is
 * seeded, so the same orbital always gives the same picture.
 */
import { rng } from '../particles/gas';
import { psi, radial, radiusContaining, type RealOrbital } from './hydrogen';

export interface Cloud {
  /** x, y, z of each point (a₀) and the sign of ψ there (+1 / −1). */
  points: Float32Array;
  signs: Int8Array;
  count: number;
  /** Half the side of the sampling cube (a₀). */
  extent: number;
}

/** The point of the orbital's 2D slice at (u to the right, v up), a₀. */
export const inPlane = (o: RealOrbital, u: number, v: number): [number, number, number] => {
  if (o.plane === 'x=y') return [u * Math.SQRT1_2, u * Math.SQRT1_2, v];
  return o.plane === 'xz' ? [u, 0, v] : o.plane === 'xy' ? [u, v, 0] : [0, u, v];
};

/** Draws distances from the nucleus up to `rMax`, from R²·r^`power` (the inverse of its integral). */
function radii(n: number, l: number, rMax: number, power: 1 | 2): (u: number) => number {
  const STEPS = 4000;
  const dr = rMax / STEPS;
  const f = (r: number) => radial(n, l, r) ** 2 * r ** power;
  const sum = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i++)
    sum[i] = (sum[i - 1] ?? 0) + ((f((i - 1) * dr) + f(i * dr)) / 2) * dr;
  return (u) => {
    const want = u * (sum[STEPS] ?? 0);
    let [lo, hi] = [0, STEPS];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((sum[mid] ?? 0) < want) lo = mid;
      else hi = mid;
    }
    const [a, b] = [sum[lo] ?? 0, sum[hi] ?? 0];
    return (lo + (b > a ? (want - a) / (b - a) : 0)) * dr;
  };
}

/**
 * Positions measured in the plane of the 2D slice: points of the plane sampled from |ψ|² there,
 * each with the sign of ψ, inside the square of half side `extent`. Seeded, as the cloud. Distance
 * and direction are drawn apart (ψ = R·Y), so every point asked for is found, however large |ψ|² is
 * at the nucleus.
 */
export function sampleSlice(
  n: number,
  orbital: RealOrbital,
  count: number,
  extent: number,
  seed = 7,
): { u: Float32Array; v: Float32Array; signs: Int8Array; count: number } {
  const rnd = rng(seed);
  const Y = (a: number) => orbital.angular(...inPlane(orbital, Math.cos(a), Math.sin(a)));
  let max = 0;
  for (let i = 0; i < 720; i++) max = Math.max(max, Y((i * Math.PI) / 360) ** 2);
  max *= 1.05;
  const radius = radii(n, orbital.l, Math.SQRT2 * extent, 1);
  const [us, vs, signs] = [new Float32Array(count), new Float32Array(count), new Int8Array(count)];
  let k = 0;
  while (max > 1e-12 && k < count) {
    const a = 2 * Math.PI * rnd();
    if (rnd() * max >= Y(a) ** 2) continue;
    const r = radius(rnd());
    const [u, v] = [r * Math.cos(a), r * Math.sin(a)];
    if (Math.abs(u) > extent || Math.abs(v) > extent) continue;
    us[k] = u;
    vs[k] = v;
    signs[k] = psi(n, orbital, ...inPlane(orbital, u, v)) >= 0 ? 1 : -1;
    k++;
  }
  return { u: us, v: vs, signs, count: k };
}

/** Points per tier (medium, high); Low shows the 2D slice. */
export const CLOUD_POINTS = { low: 2000, medium: 4000, high: 8000 } as const;

export function sampleCloud(n: number, orbital: RealOrbital, count: number, seed = 7): Cloud {
  const extent = radiusContaining(n, orbital.l, 0.99);
  const rnd = rng(seed);
  /** A direction, every one as likely. */
  const direction = (): [number, number, number] => {
    const z = 2 * rnd() - 1;
    const a = 2 * Math.PI * rnd();
    const s = Math.sqrt(1 - z * z);
    return [s * Math.cos(a), s * Math.sin(a), z];
  };
  let max = 0;
  for (let i = 0; i < 20000; i++) max = Math.max(max, orbital.angular(...direction()) ** 2);
  max *= 1.05;
  const radius = radii(n, orbital.l, Math.sqrt(3) * extent, 2);
  const points = new Float32Array(count * 3);
  const signs = new Int8Array(count);
  let k = 0;
  while (k < count) {
    const d = direction();
    if (rnd() * max >= orbital.angular(...d) ** 2) continue;
    const r = radius(rnd());
    const [x, y, z] = [r * d[0], r * d[1], r * d[2]];
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > extent) continue;
    points.set([x, y, z], 3 * k);
    signs[k] = psi(n, orbital, x, y, z) >= 0 ? 1 : -1;
    k++;
  }
  return { points, signs, count: k, extent };
}
