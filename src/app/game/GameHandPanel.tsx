import { HandPanel } from '@/app/sim/HandStage';
import { useT } from '@/app/i18n';
import { prefersReducedMotion } from '@/ui/three/availability';
import { gameHand, practiseAgain, skipPractice, useGameHandStore } from './gameHand';
import { PRACTICE_STEPS } from './handPractice';

/**
 * Over SimLab 3D while its hand control is on: the lessons' camera panel with the game's signs, and
 * before playing the practice of each sign (`handPractice.ts`), said in a polite live region.
 */
export function GameHandPanel() {
  const t = useT();
  const { signs, walk, run, panel, practice } = useGameHandStore();
  const walking = walk < 0 ? 'back' : run ? 'run' : 'walk';
  const said = signs.map((sign) => t(`game.hand.${sign === 'walk' ? walking : sign}`));
  const step = practice?.step;
  const title = step
    ? t('game.hand.practice.title', {
        n: PRACTICE_STEPS.indexOf(step) + 1,
        total: PRACTICE_STEPS.length,
      })
    : '';
  const sign = step ? t(`game.hand.practice.${step}`) : '';
  const tip = step && practice.tip ? t(`game.hand.practice.tip.${step}`) : '';
  return (
    <HandPanel
      game={{
        start: gameHand.start,
        hint: step ? null : [...new Set(said)].join(' ') || t('game.hand.none'),
        small: panel,
      }}
    >
      <p className="sr-only" aria-live="polite">
        {step ? [title, sign, tip].join(' ') : practice ? t('game.hand.practice.done') : ''}
      </p>
      {step && (
        // Said whole in the live region above.
        <div className="hand-practice" aria-hidden="true">
          <p className="hand-panel__line">{title}</p>
          <p className="hand-practice__sign">{sign}</p>
          {practice.held > 0 && <p className="hand-panel__hint">{t('game.hand.practice.hold')}</p>}
          {practice.held > 0 && !prefersReducedMotion() && (
            <span
              className="hand-practice__held"
              style={{ transform: `scaleX(${String(practice.held)})` }}
            />
          )}
          {tip && <p className="hand-panel__hint">{tip}</p>}
        </div>
      )}
      <div className="hand-panel__actions">
        {step ? (
          <button key="skip" type="button" className="btn" onClick={skipPractice}>
            {t('game.hand.practice.skip')}
          </button>
        ) : (
          <button key="again" type="button" className="btn" onClick={practiseAgain}>
            {t('game.hand.practice.again')}
          </button>
        )}
      </div>
    </HandPanel>
  );
}
