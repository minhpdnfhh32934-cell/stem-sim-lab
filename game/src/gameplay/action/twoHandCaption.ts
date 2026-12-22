import type { Texts } from '../../core/i18n';
import type { AttachKind } from '../../simulation/experiment';
import type { ItemDefinition } from '../item';
import type { HandPlan, HandSide, TwoHandPhase } from './twoHand';

/** What a two-handed action is doing, as the caption over the hotbar says it. */
export interface TwoHandCaptionInput {
  readonly kind: AttachKind;
  readonly phase: TwoHandPhase;
  readonly plan: HandPlan;
  /** The piece fitted (its name) and what receives it. */
  readonly piece: ItemDefinition;
  readonly target: ItemDefinition;
}

/**
 * The caption of a two-handed action (owner, 2026-12-08): which hand steadies what and which fits
 * the piece, or that the piece is being passed to the other hand first; '' once the hands return
 * (nothing left to say). Pure: the HUD shows it.
 */
export function twoHandCaption(texts: Texts, input: TwoHandCaptionInput): string {
  const { kind, phase, plan } = input;
  if (phase === 'return') return '';
  const piece = texts.of(input.piece, 'displayName');
  const target = texts.of(input.target, 'displayName');
  const hand = (side: HandSide) =>
    side < 0 ? texts.ui('hands.left', 'left hand') : texts.ui('hands.right', 'right hand');
  if (phase === 'pass') {
    return texts.ui('hands.pass', 'Passing the {piece} to your {hand}', {
      piece,
      hand: hand(plan.insert),
    });
  }
  const params = { piece, target, steady: hand(plan.steady), insert: hand(plan.insert) };
  switch (kind) {
    case 'insert':
      return texts.ui(
        'hands.insert',
        'Steadying the {target} with your {steady}; your {insert} pushes the {piece} home',
        params,
      );
    case 'screw':
      return texts.ui(
        'hands.screw',
        'Steadying the {target} with your {steady}; your {insert} screws the {piece} in',
        params,
      );
    case 'clip':
      return texts.ui(
        'hands.clip',
        'Steadying the {target} with your {steady}; your {insert} clips the {piece} on',
        params,
      );
    case 'hang':
      return texts.ui(
        'hands.hang',
        'Steadying the {target} with your {steady}; your {insert} hangs the {piece} on',
        params,
      );
    case 'place':
      return texts.ui(
        'hands.place',
        'Steadying the {target} with your {steady}; your {insert} sets the {piece} in place',
        params,
      );
  }
}
