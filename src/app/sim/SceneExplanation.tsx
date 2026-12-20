import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ListOrdered, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import type { ParamDef, PhysicsScene } from '@/physics/types';
import { Equation } from '@/science-card/Equation';
import { Subscripted } from '@/ui/Subscripted';
import { prefersReducedMotion } from '@/ui/three/availability';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { SolutionSteps } from './SolutionPanel';
import { useSimStore } from './simStore';

const DELAY_MS = 5000;
const TOP_CONTROL_SELECTOR =
  '.stage__hud, .stage__view-switch, .bio3d__hud [data-inset="top"], .bio3d__hud [data-inset="corner"]';

function paramText(
  def: ParamDef,
  value: number,
  locale: 'vi' | 'en',
  t: ReturnType<typeof useT>,
  L: ReturnType<typeof useLocalized>,
) {
  if (def.kind === 'toggle') return t(value > 0.5 ? 'solution.enabled' : 'solution.disabled');
  if (def.kind === 'choice') {
    const choice = def.choices?.find((option) => option.value === value);
    return choice ? L(choice.label) : fmtQty(locale, value, '1');
  }
  return fmtQty(locale, value, def.unit ?? '1');
}

/** Short, deterministic explanation shown after a finite physics run settles. */
export function SceneExplanation({
  scene,
  onCover,
}: {
  scene: PhysicsScene;
  /** Pixels the card covers along the stage's right edge: 0 when hidden or a bottom sheet. */
  onCover?: (right: number) => void;
}) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { openScene, lesson, params, sources, validation, finished, intervened, problem } =
    useSimStore(
      useShallow((s) => ({
        openScene: s.scene,
        lesson: s.lesson,
        params: s.params,
        sources: s.sources,
        validation: s.validation,
        finished: s.finished,
        intervened: s.intervened,
        problem: s.problem,
      })),
    );
  const [phase, setPhase] = useState<'hidden' | 'pending' | 'visible' | 'dismissed'>('hidden');
  const [compact, setCompact] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const previous = useRef({
    sceneId: scene.id,
    openScene,
    lesson,
    params,
    sources,
    finished,
  });

  useEffect(() => {
    const before = previous.current;
    const changed =
      before.sceneId !== scene.id ||
      before.openScene !== openScene ||
      before.lesson !== lesson ||
      before.params !== params ||
      before.sources !== sources;
    previous.current = { sceneId: scene.id, openScene, lesson, params, sources, finished };

    if (changed || !finished || scene.endless || openScene?.id !== scene.id) {
      setPhase('hidden');
      return;
    }
    if (!before.finished) {
      setPhase('pending');
      const timeout = window.setTimeout(() => {
        setPhase('visible');
      }, DELAY_MS);
      return () => {
        window.clearTimeout(timeout);
      };
    }
    return;
  }, [finished, lesson, openScene, params, scene.endless, scene.id, sources]);

  useEffect(() => {
    if (phase !== 'visible') return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPhase('dismissed');
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [phase]);

  const visible = phase === 'visible';
  // Solved only while shown: some scenes integrate and search in solve(), too slow for every drag.
  const solution = useMemo(() => {
    if (!visible || !openScene || openScene.id !== scene.id || validation.length > 0) return null;
    try {
      return openScene.solve(params, locale);
    } catch {
      return null;
    }
  }, [visible, locale, openScene, params, scene.id, validation]);

  useLayoutEffect(() => {
    if (phase !== 'visible' || !solution || !openScene) return;
    const card = cardRef.current;
    const stage = card?.closest<HTMLElement>('.stage');
    if (!card || !stage) return;

    const measure = () => {
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width === 0 || stageRect.height === 0) return;

      const isCompact = Boolean(stage.closest('.shell[data-compact]'));
      setCompact((current) => (current === isCompact ? current : isCompact));

      const gap = Number.parseFloat(getComputedStyle(stage).getPropertyValue('--space-3')) || 0;
      let controlsBottom = stageRect.top;
      for (const control of stage.querySelectorAll<HTMLElement>(TOP_CONTROL_SELECTOR)) {
        const rect = control.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0)
          controlsBottom = Math.max(controlsBottom, rect.bottom);
      }
      const top = Math.max(gap, controlsBottom - stageRect.top + gap);

      const caption = stage.querySelector<HTMLElement>('.bio3d__bottom');
      const captionRect = caption?.getBoundingClientRect();
      const bottomStyle = Number.parseFloat(getComputedStyle(card).bottom);
      const bottom =
        captionRect && captionRect.width > 0 && captionRect.height > 0
          ? stageRect.bottom - captionRect.top + gap
          : Number.isFinite(bottomStyle)
            ? bottomStyle
            : gap;
      const remaining = Math.max(0, stageRect.height - top - bottom);
      const heightRatio = isCompact ? 0.45 : 0.8;

      card.style.top = `${top}px`;
      card.style.bottom = `${bottom}px`;
      card.style.maxHeight = `${Math.min(stageRect.height * heightRatio, remaining)}px`;
      // offsetLeft: where the card comes to rest, not where its entrance has got to.
      onCover?.(isCompact ? 0 : stage.clientWidth - card.offsetLeft);
    };

    measure();
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (resizeObserver) {
      resizeObserver.observe(stage);
      stage.querySelectorAll<HTMLElement>(TOP_CONTROL_SELECTOR).forEach((element) => {
        resizeObserver.observe(element);
      });
      const caption = stage.querySelector<HTMLElement>('.bio3d__bottom');
      if (caption) resizeObserver.observe(caption);
      resizeObserver.observe(card);
    }
    const mutationObserver =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            measure();
            if (!resizeObserver) return;
            stage.querySelectorAll<HTMLElement>(TOP_CONTROL_SELECTOR).forEach((element) => {
              resizeObserver.observe(element);
            });
            const caption = stage.querySelector<HTMLElement>('.bio3d__bottom');
            if (caption) resizeObserver.observe(caption);
          });
    mutationObserver?.observe(stage, { childList: true, subtree: true });
    window.addEventListener('resize', measure);
    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', measure);
      onCover?.(0);
    };
  }, [onCover, openScene, phase, solution]);

  const shown = phase === 'visible' && Boolean(solution && openScene);
  const activeParams =
    shown && openScene ? openScene.params.filter((def) => !def.when || def.when(params)) : [];
  const paramEntries = activeParams.map((def) => ({
    def,
    value: params[def.key] ?? openScene?.defaults[def.key] ?? 0,
    isDefault: (sources[def.key] ?? 'default') === 'default',
  }));
  const allDefault = paramEntries.length > 0 && paramEntries.every((entry) => entry.isDefault);
  const answers = solution?.answers.slice(0, 3) ?? [];
  // The reasons with their numbers: a step without a formula ("choose the origin…") says no why.
  const steps = solution?.steps.filter((step) => step.tex) ?? [];

  return (
    <section
      ref={cardRef}
      className={`scene-explanation${shown && !prefersReducedMotion() ? ' scene-explanation--enter' : ''}`}
      data-inset={shown ? (compact ? 'bottom' : 'right') : undefined}
      hidden={!shown}
      aria-labelledby="scene-explanation-title"
    >
      <header className="scene-explanation__header">
        <h2 id="scene-explanation-title" aria-live="polite" aria-atomic="true">
          {t('solution.resultTitle')}
        </h2>
        <button
          type="button"
          className="scene-explanation__close"
          aria-label={t('solution.closeResult')}
          onClick={() => {
            setPhase('dismissed');
          }}
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>
      {intervened && (
        <p className="scene-explanation__intervened" role="note">
          {t('science.intervened')}
        </p>
      )}
      <section className="scene-explanation__section scene-explanation__results">
        <h3>{t('solution.result')}</h3>
        <dl>
          {answers.map((answer) => (
            <div key={answer.id} className="scene-explanation__row">
              <dt>
                <Subscripted text={L(answer.label)} />
              </dt>
              <dd>
                <span className="mono scene-explanation__value">{fmtAnswer(locale, answer)}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {/* A typed-in problem gives hints first (SolutionPanel): its steps stay behind the button. */}
      {!problem && (
        <section className="scene-explanation__section scene-explanation__why">
          <h3>{t('solution.why')}</h3>
          <SolutionSteps steps={steps} count={4} />
        </section>
      )}
      <section className="scene-explanation__section scene-explanation__params">
        <h3>{t('solution.paramsUsed')}</h3>
        <div className="scene-explanation__params-list" role="list">
          {paramEntries.map(({ def, value, isDefault }) => {
            const label = L(def.label);
            const formatted = paramText(def, value, locale, t, L);
            const defaultText = isDefault && !allDefault ? `, ${t('params.source.default')}` : '';
            return (
              <span
                key={def.key}
                className="scene-explanation__param"
                role="listitem"
                aria-label={`${label}: ${formatted}${defaultText}`}
              >
                <span className="scene-explanation__param-symbol">
                  {def.symbol ? (
                    <span role="math" aria-label={label}>
                      <Equation tex={L(def.symbol)} display={false} />
                    </span>
                  ) : (
                    <Subscripted text={label} />
                  )}
                </span>
                <span aria-hidden="true"> = </span>
                <span className="scene-explanation__value" aria-hidden="true">
                  {formatted}
                </span>
                {isDefault && !allDefault && (
                  <span className="scene-explanation__default" aria-hidden="true">
                    {t('params.source.default')}
                  </span>
                )}
              </span>
            );
          })}
        </div>
        {allDefault && (
          <p className="scene-explanation__defaults">{t('solution.defaultsSummary')}</p>
        )}
      </section>
      <button
        type="button"
        className="btn btn--accent scene-explanation__full"
        onClick={() => {
          const layout = useLayoutStore.getState();
          if (layout.presentation) layout.setPresentation(false);
          layout.setBottomTab('solution');
        }}
      >
        <ListOrdered size={16} strokeWidth={1.75} aria-hidden="true" />
        {t('solution.viewFull')}
      </button>
    </section>
  );
}
