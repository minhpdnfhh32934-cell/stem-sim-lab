/**
 * A rectangular glass vessel, open at the top, with walls of a real thickness and a floor, and the
 * body of liquid that stands in one (three.js, on the scene kit; illustration, no number comes from
 * here). The glass never refracts and hardly tints what is behind it; the liquid's tint lies on its
 * far sides and floor, behind what it holds, so data colours stay as they are.
 */
import * as THREE from 'three';
import { mixLinear } from '@/ui/three/color';
import type { SceneKit } from '../kit';
import { structureColor } from '../palette';
import { shellInkColor, shellLook } from '../recipes';

/** Half sizes and corner radius of an upright rounded prism. */
export interface PrismSize {
  hx: number;
  hz: number;
  /** Corner radius (seen from above). */
  r: number;
}

/** A point of a rounded rectangle and its outward normal, seen from above. */
type RimPoint = readonly [x: number, z: number, nx: number, nz: number];

/** The outline of a rounded rectangle, `n` steps a corner (the same count for every size). */
function outline({ hx, hz, r }: PrismSize, n: number): RimPoint[] {
  const out: RimPoint[] = [];
  for (let side = 0; side < 4; side++) {
    const cx = (side === 0 || side === 3 ? 1 : -1) * (hx - r);
    const cz = (side < 2 ? 1 : -1) * (hz - r);
    for (let k = 0; k <= n; k++) {
      const a = ((side + k / n) * Math.PI) / 2;
      out.push([cx + r * Math.cos(a), cz + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
  }
  return out;
}

/** Collects strips of quads with their own normals (and an optional alpha per vertex). */
class Strips {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly rgba: number[] = [];
  private readonly index: number[] = [];

  get length(): number {
    return this.index.length;
  }

  private vertex(p: readonly number[], n: readonly number[], shade: number, alpha: number): number {
    this.pos.push(...p);
    this.nor.push(...n);
    this.rgba.push(shade, shade, shade, alpha);
    return this.pos.length / 3 - 1;
  }

  /** An upright wall along an outline; `inward`: it faces the inside. */
  wall(rim: RimPoint[], y0: number, y1: number, inward = false, a0 = 1, a1 = 1): void {
    const s = inward ? -1 : 1;
    const row = rim.map(([x, z, nx, nz]) => [
      this.vertex([x, y0, z], [s * nx, 0, s * nz], 0.8, a0),
      this.vertex([x, y1, z], [s * nx, 0, s * nz], 1, a1),
    ]);
    row.forEach(([a = 0, b = 0], k) => {
      const [c = 0, d = 0] = row[(k + 1) % row.length] ?? [];
      if (inward) this.index.push(a, c, b, b, c, d);
      else this.index.push(a, b, c, b, d, c);
    });
  }

  /** A flat ring between two outlines at height y, facing up. */
  ring(outer: RimPoint[], inner: RimPoint[], y: number): void {
    const up = [0, 1, 0];
    const a = outer.map(([x, z]) => this.vertex([x, y, z], up, 1, 1));
    const b = inner.map(([x, z]) => this.vertex([x, y, z], up, 1, 1));
    a.forEach((v, k) => {
      const next = (k + 1) % a.length;
      this.index.push(v, b[k] ?? 0, a[next] ?? 0, b[k] ?? 0, b[next] ?? 0, a[next] ?? 0);
    });
  }

  /** The outline filled at height y, facing up or down. */
  floor(rim: RimPoint[], y: number, up: boolean, alpha = 1): void {
    const n = [0, up ? 1 : -1, 0];
    const mid = this.vertex([0, y, 0], n, 0.8, alpha);
    const row = rim.map(([x, z]) => this.vertex([x, y, z], n, 0.8, alpha));
    row.forEach((v, k) => {
      const next = row[(k + 1) % row.length] ?? 0;
      if (up) this.index.push(mid, next, v);
      else this.index.push(mid, v, next);
    });
  }

  geometry(withColor: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (withColor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgba, 4));
    g.setIndex(this.index);
    return g;
  }
}

const cornerSteps = (kit: SceneKit) => (kit.tier === 'high' ? 10 : 5);

export interface GlassTank extends PrismSize {
  /** Underside, floor's upper face and rim. */
  bottom: number;
  floor: number;
  top: number;
  wall: number;
  /** Render order of the glass (what it holds is drawn before). */
  order: number;
}

/**
 * The vessel: its walls inside and out and its floor (one draw), and the polished rim (one more).
 * Not pickable. On the light stage its silhouette darkens, on the dark one it lightens.
 */
export function addGlassTank(
  kit: SceneKit,
  o: GlassTank,
  parent: THREE.Object3D = kit.scene,
): { body: THREE.Mesh; rim: THREE.Mesh } {
  const n = cornerSteps(kit);
  const outer = outline(o, n);
  const inner = outline(
    { hx: o.hx - o.wall, hz: o.hz - o.wall, r: Math.max(0.02, o.r - o.wall) },
    n,
  );
  const body = new Strips();
  body.wall(outer, o.bottom, o.top);
  body.wall(inner, o.floor, o.top, true);
  body.floor(inner, o.floor, true);
  const lip = new Strips();
  lip.ring(outer, inner, o.top);
  const tok = (name: string) => kit.color(name);
  const glass = structureColor(tok, 'glass');
  const number = (name: string) => parseFloat(tok(name)) || 0;
  const ink = number('--m3d-shell-ink');
  const edge = number('--m3d-glass-edge');
  const look = shellLook(kit, glass, {
    radius: 1,
    opacity: 0.03,
    rim: 0.8,
    ink:
      edge > 0
        ? { color: tok('--bio3d-glass-edge'), amount: edge, power: 2.6 }
        : { color: shellInkColor(glass), amount: 0.9 * ink, power: 2.6 },
  });
  const made = kit.mesh(
    kit.geometry(body.geometry(false)),
    look.front ?? look.refract ?? kit.solid(glass),
    parent,
  );
  const rim = kit.mesh(
    kit.geometry(lip.geometry(false)),
    kit.own(
      new THREE.MeshStandardMaterial({
        color: tok('--bio3d-glass-edge'),
        roughness: 0.15,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    ),
    parent,
  );
  made.renderOrder = o.order;
  rim.renderOrder = o.order + 1;
  for (const m of [made, rim]) m.raycast = () => undefined;
  return { body: made, rim };
}

/** An upright rounded slab from y0 to y1 with its top face (a tray, a holder's block). */
export function prismGeometry(
  kit: SceneKit,
  size: PrismSize,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const s = new Strips();
  const rim = outline(size, cornerSteps(kit));
  s.wall(rim, y0, y1);
  s.floor(rim, y1, true);
  return kit.geometry(s.geometry(false));
}

/**
 * The painted cast metal of a holder: dark, but grey enough to be seen on the dark stage and to meet
 * the pale one without a hard black edge.
 */
export const castMetal = (kit: SceneKit): THREE.Material =>
  kit.solid(mixLinear(kit.color('--place-ink'), kit.color('--place-steel'), 0.09), {
    roughness: 0.5,
    metalness: 0.3,
  });

/**
 * The soft shadow of a holder on the table under it (height y): as dark as it gets below the holder
 * and along its outline, gone `reach` further out. The kit's round spot, laid along the outline.
 */
export function addStandShadow(kit: SceneKit, size: PrismSize, y: number, reach = 3): THREE.Mesh {
  const n = cornerSteps(kit);
  const far = { hx: size.hx + reach, hz: size.hz + reach, r: size.r + reach };
  const pos = [0, 0, 0];
  const uv = [0.5, 0.5];
  const index: number[] = [];
  const edge = outline(size, n);
  for (const [x, z] of edge) pos.push(x, 0, z);
  for (const [x, z] of outline(far, n)) pos.push(x, 0, z);
  // Along the spot's radius: its middle under the holder, its faded edge at the far outline.
  edge.forEach(() => uv.push(0.62, 0.5));
  edge.forEach(() => uv.push(1, 0.5));
  const m = edge.length;
  for (let k = 0; k < m; k++) {
    const next = (k + 1) % m;
    index.push(0, 1 + next, 1 + k);
    index.push(1 + k, 1 + next, 1 + m + k, 1 + m + k, 1 + next, 1 + m + next);
  }
  const g = kit.geometry(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const mesh = kit.shadow(y, 1, 1, 0.62);
  mesh.geometry = g;
  mesh.rotation.x = 0;
  return mesh;
}

/** How dense a body of liquid looks on its far sides, at the bottom and at the top. */
export interface LiquidDepth {
  bottom: number;
  top: number;
}

/**
 * The far sides and the floor of a prism of liquid, seen from inside: its tint is behind what it
 * holds. Drawn before that (`order` −1). `size` from y0 to y1.
 */
export function liquidBackGeometry(
  kit: SceneKit,
  size: PrismSize,
  y0: number,
  y1: number,
  a: LiquidDepth,
): THREE.BufferGeometry {
  const s = new Strips();
  const rim = outline(size, cornerSteps(kit));
  s.wall(rim, y0, y1, true, a.bottom, a.top);
  s.floor(rim, y0, true, a.bottom);
  return kit.geometry(s.geometry(true));
}
