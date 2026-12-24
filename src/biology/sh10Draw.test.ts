import { describe, expect, it } from 'vitest';
import type { DrawContext } from '@/ui/canvas/useCanvas';
import { boxCovers } from '@/ui/three/labels';
import { BIOMOLECULES, PART_LABEL } from './biomolecules/data';
import { crossesAtom, drawMolecule, layoutMolecule } from './biomolecules/draw2d';
import { drawPhases } from './microbes/drawPhases';
import { PHASES } from './microbes/phases';
import { drawVirus } from './virus/draw2d';
import { partsShown } from './virus/parts';

/** A 2D context that accepts every call and records the texts and arc centres drawn. */
function fakeContext(width = 900, height = 600) {
  const texts: string[] = [];
  const arcs: [number, number][] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === 'fillText') return (s: string) => texts.push(s);
        if (key === 'arc') return (x: number, y: number) => arcs.push([x, y]);
        if (key === 'measureText') return (s: string) => ({ width: s.length * 7 });
        return () => undefined;
      },
      set: () => true,
    },
  ) as CanvasRenderingContext2D;
  const d: DrawContext = { ctx, width, height, time: 0, css: () => '#000' };
  return { d, texts, arcs, width, height };
}

const inside = (arcs: [number, number][], w: number, h: number) =>
  arcs.every(([x, y]) => x >= 0 && x <= w && y >= 0 && y <= h);

describe('2D pictures (when the 3D view cannot be shown)', () => {
  it('a molecule: every atom on the canvas, element letters, and the part names asked for', () => {
    for (const m of BIOMOLECULES) {
      const names = Object.fromEntries(m.parts.map((p) => [p.id, `#${p.id}`]));
      const f = fakeContext();
      drawMolecule(f.d, m, names, m.parts[0]?.id ?? null);
      expect(f.arcs, m.id).toHaveLength(m.atoms.length);
      expect(inside(f.arcs, f.width, f.height), m.id).toBe(true);
      expect(f.texts).toEqual(expect.arrayContaining(m.parts.map((p) => `#${p.id}`)));
      // Every atom carries its letter, hydrogens too: counted, they give the formula.
      const letters = (el: string) => f.texts.filter((t) => t === el).length;
      for (const el of new Set(m.atoms.map((a) => a.el)))
        expect(letters(el), `${m.id} ${el}`).toBe(m.atoms.filter((a) => a.el === el).length);
    }
  });

  it('a molecule’s names stand beside it with a line, on no atom, on the smallest stage too', () => {
    for (const m of BIOMOLECULES)
      for (const locale of ['vi', 'en'] as const)
        for (const [w, h] of [
          [808, 692],
          [660, 460],
        ] as const) {
          const names = Object.fromEntries(m.parts.map((p) => [p.id, PART_LABEL[p.id][locale]]));
          const { d } = fakeContext(w, h);
          const pic = layoutMolecule(d, m, names);
          expect(pic.placed, `${m.id} ${locale} ${String(w)}`).toHaveLength(m.parts.length);
          for (const p of pic.placed) {
            expect(crossesAtom(p, pic.discs), `${m.id} ${p.id} line`).toBe(false);
            const box = { w: (pic.names[Number(p.id)]?.text.length ?? 0) * 7 + 14, h: 24 };
            for (const c of pic.discs) {
              const r = { left: c.x - c.r, right: c.x + c.r, top: c.y - c.r, bottom: c.y + c.r };
              expect(boxCovers(p, box, r), `${m.id} ${p.id}`).toBe(false);
            }
          }
        }
  });

  it('the virus: names only of the parts it has, inside the canvas', () => {
    for (const enveloped of [true, false]) {
      const names = Object.fromEntries(partsShown(enveloped).map((p) => [p, `#${p}`]));
      const f = fakeContext();
      drawVirus(f.d, enveloped, names, 'capsid');
      expect(f.texts.sort()).toEqual(
        partsShown(enveloped)
          .map((p) => `#${p}`)
          .sort(),
      );
      expect(inside(f.arcs, f.width, f.height)).toBe(true);
    }
  });

  it('the four phases: each name written once, plus the two axis titles', () => {
    const names = Object.fromEntries(PHASES.map((p) => [p, `#${p}`])) as Record<
      (typeof PHASES)[number],
      string
    >;
    const f = fakeContext();
    drawPhases(f.d, names, { x: 'x', y: 'y' }, 'lag');
    expect(f.texts.sort()).toEqual([...PHASES.map((p) => `#${p}`), 'x', 'y'].sort());
  });

  it('the four phases on narrower screens: names on two lines, then only the phase on screen', () => {
    const names = { lag: 'Pha tiềm phát (pha lag)', log: 'Pha lũy thừa (pha log)' };
    const all = { ...names, stationary: 'Pha cân bằng', death: 'Pha suy vong' };
    const on = (width: number) => {
      const f = fakeContext(width);
      drawPhases(f.d, all, { x: 'x', y: 'y' }, 'lag');
      return f.texts.filter((t) => t.length > 1);
    };
    expect(on(1300)).toEqual(Object.values(all));
    expect(on(700)).toEqual([
      ...['Pha tiềm phát', '(pha lag)', 'Pha lũy thừa', '(pha log)'],
      ...['Pha cân bằng', 'Pha suy vong'],
    ]);
    expect(on(360)).toEqual(['Pha tiềm phát', '(pha lag)']);
  });
});
