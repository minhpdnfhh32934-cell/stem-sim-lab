import * as THREE from 'three';
import type { RoomDefinition } from '../../world/definitions';
import { daylight, sunDirection, twilight } from '../../world/clock';

/**
 * The sun through the rooms' windows: a bright patch on the floor, on a bench, on whoever stands
 * there, that wanders with the time of day and is gone by night. Worked out in the room-shade
 * shader (roomShade.ts) from where each window is: the way from a surface to the sun either goes
 * through a pane or it does not. No light, no draw, no shadow map; what stands in the way inside
 * the room is not asked, but the floor under a cabinet or a bench keeps its shade. Looks only.
 */

/** The most windows the sun is followed through at once (a matrix's columns): the player's first. */
export const SUN_PANES = 4;
/** About how far apart the bars before one sheet of glass stand (m), and how wide their shadow is. */
const BAY_M = 2.4;
const BAR_M = 0.05;
/** Panes of one wall this near each other (m) are one window: a pilaster stands between them. */
const JOIN_M = 1.3;
/** The sun's light on a surface that faces it, by day and low at dawn and dusk. */
const DAY = new THREE.Color('#fff0d2').multiplyScalar(3.6);
const DUSK = new THREE.Color('#ffab66').multiplyScalar(3.2);
/** It fades in over this much of its height (the sine of its angle over the horizon). */
const LOW = 0.12;

/** A window's glass: its rectangle on a wall, and the room behind it. */
export interface SunPane {
  readonly roomId: string;
  /** Along the wall and up from y = 0 (m): a0, a1, y0, y1. */
  readonly rect: THREE.Vector4;
  /** Where the wall stands across it (m); 1: it runs along x, 0: along z; how far its bars stand apart. */
  readonly wall: THREE.Vector3;
  /** The way out through it: +1 towards larger coordinates. */
  readonly out: 1 | -1;
  /** The room's floor plan: x0, x1, z0, z1. */
  readonly room: THREE.Vector4;
}

/** The windows in a room's dressing: `glass`, the geometry of its finish `outside-sky`. */
export function panesOf(room: RoomDefinition, glass: THREE.BufferGeometry): SunPane[] {
  const { min, max } = room.bounds;
  const p = glass.getAttribute('position');
  const index = glass.getIndex();
  const count = index ? index.count : p.count;
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const found: (SunPane & { readonly bays: Map<string, number> })[] = [];
  const sides = [
    { alongX: true, at: min[2], out: -1 },
    { alongX: true, at: max[2], out: 1 },
    { alongX: false, at: min[0], out: -1 },
    { alongX: false, at: max[0], out: 1 },
  ] as const;
  for (let i = 0; i < count; i += 3) {
    box.makeEmpty();
    for (let k = i; k < i + 3; k++) {
      box.expandByPoint(point.fromBufferAttribute(p, index ? index.getX(k) : k));
    }
    // A pane's own face, not the edge of its glass: flat on a wall.
    const side = sides.find(({ alongX, at }) =>
      alongX
        ? box.max.z - box.min.z < 0.002 && Math.abs(box.min.z - at) < 0.05
        : box.max.x - box.min.x < 0.002 && Math.abs(box.min.x - at) < 0.05,
    );
    if (!side || box.max.y - box.min.y < 0.1) continue;
    const { alongX, at, out } = side;
    const [a0, a1] = alongX ? [box.min.x, box.max.x] : [box.min.z, box.max.z];
    // Glass cut to its panes is one bay each; a long sheet has bars drawn before it.
    const [start, bays] = [a0.toFixed(2), Math.max(1, Math.round((a1 - a0) / BAY_M))];
    const same = found.find(
      ({ rect: r, wall, out: o }) =>
        wall.y === (alongX ? 1 : 0) &&
        o === out &&
        Math.abs(r.z - box.min.y) < 0.05 &&
        Math.abs(r.w - box.max.y) < 0.05 &&
        a0 < r.y + JOIN_M &&
        a1 > r.x - JOIN_M,
    );
    if (same) {
      same.rect.x = Math.min(same.rect.x, a0);
      same.rect.y = Math.max(same.rect.y, a1);
      same.bays.set(start, bays);
      continue;
    }
    found.push({
      roomId: room.id,
      rect: new THREE.Vector4(a0, a1, box.min.y, box.max.y),
      wall: new THREE.Vector3(at, alongX ? 1 : 0, 0),
      out,
      room: planOf(room),
      bays: new Map([[start, bays]]),
    });
  }
  for (const { rect, wall, bays } of found) {
    wall.z = (rect.y - rect.x) / [...bays.values()].reduce((sum, n) => sum + n, 0);
  }
  return found;
}

/**
 * Shared by every material's program (roomShade.ts). A window a column, in matrices: three.js sends
 * those again only when they change, an array of vectors at every material of every frame.
 */
export const sunUniforms = {
  uSunPanes: { value: 0 },
  uSunAt: { value: new THREE.Vector3(0, 1, 0) },
  uSunLight: { value: new THREE.Color(0, 0, 0) },
  uSunRect: { value: new THREE.Matrix4() },
  uSunWall: { value: new THREE.Matrix4() },
  uSunRoom: { value: new THREE.Matrix4() },
  /** The round roof light: its middle and its radius (0: none). */
  uSunRoof: { value: new THREE.Vector4() },
  uSunHall: { value: new THREE.Vector4() },
};

