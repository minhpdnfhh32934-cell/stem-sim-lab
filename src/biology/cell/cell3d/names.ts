/**
 * Where the part names of a 3D cell point and what they stand clear of (positions only): the
 * names stand in columns beside the cell, each with a line to a spot where only its part is seen.
 */
import * as THREE from 'three';
import { SCREEN_RIGHT, clearestSpot, onScreen, type Ball } from '../../view3d/sideAnchors';
import type { PartId } from '../parts';
import {
  depthInside,
  drawnParts,
  foldPath,
  grown,
  type CellLayout,
  type Piece,
  type Vec3,
} from './layout';

/** Room kept beside the cell for its names (px): the longest one and its line. */
export function nameRoom(names: Readonly<Partial<Record<PartId, string>>>) {
  const px = 50 + 7.3 * Math.max(...Object.values(names).map((n) => n.length));
  return { left: px, right: px };
}

/** A piece as balls along its shape (unit shapes of `unitGeometry` in scene.ts). */
export function balls(p: Piece): Ball[] {
  const line = (n: number, half: number, r: number): [Vec3, number][] =>
    Array.from({ length: n }, (_, i) => [[0, half * ((2 * i) / (n - 1) - 1), 0], r]);
  const m = new THREE.Matrix4();
  return p.items.flatMap((it) => {
    const fold = p.fold;
    if (fold)
      // The sheet's edge towards the view, its middle and its far edge.
      return foldPath(fold, 10).flatMap((s) =>
        [0.85, 0, -0.85].map((z) => ({
          at: new THREE.Vector3(s.at[0], s.at[1], z * fold.width)
            .applyEuler(new THREE.Euler(...it.rot))
            .add(new THREE.Vector3(...it.at))
            .toArray(),
          r: 1.2 * fold.half,
        })),
      );
    const [sx, sy, sz] = it.scale;
    m.compose(
      new THREE.Vector3(...it.at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...it.rot)),
      new THREE.Vector3(sx, sy, sz),
    );
    const local: [Vec3, number][] =
      p.shape === 'torus'
        ? Array.from({ length: 24 }, (_, i) => {
            const a = (i / 24) * Math.PI * 2;
            return [[Math.cos(a), Math.sin(a), 0], (p.tube ?? 0.15) * sx];
          })
        : p.shape === 'capsule'
          ? line(5, 1.2, sx)
          : p.shape === 'rod'
            ? line(5, 0.45, sx)
            : p.shape === 'disc'
              ? [-0.6, 0, 0.6].map((x) => [[x, 0, 0], 0.4 * sx])
              : [[[0, 0, 0], Math.max(sx, sy, sz)]];
    if (p.shape === 'helix')
      // The middle of the second of its three turns (`helixGeometry`).
      return [{ at: [it.at[0] + sx / 2, it.at[1] - sy, it.at[2]] as Vec3, r: 0.06 }];
    return local.map(([v, r]) => ({
      at: new THREE.Vector3(...v).applyMatrix4(m).toArray(),
      r,
    }));
  });
}

/** The dot that ends a name's line, about this wide on the opening view (diagram units). */
const DOT_R = 0.1;

/**
 * Points where a name may touch a piece: its balls' middles, and all over a large ball's face. A
 * grain no larger than the line's dot is touched at its outer edge, or the dot would hide it.
 */
function spots(p: Piece): Vec3[] {
  const own = balls(p);
  if (p.part === 'ribosome')
    return own.map((b) => {
      const right = b.at.reduce((x, v, i) => x + v * (SCREEN_RIGHT[i] ?? 0), 0);
      return onScreen(b.at, (right < 0 ? -1 : 1) * (b.r + DOT_R), 0);
    });
  if (p.shape !== 'sphere') return own.map((b) => b.at);
  const steps = [-0.7, -0.35, 0, 0.35, 0.7];
  return own.flatMap((b, i) => {
    const r = Math.min(...(p.items[i]?.scale ?? [b.r]));
    if (r < 0.5) return [b.at];
    return steps.flatMap((x) =>
      steps.flatMap((y) => (Math.hypot(x, y) < 0.8 ? [onScreen(b.at, x * r, y * r)] : [])),
    );
  });
}

