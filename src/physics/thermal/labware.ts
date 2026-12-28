/**
 * Glassware and stands of a school laboratory for the 3D heating and gas benches (three.js, on the
 * scene kit; metres). Glass never refracts here: what stands in it is read.
 */
import * as THREE from 'three';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { glassMeshes, glassware } from '@/biology/view3d/recipes';
import { kelvinLinear } from '@/ui/three/color';
import { LAYER } from '@/ui/three/layers';
import { surface } from '../view3d/dynamicsProps';
import type { Parts } from '../view3d/props';

/** A picture drawn by code (null where there is no canvas: unit tests). */
function canvasOf(w: number, h: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

/** A flat face with a picture drawn by code (plain `ground` where there is no canvas: tests). */
export function printedFace(
  kit: SceneKit,
  px: readonly [number, number],
  ground: string,
  paint: (ctx: CanvasRenderingContext2D) => void,
): THREE.MeshStandardMaterial {
  const ctx = canvasOf(...px);
  let map: THREE.CanvasTexture | null = null;
  if (ctx) {
    ctx.fillStyle = kit.color(ground);
    ctx.fillRect(0, 0, ...px);
    paint(ctx);
    map = kit.keep(new THREE.CanvasTexture(ctx.canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
  }
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color(ground),
      map,
      roughness: 0.6,
      metalness: 0,
    }),
  );
}

/**
 * Prints the numbers of a scale in bold `size` (px), all of them smaller when the widest would take
 * more than `room`: a number cut at the plate's edge reads as another one (.200 for 1.200).
 */
export function printNumbers(
  ctx: CanvasRenderingContext2D,
  size: number,
  room: number,
  numbers: readonly { text: string; x: number; y: number }[],
): void {
  const font = (px: number) => `700 ${String(px)}px Inter, sans-serif`;
  ctx.font = font(size);
  const widest = Math.max(...numbers.map(({ text }) => ctx.measureText(text).width));
  if (widest > room) ctx.font = font(Math.floor((size * room) / widest));
  for (const { text, x, y } of numbers) ctx.fillText(text, x, y);
}

/** How far a gauge's needle turns over its whole scale. */
export const SWEEP = 1.5 * Math.PI;

/** A gauge's printed face: numbers every step, five small marks between them, the unit. */
export function gaugeFace(
  kit: SceneKit,
  /** `type`: size of the print, for a small dial seen from afar. */
  dial: { top: number; step: number; unit: string; type?: number },
  write: (v: number) => string,
) {
  const px = 512;
  return printedFace(kit, [px, px], '--place-label', (ctx) => {
    const ink = kit.color('--place-ink');
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const c = px / 2;
    const angle = (v: number) => -Math.PI / 2 - SWEEP / 2 + (SWEEP * v) / dial.top;
    const steps = Math.round(dial.top / dial.step);
    const type = dial.type ?? 1;
    ctx.font = `700 ${String((steps > 7 ? 46 : 54) * type)}px Inter, sans-serif`;
    for (let k = 0; k <= 5 * steps; k++) {
      const v = (k * dial.step) / 5;
      const a = angle(v);
      const main = k % 5 === 0;
      const from = main ? 0.8 : 0.87;
      ctx.lineWidth = main ? 9 : 4;
      ctx.beginPath();
      ctx.moveTo(c + from * c * Math.cos(a), c + from * c * Math.sin(a));
      ctx.lineTo(c + 0.95 * c * Math.cos(a), c + 0.95 * c * Math.sin(a));
      ctx.stroke();
      if (main) ctx.fillText(write(v), c + 0.62 * c * Math.cos(a), c + 0.62 * c * Math.sin(a));
    }
    ctx.font = `600 ${String(44 * type)}px Inter, sans-serif`;
    ctx.fillText(dial.unit, c, 1.72 * c);
  });
}

/** A round vessel open at the top: its floor at y = 0 inside, `r` inside, walls `wall` thick. */
export function addVessel(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { r: number; height: number; wall: number; lip?: number; at: Vec3; order?: number },
): void {
  const { r, height: h, wall } = o;
  const out = r + wall;
  const lip = o.lip ?? 0;
  const profile = (
    [
      [0, 0],
      [r - 0.12 * r, 0],
      [r, 0.12 * r],
      [r, h],
      [r + lip + wall / 2, h + wall],
      [out + lip, h],
      [out, h - 2.5 * lip - wall],
      [out, 0.1 * r],
      [out - 0.14 * r, -wall],
      [0, -wall],
    ] as const
  ).map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = kit.geometry(new THREE.LatheGeometry(profile, kit.tier === 'high' ? 64 : 32));
  const look = glassware(kit, { ink: true, edge: true, refract: false });
  for (const m of glassMeshes(kit, look, geometry, o.order ?? 6, kit.tier === 'high', parent))
    m.position.set(...o.at);
}

/**
 * A retort stand: cast base, polished rod, boss head and an arm that reaches from the rod to
 * `to` (two fingers there hold what is given to it).
 */
