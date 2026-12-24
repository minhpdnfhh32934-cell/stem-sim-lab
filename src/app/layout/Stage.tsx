import {
  AlertTriangle,
  DraftingCompass,
  Hand,
  MousePointer2,
  MoveUpRight,
  Pin,
  PinOff,
  Ruler,
  Scan,
  Spline,
  Timer,
  X,
  type LucideIcon,
} from 'lucide-react';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { changedParams, togglePin, useCompareStore } from '@/app/sim/compare';
import { sim as runtime } from '@/app/sim/runtime';
import { useGameStore } from '@/app/game/gameStore';
import { HandPanel, HandToggle } from '@/app/sim/HandStage';
import { useHandOffered } from '@/app/sim/handOffered';
import { SceneStage } from '@/app/sim/SceneStage';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Stopwatch } from '@/app/sim/Stopwatch';
import { ValidationFixes } from '@/app/sim/ValidationFixes';
import { useSimStore } from '@/app/sim/simStore';
import { SUBJECT_ICON } from '@/app/subjectIcons';
import { toolInEffect, useWorkspaceStore, type StageTool } from '@/app/workspaceStore';
import { useModuleStore } from '@/modules/moduleStore';
import { GUIDED_TOPICS } from '@/studio/guided/topics';
import { fmtQty } from '@/physics/common/tex';
import { lessonSims } from '@/physics/registry';
import { Boundary } from '@/ui/Boundary';
import { EmptyState } from '@/ui/EmptyState';
import { Skeleton } from '@/ui/Skeleton';
import { IconButton } from '@/ui/IconButton';
import { useScrollCue } from '@/ui/useScrollCue';
import { StageAnnouncer } from './StageAnnouncer';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useShow3d } from '@/biology/view3d/support';

/** `basic`: shown in Basic mode too (drag, measure, vectors, camera — PROMPT_PHAN_2 A4.2). */
const MODES: { id: StageTool; icon: LucideIcon; basic: boolean }[] = [
  { id: 'select', icon: MousePointer2, basic: true },
  { id: 'drag', icon: Hand, basic: true },
  { id: 'ruler', icon: Ruler, basic: true },
  { id: 'protractor', icon: DraftingCompass, basic: false },
];

type Toggle = 'stopwatch' | 'vectors' | 'trail';
const TOGGLES: { id: Toggle; icon: LucideIcon; basic: boolean }[] = [
  { id: 'stopwatch', icon: Timer, basic: false },
  { id: 'vectors', icon: MoveUpRight, basic: true },
  { id: 'trail', icon: Spline, basic: false },
];

/** The scroll areas that fill a module's stage: a fade says when a lesson goes on below. */
const MODULE_BODIES =
  '.bio-scroll, .chem-view, .guided-stage, .amine-view, .cx-view, .der-stage__body, .ec-view, .ester-view, .groups-view, .nuclear-reaction, .organic-stage__body';

/**
 * Central simulation area: the canvas of the open scene, the floating tool bar and
 * status overlays (time, intervention, invalid parameters).
 */
