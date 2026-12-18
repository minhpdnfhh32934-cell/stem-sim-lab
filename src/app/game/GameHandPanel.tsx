import { HandPanel } from '@/app/sim/HandStage';
import { useT } from '@/app/i18n';
import { useHandStore } from '@/input/hand/handStore';
import { gameHand, useGameHandStore } from './gameHand';

/** Over SimLab 3D while its hand control is on: the lessons' camera panel with the game's signs. */
export function GameHandPanel() {
  const t = useT();
  const { signs, walk, run, turn, idle, panel } = useGameHandStore();
  const seen = useHandStore((s) => s.poses.length > 0);
  const walking = run ? 'run' : turn && walk === 0 ? 'turn' : 'walk';
  const said = signs.map((sign) => t(`game.hand.${sign === 'walk' ? walking : sign}`));
  // Why the player stopped is said before "no hand": a hand let down soon leaves the picture.
  const why = idle ? t(`game.hand.${idle}`) : t(seen ? 'game.hand.none' : 'hand.noHand');
  return (
    <HandPanel
      game={{
        start: gameHand.start,
        // Over a panel the hand is its pointer (game/src/platform/handCursor.ts), not a sign.
        hint: panel ? t('game.hand.panel') : [...new Set(said)].join(' ') || why,
        small: panel,
      }}
    />
  );
}
