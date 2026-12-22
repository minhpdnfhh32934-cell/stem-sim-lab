import type { Registry } from '../../core/Registry';
import type { ItemDefinition } from '../item';
import { ARRIVAL_DISTANCE, arrivalPose } from '../../world/arrival';
import type { DoorPair } from '../../world/campus';
import type { Opening, RoomDefinition, SceneDefinition, Wall } from '../../world/definitions';
import { CALL_TEACHER } from '../interaction/behaviors';

/** Item id of the wall-mounted button that summons Mr. Quang into a lab room (owner, N11 2026-12-14). */
export const CALL_TEACHER_ITEM = 'call-teacher-button';

/**
 * Lab sub-rooms entered only through another lab room (rather than from the hub or a wing
 * gallery), so they share their parent room's call button instead of carrying a second one.
 */
export const CALL_BUTTON_EXCLUDED_ROOMS: ReadonlySet<string> = new Set([
  'phys-field-booth',
  'phys-ripple-booth',
  'biology-annex',
]);

/** Wall thickness tolerance (m) for matching facing openings between two rooms of one scene. */
const WALL_MAX = 0.5;

const OPPOSITE: Record<Wall, Wall> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Lists every lab room that hosts at least one experiment station (excluding sub-rooms in
 * `exclude`) yet has no `call-teacher` wall button placed in it (owner, N11 2026-12-14).
 * Content tests call this so newly opened topic rooms never forget a button.
 */
export function labRoomsWithoutCallButton(
  rooms: readonly RoomDefinition[],
  itemOf: (id: string) => ItemDefinition | undefined,
  exclude: ReadonlySet<string> = CALL_BUTTON_EXCLUDED_ROOMS,
): string[] {
  const missing: string[] = [];
  for (const room of rooms) {
    if (exclude.has(room.id)) continue;
    const hasExperiment = room.placements.some((p) => typeof p.params.experimentId === 'string');
    if (!hasExperiment) continue;
    const hasButton = room.placements.some((p) => {
      const item = itemOf(p.item);
      return p.item === CALL_TEACHER_ITEM || item?.interactions.includes(CALL_TEACHER) === true;
    });
    if (!hasButton) missing.push(room.id);
  }
  return missing;
}

/**
 * The entry doorway for calling Mr. Quang into a lab room (owner, N11 2026-12-14):
 * - `'door-pair'`: an inter-scene walk-through door (`chemistry-lab/door-hub`, `biology-lab/door-hub`).
 *   `outsideSceneId` is the neighbouring hub/corridor scene; `doorId` is the room's own door leaf.
 * - `'opening'`: an intra-scene sliding doorway connecting to a gallery/corridor room in the same
 *   scene (`phys-kinematics`, `phys-electricity`, `phys-dynamics`, and future Physics wing rooms).
 */
export interface RoomEntryDoor {
  readonly kind: 'door-pair' | 'opening';
  readonly doorId: string | null;
  readonly outsideSceneId: string;
  readonly outsideX: number;
  readonly outsideZ: number;
  /** Heading (rad) facing from outside into the target room (0 = −z, π/2 = −x, π = +z). */
  readonly outsideHeading: number;
  /** Standing point inside the target room's scene (just inside a door-pair, or gallery side for an opening). */
  readonly insideX: number;
  readonly insideZ: number;
}

/**
 * Resolves the main entrance door of `roomId` from the scene's doors and room openings, with no
 * hardcoded room ids so future wing rooms work automatically (owner, N11 2026-12-14).
 */
