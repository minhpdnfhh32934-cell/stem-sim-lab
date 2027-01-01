import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import { rayBox, rotate, type Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { EntityStates } from '../../world/EntityStates';
import type { WorldEntity } from '../../world/World';
import { headingOf, type SetDownPose } from '../interaction/hold';
import type { InteractionAction } from '../interaction/InteractionSystem';
import { type AttachKind, MOUNTING, WIRING, type SetupStep } from '../../simulation/experiment';
import { SERVES_PIECE_KEY } from './assembly';
import { inferAttachKind, nextSetupStep, orderAssemblySteps } from './assemblyOrder';
import { quarterOf, wrapAngle } from './fitting';
import {
  guideSettings,
  keyOfRun,
  type NextLike,
  resultsPieceOf,
  runPieceOf,
  type RunWay,
  settingChoices,
  settingMilestone,
  settingName,
  targetPiece,
} from './guideCard';
import { NEAR_M } from './nearby';
import type {
  DropSocket,
  FitPreview,
  FitSocket,
  FitState,
  KeptAt,
  LoosePiece,
  PieceWhere,
  StationView,
} from './StationSystem';
import { AT_WORK_KEY } from './workPositions';

/** How a piece of the apparatus stands, as the column marks it (one accent colour per state). */
export type PieceMark = 'fitted' | 'missing' | 'wrong' | 'unfinished';
/** How an adjustment stands: within its standard, off it, or not done yet. */
export type AdjustMark = 'ok' | 'off' | 'pending';
/**
 * Where a piece not fitted yet is (owner's feedback 2026-12-04): in the hands, brought (lying by the
 * apparatus), lying elsewhere, or still in its store ("not brought").
 */
export type Brought = 'hand' | 'near' | 'away' | 'stored';

/** The assembly view's right column (Phase N8a), its texts in the current language. */
export interface AssemblyColumn {
  readonly name: string;
  readonly purpose: string;
  readonly specs: readonly { readonly label: string; readonly value: string }[];
  readonly pieces: readonly {
    readonly name: string;
    readonly mark: PieceMark;
    /** Not fitted: where it is (null when fitted). */
    readonly brought: Brought | null;
    /** Not brought: where to fetch it ("Glass-fronted cabinet, shelf C1"); else ''. */
    readonly hint: string;
  }[];
  readonly steps: readonly {
    readonly text: string;
    readonly done: boolean;
    /** The step the next action is (owner's feedback 2026-12-04: the current step marked). */
    readonly current: boolean;
  }[];
  readonly adjustments: readonly {
    readonly text: string;
    readonly standard: string;
    readonly mark: AdjustMark;
  }[];
  readonly notices: readonly string[];
  /** The piece in the hands now, by name, or null. */
  readonly held: string | null;
}

/**
 * One piece in the assembly view's tray (owner's feedback 2026-12-04): a loose piece brought by the
 * apparatus, or the one in the hands — dimmed when it is nothing still to fit here.
 */
export interface TrayPiece {
  readonly entityId: string;
  readonly name: string;
  /** Its colour and box (m), for its swatch. */
  readonly color: string;
  readonly size: Readonly<Vec3>;
  /** It could be a piece still to fit here (else dimmed, never hidden). */
  readonly usable: boolean;
  readonly inHand: boolean;
  /** The piece the next action fits (highlighted). */
  readonly next: boolean;
}

/**
 * The single next action at a station with an assembly view (owner's feedback 2026-12-04: always
 * say the concrete next step), in the current language. `entityId`: the piece it is about (the one
 * to drag, to finish); `socket`: the place it goes ("<holder id>/<mount id>", glowing on the model);
 * `step`: the setup step it does.
 */
export type NextAction = NextLike;

/** A piece being dragged in the view (owner's feedback 2026-12-04). */
export interface AssemblyDrag {
  readonly entityId: string;
  /** The socket under the pointer (the open view's `targets()`), or null. */
  readonly socket: DropSocket | null;
  /** What letting go there would do: fitted right, fitted WRONG, refused; null over no socket. */
  readonly verdict: 'right' | 'wrong' | 'refused' | null;
  /** Why it would be refused there, or null. */
  readonly reason: string | null;
  /** Where the pointer's ray passes the apparatus (world): the dragged piece drawn there off a socket. */
  readonly point: Readonly<Vec3>;
  /** It came from the hands (let go off a place, it stays there). */
  readonly fromHand: boolean;
}

/** The one-time coach's id among the hints seen (`progression.seen`). */
export const COACH_HINT = 'assembly.coach';

export interface AssemblySystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  texts: Texts;
  entityStates: EntityStates;
  world: { entity(id: string): WorldEntity | undefined };
  stations: {
    view(stationId: string): StationView | null;
    assemblyAt(entityId: string): string | null;
    pieceEntityId(stationId: string, piece: string): string | null;
    reached(stationId: string, milestone: string): boolean;
    fitSockets(stationId: string): FitSocket[];
    fitState(entityId: string): FitState | null;
    dropSockets(stationId: string): DropSocket[];
    loosePieces(stationId: string, radius?: number): LoosePiece[];
    looseOf(stationId: string, entityId: string): LoosePiece | null;
    findPiece(stationId: string, piece: string, radius?: number): PieceWhere;
    whereKept(stationId: string, piece: string): KeptAt | null;
    fitPreview(entityId: string, holderId: string, mountId: string): FitPreview;
    aimSocket(holderId: string | null, mountId?: string | null): void;
  };
  interaction: {
    addOffer(offer: (targetId: string) => InteractionAction | null): () => void;
    readonly heldEntity: WorldEntity | null;
    readonly focused: { readonly id: string } | null;
    primaryAction(targetId: string): InteractionAction | null;
    perform(targetId: string, actionId: string): boolean;
    interact(): boolean;
    grabNow(entityId: string): boolean;
    putDownAt(pose: Readonly<SetDownPose>): boolean;
    turn(direction: 1 | -1): boolean;
    turnLoose(entityId: string, direction: 1 | -1): boolean;
    aimNow(): void;
  };
}

