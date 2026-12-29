import { Disposables, type EventBus } from '../../core/EventBus';
import type { Vec3 } from '../../core/math';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { World, WorldEntity } from '../../world/World';
import type { ProcedureDefinition } from '../procedure/procedure';
import {
  type ActionSequence,
  atTarget,
  type HandSample,
  sampleLean,
  sampleLook,
  startsAtTarget,
} from './action';
import { handPoint } from './handPoint';
import { climbNeeded } from './reach';
import {
  createTwoHandAnchors,
  createTwoHandPoints,
  createTwoHandSample,
  type HandPlan,
  lateralOffset,
  mouthOf,
  planHands,
  sampleTwoHand,
  scaleFor,
  steadyPoint,
  type TwoHandAnchors,
  type TwoHandPoints,
  type TwoHandSample,
  type TwoHandSocket,
  twoHandPoints,
  twoHandSeatedAt,
  twoHandSeconds,
} from './twoHand';
import type { BenchApproachPlan } from '../player/climb';
import type { ObjectHolder } from '../interaction/hold';
import type { ItemDefinition } from '../item';
import type { AttachKind } from '../../simulation/experiment';

/** Real bench-climb driver provided by PlayerSystem for out-of-reach targets (e.g. high knob). */
export interface ActionClimbDriver {
  planBenchClimb(
    targetPos: Readonly<Vec3>,
  ):
    { ok: true; plan: BenchApproachPlan } | { ok: false; reason: 'none' | 'ceiling' | 'cluttered' };
  startActionClimb(plan: BenchApproachPlan): boolean;
  startActionClimbDown(
    entityId: string,
    edge: Readonly<Vec3>,
    normal: Readonly<Vec3>,
    to: Readonly<Vec3>,
  ): boolean;
  cancelClimb(): boolean;
  refuseClimb(entityId: string, reason: 'too-high' | 'ceiling' | 'cluttered'): void;
}

export interface ActionSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  /** The sequences (`content/actions.json`, with the lab pack). */
  actions: Registry<ActionSequence>;
  /** The procedures: a hand-hygiene step's motion is worked at its item (the basin, a dispenser). */
  procedures: Registry<ProcedureDefinition>;
  /** Real bench-climb driver for targets above standing reach (PlayerSystem). */
  climb?: ActionClimbDriver;
  /**
   * How many times faster the hands go while they do several actions from one press (a procedure's
   * run), the player held between them too; null when they do not.
   */
  pace?: () => number | null;
  /** The way (m) those several actions take the player between two of them, or null. */
  way?: () => Readonly<Vec3> | null;
  /** What the player holds now: a two-handed action fits it (`ActionSequence.twoHand`). */
  held?: () => WorldEntity | null;
  /**
   * Where the acted-on apparatus `targetId` takes the held object by `actionId` (its socket, into
   * `out`), false when it does not (StationSystem: a launcher's barrel, a fitting's mount;
   * CircuitSystem: a board's holes). Asked first as the action is pressed: the apparatus then keeps
   * what was aimed at (the mount, the holes) for its effect, asked again after the step up, until
   * `freeSocket`.
   */
  socketOf?: (targetId: string, actionId: string, held: WorldEntity, out: TwoHandSocket) => boolean;
  /** The two-handed action is over (seated, given up): what `socketOf` kept is let go. */
  freeSocket?: () => void;
  /** Physics: the held object carried along the hands' path, not to the hold point. */
  holder?: Pick<ObjectHolder, 'setHeldAt' | 'setHeldGhost'>;
}

/** A two-handed action as it plays (`ActionSequence.twoHand`): read by the views each frame. */
export interface TwoHandPlaying {
  readonly kind: AttachKind;
  /** Its timeline's speed (`sampleTwoHand`'s scale: the sequence's own seconds, `scaleFor`). */
  readonly scale: number;
  /** Which hand fits, which steadies, whether they pass the piece across first. */
  readonly plan: HandPlan;
  /** Its places, fixed as it started: the hold, the meeting point, the socket, the steady palm. */
  readonly anchors: TwoHandAnchors;
  /** The piece's item (its grip), kept once it has left the hand. */
  readonly item: ItemDefinition;
  /** The piece's turn as it started (its grip is from there). */
  readonly rotation: readonly [number, number, number, number];
  /** This frame's timeline and its points (written in place). */
  readonly sample: TwoHandSample;
  readonly points: TwoHandPoints;
}

