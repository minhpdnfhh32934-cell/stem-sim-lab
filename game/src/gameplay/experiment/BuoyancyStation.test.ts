import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Density and buoyancy by hand (Phase N3): the desk, its four dials, three buttons, display and
// monitor are gone; the force sensor goes on the stand's motorised carriage, a cube chosen from
// its shelf (its material and edge on its label) on the sensor's rod, the data logger plugged in,
// and the overflow can filled from a liquid bottle chosen from its shelf. The sensor is tared with
// the cube in air (an adjustment: never a gate for RUN, D5); its readings need the logger (Q1);
// RUN is the carriage let go at its top latch, its screw lowering the cube. The model, its inputs
// and its results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const RIG = at('buoyancy');
const G = 9.81;
/** Where the desk stood, north of the bench, facing the rig. */
const AT_DESK: Vec3 = [13, 0, -5.1];
/** From the north wall's cabinets, or round the O-bench from the south wall's, to the rig. */
const FROM_NORTH: readonly Vec3[] = [[13, 0, -10.2], AT_DESK];
const FROM_SOUTH: readonly Vec3[] = [[22, 0, 10.2], [22, 0, -5.1], AT_DESK];
const PIECES = {
  sensor: 'buoyancy-force-sensor',
  logger: 'buoyancy-logger',
  al30: 'buoyancy-cube-al-30',
  cu40: 'buoyancy-cube-cu-40',
  pp20: 'buoyancy-cube-pp-20',
  water: 'buoyancy-bottle-water',
  salt: 'buoyancy-bottle-salt-water',
} as const;
type PieceName = keyof typeof PIECES;
const FORCES = ['weightInAir', 'apparentWeight', 'buoyantForce', 'mass', 'density', 'sinkOrFloat'];
const TARE_NOTICE =
  'The force sensor was not tared: it reads every force off by its zero offset (0.02 N per turn of the tare screw from zero), so W, W′, the mass and the density are off by it.';
const POUR_NOTICE =
  "The can was not filled to its spout: the liquid stood under it (2 mm for each turn of the bottle short of the spout), so the cube first raised the level and the cylinder caught less than the cube's volume.";
