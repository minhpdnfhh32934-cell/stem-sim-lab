import { describe, expect, it } from 'vitest';
import { type Quat, quatFromYaw, type Vec3 } from '../../core/math';
import type { ExperimentDefinition, SetupStep } from '../../simulation/experiment';
import type { ItemDefinition } from '../item';
import {
  adjusted,
  missingFor,
  type Mount,
  mountedPose,
  mountFor,
  mountLine,
  offered,
  socketCentre,
  startOf,
} from './assembly';

const IDENTITY: Quat = [0, 0, 0, 1];

const mount = (m: Partial<Mount> & Pick<Mount, 'id'>): Mount => ({
  at: [0, 0, 0],
  accepts: ['x'],
  ...m,
});

describe('mountedPose: a hinge and a scaled slide (Phase N3)', () => {
  // A ramp hinged at (1, 0, 0) about −z, raised θ: a point on it turns about the hinge line.
  const hinge = { at: [1, 0, 0] as Vec3, axis: [0, 0, -1] as Vec3, parameter: 'angle' };

  it('carries a piece round its mount’s hinge, along the raised slide, turned with it', () => {
    const position: Vec3 = [0, 0, 0];
    const rotation: Quat = [0, 0, 0, 1];
    const m = mount({
      id: 'stop',
      at: [0.5, 0, 0],
      slide: { axis: [-1, 0, 0], range: [0, 1], start: 0 },
      hinge,
    });
    const t = (30 * Math.PI) / 180;
    mountedPose([0, 0, 0], IDENTITY, m, 0.25, 0, position, rotation, 30);
    // 0.75 m up the ramp from the hinge: (1 − 0.75·cos θ, 0.75·sin θ).
    expect(position[0]).toBeCloseTo(1 - 0.75 * Math.cos(t), 12);
    expect(position[1]).toBeCloseTo(0.75 * Math.sin(t), 12);
    expect(position[2]).toBeCloseTo(0, 12);
    // Turned θ about −z.
    expect(rotation[2]).toBeCloseTo(-Math.sin(t / 2), 12);
    expect(rotation[3]).toBeCloseTo(Math.cos(t / 2), 12);
    // Without a hinge angle: where it was.
    mountedPose([0, 0, 0], IDENTITY, m, 0.25, 0, position, rotation);
    expect(position).toEqual([0.25, 0, 0]);
    expect(rotation).toEqual([0, 0, 0, 1]);
  });

  it('moves `per` m along the slide a unit of its value; its line is the same in the world', () => {
    const position: Vec3 = [0, 0, 0];
    const rotation: Quat = [0, 0, 0, 1];
    const axis: Vec3 = [-Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0];
    const m = mount({
      id: 'cart',
      at: [0, 0, 0],
      slide: { axis, range: [0.1, 0.3], start: 0.2, per: 2 },
    });
    mountedPose([0, 0, 0], IDENTITY, m, 0.2, 0, position, rotation);
    expect(position[1]).toBeCloseTo(0.2, 12); // 0.4 m along a 30° slope: 0.2 m up
    expect(position[0]).toBeCloseTo(-0.4 * Math.cos(Math.PI / 6), 12);
    const origin: Vec3 = [0, 0, 0];
    const line: Vec3 = [0, 0, 0];
    mountLine([5, 0, 0], IDENTITY, m, 0, [0, 1, 0], origin, line);
    expect(origin).toEqual([5, 0, 0]);
    line.forEach((v, i) => expect(v).toBeCloseTo((axis[i] ?? 0) * 2, 12));
    // A hinged mount's line turns with the hinge.
    const raised = mount({
      id: 'r',
      at: [0, 0, 0],
      slide: { axis: [-1, 0, 0], range: [0, 1], start: 0 },
      hinge,
    });
    mountLine([0, 0, 0], IDENTITY, raised, 90, [0, 1, 0], origin, line);
    expect(origin[0]).toBeCloseTo(1, 12);
    expect(origin[1]).toBeCloseTo(1, 12);
    expect(line[0]).toBeCloseTo(0, 12);
    expect(line[1]).toBeCloseTo(1, 12);
  });
});

