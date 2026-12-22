import { Disposables } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import type { StudioRect } from '../render/studioView';
import { listen } from '../BrowserInput';
import { endAllDrags, endDrag, pansView, startDrag } from './dragGuard';
import { el, keyLabel } from './dom';

/** What the window asks of the renderer (RendererHost): the studio. */
export interface InspectRenderer {
  studioRect(kind: 'inspect' | 'completed', rect: StudioRect | null): void;
  /** A press at (x, y) CSS px of the host: what the drag turns round (the point under it). */
  studioGrab(x: number, y: number): void;
  studioOrbit(dx: number, dy: number): void;
  /** Nearer or farther towards the point under (x, y) CSS px of the host. */
  studioZoom(deltaY: number, x: number, y: number): void;
  studioPan(dx: number, dy: number): void;
}

/**
 * A held piece's inspect window on screen (Phase N8a, F; Phú's window design: restrained, the
 * model the focus). Left half: the piece's 3D model on a plain studio backdrop (the renderer's
 * studio, drawn into this box; as Onshape: the wheel zooms at the pointer, a drag turns round the
 * point under the press, a right/middle or Shift drag pans); right half: what it is, what it
 * does, how it is used, its specifications. F again, Esc or Close shuts it. On a narrow screen the
 * text goes under the model. It only asks the InspectSystem and the renderer.
 */
