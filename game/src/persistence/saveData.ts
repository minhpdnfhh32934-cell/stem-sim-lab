import { z } from 'zod';
import { ENGLISH, type Texts } from '../core/i18n';
import type { Quat } from '../core/math';
import { fail, formatIssues, IdSchema, ok, type Result, Vec3Schema } from '../core/schema';
import { CharacterDefinitionSchema } from '../gameplay/character';
import { PHASE_N1_IDS, PHASE_N1_REMOVED, PHASE_N1_ROOMS } from './phaseN1';
import { migrateWing } from './phaseN11';
import { migrateDynamics } from './phaseN11Dynamics';
import { migrateEnergy } from './phaseN11Energy';
import { migrateOptics } from './phaseN11Optics';
import { migrateMatter } from './phaseN11Matter';
import { migrateWaves } from './phaseN11Waves';
import { migrateMagnetism } from './phaseN11Magnetism';
import { placeBasesAsBefore, placeN7bBasesAsBefore } from './phaseN7';

/**
 * Save format version. Changing SaveDataSchema in an incompatible way means: bump this, add a
 * migration from the previous version to SAVE_MIGRATIONS, and add a test that upgrades a
 * fixture of the old version.
 */
export const SAVE_VERSION = 24;

const QuatSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]) as z.ZodType<Quat>;

const EntityStateValueSchema = z.union([z.boolean(), z.number(), z.string()]);

/** A test paper (v11): see `PaperRecord` (game/GameState.ts). */
const PaperSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().positive(),
  teacher: IdSchema,
  request: z.object({
    experiments: z.array(IdSchema),
    count: z.number().int().positive(),
    types: z.array(z.enum(['choice', 'true-false'])),
    levels: z.array(z.enum(['recognise', 'understand', 'apply', 'analyse'])),
    seed: z.number().int(),
  }),
  items: z.array(
    z.object({ experiment: IdSchema, question: IdSchema, order: z.array(z.number().int()) }),
  ),
  answers: z.array(z.union([z.number().int(), z.null(), z.array(z.boolean().nullable())])),
  crossed: z.array(z.array(z.number().int())),
  marked: z.object({ points: z.number(), max: z.number(), score: z.number() }).nullable(),
  writtenAtS: z.number(),
});

