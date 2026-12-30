import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import type { HandChoice, HandInput } from '../handInput';
import { el } from './dom';

/**
 * What a fist asks where the thing aimed at offers more than one action (`HandInput.choice`): a large
 * button for each, in the prompt's words, under the crosshair, and a smaller one to do nothing. The
 * hand's own pointer presses them (handCursor.ts); a player at the keyboard never sees it.
 */
export class HandChoiceView implements GameSystem {
  readonly id = 'hand-choice';
  private readonly root = el('div', 'hand-choice hidden');
  private shown: HandChoice | null = null;

  constructor(
    app: HTMLElement,
    private readonly game: Game,
    private readonly hands: Pick<HandInput, 'choice' | 'pick' | 'cancel'>,
  ) {
    this.root.setAttribute('role', 'group');
    app.append(this.root);
  }

  update(): void {
    const { choice } = this.hands;
    if (choice === this.shown) return;
    this.shown = choice;
    this.root.classList.toggle('hidden', choice === null);
    const button = (className: string, label: string, onClick: (event: Event) => void) => {
      const b = el('button', `menu-button ${className}`, label);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    this.root.replaceChildren(
      ...(choice?.options ?? []).map((option) =>
        // A real mouse's click (or a key's) is no hand's: what the hands' pointer sends is never trusted.
        button('hand-choice-option', option.label, ({ isTrusted }) =>
          isTrusted ? this.hands.pick(option, null) : this.hands.pick(option),
        ),
      ),
      ...(choice
        ? [
            button('hand-choice-none', this.game.texts.ui('hand.none', 'Never mind'), () =>
              this.hands.cancel(),
            ),
          ]
        : []),
    );
  }

  dispose(): void {
    this.root.remove();
  }
}
