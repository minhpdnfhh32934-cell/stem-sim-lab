import {
  CircleAlert,
  CircleHelp,
  ListChecks,
  PencilRuler,
  Play,
  Quote,
  RefreshCw,
  Settings,
  TriangleAlert,
  X,
} from 'lucide-react';
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { useIsAndroid } from '@/app/android/platform';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useAiStore } from '@/ai/aiStore';
import { notUsedIssues, type Draft } from '@/ai/draft';
import { writtenSign } from '@/ai/numbers';
import { MAX_PROBLEM_CHARS } from '@/ai/pipeline';
import { fromSI, toSI, unitLabel } from '@/core/units';
import { applyAutoDefaults } from '@/physics/autoDefaults';
import { CATALOG } from '@/app/catalog';
import { SUBJECTS } from '@/app/workspaceStore';
import { useModuleStore, closeModule } from '@/modules/moduleStore';
import type { ParamDef, ParamSource, Params, PhysicsScene } from '@/physics/types';
import { Equation } from '@/science-card/Equation';
import { IconButton } from '@/ui/IconButton';
import { NumberField } from '@/ui/NumberField';
import { AiContentBar } from '@/safety/AiContentBar';
import { CrisisCard } from '@/safety/CrisisCard';
import { mayNeedSupport } from '@/safety/moderation';
import { openGate } from '@/safety/safetyStore';
import {
  analyze,
  closeAnalyze,
  confirmDraft,
  isManualTopic,
  openManual,
  useAnalyzeStore,
  type AnalyzeErrorCode,
  type AnalyzePhase,
} from './analyze';
import { cx } from '@/ui/cx';
import { quantityIcon } from './quantityIcon';
import { PipelineStrip } from './PipelineStrip';
import './ai.css';

const isDialogPhase = (p: AnalyzePhase) => p === 'review' || p === 'unsupported' || p === 'error';

/**
 * "Tôi hiểu đề như sau" (MASTER_PROMPT §3.1): nothing is simulated before the user has
 * seen, and can correct, every value and where it came from. Also hosts the manual
 * "Tự dựng cảnh" mode and the unsupported / error states of the AI pipeline.
 */
export function ProblemDialog() {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const { phase, mode, draft, scene, moduleId } = useAnalyzeStore();
  const crisis = useAnalyzeStore((s) => s.error?.code === 'crisis');
  const open = isDialogPhase(phase);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const title =
    phase === 'review'
      ? mode === 'manual'
        ? t('analyze.manualTitle')
        : t('analyze.title')
      : phase === 'unsupported'
        ? t('analyze.unsupportedTitle')
        : crisis
          ? t('analyze.crisisTitle')
          : t('analyze.errorTitle');

  return (
    <dialog
      ref={ref}
      className="dialog dialog--wide"
      aria-labelledby="problem-dialog-title"
      onClose={() => {
        // Esc closes the dialog. When it closes because a new analysis started ("Đọc lại
        // bằng AI", "Thử lại"), the store is already 'running': do not cancel that run.
        if (isDialogPhase(useAnalyzeStore.getState().phase)) closeAnalyze();
      }}
    >
      <header className="dialog__header">
        <h2 id="problem-dialog-title">{title}</h2>
        <IconButton icon={X} label={t('analyze.close')} onClick={closeAnalyze} tooltipSide="left" />
      </header>
      {phase === 'review' && draft && scene && (
        // Keyed by the draft: a new analysis or topic starts from a fresh table.
        <DraftReview key={`${draft.topic}:${draft.problemText}`} draft={draft} scene={scene} />
      )}
      {phase === 'review' && mode === 'manual' && moduleId && <ModuleManual id={moduleId} />}
      {phase === 'unsupported' && <UnsupportedView />}
      {phase === 'error' && <ErrorView />}
    </dialog>
  );
}

/** The support card above the result of a problem that may be a cry for help (it was read as usual). */
function MaybeSupport() {
  const doubtful = useAnalyzeStore((s) => s.mode === 'ai' && mayNeedSupport(s.submitted));
  return doubtful && <CrisisCard doubtful />;
}

/** Topic picker of the manual mode: every available topic, grouped by subject. */
function TopicSelect({ value }: { value: string }) {
  const t = useT();
  // The phone's top bar shows icons only: the manual mode it opens says why there is no AI.
  const android = useIsAndroid();
  return (
    <>
      {android && <p className="muted">{t('topbar.analyzeNotOnPhone')}</p>}
      <label className="problem-review__topic">
        <span>{t('analyze.topic')}</span>
        <select
          value={value}
          onChange={(e) => {
            void openManual(e.target.value);
          }}
        >
          {SUBJECTS.map((subject) => (
            <optgroup key={subject} label={t(`subjects.${subject}`)}>
              {CATALOG[subject].flatMap((chapter) =>
                chapter.topics
                  .filter((topic) => isManualTopic(topic.id))
                  .map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {t(topic.titleKey)}
                    </option>
                  )),
              )}
            </optgroup>
          ))}
        </select>
      </label>
    </>
  );
}

