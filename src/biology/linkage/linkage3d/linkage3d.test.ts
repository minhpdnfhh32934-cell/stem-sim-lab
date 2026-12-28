import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  drawCost,
  expectFinite,
  openingStage,
  overlap,
} from '@/biology/view3d/primitives/stageTesting';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import {
  BOOK_CELLS_WITH_CROSSOVER,
  PHENOTYPE,
  frequencyFromCells,
  gameteShares,
  type Gamete,
} from '../model';
import {
  CELL,
  CHROMATID_R,
  COLUMN_MAX,
  COLUMN_W,
  COLUMN_X,
  CROSS_Y,
  LOCUS_B,
  LOCUS_V,
  STEPS,
  SWITCH,
  TETRAD_X,
  TIP,
  TOTAL,
  VIEW_DIR,
  chromatidAt,
  chromatids,
  columns,
  gameteOf,
  gameteOrigin,
  gametePlaces,
  meeting,
  type Vec3,
} from './layout';
import { buildLinkageScene } from './scene';

const texts = {
  percent: (x: number) => `${String(Math.round(x * 10000) / 100)} %`,
  crossover: 'trao đổi chéo',
  phenotype: (g: Gamete) => PHENOTYPE[g].vi,
};
const BOOK_F = frequencyFromCells(BOOK_CELLS_WITH_CROSSOVER);