/** Plain serialisable data — never runtime objects, so saves survive code refactors. */
export const SaveDataSchema = z.object({
  version: z.literal(SAVE_VERSION),
  savedAt: z.string(),
  player: z.object({
    characterId: IdSchema,
    /** The player's own character (v10), when the game is played as it (`CUSTOM_ID`). */
    custom: CharacterDefinitionSchema.optional(),
    sceneId: IdSchema,
    position: Vec3Schema,
    yaw: z.number(),
    pitch: z.number(),
    /** Item ids worn (v2). */
    equipment: z.array(IdSchema),
    /**
     * What the player carries (v3): stacks by slot, each listing the placements (entity ids
     * `<room>/<placement>`) its items came from. Slots and ids are checked against the content
     * when the game is continued (InventorySystem.sanitize), so a bad entry never costs the save.
     */
    inventory: z.object({
      stacks: z.array(
        z.object({
          slot: z.number().int(),
          item: z.string().min(1),
          placements: z.array(z.string().min(1)),
        }),
      ),
      selected: z.number().int(),
    }),
  }),
  world: z.object({
    entityStates: z.record(z.string(), z.record(z.string(), EntityStateValueSchema)),
    /**
     * What each physical-lab container holds (v4): integer µL by material id — never a
     * concentration. Checked against the content when the game is continued (ContainerSave).
     */
    containers: z.record(
      z.string(),
      z.object({
        contents: z.record(z.string(), z.number().int().positive()),
        temperatureC: z.number(),
        closed: z.boolean(),
        mixed: z.boolean(),
      }),
    ),
    /**
     * Where moved objects stand (v4), in their own scene's coordinates: carried containers, launchers
     * and portable apparatus (ContainerSave), and — from 2026-12-04, in the same shape, so with no
     * version step — a piece out of its store set down loose (its `stock.out` state says it is
     * out; one in the hands or fitted has none). An older save simply has no piece here: it is back
     * on its shelf, as before.
     */
    objects: z.record(z.string(), z.object({ position: Vec3Schema, rotation: QuatSchema })),
    /** The time of day (v9): seconds into the game's day (world/clock.ts). */
    clockS: z.number().nonnegative(),
  }),
  progression: z.object({
    completedExperiments: z.array(IdSchema),
    /** Per procedure: completed step ids and whether its entrance was used (v2). */
    procedures: z.record(
      z.string(),
      z.object({ completed: z.array(IdSchema), entered: z.boolean() }),
    ),
    /**
     * Guided tasks (v5): the one followed and its step index, and the finished ones. Checked against
     * the content once the lab pack is in (TaskSystem): an unknown task or step is dropped.
     */
    tasks: z.object({
      active: z.object({ id: IdSchema, step: z.number().int().nonnegative() }).nullable(),
      done: z.array(IdSchema),
    }),
    /**
     * The hub teacher's test papers the player has (v11): their questions (bank ids, each choice
     * question's printed order), answers, crossed-out marks and mark. Checked against the banks
     * when they load (PaperSystem): a question no bank holds any more is left out.
     */
    papers: z.array(PaperSchema),
    /** The calls made to each emergency squad (v12), by squad id: what they say goes by it. */
    calls: z.record(z.string(), z.number().int().nonnegative()),
    /** The marks of every paper handed in (v11), kept after the paper is thrown away. */
    scores: z.array(
      z.object({
        paper: z.number().int(),
        experiments: z.array(IdSchema),
        points: z.number(),
        max: z.number(),
        score: z.number(),
      }),
    ),
    /**
     * The one-time hints seen (owner's feedback 2026-12-04: the assembly view's coach, once per
     * save), by id. Optional — a v17 save without it has seen none — so it needs no
     * version step: every save of this version reads as before.
     */
    seen: z.array(z.string().min(1)).optional(),
    /**
     * One-time notices a migration leaves for the next Continue (v18: `wing-rebuilt`, the Physics
     * wing rebuilt by topic room, for a player who was in it). Shown once when the save is
     * continued and never written back (the game state does not keep them).
     */
    notices: z.array(z.string().min(1)).optional(),
  }),
});

export type SaveData = z.infer<typeof SaveDataSchema>;

export interface SaveMigration {
  /** Upgrades data of version `from` to `from + 1` (the runner sets `version`). */
  readonly from: number;
  migrate(data: Record<string, unknown>): Record<string, unknown>;
}

