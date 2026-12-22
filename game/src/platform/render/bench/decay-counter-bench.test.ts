import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { decayCounterBench } from './decay-counter-bench';

// Phase N5-C: worked by hand, the counter is a piece — its lamp is drawn once it is fitted, lit
// with the count rate as at a desk (grade12-benches.test.ts).

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'decay-counter'),
);

describe('decay counter bench by hand', () => {
  it('draws the lamp once the counter is fitted, lit with the count rate', () => {
    const rig = decayCounterBench.rig!(item);
    const lamp = rig.group.getObjectByName('lamp') as THREE.Mesh;
    let counter: PieceState = { fitted: false, slide: 0, turn: 0 };
    const pose = (countRate: number): BenchPose => ({
      status: 'running',
      parameters: {},
      sample: { countRate },
      piece: () => counter,
    });
    rig.pose(pose(25), 0);
    expect(lamp.visible).toBe(false);
    counter = { fitted: true, slide: 0, turn: 0 };
    rig.pose(pose(25), 0);
    expect(lamp.visible).toBe(true);
    expect((lamp.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.75, 12);
  });
});
