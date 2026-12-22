// Phase N11, phase 2b (2026-12-15): the Energy & Momentum room opens (docs/phase-n11-physics-wing.md).
// Two stations parked since the wing was rebuilt (the energy track and the collision air track, both
// from the old hall's main floor) stand in `phys-energy` now, each apparatus at work on its own bench
// and its parts on its own shelf beside it, under the same placement ids. A v19 save kept their
// states under the old hall's ids (phaseN11.ts left the parked stations as they were): here they
// follow to the new room. Their saved places (the old hall's floor) are dropped: a piece goes back to
// its shelf, an apparatus to its bench. A migration is a snapshot of the change it crosses: the rooms
// and ids are named as they were.

/** The Energy & Momentum room's id. */
const ROOM = 'phys-energy';
/** The old hall's id, where both stations stood. */
const FROM = 'physics-lab';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v20). */
const OUT = 'stock.out';

/** One station's move into Energy & Momentum: its frame now (x, z, turn) and its placements. */
export interface EnergyMove {
  readonly from: typeof FROM;
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (apparatus, bench, board and pieces), their ids kept. */
  readonly ids: readonly string[];
}

/** The two stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_ENERGY: Readonly<Record<string, EnergyMove>> = {
  energy: {
    from: FROM,
    now: [20.25, -13.716667, 0],
    ids: [
      'energy-bench',
      'energy',
      'energy-cart',
      'energy-bar-1',
      'energy-bar-2',
      'energy-bar-3',
      'energy-sail-10',
      'energy-sail-15',
      'energy-sail-20',
      'energy-gate-a',
      'energy-gate-b',
      'energy-timer',
      'energy-motion-sensor',
      'energy-instructions',
    ],
  },
  collision: {
    from: FROM,
    now: [23.75, -13.716667, 0],
    ids: [
      'collision-bench',
      'collision',
      'collision-glider-a',
      'collision-glider-b',
      'collision-launcher',
      'collision-foot',
      'collision-glider-mass-1',
      'collision-glider-mass-2',
      'collision-glider-mass-3',
      'collision-bumper-elastic',
      'collision-bumper-spring',
      'collision-bumper-pad',
      'collision-bumper-velcro',
      'collision-gate-1',
      'collision-gate-2',
      'collision-timer',
      'collision-motion-sensor',
      'collision-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_ENERGY).flatMap(({ from, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${ROOM}/${id}`] as const),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_ENERGY).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_ENERGY_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_ENERGY).map(([id, { from }]) => [`${from}/${id}`, `${ROOM}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Energy & Momentum). */
export const renamedEnergy = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /physics-lab\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v19 → v20: the two Energy & Momentum stations' states, containers and carried pieces renamed. */
export function migrateEnergy(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedEnergy(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedEnergy(id),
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
                        typeof id === 'string' ? renamedEnergy(id) : id,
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
          renamedEnergy(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
