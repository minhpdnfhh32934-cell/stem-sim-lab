// Phase N11, phase 2b (2026-12-15): the Fluids, Heat & Gases room opens
// (docs/phase-n11-physics-wing.md). Six stations parked since the wing was rebuilt (buoyancy,
// liquid pressure, specific heat, latent heat and Boyle's law from the old hall's main floor;
// Charles's law from its dark optics booth) stand in `phys-matter` now, each apparatus at work on
// its own wide bench and its parts on its own shelf beside it, under the same placement ids. A v21
// save kept their states under the old hall's ids (phaseN11.ts left the parked stations as they
// were): here they follow to the new room. Their saved places (the old hall's floor) are dropped:
// a piece goes back to its shelf, an apparatus to its bench. A migration is a snapshot of the
// change it crosses: the rooms and ids are named as they were.

/** The Fluids, Heat & Gases room's id. */
const ROOM = 'phys-matter';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v22). */
const OUT = 'stock.out';

/** One station's move into Matter: its old room, its frame now (x, z, turn) and its placements. */
export interface MatterMove {
  readonly from: 'physics-lab' | 'waves-optics';
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (apparatus, bench, board and pieces), their ids kept. */
  readonly ids: readonly string[];
}

/** The six stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_MATTER: Readonly<Record<string, MatterMove>> = {
  buoyancy: {
    from: 'physics-lab',
    now: [27.283333, -9.2, Math.PI / 2],
    ids: [
      'buoyancy-bench',
      'buoyancy',
      'buoyancy-force-sensor',
      'buoyancy-logger',
      'buoyancy-cube-pp-20',
      'buoyancy-cube-pp-30',
      'buoyancy-cube-pp-40',
      'buoyancy-cube-nylon-20',
      'buoyancy-cube-nylon-30',
      'buoyancy-cube-nylon-40',
      'buoyancy-cube-al-20',
      'buoyancy-cube-al-30',
      'buoyancy-cube-al-40',
      'buoyancy-cube-cu-20',
      'buoyancy-cube-cu-30',
      'buoyancy-cube-cu-40',
      'buoyancy-bottle-ethanol',
      'buoyancy-bottle-water',
      'buoyancy-bottle-sea-water',
      'buoyancy-bottle-salt-water',
      'buoyancy-instructions',
    ],
  },
  pressure: {
    from: 'physics-lab',
    now: [27.283333, -12.8, Math.PI / 2],
    ids: [
      'pressure-bench',
      'pressure',
      'pressure-manometer',
      'pressure-probe',
      'pressure-bottle-water',
      'pressure-bottle-salt-water',
      'pressure-bottle-ethanol',
      'pressure-instructions',
    ],
  },
  calorimeter: {
    from: 'physics-lab',
    now: [30.7, -15.716667, 0],
    ids: [
      'calorimeter-bench',
      'calorimeter',
      'calorimeter-thermometer',
      'calorimeter-joulemeter-1j',
      'calorimeter-joulemeter-100j',
      'calorimeter-heater',
      'calorimeter-supply',
      'calorimeter-water-100',
      'calorimeter-water-200',
      'calorimeter-water-300',
      'calorimeter-instructions',
    ],
  },
  ice: {
    from: 'physics-lab',
    now: [33.8, -15.716667, 0],
    ids: [
      'ice-bench',
      'ice',
      'ice-timer',
      'ice-joulemeter-1j',
      'ice-joulemeter-100j',
      'ice-heater',
      'ice-supply',
      'ice-balance-heated',
      'ice-balance-control',
      'ice-instructions',
    ],
  },
  boyle: {
    from: 'physics-lab',
    now: [37.216667, -8.8, -Math.PI / 2],
    ids: [
      'boyle-bench',
      'boyle',
      'boyle-gauge',
      'boyle-piston',
      'boyle-volume-stop',
      'boyle-syringe-1ml',
      'boyle-syringe-2ml',
      'boyle-instructions',
    ],
  },
  charles: {
    from: 'waves-optics',
    now: [37.216667, -12.6, -Math.PI / 2],
    ids: [
      'charles-bench',
      'charles',
      'charles-thermometer',
      'charles-ruler',
      'charles-thermostat',
      'charles-tube-8',
      'charles-tube-10',
      'charles-tube-12',
      'charles-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_MATTER).flatMap(({ from, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${ROOM}/${id}`] as const),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_MATTER).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_MATTER_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_MATTER).map(([id, { from }]) => [`${from}/${id}`, `${ROOM}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Matter). */
export const renamedMatter = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /(?:physics-lab|waves-optics)\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v21 → v22: the six Matter stations' states, containers and carried pieces under their new ids. */
export function migrateMatter(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedMatter(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedMatter(id),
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
                        typeof id === 'string' ? renamedMatter(id) : id,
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
          renamedMatter(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
