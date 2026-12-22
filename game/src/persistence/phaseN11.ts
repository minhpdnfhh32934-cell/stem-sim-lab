// Phase N11 (2026-12-13): the Physics wing rebuilt by topic room (docs/phase-n11-physics-wing.md).
// The O-hall's nine open stations moved, each to its own bench in its topic's room (Kinematics,
// Electricity, the field booth), under the same placement ids; the free-form circuit bench moved as
// one block; the hall's stock went onto each station's own shelf. A v17 save (SAVE_VERSION 18) keeps
// the stations' settings and setup under their new ids, moves what was set down near a station's
// bench with the bench, and sends the rest home. The 28 parked experiments' states and run history
// are left as they were (their stations come back under their own ids when their rooms open). A
// migration is a snapshot of the change it crosses: the rooms, ids and frames are named as they were.

/** A station's frame in its room: its bench's (or floor rig's) x, z and turn (rad, about +y). */
type Frame = readonly [x: number, z: number, yaw: number];

/** One station's move: from which room to which, its frame before and after, its placements. */
export interface StationMove {
  readonly from: string;
  readonly to: string;
  readonly old: Frame;
  readonly now: Frame;
  /** Its placements (apparatus, bench, board and pieces), their ids kept. */
  readonly ids: readonly string[];
}

/** The nine stations moved, by their apparatus' placement id (the station's own). */
export const PHASE_N11_STATIONS: Readonly<Record<string, StationMove>> = {
  launcher: {
    from: 'physics-lab',
    to: 'phys-kinematics',
    old: [0.75, 8, 0],
    now: [3.6, -4, Math.PI / 2],
    ids: ['launcher', 'launcher-tape', 'launcher-camera', 'launcher-instructions'],
  },
  speed: {
    from: 'physics-lab',
    to: 'phys-kinematics',
    old: [5, -3.466667, Math.PI],
    now: [-4.466667, -12.5, Math.PI / 2],
    ids: [
      'speed-bench',
      'speed',
      'speed-block-5',
      'speed-block-10',
      'speed-block-15',
      'speed-magnet',
      'speed-ball',
      'speed-gate-a',
      'speed-gate-b',
      'speed-timer',
      'speed-motion-sensor',
      'speed-instructions',
    ],
  },
  tower: {
    from: 'pendulum-bay',
    to: 'phys-kinematics',
    old: [24.8, -11.3, 0],
    now: [-4.45, -16.6, Math.PI / 2],
    ids: [
      'tower',
      'tower-magnet',
      'tower-ball',
      'tower-light-gate',
      'tower-timer',
      'tower-motion-sensor',
      'tower-instructions',
    ],
  },
  newton: {
    from: 'physics-lab',
    to: 'phys-kinematics',
    old: [19, -3.466667, Math.PI],
    now: [-4.466667, -21.5, Math.PI / 2],
    ids: [
      'newton-bench',
      'newton',
      'newton-foot',
      'newton-blower',
      'newton-hose',
      'newton-glider',
      'newton-glider-mass-1',
      'newton-glider-mass-2',
      'newton-pulley',
      'newton-string',
      'newton-hanger',
      'newton-rider-1',
      'newton-rider-2',
      'newton-rider-3',
      'newton-gate-a',
      'newton-gate-b',
      'newton-timer',
      'newton-motion-sensor',
      'newton-instructions',
    ],
  },
  circuit: {
    from: 'physics-lab',
    to: 'phys-electricity',
    old: [5, 3.466667, 0],
    now: [8.466667, 5.25, -Math.PI / 2],
    ids: [
      'circuit',
      'ohm-supply',
      'ohm-leads',
      'ohm-ammeter',
      'ohm-voltmeter',
      'ohm-switch',
      'ohm-resistor-100-1',
      'ohm-resistor-100-2',
      'ohm-resistor-220-1',
      'ohm-resistor-220-2',
      'ohm-resistor-470-1',
      'ohm-resistor-470-2',
      'ohm-resistor-1000-1',
      'ohm-resistor-1000-2',
      'ohm-baseboard',
    ],
  },
  emf: {
    from: 'physics-lab',
    to: 'phys-electricity',
    old: [9, 3.466667, 0],
    now: [8.466667, 9.95, -Math.PI / 2],
    ids: [
      'emf-bench',
      'emf',
      'emf-leads',
      'emf-cell-new',
      'emf-cell-used',
      'emf-cell-pack',
      'emf-rheostat',
      'emf-switch',
      'emf-ammeter',
      'emf-voltmeter',
      'emf-baseboard',
      'emf-instructions',
    ],
  },
  power: {
    from: 'physics-lab',
    to: 'phys-electricity',
    old: [7, 3.466667, 0],
    now: [6.4, 13.716667, Math.PI],
    ids: [
      'power-bench',
      'power',
      'power-supply',
      'power-leads',
      'power-resistor-10',
      'power-resistor-20',
      'power-switch',
      'power-ammeter',
      'power-voltmeter',
      'power-baseboard',
      'power-instructions',
    ],
  },
  rc: {
    from: 'physics-lab',
    to: 'phys-electricity',
    old: [11, 3.466667, 0],
    now: [-4.466667, 9, Math.PI / 2],
    ids: [
      'rc-bench',
      'rc',
      'rc-supply',
      'rc-leads',
      'rc-resistor-1000',
      'rc-resistor-2200',
      'rc-resistor-4700',
      'rc-capacitor-470',
      'rc-capacitor-1000',
      'rc-capacitor-2200',
      'rc-switch',
      'rc-logger',
      'rc-voltage-sensor',
      'rc-current-sensor',
      'rc-stopwatch',
      'rc-baseboard',
      'rc-instructions',
    ],
  },
  field: {
    from: 'waves-optics',
    to: 'phys-field-booth',
    old: [29.5, 11.6, Math.PI],
    now: [-2.4, 18.6, Math.PI],
    ids: ['field-bench', 'field', 'field-probe', 'field-instructions'],
  },
};

