import { describe, expect, it } from 'vitest';
import { EventBus } from '../core/EventBus';
import type { GameEvents } from '../game/GameEvents';
import { createGameState, type ObjectPose } from '../game/GameState';
import { captureLogger } from '../game/testing';
import {
  PHASE_N7_BASES,
  PHASE_N7_STOCKED,
  PHASE_N7B_BASES,
  PHASE_N7B_STOCKED,
  placeAllBasesAsBefore,
} from './phaseN7';
import { migrateWing, renamedN11 } from './phaseN11';
import { migrateDynamics } from './phaseN11Dynamics';
import { migrateEnergy } from './phaseN11Energy';
import { migrateOptics } from './phaseN11Optics';
import { migrateMatter } from './phaseN11Matter';
import { migrateWaves } from './phaseN11Waves';
import { migrateMagnetism } from './phaseN11Magnetism';
import {
  migrateSave,
  parseSave,
  SAVE_MIGRATIONS,
  SAVE_VERSION,
  type SaveData,
  type SaveMigration,
} from './saveData';
import { applySave, MemorySaveStorage, SaveSystem } from './SaveSystem';
import { loadGraphicsQuality } from './settings';
import { CharacterDefinitionSchema, CUSTOM_ID } from '../gameplay/character';

const KEY = 'simlab.save.slot';
const FLASK = 'chemistry-lab/flask-50';
const MID_FILL = {
  contents: { 'stock-20': 5000, water: 21000 },
  temperatureC: 20,
  closed: false,
  mixed: false,
};
const POSE = { position: [1.5, 0.95, -2.25], rotation: [0, 0.3826834, 0, 0.9238795] };
/** Each lab's spawn by its hub door (scenes.json), where the v6 migration puts a lab's player. */
const PHYSICS_DOOR = { position: [-4, 0, 0], yaw: -1.5708, pitch: 0 };
const CHEMISTRY_DOOR = { position: [0, 0, 3], yaw: 0, pitch: 0 };
const CARRIED = {
  slot: 2,
  item: 'projectile-ball',
  placements: ['physics-lab/ball-1', 'physics-lab/ball-3'],
};

function setup() {
  const { log, entries } = captureLogger();
  const storage = new MemorySaveStorage();
  const state = createGameState();
  state.session = { phase: 'playing', sceneId: 'physics-lab', paused: false };
  state.player.characterId = 'researcher-male';
  state.player.position = [1, 0, -2];
  state.player.yaw = 0.25;
  state.world.entityStates = { 'physics-lab/lamp': { active: true } };
  state.progression.completedExperiments = ['free-fall'];
  state.player.equipment = ['lab-coat'];
  state.player.inventory = { stacks: [structuredClone(CARRIED)], selected: 2 };
  state.progression.procedures = {
    'cleanroom-entry': { completed: ['read-rules'], entered: false },
  };
  state.world.containers = { [FLASK]: structuredClone(MID_FILL) };
  state.world.objects = { [FLASK]: structuredClone(POSE) as ObjectPose };
  const events = new EventBus<GameEvents>(log);
  const saves = new SaveSystem({
    storage,
    state,
    events,
    log,
    now: () => new Date('2026-10-20T00:00:00Z'),
  });
  return { storage, state, saves, events, entries };
}

/**
 * A save as an older one is upgraded to the current version: each portable base where it stood on
 * its bench, out of its store, and the baseboards out of their stock (Phases N7a and N7b,
 * `phaseN7.ts`), then the wing rebuilt by topic room (Phase N11, `phaseN11.ts`: the open stations
 * under their new ids), then each topic room as it opened, its stations under their new ids
 * (`phaseN11Dynamics.ts`, `phaseN11Energy.ts`, `phaseN11Optics.ts`, `phaseN11Matter.ts`,
 * `phaseN11Waves.ts`, `phaseN11Magnetism.ts`).
 */
const ROOMS_OPENED = [
  ...[migrateDynamics, migrateEnergy, migrateOptics, migrateMatter, migrateWaves],
  migrateMagnetism,
];
const upgradeWing = (data: Record<string, unknown>) =>
  ROOMS_OPENED.reduce((d, migrate) => migrate(d), migrateWing(data));
const asBefore = <T extends { world: object }>(save: T): T =>
  upgradeWing({
    ...save,
    world: placeAllBasesAsBefore(save.world as Record<string, unknown>),
  }) as unknown as T;
/** A world as an older save's is upgraded to the current version (asBefore's world alone). */
const worldAsBefore = (world: Record<string, unknown>) =>
  upgradeWing({ world: placeAllBasesAsBefore(world) }).world as {
    entityStates: Record<string, unknown>;
    objects: Record<string, unknown>;
  };
/** Upgrades raw save data to `version` only (one migration step tested on its own). */
function upgradeTo(raw: object, version: number) {
  const done = migrateSave(raw, SAVE_MIGRATIONS, version);
  if (!done.ok) throw new Error(done.error);
  return done.value as unknown as SaveData;
}

