import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';

export interface PlaceShadowTarget {
  object: THREE.Object3D;
  groundY: number;
  bottomOffset: number;
  radiusX: number;
  radiusZ: number;
  fadeHeight: number;
}

export interface PlaceShadowBatch {
  mesh: THREE.InstancedMesh;
  update(): void;
}

/** Over the ground, or the two planes flicker; under the 2 mm of the floor's tape and marks. */
const LIFT = 0.001;
const HORIZONTAL = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

/** One soft contact-shadow draw for moving place objects; height only changes illustration. */
export function addPlaceShadows(
  kit: SceneKit,
  targets: readonly PlaceShadowTarget[],
): PlaceShadowBatch {
  const source = kit.shadow(0, 1, 1);
  kit.scene.remove(source);
  const geometry = source.geometry;
  const material = source.material as THREE.MeshBasicMaterial;
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(targets.length), 1);
  geometry.setAttribute('instanceOpacity', opacity);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float instanceOpacity;\nvarying float vInstanceOpacity;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvInstanceOpacity = instanceOpacity;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceOpacity;')
      .replace(
        '#include <alphamap_fragment>',
        '#include <alphamap_fragment>\ndiffuseColor.a *= vInstanceOpacity;',
      );
  };
  material.customProgramCacheKey = () => 'physics-place-contact-shadow-opacity';
  material.needsUpdate = true;

  const mesh = kit.instanced(geometry, material, targets.length);
  mesh.name = 'place-contact-shadows';
  mesh.renderOrder = source.renderOrder;
  mesh.userData.layer = LAYER.FX;
  mesh.raycast = () => undefined;
  const entries = targets.map((target) => ({
    target,
    position: new THREE.Vector3(),
    scale: new THREE.Vector3(),
    matrix: new THREE.Matrix4(),
  }));
  const update = () => {
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      if (!entry) continue;
      const { target, position, scale, matrix } = entry;
      target.object.getWorldPosition(position);
      const height = Math.max(0, position.y - target.bottomOffset - target.groundY);
      const raised = target.fadeHeight > 0 ? Math.min(1, height / target.fadeHeight) : 0;
      const spread = 1 + raised;
      position.y = target.groundY + LIFT;
      // The batch may stand in a turned group (the oblique throw in the field).
      mesh.parent?.worldToLocal(position);
      scale.set(target.radiusX * spread, target.radiusZ * spread, 1);
      matrix.compose(position, HORIZONTAL, scale);
      mesh.setMatrixAt(index, matrix);
      opacity.setX(index, 1 - raised);
    }
    mesh.instanceMatrix.needsUpdate = true;
    opacity.needsUpdate = true;
  };
  update();
  return { mesh, update };
}
