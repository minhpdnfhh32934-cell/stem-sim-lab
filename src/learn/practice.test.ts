import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/app/catalog';
import { fromSI, getUnit, unitsFor } from '@/core/units';
import { fmtAnswer } from '@/physics/common/tex';
import { loadScene } from '@/physics/registry';
import type { Answer } from '@/physics/types';
import data from '@data/practice_physics.json';
import golden from '../../tests/golden/physics.json';
import { checkTyped, practiceFor, scaleOf, setUp } from './practice';

/** Results of the independent formulas (SI), by the practice id: the file itself holds none. */
const expected = new Map(
  golden.items.map((i) => [`${i.topic}.${i.id}`, i.answers as Record<string, number>]),
);
const library = CATALOG.physics.flatMap((c) => c.topics.map((t) => t.id));
const answer = (value: number, unit: string): Answer => ({
  id: 'x',
  label: { vi: 'x', en: 'x' },
  value,
  unit,
});

describe('practice problems of the file', () => {
  it('has problems, each with an id of its own', () => {
    expect(data.items.length).toBeGreaterThan(50);
    expect(new Set(data.items.map((p) => p.id)).size).toBe(data.items.length);
  });

  it.each(data.items.map((p) => [p.id, p] as const))('%s', async (id, { topic }) => {
    expect(library).toContain(topic);
    const scene = await loadScene(topic);
    const problem = (await practiceFor(topic)).find((p) => p.id === id)!;
    const results = expected.get(id)!;
    for (const g of [9.8, 10]) {
      const draft = setUp(scene, problem, g);
      expect(draft.missing).toEqual([]);
      expect(draft.issues.filter((i) => i.blocking)).toEqual([]);
      // "Xem mô phỏng" opens these values: the scene must accept them.
      expect(scene.validate?.(draft.params) ?? []).toEqual([]);
      const { answers } = scene.solve(draft.params, 'vi');
      for (const ask of problem.asks) {
        const a = answers.find((x) => x.id === ask)!;
        const scale = scaleOf(scene, draft, answers, a.unit);
        const typed = (si: number, unit = a.unit) =>
          checkTyped(String(fromSI(si, unit)), a, scale).kind;
        const right = results[ask]!;
        expect(typed(right), ask).toBe('right');
        if (right === 0) {
          expect(scale, ask).toBeGreaterThan(0);
          expect(typed(0.009 * scale), ask).toBe('right');
          expect(typed(0.1 * scale), ask).toBe('wrong');
          continue;
        }
        expect(typed(right * 1.1), ask).toBe('wrong');
        expect(typed(-right), ask).toBe('sign');
        if (a.unit === '1' && Number.isInteger(a.value)) continue; // a count has no other unit
        const { dim, group } = getUnit(a.unit);
        for (const unit of unitsFor(dim, group)) {
          if (['deg', 'rad'].includes(unit) !== ['deg', 'rad'].includes(a.unit)) continue;
          const same = getUnit(unit).factor === getUnit(a.unit).factor;
          expect(typed(right, unit), `${ask} in ${unit}`).toBe(same ? 'right' : 'unit');
        }
      }
    }
  });
});

describe('what a problem opens and shows', () => {
  const each = async (topic: string, id: string) => {
    const scene = await loadScene(topic);
    const problem = (await practiceFor(topic)).find((p) => p.id === id)!;
    return { scene, problem, draft: setUp(scene, problem, 9.8) };
  };

  it.each(['collisions.vc-04', 'newtonThirdLaw.n3-01'])(
    '%s: a text without friction opens a simulation without friction',
    async (id) => {
      const { draft } = await each(id.split('.')[0]!, id);
      expect([draft.params.mu, draft.sources.mu]).toEqual([0, 'problem']);
    },
  );

  it('takes every answer as the app itself writes it', async () => {
    let tried = 0;
    for (const { topic, id } of data.items) {
      const { scene, problem, draft } = await each(topic, id);
      for (const locale of ['vi', 'en'] as const) {
        const { answers } = scene.solve(draft.params, locale);
        for (const a of answers.filter((x) => problem.asks.includes(x.id))) {
          const shown = fmtAnswer(locale, a).split(/[\s°]/)[0] ?? '';
          if (/[·×]/.test(shown)) continue; // a power of ten: typed as 4e5
          tried++;
          const kind = checkTyped(shown, a, scaleOf(scene, draft, answers, a.unit)).kind;
          expect(kind, `${id} ${a.id}: ${shown}`).toBe('right');
        }
      }
    }
    expect(tried).toBeGreaterThan(150);
  });
});

