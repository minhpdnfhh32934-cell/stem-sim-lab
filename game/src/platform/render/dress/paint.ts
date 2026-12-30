import * as THREE from 'three';

/**
 * `geometry` in the colour `hex` (sRGB), written on its vertices (linear) for the finish `paint`:
 * pieces of many colours merge into one draw. Every piece in that finish needs it.
 */
export function painted<G extends THREE.BufferGeometry>(geometry: G, hex: string): G {
  const { r, g, b } = new THREE.Color(hex);
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
