/**
 * Where the part names of a 3D cell point and what they stand clear of (positions only): the
 * names stand in columns beside the cell, each with a line to a spot where only its part is seen.
 */
import * as THREE from 'three';
import { SCREEN_RIGHT, clearestSpot, onScreen, type Ball } from '../../view3d/sideAnchors';
import type { PartId } from '../parts';
import { dishAt, wallBetween, type Body } from '../../view3d/primitives/cutaway';
import { CHLORO_CUT, CHLORO_HALF, MITO_CUT, onSkin } from '../../view3d/primitives/organelles';
import {
  depthInside,
  drawnParts,
  foldPath,
  grown,
  local,
  world,
  type CellLayout,
  type Layer,
  type Piece,
  type Vec3,
} from './layout';

/** Room kept beside the cell for its names (px): the longest one and its line. */
export function nameRoom(names: Readonly<Record<string, string>>) {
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
              : p.thread
                ? p.thread.line.flatMap((v, i): [Vec3, number][] =>
                    i % 3 ? [] : [[v, p.thread?.radius ?? 0]],
                  )
                : p.shape === 'helix'
                  ? // Near its foot, where it stays while it turns (`helixGeometry`).
                    [[[0.07, 0, 0], 0.09]]
                  : sx > 1.5 * Math.min(sy, sz)
                    ? // A long body as balls along it.
                      [-0.75, -0.4, 0, 0.4, 0.75].map((x) => [
                        [x, 0, 0],
                        Math.max(sy, sz) * Math.sqrt(1 - x * x),
                      ])
                    : [[[0, 0, 0], Math.max(sx, sy, sz)]];
    return local.map(([v, r]) => ({
      at: new THREE.Vector3(...v).applyMatrix4(m).toArray(),
      r,
    }));
  });
}

/** The dot that ends a name's line, about this wide on the opening view (diagram units). */
export const DOT_R = 0.1;

/**
 * Points where a name may touch a piece: its balls' middles, and all over a large ball's face. A
 * grain no larger than the line's dot is touched at its outer edge, or the dot would hide it.
 */
