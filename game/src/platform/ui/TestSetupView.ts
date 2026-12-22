import { Disposables } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import { subjectCatalog } from '../../game/catalog';
import type { Game } from '../../game/Game';
import type { TestRequest } from '../../gameplay/papers/PaperSystem';
import {
  QUESTION_LEVELS,
  QUESTION_TYPES,
  type QuestionLevel,
  type QuestionType,
} from '../../simulation/questions';
import { el } from './dom';

const COUNTS = [5, 10, 15, 20, 30, 40];
/** The tab of the options (how many, which kinds, which levels), beside the subjects' tabs. */
const OPTIONS = 'options';
/** A subject's colour where its lab names none (the interface's cyan). */
const SUBJECT_COLOUR = '#4fb3d9';

/** "#rrggbb" as "r g b", for `rgb(var(--section-rgb) / a)`. */
const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(' ');

/**
 * The teacher's question "what should the test cover?" answered (Phase Y-5): a form over his line
 * while the conversation's script asks for it (`form: 'test-setup'`). Laid out as a game's settings
 * (Phú 2026-11-30, as the Settings page): the subjects on the left, each in its lab's own colour
 * with how many of its simulations are chosen; the chosen subject's topics on the right, a row
 * per simulation with a question bank, turned on or off by a click. Under them, rows for how many
 * questions (‹ n ›), which kinds and which levels (THPT's four), and how many questions the choice
 * can have before he is asked. "Write it" hands the choice to `papers.request`, "not now" ends the
 * conversation. The choice is kept for the next test. It only asks the PaperSystem.
 */
export class TestSetupView implements GameSystem {
  readonly id = 'test-setup-view';
  private readonly root = el('section', 'test-setup hidden');
  private readonly subscriptions = new Disposables();
  private open = false;
  private npcId = '';
  private readonly experiments = new Set<string>();
  /** The subject shown on the right (a lab type), kept for the next test. */
  private subject = '';
  private count = 10;
  private readonly types = new Set<QuestionType>(QUESTION_TYPES);
  private readonly levels = new Set<QuestionLevel>(QUESTION_LEVELS);
  private readonly available = el('p', 'test-setup-available');
  private readonly write = el('button', 'test-setup-write');
  /** Each subject's tab count ("2/37") and its simulations, redrawn as the choice changes. */
  private readonly tallies: { label: HTMLElement; ids: readonly string[] }[] = [];

  constructor(
    private readonly parent: HTMLElement,
    private readonly game: Game,
  ) {}

  get shown(): boolean {
    return this.open;
  }

  init(): void {
    const { events } = this.game;
    this.root.setAttribute('aria-label', 'test setup');
    this.parent.append(this.root);
    const s = this.subscriptions;
    const check = () => this.check();
    s.add(events.subscribe('ConversationOpened', check));
    s.add(events.subscribe('ConversationChanged', check));
    s.add(events.subscribe('ConversationClosed', check));
    s.add(events.subscribe('LanguageChanged', () => this.open && this.render()));
  }

