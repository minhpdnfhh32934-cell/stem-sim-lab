import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../content';
import scenesJson from '../../content/scenes.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { HALL_ROOMS, oldPhysicsHall } from '../../game/parkedPhysics';
import { type ItemDefinition, ItemDefinitionSchema } from '../item';
import {
  backExtent,
  buildStock,
  layoutShelf,
  parseShelf,
  shelfFrames,
  stockSize,
  storedPlaces,
  storedPosition,
  takenOut,
} from './stock';

const items = new Map(
  (bundledContent.items as unknown[]).map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
const itemOf = (id: string) => items.get(id);
const rooms = (bundledContent.rooms as unknown[]).map((raw) => RoomDefinitionSchema.parse(raw));
const sceneRooms = (sceneId: string) =>
  (scenesJson.find((s) => s.id === sceneId)?.rooms ?? []).flatMap(
    (id) => rooms.find((r) => r.id === id) ?? [],
  );
/** The Physics hall as it was before Phase N11 (parkedPhysics.ts): its cabinets, racks and shelves. */
const hallRooms = (oldPhysicsHall().rooms as unknown[]).map((raw) =>
  RoomDefinitionSchema.parse(raw),
);
const hallScene = HALL_ROOMS.map((id) => hallRooms.find((r) => r.id === id)!);
const cabinet = items.get('phys-glass-cabinet') as ItemDefinition;
/** The experiments' workspace pieces (raw: only their ids and kinds are read). */
interface RawExperiment {
  readonly id: string;
  readonly workspace?: {
    readonly pieces: readonly { readonly id: string; readonly kind: string }[];
  };
}
const experiments = new Map(
  (bundledContent.experiments as readonly RawExperiment[]).map((e) => [e.id, e] as const),
);

describe('shelf ids', () => {
  it('are a cabinet letter and a number from the top', () => {
    expect(parseShelf('B2')).toEqual({ cabinet: 'B', number: 2 });
    expect(parseShelf('b2')).toBeNull();
    expect(parseShelf('B0')).toBeNull();
    expect(parseShelf('B')).toBeNull();
  });
});

describe('a glass-fronted cabinet’s shelves', () => {
  const frames = shelfFrames(cabinet);

  it('are its carcass’s floor and three shelves, top first, not its top', () => {
    expect(frames).toHaveLength(4);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]!.top).toBeLessThan(frames[i - 1]!.top);
    }
    expect(frames[0]!.top).toBeLessThan(cabinet.visual.size[1] / 2 - 0.05);
  });

  it('stand in front of the open aim box and under the next shelf', () => {
    const open = cabinet.visual.openBox!;
    for (const f of frames) {
      expect(f.z0).toBeGreaterThanOrEqual(open.center[2] + open.size[2] / 2 - 1e-9);
      expect(f.z1).toBeGreaterThan(f.z0 + 0.3);
      expect(f.clear).toBeGreaterThan(0.45);
    }
  });

  it('lay out groups left to right, front row first, inside the shelf', () => {
    const frame = frames[1]!;
    const [a, b] = layoutShelf(frame, [
      { size: [0.105, 0.035, 0.06], count: 6 },
      { size: [0.06, 0.06, 0.06], count: 1 },
    ]);
    expect(a!.fits && b!.fits).toBe(true);
    expect(a!.positions).toHaveLength(6);
    // Two columns of four rows hold six: the front row is filled first.
    expect(a!.positions[0]![2]).toBeCloseTo(a!.positions[1]![2]);
    expect(a!.positions[2]![2]).toBeLessThan(a!.positions[0]![2]);
    expect(b!.positions[0]![0]).toBeGreaterThan(Math.max(...a!.positions.map((p) => p[0])));
    for (const p of a!.positions) {
      expect(p[0]).toBeGreaterThan(frame.x0);
      expect(p[2]).toBeLessThan(frame.z1);
      expect(p[2]).toBeGreaterThan(frame.z0);
    }
  });

  // A narrow group between two others (B3's string between the pulley and the pendulum's string)
  // was hidden: its neighbours' aim boxes, widened to the least aim size, covered it, and the
  // nearer face won.
  it('aim at each group by a box round its pieces, off its neighbours', () => {
    const frame = frames[2]!;
    const groups = [
      { size: [0.05, 0.05, 0.05], count: 1 },
      { size: [0.02, 0.03, 0.02], count: 1 },
      { size: [0.03, 0.3, 0.03], count: 1 },
    ] as const;
    const laid = layoutShelf(frame, groups);
    const spans = laid.map((g) => [g.center[0] - g.half[0], g.center[0] + g.half[0]] as const);
    laid.forEach((g, i) => {
      const w = groups[i]!.size[0];
      for (const p of g.positions) {
        expect(p[0] - w / 2).toBeGreaterThan(spans[i]![0]);
        expect(p[0] + w / 2).toBeLessThan(spans[i]![1]);
      }
      if (i > 0) expect(spans[i]![0]).toBeGreaterThanOrEqual(spans[i - 1]![1] - 1e-12);
    });
    // Alone on its shelf, a small piece keeps the least aim size.
    const [alone] = layoutShelf(frame, [groups[1]]);
    expect(2 * alone!.half[0]).toBeCloseTo(0.12, 9);
  });

  it('say when a group does not fit', () => {
    const [big] = layoutShelf(frames[0]!, [{ size: [2, 0.1, 0.1], count: 1 }]);
    expect(big!.fits).toBe(false);
  });
});

