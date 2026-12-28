import { describe, expect, it } from 'vitest';
import { EngineRunner } from '@/core/sim/runner';
import { drawn, meet } from '../field/testing';
import { CP, CapacitorEngine } from './engine';
import {
  BANK_DEFAULTS,
  MODE,
  bankCharge,
  bankEnergy,
  bankInput,
  equivalent,
  integratedEnergy,
  overRated,
  parts,
  solvedCharge,
} from './model';
import { capacitor } from './scenes';

const uF = 1e-6;

describe('capacitors (VL11 Bài 21)', () => {
  it('the worked example of tr. 86–87: 2, 3, 4 µF → 12/13 µF in series, 9 µF in parallel', () => {
    const series = bankInput({ ...BANK_DEFAULTS });
    expect(equivalent(series) / uF).toBeCloseTo(12 / 13, 12);
    const parallel = bankInput({ ...BANK_DEFAULTS, mode: MODE.parallel });
    expect(equivalent(parallel) / uF).toBeCloseTo(9, 12);
  });

  it('question 1 of tr. 85: 2 µF at 36 V holds 72 µC; at its 200 V rating, 400 µC', () => {
    const one = bankInput({ mode: MODE.single, C1: 2 * uF, U: 36 });
    expect(bankCharge(one) / uF).toBeCloseTo(72, 9);
    expect(bankCharge(bankInput({ mode: MODE.single, C1: 2 * uF, U: 200 })) / uF).toBeCloseTo(
      400,
      9,
    );
  });

  it('the question of tr. 88: energy at the rating, 2 µF – 450 V and 2,5 µF – 350 V', () => {
    expect(bankEnergy(bankInput({ mode: MODE.single, C1: 2 * uF, U: 450 }))).toBeCloseTo(
      0.2025,
      12,
    );
    expect(bankEnergy(bankInput({ mode: MODE.single, C1: 2.5 * uF, U: 350 }))).toBeCloseTo(
      0.153125,
      12,
    );
  });

  it('series: same charge, voltages add up to U; parallel: same voltage, charges add up', () => {
    const s = bankInput({ ...BANK_DEFAULTS, U: 26 });
    const ps = parts(s);
    for (const part of ps) expect(part.Q).toBeCloseTo(bankCharge(s), 18);
    expect(ps.reduce((sum, part) => sum + part.U, 0)).toBeCloseTo(26, 10);
    const p = bankInput({ ...BANK_DEFAULTS, mode: MODE.parallel, U: 26 });
    const pp = parts(p);
    for (const part of pp) expect(part.U).toBe(26);
    expect(pp.reduce((sum, part) => sum + part.Q, 0)).toBeCloseTo(bankCharge(p), 18);
    // W = Σ Wᵢ in both.
    for (const b of [s, p])
      expect(parts(b).reduce((sum, x) => sum + x.W, 0)).toBeCloseTo(bankEnergy(b), 15);
  });

  it('independent checks: bisection charge and the DOPRI5 area under U(q)', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const count of [2, 3]) {
        const b = bankInput({ ...BANK_DEFAULTS, mode, count, U: 123 });
        expect(Math.abs(solvedCharge(b) / bankCharge(b) - 1)).toBeLessThan(1e-12);
        expect(Math.abs(integratedEnergy(b) / bankEnergy(b) - 1)).toBeLessThan(1e-10);
      }
  });

  it('a capacitor above its rating is reported', () => {
    expect(
      overRated(
        bankInput({ mode: MODE.series, count: 2, C1: 1 * uF, C2: 10 * uF, U: 300, Umax: 200 }),
      ),
    ).toEqual([1]);
    expect(overRated(bankInput({ ...BANK_DEFAULTS }))).toEqual([]);
    const notes =
      capacitor.solve({ mode: MODE.single, C1: 2 * uF, U: 250, Umax: 200 }, 'vi').notes ?? [];
    expect(notes.some((n) => n.vi.includes('đánh thủng'))).toBe(true);
  });

  it('the engine charges steadily: U = q/C and W = q²/2C at every step', () => {
    const p = { ...BANK_DEFAULTS };
    const b = bankInput(p);
    const C = equivalent(b);
    const e = new CapacitorEngine();
    e.reset(p);
    const r = new EngineRunner(e, 1000);
    const out = new Float64Array(e.stateSize);
    for (let i = 0; i < 320; i++) {
      const f = r.frame(1 / 60, 1);
      if ('code' in f) throw new Error(f.code);
      e.readState(out);
      const q = out[CP.q] ?? 0;
      expect(out[CP.U]).toBeCloseTo(q / C, 9);
      expect(out[CP.W]).toBeCloseTo((q * q) / (2 * C), 15);
      expect((out[CP.U1] ?? 0) + (out[CP.U2] ?? 0) + (out[CP.U3] ?? 0)).toBeCloseTo(
        out[CP.U] ?? 0,
        9,
      );
    }
    expect(out[CP.q]).toBeCloseTo(bankCharge(b), 15);
    expect(e.finished()).toBe(true);
  });

  it('a source of U < 0 is refused for its voltage, a negative capacitance for itself', () => {
    const said = (p: Record<string, number>) =>
      capacitor.validate?.({ ...BANK_DEFAULTS, ...p }).map((m) => `${m.vi} ${m.en}`) ?? [];
    expect(said({ U: -5 })).toHaveLength(1);
    expect(said({ U: -5 })[0]).toMatch(/Hiệu điện thế.*[Vv]oltage/);
    expect(said({ U: -5 })[0]).not.toMatch(/[Đđ]iện dung|apacitance/);
    expect(said({ C1: -1 * uF })).toHaveLength(1);
    expect(said({ C1: -1 * uF })[0]).toMatch(/Điện dung.*apacitance/);
  });
});

