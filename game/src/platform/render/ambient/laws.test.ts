import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { START, track } from '../dress/zones/energy';
import { LEVEL, VESSELS } from '../dress/zones/matter';
import {
  BOUNCE,
  bounceHeight,
  COASTER,
  coasterRun,
  CRADLE,
  cradlePeriod,
  cradleS,
  cradleSwing,
  G,
  levelRun,
  poleField,
  tapFlow,
  VESSEL_FLOW,
  WAVE,
  waveAngle,
  waveLength,
  wavePeriod,
} from './laws';
import { type Life } from './life';
import { CHARGES, COMPASS } from './needles';
import { Show } from './show';
import { LAW as JOINED } from './vessels';

// The laws the moving decorations are drawn from.

describe('the pendulum wave', () => {
  it('swings 26 … 40 times in 60 s, on lengths L = g(T/2π)²', () => {
    for (let n = 0; n < WAVE.count; n++) {
      expect(60 / wavePeriod(n)).toBeCloseTo(26 + n, 9);
      expect(2 * Math.PI * Math.sqrt(waveLength(n) / G)).toBeCloseTo(wavePeriod(n), 9);
    }
    expect(waveLength(0)).toBeCloseTo(1.323, 3);
    expect(waveLength(14)).toBeCloseTo(0.559, 3);
  });

  it('is out of step in between and in step again after 60 s', () => {
    const angles = (t: number) => Array.from({ length: WAVE.count }, (_, n) => waveAngle(n, t));
    for (const a of [...angles(0), ...angles(60)]) expect(a).toBeCloseTo(WAVE.amplitude, 9);
    const between = angles(4);
    expect(Math.max(...between)).toBeGreaterThan(0.9 * WAVE.amplitude);
    expect(Math.min(...between)).toBeLessThan(-0.9 * WAVE.amplitude);
    // Half way, neighbours are opposite: 26 + n half turns.
    angles(30).forEach((a, n) => expect(a).toBeCloseTo((n % 2 ? -1 : 1) * WAVE.amplitude, 9));
  });
});

describe("Newton's cradle", () => {
  it('has the period 2π√(L/g), one end out at a time, each in turn', () => {
    expect(cradlePeriod()).toBeCloseTo(2.457, 3);
    const quarter = cradlePeriod() / 4;
    expect(cradleSwing(0)).toBe(-CRADLE.release);
    expect(cradleSwing(quarter - 1e-9)).toBeCloseTo(0, 6);
    expect(cradleSwing(2 * quarter)).toBeGreaterThan(0);
    expect(cradleSwing(4 * quarter)).toBeLessThan(0);
    // Small-angle motion: a″ = −(g/L) a, by differences.
    const h = 1e-3;
    const a = cradleSwing;
    const t = 0.35;
    expect((a(t + h) - 2 * a(t) + a(t - h)) / h ** 2).toBeCloseTo((-G / CRADLE.cord) * a(t), 4);
  });

  it('swings less and less and ends at rest', () => {
    let last = Infinity;
    for (let k = 0; k < CRADLE.swings; k++) {
      const angle = cradleSwing((k * cradlePeriod()) / 2);
      expect(Math.sign(angle)).toBe(k % 2 ? 1 : -1);
      expect(Math.abs(angle)).toBeLessThan(last);
      last = Math.abs(angle);
    }
    expect(last).toBeLessThan((1.5 * Math.PI) / 180);
    expect(cradleSwing(cradleS() - 1e-6)).toBeCloseTo(0, 6);
    expect(cradleSwing(cradleS() + 1)).toBe(0);
  });
});

describe('the strobe photograph', () => {
  it('falls ½gt² from its drop and rises to 0.86² of the height before at each bounce', () => {
    for (const t of [0.1, 0.3, 0.5]) {
      expect(BOUNCE.drop - bounceHeight(t)).toBeCloseTo((G * t * t) / 2, 9);
    }
    let floor = Math.sqrt((2 * BOUNCE.drop) / G);
    let top: number = BOUNCE.drop;
    for (let k = 0; k < 4; k++) {
      expect(bounceHeight(floor + 1e-9)).toBeCloseTo(0, 6);
      top *= BOUNCE.keeps ** 2;
      const up = Math.sqrt((2 * top) / G);
      expect(bounceHeight(floor + up)).toBeCloseTo(top, 9);
      floor += 2 * up;
    }
  });
});

