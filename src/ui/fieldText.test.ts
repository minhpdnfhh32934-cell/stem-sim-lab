import { describe, expect, it } from 'vitest';
import { fieldText, parseCount, parseField } from './fieldText';

describe('number field text (UI-17)', () => {
  it('shows a decimal comma in Vietnamese, a point in English, no grouping', () => {
    expect(fieldText('vi', 0.25)).toBe('0,25');
    expect(fieldText('vi', -0.04)).toBe('−0,04');
    expect(fieldText('vi', 9.81)).toBe('9,81');
    expect(fieldText('vi', 12345.6)).toBe('12345,6');
    expect(fieldText('en', 0.25)).toBe('0.25');
    // Computed values are short; one that ends within 6 digits is written whole.
    expect(fieldText('vi', 1 / 3)).toBe('0,3333');
    expect(fieldText('vi', Math.PI)).toBe('3,142');
    expect(fieldText('vi', 0.123456)).toBe('0,123456');
    expect(fieldText('vi', 30 * (1 + 1e-15))).toBe('30');
  });

  it('as many digits as keep what the page says of the number true', () => {
    const acid = (pH: number) => pH < 7;
    expect(fieldText('vi', 6.9999999)).toBe('7');
    expect(fieldText('vi', 6.9999999, acid)).toBe('6,9999999');
    expect(fieldText('en', 7 - 1 / 3e5, acid)).toBe('6.999997');
    expect(fieldText('vi', 4.123456789, acid)).toBe('4,123');
  });

  it('one "." or "," is the decimal mark, in either language; every typed digit is kept', () => {
    for (const [text, v] of [
      ['0.125', 0.125],
      ['0.005', 0.005],
      ['-0.125', -0.125],
      ['2.500', 2.5],
      ['9.81', 9.81],
      ['9,81', 9.81],
      ['1.000', 1],
      ['0,125', 0.125],
      ['1,000', 1],
      [' −0,04 ', -0.04],
      ['33,33333333', 33.33333333],
      ['2e-3', 0.002],
    ] as const)
      expect(parseField(text), text).toBe(v);
  });

  it('two separators, hex, Infinity, out-of-range and empty text are refused', () => {
    for (const text of ['1.000.5', '1.000,5', '0x10', 'Infinity', '1e400', '', 'abc'])
      expect(parseField(text), text).toBeNaN();
  });

  it('a count: whole groups of three after the language’s own mark are thousands', () => {
    expect(parseCount('vi', '1.200')).toBe(1200);
    expect(parseCount('vi', ' 12.500 ')).toBe(12_500);
    expect(parseCount('vi', '1.000.000')).toBe(1_000_000);
    expect(parseCount('en', '1,200')).toBe(1200);
    expect(parseCount('en', '100,000')).toBe(100_000);
  });

  it('a count: a space of any kind between whole groups of three is a thousands mark too', () => {
    for (const locale of ['vi', 'en'] as const) {
      for (const [text, v] of [
        ['1 200', 1200],
        ['1\u00a0200', 1200],
        ['1\u202f200', 1200],
        [' 12 000 ', 12_000],
        ['1 000 000', 1_000_000],
      ] as const)
        expect(parseCount(locale, text), `${locale} ${text}`).toBe(v);
      // Half-typed groups, two marks at once, and two spreadsheet cells are not one number.
      for (const text of [
        '1 2',
        '1 20',
        '1 2000',
        '0 125',
        '1  200',
        '1 200,5',
        '1 200.000',
        '120\t200',
      ])
        expect(parseCount(locale, text), `${locale} ${text}`).toBeNaN();
    }
  });

  it('a count: every other text is read as in the other fields, in both languages', () => {
    for (const locale of ['vi', 'en'] as const)
      for (const [text, v] of [
        ['1200', 1200],
        ['1.2', 1.2],
        ['1,2', 1.2],
        ['1.20', 1.2],
        ['1.2000', 1.2],
        ['0.125', 0.125],
        ['0,125', 0.125],
        ['9.81', 9.81],
        ['9,81', 9.81],
        ['1234.567', 1234.567],
        ['-1.200', -1.2],
        ['7,', 7],
      ] as const)
        expect(parseCount(locale, text), `${locale} ${text}`).toBe(v);
    // The other language's mark stays a decimal mark.
    expect(parseCount('en', '1.200')).toBe(1.2);
    expect(parseCount('vi', '1,200')).toBe(1.2);
    for (const text of ['1.200,5', '1,200.5', '12.34.567', '1.200.', '', 'abc'])
      for (const locale of ['vi', 'en'] as const)
        expect(parseCount(locale, text), `${locale} ${text}`).toBeNaN();
  });
});
