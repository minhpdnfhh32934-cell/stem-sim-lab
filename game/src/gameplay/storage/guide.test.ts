import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { oldPhysicsHall } from '../../game/parkedPhysics';
import { basesAsBefore, BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runPieceOf } from '../experiment/guideCard';
import { SLOT_SNAP_M, STAGED_KEY, toFrameLocal } from '../experiment/stationLayout';
import { AT_WORK_KEY } from '../experiment/workPositions';
import { headingOf } from '../interaction/hold';
import { TaskDefinitionSchema } from '../task/task';
import { guideTask } from './guide';
import { OUT_KEY } from './stock';

const H = 1 / 60;
const LAB = 'physics-lab';
/** Phase N11: the free-fall tower on its floor bay in Kinematics, its shelf FF beside it. */
const TOWER = 'phys-kinematics/tower';
/** The lever stays a parked experiment: it is moved between two benches of the old hall. */
const LEVER = `${LAB}/lever`;
/** The tower's desk point (spec §3: the old desk's offset turned with the tower). */
const AT_TOWER: Vec3 = [-2.75, 0, -17.15];
/** The nine open stations (Phase N11), their apparatus at work, their parts on their own shelf. */
const OPEN: Record<string, string> = {
  'projectile-motion': 'PM',
  'measuring-speed': 'MS',
  'free-fall': 'FF',
  'newtons-second-law': 'NL',
  'ohms-law': 'OL',
  'cell-emf': 'CE',
  'electrical-power': 'EP',
  capacitor: 'CP',
  'electric-field': 'EF',
};

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};

function setDownFrom(game: Game, stand: Vec3, spot: Vec3): boolean {
  placePlayer(game, stand);
  lookAt(game, spot);
  frames(game, 0.5);
  const ok = game.interaction.setDown();
  frames(game, 1.5);
  return ok;
}

