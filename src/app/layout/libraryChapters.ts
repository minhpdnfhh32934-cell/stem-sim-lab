import type { TFunction } from '@/app/i18n';
import type { LibraryChapter } from '@/app/levels';
import { normalizeForSearch, subSims } from '@/app/catalog';

export const chapterTitle = (c: LibraryChapter, t: TFunction) =>
  'key' in c.title ? t(c.title.key) : c.title.text;

/**
 * Chapters whose title or topics match the query (accent- and case-insensitive). A match inside a
 * topic's row of simulations (#454) is listed after it; without a query the rows hold topics only.
 */
export function searchChapters(
  all: LibraryChapter[],
  query: string,
  t: TFunction,
): LibraryChapter[] {
  const q = normalizeForSearch(query);
  if (!q) return all;
  const has = (text: string) => normalizeForSearch(text).includes(q);
  return all
    .map((c) => ({
      ...c,
      topics: c.topics.flatMap((topic) => [
        ...(has(t(topic.titleKey)) || has(chapterTitle(c, t)) ? [topic] : []),
        ...subSims(topic.id)
          .filter((s) => has(t(s.titleKey)) || has(t(s.wordsKey)))
          .map((s) => ({ ...s, lessons: [] })),
      ]),
    }))
    .filter((c) => c.topics.length > 0);
}
