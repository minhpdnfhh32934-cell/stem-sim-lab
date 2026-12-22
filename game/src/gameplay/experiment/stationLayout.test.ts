import { describe, expect, it } from 'vitest';
import type { Quat, Vec3 } from '../../core/math';
import {
  canonicalBenchYaw,
  computeStagingLayout,
  DEFAULT_BENCH_SIZE,
  slotWorldPose,
  toFrameLocal,
  type LayoutPieceInput,
  type StationFrame,
} from './stationLayout';

const quatY = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

const makeBenchFrame = (origin: Vec3, yaw: number): StationFrame => ({
  origin,
  yaw,
  rotation: quatY(yaw),
  surface: 'bench',
  benchSize: DEFAULT_BENCH_SIZE,
  baseOffset: [0, 0],
});

const SAMPLES: readonly {
  readonly name: string;
  readonly base: Readonly<Vec3>;
  readonly support:
    | { readonly surface: 'bench'; readonly width: number; readonly depth: number }
    | { readonly surface: 'floor' };
  readonly pieces: readonly LayoutPieceInput[];
}[] = [
  {
    name: 'free-fall (floor rig)',
    base: [0.45, 3.1, 0.55],
    support: { surface: 'floor' },
    pieces: [
      { piece: 'magnet', size: [0.16, 0.14, 0.14] },
      { piece: 'ball', size: [0.05, 0.05, 0.05] },
      { piece: 'light-gate', size: [0.18, 0.14, 0.12] },
      { piece: 'timer', size: [0.22, 0.12, 0.14] },
      { piece: 'motion-sensor', size: [0.12, 0.08, 0.1] },
    ],
  },
  {
    name: 'air track (long bench apparatus)',
    base: [1.65, 0.22, 0.16],
    support: { surface: 'bench', width: 2, depth: 0.8 },
    pieces: [
      { piece: 'foot', size: [0.14, 0.06, 0.12] },
      { piece: 'blower', size: [0.22, 0.18, 0.18] },
      { piece: 'hose', size: [0.18, 0.08, 0.14] },
      { piece: 'glider', size: [0.18, 0.08, 0.1] },
      { piece: 'gate-a', size: [0.14, 0.12, 0.1] },
      { piece: 'gate-b', size: [0.14, 0.12, 0.1] },
      { piece: 'timer', size: [0.2, 0.12, 0.14] },
    ],
  },
  {
    name: 'lever (compact bench apparatus)',
    base: [0.24, 0.42, 0.2],
    support: { surface: 'bench', width: 2, depth: 0.8 },
    pieces: [
      { piece: 'bar', size: [0.64, 0.04, 0.04] },
      { piece: 'nut', size: [0.04, 0.04, 0.04] },
      { piece: 'hanger-left', size: [0.08, 0.14, 0.08] },
      { piece: 'hanger-right', size: [0.08, 0.14, 0.08] },
      { piece: 'mass', size: [0.06, 0.06, 0.06] },
    ],
  },
];