describe('beginner guides and fixed bench/station staging slots', () => {
  /** The shipped game: the Physics wing by topic room. */
  let game: Game;
  /** The old hall (parkedPhysics.ts): every physics guide, the lever moved between benches. */
  let hall: Game;

  beforeAll(async () => {
    ({ game } = await bootTestGame());
    await game.newGame('researcher-male');
    await game.scenes.load(LAB);
    frames(game, 0.5);
    ({ game: hall } = await bootTestGame({ content: oldPhysicsHall() }));
    await hall.newGame('researcher-male');
    await hall.scenes.load(LAB);
    frames(hall, 0.5);
  }, 60_000);

  it.each([
    ['the shipped labs', () => game],
    ['the old Physics hall', () => hall],
  ])('gives every experiment across %s non-empty en and vi steps in logical order', (_, of) => {
    const game = of();
    const texts = game.wallScreen['deps'].texts;
    let totalGuides = 0;

    for (const scene of game.content.scenes.all()) {
      if (scene.kind !== 'world') continue;
      for (const { guides } of game.wallScreen.topics(scene.id)) {
        for (const guide of guides) {
          totalGuides++;
          const id = guide.definition.id;
          expect(guide.steps.length, `${id} has steps`).toBeGreaterThan(0);

          for (const step of guide.steps) {
            expect(step.instruction.trim().length, `${id}/${step.id} en`).toBeGreaterThan(0);
            expect(step.vi?.instruction?.trim().length ?? 0, `${id}/${step.id} vi`).toBeGreaterThan(
              0,
            );
            expect(step.instruction, `${id}/${step.id} en placeholders`).not.toMatch(/\{\w+\}/);
            expect(step.vi?.instruction ?? '', `${id}/${step.id} vi placeholders`).not.toMatch(
              /\{\w+\}/,
            );
          }

          if (guide.byHand) {
            const firstSetup = guide.steps.findIndex((s) => s.kind === 'setup');
            const firstRun = guide.steps.findIndex((s) => s.kind === 'run');
            const firstResults = guide.steps.findIndex((s) => s.kind === 'results');
            const lastTakeOrPlace = guide.steps.reduce(
              (acc, s, idx) => (s.kind === 'take' || s.kind === 'place' ? idx : acc),
              -1,
            );
            if (lastTakeOrPlace >= 0 && firstSetup >= 0) {
              expect(lastTakeOrPlace, `${id} take/place before setup`).toBeLessThan(firstSetup);
            }
            if (firstSetup >= 0 && firstRun >= 0) {
              expect(firstSetup, `${id} setup before run`).toBeLessThan(firstRun);
            }
            if (firstRun >= 0 && firstResults >= 0) {
              expect(firstRun, `${id} run before results`).toBeLessThan(firstResults);
            }
          }

          const task = guideTask(guide, texts);
          expect(() => TaskDefinitionSchema.parse(task), `${id} valid task`).not.toThrow();
          for (const step of task.steps) {
            expect(step.instruction.trim().length, `${id} task/${step.id} en`).toBeGreaterThan(0);
            expect(
              step.vi?.instruction?.trim().length ?? 0,
              `${id} task/${step.id} vi`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }

    expect(totalGuides).toBeGreaterThan(30);
  });

  it('takes each open station’s parts from its own shelf beside its bench; its apparatus is already at work', () => {
    for (const [id, code] of Object.entries(OPEN)) {
      const guide = game.wallScreen.guideOf(LAB, id)!;
      expect(guide, id).not.toBeNull();
      expect(guide.byHand, id).toBe(true);
      const ids = guide.steps.map((s) => s.id);
      // Phase N11: the apparatus stands at work on its own bench (or floor bay): no base to fetch.
      expect(ids, id).not.toContain('take.base');
      expect(ids, id).not.toContain('place.base');
      // On its bench, at its work position (the launcher and the tower stand on the floor).
      const base = game.world.entity(guide.stationId)!;
      if (base.item.portable && base.pose.position[1] > 0.5) {
        expect(game.entityStates.get(guide.stationId, AT_WORK_KEY), id).toBe(true);
      }
      const takes = guide.steps.filter((s) => s.kind === 'take');
      expect(takes.length, id).toBeGreaterThan(0);
      for (const take of takes) {
        expect(take.instruction, `${id}/${take.id}`).toMatch(
          new RegExp(`from shelf ${code}[1-3] beside this bench`),
        );
        expect(take.instruction).not.toMatch(/cabinet|walk to|go to/i);
        expect(take.vi?.instruction, `${id}/${take.id} vi`).toMatch(
          new RegExp(`ngăn ${code}[1-3] trên kệ cạnh bàn này`),
        );
      }
    }
    // A parked experiment's guide (the old hall) still sends the player to its cabinet.
    const lever = hall.wallScreen.guideOf(LAB, 'moment-of-force')!;
    expect(lever.steps.find((s) => s.id === 'take.base')?.instruction).toMatch(/shelf F4/);
  });

  it('free-fall guide leads each stocked piece to its exact fixed staging slot and snaps it there', () => {
    const guide = game.wallScreen.guideOf(LAB, 'free-fall')!;
    expect(guide.byHand).toBe(true);

    const pieces = ['magnet', 'ball', 'light-gate', 'timer', 'motion-sensor'] as const;
    for (const piece of pieces) {
      const takeIdx = guide.steps.findIndex((s) => s.id === `take.${piece}`);
      const placeIdx = guide.steps.findIndex((s) => s.id === `place.${piece}`);
      expect(takeIdx, `take.${piece}`).toBeGreaterThanOrEqual(0);
      expect(placeIdx, `place.${piece}`).toBe(takeIdx + 1);
      expect(guide.steps[placeIdx]?.done).toEqual({
        kind: 'state',
        key: STAGED_KEY,
        value: true,
      });
    }

    const layout = game.stations.stagingLayout(TOWER);
    expect(layout).not.toBeNull();
    expect(layout!.slots.map((s) => s.slot.piece)).toEqual([...pieces]);

    // Follow the free-fall guide and carry the electromagnet from FF3 to its fixed slot.
    expect(game.wallScreen.guide(LAB, 'free-fall')).toBe(true);
    frames(game, 0.3);
    expect(game.tasks.active?.step.id).toBe('take.magnet');
    // At the tower (within 3 m of its shelf): the piece is outlined on the shelf, no floor path.
    placePlayer(game, AT_TOWER);
    for (let i = 0; i < 30; i++) game.update(H);
    expect(game.taskGuide.objects).toEqual(['phys-kinematics/tower-magnet']);
    expect(game.taskGuide.path).toEqual([]);

    const magnetId = 'phys-kinematics/tower-magnet';
    takeFromShelf(game, magnetId, BEFORE_STATION_SHELF);
    frames(game, 0.3);

    expect(game.tasks.active?.step.id).toBe('place.magnet');
    const expectedSlot = layout!.slots.find((s) => s.slot.piece === 'magnet')!;
    const guidedSlot = game.taskGuide.slot;
    expect(guidedSlot).not.toBeNull();
    expect(guidedSlot!.position[0]).toBeCloseTo(expectedSlot.position[0], 3);
    expect(guidedSlot!.position[2]).toBeCloseTo(expectedSlot.position[2], 3);

    // Walk to the tower and aim slightly off the slot centre: physics snaps it cleanly to the slot.
    // (The tower's front faces +x: its slots' "in front" is east, their "right" is north.)
    walk(game, [AT_TOWER]);
    const standBeforeSlot: Vec3 = [expectedSlot.position[0] + 0.85, 0, expectedSlot.position[2]];
    const aimNear: Vec3 = [expectedSlot.position[0] + 0.08, 0, expectedSlot.position[2] - 0.1];
    expect(setDownFrom(game, standBeforeSlot, aimNear)).toBe(true);

    const magnet = game.world.entity(magnetId)!;
    expect(magnet.pose.position[0]).toBeCloseTo(expectedSlot.position[0], 2);
    expect(magnet.pose.position[2]).toBeCloseTo(expectedSlot.position[2], 2);
    const yawDiff = Math.atan2(
      Math.sin(headingOf(magnet.pose.rotation) - expectedSlot.yaw),
      Math.cos(headingOf(magnet.pose.rotation) - expectedSlot.yaw),
    );
    expect(Math.abs(yawDiff)).toBeLessThan(0.05);
    expect(game.entityStates.get(magnetId, STAGED_KEY)).toBe(true);
    expect(game.tasks.active?.step.id).toBe('take.ball');

    game.wallScreen.stopGuiding();
  });

  it('marks optional extras skippable and leads the run and the results to their own pieces', () => {
    // Free fall: the motion sensor is an extra; the timer shows the results, the magnet runs it.
    // (In the old hall: every physics guide by hand, the parked ones' too.)
    const game = hall;
    const freeFall = game.wallScreen.guideOf(LAB, 'free-fall')!;
    const step = (id: string) => freeFall.steps.find((s) => s.id === id)!;
    for (const id of ['take.motion-sensor', 'place.motion-sensor', 'setup.sensor']) {
      expect(step(id).optional, id).toBe(true);
    }
    for (const id of ['take.magnet', 'take.timer', 'setup.timer', 'run', 'results']) {
      expect(step(id).optional, id).toBeFalsy();
    }
    expect(step('run').objects).toEqual(['tower-magnet']);
    const task = guideTask(freeFall, game.wallScreen['deps'].texts);
    expect(task.steps.find((s) => s.id === 'setup.sensor')?.optional).toBe(true);

    // Every guide by hand, in every lab: the run outlines the piece that starts it, the results
    // the piece that shows them (else the tablet is named), settings are optional milestones.
    let powered = 0;
    for (const scene of game.content.scenes.all()) {
      if (scene.kind !== 'world') continue;
      for (const { guides } of game.wallScreen.topics(scene.id)) {
        for (const guide of guides) {
          if (!guide.byHand) continue;
          const { definition, station, room } = guide;
          const id = definition.id;
          const placement = (pid: string) => room.placements.find((p) => p.id === pid);
          const run = guide.steps.find((s) => s.id === 'run')!;
          const starter = runPieceOf(definition);
          // (A pour's source may be a material, not a piece: the station is outlined as before.)
          if (starter && starter.way !== 'drive' && starter.piece !== station.params.piece) {
            for (const o of run.objects) {
              expect(placement(o)?.params.piece, `${id} run outlines ${o}`).toBe(starter.piece);
            }
          }
          if (starter?.way === 'power' && !definition.procedure.some((p) => p.key)) {
            powered++;
            expect(run.instruction, `${id} run says the switch`).toMatch(
              /switch on .+ “Switch on”/,
            );
          }
          const results = guide.steps.find((s) => s.id === 'results');
          if (results) {
            const shows = results.objects.every((o) =>
              game.content.items
                .tryGet(placement(o)?.item ?? '')
                ?.interactions.includes('results-display'),
            );
            expect(
              shows || (results.objects[0] === station.id && /tablet/i.test(results.instruction)),
              `${id} results on their piece (${results.objects.join(', ')})`,
            ).toBe(true);
          }
          const skippable = new Set(
            (definition.workspace?.setup ?? [])
              .filter((s) => s.optional || s.after.length > 0)
              .map((s) => `setup.${s.id}`),
          );
          for (const s of guide.steps) {
            if (s.kind === 'adjust') {
              expect(s.optional, `${id}/${s.id}`).toBe(true);
              expect(s.done?.kind, `${id}/${s.id}`).toBe('milestone');
            }
            if (s.kind === 'setup' && s.optional) {
              expect(skippable.has(s.id), `${id}/${s.id} optional or after one`).toBe(true);
            }
          }
        }
      }
    }
    expect(powered).toBeGreaterThan(0);
  });

  it('produces identical bench-relative staging slots when set up on two different benches', () => {
    const game = hall; // the lever and the O-desk's benches: the old hall
    // Bench 1: lever-bench at [17, 0, -3.6], rotY = π (facing north).
    takeFromShelf(game, LEVER);
    walk(game, [
      [game.state.player.position[0], 0, -8.8],
      [17, 0, -8.8],
      [17, 0, -5.1],
    ]);
    expect(setDownFrom(game, [17, 0, -5.1], [17.1, 0.9, -3.7])).toBe(true);
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(true);

    const layoutA = game.stations.stagingLayout(LEVER);
    expect(layoutA).not.toBeNull();
    expect(layoutA!.frame.surface).toBe('bench');
    const localA = layoutA!.slots.map((ws) => ({
      piece: ws.slot.piece,
      ...toFrameLocal(layoutA!.frame, ws.position, ws.yaw),
    }));

    // Lift the lever and move it to Bench 2: ohm-bench at [5, 0, 3.6], rotY = 0 (facing south).
    placePlayer(game, [17, 0, -5.1]);
    lookAt(game, [17, 1.0, -3.6]);
    frames(game, 0.2);
    expect(game.interaction.perform(LEVER, 'grab')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.interaction.heldId).toBe(LEVER);
    // Let the lifted apparatus come into the hands before turning away from the bench to walk.
    frames(game, 0.5);

    walk(game, [
      [17, 0, -8.8],
      [2, 0, -8.8],
      [2, 0, 5.1],
      [5, 0, 5.1],
    ]);
    expect(game.interaction.heldId).toBe(LEVER);
    expect(setDownFrom(game, [5, 0, 5.1], [4.9, 0.9, 3.7])).toBe(true);
    expect(game.entityStates.get(LEVER, AT_WORK_KEY)).toBe(true);

    const layoutB = game.stations.stagingLayout(LEVER);
    expect(layoutB).not.toBeNull();
    expect(layoutB!.frame.surface).toBe('bench');
    // Different world position and opposite rotation, identical relative slots and facing.
    expect(
      Math.hypot(
        layoutA!.frame.origin[0] - layoutB!.frame.origin[0],
        layoutA!.frame.origin[2] - layoutB!.frame.origin[2],
      ),
    ).toBeGreaterThan(5);
    const localB = layoutB!.slots.map((ws) => ({
      piece: ws.slot.piece,
      ...toFrameLocal(layoutB!.frame, ws.position, ws.yaw),
    }));

    expect(localB.length).toBe(localA.length);
    for (let i = 0; i < localA.length; i++) {
      expect(localB[i]!.piece).toBe(localA[i]!.piece);
      expect(localB[i]!.at[0], `${localA[i]!.piece} x`).toBeCloseTo(localA[i]!.at[0], 4);
      expect(localB[i]!.at[1], `${localA[i]!.piece} z`).toBeCloseTo(localA[i]!.at[1], 4);
      expect(localB[i]!.yaw, `${localA[i]!.piece} yaw`).toBeCloseTo(localA[i]!.yaw, 4);
    }
  });
});

describe('staging-slot snapping boundaries and saved poses', () => {
  it('keeps pieces loaded from a save at non-slot poses on a circuit bench after several frames', async () => {
    const storage = new MemorySaveStorage();
    const first = await bootTestGame({ storage, content: oldPhysicsHall() });
    await first.game.newGame('researcher-male');
    basesAsBefore(first.game);
    await first.game.scenes.load(LAB);
    frames(first.game, 0.5);
    placePlayer(first.game, [9.1, 0, 5.05]);
    expect(first.game.save()?.ok).toBe(true);
    first.game.dispose();

    const saveKey = [...storage.data.keys()].find(
      (k) => k.startsWith('simlab.save.') && !k.endsWith('.backup'),
    )!;
    const saved = JSON.parse(storage.read(saveKey) ?? '{}') as {
      world: {
        objects: Record<string, { position: number[]; rotation: number[] }>;
        entityStates: Record<string, Record<string, unknown>>;
      };
    };
    const leadsId = `${LAB}/emf-leads`;
    const leadsHalfH = first.game.content.items.get('lead-set').visual.size[1] / 2;
    const leadsAt: Vec3 = [9.82, 0.9 + leadsHalfH, 3.8];
    const supplyId = `${LAB}/power-supply`;
    const supplyHalfH = first.game.content.items.get('dc-supply').visual.size[1] / 2;
    const supplyAt: Vec3 = [7.82, 0.9 + supplyHalfH, 3.6];
    saved.world.objects[leadsId] = { position: [...leadsAt], rotation: [0, 0, 0, 1] };
    saved.world.entityStates[leadsId] = {
      ...saved.world.entityStates[leadsId],
      [OUT_KEY]: true,
    };
    saved.world.objects[supplyId] = { position: [...supplyAt], rotation: [0, 0, 0, 1] };
    saved.world.entityStates[supplyId] = {
      ...saved.world.entityStates[supplyId],
      [OUT_KEY]: true,
    };
    storage.write(saveKey, JSON.stringify(saved));

    const again = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.game.continueGame()).ok).toBe(true);
    frames(again.game, 1.5);

    const emfLayout = again.game.stations.stagingLayout(`${LAB}/emf`);
    expect(emfLayout).not.toBeNull();
    const leadsSlot = emfLayout!.slots.find((s) => s.slot.piece === 'leads')!;
    expect(
      Math.hypot(leadsAt[0] - leadsSlot.position[0], leadsAt[2] - leadsSlot.position[2]),
    ).toBeGreaterThan(SLOT_SNAP_M);

    const leads = again.game.world.entity(leadsId)!;
    const supply = again.game.world.entity(supplyId)!;
    expect(leads.pose.position[0]).toBeCloseTo(leadsAt[0], 2);
    expect(leads.pose.position[1]).toBeCloseTo(leadsAt[1], 2);
    expect(leads.pose.position[2]).toBeCloseTo(leadsAt[2], 2);
    expect(supply.pose.position[0]).toBeCloseTo(supplyAt[0], 2);
    expect(supply.pose.position[1]).toBeCloseTo(supplyAt[1], 2);
    expect(supply.pose.position[2]).toBeCloseTo(supplyAt[2], 2);
    again.game.dispose();
    await flush();
  }, 60_000);

  it('keeps the aimed point when a meter is set down farther than SLOT_SNAP_M from its staging slot', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    basesAsBefore(game);
    await game.scenes.load(LAB);
    frames(game, 0.5);

    for (const [stationId, bx] of [
      [`${LAB}/emf`, 9],
      [`${LAB}/power`, 7],
      [`${LAB}/circuit`, 5],
    ] as const) {
      const layout = game.stations.stagingLayout(stationId);
      expect(layout, stationId).not.toBeNull();
      for (const [piece, ax, az] of [
        ['voltmeter', bx + 0.82, 3.8],
        ['ammeter', bx + 0.82, 3.45],
      ] as const) {
        const slot = layout!.slots.find((s) => s.slot.piece === piece)!;
        expect(
          Math.hypot(ax - slot.position[0], az - slot.position[2]),
          `${stationId} ${piece} outside SLOT_SNAP_M`,
        ).toBeGreaterThan(SLOT_SNAP_M);
      }
    }
    const voltmeterAt: Vec3 = [9.82, 0.9, 3.8];
    const ammeterAt: Vec3 = [9.82, 0.9, 3.45];

    const stand: Vec3 = [9.1, 0, 5.05];
    const fromD: readonly Vec3[] = [[12, 0, 6.6], [9.1, 0, 6.6], stand];

    const voltmeterId = `${LAB}/ohm-voltmeter`;
    takeFromShelf(game, voltmeterId);
    walk(game, fromD);
    expect(setDownFrom(game, stand, voltmeterAt)).toBe(true);
    frames(game, 0.5);
    const voltmeter = game.world.entity(voltmeterId)!;
    expect(voltmeter.pose.position[0]).toBeCloseTo(voltmeterAt[0], 2);
    expect(voltmeter.pose.position[2]).toBeCloseTo(voltmeterAt[2], 2);

    const ammeterId = `${LAB}/ohm-ammeter`;
    takeFromShelf(game, ammeterId);
    walk(game, fromD);
    expect(setDownFrom(game, stand, ammeterAt)).toBe(true);
    frames(game, 0.5);
    const ammeter = game.world.entity(ammeterId)!;
    expect(ammeter.pose.position[0]).toBeCloseTo(ammeterAt[0], 2);
    expect(ammeter.pose.position[2]).toBeCloseTo(ammeterAt[2], 2);

    game.dispose();
    await flush();
  }, 60_000);
});
