import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import { OPEN_SUBJECTS, openCore } from '../../../content/openSubjects';
import { Registry } from '../../../core/Registry';
import { buildContent } from '../../../game/content';
import { BUILT_IN_BEHAVIORS } from '../../../gameplay/interaction/behaviors';
import { BUILT_IN_MODELS } from '../../../simulation/models';
import { translateRoom } from '../../../world/campus';
import { type RoomDefinition, RoomDefinitionSchema } from '../../../world/definitions';
import { HUB_PROPS } from '../props/hub';
import { type WallFrame, wallFrames, WallPlan } from './frame';
import { OCULUS_PANE } from './glazing';
import { RING, SKYLIGHT, TALL } from './hall';
import { dressRoom } from './index';

// The hall, the lived-in rooms and the corridor: their windows hang where a wall is free, their
// paint follows the room wherever it is drawn, and nothing stands in anybody's way.

const content = buildContent(bundledContent, {
  behaviors: new Registry('behaviour', BUILT_IN_BEHAVIORS),
  models: new Registry('simulation model', BUILT_IN_MODELS),
});
const sizeOf = (id: string) => content.items.tryGet(id)?.visual.size;
const room = (id: string) => content.rooms.get(id);
/** The hub as it is played: a closed subject has no door there, nor its sign. */
const playedHub = RoomDefinitionSchema.parse(
  (openCore(bundledContent, OPEN_SUBJECTS).rooms as { id: string }[]).find(
    (r) => r.id === 'simlab-hub',
  ),
);
const ROOMS = ['preparation-room', 'teacher-room', 'cleanroom-corridor', 'simlab-hub'];

const geometryOf = (r: RoomDefinition, finish: string) =>
  dressRoom(r, sizeOf).find((p) => p.finish === finish)?.geometry;

function points(geometry: THREE.BufferGeometry): THREE.Vector3[] {
  const p = geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
}

interface Pane {
  wall: string;
  a: [number, number];
  y: [number, number];
}

/** A room's panes (a box is 24 vertices): the wall each hangs on and its rectangle there. */
function panes(r: RoomDefinition): Pane[] {
  const geometry = geometryOf(r, 'outside-sky');
  if (!geometry) return [];
  const all = points(geometry);
  const out: Pane[] = [];
  for (let i = 0; i < all.length; i += 24) {
    const { min, max } = new THREE.Box3().setFromPoints(all.slice(i, i + 24));
    const on = (f: WallFrame) => {
      const [n0, n1] = f.alongX ? [min.z, max.z] : [min.x, max.x];
      return Math.min(Math.abs(n0 - f.at), Math.abs(n1 - f.at)) < 1e-3 && n1 - n0 < 0.05;
    };
    const f = wallFrames(r).find(on);
    if (!f) throw new Error('a pane off every wall');
    const a: [number, number] = f.alongX ? [min.x, max.x] : [min.z, max.z];
    out.push({ wall: f.wall, a, y: [min.y - f.floor, max.y - f.floor] });
  }
  return out;
}

