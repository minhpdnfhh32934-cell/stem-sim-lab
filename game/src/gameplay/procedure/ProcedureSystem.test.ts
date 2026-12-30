import { describe, expect, it, vi } from 'vitest';
import type { GameEvents } from '../../game/GameEvents';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { bootTestGame, flush, lookAt, placePlayer, untilIdle } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { arrivalPose } from '../../world/arrival';
import { entityFromPlacement } from '../../world/World';

const H = 1 / 60;
const ID = 'cleanroom-entry';
const PREP = 'preparation-room';
const HALL = 'cleanroom-corridor';
const KEY = 'simlab.save.slot-1'; // where the save is stored
const BASIN: Vec3 = [-1.25, 0.9, -7.6]; // top of the hand-wash basin
const AT_BASIN: Vec3 = [-0.69, 0, -7.6]; // where the player stands to use the basin wall
const AT_WARDROBE: Vec3 = [-1.2, 0, -1.2]; // before the wardrobe, clear of its doors
/** What the two presses are for, as the objective and the refusals say it. */
const WASH = 'Wash your hands at the basin in the corridor: one press does every step.';
const GEAR = 'Put on the coat, goggles and gloves at the wardrobe: one press does it all.';

async function start() {
  const booted = await bootTestGame();
  const { game } = booted;
  await game.newGame('researcher-female');
  const blocked: string[] = [];
  const events: string[] = [];
  game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  game.events.subscribe('ProcedureStepCancelled', (e) => events.push(`cancelled:${e.stepId}`));
  game.events.subscribe('ProcedureReady', () => events.push('ready'));
  game.events.subscribe('ProcedureEntered', () => events.push('entered'));
  return { ...booted, game, blocked, events };
}

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};

/** Stands at `from` looking at `target` until the interaction focus settles on `id`. */
function face(game: Game, from: Vec3, target: Vec3, id: string) {
  placePlayer(game, from);
  lookAt(game, target);
  game.update(H);
  expect(game.interaction.focused?.id).toBe(id);
}

const view = (game: Game) => game.procedures.view(ID);
const stepId = (game: Game) => view(game).step?.id ?? null;
/** Performs an action as a player does: acted out to its end (it takes effect once the hand is there). */
const act = (game: Game, entity: string, action: string) => {
  const done = game.interaction.perform(entity, action);
  untilIdle(game);
  return done;
};

/**
 * Walks through a door as a player does: 1.5 m in front of it, facing it (setup), opens it, waits
 * until it stands open, walks through and on, and waits until it has closed behind and the scene
 * left is gone. `beforeWalk` runs once it is open, before the first step.
 */
async function walkThrough(game: Game, door: string, beforeWalk?: () => void) {
  const [roomId, id] = door.split('/') as [string, string];
  const room = game.content.rooms.get(roomId);
  const placement = room.placements.find((p) => p.id === id)!;
  const pose = arrivalPose(room, placement);
  if (typeof pose === 'string') throw new Error(pose);
  const [x, , z] = placement.position;
  const [nx, nz] = [pose.position[0] - x, pose.position[2] - z];
  const [ox, , oz] = game.scenes.origin;
  placePlayer(game, [x + 1.5 * nx + ox, 0, z + 1.5 * nz + oz], Math.atan2(nx, nz));
  frames(game, 0.1);
  expect(act(game, door, 'travel')).toBe(true);
  untilIdle(game); // the key card on the reader: the door asked to open
  await flush();
  for (let i = 0; i < 120 && game.doors.state(door) !== 'open'; i++) game.update(H);
  expect(game.doors.state(door)).toBe('open');
  beforeWalk?.();
  untilIdle(game); // an action acted out (the coat taken off) ends before the first step
  game.input.press('moveForward');
  frames(game, 2); // 4.4 m: through the doorway and some 2.9 m on
  game.input.release('moveForward');
  for (let i = 0; i < 300 && game.scenes.residentIds.length > 1; i++) game.update(H);
  expect(game.scenes.residentIds).toEqual([game.state.session.sceneId]);
  expect(game.doors.state(door)).toBe('closed');
}

/** A timed step at the basin: look at it, press, keep looking for `seconds`. */
function rub(game: Game, seconds = 2) {
  face(game, AT_BASIN, BASIN, `${HALL}/wash-basin`);
  expect(act(game, `${HALL}/wash-basin`, 'wash')).toBe(true);
  frames(game, seconds + H);
}

/** Every step from `from` up to (not including) `until`, done the right way. */
function doSteps(game: Game, until: string | null = null, from = 'read-rules') {
  const steps: [string, () => void][] = [
    ['read-rules', () => act(game, `${PREP}/notice-board`, 'inspect')],
    ['water-on', () => act(game, `${HALL}/faucet`, 'water-on')],
    ['wet-hands', () => rub(game)],
    ['take-soap', () => act(game, `${HALL}/soap-dispenser`, 'take-soap')],
    ['rub-palms', () => rub(game)],
    ['rub-backs', () => rub(game)],
    ['rub-fingers', () => rub(game)],
    ['rub-thumbs', () => rub(game)],
    ['rinse', () => rub(game)],
    ['water-off', () => act(game, `${HALL}/faucet`, 'water-off')],
    ['dry-hands', () => act(game, `${HALL}/paper-towels`, 'dry-hands')],
    [
      'sanitize',
      () => {
        face(game, [-0.69, 0, -8.6], [-1.45, 1.2, -8.6], `${HALL}/hand-sanitizer`);
        act(game, `${HALL}/hand-sanitizer`, 'sanitize');
        frames(game, 3 + H);
      },
    ],
    [
      'lab-coat',
      () => {
        act(game, `${PREP}/wardrobe`, 'open');
        act(game, `${PREP}/lab-coat`, 'wear');
      },
    ],
    ['goggles', () => act(game, `${PREP}/safety-goggles`, 'wear')],
    ['gloves', () => act(game, `${PREP}/glove-dispenser`, 'wear')],
  ];
  let started = false;
  for (const [id, run] of steps) {
    if (id === until) return;
    started ||= id === from;
    if (!started) continue;
    expect(stepId(game)).toBe(id);
    run();
  }
}

