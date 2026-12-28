/**
 * The 3D scene of "Điện thế" (three.js, on the 3D scene kit; the bench in metres): two metal plates
 * held level by insulating rods, wired to a high-voltage supply whose display shows the lesson's
 * own U. Between them, in the lesson's own coordinates (a group scaled by `drawnPlates`): the field
 * lines from + to −, the equipotential planes through M and N, the path, and the charge where the
 * engine has it (moved by `setTime` / `tick` from `read()`, never rebuilt) with the force qE on it.
 * With M or N outside the plates there is no such charge: the apparatus stands empty.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, type Vec3 } from '../view3d/arrow';
import {
  Built,
  SUPPLY,
  addFieldArrows,
  addLead,
  addSign,
  addSupply,
  benchMaterials,
} from '../view3d/electricBench';
import { enterPlace, type Place } from '../view3d/place';
import { addBench } from '../view3d/props';
import { PT } from './engine';
import { F_ARROW, chargePicture } from './model';
import { chargeAt, drawnPlates, type Potential3D } from './potential3d';

/** From the front, a step to the right: the planes y = const show as bands. */
export const POTENTIAL_VIEW: Vec3 = [0.2, 0, 1];

/** Heights (m): the bench, the inner face of the lower plate; thickness of the plates. */
const BENCH = 0.75;
const LOW = BENCH + 0.1;
const PLATE = 0.014;
/** Signs along the edge of a plate. */
const SIGNS = 9;

export interface PotentialTexts {
  /** The names of the plates: + and −, but none of them without a voltage. */
  upper: string;
  lower: string;
  E: string;
  d: string;
  /** What the supply's display reads: |U|, from its + socket to its − one. */
  U: string;
  /** "V_M = …", "V_N = …". */
  planes: Record<'M' | 'N', string>;
  F: string;
}

export interface PotentialScene extends Bio3DScene {
  state(): { charge: Vec3; planes: number; display: string };
}