/**
 * The assembly view (Phase N8a, docs/phase-n8-real-lab.md): E on an apparatus set down whose
 * experiment has `workspace.assembly` offers Assemble; it opens a split screen — the apparatus in
 * 3D, the empty sockets outlined, beside a column with everything about it (`column`). One at a
 * time (`state.session.assembly`, never saved). The player stands still; the world goes on (a run
 * started from the view runs, as at the Explain view). While it is open the mouse aims the hands
 * (`pointer`: `state.session.aim`), so a click in the view or E is the same fit, finish or wiring
 * as E at the crosshair — one path, the stations' rules. Esc or its Close leaves; leaving the
 * scene, the station going, or another view opening closes it.
 *
 * Owner's feedback 2026-12-04: it works with the pieces brought and set down by the apparatus
 * (`tray`, within NEAR_M of its box) and the one in the hands; a piece is dragged from the tray (or
 * where it lies) onto a socket (`startDrag`, `dragPointer`, `endDrag`): it stays where it lies
 * meanwhile, its see-through copy following the pointer (the wheel turns it there: `turnDragged`);
 * the socket under the pointer says what letting go would do (the fit API's own plan:
 * `fitPreview`); letting go puts it in the hands and fits it through the same fit as E at the socket
 * — right, WRONG (it runs so) or refused with the reason, the piece then left where it lay. The
 * single next action (`next`) is said in the view and on the HUD's objective card; a coach says
 * how, once per save.
 *
 * It also offers each fitted piece's next finishing action (a screw, a lead's end, a clamp) ahead of
 * its own actions, in the view and out of it.
 */
export class AssemblySystem implements GameSystem {
  readonly id = 'assembly';
  private readonly subscriptions = new Disposables();
  /** Assemble with empty hands (E), and with a piece in hand (the second key: E fits it). */
  private readonly assemble: InteractionAction;
  private readonly assembleHeld: InteractionAction;
  /** The open view's drop sockets, read again after a change (`targets`). */
  private socketList: DropSocket[] = [];
  private socketsStale = true;
  /** The drag under way, its state written in place. */
  private drag: {
    entityId: string;
    socket: DropSocket | null;
    verdict: 'right' | 'wrong' | 'refused' | null;
    reason: string | null;
    point: Vec3;
    fromHand: boolean;
    /** The quarter turn the verdict was read at (a wheel turn reads it again). */
    quarter: number;
  } | null = null;
  private coachShown = false;
  private readonly at: Vec3 = [0, 0, 0];
  private readonly half: Vec3 = [0, 0, 0];

  constructor(private readonly deps: AssemblySystemDeps) {
    const { texts } = deps;
    let target = '';
    const action = (withHeld: boolean): InteractionAction => ({
      id: 'assemble',
      get label() {
        return texts.ui('action.assemble', 'Assemble');
      },
      withHeld,
      extra: withHeld,
      isAvailable: () => true,
      perform: () => {
        this.open(target);
      },
    });
    this.assemble = action(false);
    this.assembleHeld = action(true);
    // The offer is asked for a target, then performed: the action objects remember it.
    this.offerAssemble = (targetId) => {
      if (!this.canAssemble(targetId)) return null;
      target = targetId;
      return this.deps.interaction.heldEntity ? this.assembleHeld : this.assemble;
    };
  }

  private readonly offerAssemble: (targetId: string) => InteractionAction | null;

  /** The open view's station and whether its completed model is shown, or null. */
  get current(): { readonly stationId: string; readonly completed: boolean } | null {
    return this.deps.state.session.assembly ?? null;
  }

  /** The drag under way, or null. */
  get dragging(): AssemblyDrag | null {
    return this.drag;
  }

  /** The first-time coach is shown (owner's feedback 2026-12-04). */
  get coach(): boolean {
    return this.coachShown && this.current !== null;
  }

  init(): void {
    const { events, interaction } = this.deps;
    const s = this.subscriptions;
    s.add(interaction.addOffer(this.offerAssemble));
    s.add(interaction.addOffer((targetId) => this.offerFinish(targetId)));
    s.add(interaction.addOffer((targetId) => this.offerFinishWrong(targetId)));
    s.add(events.subscribe('SceneLoading', () => this.close()));
    for (const name of ['ExplainOpened', 'WorkspaceOpened', 'ConversationOpened'] as const) {
      s.add(events.subscribe(name, () => this.close()));
    }
    s.add(
      events.subscribe('ObjectGrabbed', ({ entityId }) => {
        if (entityId === this.current?.stationId) this.close();
      }),
    );
    s.add(
      events.subscribe('SceneDetached', () => {
        const open = this.current;
        if (open && this.deps.stations.assemblyAt(open.stationId) === null) this.close();
      }),
    );
    // The dragged piece let go by anything but the drop (out of reach, despawned): the drag ends.
    s.add(
      events.subscribe('ObjectReleased', ({ entityId }) => {
        if (this.drag?.entityId === entityId && !this.dropping) this.endDragState();
      }),
    );
    const stale = () => {
      this.socketsStale = true;
    };
    for (const name of [
      'AssemblyOpened',
      'ExperimentStationChanged',
      'ObjectGrabbed',
      'ObjectReleased',
      'ObjectSettled',
    ] as const) {
      s.add(events.subscribe(name, stale));
    }
  }

  update(): void {
    const open = this.current;
    if (!open) return;
    if (
      this.deps.state.session.phase !== 'playing' ||
      this.deps.stations.assemblyAt(open.stationId) === null
    ) {
      this.close();
      return;
    }
    // A wheel turn while dragging over a socket: what letting go would do read again (no allocation
    // until the quarter turn changes).
    const drag = this.drag;
    if (drag?.socket) {
      const quarter = this.quarterOn(drag.entityId, drag.socket);
      if (quarter !== drag.quarter) this.judge(drag, drag.socket);
    }
  }

  /**
   * Whether Assemble is offered on `targetId`: an apparatus whose experiment has an assembly view,
   * set down (a portable one at a bench's work position), with no other view open — with empty
   * hands, or holding a piece (brought from its cabinet: E fits it at the aim, G opens the view).
   */
  canAssemble(targetId: string): boolean {
    const { stations, world, entityStates, interaction, state } = this.deps;
    const held = interaction.heldEntity;
    if (this.current || (held && typeof held.params.piece !== 'string')) return false;
    if (held?.id === targetId) return false;
    if (stations.assemblyAt(targetId) === null) return false;
    const entity = world.entity(targetId);
    if (!entity) return false;
    if (entity.item.portable && entityStates.get(targetId, AT_WORK_KEY) !== true) return false;
    const session = state.session;
    return (
      (session.explain ?? null) === null &&
      (session.workspace ?? null) === null &&
      (session.conversation ?? null) === null &&
      (session.paper ?? null) === null
    );
  }

