import * as THREE from 'three';

const [ALONG, SIDE, TO] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** Where along a leaf it is widest, how far its sides lift and its tip droops, × its length. */
const [BELLY, LIFT, DROOP] = [0.36, 0.09, -0.12];
/** Its two halves about the midrib: the darker one, the lighter one. */
const HALVES = [
  { side: -1, shade: 0.87 },
  { side: 1, shade: 1 },
] as const;

/**
 * Leaves gathered into one geometry: each two triangles folded along its midrib, seen from its upper
 * side. With `color` they carry the finish `paint`'s colours, darker at the stalk and on one half.
 */
export class Leaves {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  /**
   * A leaf `size` long from its stalk at `at`, growing towards `tip`, its upper side to `up`. It is
   * lit as if it faced `light`: leaves close together shine as one plant, not as many slips. `wide`:
   * half its width, × its length.
   */
  add(
    at: THREE.Vector3,
    tip: THREE.Vector3,
    up: THREE.Vector3,
    size: number,
    color?: THREE.Color,
    light = up,
    wide = 0.36,
  ): void {
    ALONG.copy(tip).normalize();
    SIDE.crossVectors(ALONG, up).normalize();
    TO.crossVectors(SIDE, ALONG); // square to both: the side that is seen
    for (const { side, shade } of HALVES) {
      const first = this.position.length / 3;
      // The halves catch the light a little apart.
      const x = light.x + 0.3 * side * SIDE.x;
      const y = light.y + 0.3 * side * SIDE.y;
      const z = light.z + 0.3 * side * SIDE.z;
      const n = Math.hypot(x, y, z);
      for (const [a, s, u] of [
        [0, 0, 0],
        [1, 0, DROOP],
        [BELLY, side * wide, LIFT],
      ] as const) {
        this.position.push(
          at.x + size * (a * ALONG.x + s * SIDE.x + u * TO.x),
          at.y + size * (a * ALONG.y + s * SIDE.y + u * TO.y),
          at.z + size * (a * ALONG.z + s * SIDE.z + u * TO.z),
        );
        this.normal.push(x / n, y / n, z / n);
        const k = a === 0 ? 0.6 * shade : shade;
        if (color) this.color.push(color.r * k, color.g * k, color.b * k);
      }
      if (side < 0) this.index.push(first, first + 1, first + 2);
      else this.index.push(first, first + 2, first + 1);
    }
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
