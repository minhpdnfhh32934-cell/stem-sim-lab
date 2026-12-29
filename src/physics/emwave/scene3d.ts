/**
 * The 3D scene of "Sóng điện từ" (three.js, on the 3D scene kit): a model of the wave, the direction
 * of travel along +x, E⃗ (--chart-4) in the upright plane and B⃗ (--chart-1) in the level one
 * (`emwave3d`): each a rounded curve, a see-through surface down to the axis and fine arrows. A bracket of one wavelength, crest to crest, carries the lesson's λ; beside the wave
 * stands an example of what sends one in its band (`sources`). `setTime` (in periods T) moves the
 * wave and its names without allocating.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addArrow, addLine, type Vec3 } from '../view3d/arrow';
import { bevelledBox } from '../magnetic/bench';
import { AMP, SPAN, WAVES, crestAt, phaseAt, waveAt, xAt } from './emwave3d';
import { addSource } from './sources';
import type { BandId } from './model';

const POINTS = 193;
const ARROWS = 32;
const TUBE = 0.032;
/** Where the source stands, on a small base of its own: its top, half its depth, its thickness. */
const FLOOR = -1.55;
const SOURCE_X = -4.6;
const BASE = { d: 0.5, t: 0.12 } as const;
/** Seen from the front, a little from the right and above: the source looks along the wave. */
export const EM_VIEW: Vec3 = [0.36, 0.42, 1];

export interface EmTexts {
  E: string;
  B: string;
  c: string;
  lambda: string;
  /** What stands beside the wave. */
  source?: string;
}

export interface EmScene extends Bio3DScene {
  /** `crest`: x of the first crest, where the λ bracket begins. */
  state(): { phase: number; crest: number; crestGap: number; eAt0: number; bAt0: number };
}

/**
 * The curve as a thin round bar, the surface under it and the arrows, all in the x–y plane: B⃗ has
 * the same shape as E⃗ (in phase), so both fields draw one geometry, turned by a quarter for B⃗.
 */
function waveShape(kit: SceneKit) {
  const sides = 8;
  const bar = kit.geometry(new THREE.BufferGeometry());
  const barAt = new THREE.BufferAttribute(new Float32Array(POINTS * sides * 3), 3);
  const barNormal = new THREE.BufferAttribute(new Float32Array(POINTS * sides * 3), 3);
  const index: number[] = [];
  for (let i = 0; i < POINTS - 1; i++)
    for (let j = 0; j < sides; j++) {
      const [a, b] = [i * sides + j, i * sides + ((j + 1) % sides)];
      index.push(a, b, a + sides, a + sides, b, b + sides);
    }
  bar.setAttribute('position', barAt);
  bar.setAttribute('normal', barNormal);
  bar.setIndex(index);

  const sheet = kit.geometry(new THREE.BufferGeometry());
  const sheetAt = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3);
  const flat = new Float32Array(POINTS * 2 * 3);
  const tint = new Float32Array(POINTS * 2 * 4);
  const quads: number[] = [];
  for (let i = 0; i < POINTS; i++) {
    for (const k of [0, 1]) {
      flat[(2 * i + k) * 3 + 2] = 1;
      // Faint at the axis, stronger towards the curve.
      tint.set([1, 1, 1, k === 0 ? 0.1 : 0.62], (2 * i + k) * 4);
    }
    if (i < POINTS - 1) quads.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  }
  sheet.setAttribute('position', sheetAt);
  sheet.setAttribute('normal', new THREE.BufferAttribute(flat, 3));
  sheet.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  sheet.setIndex(quads);
  // The whole range the wave ever fills: nothing to measure again while it moves.
  const all = new THREE.Sphere(new THREE.Vector3(), Math.hypot(SPAN / 2, AMP) + TUBE);
  bar.boundingSphere = sheet.boundingSphere = all;

  const circle = Array.from({ length: sides }, (_, j) => {
    const a = (2 * Math.PI * j) / sides;
    return [Math.cos(a), Math.sin(a)] as const;
  });
  const slope = (2 * Math.PI * WAVES) / SPAN;
  const set = (phase: number) => {
    for (let i = 0; i < POINTS; i++) {
      const u = (WAVES * i) / (POINTS - 1);
      const x = xAt(u);
      const v = waveAt(u, phase);
      sheetAt.setXYZ(2 * i, x, 0, 0);
      sheetAt.setXYZ(2 * i + 1, x, v, 0);
      const d = AMP * slope * Math.cos(2 * Math.PI * u - phase);
      const len = Math.sqrt(1 + d * d);
      for (let j = 0; j < sides; j++) {
        const [c, s] = circle[j] ?? [1, 0];
        const nx = (-d / len) * c;
        const ny = c / len;
        barNormal.setXYZ(i * sides + j, nx, ny, s);
        barAt.setXYZ(i * sides + j, x + TUBE * nx, v + TUBE * ny, TUBE * s);
      }
    }
    sheetAt.needsUpdate = barAt.needsUpdate = barNormal.needsUpdate = true;
  };
  return { bar, sheet, set };
}

