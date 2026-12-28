import { expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { addScale } from './labParts';

it('prints a scale on its front alone: seen from behind it reads nothing, never the wrong end', () => {
  const { kit, track, start } = testKit();
  for (const upright of [false, true]) {
    const { geometry } = addScale(kit, kit.scene, {
      from: -0.4,
      to: 0.4,
      width: 0.03,
      ratio: 1,
      upright,
      locale: 'vi',
    });
    const uv = geometry.getAttribute('uv');
    const normal = geometry.getAttribute('normal');
    const at = geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) {
      if (normal.getZ(i) > 0.5) expect(uv.getX(i)).toBe(at.getX(i) + 0.5);
      // The lower right corner: past the marks of an upright scale, under those of a level one.
      else expect([uv.getX(i), uv.getY(i)]).toEqual([1, 0]);
    }
  }
  expectAllFreed(kit, track, start);
});
