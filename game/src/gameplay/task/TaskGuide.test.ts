import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { beforeShelf } from '../../game/stockTesting';
import { bootTestGame, placePlayer } from '../../game/testing';
import { STAGED_KEY } from '../experiment/stationLayout';
import { slotTarget } from '../storage/StockSystem';
import { TaskDefinitionSchema } from './task';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The guided task's outline targets for stocked pieces in the Physics hall (real Rapier, shipped
// content): closed cabinet -> cabinet outlined; opened cabinet -> the needed piece on its shelf
// outlined instead; closed again -> back to the cabinet; taken -> outline moves on to the next
// piece (or next step).

const H = 1 / 60;
const LAB = 'physics-lab';
const CABINET_B = `${LAB}/cabinet-b`;
const CABINET_D = `${LAB}/cabinet-d`;

let game: Game;

describe('TaskGuide cabinet-to-item outline targets', () => {
  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    for (let i = 0; i < 10; i++) game.update(H);
  }, 60_000);

  it('switches from the cabinet to the needed item when opened, back when closed, and moves on when taken', () => {
    expect(game.wallScreen.guide(LAB, 'pendulum')).toBe(true);
    game.update(H);
    const bossClamp = 'pendulum-bay/pendulum-boss-clamp';
    const chuck = 'pendulum-bay/pendulum-chuck';
    expect(game.tasks.active?.step.id).toBe('take.boss-clamp');
    // Cabinet B is shut: the cabinet itself is outlined.
    expect(game.taskGuide.objects).toEqual([CABINET_B]);

    // Stand before shelf B2 and open cabinet B: the outline switches to the boss clamp inside.
    placePlayer(game, beforeShelf(game, bossClamp));
    const versionBeforeOpen = game.taskGuide.version;
    expect(game.interaction.perform(CABINET_B, 'open')).toBe(true);
    game.update(H);
    expect(game.taskGuide.objects).toEqual([bossClamp]);
    expect(game.taskGuide.version).toBeGreaterThan(versionBeforeOpen);

    // Close cabinet B: the outline falls back to the cabinet.
    expect(game.interaction.perform(CABINET_B, 'close')).toBe(true);
    game.update(H);
    expect(game.taskGuide.objects).toEqual([CABINET_B]);

    // Open cabinet B again, wait for doors to clear, and take the boss clamp: guidance moves on to
    // its fixed staging slot (`place.boss-clamp`, showing the 3D slot target with no redundant hand
    // outline), then once staged moves on to `take.chuck`, outlining the chuck on open shelf B2.
    expect(game.interaction.perform(CABINET_B, 'open')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.taskGuide.objects).toEqual([bossClamp]);
    const bossSlot = game.stock.slotOf(bossClamp)!;
    expect(game.interaction.perform(slotTarget(bossSlot), 'take-piece')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(bossClamp);
    game.update(H);
    expect(game.tasks.active?.step.id).toBe('place.boss-clamp');
    expect(game.taskGuide.slot).not.toBeNull();
    expect(game.taskGuide.objects).toEqual([]);

    // Once the boss clamp is placed in its staging slot, guidance advances to `take.chuck` and
    // outlines the chuck inside open cabinet B.
    game.entityStates.set(bossClamp, STAGED_KEY, true);
    game.update(H);
    expect(game.tasks.active?.step.id).toBe('take.chuck');
    expect(game.taskGuide.slot).toBeNull();
    expect(game.taskGuide.objects).toEqual([chuck]);

    // Return the boss clamp so hands are free, then close cabinet B: falls back to cabinet B.
    expect(game.interaction.perform(slotTarget(bossSlot), 'return-piece')).toBe(true);
    expect(game.interaction.perform(CABINET_B, 'close')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.taskGuide.objects).toEqual([CABINET_B]);
    game.wallScreen.stopGuiding();
  });

  it('keeps the next piece of the same slot outlined when one is taken and more are still needed', () => {
    const slot = game.stock
      .slotsIn(LAB)
      .find((s) => s.shelf.id === 'D2' && s.item.id === 'part-resistor-100')!;
    expect(slot.pieces.length).toBeGreaterThanOrEqual(2);
    const first = slot.pieces[0]!.entityId;
    const second = slot.pieces[1]!.entityId;

    const task = TaskDefinitionSchema.parse({
      id: 'test-take-many-resistors',
      room: LAB,
      title: 'Take resistors from D2',
      steps: [
        {
          id: 'take-resistors',
          instruction: 'Take resistors from D2.',
          objects: ['cabinet-d', ...slot.pieces.map((p) => p.entityId)],
          done: { kind: 'state', key: 'allTaken', value: true },
        },
      ],
    });
    game.content.tasks.put(task);
    expect(game.tasks.start(task.id)).toBe(true);
    game.update(H);
    expect(game.taskGuide.objects).toEqual([CABINET_D]);

    // Open cabinet D: the first stored resistor on D2 is outlined.
    placePlayer(game, beforeShelf(game, first));
    expect(game.interaction.perform(CABINET_D, 'open')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.taskGuide.objects).toEqual([first]);

    // Take the first resistor while the step stays active: the outline leaves it and moves to the
    // next stored resistor on shelf D2.
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(first);
    game.update(H);
    expect(game.taskGuide.objects).toEqual([second]);

    // Put it back and close cabinet D: back to the first piece while open, then back to cabinet D.
    expect(game.interaction.perform(slotTarget(slot), 'return-piece')).toBe(true);
    game.update(H);
    expect(game.taskGuide.objects).toEqual([first]);
    expect(game.interaction.perform(CABINET_D, 'close')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.taskGuide.objects).toEqual([CABINET_D]);
    game.tasks.cancel();
  });

  it('outlines a piece on an open store directly and still builds a floor path to it', () => {
    const guide = game.wallScreen.guideOf(LAB, 'newtons-second-law')!;
    placePlayer(game, [25.9, 0, -2.9]);
    expect(game.wallScreen.guide(LAB, 'newtons-second-law')).toBe(true);
    game.update(H);
    expect(game.tasks.active?.step.id).toBe('take.base');
    // Kept on the open long-item rack (no doors): the base itself is outlined right away.
    expect(game.taskGuide.objects).toEqual([guide.stationId]);
    expect(game.taskGuide.path.length).toBeGreaterThanOrEqual(4);
    game.wallScreen.stopGuiding();
  });

  it('does not outline spare stocked pieces during setup steps even when their cabinet is open', () => {
    const slot = game.stock
      .slotsIn(LAB)
      .find((s) => s.shelf.id === 'D2' && s.item.id === 'part-resistor-100')!;
    const first = slot.pieces[0]!.entityId;
    placePlayer(game, beforeShelf(game, first));
    expect(game.interaction.perform(CABINET_D, 'open')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);

    const task = TaskDefinitionSchema.parse({
      id: 'test-setup-ignores-stock',
      room: 'pendulum-bay',
      title: 'Setup ignores stock',
      steps: [
        {
          id: 'setup-step',
          instruction: 'Fit a piece.',
          objects: ['pendulum', first],
          done: { kind: 'setup', station: 'pendulum', step: 'boss-clamp' },
        },
      ],
    });
    game.content.tasks.put(task);
    expect(game.tasks.start(task.id)).toBe(true);
    game.update(H);
    expect(game.taskGuide.objects).toEqual(['pendulum-bay/pendulum']);

    game.tasks.cancel();
    expect(game.interaction.perform(CABINET_D, 'close')).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
  });
});

