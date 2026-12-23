import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Lightbulb,
  PencilLine,
  Play,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { unitLabel } from '@/core/units';
import { loadScene } from '@/physics/registry';
import type { PhysicsScene } from '@/physics/types';
import { ReviewBadge } from '@/ui/Badges';
import { Celebrate } from '@/ui/Celebrate';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/IconButton';
import { Subscripted } from '@/ui/Subscripted';
import { toast } from '@/ui/toast';
import {
  checkTyped,
  practiceFor,
  scaleOf,
  setUp,
  type PracticeProblem,
  type Verdict,
} from './practice';
import { usePracticeStore } from './practiceStore';
import { useProgressStore } from './progressStore';

/** Units said by name in "đúng nếu là phút"; the others by their symbol. */
const UNIT_NAMES = { '1': 'number', ms: 'ms', s: 's', min: 'min', h: 'h' } as const;

/** "Bài tập" of the open lesson (#477): nothing when it has no problem. */
export function PracticeSection({ lesson }: { lesson: string }) {
  const t = useT();
  const failText = t('app.loadFailed');
  const [loaded, setLoaded] = useState<{ scene: PhysicsScene; problems: PracticeProblem[] }>();
  useEffect(() => {
    let live = true;
    Promise.all([loadScene(lesson), practiceFor(lesson)]).then(
      ([scene, problems]) => {
        if (live) setLoaded({ scene, problems });
      },
      (e: unknown) => {
        console.error(e);
        if (live) toast(failText, 'error');
      },
    );
    return () => {
      live = false;
    };
  }, [lesson, failText]);
  return loaded && loaded.problems.length > 0 ? <PracticeCard {...loaded} /> : null;
}

