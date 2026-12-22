import type { EventBus } from '../core/EventBus';
import type { Texts } from '../core/i18n';
import { quatFromYaw, type Quat, type Vec3 } from '../core/math';
import type { Logger } from '../core/Logger';
import {
  type BoardSpec,
  edgeCount,
  edgeNodes,
  minusPost,
  plusPost,
} from '../gameplay/circuit/board';
import {
  createTwoHandSocket,
  lateralOffset,
  planHands,
  steadyPoint,
} from '../gameplay/action/twoHand';
import type { CircuitSystem } from '../gameplay/circuit/CircuitSystem';
import type { DemoDirector, DemoWorld } from '../gameplay/demo/DemoDirector';
import { demoPlan } from '../gameplay/demo/demoPlan';
import type { DemoSetup } from '../gameplay/demo/DemoSystem';
import { teacherTips } from '../gameplay/demo/teacherTips';
import { workPoint } from '../gameplay/experiment/workPositions';
import type { StationSystem } from '../gameplay/experiment/StationSystem';
import { WORK_SNAP_M, type PoseDriver } from '../gameplay/interaction/hold';
import type { HingeState } from '../gameplay/door/HingeSystem';
import type { ItemDefinition } from '../gameplay/item';
import { pointOf } from '../gameplay/lab/pour';
import { freeBenches, type ExperimentGuide } from '../gameplay/storage/guide';
import { SHELF_PARAM, takenOut, type StockSlot } from '../gameplay/storage/stock';
import type { StockSystem } from '../gameplay/storage/StockSystem';
import type { SetupStep } from '../simulation/experiment';
import type { ExperimentSession } from '../simulation/ExperimentSession';
import type { ExperimentSystem } from '../simulation/ExperimentSystem';
import type { Placement } from '../world/definitions';
import type { EntityStates } from '../world/EntityStates';
import type { World, WorldEntity } from '../world/World';
import type { GameEvents } from './GameEvents';

/** What the teacher's demonstration is built from: the real systems, through their own doors. */
export interface DemoBuildDeps {
  /**
   * The scene the demonstration is in, and where the teacher stands in the world's frame (the
   * player's, while he is still on his way in).
   */
  readonly teacher: () => {
    readonly sceneId: string;
    readonly x: number;
    readonly z: number;
  } | null;
  readonly guideOf: (sceneId: string, experimentId: string) => ExperimentGuide | null;
  readonly world: World;
  readonly stock: StockSystem;
  readonly stations: StationSystem;
  readonly experiments: Pick<ExperimentSystem, 'markDemo'>;
  readonly entityStates: EntityStates;
  readonly events: Pick<EventBus<GameEvents>, 'publish'>;
  /** The save's moved objects: a demo piece is never in it. */
  readonly objects: Record<string, unknown>;
  readonly hinges: Pick<HingeState, 'fraction'>;
  readonly driver: Pick<PoseDriver, 'drive' | 'stopDriving'>;
  readonly itemOf: (id: string) => ItemDefinition | undefined;
  /** The boards a circuit is built on (a part plugged in, a lead drawn, the switch closed by hand). */
  readonly circuits?: Pick<
    CircuitSystem,
    'board' | 'pointOf' | 'plugDemo' | 'unplugDemo' | 'leadDemo' | 'switchDemo'
  >;
  /** A session of its own for what no station of the demo's own can run (nothing of it is recorded). */
  readonly session: (experimentId: string) => ExperimentSession | null;
  readonly texts: Texts;
  readonly log: Logger;
}

/** How far (m) the teacher stands from what they work on, and from a cabinet's front. */
const STAND_M = 0.85;
const CABINET_STAND_M = 0.8;
/** The height (m) the hand takes a cabinet's door at. */
const HANDLE_Y = 1.1;
/** A free place has none of the player's pieces or apparatus within this (m). */
const CLEAR_M = 0.9;
/** Beside the base, the demo's own loose pieces: in a row this far apart (m), this far in front (m). */
const ROW_M = 0.3;
const ROW_FRONT_M = 0.4;
/** The id a demo copy of a placement has: never the player's. */
const DEMO = 'demo.';
/**
 * The demo's piece that is the ball a launcher is loaded with: none of the guide's pieces (no piece
 * id has a `#`).
 */
const BALL = '#ball';
/** How high (m) over a board's face the hand holds a part it plugs in. */
const PLUG_UP_M = 0.02;
/** A room's object this close (m) to where it was placed stands in its place (the demo's takes it). */
const SAME_PLACE_M = 0.02;

const IDENTITY: Readonly<Quat> = [0, 0, 0, 1];
const yawOf = (q: Readonly<Quat>) => 2 * Math.atan2(q[1], q[3]);

