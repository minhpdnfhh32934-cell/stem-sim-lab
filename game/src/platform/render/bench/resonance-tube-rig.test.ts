import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { resonanceTubeRig } from './resonance-tube-rig';

// The resonance tube against its item: the water's surface falls as the column grows, the
// reservoir's surface at the same height. (Freeing and fitting the room: registry.test.ts,
// apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'resonance-tube-rig'),
);
const pose = (column: number): BenchPose => ({
  status: 'running',
  parameters: { frequency: 512, temperature: 20, rulerResolution: 0.001 },
  sample: { column },
});

describe('resonance tube rig', () => {
  it('lowers the water by the column, the reservoir with it', () => {
    const rig = resonanceTubeRig.rig!(item);
    const tube = rig.group.getObjectByName('tube') as THREE.Object3D;
    const water = rig.group.getObjectByName('water') as THREE.Mesh;
    const reservoir = rig.group.getObjectByName('reservoir') as THREE.Object3D;
    rig.pose(pose(0.1), 0);
    const [w1, r1] = [water.scale.y, reservoir.position.y];
    rig.pose(pose(0.4), 0);
    expect(w1 - water.scale.y).toBeCloseTo(0.3, 12);
    expect(r1 - reservoir.position.y).toBeCloseTo(0.3, 12);
    // The two surfaces at one height: the tube's water top (from its foot) and the reservoir's centre.
    expect(tube.position.y + water.scale.y).toBeCloseTo(reservoir.position.y, 12);
  });

  // Phase N5-C: the tube and its water drawn once clamped, leaning by the clamp's turn.
  it('by hand: the tube once clamped, turned in its clamp by the hand’s degrees', () => {
    const rig = resonanceTubeRig.rig!(item);
    const tube = rig.group.getObjectByName('tube') as THREE.Object3D;
    let state: PieceState = { fitted: false, slide: 0, turn: 0 };
    const byHand = (): BenchPose => ({ ...pose(0.1), piece: () => state });
    rig.pose(byHand(), 0);
    expect(tube.visible).toBe(false);
    state = { fitted: true, slide: 0, turn: 3 };
    rig.pose(byHand(), 0);
    expect(tube.visible).toBe(true);
    expect(tube.rotation.x).toBeCloseTo((3 * Math.PI) / 180, 12);
    state = { fitted: true, slide: 0, turn: 0 };
    rig.pose(byHand(), 0);
    expect(tube.rotation.x).toBe(0); // upright
  });
});
