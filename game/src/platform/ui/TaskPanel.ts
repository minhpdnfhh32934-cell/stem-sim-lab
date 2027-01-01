import { Disposables } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import { CardAdvance, type GuideCard, whyOf } from '../../gameplay/experiment/guideCard';
import { OUT_KEY } from '../../gameplay/storage/stock';
import type { ActiveTask } from '../../gameplay/task/TaskSystem';
import { listen } from '../BrowserInput';
import { DemoPicker } from './DemoPicker';
import { el, keyLabel } from './dom';
import { FrameRedraw } from './frameRedraw';
import { cardKeys, GuideCardView } from './guideCardView';
import { ensureRightStack, releaseRightStack } from './rightStack';

/**
 * The guided tasks on the right of the screen in a lab that offers them (Phase A contract A6):
 * collapsed to one line ("T Tasks (3)") with no task followed; the task's step and instruction
 * while one is; the list on its key (T), the mouse free to choose — a task to follow, or to stop
 * following the current one — Esc, T or a click on the scene to close it. It only asks the
 * TaskSystem to start or cancel; what is done is the world's. Drawn on events, never per frame.
 */
export class TaskPanel implements GameSystem {
  readonly id = 'task-panel';
  private readonly root = el('aside', 'task-panel hidden');
  private readonly line = el('div', 'task-line');
  private readonly current = el('div', 'task-current');
  private readonly list = el('div', 'task-list hidden');
  private readonly subscriptions = new Disposables();
  private readonly demo: DemoPicker;
  private open = false;
  /** Whether the card names the hands' signs now (else the keys). */
  private handsShown = false;
  /** The followed step's "what to do now" card (docs/guide-style.md). */
  private readonly card: GuideCardView;
  private readonly advance = new CardAdvance();
  /** Events only mark it (a scene coming in publishes several at once); `update` draws once. */
  private readonly redraw = new FrameRedraw(() => this.render());

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
    private readonly surface: HTMLElement,
    private readonly capture: () => Promise<void>,
  ) {
    this.demo = new DemoPicker(game);
    this.card = new GuideCardView(
      'task-card',
      () => game.texts,
      () => cardKeys(game),
    );
  }

  /** The list is open and has the mouse (the pause menu does not pause for it). */
  get shown(): boolean {
    return this.open;
  }

  init(): void {
    this.root.setAttribute('aria-live', 'polite');
    this.list.setAttribute('role', 'dialog');
    this.root.append(this.line, this.current, this.list, this.demo.root);
    ensureRightStack(this.parent).append(this.root);
    const { events } = this.game;
    const s = this.subscriptions;
    const render = () => this.redraw.mark();
    s.add(events.subscribe('LanguageChanged', () => this.demo.words()));
    for (const type of [
      'SceneLoaded',
      'SceneEntered',
      'PlayerEnteredRoom',
      'TaskStarted',
      'TaskStepCompleted',
      'TaskCompleted',
      'TaskCancelled',
      'StockChanged',
      'LanguageChanged',
      'GameLoaded',
    ] as const) {
      s.add(events.subscribe(type, render));
    }
    s.add(
      events.subscribe('EntityStateChanged', ({ key }) => {
        if (key === 'open') render();
      }),
    );
    s.add(events.subscribe('SceneLoading', () => this.hide(false)));
    s.add(
      events.subscribe('PauseChanged', ({ paused }) => {
        if (paused) this.hide(false);
      }),
    );
    listen(s, document, 'keydown', (event) => this.key(event));
    listen(s, document, 'pointerlockchange', () => {
      if (this.open && document.pointerLockElement === this.surface) document.exitPointerLock();
    });
    listen(s, this.surface, 'mousedown', () => this.hide(false));
    render();
  }

  /** Opens the list on its key while playing in a lab with tasks. */
  update(): void {
    const { input, state } = this.game;
    if (input.handsOn !== this.handsShown) {
      this.handsShown = input.handsOn;
      this.redraw.mark();
    }
    this.redraw.flush();
    this.demo.update();
    if (
      input.wasPressed('tasks') &&
      !this.open &&
      state.session.phase === 'playing' &&
      !state.session.paused &&
      (this.offered().length > 0 || this.guideHere())
    ) {
      this.show();
    }
  }

  dispose(): void {
    this.demo.dispose();
    this.card.dispose();
    this.subscriptions.dispose();
    this.root.remove();
    releaseRightStack(this.parent);
  }

  /**
   * The followed task, when it is an unlisted one (a wall screen's guide, Phase N2) of a room of
   * the player's scene: shown, and its list opens (to stop it), though the room lists no task.
   */
  private guideHere(): boolean {
    const active = this.game.tasks.active;
    return (
      active?.task.listed === false &&
      this.game.world.activeRooms.some((room) => room.id === active.task.room)
    );
  }

  private offered() {
    const room = this.game.state.player.roomId;
    return room === null ? [] : this.game.tasks.offered(room);
  }

  /**
   * The step's instruction in the current language: while a guide step takes a piece from a hinged
   * cabinet and that cabinet is open, points to the outlined piece on its shelf instead of saying
   * to open the cabinet.
   */
  private instruction(here: ActiveTask): string {
    const { stock, entityStates, texts: t } = this.game;
    const { done } = here.step;
    if (done.kind === 'state' && done.key === OUT_KEY && done.value === true) {
      for (const id of here.objects) {
        const slot = stock.slotOf(id);
        if (
          slot &&
          slot.shelf.kind === 'cabinet' &&
          stock.isStored(id) &&
          entityStates.get(slot.shelf.cabinetId, 'open') === true
        ) {
          return t.ui(
            'guide.takeOpen',
            'Aim at the glowing {piece} on shelf {shelf} and press E to take it into your hands.',
            {
              piece: t.of(slot.item, 'displayName'),
              shelf: slot.shelf.id,
            },
          );
        }
      }
    }
    return t.of(here.step, 'instruction');
  }

  /**
   * An optional step's note: it may be skipped, and what comes next if it is (the first required
   * step after it), so the way on is always in sight.
   */
  private optionalNote(here: ActiveTask): string {
    const t = this.game.texts;
    const next = here.task.steps.slice(here.index + 1).find((s) => s.optional !== true);
    return next
      ? t.ui('guide.optionalSkip', 'Optional — can be skipped. Next: {next}', {
          next: t.of(next, 'instruction'),
        })
      : t.ui('guide.optional', 'Optional — can be skipped');
  }

  private render(): void {
    const { tasks, texts: t, config } = this.game;
    const offered = this.offered();
    const inWorld = this.game.state.session.phase === 'playing';
    const guide = this.guideHere();
    this.root.classList.toggle('hidden', !inWorld || (offered.length === 0 && !guide));
    const key = keyLabel(config.input.bindings.tasks[0] ?? 'KeyT', t);
    const active = tasks.active;
    const here =
      active && (guide || offered.some((task) => task.id === active.task.id)) ? active : null;
    this.line.replaceChildren(
      el('kbd', undefined, key),
      el(
        'span',
        undefined,
        ` ${offered.length ? t.ui('tasks.line', 'Tasks ({count})', { count: offered.length }) : t.ui('tasks.title', 'Tasks')}`,
      ),
    );
    this.current.classList.toggle('hidden', !here);
    if (here) {
      // The same "what to do now" card as at the bench (docs/guide-style.md).
      const step = here.step;
      const card: GuideCard = {
        n: here.index + 1,
        total: here.task.steps.length,
        action: this.instruction(here),
        key: step.key ?? null,
        why: whyOf(step, t),
        note: step.optional ? this.optionalNote(here) : null,
        entityId: null,
        socket: null,
        step: step.id,
        id: `${here.task.id}:${step.id}`,
        kind: 'procedure',
        done: false,
      };
      const finished = this.advance.see(card, (id) => {
        const at = here.task.steps.findIndex((s) => s.id === id);
        return at >= 0 && at < here.index;
      });
      this.card.show(card, finished);
      this.current.replaceChildren(
        el('strong', 'task-title', t.of(here.task, 'title')),
        this.card.root,
      );
    } else this.advance.reset();
    this.list.replaceChildren(
      el('h2', 'task-list-title', t.ui('tasks.title', 'Tasks')),
      ...offered.map((task) => {
        const button = el('button', 'menu-button task-choice');
        const done = tasks.isDone(task.id);
        const following = active?.task.id === task.id;
        button.append(
          el('strong', undefined, t.of(task, 'title')),
          el('span', 'task-choice-note', t.of(task, 'description')),
          ...(following
            ? [el('span', 'task-badge', t.ui('tasks.following', 'Following'))]
            : done
              ? [el('span', 'task-badge', t.ui('tasks.done', 'Done'))]
              : []),
        );
        button.addEventListener('click', () => {
          tasks.start(task.id);
          this.hide(true);
        });
        return button;
      }),
      ...(active
        ? [
            ((): HTMLElement => {
              const cancel = el(
                'button',
                'menu-button task-cancel',
                t.ui('tasks.cancel', 'Stop following this task'),
              );
              cancel.addEventListener('click', () => {
                tasks.cancel();
                this.hide(true);
              });
              return cancel;
            })(),
          ]
        : []),
      el('p', 'task-help', t.ui('tasks.help', 'Esc or {key}: close', { key })),
    );
  }

  private show(): void {
    this.open = true; // first: the pause menu then lets the mouse go without pausing
    this.game.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    this.render();
    this.list.classList.remove('hidden');
    this.list.querySelector('button')?.focus();
  }

  private hide(capture: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.list.classList.add('hidden');
    if (this.list.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.render();
    if (capture) this.capture().catch(() => undefined);
  }

  /** While open, the list has the keyboard, but for the developer panel's key. */
  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    const keys = this.game.config.input.bindings;
    if (keys.toggleDebug.includes(event.code)) return;
    event.stopPropagation();
    if (event.key === 'Escape' || keys.tasks.includes(event.code)) {
      event.preventDefault();
      if (!event.repeat) this.hide(true);
    }
  }
}
