import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { currentBalance, inductionCoil } from './magnet-benches';

// The magnetism rigs against their items, assembled by hand (Phase N4): each part drawn once its
// piece is fitted; the current balance's magnet turned to α and its wire L long; the induction
// track's carriage and magnet where the run (or the hand) has the magnet, the coil longer for more
// turns. (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const itemOf = (id: string) =>
  ItemDefinitionSchema.parse((bundledContent.items as { id: string }[]).find((i) => i.id === id));
const UNFITTED: PieceState = { fitted: false, slide: 0, turn: 0 };

function byHand(fitted: Set<string>, parameters: Record<string, number>, sample = {}): BenchPose {
  return {
    status: 'idle',
    parameters,
    sample,
    piece: (id) => (fitted.has(id) ? { fitted: true, slide: 0, turn: 0 } : UNFITTED),
  };
}

describe('current balance rig', () => {
  const rig = currentBalance.rig!(itemOf('current-balance'));
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Mesh;

  it('draws the magnet and the loop only once fitted', () => {
    const fitted = new Set<string>();
    rig.pose(byHand(fitted, { angle: 90, wireLength: 0.04 }), 0);
    expect(named('magnet').visible).toBe(false);
    expect(named('loop-4').visible).toBe(false);
    fitted.add('magnet').add('loop');
    rig.pose(byHand(fitted, { angle: 90, wireLength: 0.04 }), 0);
    expect(named('magnet').visible).toBe(true);
    expect(named('loop-4').visible).toBe(true);
  });

  it('turns the magnet to α from the wire and shows the loop whose bottom wire is L long', () => {
    const fitted = new Set(['magnet', 'loop']);
    rig.pose(byHand(fitted, { angle: 90, wireLength: 0.08 }), 0);
    expect(named('magnet').rotation.y).toBeCloseTo(0, 12);
    const shown = () => ['loop-2', 'loop-4', 'loop-8'].filter((name) => named(name).visible);
    expect(shown()).toEqual(['loop-8']);
    rig.pose(byHand(fitted, { angle: 30, wireLength: 0.02 }), 0);
    expect(named('magnet').rotation.y).toBeCloseTo(Math.PI / 3, 12);
    expect(shown()).toEqual(['loop-2']);
  });

  it('turns a magnet stood the other way round half a turn more (N and S swapped)', () => {
    const fitted = new Set(['magnet', 'loop']);
    const reversed: BenchPose = {
      ...byHand(fitted, { angle: 90, wireLength: 0.04 }),
      piece: (id) => ({
        fitted: fitted.has(id),
        slide: 0,
        turn: 0,
        quarter: id === 'magnet' ? 2 : 0,
      }),
    };
    rig.pose(reversed, 0);
    expect(named('magnet').rotation.y).toBeCloseTo(Math.PI, 12);
    rig.pose(byHand(fitted, { angle: 90, wireLength: 0.04 }), 0);
    expect(named('magnet').rotation.y).toBeCloseTo(0, 12);
  });
});

describe('induction track rig', () => {
  const rig = inductionCoil.rig!(itemOf('induction-coil'));
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Mesh;

  it('draws the coil, the carriage and the magnet only once fitted (the magnet on its carriage)', () => {
    const fitted = new Set<string>();
    const params = { turns: 400, polarity: 1 };
    rig.pose(byHand(fitted, params), 0);
    for (const name of ['coil', 'carriage', 'magnet'])
      expect(named(name).visible, name).toBe(false);
    fitted.add('coil').add('magnet');
    rig.pose(byHand(fitted, params), 0);
    expect(named('coil').visible).toBe(true);
    expect(named('magnet').visible).toBe(false); // no carriage to ride on
    fitted.add('carriage');
    rig.pose(byHand(fitted, params), 0);
    expect(named('carriage').visible).toBe(true);
    expect(named('magnet').visible).toBe(true);
  });

  it('moves the carriage and the magnet with magnetPosition, the magnet turned by the pole', () => {
    const fitted = new Set(['coil', 'carriage', 'magnet']);
    rig.pose(byHand(fitted, { turns: 400, polarity: 1 }, { magnetPosition: -0.1, current: 0 }), 0);
    const x0 = named('magnet').position.x;
    rig.pose(byHand(fitted, { turns: 400, polarity: -1 }, { magnetPosition: 0.15, current: 0 }), 0);
    expect(named('magnet').position.x - x0).toBeCloseTo(0.25, 12);
    expect(named('carriage').position.x).toBeCloseTo(named('magnet').position.x, 12);
    expect(named('magnet').rotation.y).toBeCloseTo(Math.PI, 12);
  });

  it('draws a longer winding for more turns (a look only)', () => {
    const fitted = new Set(['coil']);
    rig.pose(byHand(fitted, { turns: 200, polarity: 1 }), 0);
    const short = named('winding').scale.x;
    rig.pose(byHand(fitted, { turns: 800, polarity: 1 }), 0);
    expect(named('winding').scale.x).toBeCloseTo(2 * short, 12);
  });
});
