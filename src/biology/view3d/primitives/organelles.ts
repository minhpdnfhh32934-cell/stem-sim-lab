/**
 * Shapes of a cell's organelles as a good textbook plate shows them, cut open where the inside is
 * the point (illustration: shapes only, no size or count is data). Geometry only, in the unit
 * frames named below; each lesson gives place, scale and colour. Vertices carry a grey shade
 * (`color`) for the layers at a cut.
 */
import * as THREE from 'three';
import type { Vec3 } from '../numbers';
import { Patches, cutShell, dishSurface, type Body } from './cutaway';

const TAU = Math.PI * 2;

// ── The nucleus: a ball with a quarter cut out ────────────────────────────────────────────────

/** Half the angle of the cut-out quarter, around the ball's y axis and opening towards +z. */
export const WEDGE_HALF = 0.86;
/** The inner side of the double envelope, as a share of the radius. */
const ENVELOPE_IN = 0.93;

/** A point of the ball at `turn` around y (0: +z) and `up` from its equator. */
const onBall = (r: number, turn: number, up: number): Vec3 => [
  r * Math.sin(turn) * Math.cos(up),
  r * Math.sin(up),
  r * Math.cos(turn) * Math.cos(up),
];

/** Unit ball without its quarter: the skin, with the thickness of its wall at the two cuts. */
export function wedgeSkin(cols: number, rows: number, inner = ENVELOPE_IN): THREE.BufferGeometry {
  const p = new Patches();
  const up = (i: number) => (i / rows - 0.5) * Math.PI;
  const span = TAU - 2 * WEDGE_HALF;
  p.grid(rows, cols, (i, j) => onBall(1, WEDGE_HALF + (span * j) / cols, up(i)));
  // Two membranes with a light gap between them, on both cut faces.
  const bands = [
    [1, 1 - (1 - inner) * 0.32, 0.6],
    [1 - (1 - inner) * 0.32, inner + (1 - inner) * 0.32, 1.25],
    [inner + (1 - inner) * 0.32, inner, 0.6],
  ] as const;
  for (const side of [1, -1])
    for (const [r0, r1, shade] of bands)
      p.grid(
        1,
        rows * 2,
        (i, j) =>
          [
            ...onBall(i ? r1 : r0, side * WEDGE_HALF, (j / (rows * 2) - 0.5) * Math.PI),
            shade,
          ] as const,
        { flip: side < 0 },
      );
  return p.build();
}

/** The two cut faces inside the wall of `wedgeSkin`, darker towards the crease. */
export function wedgeFaces(rows: number, inner = ENVELOPE_IN): THREE.BufferGeometry {
  const p = new Patches();
  for (const side of [1, -1])
    p.grid(
      4,
      rows * 2,
      (i, j) => {
        const r = inner * (1 - i / 4);
        return [
          ...onBall(r, side * WEDGE_HALF, (j / (rows * 2) - 0.5) * Math.PI),
          0.72 + 0.28 * (r / inner),
        ] as const;
      },
      { flip: side < 0 },
    );
  return p.build();
}

/** A point on a cut face: r out from the middle, `up` its angle in the face, `off` in front of it. */
export function onWedgeFace(side: 1 | -1, r: number, up: number, off: number): Vec3 {
  const [x, y, z] = onBall(r, side * WEDGE_HALF, up);
  // The face looks into the opening.
  return [x - side * off * Math.cos(WEDGE_HALF), y, z + off * Math.sin(WEDGE_HALF)];
}

/** Whether a point of the unit ball's surface is still there (with `margin` rad to spare). */
export const onSkin = ([x, , z]: Vec3, margin = 0): boolean =>
  Math.abs(Math.atan2(x, z)) > WEDGE_HALF + margin;

/** A nuclear pore: a ring around a dark opening, radius 1, facing +z. */
export function poreGeometry(tier: 'low' | 'medium' | 'high'): THREE.BufferGeometry {
  const around = tier === 'high' ? 14 : 9;
  return new Patches()
    .add(new THREE.TorusGeometry(0.78, 0.3, 5, around))
    .add(new THREE.CircleGeometry(0.7, around), 0.28)
    .build();
}

// ── Tubes ─────────────────────────────────────────────────────────────────────────────────────

/** One geometry of smooth tubes through several paths. */
export function tubeSet(
  paths: readonly (readonly Vec3[])[],
  radius: number,
  o: {
    radial?: number;
    perPoint?: number;
    closed?: boolean;
    /** Round ends (an open tube shows its hollow end). */
    caps?: boolean;
    /** Light or dark of each point of the surface (path k). */
    shade?: (x: number, y: number, z: number, k: number) => number;
  } = {},
): THREE.BufferGeometry {
  const p = new Patches();
  for (const [k, path] of paths.entries()) {
    const curve = new THREE.CatmullRomCurve3(
      path.map((v) => new THREE.Vector3(...v)),
      o.closed ?? false,
      'centripetal',
    );
    const tube = new THREE.TubeGeometry(
      curve,
      Math.max(2, Math.round(path.length * (o.perPoint ?? 3))),
      radius,
      o.radial ?? 7,
      o.closed ?? false,
    );
    const { shade } = o;
    const own = shade ? (x: number, y: number, z: number) => shade(x, y, z, k) : 1;
    p.add(tube, own);
    if (o.caps)
      for (const end of [path[0], path[path.length - 1]])
        if (end) p.add(new THREE.SphereGeometry(radius, o.radial ?? 7, 5).translate(...end), own);
  }
  return p.build();
}

