import { HandPanel } from '@/app/sim/HandStage';
import { useT } from '@/app/i18n';
import { gameHand, useGameHandStore } from './gameHand';

/** Over SimLab 3D while its hand control is on: the lessons' camera panel with the game's signs. */
export function GameHandPanel() {
  const t = useT();
  const { signs, walk, run, panel } = useGameHandStore();
  const walking = walk < 0 ? 'back' : run ? 'run' : 'walk';
  const said = signs.map((sign) => t(`game.hand.${sign === 'walk' ? walking : sign}`));
  return (
    <HandPanel
      game={{
        start: gameHand.start,
        // Over a panel the hand is its pointer (game/src/platform/handCursor.ts), not a sign.
        hint: panel ? t('game.hand.panel') : [...new Set(said)].join(' ') || t('game.hand.none'),
        small: panel,
      }}
    />
  );
}
