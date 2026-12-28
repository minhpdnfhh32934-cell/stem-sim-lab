/**
 * Cut-open bodies of the cell and virus pictures, as in a school's plastic cell model: half a ball,
 * capsule or rounded box whose wall shows its thickness at the cut, and the dished surface of what
 * fills it. Geometry only (no colours): a vertex carries a grey shade (`color`, multiplied into the
 * material's colour) for the layers at the cut and for soft contact shadows. All of it is
 * illustration; sizes come from the caller. The cut faces +z; the caller turns the whole.
 */
import * as THREE from 'three';
import type { Vec3 } from '../numbers';

/** A capsule along x, an ellipsoid or a box with rounded edges. */
export type BodyShape = 'capsule' | 'sphere' | 'box';

export interface Body {
  shape: BodyShape;
  /** Half extents: capsule [half length incl. caps, radius, radius]. */
  half: Vec3;
  /** Turn of the whole body around the cut's normal (rad), made by the caller that places it. */
  yaw?: number;
}

/** The rounded box is |x|ᵖ + |y|ᵖ + |z|ᵖ = 1. */
const BOX_POWER = 8;
const TAU = Math.PI * 2;

/** The body's surface, grown by g, in the direction (dx, dy, dz) (a unit vector). */
export function surfaceAt(b: Body, g: number, dx: number, dy: number, dz: number): Vec3 {
  const [hx, hy, hz] = [b.half[0] + g, b.half[1] + g, b.half[2] + g];
  if (b.shape === 'capsule') return [hy * dx + Math.sign(dx) * (hx - hy), hy * dy, hy * dz];
  const k =
    b.shape === 'sphere'
      ? 1
      : (Math.abs(dx) ** BOX_POWER + Math.abs(dy) ** BOX_POWER + Math.abs(dz) ** BOX_POWER) **
        (-1 / BOX_POWER);
  return [hx * k * dx, hy * k * dy, hz * k * dz];
}

/** The surface at `phi` around z and `theta` up from the bottom (−z). */
const polar = (b: Body, g: number, phi: number, theta: number): Vec3 => {
  const s = Math.sin(theta);
  // Exactly 0 on the axes: a capsule's straight part has its middle there.
  const c = Math.cos(phi);
  return surfaceAt(b, g, Math.abs(c) < 1e-9 ? 0 : s * c, s * Math.sin(phi), -Math.cos(theta));
};

/** The angle up from the bottom at which the surface reaches the height z. */
function thetaAt(b: Body, g: number, phi: number, z: number): number {
  let lo = 0;
  let hi = Math.PI;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (polar(b, g, phi, mid)[2] < z) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Where the surface grown by g passes the height z, at `phi` around the cut. */
export const rimAt = (b: Body, g: number, phi: number, z: number): Vec3 =>
  polar(b, g, phi, thetaAt(b, g, phi, z));

/** An edge of the cut through a ball's wall: its distance from the middle, and its height. */
export type Rim = readonly [radius: number, height: number];

const inside = new THREE.Vector3();
const way = new THREE.Vector3();
/**
 * Whether the viewer sees a point inside a cut-open ball (middle: the origin, `out`: out of the cut)
 * over its wall: the way there crosses the wall's inner and outer side above the cut (`rims`).
 */
export function seenOverWall(
  from: Vec3,
  viewer: THREE.Vector3,
  out: THREE.Vector3,
  rims: readonly Rim[],
): boolean {
  way.copy(viewer).sub(inside.fromArray(from)).normalize();
  const b = inside.dot(way);
  const [z, up] = [inside.dot(out), way.dot(out)];
  for (const [r, height] of rims) {
    const t = Math.sqrt(b * b + r * r - inside.lengthSq()) - b;
    // Also not when the way never comes to that side (NaN).
    if (!(z + t * up > height)) return false;
  }
  return true;
}

/** Below 0 inside the body grown by g, 0 on its surface (`surfaceAt`), above 0 outside. */
function outBy(b: Body, g: number, x: number, y: number, z: number): number {
  const [hx, hy, hz] = [b.half[0] + g, b.half[1] + g, b.half[2] + g];
  if (b.shape === 'capsule') return Math.hypot(Math.max(0, Math.abs(x) - (hx - hy)), y, z) / hy - 1;
  if (b.shape === 'sphere') return Math.hypot(x / hx, y / hy, z / hz) - 1;
  const n = BOX_POWER;
  return Math.abs(x / hx) ** n + Math.abs(y / hy) ** n + Math.abs(z / hz) ** n - 1;
}

/**
 * Whether the straight way between two points (the body's own coordinates, z out of the cut) goes
 * through the wall that stands at growth g up to the height `cut`. `to` lies outside the body.
 */
export function wallBetween(b: Body, g: number, cut: number, from: Vec3, to: Vec3): boolean {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const out = (t: number) => outBy(b, g, from[0] + t * dx, from[1] + t * dy, from[2] + t * dz);
  // The body bulges everywhere: along the way `out` falls, then rises, so it is 0 twice at most.
  let [deepest, end] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const third = (end - deepest) / 3;
    if (out(deepest + third) < out(end - third)) end -= third;
    else deepest += third;
  }
  if (out(deepest) >= 0) return false;
  const lowAt = (outside: number) => {
    let [a, z] = [outside, deepest];
    for (let i = 0; i < 30; i++) {
      const mid = (a + z) / 2;
      if (out(mid) > 0) a = mid;
      else z = mid;
    }
    // A point on the cut edge itself is not behind the wall.
    return from[2] + z * dz < cut - 1e-6;
  };
  return lowAt(1) || (out(0) > 0 && lowAt(0));
}

