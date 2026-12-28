import type { Quat, Vec3 } from '../core/math';
import type { CharacterDefinition } from '../gameplay/character';
import { type CarryPose, createCarryPose } from '../gameplay/player/carry';
import type { ContainerState } from '../simulation/liquid';
import type { EntityStateValue } from '../world/EntityStates';
import { NEW_GAME_S } from '../world/clock';

export type GamePhase = 'booting' | 'loading' | 'menu' | 'playing';

/** Runtime-only session data; never saved. */
export interface SessionState {
  phase: GamePhase;
  sceneId: string | null;
  /** Play paused (pause menu): every system is updated with dt 0, so nothing advances. */
  paused: boolean;
  /**
   * The station whose workspace is open (one at a time; `WorkspaceSystem` its only writer), null
   * or absent when none is: the player then stands still.
   */
  workspace?: string | null;
  /**
   * The Explain view open at a station (`ExplainSystem` its only writer), and the principle's step
   * shown; null or absent when none is: the player then stands still, as at a workspace.
   */
  explain?: { stationId: string; step: number } | null;
  /**
   * The test paper held up in front of the eyes to do or read (Phase Y-5, `PaperSystem` its only
   * writer), a paper id; null or absent when none is: the player then stands still.
   */
  paper?: string | null;
  /**
   * The assembly view open at a station (Phase N8a, `AssemblySystem` its only writer): the station,
   * and whether its completed model is shown instead of the close-up; null or absent when none is.
   * The player then stands still; the world goes on (a run started from the view runs).
   */
  assembly?: { stationId: string; completed: boolean } | null;
  /**
   * The piece whose inspect window is open (Phase N8a, `InspectSystem` its only writer): its
   * entity or stock-slot id; null or absent when none is. The player then stands still.
   */
  examine?: string | null;
  /**
   * The ray the hands aim along while a view gives that job to the mouse (Phase N8a: the assembly
   * view, `AssemblySystem` its only writer): from `origin` along the unit `dir`; `off` while the
   * pointer is on no 3D view (nothing is aimed at). Null or absent: the eye's own view.
   */
  aim?: { origin: Vec3; dir: Vec3; off: boolean } | null;
  /**
   * With the hands before the camera on, the unit direction to the thing just beside the view's own
   * ray that a fist takes (`InteractionSystem` its only writer); null or absent: straight ahead.
   */
  handAim?: Vec3 | null;
  /**
   * A conversation with a person of the world (`NpcSystem` its only writer, Phase Y): who, what
   * is shown — their greeting, their choices, their farewell — and which of their lines; null or
   * absent when none is: the player then stands still, as at a workspace.
   */
  conversation?: {
    npcId: string;
    stage: ConversationStage;
    line: number;
    /** The station being explained (Phase Y-2), when there is one. */
    stationId?: string;
    /** Opened because the player pressed a room's call button (owner, N11 2026-12-14). */
    called?: boolean;
  } | null;
}

/**
 * What a conversation shows: the greeting and the choices; a farewell; asking which simulation
 * to explain, talking while leading the way, giving up; a lecture at a station, the question after
 * it (the board) and thanks (Phase Y-2).
 */
export type ConversationStage =
  | 'greeting'
  | 'menu'
  | 'farewell'
  | 'ask'
  | 'waiting'
  | 'cancel'
  | 'lecture'
  | 'board'
  | 'thanks'
  | 'lesson'
  | 'lesson-end'
  | 'script';

export interface PlayerState {
  characterId: string | null;
  /** The player's own character, when the game is played as it (`CUSTOM_ID`); saved with it. */
  custom: CharacterDefinition | null;
  /** Feet position in metres. */
  position: Vec3;
  yaw: number;
  pitch: number;
  /** Derived from the character's height when a game starts. */
  eyeHeight: number;
  /**
   * How far (m) the eye has leaned in along the view (`gameplay/player/lean.ts`; 0 upright). The
   * PlayerSystem eases it; the renderer draws the eye there. Not saved.
   */
  lean: number;
  /**
   * How far (rad) the eyes look from `pitch` while an action shows the hands at work (the
   * ActionSystem's `glance`, eased by the PlayerSystem; the view and the head add it). Not saved.
   */
  glance: number;
  /** Body height (m) for the collision capsule, from the character. */
  height: number;
  roomId: string | null;
  /** Desired horizontal velocity (m/s) from input; the physics system turns it into motion. */
  moveIntent: Vec3;
  /** Standing on something, as reported by the physics character controller. */
  grounded: boolean;
  /**
   * A jump asked for (Space), kept until the physics' next step takes it (it jumps only from the
   * ground): at 300 frames a second most frames have no physics step to see a one-frame press.
   */
  jump: boolean;
  /** Item ids the player is wearing (lab coat, goggles, gloves, ...). Saved. */
  equipment: string[];
  /** What the player carries (InventorySystem is its only writer). Saved. */
  inventory: InventoryState;
  /** Sitting or lying on furniture (RestSystem), or null. Not saved. */
  rest: RestState | null;
  /** Getting up: the view eases from `from` back to the eye as `t` runs 0 → 1. Not saved. */
  rising: { from: Vec3; t: number } | null;
  /** Climbing onto or down from a bench/table (PlayerSystem + PhysicsSystem), or null. Not saved. */
  climb: ClimbState | null;
  /** The hand's swing and the load's effect on the body (CarrySystem). Not saved. */
  carry: CarryPose;
  /**
   * Braced on a bench run into, or fallen after slipping on a small round object, both at a run
   * (PlayerSystem; `gameplay/player/stumble.ts`), or null. Not saved. Optional: states made before
   * it (tests' fixtures) have none.
   */
  stumble?: StumbleState | null;
}