/**
 * Manual mode for a chemistry/biology topic: the module is already open behind the dialog;
 * its own input panel is shown here (the same inputs as in the Inspector).
 */
function ModuleManual({ id }: { id: string }) {
  const t = useT();
  const active = useModuleStore((s) => s.active);
  const Panel = active?.id === id ? active.view.Panel : undefined;
  return (
    <>
      <div className="dialog__body problem-review">
        <p className="muted">{t('analyze.manualModuleIntro')}</p>
        <TopicSelect value={id} />
        <div className="problem-review__module">
          {active?.id !== id ? (
            <p className="muted small" role="status">
              {t('stage.loading')}
            </p>
          ) : Panel ? (
            <Panel />
          ) : (
            <p className="muted small">{t('analyze.manualNoInputs')}</p>
          )}
        </div>
      </div>
      <footer className="dialog__footer">
        <button
          type="button"
          className="btn"
          onClick={() => {
            // Cancel: close the module opened behind this dialog, not just the dialog.
            closeAnalyze();
            closeModule();
          }}
        >
          {t('analyze.close')}
        </button>
        <button type="button" className="btn btn--accent" onClick={closeAnalyze}>
          <Play size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('analyze.confirm')}
        </button>
      </footer>
    </>
  );
}

function SourceBadge({ source }: { source: ParamSource }) {
  const t = useT();
  return (
    <span
      className={`param__source param__source--${source}`}
      data-tip={t(`params.sourceHint.${source}`)}
    >
      {t(`params.source.${source}`)}
    </span>
  );
}

