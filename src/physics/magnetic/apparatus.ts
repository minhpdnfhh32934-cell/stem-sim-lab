/**
 * The magnet on the bench, for the lessons on magnetism (#302, 3D rebuilt 12/2026): two poles in a
 * steel yoke, painted the school way (north red, south blue) with their letters, the field between
 * them as arrows, and a turntable with a printed degree scale that carries the wire or the coil. In
 * metres, y up, B⃗ along ±x; an angle α is counted from +x, counter-clockwise seen from above, as in
 * the 2D pictures.
 */
import * as THREE from 'three';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { canvasOf, printed } from '../view3d/props';
import { addSocket, bevelledBox, type BenchMaterials, type Built, type Socket } from './bench';

/** Top of the bench, and the height of the middle of the gap: the wire, the middle of the coil (m). */
export const BENCH = 0.76;
export const AXIS = BENCH + 0.2;
/** Half the gap between the poles; a pole's thickness, height and depth (m). */
export const GAP = 0.112;
export const POLE = { t: 0.044, h: 0.165, d: 0.15 } as const;
const YOKE = 0.02;
/** Half the width of the whole magnet and its highest point above the bench (m). */
export const MAGNET = { half: GAP + POLE.t + YOKE, top: AXIS + POLE.h / 2 } as const;

const DEG = Math.PI / 180;

/** A letter cut out of its own ground, painted white; without a canvas (tests) the plate is bare. */
function letter(kit: SceneKit, text: string): THREE.Material {
  return kit.shared(`letter|${text}`, () => {
    const ctx = canvasOf(256, 256);
    if (ctx) {
      ctx.fillStyle = kit.color('--place-paint-white');
      ctx.font = '800 236px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 140);
    }
    const map = printed(kit, ctx);
    return new THREE.MeshStandardMaterial({
      color: NEUTRAL,
      map,
      roughness: 0.5,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  });
}

export interface PoleShape {
  /** Thickness along the field, height and depth (m). */
  size: Vec3;
  /** Where the letters stand: the face's middle, its outward normal, the letter's height. */
  letters: { at: Vec3; turn: Vec3; size: number }[];
}

/** A painted pole piece with its letter on it: a group whose pole face looks along +x. */
export function addPole(
  kit: SceneKit,
  parent: THREE.Object3D,
  north: boolean,
  { size, letters }: PoleShape,
): THREE.Group {
  const g = new THREE.Group();
  parent.add(g);
  const paint = kit.solid(kit.color(north ? '--place-paint' : '--place-paint-blue'), {
    roughness: 0.36,
    clearcoat: 0.5,
  });
  const block = kit.mesh(
    kit.shared(`pole|${size.join('|')}`, () => bevelledBox(size, 0.004)),
    paint,
    g,
  );
  block.castShadow = block.receiveShadow = true;
  const plates = kit.instanced(
    kit.shared('letter-plate', () => new THREE.PlaneGeometry(1, 1)),
    letter(kit, north ? 'N' : 'S'),
    letters.length,
    g,
  );
  letters.forEach((l, i) => {
    plates.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(...l.at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...l.turn)),
        new THREE.Vector3(l.size, l.size, 1),
      ),
    );
  });
  return g;
}

/** The letters of a block standing on its edge: on its two ends and, large, on the pole face. */
const BLOCK: PoleShape = {
  size: [POLE.t, POLE.h, POLE.d],
  letters: [
    { at: [0, 0, POLE.d / 2 + 0.0006], turn: [0, 0, 0], size: 0.042 },
    { at: [0, 0, -POLE.d / 2 - 0.0006], turn: [0, Math.PI, 0], size: 0.042 },
    { at: [POLE.t / 2 + 0.0006, 0.012, 0], turn: [0, Math.PI / 2, 0], size: 0.075 },
  ],
};

export interface Poles {
  north: THREE.Group;
  south: THREE.Group;
  /** B⃗ along +x (1): the north pole is on the left; −1: it is on the right. */
  set: (sign: 1 | -1) => void;
}

