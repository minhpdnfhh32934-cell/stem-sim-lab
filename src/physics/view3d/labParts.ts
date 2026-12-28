/**
 * Parts of the oscillation and circular-motion apparatus (#454 places, drawn in metres): a retort
 * stand with its boss head, a printed scale whose zero is where the lesson's is, a printed plate.
 * Their sizes are an illustration; what is printed on them comes from the lesson.
 */
import * as THREE from 'three';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import { surface } from './dynamicsProps';
import type { Parts } from './props';

/** A picture drawn by code as a texture (null where there is no canvas: unit tests). */
export function printedTexture(
  kit: SceneKit,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    // jsdom has no canvas.
  }
  if (!ctx) return null;
  draw(ctx);
  const t = kit.keep(new THREE.CanvasTexture(canvas));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Paper, enamel or plastic with something printed on it; its plain colour without a canvas. */
export function printedMaterial(kit: SceneKit, map: THREE.Texture | null, bare: string) {
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color(bare),
      map,
      roughness: 0.6,
      metalness: 0,
    }),
  );
}

/** A small plate that says `text` (a mass the learner set), facing +z in `parent`. */
export function addPlate(
  kit: SceneKit,
  parent: THREE.Object3D,
  text: string,
  w: number,
  h: number,
): THREE.Mesh {
  const px = 96;
  const map = printedTexture(kit, Math.round((w / h) * px), px, (ctx) => {
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 0, ctx.canvas.width, px);
    ctx.fillStyle = kit.color('--place-ink');
    ctx.font = `700 ${String(0.7 * px)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, ctx.canvas.width / 2, 0.54 * px, 0.92 * ctx.canvas.width);
  });
  const plate = kit.mesh(
    kit.shared('plate', () => new THREE.PlaneGeometry(1, 1)),
    printedMaterial(kit, map, '--place-label'),
    parent,
  );
  plate.name = 'mass-plate';
  plate.scale.set(w, h, 1);
  return plate;
}

/**
 * A unit box whose picture is on its front (+z) alone: on its back a scale would count from the wrong
 * end. The other faces take the blank lower corner at `u`.
 */
export function frontBox(u: 0 | 1): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const normal = box.getAttribute('normal');
  const uv = box.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) if (normal.getZ(i) < 0.5) uv.setXY(i, u, 0);
  return box;
}

/** The step (1, 2 or 5 × 10ᵏ) that is at least `least`. */
export function stepOver(least: number): number {
  const p = 10 ** Math.floor(Math.log10(least));
  for (const k of [1, 2, 5]) if (k * p >= least * (1 - 1e-9)) return k * p;
  return 10 * p;
}

export interface ScaleOptions {
  /** Ends of the printed face from its zero (drawn metres). */
  from: number;
  to: number;
  width: number;
  /** Real metres per drawn metre: 1 at full size, 10 on a picture drawn 1 : 10. */
  ratio: number;
  upright: boolean;
  locale: Locale;
}

/**
 * A scale printed in centimetres with its zero at the local origin, along x or (upright) along y.
 * The numbers are the real lengths, also on a picture drawn smaller.
 */
export function addScale(kit: SceneKit, parent: THREE.Object3D, o: ScaleOptions): THREE.Mesh {
  const long = o.to - o.from;
  const perM = Math.min(3400, 4096 / long);
  // Room for a number such as "−150" of digits 0.42 of the face high.
  const digit = 0.42 * o.width;
  const step = stepOver((o.upright ? 1.7 : 3) * digit * o.ratio * 100);
  const minor = (step / o.ratio / 100) * perM >= 28 ? step / 10 : step / 5;
  const L = Math.round(long * perM);
  const W = Math.round(o.width * perM);
  const map = printedTexture(kit, o.upright ? W : L, o.upright ? L : W, (ctx) => {
    ctx.fillStyle = kit.color('--place-ruler');
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = kit.color('--place-ink');
    ctx.font = `600 ${String(Math.round(digit * perM))}px Inter, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = o.upright ? 'left' : 'center';
    const perCm = perM / o.ratio / 100;
    const first = Math.ceil((o.from * perM) / (minor * perCm));
    const last = Math.floor((o.to * perM) / (minor * perCm));
    const per = Math.round(step / minor);
    // The far end says the unit.
    const unit = (o.upright ? 1.1 : 1.8) * digit * perM;
    if (o.upright) ctx.fillText('cm', 0.5 * W, 0.6 * unit, 0.48 * W);
    else ctx.fillText('cm', L - 0.55 * unit, 0.72 * W);
    for (let i = first; i <= last; i++) {
      const at = i * minor * perCm - o.from * perM;
      const big = i % per === 0;
      const size = big ? 0.42 * W : (2 * i) % per === 0 ? 0.3 * W : 0.2 * W;
      const thick = Math.max(2, (big ? 0.0011 : 0.0006) * perM);
      if (o.upright) ctx.fillRect(0, L - at - thick / 2, size, thick);
      else ctx.fillRect(at - thick / 2, 0, thick, size);
      if (!big) continue;
      const text = formatNumber(o.locale, (i / per) * step);
      const half = (o.upright ? 0.5 : 0.32 * text.length) * digit * perM;
      if (at < half || at > L - unit - half) continue;
      if (o.upright) ctx.fillText(text, 0.5 * W, L - at, 0.48 * W);
      else ctx.fillText(text, at, 0.72 * W);
    }
  });
  const m = kit.mesh(
    kit.shared('scale-box', () => frontBox(1)),
    printedMaterial(kit, map, '--place-ruler'),
    parent,
  );
  m.name = 'printed-scale';
  const middle = (o.from + o.to) / 2;
  if (o.upright) {
    m.scale.set(o.width, long, 0.004);
    m.position.y = middle;
  } else {
    m.scale.set(long, o.width, 0.004);
    m.position.x = middle;
  }
  m.castShadow = m.receiveShadow = true;
  return m;
}

