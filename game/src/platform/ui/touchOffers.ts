import type { InputAction } from '../../core/config';
import type { Game } from '../../game/Game';

/**
 * The touch buttons that come and go, with the key each shows (the HUD's prompt names the same on
 * touch, so "E Talk" is the E on Use): shown only while they can act (Phú's option 2C,
 * 2026-11-30). The stick, the look area, the bag, tasks, Explain, the phone and pause stay.
 */
export const TOUCH_KEYS = {
  interact: 'E',
  throw: '⤴',
  secondary: 'G',
  examine: 'F',
  stow: 'Q',
  pour: 'R',
  inspect: 'C',
} as const satisfies Partial<Record<InputAction, string>>;

export type TouchAction = keyof typeof TOUCH_KEYS;

type Facts = Pick<Game, 'interaction' | 'phone' | 'papers' | 'inventory' | 'state'> &
  Partial<Pick<Game, 'tablet' | 'inspect' | 'procedures'>>;

/**
 * What the coming-and-going buttons can do now, into `out` (cleared; nothing allocated): the same
 * facts the HUD's prompt is drawn from — what the hands hold, the focus and its actions, the phone,
 * the chosen paper, the selected slot.
 */
export function touchOffers(game: Facts, out: Set<TouchAction>): Set<TouchAction> {
  out.clear();
  if (game.procedures?.running) return out; // the hands are at the steps of one press
  const { interaction, phone, papers, inventory, state } = game;
  const held = interaction.heldEntity;
  if (held) {
    out.add('interact'); // set down, drop, or use it on what takes it
    if (held.item.physical.throwable) out.add('throw');
    if (held.item.inventory) out.add('stow');
    // A held piece (Phase N8a): its inspect window.
    if (game.inspect?.canOpen()) out.add('examine');
    // A held lab tablet: Use opens it, More sets it down (Phase N2) — unless the aim takes it.
    // Otherwise, a second use of the held object on the aimed target (G Assemble with a piece).
    const aimed = interaction.focused;
    if (game.tablet?.holding === held) {
      if (!aimed || !interaction.primaryAction(aimed.id)) out.add('secondary');
    } else if (
      aimed &&
      interaction.primaryAction(aimed.id) &&
      interaction.secondaryAction(aimed.id)
    ) {
      out.add('secondary');
    }
    const container = held.item.container;
    if (container) {
      out.add('inspect');
      if (container.pour) out.add('pour');
    }
    return out;
  }
  if (phone.out) {
    out.add('interact'); // call, or hang up
    out.add('stow'); // put the phone away
    if (phone.call.state === 'idle') out.add('secondary'); // delete a digit
    return out;
  }
  // Q takes out what the selected slot holds (a paper stays in the bag: E holds it up).
  if (phone.selected || (inventory.at(inventory.selected) !== null && !papers.chosen)) {
    out.add('stow');
  }
  // Talking (a lecture too), E goes on with the conversation; sitting or lying, E gets up.
  if ((state.session.conversation ?? null) !== null || state.player.rest !== null) {
    out.add('interact');
    return out;
  }
  const target = interaction.focused;
  if (target) {
    if (interaction.primaryAction(target.id)) out.add('interact');
    if (interaction.secondaryAction(target.id)) out.add('secondary');
    if (interaction.clickAction(target.id)) out.add('throw'); // a paper taken, a part dragged
  } else if (papers.chosen && (state.session.paper ?? null) === null) {
    out.add('interact'); // do (or read) the chosen test
  }
  return out;
}
