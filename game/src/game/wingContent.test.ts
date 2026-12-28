import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/math';
import { bundledContent } from '../content';
import parked from '../content/lab-placements.parked.json';
import scenesJson from '../content/scenes.json';
import laboratoriesJson from '../content/laboratories.json';
import topicsJson from '../content/topics.json';
import { workPoint } from '../gameplay/experiment/workPositions';
import { type ItemDefinition, ItemDefinitionSchema } from '../gameplay/item';
import { BESIDE_M } from '../gameplay/storage/guide';
import { CABINET_PARAM, parseShelf, SHELF_PARAM } from '../gameplay/storage/stock';
import { type Placement, type RoomDefinition, RoomDefinitionSchema } from '../world/definitions';
import { LIGHT_SLOTS } from '../world/lighting';
import type { WorldEntity } from '../world/World';
import { WING_ROOMS } from './parkedPhysics';

// Phase N11 (docs/phase-n11-physics-wing.md): the Physics wing by topic room, phase 1a, as content.
// Every open experiment has its own station in its topic's room, its apparatus already at work on
// its own bench (or on its floor bay), and its parts on its own shelf at the bench's end — exactly
// its parts. The others are parked (planned): no station in the game, their placements kept in the
// parked file for the unit fixtures. The light budget, the coming-soon fronts and the topics'
// status are the spec's. Phase 2a (N11, 2026-12-14): Dynamics opens, its six stations on its own
// benches (Hooke's spring stand on its floor bay); 22 experiments stay parked. Phase 2b (2026-12-15):
// Energy & Momentum, Optics, Fluids, Heat & Gases and Magnetism & Nuclear open. Phase 3
// (2026-12-15): Oscillations & Waves opens, five stations in its room (the pendulum's gantry on its
// floor bay) and the ripple tank in its darkroom; no experiment stays parked.

