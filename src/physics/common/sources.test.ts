import { describe, expect, it } from 'vitest';
import raw from '@data/curriculum_kntt.json';
import { citationIn } from '@/core/data/dataset';
import { lessonSims, loadScene, sceneIds } from '../registry';
import { SRC, VL10_LESSONS, VL11_LESSONS, VL12_LESSONS, sgk10, sgkVl11, sgkVl12 } from './sources';

interface Lesson {
  number: number;
  title: string;
  page: number;
}
const book = raw.books.find((b) => b.id === 'VL10');
const toc: Lesson[] = (book?.chapters ?? []).flatMap((c) => c.lessons as Lesson[]);
const placements = raw.items.filter((i) => i.book === 'VL10');

describe('Vật lí 10 KNTT lessons cited by the Science Cards (user rule 15/11/2026)', () => {
  it('titles and pages follow the table of contents', () => {
    for (const [key, [title, from, to]] of Object.entries(VL10_LESSONS)) {
      const n = Number(key);
      const lesson = toc.find((l) => l.number === n);
      expect(lesson, `Bài ${key}`).toBeDefined();
      expect(title, `Bài ${key}`).toBe(lesson?.title);
      expect(from, `Bài ${key}`).toBe(lesson?.page);
      const next = toc.find((l) => l.number === n + 1);
      // The last lesson of the book has no next one: its last page was read in the e-book.
      if (next) expect(to, `Bài ${key}`).toBe(next.page - 1);
      else expect(to, `Bài ${key}`).toBeGreaterThanOrEqual(from);
    }
  });

  it('every VL10 placement cites each of its lessons, with pages', async () => {
    const cited = new Set<number>();
    const sourcesOf = async (id: string) => {
      const scene = await loadScene(id);
      const p = scene.usesGravity ? { ...scene.defaults, g: 9.81 } : scene.defaults;
      return scene.scienceCard(p).sources.map((s) => s.id);
    };
    for (const item of placements) {
      const ids = await sourcesOf(item.topic);
      // The topic's own card cites its first lesson; the others may be taught by another simulation
      // of the same lesson (#454: "Đo gia tốc rơi tự do" → Bài 11), whose card then cites them.
      const row = (await Promise.all(lessonSims(item.topic).map((s) => sourcesOf(s.id)))).flat();
      for (const [i, n] of item.lessons.entries()) {
        const where = i === 0 ? ids : [...ids, ...row];
        expect(where, `${item.topic} → Bài ${String(n)}`).toContain(sgk10(n).id);
        cited.add(n);
      }
    }
    // No lesson in the table without a lesson placed on it.
    expect([...cited].sort((a, b) => a - b)).toEqual(
      Object.keys(VL10_LESSONS)
        .map(Number)
        .sort((a, b) => a - b),
    );
  });

  it('a citation names the book, the lesson and its pages', () => {
    expect(sgk10(34).citation).toBe(
      'Sách giáo khoa Vật lí 10, bộ Kết nối tri thức với cuộc sống, NXB Giáo dục Việt Nam — Bài 34 “Khối lượng riêng. Áp suất chất lỏng”, tr. 131–135',
    );
    expect(() => sgk10(6)).toThrow();
  });

  it('the Sources page (Object.values(SRC)) still lists the Vật lí 10 book', () => {
    expect(Object.values(SRC).map((s) => s.id)).toContain('sgk-vl10-kntt');
  });
});

describe('Vật lí 11 KNTT lessons cited by the Science Cards (user rule 15/11/2026)', () => {
  const vl11 = raw.books.find((b) => b.id === 'VL11');
  const toc11: (Lesson & { kind: string })[] = (vl11?.chapters ?? []).flatMap(
    (c) => c.lessons as (Lesson & { kind: string })[],
  );

  it('every theory lesson is in the table, with the title and pages of the table of contents', () => {
    const theory = toc11.filter((l) => l.kind === 'theory').map((l) => l.number);
    expect(Object.keys(VL11_LESSONS).map(Number)).toEqual(theory);
    for (const [key, [title, from, to]] of Object.entries(VL11_LESSONS)) {
      const n = Number(key);
      const lesson = toc11.find((l) => l.number === n);
      expect(title, `Bài ${key}`).toBe(lesson?.title);
      expect(from, `Bài ${key}`).toBe(lesson?.page);
      expect(to, `Bài ${key}`).toBe((toc11.find((l) => l.number === n + 1)?.page ?? 0) - 1);
    }
  });

  it('every VL11 placement cites each of its lessons, with pages', async () => {
    // Module lessons (emWave) publish their card from the view; emwave.test.ts checks it.
    const scenes = new Set(sceneIds());
    for (const item of raw.items.filter((i) => i.book === 'VL11' && scenes.has(i.topic))) {
      const scene = await loadScene(item.topic);
      const p = scene.usesGravity ? { ...scene.defaults, g: 9.81 } : scene.defaults;
      const ids = scene.scienceCard(p).sources.map((s) => s.id);
      for (const n of item.lessons)
        expect(ids, `${item.topic} → Bài ${String(n)}`).toContain(sgkVl11(n).id);
    }
  });

  it('a citation names the book, the lesson and its pages', () => {
    expect(sgkVl11(11).citation).toBe(
      'Sách giáo khoa Vật lí 11, bộ Kết nối tri thức với cuộc sống, NXB Giáo dục Việt Nam — Bài 11 “Sóng điện từ”, tr. 44–47',
    );
    expect(() => sgkVl11(4)).toThrow();
  });
});

describe('Vật lí 12 KNTT lessons cited by the Science Cards (#255 grade 12)', () => {
  const vl12 = raw.books.find((b) => b.id === 'VL12');
  const toc12: (Lesson & { kind: string })[] = (vl12?.chapters ?? []).flatMap(
    (c) => c.lessons as (Lesson & { kind: string })[],
  );

  it('every theory lesson is in the table, with the title and pages of the table of contents', () => {
    const theory = toc12.filter((l) => l.kind === 'theory').map((l) => l.number);
    expect(Object.keys(VL12_LESSONS).map(Number)).toEqual(theory);
    for (const [key, [title, from, to]] of Object.entries(VL12_LESSONS)) {
      const n = Number(key);
      const i = toc12.findIndex((l) => l.number === n);
      expect(title, `Bài ${key}`).toBe(toc12[i]?.title);
      expect(from, `Bài ${key}`).toBe(toc12[i]?.page);
      expect(to, `Bài ${key}`).toBe((toc12[i + 1]?.page ?? 0) - 1);
    }
  });

  it('a citation names the book, the lesson and its pages', () => {
    expect(sgkVl12(4).citation).toBe(
      'Sách giáo khoa Vật lí 12, bộ Kết nối tri thức với cuộc sống, NXB Giáo dục Việt Nam — Bài 4 “Nhiệt dung riêng”, tr. 20–23',
    );
    expect(() => sgkVl12(7)).toThrow();
  });
});

describe('the source lines in English', () => {
  it('a work that is not a Vietnamese textbook is cited without Vietnamese words', () => {
    for (const s of Object.values(SRC)) {
      const line = citationIn(s, 'en');
      if (line.startsWith('Sách giáo khoa')) continue; // a Vietnamese book, by its own name
      expect(line, s.id).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵấầẩẫậếềểễệốồổỗộ]/i);
    }
    expect(citationIn(SRC.hallidayCircular, 'en')).toContain('ch. 6 (centripetal force)');
    expect(citationIn(SRC.hallidayCircular, 'vi')).toContain('ch. 6 (lực hướng tâm)');
  });
});
