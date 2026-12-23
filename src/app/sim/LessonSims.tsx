import { Award } from 'lucide-react';
import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useT, type MessageKey } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { openLessonSim } from '@/app/topics';
import { topicStatus } from '@/learn/progress';
import { useProgressStore } from '@/learn/progressStore';
import { hasScene, lessonSims } from '@/physics/registry';
import { Tabs } from '@/ui/Tabs';
import { useSimStore } from './simStore';

/**
 * The simulations of the open lesson (#454), one button each, in a row over the stage, and the
 * question the open one answers. Nothing for a lesson with only its own simulation.
 */
export function LessonSims() {
  const t = useT();
  const localize = useLocalized();
  const { lesson, requested } = useSimStore(
    useShallow((s) => ({ lesson: s.lesson, requested: s.requested })),
  );
  const progress = useProgressStore(
    useShallow((s) => ({
      visited: s.visited,
      challenges: s.challenges,
      predictions: s.predictions,
    })),
  );
  // On a narrow window the row scrolls: one opened from a search must not stay out of sight.
  useEffect(() => {
    const tab = document.querySelector('.lesson-sims [aria-selected="true"]');
    // jsdom has no scrollIntoView.
    if (tab && 'scrollIntoView' in tab) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [requested]);

  if (!lesson || !requested) return null;
  const sims = lessonSims(lesson).filter((s) => hasScene(s.id));
  if (sims.length < 2) return null;
  const question = sims.find((s) => s.id === requested)?.question;
  return (
    <div className="lesson-sims">
      <Tabs
        label={t('lessonSims.label')}
        value={requested}
        onChange={(id) => {
          // Pressing the open one again must not restart its run, unless it stopped on an error.
          const { scene, error } = useSimStore.getState();
          if (scene?.id !== id || error !== null) void openLessonSim(lesson, id);
        }}
        items={sims.map(({ id, name, question }) => {
          const done = topicStatus(id, progress).state === 'complete';
          const descriptions = [localize(question), done ? t('lessonSims.done') : ''].filter(
            Boolean,
          );
          return {
            id,
            label: name ? localize(name) : t(`lessonSims.${id}` as MessageKey),
            ...(done ? { icon: Award } : {}),
            description: descriptions.join(' · '),
          };
        })}
      />
      {question && <p className="lesson-sims__question">{localize(question)}</p>}
    </div>
  );
}
