import { AlertTriangle, CheckCircle2, Eye, Info, Lightbulb, ListOrdered } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ExplainBox } from '@/app/ai/ExplainBox';
import { useT } from '@/app/i18n';
import { Subscripted } from '@/ui/Subscripted';
import { formatDeviation } from './numbers';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { compareCheck } from '@/physics/tolerance';
import type { PhysicsScene, Solution, SolutionStep } from '@/physics/types';
import { Equation } from '@/science-card/Equation';
import { EmptyState } from '@/ui/EmptyState';
import { useSimStore } from './simStore';
import '@/learn/learn.css';

/**
 * Engine-computed answers with their numerical cross-checks, and the step-by-step
 * derivation with the actual numbers substituted (MASTER_PROMPT §6.1 "Lời giải").
 */
export function SolutionPanel() {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const { scene, params, validation, problem } = useSimStore(
    useShallow((s) => ({
      scene: s.scene,
      params: s.params,
      validation: s.validation,
      problem: s.problem,
    })),
  );
  const solution = useMemo(() => {
    if (!scene || validation.length > 0) return null;
    try {
      return scene.solve(params, locale);
    } catch (e) {
      console.error(e);
      return null;
    }
  }, [scene, params, validation, locale]);

  if (!scene) {
    return (
      <EmptyState icon={ListOrdered} compact>
        {t('bottom.solutionEmpty')}
      </EmptyState>
    );
  }
  if (!solution) {
    return (
      <EmptyState icon={AlertTriangle} compact>
        {t('solution.invalid')}
      </EmptyState>
    );
  }
  // A new problem starts again from the first hint.
  return <SolutionBody key={problem?.text ?? ''} scene={scene} solution={solution} />;
}

/**
 * For a problem the learner typed in, the app helps responsibly (PROMPT_PHAN_2 A4.1): hints
 * first (Gợi ý 1 → Gợi ý 2 → … → Lời giải đầy đủ), with a button to see everything at once.
 * Topics opened from the library show the whole solution.
 */
function SolutionBody({ scene, solution }: { scene: PhysicsScene; solution: Solution }) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { intervened, problem } = useSimStore(
    useShallow((s) => ({ intervened: s.intervened, problem: s.problem })),
  );
  const [shown, setShown] = useState(problem ? 0 : Infinity);
  const full = shown >= solution.steps.length;
  const showAll = () => {
    setShown(Infinity);
  };

  return (
    <div className="solution">
      {intervened && (
        <p className="solution__note solution__note--warn" role="note">
          <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
          {t('solution.intervenedNote')}
        </p>
      )}
      <div className="solution__grid">
        <section>
          <h3 className="solution__heading">{t('solution.answers')}</h3>
          {full ? (
            <>
              <table className="solution__answers">
                <tbody>
                  {solution.answers.map((a) => {
                    const v =
                      a.check === undefined ? null : compareCheck(a.value, a.check, a.checkTol);
                    // An answer near 0 shows the absolute gap with its unit, never a ratio to 0.
                    // shortcut: the gap converts like a value, wrong for an offset unit (°C); no
                    // physics answer uses one — convert by the factor only if one ever does.
                    const dev = !v
                      ? ''
                      : v.relative
                        ? formatDeviation(locale, v.deviation)
                        : fmtQty(locale, v.deviation, a.unit, 1);
                    const asked = problem?.questions.includes(a.id) ?? false;
                    return (
                      <tr key={a.id} className={asked ? 'is-asked' : undefined}>
                        <th scope="row">
                          <Subscripted text={L(a.label)} />
                          {asked && <span className="asked-chip">{t('solution.asked')}</span>}
                        </th>
                        <td className="mono solution__value">{fmtAnswer(locale, a)}</td>
                        <td className="solution__check">
                          {v?.agrees && (
                            <span data-tip={t('solution.check')}>
                              <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                              {t('solution.agree', { value: dev })}
                            </span>
                          )}
                          {v && !v.agrees && (
                            <span data-tip={t('solution.check')} className="is-off">
                              <AlertTriangle size={13} strokeWidth={2} aria-hidden="true" />
                              {t('solution.disagree', { value: dev })}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ExplainBox scene={scene} solution={solution} problemText={problem?.text ?? ''} />
            </>
          ) : (
            <div className="solution__hidden" role="note">
              <p>{t('solution.tryFirst')}</p>
              <button type="button" className="btn" onClick={showAll}>
                <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
                {t('solution.showAll')}
              </button>
            </div>
          )}
        </section>
        <section>
          <h3 className="solution__heading">{t('solution.steps')}</h3>
          <SolutionSteps steps={solution.steps} count={shown} />
          {full ? (
            solution.notes?.map((n) => (
              <p key={n.vi} className="muted small">
                {L(n)}
              </p>
            ))
          ) : (
            <button
              type="button"
              className="btn btn--accent"
              onClick={() => {
                setShown(shown + 1);
              }}
            >
              <Lightbulb size={15} strokeWidth={1.75} aria-hidden="true" />
              {shown + 1 < solution.steps.length
                ? t('solution.nextHint', { n: shown + 1 })
                : t('solution.fullSolution')}
            </button>
          )}
        </section>
      </div>
      <p className="solution__note">
        <Info size={14} strokeWidth={1.75} aria-hidden="true" />
        {t('solution.engineNote')}
      </p>
    </div>
  );
}

/** Shared step renderer for the full solution and the short stage explanation. */
export function SolutionSteps({
  steps,
  count = steps.length,
}: {
  steps: readonly SolutionStep[];
  count?: number;
}) {
  const L = useLocalized();
  return (
    <ol className="solution__steps">
      {steps.slice(0, count).map((step, i) => (
        <li key={i}>
          <p>
            <Subscripted text={L(step.text)} />
          </p>
          {step.tex && <Equation tex={step.tex} />}
        </li>
      ))}
    </ol>
  );
}
