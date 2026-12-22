import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DarkroomGlow } from './darkroomGlow';
import { SPECTRUM } from './dress/darkroom';
import { Palette } from './palette';

// The optics darkroom's slow light (Phú 2026-12-11): the spark runs along the laser's path, the
// spectrum's glow flows within its range, nothing moves while the room sleeps or with reduced motion.

const path = [new THREE.Vector3(0, 3, 0), new THREE.Vector3(0, 3, 6), new THREE.Vector3(1, 4, 6)];

function setUp(still = false) {
  const palette = new Palette();
  const glow = new DarkroomGlow(palette, still);
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  glow.add('booth', group, path, materials);
  const spark = group.children[0] as THREE.Mesh;
  return { palette, glow, group, materials, spark };
}

describe('the darkroom glow', () => {
  it('adds one spark to its room, owned by the room group, casting nothing', () => {
    const { group, materials, spark } = setUp();
    expect(group.children).toHaveLength(1);
    expect(materials).toEqual([spark.material]);
    expect(spark.userData).toMatchObject({ part: 'skirting', roomId: 'booth' });
    expect(spark.position.toArray()).toEqual([0, 3, 0]);
  });

  it('runs the spark along the path at its speed, the glows within their ranges', () => {
    const { palette, glow, spark } = setUp();
    glow.update(1, () => true); // 2.4 m along the first leg
    expect(spark.position.x).toBeCloseTo(0, 9);
    expect(spark.position.z).toBeCloseTo(2.4, 9);
    glow.update(1.5, () => true); // 6 m: the first turn
    expect(spark.position.z).toBeCloseTo(6, 9);
    for (const finish of SPECTRUM) {
      const k = palette.finish(finish).emissiveIntensity;
      expect(k).toBeGreaterThanOrEqual(0.72 - 1e-9);
      expect(k).toBeLessThanOrEqual(1 + 1e-9);
    }
    const laser = palette.finish('laser-green').emissiveIntensity;
    expect(laser).toBeGreaterThan(0.7);
    expect(laser).toBeLessThanOrEqual(1);
  });

  it('holds still while its room sleeps, and forgets a cleared group', () => {
    const { glow, group, spark } = setUp();
    glow.update(1, () => false);
    expect(spark.position.toArray()).toEqual([0, 3, 0]);
    glow.drop(group);
    glow.update(1, () => true);
    expect(spark.position.toArray()).toEqual([0, 3, 0]);
  });

  it('with reduced motion: no spark drawn, nothing changes', () => {
    const { palette, glow, spark } = setUp(true);
    expect(spark.visible).toBe(false);
    glow.update(2, () => true);
    expect(spark.position.toArray()).toEqual([0, 3, 0]);
    expect(palette.finish('spectrum-red').emissiveIntensity).toBe(1);
  });
});
