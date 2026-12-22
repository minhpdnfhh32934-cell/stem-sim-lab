import * as THREE from 'three';
import type { RoomDefinition } from '../../world/definitions';
import { roomSlabs, WALL_THICKNESS } from '../../world/roomGeometry';

/**
 * The soft shade where things meet (#481 graphics): along the foot of a wall, in a corner, round a
 * cabinet on the floor. High has it from its ambient occlusion pass; Low and Medium had none, and
 * their rooms looked flat and their furniture afloat. Worked out once from the room's own walls and
 * furniture into one small map over the floor plan, then read by every lit material: a texture read
 * and two exponentials a pixel, no pass and no draw. Presentation only.
 */

/** A box standing on the floor, seen from above (m, `yaw` rad as an entity's). */
export interface Footprint {
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
  readonly yaw: number;
}

/** Metres a texel of the map. */
const TEXEL_M = 0.1;
/** How dark the shade is against a box, and how far it reaches (m; it falls by e each `reach`). */
const WALL = { dark: 0.45, reach: 0.6 };
const THING = { dark: 0.72, reach: 0.28 };
/** The map's green: a room's height (m) as 0–1 of this. */
const TALLEST_M = 16;
/** Seen from an upright this far off its face (m), a wall of its own shades it by this much. */
const OFF_M = 0.5;
const OWN = WALL.dark * Math.exp(-OFF_M / WALL.reach);

export interface ShadeMap {
  /**
   * Red: the shade on the floor; green: the room's height, 0 outside; blue: the walls' alone;
   * alpha: 0 in a darkroom (no light is thrown back there), 255 elsewhere.
   */
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** The floor plan it covers: its corner, and 1 / its size (m). */
  readonly box: readonly [number, number, number, number];
}

/** The shade of `rooms` with `things` on their floors. */
export function shadeMap(
  rooms: readonly RoomDefinition[],
  things: readonly Footprint[],
): ShadeMap | null {
  if (rooms.length === 0) return null;
  // A metre of nothing round it: what is outside every room reads no shade.
  const x0 = Math.min(...rooms.map((r) => r.bounds.min[0])) - 1;
  const z0 = Math.min(...rooms.map((r) => r.bounds.min[2])) - 1;
  const x1 = Math.max(...rooms.map((r) => r.bounds.max[0])) + 1;
  const z1 = Math.max(...rooms.map((r) => r.bounds.max[2])) + 1;
  const width = Math.ceil((x1 - x0) / TEXEL_M);
  const height = Math.ceil((z1 - z0) / TEXEL_M);
  const light = new Float32Array(width * height).fill(1);
  const walls = new Float32Array(width * height).fill(1);
  const data = new Uint8Array(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const lay = (f: Footprint, { dark, reach }: typeof WALL, on: readonly Float32Array[]) => {
    const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
    const far = 4 * reach;
    const [ex, ez] = [
      Math.abs(c) * f.hx + Math.abs(s) * f.hz + far,
      Math.abs(s) * f.hx + Math.abs(c) * f.hz + far,
    ];
    const i1 = Math.min(width, Math.ceil((f.x + ex - x0) / TEXEL_M));
    const j1 = Math.min(height, Math.ceil((f.z + ez - z0) / TEXEL_M));
    for (let j = Math.max(0, Math.floor((f.z - ez - z0) / TEXEL_M)); j < j1; j++) {
      for (let i = Math.max(0, Math.floor((f.x - ex - x0) / TEXEL_M)); i < i1; i++) {
        const dx = x0 + (i + 0.5) * TEXEL_M - f.x;
        const dz = z0 + (j + 0.5) * TEXEL_M - f.z;
        const ox = Math.max(0, Math.abs(c * dx - s * dz) - f.hx);
        const oz = Math.max(0, Math.abs(s * dx + c * dz) - f.hz);
        const d = Math.sqrt(ox * ox + oz * oz); // hypot is several times slower
        if (d > far) continue;
        const k = 1 - dark * Math.exp(-d / reach);
        for (const map of on) map[j * width + i] = (map[j * width + i] ?? 1) * k;
      }
    }
  };
  for (const room of rooms) {
    const { min, max } = room.bounds;
    for (const { part, center, halfExtents: h } of roomSlabs(room, WALL_THICKNESS / 2)) {
      if (part !== 'wall' || center[1] - h[1] > min[1] + 0.01) continue; // over an opening
      lay({ x: center[0], z: center[2], hx: h[0], hz: h[2], yaw: 0 }, WALL, [light, walls]);
    }
    const tall = Math.round((255 * (max[1] - min[1])) / TALLEST_M);
    for (let j = Math.floor((min[2] - z0) / TEXEL_M); j < (max[2] - z0) / TEXEL_M; j++) {
      for (let i = Math.floor((min[0] - x0) / TEXEL_M); i < (max[0] - x0) / TEXEL_M; i++) {
        data[(j * width + i) * 4 + 1] = tall;
      }
    }
  }
  for (const { dark, bounds } of rooms) {
    if (!dark) continue;
    // A texel into its walls too: their inner faces read between two texels.
    for (let j = Math.floor((bounds.min[2] - z0) / TEXEL_M) - 1; ; j++) {
      if (j > (bounds.max[2] - z0) / TEXEL_M + 1) break;
      for (let i = Math.floor((bounds.min[0] - x0) / TEXEL_M) - 1; ; i++) {
        if (i > (bounds.max[0] - x0) / TEXEL_M + 1) break;
        data[(j * width + i) * 4 + 3] = 0;
      }
    }
  }
  for (const thing of things) lay(thing, THING, [light]);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = Math.round(255 * (1 - (light[i] ?? 1)));
    data[i * 4 + 2] = Math.round(255 * (1 - (walls[i] ?? 1)));
  }
  return { data, width, height, box: [x0, z0, 1 / (width * TEXEL_M), 1 / (height * TEXEL_M)] };
}