  /** Opens the view at station `stationId` (its close-up first); false when it cannot. */
  open(stationId: string): boolean {
    if (this.current?.stationId === stationId) return true;
    if (this.deps.stations.assemblyAt(stationId) === null) return false;
    this.close();
    const { session } = this.deps.state;
    session.assembly = { stationId, completed: false };
    // Nothing is aimed at until the pointer is on the view.
    session.aim = { origin: [0, 0, 0], dir: [0, 0, -1], off: true };
    this.socketsStale = true;
    // The first time in this save, the coach says how (owner's feedback 2026-12-04).
    this.coachShown = !this.deps.state.progression.seen.includes(COACH_HINT);
    this.deps.events.publish('AssemblyOpened', { stationId });
    return true;
  }

  /** Shows the completed model (true), or the close-up again (false); toggles without one. */
  showCompleted(completed?: boolean): void {
    const open = this.current;
    if (!open) return;
    const next = completed ?? !open.completed;
    if (next === open.completed) return;
    if (next) this.cancelDrag();
    this.deps.state.session.assembly = { stationId: open.stationId, completed: next };
    // The completed model is to look at: the hands aim at nothing meanwhile.
    if (next) this.pointerOff();
    this.deps.events.publish('AssemblyChanged', { stationId: open.stationId, completed: next });
  }

  /** Closes the view; false if none was open. */
  close(): boolean {
    const open = this.current;
    if (!open) return false;
    this.cancelDrag();
    const { session } = this.deps.state;
    session.assembly = null;
    session.aim = null;
    this.coachShown = false;
    this.deps.events.publish('AssemblyClosed', { stationId: open.stationId });
    return true;
  }

  /** The coach put away: seen in this save (it is not shown again by itself). */
  dismissCoach(): void {
    const seen = this.deps.state.progression.seen;
    if (!seen.includes(COACH_HINT)) seen.push(COACH_HINT);
    if (!this.coachShown) return;
    this.coachShown = false;
    this.deps.events.publish('AssemblyCoachChanged', { shown: false });
  }

  /** The coach again (its `?` button), while the view is open. */
  showCoach(): void {
    if (!this.current || this.coachShown) return;
    this.coachShown = true;
    this.deps.events.publish('AssemblyCoachChanged', { shown: true });
  }

  /**
   * The pointer's ray through the close-up's camera (world): the hands aim along it now. Ignored
   * while no view is open or its completed model is shown. Copied in place (no allocation).
   */
  pointer(origin: Readonly<Vec3>, dir: Readonly<Vec3>): void {
    const aim = this.deps.state.session.aim;
    const open = this.current;
    if (!aim || !open || open.completed) return;
    for (let i = 0; i < 3; i++) {
      aim.origin[i] = origin[i] ?? 0;
      aim.dir[i] = dir[i] ?? 0;
    }
    aim.off = false;
  }

  /** The pointer left the close-up (onto the column, a button): nothing is aimed at. */
  pointerOff(): void {
    const aim = this.deps.state.session.aim;
    if (aim) aim.off = true;
  }

  /** The open view's sockets (fitted in detail), for the outlines; none when closed. */
  sockets(): FitSocket[] {
    const open = this.current;
    return open ? this.deps.stations.fitSockets(open.stationId) : [];
  }

  /**
   * The open view's drop sockets (every place a piece is put on by hand now, fitted in detail or
   * not): the outlines and what a drag is let go on. Read again after a change; the same list until
   * then (asked every frame by the close-up: no allocation).
   */
  targets(): readonly DropSocket[] {
    const open = this.current;
    if (!open) return EMPTY;
    if (this.socketsStale) {
      this.socketList = this.deps.stations.dropSockets(open.stationId);
      this.socketsStale = false;
    }
    return this.socketList;
  }

  /**
   * Phase N8c: a click (on a press, never per frame) with nothing in focus but an empty socket's
   * outline under the pointer — one not on the apparatus' own box: the pendulum's gate at the bob,
   * its clamp under the beam — fits the held piece as E aimed at the apparatus does (the station's
   * rule then takes the socket the pointer meets). False if no socket is met or nothing happened.
   */
  fitAtPointer(): boolean {
    const open = this.current;
    const aim = this.deps.state.session.aim;
    const { interaction } = this.deps;
    if (!open || open.completed || !aim || aim.off || !interaction.heldEntity) return false;
    if (interaction.focused !== null) return false;
    const at: Vec3 = [0, 0, 0];
    const half: Vec3 = [0, 0, 0];
    const met = this.sockets().some(({ holder, at: local, size, occupant }) => {
      if (occupant !== null) return false;
      rotate(holder.pose.rotation, local, at);
      for (let i = 0; i < 3; i++) {
        at[i] = (at[i] ?? 0) + (holder.pose.position[i] ?? 0);
        half[i] = (size[i] ?? 0) / 2;
      }
      return rayBox(aim.origin, aim.dir, at, half, holder.pose.rotation) !== null;
    });
    const action = met ? interaction.primaryAction(open.stationId) : null;
    return action ? interaction.perform(open.stationId, action.id) : false;
  }

  // ---- Owner's feedback 2026-12-04: the tray and the drag --------------------------------------

  /**
   * The open view's tray: the piece in the hands first, then the loose pieces by the apparatus
   * (within NEAR_M of its box), each usable or dimmed, the next one to fit marked. Made when asked
   * (on a change).
   */
  tray(): TrayPiece[] {
    const open = this.current;
    if (!open) return [];
    const { stations, interaction, texts } = this.deps;
    const next = this.next(open.stationId, true)?.entityId ?? null;
    const out: TrayPiece[] = [];
    const add = (loose: LoosePiece, inHand: boolean) =>
      out.push({
        entityId: loose.entityId,
        name: texts.of(loose.item, 'displayName'),
        color: loose.item.visual.color,
        size: loose.item.visual.size,
        usable: loose.pieces.length > 0,
        inHand,
        next: loose.entityId === next,
      });
    const held = interaction.heldEntity;
    const inHand = held ? stations.looseOf(open.stationId, held.id) : null;
    if (inHand) add(inHand, true);
    for (const loose of stations.loosePieces(open.stationId, NEAR_M)) add(loose, false);
    return out;
  }