/** How long a two-handed action lasts, and when its piece is seated (s, at its own pace). */
const twoHandLength = (two: TwoHandPlaying) => twoHandSeconds(two.kind, two.plan.swap, two.scale);
const twoHandSeated = (two: TwoHandPlaying) => twoHandSeatedAt(two.kind, two.plan.swap, two.scale);

/**
 * The sequence's own time for what plays (its keys: the lean, the look, where the hands work),
 * its two-handed timeline stretched onto them.
 */
function keyTime(p: { t: number; seconds: number; sequence: ActionSequence }): number {
  const own = p.sequence.seconds;
  return p.seconds > 0 && p.seconds !== own ? (p.t * own) / p.seconds : p.t;
}

/**
 * AFFORDANCE: where the hands meet to pass a piece across: this far (m) ahead, this far below the
 * eye — below the chest, about the waist (0.45 m below the eye, the arms met before the face and,
 * looking down at a bench, the chest and shoulders filled the view: Phú 2026-12-10).
 */
const MEET_AHEAD = 0.34;
const MEET_BELOW_EYE = 0.62;
/** The step (s) over which the piece's path speed is taken (fed to physics: it does not lag). */
const PATH_STEP = 1 / 60;
/**
 * AFFORDANCE: moved this far (m, along the floor) from where the hands started (pushed, put
 * elsewhere), the player has walked away from a two-handed action: it is given up unseated.
 */
const WALK_AWAY_M = 0.35;

/**
 * What an action is acted on: a world entity, or something like one that is not in the world (a
 * paper held out in a person's hand, Phase Y-5): its id, item (its look), pose and room.
 */
export type ActionTarget = Pick<WorldEntity, 'id' | 'item' | 'pose' | 'roomId'>;

/** The action playing, as the views read it. */
export interface PlayingAction {
  readonly sequence: ActionSequence;
  /** Seconds since it started. */
  readonly t: number;
  /** What it acts on (the entity performed on, the one let go, or a paper held out). */
  readonly target: ActionTarget;
  /** How long it plays (s): its sequence's seconds, or its two-handed timeline's. */
  readonly seconds: number;
  /** Done with both hands (`twoHand`), or null. */
  readonly twoHand: TwoHandPlaying | null;
}

/**
 * An arm's length (m) from the eye: the player leans in until what the hands work is this far,
 * at most LEAN_MAX (Phú, 2026-11-04: "lean in to a reasonable distance to do it").
 */
const ARM = 0.58;
const LEAN_MAX = 0.6;
/** The step in gives up when it stops getting nearer this long (a counter in the way; s), or after MAX. */
const STALL_S = 0.2;
/** m/s: nearer more slowly than this is not getting there. */
const GAIN = 0.4;
const STEP_MAX_S = 3;
/** A quick hand-hygiene step's motion plays this long after it is done (HandsView's AFTER_S). */
const LINGER_S = 0.9;

/**
 * Plays actions acted out (Phase H-3, contract H7–H8): when an action is performed (or the hold
 * ends) and a sequence matches it, it plays for the sequence's seconds; meanwhile the player does
 * not move and no other action starts (`busy`, unless a tap's `waits` is false; looking around
 * stays free: D2). An action whose sequence has an `effect` moment is performed then (`defer`):
 * the water runs as the hand turns the handle, a door opens as the card touches its reader. Others
 * take effect at once and only their look waits (`swap`, `place`): SPEC DEVIATION from contract
 * H7, kept where nothing in play can tell. While the hands work something — a sequence's target,
 * or a hand-hygiene step's item — the player leans in to an arm's length of it (`lean`, `work`).
 * Not saved: a save during one has its effect (or not yet, before its `effect`).
 */
