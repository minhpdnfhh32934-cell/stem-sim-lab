import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setMetal, useMetalStore } from './metalStore';
import { MetalStage } from './metalViews';

const initial = useMetalStore.getState();
afterEach(() => {
  act(() => {
    useMetalStore.setState(initial, true);
  });
});

const verdict = (metal: string, reagent: string) => {
  setMetal({ tab: 'reactions', metal, reagent });
  const { container } = render(<MetalStage />);
  return {
    text: container.querySelector('.metal-verdict')?.textContent,
    note: container.querySelector('.ec-note')?.textContent ?? null,
  };
};

describe('metals: E° says a reaction may happen, not that it is seen', () => {
  it.each([
    ['Fe', 'water'],
    ['Al', 'water'],
    ['Zn', 'water'],
    ['Pb', 'acid'],
  ])('%s with %s', (metal, reagent) => {
    const v = verdict(metal, reagent);
    expect(v.text).toBe('Có thể phản ứng (xét theo E°)');
    expect(v.note).toContain('không cho biết phản ứng nhanh hay chậm');
  });

  it('the other verdicts keep their words', () => {
    expect(verdict('Fe', 'acid')).toEqual({ text: 'Có phản ứng', note: null });
    expect(verdict('Pb', 'water').text).toBe('Không phản ứng');
    expect(verdict('Mg', 'water').text).toBe('Có phản ứng');
    expect(verdict('Na', 'water').text).toBe('Có phản ứng');
  });
});
