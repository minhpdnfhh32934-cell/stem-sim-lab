import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RoomDefinition } from '../../world/definitions';
import type { Slab } from '../../world/roomGeometry';

/** Floor tiles and ceiling panels: 0.6 m, the usual module of both. */
export const TILE_M = 0.6;
/** The skirting: its height and how far it stands out from the wall (m); tiling starts above it. */
export const BASEBOARD_H = 0.1;
const BASEBOARD_D = 0.012;

/** Tiles a side of the picture: enough that no two next to each other are alike. */
const TILES = 4;

/**
 * The tiles' surface, drawn once for every room: near-white (each room's own colour multiplies it),
 * each tile a shade of its own with a fine speckle, a darker joint with a worn, lighter lip beside
 * it. `panel`: the ceiling's, plainer, with thinner joints.
 */
export function tileImage(panel: boolean): THREE.Texture | null {
  if (typeof document === 'undefined') return null; // tests without a page: untextured
  const size = panel ? 512 : 1024;
  const tile = size / TILES;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  // Fixed seed: the same image every time.
  let seed = panel ? 7 : 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const grey = (v: number, alpha = 1) => {
    const g = Math.round(255 * v);
    return `rgb(${g} ${g} ${g} / ${alpha})`;
  };
  if (c) {
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        c.fillStyle = grey(panel ? 0.98 + 0.02 * random() : 0.95 + 0.05 * random());
        c.fillRect(x, y, tile, tile);
      }
    }
    for (let k = 0; k < (panel ? 1500 : 9000); k++) {
      const r = 0.5 + 1.1 * random();
      c.fillStyle = random() < 0.6 ? grey(0.45, 0.16) : grey(1, 0.35);
      c.fillRect(random() * size, random() * size, 2 * r, 2 * r);
    }
    const joint = panel ? 2 : 4;
    for (let k = 0; k < TILES; k++) {
      const at = k * tile;
      c.fillStyle = grey(1, 0.5);
      c.fillRect(0, at + joint, size, 1.5);
      c.fillRect(at + joint, 0, 1.5, size);
      c.fillStyle = grey(panel ? 0.8 : 0.55);
      c.fillRect(0, at, size, joint);
      c.fillRect(at, 0, joint, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8; // floors are seen at a grazing angle
  return texture;
}

/** `image` tiled over a slab `width` × `depth` m: a texture of its own, one copy on the card. */
export function tiles(image: THREE.Texture, width: number, depth: number): THREE.Texture {
  const texture = image.clone(); // the same source: uploaded once for every room (#481)
  texture.needsUpdate = true;
  texture.repeat.set(width / (TILES * TILE_M), depth / (TILES * TILE_M));
  return texture;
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
