import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Floor, RoomDefinition } from '../../world/definitions';
import type { Slab } from '../../world/roomGeometry';
import { PaintedTexture } from './paintedTexture';

/** Ceiling panels (and the closed rooms' floors): 0.6 m, their usual module. */
export const TILE_M = 0.6;
/** The skirting: its height and how far it stands out from the wall (m); tiling starts above it. */
export const BASEBOARD_H = 0.1;
const BASEBOARD_D = 0.012;

/** Texels a side of a floor's picture, and of the ceiling's. */
const FLOOR_PX = 1024;
const CEILING_PX = 512;

/**
 * What a floor is laid with, as drawn: a room's `floor`, or `panels`, the 0.6 m panels every room
 * had (kept by the Chemistry and Biology rooms, closed for now: their look is not touched).
 */
export type FloorLook = Floor | 'panels';
export const floorLook = ({ floor, style }: Pick<RoomDefinition, 'floor' | 'style'>): FloorLook =>
  style === 'orbital-module' || style === 'greenhouse' ? 'panels' : floor;

/** A shell surface's picture and the metres it covers, repeated: near-white, tinted by the room. */
export interface ShellImage {
  readonly texture: THREE.Texture;
  readonly span: number;
}

interface Brush {
  readonly c: CanvasRenderingContext2D;
  readonly size: number;
  readonly random: () => number;
}

const grey = (v: number, alpha = 1) => {
  const g = Math.round(255 * v);
  return `rgb(${g} ${g} ${g} / ${alpha})`;
};

/** `n` flecks of `greys` anywhere, `from`–`to` texels across. */
function flecks({ c, size, random }: Brush, n: number, from: number, to: number, greys: string[]) {
  for (let k = 0; k < n; k++) {
    const w = from + (to - from) * random();
    c.fillStyle = greys[Math.floor(random() * greys.length)] ?? '';
    c.fillRect(random() * size, random() * size, w, from + (to - from) * random());
  }
}

/** Square slabs, `n` a side of the picture, each a shade of its own, down to `dark`. */
function slabs({ c, size, random }: Brush, n: number, dark: number): void {
  for (let k = 0; k < n * n; k++) {
    c.fillStyle = grey(1 - (1 - dark) * random());
    c.fillRect(((k % n) * size) / n, (Math.floor(k / n) * size) / n, size / n, size / n);
  }
}

/** Their joints, `wide` texels: never under two, or they shimmer far away. */
function joints({ c, size }: Brush, n: number, wide: number, v: number): void {
  c.fillStyle = grey(v);
  for (let k = 0; k < n; k++) {
    c.fillRect(0, (k * size) / n, size, wide);
    c.fillRect((k * size) / n, 0, wide, size);
  }
}

/** The 0.6 m panels: a darker joint with a worn, lighter lip beside it. */
function panels(brush: Brush, dark: number, specks: number, joint: number, v: number): void {
  const { c, size } = brush;
  const n = 4;
  slabs(brush, n, dark);
  flecks(brush, specks, 1, 3.2, [grey(0.45, 0.16), grey(0.45, 0.16), grey(1, 0.35)]);
  c.fillStyle = grey(1, 0.5);
  for (let k = 0; k < n; k++) {
    c.fillRect(0, (k * size) / n + joint, size, 1.5);
    c.fillRect((k * size) / n + joint, 0, 1.5, size);
  }
  joints(brush, n, joint, v);
}

