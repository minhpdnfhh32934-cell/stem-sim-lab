import { describe, expect, it } from 'vitest';
import {
  blastFlinch,
  blastJolt,
  BLUR_PX,
  BLUR_S,
  createHurtFrame,
  HURT_S,
  hurtFade,
  hurtJolt,
  hurtMotion,
  hurtStrength,
  hurtVignette,
  JOLT_S,
  riseSway,
  sampleBlastHurt,
  sampleHurt,
  SPLIT_S,
  SWAY_FROM,
} from './hurt';
import { FALL_IMPACT_S, FALL_S, RISE_SLOW_S, startBrace, startFall } from './stumble';

const H = 1 / 60;

describe('taking damage from a fall', () => {
  it('only a fall hurts, harder the faster it ran; a brace never', () => {
    expect(hurtStrength(null)).toBe(0);
    expect(hurtStrength(startBrace('lab/bench', 4.5, [0, 0.9, 0], [0, 0, 1]))).toBe(0);
    expect(hurtStrength(startFall(null, 2.75, 0, 1.2))).toBeCloseTo(0.7, 9);
    expect(hurtStrength(startFall(null, 4.5, 0, 1.2))).toBeCloseTo(1, 9);
    const frame = sampleHurt(startBrace('b', 4.5, [0, 0.9, 0], [0, 0, 1]), 1, createHurtFrame());
    expect(frame).toEqual(createHurtFrame());
  });

  it('nothing before the impact; red edges pulse in at once and fade within about a second', () => {
    expect(hurtVignette(-0.01)).toBe(0);
    expect(hurtVignette(0.05)).toBeGreaterThan(0.6);
    expect(hurtVignette(HURT_S)).toBe(0);
    expect(HURT_S).toBeGreaterThan(0.8);
    expect(HURT_S).toBeLessThan(1.4);
    let previous = hurtVignette(0);
    let rises = 0;
    for (let s = H; s < HURT_S; s += H) {
      const now = hurtVignette(s);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
      expect(Math.abs(now - previous)).toBeLessThan(0.35); // no pop
      if (s > 0.06 && now > previous) rises++;
      previous = now;
    }
    expect(rises).toBeGreaterThan(0); // it pulses
    expect(hurtVignette(0.9)).toBeLessThan(0.1 * hurtVignette(0.05));
  });

  it('a short jolt, a brief blur and colour split, all gone in under half a second', () => {
    expect(Math.abs(hurtJolt(0))).toBeCloseTo(1, 9);
    expect(hurtJolt(JOLT_S)).toBe(0);
    expect(hurtJolt(-0.1)).toBe(0);
    for (let s = 0.2; s < JOLT_S; s += H) expect(Math.abs(hurtJolt(s))).toBeLessThan(0.15);
    expect(hurtFade(0, BLUR_S)).toBe(1);
    expect(hurtFade(BLUR_S, BLUR_S)).toBe(0);
    expect(Math.max(BLUR_S, SPLIT_S, JOLT_S)).toBeLessThan(0.5);
  });

  it('timed from the back hitting the floor; the motion follows the view bob setting', () => {
    const fall = startFall(null, 4.5, 0, 1.2);
    const frame = createHurtFrame();
    fall.t = FALL_IMPACT_S - 0.01;
    expect(sampleHurt(fall, 1, frame).vignette).toBe(0);
    fall.t = FALL_IMPACT_S + 0.001;
    sampleHurt(fall, 1, frame);
    expect(frame.vignette).toBeGreaterThan(0);
    expect(frame.blur).toBeCloseTo(BLUR_PX, 1);
    expect(Math.abs(frame.jolt)).toBeGreaterThan(0.02);
    sampleHurt(fall, hurtMotion('off'), frame);
    expect(frame.jolt).toBe(0);
    expect(frame.kick).toBe(0);
    expect(frame.vignette).toBeGreaterThan(0); // not motion: shown as the effect is on
    expect(hurtMotion('reduced')).toBe(0.5);
    expect(hurtMotion('full')).toBe(1);
  });

  it('gets up a little slower, swaying, and stands still at the end', () => {
    expect(RISE_SLOW_S).toBeGreaterThan(0);
    expect(RISE_SLOW_S).toBeLessThanOrEqual(0.3);
    expect(FALL_S).toBeCloseTo(3.6 + RISE_SLOW_S, 9);
    expect(riseSway(SWAY_FROM)).toBe(0);
    expect(riseSway(FALL_S)).toBe(0);
    expect(riseSway(1)).toBe(0); // lying: no sway
    let most = 0;
    for (let t = SWAY_FROM; t < FALL_S; t += H) most = Math.max(most, Math.abs(riseSway(t)));
    expect(most).toBeGreaterThan(0.5);
    expect(most).toBeLessThanOrEqual(1);
  });
});

describe('a capacitor bursting near the player', () => {
  it('flinches fully close by, less with distance, not at all past 3 m', () => {
    expect(blastFlinch(0.2)).toBeCloseTo(1 - 0.2 / 3, 9);
    expect(blastFlinch(1)).toBeLessThan(blastFlinch(0.5));
    expect(blastFlinch(2)).toBeGreaterThan(0);
    expect(blastFlinch(3)).toBe(0);
    expect(blastFlinch(Infinity)).toBe(0);
  });

  it('the jolt is at once and over within half a second', () => {
    expect(blastJolt(0)).toBe(1);
    expect(Math.abs(blastJolt(0.3))).toBeLessThan(0.05);
    expect(blastJolt(0.5)).toBe(0);
    expect(blastJolt(-0.1)).toBe(0);
  });

  it('hurts only within 0.7 m, and never moves the view itself', () => {
    const out = createHurtFrame();
    sampleBlastHurt(0.02, 0.3, out);
    expect(out.vignette).toBeGreaterThan(0);
    expect(out.blur).toBeGreaterThan(0);
    expect(out.jolt).toBe(0);
    sampleBlastHurt(0.02, 0.8, out);
    expect(out.vignette).toBe(0);
    expect(out.blur).toBe(0);
    sampleBlastHurt(5, 0.1, out);
    expect(out.vignette).toBe(0);
  });
});
