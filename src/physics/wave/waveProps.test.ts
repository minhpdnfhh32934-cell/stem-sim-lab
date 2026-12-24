import { expect, it } from 'vitest';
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
