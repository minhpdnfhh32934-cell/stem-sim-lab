import {
  CheckCircle2,
  CircleHelp,
  Copy,
  Download,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { saveFile, slugify } from '@/app/project/fileio';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { Source } from '@/core/data/dataset';
import { dismissToast, toast } from '@/ui/toast';
import { buildReport, reportBlocks, type ReportBlock, type ReportInput } from '../report';
import { ReviewNote } from '../ReviewNote';
import { computedLabel, learnerText, MAX_NOTE, predictionLabel, withLearnerText } from '../session';
import { useStudioStore } from '../studioStore';
import { TeacherNote } from '../TeacherNote';
import { copyText } from './clipboard';
import type { StepProps, SubjectPlugin } from './types';

type WithPlugin = StepProps & { plugin: SubjectPlugin };

function NoteField({
  role,
  label,
  placeholder,
  session,
  update,
}: StepProps & { role: 'explanation' | 'conclusion'; label: string; placeholder: string }) {
  const id = useId();
  const t = useT();
  const text = learnerText(session, role);
  return (
    <div className="studio-field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        rows={4}
        maxLength={MAX_NOTE}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const value = e.target.value;
          update((s) => withLearnerText(s, role, value, Date.now()));
        }}
      />
      <p className="muted small">{t('studio.notes.private')}</p>
    </div>
  );
}

/** Explain: the learner's own words, with the scenario's questions and step-by-step hints. */
export function ExplainStep(props: StepProps) {
  const t = useT();
  const L = useLocalized();
  const { scenario, session } = props;
  const [shown, setShown] = useState(0);
  const min = scenario.completion.explanationMinChars;
  const count = learnerText(session, 'explanation').trim().length;
  const guided = scenario.binding.kind === 'guided';
  return (
    <div className="studio-stack">
      {scenario.questions.length + scenario.hints.length > 0 && <TeacherNote scenario={scenario} />}
      {scenario.questions.length > 0 && (
        <ul className="studio-questions">
          {scenario.questions.map((q) => (
            <li key={q.vi}>
              <CircleHelp size={16} aria-hidden="true" />
              <span>{L(q)}</span>
            </li>
          ))}
        </ul>
      )}
      <NoteField
        {...props}
        role="explanation"
        label={t('studio.explain.label')}
        placeholder={t(guided ? 'studio.guided.explainPlaceholder' : 'studio.explain.placeholder')}
      />
      {min > 0 && <p className="muted small">{t('studio.explain.count', { n: count, min })}</p>}
      {scenario.hints.slice(0, shown).map((h, i) => (
        <p key={h.vi} className="studio-hint">
          <Lightbulb size={16} aria-hidden="true" />
          <span>
            <strong>{t('studio.explain.hintN', { n: i + 1 })}</strong> {L(h)}
          </span>
        </p>
      ))}
      {shown < scenario.hints.length && (
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            setShown((n) => n + 1);
          }}
        >
          <Lightbulb size={16} aria-hidden="true" />
          {t('studio.explain.showHint', { n: shown + 1 })}
        </button>
      )}
    </div>
  );
}

/** Conclude: the prediction next to what the engine computed, then the learner's conclusion. */
export function ConcludeStep({ plugin, ...props }: WithPlugin) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const L = useLocalized();
  const { scenario, session } = props;
  const v = session.verdict;
  const computed = v ? computedLabel(v, locale) : null;
  // A descriptive lesson compares the prediction with the lesson's answer, not a simulation.
  const guided = scenario.binding.kind === 'guided';
  const k = guided ? 'studio.guided.conclude' : 'studio.conclude';
  const result =
    !v || v.match === null ? t(`${k}.none`) : v.match ? t(`${k}.match`) : t(`${k}.miss`);
  const wrote = learnerText(session, 'conclusion').trim().length > 0;
  const Facts = plugin.Facts;
  return (
    <div className="studio-stack">
      <div className="studio-verdict" data-match={v?.match ?? 'none'}>
        <p>
          {t('studio.conclude.predicted', {
            label: session.prediction ? predictionLabel(session.prediction, locale) : '—',
          })}
        </p>
        {computed && <p>{t(`${k}.computed`, { label: computed })}</p>}
        <p className="studio-verdict__result">
          <Sparkles size={16} aria-hidden="true" />
          {result}
        </p>
      </div>
      {Facts && <Facts {...props} />}
      <NoteField
        {...props}
        role="conclusion"
        label={t('studio.conclude.label')}
        placeholder={t(`${k}.placeholder`)}
      />
      {wrote && (
        <aside className="studio-expected">
          <h4>{t('studio.conclude.expected')}</h4>
          <p>{L(scenario.expectedConclusion)}</p>
          <TeacherNote scenario={scenario} />
          <ReviewNote status={scenario.review_status} guided={guided} />
        </aside>
      )}
    </div>
  );
}