describe('cleanroom entry procedure', () => {
  it('starts not started, with the briefing as the first instruction', async () => {
    const { game } = await start();
    expect(game.procedures.activeProcedure()?.id).toBe(ID);
    expect(view(game)).toMatchObject({
      status: 'not-started',
      completed: 0,
      total: 15,
      stageLabel: 'Briefing',
      missingEquipment: ['lab-coat', 'safety-goggles', 'nitrile-gloves'],
      timer: null,
    });
    expect(view(game).step?.instruction).toMatch(/notice board/);
    expect(game.state.progression.procedures).toEqual({}); // reading never creates a record
  });

  it("outlines the next step's objects, no path: the notice board, the faucet, the coat…", async () => {
    const { game } = await start();
    const outlined = () => {
      frames(game, 0.3); // the guide looks again four times a second
      return [game.taskGuide.objects, game.taskGuide.path];
    };
    expect(outlined()).toEqual([[`${PREP}/notice-board`], []]);
    doSteps(game, 'water-on');
    expect(outlined()).toEqual([[`${HALL}/faucet`], []]);
    doSteps(game, 'rub-palms', 'water-on');
    expect(outlined()).toEqual([[`${HALL}/wash-basin`], []]);
    doSteps(game, 'sanitize', 'rub-palms');
    expect(outlined()).toEqual([[`${HALL}/hand-sanitizer`], []]);
    doSteps(game, 'lab-coat', 'sanitize');
    expect(outlined()).toEqual([[`${PREP}/lab-coat`], []]);
    doSteps(game, null, 'lab-coat');
    expect(outlined()).toEqual([[], []]); // done: nothing more to show
  });

  it('keeps the cleanroom door shut with the next instruction until the procedure is done', async () => {
    const { game, blocked } = await start();
    expect(act(game, `${HALL}/door-hub`, 'travel')).toBe(false);
    await flush();
    expect(game.state.session.sceneId).toBe(PREP);
    expect(blocked).toEqual([
      'Entry blocked. Next: Read the cleanroom entry rules on the notice board.',
    ]);
    // The HUD asks the same question before the player presses anything.
    const door = game.interaction.primaryAction(`${HALL}/door-hub`);
    expect(door && game.interaction.blockedReason(`${HALL}/door-hub`, door)).toMatch(
      /^Entry blocked/,
    );

    doSteps(game, 'gloves'); // everything except the gloves
    expect(act(game, `${HALL}/door-hub`, 'travel')).toBe(false);
    expect(blocked.at(-1)).toBe(`Entry blocked. Next: ${GEAR}`);
  });

  it('completes every step in order and then lets the player through, once', async () => {
    const { game, events } = await start();
    const completed: string[] = [];
    game.events.subscribe('ProcedureStepCompleted', ({ stepId }) => completed.push(stepId));
    doSteps(game);
    expect(completed).toEqual(view(game).definition.steps.map((s) => s.id));
    expect(view(game)).toMatchObject({ status: 'ready', step: null, missingEquipment: [] });
    expect(game.equipment.worn).toEqual(['lab-coat', 'safety-goggles', 'nitrile-gloves']);
    expect(events.filter((e) => e === 'ready')).toHaveLength(1);

    await walkThrough(game, `${HALL}/door-hub`, () => {
      // Open, not yet walked through: not entered.
      expect(game.state.progression.procedures[ID]?.entered).toBe(false);
      expect(events.at(-1)).toBe('ready');
    });
    expect(game.state.session.sceneId).toBe('simlab-hub');
    expect(game.state.progression.procedures[ID]?.entered).toBe(true);
    expect(view(game).status).toBe('entered');
    expect(events.at(-1)).toBe('entered');
  });

  it('refuses actions that come too early, with the step to do instead', async () => {
    const { game, blocked } = await start();
    // Gowning before the briefing and before clean hands, washing before the water runs.
    act(game, `${PREP}/wardrobe`, 'open');
    expect(act(game, `${PREP}/lab-coat`, 'wear')).toBe(false);
    expect(act(game, `${HALL}/glove-dispenser`, 'wear')).toBe(false);
    expect(blocked).toEqual([
      'Not yet. Next: Read the cleanroom entry rules on the notice board.',
      'Not yet. Next: Read the cleanroom entry rules on the notice board.',
    ]);
    expect(game.equipment.worn).toEqual([]);

    doSteps(game, 'water-on');
    expect(act(game, `${HALL}/glove-dispenser`, 'wear')).toBe(false);
    expect(act(game, `${PREP}/lab-coat`, 'wear')).toBe(false);
    expect(act(game, `${HALL}/wash-basin`, 'wash')).toBe(false);
    expect(act(game, `${HALL}/hand-sanitizer`, 'sanitize')).toBe(false);
    expect(blocked.slice(2)).toEqual(Array(4).fill(`Not yet. Next: ${WASH}`));
    expect(stepId(game)).toBe('water-on'); // refused actions changed nothing

    // Soap before wet hands; rubbing (another wash) before soap.
    act(game, `${HALL}/faucet`, 'water-on');
    expect(act(game, `${HALL}/soap-dispenser`, 'take-soap')).toBe(false);
    expect(blocked.at(-1)).toBe(`Not yet. Next: ${WASH}`);
    rub(game);
    expect(stepId(game)).toBe('take-soap');
    expect(act(game, `${HALL}/wash-basin`, 'wash')).toBe(false);
    expect(blocked.at(-1)).toBe(`Not yet. Next: ${WASH}`);
  });

  it('lets a done step be repeated without counting it twice', async () => {
    const { game } = await start();
    act(game, `${PREP}/notice-board`, 'inspect');
    expect(act(game, `${PREP}/notice-board`, 'inspect')).toBe(true); // reading again is fine
    expect(game.state.progression.procedures[ID]?.completed).toEqual(['read-rules']);
  });

  it('needs the wardrobe open before its equipment can be taken or put back', async () => {
    const { game, blocked } = await start();
    doSteps(game, 'lab-coat');
    expect(act(game, `${PREP}/lab-coat`, 'wear')).toBe(false);
    expect(act(game, `${PREP}/glove-dispenser`, 'wear')).toBe(false);
    expect(blocked).toEqual(Array(2).fill('Open the wardrobe first.'));

    act(game, `${PREP}/wardrobe`, 'open');
    expect(act(game, `${PREP}/lab-coat`, 'wear')).toBe(true);
    expect(game.entityStates.get(`${PREP}/lab-coat`, 'taken')).toBe(true);
    expect(game.interaction.primaryAction(`${PREP}/lab-coat`)?.label).toBe('Put back lab coat');
    // Stepped up to the coat on its hook: back out of the doors' swing to close them.
    placePlayer(game, [-1.4, 0, -1.5]);
    act(game, `${PREP}/wardrobe`, 'close');
    expect(act(game, `${PREP}/lab-coat`, 'take-off')).toBe(false);
    act(game, `${PREP}/wardrobe`, 'open');
    expect(act(game, `${PREP}/lab-coat`, 'take-off')).toBe(true);
    expect(game.equipment.isWearing('lab-coat')).toBe(false);
    expect(game.entityStates.get(`${PREP}/lab-coat`, 'taken')).toBe(false);
  });

  it('counts only its own scene: the same object elsewhere in the world never does', async () => {
    const { game } = await start();
    doSteps(game, 'water-on');
    // A faucet of another scene, running (as a resident neighbour's could be).
    const faucet = game.content.rooms.get(HALL).placements.find((p) => p.id === 'faucet')!;
    const item = game.content.items.get(faucet.item);
    game.world.spawn(entityFromPlacement('simlab-hub', { ...faucet, id: 'faucet' }, item));
    game.entityStates.set('simlab-hub/faucet', 'running', true);
    expect(stepId(game)).toBe('water-on');
    act(game, `${HALL}/faucet`, 'water-on');
    expect(stepId(game)).toBe('wet-hands');
  });

  it('checks the water for wetting and rinsing', async () => {
    const { game, blocked } = await start();
    doSteps(game, 'rinse');
    act(game, `${HALL}/faucet`, 'water-off'); // too early: rinsing needs it
    expect(stepId(game)).toBe('rinse');
    expect(act(game, `${HALL}/wash-basin`, 'wash')).toBe(false);
    expect(blocked.at(-1)).toBe('Turn on the water to rinse.');
    act(game, `${HALL}/faucet`, 'water-on');
    rub(game);
    expect(stepId(game)).toBe('water-off'); // the water is still running
    act(game, `${HALL}/faucet`, 'water-off');
    expect(stepId(game)).toBe('dry-hands');
  });

  it('needs attention for a timed step: looking away or leaving cancels it', async () => {
    const { game, blocked, events } = await start();
    doSteps(game, 'rub-palms');
    face(game, AT_BASIN, BASIN, `${HALL}/wash-basin`);
    act(game, `${HALL}/wash-basin`, 'wash');
    frames(game, 0.5);
    expect(view(game).timer).toMatchObject({ stepId: 'rub-palms', duration: 1 });
    expect(view(game).timer?.elapsed).toBeCloseTo(0.5, 5);
    expect(game.procedures.timerFraction()).toBeCloseTo(0.5, 5);
    // Pressing again does not restart the clock.
    expect(act(game, `${HALL}/wash-basin`, 'wash')).toBe(false);
    expect(blocked.at(-1)).toBe('Already in progress: keep looking at it.');

    lookAt(game, [0, 1.6, -11.2]); // down the corridor
    game.update(H);
    expect(view(game).timer).toBeNull();
    expect(stepId(game)).toBe('rub-palms');
    expect(game.procedures.timerFraction()).toBeNull();
    expect(events).toContain('cancelled:rub-palms');

    face(game, AT_BASIN, BASIN, `${HALL}/wash-basin`);
    act(game, `${HALL}/wash-basin`, 'wash');
    frames(game, 0.9);
    expect(stepId(game)).toBe('rub-palms'); // not before its duration
    frames(game, 0.2);
    expect(stepId(game)).toBe('rub-backs');

    act(game, `${HALL}/wash-basin`, 'wash');
    await game.scenes.load('simlab-hub');
    expect(events.at(-1)).toBe('cancelled:rub-backs');
    expect(view(game).timer).toBeNull();
  });

  it('closes the entrance again while required equipment is off', async () => {
    const { game, blocked, events } = await start();
    doSteps(game);
    act(game, `${HALL}/waste-bin`, 'discard');
    expect(view(game).missingEquipment).toEqual(['nitrile-gloves']);
    expect(view(game).status).toBe('in-progress');
    expect(act(game, `${HALL}/door-hub`, 'travel')).toBe(false);
    expect(blocked.at(-1)).toBe('Entry blocked. Put on: nitrile gloves.');

    act(game, `${HALL}/glove-dispenser`, 'wear');
    expect(view(game).status).toBe('ready');
    expect(events.filter((e) => e === 'ready')).toHaveLength(2);
  });

  it('saves progress and worn equipment, and restores them on continue', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage });
    await game.newGame('researcher-male');
    doSteps(game, 'gloves');
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    const loaded = await again.continueGame();
    expect(loaded.ok).toBe(true);
    expect(again.equipment.worn).toEqual(['lab-coat', 'safety-goggles']);
    expect(view(again)).toMatchObject({ status: 'in-progress', completed: 14 });
    expect(stepId(again)).toBe('gloves');
    expect(again.entityStates.get(`${PREP}/lab-coat`, 'taken')).toBe(true);
    expect(again.entityStates.get(`${PREP}/wardrobe`, 'open')).toBe(true);
  });

  it('starts over with a new game', async () => {
    const { game } = await start();
    doSteps(game, 'gloves');
    await game.newGame('researcher-female');
    expect(game.equipment.worn).toEqual([]);
    expect(view(game).status).toBe('not-started');
  });

  it('counts a timed step only after one full, uninterrupted run (no resume)', async () => {
    const { game } = await start();
    doSteps(game, 'rub-palms');
    face(game, AT_BASIN, BASIN, `${HALL}/wash-basin`);
    act(game, `${HALL}/wash-basin`, 'wash');
    frames(game, 0.75);
    lookAt(game, [0, 1.6, -11.2]); // away, 0.25 s short of done
    game.update(H);
    face(game, AT_BASIN, BASIN, `${HALL}/wash-basin`); // back, without pressing again
    frames(game, 3);
    expect(stepId(game)).toBe('rub-palms');
    expect(game.procedures.timerFraction()).toBeNull();
    act(game, `${HALL}/wash-basin`, 'wash'); // starts again from zero
    frames(game, 0.75);
    expect(stepId(game)).toBe('rub-palms');
    frames(game, 0.3);
    expect(stepId(game)).toBe('rub-backs');
  });
});