describe('the Physics hall’s stock (before Phase N11: the parked hall)', () => {
  const index = buildStock(hallScene, itemOf);

  it('has cabinets A to I, four shelves each, long racks (L, M) and deep shelves (S, T, U), three each', () => {
    const letters = [...new Set([...index.shelves.values()].map((s) => s.cabinet))].sort();
    expect(letters).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'L', 'M', 'S', 'T', 'U']);
    expect(index.shelves.size).toBe(32 + 4 + 3 + 3 + 3 + 6);
    expect(index.shelves.get('G1')?.roomId).toBe('waves-optics');
    // Phase N7: open stores, no doors; the rack's cradles top first, as a cabinet's shelves.
    expect(index.shelves.get('L1')).toMatchObject({
      kind: 'rack',
      cabinetId: 'physics-lab/long-rack',
    });
    expect(index.shelves.get('S3')?.kind).toBe('deep');
    expect(index.shelves.get('A1')?.kind).toBe('cabinet');
    const rack = [1, 2, 3].map((n) => index.shelves.get(`L${n}`)!.frame.top);
    expect(rack[0]).toBeGreaterThan(rack[1]!);
    expect(rack[1]).toBeGreaterThan(rack[2]!);
    // The deep shelves are deep: an apparatus a cabinet's 0.33 m cannot hold lies there (N7b).
    expect(index.shelves.get('S1')!.frame.z1 - index.shelves.get('S1')!.frame.z0).toBeGreaterThan(
      0.5,
    );
  });

  it('keeps the N7a bases in their stores: the air track on the rack, the mat, its baseboard and the lever pivot in cabinets', () => {
    const shelf = (id: string) => index.slotOf.get(`physics-lab/${id}`)?.shelf.id;
    expect(shelf('newton')).toBe('L1');
    expect(shelf('circuit')).toBe('E4');
    expect(shelf('ohm-baseboard')).toBe('H2');
    expect(shelf('lever')).toBe('F4');
  });

  it('resolves every shelf named, and every piece fits its shelf', () => {
    expect(index.problems).toEqual([]);
    expect(index.slots.every((s) => s.fits)).toBe(true);
  });

  it('is seeded with pieces that exist today', () => {
    const count = (shelf: string, item: string) =>
      index.slots.find((s) => s.shelf.id === shelf && s.item.id === item)?.pieces.length ?? 0;
    expect(count('A4', 'part-ammeter')).toBe(6);
    expect(count('C4', 'projectile-ball')).toBe(8);
    expect(count('D2', 'part-resistor-100')).toBe(2);
    expect(count('D3', 'part-switch')).toBe(6);
    expect(count('A4', 'lab-tablet') + count('A3', 'lab-tablet')).toBe(6);
    // Phase N3 (the integration): identical instruments are interchangeable — a piece fitted on a
    // station's mount serves that station, whatever station it was placed for — so each item keeps
    // one slot, laid out by N0 §2 where it fits. A1 the timing (the eight stations' digital timers,
    // the stopwatch, the tape measure); B1 the light gates (ten: A1 cannot take them with the
    // timers; N0's retort stands for B1 are not in the hall yet) and the cameras; A2 the rules and
    // scales; A3 half the tablets, the sensors and the data loggers; A4 the meters, the spring
    // balances and the other tablets.
    expect(count('A1', 'digital-timer')).toBe(9); // N5-A: the latent heat's timer; N5-C: the Geiger counter's
    expect(count('A1', 'stopwatch')).toBe(2); // circular motion's and the capacitor's (Phase N4)
    expect(count('A1', 'tape-measure')).toBe(1);
    expect(count('B1', 'light-gate')).toBe(10);
    expect(count('B1', 'video-camera')).toBe(1);
    expect(count('B1', 'overhead-camera')).toBe(1);
    expect(count('A2', 'metre-rule')).toBe(3); // N5-C: the string's and the tube's too
    expect(count('A2', 'protractor')).toBe(1);
    expect(count('A2', 'resonance-scale')).toBe(1);
    expect(count('A3', 'motion-sensor')).toBe(8);
    expect(count('A3', 'rotary-sensor')).toBe(3);
    expect(count('A3', 'data-logger')).toBe(2);
    expect(count('A3', 'force-sensor')).toBe(1);
    expect(count('A4', 'spring-balance-10n')).toBe(3);
    // B: clamps and attachments (B2, with Hooke's damping vanes), pulleys and strings (B3, with the
    // Atwood machine's matched masses and riders), masses and hangers (B4: one slot per item, the
    // lever's two sets together, the incline's brass plates).
    expect(count('B2', 'boss-clamp')).toBe(1);
    expect(count('B2', 'pendulum-chuck')).toBe(1);
    expect(count('B2', 'damping-vane-005')).toBe(1);
    expect(count('B3', 'pendulum-string')).toBe(1);
    expect(count('B3', 'bench-pulley')).toBe(2); // N5-C: the air track's and the string bench's
    expect(count('B3', 'track-string')).toBe(2);
    expect(count('B3', 'atwood-pulley')).toBe(1);
    expect(count('B3', 'atwood-masses-150')).toBe(1);
    expect(count('B3', 'atwood-rider-40')).toBe(1);
    expect(count('B4', 'mass-hanger')).toBe(1);
    expect(count('B4', 'rider-mass')).toBe(3);
    expect(count('B4', 'lever-hanger')).toBe(2);
    // One item per slotted mass (the lever's, the whirl's, Hooke's and the string bench's): one slot each.
    expect(count('B4', 'slotted-mass-50g')).toBe(7);
    expect(count('B4', 'slotted-mass-100g')).toBe(8); // N5-C: the string bench's three too
    expect(count('B4', 'whirl-hanger')).toBe(2);
    expect(count('B4', 'slotted-mass-1kg')).toBe(2);
    expect(count('B4', 'brass-plate-1kg')).toBe(1);
    // C: the air tracks' parts (C1: the three feet — the induction track's too, Phase N4 — and five
    // glider masses in one slot each), the ramps' and the photogate rail's (C2), the energy
    // track's, the force board's and the lever's (C3), springs, bobs, balls and the whirling set (C4).
    expect(count('C1', 'air-track-foot')).toBe(3);
    expect(count('C1', 'air-blower')).toBe(1);
    expect(count('C1', 'air-hose')).toBe(1);
    expect(count('C1', 'air-track-glider')).toBe(1);
    expect(count('C1', 'glider-mass')).toBe(5);
    expect(count('C1', 'collision-glider-a')).toBe(1);
    expect(count('C2', 'bumper-velcro')).toBe(1);
    expect(count('C2', 'surface-strip-wood')).toBe(1);
    for (const deg of [5, 10, 15]) expect(count('C2', `angle-block-${deg}`)).toBe(1);
    expect(count('C2', 'rail-magnet')).toBe(1);
    expect(count('C3', 'energy-cart')).toBe(1);
    expect(count('C3', 'mass-bar')).toBe(3);
    expect(count('C3', 'lever-bar')).toBe(1);
    expect(count('C3', 'force-ring')).toBe(1);
    expect(count('C4', 'pendulum-bob')).toBe(1);
    expect(count('C4', 'electromagnet')).toBe(1);
    expect(count('C4', 'drop-ball')).toBe(1);
    expect(count('C4', 'spring-k20')).toBe(1);
    expect(count('C4', 'rubber-bung-40')).toBe(1);
    // Ohm's law by hand's: the supply and the leads by the circuit corner's parts (D1, D3), the
    // switch, the resistors and its two meters together on D4. Buoyancy's cubes and liquids (E3,
    // E4); resonance's kit with its generators (F1). Phase N4-A: electrical power's and the
    // capacitor's supplies beside Ohm's (D1), the three benches' leads (D3), electrical power's and
    // the cell EMF's switches and meters in Ohm's slots (D4: a part plugged into a board serves its
    // station, as a fitted piece does); R1 and R2 on D2; the cells and the rheostat on H2 and the
    // capacitor's kit on H1 and H3 (D1–D3 hold the circuit corner's parts, D4 is the coils' and magnets').
    expect(count('D1', 'dc-supply')).toBe(3);
    expect(count('D3', 'lead-set')).toBe(4);
    expect(count('D4', 'board-switch')).toBe(3);
    for (const ohms of [100, 220, 470, 1000]) expect(count('D4', `board-resistor-${ohms}`)).toBe(2);
    expect(count('D4', 'board-ammeter')).toBe(4); // and the current balance's (Phase N4-B)
    expect(count('D4', 'board-voltmeter')).toBe(3);
    expect(count('D2', 'board-resistor-10-25w')).toBe(1);
    expect(count('D2', 'board-resistor-20-25w')).toBe(1);
    for (const cell of [
      'board-cell-new',
      'board-cell-used',
      'board-cell-pack-3v',
      'board-rheostat-10',
    ])
      expect(count('H2', cell)).toBe(1);
    // The capacitor's own parts on H1 (the N4–N5 integration: H3 is full with the magnetism kits).
    for (const part of ['board-resistor-1000', 'board-capacitor-470', 'board-two-way-switch'])
      expect(count('H1', part)).toBe(1);
    expect(count('H1', 'current-sensor')).toBe(1);
    expect(count('E3', 'cube-cu-30')).toBe(1);
    expect(count('E4', 'bottle-water')).toBe(2);
    // N5-A: heat on E1 (the calorimeter's and the ice funnels' pieces: heaters, supplies,
    // joulemeters, thermometers, balances, the beakers of water), gases on E2 (Boyle's syringes,
    // piston, stop and gauge; Charles's tubes, ruler and thermostat), the liquid pressure probe
    // and manometer on E3 after the cubes, its bottles in the buoyancy's slots on E4 (A4, N0's
    // shelf for the instruments, is full).
    expect(count('E1', 'immersion-heater')).toBe(2);
    expect(count('E1', 'heater-supply')).toBe(2);
    expect(count('E1', 'joulemeter-1j')).toBe(2);
    expect(count('E1', 'joulemeter-100j')).toBe(2);
    expect(count('E1', 'lab-thermometer')).toBe(2);
    expect(count('E1', 'electronic-balance')).toBe(2);
    expect(count('E1', 'water-beaker-200')).toBe(1);
    expect(count('E2', 'gas-syringe-1ml')).toBe(1);
    expect(count('E2', 'syringe-piston')).toBe(1);
    expect(count('E2', 'pressure-gauge')).toBe(1);
    expect(count('E2', 'gas-column-tube-10')).toBe(1);
    expect(count('E2', 'bath-thermostat')).toBe(1);
    expect(count('E3', 'thistle-probe')).toBe(1);
    expect(count('E3', 'u-tube-manometer')).toBe(1);
    expect(count('E4', 'bottle-ethanol')).toBe(2);
    // Phase N5-C: the string bench's generators beside resonance's (F1); waves and sound on F — the
    // forks, the tube and the microphones (F2), the oscilloscope and its readout (F4), the field
    // probe (F4: D is the electricity stations'); radioactivity on H.
    expect(count('F1', 'signal-generator')).toBe(2);
    expect(count('F1', 'vibration-generator')).toBe(2);
    for (const hz of [256, 320]) expect(count('F2', `tuning-fork-${hz}`)).toBe(1);
    for (const hz of [384, 440, 512]) expect(count('F2', `tuning-fork-${hz}`)).toBe(2);
    expect(count('F2', 'resonance-tube')).toBe(1);
    expect(count('F2', 'microphone')).toBe(2);
    // The oscilloscope and its readout on F4 (the integration: F3 is full with the ripple tank's).
    expect(count('F4', 'oscilloscope')).toBe(1);
    expect(count('F4', 'cursor-readout')).toBe(1);
    expect(count('F4', 'field-probe')).toBe(1);
    expect(count('H1', 'gm-tube')).toBe(1);
    expect(count('H1', 'scaler-counter')).toBe(1);
    expect(count('H2', 'pa-generator')).toBe(1);
    expect(count('H2', 'source-tongs')).toBe(1);
    expect(count('F1', 'driven-spring')).toBe(1);
    expect(count('F1', 'damping-card-medium')).toBe(1);
    // Phase N4-B, magnetism: the AC generator's magnet pairs and coil on D4 (N0 §2), its motor on H3
    // (D4 full); induction's kit with both stations' voltage sensors and data loggers on H3, the
    // current balance's kit on H4 (D, the plan's cabinet, has no room: H's first shelves are left for
    // the radioactivity kit).
    for (const pair of ['005', '02', '05']) expect(count('D4', `magnet-pair-${pair}`)).toBe(1);
    expect(count('D4', 'generator-coil')).toBe(1);
    expect(count('H3', 'generator-motor')).toBe(1);
    for (const n of [200, 400, 800]) expect(count('H3', `coil-${n}-turns`)).toBe(1);
    expect(count('H3', 'magnet-carriage')).toBe(1);
    // The capacitor's (N4-A), induction's and the generator's voltage sensors and loggers: one slot each.
    expect(count('H3', 'voltage-sensor')).toBe(3);
    expect(count('H3', 'data-logger')).toBe(3);
    expect(count('H4', 'top-pan-balance')).toBe(1);
    expect(count('H4', 'top-pan-balance-fine')).toBe(1);
    for (const cm of [2, 4, 8]) expect(count('H4', `wire-loop-${cm}`)).toBe(1);
    expect(count('H4', 'current-supply')).toBe(1);
    // Several stations' pieces share a slot only as interchangeable pieces: one item, and the same
    // kind of workspace piece at every station it was placed for (StationSystem binds a piece to
    // the station it is fitted on).
    const apparatus = new Map<string, unknown>();
    for (const room of hallScene) {
      for (const p of room.placements) apparatus.set(`${room.id}/${p.id}`, p.params.experimentId);
    }
    const kindOf = (piece: (typeof index.slots)[number]['pieces'][number]) => {
      const { station, piece: role } = piece.placement.params;
      const experiment = experiments.get(
        String(apparatus.get(`${piece.roomId}/${String(station)}`)),
      );
      return experiment?.workspace?.pieces.find((w) => w.id === role)?.kind;
    };
    let shared = 0;
    for (const slot of index.slots) {
      const stations = new Set(
        slot.pieces.map((p) => `${p.roomId}/${String(p.placement.params.station)}`),
      );
      if (stations.size < 2) continue;
      shared++;
      const kinds = new Set(slot.pieces.map(kindOf));
      expect(kinds.size, slot.key).toBe(1);
      expect([...kinds][0], slot.key).toBeDefined();
    }
    expect(shared).toBeGreaterThanOrEqual(5); // timers, gates, motion and rotary sensors, loggers
    for (const slot of index.slots) {
      expect(slot.item.physical.body).toBe('dynamic');
      for (const piece of slot.pieces) expect(index.slotOf.get(piece.entityId)).toBe(slot);
    }
  });

  it('stands each piece inside its cabinet, square to it', () => {
    for (const slot of index.slots) {
      const { position, yaw } = slot.shelf;
      const [w, h, d] = cabinet.visual.size;
      for (const p of slot.positions) {
        const [dx, dz] = [p[0] - position[0], p[2] - position[2]];
        const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        expect(Math.abs(lx)).toBeLessThan(w / 2);
        expect(Math.abs(lz)).toBeLessThan(d / 2);
        expect(Math.abs(p[1] - position[1])).toBeLessThan(h / 2);
      }
    }
  });

  it('aims at each slot by its own box: no two of a shelf overlap', () => {
    const along = (slot: (typeof index.slots)[number], x: number, z: number) => {
      const { position, yaw } = slot.shelf;
      return (x - position[0]) * Math.cos(yaw) - (z - position[2]) * Math.sin(yaw);
    };
    for (const shelf of index.shelves.values()) {
      const spans = index.slots
        .filter((s) => s.shelf === shelf)
        .map((s) => {
          const c = along(s, s.center[0], s.center[2]);
          return { key: s.key, from: c - s.halfExtents[0], to: c + s.halfExtents[0] };
        })
        .sort((a, b) => a.from - b.from);
      for (let i = 1; i < spans.length; i++) {
        expect(spans[i]!.from, spans[i]!.key).toBeGreaterThanOrEqual(spans[i - 1]!.to - 1e-9);
      }
    }
  });

  // A piece bound to a station of another room (the pendulum's, in the tall-rig corner) keeps a
  // placement in its own room, by its station: content keeps a placement inside its room.
  it('seeds its placements where the stock draws them (the circuit puts a part back there)', () => {
    for (const slot of index.slots) {
      slot.pieces.forEach((piece, i) => {
        if (piece.roomId !== slot.shelf.roomId) return;
        const at = slot.positions[i]!;
        const [x, y, z] = piece.placement.position;
        expect(x).toBeCloseTo(at[0], 3);
        // Its base on the shelf: the box it takes there (Phase N7: a mat rolled, a board on edge).
        expect(y + stockSize(piece.item)[1] / 2).toBeCloseTo(at[1], 3);
        expect(z).toBeCloseTo(at[2], 3);
      });
    }
  });

  // Swept from its place on the shelf to the hold point, a piece met its own shelf (StockSystem).
  it('takes a piece out straight before its cabinet, at the height it stood, clear of the front', () => {
    for (const slot of index.slots) {
      const { position, yaw, front } = slot.shelf;
      const local = ([x, , z]: readonly number[]) => {
        const [dx, dz] = [x! - position[0], z! - position[2]];
        return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
      };
      const store = items.get(
        { cabinet: 'phys-glass-cabinet', rack: 'long-rack', deep: 'deep-shelf' }[slot.shelf.kind],
      )!;
      expect(front).toBeCloseTo(store.visual.size[2] / 2, 9);
      for (const at of slot.positions) {
        const out = takenOut(slot, at);
        const [ax] = local(at);
        const [ox, oz] = local(out);
        expect(ox).toBeCloseTo(ax!, 9); // straight out (cabinets D, E, H face −z)
        expect(oz! - backExtent(slot.item)).toBeCloseTo(front + 0.02, 9);
        expect(out[1]).toBe(at[1]);
      }
    }
  });

  it('draws the last places of a slot for what is in stock (the front empties first)', () => {
    const slot = index.slots[0]!;
    expect(storedPlaces(slot, slot.positions.length)).toEqual(slot.positions);
    expect(storedPlaces(slot, 1)).toEqual([slot.positions.at(-1)]);
    expect(storedPlaces(slot, 0)).toEqual([]);
  });

  it('finds each stored piece’s world place on its shelf, shifting from the front as pieces leave', () => {
    const slot = index.slots.find((s) => s.pieces.length >= 3)!;
    const out = new Set<string>();
    const isStored = (id: string) => !out.has(id);
    const [p0, p1, p2] = slot.pieces;
    expect(storedPosition(slot, p0!.entityId, isStored)).toBe(slot.positions[0]);
    expect(storedPosition(slot, p1!.entityId, isStored)).toBe(slot.positions[1]);
    out.add(p0!.entityId);
    expect(storedPosition(slot, p0!.entityId, isStored)).toBeNull();
    expect(storedPosition(slot, p1!.entityId, isStored)).toBe(slot.positions[1]);
    expect(storedPosition(slot, p2!.entityId, isStored)).toBe(slot.positions[2]);
    // Taking a later piece shifts the remaining front piece back by one place to match StockView.
    out.clear();
    out.add(p1!.entityId);
    expect(storedPosition(slot, p0!.entityId, isStored)).toBe(slot.positions[1]);
    expect(storedPosition(slot, p1!.entityId, isStored)).toBeNull();
  });
});