  update(): void {
    // Drawn on events; nothing per frame.
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  /** Shown while the teacher's line asks for it. */
  private check(): void {
    const script = this.game.npcs.script;
    const conversation = this.game.state.session.conversation ?? null;
    const wanted = script?.form === 'test-setup' && conversation !== null;
    if (wanted === this.open) return;
    this.open = wanted;
    this.npcId = conversation?.npcId ?? '';
    this.root.classList.toggle('hidden', !wanted);
    if (!wanted) {
      this.root.replaceChildren();
      return;
    }
    this.render();
    if (!this.game.papers.banksReady) {
      this.game
        .loadQuestions()
        .then(() => this.open && this.render())
        .catch(() => this.open && this.render());
    }
  }

  private render(): void {
    const t = this.game.texts;
    const papers = this.game.papers;
    const title = el('h2', 'test-setup-title', t.ui('testSetup.title', 'Your test'));
    if (!papers.banksReady) {
      this.root.replaceChildren(
        title,
        el('p', 'test-setup-loading', t.ui('testSetup.loading', 'Getting the questions…')),
      );
      return;
    }
    const tabs = el('nav', 'test-setup-tabs');
    const main = el('div', 'test-setup-main');
    const panes: HTMLElement[] = [];
    this.tallies.length = 0;
    const listed = new Set<string>();
    for (const { laboratory, topics } of subjectCatalog(this.game.content)) {
      const subject = laboratory.type;
      const colour = rgbOf(laboratory.accent ?? SUBJECT_COLOUR);
      const pane = el('div', 'test-setup-pane');
      pane.dataset.subject = subject;
      pane.style.setProperty('--section-rgb', colour);
      const ids: string[] = [];
      const rows: HTMLButtonElement[] = [];
      const comingSoon = t.ui('status.comingSoon', 'Coming soon');
      for (const { topic, experiments } of topics) {
        const shown = experiments.filter(
          ({ experiment }) => papers.bank(experiment.id) !== null && !listed.has(experiment.id),
        );
        if (shown.length === 0) continue;
        pane.append(el('h4', 'test-setup-topic', t.of(topic, 'name')));
        for (const { experiment, status } of shown) {
          listed.add(experiment.id);
          if (status === 'planned') {
            this.experiments.delete(experiment.id);
            const row = el('button', 'test-setup-row planned');
            row.type = 'button';
            row.disabled = true;
            row.setAttribute('aria-disabled', 'true');
            row.dataset.experiment = experiment.id;
            row.dataset.status = 'planned';
            const badge = el('span', 'test-setup-soon', `🔒 ${comingSoon}`);
            row.append(badge, el('span', 'test-setup-label', t.of(experiment, 'name')));
            pane.append(row);
            continue;
          }
          ids.push(experiment.id);
          const row = this.toggleButton('test-setup-row', t.of(experiment, 'name'), () =>
            this.experiments.has(experiment.id),
          );
          row.dataset.experiment = experiment.id;
          row.addEventListener('click', () => {
            this.toggle(this.experiments, experiment.id, !this.experiments.has(experiment.id));
            this.mark(row, this.experiments.has(experiment.id));
          });
          rows.push(row);
          pane.append(row);
        }
      }
      if (ids.length === 0) continue;
      const all = el('button', 'test-setup-mini', t.ui('testSetup.all', 'All'));
      const none = el('button', 'test-setup-mini', t.ui('testSetup.none', 'None'));
      for (const [button, on] of [
        [all, true],
        [none, false],
      ] as const) {
        button.type = 'button';
        button.addEventListener('click', () => {
          for (const id of ids) this.toggle(this.experiments, id, on);
          for (const row of rows) this.mark(row, on);
        });
      }
      const head = el('div', 'test-setup-pane-head');
      head.append(el('h3', undefined, t.of(laboratory, 'displayName')), all, none);
      pane.prepend(head);
      panes.push(pane);
      main.append(pane);

      const tab = el('button', 'test-setup-tab');
      tab.type = 'button';
      tab.dataset.subject = subject;
      tab.style.setProperty('--section-rgb', colour);
      const tally = el('span', 'test-setup-tab-count');
      tab.append(el('span', 'test-setup-tab-name', t.of(laboratory, 'displayName')), tally);
      tab.addEventListener('click', () => this.show(subject, tabs, panes));
      this.tallies.push({ label: tally, ids });
      tabs.append(tab);
    }
    // On a phone held sideways the options are a section of their own (CSS shows this tab only
    // on a short screen); a computer has them under the list.
    const optionsTab = el('button', 'test-setup-tab test-setup-options-tab');
    optionsTab.type = 'button';
    optionsTab.dataset.subject = OPTIONS;
    optionsTab.append(el('span', 'test-setup-tab-name', t.ui('testSetup.options', 'Test options')));
    optionsTab.addEventListener('click', () => this.show(OPTIONS, tabs, panes));
    tabs.append(optionsTab);
    if (!panes.some((p) => p.dataset.subject === this.subject)) {
      this.subject = panes[0]?.dataset.subject ?? '';
    }
    const shell = el('div', 'test-setup-shell');
    shell.append(tabs, main);
    this.show(this.subject, tabs, panes);

    const levelNames: Record<QuestionLevel, string> = {
      recognise: t.ui('testSetup.recognise', 'Recognise'),
      understand: t.ui('testSetup.understand', 'Understand'),
      apply: t.ui('testSetup.apply', 'Apply'),
      analyse: t.ui('testSetup.analyse', 'Analyse (hardest)'),
    };
    const typeNames: Record<QuestionType, string> = {
      choice: t.ui('testSetup.choice', 'Multiple choice'),
      'true-false': t.ui('testSetup.trueFalse', 'True or false'),
    };
    const options = el('div', 'test-setup-options');
    options.append(
      this.optionRow(t.ui('testSetup.count', 'Questions'), this.counter()),
      this.optionRow(
        t.ui('testSetup.types', 'Kinds'),
        ...QUESTION_TYPES.map((type) => this.chip(typeNames[type], this.types, type)),
      ),
      this.optionRow(
        t.ui('testSetup.levels', 'Levels'),
        ...QUESTION_LEVELS.map((level) => this.chip(levelNames[level], this.levels, level)),
      ),
    );

    const lines = this.game.content.npcs.tryGet(this.npcId)?.test;
    this.write.type = 'button';
    this.write.textContent = lines
      ? t.of(lines.choices.write, 'label')
      : t.ui('testSetup.write', 'Write it');
    this.write.onclick = () => this.ask();
    const cancel = el(
      'button',
      'test-setup-cancel',
      lines ? t.of(lines.choices.cancel, 'label') : t.ui('testSetup.cancel', 'Not now'),
    );
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.game.papers.cancel());
    const actions = el('div', 'test-setup-actions');
    actions.append(this.write, cancel);
    const footer = el('div', 'test-setup-footer');
    footer.append(this.available, actions);

    this.root.replaceChildren(title, shell, options, footer);
    this.refresh();
  }