/** Ordered upgrades, one per version step. */
export const SAVE_MIGRATIONS: readonly SaveMigration[] = [
  {
    // v2 (Phase 5): equipment worn and procedure progress. A v1 player wore nothing and had
    // started no procedure.
    from: 1,
    migrate: (data) => ({
      ...data,
      player: { ...(isRecord(data.player) ? data.player : {}), equipment: [] },
      progression: { ...(isRecord(data.progression) ? data.progression : {}), procedures: {} },
    }),
  },
  {
    // v3 (inventory): what the player carries. A v2 player carried nothing.
    from: 2,
    migrate: (data) => ({
      ...data,
      player: {
        ...(isRecord(data.player) ? data.player : {}),
        inventory: { stacks: [], selected: 0 },
      },
    }),
  },
  {
    // v4 (physical lab): container contents and moved containers' poses. A v3 world had neither:
    // every container starts from its placement.
    from: 3,
    migrate: (data) => ({
      ...data,
      world: { ...(isRecord(data.world) ? data.world : {}), containers: {}, objects: {} },
    }),
  },
  {
    // v5 (guided tasks): which task is followed. A v4 player followed none and had finished none.
    from: 4,
    migrate: (data) => ({
      ...data,
      progression: {
        ...(isRecord(data.progression) ? data.progression : {}),
        tasks: { active: null, done: [] },
      },
    }),
  },
  {
    // v6 (Phase L, larger labs): a pose saved in the old layout would stand somewhere else. In the
    // labs' rooms, moved containers go home and the benches are cleared (what sits where, clamps,
    // taps, a loaded ball, setup steps); dials are kept. A player inside a lab stands at its hub
    // door. A migration is a snapshot of the change it crosses, so it names the rooms and the
    // spawns (each lab's, by its hub door: that wall did not move) as they were in v6.
    from: 5,
    migrate: (data) => {
      const world = isRecord(data.world) ? data.world : {};
      const player = isRecord(data.player) ? data.player : {};
      const inLabs = (id: string) => PHASE_L_ROOMS.some((room) => id.startsWith(`${room}/`));
      const spawn = PHASE_L_SPAWNS[String(player.sceneId)];
      return {
        ...data,
        player: spawn ? { ...player, ...spawn, pitch: 0 } : player,
        world: {
          ...world,
          entityStates: Object.fromEntries(
            Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).map(
              ([id, states]) => [
                id,
                inLabs(id) && isRecord(states)
                  ? Object.fromEntries(Object.entries(states).filter(([key]) => !isBenchKey(key)))
                  : states,
              ],
            ),
          ),
          objects: Object.fromEntries(
            Object.entries(isRecord(world.objects) ? world.objects : {}).filter(
              ([id]) => !inLabs(id),
            ),
          ),
        },
      };
    },
  },
  {
    // v7 (Phase T-1a, the Physics wing rebuilt): its stations moved bench and room, so what a v6
    // save kept of them (dial settings, bench state, a moved object's pose) belongs to no bench
    // any more: their states are reset and moved objects go home (Phú, D6). A player inside the
    // wing stands at its hub door, its spawn (a snapshot, as in v6).
    from: 6,
    migrate: (data) => {
      const world = isRecord(data.world) ? data.world : {};
      const player = isRecord(data.player) ? data.player : {};
      const inWing = (id: string) => PHYSICS_WING_ROOMS.some((room) => id.startsWith(`${room}/`));
      const inScene = player.sceneId === 'physics-lab';
      return {
        ...data,
        player: inScene ? { ...player, position: [-4, 0, 0], yaw: -1.5708, pitch: 0 } : player,
        world: {
          ...world,
          entityStates: Object.fromEntries(
            Object.entries(isRecord(world.entityStates) ? world.entityStates : {}).filter(
              ([id]) => !inWing(id),
            ),
          ),
          objects: Object.fromEntries(
            Object.entries(isRecord(world.objects) ? world.objects : {}).filter(
              ([id]) => !inWing(id),
            ),
          ),
        },
      };
    },
  },
  {
    // v8 (Phase U-2, the three labs larger): their stations keep their ids and settings, but every
    // pose moved, so a moved object's saved pose (a flask set down elsewhere) would stand somewhere
    // else: it goes home. A player in a lab scene stands at its hub door, its spawn (as in v6).
    from: 7,
    migrate: (data) => {
      const world = isRecord(data.world) ? data.world : {};
      const player = isRecord(data.player) ? data.player : {};
      const moved = (id: string) => PHASE_U2_ROOMS.some((room) => id.startsWith(`${room}/`));
      const spawn = typeof player.sceneId === 'string' ? PHASE_L_SPAWNS[player.sceneId] : undefined;
      return {
        ...data,
        player: spawn
          ? { ...player, position: [...spawn.position], yaw: spawn.yaw, pitch: 0 }
          : player,
        world: {
          ...world,
          objects: Object.fromEntries(
            Object.entries(isRecord(world.objects) ? world.objects : {}).filter(
              ([id]) => !moved(id),
            ),
          ),
        },
      };
    },
  },
  {
    // v9 (Phase V, the time of day): a v8 game had none; it continues at 08:00, a new game's hour.
    from: 8,
    migrate: (data) => ({
      ...data,
      world: { ...(isRecord(data.world) ? data.world : {}), clockS: V9_START_S },
    }),
  },
  {
    // v10 (Phase C-9, the player's own character): a v9 game was played as one of the cast, so it
    // has none; nothing else changed.
    from: 9,
    migrate: (data) => data,
  },
  {
    // v11 (Phase Y-5, the hub teacher's tests): a v10 player had no test paper and no mark.
    from: 10,
    migrate: (data) => ({
      ...data,
      progression: {
        ...(isRecord(data.progression) ? data.progression : {}),
        papers: [],
        scores: [],
      },
    }),
  },
  {
    // v12 (2026-11-14, the squads' lines by call): a v11 player had called no one yet.
    from: 11,
    migrate: (data) => ({
      ...data,
      progression: { ...(isRecord(data.progression) ? data.progression : {}), calls: {} },
    }),
  },
  {
    // v13 (Phase N1, the Physics wing one hall): every station moved as a whole, some to another
    // room (a new entity id, `phaseN1.ts`); the doors between the rooms are gone. A station keeps
    // its settings under its new id; what sat where on a bench, and moved objects' poses, belong to
    // no place any more (as in v6): cleared, objects home. What the player carries keeps its
    // placements' new ids. A player in the wing stands at its hub door, its spawn (unchanged).
    from: 12,
    migrate: (data) => {
      const world = isRecord(data.world) ? data.world : {};
      const player = isRecord(data.player) ? data.player : {};
      const inWing = (id: string) => PHASE_N1_ROOMS.some((room) => id.startsWith(`${room}/`));
      const renamed = (id: string) => PHASE_N1_IDS[id] ?? id;
      const states = isRecord(world.entityStates) ? world.entityStates : {};
      const inventory = isRecord(player.inventory) ? player.inventory : null;
      const stacks = inventory && Array.isArray(inventory.stacks) ? inventory.stacks : null;
      return {
        ...data,
        player: {
          ...player,
          ...(player.sceneId === 'physics-lab'
            ? { position: [-4, 0, 0], yaw: -1.5708, pitch: 0 }
            : {}),
          ...(inventory && stacks
            ? {
                inventory: {
                  ...inventory,
                  stacks: stacks.map((stack: unknown) =>
                    isRecord(stack) && Array.isArray(stack.placements)
                      ? {
                          ...stack,
                          placements: stack.placements
                            .filter(
                              (id: unknown) => typeof id !== 'string' || !PHASE_N1_REMOVED.has(id),
                            )
                            .map((id: unknown) => (typeof id === 'string' ? renamed(id) : id)),
                        }
                      : stack,
                  ),
                },
              }
            : {}),
        },
        world: {
          ...world,
          entityStates: Object.fromEntries(
            Object.entries(states)
              .filter(([id]) => !PHASE_N1_REMOVED.has(id))
              .map(([id, value]) => [
                renamed(id),
                inWing(id) && isRecord(value)
                  ? Object.fromEntries(Object.entries(value).filter(([key]) => !isBenchKey(key)))
                  : value,
              ]),
          ),
          containers: Object.fromEntries(
            Object.entries(isRecord(world.containers) ? world.containers : {}).map(([id, v]) => [
              renamed(id),
              v,
            ]),
          ),
          objects: Object.fromEntries(
            Object.entries(isRecord(world.objects) ? world.objects : {}).filter(
              ([id]) => !inWing(id),
            ),
          ),
        },
      };
    },
  },
  // v14 (Phase N1, the Chemistry hall).
  { from: 13, migrate: (data) => migrateChemistryHall(data) },
  // v15 (Phase N1, the Biology hall).
  { from: 14, migrate: (data) => biologyHall(data) },
  // v16 (Phase N7a, the free bench): the air track, Ohm's law's work mat and the lever pivot are
  // kept in stores and carried out. An older save keeps each where it stood on the O-bench (out of
  // its store, its pose saved), and Ohm's law's baseboard out of its stock (`phaseN7.ts`).
  {
    from: 15,
    migrate: (data) => ({
      ...data,
      world: placeBasesAsBefore(isRecord(data.world) ? data.world : {}),
    }),
  },
  // v17 (Phase N7b, the free bench): every other portable apparatus is kept in a store too. An older
  // save keeps each where it stood on its bench, and the baseboards that waited on the mats out of
  // their stock (`phaseN7.ts`).
  {
    from: 16,
    migrate: (data) => ({
      ...data,
      world: placeN7bBasesAsBefore(isRecord(data.world) ? data.world : {}),
    }),
  },
  // v18 (Phase N11, the Physics wing by topic room): the nine open stations moved, each to its own
  // bench in its topic's room, under the same placement ids (`phaseN11.ts`): their states follow,
  // what was set down by a bench moves with it, the rest goes home; a player in the wing stands at
  // its hub door with one notice. The 28 parked stations' states are left as they were.
  { from: 17, migrate: (data) => migrateWing(data) },
  // v19 (N11 phase 2a, 2026-12-14): Dynamics opens; its six stations, parked since v18 under the
  // old hall's ids, follow to `phys-dynamics` (`phaseN11Dynamics.ts`), their old places dropped.
  { from: 18, migrate: (data) => migrateDynamics(data) },
  // v20 (N11 phase 2b, 2026-12-15): Energy & Momentum opens; its two stations, parked since v18
  // under the old hall's ids, follow to `phys-energy` (`phaseN11Energy.ts`), their old places dropped.
  { from: 19, migrate: (data) => migrateEnergy(data) },
  // v21 (N11 phase 2b, 2026-12-15): Optics opens; its four stations, parked since v18 under
  // `waves-optics/*`, follow to `phys-optics` (`phaseN11Optics.ts`), their old places dropped.
  { from: 20, migrate: (data) => migrateOptics(data) },
  // v22 (N11 phase 2b, 2026-12-15): Fluids, Heat & Gases opens; its six stations, parked since v18
  // under the old hall's ids, follow to `phys-matter` (`phaseN11Matter.ts`), their old places dropped.
  { from: 21, migrate: (data) => migrateMatter(data) },
  // v23 (N11 phase 3, 2026-12-15): Oscillations & Waves opens; its six stations, parked since v18
  // under the old hall's ids, follow to `phys-waves` (the ripple tank to its darkroom
  // `phys-ripple-booth`: `phaseN11Waves.ts`), their old places dropped.
  { from: 22, migrate: (data) => migrateWaves(data) },
  // v24 (N11 phase 4, 2026-12-15): Magnetism & Nuclear opens; its four stations, parked since v18
  // under the old hall's ids, follow to `phys-magnetism` (`phaseN11Magnetism.ts`), old places dropped.
  { from: 23, migrate: (data) => migrateMagnetism(data) },
];

