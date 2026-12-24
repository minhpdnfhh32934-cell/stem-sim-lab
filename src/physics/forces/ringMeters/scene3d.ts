/**
 * The practical of Bài 22 in a real workshop (#477; three.js on the 3D scene kit, 1 unit = 1 m): an
 * upright steel board on a bench, the ring on its mark O, a rubber cord and one or two force meters
 * held by magnets. Nothing moves in a run; every change of a value builds the picture again.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { addLine, tagBeyond } from '@/physics/view3d/arrow';
import { addForceArrows, type ForceArrow } from '@/physics/view3d/forceArrows';
import { addForceMeter } from '@/physics/view3d/forceMeter';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts, addBench } from '@/physics/view3d/props';
import {
  meterDirection,
  meterLine,
  metersOnBoard,
  readingDecimals,
  readings,
  type RingMeters,
} from './model';
import { RING_METER, RING_SIZE } from './variants';

const BENCH = 0.8;
/** Height of the mark O above the floor, the front of the board, and the plane of the strings (m). */
export const O_HEIGHT = BENCH + RING_SIZE.board.belowO;
const BOARD_FRONT = -0.17;
const PLANE = BOARD_FRONT + 0.04;

export interface RingMetersScene extends Bio3DScene {
  state(): { feet: Vec3[]; tips: Vec3[] };
}