/**
 * A stumble (owner, 2026-12-08): run into a bench, the body pitches forward onto both hands on its
 * top and stands up again (`brace`); or a foot slips on a small round object and the player falls
 * backwards, stays down a moment, props up on the hands and stands (`fall`). Drawn only (the
 * capsule stays standing where physics has it; the view and the body are drawn from the pose).
 */
export interface StumbleState {
  kind: 'brace' | 'fall';
  /** Seconds since it began, and how long it lasts. */
  t: number;
  duration: number;
  /** The way the body faces (yaw): into the bench, or the way it ran when it slipped. */
  facing: number;
  /** How fast (m/s) it ran into the bench or onto the object. */
  speed: number;
  /** The bench, or the object slipped on. */
  entityId: string | null;
  /** Brace: the bench top's edge before the player (world) and its outward normal. */
  edge: Vec3;
  normal: Vec3;
  /** Fall: the free floor (m) behind, from the feet: a wall leaves the body sitting against it. */
  room: number;
}

/**
 * Climbing onto or down from a bench/table: kinematic path from `from` to `to` over `edge`,
 * stepped continuously by PhysicsSystem (no teleport) and animated in first and third person.
 */
export interface ClimbState {
  kind: 'up' | 'down';
  entityId: string;
  /** Start feet position (world, m). */
  from: Vec3;
  /** Target feet position (world, m). */
  to: Vec3;
  /** Point on the bench's top edge in front of the player (world, m). */
  edge: Vec3;
  /** Outward unit horizontal normal of the bench edge (from bench toward the floor side). */
  normal: Vec3;
  /** Yaw (rad) facing into the bench edge (or along descent direction). */
  facing: number;
  /** Progress 0 → 1. */
  t: number;
  /** Total climb duration (s). */
  duration: number;
  /** Started by ActionSystem (e.g. high knob): cancelled via ActionSystem/Esc, not walk keys. */
  byAction: boolean;
  /** Leading leg (-1 left, 1 right). */
  lead: -1 | 1;
}

/** Sitting or lying (Phase F-1): on what, where the view is drawn from, asleep. */
export interface RestState {
  entityId: string;
  kind: 'sit' | 'lie';
  /** The seat (or the middle of the mattress at the pillow) in the world. */
  at: Vec3;
  /**
   * Where the player stood (feet, world) as they sat or lay down. Physics holds the capsule at the
   * seat meanwhile and puts it back here as they get up; a save made meanwhile stands them here.
   */
  from: Vec3;
  /** Where the view is drawn from while resting. */
  eye: Vec3;
  /** The way the body faces (yaw). */
  facing: number;
  asleep: boolean;
  /** Seconds resting. */
  seconds: number;
}

/**
 * One inventory slot's content: instances of one item, each the entity id `<room>/<placement>`
 * it was placed as. Its count is `placements.length`; the last one comes out first.
 */
export interface InventoryStack {
  slot: number;
  item: string;
  placements: string[];
}

/** Stacks by slot (sorted, one per slot; slots 0–8 are the hotbar) and the selected hotbar slot. */
export interface InventoryState {
  stacks: InventoryStack[];
  selected: number;
}

/** Where an object stands in its own scene's coordinates (a moved container). */
export interface ObjectPose {
  position: Vec3;
  rotation: Quat;
}

export interface WorldState {
  /** Per-entity key/value state (open, active, ...), keyed by stable entity id. */
  entityStates: Record<string, Record<string, EntityStateValue>>;
  /**
   * What each physical-lab container holds (integer µL by material), keyed by entity id; made from
   * its placement on first attach. StationSystem is its only writer. Saved (v4).
   */
  containers: Record<string, ContainerState>;
  /**
   * Where containers moved off their placements stand (their scene's coordinates), applied when
   * they spawn; written when a save is captured or their scene goes. Saved (v4). Containers,
   * launchers, portable apparatus and pieces out of their store set down loose (ContainerSave).
   */
  objects: Record<string, ObjectPose>;
  /** The time of day, seconds into the game's 15-minute day (world/clock.ts). Saved (v9). */
  clockS: number;
}