/**
 * Phase N1 (Chemistry): the Chemistry Lab and its practice room became one hall (room
 * `chemistry-lab`). A practice-room entity keeps its placement id in the hall's room
 * (`chemistry-annex/ph` → `chemistry-lab/ph`): its states (and any state naming it), its
 * contents and a carried stack's placements follow it; what the hall dropped (the door between the
 * rooms, the east island and its stools) goes. Every pose in the hall moved, so a moved object
 * there goes home and a player in the scene stands at its hub door, its spawn (as in v8). A
 * migration is a snapshot of the change it crosses: the rooms and ids are named as they were.
 */
export function migrateChemistryHall(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const renamed = (id: string): string | null => {
    if (id.startsWith(`${CHEMISTRY_ANNEX}/`))
      return CHEMISTRY_LAB + id.slice(CHEMISTRY_ANNEX.length);
    return CHEMISTRY_HALL_DROPPED.some((gone) => id === gone || id.startsWith(`${gone}/`))
      ? null
      : id;
  };
  const rekey = (record: unknown, value: (v: unknown) => unknown = (v) => v) =>
    Object.fromEntries(
      Object.entries(isRecord(record) ? record : {}).flatMap(([id, v]) => {
        const to = renamed(id);
        return to === null ? [] : [[to, value(v)]];
      }),
    );
  const states = (record: unknown) =>
    isRecord(record)
      ? Object.fromEntries(
          Object.entries(record).flatMap(([key, v]) => {
            if (typeof v !== 'string') return [[key, v]];
            const to = renamed(v);
            return to === null ? [] : [[key, to]];
          }),
        )
      : record;
  const inHall = (id: string) =>
    id.startsWith(`${CHEMISTRY_LAB}/`) || id.startsWith(`${CHEMISTRY_ANNEX}/`);
  const inventory = isRecord(player.inventory) ? player.inventory : undefined;
  const stacks = Array.isArray(inventory?.stacks) ? inventory.stacks : undefined;
  const spawn = PHASE_L_SPAWNS[CHEMISTRY_LAB];
  return {
    ...data,
    player: {
      ...player,
      ...(player.sceneId === CHEMISTRY_LAB && spawn
        ? { position: [...spawn.position], yaw: spawn.yaw, pitch: 0 }
        : {}),
      ...(inventory && stacks
        ? {
            inventory: {
              ...inventory,
              stacks: stacks.map((stack: unknown) =>
                isRecord(stack) && Array.isArray(stack.placements)
                  ? {
                      ...stack,
                      placements: stack.placements.flatMap((id: unknown) => {
                        const to = typeof id === 'string' ? renamed(id) : id;
                        return to === null ? [] : [to];
                      }),
                    }
                  : stack,
              ),
            },
          }
        : {}),
    },
    world: {
      ...world,
      entityStates: rekey(world.entityStates, states),
      containers: rekey(world.containers),
      objects: Object.fromEntries(
        Object.entries(isRecord(world.objects) ? world.objects : {}).filter(([id]) => !inHall(id)),
      ),
    },
  };
}

