import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Logger } from '../../core/Logger';
import { type Quat, rayBox, rotate, type Vec3 } from '../../core/math';
import type { Registry } from '../../core/Registry';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import { capacitorFault, type CapacitorFault } from '../../simulation/capacitorFault';
import { heatStep, lampWear, type HeatSpec } from '../../simulation/circuitHeat';
import { solveCircuit, type Solution } from '../../simulation/circuitSolver';
import type { EntityStates } from '../../world/EntityStates';
import type { RoomDefinition } from '../../world/definitions';
import { entityFromPlacement, type World, type WorldEntity } from '../../world/World';
import { CHARRED_KEY } from '../fire/FireSystem';
import { aimRay } from '../interaction/aim';
import { steadyTowards, type TwoHandSocket } from '../action/twoHand';
import type { InteractionAction, Interactable } from '../interaction/InteractionSystem';
import type { ItemDefinition } from '../item';
import {
  type BoardSpec,
  type BoardState,
  type MountedPart,
  type Origin,
  type Spot,
  edgeNodes,
  LEAD_OHMS,
  netlist,
  nextRange,
  type PartSpec,
  SWITCH_OHMS,
  nodeAt,
  partNodes,
  partCode,
  readBoard,
  spotAt,
  PART_AIM_HEIGHT,
  spotOf,
  type SpotCode,
} from './board';

/** The entity-state key a board's circuit is saved under (a JSON string: `BoardState`). */
export const CIRCUIT_KEY = 'circuit';
/** A part's entity state: damaged (burnt, blown, melted, dead) — it carries nothing on a board. */
export const BROKEN_KEY = 'broken';
/** A part's entity state: an electrolytic capacitor burst (its remains drawn so), with BROKEN_KEY. */
export const RUPTURED_KEY = 'ruptured';
/** How many times a board is solved again while capacitors break down one after another. */
const FAULT_PASSES = 4;
/** How far round a replaced board (m) the soot is cleaned off. */
const CLEAN_RADIUS = 1.5;
/** How far a rheostat's slider moves per press: a tenth of its track. */
const RHEOSTAT_STEP = 0.1;
/**
 * A lead heating (Phase E-2): 30 cm of 0.5 mm² copper in PVC — about 1.3 g of copper and 1 g of
 * PVC (≈ 1.4 J/K), cooled by air over its 1.9 × 10⁻³ m² (≈ 15 W/m²K: 35 K/W). Its PVC fumes past
 * about 150 °C and burns past about 320 °C; the copper melts at 1085 °C. Illustrative thresholds.
 */
export const LEAD_HEAT: HeatSpec = {
  capacity: 1.4,
  resistance: 35,
  smoke: 130,
  ignite: 300,
  fail: 1060,
};

/** What the circuit bench needs from the player's hands (the interaction system). */
export interface CircuitHands {
  readonly heldEntity: WorldEntity | null;
  grab(entity: WorldEntity): boolean;
  place(): WorldEntity | null;
}

export interface CircuitSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  entityStates: EntityStates;
  rooms: Registry<RoomDefinition>;
  items: Registry<ItemDefinition>;
  hands: CircuitHands;
  interaction: { register(target: Interactable): () => void };
  texts: Texts;
  log: Logger;
  /** How far the player reaches (m): config.player.reach. */
  reach: number;
  /** Whether a fire burns on an entity now (the fire system), for what may be done meanwhile. */
  burning?: (entityId: string) => boolean;
  /**
   * Why action `actionId` on a board (`part`: the mounted part aimed at, if any) is refused now by
   * another system's rule, or null (Phase N: a station's board while its run goes, or before the
   * board is on its work position). The circuit's own checks stay this system's.
   */
  guard?: (boardId: string, actionId: string, part: MountedPart | null) => string | null;
}

/**
 * A board that is also an object of its own (Phase N: a baseboard taken from a shelf, fitted on a
 * work position) is aimed at for its circuit by this target over its face (`<entity id>#board`);
 * its edges, a rim this wide (m), stay the object's own (taken by them).
 */
export const BOARD_TARGET = '#board';
const BOARD_RIM = 0.03;
/** How high (m) over such a board's face its target reaches: over the tallest part. */
const BOARD_REACH_UP = 0.1;

/** One board in the world: its layout, what is on it, the circuit solved, what the aim is on. */
export interface Board {
  readonly entity: WorldEntity;
  readonly spec: BoardSpec;
  state: BoardState;
  solution: Solution | null;
  origins: Origin[];
  /** What the player aims at on it now (none past reach or off its face). */
  aim: Spot | null;
  /** The aim's spot as a code (-1: none), to tell when it moves. */
  aimCode: SpotCode;
  /** Bitmask of action-scoped `aimBoxes` hit on the aimed mounted part (0: none). */
  aimPartMask: number;
  /** Where on its face [x, z] the aim is, while it is on it. */
  readonly aimAt: [number, number];
  /** Changes whenever what it holds or its circuit changes (views redraw then). */
  version: number;
  /** Each part's rise over the room (K) and, a lamp, the share of its life spent; by part. */
  partRise: number[];
  partWear: number[];
  /** Each lead's rise over the room (K), by lead. */
  wireRise: number[];
  /**
   * By mounted part: an electrolytic capacitor whose dielectric the circuit breaks down, and why
   * (`simulation/capacitorFault`), else null; found at each solve.
   */
  faults: (CapacitorFault | null)[];
  /** Which solver part each mounted part and lead is (−1: none, it carries nothing). */
  partOrigin: number[];
  wireOrigin: number[];
  /** A board that is an object of its own: its target's centre over its face (`BOARD_TARGET`). */
  readonly face: Vec3 | null;
}

/** A part's reading: the voltage across it (a to b), the current through it, the power it takes. */
export interface Reading {
  volts: number;
  amps: number;
  watts: number;
}

/** The supply's output (`CircuitSystem.supply`). */
export interface SupplyOutput {
  volts: number;
  amps: number;
  limited: boolean;
}

/**
 * The free circuit bench (Phú, Phase E-1): a board with a built-in supply, its parts taken from
 * the cabinet and plugged between neighbouring holes, joined by leads from hole to hole. This
 * system is its only rule authority: it decides what goes where, keeps the board's circuit in its
 * entity state (saved), solves it (`simulation/circuitSolver`) when it changes and gives each
 * part its reading. A part on a board is out of the world (its placement is not spawned:
 * `holds`), as a carried one is; taken off, it is the world object it was, in the hands.
 *
 * Aimed at with empty hands: a hole (or post) starts a lead, a second one ends it (F gives up);
 * a click on a hole takes its last lead off. On a part, E works it (a switch opens or closes, a
 * rheostat's slider goes up, G down; a cell, meter or capacitor is turned round, G turns a meter's
 * range switch, Phase N4), a click takes it off (E
 * too for a part with nothing to work). On the supply's panel E raises its voltage, G lowers it.
 * Holding a part, E plugs it in on the edge aimed at.
 */
