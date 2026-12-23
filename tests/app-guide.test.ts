import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAppGuide, serialize } from '../scripts/data/gen-app-guide.mjs';

/** AI Teacher's SimLab app guide (data/app_guide.json) is generated from the code and data. */
describe('SimLab app guide', () => {
  const guide = buildAppGuide();

  it('matches the code (run `npm run app-guide` after the app changes)', () => {
    expect(readFileSync('data/app_guide.json', 'utf8').replace(/\r\n/g, '\n')).toBe(
      serialize(guide),
    );
  });

  it('has the thirteen sections, overview first, in both languages', () => {
    const ids = guide.sections.map((s) => s.id);
    expect(ids[0]).toBe('app-overview');
    expect(ids).toHaveLength(13);
    expect(new Set(ids).size).toBe(13);
    for (const s of guide.sections) {
      for (const locale of ['vi', 'en'] as const) {
        expect(s[locale].title, s.id).not.toBe('');
        expect(s[locale].text, s.id).not.toMatch(/undefined|\[object |NaN/);
        expect(s[locale].text.length, s.id).toBeLessThan(5800);
      }
    }
    expect(guide.reviewStatus).toBe('pending');
  });

  it('counts the shortcuts, settings pages and curriculum from the code', () => {
    const files = guide.sections.find((s) => s.id === 'app-files-shortcuts-settings');
    expect(files?.vi.text).toContain('Phím tắt (19)');
    expect(files?.vi.text).toContain('Cài đặt có 14 trang');
    const kntt = guide.sections.find((s) => s.id === 'app-curriculum-kntt');
    expect(kntt?.vi.text).toContain('tổng 189 bài lí thuyết');
  });

  it('keeps each lesson row grouped under its own lesson in both languages', () => {
    const physics = guide.sections.find((s) => s.id === 'app-physics');
    expect(physics?.vi.text).toContain(
      'Ném ngang (Ném từ tháp, Drone thả hàng, Bi lăn khỏi mép bàn)',
    );
    expect(physics?.vi.text).toContain(
      'Rơi tự do (Thả rơi, Đo g bằng cổng quang, Không khí và chân không, Thước rơi, Quả tạ qua vạch màu, Hai quả tạ rơi)',
    );
    expect(physics?.en.text).toContain(
      'Horizontal projectile (From a tower, Drone delivery, Marble from a table)',
    );
    expect(physics?.en.text).toContain(
      'Free fall (Drop, Measure g, Air and vacuum, Falling ruler, A shot past a marker, Two shots dropped)',
    );
    // The first button of this row has a name of its own (`LESSON_SIMS`).
    expect(physics?.vi.text).toContain(
      'Lực cản của chất lưu (Rơi trong chất lưu, Quả bóng nổi, Diều trong gió)',
    );
    expect(physics?.en.text).toContain(
      'Drag in a fluid (Falling in a fluid, Rising ball, Kite in wind)',
    );
    expect(physics?.vi.text).not.toContain(
      'Ném ngang (Ném từ tháp, Drone thả hàng, Bi lăn khỏi mép bàn, Thả rơi',
    );
    expect(physics?.en.text).not.toContain(
      'Horizontal projectile (From a tower, Drone delivery, Marble from a table, Drop',
    );
  });
});
