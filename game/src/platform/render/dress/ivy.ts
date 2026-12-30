import * as THREE from 'three';
import { hash } from '../city/layout';
import { box } from '../props/parts';
import { onWall, type Patch, type Pieces, wallBox, type WallFrame } from './frame';
import { Leaves } from './leaves';
import { painted } from './paint';

type V = THREE.Vector3;

const TROUGH = '#5d6b76';
/** Leaves from the trough down: deep green, then the lighter new ones. */
const GREENS = ['#3f7a3c', '#4f8f45', '#6aa851', '#8cc063'].map((c) => new THREE.Color(c));
const STEM = '#4a6b3a';

/**
 * A trough along a wall from `a0` to `a1`, its top at `top`, with ivy hanging from it up to `long`
 * metres: thin stems of small folded leaves, all in one geometry. `seed`: which leaves, the same
 * every time; `apart`: how far the stems hang from each other (m), closer where it is seen near by.
 */
export function ivy(
  out: Pieces,
  f: WallFrame,
  [a0, a1]: readonly [number, number],
  top: number,
  long: number,
  seed: number,
  apart = 0.095,
): void {
  const place = onWall(f, (a0 + a1) / 2, top, 0);
  const [w, h, d] = [a1 - a0, 0.2, 0.22];
  out.add('paint', painted(box(w, h, d, 0, -h / 2, d / 2), TROUGH).applyMatrix4(place));
  const leaves = new Leaves();
  const [at, tip, up, light] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [V, V, V, V];
  const strands = Math.round(w / apart);
  for (let i = 0; i < strands; i++) {
    const [r, q] = [hash(i, seed), hash(i + 0.5, seed)];
    const x = -w / 2 + ((i + 0.2 + 0.6 * r) * w) / strands;
    const length = long * (0.2 + 0.8 * q * q);
    const from = d - 0.02 + 0.04 * r;
    out.add(
      'paint',
      painted(
        new THREE.PlaneGeometry(0.009, length).translate(x, 0.04 - length / 2, from),
        STEM,
      ).applyMatrix4(place),
    );
    const count = Math.max(3, Math.round(length / 0.075));
    for (let k = 0; k < count; k++) {
      const t = k / (count - 1);
      const turn = (k % 2 ? 0.75 : -0.75) + 0.7 * (hash(k, r) - 0.5); // to one side, then the other
      const size = (0.17 - 0.07 * t) * (0.8 + 0.4 * hash(i, k));
      const green = GREENS[Math.min(3, Math.floor(2.2 * t + 1.6 * hash(k, i)))];
      // Over the trough's lip first, then down in front of the wall.
      at.set(x, 0.06 - t * length, from);
      // Seen from below: they hang nearly flat to the wall, their faces to the room, lit from above.
      tip.set(0.8 * Math.sin(turn), -1, 0.1);
      up.set(0.35 * Math.sin(turn), 0, 1);
      light.set(0.5 * Math.sin(turn), 0.6, 0.8);
      leaves.add(at, tip, up, size, green, light);
    }
  }
  out.add('paint', leaves.geometry().applyMatrix4(place));
}

/**
 * The green wall's plants, in drifts: their greens in turn, their leaves' length and half width (m, ×
 * the length) and how they hang: a fern, a broad leaf, an ivy, a grass.
 */
const PLANTS = [
  { colors: ['#4d9a4f', '#5dab59', '#6fbb66'], size: 0.29, wide: 0.2, hang: -1 },
  { colors: ['#a9d169', '#bcdd7c', '#cfe793'], size: 0.22, wide: 0.27, hang: 0.7 },
  { colors: ['#5fae8a', '#76c09d', '#8fd0b0'], size: 0.25, wide: 0.25, hang: -1 },
  { colors: ['#79b956', '#8cc867', '#a2d67b'], size: 0.26, wide: 0.17, hang: 0.9 },
].map((p) => ({ ...p, colors: p.colors.map((c) => new THREE.Color(c)) }));
/** What shows between the leaves: more leaves, in their shade. */
const SHADE = '#5f8f56';
const FRAME = '#3a424b';

/** A green wall in a slim frame over the patch of a wall: living plants in drifts, set close. */
export function greenWall(out: Pieces, f: WallFrame, { a0, a1, y0, y1 }: Patch): void {
  const add = (b0: number, b1: number, h0: number, h1: number, d: number, color: string) =>
    out.add('paint', painted(wallBox(f, b0, b1, h0, h1, 0, d), color));
  add(a0, a1, y0, y1, 0.05, SHADE);
  const e = 0.07;
  add(a0 - e, a1 + e, y1, y1 + e, 0.16, FRAME);
  add(a0 - e, a1 + e, y0 - e, y0, 0.16, FRAME);
  add(a0 - e, a0, y0, y1, 0.16, FRAME);
  add(a1, a1 + e, y0, y1, 0.16, FRAME);
  const [w, h] = [a1 - a0, y1 - y0];
  const place = onWall(f, (a0 + a1) / 2, y0, 0.05);
  const leaves = new Leaves();
  const [at, tip, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const step = 0.105;
  const light = new THREE.Vector3(0, 0.75, 0.66);
  const [columns, rows] = [Math.floor(w / step), Math.floor(h / step)];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const [r, q] = [hash(i, j + 0.3), hash(i + 0.7, j)];
      const x = -w / 2 + (i + 0.2 + 0.6 * r) * step;
      const y = (j + 0.4 + 0.5 * q) * step;
      // Drifts: a slow wave across the wall says which plant grows here.
      const drift =
        Math.sin(1.1 * x + 0.9 * y + 1.4) + Math.sin(0.6 * x - 1.7 * y) + 0.5 * (r - 0.5);
      const plant = PLANTS[Math.min(3, Math.max(0, Math.floor(drift + 2)))];
      if (!plant) continue;
      const size = plant.size * (0.8 + 0.4 * q);
      // Inside its frame: by a side leaves turn from it, by the top they hang, by the foot they rise.
      const side = w / 2 - Math.abs(x) < size;
      const turn = (side ? -Math.sign(x) * Math.abs(q - 0.5) : q - 0.5) * 1.6;
      const hang = y > h - 1.4 * size ? -1 : y < size ? 0.9 : plant.hang;
      at.set(x, y, 0.02 + 0.05 * r);
      tip.set(turn, hang, 0.4 + 0.2 * r);
      up.set(0.3 * turn, 0.3, 1);
      const color = plant.colors[(i + 2 * j) % 3];
      leaves.add(at, tip, up, size, color, light, plant.wide);
    }
  }
  out.add('paint', leaves.geometry().applyMatrix4(place));
}
