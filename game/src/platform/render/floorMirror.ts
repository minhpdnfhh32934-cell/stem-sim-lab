import * as THREE from 'three';
import type { RoomDefinition } from '../../world/definitions';
import { type DressPart, wallFrames } from './dress/frame';

/**
 * The sheen of a sealed floor: looked at along it, it shows the walls it lies between — the
 * coloured one, the doors, the sky in the windows — and the lamps over it. No second picture of
 * the room is drawn: each room's walls are read once off its dressing into a small coarse map (the
 * reflection is a soft one anyway), and the floor's own shader follows the look on from the floor
 * to a wall or the ceiling. A few texels and one shader; what stands in the room is not in it, and
 * the floor under and beside a bench stays dull. Looks only.
 */

/** The map: this many texels along each wall, and up it; the four walls one over the other. */
const ALONG = 64;
const UP = 16;
const SIDES = ['north', 'south', 'west', 'east'] as const;
/** How near a wall a piece belongs to it (m). */
const NEAR_M = 0.35;
/** The most lamps seen in one floor. */
const LAMPS = 8;
/** How much of a mirror each kind of floor is, looked at along it. */
const SHINE: Record<RoomDefinition['floor'], number> = {
  vinyl: 0.62,
  stone: 0.72,
  tile: 0.6,
  concrete: 0.5,
  wood: 0.4,
};
/** A closed door between two rooms, in its opening. */
const DOOR = new THREE.Color('#aeb6be');

/** A lamp in the ceiling: its middle and half its size (m; x, z). */
export type Lamp = readonly [x: number, z: number, hx: number, hz: number];

/**
 * What hangs on a room's walls, `ALONG` × `UP` texels each: north, south, west, east from the
 * bottom of the map; colour as sRGB, alpha: how much of it is a window.
 */
export function wallMap(
  room: RoomDefinition,
  dress: readonly DressPart[],
  colorOf: (finish: DressPart['finish']) => THREE.Color,
): Uint8Array {
  const height = room.bounds.max[1] - room.bounds.min[1];
  const cells = 4 * ALONG * UP;
  /** Red, green, blue, and the area they stand for; the area of sky. */
  const sum = new Float32Array(cells * 4);
  const sky = new Float32Array(cells);
  const walls = wallFrames(room);
  const frames = SIDES.flatMap((side) => walls.filter((f) => f.wall === side));
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [ab, ac, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const tone = new THREE.Color();
  for (const { finish, geometry } of dress) {
    const p = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const index = geometry.getIndex();
    const own = colorOf(finish);
    const count = index ? index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const [i0, i1, i2] = index
        ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        : [i, i + 1, i + 2];
      a.fromBufferAttribute(p, i0);
      n.crossVectors(ab.fromBufferAttribute(p, i1).sub(a), ac.fromBufferAttribute(p, i2).sub(a));
      const area = n.length() / 2;
      if (area < 1e-5) continue;
      n.divideScalar(2 * area);
      b.fromBufferAttribute(p, i1);
      c.fromBufferAttribute(p, i2);
      const w = frames.findIndex(({ alongX, at, inward }) => {
        const [face, off] = alongX ? [n.z, a.z - at] : [n.x, a.x - at];
        return face * inward > 0.7 && off * inward > -0.05 && off * inward < NEAR_M;
      });
      const frame = frames[w];
      if (!frame) continue;
      const { alongX, span, floor } = frame;
      const along = (v: THREE.Vector3) =>
        ((alongX ? v.x : v.z) - span[0]) * (ALONG / (span[1] - span[0]));
      const up = (v: THREE.Vector3) => (v.y - floor) * (UP / height);
      const [u0, u1] = [
        Math.min(along(a), along(b), along(c)),
        Math.max(along(a), along(b), along(c)),
      ];
      const [v0, v1] = [Math.min(up(a), up(b), up(c)), Math.max(up(a), up(b), up(c))];
      // Its area spread evenly over the box round it: two halves of a panel make the panel.
      const texels = area * (ALONG / (span[1] - span[0])) * (UP / height);
      const even = texels / Math.max(1e-6, (u1 - u0) * (v1 - v0));
      if (colors) tone.fromBufferAttribute(colors, i0);
      else tone.copy(own);
      for (let v = Math.max(0, Math.floor(v0)); v < Math.min(UP, v1); v++) {
        const high = Math.min(v1, v + 1) - Math.max(v0, v);
        for (let u = Math.max(0, Math.floor(u0)); u < Math.min(ALONG, u1); u++) {
          const share = even * high * (Math.min(u1, u + 1) - Math.max(u0, u));
          const at = (w * UP + v) * ALONG + u;
          if (finish === 'outside-sky') sky[at] = (sky[at] ?? 0) + share;
          else add(sum, at, tone, share);
        }
      }
    }
  }
  const wall = new THREE.Color(room.wallColor);
  const data = new Uint8ClampedArray(cells * 4); // paint in the sky's light is over white
  for (const [w, { wall: name, span }] of frames.entries()) {
    const doors = room.openings.filter((o) => o.wall === name);
    for (let v = 0; v < UP; v++) {
      for (let u = 0; u < ALONG; u++) {
        const at = (w * UP + v) * ALONG + u;
        const place = span[0] + ((u + 0.5) / ALONG) * (span[1] - span[0]);
        const y = ((v + 0.5) / UP) * height;
        const door = doors.find((o) => Math.abs(place - o.center) < o.width / 2 && y < o.height);
        const glass = Math.min(1, sky[at] ?? 0);
        const bare = Math.max(0, 1 - glass - (sum[4 * at + 3] ?? 0));
        add(sum, at, wall, bare + 1e-6);
        const all = sum[4 * at + 3] ?? 1;
        tone.setRGB(
          (sum[4 * at] ?? 0) / all,
          (sum[4 * at + 1] ?? 0) / all,
          (sum[4 * at + 2] ?? 0) / all,
        );
        if (door) tone.copy(DOOR);
        tone.convertLinearToSRGB();
        data[4 * at] = Math.round(255 * tone.r);
        data[4 * at + 1] = Math.round(255 * tone.g);
        data[4 * at + 2] = Math.round(255 * tone.b);
        data[4 * at + 3] = door ? 0 : Math.round(255 * glass);
      }
    }
  }
  return new Uint8Array(data.buffer);
}

