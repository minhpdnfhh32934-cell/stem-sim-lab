import { describe, expect, it } from 'vitest';
import { fluidPlaceCaptionParts, throwPlaceCaptionParts } from './placeCaptions';

describe('place caption contents', () => {
  it('only names a projectile tower and enlarged ball when they are drawn that way', () => {
    expect(
      throwPlaceCaptionParts({ tower: false, enlargedBall: false, velocityArrow: false }),
    ).toEqual(['accelerationArrow']);
    expect(
      throwPlaceCaptionParts({ tower: true, enlargedBall: true, velocityArrow: true }),
    ).toEqual(['tower', 'enlargedBall', 'velocityArrow', 'accelerationArrow']);
  });

  it('only names the fluid tube, pump and vacuum in states that draw them', () => {
    expect(fluidPlaceCaptionParts({ compared: false, isLiquid: false, enlarged: false })).toEqual([
      'tower',
    ]);
    expect(fluidPlaceCaptionParts({ compared: false, isLiquid: true, enlarged: true })).toEqual([
      'tower',
      'glassTube',
      'liquidColumn',
      'enlargedBall',
    ]);
    expect(fluidPlaceCaptionParts({ compared: true, isLiquid: false, enlarged: true })).toEqual([
      'tower',
      'glassTube',
      'pump',
      'vacuum',
      'enlargedBalls',
    ]);
    expect(fluidPlaceCaptionParts({ compared: true, isLiquid: true, enlarged: false })).toEqual([
      'tower',
      'glassTube',
      'liquidColumn',
      'pump',
      'vacuum',
    ]);
  });
});
