import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import { turnHeldTo } from '../../game/fitTesting';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The converging lens by hand in the dark booth (Phase N5): the desk, its three dials, three
// buttons, display and monitor are gone; the object slide, a lens (f on its label) and the white
// screen come from cabinet G (shelf G2, in the booth) and go on the optical bench; the lens is slid
// along the rail to the object distance u and its height screw turned until its centre is on the
// axis (an adjustment: never a gate for RUN, D5); the screen's reading turned to d; readings need
// the screen (Q1); RUN is the bench's lamp switched on, RESET switching it off. The lens formula is
// written out here (1/u + 1/v = 1/f), not taken from the model, whose inputs and results are the
// desk station's.

const H = 1 / 60;
const LAB = 'physics-lab';
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;
const BENCH = at('lens');
/** Before the bench (the booth's front row, re-laid in N5-B). */
const AT_BENCH: Vec3 = [29.5, 0, 5.4];
const PIECES = {
  object: 'lens-object',
  f10: 'lens-lens-f10',
  f15: 'lens-lens-f15',
  f20: 'lens-lens-f20',
  screen: 'lens-screen',
} as const;
type PieceName = keyof typeof PIECES;
type Lens = 'f10' | 'f15' | 'f20';
const CENTRE_NOTICE =
  "The lens is not centred on the bench's axis: it stood above or below it, so the image fell off the screen's centre (its size and its place along the bench are unchanged).";