describe('SaveSystem', () => {
  it('round-trips the persistent parts of the game state', () => {
    const { saves, events } = setup();
    const saved: string[] = [];
    events.subscribe('GameSaved', ({ slot }) => saved.push(slot));
    expect(saves.save('slot').ok).toBe(true);
    expect(saved).toEqual(['slot']);

    const loaded = saves.load('slot');
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value).toEqual({
      version: SAVE_VERSION,
      savedAt: '2026-10-20T00:00:00.000Z',
      player: {
        characterId: 'researcher-male',
        sceneId: 'physics-lab',
        position: [1, 0, -2],
        yaw: 0.25,
        pitch: 0,
        equipment: ['lab-coat'],
        inventory: { stacks: [CARRIED], selected: 2 },
      },
      world: {
        clockS: 300, // v9: the time of day, a new game's 08:00
        entityStates: { 'physics-lab/lamp': { active: true } },
        containers: { [FLASK]: MID_FILL },
        objects: { [FLASK]: POSE },
      },
      progression: {
        completedExperiments: ['free-fall'],
        procedures: { 'cleanroom-entry': { completed: ['read-rules'], entered: false } },
        tasks: { active: null, done: [] },
        papers: [],
        scores: [],
        calls: {},
      },
    });

    const fresh = createGameState();
    applySave(fresh, loaded.value);
    // v4: contents exact (integer µL by material, no concentration), poses as saved.
    expect(fresh.world.containers).toEqual({ [FLASK]: MID_FILL });
    expect(fresh.world.objects).toEqual({ [FLASK]: POSE });
    expect(fresh.player.position).toEqual([1, 0, -2]);
    expect(fresh.world.entityStates).toEqual({ 'physics-lab/lamp': { active: true } });
    expect(fresh.player.equipment).toEqual(['lab-coat']);
    expect(fresh.player.inventory).toEqual({ stacks: [CARRIED], selected: 2 });
    expect(fresh.progression.procedures).toEqual({
      'cleanroom-entry': { completed: ['read-rules'], entered: false },
    });
  });

  it('keeps the one-time hints seen (the assembly coach, 2026-12-04); a save without them saw none', () => {
    const { saves, state } = setup();
    expect(saves.capture().progression.seen).toBeUndefined(); // none seen: the save as before
    state.progression.seen.push('assembly.coach');
    const data = saves.capture();
    expect(data.progression.seen).toEqual(['assembly.coach']);
    const fresh = createGameState();
    applySave(fresh, data);
    expect(fresh.progression.seen).toEqual(['assembly.coach']);
    const older = { ...data.progression };
    delete older.seen;
    applySave(fresh, { ...data, progression: older });
    expect(fresh.progression.seen).toEqual([]);
  });

  it('keeps a set-down piece’s pose in world.objects beside the containers’ (2026-12-04): no version step', () => {
    const { saves, state } = setup();
    const piece = 'physics-lab/ohm-leads';
    const lying: ObjectPose = { position: [5.45, 0.02, 4.5], rotation: [0, 0.6, 0, 0.8] };
    state.world.entityStates[piece] = { 'stock.out': true };
    state.world.objects[piece] = lying;
    expect(saves.save('slot').ok).toBe(true);
    const loaded = saves.load('slot');
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.version).toBe(SAVE_VERSION);
    expect(loaded.value.world.objects).toEqual({ [FLASK]: POSE, [piece]: lying });
    const fresh = createGameState();
    applySave(fresh, loaded.value);
    expect(fresh.world.objects[piece]).toEqual(lying);
    expect(fresh.world.entityStates[piece]).toEqual({ 'stock.out': true });
  });

  it('keeps copies of what the player carries, never the live stacks', () => {
    const { saves, state } = setup();
    const data = saves.capture();
    state.player.inventory.stacks[0]?.placements.pop();
    state.player.inventory.selected = 0;
    expect(data.player.inventory).toEqual({ stacks: [CARRIED], selected: 2 });
    const fresh = createGameState();
    applySave(fresh, data);
    fresh.player.inventory.stacks[0]?.placements.push('projectile-range/ball-2');
    expect(data.player.inventory.stacks[0]?.placements).toEqual(CARRIED.placements);
  });

  it('keeps the player’s own character with a game played as it (v10), and none otherwise', () => {
    const { saves, state } = setup();
    expect(saves.capture().player.custom).toBeUndefined();
    const own = CharacterDefinitionSchema.parse({
      id: CUSTOM_ID,
      displayName: 'Phú',
      gender: 'unspecified',
      appearance: { heightM: 1.81, skinTone: '#e3b48c', hairColor: '#3a6fd8', hair: 'spiky' },
      outfit: { default: 'lab-coat' },
      profile: { pose: 'peace', seat: 8, coat: false },
    });
    state.player.characterId = CUSTOM_ID;
    state.player.custom = own;
    expect(saves.save('slot').ok).toBe(true);
    const loaded = saves.load('slot');
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.value.player.custom).toEqual(own);
    const fresh = createGameState();
    applySave(fresh, loaded.value);
    expect(fresh.player.custom).toEqual(own);
  });

  it('upgrades a version 9 save unchanged but for its version and the Chemistry hall (v10: no own character; v11: no paper; v14: the flask home)', () => {
    const { saves } = setup();
    const v9 = { ...saves.capture(), version: 9 };
    const parsed = parseSave(JSON.stringify(v9));
    if (!parsed.ok) throw new Error(parsed.error);
    // v13: a player in the Physics wing stands at its hub door (every pose there moved); v14:
    // every pose in the Chemistry hall moved too, so the flask set down there goes home.
    expect(parsed.value).toEqual(
      asBefore({
        ...v9,
        version: SAVE_VERSION,
        player: { ...v9.player, ...PHYSICS_DOOR },
        world: { ...v9.world, objects: {} },
      }),
    );
    expect(parsed.value.player.custom).toBeUndefined();
  });

  it('upgrades a version 10 save with no test paper and no mark (v11)', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v10 = {
      ...data,
      version: 10,
      progression: {
        completedExperiments: data.progression.completedExperiments,
        procedures: data.progression.procedures,
        tasks: data.progression.tasks,
      },
    };
    const parsed = parseSave(JSON.stringify(v10));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(parsed.value.progression.papers).toEqual([]);
    expect(parsed.value.progression.scores).toEqual([]);
  });

  it('upgrades a version 11 save with no call made to a squad yet (v12)', () => {
    const { saves } = setup();
    const data = saves.capture();
    const progression: Partial<typeof data.progression> = { ...data.progression };
    delete progression.calls;
    const v11 = { ...data, version: 11, progression };
    const parsed = parseSave(JSON.stringify(v11));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(parsed.value.progression.calls).toEqual({});
  });

  it('upgrades a version 12 save to the Physics hall (v13): ids renamed, doors gone, at its door', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v12 = {
      ...data,
      version: 12,
      player: {
        ...data.player,
        position: [3, 0, 12],
        yaw: 1,
        inventory: {
          stacks: [{ slot: 0, item: 'projectile-ball', placements: ['projectile-range/ball-2'] }],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'projectile-range/launcher': { 'param.velocity': 9, loaded: 'projectile-range/ball-1' },
          'physics-lab/tower': { 'param.height': 2 },
          'physics-lab/door-range-leaf-a': { open: true },
          'chemistry-lab/light-switch': { lightsOff: true },
        },
        objects: { 'projectile-range/ball-3': POSE, [FLASK]: POSE },
      },
    };
    const parsed = parseSave(JSON.stringify(v12));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(player).toMatchObject(PHYSICS_DOOR);
    expect(player.inventory.stacks[0]?.placements).toEqual(['phys-kinematics/ball-2']); // v18: in Kinematics
    expect(world.entityStates).toEqual(
      worldAsBefore({
        entityStates: {
          'physics-lab/launcher': { 'param.velocity': 9 }, // settings kept, the bench cleared
          'pendulum-bay/tower': { 'param.height': 2 },
          'chemistry-lab/light-switch': { lightsOff: true },
        },
      }).entityStates,
    );
    // The wing's moved objects go home (v13), and the Chemistry hall's (v14: the flask); the N7a
    // and N7b bases stand where they stood (v16, v17), the open stations' moved with their benches
    // into their topic rooms (v18).
    expect(Object.keys(world.objects)).toEqual(Object.keys(worldAsBefore({}).objects));
    expect(world.entityStates['phys-kinematics/launcher']).toMatchObject({ 'param.velocity': 9 });
  });

  it('upgrades a version 13 save (Phase N1): the practice room’s entities in the Chemistry hall, poses home, at its door', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v13 = {
      ...data,
      version: 13,
      player: {
        ...data.player,
        sceneId: 'chemistry-lab',
        position: [-24, 0, -2], // in the practice room, gone
        yaw: 1,
        pitch: -0.2,
        inventory: {
          stacks: [
            { slot: 1, item: 'lab-stool', placements: ['chemistry-lab/stool-5'] },
            { ...CARRIED, placements: ['chemistry-annex/ph', 'physics-lab/lamp'] },
          ],
          selected: 1,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'chemistry-annex/ph': { 'param.concentration': 0.01, run: 'chemistry-annex/ph' },
          'chemistry-annex/galvanic-monitor': { viewed: true },
          'chemistry-lab/titration': {
            'param.baseConcentration': 0.1,
            clamp: 'chemistry-lab/burette',
          },
          'chemistry-lab/door-annex-leaf-a': { open: true },
          'chemistry-lab/light-switch': { lightsOff: true, near: 'chemistry-lab/island-east' },
          'physics-lab/lamp': { active: true },
        },
        containers: { [FLASK]: MID_FILL, 'chemistry-annex/beaker': MID_FILL },
        objects: { [FLASK]: POSE, 'chemistry-annex/beaker': POSE, 'physics-lab/lamp': POSE },
      },
    };
    const parsed = parseSave(JSON.stringify(v13));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v13,
        version: SAVE_VERSION,
        player: {
          ...v13.player,
          ...CHEMISTRY_DOOR, // its hub door: every pose in the hall moved
          inventory: {
            stacks: [
              { slot: 1, item: 'lab-stool', placements: [] },
              { ...CARRIED, placements: ['chemistry-lab/ph', 'physics-lab/lamp'] },
            ],
            selected: 1,
          },
        },
        world: {
          ...v13.world,
          entityStates: {
            'chemistry-lab/ph': { 'param.concentration': 0.01, run: 'chemistry-lab/ph' },
            'chemistry-lab/galvanic-monitor': { viewed: true },
            'chemistry-lab/titration': {
              'param.baseConcentration': 0.1,
              clamp: 'chemistry-lab/burette',
            },
            'chemistry-lab/light-switch': { lightsOff: true }, // a state naming what went goes with it
            'physics-lab/lamp': { active: true },
          },
          containers: { [FLASK]: MID_FILL, 'chemistry-lab/beaker': MID_FILL },
          objects: { 'physics-lab/lamp': POSE },
        },
      }),
    );
    // Elsewhere the player stays where they were.
    const hub = parseSave(
      JSON.stringify({ ...v13, player: { ...v13.player, sceneId: 'simlab-hub' } }),
    );
    if (!hub.ok) throw new Error(hub.error);
    expect(hub.value.player.position).toEqual([-24, 0, -2]);
  });

  it('keeps the calls made to each squad (v12)', () => {
    const { saves, state } = setup();
    state.progression.calls = { 'fire-squad': 3, 'police-squad': 1 };
    expect(saves.save('slot').ok).toBe(true);
    const loaded = saves.load('slot');
    if (!loaded.ok) throw new Error(loaded.error);
    const fresh = createGameState();
    applySave(fresh, loaded.value);
    expect(fresh.progression.calls).toEqual({ 'fire-squad': 3, 'police-squad': 1 });
  });

  it('keeps test papers, their answers and marks, and the scores (v11)', () => {
    const { saves, state } = setup();
    state.progression.papers = [
      {
        id: 'paper-1',
        number: 1,
        teacher: 'teacher',
        request: {
          experiments: ['free-fall'],
          count: 2,
          types: ['choice', 'true-false'],
          levels: ['apply'],
          seed: 7,
        },
        items: [
          { experiment: 'free-fall', question: 'moon-time', order: [2, 0, 3, 1] },
          { experiment: 'free-fall', question: 'statements-jupiter', order: [] },
        ],
        answers: [1, [true, null, false, true]],
        crossed: [[3], [2]],
        marked: { points: 0.75, max: 1.25, score: 6 },
        writtenAtS: 412,
      },
    ];
    state.progression.scores = [
      { paper: 1, experiments: ['free-fall'], points: 0.75, max: 1.25, score: 6 },
    ];
    const json = JSON.stringify(saves.capture());
    const parsed = parseSave(json);
    if (!parsed.ok) throw new Error(parsed.error);
    const fresh = createGameState();
    applySave(fresh, parsed.value);
    expect(fresh.progression.papers).toEqual(state.progression.papers);
    expect(fresh.progression.scores).toEqual(state.progression.scores);
    expect(fresh.progression.papers).not.toBe(state.progression.papers);
  });

  it('saves a copy, not live references', () => {
    const { saves, state } = setup();
    const data = saves.capture();
    state.player.position[0] = 99;
    state.world.entityStates['physics-lab/lamp'] = { active: false };
    expect(data.player.position[0]).toBe(1);
    expect(data.world.entityStates['physics-lab/lamp']).toEqual({ active: true });
  });

  it('refuses to save without a game in progress', () => {
    const { saves, state } = setup();
    state.player.characterId = null;
    const result = saves.save('slot');
    expect(result.ok).toBe(false);
  });

  it('falls back to the backup when the primary save is damaged', () => {
    const { saves, storage, state, entries } = setup();
    saves.save('slot');
    state.player.position = [3, 0, 3];
    saves.save('slot'); // previous good save becomes the backup
    storage.write(KEY, '{"version":1,"player":'); // damaged primary
    const loaded = saves.load('slot');
    expect(loaded.ok && loaded.value.player.position).toEqual([1, 0, -2]);
    expect(entries.some((e) => e.level === 'warn' && e.message.includes('backup'))).toBe(true);
  });

  it('does not let a damaged save overwrite a good backup', () => {
    const { saves, storage } = setup();
    saves.save('slot');
    saves.save('slot');
    const goodBackup = storage.read(`${KEY}.backup`);
    storage.write(KEY, 'garbage');
    saves.save('slot');
    expect(storage.read(`${KEY}.backup`)).toBe(goodBackup);
  });

  it('reports missing saves and unreadable storage', () => {
    const { saves, storage } = setup();
    expect(saves.load('slot')).toEqual({ ok: false, error: 'No saved game' });
    storage.read = () => {
      throw new Error('SecurityError');
    };
    expect(saves.load('slot')).toEqual({
      ok: false,
      error: 'Save storage is not readable: SecurityError',
    });
    expect(saves.hasSave('slot')).toBe(false);
  });
});

