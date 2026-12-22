import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { stringVibrator } from './string-vibrator';

// The string vibrator against its item: the string's band has n loops at the run's amplitude, its
// ends and nodes still; the hanging masses follow the dial.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'string-vibrator'),
);
const pose = (loops: number, amplitude: number, hangingMass = 0.1): BenchPose => ({
  status: 'running',
  parameters: { loops, hangingMass, frequencyResolution: 0.1 },
  sample: { amplitude },
});

/** The band's half-height at each column, from its top vertices. */
function profile(band: THREE.Mesh): number[] {
  const p = band.geometry.getAttribute('position');
  const out: number[] = [];
  for (let i = 0; i < p.count; i += 2) out.push(p.getY(i));
  return out;
}

describe('string vibrator', () => {
  it('draws n loops at the amplitude: largest at the antinodes, still at the ends and nodes', () => {
    const rig = stringVibrator.rig!(item);
    const band = rig.group.getObjectByName('string') as THREE.Mesh;
    rig.pose(pose(2, 0.01), 0);
    const h = profile(band);
    const last = h.length - 1;
    expect(h[0]).toBeLessThan(0.001);
    expect(h[last / 2]).toBeLessThan(0.001); // the middle is a node with two loops
    expect(h[last / 4]).toBeCloseTo(0.01, 6);
    rig.pose(pose(3, 0.01), 0);
    expect(profile(band)[last / 2]).toBeCloseTo(0.01, 6); // with three, an antinode
  });

  it('hangs a 100 g slot for each 0.1 kg', () => {
    const rig = stringVibrator.rig!(item);
    rig.pose(pose(2, 0, 0.4), 0);
    const brass = rig.group
      .getObjectByName('masses')!
      .children.filter((c) => (c as THREE.Mesh).geometry.type === 'CylinderGeometry' && c.visible);
    expect(brass.length).toBe(1 + 4); // the thread and four slots
  });

  // Phase N5-C: assembled by hand, each part drawn once its piece is fitted.
  it('by hand: each part once fitted; the string sloping to the pulley as high as it is slid', () => {
    const rig = stringVibrator.rig!(item);
    const named = (name: string) => rig.group.getObjectByName(name)!;
    const fitted = new Map<string, PieceState>();
    const byHand = (): BenchPose => ({
      ...pose(2, 0),
      piece: (id) => fitted.get(id) ?? { fitted: false, slide: 0, turn: 0 },
    });
    rig.pose(byHand(), 0);
    for (const name of ['generator', 'pulley', 'string', 'masses']) {
      expect(named(name).visible, name).toBe(false);
    }
    for (const id of ['vibrator', 'string', 'hanger']) {
      fitted.set(id, { fitted: true, slide: 0, turn: 0 });
    }
    fitted.set('pulley', { fitted: true, slide: 0.015, turn: 0 });
    rig.pose(byHand(), 0);
    for (const name of ['generator', 'pulley', 'string', 'masses']) {
      expect(named(name).visible, name).toBe(true);
    }
    const h = profile(named('string') as THREE.Mesh);
    expect(h[0]).toBeCloseTo(0.0007, 6); // the spindle end level (the thread's half-height)
    expect(h[h.length - 1]! - h[0]!).toBeCloseTo(0.015, 6); // up to the pulley's top
    expect(named('pulley').position.y).toBeCloseTo(0.015, 12);
    fitted.set('pulley', { fitted: true, slide: 0, turn: 0 });
    rig.pose(byHand(), 0);
    expect(profile(named('string') as THREE.Mesh).at(-1)).toBeCloseTo(0.0007, 6); // level
  });

  // Phase N8d: the pulley clamped turned back over the bench — the hanger rests on the board.
  it('a pulley turned back (quarter 2): the hanger comes down to rest on the board', () => {
    const rig = stringVibrator.rig!(item);
    const masses = rig.group.getObjectByName('masses')!;
    const fitted = new Map<string, PieceState>();
    for (const id of ['vibrator', 'string', 'hanger']) {
      fitted.set(id, { fitted: true, slide: 0, turn: 0 });
    }
    const hand = (quarter: number): BenchPose => ({
      ...pose(2, 0, 0.2),
      piece: (id) =>
        id === 'pulley'
          ? { fitted: true, slide: 0, turn: 0, quarter }
          : (fitted.get(id) ?? { fitted: false, slide: 0, turn: 0 }),
    });
    rig.pose(hand(0), 0);
    expect(masses.position.y).toBe(0);
    rig.pose(hand(2), 0);
    // Two slots hang: the lowest one's underside (0.26 − 0.135 − 0.02 − 0.01 = 0.095 above the
    // board) comes down to the board's top, a millimetre clear.
    expect(masses.position.y).toBeCloseTo(-0.094, 6);
    rig.pose(hand(0), 0);
    expect(masses.position.y).toBe(0);
  });
});
