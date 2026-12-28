import * as THREE from 'three';

const [ALONG, SIDE, TO] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** A leaf's four corners: along it, across it, and how far its fold lifts them, × its length. */
const CORNERS = [
  [0, 0, 0],
  [0.45, -0.36, 0.1],
  [0.45, 0.36, 0.1],
  [1, 0, -0.06],
] as const;

/**
 * Leaves gathered into one geometry: each a folded rhombus, two triangles seen from its upper side.
 * With `color` they carry the finish `paint`'s colours, darker at the stalk.
 */
export class Leaves {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  /**
   * A leaf `size` long from its stalk at `at`, growing towards `tip`, its upper side to `up`. It is
   * lit as if it faced `light`: leaves close together shine as one plant, not as many slips.
   */
  add(
    at: THREE.Vector3,
    tip: THREE.Vector3,
    up: THREE.Vector3,
    size: number,
    color?: THREE.Color,
    light = up,
  ): void {
    const first = this.position.length / 3;
    ALONG.copy(tip).normalize();
    SIDE.crossVectors(ALONG, up).normalize();
    TO.crossVectors(SIDE, ALONG); // square to both: the side that is seen
    for (const [a, s, u] of CORNERS) {
      this.position.push(
        at.x + size * (a * ALONG.x + s * SIDE.x + u * TO.x),
        at.y + size * (a * ALONG.y + s * SIDE.y + u * TO.y),
        at.z + size * (a * ALONG.z + s * SIDE.z + u * TO.z),
      );
      // The halves catch the light a little apart.
      const x = light.x + 0.5 * s * SIDE.x;
      const y = light.y + 0.5 * s * SIDE.y;
      const z = light.z + 0.5 * s * SIDE.z;
      const n = Math.hypot(x, y, z);
      this.normal.push(x / n, y / n, z / n);
      const shade = a === 0 ? 0.6 : 1;
      if (color) this.color.push(color.r * shade, color.g * shade, color.b * shade);
    }
    this.index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }

  geometry(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    if (this.color.length > 0) {
      out.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    }
    out.setIndex(this.index);
    return out;
  }
}