  /**
   * The loose piece by the apparatus whose box the pointer's ray meets first — a press on it starts
   * its drag where it lies — among those drawn now (`shown`: the close-up hides the room clear of the
   * apparatus); null: none. Asked on a press, never per frame.
   */
  pieceAt(
    origin: Readonly<Vec3>,
    dir: Readonly<Vec3>,
    shown: (entityId: string) => boolean,
  ): string | null {
    const open = this.current;
    if (!open || open.completed) return null;
    let best = Infinity;
    let found: string | null = null;
    for (const loose of this.deps.stations.loosePieces(open.stationId, NEAR_M)) {
      const entity = this.deps.world.entity(loose.entityId);
      if (!entity || !shown(loose.entityId)) continue;
      for (let i = 0; i < 3; i++) this.half[i] = (entity.item.visual.size[i] ?? 0) / 2;
      const t = rayBox(origin, dir, entity.pose.position, this.half, entity.pose.rotation);
      if (t !== null && t < best) {
        best = t;
        found = loose.entityId;
      }
    }
    return found;
  }

  /**
   * Starts dragging piece `entityId` (pressed on in the tray or where it lies): the one in the
   * hands, or a loose one by the apparatus — left where it lies until it is let go (its copy follows
   * the pointer), so nothing is carried through the apparatus meanwhile. False — said why when the
   * hands are full — when it cannot be.
   */
  startDrag(entityId: string): boolean {
    const open = this.current;
    const { interaction, world, stations, events, texts } = this.deps;
    if (!open || open.completed || this.drag) return false;
    const entity = world.entity(entityId);
    if (!entity) return false;
    const held = interaction.heldEntity;
    const fromHand = held?.id === entityId;
    if (held && !fromHand) {
      events.publish('ActionBlocked', {
        entityId,
        actionId: 'grab',
        reason: texts.ui(
          'assembly.handsFull',
          'Your hands are full: fit or put away the {name} first.',
          { name: texts.of(held.item, 'displayName') },
        ),
      });
      return false;
    }
    if (!fromHand) {
      const loose = stations
        .loosePieces(open.stationId, NEAR_M)
        .some((p) => p.entityId === entityId);
      if (!loose) return false;
    }
    const { position } = entity.pose;
    this.drag = {
      entityId,
      socket: null,
      verdict: null,
      reason: null,
      point: [position[0], position[1], position[2]],
      fromHand,
      quarter: -1,
    };
    events.publish('AssemblyDragChanged', { stationId: open.stationId, entityId });
    return true;
  }

  /**
   * The wheel (or ⟲ ⟳) while dragging: the piece turns a step about the vertical — in the hands as
   * any held piece turns, or where it lies (it needs room there). True when taken for the turn.
   */
  turnDragged(direction: 1 | -1): boolean {
    const drag = this.drag;
    if (!drag) return false;
    const { interaction } = this.deps;
    return drag.fromHand
      ? interaction.turn(direction)
      : interaction.turnLoose(drag.entityId, direction);
  }

  /**
   * The pointer moved while dragging (its ray through the close-up): the hands aim along it, the
   * socket under it is found and what letting go there would do is read (on a change of socket or
   * of the piece's quarter turn); off a socket the piece is drawn where the ray passes the apparatus.
   */
  dragPointer(origin: Readonly<Vec3>, dir: Readonly<Vec3>): void {
    const drag = this.drag;
    const open = this.current;
    if (!drag || !open) return;
    this.pointer(origin, dir);
    let best = Infinity;
    let hovered: DropSocket | null = null;
    for (const socket of this.targets()) {
      if (socket.occupant !== null && socket.occupant !== drag.entityId) continue;
      const { position, rotation } = socket.holder.pose;
      rotate(rotation, socket.at, this.at);
      for (let i = 0; i < 3; i++) {
        this.at[i] = (this.at[i] ?? 0) + (position[i] ?? 0);
        this.half[i] = (socket.size[i] ?? 0) / 2;
      }
      const d = rayBox(origin, dir, this.at, this.half, rotation);
      if (d !== null && d < best) {
        best = d;
        hovered = socket;
      }
    }
    // Off a socket: where the ray passes nearest the apparatus' centre.
    const centre = this.deps.world.entity(open.stationId)?.pose.position;
    if (centre) {
      const t = Math.max(
        0.1,
        (centre[0] - origin[0]) * dir[0] +
          (centre[1] - origin[1]) * dir[1] +
          (centre[2] - origin[2]) * dir[2],
      );
      for (let i = 0; i < 3; i++) drag.point[i] = (origin[i] ?? 0) + (dir[i] ?? 0) * t;
    }
    if (hovered !== drag.socket) this.judge(drag, hovered);
  }

  /** The pointer left the stage while dragging: over no socket. */
  dragOff(): void {
    const drag = this.drag;
    if (drag?.socket) this.judge(drag, null);
    // Off the close-up (the tray, the column): nothing aimed at, so nothing takes it there.
    if (drag) this.pointerOff();
  }

