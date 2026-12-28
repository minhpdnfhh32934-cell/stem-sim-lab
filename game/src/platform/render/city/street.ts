import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PaintedTexture } from '../paintedTexture';
import { BLOCK, type House, hash, PERIOD, STREET } from './layout';

// What the city kit has none of (Phase V-3): street lights and cars, modelled here — plain shapes,
// seen from 120 m up. Each in the frame its copies are placed by: a lamp's pole at the origin, its
// arm reaching +x; a car centred on the origin, its front +x, on the road (y 0).

/** A lamp's head height (m), and its arm's reach over the road. */
export const LAMP_H = 7.5;
const LAMP_REACH = 1.8;

/** A street light's pole and arm (dark metal), merged. */
export function lampPost(): THREE.BufferGeometry {
  return merged([
    new THREE.CylinderGeometry(0.07, 0.11, LAMP_H, 8).translate(0, LAMP_H / 2, 0),
    new THREE.BoxGeometry(LAMP_REACH, 0.08, 0.08).translate(LAMP_REACH / 2, LAMP_H - 0.05, 0),
  ]);
}

/** Its head: the lit underside of a slim box at the arm's end. */
export function lampHead(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(0.7, 0.14, 0.3).translate(LAMP_REACH - 0.25, LAMP_H - 0.12, 0);
}

/** The pool of light a lamp throws on the road: a flat disc under its head, its glow a texture. */
export function lampPool(): THREE.BufferGeometry {
  return new THREE.CircleGeometry(5, 24).rotateX(-Math.PI / 2).translate(LAMP_REACH, 0.05, 0);
}

/** A soft round glow (white at the centre, clear at the edge), drawn once. */
export function glowTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null; // tests without a page
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) return null;
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The gardens' picture: blocks to its side, and its size (px). */
const GARDEN_BLOCKS = 2;
const GARDEN_PX = 1024;

/**
 * The ground under the city, seen from above, painted once and repeated over a plane `size` m wide
 * centred on an intersection: streets with their pavements, and every block a courtyard of lawns,
 * gravel paths and tree crowns with their shadows; one in four has a pond, one a playground. An
 * illustration, no map of a place.
 */
export function gardens(size: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null; // tests without a page
  const texture = new PaintedTexture(GARDEN_PX, GARDEN_PX, paintGardens);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  // The plane's middle (u = ½) lies on an intersection: a corner of the picture.
  const repeat = size / (GARDEN_BLOCKS * PERIOD);
  texture.repeat.setScalar(repeat);
  texture.offset.setScalar(-0.5 * repeat);
  texture.anisotropy = 4;
  return texture;
}

function paintGardens(canvas: HTMLCanvasElement): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  const m = GARDEN_PX / (GARDEN_BLOCKS * PERIOD); // px per metre
  const disc = (x: number, z: number, r: number, color: string, squash = 1) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x * m, z * m, r * m, r * m * squash, 0, 0, 2 * Math.PI);
    c.fill();
  };
  c.fillStyle = '#6f9a52';
  c.fillRect(0, 0, GARDEN_PX, GARDEN_PX);
  for (let i = 0; i < 90; i++) {
    const [x, z] = [hash(i, 1) * GARDEN_BLOCKS * PERIOD, hash(i, 2) * GARDEN_BLOCKS * PERIOD];
    disc(x, z, 3 + 7 * hash(i, 3), i % 2 ? 'rgba(134,176,96,0.28)' : 'rgba(84,126,62,0.26)', 0.7);
  }
  for (let k = 0; k < GARDEN_BLOCKS * GARDEN_BLOCKS; k++) {
    const [x, z] = [
      ((k % GARDEN_BLOCKS) + 0.5) * PERIOD,
      (Math.floor(k / GARDEN_BLOCKS) + 0.5) * PERIOD,
    ];
    const half = BLOCK / 2;
    // Paths: across the block, round its middle.
    c.fillStyle = '#d6cdb6';
    c.fillRect((x - half) * m, (z - 1.1) * m, BLOCK * m, 2.2 * m);
    c.fillRect((x - 1.1) * m, (z - half) * m, 2.2 * m, BLOCK * m);
    disc(x, z, 7, '#d6cdb6');
    if (k === 1) {
      disc(x, z, 5.2, '#8fb7c9');
      disc(x - 1, z - 1, 3.4, '#a9cbd8');
    } else if (k === 2) {
      disc(x, z, 5.2, '#c98f6a');
      disc(x - 1.5, z + 1, 1.3, '#e3c46a');
      disc(x + 1.8, z - 1.2, 1, '#5f8fb0');
    } else {
      disc(x, z, 5.4, '#7fac5c');
      disc(x, z, 1.4, '#e0b95a');
    }
    // Trees: a shadow, a crown, its lighter top; none on the paths.
    for (let i = 0; i < 46; i++) {
      const [dx, dz] = [
        (hash(i + 0.5, k) - 0.5) * (BLOCK + 4),
        (hash(k + 0.5, i + 0.25) - 0.5) * (BLOCK + 4),
      ];
      const r = 1.5 + 1.5 * hash(i, k + 7);
      if (Math.min(Math.abs(dx), Math.abs(dz)) < r + 1.2 || Math.hypot(dx, dz) < 7 + r) continue;
      disc(x + dx + 0.9, z + dz + 0.9, r, 'rgba(38,58,34,0.45)');
      disc(x + dx, z + dz, r, i % 3 ? '#4f7f42' : '#5d9049');
      disc(x + dx - 0.25 * r, z + dz - 0.25 * r, 0.6 * r, i % 3 ? '#659a50' : '#7bb05c');
    }
  }
  // Streets on the picture's edges and middle, over the lawns, in the kit's own greys (they show
  // through its crossings' gaps): a pavement, the road, its middle line between the crossings.
  const [pavement, road] = ['#85837e', '#424240'];
  for (const [wide, color] of [
    [STREET, pavement],
    [18, road],
  ] as const) {
    c.fillStyle = color;
    for (let k = 0; k <= GARDEN_BLOCKS; k++) {
      const at = (k * PERIOD - wide / 2) * m;
      c.fillRect(at, 0, wide * m, GARDEN_PX);
      c.fillRect(0, at, GARDEN_PX, wide * m);
    }
  }
  for (let i = 0; i <= GARDEN_BLOCKS; i++) {
    for (let j = 0; j <= GARDEN_BLOCKS; j++) {
      const [x, z] = [i * PERIOD, j * PERIOD];
      c.fillStyle = '#b9b6a8';
      c.fillRect((x + STREET / 2 + 1) * m, (z - 0.25) * m, (BLOCK - 2) * m, 0.5 * m);
      c.fillRect((x - 0.25) * m, (z + STREET / 2 + 1) * m, 0.5 * m, (BLOCK - 2) * m);
      // A crossing's four corners, the pavement drawn in towards its zebra stripes.
      c.fillStyle = pavement;
      for (const [sx, sz] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ] as const) {
        c.fillRect((x + sx * 9 - 3.3) * m, (z + sz * 9 - 3.3) * m, 6.6 * m, 6.6 * m);
      }
    }
  }
}