/** Phase N8d: where each piece's socket is on the bench (its frame, from the centre): the aim. */
const SOCKETS: Record<'object' | 'lens' | 'screen', Vec3> = {
  object: [-0.501, 0.02, 0],
  lens: [-0.2, -0.025, 0], // the lens's mount at its slide's start (0.3 m)
  screen: [0, 0, 0],
};
const socketOf = (piece: PieceName) =>
  piece === 'object' ? 'object' : piece === 'screen' ? 'screen' : 'lens';

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(BENCH);
  if (station?.kind !== 'bench') throw new Error(`${BENCH} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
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

/** The aim on the socket of `piece` on the bench. */
function aimAt(game: Game, piece: PieceName): void {
  const bench = game.world.entity(BENCH)!;
  const turned = rotate(bench.pose.rotation, SOCKETS[socketOf(piece)], [0, 0, 0]);
  lookAt(game, [0, 1, 2].map((i) => (bench.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3);
  game.update(H);
}

/**
 * Takes a piece from cabinet G (or off the floor), carries it to the bench and fits it, aimed at
 * its socket and squared (`quarter` quarter turns from the right way round: 2 is half a turn):
 * true if done.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  const id = at(PIECES[piece]);
  if (game.interaction.heldId === id) {
    // still in hand (a fit refused)
  } else if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5);
    walk(game, [AT_BENCH]);
  } else {
    placePlayer(game, AT_BENCH);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  placePlayer(game, AT_BENCH);
  frames(game, 0.1);
  aimAt(game, piece);
  turnHeldTo(game, BENCH, quarter);
  aimAt(game, piece);
  const done = act(game, BENCH, 'attach');
  frames(game, 0.1);
  return done;
}

const slide = (game: Game, lens: Lens, u: number) =>
  game.stations.slideByHand(at(PIECES[lens]), 'slide', u);
/** The lens's height screw turned down a quarter turn `times` (it starts a full turn high). */
const lower = (game: Game, lens: Lens, times: number) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES[lens]), 'turn-down')).toBe(true);
};
const lamp = (game: Game) => act(game, BENCH, 'trigger');

/** The bench assembled with `lens`, slid to `u`, centred unless asked not to be. */
async function assembled(
  options: { lens?: Lens; u?: number; centred?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const lens = options.lens ?? 'f15';
  for (const piece of ['object', lens, 'screen'] as const) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  expect(slide(booted.game, lens, options.u ?? 0.4)).toBe(true);
  if (options.centred !== false) lower(booted.game, lens, 3);
  placePlayer(booted.game, AT_BENCH);
  return booted;
}

describe('the converging lens by hand', () => {
  it('starts unassembled: no desk, the pieces in cabinet G, RUN waits for the object', async () => {
    const { game } = await lab();
    for (const gone of [
      'lens-desk',
      'lens-dial-focal',
      'lens-dial-object',
      'lens-dial-resolution',
      'lens-run',
      'lens-stop',
      'lens-reset',
      'lens-display',
      'lens-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe("First push the object slide in at the bench's 0 mark.");
    expect(v.assembled).toEqual(['bench']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect(game.entityStates.get(BENCH, 'trigger')).toBe('run');
    for (const placement of Object.values(PIECES)) {
      expect(game.stock.isStored(at(placement)), placement).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, placement).toBe('G2');
    }
  });

  it('fits the pieces; the lens sets f from its label, waits to be slid to u; the screen reads', async () => {
    const { game, blocked } = await lab();
    for (const piece of ['object', 'f20', 'screen'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    expect(session(game).parameters.focalLength).toBe(0.2);
    expect(view(game).runBlock).toBe('Slide the lens to the object distance u first.');
    expect(lamp(game)).toBe(false);
    expect(blocked.at(-1)).toBe('Slide the lens to the object distance u first.');
    // Slid by hand: snapped to the model's settings of u (0.08, 0.25, 0.30, 0.40, 0.60 m).
    expect(slide(game, 'f20', 0.43)).toBe(true);
    expect(session(game).parameters.objectDistance).toBe(0.4);
    expect(view(game).pose.piece?.('lens').slide).toBe(0.4);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([CENTRE_NOTICE]); // a full turn above the axis as fitted
    expect([...view(game).offered!.results]).toEqual(
      expect.arrayContaining(['imageDistance', 'focalLength', 'magnification', 'screenDistance']),
    );
    expect(act(game, at(PIECES.screen), 'turn-up')).toBe(true); // the screen's reading: 2 mm
    expect(session(game).parameters.resolution).toBe(0.002);
    lower(game, 'f20', 3);
    expect(view(game).notices).toEqual([]);
    expect(view(game).pose.piece?.('lens').turn).toBe(90);
  });

  it('RUN is the lamp switched on: the screen stops at v = 1/(1/f − 1/u); RESET switches it off', async () => {
    const { game } = await assembled({ lens: 'f15', u: 0.4 });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(lamp(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ focalLength: 0.15, objectDistance: 0.4, resolution: 0.001 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.screenDistance).toBe(run.value('screenDistance'));
    }
    const [f, u] = [0.15, 0.4];
    const v = 1 / (1 / f - 1 / u); // 0.24 m
    const r = completed[0]!.results;
    expect(r.imageDistance).toBeCloseTo(v, 9);
    expect(r.screenDistance).toBeCloseTo(v, 9); // the screen stops where the image is sharp
    expect(r.sharp).toBe(1);
    expect(r.magnification).toBeCloseTo(-v / u, 9);
    expect(r.focalLength).toBeCloseTo(f, 9);
    const record = session(game).history[0]!;
    const read = readings(record.definition, record);
    expect(read.map((x) => [x.result, x.text])).toEqual([['screenDistance', '0.240']]);
    expect(game.entityStates.get(BENCH, 'trigger')).toBe('reset');
    expect(act(game, at(PIECES.screen), 'view-results')).toBe(true);
    // RESET: the lamp switched off, the screen back; the record kept.
    expect(lamp(game)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(1);
    expect(game.entityStates.get(BENCH, 'trigger')).toBe('run');
    expect(view(game).checklist.map((s) => s.done)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it('the object inside f: no sharp image on the bench — the screen goes to the end', async () => {
    const { game } = await assembled({ lens: 'f10', u: 0.08 });
    expect(session(game).parameters).toMatchObject({ focalLength: 0.1, objectDistance: 0.08 });
    expect(lamp(game)).toBe(true);
    runUntilDone(game);
    const r = session(game).history.at(-1)!.results!;
    expect(r.sharp).toBe(0);
    expect(r.imageDistance).toBeCloseTo(1 / (1 / 0.1 - 1 / 0.08), 9); // −0.4 m: virtual
    expect(r.screenDistance).toBeCloseTo(1 - 0.08, 9); // the bench's end
  });

  it('the lens off the axis runs as it stands (Phase N8d): the image falls off the screen’s centre, said and flagged (D5)', async () => {
    const off = await assembled({ centred: false }); // a full turn high: 2 mm (0.5 mm a quarter turn)
    expect(lamp(off.game)).toBe(true);
    expect(off.notices).toEqual([CENTRE_NOTICE]);
    expect(session(off.game).run!.inputs.lensHeight).toBeCloseTo(0.002, 9);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['centre']);
    expect(runCsv(flagged)).toContain('# Flags: centre');
    off.game.dispose();
    const on = await assembled(); // within a quarter turn: 0.5 mm, which still counts
    expect(lamp(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // f = 0.15 m, u = 0.4 m: v = 0.24 m. The foot of the image lands δ(1 + v/u) = 1.6·δ above the
    // axis: 3.2 mm for 2 mm high, 0.8 mm for 0.5 mm. Nothing else moves: the same v, f, k.
    expect(flagged.results!.imageFoot).toBeCloseTo(0.0032, 9);
    expect(clean.results!.imageFoot).toBeCloseTo(0.0008, 9);
    expect(flagged.theory()?.imageFootHeight).toBe(0);
    const { imageFoot: a, ...rest } = flagged.results!;
    const { imageFoot: b, ...others } = clean.results!;
    expect(rest).toEqual(others);
    expect(a).toBeGreaterThan(b!);
  });

  it('the object slide back to front: the arrow is 3 mm farther than u says, f is read low', async () => {
    const { game, notices } = await lab();
    expect(fit(game, 'object', 2)).toBe(true); // half a turn: it goes in, wrongly
    expect(game.entityStates.get(at(PIECES.object), 'fit')).toBe('turned');
    expect(fit(game, 'f15')).toBe(true);
    expect(fit(game, 'screen')).toBe(true);
    expect(slide(game, 'f15', 0.4)).toBe(true);
    lower(game, 'f15', 4);
    expect(view(game).notices).toEqual(['The Object slide (arrow) is fitted the wrong way round.']);
    expect(lamp(game)).toBe(true);
    expect(notices).toContain('The Object slide (arrow) is fitted the wrong way round.');
    expect(session(game).run!.inputs.objectShift).toBe(0.003);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['object:turned']);
    // u = 0.400 on the scale but 0.403 m really: v = 0.15·0.403/0.253 = 0.23893 m; the student
    // reads u = 0.4, v = 0.23893 and works f = 0.4·0.23893/0.63893 = 0.14958 m (0.3 % low).
    const v = (0.15 * 0.403) / (0.403 - 0.15);
    expect(record.results!.imageDistance).toBeCloseTo(v, 9);
    expect(record.results!.imageDistance).toBeCloseTo(0.23893, 5);
    expect(record.results!.focalLength).toBeCloseTo((0.4 * v) / (0.4 + v), 9);
    expect(record.results!.focalLength).toBeCloseTo(0.14958, 5);
    expect(record.results!.magnification).toBeCloseTo(-v / 0.403, 9);
    expect(record.theory()?.imageDistance).toBeCloseTo(0.24, 9); // the law at u = 0.400
    // Put in the right way round it is 0.24 m and f = 0.15 m again.
    expect(lamp(game)).toBe(true); // RESET: the lamp off, the screen back
    expect(act(game, at(PIECES.object), 'detach')).toBe(true);
    expect(fit(game, 'object')).toBe(true);
    expect(view(game).notices).toEqual([]);
    expect(lamp(game)).toBe(true);
    runUntilDone(game);
    const right = session(game).history.at(-1)!;
    expect(right.flags).toEqual([]);
    expect(right.results!.focalLength).toBeCloseTo(0.15, 9);
  });

  it('the screen back to front: its index is 3 mm short of the card, v is read low', async () => {
    const { game } = await lab();
    expect(fit(game, 'object')).toBe(true);
    expect(fit(game, 'f15')).toBe(true);
    expect(fit(game, 'screen', 2)).toBe(true);
    expect(game.entityStates.get(at(PIECES.screen), 'fit')).toBe('turned');
    expect(slide(game, 'f15', 0.4)).toBe(true);
    lower(game, 'f15', 4);
    expect(view(game).notices).toEqual([
      'The White screen on a rider is fitted the wrong way round.',
    ]);
    expect(lamp(game)).toBe(true);
    expect(session(game).run!.inputs.screenIndex).toBe(-0.003);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['screen:turned']);
    // The card stops at v = 0.24 m, the index reads 0.237: f = 0.4·0.237/0.637 = 0.14882 m.
    expect(record.results!.screenDistance).toBeCloseTo(0.24, 9);
    expect(record.results!.imageDistance).toBeCloseTo(0.237, 9);
    expect(record.results!.focalLength).toBeCloseTo((0.4 * 0.237) / (0.4 + 0.237), 9);
    expect(record.results!.focalLength).toBeCloseTo(0.14882, 5);
    expect(record.results!.magnification).toBeCloseTo(-0.6, 9); // the image itself is not changed
  });

  it('a quarter turn of the lens is refused, a half turn is no mistake (it stands the same either way)', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'object')).toBe(true);
    expect(fit(game, 'f15', 1)).toBe(false);
    expect(blocked.at(-1)).toContain('does not go in');
    expect(fit(game, 'f15', 2)).toBe(true);
    expect(game.entityStates.get(at(PIECES.f15), 'fit')).toBe('');
  });

  it('keeps its assembly in the save: Continue brings back the lens at u, centred', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ lens: 'f20', u: 0.6 }, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ focalLength: 0.2, objectDistance: 0.6 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]);
    placePlayer(again, AT_BENCH);
    frames(again, 0.1);
    expect(again.stations.activeStation()?.id).toBe(BENCH);
  });
});
