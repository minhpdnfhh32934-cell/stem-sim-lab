import { describe, expect, it } from 'vitest';
import { loadScene, lessonSims } from '@/physics/registry';
import { TwinDropEngine } from './engine';
import { checkTwinDrop, solveTwinDrop } from './model';
import { twinDrop } from './scenes';
import { TWIN_DROP_DEFAULTS } from './variants';

describe('twinDrop', () => {
  it('gives an exactly zero gap at equal heights and does not use mass', () => {
    const equal = solveTwinDrop({ h1: 4, h2: 4, m1: 4, m2: 7, g: 9.8 });
    const changedMass = solveTwinDrop({ h1: 4, h2: 4, m1: 0.01, m2: 20, g: 9.8 });
    expect(equal.arrivalGap).toBe(0);
    expect(equal.t1).toBe(equal.t2);
    expect(changedMass.t1).toBe(equal.t1);
    expect(changedMass.t2).toBe(equal.t2);
    expect(changedMass.impactSpeed2).toBe(equal.impactSpeed2);
    const numeric = checkTwinDrop({ h1: 4, h2: 4, m1: 4, m2: 7, g: 9.8 });
    expect(numeric.t1).toBeCloseTo(equal.t1, 9);
    expect(numeric.t2).toBeCloseTo(equal.t2, 9);
  });

  it('checks both impacts and speeds with independent DOPRI5 event integration', () => {
    for (const g of [9.8, 9.81, 10]) {
      const input = { ...TWIN_DROP_DEFAULTS, g };
      const exact = solveTwinDrop(input);
      const numeric = checkTwinDrop(input);
      expect(numeric.t1).toBeCloseTo(exact.t1, 9);
      expect(numeric.t2).toBeCloseTo(exact.t2, 9);
      expect(numeric.impactSpeed1).toBeCloseTo(exact.impactSpeed1, 9);
      expect(numeric.impactSpeed2).toBeCloseTo(exact.impactSpeed2, 9);
    }
  });

  it('handles the smallest equal-height inputs without a zero denominator or missing event', () => {
    const input = { h1: 0.1, h2: 0.1, m1: 0.01, m2: 0.01, g: 10 };
    const exact = solveTwinDrop(input);
    const numeric = checkTwinDrop(input);
    expect(exact.arrivalGap).toBe(0);
    expect(numeric.t1).toBeGreaterThan(0);
    expect(numeric.t1).toBeCloseTo(numeric.t2, 10);
    expect(Object.values(exact).every(Number.isFinite)).toBe(true);
    expect(Object.values(numeric).every(Number.isFinite)).toBe(true);
  });

  it('keeps both picked bodies and trails at their separately sized drawn centres', () => {
    const p = { ...TWIN_DROP_DEFAULTS };
    const state = new Float64Array([1.25, 0, 2.5, 0, 0, 0]);
    for (const [index, body] of twinDrop.bodies.entries()) {
      const center = body.position(state, p);
      expect(center.y).toBe((index === 0 ? 1.25 : 2.5) + body.radius(p));
      expect(twinDrop.trail?.(state, p)[index]).toEqual(center);
    }
    state[0] = -0.01;
    const grounded = twinDrop.bodies[0]!.position(state, p);
    expect(grounded.y).toBe(twinDrop.bodies[0]!.radius(p));
    expect(twinDrop.trail?.(state, p)[0]).toEqual(grounded);
  });

  it('the object panel never shows a speed between the fall and the rest after it', () => {
    // The runtime blends the frames before and after the landing inside one engine step.
    const blended = new Float64Array([0.02, 5.58, 4, 8.84, 0.37, 0]);
    const p = { ...TWIN_DROP_DEFAULTS };
    const speed = twinDrop.bodies[0]!.properties?.(blended, p)[0];
    expect(speed?.label.en).toBe('Speed at landing');
    expect(speed?.value).toBe(solveTwinDrop(p).impactSpeed1);
  });

  it('keeps the first landed shot on the ground while the later fall continues, then finishes', () => {
    const params = { h1: 4, h2: 8, m1: 4, m2: 7, g: 9.81 };
    const exact = solveTwinDrop(params);
    const engine = new TwinDropEngine();
    engine.reset(params);
    while (engine.time() < exact.t1 + 0.25) engine.step();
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

  it('does not report an impact while either shot is still above the ground', () => {
    const params = { h1: 0.1, h2: 0.4, m1: 0.01, m2: 0.01, g: 9.81 };
    const { t1 } = solveTwinDrop(params);
    const engine = new TwinDropEngine();
    engine.reset(params);
    while (engine.time() + engine.dt < t1) engine.step();

    const before = new Float64Array(engine.stateSize);
    engine.readState(before);
    expect(engine.time()).toBeLessThan(t1);
    expect(before[0]).toBeGreaterThan(0);
    expect(before[4]).toBe(0);

    engine.step();
    const atLanding = new Float64Array(engine.stateSize);
    engine.readState(atLanding);
    expect(engine.time()).toBeGreaterThanOrEqual(t1);
    expect(atLanding[0]).toBe(0);
    expect(atLanding[4]).toBe(1);
  });

  it("shows each landed shot's model impact speed in its object panel", () => {
    const params = { ...TWIN_DROP_DEFAULTS };
    const solved = solveTwinDrop(params);
    const state = new Float64Array([0, 0, 0, 0, 1, 1]);
    const properties1 = twinDrop.bodies[0]?.properties?.(state, params);
    const properties2 = twinDrop.bodies[1]?.properties?.(state, params);
    expect(properties1?.[0]?.value).toBe(solved.impactSpeed1);
    expect(properties2?.[0]?.value).toBe(solved.impactSpeed2);
  });

  it('uses DOPRI5 checks, exposes shot 1/2, and keeps pending model assumptions', async () => {
    const params = { ...TWIN_DROP_DEFAULTS };
    const solved = solveTwinDrop(params);
    const checked = checkTwinDrop(params);
    const answers = twinDrop.solve(params, 'en').answers;
    // Which one lands first is said in words, with its mass; from one height, neither does.
    const words = (p: object) =>
      twinDrop.solve({ ...params, ...p }, 'en').answers.find((a) => a.id === 'arrival_gap')?.label
        .en;
    expect(words({})).toBe('Shot 1 (4 kg) lands first, earlier by');
    expect(words({ h1: 9 })).toBe('Shot 2 (7 kg) lands first, earlier by');
    expect(words({ h1: 8 })).toContain('Both land together');
    expect(answers.find((answer) => answer.id === 't1')?.value).toBe(solved.t1);
    expect(answers.find((answer) => answer.id === 't1')?.check).toBe(checked.t1);
    expect(answers.find((answer) => answer.id === 't2')?.value).toBe(solved.t2);
    expect(answers.find((answer) => answer.id === 't2')?.check).toBe(checked.t2);
    expect(answers.find((answer) => answer.id === 'arrival_gap')?.value).toBe(solved.arrivalGap);
    expect(answers.find((answer) => answer.id === 'arrival_gap')?.check).toBe(
      Math.abs(checked.t1 - checked.t2),
    );
    expect(answers.find((answer) => answer.id === 'arrival_signed_gap')?.value).toBe(
      solved.t2 - solved.t1,
    );
    expect(answers.find((answer) => answer.id === 'arrival_signed_gap')?.check).toBe(
      checked.t2 - checked.t1,
    );
    expect(twinDrop.scienceCard(params).reviewStatus).toBe('pending');
    expect(twinDrop.title).toEqual({ vi: 'Hai quả tạ rơi', en: 'Two shots dropped' });
    expect((await loadScene('twinDrop')).engineId).toBe('phys.twinDrop');
    expect(lessonSims('freeFall').map((scene) => scene.id)).toContain('twinDrop');
  });

  it('never writes a difference of rounded numbers next to a result they do not make', () => {
    for (const change of [
      { h1: 81.1, h2: 81.2, g: 1.62 },
      { h1: 4, h2: 8 },
    ])
      for (const step of twinDrop.solve({ ...twinDrop.defaults, ...change }, 'vi').steps)
        expect(step.tex ?? '', step.text.vi).not.toMatch(
          /\d - \d[\d{},.]*\|? = |- \\sqrt\{\\frac\{2\\cdot/,
        );
  });
});