describe('the hall, home and clean dressing', { timeout: 30_000 }, () => {
  it.each(ROOMS)('%s: at most two draws, every painted piece with its colour', (id) => {
    const parts = dressRoom(room(id), sizeOf);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every((p) => p.finish === 'paint' || p.finish === 'outside-sky')).toBe(true);
    const paint = geometryOf(room(id), 'paint');
    expect(paint?.getAttribute('color').count).toBe(paint?.getAttribute('position').count);
    const triangles = parts.reduce((n, { geometry }) => n + (geometry.index?.count ?? 0) / 3, 0);
    // Aim: under 8 000. The hub is over it for its leaves and its timber (the hard limit is 60 000).
    expect(triangles, `${id}: ${triangles}`).toBeLessThan(12_000);
  });

  it.each(ROOMS)('%s: the same dressing wherever the room is drawn', (id) => {
    const [dx, dy, dz] = [40, 3, -25];
    const here = dressRoom(room(id), sizeOf);
    const there = dressRoom(translateRoom(room(id), [dx, dy, dz]), sizeOf);
    expect(there.map((p) => p.finish)).toEqual(here.map((p) => p.finish));
    here.forEach(({ geometry }, k) => {
      const [a, b] = [points(geometry), points(there[k]?.geometry ?? new THREE.BufferGeometry())];
      expect(b.length).toBe(a.length);
      const off = a.map((v, i) => v.distanceTo((b[i] ?? v).clone().sub({ x: dx, y: dy, z: dz })));
      expect(Math.max(...off)).toBeLessThan(1e-3);
    });
  });

  it('hangs a window over the desk and one over the bed in the preparation room', () => {
    const found = panes(room('preparation-room'));
    expect(found.map((p) => p.wall).sort()).toEqual(['north', 'west']);
    const desk = found.find((p) => p.wall === 'north');
    expect(desk?.a[0]).toBeCloseTo(1.55, 2);
    expect(desk?.y).toEqual([expect.closeTo(1, 3), expect.closeTo(2.35, 3)]);
    const bed = found.find((p) => p.wall === 'west');
    expect(bed?.a[0]).toBeCloseTo(0.7, 2);
    expect(bed?.y[1]).toBeCloseTo(2.35, 3);
  });

  it("gives the teacher's room one window, over the bed: the whiteboard keeps its wall", () => {
    expect(panes(room('teacher-room')).map((p) => p.wall)).toEqual(['east']);
    expect(panes(room('cleanroom-corridor'))).toEqual([]);
  });

  it.each(['preparation-room', 'teacher-room'])(
    '%s: 0.85 m clear round its doorways (window frames too)',
    (id) => {
      const r = room(id);
      const { min, max } = r.bounds;
      const paint = geometryOf(r, 'paint');
      // What stands in the room: neither flat on a wall nor the rug.
      const standing = points(paint ?? new THREE.BufferGeometry()).filter(
        (v) =>
          v.y > 0.01 && Math.min(v.x - min[0], max[0] - v.x, v.z - min[2], max[2] - v.z) > 0.015,
      );
      expect(standing.length).toBeGreaterThan(0);
      for (const f of wallFrames(r)) {
        for (const o of r.openings.filter((o) => o.wall === f.wall)) {
          for (const v of standing) {
            const [a, d] = f.alongX ? [v.x, Math.abs(v.z - f.at)] : [v.z, Math.abs(v.x - f.at)];
            const beside = Math.max(0, Math.abs(a - o.center) - o.width / 2);
            if (Math.hypot(beside, d) < 0.85)
              throw new Error(`${f.wall}: ${v.toArray().join(', ')}`);
          }
        }
      }
    },
  );

  it('rings the hub with sky between its pilasters, and opens its south corners below', () => {
    const hub = room('simlab-hub');
    const all = panes(hub);
    const ring = all.filter((p) => Math.abs(p.y[0] - RING.y0) < 1e-3);
    for (const f of wallFrames(hub)) {
      const here = ring.filter((p) => p.wall === f.wall);
      expect(here.length, f.wall).toBe(3);
      const glass = here.reduce((n, p) => n + p.a[1] - p.a[0], 0);
      expect(glass / (f.span[1] - f.span[0]), f.wall).toBeGreaterThan(0.85);
      // Clear of the pilasters: they run from floor to roof in front of the wall.
      const plan = new WallPlan(hub, f, sizeOf);
      for (const o of plan.occupants.filter((o) => o.y0 < 0.1 && o.y1 > 8)) {
        expect(here.some((p) => p.a[0] < o.a1 && o.a0 < p.a[1])).toBe(false);
      }
    }
    // A long bay's panes are all as wide: its mullions share it evenly, whatever item hangs in it.
    const north = ring.find((p) => p.wall === 'north' && p.a[1] - p.a[0] > 10)!;
    const front = hub.bounds.min[2] + 0.064; // the mullions' faces, 0.07 wide
    const edges = points(geometryOf(hub, 'paint')!)
      .filter((v) => Math.abs(v.y - RING.y0) < 1e-3 && Math.abs(v.z - front) < 1e-3)
      .map((v) => v.x)
      .filter((x) => x > north.a[0] && x < north.a[1])
      .sort((p, q) => p - q);
    const mullions = edges
      .filter((x, i) => i === 0 || x - edges[i - 1]! > 0.5)
      .map((x) => x + 0.035);
    const ends = [...mullions, north.a[1]];
    const widths = ends.map((x, i) => x - (i === 0 ? north.a[0] : ends[i - 1]!));
    expect(widths.length).toBeGreaterThan(5);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.01);
    const below = all.filter((p) => !ring.includes(p));
    expect(below.map((p) => p.wall)).toEqual(['south', 'south']);
    for (const p of below) {
      expect(p.y).toEqual([expect.closeTo(TALL.y0, 3), expect.closeTo(TALL.y1, 3)]);
      expect(Math.min(Math.abs(p.a[0]), Math.abs(p.a[1]))).toBeGreaterThan(9.85);
    }
  });

  it('runs the wall joints down to the wainscot, or to the skirting where there is none', () => {
    const hub = room('simlab-hub');
    const east = wallFrames(hub).find((f) => f.wall === 'east')!;
    const plan = new WallPlan(hub, east, sizeOf);
    const low = plan.occupants.filter((o) => o.y0 < 0.1 && o.y1 > 1 && o.y1 < 1.2);
    // The joints' faces, 3 mm off the wall, below the boards: their feet.
    const feet = new Map<string, number>();
    for (const v of points(geometryOf(hub, 'paint')!)) {
      if (Math.abs(east.at - v.x - 0.003) > 1e-4 || v.y > 4.2) continue;
      const key = v.z.toFixed(3);
      feet.set(key, Math.min(feet.get(key) ?? 9, v.y));
    }
    expect(feet.size).toBeGreaterThan(4);
    for (const [key, foot] of feet) {
      const z = Number(key);
      if (plan.openings.some((o) => o.a0 - 0.1 < z && z < o.a1 + 0.1)) continue;
      expect(foot).toBeCloseTo(low.some((o) => o.a0 < z && z < o.a1) ? 1.12 : 0.1, 3);
    }
    expect([...feet.values()].some((y) => y < 0.2)).toBe(true);
  });

  it('grows a green wall where a closed subject has no door, clear of all that hangs there', () => {
    // Leaves (greener than they are red or blue) between the wainscot and the ivy.
    const leavesOf = (hub: RoomDefinition) => {
      const paint = geometryOf(hub, 'paint');
      if (!paint) throw new Error('no paint');
      const color = paint.getAttribute('color');
      return points(paint).filter(
        (v, i) => v.y < 4.2 && color.getY(i) > 1.4 * Math.max(color.getX(i), color.getZ(i)),
      );
    };
    expect(leavesOf(room('simlab-hub'))).toEqual([]); // every door there
    const paintOf = (hub: RoomDefinition) => points(geometryOf(hub, 'paint')!);
    const behindDesk = (v: THREE.Vector3) =>
      Math.abs(v.x) < 2.05 && v.z < -11.9 && v.y > 0.1 && v.y < 4.3;
    expect(paintOf(room('simlab-hub')).filter(behindDesk).length).toBeLessThan(30); // a joint
    expect(paintOf(playedHub).filter(behindDesk).length).toBeGreaterThan(500); // timber
    const hub = playedHub;
    const leaves = leavesOf(hub);
    const west = wallFrames(hub).find((f) => f.wall === 'west');
    if (!west) throw new Error('no west wall');
    expect(leaves.length).toBeGreaterThan(1000);
    for (const v of leaves) expect(v.x - west.at).toBeLessThan(0.45);
    const across = new THREE.Box3().setFromPoints(leaves);
    for (const o of new WallPlan(hub, west, sizeOf).occupants) {
      const apart =
        across.max.z < o.a0 || across.min.z > o.a1 || across.max.y < o.y0 || across.min.y > o.y1;
      expect(apart).toBe(true);
    }
  });

  it('paints the sky’s light into the lived-in rooms: lightest beside their windows', () => {
    const r = room('preparation-room');
    const paint = geometryOf(r, 'paint');
    if (!paint) throw new Error('no paint');
    const color = paint.getAttribute('color');
    // The east wall over the shelf's height, from the desk's corner (the north window) southwards.
    const light = points(paint).flatMap((v, i) =>
      Math.abs(v.x - (r.bounds.max[0] - 0.004)) < 1e-4 && v.y > 2.2 && v.y < 2.6
        ? [{ z: v.z, c: color.getY(i) }]
        : [],
    );
    const mean = (from: number, to: number) => {
      const here = light.filter((l) => l.z >= from && l.z <= to);
      return here.reduce((n, l) => n + l.c, 0) / here.length;
    };
    expect(mean(-2.6, -1.5)).toBeGreaterThan(1.1 * mean(1, 3));
  });

  it('opens the roof light on the sky, inside its ring, as a pane that can go alone', () => {
    const hub = room('simlab-hub');
    const oculus = hub.placements.find((p) => p.item === 'hub-oculus');
    const [width = 0] = sizeOf('hub-oculus') ?? [];
    const found = dressRoom(hub, sizeOf).filter((p) => p.geometry.name === SKYLIGHT);
    expect(found.map((p) => p.finish)).toEqual(['outside-sky']);
    const { min, max } = new THREE.Box3().setFromPoints(points(found[0]!.geometry));
    expect((min.x + max.x) / 2).toBeCloseTo(oculus!.position[0], 3);
    expect((min.z + max.z) / 2).toBeCloseTo(oculus!.position[2], 3);
    expect((max.x - min.x) / width).toBeGreaterThan(OCULUS_PANE);
    // Just over the prop's glowing ring, which it is wider than, and under the ceiling.
    const [, height = 0] = sizeOf('hub-oculus') ?? [];
    const ring = HUB_PROPS.oculus([width, height, width]).find((p) => p.finish === 'body');
    ring!.geometry.computeBoundingBox();
    const top = oculus!.position[1] + height / 2 + ring!.geometry.boundingBox!.max.y;
    expect(min.y).toBeGreaterThan(top + 0.005);
    expect(max.y).toBeLessThan(hub.bounds.max[1] - 0.04);
  });

  it('keeps the corridor flat on its walls, its far end the palest', () => {
    const r = room('cleanroom-corridor');
    const { min, max } = r.bounds;
    const paint = geometryOf(r, 'paint');
    if (!paint) throw new Error('no paint');
    const color = paint.getAttribute('color');
    const light = { far: [] as number[], side: [] as number[] };
    points(paint).forEach((v, i) => {
      expect(Math.min(v.x - min[0], max[0] - v.x, v.z - min[2], max[2] - v.z)).toBeLessThan(0.015);
      if (Math.abs(v.y - 0.88) > 1e-3) return;
      if (v.z - min[2] < 0.009 && v.x > min[0] + 0.02 && v.x < max[0] - 0.02)
        light.far.push(color.getX(i));
      else if (v.x - min[0] < 0.009 && v.z > min[2] + 0.02) light.side.push(color.getX(i));
    });
    expect(Math.max(...light.far)).toBeGreaterThan(Math.max(...light.side.filter((c) => c < 0.8)));
  });
});
