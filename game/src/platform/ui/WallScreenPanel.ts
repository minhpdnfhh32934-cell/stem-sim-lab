import './wallScreen.css';
import { Disposables } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import type { ExperimentGuide } from '../../gameplay/storage/guide';
import { listen } from '../BrowserInput';
import { el } from './dom';
import { FrameRedraw } from './frameRedraw';

/**
 * The Physics hall's wall screen, opened (Phase N2, docs/phase-n2-design.md §2.2): E on the screen
 * shows this over the game — the experiments by topic on the left, the chosen one on the right
 * (where it is worked, its equipment with the shelf each piece is kept on and how many are left
 * there, its steps ticked from the real state) and "Guide me", which follows its guided task (the
 * floor path, the outline) and returns to the game. Choosing one shows it on the screen in the
 * world too. Mouse, keyboard (Tab, Enter, Esc) and touch (844 × 390: one column, scrolled). It only
 * asks the wall screen system; drawn on events (at most once a frame), never per frame.
 */
export class WallScreenPanel implements GameSystem {
  readonly id = 'wall-screen-panel';
  private readonly root = el('div', 'wall-panel hidden');
  private readonly box = el('div', 'wall-panel-box');
  private readonly nav = el('nav', 'wall-panel-nav');
  private readonly detail = el('section', 'wall-panel-detail');
  private open = false;
  private scene: string | null = null;
  private readonly subscriptions = new Disposables();
  /** Events only mark it (a neighbour scene's stations come in by the hundred); `update` draws. */
  private readonly redraw = new FrameRedraw(() => {
    if (this.open) this.render();
  });

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
    private readonly surface: HTMLElement,
    private readonly capture: () => Promise<void>,
  ) {}

  /** Whether it is open: it has the mouse then, so freeing it is not a pause. */
  get shown(): boolean {
    return this.open;
  }

  init(): void {
    const { events } = this.game;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.append(this.box);
    this.parent.append(this.root);
    const s = this.subscriptions;
    s.add(events.subscribe('WallScreenOpened', () => this.show()));
    s.add(events.subscribe('SceneLoading', () => this.hide(false)));
    s.add(
      events.subscribe('PauseChanged', ({ paused }) => {
        if (paused) this.hide(false);
      }),
    );
    const again = () => {
      if (this.open) this.redraw.mark();
    };
    for (const type of [
      'WallScreenChanged',
      'StockChanged',
      'ExperimentStationChanged',
      'TaskStarted',
      'TaskStepCompleted',
      'TaskCompleted',
      'TaskCancelled',
      'LanguageChanged',
    ] as const) {
      s.add(events.subscribe(type, again));
    }
    listen(s, document, 'keydown', (event) => this.key(event));
    listen(s, document, 'pointerlockchange', () => {
      if (this.open && document.pointerLockElement === this.surface) document.exitPointerLock();
    });
  }

  /** Per frame: what this frame's events changed, drawn once. */
  update(): void {
    this.redraw.flush();
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  private show(): void {
    if (this.open) return;
    this.scene = this.game.wallScreen.sceneOfScreen();
    if (this.scene === null) return;
    this.open = true; // first: the pause menu then lets the mouse go without pausing
    this.game.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    this.render();
    (
      this.box.querySelector<HTMLElement>('.wall-choice.chosen') ?? this.box.querySelector('button')
    )?.focus();
  }

  private hide(capture: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.add('hidden');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (capture) this.capture().catch(() => undefined);
  }

  /** While open it has the keyboard, but for the developer panel's key. */
  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    if (this.game.config.input.bindings.toggleDebug.includes(event.code)) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) this.hide(true);
    }
  }

  private render(): void {
    const { texts: t, wallScreen } = this.game;
    const scene = this.scene;
    if (scene === null) return;
    const close = el('button', 'wall-panel-close', '×');
    close.setAttribute('aria-label', t.ui('wallScreen.close', 'Close (Esc)'));
    close.title = t.ui('wallScreen.close', 'Close (Esc)');
    close.addEventListener('click', () => this.hide(true));
    const head = el('header', 'wall-panel-head');
    head.append(el('h2', undefined, t.ui('wallScreen.panelTitle', 'Experiment screen')), close);
    this.root.setAttribute('aria-label', t.ui('wallScreen.panelTitle', 'Experiment screen'));

    const roomId = wallScreen.roomOfScreen();
    const topics = wallScreen.topics(scene, roomId);
    const chosen = wallScreen.chosenIn(scene, roomId);
    const comingSoon = t.ui('status.comingSoon', 'Coming soon');
    this.nav.replaceChildren(
      ...topics.map(({ topic, guides, planned, isPlanned }) => {
        const group = el('div', `wall-topic${isPlanned ? ' planned' : ''}`);
        const heading = el('h3', undefined, t.of(topic, 'name'));
        if (isPlanned) {
          const badge = el('span', 'wall-topic-soon', comingSoon);
          heading.append(' ', badge);
        }
        group.append(heading);
        for (const guide of guides) {
          const id = guide.definition.id;
          const button = el(
            'button',
            `wall-choice${id === chosen ? ' chosen' : ''}`,
            t.of(guide.definition, 'name'),
          );
          button.type = 'button';
          button.setAttribute('aria-pressed', String(id === chosen));
          button.append(
            el(
              'span',
              'wall-choice-note',
              guide.byHand
                ? t.ui('wallScreen.byHandShort', 'by hand')
                : t.ui('wallScreen.atDeskShort', 'at its desk'),
            ),
          );
          button.addEventListener('click', () => {
            wallScreen.choose(id, roomId); // marked on its event, drawn now (the focus below)
            this.redraw.flush();
            this.nav.querySelector<HTMLElement>('.wall-choice.chosen')?.focus();
            // One column (a phone held sideways): the chosen one's details are below the list.
            if (this.box.classList.contains('narrow'))
              this.detail.scrollIntoView({ block: 'start' });
          });
          group.append(button);
        }
        for (const experiment of planned) {
          const button = el('button', 'wall-choice planned');
          button.type = 'button';
          button.disabled = true;
          button.setAttribute('aria-disabled', 'true');
          button.dataset.experiment = experiment.id;
          button.dataset.status = 'planned';
          const lock = el('span', 'wall-choice-lock', '🔒');
          lock.setAttribute('aria-hidden', 'true');
          const name = el('span', 'wall-choice-label', t.of(experiment, 'name'));
          const note = el('span', 'wall-choice-note wall-choice-soon', comingSoon);
          button.append(lock, name, note);
          group.append(button);
        }
        return group;
      }),
    );
    const guide = chosen ? wallScreen.guideOf(scene, chosen) : null;
    this.detail.replaceChildren(...(guide ? this.details(guide) : this.empty()));
    const body = el('div', 'wall-panel-body');
    body.append(this.nav, this.detail);
    this.box.replaceChildren(head, body);
    this.box.classList.toggle(
      'narrow',
      window.matchMedia('(max-width: 700px), (max-height: 480px)').matches,
    );
  }

  private empty(): HTMLElement[] {
    const t = this.game.texts;
    return [el('p', 'wall-empty', t.ui('wallScreen.pickOne', 'Choose an experiment on the left.'))];
  }

  private details(guide: ExperimentGuide): HTMLElement[] {
    const { texts: t, wallScreen, stock } = this.game;
    const id = guide.definition.id;
    const where = guide.byHand
      ? t.ui('wallScreen.byHand', 'By hand — assembled from the cabinets')
      : t.ui('wallScreen.atDesk', 'At its desk — {room}', {
          room: t.of(guide.room, 'displayName'),
        });
    const out: HTMLElement[] = [
      el('h3', 'wall-name', t.of(guide.definition, 'name')),
      el('p', 'wall-where', where),
    ];
    const description = t.of(guide.definition, 'description');
    if (description) out.push(el('p', 'wall-description', description));

    // The equipment: each piece, how many, its shelf, how many are on it now.
    out.push(el('h4', undefined, t.ui('wallScreen.equipment', 'Equipment')));
    const table = el('table', 'wall-equipment');
    const header = el('tr');
    header.append(
      el('th', undefined, t.ui('wallScreen.item', 'Item')),
      el('th', undefined, t.ui('wallScreen.count', 'Count')),
      el('th', undefined, t.ui('wallScreen.shelf', 'Shelf')),
    );
    table.append(header);
    for (const e of guide.equipment) {
      const row = el('tr');
      const name = e.piece ? t.of(e.piece, 'label') : e.item ? t.of(e.item, 'displayName') : '—';
      let left = '';
      if (e.shelf && e.piece) {
        const pieces = guide.room.placements.filter(
          (p) => p.params.station === guide.station.id && p.params.piece === e.piece?.id,
        );
        const n = pieces.filter((p) => stock.isStored(`${guide.room.id}/${p.id}`)).length;
        left = ` (${t.ui('wallScreen.onShelf', '{count} on the shelf', { count: n })})`;
      }
      row.append(
        el('td', undefined, name),
        el('td', undefined, `×${e.count}`),
        el(
          'td',
          'wall-shelf',
          e.shelf ? `${e.shelf}${left}` : t.ui('wallScreen.atStation', 'at the station'),
        ),
      );
      table.append(row);
    }
    if (guide.equipment.length === 0) {
      const row = el('tr');
      row.append(el('td', undefined, '—'));
      table.append(row);
    }
    out.push(table);

    // The steps, ticked from the real state.
    out.push(el('h4', undefined, t.ui('wallScreen.steps', 'Steps')));
    const list = el('ol', 'wall-steps');
    const ticks = wallScreen.ticks(guide);
    guide.steps.forEach((step, i) => {
      const item = el('li', ticks[i] ? 'done' : undefined, t.of(step, 'instruction'));
      if (ticks[i])
        item.setAttribute(
          'aria-label',
          `${t.ui('wallScreen.done', 'Done')}: ${t.of(step, 'instruction')}`,
        );
      list.append(item);
    });
    out.push(list);

    const actions = el('div', 'wall-actions');
    if (wallScreen.guiding(id)) {
      const stop = el(
        'button',
        'menu-button wall-guide',
        t.ui('wallScreen.stopGuide', 'Stop the guide'),
      );
      stop.addEventListener('click', () => {
        wallScreen.stopGuiding();
        this.render();
      });
      actions.append(stop);
    } else {
      const go = el(
        'button',
        'menu-button primary wall-guide',
        t.ui('wallScreen.guide', 'Guide me'),
      );
      go.addEventListener('click', () => {
        if (this.scene !== null && wallScreen.guide(this.scene, id)) this.hide(true);
      });
      actions.append(go);
    }
    if (this.game.stations.view(guide.stationId) !== null) {
      const reset = el(
        'button',
        'menu-button wall-reset',
        t.ui('action.resetStation', 'Reset station'),
      );
      reset.type = 'button';
      const refusal = this.game.stations.refusal(guide.stationId, 'reset-station');
      if (refusal !== null) {
        reset.disabled = true;
        reset.title = refusal;
      }
      reset.addEventListener('click', () => {
        this.game.events.publish('ExperimentCommand', {
          stationId: guide.stationId,
          command: 'reset-station',
        });
      });
      actions.append(reset);
    }
    out.push(actions);
    return out;
  }
}
