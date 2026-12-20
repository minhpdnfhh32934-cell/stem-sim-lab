import { describe, expect, it } from 'vitest';
import { loadScene, lessonSims } from '@/physics/registry';
import { TwinDropEngine } from './engine';
import { checkTwinDrop, solveTwinDrop } from './model';
import { twinDrop } from './scenes';

describe('twinDrop', () => {
  it('gives an exactly zero gap at equal heights and does not use mass', () => {
    const equal = solveTwinDrop({ hA: 8, hB: 8, mA: 1, mB: 2, g: 9.8 });
    const changedMass = solveTwinDrop({ hA: 8, hB: 8, mA: 1, mB: 20, g: 9.8 });
    expect(equal.arrivalGap).toBe(0);
    expect(equal.tA).toBe(equal.tB);
    expect(changedMass.tA).toBe(equal.tA);
    expect(changedMass.tB).toBe(equal.tB);
    expect(changedMass.impactSpeedB).toBe(equal.impactSpeedB);
  });

  it('checks both impacts and speeds against DOPRI5 on a shared clock', () => {
    for (const g of [9.8, 9.81, 10]) {
      const input = { hA: 8, hB: 15, mA: 1, mB: 2, g };
      const exact = solveTwinDrop(input);
      const numeric = checkTwinDrop(input);
      expect(numeric.tA).toBeCloseTo(exact.tA, 9);
      expect(numeric.tB).toBeCloseTo(exact.tB, 9);
      expect(numeric.impactSpeedA).toBeCloseTo(exact.impactSpeedA, 9);
      expect(numeric.impactSpeedB).toBeCloseTo(exact.impactSpeedB, 9);
    }
  });

  it('keeps the first landed sphere on the ground while the later fall continues, then finishes', () => {
    const params = { hA: 8, hB: 15, mA: 1, mB: 2, g: 9.81 };
    const exact = solveTwinDrop(params);
    const engine = new TwinDropEngine();
    engine.reset(params);
    while (engine.time() < exact.tA + 0.25) engine.step();
    const middle = new Float64Array(engine.stateSize);
    engine.readState(middle);
    expect(middle[0]).toBe(0);
    expect(middle[4]).toBe(1);
    expect(middle[2]).toBeGreaterThan(0);
    expect(middle[5]).toBe(0);
    while (!engine.finished()) engine.step();
    const end = new Float64Array(engine.stateSize);
    engine.readState(end);
    expect(engine.time()).toBe(exact.laterLanding);
    expect(engine.finished()).toBe(true);
    expect(end[0]).toBe(0);
    expect(end[2]).toBe(0);
    expect(end[4]).toBe(1);
    expect(end[5]).toBe(1);
  });

  it('uses solve results and discloses its pending model assumptions', async () => {
    const params = { hA: 8, hB: 15, mA: 1, mB: 2, g: 9.81 };
    const solved = solveTwinDrop(params);
    const answers = twinDrop.solve(params, 'en').answers;
    expect(answers.find((answer) => answer.id === 'tA')?.value).toBe(solved.tA);
    expect(answers.find((answer) => answer.id === 'tB')?.value).toBe(solved.tB);
    expect(answers.find((answer) => answer.id === 'arrival_gap')?.value).toBe(solved.arrivalGap);
    expect(twinDrop.scienceCard(params).reviewStatus).toBe('pending');
    expect((await loadScene('twinDrop')).engineId).toBe('phys.twinDrop');
    expect(lessonSims('freeFall').map((scene) => scene.id)).toContain('twinDrop');
  });
});
