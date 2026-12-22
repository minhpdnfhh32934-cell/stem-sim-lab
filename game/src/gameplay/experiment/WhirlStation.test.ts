import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Uniform circular motion by hand (Phase N3): the whirling bung's pieces taken from the hall's
// cabinets and carried to its frame — the nylon string threaded through the tube, a bung tied on
// its top end (m: the bung chosen), the 100 g hanger and 100 g slotted masses on its lower end (M:
// everything hung, added up), the marker clip slid along the string to L, the hanger drawn down
// until the clip rests just under the tube (an adjustment: never a gate for RUN, D5), the
// stopwatch on the base; RUN by letting go of the hanger once the bung whirls. The model, its
// inputs and its results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const WHIRL = at('whirl');
const G = 9.81;
/** Where the desk stood, north of the bench, facing it. */
const AT_BENCH: Vec3 = [11, 0, -5.1];
const PIECES = {
  string: 'whirl-string',
  bung30: 'whirl-bung-30',
  bung40: 'whirl-bung-40',
  bung50: 'whirl-bung-50',
  clip: 'whirl-clip',
  hanger: 'whirl-hanger',
  mass1: 'whirl-mass-1',
  mass2: 'whirl-mass-2',
  mass3: 'whirl-mass-3',
  stopwatch: 'whirl-stopwatch',
  camera: 'whirl-camera',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  string: 'C4',
  bung30: 'C4',
  bung40: 'C4',
  bung50: 'C4',
  clip: 'C4',
  hanger: 'B4',
  mass1: 'B4',
  mass2: 'B4',
  mass3: 'B4',
  stopwatch: 'A1',
  camera: 'B1',
};
const TIMED = [
  'period',
  'angularVelocity',
  'speed',
  'acceleration',
  'centripetalForce',
  'timeForTurns',
  'periodSquared',
  'omegaSquared',
];
const UNTIMED = ['radius', 'droopAngle', 'tension'];
const NOTICE =
  "The marker clip was not just under the tube: string had been drawn down through it, so the bung whirled on a string shorter than the L set by the clip's distance below the tube. The values are those of that shorter string, not of the theory for L.";

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(WHIRL);
  if (station?.kind !== 'bench') throw new Error(`${WHIRL} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const id = (piece: PieceName) => at(PIECES[piece]);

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

/** From before a north wall's cabinet: straight out, clear of open doors, then to the frame. */
const fromCabinets = (game: Game): Vec3[] => [
  [game.state.player.position[0], 0, -8.8],
  [AT_BENCH[0], 0, -8.8],
  AT_BENCH,
];

function take(game: Game, piece: PieceName): void {
  if (game.stock.isStored(id(piece))) {
    takeFromShelf(game, id(piece));
    walk(game, fromCabinets(game));
  } else {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id(piece), 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id(piece));
  frames(game, 0.1);
}

/** The socket a piece goes in (Phase N8d): its holder and the holder's mount. */
const SOCKETS: Partial<Record<PieceName, readonly [() => string, string]>> = {
  string: [() => WHIRL, 'string'],
  bung30: [() => id('string'), 'bung'],
  bung40: [() => id('string'), 'bung'],
  bung50: [() => id('string'), 'bung'],
  hanger: [() => id('string'), 'hanger'],
  clip: [() => id('string'), 'clip'],
  stopwatch: [() => WHIRL, 'stopwatch'],
  camera: [() => WHIRL, 'camera'],
};

/**
 * Fits the held piece in its socket (aimed at, every piece here stands any way round) and, for the
 * marker clip, does its finishing action (squeezing it shut) unless `squeeze` is false.
 */
function fit(game: Game, piece: PieceName, squeeze = true): boolean {
  take(game, piece);
  const socket = SOCKETS[piece];
  // Out of order the string is not there yet to aim at: the station says why it is refused.
  if (socket && game.world.entity(socket[0]())) aimAtMount(game, socket[0](), socket[1]);
  const done = act(game, WHIRL, 'attach');
  frames(game, 0.1);
  if (done && piece === 'clip' && squeeze) {
    expect(act(game, id('clip'), 'finish'), 'the clip squeezed').toBe(true);
    frames(game, 0.1);
  }
  return done;
}

function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

const slideClip = (game: Game, L: number) => game.stations.slideByHand(id('clip'), 'slide', L);
/** The hanger drawn down `m` short of where the clip rests just under the tube (0: there). */
const drawHanger = (game: Game, m: number) => game.stations.slideByHand(id('hanger'), 'slide', m);
const letGo = (game: Game) => act(game, id('hanger'), 'release');

/** String, bung, hanger (with masses), clip slid to L, stopwatch; the clip brought under the tube. */
async function assembled(
  options: {
    bung?: 'bung30' | 'bung40' | 'bung50';
    masses?: number;
    L?: number;
    atTube?: boolean;
    extra?: readonly PieceName[];
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  for (const piece of [
    'string',
    options.bung ?? 'bung40',
    'hanger',
    'clip',
    'stopwatch',
  ] as const) {
    expect(fit(game, piece), piece).toBe(true);
  }
  const masses = ['mass1', 'mass2', 'mass3'] as const;
  for (const m of masses.slice(0, options.masses ?? 1)) expect(fit(game, m), m).toBe(true);
  for (const piece of options.extra ?? []) expect(fit(game, piece), piece).toBe(true);
  expect(slideClip(game, options.L ?? 0.3)).toBe(true);
  if (options.atTube !== false) expect(drawHanger(game, 0)).toBe(true);
  placePlayer(game, AT_BENCH);
  return booted;
}

/** The whirling bung written out: M·g = m·ω²·L, sin β = m/M, r = L·cos β; ten turns timed. */
function closedForm(M: number, m: number, L: number) {
  const omega = Math.sqrt((M * G) / (m * L));
  const T = (2 * Math.PI) / omega;
  const r = L * Math.sqrt(1 - (m / M) ** 2);
  return {
    period: T,
    angularVelocity: omega,
    radius: r,
    speed: omega * r,
    acceleration: omega ** 2 * r,
    centripetalForce: m * omega ** 2 * r,
    droopAngle: (Math.asin(m / M) * 180) / Math.PI,
    timeForTurns: 10 * T,
    tension: M * G,
    periodSquared: T ** 2,
    omegaSquared: omega ** 2,
  };
}

describe('whirling bung by hand: assembly', () => {
  it('starts unassembled at its frame: no desk, the pieces in the cabinets, RUN waits for the string', async () => {
    const { game } = await lab();
    for (const gone of [
      'whirl-desk',
      'whirl-dial-length',
      'whirl-dial-hanging-mass',
      'whirl-dial-bung-mass',
      'whirl-dial-stopwatch',
      'whirl-run',
      'whirl-stop',
      'whirl-reset',
      'whirl-display',
      'whirl-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First thread the string through the tube.');
    expect(v.assembled).toEqual(['frame']);
    // Only what the settings give (r, β, M·g); the times need the stopwatch, the graphs the camera.
    expect([...(v.offered?.results ?? [])]).toEqual(UNTIMED);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'bung40')).toBe(false);
    expect(blocked.at(-1)).toBe('First thread the string through the tube.');
    putDown(game);
    for (const piece of ['string', 'bung40', 'hanger', 'clip', 'stopwatch'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(view(game).assembled).toEqual([
      'frame',
      'string',
      'bung',
      'hanger',
      'clip',
      'stopwatch',
    ]);
    expect(session(game).parameters).toMatchObject({ bungMass: 0.04, hangingMass: 0.1 });
    expect(view(game).runBlock).toBe('Set L first: slide the marker clip along the string.');
    expect(slideClip(game, 0.3)).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(act(game, id('string'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toMatch(/^Take the .+ off it first\.$/);
  });

  it('the bung tied on is m, everything hung on the string is M: only the model’s settings', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['string', 'bung30', 'hanger'] as const)
      expect(fit(game, piece)).toBe(true);
    const p = () => session(game).parameters;
    expect(p()).toMatchObject({ bungMass: 0.03, hangingMass: 0.1 });
    for (const [m, total] of [
      ['mass1', 0.2],
      ['mass2', 0.3],
      ['mass3', 0.4],
    ] as const) {
      expect(fit(game, m), m).toBe(true);
      expect(p().hangingMass, m).toBe(total);
    }
    expect(game.entityStates.get(WHIRL, 'param.hangingMass')).toBe(0.4);
    expect(fit(game, 'bung50')).toBe(false); // one bung on the string's end
    expect(blocked.at(-1)).toBe('Something is already fitted there.');
    putDown(game);
    expect(act(game, id('bung30'), 'detach')).toBe(true);
    putDown(game);
    expect(fit(game, 'bung50')).toBe(true);
    expect(p().bungMass).toBe(0.05);
    expect(act(game, id('mass3'), 'detach')).toBe(true);
    putDown(game);
    expect(p().hangingMass).toBe(0.3);
  });

  it("slides the marker clip to L, snapped to the model's settings; refused while it runs", async () => {
    const { game } = await assembled();
    expect(slideClip(game, 0.26)).toBe(true);
    expect(session(game).parameters.length).toBe(0.25);
    expect(game.entityStates.get(WHIRL, 'param.length')).toBe(0.25);
    expect(slideClip(game, 0.9)).toBe(true); // to the end of its scale
    expect(session(game).parameters.length).toBe(0.4);
    expect(slideClip(game, 0)).toBe(true);
    expect(session(game).parameters.length).toBe(0.2);
    expect(letGo(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(slideClip(game, 0.3)).toBe(false);
    expect(session(game).parameters.length).toBe(0.2);
  });

  // "Draw the hanger down until the marker clip rests just under the tube": the hanger's slide is
  // how far short of there it still is, so it stands that much higher. Its slide went down, so the
  // hand drew it the wrong way: down took it further from the clip's place (e2e, 2026-12-04).
  it('draws the hanger down to bring the clip under the tube', async () => {
    const { game } = await assembled({ atTube: false });
    const y = () => game.world.entity(id('hanger'))!.pose.position[1];
    expect(drawHanger(game, 0.03)).toBe(true);
    const short = y();
    expect(drawHanger(game, 0)).toBe(true);
    expect(short - y()).toBeCloseTo(0.03, 9);
  });

  it("turns the stopwatch through d's settings, round past the last", async () => {
    const { game } = await assembled();
    for (const d of [0.1, 0.2, 0.01]) {
      expect(act(game, id('stopwatch'), 'turn-up')).toBe(true);
      expect(session(game).parameters.stopwatchResolution).toBe(d);
    }
  });

  it('a reading needs its instrument: the times with the stopwatch, the graphs with the camera', async () => {
    const { game } = await assembled();
    expect([...view(game).offered!.results].sort()).toEqual([...TIMED, ...UNTIMED].sort());
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, 'camera')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['angle-time', 'position-time']);
    // The camera stands on the guard rail in its own body, not drawn by the frame.
    expect(game.entityStates.get(id('camera'), 'drawn')).toBe(false);
    expect(act(game, id('stopwatch'), 'detach')).toBe(true);
    putDown(game);
    expect([...view(game).offered!.results]).toEqual(UNTIMED);
    expect(view(game).runBlock).toBe('Put the stopwatch on the base first.');
  });
});

describe('whirling bung by hand: the run', () => {
  it('RUN is letting go of the hanger: the period, ω, r and v of the closed form, as the model', async () => {
    const { game } = await assembled({ bung: 'bung50', masses: 2, L: 0.35 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(session(game).parameters).toEqual({
      length: 0.35,
      hangingMass: 0.3,
      bungMass: 0.05,
      stopwatchResolution: 0.01,
    });
    expect(letGo(game)).toBe(true);
    const run = session(game).run!;
    expect(run.flags).toEqual([]);
    expect(letGo(game)).toBe(false);
    runUntilDone(game);
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    const want = closedForm(0.3, 0.05, 0.35);
    for (const [key, value] of Object.entries(want)) {
      expect(results[key], key).toBeCloseTo(value, 6);
    }
    const theory = run.theory()!;
    for (const r of view(game).definition.results) {
      if (r.theory) expect(results[r.id], r.id).toBeCloseTo(theory[r.theory] ?? NaN, 6);
    }
    expect(game.state.progression.completedExperiments).toContain('circular-motion');
    expect(act(game, id('stopwatch'), 'view-results')).toBe(true);
  });

  it('no RUN button; refused until assembled; catching stops it, steadying resets it', async () => {
    const { game, blocked } = await lab();
    game.events.publish('ExperimentCommand', { stationId: WHIRL, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Hanger.');
    for (const piece of ['string', 'bung40', 'hanger'] as const)
      expect(fit(game, piece)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Clip the marker on the string first.');
    for (const piece of ['clip', 'stopwatch'] as const) expect(fit(game, piece)).toBe(true);
    expect(slideClip(game, 0.3)).toBe(true);
    expect(letGo(game)).toBe(true);
    frames(game, 0.3);
    expect(act(game, id('hanger'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(letGo(game)).toBe(false);
    expect(act(game, id('hanger'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    expect(session(game).history).toHaveLength(2);
  });

  it('the clip not under the tube: the run goes, on the shorter string, noticed and flagged', async () => {
    const { game, notices } = await assembled({ atTube: false });
    expect(view(game).notices).toEqual([NOTICE]);
    // Left as the hanger hangs (its slide's start): the clip that far below the tube's lower end.
    const gap = game.entityStates.get(id('hanger'), 'slide') as number;
    expect(gap).toBeCloseTo(0.03, 12);
    expect(letGo(game)).toBe(true);
    expect(notices).toEqual([NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['clip-at-tube']);
    expect(runCsv(off)).toContain(
      '# Flags: clip-at-tube (adjustments off when it ran; the run went as the apparatus stood',
    );
    // M 0.2 kg, m 0.04 kg, L set 0.30 m, the clip 0.03 m below: L = 0.27 m really.
    // T = 2π√(m·L/(M·g)) = 2π√(0.04 × 0.27 / (0.2 × 9.81)) = 2π√0.0055046 = 0.46617 s.
    const real = closedForm(0.2, 0.04, 0.3 - gap);
    expect(off.results!.period).toBeCloseTo(real.period, 6);
    expect(off.results!.radius).toBeCloseTo(real.radius, 6);
    expect(off.results!.period).toBeCloseTo(0.46617, 4);
    // The theory stays that of L = 0.30 m, so the readings show the clip off.
    const nominal = closedForm(0.2, 0.04, 0.3);
    expect(off.theory()!.period).toBeCloseTo(nominal.period, 6);
    expect(off.results!.period).toBeLessThan(nominal.period);
    act(game, id('hanger'), 'steady');
    expect(drawHanger(game, 0.004)).toBe(true); // within 5 mm
    expect(view(game).notices).toEqual([]);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // Within the tolerance it still stands 4 mm below: L = 0.296 m, no flag.
    expect(on.results!.period).toBeCloseTo(closedForm(0.2, 0.04, 0.296).period, 6);
  });

  it('a clip not squeezed shut holds nothing: RUN is refused with that reason', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['string', 'bung40', 'hanger'] as const)
      expect(fit(game, piece)).toBe(true);
    expect(fit(game, 'clip', false)).toBe(true);
    expect(fit(game, 'stopwatch')).toBe(true);
    expect(slideClip(game, 0.3)).toBe(true);
    expect(drawHanger(game, 0)).toBe(true);
    expect((view(game).notices ?? []).join(' ')).toContain('Squeeze the clip shut on the string');
    expect(letGo(game)).toBe(false);
    expect(session(game).state).not.toBe('running');
    // The station shows the model's own reason for the wrong setup; the column's "still to do"
    // line also names the clip.
    expect(blocked.at(-1)).toBe(
      'The apparatus as it is set up cannot run: Circular motion: the marker clip is not squeezed shut on the string, so it does not hold it: the hanger draws the string down through the tube until the bung is at its top and there is no length L to whirl on; squeeze the clip onto the string',
    );
    putDown(game);
    placePlayer(game, AT_BENCH);
    expect(act(game, id('clip'), 'finish')).toBe(true);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    expect(session(game).history.at(-1)!.flags).toEqual([]);
  });

  it('Continue: the string, the bung, the masses, L and the clip come back as they were', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled(
      { bung: 'bung30', masses: 3, L: 0.2, extra: ['camera'] },
      storage,
    );
    expect(letGo(game)).toBe(true);
    frames(game, 0.2);
    placePlayer(game, AT_BENCH);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(again.stations.activeStation()?.id).toBe(WHIRL);
    const s = session(again);
    expect(s.parameters).toEqual({
      length: 0.2,
      hangingMass: 0.4,
      bungMass: 0.03,
      stopwatchResolution: 0.01,
    });
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'frame',
      'string',
      'bung',
      'hanger',
      'mass',
      'clip',
      'stopwatch',
      'camera',
    ]);
    expect(view(again).notices).toEqual([]);
    expect(again.interaction.perform(id('hanger'), 'release')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});
