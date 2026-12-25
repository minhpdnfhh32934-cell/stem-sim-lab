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
import { Parts } from '@/physics/view3d/props';
import { surface } from '@/physics/view3d/dynamicsProps';
import { goAndReturnInput, goAndReturnState } from './model';

/** The cones stand beside the path: the robot drives past them. */
const CONE_Z = -0.55;
/** The displacement arrow lies on the floor in front of the robot. */
const ARROW_Z = 0.5;

export function buildGoAndReturnScene(kit: SceneKit, options: CarrierSceneOptions): Bio3DScene {
  const model = goAndReturnInput(options.params);
  const xMin = Math.min(0, model.L1 - model.L2) - 0.7;
  const xMax = model.L1 + 0.7;
  carrierFloor(kit, options.place, xMin, xMax, 2.2);
  carrierMat(kit, xMin, xMax, CONE_Z - 0.2, 0.95);

  const tape = surface(kit, 'ruler');
  const floor = new Parts(kit, kit.scene);
  const end = model.L1 - model.L2;
  // A line across the mat at each mark joins its cone behind with its name in front.
  for (const x of new Set([0, model.L1, end])) floor.box(tape, [0.05, 0.002, 1.4], [x, 0.001, 0]);
  floor.box(tape, [model.L1, 0.002, 0.012], [model.L1 / 2, 0.002, -0.12]);
  if (model.L2 > 0)
    floor.box(tape, [model.L2, 0.002, 0.012], [model.L1 - model.L2 / 2, 0.002, 0.12]);
  floor.done();

  const coneGeometry = kit.geometry(new THREE.ConeGeometry(0.1, 0.3, 12));
  const cones = kit.instanced(coneGeometry, surface(kit, 'paint'), 3, kit.scene);
  cones.name = 'go-return-cones';
  cones.castShadow = cones.receiveShadow = true;
  const coneXs = [0, model.L1, model.L1 - model.L2];
  const coneMatrix = new THREE.Matrix4();
  const coneScale = new THREE.Vector3(1, 1, 1);
  coneXs.forEach((x, index) => {
    coneMatrix.compose(new THREE.Vector3(x, 0.15, CONE_Z), new THREE.Quaternion(), coneScale);
    cones.setMatrixAt(index, coneMatrix);
  });
  cones.instanceMatrix.needsUpdate = true;
  // Beside another cone its name has a row of its own.
  const crowded = Math.min(Math.abs(end), model.L2) < 0.9;
  for (const [id, x] of [
    ['start', 0],
    ['turn', model.L1],
    ['end', end],
  ] as const) {
    // Back at the start, or never backed up: the mark already has its name.
    if (id === 'end' && (Math.abs(end) < 0.05 || model.L2 < 0.05)) continue;
    const label = kit.label(
      options.formatDistance(x),
      [x, 0.02, id === 'end' && crowded ? 1.2 : 0.78],
      'value',
    );
    label.name = `go-return-${id}-label`;
  }

  const carrier = makeCarrier(kit, {
    name: 'go-return-carrier',
    load: true,
  });
  paintCarrier(kit, carrier, '--chart-2');
  const displacement = addMovingArrow(kit, {
    radius: 0.018,
    color: kit.color('--chart-1'),
    overlay: options.place !== null,
    name: 'go-return-displacement',
  });
  const displacementLabel = kit.label('d', [0, 0.07, ARROW_Z], 'plain');
  displacementLabel.name = 'go-return-displacement-label';

  return {
    kit,
    bounds: carrierBounds(xMin, xMax, 0.5),
    setTime(time) {
      const read = options.read();
      const x = read?.[0] ?? goAndReturnState(options.params, time).x;
      carrier.place(x, 0, x);
      displacement.set(0, 0.018, ARROW_Z, x, 0, 0);
      // A short arrow has no room for its name beside the mark of the start.
      displacementLabel.visible = Math.abs(x) > 0.9;
      displacementLabel.position.set(x / 2, 0.07, ARROW_Z);
    },
    state: () => ({
      carrierX: carrier.group.position.x,
      carrierWidth: CARRIER_DIMENSIONS.length,
      displacementEnd: displacement.group.visible ? carrier.group.position.x : 0,
      coneXs,
      xMin,
      xMax,
    }),
  };
}
