import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { pressureTank } from './pressure-tank';

// The pressure tank against its item: the probe goes down with the run, the manometer's columns
// part by its Δh (the probe's side down), the liquid's colour follows the dial.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'pressure-tank'),
);
const pose = (liquid: number, probeDepth: number, manometerDifference: number): BenchPose => ({
  status: 'running',
  parameters: { liquid, depth: 0.2, rulerResolution: 0.001 },
  sample: { probeDepth, manometerDifference },
});

function build() {
  const rig = pressureTank.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Mesh;
  return { rig, named };
}

describe('pressure tank', () => {
  it('lowers the probe by its depth', () => {
    const { rig, named } = build();
    rig.pose(pose(0, 0, 0), 0);
    const top = named('probe').position.y;
    rig.pose(pose(0, 0.12, 0.12), 0);
    expect(top - named('probe').position.y).toBeCloseTo(0.12, 12);
  });

  it('parts the manometer’s columns by Δh, the probe’s side down', () => {
    const { rig, named } = build();
    rig.pose(pose(0, 0, 0), 0);
    expect(named('left-column').scale.y).toBeCloseTo(named('right-column').scale.y, 12);
    rig.pose(pose(0, 0.2, 0.2), 0);
    expect(named('right-column').scale.y - named('left-column').scale.y).toBeCloseTo(0.2, 12);
  });

  it('shows the dialled liquid', () => {
    const { rig, named } = build();
    rig.pose(pose(0, 0, 0), 0);
    const water = named('liquid').material;
    rig.pose(pose(2, 0, 0), 0);
    expect(named('liquid').material).not.toBe(water);
  });
});

describe('pressure tank by hand (Phase N5-A)', () => {
  /** The pieces named fitted, slid as given; no run. */
  const handPose = (fitted: Record<string, number>): BenchPose => ({
    status: 'configured',
    parameters: { liquid: 1, depth: 0.15, rulerResolution: 0.001 },
    sample: {},
    piece: (id) =>
      id in fitted
        ? { fitted: true, slide: fitted[id] ?? 0, turn: 0 }
        : { fitted: false, slide: 0, turn: 0 },
  });

  it('draws the liquid, the probe with its stop and the manometer only once fitted', () => {
    const { rig, named } = build();
    rig.pose(handPose({}), 0);
    for (const name of ['liquid', 'probe', 'depth-stop', 'manometer']) {
      expect(named(name).visible, name).toBe(false);
    }
    rig.pose(handPose({ liquid: 0, probe: 0.15, manometer: 0.01 }), 0);
    for (const name of ['liquid', 'probe', 'depth-stop', 'manometer']) {
      expect(named(name).visible, name).toBe(true);
    }
    // The stop's marker 15 cm under the surface, where the probe (still at the surface) will stop.
    expect(named('probe').position.y - named('depth-stop').position.y).toBeCloseTo(0.15, 12);
    // The manometer's scale where the hand slid it, 1 cm off its zero.
    expect(named('manometer-scale').position.y).toBeCloseTo(0.01, 12);
    rig.dispose();
  });
});
