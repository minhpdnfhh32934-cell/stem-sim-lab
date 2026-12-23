import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { workMat } from './work-mat';

// The circuit work position's mat against its item: the mat is the item's box, a printed square
// lies on its top at each mount, nothing moves (no rig).
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'circuit-work-mat'),
);

describe('work mat', () => {
  it('prints a square on its top at every mount, inside the mat', () => {
    const frame = workMat.frame(item, null as unknown as THREE.MeshStandardMaterial);
    const marks = frame.parts.getObjectByName('mount-marks') as THREE.Mesh;
    expect(marks).toBeDefined();
    marks.geometry.computeBoundingBox();
    const box = marks.geometry.boundingBox!;
    const [w, h, d] = item.visual.size;
    expect(box.min.y).toBeCloseTo(h / 2, 9); // on the top face
    expect(box.max.x).toBeLessThanOrEqual(w / 2);
    expect(box.min.x).toBeGreaterThanOrEqual(-w / 2);
    expect(box.max.z).toBeLessThanOrEqual(d / 2);
    expect(box.min.z).toBeGreaterThanOrEqual(-d / 2);
    expect(item.mounts?.length).toBe(3);
    expect('rig' in workMat).toBe(false);
    frame.dispose();
  });
});
