import { expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { addRule } from './waveProps';

it('prints the rule on its front alone: seen from behind it reads nothing, never the wrong end', () => {
  const { kit, track, start } = testKit();
  const o = { at: [0, 0, 0] as [number, number, number], length: 1, height: 0.05 };
  const { geometry } = addRule(kit, kit.scene, { ...o, metres: 2, locale: 'vi' });
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  const at = geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    if (normal.getZ(i) > 0.5) expect(uv.getX(i)).toBe(at.getX(i) + 0.5);
    else expect([uv.getX(i), uv.getY(i)]).toEqual([0, 0]);
  }
  // A length that is none ends too: a blank rule.
  for (const metres of [0, -1]) addRule(kit, kit.scene, { ...o, metres, locale: 'vi' });
  expectAllFreed(kit, track, start);
});

/** What a rule prints, left to right (jsdom has no 2D canvas: a stand-in that notes the texts). */
function printedOn(length: number, metres: number) {
  const texts: { text: string; left: number; right: number }[] = [];
  // Arial Bold, which Windows takes for Inter: the widths of its signs (em), 48 px high.
  const em = (c: string) => (/[ .,]/.test(c) ? 0.278 : c === 'm' ? 0.889 : 0.556);
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const ctx = {
      canvas: this,
      textAlign: 'left',
      fillRect: () => undefined,
      measureText: (text: string) => ({
        width: 48 * Array.from(text, em).reduce((a, b) => a + b, 0),
      }),
      fillText: (text: string, x: number) => {
        const w = ctx.measureText(text).width;
        const left = ctx.textAlign === 'center' ? x - w / 2 : x;
        texts.push({ text, left, right: left + w });
      },
    };
    return ctx as unknown as CanvasRenderingContext2D;
  });
  const { kit } = testKit();
  addRule(kit, kit.scene, { at: [0, 0, 0], length, height: 0.045, metres, locale: 'vi' });
  spy.mockRestore();
  kit.dispose();
  return texts.sort((a, b) => a.left - b.left);
}

it('the unit by the zero never runs into the next number', () => {
  // The standing wave's string of 60 cm and shorter ones on the shortest bench, and longer rules.
  for (const [length, metres] of [
    [0.6, 0.6],
    [0.6, 0.24],
    [0.6, 0.12],
    [1, 1],
    [1.8, 6],
  ] as const) {
    const texts = printedOn(length, metres);
    const line = texts.map((t) => t.text).join('|');
    expect(line).toMatch(/^0\| (m|cm|mm)\|/);
    texts.forEach((t, i) => {
      const next = texts[i + 1];
      if (next) expect(t.right, `${line} on ${String(metres)} m`).toBeLessThanOrEqual(next.left);
    });
  }
  // Only the number in the way is left out.
  const short = printedOn(0.6, 0.6).map((t) => t.text);
  expect(short).toEqual(['0', ' cm', ...[10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].map(String)]);
  // Longer: nothing is left out.
  expect(printedOn(1, 1).map((t) => t.text)).toEqual([
    '0',
    ' m',
    ...['0,1', '0,2', '0,3', '0,4', '0,5', '0,6', '0,7', '0,8', '0,9', '1'],
  ]);
});
