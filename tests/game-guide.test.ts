import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGameGuide, serialize } from '../scripts/game/gen-game-guide.mjs';

/** AI Teacher's SimLab 3D guide (data/game_guide.json) is generated from the game's content. */
describe('SimLab 3D guide', () => {
  const guide = buildGameGuide();

  it('matches the game content (run `npm run game-guide` after the game changes)', () => {
    expect(readFileSync('data/game_guide.json', 'utf8').replace(/\r\n/g, '\n')).toBe(
      serialize(guide),
    );
  });

  it('covers every experiment, room and guided task, overview first', () => {
    const ids = guide.sections.map((s) => s.id);
    expect(ids[0]).toBe('overview');
    expect(new Set(ids).size).toBe(ids.length);
    const read = (file: string): unknown =>
      JSON.parse(readFileSync(`game/src/content/${file}`, 'utf8'));
    // The closed laboratories (game/src/content/openSubjects.ts) have no section of their own.
    const open = read('open-subjects.json') as string[];
    const labs = read('laboratories.json') as {
      type: string;
      rooms: string[];
      experiments: string[];
    }[];
    const closed = labs.filter((lab) => !open.includes(lab.type));
    const shut = new Set(closed.flatMap((lab) => [...lab.rooms, ...lab.experiments]));
    expect(shut.size).toBeGreaterThan(0);
    const covers = (id: string, prefix: string, name = id) => {
      expect(ids.includes(`${prefix}:${name}`), `${prefix}:${name}`).toBe(!shut.has(id));
    };
    for (const f of readdirSync('game/src/content/experiments').filter((f) => f.endsWith('.json')))
      covers(f.replace(/\.json$/, ''), 'experiment');
    for (const r of read('rooms.json') as { id: string }[]) covers(r.id, 'room');
    for (const t of read('tasks.json') as { id: string; room: string }[])
      covers(t.room, 'task', t.id);
  });

  it('says once that the closed laboratories are closed, and never sends a player there', () => {
    const [overview, ...others] = guide.sections;
    expect(overview?.vi.text).toMatch(/Hóa học và .*Sinh học đang đóng/);
    expect(overview?.en.text).toContain('closed for now');
    for (const s of others) {
      expect(s.vi.text, s.id).not.toMatch(
        /[Pp]hòng (thí nghiệm )?(Hóa|Sinh) học|\bADN\b|các phòng khác|; {2}/,
      );
      expect(s.en.text, s.id).not.toMatch(
        /(Chemistry|Biology) (Lab|door|room)|\bDNA\b|the other rooms|; {2}/,
      );
    }
  });

  it('has a title and text in both languages, with no missing value', () => {
    for (const s of guide.sections) {
      for (const locale of ['vi', 'en'] as const) {
        expect(s[locale].title, s.id).not.toBe('');
        expect(s[locale].text, s.id).not.toMatch(/undefined|\[object |NaN|\{[@=\w]/);
      }
    }
    expect(guide.reviewStatus).toBe('pending');
  });

  it('describes the controls of the copy inside SimLab (no voice chat)', () => {
    const controls = guide.sections.find((s) => s.id === 'controls');
    expect(controls?.vi.text).toContain('Space — Nhảy');
    expect(controls?.en.text).toContain('E — The action shown at the crosshair');
    expect(controls?.vi.text).not.toMatch(/Giữ để nói/);
  });

  it('covers the deeper systems and keeps every section short enough for a prompt', () => {
    const ids = guide.sections.map((s) => s.id);
    for (const id of [
      'characters',
      'npc:teacher',
      'test-papers',
      'laptop-books',
      'hub-boards',
      'how-experiments-work',
      'menu-and-saves',
      'emergency',
      'lan',
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(ids).not.toContain('lan-details');
    const papers = guide.sections.find((s) => s.id === 'test-papers');
    expect(papers?.vi.text).toContain('740');
    expect(guide.sections.find((s) => s.id === 'laptop-books')?.vi.text).toContain('85 bài học');
    expect(guide.sections.find((s) => s.id === 'characters')?.vi.text).toContain('Linh');
    for (const s of guide.sections) {
      for (const locale of ['vi', 'en'] as const) {
        expect(s[locale].text.length, s.id).toBeLessThan(5800);
      }
    }
  });
});
