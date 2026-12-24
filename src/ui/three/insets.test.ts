import { describe, expect, it } from 'vitest';
import { NO_INSETS } from './frame';
import { measureInsets } from './insets';

function rect(left: number, top: number, right: number, bottom: number): DOMRect {
  return {
    x: left,
    y: top,
    top,
    right,
    bottom,
    left,
    width: right - left,
    height: bottom - top,
  } as DOMRect;
}

describe('stage insets', () => {
  it('measures the explanation only while it has an active inset', () => {
    const stage = document.createElement('div');
    const card = document.createElement('section');
    stage.append(card);
    const host = document.createElement('div');
    host.getBoundingClientRect = () => rect(0, 0, 808, 385);
    card.getBoundingClientRect = () => rect(480, 20, 800, 340);

    expect(measureInsets(host, stage, NO_INSETS)).toEqual(NO_INSETS);

    card.dataset.inset = 'right';
    expect(measureInsets(host, stage, NO_INSETS)).toEqual({
      top: 0,
      right: 336,
      bottom: 0,
      left: 0,
    });

    delete card.dataset.inset;
    expect(measureInsets(host, stage, NO_INSETS)).toEqual(NO_INSETS);
  });

  it('measures a compact explanation as a bottom inset', () => {
    const stage = document.createElement('div');
    const card = document.createElement('section');
    stage.append(card);
    const host = document.createElement('div');
    host.getBoundingClientRect = () => rect(0, 0, 808, 385);
    card.getBoundingClientRect = () => rect(240, 210, 560, 350);
    card.dataset.inset = 'bottom';

    expect(measureInsets(host, stage, NO_INSETS)).toEqual({
      top: 0,
      right: 0,
      bottom: 183,
      left: 0,
    });
  });

  it('a corner box moves the subject off the middle only as far as it must', () => {
    const [width, height] = [900, 400];
    const corner = rect(760, 12, 890, 54);
    const stage = document.createElement('div');
    const box = document.createElement('div');
    box.dataset.inset = 'corner';
    box.getBoundingClientRect = () => corner;
    stage.append(box);
    const host = document.createElement('div');
    host.getBoundingClientRect = () => rect(0, 0, width, height);
    for (const aspect of [0.5, 1, 1.6, 2, 3, 6]) {
      const i = measureInsets(host, stage, NO_INSETS, aspect);
      const tall = Math.min((width - i.left - i.right) / aspect, height - i.top - i.bottom);
      const right = (width + i.left - i.right + tall * aspect) / 2;
      const top = (height + i.top - i.bottom - tall) / 2;
      // Clear of the box, beside it or under it, and never moved more than that asks.
      expect(right <= corner.left - 7.9 || top >= corner.bottom + 7.9, String(aspect)).toBe(true);
      if (i.right > 0) expect(right).toBeCloseTo(corner.left - 8, 9);
      if (i.top > 0) expect(top).toBeCloseTo(corner.bottom + 8, 9);
    }
    // A subject as tall as the stage and far from the box stays in the middle.
    expect(measureInsets(host, stage, NO_INSETS, 1)).toEqual(NO_INSETS);
  });
});
