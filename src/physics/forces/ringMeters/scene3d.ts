/**
 * The practical of Bài 22 in a real workshop (#477; three.js on the 3D scene kit, 1 unit = 1 m): an
 * upright steel board on a bench, the ring on its mark O, a rubber cord and one or two force meters
 * held by magnets. The ring stays; a run swings the meters in and out again and slides their tubes
 * (`move`, in place). Every change of a value builds the picture again.
 */
import * as THREE from 'three';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { addLine, addMovingArrow, tagBeyond } from '@/physics/view3d/arrow';
import { addForceMeter } from '@/physics/view3d/forceMeter';
import { addMovingLine } from '@/physics/view3d/movingLine';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts, addBench } from '@/physics/view3d/props';
import { labelRuns } from '@/ui/labelRuns';
import { ringNow } from './engine';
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
/** Pieces of the arc over the two angles. */
const ARC = 48;

/** Writes a label's new text; only its last run changes, the one with the value. */
function write(tag: CSS2DObject, text: string): void {
  const run = tag.element.lastElementChild;
  const last = labelRuns(text).at(-1)?.text ?? '';
  if (run && run.textContent !== last) run.textContent = last;
}

export interface RingMetersScene extends Bio3DScene {
  state(): { feet: Vec3[]; tips: Vec3[] };
}