function PracticeCard({ scene, problems }: { scene: PhysicsScene; problems: PracticeProblem[] }) {
  const t = useT();
  const L = useLocalized();
  const id = useId();
  const locale = useSettingsStore((s) => s.locale);
  const gravity = useSettingsStore((s) => s.defaultGravity);
  const { card, typed, checked } = usePracticeStore();
  const problem = problems[card] ?? problems[0];
  const solvedBefore = useProgressStore((s) => problem !== undefined && !!s.practice[problem.id]);
  const work = useMemo(() => {
    if (!problem) return null;
    const draft = setUp(scene, problem, gravity);
    const { answers } = scene.solve(draft.params, locale);
    const boxes = problem.asks.flatMap((ask) => {
      const answer = answers.find((a) => a.id === ask);
      if (!answer) return [];
      return {
        key: `${problem.id}/${ask}`,
        answer,
        scale: scaleOf(scene, draft, answers, answer.unit),
      };
    });
    return { draft, boxes };
  }, [scene, problem, gravity, locale]);
  if (!problem || !work) return null;
  const { draft, boxes } = work;

  const turn = (by: number) => {
    usePracticeStore.setState({ card: (card + by + problems.length) % problems.length });
  };
  const check = () => {
    const now = boxes.map(({ key, answer, scale }) => {
      const text = typed[key] ?? '';
      return [key, { text, verdict: checkTyped(text, answer, scale) }] as const;
    });
    usePracticeStore.setState({ checked: { ...checked, ...Object.fromEntries(now) } });
    if (now.every(([, c]) => c.verdict.kind === 'right'))
      useProgressStore.getState().solvePractice(problem.id);
  };
  const show = async (hints: boolean) => {
    if (hints) useLayoutStore.getState().setBottomTab('solution');
    await sim.open(problem.topic, {
      params: draft.params,
      sources: draft.sources,
      problem: { text: problem.text, questions: problem.asks },
    });
    // The button pressed went with the simulation it replaced: the keyboard goes on in the new one.
    document
      .querySelector<HTMLElement>(
        hints
          ? '.bottom-panel [role="tab"][aria-selected="true"]'
          : '[data-timeline] .timeline button:first-child',
      )
      ?.focus();
  };

  const verdictOf = (key: string) => {
    const c = checked[key];
    return c && c.text === (typed[key] ?? '') ? c.verdict : undefined;
  };
  const allRight = boxes.every(({ key }) => verdictOf(key)?.kind === 'right');
  const tried = boxes.some(({ key }) => {
    const kind = checked[key]?.verdict.kind;
    return kind !== undefined && kind !== 'missing' && kind !== 'unreadable';
  });
  const unitName = (unit: string) =>
    Object.hasOwn(UNIT_NAMES, unit)
      ? t(`learn.practice.units.${UNIT_NAMES[unit as keyof typeof UNIT_NAMES]}`)
      : unitLabel(unit, locale);
  const say = (verdict: Verdict, unit: string) =>
    verdict.kind === 'unit'
      ? t('learn.practice.unit', { other: unitName(verdict.unit), unit: unitName(unit) })
      : t(`learn.practice.${verdict.kind}`);

  return (
    <section className="learn-card practice" aria-labelledby={`${id}-title`}>
      <header className="learn-card__head">
        <PencilLine size={16} strokeWidth={1.75} aria-hidden="true" />
        <h3 id={`${id}-title`}>{t('learn.practice.title')}</h3>
        {solvedBefore && (
          <span className="learn-card__badge">
            <Flag size={12} strokeWidth={2} aria-hidden="true" />
            {t('learn.practice.solved')}
          </span>
        )}
        {problems.length > 1 && (
          <div className="practice__nav">
            <IconButton
              icon={ChevronLeft}
              label={t('learn.practice.previous')}
              onClick={() => {
                turn(-1);
              }}
            />
            <span aria-live="polite">
              {t('learn.practice.count', {
                n: problems.indexOf(problem) + 1,
                total: problems.length,
              })}
            </span>
            <IconButton
              icon={ChevronRight}
              label={t('learn.practice.next')}
              onClick={() => {
                turn(1);
              }}
            />
          </div>
        )}
      </header>
      <p className="learn-card__task">
        <span lang="vi">{problem.text}</span>
        {locale !== 'vi' && <span className="muted"> ({t('learn.practice.inVietnamese')})</span>}
      </p>
      <form
        className="practice__form"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        {boxes.map(({ key, answer }) => {
          const unit = unitLabel(answer.unit, locale);
          const verdict = verdictOf(key);
          const box = `${id}-${answer.id}`;
          return (
            <div key={key} className="practice__answer">
              <label htmlFor={box}>
                <Subscripted text={L(answer.label)} />
                {unit && ` (${unit})`}
              </label>
              <input
                id={box}
                className="practice__input mono"
                inputMode="decimal"
                autoComplete="off"
                value={typed[key] ?? ''}
                aria-invalid={(verdict && verdict.kind !== 'right') || undefined}
                aria-describedby={`${box}-tolerance ${box}-verdict`}
                onChange={(e) => {
                  usePracticeStore.setState({ typed: { ...typed, [key]: e.target.value } });
                }}
              />
              <span id={`${box}-tolerance`} className="muted small">
                {t('learn.practice.tolerance')}
              </span>
              <span
                id={`${box}-verdict`}
                className={cx('practice__verdict', verdict?.kind === 'right' && 'is-right')}
                role="status"
              >
                {verdict && !allRight && say(verdict, answer.unit)}
              </span>
            </div>
          );
        })}
        <div className="practice__actions">
          <button type="submit" className="btn btn--accent">
            {t('learn.practice.check')}
          </button>
          <span role="status">
            {allRight && (
              <span className="learn-success">
                <Celebrate icon={CheckCircle2} />
                {t('learn.practice.allRight')}
              </span>
            )}
          </span>
          {tried && (
            <button type="button" className="btn" onClick={() => void show(false)}>
              <Play size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('learn.practice.view')}
            </button>
          )}
          {tried && !allRight && (
            <button type="button" className="btn" onClick={() => void show(true)}>
              <Lightbulb size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('learn.showHint')}
            </button>
          )}
        </div>
      </form>
      <ReviewBadge status={problem.review_status} />
    </section>
  );
}