const items = new Map(
  (bundledContent.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
const itemOf = (id: string): ItemDefinition => {
  const item = items.get(id);
  if (!item) throw new Error(`no item ${id}`);
  return item;
};
const allRooms = (bundledContent.rooms as unknown[]).map((raw) => RoomDefinitionSchema.parse(raw));
const room = (id: string): RoomDefinition => allRooms.find((r) => r.id === id)!;
const wing = WING_ROOMS.map(room);
const scene = scenesJson.find((s) => s.id === 'physics-lab') as { rooms: string[] };
const topics = topicsJson as {
  id: string;
  subject: string;
  status?: string;
  room?: string;
  experiments: string[];
}[];

/** The open stations: apparatus placement, its room, its shelf's code, how it stands. */
const STATIONS = {
  'projectile-motion': { room: 'phys-kinematics', id: 'launcher', shelf: 'PM', on: 'floor' },
  'measuring-speed': { room: 'phys-kinematics', id: 'speed', shelf: 'MS', on: 'speed-bench' },
  'free-fall': { room: 'phys-kinematics', id: 'tower', shelf: 'FF', on: 'floor' },
  'newtons-second-law': {
    room: 'phys-kinematics',
    id: 'newton',
    shelf: 'NL',
    on: 'newton-bench',
  },
  'ohms-law': { room: 'phys-electricity', id: 'circuit', shelf: 'OL', on: 'ohm-bench' },
  'cell-emf': { room: 'phys-electricity', id: 'emf', shelf: 'CE', on: 'emf-bench' },
  'electrical-power': { room: 'phys-electricity', id: 'power', shelf: 'EP', on: 'power-bench' },
  capacitor: { room: 'phys-electricity', id: 'rc', shelf: 'CP', on: 'rc-bench' },
  'electric-field': { room: 'phys-field-booth', id: 'field', shelf: 'EF', on: 'field-bench' },
  'atwood-machine': { room: 'phys-dynamics', id: 'atwood', shelf: 'AT', on: 'atwood-bench' },
  'hookes-law': { room: 'phys-dynamics', id: 'spring', shelf: 'HK', on: 'floor' },
  'inclined-plane': { room: 'phys-dynamics', id: 'incline', shelf: 'IP', on: 'incline-bench' },
  'circular-motion': { room: 'phys-dynamics', id: 'whirl', shelf: 'CM', on: 'whirl-bench' },
  'force-composition': { room: 'phys-dynamics', id: 'forces', shelf: 'FC', on: 'forces-bench' },
  'moment-of-force': { room: 'phys-dynamics', id: 'lever', shelf: 'MF', on: 'lever-bench' },
  'mechanical-energy': { room: 'phys-energy', id: 'energy', shelf: 'ME', on: 'energy-bench' },
  collisions: { room: 'phys-energy', id: 'collision', shelf: 'CO', on: 'collision-bench' },
  refraction: { room: 'phys-optics', id: 'refraction', shelf: 'RF', on: 'refraction-bench' },
  reflection: { room: 'phys-optics', id: 'mirror', shelf: 'MR', on: 'mirror-bench' },
  'converging-lens': { room: 'phys-optics', id: 'lens', shelf: 'CL', on: 'lens-bench' },
  'double-slit': { room: 'phys-optics', id: 'young', shelf: 'DS', on: 'young-bench' },
  buoyancy: { room: 'phys-matter', id: 'buoyancy', shelf: 'BY', on: 'buoyancy-bench' },
  'liquid-pressure': { room: 'phys-matter', id: 'pressure', shelf: 'LP', on: 'pressure-bench' },
  'specific-heat': {
    room: 'phys-matter',
    id: 'calorimeter',
    shelf: 'SH',
    on: 'calorimeter-bench',
  },
  'latent-heat': { room: 'phys-matter', id: 'ice', shelf: 'LH', on: 'ice-bench' },
  boyle: { room: 'phys-matter', id: 'boyle', shelf: 'BL', on: 'boyle-bench' },
  // Charles's shelf is CH (built as CL; Optics' converging lens took CL first at the merge).
  charles: { room: 'phys-matter', id: 'charles', shelf: 'CH', on: 'charles-bench' },
  pendulum: { room: 'phys-waves', id: 'pendulum', shelf: 'PD', on: 'floor' },
  resonance: { room: 'phys-waves', id: 'resonance', shelf: 'RS', on: 'resonance-bench' },
  'sound-frequency': { room: 'phys-waves', id: 'sound', shelf: 'SF', on: 'sound-bench' },
  'standing-wave': { room: 'phys-waves', id: 'string', shelf: 'SW', on: 'string-bench' },
  'speed-of-sound': { room: 'phys-waves', id: 'tube', shelf: 'SS', on: 'tube-bench' },
  'ripple-tank': { room: 'phys-ripple-booth', id: 'ripple', shelf: 'RT', on: 'ripple-bench' },
  'magnetic-force': { room: 'phys-magnetism', id: 'balance', shelf: 'MG', on: 'balance-bench' },
  induction: { room: 'phys-magnetism', id: 'induction', shelf: 'EI', on: 'induction-bench' },
  'ac-generator': { room: 'phys-magnetism', id: 'generator', shelf: 'AG', on: 'generator-bench' },
  'radioactive-decay': { room: 'phys-magnetism', id: 'decay', shelf: 'RD', on: 'decay-bench' },
} as const;

/** A placement as a world entity at rest (placement position is its base; pose its box's centre). */
function entityOf(roomId: string, p: Placement): WorldEntity {
  const item = itemOf(p.item);
  const half = p.rotationY / 2;
  return {
    id: `${roomId}/${p.id}`,
    roomId,
    item,
    params: p.params,
    pose: {
      position: [p.position[0], p.position[1] + item.visual.size[1] / 2, p.position[2]],
      rotation: [0, Math.sin(half), 0, Math.cos(half)],
    },
  } as unknown as WorldEntity;
}

/** A placement's footprint (x0, x1, z0, z1), quarter turns only. */
function footprint(p: Placement): [number, number, number, number] {
  const [w, , d] = itemOf(p.item).visual.size;
  const quarter = Math.abs(Math.sin(p.rotationY)) > 0.5;
  const [hx, hz] = quarter ? [d / 2, w / 2] : [w / 2, d / 2];
  return [p.position[0] - hx, p.position[0] + hx, p.position[2] - hz, p.position[2] + hz];
}
/** The gap (m) between two footprints, 0 where they touch or overlap. */
function gap(a: Placement, b: Placement): number {
  const [ax0, ax1, az0, az1] = footprint(a);
  const [bx0, bx1, bz0, bz1] = footprint(b);
  return Math.hypot(Math.max(0, bx0 - ax1, ax0 - bx1), Math.max(0, bz0 - az1, az0 - bz1));
}

describe('the Physics wing (Phase N11)', () => {
  it('is the gallery and its open rooms, in the scene and the laboratory', () => {
    expect(scene.rooms).toEqual(WING_ROOMS);
    expect(laboratoriesJson.find((l) => l.id === 'physics')?.rooms).toEqual(WING_ROOMS);
    expect(room('physics-lab').bounds).toEqual({ min: [-5, 0, -2], max: [38, 4, 2] });
    for (const gone of ['pendulum-bay', 'waves-optics']) {
      expect(allRooms.some((r) => r.id === gone)).toBe(false);
    }
  });

  it('opens every physics topic in its room; none is planned any more', () => {
    const physics = topics.filter((t) => t.subject === 'physics');
    expect(physics.filter((t) => t.status === 'open').map((t) => [t.id, t.room])).toEqual([
      ['kinematics', 'phys-kinematics'],
      ['dynamics', 'phys-dynamics'],
      ['conservation-laws', 'phys-energy'],
      ['fluids', 'phys-matter'],
      ['oscillations-and-waves', 'phys-waves'],
      ['electricity', 'phys-electricity'],
      ['optics', 'phys-optics'],
      ['thermal-physics', 'phys-matter'],
      ['ideal-gases', 'phys-matter'],
      ['magnetism', 'phys-magnetism'],
      ['nuclear-physics', 'phys-magnetism'],
    ]);
    expect(physics.filter((t) => t.status !== 'open').every((t) => t.status === 'planned')).toBe(
      true,
    );
    for (const t of physics) if (t.room) expect(scene.rooms).toContain(t.room);
  });

  it('has a station for exactly the experiments of an open topic (all 37)', () => {
    const playable = new Set(
      topics.filter((t) => t.status === 'open').flatMap((t) => t.experiments),
    );
    const stations = wing.flatMap((r) =>
      r.placements.flatMap((p) =>
        typeof p.params.experimentId === 'string' ? [p.params.experimentId] : [],
      ),
    );
    expect(stations.sort()).toEqual([...playable].sort());
    expect(Object.keys(STATIONS).sort()).toEqual([...playable].sort());
  });

  it('keeps no parked experiment: every station of the parked file is in the game', () => {
    const playable = new Set(Object.keys(STATIONS));
    const lists = parked.placements as { placements: { params?: { experimentId?: unknown } }[] }[];
    const parkedIds = lists
      .flatMap((a) => a.placements)
      .flatMap((p) => {
        const id = p.params?.experimentId;
        return typeof id === 'string' && !playable.has(id) ? [id] : [];
      });
    expect(new Set(parkedIds).size).toBe(0);
    const physics = topics.filter((t) => t.subject === 'physics').flatMap((t) => t.experiments);
    expect(new Set([...parkedIds, ...playable])).toEqual(new Set(physics));
  });

  it.each(Object.entries(STATIONS))(
    '%s: its apparatus stands at work on its own bench (or its floor bay), in no store',
    (_, s) => {
      const r = room(s.room);
      const base = r.placements.find((p) => p.id === s.id)!;
      expect(base, s.id).toBeDefined();
      expect(base.params[SHELF_PARAM]).toBeUndefined();
      if (s.on === 'floor') {
        expect(base.position[1]).toBe(0);
        return;
      }
      const bench = r.placements.find((p) => p.id === s.on)!;
      const benchEntity = entityOf(r.id, bench);
      const at = itemOf(bench.item).workPositions![0]!.at;
      const point = workPoint(benchEntity, at, [0, 0, 0] as Vec3);
      expect(base.position[0]).toBeCloseTo(point[0], 4);
      expect(base.position[1]).toBeCloseTo(point[1], 4);
      expect(base.position[2]).toBeCloseTo(point[2], 4);
      // Its turn: square to the bench (a long apparatus along it).
      expect(Math.abs(Math.sin(base.rotationY - bench.rotationY))).toBeLessThan(1e-4);
    },
  );

  it.each(Object.entries(STATIONS))(
    '%s: its parts are on its own shelf beside it, and that shelf holds nothing else',
    (_, s) => {
      const r = room(s.room);
      const store = r.placements.find((p) => p.params[CABINET_PARAM] === s.shelf)!;
      expect(store, s.shelf).toBeDefined();
      expect(store.item).toBe(r.dark ? 'station-shelf-dark' : 'station-shelf');
      const base = r.placements.find((p) => p.id === s.id)!;
      expect(
        Math.hypot(store.position[0] - base.position[0], store.position[2] - base.position[2]),
      ).toBeLessThanOrEqual(BESIDE_M);
      const pieces = r.placements.filter((p) => p.params.station === s.id);
      expect(pieces.length).toBeGreaterThan(0);
      for (const piece of pieces) {
        expect(parseShelf(String(piece.params[SHELF_PARAM]))?.cabinet, piece.id).toBe(s.shelf);
      }
      // What the shelf holds: the station's own pieces (and, for the launcher, its spare balls).
      const held = wing
        .flatMap((w) => w.placements)
        .filter((p) => parseShelf(String(p.params[SHELF_PARAM] ?? ''))?.cabinet === s.shelf);
      const foreign = held.filter(
        (p) => p.params.station !== s.id && !(s.id === 'launcher' && p.id.startsWith('stock-c4-')),
      );
      expect(foreign.map((p) => p.id)).toEqual([]);
      // At the bench's end, 5 cm off it so a piece taken from its near side clears the bench (the
      // air track's beyond its free drop; floor rigs beside).
      if (s.on !== 'floor' && s.id !== 'newton') {
        const bench = r.placements.find((p) => p.id === s.on)!;
        expect(gap(store, bench)).toBeCloseTo(0.05, 6);
      }
    },
  );

  it('gives every store a unique code, a sign and a label per shelf', () => {
    const stores = wing.flatMap((r) => r.placements.filter((p) => p.params[CABINET_PARAM]));
    const codes = stores.map((p) => String(p.params[CABINET_PARAM]));
    expect(codes.sort()).toEqual(
      [
        ...['PM', 'MS', 'FF', 'NL', 'OL', 'CE', 'EP', 'CP', 'EF', 'CB', 'TK', 'TE'],
        ...['AT', 'HK', 'IP', 'CM', 'FC', 'MF', 'TD'],
        ...['ME', 'CO', 'TA'], // Energy & Momentum (phase 2b)
        ...['RF', 'MR', 'CL', 'DS', 'TO'], // Optics (phase 2b)
        ...['BY', 'LP', 'SH', 'LH', 'BL', 'CH', 'TM'], // Fluids, Heat & Gases (phase 2b)
        ...['PD', 'RS', 'SF', 'SW', 'SS', 'RT', 'TW'], // Oscillations & Waves (phase 3)
        ...['MG', 'EI', 'AG', 'RD', 'TG'], // Magnetism & Nuclear (its dock TG: Matter's is TM)
      ].sort(),
    );
    for (const code of codes) expect(code).toMatch(/^[A-Z]+$/);
    for (const r of wing) {
      for (const p of r.placements.filter((q) => /^station-shelf(-dark)?$/.test(q.item))) {
        const code = String(p.params[CABINET_PARAM]).toLowerCase();
        expect(r.placements.some((q) => q.item === `station-shelf-sign-${code}`)).toBe(true);
        for (const n of [1, 2, 3]) {
          expect(r.placements.some((q) => q.item === `station-shelf-label-${code}${n}`)).toBe(true);
        }
      }
    }
  });

  it('lights the rooms within the budget: gallery 0/2, K 1/2, E 1/1, booth 0/1, D 1/1, A 1/1, Optics 0/1, M 1/1, W 1/1, ripple 0/1, G 1/1', () => {
    const count = (id: string) => {
      const lights = room(id).lights;
      const key = lights.filter((l) => l.role === 'key').length;
      return [key, lights.length - key];
    };
    expect(count('physics-lab')).toEqual([0, 2]);
    expect(count('phys-kinematics')).toEqual([1, 2]);
    expect(count('phys-electricity')).toEqual([1, 1]);
    expect(count('phys-field-booth')).toEqual([0, 1]);
    expect(count('phys-dynamics')).toEqual([1, 1]);
    expect(count('phys-energy')).toEqual([1, 1]);
    expect(count('phys-optics')).toEqual([0, 1]);
    expect(count('phys-matter')).toEqual([1, 1]);
    expect(count('phys-waves')).toEqual([1, 1]);
    expect(count('phys-ripple-booth')).toEqual([0, 1]);
    expect(count('phys-magnetism')).toEqual([1, 1]);
    // Lit at once (content.ts checkLitAtOnce): from the gallery between the hub door and Dynamics'
    // door, the hub with the gallery, K, E and D — every key and every other slot of the pool.
    const hub = room('simlab-hub').lights;
    const hubKey = hub.filter((l) => l.role === 'key').length;
    expect(3 + hubKey).toBeLessThanOrEqual(LIGHT_SLOTS.key);
    expect(6 + hub.length - hubKey).toBeLessThanOrEqual(LIGHT_SLOTS.other);
  });

  it('places no coming-soon front on the gallery walls any more: every topic has its room', () => {
    const fronts = room('physics-lab').placements.filter((p) => p.item === 'coming-soon-portal');
    // Dynamics' front (x 9, north) opened in 2a; in 2b Conservation laws' (x 21.5, north), Optics'
    // (x 37.94, east end), Matter's (x 31.75, north) and Magnetism's (x 14.25, south); in 3 Waves'
    // (x 26.5, south).
    expect(fronts).toEqual([]);
    expect(topics.filter((t) => t.status === 'planned')).toEqual([]);
  });

  it('has no O-desk, joined benches or shared cabinets, racks and deep shelves any more', () => {
    const gone = new Set([
      'ring-desk',
      'ring-desk-joint',
      'ring-desk-joint-short',
      'ring-desk-joint-narrow',
      'ring-desk-joint-wide',
      'phys-glass-cabinet',
      'long-rack',
    ]);
    const left = wing.flatMap((r) => r.placements.filter((p) => gone.has(p.item)));
    expect(left.map((p) => p.id)).toEqual([]);
    // The one deep unit is the circuit bench's spares shelf (CB).
    const deep = wing.flatMap((r) => r.placements.filter((p) => p.item === 'deep-shelf'));
    expect(deep.map((p) => p.params[CABINET_PARAM])).toEqual(['CB']);
    expect(itemOf('lab-bench-wide').visual.joined).toBe(false);
  });
});