describe('leaving the clean area and the preparation area', () => {
  const HUB_DOOR = `${HALL}/door-hub`;
  const EXIT = `${PREP}/door-teacher`;

  const travel = walkThrough;

  /** Prepared, through the cleanroom door into the hub, and straight back to the corridor. */
  async function inAndBack(game: Game) {
    doSteps(game);
    await travel(game, HUB_DOOR);
    expect(game.state.session.sceneId).toBe('simlab-hub');
    await travel(game, 'simlab-hub/door-preparation');
  }

  it('comes back from the hub to the corridor end, still prepared, the door open both ways', async () => {
    const { game } = await start();
    await inAndBack(game);
    expect(game.state.session.sceneId).toBe(PREP);
    game.update(H);
    expect(game.state.player.roomId).toBe(HALL);
    // Walked in from the hub: well inside the corridor (its door at z −11.2, in its own coordinates).
    expect(game.state.player.position[2] - game.scenes.origin[2]).toBeGreaterThan(-10.2);
    expect(view(game)).toMatchObject({ status: 'entered', step: null, missingEquipment: [] });
    await travel(game, HUB_DOOR); // not trapped on either side
    expect(game.state.session.sceneId).toBe('simlab-hub');
  });

  it('reports a live status: "entered" only while the entrance would open now', async () => {
    const { game } = await start();
    await inAndBack(game);
    act(game, `${HALL}/waste-bin`, 'discard');
    expect(view(game)).toMatchObject({
      status: 'in-progress',
      step: null,
      missingEquipment: ['nitrile-gloves'],
    });
    expect(game.procedures.entryBlock(view(game).definition)).toBe(
      'Entry blocked. Put on: nitrile gloves.',
    );
    act(game, `${HALL}/glove-dispenser`, 'wear');
    expect(view(game).status).toBe('entered');
  });

  it('never takes used gloves back: they are discarded into the waste bin', async () => {
    const { game } = await start();
    const changes: GameEvents['EquipmentChanged'][] = [];
    game.events.subscribe('EquipmentChanged', (e) => changes.push(e));
    await inAndBack(game);
    const dispenser = `${HALL}/glove-dispenser`;
    const bin = `${HALL}/waste-bin`;
    // Worn, they are used: the dispenser offers nothing for them, the bin to discard them.
    expect(game.interaction.primaryAction(dispenser)?.id).toBe('inspect'); // no take-off
    expect(act(game, dispenser, 'take-off')).toBe(false);
    expect(game.interaction.primaryAction(bin)?.label).toBe('Discard used nitrile gloves');
    expect(act(game, bin, 'discard')).toBe(true);
    expect(changes.at(-1)).toEqual({ itemId: 'nitrile-gloves', worn: false, discarded: true });
    expect(game.equipment.worn).toEqual(['lab-coat', 'safety-goggles']);
    // Nothing more to discard; a fresh pair comes from the dispenser.
    expect(game.interaction.primaryAction(bin)?.id).not.toBe('discard');
    expect(act(game, bin, 'discard')).toBe(false);
    expect(game.interaction.primaryAction(dispenser)?.id).toBe('wear');
  });

  it('keeps PPE in the lab area: the exit is refused until all of it is back', async () => {
    const { game, blocked } = await start();
    const resets: string[] = [];
    game.events.subscribe('ProcedureReset', ({ reason }) => resets.push(reason));
    await inAndBack(game);
    expect(act(game, EXIT, 'travel')).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Take off your PPE before leaving: lab coat, safety goggles, nitrile gloves.',
    );
    // Used gloves into the waste bin (never back into the dispenser); the rest in the wardrobe.
    expect(act(game, `${HALL}/glove-dispenser`, 'take-off')).toBe(false);
    expect(act(game, `${HALL}/waste-bin`, 'discard')).toBe(true);
    expect(act(game, `${PREP}/safety-goggles`, 'take-off')).toBe(true);
    expect(act(game, EXIT, 'travel')).toBe(false);
    expect(blocked.at(-1)).toBe('Take off your PPE before leaving: lab coat.');
    expect(act(game, `${PREP}/lab-coat`, 'take-off')).toBe(true);
    expect(game.entityStates.get(`${PREP}/lab-coat`, 'taken')).toBe(false); // back on its hook
    expect(game.equipment.worn).toEqual([]);

    await travel(game, EXIT);
    expect(game.state.session.sceneId).toBe('teacher-room');
    expect(resets).toEqual([
      'You left the preparation area. Prepare again from the start before entering.',
    ]);
    expect(game.state.progression.procedures[ID]).toEqual({ completed: [], entered: false });

    await travel(game, 'teacher-room/door-preparation');
    expect(view(game)).toMatchObject({ status: 'not-started', completed: 0 });
    expect(act(game, HUB_DOOR, 'travel')).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Entry blocked. Next: Read the cleanroom entry rules on the notice board.',
    );
  });

  it('does not announce a reset when nothing was prepared yet', async () => {
    const { game } = await start();
    const resets: string[] = [];
    game.events.subscribe('ProcedureReset', ({ reason }) => resets.push(reason));
    await travel(game, EXIT);
    await travel(game, 'teacher-room/door-preparation');
    expect(resets).toEqual([]);
    expect(game.state.progression.procedures).toEqual({});
  });

  it('never lets saved step ids skip a step or open the door', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage });
    await game.newGame('researcher-male');
    expect(game.save()?.ok).toBe(true);
    game.dispose();
    // A save edited by hand or written by another version: a late step, an unknown id, entered.
    const data = JSON.parse(storage.read(KEY) ?? '{}') as {
      progression: { procedures: Record<string, unknown> };
    };
    data.progression.procedures[ID] = {
      completed: ['read-rules', 'gloves', 'teleport'],
      entered: true,
    };
    storage.write(KEY, JSON.stringify(data));

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    expect(view(again)).toMatchObject({ status: 'in-progress', completed: 1 });
    expect(again.interaction.perform(HUB_DOOR, 'travel')).toBe(false);
    doSteps(again, 'wet-hands', 'water-on');
    expect(again.state.progression.procedures[ID]?.completed).toEqual(['read-rules', 'water-on']);
    doSteps(again, null, 'wet-hands'); // the gloves step still comes in its turn
    expect(view(again).status).toBe('entered'); // every step really done now, PPE on
  });

  it('saves and restores a prepared player who came back and discarded the gloves', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage });
    await game.newGame('researcher-male');
    await inAndBack(game);
    act(game, `${HALL}/waste-bin`, 'discard');
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    expect(again.equipment.worn).toEqual(['lab-coat', 'safety-goggles']);
    expect(view(again)).toMatchObject({
      status: 'in-progress',
      missingEquipment: ['nitrile-gloves'],
    });
    expect(again.interaction.perform(HUB_DOOR, 'travel')).toBe(false);
    expect(again.interaction.perform(`${HALL}/glove-dispenser`, 'wear')).toBe(true);
    expect(view(again).status).toBe('entered');
    expect(again.interaction.perform(HUB_DOOR, 'travel')).toBe(true);
    untilIdle(again); // the key card on the reader: the door asked to open
  });
});

