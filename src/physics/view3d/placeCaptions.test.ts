import { describe, expect, it } from 'vitest';
import { translate } from '@/app/i18n';
import { fluidPlaceCaptionParts, throwPlaceCaptionParts } from './placeCaptions';

describe('place caption contents', () => {
  it('only names a projectile tower and enlarged ball when they are drawn that way', () => {
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        velocityArrow: false,
        accelerationArrow: false,
      }),
    ).toEqual([]);
    expect(
      throwPlaceCaptionParts({
        tower: true,
        enlargedBall: true,
        velocityArrow: true,
        accelerationArrow: true,
      }),
    ).toEqual(['tower', 'enlargedBall', 'velocityArrow', 'accelerationArrow']);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        velocityArrow: false,
        accelerationArrow: true,
      }),
    ).toEqual(['accelerationArrow']);
  });

  it('only names the fluid tube, pump and vacuum in states that draw them', () => {
    expect(fluidPlaceCaptionParts({ tubes: [], enlarged: false })).toEqual(['tower']);
    expect(fluidPlaceCaptionParts({ tubes: ['liquid'], enlarged: true })).toEqual([
      'tower',
      'glassTube',
      'liquidColumn',
      'enlargedBall',
    ]);
    expect(fluidPlaceCaptionParts({ tubes: ['vacuum'], enlarged: true })).toEqual([
      'tower',
      'glassTube',
      'pump',
      'vacuum',
      'enlargedBalls',
    ]);
    expect(fluidPlaceCaptionParts({ tubes: ['liquid', 'vacuum'], enlarged: false })).toEqual([
      'tower',
      'glassTubes',
      'liquidColumn',
      'pump',
      'vacuum',
    ]);
  });

  it('uses localized singular and plural captions for the number of drawn tubes', () => {
    expect(translate('en', 'sim3d.placeCaption.comparedTube')).toContain('the glass tube');
    expect(translate('en', 'sim3d.placeCaption.comparedTubes')).toContain('the glass tubes');
    expect(translate('en', 'sim3d.placeCaption.short.glassTubes')).toBe('glass tubes');
    expect(translate('vi', 'sim3d.placeCaption.comparedTube')).toContain('ống thủy tinh');
    expect(translate('vi', 'sim3d.placeCaption.comparedTubes')).toContain('hai ống thủy tinh');
    expect(translate('vi', 'sim3d.placeCaption.short.glassTubes')).toBe('các ống thủy tinh');
  });
});
