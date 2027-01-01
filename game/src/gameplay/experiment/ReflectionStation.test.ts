import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import { readings } from '../../simulation/measurement';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Reflection by hand in the dark booth (Phase N5): the desk, its three dials, three buttons,
// display and monitor are gone; the protractor disc, the plane mirror on its turntable and the ray
// box come from cabinet G (shelf G1, in the booth); the mirror slid until its face lies on the
// disc's 90°–90° line (an adjustment: never a gate for RUN, D5); θ by turning the ray box's stop,
// α by turning the mirror's turntable, d by the disc's reading ring; readings need the disc (Q1);
// RUN is the ray box switched on. The law of reflection is written out here (i = i′ = θ + α,
// φ = θ + 2α), not taken from the model, whose inputs and results are the desk station's.

const H = 1 / 60;
const LAB = 'physics-lab';
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;
const BOARD = at('mirror');
/** Before the board, nearer it than Charles's law's desk behind (the booth's front row). */
const AT_BOARD: Vec3 = [27, 0, 5.5];
const PIECES = {
  disc: 'mirror-disc',
  mirror: 'mirror-mirror',
  box: 'mirror-ray-box',
} as const;
type PieceName = keyof typeof PIECES;
const ALIGN_NOTICE =
  "The mirror's face is not on the disc's 90°–90° line: the ray met it off the centre and the reflected ray left beside the centre, so the reflected angle read on the disc is not the angle it makes with the normal.";
const DEG = Math.PI / 180;
/** Phase N8d: each piece's socket on the board (the fit aims at it and squares the piece). */
const SOCKETS: Record<PieceName, string> = { disc: 'disc', mirror: 'mirror', box: 'ray-box' };

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(BOARD);
  if (station?.kind !== 'bench') throw new Error(`${BOARD} is not a bench station`);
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

/**
 * The aim on the socket of `piece`: its mount's centre, except the disc, whose centre lies under
 * the mirror's socket (the aim would meet the mirror's): a point of the disc clear of the mirror.
 */
