import type { Game } from '../../game/Game';
import { experimentStatusIn } from '../../simulation/experiment';
import { el } from './dom';
import { Speech } from './speech';

/**
 * "Thầy làm mẫu" in the task panel: a button that opens the list of the experiments of the lab the
 * player is in (the one they follow first), one to ask the teacher to demonstrate; while it goes, its
 * status line (step n of N and what it is) and the caption of what the teacher says, read aloud in
 * the game's language. It only asks the DemoSystem; the world is the teacher's.
 */
export class DemoPicker {
  readonly root = el('div', 'demo-picker');
  private readonly button = el('button', 'menu-button demo-button');
  private readonly choices = el('div', 'demo-choices hidden');
  private readonly select = el('select', 'demo-select');
  private readonly go = el('button', 'menu-button demo-go');
  private readonly note = el('p', 'demo-note hidden');
  private readonly status = el('p', 'demo-status hidden');
  private readonly caption = el('p', 'demo-caption hidden');
  private readonly speech = new Speech();
  private heard = 0;
  private shownKey = '';

  constructor(private readonly game: Game) {
    this.button.type = 'button';
    this.go.type = 'button';
    this.choices.append(el('label', 'demo-pick'), this.select, this.go, this.note);
    this.root.append(this.button, this.choices, this.status, this.caption);
    this.button.addEventListener('click', () => this.toggle());
    this.go.addEventListener('click', () => this.begin());
    this.words();
  }

  /** The experiments of the player's lab the teacher can show: [id, name], the followed one first. */
  experiments(): [string, string][] {
    const { game } = this;
    const room = game.state.player.roomId;
    const scene = game.content.scenes
      .all()
      .find((s) => s.kind === 'world' && room !== null && s.rooms.includes(room));
    if (!scene) return [];
    const followed = game.tasks.active?.task.id.replace(/^guide\./, '') ?? '';
    const allTopics =
      (
        game.content.topics as
          | {
              all?: () => readonly {
                experiments: readonly string[];
                status?: 'open' | 'planned' | undefined;
              }[];
            }
          | undefined
      )?.all?.() ?? [];
    const seen = new Map<string, string>();
    for (const { guides } of game.wallScreen.topics(scene.id)) {
      for (const g of guides) {
        if (experimentStatusIn(allTopics, g.definition.id) === 'planned') continue;
        seen.set(g.definition.id, game.texts.of(g.definition, 'name'));
      }
    }
    return [...seen].sort(([a], [b]) => Number(b === followed) - Number(a === followed));
  }

  /** Opens or closes the experiment list (the first one chosen: the one they follow). */
  toggle(): void {
    const open = this.choices.classList.contains('hidden');
    this.choices.classList.toggle('hidden', !open);
    if (!open) return;
    this.words();
    const list = this.experiments();
    this.select.replaceChildren(
      ...list.map(([id, name]) => {
        const option = el('option', undefined, name);
        option.value = id;
        return option;
      }),
    );
    this.go.disabled = list.length === 0;
    this.note.classList.toggle('hidden', list.length > 0);
  }

  get picking(): boolean {
    return !this.choices.classList.contains('hidden');
  }

  /** Asks the teacher to demonstrate the chosen experiment; why not is shown, else the list closes. */
  begin(): void {
    const why = this.game.demo.start(this.select.value);
    if (why) {
      this.note.textContent = why;
      this.note.classList.remove('hidden');
      return;
    }
    this.choices.classList.add('hidden');
  }

  /** Each frame: the status line and the caption, and a new line read aloud. Cheap when idle. */
  update(): void {
    const demo = this.game.demo.current;
    this.status.classList.toggle('hidden', !demo);
    this.caption.classList.toggle('hidden', !demo);
    if (!demo) {
      if (this.shownKey !== '') {
        this.shownKey = '';
        this.speech.stop();
        this.heard = 0;
      }
      return;
    }
    const { texts, language, volumes, muted } = this.game;
    const step = demo.step;
    const key = `${demo.stepIndex}|${demo.speechVersion}|${language}|${demo.phase}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.status.textContent = texts.ui(
      'demo.status',
      'The teacher is demonstrating: step {n}/{total} — {step}',
      {
        n: Math.min(demo.stepIndex + 1, demo.stepCount),
        total: demo.stepCount,
        step: step ? step.label[language] : '',
      },
    );
    this.caption.textContent = demo.subtitle;
    if (demo.speechVersion !== this.heard) {
      this.heard = demo.speechVersion;
      const volume = muted ? 0 : (volumes.master / 100) * (volumes.voice / 100);
      this.speech.speak(demo.subtitle, language, volume, () => undefined);
    }
  }

  /** The words of the buttons, in the game's language. */
  words(): void {
    const t = this.game.texts;
    this.button.textContent = t.ui('demo.button', 'Teacher demo');
    this.go.textContent = t.ui('demo.go', 'Start');
    this.note.textContent = t.ui(
      'demo.none.list',
      'There is no experiment here for the teacher to demonstrate.',
    );
    const label = this.choices.firstElementChild;
    if (label)
      label.textContent = t.ui('demo.pick', 'Choose an experiment for the teacher to demonstrate');
    this.shownKey = '';
  }

  dispose(): void {
    this.speech.stop();
    this.root.remove();
  }
}