export class ActionSystem implements GameSystem {
  readonly id = 'actions';
  private readonly subscriptions = new Disposables();
  private playing: {
    sequence: ActionSequence;
    t: number;
    target: ActionTarget;
    /** How long it plays and when it takes effect (s): the sequence's, or its two hands'. */
    seconds: number;
    effectAt: number | null;
    twoHand: TwoHandPlaying | null;
    /** A two-handed action waiting for the step up to its target: planned from where it ends. */
    pending: AttachKind | null;
    /**
     * Pressed as a two-handed action: the piece in the hand then, which must stay there until it is
     * seated, and where the player stood as the hands started (null: still stepping up). Dropped,
     * or walked away from, the action is given up and nothing is fitted.
     */
    piece: string | null;
    stand: Vec3 | null;
    actionId: string | null;
    /** The action itself, performed at the sequence's `effect` (then cleared). */
    effect: (() => void) | null;
    /** Stepping up to the target first (its clock waits): the nearest yet, how long without getting nearer, how long in all. */
    step: { nearest: number; stall: number; spent: number } | null;
    /**
     * Too high to reach standing (`reach.ts`): walk next to the bench (`approach`), climb onto it
     * (`up`), work the target while standing on top (`work`), then climb back down (`down`).
     */
    climb: {
      phase: 'approach' | 'up' | 'work' | 'down';
      plan: BenchApproachPlan;
      from: Vec3;
      nearest: number;
      stall: number;
      spent: number;
    } | null;
  } | null = null;
  private readonly toward: Vec3 = [0, 0, 0];
  /** The item a hand-hygiene step is worked at, and for how much longer once it is done. */
  private working: { entity: WorldEntity; linger: number | null } | null = null;
  private readonly point: Vec3 = [0, 0, 0];
  private readonly sample: HandSample = {
    from: { at: 'body', offset: [0, 0, 0], palm: 'down', fingers: 'open' },
    to: { at: 'body', offset: [0, 0, 0], palm: 'down', fingers: 'open' },
    along: 0,
    weight: 0,
  };
  private readonly look = { weight: 0, pitch: 0 };
  /** The two-handed path a step ahead (its speed), and the held object's goal fed to physics. */
  private readonly ahead = createTwoHandSample();
  private readonly aheadAt = createTwoHandPoints();
  private readonly pathSpeed: Vec3 = [0, 0, 0];
  /** Whether physics is carrying the held object along a two-handed path now. */
  private guiding = false;
  /** Whether the piece of the two-handed action playing touches nothing (`setHeldGhost`). */
  private ghosted = false;
  /** Whether an apparatus keeps a socket for the action playing (`socketOf`, until `freeSocket`). */
  private socketKept = false;

  constructor(private readonly deps: ActionSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    s.add(
      events.subscribe('InteractionPerformed', ({ entityId, actionId }) => {
        const p = this.playing;
        if (p && p.target.id === entityId && p.actionId === actionId) return; // its own effect
        this.start(entityId, actionId, (on) => on.action === actionId, null);
      }),
    );
    s.add(
      events.subscribe('ObjectReleased', ({ entityId, reason }) =>
        this.start(entityId, null, (on) => on.released === reason, null),
      ),
    );
    s.add(
      events.subscribe('ProcedureStepStarted', ({ procedureId, stepId }) => {
        const entity = this.itemOf(procedureId, stepId);
        this.working = entity ? { entity, linger: null } : null;
      }),
    );
    s.add(
      events.subscribe('ProcedureStepCompleted', ({ procedureId, stepId }) => {
        const entity = this.itemOf(procedureId, stepId);
        this.working = entity ? { entity, linger: LINGER_S } : null;
      }),
    );
    s.add(events.subscribe('ProcedureStepCancelled', () => (this.working = null)));
    s.add(
      events.subscribe('SceneLoaded', () => {
        this.stopPlaying();
        this.working = null;
      }),
    );
  }

  /** The action playing now, or null. */
  get current(): PlayingAction | null {
    return this.playing;
  }

