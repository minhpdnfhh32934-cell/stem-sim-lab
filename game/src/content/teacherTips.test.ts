import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Game } from '../game/Game';
import { bootTestGame, flush } from '../game/testing';
import { orderAssemblySteps } from '../gameplay/experiment/assemblyOrder';
import type { ExperimentGuide } from '../gameplay/storage/guide';
import rawTips from './teacher-tips.json';
import { oldPhysicsHall } from '../game/parkedPhysics';

const NonEmptyLine = z.string().refine((s) => s.trim().length > 0, 'must be non-empty');

const BilingualLineSchema = z
  .object({
    vi: NonEmptyLine,
    en: NonEmptyLine,
  })
  .strict();

const StepTipSchema = z
  .object({
    how: BilingualLineSchema,
    caution: BilingualLineSchema.optional(),
    tip: BilingualLineSchema.optional(),
  })
  .strict();

const TeacherTipsSchema = z.record(z.string(), z.record(z.string(), StepTipSchema));

describe('teacher demonstration spoken tips (teacher-tips.json)', () => {
  let game: Game;
  const guidesByExperiment = new Map<string, ExperimentGuide>();

  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');

    for (const scene of game.content.scenes.all()) {
      if (scene.kind !== 'world') continue;
      for (const { guides } of game.wallScreen.topics(scene.id)) {
        for (const guide of guides) {
          guidesByExperiment.set(guide.definition.id, guide);
        }
      }
    }
  }, 60_000);

  afterAll(async () => {
    game.dispose();
    await flush();
  });

  it('matches the schema and has non-empty vi and en lines for every step', () => {
    const tips = TeacherTipsSchema.parse(rawTips);
    const experimentIds = Object.keys(tips);
    expect(experimentIds.length).toBeGreaterThanOrEqual(37);

    for (const [expId, steps] of Object.entries(tips)) {
      expect(Object.keys(steps).length, `${expId} has steps`).toBeGreaterThan(0);
      for (const [stepId, entry] of Object.entries(steps)) {
        expect(entry.how.vi.trim().length, `${expId}/${stepId} how.vi`).toBeGreaterThan(0);
        expect(entry.how.en.trim().length, `${expId}/${stepId} how.en`).toBeGreaterThan(0);
      }
    }
  });

  it('covers every experiment with workspace.assembly and only valid guide.ts step ids', () => {
    const tips = TeacherTipsSchema.parse(rawTips);

    const assemblyExperimentIds = game.content.experiments
      .all()
      .filter((def) => def.workspace?.assembly !== undefined)
      .map((def) => def.id)
      .sort();

    expect(Object.keys(tips).sort()).toEqual(assemblyExperimentIds);

    for (const [expId, steps] of Object.entries(tips)) {
      const definition = game.content.experiments.get(expId);
      expect(definition.id).toBe(expId);

      const guide = guidesByExperiment.get(expId);
      expect(guide, `guide exists for ${expId}`).toBeDefined();

      const guideStepIds = new Set(guide!.steps.map((s) => s.id));
      const tipStepIds = Object.keys(steps);

      for (const stepId of tipStepIds) {
        expect(guideStepIds.has(stepId), `${expId} step ${stepId} exists in guide.ts`).toBe(true);
      }

      for (const step of guide!.steps) {
        // A setting step (`adjust.<parameter>`, from the procedure) may have a tip; the teacher
        // says the step's own words without one (`demoPlan`).
        if (step.kind === 'adjust') continue;
        expect(steps[step.id], `${expId} covers guide step ${step.id}`).toBeDefined();
      }

      const rawSetup = (definition.workspace?.setup ?? []).filter((s) => s.phase !== 'after-run');
      const expectedSetupOrder = orderAssemblySteps(rawSetup.map((step) => ({ step }))).map(
        (x) => `setup.${x.step.id}`,
      );
      const actualSetupOrder = tipStepIds.filter((id) => id.startsWith('setup.'));
      expect(actualSetupOrder, `${expId} setup steps follow assemblyOrder`).toEqual(
        expectedSetupOrder,
      );
    }
  });
});