/**
 * The demonstration of an experiment in the player's scene, from the player's own guide, by the
 * teacher's hand through the pose driver.
 *
 * An apparatus taken from a store (a portable base): the demo's pieces are copies of the guide's
 * own, made in the cabinet's stock and taken out of it by hand (ids `<room>/demo.<placement>`,
 * never the player's, so it never matters what the player has taken or where they work), the base
 * set at a free work position of a bench. The base is a real station with a session of its own,
 * flagged as a demonstration: the pieces are really fitted by the station's own fit, and its run
 * is the station's, drawn by the apparatus (nothing of it is the player's result, history or
 * progress). A run the station refuses (a setting only a hand can reach) is run in a session of its
 * own, with the reason logged. An apparatus assembled by hand that stands where it is (a drop
 * tower, a pendulum's frame) is worked the same way: the demo's copy stands in its very place while
 * the room's own is out of the world (refused while the player has pieces on it), and the room's own
 * is back when it ends; so is a piece lying in its place in the room. Beyond fits, the hand does
 * the station's other jobs by its own rules: finishing actions, slides and adjustments worked
 * gradually (`StationSystem.workDemo`), a launcher loaded with a ball from its store, a circuit's
 * parts plugged into a board and its leads drawn (`circuitLayout`), the switch that is RUN closed.
 * A guide not assembled by hand: the stock's own pieces (out by `StockSystem.release`, back by
 * `restore`), the run a session of its own. A cabinet's door swings on its own hinges. A text (why
 * not) when it cannot be shown here.
 */