  /**
   * Lets the dragged piece go. On a socket it may go on (right or WRONG) the hands take it and fit
   * it there through the fit API — the attach action at that socket, as E aimed at it (one path:
   * refused there, the reason is said); off any socket, whatever is under the pointer takes it as a
   * click would (a circuit board: plugged where its holes are lit). Not taken, it stays where it
   * lay (or in the hands it came from). Returns how it went.
   */
  endDrag(): GameEvents['AssemblyDropped']['result'] | null {
    const drag = this.drag;
    const open = this.current;
    if (!drag || !open) return null;
    const { interaction, stations, events, world } = this.deps;
    const socket = drag.socket;
    const aimed = this.deps.state.session.aim?.off === false;
    let reason: string | null = null;
    const blocked = events.subscribe('ActionBlocked', (e) => {
      reason = e.reason;
    });
    let taken = false;
    this.dropping = true;
    try {
      if (socket && drag.verdict === 'refused') {
        reason = drag.reason;
        if (reason) {
          events.publish('ActionBlocked', { entityId: drag.entityId, actionId: 'attach', reason });
        }
      } else if (socket || aimed) {
        taken = this.take(drag.entityId, drag.fromHand, socket, world, interaction, stations);
      }
    } finally {
      this.dropping = false;
      blocked();
    }
    let result: GameEvents['AssemblyDropped']['result'];
    if (taken) {
      result = stations.fitState(drag.entityId)?.mistake ? 'wrong' : 'fitted';
      // Its finishing actions are offered next (the column, the next action); the coach is done.
      this.dismissCoach();
    } else if (reason !== null) result = 'refused';
    else result = drag.fromHand ? 'kept' : 'returned';
    const entityId = drag.entityId;
    this.endDragState();
    events.publish('AssemblyDropped', {
      stationId: open.stationId,
      entityId,
      result,
      reason: result === 'refused' ? reason : null,
    });
    return result;
  }

  /**
   * The drop itself: the piece into the hands now (its own Grab, its guards asked — unless it came
   * from them), then the attach action at `socket` (named for the fit) or, off any socket, what the
   * pointer is on takes it as a click; not taken, back where it lay (it never left: the hands only
   * held it for the fit, within this call). True when it was taken.
   */
  private take(
    entityId: string,
    fromHand: boolean,
    socket: DropSocket | null,
    world: AssemblySystemDeps['world'],
    interaction: AssemblySystemDeps['interaction'],
    stations: AssemblySystemDeps['stations'],
  ): boolean {
    const entity = world.entity(entityId);
    if (!entity) return false;
    const { position: p, rotation: q } = entity.pose;
    const origin: SetDownPose = {
      position: [p[0], p[1], p[2]],
      rotation: [q[0], q[1], q[2], q[3]],
    };
    if (!fromHand && !interaction.grabNow(entityId)) return false;
    if (socket) {
      stations.aimSocket(socket.holder.id, socket.mount.id);
      try {
        interaction.perform(socket.holder.id, 'attach');
      } finally {
        stations.aimSocket(null);
      }
    } else {
      interaction.aimNow(); // what the pointer is on, for the piece now in the hands
      if (interaction.focused) interaction.interact();
    }
    const taken = interaction.heldEntity?.id !== entityId;
    if (!taken && !fromHand) interaction.putDownAt(origin);
    return taken;
  }

  /** The drag given up (Esc, a cancelled pointer, the view closing): the piece stays where it was. */
  cancelDrag(): void {
    this.endDragState();
  }

  /** Whether a drop is being made (the piece's own release is then not the drag ending). */
  private dropping = false;

  private endDragState(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.pointerOff();
    const open = this.current;
    if (open) {
      this.deps.events.publish('AssemblyDragChanged', {
        stationId: open.stationId,
        entityId: null,
      });
    }
  }

  /** What letting the dragged piece go on `socket` would do, read now (the fit API's plan). */
  private judge(drag: NonNullable<AssemblySystem['drag']>, socket: DropSocket | null): void {
    drag.socket = socket;
    drag.quarter = socket ? this.quarterOn(drag.entityId, socket) : -1;
    if (!socket) {
      drag.verdict = null;
      drag.reason = null;
    } else {
      const preview = this.deps.stations.fitPreview(
        drag.entityId,
        socket.holder.id,
        socket.mount.id,
      );
      drag.verdict = preview.ok ? (preview.wrong ? 'wrong' : 'right') : 'refused';
      drag.reason = preview.ok ? null : preview.reason;
    }
    const open = this.current;
    if (open) {
      this.deps.events.publish('AssemblyDragChanged', {
        stationId: open.stationId,
        entityId: drag.entityId,
      });
    }
  }

  /** The dragged piece's quarter turn against `socket`'s holder (a wheel turn changes it). */
  private quarterOn(entityId: string, socket: DropSocket): number {
    const piece = this.deps.world.entity(entityId);
    if (!piece) return -1;
    return quarterOf(
      wrapAngle(headingOf(piece.pose.rotation) - headingOf(socket.holder.pose.rotation)),
    );
  }

  // ---- Owner's feedback 2026-12-04: the single next action -------------------------------------

  /**
   * The next action at station `stationId` (with an assembly view), or null: none (no assembly
   * view, or everything to assemble done — its procedure goes on). In order: the apparatus set at a
   * work position; a fitted piece's finishing action; the first setup step still to do — a piece to
   * fetch (from its store, by name and shelf), to bring over, to fit (`inView`: dragged onto its lit
   * place; outside: E at it or the view opened), or a hand step's own instruction.
   */
  next(stationId: string, inView = false): NextAction | null {
    const { stations, texts, interaction, entityStates, world } = this.deps;
    const view = stations.view(stationId);
    const workspace = view?.definition.workspace;
    if (!view || !workspace?.assembly) return null;
    const apparatus = world.entity(stationId);
    if (!apparatus) return null;
    const own = apparatus.params.piece;
    const name = (piece: string) => {
      const w = workspace.pieces.find((p) => p.id === piece);
      return w ? texts.of(w, 'label') : piece;
    };
    const base = typeof own === 'string' ? name(own) : texts.of(apparatus.item, 'displayName');
    const action = (
      kind: NextAction['kind'],
      text: string,
      entityId: string | null = null,
      step: string | null = null,
      socket: string | null = null,
    ): NextAction => ({ kind, text, entityId, socket, step });
    // 1. A portable apparatus at work on a bench first (Assemble is offered there).
    const held = interaction.heldEntity;
    if (held?.id === stationId) {
      return action(
        'place-base',
        texts.ui(
          'assembly.next.placeBaseHeld',
          'Set the {apparatus} down at a free place on a bench (E): it snaps to the place.',
          { apparatus: base },
        ),
      );
    }
    if (apparatus.item.portable && entityStates.get(stationId, AT_WORK_KEY) !== true) {
      return action(
        'place-base',
        texts.ui(
          'assembly.next.placeBase',
          'Pick up the {apparatus} and set it down at a free place on a bench: it snaps to the place.',
          { apparatus: base },
        ),
      );
    }
    // 2. A fitted piece's finishing action (a lead to plug, a screw), pointed at on the model.
    for (const piece of view.assembled ?? []) {
      const id = stations.pieceEntityId(stationId, piece);
      const next = id ? stations.fitState(id)?.next : null;
      if (!id || !next) continue;
      const args = { piece: name(piece), action: texts.of(next, 'label') };
      return action(
        'finish',
        inView
          ? texts.ui('assembly.next.finishView', 'Click the {piece}: {action}.', args)
          : texts.ui('assembly.next.finish', 'E on the {piece}: {action}.', args),
        id,
      );
    }
    // 3. The next setup step still to do (sub-assemblies and prerequisites first, one rule for all).
    const doneIds = new Set<string>();
    const setupSteps: SetupStep[] = [];
    for (const item of view.setup) {
      setupSteps.push(item.step);
      if (item.done) doneIds.add(item.step.id);
    }
    const nextStep = nextSetupStep(setupSteps, (id) => doneIds.has(id));
    if (nextStep) {
      return this.stepAction(stationId, nextStep, base, name(nextStep.place), inView);
    }
    return null;
  }

