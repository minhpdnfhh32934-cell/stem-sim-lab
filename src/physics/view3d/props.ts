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
  o: { width: number; depth: number; height: number },
): void {
  const parts = new Parts(kit, kit.scene);
  const top = kit.own(
    new THREE.MeshStandardMaterial({
      color: wood ? NEUTRAL : kit.color('--text-muted'),
      map: wood,
      roughness: 0.5,
    }),
  );
  const thick = 0.045;
  parts.box(top, [o.width, thick, o.depth], [0, o.height - thick / 2, 0]);
  const steel = kit.solid(kit.color('--place-ink'), { roughness: 0.5 });
  const leg = 0.045;
  const x = o.width / 2 - 2 * leg;
  const z = o.depth / 2 - leg;
  const h = o.height - thick;
  for (const sx of [-x, x]) {
    for (const sz of [-z, z]) parts.box(steel, [leg, h, leg], [sx, h / 2, sz]);
    parts.box(steel, [leg, leg, 2 * z], [sx, 0.12, 0]);
  }
  parts.box(steel, [2 * x, leg, leg], [0, h - leg / 2, -z]);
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
        roughness: 0.4,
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
): { show: (text: string) => void } {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.y = -0.18;
  parent.add(g);
  const [w, h, d]: Vec3 = [0.26, 0.11, 0.16];
  const parts = new Parts(kit, g);
  const shell = kit.solid(kit.color('--place-steel'), { roughness: 0.55 });
  parts.box(shell, [w, h, d], [0, h / 2, 0]);
  const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.35 });
  parts.box(dark, [0.92 * w, 0.82 * h, 0.004], [0, h / 2, d / 2 + 0.001]);
  const button = kit.solid(kit.color('--place-paint'), { roughness: 0.4 });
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
  screen.position.set(-0.035, 0.066, d / 2 + 0.0036);
  let shown = '';
  return {
    show(text) {
      if (text === shown || !ctx || !texture) return;
      shown = text;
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

/** A list of whole numbers of `hand.json` in its real unit. */
const scaled = (list: number[], unit: number) => Float32Array.from(list, (v) => v * unit);

function handShape(position: number[], normal: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setIndex(hand.index);
  g.setAttribute('position', new THREE.BufferAttribute(scaled(position, 1e-4), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(scaled(normal, 0.01), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(scaled(hand.uv, 1 / 4096), 2));
  // White, so that the skin keeps its colour; the fourth number fades the arm out.
  const tint = hand.alpha.flatMap((a) => [1, 1, 1, a / 100]);
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(tint), 4));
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
 * The rest of the person is not drawn: the arm fades out.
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
      vertexColors: true,
      transparent: true,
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