export function addStand(
  kit: SceneKit,
  parts: Parts,
  o: { at: Vec3; height: number; to: Vec3; grip: number },
): void {
  const cast = kit.solid(kit.color('--place-ink'), { roughness: 0.55, metalness: 0.35 });
  const steel = surface(kit, 'steel');
  const paint = kit.solid(kit.color('--place-paint'), { roughness: 0.45, metalness: 0.2 });
  const [x, y, z] = o.at;
  parts.box(cast, [0.1, 0.014, 0.15], [x, y + 0.007, z + 0.02]);
  parts.rod(steel, 0.0055, o.height, [x, y + o.height / 2, z]);
  parts.rod(cast, 0.009, 0.012, [x, y + 0.02, z]);
  const [tx, ty, tz] = o.to;
  const dx = tx - x;
  const dz = tz - z;
  const yaw = Math.atan2(-dz, dx);
  const span = Math.hypot(dx, dz) - o.grip;
  const along = (d: number, side = 0): [number, number] => [
    x + d * Math.cos(yaw) + side * Math.sin(yaw),
    z - d * Math.sin(yaw) + side * Math.cos(yaw),
  ];
  const lying: Vec3 = [0, yaw, Math.PI / 2];
  // Boss head with its two screws.
  const [bx, bz] = along(0.004);
  parts.box(cast, [0.034, 0.03, 0.026], [bx, ty, bz], [0, yaw, 0]);
  const [sx, sz] = along(-0.02);
  parts.rod(steel, 0.004, 0.02, [sx, ty, sz], lying);
  parts.rod(cast, 0.008, 0.006, [x + 0.5 * (sx - x) * 3, ty, z + 0.5 * (sz - z) * 3], lying);
  const [cx, cz] = along(span / 2);
  parts.rod(steel, 0.004, span, [cx, ty, cz], lying);
  // Two fingers with red pads around the thing held.
  const [px, pz] = along(span);
  parts.box(cast, [0.014, 0.012, 2 * o.grip + 0.012], [px, ty, pz], [0, yaw, 0]);
  for (const side of [-1, 1]) {
    const [fx, fz] = along(span + o.grip * 0.9, side * (o.grip + 0.003));
    parts.box(cast, [2 * o.grip, 0.01, 0.004], [fx, ty, fz], [0, yaw, 0]);
    const [rx, rz] = along(span + o.grip, side * (o.grip + 0.0005));
    parts.box(paint, [1.1 * o.grip, 0.012, 0.0025], [rx, ty, rz], [0, yaw, 0]);
  }
}

/**
 * A thermometer hung upright: bulb at `at`, stem up to a printed scale of `length` that starts
 * `stem` above the bulb. The column ends at the temperature given to `show`.
 */
export function addThermometer(
  kit: SceneKit,
  parent: THREE.Object3D,
  /** Where its still pieces go: a list drawn into the same parent. */
  parts: Parts,
  o: {
    at: Vec3;
    stem: number;
    length: number;
    lo: number;
    hi: number;
    every: number;
    unit: string;
    write: (t: number) => string;
  },
): { show: (t: number) => void; tip: () => number; top: number } {
  const g = new THREE.Group();
  g.position.set(...o.at);
  parent.add(g);
  const pad = 0.012;
  const plateH = o.length + 2 * pad;
  const plateW = 0.042;
  const px = 14;
  const [w, h] = [Math.round(plateW * 1000 * px), Math.round(plateH * 1000 * px)];
  const y = (t: number) => (o.length * (t - o.lo)) / (o.hi - o.lo);
  const face = printedFace(kit, [w, h], '--place-label', (ctx) => {
    ctx.fillStyle = kit.color('--place-ink');
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const size = Math.round(0.0084 * 1000 * px);
    ctx.font = `700 ${String(size)}px Inter, sans-serif`;
    ctx.fillText(o.unit, 0.94 * w, 0.036 * h, 0.88 * w);
    const numbers = [];
    const minor = o.every / 10;
    for (let k = 0; k * minor <= o.hi - o.lo + 1e-9; k++) {
      const t = o.lo + k * minor;
      const at = h - (y(t) + pad) * 1000 * px;
      const main = Math.abs(t / o.every - Math.round(t / o.every)) < 1e-6;
      const half = Math.abs((2 * t) / o.every - Math.round((2 * t) / o.every)) < 1e-6;
      const long = (main ? 0.3 : half ? 0.22 : 0.14) * w;
      const thick = main ? 9 : 5;
      ctx.fillRect(0.5 * w + 0.07 * w, at - thick / 2, long, thick);
      if (main) numbers.push({ text: o.write(Number(t.toPrecision(6))), x: 0.42 * w, y: at });
    }
    printNumbers(ctx, size, 0.4 * w, numbers);
  });
  const [x0, y0, z0] = o.at;
  const middle = o.stem - pad + plateH / 2;
  parts.box(surface(kit, 'label'), [plateW, plateH, 0.004], [x0, y0 + middle, z0 - 0.004]);
  const scale = kit.mesh(kit.geometry(new THREE.PlaneGeometry(plateW, plateH)), face, g);
  scale.name = 'thermometer-scale';
  scale.position.set(0, middle, -0.0019);
  scale.receiveShadow = true;
  const red = kit.solid(kit.color('--place-paint'), { roughness: 0.3 });
  parts.rod(red, 0.005, 0.014, [x0, y0, z0]);
  const column = kit.mesh(kit.cylinder(12), red, g);
  column.name = 'thermometer-column';
  const glass = kit.glass(kit.color('--place-paint-white'), { opacity: 0.35, roughness: 0.08 });
  const tubeH = o.stem + o.length + 0.006;
  const tube = kit.mesh(kit.cylinder(16), glass, g);
  tube.scale.set(0.0038, tubeH, 0.0038);
  tube.position.y = tubeH / 2;
  tube.renderOrder = 12;
  let tip = 0;
  return {
    top: o.at[1] + o.stem + o.length + pad,
    /** Height of the column's end above the scale's lowest mark (m). */
    tip: () => tip,
    show: (t) => {
      tip = y(Math.min(o.hi, Math.max(o.lo, t)));
      const height = o.stem + tip;
      column.scale.set(0.0019, height, 0.0019);
      column.position.y = height / 2;
    },
  };
}

