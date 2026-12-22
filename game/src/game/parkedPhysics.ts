// Test helper (imported only by *.test.ts files): the Physics hall as it was before Phase N11
// (docs/phase-n11-physics-wing.md), rebuilt from the parked file, which the game never imports.
// The 28 parked experiments (planned until their topic's room opens) keep their station, guide and
// model tests on it, and so do the tests of the station rules, which did not change with the move.
import { bundledContent } from '../content';
import parked from '../content/lab-placements.parked.json';
import type { RawContent } from './content';

/** The Physics scene's rooms before Phase N11: the O-hall, its tall-rig corner and the darkroom. */
export const HALL_ROOMS: readonly string[] = parked.sceneRooms;
/** The Physics scene's rooms since Phase N11: the gallery and its open topic rooms. */
export const WING_ROOMS: readonly string[] = [
  'physics-lab',
  'phys-kinematics',
  'phys-electricity',
  'phys-field-booth',
  'phys-dynamics',
  'phys-energy',
  'phys-optics',
  'phys-matter',
  'phys-waves',
  'phys-ripple-booth',
  'phys-magnetism',
];

interface Mutable {
  items: { id: string; visual: Record<string, unknown> }[];
  rooms: { id: string; placements: unknown[] }[];
  scenes: { id: string; rooms?: string[] }[];
  laboratories: { id: string; rooms: string[] }[];
  topics: { status?: string; room?: string }[];
}

/**
 * `base` (the bundled content by default) with the Physics scene as the hall it was before Phase
 * N11: its three rooms with every placement they had (the O-desk and its benches, the cabinets,
 * racks and deep shelves with their stock, all 37 stations), in place of the wing's rooms. The
 * wide bench is drawn under the O-desk again (`joined`), as it was, and every topic is open again,
 * in no room of its own (the hall's one screen lists them all). A fresh copy each call.
 */
export function oldPhysicsHall(base: RawContent = bundledContent): RawContent {
  const content = structuredClone(base);
  const raw = content as unknown as Mutable;
  const hall = parked.rooms.map((room) => ({
    ...structuredClone(room),
    placements: [
      ...structuredClone(room.placements),
      ...structuredClone(parked.placements.find((a) => a.room === room.id)?.placements ?? []),
    ],
  }));
  const at = raw.rooms.findIndex((r) => r.id === 'physics-lab');
  raw.rooms = raw.rooms.filter((r) => !WING_ROOMS.includes(r.id));
  raw.rooms.splice(Math.max(0, at), 0, ...(hall as unknown as Mutable['rooms']));
  for (const scene of raw.scenes) if (scene.id === 'physics-lab') scene.rooms = [...HALL_ROOMS];
  for (const lab of raw.laboratories) if (lab.id === 'physics') lab.rooms = [...HALL_ROOMS];
  for (const topic of raw.topics) {
    delete topic.status;
    delete topic.room;
  }
  const bench = raw.items.find((i) => i.id === 'lab-bench-wide');
  if (bench) {
    const visual: Record<string, unknown> = { ...bench.visual, joined: true };
    delete visual.prop;
    delete visual.material;
    bench.visual = visual;
  }
  return content;
}
