import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { ATTACH_KINDS } from '../../simulation/experiment';
import {
  createTwoHandAnchors,
  createTwoHandPoints,
  createTwoHandSample,
  HAND_PHASES,
  HAND_PROFILES,
  handSeconds,
  lateralOffset,
  mouthOf,
  PASS_SECONDS,
  planHands,
  sampleTwoHand,
  sampleTwoHandAt,
  steadyPoint,
  type TwoHandAnchors,
  twoHandBounds,
  twoHandPoints,
  twoHandSeatedAt,
  twoHandSeconds,
} from './twoHand';

const dist = (a: Readonly<Vec3>, b: Readonly<Vec3>) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A launcher-like socket: barrel up at 45° towards +x, its seat 0.62 m over a bench at y 0.9. */
function anchors(): TwoHandAnchors {
  const a = createTwoHandAnchors();
  const s = a.socket;
  s.seat.splice(0, 3, 0.1, 1.52, -0.6);
  const c = Math.SQRT1_2;
  s.axis.splice(0, 3, c, c, 0);
  s.depth = 0.18;
  s.top.splice(0, 3, 0, 1.25, -0.6);
  s.halfWidth = 0.225;
  a.carry.splice(0, 3, 0.25, 1.3, -0.3);
  a.meet.splice(0, 3, 0, 1.15, -0.3);
  steadyPoint(s, 0, -1, a.steady);
  return a;
}

describe('which hand fits, which steadies', () => {
  it('the hand on the socket’s side fits; the piece changes hands only when it is in the other', () => {
    // Facing −z (yaw 0): +x is to the right.
    expect(lateralOffset(0, [0, 0, 0], [0.3, 0, 0])).toBeCloseTo(0.3, 12);
    expect(lateralOffset(Math.PI, [0, 0, 0], [0.3, 0, 0])).toBeCloseTo(-0.3, 12);
    expect(lateralOffset(Math.PI / 2, [0, 0, 0], [0, 0, -0.3])).toBeCloseTo(0.3, 12);

    expect(planHands(1, 0.2)).toEqual({ insert: 1, steady: -1, swap: false });
    expect(planHands(1, -0.2)).toEqual({ insert: -1, steady: 1, swap: true });
    expect(planHands(-1, 0.2)).toEqual({ insert: 1, steady: -1, swap: true });
    expect(planHands(-1, -0.2)).toEqual({ insert: -1, steady: 1, swap: false });
    // Straight ahead: no better side, the holding hand keeps it.
    expect(planHands(1, 0.01)).toEqual({ insert: 1, steady: -1, swap: false });
    expect(planHands(-1, -0.01)).toEqual({ insert: -1, steady: 1, swap: false });
    // Taken from the bench (in neither hand): the better hand, never a pass.
    expect(planHands(null, -0.2)).toEqual({ insert: -1, steady: 1, swap: false });
    expect(planHands(null, 0)).toEqual({ insert: 1, steady: -1, swap: false });
  });

  it('the steadying palm rests on the top, towards its own side, within it', () => {
    const a = anchors();
    const left = steadyPoint(a.socket, 0, -1, [0, 0, 0]);
    const right = steadyPoint(a.socket, 0, 1, [0, 0, 0]);
    expect(left[0]).toBeLessThan(a.socket.top[0]);
    expect(right[0]).toBeGreaterThan(a.socket.top[0]);
    expect(left[1]).toBe(a.socket.top[1]);
    expect(Math.abs(right[0] - a.socket.top[0])).toBeLessThanOrEqual(a.socket.halfWidth);
  });
});