export function buildRingMetersScene(
  kit: SceneKit,
  o: { q: RingMeters; place: Place | null; locale: Locale; read: () => Float64Array | null },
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
  const hold = (list: Parts, [x, y, z]: Vec3) => {
    const depth = PLANE - BOARD_FRONT;
    list.rod(magnet, 0.025, depth, [x, y, z - depth / 2], [Math.PI / 2, 0, 0]);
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
  const circle = Array.from({ length: 49 }, (_, i) => {
    const a = (i * Math.PI) / 24;
    return at(protractor * Math.sin(a), protractor * Math.cos(a), BOARD_FRONT + 0.002);
  });
  const inkColor = kit.color('--place-ink');
  addLine(kit, circle, inkColor, 'ring-protractor');
  // The line opposite to the cord: both angles start from it.
  addLine(kit, [at(0, 0, BOARD_FRONT + 0.002), at(0, 0.24, BOARD_FRONT + 0.002)], inkColor);

  hold(parts, at(0, -cord, PLANE));
  parts.rod(magnet, 0.0025, cord - ring, at(0, -(cord + ring) / 2, PLANE));
  // Its pull, which the resultant is compared with: under the names of the angles.
  const pull = kit.label(
    `F_c = ${fmtQty(locale, q.Fc, 'N')}`,
    at(0.035, -cord - 0.055, PLANE),
    'value',
  );
  pull.name = 'ring-cord-force';
  pull.center.x = 0;

  parts.done();
  const ringMesh = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(ring - 0.0025, 0.0025, 8, 32)),
    steel,
  );
  ringMesh.name = 'ring-meters-ring';
  ringMesh.position.set(...at(0, 0, PLANE));

  const decimals = readingDecimals(q.div);
  const newtons = (value: number) => fmtAnswer(locale, { value, unit: 'N', decimals });
  // Each meter lies along +y of a group that turns about O. Its string, rod and pointer keep their
  // distance from O; the tube with its scale and its magnet slides outwards with the force.
  const rest = meterLine(0);
  const meters = metersOnBoard(q).map((meter, i) => {
    const n = String(i + 1);
    const turned = new THREE.Group();
    turned.position.set(...at(0, 0, PLANE));
    kit.scene.add(turned);
    const tubeGroup = new THREE.Group();
    turned.add(tubeGroup);
    const tubeParts = new Parts(kit, tubeGroup);
    const rodParts = new Parts(kit, turned);
    addForceMeter(kit, tubeParts, {
      at: [0, rest.outer, 0],
      angle: -Math.PI / 2,
      pointer: zero,
      marks: Array.from(
        { length: RING_METER.range + 1 },
        (_, force) => zero + force / RING_METER.stiffness,
      ),
      bars: { z: 0.028, pointer: [0.004, 0.064], mark: [0.0012, 0.03] },
      out: rest.inner - rest.hook,
      slide: { tube: tubeGroup, rod: turned, parts: rodParts },
      steel,
      ink,
      hook: [RING_SIZE.hook, 0.0025],
      hookNames: [`ring-meter-${n}-held`, `ring-meter-${n}-hook`],
    });
    rodParts.rod(ink, 0.0012, string, [0, (rest.string[0] + rest.string[1]) / 2, 0]);
    hold(tubeParts, [0, rest.foot, 0]);
    tubeParts.done();
    rodParts.done();
    const tag = kit.label(`${meter.symbol} = `, [0, 0, 0], 'value');
    tag.name = `ring-reading-${n}`;
    return { turned, tubeGroup, tag, foot: at(0, 0, PLANE) };
  });

  const angles = q.two
    ? {
        arc: addMovingLine(kit, ARC + 1, kit.color('--place-paint'), { name: 'ring-angles' }),
        tags: ([-1, 1] as const).map((side) => {
          const n = side < 0 ? '1' : '2';
          const tag = kit.label(`α_${n} = `, at(side * 0.05, -protractor - 0.02, PLANE), 'value');
          tag.name = `ring-angle_${n}`;
          tag.center.x = side < 0 ? 1 : 0;
          return tag;
        }),
      }
    : null;

  // The readings as arrows from O, and the parallelogram they make; it stays while one meter pulls.
  // Over the photo the arrows are drawn over everything; on the plain stage in front of the meters.
  const arrowPlane = place ? PLANE : PLANE + 0.06;
  const O = at(0, 0, arrowPlane);
  const outline = addMovingLine(kit, q.two ? 3 : 5, kit.color('--chart-1'), {
    name: 'ring-parallelogram',
  });
  const arrows = (
    q.two
      ? ([
          ['ring-force-1', '--chart-3'],
          ['ring-force-2', '--chart-3'],
          ['ring-resultant', '--chart-1'],
        ] as const)
      : ([['ring-force', '--chart-3']] as const)
  ).map(([name, color]) => ({
    arrow: addMovingArrow(kit, {
      radius: 0.006,
      color: kit.color(color),
      name,
      overlay: place !== null,
    }),
    tip: at(0, 0, arrowPlane),
  }));

  let shown: RingMeters | null = null;
  const move = () => {
    const now = ringNow(o.read(), q);
    if (shown && now.a1 === shown.a1 && now.a2 === shown.a2) return;
    // Angles that no pull can hold (from a file): the stage says why, nothing is placed at NaN.
    if (!metersOnBoard(now).every((meter) => Number.isFinite(meter.F))) return;
    shown = now;
    for (const [i, meter] of metersOnBoard(now).entries()) {
      const drawn = meters[i];
      if (!drawn) continue;
      const [ux, uy] = meterDirection(meter.side, meter.a);
      const line = meterLine(meter.F);
      drawn.turned.rotation.z = -meter.side * meter.a;
      drawn.tubeGroup.position.y = line.outer - rest.outer;
      drawn.foot[0] = line.foot * ux;
      drawn.foot[1] = O_HEIGHT + line.foot * uy;
      // The reading beside the tube, on the side away from the other meter.
      const middle = line.outer - tube / 2;
      tagBeyond(
        drawn.tag,
        middle * ux,
        O_HEIGHT + middle * uy,
        PLANE,
        0.06 * meter.side * uy,
        -0.06 * meter.side * ux,
      );
      write(drawn.tag, `${meter.symbol} = ${newtons(meter.reading)}`);
    }
    if (angles) {
      for (let i = 0; i <= ARC; i++) {
        const a = -now.a1 + ((now.a1 + now.a2) * i) / ARC;
        const [x, y] = [0.085 * Math.sin(a), 0.085 * Math.cos(a)];
        angles.arc.set(i, x, O_HEIGHT + y, BOARD_FRONT + 0.002);
      }
      angles.arc.commit();
      for (const [i, tag] of angles.tags.entries())
        write(tag, `α_${String(i + 1)} = ${fmtQty(locale, i === 0 ? now.a1 : now.a2, 'deg')}`);
    }

    const read = readings(now);
    const [u1, u2] = [meterDirection(-1, now.a1), meterDirection(1, now.a2)];
    const first = [read.r1 * u1[0], read.r1 * u1[1]] as const;
    const second = [read.r2 * u2[0], read.r2 * u2[1]] as const;
    const sum = [read.x, read.y] as const;
    for (const [i, { arrow, tip }] of arrows.entries()) {
      const force = q.two ? ([first, second, sum][i] ?? sum) : ([0, read.r] as const);
      const [dx, dy] = [force[0] * arrowPerNewton, force[1] * arrowPerNewton];
      arrow.set(...O, dx, dy, 0);
      tip[0] = O[0] + dx;
      tip[1] = O[1] + dy;
    }
    const corners = q.two
      ? [first, sum, second]
      : [[0, 0] as const, first, sum, second, [0, 0] as const];
    for (const [i, [x, y]] of corners.entries())
      outline.set(i, O[0] + x * arrowPerNewton, O[1] + y * arrowPerNewton, arrowPlane);
    outline.commit();
  };
  move();

  // The board fills the stage; the frame never moves with a value.
  const points: Vec3[] = [];
  for (const x of [-0.8, 0.8])
    for (const y of [0.75, 2]) for (const z of [BOARD_FRONT, PLANE]) points.push([x, y, z]);
  return {
    kit,
    bounds: { center: [0, 1.375, PLANE], radius: Math.hypot(0.8, 0.625), points, fitMargin: 1 },
    setTime: move,
    tick: move,
    state: () => ({
      feet: meters.map(({ foot }): Vec3 => [...foot]),
      tips: arrows.map(({ tip }): Vec3 => [...tip]),
    }),
  };
}
