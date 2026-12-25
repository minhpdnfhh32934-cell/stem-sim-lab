import { describe, expect, it } from 'vitest';
import { CATALOG, normalizeForSearch, subSims } from './catalog';
import { lessonSims } from '@/physics/registry';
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
    expect(ids).not.toContain('rampWinch');
    expect(subSims('workPower').map(({ id }) => id)).toEqual(['rampWinch']);
    // springLauncher also stands in this row, but its home is Newton's third law: listed once.
    expect(lessonSims('collisions').map(({ id }) => id)).toContain('springLauncher');
    expect(subSims('collisions').map(({ id }) => id)).toEqual(['airTrack']);
    expect(ids).not.toContain('airTrack');
  });
});

describe('normalizeForSearch()', () => {
  it('ignores Vietnamese diacritics and đ', () => {
    expect(normalizeForSearch('Dao động')).toBe('dao dong');
    expect(normalizeForSearch('ĐỘNG HỌC')).toBe('dong hoc');
    expect(normalizeForSearch('  Rơi tự do ')).toBe('roi tu do');
  });

  it('finds a lesson by the older Vietnamese names of DNA and RNA', () => {
    const title = normalizeForSearch('DNA → mRNA → Protein');
    for (const q of ['ADN', 'adn', 'mARN', 'ARN → Protein', 'DNA', 'ADN → mARN → Protein'])
      expect(title, q).toContain(normalizeForSearch(q));
    expect(normalizeForSearch('Arnold')).toBe('arnold');
  });
});