export function buildDemo(deps: DemoBuildDeps, experimentId: string): DemoSetup | string | null {
  const { world, stock, stations, entityStates, hinges, driver, texts } = deps;
  const teacher = deps.teacher();
  const guide = teacher ? deps.guideOf(teacher.sceneId, experimentId) : null;
  if (!teacher || !guide) return null;
  const roomId = guide.room.id;
  const entityOf = (ref: string) => (ref.includes('/') ? ref : `${roomId}/${ref}`);
  const portable = guide.steps.some((s) => s.id === 'take.base'); // a base taken from a store
  const stationItem = itemOfStation(deps, guide);
  const hasDemoBench = demoBenches(guide.room, deps.itemOf).length > 0;
  /**
   * Phase N11 (2026-12-14): in a room with a dedicated `demo-bench` (`params.demo`), any portable
   * bench station (already standing on its own bench in the wing, no `take.base` step) is built as
   * a copy on `demo-bench` using copies of its parts from its own shelf — never on the station's
   * bench that a player may be using. Floor stations (launcher, drop tower) stay in place (`fixed`).
   */
  const onDemoBench =
    !portable &&
    guide.byHand &&
    hasDemoBench &&
    stationItem?.portable !== undefined &&
    stationItem.launcher === undefined;
  /**
   * An apparatus assembled by hand that stands in its place (a drop tower, a pendulum's frame, or
   * a launcher on its shooting lane): the demonstration has its own in that very place, the same
   * thing (the room's own is out of the world while it lasts, back after), so it is worked as a
   * portable one's copy is.
   */
  const fixed =
    !portable && !onDemoBench && guide.byHand && world.entity(guide.stationId) !== undefined;
  const copies = portable || onDemoBench || fixed;

  // The pieces: each take step's piece, its slot in the stock.
  const slots = new Map<string, StockSlot>();
  const homes = new Map<string, Vec3>();
  const order: string[] = [];
  /** The placement each piece is copied from (the guide's own object for it). */
  const entityIds = new Map<string, string>();
  for (const step of guide.steps) {
    const piece = step.kind === 'take' ? /^take\.(.+)$/.exec(step.id)?.[1] : undefined;
    if (!piece) continue;
    const ids = step.objects.slice(1).map(entityOf);
    // Copies are made in the stock whatever the player has taken; the stock's own must be in it.
    const id = copies ? ids.find((e) => stock.slotOf(e)) : ids.find((e) => stock.isStored(e));
    const slot = id ? stock.slotOf(id) : undefined;
    const at = slot ? (copies ? slot.positions[0] : stock.takeAt(slot)) : undefined;
    if (!slot || !at) {
      return texts.ui(
        'demo.noStock',
        'The teacher cannot find the pieces of this experiment in the cabinets.',
      );
    }
    slots.set(piece, slot);
    if (id) entityIds.set(piece, id);
    homes.set(piece, copies ? takenOut(slot, at) : [...at]);
    if (piece !== 'base') order.push(piece);
  }
  // The base station's own piece id names the piece of `take.base` too.
  const baseKey = guide.station.params.piece;
  const canon = (piece: string) => (piece === baseKey && slots.has('base') ? 'base' : piece);
  // Pieces lying at the station in the data, not in a store (a logger, a sensor): copied from there.
  const loose = new Map<string, { placement: Placement; item: ItemDefinition; home: Vec3 }>();
  if (copies) {
    for (const w of guide.definition.workspace?.pieces ?? []) {
      if (slots.has(w.id) || w.id === baseKey) continue;
      const placement = guide.room.placements.find(
        (p) =>
          p.params.station === guide.station.id &&
          p.params.piece === w.id &&
          p.params[SHELF_PARAM] === undefined,
      );
      const item = placement ? deps.itemOf(placement.item) : undefined;
      if (!placement || !item) continue;
      const [x, y, z] = placement.position;
      loose.set(w.id, { placement, item, home: [x, y + item.visual.size[1] / 2, z] });
      homes.set(w.id, [x, y + item.visual.size[1] / 2, z]);
      order.push(w.id);
    }
  }

  const stationEntity = world.entity(guide.stationId);
  if (fixed && stations.inUse(guide.stationId)) {
    return texts.ui(
      'demo.inUse',
      'Your pieces are on this apparatus: take them off first, then the teacher can demonstrate.',
    );
  }
  const needsBench = slots.has('base') || onDemoBench;
  const base = needsBench
    ? benchPlace(deps, guide, teacher)
    : fixed && stationEntity
      ? standing(deps, stationEntity)
      : null;
  if (needsBench && !base) {
    return texts.ui(
      'demo.noBench',
      'There is no free bench in this lab for the teacher to work at.',
    );
  }
  // A launcher is loaded with a ball from a store before its run (none of the guide's steps).
  const takes = stationItem?.launcher
    ? typeof guide.station.params.accepts === 'string'
      ? guide.station.params.accepts
      : 'projectile'
    : null;
  if (takes !== null && copies) {
    const found = ballSlot(deps, takes, guide.room.id, guide.station.id);
    if (!found) {
      return texts.ui(
        'demo.noStock',
        'The teacher cannot find the pieces of this experiment in the cabinets.',
      );
    }
    slots.set(BALL, found.slot);
    entityIds.set(BALL, found.id);
    const at = found.slot.positions[0];
    if (at) homes.set(BALL, takenOut(found.slot, at));
  }
  const demoStation = `${roomId}/${DEMO}${guide.station.id}`;
  const stationId = copies ? demoStation : guide.stationId;
  const yaw = base?.yaw ?? (stationEntity ? yawOf(stationEntity.pose.rotation) : 0);
  const baseAt = (): Readonly<Vec3> | null => base?.at ?? stationEntity?.pose.position ?? null;

  const rots = new Map<string, Quat>();
  /** The turn a piece takes at its place (kept per piece, written in place: no allocation per frame). */
  const rotOf = (piece: string, q: Readonly<Quat>): void => {
    const r = rots.get(piece) ?? ([0, 0, 0, 1] as Quat);
    for (let i = 0; i < 4; i++) r[i] = q[i] ?? 0;
    rots.set(piece, r);
  };
  const scratch: Vec3 = [0, 0, 0];
  /** A two-handed job's receiving apparatus, the socket's point and the steadying palm (reused). */
  const held = createTwoHandSocket();
  const seatAt: Vec3 = [0, 0, 0];
  const steadyAt: Vec3 = [0, 0, 0];
  /** The palm on `held`'s top, on the side away from `socket` for the teacher facing the bench. */
  const steadyOn = (socket: Readonly<Vec3>): Readonly<Vec3> => {
    const side = planHands(null, lateralOffset(yaw, held.top, socket)).steady;
    return steadyPoint(held, yaw, side, steadyAt);
  };
  const slotTarget = {
    position: [0, 0, 0] as Vec3,
    rotation: [0, 0, 0, 1] as Quat,
    size: [0, 0, 0] as Vec3,
  };
  /** A loose piece's place at the bench: in a row in front of the base, on the bench top. */
  const rowAt = (piece: string, out: Vec3): Vec3 | null => {
    const b = base;
    const i = order.indexOf(piece);
    if (!b || i < 0) return null;
    const lx = (i - (order.length - 1) / 2) * ROW_M;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const height = (slots.get(piece)?.item ?? loose.get(piece)?.item)?.visual.size[1] ?? 0;
    out[0] = b.at[0] + lx * c + ROW_FRONT_M * s;
    out[1] = b.top + height / 2;
    out[2] = b.at[2] - lx * s + ROW_FRONT_M * c;
    return out;
  };

  const world3: DemoWorld = {
    at(ref) {
      const [kind, ...rest] = ref.split(':');
      const piece = canon(rest.join(':').replace(/^cabinet:/, ''));
      if (kind === 'home') return homes.get(piece) ?? null;
      if (kind === 'door') {
        const shelf = slots.get(piece)?.shelf;
        return shelf ? front(shelf, shelf.front + 0.05, HANDLE_Y, scratch) : null;
      }
      if (kind === 'plug') {
        // Its place on the board, as the layout has it (the board fitted by then).
        const board = boardId();
        const at = board ? wiring()?.parts.get(piece) : undefined;
        if (!board || !at || !deps.circuits) return null;
        if (base) rotOf(piece, base.rot);
        return deps.circuits.pointOf(board, { edge: at.edge }, PLUG_UP_M, scratch);
      }
      if (kind === 'socket' && piece === BALL && takes !== null) {
        const ball = out.get(BALL);
        return ball ? stations.launchPoint(stationId, ball, scratch) : null;
      }
      if (kind === 'slot' || kind === 'socket') {
        if (piece === 'base') {
          rotOf(piece, base?.rot ?? IDENTITY);
          return baseAt();
        }
        const socket =
          kind === 'socket'
            ? stations.dropSockets(stationId).find((s) => s.piece === piece)
            : undefined;
        if (socket) {
          if (base) rotOf(piece, base.rot);
          return pointOf(
            socket.holder.pose.position,
            socket.holder.pose.rotation,
            socket.at,
            scratch,
          );
        }
        if (stations.guideSlotFor(stationId, piece, slotTarget)) {
          rotOf(piece, slotTarget.rotation);
          return slotTarget.position;
        }
        if (copies) {
          if (base) rotOf(piece, base.rot);
          return rowAt(piece, scratch);
        }
        // The station does not give a place for it: beside the base, at the bench (still carried there).
        const b = baseAt();
        if (!b) return null;
        scratch[0] = b[0] + Math.sin(yaw) * 0.3;
        scratch[1] = b[1];
        scratch[2] = b[2] + Math.cos(yaw) * 0.3;
        return scratch;
      }
      return null;
    },
    stand(ref) {
      const [kind, ...rest] = ref.split(':');
      if (kind === 'cabinet') {
        const shelf = slots.get(canon(rest.join(':')))?.shelf;
        if (!shelf) return null;
        const p = front(shelf, shelf.front + CABINET_STAND_M, 0, scratch);
        return [p[0], p[2]];
      }
      const target = this.at(kind === 'station' ? 'slot:base' : ref) ?? baseAt();
      // At the bench's front: its own facing (`yaw`), not the world's +z.
      return target
        ? [target[0] + Math.sin(yaw) * STAND_M, target[2] + Math.cos(yaw) * STAND_M]
        : null;
    },
    steady(piece) {
      // The other hand on what receives the piece (the player's two-handed rule, `twoHand.ts`):
      // the launcher's fork for its ball, else the top of the holder or board it goes on, on the
      // side away from the socket as the teacher faces the bench.
      const key = canon(piece);
      if (key === BALL && takes !== null) {
        const ball = out.get(BALL);
        if (!ball || !stations.twoHandSocket(stationId, ball, held)) return null;
        return steadyOn(held.seat);
      }
      const board = wiring()?.parts.has(key) ? boardId() : null;
      const socketAt = this.at(`${board ? 'plug' : 'socket'}:${piece}`);
      if (!socketAt) return null;
      seatAt[0] = socketAt[0];
      seatAt[1] = socketAt[1];
      seatAt[2] = socketAt[2];
      const socket = board
        ? undefined
        : stations.dropSockets(stationId).find((s) => s.piece === key);
      const holder = socket?.holder ?? (board ? world.entity(board) : undefined) ?? out.get('base');
      if (!holder) return null;
      const [w, h] = holder.item.visual.size;
      const p = holder.pose.position;
      held.top[0] = p[0];
      held.top[1] = p[1] + h / 2;
      held.top[2] = p[2];
      held.halfWidth = w / 2;
      return steadyOn(seatAt);
    },
    door(ref, _dt) {
      const slot = slots.get(canon(ref.replace(/^cabinet:/, '')));
      const shelf = slot?.shelf;
      if (!shelf || shelf.kind !== 'cabinet') return true; // an open store has no door
      if (entityStates.get(shelf.cabinetId, 'open') !== true) {
        entityStates.set(shelf.cabinetId, 'open', true);
        opened.add(shelf.cabinetId);
      }
      const hinged = world.entity(shelf.cabinetId)?.item.hinged !== undefined;
      return !hinged || hinges.fraction(shelf.cabinetId) >= 1;
    },
    take(piece) {
      // The hand takes hold of it where it really is: off the board or the apparatus first (a run
      // may have moved it: a cart down its ramp, a ball where it landed).
      const key = canon(piece);
      const e = out.get(key);
      if (!e) return null;
      const board = plugged.get(key);
      if (board !== undefined) {
        deps.circuits?.unplugDemo(board, e.id);
        plugged.delete(key);
        if (!world.entity(e.id)) world.spawn(e);
      }
      if (fitted.has(key)) {
        stations.unfitDemo(e.id);
        fitted.delete(key);
      }
      return e.pose.position;
    },
    working(verb, _piece, phase, step) {
      // A slide or a screw goes along with the hand (a slid adjustment, a meter's zero).
      if (copies && verb === 'adjust' && step !== undefined && out.has('base')) {
        stations.workDemo(stationId, step, phase);
      }
    },
    did(verb, piece, step) {
      // The hand does it for real: the station's (or the board's) own rules, from where the hand is.
      const key = canon(piece);
      const e = out.get(key);
      const holder = out.get('base');
      if (!copies || !holder) return;
      const refused = (why: string | null) => {
        if (why !== null) {
          deps.log.warn(`Demo ${verb} of ${piece} for ${experimentId} was refused: ${why}`);
        }
      };
      switch (verb) {
        case 'fit': {
          if (!e) return;
          const socket = stations.dropSockets(stationId).find((s) => s.piece === piece);
          const why = socket
            ? stations.fitDemo(e.id, socket.holder.id, socket.mount.id)
            : 'no socket';
          if (why === null) fitted.add(key);
          refused(why);
          return;
        }
        case 'finish':
          if (e) refused(stations.finishDemo(e.id));
          return;
        case 'adjust':
          if (step !== undefined) refused(stations.workDemo(stationId, step, 1));
          return;
        case 'load':
          if (!e) return;
          refused(stations.loadDemo(stationId, e));
          // The launcher holds it now (and its run flies it): the hand has let go.
          fitted.add(key);
          return;
        case 'plug': {
          const board = boardId();
          const at = wiring()?.parts.get(piece);
          if (!e || !board || !at || !deps.circuits) {
            refused('no place for it on the board');
            return;
          }
          if (deps.circuits.plugDemo(board, e, at.edge, at.flip)) {
            fitted.add(key);
            plugged.set(key, board);
          } else refused('its place on the board is taken');
          return;
        }
        case 'lead': {
          const board = boardId();
          const leads = wiring()?.leads.get(piece) ?? [];
          if (!board || !deps.circuits) return;
          for (const [m, n] of leads) deps.circuits.leadDemo(board, m, n);
          return;
        }
      }
    },
    run(dt) {
      if (live) return live.state !== 'running'; // the station's own session: the game advances it
      if (!started) {
        started = true;
        const holder = out.get('base');
        // A run that is a switch closed: the hand closes it on the board (the station runs).
        const sw = wiring()?.switchPiece;
        const swEntity = sw === undefined ? undefined : out.get(canon(sw));
        const board = boardId();
        if (copies && holder && swEntity && board && deps.circuits) {
          deps.circuits.switchDemo(board, swEntity.id, true);
          const now = stations.view(holder.id)?.session ?? null;
          if (now?.state === 'running') {
            live = now;
            return false;
          }
        }
        if (copies && holder) {
          const why = stations.startDemo(holder.id);
          if (why === null) {
            live = stations.view(holder.id)?.session ?? null;
            if (live) return false;
          } else {
            deps.log.warn(
              `Demo run of ${experimentId} was refused on the bench (${why}): own session`,
            );
          }
        }
        session ??= deps.session(experimentId);
        if (!session) return true;
        session.setReady(true);
        const why = session.start();
        if (why) deps.log.warn(`Demo run of ${experimentId} cannot start: ${why}`);
        return why !== null;
      }
      if (session?.state === 'running') session.advance(dt);
      return session?.state !== 'running';
    },
  };
  let session: ExperimentSession | null = null;
  /** The station's own session while its real run goes. */
  let live: ExperimentSession | null = null;
  let started = false;
  const opened = new Set<string>();
  const out = new Map<string, WorldEntity>();
  const copyId = (p: Placement) => `${roomId}/${DEMO}${p.id}`;
  /** What each piece's copy is made of: the guide's placement for it, its item, params and turn. */
  const copyOf = new Map<
    string,
    { placement: Placement; item: ItemDefinition; params: WorldEntity['params']; rot: Quat }
  >();
  if (copies) {
    const make = (
      piece: string,
      placement: Placement,
      item: ItemDefinition,
      rot: Readonly<Quat>,
    ) => {
      const params: Record<string, WorldEntity['params'][string]> = { ...placement.params };
      Reflect.deleteProperty(params, SHELF_PARAM);
      // Its own station's piece, never the player's.
      if (typeof params.station === 'string') params.station = `${DEMO}${params.station}`;
      copyOf.set(piece, { placement, item, params, rot: [...rot] });
    };
    for (const [piece, slot] of slots) {
      const own = slot.pieces.find((p) => p.entityId === entityIds.get(piece)) ?? slot.pieces[0];
      if (own) make(piece, own.placement, own.item, slot.rotation);
    }
    for (const [piece, l] of loose) {
      make(piece, l.placement, l.item, quatFromYaw(l.placement.rotationY));
    }
    if (onDemoBench && base) {
      make('base', guide.station, stationItem, base.rot);
      homes.set('base', [...base.at]);
    } else if (fixed && stationItem && stationEntity) {
      make('base', guide.station, stationItem, stationEntity.pose.rotation);
      homes.set('base', [...stationEntity.pose.position]);
    }
  }
  /** The pieces the station holds fitted (it poses them), and whether the base was set down. */
  const fitted = new Set<string>();
  /** The parts plugged into a board (out of the world: the board draws them), by piece: the board. */
  const plugged = new Map<string, string>();
  /** The room's own objects out of the world while the demo's stand in their places (put back after). */
  const swapped: WorldEntity[] = [];
  let settled = false;

  /** The demo's piece `key`: a copy made in the stock (`<room>/demo.<placement>`), or the stock's own. */
  const spawnPiece = (key: string): WorldEntity | null => {
    const slot = slots.get(key);
    if (slot && !copies) return stock.release(slot);
    const own = copyOf.get(key);
    const home = homes.get(key);
    if (!own || !home) return null;
    // A piece lying in the room (or the apparatus standing there): the demo's in its very place,
    // the room's own out of the world meanwhile — the same thing, nothing seen to change. On a
    // dedicated `demo-bench`, never touch or despawn the player's own station or loose pieces.
    const original =
      slot || onDemoBench ? undefined : world.entity(`${roomId}/${own.placement.id}`);
    const inPlace =
      original !== undefined &&
      Math.hypot(
        original.pose.position[0] - home[0],
        original.pose.position[1] - home[1],
        original.pose.position[2] - home[2],
      ) < SAME_PLACE_M;
    const e: WorldEntity = {
      id: copyId(own.placement),
      roomId,
      item: own.item,
      pose: {
        position: [...home],
        rotation: inPlace ? [...original.pose.rotation] : [...own.rot],
      },
      params: own.params,
      vi: own.placement.vi,
    };
    if (world.entity(e.id)) return null;
    if (inPlace) {
      driver.stopDriving(original.id);
      world.despawn(original.id);
      swapped.push(original);
    }
    world.spawn(e);
    if (key === 'base') {
      deps.experiments.markDemo(e.id);
      // Every piece is placed for the demo's station at once, as the room's placements are for the
      // player's: its sockets and its staging layout are the same from the first.
      for (const [piece, c] of copyOf) {
        if (piece === 'base' || typeof c.params.piece !== 'string') continue;
        const material = c.params.material;
        const shelf = c.placement.params[SHELF_PARAM];
        stations.placeDemo(
          e.id,
          copyId(c.placement),
          c.params.piece,
          c.item.id,
          typeof material === 'string' ? material : null,
          typeof shelf === 'string' ? shelf : null,
        );
      }
    }
    return e;
  };

  /** The demo's board (a piece fitted on the base), its entity id, or null. */
  const boardId = (): string | null => {
    const board = guide.definition.workspace?.circuit?.board;
    const e = board === undefined ? undefined : out.get(canon(board));
    return e && fitted.has(canon(board ?? '')) ? e.id : null;
  };
  let layout: CircuitLayout | null | undefined;
  /** Where each wired part goes on the demo's board and which leads it needs (worked out once). */
  const wiring = (): CircuitLayout | null => {
    if (layout !== undefined) return layout;
    const board = boardId();
    const spec = board ? deps.circuits?.board(board)?.spec : undefined;
    if (!spec) return null;
    layout = circuitLayout(guide.definition.workspace?.setup ?? [], spec);
    return layout;
  };

  // An apparatus standing in its place or on the room's demo-bench: the demo's own there from the first.
  if (fixed || onDemoBench) {
    const b = spawnPiece('base');
    if (!b) return null;
    out.set('base', b);
    deps.events.publish('ObjectSettled', { entityId: b.id });
  }

  return {
    plan: demoPlan(guide, teacherTips, takes !== null && copies ? { load: BALL } : {}),
    world: world3,
    sync(director: DemoDirector) {
      for (const p of director.pieceIds()) {
        const key = canon(p);
        let e = out.get(key);
        if (!e) {
          e = spawnPiece(key) ?? undefined;
          if (!e) continue;
          out.set(key, e);
        }
        const where = director.where(p);
        // Taken off again (a redo): the station lets it go, the hand has it.
        if (fitted.has(key) && where === 'hand') {
          stations.unfitDemo(e.id);
          fitted.delete(key);
        }
        if (fitted.has(key)) continue; // the station holds and poses it
        driver.drive(e.id); // out of the physics: only the hand moves it
        const at = director.piecePos(p);
        if (!at) continue;
        for (let i = 0; i < 3; i++) e.pose.position[i] = at[i] ?? 0;
        const rot =
          where?.startsWith('slot:') || where?.startsWith('socket:') ? rots.get(key) : undefined;
        if (rot) for (let i = 0; i < 4; i++) e.pose.rotation[i] = rot[i] ?? 0;
        // The base set down at its place: the station works out where it stands now.
        if (copies && key === 'base' && where === 'slot:base' && !settled) {
          settled = true;
          deps.events.publish('ObjectSettled', { entityId: e.id });
        } else if (key === 'base' && where === 'hand') settled = false;
      }
    },
    dispose() {
      // Pieces first, the base (the station) last.
      const entities = [...out.values()].reverse();
      for (const e of entities) {
        driver.stopDriving(e.id);
        if (copies) {
          world.despawn(e.id);
          Reflect.deleteProperty(deps.objects, e.id);
        } else stock.restore(e.id);
      }
      if (copies) deps.experiments.markDemo(demoStation, false);
      // The room's own back in their places (the apparatus first, then what lies by it).
      for (const e of swapped) if (!world.entity(e.id)) world.spawn(e);
      swapped.length = 0;
      out.clear();
      fitted.clear();
      plugged.clear();
      // The cabinets it opened are shut again, as they were.
      for (const id of opened) entityStates.set(id, 'open', false);
      opened.clear();
    },
  };
}

