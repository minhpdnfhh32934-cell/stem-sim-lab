import type {
  Capsule,
  Collider,
  ColliderDesc,
  TempContactManifold as ContactManifold,
  Cuboid,
  Cylinder,
  KinematicCharacterController,
  QueryFilterFlags,
  Ray,
  RigidBody,
  World as RapierWorld,
} from '@dimforge/rapier3d-compat';
import type { GameConfig } from '../core/config';
import { Disposables, type EventBus } from '../core/EventBus';
import { ENGLISH, type Texts } from '../core/i18n';
import type { Logger } from '../core/Logger';
import {
  clamp,
  directionFromYawPitch,
  lerp3,
  nlerpQuat,
  type Quat,
  rotate,
  turnView,
  type Vec3,
} from '../core/math';
import { describeError, type GameSystem } from '../core/SystemRunner';
import type { GameEvents } from '../game/GameEvents';
import type { GameState } from '../game/GameState';
import type { DoorDriver } from '../gameplay/door/DoorSystem';
import type { HingeDriver } from '../gameplay/door/HingeSystem';
import type { FlightHit, FlightSensor } from '../gameplay/experiment/flight';
import { canonicalBenchYaw } from '../gameplay/experiment/stationLayout';
import { workPoint } from '../gameplay/experiment/workPositions';
import {
  headingOf,
  heldClearance,
  holdPointOf,
  holdRotation,
  levelled,
  type LineOfSight,
  longHeading,
  mulQuat,
  type ObjectHolder,
  type PlaceTaken,
  type RayHit,
  type SetDownPlan,
  type SetDownPose,
  type SetDownRefusal,
  type SlotSnap,
  tiltOf,
  turnYaw,
  WORK_SNAP_M,
} from '../gameplay/interaction/hold';
import { carryVelocity } from '../gameplay/player/carry';
import {
  DEFAULT_HOLLOW_BOTTOM,
  DEFAULT_HOLLOW_SEGMENTS,
  DEFAULT_HOLLOW_WALL,
  type ItemDefinition,
} from '../gameplay/item';
import type { RoomDefinition } from '../world/definitions';
import type { EntityStates } from '../world/EntityStates';
import { leafPose, swingAngle } from '../world/hinge';
import { markRead, restUnchanged, type RestWatch, unwatched, watchBody } from './restWatch';
import { roomSlabs } from '../world/roomGeometry';
import type { World, WorldEntity } from '../world/World';
import {
  CLIMB_HEADROOM_MARGIN,
  CLIMB_MAX_HEIGHT,
  CLIMB_MIN_HEIGHT,
  type ClimbClearance,
  type ClimbSpaceProbe,
  sampleClimbFeet,
} from '../gameplay/player/climb';
import { isSprintSpeed } from '../gameplay/player/sprintStop';
import { isRoller, kickImpulse, kickSpeed, underFoot } from '../gameplay/player/stumble';
import { loadRapier, type Rapier } from './rapier';
import { tiltedBox } from './tilt';

/** The setting (degrees) of a station's parameter now: what turns an item's `tilting` boxes. */
export type TiltRule = (entityId: string, parameter: string) => number;
/**
 * Where a piece fitted on a station is along its mount (m): NaN while it is not fitted. Read for
 * the boxes of a tilting board that are solid only with a piece on it (`tilting.boxes[].piece`).
 */
export type FittedRule = (entityId: string, piece: string) => number;

/** An apparatus's board turning with its setting: its colliders and the angle they stand at. */
interface Tilt {
  readonly entityId: string;
  readonly item: ItemDefinition;
  readonly colliders: readonly Collider[];
  angle: number;
  /** Per box: whether it is solid and its offset (x, y, z) as last applied (4 numbers each). */
  readonly applied: Float64Array;
}

/** Gap (m) the character controller keeps from surfaces; subtracted so feet read y = floor. */
const SKIN = 0.01;
const MAX_FALL_SPEED = 50; // m/s
/** Distance (m) over which a grounded capsule is pulled back onto the floor. */
const SNAP_DISTANCE = 0.1;
const EPS = 1e-9;
/**
 * A step's change of velocity (m/s), beyond gravity's, that is an impact: a ball dropped from 3 cm
 * (0.77 m/s) knocks; rolling, sliding and damping change it by far less per step.
 */
const IMPACT_MIN = 0.7;
/** After an impact a body is quiet this long (s): a bounce train knocks, a jitter does not. */
const IMPACT_QUIET_S = 0.08;
/** A step that loses at most this share of the move it wanted is a free one (`detectStop`). */
const FREE_LOSS = 0.1;
/** A step that gains less than this share of the way it wanted is asked for again (`freeStep`)… */
const NO_GAIN = 0.02;
/** …this far (m) off the floor and off what it touches. */
const FREE_BY = 0.005;
/** A pour spout further than this (m) from its item's axis is held ahead of the view (grab). */
const SPOUT_OFF_AXIS = 0.005;

// Collision groups are (membership << 16) | filter. Everything else stays in every group; the
// player capsule and a held object exclude each other, so a carried object can neither block
// nor shove the player, and the character controller ignores it.
const ALL = 0xffff;
const PLAYER = 0x0002;
const HELD = 0x0004;
/** People who are not the player (Phase Y): obstacles, never in the way of an aim ray. */
const AGENT = 0x0008;
const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
const DEFAULT_GROUPS = groups(ALL, ALL);
const PLAYER_GROUPS = groups(PLAYER, ALL & ~HELD);
const HELD_GROUPS = groups(HELD, ALL & ~PLAYER);
/**
 * A held object the hands carry along a two-handed path (`setHeldAt`) touches nothing: the hands
 * place it into its socket (it never shoves the apparatus it goes into); the sweep against static
 * surfaces still stops it at a wall or the bench.
 */
const GUIDED_GROUPS = groups(HELD, 0);
const AGENT_GROUPS = groups(AGENT, ALL);
/** What an aim ray meets: everything but people (one is looked at by the box around them). */
const RAY_GROUPS = groups(ALL, ALL & ~AGENT);
/** A person's capsule (m). */
const AGENT_RADIUS = 0.28;
/** Time constant (s) of the hold drive: a held body closes its gap exponentially at this rate. */
const HOLD_RESPONSE = 0.08;
/** Top speed (m/s) of a held body chasing the hold point, so a fast turn cannot fling it. */
const MAX_HOLD_SPEED = 8;
/** Gap (m) a held body keeps from static surfaces it is swept against. */
const HOLD_CLEARANCE = 0.002;
/** Top turning speed (rad/s) of a driven orientation: a 1/60 s step turns at most 0.067 rad. */
const MAX_TURN_SPEED = 4;
/** A set-down surface faces up: its normal is within 10° of +y. */
const LEVEL_COS = Math.cos((10 * Math.PI) / 180);
/** How far (m) above the spot a set-down's resting height is probed from (shape cast down). */
const PROBE_HEIGHT = 0.05;
/** A set-down rests on a surface no higher (m) than the aimed spot plus this, or it is no room. */
const STEP_TOLERANCE = 0.01;
/** Gap (m) a set-down is driven to above its surface; it is let go there and settles onto it. */
const SET_DOWN_GAP = 0.001;
/** A set-down is let go once this close (m, rad) to its rest pose, or after SETTLE_S anyway. */
const SETTLE_DISTANCE = 0.001;
const SETTLE_ANGLE = 0.01;
const SETTLE_S = 1;
/**
 * A set-down further than this (m) below its rest height is lifted before it is moved across: a
 * load carried low (arms lowered by its mass, `carry.ts`) goes up over the bench's edge, never
 * dragged against its side (it ran out of SETTLE_S there and was let go off its place).
 */
const LIFT_FIRST = 0.02;
/** A turn of the wheel (Phase N7) settles this near its 15° step (rad), so steps add up exactly. */
const TURN_SETTLE_ANGLE = 0.0005;
/** An upright item let go tipped less than this (2°) is locked as it is; more: stood up first. */
const UPRIGHT_TILT = (2 * Math.PI) / 180;
const UPRIGHT: Readonly<Quat> = [0, 0, 0, 1];
/** A let-go glass is at rest once slower than this (m/s, and 1 rad/s) for REST_STEPS steps. */
const REST_SPEED = 0.05;
const REST_STEPS = 15;
const ZERO: Readonly<Vec3> = [0, 0, 0];
/** A watched body touches what its contact manifold puts within this (m) of it (`BodyTouched`). */
const TOUCH_SLOP = 0.01;

type Seat = NonNullable<ItemDefinition['seats']>[number];

/** Carried upright and never toppling: `upright` items and `long` ones (Phase N7). */
const standsUpright = (item: ItemDefinition) =>
  item.physical.handling === 'upright' || item.physical.handling === 'long';

/** One collider belonging to an entity, with its local pose in the body's frame. */
interface OwnCollider {
  readonly collider: Collider;
  readonly pos: Vec3;
  readonly rot: Quat;
}

/** A collider spec before creating it in Rapier. */
interface ColliderSpec {
  readonly desc: ColliderDesc;
  readonly pos: Vec3;
  readonly rot: Quat;
  readonly volume: number;
}

/** Mounted piece colliders attached onto a holder apparatus's body. */
interface MountedColliderEntry {
  readonly holderId: string;
  readonly colliders: readonly Collider[];
  readonly localPos: readonly Vec3[];
  readonly localRot: readonly Quat[];
  readonly relPos: Vec3;
  readonly relRot: Quat;
}

const IDENTITY_QUAT: Readonly<Quat> = [0, 0, 0, 1];
const DEG_TO_RAD = Math.PI / 180;

