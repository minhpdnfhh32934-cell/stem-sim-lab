/** A real place for tests: pictures without files (imported by tests only). */
import * as THREE from 'three';
import type { Place, PlaceId } from './place';

export function testPlace(id: PlaceId): Place {
  const t = () => new THREE.Texture();
  return {
    id,
    sky: t(),
    light: t(),
    detail: t(),
    things: id === 'workshop' ? { wood: t(), arm: t(), 'arm-normal': t() } : {},
  };
}

/** What a lesson in a place may cost at Medium (#454): draw calls without shadows, triangles. */
export const PLACE_BUDGET = { calls: 40, triangles: 30_000 };
