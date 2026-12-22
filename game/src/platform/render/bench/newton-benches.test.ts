import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import { ItemDefinitionSchema } from '../../../gameplay/item';
import { airTrackPulley } from './air-track-pulley';
import { atwoodMachine } from './atwood-machine';
import type { BenchModel } from './registry';

// The air track with its pulley and the Atwood machine against their items: what moves follows the
// run — the glider and the hanging mass by the same distance, gate B at its distance; the two
// Atwood masses opposite ways, the right one never past its pad. (Freeing and fitting the room:
// registry.test.ts, apparatusExtents.test.ts.)

const itemOf = (id: string) =>
  ItemDefinitionSchema.parse((bundledContent.items as { id: string }[]).find((i) => i.id === id));

function build(model: BenchModel, id: string) {
  const item = itemOf(id);
  const painted = new THREE.MeshStandardMaterial();
  const frame = model.frame(item, painted);
  const rig = model.rig!(item);
  const root = new THREE.Group();
  root.add(new THREE.Mesh(frame.body, painted), frame.parts, rig.group);
  const where = (name: string) => {
    root.updateMatrixWorld(true);
    return (root.getObjectByName(name) as THREE.Object3D).getWorldPosition(new THREE.Vector3());
  };
  return { rig, where, root };
}

const pose = (parameters: Record<string, number>, sample: Record<string, number>): BenchPose => ({
  status: 'running',
  parameters,
  sample,
});

describe('air track with pulley', () => {
  const settings = { hangingMass: 0.01, gliderMass: 0.2, gateB: 0.6, timerResolution: 0.001 };

  it('moves the glider along and the hanging mass down by the same distance', () => {
    const { rig, where, root } = build(airTrackPulley, 'air-track-pulley');
    rig.pose(pose(settings, { distance: 0, gateABlocked: 0, gateBBlocked: 0 }), 0);
    const glider = where('glider');
    const hanger = where('hanger');
    expect(where('gate-b').x - where('gate-a').x).toBeCloseTo(0.4, 9);
    rig.pose(pose(settings, { distance: 0.3, gateABlocked: 0, gateBBlocked: 0 }), 1 / 60);
    expect(where('glider').x - glider.x).toBeCloseTo(0.3, 9);
    expect(hanger.y - where('hanger').y).toBeCloseTo(0.3, 9);
    expect((root.getObjectByName('hanger') as THREE.Object3D).visible).toBe(true);
  });

  it('draws the glider and gate B where their pieces stand on their mounts (Phase N2)', () => {
    const item = itemOf('air-track-pulley');
    const { rig, where } = build(airTrackPulley, 'air-track-pulley');
    const mount = (id: string) => item.mounts?.find((m) => m.id === id);
    for (const [distance, gateB] of [
      [0, 0.4],
      [0.55, 0.7],
    ] as const) {
      rig.pose(pose({ ...settings, gateB }, { distance }), 0);
      const glider = mount('glider');
      const gate = mount('gate-b');
      expect(glider?.slide?.range).toEqual([0, 0.8]);
      expect(gate?.slide?.range).toEqual([0.4, 0.7]);
      // Along the track exactly: the glider's slide is its distance, gate B's x_B (the aim on
      // the pieces' own boxes: HandleSystem.test.ts, in the lab).
      expect(where('glider').x).toBeCloseTo((glider?.at[0] ?? NaN) + distance, 9);
      expect(where('gate-b').x).toBeCloseTo((gate?.at[0] ?? NaN) + gateB, 9);
    }
  });

  it('by hand: draws only the pieces fitted, gate A where it was slid, the bubble off as the foot is turned', () => {
    const item = itemOf('air-track-pulley');
    const { rig, where, root } = build(airTrackPulley, 'air-track-pulley');
    const shown = (name: string) => (root.getObjectByName(name) as THREE.Object3D).visible;
    const states: Record<string, PieceState> = {};
    const fitted = (id: string, slide = 0, turn = 0) =>
      (states[id] = { fitted: true, slide, turn });
    const byHand = (parameters: Record<string, number>): BenchPose => ({
      ...pose(parameters, { distance: 0 }),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    });
    rig.pose(byHand({ ...settings, hangingMass: 0 }), 0);
    for (const part of ['glider', 'gate-a', 'gate-b', 'pulley-mount', 'timer', 'hanger']) {
      expect(shown(part), part).toBe(false);
    }
    const vial = where('bubble').x; // nothing levels it: against the vial's end
    fitted('glider');
    fitted('gate-a', 0.015);
    fitted('gate-b');
    fitted('pulley');
    fitted('string');
    fitted('timer');
    fitted('foot', 0, 360);
    rig.pose(byHand({ ...settings, hangingMass: 0 }), 0);
    for (const part of ['glider', 'gate-a', 'gate-b', 'pulley-mount', 'timer', 'string-along']) {
      expect(shown(part), part).toBe(true);
    }
    expect(shown('hanger')).toBe(false); // nothing hung: the string lies slack, none down
    expect(shown('string-down')).toBe(false);
    const gateA = item.mounts?.find((m) => m.id === 'gate-a');
    expect(where('gate-a').x).toBeCloseTo((gateA?.at[0] ?? NaN) + 0.015, 9);
    expect(where('bubble').x).toBeCloseTo(vial, 9); // 360° off: still against the end
    fitted('foot', 0, 0);
    fitted('hanger');
    fitted('rider');
    rig.pose(byHand({ ...settings, hangingMass: 0.01 }), 0);
    expect(where('bubble').x).toBeLessThan(vial); // level: centred in its vial
    expect(shown('hanger')).toBe(true);
    // The hanger is itself 5 g: one rider disc for the other 5 g.
    expect(shown('hanging-mass-0')).toBe(true);
    expect(shown('hanging-mass-1')).toBe(false);
  });

  it('shows no string or hanger with nothing hanging, and the glider’s slotted masses', () => {
    const { rig, root } = build(airTrackPulley, 'air-track-pulley');
    rig.pose(pose({ ...settings, hangingMass: 0, gliderMass: 0.4 }, { distance: 0 }), 0);
    expect((root.getObjectByName('hanger') as THREE.Object3D).visible).toBe(false);
    expect((root.getObjectByName('string-down') as THREE.Object3D).visible).toBe(false);
    expect((root.getObjectByName('glider-mass-1') as THREE.Object3D).visible).toBe(true);
  });
});

