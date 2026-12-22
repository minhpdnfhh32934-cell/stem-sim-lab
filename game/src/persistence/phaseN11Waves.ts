// Phase N11, phase 3 (2026-12-15): the Oscillations & Waves room opens (docs/phase-n11-physics-wing.md,
// "Phase 2b built: Oscillations & Waves"). Six stations parked since the wing was rebuilt (the
// pendulum and resonance from the old hall's tall-rig corner; sound frequency, standing waves, the
// ripple tank and the speed of sound from its waves-and-optics darkroom) stand in `phys-waves` now,
// the ripple tank in its darkroom `phys-ripple-booth`, each apparatus at work on its own bench (the
// pendulum's gantry on its floor bay) and its parts on its own shelf beside it, under the same
// placement ids but the pendulum's board (`instructions` → `pendulum-instructions`). A v22 save kept
// their states under the old hall's ids (phaseN11.ts left the parked stations as they were): here
// they follow to the new rooms. Their saved places (the old hall's floor) are dropped: a piece goes
// back to its shelf, an apparatus to its bench. A migration is a snapshot of the change it crosses:
// the rooms and ids are named as they were.

/** The Waves room's id, and its ripple darkroom's. */
const WAVES = 'phys-waves';
const DARKROOM = 'phys-ripple-booth';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v23). */
const OUT = 'stock.out';

/** One station's move into Waves: its old room, its new room, its frame now and its placements. */
export interface WavesMove {
  readonly from: 'pendulum-bay' | 'waves-optics';
  readonly to: typeof WAVES | typeof DARKROOM;
  readonly now: readonly [x: number, z: number, yaw: number];
  /** Its placements (apparatus, bench, board and pieces): an id kept, or [old id, new id]. */
  readonly ids: readonly (string | readonly [string, string])[];
}

/** The six stations, by their apparatus' placement id (the station's own). */
export const PHASE_N11_WAVES: Readonly<Record<string, WavesMove>> = {
  pendulum: {
    from: 'pendulum-bay',
    to: WAVES,
    now: [36.35, 7.2, -Math.PI / 2],
    ids: [
      'pendulum',
      'pendulum-boss-clamp',
      'pendulum-chuck',
      'pendulum-string',
      'pendulum-bob',
      'pendulum-protractor',
      'pendulum-light-gate',
      'pendulum-timer',
      'pendulum-rotary-sensor',
      ['instructions', 'pendulum-instructions'],
    ],
  },
  resonance: {
    from: 'pendulum-bay',
    to: WAVES,
    now: [31, 2.783333, 0],
    ids: [
      'resonance-bench',
      'resonance',
      'resonance-vibrator',
      'resonance-generator',
      'resonance-spring',
      'resonance-card-small',
      'resonance-card-medium',
      'resonance-card-large',
      'resonance-scale',
      'resonance-motion-sensor',
      'resonance-instructions',
    ],
  },
  sound: {
    from: 'waves-optics',
    to: WAVES,
    now: [26.55, 11.466667, Math.PI],
    ids: [
      'sound-bench',
      'sound',
      'sound-fork-256',
      'sound-fork-320',
      'sound-fork-384',
      'sound-fork-440',
      'sound-fork-512',
      'sound-microphone',
      'sound-scope',
      'sound-readout',
      'sound-instructions',
    ],
  },
  string: {
    from: 'waves-optics',
    to: WAVES,
    now: [22.75, 11.466667, Math.PI],
    ids: [
      'string-bench',
      'string',
      'string-vibrator',
      'string-generator',
      'string-pulley',
      'string-cord',
      'string-hanger',
      'string-mass-1',
      'string-mass-2',
      'string-mass-3',
      'string-rule',
      'string-instructions',
    ],
  },
  tube: {
    from: 'waves-optics',
    to: WAVES,
    now: [30.35, 11.466667, Math.PI],
    ids: [
      'tube-bench',
      'tube',
      'tube-glass',
      'tube-fork-384',
      'tube-fork-440',
      'tube-fork-512',
      'tube-rule',
      'tube-microphone',
      'tube-instructions',
    ],
  },
  ripple: {
    from: 'waves-optics',
    to: DARKROOM,
    now: [35.25, 15.85, Math.PI],
    ids: [
      'ripple-bench',
      'ripple',
      'ripple-foot',
      'ripple-vibrator',
      'ripple-dippers-4',
      'ripple-dippers-6',
      'ripple-dippers-8',
      'ripple-strobe',
      'ripple-ruler',
      'ripple-probe',
      'ripple-instructions',
    ],
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved. */
const RENAMED: ReadonlyMap<string, string> = new Map(
  Object.values(PHASE_N11_WAVES).flatMap(({ from, to, ids }) =>
    ids.map((id) => {
      const [was, now] = typeof id === 'string' ? [id, id] : id;
      return [`${from}/${was}`, `${to}/${now}`] as const;
    }),
  ),
);
/** The stations' apparatus (old ids): at work on their benches now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_WAVES).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_WAVES_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_WAVES).map(([id, { from, to }]) => [`${from}/${id}`, `${to}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved into Waves or its darkroom). */
export const renamedWaves = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /(?:pendulum-bay|waves-optics)\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** v22 → v23: the six Waves stations' states, containers and carried pieces under their new ids. */
export function migrateWaves(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedWaves(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedWaves(id),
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
                        typeof id === 'string' ? renamedWaves(id) : id,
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
          renamedWaves(id),
          v,
        ]),
      ),
      objects,
    },
  };
}
