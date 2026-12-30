import type { GameConfig } from '../../core/config';
import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Logger } from '../../core/Logger';
import {
  directionFromYawPitch,
  nearBox,
  type Quat,
  rayBox,
  rotate,
  type Vec3,
} from '../../core/math';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { EntityStates } from '../../world/EntityStates';
import { leafPose } from '../../world/hinge';
import type { WorldEntity } from '../../world/World';
import type { DoorState } from '../door/DoorSystem';
import type { HingeState } from '../door/HingeSystem';
import type { Equipment } from '../player/Equipment';
import type { InputState } from '../player/InputState';
import type { SeatState } from '../player/RestSystem';
import { fumbleVelocity } from '../player/stumble';
import type { ItemDefinition } from '../item';
import { pointOf } from '../lab/pour';
import { aimRay } from './aim';
import type { BehaviorDefinition, Hands } from './behaviors';
import {
  heldClearance,
  holdPointOf,
  type LineOfSight,
  type ObjectHolder,
  POUR_AIM,
  POUR_GAP,
  POUR_REACH,
  type SetDownRefusal,
  type SetDownRule,
  type SetDownPose,
  TURN_STEP,
} from './hold';

/** One thing the player can do to a target right now (open, inspect, turn on, ...). */
export interface InteractionAction {
  readonly id: string;
  readonly label: string;
  /** False hides the action. */
  isAvailable(): boolean;
  /** A reason the offered action cannot be done yet (shown, and the attempt refused). */
  blocked?(): string | null;
  /**
   * Offered only while the player holds something (and then instead of the target's ordinary
   * actions): using the held object on the target, e.g. loading a launcher. E performs it
   * instead of dropping.
   */
  readonly withHeld?: boolean;
  /** A left click performs it too, with empty hands (taking a paper, handing one over: Phase Y-5). */
  readonly click?: boolean;
  /**
   * A left click only (with `click`): E and the second key pass it by, to the target's own
   * actions (a part dragged with the mouse held, Phú 2026-11-30).
   */
  readonly clickOnly?: boolean;
  /**
   * An offered action that, while available, is the target's only one: its own actions are hidden
   * and refused (the teacher following: E on an experiment only asks him to explain it).
   */
  readonly exclusive?: boolean;
  /**
   * An empty-hand offer placed after the target's own actions (Phase N11, 2026-12-14): E keeps
   * the target's primary action (e.g. Inspect on a wall board) and G takes this offer.
   */
  readonly afterTarget?: boolean;
  /**
   * Ids of the target's own actions an offer does the work of: not offered beside it while it is
   * available (one press washes the hands: no "turn on the water" as well). They still perform.
   */
  readonly instead?: readonly string[];
  /**
   * A closer look or a slower way to the same thing (its text, its 3D model, the assembly view with a
   * piece in hand): a fist before the camera does not ask about it while E can do its action (handInput.ts).
   */
  readonly extra?: boolean;
  /** Done over and over (a knob turned a step): a fist's choice stays open for the next one. */
  readonly repeats?: boolean;
  perform(): void;
}

/**
 * Anything the player can target. Entities become interactables through their item's
 * behaviours; NPCs or UI-less triggers can register directly through `register`.
 */
export interface Interactable {
  readonly id: string;
  readonly displayName: string;
  /** Box centre and orientation; may be live references that change (physics objects). */
  readonly center: Readonly<Vec3>;
  readonly halfExtents: Readonly<Vec3>;
  readonly rotation: Readonly<Quat>;
  /**
   * Phase N8c: boxes in its frame (centres from `center`, turned by `rotation`). Parts without
   * `actions` replace the whole box (a light gate's U leaves its gap free); parts with `actions`
   * gate those action ids to that sub-box while the body stays targetable for Grab / Inspect.
   */
  readonly parts?: readonly AimPart[];
  /** Bounding sphere radius covering `halfExtents` and any protruding `parts`. */
  readonly boundRadius?: number;
  /** What of it the aim is on, for one target that is many things (a circuit board's part or hole). */
  readonly aimedPart?: string;
  readonly actions: readonly InteractionAction[];
}

/** One box of an interactable's aim (`Interactable.parts`), in its frame. */
export interface AimPart {
  readonly center: Readonly<Vec3>;
  readonly halfExtents: Readonly<Vec3>;
  /** Action ids restricted to this box; absent for a body/shape box. */
  readonly actions?: readonly string[];
}

/**
 * A rule another system plugs in to hold an action back: returns the reason shown to the player,
 * or null to allow it. `entity` is null for interactables that are not world entities. `pressed`:
 * asked by `perform` (the player pressed it), not by a prompt (the HUD asks on every refresh).
 */
export type ActionGuard = (
  entity: WorldEntity | null,
  actionId: string,
  pressed: boolean,
) => string | null;

export interface InteractionSystemDeps {
  state: GameState;
  /** An action acted out is playing (Phase H-3): no other action starts until it ends. */
  busy?: () => boolean;
  /**
   * Acts an allowed action out first when its sequence says when it takes effect (Phase H-3):
   * true if it will be performed then (`perform`), so nothing is performed now.
   */
  defer?: (entityId: string, actionId: string, perform: () => void) => boolean;
  input: InputState;
  events: EventBus<GameEvents>;
  behaviors: Registry<BehaviorDefinition>;
  texts: Texts;
  entityStates: EntityStates;
  equipment: Equipment;
  config: GameConfig;
  log: Logger;
  /** Physics side of holding; without it nothing can be grabbed. */
  holder?: ObjectHolder;
  /** Physics ray queries; without it targets are not checked for occlusion. */
  lineOfSight?: LineOfSight;
  /** Walk-through doors, read by the door behaviour (without it every door is a teleport). */
  doors?: DoorState;
  /** Hinged leaves, read by the openable behaviour (without it they open at any time). */
  hinges?: HingeState;
  /** Seats taken or free, read by the furniture's behaviour (without it every place is free). */
  seats?: SeatState;
  /** Item definitions, for behaviours that read another item's (what the player wears). */
  items: Registry<ItemDefinition>;
}

/** How far (m) a walk-through door's aim box reaches past its leaf: the jamb beside, the header above. */
const DOOR_JAMB_M = 0.1;
const DOOR_HEAD_M = 0.175;
/** A target counts as hidden only if a surface is this much (m) in front of it. */
const OCCLUSION_TOLERANCE = 0.01;
/**
 * How far beside the aim a fist before the camera still takes a thing (the lead's choice of 28/12/2026, to be confirmed by the user), as
 * the cosine of 3°, and how many things are tried there before none is.
 */
const NEAR_COS = Math.cos((3 * Math.PI) / 180);
const NEAR_TRIES = 4;
/** How many boxes the aim goes through to a part on a part (`updateFocus`): `outerIds`' size. */
const MAX_AIM_LEVELS = 3;
/** A held object this far (m) from its hold point for this long (s) is let go (stuck). */
const HOLD_BREAK_DISTANCE = 1;
const HOLD_BREAK_SECONDS = 0.5;
/** How often (s) a held object's see-through copy asks where a set-down would put it. */
const GHOST_EVERY = 0.05;
const ZERO: Readonly<Vec3> = [0, 0, 0];

/** A part that is the target's body (a light gate's U), not only where one of its knobs is. */
const isBody = (part: AimPart): boolean => part.actions === undefined;