/**
 * Other placements moved room under the same id (stock now on a station's shelf, the tablets, the
 * teacher's area, the projectile cart): their saved poses are not kept (they go home).
 */
export const PHASE_N11_MOVED: readonly {
  readonly from: string;
  readonly to: string;
  readonly ids: readonly string[];
}[] = [
  {
    from: 'physics-lab',
    to: 'phys-kinematics',
    ids: [
      'stock-c4-projectile-ball-1',
      'stock-c4-projectile-ball-2',
      'stock-c4-projectile-ball-3',
      'stock-c4-projectile-ball-4',
      'stock-c4-projectile-ball-5',
      'stock-c4-projectile-ball-6',
      'stock-c4-projectile-ball-7',
      'stock-c4-projectile-ball-8',
      'stock-c4-steel-ball-1',
      'stock-c4-steel-ball-2',
      'stock-c4-steel-ball-3',
      'stock-c4-steel-ball-4',
      'launcher-cart',
      'ball-1',
      'ball-2',
      'ball-3',
      'launcher-banner',
      'whiteboard',
      'board-lamp',
      'steel-ball',
      'wall-screen',
      'tablet-1',
      'tablet-2',
      'tablet-3',
      'lamp',
    ],
  },
  {
    from: 'physics-lab',
    to: 'phys-electricity',
    ids: [
      'ohm-bench',
      'ohm-instructions',
      'stock-a4-part-ammeter-1',
      'stock-a4-part-ammeter-2',
      'stock-a4-part-ammeter-3',
      'stock-a4-part-ammeter-4',
      'stock-a4-part-ammeter-5',
      'stock-a4-part-ammeter-6',
      'stock-a4-part-voltmeter-1',
      'stock-a4-part-voltmeter-2',
      'stock-a4-part-voltmeter-3',
      'stock-a4-part-voltmeter-4',
      'stock-a4-part-voltmeter-5',
      'stock-a4-part-voltmeter-6',
      'stock-d1-part-cell-1v5-1',
      'stock-d1-part-cell-1v5-2',
      'stock-d1-part-cell-1v5-3',
      'stock-d1-part-cell-1v5-4',
      'stock-d1-part-cell-1v5-5',
      'stock-d1-part-cell-1v5-6',
      'stock-d1-part-cell-4v5-1',
      'stock-d1-part-cell-4v5-2',
      'stock-d1-part-cell-4v5-3',
      'stock-d1-part-cell-9v-1',
      'stock-d1-part-cell-9v-2',
      'stock-d1-part-cell-9v-3',
      'stock-d1-part-battery-12v-1',
      'stock-d1-part-battery-12v-2',
      'stock-d2-part-resistor-10-1',
      'stock-d2-part-resistor-10-2',
      'stock-d2-part-resistor-22-1',
      'stock-d2-part-resistor-22-2',
      'stock-d2-part-resistor-47-1',
      'stock-d2-part-resistor-47-2',
      'stock-d2-part-resistor-100-1',
      'stock-d2-part-resistor-100-2',
      'stock-d2-part-resistor-220-1',
      'stock-d2-part-resistor-220-2',
      'stock-d2-part-resistor-1k-1',
      'stock-d2-part-resistor-1k-2',
      'stock-d2-part-resistor-10-5w-1',
      'stock-d2-part-resistor-10-5w-2',
      'stock-d2-part-rheostat-20-1',
      'stock-d2-part-rheostat-20-2',
      'stock-d2-part-rheostat-100-1',
      'stock-d2-part-rheostat-100-2',
      'stock-d3-part-lamp-2v5-1',
      'stock-d3-part-lamp-2v5-2',
      'stock-d3-part-lamp-6-1',
      'stock-d3-part-lamp-6-2',
      'stock-d3-part-lamp-12-1',
      'stock-d3-part-lamp-12-2',
      'stock-d3-part-switch-1',
      'stock-d3-part-switch-2',
      'stock-d3-part-switch-3',
      'stock-d3-part-switch-4',
      'stock-d3-part-switch-5',
      'stock-d3-part-switch-6',
      'stock-d3-part-fuse-0a5-1',
      'stock-d3-part-fuse-0a5-2',
      'stock-d3-part-fuse-1a-1',
      'stock-d3-part-fuse-1a-2',
      'stock-d3-part-fuse-2a-1',
      'stock-d3-part-fuse-2a-2',
      'tablet-4',
      'tablet-5',
      'tablet-6',
    ],
  },
];

