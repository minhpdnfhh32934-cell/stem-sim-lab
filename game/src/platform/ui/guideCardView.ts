import type { Texts } from '../../core/i18n';
import type { Game } from '../../game/Game';
import type { GuideCard } from '../../gameplay/experiment/guideCard';
import type { GuideKey } from '../../simulation/experiment';
import { el, keyLabel } from './dom';

/** How long (ms) a finished step's ✓ shows before the next step's card. */
const DONE_MS = 900;
/** How long (ms) on one step before its "Why?" unfolds by itself (a beginner may be stuck). */
const WHY_AFTER_MS = 20_000;

/** The keys the chips name: the bindings' first codes. */
export interface CardKeys {
  readonly interact: string | undefined;
  readonly secondary: string | undefined;
  /** The hands before the camera play: the chips name their signs. */
  readonly hands: boolean;
}

/** The keys a card names now. */
export const cardKeys = ({ config, input }: Game): CardKeys => ({
  interact: config.input.bindings.interact[0],
  secondary: config.input.bindings.secondary[0],
  hands: input.handsOn,
});

/** A key chip's words: a key's cap, or a gesture in the current language. */
export function keyChip(key: GuideKey, keys: CardKeys, texts: Texts): string {
  if (keys.hands && key !== 'look') {
    return key === 'drag'
      ? texts.ui('key.fistDrag', 'Make a fist and drag')
      : texts.ui('key.fist', 'Fist');
  }
  switch (key) {
    case 'interact':
      return keyLabel(keys.interact, texts);
    case 'secondary':
      return keyLabel(keys.secondary, texts);
    case 'click':
      return texts.ui('guide.key.click', 'Click');
    case 'drag':
      return texts.ui('guide.key.drag', 'Drag');
    case 'wheel':
      return texts.ui('guide.key.wheel', 'Mouse wheel');
    case 'look':
      return texts.ui('guide.key.look', 'Look');
  }
}

/**
 * The beginner's "what to do now" card on screen (docs/guide-style.md), the same in the assembly
 * view, on the HUD at the bench and in the task panel: "Step 3 of 7", the key chip and one short
 * action, a "Why?" button that unfolds one line, and a ✓ on the finished step a moment before the
 * next one. "Why?" unfolds by itself after WHY_AFTER_MS on one step (in the room the mouse is
 * captured, so the button cannot be clicked there). It draws what it is given (`GuideCard`) and
 * changes nothing.
 */
export class GuideCardView {
  readonly root: HTMLElement;
  private readonly head = el('span', 'guide-card-step');
  private readonly note = el('p', 'guide-card-note hidden');
  private readonly action = el('p', 'guide-card-action');
  /** Every step's sentence names the keys: said once what a hand does for them. */
  private readonly hands = el('p', 'guide-card-hands hidden');
  private readonly whyButton = el('button', 'guide-card-why-toggle');
  private readonly why = el('p', 'guide-card-why hidden');
  private card: GuideCard | null = null;
  private headText: string | undefined;
  private whyOpen = false;
  private finishedUntil = 0;
  private timer = 0;
  private whyTimer = 0;

  constructor(
    className: string,
    private readonly texts: () => Texts,
    private readonly keys: () => CardKeys,
  ) {
    this.root = el('div', `guide-card ${className}`.trim());
    this.root.setAttribute('aria-live', 'polite');
    this.whyButton.type = 'button';
    this.whyButton.setAttribute('aria-expanded', 'false');
    this.whyButton.addEventListener('click', () => {
      this.whyOpen = !this.whyOpen;
      this.draw();
    });
    this.root.append(this.head, this.note, this.action, this.hands, this.whyButton, this.why);
  }

  /**
   * Shows `card`; `finished` (from `CardAdvance`): the step just done, shown with a ✓ first.
   * `head` overrides the step count's words (the task panel's "Step 1 of 13").
   */
  show(card: GuideCard, finished: GuideCard | null = null, head?: string): void {
    if (this.card?.id !== card.id) {
      this.whyOpen = false;
      // Still on the same step a while (the mouse may be captured: no click): "Why?" unfolds.
      window.clearTimeout(this.whyTimer);
      if (card.why !== null && !card.done) {
        this.whyTimer = window.setTimeout(() => {
          this.whyOpen = true;
          if (performance.now() >= this.finishedUntil) this.draw();
        }, WHY_AFTER_MS);
      }
    }
    this.card = card;
    this.headText = head;
    if (finished) {
      this.finishedUntil = performance.now() + DONE_MS;
      this.drawFinished(finished);
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.draw(), DONE_MS);
      return;
    }
    if (performance.now() < this.finishedUntil) return; // the ✓ first; the timer draws it
    this.draw();
  }

  dispose(): void {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.whyTimer);
    this.root.remove();
  }

  private draw(): void {
    const card = this.card;
    if (!card) return;
    const t = this.texts();
    this.root.classList.remove('finished');
    this.root.classList.toggle('done', card.done);
    this.head.textContent =
      this.headText ??
      (card.done
        ? t.ui('guide.card.allDone', 'All done')
        : card.total > 0
          ? t.ui('hud.step', 'Step {n} of {total}', { n: card.n, total: card.total })
          : '');
    this.head.classList.toggle('hidden', this.head.textContent === '');
    this.note.textContent = card.note ?? '';
    this.note.classList.toggle('hidden', card.note === null);
    const parts: HTMLElement[] = [];
    if (card.key) {
      parts.push(el('kbd', `guide-card-key key-${card.key}`, keyChip(card.key, this.keys(), t)));
    }
    parts.push(el('span', 'guide-card-text', card.action));
    this.action.replaceChildren(...parts);
    const byHand = this.keys().hands && !card.done;
    this.hands.textContent = byHand
      ? t.ui('guide.card.hands', 'Where it says E, G or the left mouse button: make a fist.')
      : '';
    this.hands.classList.toggle('hidden', !byHand);
    const why = card.why;
    this.whyButton.classList.toggle('hidden', why === null);
    this.whyButton.textContent = this.whyOpen
      ? t.ui('guide.card.whyHide', 'Why? ▴')
      : t.ui('guide.card.why', 'Why? ▾');
    this.whyButton.setAttribute('aria-expanded', String(this.whyOpen));
    this.why.textContent = why ?? '';
    this.why.classList.toggle('hidden', why === null || !this.whyOpen);
  }

  /** The step just done: ✓ and its words, before the next one. */
  private drawFinished(card: GuideCard): void {
    const t = this.texts();
    this.root.classList.add('finished');
    this.root.classList.remove('done');
    this.head.textContent = t.ui('guide.card.stepDone', '✓ Done');
    this.head.classList.remove('hidden');
    this.note.classList.add('hidden');
    this.action.replaceChildren(el('span', 'guide-card-text', card.action));
    this.hands.classList.add('hidden');
    this.whyButton.classList.add('hidden');
    this.why.classList.add('hidden');
  }
}