export function buildRingMetersScene(
  kit: SceneKit,
  o: { q: RingMeters; place: Place | null; locale: Locale },
): RingMetersScene {
  const { q, place, locale } = o;
  const { ring, cord, protractor, board, string, tube, zero, arrowPerNewton } = RING_SIZE;
  if (place)
    enterPlace(kit, place, {
      ground: 12,
      shadow: { center: [0, O_HEIGHT, 0], radius: 1.4 },
    });
  addBench(kit, place?.things.wood ?? null, { width: 1.8, depth: 0.65, height: BENCH });

  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.34, metalness: 0.72 });
  const ink = kit.solid(kit.color('--place-ink'), { roughness: 0.42, metalness: 0.35 });
  const white = kit.solid(kit.color('--place-paint-white'), { roughness: 0.45, metalness: 0.1 });
  const magnet = kit.solid(kit.color('--place-paint'), { roughness: 0.5, metalness: 0.1 });
  const at = (x: number, y: number, z: number): Vec3 => [x, O_HEIGHT + y, z];
  const parts = new Parts(kit, kit.scene);

  // The board stands on the bench in two slotted feet.
  parts.box(
    white,
    [board.width, board.height, 0.02],
    at(0, board.height / 2 - board.belowO, BOARD_FRONT - 0.01),
  );
  for (const x of [-0.6, 0.6])
    parts.box(steel, [0.05, 0.04, 0.24], [x, BENCH + 0.02, BOARD_FRONT - 0.01]);

  // Magnets that hold the cord and the meters off the board: feet 5 cm across.
  const hold = (x: number, y: number) => {
    const depth = PLANE - BOARD_FRONT;
    parts.rod(magnet, 0.025, depth, at(x, y, BOARD_FRONT + depth / 2), [Math.PI / 2, 0, 0]);
  };

  // The protractor printed round O: a mark every 5°, a longer one every 15°.
  const mark = (deg: number, inner: number, outer: number, w: number) => {
    const a = (deg * Math.PI) / 180;
    const r = (inner + outer) / 2;
    parts.box(
      ink,
      [w, outer - inner, 0.001],
      at(r * Math.sin(a), r * Math.cos(a), BOARD_FRONT + 0.001),
      [0, 0, -a],
    );
  };
  for (let deg = 0; deg < 360; deg += 5)
    mark(deg, protractor - (deg % 15 === 0 ? 0.018 : 0.009), protractor, 0.0015);
  const arc = (from: number, to: number, r: number) =>
    Array.from({ length: 49 }, (_, i) => {
      const a = from + ((to - from) * i) / 48;
      return at(r * Math.sin(a), r * Math.cos(a), BOARD_FRONT + 0.002);
    });
  const inkColor = kit.color('--place-ink');
  addLine(kit, arc(-Math.PI, Math.PI, protractor), inkColor, 'ring-protractor');
  // The line opposite to the cord: both angles start from it.
  addLine(kit, [at(0, 0, BOARD_FRONT + 0.002), at(0, 0.24, BOARD_FRONT + 0.002)], inkColor);
  if (q.two) addLine(kit, arc(-q.a1, q.a2, 0.085), kit.color('--place-paint'), 'ring-angles');

  hold(0, -cord);
  parts.rod(magnet, 0.0025, cord - ring, at(0, -(cord + ring) / 2, PLANE));
  // Its pull, which the resultant is compared with: under the names of the angles.
  const pull = kit.label(
    `F_c = ${fmtQty(locale, q.Fc, 'N')}`,
    at(0.035, -cord - 0.055, PLANE),
    'value',
  );
  pull.name = 'ring-cord-force';
  pull.center.x = 0;

  const meters = metersOnBoard(q);
  const decimals = readingDecimals(q.div);
  const feet: Vec3[] = [];
  for (const [i, meter] of meters.entries()) {
    const [ux, uy] = meterDirection(meter.side, meter.a);
    const line = meterLine(meter.F);
    const on = (d: number): Vec3 => at(d * ux, d * uy, PLANE);
    const outwards = Math.atan2(uy, ux);
    addForceMeter(kit, parts, {
      at: on(line.outer),
      angle: outwards + Math.PI,
      pointer: line.outer - line.pointer,
      marks: Array.from(
        { length: RING_METER.range + 1 },
        (_, newtons) => zero + newtons / RING_METER.stiffness,
      ),
      bars: { z: 0.028, pointer: [0.004, 0.064], mark: [0.0012, 0.03] },
      out: line.inner - line.hook,
      steel,
      ink,
      hook: [RING_SIZE.hook, 0.0025],
      hookNames: [`ring-meter-${String(i + 1)}-held`, `ring-meter-${String(i + 1)}-hook`],
    });
    parts.rod(ink, 0.0012, string, on((line.string[0] + line.string[1]) / 2), [
      0,
      0,
      outwards - Math.PI / 2,
    ]);
    const foot = on(line.foot);
    hold(foot[0], foot[1] - O_HEIGHT);
    feet.push(foot);
    // The reading beside the tube, on the side away from the other meter.
    const [nx, ny] = [meter.side * uy, -meter.side * ux];
    const beside = on(line.outer - tube / 2);
    const tag = kit.label(
      `${meter.symbol} = ${fmtAnswer(locale, { value: meter.reading, unit: 'N', decimals })}`,
      [0, 0, 0],
      'value',
    );
    tag.name = `ring-reading-${String(i + 1)}`;
    tagBeyond(tag, beside[0], beside[1], PLANE, 0.06 * nx, 0.06 * ny);
  }
  parts.done();
  const ringMesh = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(ring - 0.0025, 0.0025, 8, 32)),
    steel,
  );
  ringMesh.name = 'ring-meters-ring';
  ringMesh.position.set(...at(0, 0, PLANE));

  if (q.two)
    for (const [side, symbol, a] of [
      [-1, 'α_1', q.a1],
      [1, 'α_2', q.a2],
    ] as const) {
      const tag = kit.label(
        `${symbol} = ${fmtQty(locale, a, 'deg')}`,
        at(side * 0.05, -protractor - 0.02, PLANE),
        'value',
      );
      tag.name = `ring-angle${symbol.slice(1)}`;
      tag.center.x = side < 0 ? 1 : 0;
    }

  // The readings as arrows from O, and the parallelogram they make; it stays while one meter pulls.
  // Over the photo the arrows are drawn over everything; on the plain stage in front of the meters.
  const arrowPlane = place ? PLANE : PLANE + 0.06;
  const read = readings(q);
  const [u1, u2] = [meterDirection(-1, q.a1), meterDirection(1, q.a2)];
  const tip = (x: number, y: number) => at(x * arrowPerNewton, y * arrowPerNewton, arrowPlane);
  const t1 = tip(read.r1 * u1[0], read.r1 * u1[1]);
  const t2 = tip(read.r2 * u2[0], read.r2 * u2[1]);
  const sum = tip(read.x, read.y);
  const O = at(0, 0, arrowPlane);
  addLine(
    kit,
    q.two ? [t1, sum, t2] : [O, t1, sum, t2, O],
    kit.color('--chart-1'),
    'ring-parallelogram',
  );
  const green = kit.color('--chart-3');
  const arrows: ForceArrow[] = q.two
    ? [
        { name: 'ring-force-1', color: green, force: [read.r1 * u1[0], read.r1 * u1[1]] },
        { name: 'ring-force-2', color: green, force: [read.r2 * u2[0], read.r2 * u2[1]] },
        { name: 'ring-resultant', color: kit.color('--chart-1'), force: [read.x, read.y] },
      ]
    : [{ name: 'ring-force', color: green, force: [0, read.r] }];
  addForceArrows(
    kit,
    { at: O, scale: arrowPerNewton, radius: 0.006, overlay: place !== null },
    arrows,
  );

  // The board fills the stage; the frame never moves with a value.
  const points: Vec3[] = [];
  for (const x of [-0.8, 0.8])
    for (const y of [0.75, 2]) for (const z of [BOARD_FRONT, PLANE]) points.push([x, y, z]);
  const state = { feet, tips: q.two ? [t1, t2, sum] : [tip(0, read.r)] };
  return {
    kit,
    bounds: { center: [0, 1.375, PLANE], radius: Math.hypot(0.8, 0.625), points, fitMargin: 1 },
    state: () => state,
  };
}
