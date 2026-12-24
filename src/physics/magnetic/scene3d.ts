/**
 * The 3D scene of "Lực từ" (three.js, on the 3D scene kit, 1 unit = 1 m): a copper rod held by two
 * brass posts on a turntable between the poles of a magnet, wired to a power supply that shows the
 * lesson's I. The page of the 2D picture is the plane of the turntable (`onBench`): the rod turns by
 * α from B⃗ and F⃗ = I·L⃗ × B⃗ (`magnetic3d`) stands upright. Reversing the current swaps the two plugs
 * at the supply. Without a field there are no magnets, without a current no arrow on the rod.
 */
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
  addBlocks,
  addFieldArrows,
  addTurntable,
  addYoke,
  drawPlate,
  rows,
} from './apparatus';
import { Built, LEAD, addLead, addSupply, benchMaterials } from './bench';
import { onBench, type Magnetic3D } from './magnetic3d';

/** Half the rod, and the posts that hold it (m). */
export const HALF = 0.076;
const POST = 0.06;
const ROD = 0.0042;
/** Seen from the front, a little from the right; the eyes 0.45 m above the bench. */
export const MAGNETIC_VIEW: Vec3 = [0.2, 0.45, 1];
/** The force arrow's length: FORCE_SPAN · F/(BIL), nothing added, so it compares by eye (m). */
export const FORCE_SPAN = 0.105;
/** Pieces of the angle's half circle: half a degree each; its radius (m). */
const ARC = 360;
const ARC_R = 0.044;
/** Height of the current's arrow over the rod (m): it runs along the copper, not inside it. */
const OVER = 0.014;
const SUPPLY_AT: Vec3 = [0.345, BENCH, -0.05];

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
  const supply = addSupply(kit, still, m, kit.scene, SUPPLY_AT, -0.15);
  supply.show(texts.current);
  // Plus goes to the rod's near end; the learner reverses the current by swapping the plugs.
  const onTable = (z: number): Vec3[] => [
    [0.03, BENCH + 0.008, z - 0.006],
    [0.12, BENCH + LEAD, z],
    [0.22, BENCH + 0.006, z - 0.02],
  ];
  const [near, far] = o.reversed ? [supply.minus, supply.plus] : [supply.plus, supply.minus];
  addLead(still, m.red, table.sockets[0], near, onTable(0.175));
  addLead(still, m.dark, table.sockets[1], far, onTable(0.153));
  still.done();

  if (o.on.field) {
    addBlocks(kit, kit.scene, 'mag').set(1);
    addFieldArrows(kit, kit.scene, {
      at: rows(3, 0.055),
      length: 2 * GAP - 0.02,
      radius: 0.0015,
      name: 'mag-field',
    }).set(1);
    // Over the top line at the back, on the side the force's name does not take.
    kit.label(texts.B, [-0.065, AXIS + 0.06, -0.055], 'strong').center.set(0.5, 1.1);
  }

  // The rod on its posts, turning with the plate; the current's arrow on its forward half.
  const y = AXIS - DIAL.top;
  const turning = new Built(kit, table.group);
  drawPlate(turning, m);
  turning.rod(m.copper, ROD, 2 * HALF, [0, y, 0], [0, 0, Math.PI / 2], ROD, 18);
  for (const x of [-POST, POST]) {
    turning.rod(m.brass, 0.008, 0.007, [x, 0.0035, 0]);
    turning.rod(m.brass, 0.0038, y, [x, y / 2, 0], [0, 0, 0], 0.0038, 14);
    turning.rod(m.brass, 0.0072, 0.014, [x, y, 0], [0, 0, 0], 0.0072, 16);
    turning.rod(m.dark, 0.0062, 0.009, [x, y + 0.0115, 0], [0, 0, 0], 0.0052, 16);
  }
  // The line on the plate under the rod: it runs from the middle to the pointer.
  turning.box(m.porcelain, [DIAL.plate - 0.002, 0.0006, 0.0014], [DIAL.plate / 2, 0.0003, 0]);
  turning.done();
  const way = o.reversed ? -1 : 1;
  if (o.on.current)
    addArrow(
      kit,
      {
        from: [way * 0.011, y + OVER, 0],
        dir: [way, 0, 0],
        length: 0.041,
        radius: 0.0036,
        color: kit.color('--chart-4'),
        name: 'mag-wire',
      },
      table.group,
    );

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
    // The current's name stands beyond the rod's end the current runs to, as seen on the screen.
    const [cx, , cz] = onBench(model.current);
    tag.I?.position.set(cx * (HALF + 0.006), AXIS, cz * (HALF + 0.006));
    const [sx, sy] = [cx - 0.2 * cz, -0.45 * cz];
    const far = 2 * Math.max(Math.abs(sx), Math.abs(sy));
    tag.I?.center.set(0.5 - sx / far, 0.5 + sy / far);
    tag.alpha.element.textContent = texts.alpha(alpha);
    const f = model.force;
    forceLength = FORCE_SPAN * model.share;
    const up = f?.[2] ?? 0;
    push.set(0, AXIS, 0, 0, up * forceLength, 0);
    tag.F.visible = f !== null;
    tag.F.position.y = AXIS + up * forceLength;
    // To the right of the tip; clear of the rod and of the current's name when the arrow is short.
    const beside = 1.5 * model.share - 0.6;
    tag.F.center.set(-0.12, up < 0 ? beside : 1 - beside);
    tag.F.element.textContent = f ? texts.F(model) : '';
  };
  setTime(o.alpha);

  // The magnet, the longest arrow up, the sockets in front and the supply; the leads lie lower.
  const points: Vec3[] = [
    [0, AXIS + FORCE_SPAN, 0],
    [0, BENCH, DIAL.r + 0.03],
    [0.47, BENCH, 0.02],
    [0.47, BENCH + 0.16, 0.02],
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
      fitEye: BENCH + 0.45,
    },
    setTime,
    state: () => ({ ...model, forceLength, display: supply.text() }),
  };
}
