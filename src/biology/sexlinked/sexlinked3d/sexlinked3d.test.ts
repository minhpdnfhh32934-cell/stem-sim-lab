import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  drawCost,
  expectFinite,
  openingStage,
  overlap,
} from '@/biology/view3d/primitives/stageTesting';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { FATHERS, MOTHERS, cross } from '../model';
import {
  CELL_R,
  CHILD_CELL,
  EGG_X,
  PARENTS,
  SPERM_Z,
  STEPS,
  TOTAL,
  VIEW_DIR,
  bodies,
  cells,
  eggPlace,
  gameteAt,
  grown,
  intoChild,
  intoGametes,
} from './layout';
import { buildSexLinkedScene } from './scene';

const texts = {
  red: 'mắt đỏ',
  white: 'mắt trắng',
  mother: '♀',
  father: '♂',
  quarter: '1/4',
  eggs: 'trứng',
  sperm: 'tinh trùng',
};

/** What `structureColor` and the stage look read for a membrane. */
const MEMBRANE = ['--subject-biology', '--text-muted', '--text-faint', '--bg-stage'];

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

  it('every chromosome drawn sets out from the parent the model says it comes from', () => {
    for (const m of MOTHERS)
      for (const f of FATHERS) {
        const all = bodies(m, f);
        // Two of each parent, one per gamete, two per child.
        expect(all).toHaveLength(4 + 4 + 8);
        for (const b of all) {
          const from = b.move === 'none' || b.move === 'gamete' ? b.start : undefined;
          const cell = PARENTS[b.from === 'maternal' ? 'mother' : 'father'].cell;
          if (from) expect(Math.hypot(from[0] - cell[0], from[2] - cell[2])).toBeLessThan(CELL_R);
          // Into a child: from the strip of the eggs or of the sperm.
          else if (b.from === 'maternal') expect(b.start[0]).toBe(EGG_X);
          else expect(b.start[2]).toBe(SPERM_Z);
        }
      }
  });

  it('plays from the parents to the children, one step after another', () => {
    const done = STEPS.map((s) => s.end);
    expect(done).toEqual([...done].sort((a, b) => a - b));
    expect(done.at(-1)).toBe(TOTAL);
    const [parents = 0, gametes = 0, met = 0] = done;
    expect(intoGametes(parents)).toBe(0);
    expect(intoGametes(gametes)).toBe(1);
    const { kit } = testKit();
    const sc = buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts });
    for (const k of [0, 1, 2, 3]) {
      expect(intoChild(gametes, k)).toBe(0);
      expect(intoChild(met, k)).toBe(1);
      expect(grown(met, k)).toBe(0);
      expect(grown(TOTAL, k)).toBe(1);
    }
    for (let t = 0; t <= TOTAL; t += 0.5) {
      sc.setTime(t);
      expectFinite(sc);
    }
    sc.setTime(met);
    expect(sc.state().grown).toBe(0);
    sc.setTime(TOTAL);
    expect(sc.state().grown).toBe(4);
  });

  it('a gamete stays in its own cell on the way and clear of the parent’s fly', () => {
    for (const b of bodies('Aa', 'a').filter((x) => x.move === 'gamete')) {
      expect(gameteAt(b, 0, [0, 0, 0])).toEqual(b.start);
      gameteAt(b, 1, [0, 0, 0]).forEach((v, i) => {
        expect(v).toBeCloseTo(b.end[i] ?? 0, 12);
      });
      const { fly } = PARENTS[b.from === 'maternal' ? 'mother' : 'father'];
      for (let u = 0; u <= 1; u += 0.05) {
        const [x, , z] = gameteAt(b, u, [0, 0, 0]);
        // As far as the fly's feet and half a gamete reach.
        expect(Math.hypot(x - fly[0], z - fly[2])).toBeGreaterThan(1.9);
      }
    }
    const { kit } = testKit();
    const sc = buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts });
    const at = (name: string, i: number) => {
      const m = new THREE.Matrix4();
      (kit.scene.getObjectByName(name) as THREE.InstancedMesh).getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    };
    // X bodies 1 and 3 are the mother's gametes, shells 2 and 3 their cells.
    for (const t of [1.8, 2.5, 3.2, TOTAL]) {
      sc.setTime(t);
      expect(at('sexlinked-X', 1).distanceTo(at('cell-shells', 2))).toBeCloseTo(0, 5);
      expect(at('sexlinked-X', 3).distanceTo(at('cell-shells', 3))).toBeCloseTo(0, 5);
    }
  });

  it('names lie clear of the cells, of each other and inside the picture', () => {
    const { kit } = testKit();
    const sc = buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts });
    const { at, names, width, height } = openingStage(sc, VIEW_DIR);
    const shown = names();
    // Two parents, two eggs, two sperm, the two headings, four children.
    expect(shown).toHaveLength(12);
    expect(shown.filter((n) => n.text.includes('1/4'))).toHaveLength(4);
    const balls = [
      PARENTS.mother.cell,
      PARENTS.father.cell,
      eggPlace(0),
      eggPlace(1),
      ...cells('Aa', 'a').map((c) => c.at.map((v, i) => v + (CHILD_CELL[i] ?? 0))),
    ].map(([x = 0, y = 0, z = 0]) => {
      const c = at(new THREE.Vector3(x, y, z));
      // The two chromosomes of a cell fill about this much of it.
      const r = Math.abs(at(new THREE.Vector3(x + 0.75, y, z)).x - c.x);
      return { left: c.x - r, right: c.x + r, top: c.y - r, bottom: c.y + r };
    });
    shown.forEach((n, i) => {
      expect(balls.filter((b) => overlap(n, b)).length, n.text).toBe(0);
      expect(
        shown.filter((o, j) => j > i && overlap(n, o)).map((o) => o.text),
        n.text,
      ).toEqual([]);
      expect(n.left > 0 && n.right < width && n.top > 0 && n.bottom < height, n.text).toBe(true);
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
    // Only the chromosomes (their hue stays) and the cells' membrane follow the theme.
    const eyesAndBands = ['--place-paint', '--place-paint-white', '--place-ink'];
    expect(read).toEqual(expect.arrayContaining(eyesAndBands));
    expect(eyesAndBands.filter(themed)).toEqual([]);
    expect(new Set(read.filter((n) => themed(n) && !MEMBRANE.includes(n)))).toEqual(
      new Set(['--chart-4', '--chart-1'].filter(themed)),
    );
  });

  it('stays light at Medium', () => {
    const { kit } = testKit('medium');
    const cost = drawCost(buildSexLinkedScene(kit, { mother: 'Aa', father: 'a', texts }));
    expect(cost.calls).toBeLessThanOrEqual(30);
    expect(cost.triangles).toBeLessThanOrEqual(60_000);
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
