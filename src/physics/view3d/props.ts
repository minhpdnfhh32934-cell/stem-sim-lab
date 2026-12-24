/**
 * Things a school laboratory has, for the real places (#454): a wooden bench, a printed
 * centimetre ruler, a lit timer, a person's hand. Drawn in metres, built through the scene's kit.
 */
import * as THREE from 'three';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import hand from './hand.json';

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

function printed(kit: SceneKit, ctx: CanvasRenderingContext2D | null): THREE.CanvasTexture | null {
  if (!ctx) return null;
  const t = kit.keep(new THREE.CanvasTexture(ctx.canvas));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The parts of an apparatus that never move: boxes and round bars, one draw call for each material
 * and shape. They cast and catch shadows; `done` draws what was added.
 */
export class Parts {
  private lists = new Map<THREE.Material, { box: THREE.Matrix4[]; rod: THREE.Matrix4[] }>();

  constructor(
    private kit: SceneKit,
    private parent: THREE.Object3D,
  ) {}

  private add(shape: 'box' | 'rod', material: THREE.Material, size: Vec3, at: Vec3, turn: Vec3) {
    const list = this.lists.get(material) ?? { box: [], rod: [] };
    this.lists.set(material, list);
    list[shape].push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...size),
      ),
    );
  }

  /** A box of size `size` centred at `at`. */
  box(material: THREE.Material, size: Vec3, at: Vec3, turn: Vec3 = [0, 0, 0]): void {
    this.add('box', material, size, at, turn);
  }

  /** A round bar of radius `r` and length `h` along y. */
  rod(material: THREE.Material, r: number, h: number, at: Vec3, turn: Vec3 = [0, 0, 0]): void {
    this.add('rod', material, [r, h, r], at, turn);
  }

  done(): void {
    const { kit } = this;
    for (const [material, lists] of this.lists)
      for (const shape of ['box', 'rod'] as const) {
        const list = lists[shape];
        if (list.length === 0) continue;
        const geometry = shape === 'box' ? unitBox(kit) : kit.cylinder(24);
        const m = kit.instanced(geometry, material, list.length, this.parent);
        list.forEach((matrix, k) => {
          m.setMatrixAt(k, matrix);
        });
        m.castShadow = m.receiveShadow = true;
      }
  }
}

const unitBox = (kit: SceneKit) => kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));

/** A work bench standing on the ground, its top at `height`, centred on x = z = 0. */
export function addBench(
  kit: SceneKit,
  wood: THREE.Texture | null,
  o: { width: number; depth: number; height: number; x?: number },
): void {
  const parts = new Parts(kit, kit.scene);
  const x0 = o.x ?? 0;
  const top = kit.own(
    new THREE.MeshStandardMaterial({
      color: wood ? NEUTRAL : kit.color('--text-muted'),
      map: wood,
      roughness: 0.68,
      metalness: 0,
    }),
  );
  const thick = 0.045;
  parts.box(top, [o.width, thick, o.depth], [x0, o.height - thick / 2, 0]);
  const steel = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.38 });
  const leg = 0.045;
  const x = o.width / 2 - 2 * leg;
  const z = o.depth / 2 - leg;
  const h = o.height - thick;
  for (const sx of [-x, x]) {
    for (const sz of [-z, z]) parts.box(steel, [leg, h, leg], [x0 + sx, h / 2, sz]);
    parts.box(steel, [leg, leg, 2 * z], [x0 + sx, 0.12, 0]);
  }
  parts.box(steel, [2 * x, leg, leg], [x0, h - leg / 2, -z]);
  parts.done();
}

/**
 * The printed face of a centimetre ruler `cm` long, its zero at the top or at the bottom: a mark
 * every millimetre and a number every centimetre up to 50 cm, every 5 cm on a longer one. With the
 * zero at the bottom the numbers stand on the left: a thumb that catches it from the right must not
 * cover the number that is read.
 */