function spots(p: Piece, body: Body): Vec3[] {
  const own = balls(p);
  if (p.part === 'ribosome')
    return own.flatMap((b) => {
      // Not one beside the wall: its dot would lie on the membrane.
      if (depthInside(body, b.at) < 0.25 * body.half[1]) return [];
      const right = b.at.reduce((x, v, i) => x + v * (SCREEN_RIGHT[i] ?? 0), 0);
      return [onScreen(b.at, (right < 0 ? -1 : 1) * (b.r + DOT_R), 0)];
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

/**
 * A point on the cut edge of a wall or membrane; no two at one place. The capsule's layers are cut
 * as steps, which only its near side shows: at the far side the inner layers hide the outer ones.
 */
function rim(l: CellLayout, layer: Layer, i: number): Vec3 {
  const g = layer.grow - layer.thick / 2;
  if (l.body.shape === 'sphere') {
    const r = l.body.half[0] + g;
    return world([-0.78 * r, 0.626 * r, layer.cut]);
  }
  const x = (i - (l.layers.length - 1) / 2) * 2;
  const r = l.body.half[1] + g;
  const y = l.body.shape === 'box' ? r : -Math.sqrt(r * r - layer.cut ** 2);
  return world([x, y, layer.cut], l.body.yaw);
}

/** Where each part's name points (`only`: just these parts). */
export function nameAnchors(
  l: CellLayout,
  only?: readonly PartId[],
): Partial<Record<PartId, Vec3>> {
  const out: Partial<Record<PartId, Vec3>> = {};
  l.layers.forEach((layer, i) => {
    out[layer.part] = rim(l, layer, i);
  });
  const drawn = l.pieces.map((p) => ({ p, balls: balls(p) }));
  const net = (l.smoothEr?.knots ?? []).map((at) => ({ at, r: 0.45 }));
  for (const { p } of drawn) {
    if (only && !only.includes(p.part)) continue;
    const others = drawn.flatMap((d) => (d.p === p ? [] : d.balls));
    if (p.part !== 'er') others.push(...net);
    const at = clearestSpot(spots(p, l.body), others);
    if (at) out[p.part] = at;
  }
  if (only && !only.includes(l.fill)) return out;
  // The cytoplasm: a spot of its surface where no organelle is seen, clear of the wall too.
  const [hx, hy] = l.body.half;
  const open: Vec3[] = [];
  for (let x = -hx; x <= hx; x += 0.2)
    for (let y = -hy; y <= hy; y += 0.2) {
      const at = world([x, y, dishAt(l.body, l.dish, x, y)], l.body.yaw);
      if (depthInside(l.body, at) > 0.12 * hy) open.push(at);
    }
  out[l.fill] = clearestSpot(open, [...drawn.flatMap((d) => d.balls), ...net]) ?? [0, 0, 0];
  return out;
}

/** What is drawn of an organelle the picture cuts open (a point of its unit ball). */
const DRAWN: Partial<Record<PartId, (p: Vec3) => boolean>> = {
  nucleus: onSkin,
  lysosome: onSkin,
  peroxysome: onSkin,
  mitochondrion: ([, , z]) => z < MITO_CUT,
  chloroplast: ([, , z]) => z < CHLORO_CUT / CHLORO_HALF[2],
};

/**
 * What may stand before a name's end (a ribosome is smaller than the end's dot): balls, a round
 * organelle's stretched to it, each as the way from the scene to where it is the unit ball.
 */
export const standing = (l: CellLayout) =>
  l.pieces.flatMap((p) => {
    if (p.part === 'ribosome') return [];
    const ball = (at: Vec3, rot: Vec3, scale: Vec3, y = 0) => ({
      part: p.part,
      drawn: DRAWN[p.part],
      toUnit: new THREE.Matrix4()
        .compose(
          new THREE.Vector3(...at),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
          new THREE.Vector3(...scale),
        )
        .multiply(new THREE.Matrix4().makeTranslation(0, y, 0))
        .invert(),
    });
    if (p.shape === 'sphere') return p.items.map((it) => ball(it.at, it.rot, it.scale));
    if (p.shape === 'capsule')
      return p.items.flatMap((it) =>
        [-1, -0.5, 0, 0.5, 1].map((y) => ball(it.at, it.rot, it.scale, y)),
      );
    return balls(p).map((b) => ball(b.at, [0, 0, 0], [b.r, b.r, b.r]));
  });

const end = new THREE.Vector3();
const way = new THREE.Vector3();
const cross = new THREE.Vector3();
const spot: Vec3 = [0, 0, 0];

/** Whether the viewer sees the end of a part's name: no wall and no other part stands before it. */
export function nameSeen(
  l: CellLayout,
  things: ReturnType<typeof standing>,
  part: PartId,
  at: Vec3,
  viewer: Vec3,
): boolean {
  const [from, to] = [local(at, l.body.yaw), local(viewer, l.body.yaw)];
  // Outermost first: this is the wall seen there, which may be the named one itself.
  const wall = l.layers.find((w) =>
    [w.grow - w.thick, w.grow].some((g) => wallBetween(l.body, g, w.cut, from, to)),
  );
  if (wall) return wall.part === part;
  return !things.some(({ part: other, toUnit, drawn }) => {
    if (other === part) return false;
    end.fromArray(at).applyMatrix4(toUnit);
    way.fromArray(viewer).applyMatrix4(toUnit).sub(end).normalize();
    const middle = -end.dot(way);
    const half2 = 1 - end.lengthSq() + middle * middle;
    if (middle <= 0 || half2 <= 0) return false;
    if (!drawn) return true;
    // The opening bulges nowhere: a line that goes in and comes out through it meets nothing.
    const half = Math.sqrt(half2);
    return [Math.max(0, middle - half), middle + half].some((t) =>
      drawn(cross.copy(end).addScaledVector(way, t).toArray(spot)),
    );
  });
}

/** The parts in the order their names matter (a small screen shows the first ones only). */
export function nameOrder(l: CellLayout): PartId[] {
  const minor: PartId[] = ['cytoskeleton', 'peroxysome', 'pili', 'centrosome'];
  const all = drawnParts(l);
  return [...all.filter((p) => !minor.includes(p)), ...all.filter((p) => minor.includes(p))];
}

/** Points around an open body: its cut edge, half way down, near the bottom and the bottom itself. */
export function bowlOutline({ shape, half, yaw }: Body): Vec3[] {
  const [hx, hy, hz] = half;
  const steps = 16;
  const rings = [0, 0.5, 0.85].flatMap((down) =>
    Array.from({ length: steps }, (_, i): Vec3 => {
      const a = (i / steps) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const out = shape === 'box' ? 0.97 : Math.sqrt(1 - down * down);
      if (shape === 'capsule')
        return world([Math.sign(c) * (hx - hy) + hy * c * out, hy * s * out, -hy * down], yaw);
      const k = shape === 'box' ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1;
      return world([hx * c * k * out, hy * s * k * out, -hz * down], yaw);
    }),
  );
  return [...rings, world([0, 0, -hz], yaw)];
}

/** Outlines the names never cover: the cell, and what sticks out of it, each by itself. */
export function outlines(l: CellLayout): Vec3[][] {
  const pili = l.pieces.some((p) => p.part === 'pili');
  const body = bowlOutline(grown(l.body, pili ? 1.1 : Math.max(...l.layers.map((x) => x.grow))));
  const tail = l.pieces.find((p) => p.shape === 'helix')?.items[0];
  if (!tail) return [body];
  const [len, r] = tail.scale;
  const turn = new THREE.Euler(...tail.rot);
  const box = [0, len].flatMap((x) =>
    [-r, r].flatMap((y) =>
      [-r, r].map((z) =>
        new THREE.Vector3(x, y, z)
          .applyEuler(turn)
          .add(new THREE.Vector3(...tail.at))
          .toArray(),
      ),
    ),
  );
  return [body, box];
}