/** The free-form circuit bench: every piece moved as one block by `delta` (x, z), unturned. */
export const PHASE_N11_CIRCUIT = {
  from: 'physics-lab',
  to: 'phys-electricity',
  delta: [-8.48, 2.25],
  ids: [
    'circuit-table',
    'circuit-trainer',
    'circuit-cabinet',
    'part-cell-1v5-1',
    'part-cell-1v5-2',
    'part-cell-4v5-1',
    'part-cell-9v-1',
    'part-switch-1',
    'part-switch-2',
    'part-resistor-10-1',
    'part-resistor-10-2',
    'part-resistor-22-1',
    'part-resistor-22-2',
    'part-resistor-47-1',
    'part-resistor-47-2',
    'part-resistor-100-1',
    'part-resistor-100-2',
    'part-resistor-220-1',
    'part-resistor-220-2',
    'part-resistor-1k-1',
    'part-resistor-1k-2',
    'part-resistor-10-5w-1',
    'part-rheostat-20-1',
    'part-rheostat-100-1',
    'part-lamp-2v5-1',
    'part-lamp-2v5-2',
    'part-lamp-6-1',
    'part-lamp-6-2',
    'part-lamp-12-1',
    'part-lamp-12-2',
    'part-fuse-0a5-1',
    'part-fuse-0a5-2',
    'part-fuse-1a-1',
    'part-fuse-1a-2',
    'part-fuse-2a-1',
    'part-fuse-2a-2',
    'part-ammeter-1',
    'part-ammeter-2',
    'part-voltmeter-1',
    'part-voltmeter-2',
    'part-battery-12v-1',
    'co2-extinguisher',
  ],
} as const;