  /**
   * The guide card's action at station `stationId`: the assembly's next action (`next`), then what
   * comes after it (`afterAssembly`) — the card never goes blank before the results are read.
   */
  guide(stationId: string, inView = false): NextAction | null {
    return this.next(stationId, inView) ?? this.afterAssembly(stationId, inView);
  }

  /**
   * What comes after the assembly at station `stationId` (docs/guide-style.md), once no required
   * setup step is left: a setting the procedure asks for and not chosen yet (optional: the value set
   * now works too), the run — on its own piece and by its own gesture (the trigger, the piece let
   * go, the switch of a powered piece, the circuit's switch) —, the run going, a reading done after
   * the run, the results on the piece that shows them (or the Lab tablet), then the experiment's
   * own notes still to tick. Null: nothing (no piece starts its run, a run poured, or all done).
   */
  afterAssembly(stationId: string, inView = false): NextAction | null {
    const { stations, texts, world } = this.deps;
    const view = stations.view(stationId);
    const definition = view?.definition;
    const run = definition ? runPieceOf(definition) : null;
    const workspace = definition?.workspace;
    const apparatus = world.entity(stationId);
    if (!view || !definition || !workspace || !run || run.way === 'drive' || !apparatus) {
      return null;
    }
    const done = new Set(view.setup.filter((s) => s.done).map((s) => s.step.id));
    const steps = view.setup.map((s) => s.step);
    if (nextSetupStep(steps, (id) => done.has(id))) return null; // still assembling
    const own = apparatus.params.piece;
    const entityOf = (piece: string) =>
      piece === own ? stationId : stations.pieceEntityId(stationId, piece);
    const label = (piece: string) => {
      const w = workspace.pieces.find((p) => p.id === piece);
      return w ? texts.of(w, 'label') : piece;
    };
    const base = typeof own === 'string' ? label(own) : texts.of(apparatus.item, 'displayName');
    const leave = inView
      ? texts.ui(
          'guide.card.leaveToDrag',
          'First leave this view (Esc), then aim at it in the room.',
        )
      : null;
    const notes = (...parts: (string | null)[]) => {
      const kept = parts.filter((p): p is string => p !== null && p !== '');
      return kept.length > 0 ? kept.join(' ') : null;
    };
    const action = (
      kind: NextAction['kind'],
      text: string,
      entityId: string | null,
      key: NextAction['key'],
      why: string | null = null,
      note: string | null = null,
    ): NextAction => ({ kind, text, entityId, socket: null, step: null, key, why, note });
    const state = view.session.state;
    const runPiece = label(run.piece);
    if (state === 'running') {
      return action(
        'running',
        texts.ui(
          'assembly.next.running',
          'Wait for the run to end: watch the {piece} and the readings.',
          { piece: runPiece },
        ),
        entityOf(run.piece),
        'look',
      );
    }
    if (state === 'completed') {
      // A reading done after the run (a stopwatch read, a rule moved to the mark), then results.
      const after = view.setup.find(
        (s) => !s.done && s.step.phase === 'after-run' && s.step.optional !== true,
      );
      if (after)
        return this.stepAction(stationId, after.step, base, label(after.step.place), inView);
      if (!stations.reached(stationId, 'viewed')) {
        // As on the wall screen (`guideFor`): the apparatus' own piece only without an assembly
        // view (there E on it is Assemble).
        const shows = (piece: string) => {
          if (piece === own && workspace.assembly) return false;
          const id = entityOf(piece);
          const item = id ? world.entity(id)?.item : undefined;
          return item?.interactions.includes('results-display') ?? false;
        };
        const results = resultsPieceOf(definition, shows);
        const why = texts.ui(
          'assembly.next.resultsWhy',
          'Compare each measured value with the theory beside it.',
        );
        return results
          ? action(
              'results',
              texts.ui(
                'assembly.next.results',
                'Aim at the {piece} and press E to read the results (or open the Lab tablet).',
                { piece: label(results.piece) },
              ),
              entityOf(results.piece),
              'interact',
              why,
              leave,
            )
          : action(
              'results',
              texts.ui(
                'assembly.next.resultsTablet',
                'Take a Lab tablet, connect it to the {apparatus} and open Runs to read the results.',
                { apparatus: base },
              ),
              null,
              'interact',
              why,
              leave,
            );
      }
      // The experiment's own lines after the run, still to tick (one never ticked is skipped).
      for (const note of definition.guideNotes) {
        if (note.phase === 'setup') continue;
        const ticked =
          note.setup !== undefined
            ? done.has(note.setup)
            : note.milestone !== undefined
              ? stations.reached(stationId, note.milestone)
              : true;
        if (ticked) continue;
        return {
          kind: 'note',
          text: texts.of(note, 'text'),
          entityId: null,
          socket: null,
          step: `note.${note.id}`,
          key: note.key ?? 'look',
          why: note.why !== undefined ? texts.of(note, 'why') : null,
          note: null,
        };
      }
      return null;
    }
    // Before the run: the run on its own piece, by its own gesture.
    const runText = this.runText(run.way, runPiece, entityOf(run.piece));
    for (const setting of guideSettings(definition)) {
      if (stations.reached(stationId, settingMilestone(setting.parameter.id))) continue;
      const step = setting.step;
      return action(
        'setting',
        texts.ui(
          'assembly.next.setting',
          'Set {name} on the {piece}: {choices}. Aim at it; the prompt shows the key.',
          {
            name: settingName(setting.parameter, texts),
            piece: label(setting.piece),
            choices: settingChoices(setting.parameter, texts),
          },
        ),
        entityOf(setting.piece),
        null,
        step.why !== undefined ? texts.of(step, 'why') : null,
        notes(
          leave,
          texts.ui(
            'guide.optionalThenRun',
            'Optional: the value set now works too. To start: {run}',
            { run: runText },
          ),
        ),
      );
    }
    return action(
      'run',
      runText,
      entityOf(run.piece),
      keyOfRun(run.way),
      run.way === 'power'
        ? texts.ui('assembly.next.runPowerWhy', 'Aimed at the body instead, E takes the piece off.')
        : null,
      // Why RUN would be refused now (a ball to load first), said before the action.
      notes(leave, view.runBlock),
    );
  }