/** A front's window bay and storey (m), and how many of each its picture holds. */
const [BAY, STOREY, BAYS] = [3.2, 3.4, 4];
/** The far houses' walls and roofs, lighter than the near ones: the haze lies on them. */
const FRONTS = ['#a9765f', '#b98a70', '#8f6656', '#a3705a', '#cdbda3', '#b9bfc0', '#94a3ad'];
const ROOFS = ['#8d9aa6', '#a3afb9', '#7d8993', '#9a8f86'];

/**
 * The far town: every house a box with its colours on its corners, all in one geometry. Its fronts
 * read `fronts`' picture by the metre, its roof the picture's blank corner.
 */
export function farTown(houses: readonly House[]): THREE.BufferGeometry {
  const boxes = houses.map(({ x, z, w, d, h, wall }, i) => {
    const box = new THREE.BoxGeometry(w, h, d).translate(x, h / 2, z);
    const [uv, normal] = [box.getAttribute('uv'), box.getAttribute('normal')];
    const colors = new Float32Array(3 * uv.count);
    const front = new THREE.Color(wall ?? FRONTS[Math.floor(hash(x, z) * FRONTS.length)]);
    const roof = new THREE.Color(ROOFS[i % ROOFS.length]);
    for (let k = 0; k < uv.count; k++) {
      const flat = Math.abs(normal.getY(k)) > 0.5;
      const long = Math.abs(normal.getX(k)) > 0.5 ? d : w;
      const bays = Math.max(1, Math.round(long / BAY)) / BAYS;
      if (flat) uv.setXY(k, 0.004, 0.004);
      else uv.setXY(k, uv.getX(k) * bays, (uv.getY(k) * Math.round(h / STOREY)) / BAYS);
      (flat ? roof : front).toArray(colors, 3 * k);
    }
    box.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // Its floor is never seen.
    box.setIndex([...(box.index?.array ?? [])].filter((_, k) => k < 18 || k >= 24));
    return box;
  });
  const out = mergeGeometries(boxes);
  for (const box of boxes) box.dispose();
  return out;
}

/** The far fronts' picture: `BAYS` × `BAYS` windows in a pale wall; `lit`: which of them glow by night. */
export function fronts(lit: boolean): THREE.Texture | null {
  if (typeof document === 'undefined') return null; // tests without a page
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.fillStyle = lit ? '#000000' : '#ffffff';
  c.fillRect(0, 0, 256, 256);
  const cell = 256 / BAYS;
  for (let i = 0; i < BAYS * BAYS; i++) {
    const [x, y, r] = [(i % BAYS) * cell, Math.floor(i / BAYS) * cell, hash(i, 5)];
    if (lit) c.fillStyle = r < 0.55 ? `rgb(${150 + 100 * r}, ${110 + 90 * r}, 70)` : '#000000';
    else c.fillStyle = r < 0.5 ? '#3d4a57' : '#5b6b7a';
    c.fillRect(x + 0.24 * cell, y + 0.2 * cell, 0.52 * cell, 0.56 * cell);
    if (lit) continue;
    c.fillStyle = '#d5d9dc'; // the sill
    c.fillRect(x + 0.2 * cell, y + 0.76 * cell, 0.6 * cell, 0.07 * cell);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** A car's body and cabin (painted per copy), 4.4 m long. */
export function carBody(): THREE.BufferGeometry {
  return merged([
    new THREE.BoxGeometry(4.4, 0.75, 1.8).translate(0, 0.55, 0),
    new THREE.BoxGeometry(2.3, 0.6, 1.6).translate(-0.25, 1.2, 0),
  ]);
}

/** Its lamps: white headlights at the front, red tail lights at the back, coloured per vertex. */
export function carLights(): THREE.BufferGeometry {
  const lamp = (x: number, z: number, color: THREE.Color) => {
    const g = new THREE.BoxGeometry(0.08, 0.16, 0.36).translate(x, 0.7, z);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([color.r, color.g, color.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };
  const white = new THREE.Color('#fff6e0');
  const red = new THREE.Color('#ff2a1a');
  return merged([
    lamp(2.21, 0.6, white),
    lamp(2.21, -0.6, white),
    lamp(-2.21, 0.6, red),
    lamp(-2.21, -0.6, red),
  ]);
}

function merged(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  for (const piece of pieces) piece.deleteAttribute('uv');
  const out = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return out;
}
