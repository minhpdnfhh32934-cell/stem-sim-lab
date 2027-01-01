import './tablet.css';
import { Disposables } from '../../../core/EventBus';
import { decimal } from '../../../core/i18n';
import type { GameSystem } from '../../../core/SystemRunner';
import type { Game } from '../../../game/Game';
import type { StationView } from '../../../gameplay/experiment/StationSystem';
import { guideSteps } from '../../../gameplay/storage/guide';
import {
  graphLead,
  simulatedParameters,
  simulationChoices,
  stateText,
  TABLET_REACH_M,
  TABLET_TABS,
  type TabletTab,
} from '../../../gameplay/tablet/tabletRules';
import { listen } from '../../BrowserInput';
import type { LiveGraph } from '../LiveGraph';
import type { ResultsPanel } from '../ResultsPanel';
import { el, formatQuantity } from '../dom';

/** How often (s) the open Connect tab looks again at what is within reach. */
const CONNECT_REFRESH_S = 1;

/**
 * The lab tablet's panel (Phase N2, §2.3 of the design): opened from a held tablet (E, touch Use),
 * over the game like the laptop's, with five tabs — Connect (the stations within reach that have
 * something to read), Graph (the connected station's live graph and its results: the results
 * panel's own `LiveGraph` and `ResultsPanel`, not a copy), Runs (its run history, comparison and
 * CSV, the same panel with its run list), Guide (its steps, ticked from the real state) and
 * Simulation (the settings no real lab can make, marked as simulated, through the station's own
 * validation). It only reads the game (`game.tablet`, `game.stations`); every change is asked of
 * the tablet system. While open it has the mouse and the keyboard; Esc closes it.
 */
export class TabletPanel implements GameSystem {
  readonly id = 'tablet-panel';
  private readonly root = el('div', 'lab-tablet hidden');
  private readonly frame = el('div', 'lab-tablet-frame');
  private readonly title = el('h2', 'lab-tablet-title');
  private readonly chip = el('span', 'lab-tablet-chip hidden');
  private readonly tabList = el('div', 'lab-tablet-tabs');
  private readonly tabButtons = new Map<TabletTab, HTMLButtonElement>();
  private readonly closeButton = el('button', 'lab-tablet-close');
  private readonly body = el('div', 'lab-tablet-body');
  private readonly graphLead = el('p', 'lab-tablet-lead');
  private readonly status = el('p', 'lab-tablet-status');
  private readonly subscriptions = new Disposables();
  private open = false;
  private tab: TabletTab = 'connect';
  private clock = 0;
  private nextConnect = 0;
  /** What the Connect tab lists, so it is rebuilt only when that changes (focus stays). */
  private listed = '';
  private results: ResultsPanel | null = null;
  private graph: LiveGraph | null = null;
  private loading: Promise<void> | null = null;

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
    const bar = el('header', 'lab-tablet-bar');
    const heading = el('div', 'lab-tablet-heading');
    heading.append(this.title, this.chip);
    this.tabList.setAttribute('role', 'tablist');
    for (const tab of TABLET_TABS) {
      const button = el('button', 'lab-tablet-tab');
      button.type = 'button';
      button.id = `lab-tablet-tab-${tab}`;
      button.dataset.tab = tab;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', 'lab-tablet-body');
      button.addEventListener('click', () => this.select(tab));
      this.tabButtons.set(tab, button);
      this.tabList.append(button);
    }
    this.closeButton.type = 'button';
    this.closeButton.addEventListener('click', () => this.game.tablet.close());
    bar.append(heading, this.tabList, this.closeButton);
    this.body.id = 'lab-tablet-body';
    this.body.setAttribute('role', 'tabpanel');
    this.status.setAttribute('role', 'status');
    this.frame.append(bar, this.body, this.status);
    this.root.append(this.frame);
    this.parent.append(this.root);
    this.relabel();