export class CircuitSystem implements GameSystem {
  readonly id = 'circuit';
  private readonly boards = new Map<string, Board>();
  private readonly unregister = new Map<string, () => void>();
  private readonly subscriptions = new Disposables();
  /** A lead begun at a node of a board, waiting for its other end. */
  private pending: { boardId: string; node: number } | null = null;
  /**
   * A part the player's hands are plugging in (`plugSocket`, two-handed): the edge aimed at when E
   * was pressed, kept for the plug-in (the aim moves with the step up and the lean) until freed.
   */
  private keptPlug: {
    readonly part: string;
    readonly boardId: string;
    readonly edge: number;
  } | null = null;
  private readonly eye: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, 0];
  private readonly dir2: Vec3 = [0, 0, 0];
  /** Scratch vectors for mounted-part action-box ray tests (`aim`, no allocation). */
  private readonly localEye: Vec3 = [0, 0, 0];
  private readonly localDir: Vec3 = [0, 0, 0];
  private readonly boxAt: Vec3 = [0, 0, 0];
  private readonly boxHalf: Vec3 = [0, 0, 0];
  private readonly partQuat: Quat = [0, 0, 0, 1];
  private readonly scratch: Reading = { volts: 0, amps: 0, watts: 0 };
  /** Mounted ids by saved circuit string, so `holds` parses each saved board once. */
  private readonly mountedBy = new Map<string, Set<string>>();
  /**
   * Every id mounted on a board, saved or in the world (`holds`), made from `heldFrom` (the entity
   * states it was read from); null: to be made again. Before (perf audit 2026-12-15), `holds` walked
   * every entity's states once per placement spawned (`away`): O(placements × entity states), on
   * every load and attach — 1014 × hundreds in the Physics wing after a playthrough.
   */
  private held: Set<string> | null = null;
  private heldFrom: object | null = null;
  private readonly forgetHeld = (): void => {
    this.held = null;
  };

  constructor(private readonly deps: CircuitSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    this.subscriptions.add(
      events.subscribe('EntitySpawned', ({ entity }) => {
        if (entity.item.circuitBoard) this.add(entity, entity.item.circuitBoard);
      }),
    );
    this.subscriptions.add(
      events.subscribe('EntityDespawned', ({ entityId }) => this.remove(entityId)),
    );
    // A fire grown on a board burns it; on a loose part, the part is ruined (Phase E-2).
    this.subscriptions.add(events.subscribe('EntityBurnt', ({ entityId }) => this.burnt(entityId)));
    this.subscriptions.add(
      events.subscribe('CircuitPartReturned', ({ entityId }) => this.returnPart(entityId)),
    );
    // What `holds` read goes stale with a board's circuit set (its only writer: EntityStates.set),
    // and is read afresh at each load or attach (states written straight into the save's own).
    this.subscriptions.add(
      events.subscribe('EntityStateChanged', ({ key }) => {
        if (key === CIRCUIT_KEY) this.held = null;
      }),
    );
    this.subscriptions.add(events.subscribe('SceneLoading', this.forgetHeld));
    this.subscriptions.add(events.subscribe('SceneAttaching', this.forgetHeld));
    for (const entity of this.deps.world.allEntities()) {
      if (entity.item.circuitBoard) this.add(entity, entity.item.circuitBoard);
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
    for (const id of [...this.boards.keys()]) this.remove(id);
  }

  /** The boards in the world. */
  all(): IterableIterator<Board> {
    return this.boards.values();
  }

  /** What a part item is in a circuit (its kind, ohms…), if it is a circuit part. */
  partSpec(itemId: string): PartSpec | undefined {
    return this.deps.items.tryGet(itemId)?.circuit;
  }

  /** The board that is entity `entityId`, if it is one in the world. */
  board(entityId: string): Board | undefined {
    return this.boards.get(entityId);
  }

  /**
   * Sets the voltage of a board whose posts are a separate supply's (`externalSupply`, Phase N):
   * its station's supply knob, or 0 without a supply. Saved and solved as any change.
   */
  setSupply(boardId: string, volts: number): void {
    const board = this.boards.get(boardId);
    if (!board?.spec.externalSupply) return;
    const v = Math.min(board.spec.maxVolts, Math.max(0, volts));
    if (board.state.volts === v) return;
    board.state.volts = v;
    this.changed(board, 'adjust');
  }

  /**
   * Another player of the room changed this board (Phase F-3: its `circuit` state, already set):
   * this game takes their circuit. A part they plugged in leaves this world (it is on the board,
   * out of this player's hands too); one they took off comes back to its shelf here (in their
   * hands there). Not resident here: the board reads the state when it comes.
   */
  adopt(boardId: string): void {
    const board = this.boards.get(boardId);
    if (!board) return;
    const { world, hands, items } = this.deps;
    const next = readBoard(board.spec, this.deps.entityStates.get(boardId, CIRCUIT_KEY));
    const before = new Set(board.state.parts.map((p) => p.id));
    const after = new Set(next.parts.map((p) => p.id));
    for (const id of after) {
      if (before.has(id) || !world.entity(id)) continue;
      if (hands.heldEntity?.id === id) hands.place();
      world.despawn(id);
    }
    for (const part of board.state.parts) {
      if (after.has(part.id) || world.entity(part.id)) continue;
      const item = items.tryGet(part.item);
      const home = item ? this.placementOf(part.id, item.id) : null;
      if (home && item) world.spawn(entityFromPlacement(home.room.id, home.placement, item));
    }
    if (this.pending?.boardId === boardId) this.pending = null;
    board.state = next;
    board.partRise = [];
    board.partWear = [];
    board.wireRise = [];
    this.solve(board);
    board.aimCode = -2;
    board.aimPartMask = 0;
    board.version++;
    this.deps.events.publish('CircuitChanged', { boardId, cause: 'remote' });
  }

  /** The lead begun and waiting for its other end, if any. */
  get pendingLead(): Readonly<{ boardId: string; node: number }> | null {
    return this.pending;
  }

  /** True while the instance (entity id) is plugged into a board, saved or in the world. */
  holds(entityId: string): boolean {
    const states = this.deps.state.world.entityStates;
    if (this.held === null || this.heldFrom !== states) {
      this.held = this.mountedIds(states);
      this.heldFrom = states; // a save loaded or a playthrough reset replaces it
    }
    return this.held.has(entityId);
  }

  /** The ids mounted on every board whose circuit `states` hold. */
  private mountedIds(states: GameState['world']['entityStates']): Set<string> {
    const all = new Set<string>();
    for (const id in states) {
      const saved = states[id]?.[CIRCUIT_KEY];
      if (typeof saved !== 'string') continue;
      let ids = this.mountedBy.get(saved);
      if (!ids) {
        ids = new Set<string>();
        try {
          const parsed = JSON.parse(saved) as { parts?: { id?: unknown }[] };
          for (const p of parsed.parts ?? []) if (typeof p.id === 'string') ids.add(p.id);
        } catch {
          // An unreadable circuit holds nothing (readBoard leaves it empty).
        }
        if (this.mountedBy.size > 64) this.mountedBy.clear();
        this.mountedBy.set(saved, ids);
      }
      for (const part of ids) all.add(part);
    }
    return all;
  }

  /** A mounted part's reading on its board (zero before the board is solved). */
  reading(board: Board, index: number, out: Reading): Reading {
    out.volts = out.amps = out.watts = 0;
    const solution = board.solution;
    const part = board.state.parts[index];
    if (!solution || !part) return out;
    const [a, b] = partNodes(board.spec, part);
    out.volts = (solution.volts[a] ?? 0) - (solution.volts[b] ?? 0);
    const k = board.partOrigin[index] ?? -1;
    out.amps = k >= 0 ? (solution.amps[k] ?? 0) : 0;
    out.watts = out.volts * out.amps;
    return out;
  }

  /**
   * The supply's output: its terminal voltage, the current it gives, whether it is limiting —
   * written into `out` when given (a view reading it every frame makes no object).
   */
  supply(board: Board, out: SupplyOutput = { volts: 0, amps: 0, limited: false }): SupplyOutput {
    const s = board.solution;
    out.volts = out.amps = 0;
    out.limited = false;
    if (!s) return out;
    const plus = board.spec.cols * board.spec.rows;
    out.volts = (s.volts[plus] ?? 0) - (s.volts[plus + 1] ?? 0);
    out.amps = -(s.amps[0] ?? 0);
    out.limited = s.limited[0] === 1;
    return out;
  }

  /** The current in lead `k` (A), 0 before the board is solved. */
  leadAmps(board: Board, k: number): number {
    const i = board.wireOrigin[k] ?? -1;
    return i >= 0 ? (board.solution?.amps[i] ?? 0) : 0;
  }

  update(dt = 0): void {
    // The eye's view, or the mouse's ray through the assembly view (Phase N8a).
    const aiming = aimRay(this.deps.state, this.eye, this.dir);
    const held = this.deps.hands.heldEntity;
    const holding = held?.item.circuit !== undefined;
    for (const board of this.boards.values()) {
      if (board.face) this.placeFace(board, board.face);
      // A board in the hands is carried, not worked; with the pointer on no 3D view, none is aimed.
      if (held === board.entity || !aiming) this.aimed(board, -1);
      else this.aim(board, holding);
      if (dt > 0) this.heat(board, dt);
    }
  }

  /** A board's target over its face, where the board is now (in place). */
  private placeFace(board: Board, out: Vec3): void {
    const { position, rotation } = board.entity.pose;
    this.dir2[0] = 0;
    this.dir2[1] = board.entity.item.visual.size[1] / 2 + BOARD_REACH_UP / 2;
    this.dir2[2] = 0;
    rotate(rotation, this.dir2, out);
    for (let i = 0; i < 3; i++) out[i] = (out[i] ?? 0) + (position[i] ?? 0);
  }

  // ---- heat and what it does (Phase E-2) ----------------------------------------------------

  /**
   * Heats every part and lead by the power it takes for `dt`: past its thresholds it smokes,
   * fails open (burnt, blown, melted, a cell dead) and, if it can, catches fire there; a lamp wears
   * by its life law and burns out. What fails is saved and the circuit solved again.
   */
  private heat(board: Board, dt: number): void {
    if (!board.solution) return;
    let damaged = false;
    for (let i = 0; i < board.state.parts.length; i++) {
      const part = board.state.parts[i];
      if (!part) continue;
      const spec = this.deps.items.tryGet(part.item)?.circuit;
      if (!spec) continue;
      const r = this.reading(board, i, this.scratch);
      if (spec.kind === 'lamp') {
        if (!spec.life || !spec.volts || part.broken) continue;
        const life = { volts: spec.volts, life: spec.life };
        const wear = (board.partWear[i] ?? 0) + lampWear(life, r.volts, dt);
        board.partWear[i] = wear;
        if (wear >= 1) {
          part.broken = true;
          damaged = true;
          this.incident(board, 'burnt-out', part, r, this.middle(board, part.edge));
        }
        continue;
      }
      if (spec.kind === 'capacitor') {
        if (this.capacitorHeat(board, i, part, spec, r, dt)) damaged = true;
        continue;
      }
      const heat = spec.heat;
      if (!heat) continue;
      const watts = part.broken ? 0 : heatInput(spec, r);
      const was = board.partRise[i] ?? 0;
      const rise = heatStep(heat, was, watts, dt);
      board.partRise[i] = rise;
      if (part.broken) continue;
      if (heat.smoke !== undefined && was < heat.smoke && rise >= heat.smoke) {
        this.incident(board, 'smoke', part, r, this.middle(board, part.edge), watts);
      }
      const what =
        heat.ignite !== undefined && rise >= heat.ignite
          ? 'fire'
          : heat.fail !== undefined && rise >= heat.fail
            ? 'failed'
            : null;
      if (what) {
        part.broken = true;
        damaged = true;
        this.incident(board, what, part, r, this.middle(board, part.edge), watts);
      }
    }
    const smoke = LEAD_HEAT.smoke ?? Infinity;
    const ignite = LEAD_HEAT.ignite ?? Infinity;
    const fail = LEAD_HEAT.fail ?? Infinity;
    for (let k = board.state.wires.length - 1; k >= 0; k--) {
      const amps = this.leadAmps(board, k);
      const watts = amps * amps * LEAD_OHMS;
      const was = board.wireRise[k] ?? 0;
      const rise = heatStep(LEAD_HEAT, was, watts, dt);
      board.wireRise[k] = rise;
      // Nothing crossed this step: nothing to say or do (and nothing allocated).
      const smokes = was < smoke && rise >= smoke;
      const ignites = was < ignite && rise >= ignite;
      if (!smokes && !ignites && rise < fail) continue;
      const [m, n] = board.state.wires[k] ?? [0, 0];
      const [ax, az] = nodeAt(board.spec, m);
      const [bx, bz] = nodeAt(board.spec, n);
      const at: [number, number] = [(ax + bx) / 2, (az + bz) / 2];
      const r = { volts: amps * LEAD_OHMS, amps, watts };
      if (smokes) this.incident(board, 'smoke', null, r, at, watts);
      if (ignites) this.incident(board, 'fire', null, r, at, watts);
      if (rise >= fail) {
        board.state.wires.splice(k, 1);
        board.wireRise.splice(k, 1);
        damaged = true;
        this.incident(board, 'melted', null, r, at, watts);
      }
    }
    if (damaged) this.changed(board, 'damage');
  }

  /**
   * An electrolytic capacitor heated by what its broken-down dielectric takes, V·I (nothing while
   * it stands open: `faults`): past its venting rise its scored top bulges open and hisses, past
   * its bursting rise the can ruptures — ruined, it carries nothing (`ruptured`). True: it burst.
   */
  private capacitorHeat(
    board: Board,
    i: number,
    part: MountedPart,
    spec: PartSpec,
    r: Reading,
    dt: number,
  ): boolean {
    const heat = spec.heat;
    if (!heat) return false;
    const fault = board.faults[i] ?? null;
    const watts = part.broken || !fault ? 0 : Math.abs(r.volts * r.amps);
    const was = board.partRise[i] ?? 0;
    const rise = heatStep(heat, was, watts, dt);
    board.partRise[i] = rise;
    if (part.broken || !fault) return false;
    if (heat.smoke !== undefined && was < heat.smoke && rise >= heat.smoke) {
      this.incident(board, 'venting', part, r, this.middle(board, part.edge), watts, fault);
    }
    if (heat.fail === undefined || rise < heat.fail) return false;
    part.broken = true;
    part.ruptured = true;
    this.incident(board, 'ruptured', part, r, this.middle(board, part.edge), watts, fault);
    return true;
  }

  /** The middle of edge `edge` on the board's face: [x, z]. */
  private middle(board: Board, edge: number): [number, number] {
    const [m, n] = edgeNodes(board.spec, edge);
    const [ax, az] = nodeAt(board.spec, m);
    const [bx, bz] = nodeAt(board.spec, n);
    return [(ax + bx) / 2, (az + bz) / 2];
  }

  private incident(
    board: Board,
    what: GameEvents['CircuitIncident']['what'],
    part: MountedPart | null,
    r: Reading,
    at: [number, number],
    watts = r.watts,
    cause?: CapacitorFault,
  ): void {
    this.deps.events.publish('CircuitIncident', {
      boardId: board.entity.id,
      what,
      itemId: part?.item ?? null,
      watts,
      volts: r.volts,
      amps: r.amps,
      at,
      ...(cause ? { cause } : {}),
      ...(part ? { partId: part.id } : {}),
    });
  }

  /** A fire has grown on an entity: a board is ruined with all it holds, a loose part too. */
  private burnt(entityId: string): void {
    const board = this.boards.get(entityId);
    if (board) {
      if (board.state.burnt) return;
      board.state.burnt = true;
      for (const part of board.state.parts) part.broken = true;
      board.state.wires.length = 0;
      board.wireRise.length = 0;
      if (this.pending?.boardId === entityId) this.pending = null;
      this.changed(board, 'damage');
      return;
    }
    if (this.deps.world.entity(entityId)?.item.circuit) {
      this.deps.entityStates.set(entityId, BROKEN_KEY, true);
    }
  }

  /** A part handed back at the cabinet: out of the hands, a sound one on its shelf again. */
  private returnPart(entityId: string): void {
    const { hands, world, entityStates } = this.deps;
    const held = hands.heldEntity;
    if (held?.id !== entityId || !held.item.circuit) return;
    const home = this.placementOf(held.id, held.item.id);
    if (!home) return;
    hands.place();
    world.despawn(held.id);
    entityStates.set(held.id, BROKEN_KEY, false);
    entityStates.set(held.id, RUPTURED_KEY, false);
    entityStates.set(held.id, CHARRED_KEY, false);
    world.spawn(entityFromPlacement(home.room.id, home.placement, held.item));
  }

  /**
   * Empties board `boardId` for a station reset (Phase N11, 2026-12-14): clears all mounted parts,
   * leads, heat, burnt flag and supply voltage, clears damaged states on removed parts, and returns
   * the removed part entity ids so the caller can return them to their shelves (or respawns any
   * unstocked part at its home placement when `respawnUnstocked` says so).
   */
  clearBoard(boardId: string, isStocked?: (entityId: string) => boolean): readonly string[] {
    const board = this.boards.get(boardId);
    if (!board) return [];
    const { world, entityStates, items } = this.deps;
    const removed: string[] = [];
    for (const part of board.state.parts) {
      removed.push(part.id);
      entityStates.set(part.id, BROKEN_KEY, false);
      entityStates.set(part.id, RUPTURED_KEY, false);
      entityStates.set(part.id, CHARRED_KEY, false);
      if (isStocked && !isStocked(part.id) && !world.entity(part.id)) {
        const item = items.tryGet(part.item);
        const home = item ? this.placementOf(part.id, item.id) : null;
        if (home && item) world.spawn(entityFromPlacement(home.room.id, home.placement, item));
      }
    }
    if (this.pending?.boardId === boardId) this.pending = null;
    if (this.keptPlug?.boardId === boardId) this.keptPlug = null;
    const hadAnything =
      board.state.parts.length > 0 ||
      board.state.wires.length > 0 ||
      board.state.volts !== 0 ||
      board.state.burnt;
    board.state = { parts: [], wires: [], volts: 0, burnt: false };
    board.partRise = [];
    board.partWear = [];
    board.wireRise = [];
    entityStates.set(boardId, CHARRED_KEY, false);
    if (hadAnything) this.changed(board, 'replace');
    return removed;
  }

  /** A burnt board replaced (its parts back on their shelves, sound; no leads; the supply at 0) and
   * the soot round it cleaned off. Never while something still burns there.
   */
  private replaceBoard(board: Board): void {
    const { world, entityStates, items } = this.deps;
    for (const part of board.state.parts) {
      const item = items.tryGet(part.item);
      const home = item ? this.placementOf(part.id, item.id) : null;
      entityStates.set(part.id, BROKEN_KEY, false);
      entityStates.set(part.id, RUPTURED_KEY, false);
      entityStates.set(part.id, CHARRED_KEY, false);
      if (home && item) world.spawn(entityFromPlacement(home.room.id, home.placement, item));
    }
    board.state = { parts: [], wires: [], volts: 0, burnt: false };
    board.partRise = [];
    board.partWear = [];
    board.wireRise = [];
    const [bx, , bz] = board.entity.pose.position;
    for (const entity of world.allEntities()) {
      const [x, , z] = entity.pose.position;
      if (Math.hypot(x - bx, z - bz) < CLEAN_RADIUS) {
        entityStates.set(entity.id, CHARRED_KEY, false);
      }
    }
    this.changed(board, 'replace');
  }

  /** The room and placement an instance was placed as, if the content has it as `itemId`. */
  private placementOf(entityId: string, itemId: string) {
    const slash = entityId.indexOf('/');
    const room = slash > 0 ? this.deps.rooms.tryGet(entityId.slice(0, slash)) : undefined;
    const placement = room?.placements.find((p) => p.id === entityId.slice(slash + 1));
    return room && placement?.item === itemId ? { room, placement } : null;
  }

  // ---- the board ----------------------------------------------------------------------------

  private add(entity: WorldEntity, spec: BoardSpec): void {
    if (this.boards.has(entity.id)) return;
    const board: Board = {
      entity,
      spec,
      state: readBoard(spec, this.deps.entityStates.get(entity.id, CIRCUIT_KEY)),
      solution: null,
      origins: [],
      aim: null,
      aimCode: -1,
      aimPartMask: 0,
      aimAt: [0, 0],
      version: 0,
      partRise: [],
      partWear: [],
      wireRise: [],
      faults: [],
      partOrigin: [],
      wireOrigin: [],
      // An object of its own (it has interactions: taken, fitted): aimed at for its circuit over
      // its face, by its edges as the object.
      face: entity.item.interactions.length > 0 ? [0, 0, 0] : null,
    };
    this.boards.set(entity.id, board);
    this.solve(board);
    const [w, h, d] = entity.item.visual.size;
    const texts = this.deps.texts;
    const face = board.face;
    if (face) this.placeFace(board, face);
    this.unregister.set(
      entity.id,
      this.deps.interaction.register({
        id: face ? `${entity.id}${BOARD_TARGET}` : entity.id,
        get displayName() {
          return texts.of(entity.item, 'displayName');
        },
        center: face ?? entity.pose.position,
        halfExtents: face
          ? [
              Math.max(0.01, w / 2 - BOARD_RIM),
              BOARD_REACH_UP / 2,
              Math.max(0.01, d / 2 - BOARD_RIM),
            ]
          : [w / 2, h / 2, d / 2],
        rotation: entity.pose.rotation,
        get aimedPart() {
          const spot = board.aim;
          const part = spot?.kind === 'part' ? board.state.parts[spot.index] : undefined;
          return part?.id ?? JSON.stringify(spot);
        },
        actions: this.actionsOf(board),
      }),
    );
  }

  private remove(entityId: string): void {
    if (!this.boards.delete(entityId)) return;
    this.unregister.get(entityId)?.();
    this.unregister.delete(entityId);
    if (this.pending?.boardId === entityId) this.pending = null;
  }

  /** Where the view meets the board's top face, within reach, and what is there. */
  private aim(board: Board, holding: boolean): void {
    const { position, rotation } = board.entity.pose;
    // A placement turns about +y only: its yaw, and the eye and view in its frame.
    const yaw = 2 * Math.atan2(rotation[1], rotation[3]);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const ox = this.eye[0] - position[0];
    const oy = this.eye[1] - position[1];
    const oz = this.eye[2] - position[2];
    const lx = c * ox - s * oz;
    const lz = s * ox + c * oz;
    const dx = c * this.dir[0] - s * this.dir[2];
    const dz = s * this.dir[0] + c * this.dir[2];
    const top = board.entity.item.visual.size[1] / 2;
    const t = this.dir[1] < -1e-6 ? (top - oy) / this.dir[1] : -1;
    let code: SpotCode = -1;
    let mask = 0;
    this.localEye[0] = lx;
    this.localEye[1] = oy;
    this.localEye[2] = lz;
    this.localDir[0] = dx;
    this.localDir[1] = this.dir[1];
    this.localDir[2] = dz;
    if (t > 0 && t <= this.deps.reach) {
      board.aimAt[0] = lx + dx * t;
      board.aimAt[1] = lz + dz * t;
      // Where the view crosses the parts' tops, a little before the face.
      const tp = (top + PART_AIM_HEIGHT - oy) / this.dir[1];
      code = spotAt(
        board.spec,
        board.state,
        board.aimAt[0],
        board.aimAt[1],
        holding,
        lx + dx * tp,
        lz + dz * tp,
      );
    }
    if (!holding) {
      const spot = spotOf(code);
      if (spot?.kind === 'part') {
        mask = this.partHitMask(board, spot.index, top);
      } else {
        // An elevated knob/lever (e.g. an open knife switch blade) may be aimed at directly even
        // when the ray does not cross its base footprint at PART_AIM_HEIGHT.
        let bestD = this.deps.reach;
        for (let i = 0; i < board.state.parts.length; i++) {
          const hit = this.partNearestHit(board, i, top);
          if (hit !== null && hit.distance <= bestD) {
            bestD = hit.distance;
            code = partCode(i);
            mask = hit.mask;
          }
        }
      }
    }
    this.aimed(board, code, mask);
  }

  /** Bitmask of action-scoped `aimBoxes` on mounted part `index` hit by the local aim ray. */
  private partHitMask(board: Board, index: number, top: number): number {
    return this.partNearestHit(board, index, top)?.mask ?? 0;
  }

  /** Nearest action-scoped `aimBoxes` hit on mounted part `index` within reach, or null. */
  private partNearestHit(
    board: Board,
    index: number,
    top: number,
  ): { distance: number; mask: number } | null {
    const mounted = board.state.parts[index];
    if (!mounted) return null;
    const item = this.deps.items.tryGet(mounted.item);
    const boxes = item?.aimBoxes;
    if (!item || !boxes) return null;
    const [m, n] = edgeNodes(board.spec, mounted.edge);
    const [ax, az] = nodeAt(board.spec, m);
    const [bx, bz] = nodeAt(board.spec, n);
    const cx = (ax + bx) / 2;
    const cy = top + item.visual.size[1] / 2;
    const cz = (az + bz) / 2;
    const partYaw = (ax === bx ? -Math.PI / 2 : 0) + (mounted.flip ? Math.PI : 0);
    const pc = Math.cos(partYaw);
    const ps = Math.sin(partYaw);
    this.partQuat[0] = 0;
    this.partQuat[1] = Math.sin(partYaw / 2);
    this.partQuat[2] = 0;
    this.partQuat[3] = Math.cos(partYaw / 2);
    let best = Infinity;
    let mask = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box?.actions) continue;
      const [vx, vy, vz] = box.center;
      this.boxAt[0] = cx + pc * vx + ps * vz;
      this.boxAt[1] = cy + vy;
      this.boxAt[2] = cz - ps * vx + pc * vz;
      this.boxHalf[0] = box.size[0] / 2;
      this.boxHalf[1] = box.size[1] / 2;
      this.boxHalf[2] = box.size[2] / 2;
      const d = rayBox(this.localEye, this.localDir, this.boxAt, this.boxHalf, this.partQuat);
      if (d !== null && d <= this.deps.reach) {
        if (d < best) best = d;
        mask |= 1 << i;
      }
    }
    return mask === 0 ? null : { distance: best, mask };
  }

  /** Sets what the aim is on; the prompt follows when it moves to another spot or part control. */
  private aimed(board: Board, code: SpotCode, mask = 0): void {
    if (code === board.aimCode && mask === board.aimPartMask) return;
    board.aimCode = code;
    board.aimPartMask = mask;
    board.aim = spotOf(code);
    this.deps.events.publish('CircuitAimChanged', { boardId: board.entity.id });
  }

  /** Saves the board's circuit, solves it again and tells views it changed. */
  private changed(board: Board, cause: GameEvents['CircuitChanged']['cause']): void {
    this.deps.entityStates.set(board.entity.id, CIRCUIT_KEY, JSON.stringify(board.state));
    this.solve(board);
    board.aimCode = -2; // looked at again next frame
    this.deps.events.publish('CircuitChanged', { boardId: board.entity.id, cause });
  }

  private solve(board: Board): void {
    const specOf = (id: string) => this.deps.items.tryGet(id)?.circuit;
    const nodes = board.spec.cols * board.spec.rows + 2;
    // A capacitor stands open; one the circuit drives the wrong way round or past its surge
    // voltage breaks down and conducts, which changes the rest: solved again until none more
    // breaks down (once broken down it stays so for this circuit).
    const faults = board.faults;
    faults.length = board.state.parts.length;
    faults.fill(null);
    let net = netlist(board.spec, board.state, specOf, faults);
    for (let pass = 0; pass < FAULT_PASSES; pass++) {
      let more = false;
      try {
        const open = solveCircuit(nodes, net.parts);
        for (let i = 0; i < board.state.parts.length; i++) {
          const part = board.state.parts[i];
          const spec = part ? specOf(part.item) : undefined;
          if (!part || spec?.kind !== 'capacitor' || part.broken || faults[i]) continue;
          const [a, b] = partNodes(board.spec, part);
          const fault = capacitorFault(
            (open.volts[a] ?? 0) - (open.volts[b] ?? 0),
            spec.volts ?? Infinity,
          );
          if (fault) {
            faults[i] = fault;
            more = true;
          }
        }
      } catch {
        break; // the solve below says why
      }
      if (!more) break;
      net = netlist(board.spec, board.state, specOf, faults);
    }
    const { parts, origins } = net;
    board.origins = origins;
    board.partOrigin = board.state.parts.map(() => -1);
    board.wireOrigin = board.state.wires.map(() => -1);
    origins.forEach((o, k) => {
      if (o.kind === 'part') board.partOrigin[o.index] = k;
      else if (o.kind === 'wire') board.wireOrigin[o.index] = k;
    });
    // Heat follows the parts and leads as they are now (a new one starts at the room's).
    board.partRise.length = board.state.parts.length;
    board.partWear.length = board.state.parts.length;
    board.wireRise.length = board.state.wires.length;
    for (let i = 0; i < board.state.parts.length; i++) {
      board.partRise[i] ??= 0;
      board.partWear[i] ??= 0;
    }
    for (let k = 0; k < board.state.wires.length; k++) board.wireRise[k] ??= 0;
    try {
      board.solution = solveCircuit(nodes, parts);
    } catch (error) {
      this.deps.log.error(`Circuit on "${board.entity.id}" could not be solved`, error);
      board.solution = null;
    }
    board.version++;
  }

  // ---- what the player can do ---------------------------------------------------------------

  private actionsOf(board: Board): InteractionAction[] {
    const { texts, hands } = this.deps;
    const at = () => board.aim;
    const part = (): MountedPart | null => {
      const spot = at();
      return spot?.kind === 'part' ? (board.state.parts[spot.index] ?? null) : null;
    };
    const kind = () => {
      const p = part();
      return p ? this.deps.items.tryGet(p.item)?.circuit?.kind : undefined;
    };
    const free = () => hands.heldEntity === null;
    const onNode = () => free() && at()?.kind === 'node';
    const pendingHere = () => this.pending?.boardId === board.entity.id;
    const polar = () => ['cell', 'ammeter', 'voltmeter', 'capacitor'].includes(kind() ?? '');
    // A meter's range switch (Phase N4: its resolution), worked on the board.
    const ranged = () => {
      const p = part();
      return p ? this.deps.items.tryGet(p.item)?.circuit?.ranges !== undefined : false;
    };
    // Nothing on a burning board is touched — but its supply can still be turned down (off).
    const onFire = () =>
      this.deps.burning?.(board.entity.id)
        ? texts.ui('circuit.onFire', 'It is on fire: do not touch it — put the fire out first.')
        : null;
    const ruined = () =>
      onFire() ??
      (board.state.burnt
        ? texts.ui('circuit.boardBurnt', 'The board has burnt: replace it before building again.')
        : null);
    const works = () => ['switch', 'rheostat'].includes(kind() ?? '') || polar();
    /** Whether `actionId` on the aimed mounted part is allowed by its action-scoped `aimBoxes`. */
    const partActionAllowed = (actionId: string): boolean => {
      const p = part();
      if (!p) return true;
      const boxes = this.deps.items.tryGet(p.item)?.aimBoxes;
      if (!boxes) return true;
      let restricted = false;
      let matched = false;
      for (let i = 0; i < boxes.length; i++) {
        const actions = boxes[i]?.actions;
        if (!actions || !actions.includes(actionId)) continue;
        restricted = true;
        if ((board.aimPartMask & (1 << i)) !== 0) matched = true;
      }
      return !restricted || matched;
    };
    // Another system's rule on this board (a station's run), after the circuit's own reasons.
    const rule = (actionId: string) => this.deps.guard?.(board.entity.id, actionId, part()) ?? null;
    const panel = () => free() && at()?.kind === 'panel' && board.spec.externalSupply !== true;
    return [
      {
        id: 'plug-in',
        withHeld: true,
        get label() {
          return texts.ui('circuit.plugIn', 'Plug it in here');
        },
        isAvailable: () => hands.heldEntity?.item.circuit !== undefined && at()?.kind === 'edge',
        blocked: () => {
          const spot = at();
          if (spot?.kind !== 'edge') return null;
          const reason = ruined();
          if (reason) return reason;
          return board.state.parts.some((p) => p.edge === spot.edge)
            ? texts.ui('circuit.taken', 'Something is already plugged in there.')
            : rule('plug-in');
        },
        perform: () => this.plugIn(board),
      },
      {
        id: 'lead',
        get label() {
          return pendingHere()
            ? texts.ui('circuit.leadEnd', 'Connect the lead here')
            : texts.ui('circuit.leadStart', 'Start a lead here');
        },
        isAvailable: onNode,
        blocked: () => ruined() ?? rule('lead'),
        perform: () => this.lead(board),
      },
      {
        id: 'work',
        get label() {
          const p = part();
          switch (kind()) {
            case 'switch':
              return (p?.setting ?? 0) >= 0.5
                ? texts.ui('circuit.switchOpen', 'Open the switch')
                : texts.ui('circuit.switchClose', 'Close the switch');
            case 'rheostat':
              return texts.ui('circuit.rheostatUp', 'Slide up (more resistance)');
            default:
              return texts.ui('circuit.turnRound', 'Turn it round (swap + and −)');
          }
        },
        get repeats() {
          return kind() === 'rheostat';
        },
        isAvailable: () => free() && works() && partActionAllowed('work'),
        blocked: () => onFire() ?? rule('work'),
        perform: () => this.work(board, 1),
      },
      {
        id: 'work-down',
        get label() {
          return kind() === 'rheostat'
            ? texts.ui('circuit.rheostatDown', 'Slide down (less resistance)')
            : texts.ui('circuit.rangeSwitch', 'Turn the range switch');
        },
        get repeats() {
          return kind() === 'rheostat';
        },
        isAvailable: () =>
          free() && (kind() === 'rheostat' || ranged()) && partActionAllowed('work-down'),
        blocked: () => onFire() ?? rule('work-down'),
        perform: () => this.work(board, -1),
      },
      {
        id: 'cancel-lead',
        get label() {
          return texts.ui('circuit.leadCancel', 'Give up this lead');
        },
        isAvailable: () => free() && pendingHere(),
        perform: () => {
          this.pending = null;
          board.version++;
          this.deps.events.publish('CircuitAimChanged', { boardId: board.entity.id });
        },
      },
      {
        id: 'raise-volts',
        get label() {
          return texts.ui('circuit.voltsUp', 'Raise the supply voltage');
        },
        repeats: true,
        isAvailable: panel,
        blocked: ruined,
        perform: () => this.setVolts(board, 1),
      },
      {
        id: 'lower-volts',
        get label() {
          return texts.ui('circuit.voltsDown', 'Lower the supply voltage');
        },
        repeats: true,
        isAvailable: panel,
        perform: () => this.setVolts(board, -1),
      },
      {
        id: 'take-off',
        click: true,
        get label() {
          return texts.ui('circuit.takeOff', 'Take it off the board');
        },
        isAvailable: () => free() && part() !== null,
        blocked: () => onFire() ?? rule('take-off'),
        perform: () => this.takeOff(board),
      },
      {
        id: 'unlead',
        click: true,
        get label() {
          return texts.ui('circuit.unlead', 'Take a lead off this hole');
        },
        isAvailable: () => {
          const spot = at();
          return (
            free() &&
            !pendingHere() &&
            spot?.kind === 'node' &&
            board.state.wires.some(([m, n]) => m === spot.node || n === spot.node)
          );
        },
        blocked: () => onFire() ?? rule('unlead'),
        perform: () => this.unlead(board),
      },
      {
        id: 'replace-board',
        get label() {
          return texts.ui(
            'circuit.replaceBoard',
            'Replace the burnt board (its parts back in the cabinet)',
          );
        },
        isAvailable: () => free() && board.state.burnt,
        blocked: () =>
          this.deps.burning?.(board.entity.id)
            ? texts.ui('circuit.stillBurning', 'It is still burning: put the fire out first.')
            : null,
        perform: () => this.replaceBoard(board),
      },
    ];
  }

  /**
   * Where the player's hands plug the held part `held` into board `boardId` (two-handed, into
   * `out`): down into the edge aimed at, its legs in the two holes; the other hand on the board's
   * face beside it, towards its middle. That edge is kept for the plug-in (`freePlug`). False: no
   * part held, no free edge aimed at, or nothing may go on the board now.
   */
  plugSocket(boardId: string, held: WorldEntity, out: TwoHandSocket): boolean {
    const board = this.boards.get(boardId);
    if (!board || !held.item.circuit || board.state.burnt) return false;
    // Asked again after the step up (the aim has moved since): the edge kept when pressed.
    const kept = this.keptPlug;
    const spot = board.aim;
    const edge =
      kept && kept.part === held.id && kept.boardId === boardId
        ? kept.edge
        : spot?.kind === 'edge'
          ? spot.edge
          : null;
    if (edge === null || board.state.parts.some((p) => p.edge === edge)) return false;
    this.keptPlug = { part: held.id, boardId, edge };
    this.pointOf(boardId, { edge }, held.item.visual.size[1] / 2, out.seat);
    out.axis[0] = 0;
    out.axis[1] = 1;
    out.axis[2] = 0;
    out.depth = 0;
    out.kind = 'insert';
    // The steadying hand on the board's face, towards its middle from the seat (within reach).
    const [sx, sy, sz] = board.entity.item.visual.size;
    const mid = out.top;
    this.toWorld(board, 0, sy / 2, 0, mid);
    steadyTowards(out, mid[0], mid[1], mid[2], sx, sz);
    return true;
  }

  /** The two-handed plug-in is over (plugged in, or given up): its kept edge is let go. */
  freePlug(): void {
    this.keptPlug = null;
  }

  private plugIn(board: Board): void {
    const { hands, world } = this.deps;
    const held = hands.heldEntity;
    const kept = this.keptPlug;
    // Plugged by both hands: into the edge aimed at when pressed (the aim has moved since).
    const spot: Spot | null =
      kept && held && kept.part === held.id && kept.boardId === board.entity.id
        ? { kind: 'edge', edge: kept.edge }
        : board.aim;
    const spec = held?.item.circuit;
    if (!held || !spec || spot?.kind !== 'edge') return;
    if (board.state.parts.some((p) => p.edge === spot.edge)) return;
    hands.place();
    world.despawn(held.id);
    // A rheostat goes in at its whole track (the safe end), a switch open.
    const setting = spec.kind === 'rheostat' ? 1 : 0;
    board.state.parts.push({
      id: held.id,
      item: held.item.id,
      edge: spot.edge,
      flip: false,
      setting,
      broken: this.deps.entityStates.get(held.id, BROKEN_KEY) === true,
      ruptured: this.deps.entityStates.get(held.id, RUPTURED_KEY) === true,
    });
    this.changed(board, 'plug-in');
  }

  private takeOff(board: Board): void {
    const { hands, world, rooms, items, texts, events } = this.deps;
    const spot = board.aim;
    if (spot?.kind !== 'part' || hands.heldEntity) return;
    const part = board.state.parts[spot.index];
    if (!part) return;
    const slash = part.id.indexOf('/');
    const room = rooms.tryGet(part.id.slice(0, slash));
    const placement = room?.placements.find((p) => p.id === part.id.slice(slash + 1));
    const item = items.tryGet(part.item);
    if (!room || !placement || !item) {
      const reason = texts.ui('circuit.cannotTakeOff', 'It cannot be taken off now.');
      events.publish('ActionBlocked', { entityId: board.entity.id, actionId: 'take-off', reason });
      return;
    }
    board.state.parts.splice(spot.index, 1);
    board.partRise.splice(spot.index, 1);
    board.partWear.splice(spot.index, 1);
    this.deps.entityStates.set(part.id, BROKEN_KEY, part.broken);
    this.deps.entityStates.set(part.id, RUPTURED_KEY, part.ruptured);
    this.changed(board, 'take-off');
    // The object it was, where it was plugged in, straight into the hands.
    const entity = entityFromPlacement(room.id, placement, item);
    const [m, n] = edgeNodes(board.spec, part.edge);
    const [ax, az] = nodeAt(board.spec, m);
    const [bx, bz] = nodeAt(board.spec, n);
    this.toWorld(
      board,
      (ax + bx) / 2,
      board.entity.item.visual.size[1] / 2 + item.visual.size[1] / 2 + 0.02,
      (az + bz) / 2,
      entity.pose.position,
    );
    world.spawn(entity);
    hands.grab(entity);
  }

  private lead(board: Board): void {
    const spot = board.aim;
    if (spot?.kind !== 'node') return;
    const pending = this.pending;
    if (!pending || pending.boardId !== board.entity.id) {
      this.pending = { boardId: board.entity.id, node: spot.node };
      board.version++;
      this.deps.events.publish('CircuitAimChanged', { boardId: board.entity.id });
      return;
    }
    this.pending = null;
    if (pending.node === spot.node) {
      board.version++;
      return;
    }
    board.state.wires.push([pending.node, spot.node]);
    this.changed(board, 'lead');
  }

  private unlead(board: Board): void {
    const spot = board.aim;
    if (spot?.kind !== 'node') return;
    const wires = board.state.wires;
    for (let i = wires.length - 1; i >= 0; i--) {
      const [m, n] = wires[i] ?? [-1, -1];
      if (m !== spot.node && n !== spot.node) continue;
      wires.splice(i, 1);
      board.wireRise.splice(i, 1);
      this.changed(board, 'unlead');
      return;
    }
  }

  private work(board: Board, direction: 1 | -1): void {
    const spot = board.aim;
    if (spot?.kind !== 'part') return;
    const part = board.state.parts[spot.index];
    const kind = part ? this.deps.items.tryGet(part.item)?.circuit?.kind : undefined;
    if (!part || !kind) return;
    const spec = this.deps.items.tryGet(part.item)?.circuit;
    if (kind === 'switch') part.setting = part.setting >= 0.5 ? 0 : 1;
    else if (kind === 'rheostat') {
      const next = Math.round((part.setting + direction * RHEOSTAT_STEP) * 10) / 10;
      part.setting = Math.min(1, Math.max(0, next));
    } else if (direction < 0 && spec?.ranges) part.setting = nextRange(spec, part.setting);
    else part.flip = !part.flip;
    this.changed(board, kind === 'switch' ? 'switch' : 'adjust');
  }

  private setVolts(board: Board, direction: 1 | -1): void {
    const { step, maxVolts } = board.spec;
    const next = Math.round(board.state.volts / step + direction) * step;
    board.state.volts = Math.min(maxVolts, Math.max(0, +next.toFixed(6)));
    this.changed(board, 'adjust');
  }

  // ---- The teacher's demonstration: the same circuit, built by his hand -------------------------

  /**
   * Where a part plugged into `edge` (or a lead's end in hole `node`) of board `boardId` is in the
   * world: over the board's face, `up` m above it, into `out`; null if no such board.
   */
  pointOf(boardId: string, at: { edge: number } | { node: number }, up: number, out: Vec3) {
    const board = this.boards.get(boardId);
    if (!board) return null;
    let x: number;
    let z: number;
    if ('edge' in at) {
      const [m, n] = edgeNodes(board.spec, at.edge);
      const [ax, az] = nodeAt(board.spec, m);
      const [bx, bz] = nodeAt(board.spec, n);
      x = (ax + bx) / 2;
      z = (az + bz) / 2;
    } else [x, z] = nodeAt(board.spec, at.node);
    this.toWorld(board, x, board.entity.item.visual.size[1] / 2 + up, z, out);
    return out;
  }

  /**
   * The teacher's hand plugs the demonstration's part `entity` (carried to its place, never the
   * player's hands) into `edge` of board `boardId`, its + terminal at the higher hole if `flip`: as
   * the player's plug-in. False if the place is taken or it is no part.
   */
  plugDemo(boardId: string, entity: WorldEntity, edge: number, flip: boolean): boolean {
    const board = this.boards.get(boardId);
    const spec = entity.item.circuit;
    if (!board || !spec || board.state.parts.some((p) => p.edge === edge)) return false;
    this.deps.world.despawn(entity.id);
    board.state.parts.push({
      id: entity.id,
      item: entity.item.id,
      edge,
      flip,
      setting: spec.kind === 'rheostat' ? 1 : 0,
      broken: false,
      ruptured: false,
    });
    this.changed(board, 'plug-in');
    return true;
  }

  /** The demonstration's part `partId` taken off board `boardId` by the teacher's hand (it leaves the board). */
  unplugDemo(boardId: string, partId: string): boolean {
    const board = this.boards.get(boardId);
    const index = board ? board.state.parts.findIndex((p) => p.id === partId) : -1;
    if (!board || index < 0) return false;
    board.state.parts.splice(index, 1);
    board.partRise.splice(index, 1);
    board.partWear.splice(index, 1);
    this.changed(board, 'take-off');
    return true;
  }

  /** A lead drawn by the teacher's hand from hole `m` to hole `n` of board `boardId`. */
  leadDemo(boardId: string, m: number, n: number): boolean {
    const board = this.boards.get(boardId);
    if (!board || m === n) return false;
    board.state.wires.push([m, n]);
    this.changed(board, 'lead');
    return true;
  }

  /** The switch `partId` on board `boardId` closed (or opened) by the teacher's hand: as the player's. */
  switchDemo(boardId: string, partId: string, closed: boolean): boolean {
    const board = this.boards.get(boardId);
    const part = board?.state.parts.find((p) => p.id === partId);
    if (!board || !part || this.deps.items.tryGet(part.item)?.circuit?.kind !== 'switch') {
      return false;
    }
    if (part.setting >= 0.5 === closed) return true;
    part.setting = closed ? 1 : 0;
    this.changed(board, 'switch');
    return true;
  }

  /** A point of the board's frame in the world, into `out`. */
  private toWorld(board: Board, x: number, y: number, z: number, out: Vec3): void {
    const { position, rotation } = board.entity.pose;
    const yaw = 2 * Math.atan2(rotation[1], rotation[3]);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    out[0] = position[0] + c * x + s * z;
    out[1] = position[1] + y;
    out[2] = position[2] - s * x + c * z;
  }
}

/** The power (W) that heats a part, from its reading: what it dissipates, a cell's in its own r. */
function heatInput(spec: PartSpec, r: Reading): number {
  switch (spec.kind) {
    case 'resistor':
    case 'fuse':
    case 'ammeter':
      return Math.max(0, r.watts);
    case 'cell':
      return r.amps * r.amps * (spec.ohms ?? 0);
    case 'switch':
      return r.amps * r.amps * SWITCH_OHMS;
    case 'rheostat':
      // Its winding at its rated current takes its heat spec's 1 W: (I / I_rated)² W.
      return (r.amps / (spec.amps ?? 1)) ** 2;
    default:
      return 0;
  }
}
