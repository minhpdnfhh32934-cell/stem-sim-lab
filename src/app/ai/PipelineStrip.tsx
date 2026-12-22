import { Check, Clock, History, TriangleAlert, UserCheck, type LucideIcon } from 'lucide-react';
import { useT } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { pipelineSteps, type PipelineStatus } from './pipelineSteps';

const STATUS_ICON: Record<PipelineStatus, LucideIcon> = {
  done: Check,
  cached: History,
  fix: TriangleAlert,
  review: UserCheck,
  pending: Clock,
};

/** "Cách SimLab xử lý đề này": every station of the analysis, who did it and its state. */
export function PipelineStrip({ cached, needsFix }: { cached: boolean; needsFix: boolean }) {
  const t = useT();
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  const steps = pipelineSteps({ cached, needsFix });
  return (
    <details className="pipeline" open={advanced}>
      <summary>{t('analyze.pipeline.title', { n: steps.length })}</summary>
      <ol className="pipeline__steps">
        {steps.map((s) => {
          const Icon = STATUS_ICON[s.status];
          return (
            <li key={s.id} className={`pipeline__step pipeline__step--${s.status}`}>
              <span className="pipeline__name">{t(`analyze.pipeline.step.${s.id}`)}</span>
              <span className={`pipeline__actor pipeline__actor--${s.actor}`}>
                {t(`analyze.pipeline.actor.${s.actor}`)}
              </span>
              <span className="pipeline__status">
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
                {t(`analyze.pipeline.status.${s.status}`)}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="pipeline__note small muted">{t('analyze.pipeline.note')}</p>
    </details>
  );
}
