import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { addMovingLine } from './movingLine';

describe('addMovingLine', () => {
  it('writes each point as the end of one segment and the start of the next, in place', () => {
    const { kit, track, start } = testKit();
    const m = addMovingLine(kit, 3, '#336699', { name: 'string' });
    const attr = m.line.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
    const array = attr.data.array;
    m.set(0, 1, 2, 3);
    m.set(1, 4, 5, 6);
    m.set(2, 7, 8, 9);
    const version = attr.data.version;
    m.commit();
    expect(Array.from(attr.data.array)).toEqual([1, 2, 3, 4, 5, 6, 4, 5, 6, 7, 8, 9]);
    // The same buffer, re-uploaded: nothing is allocated per frame.
    expect(attr.data.array).toBe(array);
    expect(attr.data.version).toBe(version + 1);
    expect(kit.scene.getObjectByName('string')).toBe(m.line);
    expectAllFreed(kit, track, start);
  });
});