const LEAD_NOTICE = "Still to do on the Data logger: Plug the force sensor's lead into the logger.";
/** The sockets pieces are fitted in detail on (Phase N8d): aimed at, squared to, then fitted. */
const DETAILED: Partial<Record<PieceName, string>> = {
  sensor: 'carriage',
  logger: 'logger',
  water: 'can',
  salt: 'can',
};

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(RIG);
  if (station?.kind !== 'bench') throw new Error(`${RIG} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const entity = (game: Game, piece: PieceName) => game.world.entity(at(PIECES[piece]))!;
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));
/** Where a point of the rig's frame (from its centre) is in the world. */
const onRig = (game: Game, local: Vec3): Vec3 => {
  const rig = game.world.entity(RIG)!;
  const turned = rotate(rig.pose.rotation, local, [0, 0, 0]);
  return [0, 1, 2].map((i) => (rig.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
};

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** Takes a piece from its shelf and carries it to the rig, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    const south = (game.stock.slotOf(id)?.shelf.position[2] ?? 0) > 0;
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    walk(game, south ? FROM_SOUTH : FROM_NORTH);
  } else {
    placePlayer(game, AT_DESK);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** Takes a piece and fits it, aimed at the rig (its step decides where it goes): true if done. */
function fit(game: Game, piece: PieceName): boolean {
  take(game, piece);
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, RIG, socket);
    turnHeldTo(game, RIG, 0);
    aimAtMount(game, RIG, socket);
  }
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}

/** The sensor's lead plugged into the logger (its finishing action, E at it). */
function plugSensor(game: Game): void {
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  expect(act(game, at(PIECES.logger), 'finish'), 'the sensor lead').toBe(true);
}

/** The can poured to its spout: the bottle starts 1 turn (2 mm) short, 0.5 a turn. */
function pour(game: Game, liquid: PieceName = 'water'): void {
  for (let i = 0; i < 2; i++) expect(act(game, at(PIECES[liquid]), 'turn-down')).toBe(true);
}

const drawBack = (game: Game, value: number) =>
  game.stations.slideByHand(at(PIECES.sensor), 'draw', value);
const letGo = (game: Game) => game.stations.letGo(at(PIECES.sensor), 'draw');
/** The carriage taken hold of at its top latch and let go: RUN. */
const release = (game: Game) => {
  expect(drawBack(game, -0.02)).toBe(true);
  letGo(game);
};
/** The sensor tared: its screw starts 1 off, 0.5 a turn. */
function tare(game: Game): void {
  for (let i = 0; i < 2; i++) expect(act(game, at(PIECES.sensor), 'turn-down')).toBe(true);
}

/** The rig assembled with `cube` and `liquid`: plugged, poured and tared unless asked not to be. */
async function assembled(
  options: {
    cube?: PieceName;
    liquid?: PieceName;
    tared?: boolean;
    poured?: boolean;
    unplugged?: boolean;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const liquid = options.liquid ?? 'water';
  const pieces: PieceName[] = ['sensor', options.cube ?? 'al30', 'logger', liquid];
  for (const piece of pieces) expect(fit(booted.game, piece), piece).toBe(true);
  if (options.unplugged !== true) plugSensor(booted.game);
  if (options.poured !== false) pour(booted.game, liquid);
  if (options.tared !== false) tare(booted.game);
  placePlayer(booted.game, AT_DESK);
  return booted;
}

describe('buoyancy by hand: assembly', () => {
  it('starts unassembled at its work position: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'buoyancy-desk',
      'buoyancy-dial-material',
      'buoyancy-dial-liquid',
      'buoyancy-dial-edge',
      'buoyancy-dial-resolution',
      'buoyancy-run',
      'buoyancy-stop',
      'buoyancy-reset',
      'buoyancy-display',
      'buoyancy-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First fit the force sensor on the stand's carriage.");
    expect(v.assembled).toEqual(['rig']);
    // Nothing read without its instrument: only the volume, read on the measuring cylinder.
    expect([...(v.offered?.results ?? [])]).toEqual(['displacedVolume']);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    const shelves: Record<PieceName, string> = {
      sensor: 'A3',
      logger: 'A3',
      al30: 'E3',
      cu40: 'E3',
      pp20: 'E3',
      water: 'E4',
      salt: 'E4',
    };
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(shelves[name]);
    }
    // Each cube and each bottle its own place on its shelf: the one chosen is the one taken.
    const slots = (['al30', 'cu40', 'pp20', 'water', 'salt'] as const).map(
      (p) => game.stock.slotOf(at(PIECES[p]))?.key,
    );
    expect(new Set(slots).size).toBe(5);
    for (const id of ['force-sensor', 'cube', 'liquid', 'logger']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the cube sets its material and edge, the bottle the liquid', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'cu40')).toBe(false);
    expect(blocked.at(-1)).toBe("First fit the force sensor on the stand's carriage.");
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'sensor')).toBe(true);
    // On the carriage at its top latch, the cube's bottom 2 cm over the surface; drawn by the rig.
    expect(game.entityStates.get(at(PIECES.sensor), 'drawn')).toBe(true);
    close(entity(game, 'sensor').pose.position, onRig(game, [-0.04, 0.125 + 0.02, 0.01]));
    expect(view(game).pose.piece?.('force-sensor').fitted).toBe(true);
    expect(fit(game, 'cu40')).toBe(true);
    expect(session(game).parameters).toMatchObject({ objectDensity: 8960, edgeLength: 0.04 });
    expect(game.entityStates.get(RIG, 'param.edgeLength')).toBe(0.04);
    expect(fit(game, 'salt')).toBe(true);
    expect(session(game).parameters.fluidDensity).toBe(1197.2);
    // The bottle stands by the can as itself.
    expect(game.entityStates.get(at(PIECES.salt), 'drawn')).toBe(false);
    expect(view(game).runBlock).toBe(
      'Stand the data logger by the stand and plug the sensor in first.',
    );
    expect(fit(game, 'logger')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // Taken off: refused while the cube is on it; another cube chosen sets both again.
    expect(act(game, at(PIECES.sensor), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Copper cube, 40 mm off it first.');
    expect(act(game, at(PIECES.cu40), 'detach')).toBe(true);
    game.interaction.drop();
    frames(game, 0.5);
    expect(view(game).runBlock).toBe("Screw a cube onto the sensor's rod first.");
    expect(fit(game, 'pp20')).toBe(true);
    expect(session(game).parameters).toMatchObject({ objectDensity: 905, edgeLength: 0.02 });
  });

  it('a reading needs its instrument: the logger reads the forces; the cylinder the volume alone', async () => {
    const booted = await lab();
    for (const piece of ['sensor', 'al30', 'water'] as const) fit(booted.game, piece);
    expect([...view(booted.game).offered!.results]).toEqual(['displacedVolume']);
    expect(fit(booted.game, 'logger')).toBe(true);
    const offered = view(booted.game).offered!;
    expect([...offered.results].sort()).toEqual([...FORCES, 'displacedVolume'].sort());
    expect([...offered.graphs]).toEqual(['force-depth', 'volume-depth', 'buoyancy-volume']);
  });

  it("turns the logger's range switch through d's presets, round past the last", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.forceResolution).toBe(0.01);
    expect(act(game, at(PIECES.logger), 'turn-up')).toBe(true);
    expect(session(game).parameters.forceResolution).toBe(0.05);
    expect(act(game, at(PIECES.logger), 'turn-up')).toBe(true);
    expect(act(game, at(PIECES.logger), 'turn-up')).toBe(true);
    expect(session(game).parameters.forceResolution).toBe(0.01);
  });
});

describe('buoyancy by hand: the run', () => {
  it('RUN is the carriage let go at its latch: lowered by the model, the results exact (Archimedes)', async () => {
    const { game } = await assembled({ cube: 'cu40', liquid: 'salt' });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    const { driven } = game.physics.stats();
    release(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      objectDensity: 8960,
      fluidDensity: 1197.2,
      edgeLength: 0.04,
      forceResolution: 0.01,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      const depth = run.value('depth');
      // One source: the rig, the carriage's place and the hand slide all read the run's depth.
      expect(pose.sample.depth).toBe(depth);
      expect(game.stations.slideValue(at(PIECES.sensor), 'draw')).toBe(depth);
      close(entity(game, 'sensor').pose.position, onRig(game, [-0.04, 0.125 - depth, 0.01]), 9);
    }
    expect(session(game).state).toBe('completed');
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the carriage
    // Written out independently: W = ρa³g, F_b = ρ_f·a³·g fully under, W′ = W − F_b, V = a³.
    const a3 = 0.04 ** 3;
    const r = completed[0]!.results;
    expect(r.weightInAir).toBeCloseTo(8960 * a3 * G, 9);
    expect(r.buoyantForce).toBeCloseTo(1197.2 * a3 * G, 9);
    expect(r.apparentWeight).toBeCloseTo((8960 - 1197.2) * a3 * G, 9);
    expect(r.displacedVolume).toBeCloseTo(a3, 12);
    expect(r.mass).toBeCloseTo(8960 * a3, 9);
    expect(r.density).toBeCloseTo(8960, 6);
    expect(r.sinkOrFloat).toBe(1);
    expect(game.state.progression.completedExperiments).toEqual(['buoyancy']);
    // Steadied it stays down; drawn back up to the latch and let go, the next run starts.
    expect(act(game, at(PIECES.sensor), 'steady')).toBe(true);
    expect(game.stations.slideValue(at(PIECES.sensor), 'draw')).toBeCloseTo(0.06, 9);
    expect(drawBack(game, 0.03)).toBe(true);
    letGo(game);
    expect(session(game).state).not.toBe('running');
    release(game);
    expect(session(game).state).toBe('running');
  });

  it('let go below its latch it stays and the hand is told; E on it while lowering stops it (STOP)', async () => {
    const { game, blocked } = await assembled();
    expect(drawBack(game, 0.02)).toBe(true);
    letGo(game);
    expect(session(game).run).toBeNull();
    expect(blocked.at(-1)).toBe('Draw the force sensor back to its start, then let go.');
    release(game);
    frames(game, 1);
    expect(act(game, at(PIECES.sensor), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
  });

  it('a light cube is pushed under: W′ negative, it would float up', async () => {
    const { game } = await assembled({ cube: 'pp20', liquid: 'salt' });
    release(game);
    runUntilDone(game);
    const r = session(game).history.at(-1)!.results!;
    expect(r.apparentWeight).toBeCloseTo((905 - 1197.2) * 0.02 ** 3 * G, 9);
    expect(r.sinkOrFloat).toBe(-1);
  });

  it('not tared: the run goes, says so, is flagged (D5) and every force reads off by the offset', async () => {
    const off = await assembled({ tared: false });
    expect(view(off.game).notices).toEqual([TARE_NOTICE]);
    expect(view(off.game).runBlock).toBeNull();
    release(off.game);
    expect(off.notices).toEqual([TARE_NOTICE]);
    expect(session(off.game).run!.inputs.zeroOffset).toBeCloseTo(0.02, 12); // 1 turn × 0.02 N
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['tare']);
    expect(runCsv(flagged)).toContain('# Flags: tare (adjustments off when it ran;');
    // Al 30 mm in water, +0.02 N: W = 0.715149 + 0.02, W′ = 0.450756 + 0.02, F_b and V the
    // liquid's own, m = 0.735149/9.81 = 0.074939 kg, ρ = m/V = 2700 + 0.02/(9.81·2.7e-5) = 2775.5.
    const r = flagged.results!;
    expect(r.weightInAir).toBeCloseTo(0.735149, 9);
    expect(r.apparentWeight).toBeCloseTo(0.470755766, 9);
    expect(r.buoyantForce).toBeCloseTo(0.264393234, 9);
    expect(r.displacedVolume).toBeCloseTo(2.7e-5, 12);
    expect(r.mass).toBeCloseTo(0.074939, 6);
    expect(r.density).toBeCloseTo(2775.5, 1);
    expect(flagged.theory()?.density).toBeCloseTo(2700, 9); // the theory is the right setup's
    off.game.dispose();
    const on = await assembled({ tared: false });
    tare(on.game);
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "tare the sensor"
    release(on.game);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results?.weightInAir).toBeCloseTo(0.715149, 9);
    expect(clean.results?.density).toBeCloseTo(2700, 6);
  });

  it('a can not poured to its spout collects too little: V small, ρ large, flagged', async () => {
    const short = await assembled({ poured: false });
    expect(view(short.game).notices).toEqual([POUR_NOTICE]);
    release(short.game);
    expect(session(short.game).run!.inputs.fillShortfall).toBeCloseTo(0.002, 12); // 1 turn
    runUntilDone(short.game);
    const record = session(short.game).history.at(-1)!;
    expect(record.flags).toEqual(['pour']);
    // A·δ = π·0.0485²·0.002 = 1.47796e-5 m³ stays in the can: V = 2.7e-5 − that, ρ = m/V = 5965.
    const r = record.results!;
    expect(r.displacedVolume).toBeCloseTo(1.22204e-5, 9);
    expect(r.density).toBeCloseTo(5965.3, 0);
    expect(r.buoyantForce).toBeCloseTo(0.264393234, 9); // the cube still displaces a³ in the can
    expect(r.apparentWeight).toBeCloseTo(0.450755766, 9);
    short.game.dispose();
    const full = await assembled();
    release(full.game);
    runUntilDone(full.game);
    const clean = session(full.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    expect(clean.results?.displacedVolume).toBeCloseTo(2.7e-5, 12);
  });

  it("with the sensor's lead left out of the logger, nothing is read", async () => {
    const { game } = await assembled({ unplugged: true });
    expect(view(game).notices).toEqual([LEAD_NOTICE]);
    release(game);
    expect(session(game).run!.inputs.sensorLead).toBe(0);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['logger:sensor-lead:undone']);
    const r = record.results!;
    expect([r.weightInAir, r.apparentWeight, r.mass, r.density]).toEqual([0, 0, 0, 0]);
    expect(r.buoyantForce).toBeCloseTo(0.264393234, 9); // the liquid pushes all the same
    expect(r.displacedVolume).toBeCloseTo(2.7e-5, 12); // and the cylinder still fills
    expect(record.theory()?.weight).toBeCloseTo(0.715149, 9);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      release(game);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, the cube and liquid with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ cube: 'cu40', liquid: 'salt' }, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({
      objectDensity: 8960,
      edgeLength: 0.04,
      fluidDensity: 1197.2,
    });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]);
    for (const id of ['force-sensor', 'cube', 'liquid', 'logger']) {
      expect(view(again).pose.piece?.(id).fitted, id).toBe(true);
    }
  });
});
