import { describe, expect, it } from 'vitest';
import { totals } from '../nucleusModel';
import { arrange, between, sidesOf } from './arrange';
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

  it('the same nucleons are there all the way: none appears, disappears or changes kind', () => {
    for (const id of REACTIONS) {
      const sides = sidesOf(id);
      const all = sides.map(arrange);
      const t = totals({ id, left: sides[0] ?? [], right: sides.at(-1) ?? [] });
      for (let step = 0; step <= all.length - 1; step += 0.125) {
        const dots = between(all, step);
        expect(dots.length).toBe(t.leftA);
        expect(dots.filter((d) => d.proton).length).toBe(t.leftZ);
      }
      expect(between(all, 0)).toEqual(all[0]?.dots);
      expect(between(all, all.length - 1).map((d) => d.x)).toEqual(
        all.at(-1)?.dots.map((d) => d.x),
      );
    }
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