export interface StandOptions {
  /** Where the rod stands on the table top. */
  foot: Vec3;
  /** Height of the rod's end and of the arm (m, world). */
  top: number;
  arm: number;
  /** The end of the arm: x and z. */
  to: [number, number];
  /** 1: the usual 12 mm rod. */
  size?: number;
}

/** A retort stand: cast base, steel rod, boss head with its two screws, and a level arm. */
export function addStand(kit: SceneKit, parts: Parts, o: StandOptions): void {
  const k = o.size ?? 1;
  const [x, y, z] = o.foot;
  const iron = surface(kit, 'ink');
  const steel = surface(kit, 'steel');
  const dx = o.to[0] - x;
  const dz = o.to[1] - z;
  const reach = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const along = (d: number): Vec3 => [x + (dx / reach) * d, o.arm, z + (dz / reach) * d];
  // The base reaches under the load, as it must not tip over.
  const base = kit.mesh(kit.roundedBox(14), iron);
  base.name = 'stand-base';
  base.scale.set(0.105 * k, 0.011 * k, 0.065 * k);
  base.position.set(x + (dx / reach) * 0.06 * k, y + 0.011 * k, z + (dz / reach) * 0.06 * k);
  base.rotation.y = yaw;
  base.castShadow = base.receiveShadow = true;
  parts.rod(steel, 0.006 * k, o.top - y, [x, (o.top + y) / 2, z]);
  parts.rod(iron, 0.011 * k, 0.012 * k, [x, y + 0.026 * k, z]);
  const level: Vec3 = [0, yaw, Math.PI / 2];
  parts.rod(steel, 0.005 * k, reach + 0.04 * k, along(reach / 2 - 0.02 * k), level);
  parts.box(iron, [0.034 * k, 0.03 * k, 0.026 * k], along(0), [0, yaw, 0]);
  // The two wing screws of the boss head.
  const screw = surface(kit, 'brass');
  parts.rod(screw, 0.006 * k, 0.016 * k, along(-0.025 * k), level);
  parts.rod(screw, 0.006 * k, 0.016 * k, [
    along(0.004 * k)[0],
    o.arm + 0.022 * k,
    along(0.004 * k)[2],
  ]);
}
