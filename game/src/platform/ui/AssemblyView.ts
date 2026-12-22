import { Disposables } from '../../core/EventBus';
import type { Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import type {
  AssemblyColumn,
  AdjustMark,
  Brought,
  NextAction,
  PieceMark,
  TrayPiece,
} from '../../gameplay/experiment/AssemblySystem';
import type { StudioRect } from '../render/studioView';
import { listen } from '../BrowserInput';
import { el, keyLabel } from './dom';
import { assemblyCard, CardAdvance } from '../../gameplay/experiment/guideCard';
import { showAssemblyHint, showEmptyTrayLeave } from './assemblyViewState';
import { endAllDrags, endDrag, pansView, startDrag } from './dragGuard';
import { GuideCardView } from './guideCardView';

/** What the view asks of the renderer (RendererHost): the close-up, the studio. */
export interface AssemblyRenderer {
  assemblyRay(x: number, y: number, origin: Vec3, dir: Vec3): boolean;
  /** A press at (x, y) CSS px of the host: what the drag turns round (the point under it). */
  assemblyGrab(x: number, y: number): void;
  assemblyOrbit(dx: number, dy: number): void;
  /** Nearer or farther towards the point under (x, y) CSS px of the host. */
  assemblyZoom(deltaY: number, x: number, y: number): void;
  assemblyPan(dx: number, dy: number): void;
  assemblyShift(x: number, y: number): void;
  /** Where the next action points on the model, CSS px of the host; false: not in view. */
  assemblyAnchor(out: [number, number]): boolean;
  /** Whether an entity is drawn now (the close-up hides the room clear of the apparatus). */
  viewShown(entityId: string): boolean;
  studioRect(kind: 'inspect' | 'completed', rect: StudioRect | null): void;
  studioGrab(x: number, y: number): void;
  studioOrbit(dx: number, dy: number): void;
  studioZoom(deltaY: number, x: number, y: number): void;
  studioPan(dx: number, dy: number): void;
}

/** A press that moves farther than this (CSS px) is a drag (it turns the view), not a click. */
const DRAG_PX = 5;
/** Narrower than this (CSS px), the column goes under the 3D view (styles.css agrees). */
const NARROW_PX = 760;
/** How long (s) a drop's word stays by where the piece was let go: refused, fitted. */
const FLAG_REFUSED_S = 3.5;
const FLAG_FITTED_S = 1.2;

/**
 * The assembly view on screen (Phase N8a; Phú's window design: restrained, the 3D the focus). The
 * left three quarters are the world's close-up of the apparatus (the renderer's): a drag orbits it
 * round the point under the press, a right/middle or Shift drag pans it (as Onshape),
 * the wheel turns the piece in hand (Ctrl + wheel zooms; with empty hands the wheel zooms), and the
 * pointer aims the hands — a click (or E) is the same action as E at the crosshair: fit the held
 * piece on the socket under the pointer, finish it, plug a part or lay a lead on the board. Top
 * right of that area a small toggle shows the completed model instead (orbitable; Esc or the toggle
 * again closes it). The right quarter is a column with everything about the apparatus
 * (`AssemblySystem.column`): its name, purpose, specifications, pieces (fitted / missing / wrong /
 * unfinished, one accent colour for state; not brought: where to fetch it), the assembly steps (the
 * current one marked), the adjustments and their standards, the current notices. Esc or Close
 * leaves. On a narrow screen the column goes under the view; fingers drag, pinch and tap as the
 * mouse does. It only asks the AssemblySystem, the interaction and the renderer; it changes nothing
 * itself.
 *
 * Owner's feedback 2026-12-04: a tray along the stage's foot holds the pieces brought by the
 * apparatus (and the one in the hands), each a swatch of its colour and footprint with its name; a
 * piece is dragged from it — or pressed on where it lies in the close-up — onto its place: its
 * see-through copy follows the pointer, the socket under it says what letting go would do, and
 * letting go fits it (or says why not by where it was let go, the piece left where it lay; the
 * wheel turns it meanwhile). The single next action is the stage's
 * first line, its place pointed at on the model; a short coach says how the first time (once per
 * save), again from its "?" button. No drag ever selects page text (`dragGuard`).
 *
 * Owner's feedback 2026-12-08 (docs/guide-style.md): that first line is the beginner's card —
 * "Step 3 of 7", the key chip, one short action, a folded "Why?", a ✓ when the step is done; the
 * piece or place it is about pulses on the model. The keys line is folded under it; in the column
 * the steps come first and the specifications are folded.
 */
export class AssemblyView implements GameSystem {
  readonly id = 'assembly-view';
  private readonly root = el('div', 'assembly hidden');
  private readonly stage = el('div', 'assembly-stage');
  private readonly lead = el('div', 'assembly-lead');
  /** The "what to do now" card (docs/guide-style.md), the stage's first line. */
  private readonly card: GuideCardView;
  private readonly advance = new CardAdvance();
  /** The keys and gestures, folded under the card (owner: the long grey line was too much). */
  private readonly keys = el('details', 'assembly-keys');
  private readonly keysSummary = el('summary', 'assembly-keys-summary');
  /** The player unfolded the keys (a drag unfolds them for its own words meanwhile). */
  private keysOpen = false;
  private readonly corner = el('div', 'assembly-corner');
  private readonly help = el('button', 'assembly-help');
  private readonly completed = el('button', 'assembly-toggle');
  private readonly coach = el('section', 'assembly-coach hidden');
  private readonly tools = el('div', 'assembly-tools');
  private readonly turnLeft = el('button', 'assembly-tool');
  private readonly turnRight = el('button', 'assembly-tool');
  private readonly turnHint = el('span', 'assembly-tools-hint');
  private readonly takeOut = el('button', 'assembly-tool wide');
  private readonly hint = el('p', 'assembly-hint');
  private readonly tray = el('section', 'assembly-tray');
  private readonly trayHead = el('p', 'assembly-tray-head');
  private readonly leaveForParts = el('button', 'assembly-tray-leave hidden');
  private readonly tiles = el('ul', 'assembly-tiles');
  private readonly flag = el('p', 'assembly-flag hidden');
  private readonly pin = el('p', 'assembly-pin hidden');
  private readonly column = el('aside', 'assembly-column');
  private readonly title = el('h2', 'assembly-title');
  private readonly close = el('button', 'assembly-close');
  private readonly body = el('div', 'assembly-body');
  private readonly subscriptions = new Disposables();
  private readonly origin: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, -1];
  private readonly anchorAt: [number, number] = [0, 0];
  /** Pointers down on the stage (id → last x, y), the press's start and whether it dragged. */
  private readonly down = new Map<number, { x: number; y: number }>();
  private startX = 0;
  private startY = 0;
  private dragged = false;
  private pinch = 0;
  /** A pan under way (right or middle button, or Shift): its pointer and where it last was. */
  private panning: { id: number; x: number; y: number } | null = null;
  private open = false;
  /**
   * A piece pressed on (a tray tile, or where it lies on the stage): its pointer, the element that
   * holds the pointer, where the press began, and whether the game's drag has started (at once on
   * the stage; from the tray once the pointer has moved).
   */
  private press: {
    id: number;
    entityId: string;
    from: HTMLElement;
    x: number;
    y: number;
    started: boolean;
  } | null = null;
  /** Where the pointer last was (CSS px of the viewport), for a drop's word. */
  private lastX = 0;
  private lastY = 0;
  private flagLeft = 0;
  /** The stage's box in the host (CSS px), read on layout: the next action's words placed in it. */
  private stageLeft = 0;
  private stageTop = 0;
  private stageWidth = 0;
  private stageHeight = 0;
  private pinX = -1;
  private pinY = -1;
  /** The next action's words on the model ('' none), read on changes. */
  private pinText = '';

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
    private readonly host: HTMLElement,
    private readonly renderer: AssemblyRenderer,
    private readonly capture: () => Promise<void>,
    /** A phone or tablet: a Take out / Put away button (no Q key). */
    private readonly touch = false,
  ) {
    this.card = new GuideCardView(
      'assembly-next',
      () => game.texts,
      () => ({
        interact: game.config.input.bindings.interact[0],
        secondary: game.config.input.bindings.secondary[0],
      }),
    );
  }

  /** The view is open and has the mouse (the pause menu does not pause for it). */
  get shown(): boolean {
    return this.open;
  }

  init(): void {
    const { events } = this.game;
    this.root.setAttribute('role', 'dialog');
    for (const b of [
      this.completed,
      this.help,
      this.turnLeft,
      this.turnRight,
      this.takeOut,
      this.leaveForParts,
      this.close,
    ]) {
      b.type = 'button';
    }
    this.takeOut.classList.toggle('hidden', !this.touch);
    this.tools.append(this.turnLeft, this.turnRight, this.turnHint, this.takeOut);
    this.keys.append(this.keysSummary, this.hint);
    this.keysSummary.addEventListener('click', () => {
      this.keysOpen = !this.keys.open;
    });
    this.lead.append(this.card.root, this.keys);
    this.corner.append(this.help, this.completed);
    this.tray.append(this.trayHead, this.leaveForParts, this.tiles);
    this.flag.setAttribute('role', 'status');
    this.pin.setAttribute('aria-hidden', 'true');
    this.stage.append(
      this.lead,
      this.corner,
      this.coach,
      this.tools,
      this.tray,
      this.pin,
      this.flag,
    );
    const header = el('header', 'assembly-header');
    header.append(this.title, this.close);
    this.column.append(header, this.body);
    this.root.append(this.stage, this.column);
    this.parent.append(this.root);

    this.completed.addEventListener('click', () => this.game.assembly.showCompleted());
    this.help.addEventListener('click', () => this.game.assembly.showCoach());
    this.close.addEventListener('click', () => this.leave());
    this.leaveForParts.addEventListener('click', () => this.leave());
    this.turnLeft.addEventListener('click', () => this.turn(-1));
    this.turnRight.addEventListener('click', () => this.turn(1));
    this.takeOut.addEventListener('click', () => this.stow());
    this.pointer();
    this.trayPointer();

    const s = this.subscriptions;
    s.add(events.subscribe('AssemblyOpened', () => this.opened()));
    s.add(events.subscribe('AssemblyClosed', () => this.closed()));
    s.add(events.subscribe('AssemblyChanged', () => this.changed()));
    s.add(events.subscribe('AssemblyCoachChanged', () => this.renderCoach()));
    s.add(events.subscribe('AssemblyDragChanged', () => this.renderDrag()));
    s.add(events.subscribe('AssemblyDropped', (drop) => this.dropped(drop)));
    // Phase N8c: the inspect window's model is see-through onto the canvas: the stage's hint,
    // tools and toggle are put out of its way meanwhile.
    s.add(events.subscribe('InspectOpened', () => this.root.classList.add('examining')));
    s.add(events.subscribe('InspectClosed', () => this.root.classList.remove('examining')));
    const refresh = () => {
      // Not mid-press: the tiles are built again, and a tile holding the pointer must stay.
      if (this.open && !this.game.assembly.dragging && !this.press) this.render();
    };
    for (const name of [
      'ExperimentStationChanged',
      'ObjectGrabbed',
      'ObjectReleased',
      'ObjectSettled',
      'LanguageChanged',
      'InventoryChanged',
    ] as const) {
      s.add(events.subscribe(name, refresh));
    }
    // While open the view has the keyboard's Esc (the inspect window's first when it is open).
    listen(s, document, 'keydown', (event) => this.key(event));
    listen(s, document, 'pointerlockchange', () => {
      if (this.open && document.pointerLockElement === this.host) document.exitPointerLock();
    });
    listen(s, window, 'resize', () => {
      if (this.open) this.layout();
    });
  }

  /** Per frame: only the next action's words follow its place on the model (moved when it moves). */
  update(): void {
    if (!this.open || this.pinText === '') return;
    const shown = this.renderer.assemblyAnchor(this.anchorAt);
    const x = Math.round(this.anchorAt[0] - this.stageLeft);
    const y = Math.round(this.anchorAt[1] - this.stageTop);
    const inside = shown && x > 0 && y > 0 && x < this.stageWidth && y < this.stageHeight;
    this.pin.classList.toggle('hidden', !inside || this.game.assembly.dragging !== null);
    if (!inside || (x === this.pinX && y === this.pinY)) return;
    this.pinX = x;
    this.pinY = y;
    this.pin.style.transform = `translate(${x}px, ${y}px)`;
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.card.dispose();
    this.root.remove();
  }

  private opened(): void {
    this.open = true;
    this.advance.reset();
    this.root.classList.remove('hidden');
    this.root.classList.remove('completed');
    if (document.pointerLockElement) document.exitPointerLock(); // the view needs the mouse
    this.layout();
    this.render();
    this.renderCoach();
  }

  private closed(): void {
    if (!this.open) return;
    this.open = false;
    if (this.down.size > 0 || this.press || this.panning) endAllDrags(document);
    this.down.clear();
    this.panning = null;
    this.press = null;
    this.root.classList.add('hidden');
    this.flag.classList.add('hidden');
    this.pin.classList.add('hidden');
    this.renderer.studioRect('completed', null);
    this.capture().catch(() => undefined); // refused: the HUD says to click the scene
  }

  private changed(): void {
    const shown = this.game.assembly.current?.completed === true;
    this.root.classList.toggle('completed', shown);
    this.renderer.studioRect('completed', shown ? this.stageRect() : null);
    this.render();
  }

  /** The close-up drawn left of the column (or above it, narrow), the studio over the stage. */
  private layout(): void {
    const width = this.host.clientWidth;
    const narrow = width < NARROW_PX;
    // The stage's middle (Phase N8c: from its own box, not 3/4): left of the column (a quarter of
    // the width, at least 260 px) and above the hotbar, or above a 42 % column (narrow).
    const height = this.host.clientHeight;
    const across = width > 0 ? 1 - this.stage.clientWidth / width : 0.25;
    const up = height > 0 ? 1 - this.stage.clientHeight / height : 0;
    this.renderer.assemblyShift(narrow ? 0 : across, narrow ? 0.42 : up);
    const host = this.host.getBoundingClientRect();
    const box = this.stage.getBoundingClientRect();
    this.stageLeft = box.left - host.left;
    this.stageTop = box.top - host.top;
    this.stageWidth = box.width;
    this.stageHeight = box.height;
    this.pinX = -1;
    if (this.game.assembly.current?.completed) {
      this.renderer.studioRect('completed', this.stageRect());
    }
  }

  /**
   * The completed model's box in the host (CSS px): the stage, down to the host's foot when the
   * column is beside it (Phase N8c: under the stage, round the hotbar, the room showed).
   */
  private stageRect(): StudioRect {
    const host = this.host.getBoundingClientRect();
    const box = this.stage.getBoundingClientRect();
    const y = box.top - host.top;
    const narrow = this.host.clientWidth < NARROW_PX;
    return {
      x: box.left - host.left,
      y,
      width: box.width,
      height: narrow ? box.height : host.height - y,
    };
  }

  private key(event: KeyboardEvent): void {
    if (!this.open || event.key !== 'Escape') return;
    if ((this.game.state.session.examine ?? null) !== null) return; // the inspect window's Esc
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    // A drag under way: given up, the piece back where it lay (the view stays).
    if (this.game.assembly.dragging) {
      this.game.assembly.cancelDrag();
      if (this.press) endDrag(document, this.press.id, this.press.from);
      this.press = null;
      return;
    }
    if (this.game.assembly.current?.completed) this.game.assembly.showCompleted(false);
    else this.leave();
  }

  /** Leaves the assembly view (Esc, Close, or the empty tray's button). */
  private leave(): void {
    this.game.assembly.close();
  }

  /**
   * The stage's pointer: hover aims, a press on a loose piece drags it, a drag elsewhere orbits
   * round the point under the press, a right/middle or Shift drag pans, a pinch zooms, a click acts,
   * the wheel turns (or zooms at the pointer: Onshape-like, owner's request 2026-12-07).
   */
  private pointer(): void {
    const s = this.subscriptions;
    const stage = this.stage;
    listen(s, stage, 'pointerdown', (event) => {
      if (event.target !== stage) return;
      if (pansView(event)) {
        if (this.down.size > 0 || this.press || this.panning) return;
        startDrag(document, event, stage);
        this.panning = { id: event.pointerId, x: event.clientX, y: event.clientY };
        return;
      }
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      // No text selected by the drag, none left from before (owner's feedback, 2026-12-04).
      startDrag(document, event, stage);
      // On a loose piece where it lies: it is picked up and dragged (owner's feedback 2026-12-04).
      if (this.down.size === 0 && !this.press && this.pressPiece(event)) return;
      this.down.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.down.size === 1) {
        this.startX = event.clientX;
        this.startY = event.clientY;
        this.dragged = false;
        this.grab(event);
      }
      this.pinch = this.spread();
      this.aim(event);
    });
    listen(s, stage, 'pointermove', (event) => {
      if (this.press?.id === event.pointerId) {
        this.movePiece(event);
        return;
      }
      const panning = this.panning;
      if (panning?.id === event.pointerId) {
        this.pan(event.clientX - panning.x, event.clientY - panning.y);
        panning.x = event.clientX;
        panning.y = event.clientY;
        return;
      }
      const last = this.down.get(event.pointerId);
      if (last) {
        const dx = event.clientX - last.x;
        const dy = event.clientY - last.y;
        last.x = event.clientX;
        last.y = event.clientY;
        if (Math.hypot(event.clientX - this.startX, event.clientY - this.startY) > DRAG_PX) {
          this.dragged = true;
        }
        if (this.down.size >= 2) {
          const spread = this.spread();
          if (this.pinch > 0 && spread > 0) {
            // Towards the point between the two fingers.
            const [a, b] = this.down.values();
            if (a && b) this.zoom((this.pinch - spread) * 4, (a.x + b.x) / 2, (a.y + b.y) / 2);
          }
          this.pinch = spread;
        } else if (this.dragged) this.orbit(dx, dy);
      }
      if (event.target === stage || last) this.aim(event);
    });
    const up = (event: PointerEvent) => {
      if (this.press?.id === event.pointerId) {
        this.dropPiece(event);
        return;
      }
      if (this.panning?.id === event.pointerId) {
        this.panning = null;
        endDrag(document, event.pointerId, stage);
        return;
      }
      if (!this.down.delete(event.pointerId)) return;
      endDrag(document, event.pointerId, stage);
      if (this.down.size > 0 || this.dragged || event.type === 'pointercancel') return;
      // A click (a tap): the action shown, as E — aimed where it was pressed; on an empty socket's
      // outline off the apparatus' box (Phase N8c: the pendulum's gate at the bob), its fit.
      if (!this.game.assembly.current?.completed) {
        this.aim(event);
        if (!this.game.interaction.interact()) this.game.assembly.fitAtPointer();
      }
    };
    listen(s, stage, 'pointerup', up);
    listen(s, stage, 'pointercancel', up);
    listen(s, stage, 'pointerleave', () => {
      if (this.down.size === 0 && !this.press) this.game.assembly.pointerOff();
    });
    listen(s, stage, 'contextmenu', (event) => event.preventDefault());
    listen(s, stage, 'mousedown', (event) => {
      if (event.button === 1) event.preventDefault(); // the middle button pans: no autoscroll
    });
    listen(s, stage, 'wheel', (event) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const held =
        this.game.interaction.heldEntity !== null || this.game.assembly.dragging !== null;
      const turns = held && !event.ctrlKey && !this.game.assembly.current?.completed;
      // One turn per wheel event (a trackpad sends many), as in the room.
      if (turns && this.turn(event.deltaY > 0 ? 1 : -1)) return;
      this.zoom(event.deltaY, event.clientX, event.clientY);
    });
  }

  /** A press on the stage over a loose piece where it lies: its drag starts at once (true). */
  private pressPiece(event: PointerEvent): boolean {
    // Holding a piece, a press on another one is the click or the orbit (its tile says hands full).
    if (this.game.assembly.current?.completed || this.game.interaction.heldEntity) return false;
    if (!this.ray(event)) return false;
    const piece = this.game.assembly.pieceAt(this.origin, this.dir, (id) =>
      this.renderer.viewShown(id),
    );
    if (!piece || !this.game.assembly.startDrag(piece)) return false;
    this.press = {
      id: event.pointerId,
      entityId: piece,
      from: this.stage,
      x: event.clientX,
      y: event.clientY,
      started: true,
    };
    this.game.assembly.dragPointer(this.origin, this.dir);
    return true;
  }

  /**
   * The tray's pointer: a press on a tile and a move drags its piece (the tile holds the pointer, so
   * the drag goes on over the stage); a click without a move says to drag it. Enter or Space on a
   * tile takes the piece in hand (for the click and the keys).
   */
  private trayPointer(): void {
    const s = this.subscriptions;
    const tiles = this.tiles;
    listen(s, tiles, 'pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const tile = (event.target as HTMLElement).closest<HTMLElement>('.assembly-tile');
      const entityId = tile?.dataset.entity;
      if (!tile || !entityId || this.press || this.game.assembly.dragging) return;
      startDrag(document, event, tile);
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.press = {
        id: event.pointerId,
        entityId,
        from: tile,
        x: event.clientX,
        y: event.clientY,
        started: false,
      };
    });
    listen(s, tiles, 'pointermove', (event) => this.movePiece(event));
    listen(s, tiles, 'pointerup', (event) => this.dropPiece(event));
    listen(s, tiles, 'pointercancel', (event) => this.dropPiece(event));
    listen(s, tiles, 'keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const tile = (event.target as HTMLElement).closest<HTMLElement>('.assembly-tile');
      const entityId = tile?.dataset.entity;
      if (!entityId || this.game.interaction.heldEntity) return;
      event.preventDefault();
      this.game.interaction.grabNow(entityId);
    });
  }

  /** The pointer moved with a piece pressed on: the game's drag starts (from the tray) and follows. */
  private movePiece(event: PointerEvent): void {
    const press = this.press;
    if (press?.id !== event.pointerId) return;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    if (!press.started) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG_PX) return;
      press.started = this.game.assembly.startDrag(press.entityId);
      if (!press.started) {
        endDrag(document, press.id, press.from);
        this.press = null;
        return;
      }
    }
    if (this.overStage(event) && this.ray(event)) {
      this.game.assembly.dragPointer(this.origin, this.dir);
    } else {
      this.game.assembly.dragOff();
    }
  }

  /** The pointer came up (or was cancelled) with a piece pressed on: let go there, or given up. */
  private dropPiece(event: PointerEvent): void {
    const press = this.press;
    if (press?.id !== event.pointerId) return;
    this.press = null;
    endDrag(document, press.id, press.from);
    if (!press.started) {
      // A click on a tile: a piece is dragged onto its place (said quietly, by the tile).
      const t = this.game.texts;
      this.say(t.ui('assembly.dragIt', 'Drag it onto its place on the apparatus.'), false);
      this.render(); // what changed while the tile held the pointer
      return;
    }
    if (event.type === 'pointercancel') this.game.assembly.cancelDrag();
    else this.game.assembly.endDrag();
  }

  /** Whether the pointer is over the close-up (not the tray, the column, a button). */
  private overStage(event: PointerEvent): boolean {
    const box = this.stage.getBoundingClientRect();
    const tray = this.tray.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY;
    const inStage = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    const inTray = x >= tray.left && x <= tray.right && y >= tray.top && y <= tray.bottom;
    return inStage && !inTray;
  }

  /** The pointer's ray through the close-up into `origin`, `dir`; false: nothing framed. */
  private ray(event: PointerEvent): boolean {
    const host = this.host.getBoundingClientRect();
    return this.renderer.assemblyRay(
      event.clientX - host.left,
      event.clientY - host.top,
      this.origin,
      this.dir,
    );
  }

  /** The pointer's ray through the close-up: where the hands aim (nothing over the completed model). */
  private aim(event: PointerEvent): void {
    if (this.game.assembly.current?.completed) return;
    if (this.ray(event)) this.game.assembly.pointer(this.origin, this.dir);
  }

  /** A press on the stage: the drag that follows turns round the point under it. */
  private grab(event: PointerEvent): void {
    const host = this.host.getBoundingClientRect();
    const x = event.clientX - host.left;
    const y = event.clientY - host.top;
    if (this.game.assembly.current?.completed) this.renderer.studioGrab(x, y);
    else this.renderer.assemblyGrab(x, y);
  }

  private orbit(dx: number, dy: number): void {
    if (this.game.assembly.current?.completed) this.renderer.studioOrbit(dx, dy);
    else this.renderer.assemblyOrbit(dx, dy);
  }

  private pan(dx: number, dy: number): void {
    if (this.game.assembly.current?.completed) this.renderer.studioPan(dx, dy);
    else this.renderer.assemblyPan(dx, dy);
  }

  /** Nearer or farther towards the point under (`clientX`, `clientY`) CSS px of the viewport. */
  private zoom(deltaY: number, clientX: number, clientY: number): void {
    const host = this.host.getBoundingClientRect();
    const x = clientX - host.left;
    const y = clientY - host.top;
    if (this.game.assembly.current?.completed) this.renderer.studioZoom(deltaY, x, y);
    else this.renderer.assemblyZoom(deltaY, x, y);
  }

  /** How far apart (CSS px) the first two fingers on the stage are, 0 with fewer. */
  private spread(): number {
    if (this.down.size < 2) return 0;
    const [a, b] = this.down.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** One turn (the wheel, the ⟲ ⟳ buttons): the dragged piece, else the one in the hands. */
  private turn(direction: 1 | -1): boolean {
    return this.game.assembly.dragging
      ? this.game.assembly.turnDragged(direction)
      : this.game.interaction.turn(direction);
  }

  /** Touch: Q's job — put the held piece away, or take out the hotbar's selected one. */
  private stow(): void {
    this.game.input.press('stow');
    requestAnimationFrame(() => this.game.input.release('stow'));
  }

  /** A dragged piece let go: its word by where it was let go (the snap and sound are elsewhere). */
  private dropped(drop: GameEvents['AssemblyDropped']): void {
    if (!this.open) return;
    const t = this.game.texts;
    if (drop.result === 'refused' && drop.reason) this.say(drop.reason, true);
    else if (drop.result === 'fitted' || drop.result === 'wrong') {
      this.say(t.ui('assembly.fittedFlag', 'Fitted'), false);
    }
    this.render();
  }

  /** A one-line word by where the pointer is (a refusal stays longer). */
  private say(text: string, refused: boolean): void {
    const box = this.stage.getBoundingClientRect();
    const x = Math.max(8, Math.min(this.lastX - box.left + 14, box.width - 300));
    const y = Math.max(8, Math.min(this.lastY - box.top - 40, box.height - 48));
    this.flag.textContent = text;
    this.flag.classList.toggle('refused', refused);
    this.flag.classList.remove('hidden');
    this.flag.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    const shown = ++this.flagLeft;
    window.setTimeout(
      () => {
        if (shown === this.flagLeft) this.flag.classList.add('hidden');
      },
      (refused ? FLAG_REFUSED_S : FLAG_FITTED_S) * 1000,
    );
  }

  /** The coach (first time, or its "?" button): three steps, one button (on events). */
  private renderCoach(): void {
    const shown = this.open && this.game.assembly.coach;
    this.coach.classList.toggle('hidden', !shown);
    this.help.setAttribute('aria-expanded', String(shown));
    this.renderHint();
    if (!shown) return;
    const t = this.game.texts;
    const done = el('button', 'assembly-coach-done', t.ui('assembly.coach.done', 'Got it'));
    done.type = 'button';
    done.addEventListener('click', () => this.game.assembly.dismissCoach());
    const steps = el('ol', 'assembly-coach-steps');
    steps.append(
      el(
        'li',
        undefined,
        t.ui(
          'assembly.coach.drag',
          'Drag a piece from the tray onto the lit place on the apparatus.',
        ),
      ),
      el(
        'li',
        undefined,
        t.ui(
          'assembly.coach.turn',
          'Turn the mouse wheel (or ⟲ ⟳) to turn the piece the right way round.',
        ),
      ),
      el(
        'li',
        undefined,
        t.ui(
          'assembly.coach.finish',
          'Do the finishing steps (tighten a screw, plug a lead) when asked.',
        ),
      ),
    );
    const title = t.ui('assembly.coach.title', 'How to assemble');
    this.coach.setAttribute('aria-label', title);
    this.coach.replaceChildren(el('h3', 'assembly-coach-title', title), steps, done);
  }

  /** A drag's state: the stage's words and the dragging look (on a drag event, light). */
  private renderDrag(): void {
    if (!this.open) return;
    const drag = this.game.assembly.dragging;
    this.root.classList.toggle('dragging', drag !== null);
    // Turning: the piece in the hands, or the one dragged (⟲ ⟳ on touch and with the mouse).
    const turning = drag !== null || this.game.interaction.heldEntity !== null;
    const completed = this.game.assembly.current?.completed === true;
    this.tools.classList.toggle('hidden', completed || (!turning && !this.touch));
    this.turnLeft.classList.toggle('hidden', !turning);
    this.turnRight.classList.toggle('hidden', !turning);
    this.turnHint.classList.toggle('hidden', !turning);
    this.renderHint();
    for (const slot of this.tiles.children) {
      const tile = slot.firstElementChild as HTMLElement | null;
      tile?.classList.toggle('lifted', drag !== null && tile.dataset.entity === drag.entityId);
    }
  }

  /** The stage's quiet line of keys and gestures, as the hands and the drag stand. */
  private renderHint(): void {
    const { texts: t, config } = this.game;
    const completed = this.game.assembly.current?.completed === true;
    this.keys.classList.toggle('hidden', !showAssemblyHint(this.game.assembly.coach, completed));
    // Folded under the card; a drag unfolds its own short words (where to let go) meanwhile.
    const dragging = this.game.assembly.dragging !== null;
    this.keys.open = this.keysOpen || dragging;
    this.keysSummary.textContent = t.ui('assembly.keys', 'Keys and mouse');
    const holding = this.game.interaction.heldEntity !== null;
    const interact = keyLabel(config.input.bindings.interact[0], t);
    const examine = keyLabel(config.input.bindings.examine[0], t);
    this.hint.textContent = completed
      ? t.ui(
          'assembly.hintCompleted',
          'Wheel: zoom at the pointer · Drag: turn round the point under the pointer · Right-drag or Shift+drag: pan · Esc: back',
        )
      : this.game.assembly.dragging
        ? t.ui(
            'assembly.hintDragging',
            'Let go on the lit place to fit it · Wheel: turn the piece · Esc: put it back',
          )
        : holding
          ? t.ui(
              'assembly.hintHolding',
              'Drag its tile onto its place, or click the place · Wheel: turn the piece (Ctrl: zoom at the pointer) · Drag: turn the view round the point under the pointer · Right-drag or Shift+drag: pan · {examine}: about it · Esc: leave',
              { examine },
            )
          : t.ui(
              'assembly.hint',
              'Drag a piece from the tray onto its place · Wheel: zoom at the pointer · Drag: turn the view round the point under the pointer · Right-drag or Shift+drag: pan · Click or {interact}: the action shown · Esc: leave',
              { interact },
            );
  }

  /** The column, the tray, the next action, the toggle and the hint (on events, never per frame). */
  private render(): void {
    const { texts: t } = this.game;
    const column = this.game.assembly.column();
    const open = this.game.assembly.current;
    if (!column || !open) return;
    const completed = open.completed;
    this.root.setAttribute('aria-label', column.name);
    this.title.textContent = column.name;
    this.close.textContent = '×';
    this.close.title = t.ui('assembly.close', 'Leave the assembly view (Esc)');
    this.close.setAttribute('aria-label', this.close.title);
    this.completed.textContent = completed
      ? t.ui('assembly.back', 'Back to assembling')
      : t.ui('assembly.completed', 'View the completed model');
    this.completed.setAttribute('aria-pressed', String(completed));
    this.help.textContent = '?';
    this.help.title = t.ui('assembly.help', 'How to assemble (show the steps again)');
    this.help.setAttribute('aria-label', this.help.title);
    const holding = column.held !== null;
    this.tools.classList.toggle('hidden', completed || (!holding && !this.touch));
    this.turnLeft.classList.toggle('hidden', !holding);
    this.turnRight.classList.toggle('hidden', !holding);
    this.turnHint.classList.toggle('hidden', !holding);
    this.turnLeft.textContent = t.ui('assembly.turnLeftShort', '⟲ Turn left');
    this.turnRight.textContent = t.ui('assembly.turnRightShort', '⟳ Turn right');
    this.turnHint.textContent = t.ui('assembly.turnWheel', 'Wheel: ±15°');
    this.turnLeft.title = t.ui('assembly.turnLeft', 'Turn the piece left 15° (mouse wheel up)');
    this.turnRight.title = t.ui(
      'assembly.turnRight',
      'Turn the piece right 15° (mouse wheel down)',
    );
    this.turnLeft.setAttribute('aria-label', this.turnLeft.title);
    this.turnRight.setAttribute('aria-label', this.turnRight.title);
    this.takeOut.textContent = holding
      ? t.ui('assembly.putAway', 'Put away')
      : t.ui('assembly.takeOut', 'Take out');
    this.renderNext(open.stationId, this.game.assembly.guide(open.stationId, true));
    this.renderTray(this.game.assembly.tray(), column);
    this.body.replaceChildren(...this.sections(column));
    this.renderDrag();
  }

  /** The single next action, the stage's first line; its words on the model where it points. */
  private renderNext(stationId: string, next: NextAction | null): void {
    const t = this.game.texts;
    const setup = this.game.stations.view(stationId)?.setup ?? [];
    const card = assemblyCard(
      setup,
      next,
      t,
      true,
      t.ui('assembly.next.done', 'Leave the view (Esc) and work the experiment by hand.'),
    );
    const finished = this.advance.see(
      card,
      (id) => setup.find((s) => s.step.id === id)?.done === true,
    );
    this.card.show(card, finished, card.done ? t.ui('assembly.doneLabel', 'Assembled') : undefined);
    // Pointed at on the model: the piece to finish or to work by hand, the place to fill.
    this.pinText =
      next?.kind === 'finish'
        ? t.ui('assembly.pinFinish', 'Click here')
        : next?.kind === 'fit' && next.socket !== null
          ? t.ui('assembly.pinPlace', 'Its place')
          : (next?.kind === 'step' ||
                next?.kind === 'setting' ||
                next?.kind === 'run' ||
                next?.kind === 'results') &&
              next.entityId !== null
            ? t.ui('assembly.pinWork', 'This piece')
            : '';
    this.pin.textContent = this.pinText;
    this.pinX = -1;
    if (this.pinText === '') this.pin.classList.add('hidden');
  }

  /** The tray: the pieces brought (a swatch, a name), the next one marked, the rest dimmed. */
  private renderTray(pieces: readonly TrayPiece[], column: AssemblyColumn): void {
    const t = this.game.texts;
    const completed = this.game.assembly.current?.completed === true;
    this.tray.classList.toggle('hidden', completed);
    const missing = column.pieces
      .filter((p) => p.brought === 'stored' || p.brought === 'away')
      .map((p) => p.name);
    const empty = showEmptyTrayLeave(pieces.length);
    const head = [el('strong', undefined, t.ui('assembly.tray', 'Pieces by the apparatus'))];
    if (empty) {
      head.push(
        el(
          'span',
          undefined,
          t.ui(
            'assembly.trayEmpty',
            'None here yet: fetch them from the cabinets and set them down by the apparatus (within 1.5 m).',
          ),
        ),
      );
    } else if (missing.length > 0) {
      head.push(
        el(
          'span',
          undefined,
          t.ui('assembly.trayBring', 'Still to bring: {names}', { names: missing.join(', ') }),
        ),
      );
    }
    this.trayHead.replaceChildren(...head);
    this.leaveForParts.textContent = t.ui(
      'assembly.trayLeave',
      'Go to the cabinets for parts (Esc)',
    );
    this.leaveForParts.classList.toggle('hidden', !empty);
    this.tiles.classList.toggle('hidden', empty);
    this.tiles.replaceChildren(
      ...pieces.map((piece) => {
        const slot = el('li', 'assembly-tile-slot');
        const looks = `${piece.next ? ' next' : ''}${piece.usable ? '' : ' dim'}${piece.inHand ? ' in-hand' : ''}`;
        const tile = el('button', `assembly-tile${looks}`);
        tile.type = 'button';
        tile.dataset.entity = piece.entityId;
        tile.append(this.swatch(piece), el('span', 'assembly-tile-name', piece.name));
        if (piece.inHand) {
          tile.append(el('small', 'assembly-tile-tag', t.ui('assembly.inHandTag', 'In hand')));
        }
        tile.title = piece.usable
          ? t.ui('assembly.tileDrag', 'Drag the {name} onto its place', { name: piece.name })
          : t.ui('assembly.tileOther', '{name}: nothing to fit here now', { name: piece.name });
        slot.append(tile);
        return slot;
      }),
    );
  }

  /** A piece's swatch: its colour in its footprint's shape (width × depth), in a small square. */
  private swatch(piece: TrayPiece): HTMLElement {
    const frame = el('span', 'assembly-swatch');
    const shape = el('span', 'assembly-swatch-shape');
    const [w, , d] = piece.size;
    const long = Math.max(w, d, 1e-3);
    shape.style.width = `${Math.max(18, (w / long) * 100).toFixed(0)}%`;
    shape.style.height = `${Math.max(18, (d / long) * 100).toFixed(0)}%`;
    shape.style.background = piece.color;
    frame.append(shape);
    frame.setAttribute('aria-hidden', 'true');
    return frame;
  }

  private sections(column: AssemblyColumn): HTMLElement[] {
    const { texts: t } = this.game;
    // Owner's feedback (2026-12-08, docs/guide-style.md): the steps first, the step to do now
    // standing out; pieces and standards compact; specifications folded away.
    const out: HTMLElement[] = [el('p', 'assembly-purpose', column.purpose)];
    if (column.held) {
      out.push(
        el('p', 'assembly-held', t.ui('assembly.inHand', 'In hand: {name}', { name: column.held })),
      );
    }
    out.push(this.stepsSection(column));
    if (column.adjustments.length > 0) {
      const list = el('ul', 'assembly-list');
      for (const a of column.adjustments) {
        const row = el('li', `assembly-row adjust mark-${a.mark}`);
        const text = el('span', 'assembly-name', a.text);
        if (a.standard) text.append(el('small', 'assembly-standard', a.standard));
        row.append(text, el('span', 'assembly-mark', this.adjustMark(a.mark)));
        list.append(row);
      }
      out.push(this.section(t.ui('assembly.adjustments', 'Adjustments'), list));
    }
    const notices = el('ul', 'assembly-notices');
    if (column.notices.length === 0) {
      notices.append(el('li', 'none', t.ui('assembly.noNotices', 'Nothing to note.')));
    }
    for (const notice of column.notices) notices.append(el('li', undefined, notice));
    const noticeSection = this.section(t.ui('assembly.notices', 'Notices'), notices);
    // A notice (an adjustment off) is said right under the steps; none: a quiet line at the end.
    if (column.notices.length > 0) out.push(noticeSection);
    const pieces = el('ul', 'assembly-list');
    for (const piece of column.pieces) {
      const brought = piece.brought ? ` brought-${piece.brought}` : '';
      const row = el('li', `assembly-row mark-${piece.mark}${brought}`);
      const name = el('span', 'assembly-name', piece.name);
      if (piece.hint) name.append(el('small', 'assembly-where', piece.hint));
      row.append(name, el('span', 'assembly-mark', this.pieceMark(piece.mark, piece.brought)));
      pieces.append(row);
    }
    out.push(this.section(t.ui('assembly.pieces', 'Pieces'), pieces));
    if (column.specs.length > 0) {
      const list = el('dl', 'assembly-specs');
      for (const spec of column.specs)
        list.append(el('dt', undefined, spec.label), el('dd', undefined, spec.value));
      const specs = el('details', 'assembly-section assembly-more');
      specs.append(el('summary', undefined, t.ui('assembly.specs', 'Specifications')), list);
      out.push(specs);
    }
    if (column.notices.length === 0) {
      noticeSection.classList.add('quiet');
      out.push(noticeSection);
    }
    return out;
  }

  /** The assembly steps: done ones ticked and dimmed, the one to do now standing out. */
  private stepsSection(column: AssemblyColumn): HTMLElement {
    const { texts: t } = this.game;
    const steps = el('ol', 'assembly-steps');
    for (const step of column.steps) {
      const row = el('li', step.done ? 'done' : step.current ? 'current' : undefined, step.text);
      if (step.done) {
        row.setAttribute(
          'aria-label',
          t.ui('assembly.stepDone', 'Done: {step}', { step: step.text }),
        );
      } else if (step.current) {
        row.setAttribute(
          'aria-label',
          t.ui('assembly.stepCurrent', 'Now: {step}', { step: step.text }),
        );
        row.setAttribute('aria-current', 'step');
      }
      steps.append(row);
    }
    return this.section(t.ui('assembly.steps', 'Assembly steps'), steps);
  }

  private section(title: string, content: HTMLElement): HTMLElement {
    const section = el('section', 'assembly-section');
    section.append(el('h3', undefined, title), content);
    return section;
  }

  private pieceMark(mark: PieceMark, brought: Brought | null): string {
    const { texts: t } = this.game;
    switch (mark) {
      case 'fitted':
        return t.ui('assembly.fitted', 'Fitted');
      case 'missing':
        return this.whereMark(brought);
      case 'wrong':
        return t.ui('assembly.wrong', 'Fitted wrong');
      case 'unfinished':
        return t.ui('assembly.unfinished', 'To finish');
    }
  }

  /** A piece not fitted yet: in the hands, brought, elsewhere, or not brought (owner, 2026-12-04). */
  private whereMark(brought: Brought | null): string {
    const { texts: t } = this.game;
    switch (brought) {
      case 'hand':
        return t.ui('assembly.markInHand', 'In hand');
      case 'near':
        return t.ui('assembly.markBrought', 'Brought');
      case 'away':
        return t.ui('assembly.markAway', 'Elsewhere');
      case 'stored':
        return t.ui('assembly.markNotBrought', 'Not brought');
      case null:
        return t.ui('assembly.missing', 'Missing');
    }
  }

  private adjustMark(mark: AdjustMark): string {
    const { texts: t } = this.game;
    switch (mark) {
      case 'ok':
        return t.ui('assembly.adjusted', 'In standard');
      case 'off':
        return t.ui('assembly.off', 'Off');
      case 'pending':
        return t.ui('assembly.pending', 'To adjust');
    }
  }
}