export const SUN_PARS = /* glsl */ `
uniform int uSunPanes;
uniform vec3 uSunAt;
uniform vec3 uSunLight;
uniform mat4 uSunRect;
uniform mat4 uSunWall;
uniform mat4 uSunRoom;
uniform vec4 uSunRoof;
uniform vec4 uSunHall;
float inPlan( vec2 p, vec4 plan ) {
  vec4 d = step( vec4( plan.x, - plan.y, plan.z, - plan.w ) - 0.06, vec4( p.x, - p.x, p.y, - p.y ) );
  return d.x * d.y * d.z * d.w;
}
/** How much of the sun reaches p (m, the world's axes) through the windows. */
float roomSun( vec3 p ) {
  float light = 0.0;
  if ( uSunRoof.w > 0.0 ) {
    float go = ( uSunRoof.y - p.y ) / uSunAt.y;
    float soft = 0.012 + 0.006 * abs( go );
    light = inPlan( p.xz, uSunHall ) * step( 0.0, go ) * smoothstep( - soft, soft, uSunRoof.w - distance( p.xz + uSunAt.xz * go, uSunRoof.xz ) );
  }
  for ( int i = 0; i < ${SUN_PANES}; i ++ ) {
    if ( i >= uSunPanes ) break;
    vec4 pane = uSunRect[ i ];
    vec3 wall = uSunWall[ i ].xyz;
    vec2 to = mix( vec2( p.x, uSunAt.x ), vec2( p.z, uSunAt.z ), wall.y );
    float go = ( wall.x - to.x ) / to.y; // along the way to the sun, to the window's wall (m)
    vec3 q = p + uSunAt * go;
    float a = mix( q.z, q.x, wall.y );
    float soft = 0.012 + 0.006 * abs( go ); // the sun is no point
    vec4 in4 = smoothstep( - soft, soft, vec4( a - pane.x, pane.y - a, q.y - pane.z, pane.w - q.y ) );
    float bar = abs( fract( ( a - pane.x ) / wall.z + 0.5 ) - 0.5 ) * wall.z;
    light = max( light, step( 0.0, go ) * in4.x * in4.y * in4.z * in4.w * inPlan( p.xz, uSunRoom[ i ] )
      * smoothstep( ${(BAR_M / 2).toFixed(3)} - soft, ${(BAR_M / 2).toFixed(3)} + soft, bar ) );
  }
  return light;
}
`;

/** A round roof light: its middle and radius, and its room's floor plan. */
export interface SunRoof {
  readonly at: THREE.Vector4;
  readonly room: THREE.Vector4;
}

const planOf = ({ bounds: { min, max } }: RoomDefinition) =>
  new THREE.Vector4(min[0], max[0], min[2], max[2]);

/** The round roof light in a room's dressing, or null. */
export function roofOf(room: RoomDefinition, glass: THREE.BufferGeometry): SunRoof | null {
  glass.computeBoundingBox();
  const box = glass.boundingBox;
  if (!box || box.max.y - box.min.y > 0.002) return null;
  const { x, y, z } = box.getCenter(new THREE.Vector3());
  return { at: new THREE.Vector4(x, y, z, (box.max.x - box.min.x) / 2), room: planOf(room) };
}

/** Follows the sun round the rooms' windows. */
export class Sunlight {
  private panes: readonly SunPane[] = [];
  private roof: SunRoof | null = null;
  private readonly at: [number, number, number] = [0, 1, 0];

  /** The windows of the rooms there are, the player's room first. */
  look(panes: readonly SunPane[], roof: SunRoof | null, roomId: string | null): void {
    this.roof = roof;
    this.panes = [...panes].sort(
      (a, b) => Number(b.roomId === roomId) - Number(a.roomId === roomId),
    );
  }

  /** The hour outside; `on`: the preset draws the sun, Low does not (nothing is allocated). */
  update(clockS: number, on: boolean): void {
    const { uSunPanes, uSunAt, uSunLight, uSunRect, uSunWall, uSunRoom, uSunRoof, uSunHall } =
      sunUniforms;
    sunDirection(clockS, this.at);
    const [x, y, z] = this.at;
    uSunAt.value.set(x, y, z);
    const up = on ? THREE.MathUtils.smoothstep(y, 0, LOW) * daylight(clockS) : 0;
    let n = 0;
    if (up > 0) {
      uSunLight.value.lerpColors(DAY, DUSK, twilight(clockS)).multiplyScalar(up);
      for (const { rect, wall, out, room } of this.panes) {
        if (n === SUN_PANES) break;
        if (out * (wall.y ? z : x) < 0.03) continue; // it does not shine on this wall
        rect.toArray(uSunRect.value.elements, 4 * n);
        wall.toArray(uSunWall.value.elements, 4 * n);
        room.toArray(uSunRoom.value.elements, 4 * n);
        n += 1;
      }
    }
    uSunPanes.value = n;
    uSunRoof.value.w = 0;
    if (up > 0 && this.roof) {
      uSunRoof.value.copy(this.roof.at);
      uSunHall.value.copy(this.roof.room);
    }
  }
}
