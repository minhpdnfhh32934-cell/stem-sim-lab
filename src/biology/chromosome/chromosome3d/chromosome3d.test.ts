import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { storySeconds } from '@/biology/view3d/primitives/story';
import { drawStats } from '@/ui/three/drawStats';
import { STRUCTURES, structureChange } from '../model';
import { newPose, orderNow, placePiece, planOf, rest, stepsAt, storyOf } from './change';
import { ROW_AFTER, structure3d } from './layout';
import { buildChromosomeScene } from './scene';

const texts = {
  before: 'B',
  after: 'A',
  centromere: 'c',
  lost: 'l',
  copy: 'r',
  turned: 'i',
  moved: 'm',
};
const linksOf = (s: (typeof STRUCTURES)[number], g: string) =>
  structure3d(s).links.filter((l) => l.gene === g).length;

describe('chromosome mutations 3D', () => {
  it('the beads are the book’s letters, before and after', () => {
    for (const s of STRUCTURES) {
      const d = structure3d(s);
      const { before, after } = structureChange(s);
      expect(d.top.map((b) => b.gene).join('')).toBe(before.join(''));
      expect(d.bottom.map((b) => b.gene).join('')).toBe(after.join(''));
    }
  });

  it('links: a deleted gene has none, a duplicated one two, an inversion crosses', () => {
    // Hình 12.1: abcdefg → abcg (def lost), abcdefdefg (def twice), abcfedg (def turned).
    for (const g of ['d', 'e', 'f']) expect(linksOf('deletion', g)).toBe(0);
    for (const g of ['d', 'e', 'f']) expect(linksOf('duplication', g)).toBe(2);
    const inv = structure3d('inversion').links;
    const d = inv.find((l) => l.gene === 'd');
    const f = inv.find((l) => l.gene === 'f');
    // d is left of f before and right of it after: their links cross.
    expect((d?.from[0] ?? 0) < (f?.from[0] ?? 0)).toBe(true);
    expect((d?.to[0] ?? 0) > (f?.to[0] ?? 0)).toBe(true);
  });

  it('a translocation links genes across chromosomes and marks them new, as the 2D does', () => {
    const d = structure3d('translocation');
    const moved = d.links.filter((l) => {
      const from = d.top.find((b) => b.at === l.from);
      const to = d.bottom.find((b) => b.at === l.to);
      return from?.chrom !== to?.chrom;
    });
    // 123defg + abc456: 1, 2, 3 and a, b, c changed chromosome, as in Hình 12.1.
    expect(moved.map((l) => l.gene).sort()).toEqual(['1', '2', '3', 'a', 'b', 'c']);
    expect(
      d.bottom
        .filter((b) => b.isNew)
        .map((b) => b.gene)
        .sort(),
    ).toEqual(['1', '2', '3', 'a', 'b', 'c']);
  });

  it('the change starts as the original and ends as the model’s result, letter by letter', () => {
    for (const s of STRUCTURES) {
      const plan = planOf(s);
      const d = structure3d(s);
      const { before, after } = structureChange(s);
      const start = orderNow(plan, [0, 0, 0, 0]);
      // A copy starts inside its original: the same letters, each seen once.
      expect([...new Set(start)].join('')).toBe(before.join(''));
      expect(orderNow(plan, [1, 1, 1, 1])).toBe(after.join(''));
      const pose = newPose();
      const goal = newPose();
      const kept = plan.pieces.filter((p) => p.gene !== null && p.role !== 'lost');
      expect(kept).toHaveLength(d.bottom.length);
      kept.forEach((p, i) => {
        placePiece(p, s, [1, 1, 1, 1], pose);
        rest(d.bottom[i]?.at[0] ?? NaN, ROW_AFTER, goal);
        expect(p.gene).toBe(d.bottom[i]?.gene);
        for (const k of ['x', 'y', 'z', 'yaw', 'scale', 'fade'] as const)
          expect(pose[k], `${s} ${p.gene ?? ''} ${k}`).toBeCloseTo(goal[k], 9);
        expect(Math.cos(pose.turn - goal.turn)).toBeCloseTo(p.role === 'turned' ? -1 : 1, 9);
      });
    }
  });

  it('only the genes the model changes leave the row, and every chromosome keeps one centromere', () => {
    const moved = (s: (typeof STRUCTURES)[number]) =>
      planOf(s)
        .pieces.filter((p) => p.gene !== null && p.role !== 'still')
        .map((p) => `${p.role}:${p.gene ?? ''}`);
    expect(moved('deletion')).toEqual(['lost:d', 'lost:e', 'lost:f']);
    expect(moved('duplication')).toEqual(['copy:d', 'copy:e', 'copy:f']);
    expect(moved('inversion')).toEqual(['turned:f', 'turned:e', 'turned:d']);
    expect(moved('translocation').sort()).toEqual(
      ['1', '2', '3', 'a', 'b', 'c'].map((g) => `moved:${g}`),
    );
    // Breaks: on both sides of a lost or turned piece, one per chromosome when two exchange.
    expect(STRUCTURES.map((s) => planOf(s).cuts.length)).toEqual([2, 1, 2, 2]);
    for (const s of STRUCTURES) {
      const waists = planOf(s).pieces.filter((p) => p.gene === null);
      expect(waists).toHaveLength(structureChange(s).after.length);
    }
  });

  it('a segment moves as one stiff body, in finite steps, and never jumps', () => {
    for (const s of STRUCTURES) {
      const plan = planOf(s);
      const steps = storyOf(plan);
      const end = storySeconds(steps);
      const u = [0, 0, 0, 0];
      const pose = newPose();
      const last = plan.pieces.map(() => ({ x: NaN, y: NaN, z: NaN }));
      for (let k = 0; k <= 400; k++) {
        stepsAt(steps, (end * k) / 400, u);
        plan.pieces.forEach((p, i) => {
          placePiece(p, s, u, pose);
          const l = last[i];
          if (!l) return;
          expect(Object.values(pose).every(Number.isFinite)).toBe(true);
          if (k > 0)
            expect(Math.hypot(pose.x - l.x, pose.y - l.y, pose.z - l.z)).toBeLessThan(0.25);
          Object.assign(l, { x: pose.x, y: pose.y, z: pose.z });
        });
      }
    }
  });

  it('stays within the budget of an integrated card at Medium', () => {
    for (const s of STRUCTURES) {
      const { kit } = testKit('medium');
      buildChromosomeScene(kit, { structure: s, texts });
      const { calls, triangles } = drawStats(kit.scene);
      expect(calls).toBeLessThanOrEqual(60);
      expect(triangles).toBeLessThanOrEqual(60000);
      kit.dispose();
    }
  });

  it('builds every mutation and frees everything', () => {
    for (const s of STRUCTURES) {
      const { kit, track, start } = testKit();
      const sc = buildChromosomeScene(kit, { structure: s, texts });
      // The result is reported at every moment; `now` is what is on screen.
      sc.setTime?.(0);
      expect(sc.state().now.linked).toBe(0);
      expect(sc.state().after).toEqual(structureChange(s).after);
      sc.setTime?.(Infinity);
      expect(sc.state().now.order).toBe(structureChange(s).after.join(''));
      expect(sc.state().links).toBe(structure3d(s).links.length);
      expectAllFreed(kit, track, start);
    }
  });
});
