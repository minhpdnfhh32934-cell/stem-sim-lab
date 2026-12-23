/** A small warehouse robot, drawn at its pending illustrative size from shared scene parts. */
import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';
import { Parts } from './props';
import { CARRIER_DIMENSIONS } from './carrierDimensions';
import { CARTON_LAYOUT, DYNAMICS_CART, surface } from './dynamicsProps';

export { CARRIER_DIMENSIONS } from './carrierDimensions';

export interface Carrier {
  group: THREE.Group;
  /** Places the body centre and rolls the wheels by signed travel, without creating objects. */
  place(x: number, z: number, signedTravel: number): void;
}

export interface CarrierOptions {
  name: string;
  letter?: 'A' | 'B';
  /** Height of the letter (m) when it stands over the robot instead of on its side. */
  letterY?: number;
  stripe?: 'accent' | 'neutral';
  load?: boolean;
}

function addLoad(kit: SceneKit, parts: Parts): void {
  const carton = surface(kit, 'carton');
  const tape = surface(kit, 'tape');
  const label = surface(kit, 'label');
  const lift = CARRIER_DIMENSIONS.height - DYNAMICS_CART.deckTop;
  for (const box of CARTON_LAYOUT) {
    const y = box.y + lift;
    parts.box(
      carton,
      [box.length, box.height, box.width],
      [box.x, y + box.height / 2, box.z],
      [0, box.angle, 0],
    );
    parts.box(
      tape,
      [box.length, 0.006, box.width * 0.035],
      [box.x, y + box.height + 0.003, box.z],
      [0, box.angle, 0],
    );
    parts.box(
      label,
      [0.12, 0.065, 0.001],
      [box.x, y + box.height * 0.68, box.z + box.width / 2 + 0.0005],
      [0, box.angle, 0],
    );
  }
}

export function makeCarrier(kit: SceneKit, options: CarrierOptions): Carrier {
  const root = new THREE.Group();
  root.name = options.name;
  kit.scene.add(root);
  const parts = new Parts(kit, root);
  const { length, width, height, wheelRadius, wheelWidth, wheelBase } = CARRIER_DIMENSIONS;
  const bodyWidth = width - wheelWidth * 2;
  const bodyBottom = wheelRadius * 2;
  const bodyHeight = height - bodyBottom;
  const body = surface(kit, 'steel');
  const bumper = surface(kit, 'ink');
  const stripe = surface(kit, options.stripe === 'accent' ? 'paint' : 'label');
  const lamp = surface(kit, 'brass');

  parts.box(body, [length, bodyHeight, bodyWidth], [0, bodyBottom + bodyHeight / 2, 0]);
  parts.box(bumper, [length - 0.02, 0.035, 0.018], [0, bodyBottom + 0.04, -bodyWidth / 2 + 0.009]);
  parts.box(bumper, [length - 0.02, 0.035, 0.018], [0, bodyBottom + 0.04, bodyWidth / 2 - 0.009]);
  parts.box(stripe, [length - 0.04, 0.012, 0.065], [0, height - 0.006, 0]);
  parts.box(lamp, [0.006, 0.025, 0.24], [length / 2 - 0.004, height - 0.06, 0]);

  const side = bodyWidth / 2 + 0.003;
  parts.rod(
    surface(kit, 'brass'),
    0.025,
    0.008,
    [0, bodyBottom + bodyHeight * 0.48, side],
    [Math.PI / 2, 0, 0],
  );
  parts.box(surface(kit, 'ruler'), [0.01, 0.002, 0.12], [0, 0.001, bodyWidth / 2 + 0.004]);
  if (options.load) addLoad(kit, parts);
  parts.done();

  if (options.letter) {
    const letter = kit.label(options.letter, [0, 0, 0], 'value');
    letter.name = `${options.name}-letter`;
    letter.position.set(
      0,
      options.letterY ?? bodyBottom + bodyHeight * 0.72,
      options.letterY ? 0 : bodyWidth / 2 + 0.016,
    );
    root.add(letter);
  }

  const wheelX = [-wheelBase / 2, wheelBase / 2];
  const wheelZ = [-1, 1];
  const tires = kit.instanced(kit.cylinder(16), surface(kit, 'tyre'), 4, root);
  tires.name = `${options.name}-wheels`;
  tires.castShadow = tires.receiveShadow = true;
  const hubs = kit.instanced(kit.cylinder(16), surface(kit, 'steel'), 8, root);
  hubs.name = `${options.name}-wheel-hubs`;
  hubs.castShadow = hubs.receiveShadow = true;
  const markers = kit.instanced(
    kit.shared('carrier-wheel-marker-box', () => new THREE.BoxGeometry(1, 1, 1)),
    surface(kit, 'paint'),
    4,
    root,
  );
  markers.name = `${options.name}-wheel-markers`;
  markers.castShadow = true;

  const axisZ = new THREE.Vector3(0, 0, 1);
  const zRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const spin = new THREE.Quaternion();
  const wheelRotation = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const placeWheels = (signedTravel: number) => {
    const angle = -signedTravel / wheelRadius;
    spin.setFromAxisAngle(axisZ, angle);
    wheelRotation.multiplyQuaternions(spin, zRotation);
    let index = 0;
    for (const x of wheelX) {
      for (const sideSign of wheelZ) {
        const z = sideSign * (width / 2 - wheelWidth / 2);
        position.set(x, wheelRadius, z);
        scale.set(wheelRadius, wheelWidth, wheelRadius);
        matrix.compose(position, wheelRotation, scale);
        tires.setMatrixAt(index, matrix);
        for (let sideIndex = 0; sideIndex < 2; sideIndex++) {
          const sign = sideIndex === 0 ? -1 : 1;
          position.set(x, wheelRadius, z + sign * (wheelWidth / 2 + 0.001));
          scale.set(wheelRadius * 0.52, 0.006, wheelRadius * 0.52);
          matrix.compose(position, wheelRotation, scale);
          hubs.setMatrixAt(index * 2 + sideIndex, matrix);
        }
        position.set(
          x + wheelRadius * 0.58 * Math.cos(angle),
          wheelRadius + wheelRadius * 0.58 * Math.sin(angle),
          z + sideSign * (wheelWidth / 2 + 0.005),
        );
        scale.set(wheelRadius * 0.42, 0.006, 0.004);
        matrix.compose(position, spin, scale);
        markers.setMatrixAt(index, matrix);
        index++;
      }
    }
    tires.instanceMatrix.needsUpdate = true;
    hubs.instanceMatrix.needsUpdate = true;
    markers.instanceMatrix.needsUpdate = true;
  };
  placeWheels(0);

  return {
    group: root,
    place(x, z, signedTravel) {
      root.position.set(x, 0, z);
      placeWheels(signedTravel);
    },
  };
}