/**
 * Two pole pieces with their faces to each other, `gap` from the middle, their centres `y` up the
 * parent's frame.
 */
export function addPoles(
  kit: SceneKit,
  parent: THREE.Object3D,
  name: string,
  shape: PoleShape = BLOCK,
  gap: number = GAP,
  y: number = AXIS,
): Poles {
  const north = addPole(kit, parent, true, shape);
  const south = addPole(kit, parent, false, shape);
  north.name = `${name}-north`;
  south.name = `${name}-south`;
  const x = gap + shape.size[0] / 2;
  return {
    north,
    south,
    set(sign) {
      north.position.set(-sign * x, y, 0);
      south.position.set(sign * x, y, 0);
      north.rotation.y = sign > 0 ? 0 : Math.PI;
      south.rotation.y = sign > 0 ? Math.PI : 0;
    },
  };
}

/** The U of thick steel that holds the poles, standing on the bench. */
export function addYoke(kit: SceneKit, b: Built): void {
  // Forged steel, darker than the apparatus' painted housings.
  const grey = new THREE.Color(kit.color('--place-steel'));
  grey.lerp(new THREE.Color(kit.color('--place-ink')), 0.5);
  const steel = kit.solid(`#${grey.getHexString()}`, { roughness: 0.42, metalness: 0.6 });
  const [w, h, foot] = [MAGNET.half, MAGNET.top - BENCH, 0.022];
  const inner = w - YOKE;
  const u = new THREE.Shape([
    new THREE.Vector2(-w, 0),
    new THREE.Vector2(w, 0),
    new THREE.Vector2(w, h),
    new THREE.Vector2(inner, h),
    new THREE.Vector2(inner, foot),
    new THREE.Vector2(-inner, foot),
    new THREE.Vector2(-inner, h),
    new THREE.Vector2(-w, h),
  ]);
  const [depth, bevel] = [0.11, 0.002];
  b.from([0, BENCH, 0]);
  b.add(
    steel,
    new THREE.ExtrudeGeometry(u, {
      depth: depth - 2 * bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: kit.tier === 'high' ? 3 : 1,
    }),
    [0, 0, -depth / 2 + bevel],
  );
  b.from();
}

/** The fixed scale of the turntable, the plate over it, and the height of the plate's top (m). */
export const DIAL = { r: 0.1, plate: 0.069, y: BENCH + 0.041, top: BENCH + 0.049 } as const;

/** A printed degree scale: 0° along +x, counter-clockwise seen from above, numbered up to `to`. */
function scaleFace(kit: SceneKit, to: number): THREE.Material {
  const px = 1024;
  const R = px / 2;
  const ctx = canvasOf(px, px);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = ctx.strokeStyle = kit.color('--place-ink');
    ctx.translate(R, R);
    for (let deg = 0; deg < 360; deg += 5) {
      const long = deg % 30 === 0 ? 0.13 : deg % 10 === 0 ? 0.09 : 0.055;
      ctx.lineWidth = deg % 30 === 0 ? 8 : 4;
      const [c, s] = [Math.cos(deg * DEG), -Math.sin(deg * DEG)];
      ctx.beginPath();
      ctx.moveTo(0.985 * R * c, 0.985 * R * s);
      ctx.lineTo((0.985 - long) * R * c, (0.985 - long) * R * s);
      ctx.stroke();
    }
    ctx.font = '700 62px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let deg = 0; deg <= to; deg += 30)
      ctx.fillText(String(deg), 0.785 * R * Math.cos(deg * DEG), -0.785 * R * Math.sin(deg * DEG));
  }
  const map = printed(kit, ctx);
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color('--place-label'),
      map,
      roughness: 0.6,
    }),
  );
}

export interface Turntable {
  /** Turns with the plate; its origin is the middle of the plate's top, its +x the pointer. */
  group: THREE.Group;
  /** The two sockets on the base's front right, wired inside to the two posts on the plate. */
  sockets: [Socket, Socket];
}

