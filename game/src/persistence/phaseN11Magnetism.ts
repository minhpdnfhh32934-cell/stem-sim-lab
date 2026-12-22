// Phase N11, phase 2b (2026-12-15): the Magnetism & Nuclear Physics room opens
// (docs/phase-n11-physics-wing.md). Four stations parked since the wing was rebuilt (the magnetic
// force's current balance, electromagnetic induction, the AC generator and radioactive decay, all
// from the old hall's main floor) stand in `phys-magnetism` now, each apparatus at work on its own
// bench and its parts on its own shelf beside it, under the same placement ids. A v23 save kept
// their states under the old hall's ids (phaseN11.ts left the parked stations as they were): here
// they follow to the new room. Their saved places (the old hall's floor) are dropped: a piece goes
// back to its shelf, an apparatus to its bench. A migration is a snapshot of the change it crosses:
// the rooms and ids are named as they were.

/** The Magnetism & Nuclear room's id. */
const ROOM = 'phys-magnetism';
/** The old hall's room the four stood in. */
const FROM = 'physics-lab';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v24). */
const OUT = 'stock.out';

/** One station's move into Magnetism & Nuclear: its frame now (x, z, turn) and its placements. */
export interface MagnetismMove {
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (bench, apparatus, pieces and board), their ids kept. */
  readonly ids: readonly string[];
}

/** The four stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_MAGNETISM: Readonly<Record<string, MagnetismMove>> = {
  balance: {
    now: [19.216667, 6.2, -Math.PI / 2],
    ids: [
      'balance-bench',
      'balance',
      'balance-electronic',
      'balance-electronic-fine',
      'balance-turntable',
      'balance-magnet',
      'balance-loop-2',
      'balance-loop-4',
      'balance-loop-8',
      'balance-supply',
      'balance-ammeter',
      'balance-instructions',
    ],
  },
  induction: {
    now: [19.216667, 10.4, -Math.PI / 2],
    ids: [
      'induction-bench',
      'induction',
      'induction-foot',
      'induction-coil-200',
      'induction-coil-400',
      'induction-coil-800',
      'induction-launcher',
      'induction-carriage',
      'induction-magnet',
      'induction-sensor',
      'induction-logger',
      'induction-instructions',
    ],
  },
  generator: {
    now: [12.4, 13.716667, Math.PI],
    ids: [
      'generator-bench',
      'generator',
      'generator-magnets-005',
      'generator-magnets-02',
      'generator-magnets-05',
      'generator-coil',
      'generator-motor',
      'generator-sensor',
      'generator-logger',
      'generator-instructions',
    ],
  },
  decay: {
    now: [16.6, 13.716667, Math.PI],
    ids: [
      'decay-bench',
      'decay',
      'decay-tube',
      'decay-counter',
      'decay-source',
      'decay-tongs',
      'decay-timer',
      'decay-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_MAGNETISM).flatMap(({ ids }) =>
    ids.map((id) => [`${FROM}/${id}`, `${ROOM}/${id}`] as const),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.keys(PHASE_N11_MAGNETISM).map((id) => `${FROM}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_MAGNETISM_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.keys(PHASE_N11_MAGNETISM).map((id) => [`${FROM}/${id}`, `${ROOM}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Magnetism & Nuclear). */
export const renamedMagnetism = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /physics-lab\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v23 → v24: the four stations' states, containers and carried pieces under their new ids. */
export function migrateMagnetism(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedMagnetism(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedMagnetism(id),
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
                        typeof id === 'string' ? renamedMagnetism(id) : id,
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
          renamedMagnetism(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