describe('graphics quality: Ultra removed (2026-12-14)', () => {
  it('loads a stored "ultra" (or the old "max") as high, quietly, and rewrites it', () => {
    for (const [key, value] of [
      ['simlab.settings.graphics', 'ultra'],
      ['simlab.settings.graphicsQuality', 'max'],
    ] as const) {
      const storage = new MemorySaveStorage();
      storage.write(key, value);
      const { log, entries } = captureLogger();
      expect(loadGraphicsQuality(storage, log), value).toBe('high');
      expect(storage.read('simlab.settings.graphics'), value).toBe('high');
      expect(
        entries.filter((e) => e.level === 'warn'),
        value,
      ).toEqual([]);
    }
  });

  it('still refuses what it never offered, falling back to medium', () => {
    const storage = new MemorySaveStorage();
    storage.write('simlab.settings.graphics', 'extreme');
    const { log, entries } = captureLogger();
    expect(loadGraphicsQuality(storage, log)).toBe('medium');
    expect(entries.some((e) => e.level === 'warn')).toBe(true);
  });
});

describe('save versioning', () => {
  const v2: SaveMigration = { from: 1, migrate: (d) => ({ ...d, renamed: d.old, old: undefined }) };
  const v3: SaveMigration = { from: 2, migrate: (d) => ({ ...d, added: true }) };

  it('upgrades step by step through every migration', () => {
    const result = migrateSave({ version: 1, old: 'x' }, [v3, v2], 3);
    expect(result).toEqual({
      ok: true,
      value: { version: 3, renamed: 'x', old: undefined, added: true },
    });
  });

  it('rejects saves with a gap in the migration chain, a newer version, or no version', () => {
    expect(migrateSave({ version: 1 }, [v3], 3)).toEqual({
      ok: false,
      error: 'No migration from save version 1',
    });
    expect(migrateSave({ version: 4 }, [], 3).ok).toBe(false);
    expect(migrateSave({ version: '1' }, [], 3)).toEqual({
      ok: false,
      error: 'Save has no valid version number',
    });
    expect(migrateSave([], [], 3).ok).toBe(false);
  });

  it('upgrades a version 1 save (Phases 1–4): nothing worn, no procedure started', () => {
    const v1 = {
      version: 1,
      savedAt: '2026-10-20T00:00:00.000Z',
      player: {
        characterId: 'researcher-female',
        sceneId: 'cleanroom-corridor',
        position: [0, 0, -5],
        yaw: 0,
        pitch: 0,
      },
      world: { entityStates: { 'preparation-room/cabinet': { open: true } } },
      progression: { completedExperiments: ['free-fall'] },
    };
    const parsed = parseSave(JSON.stringify(v1));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v1,
        version: SAVE_VERSION,
        player: { ...v1.player, equipment: [], inventory: { stacks: [], selected: 0 } },
        world: { ...v1.world, containers: {}, objects: {}, clockS: 300 },
        progression: {
          completedExperiments: ['free-fall'],
          procedures: {},
          tasks: { active: null, done: [] },
          papers: [],
          scores: [],
          calls: {},
        },
      }),
    );
  });

  it('upgrades a version 2 save: nothing carried, everything else as it was', () => {
    const v2 = {
      version: 2,
      savedAt: '2026-10-20T00:00:00.000Z',
      player: {
        characterId: 'researcher-male',
        sceneId: 'physics-lab',
        position: [-3.85, 0, 7],
        yaw: 1.2,
        pitch: -0.1,
        equipment: ['lab-coat'],
      },
      world: { entityStates: { 'projectile-range/launcher': { 'param.angle': 30 } } },
      progression: {
        completedExperiments: ['projectile-motion'],
        procedures: { 'cleanroom-entry': { completed: ['read-rules'], entered: true } },
      },
    };
    const parsed = parseSave(JSON.stringify(v2));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(SAVE_VERSION).toBe(24);
    expect(parsed.value).toEqual(
      asBefore({
        ...v2,
        version: SAVE_VERSION,
        player: {
          ...v2.player,
          ...PHYSICS_DOOR, // v6: a player inside a lab stands at its hub door
          inventory: { stacks: [], selected: 0 },
        },
        // v7: the Physics wing rebuilt, its stations' settings reset
        world: { entityStates: {}, containers: {}, objects: {}, clockS: 300 },
        progression: {
          ...v2.progression,
          tasks: { active: null, done: [] },
          papers: [],
          scores: [],
          calls: {},
        },
      }),
    );
  });

  it('upgrades a version 3 save: no container moved or filled, everything else as it was', () => {
    const v3 = {
      version: 3,
      savedAt: '2026-10-31T00:00:00.000Z',
      player: {
        characterId: 'researcher-female',
        sceneId: 'chemistry-lab',
        position: [2, 0, 1],
        yaw: 0.5,
        pitch: 0,
        equipment: ['lab-coat', 'goggles'],
        inventory: { stacks: [structuredClone(CARRIED)], selected: 2 },
      },
      world: { entityStates: { 'chemistry-lab/titration': { 'param.baseConcentration': 0.1 } } },
      progression: { completedExperiments: ['free-fall'], procedures: {} },
    };
    const parsed = parseSave(JSON.stringify(v3));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v3,
        version: SAVE_VERSION,
        player: { ...v3.player, ...CHEMISTRY_DOOR },
        world: { ...v3.world, containers: {}, objects: {}, clockS: 300 },
        progression: {
          ...v3.progression,
          tasks: { active: null, done: [] },
          papers: [],
          scores: [],
          calls: {},
        },
      }),
    );
  });

  it('upgrades a version 4 save: no guided task followed or finished, everything else as it was', () => {
    const v4 = {
      version: 4,
      savedAt: '2026-11-02T00:00:00.000Z',
      player: {
        characterId: 'researcher-male',
        sceneId: 'chemistry-lab',
        position: [0.2, 0, -0.79],
        yaw: 0,
        pitch: -0.5,
        equipment: [],
        inventory: { stacks: [], selected: 0 },
      },
      world: {
        entityStates: { 'chemistry-lab/light-switch': { lightsOff: true } },
        containers: { [FLASK]: MID_FILL },
        objects: { [FLASK]: POSE },
      },
      progression: { completedExperiments: ['dilution'], procedures: {} },
    };
    const parsed = parseSave(JSON.stringify(v4));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v4,
        version: SAVE_VERSION,
        player: { ...v4.player, ...CHEMISTRY_DOOR },
        world: { ...v4.world, objects: {}, clockS: 300 }, // v6: the flask goes home, still holding what it held
        progression: {
          ...v4.progression,
          tasks: { active: null, done: [] },
          papers: [],
          scores: [],
          calls: {},
        },
      }),
    );
  });

  it('upgrades a version 5 save (Phase L): in the labs, glass home, benches cleared, at the door', () => {
    const v5 = {
      version: 5,
      savedAt: '2026-11-03T00:00:00.000Z',
      player: {
        characterId: 'researcher-female',
        sceneId: 'biology-lab',
        position: [-1, 0, 1],
        yaw: 2,
        pitch: -0.4,
        equipment: ['lab-coat'],
        inventory: { stacks: [structuredClone(CARRIED)], selected: 1 },
      },
      world: {
        entityStates: {
          'chemistry-lab/titration': {
            'param.baseConcentration': 0.1,
            clamp: 'chemistry-lab/burette',
            clampRaised: true,
            'setup.fill-burette': true,
          },
          'chemistry-lab/burette': { tapOpen: true, seat: 'chemistry-lab/titration/clamp' },
          'projectile-range/launcher': { 'param.angle': 30, loaded: 'projectile-range/ball-1' },
          'chemistry-lab/light-switch': { lightsOff: true },
          'preparation-room/cabinet': { open: true, seat: 'kept' }, // not a lab: as it was
        },
        containers: { [FLASK]: MID_FILL },
        objects: { [FLASK]: POSE, 'preparation-room/beaker': POSE },
      },
      progression: {
        completedExperiments: ['dilution'],
        procedures: {},
        tasks: { active: { id: 'dilution-by-hand', step: 2 }, done: [] },
      },
    };
    const parsed = parseSave(JSON.stringify(v5));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v5,
        version: SAVE_VERSION,
        player: { ...v5.player, position: [4, 0, 0], yaw: 1.5708, pitch: 0 },
        world: {
          clockS: 300, // v9: a game before the clock continues at 08:00
          entityStates: {
            'chemistry-lab/titration': { 'param.baseConcentration': 0.1 },
            'chemistry-lab/burette': {},
            // v7: the Physics wing's states reset
            'chemistry-lab/light-switch': { lightsOff: true },
            'preparation-room/cabinet': { open: true, seat: 'kept' },
          },
          containers: { [FLASK]: MID_FILL },
          objects: { 'preparation-room/beaker': POSE },
        },
        progression: { ...v5.progression, papers: [], scores: [], calls: {} }, // v11: no paper, no mark
      }),
    );
    // Outside the labs nobody moves (what is carried follows its placements' ids, v18).
    const hub = parseSave(
      JSON.stringify({ ...v5, player: { ...v5.player, sceneId: 'simlab-hub' } }),
    );
    if (!hub.ok) throw new Error(hub.error);
    const { inventory, ...rest } = hub.value.player;
    expect(rest).toEqual({ ...v5.player, sceneId: 'simlab-hub', inventory: undefined });
    expect(inventory.stacks[0]?.placements.map(renamedN11)).toEqual(
      inventory.stacks[0]?.placements,
    );
  });

  it('upgrades a version 7 save (Phase U-2): at a lab’s hub door, moved objects home, settings kept', () => {
    const v7 = {
      version: 7,
      savedAt: '2026-11-05T00:00:00.000Z',
      player: {
        characterId: 'researcher-female',
        sceneId: 'chemistry-lab',
        position: [-3.4, 0, -1.5], // at the titration island of the smaller lab
        yaw: 0.4,
        pitch: -0.3,
        equipment: ['lab-coat'],
        inventory: { stacks: [], selected: 0 },
      },
      world: {
        entityStates: {
          'chemistry-lab/titration': { 'param.baseConcentration': 0.1 },
          'physics-lab/tower': { 'param.height': 2 },
        },
        containers: { [FLASK]: MID_FILL },
        objects: { [FLASK]: POSE, 'preparation-room/desk-lamp': POSE },
      },
      progression: {
        completedExperiments: ['dilution'],
        procedures: {},
        tasks: { active: null, done: [] },
        papers: [],
        scores: [],
        calls: {},
      },
    };
    const parsed = parseSave(JSON.stringify(v7));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v7,
        version: SAVE_VERSION,
        player: { ...v7.player, ...CHEMISTRY_DOOR },
        world: {
          ...v7.world,
          // v13: the tower moved to the tall-rig corner, its settings with it.
          entityStates: {
            'chemistry-lab/titration': { 'param.baseConcentration': 0.1 },
            'pendulum-bay/tower': { 'param.height': 2 },
          },
          objects: { 'preparation-room/desk-lamp': POSE },
          clockS: 300,
        },
      }),
    );
    // Outside the labs the player stays where they were.
    const hub = parseSave(
      JSON.stringify({ ...v7, player: { ...v7.player, sceneId: 'simlab-hub' } }),
    );
    if (!hub.ok) throw new Error(hub.error);
    expect(hub.value.player).toEqual({ ...v7.player, sceneId: 'simlab-hub' });
  });

  it('upgrades a version 15 save (Phase N7a, the free bench): each portable base where it stood, out of its store', () => {
    const { saves } = setup();
    const data = saves.capture();
    const lever = 'physics-lab/lever';
    const moved = { position: [16.9, 1.14, -3.5], rotation: [0, 0.7071068, 0, 0.7071068] };
    const v15 = {
      ...data,
      version: 15,
      world: {
        ...data.world,
        entityStates: {
          ...data.world.entityStates,
          [lever]: { 'param.mass1': 0.1, 'setup.bar': true },
          'physics-lab/lever-bar': { 'stock.out': true, mount: `${lever}/bar` },
        },
        // A save that already places one (a launcher-like pose kept) keeps that pose.
        objects: { ...data.world.objects, 'physics-lab/circuit': moved },
      },
    };
    const upgraded = upgradeTo(v15, 17); // through N7a and N7b, before N11 renames the stations
    const { world, player } = upgraded;
    expect(upgraded.version).toBe(17);
    expect(player).toEqual(data.player); // nobody moves
    for (const [id, pose] of Object.entries(PHASE_N7_BASES)) {
      expect(world.entityStates[id]?.['stock.out'], id).toBe(true);
      if (id !== 'physics-lab/circuit') expect(world.objects[id], id).toEqual(pose);
    }
    expect(world.objects['physics-lab/circuit']).toEqual(moved);
    // The lever's settings and its fitted bar are kept: a Continue finds the assembly as it was.
    expect(world.entityStates[lever]).toEqual({
      'param.mass1': 0.1,
      'setup.bar': true,
      'stock.out': true,
    });
    expect(world.entityStates['physics-lab/lever-bar']).toEqual({
      'stock.out': true,
      mount: `${lever}/bar`,
    });
    for (const id of PHASE_N7_STOCKED) expect(world.entityStates[id]?.['stock.out'], id).toBe(true);
    // Everything else as it was.
    expect(world.containers).toEqual(data.world.containers);
    expect(world.objects[FLASK]).toEqual(data.world.objects[FLASK]);
    expect(upgraded.progression).toEqual(data.progression);
  });

  it('upgrades a version 16 save (Phase N7b, the free bench): every other portable base where it stood, out of its store', () => {
    const { saves } = setup();
    const data = saves.capture();
    const [first] = Object.keys(PHASE_N7B_BASES);
    const moved = { position: [1.5, 1.2, 2.5], rotation: [0, 0.7071068, 0, 0.7071068] };
    const v16 = {
      ...data,
      version: 16,
      world: {
        ...data.world,
        entityStates: { ...data.world.entityStates, [first!]: { 'param.mass1': 0.1 } },
        // A save that already places one (a pose kept) keeps that pose.
        objects: { ...data.world.objects, ...(first ? { [first]: moved } : {}) },
      },
    };
    const upgraded = upgradeTo(v16, 17); // the N7b step alone
    const { world, player } = upgraded;
    expect(upgraded.version).toBe(17);
    expect(player).toEqual(data.player); // nobody moves
    for (const [id, pose] of Object.entries(PHASE_N7B_BASES)) {
      expect(world.entityStates[id]?.['stock.out'], id).toBe(true);
      if (id !== first) expect(world.objects[id], id).toEqual(pose);
    }
    expect(world.objects[first!]).toEqual(moved);
    expect(world.entityStates[first!]).toEqual({ 'param.mass1': 0.1, 'stock.out': true });
    for (const id of PHASE_N7B_STOCKED)
      expect(world.entityStates[id]?.['stock.out'], id).toBe(true);
    // The N7a bases are not touched by this step (a v16 save already has them as it has them).
    for (const id of Object.keys(PHASE_N7_BASES)) {
      expect(world.entityStates[id]?.['stock.out'], id).toBe(
        data.world.entityStates[id]?.['stock.out'],
      );
    }
    expect(world.containers).toEqual(data.world.containers);
    expect(upgraded.progression).toEqual(data.progression);
  });

  it('upgrades a version 17 save (Phase N11, the wing by topic room): stations renamed, set-down pieces moved with their bench, the rest home, at its door with one notice', () => {
    const { saves } = setup();
    const data = saves.capture();
    const pose = (x: number, y: number, z: number) => ({
      position: [x, y, z],
      rotation: [0, 0, 0, 1],
    });
    const v17 = {
      ...data,
      version: 17,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [10, 0, 0],
        yaw: 1,
        inventory: {
          stacks: [{ slot: 0, item: 'light-gate', placements: ['physics-lab/newton-gate-a'] }],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'physics-lab/circuit': { 'param.voltage': 6, 'stock.out': true, atWork: true },
          'physics-lab/ohm-supply': { 'stock.out': true, mount: 'physics-lab/circuit/supply' },
          'physics-lab/part-resistor-10-1': { broken: true },
          'physics-lab/circuit-trainer': {
            circuit: JSON.stringify({ parts: ['physics-lab/part-resistor-10-1'] }),
          },
          'pendulum-bay/pendulum': { 'param.length': 0.8 }, // parked at v18; in Waves since v20
          'physics-lab/collision': { 'stock.out': true }, // parked
        },
        objects: {
          // Ohm's law's mat at its old bench's work position, a meter put down 1 m before that
          // bench: both move with the bench into Electricity.
          'physics-lab/circuit': pose(5, 0.905, 3.6),
          'physics-lab/ohm-ammeter': pose(5.5, 0.03, 4.6),
          // A gate left by the old cabinets, far from its bench: back on its shelf.
          'physics-lab/speed-gate-a': pose(0, 0.1, -11),
          // A free part on the circuit table: it moves with the table.
          'physics-lab/part-switch-1': pose(9.9, 0.95, 11.5),
          // A parked station's base: as it was.
          'physics-lab/collision': { position: [7, 0.96, -3.6], rotation: [0, 1, 0, 0] },
          // A cart ball set down somewhere: home.
          'physics-lab/ball-1': pose(1, 0.03, 2),
          [FLASK]: POSE,
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v17));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world, progression } = parsed.value;
    expect(parsed.value.version).toBe(24);
    expect(player).toMatchObject(PHYSICS_DOOR);
    expect(progression.notices).toEqual(['wing-rebuilt']);
    expect(player.inventory.stacks[0]?.placements).toEqual(['phys-kinematics/newton-gate-a']);
    const E = 'phys-electricity';
    // The station's settings under its new id; the apparatus is in no store any more.
    expect(world.entityStates[`${E}/circuit`]).toEqual({ 'param.voltage': 6, atWork: true });
    expect(world.entityStates[`${E}/ohm-supply`]).toEqual({
      'stock.out': true,
      mount: `${E}/circuit/supply`,
    });
    expect(world.entityStates[`${E}/part-resistor-10-1`]).toEqual({ broken: true });
    expect(world.entityStates[`${E}/circuit-trainer`]?.circuit).toBe(
      JSON.stringify({ parts: [`${E}/part-resistor-10-1`] }),
    );
    // Parked at v18, then opened: the pendulum in Waves (v23), the collision track in Energy &
    // Momentum (v20, phaseN11Energy.ts): its base at work on its bench there, in no store.
    expect(world.entityStates['phys-waves/pendulum']).toEqual({ 'param.length': 0.8 });
    expect(world.entityStates['physics-lab/collision']).toBeUndefined();
    expect(world.entityStates['phys-energy/collision']).toEqual({});
    // Moved with the bench: (5, 3.466667) turned 0 → (8.466667, 5.25) turned −π/2.
    const mat = world.objects[`${E}/circuit`]!;
    expect(mat.position[0]).toBeCloseTo(8.333333, 5);
    expect(mat.position[1]).toBe(0.905);
    expect(mat.position[2]).toBeCloseTo(5.25, 5);
    expect(mat.rotation[1]).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(mat.rotation[3]).toBeCloseTo(Math.SQRT1_2, 5);
    const meter = world.objects[`${E}/ohm-ammeter`]!;
    expect(meter.position[0]).toBeCloseTo(7.333333, 5);
    expect(meter.position[2]).toBeCloseTo(5.75, 5);
    expect(world.objects[`${E}/part-switch-1`]?.position).toEqual([
      expect.closeTo(1.42, 6),
      0.95,
      expect.closeTo(13.75, 6),
    ]);
    // Home: no saved pose under either id.
    for (const id of ['physics-lab/speed-gate-a', 'physics-lab/ball-1']) {
      expect(world.objects[id], id).toBeUndefined();
      expect(world.objects[renamedN11(id)], id).toBeUndefined();
    }
    // Left as it was at v18, its old-hall pose dropped at v20 (home on its bench).
    expect(world.objects['physics-lab/collision']).toBeUndefined();
    expect(world.objects['phys-energy/collision']).toBeUndefined();
    expect(world.objects[FLASK]).toEqual(POSE);
    // A player elsewhere keeps their place and gets no notice.
    const away = parseSave(
      JSON.stringify({
        ...v17,
        player: { ...v17.player, sceneId: 'simlab-hub', position: [0, 0, 3] },
      }),
    );
    if (!away.ok) throw new Error(away.error);
    expect(away.value.player.position).toEqual([0, 0, 3]);
    expect(away.value.progression.notices).toBeUndefined();
  });

  it('upgrades a version 18 save (N11 phase 2a, Dynamics): its six stations under their new ids, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v18 = {
      ...data,
      version: 18,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [3, 0, 0],
        inventory: {
          stacks: [{ slot: 0, item: 'spring-k20', placements: ['pendulum-bay/spring-k20'] }],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'pendulum-bay/atwood': { 'param.massLeft': 0.15, 'stock.out': true },
          'pendulum-bay/spring-k20': { 'stock.out': true },
          'pendulum-bay/spring-hanger': { 'stock.out': true, mount: 'pendulum-bay/spring/hook' },
          'physics-lab/lever': { 'param.left': 2 },
          'pendulum-bay/pendulum': { 'param.length': 0.8 }, // parked at v19; in Waves since v20
          'phys-kinematics/newton': { 'param.mass': 0.2 },
        },
        objects: {
          'physics-lab/whirl-bung-30': { position: [16, 0.95, -3.6], rotation: [0, 0, 0, 1] }, // home
          'pendulum-bay/pendulum': { position: [20, 0, -10], rotation: [0, 0, 0, 1] },
          [FLASK]: POSE,
        },
        containers: {
          'physics-lab/forces-ring': { contents: {}, temperatureC: 20, closed: true, mixed: false },
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v18));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const D = 'phys-dynamics';
    // The player keeps their place (the gallery is as it was) and carries the spring under its id now.
    expect(player.position).toEqual([3, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${D}/spring-k20`]);
    // The apparatus at work on its bench: in no store; its settings kept.
    expect(world.entityStates[`${D}/atwood`]).toEqual({ 'param.massLeft': 0.15 });
    expect(world.entityStates[`${D}/spring-k20`]).toEqual({ 'stock.out': true });
    expect(world.entityStates[`${D}/spring-hanger`]).toEqual({
      'stock.out': true,
      mount: `${D}/spring/hook`,
    });
    expect(world.entityStates[`${D}/lever`]).toEqual({ 'param.left': 2 });
    for (const old of ['pendulum-bay/atwood', 'physics-lab/lever', 'pendulum-bay/spring-k20']) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-waves/pendulum']).toEqual({ 'param.length': 0.8 });
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'param.mass': 0.2 });
    expect(world.objects['physics-lab/whirl-bung-30']).toBeUndefined();
    expect(world.objects[`${D}/whirl-bung-30`]).toBeUndefined();
    // Waves (v20) dropped the pendulum's old-hall pose: its gantry stands on its bay.
    expect(world.objects['pendulum-bay/pendulum']).toBeUndefined();
    expect(world.objects['phys-waves/pendulum']).toBeUndefined();
    expect(world.objects[FLASK]).toEqual(POSE);
    expect(world.containers[`${D}/forces-ring`]).toEqual(
      v18.world.containers['physics-lab/forces-ring'],
    );
    expect(world.containers['physics-lab/forces-ring']).toBeUndefined();
  });

  it('upgrades a version 19 save (N11 phase 2b, Energy & Momentum): its two stations renamed, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v19 = {
      ...data,
      version: 19,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [20, 0, 0],
        inventory: {
          stacks: [{ slot: 0, item: 'light-gate', placements: ['physics-lab/collision-gate-1'] }],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'physics-lab/energy': { 'param.releaseHeight': 0.25, 'stock.out': true },
          'physics-lab/energy-cart': { 'stock.out': true, mount: 'physics-lab/energy/cart' },
          'physics-lab/collision': { 'param.speed': 0.4 },
          'phys-kinematics/newton': { 'param.mass': 0.2 }, // no room moved: as it was
          'phys-dynamics/atwood': { 'param.massLeft': 0.15 },
        },
        objects: {
          'physics-lab/energy-cart': { position: [9, 0.95, -3.6], rotation: [0, 0, 0, 1] }, // home
          'physics-lab/collision': { position: [7, 0.95, -3.6], rotation: [0, 1, 0, 0] }, // home
          'phys-kinematics/newton': { position: [-4.3, 0.95, -21.5], rotation: [0, 0, 0, 1] },
          [FLASK]: POSE,
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v19));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const A = 'phys-energy';
    // The player keeps their place (the gallery is as it was) and carries the gate under its id now.
    expect(player.position).toEqual([20, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${A}/collision-gate-1`]);
    // The apparatus at work on its bench: in no store; its settings kept.
    expect(world.entityStates[`${A}/energy`]).toEqual({ 'param.releaseHeight': 0.25 });
    expect(world.entityStates[`${A}/energy-cart`]).toEqual({
      'stock.out': true,
      mount: `${A}/energy/cart`,
    });
    expect(world.entityStates[`${A}/collision`]).toEqual({ 'param.speed': 0.4 });
    for (const old of ['physics-lab/energy', 'physics-lab/energy-cart', 'physics-lab/collision']) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'param.mass': 0.2 });
    expect(world.entityStates['phys-dynamics/atwood']).toEqual({ 'param.massLeft': 0.15 });
    for (const id of ['energy-cart', 'collision']) {
      expect(world.objects[`physics-lab/${id}`], id).toBeUndefined();
      expect(world.objects[`${A}/${id}`], id).toBeUndefined();
    }
    expect(world.objects['phys-kinematics/newton']).toEqual(
      v19.world.objects['phys-kinematics/newton'],
    );
    expect(world.objects[FLASK]).toEqual(POSE);
  });

  it('upgrades a version 20 save (N11 phase 2b, Optics): its four stations under their new ids, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v20 = {
      ...data,
      version: 20,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [12, 0, 0],
        inventory: {
          stacks: [
            { slot: 0, item: 'glass-block', placements: ['waves-optics/refraction-block-crown'] },
          ],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'waves-optics/refraction': { 'param.incidentAngle': 45, 'stock.out': true },
          'waves-optics/refraction-block-crown': { 'stock.out': true },
          'waves-optics/lens-lens-f15': { 'stock.out': true, mount: 'waves-optics/lens/lens' },
          'waves-optics/young': { 'param.wavelength': 532 },
          'phys-kinematics/newton': { 'param.frequency': 8 }, // no room moved: as it was
          'phys-dynamics/lever': { 'param.left': 2 },
        },
        objects: {
          'waves-optics/mirror-ray-box': { position: [21, 0.95, 11], rotation: [0, 0, 0, 1] }, // home
          'phys-kinematics/newton': { position: [24, 0.95, 11], rotation: [0, 0, 0, 1] },
          [FLASK]: POSE,
        },
        containers: {
          'waves-optics/refraction-block-water': {
            contents: {},
            temperatureC: 20,
            closed: true,
            mixed: false,
          },
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v20));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const O = 'phys-optics';
    expect(player.position).toEqual([12, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${O}/refraction-block-crown`]);
    expect(world.entityStates[`${O}/refraction`]).toEqual({ 'param.incidentAngle': 45 });
    expect(world.entityStates[`${O}/refraction-block-crown`]).toEqual({ 'stock.out': true });
    expect(world.entityStates[`${O}/lens-lens-f15`]).toEqual({
      'stock.out': true,
      mount: `${O}/lens/lens`,
    });
    expect(world.entityStates[`${O}/young`]).toEqual({ 'param.wavelength': 532 });
    for (const old of [
      'waves-optics/refraction',
      'waves-optics/young',
      'waves-optics/refraction-block-crown',
    ]) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'param.frequency': 8 });
    expect(world.entityStates['phys-dynamics/lever']).toEqual({ 'param.left': 2 });
    expect(world.objects['waves-optics/mirror-ray-box']).toBeUndefined();
    expect(world.objects[`${O}/mirror-ray-box`]).toBeUndefined();
    expect(world.objects['phys-kinematics/newton']).toEqual(
      v20.world.objects['phys-kinematics/newton'],
    );
    expect(world.objects[FLASK]).toEqual(POSE);
    expect(world.containers[`${O}/refraction-block-water`]).toEqual(
      v20.world.containers['waves-optics/refraction-block-water'],
    );
    expect(world.containers['waves-optics/refraction-block-water']).toBeUndefined();
  });

  it('upgrades a version 21 save (N11 phase 2b, Matter): its six stations under their new ids, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v21 = {
      ...data,
      version: 21,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [20, 0, 0],
        inventory: {
          stacks: [
            { slot: 0, item: 'gas-column-tube-12', placements: ['waves-optics/charles-tube-12'] },
          ],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'physics-lab/buoyancy': { 'param.objectDensity': 8960, 'stock.out': true },
          'physics-lab/buoyancy-force-sensor': {
            'stock.out': true,
            mount: 'physics-lab/buoyancy/carriage',
          },
          'waves-optics/charles': { 'param.bathTemperature': 80, 'stock.out': true },
          'waves-optics/charles-tube-12': { 'stock.out': true },
          'phys-kinematics/newton': { 'param.length': 0.8 }, // no room moved: as it was
          'phys-dynamics/atwood': { 'param.mass': 0.15 },
        },
        objects: {
          'physics-lab/boyle-gauge': { position: [19, 0.95, 1.1], rotation: [0, 0, 0, 1] }, // home
          'waves-optics/charles-ruler': { position: [27, 0.95, 3.6], rotation: [0, 0, 0, 1] }, // home
          'phys-kinematics/newton': { position: [20, 0, -10], rotation: [0, 0, 0, 1] },
          [FLASK]: POSE,
        },
        containers: {
          'physics-lab/calorimeter-water-300': {
            contents: { water: 300000 },
            temperatureC: 20,
            closed: false,
            mixed: true,
          },
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v21));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const M = 'phys-matter';
    expect(player.position).toEqual([20, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${M}/charles-tube-12`]);
    expect(world.entityStates[`${M}/buoyancy`]).toEqual({ 'param.objectDensity': 8960 });
    expect(world.entityStates[`${M}/buoyancy-force-sensor`]).toEqual({
      'stock.out': true,
      mount: `${M}/buoyancy/carriage`,
    });
    expect(world.entityStates[`${M}/charles`]).toEqual({ 'param.bathTemperature': 80 });
    expect(world.entityStates[`${M}/charles-tube-12`]).toEqual({ 'stock.out': true });
    for (const old of [
      'physics-lab/buoyancy',
      'physics-lab/buoyancy-force-sensor',
      'waves-optics/charles',
      'waves-optics/charles-tube-12',
    ]) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'param.length': 0.8 });
    expect(world.entityStates['phys-dynamics/atwood']).toEqual({ 'param.mass': 0.15 });
    expect(world.objects['physics-lab/boyle-gauge']).toBeUndefined();
    expect(world.objects[`${M}/boyle-gauge`]).toBeUndefined();
    expect(world.objects['waves-optics/charles-ruler']).toBeUndefined();
    expect(world.objects[`${M}/charles-ruler`]).toBeUndefined();
    expect(world.objects['phys-kinematics/newton']).toEqual(
      v21.world.objects['phys-kinematics/newton'],
    );
    expect(world.objects[FLASK]).toEqual(POSE);
    expect(world.containers[`${M}/calorimeter-water-300`]).toEqual(
      v21.world.containers['physics-lab/calorimeter-water-300'],
    );
    expect(world.containers['physics-lab/calorimeter-water-300']).toBeUndefined();
  });

  it('upgrades a version 22 save (N11 phase 3, Waves): its six stations under their new ids, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v22 = {
      ...data,
      version: 22,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [3, 0, 0],
        inventory: {
          stacks: [
            { slot: 0, item: 'tuning-fork-440', placements: ['waves-optics/sound-fork-440'] },
          ],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'pendulum-bay/resonance': { 'param.driveFrequency': 2, 'stock.out': true },
          'waves-optics/sound-fork-440': { 'stock.out': true },
          'waves-optics/ripple-vibrator': {
            'stock.out': true,
            mount: 'waves-optics/ripple/bridge',
          },
          'pendulum-bay/pendulum-bob': { 'stock.out': true, mount: 'pendulum-bay/pendulum/hook' },
          'pendulum-bay/instructions': { read: true },
          'phys-kinematics/newton': { 'stock.out': true }, // no room moved: as it was
          'phys-dynamics/atwood': { 'param.massLeft': 0.15 },
        },
        objects: {
          'waves-optics/tube-glass': { position: [24, 0.95, 11], rotation: [0, 0, 0, 1] }, // home
          'waves-optics/string': { position: [29, 0.9, 8], rotation: [0, 0, 0, 1] }, // its bench
          'phys-kinematics/newton': { position: [7, 0.96, -3.6], rotation: [0, 1, 0, 0] },
          [FLASK]: POSE,
        },
        containers: {
          'waves-optics/ripple': { contents: {}, temperatureC: 20, closed: false, mixed: false },
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v22));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const W = 'phys-waves';
    const R = 'phys-ripple-booth';
    // The player keeps their place (the gallery is as it was) and carries the fork under its id now.
    expect(player.position).toEqual([3, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${W}/sound-fork-440`]);
    // The apparatus at work on its bench: in no store; its settings kept.
    expect(world.entityStates[`${W}/resonance`]).toEqual({ 'param.driveFrequency': 2 });
    expect(world.entityStates[`${W}/sound-fork-440`]).toEqual({ 'stock.out': true });
    // The ripple tank's pieces follow it into the darkroom, a state naming it renamed too.
    expect(world.entityStates[`${R}/ripple-vibrator`]).toEqual({
      'stock.out': true,
      mount: `${R}/ripple/bridge`,
    });
    expect(world.entityStates[`${W}/pendulum-bob`]).toEqual({
      'stock.out': true,
      mount: `${W}/pendulum/hook`,
    });
    // The pendulum's board has its station's name now.
    expect(world.entityStates[`${W}/pendulum-instructions`]).toEqual({ read: true });
    for (const old of [
      'pendulum-bay/resonance',
      'waves-optics/sound-fork-440',
      'waves-optics/ripple-vibrator',
      'pendulum-bay/instructions',
    ]) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'stock.out': true });
    expect(world.entityStates['phys-dynamics/atwood']).toEqual({ 'param.massLeft': 0.15 });
    for (const id of ['waves-optics/tube-glass', 'waves-optics/string']) {
      expect(world.objects[id], id).toBeUndefined();
    }
    expect(world.objects[`${W}/tube-glass`]).toBeUndefined();
    expect(world.objects[`${W}/string`]).toBeUndefined();
    expect(world.objects['phys-kinematics/newton']).toEqual(
      v22.world.objects['phys-kinematics/newton'],
    );
    expect(world.objects[FLASK]).toEqual(POSE);
    expect(world.containers[`${R}/ripple`]).toEqual(v22.world.containers['waves-optics/ripple']);
    expect(world.containers['waves-optics/ripple']).toBeUndefined();
  });

  it('upgrades a version 23 save (N11 phase 4, Magnetism & Nuclear): its four stations under their new ids, home', () => {
    const { saves } = setup();
    const data = saves.capture();
    const v23 = {
      ...data,
      version: 23,
      player: {
        ...data.player,
        sceneId: 'physics-lab',
        position: [12, 0, 0],
        inventory: {
          stacks: [
            { slot: 0, item: 'coil-400-turns', placements: ['physics-lab/induction-coil-400'] },
          ],
          selected: 0,
        },
      },
      world: {
        ...data.world,
        entityStates: {
          'physics-lab/balance': { 'param.current': 3, 'stock.out': true },
          'physics-lab/balance-magnet': {
            'stock.out': true,
            mount: 'physics-lab/balance/turntable',
          },
          'physics-lab/decay': { 'param.countInterval': 10 },
          'phys-kinematics/newton': { 'param.mass': 0.4 }, // no room moved: as it was
          'phys-dynamics/atwood': { 'param.massLeft': 0.15 },
        },
        objects: {
          'physics-lab/generator-coil': { position: [11, 0.95, 3.6], rotation: [0, 0, 0, 1] }, // home
          'phys-kinematics/newton': { position: [7, 0.96, -3.6], rotation: [0, 1, 0, 0] },
          [FLASK]: POSE,
        },
      },
    };
    const parsed = parseSave(JSON.stringify(v23));
    if (!parsed.ok) throw new Error(parsed.error);
    const { player, world } = parsed.value;
    expect(parsed.value.version).toBe(24);
    const M = 'phys-magnetism';
    // The player keeps their place (the gallery is as it was) and carries the coil under its id now.
    expect(player.position).toEqual([12, 0, 0]);
    expect(player.inventory.stacks[0]?.placements).toEqual([`${M}/induction-coil-400`]);
    // The apparatus at work on its bench: in no store; its settings kept.
    expect(world.entityStates[`${M}/balance`]).toEqual({ 'param.current': 3 });
    expect(world.entityStates[`${M}/balance-magnet`]).toEqual({
      'stock.out': true,
      mount: `${M}/balance/turntable`,
    });
    expect(world.entityStates[`${M}/decay`]).toEqual({ 'param.countInterval': 10 });
    for (const old of ['physics-lab/balance', 'physics-lab/balance-magnet', 'physics-lab/decay']) {
      expect(world.entityStates[old], old).toBeUndefined();
    }
    expect(world.entityStates['phys-kinematics/newton']).toEqual({ 'param.mass': 0.4 });
    expect(world.entityStates['phys-dynamics/atwood']).toEqual({ 'param.massLeft': 0.15 });
    expect(world.objects['physics-lab/generator-coil']).toBeUndefined();
    expect(world.objects[`${M}/generator-coil`]).toBeUndefined();
    expect(world.objects['phys-kinematics/newton']).toEqual(
      v23.world.objects['phys-kinematics/newton'],
    );
    expect(world.objects[FLASK]).toEqual(POSE);
  });

  it('upgrades a version 14 save (Phase N1, the Biology hall): tables renamed, poses home, at its door', () => {
    const v14 = {
      version: 14,
      savedAt: '2026-12-01T00:00:00.000Z',
      player: {
        characterId: 'researcher-female',
        sceneId: 'biology-lab',
        position: [-30, 0, 1.5], // at the heart table of the practice room
        yaw: 0.4,
        pitch: -0.3,
        equipment: ['lab-coat'],
        inventory: {
          stacks: [
            { slot: 1, item: 'beaker-50', placements: ['biology-annex/yeast-table-beaker'] },
            { slot: 2, item: 'microscope', placements: ['biology-lab/microscope'] },
          ],
          selected: 1,
        },
      },
      world: {
        entityStates: {
          'biology-annex/heart-table': { 'param.age': 40 },
          'biology-annex/heart-table-dial-age': { value: 3 },
          'biology-annex/seedling-table': { 'param.light': -1 }, // stays in the greenhouse
          'biology-lab/transpiration': { 'param.humidity': 70 }, // stays in the hall
          'chemistry-annex/ph': { 'param.solution': 2 },
        },
        containers: { 'biology-annex/yeast-table-beaker': MID_FILL, [FLASK]: MID_FILL },
        objects: {
          'biology-lab/microscope': POSE,
          'biology-annex/growth-table-flask': POSE,
          [FLASK]: POSE,
        },
        clockS: 420,
      },
      progression: {
        completedExperiments: ['heart-rate'],
        procedures: {},
        tasks: { active: null, done: [] },
        papers: [],
        scores: [],
        calls: {},
      },
    };
    const parsed = parseSave(JSON.stringify(v14));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v14,
        version: SAVE_VERSION,
        player: {
          ...v14.player,
          position: [4, 0, 0], // the Biology scene's spawn by its hub door
          yaw: 1.5708,
          pitch: 0,
          inventory: {
            stacks: [
              { slot: 1, item: 'beaker-50', placements: ['biology-lab/yeast-table-beaker'] },
              { slot: 2, item: 'microscope', placements: ['biology-lab/microscope'] },
            ],
            selected: 1,
          },
        },
        world: {
          entityStates: {
            'biology-lab/heart-table': { 'param.age': 40 },
            'biology-lab/heart-table-dial-age': { value: 3 },
            'biology-annex/seedling-table': { 'param.light': -1 },
            'biology-lab/transpiration': { 'param.humidity': 70 },
            'chemistry-annex/ph': { 'param.solution': 2 },
          },
          containers: { 'biology-lab/yeast-table-beaker': MID_FILL, [FLASK]: MID_FILL },
          objects: { [FLASK]: POSE }, // every pose in the two Biology rooms moved: home
          clockS: 420,
        },
      }),
    );
    // Outside the Biology scene the player stays where they were.
    const hub = parseSave(
      JSON.stringify({ ...v14, player: { ...v14.player, sceneId: 'simlab-hub' } }),
    );
    if (!hub.ok) throw new Error(hub.error);
    expect(hub.value.player.position).toEqual([-30, 0, 1.5]);
    expect(hub.value.player.yaw).toBe(0.4);
  });

  it('upgrades a version 6 save (Phase T-1a): in the Physics wing, at its door, its stations reset', () => {
    const v6 = {
      version: 6,
      savedAt: '2026-11-04T00:00:00.000Z',
      player: {
        characterId: 'researcher-male',
        sceneId: 'physics-lab',
        position: [3.2, 0, 7.3], // at the refraction desk on the old range
        yaw: 0,
        pitch: -0.3,
        equipment: [],
        inventory: { stacks: [], selected: 0 },
      },
      world: {
        entityStates: {
          'projectile-range/refraction': { 'param.index': 1.52 },
          'physics-lab/tower': { 'param.height': 2 },
          'pendulum-bay/pendulum': { 'param.length': 1 },
          'chemistry-lab/light-switch': { lightsOff: true },
        },
        containers: { [FLASK]: MID_FILL },
        objects: { 'projectile-range/ball-1': POSE, [FLASK]: POSE },
      },
      progression: {
        completedExperiments: ['refraction'],
        procedures: {},
        tasks: { active: null, done: [] },
        papers: [],
        scores: [],
        calls: {},
      },
    };
    const parsed = parseSave(JSON.stringify(v6));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(
      asBefore({
        ...v6,
        version: SAVE_VERSION,
        player: { ...v6.player, ...PHYSICS_DOOR },
        world: {
          clockS: 300, // v9: a game before the clock continues at 08:00
          entityStates: { 'chemistry-lab/light-switch': { lightsOff: true } },
          containers: { [FLASK]: MID_FILL },
          objects: {}, // v8: the Chemistry Lab larger, the flask goes home with what it holds
        },
      }),
    );
    // Elsewhere the player stays where they were.
    const hub = parseSave(
      JSON.stringify({ ...v6, player: { ...v6.player, sceneId: 'simlab-hub' } }),
    );
    if (!hub.ok) throw new Error(hub.error);
    expect(hub.value.player).toEqual({ ...v6.player, sceneId: 'simlab-hub' });
  });

  it('rejects a malformed task progress (ids are checked against the content when continued)', () => {
    const { saves } = setup();
    const good = saves.capture();
    const bad = (tasks: unknown) => {
      const data = structuredClone(good) as { progression: Record<string, unknown> };
      data.progression.tasks = tasks;
      return parseSave(JSON.stringify(data)).ok;
    };
    expect(bad({ active: null, done: [] })).toBe(true);
    expect(bad({ active: { id: 'dilution-by-hand', step: 3 }, done: ['glassware'] })).toBe(true);
    expect(bad({ active: { id: 'dilution-by-hand', step: -1 }, done: [] })).toBe(false);
    expect(bad({ active: { id: 'dilution-by-hand', step: 1.5 }, done: [] })).toBe(false);
    expect(bad({ done: [] })).toBe(false);
    expect(bad(undefined)).toBe(false);
  });

  it('rejects v4 contents that are not whole µL, and poses that are not a vector and a quaternion', () => {
    const { saves } = setup();
    const good = saves.capture();
    type World = {
      containers?: Record<string, { contents: Record<string, unknown>; closed?: boolean }>;
      objects: Record<string, { rotation: unknown }>;
    };
    const bad = (change: (world: World) => void) => {
      const data = structuredClone(good) as unknown as { world: World };
      change(data.world);
      return parseSave(JSON.stringify(data)).ok;
    };
    expect(bad(() => undefined)).toBe(true);
    expect(bad((w) => (w.containers![FLASK]!.contents.water = 21000.5))).toBe(false);
    expect(bad((w) => (w.containers![FLASK]!.contents.water = -1))).toBe(false);
    expect(bad((w) => (w.containers![FLASK]!.contents.water = '21 mL'))).toBe(false);
    expect(bad((w) => delete w.containers![FLASK]!.closed)).toBe(false);
    expect(bad((w) => (w.objects[FLASK]!.rotation = [0, 0, 1]))).toBe(false);
    expect(bad((w) => delete w.containers)).toBe(false);
  });

  it('rejects a malformed inventory (its ids and slots are checked when continued)', () => {
    const { saves } = setup();
    const good = saves.capture();
    const bad = (inventory: unknown, stack?: object) => {
      const data = structuredClone(good) as { player: Record<string, unknown> };
      data.player.inventory = stack
        ? { stacks: [{ ...CARRIED, ...stack }], selected: 0 }
        : inventory;
      return parseSave(JSON.stringify(data)).ok;
    };
    expect(bad(good.player.inventory)).toBe(true);
    expect(bad({ stacks: [{ ...CARRIED, slot: 40, item: 'gone' }], selected: 9 })).toBe(true);
    expect(bad('x')).toBe(false);
    expect(bad(undefined)).toBe(false);
    expect(bad({ stacks: {}, selected: 0 })).toBe(false);
    expect(bad({ stacks: [], selected: '0' })).toBe(false);
    expect(bad(null, { slot: 1.5 })).toBe(false);
    expect(bad(null, { item: '' })).toBe(false);
    expect(bad(null, { placements: [1] })).toBe(false);
    expect(bad(null, { placements: [''] })).toBe(false);
  });

  it('rejects a version 2 save with malformed equipment or procedure progress', () => {
    const { saves } = setup();
    const good = saves.capture();
    // Loosely typed copies, so each can be broken in a way the SaveData type would not allow.
    const bad = (patch: (d: { player: object; progression: object }) => void) => {
      const data = structuredClone(good);
      patch(data);
      return parseSave(JSON.stringify(data));
    };
    expect(bad((d) => Object.assign(d.player, { equipment: 'lab-coat' })).ok).toBe(false);
    expect(bad((d) => Object.assign(d.progression, { procedures: undefined })).ok).toBe(false);
    expect(
      bad((d) =>
        Object.assign(d.progression, {
          procedures: { 'cleanroom-entry': { completed: [], entered: 'yes' } },
        }),
      ).ok,
    ).toBe(false);
  });

  it('parses only valid JSON that matches the current schema', () => {
    expect(parseSave('not json')).toEqual({ ok: false, error: 'Save is not valid JSON' });
    const wrong = parseSave(JSON.stringify({ version: SAVE_VERSION, savedAt: 'x', player: {} }));
    expect(wrong.ok).toBe(false);
    expect(!wrong.ok && wrong.error).toMatch(/save\.player\.characterId/);
    expect(parseSave(JSON.stringify({ version: SAVE_VERSION + 1 })).ok).toBe(false);
  });
});
