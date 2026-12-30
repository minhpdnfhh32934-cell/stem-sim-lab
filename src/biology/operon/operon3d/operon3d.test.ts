import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { storySeconds } from '@/biology/view3d/primitives/story';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { STRUCTURAL_GENES, operon, type OperonInput } from '../model';
import {
  BASE_PAIRS,
  GENES,
  MRNA_BASES,
  REGIONS,
  middle,
  momentAt,
  mrnaLength,
  mrnaPoint,
  newMoment,
  placement,
  region,
  regionOfPair,
  storyOf,
  type Vec3,
} from './layout';
import { buildOperonScene } from './scene';

const texts = {
  lacI: 'I',
  operon: 'lac',
  repressor: 'R',
  polymerase: 'pol',
  allolactose: 'al',
  lactose: 'lac',
  mrna: 'mRNA',
  broken: 'x',
};
const ALL: OperonInput[] = [];
for (const lactose of [false, true])
  for (const lacI of ['normal', 'broken'] as const)
    for (const operator of ['normal', 'broken'] as const) ALL.push({ lactose, lacI, operator });

describe('lac operon 3D', () => {
  it('the regions in the book’s order, end to end', () => {
    expect(REGIONS.map((r) => r.id)).toEqual(['lacI', 'gap', 'P', 'O', 'lacZ', 'lacY', 'lacA']);
    REGIONS.forEach((r, i) => {
      expect(r.to).toBeGreaterThan(r.from);
      if (i > 0) expect(r.from).toBe(REGIONS[i - 1]?.to);
    });
  });

  it('every input: what is bound, free or transcribed is the model’s', () => {
    for (const input of ALL) {
      const r = operon(input);
      const p = placement(input, r);
      expect(p.repressor === null).toBe(input.lacI === 'broken');
      expect(p.repressor?.onOperator ?? false).toBe(r.repressorOnOperator);
      if (p.repressor?.onOperator) expect(p.repressor.at[0]).toBe(middle('O'));
      expect(p.allolactoseBound).toBe(r.allolactoseOnRepressor && input.lacI === 'normal');
      expect(p.lactoseFree > 0).toBe(input.lactose);
      expect(p.polymerase.onGenes).toBe(r.transcribed);
      const x = p.polymerase.at[0];
      if (r.transcribed) expect(x).toBeGreaterThanOrEqual(region('lacZ').from);
      else expect(x).toBe(middle('P'));
      expect(p.mrna).toBe(r.transcribed);
      expect(p.broken.includes('lacI')).toBe(input.lacI === 'broken');
      expect(p.broken.includes('O')).toBe(input.operator === 'broken');
    }
  });

  it('every drawn base pair belongs to one region; the genes are the model’s', () => {
    for (const r of REGIONS)
      for (let i = r.first; i < r.last; i++) expect(regionOfPair(i)).toBe(r.id);
    expect(REGIONS.at(-1)?.last).toBe(BASE_PAIRS);
    expect(GENES).toEqual(['lacZ', 'lacY', 'lacA']);
  });

  it('every input: the story never shows more than the model allows, and ends on its result', () => {
    const m = newMoment();
    for (const input of ALL) {
      const r = operon(input);
      const p = placement(input, r);
      const steps = storyOf(r);
      const end = storySeconds(steps);
      let last = 0;
      for (let k = 0; k <= 200; k++) {
        momentAt(steps, r, (end * k) / 200, m);
        const made = mrnaLength(m.transcribedTo);
        // Transcription only goes forward, and only when the model says so.
        expect(made).toBeGreaterThanOrEqual(last);
        last = made;
        if (!r.transcribed) {
          expect(made).toBe(0);
          expect(m.enzymes).toEqual([0, 0, 0]);
          expect(m.pol.bubble).toBe(0);
          expect(m.pol.x).toBeLessThan(region('O').from);
        }
        // No enzyme before its mRNA is complete.
        if (m.enzymes.some((e) => e > 0)) expect(made).toBe(mrnaLength(p.polymerase.at[0]));
        expect(m.allolactose).toBe(r.allolactoseOnRepressor);
        if (!r.allolactoseOnRepressor) expect(m.docked).toBe(0);
        for (const v of [m.rep.x, m.rep.y, m.rep.z, m.rep.open, m.pol.x, m.pol.y, m.pol.z])
          expect(Number.isFinite(v)).toBe(true);
      }
      if (p.repressor)
        [m.rep.x, m.rep.y, m.rep.z].forEach((v, i) => {
          expect(v).toBeCloseTo(p.repressor?.at[i] ?? NaN, 9);
        });
      expect(m.pol.x).toBeCloseTo(p.polymerase.at[0], 9);
      expect(m.pol.y).toBeCloseTo(p.polymerase.at[1], 9);
      expect(last > 0).toBe(p.mrna);
      expect(m.docked).toBe(p.allolactoseBound ? 1 : 0);
      expect(p.enzymes).toEqual(r.transcribed ? STRUCTURAL_GENES.map((g) => g.enzyme) : []);
      expect(m.enzymes).toEqual(r.transcribed ? [1, 1, 1] : [0, 0, 0]);
    }
  });

  it('the repressor holds O until allolactose is on it', () => {
    const r = operon({ lactose: true, lacI: 'normal', operator: 'normal' });
    const steps = storyOf(r);
    const m = newMoment();
    momentAt(steps, r, 0, m);
    expect(m.rep.x).toBeCloseTo(middle('O'), 9);
    expect(m.docked).toBe(0);
    for (let t = 0; t <= storySeconds(steps); t += 0.05) {
      momentAt(steps, r, t, m);
      if (m.rep.x < middle('O') - 1e-6) expect(m.docked).toBe(1);
    }
  });

  it('the repressor’s arms never pass through the polymerase', () => {
    const v = new THREE.Vector3();
    for (const input of ALL.filter((i) => i.lacI === 'normal')) {
      const { kit } = testKit();
      const sc = buildOperonScene(kit, { input, result: operon(input), texts });
      const rep = kit.scene.getObjectByName('operon-repressor');
      const pol = kit.scene.getObjectByName('operon-polymerase');
      // Both are there to be measured, the polymerase drawn all along.
      expect(rep?.children).toHaveLength(2);
      expect(pol).toBeDefined();
      const end = storySeconds(storyOf(operon(input)));
      let deepest = Infinity;
      for (let t = 0; t <= end; t += 0.1) {
        sc.setTime?.(t);
        kit.scene.updateMatrixWorld();
        expect(pol?.visible).toBe(true);
        for (const half of rep?.children ?? []) {
          const at = (half as THREE.Mesh).geometry.getAttribute('position');
          for (let i = 0; i < at.count; i += 3) {
            v.fromBufferAttribute(at, i).applyMatrix4(half.matrixWorld);
            // In the polymerase's own frame it is a ball of radius 1 (± 12 % of lumps).
            if (pol) deepest = Math.min(deepest, pol.worldToLocal(v).length());
          }
        }
      }
      expect(deepest, JSON.stringify(input)).toBeGreaterThan(0.95);
      expect(deepest).toBeLessThan(Infinity);
      kit.dispose();
    }
  });

  it('every mRNA base reported is drawn, the first one too; the backbone from the second', () => {
    const { kit } = testKit();
    const input: OperonInput = { lactose: false, lacI: 'broken', operator: 'normal' };
    const sc = buildOperonScene(kit, { input, result: operon(input), texts });
    const bases = kit.scene.getObjectByName('operon-mrna-bases') as THREE.InstancedMesh;
    const backbone = kit.scene.getObjectByName('operon-mrna');
    const seen = new Set<number>();
    for (let t = 0; t <= storySeconds(storyOf(operon(input))); t += 0.02) {
      sc.setTime?.(t);
      const made = sc.state().now.mrnaBases;
      seen.add(made);
      expect(bases.count, `${t.toFixed(2)} s`).toBe(made);
      expect(backbone?.visible, `${t.toFixed(2)} s`).toBe(made >= 2);
    }
    expect([...seen]).toEqual(Array.from({ length: MRNA_BASES + 1 }, (_, k) => k));
    kit.dispose();
  });

  it('the mRNA leaves the DNA at the polymerase and lies over the gene it copies', () => {
    const p: Vec3 = [0, 0, 0];
    const x = region('lacA').to;
    for (let k = 0; k < MRNA_BASES; k++) {
      mrnaPoint(k, x, p);
      const g = REGIONS.find((r) => p[0] >= r.from && p[0] < r.to);
      expect(GENES).toContain(g?.id);
    }
    mrnaPoint(0, x, p);
    expect(p[1]).toBeGreaterThan(2);
  });

  it('stays within the budget of an integrated card at Medium', () => {
    const { kit } = testKit('medium');
    const input: OperonInput = { lactose: true, lacI: 'normal', operator: 'normal' };
    buildOperonScene(kit, { input, result: operon(input), texts });
    const { calls, triangles } = drawStats(kit.scene);
    expect(calls).toBeLessThanOrEqual(60);
    expect(triangles).toBeLessThanOrEqual(60000);
    kit.dispose();
  });

  it('the scene for each input, and frees everything', () => {
    for (const input of ALL) {
      const { kit, track, start } = testKit();
      const sc = buildOperonScene(kit, { input, result: operon(input), texts });
      const r = operon(input);
      // The outcome is reported at every moment of the story; `now` is what is on screen.
      sc.setTime?.(0);
      expect(sc.state().now.mrnaBases).toBe(0);
      sc.setTime?.(storySeconds(storyOf(r)));
      expect(sc.state().now.enzymes).toBe(r.transcribed ? 3 : 0);
      expect(sc.state().polymeraseOnGenes).toBe(r.transcribed);
      expect(kit.scene.getObjectByName('operon-repressor') === undefined).toBe(
        input.lacI === 'broken',
      );
      expect(kit.scene.getObjectByName('operon-mrna') !== undefined).toBe(r.transcribed);
      expectAllFreed(kit, track, start);
    }
  });
});