  /**
   * Whether an action that holds the player is playing: they stand, and no other action starts.
   * One that takes effect later holds them only until then (the card on the reader: the door
   * opens, the hand goes back to the pocket as they walk).
   */
  /**
   * While the player steps up to what the hands will work (out of their reach when it started):
   * the way along the floor to where they stand to work it (m; reused, read it at once), else null.
   * (Between the actions of one press: back from doors about to open.)
   */
  get step(): Readonly<Vec3> | null {
    const p = this.playing;
    if (!p) return this.deps.way?.() ?? null;
    if (p.climb?.phase === 'approach') {
      const { position } = this.deps.state.player;
      const { approach } = p.climb.plan;
      this.toward[0] = approach[0] - position[0];
      this.toward[1] = 0;
      this.toward[2] = approach[2] - position[2];
      return this.toward;
    }
    if (!p.step) return null;
    const far = this.far(p.target);
    const scale = Math.max(0, far - p.sequence.stand) / Math.max(far, 1e-6);
    this.toward[0] *= scale;
    this.toward[2] *= scale;
    return this.toward;
  }

  get busy(): boolean {
    return this.holding || (this.deps.pace?.() ?? null) !== null;
  }

  /** `busy` for the action playing alone: false between the actions of one press. */
  get holding(): boolean {
    const p = this.playing;
    return (
      p !== null &&
      p.sequence.waits &&
      (p.effectAt === null || p.effect !== null || p.sequence.holds || p.climb !== null)
    );
  }

  /**
   * Gives up the long action playing (a climb, or one that holds the player to its end) — Esc, the
   * menu: its effect, if not yet made, never is; the player climbs down (or the hands drop at once).
   */
  cancel(): void {
    const p = this.playing;
    if (!p || !(p.climb || p.sequence.holds)) return;
    p.effect = null;
    p.step = null;
    p.t = p.seconds;
    // A piece on its way to a socket goes back to the hand's hold (physics carries it there).
    this.unguide();
    this.freeSocket();
    const c = p.climb;
    if (!c) {
      this.playing = null;
      return;
    }
    if (c.phase === 'approach') {
      this.playing = null;
      return;
    }
    if (c.phase === 'up') {
      if (this.deps.climb?.cancelClimb()) c.phase = 'down';
      else this.playing = null;
      return;
    }
    if (c.phase === 'work') {
      const started =
        this.deps.climb?.startActionClimbDown(
          c.plan.entity.id,
          c.plan.edge,
          c.plan.normal,
          c.from,
        ) ?? false;
      if (started) c.phase = 'down';
      else this.playing = null;
    }
  }

  /** Lets go of whatever plays at once: an effect not yet made never is. */
  drop(): void {
    this.stopPlaying();
    this.working = null;
  }

  /**
   * Where the hands work now (world), or null: the playing sequence's target while a hand is at
   * it, else a hand-hygiene step's item. Reused: read it at once.
   */
  get work(): Readonly<Vec3> | null {
    const p = this.playing;
    if (p && atTarget(p.sequence, keyTime(p), this.sample) > 0) {
      return handPoint(p.target, this.deps.world, this.point);
    }
    const w = this.working;
    return w ? handPoint(w.entity, this.deps.world, this.point) : null;
  }

  /**
   * How far (rad) the eyes look away from the player's own pitch now: down to the hands the
   * playing sequence works in front of the body (its `look` keys), 0 otherwise.
   */
  get glance(): number {
    const p = this.playing;
    if (!p) return 0;
    const { weight, pitch } = sampleLook(p.sequence, keyTime(p), this.look);
    return weight * (pitch - this.deps.state.player.pitch);
  }

  /**
   * The lean (m along the view) the hands' work asks now: the sequence's own (a crouch), or in to
   * an arm's length of what they work (at most LEAN_MAX), whichever is more.
   */
  get lean(): number {
    const p = this.playing;
    const own = p ? sampleLean(p.sequence, keyTime(p)) : 0;
    const w = p ? atTarget(p.sequence, keyTime(p), this.sample) : this.working ? 1 : 0;
    const at = w > 0 ? this.work : null;
    if (!at) return own;
    const { position, eyeHeight } = this.deps.state.player;
    const far = Math.hypot(
      at[0] - position[0],
      at[1] - (position[1] + eyeHeight),
      at[2] - position[2],
    );
    return Math.max(own, w * Math.min(LEAN_MAX, Math.max(0, far - ARM)));
  }

