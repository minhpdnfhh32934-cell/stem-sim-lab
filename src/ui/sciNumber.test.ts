import { describe, expect, it } from 'vitest';
import { sci } from './sciNumber';

describe('sci', () => {
  it('keeps its significant digits between 0,01 and 10 000 too', () => {
    // λ = ln2 / 55 s: with 0,013 the activity λN₀ would not come out as the 12 600 Bq shown beside it.
    expect(sci('vi', Math.LN2 / 55)).toBe('0,0126');
    expect(sci('vi', 12602.7)).toBe('12.600');
    expect(sci('vi', 0.13)).toBe('0,13');
    expect(sci('en', 0.01234567, 5)).toBe('0.012346');
    expect(sci('vi', 0)).toBe('0');
  });

  it('writes a power of ten without its 1, below zero as well', () => {
    expect(sci('vi', 1e-3)).toBe('10⁻³');
    expect(sci('vi', -1e-3)).toBe('−10⁻³');
    expect(sci('vi', -2.5e-7)).toBe('−2,5·10⁻⁷');
    expect(sci('vi', 9.9999e8)).toBe('10⁹');
    expect(sci('vi', 5e-324)).toBe('4,94·10⁻³²⁴');
  });
});
