import { describe, expect, it } from 'vitest';
import { translate } from '@/app/i18n';
import {
  fluidPlaceCaptionParts,
  rulerPlaceCaptionParts,
  throwPlaceCaptionParts,
} from './placeCaptions';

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
    expect(translate('vi', 'sim3d.placeCaption.comparedTube')).toContain('ống thủy tinh');
    expect(translate('vi', 'sim3d.placeCaption.comparedTubes')).toContain('hai ống thủy tinh');
  });

  it('names the drone, parcel, mat, marble, bench and ruler that each throw view draws', () => {
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        velocityArrow: false,
        accelerationArrow: false,
        drone: true,
        parcel: true,
        landingMat: true,
      }),
    ).toEqual(['drone', 'parcel', 'landingMat']);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        velocityArrow: false,
        accelerationArrow: false,
        drone: true,
        parcel: true,
        landingMat: true,
        enlargedDeliverySet: true,
      }),
    ).toEqual(['enlargedDeliverySet', 'drone', 'parcel', 'landingMat']);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        enlargedMarble: true,
        velocityArrow: false,
        accelerationArrow: false,
        bench: true,
        floorRuler: true,
      }),
    ).toContain('enlargedMarble');
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        velocityArrow: false,
        accelerationArrow: false,
        bench: true,
        floorRuler: true,
      }),
    ).toEqual(['bench', 'floorRuler']);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        enlargedShot: true,
        velocityArrow: true,
        accelerationArrow: true,
        shotPut: true,
        throwingCircle: true,
        sector: true,
        groundRuler: true,
      }),
    ).toEqual([
      'velocityArrow',
      'accelerationArrow',
      'enlargedShot',
      'throwingCircle',
      'sector',
      'groundRuler',
    ]);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        enlargedShot: false,
        velocityArrow: true,
        accelerationArrow: true,
        shotPut: true,
      }),
    ).toEqual(['velocityArrow', 'accelerationArrow', 'shotPut']);
    for (const locale of ['vi', 'en'] as const) {
      for (const part of [
        'drone',
        'parcel',
        'landingMat',
        'table',
        'floorRuler',
        'shotPut',
        'throwingCircle',
        'sector',
        'groundRuler',
        'basketball',
        'backboard',
        'hoop',
        'pole',
        'net',
        'freeThrowLine',
        'distanceMarks',
        'comparisonPath',
      ] as const)
        expect(translate(locale, `sim3d.placeCaption.${part}`)).not.toBe('');
      for (const part of ['ball', 'marble', 'deliverySet'] as const)
        expect(
          translate(locale, `sim3d.placeCaption.enlargement.${part}`, { factor: 2 }),
        ).toContain('2');
      expect(translate(locale, 'sim3d.placeCaption.enlargement.shot', { factor: 3 })).toContain(
        '3',
      );
      expect(
        translate(locale, 'sim3d.placeCaption.enlargement.deliverySet', { factor: 3 }),
      ).toContain('3');
      expect(translate(locale, 'sim3d.placeCaption.parcelMotion')).not.toBe('');
      expect(translate(locale, 'sim3d.placeCaption.marbleMotion')).not.toBe('');
      expect(translate(locale, 'sim3d.placeCaption.shotMotion')).toContain(
        locale === 'vi' ? 'điểm buông tay' : 'release point',
      );
      expect(translate(locale, 'sim3d.placeCaption.groundRuler')).toContain(
        locale === 'vi' ? 'mép trước trong' : 'inside front edge',
      );
    }
  });

  it('names people only when both full figures replace the hand fallback', () => {
    expect(rulerPlaceCaptionParts({ people: false })).toEqual(['hands']);
    expect(rulerPlaceCaptionParts({ people: true })).toEqual(['people']);
  });
});
