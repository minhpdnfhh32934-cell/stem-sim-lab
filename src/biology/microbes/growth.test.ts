import { describe, expect, it } from 'vitest';
import { growthClock } from './clock';
import { formatCells, formatGenerations } from './format';
import { EXAMPLES, cellsAt, dishAt, generations, growthCurve, timeToReach } from './growth';
import { PHASES, PHASE_SPAN, axisAt, illustrativeLevel, phaseAt } from './phases';
import { restoreGrowth, setGrowth, useGrowth } from './store';

describe('Nₜ = N₀ × 2^(t/g) (SGK Sinh học 10 KNTT, tr. 124)', () => {
  it('doubles every generation: n whole numbers give exact powers of two', () => {
    expect(generations(180, 20)).toBe(9);
    expect(cellsAt(100, 180, 20)).toBe(51_200);
    expect(cellsAt(1, 0, 20)).toBe(1);
    for (let n = 0; n <= 60; n++) expect(cellsAt(3, n * 20, 20)).toBe(3 * 2 ** n);
  });

  it('half a generation multiplies by √2', () => {
    expect(cellsAt(100, 10, 20)).toBeCloseTo(100 * Math.SQRT2, 12);
  });

  it('timeToReach is the inverse of cellsAt', () => {
    expect(timeToReach(100, 51_200, 20)).toBeCloseTo(180, 12);
    for (const [n0, t, g] of [
      [1, 37, 13],
      [250, 1440, 720],
      [10_000, 5, 10],
    ] as const)
      expect(timeToReach(n0, cellsAt(n0, t, g), g)).toBeCloseTo(t, 9);
  });

  it('the curve: t from 0 to tEnd, N and log₂N agree, log₂N is a straight line of slope 1/g', () => {
    const c = growthCurve(100, 20, 1440, 240);
    expect(c.t).toHaveLength(241);
    expect(c.t[0]).toBe(0);
    expect(c.t.at(-1)).toBe(1440);
    c.t.forEach((t, i) => {
      expect(Math.log2(c.n[i] ?? 0)).toBeCloseTo(c.log2n[i] ?? NaN, 9);
      expect(c.log2n[i]).toBeCloseTo(Math.log2(100) + t / 20, 12);
    });
    // 72 generations: 100 × 2⁷² stays finite and exact in log₂.
    expect(c.n.at(-1)).toBe(100 * 2 ** 72);
  });

  it('the textbook examples, as printed: E. coli 20 min, the tuberculosis bacterium 12 h', () => {
    expect(EXAMPLES.map((e) => [e.id, e.g, e.page])).toEqual([
      ['ecoli', 20, 124],
      ['tuberculosis', 720, 124],
    ]);
    expect(EXAMPLES.every((e) => e.review_status === 'pending')).toBe(true);
  });
});

describe('the four phases (illustration of H 21.4)', () => {
  it('spans tile 0 … 1 in order, and phaseAt finds them', () => {
    let x = 0;
    for (const p of PHASES) {
      const [a, b] = PHASE_SPAN[p];
      expect(a).toBe(x);
      expect(b).toBeGreaterThan(a);
      expect(phaseAt((a + b) / 2)).toBe(p);
      x = b;
    }
    expect(x).toBe(1);
  });

  it('the curve is continuous: flat, rising, flat, falling', () => {
    for (let i = 0; i < 1000; i++)
      expect(
        Math.abs(illustrativeLevel((i + 1) / 1000) - illustrativeLevel(i / 1000)),
      ).toBeLessThan(0.02);
    const mid = (p: (typeof PHASES)[number]) =>
      illustrativeLevel((PHASE_SPAN[p][0] + PHASE_SPAN[p][1]) / 2);
    expect(mid('lag')).toBeLessThan(mid('log'));
    expect(mid('log')).toBeLessThan(mid('stationary'));
    expect(mid('death')).toBeLessThan(mid('stationary'));
    expect(illustrativeLevel(0.05)).toBe(illustrativeLevel(0.1));
  });
});

