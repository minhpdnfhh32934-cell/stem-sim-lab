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
});