/** The Chemistry Lab's rooms before Phase N1 (v13): the lab and its practice room. */
const CHEMISTRY_LAB = 'chemistry-lab';
const CHEMISTRY_ANNEX = 'chemistry-annex';
/** The entities Phase N1 took out of the Chemistry Lab (v14). */
const CHEMISTRY_HALL_DROPPED = [
  'chemistry-lab/door-annex-frame',
  'chemistry-lab/door-annex-leaf-a',
  'chemistry-lab/door-annex-leaf-b',
  'chemistry-lab/island-east',
  'chemistry-lab/stool-5',
  'chemistry-lab/stool-6',
  'chemistry-lab/stool-7',
  'chemistry-lab/stool-8',
];

/**
 * The practice room's tables that moved into the Biology hall in Phase N1 (all but the seedlings',
 * which stay in the greenhouse, the practice room's id). A snapshot of that change.
 */
const BIOLOGY_HALL_TABLES = [
  'division-table',
  'gene-table',
  'drift-table',
  'growth-table',
  'meadow-table',
  'agar-table',
  'cell-table',
  'yeast-table',
  'heart-table',
  'dna-table',
  'karyotype-table',
];

/** An entity id under its Phase N1 (Biology) id: a moved table's parts change room. */
function biologyHallId(id: string): string {
  const [room, placement = ''] = id.split('/', 2);
  if (room !== 'biology-annex') return id;
  const moved = BIOLOGY_HALL_TABLES.some((t) => placement === t || placement.startsWith(`${t}-`));
  return moved ? `biology-lab/${placement}` : id;
}