  /**
   * Plays the sequence for `actionId` on `entityId` if it has an `effect` moment, the action
   * itself (`perform`) run then; true if it does (the caller performs nothing now).
   */
  defer(entityId: string, actionId: string, perform: () => void): boolean {
    const matches = (on: ActionSequence['on']) => on.action === actionId;
    let id = entityId;
    let sequence = this.match(id, matches);
    if (!sequence) {
      // A part of an entity aimed at (a board's face, `<id>#board`): done with both hands, the
      // entity is what they work.
      const cut = entityId.indexOf('#');
      const whole = cut > 0 ? entityId.slice(0, cut) : null;
      const own = whole === null ? null : this.match(whole, matches);
      if (whole !== null && own?.twoHand) [id, sequence] = [whole, own];
    }
    if (!sequence) return false;
    const target = this.deps.world.entity(id);
    if (!target) return false;
    // Done with both hands, it takes effect as the piece is seated (when the apparatus has a socket).
    this.freeSocket(); // one an action given way to kept, if any
    const two = sequence.twoHand ? this.twoHandFor(sequence, actionId, id) : null;
    if (sequence.effect === undefined && !two) return false;
    const begun = this.begin(sequence, target, actionId, perform, two);
    if (this.playing?.effect !== perform) this.freeSocket(); // refused (a climb with no way up)
    return begun;
  }

  /**
   * Plays sequence `id` on a target that is not a world entity (Phase Y-5: a paper taken from a
   * person's hand, or handed to them), `effect` run at its effect moment. False if the sequence
   * is unknown or an action already holds the player.
   */
  playOn(id: string, target: ActionTarget, effect: () => void): boolean {
    const sequence = this.deps.actions.tryGet(id);
    if (!sequence || this.busy) return false;
    return this.begin(sequence, target, null, effect);
  }

  update(dt = 0): void {
    const w = this.working;
    if (w?.linger !== null && w?.linger !== undefined) {
      w.linger -= dt;
      if (w.linger <= 0) this.working = null;
    }
    const p = this.playing;
    if (!p) return;
    if (this.deps.state.session.phase !== 'playing' || this.givenUp(p)) {
      this.stopPlaying();
      return;
    }
    const climb = p.climb;
    if (climb) {
      if (climb.phase === 'approach') {
        const { position } = this.deps.state.player;
        const { approach } = climb.plan;
        const far = Math.hypot(approach[0] - position[0], approach[2] - position[2]);
        climb.spent += dt;
        climb.stall = climb.nearest - far >= GAIN * dt ? 0 : climb.stall + dt;
        climb.nearest = Math.min(climb.nearest, far);
        if (far > 0.16 && climb.stall < STALL_S && climb.spent < STEP_MAX_S) return;
        climb.from[0] = position[0];
        climb.from[1] = position[1];
        climb.from[2] = position[2];
        if (this.deps.climb?.startActionClimb(climb.plan)) {
          climb.phase = 'up';
        } else {
          this.stopPlaying();
        }
        return;
      }
      if (climb.phase === 'up') {
        if (this.deps.state.player.climb !== null) return;
        climb.phase = 'work';
        return;
      }
      if (climb.phase === 'down') {
        if (this.deps.state.player.climb !== null) return;
        this.stopPlaying();
        return;
      }
    }
    const step = p.step;
    if (step) {
      const far = this.far(p.target);
      step.spent += dt;
      // Getting nearer at a walk, or held up (a counter in the way, sliding along its edge).
      step.stall = step.nearest - far >= GAIN * dt ? 0 : step.stall + dt;
      step.nearest = Math.min(step.nearest, far);
      if (far > p.sequence.stand && step.stall < STALL_S && step.spent < STEP_MAX_S) return; // its clock waits
      p.step = null;
      if (p.pending) {
        this.planHere(p);
        p.pending = null;
      }
    }
    p.t += dt * (this.deps.pace?.() ?? 1);
    if (p.twoHand) this.followHands(p.twoHand, p.t, p.effect !== null);
    if (p.effect && p.t >= (p.effectAt ?? 0)) {
      const effect = p.effect;
      p.effect = null;
      // Seated: the apparatus takes the piece from the hand (it lets go of it there).
      this.unguide();
      effect();
      this.freeSocket();
    }
    if (p.t >= p.seconds) {
      this.unguide();
      if (climb) {
        const started =
          this.deps.climb?.startActionClimbDown(
            climb.plan.entity.id,
            climb.plan.edge,
            climb.plan.normal,
            climb.from,
          ) ?? false;
        if (started) climb.phase = 'down';
        else this.stopPlaying();
      } else this.stopPlaying();
    }
  }

