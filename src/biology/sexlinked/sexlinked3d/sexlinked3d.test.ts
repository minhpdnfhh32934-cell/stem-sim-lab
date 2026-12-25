import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { FATHERS, MOTHERS, cross } from '../model';
import { cells } from './layout';
import { buildSexLinkedScene } from './scene';

const texts = { red: 'red', white: 'white', mother: '♀', father: '♂', quarter: '1/4' };

describe('sex-linked cross 3D', () => {
  it('the four cells add up to cross(), for every pair of parents', () => {
    for (const m of MOTHERS)
      for (const f of FATHERS) {
        const all = cells(m, f);
        expect(all).toHaveLength(4);
        const sum = new Map<string, number>();
        for (const c of all) {
          const k = `${c.sex}:${c.alleles}`;
          sum.set(k, (sum.get(k) ?? 0) + c.fraction);
        }
        for (const child of cross(m, f)) {
          expect(sum.get(`${child.sex}:${child.alleles}`)).toBeCloseTo(child.fraction, 12);
          expect(
            all.find((c) => c.alleles === child.alleles && c.sex === child.sex)?.dominant,
          ).toBe(child.dominant);
        }
      }
  });

  it('a son’s X is his mother’s; his Y carries no allele', () => {
    for (const m of MOTHERS)
      for (const f of FATHERS)
        for (const c of cells(m, f)) {
          expect(c.chroms[0]).toEqual({ kind: 'X', allele: c.egg, from: 'maternal' });
          if (c.sex === 'male')
            expect(c.chroms[1]).toEqual({ kind: 'Y', allele: null, from: 'paternal' });
          else expect(c.chroms[1]).toEqual({ kind: 'X', allele: f, from: 'paternal' });
        }
  });

  it('a child’s name stands under its chromosomes and its eye beside the allele’s letter', () => {
    const { kit } = testKit();
    const sc = buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts });
    const tags = new Map<string, { x: number; y: number }[]>();
    sc.kit.scene.traverse((o) => {
      if (!(o instanceof CSS2DObject)) return;
      const text = o.element.textContent;
      tags.set(text, [...(tags.get(text) ?? []), { x: o.position.x, y: o.position.y }]);
    });
    const names = [...tags].filter(([t]) => t.includes('1/4')).flatMap(([, at]) => at);
    expect(names).toHaveLength(4);
    // About 34 px per unit on the 1366 × 768 stage; a tag is 22 px high, a letter 10 px wide.
    for (const c of cells('Aa', 'a')) {
      const name = names.find((n) => n.x === c.at[0] && Math.abs(n.y - c.at[1]) < 2);
      expect(name && c.at[1] - 0.99 - (name.y + 11 / 34)).toBeGreaterThan(0.1);
    }
    sc.kit.scene.traverse((o) => {
      if (!o.name.startsWith('sexlinked-eye')) return;
      const letters = [...(tags.get('a') ?? []), ...(tags.get('A') ?? [])];
      for (const l of letters)
        if (Math.abs(l.y - o.position.y) < 0.5)
          expect(Math.abs(l.x - o.position.x)).toBeGreaterThan(0.3 + 5 / 34);
    });
  });

  it('white eyes and allele bands keep their colours in the dark theme (finding 536)', () => {
    // Names of tokens instead of colours: which ones the scene reads.
    const css = readFileSync(resolve(__dirname, '../../../app/theme/tokens.css'), 'utf8');
    const { kit } = testKit();
    const read: string[] = [];
    const color = kit.color.bind(kit);
    kit.color = (name) => {
      read.push(name);
      return color(name);
    };
    buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts });
    const themed = (name: string) => css.split(`  ${name}:`).length - 1 > 1;
    expect(themed('--bg-panel')).toBe(true);
    // Only the chromosomes (their hue stays) and the faint grid follow the theme.
    expect(new Set(read.filter(themed))).toEqual(
      new Set(['--chart-4', '--chart-1', '--text-faint'].filter(themed)),
    );
  });

  it('builds every cross and frees everything', () => {
    for (const m of MOTHERS)
      for (const f of FATHERS) {
        const { kit, track, start } = testKit();
        const sc = buildSexLinkedScene(kit, { mother: m, father: f, texts });
        expect(sc.state().cells).toHaveLength(4);
        expectAllFreed(kit, track, start);
      }
  });
});