describe('the Physics wing’s stock (Phase N11)', () => {
  const index = buildStock(sceneRooms('physics-lab'), itemOf);
  const STATIONS = [
    ...['PM', 'MS', 'FF', 'NL', 'OL', 'CE', 'EP', 'CP', 'EF'],
    ...['AT', 'HK', 'IP', 'CM', 'FC', 'MF'], // Dynamics (N11 phase 2a)
    ...['ME', 'CO'], // Energy & Momentum (N11 phase 2b)
    ...['RF', 'MR', 'CL', 'DS'], // Optics (N11 phase 2b)
    ...['BY', 'LP', 'SH', 'LH', 'BL', 'CH'], // Fluids, Heat & Gases (N11 phase 2b)
    ...['PD', 'RS', 'SF', 'SW', 'SS', 'RT'], // Waves and its ripple darkroom (N11 phase 3)
    ...['MG', 'EI', 'AG', 'RD'], // Magnetism & Nuclear (N11 phase 2b)
  ];

  it('is each station’s own parts shelf (three shelves, top first), the spares unit and eight docks', () => {
    const letters = [...new Set([...index.shelves.values()].map((s) => s.cabinet))].sort();
    expect(letters).toEqual(
      [...STATIONS, 'CB', 'TK', 'TE', 'TD', 'TA', 'TO', 'TM', 'TW', 'TG'].sort(),
    );
    expect(index.shelves.size).toBe(37 * 3 + 3 + 8);
    for (const code of STATIONS) {
      const tops = [1, 2, 3].map((n) => index.shelves.get(`${code}${n}`)!);
      expect(
        tops.every((s) => s.kind === 'deep'),
        code,
      ).toBe(true); // open: no doors
      expect(tops[0]!.frame.top).toBeGreaterThan(tops[1]!.frame.top);
      expect(tops[1]!.frame.top).toBeGreaterThan(tops[2]!.frame.top);
      // Its top shelf under the eye: what stands there is seen and reached.
      expect(tops[0]!.position[1] + tops[0]!.frame.top).toBeLessThan(1.63 - 0.5);
    }
    expect(index.shelves.get('EF1')?.roomId).toBe('phys-field-booth');
    expect(index.shelves.get('TK1')?.roomId).toBe('phys-kinematics');
    expect(index.shelves.get('TE1')?.roomId).toBe('phys-electricity');
    expect(index.shelves.get('TD1')?.roomId).toBe('phys-dynamics');
    expect(index.shelves.get('AT1')?.roomId).toBe('phys-dynamics');
    expect(index.shelves.get('TA1')?.roomId).toBe('phys-energy');
    expect(index.shelves.get('ME1')?.roomId).toBe('phys-energy');
    expect(index.shelves.get('CO3')?.roomId).toBe('phys-energy');
    expect(index.shelves.get('TO1')?.roomId).toBe('phys-optics');
    expect(index.shelves.get('RF1')?.roomId).toBe('phys-optics');
    expect(index.shelves.get('TM1')?.roomId).toBe('phys-matter');
    expect(index.shelves.get('BY1')?.roomId).toBe('phys-matter');
    expect(index.shelves.get('TW1')?.roomId).toBe('phys-waves');
    expect(index.shelves.get('RT1')?.roomId).toBe('phys-ripple-booth');
    expect(index.shelves.get('TG1')?.roomId).toBe('phys-magnetism');
    expect(index.shelves.get('MG1')?.roomId).toBe('phys-magnetism');
  });

  it('resolves every shelf named, and every piece fits its shelf', () => {
    expect(index.problems).toEqual([]);
    expect(index.slots.every((s) => s.fits)).toBe(true);
  });

  it('holds each station’s pieces on its own shelf, the tablets on the docks, the spares on CB', () => {
    const shelf = (room: string, id: string) => index.slotOf.get(`${room}/${id}`)?.shelf.id;
    expect(shelf('phys-kinematics', 'tower-magnet')).toBe('FF3');
    expect(shelf('phys-kinematics', 'newton-blower')).toBe('NL2');
    expect(shelf('phys-kinematics', 'stock-c4-projectile-ball-1')).toBe('PM2');
    expect(shelf('phys-electricity', 'ohm-baseboard')).toBe('OL2');
    expect(shelf('phys-electricity', 'rc-capacitor-470')).toBe('CP3');
    expect(shelf('phys-field-booth', 'field-probe')).toBe('EF1');
    expect(shelf('phys-kinematics', 'tablet-1')).toBe('TK1');
    expect(shelf('phys-electricity', 'tablet-6')).toBe('TE1');
    expect(shelf('phys-electricity', 'stock-d2-part-resistor-100-1')).toBe('CB2');
    expect(shelf('phys-dynamics', 'atwood-masses-150')).toBe('AT3');
    expect(shelf('phys-dynamics', 'spring-k20')).toBe('HK2');
    expect(shelf('phys-dynamics', 'incline-strip-wood')).toBe('IP2');
    expect(shelf('phys-dynamics', 'whirl-stopwatch')).toBe('CM1');
    expect(shelf('phys-dynamics', 'forces-balance-3-fine')).toBe('FC2');
    expect(shelf('phys-dynamics', 'lever-mass-right-2')).toBe('MF3');
    expect(shelf('phys-dynamics', 'tablet-2')).toBe('TD1');
    expect(shelf('phys-energy', 'energy-gate-b')).toBe('ME1');
    expect(shelf('phys-energy', 'energy-sail-15')).toBe('ME2');
    expect(shelf('phys-energy', 'energy-bar-2')).toBe('ME3');
    expect(shelf('phys-energy', 'collision-timer')).toBe('CO1');
    expect(shelf('phys-energy', 'collision-glider-a')).toBe('CO2');
    expect(shelf('phys-energy', 'collision-bumper-velcro')).toBe('CO3');
    expect(shelf('phys-energy', 'tablet-3')).toBe('TA1');
    expect(shelf('phys-optics', 'refraction-block-crown')).toBe('RF2');
    expect(shelf('phys-optics', 'mirror-ray-box')).toBe('MR2');
    expect(shelf('phys-optics', 'lens-lens-f15')).toBe('CL2');
    expect(shelf('phys-optics', 'young-ruler')).toBe('DS3');
    expect(shelf('phys-optics', 'tablet-1')).toBe('TO1');
    expect(shelf('phys-matter', 'buoyancy-cube-cu-40')).toBe('BY2');
    expect(shelf('phys-matter', 'pressure-manometer')).toBe('LP1');
    expect(shelf('phys-matter', 'calorimeter-water-300')).toBe('SH3');
    expect(shelf('phys-matter', 'ice-balance-heated')).toBe('LH3');
    expect(shelf('phys-matter', 'boyle-syringe-1ml')).toBe('BL3');
    expect(shelf('phys-matter', 'charles-tube-12')).toBe('CH3');
    expect(shelf('phys-matter', 'tablet-1')).toBe('TM1');
    expect(shelf('phys-waves', 'pendulum-bob')).toBe('PD3');
    expect(shelf('phys-waves', 'resonance-card-small')).toBe('RS3');
    expect(shelf('phys-waves', 'sound-scope')).toBe('SF3');
    expect(shelf('phys-waves', 'string-mass-2')).toBe('SW3');
    expect(shelf('phys-waves', 'tube-glass')).toBe('SS3');
    expect(shelf('phys-ripple-booth', 'ripple-strobe')).toBe('RT1');
    expect(shelf('phys-waves', 'tablet-3')).toBe('TW1');
    expect(shelf('phys-magnetism', 'balance-loop-8')).toBe('MG2');
    expect(shelf('phys-magnetism', 'induction-coil-800')).toBe('EI2');
    expect(shelf('phys-magnetism', 'generator-motor')).toBe('AG3');
    expect(shelf('phys-magnetism', 'decay-source')).toBe('RD3');
    expect(shelf('phys-magnetism', 'tablet-3')).toBe('TG1');
    // The apparatus stand at work on their benches: in no store.
    for (const [room, id] of [
      ['phys-kinematics', 'newton'],
      ['phys-kinematics', 'speed'],
      ['phys-kinematics', 'launcher'],
      ['phys-electricity', 'circuit'],
      ['phys-field-booth', 'field'],
      ['phys-dynamics', 'whirl'],
      ['phys-dynamics', 'incline'],
      ['phys-dynamics', 'spring'],
      ['phys-energy', 'energy'],
      ['phys-energy', 'collision'],
      ['phys-optics', 'refraction'],
      ['phys-optics', 'mirror'],
      ['phys-optics', 'lens'],
      ['phys-optics', 'young'],
      ['phys-matter', 'buoyancy'],
      ['phys-matter', 'pressure'],
      ['phys-matter', 'calorimeter'],
      ['phys-matter', 'ice'],
      ['phys-matter', 'boyle'],
      ['phys-matter', 'charles'],
      ['phys-waves', 'resonance'],
      ['phys-waves', 'pendulum'],
      ['phys-ripple-booth', 'ripple'],
      ['phys-magnetism', 'balance'],
      ['phys-magnetism', 'induction'],
      ['phys-magnetism', 'generator'],
      ['phys-magnetism', 'decay'],
    ] as const) {
      expect(shelf(room, id), id).toBeUndefined();
    }
    // A station's slot holds only that station's pieces: one station per shelf.
    for (const slot of index.slots) {
      const stations = new Set(slot.pieces.map((p) => p.placement.params.station ?? null));
      expect(stations.size, slot.key).toBe(1);
    }
  });
});

describe('a shelf named by no cabinet', () => {
  it('is a problem, and its piece is not stock', () => {
    const room = RoomDefinitionSchema.parse({
      id: 'r',
      displayName: 'R',
      bounds: { min: [0, 0, 0], max: [5, 3, 5] },
      placements: [
        { id: 'p', item: 'projectile-ball', position: [1, 0, 1], params: { shelf: 'Z1' } },
      ],
    });
    const index = buildStock([room], itemOf);
    expect(index.slotOf.size).toBe(0);
    expect(index.problems).toEqual(['r/p: shelf "Z1" is not in this scene']);
  });
});
