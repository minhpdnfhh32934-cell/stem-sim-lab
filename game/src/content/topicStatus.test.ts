import { describe, expect, it } from 'vitest';
import { bundledContent } from './index';
import { experimentStatus } from './lab';
import { topicCatalog } from '../game/catalog';
import { bootTestGame } from '../game/testing';
import { oldPhysicsHall } from '../game/parkedPhysics';
import {
  experimentStatusIn,
  TopicDefinitionSchema,
  topicStatus,
  type TopicDefinition,
} from '../simulation/experiment';

describe('topic status schema and experimentStatus helper (Phase N11, 2026-12-13)', () => {
  const sampleTopics: TopicDefinition[] = [
    TopicDefinitionSchema.parse({
      id: 'kinematics',
      subject: 'physics',
      name: 'Kinematics',
      vi: { name: 'Động học' },
      status: 'open',
      room: 'phys-kinematics',
      experiments: ['free-fall', 'projectile-motion', 'measuring-speed', 'newtons-second-law'],
    }),
    TopicDefinitionSchema.parse({
      id: 'dynamics',
      subject: 'physics',
      name: 'Dynamics',
      vi: { name: 'Động lực học' },
      status: 'planned',
      experiments: ['newtons-second-law', 'atwood-machine', 'hookes-law'],
    }),
    TopicDefinitionSchema.parse({
      id: 'optics',
      subject: 'physics',
      name: 'Optics',
      vi: { name: 'Quang học' },
      status: 'planned',
      experiments: ['refraction', 'double-slit'],
    }),
    TopicDefinitionSchema.parse({
      id: 'acids-and-bases',
      subject: 'chemistry',
      name: 'Acids and bases',
      vi: { name: 'Axit và bazơ' },
      experiments: ['acid-base-titration'],
    }),
  ];

  it('accepts optional status and room on TopicDefinitionSchema and rejects invalid status', () => {
    expect(sampleTopics[0]?.status).toBe('open');
    expect(sampleTopics[0]?.room).toBe('phys-kinematics');
    expect(sampleTopics[1]?.status).toBe('planned');
    expect(sampleTopics[1]?.room).toBeUndefined();
    expect(sampleTopics[3]?.status).toBeUndefined();
    expect(topicStatus(sampleTopics[3]!)).toBe('open');

    const bad = TopicDefinitionSchema.safeParse({
      id: 'bad-topic',
      subject: 'physics',
      name: 'Bad',
      status: 'locked',
      experiments: ['free-fall'],
    });
    expect(bad.success).toBe(false);
  });

  it('marks an experiment open if ANY of its topics is open, planned if all are planned, open by default', () => {
    expect(experimentStatus('free-fall', sampleTopics)).toBe('open');
    // In both kinematics (open) and dynamics (planned) -> playable (open).
    expect(experimentStatus('newtons-second-law', sampleTopics)).toBe('open');
    // Only in planned topics -> planned.
    expect(experimentStatus('atwood-machine', sampleTopics)).toBe('planned');
    expect(experimentStatus('hookes-law', sampleTopics)).toBe('planned');
    expect(experimentStatus('refraction', sampleTopics)).toBe('planned');
    // Chemistry topic omits status -> counts as open.
    expect(experimentStatus('acid-base-titration', sampleTopics)).toBe('open');
    // Standalone / unlisted experiment defaults to open.
    expect(experimentStatusIn(sampleTopics, 'unknown-exp')).toBe('open');
    // Default bundled topics.json works via single-argument call.
    expect(experimentStatus('free-fall')).toBe('open');
  });

  it('prevents planned experiments from starting anywhere and marks them planned in the catalog', async () => {
    // Phase N11: the parked experiments' stations stand only in the old hall (parkedPhysics.ts).
    const content = oldPhysicsHall(structuredClone(bundledContent));
    for (const topic of content.topics as { id: string; subject: string; status?: string }[]) {
      if (topic.subject === 'physics') {
        topic.status = topic.id === 'kinematics' || topic.id === 'electricity' ? 'open' : 'planned';
      }
    }
    const { game } = await bootTestGame({ content });
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');

    // Catalog marks planned experiments with status 'planned' and no playable places, while
    // newtons-second-law stays open via kinematics.
    const catalog = topicCatalog(game.content);
    const dynamics = catalog.find((t) => t.topic.id === 'dynamics')!;
    expect(dynamics.status).toBe('planned');
    expect(dynamics.experiments.find((e) => e.experiment.id === 'newtons-second-law')?.status).toBe(
      'open',
    );
    const hooke = dynamics.experiments.find((e) => e.experiment.id === 'hookes-law')!;
    expect(hooke.status).toBe('planned');
    expect(hooke.places).toEqual([]);

    // Wall screen cannot choose or start a guide for a planned experiment, and lists planned topics.
    expect(game.wallScreen.guideOf('physics-lab', 'hookes-law')).toBeNull();
    expect(game.wallScreen.guide('physics-lab', 'hookes-law')).toBe(false);
    game.wallScreen.choose('hookes-law');
    expect(game.wallScreen.chosen).toBeNull();
    const screenTopics = game.wallScreen.topics('physics-lab');
    const plannedDynamics = screenTopics.find((t) => t.topic.id === 'dynamics');
    expect(plannedDynamics?.isPlanned).toBe(true);
    expect(plannedDynamics?.guides).toEqual([]);
    expect(plannedDynamics?.planned.map((e) => e.id)).toContain('hookes-law');
    expect(plannedDynamics?.planned.map((e) => e.id)).not.toContain('newtons-second-law');

    // StationSystem and ExperimentSystem refuse starting a planned experiment.
    const plannedStation = 'pendulum-bay/pendulum';
    expect(game.stations.refusal(plannedStation, 'run')).toMatch(/coming soon/i);
    expect(game.stations.startDemo(plannedStation)).toMatch(/coming soon/i);
    const session = game.experiments.session('test-planned', 'pendulum');
    session.setReady(true);
    expect(game.experiments.start('test-planned')).toMatch(/coming soon/i);

    // Teacher refuses demos and explanations for planned experiments.
    expect(game.demo.start('pendulum')).not.toBeNull();
    expect(game.demo.active).toBe(false);
    const offer = (game.npcs as unknown as { stationOf(id: string): string | null }).stationOf(
      plannedStation,
    );
    expect(offer).toBeNull();

    // Open experiment (free-fall) remains startable/guidable as before.
    expect(game.wallScreen.guideOf('physics-lab', 'free-fall')).not.toBeNull();
    game.dispose();
  }, 30_000);
});
