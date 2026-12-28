import { describe, expect, it } from 'vitest';
import type { PropPart } from './parts';
import { bounds, expectProp, triangles } from './testing';
import { THINGS_PROPS } from './things';

// The trolley, the desk lamp, the monitor and the wall screen at the size their items ship and at
// 0.8 × that; then what each promises: a top to stand things on, a lamp whose light is its body's.

const SHIPPED = [
  ['trolley', 'box', [0.9, 0.8, 0.5], 900], // equipment-cart
  ['desk-lamp', 'cylinder', [0.16, 0.4, 0.16], 800], // desk-lamp
  ['monitor', 'box', [0.56, 0.42, 0.16], 260], // teacher-pc
  ['wall-screen', 'box', [3.2, 1.8, 0.06], 350], // phys-wall-screen
] as const;

const of = (parts: readonly PropPart[], finish: PropPart['finish']) =>
  bounds(parts.find((p) => p.finish === finish)!.geometry);

describe('equipment that stands about', () => {
  it('covers every builder', () => {
    expect(new Set(SHIPPED.map(([prop]) => prop))).toEqual(new Set(Object.keys(THINGS_PROPS)));
  });

  it.each(SHIPPED)(
    '%s is sound, inside its box and within its budget',
    (prop, shape, size, max) => {
      for (const scale of [1, 0.8]) {
        const scaled = size.map((v) => v * scale);
        expectProp(THINGS_PROPS[prop](scaled), shape, scaled);
      }
      const parts = THINGS_PROPS[prop](size);
      expect(triangles(parts)).toBeLessThanOrEqual(max);
      expect(parts).toHaveLength(2); // a draw each
    },
  );

  it('the trolley’s top is its box’s top, all of it: the balls stand on the box', () => {
    const [w, h, d] = [0.9, 0.8, 0.5];
    const top = of(THINGS_PROPS.trolley([w, h, d]), 'paint');
    expect(top.max.y).toBeCloseTo(h / 2, 6);
    expect(top.min.y).toBeCloseTo(-h / 2, 6); // on its castors
    const sides = [top.min.x, top.max.x, top.min.z, top.max.z];
    [-w / 2, w / 2, -d / 2, d / 2].forEach((v, i) => expect(sides[i]).toBeCloseTo(v, 6));
  });

  it('the screen’s bezel stays off the picture drawn over it (40 mm inside the box)', () => {
    const bezel = THINGS_PROPS['wall-screen']([3.2, 1.8, 0.06]).find(
      (p) => p.finish === 'aluminium',
    )!.geometry;
    const at = bezel.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const inside = Math.abs(at.getX(i)) < 1.56 && Math.abs(at.getY(i)) < 0.86;
      expect(inside).toBe(false);
    }
    expect(bounds(bezel).max.z).toBeLessThanOrEqual(0.03 + 1e-6);
  });

  it('the lamp stands on its base; its shade and bulb are the body, which glows while it is on', () => {
    const parts = THINGS_PROPS['desk-lamp']([0.16, 0.4, 0.16]);
    expect(of(parts, 'steel').min.y).toBeCloseTo(-0.2, 6);
    expect(of(parts, 'body').min.y).toBeGreaterThan(0.05); // over the desk
    expect(parts.map((p) => p.finish)).toEqual(['body', 'steel']); // nothing lit while it is off
  });
});
