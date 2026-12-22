import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { bootTestGame } from '../../game/testing';
import type { ExperimentGuide } from '../storage/guide';
import { demoPlan } from './demoPlan';
import { spokenFor, teacherTips, tipsFor } from './teacherTips';
import { oldPhysicsHall } from '../../game/parkedPhysics';

describe('the demo plan', () => {
  let game: Game;
  let guide: ExperimentGuide | undefined;

  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    for (const scene of game.content.scenes.all()) {
      if (scene.kind !== 'world') continue;
      for (const g of game.wallScreen.topics(scene.id).flatMap((t) => t.guides)) {
        if (g.definition.id === 'inclined-plane') guide ??= g;
      }
    }
  }, 60_000);

  it('has the same steps, in the same order, as the player guide of inclined-plane', () => {
    expect(guide).toBeDefined();
    const g = guide as ExperimentGuide;
    const plan = demoPlan(g, teacherTips);
    expect(plan.steps.map((s) => s.id)).toEqual(g.steps.map((s) => s.id));
    expect(plan.steps.map((s) => s.kind)).toEqual(g.steps.map((s) => s.kind));
  });

  it('speaks the tips where there are some, else the guide step text', () => {
    const g = guide as ExperimentGuide;
    const plan = demoPlan(g, teacherTips);
    for (const step of plan.steps) {
      const tips = tipsFor(teacherTips, 'inclined-plane', step.id);
      const own = g.steps.find((s) => s.id === step.id);
      expect(step.say.en.length).toBeGreaterThan(0);
      expect(step.say.vi.length).toBeGreaterThan(0);
      if (tips) expect(step.say).toEqual({ vi: spokenFor(tips, 'vi'), en: spokenFor(tips, 'en') });
      else expect(step.say.en).toBe(own?.instruction);
    }
    expect(plan.steps.some((s) => tipsFor(teacherTips, 'inclined-plane', s.id))).toBe(true);
  });

  it('takes from the cabinet, sets in the slot, then does the rest at the station', () => {
    const plan = demoPlan(guide as ExperimentGuide, teacherTips);
    const take = plan.steps.find((s) => s.kind === 'take');
    expect(take?.actions.map((a) => a.k)).toEqual(['walk', 'door', 'grab']);
    const place = plan.steps.find((s) => s.kind === 'place');
    expect(place?.actions.map((a) => a.k)).toEqual(['walk', 'set']);
    expect(plan.steps.find((s) => s.kind === 'run')?.actions.at(-1)?.k).toBe('run');
  });
});