describe('the joined vessels', () => {
  it('rise from when the first of the water has come down to when the last has', () => {
    const u = JOINED.uniforms();
    const at = (t: number) => {
      JOINED.pose(u, t, 1, 0);
      const { x: first, y: last } = u.uJets?.value as { x: number; y: number };
      return { level: u.uLevel?.value as number, first, last };
    };
    let [falling, rising] = [0, 0];
    let t = 0;
    while (at(t).level > VESSEL_FLOW.low) t += 0.01; // let out first
    for (; t < JOINED.seconds; t += 0.01) {
      const { level, first, last } = at(t);
      if (first > level) {
        falling++;
        expect(level).toBe(VESSEL_FLOW.low);
      } else if (last > level + 0.1) {
        rising++; // it still comes in
        expect(at(t + 0.01).level).toBeGreaterThan(level);
      } else if (last === level) expect(level).toBeCloseTo(LEVEL, 2);
    }
    expect(falling).toBeGreaterThan(130); // the pause, then over half a second of fall
    expect(rising).toBeGreaterThan(100);
    expect(at(JOINED.seconds)).toEqual({ level: LEVEL, first: LEVEL, last: LEVEL });
  });

  const width = (h: number) => VESSELS.reduce((sum, { side }) => sum + side(h)[1] - side(h)[0], 0);
  /** How much water they hold over the lowest level (m²). */
  const held = (level: number) => {
    let sum = 0;
    const n = 2000;
    const dh = (level - VESSEL_FLOW.low) / n;
    for (let i = 0; i < n; i++) sum += width(VESSEL_FLOW.low + (i + 0.5) * dh) * dh;
    return sum;
  };

  it('fill by what comes in: as much water more every second, whatever their shapes', () => {
    const run = levelRun(width, () => VESSEL_FLOW.fill, VESSEL_FLOW.low, LEVEL);
    for (const share of [0.2, 0.5, 0.8, 1]) {
      const t = share * run.lasts;
      expect(held(run.at(t))).toBeCloseTo(VESSEL_FLOW.fill * t, 3);
    }
    expect(run.at(-1)).toBe(VESSEL_FLOW.low);
    expect(run.at(run.lasts + 1)).toBe(LEVEL);
  });

  it('empty by the tap, the slower the lower the water (Torricelli)', () => {
    const run = levelRun(width, tapFlow, LEVEL, VESSEL_FLOW.low);
    const h = 0.01;
    for (const share of [0.1, 0.4, 0.7, 0.9]) {
      const t = share * run.lasts;
      const out = (held(run.at(t - h)) - held(run.at(t + h))) / (2 * h);
      expect(out / tapFlow(run.at(t))).toBeCloseTo(1, 2);
    }
    expect(tapFlow(4 + VESSEL_FLOW.tapY) / tapFlow(1 + VESSEL_FLOW.tapY)).toBeCloseTo(2, 9);
    expect(run.lasts).toBeGreaterThan(3);
    expect(run.lasts).toBeLessThan(9);
  });
});

describe('the roller coaster', () => {
  const run = coasterRun(track());
  const middle = (t: number) => run.way(t);

  it('keeps its energy: v²/2 + gȳ is the same all the way, the push at the start', () => {
    const h = 1e-3;
    const whole = COASTER.push ** 2 / 2 + G * START;
    for (let t = 0.05; t < run.lasts - 0.05; t += 0.05) {
      const v = (middle(t + h) - middle(t - h)) / (2 * h);
      expect(
        Math.abs((v * v) / 2 + G * run.height(middle(t)) - whole) / whole,
        `t = ${t}`,
      ).toBeLessThan(2e-3);
    }
  });

  it('goes the way Newton gives it, step by step: a = −g dȳ/ds', () => {
    const slope = (s: number) => (run.height(s + 1e-3) - run.height(s - 1e-3)) / 2e-3;
    let [s, v]: [number, number] = [COASTER.start, COASTER.push];
    const dt = 1e-3;
    for (let t = 0; t < 3; t += dt) {
      const a = -G * slope(s);
      const [mid, w] = [s + (v * dt) / 2, v + (a * dt) / 2];
      s += w * dt;
      v += -G * slope(mid) * dt;
    }
    expect(Math.abs(middle(3) - s)).toBeLessThan(0.03);
  });

  it('is on the rail from its first car to its last, and says when it passes', () => {
    expect(run.at(0)[1]).toBeCloseTo(START, 9);
    expect(run.when(middle(2))).toBeCloseTo(2, 6);
    expect(middle(run.lasts)).toBeCloseTo(run.length - COASTER.cars[2], 1);
    expect(run.lasts).toBeGreaterThan(3);
    expect(run.lasts).toBeLessThan(12);
  });
});

