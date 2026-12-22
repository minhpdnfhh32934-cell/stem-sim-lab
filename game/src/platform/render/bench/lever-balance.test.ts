import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { HANGER_LAYOUT } from '../props/moment-of-force';
import { leverBalance } from './lever-balance';

// The lever balance against its item: the bar turns with the run's tilt (+: right end down), the
// hangers stand at the dialled distances and hang plumb, each carrying its 50 g slots.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'lever-balance'),
);
const pose = (tilt: number, d1 = 0.15, d2 = 0.3, m1 = 0.1, m2 = 0.05): BenchPose => ({
  status: 'running',
  parameters: { mass1: m1, distance1: d1, mass2: m2, distance2: d2 },
  sample: { tilt },
});

function build() {
  const rig = leverBalance.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Object3D;
  return { rig, named };
}

describe('lever balance bench', () => {
  it('turns the bar with the tilt, right end down for +', () => {
    const { rig, named } = build();
    rig.pose(pose(10), 0);
    expect(named('bar').rotation.z).toBeCloseTo((-10 * Math.PI) / 180, 12);
    // The right hanger is now lower than the left one.
    expect(named('hanger-2').position.y).toBeLessThan(named('hanger-1').position.y);
  });

  it('hangs each hanger at its distance, its slots for its mass, plumb', () => {
    const { rig, named } = build();
    rig.pose(pose(0, 0.1, 0.25, 0.15, 0.05), 0);
    expect(named('hanger-1').position.x).toBeCloseTo(-0.1, 12);
    expect(named('hanger-2').position.x).toBeCloseTo(0.25, 12);
    expect(named('hanger-1').rotation.z).toBe(0);
    // The slotted masses on each hanger, over its own 50 g: 150 g is two, 50 g none.
    const shown = (name: string) =>
      named(name).children.filter((c) => c.name.startsWith('slot-') && c.visible).length;
    expect(shown('hanger-1')).toBe(2);
    expect(shown('hanger-2')).toBe(0);
    rig.pose(pose(0, 0.1, 0.25, 0.2, 0.1), 0);
    expect(shown('hanger-1')).toBe(3);
    expect(shown('hanger-2')).toBe(1);
  });

  it('hangs the hook’s top in the bar’s hole: the hanger’s top is at the bar, plumb below it', () => {
    const { rig, named } = build();
    rig.pose(pose(0, 0.1, 0.25), 0);
    // Bar level: both hangers at the same height; the hook's top 3 mm above the bar's middle line.
    const pivot = named('bar').position.y;
    expect(named('hanger-1').position.y + HANGER_LAYOUT.hookTop).toBeCloseTo(pivot + 0.003, 12);
    expect(named('hanger-2').position.y).toBeCloseTo(named('hanger-1').position.y, 12);
  });

  // Phase N8d: the bar hung by the other hole sits 5 cm right of the pivot, and the marks are read
  // from its middle: a hanger at the mark d is d − 0.05 (left) or d + 0.05 (right) from the pivot.
  it('draws a bar hung by the wrong hole off centre, the hangers at the marks’ true distances', () => {
    const { rig, named } = build();
    const states: Record<string, PieceState> = {};
    const byHand: BenchPose = {
      ...pose(0, 0.15, 0.25),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    };
    for (const id of ['bar', 'nut', 'hanger-left', 'hanger-right']) {
      states[id] = { fitted: true, slide: 0, turn: 0 };
    }
    rig.pose(byHand, 0);
    expect(named('bar-wood').position.x).toBe(0);
    expect(named('hanger-1').position.x).toBeCloseTo(-0.15, 12);
    states.bar = { fitted: true, slide: 0, turn: 0, mistaken: true };
    rig.pose(byHand, 0);
    expect(named('bar-wood').position.x).toBeCloseTo(0.05, 12);
    expect(named('hanger-1').position.x).toBeCloseTo(-0.1, 12); // 0.15 − 0.05
    expect(named('hanger-2').position.x).toBeCloseTo(0.3, 12); // 0.25 + 0.05
    // The pivot (the swing group) stays where it is.
    expect(named('bar').position.x).toBe(0);
  });

  it('draws the nut as far out on its thread as it is turned: 2 mm per turn', () => {
    const { rig, named } = build();
    const states: Record<string, PieceState> = {};
    const byHand: BenchPose = {
      ...pose(0),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    };
    states.bar = { fitted: true, slide: 0, turn: 0 };
    states.nut = { fitted: true, slide: 0, turn: 0 };
    rig.pose(byHand, 0);
    const home = named('nut').position.x;
    states.nut = { fitted: true, slide: 0, turn: 270 };
    rig.pose(byHand, 0);
    expect(named('nut').position.x - home).toBeCloseTo((270 * 0.002) / 360, 12); // 1.5 mm
  });

  it('draws the bar level without a run', () => {
    const { rig, named } = build();
    rig.pose(pose(NaN), 0);
    expect(named('bar').rotation.z).toBeCloseTo(0, 12);
  });

  it('by hand (Phase N3): draws the bar, its nut, each hanger and the sensor only once fitted', () => {
    const { rig, named } = build();
    const states: Record<string, PieceState> = {};
    const byHand: BenchPose = {
      ...pose(0),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    };
    const parts = ['bar', 'nut', 'hanger-1', 'hanger-2', 'sensor'];
    rig.pose(byHand, 0);
    for (const part of parts) expect(named(part).visible, part).toBe(false);
    for (const id of ['bar', 'nut', 'hanger-left', 'hanger-right', 'rotary-sensor']) {
      states[id] = { fitted: true, slide: 0, turn: 0 };
    }
    rig.pose(byHand, 0);
    for (const part of parts) expect(named(part).visible, part).toBe(true);
    // The bar off: nothing hangs from it.
    states.bar = { fitted: false, slide: 0, turn: 0 };
    rig.pose(byHand, 0);
    expect(named('hanger-1').visible).toBe(false);
  });

  it('puts the hangers where their pieces slide on the bar’s mounts (Phase N3)', () => {
    const bar = ItemDefinitionSchema.parse(
      (bundledContent.items as { id: string }[]).find((i) => i.id === 'lever-bar'),
    );
    const { rig, named } = build();
    rig.pose(pose(0, 0.2, 0.05), 0);
    const left = bar.mounts?.find((m) => m.id === 'left');
    const right = bar.mounts?.find((m) => m.id === 'right');
    expect(named('hanger-1').position.x).toBeCloseTo((left?.slide?.axis[0] ?? NaN) * 0.2, 12);
    expect(named('hanger-2').position.x).toBeCloseTo((right?.slide?.axis[0] ?? NaN) * 0.05, 12);
    expect(left?.slide?.range).toEqual([0.05, 0.25]);
    expect(right?.slide?.range).toEqual([0.05, 0.3]);
  });
});