  /**
   * Whether a two-handed action not yet seated has lost its piece (dropped, taken from the hand)
   * or its player (moved away from where the hands started): then it is given up unseated.
   */
  private givenUp(p: NonNullable<ActionSystem['playing']>): boolean {
    if (p.piece === null || p.effect === null) return false;
    if ((this.deps.held?.() ?? null)?.id !== p.piece) return true;
    const stand = p.stand;
    if (!stand) return false;
    const { position } = this.deps.state.player;
    return Math.hypot(position[0] - stand[0], position[2] - stand[2]) > WALK_AWAY_M;
  }

  /** Nothing plays any more: the held object back to its hold, a kept socket let go. */
  private stopPlaying(): void {
    this.playing = null;
    this.unguide();
    this.freeSocket();
  }

  /** What `socketOf` kept for the action is let go (`freeSocket`), if anything is. */
  private freeSocket(): void {
    if (!this.socketKept) return;
    this.socketKept = false;
    this.deps.freeSocket?.();
  }

  /** How far to climb to work `target` with the hands, 0 when it is within reach (or not worked). */
  private climbFor(sequence: ActionSequence, target: ActionTarget): number {
    if (!sequence.waits || !startsAtTarget(sequence)) return 0;
    const { position, eyeHeight } = this.deps.state.player;
    return climbNeeded(handPoint(target, this.deps.world, this.point)[1], position[1], eyeHeight);
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.stopPlaying();
    this.working = null;
  }

  /**
   * A two-handed action's plan and places for fitting the held object into `targetId`'s socket,
   * or null: nothing held, held in both hands, or the target takes nothing there. The piece is in
   * the right hand (the body grips a one-handed hold with it); the socket's side across the view
   * (from the apparatus' middle to its mouth) picks the hand that fits it.
   */
  private twoHandFor(
    sequence: ActionSequence,
    actionId: string,
    targetId: string,
  ): TwoHandPlaying | null {
    const own = sequence.twoHand;
    const held = this.deps.held?.() ?? null;
    if (!own || !held || !this.deps.socketOf || held.item.grip?.other !== undefined) return null;
    const anchors = createTwoHandAnchors();
    const { socket } = anchors;
    if (!this.deps.socketOf(targetId, actionId, held, socket)) return null;
    this.socketKept = true;
    // The apparatus' own way of taking it (a step that hangs it), at the sequence's pace.
    const kind = socket.kind ?? own.kind;
    const scale = scaleFor(kind, own.seconds);
    const { yaw, position, eyeHeight } = this.deps.state.player;
    const mouth = mouthOf(socket, [0, 0, 0]);
    const plan = planHands(1, lateralOffset(yaw, socket.top, mouth));
    const [x, y, z] = held.pose.position;
    anchors.carry[0] = x;
    anchors.carry[1] = y;
    anchors.carry[2] = z;
    anchors.meet[0] = position[0] - Math.sin(yaw) * MEET_AHEAD;
    anchors.meet[1] = position[1] + eyeHeight - MEET_BELOW_EYE;
    anchors.meet[2] = position[2] - Math.cos(yaw) * MEET_AHEAD;
    steadyPoint(socket, yaw, plan.steady, anchors.steady);
    const [qx, qy, qz, qw] = held.pose.rotation;
    const two: TwoHandPlaying = {
      kind,
      scale,
      plan,
      anchors,
      item: held.item,
      rotation: [qx, qy, qz, qw],
      sample: createTwoHandSample(),
      points: createTwoHandPoints(),
    };
    sampleTwoHand(kind, plan.swap, 0, two.sample, scale);
    twoHandPoints(two.sample, anchors, two.points);
    return two;
  }