function add(sum: Float32Array, at: number, { r, g, b }: THREE.Color, share: number): void {
  sum[4 * at] = (sum[4 * at] ?? 0) + share * r;
  sum[4 * at + 1] = (sum[4 * at + 1] ?? 0) + share * g;
  sum[4 * at + 2] = (sum[4 * at + 2] ?? 0) + share * b;
  sum[4 * at + 3] = (sum[4 * at + 3] ?? 0) + share;
}

const PARS = /* glsl */ `
uniform sampler2D tMirrorWalls;
uniform vec4 uMirrorPlan; // x0, x1, z0, z1
uniform vec3 uMirrorRoom; // the floor, the ceiling over it, how much of a mirror
uniform vec4 uMirrorLamp[ ${LAMPS} ];
uniform int uMirrorLamps;
uniform vec3 uMirrorSky;
vec3 mirrorWall( float side, float along, float y ) {
  vec4 seen = texture2D( tMirrorWalls, vec2( along, ( side + clamp( y / uMirrorRoom.y, ${(0.5 / UP).toFixed(4)}, ${(1 - 0.5 / UP).toFixed(4)} ) ) / 4.0 ) );
  return mix( seen.rgb * 0.68, uMirrorSky, seen.a );
}
/** What the floor at p shows of the room to an eye looking along d. */
vec3 floorMirror( vec3 p, vec3 d ) {
  vec3 r = vec3( d.x, max( - d.y, 0.02 ), d.z );
  float x = ( ( r.x > 0.0 ? uMirrorPlan.y : uMirrorPlan.x ) - p.x ) / ( abs( r.x ) < 1e-4 ? 1e-4 : r.x );
  float z = ( ( r.z > 0.0 ? uMirrorPlan.w : uMirrorPlan.z ) - p.z ) / ( abs( r.z ) < 1e-4 ? 1e-4 : r.z );
  float top = uMirrorRoom.y / r.y;
  vec3 qx = p + r * x;
  vec3 qz = p + r * z;
  vec3 onX = mirrorWall( r.x > 0.0 ? 3.0 : 2.0, ( qx.z - uMirrorPlan.z ) / ( uMirrorPlan.w - uMirrorPlan.z ), qx.y - uMirrorRoom.x );
  vec3 onZ = mirrorWall( r.z > 0.0 ? 1.0 : 0.0, ( qz.x - uMirrorPlan.x ) / ( uMirrorPlan.y - uMirrorPlan.x ), qz.y - uMirrorRoom.x );
  float wide = min( x, z );
  vec3 wall = mix( onX, onZ, smoothstep( - 0.03, 0.03, ( x - z ) / ( wide + 0.5 ) ) );
  vec2 up = ( p + r * top ).xz;
  float soft = 0.04 + 0.05 * top; // the farther, the more it runs
  float lamp = 0.0;
  for ( int i = 0; i < ${LAMPS}; i ++ ) {
    if ( i >= uMirrorLamps ) break;
    vec2 off = abs( up - uMirrorLamp[ i ].xy ) - uMirrorLamp[ i ].zw;
    lamp += ( 1.0 - smoothstep( - soft, soft, off.x ) ) * ( 1.0 - smoothstep( - soft, soft, off.y ) );
  }
  vec3 ceiling = mix( vec3( 0.6 ), vec3( 1.75, 1.7, 1.6 ), min( lamp, 1.0 ) );
  return mix( wall, ceiling, smoothstep( - 0.06, 0.06, ( wide - top ) / ( top + 0.5 ) ) );
}
`;