const FLOOR_LOOKS: Record<FloorLook, { span: number; paint: (brush: Brush) => void }> = {
  panels: { span: 4 * TILE_M, paint: (brush) => panels(brush, 0.95, 9000, 4, 0.55) },
  // Welded sheets 1.2 m wide, finely flecked: calm, a lab's.
  vinyl: {
    span: 4.8,
    paint(brush) {
      slabs(brush, 4, 0.95);
      flecks(brush, 14000, 1, 2.4, [grey(0.62, 0.22), grey(0.8, 0.3), grey(1, 0.5)]);
      joints(brush, 4, 2, 0.8);
    },
  },
  // Power-floated slabs of 2.4 m, faintly clouded.
  concrete: {
    span: 4.8,
    paint(brush) {
      const { c, size, random } = brush;
      slabs(brush, 2, 0.98);
      for (let k = 0; k < 90; k++) {
        const r = size * (0.05 + 0.13 * random());
        const [x, y] = [random() * size, random() * size];
        const shade = random() < 0.6 ? 0.55 : 1;
        // Drawn round the picture's edges too, so it repeats without a seam.
        for (const dx of [-size, 0, size]) {
          for (const dy of [-size, 0, size]) {
            if (x + dx + r < 0 || x + dx - r > size || y + dy + r < 0 || y + dy - r > size)
              continue;
            const cloud = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
            cloud.addColorStop(0, grey(shade, 0.018)); // more looks like stains
            cloud.addColorStop(1, grey(shade, 0));
            c.fillStyle = cloud;
            c.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
          }
        }
      }
      flecks(brush, 5000, 1, 2, [grey(0.6, 0.16), grey(1, 0.3)]);
      joints(brush, 2, 2, 0.8);
    },
  },
  // Terrazzo slabs of 1.2 m: chips of 2–6 mm in three greys.
  stone: {
    span: 2.4,
    paint(brush) {
      slabs(brush, 2, 0.93);
      flecks(brush, 9000, 1, 2.8, [grey(0.42, 0.6), grey(0.66, 0.7), grey(1, 0.9)]);
      joints(brush, 2, 3, 0.58);
    },
  },
  // Boards 0.14 m wide and 1.4 m long, laid staggered from south to north.
  // shortcut: always that way, for both wooden rooms are square; turn the picture for a long one
  wood: {
    span: 2.8,
    paint({ c, size, random }) {
      const [wide, long] = [size / 20, size / 2];
      for (let k = 0; k < 20; k++) {
        const x = k * wide;
        const from = random() * long;
        for (let j = -1; j < 2; j++) {
          const y = from + j * long;
          // The board that runs over the picture's edge is the same one at the other end.
          const v = 0.88 + 0.12 * (Math.abs(Math.sin(k * 12.9898 + ((j + 2) % 2) * 78.233)) % 1);
          c.fillStyle = grey(v);
          c.fillRect(x, y, wide, long);
          c.fillStyle = grey(0.55, 0.9);
          c.fillRect(x, y, wide, 2);
        }
        for (let line = 0; line < 9; line++) {
          c.fillStyle = random() < 0.7 ? grey(0.5, 0.13) : grey(1, 0.16);
          const top = random() * size;
          const length = size * (0.15 + 0.4 * random());
          const at = x + 3 + (wide - 6) * random();
          c.fillRect(at, top, 1.5, length);
          c.fillRect(at, top - size, 1.5, length);
        }
        c.fillStyle = grey(0.6);
        c.fillRect(x, 0, 2, size);
      }
    },
  },
  // Small ceramic tiles, 0.3 m.
  tile: {
    span: 2.4,
    paint(brush) {
      slabs(brush, 8, 0.96);
      joints(brush, 8, 3, 0.8);
    },
  },
};

/** A picture painted when the card first asks for it, the same every time, its canvas let go then. */
function shellImage(size: number, span: number, paint: (brush: Brush) => void): ShellImage | null {
  if (typeof document === 'undefined') return null; // tests without a page: untextured
  const texture = new PaintedTexture(size, size, (canvas) => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const c = canvas.getContext('2d');
    if (c) paint({ c, size, random });
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8; // floors are seen at a grazing angle
  return { texture, span };
}

/** A floor's surface, one picture for every room laid with it. */
export function floorImage(look: FloorLook): ShellImage | null {
  const { span, paint } = FLOOR_LOOKS[look];
  return shellImage(FLOOR_PX, span, paint);
}

/** The ceiling's panels, 0.6 m, plainer than a floor's. */
export const ceilingImage = (): ShellImage | null =>
  shellImage(CEILING_PX, 4 * TILE_M, (brush) => panels(brush, 0.98, 1500, 2, 0.8));

/** `image` laid over a slab `width` × `depth` m whose texture coordinates run 0–1 across it. */
export function layImage(
  geometry: THREE.BufferGeometry,
  { span }: ShellImage,
  width: number,
  depth: number,
): void {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * width) / span, (uv.getY(i) * depth) / span);
  }
}

/**
 * The skirting along the foot of each wall piece standing on the floor (beside an opening it
 * stops at the opening), on the room's side of the wall: one merged geometry, or null.
 */
export function baseboards(
  room: RoomDefinition,
  slabs: readonly Slab[],
): THREE.BufferGeometry | null {
  const { min, max } = room.bounds;
  const pieces: THREE.BufferGeometry[] = [];
  const y = min[1] + BASEBOARD_H / 2;
  for (const { part, center, halfExtents: h } of slabs) {
    if (part !== 'wall' || Math.abs(center[1] - h[1] - min[1]) > 1e-6) continue;
    const alongX = h[0] > h[2];
    if (alongX) {
      const x0 = Math.max(center[0] - h[0], min[0]);
      const x1 = Math.min(center[0] + h[0], max[0]);
      const z = center[2] < min[2] ? min[2] + BASEBOARD_D / 2 : max[2] - BASEBOARD_D / 2;
      if (x1 - x0 > 1e-3) {
        pieces.push(
          new THREE.BoxGeometry(x1 - x0, BASEBOARD_H, BASEBOARD_D).translate((x0 + x1) / 2, y, z),
        );
      }
    } else {
      const z0 = Math.max(center[2] - h[2], min[2]);
      const z1 = Math.min(center[2] + h[2], max[2]);
      const x = center[0] < min[0] ? min[0] + BASEBOARD_D / 2 : max[0] - BASEBOARD_D / 2;
      if (z1 - z0 > 1e-3) {
        pieces.push(
          new THREE.BoxGeometry(BASEBOARD_D, BASEBOARD_H, z1 - z0).translate(x, y, (z0 + z1) / 2),
        );
      }
    }
  }
  if (pieces.length === 0) return null;
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}
