import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/EventBus';
import { Logger } from '../../core/Logger';
import { GameConfigSchema, type RunMode } from '../../core/config';
import type { GameEvents } from '../../game/GameEvents';
import { createGameState } from '../../game/GameState';
import type { World } from '../../world/World';
import type { LineOfSight, RayHit } from '../interaction/hold';
import {
  canSprint,
  carryAccel,
  carryLoad,
  carrySpeedFactor,
  carryTurnFactor,
  createCarryPose,
  stepGain,
  swingHand,
  updateCarryPose,
} from './carry';
import { CarrySystem } from './CarrySystem';
import type { Gait } from './gait';
import { HEAD_CLEAR } from './lean';
import { InputState } from './InputState';
import { PlayerSystem } from './PlayerSystem';

const bus = () => new EventBus<GameEvents>(Logger.create('error', () => undefined));

function player(
  opts: {
    massKg?: () => number;
    wall?: number | null;
    busy?: () => boolean;
    runMode?: RunMode;
  } = {},
) {
  const state = createGameState();
  state.session.phase = 'playing';
  Object.assign(state.player, { eyeHeight: 1.6 });
  const input = new InputState();
  const events = bus();
  const blocked: string[] = [];
  events.subscribe('ActionBlocked', (e) => blocked.push(e.actionId));
  const wall = opts.wall ?? null;
  const hit: RayHit = { distance: 0, entityId: null, normal: [0, 0, 1] };
  const lineOfSight: LineOfSight = {
    castRay: (_o, _d, max: number) =>
      wall !== null && wall <= max ? Object.assign(hit, { distance: wall }) : null,
  };
  const system = new PlayerSystem({
    state,
    input,
    world: { roomAt: () => null } as unknown as World,
    events,
    config: GameConfigSchema.parse({}),
    heldMassKg: opts.massKg ?? (() => 0),
    lineOfSight,
    action: () => ({ busy: opts.busy?.() ?? false, lean: 0, glance: 0, step: null }),
    runMode: () => opts.runMode ?? 'hold',
  });
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) system.update(1 / 60);
  };
  return { state, input, run, blocked, system };
}

describe('mass guard', () => {
  it('treats NaN, negative and infinite mass as nothing held', () => {
    for (const m of [NaN, -3, Infinity]) {
      expect(carrySpeedFactor(m)).toBe(1);
      expect(carryTurnFactor(m)).toBe(1);
      expect(carryAccel(m)).toBe(Infinity);
      expect(carryLoad(m)).toBe(0);
      expect(stepGain(m)).toBe(1);
      expect(canSprint(m)).toBe(true);
      const pose = createCarryPose();
      swingHand(pose, 1, 2, m);
      expect(pose.up).toBe(0);
      updateCarryPose(pose, m, 1, 2, false, 1 / 60);
      expect(pose.heldKg).toBe(0);
      expect(Number.isFinite(pose.lower)).toBe(true);
    }
  });

  it('the player keeps walking at the plain pace with a NaN mass', () => {
    const p = player({ massKg: () => NaN });
    p.input.press('moveForward');
    p.run(0.1);
    const v = Math.hypot(p.state.player.moveIntent[0], p.state.player.moveIntent[2]);
    expect(v).toBeCloseTo(2.2, 6);
  });
});

describe('footstep weight follows the mass held now', () => {
  it('heldKg is 0 at once on setting down while massKg is kept for the arms', () => {
    const pose = createCarryPose();
    updateCarryPose(pose, 10, 1, 2, false, 1 / 60);
    expect(pose.heldKg).toBe(10);
    updateCarryPose(pose, 0, 1, 2, false, 1 / 60);
    expect(pose.heldKg).toBe(0);
    expect(pose.massKg).toBe(10);
  });
});

describe('a load’s momentum starts from what the player really did', () => {
  it('a busy action, resting and climbing leave no stale speed', () => {
    for (const mode of ['busy', 'rest'] as const) {
      let busy = false;
      const p = player({ massKg: () => 10, busy: () => busy });
      p.input.press('moveForward');
      p.run(3);
      expect(Math.hypot(...p.state.player.moveIntent)).toBeGreaterThan(1);
      if (mode === 'busy') busy = true;
      else p.state.player.rest = {} as never;
      p.run(1 / 60);
      expect(p.state.player.moveIntent[0]).toBe(0);
      expect(p.state.player.moveIntent[2]).toBe(0);
      busy = false;
      p.state.player.rest = null;
      p.input.release('moveForward');
      p.run(1 / 60);
      expect(p.state.player.moveIntent[2]).toBe(0);
    }
  });

  it('a pause (phase not playing) clears it too', () => {
    const p = player({ massKg: () => 10 });
    p.input.press('moveForward');
    p.run(3);
    p.state.session.phase = 'menu';
    p.run(1 / 60);
    p.state.session.phase = 'playing';
    p.input.release('moveForward');
    p.run(1 / 60);
    expect(p.state.player.moveIntent[2]).toBe(0);
  });
});

