import type { RoomDefinition } from './definitions';
import { WALL_THICKNESS, leadsInto } from './roomGeometry';

/**
 * Which rooms are drawn (Phú, 2026-11-06: rooms the player cannot see are neither loaded nor run,
 * and come back before they can be seen, without a hitch). A room is seen only through a passage
 * from a room that is seen: a doorless opening always shows it, a closed door never does. So the
 * player's room is awake, and so is every room reached from it through doorless openings, open
 * doors, or doors the player is within `wakeM` of — early enough for it to be ready before the
 * door opens (`near`, 2.2 m for the Physics wing's sliding doors). A room stays awake until the
 * player is `sleepM` from that door (the gap keeps it from flickering at the edge). Pure: the
 * renderer asks it a few times a second and draws what it says.
 */
export const DORMANCY = { wakeM: 7, sleepM: 9 } as const;

/** Default door proximity trigger (m) when a passage's leaves do not specify `near` (starship/greenhouse slider `near`). */
export const DEFAULT_DOOR_NEAR_M = 2.2;
/** Margin (m) past a door's `near` within which the room behind it becomes visible before a leaf moves (2026-12-13). */
export const VISIBLE_NEAR_MARGIN_M = 0.5;

/** A doorway between two rooms: its middle on the floor, and the door leaves that close it. */
export interface Passage {
  readonly rooms: readonly [string, string];
  readonly x: number;
  readonly z: number;
  /** Entity ids of the leaves that close it (none: a doorless opening, always open). */
  readonly closers: readonly string[];
  /** Distance (m) at which the door's leaves start to open (slider `near`; default DEFAULT_DOOR_NEAR_M). */
  readonly near?: number | undefined;
}

/** A door leaf where it stands (its placement). */
export interface Closer {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Distance (m) at which this leaf starts to open (slider `near`), if any. */
  readonly near?: number | undefined;
}

/** In no room, a doorway this near (m) is the one the player stands in. */
const DOORWAY_M = 1.5;

/** How far past a doorway's edges (m) a closed leaf may stand and still close it. */
const LEAF_REACH_M = 0.6;

/**
 * Every doorway between two of `rooms` (both rooms leave the same gap in their shared wall,
 * `leadsInto`), with the leaves standing in it.
 */
export function passagesBetween(
  rooms: readonly RoomDefinition[],
  closers: readonly Closer[],
): Passage[] {
  const passages: Passage[] = [];
  rooms.forEach((room, i) => {
    for (const opening of room.openings) {
      for (const other of rooms.slice(i + 1)) {
        if (!leadsInto(room, opening, other)) continue;
        const { min, max } = room.bounds;
        // The middle of the shared wall, half a wall thick outside `room`.
        const half = WALL_THICKNESS / 2;
        const [x, z] =
          opening.wall === 'west'
            ? [min[0] - half, opening.center]
            : opening.wall === 'east'
              ? [max[0] + half, opening.center]
              : opening.wall === 'north'
                ? [opening.center, min[2] - half]
                : [opening.center, max[2] + half];
        const alongX = opening.wall === 'north' || opening.wall === 'south';
        const leaves = closers.filter((c) => {
          const along = alongX ? c.x - x : c.z - z;
          const across = alongX ? c.z - z : c.x - x;
          return (
            Math.abs(along) <= opening.width / 2 + LEAF_REACH_M &&
            Math.abs(across) <= WALL_THICKNESS / 2 + LEAF_REACH_M
          );
        });
        const nears = leaves.map((c) => c.near).filter((n): n is number => n !== undefined);
        const near = nears.length > 0 ? Math.max(...nears) : undefined;
        passages.push({
          rooms: [room.id, other.id],
          x,
          z,
          closers: leaves.map((c) => c.id),
          ...(near !== undefined ? { near } : {}),
        });
      }
    }
  });
  return passages;
}

/**
 * The rooms to draw: the player's, and those reached from it through passages that let the
 * player see (or soon see) through them. `opening` is how far a leaf is open (0 shut);
 * `previous` the rooms awake before (they stay so out to `sleepM`). With no room under the
 * player (in a doorway's wall), the rooms of the doorways at hand and those awake before; every
 * room only when there are neither (placed in a wall by a load).
 */
