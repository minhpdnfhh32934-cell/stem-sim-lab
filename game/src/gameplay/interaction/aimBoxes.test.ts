import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { rotate, type Vec3 } from '../../core/math';
import { bundledContent } from '../../content';
import { basesAsBefore } from '../../game/stockTesting';
import { actToEnd, bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { edgeNodes, nodeAt, type BoardSpec } from '../circuit/board';
import { ItemDefinitionSchema, type ItemDefinition } from '../item';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;

/** Whether `point` (in the item's local frame) lies inside `box`. */
function contains(
  box: NonNullable<ItemDefinition['aimBoxes']>[number],
  point: readonly [number, number, number],
): boolean {
  return (
    Math.abs(point[0] - box.center[0]) <= box.size[0] / 2 + 1e-6 &&
    Math.abs(point[1] - box.center[1]) <= box.size[1] / 2 + 1e-6 &&
    Math.abs(point[2] - box.center[2]) <= box.size[2] / 2 + 1e-6
  );
}

/** Local point transformed into world space on `entity`. */
function worldOf(
  pose: {
    readonly position: Readonly<Vec3>;
    readonly rotation: readonly [number, number, number, number];
  },
  local: readonly [number, number, number],
): Vec3 {
  const shift = rotate(pose.rotation, local, [0, 0, 0]);
  return [pose.position[0] + shift[0], pose.position[1] + shift[1], pose.position[2] + shift[2]];
}

describe('aimBoxes data coverage against renderer control positions', () => {
  const items = z.array(ItemDefinitionSchema).parse(bundledContent.items);
  const byId = new Map<string, ItemDefinition>(items.map((item) => [item.id, item]));

  /** Renderer control mesh centres (item frame) paired with the action ids they gate. */
  const RENDERER_CONTROLS: readonly {
    id: string;
    action: string;
    at: readonly [number, number, number];
  }[] = [
    // All 16 zero-screw items (renderer coordinates from props/*.ts)
    { id: 'board-ammeter', action: 'turn-down', at: [0, -0.0073, 0.0283] },
    { id: 'board-voltmeter', action: 'turn-down', at: [0, -0.0073, 0.0283] },
    { id: 'joulemeter-1j', action: 'turn-down', at: [0.009, -0.019, 0.042] },
    { id: 'joulemeter-100j', action: 'turn-down', at: [0.009, -0.019, 0.042] },
    { id: 'atwood-masses-100', action: 'turn-down', at: [0.0285, 0.009, 0.009] },
    { id: 'atwood-masses-150', action: 'turn-down', at: [0.0285, 0.0165, 0.009] },
    { id: 'atwood-masses-200', action: 'turn-down', at: [0.0285, 0.024, 0.009] },
    { id: 'spring-balance-10n', action: 'turn-down', at: [0, -0.07325, 0] },
    { id: 'spring-balance-10n-fine', action: 'turn-down', at: [0, -0.07325, 0] },
    { id: 'spring-balance-10n-coarse', action: 'turn-down', at: [0, -0.07325, 0] },
    { id: 'force-sensor', action: 'turn-down', at: [0.043, 0, 0.016] },
    { id: 'microphone', action: 'turn-down', at: [0.008, -0.055, 0.0205] },
    { id: 'field-probe', action: 'turn-down', at: [0.016, 0.02275, 0.032] },
    { id: 'scaler-counter', action: 'turn-down', at: [0.054, -0.008, 0.055] },
    { id: 'scaler-counter', action: 'switch-on', at: [0.03, -0.026, 0.0545] },
    { id: 'top-pan-balance', action: 'turn-down', at: [0.045, -0.0065, 0.062] },
    { id: 'top-pan-balance-fine', action: 'turn-down', at: [0.045, -0.0065, 0.062] },
    // Circuit switch & rheostat modules (closed & open blade / wiper track)
    { id: 'board-switch', action: 'work', at: [0.0245, -0.001, 0] },
    { id: 'board-switch', action: 'work', at: [0.0199, 0.0217, 0] },
    { id: 'board-two-way-switch', action: 'work', at: [0.0245, -0.001, 0] },
    { id: 'part-switch', action: 'work', at: [0.0245, -0.001, 0] },
    { id: 'board-rheostat-10', action: 'work', at: [-0.0303, 0.01825, 0.007] },
    { id: 'board-rheostat-10', action: 'work-down', at: [0.0303, 0.01825, 0.007] },
    { id: 'part-rheostat-20', action: 'work', at: [0, 0.01825, 0.007] },
    { id: 'part-rheostat-100', action: 'work-down', at: [0, 0.01825, 0.007] },
    // Power supplies, generators, lasers, instruments
    { id: 'dc-supply', action: 'turn-up', at: [0.055, 0.015, 0.069] },
    { id: 'current-supply', action: 'turn-up', at: [0.03, -0.012, 0.048] },
    { id: 'current-supply', action: 'switch-on', at: [0.06, -0.03, 0.044] },
    { id: 'heater-supply', action: 'turn-up', at: [-0.04, -0.014, 0.052] },
    { id: 'heater-supply', action: 'switch-on', at: [0.012, 0, 0.0485] },
    { id: 'bath-thermostat', action: 'turn-up', at: [0.027, -0.012, 0.0435] },
    { id: 'bath-thermostat', action: 'switch-on', at: [-0.045, -0.006, 0.04] },
    { id: 'signal-generator', action: 'turn-up', at: [0.045, 0, 0.083] },
    { id: 'signal-generator', action: 'switch-on', at: [0.098, 0, 0.0805] },
    { id: 'ripple-vibrator', action: 'turn-up', at: [0.005, -0.005, 0.022] },
    { id: 'ripple-vibrator', action: 'switch-on', at: [0.036, -0.008, 0.0215] },
    { id: 'generator-motor', action: 'turn-up', at: [-0.025, -0.018, 0.029] },
    { id: 'generator-motor', action: 'switch-on', at: [0, -0.022, 0.029] },
    { id: 'generator-coil', action: 'turn-up', at: [0.066, 0.008, 0.01] },
    { id: 'laser-red', action: 'switch-on', at: [-0.035, 0.008, 0.017] },
    { id: 'laser-green', action: 'switch-on', at: [-0.035, 0.008, 0.017] },
    { id: 'ray-box', action: 'turn-up', at: [0.038, -0.008, -0.004] },
    { id: 'ray-box', action: 'switch-on', at: [0, 0.014, -0.004] },
    { id: 'oscilloscope', action: 'turn-up', at: [0.085, 0.045, 0.118] },
    { id: 'cursor-readout', action: 'turn-up', at: [0.047, -0.006, 0.037] },
    { id: 'data-logger', action: 'turn-up', at: [0.053, 0.002, 0.048] },
    { id: 'electronic-balance', action: 'turn-up', at: [0.039, -0.004, 0.055] },
    { id: 'digital-timer', action: 'turn-up', at: [0.033, -0.022, 0.0665] },
    { id: 'stopwatch', action: 'turn-up', at: [0, -0.001, -0.031] },
    { id: 'pressure-gauge', action: 'turn-up', at: [0.0575, -0.001, -0.003] },
    { id: 'lab-thermometer', action: 'turn-up', at: [0, 0.0625, 0.011] },
    { id: 'lens-f10', action: 'turn-down', at: [0, -0.0335, 0] },
    { id: 'lens-f15', action: 'turn-down', at: [0, -0.0335, 0] },
    { id: 'lens-f20', action: 'turn-down', at: [0, -0.0335, 0] },
    { id: 'lens-screen', action: 'turn-up', at: [0.0135, -0.079, 0.012] },
    { id: 'launcher-spring', action: 'turn-up', at: [-0.027, 0, 0] },
    { id: 'magnet-launcher', action: 'turn-up', at: [-0.011, -0.001, 0.013] },
    { id: 'ring-clamp', action: 'turn-up', at: [0.015, 0, 0.013] },
    { id: 'tape-measure', action: 'turn-up', at: [0.008, 0.0203, 0] },
    { id: 'pivot-mirror', action: 'turn-up', at: [-0.0235, -0.025, 0.0125] },
    { id: 'optical-bench', action: 'trigger', at: [-0.5215, 0.1025, 0.03] },
    { id: 'tit-burette', action: 'open-tap', at: [0.016, -0.26, 0] },
  ];

  it('gives every screw, circuit switch/rheostat, and tap item an action-scoped aimBox >= 2 cm', () => {
    for (const item of items) {
      if (item.screw) {
        const box = item.aimBoxes?.find(
          (b) => b.actions?.includes('turn-up') && b.actions.includes('turn-down'),
        );
        expect(box, `${item.id} screw aimBox`).toBeDefined();
        expect(Math.min(...box!.size), `${item.id} screw box >= 2 cm`).toBeGreaterThanOrEqual(0.02);
      }
      if (item.circuit?.kind === 'switch') {
        const box = item.aimBoxes?.find((b) => b.actions?.includes('work'));
        expect(box, `${item.id} switch aimBox`).toBeDefined();
        expect(Math.min(...box!.size), `${item.id} switch box >= 2 cm`).toBeGreaterThanOrEqual(
          0.02,
        );
      }
      if (item.circuit?.kind === 'rheostat') {
        const box = item.aimBoxes?.find(
          (b) => b.actions?.includes('work') && b.actions.includes('work-down'),
        );
        expect(box, `${item.id} rheostat aimBox`).toBeDefined();
        expect(Math.min(...box!.size), `${item.id} rheostat box >= 2 cm`).toBeGreaterThanOrEqual(
          0.02,
        );
      }
      if (item.container?.tap) {
        const box = item.aimBoxes?.find(
          (b) => b.actions?.includes('open-tap') && b.actions.includes('close-tap'),
        );
        expect(box, `${item.id} tap aimBox`).toBeDefined();
        const [tx, ty, tz] = item.container.tap.tip;
        expect(contains(box!, [tx, ty + 0.04, tz]), `${item.id} stopcock inside aimBox`).toBe(true);
      }
    }
  });

  it('covers every launcher speed knob travel (including its protruding grip) inside its aimBoxes', () => {
    for (const item of items) {
      const knob = item.launcher?.controls?.knob;
      if (!knob) continue;
      const bodyBoxes = (item.aimBoxes ?? []).filter((b) => b.actions === undefined);
      expect(bodyBoxes.length, `${item.id} body aimBoxes`).toBeGreaterThan(0);
      for (const t of [0, 0.5, 1]) {
        const gripAt: [number, number, number] = [
          knob.at[0] + knob.axis[0] * knob.length * t,
          knob.at[1] + knob.axis[1] * knob.length * t,
          knob.at[2] + knob.axis[2] * knob.length * t + 0.008, // grip centre z = +8 mm
        ];
        expect(
          bodyBoxes.some((b) => contains(b, gripAt)),
          `${item.id} speed knob grip at t=${t} (${gripAt.join(', ')}) inside aimBoxes`,
        ).toBe(true);
      }
    }
  });

  it('contains the renderer mesh position inside each item action-scoped aimBox', () => {
    for (const { id, action, at } of RENDERER_CONTROLS) {
      const item = byId.get(id);
      expect(item, `item ${id} exists`).toBeDefined();
      const box = item!.aimBoxes?.find((b) => b.actions?.includes(action));
      expect(box, `${id} has aimBox for ${action}`).toBeDefined();
      expect(Math.min(...box!.size), `${id} ${action} box >= 2 cm`).toBeGreaterThanOrEqual(0.02);
      expect(
        contains(box!, at),
        `${id} ${action} box contains renderer mesh ${at.join(', ')}`,
      ).toBe(true);
      // Every action-scoped box is strictly smaller than the whole item box.
      const boxVol = box!.size[0] * box!.size[1] * box!.size[2];
      const itemVol = item!.visual.size[0] * item!.visual.size[1] * item!.visual.size[2];
      expect(boxVol, `${id} ${action} box smaller than body`).toBeLessThan(itemVol);
    }
  });
});

describe('live aiming on knobs, screws, switches, and body', () => {
  it('offers zero-screw actions only on the screw of board-ammeter, and Grab/Inspect on its body', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-female');
    await game.scenes.load('physics-lab');

    const ID = 'physics-lab/ohm-ammeter';
    const item = game.content.items.get('board-ammeter');
    const entity = {
      id: ID,
      roomId: 'physics-lab',
      item,
      pose: {
        position: [5.5, 0.93, 5.0] as Vec3,
        rotation: [0, 0, 0, 1] as [number, number, number, number],
      },
      params: { station: 'circuit', piece: 'ammeter' },
    };
    game.world.spawn(entity);
    game.entityStates.set(ID, 'turnable', true);
    placePlayer(game, [5.5, 0, 5.55]);

    const partEvents: string[] = [];
    game.events.subscribe('InteractionPartChanged', ({ entityId }) => partEvents.push(entityId));

    // Aiming at the left body/dial: Grab + Inspect, NOT turn-up / turn-down.
    lookAt(game, worldOf(entity.pose, [-0.032, 0.008, 0.01]));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(ID);
    expect(game.interaction.primaryAction(ID)?.id).toBe('grab');
    expect(game.interaction.secondaryAction(ID)?.id).not.toBe('turn-up');
    expect(game.interaction.clickAction(ID)).toBeNull();

    // Aiming at the zero screw on the lower front: turn-up (secondary) and turn-down (click).
    lookAt(game, worldOf(entity.pose, [0, -0.007, 0.028]));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(ID);
    expect(game.interaction.secondaryAction(ID)?.id).toBe('turn-up');
    expect(game.interaction.clickAction(ID)?.id).toBe('turn-down');
    expect(partEvents).toContain(ID);
  });

  it('separates knob, power rocker, and body on current-supply', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-female');
    await game.scenes.load('physics-lab');

    const ID = 'physics-lab/test-current-supply';
    const item = game.content.items.get('current-supply');
    const entity = {
      id: ID,
      roomId: 'physics-lab',
      item,
      pose: {
        position: [5.5, 0.95, 5.0] as Vec3,
        rotation: [0, 0, 0, 1] as [number, number, number, number],
      },
      params: { piece: 'supply' },
    };
    game.world.spawn(entity);
    game.entityStates.set(ID, 'turnable', true);
    game.entityStates.set(ID, 'power', 'off');
    placePlayer(game, [5.5, 0, 5.65]);

    // Body / display (left front): Grab / Inspect only.
    lookAt(game, worldOf(entity.pose, [-0.04, 0.018, 0.04]));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(ID);
    expect(game.interaction.primaryAction(ID)?.id).toBe('grab');

    // Current knob: turn-up / turn-down, NOT switch-on.
    lookAt(game, worldOf(entity.pose, [0.03, -0.012, 0.048]));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(ID);
    expect(game.interaction.primaryAction(ID)?.id).toBe('turn-up');
    expect(game.interaction.secondaryAction(ID)?.id).toBe('turn-down');

    // Power rocker: switch-on, NOT turn-up.
    lookAt(game, worldOf(entity.pose, [0.06, -0.03, 0.045]));
    game.update(H);
    expect(game.interaction.focused?.id).toBe(ID);
    expect(game.interaction.primaryAction(ID)?.id).toBe('switch-on');
    expect(game.interaction.secondaryAction(ID)?.id).toBe('grab');
  });

  it('scopes circuit board switch lever and rheostat slider actions to their meshes, leaving base for Take off', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-female');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 60; i++) game.update(H);

    const BOARD = 'physics-lab/circuit-trainer';
    const AT: Vec3 = [9.98, 0.9, 11.48];
    const TOP = 0.04;
    const spec = game.world.entity(BOARD)?.item.circuitBoard as BoardSpec;
    const world = ([x, z]: [number, number], over = 0): Vec3 => [
      AT[0] - x,
      AT[1] + TOP + over,
      AT[2] - z,
    ];
    placePlayer(game, [AT[0], 0, AT[2] - 0.75]);

    // Plug in a switch on edge 7 and a rheostat on edge 8.
    const plug = (entityId: string, edge: number) => {
      expect(game.interaction.grab(game.world.entity(entityId)!)).toBe(true);
      for (let i = 0; i < 20; i++) game.update(H);
      const [a, b] = edgeNodes(spec, edge);
      const [ax, az] = nodeAt(spec, a);
      const [bx, bz] = nodeAt(spec, b);
      lookAt(game, world([(ax + bx) / 2, (az + bz) / 2]));
      game.update(H);
      expect(actToEnd(game, BOARD, 'plug-in')).toBe(true);
      return [(ax + bx) / 2, (az + bz) / 2] as [number, number];
    };

    const [sx, sz] = plug('physics-lab/part-switch-1', 7);
    // Aiming at the switch's lever offers Close the switch ('work').
    lookAt(game, world([sx, sz], 0.03));
    game.update(H);
    expect(game.interaction.primaryAction(BOARD)?.id).toBe('work');

    // Aiming at the switch's dark base beside the blade (z_local = +0.024, outside |z| <= 0.012): Take off only, NOT 'work'.
    lookAt(game, world([sx, sz + 0.024], 0.03));
    game.update(H);
    expect(game.interaction.primaryAction(BOARD)?.id).toBe('take-off');

    const [rx, rz] = plug('physics-lab/part-rheostat-20-1', 8);
    // Aiming at the rheostat slider offers 'work' and 'work-down'.
    lookAt(game, world([rx, rz + 0.007], 0.04));
    game.update(H);
    expect(game.interaction.primaryAction(BOARD)?.id).toBe('work');
    expect(game.interaction.secondaryAction(BOARD)?.id).toBe('work-down');

    // Aiming at the rheostat's front base edge (z_local = +0.028, clear of the slider bar): Take off only, NOT 'work'.
    lookAt(game, world([rx, rz + 0.028], 0.03));
    game.update(H);
    expect(game.interaction.primaryAction(BOARD)?.id).toBe('take-off');
  });

  it('focuses projectile-launcher and offers Drag the speed knob when aiming at its protruding knob (z≈0.193)', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-female');
    basesAsBefore(game);
    await game.scenes.load('physics-lab');

    const LAUNCHER = 'physics-lab/launcher';
    const entity = game.world.entity(LAUNCHER)!;
    // The speed knob at default velocity (8 m/s across 1..15 m/s -> halfway along its 0.28 m slot).
    const knob = entity.item.launcher!.controls!.knob;
    const t = (8 - 1) / (15 - 1);
    const localKnob: [number, number, number] = [
      knob.at[0] + knob.axis[0] * knob.length * t,
      knob.at[1] + knob.axis[1] * knob.length * t,
      knob.at[2] + knob.axis[2] * knob.length * t + 0.008,
    ];
    const target = worldOf(entity.pose, localKnob);
    const standOffset = rotate(entity.pose.rotation, [0, 0, 1.1], [0, 0, 0]);
    placePlayer(game, [
      entity.pose.position[0] + standOffset[0],
      0,
      entity.pose.position[2] + standOffset[2],
    ]);
    lookAt(game, target);
    game.update(H);
    expect(game.interaction.focused?.id).toBe(LAUNCHER);
    expect(game.interaction.clickAction(LAUNCHER)?.id).toBe('slide:knob');
  });
});
