import type * as THREE from 'three';
import { FORCE_BOARD } from '../../../gameplay/experiment/benchPiecePoses';
import { BALANCE_BOX } from '../props/force-composition';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { forceBoard } from './force-board';

// The force board against its item: balance 1 along +x, balance 2 at the dialled angle, balance 3
// opposite the resultant; the indicators at the readings; the ring at its offset during a run.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'force-board'),
);
const pose = (
  f1: number,
  f2: number,
  angle: number,
  sample: Record<string, number>,
): BenchPose => ({
  status: 'running',
  parameters: { force1: f1, force2: f2, angle, balanceResolution: 0.1 },
  sample,
});
const none = { offset: NaN, reading1: NaN, reading2: NaN, reading3: NaN };

function build() {
  const rig = forceBoard.rig!(item);
  const named = (name: string) => rig.group.getObjectByName(name) as THREE.Object3D;
  return { rig, named };
}

describe('force board', () => {
  it('turns balance 2 to the angle and balance 3 opposite the resultant', () => {
    const { rig, named } = build();
    rig.pose(pose(3, 4, 90, none), 0);
    expect(named('balance-1').rotation.z).toBe(0);
    expect(named('balance-2').rotation.z).toBeCloseTo(Math.PI / 2, 12);
    expect(named('balance-3').rotation.z).toBeCloseTo(Math.atan2(4, 3) + Math.PI, 12);
  });

  it('stands each indicator at its reading: further along the barrel for a smaller force', () => {
    const { rig, named } = build();
    rig.pose(pose(3, 4, 90, { offset: 0, reading1: 3, reading2: 4, reading3: 5 }), 0);
    const x = (i: number) => named(`indicator-${i}`).position.x;
    expect(x(1)).toBeGreaterThan(x(2));
    expect(x(2)).toBeGreaterThan(x(3));
  });

  it('moves the ring towards balance 3 by the offset, and back to the mark', () => {
    const { rig, named } = build();
    rig.pose(pose(3, 4, 90, { offset: 0, reading1: 3, reading2: 4, reading3: 5 }), 0);
    const mark = named('ring').position.clone();
    rig.pose(pose(3, 4, 90, { offset: 0.01, reading1: 3, reading2: 4, reading3: 4.5 }), 0);
    expect(named('ring').position.distanceTo(mark)).toBeCloseTo(0.01, 12);
    rig.pose(pose(3, 4, 90, none), 0);
    expect(named('ring').position.distanceTo(mark)).toBeCloseTo(0, 12);
  });

  it('by hand (Phase N3): draws the ring, the ring clamp at α and each balance only once fitted', () => {
    const { rig, named } = build();
    const states: Record<string, PieceState> = {};
    const byHand = (angle: number): BenchPose => ({
      ...pose(3, 4, angle, none),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    });
    const parts = ['ring', 'clamp', 'balance-1', 'balance-2', 'balance-3'];
    rig.pose(byHand(90), 0);
    for (const part of parts) expect(named(part).visible, part).toBe(false);
    for (const id of ['ring', 'clamp', 'balance-1', 'balance-2', 'balance-3']) {
      states[id] = { fitted: true, slide: 0, turn: 0 };
    }
    rig.pose(byHand(60), 0);
    for (const part of parts) expect(named(part).visible, part).toBe(true);
    // The clamp on the protractor ring (r 0.2 m) at α from balance 1's line.
    const ring = named('ring').position;
    const clamp = named('clamp').position;
    expect(Math.atan2(clamp.y - ring.y, clamp.x - ring.x)).toBeCloseTo((60 * Math.PI) / 180, 9);
    expect(Math.hypot(clamp.y - ring.y, clamp.x - ring.x)).toBeCloseTo(0.2, 9);
  });

  // Phase N8d: the balances are the pieces' own models; balance 3 shows the divisions chosen.
  it('draws balance 3 with the scale of the divisions chosen, balances 1 and 2 one scale', () => {
    const { rig, named } = build();
    const scales = (name: string) =>
      named(name).children.filter((c) => c.userData.divisions !== undefined);
    expect(scales('balance-1')).toHaveLength(1);
    expect(scales('balance-3')).toHaveLength(3);
    for (const d of [0.05, 0.1, 0.2]) {
      rig.pose(
        {
          ...pose(3, 4, 90, none),
          parameters: { ...pose(3, 4, 90, none).parameters, balanceResolution: d },
        },
        0,
      );
      const shown = scales('balance-3')
        .filter((c) => c.visible)
        .map((c) => c.userData.divisions as number);
      expect(shown).toEqual([d]);
    }
  });

  it('puts each indicator on its scale: 0 N at the pin end, 1 cm a newton towards the hook', () => {
    const { rig, named } = build();
    const at = (n: number) => {
      rig.pose(pose(3, 4, 90, { offset: 0, reading1: n, reading2: 4, reading3: 5 }), 0);
      return named('indicator-1').position.x;
    };
    expect(at(0) - at(3)).toBeCloseTo(0.03, 9);
    expect(at(10)).toBeCloseTo(0.1 + 0.09 + 0.055 - 0.1, 9); // the barrel's foot of the scale
    expect(at(12)).toBeCloseTo(at(10), 12); // pinned past full scale
    expect(at(-1)).toBeCloseTo(at(0), 12); // and below 0
  });
});

describe('the force board rig and the station: one geometry (owner, 2026-12-05)', () => {
  it('draws the balances as long as the station poses their aim boxes', () => {
    expect(BALANCE_BOX[1]).toBe(FORCE_BOARD.balanceLength);
  });
});