/** Lays the sheen on a room's floor. */
export function mirrorFloor(
  material: THREE.MeshStandardMaterial,
  room: RoomDefinition,
  walls: Uint8Array,
  lamps: readonly Lamp[],
  sky: { readonly value: THREE.Color },
): void {
  const { min, max } = room.bounds;
  const texture = new THREE.DataTexture(walls, ALONG, 4 * UP);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const own = {
    tMirrorWalls: { value: texture },
    uMirrorPlan: { value: new THREE.Vector4(min[0], max[0], min[2], max[2]) },
    uMirrorRoom: { value: new THREE.Vector3(min[1], max[1] - min[1], SHINE[room.floor]) },
    uMirrorLamp: {
      value: Array.from({ length: LAMPS }, (_, i) => new THREE.Vector4(...(lamps[i] ?? []))),
    },
    uMirrorLamps: { value: Math.min(LAMPS, lamps.length) },
    uMirrorSky: sky,
  };
  // Marked by a number: a copy of the material (a room being switched off) keeps it.
  const id = ++made;
  mirrors.set(id, own);
  material.userData.floorMirror = id;
  showMirror(material, true);
  material.addEventListener('dispose', () => {
    texture.dispose();
    mirrors.delete(id);
  });
}

/**
 * The sheen laid on a floor seen or not: a program of its own, so that unseen it costs nothing. A
 * copy of the floor starts without (three.js copies no `defines`).
 */
export function showMirror(material: THREE.Material, on: boolean): void {
  const { defines = {} } = material;
  if ('FLOOR_MIRROR' in defines === on) return;
  if (on) defines.FLOOR_MIRROR = '';
  else delete defines.FLOOR_MIRROR;
  material.defines = defines;
  material.needsUpdate = true;
}

let made = 0;
const mirrors = new Map<number, Record<string, { value: unknown }>>();

/** The sheen's part of a floor's shader (roomShade.ts, which knows where its pixels lie). */
export function addFloorMirror(
  { userData, defines }: THREE.Material,
  shader: { uniforms: Record<string, { value: unknown }>; fragmentShader: string },
): void {
  const own = mirrors.get(userData.floorMirror as number);
  if (!own) return;
  Object.assign(shader.uniforms, own); // seen or not: the same uniforms (roomShade.ts)
  if (defines?.FLOOR_MIRROR === undefined) return;
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${PARS}\nvoid main() {`)
    .replace(
      '#include <opaque_fragment>',
      /* glsl */ `{
  vec3 look = normalize( vRoomAt - cameraPosition );
  float along = 1.0 - max( - look.y, 0.0 );
  float share = uMirrorRoom.z * ( 0.05 + 0.95 * along * along * along * along )
    * ( 1.0 - smoothstep( 0.25, 0.7, roomStood ) );
  #ifdef USE_AOMAP
    share *= ambientOcclusion; // its lamps are going out
  #endif
  if ( share > 0.01 ) outgoingLight = mix( outgoingLight, floorMirror( vRoomAt, look ), share );
}
#include <opaque_fragment>`,
    );
}
