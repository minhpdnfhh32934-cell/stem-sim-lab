// Phase N11, phase 2b (2026-12-15): the Optics room opens (docs/phase-n11-physics-wing.md). Four
// stations parked since the wing was rebuilt (refraction, reflection, converging lens and Young's
// double slit from the old hall's `waves-optics` darkroom) stand in `phys-optics` now, each
// apparatus at work on its own matte-black optics bench and its parts on its own shelf beside it,
// under the same placement ids. A v20 save kept their states under `waves-optics/*` (phaseN11.ts
// left parked stations untouched): here they follow to `phys-optics`. Their saved old-hall poses
// are dropped so pieces go back to their shelves and apparatus to their benches. A migration is a
// snapshot of the change it crosses: the rooms and ids are named as they were.

/** The Optics room's id. */
const ROOM = 'phys-optics';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v21). */
const OUT = 'stock.out';

/** One station's move into Optics: its old room, its frame now (x, z, turn) and its placements. */
export interface OpticsMove {
  readonly from: 'waves-optics';
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (apparatus, bench, board and pieces), their ids kept. */
  readonly ids: readonly string[];
}

/** The four Optics stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_OPTICS: Readonly<Record<string, OpticsMove>> = {
  refraction: {
    from: 'waves-optics',
    now: [42.2, -6.6, 0],
    ids: [
      'refraction-bench',
      'refraction',
      'refraction-disc',
      'refraction-ray-box',
      'refraction-block-water',
      'refraction-block-acrylic',
      'refraction-block-crown',
      'refraction-block-flint',
      'refraction-instructions',
    ],
  },
  mirror: {
    from: 'waves-optics',
    now: [47.2, -6.6, 0],
    ids: [
      'mirror-bench',
      'mirror',
      'mirror-disc',
      'mirror-mirror',
      'mirror-ray-box',
      'mirror-instructions',
    ],
  },
  lens: {
    from: 'waves-optics',
    now: [43.4, 6.6, Math.PI],
    ids: [
      'lens-bench',
      'lens',
      'lens-object',
      'lens-lens-f10',
      'lens-lens-f15',
      'lens-lens-f20',
      'lens-screen',
      'lens-instructions',
    ],
  },
  young: {
    from: 'waves-optics',
    now: [48, 6.6, Math.PI],
    ids: [
      'young-bench',
      'young',
      'young-laser-red',
      'young-laser-green',
      'young-slits-02',
      'young-slits-03',
      'young-slits-05',
      'young-screen',
      'young-ruler',
      'young-sensor',
      'young-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_OPTICS).flatMap(({ from, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${ROOM}/${id}`] as const),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_OPTICS).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_OPTICS_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_OPTICS).map(([id, { from }]) => [`${from}/${id}`, `${ROOM}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Optics). */
export const renamedOptics = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /waves-optics\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v20 → v21: the four Optics stations' states, containers and carried pieces under their new ids. */
export function migrateOptics(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedOptics(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedOptics(id),
        Object.fromEntries(own.map(([key, v]) => [key, typeof v === 'string' ? renameIn(v) : v])),
      ];
    }),
  );
  // The old hall's places are gone: a moved entity's saved pose is dropped (home).
  const objects = Object.fromEntries(
    Object.entries(isRecord(world.objects) ? world.objects : {}).filter(([id]) => !RENAMED.has(id)),
  );
  const inventory = isRecord(player.inventory) ? player.inventory : null;
  const stacks = inventory && Array.isArray(inventory.stacks) ? inventory.stacks : null;
  return {
    ...data,
    player:
      inventory && stacks
        ? {
            ...player,
            inventory: {
              ...inventory,
              stacks: stacks.map((stack: unknown) =>
                isRecord(stack) && Array.isArray(stack.placements)
                  ? {
                      ...stack,
                      placements: stack.placements.map((id: unknown) =>
                        typeof id === 'string' ? renamedOptics(id) : id,
                      ),
                    }
                  : stack,
              ),
            },
          }
        : player,
    world: {
      ...world,
      entityStates: states,
      containers: Object.fromEntries(
        Object.entries(isRecord(world.containers) ? world.containers : {}).map(([id, v]) => [
          renamedOptics(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