describe('checkTyped', () => {
  const kind = (text: string, value: number, unit = 'm', scale = Math.abs(value)) =>
    checkTyped(text, answer(value, unit), scale).kind;

  it('takes 1 %, or half a unit of the last digit typed, never more than 5 %', () => {
    expect(kind('20,2', 20)).toBe('right');
    expect(kind('20,3', 20)).toBe('wrong');
    // 2,05 rounded to one decimal, either way.
    expect(kind('2.1', 2.05)).toBe('right');
    expect(kind('2,0', 2.05)).toBe('right');
    expect(kind('2,00', 2.05)).toBe('wrong');
    // "2" is within half a unit of 2,4 but 17 % away.
    expect(kind('2', 2.4)).toBe('wrong');
    expect(kind('4e5', 400_000)).toBe('right');
    expect(kind('4.1e5', 400_000)).toBe('wrong');
  });

  it('measures an answer of 0 against the scale of the problem', () => {
    expect(kind('0,02', 0, 'm/s', 3)).toBe('right');
    expect(kind('-0,03', 1e-16, 'm/s', 3)).toBe('wrong');
    // No scale at all: only 0 itself.
    expect(kind('0', 0, 'm/s', 0)).toBe('right');
    expect(kind('0,001', 0, 'm/s', 0)).toBe('wrong');
  });

  it('names the other unit, the nearest when two fit, and never takes an angle for a number', () => {
    expect(checkTyped('60', answer(3600, 's'), 3600)).toEqual({ kind: 'unit', unit: 'min' });
    expect(checkTyped('1,2', answer(120_000, 'kPa'), 120_000)).toEqual({
      kind: 'unit',
      unit: 'bar',
    });
    expect(checkTyped('0,78', answer(0.78, '%'), 0.78)).toEqual({ kind: 'unit', unit: '1' });
    expect(kind('44,7', 0.78, '%')).toBe('wrong');
    expect(kind('180', Math.PI, 'rad')).toBe('unit');
  });

  it('reads thousands as the app writes them, when that fits', () => {
    expect(kind('3.600', 3600)).toBe('right');
    expect(kind('-50,000', 50_000)).toBe('sign');
    expect(kind('1.234.000', 1_234_000)).toBe('right');
    expect(kind('3.600', 3.6)).toBe('right');
    expect(kind('0,035', 35)).toBe('unit');
    expect(kind('4.600', 3600)).toBe('wrong');
  });

  it('a count is a whole number', () => {
    expect(kind('13', 13, '1')).toBe('right');
    expect(kind('13,1', 13, '1')).toBe('wrong');
    expect(kind('0,505', 0.5, '1')).toBe('right');
  });

  it('tells an empty box from an unreadable one', () => {
    expect(kind(' ', 5)).toBe('missing');
    expect(kind('5 m', 5)).toBe('unreadable');
    expect(kind('1.000,5', 5)).toBe('unreadable');
  });
});

it('the file is loaded on first use, never with the first bundle', () => {
  const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const lines = Object.values(sources).flatMap((text) =>
    text.split('\n').filter((line) => line.includes('practice_physics.json')),
  );
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("import('@data/practice_physics.json')");
});
