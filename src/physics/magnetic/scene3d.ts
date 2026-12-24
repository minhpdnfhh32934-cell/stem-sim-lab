/**
 * The 3D scene of "Lực từ" (three.js, on the 3D scene kit, 1 unit = 1 m): a copper rod held by two
 * brass posts on a turntable between the poles of a magnet, wired to a power supply that shows the
 * lesson's I. The page of the 2D picture is the plane of the turntable (`onBench`): the rod turns by
 * α from B⃗ and F⃗ = I·L⃗ × B⃗ (`magnetic3d`) stands upright. Reversing the current swaps the two plugs
 * at the supply. Without a field there are no magnets, without a current no arrow on the rod.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addArrow, addLine, addMovingArrow } from '../view3d/arrow';
import { enterPlace, type Place } from '../view3d/place';
import { addBench } from '../view3d/props';
import {
  AXIS,
  BENCH,
  DIAL,
  GAP,
  MAGNET,
  addPoles,
  addFieldArrows,
  addTurntable,
  addYoke,
  drawPlate,
  rows,
} from './apparatus';
import { Built, LEAD, addLead, addSupply, benchMaterials, type Socket } from './bench';
import { onBench, type Magnetic3D } from './magnetic3d';

/** Half the rod, and the posts that hold it (m). */
export const HALF = 0.088;
const POST = 0.06;
const ROD = 0.0042;
/** Seen from the front, a little from the right; the eyes' height over the bench (m). */
export const MAGNETIC_VIEW: Vec3 = [0.2, 0.4, 1];
const EYES = 0.39;
/** The force arrow's length: FORCE_SPAN · F/(BIL), nothing added, so it compares by eye (m). */
export const FORCE_SPAN = 0.137;
/** Pieces of the angle's half circle: half a degree each; its radius (m). */
const ARC = 360;
const ARC_R = 0.044;
/**
 * The current's arrow: its height over the rod, clear of the posts, where it starts and ends along
 * the rod (m). It lies flat (thickness and width in shares of a round arrow's): seen from behind, a
 * cone hides its own tip, a flat head still points.
 */
export const CURRENT = { over: 0.021, tail: 0.066, tip: 0.099, flat: [0.28, 0.8] } as const;
/** A small supply, a little back: the wire is the subject. */
const SUPPLY_AT: Vec3 = [0.325, BENCH, -0.13];
const SUPPLY_SCALE = 0.75;

export interface MagneticTexts {
  B: string;
  I: string;
  /** What the supply's display reads. */
  current: string;
  F: (m: Magnetic3D) => string;
  alpha: (alpha: number) => string;
}

export interface MagneticScene extends Bio3DScene {
  state(): { forceLength: number; display: string } & Magnetic3D;
}