describe('air track with pulley (Phase N8b)', () => {
  const settings = { hangingMass: 0.01, gliderMass: 0.2, gateB: 0.6, timerResolution: 0.001 };
  const fitted = (quarter = 0): PieceState => ({ fitted: true, slide: 0, turn: 0, quarter });
  const byHand = (pulley: PieceState, sample: Record<string, number> = { distance: 0 }) => ({
    ...pose(settings, sample),
    piece: (id: string) => (id === 'pulley' ? pulley : fitted()),
  });

  it('draws a pulley fitted a half turn round with its wheel back over the bench, the hanger on the bench', () => {
    const item = itemOf('air-track-pulley');
    const bench = -item.visual.size[1] / 2; // the bench top under the track
    const { rig, where, root } = build(airTrackPulley, 'air-track-pulley');
    rig.pose(byHand(fitted()), 0);
    expect(where('pulley').x).toBeGreaterThan(1); // past the bench’s end (x 1)
    expect(where('hanger').y).toBeLessThan(bench); // hanging beside the bench
    rig.pose(byHand(fitted(2)), 0);
    expect(where('pulley').x).toBeLessThan(1);
    expect((root.getObjectByName('hanger') as THREE.Object3D).visible).toBe(true);
    // The hanger’s base on the bench top, under the wheel; it stays there as the glider moves.
    const hanger = where('hanger');
    const box = new THREE.Box3().setFromObject(root.getObjectByName('hanger') as THREE.Object3D);
    expect(box.min.y).toBeCloseTo(bench, 3);
    expect(Math.abs(hanger.x - where('pulley').x)).toBeLessThan(0.02);
    rig.pose(byHand(fitted(2), { distance: 0.2 }), 0);
    expect(where('hanger').y).toBeCloseTo(hanger.y, 9);
    // Turned back, the wheel clears the track’s end.
    const track = new THREE.Box3().setFromBufferAttribute(
      (root.children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute,
    );
    const wheel = new THREE.Box3().setFromObject(root.getObjectByName('pulley') as THREE.Object3D);
    expect(wheel.min.x).toBeGreaterThan(track.max.x);
    rig.pose(byHand(fitted()), 0);
    expect(where('pulley').x).toBeGreaterThan(1);
  });

  it('lights each gate’s LED and its timer lamp while its beam is blocked', () => {
    const { rig, root } = build(airTrackPulley, 'air-track-pulley');
    const led = (name: string) => (root.getObjectByName(name) as THREE.Mesh).material;
    rig.pose(pose(settings, { distance: 0, gateABlocked: 0, gateBBlocked: 0 }), 0);
    const dark = led('gate-a-led');
    expect(led('gate-b-led')).toBe(dark);
    rig.pose(pose(settings, { distance: 0.2, gateABlocked: 1, gateBBlocked: 0 }), 0);
    expect(led('gate-a-led')).not.toBe(dark);
    expect(led('gate-b-led')).toBe(dark);
    rig.pose(pose(settings, { distance: 0.6, gateABlocked: 0, gateBBlocked: 1 }), 0);
    expect(led('gate-a-led')).toBe(dark);
    expect(led('gate-b-led')).not.toBe(dark);
  });
});

describe('Atwood machine', () => {
  const settings = { mass: 0.2, extraMass: 0.02, dropHeight: 0.6, timerResolution: 0.001 };

  it('moves the right mass down and the left up by the fall, never past the pad', () => {
    const { rig, where } = build(atwoodMachine, 'atwood-machine');
    rig.pose(pose(settings, { fall: 0, gateBlocked: 0 }), 0);
    const right = where('mass-right');
    const left = where('mass-left');
    expect(right.y).toBeCloseTo(left.y, 9); // released level
    rig.pose(pose(settings, { fall: 0.25, gateBlocked: 0 }), 1 / 60);
    expect(right.y - where('mass-right').y).toBeCloseTo(0.25, 9);
    expect(where('mass-left').y - left.y).toBeCloseTo(0.25, 9);
    rig.pose(pose(settings, { fall: 0.9, gateBlocked: 0 }), 1 / 60);
    expect(right.y - where('mass-right').y).toBeCloseTo(0.6, 9); // landed on the pad
  });
});

describe('Atwood machine by hand (Phase N3)', () => {
  const settings = { mass: 0.15, extraMass: 0.01, dropHeight: 0.6, timerResolution: 0.001 };

  it('draws only the pieces fitted, the pad h below the start mark where its piece slides', () => {
    const item = itemOf('atwood-machine');
    const { rig, where, root } = build(atwoodMachine, 'atwood-machine');
    const shown = (name: string) => (root.getObjectByName(name) as THREE.Object3D).visible;
    const states: Record<string, PieceState> = {};
    const byHand = (parameters: Record<string, number>): BenchPose => ({
      ...pose(parameters, { fall: 0, gateBlocked: 0 }),
      piece: (id) => states[id] ?? { fitted: false, slide: 0, turn: 0 },
    });
    const parts = ['pulley', 'sensor', 'mass-left', 'mass-right', 'extra-mass', 'pad', 'timer'];
    rig.pose(byHand(settings), 0);
    for (const part of parts) expect(shown(part), part).toBe(false);
    for (const id of ['pulley', 'string', 'masses', 'rider', 'pad', 'timer', 'rotary-sensor']) {
      states[id] = { fitted: true, slide: 0, turn: 0 };
    }
    rig.pose(byHand(settings), 0);
    for (const part of parts) expect(shown(part), part).toBe(true);
    // The pad's top h below the right mass's foot at its start (the start mark), as its piece
    // stands on its sliding mount (the pad's centre 1 cm below its top).
    const mount = item.mounts?.find((m) => m.id === 'pad');
    expect(mount?.slide?.range).toEqual([0.4, 0.8]);
    for (const h of [0.4, 0.8]) {
      rig.pose(byHand({ ...settings, dropHeight: h }), 0);
      expect(where('start').y - where('pad').y).toBeCloseTo(h, 9);
      expect(where('pad').y - 0.01).toBeCloseTo((mount?.at[1] ?? NaN) - h, 9);
    }
    // The pulley fitted alone: no masses or strings hang from it yet.
    delete states.masses;
    rig.pose(byHand(settings), 0);
    expect(shown('mass-right')).toBe(false);
    expect(shown('mass-right-string')).toBe(false);
    expect(shown('pulley')).toBe(true);
  });
});
