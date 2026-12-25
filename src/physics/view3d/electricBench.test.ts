import { describe, expect, it } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { dialMarks } from './electricBench';

describe('the dial of a meter', () => {
  it('never prints numbers of three digits side by side, at any range', () => {
    const text = (v: number) => formatNumber('vi', Number(v.toPrecision(6)));
    for (let k = -3; k <= 4; k++)
      for (const lead of [1, 2, 5]) {
        const full = Number(`${String(lead)}e${String(k)}`);
        const { parts, small, every } = dialMarks(full, text);
        // A number at both ends, on long marks; the short ones divide them evenly.
        expect(parts % every, String(full)).toBe(0);
        expect(Number.isInteger(small)).toBe(true);
        const printed = Array.from({ length: parts / every + 1 }, (_, i) =>
          text((full * i * every) / parts),
        );
        expect(printed.at(-1)).toBe(text(full));
        const long = printed.slice(1, -1).some((s) => s.replace(/\D/g, '').length > 2);
        if (long) expect(printed).toHaveLength(3);
      }
  });

  it('1000 reads 0, 500, 1.000; 200 reads 0, 100, 200; 10 has every second number', () => {
    const text = (v: number) => formatNumber('vi', v);
    expect(dialMarks(1000, text)).toEqual({ parts: 10, small: 2, every: 5 });
    expect(dialMarks(200, text)).toEqual({ parts: 4, small: 5, every: 2 });
    expect(dialMarks(10, text)).toEqual({ parts: 5, small: 5, every: 1 });
  });
});