  /**
   * The two-handed action at `t`: its sample and points for the views and, while the piece is
   * still in the hand (`carrying`), the held object's goal for physics — on the path, with the
   * path's own speed, so it keeps up with the hands.
   */
  private followHands(two: TwoHandPlaying, t: number, carrying: boolean): void {
    const { kind, plan, anchors, scale } = two;
    sampleTwoHand(kind, plan.swap, t, two.sample, scale);
    twoHandPoints(two.sample, anchors, two.points);
    const holder = this.deps.holder;
    if (!carrying || !holder) return;
    sampleTwoHand(kind, plan.swap, t + PATH_STEP, this.ahead, scale);
    twoHandPoints(this.ahead, anchors, this.aheadAt);
    const now = two.points.object;
    const next = this.aheadAt.object;
    for (let i = 0; i < 3; i++) this.pathSpeed[i] = ((next[i] ?? 0) - (now[i] ?? 0)) / PATH_STEP;
    holder.setHeldAt(now, this.pathSpeed);
    this.guiding = true;
  }

  /** The held object back to the hand's hold point (physics), if a two-handed path had it. */
  private unguide(): void {
    if (this.ghosted) {
      this.ghosted = false;
      this.deps.holder?.setHeldGhost(false);
    }
    if (!this.guiding) return;
    this.guiding = false;
    this.deps.holder?.setHeldAt(null);
  }

  /** The first sequence for `entityId` whose `on` matches, if the entity is in the world. */
  private match(
    entityId: string,
    matches: (on: ActionSequence['on']) => boolean,
  ): ActionSequence | null {
    const target = this.deps.world.entity(entityId);
    if (!target) return null;
    for (const sequence of this.deps.actions.all()) {
      const { on } = sequence;
      if (!matches(on)) continue;
      if (on.wornOn !== undefined && target.item.wornOn !== on.wornOn) continue;
      if (on.below !== undefined && target.pose.position[1] >= on.below) continue;
      if (on.item !== undefined && target.item.id !== on.item) continue;
      return sequence;
    }
    return null;
  }

  private start(
    entityId: string,
    actionId: string | null,
    matches: (on: ActionSequence['on']) => boolean,
    effect: (() => void) | null,
  ): boolean {
    const sequence = this.match(entityId, matches);
    const target = this.deps.world.entity(entityId);
    // A two-handed sequence plays only with both hands at a socket (`defer`): without one its
    // action took effect at once (held in both hands, the assembly close-up) and nothing plays.
    if (!sequence || !target || sequence.twoHand) return false;
    return this.begin(sequence, target, actionId, effect);
  }

