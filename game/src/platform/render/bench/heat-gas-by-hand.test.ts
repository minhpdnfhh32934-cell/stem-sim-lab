import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { boyleSyringe, gasColumn } from './gas-benches';
import { iceFunnels, joulemeterCalorimeter } from './thermal-benches';

// The heat and gas benches assembled by hand (Phase N5-A): each rig draws a part only once its
// piece is fitted (`BenchPose.piece`), where the hand slid it; before a run the plunger stands at
// the V0 drawn and the bead at L0. (The rigs following the run: grade12-benches.test.ts.)

const itemOf = (id: string) =>
  ItemDefinitionSchema.parse((bundledContent.items as { id: string }[]).find((i) => i.id === id));
const part = (rig: { group: THREE.Object3D }, name: string) =>
  rig.group.getObjectByName(name) as THREE.Object3D;

/** A by-hand pose: the pieces named fitted (slid as given), the others not; no run. */
function handPose(
  fitted: Record<string, number>,
  parameters: Record<string, number> = {},
  sample: Record<string, number> = {},
): BenchPose {
  const states = new Map<string, PieceState>(
    Object.entries(fitted).map(([id, slide]) => [id, { fitted: true, slide, turn: 0 }]),
  );
  const none: PieceState = { fitted: false, slide: 0, turn: 0 };
  return {
    status: 'configured',
    parameters,
    sample,
    piece: (id) => states.get(id) ?? none,
  };
}

describe('heat and gas benches by hand', () => {
  it('draws the calorimeter’s thermometer and heater only once fitted', () => {
    const rig = joulemeterCalorimeter.rig!(itemOf('joulemeter-calorimeter'));
    rig.pose(handPose({}), 0);
    expect(part(rig, 'thermometer-set').visible).toBe(false);
    expect(part(rig, 'heater').visible).toBe(false);
    rig.pose(handPose({ heater: 0, thermometer: 0 }), 0);
    expect(part(rig, 'thermometer-set').visible).toBe(true);
    expect(part(rig, 'heater').visible).toBe(true);
    rig.dispose();
  });

  it('draws the funnel heater once fitted and stands each beaker on its balance', () => {
    const rig = iceFunnels.rig!(itemOf('ice-funnels'));
    rig.pose(handPose({}), 0);
    expect(part(rig, 'heater').visible).toBe(false);
    const low = part(rig, 'beaker-heated').parent!.position.y;
    rig.pose(handPose({ heater: 0, 'balance-heated': 0 }), 0);
    expect(part(rig, 'heater').visible).toBe(true);
    const high = part(rig, 'beaker-heated').parent!.position.y;
    expect(high - low).toBeCloseTo(0.03, 12); // the balance's height
    rig.dispose();
  });

  it('draws the syringe, its plunger at the V0 drawn, and the gauge only once fitted', () => {
    const rig = boyleSyringe.rig!(itemOf('boyle-syringe'));
    rig.pose(handPose({}, { startVolume: 60e-6 }), 0);
    expect(part(rig, 'syringe').visible).toBe(false);
    expect(part(rig, 'plunger').visible).toBe(false);
    expect(part(rig, 'gauge').visible).toBe(false);
    rig.pose(handPose({ syringe: 0, piston: 60e-6 }, { startVolume: 60e-6 }), 0);
    expect(part(rig, 'syringe').visible).toBe(true);
    expect(part(rig, 'plunger').visible).toBe(true);
    const y60 = part(rig, 'plunger').position.y;
    rig.pose(handPose({ syringe: 0, piston: 40e-6, gauge: 0 }, { startVolume: 40e-6 }), 0);
    expect(part(rig, 'gauge').visible).toBe(true);
    expect(y60 - part(rig, 'plunger').position.y).toBeCloseTo(20e-6 / (Math.PI * 0.0145 ** 2), 9);
    rig.dispose();
  });

  it('draws the air column at L0, the ruler where it was slid and the thermometer only once fitted', () => {
    const rig = gasColumn.rig!(itemOf('gas-column'));
    rig.pose(handPose({}, { startLength: 0.08 }), 0);
    for (const name of ['tube', 'ruler', 'thermometer-set']) {
      expect(part(rig, name).visible, name).toBe(false);
    }
    rig.pose(handPose({ tube: 0, ruler: 0.006, thermometer: 0 }, { startLength: 0.08 }), 0);
    for (const name of ['tube', 'ruler', 'thermometer-set']) {
      expect(part(rig, name).visible, name).toBe(true);
    }
    expect(part(rig, 'ruler').position.y).toBeCloseTo(0.006, 12);
    const y8 = part(rig, 'index').position.y;
    rig.pose(handPose({ tube: 0, ruler: 0, thermometer: 0 }, { startLength: 0.12 }), 0);
    expect(part(rig, 'index').position.y - y8).toBeCloseTo(0.04, 12);
    expect(part(rig, 'ruler').position.y).toBe(0);
    rig.dispose();
  });
});