function DraftReview({ draft, scene }: { draft: Draft; scene: PhysicsScene }) {
  const t = useT();
  const L = useLocalized();
  const { mode, model, cached, fallback } = useAnalyzeStore();
  const [params, setParams] = useState<Params>(draft.params);
  const [sources, setSources] = useState<Record<string, ParamSource>>(draft.sources);
  const [kept, setKept] = useState<Set<string>>(new Set());

  const visible = scene.params.filter((d) => !d.when || d.when(params));
  // From the scene, not the frozen draft list: a choice changed here (e.g. "Biết tần số f")
  // can reveal a required value the problem did not give. Manual mode has no problem text.
  const missing = (mode === 'ai' ? scene.required : draft.missing).filter((k) => {
    const def = scene.params.find((d) => d.key === k);
    if (def?.when && !def.when(params)) return false;
    return sources[k] === 'default' && !kept.has(k);
  });
  const validation = scene.validate?.(params) ?? [];
  const questionLabels = useMemo(() => {
    const answers = scene.solve(scene.defaults, 'vi').answers;
    return draft.questions
      .map((id) => answers.find((a) => a.id === id)?.label)
      .filter((x) => x !== undefined);
  }, [scene, draft.questions]);

  const setValue = (key: string, si: number) => {
    const nextSources = { ...sources, [key]: 'user' as const };
    setSources(nextSources);
    setParams(applyAutoDefaults(scene, { ...params, [key]: si }, nextSources));
  };

  const blocking = draft.issues.filter((i) => i.blocking);
  // The sign warning stays until the learner's value has the sign the problem writes (or, when
  // the problem leaves it open, until the learner has set the value by hand).
  const signToCheck = new Set(
    draft.issues
      .filter((i) => {
        if (i.kind !== 'signMismatch' || !i.key) return false;
        if (sources[i.key] !== 'user') return true;
        const w = draft.written[i.key];
        const sign = writtenSign(draft.problemText, w?.value ?? 0, w?.quote ?? '');
        return sign !== 0 && Math.sign(params[i.key] ?? 0) !== sign;
      })
      .map((i) => i.key),
  );
  // "Not used" follows the current choices ("Biết tần số f" hides T), not the frozen draft; so does
  // what the scene refuses (`validation`). "Past the slider" is said of the problem's value, while
  // the scene takes it and the chosen setup uses it.
  const warnings = [
    ...draft.issues.filter(
      (i) =>
        !i.blocking &&
        i.kind !== 'notUsed' &&
        i.kind !== 'invalidScene' &&
        (i.kind !== 'outOfRange' ||
          (validation.length === 0 &&
            sources[i.key ?? ''] === 'problem' &&
            visible.some((d) => d.key === i.key))) &&
        (i.kind !== 'signMismatch' || signToCheck.has(i.key)),
    ),
    ...notUsedIssues(scene, params, sources, draft.fromWords),
  ];

  return (
    <>
      <div className="dialog__body problem-review">
        <MaybeSupport />
        <p className="muted">{mode === 'manual' ? t('analyze.manualIntro') : t('analyze.intro')}</p>

        {mode === 'manual' ? (
          <TopicSelect value={scene.id} />
        ) : (
          <>
            <p className="problem-review__topic">
              <span>{t('analyze.topic')}</span>
              <strong>{L(scene.title)}</strong>
              {model && (
                <span className="muted small">
                  {t(fallback ? 'analyze.modelFallback' : 'analyze.model', { model })}
                </span>
              )}
            </p>
            {cached && (
              <p className="problem-review__cached small">
                <span>{t('analyze.cached')}</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    void analyze(draft.problemText, { fresh: true });
                  }}
                >
                  <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
                  {t('analyze.readAgain')}
                </button>
              </p>
            )}
            {!cached && <AiContentBar {...(model ? { model } : {})} fallback={fallback} />}
            <blockquote className="problem-review__text" aria-label={t('analyze.problem')}>
              {draft.problemText}
            </blockquote>
            <PipelineStrip
              cached={cached}
              needsFix={missing.length + validation.length > 0 || signToCheck.size > 0}
            />
          </>
        )}

        <ul className="qty-cards" aria-label={t('analyze.quantities')}>
          {visible.map((def) => (
            <ReviewRow
              key={def.key}
              def={def}
              valueSI={params[def.key] ?? 0}
              source={sources[def.key] ?? 'default'}
              written={draft.written[def.key]}
              missing={missing.includes(def.key)}
              checkSign={signToCheck.has(def.key)}
              onChange={(v) => {
                setValue(def.key, v);
              }}
              onKeep={() => {
                setKept(new Set([...kept, def.key]));
              }}
            />
          ))}
        </ul>

        {mode === 'ai' && (
          <section className="problem-review__section">
            <h3>
              <ListChecks size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('analyze.questions')}
            </h3>
            {questionLabels.length ? (
              <ul className="chip-list">
                {questionLabels.map((l) => (
                  <li key={l.vi} className="chip">
                    {L(l)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">{t('analyze.noQuestions')}</p>
            )}
          </section>
        )}

        <TextList title={t('analyze.assumptions')} items={draft.assumptions} icon={ListChecks} />
        <TextList
          title={t('analyze.clarifications')}
          items={draft.clarifications}
          icon={CircleHelp}
          tone="info"
        />
        {draft.unsupported.length > 0 && (
          <section className="problem-review__section problem-review__section--warn" role="note">
            <h3>
              <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('analyze.unsupported')}
            </h3>
            <p className="small">{t('analyze.unsupportedNote')}</p>
            <ul>
              {draft.unsupported.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </section>
        )}
        {(blocking.length > 0 || warnings.length > 0) && (
          <section className="problem-review__section problem-review__section--warn">
            <h3>
              <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('analyze.issues')}
            </h3>
            <ul>
              {[...blocking, ...warnings].map((i, n) => (
                <li key={n}>{L(i.message)}</li>
              ))}
            </ul>
          </section>
        )}
        {validation.length > 0 && (
          <section className="problem-review__section problem-review__section--warn" role="alert">
            <h3>
              <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
              {t('analyze.validation')}
            </h3>
            <ul>
              {validation.map((m) => (
                <li key={m.vi}>{L(m)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <footer className="dialog__footer">
        {missing.length > 0 && (
          <span className="dialog__footer-note" role="status">
            {t('analyze.missingBlock', { count: missing.length })}
          </span>
        )}
        <button type="button" className="btn" onClick={closeAnalyze}>
          {t('analyze.cancel')}
        </button>
        <button
          type="button"
          className="btn btn--accent"
          disabled={missing.length > 0}
          onClick={() => {
            void confirmDraft(draft, params, sources);
          }}
        >
          <Play size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('analyze.confirm')}
        </button>
      </footer>
    </>
  );
}

function WrittenNote({ written }: { written: { value: number; unit: string; quote: string } }) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const unit = written.unit === '1' ? '' : ` ${unitLabel(written.unit, locale)}`;
  return (
    <p className="problem-table__quote">
      <Quote size={12} strokeWidth={1.75} aria-hidden="true" />
      {t('analyze.inProblem', {
        value: `${new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US').format(written.value)}${unit}`,
      })}
      {written.quote && <> · {t('analyze.quote', { quote: written.quote })}</>}
    </p>
  );
}

function ReviewRow({
  def,
  valueSI,
  source,
  written,
  missing,
  checkSign,
  onChange,
  onKeep,
}: {
  def: ParamDef;
  valueSI: number;
  source: ParamSource;
  written: { value: number; unit: string; quote: string } | undefined;
  missing: boolean;
  checkSign: boolean;
  onChange: (si: number) => void;
  onKeep: () => void;
}) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const unit = def.unit ?? '1';
  const nameId = `qty-${def.key}`;
  return (
    <li
      className={cx('qty-card', missing && 'is-missing', checkSign && 'is-check')}
      data-source={missing ? 'missing' : source}
      aria-labelledby={nameId}
    >
      <div className="qty-card__head">
        <span className="qty-card__icon" aria-hidden="true">
          {createElement(quantityIcon(def), { size: 16, strokeWidth: 1.75 })}
        </span>
        <span className="problem-table__name qty-card__name" id={nameId}>
          {L(def.label)} {def.symbol && <Equation tex={L(def.symbol)} display={false} />}
        </span>
      </div>
      <div className="qty-card__value">
        {def.kind === 'number' && (
          <>
            <NumberField
              label={L(def.label)}
              value={fromSI(valueSI, unit)}
              // No `step`: the arrow keys would pull a number past the slider back into its range.
              min={def.min}
              max={def.max}
              onChange={(v) => {
                // Real problems go past the sliders ("cách nhau 120 km", a 10 g bullet): only the 0
                // on the way to "0,5", where the slider starts above it, becomes the smallest.
                const { min = 0 } = def;
                onChange(toSI(min > 0 && v <= 0 ? min : v, unit));
              }}
            />
            <span className="param__unit">{unit === '1' ? '' : unitLabel(unit, locale)}</span>
          </>
        )}
        {def.kind === 'choice' && (
          <div className="segmented" role="radiogroup" aria-label={L(def.label)}>
            {def.choices?.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={valueSI === c.value}
                className="segmented__item"
                onClick={() => {
                  onChange(c.value);
                }}
              >
                {L(c.label)}
              </button>
            ))}
          </div>
        )}
        {def.kind === 'toggle' && (
          <input
            type="checkbox"
            aria-label={L(def.label)}
            checked={valueSI > 0.5}
            onChange={(e) => {
              onChange(e.target.checked ? 1 : 0);
            }}
          />
        )}
        <span className="qty-card__badge">
          {missing ? (
            <span className="param__source param__source--missing">{t('analyze.missing')}</span>
          ) : source === 'default' ? (
            <span
              className="param__source param__source--default"
              data-tip={t('params.sourceHint.default')}
            >
              {t('analyze.defaultValue')}
            </span>
          ) : (
            <SourceBadge source={source} />
          )}
        </span>
        {written && <WrittenNote written={written} />}
        {checkSign && (
          <p className="problem-table__missing">
            <CircleHelp size={12} strokeWidth={1.75} aria-hidden="true" />
            {t('analyze.signHint')}
          </p>
        )}
        {missing && (
          <p className="problem-table__missing">
            <CircleHelp size={12} strokeWidth={1.75} aria-hidden="true" />
            {t('analyze.missingHint')}{' '}
            <button type="button" className="link-button" onClick={onKeep}>
              {t('analyze.keepDefault')}
            </button>
          </p>
        )}
      </div>
    </li>
  );
}

function TextList({
  title,
  items,
  icon: Icon,
  tone,
}: {
  title: string;
  items: string[];
  icon: typeof ListChecks;
  tone?: 'info';
}) {
  if (!items.length) return null;
  return (
    <section
      className={`problem-review__section${tone ? ` problem-review__section--${tone}` : ''}`}
    >
      <h3>
        <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
        {title}
      </h3>
      <ul>
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </section>
  );
}

function UnsupportedView() {
  const t = useT();
  const unsupported = useAnalyzeStore((s) => s.unsupported);
  return (
    <>
      <div className="dialog__body problem-review">
        <MaybeSupport />
        <p>{t('analyze.unsupportedBody')}</p>
        {unsupported?.reason && (
          <p className="muted">{t('analyze.reason', { reason: unsupported.reason })}</p>
        )}
        {unsupported && unsupported.parts.length > 0 && (
          <ul>
            {unsupported.parts.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
      <footer className="dialog__footer">
        <button type="button" className="btn" onClick={closeAnalyze}>
          {t('analyze.close')}
        </button>
        <button
          type="button"
          className="btn btn--accent"
          onClick={() => {
            void openManual();
          }}
        >
          <PencilRuler size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('analyze.manual')}
        </button>
      </footer>
    </>
  );
}

const HINTED = [
  'timeout',
  'network',
  'missingKey',
  'invalidJson',
  'quota',
  'badKey',
  'badModel',
  'dailyLimit',
  'notAllowed',
  'personalData',
  'unsafe',
  'outputUnsafe',
  'local',
] as const satisfies readonly AnalyzeErrorCode[];
/** Retrying the same text would give the same answer: the student has to change something. */
const NO_RETRY: readonly AnalyzeErrorCode[] = [
  'empty',
  'tooLong',
  'notAllowed',
  'personalData',
  'unsafe',
  'crisis',
];
type HintedCode = (typeof HINTED)[number];
const isHinted = (c: AnalyzeErrorCode): c is HintedCode =>
  (HINTED as readonly AnalyzeErrorCode[]).includes(c);

function ErrorView() {
  const t = useT();
  const error = useAnalyzeStore((s) => s.error);
  const problemText = useWorkspaceStore((s) => s.problemText);
  const setSettingsOpen = useWorkspaceStore((s) => s.setSettingsOpen);
  const openSettingsAt = useWorkspaceStore((s) => s.openSettingsAt);
  const provider = useAiStore((s) => s.provider);
  if (!error) return null;
  const code = error.code;
  if (code === 'crisis') {
    return (
      <>
        <div className="dialog__body problem-review">
          <p className="muted">{t('analyze.error.crisis')}</p>
          <CrisisCard />
        </div>
        <footer className="dialog__footer">
          <button type="button" className="btn btn--accent" onClick={closeAnalyze}>
            {t('analyze.close')}
          </button>
        </footer>
      </>
    );
  }
  const detail =
    code === 'personalData'
      ? error.detail
          .split(',')
          .filter((k): k is 'phone' | 'email' | 'idNumber' | 'nameOrAddress' =>
            ['phone', 'email', 'idNumber', 'nameOrAddress'].includes(k),
          )
          .map((k) => t(`analyze.personal.${k}`))
          .join(', ')
      : error.detail;
  // Key problems are explained per provider (Gemini: AI Studio; Claude: the supervisor).
  const keyCode = code === 'missingKey' || code === 'badKey' ? code : null;
  const hintKey =
    provider === 'claude' && keyCode
      ? (`analyze.hintClaude.${keyCode}` as const)
      : provider === 'groq' && keyCode
        ? (`analyze.hintGroq.${keyCode}` as const)
        : isHinted(code)
          ? (`analyze.hint.${code}` as const)
          : ('analyze.hint.other' as const);
  const settingsFix =
    code === 'network' ||
    code === 'missingKey' ||
    code === 'badKey' ||
    code === 'badModel' ||
    code === 'quota' ||
    code === 'dailyLimit' ||
    code === 'timeout' ||
    code === 'unavailable' ||
    code === 'http';
  return (
    <>
      <div className="dialog__body problem-review">
        <MaybeSupport />
        <p className="problem-review__error" role="alert">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          {t(`analyze.error.${code}`, { detail, max: MAX_PROBLEM_CHARS })}
        </p>
        <p className="muted">{t(hintKey)}</p>
      </div>
      <footer className="dialog__footer">
        {code === 'notAllowed' && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              closeAnalyze();
              openGate();
            }}
          >
            <Settings size={15} strokeWidth={1.75} aria-hidden="true" />
            {t('safety.settings.title')}
          </button>
        )}
        {code === 'local' && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              closeAnalyze();
              // The runtime on this computer is fixed there; nothing goes online instead.
              openSettingsAt('runtimes');
            }}
          >
            <Settings size={15} strokeWidth={1.75} aria-hidden="true" />
            {t('analyze.openRuntimes')}
          </button>
        )}
        {settingsFix && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              closeAnalyze();
              setSettingsOpen(true);
            }}
          >
            <Settings size={15} strokeWidth={1.75} aria-hidden="true" />
            {t('analyze.openSettings')}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => {
            void openManual();
          }}
        >
          <PencilRuler size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('analyze.manual')}
        </button>
        {!NO_RETRY.includes(code) && (
          <button
            type="button"
            className="btn btn--accent"
            onClick={() => {
              void analyze(problemText);
            }}
          >
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            {t('analyze.retry')}
          </button>
        )}
      </footer>
    </>
  );
}