/**
 * A net of bent tubes (smooth ER) lying across the direction `up`: knots no thicker than the
 * tubes, and joins that may arch towards `up` by their third number.
 */
export function tubeNet(
  knots: readonly Vec3[],
  joins: readonly (readonly [number, number, number?])[],
  radius: number,
  up: Vec3,
): THREE.BufferGeometry {
  const p = new Patches();
  for (const [x, y, z] of knots)
    p.add(new THREE.SphereGeometry(radius * 1.02, 10, 7).translate(x, y, z));
  const out = new THREE.Vector3(...up);
  for (const [a, b, arch = 0] of joins) {
    const [s, t] = [knots[a], knots[b]];
    if (!s || !t) continue;
    const [from, to] = [new THREE.Vector3(...s), new THREE.Vector3(...t)];
    // Bent to one side and the other by turns, or the net reads as scaffolding.
    const aside = out
      .clone()
      .cross(to.clone().sub(from))
      .multiplyScalar((a + b) % 2 ? 0.36 : -0.36);
    const mid = from.clone().lerp(to, 0.5).add(aside).addScaledVector(out, arch);
    p.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 8, radius, 8));
  }
  return p.build();
}

// ── Mitochondrion ─────────────────────────────────────────────────────────────────────────────

/** Unit capsule along y (radius 1, 4 long) cut open at z = MITO_CUT. */
const MITO: Body = { shape: 'capsule', half: [2, 1, 1] };
export const MITO_CUT = 0.3;
const MITO_FLOOR = 0.42;

/** The outer wall of a mitochondrion, cut open towards +z. */
export const mitoShell = (cols: number, rows: number): THREE.BufferGeometry =>
  cutShell(MITO, { inner: -0.13, outer: 0, cut: MITO_CUT, lip: MITO_FLOOR, cols, rows }).rotateZ(
    Math.PI / 2,
  );

/** The matrix inside it. */
export const mitoMatrix = (cols: number): THREE.BufferGeometry =>
  dishSurface(
    { shape: 'capsule', half: [1.88, 0.88, 1] },
    { lip: MITO_FLOOR - MITO_CUT, depth: 0.06 },
    { rows: 3, cols },
  ).rotateZ(Math.PI / 2);

/** The inner membrane seen from above: along the wall, with folds (cristae) reaching inwards. */
function cristaePath(): [number, number][] {
  const out: [number, number][] = [];
  const [hx, hy] = [1.72, 0.72];
  const wall = (x: number) => {
    const past = Math.max(0, Math.abs(x) - (hx - hy));
    return Math.sqrt(Math.max(0, hy * hy - past * past));
  };
  const finger = (x: number, side: 1 | -1, way: 1 | -1) => {
    const w = 0.085 * way;
    const reach = -0.42 * side;
    const y = side * wall(x);
    out.push([x - 1.6 * w, y], [x - w, y * 0.72], [x - w, reach], [x, reach - 0.09 * side]);
    out.push([x + w, reach], [x + w, y * 0.72], [x + 1.6 * w, y]);
  };
  // Along the upper wall to the right, round the end, back along the lower wall, round the other.
  for (const x of [-1.05, -0.35, 0.35, 1.05]) finger(x, 1, 1);
  for (const a of [0.9, 0.45, 0, -0.45, -0.9])
    out.push([hx - hy + hy * Math.cos(a), hy * Math.sin(a)]);
  for (const x of [0.7, 0, -0.7]) finger(x, -1, -1);
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9])
    out.push([-(hx - hy) - hy * Math.cos(a), hy * Math.sin(a)]);
  return out;
}

/** The inner membrane: a folded upright sheet standing in the matrix. */
export function mitoCristae(steps: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    cristaePath().map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'centripetal',
  );
  const at = curve.getSpacedPoints(steps);
  const half = 0.05;
  const top = MITO_CUT - 0.08;
  const foot = MITO_CUT - MITO_FLOOR - 0.1;
  // Across the sheet: up one side, over its rounded edge, down the other.
  const across: [number, number, number][] = [
    [half, foot, 0.62],
    [half, top - 0.04, 1],
    [0, top, 1.12],
    [-half, top - 0.04, 1],
    [-half, foot, 0.62],
  ];
  return new Patches()
    .grid(
      4,
      steps,
      (i, j) => {
        const p = at[j] ?? at[0];
        const q = at[(j + 1) % steps] ?? p;
        if (!p || !q) return [0, 0, 0];
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const [off, z, shade] = across[i] ?? [0, 0, 1];
        return [p.x + (off * (q.y - p.y)) / l, p.y - (off * (q.x - p.x)) / l, z, shade];
      },
      { wrap: true },
    )
    .build()
    .rotateZ(Math.PI / 2);
}