// Optional steps never hold a task (the physics guides' audit: an optional sensor skipped froze the
// wall screen's guide before the run): what the next required step asks, done first, passes them.
describe('TaskSystem: optional steps can be skipped', () => {
  const B = `${LAB}/cabinet-b`;
  const D = `${LAB}/cabinet-d`;
  const state = (id: string, key: string, objects: string[], optional = false) => ({
    id,
    instruction: `Do ${id}.`,
    objects,
    done: { kind: 'state' as const, key, value: true },
    ...(optional ? { optional: true } : {}),
  });
  const task = TaskDefinitionSchema.parse({
    id: 'test-optional-steps',
    room: LAB,
    title: 'Optional steps',
    steps: [
      state('first', 'test.one', ['cabinet-b']),
      state('extra-a', 'test.two', ['cabinet-b'], true),
      state('extra-b', 'test.three', ['cabinet-d'], true),
      {
        id: 'setting',
        instruction: 'Set it.',
        objects: ['cabinet-d'],
        done: { kind: 'milestone', station: 'cabinet-d', milestone: 'adjusted:p' },
        optional: true,
      },
      state('required', 'test.four', ['cabinet-d']),
      state('last', 'test.five', ['cabinet-b']),
    ],
  });
  const clear = () => {
    for (const key of ['test.one', 'test.two', 'test.three', 'test.four', 'test.five']) {
      game.entityStates.set(B, key, false);
      game.entityStates.set(D, key, false);
    }
    game.entityStates.set(D, 'milestone.adjusted:p', false);
  };

  beforeAll(async () => {
    ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    game.update(H);
    game.content.tasks.put(task);
  }, 60_000);

  it('the next required step done passes the optional ones before it, each told done', () => {
    clear();
    const completed: string[] = [];
    const off = game.events.subscribe('TaskStepCompleted', ({ stepId }) => completed.push(stepId));
    expect(game.tasks.start(task.id)).toBe(true);
    expect(game.tasks.active?.step.id).toBe('first');
    // A required step is never skipped: what a later one asks does nothing yet.
    game.entityStates.set(D, 'test.four', true);
    expect(game.tasks.active?.step.id).toBe('first');
    game.entityStates.set(D, 'test.four', false);
    game.entityStates.set(B, 'test.one', true);
    expect(game.tasks.active?.step.id).toBe('extra-a');
    expect(game.tasks.active?.step.optional).toBe(true);
    game.entityStates.set(D, 'test.four', true); // the extras skipped
    expect(game.tasks.active?.step.id).toBe('last');
    expect(completed).toEqual(['first', 'extra-a', 'extra-b', 'setting', 'required']);
    off();
    game.tasks.cancel();
  });

  it('an optional step done is ticked as usual; a setting by its milestone', () => {
    clear();
    expect(game.tasks.start(task.id)).toBe(true);
    game.entityStates.set(B, 'test.one', true);
    game.entityStates.set(B, 'test.two', true);
    expect(game.tasks.active?.step.id).toBe('extra-b');
    game.entityStates.set(D, 'test.three', true);
    expect(game.tasks.active?.step.id).toBe('setting');
    game.entityStates.set(D, 'milestone.adjusted:p', true);
    expect(game.tasks.active?.step.id).toBe('required');
    game.tasks.cancel();
  });

  it('started late: optional steps are passed when the required step after them is done already', () => {
    clear();
    game.entityStates.set(B, 'test.one', true);
    game.entityStates.set(D, 'test.four', true);
    expect(game.tasks.start(task.id)).toBe(true);
    expect(game.tasks.active?.step.id).toBe('last');
    game.entityStates.set(B, 'test.five', true);
    expect(game.tasks.active).toBeNull();
    expect(game.tasks.isDone(task.id)).toBe(true);
  });
});
