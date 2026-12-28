/**
 * The 3D scene of "Điện trường" (three.js, on the biology scene kit): the charges as polished
 * spheres with their sign inlaid (+ --chart-4, − --chart-1, as in 2D), the field lines of `field3d`
 * as fine tubes in two draw calls (solid, and dashed where the tracer's step budget cut a line; a
 * line that runs on past the traced region fades out), one arrowhead per line, the points E = 0,
 * point M with E⃗, both moved by the run; or, for the capacitor, two metal plates with the uniform
 * field between them, its lines drawn the same way. Nothing glides along the lines: it would be taken for moving charges.
 */
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';
import { addLine, addMovingArrow, tagBeyond, type Vec3 } from '../view3d/arrow';
import { Built, addSign, benchMaterials } from '../view3d/electricBench';
import { canvasOf, printed } from '../view3d/props';
import { fading, type Field3D, type Line3D } from './field3d';
import type { Plates } from './model';
import { FE } from './probe';

export interface FieldTexts {
  /** Names of the charges (q₁, q₂, q₃) and of point M. */
  charges: string[];
  M: string;
  E: string;
  nul: string;
}

export interface FieldScene extends Bio3DScene {
  state(): {
    lines: number;
    cut: number;
    arrowheads: number;
    /** Lines that run towards the viewer: no arrowhead on them. */
    bare: number;
    charges: number;
    nulls: number;
    /** Where M is drawn. */
    probe: [number, number];
  };
}

/**
 * Seen almost side-on, a little from above: the gap between the plates and the field across it
 * show (seen from above, the plates would hide it).
 */
export const PLATES_VIEW: Vec3 = [0.32, 0.2, 1];
/** Point charges: near the 2D picture, turned enough for the lines to stand out in space. */
export const POINTS_VIEW: Vec3 = [0.42, 0.34, 1];

/** Length of E⃗ at M: a quarter of the view's height (the 2D picture's `vectorScale(…, 0.25)`). */
export const E_SHARE = 0.25;

/** Width of the field lines (CSS px) at the picture's middle: wider in front, finer behind. */
export const FIELD_LINE_PX = 2.8;

/** Arrowheads (radius, length) in shares of the picture's size: about 12 px long on the stage. */
export const HEAD = { r: 0.0135, h: 0.05 };

/** Depth of the drawn plates, in shares of their width: one sees between them. */
const PLATE_DEPTH = 0.55;

/** Ends of every piece and how much of the line shows there (three times): 1, down to 0 on an open line. */
export function segments(lines: readonly Line3D[]) {
  const n = lines.reduce((a, l) => a + Math.max(0, l.points.length - 1), 0);
  const positions = new Float32Array(n * 6);
  const shown = new Float32Array(n * 6);
  let k = 0;
  for (const l of lines) {
    const faded = fading(l);
    for (let i = 0; i + 1 < l.points.length; i++) {
      for (const j of [i, i + 1]) {
        positions.set(l.points[j] ?? [0, 0, 0], k);
        shown.fill(1 - (faded[j] ?? 0), k, k + 3);
        k += 3;
      }
    }
  }
  return { positions, shown };
}

/**
 * Reads the vertex colours as opacity: a fading line lets through whatever lies behind it, the
 * darker edge of the stage or another line. No round ends: two of them would show at every joint.
 * Across its width a line is shaded like a thin tube, lighter along its middle, but only as far as
 * its pixels can show that: on a line of two pixels the shading and a wide soft edge made beads.
 */
export function fadeByVertex(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    `float pixel = fwidth(vUv.x);
if (abs(vUv.y) > 1.0) discard;
float bulge = sqrt(max(0.0, 1.0 - vUv.x * vUv.x));
float tube = 1.0 - smoothstep(0.3, 0.8, pixel);
diffuseColor.rgb *= mix(0.88, 0.55 + 0.5 * bulge, tube);
diffuseColor.rgb += 0.16 * tube * pow(bulge, 8.0);
alpha *= clamp((1.0 - abs(vUv.x)) / pixel, 0.0, 1.0);
alpha *= vNear;
alpha *= vColor.r;`,
  );
}

/**
 * Lines with depth: at the distance `reach` (world units) a line has its own width; nearer it is
 * wider, farther finer and paler, as a tube in space would be.
 */