/** Progress through one procedure: completed step ids (a prefix of its steps) and entry. */
export interface ProcedureProgress {
  completed: string[];
  entered: boolean;
}

/** Guided tasks (v5): the one being followed and its step, and those finished. Saved. */
export interface TaskProgress {
  active: { id: string; step: number } | null;
  done: string[];
}

/**
 * A test paper the hub's teacher wrote (Phase Y-5), carried in the inventory as an instance of the
 * `test-paper` item under its `id`. Its questions are fixed when it is written (bank ids, each
 * choice question's printed order); the answers are the player's: a printed option (0–3) or
 * each statement's true/false; `crossed` keeps what was circled before and crossed out (a choice
 * question: printed options; true/false: 2·statement + (true ? 1 : 0)). Marked once handed in.
 */
export interface PaperRecord {
  id: string;
  /** The teacher's numbering: Đề số n. */
  number: number;
  /** Who set it (an npc id): it is handed in to them. */
  teacher: string;
  request: {
    experiments: string[];
    count: number;
    types: ('choice' | 'true-false')[];
    levels: ('recognise' | 'understand' | 'apply' | 'analyse')[];
    seed: number;
  };
  items: { experiment: string; question: string; order: number[] }[];
  answers: (number | null | (boolean | null)[])[];
  crossed: number[][];
  /** Its mark (points of the most, out of 10), once handed in; null before. */
  marked: { points: number; max: number; score: number } | null;
  /** When it was written (`world.clockS` then). */
  writtenAtS: number;
}

/** A paper's mark, kept after the paper is thrown away (Phase Y-5). */
export interface ScoreRecord {
  paper: number;
  experiments: string[];
  points: number;
  max: number;
  score: number;
}

export interface ProgressionState {
  completedExperiments: string[];
  /** Keyed by procedure id. Saved. */
  procedures: Record<string, ProcedureProgress>;
  tasks: TaskProgress;
  /** Test papers the player has (v11), and the marks of every paper handed in. Saved. */
  papers: PaperRecord[];
  scores: ScoreRecord[];
  /** Calls made to each emergency squad (v12), by squad id. Saved. */
  calls: Record<string, number>;
  /**
   * The one-time hints the player has seen (owner's feedback 2026-12-04: the assembly view's coach,
   * once per save), by id. Saved (an optional field: older saves have seen none).
   */
  seen: string[];
}

/**
 * The single source of truth for mutable game data. Systems receive the root object and read
 * their section on access; sections are mutated in place, never replaced, so references held by
 * systems stay valid. New sections (time, NPCs, health, ...) are added here, then to the save
 * schema with a version bump.
 */
export interface GameState {
  session: SessionState;
  player: PlayerState;
  world: WorldState;
  progression: ProgressionState;
}

export const DEFAULT_EYE_HEIGHT = 1.6;
export const DEFAULT_HEIGHT = 1.7;

export function createGameState(): GameState {
  return {
    session: { phase: 'booting', sceneId: null, paused: false },
    player: {
      characterId: null,
      custom: null,
      position: [0, 0, 0],
      yaw: 0,
      pitch: 0,
      eyeHeight: DEFAULT_EYE_HEIGHT,
      lean: 0,
      glance: 0,
      rest: null,
      rising: null,
      climb: null,
      carry: createCarryPose(),
      stumble: null,
      height: DEFAULT_HEIGHT,
      roomId: null,
      moveIntent: [0, 0, 0],
      grounded: false,
      jump: false,
      equipment: [],
      inventory: { stacks: [], selected: 0 },
    },
    world: { entityStates: {}, containers: {}, objects: {}, clockS: NEW_GAME_S },
    progression: {
      completedExperiments: [],
      procedures: {},
      tasks: { active: null, done: [] },
      papers: [],
      scores: [],
      calls: {},
      seen: [],
    },
  };
}

/** Clears per-playthrough data in place (new game). */
export function resetPlaythrough(state: GameState): void {
  state.world.entityStates = {};
  state.world.containers = {};
  state.world.objects = {};
  state.world.clockS = NEW_GAME_S;
  state.progression.completedExperiments = [];
  state.progression.procedures = {};
  state.progression.tasks = { active: null, done: [] };
  state.progression.papers = [];
  state.progression.scores = [];
  state.progression.calls = {};
  state.progression.seen = [];
  state.player.equipment = [];
  state.player.inventory = { stacks: [], selected: 0 };
  state.player.roomId = null;
}
