import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import type { SessionState } from '../../../simulation/ExperimentSession';
import { rippleTankBench } from './ripple-tank-bench';

// The ripple tank against its item: the dippers S1S2 apart, the probe where the run has it, the
// water still without a run and moving with one. (Freeing and fitting the room: registry.test.ts,
// apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'ripple-tank-bench'),
);
const pose = (status: SessionState, d: number, probe = NaN): BenchPose => ({
  status,
  parameters: { frequency: 20, sourceSeparation: d, rulerResolution: 0.001 },
  sample: { probe },
});

function build() {
  const rig = rippleTankBench.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Mesh;
  const pixels = () =>
    Array.from(
      ((named('water').material as THREE.MeshBasicMaterial).map as THREE.DataTexture).image
        .data as Uint8Array,
    );
  return { rig, named, pixels };
}

describe('ripple tank bench', () => {
  it('stands the dippers S1S2 apart and the probe where the run has it', () => {
    const { rig, named } = build();
    rig.pose(pose('idle', 0.06), 0);
    expect(named('dipper-2').position.x - named('dipper-1').position.x).toBeCloseTo(0.06, 12);
    rig.pose(pose('running', 0.08, 0.012), 0.01);
    expect(named('dipper-2').position.x - named('dipper-1').position.x).toBeCloseTo(0.08, 12);
    expect(named('probe').position.x).toBeCloseTo(0.012, 12);
  });

  it('keeps the water still without a run, moving with one, still again after', () => {
    const { rig, pixels } = build();
    rig.pose(pose('idle', 0.06), 0);
    const still = pixels();
    expect(new Set(still).size).toBeLessThanOrEqual(4); // one colour (RGBA)
    rig.pose(pose('running', 0.06, 0), 0.01);
    const first = pixels();
    expect(new Set(first).size).toBeGreaterThan(50);
    rig.pose(pose('running', 0.06, 0), 0.2);
    expect(pixels()).not.toEqual(first); // the ripples drift
    rig.pose(pose('completed', 0.06, 0.03), 0);
    expect(pixels()).toEqual(still);
  });

  it('draws the dipper bar whose S1S2 is set, and the waves of the water as the tank stands', () => {
    const { rig, named, pixels } = build();
    const bar = (cm: number) => named(`dipper-bar-${cm}`);
    rig.pose(pose('idle', 0.08), 0);
    expect([bar(4).visible, bar(6).visible, bar(8).visible]).toEqual([false, false, true]);
    rig.pose(pose('idle', 0.04), 0);
    expect([bar(4).visible, bar(6).visible, bar(8).visible]).toEqual([true, false, false]);
    // A run on a tilted tank (deeper water at the dippers) has longer waves: another pattern.
    const run = (extra: Record<string, number>): BenchPose => ({
      ...pose('running', 0.06, 0),
      parameters: { frequency: 10, sourceSeparation: 0.06, depth: 0.005, ...extra },
    });
    rig.pose(run({ tilt: 0 }), 0.01);
    const level = pixels();
    rig.pose(run({ tilt: 0.02 }), 0.01);
    expect(pixels()).not.toEqual(level);
  });

  it('by hand: the vibrator, the dippers, the lamp, the ruler and the probe drawn once fitted', () => {
    const { rig, named } = build();
    const fitted = new Set<string>();
    const p: BenchPose = {
      ...pose('idle', 0.06),
      piece: (id) => ({ fitted: fitted.has(id), slide: 0, turn: 0 }),
    };
    const parts = ['vibrator', 'dipper-1', 'dipper-2', 'stroboscope', 'ruler', 'probe'];
    rig.pose(p, 0);
    for (const part of parts) expect(named(part).visible, part).toBe(false);
    fitted.add('dippers'); // hung from nothing: not drawn without the vibrator
    rig.pose(p, 0);
    expect(named('dipper-1').visible).toBe(false);
    for (const id of ['vibrator', 'strobe', 'ruler', 'probe']) fitted.add(id);
    rig.pose(p, 0);
    for (const part of parts) expect(named(part).visible, part).toBe(true);
  });
});