describe('mountedPose', () => {
  it('puts the piece at the mount point, turned with its holder', () => {
    const position: Vec3 = [0, 0, 0];
    const rotation: Quat = [0, 0, 0, 1];
    mountedPose(
      [10, 1, 2],
      quatFromYaw(Math.PI / 2),
      mount({ id: 'a', at: [1, 0, 0] }),
      0,
      0,
      position,
      rotation,
    );
    expect(position[0]).toBeCloseTo(10, 12);
    expect(position[1]).toBeCloseTo(1, 12);
    expect(position[2]).toBeCloseTo(1, 12); // +x turned a quarter about +y is −z
    const yaw = quatFromYaw(Math.PI / 2);
    rotation.forEach((v, i) => expect(v).toBeCloseTo(yaw[i] ?? NaN, 12));
  });

  it('slides along its axis and turns about its own', () => {
    const m = mount({
      id: 'chuck',
      at: [0, 2, 0],
      slide: { axis: [0, -1, 0], range: [0.25, 3], start: 1 },
      turn: { axis: [0, 0, 1], step: 0.5, range: 10, start: 4 },
    });
    const position: Vec3 = [0, 0, 0];
    const rotation: Quat = [0, 0, 0, 1];
    mountedPose([0, 0, 0], IDENTITY, m, 0.5, 90, position, rotation);
    expect(position).toEqual([0, 1.5, 0]);
    expect(rotation[2]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(rotation[3]).toBeCloseTo(Math.SQRT1_2, 12);
    mountedPose([0, 0, 0], IDENTITY, m, 0, 0, position, rotation);
    expect(rotation).toEqual([0, 0, 0, 1]);
    expect(startOf(m)).toEqual({ slide: 1, turn: 4 });
    expect(startOf(mount({ id: 'plain' }))).toEqual({ slide: 0, turn: 0 });
  });
});

describe('socketCentre: where a socket is aimed at and outlined (N8b, N8d)', () => {
  it('is where its piece starts: the slide start in its unit times `per`, round the hinge', () => {
    // A decay counter's tube slid 40 mm out (per 0.001 m): 4 cm along, not 40 m.
    const tube = mount({
      id: 'tube',
      at: [-0.035, 0.02, 0],
      slide: { axis: [-1, 0, 0], range: [10, 60], start: 40, per: 0.001 },
    });
    const out = socketCentre(tube, [0, 0, 0]);
    [-0.075, 0.02, 0].forEach((v, i) => expect(out[i]).toBeCloseTo(v, 12));
    // The piece fitted there is posed at the same point.
    const position: Vec3 = [0, 0, 0];
    mountedPose([0, 0, 0], IDENTITY, tube, 40, 0, position, [0, 0, 0, 1]);
    out.forEach((v, i) => expect(v).toBeCloseTo(position[i] ?? NaN, 12));
    // On a part hinged about −z through the origin, raised 90°: its far end (−1, 0, 0) goes up.
    const hinged = mount({
      id: 'stop',
      at: [-1, 0, 0],
      hinge: { at: [0, 0, 0], axis: [0, 0, -1], parameter: 'angle' },
    });
    const raised = socketCentre(hinged, [0, 0, 0], 90);
    [0, 1, 0].forEach((v, i) => expect(raised[i]).toBeCloseTo(v, 12));
  });
});

describe('mountFor', () => {
  const item = {
    mounts: [
      mount({ id: 'beam', accepts: ['boss'] }),
      mount({ id: 'base', accepts: ['gate', 'timer'] }),
      mount({ id: 'shelf', accepts: ['timer'] }),
    ],
  } as unknown as ItemDefinition;
  it('takes the first mount accepting a tag, or the one named', () => {
    expect(mountFor(item, ['timer'])?.id).toBe('base');
    expect(mountFor(item, ['timer'], 'shelf')?.id).toBe('shelf');
    expect(mountFor(item, ['boss'], 'shelf')).toBeUndefined();
    expect(mountFor(item, ['bob'])).toBeUndefined();
    expect(mountFor({} as ItemDefinition, ['boss'])).toBeUndefined();
  });
});

describe('adjusted', () => {
  const step = { adjust: { tolerance: 0.5 } } as unknown as SetupStep;
  it('is within its tolerance, the tolerance itself included', () => {
    expect(adjusted(step, 0.5)).toBe(true);
    expect(adjusted(step, -0.5)).toBe(true);
    expect(adjusted(step, 0.51)).toBe(false);
    expect(adjusted({} as SetupStep, 99)).toBe(true); // not an adjustment
  });
});

describe('offered: a reading needs its instrument', () => {
  const definition = {
    measurements: [{ id: 'theta', instrument: 'sensor' }, { id: 'height' }],
    results: [
      { id: 'period', instrument: 'timer' },
      { id: 'amplitude', instrument: 'sensor' },
    ],
    graphs: [
      { id: 'angle-time', x: 'time', y: ['theta'] },
      { id: 'plain', x: 'time', y: ['height'] },
      { id: 'framed', x: 'time', y: ['height'], instrument: 'camera' },
    ],
  } as unknown as ExperimentDefinition;

  it('offers only what the assembled instruments read', () => {
    const none = offered(definition, () => false);
    expect([...none.measurements]).toEqual(['height']);
    expect([...none.results]).toEqual([]);
    expect([...none.graphs]).toEqual(['plain']);
    const timer = offered(definition, (p) => p === 'timer');
    expect([...timer.results]).toEqual(['period']);
    expect([...timer.graphs]).toEqual(['plain']);
    const all = offered(definition, () => true);
    expect([...all.measurements]).toEqual(['theta', 'height']);
    expect([...all.results]).toEqual(['period', 'amplitude']);
    expect([...all.graphs]).toEqual(['angle-time', 'plain', 'framed']);
  });

  it('names what to fit for a graph', () => {
    expect(missingFor(definition, 'angle-time', () => false)).toEqual(['sensor']);
    expect(missingFor(definition, 'framed', () => false)).toEqual(['camera']);
    expect(missingFor(definition, 'angle-time', () => true)).toEqual([]);
    expect(missingFor(definition, 'nope', () => false)).toEqual([]);
  });
});
