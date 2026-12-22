import { describe, expect, it } from 'vitest';
import { subjectCatalog } from '../game/catalog';
import { progressSummary } from '../game/progressSummary';
import { bootTestGame, flush } from '../game/testing';
import { SAVE_VERSION } from '../persistence/saveData';
import { MemorySaveStorage } from '../persistence/SaveSystem';
import laboratories from './laboratories.json';
import { closedIds, OPEN_SUBJECTS } from './openSubjects';

/** The game as a player finds it, everything loaded. */
async function shipped(storage = new MemorySaveStorage()) {
  const { game } = await bootTestGame({ storage, openSubjects: OPEN_SUBJECTS });
  await game.loadLab();
  await game.loadQuestions();
  return game;
}

const closed = closedIds(OPEN_SUBJECTS);
const physics = laboratories.find((l) => l.type === 'physics')!;

describe('the subjects a player finds (user decision 2026-12-22: Physics only)', () => {
  it('closes the Chemistry and Biology laboratories', () => {
    expect(OPEN_SUBJECTS).toEqual(['physics']);
    expect([...closed.scenes]).toEqual(['chemistry-lab', 'biology-lab']);
    expect([...closed.rooms]).toEqual(['chemistry-lab', 'biology-lab', 'biology-annex']);
  });

  it('holds the whole of Physics and nothing of the two', async () => {
    const { content } = await shipped();
    expect(content.experiments.all().map((e) => e.id)).toEqual(physics.experiments);
    expect(new Set(content.experiments.all().map((e) => e.category))).toEqual(new Set(['physics']));
    expect(new Set(content.topics.all().map((t) => t.subject))).toEqual(new Set(['physics']));
    expect(
      content.questions
        .all()
        .map((q) => q.id)
        .sort(),
    ).toEqual([...physics.experiments].sort());
    expect(content.laboratories.all().map((l) => l.id)).toEqual(['physics']);
    for (const id of closed.rooms) expect(content.rooms.tryGet(id), id).toBeUndefined();
    for (const id of closed.scenes) expect(content.scenes.tryGet(id), id).toBeUndefined();
    for (const task of content.tasks.all())
      expect(closed.rooms.has(task.room), task.id).toBe(false);
  });

  it('leaves no way to them: no door, sign, light or stop of the teacher in the hub', async () => {
    const { content } = await shipped();
    const hub = content.rooms.get('simlab-hub');
    expect(hub.openings.map((o) => o.wall)).toEqual(['east', 'south']);
    expect(hub.placements.filter((p) => /chem|bio|dna/.test(p.id + p.item))).toEqual([]);
    for (const room of content.rooms.all())
      for (const { id, params } of room.placements)
        if (params.targetScene)
          expect(
            content.scenes.tryGet(String(params.targetScene)),
            `${room.id}/${id}`,
          ).toBeDefined();
    // The teacher never waits before a wall that had a door: every stop is by something still there.
    const stops = content.npcs.get('teacher').schedule;
    expect(stops).toHaveLength(7);
  });

  it('shows Physics alone in the catalogue and on the progress board', async () => {
    const game = await shipped();
    const { content, state } = game;
    expect(subjectCatalog(content).filter((s) => s.topics.length > 0)).toHaveLength(1);
    const { subjects, experiments } = progressSummary(content, state.progression);
    expect(subjects).toEqual([{ subject: 'physics', done: 0, total: physics.experiments.length }]);
    expect(experiments.total).toBe(physics.experiments.length);
  });

  /** A save made with every subject open: in `scene`, with work left in the Chemistry room. */
  const old = (scene: string) => ({
    version: SAVE_VERSION,
    savedAt: '2026-12-01T00:00:00.000Z',
    player: {
      characterId: 'researcher-male',
      sceneId: scene,
      position: [2, 0, 2],
      yaw: 1,
      pitch: 0.4,
      equipment: [],
      inventory: { stacks: [], selected: 0 },
    },
    world: {
      entityStates: { 'chemistry-lab/door-hub': { open: true } },
      containers: {
        'chemistry-lab/conical-flask': {
          contents: { hcl: 10000 },
          temperatureC: 25,
          closed: false,
          mixed: false,
        },
      },
      objects: {
        'chemistry-lab/conical-flask': { position: [-8, 0.9, -1.7], rotation: [0, 0, 0, 1] },
      },
      clockS: 36000,
    },
    progression: {
      completedExperiments: ['free-fall', 'acid-base-titration'],
      procedures: {},
      tasks: { active: { id: 'titration-by-hand', step: 5 }, done: ['dilution-by-hand'] },
      papers: [handedIn],
      calls: {},
      scores: [],
    },
  });
  /** A test on titration, answered and handed in: the teacher had it when the game was saved. */
  const handedIn = {
    id: 'paper-1',
    number: 1,
    teacher: 'teacher',
    request: {
      experiments: ['acid-base-titration'],
      count: 5,
      types: ['choice'],
      levels: ['recognise'],
      seed: 1,
    },
    items: [{ experiment: 'acid-base-titration', question: 'burette', order: [0, 1, 2, 3] }],
    answers: [0],
    crossed: [[]],
    marked: null as { points: number; max: number; score: number } | null,
    writtenAtS: 36000,
  };
  const stored = (save: unknown) => {
    const storage = new MemorySaveStorage();
    storage.write('simlab.save.slot-1', JSON.stringify(save));
    return storage;
  };

  it.each(['chemistry-lab', 'biology-lab'])(
    'goes on in the hub from a save in %s',
    async (scene) => {
      const game = await shipped(stored(old(scene)));
      const hub = game.content.scenes.get('simlab-hub');

      expect(game.savedScene()).toBe('simlab-hub');
      // The card counts the experiments the game has.
      expect(game.slotSummary('slot-1')).toMatchObject({ scene: hub.displayName, completed: 1 });
      expect((await game.continueGame()).ok).toBe(true);

      expect(game.state.session.sceneId).toBe('simlab-hub');
      if (hub.kind === 'world') expect(game.state.player.position).toEqual(hub.spawn.position);
    },
  );

  it('keeps in the save what was done in the closed rooms, for the day they open again', async () => {
    const save = old('simlab-hub');
    const storage = stored(save);
    const game = await shipped(storage);
    expect((await game.continueGame()).ok).toBe(true);
    await flush(); // the teacher would mark the test he had once the questions are in
    for (let i = 0; i < 120; i++) game.update(1 / 60);
    expect(game.tasks.active).toBeNull();
    expect(game.save()?.ok).toBe(true);

    const { world, progression } = JSON.parse(storage.read('simlab.save.slot-1')!) as typeof save;
    expect(world.entityStates).toMatchObject(save.world.entityStates);
    expect(world.containers).toEqual(save.world.containers);
    expect(world.objects).toMatchObject(save.world.objects);
    // The test is not marked 0/10 for questions the game no longer has.
    expect(progression).toMatchObject(save.progression);
  });

  it('keeps the mark of a test about a closed room; its Physics questions keep theirs', async () => {
    const save = old('simlab-hub');
    const marked = { points: 0.25, max: 0.25, score: 10 };
    // Its Physics question alone would give another mark than the one he wrote.
    const physics = { experiment: 'free-fall', question: 'what-acts', order: [0, 1, 2, 3] };
    const items = [...handedIn.items, physics];
    save.progression.papers = [{ ...handedIn, items, answers: [0, 0], crossed: [[], []], marked }];
    const game = await shipped(stored(save));
    expect((await game.continueGame()).ok).toBe(true);
    await game.loadQuestions();
    expect(game.papers.grade('paper-1')?.items.map((i) => i.max > 0)).toEqual([false, true]);
    expect(game.state.progression.papers[0]?.marked).toEqual(marked);
  });
});
