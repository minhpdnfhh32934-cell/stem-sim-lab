import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The moment of a force by hand (Phase N3): the lever's pieces taken from the hall's cabinets and
// carried to its bench — the bar hung on the pivot, its balancing nut screwed on and turned until
// the empty bar rests level (an adjustment: never a gate for RUN, D5), a 50 g hanger either side
// with 50 g slotted masses added up (m1, m2), each hanger slid along the bar to its distance (d1,
// d2); RUN by letting go of the bar held level. The model, its inputs and its results are those of
// the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const at = (id: string) => `${LAB}/${id}`;
const LEVER = at('lever');
const G = 9.81;
/** Where the desk stood, north of the bench, facing it. */
const AT_BENCH: Vec3 = [17, 0, -5.1];
const PIECES = {
  bar: 'lever-bar',
  nut: 'lever-nut',
  hangerLeft: 'lever-hanger-left',
  massLeft1: 'lever-mass-left-1',
  massLeft2: 'lever-mass-left-2',
  massLeft3: 'lever-mass-left-3',
  hangerRight: 'lever-hanger-right',
  massRight1: 'lever-mass-right-1',
  massRight2: 'lever-mass-right-2',
  massRight3: 'lever-mass-right-3',
  sensor: 'lever-rotary-sensor',
} as const;
type PieceName = keyof typeof PIECES;
const SHELVES: Record<PieceName, string> = {
  bar: 'C3',
  nut: 'C3',
  hangerLeft: 'B4',
  massLeft1: 'B4',
  massLeft2: 'B4',
  massLeft3: 'B4',
  hangerRight: 'B4',
  massRight1: 'B4',
  massRight2: 'B4',
  massRight3: 'B4',
  sensor: 'A3',
};
const ASSEMBLY: readonly PieceName[] = ['bar', 'nut', 'hangerLeft', 'hangerRight'];
const NOTICE =
  "The lever was not balanced empty: the bar's own weight turns it, and the run went with that moment added to the hung masses'. The thread moves the nut about 2 mm per turn, so each degree it is off moves the moment by 1.09 µN·m (a 20 g nut, g = 9.81 m/s²).";

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(LEVER);
  if (station?.kind !== 'bench') throw new Error(`${LEVER} is not a bench station`);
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
  basesAsBefore(booted.game); // its base where it stood before Phase N7a
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** From before a north wall's cabinet: straight out, clear of open doors, then to the bench. */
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

/** Phase N8d: the sockets the fitted-in-detail pieces go on, by holder: [holder, mount]. */
const DETAILED: Partial<Record<PieceName, readonly [PieceName | 'pivot', string]>> = {
  bar: ['pivot', 'bar'],
  nut: ['bar', 'nut'],
  hangerLeft: ['bar', 'left'],
  hangerRight: ['bar', 'right'],
};
const holderId = (holder: PieceName | 'pivot') => (holder === 'pivot' ? LEVER : id(holder));

/**
 * Takes a piece and fits it: a piece fitted in detail is aimed at its socket (`socket` another one
 * of the same holder: the bar's other hole) and squared (`quarter` quarter turns from square).
 */
function fit(
  game: Game,
  piece: PieceName,
  options: { socket?: string | undefined; quarter?: number } = {},
) {
  take(game, piece);
  const detailed = DETAILED[piece];
  if (detailed) {
    const holder = holderId(detailed[0]);
    const socket = options.socket ?? detailed[1];
    aimAtMount(game, holder, socket);
    turnHeldTo(game, holder, options.quarter ?? 0);
    aimAtMount(game, holder, socket);
  }
  const done = act(game, LEVER, 'attach');
  frames(game, 0.1);
  return done;
}

function putDown(game: Game): void {
  game.interaction.drop();
  frames(game, 0.5);
}

const slide = (game: Game, piece: 'hangerLeft' | 'hangerRight', d: number) =>
  game.stations.slideByHand(id(piece), 'slide', d);
const letGo = (game: Game) => act(game, id('bar'), 'release');

/** The empty bar balanced: its nut starts three quarter turns off. */
function balance(game: Game): void {
  for (let i = 0; i < 3; i++) expect(act(game, id('nut'), 'turn-down')).toBe(true);
}

