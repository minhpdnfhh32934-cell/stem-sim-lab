import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { doubleSlitBench } from './double-slit-bench';

// The double-slit bench against its item: the screen at D beyond the slits, the fringes at their
// real spacing λD/a, brightest in the middle, the light's colour with λ, the sensor at its position.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'double-slit-bench'),
);
const pose = (wavelength: number, D: number, sensor = NaN): BenchPose => ({
  status: 'running',
  parameters: { wavelength, slitSeparation: 0.3e-3, screenDistance: D, rulerResolution: 0.001 },
  sample: { sensor },
});

function build() {
  const rig = doubleSlitBench.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Object3D;
  return { rig, named };
}

describe('double-slit bench', () => {
  it('stands the screen D beyond the slits and spaces the fringes λD/a', () => {
    const { rig, named } = build();
    rig.pose(pose(650e-9, 1), 0);
    const at1 = named('screen').position.x;
    rig.pose(pose(650e-9, 1.5), 0);
    expect(named('screen').position.x - at1).toBeCloseTo(0.5, 12);
    const fringes = named('fringes') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const z = (k: number) => {
      fringes.getMatrixAt(k, m);
      return new THREE.Vector3().setFromMatrixPosition(m).z;
    };
    expect(z(21) - z(20)).toBeCloseTo((650e-9 * 1.5) / 0.3e-3, 9);
    expect(z(20)).toBeCloseTo(0, 12); // the central fringe
  });

  it('draws the light in the laser’s colour and the sensor where it is', () => {
    const { rig, named } = build();
    rig.pose(pose(650e-9, 1, 0.004), 0);
    const red = (named('fringes') as THREE.Mesh).material;
    expect(named('sensor').position.z).toBeCloseTo(0.004, 12);
    rig.pose(pose(532e-9, 1, 0.004), 0);
    expect((named('fringes') as THREE.Mesh).material).not.toBe(red);
  });

  it('by hand: each piece drawn once fitted; the beam and fringes only while the laser is on', () => {
    const { rig, named } = build();
    const fitted = new Set<string>();
    const laser = { fitted: false, slide: 0.002, turn: 0 };
    const p = (status: BenchPose['status']): BenchPose => ({
      ...pose(650e-9, 1),
      status,
      piece: (id) => (id === 'laser' ? laser : { fitted: fitted.has(id), slide: 0, turn: 0 }),
    });
    rig.pose(p('idle'), 0);
    for (const part of ['laser', 'slits', 'screen', 'ruler', 'sensor', 'beam', 'fringes']) {
      expect(named(part).visible, part).toBe(false);
    }
    laser.fitted = true;
    for (const id of ['slits', 'screen', 'ruler']) fitted.add(id);
    rig.pose(p('configured'), 0);
    for (const part of ['laser', 'slits', 'screen', 'ruler'])
      expect(named(part).visible).toBe(true);
    expect(named('beam').visible || named('fringes').visible).toBe(false); // switched off
    expect(named('laser').position.z).toBe(0.002); // 2 mm off the slits until aligned
    rig.pose(p('running'), 0);
    expect(named('beam').visible && named('fringes').visible).toBe(true);
    expect(named('beam').position.z).toBe(0.002);
    expect(named('sensor').visible).toBe(false); // optional, not fitted
    rig.pose(p('configured'), 0); // reset: off again
    expect(named('fringes').visible).toBe(false);
  });

  // Phase N8d: the rig draws the apparatus as it stands.
  const byHand = (
    laser: { slide: number; quarter?: number },
    card: { turn: number },
  ): BenchPose => ({
    ...pose(650e-9, 1),
    piece: (id) => {
      if (id === 'laser') return { fitted: true, turn: 0, ...laser };
      if (id === 'slits') return { fitted: true, slide: 0, ...card };
      return { fitted: true, slide: 0, turn: 0 };
    },
  });
  const barZ = (fringes: THREE.InstancedMesh, k: number) => {
    const m = new THREE.Matrix4();
    fringes.getMatrixAt(k, m);
    return new THREE.Vector3().setFromMatrixPosition(m).z;
  };
  const barHeight = (fringes: THREE.InstancedMesh, k: number) => {
    const m = new THREE.Matrix4();
    fringes.getMatrixAt(k, m);
    return new THREE.Vector3().setFromMatrixScale(m).y;
  };

  it('turns the slit card by its turn and spreads the fringes: i = λD/(a·cos θ)', () => {
    const { rig, named } = build();
    rig.pose(byHand({ slide: 0 }, { turn: 10 }), 0);
    expect(named('slits').rotation.y).toBeCloseTo((10 * Math.PI) / 180, 12);
    const fringes = named('fringes') as THREE.InstancedMesh;
    const i = 650e-9 / (0.3e-3 * Math.cos((10 * Math.PI) / 180)); // 2.2001 mm: 2.1667 mm / 0.98481
    expect(barZ(fringes, 21) - barZ(fringes, 20)).toBeCloseTo(i, 9);
    expect(i).toBeCloseTo(2.2001e-3, 7);
  });

  it('a beam off the middle dims the bars’ dark fringes: contrast lost; off both slits: none', () => {
    const { rig, named } = build();
    rig.pose(byHand({ slide: 0 }, { turn: 0 }), 0);
    const fringes = named('fringes') as THREE.InstancedMesh;
    expect(barHeight(fringes, 20)).toBeCloseTo(1, 9); // the central bar, both slits lit alike
    // 0.2 mm off (a = 0.3 mm, beam radius 0.5 mm): the bright fringes drop to 0.7688 (hand sum in
    // doubleSlit.test.ts).
    rig.pose(byHand({ slide: 0.2e-3 }, { turn: 0 }), 0);
    expect(barHeight(fringes, 20)).toBeCloseTo(0.76879, 4);
    // 2 mm off: the beam misses both slits, no light (bars at their floor).
    rig.pose(byHand({ slide: 2e-3 }, { turn: 0 }), 0);
    expect(barHeight(fringes, 20)).toBeCloseTo(1e-4, 9);
  });

  it('a laser fitted backwards is drawn turned round and its beam is off', () => {
    const { rig, named } = build();
    rig.pose(byHand({ slide: 0, quarter: 2 }, { turn: 0 }), 0);
    expect(named('laser').rotation.y).toBeCloseTo(Math.PI, 12);
    expect(named('beam').visible).toBe(false);
    rig.pose(byHand({ slide: 0, quarter: 0 }, { turn: 0 }), 0);
    expect(named('laser').rotation.y).toBe(0);
    expect(named('beam').visible).toBe(true);
  });
});
