import { describe, expect, it } from 'vitest';
import {
  BULGE_FROM,
  capacitorFault,
  REVERSE_WITHSTAND,
  SURGE_SHARE,
  ventBulge,
  venting,
} from './capacitorFault';

describe('an electrolytic capacitor’s dielectric', () => {
  it('stands its voltage the right way round up to its surge voltage, 1.15 × rated', () => {
    expect(capacitorFault(0, 25)).toBeNull();
    expect(capacitorFault(25, 25)).toBeNull();
    expect(capacitorFault(25 * SURGE_SHARE, 25)).toBeNull();
    expect(capacitorFault(25 * SURGE_SHARE + 0.01, 25)).toBe('overvoltage');
    expect(capacitorFault(33, 25)).toBe('overvoltage');
  });

  it('stands only about a volt the wrong way round (the cathode foil’s natural film)', () => {
    expect(REVERSE_WITHSTAND).toBe(1);
    expect(capacitorFault(-0.9, 25)).toBeNull();
    expect(capacitorFault(-1, 25)).toBeNull();
    expect(capacitorFault(-1.01, 25)).toBe('reverse');
    expect(capacitorFault(-12, 25)).toBe('reverse');
  });

  it('without a rating it fails only the wrong way round', () => {
    expect(capacitorFault(1e6, 0)).toBeNull();
    expect(capacitorFault(-5, 0)).toBe('reverse');
  });
});

describe('its vent', () => {
  const spec = { smoke: 60, fail: 110 };

  it('is flat until the gas starts to build, then bulges steadily to 1 at the burst', () => {
    expect(ventBulge(spec, 0)).toBe(0);
    expect(ventBulge(spec, 60 * BULGE_FROM)).toBe(0);
    const a = ventBulge(spec, 50);
    const b = ventBulge(spec, 80);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(ventBulge(spec, 110)).toBe(1);
    expect(ventBulge(spec, 500)).toBe(1);
  });

  it('hisses from its venting rise; without thresholds it never bulges', () => {
    expect(venting(spec, 59.9)).toBe(false);
    expect(venting(spec, 60)).toBe(true);
    expect(ventBulge({}, 100)).toBe(0);
    expect(venting({}, 100)).toBe(false);
  });
});