export function awakeRooms(
  rooms: readonly string[],
  passages: readonly Passage[],
  player: { readonly x: number; readonly z: number; readonly room: string | null },
  opening: (closerId: string) => number,
  previous: ReadonlySet<string>,
  limits: { readonly wakeM: number; readonly sleepM: number } = DORMANCY,
): Set<string> {
  let start: string[];
  if (player.room !== null && rooms.includes(player.room)) start = [player.room];
  else {
    // In a doorway's wall: the rooms on both sides of the doorways at hand, and those awake
    // before (waking every room there woke rooms far off, and put them back to sleep a step later).
    const near = passages.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) <= DOORWAY_M);
    if (near.length === 0 && previous.size === 0) return new Set(rooms);
    start = [...new Set([...near.flatMap((p) => p.rooms), ...previous])].filter((id) =>
      rooms.includes(id),
    );
    if (start.length === 0) return new Set(rooms);
  }
  const awake = new Set(start);
  const queue = [...start];
  for (let room = queue.shift(); room !== undefined; room = queue.shift()) {
    for (const p of passages) {
      const [a, b] = p.rooms;
      const far = a === room ? b : b === room ? a : null;
      if (far === null || awake.has(far) || !rooms.includes(far)) continue;
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      const through =
        p.closers.length === 0 ||
        p.closers.some((id) => opening(id) > 0) ||
        d <= limits.wakeM ||
        (previous.has(far) && d <= limits.sleepM);
      if (!through) continue;
      awake.add(far);
      queue.push(far);
    }
  }
  return awake;
}

/**
 * The rooms the player can actually see (door-gated visibility, 2026-12-13): the player's room,
 * any room reached through a doorless passage, and any room behind a door whose leaves are open
 * more than 0 or whose doorway the player is within `near + marginM` of (default 2.2 + 0.5 = 2.7 m),
 * transitively through rooms that are themselves visible, intersected with `awake`. Rooms awake
 * but not visible stay warmed on the GPU while staying off the drawn and shadow layers.
 */
export function visibleRooms(
  awake: ReadonlySet<string>,
  passages: readonly Passage[],
  player: { readonly x: number; readonly z: number; readonly room: string | null },
  opening: (closerId: string) => number,
  marginM: number = VISIBLE_NEAR_MARGIN_M,
): Set<string> {
  let start: string[];
  if (player.room !== null && awake.has(player.room)) {
    start = [player.room];
  } else {
    // In a doorway's wall (between rooms): both sides of any doorway at hand that are awake.
    const near = passages.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) <= DOORWAY_M);
    if (near.length === 0) return new Set(awake);
    start = [...new Set(near.flatMap((p) => p.rooms))].filter((id) => awake.has(id));
    if (start.length === 0) return new Set(awake);
  }
  const visible = new Set(start);
  const queue = [...start];
  for (let room = queue.shift(); room !== undefined; room = queue.shift()) {
    for (const p of passages) {
      const [a, b] = p.rooms;
      const far = a === room ? b : b === room ? a : null;
      if (far === null || visible.has(far) || !awake.has(far)) continue;
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      const threshold = (p.near ?? DEFAULT_DOOR_NEAR_M) + marginM;
      const through =
        p.closers.length === 0 || p.closers.some((id) => opening(id) > 0) || d <= threshold;
      if (!through) continue;
      visible.add(far);
      queue.push(far);
    }
  }
  return visible;
}

/** How far (m) a piece must reach into a room's floor to stand in it (sharedWall). */
const WALL_REACH_M = 0.01;

/** A piece's floor footprint: its middle and half extents along x and z. */
export interface Footprint {
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
}

/**
 * The floor footprint of a box of `size` (w, h, d) at `position`, turned by `rotation` (a
 * quaternion; its turn about the vertical alone counts).
 */
export function footprintOf(
  position: readonly [number, number, number],
  rotation: readonly [number, number, number, number],
  size: readonly [number, number, number],
): Footprint {
  const [qx, qy, qz, qw] = rotation;
  const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qx * qx));
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  const [w, , d] = size;
  return {
    x: position[0],
    z: position[2],
    hx: (c * w + s * d) / 2,
    hz: (s * w + c * d) / 2,
  };
}

/**
 * The two rooms whose shared wall a piece stands in (N11 Tier 2, 2026-12-13): its footprint
 * reaches into the floor of both, as a doorway's frame does, seen from either side. Null for a
 * piece in one room (or none). Where a footprint reaches into more than two (a corner), the first
 * two of `rooms`. Pure.
 */
export function sharedWall(
  footprint: Footprint,
  rooms: readonly Pick<RoomDefinition, 'id' | 'bounds'>[],
): readonly [string, string] | null {
  const { x, z, hx, hz } = footprint;
  let first: string | null = null;
  for (const room of rooms) {
    const { min, max } = room.bounds;
    const dx = Math.min(x + hx, max[0]) - Math.max(x - hx, min[0]);
    const dz = Math.min(z + hz, max[2]) - Math.max(z - hz, min[2]);
    if (dx <= WALL_REACH_M || dz <= WALL_REACH_M) continue;
    if (first === null) first = room.id;
    else return [first, room.id];
  }
  return null;
}

/**
 * Whether a piece in the wall between two rooms is drawn (N11 Tier 2, 2026-12-13): while either
 * room is. A door's frame belongs to the placements of one room only; drawn with that room alone,
 * its inner trim vanished from inside the other room once its door shut.
 */
export function wallShown(
  rooms: readonly [string, string],
  visible: (roomId: string) => boolean,
): boolean {
  return visible(rooms[0]) || visible(rooms[1]);
}