/** A piece or apparatus set down within this (m, across the floor) of its old bench moves with it. */
export const MOVE_WITH_BENCH_M = 2;
/** The Physics scene's spawn by its hub door (scenes.json, unchanged): a v17 player in it stands there. */
export const PHASE_N11_SPAWN = { position: [-4, 0, 0], yaw: -1.5708 } as const;
/** The notice a v17 player in the Physics scene is shown once (`progression.notices`). */
export const WING_REBUILT = 'wing-rebuilt';
/** The entity state of a piece out of its stock (stock.ts `OUT_KEY`, as it is at v18). */
const OUT = 'stock.out';
const SCENE = 'physics-lab';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Old entity id → new, for every placement that moved room. */
const RENAMED: ReadonlyMap<string, string> = new Map([
  ...Object.values(PHASE_N11_STATIONS).flatMap(({ from, to, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${to}/${id}`] as const),
  ),
  ...PHASE_N11_MOVED.flatMap(({ from, to, ids }) =>
    ids.map((id) => [`${from}/${id}`, `${to}/${id}`] as const),
  ),
  ...PHASE_N11_CIRCUIT.ids.map(
    (id) => [`${PHASE_N11_CIRCUIT.from}/${id}`, `${PHASE_N11_CIRCUIT.to}/${id}`] as const,
  ),
]);
/** Old entity id → its station (the apparatus' placement id), for the stations' placements. */
const STATION_OF: ReadonlyMap<string, string> = new Map(
  Object.entries(PHASE_N11_STATIONS).flatMap(([key, move]) =>
    move.ids.map((id) => [`${move.from}/${id}`, key] as const),
  ),
);
/** The stations' apparatus (old ids): they stand where their placement puts them now, in no store. */
const BASES = new Set(Object.entries(PHASE_N11_STATIONS).map(([id, { from }]) => `${from}/${id}`));

/** Old station id (`<room>/<placement>`) → new, for run history (runHistory.ts `stationNow`). */
export const PHASE_N11_STATION_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PHASE_N11_STATIONS).map(([id, { from, to }]) => [`${from}/${id}`, `${to}/${id}`]),
);

/** An entity id as it is named now (unchanged unless it moved room). */
export const renamedN11 = (id: string): string => RENAMED.get(id) ?? id;

const ROOM_ID = /(?:physics-lab|pendulum-bay|waves-optics)\/[a-z0-9.-]+/g;
/** Every entity id named in a string (a state naming a piece, a board's wiring JSON) as it is now. */
const renameIn = (text: string) => text.replace(ROOM_ID, (id) => RENAMED.get(id) ?? id);

/** `yaw` about +y applied to the quaternion `q` (q' = r·q). */
function turned(q: readonly number[], yaw: number): number[] {
  const [x = 0, y = 0, z = 0, w = 1] = q;
  const s = Math.sin(yaw / 2);
  const c = Math.cos(yaw / 2);
  return [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y];
}

/**
 * A point (x, y, z) of the old hall in the frame of station `id` (its bench's or floor rig's), where
 * that point is now: moved and turned with the bench to its topic room (y unchanged: the benches are
 * as high as before). The migration moves set-down poses with it; tests of a station worked in the
 * old hall read their points through it.
 */
export function movedWithStation(id: string, [x = 0, y = 0, z = 0]: readonly number[]): Vec {
  const move = PHASE_N11_STATIONS[id];
  if (!move) throw new Error(`${id} is no station Phase N11 moved`);
  const [ox, oz, oyaw] = move.old;
  const [nx, nz, nyaw] = move.now;
  const turn = nyaw - oyaw;
  const [dx, dz] = [x - ox, z - oz];
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [nx + dx * c + dz * s, y, nz - dx * s + dz * c];
}
type Vec = [number, number, number];

/**
 * A saved pose (`world.objects`) as it is now: with its station's frame when it lies within
 * MOVE_WITH_BENCH_M of the old one, the circuit bench's by its shift, else none (home: a piece back
 * on its shelf, an apparatus on its bench).
 */
function movedPose(id: string, pose: unknown): unknown {
  if (!isRecord(pose) || !Array.isArray(pose.position) || !Array.isArray(pose.rotation))
    return null;
  const [x = 0, y = 0, z = 0] = pose.position as number[];
  const key = STATION_OF.get(id);
  const move = key === undefined ? undefined : PHASE_N11_STATIONS[key];
  if (key !== undefined && move) {
    const [ox, oz, oyaw] = move.old;
    if (Math.hypot(x - ox, z - oz) > MOVE_WITH_BENCH_M) return null;
    return {
      position: movedWithStation(key, [x, y, z]),
      rotation: turned(pose.rotation as number[], move.now[2] - oyaw),
    };
  }
  if (PHASE_N11_CIRCUIT.ids.some((own) => `${PHASE_N11_CIRCUIT.from}/${own}` === id)) {
    const [dx, dz] = PHASE_N11_CIRCUIT.delta;
    return { position: [x + dx, y, z + dz], rotation: [...(pose.rotation as number[])] };
  }
  return RENAMED.has(id) ? null : pose;
}

/** v17 → v18: the Physics wing rebuilt by topic room (see the top of this file). */
export function migrateWing(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const progression = isRecord(data.progression) ? data.progression : {};
  const states = Object.fromEntries(
    Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(([id, value]) => {
      if (!isRecord(value)) return [renamedN11(id), value];
      const own = Object.entries(value).filter(([key]) => !(BASES.has(id) && key === OUT));
      return [
        renamedN11(id),
        Object.fromEntries(own.map(([key, v]) => [key, typeof v === 'string' ? renameIn(v) : v])),
      ];
    }),
  );
  const objects = Object.fromEntries(
    Object.entries(isRecord(world.objects) ? world.objects : {}).flatMap(([id, pose]) => {
      const now = movedPose(id, pose);
      return now === null ? [] : [[renamedN11(id), now]];
    }),
  );
  const inventory = isRecord(player.inventory) ? player.inventory : null;
  const stacks = inventory && Array.isArray(inventory.stacks) ? inventory.stacks : null;
  const inScene = player.sceneId === SCENE;
  const notices: unknown[] = Array.isArray(progression.notices) ? progression.notices : [];
  return {
    ...data,
    player: {
      ...player,
      ...(inScene
        ? { position: [...PHASE_N11_SPAWN.position], yaw: PHASE_N11_SPAWN.yaw, pitch: 0 }
        : {}),
      ...(inventory && stacks
        ? {
            inventory: {
              ...inventory,
              stacks: stacks.map((stack: unknown) =>
                isRecord(stack) && Array.isArray(stack.placements)
                  ? {
                      ...stack,
                      placements: stack.placements.map((id: unknown) =>
                        typeof id === 'string' ? renamedN11(id) : id,
                      ),
                    }
                  : stack,
              ),
            },
          }
        : {}),
    },
    world: {
      ...world,
      entityStates: states,
      containers: Object.fromEntries(
        Object.entries(isRecord(world.containers) ? world.containers : {}).map(([id, v]) => [
          renamedN11(id),
          v,
        ]),
      ),
      objects,
    },
    progression: inScene ? { ...progression, notices: [...notices, WING_REBUILT] } : progression,
  };
}