/** Collects surface patches with a grey shade per vertex into one geometry. */
export class Patches {
  private readonly pos: number[] = [];
  private readonly shade: number[] = [];
  private readonly index: number[] = [];

  /**
   * A patch of (rows + 1) × (cols + 1) points (`wrap`: the last column is the first one, so the
   * surface closes without a seam). It faces the side (along the columns) × (along the rows);
   * `flip` turns it to the other side.
   */
  grid(
    rows: number,
    cols: number,
    at: (row: number, col: number) => readonly [number, number, number, number?],
    o: { wrap?: boolean; flip?: boolean } = {},
  ): this {
    const base = this.pos.length / 3;
    const n = o.wrap ? cols : cols + 1;
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j < n; j++) {
        const [x, y, z, s = 1] = at(i, j);
        this.pos.push(x, y, z);
        this.shade.push(s, s, s);
      }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = base + i * n + j;
        const b = base + i * n + ((j + 1) % n);
        if (o.flip) this.index.push(a, a + n, b, b, a + n, b + n);
        else this.index.push(a, b, a + n, b, b + n, a + n);
      }
    return this;
  }

  /** Another geometry (indexed or not) in one shade or one by place; the caller's copy is freed. */
  add(
    g: THREE.BufferGeometry,
    shade: number | ((x: number, y: number, z: number) => number) = 1,
  ): this {
    const base = this.pos.length / 3;
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const s = typeof shade === 'number' ? shade : shade(x, y, z);
      this.pos.push(x, y, z);
      this.shade.push(s, s, s);
    }
    const n = g.index ? g.index.count : p.count;
    for (let i = 0; i < n; i++) this.index.push(base + (g.index ? g.index.getX(i) : i));
    g.dispose();
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.shade, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

export interface CutShell {
  /** Growth of the wall's inner and outer side from the body. */
  inner: number;
  outer: number;
  /** Height of the cut (0: through the middle). */
  cut: number;
  /** How far down the inner side is drawn (what fills the body hides the rest). */
  lip: number;
  cols: number;
  rows: number;
  /** The cut edge shows two dark leaflets around a light middle (a membrane), else it is plain. */
  bilayer?: boolean;
}

/** The part of a body's wall under the cut: its outer side, the cut edge and the inner side. */
export function cutShell(b: Body, o: CutShell): THREE.BufferGeometry {
  const phi = (j: number) => (j / o.cols) * TAU;
  const ring = (g: number, z: number) =>
    Array.from({ length: o.cols }, (_, j) => rimAt(b, g, phi(j), z));
  const p = new Patches();
  const top = Array.from({ length: o.cols }, (_, j) => thetaAt(b, o.outer, phi(j), o.cut));
  p.grid(o.rows, o.cols, (i, j) => polar(b, o.outer, phi(j), ((top[j] ?? 0) * i) / o.rows), {
    wrap: true,
  });
  // The cut edge, flat, in bands of one shade each.
  const bands: [number, number, number][] = o.bilayer
    ? [
        [0, 0.3, 0.62],
        [0.3, 0.7, 1],
        [0.7, 1, 0.62],
      ]
    : [[0, 1, 1]];
  for (const [u0, u1, shade] of bands) {
    const at = (u: number) => ring(o.outer + (o.inner - o.outer) * u, o.cut);
    const edges = [at(u0), at(u1)];
    p.grid(1, o.cols, (i, j) => [...(edges[i]?.[j] ?? [0, 0, 0]), shade] as const, { wrap: true });
  }
  const wall = [0, 0.5, 1].map((u) => ring(o.inner, o.cut - o.lip * u));
  p.grid(2, o.cols, (i, j) => [...(wall[i]?.[j] ?? [0, 0, 0]), 0.94 - 0.12 * i] as const, {
    wrap: true,
  });
  return p.build();
}

export interface Dish {
  /** How far under the cut (z = 0) its edge lies, and how much deeper its middle. */
  lip: number;
  depth: number;
}

/** Height of the dished filling at (x, y): smooth, lowest in the middle. */
export function dishAt(b: Body, d: Dish, x: number, y: number): number {
  const [hx, hy] = b.half;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  let full: number;
  if (b.shape === 'sphere') full = clamp(1 - (x / hx) ** 2 - (y / hy) ** 2);
  else if (b.shape === 'box') full = clamp(1 - (x / hx) ** 4) * clamp(1 - (y / hy) ** 4);
  else {
    const past = Math.max(0, Math.abs(x) - (hx - hy));
    full = clamp(1 - (past * past + y * y) / (hy * hy));
  }
  return -d.lip - d.depth * full;
}

/** The filling's surface from the wall to the middle; `shade` darkens it where something stands. */
export function dishSurface(
  b: Body,
  d: Dish,
  /** `rim`: growth of its edge from the body (into the wall, never through it). */
  o: { rows: number; cols: number; rim?: number; shade?: (p: Vec3) => number },
): THREE.BufferGeometry {
  const rim = Array.from({ length: o.cols }, (_, j) =>
    rimAt(b, o.rim ?? 0, (j / o.cols) * TAU, -d.lip),
  );
  return new Patches()
    .grid(
      o.rows,
      o.cols,
      (i, j) => {
        const [x0, y0] = rim[j] ?? [0, 0];
        const u = 1 - i / o.rows;
        const p: Vec3 = [x0 * u, y0 * u, dishAt(b, d, x0 * u, y0 * u)];
        return [...p, o.shade?.(p) ?? 1] as const;
      },
      { wrap: true },
    )
    .build();
}