export function widthByDepth(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'uniform float reach;\nvarying float vNear;\nvoid main() {')
    .replace(
      'offset *= linewidth;',
      `float near = reach / max(1e-6, position.y < 0.5 ? clipStart.w : clipEnd.w);
offset *= linewidth * clamp(near, 0.5, 3.0);
vNear = clamp(1.5 * near - 0.5, 0.35, 1.0);`,
    );
  shader.fragmentShader = shader.fragmentShader.replace(
    'void main() {',
    'varying float vNear;\nvoid main() {',
  );
}

/** Cosines of the angles to the view: a head is well seen from 40° on, a loose ball below 34°. */
const [SEEN, BALL] = [Math.cos((40 * Math.PI) / 180), Math.cos((34 * Math.PI) / 180)];

/**
 * Where a line carries its arrowhead, seen along `view` (unit): the point nearest to its middle
 * where it runs well across the view, else where it does so most. None on a line that runs towards
 * the viewer all along: its head would be taken for a particle. Not near its ends, nor faded.
 */
export function headSpot(l: Line3D, view: THREE.Vector3): { at: Vec3; dir: THREE.Vector3 } | null {
  const faded = fading(l);
  const n = l.points.length;
  let best: { at: Vec3; dir: THREE.Vector3 } | null = null;
  let least = BALL;
  for (let step = 0; step < n; step++) {
    // From the middle outwards: n/2, n/2 + 1, n/2 − 1, …
    const i = Math.floor(n / 2) + (step % 2 ? (step + 1) / 2 : -step / 2);
    const [a, b] = [l.points[i], l.points[i + 1]];
    if (!a || !b || i < 0.12 * n || i > 0.88 * n || (faded[i] ?? 0) > 0.35) continue;
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).multiplyScalar(l.dir);
    if (dir.lengthSq() === 0) continue;
    const along = Math.abs(dir.normalize().dot(view));
    if (along >= least) continue;
    least = along;
    best = { at: a, dir };
    if (along < SEEN) break;
  }
  return best;
}

/**
 * x of the lines (shares of w) in the back, middle and front rows: so spread that, seen from
 * `PLATES_VIEW`, all twelve stand one beside the other at about the same distance.
 */
const ROWS = [
  [-0.4, -0.106, 0.158, 0.389],
  [-0.382, -0.121, 0.113, 0.318],
  [-0.344, -0.114, 0.091, 0.273],
] as const;

/** The uniform field between the plates: straight lines from the + plate to the − plate. */
export function plateLines({ U, d, w }: Plates): Line3D[] {
  if (U === 0) return [];
  const y = (Math.sign(U) * d) / 2;
  return ROWS.flatMap((columns, row) =>
    columns.map((column): Line3D => {
      const x = column * w;
      const z = 0.34 * PLATE_DEPTH * w * (row - 1);
      // Pieces as short as those of a traced line: the head stands on one in the middle.
      const points = Array.from({ length: 13 }, (_, i): Vec3 => [x, y * (1 - i / 6), z]);
      return { points, dir: 1, cut: false, open: false };
    }),
  );
}

/** Unit direction from the middle of the other charges to charge `i`; up for a charge alone. */
export function away(charges: readonly { at: Vec3 }[], i: number): [number, number] {
  const own = charges[i]?.at ?? [0, 0, 0];
  const others = charges.filter((_, k) => k !== i);
  const mean = (k: 0 | 1) => others.reduce((a, c) => a + c.at[k], 0) / Math.max(1, others.length);
  const [dx, dy] = [own[0] - mean(0), own[1] - mean(1)];
  const len = Math.hypot(dx, dy);
  return others.length > 0 && len > 0 ? [dx / len, dy / len] : [0, 1];
}

/** Distance of the names M and E from the arrow, in shares of the picture's size (about 18 px). */
export const TAG_OFF = 0.09;

/**
 * Where the names of M and E⃗ stand: M's below the arrow (or beside an upright one), a little
 * behind the point, E's over its tip, so the arrow, the charges on its line and the two names never
 * cover each other, however short the arrow.
 */
export function tagSpots(at: [number, number], e: [number, number], off: number) {
  const len = Math.hypot(...e);
  const u: [number, number] = len > 0 ? [e[0] / len, e[1] / len] : [1, 0];
  const n: [number, number] = u[0] >= 0 ? [u[1], -u[0]] : [-u[1], u[0]];
  return {
    M: [at[0] + (n[0] - 0.5 * u[0]) * off, at[1] + (n[1] - 0.5 * u[1]) * off],
    E: [at[0] + e[0] - n[0] * off, at[1] + e[1] - n[1] * off],
  } satisfies Record<string, [number, number]>;
}