  /** How to start a run that way on its piece (`piece` its label, `entityId` its entity). */
  private runText(way: RunWay, piece: string, entityId: string | null): string {
    const { texts, world } = this.deps;
    const args = { piece };
    switch (way) {
      case 'trigger': {
        const trigger = entityId ? world.entity(entityId)?.item.trigger : undefined;
        return trigger
          ? texts.ui('assembly.next.runTrigger', 'Aim at the {piece} and press E: {action}.', {
              piece,
              action: texts.of(trigger, 'run'),
            })
          : texts.ui(
              'assembly.next.runTriggerPlain',
              'Aim at the {piece} and press E to start the run.',
              args,
            );
      }
      case 'draw':
        return texts.ui(
          'assembly.next.runDraw',
          'Hold the left mouse button on the {piece}, draw it to the start you want, then let go.',
          args,
        );
      case 'slide':
        return texts.ui(
          'assembly.next.runSlide',
          'Hold the left mouse button on the {piece}, draw it back to its start, then let go.',
          args,
        );
      case 'let-go':
        return texts.ui(
          'assembly.next.runLetGo',
          'Aim at the {piece} and press E to let go of it.',
          args,
        );
      case 'power':
        return texts.ui(
          'assembly.next.runPower',
          'Aim at the switch on the {piece} (the prompt says “Switch on”) and press E.',
          args,
        );
      case 'circuit':
        return texts.ui(
          'assembly.next.runCircuit',
          'Aim at the {piece} and press E to close it: the run starts.',
          args,
        );
      case 'drive':
        return texts.ui(
          'assembly.next.runTriggerPlain',
          'Aim at the {piece} and press E to start the run.',
          args,
        );
    }
  }

  /**
   * Data-driven attach kind for fitting `entityId` at `stationId`, for the detailed hand animation.
   * Uses the piece's mounting step (`attachKind` or inferred from `by`, `fit`, `mount`, `place`).
   */
  attachKindOf(stationId: string, entityId: string): AttachKind {
    const view = this.deps.stations.view(stationId);
    const setup = view?.definition.workspace?.setup;
    if (!setup) return 'place';
    const served = this.deps.entityStates.get(entityId, SERVES_PIECE_KEY);
    const piece =
      typeof served === 'string' && served !== ''
        ? served
        : this.deps.world.entity(entityId)?.params.piece;
    if (typeof piece !== 'string') return 'place';
    const step = setup.find(
      (s) => s.place === piece && s.by !== undefined && MOUNTING.includes(s.by),
    );
    return step ? inferAttachKind(step) : 'place';
  }

  private stepAction(
    stationId: string,
    step: SetupStep,
    base: string,
    label: string,
    inView: boolean,
  ): NextAction {
    const { stations, texts } = this.deps;
    // A hand step (slide, turn, adjust) points at the piece worked (the guide card's target).
    const own = {
      kind: 'step' as const,
      entityId: stations.pieceEntityId(stationId, targetPiece(step)),
      socket: null,
      step: step.id,
    };
    const by = step.by;
    const placed = by !== undefined && (MOUNTING.includes(by) || WIRING.includes(by));
    if (!placed) return { ...own, text: texts.of(step, 'instruction') };
    const wired = WIRING.includes(by);
    const where = stations.findPiece(stationId, step.place, NEAR_M);
    const args = { piece: label, apparatus: base };
    const socket = wired ? null : this.socketOf(stationId, step);
    switch (where.at) {
      case 'fitted':
        return { ...own, text: texts.of(step, 'instruction') };
      case 'hand':
        return {
          kind: inView ? 'fit' : 'open',
          entityId: where.entityId,
          socket,
          step: step.id,
          text: inView
            ? wired
              ? texts.ui('assembly.next.plugHeld', 'Drag the {piece} onto the board.', args)
              : texts.ui(
                  'assembly.next.dropHeld',
                  'Drag the {piece} (in your hands: the first tile in the tray) onto its lit place, or click the place.',
                  args,
                )
            : texts.ui(
                'assembly.next.openHeld',
                'Fit the {piece}: E at its place on the {apparatus}, or G to assemble it in the assembly view.',
                args,
              ),
        };
      case 'near':
        return {
          kind: inView ? 'fit' : 'open',
          entityId: where.entityId,
          socket,
          step: step.id,
          text: inView
            ? wired
              ? texts.ui(
                  'assembly.next.plugView',
                  'Drag the {piece} from the tray onto the board.',
                  args,
                )
              : texts.ui(
                  'assembly.next.dragNear',
                  'Drag the {piece} from the tray onto its lit place.',
                  args,
                )
            : texts.ui('assembly.next.open', 'Open the assembly view: E on the {apparatus}.', args),
        };
      case 'away':
        return {
          kind: 'fetch',
          entityId: where.entityId,
          socket,
          step: step.id,
          text: texts.ui(
            'assembly.next.bring',
            'Bring the {piece} over and set it down by the {apparatus} (E).',
            args,
          ),
        };
      case 'stored': {
        const kept = stations.whereKept(stationId, step.place);
        return {
          kind: 'fetch',
          entityId: null,
          socket,
          step: step.id,
          text: kept
            ? texts.ui(
                'assembly.next.fetch',
                'Fetch the {piece} from the {store}, shelf {shelf}, and set it down by the {apparatus} (E).',
                { ...args, store: kept.store, shelf: kept.shelf },
              )
            : texts.ui(
                'assembly.next.fetchAnywhere',
                'Fetch the {piece} and set it down by the {apparatus} (E).',
                args,
              ),
        };
      }
    }
  }

