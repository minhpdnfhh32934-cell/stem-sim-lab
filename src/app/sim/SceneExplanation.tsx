import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ListOrdered, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { fromSI } from '@/core/units';
import { challengesFor } from '@/learn/challenges';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { lessonSims } from '@/physics/registry';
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

/**
 * The result line rounds as the picture does; the list of answers under "Vì sao?" keeps its digits.
 * From 1000 on, three digits would change the number itself (1304 J read 1300 J).
 */
const lineDigits = (a: { value: number; unit: string }) =>
  Math.abs(fromSI(a.value, a.unit)) >= 1000 ? 4 : 3;

/** Short, deterministic explanation shown after a finite physics run settles. */
export function SceneExplanation({
  scene,
  onCover,
}: {
  scene: PhysicsScene;
  /** Stage area covered by the card; zero on both edges when hidden. */
  onCover?: (inset: { right: number; bottom: number }) => void;
}) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const {
    openScene,
    lesson,
    params,
    sources,
    validation,
    finished,
    scrubTime,
    intervened,
    problem,
  } = useSimStore(
    useShallow((s) => ({
      openScene: s.scene,
      lesson: s.lesson,
      params: s.params,
      sources: s.sources,
      validation: s.validation,
      finished: s.finished,
      scrubTime: s.scrubTime,
      intervened: s.intervened,
      problem: s.problem,
    })),
  );
  const [phase, setPhase] = useState<'hidden' | 'visible'>('hidden');
  /** One line first (it hid a quarter of the picture); the card once the learner asks why. */
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const focusAfterCloseRef = useRef(false);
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

    if (changed || !finished || scrubTime !== null || scene.endless || openScene?.id !== scene.id) {
      // R pressed in the card: the keyboard goes on at Play, as after Escape.
      focusAfterCloseRef.current = cardRef.current?.contains(document.activeElement) ?? false;
      setPhase('hidden');
      return;
    }
    if (!before.finished) {
      setPhase('hidden');
      const timeout = window.setTimeout(() => {
        setOpen(false);
        setPhase('visible');
      }, DELAY_MS);
      return () => {
        window.clearTimeout(timeout);
      };
    }
    return;
  }, [finished, lesson, openScene, params, scene.endless, scene.id, scrubTime, sources]);

  useEffect(() => {
    if (phase !== 'visible') return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const layout = useLayoutStore.getState();
      const otherUiIsOpen =
        layout.presentation ||
        layout.compactPanel !== null ||
        document.querySelector(
          'dialog[open], [data-back-close], .shell__drawer, .file-menu [role="menu"], [data-presentation], [role="tooltip"][popover]',
        );
      if (otherUiIsOpen) return;
      focusAfterCloseRef.current = cardRef.current?.contains(document.activeElement) ?? false;
      setPhase('hidden');
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [phase]);

  useLayoutEffect(() => {
    if (phase !== 'hidden' || !focusAfterCloseRef.current) return;
    focusAfterCloseRef.current = false;
    const play = document.querySelector<HTMLButtonElement>(
      '[data-timeline] .timeline button:first-child',
    );
    if (play) {
      play.focus();
      return;
    }
    const stage = cardRef.current?.closest<HTMLElement>('.stage');
    if (!stage) return;
    if (!stage.hasAttribute('tabindex')) stage.tabIndex = -1;
    stage.focus();
  }, [phase]);

  // Not in the render between a Reset and the effect that hides the card: the mark of an intervention
  // is already gone then, and the answer would be read out.
  const visible = phase === 'visible' && finished && scrubTime === null;
  // Solved only while shown: some scenes integrate and search in solve(), too slow for every drag.
  const solution = useMemo(() => {
    if (
      !visible ||
      intervened ||
      problem ||
      !openScene ||
      openScene.id !== scene.id ||
      validation.length > 0
    )
      return null;
    try {
      return openScene.solve(params, locale);
    } catch {
      return null;
    }
  }, [intervened, locale, openScene, params, problem, scene.id, validation, visible]);

  useLayoutEffect(() => {
    if (phase !== 'visible' || !openScene) return;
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
        if (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom <= stageRect.top + stageRect.height / 2
        )
          controlsBottom = Math.max(controlsBottom, rect.bottom);
      }
      const top = Math.max(gap, controlsBottom - stageRect.top + gap);

      const caption = stage.querySelector<HTMLElement>('.bio3d__bottom');
      const captionRect = caption?.getBoundingClientRect();
      card.style.removeProperty('bottom'); // the style sheet's, not what the last measure set
      const bottomStyle = Number.parseFloat(getComputedStyle(card).bottom);
      const bottom =
        captionRect && captionRect.width > 0 && captionRect.height > 0
          ? stageRect.bottom - captionRect.top + gap
          : Number.isFinite(bottomStyle)
            ? bottomStyle
            : gap;
      if (!isCompact && !open) {
        // In the free margin under the picture, beside a 3D view's caption: the picture must not
        // change size because a result came.
        const beside = stage.querySelector('.bio3d__caption')?.getBoundingClientRect();
        const room = beside?.width ? stageRect.right - beside.right - 2 * gap : stageRect.width;
        card.style.top = 'auto';
        // An opened caption leaves no room beside it: over it, then.
        card.style.bottom = `${room < 300 ? bottom : beside?.width ? gap : gap / 2}px`;
        card.style.maxHeight = 'none';
        card.style.maxWidth = room < 300 ? '' : `${room}px`;
        onCover?.({ right: 0, bottom: 0 });
        return;
      }
      card.style.removeProperty('max-width');
      if (isCompact) {
        // At the bottom; on a phone's low stage over the caption, where nothing else leaves room.
        const under = stageRect.height < 260 ? gap : bottom;
        card.style.top = 'auto';
        card.style.bottom = `${under}px`;
        card.style.maxHeight = !open
          ? 'none'
          : `${Math.min(stageRect.height * 0.45, Math.max(0, stageRect.height - gap - under))}px`;
        onCover?.({ right: 0, bottom: under - gap + card.getBoundingClientRect().height });
        return;
      }

      const remaining = Math.max(0, stageRect.height - top - bottom);
      const desired = Math.min(stageRect.height * 0.8, remaining);
      const maxHeight = Math.min(remaining, Math.max(120, desired));

      card.style.top = `${top}px`;
      card.style.bottom = `${bottom}px`;
      card.style.maxHeight = `${maxHeight}px`;
      // offsetLeft: where the card comes to rest, not where its entrance has got to.
      onCover?.({ right: stage.clientWidth - card.offsetLeft, bottom: 0 });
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
      onCover?.({ right: 0, bottom: 0 });
    };
  }, [intervened, onCover, open, openScene, phase, problem, solution]);

  // The button that opened the card went with the line: the keyboard goes on in the card.
  useLayoutEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  const shown = phase === 'visible' && openScene?.id === scene.id && validation.length === 0;
  const showSolution = shown && Boolean(solution && !intervened && !problem);
  const activeParams = shown ? openScene.params.filter((def) => !def.when || def.when(params)) : [];
  const paramEntries = activeParams.map((def) => ({
    def,
    value: params[def.key] ?? openScene?.defaults[def.key] ?? 0,
    isDefault: (sources[def.key] ?? 'default') === 'default',
  }));
  const allDefault = paramEntries.length > 0 && paramEntries.every((entry) => entry.isDefault);
  // The answer to the simulation's question goes first, else the one its challenge asks for.
  const about =
    (lesson ? lessonSims(lesson).find((sim) => sim.id === scene.id)?.answer : undefined) ??
    challengesFor(scene.id)[0]?.goal.answer;
  const solved = showSolution ? (solution?.answers ?? []) : [];
  const main = solved.find((answer) => answer.id === about) ?? solved[0];
  const answers = main ? [main, ...solved.filter((answer) => answer !== main)].slice(0, 3) : [];
  // The reasons with their numbers: a step without a formula ("choose the origin…") says no why.
  const steps = showSolution ? (solution?.steps.filter((step) => step.tex) ?? []) : [];

  const viewFull = () => {
    const layout = useLayoutStore.getState();
    if (layout.presentation) layout.setPresentation(false);
    layout.setBottomTab('solution');
  };
  const close = (
    <button
      ref={closeRef}
      type="button"
      className="scene-explanation__close"
      aria-label={t('solution.closeResult')}
      onClick={() => {
        focusAfterCloseRef.current = document.activeElement === closeRef.current;
        setPhase('hidden');
      }}
    >
      <X size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );

  return (
    <>
      <span className="scene-explanation__live" aria-live="polite" aria-atomic="true">
        {shown &&
          (main ? (
            <>
              <Subscripted text={L(main.label)} />: {fmtAnswer(locale, main, lineDigits(main))}
            </>
          ) : (
            t('solution.resultTitle')
          ))}
      </span>
      <section
        ref={cardRef}
        className={`scene-explanation${shown && !prefersReducedMotion() ? ' scene-explanation--enter' : ''}`}
        data-inset={!shown ? undefined : compact ? 'bottom' : open ? 'right' : undefined}
        data-line={open ? undefined : ''}
        hidden={!shown}
        aria-label={t('solution.resultTitle')}
      >
        {!open && (
          <>
            <p className="scene-explanation__summary">
              {intervened && t('solution.intervenedNote')}
              {main && (
                <>
                  <Subscripted text={L(main.label)} />:{' '}
                  <span className="mono scene-explanation__value">
                    {fmtAnswer(locale, main, lineDigits(main))}
                  </span>
                </>
              )}
            </p>
            <button
              type="button"
              className="btn btn--accent"
              onClick={() => {
                // A phone's stage is too low for the card: straight to the solution.
                const stage = cardRef.current?.closest<HTMLElement>('.stage');
                if (main && !(compact && stage && stage.clientHeight < 420)) setOpen(true);
                else viewFull();
              }}
            >
              {t(main ? 'solution.whyButton' : 'solution.viewFull')}
            </button>
            {close}
          </>
        )}
        {open && (
          <header className="scene-explanation__header">
            <h2>{t('solution.resultTitle')}</h2>
            {close}
          </header>
        )}
        {open && (
          <>
            <section className="scene-explanation__section scene-explanation__results">
              <h3>{t('solution.result')}</h3>
              <dl>
                {answers.map((answer) => (
                  <div key={answer.id} className="scene-explanation__row">
                    <dt>
                      <Subscripted text={L(answer.label)} />
                    </dt>
                    <dd>
                      <span className="mono scene-explanation__value">
                        {fmtAnswer(locale, answer)}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="scene-explanation__section scene-explanation__why">
              <h3>{t('solution.why')}</h3>
              <SolutionSteps steps={steps} count={4} />
            </section>
          </>
        )}
        {open && compact && (
          <section className="scene-explanation__section scene-explanation__params">
            <h3>{t('solution.paramsUsed')}</h3>
            <div className="scene-explanation__params-list" role="list">
              {paramEntries.map(({ def, value, isDefault }) => {
                const label = L(def.label);
                const formatted = paramText(def, value, locale, t, L);
                const defaultText =
                  isDefault && !allDefault ? `, ${t('params.source.default')}` : '';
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
        )}
        {open && (
          <button
            type="button"
            className="btn btn--accent scene-explanation__full"
            onClick={viewFull}
          >
            <ListOrdered size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('solution.viewFull')}
          </button>
        )}
      </section>
    </>
  );
}
