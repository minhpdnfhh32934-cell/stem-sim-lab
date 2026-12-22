import { z } from 'zod';
import { Disposables, type EventBus } from '../../core/EventBus';
import { directionFromYawPitch, type Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState, RestState } from '../../game/GameState';
import type { World, WorldEntity } from '../../world/World';
import type { BehaviorDefinition } from '../interaction/behaviors';
import type { InputState } from './InputState';

/** Seconds lying still before the player falls asleep. */
export const FALL_ASLEEP_S = 4;
/** How long getting up takes (s): from the seat or the pillow back to standing. */
export const RISE_S = 0.6;
/**
 * A seated body's hip joints over the seat's top (m): the thighs' thickness under them. The body
 * (`BodyView`, the other players' actors) is drawn with its hips there.
 */
export const SEAT_HIP = 0.07;
/** The hip joints' height as a share of the body's (BodyModel's joints; the eyes are at 0.93). */
const HIP_SHARE = 0.53;
/** A sleeper's eye over the mattress at the pillow (m). */
const LIE_EYE = 0.16;
/** Someone else this close (m) to a place, across the floor, sits there: it is taken. */
export const TAKEN_M = 0.35;

/** Seats as they are now, read by the furniture's behaviour: whether one has a free place. */
export interface SeatState {
  free(entityId: string): boolean;
}

/** A person of the world as drawn (`NpcView`): their scene, where in it (m), how far down seated. */
export interface SeatedPerson {
  readonly sceneId: string;
  readonly x: number;
  readonly z: number;
  readonly sit: number;
}

/** Another player of the room: their scene and last pose (seated: `rest` and `restAt`). */
export interface SeatedPlayer {
  readonly sceneId: string | null;
  readonly target: {
    readonly rest?: 'sit' | 'lie' | 'asleep' | null | undefined;
    readonly restAt?: readonly [number, number, number, number] | undefined;
  } | null;
}

/**
 * Whether someone else is at (x, z) in the world (within TAKEN_M): a person of the world on their
 * way down onto a seat or seated there, or another player seated or lying there (each in their
 * scene's frame, moved by its offset). Allocates nothing.
 */
export function placeTaken(
  x: number,
  z: number,
  people: readonly SeatedPerson[],
  players: readonly SeatedPlayer[],
  offsetOf: (sceneId: string) => Readonly<Vec3> | null,
): boolean {
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p || p.sit <= 0) continue;
    const o = offsetOf(p.sceneId);
    if (o && Math.hypot(p.x + o[0] - x, p.z + o[2] - z) < TAKEN_M) return true;
  }
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const at = p?.target?.rest ? p.target.restAt : undefined;
    if (!p?.sceneId || !at) continue;
    const o = offsetOf(p.sceneId);
    if (o && Math.hypot(at[0] + o[0] - x, at[2] + o[2] - z) < TAKEN_M) return true;
  }
  return false;
}

/**
 * Sitting down and lying down (Phú, Phase F-1; seats 2026-12-01): an item with `rest` (a bench, a
 * chair, a bed) offers E to sit or lie on its free place nearest where the player looks (another
 * player or a person of the world there takes it; none free, E is refused with the reason).
 * Seated, the physics holds the capsule at the seat and puts it back where the player stood as they
 * get up (`RestState.from`); gameplay never moves it. The view is drawn from the seat or the pillow
 * (`state.player.rest.eye`: a seated eye from the body's height), the body seated; the player
 * cannot walk, and looking stays free (a sleeper's a little). Lying still for FALL_ASLEEP_S, they
 * fall asleep. E, Space or a step gets them up (a key already held as they sat down must be let go
 * first, and the E that sat them down never gets them up); a hit (`PlayerHit`) wakes a sleeper
 * with a start. Getting up eases the view back over RISE_S.
 */
export class RestSystem implements GameSystem, SeatState {
  readonly id = 'rest';
  private readonly subscriptions = new Disposables();
  /** Sat down this frame: the E (or tap) that did it is not also the one that gets them up. */
  private settling = false;
  /** The walking keys and the stick were let go since sitting down: a step now gets them up. */
  private armed = false;
  // Scratch (never allocated per call).
  private readonly spot: Vec3 = [0, 0, 0];
  private readonly view: Vec3 = [0, 0, 0];

  constructor(
    private readonly deps: {
      state: GameState;
      input: InputState;
      events: EventBus<GameEvents>;
      world: World;
      /** Whether someone else is at (x, z) in the world (`placeTaken`); without it every place is free. */
      taken?: (x: number, z: number) => boolean;
    },
  ) {}

