import { Disposables, type EventBus } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { World } from '../../world/World';
import { carryLoad, LIGHT_KG, stepShake, updateCarryPose } from './carry';
import type { Gait } from './gait';

/** A set-down that never settles ends its stoop after this long (s). */
const STOOP_MAX_S = 3;

export interface CarrySystemDeps {
  state: GameState;
  world: World;
  events: EventBus<GameEvents>;
  gait: Gait;
  /** The held object's mass (kg), 0 with empty hands. */
  heldMassKg: () => number;
}

/**
 * What a carried object does to the body (Phase N8): the hand's swing with the gait and the
 * arms' lowering (`state.player.carry`, read by the hold point), the camera's footfall dip, the
 * stoop to set a heavy object down, and its thud and the table's shiver when it comes to rest.
 * After `GaitSystem`. Pacing and feel only.
 */
export class CarrySystem implements GameSystem {
  readonly id = 'carry';
  private readonly subscriptions = new Disposables();
  private stooping: { entityId: string; massKg: number; seconds: number } | null = null;

  constructor(private readonly deps: CarrySystemDeps) {}

  init(): void {
    const { events, world } = this.deps;
    const s = this.subscriptions;
    s.add(
      events.subscribe('ObjectSetDown', ({ entityId }) => {
        const massKg = world.entity(entityId)?.item.physical.massKg ?? 0;
        this.stooping = massKg >= LIGHT_KG ? { entityId, massKg, seconds: 0 } : null;
      }),
    );
    s.add(
      events.subscribe('ObjectGrabbed', () => {
        // Picked up again: no stoop, no shiver of what is now in the hand.
        this.stooping = null;
        this.deps.state.player.carry.shakeId = null;
      }),
    );
    s.add(
      events.subscribe('ObjectReleased', ({ reason }) => {
        if (reason !== 'set-down') this.stooping = null;
      }),
    );
    s.add(
      events.subscribe('ObjectSettled', ({ entityId }) => {
        const stoop = this.stooping;
        if (!stoop || stoop.entityId !== entityId) return;
        this.stooping = null;
        const entity = world.entity(entityId);
        if (!entity) return;
        const pose = this.deps.state.player.carry;
        pose.shakeId = entityId;
        pose.shakeKg = stoop.massKg;
        pose.shakeT = 0;
        // The thud: a knock of the object's own material, harder with its mass (`SoundCues`).
        const load = carryLoad(stoop.massKg);
        events.publish('Impact', {
          entityId,
          speed: 1.5 + 2.4 * load,
          position: [entity.pose.position[0], entity.pose.position[1], entity.pose.position[2]],
        });
      }),
    );
    s.add(events.subscribe('SceneEntered', () => this.reset()));
  }

  private reset(): void {
    this.stooping = null;
    const pose = this.deps.state.player.carry;
    pose.shakeId = null;
    pose.stoop = 0;
  }

  update(dt: number): void {
    const { state, gait, heldMassKg } = this.deps;
    const pose = state.player.carry;
    if (this.stooping) {
      this.stooping.seconds += dt;
      if (this.stooping.seconds > STOOP_MAX_S) this.stooping = null;
    }
    updateCarryPose(pose, heldMassKg(), gait.phase, gait.speed, this.stooping !== null, dt);
    stepShake(pose, dt);
  }

  dispose(): void {
    this.subscriptions.dispose();
  }
}