describe('one press does every step of a run', () => {
  const FAUCET = `${HALL}/faucet`;
  const WARDROBE = `${PREP}/wardrobe`;
  const FAUCET_AT: Vec3 = [-1.4, 1.05, -7.6];
  const WARDROBE_AT: Vec3 = [-2.45, 1.1, -1.2];

  /** Presses `action` for one frame, as a tap on its key. */
  const tap = (game: Game, action: 'interact' | 'moveBack') => {
    game.input.press(action);
    game.update(H);
    game.input.release(action);
  };
  /** Stands before the basin, reads the prompt and presses once. */
  const pressBasin = (game: Game) => {
    face(game, AT_BASIN, FAUCET_AT, FAUCET);
    tap(game, 'interact');
  };
  const pressWardrobe = (game: Game) => {
    face(game, AT_WARDROBE, WARDROBE_AT, WARDROBE);
    tap(game, 'interact');
  };
  /** Frames until the run ends (at most `limit` s): how long it took (s). */
  const untilDone = (game: Game, limit = 20) => {
    let t = 0;
    while (game.procedures.running && t < limit) {
      game.update(H);
      t += H;
    }
    expect(game.procedures.running).toBeNull();
    return t;
  };
  /** Frames until step `id` is being done. */
  const untilStep = (game: Game, id: string) => {
    for (let i = 0; i < 1200; i++) {
      const run = game.procedures.running;
      if (!run) throw new Error(`the run ended before "${id}"`);
      if (run.step.id === id) return;
      game.update(H);
    }
    throw new Error(`"${id}" was never done`);
  };
  const running = (game: Game) => game.entityStates.get(FAUCET, 'running') === true;

  it('washes: every step in order from one press, the water off again at the end', async () => {
    const { game, blocked, events } = await start();
    doSteps(game, 'water-on');
    face(game, AT_BASIN, FAUCET_AT, FAUCET);
    const { yaw, pitch } = game.state.player;
    expect(game.interaction.primaryAction(FAUCET)?.label).toBe('Wash your hands');

    const done: string[] = [];
    const shown = new Set<string>();
    game.events.subscribe('ProcedureStepCompleted', ({ stepId: id }) => done.push(id));
    tap(game, 'interact');
    let t = 0;
    for (; game.procedures.running && t < 20; t += H) {
      const run = game.procedures.running;
      shown.add(`${run.n}/${run.total} ${run.step.id}`);
      expect(game.actions.busy).toBe(true); // held to the end, between the motions too
      game.update(H);
    }
    const steps = view(game)
      .definition.steps.slice(1, 12)
      .map((s) => s.id);
    expect(steps[0]).toBe('water-on');
    expect(steps.at(-1)).toBe('sanitize');
    expect(done).toEqual(steps);
    expect([...shown]).toEqual(steps.map((id, i) => `${i + 1}/11 ${id}`));
    expect(t).toBeGreaterThan(8);
    expect(t).toBeLessThan(11);
    expect([blocked, events]).toEqual([[], []]);
    expect(running(game)).toBe(false);
    expect(game.actions.busy).toBe(false);
    expect(stepId(game)).toBe('lab-coat');
    // The view is given back where it was; the tap is a tap again.
    frames(game, 1.5);
    expect(game.state.player.yaw).toBeCloseTo(yaw, 1);
    expect(game.state.player.pitch).toBeCloseTo(pitch, 1);
    expect(game.interaction.primaryAction(FAUCET)?.id).toBe('water-on');
  });

  it('puts on the coat, the goggles and the gloves from one press at the wardrobe', async () => {
    const { game, blocked, events } = await start();
    doSteps(game, 'lab-coat');
    face(game, AT_WARDROBE, WARDROBE_AT, WARDROBE);
    expect(game.interaction.primaryAction(WARDROBE)?.label).toBe('Put on the protective gear');
    expect(game.interaction.secondaryAction(WARDROBE)?.id).toBe('open');
    const worn: string[] = [];
    game.events.subscribe('EquipmentChanged', ({ itemId }) => worn.push(itemId));
    tap(game, 'interact');
    const t = untilDone(game);
    expect(t).toBeGreaterThan(3);
    expect(t).toBeLessThan(6);
    expect(worn).toEqual(['lab-coat', 'safety-goggles', 'nitrile-gloves']);
    expect(blocked).toEqual([]);
    expect(events).toEqual(['ready']);
    expect(view(game).status).toBe('ready');
  });

  it('starts from any of its things; before its turn the prompt says what comes first', async () => {
    const { game } = await start();
    const asked = (id: string) => {
      const action = game.interaction.primaryAction(id);
      return [action?.label, action && game.interaction.blockedReason(id, action)];
    };
    const wash = ['faucet', 'wash-basin', 'soap-dispenser', 'paper-towels', 'hand-sanitizer'];
    placePlayer(game, AT_BASIN);
    for (const id of wash) {
      expect(asked(`${HALL}/${id}`)).toEqual([
        'Wash your hands',
        'Not yet. Next: Read the cleanroom entry rules on the notice board.',
      ]);
    }
    doSteps(game, 'water-on');
    placePlayer(game, AT_BASIN);
    for (const id of wash) expect(asked(`${HALL}/${id}`)).toEqual(['Wash your hands', null]);
    const gear = ['wardrobe', 'lab-coat', 'safety-goggles', 'glove-dispenser'];
    placePlayer(game, AT_WARDROBE);
    for (const id of gear) {
      expect(asked(`${PREP}/${id}`)).toEqual([
        'Put on the protective gear',
        `Not yet. Next: ${WASH}`,
      ]);
    }
    doSteps(game, 'lab-coat', 'water-on');
    placePlayer(game, AT_WARDROBE);
    for (const id of gear)
      expect(asked(`${PREP}/${id}`)).toEqual(['Put on the protective gear', null]);
    // The gloves by the clean area's door are for a fresh pair: the coat hangs in the wardrobe.
    placePlayer(game, [-0.69, 0, -9.1]);
    expect(asked(`${HALL}/glove-dispenser`)).toEqual([
      'Put on the protective gear',
      `Not yet. Next: ${GEAR}`,
    ]);
    // In the doors' way: the press steps back first; opened alone, they wait for the player to.
    placePlayer(game, [-1.9, 0, -1.2]);
    expect(asked(WARDROBE)[1]).toBeNull();
    expect(game.interaction.refusal(WARDROBE, 'open')).toMatch(/step back/i);
  });

  // Walked up to until it stopped them, the wardrobe's doors had no room to open (2026-12-29).
  it.each([
    [-1.8, -1.2],
    [-1.9, -0.7],
    [-2.1, -1.2],
    [-2.1, -1.7],
  ])('dresses from right against the wardrobe (%s, %s): a step back first', async (x, z) => {
    const { game, blocked } = await start();
    doSteps(game, 'lab-coat');
    placePlayer(game, [x, 0, z]);
    lookAt(game, WARDROBE_AT);
    frames(game, 0.1);
    expect(game.interaction.primaryAction(WARDROBE)?.id).toBe('do-steps');
    expect(game.interaction.perform(WARDROBE, 'do-steps')).toBe(true);
    const { position } = game.state.player;
    let far = x;
    let t = 0;
    for (; game.procedures.running && t < 20; t += H) {
      game.update(H);
      if (game.hinges.fraction(WARDROBE) === 0) {
        far = Math.max(far, position[0]);
        expect(position[2]).toBeCloseTo(z, 2); // straight back
      }
    }
    expect(t).toBeLessThan(7);
    expect(blocked).toEqual([]);
    expect(view(game).status).toBe('ready');
    expect(far).toBeGreaterThan(x + 0.05);
    expect(far).toBeLessThan(-1.4); // no further than the doors take
  });

  // Its state said open and its leaves were shut: all three were put on through them (2026-12-30).
  it('steps back from doors another player opened, and takes nothing out before they are', async () => {
    const { game, blocked } = await start();
    doSteps(game, 'lab-coat');
    placePlayer(game, [-2.08, 0, -1.2]);
    lookAt(game, WARDROBE_AT);
    game.entityStates.set(WARDROBE, 'open', true); // as another player's state arrives
    frames(game, 1);
    expect(game.hinges.fraction(WARDROBE)).toBe(0); // they wait for this player
    expect(game.interaction.refusal(`${PREP}/lab-coat`, 'wear')).toBe('Step back to open it.');
    const open: number[] = [];
    game.events.subscribe('EquipmentChanged', () => open.push(game.hinges.fraction(WARDROBE)));
    expect(game.interaction.perform(WARDROBE, 'do-steps')).toBe(true);
    untilDone(game);
    expect(open).toEqual([1, 1, 1]);
    expect(blocked).toEqual([]);
    expect(view(game).status).toBe('ready');
  });

  // The wait ran out just as the leaves set off: the coat came through them (2026-12-30).
  it('takes nothing out through doors that set off as the wait for them ends', async () => {
    let halfway = 0;
    for (let held = 1; held < 3; held += 0.2) {
      const { game } = await start();
      doSteps(game, 'lab-coat');
      const open: number[] = [];
      game.events.subscribe('EquipmentChanged', () => open.push(game.hinges.fraction(WARDROBE)));
      const leaves = vi.spyOn(game.hinges, 'update').mockReturnValue(); // someone in their way
      pressWardrobe(game);
      frames(game, held);
      leaves.mockRestore();
      untilDone(game);
      if (open.length === 0) {
        halfway++;
        frames(game, 2); // they open all the same: one more press does the rest
        pressWardrobe(game);
        untilDone(game);
      }
      expect(open).toEqual([1, 1, 1]);
    }
    expect(halfway).toBeGreaterThan(0);
  });

  it.each([
    ['shut', false],
    ['opened by another player', true],
  ])('says why when there is no room to step back, the wardrobe %s', async (_, open) => {
    const { game, blocked } = await start();
    doSteps(game, 'lab-coat');
    const stand = game.world.entity(`${PREP}/chair`)!.item;
    game.world.spawn(
      entityFromPlacement(
        PREP,
        { id: 'chair-behind', item: 'chair', position: [-1.45, 0, -1.2], rotationY: 0, params: {} },
        stand,
      ),
    );
    placePlayer(game, [-2.05, 0, -1.2]);
    lookAt(game, WARDROBE_AT);
    if (open) game.entityStates.set(WARDROBE, 'open', true);
    frames(game, 0.1);
    expect(game.interaction.perform(WARDROBE, 'do-steps')).toBe(true);
    expect(untilDone(game)).toBeLessThan(3);
    expect(blocked).toEqual(['Step back to open it.']);
    expect(stepId(game)).toBe('lab-coat');
    expect(game.equipment.worn).toEqual([]);
  });

  // The step's time and what ended the run fell in one frame, and the step counted (2026-12-30).
  it.each<[string, (game: Game) => void]>([
    ['someone turns the water off', (game) => game.entityStates.set(FAUCET, 'running', false)],
    ['the player steps back', (game) => game.input.press('moveBack')],
    [
      'something takes the hands',
      (game) => vi.spyOn(game.interaction, 'heldId', 'get').mockReturnValue('a-beaker'),
    ],
  ])('counts no step in the last frame of which %s', async (_, interrupt) => {
    const { game } = await start();
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'rinse');
    const done: string[] = [];
    game.events.subscribe('ProcedureStepCompleted', ({ stepId: id }) => done.push(id));
    const frame = H * (game.procedures.running?.run.pace ?? 1);
    const left = () => {
      const { timer } = view(game);
      return timer ? timer.duration - timer.elapsed : Infinity;
    };
    for (let i = 0; i < 300 && left() > frame; i++) game.update(H);
    expect(left()).toBeLessThanOrEqual(frame);
    interrupt(game);
    game.update(H);
    expect(done).toEqual([]);
    expect(stepId(game)).toBe('rinse');
  });

  it('stops once the player is no longer at the basin, or the basin is gone', async () => {
    const { game } = await start();
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'rub-backs');
    placePlayer(game, [12, 0, 3]);
    untilDone(game, 0.1);
    expect(stepId(game)).toBe('rub-backs');
    expect(running(game)).toBe(false);

    pressBasin(game);
    untilStep(game, 'rub-fingers');
    frames(game, 0.3);
    game.world.despawn(`${HALL}/wash-basin`);
    untilDone(game, 0.1);
    expect(stepId(game)).toBe('rub-fingers');
  });

  it('does not start without one of its things', async () => {
    const { game, blocked } = await start();
    doSteps(game, 'water-on');
    game.world.despawn(`${HALL}/soap-dispenser`);
    face(game, AT_BASIN, FAUCET_AT, FAUCET);
    expect(game.interaction.perform(FAUCET, 'do-steps')).toBe(false);
    expect(blocked).toEqual([`Not yet. Next: ${WASH}`]);
    expect(game.procedures.running).toBeNull();
  });

  it('stops when the player walks away: water off, and the next press goes on from there', async () => {
    const { game } = await start();
    const ended: GameEvents['ProcedureRunEnded'][] = [];
    game.events.subscribe('ProcedureRunEnded', (e) => ended.push(e));
    doSteps(game, 'water-on');
    game.input.press('moveForward'); // still held from walking up: no wish to leave
    pressBasin(game);
    untilStep(game, 'rub-fingers');
    expect(running(game)).toBe(true);
    game.input.release('moveForward');
    tap(game, 'moveBack');
    expect(game.procedures.running).toBeNull();
    expect(game.actions.busy).toBe(false);
    expect(game.procedures.timerFraction()).toBeNull();
    expect(running(game)).toBe(false);
    expect(stepId(game)).toBe('rub-fingers');
    expect(ended).toMatchObject([{ runId: 'wash-hands', done: false }]);
    expect(ended[0]?.reason).toBeTruthy();

    const done: string[] = [];
    game.events.subscribe('ProcedureStepCompleted', ({ stepId: id }) => done.push(id));
    pressBasin(game);
    expect(game.procedures.running?.n).toBe(6);
    untilDone(game);
    // The rinse needs the water: turned on again on the way, and off after.
    expect(done).toEqual([
      'rub-fingers',
      'rub-thumbs',
      'rinse',
      'water-off',
      'dry-hands',
      'sanitize',
    ]);
    expect(running(game)).toBe(false);
    expect(ended.at(-1)).toMatchObject({ runId: 'wash-hands', done: true, reason: null });
  });

  it('starts though a last step towards the basin was tapped in the frame of the press', async () => {
    const { game, blocked } = await start();
    doSteps(game, 'water-on');
    face(game, AT_BASIN, FAUCET_AT, FAUCET);
    game.input.press('moveForward'); // at a few frames a second both keys fall in one frame
    game.input.release('moveForward');
    tap(game, 'interact');
    expect(game.procedures.running?.step.id).toBe('water-on');
    untilStep(game, 'wet-hands');
    expect(blocked).toEqual([]);
    tap(game, 'moveBack'); // the next tap is a wish to leave, as ever
    expect(game.procedures.running).toBeNull();
  });

  it('stops for the stick once it was let go of, and before a step took effect', async () => {
    const { game } = await start();
    doSteps(game, 'water-on');
    game.input.stickY = -1;
    pressBasin(game);
    frames(game, 0.1);
    expect(game.procedures.running).not.toBeNull();
    game.input.stickY = 0;
    game.update(H);
    game.input.stickY = 1;
    game.update(H);
    game.input.stickY = 0;
    expect(game.procedures.running).toBeNull();
    frames(game, 2); // the hand on its way to the handle never turns it
    expect(running(game)).toBe(false);
    expect(stepId(game)).toBe('water-on');
  });

  it('waits while the game is paused, and goes on after', async () => {
    const { game } = await start();
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'rub-palms');
    game.pause();
    frames(game, 5);
    expect(game.procedures.running?.step.id).toBe('rub-palms');
    game.resume();
    untilDone(game);
    expect(stepId(game)).toBe('lab-coat');
  });

  it('turns the water on again when someone else turned it off, but not for ever', async () => {
    const { game } = await start();
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'wet-hands');
    game.entityStates.set(FAUCET, 'running', false); // as another player's state arrives
    untilDone(game);
    expect(stepId(game)).toBe('lab-coat');

    await game.newGame('researcher-female');
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'wet-hands');
    for (let i = 0; i < 1200 && game.procedures.running; i++) {
      if (running(game)) game.entityStates.set(FAUCET, 'running', false);
      game.update(H);
    }
    expect(game.procedures.running).toBeNull();
    expect(game.actions.busy).toBe(false);
    expect(stepId(game)).toBe('wet-hands');
  });

  it('opens the wardrobe again when someone closed it', async () => {
    const { game } = await start();
    doSteps(game, 'lab-coat');
    pressWardrobe(game);
    untilStep(game, 'goggles');
    game.entityStates.set(WARDROBE, 'open', false);
    untilDone(game);
    expect(view(game).status).toBe('ready');
  });

  it('ends with the scene, and a save made in the middle can be finished', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage });
    await game.newGame('researcher-male');
    doSteps(game, 'water-on');
    pressBasin(game);
    untilStep(game, 'rub-backs');
    expect(game.save()?.ok).toBe(true);
    const saved = storage.read(KEY)!;
    expect(saved).toContain('"running":true');
    await game.scenes.load('simlab-hub');
    expect(game.procedures.running).toBeNull();
    expect(game.actions.busy).toBe(false);
    expect(running(game)).toBe(false);
    game.dispose();
    storage.write(KEY, saved); // (arriving in the hub saved over it)

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    expect(stepId(again)).toBe('rub-backs');
    expect(running(again)).toBe(false); // it was running as saved: nobody is at the basin
    pressBasin(again);
    untilDone(again);
    pressWardrobe(again);
    untilDone(again);
    expect(view(again).status).toBe('ready');
  });

  it('finishes a save of the old order (coat and goggles first)', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await bootTestGame({ storage });
    await game.newGame('researcher-male');
    expect(game.save()?.ok).toBe(true);
    game.dispose();
    const data = JSON.parse(storage.read(KEY) ?? '{}') as {
      player: { equipment: string[] };
      progression: { procedures: Record<string, unknown> };
      world: { entityStates: Record<string, unknown> };
    };
    const old = ['read-rules', 'lab-coat', 'goggles', 'water-on', 'wet-hands', 'take-soap'];
    data.progression.procedures[ID] = { completed: old, entered: false };
    data.player.equipment = ['lab-coat', 'safety-goggles'];
    data.world.entityStates[`${PREP}/lab-coat`] = { taken: true };
    data.world.entityStates[`${PREP}/safety-goggles`] = { taken: true };
    data.world.entityStates[FAUCET] = { running: true };
    storage.write(KEY, JSON.stringify(data));

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    expect(stepId(again)).toBe('rub-palms');
    expect(running(again)).toBe(false);
    pressBasin(again);
    untilDone(again);
    expect(stepId(again)).toBe('gloves'); // the coat and the goggles are on already
    // Only the gloves are left: the box by the door has them too.
    face(again, [-0.69, 0, -9.1], [-1.4, 1.16, -9.1], `${HALL}/glove-dispenser`);
    tap(again, 'interact');
    untilDone(again);
    expect(view(again).status).toBe('ready');
  });

  it('dresses again with one press after everything was taken off, one piece by its own', async () => {
    const { game } = await start();
    doSteps(game);
    act(game, `${HALL}/waste-bin`, 'discard');
    expect(game.interaction.primaryAction(`${PREP}/glove-dispenser`)?.id).toBe('wear');
    act(game, `${PREP}/safety-goggles`, 'take-off');
    // Two pieces off: the press puts them on, but the coat still worn is only to be taken off, and
    // by the clean area's door, far from the wardrobe, its gloves go on by themselves.
    placePlayer(game, AT_WARDROBE);
    expect(game.interaction.primaryAction(`${PREP}/safety-goggles`)?.id).toBe('do-steps');
    expect(game.interaction.primaryAction(`${PREP}/lab-coat`)?.id).toBe('take-off');
    placePlayer(game, [-0.69, 0, -9.1]);
    expect(game.interaction.primaryAction(`${HALL}/glove-dispenser`)?.id).toBe('wear');
    placePlayer(game, AT_WARDROBE);
    act(game, `${PREP}/lab-coat`, 'take-off');
    pressWardrobe(game);
    untilDone(game);
    expect(view(game).status).toBe('ready');
  });

  it('turns the view at once with reduced motion', async () => {
    const { game } = await bootTestGame({ reducedMotion: () => true });
    await game.newGame('researcher-female');
    doSteps(game, 'water-on');
    const towels = `${HALL}/paper-towels`;
    face(game, AT_BASIN, game.world.entity(towels)!.pose.position, towels);
    const { yaw } = game.state.player;
    tap(game, 'interact');
    game.update(H);
    const straight = Math.PI / 2; // the handle is right in front, the towels to the right of it
    expect(Math.abs(yaw - straight)).toBeGreaterThan(0.3);
    expect(game.state.player.yaw).toBeCloseTo(straight, 1);
    untilDone(game);
    game.update(H);
    expect(game.state.player.yaw).toBeCloseTo(yaw, 5);
  });
});