  /** The socket a mounting step fills ("<holder>/<mount>"), its first empty one, or null. */
  private socketOf(stationId: string, step: SetupStep): string | null {
    const list =
      this.current?.stationId === stationId
        ? this.targets()
        : this.deps.stations.dropSockets(stationId);
    for (const s of list) {
      if (
        s.step === step.id &&
        s.occupant === null &&
        (step.mount === undefined || s.mount.id === step.mount)
      ) {
        return `${s.holder.id}/${s.mount.id}`;
      }
    }
    return null;
  }

  /** The column of the open view in the current language, or null. Made when asked (on a change). */
  column(): AssemblyColumn | null {
    const open = this.current;
    const { stations, texts } = this.deps;
    const view = open ? stations.view(open.stationId) : null;
    const workspace = view?.definition.workspace;
    const assembly = workspace?.assembly;
    if (!open || !view || !workspace || !assembly) return null;
    const own = this.deps.world.entity(open.stationId)?.params.piece;
    const pieces: AssemblyColumn['pieces'][number][] = [];
    for (const w of workspace.pieces) {
      if (w.id === own) continue;
      // Only what a step fits or wires (not a pair of meters the circuit never asks for).
      const fitted = workspace.setup.some(
        (s) =>
          s.place === w.id &&
          s.by !== undefined &&
          (MOUNTING.includes(s.by) || WIRING.includes(s.by)),
      );
      if (!fitted) continue;
      const mark = this.markOf(view, w.id);
      const where = mark === 'missing' ? stations.findPiece(open.stationId, w.id, NEAR_M).at : null;
      const brought: Brought | null = where === null || where === 'fitted' ? null : where;
      pieces.push({
        name: texts.of(w, 'label'),
        mark,
        brought,
        hint: brought === null ? '' : this.hintOf(open.stationId, w.id, brought),
      });
    }
    const steps: { text: string; done: boolean; current: boolean }[] = [];
    const adjustments: { text: string; standard: string; mark: AdjustMark }[] = [];
    const notices = view.notices ?? [];
    const current = this.next(open.stationId, true)?.step ?? null;
    for (const { step, done } of view.setup) {
      const adjust = step.adjust;
      if (step.by === 'adjust' && adjust) {
        const off = notices.includes(texts.of(adjust, 'notice'));
        adjustments.push({
          text: texts.of(step, 'instruction'),
          standard: adjust.standard ? texts.of(adjust, 'standard') : '',
          mark: off ? 'off' : done ? 'ok' : 'pending',
        });
      }
    }
    for (const { step, done } of orderAssemblySteps(view.setup)) {
      if (step.by === 'adjust' && step.adjust) continue;
      steps.push({ text: texts.of(step, 'instruction'), done, current: step.id === current });
    }
    const held = this.deps.interaction.heldEntity;
    return {
      name: texts.of(view.definition, 'name'),
      purpose: texts.of(assembly, 'purpose'),
      specs: assembly.specs.map((spec) => ({
        label: texts.of(spec, 'label'),
        value: texts.of(spec, 'value'),
      })),
      pieces,
      steps,
      adjustments,
      notices,
      held: held ? texts.of(held.item, 'displayName') : null,
    };
  }

  dispose(): void {
    this.subscriptions.dispose();
    const { session } = this.deps.state;
    session.assembly = null;
    session.aim = null;
    this.drag = null;
  }

  /** Where a piece not fitted is, said in the column: in the hands, brought, elsewhere, or kept. */
  private hintOf(stationId: string, piece: string, brought: Brought): string {
    const { texts, stations } = this.deps;
    switch (brought) {
      case 'hand':
      case 'near':
        return '';
      case 'away':
        return texts.ui('assembly.liesAway', 'Lies elsewhere: bring it here');
      case 'stored': {
        const kept = stations.whereKept(stationId, piece);
        return kept
          ? texts.ui('assembly.keptAt', '{store}, shelf {shelf}', {
              store: kept.store,
              shelf: kept.shelf,
            })
          : '';
      }
    }
  }

  /** How a workspace piece stands now: missing, fitted, fitted wrong, or with something to finish. */
  private markOf(view: StationView, piece: string): PieceMark {
    if (!(view.assembled ?? []).includes(piece)) return 'missing';
    const id = this.deps.stations.pieceEntityId(view.id, piece);
    const fit = id ? this.deps.stations.fitState(id) : null;
    // Phase N8b: a finishing action done the wrong way (a lead in the other post) is wrong too.
    if (fit?.mistake || (fit && fit.wrong.length > 0)) return 'wrong';
    if (fit && fit.left > 0) return 'unfinished';
    return 'fitted';
  }

  /** The next finishing action of a fitted piece (Phase N8a), offered ahead of its own actions. */
  private offerFinish(targetId: string): InteractionAction | null {
    const next = this.deps.stations.fitState(targetId)?.next;
    if (!next) return null;
    const { events, texts } = this.deps;
    return {
      id: 'finish',
      label: texts.of(next, 'label'),
      isAvailable: () => true,
      perform: () => events.publish('PieceRequested', { entityId: targetId, action: 'finish' }),
    };
  }

  /**
   * Phase N8b: the next finishing action done the wrong way (a lead into the other post), offered
   * beside it (G) when the action can be done wrong — as a real hand can.
   */
  private offerFinishWrong(targetId: string): InteractionAction | null {
    const next = this.deps.stations.fitState(targetId)?.next;
    if (next?.wrong === undefined) return null;
    const { events, texts } = this.deps;
    return {
      id: 'finish-wrong',
      label: texts.of(next, 'wrong'),
      isAvailable: () => true,
      perform: () =>
        events.publish('PieceRequested', { entityId: targetId, action: 'finish-wrong' }),
    };
  }
}

const EMPTY: readonly DropSocket[] = [];