/**
 * v15 (Phase N1, the Biology hall): the lab and its practice room became one hall and a
 * greenhouse. The moved tables keep their settings under their new ids (entity states, container
 * contents, what the player carries); every pose in the two rooms moved, so a moved object goes
 * home; a player in the Biology scene stands at its hub door, its spawn (a snapshot, as in v6).
 */
function biologyHall(data: Record<string, unknown>): Record<string, unknown> {
  const world = isRecord(data.world) ? data.world : {};
  const player = isRecord(data.player) ? data.player : {};
  const inBiology = (id: string) =>
    id.startsWith('biology-lab/') || id.startsWith('biology-annex/');
  const rekey = (value: unknown) =>
    Object.fromEntries(
      Object.entries(isRecord(value) ? value : {}).map(([id, v]) => [biologyHallId(id), v]),
    );
  const inventory = isRecord(player.inventory) ? player.inventory : undefined;
  const stacks = inventory && Array.isArray(inventory.stacks) ? inventory.stacks : undefined;
  return {
    ...data,
    player: {
      ...player,
      ...(player.sceneId === 'biology-lab'
        ? { position: [...BIOLOGY_HALL_SPAWN.position], yaw: BIOLOGY_HALL_SPAWN.yaw, pitch: 0 }
        : {}),
      ...(inventory && stacks
        ? {
            inventory: {
              ...inventory,
              stacks: stacks.map((stack: unknown) =>
                isRecord(stack) && Array.isArray(stack.placements)
                  ? { ...stack, placements: stack.placements.map((p) => biologyHallId(String(p))) }
                  : stack,
              ),
            },
          }
        : {}),
    },
    world: {
      ...world,
      entityStates: rekey(world.entityStates),
      containers: rekey(world.containers),
      objects: Object.fromEntries(
        Object.entries(isRecord(world.objects) ? world.objects : {}).filter(
          ([id]) => !inBiology(id),
        ),
      ),
    },
  };
}