describe('stationLayout', () => {
  it('gives two different bench positions and rotations identical relative slots and facing', () => {
    const base: Readonly<Vec3> = [0.42, 0.04, 0.36];
    const pieces: readonly LayoutPieceInput[] = [
      { piece: 'board', size: [0.44, 0.05, 0.3] },
      { piece: 'supply', size: [0.2, 0.16, 0.16] },
      { piece: 'leads', size: [0.16, 0.05, 0.14] },
      { piece: 'resistor', size: [0.08, 0.04, 0.06] },
      { piece: 'switch', size: [0.09, 0.05, 0.07] },
      { piece: 'ammeter', size: [0.14, 0.11, 0.1] },
      { piece: 'voltmeter', size: [0.14, 0.11, 0.1] },
    ];
    const slots = computeStagingLayout(base, pieces, {
      surface: 'bench',
      width: DEFAULT_BENCH_SIZE[0],
      depth: DEFAULT_BENCH_SIZE[1],
    });
    expect(slots).toHaveLength(pieces.length);

    const benchA = makeBenchFrame([17, 0.9, -3.6], Math.PI);
    const benchB = makeBenchFrame([5, 0.9, 3.6], 0);
    const benchC = makeBenchFrame([-8.4, 0.9, 12.2], Math.PI / 2);

    const posA: Vec3 = [0, 0, 0];
    const rotA: Quat = [0, 0, 0, 1];
    const posB: Vec3 = [0, 0, 0];
    const rotB: Quat = [0, 0, 0, 1];
    const posC: Vec3 = [0, 0, 0];
    const rotC: Quat = [0, 0, 0, 1];

    for (const slot of slots) {
      const worldA = slotWorldPose(benchA, slot, posA, rotA);
      const worldB = slotWorldPose(benchB, slot, posB, rotB);
      const worldC = slotWorldPose(benchC, slot, posC, rotC);

      const localA = toFrameLocal(benchA, worldA.position, worldA.yaw);
      const localB = toFrameLocal(benchB, worldB.position, worldB.yaw);
      const localC = toFrameLocal(benchC, worldC.position, worldC.yaw);

      expect(localA.at[0], `${slot.piece} A/B x`).toBeCloseTo(localB.at[0], 5);
      expect(localA.at[1], `${slot.piece} A/B z`).toBeCloseTo(localB.at[1], 5);
      expect(localA.yaw, `${slot.piece} A/B yaw`).toBeCloseTo(localB.yaw, 5);

      expect(localA.at[0], `${slot.piece} A/C x`).toBeCloseTo(localC.at[0], 5);
      expect(localA.at[1], `${slot.piece} A/C z`).toBeCloseTo(localC.at[1], 5);
      expect(localA.yaw, `${slot.piece} A/C yaw`).toBeCloseTo(localC.yaw, 5);
    }
  });

  it('packs pieces neatly clear of the apparatus base and without overlapping neighbours', () => {
    for (const sample of SAMPLES) {
      const slots = computeStagingLayout(sample.base, sample.pieces, sample.support);
      expect(slots, sample.name).toHaveLength(sample.pieces.length);
      const baseHalfW = sample.base[0] / 2;
      const baseHalfD = sample.base[2] / 2;

      const boxes = slots.map((slot) => {
        const rotated = Math.abs(Math.sin(slot.yaw)) > 0.5;
        return {
          piece: slot.piece,
          x: slot.at[0],
          z: slot.at[1],
          halfW: (rotated ? slot.size[2] : slot.size[0]) / 2,
          halfD: (rotated ? slot.size[0] : slot.size[2]) / 2,
        };
      });

      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        const hitsBase =
          Math.abs(a.x) < baseHalfW + a.halfW - 1e-4 && Math.abs(a.z) < baseHalfD + a.halfD - 1e-4;
        expect(hitsBase, `${sample.name} ${a.piece} overlaps base`).toBe(false);

        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j]!;
          const overlaps =
            Math.abs(a.x - b.x) < a.halfW + b.halfW - 1e-4 &&
            Math.abs(a.z - b.z) < a.halfD + b.halfD - 1e-4;
          expect(overlaps, `${sample.name} ${a.piece} overlaps ${b.piece}`).toBe(false);
        }
      }
    }
  });

  it('squares portable apparatus headings consistently relative to any bench rotation', () => {
    const benchSize: Readonly<Vec3> = [2, 0.9, 0.8];
    const longTrack: Readonly<Vec3> = [1.65, 0.22, 0.16];
    const compact: Readonly<Vec3> = [0.24, 0.42, 0.2];

    for (const benchYaw of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      // A long apparatus slightly off-angle snaps lengthwise along the bench (0° or 180° relative).
      const snappedLong = canonicalBenchYaw(benchYaw, benchYaw + 0.35, longTrack, benchSize);
      expect(Math.abs(Math.sin(snappedLong - benchYaw))).toBeLessThan(1e-6);

      // A compact apparatus snaps cleanly to the nearest quarter-turn of the bench.
      const snappedCompact = canonicalBenchYaw(benchYaw, benchYaw + 0.2, compact, benchSize);
      expect(Math.abs(Math.sin(snappedCompact - benchYaw))).toBeLessThan(1e-6);
    }
  });
});
