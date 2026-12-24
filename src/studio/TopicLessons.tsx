import { Atom, ChevronRight } from 'lucide-react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useReactionStore } from '@/chemistry/reaction/store';
import { Section } from '@/ui/Section';
import { openLesson, useLessonsForTopic } from './lessons';

/** Inspector card of an open lab topic: its Science Studio lessons, if it has any. */
export function TopicLessons({ topicId }: { topicId: string | null }) {
  const t = useT();
  const L = useLocalized();
  // The reaction library holds many reactions: only the open one's lessons belong beside it.
  const reaction = useReactionStore((s) => s.id);
  const lessons = useLessonsForTopic(topicId).filter(
    ({ binding }) =>
      topicId !== 'reactionLibrary' ||
      binding.kind !== 'chemistry' ||
      binding.reaction === reaction,
  );
  if (lessons.length === 0) return null;
  return (
    <Section title={t('studio.lessons.title')}>
      <div className="topic-lessons">
        <p className="muted small">{t('studio.lessons.intro')}</p>
        {lessons.map((s) => (
          <button
            key={s.id}
            type="button"
            className="btn topic-lessons__open"
            onClick={() => {
              openLesson(s);
            }}
          >
            <Atom size={15} strokeWidth={1.75} aria-hidden="true" />
            <span className="topic-lessons__title">
              {t('studio.lessons.open', { title: L(s.title) })}
              {s.author === 'teacher' && (
                <span className="muted small">{t('studio.lessons.teacher')}</span>
              )}
            </span>
            <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ))}
      </div>
    </Section>
  );
}
