import { describe, expect, it } from 'vitest';
import { twinDrop3DLabel, twinDropHeightChips } from './presentation';

describe('twinDrop 3D accessible labels', () => {
  it('announces the same precise heights shown in the visible chips', () => {
    const chips = twinDropHeightChips('en', 149, 150);
    expect(chips).toEqual(['h₁ = 149 m', 'h₂ = 150 m']);
    expect(twinDrop3DLabel('Two shots dropped', chips)).toBe(
      'Two shots dropped (3D): h₁ = 149 m, h₂ = 150 m',
    );
  });
});