/**
 * A material that glows like a hot body: `glow` 0 (cold) … 1; an illustration of heat. It blooms
 * only while it glows, and only in a real place: the plain stage's studio light is as bright as
 * the glow, and bloom there bleached every white body and the thermometer's numbers.
 */
export function glowing(
  kit: SceneKit,
  color: string,
  o: { kelvin: number; roughness: number; metalness: number },
): {
  material: THREE.MeshStandardMaterial;
  glow: (share: number) => void;
  heat: (k: number) => void;
} {
  const material = kit.own(
    new THREE.MeshStandardMaterial({
      color,
      roughness: o.roughness,
      metalness: o.metalness,
      emissive: NEUTRAL,
      emissiveIntensity: 0,
    }),
  );
  const blooms = kit.hdr && kit.scene.userData.environment !== undefined;
  const heat = (k: number) => {
    const [r, g, b] = kelvinLinear(Math.max(1000, k));
    material.emissive.setRGB(r, g, b);
  };
  heat(o.kelvin);
  return {
    material,
    heat,
    glow: (share) => {
      material.emissiveIntensity = share;
      material.userData.bloom = blooms && share > 0;
    },
  };
}

/** Soft puffs of mist rising from a mouth of radius `r`; `draw(clock, on)` places them. */
export function addMist(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { r: number; rise: number; at: Vec3 },
): (clock: number, on: boolean) => void {
  const n = kit.tier === 'high' ? 46 : 26;
  const at = new Float32Array(3 * n);
  const rgba = new Float32Array(4 * n);
  const tint = new THREE.Color(kit.color('--place-paint-white'));
  for (let i = 0; i < n; i++) rgba.set([tint.r, tint.g, tint.b, 0], 4 * i);
  const g = kit.geometry(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  const map = softDot(kit);
  const m = kit.own(
    new THREE.PointsMaterial({
      size: 3.2 * o.r,
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  const mist = new THREE.Points(g, m);
  mist.name = 'mist';
  mist.frustumCulled = false;
  mist.renderOrder = 20;
  mist.userData.layer = LAYER.FX;
  mist.raycast = () => undefined;
  mist.position.set(...o.at);
  parent.add(mist);
  return (clock, on) => {
    mist.visible = on;
    if (!on) return;
    for (let i = 0; i < n; i++) {
      const p = (i / n + clock * 0.42) % 1;
      const turn = 2.399963 * i;
      const wide = o.r * (0.25 + 0.55 * Math.sqrt((i * 0.618) % 1)) * (1 + 0.7 * p);
      at[3 * i] = wide * Math.cos(turn) + 0.25 * o.r * p * Math.sin(3 * p + i);
      at[3 * i + 1] = o.rise * p;
      at[3 * i + 2] = wide * Math.sin(turn);
      rgba[4 * i + 3] = 0.5 * Math.min(1, 5 * p) * (1 - p) ** 1.4;
    }
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };
}

function softDot(kit: SceneKit): THREE.Texture | null {
  const ctx = canvasOf(64, 64);
  if (!ctx) return null;
  const pixels = ctx.createImageData(64, 64);
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const d = Math.hypot(i - 31.5, j - 31.5) / 32;
      pixels.data.set(
        [255, 255, 255, 255 * Math.max(0, 1 - d) ** 2 * (1 + 2 * d)],
        4 * (64 * j + i),
      );
    }
  ctx.putImageData(pixels, 0, 0);
  return kit.keep(new THREE.CanvasTexture(ctx.canvas));
}
