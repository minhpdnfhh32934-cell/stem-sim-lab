import { describe, expect, it } from 'vitest';
import { createTexts } from '../../core/i18n';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { analysisRows, fitLine } from '../../simulation/analysis';
import { runCsv } from '../../simulation/csv';
import { resultClass } from '../../simulation/experiment';
import { inclineModel } from '../../simulation/models/incline';
import { climbNeeded, KNOB_PULL_S } from '../action/reach';
import { guideTaskId } from '../storage/guide';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The inclined plane by hand (Phase N3) in the tall-rig corner: its pieces taken from the hall's
// cabinets and carried to the ramp, fitted where their steps put them — the ramp support on the
// stand (its detents are the angle), a surface strip (the surfaces in contact), the release stop
// slid to L, the block against it with brass plates added up (the mass) — the base levelled with
// its screw foot (an adjustment: never a gate for RUN, D5), RUN by letting go of the block against
// the stop. A reading needs its instrument (Q1): the motion sensor plugged into the data logger.
// Newton's second law along the ramp is written out here, with the coefficients of the table the
// model cites (Serway & Jewett, Table 5.1). Model, inputs and results are the desk station's.

const H = 1 / 60;
const BAY = 'pendulum-bay'; // Phase N1: the tall-rig corner of the Physics hall
const at = (id: string) => `${BAY}/${id}`;
const RAMP = at('incline');
const DEG = Math.PI / 180;
const G = 9.81;
const STEEL = { us: 0.74, uk: 0.57 }; // dry steel on steel, surface 4
/** Where its desk stood, in front of the ramp (east of it), facing it. */
const AT_RAMP: Vec3 = [25.3, 0, -6.2];
/** The way from the north wall's cabinets into the corner, clear of the hall's stations. */
const FROM_CABINETS: readonly Vec3[] = [[21.6, 0, -10.2], [21.6, 0, -4], [25.3, 0, -4.4], AT_RAMP];
const PIECES = {
  support: 'incline-support',
  foot: 'incline-foot',
  teflon: 'incline-strip-teflon',
  oiled: 'incline-strip-oiled',
  wood: 'incline-strip-wood',
  steel: 'incline-strip-steel',
  stop: 'incline-stop',
  block: 'incline-block',
  plate400: 'incline-plate-400g',
  plate500: 'incline-plate-500g',
  plate1kg: 'incline-plate-1kg',
  logger: 'incline-logger',
  sensor: 'incline-motion-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  support: 'C2',
  foot: 'C2',
  teflon: 'C2',
  oiled: 'C2',
  wood: 'C2',
  steel: 'C2',
  stop: 'C2',
  block: 'C2',
  plate400: 'B4',
  plate500: 'B4',
  plate1kg: 'B4',
  logger: 'A3',
  sensor: 'A3',
};
/** The gating pieces, with the dry steel strip. */
const ASSEMBLY: readonly PieceName[] = ['support', 'foot', 'steel', 'stop', 'block'];
const SENSED = [
  'acceleration',
  'travelTime',
  'finalSpeed',
  'netForceRatio',
  'frictionForce',
  'distance',
  'potentialEnergyLost',
  'kineticEnergy',
  'frictionWork',
  'mechanicalEnergy',
];
const UNSENSED = ['slides', 'staticFriction', 'kineticFriction'];
const LEVEL_NOTICE =
  'The ramp’s base is not level: the block slid on a slope other than the θ read on the protractor.';
/**
 * Phase N8d: the base's tilt (°, + steeper) per ° of the levelling foot: a quarter turn raises the
 * hinge end 0.25 mm over the 1.8 m of the base, 0.25e-3/90 per ° /1.8 rad = 8.84e-5 ° per °, less steep.
 */