describe('the two-handed timeline', () => {
  it.each(ATTACH_KINDS)('%s: the pass only when the hands swap, then the eight phases', (kind) => {
    const swapped = twoHandBounds(kind, true).map((b) => b.phase);
    expect(swapped).toEqual(['pass', ...HAND_PHASES]);
    expect(twoHandBounds(kind, false).map((b) => b.phase)).toEqual([...HAND_PHASES]);
    expect(twoHandSeconds(kind, true)).toBeCloseTo(PASS_SECONDS + handSeconds(kind), 12);
    expect(twoHandSeconds(kind, false)).toBeCloseTo(handSeconds(kind), 12);
    const sample = createTwoHandSample();
    for (const swap of [false, true]) {
      for (const b of twoHandBounds(kind, swap)) {
        expect(sampleTwoHand(kind, swap, (b.start + b.end) / 2, sample)).toBe(true);
        expect(sample.phase).toBe(b.phase);
      }
      expect(sampleTwoHand(kind, swap, twoHandSeconds(kind, swap), sample)).toBe(false);
      expect(sample.insert.weight).toBeCloseTo(0, 9);
      expect(sample.steady.weight).toBeCloseTo(0, 9);
    }
  });

  it('seated at the end of release: the piece home, the hand open, the other still steadying', () => {
    const sample = createTwoHandSample();
    for (const swap of [false, true]) {
      const at = twoHandSeatedAt('insert', swap);
      sampleTwoHand('insert', swap, at - 0.01, sample);
      expect(sample.seated).toBe(false);
      sampleTwoHand('insert', swap, at, sample);
      expect(sample.seated).toBe(true);
      expect(sample.slide).toBeCloseTo(1, 9);
      expect(sample.insert.grip).toBeCloseTo(0, 9);
      expect(sample.steady.weight).toBe(1);
      expect(sample.steady.onTarget).toBe(1);
      expect(sample.steady.grip).toBeGreaterThan(0.8);
    }
  });

  it('the steadying hand holds the apparatus from grip until release ends', () => {
    const sample = createTwoHandSample();
    for (const swap of [false, true]) {
      for (const b of twoHandBounds('insert', swap)) {
        if (!['lift', 'rotate', 'align', 'act', 'release'].includes(b.phase)) continue;
        for (const k of [0.05, 0.5, 0.95]) {
          sampleTwoHand('insert', swap, b.start + k * (b.end - b.start), sample);
          expect(sample.steady.weight, b.phase).toBe(1);
          expect(sample.steady.onTarget, b.phase).toBe(1);
          expect(sample.steady.grip, b.phase).toBeGreaterThan(0.85);
        }
      }
    }
  });

  it('the pass: both hands hold the piece a moment before the first lets go', () => {
    const sample = createTwoHandSample();
    let both = 0;
    for (let i = 0; i < 200; i++) {
      sampleTwoHand('insert', true, (PASS_SECONDS * i) / 200, sample);
      expect(sample.phase).toBe('pass');
      // Never dropped: one hand or the other always has it closed.
      expect(Math.max(sample.insert.grip, sample.steady.grip)).toBeGreaterThan(0.5);
      if (sample.insert.grip > 0.8 && sample.steady.grip > 0.8) both++;
    }
    expect(both).toBeGreaterThan(5);
    sampleTwoHand('insert', true, PASS_SECONDS, sample);
    expect(sample.transfer).toBe(1);
    expect(sample.insert.grip).toBe(1);
    expect(sample.steady.grip).toBeLessThan(0.2);
  });

  it('the fingers turn the piece to its seat in rotate', () => {
    const sample = createTwoHandSample();
    const rotate = twoHandBounds('insert', false).find((b) => b.phase === 'rotate')!;
    sampleTwoHand('insert', false, rotate.start + 0.001, sample);
    const from = sample.twist;
    sampleTwoHand('insert', false, (rotate.start + rotate.end) / 2, sample);
    expect(Math.abs(sample.fingerRoll)).toBeGreaterThan(0.1);
    sampleTwoHand('insert', false, rotate.end, sample);
    expect(sample.twist).toBeLessThan(from * 0.05);
  });

  it.each(ATTACH_KINDS)('%s: continuous — no hand or piece jumps between frames', (kind) => {
    const a = anchors();
    const sample = createTwoHandSample();
    const points = createTwoHandPoints();
    const last = createTwoHandPoints();
    const h = 1 / 240;
    for (const swap of [false, true]) {
      const total = twoHandSeconds(kind, swap);
      let previous: number[] | null = null;
      let worst = 0;
      for (let t = 0; t <= total + h; t += h) {
        sampleTwoHand(kind, swap, t, sample);
        twoHandPoints(sample, a, points);
        const scalars = [
          sample.insert.weight,
          sample.insert.grip,
          sample.steady.weight,
          sample.steady.grip,
          sample.steady.onTarget,
          sample.twist,
          sample.fingerRoll,
          sample.transfer,
        ];
        if (previous) {
          // Weights and fingers: at most a full open/close over 0.1 s.
          scalars.forEach((v, i) => expect(Math.abs(v - (previous?.[i] ?? 0))).toBeLessThan(0.1));
          worst = Math.max(
            worst,
            dist(points.object, last.object),
            dist(points.insert, last.insert),
            dist(points.steady, last.steady),
          );
        }
        previous = scalars;
        for (const key of ['object', 'insert', 'steady'] as const) {
          for (let i = 0; i < 3; i++) last[key][i] = points[key][i] ?? 0;
        }
      }
      // At 240 frames a second no point moves more than 1.5 cm (6 m/s at the very most).
      expect(worst, `${kind} swap=${swap}`).toBeLessThan(0.015);
    }
  });

  it('the piece starts in the hold, goes in through the mouth and ends on the seat', () => {
    const a = anchors();
    const sample = createTwoHandSample();
    const p = createTwoHandPoints();
    const mouth = mouthOf(a.socket, [0, 0, 0]);
    for (const swap of [false, true]) {
      sampleTwoHand('insert', swap, 0, sample);
      twoHandPoints(sample, a, p);
      expect(dist(p.object, a.carry)).toBeLessThan(1e-9);
      // The hand that holds it at the start is on it: the steadying one after a pass, else the other.
      expect(dist(swap ? p.steady : p.insert, a.carry)).toBeLessThan(1e-9);
      if (swap) {
        sampleTwoHand('insert', true, PASS_SECONDS, sample);
        twoHandPoints(sample, a, p);
        expect(dist(p.object, a.meet)).toBeLessThan(1e-9);
        expect(dist(p.insert, a.meet)).toBeLessThan(1e-9);
      }
      const act = twoHandBounds('insert', swap).find((b) => b.phase === 'act')!;
      sampleTwoHand('insert', swap, act.end, sample);
      twoHandPoints(sample, a, p);
      expect(dist(p.object, mouth)).toBeLessThan(1e-9);
      expect(dist(p.steady, a.steady)).toBeLessThan(1e-9);
      sampleTwoHand('insert', swap, twoHandSeatedAt('insert', swap), sample);
      twoHandPoints(sample, a, p);
      expect(dist(p.object, a.socket.seat)).toBeLessThan(1e-9);
      // The fingers stay at the mouth while it rolls home, then back out along the barrel.
      expect(dist(p.insert, mouth)).toBeLessThan(1e-9);
      sampleTwoHand('insert', swap, twoHandSeconds('insert', swap), sample);
      twoHandPoints(sample, a, p);
      expect(dist(p.insert, mouth)).toBeGreaterThan(0.1);
    }
  });

  it.each(ATTACH_KINDS)(
    '%s: the teacher’s job by its progress — the same phases in order, the fingers’ time continuous',
    (kind) => {
      const sample = createTwoHandSample();
      const seen: string[] = [];
      let lastHandT = 0;
      let lastSteady = 0;
      for (let i = 0; i <= 600; i++) {
        sampleTwoHandAt(kind, i / 600, sample);
        if (seen[seen.length - 1] !== sample.phase) seen.push(sample.phase);
        // The close-up hand's own time only goes on, never jumps (≤ a 600th of the work, padded).
        expect(sample.handT).toBeGreaterThanOrEqual(lastHandT - 1e-12);
        expect(sample.handT - lastHandT).toBeLessThan(0.02);
        expect(Math.abs(sample.steady.weight - lastSteady)).toBeLessThan(0.05);
        lastHandT = sample.handT;
        lastSteady = sample.steady.weight;
      }
      expect(seen).toEqual([...HAND_PHASES]);
      // At its end: the close-up hand's whole timeline, both hands back at rest.
      expect(lastHandT).toBeCloseTo(
        HAND_PROFILES[kind].durations.reduce((s, d) => s + d, 0),
        9,
      );
      expect(sample.steady.weight).toBeCloseTo(0, 9);
    },
  );

  it('reduced motion: shorter, every phase still done', () => {
    const sample = createTwoHandSample();
    const scale = 0.45;
    expect(twoHandSeconds('insert', true, scale)).toBeCloseTo(
      twoHandSeconds('insert', true) * scale,
      12,
    );
    for (const b of twoHandBounds('insert', true, scale)) {
      sampleTwoHand('insert', true, (b.start + b.end) / 2, sample, scale);
      expect(sample.phase).toBe(b.phase);
    }
  });
});
