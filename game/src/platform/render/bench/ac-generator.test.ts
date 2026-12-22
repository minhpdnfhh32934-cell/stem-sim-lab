import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { acGenerator } from './ac-generator';

// The AC generator's rig against its item, assembled by hand (Phase N4): the magnet pair and the
// coil drawn once fitted, the coil where the hand slid it along the axle and turned to the run's
// angle; the needle and the bulb with the emf. (Freeing and fitting the room: registry.test.ts,
// apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'ac-generator'),
);
const UNFITTED: PieceState = { fitted: false, slide: 0, turn: 0 };
const parameters = { frequency: 1, turns: 200, field: 0.2, area: 0.01 };

function byHand(pieces: Record<string, PieceState>, sample = {}): BenchPose {
  return { status: 'idle', parameters, sample, piece: (id) => pieces[id] ?? UNFITTED };
}

describe('AC generator rig', () => {
  const rig = acGenerator.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Mesh;

  it('draws the magnet pair and the coil only once fitted', () => {
    rig.pose(byHand({}), 0);
    expect(named('magnets').visible).toBe(false);
    expect(named('coil').visible).toBe(false);
    const on: PieceState = { fitted: true, slide: 0, turn: 0 };
    rig.pose(byHand({ magnets: on, coil: on }), 0);
    expect(named('magnets').visible).toBe(true);
    expect(named('coil').visible).toBe(true);
  });

  it('puts the coil where it is slid along the axle and turns it to the run’s angle', () => {
    // The axle is vertical: a slide moves the coil up or down it, never sideways.
    rig.pose(byHand({ coil: { fitted: true, slide: 0, turn: 0 } }, { angle: 0, emf: 0 }), 0);
    const centred = named('coil').position.clone();
    rig.pose(byHand({ coil: { fitted: true, slide: 0.012, turn: 0 } }, { angle: 90, emf: 0 }), 0);
    expect(named('coil').position.y - centred.y).toBeCloseTo(0.012, 12);
    expect(named('coil').position.x).toBe(centred.x);
    expect(named('coil').position.z).toBe(centred.z);
    expect(named('coil').rotation.y).toBeCloseTo(Math.PI / 2, 12);
  });

  it('turns the magnet pair by the quarter turns it was fitted at, and draws the pair of the field', () => {
    const fitted = (quarter: number): PieceState => ({ fitted: true, slide: 0, turn: 0, quarter });
    rig.pose(byHand({ magnets: fitted(0) }), 0);
    expect(named('magnets').rotation.y).toBe(0);
    rig.pose(byHand({ magnets: fitted(2) }), 0);
    expect(named('magnets').rotation.y).toBeCloseTo(Math.PI, 12);
    // One pair of the three is shown: the one nearest the settings' field.
    for (const [field, label] of [
      [0.05, 0],
      [0.2, 1],
      [0.5, 2],
    ] as const) {
      rig.pose({ ...byHand({ magnets: fitted(0) }), parameters: { ...parameters, field } }, 0);
      const shown = named('magnets').children.filter((c) => c.visible && c.scale.x === 3);
      expect(shown.length, `field ${field}`).toBe(1);
      expect(named('magnets').children.indexOf(shown[0] as THREE.Object3D), `${field}`).toBe(label);
    }
  });

  it('draws the motor’s belt once the motor is on the base', () => {
    rig.pose(byHand({}), 0);
    expect(named('belt').visible).toBe(false);
    rig.pose(byHand({ motor: { fitted: true, slide: 0, turn: 0 } }), 0);
    expect(named('belt').visible).toBe(true);
  });

  it('swings the needle with the emf against the coming peak NBAω', () => {
    const e0 = 200 * 0.2 * 0.01 * 2 * Math.PI;
    rig.pose(byHand({}, { angle: 0, emf: 0 }), 0);
    expect(named('needle').rotation.z).toBeCloseTo(0, 12);
    rig.pose(byHand({}, { angle: 90, emf: e0 }), 0);
    expect(named('needle').rotation.z).toBeCloseTo((-50 * Math.PI) / 180, 12);
  });
});
