import { describe, expect, it, vi } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { testKit } from '@/biology/view3d/testing';
import { Built, addMeter, benchMaterials, dialMarks, meterRange } from './electricBench';

/** What is written on the dial of a meter of this range, in order (jsdom has no 2D canvas). */
function printedOn(unit: string, full: number): string[] {
  const texts: string[] = [];
  const nothing = () => undefined;
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        fillRect: nothing,
        beginPath: nothing,
        arc: nothing,
        stroke: nothing,
        moveTo: nothing,
        lineTo: nothing,
        fillText: (text: string) => texts.push(text),
      }) as unknown as CanvasRenderingContext2D,
  );
  const { kit } = testKit();
  addMeter(kit, new Built(kit, kit.scene), benchMaterials(kit), kit.scene, {
    at: [0, 0, 0],
    unit,
    full,
    locale: 'vi',
    name: 'meter',
  });
  spy.mockRestore();
  kit.dispose();
  return texts;
}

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

  it('of a small range is printed in mA, µA …: no mark but the first reads 0', () => {
    // The smallest typed currents: I = 0,1 mA stands on a meter of 200 µA.
    expect(printedOn('A', meterRange(1e-4))).toEqual(['0', '100', '200', 'µA']);
    expect(printedOn('A', 0.005)).toEqual(['0', '1', '2', '3', '4', '5', 'mA']);
    expect(printedOn('V', 2e-3)).toEqual(['0', '0,5', '1', '1,5', '2', 'mV']);
    // The ranges of the sliders keep their unit.
    expect(printedOn('A', 0.2)).toEqual(['0', '0,1', '0,2', 'A']);
    expect(printedOn('A', 5)).toEqual(['0', '1', '2', '3', '4', '5', 'A']);
    const factor: Record<string, number> = { p: 1e-12, n: 1e-9, µ: 1e-6, m: 1e-3 };
    for (let k = -12; k <= 5; k++)
      for (const lead of [1, 2, 5]) {
        const full = Number(`${String(lead)}e${String(k)}`);
        const texts = printedOn('A', full);
        const unit = texts.pop() ?? '';
        const value = (s: string) =>
          Number(s.replaceAll('.', '').replace(',', '.')) *
          (unit.length > 1 ? (factor[unit[0] ?? ''] ?? NaN) : 1);
        expect(texts[0]).toBe('0');
        texts.forEach((s, i) => {
          expect(value(s) / full, `${s} ${unit} of ${String(full)}`).toBeCloseTo(
            i / (texts.length - 1),
            9,
          );
        });
      }
  });

  it('past the prefixes a power of ten is printed, never a row of zeros', () => {
    expect(printedOn('A', meterRange(1e-24))).toEqual(['0', '0,5', '1', '1,5', '2', '× 10⁻²⁴ A']);
    expect(printedOn('A', 5e-13)).toEqual(['0', '1', '2', '3', '4', '5', '× 10⁻¹³ A']);
    for (const v of [5e-324, 2e-323])
      expect(printedOn('A', meterRange(v)).join(' ')).toBe('0 0,5 1 1,5 2 × 10⁻³⁰⁰ A');
    expect(printedOn('A', meterRange(1.7e308)).join(' ')).toBe('0 0,2 0,4 0,6 0,8 1 × 10³⁰⁸ A');
    expect(printedOn('V', 1e6)).toEqual(['0', '0,2', '0,4', '0,6', '0,8', '1', '× 10⁶ V']);
    for (const v of [1e-300, 1e-24, 1e-9, 1, 1e9, 1e300])
      for (const s of printedOn('A', meterRange(v)).slice(0, -1))
        expect(s.length, `${s} of ${String(v)}`).toBeLessThanOrEqual(7);
  });

  it('1000 reads 0, 500, 1.000; 200 reads 0, 100, 200; 10 has every second number', () => {
    const text = (v: number) => formatNumber('vi', v);
    expect(dialMarks(1000, text)).toEqual({ parts: 10, small: 2, every: 5 });
    expect(dialMarks(200, text)).toEqual({ parts: 4, small: 5, every: 2 });
    expect(dialMarks(10, text)).toEqual({ parts: 5, small: 5, every: 1 });
  });
});