export function addRuler(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { cm: number; width: number; zeroAtTop: boolean },
): THREE.Mesh {
  const length = o.cm / 100;
  const perCm = o.cm > 50 ? 36 : 40;
  const h = o.cm * perCm;
  const w = Math.round((o.width / length) * h);
  const ctx = canvasOf(w, h);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-ruler');
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = kit.color('--place-ink');
    const every = o.cm > 50 ? 5 : 1;
    const digits = Math.round((every === 1 ? 0.6 : 1.3) * perCm);
    ctx.font = `700 ${String(digits)}px Inter, sans-serif`;
    ctx.textAlign = o.zeroAtTop ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    for (let mm = 0; mm <= o.cm * 10; mm++) {
      const y = (o.zeroAtTop ? mm / 10 : o.cm - mm / 10) * perCm;
      const long = mm % 50 === 0 ? 0.42 : mm % 10 === 0 ? 0.32 : mm % 5 === 0 ? 0.22 : 0.14;
      const line = mm % 10 === 0 ? 4 : 2;
      ctx.fillRect(o.zeroAtTop ? 0 : (1 - long) * w, y - line / 2, long * w, line);
      // The end marks keep their number on the ruler.
      if (mm % (10 * every) === 0)
        ctx.fillText(
          String(mm / 10),
          (o.zeroAtTop ? 0.92 : 0.08) * w,
          Math.min(h - digits * 0.6, Math.max(digits * 0.6, y)),
        );
    }
  }
  const face = printed(kit, ctx);
  const m = kit.mesh(
    unitBox(kit),
    kit.own(
      new THREE.MeshStandardMaterial({
        color: face ? NEUTRAL : kit.color('--place-ruler'),
        map: face,
        roughness: 0.58,
        metalness: 0,
      }),
    ),
    parent,
  );
  m.scale.set(o.width, length, 0.003);
  m.castShadow = m.receiveShadow = true;
  m.name = 'ruler';
  return m;
}

/** A digital timer standing at `at`; `show` writes what its display reads. */
export function addTimer(
  kit: SceneKit,
  parent: THREE.Object3D,
  at: Vec3,
): { show: (text: string) => void; text: () => string } {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.y = -0.18;
  parent.add(g);
  const [w, h, d]: Vec3 = [0.26, 0.11, 0.16];
  const parts = new Parts(kit, g);
  const shell = kit.solid(kit.color('--place-steel'), { roughness: 0.48, metalness: 0.38 });
  parts.box(shell, [w, h, d], [0, h / 2, 0]);
  const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.38, metalness: 0.28 });
  parts.box(dark, [0.92 * w, 0.82 * h, 0.004], [0, h / 2, d / 2 + 0.001]);
  const button = kit.solid(kit.color('--place-paint'), { roughness: 0.42, metalness: 0.2 });
  for (const x of [0.072, 0.1])
    parts.rod(button, 0.008, 0.01, [x, 0.035, d / 2 + 0.006], [Math.PI / 2, 0, 0]);
  parts.done();
  const ctx = canvasOf(512, 192);
  const texture = printed(kit, ctx);
  const screen = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(0.16, 0.06)),
    kit.own(new THREE.MeshBasicMaterial({ color: NEUTRAL, map: texture, toneMapped: false })),
    g,
  );
  screen.name = 'timer-screen';
  screen.position.set(-0.035, 0.066, d / 2 + 0.0036);
  let shown = '';
  return {
    text: () => shown,
    show(text) {
      if (text === shown) return;
      shown = text;
      if (!ctx || !texture) return;
      ctx.fillStyle = kit.color('--place-ink');
      ctx.fillRect(0, 0, 512, 192);
      ctx.fillStyle = kit.color('--place-digits');
      ctx.font = '700 132px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 102, 490);
      texture.needsUpdate = true;
    },
  };
}

/** A cable between two points, hanging `sag` below the lower one (negative: above it). */
export function addCable(
  kit: SceneKit,
  parent: THREE.Object3D,
  from: Vec3,
  to: Vec3,
  sag: number,
): void {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y = Math.min(a.y, b.y) - sag;
  mid.z -= 0.05;
  const m = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 20, 0.0028, 6)),
    kit.solid(kit.color('--place-ink'), { roughness: 0.6 }),
    parent,
  );
  m.castShadow = true;
}

interface HandVertex {
  position: [number, number, number];
  normal: [number, number, number];
  uv: [number, number];
  alpha: number;
}

/**
 * Where the generated arm's fade begins: clip there and draw its forearm fully opaque. Between two
 * whole percents (the file's own steps), so that the cut never runs through a vertex.
 */
const HAND_END_ALPHA = 0.985;