export const Stage = memo(function Stage() {
  const t = useT();
  // Over the game the camera has a panel of its own.
  const gameOpen = useGameStore((s) => s.open);
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  // A tool switched on in Advanced stays visible, so it can be switched off again.
  const shown = (basic: boolean, on: boolean) => advanced || basic || on;
  const { subject, chosenTool, setActiveTool, hasSimulation, simTime } = useWorkspaceStore(
    useShallow((s) => ({
      subject: s.subject,
      chosenTool: s.activeTool,
      setActiveTool: s.setActiveTool,
      hasSimulation: s.hasSimulation,
      simTime: s.simTime,
    })),
  );
  const sim = useSimStore(
    useShallow((s) => ({
      scene: s.scene,
      lesson: s.lesson,
      loading: s.loading,
      error: s.error,
      validation: s.validation,
      intervened: s.intervened,
      // Not while the learner looks at an earlier moment of it.
      finished: s.finished && (s.scrubTime === null || s.scrubTime >= s.duration),
      stopwatch: s.stopwatch,
      vectors: s.vectors,
      trail: s.trail,
      scrubTime: s.scrubTime,
      params: s.params,
    })),
  );
  const activeTool = toolInEffect(chosenTool, sim.scene?.axisUnit);
  const mod = useModuleStore(
    useShallow((s) => ({
      active: s.active,
      requested: s.requested,
      loading: s.loading,
      error: s.error,
    })),
  );
  const ghost = useCompareStore((s) =>
    s.ghost && s.ghost.sceneId === sim.scene?.id ? s.ghost : null,
  );
  const { show3d } = useShow3d((sim.scene?.id ?? '') as Bio3DLesson);
  const in3d = sim.scene?.view3d !== undefined && show3d;
  const handOffered = useHandOffered(sim.scene) && !in3d;
  const SubjectIcon = SUBJECT_ICON[subject];
  const disabled = !hasSimulation;
  // On a short stage the tool column scrolls: a fade says more tools are below.
  const cue = useScrollCue();
  const bodyCue = useScrollCue(MODULE_BODIES);

  // A scene borrowed from another lesson carries the name of its tab ("Không khí và chân không").
  const borrowed = lessonSims(sim.lesson ?? '').find((s) => s.id === sim.scene?.id)?.name;
  const sceneTitle = sim.scene ? Lz(borrowed ?? sim.scene.title) : '';

  if (mod.active || mod.loading || mod.error) {
    const View = mod.active?.view.Stage;
    // A descriptive textbook lesson is no simulation: its frame never says it is one.
    const lesson = (GUIDED_TOPICS as readonly (string | null)[]).includes(mod.requested);
    return (
      <section
        ref={bodyCue}
        className="stage stage--module"
        aria-label={t(lesson ? 'stage.lessonRegion' : 'stage.regionLabel')}
      >
        <Boundary of={mod.active?.id}>{View && <View />}</Boundary>
        {mod.loading && (
          <Skeleton
            label={t(lesson ? 'stage.lessonLoading' : 'stage.loading')}
            className="stage__skeleton"
          />
        )}
        {mod.error && (
          <div className="stage__message" role="alert">
            <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
            <p>{`${t(lesson ? 'stage.lessonError' : 'stage.engineError')}: ${mod.error}`}</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="stage" aria-label={t('stage.regionLabel')}>
      {!sim.scene && <div className="stage__grid" aria-hidden="true" />}
      <Boundary of={sim.scene?.id}>{sim.scene && <SceneStage scene={sim.scene} />}</Boundary>

      {/* The canvas tools; a scene shown in 3D has its own controls (#302). */}
      {!in3d && (
        <div
          ref={cue}
          className="stage__toolbar scroll-cue"
          role="toolbar"
          aria-label={t('stage.toolbarLabel')}
        >
          {MODES.filter(
            (m) =>
              toolInEffect(m.id, sim.scene?.axisUnit) === m.id &&
              shown(m.basic, activeTool === m.id),
          ).map((m) => {
            const label = t(`stage.tools.${m.id}`);
            const off = disabled && m.id !== 'select';
            return (
              <IconButton
                key={m.id}
                icon={m.icon}
                label={off ? `${label} — ${t('stage.toolUnavailable')}` : label}
                tooltipSide="right"
                active={activeTool === m.id}
                disabled={off}
                onClick={() => {
                  setActiveTool(m.id);
                }}
              />
            );
          })}
          <span className="stage__toolbar-sep" aria-hidden="true" />
          {TOGGLES.filter((tg) => shown(tg.basic, sim[tg.id])).map((tg) => {
            const label = t(`stage.tools.${tg.id}`);
            return (
              <IconButton
                key={tg.id}
                icon={tg.icon}
                label={disabled ? `${label} — ${t('stage.toolUnavailable')}` : label}
                tooltipSide="right"
                active={!disabled && sim[tg.id]}
                disabled={disabled}
                onClick={() => {
                  useSimStore.setState((s) => ({ [tg.id]: !s[tg.id] }));
                }}
              />
            );
          })}
          <span className="stage__toolbar-sep" aria-hidden="true" />
          <IconButton
            icon={Scan}
            label={
              disabled
                ? `${t('stage.tools.fitView')} — ${t('stage.toolUnavailable')}`
                : t('stage.tools.fitView')
            }
            tooltipSide="right"
            disabled={disabled}
            onClick={() => {
              useSimStore.setState((s) => ({ fitRequest: s.fitRequest + 1 }));
            }}
          />
          {sim.scene?.trail && (
            <IconButton
              icon={ghost ? PinOff : Pin}
              label={t(ghost ? 'stage.tools.unpinCompare' : 'stage.tools.pinCompare')}
              tooltipSide="right"
              active={ghost !== null}
              disabled={disabled}
              onClick={() => {
                togglePin(runtime.history);
              }}
            />
          )}
          {handOffered && (
            <>
              <span className="stage__toolbar-sep" aria-hidden="true" />
              <HandToggle disabled={disabled} />
            </>
          )}
        </div>
      )}
      {handOffered && !gameOpen && sim.scene && <HandPanel key={sim.scene.id} />}

      {sim.scene && <StageAnnouncer title={sceneTitle} />}
      {/* No aria-live here: the time changes every frame (StageAnnouncer speaks state changes). */}
      {sim.scene && (
        <div className="stage__hud">
          <span className="stage__hud-title">{sceneTitle}</span>
          <span className="mono">
            t ={' '}
            {formatNumber(locale, sim.scrubTime ?? simTime, {
              minimumFractionDigits: 3,
              maximumFractionDigits: 3,
            })}{' '}
            s
          </span>
          {sim.finished && <span className="stage__chip">{t('stage.finished')}</span>}
          {sim.scrubTime !== null && <span className="stage__chip">{t('stage.replay')}</span>}
          {sim.intervened && (
            <span className="stage__chip stage__chip--warn">{t('science.intervened')}</span>
          )}
        </div>
      )}

      {sim.stopwatch && sim.scene && <Stopwatch />}

      {ghost && sim.scene && <CompareLegend />}

      {sim.scene && sim.validation.length > 0 && (
        <div className="stage__message" role="alert">
          <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
          <div>
            {sim.validation.map((v) => (
              <p key={v.vi}>{Lz(v)}</p>
            ))}
            <ValidationFixes
              scene={sim.scene}
              params={sim.params}
              onApply={(change) => {
                for (const [k, v] of Object.entries(change)) runtime.setParam(k, v);
              }}
            />
          </div>
        </div>
      )}

      {sim.error && (
        <div className="stage__message" role="alert">
          <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
          <p>
            {sim.error === 'nonFinite'
              ? t('stage.nonFinite')
              : `${t('stage.engineError')}: ${sim.error}`}
          </p>
        </div>
      )}

      {sim.loading && <StageSkeleton />}

      {!hasSimulation && !sim.loading && (
        <div className="stage__empty">
          <EmptyState icon={SubjectIcon} title={t('stage.emptyTitle')}>
            <p>{t('stage.emptyBody')}</p>
          </EmptyState>
        </div>
      )}
    </section>
  );
});

/** "Nét đứt: lần chạy đã ghim" + what changed since (values of the pinned run). */
function CompareLegend() {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const ghost = useCompareStore((s) => s.ghost);
  const { scene, params } = useSimStore(useShallow((s) => ({ scene: s.scene, params: s.params })));
  if (!ghost || !scene) return null;
  const changed = changedParams(
    scene.params.filter((d) => d.kind === 'number'),
    ghost.params,
    params,
  ).slice(0, 3);
  return (
    <div className="stage__compare" role="status">
      <svg width="26" height="8" aria-hidden="true">
        <line x1="1" y1="4" x2="25" y2="4" />
      </svg>
      <span>
        {t('stage.compareLegend')}
        {changed.length > 0 && (
          <small>
            {t('stage.compareBefore', {
              values: changed
                .map(
                  (d) => `${L(d.label)} ${fmtQty(locale, ghost.params[d.key] ?? 0, d.unit ?? '1')}`,
                )
                .join(' · '),
            })}
          </small>
        )}
      </span>
      <button
        type="button"
        className="stage__compare-close"
        aria-label={t('stage.tools.unpinCompare')}
        onClick={() => {
          useCompareStore.getState().clear();
        }}
      >
        <X size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