// ── Chloroplast ───────────────────────────────────────────────────────────────────────────────

/** True proportions of the lens (x long, z towards the cut); the unit shapes are divided by it. */
export const CHLORO_HALF: Vec3 = [1, 0.62, 0.5];
const CHLORO: Body = { shape: 'sphere', half: CHLORO_HALF };
export const CHLORO_CUT = 0.1;
const CHLORO_LIP = 0.16;
const toUnit = (g: THREE.BufferGeometry) =>
  g.scale(1 / CHLORO_HALF[0], 1 / CHLORO_HALF[1], 1 / CHLORO_HALF[2]);

export const chloroShell = (cols: number, rows: number): THREE.BufferGeometry =>
  toUnit(
    cutShell(CHLORO, {
      inner: -0.1,
      outer: 0,
      cut: CHLORO_CUT,
      lip: CHLORO_LIP,
      cols,
      rows,
      // Its envelope is two membranes.
      bilayer: true,
    }),
  );

export const chloroStroma = (cols: number): THREE.BufferGeometry =>
  toUnit(
    dishSurface(
      { shape: 'sphere', half: [0.92, 0.54, 0.5] },
      { lip: CHLORO_LIP - CHLORO_CUT, depth: 0.05 },
      { rows: 3, cols },
    ),
  );

/** Thylakoids: stacks of flat discs (grana) joined by thin sheets. */
export function chloroGrana(sides: number): THREE.BufferGeometry {
  const p = new Patches();
  const stacks: [number, number, number][] = [
    [-0.66, 0.03, 4],
    [-0.35, 0.25, 5],
    [-0.33, -0.22, 5],
    [0.02, 0.02, 6],
    [0.36, 0.25, 5],
    [0.38, -0.2, 5],
    [0.69, 0.05, 4],
  ];
  const floor = CHLORO_CUT - CHLORO_LIP - 0.06;
  for (const [x, y, n] of stacks)
    for (let k = 0; k < n; k++)
      p.add(
        new THREE.CylinderGeometry(0.14, 0.14, 0.052, sides, 1, true)
          .rotateX(Math.PI / 2)
          .translate(x, y, floor + 0.03 + k * 0.07),
        // Light and dark by turns: a stack of coins, not one drum.
        k % 2 ? 0.62 : 1,
      ).add(
        // Only the upper face of a disc is ever seen.
        new THREE.CircleGeometry(0.14, sides).translate(x, y, floor + 0.056 + k * 0.07),
        k % 2 ? 0.62 : 1,
      );
  const joins: [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [3, 4],
    [3, 5],
    [4, 6],
    [5, 6],
  ];
  for (const [a, b] of joins) {
    const [s, t] = [stacks[a], stacks[b]];
    if (!s || !t) continue;
    const [dx, dy] = [t[0] - s[0], t[1] - s[1]];
    p.add(
      new THREE.BoxGeometry(Math.hypot(dx, dy), 0.17, 0.03)
        .rotateZ(Math.atan2(dy, dx))
        .translate((s[0] + t[0]) / 2, (s[1] + t[1]) / 2, floor + 0.1),
      0.8,
    );
  }
  return toUnit(p.build());
}

// ── Golgi ─────────────────────────────────────────────────────────────────────────────────────

/**
 * One flattened sac: x and z within ±1, thin along y with swollen rims, its two ends bent by
 * `bend` towards +y (all in shares of the caller's scale).
 */
export function golgiSac(segments: number, bend: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, segments, Math.max(8, Math.round(segments / 2)));
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = Math.min(1, Math.hypot(x, z));
    // Out to the rim soon, so the flat of the sac is wide and its edge round.
    const wide = out > 0 ? out ** 0.55 / out : 1;
    const thick = 0.55 + 0.45 * out ** 4;
    p.setXYZ(
      i,
      x * wide,
      Math.sign(y) * Math.sqrt(Math.abs(y)) * thick + bend * (x * wide) ** 2,
      z * wide,
    );
  }
  g.computeVertexNormals();
  return g;
}

// ── Centriole ─────────────────────────────────────────────────────────────────────────────────

/** A barrel of nine blades of three little tubes each (radius 1, height 1, along y). */
export function centrioleGeometry(sides: number): THREE.BufferGeometry {
  const p = new Patches();
  for (let k = 0; k < 9; k++)
    for (let j = 0; j < 3; j++) {
      const a = (k / 9) * TAU + j * 0.2;
      const r = 0.84 - j * 0.2;
      p.add(
        new THREE.CylinderGeometry(0.15, 0.15, 1, sides).translate(
          r * Math.cos(a),
          0,
          r * Math.sin(a),
        ),
        1 - 0.13 * j,
      );
    }
  return p.build();
}
