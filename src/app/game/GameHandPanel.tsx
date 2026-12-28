import { HandPanel } from '@/app/sim/HandStage';
import { useT } from '@/app/i18n';
import { useHandStore } from '@/input/hand/handStore';
import { prefersReducedMotion } from '@/ui/three/availability';
import { gameHand, practiseAgain, skipPractice, useGameHandStore } from './gameHand';
import { PRACTICE_STEPS } from './handPractice';

/**
 * Over SimLab 3D while its hand control is on: the lessons' camera panel with the game's signs, and
 * before playing the practice of each sign (`handPractice.ts`), said in a polite live region.
 */
export function GameHandPanel() {
  const t = useT();
  const { signs, walk, run, turn, idle, panel, practice } = useGameHandStore();
  const seen = useHandStore((s) => s.poses.length > 0);
  const walking = run ? 'run' : turn && walk === 0 ? 'turn' : 'walk';
  const said = signs.map((sign) => t(`game.hand.${sign === 'walk' ? walking : sign}`));
  // Why the player stopped is said before "no hand": a hand let down soon leaves the picture.
  const why = idle ? t(`game.hand.${idle}`) : t(seen ? 'game.hand.none' : 'hand.noHand');
  const step = practice?.step;
  const title = step
    ? t('game.hand.practice.title', {
        n: PRACTICE_STEPS.indexOf(step) + 1,
        total: PRACTICE_STEPS.length,
      })
    : '';
  const sign = step ? t(`game.hand.practice.${step}`) : '';
  // A sign is held still; the fist that is pulled has gone far enough and may open.
  const read =
    step === 'drag'
      ? practice?.held === 1 && t('game.hand.practice.pulled')
      : step && practice.held > 0 && t('game.hand.practice.hold');
  const tip = step && practice.tip ? t(`game.hand.practice.tip.${step}`) : '';
  // Said while the camera panel shows it: a game panel over it, and it is said again once it closes.
  const told = useHandStore((s) => s.status === 'on') && !panel;
  return (
    <>
      {/* Mounted with the game, empty until the camera is on: a live region says changes, not what
          it held when it came. Each part is its own node, and only a part that changes is said. */}
      <p className="sr-only" aria-live="polite">
        {told && step && (
          <>
            <span>{`${title} ${sign}`}</span>
            {tip && <span>{` ${tip}`}</span>}
            {read && <span>{` ${read}`}</span>}
          </>
        )}
        {told && practice && !step && t('game.hand.practice.done')}
      </p>
      <HandPanel
        game={{
          start: gameHand.start,
          // Over a panel the hand is its pointer (game/src/platform/handCursor.ts), not a sign.
          hint: panel ? t('game.hand.panel') : step ? null : [...new Set(said)].join(' ') || why,
          small: panel,
        }}
      >
        {step && (
          // Said in the live region above.
          <div className="hand-practice" aria-hidden="true">
            <p className="hand-panel__line">{title}</p>
            <p className="hand-practice__sign">{sign}</p>
            {read && <p className="hand-panel__hint">{read}</p>}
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
    </>
  );
}