/** Intrinsic XYZ Euler angles in degrees → unit quaternion [x, y, z, w]. */
function eulerDegToQuat(deg: Readonly<Vec3>): Quat {
  const hx = (deg[0] * DEG_TO_RAD) / 2;
  const hy = (deg[1] * DEG_TO_RAD) / 2;
  const hz = (deg[2] * DEG_TO_RAD) / 2;
  const cx = Math.cos(hx);
  const sx = Math.sin(hx);
  const cy = Math.cos(hy);
  const sy = Math.sin(hy);
  const cz = Math.cos(hz);
  const sz = Math.sin(hz);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

interface EntityBody {
  readonly body: RigidBody;
  readonly entity: WorldEntity;
  readonly dynamic: boolean;
  /** Its item's `physical.handling` is not "free": held upright, set down, never dropped. */
  readonly oriented: boolean;
  /** Colliders belonging to the entity itself (excluding any mounted piece colliders). */
  readonly own: readonly OwnCollider[];
  /** Its pose one step before the last (drawing only: see `renderPose`). */
  readonly previousPosition: Vec3;
  readonly previousRotation: Quat;
  /** Its velocity just before the last step (m/s): an impact is a change gravity does not explain. */
  readonly previousVelocity: Vec3;
  /** The physics clock (s) before which it makes no new impact (one knock, not a rattle). */
  quietUntil: number;
  /** When the three above may be reused instead of read again (`rememberPrevious`). */
  readonly rest: RestWatch;
}

/** A set-down on its way to its rest pose (weightless and passing the player, as when held). */
interface Settle {
  readonly position: Vec3;
  readonly rotation: Quat;
  seconds: number;
  /** How near (rad) its turn must come: SETTLE_ANGLE, or finer for a turn of the wheel (Phase N7). */
  readonly angle?: number;
}

interface PlayerBody {
  readonly body: RigidBody;
  readonly collider: Collider;
  /** Half the capsule's total height (m): body origin = feet + halfHeight + SKIN. */
  readonly halfHeight: number;
}

/** A walk-through door's leaf: a kinematic body the door system slides along its own +x. */
interface Leaf {
  readonly body: RigidBody;
  /** Where its box centre stands closed (its entity pose, which never moves). */
  readonly closed: Readonly<Vec3>;
  /** Its full slide (m), along the world direction its local +x points. */
  readonly slide: Readonly<Vec3>;
  /** The opening fraction asked for, and the one its body was last sent to. */
  f: number;
  applied: number;
}

/** An item's hinged leaves: a kinematic body each, turned about its hinge by the hinge system. */
interface Swing {
  readonly entity: WorldEntity;
  readonly bodies: readonly RigidBody[];
  /** The opening fraction asked for, and the one its bodies were last sent to. */
  f: number;
  applied: number;
}

/**
 * idle: booted, Rapier not downloaded (menu) · loading: Rapier downloading/initializing ·
 * ready: world exists · failed: last load failed (a new load() retries) · disposed: shut down.
 */
export type PhysicsStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'disposed';

export interface PhysicsStats {
  status: PhysicsStatus;
  /** True once the world exists (status ready). */
  active: boolean;
  /** How long the last successful load took, download included (ms). */
  loadMs: number | null;
  /** Entity whose body is currently held by the player, or null. */
  heldId: string | null;
  /** Bodies taken out of the simulation by a pose driver (a loaded or flying projectile). */
  driven: number;
  bodies: number;
  colliders: number;
  stepsLastFrame: number;
  /** Average wall-clock time of one step during the last frame that stepped (ms). */
  stepMs: number;
  grounded: boolean;
}

export interface BodySnapshot {
  id: string;
  position: Vec3;
  speed: number;
  sleeping: boolean;
  massKg: number;
  /** Out of the simulation (a pose driver owns it): position and speed are not current. */
  driven: boolean;
}

export interface PhysicsSystemDeps {
  state: GameState;
  world: World;
  entityStates: EntityStates;
  events: EventBus<GameEvents>;
  config: GameConfig;
  log: Logger;
  /** The language of the reason a failed load gives (English without it). */
  texts?: Texts;
}

/**
 * Owns the Rapier world: static colliders for rooms and items, dynamic bodies for items whose
 * `physical.body` is "dynamic", kinematic door leaves it slides for the door system (DoorDriver),
 * and the player's kinematic capsule driven by a character controller. It is the only module that
 * knows Rapier exists.
 *
 * Loading is lazy: `init()` (boot) only subscribes; `load()` downloads Rapier and creates the
 * world, and SceneManager awaits it before building the first world scene, so the menu never
 * downloads Rapier and no world scene exists without physics.
 *
 * Ownership follows the World's events: EntitySpawned/Despawned create/remove item bodies,
 * SceneLoaded/Unloaded build/remove room slabs and the player capsule, SceneAttached/Detached a
 * neighbour scene's room slabs (the capsule stays). Physics steps on a fixed timestep, only while
 * playing, and writes results back to GameState (player feet position, grounded) and to each
 * dynamic entity's Pose, which rendering and interaction read.
 */
export class PhysicsSystem
  implements
    GameSystem,
    ObjectHolder,
    LineOfSight,
    DoorDriver,
    HingeDriver,
    FlightSensor,
    ClimbSpaceProbe
{
  readonly id = 'physics';
  private status: PhysicsStatus = 'idle';
  private loading: Promise<void> | null = null;
  private loadMs: number | null = null;
  private rapier: Rapier | null = null;
  private world: RapierWorld | null = null;
  private controller: KinematicCharacterController | null = null;
  private player: PlayerBody | null = null;
  /** One fixed body per room (the current scene's and resident neighbours'), by room id. */
  private readonly roomBodies = new Map<string, RigidBody>();
  /** Free bodies of a neighbour scene still coming in, disabled until its floors are built. */
  private readonly waiting = new Map<string, EntityBody[]>();
  private readonly bodies = new Map<string, EntityBody>();
  /** The dynamic subset, so per-step work scales with moving objects, not furniture. */
  private readonly dynamics = new Set<EntityBody>();
  /** Small round free objects a foot slips on (`isRoller`), and those the foot pushes now. */
  private readonly rollers = new Set<EntityBody>();
  private readonly underfoot = new Set<EntityBody>();
  /** How fast (m/s) the capsule last moved freely across the floor; held back since (a stop). */
  private strideSpeed = 0;
  private stopped = false;
  private readonly feetAt: Vec3 = [0, 0, 0];
  private readonly rollerAt: Vec3 = [0, 0, 0];
  private readonly kick = { x: 0, y: 0, z: 0 };
  /** Body handle → entity id, to name what a ray hit. */
  private readonly entityByBody = new Map<number, string>();
  /** Collider handle → mounted piece entity id (checked before `entityByBody`). */
  private readonly entityByCollider = new Map<number, string>();
  /** Mounted pieces whose solid colliders are attached to their holder apparatus's body. */
  private readonly mountedColliders = new Map<string, MountedColliderEntry>();
  /** The dynamic body the player holds; stays dynamic, driven towards the hold point. */
  private held: EntityBody | null = null;
  /** A held oriented body's tilt asked for, and its heading kept relative to the view (rad). */
  private holdTilt = 0;
  /** Where the held object's spout is held instead of the hold point (`setSpoutAt`), or null. */
  private spoutAt: Vec3 | null = null;
  private readonly spoutGoal: Vec3 = [0, 0, 0];
  private readonly spoutOffset: Vec3 = [0, 0, 0];
  /** Where the held object's centre is carried instead of the hold point (`setHeldAt`), or null. */
  private heldAt: Vec3 | null = null;
  /** The held object touches nothing while it is fitted with both hands (`setHeldGhost`). */
  private heldGhost = false;
  private readonly heldGoal: Vec3 = [0, 0, 0];
  /** The carried path's own speed (m/s), fed forward so the object keeps up with the hands. */
  private readonly heldPathSpeed: Vec3 = [0, 0, 0];
  private holdHeading = 0;
  /** A held object held as grabbed (not oriented), turned by the wheel: the turn it goes to. */
  private readonly freeTarget: Quat = [0, 0, 0, 1];
  private freeTurning = false;
  /** Whether a bench's work position has another apparatus on it (StationSystem's, Phase N7). */
  private placeTaken: PlaceTaken | null = null;
  /** Items with boards that turn with a setting (`tilting`), and what reads their setting. */
  private readonly tilts = new Map<string, Tilt>();
  private tiltRule: TiltRule | null = null;
  private fittedRule: FittedRule | null = null;
  private readonly tiltOffset: Vec3 = [0, 0, 0];
  private readonly tiltBox = { center: [0, 0, 0] as Vec3, size: [0, 0, 0] as Vec3 };
  private readonly tiltAt: Vec3 = [0, 0, 0];
  private readonly tiltBy: Quat = [0, 0, 0, 1];
  /** Staging slot snapper for workspace pieces set down beside an apparatus (StationSystem's). */
  private slotSnap: SlotSnap | null = null;
  /** A work position's place in the world, reused (`workPlaceAt`). */
  private readonly placeAt: Vec3 = [0, 0, 0];
  /** A staging slot's snapped pose in the world, reused (`findSetDown`). */
  private readonly slotAt = { x: 0, z: 0, yaw: 0 };
  /** The accepted set-down `planSetDown` found last, for `setDown` (the same frame). */
  private plan: { entry: EntityBody; position: Vec3; rotation: Quat } | null = null;
  /** Set-downs being driven to their rest pose. */
  private readonly settling = new Map<EntityBody, Settle>();
  /** Upright items let go tipped, by the steps they have been slow for (coming to rest). */
  private readonly uprighting = new Map<EntityBody, number>();
  private readonly rayHit: RayHit = { distance: 0, entityId: null, normal: [0, 0, 0] };
  private readonly targetRotation: Quat = [0, 0, 0, 1];
  private readonly scratchRotation: Quat = [0, 0, 0, 1];
  private readonly turnError: Quat = [0, 0, 0, 1];
  private readonly previousRelative: Quat = [0, 0, 0, 1];
  private readonly angular = { x: 0, y: 0, z: 0 };
  private readonly aim: Vec3 = [0, 0, 0];
  private readonly down = { x: 0, y: -1, z: 0 };
  private readonly driven = new Set<EntityBody>();
  /** Door leaves by entity id (kinematic bodies): moved inside the step, never written back. */
  private readonly leaves = new Map<string, Leaf>();
  /** People who are not the player, by id: a kinematic capsule each, moved inside the step. */
  private readonly agents = new Map<
    string,
    { body: RigidBody; halfHeight: number; x: number; z: number; applied: boolean }
  >();
  /** The leaves of walk-through doors asked to open and not open yet (`besideLeaf`). */
  private readonly opening = new Set<Leaf>();
  /** Hinged leaves by their item's entity id: turned inside the step, like door leaves. */
  private readonly swings = new Map<string, Swing>();
  private readonly leafTurn = { x: 0, y: 0, z: 0, w: 1 };
  private readonly leafCentre: Vec3 = [0, 0, 0];
  /** A box reused for doorway queries (its half extents are set before each). */
  private doorway: Cuboid | null = null;
  /** Shapes reused for climb clearance queries (headroom, clutter, floor drop). */
  private climbCapsule: Capsule | null = null;
  private stepCapsule: Capsule | null = null;
  private climbFootprint: Cylinder | null = null;
  private readonly climbFeet: Vec3 = [0, 0, 0];
  private snapEnabled = true;
  private ray: Ray | null = null;
  private readonly holdTarget: Vec3 = [0, 0, 0];
  private readonly swayVelocity: Vec3 = [0, 0, 0];
  private readonly velocity = { x: 0, y: 0, z: 0 };
  private readonly sweep = { x: 0, y: 0, z: 0 };
  private readonly zero = { x: 0, y: 0, z: 0 };
  private readonly subscriptions = new Disposables();
  private accumulator = 0;
  /** Seconds of physics stepped (impacts' quiet times). */
  private clock = 0;
  private verticalSpeed = 0;
  private grounded = false;
  private stepsLastFrame = 0;
  private stepMs = 0;
  /**
   * Seated or lying (`state.player.rest`): the capsule is held at the seat, and `restFrom` is
   * where the player stood, where it goes back as they get up.
   */
  private resting = false;
  private readonly restFrom: Vec3 = [0, 0, 0];
  /** Player feet position as last written by physics; any other value means a teleport. */
  private readonly synced: Vec3 = [NaN, NaN, NaN];
  /** The player's feet one step before the last (drawing only: see `renderPlayer`). */
  private readonly previousPlayer: Vec3 = [0, 0, 0];
  /** Every `world.step` run (any length): a resting body's read is reused across one only. */
  private worldSteps = 0;
  /** Reuse resting bodies' reads (tests turn it off to compare with reading every body). */
  private reuseRest = true;
  /** How far the time not yet stepped reaches into the next step (0–1). */
  private alpha = 0;
  /** The views (rad) the last step and the one before held towards, for drawing what is held. */
  private stepYaw = 0;
  private stepPitch = 0;
  private previousStepYaw = 0;
  private previousStepPitch = 0;
  private readonly drawnEye: Vec3 = [0, 0, 0];
  private readonly heldOffset: Vec3 = [0, 0, 0];
  private readonly previousHeldOffset: Vec3 = [0, 0, 0];
  // Reused Rapier vectors so stepping does not allocate.
  private readonly desired = { x: 0, y: 0, z: 0 };
  private readonly movement = { x: 0, y: 0, z: 0 };
  private readonly freed = { x: 0, y: 0, z: 0 };
  private readonly next = { x: 0, y: 0, z: 0 };
  private readonly t = { x: 0, y: 0, z: 0 };
  private readonly q = { x: 0, y: 0, z: 0, w: 1 };
  private readonly leafAt = { x: 0, y: 0, z: 0 };
  private readonly queryAt = { x: 0, y: 0, z: 0 };
  private readonly queryTurn = { x: 0, y: 0, z: 0, w: 1 };
  private readonly compoundOffset: Vec3 = [0, 0, 0];
  private readonly compoundRot: Quat = [0, 0, 0, 1];
  private readonly mountInv: Quat = [0, 0, 0, 1];
  private readonly mountDiff: Vec3 = [0, 0, 0];
  private readonly mountRelPos: Vec3 = [0, 0, 0];
  private readonly mountRelRot: Quat = [0, 0, 0, 1];
  /** A launched ball's sweep (FlightSensor), reused. */
  private readonly flightHit: FlightHit = { fraction: 0, normal: [0, 0, 0], entityId: null };
  private readonly flightFrom = { x: 0, y: 0, z: 0 };
  private readonly flightDir = { x: 0, y: 0, z: 0 };
  private readonly flightTurn = { x: 0, y: 0, z: 0, w: 1 };
  /** Watched bodies (`watchTouches`) and the colliders each touched at the last step. */
  private readonly watched = new Map<EntityBody, Set<number>>();
  /** The pair the reused contact callbacks below read, and what is touched this step. */
  private touchEntry: EntityBody | null = null;
  private touchCollider: Collider | null = null;
  private touchOther: Collider | null = null;
  private touchSeen: Set<number> | null = null;
  private readonly touchNow = new Set<number>();
  private readonly touchNormal: Vec3 = [0, 0, 0];
  private readonly touchAt: Vec3 = [0, 0, 0];
  private readonly touchVector = { x: 0, y: 0, z: 0 };
  private readonly eachTouchPair = (other: Collider): void => {
    const collider = this.touchCollider;
    if (!collider || other.isSensor()) return;
    this.touchOther = other;
    this.world?.contactPair(collider, other, this.eachTouchManifold);
  };
  private readonly eachTouchManifold = (manifold: ContactManifold, flipped: boolean): void => {
    const { touchEntry: entry, touchOther: other, touchSeen: seen } = this;
    if (!entry || !other || !seen) return;
    let near = false;
    for (let i = 0; i < manifold.numContacts(); i++) {
      if (manifold.contactDist(i) <= TOUCH_SLOP) near = true;
    }
    if (!near) return;
    // Once per collider newly touched (a pair can have more than one manifold).
    const fresh = !seen.has(other.handle) && !this.touchNow.has(other.handle);
    this.touchNow.add(other.handle);
    if (!fresh) return;
    // The manifold's normal points out of its first collider: the watched body's unless flipped.
    const n = manifold.normal(this.touchVector);
    const sign = flipped ? 1 : -1;
    this.touchNormal[0] = sign * n.x;
    this.touchNormal[1] = sign * n.y;
    this.touchNormal[2] = sign * n.z;
    const t = entry.body.translation(this.t);
    this.touchAt[0] = t.x;
    this.touchAt[1] = t.y;
    this.touchAt[2] = t.z;
    this.deps.events.publish('BodyTouched', {
      entityId: entry.entity.id,
      otherId: this.entityOf(other),
      normal: this.touchNormal,
      position: this.touchAt,
    });
  };

  constructor(private readonly deps: PhysicsSystemDeps) {}

  /** Boot: subscribe only. Rapier is not downloaded until a world scene calls `load()`. */
  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    s.add(events.subscribe('EntitySpawned', ({ entity }) => this.addEntity(entity)));
    s.add(events.subscribe('EntityDespawned', ({ entityId }) => this.removeEntity(entityId)));
    s.add(
      events.subscribe('SceneLoaded', ({ kind }) => {
        if (kind === 'world') this.buildScene();
      }),
    );
    s.add(events.subscribe('SceneUnloaded', () => this.clearScene()));
    s.add(
      events.subscribe('DoorChanged', ({ doorIds, state }) => {
        for (const id of doorIds) {
          const leaf = this.leaves.get(id);
          if (!leaf) continue;
          if (state === 'preparing' || state === 'opening') this.opening.add(leaf);
          else this.opening.delete(leaf);
        }
      }),
    );
    s.add(events.subscribe('SceneAttached', ({ sceneId }) => this.attachRooms(sceneId)));
    s.add(events.subscribe('SceneDetached', ({ sceneId }) => this.detachRooms(sceneId)));
  }

  /**
   * Downloads and initializes Rapier and creates the world. Concurrent and repeated calls share
   * one load (the world is never created twice); after a failure the next call retries.
   */
  load(): Promise<void> {
    if (this.status === 'disposed') return Promise.reject(new Error('Physics has been disposed'));
    this.loading ??= this.createWorld().catch((error: unknown) => {
      this.loading = null;
      if (this.status !== 'disposed') this.status = 'failed';
      this.deps.log.error('Physics engine could not be loaded', error);
      const texts = this.deps.texts ?? ENGLISH;
      const reason = describeError(error);
      throw new Error(
        texts.ui('physics.loadFailed', 'Physics engine could not be loaded: {reason}', { reason }),
        { cause: error },
      );
    });
    return this.loading;
  }

  private async createWorld(): Promise<void> {
    this.status = 'loading';
    const started = performance.now();
    const rapier = await loadRapier();
    if (this.disposed) return; // the game shut down while Rapier was loading
    const { config, log } = this.deps;
    this.rapier = rapier;
    this.world = new rapier.World({ x: 0, y: -config.physics.gravity, z: 0 });
    this.world.timestep = config.physics.fixedStep;
    // Rapier 0.21 panics ("unreachable") in a world whose first step was zero-length (see
    // buildScene) when a body is disabled before the next real step, e.g. Continue into the
    // Physics Lab with a ball in the launcher. One real step of the still-empty world avoids it.
    this.world.step();
    this.worldSteps++;
    const controller = this.world.createCharacterController(SKIN);
    controller.setSlideEnabled(true);
    // Keeps a grounded capsule on the floor without pushing into it every step (see moveCharacter).
    controller.enableSnapToGround(SNAP_DISTANCE);
    this.snapEnabled = true;
    // Objects are obstacles for now; pushing them belongs with grab/throw handling (Phase 3).
    controller.setApplyImpulsesToDynamicBodies(false);
    // shortcut: no autostep — every floor is flat; enable it when stairs or thresholds exist.
    this.controller = controller;
    this.status = 'ready';
    this.loadMs = performance.now() - started;
    for (const entity of this.deps.world.allEntities()) this.addEntity(entity);
    log.info(`Physics ready in ${this.loadMs.toFixed(0)} ms (Rapier ${rapier.version()})`);
  }

  update(dt: number): void {
    const world = this.world;
    this.stepsLastFrame = 0;
    if (!world || this.deps.state.session.phase !== 'playing') {
      this.accumulator = 0; // a pause must not turn into a burst of catch-up steps
      this.snapDrawn(); // nothing steps: draw what is (a scene load may have moved the player)
      return;
    }
    const { fixedStep, maxSubSteps } = this.deps.config.physics;
    this.applyTeleport();
    this.followRest();
    this.turnTilts();
    this.accumulator = Math.min(this.accumulator + dt, fixedStep * maxSubSteps);
    const start = performance.now();
    while (this.accumulator >= fixedStep - EPS) {
      this.accumulator -= fixedStep;
      this.moveCharacter(fixedStep);
      this.driveHeld();
      this.settle(fixedStep);
      this.standUp();
      this.moveLeaves();
      this.moveAgents();
      this.rememberPrevious();
      world.step();
      this.worldSteps++;
      this.detectImpacts(fixedStep);
      this.reportTouches();
      this.stepYaw = this.deps.state.player.yaw; // the view driveHeld held towards this step
      this.stepPitch = this.deps.state.player.pitch;
      this.stepsLastFrame++;
    }
    this.alpha = clamp(this.accumulator / fixedStep, 0, 1);
    if (this.stepsLastFrame > 0) {
      this.stepMs = (performance.now() - start) / this.stepsLastFrame;
      this.writeBack();
    }
  }

  // ---- Drawing between steps -------------------------------------------------------------------
  // Physics steps at a fixed rate; the screen may refresh faster (300 Hz). Drawn as last
  // stepped, bodies and the player's position would move in 1/60 s jumps under a view that
  // turns every frame: what is drawn is instead the last two steps blended by the time not yet
  // stepped — the world one step ago, moving evenly. Drawing only: the poses physics writes to
  // the game state (what gameplay, aiming and experiments read) are untouched.

  /** The player's feet (m) as drawn this frame. */
  renderPlayer(out: Vec3): Vec3 {
    const position = this.deps.state.player.position;
    if (!this.player) return lerp3(position, position, 0, out);
    return lerp3(this.previousPlayer, position, this.alpha, out);
  }

  /**
   * A dynamic body's pose as drawn this frame, or false: not a dynamic body here, or driven (its
   * driver poses it every frame; blending it again would lag it).
   */
  renderPose(entityId: string, position: Vec3, rotation: Quat): boolean {
    const entry = this.bodies.get(entityId);
    if (!entry?.dynamic || this.driven.has(entry)) return false;
    const pose = entry.entity.pose;
    if (entry === this.held) {
      // What is held follows the view, which turns every frame. Blended in the world it would
      // lag the view by a varying part of a step and wander; instead its place as seen from the
      // eye at each of the last two steps is blended, then shown in the view as it is now.
      const player = this.deps.state.player;
      const eye = player.eyeHeight;
      const prev = this.previousHeldOffset;
      const curr = this.heldOffset;
      for (let i = 0; i < 3; i++) {
        prev[i] = (entry.previousPosition[i] ?? 0) - (this.previousPlayer[i] ?? 0);
        curr[i] = (pose.position[i] ?? 0) - (player.position[i] ?? 0);
      }
      prev[1] -= eye;
      curr[1] -= eye;
      turnView(prev, this.previousStepYaw, this.previousStepPitch, 0, 0, prev);
      turnView(curr, this.stepYaw, this.stepPitch, 0, 0, curr);
      lerp3(prev, curr, this.alpha, curr);
      turnView(curr, 0, 0, player.yaw, player.pitch, curr);
      this.renderPlayer(this.drawnEye);
      for (let i = 0; i < 3; i++) position[i] = (this.drawnEye[i] ?? 0) + (curr[i] ?? 0);
      position[1] += eye;
      if (entry.oriented) {
        // Turned with the view too: its rotation relative to each step's view yaw is blended,
        // then turned by the view as it is now — so it never turns in 1/60 s jumps.
        const before = turnYaw(
          entry.previousRotation,
          -this.previousStepYaw,
          this.previousRelative,
        );
        turnYaw(pose.rotation, -this.stepYaw, rotation);
        nlerpQuat(before, rotation, this.alpha, rotation);
        turnYaw(rotation, player.yaw, rotation);
      } else {
        for (let i = 0; i < 4; i++) rotation[i] = pose.rotation[i] ?? 0; // held steady: not turned
      }
      return true;
    }
    lerp3(entry.previousPosition, pose.position, this.alpha, position);
    nlerpQuat(entry.previousRotation, pose.rotation, this.alpha, rotation);
    return true;
  }

  /** Before a step: where things are now becomes "one step before" once it has run. */
  private rememberPrevious(): void {
    this.previousStepYaw = this.stepYaw;
    this.previousStepPitch = this.stepPitch;
    const player = this.player;
    if (player) {
      const t = player.body.translation(this.t);
      this.previousPlayer[0] = t.x;
      this.previousPlayer[1] = t.y - player.halfHeight - SKIN;
      this.previousPlayer[2] = t.z;
    }
    const steps = this.worldSteps;
    for (const entry of this.dynamics) {
      if (this.driven.has(entry)) continue;
      // At rest and untouched since read: what the entry holds is what would be read (restWatch).
      const asleep = entry.body.isSleeping();
      const unchanged = this.reuseRest && restUnchanged(entry.rest, asleep, steps);
      markRead(entry.rest, asleep, steps);
      if (unchanged) continue;
      const t = entry.body.translation(this.t);
      const q = entry.body.rotation(this.q);
      const p = entry.previousPosition;
      const r = entry.previousRotation;
      p[0] = t.x;
      p[1] = t.y;
      p[2] = t.z;
      r[0] = q.x;
      r[1] = q.y;
      r[2] = q.z;
      r[3] = q.w;
      const v = entry.body.linvel(this.t);
      entry.previousVelocity[0] = v.x;
      entry.previousVelocity[1] = v.y;
      entry.previousVelocity[2] = v.z;
    }
  }

  /**
   * After a step: each free dynamic body whose velocity changed by more than gravity explains, by
   * at least IMPACT_MIN, struck something — an `Impact` at that speed (for its sound). Held and
   * driven bodies are moved, not struck; a body that just knocked is quiet for IMPACT_QUIET_S.
   */
  private detectImpacts(dt: number): void {
    this.clock += dt;
    const fall = this.deps.config.physics.gravity * dt;
    for (const entry of this.dynamics) {
      const { body } = entry;
      if (entry === this.held || this.driven.has(entry) || body.isSleeping()) continue;
      const v = body.linvel(this.t);
      const p = entry.previousVelocity;
      const change = Math.hypot(v.x - p[0], v.y - p[1] + fall, v.z - p[2]);
      if (change < IMPACT_MIN || this.clock < entry.quietUntil) continue;
      entry.quietUntil = this.clock + IMPACT_QUIET_S;
      const t = body.translation(this.t);
      this.deps.events.publish('Impact', {
        entityId: entry.entity.id,
        speed: change,
        position: [t.x, t.y, t.z],
      });
    }
  }

  /** No blend: drawn where they are (after a teleport, a scene load, the end of driving). */
  private snapDrawn(): void {
    this.snapPlayer();
    for (const entry of this.dynamics) this.snapBody(entry);
  }

  private snapPlayer(): void {
    const { position, yaw, pitch } = this.deps.state.player;
    this.stepYaw = this.previousStepYaw = yaw;
    this.stepPitch = this.previousStepPitch = pitch;
    this.previousPlayer[0] = position[0];
    this.previousPlayer[1] = position[1];
    this.previousPlayer[2] = position[2];
  }

  private snapBody(entry: EntityBody): void {
    const { position, rotation } = entry.entity.pose;
    for (let i = 0; i < 3; i++) entry.previousPosition[i] = position[i] ?? 0;
    for (let i = 0; i < 4; i++) entry.previousRotation[i] = rotation[i] ?? 0;
    entry.rest.touched = true; // no longer what was read from the body
  }

  dispose(): void {
    this.status = 'disposed';
    this.subscriptions.dispose();
    this.bodies.clear();
    this.tilts.clear();
    this.dynamics.clear();
    this.rollers.clear();
    this.underfoot.clear();
    this.leaves.clear();
    this.opening.clear();
    this.agents.clear();
    this.entityByBody.clear();
    this.entityByCollider.clear();
    this.mountedColliders.clear();
    this.held = null;
    this.plan = null;
    this.settling.clear();
    this.uprighting.clear();
    this.watched.clear();
    this.ray = null;
    this.doorway = null;
    this.climbCapsule = null;
    this.stepCapsule = null;
    this.climbFootprint = null;
    this.roomBodies.clear();
    this.player = null;
    this.controller = null;
    this.world?.free(); // frees every body, collider and controller it owns
    this.world = null;
    this.rapier = null;
  }

  /** Fixed steps taken in the last frame (allocation-free, unlike `stats()`). */
  get stepsThisFrame(): number {
    return this.stepsLastFrame;
  }

  stats(): PhysicsStats {
    const world = this.world;
    return {
      status: this.status,
      active: world !== null,
      loadMs: this.loadMs,
      heldId: this.held?.entity.id ?? null,
      driven: this.driven.size,
      bodies: world?.bodies.len() ?? 0,
      colliders: world?.colliders.len() ?? 0,
      stepsLastFrame: this.stepsLastFrame,
      stepMs: this.stepMs,
      grounded: this.grounded,
    };
  }

  /** Live state of an entity's body, or null if it has none (debug panel, tests). */
  body(entityId: string): BodySnapshot | null {
    const entry = this.bodies.get(entityId);
    if (!entry) return null;
    const { body } = entry;
    const t = body.translation();
    const v = body.linvel();
    return {
      id: entityId,
      position: [t.x, t.y, t.z],
      speed: Math.hypot(v.x, v.y, v.z),
      sleeping: body.isSleeping(),
      massKg: body.mass(),
      driven: this.driven.has(entry),
    };
  }

  // ---- Holding (ObjectHolder) ----------------------------------------------------------------

  /**
   * Holds a dynamic body: it stays dynamic — so walls, the bench and other objects still stop
   * it through the contact solver — with gravity off, CCD on, and a velocity drive towards the
   * hold point each step. Its mass and materials are untouched.
   */
  grab(entityId: string, level = false): boolean {
    const entry = this.bodies.get(entityId);
    if (!entry?.dynamic || this.held || this.driven.has(entry)) return false;
    const { body } = entry;
    // Its own seat collider on the holder would block the carried body (and ghost where it was).
    this.detachMountCollider(entityId);
    body.setGravityScale(0, true);
    body.enableCcd(true);
    this.setBodyCollisionGroups(body, HELD_GROUPS);
    this.settling.delete(entry); // grabbed again on its way down: held from where it is
    this.uprighting.delete(entry);
    if (entry.oriented) {
      // Held upright, keeping the heading it had relative to the view as the view turns; a spout
      // off its axis (a wash bottle's nozzle) is turned ahead, where the player looks; a long
      // item (Phase N7) its length along the view, so it goes through a doorway end first.
      body.setEnabledRotations(true, true, true, true);
      const spout = entry.entity.item.container?.pour?.spout;
      const relative = headingOf(this.rotationOf(body)) - this.deps.state.player.yaw;
      this.holdHeading =
        spout && Math.hypot(spout[0], spout[2]) > SPOUT_OFF_AXIS
          ? -Math.atan2(-spout[0], -spout[2])
          : entry.entity.item.physical.handling === 'long'
            ? longHeading(relative)
            : relative;
    }
    // Held as grabbed, a piece turns level in the hands (owner's feedback 2026-12-04): to its own
    // heading, the right way up, on the wheel's path (`freeTarget`), so the wheel turns it from
    // there and the heading a fit reads is the one it had.
    const tipped = !entry.oriented && level && tiltOf(this.rotationOf(body)) > SETTLE_ANGLE;
    if (tipped) levelled(this.rotationOf(body), this.freeTarget);
    this.freeTurning = tipped;
    this.holdTilt = 0;
    this.spoutAt = null;
    this.heldAt = null;
    this.heldGhost = false;
    this.held = entry;
    return true;
  }

  /** Back to an ordinary dynamic body where it is now, moving at `velocity` (m/s). */
  release(velocity: Readonly<Vec3>): void {
    const entry = this.held;
    if (!entry) return;
    this.held = null;
    this.plan = null;
    this.holdTilt = 0;
    this.spoutAt = null;
    this.heldAt = null;
    this.letGo(entry, velocity);
  }

  setHoldTilt(rad: number): void {
    this.holdTilt = rad;
  }

  turnHeld(rad: number): void {
    const entry = this.held;
    if (!entry) return;
    if (entry.oriented) {
      this.holdHeading += rad;
      return;
    }
    // Held as grabbed: turned about the vertical from where it is turned now (or going to).
    const from = this.freeTurning ? this.freeTarget : this.rotationOf(entry.body);
    turnYaw(from, rad, this.freeTarget);
    this.freeTurning = true;
  }

  /** Whether `entityId` stands or falls by itself: its body switched on, not clamped or loaded. */
  loose(entityId: string): boolean {
    const entry = this.bodies.get(entityId);
    return entry !== undefined && entry.body.isEnabled() && !this.driven.has(entry);
  }

  /** How far (m) what is straight under `entityId`'s centre lies from it; Infinity: nothing near. */
  groundBelow(entityId: string): number {
    const { world, rapier } = this;
    const body = this.bodies.get(entityId)?.body;
    if (!world || !rapier || !body) return Infinity;
    const ray = (this.ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }));
    Object.assign(ray.origin, body.translation(this.t));
    Object.assign(ray.dir, { x: 0, y: -1, z: 0 });
    const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
    const hit = world.castRay(ray, 2, true, flags, undefined, undefined, body);
    return hit?.timeOfImpact ?? Infinity;
  }

  turnBody(entityId: string, rad: number): boolean {
    const { world, rapier } = this;
    const entry = this.bodies.get(entityId);
    if (!world || !rapier || !entry?.dynamic || entry === this.held || this.driven.has(entry)) {
      return false;
    }
    const { body } = entry;
    const Q = rapier.QueryFilterFlags;
    const t = body.translation(this.t);
    const target = turnYaw(this.rotationOf(body), rad, [0, 0, 0, 1]);
    // What it stands on (straight down from its centre) is no obstacle to its turn.
    const ray = (this.ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }));
    ray.origin.x = t.x;
    ray.origin.y = t.y;
    ray.origin.z = t.z;
    ray.dir.x = 0;
    ray.dir.y = -1;
    ray.dir.z = 0;
    const under = world.castRay(ray, 10, true, Q.EXCLUDE_SENSORS, undefined, undefined, body);
    const above: Vec3 = [t.x, t.y + 2 * SET_DOWN_GAP, t.z];
    if (this.bodyOverlaps(entry, above, target, Q.EXCLUDE_SENSORS, under?.collider)) {
      return false;
    }
    this.uprighting.delete(entry);
    body.setGravityScale(0, true);
    this.settling.set(entry, {
      position: [t.x, t.y, t.z],
      rotation: target,
      seconds: 0,
      angle: TURN_SETTLE_ANGLE,
    });
    return true;
  }

  /**
   * Sets the rule that tells whether a bench's work position has another apparatus on it (Phase
   * N7); a set-down snapping there is then refused (`taken`). Returns its removal.
   */
  setPlaceRule(rule: PlaceTaken): () => void {
    this.placeTaken = rule;
    return () => {
      if (this.placeTaken === rule) this.placeTaken = null;
    };
  }

  /**
   * Plugs in the rule that snaps a held workspace piece to its station's fixed staging layout slot
   * (StationSystem); both `planSetDown` and `previewSetDown` use it. Returns its removal.
   */
  setSlotSnapper(snap: SlotSnap): () => void {
    this.slotSnap = snap;
    return () => {
      if (this.slotSnap === snap) this.slotSnap = null;
    };
  }

  /** Plugs in what reads a station's setting for the boards that turn with it. Returns its removal. */
  setTiltRule(rule: TiltRule, fitted?: FittedRule): () => void {
    this.tiltRule = rule;
    this.fittedRule = fitted ?? null;
    return () => {
      if (this.tiltRule === rule) {
        this.tiltRule = null;
        this.fittedRule = null;
      }
    };
  }

  /**
   * Turns each tilting board to its setting now, and its piece boxes to where their pieces are, when
   * either changed (a collider move, no allocation).
   */
  private turnTilts(): void {
    const rule = this.tiltRule;
    if (!rule) return;
    for (const tilt of this.tilts.values()) {
      const tilting = tilt.item.tilting;
      if (!tilting) continue;
      const angle = rule(tilt.entityId, tilting.parameter);
      if (!Number.isFinite(angle)) continue;
      const turned = angle !== tilt.angle;
      tilt.angle = angle;
      tilting.boxes.forEach((box, i) => {
        const collider = tilt.colliders[i];
        if (!collider) return;
        const slot = i * 4;
        const { applied } = tilt;
        this.tiltOffset[0] = 0;
        this.tiltOffset[1] = 0;
        this.tiltOffset[2] = 0;
        let solid = true;
        if (box.piece !== undefined) {
          solid = Number.isFinite(this.fittedRule?.(tilt.entityId, box.piece) ?? NaN);
          for (const slide of solid ? (box.slides ?? []) : []) {
            const along = this.fittedRule?.(tilt.entityId, slide.piece) ?? NaN;
            if (!Number.isFinite(along)) solid = false;
            for (let k = 0; k < 3; k++) {
              this.tiltOffset[k] = (this.tiltOffset[k] ?? 0) + (slide.axis[k] ?? 0) * along;
            }
          }
        }
        const same =
          applied[slot] === (solid ? 1 : 0) &&
          applied[slot + 1] === this.tiltOffset[0] &&
          applied[slot + 2] === this.tiltOffset[1] &&
          applied[slot + 3] === this.tiltOffset[2];
        if (same && !turned) return;
        if (applied[slot] !== (solid ? 1 : 0)) collider.setEnabled(solid);
        applied[slot] = solid ? 1 : 0;
        applied[slot + 1] = this.tiltOffset[0];
        applied[slot + 2] = this.tiltOffset[1];
        applied[slot + 3] = this.tiltOffset[2];
        if (!solid) return;
        for (let k = 0; k < 3; k++) {
          this.tiltBox.center[k] = (box.center[k] ?? 0) + (this.tiltOffset[k] ?? 0);
        }
        tiltedBox(tilting, this.tiltBox, angle, this.tiltAt, this.tiltBy);
        collider.setTranslationWrtParent({
          x: this.tiltAt[0],
          y: this.tiltAt[1],
          z: this.tiltAt[2],
        });
        collider.setRotationWrtParent({
          x: this.tiltBy[0],
          y: this.tiltBy[1],
          z: this.tiltBy[2],
          w: this.tiltBy[3],
        });
      });
    }
  }

  setSpoutAt(point: Readonly<Vec3> | null): void {
    if (!point) this.spoutAt = null;
    else {
      this.spoutAt = this.spoutGoal;
      for (let i = 0; i < 3; i++) this.spoutGoal[i] = point[i] ?? 0;
    }
  }

  setHeldAt(point: Readonly<Vec3> | null, velocity?: Readonly<Vec3>): void {
    const held = this.held;
    if (!point || !held) {
      if (this.heldAt && held) {
        this.setBodyCollisionGroups(held.body, this.heldGhost ? GUIDED_GROUPS : HELD_GROUPS);
      }
      this.heldAt = null;
      return;
    }
    if (!this.heldAt) this.setBodyCollisionGroups(held.body, GUIDED_GROUPS);
    this.heldAt = this.heldGoal;
    for (let i = 0; i < 3; i++) {
      this.heldGoal[i] = point[i] ?? 0;
      this.heldPathSpeed[i] = velocity?.[i] ?? 0;
    }
  }

  setHeldGhost(ghost: boolean): void {
    this.heldGhost = ghost;
    const held = this.held;
    // Carried along a path it touches nothing already; back to the hold point it is as asked.
    if (held && !this.heldAt) {
      this.setBodyCollisionGroups(held.body, ghost ? GUIDED_GROUPS : HELD_GROUPS);
    }
  }

  /**
   * The aim ray (fixed and kinematic bodies only: glass is never stacked on dynamic objects) must
   * meet a surface within reach that faces up. A seat of that surface's item within its radius
   * takes the spot, if its `accepts` names one of the held item's tags. The held shape, upright
   * with its heading, is cast down onto the spot for its resting height (it must rest on the
   * spot's surface, not on something higher), and must overlap nothing there — the player's
   * capsule included, which a set-down no longer passes once let go.
   */
  planSetDown(): SetDownPlan {
    const found = this.findSetDown();
    if (!found.ok) {
      this.plan = null;
      return found;
    }
    this.plan = { entry: found.entry, position: found.position, rotation: found.rotation };
    return { ok: true, surfaceId: found.surfaceId, seat: found.seat, place: found.place };
  }

  previewSetDown(out: SetDownPose): boolean {
    const found = this.findSetDown();
    if (!found.ok) return false;
    for (let i = 0; i < 3; i++) out.position[i] = found.position[i] ?? 0;
    for (let i = 0; i < 4; i++) out.rotation[i] = found.rotation[i] ?? 0;
    return true;
  }

  /** What `planSetDown` checks, and the rest pose it found; keeps nothing. */
  private findSetDown():
    | { ok: false; reason: SetDownRefusal }
    | {
        ok: true;
        surfaceId: string | null;
        seat: string | null;
        place: string | null;
        entry: EntityBody;
        position: Vec3;
        rotation: Quat;
      } {
    const { held: entry, world, rapier } = this;
    if (!entry || !world || !rapier) return { ok: false, reason: 'no-surface' };
    const { player: state } = this.deps.state;
    const { reach } = this.deps.config.player;
    const Q = rapier.QueryFilterFlags;
    const ray = (this.ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }));
    directionFromYawPitch(state.yaw, state.pitch, this.aim);
    ray.origin.x = state.position[0];
    ray.origin.y = state.position[1] + state.eyeHeight;
    ray.origin.z = state.position[2];
    ray.dir.x = this.aim[0];
    ray.dir.y = this.aim[1];
    ray.dir.z = this.aim[2];
    const { body } = entry;
    const hit = world.castRayAndGetNormal(
      ray,
      reach + 1,
      true,
      Q.EXCLUDE_DYNAMIC | Q.EXCLUDE_SENSORS, // glass is never stacked on dynamic objects
      undefined,
      this.player?.collider,
      body,
    );
    if (!hit) return { ok: false, reason: 'no-surface' };
    if (hit.timeOfImpact > reach) return { ok: false, reason: 'too-far' };
    if (hit.normal.y < LEVEL_COS) return { ok: false, reason: 'not-level' };
    const spot: Vec3 = [
      ray.origin.x + ray.dir.x * hit.timeOfImpact,
      ray.origin.y + ray.dir.y * hit.timeOfImpact,
      ray.origin.z + ray.dir.z * hit.timeOfImpact,
    ];
    const surfaceId = this.entityOf(hit.collider);
    const seat = this.seatAt(surfaceId, spot);
    if (seat && !seat.accepts.some((tag) => entry.entity.item.tags.includes(tag))) {
      return { ok: false, reason: 'wrong-seat' };
    }
    // Phase N7: a portable apparatus on a bench snaps to its nearest work position (0.4 m) and
    // squares itself to the bench so every bench gives the same tidy facing; one taken is refused.
    const place =
      !seat && surfaceId !== null && entry.entity.item.portable
        ? this.workPlaceAt(surfaceId, spot)
        : null;
    if (place !== null && surfaceId !== null && this.placeTaken?.(entry.entity, surfaceId, place)) {
      return { ok: false, reason: 'taken' };
    }
    let yaw = headingOf(this.rotationOf(body));
    const aimedX = spot[0];
    const aimedZ = spot[2];
    const aimedYaw = yaw;
    let snappedSlot = false;
    if (place !== null && surfaceId !== null) {
      const bench = this.deps.world.entity(surfaceId);
      if (bench) {
        yaw = canonicalBenchYaw(
          headingOf(bench.pose.rotation),
          yaw,
          entry.entity.item.visual.size,
          bench.item.visual.size,
        );
      }
    } else if (!seat && place === null && this.slotSnap !== null) {
      // A workspace piece aimed near its station's fixed staging slot snaps to the slot and its
      // canonical facing (front toward the student).
      if (this.slotSnap(entry.entity, surfaceId, spot, this.slotAt) !== null) {
        spot[0] = this.slotAt.x;
        spot[2] = this.slotAt.z;
        yaw = this.slotAt.yaw;
        snappedSlot = true;
      }
    }
    const bottom = entry.entity.item.visual.size[1] / 2; // the upright shape's lowest point
    let fit = this.fitSetDownPose(entry, hit.collider, bottom, spot[0], spot[1], spot[2], yaw);
    if (!fit && snappedSlot) {
      // If the snapped slot is obstructed, fall back to the player's originally aimed free spot.
      fit = this.fitSetDownPose(entry, hit.collider, bottom, aimedX, spot[1], aimedZ, aimedYaw);
    }
    if (!fit) return { ok: false, reason: 'no-room' };
    return {
      ok: true,
      surfaceId,
      seat: seat?.id ?? null,
      place,
      entry,
      position: fit.position,
      rotation: fit.rotation,
    };
  }

  /**
   * Checks resting height and overlap for placing `body` upright with `yaw` at `(x, surfaceY, z)`,
   * returning its rest pose or null when there is no room.
   */
  private fitSetDownPose(
    entry: EntityBody,
    surfaceCollider: Collider,
    bottom: number,
    x: number,
    surfaceY: number,
    z: number,
    yaw: number,
  ): { position: Vec3; rotation: Quat } | null {
    const { rapier } = this.required();
    const Q = rapier.QueryFilterFlags;
    const rotation = turnYaw([0, 0, 0, 1], yaw, [0, 0, 0, 1]);
    const top = surfaceY + bottom + PROBE_HEIGHT;
    const y = this.restHeight(entry, x, top, z, rotation, 2 * PROBE_HEIGHT);
    if (y === null || Math.abs(y - bottom - surfaceY) > STEP_TOLERANCE) return null;
    // Tested a hair above its rest, and never against the surface it is set on: the overlap test's
    // tolerance grows with the other shape, and the floor (one box for the whole room) took a
    // cylinder 0.5 mm above it as touching — in the larger labs of Phase U-2 even a hair above it.
    const above: Vec3 = [x, y + 2 * SET_DOWN_GAP, z];
    if (this.bodyOverlaps(entry, above, rotation, Q.EXCLUDE_SENSORS, surfaceCollider)) {
      return null;
    }
    return { position: [x, y, z], rotation };
  }

  /**
   * The surface entity's work position (Phase N7, `workPositions`) nearest the spot within
   * WORK_SNAP_M, or null; `spot` is then moved over it (x, z).
   */
  private workPlaceAt(surfaceId: string, spot: Vec3): string | null {
    const surface = this.deps.world.entity(surfaceId);
    const positions = surface?.item.workPositions;
    if (!surface || !positions) return null;
    let best: string | null = null;
    let bestDistance = WORK_SNAP_M;
    let bx = 0;
    let bz = 0;
    const at = this.placeAt;
    for (const p of positions) {
      workPoint(surface, p.at, at);
      const d = Math.hypot(at[0] - spot[0], at[2] - spot[2]);
      if (d > bestDistance) continue;
      best = p.id;
      bestDistance = d;
      bx = at[0];
      bz = at[2];
    }
    if (best === null) return null;
    spot[0] = bx;
    spot[2] = bz;
    return best;
  }

  /**
   * The height (m) of the body's centre resting, turned by `rotation`, on the first fixed or
   * kinematic surface below (x, top, z) within `drop` m (SET_DOWN_GAP left), or null if none.
   */
  private restHeight(
    entry: EntityBody,
    x: number,
    top: number,
    z: number,
    rotation: Readonly<Quat>,
    drop: number,
  ): number | null {
    const { world, rapier } = this.required();
    const Q = rapier.QueryFilterFlags;
    let best = Infinity;
    for (const part of entry.own) {
      rotate(rotation, part.pos, this.compoundOffset);
      this.queryAt.x = x + this.compoundOffset[0];
      this.queryAt.y = top + this.compoundOffset[1];
      this.queryAt.z = z + this.compoundOffset[2];
      mulQuat(rotation, part.rot, this.compoundRot);
      this.queryTurn.x = this.compoundRot[0];
      this.queryTurn.y = this.compoundRot[1];
      this.queryTurn.z = this.compoundRot[2];
      this.queryTurn.w = this.compoundRot[3];
      const cast = world.castShape(
        this.queryAt,
        this.queryTurn,
        this.down,
        part.collider.shape,
        SET_DOWN_GAP,
        drop,
        false,
        Q.EXCLUDE_DYNAMIC | Q.EXCLUDE_SENSORS,
        undefined,
        this.player?.collider,
        entry.body,
      );
      if (cast && cast.time_of_impact < best) best = cast.time_of_impact;
    }
    return best < Infinity ? top - best : null;
  }

  /** Whether any of `entry`'s own colliders at `(position, rotation)` overlaps a solid collider. */
  private bodyOverlaps(
    entry: EntityBody,
    position: Readonly<Vec3>,
    rotation: Readonly<Quat>,
    flags: QueryFilterFlags,
    excludeCollider?: Collider,
  ): boolean {
    const { world } = this.required();
    for (const part of entry.own) {
      rotate(rotation, part.pos, this.compoundOffset);
      this.queryAt.x = position[0] + this.compoundOffset[0];
      this.queryAt.y = position[1] + this.compoundOffset[1];
      this.queryAt.z = position[2] + this.compoundOffset[2];
      mulQuat(rotation, part.rot, this.compoundRot);
      this.queryTurn.x = this.compoundRot[0];
      this.queryTurn.y = this.compoundRot[1];
      this.queryTurn.z = this.compoundRot[2];
      this.queryTurn.w = this.compoundRot[3];
      if (
        world.intersectionWithShape(
          this.queryAt,
          this.queryTurn,
          part.collider.shape,
          flags,
          undefined,
          excludeCollider,
          entry.body,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /** Sets collision groups on every collider attached to `body` (own and mounted). */
  private setBodyCollisionGroups(body: RigidBody, groupBits: number): void {
    const count = body.numColliders();
    for (let i = 0; i < count; i++) body.collider(i).setCollisionGroups(groupBits);
  }

  setDown(): boolean {
    const plan = this.plan;
    this.plan = null;
    if (!plan || plan.entry !== this.held) return false;
    this.held = null;
    this.holdTilt = 0;
    this.settling.set(plan.entry, { position: plan.position, rotation: plan.rotation, seconds: 0 });
    return true;
  }

  setDownAt(pose: Readonly<SetDownPose>): boolean {
    const entry = this.held;
    if (!entry) return false;
    this.held = null;
    this.plan = null;
    this.holdTilt = 0;
    this.spoutAt = null;
    this.heldAt = null;
    const { position: p, rotation: q } = pose;
    this.settling.set(entry, {
      position: [p[0], p[1], p[2]],
      rotation: [q[0], q[1], q[2], q[3]],
      seconds: 0,
    });
    return true;
  }

  /**
   * The seat of the surface entity's item nearest the spot within its radius, or null; `spot`
   * is then moved to that seat's centre (a set-down snaps into its seat).
   */
  private seatAt(surfaceId: string | null, spot: Vec3): Seat | null {
    const surface = surfaceId === null ? undefined : this.deps.world.entity(surfaceId);
    if (!surface?.item.seats) return null;
    const { position, rotation } = surface.pose;
    let best: Seat | null = null;
    let bestDistance = Infinity;
    const at: Vec3 = [0, 0, 0];
    for (const seat of surface.item.seats) {
      rotate(rotation, seat.center, at);
      const d = Math.hypot(position[0] + at[0] - spot[0], position[2] + at[2] - spot[2]);
      if (d <= seat.radius && d < bestDistance) {
        best = seat;
        bestDistance = d;
      }
    }
    if (!best) return null;
    rotate(rotation, best.center, at);
    for (let i = 0; i < 3; i++) spot[i] = (position[i] ?? 0) + (at[i] ?? 0);
    return best;
  }

  /** Lets a body go as an ordinary dynamic body, moving at `velocity`; upright items stay so. */
  private letGo(entry: EntityBody, velocity: Readonly<Vec3>): void {
    const { body, entity } = entry;
    body.setGravityScale(1, true);
    body.enableCcd(entity.item.physical.ccd);
    this.setBodyCollisionGroups(body, DEFAULT_GROUPS);
    this.velocity.x = velocity[0];
    this.velocity.y = velocity[1];
    this.velocity.z = velocity[2];
    body.setLinvel(this.velocity, true);
    body.setAngvel(this.zero, true);
    if (!standsUpright(entity.item)) return;
    // Tipped (let go mid-pour): free to fall as it will, then stood up once at rest (standUp).
    if (tiltOf(this.rotationOf(body)) < UPRIGHT_TILT)
      body.setEnabledRotations(false, true, false, true);
    else this.uprighting.set(entry, 0);
  }

  /** A body's rotation as a Quat (a reused array: read it at once). */
  private rotationOf(body: RigidBody): Quat {
    const q = body.rotation(this.q);
    const r = this.scratchRotation;
    r[0] = q.x;
    r[1] = q.y;
    r[2] = q.z;
    r[3] = q.w;
    return r;
  }

  /**
   * Turns a body towards `target` (angular velocity along the shortest turn, angle / the hold
   * time constant, at most MAX_TURN_SPEED); returns the angle (rad) still to go.
   */
  private turnTowards(body: RigidBody, target: Readonly<Quat>): number {
    const r = this.rotationOf(body);
    r[0] = -r[0]; // its inverse
    r[1] = -r[1];
    r[2] = -r[2];
    const e = mulQuat(target, r, this.turnError);
    const sinHalf = Math.hypot(e[0], e[1], e[2]);
    const angle = 2 * Math.atan2(sinHalf, Math.abs(e[3]));
    let k = sinHalf > 1e-9 ? (Math.sign(e[3]) || 1) * (angle / HOLD_RESPONSE / sinHalf) : 0;
    const speed = angle / HOLD_RESPONSE;
    if (speed > MAX_TURN_SPEED) k *= MAX_TURN_SPEED / speed;
    this.angular.x = e[0] * k;
    this.angular.y = e[1] * k;
    this.angular.z = e[2] * k;
    body.setAngvel(this.angular, true);
    return angle;
  }

  /** Each step: set-downs are driven to their rest pose, and let go there at rest. */
  private settle(h: number): void {
    for (const [entry, s] of this.settling) {
      const { body } = entry;
      const t = body.translation(this.t);
      const dx = s.position[0] - t.x;
      const dy = s.position[1] - t.y;
      const dz = s.position[2] - t.z;
      const angle = this.turnTowards(body, s.rotation);
      s.seconds += h;
      if (
        (Math.hypot(dx, dy, dz) < SETTLE_DISTANCE && angle < (s.angle ?? SETTLE_ANGLE)) ||
        s.seconds >= SETTLE_S
      ) {
        this.settling.delete(entry);
        this.letGo(entry, ZERO);
        // At rest where it was set down or turned (Phase N7: a station recomputes from there).
        this.deps.events.publish('ObjectSettled', { entityId: entry.entity.id });
        continue;
      }
      const across = dy > LIFT_FIRST ? 0 : 1;
      this.chase(body, dx * across, dy, dz * across);
    }
  }

  /**
   * Each step: an upright item let go tipped is stood up once it has come to rest (asleep, or
   * slow for a while: a glass lying on its side may roll for ever), then locked by `settle`.
   */
  private standUp(): void {
    for (const [entry, slow] of this.uprighting) {
      const { body } = entry;
      const v = body.linvel(this.t);
      const fast = Math.hypot(v.x, v.y, v.z) >= REST_SPEED;
      const w = body.angvel(this.t);
      const still = !fast && Math.hypot(w.x, w.y, w.z) < 1;
      const steps = still ? slow + 1 : 0;
      if (!body.isSleeping() && steps < REST_STEPS) {
        this.uprighting.set(entry, steps);
        continue;
      }
      // Stood up where it lies, lifted onto its base as it turns (turned in place, its edge
      // would press into the surface and stick): a set-down onto the surface below it.
      this.uprighting.delete(entry);
      const rotation: Quat = turnYaw(UPRIGHT, headingOf(this.rotationOf(body)), [0, 0, 0, 1]);
      const reach = Math.hypot(...entry.entity.item.visual.size) / 2; // its bounding sphere
      const t = body.translation(this.t);
      const y = this.restHeight(entry, t.x, t.y + reach, t.z, rotation, 2 * reach + PROBE_HEIGHT);
      if (y === null) continue; // nothing under it (it fell through?): left as it lies
      body.setGravityScale(0, true);
      this.settling.set(entry, { position: [t.x, y, t.z], rotation, seconds: 0 });
    }
  }

  /** Sets a body's velocity closing the gap (dx, dy, dz) at the hold drive's rate, capped. */
  /** A velocity that closes the gap (dx, dy, dz) in HOLD_RESPONSE, plus a carried one (m/s). */
  private chase(body: RigidBody, dx: number, dy: number, dz: number, cx = 0, cz = 0, cy = 0): void {
    let vx = cx + dx / HOLD_RESPONSE;
    let vy = cy + dy / HOLD_RESPONSE;
    let vz = cz + dz / HOLD_RESPONSE;
    const speed = Math.hypot(vx, vy, vz);
    if (speed > MAX_HOLD_SPEED) {
      const k = MAX_HOLD_SPEED / speed;
      vx *= k;
      vy *= k;
      vz *= k;
    }
    this.velocity.x = vx;
    this.velocity.y = vy;
    this.velocity.z = vz;
    body.setLinvel(this.velocity, true);
  }

  private entityOf(collider: Collider): string | null {
    const mounted = this.entityByCollider.get(collider.handle);
    if (mounted !== undefined) return mounted;
    const parent = collider.parent();
    return parent ? (this.entityByBody.get(parent.handle) ?? null) : null;
  }

  // ---- Pose driver ---------------------------------------------------------------------------

  /**
   * Disables the body: Rapier neither simulates nor collides it (scene queries skip it too), and
   * write-back leaves its entity pose alone, so the driver's pose is what is drawn and targeted.
   */
  drive(entityId: string): boolean {
    const entry = this.bodies.get(entityId);
    if (!entry?.dynamic || this.held === entry) return false;
    entry.body.setEnabled(false);
    this.driven.add(entry);
    // The driver owns its pose now: a set-down or stand-up in progress must not pull it back.
    if (this.plan?.entry === entry) this.plan = null;
    this.settling.delete(entry);
    this.uprighting.delete(entry);
    return true;
  }

  /**
   * Attaches solid collider(s) for a driven (mounted) piece onto `holderId`'s body at `pieceId`'s
   * current entity pose, or updates their relative pose when already attached.
   */
  syncMountCollider(pieceId: string, holderId: string): void {
    const { world, rapier } = this;
    const piece = this.bodies.get(pieceId);
    const holder = this.bodies.get(holderId);
    // Only a piece the driver holds on its mount is solid there; a carried or released one is not.
    if (!world || !rapier || !piece || !holder || this.driven.has(holder)) return;
    if (!this.driven.has(piece) || this.held === piece) return;
    const hp = holder.entity.pose.position;
    const hq = holder.entity.pose.rotation;
    const pp = piece.entity.pose.position;
    const pq = piece.entity.pose.rotation;
    this.mountInv[0] = -hq[0];
    this.mountInv[1] = -hq[1];
    this.mountInv[2] = -hq[2];
    this.mountInv[3] = hq[3];
    this.mountDiff[0] = pp[0] - hp[0];
    this.mountDiff[1] = pp[1] - hp[1];
    this.mountDiff[2] = pp[2] - hp[2];
    rotate(this.mountInv, this.mountDiff, this.mountRelPos);
    mulQuat(this.mountInv, pq, this.mountRelRot);

    const existing = this.mountedColliders.get(pieceId);
    if (existing && existing.holderId === holderId) {
      let same = true;
      for (let i = 0; i < 3; i++) {
        if (Math.abs((existing.relPos[i] ?? 0) - (this.mountRelPos[i] ?? 0)) > 1e-6) same = false;
      }
      for (let i = 0; i < 4; i++) {
        if (Math.abs((existing.relRot[i] ?? 0) - (this.mountRelRot[i] ?? 0)) > 1e-6) same = false;
      }
      if (same) return;
      for (let i = 0; i < 3; i++) existing.relPos[i] = this.mountRelPos[i] ?? 0;
      for (let i = 0; i < 4; i++) existing.relRot[i] = this.mountRelRot[i] ?? 0;
      for (let i = 0; i < existing.colliders.length; i++) {
        const col = existing.colliders[i];
        const lPos = existing.localPos[i];
        const lRot = existing.localRot[i];
        if (!col || !lPos || !lRot) continue;
        rotate(this.mountRelRot, lPos, this.compoundOffset);
        this.queryAt.x = this.mountRelPos[0] + this.compoundOffset[0];
        this.queryAt.y = this.mountRelPos[1] + this.compoundOffset[1];
        this.queryAt.z = this.mountRelPos[2] + this.compoundOffset[2];
        mulQuat(this.mountRelRot, lRot, this.compoundRot);
        this.queryTurn.x = this.compoundRot[0];
        this.queryTurn.y = this.compoundRot[1];
        this.queryTurn.z = this.compoundRot[2];
        this.queryTurn.w = this.compoundRot[3];
        col.setTranslationWrtParent(this.queryAt);
        col.setRotationWrtParent(this.queryTurn);
      }
      return;
    }
    if (existing) this.detachMountCollider(pieceId);

    const specs = this.buildColliderSpecs(rapier, piece.entity.item);
    const colliders: Collider[] = [];
    const localPos: Vec3[] = [];
    const localRot: Quat[] = [];
    const { friction, restitution } = piece.entity.item.physical;
    const groupBits = holder === this.held ? HELD_GROUPS : DEFAULT_GROUPS;
    for (const spec of specs) {
      rotate(this.mountRelRot, spec.pos, this.compoundOffset);
      const px = this.mountRelPos[0] + this.compoundOffset[0];
      const py = this.mountRelPos[1] + this.compoundOffset[1];
      const pz = this.mountRelPos[2] + this.compoundOffset[2];
      mulQuat(this.mountRelRot, spec.rot, this.compoundRot);
      spec.desc
        .setTranslation(px, py, pz)
        .setRotation({
          x: this.compoundRot[0],
          y: this.compoundRot[1],
          z: this.compoundRot[2],
          w: this.compoundRot[3],
        })
        .setFriction(friction)
        .setRestitution(restitution)
        .setDensity(0)
        .setCollisionGroups(groupBits);
      const col = world.createCollider(spec.desc, holder.body);
      this.entityByCollider.set(col.handle, pieceId);
      colliders.push(col);
      localPos.push(spec.pos);
      localRot.push(spec.rot);
    }
    this.mountedColliders.set(pieceId, {
      holderId,
      colliders,
      localPos,
      localRot,
      relPos: [this.mountRelPos[0], this.mountRelPos[1], this.mountRelPos[2]],
      relRot: [this.mountRelRot[0], this.mountRelRot[1], this.mountRelRot[2], this.mountRelRot[3]],
    });
  }

  /** Detaches any mounted collider(s) previously attached for `pieceId`. */
  detachMountCollider(pieceId: string): void {
    const entry = this.mountedColliders.get(pieceId);
    if (!entry) return;
    this.mountedColliders.delete(pieceId);
    for (const col of entry.colliders) {
      this.entityByCollider.delete(col.handle);
      this.world?.removeCollider(col, false);
    }
  }

  /**
   * Re-enables the body at the entity's current pose with no velocity, as an ordinary dynamic
   * body (gravity, collision groups, CCD and the upright lock restored, as a let-go does).
   */
  stopDriving(entityId: string): void {
    this.detachMountCollider(entityId);
    this.endDriving(entityId, ZERO);
  }

  /** As `stopDriving`, moving at `velocity` (m/s): a driven body handed back in motion. */
  private endDriving(entityId: string, velocity: Readonly<Vec3>): void {
    this.detachMountCollider(entityId);
    const entry = this.bodies.get(entityId);
    if (!entry || !this.driven.delete(entry)) return;
    const { body, entity } = entry;
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    this.next.x = x;
    this.next.y = y;
    this.next.z = z;
    body.setTranslation(this.next, false);
    this.q.x = qx;
    this.q.y = qy;
    this.q.z = qz;
    this.q.w = qw;
    body.setRotation(this.q, false);
    body.setEnabled(true);
    this.letGo(entry, velocity); // undoes a set-down's weightless held state too
    body.wakeUp();
    this.snapBody(entry); // drawn from where the driver left it, not from before it drove
  }

  // ---- Flight sensor (a launched ball, Phase N D2) -------------------------------------------

  /**
   * A shape cast of the ball's own collider along the segment, through every solid collider but
   * the ignored entity's body (the launcher) and sensors; the driven ball itself is disabled, so
   * never in the way. An initial overlap is not a touch (`stopAtPenetration` false): a ball that
   * just grazed a surface at the launcher's level goes on along its path.
   */
  castBall(
    ballId: string,
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    ignoreId: string,
  ): FlightHit | null {
    const { world, rapier } = this;
    const ball = this.bodies.get(ballId);
    if (!world || !rapier || !ball) return null;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const length = Math.hypot(dx, dy, dz);
    if (length < EPS) return null;
    this.flightFrom.x = from[0];
    this.flightFrom.y = from[1];
    this.flightFrom.z = from[2];
    this.flightDir.x = dx / length;
    this.flightDir.y = dy / length;
    this.flightDir.z = dz / length;
    const hit = world.castShape(
      this.flightFrom,
      this.flightTurn,
      this.flightDir,
      ball.body.collider(0).shape,
      0,
      length,
      false,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      RAY_GROUPS,
      undefined,
      this.bodies.get(ignoreId)?.body,
    );
    if (!hit) return null;
    const out = this.flightHit;
    out.fraction = hit.time_of_impact / length;
    // World.castShape: `normal1` is on the hit collider, outward, in world space.
    out.normal[0] = hit.normal1.x;
    out.normal[1] = hit.normal1.y;
    out.normal[2] = hit.normal1.z;
    out.entityId = this.entityOf(hit.collider);
    return out;
  }

  launch(entityId: string, velocity: Readonly<Vec3>): void {
    this.endDriving(entityId, velocity);
  }

  watchTouches(entityId: string, on: boolean): void {
    const entry = this.bodies.get(entityId);
    if (!entry?.dynamic) return;
    if (!on) this.watched.delete(entry);
    else if (!this.watched.has(entry)) this.watched.set(entry, new Set());
  }

  /**
   * After a step: each watched body's contacts (its first collider's manifolds with a point within
   * TOUCH_SLOP), a `BodyTouched` for each collider it was not touching the step before.
   */
  private reportTouches(): void {
    if (this.watched.size === 0) return;
    const world = this.world;
    if (!world) return;
    for (const [entry, seen] of this.watched) {
      if (this.driven.has(entry) || this.held === entry) continue;
      this.touchEntry = entry;
      this.touchSeen = seen;
      this.touchNow.clear();
      const count = entry.body.numColliders();
      for (let i = 0; i < count; i++) {
        this.touchCollider = entry.body.collider(i);
        world.contactPairsWith(this.touchCollider, this.eachTouchPair);
      }
      seen.clear();
      for (const handle of this.touchNow) seen.add(handle);
    }
    this.touchEntry = null;
    this.touchCollider = null;
    this.touchOther = null;
    this.touchSeen = null;
  }

  // ---- Door driver ---------------------------------------------------------------------------

  /** Slides a door leaf to opening fraction f in the coming steps; anything else is ignored. */
  setDoorOpening(entityId: string, f: number): void {
    const leaf = this.leaves.get(entityId);
    if (leaf) leaf.f = f;
  }

  setSwing(entityId: string, f: number): void {
    const swing = this.swings.get(entityId);
    if (swing) swing.f = f;
  }

  /**
   * Whether a dynamic body's collider overlaps the box (centre, half extents, turned by rotationY
   * about +y), as of the last step: what a closing door must not slide into. Fixed, kinematic
   * (the player, the leaves) and sensor colliders are left out.
   */
  dynamicBodyIn(center: Readonly<Vec3>, halfExtents: Readonly<Vec3>, rotationY: number): boolean {
    const { world, rapier } = this;
    if (!world || !rapier) return false;
    const box = (this.doorway ??= new rapier.Cuboid(1, 1, 1));
    box.halfExtents.x = halfExtents[0];
    box.halfExtents.y = halfExtents[1];
    box.halfExtents.z = halfExtents[2];
    this.queryAt.x = center[0];
    this.queryAt.y = center[1];
    this.queryAt.z = center[2];
    this.queryTurn.y = Math.sin(rotationY / 2);
    this.queryTurn.w = Math.cos(rotationY / 2);
    const { QueryFilterFlags: Q } = rapier;
    return (
      world.intersectionWithShape(
        this.queryAt,
        this.queryTurn,
        box,
        Q.EXCLUDE_FIXED | Q.EXCLUDE_KINEMATIC | Q.EXCLUDE_SENSORS,
      ) !== null
    );
  }

  /** Before a step: a leaf whose fraction changed is put there; a hinged one is turned in the step. */
  private moveLeaves(): void {
    for (const leaf of this.leaves.values()) {
      if (leaf.f === leaf.applied) continue;
      leaf.applied = leaf.f;
      this.leafAt.x = leaf.closed[0] + leaf.slide[0] * leaf.f;
      this.leafAt.y = leaf.closed[1] + leaf.slide[1] * leaf.f;
      this.leafAt.z = leaf.closed[2] + leaf.slide[2] * leaf.f;
      // Placed, not driven there: the character controller carries whoever touches a driven body
      // along with it, and a door sliding open took the player into its pocket (2026-12-29).
      leaf.body.setTranslation(this.leafAt, true);
    }
    for (const swing of this.swings.values()) {
      if (swing.f === swing.applied) continue;
      swing.applied = swing.f;
      this.turnLeaves(swing, true);
    }
  }

  /**
   * Puts person `id`'s capsule (their `height`, m) standing at (x, z) in the current scene's
   * coordinates: made the first time, moved inside the next step after (Phase Y). It blocks the
   * player like a wall; aim rays pass it.
   */
  placeAgent(id: string, x: number, z: number, height: number): void {
    const { world, rapier } = this;
    if (!world || !rapier) return;
    let agent = this.agents.get(id);
    if (!agent) {
      const halfHeight = Math.max(height / 2, AGENT_RADIUS + 0.05);
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(x, halfHeight, z),
      );
      world.createCollider(
        rapier.ColliderDesc.capsule(halfHeight - AGENT_RADIUS, AGENT_RADIUS).setCollisionGroups(
          AGENT_GROUPS,
        ),
        body,
      );
      agent = { body, halfHeight, x, z, applied: true };
      this.agents.set(id, agent);
      return;
    }
    if (agent.x === x && agent.z === z) return;
    agent.x = x;
    agent.z = z;
    agent.applied = false;
  }

  /** Takes person `id`'s capsule away (they left the scene); nothing if there is none. */
  removeAgent(id: string): void {
    const agent = this.agents.get(id);
    if (!agent) return;
    this.agents.delete(id);
    this.world?.removeRigidBody(agent.body);
  }

  private moveAgents(): void {
    for (const agent of this.agents.values()) {
      if (agent.applied) continue;
      agent.applied = true;
      this.leafAt.x = agent.x;
      this.leafAt.y = agent.halfHeight;
      this.leafAt.z = agent.z;
      agent.body.setNextKinematicTranslation(this.leafAt);
    }
  }

  /** Puts each of an item's hinged leaf bodies where its swing has turned it (next step, or now). */
  private turnLeaves(swing: Swing, next: boolean): void {
    const { entity } = swing;
    const hinged = entity.item.hinged;
    if (!hinged) return;
    const q = entity.pose.rotation;
    const yaw = 2 * Math.atan2(q[1], q[3]); // a placement turns about +y only
    const angle = swingAngle(swing.f, (hinged.angleDeg * Math.PI) / 180);
    for (let i = 0; i < hinged.leaves.length; i++) {
      const leaf = hinged.leaves[i];
      const body = swing.bodies[i];
      if (!leaf || !body) continue;
      const r = leafPose(entity.pose.position, yaw, leaf, leaf.opens * angle, this.leafCentre);
      this.leafAt.x = this.leafCentre[0];
      this.leafAt.y = this.leafCentre[1];
      this.leafAt.z = this.leafCentre[2];
      this.leafTurn.y = Math.sin(r / 2);
      this.leafTurn.w = Math.cos(r / 2);
      if (next) {
        body.setNextKinematicTranslation(this.leafAt);
        body.setNextKinematicRotation(this.leafTurn);
      } else {
        body.setTranslation(this.leafAt, true);
        body.setRotation(this.leafTurn, true);
      }
    }
  }

  // ---- Climb clearance queries (ClimbSpaceProbe) --------------------------------------------

  /**
   * Checks headroom, standing capsule clearance, footprint clutter on the bench top, and rise
   * clearance above `from` for climbing onto `benchId` at `to`.
   */
  checkClimbSpace(
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    benchId: string,
    topY: number,
  ): ClimbClearance {
    const { world, rapier, player } = this;
    if (!world || !rapier || !player) return 'cluttered';
    const height = this.deps.state.player.height;
    const room = this.deps.world.roomAt(to[0], to[2]);
    if (room && topY + height + CLIMB_HEADROOM_MARGIN > room.bounds.max[1]) return 'ceiling';

    const radius = Math.max(0.1, this.deps.config.player.radius - 0.02);
    const totalH = height + CLIMB_HEADROOM_MARGIN;
    const segHalfH = Math.max(0.05, totalH / 2 - radius);
    const cap = (this.climbCapsule ??= new rapier.Capsule(segHalfH, radius));
    cap.halfHeight = segHalfH;
    cap.radius = radius;

    const foot = (this.climbFootprint ??= new rapier.Cylinder(0.21, 0.2));
    foot.halfHeight = 0.21;
    foot.radius = 0.2;

    const benchBody = this.bodies.get(benchId)?.body;
    const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
    this.queryTurn.x = 0;
    this.queryTurn.y = 0;
    this.queryTurn.z = 0;
    this.queryTurn.w = 1;

    // 1. Footprint clutter right on the tabletop (catches small flasks, lamps, boxes on the bench).
    this.queryAt.x = to[0];
    this.queryAt.y = topY + 0.015 + foot.halfHeight;
    this.queryAt.z = to[2];
    if (
      world.intersectionWithShape(
        this.queryAt,
        this.queryTurn,
        foot,
        flags,
        PLAYER_GROUPS,
        player.collider,
        benchBody,
      ) !== null
    ) {
      return 'cluttered';
    }

    // 2. Full standing capsule on top of the bench (catches ceiling, overhanging shelves, tall clutter).
    this.queryAt.x = to[0];
    this.queryAt.y = topY + 0.04 + totalH / 2;
    this.queryAt.z = to[2];
    const hitStand = world.intersectionWithShape(
      this.queryAt,
      this.queryTurn,
      cap,
      flags,
      PLAYER_GROUPS,
      player.collider,
      benchBody,
    );
    if (hitStand !== null) {
      const hitId = this.entityOf(hitStand);
      if (hitId === null) return 'ceiling'; // room slab (ceiling or wall)
      const hitEntity = this.deps.world.entity(hitId);
      const hitBottom = hitEntity
        ? hitEntity.pose.position[1] - hitEntity.item.visual.size[1] / 2
        : 0;
      return hitBottom > topY + 0.45 ? 'ceiling' : 'cluttered';
    }

    // 3. Vertical rise clearance above `from` so the player does not clip an overhang while rising.
    this.queryAt.x = from[0];
    this.queryAt.y = topY + 0.04 + totalH / 2;
    this.queryAt.z = from[2];
    const hitRise = world.intersectionWithShape(
      this.queryAt,
      this.queryTurn,
      cap,
      flags,
      PLAYER_GROUPS,
      player.collider,
      benchBody,
    );
    if (hitRise !== null) {
      const hitId = this.entityOf(hitRise);
      if (hitId === null) return 'ceiling';
      const hitEntity = this.deps.world.entity(hitId);
      const hitBottom = hitEntity
        ? hitEntity.pose.position[1] - hitEntity.item.visual.size[1] / 2
        : 0;
      return hitBottom > topY + 0.45 ? 'ceiling' : 'cluttered';
    }

    return 'ok';
  }

  /**
   * Probes the floor directly beneath `(x, z)` when climbing down off `benchId`; returns floor Y
   * if within `[CLIMB_MIN_HEIGHT, CLIMB_MAX_HEIGHT]` below `from[1]` and standing space is clear.
   */
  checkDropFloor(from: Readonly<Vec3>, x: number, z: number, benchId: string): number | null {
    const { world, rapier, player } = this;
    if (!world || !rapier || !player) return null;
    const benchBody = this.bodies.get(benchId)?.body;
    const ray = (this.ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin.x = x;
    ray.origin.y = from[1] + 0.05;
    ray.origin.z = z;
    ray.dir.x = 0;
    ray.dir.y = -1;
    ray.dir.z = 0;
    const hit = world.castRay(
      ray,
      CLIMB_MAX_HEIGHT + 0.1,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      PLAYER_GROUPS,
      player.collider,
      benchBody,
    );
    if (!hit) return null;
    const floorY = from[1] + 0.05 - hit.timeOfImpact;
    const drop = from[1] - floorY;
    if (drop < CLIMB_MIN_HEIGHT || drop > CLIMB_MAX_HEIGHT) return null;

    const radius = Math.max(0.1, this.deps.config.player.radius - 0.02);
    const totalH = this.deps.state.player.height;
    const segHalfH = Math.max(0.05, totalH / 2 - radius);
    const cap = (this.climbCapsule ??= new rapier.Capsule(segHalfH, radius));
    cap.halfHeight = segHalfH;
    cap.radius = radius;
    this.queryAt.x = x;
    this.queryAt.y = floorY + 0.04 + totalH / 2;
    this.queryAt.z = z;
    this.queryTurn.x = 0;
    this.queryTurn.y = 0;
    this.queryTurn.z = 0;
    this.queryTurn.w = 1;
    if (
      world.intersectionWithShape(
        this.queryAt,
        this.queryTurn,
        cap,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        PLAYER_GROUPS,
        player.collider,
        benchBody,
      ) !== null
    ) {
      return null;
    }
    return floorY;
  }

  // ---- Ray queries (LineOfSight) ------------------------------------------------------------

  /** First solid collider along the ray, ignoring the player capsule and the held object. */
  castRay(origin: Readonly<Vec3>, dir: Readonly<Vec3>, maxDistance: number): RayHit | null {
    const { world, rapier } = this;
    if (!world || !rapier) return null;
    const ray = (this.ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }));
    ray.origin.x = origin[0];
    ray.origin.y = origin[1];
    ray.origin.z = origin[2];
    ray.dir.x = dir[0];
    ray.dir.y = dir[1];
    ray.dir.z = dir[2];
    const hit = world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      RAY_GROUPS,
      this.player?.collider,
      this.held?.body,
    );
    if (!hit) return null;
    const out = this.rayHit;
    out.distance = hit.timeOfImpact;
    out.entityId = this.entityOf(hit.collider);
    out.normal[0] = hit.normal.x;
    out.normal[1] = hit.normal.y;
    out.normal[2] = hit.normal.z;
    return out;
  }

  dynamicBodyIds(): string[] {
    return [...this.dynamics].map((b) => b.entity.id);
  }

  private buildScene(): void {
    const world = this.world;
    if (!world) return;
    this.clearScene();
    for (const room of this.deps.world.activeRooms) {
      this.roomBodies.set(room.id, this.createRoom(room));
    }
    this.createPlayer();
    this.registerColliders(world);
    this.accumulator = 0;
  }

  /**
   * A neighbour scene came beside the current one: its rooms' bodies (its entities came through
   * EntitySpawned). The player, the time not yet stepped and grounding go on as they were.
   */
  private attachRooms(sceneId: string): void {
    const world = this.world;
    if (!world) return;
    for (const room of this.deps.world.roomsOf(sceneId)) {
      if (!this.roomBodies.has(room.id)) this.roomBodies.set(room.id, this.createRoom(room));
    }
    this.registerColliders(world);
    // Its floors and furniture are all there now: its free bodies fall no further than them.
    for (const room of this.deps.world.roomsOf(sceneId)) {
      for (const entry of this.waiting.get(room.id) ?? []) {
        if (this.bodies.get(entry.entity.id) !== entry) continue; // despawned meanwhile
        entry.body.setEnabled(true);
        entry.body.wakeUp();
      }
      this.waiting.delete(room.id);
    }
  }

  /** A neighbour scene went: its rooms' bodies (its entities went through EntityDespawned). */
  private detachRooms(sceneId: string): void {
    const world = this.world;
    if (!world) return;
    for (const room of this.deps.world.roomsOf(sceneId)) {
      const body = this.roomBodies.get(room.id);
      if (!body) continue;
      world.removeRigidBody(body);
      this.roomBodies.delete(room.id);
    }
  }

  /**
   * New colliders are only seen by scene queries (the character controller) after a step; a
   * zero-length step registers them without advancing the simulation.
   */
  private registerColliders(world: RapierWorld): void {
    world.timestep = 0;
    world.step();
    this.worldSteps++;
    world.timestep = this.deps.config.physics.fixedStep;
  }

  private clearScene(): void {
    const world = this.world;
    if (!world) return;
    for (const body of this.roomBodies.values()) world.removeRigidBody(body);
    this.roomBodies.clear();
    this.waiting.clear();
    if (this.player) world.removeRigidBody(this.player.body);
    this.player = null;
    for (const agent of this.agents.values()) world.removeRigidBody(agent.body);
    this.agents.clear();
  }

  /** Floor, ceiling and walls just outside the room bounds, openings left out (`roomSlabs`). */
  private createRoom(room: RoomDefinition): RigidBody {
    const { rapier, world } = this.required();
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
    for (const { center, halfExtents: h } of roomSlabs(room)) {
      world.createCollider(rapier.ColliderDesc.cuboid(...h).setTranslation(...center), body);
    }
    return body;
  }

  private createPlayer(): void {
    const { rapier, world } = this.required();
    const { state, config } = this.deps;
    const radius = config.player.radius;
    const halfHeight = Math.max(state.player.height / 2, radius + 0.05);
    const [x, y, z] = state.player.position;
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + halfHeight + SKIN, z),
    );
    const collider = world.createCollider(
      rapier.ColliderDesc.capsule(halfHeight - radius, radius).setCollisionGroups(PLAYER_GROUPS),
      body,
    );
    this.player = { body, collider, halfHeight };
    this.resting = false; // a new scene: stood at its spawn, never back to a seat's old spot
    state.player.climb = null;
    if (this.controller && !this.snapEnabled) {
      this.controller.enableSnapToGround(SNAP_DISTANCE);
      this.snapEnabled = true;
    }
    this.verticalSpeed = 0;
    this.grounded = false;
    this.strideSpeed = 0;
    this.underfoot.clear();
    this.synced[0] = x;
    this.synced[1] = y;
    this.synced[2] = z;
    this.snapPlayer();
  }

  private addEntity(entity: WorldEntity): void {
    const { rapier, world } = this;
    const physical = entity.item.physical;
    if (!rapier || !world || physical.body === 'none') return;
    if (this.bodies.has(entity.id)) {
      this.deps.log.warn(`Physics body for "${entity.id}" already exists`);
      return;
    }
    const dynamic = physical.body === 'dynamic';
    // A walk-through door's leaf, or a sliding door's between two rooms: the same slide.
    const door =
      physical.body === 'kinematic' ? (entity.item.door ?? entity.item.slider) : undefined;
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    const { RigidBodyDesc } = rapier;
    const desc = (
      dynamic
        ? RigidBodyDesc.dynamic()
        : door
          ? RigidBodyDesc.kinematicPositionBased()
          : RigidBodyDesc.fixed()
    )
      .setTranslation(x, y, z)
      .setRotation({ x: qx, y: qy, z: qz, w: qw });
    if (dynamic) {
      desc
        .setLinearDamping(physical.linearDamping)
        .setAngularDamping(physical.angularDamping)
        .setCcdEnabled(physical.ccd);
    }
    const body = world.createRigidBody(desc);
    // A free body's every changing call from now on is marked (reads at rest are reused). Others
    // are never in `dynamics`, never read there.
    const rest = dynamic ? watchBody(body) : unwatched();
    const { hinged } = entity.item;
    const specs = this.buildColliderSpecs(rapier, entity.item);
    let totalVolume = 0;
    for (const s of specs) totalVolume += s.volume;
    const own: OwnCollider[] = [];
    for (const spec of specs) {
      const share = totalVolume > 0 ? spec.volume / totalVolume : 1 / specs.length;
      const collider = world.createCollider(
        spec.desc
          .setTranslation(spec.pos[0], spec.pos[1], spec.pos[2])
          .setRotation({ x: spec.rot[0], y: spec.rot[1], z: spec.rot[2], w: spec.rot[3] })
          .setFriction(physical.friction)
          .setRestitution(physical.restitution)
          // Mass is authoritative; Rapier derives density and inertia from it and the shape.
          .setMass(physical.massKg * share),
        body,
      );
      own.push({ collider, pos: spec.pos, rot: spec.rot });
    }
    const { tilting } = entity.item;
    if (tilting) {
      // Massless solid parts of the same body: the turning board, and the stand's rod that stays.
      const solid = (box: { center: Vec3; size: Vec3; piece?: string | undefined }) => {
        const collider = world.createCollider(
          rapier.ColliderDesc.cuboid(box.size[0] / 2, box.size[1] / 2, box.size[2] / 2)
            .setTranslation(box.center[0], box.center[1], box.center[2])
            .setDensity(0)
            .setFriction(physical.friction)
            .setRestitution(physical.restitution),
          body,
        );
        // A piece's box is solid once the piece is fitted (turnTilts).
        if (box.piece !== undefined) collider.setEnabled(false);
        return collider;
      };
      for (const box of tilting.still ?? []) solid(box);
      this.tilts.set(entity.id, {
        entityId: entity.id,
        item: entity.item,
        colliders: tilting.boxes.map(solid),
        angle: NaN,
        applied: new Float64Array(tilting.boxes.length * 4).fill(NaN),
      });
    }
    const entry: EntityBody = {
      body,
      entity,
      dynamic,
      oriented: dynamic && physical.handling !== 'free',
      own,
      previousPosition: [x, y, z],
      previousRotation: [qx, qy, qz, qw],
      previousVelocity: [0, 0, 0],
      quietUntil: 0,
      rest,
    };
    // Placements are turned about +y only: an upright item spawns upright, and is kept so. One
    // saved tipped (let go mid-pour, saved before it stood up) stands up as a let-go one does.
    if (dynamic && standsUpright(entity.item)) {
      if (tiltOf(entity.pose.rotation) < UPRIGHT_TILT)
        body.setEnabledRotations(false, true, false, false);
      else this.uprighting.set(entry, 0);
    }
    this.bodies.set(entity.id, entry);
    this.entityByBody.set(body.handle, entity.id);
    if (hinged) this.addSwing(entity);
    if (dynamic) this.dynamics.add(entry);
    if (dynamic && isRoller(entity.item)) this.rollers.add(entry);
    // A neighbour scene comes in a few placements a frame and its rooms' floors only at
    // SceneAttached: until then a free body would fall through them (the Physics Lab's lamp, beside
    // the hub, fell for ever). It waits, disabled, where it was placed. (Not one carried out of a
    // scene since released: its room is no longer in the world, and it is where the player is.)
    const room = entity.roomId;
    if (
      dynamic &&
      this.player !== null &&
      !this.roomBodies.has(room) &&
      this.deps.world.hasRoom(room)
    ) {
      body.setEnabled(false);
      const waiting = this.waiting.get(entity.roomId) ?? [];
      waiting.push(entry);
      this.waiting.set(entity.roomId, waiting);
    }
    // A leaf spawns closed (doors open only between scenes already resident) and slides along its
    // own +x; its entity pose stays where it stands closed.
    if (door) {
      const slide = rotate(entity.pose.rotation, [door.travel, 0, 0], [0, 0, 0]);
      this.leaves.set(entity.id, { body, closed: entity.pose.position, slide, f: 0, applied: 0 });
    }
  }

  /**
   * A kinematic body per hinged leaf, standing where the item's `open` state puts it (a save:
   * the hinge system starts there too), named by the item's id for rays.
   */
  private addSwing(entity: WorldEntity): void {
    const { rapier, world } = this;
    const hinged = entity.item.hinged;
    if (!rapier || !world || !hinged) return;
    const bodies = hinged.leaves.map(({ size }) => {
      const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
      world.createCollider(
        rapier.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setFriction(
          entity.item.physical.friction,
        ),
        body,
      );
      this.entityByBody.set(body.handle, entity.id);
      return body;
    });
    const f = this.deps.entityStates.get(entity.id, 'open') === true ? 1 : 0;
    const swing: Swing = { entity, bodies, f, applied: f };
    this.swings.set(entity.id, swing);
    this.turnLeaves(swing, false);
  }

  private removeEntity(entityId: string): void {
    this.detachMountCollider(entityId);
    for (const [pieceId, mounted] of [...this.mountedColliders]) {
      if (mounted.holderId !== entityId) continue;
      this.mountedColliders.delete(pieceId);
      for (const col of mounted.colliders) this.entityByCollider.delete(col.handle);
    }
    const swing = this.swings.get(entityId);
    if (swing) {
      for (const body of swing.bodies) {
        this.entityByBody.delete(body.handle);
        this.world?.removeRigidBody(body);
      }
      this.swings.delete(entityId);
    }
    this.tilts.delete(entityId);
    const entry = this.bodies.get(entityId);
    if (!entry) return;
    if (this.held === entry) this.held = null;
    if (this.plan?.entry === entry) this.plan = null;
    this.settling.delete(entry);
    this.uprighting.delete(entry);
    this.driven.delete(entry);
    this.watched.delete(entry);
    const leaf = this.leaves.get(entityId);
    if (leaf) this.opening.delete(leaf);
    this.leaves.delete(entityId);
    this.entityByBody.delete(entry.body.handle);
    this.world?.removeRigidBody(entry.body); // also removes its colliders
    this.bodies.delete(entityId);
    this.dynamics.delete(entry);
    this.rollers.delete(entry);
    this.underfoot.delete(entry);
  }

  /** All collider specs of an item's own body (carcass, compound colliders, or visual primitive). */
  private buildColliderSpecs(rapier: Rapier, item: ItemDefinition): ColliderSpec[] {
    if (item.hinged) {
      return item.hinged.carcass.map(({ center, size }) => ({
        desc: rapier.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2),
        pos: [center[0], center[1], center[2]],
        rot: [...IDENTITY_QUAT],
        volume: size[0] * size[1] * size[2],
      }));
    }
    if (!item.colliders) {
      const [w, h, d] = item.visual.size;
      const volume =
        item.visual.shape === 'sphere'
          ? (Math.PI / 6) * w * w * w
          : item.visual.shape === 'cylinder'
            ? (Math.PI / 4) * w * w * h
            : w * h * d;
      return [
        { desc: this.shapeOf(rapier, item), pos: [0, 0, 0], rot: [...IDENTITY_QUAT], volume },
      ];
    }
    const specs: ColliderSpec[] = [];
    for (const c of item.colliders) {
      const [w, h, d] = c.size;
      const baseRot: Quat = c.rotationDeg ? eulerDegToQuat(c.rotationDeg) : [...IDENTITY_QUAT];
      if (c.shape === 'hollow') {
        const rBot = w / 2;
        const rTop = (c.topDiameter ?? w) / 2;
        const wall = Math.min(c.wall ?? DEFAULT_HOLLOW_WALL, Math.min(rBot, rTop) * 0.45);
        const bottom = c.bottom ?? DEFAULT_HOLLOW_BOTTOM;
        const segments = c.segments ?? DEFAULT_HOLLOW_SEGMENTS;
        if (bottom > 0) {
          const local: Vec3 = [0, -h / 2 + bottom / 2, 0];
          const off = rotate(baseRot, local, [0, 0, 0]);
          specs.push({
            desc: rapier.ColliderDesc.cylinder(bottom / 2, rBot),
            pos: [c.center[0] + off[0], c.center[1] + off[1], c.center[2] + off[2]],
            rot: [...baseRot],
            volume: Math.PI * rBot * rBot * bottom,
          });
        }
        const wallH = Math.max(h - bottom, 0.001);
        const yMid = -h / 2 + bottom + wallH / 2;
        const dr = rBot - rTop;
        const slantH = Math.hypot(dr, wallH);
        const tilt = Math.atan2(dr, wallH);
        const rAvg = (rBot + rTop) / 2;
        const rMid = Math.max(rAvg - wall / 2, wall / 2);
        const segW = 2 * Math.max(rBot, rTop) * Math.tan(Math.PI / segments);
        const st = Math.sin(tilt / 2);
        const ct = Math.cos(tilt / 2);
        const tiltQ: Quat = [0, 0, st, ct];
        for (let k = 0; k < segments; k++) {
          const a = (2 * Math.PI * k) / segments;
          const local: Vec3 = [rMid * Math.cos(a), yMid, rMid * Math.sin(a)];
          const off = rotate(baseRot, local, [0, 0, 0]);
          const yawQ: Quat = [0, Math.sin(-a / 2), 0, Math.cos(-a / 2)];
          const segRot = mulQuat(baseRot, mulQuat(yawQ, tiltQ, [0, 0, 0, 1]), [0, 0, 0, 1]);
          specs.push({
            desc: rapier.ColliderDesc.cuboid(wall / 2, slantH / 2, segW / 2),
            pos: [c.center[0] + off[0], c.center[1] + off[1], c.center[2] + off[2]],
            rot: segRot,
            volume: wall * slantH * segW,
          });
        }
      } else if (c.shape === 'cylinder') {
        specs.push({
          desc: rapier.ColliderDesc.cylinder(h / 2, w / 2),
          pos: [c.center[0], c.center[1], c.center[2]],
          rot: baseRot,
          volume: (Math.PI / 4) * w * w * h,
        });
      } else {
        specs.push({
          desc: rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2),
          pos: [c.center[0], c.center[1], c.center[2]],
          rot: baseRot,
          volume: w * h * d,
        });
      }
    }
    return specs;
  }

  /** Collider matching the item's visual primitive, centred on the entity pose. */
  private shapeOf(rapier: Rapier, item: ItemDefinition): ColliderDesc {
    const [w, h, d] = item.visual.size;
    switch (item.visual.shape) {
      case 'sphere':
        return rapier.ColliderDesc.ball(w / 2);
      case 'cylinder':
        return rapier.ColliderDesc.cylinder(h / 2, w / 2);
      case 'box':
        return rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
    }
  }

  /** Something other than physics moved the player (spawn, save restore, tool): follow it. */
  private applyTeleport(): void {
    const { player, world } = this;
    const position = this.deps.state.player.position;
    if (!player || !world) return;
    if (
      position[0] === this.synced[0] &&
      position[1] === this.synced[1] &&
      position[2] === this.synced[2]
    ) {
      return;
    }
    this.next.x = position[0];
    this.next.y = position[1] + player.halfHeight + SKIN;
    this.next.z = position[2];
    player.body.setTranslation(this.next, true);
    player.body.setNextKinematicTranslation(this.next);
    world.propagateModifiedBodyPositionsToColliders();
    this.verticalSpeed = 0;
    this.grounded = false;
    this.synced[0] = position[0];
    this.synced[1] = position[1];
    this.synced[2] = position[2];
    this.snapPlayer(); // a teleport is drawn at once, never slid to
  }

  /**
   * Seats (RestSystem decides, gameplay never moves the capsule): sitting or lying down, the
   * capsule is put at the seat (its feet at the floor they stood on, under the seat: the view and
   * the body are drawn from `rest`), and held there; getting up, it is put back where they stood
   * (`rest.from`, where it was free). Teleports, drawn at once; the furniture is not an obstacle
   * meanwhile (the controller does not move it).
   */
  private followRest(): void {
    const rest = this.deps.state.player.rest;
    if (rest && !this.resting) {
      this.resting = true;
      this.restFrom[0] = rest.from[0];
      this.restFrom[1] = rest.from[1];
      this.restFrom[2] = rest.from[2];
      this.placePlayer(rest.at[0], rest.from[1], rest.at[2]);
    } else if (!rest && this.resting) {
      this.resting = false;
      this.placePlayer(this.restFrom[0], this.restFrom[1], this.restFrom[2]);
    }
  }

  /** Puts the capsule's feet at (x, y, z) at once, and the player's position with it. */
  private placePlayer(x: number, y: number, z: number): void {
    const position = this.deps.state.player.position;
    position[0] = x;
    position[1] = y;
    position[2] = z;
    this.synced[0] = NaN; // read as a teleport: applyTeleport moves the capsule there
    this.applyTeleport();
  }

  private moveCharacter(h: number): void {
    const { player, controller, rapier } = this;
    if (!player || !controller || !rapier) return;
    if (this.resting) {
      // Held at the seat: no walking, no gravity, nothing pushed out of the furniture.
      this.deps.state.player.jump = false;
      this.verticalSpeed = 0;
      this.grounded = true;
      this.strideSpeed = 0;
      player.body.setNextKinematicTranslation(player.body.translation(this.t));
      return;
    }
    const state = this.deps.state.player;
    const climb = state.climb;
    if (climb) this.strideSpeed = 0;
    if (climb) {
      // Cancel-safe if the bench was removed while climbing.
      if (!this.deps.world.entity(climb.entityId)) {
        state.climb = null;
        if (!this.snapEnabled) {
          controller.enableSnapToGround(SNAP_DISTANCE);
          this.snapEnabled = true;
        }
      } else {
        state.jump = false;
        this.verticalSpeed = 0;
        if (this.snapEnabled) {
          controller.disableSnapToGround();
          this.snapEnabled = false;
        }
        climb.t = Math.min(1, climb.t + h / climb.duration);
        sampleClimbFeet(climb, this.climbFeet);
        const t = player.body.translation(this.t);
        const curY = t.y - player.halfHeight - SKIN;
        this.desired.x = this.climbFeet[0] - t.x;
        this.desired.y = this.climbFeet[1] - curY;
        this.desired.z = this.climbFeet[2] - t.z;
        controller.computeColliderMovement(
          player.collider,
          this.desired,
          rapier.QueryFilterFlags.EXCLUDE_SENSORS,
          PLAYER_GROUPS,
        );
        controller.computedMovement(this.movement);
        this.next.x = t.x + this.movement.x;
        this.next.y = t.y + this.movement.y;
        this.next.z = t.z + this.movement.z;
        player.body.setNextKinematicTranslation(this.next);
        if (climb.t >= 1) {
          controller.enableSnapToGround(SNAP_DISTANCE);
          this.snapEnabled = true;
          this.grounded = true;
          this.verticalSpeed = 0;
          state.climb = null;
        } else {
          this.grounded = false;
        }
        return;
      }
    }
    if (!this.snapEnabled) {
      controller.enableSnapToGround(SNAP_DISTANCE);
      this.snapEnabled = true;
    }
    const intent = state.moveIntent;
    // A jump (asked for since the last step) leaves the ground at the jump speed; asked for in
    // the air, it is dropped.
    if (state.jump) {
      state.jump = false;
      if (this.grounded) {
        this.grounded = false;
        // The mid-step speed (gravity's half step added back): each step's rise is then exact,
        // y = v t − g t²/2 at every step, so the top is v²/2g, not v²/2g + v h/2.
        this.verticalSpeed =
          this.deps.config.player.jumpSpeed + (this.deps.config.physics.gravity * h) / 2;
      }
    }
    // Gravity only while airborne: pushing into the floor every step made the controller lose
    // 1–6 % of horizontal speed in measurements; snap-to-ground keeps the capsule down instead.
    this.verticalSpeed = this.grounded
      ? 0
      : Math.max(this.verticalSpeed - this.deps.config.physics.gravity * h, -MAX_FALL_SPEED);
    this.desired.x = intent[0] * h;
    this.desired.y = this.verticalSpeed * h;
    this.desired.z = intent[2] * h;
    this.pushRollers(intent);
    controller.computeColliderMovement(
      player.collider,
      this.desired,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      PLAYER_GROUPS, // the held object is not an obstacle for its carrier
    );
    controller.computedMovement(this.movement);
    this.detectStop(h, controller);
    const standing = this.grounded;
    // Still rising from a jump: not on the ground, though it is still within the controller's
    // reach of it (else the next step would take the rise away and snap the capsule back down).
    this.grounded = this.verticalSpeed > 0 ? false : controller.computedGrounded();
    // Rising into a ceiling (or a shelf): the rise ends there, the fall begins.
    if (this.desired.y > 0 && this.movement.y < this.desired.y * 0.5) this.verticalSpeed = 0;
    const leaf = this.opening.size > 0 ? this.leafMet(controller) : null;
    if (standing && this.grounded) this.freeStep(player, controller, rapier);
    const t = player.body.translation(this.t);
    if (leaf) this.besideLeaf(leaf, t, player, controller, rapier);
    this.next.x = t.x + this.movement.x;
    this.next.y = t.y + this.movement.y;
    this.next.z = t.z + this.movement.z;
    player.body.setNextKinematicTranslation(this.next);
  }

  /** The leaf still to open that the controller's last move touched, or null. */
  private leafMet(controller: KinematicCharacterController): Leaf | null {
    for (let i = 0; i < controller.numComputedCollisions(); i++) {
      const body = controller.computedCollision(i)?.collider?.parent()?.handle;
      for (const leaf of this.opening) if (leaf.body.handle === body) return leaf;
    }
    return null;
  }

  /**
   * A player walking against a door that is about to open waits before it: not taken along the leaf
   * away from the doorway's middle, and past it, by the little their view is off that middle. The
   * rest of the step alone can lead into the edge of a leaf half open (up to 0.22 m, 2026-12-30): not
   * into free room, it is asked of the controller, which leads round that edge.
   */
  private besideLeaf(
    { slide, closed }: Leaf,
    at: Readonly<{ x: number; z: number }>,
    player: PlayerBody,
    controller: KinematicCharacterController,
    rapier: Rapier,
  ): void {
    const { movement, desired } = this;
    const along = movement.x * slide[0] + movement.z * slide[2];
    const from = (at.x - closed[0]) * slide[0] + (at.z - closed[2]) * slide[2];
    if (along * from <= 0) return;
    const k = along / (slide[0] ** 2 + slide[2] ** 2);
    movement.x -= k * slide[0];
    movement.z -= k * slide[2];
    if (this.isFree(player, rapier, movement.x, movement.z)) return;
    desired.x = movement.x;
    desired.y = FREE_BY;
    desired.z = movement.z;
    controller.computeColliderMovement(
      player.collider,
      desired,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      PLAYER_GROUPS,
    );
    const round = controller.computedMovement(this.freed);
    movement.x = round.x;
    movement.z = round.z;
  }

  /**
   * A walking step that gained nothing, asked for once more just off the floor and off the first
   * thing touched. Standing on the floor, the controller may take what the capsule touches for an
   * obstacle even to a step leading away from it, or stay at a corner it should slide around: the
   * player could not step back from the wardrobe, nor pass a door's edge (2026-12-29). The answer
   * is taken only if it does gain more, the little off taken back: against a wall the player stands
   * still. Counted in, that little hid at a walk the way around a door's edge; left in, the player
   * shook by it along a wall (2026-12-30). It is taken back only into free room: at the edge of a
   * thin thing on a wall (a wall screen) it led into it, a little more with every frame.
   */
  private freeStep(
    player: PlayerBody,
    controller: KinematicCharacterController,
    rapier: Rapier,
  ): void {
    const { x, z } = this.desired;
    const enough = NO_GAIN * (x * x + z * z);
    const gained = this.movement.x * x + this.movement.z * z;
    if (enough === 0 || gained >= enough) return;
    this.desired.y = FREE_BY;
    let nx = 0;
    let nz = 0;
    for (let i = 0; i < controller.numComputedCollisions(); i++) {
      const n = controller.computedCollision(i)?.normal1;
      const across = n ? Math.hypot(n.x, n.z) : 0;
      if (!n || across < 0.5) continue; // the floor
      nx = n.x / across;
      nz = n.z / across;
      // Along it, not into it, and a little off.
      const off = FREE_BY - Math.min(0, x * nx + z * nz);
      this.desired.x += nx * off;
      this.desired.z += nz * off;
      break;
    }
    controller.computeColliderMovement(
      player.collider,
      this.desired,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      PLAYER_GROUPS,
    );
    const free = controller.computedMovement(this.freed);
    const back = Math.min(FREE_BY, Math.max(0, free.x * nx + free.z * nz)); // as far as it went off
    const freeX = free.x - back * nx;
    const freeZ = free.z - back * nz;
    if (freeX * x + freeZ * z <= gained) return;
    const kept = back > 0 && !this.isFree(player, rapier, freeX, freeZ);
    this.movement.x = kept ? free.x : freeX;
    this.movement.z = kept ? free.z : freeZ;
  }

  /** Whether the player's capsule, clear of the floor, touches nothing this far from where it is. */
  private isFree(player: PlayerBody, rapier: Rapier, dx: number, dz: number): boolean {
    const cap = (this.stepCapsule ??= new rapier.Capsule(player.halfHeight, 1));
    cap.halfHeight = player.collider.halfHeight();
    cap.radius = player.collider.radius() + 0.004; // less than FREE_BY and the controller's skin
    const at = player.body.translation(this.queryAt);
    at.x += dx;
    at.y += 0.03;
    at.z += dz;
    this.queryTurn.x = 0;
    this.queryTurn.y = 0;
    this.queryTurn.z = 0;
    this.queryTurn.w = 1;
    const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
    return !this.world?.intersectionWithShape(
      at,
      this.queryTurn,
      cap,
      flags,
      PLAYER_GROUPS,
      player.collider,
    );
  }

  /**
   * Small round objects under the moving foot (`underFoot`) are pushed away by an impulse along
   * the way from the capsule to them — at the foot's speed walking, kicked harder running
   * (`kickSpeed`) — only up to that speed (an object already going away faster is left alone). The
   * first step a foot pushes one is a `PlayerSteppedOn` (the player system decides on a slip).
   */
  private pushRollers(intent: Readonly<Vec3>): void {
    const player = this.player;
    if (!player || this.rollers.size === 0) return;
    const { radius, walkSpeed } = this.deps.config.player;
    const speed = Math.hypot(intent[0], intent[2]);
    const t = player.body.translation(this.t);
    const feet = this.feetAt;
    feet[0] = t.x;
    feet[1] = t.y - player.halfHeight - SKIN;
    feet[2] = t.z;
    const height = 2 * player.halfHeight;
    const sprint = isSprintSpeed(speed, walkSpeed);
    // Only a run kicks: walking, the capsule's own contact moves a roller as it always did. A foot
    // that is off the floor (a jump) kicks nothing and slips on nothing, so a slip is never spent.
    const kicks = sprint && this.grounded;
    for (const entry of this.rollers) {
      const { body } = entry;
      let pushed = false;
      if (
        kicks &&
        entry !== this.held &&
        !this.driven.has(entry) &&
        !this.settling.has(entry) &&
        body.isEnabled()
      ) {
        const c = body.translation(this.t);
        const at = this.rollerAt;
        at[0] = c.x;
        at[1] = c.y;
        at[2] = c.z;
        const [w, hh, d] = entry.entity.item.visual.size;
        if (underFoot(feet, radius, height, at, Math.max(w, hh, d) / 2)) {
          const dx = at[0] - feet[0];
          const dz = at[2] - feet[2];
          const way = Math.hypot(dx, dz);
          const nx = way > 1e-6 ? dx / way : intent[0] / speed;
          const nz = way > 1e-6 ? dz / way : intent[2] / speed;
          const towards = (intent[0] * nx + intent[2] * nz) / speed;
          if (towards > 0.2) {
            pushed = true;
            const v = body.linvel(this.t);
            const j = kickImpulse(
              body.mass(),
              v.x * nx + v.z * nz,
              kickSpeed(speed * towards, sprint),
            );
            if (j > 0) {
              this.kick.x = nx * j;
              this.kick.y = 0;
              this.kick.z = nz * j;
              body.applyImpulse(this.kick, true);
            }
          }
        }
      }
      if (!pushed) {
        this.underfoot.delete(entry);
      } else if (!this.underfoot.has(entry)) {
        this.underfoot.add(entry);
        this.deps.events.publish('PlayerSteppedOn', { entityId: entry.entity.id, speed });
      }
    }
  }

  /**
   * After the controller's move: the first step a run (`isSprintSpeed`, measured on the last free
   * step) is held back by at least half of what it wanted is a `PlayerImpact` — with what it met
   * (the obstacle facing the move most) and its face's normal. Only then are the controller's
   * collisions read. A run started against a bench never moved freely: no impact.
   */
  private detectStop(h: number, controller: KinematicCharacterController): void {
    const wantX = this.desired.x;
    const wantZ = this.desired.z;
    const want = Math.hypot(wantX, wantZ);
    const moved = Math.hypot(this.movement.x, this.movement.z);
    const lost = Math.hypot(wantX - this.movement.x, wantZ - this.movement.z);
    // A free step (nothing much in the way) sets the speed a stop is measured from; a step held
    // back by half or more is a stop, reported once until the player moves freely again.
    if (lost <= FREE_LOSS * want) {
      this.strideSpeed = moved / h;
      this.stopped = false;
      return;
    }
    if (lost < want / 2 || this.stopped) return;
    this.stopped = true;
    const before = this.strideSpeed;
    this.strideSpeed = moved / h;
    if (!isSprintSpeed(before, this.deps.config.player.walkSpeed)) return;
    let best = 0;
    let entityId: string | null = null;
    const normal: Vec3 = [0, 0, 0];
    for (let i = 0; i < controller.numComputedCollisions(); i++) {
      const hit = controller.computedCollision(i);
      if (!hit) continue;
      const n = hit.normal1;
      const across = Math.hypot(n.x, n.z);
      if (across < 0.5) continue; // the floor, or something stood on
      const facing = -(n.x * wantX + n.z * wantZ) / (across * want);
      if (facing <= best) continue;
      best = facing;
      entityId = hit.collider ? this.entityOf(hit.collider) : null;
      normal[0] = n.x / across;
      normal[1] = 0;
      normal[2] = n.z / across;
    }
    if (best <= 0) return;
    this.deps.events.publish('PlayerImpact', { entityId, speed: before, normal });
  }

  /**
   * Velocity drive of the held body towards the hold point (no forces, no teleport). The target
   * is first clamped at the first static surface on the way, found by sweeping the body's own
   * shape: a hold point inside a wall or the bench is never chased, so the body rests against
   * the surface instead of being pressed into it every step. Dynamic objects are not swept;
   * the held body meets those through normal contacts.
   */
  private driveHeld(): void {
    const { held: entry, world, rapier } = this;
    if (!entry || !world || !rapier) return;
    // shortcut: uses the player position written back after the previous frame's steps, so the
    // hold point lags the player by at most one frame.
    const { player } = this.deps.config;
    const spout = entry.entity.item.container?.pour?.spout;
    if (this.heldAt) {
      // Carried along the hands' path (a two-handed action): its centre there.
      for (let i = 0; i < 3; i++) this.holdTarget[i] = this.heldAt[i] ?? 0;
    } else if (this.spoutAt && spout) {
      // The spout at its goal, the body turned as it is now: its centre that far back from it.
      rotate(entry.entity.pose.rotation, spout, this.spoutOffset);
      for (let i = 0; i < 3; i++) {
        this.holdTarget[i] = (this.spoutAt[i] ?? 0) - (this.spoutOffset[i] ?? 0);
      }
      // Not yet tipped, it would stand on what it pours into: its centre stays over the goal by
      // its half width, so it tips above the mouth and only the spout comes down to it.
      const [w, , d] = entry.entity.item.visual.size;
      this.holdTarget[1] = Math.max(this.holdTarget[1], this.spoutAt[1] + Math.max(w, d) / 2);
    } else {
      const clear = heldClearance(player.radius, entry.entity.item);
      holdPointOf(
        entry.entity.item,
        this.deps.state.player,
        player.holdDistance,
        this.holdTarget,
        clear,
      );
    }
    const { body } = entry;
    const t = body.translation(this.t);
    let dx = this.holdTarget[0] - t.x;
    let dy = this.holdTarget[1] - t.y;
    let dz = this.holdTarget[2] - t.z;
    const gap = Math.hypot(dx, dy, dz);
    let blocked = false;
    if (gap > 1e-6) {
      this.sweep.x = dx / gap;
      this.sweep.y = dy / gap;
      this.sweep.z = dz / gap;
      const bodyRot = this.rotationOf(body);
      let bestToi = Infinity;
      for (const part of entry.own) {
        rotate(bodyRot, part.pos, this.compoundOffset);
        this.queryAt.x = t.x + this.compoundOffset[0];
        this.queryAt.y = t.y + this.compoundOffset[1];
        this.queryAt.z = t.z + this.compoundOffset[2];
        mulQuat(bodyRot, part.rot, this.compoundRot);
        this.queryTurn.x = this.compoundRot[0];
        this.queryTurn.y = this.compoundRot[1];
        this.queryTurn.z = this.compoundRot[2];
        this.queryTurn.w = this.compoundRot[3];
        const hit = world.castShape(
          this.queryAt,
          this.queryTurn,
          this.sweep,
          part.collider.shape,
          HOLD_CLEARANCE,
          gap,
          false,
          rapier.QueryFilterFlags.EXCLUDE_DYNAMIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          this.player?.collider, // its carrier is no obstacle (held objects pass the capsule)
          body,
        );
        if (hit && hit.time_of_impact < bestToi) bestToi = hit.time_of_impact;
      }
      if (bestToi < Infinity) {
        blocked = true;
        const k = bestToi / gap;
        dx *= k;
        dy *= k;
        dz *= k;
      }
    }
    // Carried along at the player's own speed, chasing only what is left: a 0.08 s chase alone
    // left it 0.36 m behind a running player (4.5 m/s) — at an arm's reach, in the player's face.
    // and by the hand's swing with the gait (the target moves with it: the object stays in the hand).
    const h = this.deps.config.physics.fixedStep;
    const { yaw, carry } = this.deps.state.player;
    carryVelocity(carry, yaw, this.swayVelocity);
    // (not when held to pour, nor while the sweep stops it at a surface: no pushing into it)
    const swayed = this.spoutAt || blocked ? 0 : 1;
    const path = this.heldAt ? this.heldPathSpeed : null;
    this.chase(
      body,
      dx,
      dy,
      dz,
      path ? path[0] : this.spoutAt ? 0 : this.movement.x / h + this.swayVelocity[0] * swayed,
      path ? path[2] : this.spoutAt ? 0 : this.movement.z / h + this.swayVelocity[2] * swayed,
      path ? path[1] : this.swayVelocity[1] * swayed,
    );
    if (!entry.oriented) {
      // Kept steady while carried, but for a turn of the wheel (Phase N7).
      if (!this.freeTurning) body.setAngvel(this.zero, true);
      else if (this.turnTowards(body, this.freeTarget) < SETTLE_ANGLE) this.freeTurning = false;
      return;
    }
    // shortcut: rotation is not swept (only the hold point is); the turn-rate cap and contacts
    // keep glass out of surfaces — sweep the turn if thin glass is seen passing into the bench.
    holdRotation(this.deps.state.player.yaw, this.holdTilt, this.holdHeading, this.targetRotation);
    this.turnTowards(body, this.targetRotation);
  }

  private writeBack(): void {
    const { state } = this.deps;
    const player = this.player;
    if (player) {
      const t = player.body.translation(this.t);
      const position = state.player.position;
      position[0] = t.x;
      position[1] = t.y - player.halfHeight - SKIN;
      position[2] = t.z;
      this.synced[0] = position[0];
      this.synced[1] = position[1];
      this.synced[2] = position[2];
    }
    state.player.grounded = this.grounded;
    for (const entry of this.dynamics) {
      const { body, entity } = entry;
      if (body.isSleeping() || this.driven.has(entry)) continue;
      const t = body.translation(this.t);
      const q = body.rotation(this.q);
      const { position, rotation } = entity.pose;
      position[0] = t.x;
      position[1] = t.y;
      position[2] = t.z;
      rotation[0] = q.x;
      rotation[1] = q.y;
      rotation[2] = q.z;
      rotation[3] = q.w;
    }
  }

  // A getter, so checks after an await re-read status (dispose() may run meanwhile).
  private get disposed(): boolean {
    return this.status === 'disposed';
  }

  private required(): { rapier: Rapier; world: RapierWorld } {
    if (!this.rapier || !this.world) throw new Error('Physics is not initialized');
    return { rapier: this.rapier, world: this.world };
  }
}