  /** The subject `subject` on the right: its tab marked, its pane shown. */
  private show(subject: string, tabs: HTMLElement, panes: readonly HTMLElement[]): void {
    this.subject = subject;
    for (const tab of tabs.querySelectorAll<HTMLButtonElement>('.test-setup-tab')) {
      const on = tab.dataset.subject === subject;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-pressed', String(on));
    }
    for (const pane of panes) pane.hidden = pane.dataset.subject !== subject;
    this.root.classList.toggle('options-on', subject === OPTIONS);
  }

  /** A row of the options: its name on the left, its controls on the right. */
  private optionRow(name: string, ...controls: HTMLElement[]): HTMLElement {
    const row = el('div', 'test-setup-option');
    const right = el('div', 'test-setup-option-controls');
    right.append(...controls);
    row.append(el('span', 'test-setup-option-name', name), right);
    return row;
  }

  /** How many questions, as ‹ n ›: the steps of COUNTS. */
  private counter(): HTMLElement {
    const box = el('div', 'test-setup-count');
    const less = el('button', 'test-setup-step', '‹');
    const more = el('button', 'test-setup-step', '›');
    const value = el('span', 'test-setup-count-value');
    less.setAttribute('aria-label', '−');
    more.setAttribute('aria-label', '+');
    const draw = () => {
      const i = COUNTS.indexOf(this.count);
      value.textContent = String(this.count);
      box.dataset.value = String(this.count);
      less.disabled = i <= 0;
      more.disabled = i >= COUNTS.length - 1;
    };
    for (const [button, step] of [
      [less, -1],
      [more, 1],
    ] as const) {
      button.type = 'button';
      button.addEventListener('click', () => {
        const next = COUNTS[COUNTS.indexOf(this.count) + step];
        if (next === undefined) return;
        this.count = next;
        draw();
        this.refresh();
      });
    }
    draw();
    box.append(less, value, more);
    return box;
  }

  /** A choice that is on or off (a kind, a level), kept in `set`. */
  private chip<T>(text: string, set: Set<T>, value: T): HTMLButtonElement {
    const chip = this.toggleButton('test-setup-chip', text, () => set.has(value));
    chip.addEventListener('click', () => {
      this.toggle(set, value, !set.has(value));
      this.mark(chip, set.has(value));
    });
    return chip;
  }

  private toggleButton(className: string, text: string, on: () => boolean): HTMLButtonElement {
    const button = el('button', className);
    button.type = 'button';
    button.append(el('span', 'test-setup-mark'), el('span', 'test-setup-label', text));
    this.mark(button, on());
    return button;
  }

  private mark(button: HTMLButtonElement, on: boolean): void {
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('on', on);
  }

  /** The count of questions the choice can have, and whether it can be asked for. */
  private refresh(): void {
    const t = this.game.texts;
    for (const { label, ids } of this.tallies) {
      label.textContent = `${ids.filter((id) => this.experiments.has(id)).length}/${ids.length}`;
    }
    const request = this.request();
    const n = request.experiments.length === 0 ? 0 : this.game.papers.available(request);
    this.available.textContent =
      request.experiments.length === 0
        ? t.ui('testSetup.pick', 'Choose at least one simulation.')
        : n === 0
          ? t.ui('testSetup.nothing', 'No question matches this choice.')
          : n < request.count
            ? t.ui('testSetup.fewer', 'Only {n} questions match: the test will have {n}.', { n })
            : t.ui('testSetup.enough', 'The test will have {n} questions.', { n });
    this.available.classList.toggle('short', n < request.count);
    this.write.disabled = n === 0;
  }

  private ask(): void {
    if (this.write.disabled) return;
    this.game.papers.request(this.npcId, this.request());
  }

  private request(): TestRequest {
    return {
      // In the order of the catalog (the rows), not of the clicks.
      experiments: [...this.root.querySelectorAll<HTMLElement>('[data-experiment]')]
        .map((row) => row.dataset.experiment ?? '')
        .filter((id) => this.experiments.has(id)),
      count: this.count,
      types: QUESTION_TYPES.filter((type) => this.types.has(type)),
      levels: QUESTION_LEVELS.filter((level) => this.levels.has(level)),
    };
  }

  private toggle<T>(set: Set<T>, value: T, on: boolean): void {
    if (on) set.add(value);
    else set.delete(value);
    this.refresh();
  }
}
