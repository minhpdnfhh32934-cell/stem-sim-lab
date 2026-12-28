import * as THREE from 'three';
import { hash } from '../city/layout';
import { box } from '../props/parts';
import { onWall, type Pieces, type WallFrame } from './frame';
import { painted } from './paint';

const TROUGH = '#5d6b76';
/** Leaves from the trough down: deep green, then the lighter new ones. */
const GREENS = ['#3f7a3c', '#4f8f45', '#6aa851', '#8cc063'].map((c) => new THREE.Color(c));

/**
 * A trough along a wall from `a0` to `a1`, its top at `top`, with ivy hanging from it up to `long`
 * metres: strands of small folded leaves, two triangles each, all in one geometry. `seed`: which
 * leaves, the same every time.
 */
export function ivy(
  out: Pieces,
  f: WallFrame,
  [a0, a1]: readonly [number, number],
  top: number,
  long: number,
  seed: number,
): void {
  const place = onWall(f, (a0 + a1) / 2, top, 0);
  const [w, h, d] = [a1 - a0, 0.2, 0.22];
  out.add('paint', painted(box(w, h, d, 0, -h / 2, d / 2), TROUGH).applyMatrix4(place));

  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const leaf = (x: number, y: number, z: number, size: number, turn: number, green: number) => {
    // A rhombus hanging by its upper corner, its tip out into the room, turned a little aside.
    const at = position.length / 3;
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    for (const [u, v, n] of [
      [0, 0, 0],
      [-0.5, -0.45, 0.12],
      [0.5, -0.45, 0.12],
      [0, -1, 0.5],
    ] as const) {
      position.push(x + size * (u * c + n * s), y + size * v, z + size * (n * c - u * s));
      normal.push(0.8 * s, 0.6, 0.8 * c);
      const g = GREENS[green] ?? new THREE.Color();
      const shade = v === 0 ? 0.7 : 1; // darker at its stalk
      color.push(g.r * shade, g.g * shade, g.b * shade);
    }
    index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
  };
  const strands = Math.round(w / 0.13);
  for (let i = 0; i < strands; i++) {
    const [r, q] = [hash(i, seed), hash(i + 0.5, seed)];
    const x = -w / 2 + ((i + 0.2 + 0.6 * r) * w) / strands;
    const length = long * (0.25 + 0.75 * q * q);
    const count = Math.max(2, Math.round(length / 0.085));
    for (let k = 0; k < count; k++) {
      const t = k / (count - 1);
      const sway = 0.05 * Math.sin(3 * t + 6 * r);
      const size = (0.15 - 0.06 * t) * (0.8 + 0.4 * hash(i, k));
      const green = Math.min(3, Math.floor(2.2 * t + 1.6 * hash(k, i)));
      // Over the trough's lip first, then down in front of the wall.
      const y = 0.05 - t * (length + 0.1);
      leaf(x + sway, y, d - 0.02 + 0.05 * r - 0.07 * t, size, 1.6 * hash(k, r) - 0.8, green);
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  leaves.setIndex(index);
  leaves.normalizeNormals();
  out.add('paint', leaves.applyMatrix4(place));
}
