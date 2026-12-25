import * as THREE from 'three';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Parts } from './props';

/**
 * A light gate with its beam centred at `at`; its two arms and the bar go into `parts`. The beam
 * runs along x with the bar behind it, or, `over` a track, along z with the bar above it, reaching
 * back. The caller hides the beam while something cuts it.
 */
export function addLightGate(
  kit: SceneKit,
  parts: Parts,
  parent: THREE.Object3D,
  material: THREE.Material,
  at: Vec3,
  over = false,
): THREE.Mesh {
  const box = ([w, h, d]: Vec3, [x, y, z]: Vec3) => {
    if (over) parts.box(material, [h, d, w], [at[0] + y, at[1] - z, at[2] + x]);
    else parts.box(material, [w, h, d], [at[0] + x, at[1] + y, at[2] + z]);
  };
  box([0.16, 0.016, 0.014], [-0.034, 0, -0.034]);
  for (const x of [-0.037, 0.037]) box([0.018, 0.016, 0.056], [x, 0, -0.006]);
  const beam = kit.mesh(
    kit.cylinder(8),
    kit.own(new THREE.MeshBasicMaterial({ color: kit.color('--place-digits'), toneMapped: false })),
    parent,
  );
  beam.name = 'gate-beam';
  beam.scale.set(0.0012, 0.056, 0.0012);
  if (over) beam.rotation.x = Math.PI / 2;
  else beam.rotation.z = Math.PI / 2;
  beam.position.set(...at);
  return beam;
}