/** The sockets look this far to the right of the front (rad): their leads stay on the bench. */
const SOCKETS_TURN = 1;

export function addTurntable(kit: SceneKit, b: Built, m: BenchMaterials, to: number): Turntable {
  b.from([0, BENCH, 0]);
  b.rod(m.dark, DIAL.r + 0.004, 0.018, [0, 0.031, 0], [0, 0, 0], DIAL.r + 0.002, 48);
  b.from([0, BENCH, 0], SOCKETS_TURN);
  b.box(m.dark, [0.09, 0.018, 0.03], [0, 0.031, DIAL.r - 0.004], 0.003);
  const front = DIAL.r + 0.011;
  const sockets: [Socket, Socket] = [
    addSocket(b, m, m.red, [-0.026, 0.031, front]),
    addSocket(b, m, m.shell, [0.026, 0.031, front]),
  ];
  b.from();
  const face = kit.mesh(
    kit.geometry(new THREE.CircleGeometry(DIAL.r, 64).rotateX(-Math.PI / 2)),
    scaleFace(kit, to),
  );
  face.name = 'turntable-scale';
  face.position.y = DIAL.y;
  face.receiveShadow = true;
  const group = new THREE.Group();
  group.name = 'turntable';
  group.position.y = DIAL.top;
  kit.scene.add(group);
  return { group, sockets };
}

/** The plate itself, drawn into the turning group: its rim, its pointer over the scale. */
export function drawPlate(b: Built, m: BenchMaterials): void {
  const h = DIAL.top - DIAL.y;
  b.rod(m.dark, DIAL.plate, h, [0, -h / 2, 0], [0, 0, 0], DIAL.plate - 0.002, 48);
  b.box(m.red, [0.036, 0.0024, 0.0045], [DIAL.plate + 0.008, -0.0012, 0], 0.001);
}

export interface FieldArrows {
  /** B⃗ in shares of the longest arrow, −1 … 1: the arrows turn round with its sign, none at 0. */
  set: (share: number) => void;
}

/**
 * The uniform field between the poles: arrows along ±x, each centred at a point of `at`, `length`
 * long at a share of 1. Two draw calls.
 */
export function addFieldArrows(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { at: readonly Vec3[]; length: number; radius: number; name: string },
): FieldArrows {
  const color = kit.color('--chart-2');
  const material = kit.solid(color, { roughness: 0.45, emissive: color, emissiveIntensity: 0.35 });
  const shaft = kit.instanced(kit.cylinder(8), material, o.at.length, parent);
  const head = kit.instanced(
    kit.shared('field-head', () => new THREE.ConeGeometry(1, 1, 14)),
    material,
    o.at.length,
    parent,
  );
  shaft.name = o.name;
  head.name = `${o.name}-heads`;
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const ways = [1, -1].map((k) =>
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(k, 0, 0),
    ),
  );
  let shown = NaN;
  const set = (share: number) => {
    if (share === shown) return;
    shown = share;
    const length = Math.abs(share) * o.length;
    shaft.visible = head.visible = length > 1e-9;
    const way = ways[share < 0 ? 1 : 0];
    if (!shaft.visible || !way) return;
    const side = share < 0 ? -1 : 1;
    const cone = Math.min(0.4 * length, 7 * o.radius);
    o.at.forEach(([x, y, z], i) => {
      p.set(x - (side * cone) / 2, y, z);
      shaft.setMatrixAt(i, m.compose(p, way, s.set(o.radius, length - cone, o.radius)));
      p.set(x + (side * (length - cone)) / 2, y, z);
      head.setMatrixAt(i, m.compose(p, way, s.set(2.6 * o.radius, cone, 2.6 * o.radius)));
    });
    shaft.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
  };
  return { set };
}

/** Rows of `n` × `n` points in the plane x = 0, `reach` from the middle of the gap at most. */
export function rows(n: number, reach: number, y = AXIS): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++)
      out.push([0, y + reach * ((2 * i) / (n - 1) - 1), reach * ((2 * k) / (n - 1) - 1)]);
  return out;
}