    const s = this.subscriptions;
    s.add(events.subscribe('TabletOpened', () => this.show()));
    s.add(events.subscribe('TabletClosed', () => this.hide()));
    s.add(
      events.subscribe('TabletConnected', ({ stationId }) => {
        if (!this.open) return;
        // Connected: straight to its graph (or its runs); disconnected: back to Connect.
        if (stationId === null) this.tab = 'connect';
        else if (this.tab === 'connect') this.tab = this.enabled('graph') ? 'graph' : 'runs';
        this.render();
      }),
    );
    s.add(
      events.subscribe('ExperimentStationChanged', ({ stationId }) => {
        if (!this.open || stationId !== this.game.tablet.connectedId) return;
        // The Graph and Runs tabs follow a run themselves; the others show settings and steps.
        if (this.tab === 'guide' || this.tab === 'simulation') this.render();
        else this.refreshResults(true);
        this.drawChip();
      }),
    );
    s.add(events.subscribe('SceneLoading', () => this.game.tablet.close()));
    s.add(
      events.subscribe('PauseChanged', ({ paused }) => {
        if (paused) this.game.tablet.close();
      }),
    );
    s.add(
      events.subscribe('LanguageChanged', () => {
        this.relabel();
        this.results?.relabel();
        this.graph = null; // its labels are made once: a new one in the new language
        this.loading = null;
        if (this.open) this.render();
      }),
    );
    listen(s, document, 'keydown', (event) => this.key(event));
    listen(s, document, 'pointerlockchange', () => {
      if (this.open && document.pointerLockElement === this.surface) document.exitPointerLock();
    });
  }

  update(dt: number): void {
    if (!this.open) return;
    this.clock += dt;
    if (this.tab === 'connect' && this.clock >= this.nextConnect) {
      this.nextConnect = this.clock + CONNECT_REFRESH_S;
      this.renderConnect(false);
    }
    if (this.tab === 'graph') this.graph?.tick(this.clock);
    if ((this.tab === 'graph' || this.tab === 'runs') && this.results?.followLive(this.clock)) {
      this.refreshResults(false);
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  // ---- open and close --------------------------------------------------------------------------

  private show(): void {
    if (this.open) return;
    this.open = true;
    this.game.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    if (!this.enabled(this.tab)) this.tab = 'connect';
    this.render();
    this.tabButtons.get(this.tab)?.focus();
  }

  private hide(): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.add('hidden');
    this.results?.hide();
    this.body.replaceChildren();
    this.listed = '';
    this.capture().catch(() => undefined);
  }

  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    if (this.game.config.input.bindings.toggleDebug.includes(event.code)) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) this.game.tablet.close();
      return;
    }
    // The tab row: ← → move between the tabs that can be opened.
    const tab = (event.target as HTMLElement | null)?.dataset.tab;
    if (tab && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      const open = TABLET_TABS.filter((t) => this.enabled(t));
      const at = open.indexOf(tab as TabletTab);
      const next = open[(at + (event.key === 'ArrowRight' ? 1 : open.length - 1)) % open.length];
      if (next) {
        this.select(next);
        this.tabButtons.get(next)?.focus();
      }
    }
  }

  // ---- tabs ------------------------------------------------------------------------------------

  private enabled(tab: TabletTab): boolean {
    return this.game.tablet.tabEnabled(tab);
  }

  private select(tab: TabletTab): void {
    if (!this.enabled(tab) || tab === this.tab) return;
    this.tab = tab;
    this.status.textContent = '';
    this.render();
  }

  private relabel(): void {
    const t = this.game.texts;
    this.root.setAttribute('aria-label', t.ui('tablet.title', 'Lab tablet'));
    this.tabList.setAttribute('aria-label', t.ui('tablet.tabs', 'Tablet tabs'));
    const names: Record<TabletTab, string> = {
      connect: t.ui('tablet.tab.connect', 'Connect'),
      graph: t.ui('tablet.tab.graph', 'Graph'),
      runs: t.ui('tablet.tab.runs', 'Runs'),
      guide: t.ui('tablet.tab.guide', 'Guide'),
      simulation: t.ui('tablet.tab.simulation', 'Simulation'),
    };
    for (const [tab, button] of this.tabButtons) button.textContent = names[tab];
    this.closeButton.textContent = t.ui('tablet.close', 'Close');
    this.closeButton.setAttribute('aria-label', t.ui('tablet.closeHint', 'Close the tablet (Esc)'));
    this.listed = '';
  }

  /** The bar (title, tabs) and the current tab's page. */
  private render(): void {
    const t = this.game.texts;
    const view = this.game.tablet.connected();
    this.title.textContent = view
      ? t.ui('tablet.connectedTo', 'Tablet · {name}', { name: t.of(view.definition, 'name') })
      : t.ui('tablet.title', 'Lab tablet');
    for (const [tab, button] of this.tabButtons) {
      const on = this.enabled(tab);
      button.disabled = !on;
      button.setAttribute('aria-selected', String(tab === this.tab));
      button.tabIndex = tab === this.tab ? 0 : -1;
      button.title = on ? '' : t.ui('tablet.connectFirst', 'Connect to an apparatus first.');
    }
    this.body.setAttribute('aria-labelledby', `lab-tablet-tab-${this.tab}`);
    this.body.dataset.tab = this.tab;
    this.drawChip();
    if (this.tab !== 'graph' && this.tab !== 'runs') this.results?.hide();
    switch (this.tab) {
      case 'connect':
        this.renderConnect(true);
        break;
      case 'graph':
      case 'runs':
        this.renderResults();
        break;
      case 'guide':
        if (view) this.renderGuide(view);
        break;
      case 'simulation':
        if (view) this.renderSimulation(view);
        break;
    }
  }

  /** "Simulated" in the bar whenever a simulated setting of the station is not the real lab's. */
  private drawChip(): void {
    const t = this.game.texts;
    const view = this.game.tablet.connected();
    const off = view
      ? simulatedParameters(view.definition).filter(
          (p) => view.session.parameters[p.id] !== p.default,
        )
      : [];
    this.chip.classList.toggle('hidden', off.length === 0);
    this.chip.textContent =
      off.length === 0
        ? ''
        : t.ui('tablet.simulatedChip', 'Simulated: {settings}', {
            settings: off
              .map((p) => {
                const value = view?.session.parameters[p.id] ?? p.default;
                const preset = p.presets.find((s) => s.value === value);
                const name = preset ? ` (${decimal(t.of(preset, 'label'), t)})` : '';
                return `${p.symbol ?? t.of(p, 'label')} = ${formatQuantity(value, p.unit, t)}${name}`;
              })
              .join(', '),
          });
  }

  // ---- Connect ---------------------------------------------------------------------------------

  private renderConnect(force: boolean): void {
    const t = this.game.texts;
    const { tablet } = this.game;
    const near = tablet.reachable();
    const connected = tablet.connected();
    const list =
      connected && !near.some((v) => v.id === connected.id) ? [connected, ...near] : near;
    const sceneId = this.game.state.session.sceneId;
    const plannedTopics = sceneId
      ? this.game.wallScreen.topics(sceneId).filter((entry) => entry.planned.length > 0)
      : [];
    const key = [
      connected?.id ?? '',
      ...list.map((v) => `${v.id}:${v.session.state}`),
      ...plannedTopics.flatMap((entry) => entry.planned.map((e) => `p:${e.id}`)),
    ].join('|');
    if (!force && key === this.listed) return;
    this.listed = key;
    const items = el('ul', 'lab-tablet-stations');
    for (const view of list) {
      const on = view.id === connected?.id;
      const button = el('button', 'lab-tablet-station');
      button.type = 'button';
      button.dataset.station = view.id;
      button.setAttribute('aria-pressed', String(on));
      button.append(
        el('span', 'lab-tablet-station-name', t.of(view.definition, 'name')),
        el('span', 'lab-tablet-station-state', stateText(view.session.state, t)),
        ...(on ? [el('span', 'lab-tablet-badge', t.ui('tablet.connected', 'Connected'))] : []),
      );
      button.addEventListener('click', () => {
        const reason = on ? null : tablet.connect(view.id);
        this.status.textContent = reason ?? '';
      });
      const row = el('li');
      row.append(button);
      items.append(row);
    }
    const page: HTMLElement[] = [
      el(
        'p',
        'lab-tablet-lead',
        t.ui(
          'tablet.connectLead',
          'Apparatus within {m} m that has readings. A station with its own desk counts as a connected rig.',
          { m: TABLET_REACH_M },
        ),
      ),
    ];
    if (list.length > 0) page.push(items);
    else {
      page.push(
        el(
          'p',
          'lab-tablet-empty',
          t.ui(
            'tablet.nothingNear',
            'Nothing to read within {m} m: take the tablet to an apparatus.',
            {
              m: TABLET_REACH_M,
            },
          ),
        ),
      );
    }
    if (connected) {
      const off = el('button', 'lab-tablet-action', t.ui('tablet.disconnect', 'Disconnect'));
      off.type = 'button';
      off.addEventListener('click', () => tablet.disconnect());
      page.push(off);
    }
    if (plannedTopics.length > 0) {
      const comingSoon = t.ui('status.comingSoon', 'Coming soon');
      const section = el('section', 'lab-tablet-planned');
      section.append(el('h3', 'lab-tablet-planned-title', comingSoon));
      const plannedList = el('ul', 'lab-tablet-stations');
      for (const { topic, planned } of plannedTopics) {
        for (const experiment of planned) {
          const button = el('button', 'lab-tablet-station planned');
          button.type = 'button';
          button.disabled = true;
          button.setAttribute('aria-disabled', 'true');
          button.dataset.experiment = experiment.id;
          button.dataset.status = 'planned';
          const lock = el('span', 'lab-tablet-lock', '🔒');
          lock.setAttribute('aria-hidden', 'true');
          button.append(
            el('span', 'lab-tablet-station-name', t.of(experiment, 'name')),
            el('span', 'lab-tablet-station-state', t.of(topic, 'name')),
            lock,
            el('span', 'lab-tablet-badge planned', comingSoon),
          );
          const row = el('li');
          row.append(button);
          plannedList.append(row);
        }
      }
      section.append(plannedList);
      page.push(section);
    }
    this.body.replaceChildren(...page);
  }

  // ---- Graph and Runs: the results panel's own pieces ------------------------------------------

  /** Loads the results panel and the live graph (a chunk of their own, as the HUD does). */
  private load(): Promise<void> {
    this.loading ??= Promise.all([import('../ResultsPanel'), import('../LiveGraph')]).then(
      ([{ ResultsPanel }, { LiveGraph }]) => {
        this.results ??= new ResultsPanel(this.game.texts);
        this.graph ??= new LiveGraph(this.game.texts);
        if (this.open && (this.tab === 'graph' || this.tab === 'runs')) this.renderResults();
      },
      (error: unknown) => {
        this.loading = null;
        this.status.textContent = this.game.texts.ui(
          'tablet.loadFailed',
          'The graphs could not be loaded: try again.',
        );
        this.game.log.warn('The tablet could not load the results panel', error);
      },
    );
    return this.loading;
  }

  private renderResults(): void {
    const view = this.game.tablet.connected();
    const { results, graph } = this;
    if (!view) return;
    if (!results || !graph) {
      this.body.replaceChildren(
        el('p', 'lab-tablet-empty', this.game.texts.ui('tablet.loading', 'Loading…')),
      );
      void this.load();
      return;
    }
    if (this.tab === 'graph') {
      graph.show(view);
      this.showGraphLead(view);
      results.showPart('results');
      this.body.replaceChildren(this.graphLead, graph.root, results.root);
    } else {
      results.showPart('all');
      this.body.replaceChildren(results.root);
    }
    results.show(view);
    // A completed run's results on the screen: read (the guide's results step), as at its piece.
    this.game.tablet.resultsShown();
  }

  /** Shows the station again in the results (its view as it is now); `ended`: a run changed. */
  private refreshResults(ended: boolean): void {
    const view = this.game.tablet.connected();
    if (!view || !this.results?.visible) return;
    if (ended) this.game.tablet.resultsShown();
    if (ended || this.results.followsCurrentRun) this.results.show(view);
    if (ended && this.tab === 'graph') {
      this.graph?.show(view);
      this.showGraphLead(view);
    }
  }

  private showGraphLead(view: StationView): void {
    this.graphLead.textContent = graphLead(view.session.state, this.game.texts);
  }

  // ---- Guide -----------------------------------------------------------------------------------

  private renderGuide(view: StationView): void {
    const t = this.game.texts;
    const steps = guideSteps(view, t);
    // Before a run the open setup step comes first; after one, only what the station asks for.
    const toSet =
      view.session.run || view.next >= view.checklist.length
        ? -1
        : view.setup.findIndex((s) => !s.done);
    const next = toSet < 0 ? view.setup.length + view.next : toSet;
    const list = el('ol', 'lab-tablet-steps');
    steps.forEach((step, i) => {
      const row = el('li', 'lab-tablet-step');
      row.dataset.kind = step.kind;
      row.dataset.done = String(step.done);
      if (i === next) row.setAttribute('aria-current', 'step');
      row.append(
        el('span', 'lab-tablet-tick', step.done ? '✓' : String(i + 1)),
        el('span', 'lab-tablet-step-text', step.text),
      );
      list.append(row);
    });
    this.body.replaceChildren(
      el(
        'p',
        'lab-tablet-lead',
        t.ui(
          'tablet.guideLead',
          'The steps of {name}, ticked from what is done at the apparatus.',
          {
            name: t.of(view.definition, 'name'),
          },
        ),
      ),
      list,
      ...(view.next >= view.checklist.length
        ? [el('p', 'lab-tablet-done', t.ui('tablet.allDone', 'Every step is done.'))]
        : []),
    );
  }

  // ---- Simulation (D6) -------------------------------------------------------------------------

  private renderSimulation(view: StationView): void {
    const t = this.game.texts;
    const { tablet, stations } = this.game;
    const banner = el('div', 'lab-tablet-sim-banner');
    banner.append(
      el('strong', undefined, t.ui('tablet.simTitle', 'Simulation')),
      el(
        'span',
        undefined,
        t.ui(
          'tablet.simLead',
          'Settings no real lab can make. The results are the model’s for the setting chosen; Earth is the real lab’s.',
        ),
      ),
    );
    const page: HTMLElement[] = [banner];
    for (const p of simulatedParameters(view.definition)) {
      const now = view.session.parameters[p.id];
      const group = el('fieldset', 'lab-tablet-sim');
      group.append(
        el('legend', undefined, `${t.of(p, 'label')}${p.symbol ? ` (${p.symbol})` : ''}`),
      );
      const choices = el('div', 'lab-tablet-choices');
      let refusal: string | null = null;
      for (const choice of simulationChoices(p, t)) {
        const button = el('button', 'lab-tablet-choice');
        button.type = 'button';
        button.dataset.value = String(choice.value);
        button.dataset.real = String(choice.real);
        const current = now === choice.value;
        button.setAttribute('aria-pressed', String(current));
        button.append(
          el('span', 'lab-tablet-choice-name', choice.label),
          el('span', 'lab-tablet-choice-value', formatQuantity(choice.value, p.unit, t)),
          el(
            'span',
            'lab-tablet-badge',
            choice.real
              ? t.ui('tablet.realLab', 'Real lab')
              : t.ui('tablet.simulated', 'Simulated'),
          ),
        );
        const reason = current ? null : stations.simulateRefusal(view.id, p.id, choice.value);
        if (reason !== null) {
          button.disabled = true;
          button.title = reason;
          refusal ??= reason;
        }
        button.addEventListener('click', () => {
          if (current) return;
          this.status.textContent = tablet.setSimulated(p.id, choice.value) ?? '';
        });
        choices.append(button);
      }
      group.append(choices);
      if (refusal) group.append(el('p', 'lab-tablet-refusal', refusal));
      page.push(group);
    }
    this.body.replaceChildren(...page);
  }
}