function aimAt(game: Game, piece: PieceName): void {
  if (piece !== 'disc') {
    aimAtMount(game, BOARD, SOCKETS[piece]);
    return;
  }
  const board = game.world.entity(BOARD)!;
  const turned = rotate(board.pose.rotation, [0.08, -0.021, 0], [0, 0, 0]);
  lookAt(game, [0, 1, 2].map((i) => (board.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3);
  game.update(H);
}

/**
 * Takes a piece from cabinet G (or off the floor), carries it to the board and fits it, aimed at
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
    walk(game, [AT_BOARD]);
  } else {
    placePlayer(game, AT_BOARD);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  placePlayer(game, AT_BOARD);
  frames(game, 0.1);
  aimAt(game, piece);
  turnHeldTo(game, BOARD, quarter);
  aimAt(game, piece);
  const done = act(game, BOARD, 'attach');
  frames(game, 0.1);
  return done;
}

const align = (game: Game, value = 0) =>
  game.stations.slideByHand(at(PIECES.mirror), 'slide', value);
const turn = (game: Game, piece: PieceName, times = 1) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES[piece]), 'turn-up')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.box), 'switch-on');

async function assembled(options: { aligned?: boolean } = {}, storage?: MemorySaveStorage) {
  const booted = await lab(storage);
  for (const piece of ['disc', 'mirror', 'box'] as const) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.aligned !== false) expect(align(booted.game)).toBe(true);
  placePlayer(booted.game, AT_BOARD);
  return booted;
}

describe('reflection by hand', () => {
  it('starts unassembled: no desk, the pieces in cabinet G (the ray box shared with refraction)', async () => {
    const { game } = await lab();
    for (const gone of [
      'mirror-desk',
      'mirror-dial-angle',
      'mirror-dial-mirror',
      'mirror-dial-resolution',
      'mirror-run',
      'mirror-stop',
      'mirror-reset',
      'mirror-display',
      'mirror-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First lay the protractor disc on the board.');
    expect(v.assembled).toEqual(['board']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    for (const placement of Object.values(PIECES)) {
      expect(game.stock.slotOf(at(placement))?.shelf.id, placement).toBe('G1');
    }
    // Interchangeable: one slot of ray boxes, the refraction board's and the mirror board's.
    const slot = game.stock.slotOf(at(PIECES.box))!;
    expect(slot.pieces.map((p) => p.entityId)).toEqual([
      at('refraction-ray-box'),
      at('mirror-ray-box'),
    ]);
  });

  it('fits the pieces; the mirror waits on the 90°–90° line; the ray box is RUN', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'mirror')).toBe(false);
    expect(blocked.at(-1)).toBe('First lay the protractor disc on the board.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'disc')).toBe(true);
    expect(fit(game, 'mirror')).toBe(true);
    expect(view(game).runBlock).toBe("Stand the ray box at the disc's 0° mark first.");
    expect(fit(game, 'box')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).notices).toEqual([ALIGN_NOTICE]);
    expect(view(game).pose.piece?.('mirror').slide).toBeCloseTo(0.005, 12);
    expect(game.entityStates.get(at(PIECES.box), 'power')).toBe('off');
    expect([...view(game).offered!.results]).toEqual([
      'incidence',
      'reflection',
      'between',
      'reflected',
    ]);
  });

  it('θ by the ray box’s stop, α by the turntable, d by the disc’s ring: their presets only', async () => {
    const { game } = await assembled();
    const stops: number[] = [];
    for (let i = 0; i < 4; i++) {
      turn(game, 'box');
      stops.push(session(game).parameters.rayAngle!);
    }
    expect(stops).toEqual([45, 60, 15, 30]);
    const turns: number[] = [];
    for (let i = 0; i < 4; i++) {
      turn(game, 'mirror');
      turns.push(session(game).parameters.mirrorTurn!);
    }
    expect(turns).toEqual([5, 10, 15, 0]);
    turn(game, 'disc');
    expect(session(game).parameters.resolution).toBe(2);
  });

  it('RUN is the ray box switched on: i′ = i, the rays 2i apart; turned by α, φ moves 2α', async () => {
    const { game } = await assembled();
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    turn(game, 'box'); // θ 45°
    expect(switchOn(game)).toBe(true);
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      rayAngle: 45,
      mirrorTurn: 0,
      resolution: 1,
      sweepRate: 10,
      mirrorOffset: 0, // Phase N8d: the setup inputs, as it should be
      mirrorGlass: 0,
      rayAway: 0,
    });
    const pose = view(game).pose;
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.rayBox).toBe(run.value('rayBox'));
    }
    let r = completed[0]!.results;
    expect(r.incidence).toBeCloseTo(45, 9);
    expect(r.reflection).toBeCloseTo(45, 9);
    expect(r.between).toBeCloseTo(90, 9);
    expect(r.reflected).toBeCloseTo(45, 9);
    const read = readings(session(game).history[0]!.definition, session(game).history[0]!);
    expect(read.map((x) => [x.result, x.text])).toEqual([
      ['incidence', '45'],
      ['reflection', '45'],
      ['reflected', '45'],
    ]);
    expect(act(game, at(PIECES.disc), 'view-results')).toBe(true);
    // The mirror turned by 10° (keeping θ): i = θ + α, φ = θ + 2α.
    turn(game, 'mirror', 2);
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    r = completed[1]!.results;
    expect(r.incidence).toBeCloseTo(55, 9);
    expect(r.reflection).toBeCloseTo(55, 9);
    expect(r.reflected).toBeCloseTo(65, 9);
    expect(session(game).history).toHaveLength(2);
    // The second run's results are read too: those of the first do not count for it.
    expect(act(game, at(PIECES.disc), 'view-results')).toBe(true);
    // Every step of the checklist ticked from what the hands did, but reading the board.
    expect(
      view(game)
        .checklist.filter((s) => !s.done)
        .map((s) => s.instruction),
    ).toEqual(['Read the reflection instructions on the board.']);
  });

  /** Reflected angle read at the disc's rim (°) for a mirror d off the line, the ray at i (°). */
  const offsetReading = (iDeg: number, d: number) => {
    const i = iDeg * DEG;
    const s = -2 * d * Math.cos(i) + Math.sqrt(0.13 ** 2 - 4 * d * d * Math.sin(i) ** 2);
    return Math.atan2(s * Math.sin(i), 2 * d + s * Math.cos(i)) / DEG;
  };

  it('the mirror off its line runs as it stands (Phase N8d): the reflected angle read is off, said and flagged (D5)', async () => {
    const off = await assembled({ aligned: false }); // 5 mm off as set down, θ 30°, α 0
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([ALIGN_NOTICE]);
    expect(session(off.game).run!.inputs.mirrorOffset).toBeCloseTo(0.005, 12);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['align']);
    expect(runCsv(flagged)).toContain('# Flags: align');
    off.game.dispose();
    const on = await assembled();
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // The ray still meets the mirror at 30° whichever way; what the disc reads at the rim is not
    // the same: 5 mm in front, the reflected ray leaves 2d·sin i = 5 mm beside the centre and
    // is read at 27.80° (s = 0.12124 m, atan(0.06062/0.115)).
    expect(clean.results!.incidence).toBeCloseTo(30, 9);
    expect(clean.results!.reflection).toBeCloseTo(30, 9);
    expect(flagged.results!.incidence).toBeCloseTo(30, 9);
    expect(flagged.results!.reflection).toBeCloseTo(offsetReading(30, 0.005), 9);
    expect(flagged.results!.reflection).toBeCloseTo(27.8, 1);
    expect(flagged.theory()?.reflectionDeg).toBeCloseTo(30, 9); // the law for a mirror on the line
    // Within 1 mm (the standard) it is done and unflagged, but the residual still counts: 0.6 mm.
    const near = await assembled({ aligned: false });
    expect(align(near.game, -0.0006)).toBe(true);
    expect(view(near.game).notices).toEqual([]);
    expect(switchOn(near.game)).toBe(true);
    runUntilDone(near.game);
    const residual = session(near.game).history.at(-1)!;
    expect(residual.flags).toEqual([]);
    expect(residual.results!.reflection).toBeCloseTo(offsetReading(30, -0.0006), 9);
    expect(Math.abs(residual.results!.reflection! - 30)).toBeLessThan(0.5);
  });

  it('the mirror fitted back to front: the ray goes through the glass first, the reflected one leaves aside', async () => {
    const { game, notices } = await lab();
    expect(fit(game, 'disc')).toBe(true);
    expect(fit(game, 'mirror', 2)).toBe(true); // half a turn: it goes on, wrongly
    expect(game.entityStates.get(at(PIECES.mirror), 'fit')).toBe('turned');
    expect(fit(game, 'box')).toBe(true);
    expect(align(game)).toBe(true);
    expect(view(game).notices).toEqual([
      'The Plane mirror on a turntable is fitted the wrong way round.',
    ]);
    expect(switchOn(game)).toBe(true);
    expect(notices).toContain('The Plane mirror on a turntable is fitted the wrong way round.');
    expect(session(game).run!.inputs.mirrorGlass).toBe(0.002);
    runUntilDone(game);
    // θ 30°, 2 mm of crown glass: sin r = 0.5/1.52, the ray leaves q = 2·0.002·tan r = 1.39 mm
    // further along the face and is read at atan((q + s·sin i)/(s·cos i)) = 30.53° at the rim.
    const r = session(game).history.at(-1)!;
    expect(r.results!.incidence).toBeCloseTo(30, 9);
    expect(r.results!.reflection).toBeCloseTo(30.53, 2);
    expect(r.theory()?.reflectionDeg).toBeCloseTo(30, 9);
    // Taken off and fitted the right way round: i′ = i again.
    expect(act(game, at(PIECES.mirror), 'detach')).toBe(true);
    expect(fit(game, 'mirror')).toBe(true);
    expect(align(game)).toBe(true);
    expect(game.entityStates.get(at(PIECES.mirror), 'fit')).toBe('');
    expect(view(game).notices).toEqual([]);
  });

  it('the ray box fitted facing away from the disc: its ray never meets the mirror, RUN is refused', async () => {
    const { game, blocked } = await lab();
    const modelReason =
      'Reflection: the ray box faces away from the disc: its ray goes off the board and never meets the mirror; turn the ray box round';
    const expected = `The apparatus as it is set up cannot run: ${modelReason}`;
    expect(fit(game, 'disc')).toBe(true);
    expect(fit(game, 'mirror')).toBe(true);
    expect(fit(game, 'box', 2)).toBe(true);
    expect(view(game).notices).toContain('The Ray box is fitted the wrong way round.');
    expect(view(game).runBlock).toBe(expected);
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe(expected);
    game.setLanguage('vi');
    expect(view(game).runBlock).toBe(`Thiết bị lắp chưa đúng: ${modelReason}`);
    game.setLanguage('en');
    expect(session(game).state).toBe('configured');
    expect(act(game, at(PIECES.box), 'detach')).toBe(true);
    expect(fit(game, 'box')).toBe(true);
    expect(align(game)).toBe(true);
    expect(switchOn(game)).toBe(true);
  });

  it('a quarter turn of the mirror is refused; the disc goes on any way', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'disc', 1)).toBe(true);
    expect(game.entityStates.get(at(PIECES.disc), 'fit')).toBe('');
    expect(fit(game, 'mirror', 1)).toBe(false);
    expect(blocked.at(-1)).toContain('does not go in');
    expect(game.interaction.heldId).toBe(at(PIECES.mirror));
  });

  it('switched off while it turns: STOP; the assembly comes back with Continue', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({}, storage);
    turn(game, 'mirror'); // α 5°
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.box), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ rayAngle: 30, mirrorTurn: 5 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]);
    placePlayer(again, AT_BOARD);
    frames(again, 0.1);
    expect(again.stations.activeStation()?.id).toBe(BOARD);
  });
});
