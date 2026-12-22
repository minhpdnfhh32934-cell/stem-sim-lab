import { describe, expect, it } from 'vitest';
import { bundledContent } from '../content';
import { resolveConfig } from '../core/config';
import { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { GameEvents } from '../game/GameEvents';
import { createGameState } from '../game/GameState';
import { captureLogger } from '../game/testing';
import { heldClearance, holdPitch, holdPoint, tiltOf } from '../gameplay/interaction/hold';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { RoomDefinitionSchema } from '../world/definitions';
import { EntityStates } from '../world/EntityStates';
import { entityFromPlacement, World } from '../world/World';
import { PhysicsSystem } from './PhysicsSystem';

const H = 1 / 60;

const realItems = new Map<string, ItemDefinition>(
  (bundledContent.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);

const realItem = (id: string): ItemDefinition => {
  const found = realItems.get(id);
  if (!found) throw new Error(`missing item ${id}`);
  return found;
};

const smallCube = ItemDefinitionSchema.parse({
  id: 'probe-cube',
  displayName: 'Probe cube',
  category: 'sample',
  physical: {
    massKg: 0.02,
    body: 'dynamic',
    friction: 0.9,
    restitution: 0.05,
    linearDamping: 0.5,
    angularDamping: 0.5,
    ccd: true,
  },
  visual: { shape: 'box', size: [0.015, 0.015, 0.015], color: '#ffaa00' },
});

const smallBall = ItemDefinitionSchema.parse({
  id: 'probe-ball',
  displayName: 'Probe ball',
  category: 'sample',
  physical: {
    massKg: 0.015,
    body: 'dynamic',
    friction: 0.6,
    restitution: 0.05,
    linearDamping: 0.4,
    angularDamping: 0.4,
    ccd: true,
  },
  visual: { shape: 'sphere', size: [0.016, 0.016, 0.016], color: '#ffaa00' },
});

const bench = ItemDefinitionSchema.parse({
  id: 'test-bench',
  displayName: 'Test bench',
  category: 'furniture',
  physical: { massKg: 80 },
  visual: { shape: 'box', size: [3, 0.9, 1.5], color: '#cccccc' },
});

interface PlacementSpec {
  id: string;
  item: string;
  position: Vec3;
  rotationY?: number;
}

async function setup(extraItems: ItemDefinition[], placements: PlacementSpec[]) {
  const { log } = captureLogger();
  const events = new EventBus<GameEvents>(log);
  const state = createGameState();
  const world = new World(events);
  const config = resolveConfig({});
  const entityStates = new EntityStates(state, events);
  const physics = new PhysicsSystem({ state, world, entityStates, events, config, log });
  physics.init();
  await physics.load();
  const items: Record<string, ItemDefinition> = {
    'probe-cube': smallCube,
    'probe-ball': smallBall,
    'test-bench': bench,
  };
  for (const it of extraItems) items[it.id] = it;
  const room = RoomDefinitionSchema.parse({
    id: 'test-room',
    displayName: 'Test room',
    bounds: { min: [-4, 0, -4], max: [4, 5, 4] },
    placements: placements.map((p) => ({
      id: p.id,
      item: p.item,
      position: p.position,
      rotationY: p.rotationY ?? 0,
    })),
  });
  world.setRooms([room], 'test-scene');
  for (const p of room.placements) {
    world.spawn(entityFromPlacement(room.id, p, items[p.item]!));
  }
  state.player.position = [0, 0, 2.5];
  state.session.phase = 'playing';
  events.publish('SceneLoaded', { sceneId: 'test-scene', kind: 'world' });
  const step = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / H); i++) physics.update(H);
  };
  return { physics, world, state, step, dispose: () => physics.dispose() };
}

