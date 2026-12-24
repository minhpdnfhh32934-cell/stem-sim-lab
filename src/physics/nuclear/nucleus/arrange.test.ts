import { describe, expect, it } from 'vitest';
import { totals } from '../nucleusModel';
import { arrange, between, dotRadius, sidesOf, wayOf, type Dot } from './arrange';
import { nucleusClock } from './clock';
import { REACTIONS, setNucleus, useNucleusStore } from './store';

describe('the nucleons of a reaction (#495)', () => {
  it('every heap has exactly Z protons and A − Z neutrons, and no two nucleons share a place', () => {
    for (const id of REACTIONS)
      for (const side of sidesOf(id)) {
        const { heaps, dots } = arrange(side);
        for (const h of heaps) {
          const mine = dots.filter((d) => Math.hypot(d.x - h.x, d.y) <= h.R + 1e-9);
          expect([mine.length, mine.filter((d) => d.proton).length]).toEqual([h.A, h.Z]);
        }
        const near = dots.some((a, i) =>
          dots.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.9),
        );
        expect(near, id).toBe(false);
      }
  });

  it('a stage with no height left gives no radius, never a negative one (it threw in ctx.arc)', () => {
    for (const id of REACTIONS)
      for (const height of [0, 30, 52, 53, 100, 400])
        for (const width of [0, 32, 300, 1200]) {
          const r = dotRadius(wayOf(id), width, height, 26);
          expect(r).toBeGreaterThanOrEqual(0);
          if (height >= 100 && width >= 300) expect(r, id).toBeGreaterThan(0.5);
        }
  });

  it('the same nucleons are there all the way: none appears, disappears or changes kind', () => {
    for (const id of REACTIONS) {
      const sides = sidesOf(id);
      const ways = wayOf(id);
      const t = totals({ id, left: sides[0] ?? [], right: sides.at(-1) ?? [] });
      for (let step = 0; step <= ways.length; step += 0.0625) {
        const { dots } = between(ways, step);
        expect(dots.length).toBe(t.leftA);
        expect(dots.filter((d) => d.proton).length).toBe(t.leftZ);
      }
      // Every whole step is a side itself (as a set: which nucleon stands where is free).
      const set = (dots: readonly Dot[]) =>
        dots.map((d) => [d.x, d.y, d.proton].map(String).join()).sort();
      sides.forEach((side, step) => {
        expect(set(between(ways, step).dots), id).toEqual(set(arrange(side).dots));
      });
    }
  });

  it('⁴He + ¹⁴N: nothing changes before they touch; one heap; then ¹⁷O and the proton part', () => {
    const ways = wayOf('rutherford');
    const at = (step: number) => between(ways, step).dots;
    const extent = (dots: readonly Dot[]) => {
      const xs = dots.map((d) => d.x);
      return Math.max(...xs) - Math.min(...xs) + 2;
    };
    /** The 14 nucleons of N are the ones right of the He heap; seen from their middle. */
    const heapN = (dots: readonly Dot[]) => {
      const mine = [...dots].sort((a, b) => a.x - b.x).slice(4);
      const x = mine.reduce((s, d) => s + d.x, 0) / mine.length;
      return mine.map((d) => [d.x - x, d.y]);
    };
    const whole = heapN(at(0));
    for (const step of [0.1, 0.2, 0.25])
      heapN(at(step)).forEach(([x, y], i) => {
        expect(x).toBeCloseTo(whole[i]?.[0] ?? NaN, 9);
        expect(y).toBeCloseTo(whole[i]?.[1] ?? NaN, 9);
      });
    // Together they are a single round heap, smaller than the two side by side.
    const [he, n] = arrange(sidesOf('rutherford')[0] ?? []).heaps.map((h) => h.R);
    expect(extent(at(0.5))).toBeLessThan(2 * ((he ?? 0) + (n ?? 0)) - 2);
    // The proton that leaves goes out alone, and the rest is ¹⁷O.
    const last = [...at(0.9)].sort((a, b) => a.x - b.x);
    expect(last.at(-1)?.proton).toBe(true);
    expect((last.at(-1)?.x ?? 0) - (last.at(-2)?.x ?? 0)).toBeGreaterThan(3);
  });

  it('names go with their heaps, before and after; the heap of all nucleons has none', () => {
    const ways = wayOf('rutherford');
    const names = (step: number) => between(ways, step).names.map((n) => n.p);
    const [left, right] = sidesOf('rutherford');
    for (const step of [0, 0.1, 0.25, 0.3]) expect(names(step)).toEqual(left);
    expect(names(0.5)).toEqual([]);
    for (const step of [0.7, 0.8, 1]) expect(names(step)).toEqual(right);
    // They follow: He's name is nearer to N's when the two touch.
    const gap = (step: number) => {
      const [a, b] = between(ways, step).names;
      return (b?.x ?? 0) - (a?.x ?? 0);
    };
    expect(gap(0.25)).toBeLessThan(gap(0) - 4);
  });

  it('names each kind once, clear of the next name even where a nucleon is under 3 px', () => {
    for (const id of REACTIONS)
      for (const side of sidesOf(id)) {
        const { names, heaps } = arrange(side);
        expect(names.map((n) => n.p)).toEqual(side);
        expect(heaps.length).toBe(side.reduce((a, p) => a + (p.count ?? 1), 0));
        // The question's row: a radius of 2,7 px; "¹³⁸₅₃I" at 15 px is about 50 px wide.
        names.slice(1).forEach((n, i) => {
          if (side.some((p) => p.A > 90))
            expect((n.x - (names[i]?.x ?? 0)) * 2.7).toBeGreaterThan(50);
        });
      }
  });

  it('the bar names the side, never a time; another reaction begins at its beginning', () => {
    setNucleus({ tab: 'structure' });
    expect(nucleusClock.get()).toBeNull();
    setNucleus({ tab: 'reactions', reaction: 'question' });
    for (const at of [0, 0.4, 1, 1.6, 2]) {
      nucleusClock.seek(at);
      const f = nucleusClock.get();
      expect(f?.kind).toBe('steps');
      expect((f?.text.vi ?? '0') + (f?.text.en ?? '0')).not.toMatch(/\d/);
    }
    expect(useNucleusStore.getState().step).toBe(2);
    setNucleus({ reaction: 'fusion' });
    expect(useNucleusStore.getState().step).toBe(0);
    setNucleus({ tab: 'structure', reaction: 'rutherford' });
  });
});
