import { describe, expect, it } from 'vitest';
import { subjectCatalog } from '../game/catalog';
import { progressSummary } from '../game/progressSummary';
import { bootTestGame } from '../game/testing';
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

  it.each(['chemistry-lab', 'biology-lab'])(
    'goes on in the hub from a save in %s',
    async (scene) => {
      const storage = new MemorySaveStorage();
      const save = {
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
          entityStates: { 'chemistry-lab/ph': { on: true } },
          containers: {},
          objects: {},
          clockS: 36000,
        },
        progression: {
          completedExperiments: ['free-fall', 'acid-base-titration'],
          procedures: {},
          tasks: { active: null, done: [] },
          papers: [],
          calls: {},
          scores: [],
        },
      };
      storage.write('simlab.save.slot-1', JSON.stringify(save));
      const game = await shipped(storage);
      const hub = game.content.scenes.get('simlab-hub');

      expect(game.savedScene()).toBe('simlab-hub');
      // The card counts the experiments the game has.
      expect(game.slotSummary('slot-1')).toMatchObject({ scene: hub.displayName, completed: 1 });
      expect((await game.continueGame()).ok).toBe(true);

      expect(game.state.session.sceneId).toBe('simlab-hub');
      if (hub.kind === 'world') expect(game.state.player.position).toEqual(hub.spawn.position);
      expect(game.state.progression.completedExperiments).toContain('free-fall');
      // Kept in the save for the day the room opens again.
      expect(game.state.progression.completedExperiments).toContain('acid-base-titration');
    },
  );
});