/** Where an apparatus that stands in its place is worked at: its own place and turn. */
function standing(
  deps: DemoBuildDeps,
  e: WorldEntity,
): { at: Vec3; top: number; rot: Quat; yaw: number } | null {
  const size = deps.itemOf(e.item.id)?.visual.size;
  if (!size) return null;
  const [x, y, z] = e.pose.position;
  return {
    at: [x, y, z],
    top: y - size[1] / 2,
    rot: [...e.pose.rotation],
    yaw: yawOf(e.pose.rotation),
  };
}

const itemOfStation = (deps: DemoBuildDeps, guide: ExperimentGuide) =>
  deps.itemOf(guide.station.item);

/**
 * A stocked ball (an item tagged `tag`) of the scene's rooms: prefers the station's own stocked
 * balls in `preferredRoom` first (Phase N11, 2026-12-14), then any ball in `preferredRoom`, then
 * any active room.
 */
function ballSlot(
  deps: DemoBuildDeps,
  tag: string,
  preferredRoom?: string,
  preferredStation?: string,
): { slot: StockSlot; id: string } | null {
  const rooms = [...deps.world.activeRooms].sort((a, b) =>
    a.id === preferredRoom ? -1 : b.id === preferredRoom ? 1 : 0,
  );
  let fallback: { slot: StockSlot; id: string } | null = null;
  for (const room of rooms) {
    for (const p of room.placements) {
      if (typeof p.params[SHELF_PARAM] !== 'string') continue;
      if (!deps.itemOf(p.item)?.tags.includes(tag)) continue;
      const id = `${room.id}/${p.id}`;
      const slot = deps.stock.slotOf(id);
      if (!slot) continue;
      if (room.id === preferredRoom && p.params.station === preferredStation) return { slot, id };
      fallback ??= { slot, id };
    }
  }
  return fallback;
}