type ReleaseReason = GameEvents['ObjectReleased']['reason'];

/**
 * Generic look-at interaction: finds the nearest visible interactable under the crosshair
 * within reach, and performs its first available action on the interact input (the second on
 * the secondary input). New kinds of
 * interaction are new behaviours (see behaviors.ts) — this system never changes for them.
 *
 * It is also the player's hands: it owns what is held (NotHolding ⇄ Holding). While holding,
 * targeting pauses, interact drops (glassware: sets it down at the aim), throw throws and the
 * held pour input tilts glassware; the physics holder moves the body.
 */
export class InteractionSystem implements GameSystem, Hands {
  readonly id = 'interaction';
  private readonly interactables = new Map<string, Interactable>();
  /** World entities behind entity interactables, for guards. */
  private readonly entities = new Map<string, WorldEntity>();
  /** Target boxes of openable entities, moved with their `open` offset. */
  /** Targeting boxes that change while open (an `openBox`), updated in place. */
  private readonly openableBoxes = new Map<
    string,
    { center: Vec3; halfExtents: Vec3; rotation: Quat }
  >();
  private readonly guards: ActionGuard[] = [];
  private readonly offers: ((targetId: string) => InteractionAction | null)[] = [];
  /**
   * Empty-hand 3D inspect window offer (`InspectSystem`): replaces the old text `inspect` action
   * (or fills an empty second slot) on equipment that has an inspect window, while keeping every
   * other secondary action that has no other key.
   */
  private inspectOffer: ((targetId: string) => InteractionAction | null) | null = null;
  /** The tilt (rad) the pour input turns the held object to (none: the input does nothing). */
  private pourTilt: ((held: WorldEntity) => number) | null = null;
  private setDownRule: SetDownRule | null = null;
  private focusedId: string | null = null;
  /** Bitmask of action-scoped `parts` on `focusedId` hit by the aim ray this frame. */
  private focusedPartMask = 0;
  /** Scratch for the aim through an apparatus's box (`updateFocus`). */
  private readonly outerTurn: [number, number, number, number] = [0, 0, 0, 1];
  private readonly inner: Vec3 = [0, 0, 0];
  /** The boxes aimed through this frame (`updateFocus`), outermost first, and how many. */
  private readonly outerIds: (string | null)[] = [null, null, null];
  private outers = 0;
  /** How far along the aim `innerAlong`'s target is met. */
  private innerDistance = 0;
  private held: WorldEntity | null = null;
  private stuckSeconds = 0;
  private readonly subscriptions = new Disposables();
  private readonly eye: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, 0];
  /** The aim bent to a thing beside it (`pickNear`, `session.handAim`), and one box's (scratch). */
  private readonly bent: Vec3 = [0, 0, 0];
  private readonly toward: Vec3 = [0, 0, 0];
  /** A part's centre in the world (`Interactable.parts`), written in place. */
  private readonly partAt: Vec3 = [0, 0, 0];
  private readonly holdTarget: Vec3 = [0, 0, 0];
  /** Where the pour assist holds the spout (`pourGoal`), and a mouth's place (scratch). */
  private readonly spoutGoal: Vec3 = [0, 0, 0];
  private readonly mouth: Vec3 = [0, 0, 0];
  private pouringAt: Readonly<Vec3> | null = null;
  private readonly throwVelocity: Vec3 = [0, 0, 0];
  /** Where a set-down at the aim would put the held object (`setDownGhost`), and when to ask again. */
  private readonly ghost: SetDownPose = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  private ghostShown = false;
  private ghostWait = 0;

  constructor(private readonly deps: InteractionSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    s.add(events.subscribe('EntitySpawned', ({ entity }) => this.registerEntity(entity)));
    s.add(
      events.subscribe('EntityDespawned', ({ entityId }) => {
        if (this.held?.id === entityId) this.release('despawned', ZERO);
        this.unregister(entityId);
      }),
    );
    // Holding never crosses scenes: let go before the old scene is torn down, or as the player
    // walks into a neighbour scene.
    s.add(events.subscribe('SceneLoading', () => this.release('scene-change', ZERO)));
    s.add(events.subscribe('SceneEntered', () => this.release('scene-change', ZERO)));
    s.add(
      events.subscribe('EntityStateChanged', ({ entityId, key }) => {
        if (key === 'open') this.placeOpenable(entityId);
      }),
    );
    // Falling (a slip at a run), the hand opens: a light thing flies on and rolls, a heavy one
    // drops beside (`fumbleVelocity`).
    s.add(
      events.subscribe('PlayerStumbled', ({ kind, facing, speed }) => {
        const held = this.held;
        if (!held) return;
        // Bracing on a bench takes both hands too: what they held is let go (it would otherwise
        // stay in the hand, through the bench top), without a throw.
        if (kind === 'fall') {
          fumbleVelocity(held.item.physical.massKg, facing, speed, this.throwVelocity);
        } else {
          this.throwVelocity[0] = 0;
          this.throwVelocity[1] = 0;
          this.throwVelocity[2] = 0;
        }
        this.release('drop', this.throwVelocity);
      }),
    );
  }

  /** What the player sees a target called, in the current language (its id if unknown). */
  private readonly nameOf = (entityId: string): string =>
    this.interactables.get(entityId)?.displayName ?? entityId;

  register(interactable: Interactable): () => void {
    if (this.interactables.has(interactable.id)) {
      throw new Error(`Interactable "${interactable.id}" is already registered`);
    }
    this.interactables.set(interactable.id, interactable);
    return () => this.unregister(interactable.id);
  }

  /**
   * Adds an offer: an action another system puts first on a target (or null), e.g. asking the
   * teacher to explain the station looked at (Phase Y). Empty hands only. Returns its removal.
   */
  addOffer(offer: (targetId: string) => InteractionAction | null): () => void {
    this.offers.push(offer);
    return () => {
      const index = this.offers.indexOf(offer);
      if (index >= 0) this.offers.splice(index, 1);
    };
  }

  /** Sets the empty-hand 3D inspect offer (`InspectSystem`); returns its removal. */
  setInspectOffer(offer: (targetId: string) => InteractionAction | null): () => void {
    this.inspectOffer = offer;
    return () => {
      if (this.inspectOffer === offer) this.inspectOffer = null;
    };
  }

  /** Whether an exclusive offer stands on `targetId` now (its own actions then hidden). */
  private exclusiveOn(targetId: string): boolean {
    if (this.held !== null) return false;
    for (let i = 0; i < this.offers.length; i++) {
      const action = this.offers[i]?.(targetId) ?? null;
      if (action?.exclusive === true && action.isAvailable()) return true;
    }
    return false;
  }

  /** The offered action `actionId` on `targetId`, if an offer makes it now. */
  private offered(targetId: string, actionId: string): InteractionAction | null {
    const holding = this.held !== null;
    for (const offer of this.offers) {
      const action = offer(targetId);
      // An offer is for empty hands, or (`withHeld`, Phase N8a) for the held object.
      if (action?.id === actionId && (action.withHeld === true) === holding) return action;
    }
    return null;
  }

  /** Adds a rule that can hold actions back with a reason; returns its removal. */
  addGuard(guard: ActionGuard): () => void {
    this.guards.push(guard);
    return () => {
      const index = this.guards.indexOf(guard);
      if (index >= 0) this.guards.splice(index, 1);
    };
  }

  /**
   * Sets what the held `pour` input does: the tilt (rad, about the view's right axis; 0 keeps it
   * upright) a held set-down or upright item is turned to while the input is held, e.g. a
   * container's pour tilt, or its inversion when stoppered. Returns its removal.
   */
  setPourTilt(tilt: (held: WorldEntity) => number): () => void {
    this.pourTilt = tilt;
    return () => {
      if (this.pourTilt === tilt) this.pourTilt = null;
    };
  }

  /** Sets the rule asked before every set-down (it refuses, or commits it); returns its removal. */
  setSetDownRule(rule: SetDownRule): () => void {
    this.setDownRule = rule;
    return () => {
      if (this.setDownRule === rule) this.setDownRule = null;
    };
  }

  /** Why an offered action cannot be done now (its own precondition, then the guards). */
  blockedReason(targetId: string, action: InteractionAction, pressed = false): string | null {
    const own = action.blocked?.() ?? null;
    if (own) return own;
    const entity = this.entities.get(targetId) ?? null;
    for (const guard of this.guards) {
      const reason = guard(entity, action.id, pressed);
      if (reason) return reason;
    }
    return null;
  }

  /** Why a target's own action cannot be done now, or null (also when it is not available). */
  refusal(targetId: string, actionId: string): string | null {
    const action = this.interactables.get(targetId)?.actions.find((a) => a.id === actionId);
    return action?.isAvailable() ? this.blockedReason(targetId, action) : null;
  }

  unregister(id: string): void {
    this.entities.delete(id);
    this.openableBoxes.delete(id);
    if (!this.interactables.delete(id)) return;
    if (this.focusedId === id) this.setFocus(null);
  }

  get count(): number {
    return this.interactables.size;
  }

  get focused(): Interactable | null {
    return this.focusedId === null ? null : (this.interactables.get(this.focusedId) ?? null);
  }

  /** What is aimed at to the part (a knob's box, a board's part or hole): equal only for the same. */
  get focusedPart(): string | null {
    const target = this.focused;
    return target && `${target.id} ${this.focusedPartMask} ${target.aimedPart ?? ''}`;
  }

  /** The action `interact` would perform on a target now, or null if none is available. */
  primaryAction(id: string): InteractionAction | null {
    return this.availableAction(id, 0);
  }

  /** The next available action after the primary one, performed by `secondary`, or null. */
  secondaryAction(id: string): InteractionAction | null {
    const action = this.availableAction(id, 1);
    if (
      this.held === null &&
      this.inspectOffer !== null &&
      !this.exclusiveOn(id) &&
      (action === null || action.id === 'inspect')
    ) {
      const examine = this.inspectOffer(id);
      if (examine?.isAvailable()) return examine;
    }
    return action;
  }

  /**
   * The interactables the held object can be used on now — an action "with held" available and
   * not blocked (fill, deliver, load…), as a prompt would offer it — into `out`; empty while
   * nothing is held. Asked, never decided here: the actions and their guards decide.
   */
  usableTargets(out: string[]): string[] {
    out.length = 0;
    const held = this.held;
    if (!held) return out;
    for (const [id, target] of this.interactables) {
      if (id === held.id) continue;
      for (const action of target.actions) {
        if (action.withHeld !== true || !action.isAvailable()) continue;
        if (this.blockedReason(id, action) === null) {
          out.push(id);
          break;
        }
      }
    }
    return out;
  }

  // ---- Hands --------------------------------------------------------------------------------

  get heldId(): string | null {
    return this.held?.id ?? null;
  }

  /** The held entity (display name, throwable, ...), or null. */
  get heldEntity(): WorldEntity | null {
    return this.held;
  }

  canGrab(entity: WorldEntity): boolean {
    const physical = entity.item.physical;
    return (
      this.held === null &&
      this.deps.holder !== undefined &&
      physical.body === 'dynamic' &&
      physical.massKg <= this.deps.config.player.maxCarryMassKg
    );
  }

  grab(entity: WorldEntity): boolean {
    // A station's piece turns level as it is picked up (owner's feedback 2026-12-04).
    const level = isPiece(entity);
    if (!this.canGrab(entity) || !this.deps.holder?.grab(entity.id, level)) return false;
    this.held = entity;
    this.stuckSeconds = 0;
    this.ghostShown = false;
    this.ghostWait = 0;
    if (this.focusedId !== null) this.setFocus(null);
    this.deps.events.publish('ObjectGrabbed', { entityId: entity.id });
    return true;
  }

  /** Lets go: the object stays where it is and falls under gravity. */
  drop(): boolean {
    return this.release('drop', ZERO);
  }

  /**
   * Picks `entityId` up at once by its own Grab (owner's feedback 2026-12-04: the assembly view's
   * drag starts on a piece): its guards asked as a press asks them, never acted out (the hand does
   * not first reach across the bench). False — a refusal said (`ActionBlocked`) — when it cannot be.
   */
  grabNow(entityId: string): boolean {
    if (this.held) return false;
    const action = this.interactables
      .get(entityId)
      ?.actions.find((a) => a.id === 'grab' && a.withHeld !== true);
    if (!action?.isAvailable()) return false;
    const reason = this.blockedReason(entityId, action, true);
    if (reason) {
      this.deps.events.publish('ActionBlocked', { entityId, actionId: 'grab', reason });
      return false;
    }
    try {
      action.perform();
    } catch (error) {
      this.deps.log.error(`Grab of "${entityId}" failed`, error);
      return false;
    }
    if (this.heldId !== entityId) return false; // (a getter: read after the grab)
    this.deps.events.publish('InteractionPerformed', { entityId, actionId: 'grab' });
    return true;
  }

  /**
   * Sets the held object down at `pose` (world), unchecked: back where it lay before a drag of the
   * assembly view (owner's feedback 2026-12-04). Physics lowers it there; false when nothing is
   * held (or no holder can).
   */
  putDownAt(pose: Readonly<SetDownPose>): boolean {
    const held = this.held;
    if (!held || !this.deps.holder?.setDownAt?.(pose)) return false;
    this.held = null;
    this.stuckSeconds = 0;
    this.pouringAt = null;
    this.deps.events.publish('ObjectReleased', {
      entityId: held.id,
      reason: 'set-down',
      velocity: [0, 0, 0],
    });
    return true;
  }

  /**
   * Sets the held object down at the aim (items whose `physical.handling` is not "free"): physics
   * checks the spot, the set-down rule may refuse or commits it, and the hold ends as physics
   * lowers it there. A refusal keeps it in hand and says why (`ActionBlocked`, `set-down`).
   * `quiet` (a piece held as grabbed): no spot is no refusal — false, nothing said (it is let go).
   */
  setDown(quiet = false): boolean {
    const { holder, events } = this.deps;
    const held = this.held;
    if (!held || !holder) return false;
    const plan = holder.planSetDown();
    if (!plan.ok && quiet) return false;
    const reason = plan.ok
      ? (this.setDownRule?.(held, plan.surfaceId, plan.seat, plan.place) ?? null)
      : this.refusalText(plan.reason);
    if (reason) {
      events.publish('ActionBlocked', { entityId: held.id, actionId: 'set-down', reason });
      return false;
    }
    if (!holder.setDown()) return false;
    this.held = null;
    this.stuckSeconds = 0;
    events.publish('ObjectReleased', {
      entityId: held.id,
      reason: 'set-down',
      velocity: [0, 0, 0],
    });
    return true;
  }

  private refusalText(reason: SetDownRefusal): string {
    const { texts } = this.deps;
    switch (reason) {
      case 'no-surface':
        return texts.ui('hold.noSurface', 'Nothing to set it down on here.');
      case 'not-level':
        return texts.ui('hold.notLevel', 'That surface is not level.');
      case 'no-room':
        return texts.ui('hold.noRoom', 'No room to set it down there.');
      case 'too-far':
        return texts.ui('hold.tooFar', 'Too far: move closer.');
      case 'wrong-seat':
        return texts.ui('hold.wrongSeat', 'That does not go there.');
      case 'taken':
        return texts.ui('hold.placeTaken', 'Another experiment stands there.');
    }
  }

  /**
   * One turn of the mouse wheel (Phase N7, Phú 2026-12-03): a held apparatus or piece (a portable
   * apparatus, or a placement naming its station's `piece`) turns TURN_STEP left (`direction` −1)
   * or right (+1) about the vertical — anything else held leaves the wheel its hotbar use; with
   * empty hands, the apparatus aimed at (a portable one set down: `item.portable`) turns where it
   * stands, unless a guard refuses (`rotate`: its run is running) or it has no room to turn
   * (`ActionBlocked` says why). True when the wheel was taken for a turn (held, or aimed at such an
   * apparatus), even refused; false: the wheel keeps its other use (the hotbar).
   */
  turn(direction: 1 | -1): boolean {
    const { holder, events, texts, state } = this.deps;
    if (state.session.phase !== 'playing' || !holder) return false;
    const rad = -direction * TURN_STEP; // the wheel down (+1) turns it clockwise seen from above
    const held = this.held;
    if (held) {
      if (!held.item.portable && typeof held.params.piece !== 'string') return false;
      holder.turnHeld(rad);
      return true;
    }
    const target = this.focused;
    const entity = target ? this.entities.get(target.id) : undefined;
    if (!entity?.item.portable || entity.item.physical.body !== 'dynamic') return false;
    let reason: string | null = null;
    for (const guard of this.guards) {
      reason = guard(entity, 'rotate', true);
      if (reason) break;
    }
    if (!reason && !holder.turnBody(entity.id, rad)) {
      reason = texts.ui('hold.noRoomToTurn', 'No room to turn it there.');
    }
    if (reason)
      events.publish('ActionBlocked', { entityId: entity.id, actionId: 'rotate', reason });
    return true;
  }

  /**
   * One turn of the wheel on a station's piece lying loose, where it lies (owner's feedback
   * 2026-12-04: a piece dragged in the assembly view is turned before it is let go): as an
   * apparatus set down turns — unless a guard refuses (`rotate`) or it has no room (`ActionBlocked`
   * says why). True when the wheel was taken for it (a piece at rest, empty hands).
   */
  turnLoose(entityId: string, direction: 1 | -1): boolean {
    const { holder, events, texts, state } = this.deps;
    const entity = this.entities.get(entityId);
    if (state.session.phase !== 'playing' || !holder || this.held || !entity) return false;
    if (!isPiece(entity) || entity.item.physical.body !== 'dynamic') return false;
    let reason: string | null = null;
    for (const guard of this.guards) {
      reason = guard(entity, 'rotate', true);
      if (reason) break;
    }
    if (!reason && !holder.turnBody(entity.id, -direction * TURN_STEP)) {
      reason = texts.ui('hold.noRoomToTurn', 'No room to turn it there.');
    }
    if (reason) events.publish('ActionBlocked', { entityId, actionId: 'rotate', reason });
    return true;
  }

  /**
   * What the hands aim at, found again now (the assembly view's drop: the piece just taken into the
   * hands is let go on what the pointer is on, not on what empty hands were on a frame ago).
   */
  aimNow(): void {
    if (this.deps.state.session.phase === 'playing') this.updateFocus();
  }

  /** Hands the held object over (e.g. into an apparatus), at rest; returns it, or null. */
  place(): WorldEntity | null {
    const held = this.held;
    return held && this.release('placed', ZERO) ? held : null;
  }

  /** Throws a throwable held object along the aim; speed = impulse / mass, capped. */
  throw(): boolean {
    const held = this.held;
    if (!held?.item.physical.throwable) return false;
    const { player } = this.deps.state;
    const { throwImpulse, maxThrowSpeed } = this.deps.config.player;
    const speed = Math.min(throwImpulse / held.item.physical.massKg, maxThrowSpeed);
    const v = directionFromYawPitch(player.yaw, player.pitch, this.throwVelocity);
    v[0] *= speed;
    v[1] *= speed;
    v[2] *= speed;
    return this.release('throw', v);
  }

  // ---- Frame --------------------------------------------------------------------------------

  update(dt: number): void {
    const { state, input } = this.deps;
    if (state.session.phase !== 'playing') {
      if (this.focusedId !== null) this.setFocus(null);
      return;
    }
    if (this.deps.busy?.()) {
      // The hands are taken: inputs wait; what is looked at still follows the view.
      this.updateFocus(); // while holding: only what takes the held object
      return;
    }
    if (this.held) {
      this.updateHeld(this.held, dt);
      return;
    }
    // A part a closed hand holds moves while the view stands still: it keeps the focus.
    if (!input.grip) this.updateFocus();
    if (input.wasPressed('interact')) this.interact();
    else if (input.wasPressed('secondary')) this.interact(true);
    else if (input.wasPressed('throw')) this.click();
  }

  /** A left click with empty hands: the focused target's first available action a click does. */
  private click(): boolean {
    const target = this.focused;
    const action = target ? this.clickAction(target.id) : null;
    return target && action ? this.perform(target.id, action.id) : false;
  }

  /** The action a left click would perform on a target now (click-only ones first), or null. */
  clickAction(id: string): InteractionAction | null {
    for (let index = 0; ; index++) {
      const action = this.availableAction(id, index, true);
      if (!action) return null;
      if (action.click) return action;
    }
  }

  /**
   * The click a target's own actions offer with empty hands (a meter's zero screw turned down), or
   * null — not another system's offer put ahead of them (a part's slide): a click on a part that
   * also slides is told from a drag by whether the part moved (HandleSystem).
   */
  ownClickAction(id: string): InteractionAction | null {
    if (this.held !== null) return null;
    const target = this.interactables.get(id);
    if (!target) return null;
    for (const action of target.actions) {
      if (action.withHeld === true || action.click !== true || !action.isAvailable()) continue;
      if (!this.actionAllowed(target, action.id)) continue;
      return action;
    }
    return null;
  }

  /** Performs the focused target's primary (or secondary) action. False when nothing happened. */
  interact(secondary = false): boolean {
    const target = this.focused;
    if (!target) return false;
    const action = secondary ? this.secondaryAction(target.id) : this.primaryAction(target.id);
    return action ? this.perform(target.id, action.id) : false;
  }

  perform(targetId: string, actionId: string): boolean {
    const offered = this.offered(targetId, actionId);
    if (!offered && this.exclusiveOn(targetId)) {
      this.deps.log.debug(`Action "${actionId}" is not offered on "${targetId}" now`);
      return false;
    }
    const inspect =
      this.held === null && !this.exclusiveOn(targetId)
        ? (this.inspectOffer?.(targetId) ?? null)
        : null;
    const target = this.interactables.get(targetId);
    const action =
      offered ??
      (inspect?.id === actionId ? inspect : undefined) ??
      target?.actions.find((a) => a.id === actionId);
    if (!action?.isAvailable()) {
      this.deps.log.warn(`Action "${actionId}" is not available on "${targetId}"`);
      return false;
    }
    const reason = this.blockedReason(targetId, action, true);
    if (reason) {
      this.deps.events.publish('ActionBlocked', { entityId: targetId, actionId, reason });
      return false;
    }
    const commit = () => {
      try {
        action.perform();
      } catch (error) {
        this.deps.log.error(`Action "${actionId}" on "${targetId}" failed`, error);
        return false;
      }
      this.deps.events.publish('InteractionPerformed', { entityId: targetId, actionId });
      return true;
    };
    // Acted out first, it takes effect once the hand is there.
    if (this.deps.defer?.(targetId, actionId, commit)) return true;
    return commit();
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.interactables.clear();
    this.entities.clear();
    this.openableBoxes.clear();
    this.guards.length = 0;
    this.offers.length = 0;
    this.inspectOffer = null;
    this.pourTilt = null;
    this.setDownRule = null;
    this.focusedId = null;
    this.focusedPartMask = 0;
    this.held = null;
  }

  private updateHeld(held: WorldEntity, dt: number): void {
    const { input, state, config } = this.deps;
    this.updateFocus(); // only targets that take the held object (withHeld actions)
    const setsDown = held.item.physical.handling !== 'free';
    // A station's piece held as grabbed is set down at the aim where there is a spot (owner's
    // feedback 2026-12-04: brought and laid by the apparatus, not dropped to tumble), else let go.
    const piece = !setsDown && isPiece(held);
    const assembling = (this.deps.state.session.assembly ?? null) !== null;
    if (input.wasPressed('interact')) {
      const target = this.focused;
      const action = target ? this.primaryAction(target.id) : null;
      // Use the held object on the target if one is offered (a refusal keeps it in hand);
      // glassware is set down at the aim, anything else let go where it is. In the assembly view
      // (Phase N8a) the hands only fit: nothing is set down or let go from there.
      if (target && action) this.perform(target.id, action.id);
      else if (assembling) return;
      else if (setsDown) this.setDown();
      else if (!piece || !this.setDown(true)) this.drop();
      return;
    }
    if (setsDown) {
      const pouring = input.isHeld('pour') && this.pourTilt !== null;
      const tilt = pouring && this.pourTilt ? this.pourTilt(held) : 0;
      this.deps.holder?.setHoldTilt(tilt);
      this.pouringAt = pouring && held.item.container?.pour ? this.mouthAhead(held) : null;
      this.deps.holder?.setSpoutAt(this.pouringAt);
    }
    // Where E would set it down, see-through (a piece too: where it will lie); none in the assembly
    // view, where the hands only fit.
    if (((setsDown && held.item.setDownPreview) || piece) && !assembling) {
      this.ghostWait -= dt;
      if (this.ghostWait <= 0) {
        this.ghostWait = GHOST_EVERY;
        this.ghostShown = this.deps.holder?.previewSetDown(this.ghost) ?? false;
      }
    } else this.ghostShown = false;
    // The target's second use of the held object (Phase N8a: Assemble, a piece in hand).
    if (input.wasPressed('secondary')) {
      const target = this.focused;
      const other = target ? this.secondaryAction(target.id) : null;
      if (target && other) {
        this.perform(target.id, other.id);
        return;
      }
    }
    if (input.wasPressed('throw') && !this.deps.state.session.assembly && this.throw()) return;
    // Held objects cannot pass walls; one left behind (e.g. the player walked away from it
    // through a doorway-sized gap) is let go instead of being dragged forever.
    const clear = heldClearance(config.player.radius, held.item);
    holdPointOf(held.item, state.player, config.player.holdDistance, this.holdTarget, clear);
    const p = held.pose.position;
    const gap = Math.hypot(
      p[0] - this.holdTarget[0],
      p[1] - this.holdTarget[1],
      p[2] - this.holdTarget[2],
    );
    // Reaching to pour, it is meant to be away from the hold point; in the assembly view the hands
    // reach what lies by the apparatus (a piece dragged from the far end of the bench).
    this.stuckSeconds =
      gap > HOLD_BREAK_DISTANCE && !this.pouringAt && !assembling ? this.stuckSeconds + dt : 0;
    if (this.stuckSeconds > HOLD_BREAK_SECONDS) this.release('out-of-reach', ZERO);
  }

  /**
   * Where the pour assist holds the spout now (POUR_GAP over the mouth it reaches for), or null
   * when not pouring at one. The player system leans in towards it.
   */
  get pourGoal(): Readonly<Vec3> | null {
    return this.held ? this.pouringAt : null;
  }

  /**
   * Where the held object would be set down at the aim, for its see-through copy (items with
   * `setDownPreview`), or null: nothing held, not such an item, or no spot there.
   */
  get setDownGhost(): Readonly<SetDownPose> | null {
    return this.held && this.ghostShown ? this.ghost : null;
  }

  /**
   * The spout's goal over the vessel mouth nearest the view (within POUR_AIM of it and POUR_REACH
   * of the eye), other than the held object's own; null if there is none.
   */
  private mouthAhead(held: WorldEntity): Readonly<Vec3> | null {
    const player = this.deps.state.player;
    this.eye[0] = player.position[0];
    this.eye[1] = player.position[1] + player.eyeHeight;
    this.eye[2] = player.position[2];
    directionFromYawPitch(player.yaw, player.pitch, this.dir);
    let best = POUR_AIM;
    let found = false;
    for (const entity of this.entities.values()) {
      const mouth = entity.item.container?.mouth;
      if (!mouth || entity === held) continue;
      pointOf(entity.pose.position, entity.pose.rotation, mouth.center, this.mouth);
      const dx = this.mouth[0] - this.eye[0];
      const dy = this.mouth[1] - this.eye[1];
      const dz = this.mouth[2] - this.eye[2];
      const distance = Math.hypot(dx, dy, dz);
      if (distance > POUR_REACH || distance < 1e-6) continue;
      const cos = (dx * this.dir[0] + dy * this.dir[1] + dz * this.dir[2]) / distance;
      const angle = Math.acos(Math.min(1, cos));
      if (angle >= best) continue;
      best = angle;
      found = true;
      this.spoutGoal[0] = this.mouth[0];
      this.spoutGoal[1] = this.mouth[1] + POUR_GAP;
      this.spoutGoal[2] = this.mouth[2];
    }
    return found ? this.spoutGoal : null;
  }

  private release(reason: ReleaseReason, velocity: Readonly<Vec3>): boolean {
    const held = this.held;
    if (!held) return false;
    this.held = null;
    this.pouringAt = null;
    this.stuckSeconds = 0;
    this.deps.holder?.release(velocity);
    this.deps.events.publish('ObjectReleased', {
      entityId: held.id,
      reason,
      velocity: [velocity[0], velocity[1], velocity[2]],
    });
    return true;
  }

  /**
   * The `index`-th currently available action of a target, in the item's behaviour order —
   * while holding, among the actions for the held object; otherwise among the others.
   */
  private availableAction(id: string, index: number, clicks = false): InteractionAction | null {
    const holding = this.held !== null;
    let seen = 0;
    let instead: readonly string[] | undefined;
    // Offered by another system (empty hands), ahead of the target's own actions; an exclusive
    // one (ask the teacher who follows) is then the only action: the other offers (Assemble, N8)
    // are hidden with the target's own. A click-only one counts for a click alone.
    if (!holding) {
      for (let i = 0; i < this.offers.length; i++) {
        const action = this.offers[i]?.(id) ?? null;
        if (action?.exclusive !== true || action.withHeld === true || !action.isAvailable())
          continue;
        if (action.clickOnly === true && !clicks) continue;
        return index === 0 ? action : null;
      }
      for (let i = 0; i < this.offers.length; i++) {
        const action = this.offers[i]?.(id) ?? null;
        if (!action?.isAvailable() || action.withHeld === true || action.afterTarget === true) {
          continue;
        }
        if (action.clickOnly === true && !clicks) continue;
        instead ??= action.instead;
        if (seen++ === index) return action;
      }
    }
    const target = this.interactables.get(id);
    for (const action of target?.actions ?? []) {
      if ((action.withHeld === true) !== holding || !action.isAvailable()) continue;
      if (instead?.includes(action.id)) continue;
      if (action.clickOnly === true && !clicks) continue;
      if (target && !this.actionAllowed(target, action.id)) continue;
      if (seen++ === index) return action;
    }
    // Empty-hand offers marked `afterTarget` (Phase N11, 2026-12-14): offered after the target's
    // own actions so primary E is preserved and G picks them up.
    if (!holding) {
      for (let i = 0; i < this.offers.length; i++) {
        const action = this.offers[i]?.(id) ?? null;
        if (action?.afterTarget !== true || action.withHeld === true || !action.isAvailable()) {
          continue;
        }
        if (action.clickOnly === true && !clicks) continue;
        if (seen++ === index) return action;
      }
    }
    // Offered for the held object (`withHeld`, Phase N8a: Assemble with a piece in hand), after
    // the target's own uses of it: E keeps using it there, the second key takes the offer.
    if (holding) {
      for (let i = 0; i < this.offers.length; i++) {
        const action = this.offers[i]?.(id) ?? null;
        if (action?.withHeld !== true || !action.isAvailable()) continue;
        if (action.clickOnly === true && !clicks) continue;
        if (seen++ === index) return action;
      }
    }
    return null;
  }

  private hasAction(target: Interactable): boolean {
    return this.availableAction(target.id, 0) !== null;
  }

  private registerEntity(entity: WorldEntity): void {
    if (entity.item.interactions.length === 0) return;
    const { behaviors, events, entityStates, equipment, texts, log } = this.deps;
    const actions: InteractionAction[] = [];
    for (const behaviorId of entity.item.interactions) {
      const behavior = behaviors.tryGet(behaviorId);
      // A placement's translations of its text parameters travel with them (e.g. a label).
      const params = behavior?.params.safeParse(
        entity.vi ? { ...entity.params, vi: entity.vi } : entity.params,
      );
      if (!behavior || !params?.success) {
        // Content is validated at load, so this only happens for entities spawned at runtime.
        log.error(`Entity "${entity.id}": behaviour "${behaviorId}" is unknown or misconfigured`);
        continue;
      }
      const { doors, hinges, seats } = this.deps;
      actions.push(
        ...behavior.createActions(
          {
            entity,
            events,
            entityStates,
            hands: this,
            equipment,
            texts,
            doors,
            hinges,
            seats,
            nameOf: this.nameOf,
            itemOf: (itemId) => this.deps.items.tryGet(itemId),
          },
          params.data,
        ),
      );
    }
    const [w, h, d] = entity.item.visual.size;
    // An openable object with an open box (the PPE cabinet) is targeted by that box while open.
    let center: Vec3 = entity.pose.position;
    let rotation: Quat = entity.pose.rotation;
    const halfExtents: Vec3 = [w / 2, h / 2, d / 2];
    // ...and a hinged one without (the washroom door) by its leaf, swung open (UX3.1).
    if (entity.item.visual.openBox || entity.item.hinged) {
      center = [...entity.pose.position];
      rotation = [...entity.pose.rotation];
      this.openableBoxes.set(entity.id, { center, halfExtents, rotation });
    }
    const { door } = entity.item;
    if (door) {
      // A walk-through leaf is aimed at by its whole door: the leaf where it stands closed, the
      // pocket it slides into (+x), the jamb it closes against and the header over its track — so
      // the leaf, its pull or its frame answer, closed, sliding or open (UX3.1).
      const shift = rotate(
        entity.pose.rotation,
        [(door.travel - DOOR_JAMB_M) / 2, DOOR_HEAD_M / 2, 0],
        [0, 0, 0],
      );
      center = [0, 1, 2].map((i) => (entity.pose.position[i] ?? 0) + (shift[i] ?? 0)) as Vec3;
      halfExtents[0] = (w + door.travel + DOOR_JAMB_M) / 2;
      halfExtents[1] = (h + DOOR_HEAD_M) / 2;
    }
    this.entities.set(entity.id, entity);
    // Phase N8c: aimed at by its parts (a light gate's U, or action-scoped knob/screw/switch
    // boxes), unless a door or an open box says where.
    const { aimBoxes } = entity.item;
    const parts =
      aimBoxes && !door && !entity.item.visual.openBox && !entity.item.hinged
        ? aimBoxes.map(({ center: at, size, actions: boxActions }): AimPart => ({
            center: at,
            halfExtents: [size[0] / 2, size[1] / 2, size[2] / 2],
            ...(boxActions && { actions: boxActions }),
          }))
        : undefined;
    let boundRadius: number | undefined;
    if (parts) {
      let radius = Math.hypot(halfExtents[0], halfExtents[1], halfExtents[2]);
      for (const p of parts) {
        const pr =
          Math.hypot(p.center[0], p.center[1], p.center[2]) +
          Math.hypot(p.halfExtents[0], p.halfExtents[1], p.halfExtents[2]);
        if (pr > radius) radius = pr;
      }
      boundRadius = radius;
    }
    this.register({
      id: entity.id,
      get displayName() {
        return texts.of(entity.item, 'displayName');
      },
      // Live references: a moving physics object stays targetable where it actually is.
      center,
      halfExtents,
      rotation,
      ...(parts && boundRadius !== undefined && { parts, boundRadius }),
      actions,
    });
    this.placeOpenable(entity.id); // it may already be open (restored from a save)
  }

  private placeOpenable(entityId: string): void {
    const box = this.openableBoxes.get(entityId);
    const entity = this.entities.get(entityId);
    if (!box || !entity) return;
    const { openBox } = entity.item.visual;
    const { hinged } = entity.item;
    const open = this.deps.entityStates.get(entityId, 'open') === true;
    const leaf = hinged?.leaves[0];
    if (open && !openBox && hinged && leaf) {
      const q = entity.pose.rotation;
      const yaw = 2 * Math.atan2(q[1], q[3]); // a placement turns about +y only
      const widest = (hinged.angleDeg * Math.PI) / 180;
      const turned = leafPose(entity.pose.position, yaw, leaf, leaf.opens * widest, box.center);
      for (let i = 0; i < 3; i++) box.halfExtents[i] = (leaf.size[i] ?? 0) / 2;
      box.rotation[0] = 0;
      box.rotation[1] = Math.sin(turned / 2);
      box.rotation[2] = 0;
      box.rotation[3] = Math.cos(turned / 2);
      return;
    }
    const shift = open && openBox ? rotate(entity.pose.rotation, openBox.center, [0, 0, 0]) : ZERO;
    const size = open && openBox ? openBox.size : entity.item.visual.size;
    for (let i = 0; i < 4; i++) box.rotation[i] = entity.pose.rotation[i] ?? 0;
    for (let i = 0; i < 3; i++) {
      box.center[i] = (entity.pose.position[i] ?? 0) + (shift[i] ?? 0);
      box.halfExtents[i] = (size[i] ?? 0) / 2;
    }
  }

  private updateFocus(): void {
    const { state, input } = this.deps;
    // The eye's view, or the mouse's ray through the assembly view (Phase N8a); on no 3D view, none.
    if (state.session.handAim) state.session.handAim = null;
    if (!aimRay(state, this.eye, this.dir)) {
      if (this.focusedId !== null) this.setFocus(null);
      return;
    }
    let bestId = this.pick();
    if (input.handsOn && !state.session.aim && !this.usable(bestId)) {
      bestId = this.pickNear() ?? bestId;
    }
    const best = bestId !== null ? (this.interactables.get(bestId) ?? null) : null;
    const nextMask = best?.parts ? this.hitActionMask(best, best.parts) : 0;
    if (bestId !== this.focusedId) {
      this.focusedPartMask = nextMask;
      this.setFocus(bestId);
    } else if (nextMask !== this.focusedPartMask) {
      this.focusedPartMask = nextMask;
      if (bestId !== null) this.deps.events.publish('InteractionPartChanged', { entityId: bestId });
    }
  }

  /**
   * The usable thing nearest the aim within 3° that is seen and in reach, or null: found as if the
   * eye looked straight at it (`dir` and `session.handAim` are then that ray), so whatever hides a
   * thing from the aim hides it here too.
   */
  private pickNear(): string | null {
    const { session } = this.deps.state;
    // What the aim itself meets was asked already.
    let past = 1;
    for (let n = 0; n < NEAR_TRIES; n++) {
      let best = NEAR_COS;
      let found = false;
      for (const target of this.interactables.values()) {
        const { center, halfExtents, rotation, parts } = target;
        const dx = center[0] - this.eye[0];
        const dy = center[1] - this.eye[1];
        const dz = center[2] - this.eye[2];
        const within =
          this.deps.config.player.reach +
          (target.boundRadius ?? Math.hypot(halfExtents[0], halfExtents[1], halfExtents[2]));
        if (dx * dx + dy * dy + dz * dz > within * within || target.id === this.held?.id) continue;
        // All that `rayTarget` meets: its parts and, unless they are its body, the box of its body.
        const boxes = parts?.length ?? 0;
        for (let i = parts?.some(isBody) ? 0 : -1; i < boxes; i++) {
          const part = parts?.[i];
          if (part) this.placePart(target, part);
          const cos = nearBox(
            this.eye,
            this.dir,
            part ? this.partAt : center,
            part ? part.halfExtents : halfExtents,
            rotation,
            this.toward,
            NEAR_COS,
          );
          if (cos <= best || cos >= past) continue;
          best = cos;
          found = true;
          for (let k = 0; k < 3; k++) this.bent[k] = this.toward[k] ?? 0;
        }
      }
      if (!found) break;
      past = best;
      session.handAim = this.bent;
      aimRay(this.deps.state, this.eye, this.dir);
      const id = this.pick();
      if (this.usable(id)) return id;
      session.handAim = null;
      aimRay(this.deps.state, this.eye, this.dir);
    }
    return null;
  }

  /** Whether there is something to do with a target the ray meets, more than to look closer. */
  private usable(id: string | null): boolean {
    const target = id === null ? undefined : this.interactables.get(id);
    if (!target) return false;
    // Asked as if it were aimed at already: a knob's actions count only where the ray meets the knob.
    const { focusedId, focusedPartMask } = this;
    this.focusedId = target.id;
    this.focusedPartMask = target.parts ? this.hitActionMask(target, target.parts) : 0;
    let found = false;
    for (let index = 0; !found; index++) {
      const action = this.availableAction(target.id, index, true);
      if (!action) break;
      if (action.extra === true) continue;
      found = this.held === null || this.blockedReason(target.id, action) === null;
    }
    this.focusedId = focusedId;
    this.focusedPartMask = focusedPartMask;
    return found;
  }

  /** The target the ray (`eye`, `dir`) meets first, or null. */
  private pick(): string | null {
    // shortcut: linear scan of the loaded scene; add a per-room spatial index when scenes
    // hold several thousand interactables.
    let bestId: string | null = null;
    let bestDistance = this.deps.config.player.reach;
    const holding = this.held !== null;
    for (const target of this.interactables.values()) {
      // Out of reach whatever its turn (its centre farther than the reach and its half-diagonal):
      // most of a lab's targets, left out before the ray's test (Phase K, ~0.15 ms a frame).
      const { center, halfExtents } = target;
      const dx = center[0] - this.eye[0];
      const dy = center[1] - this.eye[1];
      const dz = center[2] - this.eye[2];
      const within =
        bestDistance +
        (target.boundRadius ??
          Math.sqrt(
            halfExtents[0] * halfExtents[0] +
              halfExtents[1] * halfExtents[1] +
              halfExtents[2] * halfExtents[2],
          )) +
        1e-6;
      if (dx * dx + dy * dy + dz * dz > within * within) continue;
      // While holding, only targets with an action for the held object (never the object).
      if (holding && (target.id === this.held?.id || !this.hasAction(target))) continue;
      const distance = this.rayTarget(target);
      if (distance !== null && distance <= bestDistance) {
        bestDistance = distance;
        bestId = target.id;
      }
    }
    // A part on an apparatus or in an open store (a piece fitted on its mount, a slot of a rack's
    // cradle) is aimed at through that box: what is on it is nearer the hand than its box. Again
    // from that part (a mass on a hanger on the lever), a few levels down.
    this.outers = 0;
    for (let level = 0; bestId !== null && level < MAX_AIM_LEVELS; level++) {
      const inner = this.innerAlong(bestId, holding);
      if (inner === null) break;
      this.outerIds[this.outers++] = bestId;
      bestId = inner;
      bestDistance = this.innerDistance;
    }
    // One physics ray: a wall, bench or other solid in front of the target hides it (not the
    // apparatus it was aimed through).
    if (bestId !== null && this.deps.lineOfSight) {
      const hit = this.deps.lineOfSight.castRay(this.eye, this.dir, bestDistance);
      if (
        hit &&
        hit.entityId !== bestId &&
        !this.aimedThrough(hit.entityId) &&
        hit.distance < bestDistance - OCCLUSION_TOLERANCE
      ) {
        bestId = null;
      }
    }
    return bestId;
  }

  /**
   * The nearest target along the aim on `outerId` (an apparatus with mounts, an open store), or
   * null; its distance in `innerDistance`. On it: fitted on one of its mounts (entity state
   * `mount`), or smaller than it with its centre inside its box (a store's slot on its cradle, a
   * part on a board). Never what it stands on or beside (the bench under it, the track under a
   * glider, the light gate past it).
   */
  private innerAlong(outerId: string, holding: boolean): string | null {
    const outer = this.interactables.get(outerId);
    const item = this.entities.get(outerId)?.item;
    if (!outer || !item || (item.storage === undefined && (item.mounts?.length ?? 0) === 0)) {
      return null;
    }
    const q = outer.rotation;
    this.outerTurn[0] = -q[0];
    this.outerTurn[1] = -q[1];
    this.outerTurn[2] = -q[2];
    this.outerTurn[3] = q[3];
    const [ox, oy, oz] = outer.halfExtents;
    const outerVolume = ox * oy * oz;
    let innerId: string | null = null;
    this.innerDistance = this.deps.config.player.reach;
    for (const target of this.interactables.values()) {
      if (target === outer) continue;
      // Out of reach whatever its turn, as in updateFocus: the ray cannot meet it nearer than the
      // nearest yet (its centre's distance less its bounding radius). Same result, no ray test.
      const { center, halfExtents } = target;
      const dx = center[0] - this.eye[0];
      const dy = center[1] - this.eye[1];
      const dz = center[2] - this.eye[2];
      const within =
        this.innerDistance +
        (target.boundRadius ??
          Math.sqrt(
            halfExtents[0] * halfExtents[0] +
              halfExtents[1] * halfExtents[1] +
              halfExtents[2] * halfExtents[2],
          )) +
        1e-6;
      if (dx * dx + dy * dy + dz * dz > within * within) continue;
      if (holding && (target.id === this.held?.id || !this.hasAction(target))) continue;
      let on = this.fittedOn(target.id, outerId);
      if (!on) {
        const [hx, hy, hz] = target.halfExtents;
        this.inner[0] = target.center[0] - outer.center[0];
        this.inner[1] = target.center[1] - outer.center[1];
        this.inner[2] = target.center[2] - outer.center[2];
        rotate(this.outerTurn, this.inner, this.inner);
        on =
          hx * hy * hz < outerVolume &&
          Math.abs(this.inner[0]) <= ox &&
          Math.abs(this.inner[1]) <= oy &&
          Math.abs(this.inner[2]) <= oz;
      }
      const distance = this.rayTarget(target);
      if (distance === null || distance > this.innerDistance) continue;
      // A piece fitted on a piece fitted on it (balance 2 on the ring clamp on the force board,
      // GPU e2e 2026-12-04): where it stands over this box, the piece it is on may not be met to
      // go on from, so it counts as on this one too. Looked for only for what the aim meets.
      if (!on && !this.fittedOnPieceOf(target.id, outerId)) continue;
      this.innerDistance = distance;
      innerId = target.id;
    }
    return innerId;
  }

  /** Whether entity `id` is fitted on a piece fitted on `holderId` (no allocation). */
  private fittedOnPieceOf(id: string, holderId: string): boolean {
    for (const piece of this.interactables.values()) {
      if (piece.id !== id && this.fittedOn(id, piece.id) && this.fittedOn(piece.id, holderId)) {
        return true;
      }
    }
    return false;
  }

  /** Whether entity `id` is fitted on one of `holderId`'s mounts ("<holder>/<mount>"; no allocation). */
  private fittedOn(id: string, holderId: string): boolean {
    const mount = this.deps.entityStates.get(id, 'mount');
    return (
      typeof mount === 'string' &&
      mount.length > holderId.length + 1 &&
      mount.charCodeAt(holderId.length) === 47 && // '/'
      mount.startsWith(holderId)
    );
  }

  /** Whether the aim went through `id`'s box this frame to a part on it (`updateFocus`). */
  private aimedThrough(id: string | null): boolean {
    for (let i = 0; i < this.outers; i++) if (this.outerIds[i] === id) return true;
    return false;
  }

  /** Whether `actionId` on `target` is allowed by the part aimed at now. */
  private actionAllowed(target: Interactable, actionId: string): boolean {
    const parts = target.parts;
    if (!parts) return true;
    let restricted = false;
    let matched = false;
    for (let i = 0; i < parts.length; i++) {
      const actions = parts[i]?.actions;
      if (!actions || !actions.includes(actionId)) continue;
      restricted = true;
      if ((this.focusedPartMask & (1 << i)) !== 0) matched = true;
    }
    if (!restricted) return true;
    // Unfocused targets queried or acted on directly (e.g. unit tests without aiming) are not gated.
    if (target.id !== this.focusedId) return true;
    return matched;
  }

  /** How far along the aim `target` is met: its body boxes, or its visual box plus protruding action boxes. */
  private rayTarget(target: Interactable): number | null {
    const parts = target.parts;
    if (!parts)
      return rayBox(this.eye, this.dir, target.center, target.halfExtents, target.rotation);
    const partD = this.partsAlong(target, parts);
    if (parts.some(isBody)) return partD;
    const bodyD = rayBox(this.eye, this.dir, target.center, target.halfExtents, target.rotation);
    if (bodyD === null) return partD;
    if (partD === null) return bodyD;
    return partD < bodyD ? partD : bodyD;
  }

  /** World centre of `part` on `target`, written into `this.partAt` (no allocation). */
  private placePart(target: Interactable, part: AimPart): void {
    const [qx, qy, qz, qw] = target.rotation;
    const [vx, vy, vz] = part.center;
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    this.partAt[0] = target.center[0] + vx + qw * tx + (qy * tz - qz * ty);
    this.partAt[1] = target.center[1] + vy + qw * ty + (qz * tx - qx * tz);
    this.partAt[2] = target.center[2] + vz + qw * tz + (qx * ty - qy * tx);
  }

  /** Bitmask of action-scoped `parts` on `target` hit by the aim ray (nearest hit wins; no allocation). */
  private hitActionMask(target: Interactable, parts: readonly AimPart[]): number {
    let bestD = Infinity;
    let hits = 0;
    let singleMask = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part?.actions) continue;
      this.placePart(target, part);
      const d = rayBox(this.eye, this.dir, this.partAt, part.halfExtents, target.rotation);
      if (d === null) continue;
      hits++;
      singleMask = 1 << i;
      if (d < bestD) bestD = d;
    }
    if (hits === 0) return 0;
    if (hits === 1) return singleMask;
    let mask = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part?.actions) continue;
      this.placePart(target, part);
      const d = rayBox(this.eye, this.dir, this.partAt, part.halfExtents, target.rotation);
      if (d !== null && d <= bestD + 0.01) mask |= 1 << i;
    }
    return mask;
  }

  /** How far along the aim the nearest of a target's parts is met, or null (no allocation). */
  private partsAlong(target: Interactable, parts: readonly AimPart[]): number | null {
    let best: number | null = null;
    for (const part of parts) {
      this.placePart(target, part);
      const d = rayBox(this.eye, this.dir, this.partAt, part.halfExtents, target.rotation);
      if (d !== null && (best === null || d < best)) best = d;
    }
    return best;
  }

  private setFocus(id: string | null): void {
    this.focusedId = id;
    if (id === null) this.focusedPartMask = 0;
    this.deps.events.publish('InteractionFocusChanged', { entityId: id });
  }
}

/** A station's piece (a placement naming its `piece`): fetched from a cabinet, fitted by hand. */
function isPiece(entity: WorldEntity): boolean {
  return typeof entity.params.piece === 'string';
}