describe('the field of two opposite poles', () => {
  const [plus, minus] = [[0.3, 0.1] as const, [-0.2, -0.3] as const];

  it('is the sum of two inverse-square fields, by the slope of their potential', () => {
    const potential = (x: number, y: number) =>
      1 / Math.hypot(x - plus[0], y - plus[1]) - 1 / Math.hypot(x - minus[0], y - minus[1]);
    const h = 1e-5;
    for (let i = 0; i < 10; i++) {
      const [x, y] = [Math.cos(2.4 * i) * (0.6 + i / 10), Math.sin(2.4 * i) * (0.6 + i / 10)];
      const ex = (potential(x - h, y) - potential(x + h, y)) / (2 * h);
      const ey = (potential(x, y - h) - potential(x, y + h)) / (2 * h);
      const [fx, fy] = poleField(x, y, plus, minus);
      expect(fx).toBeCloseTo(ex / Math.hypot(ex, ey), 5);
      expect(fy).toBeCloseTo(ey / Math.hypot(ex, ey), 5);
    }
  });

  it('is along a magnet on its axis, away from + and towards −, and against it beside it', () => {
    for (const x of [-2, -0.6, 0.6, 2]) {
      expect(poleField(x, 0, COMPASS.plus, COMPASS.minus)).toEqual([1, expect.closeTo(0, 9)]);
    }
    expect(poleField(0, 0.5, COMPASS.plus, COMPASS.minus)[0]).toBeCloseTo(-1, 9);
    expect(poleField(0, -0.5, COMPASS.plus, COMPASS.minus)[0]).toBeCloseTo(-1, 9);
  });

  it('is drawn with both poles always inside the picture', () => {
    for (const wall of [COMPASS, CHARGES]) {
      for (let k = 0; k <= 40; k++) {
        const move = wall.path(k / 40, new THREE.Vector2());
        const [z, y] = [wall.plus[0] + move.x, wall.plus[1] + move.y];
        expect(Math.abs(z)).toBeLessThan(wall.size[0] / 2 - 0.05);
        expect(Math.abs(y)).toBeLessThan(wall.size[1] / 2 - 0.05);
        if (!wall.together) expect(Math.abs(z - wall.minus[0])).toBeGreaterThan(0.3);
      }
    }
  });
});

describe('when a law plays', () => {
  const room = { id: 'lab', bounds: { min: [0, 0, 0], max: [10, 4, 10] } } as never;
  const life = (more: Partial<Life> = {}): Life => ({
    quiet: 0,
    roomId: 'lab',
    enteredS: 0,
    run: { x: 5, z: 5, ageS: Infinity },
    station: null,
    ...more,
  });
  const near = { x: 1, z: 1, distance: 2 };

  it('on entering, once; again after 50 s only while no one stands at a station', () => {
    const show = new Show(5);
    show.update(1, life({ roomId: 'hall' }), room);
    expect(show.t).toBe(-1);
    show.update(0.1, life(), room);
    expect(show.t).toBe(0);
    show.update(5, life(), room);
    expect(show.t).toBe(-1);
    show.update(60, life({ station: near }), room);
    expect(show.t).toBe(-1);
    show.update(0.1, life(), room);
    expect(show.t).toBe(0);
  });

  it('0.8 s after a run completed in its room, and ends as the learner is at work', () => {
    const show = new Show(5);
    show.update(0.1, life(), room);
    show.update(5, life(), room);
    const ran = (ageS: number, x = 5) => life({ station: near, run: { x, z: 5, ageS } });
    show.update(0.1, ran(0.7, 50), room);
    show.update(0.1, ran(0.8, 50), room); // a run in another room
    expect(show.t).toBe(-1);
    show.update(0.1, ran(0.7), room);
    show.update(0.1, ran(0.8), room);
    expect(show.t).toBe(0);
    show.update(1, life({ quiet: 0.6 }), room);
    expect(show.t).toBe(1);
    show.update(1, life({ quiet: 1 }), room);
    expect(show.t).toBe(-1);
  });
});
