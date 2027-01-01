import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Logger } from '../../core/Logger';
import { type Quat, quatFromYaw, rayBox, rotate, type Vec3 } from '../../core/math';
import { KNOB_PULL_S } from '../action/reach';
import { steadyTowards, type TwoHandSocket } from '../action/twoHand';
import { BENCH_PIECE_POSES, type PiecePose } from './benchPiecePoses';
import type { GameSystem } from '../../core/SystemRunner';
import type {
  ContainerAction,
  ExperimentCommandName,
  GameEvents,
  PieceAction,
} from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import {
  type ExperimentDefinition,
  type ExperimentMilestone,
  MOUNTING,
  type SetupStep,
  WIRING,
} from '../../simulation/experiment';
import type { ExperimentSession, RunCheck, SessionState } from '../../simulation/ExperimentSession';
import type { ExperimentSystem } from '../../simulation/ExperimentSystem';
import type { RunRecord } from '../../simulation/RunRecord';
import {
  type ContainerState,
  containerOf,
  toUl,
  totalUl,
  transfer,
  UL_PER_ML,
} from '../../simulation/liquid';
import type { EntityStates, EntityStateValue } from '../../world/EntityStates';
import type { RoomDefinition } from '../../world/definitions';
import type { World, WorldEntity } from '../../world/World';
import {
  type BoardSpec,
  type BoardState,
  type PartSpec,
  rangeResolution,
  rheostatOhms,
} from '../circuit/board';
import { partShorted, type SupplyLoop, supplyLoop } from '../circuit/loop';
import {
  type PlaceTaken,
  type PoseDriver,
  type SetDownRule,
  type SlotSnap,
  WORK_SNAP_M,
} from '../interaction/hold';
import type { ActionGuard, InteractionAction } from '../interaction/InteractionSystem';
import type { ContainerDefinition, ItemDefinition } from '../item';
import { pointOf } from '../lab/pour';
import type { LiquidRules } from '../lab/LiquidSystem';
import {
  adjusted as withinTolerance,
  type Mount,
  mountedPose,
  mountLine,
  mountFor,
  type Offered,
  offered,
  SERVES_KEY,
  SERVES_MATERIAL_KEY,
  SERVES_PIECE_KEY,
  socketCentre,
  startOf,
  turned,
} from './assembly';
import {
  FINISH_KEY,
  FINISH_WRONG_KEY,
  FIT_KEY,
  FIT_TURN_KEY,
  type FinishAction,
  type FitData,
  type FitMistake,
  type FitRefusal,
  fitVerdict,
  finishLeft,
  nextFinish,
  wrapAngle,
} from './fitting';
import { aimRay } from '../interaction/aim';
import { inferAttachKind } from './assemblyOrder';
import { headingOf } from '../interaction/hold';
import {
  atLevel,
  isGround,
  type Landing,
  LEVEL_TOLERANCE_M,
  measureLanding,
  touchPoint,
} from '../../simulation/landing';
import type { FlightSensor } from './flight';
import { emptyFootprint, type Footprint, footprintDistanceSq, footprintInto } from './footprint';
import { guideMilestones, runPieceOf, stepsBeforeRun } from './guideCard';
import { type BenchHandle, nearestSetting } from './HandleSystem';
import { pendingBeforeRun, setupRefusal, stepApplies } from './setupGate';
import { CABINET_PARAM, parseShelf, SHELF_PARAM } from '../storage/stock';
import { isNear, NEAR_M } from './nearby';
import {
  computeStagingLayout,
  GUIDE_SLOT_SNAP_M,
  SLOT_SETTLE_M,
  SLOT_SNAP_M,
  SLOT_SURFACE_TOLERANCE_M,
  slotWorldPose,
  STAGED_KEY,
  type StationFrame,
  toFrameLocal,
  type WorldStagingSlot,
} from './stationLayout';
import {
  AT_WORK_KEY,
  baseOf,
  ON_TOP_TOLERANCE_M,
  topOf,
  workPoint,
  workPositionOf,
} from './workPositions';

/** What `StationSystem.refusal` answers for: a station command, or opening its workspace. */
export type StationCommand = ExperimentCommandName | 'open-workspace';

/** What a station needs from the player's hands (implemented by the interaction system). */
export interface StationHands {
  readonly heldEntity: WorldEntity | null;
  place(): WorldEntity | null;
  grab(entity: WorldEntity): boolean;
}

export interface StationSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  entityStates: EntityStates;
  experiments: ExperimentSystem;
  hands: StationHands;
  /** Physics side: takes a projectile out of the simulation while the experiment moves it. */
  driver: PoseDriver;
  /** Physics side of a launched ball (D2): what its flight meets, its hand-back, its touches. */
  flight: FlightSensor;
  guards: {
    addGuard(guard: ActionGuard): () => void;
    /** Empty-hand offers on targets (Phase N11, 2026-12-14: Reset station on wall boards). */
    addOffer?(offer: (targetId: string) => InteractionAction | null): () => void;
    /** Where the physical lab's set-down rule plugs in (the interaction system). */
    setSetDownRule?(rule: SetDownRule): () => void;
  };
  texts: Texts;
  log: Logger;
  /** Where a container's placement puts it (session frame): `clear` and a carry out of the lab. */
  homes?: { home(entityId: string, position: Vec3, rotation: Quat): boolean };
  /** Whether a body is at rest (physics): a seated container knocked off is noticed when it is. */
  bodies?: { body(entityId: string): { readonly sleeping: boolean } | null };
  /**
   * The name of another player in the room who works a station (Phase M, `game.peers`), or null:
   * this player's own commands to it are refused while they do.
   */
  lockedBy?: (stationId: string) => string | null;
  /**
   * The circuit boards (Phase N, ohms-law by hand: the circuit system): a station whose workspace
   * has a `circuit` reads its board's parts and leads from here and sets its supply's voltage.
   */
  circuits?: StationCircuits;
  /**
   * Shelf stock (Phase N11, 2026-12-14): `resetStation` returns every loose, fitted or plugged
   * piece of a station to its own shelf slot.
   */
  stock?: {
    slotOf(entityId: string): unknown;
    isStored(entityId: string): boolean;
    restore(entityId: string): boolean;
  };
  /**
   * Where the rules plug in that tell physics a bench's work position has another apparatus on it
   * (Phase N7) and where a held workspace piece snaps to its station's fixed staging slot.
   */
  places?: {
    setPlaceRule(rule: PlaceTaken): () => void;
    setSlotSnapper?(snap: SlotSnap): () => void;
    /** Phase N8e: what reads a station's setting (°) for the solid boards that turn with it. */
    setTiltRule?(
      rule: (entityId: string, parameter: string) => number,
      /** Where a piece fitted on the station is along its mount (m), NaN while it is not fitted. */
      fitted?: (entityId: string, piece: string) => number,
    ): () => void;
  };
  /**
   * Item definitions (Phase N8a): a socket's box is that of the piece it is for, which may be in
   * its store (no entity). Absent: a socket is a small box at its mount.
   */
  itemOf?: (id: string) => ItemDefinition | undefined;
  /**
   * Active guided `place.<piece>` step (experiment id + workspace piece id), or null when no
   * guide place step is active: gives only that glowing slot a slightly wider snap radius.
   */
  guidedPlace?: () => { readonly experimentId: string; readonly piece: string } | null;
  /** Whether an experiment is parked (`planned`): refused everywhere. */
  isPlanned?: (experimentId: string) => boolean;
}

/**
 * A socket of a station's apparatus fitted in detail (Phase N8a): a mount a step with `fit` puts a
 * piece on, or one such a piece may go on wrongly — where it is, the box of the piece it is for,
 * that piece's name, and what is fitted on it now.
 */
export interface FitSocket {
  readonly holder: WorldEntity;
  readonly mount: Mount;
  /** The box (m) of the piece it is for, in the holder's frame, centred on `at`. */
  readonly size: Readonly<Vec3>;
  /** Phase N8b: its centre in the holder's frame: the mount moved to its slide's start. */
  readonly at: Readonly<Vec3>;
  /** The workspace piece it is for, or null (a place a piece goes on only wrongly). */
  readonly piece: string | null;
  /** That piece's name (its workspace label), or ''. */
  readonly label: string;
  /** The entity fitted on it now, or null. */
  readonly occupant: string | null;
  /**
   * A placed piece that is the piece it is for (its entity id, spawned or still in its store) and
   * its item, or null: what the completed model shows there.
   */
  readonly placed: { readonly entityId: string; readonly item: ItemDefinition | null } | null;
}

/**
 * A socket a piece is dropped on in the assembly view (owner's feedback 2026-12-04,
 * `StationSystem.dropSockets`): every mounting step's, fitted in detail or not.
 */
export interface DropSocket extends FitSocket {
  /** Its step fits in detail (`fit`: a right way round, a wrong place it may go on). */
  readonly detailed: boolean;
  /** The step that puts a piece there. */
  readonly step: string;
}

/** A loose piece by an apparatus (`StationSystem.loosePieces`), and what it could be there. */
export interface LoosePiece {
  readonly entityId: string;
  readonly item: ItemDefinition;
  /** The workspace pieces of that station it could be now (none: it does not belong there now). */
  readonly pieces: readonly string[];
}

/** Where a workspace piece is now (`StationSystem.findPiece`). */
export interface PieceWhere {
  readonly at: 'fitted' | 'hand' | 'near' | 'away' | 'stored';
  readonly entityId: string | null;
}

/** Where a piece is kept: its store's name and its shelf ("C1"). */
export interface KeptAt {
  readonly store: string;
  readonly shelf: string;
}

/** A drop's outcome before it is made (`StationSystem.fitPreview`). */
export type FitPreview =
  { readonly ok: true; readonly wrong: boolean } | { readonly ok: false; readonly reason: string };

/** A fitted piece's detailed fit (Phase N8a, `StationSystem.fitState`). */
export interface FitState {
  readonly fit: FitData;
  /** Null: fitted right. */
  readonly mistake: FitMistake | null;
  /** Finishing actions still to do, and the next of them (null: finished). */
  readonly left: number;
  readonly next: FinishAction | null;
  /** Phase N8b: the finishing actions done the wrong way (`FinishAction.wrong`), done ones only. */
  readonly wrong: readonly FinishAction[];
}

/** What a station needs from the circuit system (its boards are that system's, never copied). */
export interface StationCircuits {
  board(entityId: string): { readonly spec: BoardSpec; readonly state: BoardState } | undefined;
  partSpec(itemId: string): PartSpec | undefined;
  setSupply(boardId: string, volts: number): void;
  clearBoard?(boardId: string, isStocked?: (entityId: string) => boolean): readonly string[];
}

/**
 * A station's circuit as last read (Phase N): its fitted board, the supply's loop it makes, whether
 * the load's resistors gave settings the station takes, and whether the switch that is RUN is
 * closed (to tell when the hand closes or opens it). Phase N4: what each part on the board is at
 * this station (`roles`, by its index on the board): a part is interchangeable, as a piece fitted
 * on a mount is — another station's ammeter plugged into this board is this station's ammeter.
 */
interface Wired {
  board: string | null;
  loop: SupplyLoop | null;
  loadOk: boolean;
  closed: boolean;
  roles: (PartRole | null)[];
}

/**
 * Entity state of a part on a board (Phase N4): the charge a stopped run left in it (1) or none
 * (0, absent) — read by an adjustment `of: "charge"`, so the key is that name.
 */
const CHARGE_KEY = 'charge';

/** What a part on a station's board is there (Phase N4): its workspace piece and material. */
interface PartRole {
  readonly piece: string;
  readonly material: string | null;
}

/** Clearance (m) a predicted motion must keep from walls, floor and ceiling. */
const MARGIN = 0.3;
/** Clearance (m) a pendulum bob keeps above the floor at the bottom of its swing. */
const FLOOR_GAP = 0.05;
const X_AXIS: Vec3 = [1, 0, 0];
const Y_AXIS: Vec3 = [0, 1, 0];
const Z_AXIS: Vec3 = [0, 0, 1];
const DOWN: Vec3 = [0, -1, 0];
const DEG = Math.PI / 180;
/** AFFORDANCE: half the length (m) of the launcher's fork along the barrel, where a steadying palm rests. */
const FORK_HALF_LENGTH = 0.1;
/**
 * AFFORDANCE: a piece fitted by both hands comes in from above and this much (per unit up) from the
 * player's side.
 */
const FIT_SIDE = 0.75;
/** A ball handed to physics that has not touched the ground in this long (s) is given up. */
const FALL_LIMIT_S = 10;

interface StationBase {
  readonly id: string; // the apparatus entity id, also its session id
  readonly entity: WorldEntity;
  readonly session: ExperimentSession;
}

/**
 * A projectile launcher (D2: a piece carried and set down anywhere): a ball is loaded, launched
 * from where the launcher stands, flown by the model until it meets anything, then handed to
 * physics; where it first touches the ground is measured from the launcher's foot.
 */
interface LauncherStation extends StationBase {
  readonly kind: 'launcher';
  /** The launch point in the item's frame (from its base centre; +x the launch direction). */
  readonly muzzle: Readonly<Vec3>;
  /** Where the ball's centre is at launch (world), as the launcher stood when last aimed. */
  readonly launch: Vec3;
  /** Horizontal unit vector of the model's x axis (world), as last aimed. */
  readonly direction: Vec3;
  /** Height (world) of the surface the launcher stands on, its foot: the model's y = 0. */
  base: number;
  /** The launch point's height above the launcher's foot (m). */
  rise: number;
  /** The ball in the launcher, in flight, or launched by the current run. */
  projectile: WorldEntity | null;
  /** The projectile is out of the physics simulation (loaded, flying or frozen by STOP). */
  driven: boolean;
  /** Its pose follows the running model. */
  flying: boolean;
  /** Handed to physics before it touched the ground: watched until it does (`BodyTouched`). */
  falling: boolean;
  /** Seconds it has been falling: it is given up after FALL_LIMIT_S (lost, or held still). */
  fallS: number;
  /** It met something not the ground before landing (a red note). */
  collided: boolean;
  /** Model time (s) at which the ball left the model's path; Infinity while it has not. */
  leftAt: number;
  /** Where the current run's ball first touched the ground, or null. */
  landing: Landing | null;
  /** The run whose record still waits for the landing's flags (it was in flight), or null. */
  flagging: string | null;
}

/**
 * A pendulum stand: always ready. Its bob is part of the apparatus — no physics body, nothing to
 * load; views draw it from the session (`swingAngle`, `swingLength`), the model is its only state.
 */
interface PendulumStation extends StationBase {
  readonly kind: 'pendulum';
  /** The pivot (world) and the horizontal unit vector positive angles swing towards (world). */
  readonly pivot: Vec3;
  readonly swingX: Vec3;
  /** Pivot height above the floor (m). */
  readonly pivotHeight: number;
  /** Free horizontal room on either side of the pivot in the swing plane, less the margin (m). */
  readonly reach: number;
  readonly bobRadius: number;
  readonly bobMass: number;
}

/**
 * A free-fall tower: always ready. Like the bob, its ball is part of the apparatus — no physics
 * body, nothing to load; views draw it from the session (`dropHeight`, `releaseHeight`).
 */
interface DropStation extends StationBase {
  readonly kind: 'drop';
  readonly ballRadius: number;
  /** Highest release height of the ball's lowest point: the column, or the room, less the ball. */
  readonly highest: number;
}

/**
 * A spring stand: always ready. The spring and the weight hanging from it are part of the
 * apparatus — no physics body, nothing to load; views draw them from the session
 * (`springExtension`).
 */
interface SpringStation extends StationBase {
  readonly kind: 'spring';
  readonly naturalLength: number;
  /** The most extension (m) the spring takes and stays elastic: a run swinging past it is refused. */
  readonly elasticLimit: number;
  /** Where the spring hangs from, in the item's frame (from its centre). */
  readonly hook: Vec3;
  /** Assembled by hand (Phase N3): the mount whose piece is the ruler (`springStand.rule`). */
  readonly rule: string | undefined;
  /**
   * Assembled by hand: the theory's extension (m) at rest and held at y₀ for the settings now,
   * kept on each change so pieces hung from the spring are posed every frame without a model call.
   */
  rest: number;
  start: number;
  /** Assembled by hand: what hangs now, kept on each change (`SpringView.hung`). */
  springOn: boolean;
  hangerOn: boolean;
  ruleAt: number | null;
  /** Phase N8d: the quarter turns (0–3) the rule sits at from its right heading (2: end for end). */
  ruleQuarter: number;
}

/**
 * A bench: any body-less apparatus (a circuit board, a burette, a lamp and pondweed), always
 * ready, drawn by the renderer's bench model `model` from `pose`. No limits beyond the parameter
 * ranges: content keeps those inside what the model covers.
 */
interface BenchStation extends StationBase {
  readonly kind: 'bench';
  readonly model: string;
  readonly pose: BenchPose;
}

type Station = LauncherStation | PendulumStation | DropStation | SpringStation | BenchStation;

/**
 * A container of a `physical-lab` station: its placement names the station (or it is the
 * apparatus), its `piece` (the step vocabulary) and its `material` (what it is or holds: a
 * glassware choice or a solution, each maybe setting a parameter).
 */
interface Bound {
  readonly entity: WorldEntity;
  readonly container: ContainerDefinition;
  readonly station: Station;
  readonly piece: string;
  readonly material: string | null;
}

/** What a container step is done by (`SetupStep.by`, or what its `onto` piece is). */
type PhysicalAction = NonNullable<SetupStep['by']>;

/** Which piece of which station a piece is (its workspace piece there, and maybe material). */
interface Binding {
  readonly station: Station;
  readonly piece: string;
  readonly material: string | null;
}

/**
 * A piece of a `physical-lab` station that is not a container (Phase N): a clamp, a chuck, a
 * string, a bob, a timer. Its placement names its own station, its `piece` (and maybe
 * `material`): `home`. Fitted on a mount it is held there by the station (entity states `mount`,
 * `slide`, `turn`). Interchangeable (Phase N3): fitted on another station's mount as one of that
 * station's pieces of the same kind and item (a timer from the shelf, whichever station it was
 * placed for), it serves that station (`station`, `piece`, `material`) until it is taken off.
 */
interface Piece {
  readonly entity: WorldEntity;
  station: Station;
  piece: string;
  material: string | null;
  readonly home: Binding;
  /** Per station, what it could be there (`bindingsAt`), worked out when first asked. */
  readonly choices: Map<Station, Binding[]>;
}

/** Where a held piece goes fitted: what it is there, the step that fits it, the mount. */
interface Plan {
  readonly binding: Binding;
  readonly step: SetupStep;
  readonly at: Fitted;
  /** Phase N8a, a step with `fit`: how it goes on (wrong or right) and its quarter turns. */
  readonly fit?: { readonly mistake: FitMistake | null; readonly quarter: number };
}

/** A socket's box when the piece it is for is unknown (m). */
const SOCKET_BOX: Readonly<Vec3> = [0.08, 0.08, 0.08];
/** How far (m) along the aim a socket is looked for. */
const SOCKET_REACH_M = 3;
/** How far (m) above the bob's lowest point a pendulum's light gate has its beam (Phase N8c). */
const BEAM_CUT_M = 0.01;
const UP: Readonly<Vec3> = [0, 1, 0];
/** The +z of an apparatus' own frame (a board's face out of it): a drawn piece turns about it. */
const FRONT_AXIS: Readonly<Vec3> = [0, 0, 1];

/**
 * A hand slide of a fitted piece (HandleSystem): its track in the world, refreshed in place each
 * time it is asked for. A line (`origin` + `axis`·value, m) or, `arc`, a swing about `origin` in
 * the vertical plane of the horizontal `axis`, its value the angle (°) from straight down towards
 * `axis`, `arcRadius` m out.
 */
export interface HandSlide extends BenchHandle {
  readonly world: true;
  readonly arc: boolean;
  arcRadius: number;
  /** The graduation (the slide's unit) it settles on when let go near one (its mount's `notch`). */
  readonly notch?: number;
}

/** Where a piece is fitted: on `mount` of `holder`. */
interface Fitted {
  readonly holder: WorldEntity;
  readonly mount: Mount;
}

/** An open burette tap: the rate (mL/s, its model's input) and the µL owed but not yet whole. */
interface Tap {
  readonly rate: number;
  owed: number;
}

/** How often (s) seated containers are looked at, in case one was knocked off its seat. */
const SEAT_CHECK_S = 1;

export interface ChecklistStep {
  readonly instruction: string;
  readonly done: boolean;
}

interface StationViewBase {
  readonly id: string;
  readonly definition: ExperimentDefinition;
  readonly session: ExperimentSession;
  readonly checklist: readonly ChecklistStep[];
  /** Index of the step to do now (`nextStep`; = checklist length when all are done). */
  readonly next: number;
  /** Why RUN would be refused now, or null. */
  readonly runBlock: string | null;
  /** The workspace's setup steps (none without a workspace), in order, and which are done. */
  readonly setup: readonly SetupProgress[];
  /** Phase N: the pieces fitted now (a physical lab's apparatus and pieces; none at a desk). */
  readonly assembled?: readonly string[];
  /** What it offers to read now: a reading needs its instrument (Q1). Absent: everything. */
  readonly offered?: Offered;
  /** Adjustments off now (D5), as RUN's notice would say them; RUN still goes. */
  readonly notices?: readonly string[];
}

export interface SetupProgress {
  readonly step: SetupStep;
  readonly done: boolean;
}

export interface LauncherView extends StationViewBase {
  readonly kind: 'launcher';
  readonly launch: Readonly<Vec3>;
  readonly direction: Readonly<Vec3>;
  /** Height (world) of the launcher's foot: the surface it stood on when last aimed. */
  readonly base: number;
  /** Radius of the current or last projectile (m), 0 if none. */
  readonly radius: number;
  readonly loaded: boolean;
  /**
   * Model coordinates (x along the launch direction, y the ball's lowest point above the
   * launcher's foot) to the world position of the ball's centre — the mapping that places the
   * ball itself, so a trajectory drawn with it is the path the ball took while it followed it.
   */
  readonly toWorld: (x: number, y: number, out: Vec3) => Vec3;
  /**
   * Model time (s) up to which the ball followed the run (it met something then and physics took
   * it); Infinity while it follows it, or landed on the model's own landing point.
   */
  readonly followedUntil: number;
  /** Where the current run's ball first touched the ground (D2), or null (not yet, or none). */
  readonly landing: Landing | null;
}

export interface PendulumView extends StationViewBase {
  readonly kind: 'pendulum';
  readonly bobRadius: number;
}

export interface DropView extends StationViewBase {
  readonly kind: 'drop';
  readonly ballRadius: number;
}

export interface SpringView extends StationViewBase {
  readonly kind: 'spring';
  readonly naturalLength: number;
  readonly elasticLimit: number;
  /**
   * Where the mass is held before RUN: its extension (m) at y₀ from rest, by the theory. Assembled
   * by hand (Phase N3): at rest, or 0 with nothing hung — at y₀ only while the hand draws it down.
   */
  readonly held: number;
  /** Assembled by hand (Phase N3): what the stand draws now. Absent at a desk: all of it. */
  readonly hung?: SpringHung;
}

/** What a spring stand assembled by hand draws (Phase N3, `SpringView.hung`). */
export interface SpringHung {
  /** A spring is on the hook (a piece on a mount that `follows` "spring"). */
  readonly spring: boolean;
  /** The mass hanger hangs from it (a piece on a mount that `follows` "spring-end"). */
  readonly hanger: boolean;
  /** The ruler's slide (m) on its mount from its zero, or null while none is fitted. */
  readonly rule: number | null;
  /** Phase N8d: the quarter turns (0–3) it sits at from its right heading: 2 is end for end. */
  readonly ruleQuarter: number;
}

/**
 * What a bench is drawn from: one live object per station — each read is the session's now, the
 * sample refilled in place, so nothing is allocated per frame. `status`: the session's state;
 * `parameters`: the settings drawn — the run's own inputs while a run exists, else the dials;
 * `sample`: every model variable by name — the run's current value, NaN without a run.
 */
export interface BenchPose {
  readonly status: SessionState;
  readonly parameters: Readonly<Record<string, number>>;
  readonly sample: Readonly<Record<string, number>>;
  /** The apparatus's own entity state (a clamp raised): what its rig draws, read-only. */
  state?(key: string): EntityStateValue | undefined;
  /**
   * Phase N, a physical station only: its piece `id` as assembled now. Absent at a desk station,
   * where every part is the apparatus's own. Kept by the station and refreshed on each change, so
   * a rig reads it every frame without allocating.
   */
  piece?(id: string): Readonly<PieceState>;
}

/** A piece of a physical station as its rig draws it (Phase N, `BenchPose.piece`). */
export interface PieceState {
  /** Fitted, and connected: every piece its fitting waits for is fitted too (a timer's gates). */
  fitted: boolean;
  /** Where the hand left it on its mount: m along the mount's slide, ° about its turn (0: none). */
  slide: number;
  turn: number;
  /**
   * Phase N8b: the quarter turns (0–3) it sits at from its right heading on its mount (entity state
   * `fit.turn`) when fitted in detail; absent or 0 the right way round. A rig draws a piece fitted
   * the wrong way round (a pulley turned back over the bench) turned so.
   */
  quarter?: number;
  /**
   * Phase N8d: it is fitted in a socket that is not its own (entity state `fit` is `socket`): a rig
   * draws it where it really sits (the lever's bar hung by another hole, off centre).
   */
  mistaken?: boolean;
}

const UNFITTED: Readonly<PieceState> = { fitted: false, slide: 0, turn: 0 };

/** Against its start: a piece drawn back along a slide and let go within this (m) of it is RUN. */
const LATCH_M = 0.005;

export interface BenchView extends StationViewBase {
  readonly kind: 'bench';
  /** The render key of its bench model (the item's `bench.model`). */
  readonly model: string;
  readonly pose: BenchPose;
}

/** Everything instruments and the HUD show about a station, derived from authoritative state. */
export type StationView = LauncherView | PendulumView | DropView | SpringView | BenchView;

/** The angle (rad) a pendulum is drawn at: the run's state, else held at its release angle. */
export function swingAngle(session: ExperimentSession): number {
  const run = session.run;
  return run ? run.value('theta') : (session.parameters.angle ?? 0) * DEG;
}

/** The rod length (m) a pendulum is drawn with: the run's, else the dial's. */
export function swingLength(session: ExperimentSession): number {
  return session.run?.inputs.length ?? session.parameters.length ?? 1;
}

/** Height (m) of a free-fall ball's lowest point above the floor: the run's, else the dial's h. */
export function dropHeight(session: ExperimentSession): number {
  const run = session.run;
  return run ? run.value('y') : (session.parameters.height ?? 0);
}

/** The release height (m) a tower's clamp is drawn at: the run's, else the dial's. */
export function releaseHeight(session: ExperimentSession): number {
  return session.run?.inputs.height ?? session.parameters.height ?? 0;
}

/** A spring's extension (m) from its natural length during or after a run; 0 without one. */
export function springExtension(session: ExperimentSession): number {
  return session.run?.value('extension') ?? 0;
}

const milestoneKey = (m: ExperimentMilestone) =>
  m.kind === 'inspected'
    ? `inspected:${m.item}`
    : m.kind === 'adjusted' && m.parameter !== undefined
      ? `adjusted:${m.parameter}`
      : m.kind === 'setup'
        ? `setup:${m.step}`
        : m.kind;

const setupKey = (step: string) => `setup.${step}`;
/** A station reset since its last completed run: kept in a save, or a Continue says it is all done. */
const RESTARTED = 'restarted';

/** The guide's milestones of a definition (`guideMilestones`), worked out once. */
const guideMilestoneCache = new WeakMap<ExperimentDefinition, ReadonlySet<string>>();
function guideMilestonesOf(definition: ExperimentDefinition): ReadonlySet<string> {
  let set = guideMilestoneCache.get(definition);
  if (!set) guideMilestoneCache.set(definition, (set = guideMilestones(definition)));
  return set;
}
/**
 * Whether step `s` sets parameter `id` from the circuit (Phase N: a load's links, resistors; N4: a
 * meter's range switch).
 */
const wiredSets = (s: SetupStep, id: string) =>
  s.connect?.configuration?.parameter === id ||
  (s.connect?.resistances?.includes(id) ?? false) ||
  s.connect?.range === id;
const stepsOf = (station: StationBase) => station.session.definition.workspace?.setup ?? [];
/** The steps the gate asks for: those that apply to the material chosen now (`when`). */
const applying = (station: StationBase) =>
  stepsOf(station).filter((step) => stepApplies(step, station.session.parameters));

/** Something for the results monitor to show: the current run, or a run kept in the history. */
const hasResults = (session: ExperimentSession) =>
  session.run !== null || session.history.length > 0;

/** Distance from p along d to the box [lo, hi] it is inside (∞ when d does not move along it). */
const toWall = (lo: number, hi: number, p: number, d: number) =>
  d > 1e-9 ? (hi - p) / d : d < -1e-9 ? (lo - p) / d : Infinity;

/**
 * Experiment stations at their apparatus: items with `launcher`, `pendulum`, `dropTower`,
 * `springStand` or `bench` geometry whose placement names the experiment. The single authority
 * for station rules, whatever the apparatus: it executes station commands, refuses the ones that
 * cannot happen now with a reason (an action guard), and keeps the guided checklist. Per kind of
 * apparatus: a launcher's ball is loaded, moved along the running model — the scientific model,
 * not Rapier, is where the ball is during a run — and handed back to physics when it lands; a
 * pendulum's bob, a free-fall tower's ball, a spring stand's spring and weight and a bench's rig
 * have no body at all and are drawn from the session. It mirrors what instruments show into
 * entity states (`state`, `loaded`, `param.<id>`): the configuration is saved with the world and
 * restored. A workspace's setup progress is configuration too (`setup.<step>`): its before-run
 * steps gate RUN (`setupGate.ts`), RESET keeps them, `clear` starts them again.
 */
/** How near (m) a bench's top is to an apparatus's base for the apparatus to stand on it. */
const BENCH_TOP_TOLERANCE_M = 0.03;
/** How far (m) round an apparatus its bench reaches, for what is looked at (`stationAlong`). */
const BENCH_MARGIN_M = 0.15;
/** An apparatus is taken to stand at least this high (m) over the floor, for what is looked at. */
const APPARATUS_TOP_M = 2.2;
/**
 * How far (m) past a portable apparatus's box a mount may be and what is fitted there still be on it
 * (Phase N7: carried with it); farther, it stands beside it on the bench.
 */
const ON_IT_MARGIN_M = 0.05;

export class StationSystem implements GameSystem, LiquidRules {
  /** A ray test's box (`stationAlong`), reused. */
  private readonly boxCenter: Vec3 = [0, 0, 0];
  private readonly boxHalf: Vec3 = [0, 0, 0];
  readonly id = 'stations';
  private readonly stations = new Map<string, Station>();
  /**
   * Where each station is worked from besides its apparatus (x, z pairs): its controls, displays
   * and monitor (placements naming it in `params.station`). The station a player works is the one
   * with a part nearest them (`activeStation`): a desk can stand metres from its apparatus (the
   * pendulum's, Phase N1), nearer another station's apparatus than its own. A by-hand station
   * (Phase N2: its apparatus has mounts) adds its instructions board (a placement of the item its
   * procedure says to inspect), its fitted pieces where they are now (`fittedParts`) and the
   * bench it is worked on (`benches`); a piece on its shelf, carried or lying loose is none.
   */
  private readonly workPoints = new Map<string, number[]>();
  /**
   * Per by-hand station, its fitted pieces (read where they are each time: drawn on a swing, slid),
   * rebuilt only when a piece is fitted, taken off, bound or forgotten (`fittedStale`).
   */
  private readonly fittedParts = new Map<string, WorldEntity[]>();
  private fittedStale = true;
  /** Per station's wall instruction board entity id, the station id it belongs to (Phase N11, 2026-12-14). */
  private readonly boardStations = new Map<string, string>();
  /**
   * Per by-hand station, the footprint of what its apparatus stands on (its bench), when that holds
   * no other station's apparatus: a by-hand station is worked across its bench, as a desk is from
   * its front — without it, where a neighbour's desk stands nearer, its dials won.
   */
  private readonly benches = new Map<string, Footprint>();
  /**
   * Bench parts slid by hand since the last run started (`placeByHand`): where they are drawn while
   * no run goes — a model variable (the glider) or a setting just made (gate B). Never saved,
   * never a model input.
   */
  private readonly handPlaced = new Map<
    string,
    { variables: Record<string, number>; parameters: Record<string, number> }
  >();
  /** Checklist milestones per station, for this playthrough (survives leaving the room). */
  private readonly progress = new Map<string, Set<string>>();
  private readonly subscriptions = new Disposables();
  /** Physical-lab containers of the attached stations, by entity id. */
  private readonly bound = new Map<string, Bound>();
  /** Per container, a number that grows on every write to it (views poll it). */
  private readonly versions = new Map<string, number>();
  /** The container a station's driven run fills (its run's vessel), while it has one. */
  private readonly vessels = new Map<string, string>();
  /** The pour pair last found allowed: its next steps re-check only what a pour can change. */
  private approvedFrom: string | null = null;
  private approvedTo: string | null = null;
  /** Open taps by the burette's entity id. */
  private readonly taps = new Map<string, Tap>();
  /** µL a station's driven run has added from its source so far (`drive.feed` `added`). */
  private readonly added = new Map<string, number>();
  private readonly tapPair = { from: '', to: '' };
  private readonly clampedIds: string[] = [];
  private seatClock = 0;
  /** Phase N: the pieces (not containers) of the attached physical stations, by entity id. */
  private readonly pieces = new Map<string, Piece>();
  /** Per fitted piece, its hand slides (reused objects, refreshed when asked). */
  private readonly slideCache = new Map<string, HandSlide[]>();
  /** Where the teacher's hand began a slide or a turn it is working (`workDemo`), by entity id. */
  private readonly demoFrom = new Map<string, number>();
  /** Stations whose release piece the hand is drawing aside now (a bob held at an angle). */
  private readonly drawing = new Set<string>();
  /** Fitted pieces posed every frame: on a pendulum, drawn on its swing or following its bob. */
  private readonly swinging = new Map<string, Fitted>();
  /**
   * A tilting board's setting while the hand pulls it to the next detent: eased from the old value
   * to the new over KNOB_PULL_S (`eased`), read by physics, the pieces on it and the rig.
   */
  private readonly swings = new Map<
    string,
    { parameter: string; from: number; to: number; t: number }
  >();
  /** Per physical bench station, its pieces as its rig draws them (`BenchPose.piece`). */
  private readonly pieceStates = new Map<string, Map<string, PieceState>>();
  /**
   * What each placed piece of the attached stations is, by entity id, spawned or not: a part on a
   * board is out of the world (Phase N, ohms-law), so it is known by its placement.
   */
  private readonly placed = new Map<
    string,
    {
      readonly station: Station;
      readonly piece: string;
      readonly item: string;
      readonly material: string | null;
      /** The shelf it is kept on ("C1"), when it has one (owner's feedback 2026-12-04: where to fetch it). */
      readonly shelf: string | null;
    }
  >();
  /** Per station with a circuit (Phase N, ohms-law), its circuit as last read. */
  private readonly wired = new Map<string, Wired>();
  /** The variable each meter piece reads, by definition and piece (`boardMeter`). */
  private readonly meterVariables = new WeakMap<ExperimentDefinition, Map<string, string | null>>();
  /** True while a station reads its circuit (its own supply change is not read again). */
  private syncing = false;
  private readonly home: Vec3 = [0, 0, 0];
  /** A point of a spring stand's frame, reused (Phase N3). */
  private readonly springAt: Vec3 = [0, 0, 0];
  private readonly homeTurn: Quat = [0, 0, 0, 1];
  private readonly seatAt: Vec3 = [0, 0, 0];
  /** A launched ball's flight (D2), reused: where it goes this frame, its velocity, its touch. */
  private readonly flightTo: Vec3 = [0, 0, 0];
  private readonly flightVelocity: Vec3 = [0, 0, 0];
  private readonly touch: Vec3 = [0, 0, 0];
  private readonly foot: Vec3 = [0, 0, 0];
  private readonly probeFrom: Vec3 = [0, 0, 0];
  private readonly probeTo: Vec3 = [0, 0, 0];
  /** A tower's landing point (world), reused: where a ball that follows the drop falls (N3). */
  private readonly dropAt: Vec3 = [0, 0, 0];
  /** Where a piece on a slid piece is fitted, reused while the hand slides (Phase N5). */
  /**
   * The rooms whose stations are attached (Phase N7): a portable apparatus spawned in one later (taken
   * out of its store) attaches its station then; one spawning with its scene waits for `attach`.
   */
  private readonly attachedRooms = new Set<string>();
  /** A work position's place, and an apparatus's footprint, reused (Phase N7). */
  private readonly workAt: Vec3 = [0, 0, 0];
  private readonly scratchFootprint = emptyFootprint();
  /** The aim and a socket's box (Phase N8a), reused; socket sizes by "<holder>/<mount>". */
  private readonly aimEye: Vec3 = [0, 0, 0];
  private readonly aimDir: Vec3 = [0, 0, -1];
  private readonly socketAt: Vec3 = [0, 0, 0];
  private readonly socketLocal: [number, number, number] = [0, 0, 0];
  private readonly socketHalf: Vec3 = [0, 0, 0];
  private readonly socketSizes = new Map<string, Readonly<Vec3>>();
  /** A piece standing on its mount (N8d): half its height up, and that in the world, reused. */
  private readonly standLift: Vec3 = [0, 0, 0];
  private readonly standOffset: Vec3 = [0, 0, 0];
  /** A piece its apparatus' rig draws off its mount (BENCH_PIECE_POSES), worked out in place. */
  private readonly drawnPose: PiecePose = { x: 0, y: 0, z: 0, turnZ: 0 };
  private readonly drawnAt: Vec3 = [0, 0, 0];
  private drawnStation: Station | null = null;
  /** The station being posed for, its setting (a run's input while it runs), for BENCH_PIECE_POSES. */
  private readonly drawnParameter = (id: string): number | undefined => {
    const session = this.drawnStation?.session;
    return session ? (session.run?.inputs[id] ?? session.parameters[id]) : undefined;
  };
  /** Phase N8c: pieces saved serving a station that had adopted them, waiting for its placements. */
  private readonly unadopted = new Set<string>();
  /** The socket a drop in the assembly view names for the next fit (`aimSocket`), or null. */
  private socketAimed: { holder: string; mount: string } | null = null;
  /**
   * A fit the player's hands are making (`fitSocket`, two-handed): the plan as it was aimed when E
   * was pressed, kept for its effect (the view moves with the step up and the lean) until freed.
   */
  private keptFit: { readonly piece: string; readonly target: string; readonly plan: Plan } | null =
    null;
  private readonly fitToward: Vec3 = [0, 0, 0];
  /** Cached fixed staging layout per station (rebuilt on attach/settle, cleared on drop/lift). */
  private readonly stagingCache = new Map<
    string,
    { readonly frame: StationFrame; readonly slots: readonly WorldStagingSlot[] }
  >();
  private readonly layoutFootprint = emptyFootprint();
  private readonly layoutOrigin: Vec3 = [0, 0, 0];
  private readonly slidOn: { holder: WorldEntity; mount: Mount } = {
    holder: undefined as unknown as WorldEntity,
    mount: undefined as unknown as Mount,
  };

  constructor(private readonly deps: StationSystemDeps) {}

  init(): void {
    const { events, guards } = this.deps;
    const s = this.subscriptions;
    s.add(guards.addGuard((...asked) => this.guard(...asked)));
    const offer = guards.addOffer?.((id) => this.boardOffer(id));
    if (offer) s.add(offer);
    const rule = guards.setSetDownRule?.((held, surface, seat) =>
      this.setDown(held, surface, seat),
    );
    if (rule) s.add(rule);
    const places = this.deps.places?.setPlaceRule((held, surfaceId, place) =>
      this.placeTaken(held, surfaceId, place),
    );
    if (places) s.add(places);
    const snapper = this.deps.places?.setSlotSnapper?.((held, surfaceId, spot, out) =>
      this.snapStagingSlot(held, surfaceId, spot, out),
    );
    if (snapper) s.add(snapper);
    const tilt = this.deps.places?.setTiltRule?.(
      (id, parameter) => this.settingOf(id, parameter),
      (id, piece) => this.fittedAlong(id, piece),
    );
    if (tilt) s.add(tilt);
    // Phase N7: a portable apparatus lifted from where it stood, or set down (or turned) there.
    s.add(events.subscribe('ObjectSettled', ({ entityId }) => this.settled(entityId)));
    s.add(events.subscribe('ContainerRequested', (request) => this.request(request)));
    s.add(events.subscribe('PieceRequested', (request) => this.pieceRequest(request)));
    // Phase N, ohms-law: a station's board rewired, a switch worked (the circuit system's).
    s.add(events.subscribe('CircuitChanged', (change) => this.circuitChanged(change)));
    s.add(
      events.subscribe('ObjectGrabbed', ({ entityId }) => {
        this.approvedFrom = null;
        if (this.bound.has(entityId)) this.deps.entityStates.set(entityId, 'seat', '');
        if (!this.stations.has(entityId) && !this.fittedOf(entityId)) {
          if (this.deps.entityStates.get(entityId, STAGED_KEY) === true) {
            this.deps.entityStates.set(entityId, STAGED_KEY, false);
          }
        }
        const lifted = this.stations.get(entityId);
        if (lifted?.entity.item.portable) this.lifted(lifted);
        // A launched ball caught before it touched the ground never lands (D2: nothing drawn).
        for (const station of this.stations.values()) {
          if (station.kind === 'launcher' && station.projectile?.id === entityId) {
            this.stopFalling(station);
          }
        }
      }),
    );
    // D2: what a launched ball touches once physics has it; the first ground it touches is its
    // landing, anything else met before is a collision.
    s.add(
      events.subscribe('BodyTouched', ({ entityId, normal, position }) => {
        for (const station of this.stations.values()) {
          if (station.kind !== 'launcher' || !station.falling) continue;
          const ball = station.projectile;
          if (ball?.id !== entityId) continue;
          if (isGround(normal)) {
            this.land(station, touchPoint(position, this.radiusOf(ball), normal, this.touch));
          } else if (!station.collided) {
            station.collided = true;
            this.changed(station);
          }
        }
      }),
    );
    // A container carried out of its lab (walking into the next scene lets go) goes back home.
    s.add(
      events.subscribe('ObjectReleased', ({ entityId, reason }) => {
        const b = reason === 'scene-change' ? this.bound.get(entityId) : undefined;
        if (b) this.returnHome(b.entity);
      }),
    );
    s.add(
      events.subscribe('SceneLoaded', ({ kind, sceneId }) => {
        if (kind !== 'world') return;
        this.stations.clear();
        this.workPoints.clear();
        this.fittedParts.clear();
        this.fittedStale = true;
        this.benches.clear();
        this.boardStations.clear();
        this.stagingCache.clear();
        this.bound.clear();
        this.vessels.clear();
        this.pieces.clear();
        this.slideCache.clear();
        this.drawing.clear();
        this.swinging.clear();
        this.pieceStates.clear();
        this.wired.clear();
        this.placed.clear();
        this.attachedRooms.clear();
        this.attach(sceneId);
      }),
    );
    s.add(events.subscribe('SceneLoading', () => this.detach()));
    // A neighbour's stations come with it and go with it; the current scene's stay.
    s.add(events.subscribe('SceneAttached', ({ sceneId }) => this.attach(sceneId)));
    s.add(events.subscribe('SceneDetached', ({ sceneId }) => this.detach(sceneId)));
    s.add(events.subscribe('ExperimentCommand', (command) => this.command(command)));
    // Phase N2: a piece taken from a cabinet's stock, or a circuit part taken off its board, spawns
    // after its scene attached (bound then, as it is now); one put back or plugged in despawns
    // (forgotten as a piece; what it was fitted to stays its entity state, a part its placement).
    s.add(events.subscribe('EntitySpawned', ({ entity }) => this.spawned(entity)));
    s.add(events.subscribe('EntityDespawned', ({ entityId }) => this.despawned(entityId)));
    s.add(
      events.subscribe('ItemInspected', ({ itemId }) => {
        for (const station of this.stations.values()) this.mark(station, `inspected:${itemId}`);
      }),
    );
    s.add(
      events.subscribe('InspectOpened', ({ entityId }) => {
        const entity = this.deps.world.entity(entityId);
        if (!entity) return;
        for (const station of this.stations.values()) {
          this.mark(station, `inspected:${entity.item.id}`);
        }
      }),
    );
    // Working at the apparatus is looking at it: its `inspected` milestone.
    s.add(
      events.subscribe('WorkspaceOpened', ({ stationId }) => {
        const station = this.stations.get(stationId);
        if (station) this.mark(station, `inspected:${station.entity.item.id}`);
      }),
    );
    s.add(
      events.subscribe('ExperimentCompleted', ({ sessionId }) => {
        const station = this.stations.get(sessionId);
        if (!station) return;
        if (this.deps.entityStates.get(station.id, RESTARTED) === true) {
          this.deps.entityStates.set(station.id, RESTARTED, false);
        }
        this.mark(station, 'completed');
      }),
    );
    // A run started by hand on its piece (a trigger, a release, a switch: `runPieceOf`) is its
    // settings confirmed: an `adjusted` step is done though the value kept was the one already set
    // (a valid setting — the run would have been refused otherwise). Only the steps before the run:
    // one after it asks for a change between runs (the block turned round, a sail fitted) and stays
    // to do. A pour run or a workspace's RUN keeps its checklist as before.
    s.add(
      events.subscribe('ExperimentStarted', ({ sessionId }) => {
        const station = this.stations.get(sessionId);
        // The new run's results are still to read, whatever was read of an earlier one.
        if (station) this.progress.get(station.id)?.delete('viewed');
        const way = station ? runPieceOf(station.session.definition)?.way : undefined;
        if (!station || way === undefined || way === 'drive') return;
        for (const step of stepsBeforeRun(station.session.definition)) {
          if (step.done.kind === 'adjusted') this.mark(station, milestoneKey(step.done));
        }
      }),
    );
    // A run frozen into the session's history: `recorded`, and `repeated` once a later run was made
    // with other inputs than an earlier one (the guide's ticks, `guideNotes[].milestone`).
    s.add(
      events.subscribe('RunRecorded', ({ record }) => {
        const station = this.stations.get(record.sessionId);
        if (!station) return;
        this.mark(station, 'recorded');
        const { history } = station.session;
        const changed = (a: RunRecord, b: RunRecord) =>
          Object.keys(a.inputs).some((key) => a.inputs[key] !== b.inputs[key]);
        if (history.some((other) => other !== record && changed(record, other))) {
          this.mark(station, 'repeated');
        }
      }),
    );
    for (const type of ['ExperimentStateChanged', 'ExperimentParameterChanged'] as const) {
      s.add(
        events.subscribe(type, ({ sessionId }) => {
          const station = this.stations.get(sessionId);
          if (station) this.changed(station);
        }),
      );
    }
  }

  /** Moves flying projectiles along their run; a landed one goes back to physics. */
  update(dt = 0): void {
    for (const [id, tap] of this.taps) this.flow(id, tap, dt);
    this.seatClock += dt;
    if (this.seatClock >= SEAT_CHECK_S) {
      this.seatClock = 0;
      this.checkSeats();
    }
    for (const [id, swing] of this.swings) {
      swing.t += dt;
      if (swing.t >= KNOB_PULL_S) this.swings.delete(id);
    }
    // A swinging piece follows the model, a gate the bob's height (out of physics while fitted).
    for (const [id, at] of this.swinging) {
      const p = this.pieces.get(id);
      if (p) this.posePiece(p, at);
    }
    for (const station of this.stations.values()) {
      if (station.kind !== 'launcher') continue;
      if (station.flying) this.fly(station);
      else if (station.falling && (station.fallS += dt) > FALL_LIMIT_S) this.stopFalling(station);
      if (station.flagging !== null) this.flagRecord(station);
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.stations.clear();
    this.bound.clear();
    this.pieces.clear();
    this.slideCache.clear();
    this.swinging.clear();
    this.swings.clear();
    this.pieceStates.clear();
    this.wired.clear();
  }

  /** Forgets checklist progress (a new playthrough starts). */
  clear(): void {
    this.progress.clear();
  }

  /** The station an entity belongs to (its apparatus, or one of its pieces), or null. */
  stationOf(entityId: string): StationView | null {
    const entity = this.deps.world.entity(entityId);
    const station = entity ? this.stationFor(entity) : undefined;
    return station ? this.describe(station) : null;
  }

  /**
   * The station of the active rooms whose apparatus — the column over its footprint, from the floor
   * (its bench) to at least APPARATUS_TOP_M — the ray from `eye` along `dir` meets first within `max` (m), and how far; or null.
   */
  stationAlong(
    eye: Readonly<Vec3>,
    dir: Readonly<Vec3>,
    max: number,
  ): { readonly station: StationView; readonly distance: number } | null {
    const rooms = this.deps.world.activeRooms;
    let nearest: Station | null = null;
    let best = max;
    for (const station of this.stations.values()) {
      if (!inRooms(rooms, station.entity.roomId)) continue;
      const { pose, item } = station.entity;
      const [sx, sy, sz] = item.visual.size;
      // Its item box can be only its base (a stand drawn by the renderer): up to a head's height.
      const top = Math.max(pose.position[1] + sy / 2, APPARATUS_TOP_M);
      this.boxCenter[0] = pose.position[0];
      this.boxCenter[1] = top / 2;
      this.boxCenter[2] = pose.position[2];
      this.boxHalf[0] = sx / 2 + BENCH_MARGIN_M;
      this.boxHalf[1] = top / 2;
      this.boxHalf[2] = sz / 2 + BENCH_MARGIN_M;
      const distance = rayBox(eye, dir, this.boxCenter, this.boxHalf, pose.rotation);
      if (distance !== null && distance < best) [best, nearest] = [distance, station];
    }
    return nearest ? { station: this.describe(nearest), distance: best } : null;
  }

  /** The station of the active rooms whose apparatus stands nearest (x, z), within `radius` (m). */
  stationNear(x: number, z: number, radius: number): StationView | null {
    const rooms = this.deps.world.activeRooms;
    let nearest: Station | null = null;
    let best = radius * radius;
    for (const station of this.stations.values()) {
      if (!inRooms(rooms, station.entity.roomId)) continue;
      const [sx, , sz] = station.entity.pose.position;
      const distance = (sx - x) ** 2 + (sz - z) ** 2;
      if (distance <= best) [best, nearest] = [distance, station];
    }
    return nearest ? this.describe(nearest) : null;
  }

  /**
   * The station in the player's room with a part nearest them — its apparatus, a control, a display;
   * a by-hand station's board, fitted pieces and bench (`workPoints`; a room can hold several) —,
   * else the current scene's first (HUD objective, debug) — never a neighbour's.
   */
  activeStation(): StationView | null {
    const station = this.active();
    return station ? this.describe(station) : null;
  }

  /**
   * The id of `activeStation`, without describing it (no allocation): views poll it every frame
   * to follow the player from one station to the next in the same room (the Physics hall's ring).
   */
  activeStationId(): string | null {
    return this.active()?.id ?? null;
  }

  private active(): Station | null {
    const [x, , z] = this.deps.state.player.position;
    const room = this.deps.world.roomAt(x, z)?.id;
    const current = this.deps.world.activeRooms;
    let first: Station | null = null;
    let nearest: Station | null = null;
    let best = Infinity;
    if (this.fittedStale) this.refreshFitted();
    for (const station of this.stations.values()) {
      if (!first && inRooms(current, station.entity.roomId)) first = station;
      if (station.entity.roomId !== room) continue;
      const [sx, , sz] = station.entity.pose.position;
      let distance = (sx - x) ** 2 + (sz - z) ** 2;
      const points = this.workPoints.get(station.id);
      if (points) {
        for (let i = 0; i < points.length; i += 2) {
          const d = ((points[i] ?? 0) - x) ** 2 + ((points[i + 1] ?? 0) - z) ** 2;
          if (d < distance) distance = d;
        }
      }
      const fitted = this.fittedParts.get(station.id);
      if (fitted) {
        for (let i = 0; i < fitted.length; i++) {
          const at = fitted[i]?.pose.position;
          const d = at ? (at[0] - x) ** 2 + (at[2] - z) ** 2 : Infinity;
          if (d < distance) distance = d;
        }
      }
      const bench = this.benches.get(station.id);
      if (bench) {
        const d = footprintDistanceSq(bench, x, z);
        if (d < distance) distance = d;
      }
      if (distance < best) {
        best = distance;
        nearest = station;
      }
    }
    return nearest ?? first;
  }

  view(stationId: string): StationView | null {
    const station = this.stations.get(stationId);
    return station ? this.describe(station) : null;
  }

  /**
   * Where the hand left a bench part (an item's `bench.handles`, HandleSystem): a model
   * `variable` (drawn there while no run goes) or a `parameter` the desk's own command has just
   * set (drawn at it even after a run). Refused (false) while a run goes. Drawing only.
   */
  placeByHand(
    stationId: string,
    kind: 'variable' | 'parameter',
    key: string,
    value: number,
  ): boolean {
    const station = this.stations.get(stationId);
    if (station?.kind !== 'bench' || station.session.state === 'running') return false;
    let hand = this.handPlaced.get(stationId);
    if (!hand) this.handPlaced.set(stationId, (hand = { variables: {}, parameters: {} }));
    (kind === 'variable' ? hand.variables : hand.parameters)[key] = value;
    return true;
  }

  // ---- scene lifecycle ----------------------------------------------------------------------

  /** Attaches the stations of scene `sceneId`: its apparatus entities. */
  private attach(sceneId: string): void {
    const { world } = this.deps;
    const rooms = world.roomsOf(sceneId);
    for (const room of rooms) this.attachedRooms.add(room.id);
    for (const entity of world.allEntities()) {
      if (inRooms(rooms, entity.roomId)) this.createStation(entity);
    }
    this.attachParts(rooms);
  }

  /**
   * The station of an apparatus entity (its item has a geometry, its placement an experiment): made
   * and registered with its configuration restored, or null for anything else.
   */
  private createStation(entity: WorldEntity): Station | null {
    const { world, entityStates, experiments } = this.deps;
    const { launcher, pendulum, dropTower, springStand, bench } = entity.item;
    const experimentId = entity.params.experimentId;
    const room = world.roomAt(entity.pose.position[0], entity.pose.position[2]);
    const geometry = launcher ?? pendulum ?? dropTower ?? springStand ?? bench;
    if (!geometry || typeof experimentId !== 'string' || !room) return null;
    const session = experiments.session(entity.id, experimentId);
    // The configuration is world state: restore it (a save, an earlier visit), then mirror it.
    for (const p of session.definition.parameters) {
      const saved = entityStates.get(entity.id, `param.${p.id}`);
      if (typeof saved === 'number') session.setParameter(p.id, saved);
      entityStates.set(entity.id, `param.${p.id}`, session.parameters[p.id] ?? p.default);
    }
    for (const step of session.definition.workspace?.setup ?? []) {
      const key = setupKey(step.id);
      // An after-run step read a run: runs are never saved, so it stays done only with its run.
      const kept = step.phase === 'before-run' || session.state === 'completed';
      entityStates.set(entity.id, key, kept && entityStates.get(entity.id, key) === true);
    }
    // The guide's milestones: this playthrough's, never a save's (a run is not saved either). Read
    // as `=== true`, so one not reached is left unwritten: a false for each milestone of every
    // station would only grow the save. One a save holds is cleared.
    for (const milestone of guideMilestonesOf(session.definition)) {
      const key = `milestone.${milestone}`;
      const kept = this.progress.get(entity.id)?.has(milestone) ?? false;
      if (kept || entityStates.get(entity.id, key) !== undefined) {
        entityStates.set(entity.id, key, kept);
      }
    }
    if (launcher) {
      const station = this.launcherStation(entity, session, launcher);
      this.stations.set(entity.id, station);
      const loaded = entityStates.get(entity.id, 'loaded');
      const ball = typeof loaded === 'string' && loaded !== '' ? world.entity(loaded) : undefined;
      if (ball) {
        this.mount(station, ball);
        this.mark(station, 'loaded'); // loaded as it is now, not as this playthrough recalls
      } else {
        entityStates.set(entity.id, 'loaded', '');
        experiments.setReady(entity.id, false);
      }
      this.changed(station);
    } else if (pendulum) {
      this.attachReady(this.pendulumStation(entity, session, room, pendulum));
    } else if (dropTower) {
      this.attachReady(this.dropStation(entity, session, room, dropTower));
    } else if (springStand) {
      const [hx, hy, hz] = springStand.hook;
      this.attachReady({
        kind: 'spring',
        id: entity.id,
        entity,
        session,
        naturalLength: springStand.naturalLength,
        elasticLimit: springStand.elasticLimit,
        hook: [hx, hy - entity.item.visual.size[1] / 2, hz],
        rule: springStand.rule,
        rest: 0,
        start: 0,
        springOn: false,
        hangerOn: false,
        ruleAt: null,
        ruleQuarter: 0,
      });
    } else if (bench) {
      const sample: Record<string, number> = {};
      const merged: Record<string, number> = {};
      const handPlaced = this.handPlaced;
      const swings = this.swings;
      const eased = (parameter: string, value: number) => this.eased(entity.id, parameter, value);
      // Assembled by hand (Phase N): what is fitted, kept up to date by `changed`.
      const pieces =
        session.definition.presentation === 'physical-lab' ? new Map<string, PieceState>() : null;
      if (pieces) this.pieceStates.set(entity.id, pieces);
      const pose: BenchPose = {
        ...(pieces && { piece: (id: string) => pieces.get(id) ?? UNFITTED }),
        get status() {
          return session.state;
        },
        get parameters() {
          const drawn = session.run?.inputs ?? session.parameters;
          const hand = handPlaced.get(entity.id);
          const swing = swings.get(entity.id);
          if ((!hand && !swing) || session.state === 'running') return drawn;
          // A part slid by hand after a run (gate B): drawn where its setting now is; a board the
          // hand is pulling to its next detent, at the angle it has reached.
          Object.assign(merged, drawn, hand?.parameters);
          if (swing) merged[swing.parameter] = eased(swing.parameter, swing.to);
          return merged;
        },
        get sample() {
          session.sample(sample);
          const hand = handPlaced.get(entity.id);
          if (hand && session.state !== 'running') Object.assign(sample, hand.variables);
          return sample;
        },
        state: (key) => entityStates.get(entity.id, key),
      };
      this.attachReady({
        kind: 'bench',
        id: entity.id,
        entity,
        session,
        model: bench.model,
        pose,
      });
    }
    // Phase N7: where a portable apparatus stands (a work position or not), as it is now.
    if (entity.item.portable) this.markAtWork(entity);
    return this.stations.get(entity.id) ?? null;
  }

  /** What the stations of `rooms` are worked from and fitted with (after they are all made). */
  private attachParts(rooms: readonly RoomDefinition[]): void {
    const { world } = this.deps;
    for (const entity of world.allEntities()) {
      if (!inRooms(rooms, entity.roomId)) continue;
      this.bind(entity);
      this.bindPiece(entity);
      // A cabinet's piece (Phase N2): its placement is its shelf, no place the station is worked;
      // any piece counts only fitted, where it is then (`fittedParts`).
      if (typeof entity.params[SHELF_PARAM] === 'string' || this.pieces.has(entity.id)) continue;
      const named = entity.params.station;
      const id = typeof named === 'string' ? `${entity.roomId}/${named}` : null;
      if (id === null || !this.stations.has(id)) continue;
      let points = this.workPoints.get(id);
      if (!points) this.workPoints.set(id, (points = []));
      points.push(entity.pose.position[0], entity.pose.position[2]);
    }
    for (const station of this.stations.values()) {
      if (!inRooms(rooms, station.entity.roomId)) continue;
      this.attachBoards(station);
      if (this.assembledByHand(station)) this.attachWorkArea(station);
    }
    // Every piece placed for a station, spawned or not (a part on a board is not): by placement.
    for (const room of rooms) {
      for (const placement of room.placements) {
        const { piece, station, material } = placement.params;
        const at =
          typeof station === 'string' ? this.stations.get(`${room.id}/${station}`) : undefined;
        if (typeof piece === 'string' && at) {
          this.placed.set(`${room.id}/${placement.id}`, {
            station: at,
            piece,
            item: placement.item,
            material: typeof material === 'string' ? material : null,
            shelf:
              typeof placement.params[SHELF_PARAM] === 'string'
                ? placement.params[SHELF_PARAM]
                : null,
          });
        }
      }
    }
    // Phase N8c: pieces another station had adopted, now that every station's placements are known.
    for (const id of [...this.unadopted]) {
      this.unadopted.delete(id);
      const entity = world.entity(id);
      if (entity) this.readopt(entity);
    }
    for (const station of this.stations.values()) {
      if (inRooms(rooms, station.entity.roomId) && this.physical(station)) this.refit(station);
    }
  }

  /** A station assembled by hand from pieces fitted on its apparatus (Phase N2: it has mounts). */
  private assembledByHand(station: Station): boolean {
    return this.physical(station) && (station.entity.item.mounts?.length ?? 0) > 0;
  }

  /** Records each wall instruction board of `station` for its Reset station offer (Phase N11, 2026-12-14). */
  private attachBoards(station: Station): void {
    const apparatus = station.entity;
    // A teacher's temporary demo station never claims the room station's wall board.
    if (station.id.includes('/demo.')) return;
    const boards = new Set<string>();
    for (const step of station.session.definition.procedure) {
      if (step.done.kind === 'inspected' && step.done.item !== apparatus.item.id) {
        boards.add(step.done.item);
      }
    }
    if (boards.size === 0) return;
    for (const entity of this.deps.world.allEntities()) {
      if (entity.roomId !== apparatus.roomId || entity === apparatus) continue;
      if (boards.has(entity.item.id)) this.boardStations.set(entity.id, station.id);
    }
  }

  /** Secondary action on a station's wall board (Phase N11, 2026-12-14): Reset station. */
  private boardOffer(targetId: string): InteractionAction | null {
    const stationId = this.boardStations.get(targetId);
    if (stationId === undefined || !this.stations.has(stationId)) return null;
    return {
      id: 'reset-station',
      label: this.deps.texts.ui('action.resetStation', 'Reset station'),
      afterTarget: true,
      isAvailable: () => this.stations.has(stationId),
      blocked: () => this.refusal(stationId, 'reset-station'),
      perform: () => {
        this.deps.events.publish('ExperimentCommand', {
          stationId,
          command: 'reset-station',
        });
      },
    };
  }

  /**
   * A by-hand station's work area besides its apparatus and pieces: its instructions board (any
   * placement in its room of an item its procedure says to inspect) and the bench its apparatus
   * stands on — a static body whose top is the apparatus's base and whose footprint holds it, unless
   * another station's apparatus stands on it too (a shared bench belongs to none).
   */
  private attachWorkArea(station: Station): void {
    const apparatus = station.entity;
    const boards = new Set<string>();
    for (const step of station.session.definition.procedure) {
      if (step.done.kind === 'inspected' && step.done.item !== apparatus.item.id) {
        boards.add(step.done.item);
      }
    }
    for (const entity of this.deps.world.allEntities()) {
      if (entity.roomId !== apparatus.roomId || entity === apparatus) continue;
      if (boards.has(entity.item.id)) {
        let points = this.workPoints.get(station.id);
        if (!points) this.workPoints.set(station.id, (points = []));
        points.push(entity.pose.position[0], entity.pose.position[2]);
      }
    }
    this.findBench(station);
  }

  /**
   * The bench a by-hand station's apparatus stands on now (`benches`): a static body whose top is the
   * apparatus's base and whose footprint holds it, unless another station's apparatus stands on it
   * too. None while it is carried (Phase N7: found again where it is set down).
   */
  private findBench(station: Station): void {
    const apparatus = station.entity;
    this.benches.delete(station.id);
    if (this.deps.hands.heldEntity === apparatus) return;
    const base = baseOf(apparatus);
    const footprint = emptyFootprint();
    let bench: Footprint | null = null;
    for (const entity of this.deps.world.allEntities()) {
      if (entity.roomId !== apparatus.roomId || entity === apparatus) continue;
      if (bench || entity.item.physical.body !== 'static' || this.stations.has(entity.id)) continue;
      const top = entity.pose.position[1] + entity.item.visual.size[1] / 2;
      if (Math.abs(top - base) > BENCH_TOP_TOLERANCE_M) continue;
      footprintInto(entity.pose.position, entity.item.visual.size, entity.pose.rotation, footprint);
      const [ax, , az] = apparatus.pose.position;
      if (footprintDistanceSq(footprint, ax, az) > 0) continue;
      let shared = false;
      for (const other of this.stations.values()) {
        if (other === station || other.entity.roomId !== apparatus.roomId) continue;
        if (this.deps.hands.heldEntity === other.entity) continue; // carried: on no bench
        const [ox, , oz] = other.entity.pose.position;
        const on = Math.abs(baseOf(other.entity) - top) <= BENCH_TOP_TOLERANCE_M;
        if (on && footprintDistanceSq(footprint, ox, oz) === 0) shared = true;
      }
      if (!shared) bench = { ...footprint };
    }
    if (bench) this.benches.set(station.id, bench);
  }

  /** Rebuilds each by-hand station's fitted pieces (`fittedParts`), reusing their lists. */
  private refreshFitted(): void {
    this.fittedStale = false;
    for (const list of this.fittedParts.values()) list.length = 0;
    for (const p of this.pieces.values()) {
      const mount = this.deps.entityStates.get(p.entity.id, 'mount');
      if (typeof mount !== 'string' || mount === '' || !this.assembledByHand(p.station)) continue;
      let list = this.fittedParts.get(p.station.id);
      if (!list) this.fittedParts.set(p.station.id, (list = []));
      list.push(p.entity);
    }
  }

  /**
   * Binds a container of a `physical-lab` station (its placement's `piece`, `material`, `fill`
   * checked against the station's workspace), making its state from the placement on first use.
   */
  private bind(entity: WorldEntity): void {
    const container = entity.item.container;
    const station = container && this.stationFor(entity);
    const workspace = station?.session.definition.workspace;
    if (!container || !station || !workspace || !this.physical(station)) return;
    const { piece, material, fill } = entity.params;
    const problem =
      typeof piece !== 'string' || !workspace.pieces.some((p) => p.id === piece)
        ? `names no piece of "${station.session.definition.id}"`
        : material !== undefined &&
            (typeof material !== 'string' || !workspace.materials.some((m) => m.id === material))
          ? `names no material of "${station.session.definition.id}"`
          : fill !== undefined && (typeof fill !== 'number' || typeof material !== 'string')
            ? 'has a fill (mL) without a material'
            : null;
    if (problem || typeof piece !== 'string') {
      this.deps.log.warn(`Container "${entity.id}" ${problem ?? ''}: not part of its station`);
      return;
    }
    const b: Bound = {
      entity,
      container,
      station,
      piece,
      material: typeof material === 'string' ? material : null,
    };
    this.bound.set(entity.id, b);
    this.deps.state.world.containers[entity.id] ??= this.initial(b);
    this.wrote(b);
    // A run is never saved: a tap comes back closed. A clamped vessel is held again where it was.
    if (container.tap) {
      this.deps.entityStates.set(entity.id, 'tapOpen', false);
      this.deps.entityStates.set(entity.id, 'run', false);
    }
    const at = this.clampOf(entity.id);
    if (at && !this.hold(b.entity, at.holder, at.clamp)) {
      this.deps.entityStates.set(entity.id, 'clamp', '');
    }
  }

  /** A container as its placement fills it (`fill` mL of its material, an AFFORDANCE volume). */
  private initial(b: Bound): ContainerState {
    const fill = b.entity.params.fill;
    return containerOf(b.material, toUl(typeof fill === 'number' ? fill : 0));
  }

  /**
   * A station with nothing to load: the bob always hangs there, the ball waits in its clamp — ready
   * once its workspace's before-run setup steps (if any) are done.
   */
  private attachReady(station: Station): void {
    this.stations.set(station.id, station);
    this.deps.experiments.setReady(station.id, this.pendingSetup(station) === null);
    this.changed(station);
  }

  private launcherStation(
    entity: WorldEntity,
    session: ExperimentSession,
    geometry: NonNullable<ItemDefinition['launcher']>,
  ): LauncherStation {
    const station: LauncherStation = {
      kind: 'launcher',
      id: entity.id,
      entity,
      session,
      muzzle: geometry.muzzle,
      launch: [0, 0, 0],
      direction: [1, 0, 0],
      base: 0,
      rise: 0,
      projectile: null,
      driven: false,
      flying: false,
      falling: false,
      fallS: 0,
      collided: false,
      leftAt: Infinity,
      landing: null,
      flagging: null,
    };
    this.aim(station);
    return station;
  }

  /**
   * The launcher's frame from where it stands now (D2: it is carried and set down anywhere): its
   * launch point, launch direction (its +x, level) and foot. Asked when a ball goes in and at RUN,
   * never during a run, so a run's path, trail and landing stay where it was flown.
   */
  private aim(station: LauncherStation): void {
    const { entity, muzzle, launch, direction } = station;
    const { position, rotation } = entity.pose;
    rotate(rotation, muzzle, this.touch);
    station.base = position[1] - entity.item.visual.size[1] / 2;
    // Upright by design (its tilt is locked): the muzzle stands its own height above the foot. Not
    // the rotated one, whose µrad of tilt left by the physics solver moved the model's height by µm.
    station.rise = muzzle[1];
    launch[0] = position[0] + this.touch[0];
    launch[1] = station.base + station.rise;
    launch[2] = position[2] + this.touch[2];
    rotate(rotation, X_AXIS, direction);
    const level = Math.hypot(direction[0], direction[2]) || 1;
    direction[0] /= level;
    direction[1] = 0;
    direction[2] /= level;
  }

  private pendulumStation(
    entity: WorldEntity,
    session: ExperimentSession,
    room: RoomDefinition,
    geometry: NonNullable<ItemDefinition['pendulum']>,
  ): PendulumStation {
    const pivot = this.onApparatus(entity, geometry.pivot);
    const [dx, , dz] = rotate(entity.pose.rotation, X_AXIS, [0, 0, 0]);
    const { min, max } = room.bounds;
    const side = (sign: number) =>
      Math.min(
        toWall(min[0], max[0], pivot[0], sign * dx),
        toWall(min[2], max[2], pivot[2], sign * dz),
      );
    return {
      kind: 'pendulum',
      id: entity.id,
      entity,
      session,
      pivot,
      swingX: [dx, 0, dz],
      pivotHeight: pivot[1] - min[1],
      reach: Math.min(side(1), side(-1)) - MARGIN,
      bobRadius: geometry.bobRadius,
      bobMass: geometry.bobMass,
    };
  }

  private dropStation(
    entity: WorldEntity,
    session: ExperimentSession,
    room: RoomDefinition,
    geometry: NonNullable<ItemDefinition['dropTower']>,
  ): DropStation {
    const { min, max } = room.bounds;
    const column = entity.item.visual.size[1];
    return {
      kind: 'drop',
      id: entity.id,
      entity,
      session,
      ballRadius: geometry.ballRadius,
      highest: Math.min(max[1] - min[1] - MARGIN, column) - 2 * geometry.ballRadius,
    };
  }

  /** A point given from the apparatus' base centre in its own frame, in world coordinates. */
  private onApparatus(entity: WorldEntity, local: Readonly<Vec3>): Vec3 {
    const { position, rotation } = entity.pose;
    const offset = rotate(rotation, local, [0, 0, 0]);
    const baseY = position[1] - entity.item.visual.size[1] / 2;
    return [position[0] + offset[0], baseY + offset[1], position[2] + offset[2]];
  }

  /**
   * Leaving the scene stops a run (its data is kept); the apparatus goes with the scene. With
   * `sceneId`, only that scene's stations (a neighbour going away), else every one.
   */
  private detach(sceneId?: string): void {
    const rooms = sceneId === undefined ? null : this.deps.world.roomsOf(sceneId);
    if (rooms) for (const room of rooms) this.attachedRooms.delete(room.id);
    else this.attachedRooms.clear();
    this.drop(
      [...this.stations.values()].filter(
        (station) => !rooms || inRooms(rooms, station.entity.roomId),
      ),
    );
  }

  /** Stations that go (their scene, or a portable apparatus put back into its store): forgotten. */
  private drop(leaving: readonly Station[]): void {
    for (const station of leaving) {
      if (station.session.state === 'running') this.deps.experiments.stop(station.id);
    }
    for (const station of leaving) {
      this.stations.delete(station.id);
      this.vessels.delete(station.id);
      this.workPoints.delete(station.id);
      this.fittedParts.delete(station.id);
      this.benches.delete(station.id);
      for (const [boardId, owner] of [...this.boardStations]) {
        if (owner === station.id) this.boardStations.delete(boardId);
      }
      this.stagingCache.delete(station.id);
      this.pieceStates.delete(station.id);
    }
    this.fittedStale = true;
    for (const b of [...this.bound.values()]) {
      if (leaving.includes(b.station)) this.bound.delete(b.entity.id);
    }
    for (const p of [...this.pieces.values()]) {
      if (!leaving.includes(p.station)) continue;
      this.pieces.delete(p.entity.id);
      this.slideCache.delete(p.entity.id);
      this.swinging.delete(p.entity.id);
    }
    for (const station of leaving) {
      this.drawing.delete(station.id);
      this.wired.delete(station.id);
    }
    for (const [id, p] of [...this.placed]) if (leaving.includes(p.station)) this.placed.delete(id);
  }

  /**
   * An entity spawned once its scene's stations are attached (a piece taken from its stock, a
   * circuit part taken off its board): bound as it is now.
   */
  private spawned(entity: WorldEntity): void {
    // Phase N7: a portable apparatus taken out of its store once its room's stations are attached;
    // or an apparatus that stands in its place spawned again (the teacher's demonstration has its
    // own in its place while it lasts, then the room's back).
    if (
      (entity.item.portable || typeof entity.params.experimentId === 'string') &&
      !this.stations.has(entity.id) &&
      this.attachedRooms.has(entity.roomId)
    ) {
      this.attachLate(entity);
      return;
    }
    if (this.stationFor(entity) === undefined) return;
    if (!this.bound.has(entity.id)) this.bind(entity);
    this.bindPiece(entity);
  }

  /** A piece despawned (put back into its stock): no longer one of its station's pieces. */
  private despawned(entityId: string): void {
    // Phase N7: a portable apparatus put back into its store takes its station with it.
    const own = this.stations.get(entityId);
    if (own) {
      this.drop([own]);
      this.relocateRoom(own.entity.roomId);
      return;
    }
    if (!this.pieces.delete(entityId)) return;
    if (this.deps.entityStates.get(entityId, STAGED_KEY) === true) {
      this.deps.entityStates.set(entityId, STAGED_KEY, false);
    }
    this.fittedStale = true;
    this.slideCache.delete(entityId);
    this.swinging.delete(entityId);
  }

  // ---- Phase N7: a portable apparatus (docs/phase-n7-free-bench.md §2) ----------------------

  /**
   * A portable apparatus taken out of its store after its room's stations attached: its station
   * made as `attach` makes one — its pieces bound (those out of their stock), the controls and board
   * it is worked from, its bench, the pieces placed for it, what was fitted on it fitted again.
   */
  private attachLate(entity: WorldEntity): void {
    const station = this.createStation(entity);
    if (!station) return;
    const { world } = this.deps;
    const placementId = entity.id.slice(entity.roomId.length + 1);
    for (const e of world.allEntities()) {
      if (e === entity || this.stationFor(e) !== station) continue;
      if (!this.bound.has(e.id)) this.bind(e);
      if (!this.pieces.has(e.id)) this.bindPiece(e);
      if (typeof e.params[SHELF_PARAM] === 'string' || this.pieces.has(e.id)) continue;
      if (e.roomId !== entity.roomId || e.params.station !== placementId) continue;
      let points = this.workPoints.get(station.id);
      if (!points) this.workPoints.set(station.id, (points = []));
      points.push(e.pose.position[0], e.pose.position[2]);
    }
    this.attachBoards(station);
    if (this.assembledByHand(station)) this.attachWorkArea(station);
    for (const placement of world.room(entity.roomId)?.placements ?? []) {
      const { piece, station: named, material } = placement.params;
      if (typeof piece !== 'string' || named !== placementId) continue;
      this.placed.set(`${entity.roomId}/${placement.id}`, {
        station,
        piece,
        item: placement.item,
        material: typeof material === 'string' ? material : null,
        shelf:
          typeof placement.params[SHELF_PARAM] === 'string' ? placement.params[SHELF_PARAM] : null,
      });
    }
    if (this.physical(station)) this.refit(station);
    this.relocateRoom(entity.roomId);
  }

  /** A portable apparatus lifted from where it stood: on no bench, at no work position. */
  private lifted(station: Station): void {
    this.benches.delete(station.id);
    this.stagingCache.delete(station.id);
    this.deps.entityStates.set(station.id, AT_WORK_KEY, false);
    this.relocateRoom(station.entity.roomId);
  }

  /**
   * A set-down or a turn came to rest (physics): a station whose apparatus it is recomputes what
   * follows from where it stands — its bench (and its neighbours'), the work position it is at, a
   * launcher's frame, what is fitted on it posed there. A workspace piece updates whether it rests
   * at its station's fixed staging slot (`STAGED_KEY`). Once per move, never per frame.
   */
  private settled(entityId: string): void {
    const station = this.stations.get(entityId);
    if (!station) {
      this.markStaged(entityId);
      return;
    }
    this.stagingCache.delete(station.id);
    if (station.kind === 'launcher' && station.session.state !== 'running' && !station.flying) {
      this.aim(station);
    }
    if (station.entity.item.portable) this.markAtWork(station.entity);
    this.relocateRoom(station.entity.roomId);
    for (const p of this.pieces.values()) {
      if (p.station !== station) continue;
      const at = this.fittedOf(p.entity.id);
      if (at) this.posePiece(p, at);
    }
    this.changed(station);
  }

  /** Every by-hand station's bench in a room found again (one moved: a bench shared or freed). */
  private relocateRoom(roomId: string): void {
    for (const station of this.stations.values()) {
      if (station.entity.roomId === roomId && this.assembledByHand(station)) {
        this.findBench(station);
      }
    }
  }

  /** Whether a portable apparatus stands at a bench's work position now (entity state). */
  private markAtWork(entity: WorldEntity): void {
    const held = this.deps.hands.heldEntity === entity;
    const at = held ? null : workPositionOf(entity, this.deps.world.allEntities(), this.workAt);
    this.deps.entityStates.set(entity.id, AT_WORK_KEY, at !== null);
  }

  /**
   * Whether work position `place` of bench `surfaceId` has another apparatus than `held` on it
   * (physics asks as it plans a set-down there): a station's apparatus standing on that bench's top
   * whose box covers the place, or whose centre is within WORK_SNAP_M of it. Carried ones are on none.
   */
  placeTaken(held: WorldEntity, surfaceId: string, place: string): boolean {
    const bench = this.deps.world.entity(surfaceId);
    const at = bench?.item.workPositions?.find((p) => p.id === place)?.at;
    if (!bench || !at) return false;
    const point = workPoint(bench, at, this.workAt);
    const footprint = this.scratchFootprint;
    for (const station of this.stations.values()) {
      const other = station.entity;
      if (other === held || other.roomId !== bench.roomId) continue;
      if (this.deps.hands.heldEntity === other) continue;
      if (Math.abs(baseOf(other) - point[1]) > ON_TOP_TOLERANCE_M) continue;
      footprintInto(other.pose.position, other.item.visual.size, other.pose.rotation, footprint);
      const [ox, , oz] = other.pose.position;
      if (
        footprintDistanceSq(footprint, point[0], point[2]) === 0 ||
        Math.hypot(ox - point[0], oz - point[2]) <= WORK_SNAP_M
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * The station's fixed staging layout in world coordinates (relative to the bench it stands on,
   * or to the station itself on the floor). Cached until the station moves or detaches; null while
   * the station is held in the hands or has no stocked pieces.
   */
  stagingLayout(
    stationId: string,
  ): { readonly frame: StationFrame; readonly slots: readonly WorldStagingSlot[] } | null {
    const station = this.stations.get(stationId);
    if (!station || this.deps.hands.heldEntity === station.entity) return null;
    const cached = this.stagingCache.get(stationId);
    if (cached) return cached;
    const built = this.computeStationLayout(station);
    if (built) this.stagingCache.set(stationId, built);
    return built;
  }

  /**
   * Writes the world staging slot pose and box size of workspace piece `pieceId` at `stationId`
   * into `out` (zero allocation). False when the station is not placed or has no slot for `pieceId`.
   */
  guideSlotFor(
    stationId: string,
    pieceId: string,
    out: { position: Vec3; rotation: Quat; size: Vec3 },
  ): boolean {
    const layout = this.stagingLayout(stationId);
    if (!layout) return false;
    const found = layout.slots.find((s) => s.slot.piece === pieceId);
    if (!found) return false;
    for (let i = 0; i < 3; i++) {
      out.position[i] = found.position[i] ?? 0;
      out.size[i] = found.slot.size[i] ?? 0;
    }
    for (let i = 0; i < 4; i++) out.rotation[i] = found.rotation[i] ?? 0;
    return true;
  }

  /**
   * Snaps a held workspace piece set down near its station's fixed staging slot (physics asks on
   * both `planSetDown` and `previewSetDown`). Returns the matched piece id and writes its world
   * `(x, z)` and canonical facing `yaw` into `out`, or null when the aim is not near a free slot.
   */
  snapStagingSlot(
    held: WorldEntity,
    surfaceId: string | null,
    spot: Readonly<Vec3>,
    out: { x: number; z: number; yaw: number },
  ): string | null {
    if (held.item.portable || typeof held.params.piece !== 'string') return null;
    const guided = this.deps.guidedPlace?.() ?? null;
    let bestDistance = Infinity;
    let best: WorldStagingSlot | null = null;
    for (const station of this.stations.values()) {
      const layout = this.stagingLayout(station.id);
      if (!layout) continue;
      if (layout.frame.surface === 'bench') {
        if (layout.frame.surfaceId !== undefined && surfaceId !== layout.frame.surfaceId) continue;
      } else if (surfaceId !== null) {
        continue;
      }
      if (Math.abs(spot[1] - layout.frame.origin[1]) > SLOT_SURFACE_TOLERANCE_M) continue;
      for (const ws of layout.slots) {
        if (!this.matchesStagingPiece(held, station, ws.slot.piece)) continue;
        const isGuided =
          guided !== null &&
          guided.experimentId === station.session.definition.id &&
          guided.piece === ws.slot.piece;
        const radius = isGuided ? GUIDE_SLOT_SNAP_M : SLOT_SNAP_M;
        const d = Math.hypot(spot[0] - ws.position[0], spot[2] - ws.position[2]);
        if (d > radius || d >= bestDistance) continue;
        if (this.slotOccupiedByOther(held.id, ws.position)) continue;
        bestDistance = d;
        best = ws;
      }
    }
    if (!best) return null;
    out.x = best.position[0];
    out.z = best.position[2];
    out.yaw = best.yaw;
    return best.slot.piece;
  }

  private computeStationLayout(
    station: Station,
  ): { readonly frame: StationFrame; readonly slots: readonly WorldStagingSlot[] } | null {
    const workspace = station.session.definition.workspace;
    if (!workspace) return null;
    const apparatus = station.entity;
    const ownPiece = apparatus.params.piece;
    const inputs: { piece: string; size: Readonly<Vec3> }[] = [];
    for (const w of workspace.pieces) {
      if (w.id === ownPiece) continue;
      let stocked = false;
      let size: Readonly<Vec3> | null = null;
      for (const q of this.placed.values()) {
        if (q.station !== station || q.piece !== w.id) continue;
        if (q.shelf !== null) stocked = true;
        if (!size) size = this.deps.itemOf?.(q.item)?.visual.size ?? null;
      }
      if (!stocked || !size) continue;
      inputs.push({ piece: w.id, size });
    }
    if (inputs.length === 0) return null;

    const bench = this.supportingBenchOf(apparatus);
    let frame: StationFrame;
    if (bench) {
      const wp = bench.item.workPositions?.[0]?.at ?? ([0, 0] as const);
      workPoint(bench, wp, this.layoutOrigin);
      const origin: Vec3 = [this.layoutOrigin[0], this.layoutOrigin[1], this.layoutOrigin[2]];
      const yaw = headingOf(bench.pose.rotation);
      const benchFrame: StationFrame = {
        origin,
        yaw,
        rotation: [
          bench.pose.rotation[0],
          bench.pose.rotation[1],
          bench.pose.rotation[2],
          bench.pose.rotation[3],
        ],
        surface: 'bench',
        surfaceId: bench.id,
        benchSize: [bench.item.visual.size[0], bench.item.visual.size[2]],
        surfaceOffset: [-wp[0], -wp[1]],
        baseOffset: [0, 0],
      };
      const local = toFrameLocal(
        benchFrame,
        apparatus.pose.position,
        headingOf(apparatus.pose.rotation),
      );
      const baseOffset: readonly [number, number] =
        Math.hypot(local.at[0], local.at[1]) <= 0.05 ? [0, 0] : local.at;
      frame = { ...benchFrame, baseOffset };
    } else {
      const yaw = headingOf(apparatus.pose.rotation);
      const half = yaw / 2;
      frame = {
        origin: [apparatus.pose.position[0], baseOf(apparatus), apparatus.pose.position[2]],
        yaw,
        rotation: [0, Math.sin(half), 0, Math.cos(half)],
        surface: 'floor',
        surfaceId: null,
        benchSize: null,
        baseOffset: [0, 0],
      };
    }

    const support =
      frame.surface === 'bench' && frame.benchSize
        ? ({
            surface: 'bench',
            width: frame.benchSize[0],
            depth: frame.benchSize[1],
            baseOffset: frame.baseOffset,
            ...(frame.surfaceOffset ? { surfaceOffset: frame.surfaceOffset } : {}),
          } as const)
        : ({ surface: 'floor' } as const);
    const localSlots = computeStagingLayout(apparatus.item.visual.size, inputs, support);
    const slots = localSlots.map((slot) => slotWorldPose(frame, slot, [0, 0, 0], [0, 0, 0, 1]));
    return { frame, slots };
  }

  /** Static bench entity directly supporting `apparatus`, or null when standing on the floor. */
  private supportingBenchOf(apparatus: WorldEntity): WorldEntity | null {
    const base = baseOf(apparatus);
    const [ax, , az] = apparatus.pose.position;
    for (const entity of this.deps.world.allEntities()) {
      if (entity.roomId !== apparatus.roomId || entity === apparatus) continue;
      if (entity.item.physical.body !== 'static' || !entity.item.workPositions) continue;
      if (Math.abs(topOf(entity) - base) > ON_TOP_TOLERANCE_M) continue;
      footprintInto(
        entity.pose.position,
        entity.item.visual.size,
        entity.pose.rotation,
        this.layoutFootprint,
      );
      if (footprintDistanceSq(this.layoutFootprint, ax, az) === 0) return entity;
    }
    return null;
  }

  /** Whether `entity` can occupy staging slot `pieceId` of `station` (its own piece or interchangeable). */
  private matchesStagingPiece(entity: WorldEntity, station: Station, pieceId: string): boolean {
    const p = this.pieces.get(entity.id);
    if (p && p.station === station && p.piece === pieceId) return true;
    for (const q of this.placed.values()) {
      if (q.station === station && q.piece === pieceId && q.item === entity.item.id) return true;
    }
    return false;
  }

  /** Whether another loose piece (not `entityId`) already rests on `pos`. */
  private slotOccupiedByOther(entityId: string, pos: Readonly<Vec3>): boolean {
    const heldId = this.deps.hands.heldEntity?.id ?? null;
    for (const p of this.pieces.values()) {
      const id = p.entity.id;
      if (id === entityId || id === heldId || this.fittedOf(id)) continue;
      if (this.deps.world.entity(id) !== p.entity) continue;
      const [px, py, pz] = p.entity.pose.position;
      if (
        Math.abs(py - pos[1]) <= SLOT_SURFACE_TOLERANCE_M &&
        Math.hypot(px - pos[0], pz - pos[2]) <= 0.06
      ) {
        return true;
      }
    }
    return false;
  }

  /** Updates `STAGED_KEY` when a non-station workspace piece settles. */
  private markStaged(entityId: string): void {
    const entity = this.deps.world.entity(entityId);
    if (!entity || entity.item.portable || typeof entity.params.piece !== 'string') return;
    if (this.fittedOf(entityId)) {
      this.deps.entityStates.set(entityId, STAGED_KEY, true);
      return;
    }
    const [ex, , ez] = entity.pose.position;
    const base = baseOf(entity);
    let staged = false;
    for (const station of this.stations.values()) {
      const layout = this.stagingLayout(station.id);
      if (!layout) continue;
      if (Math.abs(base - layout.frame.origin[1]) > SLOT_SURFACE_TOLERANCE_M) continue;
      for (const ws of layout.slots) {
        if (!this.matchesStagingPiece(entity, station, ws.slot.piece)) continue;
        if (Math.hypot(ex - ws.position[0], ez - ws.position[2]) <= SLOT_SETTLE_M) {
          staged = true;
          break;
        }
      }
      if (staged) break;
    }
    this.deps.entityStates.set(entityId, STAGED_KEY, staged);
  }

  /** Why a station's apparatus may not be moved now (carried, turned): its run goes, or null. */
  private runningBlock(station: Station): string | null {
    const flying = station.kind === 'launcher' && station.flying;
    return station.session.state === 'running' || flying
      ? this.deps.texts.ui('station.waitForRun', 'Wait until the run has finished.')
      : null;
  }

  /**
   * Why a portable apparatus may not be picked up now, or null. Not while its run goes. What is
   * fitted on it comes with it (N3-A's rule) — only what is physically on it: a piece fitted on its
   * own mount that stands beside it (a pulley clamped to the bench's edge, a blower on the bench)
   * is taken off first. A wired board (a station with a circuit, Phase N): its circuit does not come
   * along; anything fitted is taken off first.
   */
  private carryBlock(station: Station): string | null {
    const running = this.runningBlock(station);
    if (running) return running;
    const { texts } = this.deps;
    const apparatus = station.entity;
    const [w, , d] = apparatus.item.visual.size;
    const circuit = station.session.definition.workspace?.circuit !== undefined;
    for (const p of this.pieces.values()) {
      if (p.station !== station) continue;
      const at = this.fittedOf(p.entity.id);
      if (!at) continue;
      if (circuit) {
        return texts.ui(
          'station.circuitStays',
          'Take the circuit apart first: a wired board is not carried.',
        );
      }
      if (at.holder !== apparatus) continue; // on a piece on it: it goes as that piece goes
      const [mx, , mz] = at.mount.at;
      if (Math.abs(mx) > w / 2 + ON_IT_MARGIN_M || Math.abs(mz) > d / 2 + ON_IT_MARGIN_M) {
        return texts.ui('station.besideFirst', 'Take the {piece} off first: it stands beside it.', {
          piece: texts.of(p.entity.item, 'displayName'),
        });
      }
    }
    return null;
  }

  /**
   * Why the held apparatus may not go back into its store now (StockSystem asks), or null: with a
   * piece fitted on it, that piece comes off first.
   */
  storeBlock(entityId: string): string | null {
    const station = this.stations.get(entityId);
    if (!station) return null;
    for (const p of this.pieces.values()) {
      if (p.station === station && this.fittedOf(p.entity.id) !== null) {
        return this.deps.texts.ui('station.piecesOffFirst', 'Take its pieces off first.');
      }
    }
    return null;
  }

  // ---- commands -----------------------------------------------------------------------------

  /**
   * Why `command` would be refused at station `stationId` now, or null: the same text its 3D
   * control's guard gives (a workspace shows it beside the disabled control). `parameter` for
   * adjust (`value` > 0 raises, else lowers) and set (`value` the new value); `parameter` names
   * the step for setup. Changes nothing and logs nothing.
   */
  refusal(
    stationId: string,
    command: StationCommand,
    parameter?: string,
    value?: number,
  ): string | null {
    const station = this.stations.get(stationId);
    if (!station) {
      return this.deps.texts.ui('station.unknown', 'There is no apparatus here.');
    }
    return (
      this.lockOf(station.id, command) ?? this.refusalAt(station, command, parameter, value, false)
    );
  }

  /** Why the player may not change station `stationId` now: another player in the room works it. */
  private lockOf(stationId: string, command: StationCommand): string | null {
    if (command === 'view' || command === 'open-workspace') return null;
    const name = this.deps.lockedBy?.(stationId) ?? null;
    return name === null
      ? null
      : this.deps.texts.ui('room.stationTaken', '{name} is working this apparatus.', { name });
  }

  private refusalAt(
    station: Station,
    command: StationCommand,
    parameter: string | undefined,
    value: number | undefined,
    pressed: boolean,
  ): string | null {
    const { texts } = this.deps;
    const session = station.session;
    if (this.deps.isPlanned?.(session.definition.id)) {
      return texts.ui('station.comingSoon', 'This experiment is coming soon.');
    }
    switch (command) {
      case 'load':
        return session.state === 'running'
          ? texts.ui('station.waitForRun', 'Wait until the run has finished.')
          : null;
      case 'unload':
        return null;
      case 'run':
        // A driven run starts with its first accepted drop (`transfer`), never from a button.
        // A release is RUN (the bob let go): never a button, whatever else would refuse it.
        return (
          this.runByRelease(station) ??
          this.runBySwitch(station) ??
          this.runByTrigger(station) ??
          this.runByPower(station) ??
          this.runBlock(station, pressed) ??
          (session.driven
            ? texts.ui('station.runByHand', 'This run starts when you add the first drop by hand.')
            : null)
        );
      case 'stop':
        return session.state === 'running'
          ? null
          : texts.ui('station.nothingRunning', 'Nothing is running.');
      case 'reset':
        return session.run ? null : texts.ui('station.nothingToReset', 'There is no run to reset.');
      case 'adjust':
        return this.dialBlock(station, parameter, value === undefined || value > 0 ? 1 : -1);
      // A physical lab's steps and material settings are done by hand, never asked for by a
      // command (no second input path into its session); its dials still `adjust`.
      case 'set':
        return this.physical(station)
          ? this.byHand()
          : this.setBlock(station, parameter, value ?? Number.NaN);
      case 'setup':
        return this.physical(station) ? this.byHand() : this.setupBlock(station, parameter ?? '');
      case 'clear':
        if (!session.definition.workspace) return this.noWorkspace();
        return session.state === 'running'
          ? texts.ui('station.stopBeforeClear', 'Stop the run before clearing the bench.')
          : null;
      case 'reset-station':
        return this.runningBlock(station);
      case 'view':
        return hasResults(session)
          ? null
          : texts.ui('station.noResults', 'No results yet: run the experiment first.');
      case 'open-workspace':
        return session.definition.presentation === 'physical-3d' || this.physical(station)
          ? this.noWorkspace()
          : null;
    }
  }

  private command({
    stationId,
    command,
    parameter,
    direction,
    value,
    step,
    from,
    params,
  }: GameEvents['ExperimentCommand']): void {
    const station = this.stations.get(stationId);
    if (!station) return;
    const { experiments, events } = this.deps;
    if (from !== undefined) {
      // Another player's command (Phase M): their settings first, as they have them now (a dial
      // stepped from another value would drift), then what they did; never what needs a hand.
      for (const [id, to] of Object.entries(params ?? {})) {
        if (station.session.parameters[id] === to) continue;
        if (experiments.set(station.id, id, to) === null) this.adjusted(station, id);
      }
      if (command === 'adjust' || command === 'set' || command === 'load' || command === 'unload') {
        this.changed(station);
        return;
      }
    }
    const asked =
      command === 'setup'
        ? step
        : command === 'set' || command === 'adjust'
          ? parameter
          : undefined;
    const reason =
      (from === undefined ? this.lockOf(stationId, command) : null) ??
      this.refusalAt(station, command, asked, command === 'adjust' ? direction : value, false);
    if (reason !== null) {
      // Refused: nothing changes; the player reads why (a 3D control's guard said so already).
      // Another player's, refused here (this copy differs: no ball loaded…): only logged.
      if (from === undefined) {
        events.publish('ActionBlocked', { entityId: stationId, actionId: command, reason });
      } else {
        this.deps.log.info(`${from}'s ${command} at ${stationId} not followed: ${reason}`);
      }
      return;
    }
    switch (command) {
      case 'load':
        if (station.kind === 'launcher') this.load(station);
        break;
      case 'unload':
        if (station.kind === 'launcher') this.unload(station);
        break;
      case 'run':
        this.run(station);
        break;
      case 'stop':
        experiments.stop(station.id);
        break;
      case 'reset':
        this.reset(station);
        break;
      case 'adjust':
        if (parameter !== undefined && direction !== undefined) {
          this.adjust(station, parameter, direction);
        }
        break;
      case 'set':
        if (parameter !== undefined && value !== undefined) this.set(station, parameter, value);
        break;
      case 'setup':
        if (step !== undefined) this.setup(station, step);
        break;
      case 'clear':
        this.clearSetup(station);
        break;
      case 'reset-station':
        this.resetStation(station.id);
        break;
      case 'view':
        if (!hasResults(station.session)) return;
        if (station.session.state === 'completed') this.mark(station, 'viewed');
        events.publish('ExperimentResultsViewed', { stationId });
        break;
    }
    this.changed(station);
  }

  private load(station: LauncherStation): void {
    const { hands } = this.deps;
    const held = hands.heldEntity;
    if (this.loadedBall(station) || station.session.state === 'running' || !held) return;
    if (!held.item.tags.includes(this.accepts(station))) return;
    // By hand (Phase N3) no RESET button: the next ball loaded is the next run's — the last run is
    // done with, its ball left where it came down (not put back into the launcher).
    if (station.session.run && this.physical(station)) {
      station.projectile = null;
      this.reset(station);
    }
    if (!hands.place()) return;
    this.mount(station, held);
    this.mark(station, 'loaded');
  }

  private unload(station: LauncherStation): void {
    const ball = this.loadedBall(station);
    if (!ball || station.session.state === 'running') return;
    this.deps.driver.stopDriving(ball.id);
    station.driven = false;
    station.projectile = null;
    this.deps.entityStates.set(station.id, 'loaded', '');
    this.deps.experiments.setReady(station.id, false);
    if (!this.deps.hands.heldEntity) this.deps.hands.grab(ball);
  }

  private run(station: Station): void {
    // A run starts from the model's start: what the hand moved is drawn from the run now.
    this.handPlaced.delete(station.id);
    if (station.kind !== 'launcher') {
      // Nothing to launch: from here on the model is where the bob or the ball is.
      if (this.runBlock(station)) return;
      // An adjustment off never stops it (D5): the run is flagged and the player told so; so is
      // a piece fitted wrong or left unfinished (Phase N8c).
      const flags = this.offAdjustments(station);
      const problem = this.deps.experiments.start(
        station.id,
        this.apparatus(station),
        this.limits(station),
        [...flags.map((step) => step.id), ...this.fitFlags(station)],
      );
      if (problem) return;
      for (const step of flags) {
        const adjust = step.adjust;
        if (!adjust) continue;
        const text = this.deps.texts.of(adjust, 'notice');
        this.deps.events.publish('ExperimentNotice', { stationId: station.id, text });
      }
      // Phase N8a: a piece fitted wrong or unfinished — the run goes as assembled, the player told.
      for (const text of this.fitNotices(station)) {
        this.deps.events.publish('ExperimentNotice', { stationId: station.id, text });
      }
      return;
    }
    const ball = this.loadedBall(station);
    if (!ball || this.runBlock(station)) return;
    // Fired from where the launcher stands now (D2), the ball at its launch point.
    this.aim(station);
    this.placeAt(station, ball, 0, this.launchHeight(station, this.radiusOf(ball)));
    // Phase N8d: as at any station by hand, an adjustment off or a piece fitted wrong flags the
    // run and tells the player (the landing's flags are added to the record when it lands).
    const off = this.offAdjustments(station);
    const problem = this.deps.experiments.start(
      station.id,
      this.apparatus(station),
      this.limits(station),
      [...off.map((step) => step.id), ...this.fitFlags(station)],
    );
    if (problem) return;
    for (const step of off) {
      const adjust = step.adjust;
      if (!adjust) continue;
      const text = this.deps.texts.of(adjust, 'notice');
      this.deps.events.publish('ExperimentNotice', { stationId: station.id, text });
    }
    for (const text of this.fitNotices(station)) {
      this.deps.events.publish('ExperimentNotice', { stationId: station.id, text });
    }
    // The ball leaves the launcher: the launcher is empty, the model now places the ball.
    this.deps.entityStates.set(station.id, 'loaded', '');
    this.deps.experiments.setReady(station.id, false);
    this.forgetLanding(station);
    station.flying = true;
  }

  // ---- a launched ball (D2) -----------------------------------------------------------------

  /**
   * One frame of a flight: the ball moves to the model's position now unless something is in the
   * way (the sweep). Ground at the launcher's foot level is the model's own landing: the ball goes
   * on along the path, which ends there. Anything else met first takes the ball out of the model —
   * physics has it from there at the model's velocity: ground met is the landing (another height),
   * anything else a collision, watched until it lands. A run ended by the model: the ball is at
   * the model's landing point; ground under it there is the clean landing (the ball rests there),
   * none (it flew off the bench's edge) and physics lets it fall on.
   */
  private fly(station: LauncherStation): void {
    const run = station.session.run;
    const ball = station.projectile;
    if (!run || !ball) {
      station.flying = false;
      return;
    }
    const radius = this.radiusOf(ball);
    const from = ball.pose.position;
    const to = toWorld(station, radius, run.value('x'), run.value('y'), this.flightTo);
    const hit = this.deps.flight.castBall(ball.id, from, to, station.id);
    if (hit) {
      const f = hit.fraction;
      const lowest = from[1] + (to[1] - from[1]) * f - radius;
      if (!(isGround(hit.normal) && atLevel(lowest, station.base))) {
        for (let i = 0; i < 3; i++) from[i] = (from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * f;
        station.leftAt = run.time;
        const ground = isGround(hit.normal);
        if (!ground) station.collided = true;
        this.handOver(station, ball, run.value('vx'), run.value('vy'), !ground);
        if (ground) this.land(station, touchPoint(from, radius, hit.normal, this.touch));
        return;
      }
    }
    for (let i = 0; i < 3; i++) from[i] = to[i] ?? 0;
    const state = station.session.state;
    if (state === 'running') return;
    station.flying = false;
    if (state === 'completed') {
      if (this.groundUnder(station, ball, radius)) {
        // Landed where the model says: from here on Rapier owns it (it rests there).
        this.deps.driver.stopDriving(ball.id);
        station.driven = false;
        this.touch[0] = from[0];
        this.touch[1] = station.base;
        this.touch[2] = from[2];
        this.land(station, this.touch);
      } else {
        this.handOver(station, ball, run.value('vx'), run.value('vy'), true);
      }
    } // stopped: it stays where the measurement stopped until RESET
    this.changed(station);
  }

  /** Whether ground at the launcher's foot level is under the ball (a short sweep down). */
  private groundUnder(station: LauncherStation, ball: WorldEntity, radius: number): boolean {
    const at = ball.pose.position;
    const reach = 2 * LEVEL_TOLERANCE_M;
    for (let i = 0; i < 3; i++) {
      this.probeFrom[i] = at[i] ?? 0;
      this.probeTo[i] = at[i] ?? 0;
    }
    this.probeFrom[1] += reach;
    this.probeTo[1] -= reach;
    const hit = this.deps.flight.castBall(ball.id, this.probeFrom, this.probeTo, station.id);
    if (!hit || !isGround(hit.normal)) return false;
    const lowest = this.probeFrom[1] - 2 * reach * hit.fraction - radius;
    return atLevel(lowest, station.base);
  }

  /** The ball handed to physics at the model's velocity; `watch`: it has not landed yet. */
  private handOver(
    station: LauncherStation,
    ball: WorldEntity,
    vx: number,
    vy: number,
    watch: boolean,
  ): void {
    const v = this.flightVelocity;
    v[0] = station.direction[0] * vx;
    v[1] = vy;
    v[2] = station.direction[2] * vx;
    station.flying = false;
    station.driven = false;
    this.deps.flight.launch(ball.id, v);
    if (watch) {
      station.falling = true;
      station.fallS = 0;
      this.deps.flight.watchTouches(ball.id, true);
    }
    this.changed(station);
  }

  /**
   * The ball first touched the ground at `point` (its lowest point): the landing measured from
   * the launcher's foot, the player told what it noted (red notes), and its flags put on the run's
   * record — now, or once the run has ended if the model still flies.
   */
  private land(station: LauncherStation, point: Readonly<Vec3>): void {
    if (station.falling && station.projectile) {
      this.deps.flight.watchTouches(station.projectile.id, false);
    }
    station.falling = false;
    const { launch, base } = station;
    this.foot[0] = launch[0];
    this.foot[1] = base;
    this.foot[2] = launch[2];
    const landing = measureLanding(this.foot, point, station.collided);
    station.landing = landing;
    const run = station.session.run;
    if (run && landing.flags.length > 0) {
      station.flagging = run.runId;
      this.flagRecord(station);
    }
    const { texts, events } = this.deps;
    if (landing.collided) {
      events.publish('ExperimentNotice', {
        stationId: station.id,
        text: texts.ui(
          'station.landedAfterHit',
          'The ball met something before it landed: the distance is to where it came down after it.',
        ),
      });
    }
    if (landing.heightChanged) {
      events.publish('ExperimentNotice', {
        stationId: station.id,
        text: texts.ui(
          'station.landedElsewhere',
          'The ball landed at another height than the launcher stands at: the model’s range is for level ground.',
        ),
      });
    }
    this.changed(station);
  }

  /** The landing's flags onto its run's record once the run has ended (or forgotten with it). */
  private flagRecord(station: LauncherStation): void {
    const runId = station.flagging;
    const flags = station.landing?.flags;
    if (runId === null) return;
    if (flags && this.deps.experiments.flagRun(station.id, runId, flags)) {
      station.flagging = null;
    } else if (!flags || station.session.run?.runId !== runId) {
      station.flagging = null; // the run is gone without a record
    }
  }

  /** A falling ball no longer watched: caught, given up, or its run discarded. */
  private stopFalling(station: LauncherStation): void {
    if (!station.falling) return;
    station.falling = false;
    if (station.projectile) this.deps.flight.watchTouches(station.projectile.id, false);
    this.changed(station);
  }

  /** A new run or a RESET: nothing of the last landing is drawn or still to be noted. */
  private forgetLanding(station: LauncherStation): void {
    this.stopFalling(station);
    station.flagging = null;
    station.landing = null;
    station.collided = false;
    station.leftAt = Infinity;
  }

  /** RESET: the run discarded, after-run steps to do again; the before-run setup stays. */
  private reset(station: Station): void {
    if (this.discardRun(station)) {
      this.mark(station, 'reset');
      // After-run steps read the run that is gone: the next run is read anew.
      for (const step of stepsOf(station)) {
        if (step.phase === 'after-run') {
          this.deps.entityStates.set(station.id, setupKey(step.id), false);
        }
      }
    }
  }

  /** Discards the run (true if it did); a launched ball goes back unless the player has it. */
  private discardRun(station: Station): boolean {
    if (station.kind === 'launcher') {
      // The ball as the world has it now: one put away and taken out again is a new entity.
      const ball = station.projectile && this.deps.world.entity(station.projectile.id);
      station.flying = false;
      // A landing noted while the model still flew goes on the record the reset makes.
      const pending = station.flagging;
      const flags = station.landing?.flags ?? [];
      this.forgetLanding(station);
      this.aim(station); // the run goes: the next is fired from where the launcher stands now
      if (ball && this.deps.hands.heldEntity !== ball) {
        this.mount(station, ball);
      } else {
        station.projectile = null;
      }
      const reset = this.deps.experiments.reset(station.id) === null;
      if (pending !== null) this.deps.experiments.flagRun(station.id, pending, flags);
      return reset;
    }
    return this.deps.experiments.reset(station.id) === null;
  }

  private adjust(station: Station, parameter: string, direction: 1 | -1): void {
    if (this.deps.experiments.adjust(station.id, parameter, direction) !== null) return;
    this.adjusted(station, parameter);
  }

  private set(station: Station, parameter: string, value: number): void {
    // Choosing the current setting again changes nothing, so it adjusts nothing.
    if (station.session.settingFor(parameter, value) === station.session.parameters[parameter]) {
      return;
    }
    if (this.deps.experiments.set(station.id, parameter, value) !== null) return;
    this.adjusted(station, parameter);
  }

  /** A parameter changed: mirrored into its entity state, the `adjusted` milestones marked. */
  private adjusted(station: Station, parameter: string): void {
    this.deps.entityStates.set(
      station.id,
      `param.${parameter}`,
      station.session.parameters[parameter] ?? Number.NaN,
    );
    this.mark(station, 'adjusted');
    this.mark(station, `adjusted:${parameter}`);
    // Another material may need other setup steps (`when`): RUN waits for them.
    if (station.session.definition.workspace) this.syncSetupReady(station);
    // The supply's knob turned (Phase N): the board's voltage follows it.
    if (station.session.definition.workspace?.circuit?.volts === parameter) {
      this.syncSupply(station);
    }
  }

  /** Marks a setup step done (the gate allowed it); the last before-run step makes it ready. */
  private setup(station: Station, step: string): void {
    this.deps.entityStates.set(station.id, setupKey(step), true);
    this.syncSetupReady(station);
    this.mark(station, `setup:${step}`);
  }

  /**
   * Resets a whole station back to its clean shelf-and-bench state (Phase N11, 2026-12-14):
   * returns every loose, held, fitted or plugged piece of `stationId` to its own shelf slot
   * (`StockSystem`), returns the apparatus base to its home bench in its home pose, clears
   * setup/staged/parameter state and any active run, and **keeps `session.history`**.
   * Returns false if the station does not exist or is currently running.
   */
  resetStation(stationId: string): boolean {
    const station = this.stations.get(stationId);
    if (!station || this.runningBlock(station) !== null) return false;
    const { hands, entityStates, experiments, driver, world, state, stock, circuits } = this.deps;

    // 1. Discard any current run (keeping session.history) and unload launcher projectile.
    if (station.kind === 'launcher') {
      const ball = station.projectile ? (world.entity(station.projectile.id) ?? null) : null;
      const pending = station.flagging;
      const flags = station.landing?.flags ?? [];
      station.flying = false;
      this.forgetLanding(station);
      if (ball && station.driven) driver.stopDriving(ball.id);
      station.driven = false;
      station.projectile = null;
      entityStates.set(station.id, 'loaded', '');
      if (station.session.run) experiments.reset(station.id);
      if (pending !== null) experiments.flagRun(station.id, pending, flags);
      experiments.setReady(station.id, false);
      if (ball) {
        if (hands.heldEntity === ball) hands.place();
        if (entityStates.get(ball.id, STAGED_KEY) === true) {
          entityStates.set(ball.id, STAGED_KEY, false);
        }
        if (stock?.slotOf(ball.id)) stock.restore(ball.id);
        else this.restorePose(ball);
      }
    } else if (station.session.run) {
      experiments.reset(station.id);
    }

    // 2. Clear any circuit board belonging to this station and return plugged parts to stock.
    const circuitSpec = station.session.definition.workspace?.circuit;
    let boardId: string | null = this.wired.get(station.id)?.board ?? null;
    if (boardId === null && circuitSpec) {
      // Fitted, or lifted off by hand with its parts still plugged in.
      const board = circuitSpec.board;
      boardId =
        (this.entityOfPiece(station, board) ?? this.stationPiece(station, board)?.entity)?.id ??
        null;
    }
    if (boardId === null && circuits?.board(station.id)) boardId = station.id;
    if (boardId && circuits?.clearBoard) {
      this.syncing = true;
      let removed: readonly string[];
      try {
        removed = circuits.clearBoard(boardId, (id) => Boolean(stock?.slotOf(id)));
      } finally {
        this.syncing = false;
      }
      for (const partId of removed) {
        if (entityStates.get(partId, CHARGE_KEY) !== undefined) {
          entityStates.set(partId, CHARGE_KEY, 0);
        }
        if (entityStates.get(partId, STAGED_KEY) === true) {
          entityStates.set(partId, STAGED_KEY, false);
        }
        if (stock?.slotOf(partId) && !stock.isStored(partId)) stock.restore(partId);
      }
    }

    // 3. Unfit and return every bound piece serving this station (or loose belonging to it).
    const stationPieces = [...this.pieces.values()].filter((p) => p.station === station);
    for (const p of stationPieces) {
      const entity = p.entity;
      if (hands.heldEntity === entity) hands.place();
      if (this.fittedOf(entity.id) !== null) {
        this.unfit(p);
        driver.stopDriving(entity.id);
      }
      if (entityStates.get(entity.id, STAGED_KEY) === true) {
        entityStates.set(entity.id, STAGED_KEY, false);
      }
      if (entityStates.get(entity.id, 'slide') !== undefined)
        entityStates.set(entity.id, 'slide', 0);
      if (entityStates.get(entity.id, 'turn') !== undefined) entityStates.set(entity.id, 'turn', 0);
      if (entityStates.get(entity.id, CHARGE_KEY) !== undefined) {
        entityStates.set(entity.id, CHARGE_KEY, 0);
      }
      if (this.serving(p)) this.rebind(p, p.home);
      if (stock?.slotOf(entity.id)) {
        if (!stock.isStored(entity.id)) stock.restore(entity.id);
      } else {
        this.restorePose(entity);
      }
    }

    // 4. Return any remaining stocked or dynamic placements owned by this station (e.g. launcher balls,
    //    or pieces lying loose whose `this.pieces` binding was absent) without stealing pieces
    //    currently fitted on another station.
    const placementId = station.id.slice(station.entity.roomId.length + 1);
    const room = world.room(station.entity.roomId);
    if (room) {
      // For a launcher, stocked projectile balls sit on its shelf (e.g. PM2) without `params.station`.
      let launcherCabinet: string | null = null;
      const accepts = station.kind === 'launcher' ? this.accepts(station) : null;
      if (accepts !== null) {
        for (const placement of room.placements) {
          if (placement.params.station !== placementId) continue;
          const shelf = placement.params[SHELF_PARAM];
          const parsed = typeof shelf === 'string' ? parseShelf(shelf) : null;
          if (parsed) {
            launcherCabinet = parsed.cabinet;
            break;
          }
        }
      }
      for (const placement of room.placements) {
        const owns = placement.params.station === placementId;
        const launcherBall =
          !owns &&
          accepts !== null &&
          launcherCabinet !== null &&
          typeof placement.params[SHELF_PARAM] === 'string' &&
          parseShelf(placement.params[SHELF_PARAM])?.cabinet === launcherCabinet &&
          this.deps.itemOf?.(placement.item)?.tags.includes(accepts) === true;
        if (!owns && !launcherBall) continue;
        const eid = `${room.id}/${placement.id}`;
        if (eid === station.id) continue;
        const tracked = this.pieces.get(eid);
        if (tracked && tracked.station !== station && this.fittedOf(eid) !== null) continue;
        if (hands.heldEntity?.id === eid) hands.place();
        if (entityStates.get(eid, STAGED_KEY) === true) entityStates.set(eid, STAGED_KEY, false);
        if (stock?.slotOf(eid)) {
          if (!stock.isStored(eid)) stock.restore(eid);
        } else if (!this.bound.has(eid)) {
          const entity = world.entity(eid);
          if (entity && entity.item.physical.body === 'dynamic') this.restorePose(entity);
        }
      }
    }

    // 5. Restock physical containers if this station uses them.
    if (this.physical(station)) this.restock(station);

    // 6. Put the base back at work on its home bench in its home pose.
    if (hands.heldEntity === station.entity) hands.place();
    if (station.entity.item.physical.body === 'dynamic') this.restorePose(station.entity);
    Reflect.deleteProperty(state.world.objects, station.id);
    this.stagingCache.delete(station.id);
    if (station.kind === 'launcher') this.aim(station);
    if (station.entity.item.portable) this.markAtWork(station.entity);
    this.relocateRoom(station.entity.roomId);

    // 7. Clear setup/staged/parameter/milestone state (keeping session.history).
    this.handPlaced.delete(station.id);
    this.swings.delete(station.id);
    this.drawing.delete(station.id);
    for (const step of stepsOf(station)) {
      entityStates.set(station.id, setupKey(step.id), false);
    }
    for (const p of station.session.definition.parameters) {
      if (station.session.parameters[p.id] !== p.default) {
        experiments.set(station.id, p.id, p.default);
      }
      entityStates.set(station.id, `param.${p.id}`, station.session.parameters[p.id] ?? p.default);
    }
    this.progress.delete(station.id);
    entityStates.set(station.id, RESTARTED, true); // all to do again, though done before
    for (const m of guideMilestonesOf(station.session.definition)) {
      if (entityStates.get(station.id, `milestone.${m}`) === true) {
        entityStates.set(station.id, `milestone.${m}`, false);
      }
    }
    if (circuitSpec) {
      this.wired.delete(station.id);
      this.syncCircuit(station);
    }
    this.syncSetupReady(station);
    this.changed(station);
    return true;
  }

  /** Puts an entity back at its placement pose, falling back to its room placement when `homes` has none. */
  private restorePose(entity: WorldEntity): void {
    const { homes, driver, world, state } = this.deps;
    let found = homes?.home(entity.id, this.home, this.homeTurn) ?? false;
    if (!found) {
      const placementId = entity.id.slice(entity.roomId.length + 1);
      const placement = world.room(entity.roomId)?.placements.find((p) => p.id === placementId);
      if (placement) {
        this.home[0] = placement.position[0];
        this.home[1] = placement.position[1] + entity.item.visual.size[1] / 2;
        this.home[2] = placement.position[2];
        const q = quatFromYaw(placement.rotationY);
        for (let i = 0; i < 4; i++) this.homeTurn[i] = q[i] ?? 0;
        found = true;
      }
    }
    if (!found) return;
    const driven = driver.drive(entity.id);
    const { position, rotation } = entity.pose;
    for (let i = 0; i < 3; i++) position[i] = this.home[i] ?? 0;
    for (let i = 0; i < 4; i++) rotation[i] = this.homeTurn[i] ?? 0;
    if (driven) driver.stopDriving(entity.id);
    Reflect.deleteProperty(state.world.objects, entity.id);
  }

  /** Empties the workspace bench: the run (if any) is discarded, setup back to its first step. */
  private clearSetup(station: Station): void {
    if (station.session.run) this.discardRun(station);
    for (const step of stepsOf(station)) {
      this.deps.entityStates.set(station.id, setupKey(step.id), false);
    }
    if (this.physical(station)) this.restock(station);
    this.syncSetupReady(station);
  }

  /**
   * A physical lab's bench cleared: its containers filled again as placed (their AFFORDANCE fill),
   * open, unmixed, off their seats, and back where they were placed (through the pose driver).
   */
  private restock(station: Station): void {
    const { hands, entityStates, state } = this.deps;
    this.vessels.delete(station.id);
    this.approvedFrom = null;
    const held = hands.heldEntity && this.bound.get(hands.heldEntity.id);
    if (held && held.station === station) hands.place();
    for (const b of this.bound.values()) {
      if (b.station !== station) continue;
      this.unclamp(b);
      state.world.containers[b.entity.id] = this.initial(b);
      entityStates.set(b.entity.id, 'seat', '');
      this.wrote(b);
      this.returnHome(b.entity);
    }
    for (const entity of this.deps.world.allEntities()) {
      if (this.stationFor(entity) === station && this.sliding(entity)) {
        this.deps.entityStates.set(entity.id, 'clampRaised', false);
      }
    }
  }

  /** Puts a carried container back at its placement, at rest (the pose driver: no teleport in physics). */
  private returnHome(entity: WorldEntity): void {
    const { homes, driver } = this.deps;
    if (!homes?.home(entity.id, this.home, this.homeTurn) || !driver.drive(entity.id)) return;
    const { position, rotation } = entity.pose;
    for (let i = 0; i < 3; i++) position[i] = this.home[i] ?? 0;
    for (let i = 0; i < 4; i++) rotation[i] = this.homeTurn[i] ?? 0;
    driver.stopDriving(entity.id);
  }

  /** Ready when nothing is left to load (only launchers load) and the setup gate is open. */
  private syncSetupReady(station: Station): void {
    const loaded = station.kind !== 'launcher' || this.loadedBall(station) !== null;
    this.deps.experiments.setReady(station.id, loaded && this.pendingSetup(station) === null);
  }

  private pendingSetup(station: Station): SetupStep | null {
    return pendingBeforeRun(applying(station), (id) => this.setupDone(station, id));
  }

  private setupDone(station: Station, step: string): boolean {
    // An adjustment is done while it is within its tolerance (D5): read from the piece, live.
    // A wired piece while the circuit has it where its step says (Phase N): read live too.
    for (const s of stepsOf(station)) {
      if (s.id !== step) continue;
      if (s.by === 'adjust') return this.adjustedNow(station, s);
      if (s.by !== undefined && WIRING.includes(s.by)) return this.wiredNow(station, s);
    }
    return this.deps.entityStates.get(station.id, setupKey(step)) === true;
  }

  /**
   * Puts a ball into the launcher: out of physics, at the launch point (where the launcher stands
   * now, unless a run's path is still drawn from where it stood), the session ready.
   */
  private mount(station: LauncherStation, ball: WorldEntity): void {
    if (!station.session.run) this.aim(station);
    this.deps.driver.drive(ball.id);
    station.projectile = ball;
    station.driven = true;
    this.placeAt(station, ball, 0, this.launchHeight(station, this.radiusOf(ball)));
    this.deps.entityStates.set(station.id, 'loaded', ball.id);
    this.deps.experiments.setReady(station.id, true);
  }

  // ---- physical lab: containers (`docs/physical-lab-architecture.md` §2.4–2.10) --------------

  container(entityId: string): Readonly<ContainerState> | null {
    return this.deps.state.world.containers[entityId] ?? null;
  }

  /** A number that grows on every write to a container's state (views redraw when it moves). */
  containerVersion(entityId: string): number {
    return this.versions.get(entityId) ?? 0;
  }

  pourRefusal(sourceId: string, receiverId: string): string | null {
    const reason = this.pourBlock(sourceId, receiverId);
    [this.approvedFrom, this.approvedTo] = reason ? [null, null] : [sourceId, receiverId];
    return reason;
  }

  /** Why `sourceId` may not pour into `receiverId` now, or null: the rule alone, nothing kept. */
  pourBlock(sourceId: string, receiverId: string): string | null {
    const src = this.bound.get(sourceId);
    const dst = this.bound.get(receiverId);
    return src && dst ? this.transferBlock(src, dst, 'pour') : this.notThisStep();
  }

  transfer(sourceId: string, receiverId: string, wantUl: number): number {
    const src = this.bound.get(sourceId);
    const dst = this.bound.get(receiverId);
    if (!src || !dst) return 0;
    // The pair was found allowed; a pour itself changes only the volumes (and starts its run).
    const known =
      this.approvedFrom === sourceId &&
      this.approvedTo === receiverId &&
      !(this.isDrive(src, dst) && src.station.session.state !== 'running');
    if (!known && this.pourRefusal(sourceId, receiverId)) return 0;
    if (this.container(sourceId)?.closed || this.container(receiverId)?.closed) return 0;
    return this.commit(src, dst, wantUl);
  }

  invert(entityId: string): string | null {
    const b = this.bound.get(entityId);
    const state = this.deps.state.world.containers[entityId];
    if (!b || !state?.closed) return null;
    const station = b.station;
    const step = this.stepFor(station, b, b.piece, 'invert');
    const done = step ? this.setupDone(station, step.id) : true;
    const block = done || !step ? null : this.setupBlock(station, step.id);
    if (block) return block;
    state.mixed = true;
    this.wrote(b);
    if (step && !done) this.setup(station, step.id);
    this.changed(station);
    return null;
  }

  /**
   * The set-down rule (InteractionSystem asks it once per press, before the body moves): onto a
   * seat that is a piece of the held container's station, the step that puts it there must be the
   * next (its parameter set from the container's material and locked); a free spot is always fine.
   */
  private setDown(held: WorldEntity, surfaceId: string | null, seat: string | null): string | null {
    this.approvedFrom = null;
    const block = this.setDownBlock(held, surfaceId, seat);
    if (block) return block;
    const b = this.bound.get(held.id);
    const onto = this.seatPiece(held, surfaceId, seat);
    const step = b && onto !== null ? this.stepFor(b.station, b, onto, 'set-down') : undefined;
    if (b && step) {
      this.applyMaterial(b);
      if (!this.setupDone(b.station, step.id)) this.setup(b.station, step.id);
    }
    if (b) {
      this.deps.entityStates.set(held.id, 'seat', onto === null ? '' : `${surfaceId}/${onto}`);
    }
    this.deps.events.publish('ObjectSetDown', { entityId: held.id, surfaceId, seat });
    return null;
  }

  /**
   * Why `held` may not be set down on `seat` of `surfaceId` now, or null: onto a seat that is a
   * piece of the held container's station, the step that puts it there must be the next and its
   * material allowed; a free spot is always fine. The rule alone: nothing is committed or kept.
   */
  setDownBlock(held: WorldEntity, surfaceId: string | null, seat: string | null): string | null {
    const b = this.bound.get(held.id);
    const onto = this.seatPiece(held, surfaceId, seat);
    if (!b || onto === null) return null;
    const step = this.stepFor(b.station, b, onto, 'set-down');
    if (!step) return this.notThisStep();
    const done = this.setupDone(b.station, step.id);
    return (done ? null : this.setupBlock(b.station, step.id)) ?? this.materialBlock(b);
  }

  /** The piece a seat is, when it is one of the held container's station's pieces; else null. */
  private seatPiece(
    held: WorldEntity,
    surfaceId: string | null,
    seat: string | null,
  ): string | null {
    const station = this.bound.get(held.id)?.station;
    const surface = surfaceId === null ? undefined : this.deps.world.entity(surfaceId);
    if (!station || !surface || seat === null || this.stationFor(surface) !== station) return null;
    return this.pieceOf(station, seat) ? seat : null;
  }

  /**
   * Why a container control is refused, or null: fill or deliver the held pipette, drops from the
   * held dropper bottle, a stopper, the held vessel into a clamp of `entity` (or out of one), a
   * burette's tap and its reading.
   */
  private containerBlock(entity: WorldEntity, action: ContainerAction): string | null {
    const heldEntity = this.deps.hands.heldEntity;
    const held = heldEntity ? this.bound.get(heldEntity.id) : undefined;
    if (action === 'clamp') return held ? this.clampBlock(entity, held) : this.notThisStep();
    if (action === 'raise-clamp') return this.raiseBlock(entity);
    if (action === 'lower-clamp') return this.lowerBlock(entity);
    const target = this.bound.get(entity.id) ?? this.vesselIn(entity);
    if (!target) return this.notThisStep();
    switch (action) {
      case 'stopper':
      case 'unstopper':
        return null;
      case 'unclamp':
        return this.clampOf(target.entity.id) === null ? this.notThisStep() : this.runFrom(target);
      case 'open-tap':
        return this.tapBlock(target);
      case 'close-tap':
        return this.taps.has(target.entity.id) ? null : this.notThisStep();
      case 'record':
        return this.recordBlock(target);
      case 'drops':
        return held?.container.drops
          ? this.transferBlock(held, target, 'pour')
          : this.notThisStep();
      case 'fill':
        return held ? this.transferBlock(target, held, 'fill') : this.notThisStep();
      case 'deliver':
        return held ? this.transferBlock(held, target, 'deliver') : this.notThisStep();
    }
  }

  /** A container control the guard allowed: committed here (fill, deliver, stopper). */
  private request({ entityId, action }: GameEvents['ContainerRequested']): void {
    const entity = this.deps.world.entity(entityId);
    const reason = entity ? this.containerBlock(entity, action) : this.notThisStep();
    if (reason !== null) {
      this.deps.events.publish('ActionBlocked', { entityId, actionId: action, reason });
      return;
    }
    this.approvedFrom = null;
    const heldId = this.deps.hands.heldEntity?.id;
    const held = heldId === undefined ? undefined : this.bound.get(heldId);
    if (action === 'clamp') {
      if (held && entity) this.clampIn(entity, held);
      return;
    }
    if (action === 'raise-clamp' || action === 'lower-clamp') {
      if (entity) this.slide(entity, action === 'raise-clamp');
      return;
    }
    const target = this.bound.get(entityId);
    const state = this.deps.state.world.containers[entityId];
    if (!target || !state) return;
    switch (action) {
      case 'stopper':
      case 'unstopper':
        state.closed = action === 'stopper';
        this.wrote(target);
        break;
      case 'unclamp':
        this.unclamp(target);
        if (!this.deps.hands.heldEntity) this.deps.hands.grab(target.entity);
        break;
      case 'open-tap':
        this.openTap(target);
        break;
      case 'close-tap':
        this.taps.delete(entityId);
        this.deps.entityStates.set(entityId, 'tapOpen', false);
        break;
      case 'record':
        this.taps.delete(entityId);
        this.deps.entityStates.set(entityId, 'tapOpen', false);
        target.station.session.finish();
        break;
      case 'drops': {
        const drops = held?.container.drops;
        if (held && drops) this.commit(held, target, drops.count * toUl(drops.volumeMl));
        break;
      }
      default:
        if (held) {
          const [src, dst] = action === 'fill' ? [target, held] : [held, target];
          const from = this.deps.state.world.containers[src.entity.id];
          const want = action === 'fill' ? this.limitUl(dst) : totalUl(from?.contents ?? {});
          this.commit(src, dst, want);
        }
    }
    this.changed(target.station);
  }

  /**
   * Why `src` may not go into `dst` now, or null. `pour` (a held source tipped over a mouth), `fill`
   * (a pipette drawn from `src`) or `deliver` (a pipette emptied into `dst`). Volumes and stoppers
   * first, then the run this is (`drive`), else the step it is — whose own refusal is the reason —
   * and the materials' settings, and a seat the receiver must stand on.
   */
  private transferBlock(src: Bound, dst: Bound, kind: 'pour' | 'fill' | 'deliver'): string | null {
    const { texts } = this.deps;
    const station = src.station;
    const s = this.deps.state.world.containers[src.entity.id];
    const d = this.deps.state.world.containers[dst.entity.id];
    if (dst.station !== station || !s || !d || src === dst) return this.notThisStep();
    if (s.closed || d.closed) {
      return texts.ui('station.openFirst', 'Take the stopper or cap off first.');
    }
    if (kind === 'fill' && totalUl(d.contents) > 0) {
      return texts.ui('station.emptyFirst', 'Empty the pipette first.');
    }
    const room = this.limitUl(dst) - totalUl(d.contents);
    if (room <= 0 || (kind === 'deliver' && totalUl(s.contents) > room)) return this.full(dst);
    if (kind === 'fill' && totalUl(s.contents) < this.limitUl(dst)) {
      return texts.ui('station.notEnough', 'There is not enough left in it.');
    }
    if (this.isDrive(src, dst)) return this.driveBlock(src, dst, d);
    const step = this.stepFor(station, src, dst.piece, 'transfer');
    if (!step) return this.notThisStep();
    // A pour goes on into a step it has done (the same pour); a pipette does a step once.
    const goesOn = kind === 'pour' && this.setupDone(station, step.id);
    return (
      (goesOn ? null : this.setupBlock(station, step.id)) ??
      this.materialBlock(src) ??
      this.materialBlock(dst) ??
      this.seatBlock(dst)
    );
  }

  /** Why the pour that is the station's driven run may not go now, or null. */
  private driveBlock(src: Bound, dst: Bound, d: Readonly<ContainerState>): string | null {
    const station = src.station;
    if (station.session.state === 'running') {
      return this.vessels.get(station.id) === dst.entity.id
        ? null
        : this.deps.texts.ui('station.running', 'The run is in progress.');
    }
    const state = this.deps.state.world.containers[src.entity.id];
    // What it already holds of the source's liquid went in without a run that could be read
    // (a run is never saved, nor kept by RESET): only a clear starts it again.
    for (const material in state?.contents) {
      if ((d.contents[material] ?? 0) > 0) {
        return this.deps.texts.ui(
          'station.clearToRestart',
          'What is in it was not added in a run: clear the bench to start again.',
        );
      }
    }
    return (
      this.runBlock(station) ??
      this.materialBlock(src) ??
      this.materialBlock(dst) ??
      this.seatBlock(dst)
    );
  }

  /**
   * One transfer, committed in one call: a driven run started by its first drop, the materials'
   * parameters set, the µL moved, the step marked, the run fed. Returns the µL moved.
   */
  private commit(src: Bound, dst: Bound, wantUl: number): number {
    const station = src.station;
    const s = this.deps.state.world.containers[src.entity.id];
    const d = this.deps.state.world.containers[dst.entity.id];
    if (!s || !d) return 0;
    const drive = this.isDrive(src, dst);
    if (drive && station.session.state !== 'running') {
      this.added.set(station.id, 0);
      const problem = this.deps.experiments.start(
        station.id,
        this.apparatus(station),
        this.limits(station),
      );
      if (problem) {
        this.deps.log.warn(`${station.id}: the run did not start: ${problem}`);
        return 0;
      }
      this.vessels.set(station.id, dst.entity.id);
    }
    this.applyMaterial(src);
    this.applyMaterial(dst);
    const moved = transfer(s.contents, d.contents, wantUl, this.limitUl(dst));
    if (moved > 0) {
      d.mixed = false;
      this.wrote(src);
      this.wrote(dst);
    }
    if (drive) {
      const added = (this.added.get(station.id) ?? 0) + moved;
      this.added.set(station.id, added);
      const feed = station.session.definition.workspace?.drive?.feed;
      station.session.feed((feed === 'added' ? added : totalUl(d.contents)) / UL_PER_ML);
    } else {
      const step = this.stepFor(station, src, dst.piece, 'transfer');
      if (moved > 0 && step && !this.setupDone(station, step.id)) this.setup(station, step.id);
    }
    return moved;
  }

  /** The step putting `place` onto piece `onto` by `action` that applies now, if any (allocation-free). */
  private stepFor(
    station: Station,
    place: Bound,
    onto: string,
    action: PhysicalAction,
  ): SetupStep | undefined {
    const parameters = station.session.parameters;
    for (const step of stepsOf(station)) {
      if (step.onto !== onto || (step.place !== place.piece && step.place !== place.material)) {
        continue;
      }
      if (stepApplies(step, parameters) && this.actionOf(station, step) === action) return step;
    }
    return undefined;
  }

  /** What does a step: its `by`, else a transfer onto a container's piece, a set-down onto any other. */
  private actionOf(station: Station, step: SetupStep): PhysicalAction {
    if (step.by) return step.by;
    for (const b of this.bound.values()) {
      if (b.station === station && b.piece === step.onto) return 'transfer';
    }
    return 'set-down';
  }

  private isDrive(src: Bound, dst: Bound): boolean {
    const drive = src.station.session.definition.workspace?.drive;
    return (
      drive !== undefined &&
      (drive.place === src.piece || drive.place === src.material) &&
      drive.onto === dst.piece
    );
  }

  /** Why a container's material may not set its parameter now (a run, a locked step), or null. */
  private materialBlock(b: Bound): string | null {
    const sets = this.setsOf(b);
    if (!sets || b.station.session.parameters[sets.parameter] === sets.value) return null;
    return this.setBlock(b.station, sets.parameter, sets.value);
  }

  /** A container's material sets its parameter (a glassware choice, a stock), mirrored as a dial. */
  private applyMaterial(b: Bound): void {
    const sets = this.setsOf(b);
    if (sets && b.station.session.parameters[sets.parameter] !== sets.value) {
      this.set(b.station, sets.parameter, sets.value);
    }
  }

  private setsOf(b: Bound) {
    const materials = b.station.session.definition.workspace?.materials ?? [];
    for (const m of materials) if (m.id === b.material) return m.sets;
    return undefined;
  }

  /**
   * A receiver whose set-down step is done must stand on its seat (knocked off or picked up, it
   * is refused with that step's own reason until it is set back).
   */
  private seatBlock(dst: Bound): string | null {
    const station = dst.station;
    const parameters = station.session.parameters;
    for (const step of stepsOf(station)) {
      if (step.place !== dst.piece && step.place !== dst.material) continue;
      if (!stepApplies(step, parameters) || this.actionOf(station, step) !== 'set-down') continue;
      const seat = this.deps.entityStates.get(dst.entity.id, 'seat');
      if (this.setupDone(station, step.id) && (typeof seat !== 'string' || seat === '')) {
        return this.deps.texts.of(step, 'refusal');
      }
    }
    return null;
  }

  /** Seated containers knocked off their seat (at rest elsewhere) are no longer seated. */
  private checkSeats(): void {
    const { entityStates, world, bodies } = this.deps;
    if (!bodies) return;
    for (const b of this.bound.values()) {
      const seat = entityStates.get(b.entity.id, 'seat');
      if (typeof seat !== 'string' || seat === '') continue;
      // shortcut: once a second, a snapshot and a split per seated container; fine for a bench.
      if (!bodies.body(b.entity.id)?.sleeping) continue;
      const cut = seat.lastIndexOf('/');
      const surface = world.entity(seat.slice(0, cut));
      const spot = surface?.item.seats?.find((s) => s.id === seat.slice(cut + 1));
      if (surface && spot) {
        pointOf(surface.pose.position, surface.pose.rotation, spot.center, this.seatAt);
        const [x, , z] = b.entity.pose.position;
        if ((x - this.seatAt[0]) ** 2 + (z - this.seatAt[2]) ** 2 <= spot.radius ** 2) continue;
      }
      entityStates.set(b.entity.id, 'seat', '');
      this.approvedFrom = null; // an approved pour re-checks its seats on its next drop
      this.changed(b.station);
    }
  }

  private physical(station: Station): boolean {
    return station.session.definition.presentation === 'physical-lab';
  }

  private pieceOf(station: Station, id: string): boolean {
    return station.session.definition.workspace?.pieces.some((p) => p.id === id) ?? false;
  }

  /** µL a container takes: a pipette's measure, a flask's mark, else its brim. */
  private limitUl(b: Bound): number {
    const { measured, fillLimitMl, capacityMl } = b.container;
    return toUl(measured?.volumeMl ?? fillLimitMl ?? capacityMl);
  }

  private full(b: Bound): string {
    return b.container.measured || b.container.fillLimitMl !== undefined
      ? this.deps.texts.ui('station.fullToMark', 'It is full to the mark.')
      : this.deps.texts.ui('station.full', 'It is full.');
  }

  private notThisStep(): string {
    return this.deps.texts.ui('station.notThisStep', 'That is not part of this experiment.');
  }

  private byHand(): string {
    return this.deps.texts.ui('station.byHand', 'Do this with the apparatus itself.');
  }

  /** A container's state was written: its version moves on, its stopper and fill are mirrored. */
  private wrote(b: Bound): void {
    const id = b.entity.id;
    const state = this.deps.state.world.containers[id];
    this.versions.set(id, (this.versions.get(id) ?? 0) + 1);
    if (!state) return;
    if (b.container.closable) this.deps.entityStates.set(id, 'closed', state.closed);
    if (b.container.measured) {
      this.deps.entityStates.set(id, 'filled', totalUl(state.contents) > 0);
    }
  }

  // ---- physical lab: clamps and burette taps ------------------------------------------------

  /** The clamp holding `entityId` now (entity state `clamp`: "<holder id>/<clamp id>"), or null. */
  private clampOf(entityId: string): { holder: WorldEntity; clamp: string } | null {
    const at = this.deps.entityStates.get(entityId, 'clamp');
    if (typeof at !== 'string' || at === '') return null;
    const cut = at.lastIndexOf('/');
    const holder = this.deps.world.entity(at.slice(0, cut));
    return holder ? { holder, clamp: at.slice(cut + 1) } : null;
  }

  /** The vessel `holder` holds in a clamp (its entity state `holding`), or undefined. */
  private vesselIn(holder: WorldEntity): Bound | undefined {
    const id = this.deps.entityStates.get(holder.id, 'holding');
    return typeof id === 'string' && id !== '' ? this.bound.get(id) : undefined;
  }

  /** The clamp of `holder` that takes `b` (one of its tags), or undefined. */
  private clampFor(holder: WorldEntity, b: Bound) {
    const tags = b.entity.item.tags;
    return holder.item.clamps?.find((c) => c.accepts.some((t) => tags.includes(t)));
  }

  /**
   * Why the held `b` may not go into a clamp of `holder` now, or null: a clamp of its station
   * that is one of its pieces and takes it, empty, and the step that puts it there the next.
   */
  private clampBlock(holder: WorldEntity, b: Bound): string | null {
    const station = b.station;
    const clamp = this.clampFor(holder, b);
    if (this.stationFor(holder) !== station || !clamp || !this.pieceOf(station, clamp.id)) {
      return this.notThisStep();
    }
    const at = `${holder.id}/${clamp.id}`;
    for (const other of this.bound.values()) {
      if (other !== b && this.deps.entityStates.get(other.entity.id, 'clamp') === at) {
        return this.deps.texts.ui('station.clampTaken', 'The clamp already holds one.');
      }
    }
    const step = this.stepFor(station, b, clamp.id, 'clamp');
    if (!step) return this.notThisStep();
    const done = this.setupDone(station, step.id);
    return (done ? null : this.setupBlock(station, step.id)) ?? this.materialBlock(b);
  }

  /** The held `b` into the clamp of `holder` (the guard allowed it): out of the hand, held there. */
  private clampIn(holder: WorldEntity, b: Bound): void {
    const clamp = this.clampFor(holder, b);
    if (!clamp || this.clampBlock(holder, b) !== null || !this.deps.hands.place()) return;
    if (!this.hold(b.entity, holder, clamp.id)) return;
    this.deps.entityStates.set(b.entity.id, 'clamp', `${holder.id}/${clamp.id}`);
    this.applyMaterial(b);
    const step = this.stepFor(b.station, b, clamp.id, 'clamp');
    if (step && !this.setupDone(b.station, step.id)) this.setup(b.station, step.id);
    this.changed(b.station);
  }

  /**
   * Holds `entity` in clamp `clampId` of `holder`: out of the physics simulation (the pose
   * driver), upright as the holder stands, its centre on the clamp's. False if it cannot.
   */
  private hold(entity: WorldEntity, holder: WorldEntity, clampId: string): boolean {
    const clamp = holder.item.clamps?.find((c) => c.id === clampId);
    if (!clamp) return false;
    const driven = this.deps.entityStates.get(holder.id, 'holding') === entity.id;
    if (!driven && !this.deps.driver.drive(entity.id)) return false;
    const { position, rotation } = entity.pose;
    const centre = clamp.lowered && !this.raised(holder) ? clamp.lowered : clamp.center;
    pointOf(holder.pose.position, holder.pose.rotation, centre, this.seatAt);
    for (let i = 0; i < 3; i++) position[i] = this.seatAt[i] ?? 0;
    for (let i = 0; i < 4; i++) rotation[i] = holder.pose.rotation[i] ?? 0;
    this.deps.entityStates.set(holder.id, 'holding', entity.id);
    return true;
  }

  /** Whether `holder`'s clamp is raised to its working height (entity state `clampRaised`). */
  private raised(holder: WorldEntity): boolean {
    return this.deps.entityStates.get(holder.id, 'clampRaised') === true;
  }

  /** The clamp of `holder` that slides on its rod, or undefined. */
  private sliding(holder: WorldEntity) {
    return holder.item.clamps?.find((c) => c.lowered !== undefined);
  }

  /**
   * Why `holder`'s clamp may not be raised now, or null: lowered, no run in progress, and with a
   * vessel in it, the step that raises it the next (the burette filled first, below the eye).
   */
  private raiseBlock(holder: WorldEntity): string | null {
    const station = this.stationFor(holder);
    const clamp = this.sliding(holder);
    if (!station || !clamp || this.raised(holder)) return this.notThisStep();
    if (station.session.state === 'running') {
      return this.deps.texts.ui('station.running', 'The run is in progress.');
    }
    const b = this.vesselIn(holder);
    const step = b ? this.stepFor(station, b, clamp.id, 'raise') : undefined;
    return step && !this.setupDone(station, step.id) ? this.setupBlock(station, step.id) : null;
  }

  /** Why `holder`'s clamp may not be lowered now, or null: raised, no run, nothing under it. */
  private lowerBlock(holder: WorldEntity): string | null {
    const station = this.stationFor(holder);
    if (!station || !this.sliding(holder) || !this.raised(holder)) return this.notThisStep();
    if (station.session.state === 'running') {
      return this.deps.texts.ui('station.running', 'The run is in progress.');
    }
    for (const b of this.bound.values()) {
      const seat = this.deps.entityStates.get(b.entity.id, 'seat');
      if (typeof seat === 'string' && seat.startsWith(`${holder.id}/`)) {
        return this.deps.texts.ui('station.clearUnderClamp', 'Take the flask off the tile first.');
      }
    }
    return null;
  }

  /**
   * The clamp slid up (or down) its rod, the vessel in it with it; raised with a vessel, its step
   * is done, lowered again it is to do again (nothing stood under it: `lowerBlock`).
   */
  private slide(holder: WorldEntity, up: boolean): void {
    const station = this.stationFor(holder);
    const clamp = this.sliding(holder);
    if (!station || !clamp || (up ? this.raiseBlock(holder) : this.lowerBlock(holder)) !== null) {
      return;
    }
    this.deps.entityStates.set(holder.id, 'clampRaised', up);
    const b = this.vesselIn(holder);
    if (b) this.hold(b.entity, holder, clamp.id);
    const step = b ? this.stepFor(station, b, clamp.id, 'raise') : undefined;
    if (step && up && !this.setupDone(station, step.id)) this.setup(station, step.id);
    if (step && !up) {
      this.deps.entityStates.set(station.id, `setup.${step.id}`, false);
      this.syncSetupReady(station);
    }
    this.changed(station);
  }

  /** Out of its clamp, back to physics where it is (its tap closed); nothing if it was not in one. */
  private unclamp(b: Bound): void {
    const at = this.clampOf(b.entity.id);
    if (at === null) return;
    this.deps.entityStates.set(at.holder.id, 'holding', '');
    this.taps.delete(b.entity.id);
    this.deps.entityStates.set(b.entity.id, 'tapOpen', false);
    this.deps.entityStates.set(b.entity.id, 'clamp', '');
    this.deps.driver.stopDriving(b.entity.id);
  }

  /** Why `b` may not be moved now: its run is in progress (refused with the run's reason), or null. */
  private runFrom(b: Bound): string | null {
    const station = b.station;
    return station.session.state === 'running' && this.isDriveSource(b)
      ? this.deps.texts.ui('station.waitForRun', 'Wait until the run has finished.')
      : null;
  }

  /** Whether `b` is its station's drive source (the burette whose tap is the run). */
  private isDriveSource(b: Bound): boolean {
    const drive = b.station.session.definition.workspace?.drive;
    return drive !== undefined && (drive.place === b.piece || drive.place === b.material);
  }

  /**
   * Where `b`'s tap runs: its station's drive receiver standing on its seat (under the tip by the
   * stand's own layout), else any of them (for its refusal), else null.
   */
  private tapReceiver(b: Bound): Bound | null {
    const onto = b.station.session.definition.workspace?.drive?.onto;
    let any: Bound | null = null;
    for (const other of this.bound.values()) {
      if (other.station !== b.station || other.piece !== onto) continue;
      const seat = this.deps.entityStates.get(other.entity.id, 'seat');
      if (typeof seat === 'string' && seat !== '') return other;
      any ??= other;
    }
    return any;
  }

  /** Why `b`'s tap may not be opened now, or null: clamped, not empty, and its run may go. */
  private tapBlock(b: Bound): string | null {
    const { texts } = this.deps;
    if (!b.container.tap || !this.isDriveSource(b)) return this.notThisStep();
    if (this.clampOf(b.entity.id) === null) {
      return texts.ui('station.clampFirst', 'Clamp it on the stand first.');
    }
    if (this.taps.has(b.entity.id)) return null;
    const dst = this.tapReceiver(b);
    if (!dst) return this.notThisStep();
    if (b.station.session.state === 'running' && this.vessels.get(b.station.id) !== dst.entity.id) {
      return texts.ui('station.running', 'The run is in progress.');
    }
    // The step the bench waits for first (fill the burette…), then an empty burette.
    const block = this.transferBlock(b, dst, 'pour');
    if (block) return block;
    if (totalUl(this.deps.state.world.containers[b.entity.id]?.contents ?? {}) <= 0) {
      return texts.ui('station.empty', 'It is empty.');
    }
    return this.rateOf(b.station) > 0 ? null : this.notThisStep();
  }

  /** The tap's rate (mL/s): the model input the definition's `drive.rate` names, 0 without one. */
  private rateOf(station: Station): number {
    const rate = station.session.definition.workspace?.drive?.rate;
    if (rate === undefined) return 0;
    const inputs = station.session.run?.inputs ?? station.session.inputs(this.apparatus(station));
    const value = inputs[rate];
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** The vessels in a clamp now (entity ids, a reused list): a pour looks for their mouths. */
  clamped(): readonly string[] {
    const out = this.clampedIds;
    out.length = 0;
    for (const id of this.bound.keys()) if (this.clampOf(id) !== null) out.push(id);
    return out;
  }

  /** Whether the burette `entityId`'s tap is open (views draw its key). */
  tapOpen(entityId: string): boolean {
    return this.taps.has(entityId);
  }

  /** The open tap now, from which burette into which vessel (reused object), or null. */
  tapping(): { readonly from: string; readonly to: string } | null {
    for (const id of this.taps.keys()) {
      const b = this.bound.get(id);
      const dst = b ? this.tapReceiver(b) : null;
      if (dst) {
        this.tapPair.from = id;
        this.tapPair.to = dst.entity.id;
        return this.tapPair;
      }
    }
    return null;
  }

  /** Why the reading may not be recorded (the player ending the run) now, or null. */
  private recordBlock(b: Bound): string | null {
    const { texts } = this.deps;
    if (!b.container.tap || !this.isDriveSource(b)) return this.notThisStep();
    if (b.station.session.state !== 'running' || !this.vessels.has(b.station.id)) {
      return texts.ui('station.nothingToRecord', 'Open the tap first: nothing has run yet.');
    }
    return this.taps.has(b.entity.id)
      ? texts.ui('station.closeTapFirst', 'Close the tap first.')
      : null;
  }

  private openTap(b: Bound): void {
    if (this.taps.has(b.entity.id)) return;
    this.taps.set(b.entity.id, { rate: this.rateOf(b.station), owed: 0 });
    this.deps.entityStates.set(b.entity.id, 'tapOpen', true);
  }

  /**
   * One tick of an open tap: rate·dt of liquid, in whole µL (the rest owed to the next tick), from
   * the burette into the vessel under it, committed as a pour is — the first µL starts the driven
   * run, each one feeds it. Refused (STOP, RESET, the vessel taken away) or empty, it closes.
   */
  private flow(id: string, tap: Tap, dt: number): void {
    const b = this.bound.get(id);
    const dst = b ? this.tapReceiver(b) : null;
    if (!b || !dst || this.clampOf(id) === null || this.transferBlock(b, dst, 'pour') !== null) {
      this.taps.delete(id);
      this.deps.entityStates.set(id, 'tapOpen', false);
      return;
    }
    tap.owed += tap.rate * dt * UL_PER_ML;
    const want = Math.floor(tap.owed);
    if (want <= 0) return;
    tap.owed -= want;
    const moved = this.commit(b, dst, want);
    if (moved < want) tap.owed = 0; // empty: nothing more runs out of it
    if (moved > 0) this.changed(b.station);
  }

  // ---- Phase N2 engine: assembly by hand (`docs/phase-n2-design.md` §2.1) --------------------

  /**
   * Binds a piece of a `physical-lab` station that is not a container (its placement's `piece`,
   * maybe `material`, checked against the station's workspace).
   */
  private bindPiece(entity: WorldEntity): void {
    if (entity.item.container || this.stations.has(entity.id)) return;
    const { piece, material } = entity.params;
    if (typeof piece !== 'string') return;
    const station = this.stationFor(entity);
    const workspace = station?.session.definition.workspace;
    if (!station) {
      this.readopt(entity);
      return;
    }
    if (!workspace || !this.physical(station)) return;
    if (!workspace.pieces.some((p) => p.id === piece)) {
      const id = station.session.definition.id;
      this.deps.log.warn(`Piece "${entity.id}" names no piece of "${id}": not part of its station`);
      return;
    }
    const m = typeof material === 'string' ? material : null;
    const home: Binding = { station, piece, material: m };
    const p: Piece = { entity, station, piece, material: m, home, choices: new Map() };
    this.pieces.set(entity.id, p);
    this.fittedStale = true;
    this.serveSaved(p);
    // A screw on the piece itself (a meter's zero): turned by hand wherever it is, from its start.
    const screw = entity.item.screw;
    if (screw) {
      const { entityStates } = this.deps;
      if (typeof entityStates.get(entity.id, 'turn') !== 'number') {
        entityStates.set(entity.id, 'turn', screw.start);
      }
      entityStates.set(entity.id, 'turnable', true);
    }
  }

  /**
   * A station's pieces back where they were fitted (a save, an earlier visit): holders before what
   * they hold. A piece whose holder is gone comes off; its step is to do again.
   */
  private refit(station: Station): void {
    const left: Piece[] = [];
    for (const p of this.pieces.values()) {
      if (p.station === station && this.deps.entityStates.get(p.entity.id, 'mount')) left.push(p);
    }
    const passes = left.length; // one holder a pass at worst: a chain as long as the pieces
    for (let pass = 0; left.length > 0 && pass <= passes; pass++) {
      for (let i = left.length - 1; i >= 0; i--) {
        const p = left[i];
        if (!p) continue;
        const at = this.fittedOf(p.entity.id);
        const holder = at ? this.pieces.get(at.holder.id) : undefined;
        if (at && holder && left.includes(holder)) continue; // its holder first
        left.splice(i, 1);
        if (!at || !this.holdPiece(p, at)) this.loosen(p);
        else this.deps.entityStates.set(p.entity.id, STAGED_KEY, true);
      }
    }
    for (const p of left) this.loosen(p);
    // Masses that add up are what is fitted now (a piece that did not come back is no more).
    this.resum(station, true);
    this.restRelease(station, true);
    // Its circuit as it was left (the circuit system restored the board): no switch is worked.
    if (station.session.definition.workspace?.circuit) this.syncCircuit(station);
    this.deriveSetup(station);
    this.syncSetupReady(station);
    this.changed(station);
  }

  /**
   * A station's setup steps as its apparatus has them now (a save, an earlier visit), never a
   * saved flag over what is there: a step that fits a piece is done while a piece it fits is
   * fitted; a slide or a turn (the hand's act leaves its piece at a setting either way) stays done
   * only while its piece is assembled; an adjustment and a wired step are read live anyway. A
   * container's step (a pour, a set-down) keeps its flag; an after-run step went with its run.
   * The checklist then ticks every step done: the objective moves past an assembly that is there.
   */
  private deriveSetup(station: Station): void {
    const { entityStates } = this.deps;
    const steps = stepsOf(station);
    // Fittings first: whether a slide's piece is assembled reads the steps its fitting waits for.
    for (const step of steps) {
      if (step.phase === 'after-run' || step.by === undefined || !MOUNTING.includes(step.by)) {
        continue;
      }
      entityStates.set(station.id, setupKey(step.id), this.fittedBy(station, step));
    }
    for (const step of steps) {
      if (step.phase === 'after-run' || (step.by !== 'slide' && step.by !== 'turn')) continue;
      const key = setupKey(step.id);
      const kept = entityStates.get(station.id, key) === true;
      entityStates.set(station.id, key, kept && this.assembled(station, step.place));
    }
    let done = this.progress.get(station.id);
    for (const step of applying(station)) {
      if (!this.setupDone(station, step.id)) continue;
      if (!done) this.progress.set(station.id, (done = new Set()));
      done.add(`setup:${step.id}`);
    }
  }

  /** Where `entityId` is fitted now (entity state `mount`: "<holder id>/<mount id>"), or null. */
  private fittedOf(entityId: string): Fitted | null {
    const at = this.deps.entityStates.get(entityId, 'mount');
    if (typeof at !== 'string' || at === '') return null;
    const cut = at.lastIndexOf('/');
    const holder = this.deps.world.entity(at.slice(0, cut));
    const id = at.slice(cut + 1);
    const mount = holder?.item.mounts?.find((m) => m.id === id);
    return holder && mount ? { holder, mount } : null;
  }

  /** Holds a fitted piece on its mount: out of physics, posed there (or on the swing). */
  private holdPiece(p: Piece, at: Fitted): boolean {
    if (!this.deps.driver.drive(p.entity.id)) return false;
    this.fittedStale = true;
    const { entityStates } = this.deps;
    entityStates.set(p.entity.id, 'drawn', at.mount.drawn === true);
    // The release piece (a bob, a glider): caught while it runs, steadied after.
    entityStates.set(
      p.entity.id,
      'release',
      p.station.session.definition.workspace?.release?.place === p.piece,
    );
    // Fitted, it turns by hand: on a turning mount, a screw of its own (a sensor's tare, a spring
    // balance's zero: Phase N3) or the setting it owns (its prompt asks).
    entityStates.set(
      p.entity.id,
      'turnable',
      at.mount.turn !== undefined ||
        p.entity.item.screw !== undefined ||
        this.turnedParameter(p) !== undefined,
    );
    // Held where its run starts (Phase N3): letting go of it is RUN.
    entityStates.set(p.entity.id, 'releasable', this.isHeldRelease(p));
    if (
      (p.station.kind === 'pendulum' && (this.onSwing(p, at) || at.mount.follows)) ||
      (p.station.kind === 'spring' && at.mount.follows !== undefined) ||
      (p.station.kind === 'drop' && at.mount.follows === 'drop') ||
      this.isLineRelease(p) ||
      this.isDrawnRelease(p) ||
      // Phase N3: on a hinged part (a raised ramp), or on what moves (a block's plates).
      at.mount.hinge !== undefined ||
      this.movesWith(at.holder) ||
      // Drawn by its rig off its mount: posed again as the station's settings move it.
      this.drawnBy(p)
    ) {
      this.swinging.set(p.entity.id, at);
    }
    this.posePiece(p, at);
    return true;
  }

  /**
   * Whether what a piece is fitted on moves, so the piece is posed every frame with it (Phase N3):
   * a piece that is itself posed every frame (masses on a hanger, plates on a block, a cube under a
   * lowered sensor; holders are fitted before what they hold) or a station's apparatus carried
   * anywhere (the launcher's tape and camera, D2).
   */
  private movesWith(holder: WorldEntity): boolean {
    return (
      this.swinging.has(holder.id) ||
      (this.stations.has(holder.id) && holder.item.physical.body === 'dynamic')
    );
  }

  /**
   * Whether a fitted piece hangs on a pendulum's swing, drawn there by the apparatus: one hung from
   * another piece on a drawn mount (the string from the chuck, the bob from the string). A drawn
   * mount of the frame itself (the protractor under the beam) is drawn where the mount is, and the
   * piece stays there: posed on the swing, it was aimed at just above the bob, never where seen.
   */
  private onSwing(p: Piece, at: Fitted): boolean {
    return (
      p.station.kind === 'pendulum' && at.mount.drawn === true && at.holder.id !== p.station.id
    );
  }

  /** The rig's pose of piece `p` on its station's apparatus (BENCH_PIECE_POSES), if it has one. */
  private drawnBy(p: Piece): boolean {
    const model = p.station.entity.item.bench?.model;
    const pose = model === undefined ? undefined : BENCH_PIECE_POSES[model];
    if (!pose) return false;
    this.drawnStation = p.station;
    const drawn = pose(
      p.piece,
      this.drawnParameter,
      p.station.entity.item.visual.size,
      this.drawnPose,
    );
    this.drawnStation = null;
    return drawn;
  }

  /** Poses `p` where its apparatus' rig draws it (in place); false when its mount holds it. */
  private poseDrawn(p: Piece): boolean {
    if (!this.drawnBy(p)) return false;
    const { position, rotation } = p.station.entity.pose;
    const d = this.drawnPose;
    this.drawnAt[0] = d.x;
    this.drawnAt[1] = d.y;
    this.drawnAt[2] = d.z;
    rotate(rotation, this.drawnAt, this.drawnAt);
    for (let i = 0; i < 3; i++) {
      p.entity.pose.position[i] = (position[i] ?? 0) + (this.drawnAt[i] ?? 0);
    }
    turned(rotation, FRONT_AXIS, d.turnZ, p.entity.pose.rotation);
    return true;
  }

  /** A fitted piece's pose from its holder, mount, slide and turn (written in place). */
  private posePiece(p: Piece, at: Fitted): void {
    const { entityStates } = this.deps;
    if (p.station.kind === 'pendulum' && this.onSwing(p, at)) {
      this.poseSwing(p, p.station);
      return;
    }
    if (p.station.kind === 'spring' && at.mount.follows !== undefined) {
      this.poseOnSpring(p, p.station, at.mount.follows === 'spring');
      return;
    }
    const slide = this.isLineRelease(p)
      ? this.releaseAt(p, at) // a glider: where the run, or the hand, has it
      : this.isDrawnRelease(p)
        ? this.drawnTo(p.station) // a cart: at the height it is drawn to
        : entityStates.get(p.entity.id, 'slide');
    const turn = entityStates.get(p.entity.id, 'turn');
    const { position, rotation } = at.holder.pose;
    mountedPose(
      position,
      rotation,
      at.mount,
      typeof slide === 'number' ? slide : 0,
      typeof turn === 'number' ? turn : 0,
      p.entity.pose.position,
      p.entity.pose.rotation,
      this.hingeOf(p.station, at.mount),
    );
    // Phase N8d: on a mount it stands on, its centre is half its own height up from the mount.
    if (at.mount.stands) {
      this.standLift[1] = p.entity.item.visual.size[1] / 2;
      rotate(rotation, this.standLift, this.standOffset);
      for (let i = 0; i < 3; i++) {
        p.entity.pose.position[i] = (p.entity.pose.position[i] ?? 0) + (this.standOffset[i] ?? 0);
      }
    }
    // Phase N8a: fitted turned (a quarter or half turn off its heading), it sits so.
    const quarter = entityStates.get(p.entity.id, FIT_TURN_KEY);
    if (typeof quarter === 'number' && quarter !== 0) {
      turned(p.entity.pose.rotation, UP, (quarter * Math.PI) / 2, p.entity.pose.rotation);
    }
    // A light gate on its telescopic stand, whatever the length: its beam (`beamAt`) through the bob
    // just above the bob's lowest point, so the bob cuts it (Phase N8c; its U-shaped aim leaves
    // the bob in its gap aimed at); an item with no beam, its top at the bob's lowest point.
    if (at.mount.follows === 'swing' && p.station.kind === 'pendulum') {
      const { pivot, bobRadius, session } = p.station;
      const { beamAt, visual } = p.entity.item;
      const lowest = pivot[1] - swingLength(session) - bobRadius;
      p.entity.pose.position[1] =
        beamAt === undefined ? lowest - visual.size[1] / 2 : lowest + BEAM_CUT_M - beamAt;
    }
    // Drawn by its apparatus' rig off its mount (the force board's balances along their strings,
    // owner's decision 2026-12-05): posed there, so it is aimed at where it is seen.
    if (this.poseDrawn(p)) return;
    // A ball on a tower (Phase N3): over its landing point, its lowest point at the run's height.
    const tower = p.station.kind === 'drop' ? p.station.entity : null;
    const landing = tower?.item.dropTower?.landing;
    if (at.mount.follows === 'drop' && tower && landing) {
      const { position: base, rotation: turn } = tower.pose;
      rotate(turn, landing, this.dropAt);
      const position = p.entity.pose.position;
      const floor = base[1] - tower.item.visual.size[1] / 2 + this.dropAt[1];
      position[0] = base[0] + this.dropAt[0];
      position[1] = floor + dropHeight(p.station.session) + p.entity.item.visual.size[1] / 2;
      position[2] = base[2] + this.dropAt[2];
    }
    this.syncPieceCollider(p, at);
  }

  /**
   * Gives a stationary mounted piece a solid collider on its root apparatus body so fitted parts
   * stay physically solid; moving/animated parts (swinging bob, gliders, carts, lever bar,
   * rotating coil, etc.) and `incline-ramp` are left without attached colliders.
   */
  private syncPieceCollider(p: Piece, at: Fitted): void {
    if (!this.deps.driver.syncMountCollider || p.entity.item.physical.body === 'none') return;
    if (
      this.onSwing(p, at) ||
      at.mount.follows === 'spring' ||
      at.mount.follows === 'spring-end' ||
      at.mount.follows === 'drop' ||
      this.isLineRelease(p) ||
      this.isDrawnRelease(p)
    ) {
      return;
    }
    let cur: Fitted | null = at;
    let root = at.holder;
    for (let depth = 0; cur && depth < 8; depth++) {
      if (isMovingMount(cur.holder.item.id, cur.mount.id)) return;
      root = cur.holder;
      cur = this.fittedOf(root.id);
    }
    if (root.item.id === 'incline-ramp') return;
    // Only an apparatus modelled solid part by part (its own `colliders`) carries its fitted pieces
    // as colliders; a work position (a circuit baseboard's place on a bench) keeps their own bodies.
    if (!root.item.colliders) return;
    this.deps.driver.syncMountCollider(p.entity.id, root.id);
  }

  /**
   * A piece the swing draws (on a `drawn` mount of a pendulum station): the release piece at the
   * bob's centre, any other (the string) just above it along the rod, both turned with the rod —
   * where the apparatus draws them from the model, so aiming at them aims at what is seen.
   */
  private poseSwing(p: Piece, station: PendulumStation): void {
    const angle = this.bobAngleOf(station);
    const length = swingLength(station.session);
    const isBob = station.session.definition.workspace?.release?.place === p.piece;
    const half = p.entity.item.visual.size[1] / 2;
    const out = isBob ? length : Math.max(0, length - station.bobRadius - half);
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    const { pivot, swingX } = station;
    const position = p.entity.pose.position;
    position[0] = pivot[0] + out * s * swingX[0];
    position[1] = pivot[1] - out * c;
    position[2] = pivot[2] + out * s * swingX[2];
    // Positive angles swing towards the frame's +x: a turn about its own +z.
    turned(station.entity.pose.rotation, Z_AXIS, angle, p.entity.pose.rotation);
  }

  /**
   * A piece on a spring stand where the stand draws the spring (Phase N3): the spring itself
   * centred between the hook and its lower end, or what hangs from that end (the hanger) its top
   * there — the spring as long as the run, or the hand, has it now. Turned as the stand is.
   */
  private poseOnSpring(p: Piece, station: SpringStation, isSpring: boolean): void {
    const run = station.session.run;
    const length =
      station.naturalLength + (run ? run.value('extension') : this.springHeld(station));
    const half = p.entity.item.visual.size[1] / 2;
    const drop = isSpring ? length / 2 : length + half;
    const local = this.springAt;
    local[0] = station.hook[0];
    local[1] = station.hook[1] - drop;
    local[2] = station.hook[2];
    const { position, rotation } = station.entity.pose;
    rotate(rotation, local, p.entity.pose.position);
    for (let i = 0; i < 3; i++) {
      p.entity.pose.position[i] = (p.entity.pose.position[i] ?? 0) + (position[i] ?? 0);
    }
    for (let i = 0; i < 4; i++) p.entity.pose.rotation[i] = rotation[i] ?? 0;
  }

  /**
   * The extension (m) a spring stand assembled by hand shows before a run (no allocation): nothing
   * hung, none; hung, at rest — at y₀ only while the hand draws the hanger down.
   */
  private springHeld(station: SpringStation): number {
    if (!station.hangerOn) return 0;
    return this.drawing.has(station.id) ? station.start : station.rest;
  }

  /**
   * A spring stand assembled by hand, after a change: what hangs, the ruler's slide, and the
   * theory's rest and held extensions for the settings now (a model call: on change only).
   */
  private refreshSpring(station: SpringStation): void {
    if (!this.assembledByHand(station)) return;
    station.springOn = this.springHung(station, 'spring');
    station.hangerOn = this.springHung(station, 'spring-end');
    station.ruleAt = this.springRule(station);
    station.ruleQuarter = this.springRuleQuarter(station);
    const theory = station.session.predict(this.apparatus(station));
    station.rest = theory?.extension ?? 0;
    station.start = theory?.start ?? station.rest;
  }

  /**
   * A spring's hanger the hand does not hold hangs at rest (Phase N3): its start y₀ (the release's
   * parameter) back to 0, a setting of the model's, so what RUN would say and what is drawn are what
   * hangs; the hand draws it down again to let it go. `quiet`: no milestone (a refit on load).
   */
  private restRelease(station: Station, quiet = false): void {
    if (station.kind !== 'spring' || !this.assembledByHand(station)) return;
    const session = station.session;
    const id = session.definition.workspace?.release?.parameter;
    if (id === undefined || session.state === 'running' || session.parameters[id] === 0) return;
    if (session.settingFor(id, 0) !== 0) return;
    if (!quiet) this.set(station, id, 0);
    else if (this.deps.experiments.set(station.id, id, 0) === null) {
      this.deps.entityStates.set(station.id, `param.${id}`, 0);
    }
  }

  /** Whether a piece of a spring station is fitted on a mount that `follows` `what`. */
  private springHung(station: SpringStation, what: 'spring' | 'spring-end'): boolean {
    for (const p of this.pieces.values()) {
      if (p.station !== station) continue;
      const at = this.fittedOf(p.entity.id);
      if (at?.mount.follows === what) return true;
    }
    return false;
  }

  /** The ruler's slide on a spring stand's rule mount (m), or null while none is fitted there. */
  private springRule(station: SpringStation): number | null {
    const mount = station.entity.item.mounts?.find((m) => m.id === station.rule);
    const p = mount ? this.occupant(station.entity, mount) : null;
    if (!p) return null;
    const slide = this.deps.entityStates.get(p.entity.id, 'slide');
    return typeof slide === 'number' ? slide : 0;
  }

  /** Phase N8d: the quarter turns the rule on a spring stand sits at (0 right, none fitted). */
  private springRuleQuarter(station: SpringStation): number {
    const mount = station.entity.item.mounts?.find((m) => m.id === station.rule);
    const p = mount ? this.occupant(station.entity, mount) : null;
    const quarter = p ? this.deps.entityStates.get(p.entity.id, FIT_TURN_KEY) : undefined;
    return typeof quarter === 'number' ? quarter : 0;
  }

  /** Takes a piece off its mount (state only: the caller puts it back into physics). */
  private unfit(p: Piece): void {
    const { entityStates } = this.deps;
    entityStates.set(p.entity.id, 'mount', '');
    entityStates.set(p.entity.id, FIT_KEY, '');
    entityStates.set(p.entity.id, FIT_TURN_KEY, 0);
    entityStates.set(p.entity.id, FINISH_KEY, 0);
    entityStates.set(p.entity.id, FINISH_WRONG_KEY, 0);
    this.fittedStale = true;
    entityStates.set(p.entity.id, 'drawn', false);
    entityStates.set(p.entity.id, 'release', false);
    entityStates.set(p.entity.id, 'turnable', p.entity.item.screw !== undefined);
    entityStates.set(p.entity.id, 'releasable', false);
    this.slideCache.delete(p.entity.id);
    this.swinging.delete(p.entity.id);
    this.deps.driver.detachMountCollider?.(p.entity.id);
    const step = this.mountingStep(p);
    // Several pieces may do one step (riders on a hanger): it is undone with the last of them.
    if (step && !this.fittedBy(p.station, step)) {
      entityStates.set(p.station.id, setupKey(step.id), false);
    }
    if (p.station.session.definition.workspace?.release?.place === p.piece) {
      this.drawing.delete(p.station.id);
    }
  }

  /** The step that fits `p` on a mount (`attach`, `hang`) and applies now, if any. */
  private mountingStep(p: Pick<Piece, 'station' | 'piece' | 'material'>): SetupStep | undefined {
    const parameters = p.station.session.parameters;
    for (const step of stepsOf(p.station)) {
      if (step.place !== p.piece && step.place !== p.material) continue;
      if (step.by !== undefined && MOUNTING.includes(step.by) && stepApplies(step, parameters)) {
        return step;
      }
    }
    return undefined;
  }

  /** The step of `by` for `p` that applies now (a slide, an adjustment, a turn), if any. */
  private handStep(p: Piece, by: 'slide' | 'adjust' | 'turn'): SetupStep | undefined {
    const parameters = p.station.session.parameters;
    for (const step of stepsOf(p.station)) {
      if (step.place === p.piece && step.by === by && stepApplies(step, parameters)) return step;
    }
    return undefined;
  }

  /**
   * Whether piece `piece` of `station` is assembled: fitted (the apparatus' own piece always is)
   * and connected — every step its fitting waits for is done (Q1: a timer reads nothing without its
   * light gates) — or wired where its step says (an ammeter in the loop, a voltmeter across the load).
   */
  private assembled(station: Station, piece: string): boolean {
    return this.assembledId(station, piece) !== null;
  }

  /** The entity id of piece `piece` of `station` assembled now (fitted and connected, or wired), or null. */
  private assembledId(station: Station, piece: string): string | null {
    const fitted = this.entityOfPiece(station, piece);
    if (fitted === null) return this.wiredId(station, piece);
    return this.connected(station, piece) ? fitted.id : null;
  }

  /** Whether every step the fitting of `piece` waits for is done (none: it is). */
  private connected(station: Station, piece: string): boolean {
    if (station.entity.params.piece === piece) return true;
    const steps = applying(station);
    const step = steps.find(
      (s) => s.place === piece && s.by !== undefined && MOUNTING.includes(s.by),
    );
    if (!step) return true;
    const needed = new Set(step.after);
    for (let i = steps.indexOf(step) - 1; i >= 0; i--) {
      const s = steps[i];
      if (s && needed.has(s.id)) for (const id of s.after) needed.add(id);
    }
    return steps.every((s) => !needed.has(s.id) || this.setupDone(station, s.id));
  }

  /** Whether any piece of `station` is fitted now by `step` (several riders by one). */
  private fittedBy(station: Station, step: SetupStep): boolean {
    for (const p of this.pieces.values()) {
      if (p.station === station && this.mountingStep(p) === step && this.fittedOf(p.entity.id)) {
        return true;
      }
    }
    return false;
  }

  /** The masses (kg) fitted now by the steps that sum `parameter` (Phase N: riders, glider masses). */
  private summed(station: Station, parameter: string): number {
    let sum = 0;
    for (const p of this.pieces.values()) {
      if (p.station !== station || !this.fittedOf(p.entity.id)) continue;
      if (this.mountingStep(p)?.sums?.parameter === parameter) {
        sum += p.entity.item.physical.massKg;
      }
    }
    return sum;
  }

  /**
   * Each parameter masses add up to set to their sum, where the model takes it (none at all on a
   * glider's mass leaves it as it was: RUN waits for the glider anyway). `quiet`: no milestone (a
   * refit on load, not a hand).
   */
  private resum(station: Station, quiet = false): void {
    const { experiments, entityStates } = this.deps;
    const session = station.session;
    // Another load on a spring after a run steadies it (RESET): the run's end drew the old load's rest.
    if (!quiet && station.kind === 'spring' && session.run) {
      this.reset(station);
      this.restRelease(station);
    }
    for (const step of stepsOf(station)) {
      const parameter = step.sums?.parameter;
      if (parameter === undefined) continue;
      const setting = session.settingFor(parameter, this.summed(station, parameter));
      if (setting === null || setting === session.parameters[parameter]) continue;
      if (!quiet) this.set(station, parameter, setting);
      else if (experiments.set(station.id, parameter, setting) === null) {
        entityStates.set(station.id, `param.${parameter}`, setting);
      }
    }
  }

  /** Why fitting `p` by `step` is refused for the sum it makes (no setting of the model), or null. */
  private sumBlock(station: Station, step: SetupStep, p: Piece): string | null {
    const parameter = step.sums?.parameter;
    if (parameter === undefined) return null;
    const total = this.summed(station, parameter) + p.entity.item.physical.massKg;
    const setting = station.session.settingFor(parameter, total);
    const range = station.session.parameter(parameter);
    // In any order (Phase N3): a sum on the way that is no setting is hung; RUN waits for one.
    if (
      setting === null &&
      step.sums?.anyOrder === true &&
      range &&
      total <= range.max + 1e-9 &&
      station.session.state !== 'running'
    ) {
      return null;
    }
    return this.setBlock(station, parameter, setting ?? Math.round(total * 1e9) / 1e9);
  }

  /** The entity that is `piece` of `station` and fitted now (or its apparatus), or null. */
  private entityOfPiece(station: Station, piece: string): WorldEntity | null {
    if (station.entity.params.piece === piece) return station.entity;
    for (const p of this.pieces.values()) {
      if (p.station === station && p.piece === piece && this.fittedOf(p.entity.id)) {
        return p.entity;
      }
    }
    return null;
  }

  /** The piece fitted on `mount` of `holder` now, or null. */
  private occupant(holder: WorldEntity, mount: Mount): Piece | null {
    for (const p of this.pieces.values()) {
      if (mountedOn(this.deps.entityStates.get(p.entity.id, 'mount'), holder.id, mount.id)) {
        return p;
      }
    }
    return null;
  }

  /** A piece fitted on `p` (it holds it), or null. */
  private heldOn(p: Piece): Piece | null {
    const prefix = `${p.entity.id}/`;
    for (const other of this.pieces.values()) {
      const at = this.deps.entityStates.get(other.entity.id, 'mount');
      if (typeof at === 'string' && at.startsWith(prefix)) return other;
    }
    return null;
  }

  /**
   * Where the held `p` goes when it is fitted aimed at `target` (any part of a station): what it is
   * there, the step that fits it, the entity that is the step's `onto` and the mount there; or why
   * not. Interchangeable (Phase N3), every piece of that station it could be is tried
   * (`bindingsAt`: the same kind and item), one already fitted by another skipped: aimed at a piece
   * that takes it (the right-hand hanger), it goes there; else at its own station it is its own
   * piece, where its step says (refused with that step's reason), unless another holds that piece
   * already; else the first that takes it.
   */
  private attachPlan(p: Piece, target: WorldEntity): Plan | string {
    // Being fitted by the hands (two-handed): as aimed when pressed, unless taken or running since.
    const kept = this.keptFit;
    if (kept && kept.piece === p.entity.id && kept.target === target.id) {
      const { binding, at } = kept.plan;
      if (binding.station.session.state === 'running') {
        return this.deps.texts.ui('station.running', 'The run is in progress.');
      }
      const occupant = this.occupant(at.holder, at.mount);
      return occupant && occupant !== p
        ? this.deps.texts.ui('station.mountTaken', 'Something is already fitted there.')
        : kept.plan;
    }
    const station = this.stationFor(target);
    if (!station || !this.physical(station)) return this.notThisStep();
    const onPiece = this.pieces.has(target.id);
    let own: Plan | string | null = null;
    let first: Plan | null = null;
    let refusal: string | null = null;
    let taken = false;
    for (const binding of this.bindingsAt(p, station)) {
      if (this.takenBy(binding, p)) {
        taken = true;
        continue;
      }
      const plan = this.planAs(p, binding);
      if (typeof plan !== 'string' && onPiece && plan.at.holder === target) return plan;
      if (binding === p.home) own = plan;
      else if (typeof plan === 'string') refusal ??= plan;
      else first ??= plan;
    }
    return (
      own ??
      first ??
      refusal ??
      (taken
        ? this.deps.texts.ui('station.mountTaken', 'Something is already fitted there.')
        : this.notThisStep())
    );
  }

  /**
   * What `p` could be at `station` (Phase N3), in the order tried: at its own station its own piece
   * first; then each workspace piece of the station of the same kind as its own whose placements
   * there are of its item (none placed: any item of that kind), with their material. Worked out
   * once per piece and station.
   */
  private bindingsAt(p: Piece, station: Station): readonly Binding[] {
    const known = p.choices.get(station);
    if (known) return known;
    const out: Binding[] = [];
    const { home } = p;
    if (station === home.station) out.push(home);
    const kind = home.station.session.definition.workspace?.pieces.find(
      (w) => w.id === home.piece,
    )?.kind;
    const item = p.entity.item.id;
    for (const w of station.session.definition.workspace?.pieces ?? []) {
      if (kind === undefined || w.kind !== kind) continue;
      let placed = false;
      let material: string | null | undefined;
      for (const q of this.placed.values()) {
        if (q.station !== station || q.piece !== w.id) continue;
        placed = true;
        if (q.item === item && material === undefined) material = q.material;
      }
      if (placed && material === undefined) continue; // that piece is another item there
      const m =
        material ?? (station === home.station && w.id === home.piece ? home.material : null);
      if (out.some((b) => b.piece === w.id && b.material === m)) continue;
      out.push({ station, piece: w.id, material: m });
    }
    p.choices.set(station, out);
    return out;
  }

  /**
   * Whether `binding` is another's already: the apparatus's own piece, or a piece no step sums (not
   * a rider) fitted as it by another piece.
   */
  private takenBy(binding: Binding, p: Piece): boolean {
    const fitted = this.entityOfPiece(binding.station, binding.piece);
    if (fitted === null || fitted === p.entity) return false;
    return fitted === binding.station.entity || this.mountingStep(binding)?.sums === undefined;
  }

  /** Where the held `p` goes fitted as `binding`: its step, its `onto` and the mount; or why not. */
  private planAs(p: Piece, binding: Binding): Plan | string {
    const { texts } = this.deps;
    const station = binding.station;
    if (station.session.state === 'running') {
      return texts.ui('station.running', 'The run is in progress.');
    }
    const step = this.mountingStep(binding);
    if (!step) return this.notThisStep();
    const block = this.setupDone(station, step.id) ? null : this.setupBlock(station, step.id);
    if (block) return block;
    const holder = this.entityOfPiece(station, step.onto);
    const tags = p.entity.item.tags;
    if (!holder || !mountFor(holder.item, tags, step.mount)) return this.notThisStep();
    // Phase N8a: fitted in detail — the socket aimed at, the heading the hand turned it to.
    const detailed = step.fit ? this.fitAt(p, step, step.fit, holder, station) : null;
    if (typeof detailed === 'string') return detailed;
    // The mount named, else the one it was dropped on in the assembly view if that takes it, else
    // the first free one that takes it (riders: a peg each).
    const named = this.socketAimed;
    const dropped =
      step.mount === undefined && named?.holder === holder.id
        ? holder.item.mounts?.find(
            (m) => m.id === named.mount && m.accepts.some((t) => tags.includes(t)),
          )
        : undefined;
    const mount =
      detailed?.mount ??
      (dropped && !this.occupant(holder, dropped) ? dropped : undefined) ??
      holder.item.mounts?.find(
        (m) =>
          (step.mount === undefined || m.id === step.mount) &&
          m.accepts.some((t) => tags.includes(t)) &&
          !this.occupant(holder, m),
      );
    if (!mount) return texts.ui('station.mountTaken', 'Something is already fitted there.');
    const sets = this.setsFor(station, binding.material);
    const set =
      sets && station.session.parameters[sets.parameter] !== sets.value
        ? this.setBlock(station, sets.parameter, sets.value)
        : null;
    return (
      set ??
      this.alsoBlock(station, binding.material) ??
      this.sumBlock(station, step, p) ??
      (detailed
        ? { binding, step, at: { holder, mount }, fit: detailed.fit }
        : { binding, step, at: { holder, mount } })
    );
  }

  // ---- Phase N8a: the detailed fit (the one fit API, fitting.ts) ------------------------------

  /**
   * Where and how the held `p` goes on `holder` for `step` (its `fit`): the socket aimed at (a free
   * mount of the holder whose box the aim meets first; none: the step's own), judged by
   * `fitVerdict` with the heading the hand holds it at against the holder's — or why not.
   */
  private fitAt(
    p: Piece,
    step: SetupStep,
    fit: FitData,
    holder: WorldEntity,
    station: Station,
  ): { mount: Mount; fit: { mistake: FitMistake | null; quarter: number } } | string {
    const own = step.mount ?? '';
    const socket = this.aimedSocket(holder, station, p) ?? own;
    const mount = holder.item.mounts?.find((m) => m.id === socket);
    if (!mount) return this.notThisStep();
    const occupant = this.occupant(holder, mount);
    if (occupant && occupant !== p) {
      return this.deps.texts.ui('station.mountTaken', 'Something is already fitted there.');
    }
    const relativeYaw = wrapAngle(
      headingOf(p.entity.pose.rotation) - headingOf(holder.pose.rotation),
    );
    const verdict = fitVerdict(fit, { socket, own, relativeYaw });
    if (!verdict.ok) return this.fitRefusal(p, verdict.why, holder, socket, station);
    return { mount, fit: { mistake: verdict.mistake, quarter: verdict.quarter } };
  }

  /** Why the held `p` does not go on `socket` of `holder` (`fitVerdict`'s refusal), as said. */
  private fitRefusal(
    p: Piece,
    why: FitRefusal,
    holder: WorldEntity,
    socket: string,
    station: Station,
  ): string {
    const { texts } = this.deps;
    const name = texts.of(p.entity.item, 'displayName');
    if (why === 'across') {
      return texts.ui(
        'station.fitAcross',
        'Turned across, the {name} does not go in: turn it a quarter turn (mouse wheel).',
        { name },
      );
    }
    if (why === 'keyed') {
      return texts.ui(
        'station.fitKeyed',
        'The {name} goes in one way only: turn it (mouse wheel).',
        {
          name,
        },
      );
    }
    const other = this.socketPiece(station, holder, socket);
    const label = other ? this.pieceLabel(station, other) : '';
    return label
      ? texts.ui(
          'station.fitWrongSocket',
          'The {name} does not go there: that place takes the {other}.',
          { name, other: label },
        )
      : texts.ui('station.fitNoSocket', 'The {name} does not go there.', { name });
  }

  /**
   * The free mount of `holder` (or the one `p` is on) whose socket box the aim meets first, within
   * SOCKET_REACH_M; null when it meets none (or the pointer is on no 3D view).
   */
  private aimedSocket(holder: WorldEntity, station: Station, p: Piece): string | null {
    // Dropped on a socket in the assembly view (owner's feedback 2026-12-04): that socket is the one
    // the hand brings it to, as the aim's would be (`aimSocket`).
    const named = this.socketAimed;
    if (named) {
      if (named.holder !== holder.id) return null;
      const mount = holder.item.mounts?.find((m) => m.id === named.mount);
      const occupant = mount ? this.occupant(holder, mount) : null;
      return mount && (!occupant || occupant === p) ? mount.id : null;
    }
    if (!aimRay(this.deps.state, this.aimEye, this.aimDir)) return null;
    let bestScore = Infinity;
    let found: string | null = null;
    const { position, rotation } = holder.pose;
    for (const mount of holder.item.mounts ?? []) {
      const occupant = this.occupant(holder, mount);
      if (occupant && occupant !== p) continue;
      const size = this.socketSize(station, holder, mount);
      rotate(rotation, this.socketLocalOf(station, holder, mount, this.socketLocal), this.socketAt);
      for (let i = 0; i < 3; i++) {
        this.socketAt[i] = (this.socketAt[i] ?? 0) + (position[i] ?? 0);
        this.socketHalf[i] = (size[i] ?? 0) / 2;
      }
      const d = rayBox(this.aimEye, this.aimDir, this.socketAt, this.socketHalf, rotation);
      if (d === null || d >= SOCKET_REACH_M) continue;
      // Prefer the hit socket whose centre lies closest to the aim ray (breaking ties by hit
      // distance) so an adjacent thicker fallback box (e.g. a wrong hole) never steals a dead-on
      // aim at a thin socket when viewed at an angle.
      const dx = this.socketAt[0] - this.aimEye[0];
      const dy = this.socketAt[1] - this.aimEye[1];
      const dz = this.socketAt[2] - this.aimEye[2];
      const along = dx * this.aimDir[0] + dy * this.aimDir[1] + dz * this.aimDir[2];
      const perp = Math.hypot(
        dx - along * this.aimDir[0],
        dy - along * this.aimDir[1],
        dz - along * this.aimDir[2],
      );
      const score = perp + 0.1 * d;
      if (score < bestScore) {
        bestScore = score;
        found = mount.id;
      }
    }
    return found;
  }

  /** The workspace piece the step putting a piece on `socket` of `holder` fits, or null. */
  private socketPiece(station: Station, holder: WorldEntity, socket: string): string | null {
    for (const step of stepsOf(station)) {
      if (step.by === undefined || !MOUNTING.includes(step.by) || step.mount !== socket) continue;
      if (this.entityOfPiece(station, step.onto) === holder) return step.place;
    }
    return null;
  }

  /** A workspace piece's name (its label), or ''. */
  private pieceLabel(station: Station, piece: string): string {
    const w = station.session.definition.workspace?.pieces.find((q) => q.id === piece);
    return w ? this.deps.texts.of(w, 'label') : '';
  }

  /** The box (m) of the piece `mount` of `holder` is for (its item's size), worked out once. */
  private socketSize(station: Station, holder: WorldEntity, mount: Mount): Readonly<Vec3> {
    const key = `${holder.id}/${mount.id}`;
    const known = this.socketSizes.get(key);
    if (known) return known;
    const size = this.socketItem(station, holder, mount)?.visual.size ?? SOCKET_BOX;
    this.socketSizes.set(key, size);
    return size;
  }

  /** The item of the piece a socket is for (fitted, or placed in its store), if known. */
  private socketItem(
    station: Station,
    holder: WorldEntity,
    mount: Mount,
  ): ItemDefinition | undefined {
    const piece = this.socketPiece(station, holder, mount.id);
    if (piece === null) return undefined;
    const item = this.entityOfPiece(station, piece)?.item;
    if (item) return item;
    for (const q of this.placed.values()) {
      if (q.station === station && q.piece === piece)
        return this.deps.itemOf?.(q.item) ?? undefined;
    }
    return undefined;
  }

  /**
   * A socket's centre in its holder's frame (placements turn about +y only): its slide's start —
   * or, Phase N8c, on a pendulum's frame for a piece that follows the swing (the light gate), where
   * that piece will stand (`posePiece`), not at its mount's foot.
   */
  private socketLocalOf(station: Station, holder: WorldEntity, mount: Mount, out: Vec3): Vec3 {
    socketCentre(mount, out, this.hingeOf(station, mount));
    // N8d: on a mount the piece stands on, its box rises from `at` (an angle block's height).
    if (mount.stands) out[1] += this.socketSize(station, holder, mount)[1] / 2;
    if (mount.follows === 'swing' && station.kind === 'pendulum') {
      const beamAt = this.socketItem(station, holder, mount)?.beamAt;
      const half = this.socketSize(station, holder, mount)[1] / 2;
      const lowest = station.pivot[1] - swingLength(station.session) - station.bobRadius;
      const y = beamAt === undefined ? lowest - half : lowest + BEAM_CUT_M - beamAt;
      out[1] = y - holder.pose.position[1];
    }
    return out;
  }

  /**
   * The sockets of station `stationId` fitted in detail (Phase N8a): each mount a step with `fit`
   * puts a piece on, and each mount such a piece may go on wrongly (`alsoFits`), on the holders
   * there now (a holder not fitted yet has none). Made when asked (on a change, never per frame).
   */
  fitSockets(stationId: string): FitSocket[] {
    const station = this.stations.get(stationId);
    const out: FitSocket[] = [];
    if (!station) return out;
    const seen = new Set<string>();
    for (const step of applying(station)) {
      const fit = step.fit;
      if (!fit || step.mount === undefined) continue;
      const holder = this.entityOfPiece(station, step.onto);
      if (!holder) continue;
      for (const id of [step.mount, ...fit.alsoFits]) {
        const key = `${holder.id}/${id}`;
        const mount = holder.item.mounts?.find((m) => m.id === id);
        if (!mount || seen.has(key)) continue;
        seen.add(key);
        const piece = this.socketPiece(station, holder, id);
        out.push({
          holder,
          mount,
          size: this.socketSize(station, holder, mount),
          at: this.socketLocalOf(station, holder, mount, [0, 0, 0]),
          piece,
          label: piece ? this.pieceLabel(station, piece) : '',
          occupant: this.occupant(holder, mount)?.entity.id ?? null,
          placed: piece === null ? null : this.placedFor(station, piece),
        });
      }
    }
    return out;
  }

  /** A placed piece that is `piece` of `station` (spawned or in its store) and its item, or null. */
  private placedFor(
    station: Station,
    piece: string,
  ): { entityId: string; item: ItemDefinition | null } | null {
    for (const [entityId, q] of this.placed) {
      if (q.station === station && q.piece === piece) {
        const item = this.deps.world.entity(entityId)?.item ?? this.deps.itemOf?.(q.item) ?? null;
        return { entityId, item };
      }
    }
    return null;
  }

  // ---- Owner's feedback 2026-12-04: assembly by drag and drop ---------------------------------

  /**
   * Every socket of station `stationId` a piece is put on by hand now: each mounting step's mount
   * on a holder there now — fitted in detail or not (a step naming no mount: each mount of its holder
   * that takes the piece, a peg each) — and the places a detailed piece may go on wrongly. The
   * assembly view's drop targets and outlines. Made when asked (on a change, never per frame).
   */
  dropSockets(stationId: string): DropSocket[] {
    const station = this.stations.get(stationId);
    const out: DropSocket[] = [];
    if (!station) return out;
    const seen = new Set<string>();
    for (const step of applying(station)) {
      if (step.by === undefined || !MOUNTING.includes(step.by)) continue;
      const holder = this.entityOfPiece(station, step.onto);
      if (!holder) continue;
      const pieceItem = this.placedFor(station, step.place)?.item ?? null;
      const tags = pieceItem?.tags ?? [];
      const ids =
        step.mount !== undefined
          ? [step.mount, ...(step.fit?.alsoFits ?? [])]
          : (holder.item.mounts ?? [])
              .filter((m) => m.accepts.some((t) => tags.includes(t)))
              .map((m) => m.id);
      for (const id of ids) {
        const key = `${holder.id}/${id}`;
        const mount = holder.item.mounts?.find((m) => m.id === id);
        if (!mount || seen.has(key)) continue;
        seen.add(key);
        const named = step.mount !== undefined;
        const piece = named ? this.socketPiece(station, holder, id) : step.place;
        out.push({
          holder,
          mount,
          size: named
            ? this.socketSize(station, holder, mount)
            : (pieceItem?.visual.size ?? SOCKET_BOX),
          at: this.socketLocalOf(station, holder, mount, [0, 0, 0]),
          piece,
          label: piece ? this.pieceLabel(station, piece) : '',
          occupant: this.occupant(holder, mount)?.entity.id ?? null,
          placed: piece === null ? null : this.placedFor(station, piece),
          detailed: step.fit !== undefined,
          step: step.id,
        });
      }
    }
    return out;
  }

  /**
   * The loose pieces by station `stationId`'s apparatus (`nearby.ts`: within `radius` of its box,
   * on its bench or the floor): spawned, not fitted, not in the hands, not an apparatus — any
   * station's, with what each could be here (`LoosePiece.pieces`: none, it is shown dimmed).
   */
  loosePieces(stationId: string, radius = NEAR_M): LoosePiece[] {
    const station = this.stations.get(stationId);
    const out: LoosePiece[] = [];
    if (!station) return out;
    const { position, rotation } = station.entity.pose;
    const size = station.entity.item.visual.size;
    const held = this.deps.hands.heldEntity?.id ?? null;
    for (const p of this.pieces.values()) {
      const id = p.entity.id;
      if (id === held || this.stations.has(id) || this.fittedOf(id)) continue;
      if (this.deps.world.entity(id) !== p.entity) continue; // in its store, or on a board
      if (!isNear(position, rotation, size, p.entity.pose.position, radius)) continue;
      out.push(this.looseAs(p, station));
    }
    return out;
  }

  /** What piece entity `entityId` (in the hands, say) could be at `stationId`, or null: no piece. */
  looseOf(stationId: string, entityId: string): LoosePiece | null {
    const station = this.stations.get(stationId);
    const p = this.pieces.get(entityId);
    return station && p ? this.looseAs(p, station) : null;
  }

  /**
   * Where workspace piece `piece` of `stationId` is now: fitted (assembled, or on its place still
   * waiting for the steps its fitting needs — a timer by the tower without its gate is there, not
   * elsewhere); in the hands; loose by its apparatus (within `radius`; its own placed piece first,
   * else any that could be it); loose elsewhere; or still in a store — with that entity.
   */
  findPiece(stationId: string, piece: string, radius = NEAR_M): PieceWhere {
    const station = this.stations.get(stationId);
    if (!station) return { at: 'stored', entityId: null };
    const assembled =
      this.assembledId(station, piece) ?? this.entityOfPiece(station, piece)?.id ?? null;
    if (assembled !== null) return { at: 'fitted', entityId: assembled };
    const held = this.deps.hands.heldEntity;
    const inHand = held ? this.pieces.get(held.id) : undefined;
    if (inHand && this.couldBe(inHand, station, piece)) {
      return { at: 'hand', entityId: inHand.entity.id };
    }
    const { position, rotation } = station.entity.pose;
    const size = station.entity.item.visual.size;
    let near: Piece | null = null;
    let away: Piece | null = null;
    for (const p of this.pieces.values()) {
      const id = p.entity.id;
      if (p === inHand || this.stations.has(id) || this.fittedOf(id)) continue;
      if (this.deps.world.entity(id) !== p.entity || !this.couldBe(p, station, piece)) continue;
      const own = p.station === station && p.piece === piece;
      if (isNear(position, rotation, size, p.entity.pose.position, radius)) {
        if (!near || own) near = p;
      } else away ??= p;
    }
    if (near) return { at: 'near', entityId: near.entity.id };
    if (away) return { at: 'away', entityId: away.entity.id };
    return { at: 'stored', entityId: null };
  }

  /** Where workspace piece `piece` of `stationId` is kept: its store's name and shelf, or null. */
  whereKept(stationId: string, piece: string): KeptAt | null {
    const station = this.stations.get(stationId);
    if (!station) return null;
    for (const q of this.placed.values()) {
      if (q.station !== station || q.piece !== piece || q.shelf === null) continue;
      return { shelf: q.shelf, store: this.storeName(station, q.shelf) };
    }
    return null;
  }

  /**
   * Whether the held piece `entityId` dropped on socket `mountId` of `holderId` would go on there
   * — right, or WRONG (it physically fits there or that way round, and would run so) — or why not:
   * the fit API's own plan (`attachPlan`, `fitVerdict`), that socket named as the aim would name
   * it. Asked as the pointer comes onto a socket (not per frame); changes nothing.
   */
  fitPreview(entityId: string, holderId: string, mountId: string): FitPreview {
    const p = this.pieces.get(entityId);
    const holder = this.deps.world.entity(holderId);
    if (!p || !holder) return { ok: false, reason: this.notThisStep() };
    this.socketAimed = { holder: holderId, mount: mountId };
    let plan: Plan | string;
    try {
      plan = this.attachPlan(p, holder);
    } finally {
      this.socketAimed = null;
    }
    if (typeof plan === 'string') return { ok: false, reason: plan };
    const elsewhere =
      plan.at.holder.id !== holderId ||
      (plan.at.mount.id !== mountId && plan.step.mount !== undefined);
    if (elsewhere) {
      const station = this.stationFor(holder) ?? p.station;
      return { ok: false, reason: this.fitRefusal(p, 'socket', holder, mountId, station) };
    }
    return { ok: true, wrong: (plan.fit?.mistake ?? null) !== null };
  }

  /**
   * The socket the next fit brings the held piece to (the assembly view's drop: `holderId`'s
   * `mountId`), in place of the one the aim meets; null: the aim's again. Set just around the fit.
   */
  aimSocket(holderId: string | null, mountId: string | null = null): void {
    this.socketAimed =
      holderId !== null && mountId !== null ? { holder: holderId, mount: mountId } : null;
  }

  /**
   * A piece the demonstration will fetch for its own station `stationId` (a copy of a placed one),
   * placed for it as the room's placements are (its sockets, its staging layout, what it could be);
   * forgotten with the station.
   */
  placeDemo(
    stationId: string,
    entityId: string,
    piece: string,
    item: string,
    material: string | null,
    shelf: string | null,
  ): void {
    const station = this.stations.get(stationId);
    if (station) this.placed.set(entityId, { station, piece, item, material, shelf });
  }

  /**
   * The teacher's hand fits `entityId` into socket `mountId` of `holderId` (the demonstration): the
   * same plan and the same fit as the player's, only not out of the player's hands. Why not, or null.
   */
  fitDemo(entityId: string, holderId: string, mountId: string): string | null {
    const p = this.pieces.get(entityId);
    const holder = this.deps.world.entity(holderId);
    if (!p || !holder) return this.notThisStep();
    this.socketAimed = { holder: holderId, mount: mountId };
    try {
      const plan = this.attachPlan(p, holder);
      if (typeof plan === 'string') return plan;
      this.fit(p, holder, () => true);
    } finally {
      this.socketAimed = null;
    }
    return this.fittedOf(entityId) ? null : this.notThisStep();
  }

  /**
   * The teacher's run on a station of their own (the demonstration): the steps that are only a
   * done flag (a slide set by hand) are ticked as the teacher does them; then RUN as the player's
   * is, refused as it is. Why not, or null once it is running.
   */
  startDemo(stationId: string): string | null {
    const station = this.stations.get(stationId);
    if (!station) return this.notThisStep();
    if (this.deps.isPlanned?.(station.session.definition.id)) {
      return this.deps.texts.ui('station.comingSoon', 'This experiment is coming soon.');
    }
    for (const step of stepsOf(station)) {
      if (step.phase !== 'before-run' || step.by !== 'slide' || this.setupDone(station, step.id)) {
        continue;
      }
      this.setup(station, step.id);
    }
    const why = this.runBlock(station);
    if (why) return why;
    this.run(station);
    return station.session.state === 'running'
      ? null
      : (this.runBlock(station) ?? this.notThisStep());
  }

  /**
   * The teacher's hand at setup step `stepId` of a demonstration's station, `phase` (0–1) of the
   * way: a slid adjustment drawn to its standard, a screw turned to its zero, gradually as a hand
   * does it; at the end (phase 1) the step is done by the station's own rules — a slide's setting
   * set where the piece already stands (its fit put it at the setting), a turn's step ticked. A
   * step that is not the hand's (a fit, a wiring: done elsewhere) or does not apply: nothing. Why
   * not, or null.
   */
  workDemo(stationId: string, stepId: string, phase: number): string | null {
    const station = this.stations.get(stationId);
    const step = station ? applying(station).find((s) => s.id === stepId) : undefined;
    if (!station || !step) return null;
    if (station.session.state === 'running') {
      return this.deps.texts.ui('station.running', 'The run is in progress.');
    }
    const { entityStates } = this.deps;
    // A screw on the piece itself (a meter's zero) is turned wherever the piece is: the guide zeroes
    // a meter set down on the bench before it is plugged in.
    const id =
      this.assembledId(station, step.place) ??
      this.entityOfPiece(station, step.place)?.id ??
      this.screwPiece(station, step)?.entity.id;
    const p = id === undefined ? undefined : this.pieces.get(id);
    const at = p ? this.fittedOf(p.entity.id) : null;
    const t = Math.min(1, Math.max(0, phase));
    const along = (key: 'slide' | 'turn', to: number) => {
      if (id === undefined) return;
      const now = entityStates.get(id, key);
      const from = this.demoFrom.get(id) ?? (typeof now === 'number' ? now : 0);
      if (!this.demoFrom.has(id)) this.demoFrom.set(id, from);
      entityStates.set(id, key, t >= 1 ? to : from + (to - from) * t);
      if (p && at) {
        this.posePiece(p, at);
        this.poseHeldOn(p);
      }
    };
    if (step.by === 'adjust' && step.adjust && step.adjust.of !== 'charge') {
      // Within its tolerance is at its standard: the slide or the screw brought to 0.
      along(step.adjust.of, 0);
      if (t >= 1) {
        if (id !== undefined) this.demoFrom.delete(id);
        if (p) this.markAdjusted(p);
        else if (this.adjustedNow(station, step)) this.setup(station, step.id);
      }
    } else if ((step.by === 'slide' || step.by === 'turn') && t >= 1) {
      if (step.by === 'slide' && step.slides) {
        // The fit put the piece at the setting: its slide stands there, the hand keeps it so.
        const setting = station.session.parameters[step.slides.parameter];
        if (id && setting !== undefined) entityStates.set(id, 'slide', setting);
        if (p && at) this.posePiece(p, at);
      }
      const waits = this.setupDone(station, step.id) ? null : this.setupBlock(station, step.id);
      if (waits) return waits;
      if (!this.setupDone(station, step.id)) this.setup(station, step.id);
    }
    if (t >= 1) this.changed(station);
    return null;
  }

  /** The next finishing action of a piece the teacher's hand fitted (a screw, a lead, a clip): done right. */
  finishDemo(entityId: string): string | null {
    const p = this.pieces.get(entityId);
    const fit = p ? this.fitState(entityId) : null;
    if (!p || !fit?.next) return null;
    const why = this.pieceBlock(p.entity, 'finish');
    if (why) return why;
    this.pieceRequest({ entityId, action: 'finish' });
    return null;
  }

  /** Where a ball loaded into the launcher `stationId` sits (its launch point), into `out`; null if none. */
  launchPoint(stationId: string, ball: WorldEntity, out: Vec3): Vec3 | null {
    const station = this.stations.get(stationId);
    if (station?.kind !== 'launcher') return null;
    if (!station.session.run) this.aim(station);
    const r = this.radiusOf(ball);
    return toWorld(station, r, 0, this.launchHeight(station, r), out);
  }

  /**
   * Where the launcher `stationId` takes `ball` from the hands (two-handed loading, into `out`): its
   * seat the launch point (the barrel's pivot, inside the muzzle block), in along the barrel at θ
   * through the muzzle's face (the ball's radius ahead of the seat); the other hand on the fork's
   * cheeks, a barrel's width over the pivot (the top of the frame that carries the barrel, within
   * an arm's reach of a launcher on the floor). False: not a launcher, or nothing could go in now.
   */
  twoHandSocket(stationId: string, ball: WorldEntity, out: TwoHandSocket): boolean {
    const station = this.stations.get(stationId);
    if (station?.kind !== 'launcher' || this.loadedBall(station)) return false;
    if (station.session.state === 'running') return false;
    if (!ball.item.tags.includes(this.accepts(station))) return false;
    if (!this.launchPoint(stationId, ball, out.seat)) return false;
    const theta = (station.session.parameters.angle ?? 0) * DEG;
    const { direction, entity, launch } = station;
    out.axis[0] = direction[0] * Math.cos(theta);
    out.axis[1] = Math.sin(theta);
    out.axis[2] = direction[2] * Math.cos(theta);
    out.depth = this.radiusOf(ball);
    const bore = entity.item.launcher?.barrelDiameter ?? 0;
    out.top[0] = launch[0];
    out.top[1] = launch[1] + bore;
    out.top[2] = launch[2];
    out.halfWidth = FORK_HALF_LENGTH;
    return true;
  }

  /**
   * Where the player's hands fit the held piece `held` aimed at `targetId` (any part of a station,
   * two-handed: into `out`), as its step puts it: the seat its mount's socket, the way in from
   * above for a piece hung or set in place, else from the player's side and above; the other hand on the holder beside the seat, towards its middle; the
   * kind the step's own (`inferAttachKind`: hung, screwed, clipped…). The plan is kept for the fit
   * (`freeFit`), so it goes where it was aimed when pressed. False: no fit allowed there now.
   */
  fitSocket(targetId: string, held: WorldEntity, out: TwoHandSocket): boolean {
    const target = this.deps.world.entity(targetId);
    const p = target ? this.heldPiece(held, target) : undefined;
    if (!target || !p) return false;
    const plan = this.attachPlan(p, target);
    if (typeof plan === 'string') return false;
    this.keptFit = { piece: held.id, target: targetId, plan };
    const { holder, mount } = plan.at;
    const seat = this.socketLocalOf(plan.binding.station, holder, mount, out.seat);
    rotate(holder.pose.rotation, seat, seat);
    for (let i = 0; i < 3; i++) seat[i] = (seat[i] ?? 0) + (holder.pose.position[i] ?? 0);
    const kind = inferAttachKind(plan.step);
    out.kind = kind;
    out.depth = 0;
    // From above (hung on its hook, set in its place); else a little from the player's side.
    const { position } = this.deps.state.player;
    const to = this.fitToward;
    to[0] = position[0] - seat[0];
    to[2] = position[2] - seat[2];
    const across = Math.hypot(to[0], to[2]);
    const side = kind === 'hang' || kind === 'place' || across < 1e-6 ? 0 : FIT_SIDE / across;
    out.axis[0] = to[0] * side;
    out.axis[1] = 1;
    out.axis[2] = to[2] * side;
    const n = Math.hypot(out.axis[0], out.axis[1], out.axis[2]);
    for (let i = 0; i < 3; i++) out.axis[i] = (out.axis[i] ?? 0) / n;
    // The steadying hand on the holder at the seat's height, towards its middle.
    const [hx, , hz] = holder.pose.position;
    const [sx, , sz] = holder.item.visual.size;
    steadyTowards(out, hx, seat[1], hz, sx, sz);
    return true;
  }

  /** The two-handed fit is over (fitted, or given up): its kept plan is let go. */
  freeFit(): void {
    this.keptFit = null;
  }

  /** The teacher's hand puts `ball` into the launcher `stationId` (as the player's load, not from their hands). */
  loadDemo(stationId: string, ball: WorldEntity): string | null {
    const station = this.stations.get(stationId);
    if (station?.kind !== 'launcher') return this.notThisStep();
    if (this.loadedBall(station)) return null;
    if (station.session.state === 'running') {
      return this.deps.texts.ui('station.running', 'The run is in progress.');
    }
    if (!ball.item.tags.includes(this.accepts(station))) return this.notThisStep();
    if (station.session.run && this.physical(station)) {
      station.projectile = null;
      this.reset(station);
    }
    this.mount(station, ball);
    this.mark(station, 'loaded');
    this.changed(station);
    return null;
  }

  /** The tag of the ball a launcher takes, or null: not a launcher. */
  launcherTakes(stationId: string): string | null {
    const station = this.stations.get(stationId);
    return station?.kind === 'launcher' ? this.accepts(station) : null;
  }

  /**
   * Whether the station `stationId` is the player's at work: a piece fitted on it (but its own), a
   * step done, or a run going or kept — the teacher then never takes its apparatus for a demo.
   */
  inUse(stationId: string): boolean {
    const station = this.stations.get(stationId);
    if (!station) return false;
    if (station.session.run) return true;
    for (const p of this.pieces.values()) {
      if (p.station === station && this.fittedOf(p.entity.id)) return true;
    }
    return stepsOf(station).some(
      (s) => s.by !== 'adjust' && this.deps.entityStates.get(station.id, setupKey(s.id)) === true,
    );
  }

  /** Whether `p` could be `piece` at `station` now: one of its bindings there, not another's. */
  private couldBe(p: Piece, station: Station, piece: string): boolean {
    return this.bindingsAt(p, station).some((b) => b.piece === piece && !this.takenBy(b, p));
  }

  private looseAs(p: Piece, station: Station): LoosePiece {
    const pieces: string[] = [];
    for (const b of this.bindingsAt(p, station)) {
      if (!this.takenBy(b, p) && !pieces.includes(b.piece)) pieces.push(b.piece);
    }
    return { entityId: p.entity.id, item: p.entity.item, pieces };
  }

  /** A store's name from a shelf id ("C1": cabinet C), in the station's rooms first; else its letter. */
  private storeName(station: Station, shelf: string): string {
    const letter = parseShelf(shelf)?.cabinet ?? shelf;
    const { world, texts } = this.deps;
    const rooms = [world.room(station.entity.roomId), ...world.activeRooms];
    for (const room of rooms) {
      for (const placement of room?.placements ?? []) {
        if (placement.params[CABINET_PARAM] !== letter) continue;
        const item = this.deps.itemOf?.(placement.item);
        if (item) return texts.of(item, 'displayName');
      }
    }
    return letter;
  }

  /**
   * Phase N8a: the station whose apparatus `entityId` is, when its experiment has an assembly view
   * (`workspace.assembly`), or null. Cheap: asked for the Assemble prompt.
   */
  assemblyAt(entityId: string): string | null {
    const station = this.stations.get(entityId);
    return station?.session.definition.workspace?.assembly ? station.id : null;
  }

  /** Phase N8a: the entity that is piece `piece` of station `stationId` now (fitted or wired). */
  pieceEntityId(stationId: string, piece: string): string | null {
    const station = this.stations.get(stationId);
    if (!station) return null;
    return this.entityOfPiece(station, piece)?.id ?? this.wiredId(station, piece);
  }

  /**
   * Whether station `stationId` has reached checklist milestone `milestone` in this playthrough
   * (`viewed`, `adjusted:<parameter>`, `recorded`…): what the guide card follows after the assembly.
   */
  reached(stationId: string, milestone: string): boolean {
    return this.progress.get(stationId)?.has(milestone) ?? false;
  }

  /**
   * The results of station `stationId`'s completed run read on a Lab tablet (its Graph or Runs
   * tab): the same `viewed` milestone as E on the piece that shows them, told with `on: 'tablet'`
   * (the HUD opens no results panel over the tablet). False when there is no completed run to read.
   */
  readResults(stationId: string): boolean {
    const station = this.stations.get(stationId);
    if (!station || station.session.state !== 'completed' || !hasResults(station.session)) {
      return false;
    }
    this.mark(station, 'viewed');
    this.deps.events.publish('ExperimentResultsViewed', { stationId, on: 'tablet' });
    return true;
  }

  /** A fitted piece's detailed fit (Phase N8a), or null: not fitted, or its step has no `fit`. */
  fitState(entityId: string): FitState | null {
    const p = this.pieces.get(entityId);
    if (!p || !this.fittedOf(entityId)) return null;
    const fit = this.mountingStep(p)?.fit;
    if (!fit) return null;
    const { entityStates } = this.deps;
    const mistake = entityStates.get(entityId, FIT_KEY);
    const done = entityStates.get(entityId, FINISH_KEY);
    const n = typeof done === 'number' ? done : 0;
    const bits = entityStates.get(entityId, FINISH_WRONG_KEY);
    const wrongBits = typeof bits === 'number' ? bits : 0;
    return {
      fit,
      mistake: mistake === 'socket' || mistake === 'turned' ? mistake : null,
      left: finishLeft(fit, n),
      next: nextFinish(fit, n),
      wrong: fit.finish.filter((_, i) => i < n && (wrongBits & (1 << i)) !== 0),
    };
  }

  /**
   * Phase N8c: the run's flags (D5, as an adjustment off) for `station`'s pieces fitted in detail:
   * fitted in the wrong place or the wrong way round (`<step>:place`, `<step>:turned`), a
   * finishing action done the wrong way (`<step>:<action>:wrong`) or not done
   * (`<step>:<action>:undone`); `<step>` is the piece's mounting step. The CSV says each.
   */
  private fitFlags(station: Station): string[] {
    const out: string[] = [];
    for (const p of this.pieces.values()) {
      if (p.station !== station) continue;
      const state = this.fitState(p.entity.id);
      const step = state ? this.mountingStep(p) : undefined;
      if (!state || !step) continue;
      if (state.mistake === 'socket') out.push(`${step.id}:place`);
      else if (state.mistake === 'turned') out.push(`${step.id}:turned`);
      for (const action of state.wrong) out.push(`${step.id}:${action.id}:wrong`);
      const finish = state.fit.finish;
      for (let i = finish.length - state.left; i < finish.length; i++) {
        const action = finish[i];
        if (action) out.push(`${step.id}:${action.id}:undone`);
      }
    }
    return out;
  }

  /**
   * What is wrong or unfinished with `station`'s pieces fitted in detail (Phase N8a), as said: a
   * piece in the wrong place, the wrong way round, or with a finishing action still to do. The run
   * goes as assembled; these are its notices (and the assembly view's).
   */
  private fitNotices(station: Station): string[] {
    const out: string[] = [];
    const { texts } = this.deps;
    for (const p of this.pieces.values()) {
      if (p.station !== station) continue;
      const state = this.fitState(p.entity.id);
      if (!state) continue;
      const name = texts.of(p.entity.item, 'displayName');
      if (state.mistake === 'socket') {
        out.push(
          texts.ui('station.fitWrongPlace', 'The {name} is fitted in the wrong place.', { name }),
        );
      } else if (state.mistake === 'turned') {
        out.push(
          texts.ui('station.fitWrongWay', 'The {name} is fitted the wrong way round.', { name }),
        );
      }
      for (const action of state.wrong) {
        out.push(
          texts.ui('station.fitDoneWrong', 'Done wrong on the {name}: {action}.', {
            name,
            action: texts.of(action, 'wrong'),
          }),
        );
      }
      if (state.next) {
        out.push(
          texts.ui('station.fitUnfinished', 'Still to do on the {name}: {action}.', {
            name,
            action: texts.of(state.next, 'label'),
          }),
        );
      }
    }
    return out;
  }

  /**
   * Makes `p` serve `binding` (Phase N3): its own station's piece, or another station's it is
   * fitted as. Entity states say which while it is another's (saved: it comes back serving).
   */
  private rebind(p: Piece, binding: Binding): void {
    if (p.station !== binding.station) this.fittedStale = true;
    p.station = binding.station;
    p.piece = binding.piece;
    p.material = binding.material;
    const own = !this.serving(p);
    this.setState(p.entity.id, SERVES_KEY, own ? '' : binding.station.id);
    this.setState(p.entity.id, SERVES_PIECE_KEY, own ? '' : binding.piece);
    this.setState(p.entity.id, SERVES_MATERIAL_KEY, own ? '' : (binding.material ?? ''));
  }

  /** Sets a string entity state unless it is that already ('' and absent alike). */
  private setState(entityId: string, key: string, value: string): void {
    const now = this.deps.entityStates.get(entityId, key);
    if ((now ?? '') !== value) this.deps.entityStates.set(entityId, key, value);
  }

  /** Whether `p` serves another piece than its own now (another station's, Phase N3). */
  private serving(p: Piece): boolean {
    const { home } = p;
    return p.station !== home.station || p.piece !== home.piece || p.material !== home.material;
  }

  /**
   * Whether `p` was adopted (Phase N7a, `adopt`): its home is another station than the one its
   * placement names (that one's base still in its store).
   */
  private adopted(p: Piece): boolean {
    const own = p.entity.params.station;
    return typeof own === 'string' && p.home.station.id !== `${p.entity.roomId}/${own}`;
  }

  /**
   * A piece bound as it spawns (taken from its shelf, or its scene loaded): serving the station its
   * entity states name while it is still fitted (a save, an earlier visit), else its own.
   */
  private serveSaved(p: Piece): void {
    const { entityStates } = this.deps;
    const id = entityStates.get(p.entity.id, SERVES_KEY);
    if (typeof id !== 'string' || id === '') return;
    const station = this.stations.get(id);
    const piece = entityStates.get(p.entity.id, SERVES_PIECE_KEY);
    const material = entityStates.get(p.entity.id, SERVES_MATERIAL_KEY);
    const mount = entityStates.get(p.entity.id, 'mount');
    const known =
      station !== undefined &&
      this.physical(station) &&
      typeof piece === 'string' &&
      station.session.definition.workspace?.pieces.some((w) => w.id === piece) === true;
    if (known && typeof mount === 'string' && mount !== '') {
      const m = typeof material === 'string' && material !== '' ? material : null;
      this.rebind(p, { station, piece, material: m });
    } else {
      this.rebind(p, p.home);
    }
  }

  /** A piece that comes off on a refit (its holder gone): undone, its own station's again. */
  private loosen(p: Piece): void {
    this.unfit(p);
    if (this.serving(p)) this.rebind(p, p.home);
  }

  /** What else a material sets (Phase N3: a cube's edge beside its density), if anything. */
  private alsoSetsFor(station: Station, material: string | null) {
    if (material === null) return undefined;
    for (const m of station.session.definition.workspace?.materials ?? []) {
      if (m.id === material) return m.alsoSets;
    }
    return undefined;
  }

  /** Why what else a material sets may not be set now, or null. */
  private alsoBlock(station: Station, material: string | null): string | null {
    for (const also of this.alsoSetsFor(station, material) ?? []) {
      if (station.session.parameters[also.parameter] === also.value) continue;
      const block = this.setBlock(station, also.parameter, also.value);
      if (block) return block;
    }
    return null;
  }

  /** A material's `sets` at `station`, if it has one. */
  private setsFor(station: Station, material: string | null) {
    if (material === null) return undefined;
    for (const m of station.session.definition.workspace?.materials ?? []) {
      if (m.id === material) return m.sets;
    }
    return undefined;
  }

  /**
   * The parameter `p` turns by hand: the first it owns that is not simulated (the tablet's), not
   * a slide's or the release's (other hands), not a material's; or undefined.
   */
  private turnedParameter(p: Piece): string | undefined {
    const workspace = p.station.session.definition.workspace;
    const owns = workspace?.pieces.find((w) => w.id === p.piece)?.owns ?? [];
    for (const id of owns) {
      if (p.station.session.parameter(id)?.simulated) continue;
      if (workspace?.release?.parameter === id) continue;
      if (workspace?.setup.some((s) => s.slides?.parameter === id)) continue;
      if (workspace?.setup.some((s) => s.sums?.parameter === id)) continue; // masses hung
      if (workspace?.materials.some((m) => m.sets?.parameter === id)) continue;
      if (workspace?.materials.some((m) => m.alsoSets?.some((a) => a.parameter === id))) continue;
      // Set by the circuit (Phase N): the resistors chosen, the links between them.
      if (workspace?.setup.some((s) => wiredSets(s, id))) continue;
      return id;
    }
    return undefined;
  }

  /** Why a piece's action is refused now, or null (the guard; nothing is changed). */
  private pieceBlock(entity: WorldEntity, action: PieceAction, pressed = false): string | null {
    const { texts, hands } = this.deps;
    if (action === 'attach') {
      const held = hands.heldEntity;
      const p = held ? this.heldPiece(held, entity) : undefined;
      if (!p) return this.notThisStep();
      const plan = this.attachPlan(p, entity);
      return typeof plan === 'string' ? plan : null;
    }
    const p = this.pieces.get(entity.id);
    const station = p?.station ?? this.stations.get(entity.id);
    if (!station) return this.notThisStep();
    const lock = this.lockOf(station.id, 'set');
    if (lock) return lock;
    const state = station.session.state;
    switch (action) {
      case 'catch':
        if (!station.session.definition.workspace?.release) return this.notThisStep();
        return state === 'running'
          ? null
          : texts.ui('station.nothingRunning', 'Nothing is running.');
      case 'steady':
        if (!station.session.definition.workspace?.release) return this.notThisStep();
        return station.session.run
          ? state === 'running'
            ? texts.ui('station.running', 'The run is in progress.')
            : null
          : texts.ui('station.nothingToReset', 'There is no run to reset.');
      case 'trigger':
        return this.triggerBlock(entity, station, p, pressed);
      case 'switch-on':
      case 'switch-off': {
        if (!p || !this.isPower(p) || this.assembledId(station, p.piece) !== p.entity.id) {
          return this.notThisStep();
        }
        if (action === 'switch-off') {
          return state === 'running'
            ? null
            : texts.ui('station.nothingRunning', 'Nothing is running.');
        }
        return state === 'running'
          ? texts.ui('station.running', 'The run is in progress.')
          : (this.lockOf(station.id, 'run') ?? this.startBlock(station, pressed));
      }
      case 'release':
        // Phase N3: the piece held where its run starts, let go: RUN, refused as RUN is.
        if (!p || !this.isHeldRelease(p) || !this.fittedOf(p.entity.id)) {
          return this.notThisStep();
        }
        return this.lockOf(station.id, 'run') ?? this.runBlock(station, pressed);
      case 'finish':
      case 'finish-wrong': {
        // Phase N8a: the next finishing action of a piece fitted in detail (N8b: or done wrong).
        const fit = p ? this.fitState(p.entity.id) : null;
        if (!fit?.next || (action === 'finish-wrong' && fit.next.wrong === undefined)) {
          return this.notThisStep();
        }
        return state === 'running' ? texts.ui('station.running', 'The run is in progress.') : null;
      }
      case 'detach': {
        if (!p || !this.fittedOf(p.entity.id)) return this.notThisStep();
        if (state === 'running') return texts.ui('station.running', 'The run is in progress.');
        const on = this.heldOn(p);
        return on
          ? texts.ui('station.takeOffFirst', 'Take the {name} off it first.', {
              name: texts.of(on.entity.item, 'displayName'),
            })
          : null;
      }
      case 'turn-up':
      case 'turn-down': {
        const at = p ? this.fittedOf(p.entity.id) : null;
        // A screw on the piece itself (a meter's zero) turns wherever the piece is.
        if (p && !at?.mount.turn && p.entity.item.screw) {
          return state === 'running'
            ? texts.ui('station.stopFirst', 'Stop the run before changing its parameters.')
            : null;
        }
        if (!p || !at) return this.notThisStep();
        const direction = action === 'turn-up' ? 1 : -1;
        if (at.mount.turn) {
          return state === 'running'
            ? texts.ui('station.stopFirst', 'Stop the run before changing its parameters.')
            : null;
        }
        const parameter = this.turnedParameter(p);
        if (parameter === undefined) return this.notThisStep();
        const target = this.turnTarget(station, parameter, direction);
        if (target === null) return this.noSetting();
        // A knob that stops at its ends: already there, it says so (no wrap).
        if (
          target === station.session.parameters[parameter] &&
          station.session.parameter(parameter)?.clamp
        ) {
          return this.dialBlock(station, parameter, direction);
        }
        return this.setBlock(station, parameter, target);
      }
    }
  }

  /** A piece's action the guard allowed: committed here. */
  private pieceRequest({ entityId, action }: GameEvents['PieceRequested']): void {
    const entity = this.deps.world.entity(entityId);
    const reason = entity ? this.pieceBlock(entity, action) : this.notThisStep();
    if (reason !== null || !entity) {
      this.deps.events.publish('ActionBlocked', {
        entityId,
        actionId: action,
        reason: reason ?? this.notThisStep(),
      });
      return;
    }
    if (action === 'attach') {
      const held = this.deps.hands.heldEntity;
      const p = held ? this.heldPiece(held, entity) : undefined;
      if (p) this.fit(p, entity);
      return;
    }
    const p = this.pieces.get(entityId);
    const station = p?.station ?? this.stations.get(entityId);
    if (!station) return;
    switch (action) {
      case 'catch':
        this.deps.experiments.stop(station.id);
        break;
      case 'steady':
        this.drawing.delete(station.id);
        this.keepPlace(station); // a glider stays where the run left it
        this.reset(station);
        this.restRelease(station);
        break;
      case 'release':
        this.run(station);
        break;
      case 'detach':
        if (p) this.takeOff(p);
        break;
      case 'finish':
      case 'finish-wrong': {
        if (!p) break;
        const { entityStates } = this.deps;
        const done = entityStates.get(p.entity.id, FINISH_KEY);
        const n = typeof done === 'number' ? done : 0;
        entityStates.set(p.entity.id, FINISH_KEY, n + 1);
        // Phase N8b: done the wrong way (a lead into the other post) — it is in, kept as wrong.
        const bits = entityStates.get(p.entity.id, FINISH_WRONG_KEY);
        const was = typeof bits === 'number' ? bits : 0;
        const wrong = action === 'finish-wrong' ? was | (1 << n) : was & ~(1 << n);
        entityStates.set(p.entity.id, FINISH_WRONG_KEY, wrong);
        // A supply's leads feed the board only once both are in (Phase N8b).
        if (p.station.session.definition.workspace?.circuit) this.syncSupply(p.station);
        break;
      }
      case 'trigger':
        // Worked after a run, it puts the apparatus back to its start (RESET); else it is RUN.
        if (station.session.run) this.reset(station);
        else this.run(station);
        break;
      case 'switch-on':
        // Switched on again after a run: that run is reset first (as a circuit's switch closed).
        if (station.session.run) this.reset(station);
        this.run(station);
        break;
      case 'switch-off':
        this.deps.experiments.stop(station.id);
        break;
      case 'turn-up':
      case 'turn-down':
        if (p) this.turn(p, action === 'turn-up' ? 1 : -1);
        break;
    }
    this.changed(station);
  }

  /** Fits the held `p` where its step puts it (the guard allowed it). */
  private fit(
    p: Piece,
    target: WorldEntity,
    freeHand = () => this.deps.hands.place() !== null,
  ): void {
    const plan = this.attachPlan(p, target);
    if (typeof plan === 'string' || !freeHand()) return;
    const { entityStates } = this.deps;
    const { binding, step, at } = plan;
    // Interchangeable (Phase N3): it serves the station it is fitted on, as the piece it is there.
    const same =
      binding.station === p.station && binding.piece === p.piece && binding.material === p.material;
    if (!same) this.rebind(p, binding);
    else if (this.adopted(p)) {
      // Adopted (N7a): its home is the adopter, so `rebind` never says whom it serves. Said here,
      // its own actions go to this station (`servedBy`) and a Continue adopts it again (`readopt`).
      this.setState(p.entity.id, SERVES_KEY, p.station.id);
      this.setState(p.entity.id, SERVES_PIECE_KEY, p.piece);
      this.setState(p.entity.id, SERVES_MATERIAL_KEY, p.material ?? '');
    }
    const station = p.station;
    entityStates.set(p.entity.id, 'mount', `${at.holder.id}/${at.mount.id}`);
    // Phase N8a: how it went on (a wrong fit is kept, the run goes as assembled) and what is left.
    entityStates.set(p.entity.id, FIT_KEY, plan.fit?.mistake ?? '');
    entityStates.set(p.entity.id, FIT_TURN_KEY, plan.fit?.quarter ?? 0);
    entityStates.set(p.entity.id, FINISH_KEY, 0);
    const start = startOf(at.mount);
    // A slide that is a setting starts where that setting is (the length the string was set to; a
    // mount's `slide.per` scales it into metres where it is drawn).
    const slides = this.handStep(p, 'slide')?.slides?.parameter;
    const setting = slides === undefined ? undefined : station.session.parameters[slides];
    const range = at.mount.slide?.range;
    const slide =
      setting !== undefined && range
        ? Math.min(range[1], Math.max(range[0], setting))
        : start.slide;
    entityStates.set(p.entity.id, 'slide', slide);
    // A screw on the piece itself (a sensor's tare) keeps where the hand left it; a mount's starts.
    if (at.mount.turn || !p.entity.item.screw) entityStates.set(p.entity.id, 'turn', start.turn);
    if (!this.holdPiece(p, at)) {
      entityStates.set(p.entity.id, 'mount', '');
      return;
    }
    entityStates.set(p.entity.id, STAGED_KEY, true);
    const sets = this.setsFor(station, p.material);
    if (sets && station.session.parameters[sets.parameter] !== sets.value) {
      this.set(station, sets.parameter, sets.value);
    }
    for (const also of this.alsoSetsFor(station, p.material) ?? []) {
      if (station.session.parameters[also.parameter] !== also.value) {
        this.set(station, also.parameter, also.value);
      }
    }
    if (step.sums) this.resum(station);
    if (!this.setupDone(station, step.id)) this.setup(station, step.id);
    // A board, its supply or the leads in place (Phase N): the circuit read again.
    if (station.session.definition.workspace?.circuit) this.syncCircuit(station);
    this.changed(station);
  }

  /** Takes a fitted piece off into the hands (the guard allowed it): its step to do again. */
  private takeOff(p: Piece, intoHands = true): void {
    const station = p.station;
    const sums = this.mountingStep(p)?.sums !== undefined;
    this.unfit(p);
    this.deps.driver.stopDriving(p.entity.id);
    if (sums) this.resum(station);
    this.unset(p);
    if (station.session.definition.workspace?.circuit) this.syncCircuit(station);
    this.syncSetupReady(station);
    // Off the apparatus it served (Phase N3): its own station's piece again.
    if (this.serving(p)) this.rebind(p, p.home);
    if (intoHands && !this.deps.hands.heldEntity) this.deps.hands.grab(p.entity);
  }

  /** The teacher's hand takes a piece it fitted off again (the demonstration's redo): not into the player's hands. */
  unfitDemo(entityId: string): void {
    const p = this.pieces.get(entityId);
    if (p && this.fittedOf(entityId)) this.takeOff(p, false);
  }

  /**
   * A material's piece taken off (Phase N3: a card sail off its cart): the parameter it set goes
   * back to its default (no sail) unless another fitted piece sets it — the model never keeps a
   * choice that is no longer on the apparatus.
   */
  private unset(p: Piece): void {
    const sets = this.setsFor(p.station, p.material);
    if (!sets) return;
    for (const other of this.pieces.values()) {
      if (other === p || other.station !== p.station || !this.fittedOf(other.entity.id)) continue;
      if (this.setsFor(p.station, other.material)?.parameter === sets.parameter) return;
    }
    const parameter = p.station.session.parameter(sets.parameter);
    if (parameter && p.station.session.parameters[sets.parameter] !== parameter.default) {
      this.set(p.station, sets.parameter, parameter.default);
    }
  }

  /** One turn by hand: a mount's turn (a protractor's zero), else the parameter it owns. */
  private turn(p: Piece, direction: 1 | -1): void {
    const { entityStates } = this.deps;
    const at = this.fittedOf(p.entity.id);
    const t = at?.mount.turn ?? p.entity.item.screw;
    if (t) {
      const now = entityStates.get(p.entity.id, 'turn');
      const value = (typeof now === 'number' ? now : 0) + direction * t.step;
      const next = Math.round(Math.min(t.range, Math.max(-t.range, value)) * 1e9) / 1e9;
      entityStates.set(p.entity.id, 'turn', next);
      if (at) this.posePiece(p, at);
    } else {
      const parameter = this.turnedParameter(p);
      const target =
        parameter === undefined ? null : this.turnTarget(p.station, parameter, direction);
      if (parameter === undefined || target === null) return;
      const { id, session, entity } = p.station;
      const was = this.eased(id, parameter, session.parameters[parameter] ?? target);
      // A board that tilts with it (a ramp): the hand pulls it there, over KNOB_PULL_S.
      if (entity.item.tilting?.parameter === parameter && was !== target) {
        this.swings.set(id, { parameter, from: was, to: target, t: 0 });
      }
      this.set(p.station, parameter, target);
    }
    const step = this.handStep(p, 'turn');
    if (step && !this.setupDone(p.station, step.id)) this.setup(p.station, step.id);
    this.markAdjusted(p);
  }

  /**
   * The station's piece for adjustment `step` that carries its own zero screw (a meter), wherever
   * it is (on the bench, not yet plugged in), or null.
   */
  private screwPiece(station: Station, step: SetupStep): Piece | null {
    if (step.by !== 'adjust' || step.adjust?.of !== 'turn') return null;
    for (const p of this.pieces.values()) {
      if (p.station === station && p.piece === step.place && p.entity.item.screw) return p;
    }
    return null;
  }

  /**
   * An adjustment of `p` the hand has brought within its tolerance: its milestone, once. A zero
   * screw on the piece itself counts as it is turned, the piece not yet assembled (the guide zeroes
   * a meter before plugging it in); the run's gate and flags still read it live (`adjustedNow`).
   */
  private markAdjusted(p: Piece): void {
    for (const step of applying(p.station)) {
      if (step.by !== 'adjust' || step.place !== p.piece) continue;
      const own =
        p.entity.item.screw && step.adjust?.of === 'turn'
          ? this.deps.entityStates.get(p.entity.id, 'turn')
          : undefined;
      const within =
        this.adjustedNow(p.station, step) ||
        (this.assembledId(p.station, step.place) === null &&
          typeof own === 'number' &&
          withinTolerance(step, own));
      // Read live by the run's gate (`setupDone`); the guide ticks it from this state, as any step.
      this.deps.entityStates.set(p.station.id, setupKey(step.id), within);
      if (within) this.mark(p.station, `setup:${step.id}`);
    }
  }

  /**
   * The setting a turn of parameter `id` goes to: the next one along, and past the last the
   * first (a range switch goes round); null without such a parameter.
   */
  private turnTarget(station: Station, id: string, direction: 1 | -1): number | null {
    const session = station.session;
    const p = session.parameter(id);
    const next = session.nextValue(id, direction);
    if (!p || next === null) return null;
    if (next !== session.parameters[id] || p.clamp) return next;
    const values = p.presets.map((preset) => preset.value).sort((x, y) => x - y);
    const first = values.length > 0 ? values[0] : p.min;
    const last = values.length > 0 ? values[values.length - 1] : p.max;
    return (direction > 0 ? first : last) ?? null;
  }

  /** Whether an adjustment is within its tolerance now (its piece fitted). */
  private adjustedNow(station: Station, step: SetupStep): boolean {
    const adjust = step.adjust;
    if (!adjust) return true;
    const id = this.assembledId(station, step.place);
    if (id === null) return false;
    const value = this.deps.entityStates.get(id, adjust.of);
    // A charge (Phase N4) is none until a stopped run leaves one.
    const none = adjust.of === 'charge' ? 0 : Number.NaN;
    return withinTolerance(step, typeof value === 'number' ? value : none);
  }

  /**
   * Phase N4: the charge a stopped run leaves in a piece whose adjustment is its discharge (a
   * capacitor), and its discharge once a lead shorts its terminals on the board.
   */
  private syncCharge(station: Station, stopped: boolean): void {
    const w = this.wired.get(station.id);
    const board = w?.board ? this.deps.circuits?.board(w.board) : undefined;
    if (!board) return;
    for (const step of applying(station)) {
      if (step.by !== 'adjust' || step.adjust?.of !== 'charge') continue;
      const index = this.partIndexOf(station, board.state, step.place);
      const part = board.state.parts[index];
      if (!part) continue;
      const { entityStates } = this.deps;
      const held = entityStates.get(part.id, CHARGE_KEY);
      // Phase N8d: what it holds is the voltage the stopped run left across it (V, 0 for none): the
      // next run starts from it (the adjustment's `shifts`), whichever way a sensor logged it.
      const charged = typeof held === 'number' && held > 0;
      if (stopped) {
        const left = Math.abs(station.session.run?.value('voltage') ?? 0);
        entityStates.set(part.id, CHARGE_KEY, Number.isFinite(left) ? left : 0);
      } else if (charged && station.session.state === 'completed') {
        // A run that ended has discharged it through R (the model's own second half).
        entityStates.set(part.id, CHARGE_KEY, 0);
      } else if (charged && partShorted(board.spec, board.state, index)) {
        entityStates.set(part.id, CHARGE_KEY, 0);
        this.mark(station, `setup:${step.id}`);
      }
    }
  }

  /**
   * The adjustments that apply and are off now (D5): RUN goes, flagged with their ids. A piece
   * not assembled has nothing to be off (an optional voltmeter left out).
   */
  private offAdjustments(station: Station): SetupStep[] {
    return applying(station).filter(
      (s) =>
        s.by === 'adjust' &&
        this.assembledId(station, s.place) !== null &&
        !this.adjustedNow(station, s),
    );
  }

  /** Why RUN is not a button here: it is the release piece let go (Phase N), or null. */
  private runByRelease(station: Station): string | null {
    const release = station.session.definition.workspace?.release;
    if (!release) return null;
    const piece = station.session.definition.workspace?.pieces.find((p) => p.id === release.place);
    return this.deps.texts.ui(
      'station.runByRelease',
      'This run starts when you let go of the {name}.',
      {
        name: piece ? this.deps.texts.of(piece, 'label') : release.place,
      },
    );
  }

  /** The bob's angle (rad) at a pendulum: the run's; else drawn by hand, or hanging (by hand). */
  private bobAngleOf(station: Station): number {
    const session = station.session;
    const release = session.definition.workspace?.release;
    if (session.run || !release) return swingAngle(session);
    if (release.parameter === undefined || !this.drawing.has(station.id)) return 0;
    // Phase N8b: drawn to the angle read on the protractor, the bob is where it really is — that
    // reading plus the protractor's zero offset (the run starts it there too).
    const read = session.parameters[release.parameter] ?? 0;
    const offset = release.offset === undefined ? 0 : this.shiftOf(station, release.offset);
    return (read + offset) * DEG;
  }

  /** Whether `p` is its station's release piece drawn back along a slide (a glider). */
  private isLineRelease(p: Piece): boolean {
    const release = p.station.session.definition.workspace?.release;
    return release?.variable !== undefined && release.place === p.piece;
  }

  /**
   * Whether `p` is a bench's release piece drawn to a value of its parameter along its mount's
   * slide (Phase N3: a cart drawn up a ramp to its release height), not a pendulum's bob.
   */
  private isDrawnRelease(p: Piece): boolean {
    const release = p.station.session.definition.workspace?.release;
    return (
      p.station.kind !== 'pendulum' &&
      p.station.kind !== 'spring' && // a spring's hanger is drawn down its own line
      release?.parameter !== undefined &&
      release.place === p.piece
    );
  }

  /** The value a bench's release piece is drawn to: its parameter (the run's while it runs). */
  private drawnTo(station: Station): number {
    const id = station.session.definition.workspace?.release?.parameter;
    const run = station.session.run;
    return id === undefined ? 0 : (run?.inputs[id] ?? station.session.parameters[id] ?? 0);
  }

  /** A station's setting now (its run's input, else the dial), 0 for none (Phase N8e: a ramp's board). */
  private settingOf(stationId: string, parameter: string): number {
    const session = this.stations.get(stationId)?.session;
    const run = session?.run?.inputs[parameter];
    return run ?? this.eased(stationId, parameter, session?.parameters[parameter] ?? 0);
  }

  /**
   * Where the piece `piece` of a station is along its mount now (m: a release stop's L, a block's
   * distance down the ramp, 0 for one that does not slide), NaN while none is fitted: what makes the
   * boxes of a tilting board that stand for fitted pieces solid (Phase N8f).
   */
  private fittedAlong(stationId: string, piece: string): number {
    for (const p of this.pieces.values()) {
      if (p.piece !== piece || p.station.id !== stationId) continue;
      const at = this.fittedOf(p.entity.id);
      if (!at) continue;
      const slide = this.isLineRelease(p)
        ? this.releaseAt(p, at)
        : this.deps.entityStates.get(p.entity.id, 'slide');
      return typeof slide === 'number' ? slide : 0;
    }
    return Number.NaN;
  }

  /** `value` of a setting the hand is still pulling: the angle it has reached (smoothstep), else `value`. */
  private eased(stationId: string, parameter: string, value: number): number {
    const swing = this.swings.get(stationId);
    if (swing?.parameter !== parameter) return value;
    const u = Math.min(1, swing.t / KNOB_PULL_S);
    return swing.from + (swing.to - swing.from) * u * u * (3 - 2 * u);
  }

  /** The turn (°) of a mount's hinge now (Phase N3: a ramp's angle), 0 without one. */
  private hingeOf(station: Station, mount: Mount): number {
    const id = mount.hinge?.parameter;
    if (id === undefined) return 0;
    const run = station.session.run;
    return run?.inputs[id] ?? this.eased(station.id, id, station.session.parameters[id] ?? 0);
  }

  /**
   * Whether `p` is its station's release piece held where its run starts (Phase N3: neither drawn
   * to a setting nor back along a slide): letting go of it (`release`) is RUN.
   */
  private isHeldRelease(p: Piece): boolean {
    const release = p.station.session.definition.workspace?.release;
    return (
      release !== undefined &&
      release.place === p.piece &&
      release.parameter === undefined &&
      release.variable === undefined
    );
  }

  /**
   * Where a release piece drawn back along a slide stands (m along its mount's slide): where the
   * run's model has it (its `variable`), else where the hand left it.
   */
  private releaseAt(p: Piece, at: Fitted): number {
    const variable = p.station.session.definition.workspace?.release?.variable;
    const run = p.station.session.run;
    const range = at.mount.slide?.range;
    if (run && variable !== undefined && range) {
      return Math.min(range[1], Math.max(range[0], run.value(variable)));
    }
    const slide = this.deps.entityStates.get(p.entity.id, 'slide');
    return typeof slide === 'number' ? slide : (range?.[0] ?? 0);
  }

  /**
   * Before a run is discarded (steadied, or taken hold of again): a piece drawn back along a slide
   * stays where the run left it, and the rig draws it there.
   */
  private keepPlace(station: Station): void {
    const variable = station.session.definition.workspace?.release?.variable;
    if (variable === undefined || !station.session.run) return;
    for (const p of this.pieces.values()) {
      const at = p.station === station && this.isLineRelease(p) ? this.fittedOf(p.entity.id) : null;
      if (!at) continue;
      const value = this.releaseAt(p, at);
      this.deps.entityStates.set(p.entity.id, 'slide', value);
      this.placeByHand(station.id, 'variable', variable, value);
    }
  }

  /** The angle (rad) a pendulum's bob is drawn at now (renderer; 0 for no pendulum). */
  bobAngle(stationId: string): number {
    const station = this.stations.get(stationId);
    return station ? this.bobAngleOf(station) : 0;
  }

  /** Whether a pendulum's rod and bob are drawn: hung by hand (Phase N), or part of its frame. */
  swingShown(stationId: string): boolean {
    const station = this.stations.get(stationId);
    const release = station?.session.definition.workspace?.release;
    return !station || !release || this.assembled(station, release.place);
  }

  /**
   * What the face of meter `index` on board `boardId` shows while the board's station has a run
   * running or a completed run shown (the N4–N5 integration): that run's own value of what the
   * meter's piece reads there — the value the tablet and the results show — never the circuit
   * system's solve (its leads', ammeter's and switch's resistance) and never adjusted. Only for a
   * meter of the station wired where its step puts it. Writes `amps` (an ammeter) or `volts` (a
   * voltmeter) into `out` and returns true; false otherwise, and the face keeps the circuit's live
   * value. Allocates nothing (the renderer asks every frame).
   */
  boardMeter(boardId: string, index: number, out: { volts: number; amps: number }): boolean {
    const station = this.stationOfBoard(boardId);
    const run = station?.session.run;
    if (!station || !run) return false;
    const state = station.session.state;
    if (state !== 'running' && state !== 'completed') return false;
    const w = this.wired.get(station.id);
    const role = w?.board === boardId ? w.roles[index] : null;
    const port = this.deps.circuits;
    const part = role && port ? port.board(boardId)?.state.parts[index] : undefined;
    const kind = part ? port?.partSpec(part.item)?.kind : undefined;
    if (!role || (kind !== 'ammeter' && kind !== 'voltmeter')) return false;
    if (!this.meterWired(station, role.piece)) return false;
    const variable = this.meterVariable(station.session.definition, role.piece, kind);
    const value = variable === null ? NaN : run.value(variable);
    if (!Number.isFinite(value)) return false;
    if (kind === 'ammeter') out.amps = value;
    else out.volts = value;
    return true;
  }

  /**
   * Phase N8b: how far the face of meter `index` on board `boardId` reads off 0 from its zero screw
   * (A for an ammeter, V for a voltmeter), when it is a station's meter whose zero adjustment says
   * what it shifts (`adjust.shifts`); 0 otherwise. Added to the circuit's live value outside a run
   * (a run's own values carry it already: the model's). Allocates nothing.
   */
  meterZero(boardId: string, index: number): number {
    const station = this.stationOfBoard(boardId);
    const w = station ? this.wired.get(station.id) : undefined;
    const role = w?.board === boardId ? w.roles[index] : null;
    const part = role ? this.deps.circuits?.board(boardId)?.state.parts[index] : undefined;
    if (!station || !role || !part) return 0;
    for (const step of stepsOf(station)) {
      const adjust = step.adjust;
      if (step.by !== 'adjust' || step.place !== role.piece || !adjust?.shifts) continue;
      const value = this.deps.entityStates.get(part.id, adjust.of);
      return typeof value === 'number' ? value * adjust.shifts.per : 0;
    }
    return 0;
  }

  /** Whether piece `piece` of `station` is wired where a step that applies now puts it. */
  private meterWired(station: Station, piece: string): boolean {
    const { parameters } = station.session;
    for (const s of stepsOf(station)) {
      if (s.place !== piece || s.by === undefined || !WIRING.includes(s.by)) continue;
      if (stepApplies(s, parameters) && this.wiredNow(station, s)) return true;
    }
    return false;
  }

  /**
   * The model variable a meter piece reads at its station (from the definition, data): its first
   * measurement, else result, that names the piece as its instrument in the meter's unit (A for an
   * ammeter, V for a voltmeter); null if none. Cached per definition.
   */
  private meterVariable(
    definition: ExperimentDefinition,
    piece: string,
    kind: 'ammeter' | 'voltmeter',
  ): string | null {
    let known = this.meterVariables.get(definition);
    if (!known) {
      known = new Map();
      this.meterVariables.set(definition, known);
    }
    let variable = known.get(piece);
    if (variable === undefined) {
      const unit = kind === 'ammeter' ? 'A' : 'V';
      const reads = (q: { instrument?: string | undefined; unit: string }) =>
        q.instrument === piece && q.unit === unit;
      variable =
        definition.measurements.find(reads)?.variable ??
        definition.results.find(reads)?.variable ??
        null;
      known.set(piece, variable);
    }
    return variable;
  }

  /**
   * The turn (°) of the piece on mount `mountId` of a station's apparatus (a protractor's zero), 0
   * at a desk station; null while nothing is fitted there (the renderer then draws none).
   */
  mountTurn(stationId: string, mountId: string): number | null {
    const station = this.stations.get(stationId);
    if (!station || !this.physical(station)) return 0;
    const mount = station.entity.item.mounts?.find((m) => m.id === mountId);
    const p = mount ? this.occupant(station.entity, mount) : null;
    const turn = p ? this.deps.entityStates.get(p.entity.id, 'turn') : null;
    return typeof turn === 'number' ? turn : null;
  }

  /**
   * Whether a piece is fitted on mount `mountId` of a station's apparatus (Phase N3: a tower draws
   * its release only then); true at a desk station, where the apparatus has every part.
   */
  mountFitted(stationId: string, mountId: string): boolean {
    const station = this.stations.get(stationId);
    if (!station || !this.physical(station)) return true;
    const mount = station.entity.item.mounts?.find((m) => m.id === mountId);
    return mount !== undefined && this.occupant(station.entity, mount) !== null;
  }

  /**
   * The hand slides of a fitted piece now (HandleSystem): a slide step's or a slid adjustment's
   * track, and the release piece's swing; none while its run goes. Reused objects (no allocation
   * after the first ask), their tracks refreshed in place.
   */
  handSlides(entityId: string): readonly HandSlide[] | null {
    const own = this.stations.get(entityId);
    if (own?.kind === 'launcher') return this.launcherSlides(own);
    const p = this.pieces.get(entityId);
    const at = p ? this.fittedOf(entityId) : null;
    if (!p || !at || p.station.session.state === 'running') return null;
    let slides = this.slideCache.get(entityId);
    if (!slides) {
      slides = this.makeSlides(p, at);
      this.slideCache.set(entityId, slides);
    }
    for (const slide of slides) this.track(p, at, slide);
    return slides.length > 0 ? slides : null;
  }

  private makeSlides(p: Piece, at: Fitted): HandSlide[] {
    const out: HandSlide[] = [];
    const workspace = p.station.session.definition.workspace;
    const label = workspace?.pieces.find((w) => w.id === p.piece);
    const name = label?.label ?? p.piece;
    const vi = label?.vi?.label === undefined ? undefined : { name: label.vi.label };
    const slid = this.handStep(p, 'slide') ?? this.slidAdjustment(p);
    const range = at.mount.slide?.range;
    if (slid && range) {
      out.push({
        id: 'slide',
        name,
        ...(vi && { vi }),
        origin: [0, 0, 0],
        axis: [0, 1, 0],
        range: [range[0], range[1]],
        radius: 0.3,
        world: true,
        arc: false,
        arcRadius: 0,
        ...(at.mount.slide?.notch !== undefined && { notch: at.mount.slide.notch }),
      });
    }
    const release = workspace?.release;
    // Drawn back along its slide to its start (a glider against the launcher): a line.
    if (this.isLineRelease(p) && range) {
      out.push({
        id: 'draw',
        name,
        ...(vi && { vi }),
        origin: [0, 0, 0],
        axis: [1, 0, 0],
        range: [range[0], range[1]],
        radius: 0.3,
        world: true,
        arc: false,
        arcRadius: 0,
      });
    }
    const parameter =
      release?.parameter === undefined ? undefined : p.station.session.parameter(release.parameter);
    // Drawn down from rest to y₀ (Phase N3, a spring's hanger): a line, down the spring.
    if (release?.place === p.piece && parameter && p.station.kind === 'spring') {
      out.push({
        id: 'draw',
        name,
        ...(vi && { vi }),
        origin: [0, 0, 0],
        axis: [0, -1, 0],
        range: [parameter.min, parameter.max],
        radius: 0.3,
        world: true,
        arc: false,
        arcRadius: 0,
      });
    }
    // Drawn along its mount's slide to a value of its parameter (Phase N3: a cart up a ramp).
    if (this.isDrawnRelease(p) && parameter && range) {
      out.push({
        id: 'draw',
        name,
        ...(vi && { vi }),
        origin: [0, 0, 0],
        axis: [1, 0, 0],
        range: [Math.max(range[0], parameter.min), Math.min(range[1], parameter.max)],
        radius: 0.3,
        world: true,
        arc: false,
        arcRadius: 0,
      });
    }
    if (release?.place === p.piece && parameter && p.station.kind === 'pendulum') {
      out.push({
        id: 'draw',
        name,
        ...(vi && { vi }),
        origin: [0, 0, 0],
        axis: [1, 0, 0],
        range: [parameter.min, parameter.max],
        radius: 0.3,
        world: true,
        arc: true,
        arcRadius: 0,
      });
    }
    return out;
  }

  /** An adjustment of `p` read from its slide, if any. */
  private slidAdjustment(p: Piece): SetupStep | undefined {
    const step = this.handStep(p, 'adjust');
    return step?.adjust?.of === 'slide' ? step : undefined;
  }

  /** A slide's track now, in the world (in place). */
  private track(p: Piece, at: Fitted, slide: HandSlide): void {
    if (slide.id === 'draw' && p.station.kind === 'spring') {
      // From the spring's lower end at rest, down the stand's vertical.
      const station = p.station;
      const local = this.springAt;
      local[0] = station.hook[0];
      local[1] = station.hook[1] - station.naturalLength - station.rest;
      local[2] = station.hook[2];
      const { position, rotation } = station.entity.pose;
      rotate(rotation, local, slide.origin);
      for (let i = 0; i < 3; i++) slide.origin[i] = (slide.origin[i] ?? 0) + (position[i] ?? 0);
      rotate(rotation, DOWN, slide.axis);
      return;
    }
    if (slide.arc && p.station.kind === 'pendulum') {
      const { pivot, swingX } = p.station;
      for (let i = 0; i < 3; i++) slide.origin[i] = pivot[i] ?? 0;
      for (let i = 0; i < 3; i++) slide.axis[i] = swingX[i] ?? 0;
      slide.arcRadius = swingLength(p.station.session);
      return;
    }
    const { position, rotation } = at.holder.pose;
    const hinge = this.hingeOf(p.station, at.mount);
    mountLine(position, rotation, at.mount, hinge, Y_AXIS, slide.origin, slide.axis);
    // A piece on a stand that follows the swing (the light gate, its top at the bob's lowest point)
    // slides at the height it is posed at, not its mount's foot: the hand finds it where it is seen.
    if (at.mount.follows === 'swing' && p.station.kind === 'pendulum') {
      slide.origin[1] = p.entity.pose.position[1];
    }
  }

  /** Where a slide of a fitted piece is now (m along its line, or ° for the swing). */
  slideValue(entityId: string, slideId: string): number {
    const own = this.stations.get(entityId);
    if (own?.kind === 'launcher') return this.launcherValue(own, slideId);
    const p = this.pieces.get(entityId);
    if (!p) return 0;
    if (slideId === 'draw') {
      // A spring's hanger (Phase N3): y₀ while the hand draws it down, else at rest.
      if (p.station.kind === 'spring') {
        const offset = p.station.session.definition.workspace?.release?.parameter;
        const held = offset === undefined ? undefined : p.station.session.parameters[offset];
        return this.drawing.has(p.station.id) ? (held ?? 0) : 0;
      }
      const at = this.isLineRelease(p) ? this.fittedOf(entityId) : null;
      if (this.isDrawnRelease(p)) return this.drawnTo(p.station);
      return at ? this.releaseAt(p, at) : this.bobAngleOf(p.station) / DEG;
    }
    const value = this.deps.entityStates.get(entityId, 'slide');
    return typeof value === 'number' ? value : 0;
  }

  /**
   * The hand moved a slide of a fitted piece to `value`: a setting (the length) snapped to what the
   * station takes and set through its rules, a slid adjustment (a light gate) where the hand left
   * it, the release piece drawn to an angle (a finished run steadied first). False if refused.
   */
  slideByHand(entityId: string, slideId: string, value: number): boolean {
    const own = this.stations.get(entityId);
    if (own?.kind === 'launcher') return this.setOnLauncher(own, slideId, value);
    const p = this.pieces.get(entityId);
    const at = p ? this.fittedOf(entityId) : null;
    if (!p || !at || !Number.isFinite(value)) return false;
    const station = p.station;
    if (station.session.state === 'running' || this.lockOf(station.id, 'set')) return false;
    if (slideId === 'draw') {
      return this.isLineRelease(p) ? this.drawBack(p, at, value) : this.draw(station, value);
    }
    const range = at.mount.slide?.range;
    if (!range) return false;
    const step = this.handStep(p, 'slide');
    const parameter = step?.slides?.parameter;
    if (step && parameter !== undefined) {
      const definition = station.session.parameter(parameter);
      if (!definition) return false;
      // Its step waits for others (the length is set with the bob hung): refused with that reason.
      const waits = this.setupDone(station, step.id) ? null : this.setupBlock(station, step.id);
      if (waits) {
        this.deps.events.publish('ActionBlocked', { entityId, actionId: 'slide', reason: waits });
        return false;
      }
      // In the parameter's unit (a mount's `slide.per`: a balance pulled out 0.02 m a newton).
      const setting = nearestSetting(definition, Math.min(range[1], Math.max(range[0], value)));
      if (setting !== station.session.parameters[parameter]) {
        if (this.setBlock(station, parameter, setting) !== null) return false;
        this.set(station, parameter, setting);
      }
      this.deps.entityStates.set(entityId, 'slide', setting);
      if (!this.setupDone(station, step.id)) this.setup(station, step.id);
    } else if (this.slidAdjustment(p)) {
      this.deps.entityStates.set(entityId, 'slide', Math.min(range[1], Math.max(range[0], value)));
      this.markAdjusted(p);
    } else return false;
    this.posePiece(p, at);
    this.poseHeldOn(p);
    this.changed(station);
    return true;
  }

  /**
   * Phase N5: what is fitted on a piece slid by hand goes with it (a ruler clipped on a screen slid
   * along its rail), and what is fitted on that. Reads the pieces in place: no allocation.
   */
  private poseHeldOn(holder: Piece): void {
    const mounts = holder.entity.item.mounts;
    if (!mounts) return;
    for (const mount of mounts) {
      const q = this.occupant(holder.entity, mount);
      if (!q) continue;
      this.slidOn.holder = holder.entity;
      this.slidOn.mount = mount;
      this.posePiece(q, this.slidOn);
      this.poseHeldOn(q);
    }
  }

  /**
   * The release piece drawn back along its slide to `value` m (a glider pushed towards the
   * launcher), where the hand has it; taken hold of after a run, the run is steadied first.
   */
  private drawBack(p: Piece, at: Fitted, value: number): boolean {
    const station = p.station;
    const variable = station.session.definition.workspace?.release?.variable;
    const range = at.mount.slide?.range;
    if (variable === undefined || !range) return false;
    if (station.session.run) {
      this.keepPlace(station);
      this.reset(station);
    }
    this.drawing.add(station.id);
    const place = Math.min(range[1], Math.max(range[0], value));
    this.deps.entityStates.set(p.entity.id, 'slide', place);
    this.placeByHand(station.id, 'variable', variable, place);
    this.posePiece(p, at);
    this.changed(station);
    return true;
  }

  /** The release piece drawn aside to `degrees` (snapped to its parameter's settings). */
  private draw(station: Station, degrees: number): boolean {
    const release = station.session.definition.workspace?.release;
    const parameter =
      release?.parameter === undefined ? undefined : station.session.parameter(release.parameter);
    if (!release || !parameter) return false;
    // Taking hold of it after a run steadies it first (RESET): the next run starts from here.
    if (station.session.run) this.reset(station);
    this.drawing.add(station.id);
    const setting = nearestSetting(parameter, degrees);
    if (setting !== station.session.parameters[parameter.id]) {
      if (this.setBlock(station, parameter.id, setting) !== null) return true;
      this.set(station, parameter.id, setting);
    }
    this.changed(station);
    return true;
  }

  /** The hand let go of a slide: the release piece let go is RUN (with its reason if refused). */
  letGo(entityId: string, slideId: string): void {
    const p = this.pieces.get(entityId);
    if (!p || slideId !== 'draw' || !this.drawing.delete(p.station.id)) return;
    const station = p.station;
    const release = station.session.definition.workspace?.release;
    if (release?.variable !== undefined) {
      this.releaseLine(p);
      return;
    }
    const angle =
      release?.parameter === undefined ? 0 : (station.session.parameters[release.parameter] ?? 0);
    // A pendulum let go hanging just hangs; a spring's hanger let go at rest (y₀ = 0) is a run.
    if (angle !== 0 || station.kind !== 'pendulum') {
      const reason = this.lockOf(station.id, 'run') ?? this.runBlock(station, true);
      if (reason) {
        this.deps.events.publish('ActionBlocked', { entityId, actionId: 'run', reason });
      } else {
        this.run(station);
      }
    }
    // Refused, a spring's hanger springs back to rest.
    if (station.session.state !== 'running') this.restRelease(station);
    this.changed(station);
  }

  /**
   * A release piece drawn back along its slide let go: against its start (the launcher's latch)
   * it is RUN, with its reason if refused; anywhere else it stays there and the hand is told.
   */
  private releaseLine(p: Piece): void {
    const station = p.station;
    const at = this.fittedOf(p.entity.id);
    const start = at?.mount.slide?.range[0] ?? 0;
    const entityId = p.entity.id;
    if (at && this.releaseAt(p, at) <= start + LATCH_M) {
      const reason = this.lockOf(station.id, 'run') ?? this.runBlock(station, true);
      if (reason) this.deps.events.publish('ActionBlocked', { entityId, actionId: 'run', reason });
      else this.run(station);
    } else {
      const workspace = station.session.definition.workspace;
      const piece = workspace?.pieces.find((w) => w.id === p.piece);
      this.deps.events.publish('ActionBlocked', {
        entityId,
        actionId: 'run',
        reason: this.deps.texts.ui(
          'station.releaseAtStart',
          'Draw the {name} back to its start, then let go.',
          { name: piece ? this.deps.texts.of(piece, 'label').toLowerCase() : p.piece },
        ),
      });
    }
    this.changed(station);
  }

  // ---- Phase N3: a launcher's own settings by hand, a trigger that is RUN --------------------

  /**
   * A by-hand launcher's own hand slides (its item's `controls`): the barrel about its pivot (an
   * arc whose value is θ − 90°: its rear half, behind and below the pivot, is what is taken) and
   * the speed knob along its slot. None at a desk launcher, while its run goes or its ball flies.
   * Reused objects, their tracks refreshed in place from where the launcher stands now (D2).
   */
  private launcherSlides(station: LauncherStation): readonly HandSlide[] | null {
    const geometry = station.entity.item.launcher;
    const controls = geometry?.controls;
    if (!geometry || !controls || !this.physical(station)) return null;
    if (station.session.state === 'running' || station.flying) return null;
    let slides = this.slideCache.get(station.id);
    if (!slides) {
      const { barrel, knob } = controls;
      const angle = station.session.parameter(barrel.parameter);
      slides = [
        {
          id: 'barrel',
          name: barrel.name,
          ...(barrel.vi?.name !== undefined && { vi: { name: barrel.vi.name } }),
          origin: [0, 0, 0],
          axis: [1, 0, 0],
          range: [(angle?.min ?? 0) - 90, (angle?.max ?? 90) - 90],
          radius: 0.1,
          world: true,
          arc: true,
          arcRadius: geometry.barrelLength / 2,
        },
        {
          id: 'knob',
          name: knob.name,
          ...(knob.vi?.name !== undefined && { vi: { name: knob.vi.name } }),
          origin: [0, 0, 0],
          axis: [1, 0, 0],
          range: [0, knob.length],
          radius: 0.05,
          world: true,
          arc: false,
          arcRadius: 0,
        },
      ];
      this.slideCache.set(station.id, slides);
    }
    const { position, rotation } = station.entity.pose;
    for (const slide of slides) {
      if (slide.arc) {
        // About the pivot (the launch point) in the vertical plane of the level launch direction.
        rotate(rotation, geometry.muzzle, slide.origin);
        slide.origin[0] += position[0];
        slide.origin[1] += position[1] - station.entity.item.visual.size[1] / 2;
        slide.origin[2] += position[2];
        rotate(rotation, X_AXIS, slide.axis);
        const level = Math.hypot(slide.axis[0], slide.axis[2]) || 1;
        slide.axis[0] /= level;
        slide.axis[1] = 0;
        slide.axis[2] /= level;
      } else {
        rotate(rotation, controls.knob.at, slide.origin);
        for (let i = 0; i < 3; i++) slide.origin[i] = (slide.origin[i] ?? 0) + (position[i] ?? 0);
        rotate(rotation, controls.knob.axis, slide.axis);
      }
    }
    return slides;
  }

  /** Where a launcher's control is now: the barrel at θ − 90°, the knob m along its slot. */
  private launcherValue(station: LauncherStation, slideId: string): number {
    const controls = station.entity.item.launcher?.controls;
    if (!controls) return 0;
    const session = station.session;
    if (slideId === 'barrel') return (session.parameters[controls.barrel.parameter] ?? 0) - 90;
    const { parameter, length } = controls.knob;
    const p = session.parameter(parameter);
    const value = session.parameters[parameter];
    if (!p || value === undefined || p.max <= p.min) return 0;
    return ((value - p.min) / (p.max - p.min)) * length;
  }

  /**
   * The hand moved a launcher's control to `value` (its slide's): the setting it is, snapped to
   * what the station takes, set through its rules. False when refused (its run goes, its ball
   * flies, another player works it, the model takes no such setting).
   */
  private setOnLauncher(station: LauncherStation, slideId: string, value: number): boolean {
    const controls = station.entity.item.launcher?.controls;
    if (!controls || !this.physical(station) || !Number.isFinite(value)) return false;
    if (station.session.state === 'running' || station.flying) return false;
    if (this.lockOf(station.id, 'set')) return false;
    const knob = slideId === 'knob' ? controls.knob : null;
    const id = knob ? knob.parameter : slideId === 'barrel' ? controls.barrel.parameter : null;
    const definition = id === null ? undefined : station.session.parameter(id);
    if (id === null || !definition) return false;
    const wanted = knob
      ? definition.min + (value / knob.length) * (definition.max - definition.min)
      : value + 90;
    const setting = nearestSetting(definition, wanted);
    if (setting !== station.session.parameters[id]) {
      if (this.setBlock(station, id, setting) !== null) return false;
      this.set(station, id, setting);
    }
    this.changed(station);
    return true;
  }

  /** Why RUN is not a button here: it is a trigger on the apparatus (Phase N3), or null. */
  private runByTrigger(station: Station): string | null {
    const workspace = station.session.definition.workspace;
    const place = workspace?.trigger?.place;
    if (place === undefined) return null;
    const piece = workspace?.pieces.find((p) => p.id === place);
    return this.deps.texts.ui('station.runByTrigger', 'This run starts at the {name}, by hand.', {
      name: piece ? this.deps.texts.of(piece, 'label').toLowerCase() : place,
    });
  }

  /**
   * Why working the trigger on `entity` is refused now, or null: it must be its station's trigger
   * piece, fitted (or the apparatus itself); after a run it resets (when its item says how), else
   * it is RUN and refused as RUN is.
   */
  private triggerBlock(
    entity: WorldEntity,
    station: Station,
    p: Piece | undefined,
    pressed = false,
  ): string | null {
    const { texts } = this.deps;
    const place = station.session.definition.workspace?.trigger?.place;
    const own = p ? p.piece : station.entity.params.piece;
    if (place === undefined || own !== place || !entity.item.trigger) return this.notThisStep();
    if (p && !this.fittedOf(p.entity.id)) return this.notThisStep();
    const session = station.session;
    if (session.state === 'running') return texts.ui('station.running', 'The run is in progress.');
    if (session.run) {
      // Nothing to put back on it (a launcher): the next ball loaded starts the next run.
      return entity.item.trigger.reset !== undefined
        ? null
        : texts.ui('station.loadNext', 'Load a ball for the next run.');
    }
    return this.lockOf(station.id, 'run') ?? this.runBlock(station, pressed);
  }

  /**
   * Mirrors what a station's trigger piece offers (entity state `trigger`, read by its behaviour):
   * "run" while it can start one (a launcher: once loaded), "reset" after a run (when its item
   * says how to put it back), '' else — and '' on any other piece of that kind (not fitted).
   */
  private syncTrigger(station: Station): void {
    const place = station.session.definition.workspace?.trigger?.place;
    if (place === undefined) return;
    const { entityStates } = this.deps;
    const at = this.entityOfPiece(station, place);
    const session = station.session;
    let phase = '';
    if (at?.item.trigger && session.state !== 'running') {
      if (session.run) phase = at.item.trigger.reset !== undefined ? 'reset' : '';
      else phase = station.kind !== 'launcher' || this.loadedBall(station) ? 'run' : '';
    }
    if (at) entityStates.set(at.id, 'trigger', phase);
    for (const p of this.pieces.values()) {
      if (p.station === station && p.piece === place && p.entity !== at) {
        entityStates.set(p.entity.id, 'trigger', '');
      }
    }
  }

  /**
   * Sets a simulated parameter (D6: g on the Moon) through the station's rules — the tablet's
   * Simulation tab; why not, or null. Only a parameter marked `simulated`.
   */
  simulate(stationId: string, parameter: string, value: number): string | null {
    const reason = this.simulateRefusal(stationId, parameter, value);
    const station = this.stations.get(stationId);
    if (reason !== null || !station) return reason;
    this.set(station, parameter, value);
    this.changed(station);
    return null;
  }

  /**
   * Why `simulate` would be refused now, or null: what the tablet shows beside a choice it
   * disables. Changes nothing.
   */
  simulateRefusal(stationId: string, parameter: string, value: number): string | null {
    const station = this.stations.get(stationId);
    if (!station) return this.deps.texts.ui('station.unknown', 'There is no apparatus here.');
    if (!station.session.parameter(parameter)?.simulated) {
      return this.deps.texts.ui(
        'station.notSimulated',
        'Only what no real lab can set is set as a simulation.',
      );
    }
    return this.lockOf(stationId, 'set') ?? this.setBlock(station, parameter, value);
  }

  // ---- Phase N3: a piece switched on is RUN (a signal generator: `workspace.power`) ----------

  /** Whether `p` is its station's power switch (`workspace.power`). */
  private isPower(p: Piece): boolean {
    return p.station.session.definition.workspace?.power?.place === p.piece;
  }

  /** Why RUN is not a button here: it is switching the power piece on (Phase N3), or null. */
  private runByPower(station: Station): string | null {
    const workspace = station.session.definition.workspace;
    const power = workspace?.power;
    if (!power) return null;
    const piece = workspace.pieces.find((p) => p.id === power.place);
    return this.deps.texts.ui(
      'station.runByPower',
      'This run starts when you switch on the {name}.',
      {
        name: piece ? this.deps.texts.of(piece, 'label').toLowerCase() : power.place,
      },
    );
  }

  /**
   * The power piece's switch as its actions read it (entity state `power`): "on" while the run
   * goes, "off" fitted and connected otherwise, "" not ready to switch (not assembled).
   */
  private refreshPower(station: Station): void {
    const power = station.session.definition.workspace?.power;
    if (!power) return;
    const on = station.session.state === 'running';
    const id = this.assembledId(station, power.place);
    for (const p of this.pieces.values()) {
      if (p.station !== station || p.piece !== power.place) continue;
      const value = p.entity.id !== id ? '' : on ? 'on' : 'off';
      if (this.deps.entityStates.get(p.entity.id, 'power') !== value) {
        this.deps.entityStates.set(p.entity.id, 'power', value);
      }
    }
  }

  // ---- Phase N2: the circuit by hand (ohms-law; the circuit system's own board and leads) -----

  /** Why RUN is not a button here: it is closing the switch (Phase N), or null. */
  private runBySwitch(station: Station): string | null {
    if (!this.trigger(station)) return null;
    return this.deps.texts.ui('station.runBySwitch', 'This run starts when you close the switch.');
  }

  /** The `switch` step of a station (its piece is the switch that is RUN), if it has one. */
  private trigger(station: Station): SetupStep | undefined {
    for (const step of stepsOf(station)) if (step.by === 'switch') return step;
    return undefined;
  }

  /** The bound piece `piece` of `station` in the world (fitted or not), or null. */
  private stationPiece(station: Station, piece: string | undefined): Piece | null {
    if (piece === undefined) return null;
    for (const p of this.pieces.values()) if (p.station === station && p.piece === piece) return p;
    return null;
  }

  /** The supply's voltage on the station's board: its knob while board and supply are in place. */
  private syncSupply(station: Station): void {
    const circuit = station.session.definition.workspace?.circuit;
    const port = this.deps.circuits;
    if (!circuit || !port) return;
    const placed = this.entityOfPiece(station, circuit.board);
    // Without a supply (Phase N4: a cell on the board is the source) the posts give nothing.
    const volts =
      circuit.volts === undefined ? 0 : (station.session.parameters[circuit.volts] ?? 0);
    for (const p of this.pieces.values()) {
      if (p.station !== station || p.piece !== circuit.board) continue;
      const on =
        placed === p.entity &&
        circuit.supply !== undefined &&
        this.assembled(station, circuit.supply) &&
        this.supplyFeeds(station, circuit.supply);
      this.syncing = true;
      try {
        port.setSupply(p.entity.id, on ? volts : 0);
      } finally {
        this.syncing = false;
      }
    }
  }

  /**
   * Phase N8b: whether the supply piece `supply` feeds the board through its leads — every finishing
   * action done, and all done right or all done the wrong way (its leads crossed: the board is fed,
   * reversed — the run's model takes the polarity, the circuit system's live solve has none); one
   * lead plugged wrong puts both into one post: the supply is shorted there and the board unfed. A
   * supply fitted with no detailed fit feeds it.
   */
  private supplyFeeds(station: Station, supply: string): boolean {
    const entity = this.entityOfPiece(station, supply);
    const state = entity ? this.fitState(entity.id) : null;
    if (!state) return true;
    if (state.left > 0) return false;
    return state.wrong.length === 0 || state.wrong.length === state.fit.finish.length;
  }

  /**
   * Reads a station's circuit again (its fitted board, from the circuit system): the supply's loop,
   * and from its load — while no run goes — the settings the resistors chosen and their links are
   * (only settings the station takes). Wiring steps newly done are marked; RUN's readiness follows.
   * Phase N4: a resistance fixed by the definition (an initial condition) asks for a resistor of
   * that value; a rheostat gives the ohms its slider puts in; a wired piece's material sets its
   * parameter (which cell); a meter's range switch sets the resolution it names.
   */
  private syncCircuit(station: Station): void {
    const workspace = station.session.definition.workspace;
    const port = this.deps.circuits;
    if (!workspace?.circuit || !port) return;
    this.syncSupply(station);
    const placed = this.entityOfPiece(station, workspace.circuit.board);
    const board = placed ? port.board(placed.id) : undefined;
    const loop = board ? supplyLoop(board.spec, board.state, (id) => port.partSpec(id)) : null;
    let w = this.wired.get(station.id);
    if (!w) {
      w = { board: null, loop: null, loadOk: false, closed: false, roles: [] };
      this.wired.set(station.id, w);
    }
    w.board = board && placed ? placed.id : null;
    w.loop = loop;
    w.loadOk = false;
    w.roles = board ? board.state.parts.map((part) => this.partRole(station, part)) : [];
    if (board) {
      for (const part of board.state.parts) {
        if (this.deps.entityStates.get(part.id, STAGED_KEY) !== true) {
          this.deps.entityStates.set(part.id, STAGED_KEY, true);
        }
      }
    }
    const sw = this.trigger(station);
    const switchAt = sw && board ? this.partIndexOf(station, board.state, sw.place) : -1;
    const switchPart = board?.state.parts[switchAt];
    w.closed = switchPart !== undefined && !switchPart.broken && switchPart.setting >= 0.5;
    const session = station.session;
    const step = applying(station).find((s) => s.by === 'connect' && s.connect?.as === 'load');
    const load = loop?.load;
    const c = step?.connect;
    if (step && c?.resistances && load && board) {
      const settings: [string, number][] = [];
      // One resistor alone unless the links are a setting (Phase N4: a rheostat, one resistor).
      let ours =
        load.resistors.length > 0 && (c.configuration !== undefined || load.kind === 'single');
      if (c.configuration) settings.push([c.configuration.parameter, c.configuration[load.kind]]);
      // Every resistor of the load one of this station's (the box's), each giving its ohms.
      const ohms: number[] = [];
      for (const index of load.resistors) {
        const part = board.state.parts[index];
        const spec = part ? port.partSpec(part.item) : undefined;
        const value =
          part && spec?.kind === 'rheostat' ? rheostatOhms(spec, part.setting) : spec?.ohms;
        if (w.roles[index]?.piece !== step.place || value === undefined) ours = false;
        else ohms.push(value);
      }
      const { initialConditions } = session.definition;
      const fixed = c.resistances.every(
        (id) => Object.hasOwn(initialConditions, id) && !session.parameter(id),
      );
      if (fixed) {
        // R1 = 10 Ω and R2 = 20 Ω (electrical power): the resistors plugged in are of those
        // values, in either order; one alone is R1.
        const want = c.resistances.slice(0, ohms.length).map((id) => initialConditions[id] ?? NaN);
        const got = [...ohms].sort((x, y) => x - y);
        want.sort((x, y) => x - y);
        ours &&=
          want.length === got.length && want.every((v, k) => Math.abs(v - (got[k] ?? NaN)) < 1e-9);
      } else {
        ohms.forEach((value, k) => {
          const id = c.resistances?.[k];
          if (id !== undefined) settings.push([id, value]);
        });
      }
      w.loadOk = ours && settings.every(([id, value]) => session.accepts(id, value));
      if (w.loadOk && session.state !== 'running') {
        for (const [id, value] of settings) {
          if (session.parameters[id] !== value) this.set(station, id, value);
        }
      }
    }
    for (const s of applying(station)) {
      if (s.by === undefined || !WIRING.includes(s.by) || !this.wiredNow(station, s)) continue;
      this.mark(station, `setup:${s.id}`);
      if (board && session.state !== 'running') this.wiredSettings(station, s, board.state);
    }
    // A wired step is read live (`setupDone`); its entity state `setup.<id>` mirrors the circuit as
    // it is now, for what ticks a step by it (the guide, the wall screen), as a fitted step's does.
    for (const s of stepsOf(station)) {
      if (s.by === undefined || !WIRING.includes(s.by)) continue;
      const now = stepApplies(s, session.parameters) && this.wiredNow(station, s);
      this.deps.entityStates.set(station.id, setupKey(s.id), now);
    }
    this.syncCharge(station, false);
    this.syncSetupReady(station);
  }

  /**
   * What a wired piece sets (Phase N4), once its step is done: its material's parameter (the cell
   * chosen) and the resolution its range switch is at (a meter's), each only to a setting.
   */
  private wiredSettings(station: Station, step: SetupStep, state: BoardState): void {
    const index = this.partIndexOf(station, state, step.place);
    const part = state.parts[index];
    if (!part) return;
    const session = station.session;
    const apply = (id: string, value: number) => {
      if (session.parameters[id] !== value && session.accepts(id, value))
        this.set(station, id, value);
    };
    const sets = this.setsFor(station, this.wired.get(station.id)?.roles[index]?.material ?? null);
    if (sets) apply(sets.parameter, sets.value);
    const range = step.connect?.range;
    const spec = this.deps.circuits?.partSpec(part.item);
    const resolution = spec ? rangeResolution(spec, part.setting) : null;
    if (range !== undefined && resolution !== null) apply(range, resolution);
  }

  /**
   * What a part on `station`'s board is there (Phase N4): its own piece when it was placed for this
   * station, else (interchangeable, as a piece fitted on a mount) this station's piece of the same
   * kind whose placements here are of its item, with that placement's material; or null.
   */
  private partRole(station: Station, part: { readonly id: string; readonly item: string }) {
    const own = this.placedPiece(part.id);
    if (own?.station === station) return { piece: own.piece, material: own.material };
    // Phase N7a: a part placed for a station whose base is still in its store (not attached): this
    // station's piece whose placements here are of its item.
    if (!own) {
      for (const q of this.placed.values()) {
        if (q.station === station && q.item === part.item) {
          return { piece: q.piece, material: q.material };
        }
      }
      return null;
    }
    const kind = own.station.session.definition.workspace?.pieces.find(
      (w) => w.id === own.piece,
    )?.kind;
    if (kind === undefined) return null;
    for (const w of station.session.definition.workspace?.pieces ?? []) {
      if (w.kind !== kind) continue;
      for (const q of this.placed.values()) {
        if (q.station === station && q.piece === w.id && q.item === part.item) {
          return { piece: w.id, material: q.material };
        }
      }
    }
    return null;
  }

  /**
   * The held piece offered to `target`: one of a station's pieces, or (Phase N7a) a piece placed for
   * a station whose base is still in its store — no station to be a piece of yet — adopted by the
   * target's station as its piece of the same item (`adopt`).
   */
  private heldPiece(held: WorldEntity, target: WorldEntity): Piece | undefined {
    const own = this.pieces.get(held.id);
    if (own) return own;
    const station = this.stationFor(target);
    return station ? this.adopt(held, station) : undefined;
  }

  /**
   * Phase N7a: a piece placed for a station not attached (its base kept in its store), taken from its
   * shelf and offered to `station`'s apparatus: bound to `station` as its piece of the same kind
   * whose placements there are of the same item (interchangeable, N3: any of them serves the station
   * it is fitted on), its material that placement's; or none such. Bound once, for as long as it is
   * out of its stock (its own station, attached later, finds it serving this one).
   */
  private adopt(entity: WorldEntity, station: Station): Piece | undefined {
    const { piece, station: own } = entity.params;
    if (entity.item.container || typeof piece !== 'string' || typeof own !== 'string')
      return undefined;
    if (this.stations.has(`${entity.roomId}/${own}`) || !this.physical(station)) return undefined;
    for (const w of station.session.definition.workspace?.pieces ?? []) {
      let material: string | null | undefined;
      for (const q of this.placed.values()) {
        if (q.station === station && q.piece === w.id && q.item === entity.item.id) {
          material = q.material;
          break;
        }
      }
      if (material === undefined) continue;
      const home: Binding = { station, piece: w.id, material };
      const p: Piece = { entity, station, piece: w.id, material, home, choices: new Map() };
      this.pieces.set(entity.id, p);
      this.fittedStale = true;
      return p;
    }
    return undefined;
  }

  /**
   * Phase N8c: a piece whose own station's base is still in its store (N7a), saved fitted on another
   * station that had adopted it (`adopt`): adopted again as it spawns and back on its mount (the air
   * track's light gate and timer on the pendulum's frame came back off after Continue, and the
   * pendulum unassembled). Spawned before its served station's placements are known (a scene's
   * pieces are bound before them), it waits for them (`unadopted`, `attachParts`).
   */
  private readopt(entity: WorldEntity): void {
    const served = this.deps.entityStates.get(entity.id, SERVES_KEY);
    if (typeof served !== 'string' || served === '') return;
    const station = this.stations.get(served);
    const p = station ? this.adopt(entity, station) : undefined;
    if (!station || !p) {
      this.unadopted.add(entity.id);
      return;
    }
    const at = this.fittedOf(entity.id);
    if (!at) return;
    if (!this.holdPiece(p, at)) {
      this.loosen(p);
      return;
    }
    this.deriveSetup(station);
    this.syncSetupReady(station);
    this.changed(station);
  }

  /** What a placed piece is (spawned or not, a part on a board), by its entity id. */
  private placedPiece(
    id: string,
  ):
    | { readonly station: Station; readonly piece: string; readonly material: string | null }
    | undefined {
    return this.pieces.get(id) ?? this.placed.get(id);
  }

  /** Whether piece `piece` of `station` is placed for it (spawned or not: on a shelf, a board). */
  private isPlaced(station: Station, piece: string): boolean {
    for (const p of this.placed.values())
      if (p.station === station && p.piece === piece) return true;
    return false;
  }

  /**
   * The index on `state` (the station's board as last read) of the part that is piece `piece` of
   * `station` there (Phase N4: whichever station it was placed for), or -1.
   */
  private partIndexOf(station: Station, state: BoardState, piece: string): number {
    const roles = this.wired.get(station.id)?.roles;
    for (let i = 0; i < state.parts.length; i++) {
      if (roles?.[i]?.piece === piece) return i;
    }
    return -1;
  }

  /** Whether a wiring step (`connect`, `switch`) is done now: the circuit has its piece there. */
  private wiredNow(station: Station, step: SetupStep): boolean {
    const w = this.wired.get(station.id);
    const loop = w?.loop;
    const state = w?.board ? this.deps.circuits?.board(w.board)?.state : undefined;
    if (!w || !loop || !state) return false;
    const c = step.connect;
    if (c?.as === 'load') return w.loadOk;
    const index = this.partIndexOf(station, state, step.place);
    // Phase N4: a cell as the loop's source; a voltmeter across the source's terminals.
    if (c?.as === 'source') return index >= 0 && loop.source === index;
    const across = c?.of === 'source' ? loop.acrossSource : loop.across;
    const forward = (c?.as === 'across' ? across : loop.series).get(index);
    return forward !== undefined && (c?.polarity !== true || forward);
  }

  /** The id of a piece wired where its step says now (a meter, a resistor of the load), or null. */
  private wiredId(station: Station, piece: string): string | null {
    const w = this.wired.get(station.id);
    const state = w?.board ? this.deps.circuits?.board(w.board)?.state : undefined;
    if (!state) return null;
    for (const s of applying(station)) {
      if (s.place !== piece || s.by === undefined || !WIRING.includes(s.by)) continue;
      if (!this.wiredNow(station, s)) continue;
      const index = this.partIndexOf(station, state, piece);
      return state.parts[index]?.id ?? null;
    }
    return null;
  }

  /** The station with a circuit whose board is entity `boardId`, if any. */
  private stationOfBoard(boardId: string): Station | undefined {
    const p = this.pieces.get(boardId);
    const circuit = p?.station.session.definition.workspace?.circuit;
    return p && circuit?.board === p.piece ? p.station : undefined;
  }

  /**
   * A board changed (the circuit system): its station reads it again; the switch that is RUN
   * closed by hand runs (after a finished run, steadied first: RESET), opened while it runs stops.
   */
  private circuitChanged({ boardId, cause }: GameEvents['CircuitChanged']): void {
    if (this.syncing) return;
    const station = this.stationOfBoard(boardId);
    if (!station) return;
    const was = this.wired.get(station.id)?.closed ?? false;
    this.syncCircuit(station);
    const now = this.wired.get(station.id)?.closed ?? false;
    if (cause !== 'remote' && was !== now) {
      if (now) this.switchClosed(station, boardId);
      else if (station.session.state === 'running') {
        this.deps.experiments.stop(station.id);
        // Stopped halfway, a capacitor keeps what it was charged to (Phase N4).
        this.syncCharge(station, true);
      }
    }
    this.changed(station);
  }

  /** The switch closed by hand: RUN, or why not (the switch stays closed: the circuit's own). */
  private switchClosed(station: Station, boardId: string): void {
    const session = station.session;
    if (session.run && session.state !== 'running') this.reset(station);
    const reason = this.lockOf(station.id, 'run') ?? this.runBlock(station, true);
    if (reason) {
      this.deps.events.publish('ActionBlocked', { entityId: boardId, actionId: 'run', reason });
      return;
    }
    this.run(station);
  }

  /**
   * Why an action on a station's board is refused now (the circuit system asks; its own checks —
   * a short, a fuse, heat — stay its own), or null: while the run goes only the switch that is RUN
   * is worked (opened: STOP); nothing is built on a board off its work position; no lead is drawn
   * before the leads are there.
   */
  circuitBlock(
    boardId: string,
    actionId: string,
    part: { readonly id: string } | null,
  ): string | null {
    const station = this.stationOfBoard(boardId);
    const circuit = station?.session.definition.workspace?.circuit;
    if (!station || !circuit) return null;
    const { texts } = this.deps;
    const lock = this.lockOf(station.id, 'set');
    if (lock) return lock;
    if (station.session.state === 'running') {
      const sw = this.trigger(station);
      // The part as it is at this station (Phase N4: another station's switch serves it too).
      const w = this.wired.get(station.id);
      const state = w?.board ? this.deps.circuits?.board(w.board)?.state : undefined;
      const index = part && state ? state.parts.findIndex((p) => p.id === part.id) : -1;
      return actionId === 'work' && sw && w?.roles[index]?.piece === sw.place
        ? null
        : texts.ui('station.running', 'The run is in progress.');
    }
    const building = actionId === 'plug-in' || actionId === 'lead' || actionId === 'work';
    const board = this.stationPiece(station, circuit.board);
    if (building && board && !this.entityOfPiece(station, circuit.board)) {
      const step = this.mountingStep(board);
      return step
        ? texts.of(step, 'refusal')
        : texts.ui('station.boardFirst', 'Put the board on its work position first.');
    }
    if (
      actionId === 'lead' &&
      circuit.leads !== undefined &&
      !this.assembled(station, circuit.leads)
    ) {
      // The leads in the world or still on their shelf (Phase N2: a piece in stock is no entity).
      const step = this.isPlaced(station, circuit.leads)
        ? this.mountingStep({ station, piece: circuit.leads, material: null })
        : undefined;
      return step
        ? texts.of(step, 'refusal')
        : texts.ui('station.leadsFirst', 'Bring the leads first.');
    }
    return null;
  }

  // ---- end Phase N2 engine --------------------------------------------------------------------

  // ---- rules --------------------------------------------------------------------------------

  private guard(entity: WorldEntity | null, actionId: string, pressed: boolean): string | null {
    if (!entity) return null;
    const { texts } = this.deps;
    if (actionId === 'grab') {
      // D2: the launcher is carried anywhere — empty, and not while its ball flies.
      const own = this.stations.get(entity.id);
      if (own?.kind === 'launcher') {
        if (this.loadedBall(own)) {
          return texts.ui('station.unloadFirst', 'Take the ball out of the launcher first.');
        }
        if (own.session.state === 'running' || own.flying) {
          return texts.ui('station.waitForRun', 'Wait until the run has finished.');
        }
      }
      // Phase N7: a portable apparatus is carried with what is fitted on it, never while it runs.
      const carry = own && entity.item.portable ? this.carryBlock(own) : null;
      if (carry) return carry;
      for (const station of this.stations.values()) {
        if (station.kind !== 'launcher' || station.projectile !== entity || !station.driven) {
          continue;
        }
        if (station.flying) return texts.ui('station.inFlight', 'It is in flight.');
        return this.loadedBall(station) === entity
          ? texts.ui('station.loaded', 'It is loaded: take it out of the launcher first.')
          : texts.ui('station.resetToReload', 'Press RESET to put it back into the launcher.');
      }
      if (this.clampOf(entity.id) !== null) {
        return texts.ui('station.unclampFirst', 'Take it out of the clamp first.');
      }
      if (this.fittedOf(entity.id) !== null) {
        return texts.ui('station.detachFirst', 'It is fitted: take it off first.');
      }
      // The vessel a run is filling stays where it is until the run has ended.
      const b = this.bound.get(entity.id);
      return b &&
        this.vessels.get(b.station.id) === entity.id &&
        b.station.session.state === 'running'
        ? texts.ui('station.waitForRun', 'Wait until the run has finished.')
        : null;
    }
    if (actionId === 'rotate') {
      // Phase N7: an apparatus turned where it stands (the wheel), never while it runs.
      const own = this.stations.get(entity.id);
      return own ? this.runningBlock(own) : null;
    }
    switch (actionId) {
      case 'fill':
      case 'deliver':
      case 'drops':
      case 'stopper':
      case 'unstopper':
      case 'clamp':
      case 'raise-clamp':
      case 'lower-clamp':
      case 'unclamp':
      case 'open-tap':
      case 'close-tap':
      case 'record':
        return this.containerBlock(entity, actionId);
      case 'attach':
      case 'detach':
      case 'turn-up':
      case 'turn-down':
      case 'catch':
      case 'steady':
      case 'trigger':
      case 'switch-on':
      case 'switch-off':
      case 'release':
      case 'finish':
        return this.pieceBlock(entity, actionId, pressed);
    }
    const station = this.stationFor(entity);
    if (!station) return null;
    switch (actionId) {
      case 'load':
      case 'run':
      case 'stop':
      case 'reset':
      case 'clear':
      case 'open-workspace':
        return (
          this.lockOf(station.id, actionId) ??
          this.refusalAt(station, actionId, undefined, undefined, pressed)
        );
      case 'raise':
      case 'lower':
        return (
          this.lockOf(station.id, 'adjust') ??
          this.refusalAt(
            station,
            'adjust',
            String(entity.params.parameter),
            actionId === 'raise' ? 1 : -1,
            pressed,
          )
        );
      case 'view-results':
        return this.refusalAt(station, 'view', undefined, undefined, pressed);
      default:
        return null;
    }
  }

  /**
   * Why RUN is refused now, or null; `pressed`: by the player (`perform`), not a prompt or view.
   * A workspace's setup comes first: RUN waits for the next before-run step.
   */
  private runBlock(station: Station, pressed = false): string | null {
    const { texts } = this.deps;
    const state = station.session.state;
    const pending = state === 'idle' || state === 'configured' ? this.pendingSetup(station) : null;
    if (pending) return texts.of(pending, 'refusal');
    switch (state) {
      case 'idle':
        return station.kind === 'launcher'
          ? texts.ui('station.loadFirst', 'Load a projectile ball into the launcher first.')
          : texts.ui('station.notReady', 'The apparatus is not ready.');
      case 'running':
        return texts.ui('station.running', 'The run is in progress.');
      case 'stopped':
      case 'completed':
        return texts.ui('station.resetFirst', 'Press RESET before the next run.');
      case 'configured':
        return this.unsummed(station) ?? this.theoryBlock(station, pressed);
    }
  }

  /** Why the model or the room refuses a run of the settings now (the 'configured' state), or null. */
  private theoryBlock(station: Station, pressed: boolean): string | null {
    const apparatus = this.apparatus(station);
    const theory = station.session.prediction(apparatus);
    if (theory.ok) {
      return this.limits(station)(station.session.inputs(apparatus), theory.value ?? {});
    }
    // The player reads why; the log keeps the model's own words, once per RUN pressed.
    if (pressed) this.deps.log.warn(`${station.id}: ${theory.error}`);
    // Phase N8d: refused because of how the hand set the apparatus up (a lead out, in the wrong
    // post, crossed: an input away from its initial condition), not because of a dial.
    const { initialConditions, workspace } = station.session.definition;
    const built = Object.entries(apparatus).some(
      ([id, v]) => id in initialConditions && initialConditions[id] !== v,
    );
    if (built) {
      const reason = modelRefusalReason(theory.error);
      if (reason !== '') {
        return this.deps.texts.ui(
          'station.cannotRunReason',
          'The apparatus as it is set up cannot run: {reason}',
          { reason },
        );
      }
      if (workspace?.circuit) {
        return this.deps.texts.ui(
          'station.cannotRunAsBuilt',
          'The circuit as it stands cannot run: a lead is out, in the wrong post or crossed, or the capacitor is still charged to the supply’s voltage (see the notices).',
        );
      }
      // The same for any apparatus: a piece fitted the wrong way round or off its place, a zero
      // not set — the station's notices name which (Phase N8d), never "change a dial".
      return this.deps.texts.ui(
        'station.cannotRunSetUp',
        'The apparatus as it is set up cannot run: a piece is fitted wrong or off its mark (see the notices).',
      );
    }
    // Worked by hand (N8d), its settings are the apparatus itself (a block, a mass hung, a gate
    // slid, a knob): no dial to name.
    if (this.physical(station)) {
      return this.deps.texts.ui(
        'station.cannotRunByHand',
        'The model does not cover these settings: change one of them on the apparatus.',
      );
    }
    return this.deps.texts.ui(
      'station.cannotRun',
      'The model does not cover these settings: change a dial.',
    );
  }

  /**
   * Why a run started now would be refused, taking a finished run as reset first (a generator
   * switched on again, Phase N3): asks without changing anything.
   */
  private startBlock(station: Station, pressed: boolean): string | null {
    const state = station.session.state;
    if (state !== 'stopped' && state !== 'completed') return this.runBlock(station, pressed);
    const pending = this.pendingSetup(station);
    if (pending) return this.deps.texts.of(pending, 'refusal');
    return this.unsummed(station) ?? this.theoryBlock(station, pressed);
  }

  /**
   * Why what hangs is no load of the model's (Phase N3): masses added up whose sum is not the
   * setting of their parameter — on the way to one (`anyOrder`), or left so by one taken off. The
   * run never goes with a setting that is not what hangs.
   */
  private unsummed(station: Station): string | null {
    for (const step of applying(station)) {
      const parameter = step.sums?.parameter;
      if (parameter === undefined) continue;
      const sum = this.summed(station, parameter);
      if (sum <= 0) continue;
      const session = station.session;
      if (session.settingFor(parameter, sum) === session.parameters[parameter]) continue;
      const p = session.parameter(parameter);
      return this.deps.texts.ui(
        'station.unsummed',
        'What hangs adds up to {sum} {unit}: no setting of {quantity}. Hang or take off masses until it is one.',
        {
          sum: Math.round(sum * 1e9) / 1e9,
          unit: p?.unit ?? '',
          quantity: p ? (p.symbol ?? this.deps.texts.of(p, 'label')) : parameter,
        },
      );
    }
    return null;
  }

  /** Why one dial click on parameter `id` is refused now, or null. */
  private dialBlock(station: Station, id: string | undefined, direction: 1 | -1): string | null {
    const session = station.session;
    const { texts } = this.deps;
    if (session.state === 'running') {
      return texts.ui('station.stopFirst', 'Stop the run before changing its parameters.');
    }
    const p = id === undefined ? undefined : session.parameter(id);
    const value = p && session.parameters[p.id];
    if (!p || value === undefined) return this.noSetting();
    if (session.nextValue(p.id, direction) !== value) return null;
    const at = { quantity: p.symbol ?? texts.of(p, 'label'), value, unit: p.unit };
    return direction > 0
      ? texts.ui('station.atMaximum', '{quantity} is already at its maximum: {value} {unit}.', at)
      : texts.ui('station.atMinimum', '{quantity} is already at its minimum: {value} {unit}.', at);
  }

  /** Why setting parameter `id` to `value` is refused now: only presets or step-grid values. */
  private setBlock(station: Station, id: string | undefined, value: number): string | null {
    const session = station.session;
    const { texts } = this.deps;
    if (session.state === 'running') {
      return texts.ui('station.stopFirst', 'Stop the run before changing its parameters.');
    }
    const p = id === undefined ? undefined : session.parameter(id);
    if (!p) return this.noSetting();
    if (session.accepts(p.id, value) && !this.locked(station, p.id, value)) return null;
    if (session.accepts(p.id, value)) {
      return texts.ui(
        'station.settingLocked',
        '{quantity} is already fixed by a finished step: clear the bench to change it.',
        { quantity: p.symbol ?? texts.of(p, 'label') },
      );
    }
    return texts.ui('station.notASetting', '{quantity} cannot be set to {value}.', {
      quantity: p.symbol ?? texts.of(p, 'label'),
      value: `${value} ${p.unit}`.trim(),
    });
  }

  /**
   * Whether a finished step that still applies named parameter `id` in its `locks` (and `value`
   * would change it). `clear` starts the steps over, so it unlocks them.
   */
  private locked(station: Station, id: string, value: number): boolean {
    if (station.session.parameters[id] === value) return false;
    return applying(station).some(
      (step) => step.locks?.includes(id) && this.setupDone(station, step.id),
    );
  }

  /** Why setup step `id` cannot be done now (`setupGate.ts`), or null. */
  private setupBlock(station: Station, id: string): string | null {
    const { texts } = this.deps;
    const refusal = setupRefusal(
      applying(station),
      id,
      (step) => this.setupDone(station, step),
      station.session.state === 'completed',
    );
    switch (refusal?.kind) {
      case undefined:
        return null;
      case 'unknown':
        return texts.ui('station.noSuchStep', 'There is no such step at this apparatus.');
      case 'done':
        return texts.ui('station.stepDone', 'That step is already done.');
      case 'waits':
        return texts.of(refusal.step, 'refusal');
      case 'needs-run':
        return texts.ui('station.runFirst', 'Complete a run first.');
    }
  }

  private noSetting(): string {
    return this.deps.texts.ui('station.noSetting', 'This apparatus has no such setting.');
  }

  private noWorkspace(): string {
    return this.deps.texts.ui('station.noWorkspace', 'This apparatus has no workspace.');
  }

  /**
   * What the room and the apparatus allow beyond the parameter ranges, with the reason: a shot
   * must land inside the lane and stay below the ceiling; a pendulum must swing, clear the floor
   * and stay clear of the walls; a dropped ball starts no higher than its tower's clamp reaches —
   * the ideal models have no walls, so such runs are refused.
   */
  private limits(station: Station): RunCheck {
    const { texts } = this.deps;
    if (station.kind === 'bench') return () => null;
    if (station.kind === 'spring') {
      // Hooke's law holds only while the spring stays elastic and stretched: no run whose swing
      // could pass the elastic limit or take the spring shorter than its natural length.
      return (_inputs, theory) => {
        const peak = theory.peak ?? 0;
        const lowest = theory.lowest ?? 0;
        if (peak > station.elasticLimit) {
          return texts.ui(
            'station.beyondElastic',
            'This load is beyond the elastic limit of the spring: let go, the mass could stretch it to {peak} m ({extension} m at rest), more than the {limit} m it can take. Lower m or y₀, or use a stiffer spring.',
            {
              peak: peak.toFixed(2),
              extension: (theory.extension ?? 0).toFixed(2),
              limit: station.elasticLimit.toFixed(2),
            },
          );
        }
        return lowest < 0
          ? texts.ui(
              'station.springSlack',
              'Too far for this load: at rest the spring stretches {extension} m, so a swing of {swing} m could take it shorter than its natural length, which this model does not cover. Choose a smaller y₀ or a heavier mass.',
              {
                extension: (theory.extension ?? 0).toFixed(3),
                swing: ((theory.peak ?? 0) - (theory.extension ?? 0)).toFixed(3),
              },
            )
          : null;
      };
    }
    if (station.kind === 'drop') {
      return (inputs) =>
        (inputs.height ?? 0) > station.highest
          ? texts.ui(
              'station.towerTooHigh',
              'Too high: this tower releases from up to {highest} m. Lower h.',
              { highest: station.highest.toFixed(2) },
            )
          : null;
    }
    // D2: no shot is refused for its range: what it meets on the way bounces it (a red note).
    if (station.kind === 'launcher') return () => null;
    return (inputs, theory) => {
      const amplitude = theory.amplitude ?? 0;
      const length = inputs.length ?? 0;
      const r = station.bobRadius;
      if (amplitude < 1e-6) {
        return texts.ui(
          'station.noAngle',
          'Set a release angle: at 0° the pendulum just hangs there.',
        );
      }
      if (!Number.isFinite(theory.period ?? NaN)) {
        return texts.ui('station.overTheTop', 'It would swing over the top: lower θ₀.');
      }
      const longest = station.pivotHeight - FLOOR_GAP - r;
      if (length > longest) {
        return texts.ui(
          'station.tooLong',
          'Too long: the bob would hit the floor. This stand takes L up to {longest} m.',
          { longest: longest.toFixed(2) },
        );
      }
      const out = length * Math.sin(Math.min(amplitude, Math.PI / 2)) + r;
      if (out > station.reach) {
        return texts.ui(
          'station.tooWide',
          'Too wide: the bob would swing {out} m out, beyond the {reach} m free on each side. Shorten L or lower θ₀.',
          { out: out.toFixed(1), reach: station.reach.toFixed(1) },
        );
      }
      return null;
    };
  }

  // ---- helpers ------------------------------------------------------------------------------

  /**
   * Inputs the apparatus supplies: the launch height, the bob's mass, or the spring's natural
   * length (a tower, a bench: none).
   */
  private apparatus(station: Station): Record<string, number> {
    return this.asSetUp(station, this.ownInputs(station));
  }

  private ownInputs(station: Station): Record<string, number> {
    if (station.kind === 'drop' || station.kind === 'bench') return {};
    if (station.kind === 'spring') return { naturalLength: station.naturalLength };
    if (station.kind === 'pendulum') return { mass: station.bobMass };
    const ball = this.loadedBall(station) ?? station.projectile;
    return { height: this.launchHeight(station, this.radiusOf(ball)) };
  }

  /**
   * Phase N8b — wrong setups run physically wrong: the model inputs `out` gets from the apparatus
   * as the hand set it up (by hand only; a desk station has every part as it should be). An
   * adjustment that says what it shifts (`adjust.shifts`): its input plus the piece's slide or turn
   * × `per` (a tilt, a gate off its mark, a needle off 0, a protractor's 0 off the string). A piece
   * fitted wrong whose fit says what that does (`fit.mistake`): its input set so. A finishing
   * action that feeds an input (`finish[i].input`): 1 done, −1 done the wrong way, 0 not done
   * (only while its piece is fitted). Everything comes from data: no branch on an experiment.
   * Allocates (on RUN, the theory, a change), never per frame.
   */
  private asSetUp(station: Station, out: Record<string, number>): Record<string, number> {
    if (!this.physical(station)) return out;
    const base = station.session.inputs(out);
    const { entityStates } = this.deps;
    for (const step of applying(station)) {
      const adjust = step.adjust;
      if (step.by === 'adjust' && adjust?.shifts) {
        const id = this.assembledId(station, step.place);
        const value = id === null ? undefined : entityStates.get(id, adjust.of);
        if (typeof value === 'number') {
          const input = adjust.shifts.input;
          out[input] = (out[input] ?? base[input] ?? 0) + value * adjust.shifts.per;
        }
      }
      const fit = step.fit;
      if (!fit || step.by === undefined || !MOUNTING.includes(step.by)) continue;
      const entity = this.entityOfPiece(station, step.place);
      const state = entity ? this.fitState(entity.id) : null;
      if (!state) continue;
      if (state.mistake && fit.mistake) out[fit.mistake.input] = fit.mistake.value;
      const done = fit.finish.length - state.left;
      fit.finish.forEach((action, i) => {
        if (action.input === undefined) return;
        out[action.input] = i >= done ? 0 : state.wrong.includes(action) ? -1 : 1;
      });
    }
    return out;
  }

  /**
   * Phase N8b: how much the adjustments of `station` that shift model input `input` add to it now
   * (`adjust.shifts`; their pieces fitted), 0 for none — read where a view draws what the hand set
   * (a bob drawn aside to the angle really set). Allocates nothing.
   */
  private shiftOf(station: Station, input: string): number {
    if (!this.physical(station)) return 0;
    let sum = 0;
    for (const step of stepsOf(station)) {
      const adjust = step.adjust;
      if (step.by !== 'adjust' || adjust?.shifts?.input !== input) continue;
      const entity = this.entityOfPiece(station, step.place);
      const value = entity ? this.deps.entityStates.get(entity.id, adjust.of) : undefined;
      if (typeof value === 'number') sum += value * adjust.shifts.per;
    }
    return sum;
  }

  /** Launch height of the ball's lowest point above the launcher's foot (D2: wherever it stands). */
  private launchHeight(station: LauncherStation, radius: number): number {
    return station.rise - radius;
  }

  /** Model coordinates → world: x along the launch direction, y above the foot (lowest point). */
  private placeAt(station: LauncherStation, ball: WorldEntity, x: number, y: number): void {
    toWorld(station, this.radiusOf(ball), x, y, ball.pose.position);
  }

  private radiusOf(ball: WorldEntity | null): number {
    return ball ? ball.item.visual.size[1] / 2 : 0;
  }

  private accepts(station: LauncherStation): string {
    const accepts = station.entity.params.accepts;
    return typeof accepts === 'string' ? accepts : 'projectile';
  }

  private loadedBall(station: LauncherStation): WorldEntity | null {
    const id = this.deps.entityStates.get(station.id, 'loaded');
    return typeof id === 'string' && id !== '' && station.projectile?.id === id
      ? station.projectile
      : null;
  }

  /** The station an entity belongs to: the apparatus itself, or a control naming it. */
  private stationFor(entity: WorldEntity): Station | undefined {
    const own = this.stations.get(entity.id);
    if (own) return own;
    // A piece: the station it serves now (its own, or the one it is fitted for: Phase N3).
    const piece = this.pieces.get(entity.id);
    if (piece) return piece.station;
    const placement = entity.params.station;
    return typeof placement === 'string'
      ? this.stations.get(`${entity.roomId}/${placement}`)
      : undefined;
  }

  private mark(station: Station, milestone: string): void {
    let done = this.progress.get(station.id);
    if (!done) this.progress.set(station.id, (done = new Set()));
    if (done.has(milestone)) return;
    done.add(milestone);
    // A milestone the experiment's guide ticks a step by (a note, a setting) is an entity state the
    // task system reads.
    if (guideMilestonesOf(station.session.definition).has(milestone)) {
      this.deps.entityStates.set(station.id, `milestone.${milestone}`, true);
    }
    this.changed(station);
  }

  /** Mirrors the state for instruments (entity state) and tells views to refresh. */
  private changed(station: Station): void {
    // A burette's tap runs the run: the reading can be recorded while that run is in progress.
    const running = station.session.state === 'running' && this.vessels.has(station.id);
    for (const b of this.bound.values()) {
      if (b.station === station && b.container.tap) {
        this.deps.entityStates.set(b.entity.id, 'run', running);
      }
    }
    this.deps.entityStates.set(station.id, 'state', station.session.state);
    this.syncTrigger(station);
    // A by-hand launcher's speed knob is drawn where its setting is (Phase N3).
    if (station.kind === 'launcher' && station.entity.item.launcher?.controls) {
      this.deps.entityStates.set(station.id, 'knob', this.launcherValue(station, 'knob'));
    }
    if (station.kind === 'spring') this.refreshSpring(station);
    this.refreshPower(station);
    this.refreshPieces(station);
    this.deps.events.publish('ExperimentStationChanged', { stationId: station.id });
  }

  /** A physical bench's pieces as its rig draws them, refreshed in place (`BenchPose.piece`). */
  private refreshPieces(station: Station): void {
    const states = this.pieceStates.get(station.id);
    if (!states) return;
    const { entityStates } = this.deps;
    for (const { id } of station.session.definition.workspace?.pieces ?? []) {
      let state = states.get(id);
      if (!state) states.set(id, (state = { fitted: false, slide: 0, turn: 0 }));
      const entity = this.entityOfPiece(station, id);
      const slide = entity ? entityStates.get(entity.id, 'slide') : undefined;
      const turn = entity ? entityStates.get(entity.id, 'turn') : undefined;
      state.fitted = this.assembled(station, id);
      state.slide = typeof slide === 'number' ? slide : 0;
      state.turn = typeof turn === 'number' ? turn : 0;
      const quarter = entity ? entityStates.get(entity.id, FIT_TURN_KEY) : undefined;
      state.quarter = state.fitted && typeof quarter === 'number' ? quarter : 0;
      state.mistaken =
        state.fitted && entity ? entityStates.get(entity.id, FIT_KEY) === 'socket' : false;
    }
  }

  /**
   * The step to do now: the first one not done, but never one left behind — a step before the run
   * once a run was started, the board to read once anything after it is done, the results of a run
   * that is gone. An experiment completed in an earlier session (a Continue) has none left.
   */
  private nextStep(station: Station, checklist: readonly ChecklistStep[]): number {
    const { run, definition } = station.session;
    const steps = definition.procedure;
    const done = this.progress.get(station.id);
    const completed = done?.has('completed') ?? false;
    if (!run && !completed && this.deps.entityStates.get(station.id, RESTARTED) !== true) {
      const before = this.deps.state.progression.completedExperiments;
      if (before.includes(definition.id)) return steps.length;
    }
    const from = run || completed ? steps.findIndex((s) => s.done.kind === 'completed') : 0;
    const next = steps.findIndex(({ done: { kind } }, i) => {
      if (i < from || checklist[i]?.done) return false;
      if (kind === 'inspected') return !checklist.some((step, at) => at > i && step.done);
      return kind !== 'viewed' || run !== null || !completed;
    });
    return next < 0 ? steps.length : next;
  }

  private describe(station: Station): StationView {
    const done = this.progress.get(station.id);
    const running = station.session.state === 'running';
    const checklist = station.session.definition.procedure.map((step) => ({
      instruction: this.deps.texts.of(step, 'instruction'),
      done:
        (done?.has(milestoneKey(step.done)) ?? false) &&
        // A run in progress has still to end and to be read, whatever an earlier one did.
        !(running && (step.done.kind === 'completed' || step.done.kind === 'viewed')),
    }));
    const definition = station.session.definition;
    const physical = this.physical(station);
    const assembled = physical
      ? (definition.workspace?.pieces ?? [])
          .filter((p) => this.assembled(station, p.id))
          .map((p) => p.id)
      : [];
    const base = {
      id: station.id,
      definition,
      session: station.session,
      checklist,
      next: this.nextStep(station, checklist),
      runBlock: this.runBlock(station),
      setup: applying(station).map((step) => ({ step, done: this.setupDone(station, step.id) })),
      assembled,
      offered: offered(definition, (piece) => !physical || assembled.includes(piece)),
      notices: [
        ...this.offAdjustments(station).map((step) =>
          step.adjust ? this.deps.texts.of(step.adjust, 'notice') : '',
        ),
        ...this.fitNotices(station),
      ],
    };
    if (station.kind === 'pendulum') {
      return { ...base, kind: 'pendulum', bobRadius: station.bobRadius };
    }
    if (station.kind === 'drop') return { ...base, kind: 'drop', ballRadius: station.ballRadius };
    if (station.kind === 'bench') {
      return { ...base, kind: 'bench', model: station.model, pose: station.pose };
    }
    if (station.kind === 'spring') {
      const { naturalLength, elasticLimit, session } = station;
      if (this.assembledByHand(station)) {
        const hung = {
          spring: station.springOn,
          hanger: station.hangerOn,
          rule: station.ruleAt,
          ruleQuarter: station.ruleQuarter,
        };
        const held = this.springHeld(station);
        return { ...base, kind: 'spring', naturalLength, elasticLimit, held, hung };
      }
      const held = session.predict(this.apparatus(station))?.start ?? 0;
      return { ...base, kind: 'spring', naturalLength, elasticLimit, held };
    }
    const radius = this.radiusOf(station.projectile);
    return {
      ...base,
      kind: 'launcher',
      launch: station.launch,
      direction: station.direction,
      base: station.base,
      radius,
      loaded: this.loadedBall(station) !== null,
      toWorld: (x, y, out) => toWorld(station, radius, x, y, out),
      followedUntil: station.leftAt,
      landing: station.landing,
    };
  }
}

/** Whether a mount holds a moving/animated part that should stay without a static collider. */
function isMovingMount(holderItemId: string, mountId: string): boolean {
  if (holderItemId === 'incline-ramp' || holderItemId === 'force-board') return true;
  if (holderItemId === 'lever-balance' && (mountId === 'bar' || mountId === 'bar-hole'))
    return true;
  if (holderItemId === 'ac-generator' && mountId === 'axle') return true;
  if (holderItemId === 'whirling-apparatus' && mountId === 'string') return true;
  if (holderItemId === 'induction-coil' && mountId === 'carriage') return true;
  if (holderItemId === 'buoyancy-rig' && mountId === 'carriage') return true;
  if (holderItemId === 'pressure-tank' && mountId === 'probe') return true;
  if (holderItemId === 'ripple-tank-bench' && mountId === 'probe') return true;
  if (holderItemId === 'air-track' && (mountId === 'glider-a' || mountId === 'glider-b'))
    return true;
  if (holderItemId === 'air-track-pulley' && mountId === 'glider') return true;
  if (holderItemId === 'energy-track' && mountId === 'cart') return true;
  if (holderItemId === 'atwood-pulley' && mountId === 'string') return true;
  // The mass hanger on a string's loop (air track, standing wave) and the riders on it hang free
  // and fall with the run: never solid on the apparatus (made solid there, the hanger by the
  // bench's end pressed into the bench and lifted the whole track, e2e newton 2026-12-07).
  if (holderItemId === 'track-string' && mountId === 'hook') return true;
  if (holderItemId === 'resonance-rig' && mountId === 'arm') return true;
  if (holderItemId === 'pendulum-chuck' && mountId === 'string') return true;
  if (holderItemId === 'spring-stand' && mountId === 'spring') return true;
  if (holderItemId.startsWith('gas-syringe') && mountId === 'piston') return true;
  return false;
}

/** Whether a piece's `mount` state is "<holderId>/<mountId>" (allocation-free). */
function mountedOn(at: EntityStateValue | undefined, holderId: string, mountId: string): boolean {
  return (
    typeof at === 'string' &&
    at.length === holderId.length + 1 + mountId.length &&
    at.startsWith(holderId) &&
    at.charCodeAt(holderId.length) === 47 && // '/'
    at.endsWith(mountId)
  );
}

/** Whether room `roomId` is one of `rooms` (allocation-free). */
function inRooms(rooms: readonly RoomDefinition[], roomId: string): boolean {
  for (let i = 0; i < rooms.length; i++) if (rooms[i]?.id === roomId) return true;
  return false;
}

function toWorld(station: LauncherStation, radius: number, x: number, y: number, out: Vec3): Vec3 {
  out[0] = station.launch[0] + station.direction[0] * x;
  out[1] = station.base + radius + y;
  out[2] = station.launch[2] + station.direction[2] * x;
  return out;
}

const MODEL_REFUSAL_PREFIX = /^Model "[^"]*" refuses:\s*/;

/** The model's own refusal sentence, without `ExperimentSession.prediction`'s internal prefix. */
function modelRefusalReason(error: string): string {
  return error.replace(MODEL_REFUSAL_PREFIX, '').trim();
}
