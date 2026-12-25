/**
 * The 3D scene of "Điện trường" (three.js, on the biology scene kit): the charges as spheres
 * (+ --chart-4, − --chart-1, as in 2D), the field lines of `field3d` in two draw calls (solid, and
 * dashed where the tracer's step budget cut a line; a line that runs on past the traced region
 * fades out), one arrowhead per line, darker than the lines, the points E = 0, point M with E⃗,
 * both moved by the run; or, for the capacitor, the two plates with the uniform field between them.
 */
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';
import { addArrow, addLine, addMovingArrow, tagBeyond, type Vec3 } from '../view3d/arrow';
import { fading, type Field3D, type Line3D } from './field3d';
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
export const PLATES_VIEW: Vec3 = [0.35, 0.3, 1];

/** Length of E⃗ at M: a quarter of the view's height (the 2D picture's `vectorScale(…, 0.25)`). */
export const E_SHARE = 0.25;

/** Width of the field lines (CSS px): visible, yet light enough for a dense picture. */
export const FIELD_LINE_PX = 1.5;

/** Arrowheads (radius, length) in shares of the picture's size: about 11 px long on the stage. */
export const HEAD = { r: 0.02, h: 0.055 };

/** How much of the background is mixed into the lines: the arrowheads stand out on them. */
const PALE = 0.2;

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
 */
