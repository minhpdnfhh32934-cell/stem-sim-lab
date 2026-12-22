import type * as THREE from 'three';
import type { Vec3 } from '../../core/math';

/** Whether `object` and every parent of it is drawn. */
function shown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/**
 * The nearest drawn mesh point on `raycaster`'s ray among `roots` and their children (lines,
 * points, sprites and hidden objects skipped; nothing past the ray's `far`), into `out`: true when
 * there is one. `hits` is a reused buffer (emptied). For the close-ups' zoom-to-cursor and orbit
 * pivot (on a press or a wheel event, never per frame).
 */
export function firstMeshHit(
  raycaster: THREE.Raycaster,
  roots: readonly THREE.Object3D[],
  hits: THREE.Intersection[],
  out: Vec3,
): boolean {
  hits.length = 0;
  raycaster.intersectObjects(roots as THREE.Object3D[], true, hits);
  let found = false;
  for (const hit of hits) {
    if ((hit.object as Partial<THREE.Mesh>).isMesh !== true || !shown(hit.object)) continue;
    out[0] = hit.point.x;
    out[1] = hit.point.y;
    out[2] = hit.point.z;
    found = true;
    break;
  }
  hits.length = 0;
  return found;
}