  private begin(
    sequence: ActionSequence,
    target: ActionTarget,
    actionId: string | null,
    effect: (() => void) | null,
    twoHand: TwoHandPlaying | null = null,
  ): boolean {
    // Whatever played gives way (its piece back to the hold; a socket it kept was let go in `defer`).
    this.unguide();
    if (!twoHand) this.freeSocket();
    // Done with both hands, its timeline sets how long it plays and when the piece is seated.
    const seconds = twoHand ? twoHandLength(twoHand) : sequence.seconds;
    const effectAt = twoHand ? twoHandSeated(twoHand) : (sequence.effect ?? null);
    const timing = { seconds, effectAt, twoHand };
    // Pressed with both hands: the piece must stay in the hand until it is seated.
    const piece = twoHand ? (this.deps.held?.()?.id ?? null) : null;
    const { position } = this.deps.state.player;
    const need = this.climbFor(sequence, target);
    if (need > 0 && this.deps.climb) {
      // Climbed to first: its places were taken from below; played as its own keys say.
      timing.seconds = sequence.seconds;
      timing.effectAt = sequence.effect ?? null;
      timing.twoHand = null;
      const at = handPoint(target, this.deps.world, this.point);
      const planned = this.deps.climb.planBenchClimb(at);
      if (!planned.ok) {
        this.deps.climb.refuseClimb(
          target.id,
          planned.reason === 'none' ? 'too-high' : planned.reason,
        );
        // Consumed as refused (when called via defer, suppresses immediate commit).
        return effect !== null;
      }
      const { approach } = planned.plan;
      const dist = Math.hypot(approach[0] - position[0], approach[2] - position[2]);
      this.playing = {
        sequence,
        t: 0,
        target,
        ...timing,
        pending: null,
        piece,
        stand: null,
        actionId,
        effect,
        step: null,
        climb: {
          phase: 'approach',
          plan: planned.plan,
          from: [position[0], position[1], position[2]],
          nearest: dist,
          stall: 0,
          spent: 0,
        },
      };
      return true;
    }
    const steps = sequence.stepIn && sequence.waits && startsAtTarget(sequence);
    const far = steps ? this.far(target) : 0;
    const step = far > sequence.stand ? { nearest: far, stall: 0, spent: 0 } : null;
    // Stepping up first, the hands plan from where the step ends (the piece held as it walks).
    const pending = step && timing.twoHand ? timing.twoHand.kind : null;
    if (pending) timing.twoHand = null;
    // The piece touches nothing from the press until it is seated: stepping up with it in the
    // hand, it would shove the apparatus it goes into (the hands' path keeps it so as well).
    if (piece !== null) {
      this.ghosted = true;
      this.deps.holder?.setHeldGhost(true);
    }
    this.playing = {
      sequence,
      t: 0,
      target,
      ...timing,
      pending,
      piece,
      stand: timing.twoHand ? [position[0], position[1], position[2]] : null,
      actionId,
      effect,
      step,
      climb: null,
    };
    return true;
  }

  /** The step up done: the two-handed action planned from here (else its own keys and effect). */
  private planHere(p: {
    readonly sequence: ActionSequence;
    readonly target: ActionTarget;
    readonly actionId: string | null;
    twoHand: TwoHandPlaying | null;
    seconds: number;
    effectAt: number | null;
    stand: Vec3 | null;
  }): void {
    const two = p.actionId === null ? null : this.twoHandFor(p.sequence, p.actionId, p.target.id);
    p.twoHand = two;
    p.seconds = two ? twoHandLength(two) : p.sequence.seconds;
    p.effectAt = two ? twoHandSeated(two) : (p.sequence.effect ?? null);
    const { position } = this.deps.state.player;
    p.stand = two ? [position[0], position[1], position[2]] : null;
  }

  /** How far (m, along the floor) the player's feet are from where a hand works `target`; the way there into `toward`. */
  private far(target: ActionTarget): number {
    const at = handPoint(target, this.deps.world, this.point);
    const { position } = this.deps.state.player;
    this.toward[0] = at[0] - position[0];
    this.toward[1] = 0;
    this.toward[2] = at[2] - position[2];
    return Math.hypot(this.toward[0], this.toward[2]);
  }

  /** The loaded entity a procedure step is done at: of its item, the nearest to the player. */
  private itemOf(procedureId: string, stepId: string): WorldEntity | null {
    const step = this.deps.procedures.tryGet(procedureId)?.steps.find((s) => s.id === stepId);
    if (step?.kind !== 'perform') return null;
    const [x, , z] = this.deps.state.player.position;
    let best: WorldEntity | null = null;
    let near = Infinity;
    for (const entity of this.deps.world.allEntities()) {
      if (!entity.id.endsWith(`/${step.item}`)) continue;
      const d = Math.hypot(entity.pose.position[0] - x, entity.pose.position[2] - z);
      if (d < near) [best, near] = [entity, d];
    }
    return best;
  }
}