export function fadeByVertex(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    'if (abs(vUv.y) > 1.0) discard;\nalpha *= vColor.r;',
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
 * Where the names of M and E⃗ stand: on one side of the arrow (below it, or beside an upright
 * one), M's behind the point and E's past the tip, so the arrow, the charges on its line and the
 * two names never cover each other, however short the arrow.
 */
export function tagSpots(at: [number, number], e: [number, number], off: number) {
  const len = Math.hypot(...e);
  const u: [number, number] = len > 0 ? [e[0] / len, e[1] / len] : [1, 0];
  const n: [number, number] = u[0] >= 0 ? [u[1], -u[0]] : [-u[1], u[0]];
  const spot = (x: number, y: number, along: number): [number, number] => [
    x + n[0] * off + u[0] * along,
    y + n[1] * off + u[1] * along,
  ];
  return {
    M: spot(at[0], at[1], -0.5 * off),
    E: spot(at[0] + e[0], at[1] + e[1], 0.5 * off),
  };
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

  if (m.mode === 'plates') {
    const { U, d, w } = m.plates;
    const plate = (y: number, positive: boolean) => {
      // A thin flat plate (the 2D picture's line seen in space).
      const p = kit.mesh(
        kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
        kit.solid(positive ? plus : minus, { roughness: 0.4 }),
      );
      p.scale.set(w, d * 0.05, w);
      p.position.set(0, y, 0);
      kit.label(positive ? '+' : '−', [w / 2 + d * 0.3, y, 0], 'strong');
    };
    plate(d / 2, U >= 0);
    plate(-d / 2, U < 0);
    if (U !== 0) {
      // Field lines from the + plate to the − plate, a 3 × 3 grid (illustration of a uniform field).
      const g = new THREE.Group();
      g.name = 'field-uniform';
      kit.scene.add(g);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const x = (i - 1) * w * 0.3;
          const z = (j - 1) * w * 0.3;
          const top = U > 0 ? d / 2 : -d / 2;
          addArrow(
            kit,
            {
              from: [x, top, z],
              dir: [0, -Math.sign(U), 0],
              length: d,
              radius: d * 0.012,
              color: muted,
            },
            g,
          );
        }
    }
  } else {
    // Charges: a sphere each, the radius of the 2D picture's disc.
    m.charges.forEach((c, i) => {
      const color = c.q > 0 ? plus : c.q < 0 ? minus : kit.color('--text-faint');
      const ball = kit.mesh(kit.sphere(), kit.solid(color, { roughness: 0.35 }));
      ball.scale.setScalar(c.r);
      ball.position.set(...c.at);
      ball.name = `field-charge-${String(i + 1)}`;
      const sign = c.q > 0 ? '+' : c.q < 0 ? '−' : '0';
      // Its name on the side away from the other charges: between them are M, E⃗ and their names.
      const [dx, dy] = away(m.charges, i);
      const name = kit.label(`${texts.charges[i] ?? ''} ${sign}`, [0, 0, 0], 'strong');
      tagBeyond(name, c.at[0], c.at[1], c.at[2], dx * c.r * 1.4, dy * c.r * 1.4);
    });

    // Field lines: solid and dashed (cut) in one draw call each, FIELD_LINE_PX wide.
    const ink = new THREE.Color(muted).lerp(new THREE.Color(kit.color('--bg-stage')), PALE);
    for (const cut of [false, true]) {
      const lines = m.lines.filter((l) => l.cut === cut);
      if (!lines.length) continue;
      const { positions, shown } = segments(lines);
      const geo = kit.geometry(new LineSegmentsGeometry().setPositions(positions).setColors(shown));
      const mat = kit.own(
        new LineMaterial({
          color: ink,
          vertexColors: true,
          linewidth: FIELD_LINE_PX,
          transparent: true,
          // An almost faded end in front never cuts a gap in the line behind it.
          depthWrite: false,
          toneMapped: false,
          ...(cut ? { dashed: true, dashSize: size * 0.012, gapSize: size * 0.01 } : {}),
        }),
      );
      mat.onBeforeCompile = fadeByVertex;
      const seg = new LineSegments2(geo, mat);
      if (cut) seg.computeLineDistances();
      seg.name = cut ? 'field-lines-cut' : 'field-lines';
      // Off the ambient occlusion pass: it darkened the thin lines to a third, their faded ends too.
      seg.userData.layer = LAYER.FX;
      kit.scene.add(seg);
    }

    // One arrowhead in the middle of each line, pointing along E.
    const heads = m.lines.flatMap((l) => {
      const i = Math.floor(l.points.length / 2);
      const a = l.points[i];
      const b = l.points[i + 1];
      if (!a || !b) return [];
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).multiplyScalar(l.dir);
      return dir.lengthSq() > 0 ? [{ at: a, dir: dir.normalize() }] : [];
    });
    if (heads.length) {
      const cone = kit.shared(
        `cone|${String(kit.seg)}`,
        () => new THREE.ConeGeometry(1, 1, kit.seg),
      );
      const inst = kit.instanced(cone, kit.solid(muted), heads.length);
      inst.name = 'field-arrowheads';
      const mat4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const s = new THREE.Vector3(size * HEAD.r, size * HEAD.h, size * HEAD.r);
      heads.forEach((h, k) => {
        q.setFromUnitVectors(up, h.dir);
        mat4.compose(new THREE.Vector3(...h.at), q, s);
        inst.setMatrixAt(k, mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      arrowheads = heads.length;
    }

    // Points E = 0.
    for (const n of m.nulls) {
      const dot = kit.mesh(kit.sphere(), kit.solid(kit.color('--text')));
      dot.scale.setScalar(size * 0.006);
      dot.position.set(...n);
      kit.label(texts.nul, [n[0], n[1] - size * 0.03, n[2]], 'muted');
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
  probe.scale.setScalar(size * 0.014);
  probe.renderOrder = 4;
  probe.userData.layer = LAYER.FX;
  probe.name = 'field-probe';
  const nameM = kit.label(texts.M, [0, 0, 0], 'plain');
  const arrowE = addMovingArrow(kit, {
    radius: plates ? m.plates.d * 0.02 : size * 0.01,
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
    arrowE.set(x, y, 0, dx, dy, 0);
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
      ? { x: [-m.plates.w / 2, m.plates.w / 2], y: [-m.plates.d, m.plates.d], hz: m.plates.w / 2 }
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
      charges: m.charges.length,
      nulls: m.nulls.length,
      probe: [probe.position.x, probe.position.y],
    }),
  };
}
