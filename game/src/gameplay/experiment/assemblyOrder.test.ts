import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../content';
import { Registry } from '../../core/Registry';
import { buildContent } from '../../game/content';
import { basesAsBefore, takeFromShelf } from '../../game/stockTesting';
import { bootTestGame } from '../../game/testing';
import { BUILT_IN_BEHAVIORS } from '../interaction/behaviors';
import { ATTACH_KINDS, MOUNTING } from '../../simulation/experiment';
import { BUILT_IN_MODELS } from '../../simulation/models';
import {
  attachKindForFinish,
  inferAttachKind,
  nextSetupStep,
  orderAssemblySteps,
  subAssembliesBeforeBigJoins,
} from './assemblyOrder';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const content = buildContent(bundledContent, {
  behaviors: new Registry('behaviour', BUILT_IN_BEHAVIORS),
  models: new Registry('simulation model', BUILT_IN_MODELS),
});

describe('assembly order and shared flow coverage', () => {
  it('every Physics experiment uses the shared assembly flow with at least 2 setup steps', () => {
    const physics = content.experiments.all().filter((e) => e.category === 'physics');
    expect(physics.length).toBeGreaterThanOrEqual(37);
    for (const exp of physics) {
      expect(exp.presentation, exp.id).toBe('physical-lab');
      expect(exp.workspace?.assembly, `${exp.id} workspace.assembly`).toBeDefined();
      expect(exp.workspace?.setup.length ?? 0, `${exp.id} setup steps`).toBeGreaterThanOrEqual(2);
    }
  });

  it('sub-assembly small parts come before big joins wherever defined', () => {
    const withSub = content.experiments
      .all()
      .filter((e) => e.workspace?.setup.some((s) => s.subAssembly === true));
    expect(withSub.length).toBeGreaterThanOrEqual(15);
    for (const exp of withSub) {
      const setup = exp.workspace!.setup;
      expect(subAssembliesBeforeBigJoins(setup), exp.id).toBe(true);
    }
  });

  it('infers a valid attach kind for every mounting and finishing step across all experiments', () => {
    const valid = new Set<string>(ATTACH_KINDS);
    for (const exp of content.experiments.all()) {
      for (const step of exp.workspace?.setup ?? []) {
        if (step.by && MOUNTING.includes(step.by)) {
          expect(valid.has(inferAttachKind(step)), `${exp.id}/${step.id}`).toBe(true);
        }
        for (const finish of step.fit?.finish ?? []) {
          expect(
            valid.has(attachKindForFinish(finish.kind)),
            `${exp.id}/${step.id}/${finish.id}`,
          ).toBe(true);
        }
      }
    }
    expect(attachKindForFinish('screw')).toBe('screw');
    expect(attachKindForFinish('plug')).toBe('insert');
    expect(attachKindForFinish('clamp')).toBe('clip');
  });

  it('guides small sub-parts before big joins on large apparatus (Newton, Force board, Hooke)', () => {
    // Newton's air track: foot -> level -> pulley (sub-assemblies) before blower & glider.
    const newton = content.experiments.get('newtons-second-law').workspace!.setup;
    const done = new Set<string>();
    expect(nextSetupStep(newton, (id) => done.has(id))?.id).toBe('foot');
    done.add('foot');
    expect(nextSetupStep(newton, (id) => done.has(id))?.id).toBe('level');
    done.add('level');
    expect(nextSetupStep(newton, (id) => done.has(id))?.id).toBe('pulley');
    done.add('pulley');
    expect(nextSetupStep(newton, (id) => done.has(id))?.id).toBe('blower');

    // Force composition board: ring -> clamp (both small fixtures) before balance-1/2/3.
    const force = content.experiments.get('force-composition').workspace!.setup;
    const fDone = new Set<string>();
    expect(nextSetupStep(force, (id) => fDone.has(id))?.id).toBe('ring');
    fDone.add('ring');
    expect(nextSetupStep(force, (id) => fDone.has(id))?.id).toBe('clamp');
    fDone.add('clamp');
    expect(nextSetupStep(force, (id) => fDone.has(id))?.id).toBe('balance-1');

    // Hooke's spring stand: spring -> hanger -> vane (sub-assembly) before big 0.7 m rule.
    const hooke = content.experiments.get('hookes-law').workspace!.setup;
    const hDone = new Set<string>();
    expect(nextSetupStep(hooke, (id) => hDone.has(id))?.id).toBe('spring');
    hDone.add('spring');
    expect(nextSetupStep(hooke, (id) => hDone.has(id))?.id).toBe('hanger');
    hDone.add('hanger');
    expect(nextSetupStep(hooke, (id) => hDone.has(id))?.id).toBe('vane');
    hDone.add('vane');
    expect(nextSetupStep(hooke, (id) => hDone.has(id))?.id).toBe('rule');

    // Ordered steps list mirrors sub-assemblies first while keeping prerequisites valid.
    const orderedIds = orderAssemblySteps(force.map((step) => ({ step }))).map((x) => x.step.id);
    expect(orderedIds.indexOf('clamp')).toBeLessThan(orderedIds.indexOf('balance-1'));
  });

  it('resolves undone prerequisites first, including projectile-motion tape before tape-zero', () => {
    const projectile = content.experiments.get('projectile-motion').workspace!.setup;
    const done = new Set<string>();
    // Previously skipped optional `tape` and jumped straight to `tape-zero`.
    expect(nextSetupStep(projectile, (id) => done.has(id))?.id).toBe('tape');
    done.add('tape');
    expect(nextSetupStep(projectile, (id) => done.has(id))?.id).toBe('tape-zero');
    done.add('tape-zero');
    expect(nextSetupStep(projectile, (id) => done.has(id))).toBeNull();
  });

  it('AssemblySystem Next line names small sub-parts before big joins in the live game', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    basesAsBefore(game);
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 60; i++) game.update(1 / 60);

    // Force board: once ring is fitted, Next names the Rim clamp (sub-assembly) before Balance 1.
    const board = 'physics-lab/forces';
    game.entityStates.set(board, 'setup.ring', true);
    const next = game.assembly.next(board);
    expect(next).toMatchObject({ kind: 'fetch', step: 'clamp' });
    expect(next?.text).toContain('Ring clamp');

    // Newton's air track: attachKindOf returns 'screw' for the levelling foot once spawned.
    takeFromShelf(game, 'physics-lab/newton-foot');
    expect(game.assembly.attachKindOf('physics-lab/newton', 'physics-lab/newton-foot')).toBe(
      'screw',
    );
    game.dispose();
  });
});
