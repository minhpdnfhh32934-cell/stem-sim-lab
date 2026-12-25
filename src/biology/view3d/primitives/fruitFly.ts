/**
 * Stylised fruit flies (Drosophila), as Morgan's crosses need them: head with two large eyes,
 * bristled thorax, banded abdomen, six jointed legs and two veined wings. What a lesson reads off a
 * fly is what it passes in: the sex (the female is larger with a pointed, evenly banded abdomen; the
 * male smaller with a round, dark-tipped one), the body colour, the eye colour and the wings (long
 * or vestigial). The shapes are an illustration.
 *
 * Every fly of a scene is drawn from the same few instanced meshes (two bodies, the eyes, a left and
 * a right wing, the shadows), and `pose` moves one without allocating.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEUTRAL, type SceneKit, type Vec3 } from '../kit';
import { solid } from '../materials';

export type FlySex = 'female' | 'male';
export type FlyWings = 'long' | 'vestigial';

export interface FlyLook {
  sex: FlySex;
  wings: FlyWings;
  /** Body and eye colours (theme token values). */
  body: string;
  eyes: string;
}

export interface FlyPose {
  at: Vec3;
  /** Turn about the vertical (rad): 0 looks along +x, negative turns the head to the viewer. */
  yaw: number;
  /** Size (0: not there yet). */
  scale: number;
  /** How far the wings are spread beyond their resting place (rad). */
  open?: number;
  /** The wings' beat (rad, up positive). */
  beat?: number;
}

export interface Flies {
  pose(i: number, p: FlyPose): void;
  /** After the last `pose` of a frame. */
  done(): void;
}

/** A female at scale 1: from the abdomen's tip to the face, and the width across the feet. */
export const FLY = { length: 2.02, width: 2.1, height: 1.02, male: 0.82 } as const;

/** Shades of the body colour (vertex colours multiply the fly's own colour). */
const SHADE = { pale: 1, plain: 0.86, leg: 0.6, band: 0.3, bristle: 0.16 } as const;

type Shade = number | ((x: number, y: number, z: number) => number);

/** Keeps position and normal, and paints each vertex a shade of the body colour. */
function painted(g: THREE.BufferGeometry, shade: Shade): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  const p = g.attributes.position as THREE.BufferAttribute;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++)
    c.fill(
      typeof shade === 'number' ? shade : shade(p.getX(i), p.getY(i), p.getZ(i)),
      3 * i,
      3 * i + 3,
    );
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** An ellipsoid whose poles lie on the fly's long axis, so rings of colour go round the body. */
function ovoid(at: Vec3, r: Vec3, sides: number, rings: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, sides, rings);
  g.rotateZ(Math.PI / 2);
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion(),
      new THREE.Vector3(...r),
    ),
  );
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A tapering limb from a to b. */
function limb(a: Vec3, b: Vec3, r0: number, r1: number, sides = 6): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(from);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      from.addScaledVector(d, 0.5),
      new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  return g;
}

/** Hip, knee, ankle and toe of the front, middle and hind leg (the side with z > 0). */
const LEGS: readonly (readonly [Vec3, Vec3, Vec3, Vec3])[] = [
  [
    [0.44, 0.42, 0.14],
    [0.62, 0.6, 0.42],
    [0.86, 0.12, 0.56],
    [1.02, 0.02, 0.62],
  ],
  [
    [0.26, 0.4, 0.18],
    [0.28, 0.7, 0.58],
    [0.24, 0.13, 0.86],
    [0.2, 0.02, 1.05],
  ],
  [
    [0.08, 0.4, 0.16],
    [-0.24, 0.7, 0.52],
    [-0.52, 0.13, 0.74],
    [-0.72, 0.02, 0.86],
  ],
];

/** The abdomen from its front (0) to its tip (1): dark at the hind edge of each segment. */
function abdomenShade(sex: FlySex, u: number, under: boolean): number {
  if (under) return SHADE.pale;
  if (sex === 'male' && u > 0.66) return SHADE.band;
  return (u * 6) % 1 > 0.55 ? SHADE.band : SHADE.pale;
}

