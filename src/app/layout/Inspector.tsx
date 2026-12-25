import { memo } from 'react';
import { BadgeInfo, MousePointerClick, SlidersHorizontal } from 'lucide-react';
import { useT } from '@/app/i18n';
import { CONFIDENCE_LEVELS } from '@/science-card/types';
import { ConfidenceBadge, ReviewBadge } from '@/ui/Badges';
import { Boundary } from '@/ui/Boundary';
import { EmptyState } from '@/ui/EmptyState';
import { Section } from '@/ui/Section';
import { useScrollCue } from '@/ui/useScrollCue';
import { ObjectPanel } from '@/app/sim/ObjectPanel';
import { ParamsPanel } from '@/app/sim/ParamsPanel';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useLocalized } from '@/app/i18n/localized';
import { useModuleStore } from '@/modules/moduleStore';
import { ScienceCard } from '@/science-card/ScienceCard';
import { ModeSwitch } from '@/app/learner/ModeSwitch';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useActiveTopic } from '@/app/topics';
import { TopicLessons } from '@/studio/TopicLessons';

/** Right-hand panel: selected object, parameters, and the Science Card. */
export const Inspector = memo(function Inspector() {
  const t = useT();
  const cue = useScrollCue();
  return (
    <aside
      className="panel inspector"
      aria-label={t('inspector.regionLabel')}
      data-tour="inspector"
    >
      <header className="panel__header">
        <h2 className="panel__title">{t('inspector.title')}</h2>
        <ModeSwitch compact />
      </header>

      <div ref={cue} className="panel__scroll scroll-cue">
        <InspectorBody />
      </div>
    </aside>
  );
});

/** The inspector's sections: lessons, object, parameters, Science Card. */
function InspectorBody() {
  const t = useT();
  const card = useWorkspaceStore((s) => s.scienceCard);
  const hasScene = useSimStore((s) => s.scene !== null);
  const mod = useModuleStore((s) => s.active);
  const L = useLocalized();
  const ModulePanel = mod?.view.Panel;
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  const topicId = useActiveTopic();
  // One lesson may hold several simulations: an error in one is not the next one's.
  const openId = useSimStore((s) => s.scene?.id) ?? topicId;

  return (
    <>
      <TopicLessons topicId={topicId} />
      {mod ? (
        <Section title={L(mod.view.title)} keepCase>
          {ModulePanel ? (
            <Boundary of={mod.id}>
              <ModulePanel />
            </Boundary>
          ) : (
            <EmptyState icon={SlidersHorizontal} compact>
              {t('inspector.noParams')}
            </EmptyState>
          )}
        </Section>
      ) : (
        <>
          {advanced && (
            <Section title={t('inspector.objectSection')}>
              {hasScene ? (
                <Boundary of={openId}>
                  <ObjectPanel />
                </Boundary>
              ) : (
                <EmptyState icon={MousePointerClick} compact>
                  {t('inspector.noSelection')}
                </EmptyState>
              )}
            </Section>
          )}

          <Section title={t('inspector.paramsSection')}>
            {hasScene ? (
              <Boundary of={openId}>
                <ParamsPanel />
              </Boundary>
            ) : (
              <EmptyState icon={SlidersHorizontal} compact>
                {t('inspector.noParams')}
              </EmptyState>
            )}
          </Section>
        </>
      )}

      <Section
        title={t('inspector.scienceCard')}
        trailing={<BadgeInfo size={15} strokeWidth={1.75} className="muted" aria-hidden="true" />}
      >
        {card ? (
          <Boundary of={openId}>
            <ScienceCard card={card} collapsible={!advanced} />
          </Boundary>
        ) : (
          <>
            <p className="science-intro">{t('inspector.scienceCardIntro')}</p>
            <ul className="confidence-legend">
              {CONFIDENCE_LEVELS.map((level) => (
                <li key={level}>
                  <ConfidenceBadge level={level} />
                  <span>{t(`confidence.${level}Desc`)}</span>
                </li>
              ))}
              <li>
                <ReviewBadge status="pending" />
              </li>
            </ul>
          </>
        )}
      </Section>
    </>
  );
}