describe('solid apparatus & hollow vessel colliders', () => {
  it('pendulum-stand: dropped object rests on top beam, while open swing bay passes through', async () => {
    const stand = realItem('pendulum-stand');
    // Base stands on floor (y = 0..0.08, centre y = 0.04); top beam top is at 0.04 + 3.74 = 3.78.
    const env = await setup(
      [stand],
      [
        { id: 'stand', item: 'pendulum-stand', position: [0, 0, 0] },
        { id: 'on-beam', item: 'probe-cube', position: [0, 3.85, 0] },
        { id: 'in-bay', item: 'probe-cube', position: [0, 1.5, 0] },
      ],
    );
    try {
      env.step(1.5);
      const onBeam = env.physics.body('test-room/on-beam')!;
      const inBay = env.physics.body('test-room/in-bay')!;
      // Rests on top of the beam (~3.78 + 0.0075 = 3.7875), never falling through.
      expect(onBeam.position[1]).toBeGreaterThan(3.75);
      expect(onBeam.position[1]).toBeLessThan(3.82);
      // Dropped inside the open swing bay falls down onto the base (y = 0.08 + 0.0075 = 0.0875).
      expect(inBay.position[1]).toBeGreaterThan(0.07);
      expect(inBay.position[1]).toBeLessThan(0.12);
    } finally {
      env.dispose();
    }
  });

  it('energy-track: dropped object lands on the curved/sloped track rather than passing through to the floor', async () => {
    const track = realItem('energy-track');
    // Track base on floor: centre y = 0.025; ramp at x = 0.61 is around y = 0.27.
    const env = await setup(
      [track],
      [
        { id: 'track', item: 'energy-track', position: [0, 0, 0] },
        { id: 'on-flat', item: 'probe-cube', position: [0, 0.12, 0] },
        { id: 'on-ramp', item: 'probe-cube', position: [0.61, 0.36, 0] },
      ],
    );
    try {
      env.step(0.6);
      const onFlat = env.physics.body('test-room/on-flat')!;
      const onRamp = env.physics.body('test-room/on-ramp')!;
      // Flat track surface is at y = 0.025 + 0.025 = 0.05 (above floor y = 0).
      expect(onFlat.position[1]).toBeGreaterThan(0.045);
      expect(onFlat.position[1]).toBeLessThan(0.08);
      // Object dropped above the ramp stays on the track (well above the floor, rolls inward into valley).
      expect(onRamp.position[1]).toBeGreaterThan(0.045);
      expect(Math.abs(onRamp.position[2])).toBeLessThan(0.06);
    } finally {
      env.dispose();
    }
  });

  it('ripple-tank-bench: rim catches objects on top and shallow tank interior rests on glass bottom', async () => {
    const tank = realItem('ripple-tank-bench');
    // Base at y = 0 (centre y = 0.15): tank bottom top = 0.15 - 0.024 = 0.126, rim top = 0.15.
    const env = await setup(
      [tank],
      [
        { id: 'tank', item: 'ripple-tank-bench', position: [0, 0, 0] },
        { id: 'on-rim', item: 'probe-cube', position: [0, 0.2, 0.225] },
        { id: 'in-tank', item: 'probe-cube', position: [0, 0.25, 0.05] },
      ],
    );
    try {
      env.step(1.2);
      const onRim = env.physics.body('test-room/on-rim')!;
      const inTank = env.physics.body('test-room/in-tank')!;
      // On front rim wall (top at y = 0.15 -> centre ~0.1575).
      expect(onRim.position[1]).toBeGreaterThan(0.148);
      expect(onRim.position[1]).toBeLessThan(0.175);
      // Inside shallow tank resting on glass bottom (top at y = 0.126 -> centre ~0.1335), below rim!
      expect(inTank.position[1]).toBeGreaterThan(0.125);
      expect(inTank.position[1]).toBeLessThan(0.145);
    } finally {
      env.dispose();
    }
  });

  it('pressure-tank: open-top tank lets objects drop inside onto its bottom and holds them inside walls', async () => {
    const pt = realItem('pressure-tank');
    // Floor y = 0 (centre y = 0.30): tank bottom top = 0.30 - 0.274 = 0.026, rim top = 0.30 + 0.08 = 0.38.
    const env = await setup(
      [pt],
      [
        { id: 'pt', item: 'pressure-tank', position: [0, 0, 0] },
        { id: 'in-tank', item: 'probe-cube', position: [-0.17, 0.45, 0] },
      ],
    );
    try {
      env.step(1.2);
      const inTank = env.physics.body('test-room/in-tank')!;
      expect(inTank.position[1]).toBeGreaterThan(0.025);
      expect(inTank.position[1]).toBeLessThan(0.06);
      expect(Math.abs(inTank.position[0] - -0.17)).toBeLessThan(0.11);
      expect(Math.abs(inTank.position[2])).toBeLessThan(0.09);
    } finally {
      env.dispose();
    }
  });

  it('buoyancy-rig: open-top Eureka overflow can catches an object dropped inside on its bottom', async () => {
    const rig = realItem('buoyancy-rig');
    // Floor y = 0 (centre y = 0.31): can at (-0.04, y 0.10..0.30, z 0.01), inner bottom at y = 0.104.
    const env = await setup(
      [rig],
      [
        { id: 'rig', item: 'buoyancy-rig', position: [0, 0, 0] },
        { id: 'in-can', item: 'probe-ball', position: [-0.04, 0.38, 0.01] },
      ],
    );
    try {
      env.step(1.2);
      const inCan = env.physics.body('test-room/in-can')!;
      expect(inCan.position[1]).toBeGreaterThan(0.104);
      expect(inCan.position[1]).toBeLessThan(0.14);
      expect(Math.hypot(inCan.position[0] - -0.04, inCan.position[2] - 0.01)).toBeLessThan(0.045);
    } finally {
      env.dispose();
    }
  });

  it('projectile-launcher & spring-stand: dropped objects rest on fork cheek and horizontal arm', async () => {
    const launcher = realItem('projectile-launcher');
    const springStand = realItem('spring-stand');
    // Launcher centre y = 0.175 -> cheek top at 0.175 + 0.525 = 0.70.
    // Spring stand centre y = 1.0 -> arm top at 1.0 + 0.97 = 1.97.
    const env = await setup(
      [launcher, springStand],
      [
        { id: 'launcher', item: 'projectile-launcher', position: [-1, 0, 0] },
        { id: 'on-cheek', item: 'probe-cube', position: [-1 + 0.0875, 0.76, 0.063] },
        { id: 'stand', item: 'spring-stand', position: [1, 0, 0] },
        { id: 'on-arm', item: 'probe-cube', position: [1, 2.02, 0.2] },
      ],
    );
    try {
      env.step(1.0);
      const onCheek = env.physics.body('test-room/on-cheek')!;
      const onArm = env.physics.body('test-room/on-arm')!;
      expect(onCheek.position[1]).toBeGreaterThan(0.69);
      expect(onCheek.position[1]).toBeLessThan(0.73);
      expect(onArm.position[1]).toBeGreaterThan(1.96);
      expect(onArm.position[1]).toBeLessThan(2.0);
    } finally {
      env.dispose();
    }
  });

  it('hollow glassware: object lowered/dropped into beaker & conical flask rests inside; vessels stand upright on a bench', async () => {
    const beaker = realItem('water-beaker-100');
    const conical = realItem('tit-flask-250');
    const volFlask = realItem('dil-flask-250');
    // Bench top at y = 0.9.
    const env = await setup(
      [beaker, conical, volFlask],
      [
        { id: 'bench', item: 'test-bench', position: [0, 0, 0] },
        { id: 'beaker', item: 'water-beaker-100', position: [-0.5, 0.9, 0] },
        { id: 'in-beaker', item: 'probe-ball', position: [-0.5, 1.06, 0] },
        { id: 'conical', item: 'tit-flask-250', position: [0, 0.9, 0] },
        { id: 'in-conical', item: 'probe-ball', position: [0, 1.1, 0] },
        { id: 'vol', item: 'dil-flask-250', position: [0.5, 0.9, 0] },
      ],
    );
    try {
      env.step(1.5);
      const beakerBody = env.physics.body('test-room/beaker')!;
      const inBeaker = env.physics.body('test-room/in-beaker')!;
      const conicalBody = env.physics.body('test-room/conical')!;
      const inConical = env.physics.body('test-room/in-conical')!;
      const volBody = env.physics.body('test-room/vol')!;

      // Vessels stand upright and stably on the bench (y = 0.9 + h/2).
      expect(beakerBody.position[1]).toBeCloseTo(0.95, 2);
      expect(conicalBody.position[1]).toBeCloseTo(0.97, 2);
      expect(volBody.position[1]).toBeCloseTo(0.9 + 0.19692 / 2, 2);
      expect(tiltOf(env.world.entity('test-room/beaker')!.pose.rotation)).toBeLessThan(0.05);
      expect(tiltOf(env.world.entity('test-room/conical')!.pose.rotation)).toBeLessThan(0.05);
      expect(tiltOf(env.world.entity('test-room/vol')!.pose.rotation)).toBeLessThan(0.05);

      // Object ended INSIDE the beaker (resting on inner bottom ~0.904 + 0.008 = 0.912, below rim 1.0).
      expect(inBeaker.position[1]).toBeGreaterThan(0.905);
      expect(inBeaker.position[1]).toBeLessThan(0.94);
      expect(
        Math.hypot(
          inBeaker.position[0] - beakerBody.position[0],
          inBeaker.position[2] - beakerBody.position[2],
        ),
      ).toBeLessThan(0.032);

      // Object lowered through conical flask neck rests INSIDE on bottom (~0.904 + 0.008 = 0.912, below rim 1.04).
      expect(inConical.position[1]).toBeGreaterThan(0.905);
      expect(inConical.position[1]).toBeLessThan(0.95);
      expect(
        Math.hypot(
          inConical.position[0] - conicalBody.position[0],
          inConical.position[2] - conicalBody.position[2],
        ),
      ).toBeLessThan(0.04);

      // Holding and setting down a hollow vessel onto the bench succeeds and keeps it upright.
      env.state.player.position = [0.5, 0, 1.0];
      env.state.player.yaw = 0;
      env.state.player.pitch = -0.6;
      expect(env.physics.grab('test-room/vol')).toBe(true);
      env.step(0.4);
      const plan = env.physics.planSetDown();
      expect(plan.ok).toBe(true);
      expect(env.physics.setDown()).toBe(true);
      env.step(1.2);
      expect(env.physics.body('test-room/vol')!.position[1]).toBeCloseTo(0.9 + 0.19692 / 2, 2);
      expect(tiltOf(env.world.entity('test-room/vol')!.pose.rotation)).toBeLessThan(0.05);
    } finally {
      env.dispose();
    }
  });

  it('held small object lowered over and released into a beaker ends up resting inside it', async () => {
    const beaker = realItem('water-beaker-200');
    const config = resolveConfig({});
    const eyeY = 1.6;
    const abovePitch = holdPitch(1.06 - eyeY, config.player.holdDistance)!;
    const insidePitch = holdPitch(0.96 - eyeY, config.player.holdDistance)!;
    const probeState = createGameState().player;
    probeState.eyeHeight = eyeY;
    probeState.position = [0, 0, 0.5];
    probeState.yaw = 0;
    probeState.pitch = insidePitch;
    const clear = heldClearance(config.player.radius, smallBall);
    const target: Vec3 = [0, 0, 0];
    holdPoint(probeState, config.player.holdDistance, target, clear);
    const beakerZ = target[2];
    const env = await setup(
      [beaker],
      [
        { id: 'bench', item: 'test-bench', position: [0, 0, beakerZ - 0.6] },
        { id: 'beaker', item: 'water-beaker-200', position: [0, 0.9, beakerZ] },
        { id: 'held-ball', item: 'probe-ball', position: [0, 1.3, beakerZ] },
      ],
    );
    try {
      env.state.player.eyeHeight = eyeY;
      env.state.player.position = [0, 0, 0.5];
      env.state.player.yaw = 0;
      env.state.player.pitch = abovePitch;
      expect(env.physics.grab('test-room/held-ball')).toBe(true);
      env.step(0.6);
      // Lower the held ball down into the open beaker, then release it.
      env.state.player.pitch = insidePitch;
      env.step(0.6);
      env.physics.release([0, 0, 0]);
      env.step(1.2);
      const beakerPos = env.physics.body('test-room/beaker')!.position;
      const ballPos = env.physics.body('test-room/held-ball')!.position;
      expect(ballPos[1]).toBeGreaterThan(0.904);
      expect(ballPos[1]).toBeLessThan(0.94);
      expect(Math.hypot(ballPos[0] - beakerPos[0], ballPos[2] - beakerPos[2])).toBeLessThan(0.032);
    } finally {
      env.dispose();
    }
  });

  it('photogate-rail, air-track, drop-tower, lever-balance, and force-board have solid visible frames', async () => {
    const rail = realItem('photogate-rail');
    const airTrack = realItem('air-track');
    const lever = realItem('lever-balance');
    const board = realItem('force-board');
    const env = await setup(
      [rail, airTrack, lever, board],
      [
        { id: 'rail', item: 'photogate-rail', position: [-2, 0, -1] },
        { id: 'on-rail-rod', item: 'probe-cube', position: [-2.53, 0.36, -1] },
        { id: 'air', item: 'air-track', position: [0, 0, -1] },
        { id: 'on-air-launcher', item: 'probe-cube', position: [-0.8, 0.2, -1] },
        { id: 'lever', item: 'lever-balance', position: [-1, 0, 1] },
        { id: 'in-lever-gap', item: 'probe-cube', position: [-1.14, 0.4, 1] },
        { id: 'board', item: 'force-board', position: [1, 0, 1] },
        { id: 'on-board-top', item: 'probe-cube', position: [1, 0.68, 1] },
      ],
    );
    try {
      env.step(1.0);
      // Photogate-rail stand rod top is at 0.01 + 0.01 + 0.29 = 0.31.
      const onRailRod = env.physics.body('test-room/on-rail-rod')!;
      expect(onRailRod.position[1]).toBeGreaterThan(0.3);
      // Air-track launcher top is at 0.06 + 0.09 = 0.15.
      const onAirLauncher = env.physics.body('test-room/on-air-launcher')!;
      expect(onAirLauncher.position[1]).toBeGreaterThan(0.14);
      // Lever-balance open gap between pillar and stop falls onto the 0.02 m base (not blocked at 0.48 m).
      const inLeverGap = env.physics.body('test-room/in-lever-gap')!;
      expect(inLeverGap.position[1]).toBeGreaterThan(0.018);
      expect(inLeverGap.position[1]).toBeLessThan(0.05);
      // Force-board top edge is at 0.33 + 0.30 = 0.63.
      const onBoardTop = env.physics.body('test-room/on-board-top')!;
      expect(onBoardTop.position[1]).toBeGreaterThan(0.62);
    } finally {
      env.dispose();
    }
  });

  it('mounted piece colliders stay solid while attached and detach cleanly when removed', async () => {
    const stand = realItem('pendulum-stand');
    const timer = realItem('digital-timer');
    // Mount timer on pendulum stand base at [0, 0.09, 0.45] in stand frame -> world y = 0.04 + 0.09 = 0.13 (top = 0.18).
    const env = await setup(
      [stand, timer],
      [
        { id: 'stand', item: 'pendulum-stand', position: [0, 0, 0] },
        { id: 'timer', item: 'digital-timer', position: [0, 0.5, 1] },
        { id: 'probe', item: 'probe-cube', position: [0, 0.25, 0.45] },
      ],
    );
    try {
      const timerEnt = env.world.entity('test-room/timer')!;
      expect(env.physics.drive(timerEnt.id)).toBe(true);
      timerEnt.pose.position[0] = 0;
      timerEnt.pose.position[1] = 0.13;
      timerEnt.pose.position[2] = 0.45;
      env.physics.syncMountCollider(timerEnt.id, 'test-room/stand');
      env.step(1.0);
      // Probe cube rests on top of the mounted timer (y ≈ 0.18 + 0.0075 = 0.1875), not on the base (0.08).
      const onTimer = env.physics.body('test-room/probe')!;
      expect(onTimer.position[1]).toBeGreaterThan(0.175);
      expect(onTimer.position[1]).toBeLessThan(0.2);

      // Once detached, the cube falls down onto the stand's base (y ≈ 0.0875).
      env.physics.detachMountCollider(timerEnt.id);
      env.step(1.0);
      const afterDetach = env.physics.body('test-room/probe')!;
      expect(afterDetach.position[1]).toBeGreaterThan(0.075);
      expect(afterDetach.position[1]).toBeLessThan(0.11);
    } finally {
      env.dispose();
    }
  });
});
