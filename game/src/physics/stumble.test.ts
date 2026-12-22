import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config';
import { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { GameEvents } from '../game/GameEvents';
import { createGameState } from '../game/GameState';
import { captureLogger } from '../game/testing';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { RoomDefinitionSchema } from '../world/definitions';
import { EntityStates } from '../world/EntityStates';
import { entityFromPlacement, World } from '../world/World';
import { PhysicsSystem } from './PhysicsSystem';

// What the capsule meets at a run (owner, 2026-12-08): a bench stops it with an impact reported, a
// small round object on the floor is pushed (walking) or kicked (running) away by a real impulse.

const H = 1 / 60;
const item = (data: object): ItemDefinition => ItemDefinitionSchema.parse(data);
const ITEMS: Record<string, ItemDefinition> = {
  bench: item({
    id: 'bench',
    displayName: 'Bench',
    category: 'furniture',
    physical: { massKg: 80 },
    visual: { shape: 'box', size: [2, 0.9, 0.8], color: '#cccccc' },
  }),
  // The photogate rail's 2 cm steel ball.
  marble: item({
    id: 'marble',
    displayName: 'Steel ball',
    category: 'equipment',
    physical: { massKg: 0.033, body: 'dynamic', friction: 0.4, restitution: 0.3, ccd: true },
    visual: { shape: 'sphere', size: [0.02, 0.02, 0.02], color: '#d6dade' },
  }),
};

async function harness(ball: Vec3 = [1.5, 0, 1.2]) {
  const { log } = captureLogger();
  const events = new EventBus<GameEvents>(log);
  const state = createGameState();
  const world = new World(events);
  const config = resolveConfig({});
  const physics = new PhysicsSystem({
    state,
    world,
    entityStates: new EntityStates(state, events),
    events,
    config,
    log,
  });
  physics.init();
  await physics.load();
  const room = RoomDefinitionSchema.parse({
    id: 'lab',
    displayName: 'Lab',
    bounds: { min: [-3, 0, -3], max: [3, 3, 3] },
    placements: [
      { id: 'bench', item: 'bench', position: [0, 0, -1] },
      { id: 'marble', item: 'marble', position: ball },
    ],
  });
  const impacts: GameEvents['PlayerImpact'][] = [];
  const stepped: GameEvents['PlayerSteppedOn'][] = [];
  events.subscribe('PlayerImpact', (e) => impacts.push(e));
  events.subscribe('PlayerSteppedOn', (e) => stepped.push(e));
  const load = (playerAt: Vec3) => {
    world.setRooms([room]);
    for (const p of room.placements) {
      const definition = ITEMS[p.item];
      if (definition) world.spawn(entityFromPlacement(room.id, p, definition));
    }
    state.player.position = [...playerAt];
    events.publish('SceneLoaded', { sceneId: 'test', kind: 'world' });
    state.session.phase = 'playing';
  };
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / H); i++) physics.update(H);
  };
  return { physics, state, impacts, stepped, load, run };
}

describe('running into a bench', () => {
  it('reports one impact at the run’s speed, with the bench and its face’s normal', async () => {
    const h = await harness();
    h.load([0, 0, 2]);
    h.run(0.3); // settle on the floor
    h.state.player.moveIntent = [0, 0, -4.5];
    h.run(1.2);
    expect(h.impacts).toHaveLength(1);
    const [impact] = h.impacts;
    expect(impact?.entityId).toBe('lab/bench');
    expect(impact?.speed).toBeCloseTo(4.5, 2);
    expect(impact?.normal[0]).toBeCloseTo(0, 3);
    expect(impact?.normal[2]).toBeCloseTo(1, 3);
    // Stopped at the bench as ever: physics alone keeps the walking stop.
    expect(h.state.player.position[2]).toBeCloseTo(-0.29, 3);
  });

  it('walking into it, or starting a run against it, is no impact', async () => {
    const walk = await harness();
    walk.load([0, 0, 2]);
    walk.state.player.moveIntent = [0, 0, -2.2];
    walk.run(1.5);
    expect(walk.impacts).toEqual([]);
    const pressed = await harness();
    pressed.load([0, 0, -0.29]);
    pressed.run(0.2);
    pressed.state.player.moveIntent = [0, 0, -4.5];
    pressed.run(0.5);
    expect(pressed.impacts).toEqual([]);
  });
});

describe('a small round object underfoot', () => {
  it('walking, nothing extra is done to it: no report, no impulse (as before the run kick)', async () => {
    const h = await harness();
    h.load([1.5, 0, 2]);
    h.run(0.3);
    h.state.player.moveIntent = [0, 0, -2.2];
    h.run(0.5);
    expect(h.stepped).toEqual([]);
    expect(h.physics.body('lab/marble')?.speed ?? 0).toBeLessThan(2.2 * 1.05);
  });

  it('running, is kicked away faster than the run', async () => {
    const h = await harness();
    h.load([1.5, 0, 2.4]);
    h.run(0.3);
    h.state.player.moveIntent = [0, 0, -4.5];
    let fastest = 0;
    for (let i = 0; i < 20; i++) {
      h.run(H);
      fastest = Math.max(fastest, h.physics.body('lab/marble')?.speed ?? 0);
    }
    expect(h.stepped).toHaveLength(1);
    expect(h.stepped[0]?.speed).toBeCloseTo(4.5, 9);
    expect(fastest).toBeGreaterThan(4.5);
    expect(fastest).toBeLessThan(4.5 * 1.3 + 0.2);
  });

  it('standing still beside it, nothing is pushed', async () => {
    const h = await harness([1.5, 0, 1.75]);
    h.load([1.5, 0, 2]);
    h.run(1);
    expect(h.stepped).toEqual([]);
    expect(h.physics.body('lab/marble')?.speed ?? 0).toBeLessThan(0.05);
  });
});