export function buildEmScene(
  kit: SceneKit,
  o: { texts: EmTexts; source?: BandId | null },
): EmScene {
  const { texts } = o;
  const muted = kit.color('--text-muted');
  addArrow(kit, {
    from: [-SPAN / 2 - 0.35, 0, 0],
    dir: [1, 0, 0],
    length: SPAN + 1.25,
    radius: 0.024,
    color: muted,
    name: 'em-axis',
  });
  kit.label(texts.c, [SPAN / 2 + 1, 0.3, 0], 'strong');
  // The left edge of the base, which is as wide as what stands on it.
  let left = 0;
  if (o.source) {
    const { min, max } = new THREE.Box3()
      .setFromObject(addSource(kit, o.source, [SOURCE_X, 0, 0], FLOOR))
      .expandByScalar(0.04);
    left = min.x;
    const width = max.x - min.x;
    const base = kit.mesh(
      kit.geometry(bevelledBox([width, BASE.t, 2 * BASE.d], 0.04)),
      kit.solid(kit.color('--place-steel'), { roughness: 0.55 }),
    );
    base.name = 'em-base';
    base.position.set((min.x + max.x) / 2, FLOOR - BASE.t / 2, 0);
    base.receiveShadow = true;
    kit.shadow(FLOOR - BASE.t - 0.01, 0.75 * width, 1.4 * BASE.d, 0.4).position.x = base.position.x;
    // Beside its foot, under the wave.
    if (texts.source)
      kit
        .label(texts.source, [max.x + 0.1, FLOOR - BASE.t, BASE.d], 'plain')
        .center.set(-0.03, 0.15);
  }

  const shape = waveShape(kit);
  const tip = kit.shared('em-head', () => new THREE.ConeGeometry(1, 1, 14).translate(0, -0.5, 0));
  const draw = (color: string, name: string) => {
    const field = new THREE.Group();
    kit.scene.add(field);
    const solid = kit.solid(color, { roughness: 0.32 });
    const bar = kit.mesh(shape.bar, solid, field);
    bar.name = name;
    bar.castShadow = true;
    const sheet = kit.mesh(
      shape.sheet,
      kit.own(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.38,
          vertexColors: true,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
          forceSinglePass: true,
        }),
      ),
      field,
    );
    sheet.name = `${name}-sheet`;
    const shafts = kit.instanced(kit.cylinder(10), solid, ARROWS, field);
    const heads = kit.instanced(tip, solid, ARROWS, field);
    shafts.name = `${name}-arrows`;
    heads.name = `${name}-heads`;
    return { field, bar, shafts, heads };
  };
  const E = draw(kit.color('--chart-4'), 'em-e');
  const B = draw(kit.color('--chart-1'), 'em-b');
  // +y of the shape becomes +z: B⃗ in the level plane.
  B.field.rotation.x = Math.PI / 2;
  B.shafts.instanceMatrix = E.shafts.instanceMatrix;
  B.heads.instanceMatrix = E.heads.instanceMatrix;

  // At the first crest, E beside it so that the λ bracket's end stays free (`place` moves them).
  const eName = kit.label(texts.E, [0, AMP + 0.2, 0], 'strong');
  const bName = kit.label(texts.B, [0, 0, AMP + 0.28], 'strong');

  // One wavelength between two crests of E, above the wave; drawn from x = 0 and moved with them.
  const y = AMP + 0.5;
  const wavelength = xAt(1) - xAt(0);
  const bracket = addLine(
    kit,
    [
      [0, y - 0.32, 0],
      [0, y, 0],
      [wavelength, y, 0],
      [wavelength, y - 0.32, 0],
    ],
    muted,
    'em-lambda',
  );
  const lambdaName = kit.label(texts.lambda, [0, y, 0], 'plain');
  lambdaName.center.set(0.5, 1.2);

  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Quaternion();
  const down = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  let phase = 0;
  const place = (t: number) => {
    phase = phaseAt(t);
    const crest = xAt(crestAt(phase));
    eName.position.x = crest - 0.45;
    bName.position.x = crest;
    bracket.position.x = crest;
    lambdaName.position.x = crest + wavelength / 2;
    shape.set(phase);
    for (let k = 0; k < ARROWS; k++) {
      const u = (WAVES * (k + 0.5)) / ARROWS;
      const v = waveAt(u, phase);
      // From the axis to the curve; a short arrow is a small one, never only a head.
      const size = Math.max(Math.abs(v), 1e-4);
      const head = Math.min(0.17, 0.45 * size);
      const way = v < 0 ? down : up;
      const side = Math.sign(v) || 1;
      p.set(xAt(u), (side * (size - head)) / 2, 0);
      const r = Math.min(0.0135, 0.09 * size);
      E.shafts.setMatrixAt(k, m.compose(p, way, s.set(r, size - head, r)));
      p.setY(side * size);
      E.heads.setMatrixAt(k, m.compose(p, way, s.set(0.27 * head, head, 0.27 * head)));
    }
    E.shafts.instanceMatrix.needsUpdate = E.heads.instanceMatrix.needsUpdate = true;
  };
  place(0);
  kit.groundShadows([SOURCE_X, -0.4, 0], 2);

  const first = new THREE.Vector3();
  return {
    kit,
    bounds: {
      center: [-0.5, 0, 0],
      radius: SPAN / 2 + 2.4,
      // The source, the λ bracket, the ends of the axis and of the two waves: they fill the stage.
      points: [
        ...(o.source ? [-1, 1] : []).map((z): Vec3 => [left, FLOOR - BASE.t, z * BASE.d]),
        [-SPAN / 2, 0, AMP + 0.5],
        // Not all of E⃗'s lowest crest: it may use the room kept for the caption, which lies at the left.
        [SPAN / 2, -0.35 * AMP, 0],
        [-SPAN / 2 - 0.35, 0, 0],
        [-SPAN / 2, y + 0.3, 0],
        [SPAN / 2, y + 0.3, 0],
        [SPAN / 2 + 1.3, 0, 0],
      ],
      fitMargin: 1.02,
      // The source's name hangs below the lowest point of the frame: off the caption.
      ...(texts.source ? { labelInsets: { bottom: 22 } } : {}),
    },
    setTime: place,
    state: () => {
      // Read back from the drawn surfaces: the curve's height over the axis at their first point.
      const start = (sheet: string) => {
        const drawn = kit.scene.getObjectByName(sheet) as THREE.Mesh;
        drawn.updateWorldMatrix(true, false);
        first.fromBufferAttribute(drawn.geometry.getAttribute('position'), 1);
        return drawn.localToWorld(first);
      };
      return {
        phase,
        crest: bracket.position.x,
        crestGap: wavelength,
        eAt0: start('em-e-sheet').y,
        bAt0: start('em-b-sheet').z,
      };
    },
  };
}
