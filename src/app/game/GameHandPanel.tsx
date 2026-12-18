import { HandPanel } from '@/app/sim/HandStage';
import { useT } from '@/app/i18n';
import { gameHand, useGameHandStore } from './gameHand';

/** Over SimLab 3D while its hand control is on: the lessons' camera panel with the game's signs. */
export function GameHandPanel() {
  const t = useT();
  const { signs, walk, run, turn, idle, panel } = useGameHandStore();
  const walking = run ? 'run' : turn && walk === 0 ? 'turn' : 'walk';
  const said = signs.map((sign) => t(`game.hand.${sign === 'walk' ? walking : sign}`));
  return (
    <HandPanel
      game={{
        start: gameHand.start,
        hint: [...new Set(said)].join(' ') || t(`game.hand.${idle ?? 'none'}`),
        small: panel,
      }}
    />
  );
}