/** The Biology scene's spawn by its hub door at v15 (scenes.json). */
const BIOLOGY_HALL_SPAWN = { position: [4, 0, 0], yaw: 1.5708 } as const;

/** A new game's time of day when v9 came (08:00 of a 900 s day): a snapshot, as migrations are. */
const V9_START_S = 300;

/** The rooms Phase U-2 made larger or moved with them (v8). */
const PHASE_U2_ROOMS = [
  'physics-lab',
  'projectile-range',
  'pendulum-bay',
  'waves-optics',
  'chemistry-lab',
  'biology-lab',
];

/** The Physics wing's rooms in v6, before Phase T-1a rebuilt it. */
const PHYSICS_WING_ROOMS = ['physics-lab', 'projectile-range', 'pendulum-bay'];

/** The rooms Phase L moved things in (v6): the three labs, the Physics Lab's range and bay. */
const PHASE_L_ROOMS = [
  'physics-lab',
  'projectile-range',
  'pendulum-bay',
  'chemistry-lab',
  'biology-lab',
];
/** Each lab scene's spawn in v6 (scenes.json), by its hub door. */
const PHASE_L_SPAWNS: Readonly<Record<string, { position: number[]; yaw: number }>> = {
  'physics-lab': { position: [-4, 0, 0], yaw: -1.5708 },
  'chemistry-lab': { position: [0, 0, 3], yaw: 0 },
  'biology-lab': { position: [4, 0, 0], yaw: 1.5708 },
};
/** A station's bench state (StationSystem), not its configuration (`param.*`). */
const isBenchKey = (key: string) =>
  ['seat', 'clamp', 'clampRaised', 'tapOpen', 'loaded', 'run'].includes(key) ||
  key.startsWith('setup.');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Upgrades raw save JSON step by step to `target`. Saves from a newer game are rejected. */
export function migrateSave(
  raw: unknown,
  migrations: readonly SaveMigration[],
  target: number,
  texts: Texts = ENGLISH,
): Result<Record<string, unknown>> {
  if (!isRecord(raw) || typeof raw.version !== 'number' || !Number.isInteger(raw.version)) {
    return fail(texts.ui('save.noVersion', 'Save has no valid version number'));
  }
  let version = raw.version;
  if (version > target) {
    return fail(
      texts.ui(
        'save.tooNew',
        'Save version {version} is newer than this game supports ({target})',
        {
          version,
          target,
        },
      ),
    );
  }
  let data: Record<string, unknown> = raw;
  while (version < target) {
    const migration = migrations.find((m) => m.from === version);
    if (!migration) {
      return fail(
        texts.ui('save.noMigration', 'No migration from save version {version}', { version }),
      );
    }
    data = { ...migration.migrate(data), version: version + 1 };
    version++;
  }
  return ok(data);
}

export function parseSave(
  text: string,
  migrations: readonly SaveMigration[] = SAVE_MIGRATIONS,
  texts: Texts = ENGLISH,
): Result<SaveData> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(texts.ui('save.notJson', 'Save is not valid JSON'));
  }
  const migrated = migrateSave(raw, migrations, SAVE_VERSION, texts);
  if (!migrated.ok) return migrated;
  const parsed = SaveDataSchema.safeParse(migrated.value);
  if (!parsed.success) {
    const issues = formatIssues(parsed.error, 'save').join('\n');
    return fail(texts.ui('save.invalid', 'Save data is invalid:\n{issues}', { issues }));
  }
  return ok(parsed.data);
}
