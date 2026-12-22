import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, placePlayer } from '../../game/testing';
import { emptyFootprint, footprintDistanceSq, footprintInto } from './footprint';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The station a player works (StationSystem.activeStation): the one with a part nearest them —
// its apparatus, a control, a display — not only its apparatus. In the Physics hall's tall-rig
// corner (Phase N1) the pendulum's monitor stood nearer the resonance rig than the pendulum; since
// Phase N2 it is assembled by hand from pieces kept in the hall's cabinets. A by-hand station's
// parts are also its instructions board, its fitted pieces where they are and the bench it is
// worked across.

const H = 1 / 60;

async function hall() {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game); // the N7a bases where they stood before
  await game.scenes.load('physics-lab');
  game.update(H);
  return game;
}

const at = (game: Awaited<ReturnType<typeof hall>>, position: Vec3) => {
  placePlayer(game, position);
  return game.stations.activeStation()?.id;
};

/** Where the photogate rail's desk stood, north of its bench (Phase N3: worked by hand). */
const AT_SPEED: Vec3 = [5, 0, -4.95];

describe('the station a player works', () => {
  it('is the pendulum at its frame, never by the cabinets its pieces are kept in', async () => {
    const game = await hall();
    if (!game.world.entity('pendulum-bay/pendulum')) throw new Error('the pendulum is missing');
    // Its pieces are on their shelves (no entities): no part of the station across the hall.
    expect(game.world.entity('pendulum-bay/pendulum-boss-clamp')).toBeUndefined();
    expect(at(game, [28.4, 0, -4.6])).toBe('pendulum-bay/pendulum'); // before the frame
    expect(at(game, [2.2, 0, -10.2])).not.toBe('pendulum-bay/pendulum'); // before cabinet B
    game.dispose();
  }, 30_000); // a game booted with the lab pack

  it('is the inclined plane and the photogate rail where their desks stood (across their benches)', async () => {
    const game = await hall();
    // Phase N3: both by hand, their desks gone. The incline across its bench (x 23.6–24.4), its
    // desk at x 24.75 gone; the rail across its bench, its desk at (5, −4.35) gone.
    expect(game.world.entity('pendulum-bay/incline-desk')).toBeUndefined();
    expect(at(game, [25.35, 0, -6])).toBe('pendulum-bay/incline');
    expect(game.world.entity('physics-lab/speed-desk')).toBeUndefined();
    expect(at(game, AT_SPEED)).toBe('physics-lab/speed');
    game.dispose();
  }, 30_000); // a game booted with the lab pack

  // A by-hand station is worked across its bench, as a desk station is from its desk's front.
  // Where the air track's and Ohm's law's desks stood, the neighbours' dials (the lever's 1.32 m
  // off, the power station's 1.21 m) were nearer than the track (1.5 m) or the mat (1.45 m), even
  // with every piece fitted; their benches' front edges are 1.1 m and 1.05 m away.
  it('is the air track and Ohm’s law where their desks stood, the neighbours at their own desks', async () => {
    const game = await hall();
    expect(at(game, [19, 0, -5.1])).toBe('physics-lab/newton');
    expect(at(game, [19, 0, -4.5])).toBe('physics-lab/newton');
    expect(at(game, [17, 0, -5.1])).toBe('physics-lab/lever');
    expect(at(game, [5.1, 0, 5.05])).toBe('physics-lab/circuit');
    expect(at(game, [5.1, 0, 4.5])).toBe('physics-lab/circuit');
    // Electrical power is by hand too since Phase N4: worked across its own bench, as Ohm's law.
    expect(at(game, [7, 0, 5.1])).toBe('physics-lab/power');
    // Beside their desks, where their boards are read (the ring's, 0.6 m off), still theirs.
    expect(at(game, [17.6, 0, -5.1])).toBe('physics-lab/lever');
    expect(at(game, [7.6, 0, 5.1])).toBe('physics-lab/power');
    game.dispose();
  }, 30_000); // a game booted with the lab pack

  // Its instructions board (the item its procedure says to inspect) is part of a by-hand station:
  // before the pendulum's board it is the pendulum. The spring stand is by hand too (Phase N3): its
  // desk is gone, so where it stood the pendulum's board (1.7 m) is nearer than the bare stand
  // (1.8 m) until pieces are fitted (HookeStation.test); before the stand it is the spring stand.
  it('is the pendulum before its instructions board, the spring stand before the stand', async () => {
    const game = await hall();
    expect(at(game, [27, 0, -9.1])).toBe('pendulum-bay/pendulum'); // before its board
    expect(at(game, [28.65, 0, -9.6])).toBe('pendulum-bay/pendulum'); // where the spring's desk was
    expect(at(game, [27.75, 0, -9.6])).toBe('pendulum-bay/pendulum'); // the old board stand
    expect(at(game, [28.1, 0, -10.4])).toBe('pendulum-bay/spring'); // before the stand
    // The tower by hand (Phase N3, its desk gone): before it, where its pieces are fitted. Where its
    // desk stood (25.35, −9.6) the pendulum's board is nearer than the bare tower (1.67 m, 1.79 m).
    expect(at(game, [24.8, 0, -9.9])).toBe('pendulum-bay/tower');
    game.dispose();
  }, 30_000); // a game booted with the lab pack

  // Fitted pieces count where they are; a piece carried from its shelf, or taken off, does not.
  // Between the frame (x 29.6) and the inclined plane's bench (its edge at x 24.4, worked by hand
  // since Phase N3), (26.9, −5.3) is 2.7 m from the frame and 2.5 m from the bench: the inclined
  // plane, until the timer is fitted on the frame's base (x 29.15, 2.25 m off).
  it('counts a by-hand station’s fitted pieces where they are, never one carried', async () => {
    const game = await hall();
    const BETWEEN: Vec3 = [26.9, 0, -5.3];
    const AT_FRAME: Vec3 = [28.4, 0, -4.6];
    const gate = 'pendulum-bay/pendulum-light-gate';
    const timer = 'pendulum-bay/pendulum-timer';
    expect(at(game, BETWEEN)).toBe('pendulum-bay/incline');
    for (const piece of [gate, timer]) {
      takeFromShelf(game, piece);
      walk(game, [[21.6, 0, -10.2], [21.6, 0, -4], [25.9, 0, -2.9], AT_FRAME]);
      expect(game.interaction.heldId).toBe(piece);
      if (piece === timer) {
        // In the hand by the frame: no part of the station.
        expect(game.stations.activeStationId()).toBe('pendulum-bay/pendulum');
        const [hx, , hz] = game.world.entity(timer)!.pose.position;
        expect(Math.hypot(hx - BETWEEN[0], hz - BETWEEN[2])).toBeLessThan(2.5);
        expect(at(game, BETWEEN)).toBe('pendulum-bay/incline');
        placePlayer(game, AT_FRAME);
        for (let i = 0; i < 6; i++) game.update(H);
        expect(game.interaction.heldId).toBe(timer);
      }
      // Phase N8b: fitted in detail — aimed at its socket, the gate squared across the swing.
      const socket = piece === gate ? 'gate' : 'timer';
      aimAtMount(game, 'pendulum-bay/pendulum', socket);
      if (piece === gate) turnHeldTo(game, 'pendulum-bay/pendulum', 0);
      aimAtMount(game, 'pendulum-bay/pendulum', socket);
      expect(actToEnd(game, 'pendulum-bay/pendulum', 'attach'), piece).toBe(true);
      for (let i = 0; i < 6; i++) game.update(H);
    }
    expect(game.entityStates.get(timer, 'mount')).toBe('pendulum-bay/pendulum/timer');
    const [tx, , tz] = game.world.entity(timer)!.pose.position;
    expect(tx).toBeCloseTo(29.15, 2);
    expect(tz).toBeCloseTo(-5.3, 2);
    expect(at(game, BETWEEN)).toBe('pendulum-bay/pendulum');
    // Taken off again into the hands: it no longer counts.
    placePlayer(game, AT_FRAME);
    expect(game.interaction.perform(timer, 'detach')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    expect(game.entityStates.get(timer, 'mount')).toBe('');
    expect(at(game, BETWEEN)).toBe('pendulum-bay/incline');
    game.dispose();
  }, 90_000); // a game booted with the lab pack, two walks from the cabinets

  // The HUD polls the id every frame (no event fires walking between stations of one room): it
  // must name the same station as activeStation, and change as the player walks across the hall.
  it('is named by activeStationId, which follows the player within one room', async () => {
    const game = await hall();
    const launcher = game.world.entity('physics-lab/launcher');
    if (!launcher) throw new Error('the hall’s stations are missing');
    placePlayer(game, AT_SPEED);
    expect(game.stations.activeStationId()).toBe('physics-lab/speed');
    const [lx, , lz] = launcher.pose.position;
    placePlayer(game, [lx, 0, lz + 0.5]);
    expect(game.world.roomAt(lx, lz + 0.5)?.id).toBe('physics-lab'); // the same room
    expect(game.stations.activeStationId()).toBe('physics-lab/launcher');
    expect(game.stations.activeStationId()).toBe(game.stations.activeStation()?.id);
    game.dispose();
  }, 30_000); // a game booted with the lab pack
});

describe('a footprint (the bench a by-hand station is worked across)', () => {
  it('measures from its edge, in its own axes, turned', () => {
    const f = emptyFootprint();
    // The air track's bench: 2 × 0.8 m at (19, −3.6), turned π (a box looks the same).
    footprintInto([19, 0.45, -3.6], [2, 0.9, 0.8], [0, 1, 0, 0], f);
    expect(footprintDistanceSq(f, 19, -3.6)).toBe(0);
    expect(Math.sqrt(footprintDistanceSq(f, 19, -5.1))).toBeCloseTo(1.1, 9);
    expect(Math.sqrt(footprintDistanceSq(f, 21, -3.6))).toBeCloseTo(1, 9);
    expect(Math.sqrt(footprintDistanceSq(f, 21, -5))).toBeCloseTo(Math.hypot(1, 1), 9);
    // Turned a quarter (yaw π/2): its 2 m now along z.
    const s = Math.SQRT1_2;
    footprintInto([0, 0, 0], [2, 1, 0.8], [0, s, 0, s], f);
    expect(footprintDistanceSq(f, 0, 0.99)).toBe(0);
    expect(Math.sqrt(footprintDistanceSq(f, 1, 0))).toBeCloseTo(0.6, 9);
    expect(Math.sqrt(footprintDistanceSq(f, 0, 1.5))).toBeCloseTo(0.5, 9);
  });
});