/** One block of the report on screen (the saved file writes the same blocks as Markdown). */
function ReportPart({ block: b }: { block: ReportBlock }) {
  switch (b.kind) {
    case 'h1':
      return <h4>{b.text}</h4>;
    case 'h2':
      return <h5>{b.text}</h5>;
    case 'p':
      return <p>{b.text}</p>;
    case 'note':
      return <p className="studio-report__note">{b.text}</p>;
    case 'quote':
      return <blockquote>{b.text}</blockquote>;
    case 'list':
      return (
        <ul>
          {b.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <table className="studio-table">
          <thead>
            <tr>
              {b.head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, k) => (
                  <td key={k}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
}

/** Save/Report: a report built only from this session's evidence (view, save, copy). */
export function ReportStep({ plugin, ...props }: WithPlugin) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const restart = useStudioStore((s) => s.restart);
  const { scenario, session } = props;
  const [sources, setSources] = useState<Source[]>([]);
  const load = plugin.modelSources;

  useEffect(() => {
    let alive = true;
    if (load) {
      load(scenario, session)
        .then((s) => {
          if (alive) setSources(s);
        })
        .catch(() => {
          if (alive) setSources([]);
        });
    }
    return () => {
      alive = false;
    };
    // The sources depend on the inputs only; the session object changes on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, scenario, session.inputs]);

  const input = useMemo<ReportInput>(
    () => ({
      scenario,
      session,
      locale,
      modelSources: sources,
      generatedAt: session.completedAt ?? session.updatedAt,
    }),
    [scenario, session, locale, sources],
  );
  const blocks = useMemo(() => reportBlocks(input), [input]);

  const onSave = async () => {
    try {
      const saved = await saveFile({
        name: `${slugify(L(scenario.title))}.md`,
        filterName: 'Markdown',
        extensions: ['md'],
        contents: buildReport(input),
      });
      if (saved) toast(t('project.saved', { name: saved }), 'success');
    } catch (e) {
      console.error(e);
      toast(t('project.saveFailed'), 'error');
    }
  };

  // One click must not lose the learner's own words: "Hoàn tác" brings the finished lesson back
  // until the new one is begun (as clearing a chat does).
  const onRestart = () => {
    restart(scenario);
    if (session.evidence.length === 0) return;
    const fresh = useStudioStore.getState().sessions[scenario.id];
    const UNDO_MS = 8000;
    const id = toast(t('studio.report.restarted'), 'info', UNDO_MS, {
      label: t('studio.report.undoRestart'),
      run: () => {
        useStudioStore.setState((s) =>
          s.sessions[scenario.id] === fresh
            ? { sessions: { ...s.sessions, [scenario.id]: session } }
            : s,
        );
      },
    });
    const stop = useStudioStore.subscribe((s) => {
      if (s.sessions[scenario.id] !== fresh) {
        dismissToast(id);
        stop();
      }
    });
    window.setTimeout(stop, UNDO_MS);
  };

  const onCopy = async () => {
    const ok = await copyText(buildReport(input, 'text'));
    toast(t(ok ? 'studio.report.copied' : 'studio.report.copyFailed'), ok ? 'success' : 'error');
  };

  return (
    <div className="studio-stack">
      {session.completedAt !== null && (
        <p className="studio-done">
          <CheckCircle2 size={18} aria-hidden="true" />
          {t('studio.report.done')}
        </p>
      )}

      <section className="studio-report" tabIndex={0} aria-label={t('studio.report.preview')}>
        {blocks.map((block, i) => (
          <ReportPart key={i} block={block} />
        ))}
      </section>
      <div className="studio-actions">
        <button
          type="button"
          className="btn btn--accent"
          onClick={() => {
            void onSave();
          }}
        >
          <Download size={16} aria-hidden="true" />
          {t('studio.report.save')}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            void onCopy();
          }}
        >
          <Copy size={16} aria-hidden="true" />
          {t('studio.report.copy')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onRestart}>
          <RotateCcw size={16} aria-hidden="true" />
          {t('studio.report.restart')}
        </button>
      </div>
    </div>
  );
}