/** The picture is a function of α (`setTime`): the time bar turns the rod in place. */
export function buildMagneticScene(
  kit: SceneKit,
  o: {
    alpha: number;
    /** Is there a field, does a current run, and does it run the other way? */
    on: { field: boolean; current: boolean };
    reversed: boolean;
    place: Place | null;
    modelAt: (alpha: number) => Magnetic3D;
    texts: MagneticTexts;
  },
): MagneticScene {
  const { texts, place } = o;
  if (place)
    enterPlace(kit, place, { ground: 12, shadow: { center: [0.15, BENCH, 0], radius: 0.75 } });
  addBench(kit, place?.things.wood ?? null, { width: 1.3, depth: 0.62, height: BENCH, x: 0.15 });

  const m = benchMaterials(kit);
  const still = new Built(kit, kit.scene);
  addYoke(kit, still);
  const table = addTurntable(kit, still, m, 180);
  const stand = new THREE.Group();
  stand.position.set(...SUPPLY_AT);
  stand.rotation.y = -0.15;
  stand.scale.setScalar(SUPPLY_SCALE);
  kit.scene.add(stand);
  stand.updateMatrixWorld();
  const housing = new Built(kit, stand);
  const supply = addSupply(kit, housing, m, stand, [0, 0, 0]);
  housing.done();
  supply.show(texts.current);
  const onBenchTop = ({ at, out }: Socket): Socket => ({
    at: stand.localToWorld(new THREE.Vector3(...at)).toArray(),
    out: new THREE.Vector3(...out).transformDirection(stand.matrixWorld).toArray(),
  });
  // Plus goes to the rod's near end; the learner reverses the current by swapping the plugs.
  const ends = [onBenchTop(supply.plus), onBenchTop(supply.minus)] as const;
  const [near, far] = o.reversed ? [ends[1], ends[0]] : ends;
  addLead(still, m.red, table.sockets[0], near, [
    [0.165, BENCH + 3 * LEAD, 0.096],
    [0.235, BENCH + 5 * LEAD, 0.065],
  ]);
  addLead(still, m.dark, table.sockets[1], far, [
    [0.19, BENCH + 3 * LEAD, 0.072],
    [0.25, BENCH + 3 * LEAD, 0.04],
  ]);
  still.done();

  if (o.on.field) {
    addPoles(kit, kit.scene, 'mag').set(1);
    addFieldArrows(kit, kit.scene, {
      at: rows(3, 0.055),
      length: 2 * GAP - 0.02,
      radius: 0.0015,
      name: 'mag-field',
    }).set(1);
    // Over the top line at the back, on the side the force's name does not take.
    kit.label(texts.B, [-0.065, AXIS + 0.06, -0.055], 'strong').center.set(0.5, 1.1);
  }

  // The rod on its posts, turning with the plate; the current's arrow over it, along all of it.
  const y = AXIS - DIAL.top;
  const turning = new Built(kit, table.group);
  drawPlate(turning, m);
  turning.rod(m.copper, ROD, 2 * HALF, [0, y, 0], [0, 0, Math.PI / 2], ROD, 18);
  for (const x of [-POST, POST]) {
    turning.rod(m.brass, 0.008, 0.007, [x, 0.0035, 0]);
    turning.rod(m.brass, 0.0038, y, [x, y / 2, 0], [0, 0, 0], 0.0038, 14);
    turning.rod(m.brass, 0.0072, 0.014, [x, y, 0], [0, 0, 0], 0.0072, 16);
    turning.rod(m.dark, 0.0062, 0.003, [x, y + 0.0085, 0], [0, 0, 0], 0.0052, 16);
  }
  // The line on the plate under the rod: it runs from the middle to the pointer.
  turning.box(m.porcelain, [DIAL.plate - 0.002, 0.0006, 0.0014], [DIAL.plate / 2, 0.0003, 0]);
  turning.done();
  const way = o.reversed ? -1 : 1;
  if (o.on.current)
    addArrow(
      kit,
      {
        from: [-way * CURRENT.tail, y + CURRENT.over, 0],
        dir: [way, 0, 0],
        length: CURRENT.tail + CURRENT.tip,
        radius: 0.0095,
        // Neither copper, nor the field's yellow, nor the force's blue.
        color: kit.color('--chart-3'),
        name: 'mag-wire',
      },
      table.group,
    ).scale.set(CURRENT.flat[0], 1, CURRENT.flat[1]);

  const push = addMovingArrow(kit, {
    radius: 0.0046,
    color: kit.color('--accent'),
    name: 'mag-force',
  });
  // α: from B⃗ (+x) to the rod's own direction, drawn on the plate: a half circle shown up to α.
  const onPlate = (t: number, r: number): Vec3 => {
    const [x, , z] = onBench([r * Math.cos(t), r * Math.sin(t), 0]);
    return [x, DIAL.top + 0.0012, z];
  };
  const white = kit.color('--place-paint-white');
  addLine(kit, [onPlate(0, 0), onPlate(0, DIAL.plate - 0.004)], white, 'mag-zero');
  const arc = addLine(
    kit,
    Array.from({ length: ARC + 1 }, (_, i) => onPlate((Math.PI * i) / ARC, ARC_R)),
    white,
    'mag-angle',
  );
  const tag = {
    I: o.on.current ? kit.label(texts.I, [0, AXIS, 0], 'strong') : null,
    // On the front of the scale, where no numbers are.
    alpha: kit.label('', [0, DIAL.y, DIAL.r - 0.012], 'plain'),
    F: kit.label('', [0, AXIS, 0], 'strong'),
  };

  let model = o.modelAt(o.alpha);
  let forceLength = 0;
  const setTime = (alpha: number) => {
    model = o.modelAt(alpha);
    table.group.rotation.y = (alpha * Math.PI) / 180;
    arc.geometry.instanceCount = Math.round((alpha * ARC) / 180);
    // The current's name stands beyond the tip of its arrow, as seen on the screen.
    const [cx, , cz] = onBench(model.current);
    const beyond = CURRENT.tip + 0.006;
    tag.I?.position.set(cx * beyond, AXIS + CURRENT.over, cz * beyond);
    const [sx, sy] = [cx - MAGNETIC_VIEW[0] * cz, -MAGNETIC_VIEW[1] * cz];
    const far = 2 * Math.max(Math.abs(sx), Math.abs(sy));
    // Towards the eyes the rod's end lies right under the tip: the name stands beside it.
    if (cz > 0) tag.I?.center.set(0.5 - (sx < 0 ? -1 : 1) * (0.5 + 0.6 * cz), 0.5);
    else tag.I?.center.set(0.5 - sx / far, 0.5 + sy / far);
    tag.alpha.element.textContent = texts.alpha(alpha);
    const f = model.force;
    forceLength = FORCE_SPAN * model.share;
    const up = f?.[2] ?? 0;
    push.set(0, AXIS, 0, 0, up * forceLength, 0);
    tag.F.visible = f !== null;
    tag.F.position.y = AXIS + up * forceLength;
    // Beside the tip, clear of the rod and of the current's name when the arrow is short: down, on
    // the left, off the angle's arc and the numbers of the scale; up, on the right.
    const beside = 1.5 * model.share - 0.6;
    tag.F.center.set(up < 0 ? 1.12 : -0.12, up < 0 ? beside : 1 - beside);
    tag.F.element.textContent = f ? texts.F(model) : '';
  };
  setTime(o.alpha);

  // The magnet, the longest arrow up, the front of the turntable and the supply; the plugs and the
  // leads lie a little lower, beside the caption.
  const points: Vec3[] = [
    [0, AXIS + FORCE_SPAN, 0],
    [0, BENCH, 0.07],
    [0.4, BENCH, -0.05],
    [0.4, BENCH + 0.12, -0.05],
  ];
  for (const z of [-0.075, 0.075])
    points.push([-MAGNET.half, BENCH, z], [-MAGNET.half, MAGNET.top, z]);
  return {
    kit,
    bounds: {
      center: [0.14, BENCH + 0.12, 0],
      radius: 0.36,
      points,
      fitMargin: 1,
      fitEye: BENCH + EYES,
    },
    setTime,
    state: () => ({ ...model, forceLength, display: supply.text() }),
  };
}