/** Bar, nut, both hangers (and the masses asked), the distances slid, balanced unless asked not. */
async function assembled(
  options: {
    left?: number;
    right?: number;
    d1?: number;
    d2?: number;
    balanced?: boolean;
    extra?: readonly PieceName[];
    /** The pivot's socket the bar is hung on (Phase N8d): the other hole, 5 cm off its middle. */
    barAt?: string;
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const { game } = booted;
  for (const piece of ASSEMBLY) {
    const hole = piece === 'bar' ? options.barAt : undefined;
    expect(fit(game, piece, { socket: hole }), piece).toBe(true);
  }
  if (options.balanced !== false) balance(game);
  const lefts = ['massLeft1', 'massLeft2', 'massLeft3'] as const;
  const rights = ['massRight1', 'massRight2', 'massRight3'] as const;
  for (const m of lefts.slice(0, options.left ?? 1)) expect(fit(game, m), m).toBe(true);
  for (const m of rights.slice(0, options.right ?? 0)) expect(fit(game, m), m).toBe(true);
  for (const piece of options.extra ?? []) expect(fit(game, piece), piece).toBe(true);
  expect(slide(game, 'hangerLeft', options.d1 ?? 0.15)).toBe(true);
  expect(slide(game, 'hangerRight', options.d2 ?? 0.25)).toBe(true);
  placePlayer(game, AT_BENCH);
  return booted;
}

describe('lever by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the bar', async () => {
    const { game } = await lab();
    for (const gone of [
      'lever-desk',
      'lever-dial-mass1',
      'lever-dial-distance1',
      'lever-dial-mass2',
      'lever-dial-distance2',
      'lever-run',
      'lever-stop',
      'lever-reset',
      'lever-display',
      'lever-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First hang the lever bar on the pivot.');
    expect(v.assembled).toEqual(['pivot']);
    // The moments come from the masses and distances themselves; where the bar rests is read on
    // the post's own pointer; its tilt over time needs the rotary sensor.
    expect([...(v.offered?.results ?? [])]).toEqual([
      'moment1',
      'moment2',
      'netMoment',
      'restingSide',
    ]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(SHELVES[name]);
    }
  });

  it('fits each piece where its step puts it; out of order it is refused with the reason', async () => {
    const { game, blocked } = await lab();
    // Out of order: the bar is not on the pivot yet, so there is no socket to aim at.
    take(game, 'hangerLeft');
    expect(act(game, LEVER, 'attach')).toBe(false);
    expect(blocked.at(-1)).toBe('First hang the lever bar on the pivot.');
    putDown(game);
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    expect(view(game).assembled).toEqual(['pivot', 'bar', 'nut', 'hanger-left', 'hanger-right']);
    // Each hanger is itself 50 g: m1 = m2 = 50 g with nothing on them.
    expect(session(game).parameters).toMatchObject({ mass1: 0.05, mass2: 0.05 });
    // Each hanger went on its own side, where it was slid from: d1 0.15 m, d2 0.25 m.
    expect(game.entityStates.get(id('hangerLeft'), 'mount')).toBe(`${id('bar')}/left`);
    expect(game.entityStates.get(id('hangerRight'), 'mount')).toBe(`${id('bar')}/right`);
    expect(view(game).runBlock).toBe('Set d1 first: slide the left hanger along the bar.');
    expect(act(game, id('bar'), 'detach')).toBe(false);
    expect(blocked.at(-1)).toMatch(/^Take the .+ off it first\.$/);
    expect(act(game, id('hangerRight'), 'detach')).toBe(true);
    frames(game, 0.1);
    expect(game.interaction.heldId).toBe(id('hangerRight'));
    expect(game.entityStates.get(LEVER, 'setup.hanger-right')).toBe(false);
  });

  it('adds up what hangs on each side: the model takes only its settings', async () => {
    const { game } = await lab();
    for (const piece of ASSEMBLY) expect(fit(game, piece)).toBe(true);
    const p = () => session(game).parameters;
    for (const [m, total] of [
      ['massLeft1', 0.1],
      ['massLeft2', 0.15],
      ['massLeft3', 0.2],
    ] as const) {
      expect(fit(game, m), m).toBe(true);
      expect(p().mass1, m).toBe(total);
    }
    expect(fit(game, 'massRight1')).toBe(true);
    expect(p()).toMatchObject({ mass1: 0.2, mass2: 0.1 });
    expect(game.entityStates.get(LEVER, 'param.mass2')).toBe(0.1);
    expect(act(game, id('massLeft3'), 'detach')).toBe(true);
    putDown(game);
    expect(p().mass1).toBe(0.15);
    // A hanger with masses on it comes off only after them.
    expect(act(game, id('hangerRight'), 'detach')).toBe(false);
  });

  it("slides each hanger along the bar to its distance, snapped to the model's presets; refused while it runs", async () => {
    const { game } = await assembled();
    expect(slide(game, 'hangerLeft', 0.21)).toBe(true);
    expect(session(game).parameters.distance1).toBe(0.2);
    expect(slide(game, 'hangerRight', 0.9)).toBe(true); // past the bar's end: the last hole
    expect(session(game).parameters.distance2).toBe(0.3);
    expect(slide(game, 'hangerLeft', 0.01)).toBe(true);
    expect(session(game).parameters.distance1).toBe(0.05);
    expect(game.entityStates.get(LEVER, 'param.distance1')).toBe(0.05);
    expect(letGo(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(slide(game, 'hangerLeft', 0.15)).toBe(false);
    expect(session(game).parameters.distance1).toBe(0.05);
  });

  it('a reading needs its instrument: the tilt over time with the rotary sensor', async () => {
    const { game } = await assembled();
    expect([...view(game).offered!.graphs]).toEqual([]);
    expect(fit(game, 'sensor')).toBe(true);
    expect([...view(game).offered!.graphs]).toEqual(['tilt-time']);
    expect([...view(game).offered!.measurements]).toContain('tilt');
  });
});

describe('lever by hand: the run', () => {
  it('RUN is letting go of the bar held level: the moments as written out, the bar where they turn it', async () => {
    const { game } = await assembled({ left: 1, right: 0, d1: 0.15, d2: 0.25 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(view(game).runBlock).toBeNull();
    expect(session(game).parameters).toEqual({
      mass1: 0.1,
      distance1: 0.15,
      mass2: 0.05,
      distance2: 0.25,
    });
    expect(letGo(game)).toBe(true);
    const run = session(game).run!;
    expect(run.flags).toEqual([]);
    runUntilDone(game);
    expect(completed).toHaveLength(1);
    const { results } = completed[0]!;
    expect(results.moment1).toBeCloseTo(0.1 * G * 0.15, 12);
    expect(results.moment2).toBeCloseTo(0.05 * G * 0.25, 12);
    expect(results.netMoment).toBeCloseTo(0.05 * G * 0.25 - 0.1 * G * 0.15, 12);
    expect(results.restingSide).toBe(-1); // the larger moment, left: left end down on its stop
    const theory = run.theory()!;
    for (const r of view(game).definition.results) {
      if (r.theory) expect(results[r.id], r.id).toBeCloseTo(theory[r.theory] ?? NaN, 9);
    }
    expect(game.state.progression.completedExperiments).toContain('moment-of-force');
  });

  it('balances when m1·d1 = m2·d2 by hand: the right hanger slid out to 30 cm', async () => {
    const { game } = await assembled({ left: 1, right: 0, d1: 0.15, d2: 0.3 });
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const results = session(game).history.at(-1)!.results!;
    expect(results.netMoment).toBeCloseTo(0, 12);
    expect(results.restingSide).toBe(0);
  });

  it('takes d1 where the left hanger stands when it is held and let go without a slide', async () => {
    const { game } = await lab();
    for (const piece of ASSEMBLY) expect(fit(game, piece), piece).toBe(true);
    expect(view(game).runBlock).toBe('Set d1 first: slide the left hanger along the bar.');
    // The left button on the hanger (HandleSystem), let go at once: d1 is set where it stands.
    placePlayer(game, AT_BENCH);
    const hanger = game.world.entity(id('hangerLeft'))!.pose.position;
    lookAt(game, [hanger[0], hanger[1], hanger[2]]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(id('hangerLeft'));
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: id('hangerLeft'), handleId: 'slide' });
    game.input.release('throw');
    frames(game, H);
    expect(game.handles.sliding).toBeNull();
    expect(session(game).parameters.distance1).toBe(0.15);
    expect(view(game).runBlock).toBe('Set d2 first: slide the right hanger along the bar.');
  });

  it('no RUN button; refused until assembled; catching stops it, steadying resets it', async () => {
    const { game, blocked } = await lab();
    game.events.publish('ExperimentCommand', { stationId: LEVER, command: 'run' });
    expect(blocked.at(-1)).toBe('This run starts when you let go of the Lever bar.');
    for (const piece of ['bar', 'nut', 'hangerLeft'] as const) expect(fit(game, piece)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Set d1 first: slide the left hanger along the bar.');
    expect(slide(game, 'hangerLeft', 0.1)).toBe(true);
    expect(letGo(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Hang a hanger right of the pivot first.');
    expect(fit(game, 'hangerRight')).toBe(true);
    expect(slide(game, 'hangerRight', 0.3)).toBe(true);
    expect(letGo(game)).toBe(true);
    frames(game, 0.1);
    expect(act(game, id('bar'), 'catch')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(letGo(game)).toBe(false); // steadied first
    expect(act(game, id('bar'), 'steady')).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    expect(session(game).history).toHaveLength(2);
  });

  it('adjustments never stop RUN: the empty bar unbalanced, the run goes, noticed and flagged', async () => {
    const { game, notices } = await assembled({ balanced: false });
    expect(view(game).notices).toEqual([NOTICE]);
    expect(letGo(game)).toBe(true);
    expect(notices).toEqual([NOTICE]);
    runUntilDone(game);
    const off = session(game).history.at(-1)!;
    expect(off.flags).toEqual(['balance']);
    expect(runCsv(off)).toContain(
      '# Flags: balance (adjustments off when it ran; the run went as the apparatus stood: each notice says how)',
    );
    act(game, id('bar'), 'steady');
    balance(game);
    expect(view(game).notices).toEqual([]);
    expect(letGo(game)).toBe(true);
    runUntilDone(game);
    const on = session(game).history.at(-1)!;
    expect(on.flags).toEqual([]);
    // The nut left 270° off (a 2 mm pitch, a 20 g nut: 1.09 µN·m per °) leaves the empty bar a
    // moment 270 · 1.09e-6 = 2.943e-4 N·m, right end down, on top of the masses' (hand: M1 =
    // 0.1·9.81·0.15 = 0.14715, M2 = 0.05·9.81·0.25 = 0.122625, M2 − M1 = −0.024525 N·m).
    expect(on.results?.netMoment).toBeCloseTo(-0.024525, 12);
    expect(off.results?.netMoment).toBeCloseTo(-0.024525 + 2.943e-4, 12);
    // The weights' own moments are the masses' as hung: unchanged by the nut.
    expect(off.results?.moment1).toBeCloseTo(on.results?.moment1 ?? NaN, 12);
    expect(off.results?.moment2).toBeCloseTo(on.results?.moment2 ?? NaN, 12);
  });

  it('the bar hung by the wrong hole runs wrong: the arms shift and its own weight turns it', async () => {
    const { game, notices } = await assembled({ barAt: 'bar-hole', d1: 0.15, d2: 0.25 });
    // The rig draws the bar where it hangs: off centre (PieceState.mistaken).
    expect(view(game).pose.piece?.('bar').mistaken).toBe(true);
    expect(view(game).pose.piece?.('nut').mistaken).toBe(false);
    expect(letGo(game)).toBe(true);
    expect(
      notices.some((n) => /fitted in the wrong place/.test(n)),
      notices.join('|'),
    ).toBe(true);
    runUntilDone(game);
    const wrong = session(game).history.at(-1)!;
    expect(wrong.flags).toEqual(['bar:place']);
    expect(runCsv(wrong)).toContain('# Flag bar:place: the bar was fitted in the wrong place');
    // The bar's middle 5 cm right of the pivot (e = 0.05): the masses hang at 0.15 − 0.05 = 0.10 m
    // and 0.25 + 0.05 = 0.30 m from it. M1 = 0.1·9.81·0.10 = 0.0981, M2 = 0.05·9.81·0.30 = 0.14715,
    // the bar's own 0.25 kg: 0.25·9.81·0.05 = 0.122625; whole moment 0.14715 − 0.0981 + 0.122625 =
    // 0.171675 N·m, the right end down (by the marks the masses alone would turn it left).
    expect(wrong.results?.moment1).toBeCloseTo(0.0981, 12);
    expect(wrong.results?.moment2).toBeCloseTo(0.14715, 12);
    expect(wrong.results?.netMoment).toBeCloseTo(0.171675, 12);
    expect(wrong.results?.restingSide).toBe(1);
  });

  it('the bar hung the right way on its middle hole is flagged by nothing; half turned it does not go in', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'bar', { quarter: 2 })).toBe(false);
    expect(blocked.length).toBeGreaterThan(0);
    putDown(game);
    expect(fit(game, 'bar')).toBe(true);
    expect(view(game).assembled).toEqual(['pivot', 'bar']);
  });

  it('Continue: the bar, its masses and distances come back as they were, runs do not', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ left: 2, right: 1, d1: 0.1, d2: 0.2 }, storage);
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
    expect(again.stations.activeStation()?.id).toBe(LEVER);
    const s = session(again);
    expect(s.parameters).toEqual({ mass1: 0.15, distance1: 0.1, mass2: 0.1, distance2: 0.2 });
    expect(s.run).toBeNull();
    expect(view(again).assembled).toEqual([
      'pivot',
      'bar',
      'nut',
      'hanger-left',
      'mass-left',
      'hanger-right',
      'mass-right',
    ]);
    expect(view(again).notices).toEqual([]);
    expect(again.interaction.perform(id('bar'), 'release')).toBe(true);
    expect(session(again).state).toBe('running');
  });
});
