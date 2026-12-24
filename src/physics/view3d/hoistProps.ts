/** A motor winch with its rope, and a wooden crate: shared by the scenes that haul a load. */
import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';
import { DRUM_RADIUS } from './dynamicsDimensions';
import { surface, WINCH_AXIS_Y } from './dynamicsProps';
import { Parts } from './props';

export interface Winch {
  drum: THREE.Group;
  rope: THREE.Mesh;
  /** Turns the drum by the rope wound in, and stretches the rope from (hx, hy) to (dx, dy). */
  set(distance: number, hx: number, hy: number, dx: number, dy: number): void;
}

const ROPE_RADIUS = 0.008;
const CYLINDER_TO_Z = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

/**
 * The winch stands on a level surface at height `floor`; its drum axis is WINCH_AXIS_Y higher. A
 * rope that comes up steeply needs a shorter base (`width`), or it would cut through the edge.
 */
export function makeWinch(kit: SceneKit, x: number, floor = 0, width = 0.5): Winch {
  const mount = new THREE.Group();
  mount.name = 'cargo-winch';
  mount.position.set(x, floor, 0);
  kit.scene.add(mount);
  const base = new Parts(kit, mount);
  const steel = surface(kit, 'steel');
  base.box(steel, [width, 0.015, 0.4], [0, 0.0075, 0]);
  for (const dx of [0.04 - width / 2, width / 2 - 0.04])
    for (const z of [-0.16, 0.16]) base.rod(steel, 0.012, 0.004, [dx, 0.017, z]);
  for (const z of [-0.13, 0.13]) base.box(steel, [0.24, 0.24, 0.015], [0, 0.135, z]);
  base.done();

  const drum = new THREE.Group();
  drum.name = 'cargo-winch-drum';
  drum.position.y = WINCH_AXIS_Y;
  mount.add(drum);
  const drumParts = kit.instanced(kit.cylinder(32), steel, 3, drum);
  drumParts.name = 'cargo-winch-drum-parts';
  drumParts.castShadow = drumParts.receiveShadow = true;
  const drumMatrices = [
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      CYLINDER_TO_Z,
      new THREE.Vector3(DRUM_RADIUS, 0.22, DRUM_RADIUS),
    ),
    ...[-0.116, 0.116].map((z) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, z),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.1, 0.008, 0.1),
      ),
    ),
  ];
  drumMatrices.forEach((matrix, index) => drumParts.setMatrixAt(index, matrix));
  drumParts.instanceMatrix.needsUpdate = true;
  const drumBolts = kit.instanced(kit.cylinder(8), surface(kit, 'ink'), 5, drum);
  drumBolts.name = 'cargo-winch-flange-bolts';
  drumBolts.castShadow = drumBolts.receiveShadow = true;
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5;
    drumBolts.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0.071 * Math.cos(a), 0.071 * Math.sin(a), 0.122),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.006, 0.003, 0.006),
      ),
    );
  }
  drumBolts.instanceMatrix.needsUpdate = true;

  const motor = new THREE.Group();
  motor.name = 'cargo-winch-motor';
  motor.position.set(0, 0.1, -0.28);
  mount.add(motor);
  const motorParts = kit.instanced(kit.cylinder(32), surface(kit, 'paint'), 6, motor);
  motorParts.name = 'cargo-winch-motor-and-ribs';
  motorParts.castShadow = motorParts.receiveShadow = true;
  motorParts.setMatrixAt(
    0,
    new THREE.Matrix4().compose(
      new THREE.Vector3(),
      CYLINDER_TO_Z,
      new THREE.Vector3(0.085, 0.24, 0.085),
    ),
  );
  for (let i = 0; i < 5; i++) {
    motorParts.setMatrixAt(
      i + 1,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, -0.09 + i * 0.045),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.092, 0.006, 0.092),
      ),
    );
  }
  motorParts.instanceMatrix.needsUpdate = true;

  const ropeGeometry = kit.geometry(
    kit
      .cylinder(12)
      .clone()
      .rotateZ(-Math.PI / 2),
  );
  const rope = kit.mesh(ropeGeometry, surface(kit, 'ink'));
  rope.name = 'cargo-tow-rope';
  rope.castShadow = rope.receiveShadow = true;
  const xAxis = new THREE.Vector3(1, 0, 0);
  const direction = new THREE.Vector3();
  const set = (distance: number, hx: number, hy: number, dx: number, dy: number) => {
    drum.rotation.z = -distance / DRUM_RADIUS;
    direction.set(dx - hx, dy - hy, 0);
    const length = direction.length();
    rope.position.set((hx + dx) / 2, (hy + dy) / 2, 0);
    rope.quaternion.setFromUnitVectors(xAxis, direction.multiplyScalar(1 / length));
    rope.scale.set(length, ROPE_RADIUS, ROPE_RADIUS);
  };
  return { drum, rope, set };
}

/** A wooden crate `size` long and high (m), 5/6 of it deep, standing on the group's origin. */
export function makeCrate(
  kit: SceneKit,
  parent: THREE.Object3D,
  name: string,
  size: number,
): THREE.Group {
  const crate = new THREE.Group();
  crate.name = name;
  // The planks below are cut for 0.6 m.
  crate.scale.setScalar(size / 0.6);
  parent.add(crate);
  const wood = surface(kit, 'deck');
  const parts = new Parts(kit, crate);
  for (let i = 0; i < 4; i++) parts.box(wood, [0.15, 0.04, 0.48], [-0.225 + i * 0.15, 0.02, 0]);
  for (const z of [-0.23, 0.23]) parts.box(wood, [0.56, 0.56, 0.04], [0, 0.32, z]);
  for (const x of [-0.28, 0.28]) parts.box(wood, [0.04, 0.56, 0.46], [x, 0.32, 0]);
  for (const x of [-0.28, 0.28])
    for (const z of [-0.23, 0.23]) parts.box(wood, [0.04, 0.6, 0.04], [x, 0.3, z]);
  parts.done();
  return crate;
}