describe('linkage 3D', () => {
  it('column heights are the model’s gamete shares (complete linkage: no recombinants)', () => {
    for (const f of [0, frequencyFromCells(BOOK_CELLS_WITH_CROSSOVER), 0.5]) {
      const s = gameteShares(f);
      for (const c of columns(f)) expect(c.height).toBeCloseTo(s[c.gamete] * COLUMN_MAX, 12);
      expect(columns(f).reduce((t, c) => t + c.share, 0)).toBeCloseTo(1, 12);
    }
    const none = columns(0);
    expect(none.find((c) => c.gamete === 'Bv')?.height).toBe(0);
    expect(none.find((c) => c.gamete === 'bV')?.height).toBe(0);
  });

  it('the book’s 34 % of cells: 17 % recombinant gametes, 8,5 % each (Hình 11.3)', () => {
    const f = frequencyFromCells(BOOK_CELLS_WITH_CROSSOVER);
    const cols = columns(f);
    expect(cols.find((c) => c.gamete === 'Bv')?.share).toBeCloseTo(0.085, 12);
    expect(cols.find((c) => c.gamete === 'BV')?.share).toBeCloseTo(0.415, 12);
  });

  it('a crossover swaps the lower parts of the two inner, non-sister chromatids only', () => {
    const without = chromatids(0);
    expect(without.map((c) => c.top === c.bottom)).toEqual([true, true, true, true]);
    const withCo = chromatids(0.17);
    expect(withCo.map((c) => `${c.top}/${c.bottom}`)).toEqual([
      'maternal/maternal',
      'maternal/paternal',
      'paternal/maternal',
      'paternal/paternal',
    ]);
    // The recombinant chromatids are the two recombinant gametes' origins.
    expect(gameteOrigin('Bv')).toEqual({ top: 'maternal', bottom: 'paternal' });
    expect(gameteOrigin('bV')).toEqual({ top: 'paternal', bottom: 'maternal' });
  });

  it('the gametes drawn are the cell’s four chromatids; no crossing over, only two kinds', () => {
    expect(chromatids(BOOK_F).map(gameteOf)).toEqual(['BV', 'Bv', 'bV', 'bv']);
    expect(chromatids(0).map(gameteOf)).toEqual(['BV', 'BV', 'bv', 'bv']);
    // Each lies in front of the column of its kind, and no two share a place.
    for (const f of [0, BOOK_F]) {
      const places = gametePlaces(f);
      for (const { gamete, at } of places) {
        const near = columns(f).reduce((a, c) =>
          Math.abs(c.x - at[0]) < Math.abs(a.x - at[0]) ? c : a,
        );
        expect(near.gamete).toBe(gamete);
      }
      expect(new Set(places.map((p) => p.at.join())).size).toBe(4);
    }
  });

  it('at the crossover the parts stay where they are and only their owners change', () => {
    const at = (k: number, y: number, t: number, f = BOOK_F): Vec3 =>
      chromatidAt(k, y, t, f, [0, 0, 0]);
    const [left, right] = [1, 2];
    const eps = 1e-6;
    // The upper parts go on as before; the lower parts change hands without moving.
    expect(at(left, LOCUS_B, SWITCH)[0]).toBeCloseTo(at(left, LOCUS_B, SWITCH - eps)[0], 5);
    expect(at(left, LOCUS_V, SWITCH)[0]).toBeCloseTo(-at(left, LOCUS_V, SWITCH - eps)[0], 5);
    expect(at(left, LOCUS_V, SWITCH)[0]).toBeGreaterThan(CHROMATID_R);
    expect(at(right, LOCUS_V, SWITCH)[0]).toBeLessThan(-CHROMATID_R);
    // They pass one in front of the other, never through each other.
    for (let y = -TIP; y <= TIP; y += 0.1)
      for (const t of [SWITCH - eps, SWITCH, TOTAL]) {
        const [a, b] = [at(left, y, t), at(right, y, t)];
        expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(1.8 * CHROMATID_R);
      }
    // Complete linkage: they stay on their own side all along.
    for (let t = 0; t <= TOTAL; t += 0.4)
      for (let y = -TIP; y <= TIP; y += 0.2) {
        expect(at(left, y, t, 0)[0]).toBeLessThan(0);
        expect(at(right, y, t, 0)[0]).toBeGreaterThan(0);
      }
  });

  it('the columns rise to the shares with the gametes, before Fa, whatever the share', () => {
    expect(STEPS.at(-1)?.end).toBe(TOTAL);
    for (const f of [0, 0.005, BOOK_F, 0.5]) {
      const { kit } = testKit();
      const sc = buildLinkageScene(kit, { f, parent: 'female', texts });
      const heights = columns(f).map((c) => c.height);
      for (let t = 0; t <= TOTAL; t += 0.4) {
        sc.setTime(t);
        expectFinite(sc);
        expect(sc.state().crossed).toBe(f > 0 && t >= SWITCH);
        sc.state().shown.forEach((h, i) => {
          expect(h).toBeLessThanOrEqual((heights[i] ?? 0) + 1e-12);
        });
      }
      sc.setTime(STEPS[1].end);
      expect(sc.state().shown).toEqual([0, 0, 0, 0]);
      sc.setTime(STEPS[2].end);
      expect(sc.state().shown).toEqual(heights);
      sc.setTime(TOTAL);
      expect(sc.state().shown).toEqual(heights);
      expect(sc.state().heights).toEqual(heights);
      // The drawn halves of each column are that tall together.
      const halves = kit.scene.getObjectByName('linkage-columns') as THREE.InstancedMesh;
      const m = new THREE.Matrix4();
      const size = new THREE.Vector3();
      heights.forEach((h, i) => {
        let tall = 0;
        for (const j of [2 * i, 2 * i + 1]) {
          halves.getMatrixAt(j, m);
          tall += size.setFromMatrixScale(m).y;
        }
        expect(tall).toBeCloseTo(h, 3);
      });
    }
  });

  it('growing columns always stand in the ratio of the shares; only a full one says its number', () => {
    for (const f of [0, BOOK_F, 0.5]) {
      const { kit } = testKit();
      const sc = buildLinkageScene(kit, { f, parent: 'female', texts });
      const stage = openingStage(sc, VIEW_DIR);
      const heights = columns(f).map((c) => c.height);
      let growing = 0;
      for (let t: number = STEPS[1].end; t <= STEPS[2].end; t += 0.05) {
        sc.setTime(t);
        const { shown } = sc.state();
        const up = (shown[0] ?? 0) / (heights[0] ?? 1);
        shown.forEach((h, i) => {
          expect(h, `column ${String(i)} at ${t.toFixed(2)} s`).toBeCloseTo(
            up * (heights[i] ?? 0),
            12,
          );
        });
        const numbers = stage.names().filter((n) => n.text.endsWith('%')).length;
        expect(numbers, `${t.toFixed(2)} s`).toBe(up < 1 ? 0 : 4);
        if (up > 0 && up < 1) growing++;
      }
      expect(growing).toBeGreaterThan(20);
      kit.dispose();
    }
  });

  it('names lie clear of the chromatids, of each other and inside the picture', () => {
    const english = {
      ...texts,
      crossover: 'crossing over',
      phenotype: (g: Gamete) => PHENOTYPE[g].en,
    };
    for (const [f, words] of [
      [0, texts],
      [BOOK_F, texts],
      [0.5, texts],
      [BOOK_F, english],
    ] as const) {
      const { kit } = testKit();
      const sc = buildLinkageScene(kit, { f, parent: 'female', texts: words });
      const { at, names, width, height } = openingStage(sc, VIEW_DIR);
      const shown = names();
      // Two parents and their cross, four letters, three names per column, the crossover's.
      expect(shown).toHaveLength(3 + 4 + 12 + (f > 0 ? 1 : 0));
      // Both edges of every chromatid, all along it.
      const [x, y, z] = CELL.at;
      const edges = [0, 1, 2, 3].flatMap((k) =>
        Array.from({ length: 53 }, (_, i) =>
          chromatidAt(k, TIP - 0.1 * i, TOTAL, f, [0, 0, 0]),
        ).flatMap((c) =>
          [-CHROMATID_R, CHROMATID_R].map((r) =>
            at(new THREE.Vector3(x + TETRAD_X + c[0] + r, y + c[1], z + c[2])),
          ),
        ),
      );
      shown.forEach((n, i) => {
        expect(
          edges.some((e) => overlap(n, { left: e.x, right: e.x, top: e.y, bottom: e.y })),
          n.text,
        ).toBe(false);
        expect(
          shown.filter((o, j) => j > i && overlap(n, o)).map((o) => o.text),
          n.text,
        ).toEqual([]);
        expect(n.left > 0 && n.right < width && n.top > 0 && n.bottom < height, n.text).toBe(true);
      });
    }
  });

  it('every small cell is named after what it holds: the gamete, then the offspring', () => {
    const { kit } = testKit();
    const texted = (f: number, t: number) => {
      const sc = buildLinkageScene(kit, { f, parent: 'female', texts });
      sc.setTime(t);
      return openingStage(sc, VIEW_DIR)
        .names()
        .map((n) => n.text);
    };
    const gametes = ['BV', 'bv', 'Bv', 'bV'];
    const offspring = gametes.map((g) => `${g}/bv`);
    expect(texted(BOOK_F, STEPS[2].end)).toEqual(expect.arrayContaining(gametes));
    expect(texted(BOOK_F, STEPS[2].end)).not.toContain('Bv/bv');
    kit.scene.clear();
    const end = texted(BOOK_F, TOTAL);
    expect(end).toEqual(expect.arrayContaining(offspring));
    expect(end.filter((n) => gametes.includes(n))).toEqual([]);
    // Complete linkage: a class that never forms has no name until its 0 % is shown.
    kit.scene.clear();
    expect(texted(0, STEPS[1].end)).toContain('BV');
    kit.scene.clear();
    expect(texted(0, STEPS[1].end)).not.toContain('Bv');
  });

  it('an offspring is named once its own gametes are past half-way to each other', () => {
    for (const f of [0, BOOK_F]) {
      const { kit } = testKit();
      const sc = buildLinkageScene(kit, { f, parent: 'female', texts });
      const stage = openingStage(sc, VIEW_DIR);
      const kinds = gametePlaces(f).map((g) => g.gamete);
      for (let t = 7.4; t < 9.4; t += 0.02) {
        sc.setTime(t);
        const shown = stage.names().map((n) => n.text);
        for (const g of new Set(kinds)) {
          const met = kinds.every((o, k) => o !== g || meeting(t, k) > 0.5);
          expect(shown.includes(`${g}/bv`), `${g} at ${t.toFixed(2)} s`).toBe(met);
          expect(shown.includes(g), `${g} at ${t.toFixed(2)} s`).toBe(!met);
        }
      }
      kit.dispose();
    }
  });

  it('the bands of a small chromosome sit round its rod', () => {
    const { kit } = testKit();
    buildLinkageScene(kit, { f: BOOK_F, parent: 'female', texts });
    const matrix = new THREE.Matrix4();
    const at = (name: string, i: number) => {
      (kit.scene.getObjectByName(name) as THREE.InstancedMesh).getMatrixAt(i, matrix);
      return new THREE.Vector3().setFromMatrixPosition(matrix);
    };
    const rod = kit.scene.getObjectByName('linkage-rod-BV') as THREE.InstancedMesh;
    const p = rod.geometry.getAttribute('position');
    // Rod 0 is the BV gamete; its bands are 8 and 9.
    for (const band of [8, 9]) {
      const d = at('linkage-band', band).sub(at(rod.name, 0));
      const near = Array.from({ length: p.count }, (_, i) => i).filter(
        (i) => Math.abs(p.getY(i) - d.y) < 0.04,
      );
      const xs = near.map((i) => p.getX(i));
      expect(near.length).toBeGreaterThan(0);
      expect(d.x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 2);
    }
  });

  it('the Fa flies stand on their columns with all six feet', () => {
    const { kit } = testKit();
    buildLinkageScene(kit, { f: 0.5, parent: 'female', texts });
    const matrix = new THREE.Matrix4();
    const v = new THREE.Vector3();
    let standing = 0;
    kit.scene.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh) || o.name !== 'fly-body') return;
      const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, matrix);
        const [x, , z] = v.setFromMatrixPosition(matrix).toArray();
        if (z !== 0) continue; // a parent, on the desk
        standing++;
        expect(Object.values(COLUMN_X)).toContain(Math.round(x * 100) / 100);
        for (let k = 0; k < p.count; k++) {
          if (p.getY(k) > 0.06) continue;
          v.fromBufferAttribute(p, k).applyMatrix4(matrix);
          expect(Math.abs(v.x - x)).toBeLessThan(COLUMN_W / 2 - 0.04);
          expect(Math.abs(v.z)).toBeLessThan(COLUMN_W / 2 - 0.04);
        }
      }
    });
    expect(standing).toBe(4);
  });

  it('stays light at Medium', () => {
    const { kit } = testKit('medium');
    const cost = drawCost(buildLinkageScene(kit, { f: BOOK_F, parent: 'female', texts }));
    expect(cost.calls).toBeLessThanOrEqual(40);
    expect(cost.triangles).toBeLessThanOrEqual(60_000);
  });

  it('builds with and without crossing over, and frees everything', () => {
    for (const f of [0, 0.17]) {
      const { kit, track, start } = testKit();
      const sc = buildLinkageScene(kit, { f, parent: f > 0 ? 'female' : 'male', texts });
      expect(sc.state().crossover).toBe(f > 0);
      const ring = kit.scene.getObjectByName('linkage-crossover');
      expect(ring !== undefined).toBe(f > 0);
      // In front of the chromatids, also of the one that crosses in front: nothing hides it.
      const front = CELL.at[2] + chromatidAt(1, CROSS_Y, TOTAL, f, [0, 0, 0])[2] + CHROMATID_R;
      if (ring) expect(ring.position.z).toBeGreaterThan(front);
      expectAllFreed(kit, track, start);
    }
  });
});