/** Where the demo's parts go on its board, and the leads each needs drawn (`circuitLayout`). */
interface CircuitLayout {
  /** By piece: the board's edge it is plugged into, and whether its + is at the higher hole. */
  readonly parts: ReadonlyMap<string, { readonly edge: number; readonly flip: boolean }>;
  /** By piece: the leads its step draws (holes or posts). */
  readonly leads: ReadonlyMap<string, readonly (readonly [number, number])[]>;
  /** The piece that is the switch whose closing is RUN, if any. */
  readonly switchPiece?: string;
}

/**
 * The circuit the wiring steps ask for, laid out on a board (pure): one loop along the board's
 * holes row by row (a snake) — the switch, the parts in series, then the load, each with its +
 * towards the source's + — from the supply's + post back to its − post, or closed through the cell
 * that is the source; each meter across (the load or the source) on two holes of its own at the far
 * end of the board, led to the ends of what it measures. Each step's leads are its own: the loop's
 * with the first part of it plugged, a meter's with it.
 */
export function circuitLayout(steps: readonly SetupStep[], spec: BoardSpec): CircuitLayout | null {
  const wired = steps.filter((s) => s.by === 'switch' || s.by === 'connect');
  const source = wired.find((s) => s.connect?.as === 'source');
  const meters = wired.filter((s) => s.connect?.as === 'across');
  const rank = (s: SetupStep) => (s.by === 'switch' ? 0 : s.connect?.as === 'series' ? 1 : 2);
  const chain = wired
    .filter((s) => s !== source && !meters.includes(s))
    .sort((a, b) => rank(a) - rank(b));
  // The holes in a snake: along row 0, back along row 1, and so on.
  const path: number[] = [];
  for (let r = 0; r < spec.rows; r++) {
    for (let k = 0; k < spec.cols; k++)
      path.push(r * spec.cols + (r % 2 === 0 ? k : spec.cols - 1 - k));
  }
  const needed = chain.length + (source ? 1 : 0) + 1 + meters.length * 2;
  if (chain.length === 0 || needed > path.length) return null;
  const edgeOf = (m: number, n: number): number => {
    for (let e = 0; e < edgeCount(spec); e++) {
      const [a, b] = edgeNodes(spec, e);
      if ((a === m && b === n) || (a === n && b === m)) return e;
    }
    return -1;
  };
  /** A part from hole `plus` (its + terminal) to the next hole `minus`. */
  const part = (plus: number, minus: number) => {
    const edge = edgeOf(plus, minus);
    return { edge, flip: edgeNodes(spec, edge)[0] !== plus };
  };
  const parts = new Map<string, { edge: number; flip: boolean }>();
  const leads = new Map<string, [number, number][]>();
  const at = (i: number) => path[i] ?? -1;
  chain.forEach((s, i) => parts.set(s.place, part(at(i), at(i + 1))));
  const k = chain.length;
  const first = chain[0]?.place ?? '';
  const loop: [number, number][] = [];
  let plus: number;
  let minus: number;
  if (source) {
    // The cell after the last part, its + at the next hole, led back to the loop's start.
    parts.set(source.place, part(at(k + 1), at(k)));
    loop.push([at(k + 1), at(0)]);
    plus = at(0);
    minus = at(k);
  } else {
    loop.push([plusPost(spec), at(0)], [at(k), minusPost(spec)]);
    plus = at(0);
    minus = at(k);
  }
  leads.set(first, loop);
  // The load's ends, as the loop reaches them from the + side.
  const loadAt = chain.findIndex((s) => s.connect?.as === 'load');
  const loadEnd = chain.reduce((last, s, i) => (s.connect?.as === 'load' ? i + 1 : last), -1);
  meters.forEach((s, j) => {
    const a = at(path.length - 1 - 2 * j);
    const b = at(path.length - 2 - 2 * j);
    if (edgeOf(a, b) < 0) return;
    parts.set(s.place, part(a, b));
    const ofSource = s.connect?.of === 'source';
    const to: [number, number] = ofSource || loadAt < 0 ? [plus, minus] : [at(loadAt), at(loadEnd)];
    leads.set(s.place, [
      [a, to[0]],
      [b, to[1]],
    ]);
  });
  const sw = chain.find((s) => s.by === 'switch');
  return { parts, leads, ...(sw ? { switchPiece: sw.place } : {}) };
}

