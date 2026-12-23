import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { BEFORE_STATION_SHELF, takeFromShelf } from '../../game/stockTesting';
import { bootTestGame, placePlayer } from '../../game/testing';
import { AT_WORK_KEY } from './workPositions';

// Phase N11 (docs/phase-n11-physics-wing.md): the open stations of the Physics wing (nine, Dynamics'
// six in phase 2a, Energy & Momentum's two, Optics' four, Matter's six and Magnetism & Nuclear's
// four in phase 2b, Waves' six in phase 3) in the
// shipped game. Each is attached in its topic's room with its apparatus already at work on its own
// bench (or its floor rig on its bay), and every one of its parts is taken from its own shelf beside
// it, from a stand at arm's length before that shelf, and put back. The run of each station by hand
// is its own test file's (FreeFallStation.test, NewtonStation.test, …, all in the wing).

const H = 1 / 60;
const STATIONS: Record<string, string> = {
  'phys-kinematics/launcher': 'PM',
  'phys-kinematics/speed': 'MS',
  'phys-kinematics/tower': 'FF',
  'phys-kinematics/newton': 'NL',
  'phys-electricity/circuit': 'OL',
  'phys-electricity/emf': 'CE',
  'phys-electricity/power': 'EP',
  'phys-electricity/rc': 'CP',
  'phys-field-booth/field': 'EF',
  'phys-dynamics/atwood': 'AT',
  'phys-dynamics/spring': 'HK',
  'phys-dynamics/incline': 'IP',
  'phys-dynamics/whirl': 'CM',
  'phys-dynamics/forces': 'FC',
  'phys-dynamics/lever': 'MF',
  'phys-energy/energy': 'ME',
  'phys-energy/collision': 'CO',
  'phys-optics/refraction': 'RF',
  'phys-optics/mirror': 'MR',
  'phys-optics/lens': 'CL',
  'phys-optics/young': 'DS',
  'phys-matter/buoyancy': 'BY',
  'phys-matter/pressure': 'LP',
  'phys-matter/calorimeter': 'SH',
  'phys-matter/ice': 'LH',
  'phys-matter/boyle': 'BL',
  'phys-matter/charles': 'CH',
  'phys-waves/pendulum': 'PD',
  'phys-waves/resonance': 'RS',
  'phys-waves/sound': 'SF',
  'phys-waves/string': 'SW',
  'phys-waves/tube': 'SS',
  'phys-ripple-booth/ripple': 'RT',
  'phys-magnetism/balance': 'MG',
  'phys-magnetism/induction': 'EI',
  'phys-magnetism/generator': 'AG',
  'phys-magnetism/decay': 'RD',
};

describe('the Physics wing’s open stations (Phase N11)', () => {
  let game: Game;

  beforeAll(async () => {
    ({ game } = await bootTestGame());
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 60; i++) game.update(H);
  }, 60_000);

  it('spawns the gallery and its rooms: the scene’s entities (243 in the old hall)', () => {
    // The gallery, Kinematics, Electricity, the booth, Dynamics (+71), Energy & Momentum, Optics,
    // Fluids, Heat & Gases, Magnetism & Nuclear (phase 2b), Waves and its ripple darkroom (phase 3);
    // stocked pieces are no entities until taken (stock.ts), so the count is what stands in the
    // rooms; + the call-teacher buttons (2026-12-14); − the grey route stripe to planned rooms.
    expect(game.world.entityCount).toBe(587);
  });

  it.each(Object.entries(STATIONS))(
    '%s: attached, its apparatus at work where it stands, its parts on shelf %s',
    (stationId, code) => {
      const view = game.stations.view(stationId);
      expect(view, stationId).not.toBeNull();
      const base = game.world.entity(stationId)!;
      if (base.item.portable && base.pose.position[1] > 0.5) {
        // On its bench's top: at its work position.
        expect(game.entityStates.get(stationId, AT_WORK_KEY), stationId).toBe(true);
      }
      const [room, own] = stationId.split('/') as [string, string];
      const pieces = game.content.rooms
        .get(room)
        .placements.filter((p) => p.params.station === own)
        .map((p) => `${room}/${p.id}`);
      expect(pieces.length).toBeGreaterThan(0);
      for (const piece of pieces) {
        expect(game.stock.isStored(piece), piece).toBe(true);
        const slot = game.stock.slotOf(piece)!;
        expect(slot.shelf.cabinet, piece).toBe(code);
        expect(slot.shelf.kind).toBe('deep'); // open: no doors to open
        // Beside the station: within 3 m of its apparatus.
        const [sx, , sz] = slot.shelf.position;
        expect(Math.hypot(sx - base.pose.position[0], sz - base.pose.position[2])).toBeLessThan(3);
      }
    },
  );

  it('hands each part out of its shelf from before it, and takes it back', () => {
    for (const [stationId] of Object.entries(STATIONS)) {
      const [room, own] = stationId.split('/') as [string, string];
      for (const p of game.content.rooms.get(room).placements) {
        if (p.params.station !== own) continue;
        const piece = `${room}/${p.id}`;
        takeFromShelf(game, piece, BEFORE_STATION_SHELF);
        expect(game.interaction.heldId, piece).toBe(piece);
        expect(game.stock.isStored(piece), piece).toBe(false);
        const shelf = game.stock.slotOf(piece)!.shelf.id;
        expect(game.stock.putBack(shelf), piece).toBe(true);
        expect(game.interaction.heldId).toBeNull();
        expect(game.stock.isStored(piece), piece).toBe(true);
      }
    }
  });

  it.each([
    ['Kinematics', 'physics-lab/door-kinematics-leaf-a', [-0.5, 0, -1], [-0.5, 0, 2]],
    ['Electricity', 'physics-lab/door-electricity-leaf-a', [2, 0, 1], [2, 0, -2]],
    ['the field booth', 'phys-electricity/door-booth-leaf-a', [-2.75, 0, 13.4], [-2.75, 0, 10.4]],
    ['Dynamics', 'physics-lab/door-dynamics-leaf-a', [9, 0, -1], [9, 0, 2]],
    ['Energy & Momentum', 'physics-lab/door-energy-leaf-a', [21.5, 0, -1], [21.5, 0, 2]],
    ['Fluids, Heat & Gases', 'physics-lab/door-matter-leaf-a', [31.75, 0, -1], [31.75, 0, 2]],
    ['Optics', 'physics-lab/door-optics-leaf-a', [37, 0, 0], [34, 0, 0]],
    ['Waves', 'physics-lab/door-waves-leaf-a', [26.5, 0, 1], [26.5, 0, -2]],
    ['the ripple darkroom', 'phys-waves/door-ripple-leaf-a', [33.5, 0, 11.1], [33.5, 0, 8.1]],
    ['Magnetism & Nuclear', 'physics-lab/door-magnetism-leaf-a', [14.25, 0, 1], [14.25, 0, -2]],
  ] as const)('opens the door to %s as the player walks up to it', (_, leaf, near, far) => {
    placePlayer(game, [...far]);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.sliders.fraction(leaf), leaf).toBe(0); // shut, 3 m off
    placePlayer(game, [...near]);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.sliders.fraction(leaf), leaf).toBeGreaterThan(0.9); // open on the walk up
  });
});