/** Distance of the camera from the picture's middle at which lines have their own width (sizes). */
const REACH = 2.4;
/** The same for the plates, in shares of their width: they are framed closer. */
const PLATES_REACH = 1.7;

/** A soft light round a charge, in its colour (null without a canvas): illustration. */
function glow(kit: SceneKit, color: string): THREE.SpriteMaterial | null {
  const ctx = canvasOf(128, 128);
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [
    [0, 0.6],
    [0.25, 0.42],
    [0.55, 0.13],
    [1, 0],
  ] as const) {
    ctx.globalAlpha = 1;
    const c = new THREE.Color(color);
    const [r, green, b] = c.toArray().map((v) => Math.round(255 * Math.min(1, v ** (1 / 2.2))));
    g.addColorStop(at, `rgba(${String(r)}, ${String(green)}, ${String(b)}, ${String(a)})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return kit.own(
    new THREE.SpriteMaterial({
      map: printed(kit, ctx),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.55,
    }),
  );
}

export function buildFieldScene(
  kit: SceneKit,
  /** `read` gives the engine's state (null before the first frame). */
  o: { model: Field3D; texts: FieldTexts; read: () => Float64Array | null },
): FieldScene {
  const { model: m, texts } = o;
  const v = m.view;
  const size = Math.max(v.xMax - v.xMin, v.yMax - v.yMin);
  const plus = kit.color('--chart-4');
  const minus = kit.color('--chart-1');
  const muted = kit.color('--text-muted');
  const eColor = kit.color('--chart-3');
  let arrowheads = 0;
  let bare = 0;

  /**
   * Field lines: solid and dashed (cut) in one draw call each, FIELD_LINE_PX wide at the distance
   * `reach`, and an arrowhead along E on each, where it is seen from the side at the first view.
   */
  const drawLines = (all: readonly Line3D[], name: string, from: Vec3, reach: number) => {
    for (const cut of [false, true]) {
      const lines = all.filter((l) => l.cut === cut);
      if (!lines.length) continue;
      const { positions, shown } = segments(lines);
      const geo = kit.geometry(new LineSegmentsGeometry().setPositions(positions).setColors(shown));
      const mat = kit.own(
        new LineMaterial({
          color: muted,
          vertexColors: true,
          linewidth: FIELD_LINE_PX,
          transparent: true,
          // An almost faded end in front never cuts a gap in the line behind it.
          depthWrite: false,
          toneMapped: false,
          ...(cut ? { dashed: true, dashSize: size * 0.012, gapSize: size * 0.01 } : {}),
        }),
      );
      mat.uniforms.reach = { value: reach };
      mat.onBeforeCompile = (shader) => {
        fadeByVertex(shader);
        widthByDepth(shader);
      };
      const seg = new LineSegments2(geo, mat);
      if (cut) seg.computeLineDistances();
      seg.name = cut ? `${name}-cut` : name;
      // Off the ambient occlusion pass: it darkened the thin lines to a third, their faded ends too.
      seg.userData.layer = LAYER.FX;
      kit.scene.add(seg);
    }
    const view = new THREE.Vector3(...from).normalize();
    const heads = all.flatMap((l) => headSpot(l, view) ?? []);
    bare = all.length - heads.length;
    if (!heads.length) return;
    const cone = kit.shared(`cone|${String(kit.seg)}`, () => new THREE.ConeGeometry(1, 1, kit.seg));
    const inst = kit.instanced(cone, kit.solid(muted), heads.length);
    inst.name = 'field-arrowheads';
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3(HEAD.r, HEAD.h, HEAD.r).multiplyScalar(reach / REACH);
    heads.forEach((h, k) => {
      q.setFromUnitVectors(up, h.dir);
      inst.setMatrixAt(k, mat4.compose(new THREE.Vector3(...h.at), q, s));
    });
    inst.instanceMatrix.needsUpdate = true;
    arrowheads = heads.length;
  };

  if (m.mode === 'plates') {
    const { U, d, w } = m.plates;
    const deep = PLATE_DEPTH * w;
    const mat = benchMaterials(kit);
    const b = new Built(kit, kit.scene);
    const thick = 0.07 * d;
    const painted = (color: string) => kit.solid(color, { roughness: 0.4 });
    const plate = (side: 1 | -1) => {
      // Without a voltage neither is charged; the upper one keeps its name.
      const positive = U === 0 ? side > 0 : side * U > 0;
      const y = side * (d / 2 + thick / 2);
      b.box(mat.metal, [w, thick, deep], [0, y, 0], 0.012 * d);
      // The charge on it, marked round its painted edge. None without a voltage.
      const colour = painted(positive ? plus : minus);
      const band = 0.82 * thick;
      b.box(colour, [w - 0.03 * d, band, 0.004 * d], [0, y, deep / 2]);
      b.box(colour, [0.004 * d, band, deep - 0.03 * d], [w / 2, y, 0]);
      if (U !== 0) {
        const signs = (length: number) => Math.max(3, Math.round(length / (0.28 * d)));
        const along = signs(w);
        for (let i = 0; i < along; i++)
          addSign(
            b,
            mat.porcelain,
            positive,
            [((i + 0.5) / along - 0.5) * w, y, deep / 2 + 0.002 * d],
            0.62 * thick,
          );
        const across = signs(deep);
        b.from([w / 2 + 0.002 * d, y, 0], Math.PI / 2);
        for (let i = 0; i < across; i++)
          addSign(
            b,
            mat.porcelain,
            positive,
            [((i + 0.5) / across - 0.5) * deep, 0, 0],
            0.62 * thick,
          );
        b.from();
      }
      kit.label(positive ? '+' : '−', [w / 2 + d * 0.3, y, 0], 'strong');
    };
    plate(1);
    plate(-1);
    b.done();
    drawLines(plateLines(m.plates), 'field-uniform', PLATES_VIEW, PLATES_REACH * w);
  } else {
    // Charges: a sphere each, the radius of the 2D picture's disc.
    const inlay = kit.solid(kit.color('--place-paint-white'), { roughness: 0.3 });
    const marks = new Built(kit, kit.scene);
    m.charges.forEach((c, i) => {
      const color = c.q > 0 ? plus : c.q < 0 ? minus : kit.color('--text-faint');
      const ball = kit.mesh(
        kit.sphere(1.5),
        kit.solid(color, { roughness: 0.16, metalness: 0.12, clearcoat: 1 }),
      );
      ball.scale.setScalar(c.r);
      // Its sign, let into the ball on all six sides: read from wherever one looks.
      if (c.q !== 0) {
        // A bar that follows the ball: an arc round its middle, seen on the side of +z.
        const bar = (upright: boolean) => {
          const long = 0.95;
          const arc = new THREE.TorusGeometry(0.965 * c.r, 0.1 * c.r, 6, 8, long);
          arc.rotateZ((Math.PI - long) / 2).rotateX(Math.PI / 2);
          return upright ? arc.rotateZ(Math.PI / 2) : arc;
        };
        for (const side of [
          [0, 0, 0],
          [0, Math.PI / 2, 0],
          [0, Math.PI, 0],
          [0, -Math.PI / 2, 0],
          [Math.PI / 2, 0, 0],
          [-Math.PI / 2, 0, 0],
        ] as Vec3[]) {
          marks.add(inlay, bar(false), c.at, side);
          if (c.q > 0) marks.add(inlay, bar(true), c.at, side);
        }
        const halo = glow(kit, color);
        if (halo) {
          const s = new THREE.Sprite(halo);
          s.scale.setScalar(7 * c.r);
          s.position.set(...c.at);
          s.renderOrder = -1;
          s.userData.layer = LAYER.FX;
          kit.scene.add(s);
        }
      }
      ball.position.set(...c.at);
      ball.name = `field-charge-${String(i + 1)}`;
      const sign = c.q > 0 ? '+' : c.q < 0 ? '−' : '0';
      // Its name on the side away from the other charges: between them are M, E⃗ and their names.
      const [dx, dy] = away(m.charges, i);
      const name = kit.label(`${texts.charges[i] ?? ''} ${sign}`, [0, 0, 0], 'strong');
      tagBeyond(name, c.at[0], c.at[1], c.at[2], dx * c.r * 1.4, dy * c.r * 1.4);
    });

    marks.done();

    drawLines(m.lines, 'field-lines', POINTS_VIEW, REACH * size);

    // Points E = 0.
    const upright = Math.abs(m.path.to.y - m.path.from.y) > Math.abs(m.path.to.x - m.path.from.x);
    for (const n of m.nulls) {
      const dot = kit.mesh(kit.sphere(), kit.solid(kit.color('--text')));
      dot.scale.setScalar(size * 0.006);
      dot.position.set(...n);
      // Its turned copies have the dot only: six equal names would hide the lines.
      if (Math.abs(n[2]) < 1e-9 * size) {
        const name = kit.label(texts.nul, n, 'muted');
        // Beside the way M goes: the arrow E would run over it.
        if (upright) name.center.set(-0.55, 0.5);
        else name.center.set(0.5, -0.4);
      }
    }
  }

  // Point M on its way, and E⃗ there: moved by `place`, never rebuilt.
  const plates = m.mode === 'plates';
  const { from, to, eMax } = m.path;
  addLine(
    kit,
    [
      [from.x, from.y, 0],
      [to.x, to.y, 0],
    ],
    kit.color('--accent'),
    'field-path',
  );
  // M and E⃗ are what the lesson is about: drawn over the bundle of lines they lie in.
  const probe = kit.mesh(
    kit.sphere(),
    kit.own(
      new THREE.MeshBasicMaterial({
        color: kit.color('--text'),
        depthTest: false,
        transparent: true,
        toneMapped: false,
      }),
    ),
  );
  probe.scale.setScalar(plates ? m.plates.d * 0.04 : size * 0.014);
  probe.renderOrder = 4;
  probe.userData.layer = LAYER.FX;
  probe.name = 'field-probe';
  const nameM = kit.label(texts.M, [0, 0, 0], 'plain');
  const thick = plates ? m.plates.d * 0.022 : size * 0.0115;
  const arrowE = addMovingArrow(kit, {
    radius: thick,
    color: eColor,
    name: 'field-E',
    overlay: true,
  });
  const nameE = kit.label(texts.E, [0, 0, 0], 'strong');
  // Longest where the field on the path is strongest; between the plates 0,35·d, as in 2D.
  const full = plates ? 0.35 * m.plates.d : E_SHARE * (v.yMax - v.yMin);
  const place = () => {
    const s = o.read();
    const started = s?.some((c) => c !== 0) ?? false;
    const x = started ? (s?.[FE.x] ?? from.x) : from.x;
    const y = started ? (s?.[FE.y] ?? from.y) : from.y;
    const ex = started ? (s?.[FE.ex] ?? 0) : m.E[0];
    const ey = started ? (s?.[FE.ey] ?? 0) : m.E[1];
    const k = eMax > 0 ? full / eMax : 0;
    const [dx, dy] = [ex * k, ey * k];
    const len = Math.hypot(dx, dy);
    probe.position.set(x, y, 0);
    // A short arrow is a small one, not a flat cone.
    arrowE.set(x, y, 0, dx, dy, 0, Math.min(1, len / (9 * thick)));
    nameE.visible = len > 1e-9;
    if (plates) {
      nameM.position.set(x - m.plates.d * 0.4, y, 0);
      nameE.position.set(x + m.plates.d * 0.4, y + dy * 0.6, 0);
    } else {
      const tags = tagSpots([x, y], [dx, dy], size * TAG_OFF);
      nameM.position.set(...tags.M, 0);
      nameE.position.set(...tags.E, 0);
    }
  };
  place();

  // The capacitor: framed by its plates (the gap fills the picture's middle). Point charges: the
  // 2D view's region; turned lines fill a cylinder about the axis, as deep as the view is high.
  const box =
    m.mode === 'plates'
      ? {
          x: [-m.plates.w / 2, m.plates.w / 2],
          y: [-0.75 * m.plates.d, 0.75 * m.plates.d],
          hz: (PLATE_DEPTH * m.plates.w) / 2,
        }
      : {
          x: [v.xMin, v.xMax],
          y: [v.yMin, v.yMax],
          hz: m.axis ? (v.yMax - v.yMin) / 2 : size * 0.05,
        };
  const cx = ((box.x[0] ?? 0) + (box.x[1] ?? 0)) / 2;
  const cy = ((box.y[0] ?? 0) + (box.y[1] ?? 0)) / 2;
  const points: Vec3[] = [];
  for (const x of box.x)
    for (const y of box.y) for (const z of [-box.hz, box.hz]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [cx, cy, 0],
      radius: Math.hypot((box.x[1] ?? 0) - cx, (box.y[1] ?? 0) - cy, box.hz),
      points,
    },
    setTime: place,
    tick: place,
    state: () => ({
      lines: m.lines.length,
      cut: m.lines.filter((l) => l.cut).length,
      arrowheads,
      bare,
      charges: m.charges.length,
      nulls: m.nulls.length,
      probe: [probe.position.x, probe.position.y],
    }),
  };
}