/** A point `d` m in front of a cabinet's face (its frame's +z), at height `y` (0: its centre's). */
function front(
  shelf: { readonly position: Readonly<Vec3>; readonly yaw: number },
  d: number,
  y: number,
  out: Vec3,
): Vec3 {
  out[0] = shelf.position[0] + Math.sin(shelf.yaw) * d;
  out[1] = y;
  out[2] = shelf.position[2] + Math.cos(shelf.yaw) * d;
  return out;
}

/** Placement ids of dedicated teacher demo benches (`params.demo === true`) in `room`. */
function demoBenches(
  room: ExperimentGuide['room'],
  itemOf: (id: string) => ItemDefinition | undefined,
): string[] {
  const out: string[] = [];
  for (const p of room.placements) {
    if (p.params.demo !== true) continue;
    if ((itemOf(p.item)?.workPositions?.length ?? 0) > 0) out.push(p.id);
  }
  return out;
}

/**
 * The free work place of the guide's room the teacher goes to with the base: when the room has a
 * dedicated `demo-bench` (`params.demo === true`, Phase N11 2026-12-14), ONLY those demo benches
 * are considered (never a player's station bench); otherwise any free bench with work positions.
 * Nearest to the teacher where no apparatus stands and none of the player's pieces lie (`CLEAR_M`).
 */