  init(): void {
    const { events } = this.deps;
    this.subscriptions.add(
      events.subscribe('RestRequested', ({ entityId }) => this.rest(entityId)),
    );
    this.subscriptions.add(
      events.subscribe('PlayerHit', () => {
        if (this.deps.state.player.rest) this.getUp(true);
      }),
    );
    // A scene change leaves the seat behind.
    for (const type of ['SceneLoading', 'SceneEntered'] as const) {
      this.subscriptions.add(events.subscribe(type, () => this.clear()));
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
  }

  get resting(): boolean {
    return this.deps.state.player.rest !== null;
  }

  update(dt: number): void {
    const { state, input } = this.deps;
    const player = state.player;
    if (player.rising) {
      player.rising.t += dt / RISE_S;
      if (player.rising.t >= 1) player.rising = null;
    }
    const rest = player.rest;
    if (!rest || state.session.phase !== 'playing' || state.session.paused) return;
    const moving =
      input.isHeld('moveForward') ||
      input.isHeld('moveBack') ||
      input.isHeld('moveLeft') ||
      input.isHeld('moveRight') ||
      input.stickX !== 0 ||
      input.stickY !== 0;
    if (!moving) this.armed = true;
    const settling = this.settling;
    this.settling = false;
    if (
      !settling &&
      (input.wasPressed('interact') || input.wasPressed('jump') || (moving && this.armed))
    ) {
      this.getUp(false);
      return;
    }
    rest.seconds += dt;
    if (rest.kind === 'lie' && !rest.asleep && rest.seconds >= FALL_ASLEEP_S) {
      rest.asleep = true;
      this.deps.events.publish('RestChanged', { kind: 'lie', asleep: true, jolted: false });
    }
  }

  /** Whether the entity (furniture with `rest`) has a place no one else is at. */
  free(entityId: string): boolean {
    const entity = this.deps.world.entity(entityId);
    return entity !== undefined && this.freeSpot(entity) !== null;
  }

  /** Sits or lies on the entity's free place nearest where the player looks; false if none. */
  rest(entityId: string): boolean {
    const { world, state, events } = this.deps;
    const player = state.player;
    const entity = world.entity(entityId);
    const spec = entity?.item.rest;
    if (!entity || !spec || player.rest) return false;
    const spot = this.freeSpot(entity);
    if (!spot) return false;
    const yaw = yawOf(entity);
    const at = toWorld(entity.pose.position, yaw, spot.at, [0, 0, 0]);
    // A place with its own way (a chair's front, a bed's length) faces it; else (a bench has two
    // sides) out of the seat towards where the player stood.
    const facing =
      spot.yaw !== undefined || spec.kind === 'lie'
        ? yaw + (spot.yaw ?? 0)
        : Math.atan2(-(player.position[0] - at[0]), -(player.position[2] - at[2]));
    const over =
      spec.kind === 'sit' ? SEAT_HIP + player.eyeHeight - HIP_SHARE * player.height : LIE_EYE;
    player.rest = {
      entityId,
      kind: spec.kind,
      at,
      from: [...player.position],
      eye: [at[0], at[1] + over, at[2]],
      facing,
      asleep: false,
      seconds: 0,
    };
    player.yaw = facing;
    player.pitch = spec.kind === 'lie' ? 1.1 : -0.05;
    player.rising = null;
    this.settling = true;
    this.armed = false;
    events.publish('RestChanged', { kind: spec.kind, asleep: false, jolted: false });
    return true;
  }

  /** Back on the feet: the view eases from the seat to the eye (`jolted`: woken by a hit). */
  getUp(jolted: boolean): void {
    const player = this.deps.state.player;
    const rest = player.rest;
    if (!rest) return;
    player.rest = null;
    player.rising = { from: [...rest.eye], t: jolted ? 0.3 : 0 };
    if (rest.kind === 'lie') player.pitch = 0;
    this.deps.events.publish('RestChanged', { kind: null, asleep: false, jolted });
  }

  private clear(): void {
    this.deps.state.player.rest = null;
    this.deps.state.player.rising = null;
  }

  /**
   * The entity's place no one else is at nearest the player's line of sight (the place looked
   * at; of a long bench, the end aimed at), or null: all taken (or no `rest`).
   */
  private freeSpot(entity: WorldEntity) {
    const spec = entity.item.rest;
    if (!spec) return null;
    const { position, eyeHeight, yaw: viewYaw, pitch } = this.deps.state.player;
    const ray = directionFromYawPitch(viewYaw, pitch, this.view);
    const yaw = yawOf(entity);
    let best: (typeof spec.spots)[number] | null = null;
    let distance = Infinity;
    for (const spot of spec.spots) {
      const [x, y, z] = toWorld(entity.pose.position, yaw, spot.at, this.spot);
      if (this.deps.taken?.(x, z)) continue;
      // From the eye to the place, and how far the place is off the line of sight.
      const dx = x - position[0];
      const dy = y - position[1] - eyeHeight;
      const dz = z - position[2];
      const t = Math.max(0, dx * ray[0] + dy * ray[1] + dz * ray[2]);
      const d = Math.hypot(dx - t * ray[0], dy - t * ray[1], dz - t * ray[2]);
      if (d < distance) {
        distance = d;
        best = spot;
      }
    }
    return best;
  }
}

const RestParams = z.object({});

/** The furniture's own action: sit down, or lie down (the RestSystem decides where). */
export const restBehavior: BehaviorDefinition<object> = {
  id: 'rest',
  params: RestParams,
  actionIds: () => ['rest'],
  check: (item) => (item.rest ? null : '"rest" needs the item\'s "rest"'),
  createActions: ({ entity, events, texts, hands, seats }) => [
    {
      id: 'rest',
      get label() {
        return entity.item.rest?.kind === 'lie'
          ? texts.ui('action.lieDown', 'Lie down')
          : texts.ui('action.sitDown', 'Sit down');
      },
      isAvailable: () => hands.heldId === null,
      blocked: () =>
        seats?.free(entity.id) === false
          ? texts.ui('action.placeTaken', 'Someone is already there.')
          : null,
      perform: () => events.publish('RestRequested', { entityId: entity.id }),
    },
  ],
};

/** The entity's turn about the vertical (rad). */
const yawOf = (entity: WorldEntity): number =>
  2 * Math.atan2(entity.pose.rotation[1], entity.pose.rotation[3]);

/** A point of the entity's frame (`[x, y, z]` from its centre) in the world, into `out`. */
function toWorld(
  position: Readonly<Vec3>,
  yaw: number,
  [x, y, z]: readonly number[],
  out: Vec3,
): Vec3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out[0] = position[0] + c * (x ?? 0) + s * (z ?? 0);
  out[1] = position[1] + (y ?? 0);
  out[2] = position[2] - s * (x ?? 0) + c * (z ?? 0);
  return out;
}

export type { RestState };