export function roomEntryDoor(
  roomId: string,
  scenes: Registry<SceneDefinition>,
  rooms: Registry<RoomDefinition>,
  doorPairs: readonly DoorPair[],
): RoomEntryDoor | null {
  const room = rooms.tryGet(roomId);
  const scene = scenes.all().find((s) => s.kind === 'world' && s.rooms.includes(roomId));
  if (!room || !scene || scene.kind !== 'world') return null;

  // 1. Inter-scene walk-through door placed directly in this room (e.g. Chemistry and Biology labs).
  for (const pair of doorPairs) {
    const inside =
      pair.a.room.id === roomId ? pair.a : pair.b.room.id === roomId ? pair.b : undefined;
    if (!inside) continue;
    const outside = inside === pair.a ? pair.b : pair.a;
    const outPose = arrivalPose(outside.room, outside.door);
    const inPose = arrivalPose(inside.room, inside.door);
    if (typeof outPose === 'string' || typeof inPose === 'string') continue;
    return {
      kind: 'door-pair',
      doorId: inside.entityId,
      outsideSceneId: outside.sceneId,
      outsideX: outPose.position[0],
      outsideZ: outPose.position[2],
      // `arrivalPose` faces away from the door into the outside room; turn around to face into the lab.
      outsideHeading: wrap(outPose.yaw + Math.PI),
      insideX: inPose.position[0],
      insideZ: inPose.position[2],
    };
  }

  // 2. Intra-scene opening connecting to another room of the same scene (e.g. the Physics Gallery).
  const sceneRooms = scene.rooms.flatMap((id) => rooms.tryGet(id) ?? []);
  const hubRooms = new Set<string>();
  for (const pair of doorPairs) {
    if (pair.a.sceneId === scene.id) hubRooms.add(pair.a.room.id);
    if (pair.b.sceneId === scene.id) hubRooms.add(pair.b.room.id);
  }
  const hops = roomDistances(sceneRooms, hubRooms);

  let best: { opening: Opening; other: RoomDefinition; dist: number } | null = null;
  for (const opening of room.openings) {
    const other = adjacentRoom(room, opening, sceneRooms);
    if (!other) continue;
    const dist = hops.get(other.id) ?? Infinity;
    if (!best || dist < best.dist) best = { opening, other, dist };
  }
  if (!best) return null;

  const { opening, other } = best;
  const { x, z, heading } = outsideOpeningPose(opening, other);
  return {
    kind: 'opening',
    doorId: null,
    outsideSceneId: scene.id,
    outsideX: x,
    outsideZ: z,
    outsideHeading: heading,
    insideX: x,
    insideZ: z,
  };
}

/** True when (x, z) lies inside `room.bounds` horizontally. */
export function inRoomBounds(room: RoomDefinition, x: number, z: number): boolean {
  const { min, max } = room.bounds;
  return x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2];
}

function wallPlane(room: RoomDefinition, wall: Wall): number {
  const { min, max } = room.bounds;
  if (wall === 'north') return min[2];
  if (wall === 'south') return max[2];
  if (wall === 'west') return min[0];
  return max[0];
}

function facingOpening(a: Opening, b: Opening): boolean {
  return (
    b.wall === OPPOSITE[a.wall] && Math.abs(a.center - b.center) < Math.min(a.width, b.width) / 2
  );
}

function adjacentRoom(
  room: RoomDefinition,
  opening: Opening,
  sceneRooms: readonly RoomDefinition[],
): RoomDefinition | undefined {
  const plane = wallPlane(room, opening.wall);
  return sceneRooms.find(
    (q) =>
      q !== room &&
      Math.abs(wallPlane(q, OPPOSITE[opening.wall]) - plane) < WALL_MAX &&
      q.openings.some((o) => facingOpening(opening, o)),
  );
}

/** Breadth-first hop count from any room in `seeds` through intra-scene openings. */
function roomDistances(
  sceneRooms: readonly RoomDefinition[],
  seeds: ReadonlySet<string>,
): Map<string, number> {
  const dist = new Map<string, number>();
  const queue: RoomDefinition[] = [];
  for (const r of sceneRooms) {
    if (!seeds.has(r.id)) continue;
    dist.set(r.id, 0);
    queue.push(r);
  }
  while (queue.length > 0) {
    const cur = queue.shift() as RoomDefinition;
    const d = (dist.get(cur.id) ?? 0) + 1;
    for (const o of cur.openings) {
      const next = adjacentRoom(cur, o, sceneRooms);
      if (!next || dist.has(next.id)) continue;
      dist.set(next.id, d);
      queue.push(next);
    }
  }
  return dist;
}

/**
 * Standing spot ARRIVAL_DISTANCE (1 m) inside the neighbouring room `other` outside `opening`,
 * facing through `opening` into the target room.
 */
function outsideOpeningPose(
  opening: Opening,
  other: RoomDefinition,
): { x: number; z: number; heading: number } {
  const d = ARRIVAL_DISTANCE;
  const { min, max } = other.bounds;
  switch (opening.wall) {
    case 'south':
      // Target room lies north (−z) of `other`; stand south of `other`'s north wall, facing −z (0).
      return { x: opening.center, z: Math.min(max[2] - 0.4, min[2] + d), heading: 0 };
    case 'north':
      // Target room lies south (+z) of `other`; stand north of `other`'s south wall, facing +z (π).
      return { x: opening.center, z: Math.max(min[2] + 0.4, max[2] - d), heading: Math.PI };
    case 'west':
      // Target room lies east (+x) of `other`; stand west of `other`'s east wall, facing +x (−π/2).
      return { x: Math.max(min[0] + 0.4, max[0] - d), z: opening.center, heading: -Math.PI / 2 };
    case 'east':
      // Target room lies west (−x) of `other`; stand east of `other`'s west wall, facing −x (+π/2).
      return { x: Math.min(max[0] - 0.4, min[0] + d), z: opening.center, heading: Math.PI / 2 };
  }
}