function benchPlace(
  deps: DemoBuildDeps,
  guide: ExperimentGuide,
  teacher: { readonly x: number; readonly z: number },
): { at: Vec3; top: number; rot: Quat; yaw: number } | null {
  const { world } = deps;
  const size = deps.itemOf(guide.station.item)?.visual.size;
  if (!size) return null;
  const dedicated = demoBenches(guide.room, deps.itemOf);
  const candidates = dedicated.length > 0 ? dedicated : freeBenches(guide.room, deps.itemOf);
  const point: Vec3 = [0, 0, 0];
  let best: { at: Vec3; top: number; rot: Quat; yaw: number } | null = null;
  let bestD = Infinity;
  for (const id of candidates) {
    const bench = world.entity(`${guide.room.id}/${id}`);
    for (const place of bench?.item.workPositions ?? []) {
      if (!bench) continue;
      workPoint(bench, place.at, point);
      const taken = [...world.allEntities()].some((e) => {
        if (e === bench || e.id.includes(`/${DEMO}`)) return false;
        // An apparatus, or a piece of an experiment (out of its store: the player's), near it.
        const mine =
          typeof e.params.experimentId === 'string' || typeof e.params.piece === 'string';
        return (
          mine &&
          Math.hypot(e.pose.position[0] - point[0], e.pose.position[2] - point[2]) <=
            Math.max(WORK_SNAP_M, CLEAR_M)
        );
      });
      const d = Math.hypot(point[0] - teacher.x, point[2] - teacher.z);
      if (taken || d >= bestD) continue;
      bestD = d;
      best = {
        at: [point[0], point[1] + size[1] / 2, point[2]],
        top: point[1],
        rot: [...bench.pose.rotation],
        yaw: yawOf(bench.pose.rotation),
      };
    }
  }
  return best;
}
