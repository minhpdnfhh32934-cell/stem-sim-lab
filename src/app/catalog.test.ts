import { describe, expect, it } from 'vitest';
import { CATALOG, normalizeForSearch, subSims } from './catalog';
import { LOCALES, translate } from './i18n';

describe('topic catalog', () => {
  const all = Object.values(CATALOG).flat();

  it.each(LOCALES)('every chapter and topic has a real "%s" label', (locale) => {
    for (const chapter of all) {
      expect(translate(locale, chapter.titleKey)).not.toBe(chapter.titleKey);
      for (const topic of chapter.topics) {
        expect(translate(locale, topic.titleKey), topic.id).not.toBe(topic.titleKey);
      }
    }
  });

  it('topic ids are unique', () => {
    const ids = all.flatMap((c) => c.topics.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps lesson-only Newton scenes out of the catalog while making them searchable', () => {
    const ids = all.flatMap((chapter) => chapter.topics.map((topic) => topic.id));
    for (const id of ['coastingCart', 'cargoTow', 'dumpBed', 'bagSlide', 'springLauncher'])
      expect(ids, id).not.toContain(id);
    expect(subSims('newtonLaws').map(({ id }) => id)).toEqual([
      'coastingCart',
      'cargoTow',
      'dumpBed',
      'bagSlide',
    ]);
    expect(subSims('newtonThirdLaw').map(({ id }) => id)).toEqual(['springLauncher']);
    expect(subSims('uniformMotion').map(({ id }) => id)).toEqual(['goAndReturn']);
    expect(subSims('uniformAcceleration').map(({ id }) => id)).toEqual(['catchUp']);
    expect(ids).not.toContain('goAndReturn');
    expect(ids).not.toContain('catchUp');
  });
});

describe('normalizeForSearch()', () => {
  it('ignores Vietnamese diacritics and đ', () => {
    expect(normalizeForSearch('Dao động')).toBe('dao dong');
    expect(normalizeForSearch('ĐỘNG HỌC')).toBe('dong hoc');
    expect(normalizeForSearch('  Rơi tự do ')).toBe('roi tu do');
  });
});
