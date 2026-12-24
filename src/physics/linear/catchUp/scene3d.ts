import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addMovingArrow } from '@/physics/view3d/arrow';
import { makeCarrier } from '@/physics/view3d/carrier';
import { CARRIER_DIMENSIONS } from '@/physics/view3d/carrierDimensions';
import {
  carrierBounds,
  carrierFloor,
  carrierMat,
  paintCarrier,
  type CarrierSceneOptions,
} from '@/physics/view3d/carrierScene';
import { surface } from '@/physics/view3d/dynamicsProps';
import { Parts } from '@/physics/view3d/props';
import { stateAt } from '@/physics/stages/model';
import { catchUpInput, catchUpSpan, LANE_LENGTH, SPEED_ARROW } from './model';

/** Lane middles: from the side at eye height the nearer robot leaves the farther one in sight. */
const LANE_Z = { A: 0.5, B: -0.5 } as const;
const LANE_WIDTH = 0.9;
/** B's letter and the gap stand over the robots, each in a row of its own: they pass each other. */
const LETTER_B_Y = 0.6;
const GAP_Y = 1.15;

export function buildCatchUpScene(kit: SceneKit, options: CarrierSceneOptions): Bio3DScene {
  const model = catchUpInput(options.params);
  const { xMin, xMax } = catchUpSpan(model);
  carrierFloor(kit, options.place, xMin, xMax, 2.8);
  carrierMat(kit, xMin, xMax, LANE_Z.B - 0.55, LANE_Z.A + 0.85);

  // Two marked lanes with their start and end lines.
  const tape = surface(kit, 'ruler');
  const lines = new Parts(kit, kit.scene);
  for (const z of Object.values(LANE_Z)) {
    for (const edge of [-LANE_WIDTH / 2, LANE_WIDTH / 2])
      lines.box(tape, [LANE_LENGTH, 0.002, 0.03], [LANE_LENGTH / 2, 0.001, z + edge]);
    for (const x of [0, LANE_LENGTH]) lines.box(tape, [0.06, 0.002, LANE_WIDTH], [x, 0.001, z]);
  }
  lines.done();
  for (const x of [0, LANE_LENGTH / 2, LANE_LENGTH])
    kit.label(options.formatDistance(x), [x, 0.02, LANE_Z.A + 0.65], 'value').name =
      `catch-up-mark-${String(x)}`;

  const speedColor = kit.color('--chart-1');
  const robots = (['A', 'B'] as const).map((name, index) => {
    const id = name.toLowerCase();
    const arrow = addMovingArrow(kit, {
      radius: 0.018,
      color: speedColor,
      name: `catch-up-speed-${id}`,
      overlay: options.place !== null,
    });
    const carrier = makeCarrier(kit, {
      name: `catch-up-carrier-${id}`,
      letter: name,
      ...(name === 'B' && { letterY: LETTER_B_Y }),
    });
    paintCarrier(kit, carrier, name === 'A' ? '--chart-2' : '--chart-5');
    return {
      carrier,
      track: name === 'A' ? model.trackA : model.trackB,
      offset: 4 * index,
      z: LANE_Z[name],
      arrow,
      front: 0,
    };
  });

  // The gap between the fronts, on the floor between the lanes.
  const gapColor = surface(kit, 'label');
  const box = kit.shared('catch-up-gap-box', () => new THREE.BoxGeometry(1, 1, 1));
  const gap = new THREE.Group();
  gap.name = 'catch-up-gap';
  kit.scene.add(gap);
  const bar = kit.mesh(box, gapColor, gap);
  const ends = [kit.mesh(box, gapColor, gap), kit.mesh(box, gapColor, gap)];
  for (const end of ends) end.scale.set(0.03, 0.01, 0.24);
  const gapLabel = kit.label('', [0, 0, 0], 'value');
  gapLabel.name = 'catch-up-gap-value';
  let shownCm = -1;

  const update = (time: number) => {
    const read = options.read();
    for (const robot of robots) {
      const exact = read ? null : stateAt(robot.track, time);
      const speed = read?.[robot.offset + 1] ?? exact?.v ?? 0;
      const x = (robot.front = read?.[robot.offset] ?? exact?.x ?? 0);
      robot.carrier.place(x - CARRIER_DIMENSIONS.length / 2, robot.z, x);
      const y = CARRIER_DIMENSIONS.height * 0.7;
      robot.arrow.set(x, y, robot.z, speed * SPEED_ARROW, 0, 0);
    }
    const a = robots[0]?.front ?? 0;
    const b = robots[1]?.front ?? 0;
    gap.visible = Math.abs(a - b) > 1e-9;
    bar.scale.set(Math.max(Math.abs(a - b), 1e-6), 0.01, 0.03);
    bar.position.set((a + b) / 2, 0.006, 0);
    ends[0]?.position.set(a, 0.006, 0);
    ends[1]?.position.set(b, 0.006, 0);
    gapLabel.position.set((a + b) / 2, GAP_Y, 0);
    const cm = Math.round(Math.abs(a - b) * 100);
    if (cm !== shownCm) {
      shownCm = cm;
      gapLabel.element.textContent = `Δx = ${options.formatDistance(cm / 100)}`;
    }
  };
  update(0);

  return {
    kit,
    bounds: carrierBounds(xMin, xMax, LANE_Z.A + CARRIER_DIMENSIONS.width / 2),
    setTime: update,
    state: () => ({
      frontA: robots[0]?.front ?? NaN,
      frontB: robots[1]?.front ?? NaN,
      xMin,
      xMax,
    }),
  };
}