describe('the no-run notice', () => {
  it('is given again after Run was let go, even standing still', () => {
    const p = player({ massKg: () => 6 });
    p.input.press('moveForward');
    p.input.press('run');
    p.run(0.2);
    expect(p.blocked).toEqual(['run']);
    p.run(0.2); // still held: not repeated
    expect(p.blocked).toHaveLength(1);
    p.input.release('moveForward');
    p.input.release('run');
    p.run(0.1);
    p.input.press('run'); // standing still
    p.run(0.1);
    p.input.release('run');
    p.run(0.1);
    p.input.press('moveForward');
    p.input.press('run');
    p.run(0.1);
    expect(p.blocked).toEqual(['run', 'run']);
  });
});

describe('auto-run with a load too heavy to run', () => {
  it('walks at the carry pace without the no-run notice; Shift walks too', () => {
    const heavy = player({ massKg: () => 6, runMode: 'auto' });
    expect(canSprint(6)).toBe(false);
    heavy.input.press('moveForward');
    heavy.run(3);
    const walk = GameConfigSchema.parse({}).player.walkSpeed * carrySpeedFactor(6);
    expect(-heavy.state.player.moveIntent[2]).toBeCloseTo(walk, 3);
    heavy.input.press('run');
    heavy.run(0.5);
    expect(-heavy.state.player.moveIntent[2]).toBeCloseTo(walk, 3);
    expect(heavy.blocked).toEqual([]);
  });
});

describe('the stoop keeps the head clear of a wall', () => {
  it('leans up to STOOP_REACH in the open, and stops short of a wall', () => {
    const open = player();
    open.state.player.carry.stoop = 1;
    open.run(1.5);
    expect(open.state.player.lean).toBeCloseTo(0.3, 3);
    const walled = player({ wall: 0.2 });
    walled.state.player.carry.stoop = 1;
    walled.run(1.5);
    expect(walled.state.player.lean).toBeLessThanOrEqual(Math.max(0, 0.2 - HEAD_CLEAR) + 1e-6);
    const close = player({ wall: 0.05 });
    close.state.player.carry.stoop = 1;
    close.run(1.5);
    expect(close.state.player.lean).toBe(0);
  });
});

describe('CarrySystem set-down state', () => {
  function system() {
    const state = createGameState();
    const events = bus();
    const entity = {
      item: { physical: { massKg: 10 } },
      pose: { position: [0, 1, 0] },
    };
    const sys = new CarrySystem({
      state,
      world: { entity: () => entity } as unknown as World,
      events,
      gait: { phase: 0, speed: 0 } as Gait,
      heldMassKg: () => 0,
    });
    sys.init();
    const run = (s: number) => {
      for (let t = 0; t < s - 1e-9; t += 1 / 60) sys.update(1 / 60);
    };
    return { state, events, run };
  }

  it('picking the object up again clears the shiver and the stoop', () => {
    const { state, events, run } = system();
    events.publish('ObjectSetDown', { entityId: 'a/b', surfaceId: null, seat: null });
    run(0.5);
    expect(state.player.carry.stoop).toBeGreaterThan(0.5);
    events.publish('ObjectSettled', { entityId: 'a/b' });
    expect(state.player.carry.shakeId).toBe('a/b');
    events.publish('ObjectGrabbed', { entityId: 'a/b' });
    expect(state.player.carry.shakeId).toBeNull();

    events.publish('ObjectSetDown', { entityId: 'a/b', surfaceId: null, seat: null });
    run(0.5);
    events.publish('ObjectGrabbed', { entityId: 'a/b' });
    run(2);
    expect(state.player.carry.stoop).toBeLessThan(0.01);
    events.publish('ObjectSettled', { entityId: 'a/b' }); // no stoop pending: no shiver
    expect(state.player.carry.shakeId).toBeNull();
  });
});