/** A point of the outline of a wall or membrane, as the view opens; no two at one place. */
function rim(l: CellLayout, layer: { grow: number }, i: number): Vec3 {
  const [hx, hy, hz] = grown(l.body, layer.grow).half;
  if (l.body.shape === 'sphere') return onScreen([0, 0, 0], -0.64 * hx, 0.77 * hx);
  const x = (i - (l.layers.length - 1) / 2) * 2;
  // The upper edge of the body lying along x: a round side, or a box with rounded edges.
  return l.body.shape === 'capsule' ? [x, 0.894 * hy, -0.447 * hz] : [x, 0.954 * hy, -0.864 * hz];
}

export function nameAnchors(l: CellLayout): Partial<Record<PartId, Vec3>> {
  const out: Partial<Record<PartId, Vec3>> = {};
  l.layers.forEach((layer, i) => {
    out[layer.part] = rim(l, layer, i);
  });
  const drawn = l.pieces.map((p) => ({ p, balls: balls(p) }));
  for (const { p } of drawn) {
    const others = drawn.flatMap((d) => (d.p === p ? [] : d.balls));
    const at = clearestSpot(spots(p), others);
    if (at) out[p.part] = at;
  }
  // The cytoplasm: where no organelle is seen, clear of the outline too.
  const [hx, hy] = l.body.half;
  const open: Vec3[] = [];
  for (let x = -hx; x <= hx; x += 0.4)
    for (let y = -hy; y <= hy; y += 0.4) {
      const at = onScreen([0, 0, 0], x, y);
      if (depthInside(l.body, at) > 0.12 * hy) open.push(at);
    }
  out[l.fill] = clearestSpot(
    open,
    drawn.flatMap((d) => d.balls),
  ) ?? [0, 0, 0];
  return out;
}

/** The parts in the order their names matter (a small screen shows the first ones only). */
export function nameOrder(l: CellLayout): PartId[] {
  const minor: PartId[] = ['cytoskeleton', 'peroxysome', 'pili', 'centrosome'];
  const all = drawnParts(l);
  return [...all.filter((p) => !minor.includes(p)), ...all.filter((p) => minor.includes(p))];
}

/** Outlines the names never cover: the cell, and what sticks out of it, each by itself. */
export function outlines(l: CellLayout): Vec3[][] {
  const pili = l.pieces.find((p) => p.part === 'pili');
  const [hx, hy, hz] = pili
    ? grown(l.body, 1).half
    : grown(l.body, Math.max(...l.layers.map((x) => x.grow))).half;
  const signs = [-1, 1];
  const ball = (c: Vec3, r: number): Vec3[] =>
    [-1, 0, 1].flatMap((x) =>
      [-1, 0, 1].flatMap((y) =>
        [-1, 0, 1].flatMap((z) => {
          const d = Math.hypot(x, y, z);
          return d === 0
            ? []
            : [[c[0] + (x / d) * r, c[1] + (y / d) * r, c[2] + (z / d) * r] as Vec3];
        }),
      ),
    );
  const body =
    l.body.shape === 'box'
      ? signs.flatMap((x) =>
          signs.flatMap((y) =>
            signs.map((z): Vec3 => [0.87 * x * hx, 0.87 * y * hy, 0.87 * z * hz]),
          ),
        )
      : signs.flatMap((s) => ball([s * (hx - hy), 0, 0], hy));
  const tail = l.pieces.find((p) => p.shape === 'helix')?.items[0];
  if (!tail) return [body];
  const [at, [len, r]] = [tail.at, tail.scale];
  return [body, signs.flatMap((y) => [at[0], at[0] + len].map((x): Vec3 => [x, y * r, 0]))];
}
