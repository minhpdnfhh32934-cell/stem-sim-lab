import { Disposables, type EventBus } from '../../core/EventBus';
import type { GameConfig, RunMode } from '../../core/config';
import { ENGLISH, type Texts } from '../../core/i18n';
import { clamp, type Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { World } from '../../world/World';
import type { InputState } from './InputState';
import type { LineOfSight } from '../interaction/hold';
import {
  type BenchApproachPlan,
  CLIMB_DOWN_S,
  CLIMB_DOWN_SLOW_SPEED,
  CLIMB_MIN_HEIGHT,
  CLIMB_UP_S,
  type ClimbSpaceProbe,
  createClimbPose,
  findClimbCandidate,
  findSlowClimbDown,
  isClimbableFurniture,
  planBenchClimbForTarget,
  resolveClimbLanding,
  sampleClimbPose,
} from './climb';
import {
  approachVelocity,
  canSprint,
  carryAccel,
  carrySpeedFactor,
  carryTurnFactor,
  STOOP_REACH,
} from './carry';
import { easeInspect, lookScale } from './inspect';
import { easeLean, HEAD_CLEAR, leanDirection, leanTarget, pourLean } from './lean';
import { COAST_WINDOW_S, coastBlocked, coastSpeed, isSprintSpeed } from './sprintStop';
import {
  BRACE_PROUD,
  bracePalms,
  bracesOn,
  FALL_ROOM,
  startBrace,
  startFall,
  stepStumble,
  stumbleBodyYaw,
  stumbleSlide,
  stumbleViewYaw,
  yawOf,
} from './stumble';

export const MAX_PITCH = 1.45; // rad, just short of straight up/down to avoid gimbal flip
/** Window (s) after Space press during which holding forward next to a bench starts a climb. */
const CLIMB_INTENT_S = 0.28;
/** A bench run into is braced on when its edge is this far (m) past the capsule's side at most. */
const BRACE_REACH = 0.2;
const DOWN: Vec3 = [0, -1, 0];
/** Heights (m over the feet) the floor behind a fall is looked along, and the head's clearance. */
const FALL_PROBE_LOW = 0.3;
const FALL_PROBE_HIGH = 0.8;
const FALL_CLEAR = 0.1;

export interface PlayerSystemDeps {
  state: GameState;
  input: InputState;
  world: World;
  events: EventBus<GameEvents>;
  config: GameConfig;
  /** Whether something is held (the lean keeps it at arm's length, the stoop follows it). */
  holding?: () => boolean;
  /** The held object's mass (kg; 0 with empty hands): from 2 kg it slows and tires the walk. */
  heldMassKg?: () => number;
  /**
   * The action acted out now (Phase H-3): while one plays the player does not move (looking
   * stays free) and leans as it asks (a crouch to the floor).
   */
  action?: () => {
    readonly busy: boolean;
    readonly lean: number;
    readonly glance: number;
    /** The way (m) the player steps before an action's hands reach out, or null. */
    readonly step: Readonly<Vec3> | null;
  };
  /** Where the hand holds a spout out to pour (the pour assist), if it does: the eye follows. */
  pourGoal?: () => Readonly<Vec3> | null;
  /** The clearance probe: the head stops short of walls, shelves and benches. */
  lineOfSight?: LineOfSight;
  /** Space & headroom probe for climbing onto benches and stepping down (PhysicsSystem). */
  climbSpace?: ClimbSpaceProbe;
  /** Localized refusal hints when a climb is blocked (English without it). */
  texts?: Texts;
  /** The player's look sensitivity (× the configured one; the settings'). */
  sensitivity?: () => number;
  /**
   * How the player runs (the settings'): 'auto' runs whenever moving and the run key walks; 'hold'
   * (without it) walks and the run key runs.
   */
  runMode?: () => RunMode;
}

/**
 * First-person look and movement intent. It turns input into yaw/pitch and a desired horizontal
 * velocity (`player.moveIntent`); the physics system moves the collision capsule and writes the
 * resolved position back. Also publishes `PlayerEnteredRoom` when the player's room changes.
 */
export class PlayerSystem implements GameSystem {
  readonly id = 'player';

  /** 0 the base view … 1 the close-inspection view, eased (`inspect.ts`); the renderer draws it. */
  private inspecting = 0;
  private readonly subscriptions = new Disposables();
  private readonly eye: Vec3 = [0, 0, 0];
  private readonly ahead: Vec3 = [0, 0, 0];
  private readonly climbPose = createClimbPose();
  private climbIntentS = 0;
  private climbRefused = false;
  private climbLead: -1 | 1 = 1;
  /** The horizontal velocity last asked for (x, z): a load's acceleration works from it. */
  private readonly velocity: [number, number] = [0, 0];
  private noRunTold = false;
  /**
   * The speed (m/s) and way (unit x, z) the keys last moved the player at; let go at a run, the
   * player brakes along it (`coasting`, `sprintStop.ts`) instead of stopping dead.
   */
  private carried = 0;
  private carriedX = 0;
  private carriedZ = 0;
  private coasting = false;
  /** The coast's blocked-check window: time (s), distance the braking commanded (m), start x, z. */
  private coastS = 0;
  private coastExpect = 0;
  private readonly coastFrom: [number, number] = [0, 0];
  private readonly probeFrom: Vec3 = [0, 0, 0];
  private readonly probeWay: Vec3 = [0, 0, 0];
  private readonly palmL: Vec3 = [0, 0, 0];
  private readonly palmR: Vec3 = [0, 0, 0];

  constructor(private readonly deps: PlayerSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    // Cancel-safe across scene transitions: never keep a climb (or a stumble, a coast) from a
    // previous scene.
    for (const type of ['SceneLoading', 'SceneEntered'] as const) {
      this.subscriptions.add(
        events.subscribe(type, () => {
          this.deps.state.player.climb = null;
          this.deps.state.player.stumble = null;
          this.climbIntentS = 0;
          this.climbRefused = false;
          this.stopCoasting();
          this.impact = null;
          this.stepped = null;
        }),
      );
    }
    this.subscriptions.add(
      // Both come from inside the physics step: only noted here, acted on at the start of the next
      // update (a stumble drops what is held, which must not happen mid-step).
      events.subscribe('PlayerImpact', ({ entityId, speed, normal }) => {
        this.impact = { entityId, speed, normal: [normal[0], normal[1], normal[2]] };
      }),
    );
    this.subscriptions.add(
      events.subscribe('PlayerSteppedOn', ({ entityId, speed }) => {
        this.stepped = { entityId, speed };
      }),
    );
  }

  /** The stumbles physics reported since the last update (a slip wins over a brace). */
  private impact: { entityId: string | null; speed: number; normal: Vec3 } | null = null;
  private stepped: { entityId: string; speed: number } | null = null;

  private actOnReports(): void {
    const impact = this.impact;
    const stepped = this.stepped;
    this.impact = null;
    this.stepped = null;
    if (stepped) this.slipOn(stepped.entityId, stepped.speed);
    if (impact) this.braceOn(impact.entityId, impact.speed, impact.normal);
  }

  /** Whether the player is braced or down now (the hands are taken; no other move). */
  get stumbling(): boolean {
    return (this.deps.state.player.stumble ?? null) !== null;
  }

  /** Whether a stumble may begin now: playing, on the floor, doing nothing else. */
  private mayStumble(): boolean {
    const { state } = this.deps;
    const player = state.player;
    return (
      state.session.phase === 'playing' &&
      !state.session.paused &&
      player.rest === null &&
      player.climb === null &&
      (player.stumble ?? null) === null &&
      !(this.deps.action?.().busy ?? false)
    );
  }

  /**
   * Run into a bench (a `PlayerImpact` at a run): braced on with both hands when its top is at
   * the hands' height (`bracesOn`) and its edge before the player; otherwise stopped as at a walk.
   */
  private braceOn(entityId: string | null, speed: number, normal: Readonly<Vec3>): void {
    const { state, world, config, events } = this.deps;
    if (entityId === null || !this.mayStumble()) return;
    if (!isSprintSpeed(speed, config.player.walkSpeed)) return;
    const entity = world.entity(entityId);
    if (!entity || !isClimbableFurniture(entity)) return;
    const player = state.player;
    const candidate = findClimbCandidate(
      world,
      player.position,
      Math.atan2(normal[0], normal[2]),
      config.player.radius + BRACE_REACH,
    );
    if (candidate?.entity.id !== entityId || !bracesOn(candidate.rise)) return;
    const stumble = startBrace(entityId, speed, candidate.edge, candidate.normal);
    stumble.edge[1] = this.braceSurface(stumble);
    this.begin(stumble);
    events.publish('PlayerStumbled', {
      kind: 'brace',
      entityId,
      speed,
      facing: stumble.facing,
    });
  }

  /**
   * The height (m) the brace's palms land at: the bench top, or what lies on it where they land up
   * to `BRACE_PROUD` over it (the circuit bench's trainer board covers its front: the palms were
   * drawn inside it). Something taller there (a ray starting inside it) is not landed on.
   */
  private braceSurface(stumble: NonNullable<GameState['player']['stumble']>): number {
    const top = stumble.edge[1];
    const sight = this.deps.lineOfSight;
    if (!sight) return top;
    bracePalms(stumble, this.palmL, this.palmR);
    let surface = top;
    for (const palm of [this.palmL, this.palmR]) {
      palm[1] = top + BRACE_PROUD;
      const hit = sight.castRay(palm, DOWN, BRACE_PROUD + 0.02);
      if (hit && hit.distance > 1e-4) surface = Math.max(surface, palm[1] - hit.distance);
    }
    return surface;
  }

  /** A small round object under a running foot (`PlayerSteppedOn`): the foot slips, a fall. */
  private slipOn(entityId: string, speed: number): void {
    const { state, config, events } = this.deps;
    const player = state.player;
    if (!this.mayStumble() || !player.grounded) return;
    if (!isSprintSpeed(speed, config.player.walkSpeed)) return; // walking, it is pushed away
    // The way it ran (this update's intent is not worked out yet: the last one is kept).
    const facing =
      Math.hypot(this.carriedX, this.carriedZ) > 1e-6
        ? yawOf(this.carriedX, this.carriedZ)
        : player.yaw;
    const stumble = startFall(entityId, speed, facing, this.roomBehind(facing));
    this.begin(stumble);
    events.publish('PlayerStumbled', { kind: 'fall', entityId, speed, facing });
  }

  private begin(stumble: NonNullable<GameState['player']['stumble']>): void {
    const player = this.deps.state.player;
    player.stumble = stumble;
    player.jump = false;
    this.climbIntentS = 0;
    this.stopCoasting();
  }

  /** The free floor (m) behind a body facing `facing`, up to FALL_ROOM: where it can fall. */
  private roomBehind(facing: number): number {
    const sight = this.deps.lineOfSight;
    if (!sight) return FALL_ROOM;
    const feet = this.deps.state.player.position;
    const way = this.probeWay;
    way[0] = Math.sin(facing);
    way[1] = 0;
    way[2] = Math.cos(facing);
    let room = FALL_ROOM;
    for (const height of [FALL_PROBE_LOW, FALL_PROBE_HIGH]) {
      this.probeFrom[0] = feet[0];
      this.probeFrom[1] = feet[1] + height;
      this.probeFrom[2] = feet[2];
      const hit = sight.castRay(this.probeFrom, way, FALL_ROOM + FALL_CLEAR);
      if (hit) room = Math.min(room, Math.max(0, hit.distance - FALL_CLEAR));
    }
    return room;
  }

  private stopCoasting(): void {
    this.carried = 0;
    this.coasting = false;
  }

  dispose(): void {
    this.subscriptions.dispose();
  }

  get inspectAmount(): number {
    return this.inspecting;
  }

  /** Finds a climbable bench and safe landing spot to reach an elevated target (ActionSystem). */
  planBenchClimb(
    targetPos: Readonly<Vec3>,
  ):
    | { ok: true; plan: BenchApproachPlan }
    | { ok: false; reason: 'none' | 'ceiling' | 'cluttered' } {
    if (!this.deps.climbSpace) return { ok: false, reason: 'none' };
    return planBenchClimbForTarget(
      this.deps.world,
      this.deps.state.player.position,
      targetPos,
      this.deps.climbSpace,
    );
  }

  /** Starts a real bench climb initiated by ActionSystem (e.g. high inclined-plane knob). */
  startActionClimb(plan: BenchApproachPlan): boolean {
    const player = this.deps.state.player;
    if (player.rest !== null || player.climb !== null) return false;
    player.jump = false;
    player.climb = {
      kind: 'up',
      entityId: plan.entity.id,
      from: [player.position[0], player.position[1], player.position[2]],
      to: [plan.to[0], plan.to[1], plan.to[2]],
      edge: [plan.edge[0], plan.edge[1], plan.edge[2]],
      normal: [plan.normal[0], plan.normal[1], plan.normal[2]],
      facing: plan.facing,
      t: 0,
      duration: CLIMB_UP_S,
      byAction: true,
      lead: this.nextLead(),
    };
    return true;
  }

  /** Starts a real climb-down initiated by ActionSystem after finishing an elevated action. */
  startActionClimbDown(
    entityId: string,
    edge: Readonly<Vec3>,
    normal: Readonly<Vec3>,
    to: Readonly<Vec3>,
  ): boolean {
    const player = this.deps.state.player;
    if (player.rest !== null) return false;
    player.jump = false;
    player.climb = {
      kind: 'down',
      entityId,
      from: [player.position[0], player.position[1], player.position[2]],
      to: [to[0], to[1], to[2]],
      edge: [edge[0], edge[1], edge[2]],
      normal: [normal[0], normal[1], normal[2]],
      facing: Math.atan2(normal[0], normal[2]),
      t: 0,
      duration: CLIMB_DOWN_S,
      byAction: true,
      lead: this.nextLead(),
    };
    return true;
  }

  /**
   * Safely cancels an in-progress climb-up by smoothly descending back to `climb.from` without
   * teleporting or clipping into the bench. Returns true if a climb is now descending.
   */
  cancelClimb(): boolean {
    const player = this.deps.state.player;
    const climb = player.climb;
    if (!climb) return false;
    if (climb.kind === 'down') return true;
    const [cx, cy, cz] = player.position;
    const early = climb.t < 0.5;
    player.climb = {
      kind: 'down',
      entityId: climb.entityId,
      from: [cx, cy, cz],
      to: [climb.from[0], climb.from[1], climb.from[2]],
      edge: [climb.edge[0], climb.edge[1], climb.edge[2]],
      normal: [climb.normal[0], climb.normal[1], climb.normal[2]],
      facing: climb.facing,
      // Still outside the edge: jump straight to the vertical descent segment (same XZ, no snap).
      t: early ? 0.42 : 0,
      duration: early ? Math.max(0.55, climb.t * CLIMB_UP_S * 1.6) : CLIMB_DOWN_S,
      byAction: climb.byAction,
      lead: climb.lead,
    };
    return true;
  }

  /** Publishes a localized refusal hint when climbing onto `entityId` is blocked. */
  refuseClimb(entityId: string, reason: 'too-high' | 'ceiling' | 'cluttered'): void {
    const t = this.deps.texts ?? ENGLISH;
    const text =
      reason === 'too-high'
        ? t.ui('climb.tooHigh', 'Too high to climb.')
        : reason === 'ceiling'
          ? t.ui('climb.noHeadroom', 'Not enough headroom to climb up.')
          : t.ui('climb.cluttered', 'No clear space on top to climb.');
    this.deps.events.publish('ActionBlocked', { entityId, actionId: 'climb', reason: text });
  }

  private nextLead(): -1 | 1 {
    const leg = this.climbLead;
    this.climbLead = leg > 0 ? -1 : 1;
    return leg;
  }

  update(dt = 0): void {
    const { state, input, world, config } = this.deps;
    const player = state.player;
    const intent = player.moveIntent;
    intent[0] = 0;
    intent[1] = 0;
    intent[2] = 0;
    // At a workspace the player stands still and the camera holds: no look, no move, and the
    // close view is gone at once (the workspace's camera is laid out for the base field of view).
    // (The Explain view holds the player as a workspace does: its camera is the renderer's; so
    // does a conversation, the NpcSystem turning the view to the person talked to.)
    const workspace =
      (state.session.workspace ?? null) !== null ||
      (state.session.explain ?? null) !== null ||
      (state.session.conversation ?? null) !== null ||
      (state.session.paper ?? null) !== null ||
      // Phase N8a: the assembly view (the mouse aims the hands) and a piece's inspect window.
      (state.session.assembly ?? null) !== null ||
      (state.session.examine ?? null) !== null;
    const looking = state.session.phase === 'playing' && !workspace && !state.session.paused;
    this.inspecting =
      looking && input.isHeld('inspect')
        ? easeInspect(this.inspecting, 1, dt)
        : workspace || state.session.phase !== 'playing'
          ? 0
          : easeInspect(this.inspecting, 0, dt);
    if (state.session.phase !== 'playing' || workspace) {
      player.lean = 0;
      player.glance = 0;
      this.velocity[0] = 0;
      this.velocity[1] = 0;
      this.stopCoasting();
      this.impact = null;
      this.stepped = null;
      return;
    }
    // Paused (a menu over the game): the keys read as released, which is no stop to coast through.
    if (state.session.paused) this.stopCoasting();
    this.actOnReports();

    // A heavy load (from 2 kg) is turned with more effort: 1 exactly for none or a light one. Only
    // the stick/key turn: the mouse look stays 1:1, so aiming at a place never drifts with a load.
    const massKg = this.deps.heldMassKg?.() ?? 0;
    const sensitivity =
      config.input.mouseSensitivity * (this.deps.sensitivity?.() ?? 1) * lookScale(this.inspecting);
    player.yaw -= input.lookDeltaX * sensitivity;
    player.yaw += input.turnYaw * carryTurnFactor(massKg);
    const pitchSign = config.input.invertY ? 1 : -1;
    player.pitch = clamp(
      player.pitch + pitchSign * input.lookDeltaY * sensitivity + input.turnPitch,
      -MAX_PITCH,
      MAX_PITCH,
    );

    // Braced on a bench or fallen (`stumble.ts`): looking stays free (the view is drawn from the
    // pose) as far as the head turns from the body (LOOK_TURN: never out through its back); a fall
    // slides on a little, braking hard; nothing else until it is over.
    const stumble = player.stumble ?? null;
    if (stumble) {
      player.jump = false;
      this.climbIntentS = 0;
      this.stopCoasting();
      const slide = stumbleSlide(stumble, stumble.t);
      intent[0] = -Math.sin(stumble.facing) * slide;
      intent[2] = -Math.cos(stumble.facing) * slide;
      if (!stepStumble(stumble, dt)) player.stumble = null;
      else player.yaw = stumbleViewYaw(stumbleBodyYaw(stumble, player.yaw), player.yaw);
      player.lean = easeLean(player.lean, 0, dt);
      player.glance = easeLean(player.glance, 0, dt);
      this.updateRoom();
      return;
    }

    // While climbing onto or down from a bench: looking stays free, physics moves the capsule
    // continuously along the climb path; pressing back early during a manual climb cancels safely.
    if (player.climb) {
      player.jump = false;
      this.climbIntentS = 0;
      this.stopCoasting();
      if (!player.climb.byAction && player.climb.kind === 'up' && input.wasPressed('moveBack')) {
        this.cancelClimb();
      }
      const pose = sampleClimbPose(player.climb, player.height, this.climbPose);
      player.lean = easeLean(player.lean, 0, dt);
      player.glance = easeLean(player.glance, pose.glance, dt);
      this.velocity[0] = 0;
      this.velocity[1] = 0;
      this.updateRoom();
      return;
    }

    // Space: a jump, taken by the physics at its next step if the player stands on something.
    // Not while seated or lying (getting up is its own action).
    const jumpPressed = input.wasPressed('jump') && player.rest === null;
    if (jumpPressed) {
      player.jump = true;
      this.climbIntentS = CLIMB_INTENT_S;
      this.climbRefused = false;
    } else {
      this.climbIntentS = Math.max(0, this.climbIntentS - dt);
    }

    // An analog stick (touch, gamepad) walks as far as it is pushed; else the walking keys.
    const analog = Math.hypot(input.stickX, input.stickY);
    const forward =
      analog > 0 ? -input.stickY : axis(input.isHeld('moveForward'), input.isHeld('moveBack'));
    const right =
      analog > 0 ? input.stickX : axis(input.isHeld('moveRight'), input.isHeld('moveLeft'));
    const runKey = input.isHeld('run') || input.handRun;
    if (!runKey) this.noRunTold = false;
    // Auto-run (the default): moving runs and the run key walks; else the run key runs.
    const autoRun = this.deps.runMode?.() === 'auto';
    const wantsRun = autoRun ? !runKey : runKey;
    // Asked to run (a load too heavy to run walks under auto-run, so it may climb down slowly).
    const runAsked = autoRun ? wantsRun && canSprint(massKg) : runKey;
    if (forward !== 0 || right !== 0) {
      const running = wantsRun && canSprint(massKg);
      // Too heavy to run: told only when the player asked to run (auto-run just walks, silently).
      if (wantsRun && !autoRun && !running && !this.noRunTold) {
        // Once per press: why the pace does not go up.
        this.noRunTold = true;
        const t = this.deps.texts ?? ENGLISH;
        this.deps.events.publish('ActionBlocked', {
          entityId: '',
          actionId: 'run',
          reason: t.ui('carry.noRun', 'Too heavy to run while carrying this.'),
        });
      }
      const pace =
        (running ? config.player.runSpeed : config.player.walkSpeed) * carrySpeedFactor(massKg);
      const speed = analog > 0 ? pace * Math.min(1, analog) : pace;
      const scale = speed / Math.hypot(forward, right);
      const sin = Math.sin(player.yaw);
      const cos = Math.cos(player.yaw);
      intent[0] = (-sin * forward + cos * right) * scale;
      intent[2] = (-cos * forward - sin * right) * scale;
      this.carried = speed;
      this.carriedX = intent[0] / speed;
      this.carriedZ = intent[2] / speed;
      this.coasting = false;
    } else if (
      this.carried > 0 &&
      (this.coasting || isSprintSpeed(this.carried, config.player.walkSpeed))
    ) {
      // Let go at a run: braking over a few steps along the way it ran (a walk stops at once).
      if (!this.coasting) {
        this.coasting = true;
        this.coastS = 0;
        this.coastExpect = 0;
        this.coastFrom[0] = player.position[0];
        this.coastFrom[1] = player.position[2];
      }
      this.carried = coastSpeed(this.carried, dt);
      intent[0] = this.carriedX * this.carried;
      intent[2] = this.carriedZ * this.carried;
      this.coastS += dt;
      this.coastExpect += this.carried * dt;
      if (this.coastS >= COAST_WINDOW_S) {
        // Held up by something (a wall, a bench): no coasting against it.
        const moved = Math.hypot(
          player.position[0] - this.coastFrom[0],
          player.position[2] - this.coastFrom[1],
        );
        if (coastBlocked(this.coastExpect, moved)) this.stopCoasting();
        this.coastS = 0;
        this.coastExpect = 0;
        this.coastFrom[0] = player.position[0];
        this.coastFrom[1] = player.position[2];
      }
      if (this.carried <= 0) {
        this.stopCoasting();
        intent[0] = 0;
        intent[2] = 0;
      }
    } else {
      this.stopCoasting();
    }
    // A load (from 2 kg) takes time to get going and to stop; free of one, the wanted velocity.
    const accel = carryAccel(massKg);
    if (Number.isFinite(accel)) {
      approachVelocity(this.velocity, intent[0], intent[2], accel, dt);
      intent[0] = this.velocity[0];
      intent[2] = this.velocity[1];
    } else {
      this.velocity[0] = intent[0];
      this.velocity[1] = intent[2];
    }

    // Sitting or lying (RestSystem): looking only; the RestSystem gets them up.
    if (player.rest) {
      intent[0] = 0;
      intent[2] = 0;
      this.stopCoasting();
    }
    const action = this.deps.action?.();
    // (Stooping to set a heavy object down, `player.carry.stoop`: 0 unless one is being set down.)
    // The stoop keeps the same clearance from a wall as any lean.
    const stoop = player.carry.stoop * STOOP_REACH;
    player.lean = easeLean(player.lean, Math.max(this.leanWanted(stoop), action?.lean ?? 0), dt);
    player.glance = easeLean(player.glance, action?.glance ?? 0, dt);
    if (action?.busy) {
      this.stopCoasting();
      // Standing for the action; first a step up to what the hands work, if it is out of reach.
      const step = action.step;
      const way = step ? Math.hypot(step[0], step[2]) : 0;
      const speed =
        step && way > 1e-3 ? (config.player.walkSpeed * Math.min(1, 0.3 + way / 0.3)) / way : 0;
      intent[0] = step ? step[0] * speed : 0;
      intent[2] = step ? step[2] * speed : 0;
    } else if (player.rest === null && this.deps.climbSpace) {
      // Climb up: close to a bench/table, facing it, Space + holding forward (W).
      if ((jumpPressed || this.climbIntentS > 0) && forward > 0.3) {
        const candidate = findClimbCandidate(world, player.position, player.yaw);
        if (candidate) {
          if (candidate.tooHigh) {
            if (!this.climbRefused) {
              this.climbRefused = true;
              this.refuseClimb(candidate.entity.id, 'too-high');
            }
          } else {
            const landing = resolveClimbLanding(candidate, player.position, this.deps.climbSpace);
            if (landing.ok) {
              player.jump = false;
              this.climbIntentS = 0;
              intent[0] = 0;
              intent[2] = 0;
              player.climb = {
                kind: 'up',
                entityId: candidate.entity.id,
                from: [player.position[0], player.position[1], player.position[2]],
                to: landing.to,
                edge: candidate.edge,
                normal: candidate.normal,
                facing: Math.atan2(candidate.normal[0], candidate.normal[2]),
                t: 0,
                duration: CLIMB_UP_S,
                byAction: false,
                lead: this.nextLead(),
              };
            } else if (!this.climbRefused) {
              this.climbRefused = true;
              this.refuseClimb(candidate.entity.id, landing.reason);
            }
          }
        }
      } else if (
        player.grounded &&
        player.position[1] >= CLIMB_MIN_HEIGHT &&
        !player.jump &&
        !this.coasting &&
        !runAsked
      ) {
        // Optional short climb-down when walking slowly off a bench edge.
        const moveSpeed = Math.hypot(intent[0], intent[2]);
        if (moveSpeed > 1e-3 && moveSpeed <= CLIMB_DOWN_SLOW_SPEED) {
          const down = findSlowClimbDown(
            world,
            player.position,
            intent[0],
            intent[2],
            this.deps.climbSpace,
          );
          if (down) {
            down.lead = this.nextLead();
            player.climb = down;
            intent[0] = 0;
            intent[2] = 0;
          }
        }
      }
    }

    // What the player really does this frame (sitting, a busy action, a climb zero the intent):
    // a load's momentum starts from it, never from a stale speed.
    this.velocity[0] = intent[0];
    this.velocity[1] = intent[2];
    this.updateRoom();
  }

  private updateRoom(): void {
    const { state, world, events } = this.deps;
    const player = state.player;
    // Uses the position physics resolved last frame; room changes are announced one frame late.
    // Inside a doorway (between two rooms' bounds) the player is still in the room they came from.
    const room = world.roomAt(player.position[0], player.position[2]);
    if (room && room.id !== player.roomId) {
      const previousRoomId = player.roomId;
      player.roomId = room.id;
      events.publish('PlayerEnteredRoom', { roomId: room.id, previousRoomId });
    }
  }

  /** The lean wanted now: `leanTarget`, the head kept `HEAD_CLEAR` short of what is ahead. */
  private leanWanted(atLeast = 0): number {
    const { state, input, config, holding, pourGoal, lineOfSight } = this.deps;
    const player = state.player;
    this.eye[0] = player.position[0];
    this.eye[1] = player.position[1] + player.eyeHeight;
    this.eye[2] = player.position[2];
    const held = holding?.() ?? false;
    const working = input.isHeld('inspect') || (held && input.isHeld('pour'));
    const goal = pourGoal?.() ?? null;
    const base = goal
      ? pourLean(Math.hypot(goal[0] - this.eye[0], goal[1] - this.eye[1], goal[2] - this.eye[2]))
      : leanTarget(player.pitch, config.player.holdDistance, { working, holding: held });
    const want = Math.max(base, atLeast);
    if (want <= 0 || !lineOfSight) return Math.max(0, want);
    leanDirection(player.yaw, player.pitch, this.ahead);
    const hit = lineOfSight.castRay(this.eye, this.ahead, want + HEAD_CLEAR);
    return hit ? Math.max(0, Math.min(want, hit.distance - HEAD_CLEAR)) : want;
  }
}

const axis = (positive: boolean, negative: boolean): number =>
  (positive ? 1 : 0) - (negative ? 1 : 0);