const TILT_PER_DEGREE = -0.0000884;
/** Phase N8d: the pieces fitted in detail (their steps' `fit`) and the sockets they are aimed at. */
const DETAILED: Partial<Record<PieceName, string>> = {
  support: 'support',
  teflon: 'strip',
  oiled: 'strip',
  wood: 'strip',
  steel: 'strip',
  stop: 'stop',
};

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(RAMP);
  if (station?.kind !== 'bench') throw new Error(`${RAMP} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const id = (piece: PieceName) => at(PIECES[piece]);
const position = (game: Game, piece: PieceName): Vec3 => [
  ...game.world.entity(id(piece))!.pose.position,
];
const close = (a: readonly number[], b: readonly number[], digits = 5) =>
  a.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(b[i] ?? NaN, digits));

/** a = g(sinθ − μk·cosθ) while it slides. */
const slideA = (deg: number, uk: number) => G * (Math.sin(deg * DEG) - uk * Math.cos(deg * DEG));

/**
 * Where a point of the raised ramp is in the world, written out independently: as the rig measures
 * it, `x` along the ramp (−: up it) and `y` up from its underside, from the hinge line (the item's
 * `bench.top`, from the middle of its floor), the ramp turned θ up about the hinge.
 */
function onRamp(game: Game, x: number, y: number, deg: number): Vec3 {
  const t = deg * DEG;
  const ramp = game.world.entity(RAMP)!;
  const [hx, hy] = ramp.item.bench!.top;
  const local: Vec3 = [
    hx + x * Math.cos(t) + y * Math.sin(t),
    hy - ramp.item.visual.size[1] / 2 - x * Math.sin(t) + y * Math.cos(t),
    0,
  ];
  const turned = rotate(ramp.pose.rotation, local, [0, 0, 0]);
  return [0, 1, 2].map((i) => (ramp.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
}

/** New game, then the developer jump to the Physics Lab (setup only: entry paths are tested elsewhere). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Takes a piece into the hands: from its cabinet's shelf (the cabinet opened first) and carried
 * into the corner, or, out of the stock already, off the floor where it was put down.
 */
function take(game: Game, piece: PieceName): void {
  if (game.interaction.heldId === id(piece)) return; // still in hand (a fit refused)
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece));
    // Straight back from the cabinet first, clear of its open doors, then along the hall.
    walk(game, [[game.state.player.position[0], 0, -9.4], ...FROM_CABINETS]);
  } else {
    placePlayer(game, AT_RAMP);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/**
 * Takes a piece and fits it, aimed at the ramp (its step decides where it goes): true if done. A
 * piece fitted in detail (Phase N8d) is aimed at its socket and turned `quarter` quarter turns from
 * square (0: the right way round) first.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_RAMP);
  frames(game, 0.1);
  const socket = DETAILED[piece];
  if (socket) {
    aimAtMount(game, RAMP, socket);
    turnHeldTo(game, RAMP, quarter);
    aimAtMount(game, RAMP, socket);
  }
  const done = act(game, RAMP, 'attach');
  frames(game, 0.1);
  return done;
}

/** Puts what is in the hands down on the floor in front of the ramp. */
function putDown(game: Game): void {
  placePlayer(game, AT_RAMP);
  lookAt(game, [25.8, 0.3, -6.6]);
  frames(game, 0.3);
  const held = game.interaction.heldId;
  game.interaction.drop();
  frames(game, 0.5);
  expect(game.interaction.heldId, 'put down').toBeNull();
  if (held) expect(game.stock.isStored(held), 'on the floor, not back in stock').toBe(false);
}

const slideStop = (game: Game, value: number) =>
  game.stations.slideByHand(id('stop'), 'slide', value);
const drawBack = (game: Game, value: number) =>
  game.stations.slideByHand(id('block'), 'draw', value);
const letGo = (game: Game) => game.stations.letGo(id('block'), 'draw');
/** Against the release stop and let go: RUN. */
const release = (game: Game) => {
  expect(drawBack(game, 0)).toBe(true);
  letGo(game);
};
/** The base levelled: its foot starts 360° off, 90° a turn. */
const level = (game: Game) => {
  for (let i = 0; i < 4; i++) expect(act(game, id('foot'), 'turn-down')).toBe(true);
};
/** The ramp support turned up (E) or down (F) `times` detents. */
const turnSupport = (game: Game, times: number) => {
  for (let i = 0; i < Math.abs(times); i++) {
    expect(act(game, id('support'), times > 0 ? 'turn-up' : 'turn-down')).toBe(true);
    // The hand works the knob (reach, grip, loosen, pull, tighten, let go): the angle is set at the pull.
    for (let i = 0; i < 900 && game.actions.current !== null; i++) game.update(H);
    expect(game.actions.current).toBeNull();
  }
};

/** Every gating piece fitted (and those asked), levelled unless asked not to be. */
async function assembled(
  options: { extra?: readonly PieceName[]; levelled?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of [...ASSEMBLY, ...(options.extra ?? [])]) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  expect(slideStop(booted.game, 1)).toBe(true); // L set on the ruler
  if (options.levelled !== false) level(booted.game);
  placePlayer(booted.game, AT_RAMP);
  return booted;
}

describe('inclined plane by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'incline-desk',
      'incline-dial-angle',
      'incline-dial-surface',
      'incline-dial-mass',
      'incline-dial-length',
      'incline-run',
      'incline-reset',
      'incline-display',
      'incline-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.id).toBe('inclined-plane');
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('incline-ramp');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First clamp the ramp support on the stand’s rod.');
    expect(v.assembled).toEqual(['ramp']);
    // Without its instrument only what is seen and the surfaces' table values are offered.
    expect([...(v.offered?.results ?? [])]).toEqual(UNSENSED);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    expect(v.session.parameters).toEqual({ angle: 30, surface: 3, mass: 0.5, length: 1 });
    expect(Object.keys(v.pose.sample)).toEqual([...inclineModel.variables]);
    // Each piece on its shelf, in stock: no entity yet.
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
    for (const piece of ['support', 'strip', 'stop', 'block', 'motion-sensor']) {
      expect(v.pose.piece?.(piece).fitted, piece).toBe(false);
    }
  });

  it('fits each piece where its step puts it, on the raised ramp; out of order it is refused', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'block')).toBe(false);
    expect(blocked.at(-1)).toBe('First lay a surface strip along the ramp.');
    expect(game.interaction.heldId).toBe(id('block')); // still in the hand
    putDown(game);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    expect(view(game).assembled).toEqual(['ramp', 'support', 'foot', 'strip', 'stop', 'block']);
    expect(view(game).runBlock).toBe('Set L first: slide the release stop along the ramp.');
    expect(slideStop(game, 1)).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // The release stop at L = 1 m up the ramp from the gate, the block against it: both turned
    // with the ramp's 30°, drawn by the rig (hidden), where the rig draws them.
    close(position(game, 'stop'), onRamp(game, -(0.2 + 1 + 0.0475), 0.031, 30));
    close(position(game, 'block'), onRamp(game, -(0.2 + 1), 0.041, 30));
    expect(game.entityStates.get(id('block'), 'drawn')).toBe(true);
    expect(game.entityStates.get(id('steel'), 'drawn')).toBe(true);
    expect(game.entityStates.get(id('foot'), 'drawn')).toBe(false);
    // Taken off: refused while something is fitted on it; its step is to do again.
    expect(act(game, id('stop'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Block, 0.1 kg off it first.');
    expect(act(game, id('block'), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(id('block'));
    expect(game.entityStates.get(RAMP, 'setup.block')).toBe(false);
    expect(view(game).runBlock).toBe('First set the block on the strip against the release stop.');
  });

  it('a reading needs its instrument: the motion sensor plugged into the data logger', async () => {
    const { game, blocked } = await assembled();
    expect([...view(game).offered!.results]).toEqual(UNSENSED);
    expect(fit(game, 'sensor')).toBe(false); // nothing to plug it into yet
    expect(blocked.at(-1)).toBe('First stand the data logger in front of the ramp.');
    putDown(game);
    expect(fit(game, 'logger')).toBe(true);
    expect([...view(game).offered!.results]).toEqual(UNSENSED); // a logger alone reads nothing
    expect(fit(game, 'sensor')).toBe(true);
    const offered = view(game).offered!;
    expect([...offered.results].sort()).toEqual([...SENSED, ...UNSENSED].sort());
    expect([...offered.graphs]).toEqual(['energy-distance', 'speed-time', 'distance-time']);
    // The sensor at the ramp's foot, turned with it.
    close(position(game, 'sensor'), onRamp(game, -0.02, 0.05, 30));
  });

  it("turns the ramp support through the angle's detents, round past the last; swaps strips for surfaces", async () => {
    const { game } = await assembled();
    const p = () => session(game).parameters;
    turnSupport(game, 1);
    expect(p().angle).toBe(45);
    turnSupport(game, 1); // past the last: round to the first
    expect(p().angle).toBe(10);
    turnSupport(game, -1);
    expect(p().angle).toBe(45);
    expect(game.entityStates.get(RAMP, 'param.angle')).toBe(45);
    // The block follows the ramp up.
    frames(game, H);
    close(position(game, 'block'), onRamp(game, -(0.2 + 1), 0.041, 45));
    expect(
      view(game).checklist.find((s) => s.instruction.startsWith("Step the support's knob"))?.done,
    ).toBe(true);
    // The surfaces are the strip on the ramp: dry steel fitted, then each other one.
    expect(p().surface).toBe(4);
    let fitted: PieceName = 'steel';
    for (const [strip, surface] of [
      ['teflon', 1],
      ['oiled', 2],
      ['wood', 3],
    ] as const) {
      expect(act(game, id(fitted), 'detach'), fitted).toBe(true);
      putDown(game);
      expect(fit(game, strip), strip).toBe(true);
      expect(p().surface).toBe(surface);
      fitted = strip;
    }
    // Neither the strip nor the stop turns a setting; the support's is the one turned.
    expect(game.entityStates.get(id('wood'), 'turnable')).toBe(false);
    expect(game.entityStates.get(id('stop'), 'turnable')).toBe(false);
    expect(game.entityStates.get(id('support'), 'turnable')).toBe(true);
  });

  it("puts the angle's hit box on the knob of the clamp on the stand's rod, at every detent", async () => {
    const { game } = await assembled();
    const ramp = game.world.entity(RAMP)!;
    // The rig's knob: 0.038 m beside the stand's rod (x = 0.05, z = −0.14 from the item's centre),
    // 0.012 m over the clamp, which rides up the rod to the ramp's underside, reach 0.85 m out.
    const knob = (deg: number): Vec3 => {
      const t = deg * DEG;
      const local: Vec3 = [0.088, 0.011 + 0.012 + 0.85 * Math.tan(t) - 0.006 / Math.cos(t), -0.14];
      const turned = rotate(ramp.pose.rotation, local, [0, 0, 0]);
      return [0, 1, 2].map((i) => (ramp.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3;
    };
    expect(ramp.item.mounts?.find((m) => m.id === 'support')?.hinge?.rides).toBe(0.05);
    const target = game.world.entity(id('support'))!;
    expect(target.item.aimBoxes?.[0]?.size).toEqual([0.05, 0.05, 0.05]); // the knob, not the clamp
    for (const [turns, deg] of [
      [0, 30],
      [1, 45],
      [1, 10],
      [1, 20],
      [1, 30],
    ] as const) {
      turnSupport(game, turns);
      frames(game, H);
      expect(session(game).parameters.angle).toBe(deg);
      const [x, y, z] = position(game, 'support');
      const [kx, ky, kz] = knob(deg);
      expect(Math.hypot(x - kx, y - ky, z - kz), `${deg}°`).toBeLessThan(0.004);
    }
  });

  it('adds up the block and its brass plates; a sum the model does not take is refused', async () => {
    const { game, blocked } = await assembled();
    const m = () => session(game).parameters.mass;
    expect(m()).toBe(0.1); // the carrier alone
    expect(fit(game, 'plate1kg')).toBe(false); // 1.1 kg: no setting of the model
    expect(blocked.at(-1)).toBe('m cannot be set to 1.1 kg.');
    expect(m()).toBe(0.1);
    putDown(game);
    expect(fit(game, 'plate400')).toBe(true);
    expect(m()).toBe(0.5);
    expect(fit(game, 'plate500')).toBe(true);
    expect(m()).toBe(1);
    expect(fit(game, 'plate1kg')).toBe(true);
    expect(m()).toBe(2);
    expect(game.entityStates.get(RAMP, 'param.mass')).toBe(2);
    // The plates ride on the block: they follow it down the ramp.
    turnSupport(game, -1);
    frames(game, H);
    const block = position(game, 'block');
    const plate = position(game, 'plate1kg');
    expect(Math.hypot(...[0, 1, 2].map((i) => (plate[i] ?? 0) - (block[i] ?? 0)))).toBeLessThan(
      0.08,
    );
    expect(act(game, id('block'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the Brass plate, 1 kg off it first.');
  });

  it("slides the release stop to L, snapped to the model's presets; refused while it runs", async () => {
    const { game } = await assembled();
    turnSupport(game, 1); // 45°: the block slides
    expect(slideStop(game, 0.62)).toBe(true);
    expect(session(game).parameters.length).toBe(0.5);
    expect(game.entityStates.get(RAMP, 'param.length')).toBe(0.5);
    frames(game, H);
    close(position(game, 'block'), onRamp(game, -(0.2 + 0.5), 0.041, 45));
    expect(slideStop(game, 9)).toBe(true); // past the scale: its end
    expect(session(game).parameters.length).toBe(1.5);
    release(game);
    expect(session(game).state).toBe('running');
    expect(slideStop(game, 1)).toBe(false);
    expect(session(game).parameters.length).toBe(1.5);
  });
});

describe('inclined plane by hand: the run', () => {
  it('slides steel on steel at 45° to the end: a, t, v, energy and heat, the record; the logger reads it', async () => {
    const { game } = await assembled({ extra: ['plate400', 'logger', 'sensor'] });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(act(game, at('incline-instructions'), 'inspect')).toBe(true);
    turnSupport(game, 1); // 45°
    expect(view(game).runBlock).toBeNull();
    const { driven } = game.physics.stats();
    release(game);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    // Phase N8d: baseTilt 0, the base levelled by its foot.
    expect(run.inputs).toEqual({
      angle: 45,
      surface: 4,
      mass: 0.5,
      length: 1,
      gravity: G,
      baseTilt: 0,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    const slid: number[] = [];
    while (session(game).state === 'running') {
      game.update(H);
      const s = run.value('distance');
      // One source: the rig, the block's place and the hand slide all read the run's distance.
      expect(pose.sample.distance).toBe(s);
      expect(game.stations.slideValue(id('block'), 'draw')).toBe(s);
      close(position(game, 'block'), onRamp(game, -(0.2 + 1 - s), 0.041, 45), 7); // the ramp is a dynamic body since N7b: its pose rests to within ~1e-9 m
      slid.push(s);
    }
    expect(game.physics.stats().driven).toBe(driven); // Rapier never moved the block
    const a = slideA(45, STEEL.uk);
    const t = Math.sqrt(2 / a); // s = ½·a·t² over L = 1 m
    expect(slid.length).toBe(Math.ceil(t / H)); // the frames it takes, the last one partly
    expect(slid.every((s, k) => s > 0 && s <= 1 && (k === 0 || s > slid[k - 1]!))).toBe(true);
    expect(slid.at(-1)).toBe(1); // stopped exactly at the end
    expect(session(game).state).toBe('completed');

    const m = 0.5;
    const normal = m * G * Math.cos(45 * DEG);
    const results = completed[0]!.results;
    expect(results.slides).toBe(1);
    expect([results.staticFriction, results.kineticFriction]).toEqual([STEEL.us, STEEL.uk]);
    expect(results.acceleration).toBeCloseTo(a, 12);
    expect(results.frictionForce).toBeCloseTo(STEEL.uk * normal, 12);
    expect(results.distance).toBe(1);
    expect(results.travelTime).toBeCloseTo(t, 9);
    expect(results.finalSpeed).toBeCloseTo(Math.sqrt(2 * a), 9);
    expect(results.potentialEnergyLost).toBeCloseTo(m * G * Math.sin(45 * DEG), 12);
    expect(results.kineticEnergy).toBeCloseTo(m * a, 9); // Eₖ = F_net·L
    expect(results.frictionWork).toBeCloseTo(STEEL.uk * normal, 12); // Q = μk·N·L
    expect(results.kineticEnergy! + results.frictionWork!).toBeCloseTo(
      results.potentialEnergyLost!,
      9,
    );
    expect(game.state.progression.completedExperiments).toEqual(['inclined-plane']);
    const [record] = session(game).history;
    expect(record?.status).toBe('completed');
    expect(record?.results).toEqual(results);
    expect(record?.theory()?.criticalAngle).toBeCloseTo(Math.atan(STEEL.us) / DEG, 9); // 36.5°
    const slides = record!.definition.results.find((x) => x.id === 'slides')!;
    expect(resultClass(slides, 1)).toBe('Slides');
    expect(
      resultClass(
        slides,
        1,
        createTexts({}, () => 'vi'),
      ),
    ).toBe('Trượt xuống');
    // E on the data logger reads the results; steadying the block is RESET.
    expect(act(game, id('logger'), 'view-results')).toBe(true);
    expect(act(game, id('block'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(1);
    expect(view(game).checklist.every((s) => s.done)).toBe(true);
  });

  it('holds steel on steel at 30°, below arctan μs: at rest at once, static friction m·g·sinθ', async () => {
    const { game } = await assembled({ extra: ['plate400'] });
    release(game);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.status).toBe('completed');
    expect(record.time).toBe(0); // nothing moves: the run ends where it starts
    const results = record.results!;
    expect(results.slides).toBe(0);
    expect([results.acceleration, results.distance, results.finalSpeed]).toEqual([0, 0, 0]);
    expect(results.frictionForce).toBeCloseTo(0.5 * G * Math.sin(30 * DEG), 12);
    expect(results.frictionForce).toBeLessThan(STEEL.us * 0.5 * G * Math.cos(30 * DEG));
    expect(view(game).pose.sample.distance).toBe(0); // the block stays at the stop
    const slides = record.definition.results.find((x) => x.id === 'slides')!;
    expect(resultClass(slides, 0)).toBe('Stays at rest');
  });

  it('let go away from the stop it stays; catching stops a run; steadying keeps its place', async () => {
    const { game, blocked } = await assembled();
    turnSupport(game, 1); // 45°: it slides
    game.events.publish('ExperimentCommand', { stationId: RAMP, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Block.');
    expect(drawBack(game, 0.3)).toBe(true);
    letGo(game);
    expect(blocked.at(-1)).toBe('Draw the block back to its start, then let go.');
    expect(session(game).state).toBe('configured');
    release(game);
    expect(session(game).state).toBe('running');
    frames(game, 0.3);
    expect(act(game, id('block'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    const caught = session(game).run!.value('distance');
    expect(caught).toBeGreaterThan(0.05);
    expect(session(game).run?.results).toBeNull();
    expect(act(game, id('block'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(game.stations.slideValue(id('block'), 'draw')).toBe(caught);
  });

  it('a base not levelled never stops RUN: the run goes, is noticed, flagged in its record and CSV', async () => {
    const { game, notices } = await assembled({ levelled: false });
    turnSupport(game, 1);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([LEVEL_NOTICE]);
    release(game);
    expect(notices).toEqual([LEVEL_NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['level']);
    const csv = runCsv(off);
    expect(csv).toContain('# Flags: level (adjustments off when it ran;');
    expect(csv).toContain('# Flag level: The ramp’s base is not level');
    act(game, id('block'), 'steady');
    level(game);
    expect(view(game).notices).toEqual([]);
    release(game);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Phase N8d: off, it ran as it stood — the base's foot 360° up, 0.031824° less steep, the ramp at
    // 44.968176°: a = g(sinθ − μk·cosθ) with steel μk = 0.57 — so its results differ; each from its
    // own run, never adjusted.
    const tilt = 360 * TILT_PER_DEGREE;
    expect(off.inputs.baseTilt).toBeCloseTo(tilt, 12);
    expect(on.inputs.baseTilt).toBe(0);
    expect(off.results?.acceleration).toBeCloseTo(slideA(45 + tilt, STEEL.uk), 12);
    expect(on.results?.acceleration).toBeCloseTo(slideA(45, STEEL.uk), 12);
    expect(off.results?.acceleration).toBeLessThan(on.results!.acceleration!);
    expect(off.results?.travelTime).toBeGreaterThan(on.results!.travelTime!);
    expect(notices).toHaveLength(1);
  });

  it('the ramp support goes in one way only (its cross rod under the ramp); a strip and the stop go in either way along, never across', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'support', 1)).toBe(false);
    expect(blocked.at(-1)).toBe('The Ramp support goes in one way only: turn it (mouse wheel).');
    expect(fit(game, 'support', 2)).toBe(false); // half a turn is not its way either
    expect(fit(game, 'support', 0)).toBe(true);
    expect(game.stations.fitState(id('support'))).toMatchObject({ mistake: null, left: 0 });
    expect(fit(game, 'foot')).toBe(true);
    expect(fit(game, 'steel', 1)).toBe(false);
    expect(blocked.at(-1)).toContain('Turned across, the Surface strip');
    expect(fit(game, 'steel', 2)).toBe(true); // end for end: the same strip
    expect(game.stations.fitState(id('steel'))).toMatchObject({ mistake: null });
    expect(fit(game, 'stop', 1)).toBe(false);
    expect(blocked.at(-1)).toContain('Turned across, the Release stop');
    expect(fit(game, 'stop', 0)).toBe(true);
  });

  it('fits Eₖ against L and Q against s at 45° steel, L set by the stop: slopes m·a and μk·N', async () => {
    const { game } = await assembled({ extra: ['plate400'] });
    turnSupport(game, 1); // 45°
    for (const L of [0.5, 1, 1.5]) {
      expect(slideStop(game, L)).toBe(true);
      release(game);
      runUntilDone(game);
      expect(act(game, id('block'), 'steady')).toBe(true);
    }
    const { definition, history } = session(game);
    expect(history.map((h) => h.inputs.length)).toEqual([0.5, 1, 1.5]);
    const slope = (analysis: string) => {
      const a = definition.analyses.find((x) => x.id === analysis)!;
      const fit = fitLine(analysisRows(definition, a, history));
      return fit.status === 'fitted' ? fit.slope : NaN;
    };
    expect(slope('work-energy')).toBeCloseTo(0.5 * slideA(45, STEEL.uk), 9);
    expect(slope('heat')).toBeCloseTo(STEEL.uk * 0.5 * G * Math.cos(45 * DEG), 9);
  });

  it('Continue: the assembly, the plates and the settings come back fitted, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ extra: ['plate400', 'logger', 'sensor'] }, storage);
    turnSupport(game, 1);
    slideStop(game, 1.5);
    release(game);
    frames(game, 0.5);
    placePlayer(game, AT_RAMP);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(RAMP);
    const v = again.stations.view(RAMP)!;
    expect(v.session.parameters).toEqual({ angle: 45, surface: 4, mass: 0.5, length: 1.5 });
    expect(v.session.state).toBe('configured');
    expect(v.session.run).toBeNull();
    expect(v.assembled).toEqual([
      'ramp',
      'support',
      'foot',
      'strip',
      'stop',
      'block',
      'plate',
      'logger',
      'motion-sensor',
    ]);
    expect(v.notices).toEqual([]);
    expect(v.runBlock).toBeNull();
    close(position(again, 'block'), onRamp(again, -(0.2 + 1.5), 0.041, 45));
    again.stations.slideByHand(id('block'), 'draw', 0);
    again.stations.letGo(id('block'), 'draw');
    expect(again.stations.view(RAMP)!.session.state).toBe('running');
  });
});

describe('inclined plane by hand: the hand slides (HandleSystem)', () => {
  it('drags the release stop down the raised ramp with the left button to a preset of L', async () => {
    const { game } = await assembled();
    placePlayer(game, AT_RAMP);
    frames(game, 0.2);
    const stop = position(game, 'stop');
    lookAt(game, [stop[0], stop[1] + 0.005, stop[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(id('stop'));
    expect(game.interaction.clickAction(id('stop'))?.label).toBe('Drag the Release stop');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: id('stop'), handleId: 'slide' });
    // Along the ramp, down to the mark 0.5 m (its line turned with the ramp's 30°).
    lookAt(game, onRamp(game, -(0.2 + 0.52 + 0.0475), 0.031, 30));
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(session(game).parameters.length).toBe(0.5);
    expect(session(game).state).toBe('configured'); // a slide is no release
  });

  it('is the active station at its bench', async () => {
    const { game } = await lab();
    placePlayer(game, AT_RAMP);
    expect(game.stations.activeStation()?.id).toBe(RAMP);
  });
});

describe('inclined plane by hand: the knob turned by hand (Phase N8f)', () => {
  it('reaches, grips, turns, pulls and lets go: the ramp eases in the pull, the setting changes once, inputs wait', async () => {
    const { game } = await assembled();
    const sequence = game.content.actions.get('ramp-knob-up');
    expect(sequence.holds).toBe(true);
    // The pull — from the effect to the next key — is as long as the ramp's ease.
    const pulled = sequence.keys.find((k) => k.t > (sequence.effect ?? 0))!;
    expect(pulled.t - (sequence.effect ?? 0)).toBeCloseTo(KNOB_PULL_S, 9);
    expect(act(game, id('support'), 'turn-up')).toBe(true);
    expect(session(game).parameters.angle).toBe(30); // not yet: the hand has to get there
    const settings: number[] = [];
    const shown: number[] = [];
    let waited = 0;
    let frame = 0;
    let midBlock: { at: Vec3; deg: number } | null = null;
    while (game.actions.current !== null && frame++ < 900) {
      expect(game.actions.current.sequence.id).toBe('ramp-knob-up');
      if (game.actions.busy) waited++;
      game.update(H);
      const set = session(game).parameters.angle ?? NaN;
      if (settings.at(-1) !== set) settings.push(set);
      const now = view(game).pose.parameters.angle ?? NaN;
      shown.push(now);
      expect(game.stations['settingOf'](RAMP, 'angle')).toBe(now); // physics' tilt reads the same
      if (!midBlock && now > 35 && now < 40) midBlock = { at: position(game, 'block'), deg: now };
    }
    expect(game.actions.current).toBeNull();
    expect(waited).toBeGreaterThan(frame - 2); // the player waited the whole action
    expect(settings).toEqual([30, 45]); // one change
    expect(shown.at(-1)).toBe(45);
    // Eased: from 30 up to 45 over the pull, never back, never past; the first frames at 30.
    expect(shown[0]).toBe(30);
    const rising = shown.filter((a) => a > 30 && a < 45);
    expect(rising.length).toBeGreaterThan(0.5 * KNOB_PULL_S * 60);
    expect(rising.every((a, i) => i === 0 || a >= rising[i - 1]!)).toBe(true);
    // The mounted pieces were drawn at the eased angle, not at either end.
    expect(midBlock).not.toBeNull();
    close(midBlock!.at, onRamp(game, -(0.2 + 1), 0.041, midBlock!.deg), 4);
    // …and at its end the knob is where the new angle puts it.
    close(position(game, 'block'), onRamp(game, -(0.2 + 1), 0.041, 45), 5);
  });

  it('is the same ease down, and only for the ramp support: other pieces turn at once', async () => {
    const { game } = await assembled();
    turnSupport(game, -1);
    expect(session(game).parameters.angle).toBe(20);
    expect(game.content.actions.get('ramp-knob-down').effect).toBe(
      game.content.actions.get('ramp-knob-up').effect,
    );
    // The levelling foot is turned without any hand sequence (it has no `ramp-knob`).
    expect(act(game, id('foot'), 'turn-up')).toBe(true);
    expect(game.actions.current).toBeNull();
  });

  it('climbs onto the bench when the knob is above a standing hand, works it, climbs down', async () => {
    const { game } = await assembled();
    game.state.player.eyeHeight = 0.6; // a short reach: the knob is above it
    const feet = [...game.state.player.position];
    const knobY = position(game, 'support')[1];
    const need = climbNeeded(knobY, feet[1] ?? 0, game.state.player.eyeHeight);
    expect(need).toBeGreaterThan(0.1);
    expect(act(game, id('support'), 'turn-up')).toBe(true);
    let topY = 0;
    let yAtPull = -1;
    let sawUp = false;
    let sawDown = false;
    let maxStep = 0;
    let prev: Vec3 = [...game.state.player.position];
    let was = 30;
    for (let i = 0; i < 900 && game.actions.current !== null; i++) {
      game.update(H);
      const pos = game.state.player.position;
      maxStep = Math.max(maxStep, Math.hypot(pos[0] - prev[0], pos[1] - prev[1], pos[2] - prev[2]));
      prev = [pos[0], pos[1], pos[2]];
      if (game.state.player.climb?.kind === 'up') sawUp = true;
      if (game.state.player.climb?.kind === 'down') sawDown = true;
      topY = Math.max(topY, pos[1]);
      const set = session(game).parameters.angle ?? NaN;
      if (set !== was) yAtPull = pos[1]; // set while standing on top of the bench
      was = set;
    }
    expect(game.actions.current).toBeNull();
    expect(sawUp).toBe(true);
    expect(sawDown).toBe(true);
    expect(topY).toBeGreaterThan(0.85); // physically climbed onto the 0.9 m bench
    expect(yAtPull).toBeCloseTo(0.9, 1); // knob turned while standing on the bench
    expect(maxStep).toBeLessThan(0.08); // continuous kinematic path, no teleport
    expect(game.state.player.climb).toBeNull();
    expect(game.state.player.position[1]).toBeCloseTo(feet[1] ?? 0, 2); // climbed back down
    expect(session(game).parameters.angle).toBe(45);
  });

  it('gives a climb up on Esc (pause): back down, the setting untouched', async () => {
    const { game } = await assembled();
    game.state.player.eyeHeight = 0.6;
    expect(act(game, id('support'), 'turn-up')).toBe(true);
    for (let i = 0; i < 600 && game.state.player.position[1] < 0.25; i++) game.update(H);
    expect(game.state.player.position[1]).toBeGreaterThan(0.2);
    expect(game.state.player.climb?.kind).toBe('up');
    game.pause();
    expect(game.actions.current).not.toBeNull(); // still climbing down, not stuck
    expect(game.state.player.climb?.kind).toBe('down');
    game.resume();
    for (let i = 0; i < 600 && game.actions.current !== null; i++) game.update(H);
    expect(game.actions.current).toBeNull();
    expect(game.state.player.climb).toBeNull();
    expect(game.state.player.position[1]).toBeCloseTo(0, 2);
    expect(session(game).parameters.angle).toBe(30);
    expect(game.actions.busy).toBe(false);
  });
});

describe('inclined plane by hand: pieces fitted on the ramp are solid (Phase N8f)', () => {
  it('knows where each fitted piece is along its mount; none before it is fitted', async () => {
    const { game } = await lab();
    const along = (piece: string) => game.stations['fittedAlong'](RAMP, piece);
    expect(along('stop')).toBeNaN();
    expect(fit(game, 'support')).toBe(true);
    expect(fit(game, 'steel')).toBe(true);
    expect(along('strip')).toBe(0);
    expect(along('stop')).toBeNaN();
    expect(fit(game, 'stop')).toBe(true);
    expect(along('stop')).toBe(1); // L, as the rig draws it
    expect(fit(game, 'block')).toBe(true);
    expect(along('block')).toBe(0); // against the stop
    expect(along('motion-sensor')).toBeNaN();
  });

  it("stops a ray on the stop's bar and the block, turned with the ramp", async () => {
    const { game } = await assembled();
    frames(game, 0.5);
    for (const [piece, rise] of [
      ['stop', 0.0115],
      ['block', 0.0231],
    ] as const) {
      const [x, y, z] = position(game, piece);
      // From above straight down onto the middle of the piece's drawn box (half its height over
      // its centre, along the ramp's normal, the ray 1/cos θ longer in the vertical).
      const hit = game.physics.castRay([x, y + 0.5, z], [0, -1, 0], 1);
      expect(hit?.entityId, piece).toBe(RAMP);
      expect((hit?.distance ?? 0) - 0.5, piece).toBeCloseTo(-rise, 2);
    }
  });
});

describe('inclined plane by hand: the guide ticks by the work (Phase N8f)', () => {
  it('ticks the angle on the knob, the start, the release, the result read, recorded and repeated', async () => {
    const { game } = await assembled({ extra: ['plate400', 'logger', 'sensor'] });
    const guide = game.wallScreen.guideOf('physics-lab', 'inclined-plane')!;
    const tick = (stepId: string) =>
      game.wallScreen.ticks(guide)[guide.steps.findIndex((s) => s.id === stepId)];
    expect(tick('note.start')).toBe(true); // the block is against the stop
    for (const s of ['note.angle', 'note.release', 'note.sensors', 'note.record', 'note.repeat']) {
      expect(tick(s), s).toBe(false);
    }
    turnSupport(game, 1); // the knob
    expect(tick('note.angle')).toBe(true);
    release(game);
    runUntilDone(game);
    expect(tick('note.release')).toBe(true);
    expect(tick('note.sensors')).toBe(false); // the result is not on view yet
    expect(act(game, id('logger'), 'view-results')).toBe(true);
    expect(tick('note.sensors')).toBe(true);
    expect(tick('note.record')).toBe(true); // frozen into the session's history
    expect(tick('note.repeat')).toBe(false);
    expect(act(game, id('block'), 'steady')).toBe(true);
    turnSupport(game, -1); // another angle
    release(game);
    runUntilDone(game);
    expect(tick('note.repeat')).toBe(true);
  });

  it('leads the followed guide to its last step only once the result is on view', async () => {
    const { game } = await assembled({ extra: ['plate400', 'logger', 'sensor'] });
    expect(game.wallScreen.guide('physics-lab', 'inclined-plane')).toBe(true);
    const step = () => game.tasks.active?.step.id;
    expect(step()).toBe('note.angle'); // everything before it is done: waits on the knob
    turnSupport(game, 1);
    expect(step()).toBe('run'); // the start check was already true
    release(game);
    runUntilDone(game);
    expect(step()).toBe('results'); // run and release passed; the result is not read yet
    expect(game.tasks.isDone(guideTaskId('inclined-plane'))).toBe(false);
    expect(act(game, id('logger'), 'view-results')).toBe(true);
    expect(step()).toBe('note.repeat'); // the last step, reached with the result on view
    expect(act(game, id('block'), 'steady')).toBe(true);
    turnSupport(game, -1);
    release(game);
    runUntilDone(game);
    expect(game.tasks.isDone(guideTaskId('inclined-plane'))).toBe(true);
  });
});