export function buildPotentialScene(
  kit: SceneKit,
  o: {
    model: Potential3D;
    texts: PotentialTexts;
    place: Place | null;
    read: () => Float64Array | null;
  },
): PotentialScene {
  const { model: m, texts, place } = o;
  const { k, ky, gap, width, depth, ball: r } = drawnPlates(m);
  const { d } = m.q;
  const cx = (m.x0 + m.x1) / 2;
  const half = width / 2;
  const side = half + 0.032;
  // The path runs a little behind the front edge: the plates reach farther back than forward.
  const back = -0.55 * depth;
  // Room for the names of the planes between the plates and the display.
  const supplyX = side + 0.115 + SUPPLY.w / 2;
  if (place)
    enterPlace(kit, place, { ground: 12, shadow: { center: [0, BENCH + 0.15, 0], radius: 1.1 } });
  addBench(kit, place?.things.wood ?? null, {
    width: Math.max(1.5, 2 * (supplyX + 0.3)),
    depth: 0.7,
    height: BENCH,
  });

  // ---- The apparatus: base, insulating rods, plates, supply and leads.
  const mat = benchMaterials(kit);
  const b = new Built(kit, kit.scene);
  const red = kit.solid(kit.color('--chart-4'), { roughness: 0.4 });
  const blue = kit.solid(kit.color('--chart-1'), { roughness: 0.4 });
  const high = LOW + gap;
  const rodTop = high + PLATE + 0.045;
  b.box(mat.dark, [2 * side + 0.07, 0.018, 0.13], [0, BENCH + 0.009, back], 0.005);
  for (const s of [-1, 1]) {
    b.rod(mat.porcelain, 0.0085, rodTop - BENCH, [s * side, (rodTop + BENCH) / 2, back]);
    b.rod(mat.brass, 0.014, 0.014, [s * side, BENCH + 0.025, back]);
    b.rod(mat.dark, 0.011, 0.01, [s * side, rodTop + 0.004, back]);
    // The clamp of each plate on the rod: a collar, a tongue to the plate, a thumb screw outside.
    for (const y of [LOW - PLATE / 2, high + PLATE / 2]) {
      b.rod(mat.dark, 0.0135, 0.022, [s * side, y, back]);
      b.box(mat.metal, [0.03, 0.006, 0.024], [s * (half + 0.012), y, back]);
      b.rod(mat.brass, 0.0055, 0.014, [s * (side + 0.02), y, back], [0, 0, Math.PI / 2]);
    }
  }
  for (const [y, plus] of [
    [high + PLATE / 2, m.topPlus],
    [LOW - PLATE / 2, !m.topPlus],
  ] as const) {
    b.box(mat.metal, [width, PLATE, 2 * depth], [0, y, back], 0.002);
    // The charge on a plate, marked along its painted front edge. None without a voltage.
    const edge = back + depth;
    if (m.q.U !== 0) {
      b.box(plus ? red : blue, [width - 0.004, PLATE - 0.003, 0.0015], [0, y, edge + 0.0004]);
      const n = Math.max(SIGNS, Math.round(width / 0.045));
      for (let i = 0; i < n; i++)
        addSign(
          b,
          mat.porcelain,
          plus,
          [-half + (width * (i + 0.5)) / n, y, edge + 0.0012],
          PLATE * 0.68,
        );
    }
  }
  const supply = addSupply(kit, b, mat, kit.scene, [supplyX, BENCH, back - 0.03], -0.32);
  supply.show(texts.U);
  b.from();
  const post = (y: number) => {
    const at: Vec3 = [side, y, back + 0.013];
    b.rod(mat.brass, 0.0042, 0.012, at, [Math.PI / 2, 0, 0], 0.0042, 12);
    return { at: [at[0], at[1], at[2] + 0.004] as Vec3, out: [0.35, 0, 0.94] as Vec3 };
  };
  const [upper, lower] = [post(high + PLATE / 2), post(LOW - PLATE / 2)];
  const bench = BENCH + 0.004;
  // The red lead always joins the + socket to the + plate: with U < 0 that is the lower one.
  const [toUpper, toLower] = m.topPlus ? [supply.plus, supply.minus] : [supply.minus, supply.plus];
  addLead(b, m.topPlus ? mat.red : mat.dark, toUpper, upper, [
    [toUpper.at[0] - 0.02, bench + 0.02, toUpper.at[2] + 0.075],
    [side + 0.075, bench + 0.06, back + 0.1],
    [side + 0.045, (high + BENCH) / 2, back + 0.085],
  ]);
  addLead(b, m.topPlus ? mat.dark : mat.red, toLower, lower, [
    [toLower.at[0] - 0.01, bench, toLower.at[2] + 0.09],
    [side + 0.06, bench, back + 0.13],
    [side + 0.03, bench + 0.02, back + 0.09],
  ]);
  b.done();

  // ---- Between the plates, in the lesson's own metres: x along the plates, y from the − plate.
  const model = new THREE.Group();
  model.name = 'pot-model';
  model.scale.set(k, ky, k);
  model.position.set(-k * cx, LOW, 0);
  kit.scene.add(model);
  /** Metres on the bench as metres of the lesson: along the plates, and from plate to plate. */
  const mm = (v: number) => v / k;
  const my = (v: number) => v / ky;
  /** A ball of radius v on the bench stays round in the group, whatever its two scales. */
  const round = (o3: THREE.Object3D, v: number) => o3.scale.set(mm(v), my(v), mm(v));
  const [zf, zb] = [mm(back + depth), mm(back - depth)];
  // A name stands in the scene itself, not in the group: only then does it leave the page with it.
  const label = (
    text: string,
    [x, y, z]: Vec3,
    variant: 'plain' | 'strong' | 'value',
    centre: [number, number],
  ) => {
    const tag = kit.label(text, [k * (x - cx), LOW + ky * y, k * z], variant);
    tag.center.set(...centre);
    return tag;
  };
  const line = (points: Vec3[], color: string, name: string) => {
    const l = addLine(kit, points, color, name);
    model.add(l);
    return l;
  };
  /** Drawn before a plate it lies on: moved in depth only, never off its height in the lesson. */
  const inFront = (material: THREE.Material) => {
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -8;
  };

  // Field lines from + to − (illustration of a uniform field), about one gap apart.
  if (m.q.U !== 0) {
    const w = m.x1 - m.x0;
    const columns = Math.min(9, Math.max(4, Math.round((1.6 * w) / d)));
    const from: Vec3[] = [];
    for (let i = 0; i < columns; i++)
      for (const z of [0.72 * zb, 0.18 * zb])
        from.push([m.x0 + (w * (i + 0.5)) / columns, m.topPlus ? d : 0, z]);
    addFieldArrows(kit, model, {
      from,
      dir: [0, m.topPlus ? -1 : 1, 0],
      length: d,
      radius: mm(0.0017),
      // Deep enough to stand out from the photo behind.
      color: new THREE.Color(kit.color('--chart-5'))
        .lerp(new THREE.Color(kit.color('--place-ink')), 0.4)
        .getStyle(),
      name: 'pot-field',
    });
  }

  // Equipotential planes through M and N: a see-through sheet with its outline.
  const amber = kit.color('--chart-2');
  const sheet = kit.glass(amber, { opacity: 0.42, side: THREE.DoubleSide });
  inFront(sheet);
  const plane = kit.shared('plane', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  for (const pl of m.planes) {
    const { y } = pl;
    const mesh = kit.mesh(plane, sheet, model);
    mesh.name = `pot-plane-${pl.name}`;
    mesh.scale.set(m.x1 - m.x0, 1, zf - zb);
    mesh.position.set(cx, y, (zf + zb) / 2);
    const edge = line(
      [
        [m.x0, y, zf],
        [m.x1, y, zf],
        [m.x1, y, zb],
        [m.x0, y, zb],
        [m.x0, y, zf],
      ],
      amber,
      `pot-edge-${pl.name}`,
    );
    inFront(edge.material);
  }

  // The path, then M, N (and P).
  if (m.ok) {
    line(m.path, kit.color('--accent'), 'pot-path');
    const point = kit.solid(kit.color('--place-ink'), { roughness: 0.4 });
    for (const pt of [m.q.M, m.q.N]) {
      const s = kit.mesh(kit.sphere(), point, model);
      round(s, r * 0.5);
      s.position.set(pt.x, pt.y, 0);
    }
    label('M', [m.q.M.x, m.q.M.y, 0], 'strong', [1.5, 0.9]);
    label('N', [m.q.N.x, m.q.N.y, 0], 'strong', [-0.6, 1.1]);
    if (m.path.length === 3) label('P', [m.q.P.x, m.q.P.y, 0], 'strong', [-0.5, 0.5]);
  }

  // Names. The planes' at the free right end of the gap; two close planes keep theirs apart.
  const [pm, pn] = m.planes;
  if (pm && pn) {
    const close = Math.abs(pm.y - pn.y) * ky < 0.035;
    const mUp = pm.y >= pn.y;
    for (const [pl, up] of [
      [pm, close ? mUp : true],
      [pn, close ? !mUp : true],
    ] as const)
      label(texts.planes[pl.name], [m.x1, pl.y, zf], 'plain', [-0.06, up ? 1 : 0]);
  }
  const xd = m.x0 - mm(0.012);
  const tick = mm(0.006);
  const black = kit.color('--place-ink');
  line(
    [
      [xd - tick, 0, zf],
      [xd + tick, 0, zf],
      [xd, 0, zf],
      [xd, d, zf],
      [xd - tick, d, zf],
      [xd + tick, d, zf],
    ],
    black,
    'pot-gap',
  );
  // Beside a thin gap the three names need more height than the plates have.
  const apart = gap < 0.12 ? 0.9 : 0;
  label(texts.upper, [m.x0, d + my(PLATE / 2), zf], 'strong', [1.12, 0.6 + apart]);
  label(texts.d, [xd, d / 2, zf], 'value', [1.15, 0.5]);
  label(texts.lower, [m.x0, -my(PLATE / 2), zf], 'strong', [1.12, 0.4 - apart]);
  if (m.q.U !== 0) label(texts.E, [cx, d + my(PLATE), zf], 'value', [0.5, 1.2]);

  // The charge and the force qE on it (moved, never rebuilt).
  const charge = new THREE.Group();
  charge.name = 'pot-charge';
  round(charge, r);
  charge.visible = m.ok;
  model.add(charge);
  const plus = m.q.q > 0;
  const colour =
    m.q.q === 0 ? kit.color('--text-faint') : kit.color(plus ? '--chart-4' : '--chart-1');
  const ball = kit.mesh(
    kit.sphere(1.5),
    kit.solid(colour, { roughness: 0.22, clearcoat: 1 }),
    charge,
  );
  ball.castShadow = true;
  if (m.q.q !== 0) {
    const sign = new Built(kit, charge);
    addSign(sign, mat.porcelain, plus, [0, 0, 0.93], 1.05);
    sign.done();
  }
  const up = m.force?.[1] ?? 0;
  const length = F_ARROW * d;
  // In the scene, not in the group: its head keeps its shape.
  const force = m.force
    ? addMovingArrow(kit, {
        radius: Math.min(0.0052, 0.045 * gap),
        color: kit.color('--chart-3'),
        name: 'pot-force',
        overlay: true,
      })
    : null;
  const fLabel = m.force ? label(texts.F, [0, 0, 0], 'strong', [1.4, 0.5]) : null;
  // Every frame while playing: no allocation.
  const move = () => {
    const s = o.read();
    const x = s?.[PT.x] ?? m.q.M.x;
    const at = chargePicture(d, s?.[PT.y] ?? m.q.M.y, my(r), up);
    charge.position.set(x, at.y, 0);
    force?.set(k * (x - cx), LOW + ky * at.from, 0, 0, ky * up * length, 0);
    fLabel?.position.set(k * (x - cx), LOW + ky * (at.from + up * length * 0.55), 0);
  };
  move();

  const points: Vec3[] = [];
  // The plates' names stand out to the left of the base: a share of the picture's own width.
  const names = side + 0.035 + 0.21 * (side + supplyX + SUPPLY.w / 2);
  for (const y of [BENCH + 0.02, rodTop + 0.02]) points.push([-names, y, back + depth]);
  // In the workshop the bench goes on below the picture: no room kept before the supply.
  const near = place ? back + SUPPLY.d / 2 : 0.08;
  for (const x of [supplyX - SUPPLY.w / 2, supplyX + SUPPLY.w / 2])
    points.push([x, BENCH, near], [x, BENCH + SUPPLY.h + 0.03, back]);
  return {
    kit,
    bounds: {
      center: [(supplyX - side) / 2, (BENCH + rodTop) / 2, 0],
      radius: Math.hypot((supplyX + side) / 2 + 0.16, (rodTop - BENCH) / 2),
      points,
      fitMargin: place ? 1 : 1.04,
      fitEye: LOW + 0.6 * gap + 0.12,
    },
    setTime: move,
    tick: move,
    state: () => ({
      charge: chargeAt(o.read(), m),
      planes: m.planes.length,
      display: supply.text(),
    }),
  };
}
