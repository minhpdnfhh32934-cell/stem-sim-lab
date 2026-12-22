import { beforeAll, describe, expect, it } from 'vitest';
import { bundledContent } from '../content';
import type { Game } from './Game';
import { BEFORE_STATION_SHELF, takeFromShelf } from './stockTesting';
import { bootTestGame } from './testing';

// Phase N11 (2026-12-14): teacher demonstrations in the rebuilt Physics wing build on the room's
// `demo-bench` (`params.demo`) using copies of the station's parts from its own shelf, never on a
// station bench a player is using; planned experiments remain refused for demos and lectures.

const H = 1 / 20;
const CAP_S = 600;

function placeTeacherInWing(game: Game, x: number, z: number): void {
  const teacher = game.npcs.view('teacher')!;
  teacher.sceneId = 'physics-lab';
  teacher.x = x;
  teacher.z = z;
}

describe('teacher demonstrations in the Physics wing (Phase N11)', () => {
  let game: Game;

  beforeAll(async () => {
    ({ game } = await bootTestGame());
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 40; i++) game.update(H);
  }, 60_000);

  it('builds measuring-speed on Kinematics’ demo-bench even while a player is using speed-bench, and leaves the player’s station untouched', () => {
    const stationId = 'phys-kinematics/speed';
    const demoBench = game.world.entity('phys-kinematics/demo-bench')!;
    const playerBlock = 'phys-kinematics/speed-block-5';

    // Player fits a piece on their own station bench.
    takeFromShelf(game, playerBlock, BEFORE_STATION_SHELF);
    game.interaction.drop();
    const socket = game.stations.dropSockets(stationId).find((s) => s.piece === 'block')!;
    expect(game.stations.fitDemo(playerBlock, socket.holder.id, socket.mount.id)).toBeNull();
    expect(game.stations.inUse(stationId)).toBe(true);

    // Start the teacher's demo: must succeed without touching the player's station bench.
    placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
    expect(game.demo.start('measuring-speed')).toBeNull();

    const demoStation = 'phys-kinematics/demo.speed';
    const demoBase = game.world.entity(demoStation)!;
    expect(demoBase).toBeDefined();
    // Demo base stands on demo-bench, NOT on speed-bench.
    expect(
      Math.hypot(
        demoBase.pose.position[0] - demoBench.pose.position[0],
        demoBase.pose.position[2] - demoBench.pose.position[2],
      ),
    ).toBeLessThan(0.25);
    // Player's own station and fitted piece remain in the world untouched.
    expect(game.world.entity(stationId)).toBeDefined();
    expect(game.world.entity(playerBlock)).toBeDefined();

    let completed = false;
    for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
      game.update(H);
      if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
    }
    expect(game.demo.active).toBe(false);
    expect(completed).toBe(true);
    // Cleaned up: no demo entities left, player's piece still fitted on speed-bench.
    expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
    expect(game.stations.inUse(stationId)).toBe(true);

    // Clean up player's station for subsequent tests.
    expect(game.stations.resetStation(stationId)).toBe(true);
  }, 120_000);

  it('builds ohms-law on Electricity’s demo-bench using copies from shelf OL and completes cleanly', () => {
    const demoBench = game.world.entity('phys-electricity/demo-bench')!;
    const playerStation = game.world.entity('phys-electricity/circuit')!;
    placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] + 1.2);

    expect(game.demo.start('ohms-law')).toBeNull();
    const demoStation = 'phys-electricity/demo.circuit';
    const demoBase = game.world.entity(demoStation)!;
    expect(demoBase).toBeDefined();
    expect(
      Math.hypot(
        demoBase.pose.position[0] - demoBench.pose.position[0],
        demoBase.pose.position[2] - demoBench.pose.position[2],
      ),
    ).toBeLessThan(0.25);
    // Original player station on ohm-bench stays in place.
    expect(game.world.entity(playerStation.id)).toBe(playerStation);

    let completed = false;
    for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
      game.update(H);
      if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
    }
    expect(game.demo.active).toBe(false);
    expect(completed).toBe(true);
    expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
  }, 120_000);

  // N11 phase 2a (2026-12-14): Dynamics' demonstrations on its own demo-bench, from copies of
  // each station's parts (its shelf), each run to its end and cleaned up.
  it.each([
    ['atwood-machine', 'atwood'],
    ['hookes-law', 'spring'],
    ['inclined-plane', 'incline'],
    ['circular-motion', 'whirl'],
    ['force-composition', 'forces'],
    ['moment-of-force', 'lever'],
  ])(
    'builds %s on Dynamics’ demo-bench and completes cleanly',
    (experiment, key) => {
      const demoBench = game.world.entity('phys-dynamics/demo-bench')!;
      placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `phys-dynamics/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`phys-dynamics/${key}`)).toBeDefined();
    },
    120_000,
  );

  // N11 phase 2b (2026-12-15): Energy & Momentum's demonstrations on its own demo-bench, from
  // copies of each station's parts (its shelf), each run to its end and cleaned up.
  it.each([
    ['mechanical-energy', 'energy'],
    ['collisions', 'collision'],
  ])(
    'builds %s on Energy & Momentum’s demo-bench and completes cleanly',
    (experiment, key) => {
      const demoBench = game.world.entity('phys-energy/demo-bench')!;
      placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `phys-energy/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`phys-energy/${key}`)).toBeDefined();
    },
    120_000,
  );

  // N11 phase 2b (2026-12-15): Optics' demonstrations on its own demo-bench, from copies of
  // each station's parts (its shelf), each run to its end and cleaned up.
  it.each([
    ['refraction', 'refraction'],
    ['reflection', 'mirror'],
    ['converging-lens', 'lens'],
    ['double-slit', 'young'],
  ])(
    'builds %s on Optics’ demo-bench and completes cleanly',
    (experiment, key) => {
      const demoBench = game.world.entity('phys-optics/demo-bench')!;
      placeTeacherInWing(game, demoBench.pose.position[0] + 1.2, demoBench.pose.position[2]);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `phys-optics/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`phys-optics/${key}`)).toBeDefined();
    },
    120_000,
  );

  // N11 phase 2b (2026-12-15): Matter's demonstrations on its own demo-bench, from copies of
  // each station's parts (its shelf), each run to its end and cleaned up.
  it.each([
    ['buoyancy', 'buoyancy'],
    ['liquid-pressure', 'pressure'],
    ['specific-heat', 'calorimeter'],
    ['latent-heat', 'ice'],
    ['boyle', 'boyle'],
    ['charles', 'charles'],
  ])(
    'builds %s on Matter’s demo-bench and completes cleanly',
    (experiment, key) => {
      const demoBench = game.world.entity('phys-matter/demo-bench')!;
      placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `phys-matter/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`phys-matter/${key}`)).toBeDefined();
    },
    120_000,
  );

  // N11 phase 3 (2026-12-15): Waves' demonstrations on its own demo-bench, from copies of each
  // station's parts, each run to its end and cleaned up; the ripple tank's in its place in the
  // darkroom (no demo-bench there, as in the field booth).
  it.each([
    ['pendulum', 'pendulum'],
    ['resonance', 'resonance'],
    ['sound-frequency', 'sound'],
    ['standing-wave', 'string'],
    ['speed-of-sound', 'tube'],
    ['ripple-tank', 'ripple'],
  ])(
    'builds %s in Waves (its demo-bench) and completes cleanly',
    (experiment, key) => {
      const room = key === 'ripple' ? 'phys-ripple-booth' : 'phys-waves';
      const at = game.world.entity(key === 'ripple' ? `${room}/ripple` : `${room}/demo-bench`)!;
      placeTeacherInWing(game, at.pose.position[0], at.pose.position[2] - 1.2);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `${room}/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`${room}/${key}`)).toBeDefined();
    },
    120_000,
  );

  // N11 phase 2b (2026-12-15): Magnetism & Nuclear's demonstrations on its own demo-bench (its front
  // faces +z, into the room), from copies of each station's parts, each run to its end and cleaned up.
  it.each([
    ['magnetic-force', 'balance'],
    ['induction', 'induction'],
    ['ac-generator', 'generator'],
    ['radioactive-decay', 'decay'],
  ])(
    'builds %s on Magnetism’s demo-bench and completes cleanly',
    (experiment, key) => {
      const demoBench = game.world.entity('phys-magnetism/demo-bench')!;
      placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] + 1.2);
      expect(game.demo.start(experiment)).toBeNull();
      const demoStation = `phys-magnetism/demo.${key}`;
      expect(game.world.entity(demoStation)).toBeDefined();
      let completed = false;
      for (let f = 0; f < CAP_S / H && game.demo.active; f++) {
        game.update(H);
        if (game.stations.view(demoStation)?.session.state === 'completed') completed = true;
      }
      expect(game.demo.active).toBe(false);
      expect(completed).toBe(true);
      expect([...game.world.allEntities()].filter((e) => e.id.includes('/demo.'))).toEqual([]);
      expect(game.world.entity(`phys-magnetism/${key}`)).toBeDefined();
    },
    120_000,
  );

  it('refuses with demo.noBench when demo-bench is occupied, never falling back to a station bench', () => {
    const demoBench = game.world.entity('phys-kinematics/demo-bench')!;
    const newton = game.world.entity('phys-kinematics/newton')!;
    const savedPos: [number, number, number] = [...newton.pose.position];

    // Place a player's apparatus on demo-bench.
    game.physics.drive(newton.id);
    newton.pose.position[0] = demoBench.pose.position[0];
    newton.pose.position[1] = demoBench.pose.position[1] + 0.5 + newton.item.visual.size[1] / 2;
    newton.pose.position[2] = demoBench.pose.position[2];
    game.physics.stopDriving(newton.id);

    placeTeacherInWing(game, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
    const refusal = game.demo.start('measuring-speed');
    expect(typeof refusal).toBe('string');
    expect(refusal).toContain('no free bench');
    expect(game.demo.active).toBe(false);

    // Restore newton to its home bench.
    game.physics.drive(newton.id);
    newton.pose.position[0] = savedPos[0];
    newton.pose.position[1] = savedPos[1];
    newton.pose.position[2] = savedPos[2];
    game.physics.stopDriving(newton.id);
  });

  it('refuses demos and lectures for planned experiments (a topic planned in a fixture)', async () => {
    // Every physics topic is open since N11 phase 4 (2026-12-15): the planned-topic rule is kept
    // for later topics, so it is held here on a copy of the content with nuclear physics planned.
    const content = structuredClone(bundledContent);
    for (const topic of content.topics as { id: string; status?: string }[]) {
      if (topic.id === 'nuclear-physics') topic.status = 'planned';
    }
    const { game: planned } = await bootTestGame({ content });
    await planned.newGame('researcher-male');
    await planned.scenes.load('physics-lab');
    const demoBench = planned.world.entity('phys-kinematics/demo-bench')!;
    placeTeacherInWing(planned, demoBench.pose.position[0], demoBench.pose.position[2] - 1.2);
    expect(planned.demo.start('radioactive-decay')).not.toBeNull();
    expect(planned.demo.active).toBe(false);
    // Its station refuses a lecture too; an unknown station as well.
    expect(planned.npcs.lectureAt('teacher', 'phys-magnetism/decay')).toBe(false);
    expect(planned.npcs.lectureAt('teacher', 'phys-kinematics/no-such-station')).toBe(false);
    // In the shipped content it is open: Magnetism & Nuclear's demonstrations above run it.
    planned.dispose();
  }, 120_000);
});