function handShape(position: number[], normal: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const vertex = (i: number): HandVertex => {
    const p = i * 3;
    const u = i * 2;
    const n = new THREE.Vector3(
      (normal[p] ?? 0) * 0.01,
      (normal[p + 1] ?? 0) * 0.01,
      (normal[p + 2] ?? 0) * 0.01,
    ).normalize();
    return {
      position: [
        (position[p] ?? 0) * 1e-4,
        (position[p + 1] ?? 0) * 1e-4,
        (position[p + 2] ?? 0) * 1e-4,
      ],
      normal: [n.x, n.y, n.z],
      uv: [(hand.uv[u] ?? 0) / 4096, (hand.uv[u + 1] ?? 0) / 4096],
      alpha: (hand.alpha[i] ?? 100) / 100,
    };
  };
  const mix = (a: HandVertex, b: HandVertex, t: number): HandVertex => {
    const vector = (x: readonly number[], y: readonly number[]) =>
      x.map((v, i) => v + ((y[i] ?? v) - v) * t);
    const n = new THREE.Vector3(
      ...(vector(a.normal, b.normal) as [number, number, number]),
    ).normalize();
    return {
      position: vector(a.position, b.position) as [number, number, number],
      normal: [n.x, n.y, n.z],
      uv: vector(a.uv, b.uv) as [number, number],
      alpha: HAND_END_ALPHA,
    };
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const add = (v: HandVertex) => {
    positions.push(...v.position);
    normals.push(...v.normal);
    uvs.push(...v.uv);
  };
  const rim: [HandVertex, HandVertex][] = [];
  for (let i = 0; i + 2 < hand.index.length; i += 3) {
    const tri = [
      vertex(hand.index[i] ?? 0),
      vertex(hand.index[i + 1] ?? 0),
      vertex(hand.index[i + 2] ?? 0),
    ];
    const polygon: HandVertex[] = [];
    let into: HandVertex | undefined;
    let out: HandVertex | undefined;
    let previous = tri[tri.length - 1];
    if (!previous) continue;
    for (const current of tri) {
      const wasIn = previous.alpha >= HAND_END_ALPHA;
      const isIn = current.alpha >= HAND_END_ALPHA;
      if (wasIn !== isIn) {
        const t = (HAND_END_ALPHA - previous.alpha) / (current.alpha - previous.alpha);
        const cut = mix(previous, current, t);
        polygon.push(cut);
        if (isIn) into = cut;
        else out = cut;
      }
      if (isIn) polygon.push(current);
      previous = current;
    }
    if (into && out) rim.push([into, out]);
    for (let k = 1; k + 1 < polygon.length; k++) {
      const a = polygon[0];
      const b = polygon[k];
      const c = polygon[k + 1];
      if (a && b && c) {
        add(a);
        add(b);
        add(c);
      }
    }
  }
  // The cut is closed with plain skin: an open end looked like a hollow tube.
  const centre = new THREE.Vector3();
  for (const [a] of rim) centre.addScaledVector(new THREE.Vector3(...a.position), 1 / rim.length);
  const facing = new THREE.Vector3();
  for (const [a, b] of rim)
    facing.add(
      new THREE.Vector3(...a.position)
        .sub(centre)
        .cross(new THREE.Vector3(...b.position).sub(centre)),
    );
  const normalOut = facing.normalize().toArray();
  const uv = rim[0]?.[0].uv ?? [0, 0];
  for (const [a, b] of rim)
    for (const position of [centre.toArray(), a.position, b.position])
      add({ position, normal: normalOut, uv, alpha: 1 });
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export interface Hand {
  mesh: THREE.Mesh;
  /** Holds the ruler, or stands open around it. */
  grip: (held: boolean) => void;
}

/**
 * A person's hand and forearm (`scripts/places/build_hand.py`): the pinch at the origin, the thumb
 * in front of what it holds; `side` 1: a right hand from the right, −1: a left hand from the left.
 * The forearm ends cleanly where the source mesh began to fade.
 */
export function addHand(
  kit: SceneKit,
  parent: THREE.Object3D,
  side: 1 | -1,
  skin: { map: THREE.Texture; normalMap: THREE.Texture } | null,
): Hand {
  const held = kit.shared('hand-held', () => handShape(hand.held, hand.heldNormal));
  const open = kit.shared('hand-open', () => handShape(hand.open, hand.openNormal));
  const material = kit.own(
    new THREE.MeshStandardMaterial({
      color: skin ? NEUTRAL : kit.color('--place-skin'),
      ...skin,
      roughness: 0.6,
      metalness: 0,
      transparent: false,
    }),
  );
  const mesh = kit.mesh(held, material, parent);
  mesh.name = side === 1 ? 'hand-right' : 'hand-left';
  mesh.scale.x = side;
  mesh.castShadow = mesh.receiveShadow = true;
  return {
    mesh,
    grip(holds) {
      mesh.geometry = holds ? held : open;
    },
  };
}

/** For apparatus drawn elsewhere (dials, displays, printed labels): a picture drawn by code. */
export { canvasOf, printed };