const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
none.needsUpdate = true;
/** Shared by every material's program: one write reaches them all. */
const uniforms = {
  tRoomShade: { value: none },
  uRoomShadeBox: { value: new THREE.Vector4() },
  uRoomShade: { value: 0 },
  uRoomBounce: { value: 0 },
};

const shaded = new WeakSet<THREE.WebGLRenderer>();

/** `renderer` draws the rooms: the others (the character page's) keep their materials plain. */
export function shadeRoomsOf(renderer: THREE.WebGLRenderer): void {
  shaded.add(renderer);
}

/** The map drawn from now on (null: none). */
export function setRoomShade(map: ShadeMap | null): void {
  uniforms.tRoomShade.value.dispose();
  uniforms.tRoomShade.value = none;
  if (!map) return;
  const texture = new THREE.DataTexture(map.data, map.width, map.height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  uniforms.tRoomShade.value = texture;
  uniforms.uRoomShadeBox.value.fromArray(map.box);
}

/** `draw`s something that stands in no room (the inspect window's piece) as it is. */
export function withoutRoomShade(draw: () => void): void {
  const { uRoomShade, uRoomBounce } = uniforms;
  const [shade, bounce] = [uRoomShade.value, uRoomBounce.value];
  setRoomShadeStrength(0, 0);
  try {
    draw();
  } finally {
    setRoomShadeStrength(shade, bounce);
  }
}

/** How strong the shade is, and the light thrown back high on the walls (0: none of it). */
export function setRoomShadeStrength(shade: number, bounce: number): void {
  uniforms.uRoomShade.value = shade;
  uniforms.uRoomBounce.value = bounce;
}

/**
 * Every lit material without a shader of its own takes the shade. On the prototype: the materials
 * are made in a hundred places (props, apparatus, the palette, their instanced and batched twins),
 * and an own `onBeforeCompile` would keep a look out of the static batches (finishes.ts `pair`).
 */
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function roomShade(shader, renderer) {
  if (!shaded.has(renderer)) return;
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'varying vec3 vRoomAt;\nvoid main() {')
    .replace(
      '#include <project_vertex>',
      /* glsl */ `#include <project_vertex>
{
  vec4 roomAt = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    roomAt = batchingMatrix * roomAt;
  #endif
  #ifdef USE_INSTANCING
    roomAt = instanceMatrix * roomAt;
  #endif
  vRoomAt = ( modelMatrix * roomAt ).xyz;
}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      'void main() {',
      /* glsl */ `varying vec3 vRoomAt;
uniform sampler2D tRoomShade;
uniform vec4 uRoomShadeBox;
uniform float uRoomShade;
uniform float uRoomBounce;
void main() {`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `#include <normal_fragment_maps>
float roomBounce = 0.0;
{
  vec3 roomN = inverseTransformDirection( normal, viewMatrix );
  float upright = 1.0 - abs( roomN.y );
  vec2 roomUv = ( vRoomAt.xz + roomN.xz * ${OFF_M.toFixed(2)} - uRoomShadeBox.xy ) * uRoomShadeBox.zw;
  vec3 room = texture2D( tRoomShade, roomUv ).rgb;
  float lit = texture2D( tRoomShade, ( vRoomAt.xz - uRoomShadeBox.xy ) * uRoomShadeBox.zw ).a; // here, not off the wall
  float under = room.g * ${TALLEST_M.toFixed(1)} - vRoomAt.y; // below the ceiling
  float foot = max( vRoomAt.y, 0.0 );
  float shade = max( roomN.y, 0.0 ) * room.r * ( 1.0 - smoothstep( 0.03, 0.1, foot ) ) // on the floor
    + max( - roomN.y, 0.0 ) * room.b * ( 1.0 - smoothstep( 0.05, 0.3, under ) ) // the ceiling
    + upright * ( 0.38 * exp( - foot / 0.35 ) + 0.34 * exp( - max( under, 0.0 ) / 0.8 )
      + max( room.b - ${OWN.toFixed(3)}, 0.0 ) );
  float inside = step( 0.001, room.g ) * step( - 0.2, vRoomAt.y );
  diffuseColor.rgb *= 1.0 - uRoomShade * min( shade, 0.8 ) * inside;
  // What the lamps throw on the floor and the ceiling comes back on the upper walls.
  roomBounce = uRoomBounce * inside * lit * mix( 0.4, 1.0, smoothstep( 0.1, 0.8, vRoomAt.y / max( room.g * ${TALLEST_M.toFixed(1)}, 1.0 ) ) );
}`,
    )
    .replace(
      '#include <lights_fragment_maps>',
      '#include <lights_fragment_maps>\nirradiance += roomBounce * vec3( 0.97, 0.98, 1.0 );',
    );
};
