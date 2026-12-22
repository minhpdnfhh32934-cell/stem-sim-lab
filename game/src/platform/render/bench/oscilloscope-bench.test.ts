import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { oscilloscopeBench } from './oscilloscope-bench';

// The oscilloscope bench against its item: the trace is the tone across the screen's 10 divisions
// at the time base, its height with the run's envelope, flat without a run.
// (Freeing and fitting the room: registry.test.ts, apparatusExtents.test.ts.)

const item = ItemDefinitionSchema.parse(
  (bundledContent.items as { id: string }[]).find((i) => i.id === 'oscilloscope-bench'),
);
const pose = (frequency: number, timeBase: number, envelope: number): BenchPose => ({
  status: 'running',
  parameters: { frequency, timeBase, periodResolution: 0.00005 },
  sample: { envelope },
});

/** How many times the trace crosses zero going up, across the screen. */
function upCrossings(line: THREE.Line): number {
  const p = line.geometry.getAttribute('position');
  let n = 0;
  for (let i = 1; i < p.count; i++) if (p.getY(i - 1) < 0 && p.getY(i) >= 0) n++;
  return n;
}

describe('oscilloscope bench', () => {
  it('draws f × 10 × time base periods across the screen', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    rig.pose(pose(440, 0.001, 2), 0); // 10 ms: 4.4 periods
    expect(upCrossings(trace)).toBe(4);
    rig.pose(pose(512, 0.002, 2), 0); // 20 ms: 10.24 periods
    expect(upCrossings(trace)).toBe(10);
  });

  it('scales the trace with the envelope, flat without a run', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    rig.pose(pose(440, 0.001, 2), 0);
    const full = trace.scale.y;
    rig.pose(pose(440, 0.001, 1), 0);
    expect(trace.scale.y).toBeCloseTo(full / 2, 12);
    rig.pose(pose(440, 0.001, NaN), 0);
    expect(trace.scale.y).toBeLessThan(1e-3);
  });
});

// Phase N5-C: the scope once on the bench, the trace once the microphone is plugged in, shifted
// a division a turn of the microphone's offset screw (on the middle line at 0).
describe('oscilloscope bench by hand', () => {
  it('draws the scope once fitted, the trace with the microphone, off centre by its screw', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    const scope = rig.group.getObjectByName('scope') as THREE.Object3D;
    const fitted = new Map<string, PieceState>();
    const byHand = (): BenchPose => ({
      ...pose(440, 0.001, 2),
      piece: (id) => fitted.get(id) ?? { fitted: false, slide: 0, turn: 0 },
    });
    rig.pose(byHand(), 0);
    expect(scope.visible).toBe(false);
    expect(trace.visible).toBe(false);
    fitted.set('scope', { fitted: true, slide: 0, turn: 0 });
    rig.pose(byHand(), 0);
    expect(scope.visible).toBe(true);
    expect(trace.visible).toBe(false);
    fitted.set('microphone', { fitted: true, slide: 0, turn: 0 });
    rig.pose(byHand(), 0);
    expect(trace.visible).toBe(true);
    const middle = trace.position.y;
    fitted.set('microphone', { fitted: true, slide: 0, turn: 2 });
    rig.pose(byHand(), 0);
    expect(trace.position.y - middle).toBeCloseTo(2 * (0.112 / 8), 12); // two divisions up (0.112 m / 8)
  });
});

// Phase N8d: a run's setup as the rig draws it (the run's own inputs are `parameters`).
describe('oscilloscope bench, the setup of a run', () => {
  const run = (extra: Record<string, number>, envelope = 2): BenchPose => ({
    status: 'running',
    parameters: { frequency: 440, timeBase: 0.001, periodResolution: 0.00005, ...extra },
    sample: { envelope },
    piece: () => ({ fitted: true, slide: 0, turn: 0 }),
  });

  it('the fine knob off CAL: each division is 1.25 time bases, so the screen holds 1.25 × the periods', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    rig.pose(run({ sweepCal: 1 }), 0);
    expect(upCrossings(trace)).toBe(4); // 440 Hz × 10 ms = 4.4 periods
    rig.pose(run({ sweepCal: 0 }), 0);
    expect(upCrossings(trace)).toBe(5); // 440 Hz × 12.5 ms = 5.5 periods
  });

  it('the microphone’s lead out of INPUT: a flat line on the middle line', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    const centre = trace.position.y;
    rig.pose(run({ micLead: 1 }), 0);
    expect(trace.scale.y).toBeGreaterThan(0.01);
    rig.pose(run({ micLead: -1 }, 0), 0);
    expect(trace.scale.y).toBeLessThan(1e-3);
    expect(trace.position.y).toBe(centre);
  });

  it('the trace’s offset is in the envelope but not in the wave’s height', () => {
    const rig = oscilloscopeBench.rig!(item);
    const trace = rig.group.getObjectByName('trace') as THREE.Line;
    rig.pose(run({ traceOffset: 0 }, 2), 0);
    const full = trace.scale.y;
    rig.pose(run({ traceOffset: 2 }, 4), 0); // the envelope read against the middle line: 2 + 2
    expect(trace.scale.y).toBeCloseTo(full, 12);
  });
});