describe('numbers on screen', () => {
  it('whole cells below a million, then 3 significant digits × 10ᵏ', () => {
    expect(formatCells('vi', 51_200)).toBe('51.200');
    expect(formatCells('vi', 100 * Math.SQRT2)).toBe('141');
    expect(formatCells('vi', 100 * 2 ** 72)).toBe('4,72 × 10²³');
    expect(formatCells('en', 9.996e6)).toBe('1 × 10⁷');
    expect(formatGenerations('vi', 9)).toBe('9');
    expect(formatGenerations('vi', 0.5)).toBe('0,5');
  });
});

describe('saved inputs', () => {
  it('a file is checked: out-of-range or unknown values are dropped', () => {
    useGrowth.setState({ view: 'formula', n0: 100, g: 20, t: 180, scale: 'linear', phase: 'log' });
    restoreGrowth({ view: 'phases', n0: 50, g: 5, t: 9999, scale: 'log10', phase: 'death' });
    expect(useGrowth.getState()).toMatchObject({
      view: 'phases',
      n0: 50,
      g: 20,
      t: 180,
      scale: 'linear',
      phase: 'death',
    });
  });
});

describe('the dish (#495)', () => {
  it('one figure is N₀ cells while they fit: the picture doubles every generation', () => {
    for (let n = 0; n <= 9; n++)
      expect(dishAt(100, 20, 180, 20 * n)).toEqual({ drawn: 2 ** n, each: 100, most: 512 });
  });

  it('a long culture: a figure is N₀ × 2ᵏ cells all along, never more than 512 of them', () => {
    for (const [n0, g, t] of [
      [100, 20, 1440],
      [7, 10, 1440],
      [1, 35, 610],
      [100, 720, 10],
    ] as const) {
      const end = dishAt(n0, g, t, t);
      expect(end.most).toBeLessThanOrEqual(512);
      expect(end.drawn).toBe(end.most);
      for (const at of [0, t / 3, t / 2, t]) {
        const d = dishAt(n0, g, t, at);
        expect(d.each).toBe(end.each);
        // Rounded to whole figures, never more than half a one off the formula.
        expect(Math.abs(d.drawn * d.each - cellsAt(n0, at, g))).toBeLessThanOrEqual(
          (d.each / 2) * (1 + 1e-9),
        );
      }
    }
  });
});

describe('the four phases one after another (#495)', () => {
  it('a whole number of the course is where a phase starts on the drawing', () => {
    PHASES.forEach((p, k) => {
      expect(axisAt(k)).toBe(PHASE_SPAN[p][0]);
      expect(phaseAt(axisAt(k + 0.5))).toBe(p);
    });
    expect(axisAt(4)).toBe(1);
  });

  it('the bar names the phase and never shows a time or a number: the drawing has none', () => {
    setGrowth({ view: 'phases' });
    for (let at = 0; at <= 4; at += 0.25) {
      growthClock.seek(at);
      const f = growthClock.get();
      expect(f?.kind).toBe('steps');
      expect(f?.text.vi).toMatch(/^Pha /);
      expect((f?.text.vi ?? '0') + (f?.text.en ?? '0')).not.toMatch(/\d/);
    }
    setGrowth({ view: 'formula' });
  });
});

describe('the phase the learner chose, during the opening run', () => {
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) growthClock.advance(1 / 60);
  };
  const phase = () => useGrowth.getState().phase;
  const opened = () => {
    setGrowth({ view: 'phases', phase: 'stationary' });
    growthClock.open();
    run(2);
    expect(phase()).toBe('lag');
  };

  it('is back when the learner goes to the formula', () => {
    opened();
    setGrowth({ view: 'formula' });
    growthClock.open();
    expect(phase()).toBe('stationary');
    setGrowth({ view: 'phases' });
    growthClock.open();
    run(20);
    expect(phase()).toBe('stationary');
  });

  it('is where the run ends after a slider was moved', () => {
    opened();
    setGrowth({ n0: 200 });
    run(20);
    expect(phase()).toBe('stationary');
  });

  it('is the passing one once the learner picks it', () => {
    opened();
    setGrowth({ phase: 'lag' });
    run(20);
    expect(phase()).toBe('lag');
  });
});