export class InspectView implements GameSystem {
  readonly id = 'inspect-view';
  private readonly root = el('div', 'inspect hidden');
  private readonly panel = el('div', 'inspect-panel');
  private readonly model = el('div', 'inspect-model');
  private readonly hint = el('p', 'inspect-hint');
  private readonly info = el('div', 'inspect-info');
  private readonly close = el('button', 'inspect-close');
  private readonly subscriptions = new Disposables();
  private drag: { id: number; x: number; y: number; pans: boolean } | null = null;
  private open = false;

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
    private readonly host: HTMLElement,
    private readonly renderer: InspectRenderer,
    private readonly capture: () => Promise<void>,
  ) {}

  /** The window is open and has the mouse (the pause menu does not pause for it). */
  get shown(): boolean {
    return this.open;
  }

  init(): void {
    const { events } = this.game;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.close.type = 'button';
    this.model.append(this.hint);
    this.panel.append(this.model, this.info, this.close);
    this.root.append(this.panel);
    this.parent.append(this.root);
    this.close.addEventListener('click', () => this.game.inspect.close());
    const s = this.subscriptions;
    s.add(events.subscribe('InspectOpened', () => this.opened()));
    s.add(events.subscribe('InspectClosed', () => this.closed()));
    s.add(
      events.subscribe('LanguageChanged', () => {
        if (!this.open) return;
        this.render();
        this.place(); // the line of hints may be taller or shorter now
      }),
    );
    // While open the window has G, F and Esc (before the game: G/F toggle it, Esc no pause).
    listen(s, document, 'keydown', (event) => this.key(event));
    listen(s, document, 'pointerlockchange', () => {
      if (this.open && document.pointerLockElement === this.host) document.exitPointerLock();
    });
    listen(s, window, 'resize', () => {
      if (this.open) this.place();
    });
    listen(s, this.model, 'pointerdown', (event) => {
      const pans = pansView(event);
      if (event.pointerType === 'mouse' && event.button !== 0 && !pans) return;
      // No text selected by the drag, none left from before (owner's feedback, 2026-12-04).
      startDrag(document, event, this.model);
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pans };
      // A turn goes round the model's point under the press (as Onshape).
      if (!pans) this.renderer.studioGrab(...this.inHost(event));
    });
    listen(s, this.model, 'pointermove', (event) => {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (drag.pans) this.renderer.studioPan(dx, dy);
      else this.renderer.studioOrbit(dx, dy);
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    // The right button pans (no menu); the middle one too (no autoscroll).
    listen(s, this.model, 'contextmenu', (event) => event.preventDefault());
    listen(s, this.model, 'mousedown', (event) => {
      if (event.button === 1) event.preventDefault();
    });
    const up = (event: PointerEvent) => {
      if (this.drag?.id !== event.pointerId) return;
      this.drag = null;
      endDrag(document, event.pointerId, this.model);
    };
    listen(s, this.model, 'pointerup', up);
    listen(s, this.model, 'pointercancel', up);
    listen(s, this.model, 'wheel', (event) => {
      event.preventDefault();
      if (event.deltaY !== 0) this.renderer.studioZoom(event.deltaY, ...this.inHost(event));
    });
    // A click outside the panel closes it, as Esc.
    listen(s, this.root, 'pointerdown', (event) => {
      if (event.target === this.root) this.game.inspect.close();
    });
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    const { examine, secondary } = this.game.config.input.bindings;
    const closes =
      event.key === 'Escape' || examine.includes(event.code) || secondary.includes(event.code);
    if (!closes) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) this.game.inspect.close();
  }

  private opened(): void {
    this.open = true;
    this.root.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock(); // drag turns the model
    this.render();
    this.place();
  }

  private closed(): void {
    if (!this.open) return;
    this.open = false;
    if (this.drag) endAllDrags(document);
    this.drag = null;
    this.root.classList.add('hidden');
    this.renderer.studioRect('inspect', null);
    // Back to the assembly view (it keeps the mouse), or to the room.
    if ((this.game.state.session.assembly ?? null) === null) {
      this.capture().catch(() => undefined); // refused: the HUD says to click the scene
    }
  }

  /** Where a pointer event is, CSS px of the host. */
  private inHost(event: MouseEvent): [number, number] {
    const host = this.host.getBoundingClientRect();
    return [event.clientX - host.left, event.clientY - host.top];
  }

  /** The model's box in the host: where the studio draws the piece. */
  private place(): void {
    const host = this.host.getBoundingClientRect();
    const box = this.model.getBoundingClientRect();
    // The model keeps off the line of hints (Phase N9: the studio frames it in what is left).
    const hint = this.hint.getBoundingClientRect();
    const foot = hint.height > 0 ? Math.max(0, box.bottom - hint.top) : 0;
    this.renderer.studioRect('inspect', {
      x: box.left - host.left,
      y: box.top - host.top,
      width: box.width,
      height: box.height,
      insets: { top: 0, right: 0, bottom: foot, left: 0 },
    });
  }

  /** The keys that close the window, as the hints name them. */
  private closeKey(): string {
    const { texts: t, config } = this.game;
    return `${keyLabel(config.input.bindings.secondary[0], t)}/${keyLabel(config.input.bindings.examine[0], t)}`;
  }

  private renderHint(): void {
    const t = this.game.texts;
    this.hint.textContent = t.ui(
      'inspect.hint',
      'Wheel: zoom at the pointer · Drag: turn round the point under the pointer · Right-drag or Shift+drag: pan · {key} or Esc: close',
      { key: this.closeKey() },
    );
  }

  private render(): void {
    const t = this.game.texts;
    const info = this.game.inspect.info();
    if (!info) return;
    const key = this.closeKey();
    this.panel.setAttribute('aria-label', info.name);
    this.close.textContent = '×';
    this.close.title = t.ui('inspect.close', 'Close ({key} or Esc)', { key });
    this.close.setAttribute('aria-label', this.close.title);
    this.renderHint();
    const parts: HTMLElement[] = [el('h2', 'inspect-title', info.name)];
    const block = (title: string, text: string) => {
      if (!text) return;
      const section = el('section', 'inspect-section');
      section.append(el('h3', undefined, title), el('p', undefined, text));
      parts.push(section);
    };
    if (info.what || info.does || info.use) {
      block(t.ui('inspect.what', 'What it is'), info.what);
      block(t.ui('inspect.does', 'What it does'), info.does);
      block(t.ui('inspect.use', 'How it is used'), info.use);
    } else block(t.ui('inspect.about', 'About it'), info.description);
    if (info.specs.length > 0) {
      const list = el('dl', 'inspect-specs');
      for (const spec of info.specs) {
        list.append(el('dt', undefined, spec.label), el('dd', undefined, spec.value));
      }
      const section = el('section', 'inspect-section');
      section.append(el('h3', undefined, t.ui('inspect.specs', 'Specifications')), list);
      parts.push(section);
    }
    this.info.replaceChildren(...parts);
  }
}
