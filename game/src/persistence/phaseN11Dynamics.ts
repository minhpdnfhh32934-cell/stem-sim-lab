// Phase N11, phase 2a (2026-12-14): the Dynamics room opens (docs/phase-n11-physics-wing.md). Six
// stations parked since the wing was rebuilt (Atwood's machine, Hooke's law and the inclined plane
// from the old hall's tall-rig corner; circular motion, the composition of forces and the moment of
// a force from its main floor) stand in `phys-dynamics` now, each apparatus at work on its own bench
// (Hooke's spring stand on its floor bay) and its parts on its own shelf beside it, under the same
// placement ids. A v18 save kept their states under the old hall's ids (phaseN11.ts left the parked
// stations as they were): here they follow to the new room. Their saved places (the old hall's floor)
// are dropped: a piece goes back to its shelf, an apparatus to its bench. A migration is a snapshot of
// the change it crosses: the rooms and ids are named as they were.

/** The Dynamics room's id. */
const ROOM = 'phys-dynamics';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v19). */
const OUT = 'stock.out';

/** One station's move into Dynamics: its old room, its frame now (x, z, turn) and its placements. */
export interface DynamicsMove {
  readonly from: 'physics-lab' | 'pendulum-bay';
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (apparatus, bench, board and pieces), their ids kept. */
  readonly ids: readonly string[];
}

/** The six stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_DYNAMICS: Readonly<Record<string, DynamicsMove>> = {
  atwood: {
    from: 'pendulum-bay',
    now: [13, -15.716667, 0],
    ids: [
      'atwood-bench',
      'atwood',
      'atwood-pulley',
      'atwood-string',
      'atwood-pad',
      'atwood-masses-100',
      'atwood-masses-150',
      'atwood-masses-200',
      'atwood-rider-5',
      'atwood-rider-10',
      'atwood-rider-20',
      'atwood-rider-40',
      'atwood-timer',
      'atwood-rotary-sensor',
      'atwood-instructions',
    ],
  },
  spring: {
    from: 'pendulum-bay',
    now: [8.4, -16, 0],
    ids: [
      'spring',
      'spring-k5',
      'spring-k10',
      'spring-k20',
      'spring-k50',
      'spring-k100',
      'spring-k200',
      'spring-rule',
      'spring-hanger',
      'spring-mass-50g',
      'spring-mass-100g-1',
      'spring-mass-100g-2',
      'spring-mass-200g',
      'spring-mass-500g',
      'spring-mass-1kg-1',
      'spring-mass-1kg-2',
      'spring-mass-2kg',
      'spring-vane-005',
      'spring-vane-01',
      'spring-vane-02',
      'spring-vane-05',
      'spring-vane-1',
      'spring-vane-2',
      'spring-motion-sensor',
      'spring-instructions',
    ],
  },
  incline: {
    from: 'pendulum-bay',
    now: [5.783333, -11, Math.PI / 2],
    ids: [
      'incline-bench',
      'incline',
      'incline-stop',
      'incline-block',
      'incline-plate-400g',
      'incline-plate-500g',
      'incline-plate-1kg',
      'incline-logger',
      'incline-motion-sensor',
      'incline-support',
      'incline-foot',
      'incline-strip-teflon',
      'incline-strip-oiled',
      'incline-strip-wood',
      'incline-strip-steel',
      'incline-instructions',
    ],
  },
  whirl: {
    from: 'physics-lab',
    now: [16.716667, -4.6, -Math.PI / 2],
    ids: [
      'whirl-bench',
      'whirl',
      'whirl-string',
      'whirl-bung-30',
      'whirl-bung-40',
      'whirl-bung-50',
      'whirl-clip',
      'whirl-hanger',
      'whirl-mass-1',
      'whirl-mass-2',
      'whirl-mass-3',
      'whirl-stopwatch',
      'whirl-camera',
      'whirl-instructions',
    ],
  },
  forces: {
    from: 'physics-lab',
    now: [16.716667, -8.4, -Math.PI / 2],
    ids: [
      'forces-bench',
      'forces',
      'forces-ring',
      'forces-clamp',
      'forces-balance-1',
      'forces-balance-2',
      'forces-balance-3',
      'forces-balance-3-fine',
      'forces-balance-3-coarse',
      'forces-instructions',
    ],
  },
  lever: {
    from: 'physics-lab',
    now: [16.716667, -12.2, -Math.PI / 2],
    ids: [
      'lever-bench',
      'lever',
      'lever-bar',
      'lever-nut',
      'lever-hanger-left',
      'lever-mass-left-1',
      'lever-mass-left-2',
      'lever-mass-left-3',
      'lever-hanger-right',
      'lever-mass-right-1',
      'lever-mass-right-2',
      'lever-mass-right-3',
      'lever-rotary-sensor',
      'lever-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_DYNAMICS).flatMap(({ from, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${ROOM}/${id}`] as const),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_DYNAMICS).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_DYNAMICS_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_DYNAMICS).map(([id, { from }]) => [`${from}/${id}`, `${ROOM}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Dynamics). */
export const renamedDynamics = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /(?:physics-lab|pendulum-bay)\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v18 → v19: the six Dynamics stations' states, containers and carried pieces under their new ids. */
export function migrateDynamics(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedDynamics(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedDynamics(id),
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
                        typeof id === 'string' ? renamedDynamics(id) : id,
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
          renamedDynamics(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