function bodyGeometry(sex: FlySex, seg: number): THREE.BufferGeometry {
  const sides = Math.max(10, seg);
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, shade: Shade) => parts.push(painted(g, shade));
  const flip = (p: Vec3, s: 1 | -1): Vec3 => [p[0], p[1], s * p[2]];

  // Thorax with two darker stripes along the back, the small shield behind it, neck and head.
  add(ovoid([0.27, 0.64, 0], [0.37, 0.33, 0.31], sides, 14), (_x, y, z) =>
    y > 0.8 && Math.abs(Math.abs(z) - 0.09) < 0.035 ? 0.62 : SHADE.plain,
  );
  add(ovoid([-0.09, 0.83, 0], [0.13, 0.07, 0.13], 10, 6), SHADE.plain);
  add(ovoid([0.62, 0.62, 0], [0.1, 0.12, 0.12], 8, 6), SHADE.plain);
  add(ovoid([0.78, 0.63, 0], [0.16, 0.22, 0.25], sides, 10), SHADE.pale);
  // Proboscis and antennae.
  add(limb([0.82, 0.48, 0], [0.86, 0.3, 0], 0.05, 0.065), SHADE.leg);
  for (const s of [1, -1] as const) {
    add(ovoid([0.95, 0.69, s * 0.06], [0.06, 0.05, 0.035], 6, 5), SHADE.leg);
    add(limb([0.98, 0.7, s * 0.07], [1.1, 0.82, s * 0.16], 0.01, 0.003, 4), SHADE.bristle);
  }

  // Abdomen: the female's tapers to a point, the male's is short, round and dark at the tip.
  const back = sex === 'female' ? 1.02 : 0.84;
  const front = 0.03;
  const abdomen = new THREE.SphereGeometry(1, sides, 26);
  abdomen.rotateZ(Math.PI / 2);
  const p = abdomen.attributes.position as THREE.BufferAttribute;
  const shades: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const u = (1 - p.getX(i)) / 2;
    const taper = sex === 'female' ? 1 - 0.42 * u * u : 1 - 0.1 * u;
    const y = p.getY(i);
    shades.push(abdomenShade(sex, u, y < -0.35 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2))));
    p.setXYZ(
      i,
      front - u * back,
      0.55 - 0.1 * u + 0.32 * y * taper,
      (sex === 'female' ? 0.35 : 0.31) * p.getZ(i) * taper,
    );
  }
  abdomen.computeVertexNormals();
  let k = 0;
  add(abdomen, () => shades[k++] ?? 1);

  for (const s of [1, -1] as const) {
    for (const [hip, knee, ankle, toe] of LEGS) {
      add(limb(flip(hip, s), flip(knee, s), 0.055, 0.038), SHADE.leg);
      add(limb(flip(knee, s), flip(ankle, s), 0.036, 0.022), SHADE.leg);
      add(limb(flip(ankle, s), flip(toe, s), 0.022, 0.014, 5), SHADE.leg);
    }
    // Bristles, leaning back.
    for (const [x, z, y] of [
      [0.44, 0.1, 0.92],
      [0.28, 0.16, 0.94],
      [0.1, 0.12, 0.9],
      [-0.12, 0.08, 0.89],
    ] as const)
      add(
        limb([x, y, s * z], [x - 0.13, y + 0.13, s * (z + 0.02)], 0.011, 0.002, 4),
        SHADE.bristle,
      );
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** Both eyes: they take up most of the sides of the head, as in life. */
function eyesGeometry(seg: number): THREE.BufferGeometry {
  const parts = [1, -1].map((s) => {
    const g = ovoid([0.8, 0.67, s * 0.185], [0.155, 0.205, 0.125], Math.max(10, seg), 10);
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Where the wings are joined to the thorax, and their length. */
const HINGE: Vec3 = [0.2, 0.86, 0.13];
const WING = 1.62;
const WING_HALF = 0.31;
/** At rest: a little open (the banded abdomen shows between them), the tips slightly raised. */
const REST_OPEN = 0.26;

/** Half the wing's width at a share u of its length. */
function halfChord(u: number): number {
  if (u >= 1) return 0;
  if (u > 0.62) return WING_HALF * Math.sqrt(1 - ((u - 0.62) / 0.38) ** 2);
  return WING_HALF * (0.16 + 0.84 * Math.sin((Math.PI / 2) * (u / 0.62)) ** 1.15);
}

/**
 * One wing lying in the xz plane, its joint at the origin, pointing along −x: a clear membrane and
 * its veins as flat ribbons on it (one draw: each vertex carries its own opacity).
 */
function wingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const at = (u: number, v: number): [number, number, number] => [
    -WING * u,
    0.05 * (1 - v * v) * Math.sin(Math.PI * Math.min(1, u)),
    side * v * halfChord(u),
  ];
  const push = (p: readonly number[], shade: number, alpha: number) => {
    pos.push(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
    col.push(shade, shade, shade, alpha);
    return pos.length / 3 - 1;
  };
  const rows = 18;
  const cols = 4;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) push(at(i / rows, (2 * j) / cols - 1), 1, 0.4);
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
  const vein = (path: readonly (readonly [number, number])[], width = 0.011) => {
    let last: [number, number] | null = null;
    path.forEach(([u, v], i) => {
      const here = at(u, v);
      const [u0, v0] = path[Math.max(0, i - 1)] ?? [u, v];
      const [u1, v1] = path[Math.min(path.length - 1, i + 1)] ?? [u, v];
      const a = at(u0, v0);
      const b = at(u1, v1);
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const l = Math.hypot(dx, dz) || 1;
      const nx = (-dz / l) * width;
      const nz = (dx / l) * width;
      const p = push([here[0] + nx, here[1] + 0.004, here[2] + nz], 0.2, 0.92);
      const q = push([here[0] - nx, here[1] + 0.004, here[2] - nz], 0.2, 0.92);
      if (last) index.push(last[0], last[1], p, last[1], q, p);
      last = [p, q];
    });
  };
  const line = (u0: number, u1: number, v: (u: number) => number, n = 10) =>
    Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const u = u0 + ((u1 - u0) * i) / n;
      return [u, v(u)];
    });
  // The strong front edge, the hind margin, four long veins and the two cross-veins.
  vein(
    line(0, 1, () => 1, 18),
    0.02,
  );
  vein(line(0, 1, () => -1, 18));
  vein(line(0.05, 0.9, (u) => 0.45 + 0.5 * u));
  vein(line(0.05, 1, (u) => 0.12 + 0.28 * u));
  vein(line(0.05, 0.99, (u) => -0.1 - 0.15 * u));
  vein(line(0.05, 0.78, (u) => -0.3 - 0.75 * u * u));
  vein([
    [0.4, 0.23],
    [0.41, -0.16],
  ]);
  vein([
    [0.62, -0.2],
    [0.6, -0.57],
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
}

/** Every fly of the scene; all start hidden (`scale` 0) until they are posed. */
export function flies(kit: SceneKit, looks: readonly FlyLook[]): Flies {
  const n = looks.length;
  const chitin = kit.own(solid(NEUTRAL, kit.tier, { roughness: 0.42, clearcoat: 0.35 }));
  chitin.vertexColors = true;
  const eye = kit.own(solid(NEUTRAL, kit.tier, { roughness: 0.3, clearcoat: 0.6 }));
  const membrane = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-fly-wing'),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      roughness: 0.22,
      metalness: 0,
    }),
  );
  /** Which instance of its body mesh each fly is. */
  const slot: number[] = [];
  const bodies = {} as Record<FlySex, THREE.InstancedMesh | null>;
  const color = new THREE.Color();
  for (const sex of ['female', 'male'] as const) {
    const mine = looks.flatMap((l, i) => (l.sex === sex ? [i] : []));
    bodies[sex] = mine.length
      ? kit.instanced(
          kit.shared(`fly-body|${sex}`, () => bodyGeometry(sex, kit.seg)),
          chitin,
          mine.length,
        )
      : null;
    if (bodies[sex]) bodies[sex].name = 'fly-body';
    mine.forEach((i, k) => {
      slot[i] = k;
      bodies[sex]?.setColorAt(k, color.set(looks[i]?.body ?? NEUTRAL));
    });
  }
  const eyes = kit.instanced(
    kit.shared('fly-eyes', () => eyesGeometry(kit.seg)),
    eye,
    n,
  );
  eyes.name = 'fly-eyes';
  looks.forEach((l, i) => {
    eyes.setColorAt(i, color.set(l.eyes));
  });
  const wings = ([1, -1] as const).map((s) => {
    const m = kit.instanced(
      kit.shared(`fly-wing|${String(s)}`, () => wingGeometry(s)),
      membrane,
      n,
    );
    m.name = 'fly-wing';
    m.renderOrder = 4;
    return { m, s };
  });
  // One soft shadow under each fly: the kit's own ellipse, instanced.
  const one = kit.shadow(0, 1, 1, 0.42);
  one.removeFromParent();
  const shadows = kit.instanced(one.geometry, one.material as THREE.Material, n);
  shadows.renderOrder = -1;
  shadows.raycast = () => undefined;
  const all = [bodies.female, bodies.male, eyes, shadows, ...wings.map((w) => w.m)].filter(
    (m) => m !== null,
  );
  for (const m of [bodies.female, bodies.male]) if (m) m.castShadow = kit.shadows;

  const base = new THREE.Matrix4();
  const joint = new THREE.Matrix4();
  const m4 = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const pose = (i: number, o: FlyPose) => {
    const look = looks[i];
    if (!look) return;
    const size = Math.max(1e-4, o.scale) * (look.sex === 'male' ? FLY.male : 1);
    base.compose(
      p.set(o.at[0], o.at[1], o.at[2]),
      q.setFromEuler(e.set(0, o.yaw, 0)),
      sc.setScalar(size),
    );
    const k = slot[i] ?? 0;
    bodies[look.sex]?.setMatrixAt(k, base);
    eyes.setMatrixAt(i, base);
    // Vestigial wings: the same wing as a crumpled stub, held away from the body.
    const stub = look.wings === 'vestigial';
    const open = (stub ? 0.95 : REST_OPEN) + (o.open ?? 0);
    for (const { m, s } of wings) {
      joint.compose(
        p.set(HINGE[0], HINGE[1], s * HINGE[2]),
        q.setFromEuler(e.set(-s * (o.beat ?? 0), s * open, stub ? -0.35 : -0.05, 'YXZ')),
        stub ? sc.set(0.27, 2.2, 0.46) : sc.setScalar(1),
      );
      m.setMatrixAt(i, m4.multiplyMatrices(base, joint));
    }
    m4.compose(
      p.set(o.at[0], o.at[1] + 0.012, o.at[2]),
      q.setFromEuler(e.set(-Math.PI / 2, 0, o.yaw)),
      sc.set(1.25 * size, 0.85 * size, 1),
    );
    shadows.setMatrixAt(i, m4);
  };
  const done = () => {
    for (const m of all) m.instanceMatrix.needsUpdate = true;
  };
  looks.forEach((_, i) => {
    pose(i, { at: [0, 0, 0], yaw: 0, scale: 0 });
  });
  done();
  return { pose, done };
}