describe('capacitor picture (2D)', () => {
  const at = (p: Record<string, number>, seconds: number) => {
    const e = new CapacitorEngine();
    e.reset(p);
    for (let i = 0; i < seconds * 60; i++) e.step();
    const s = new Float64Array(e.stateSize);
    e.readState(s);
    return s;
  };

  it('the source shows the voltage reached, so U = U₁ + U₂ + U₃ on the picture', () => {
    const p = { ...capacitor.defaults };
    const half = drawn(capacitor, p, at(p, 2)).texts.map((t) => t.text);
    expect(half).toContain('U = 18 V');
    expect(half.some((t) => t.includes('Vẽ chậm') && t.includes('36 V'))).toBe(true);
    const end = drawn(capacitor, p, at(p, 5)).texts.map((t) => t.text);
    expect(end).toContain('U = 36 V');
    expect(end.some((t) => t.includes('Vẽ chậm'))).toBe(false);
  });

  it('the signs stand between the plates, evenly about their middle', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel]) {
      const p = { ...capacitor.defaults, mode };
      for (const t of [2, 5]) {
        const { marks, texts } = drawn(capacitor, p, at(p, t));
        const upright = mode !== MODE.parallel;
        for (const [sign, colour] of [
          ['+', 'acceleration'],
          ['−', 'velocity'],
        ] as const) {
          const signs = texts.filter((x) => x.text === sign && x.color === colour).slice(1);
          expect(signs.length).toBeGreaterThan(0);
          const other = colour === 'velocity' ? 'acceleration' : 'velocity';
          for (const s of signs) {
            const [cx, cy] = [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2];
            const near = (c: string) =>
              Math.min(
                ...marks
                  .filter((m) => m.op === 'stroke' && m.color === c)
                  .map((m) => (upright ? Math.abs(m.x0 - cx) : Math.abs(m.y0 - cy))),
              );
            // Beside its own plate, on the side of the other one: closer to both than they are apart.
            const gap = 0.64 * 44.7;
            expect(near(colour)).toBeLessThan(gap / 2 + 1);
            expect(near(other)).toBeLessThan(gap);
          }
        }
      }
    }
  });

  it('every text stands free of the plates, the battery and the other texts', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const U of [36, 500]) {
        const p = { ...capacitor.defaults, mode, U };
        const { marks, texts } = drawn(capacitor, p, at(p, 5));
        const words = texts.filter((t) => t.text.length > 1);
        const plates = marks.filter((m) => m.op === 'stroke' && m.color !== 'stage');
        for (const w of words) {
          for (const q of plates) expect(meet(w, q), `${w.text} (${String(mode)})`).toBe(false);
          for (const o of words)
            if (o !== w) expect(meet(w, o), `${w.text} | ${o.text}`).toBe(false);
        }
      }
  });
});
