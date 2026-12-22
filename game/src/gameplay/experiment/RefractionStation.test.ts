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
import { readings } from '../../simulation/measurement';
import { refractionModel } from '../../simulation/models/refraction';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Refraction by hand in the dark booth (Phase N5): the desk, its four dials, three buttons,
// display and monitor are gone; the protractor disc, a semicircular block (its material: n on its
// label) and the ray box come from cabinet G (shelf G1, in the booth) and are fitted on the board;
// the ray box slid sideways until its ray passes through the disc's centre (an adjustment: never a
// gate for RUN, D5); the angle of incidence by turning the ray box's stop, the direction by
// turning the block round, the resolution by the disc's reading ring; readings need the disc
// (Q1); RUN is the ray box switched on (it is swung from 0° to i, as the model has it). Snell's law
// and the Fresnel reflectance are written out here in their sine/tangent form, not taken from the
// model, whose inputs and results are those of the desk station it replaces.

const H = 1 / 60;
const LAB = 'physics-lab';
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;
const BOARD = at('refraction');
const DEG = Math.PI / 180;
/** Before the board (the booth's front row, re-laid in N5-B). */
const AT_BOARD: Vec3 = [24.5, 0, 5.4];
const PIECES = {
  disc: 'refraction-disc',
  box: 'refraction-ray-box',
  water: 'refraction-block-water',
  acrylic: 'refraction-block-acrylic',
  crown: 'refraction-block-crown',
  flint: 'refraction-block-flint',
} as const;
type PieceName = keyof typeof PIECES;
const ALIGN_NOTICE =
  "The ray does not pass through the disc's centre: it met the block off its centre, so the angles read on the disc are where the rays cross the rims, not their own, and the ray leaving the block no longer runs along a radius.";
/** Phase N8d: each piece's socket on the board (the fit aims at it and squares the piece). */
const SOCKETS: Record<PieceName, string> = {
  disc: 'disc',
  box: 'ray-box',
  water: 'block',
  acrylic: 'block',
  crown: 'block',
  flint: 'block',
};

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
const power = (game: Game) => game.entityStates.get(at(PIECES.box), 'power');

/** Angle of refraction (°) from air into n at i (°): sin i = n·sin r. */
const refracted = (n: number, iDeg: number) => Math.asin(Math.sin(iDeg * DEG) / n) / DEG;
/** Unpolarised Fresnel reflectance, (Rs + Rp)/2, in the sine/tangent form (i ≠ 0). */
const reflectance = (iDeg: number, rDeg: number) => {
  const [i, r] = [iDeg * DEG, rDeg * DEG];
  return ((Math.sin(i - r) / Math.sin(i + r)) ** 2 + (Math.tan(i - r) / Math.tan(i + r)) ** 2) / 2;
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

/** Takes a piece from cabinet G and carries it to the board, or picks it up there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.interaction.heldId === id) return; // still in hand (a fit refused)
  if (game.stock.isStored(id)) {
    takeFromShelf(game, id);
    frames(game, 0.5); // out of the cabinet into the hands, clear of its open doors
    walk(game, [AT_BOARD]);
  } else {
    placePlayer(game, AT_BOARD);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/**
 * The aim on the socket of `piece`: its mount's centre, except the disc, whose centre lies under
 * the block's socket (the aim would meet the block's): a point of the disc clear of the block.
 */
function aimAt(game: Game, piece: PieceName): void {
  if (piece !== 'disc') {
    aimAtMount(game, BOARD, SOCKETS[piece]);
    return;
  }
  const board = game.world.entity(BOARD)!;
  const turned = rotate(board.pose.rotation, [-0.07, -0.0185, 0], [0, 0, 0]);
  lookAt(game, [0, 1, 2].map((i) => (board.pose.position[i] ?? 0) + (turned[i] ?? 0)) as Vec3);
  game.update(H);
}

/**
 * Takes a piece and fits it: aimed at its socket and squared to the board (`quarter` quarter turns
 * from the right way round: 2 is half a turn) first (the detailed fit, Phase N8a). True if done.
 */
function fit(game: Game, piece: PieceName, quarter = 0): boolean {
  take(game, piece);
  placePlayer(game, AT_BOARD);
  frames(game, 0.1);
  aimAt(game, piece);
  turnHeldTo(game, BOARD, quarter);
  aimAt(game, piece);
  const done = act(game, BOARD, 'attach');
  frames(game, 0.1);
  return done;
}

const align = (game: Game, value = 0) => game.stations.slideByHand(at(PIECES.box), 'slide', value);
const turn = (game: Game, piece: PieceName, times = 1, action = 'turn-up') => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES[piece]), action)).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.box), 'switch-on');

/** The board assembled with `block`, the ray box aligned unless asked not to be. */
async function assembled(
  options: { block?: PieceName; aligned?: boolean } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  for (const piece of ['disc', options.block ?? 'acrylic', 'box'] as const) {
    expect(fit(booted.game, piece), piece).toBe(true);
  }
  if (options.aligned !== false) expect(align(booted.game)).toBe(true);
  placePlayer(booted.game, AT_BOARD);
  return booted;
}

describe('refraction by hand: assembly', () => {
  it('starts unassembled on its bench: no desk, the pieces in cabinet G, RUN waits for the disc', async () => {
    const { game } = await lab();
    for (const gone of [
      'refraction-desk',
      'refraction-dial-index',
      'refraction-dial-direction',
      'refraction-dial-angle',
      'refraction-dial-resolution',
      'refraction-run',
      'refraction-stop',
      'refraction-reset',
      'refraction-display',
      'refraction-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.model).toBe('ray-optics-board');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First lay the protractor disc on the board.');
    expect(v.assembled).toEqual(['board']);
    expect([...(v.offered?.results ?? [])]).toEqual([]); // every reading needs the disc
    expect(v.session.parameters).toEqual({ index: 1.49, direction: 0, angle: 20, resolution: 1 });
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe('G1');
      expect(game.stock.slotOf(at(placement))?.shelf.roomId, name).toBe(ROOM);
    }
    for (const id of ['disc', 'block', 'ray-box']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the block sets n from its label; the ray box waits to be switched on', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'crown')).toBe(false);
    expect(blocked.at(-1)).toBe('First lay the protractor disc on the board.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'disc')).toBe(true);
    expect(fit(game, 'crown')).toBe(true);
    expect(session(game).parameters.index).toBe(1.52);
    expect(game.entityStates.get(BOARD, 'param.index')).toBe(1.52);
    expect(view(game).runBlock).toBe("Stand the ray box at the disc's edge first.");
    expect(fit(game, 'box')).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBeNull(); // the alignment never gates RUN (D5)
    expect(view(game).notices).toEqual([ALIGN_NOTICE]); // 4 mm off the centre as it was set down
    expect(view(game).pose.piece?.('ray-box').slide).toBeCloseTo(0.004, 12);
    expect(view(game).assembled).toEqual(['board', 'disc', 'block', 'ray-box']);
    // Taken off, the block's choice goes with it (no block: n back to its default).
    expect(act(game, at(PIECES.crown), 'detach')).toBe(true);
    expect(session(game).parameters.index).toBe(1.49);
    expect(view(game).runBlock).toBe('Set a semicircular block on the disc first.');
  });

  it('a reading needs its instrument: with the disc fitted every angle reads', async () => {
    const { game } = await assembled();
    const results = ['incidence', 'reflection', 'tir', 'last-incidence', 'refraction'];
    expect([...view(game).offered!.results]).toEqual(expect.arrayContaining(results));
    expect([...view(game).offered!.graphs]).toEqual([
      'refraction-incidence',
      'reflectance-incidence',
      'snell',
    ]);
  });

  it("turns the ray box's stop through i's presets, the block round, the disc's ring through d's", async () => {
    const { game } = await assembled();
    const stops: number[] = [];
    for (let i = 0; i < 4; i++) {
      stops.push(session(game).parameters.angle!);
      turn(game, 'box');
    }
    expect(stops).toEqual([20, 40, 60, 80]);
    expect(session(game).parameters.angle).toBe(20); // round again
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the stop to i"
    turn(game, 'acrylic');
    expect(session(game).parameters.direction).toBe(1); // block → air
    turn(game, 'acrylic');
    expect(session(game).parameters.direction).toBe(0);
    const ring: number[] = [];
    for (let i = 0; i < 4; i++) {
      turn(game, 'disc');
      ring.push(session(game).parameters.resolution!);
    }
    expect(ring).toEqual([2, 5, 0.5, 1]);
  });
});

describe('refraction by hand: the run', () => {
  it('RUN is the ray box switched on: it turns to 40° on crown glass — Snell, Fresnel, the disc', async () => {
    const { game } = await assembled({ block: 'crown' });
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(act(game, at('refraction-instructions'), 'inspect')).toBe(true);
    turn(game, 'box'); // i 40°
    const { driven } = game.physics.stats();
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toEqual({
      index: 1.52,
      direction: 0,
      angle: 40,
      resolution: 1,
      sweepRate: 10,
      rayOffset: 0, // Phase N8d: the setup inputs, as it should be
      rayAway: 0,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    const turned: number[] = [];
    while (session(game).state === 'running') {
      game.update(H);
      expect(pose.sample.incidence).toBe(run.value('incidence')); // drawn from the run, by name
      expect(pose.sample.tir).toBe(0); // entering: always refracted
      turned.push(pose.sample.incidence! / DEG);
    }
    // At 10 °/s from 0° to 40°: 4 s, the angle only ever growing, ending on the set angle.
    expect(turned.length).toBeGreaterThan(230);
    expect(turned.every((a, k) => k === 0 || a >= turned[k - 1]!)).toBe(true);
    expect(turned.at(-1)).toBeCloseTo(40, 9);
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off');
    expect(game.physics.stats().driven).toBe(driven);

    const r = refracted(1.52, 40);
    const results = completed[0]!.results;
    expect(results.incidence).toBeCloseTo(40, 9);
    expect(results.reflection).toBeCloseTo(40, 9); // i′ = i
    expect(results.tir).toBe(0);
    expect(results.refraction).toBeCloseTo(r, 9);
    expect(results['last-incidence']).toBeCloseTo(40, 9);
    expect(results['sin-air']! / results['sin-block']!).toBeCloseTo(1.52, 9);
    expect(results.reflectance).toBeCloseTo(reflectance(40, r), 12);
    expect(game.state.progression.completedExperiments).toEqual(['refraction']);

    const [record] = session(game).history;
    expect(record?.status).toBe('completed');
    expect(record?.results).toEqual(results);
    expect(record?.theory()?.criticalAngleDeg).toBeUndefined(); // entering: no critical angle
    const tir = record!.definition.results.find((x) => x.id === 'tir')!;
    expect(resultClass(tir, results.tir!)).toBe('No');
    // The disc at d = 1° reads the record's own angles; the values stay exact.
    const read = readings(record!.definition, record!);
    expect(read.map((x) => [x.result, x.text, x.bound])).toEqual([
      ['incidence', '40', 0.5],
      ['reflection', '40', 0.5],
      ['refraction', String(Math.round(r)), 0.5],
      ['last-incidence', '40', 0.5],
    ]);
    expect(read[2]?.simulated).toBe(results.refraction);
    // E on the disc reads the results.
    expect(act(game, at(PIECES.disc), 'view-results')).toBe(true);
    expect(view(game).checklist[5]?.done).toBe(true);
    // Switched on again: that run is reset first and the next one starts.
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).history).toHaveLength(1);
    expect(view(game).checklist.at(-1)?.done).toBe(true); // "switch on again": the reset
  });

  it('leaving crown glass at 60°: totally reflected past C = asin(1/n), the grazing ray kept', async () => {
    const { game } = await assembled({ block: 'crown' });
    turn(game, 'crown'); // block → air
    turn(game, 'box', 2); // 60°
    expect(session(game).parameters).toMatchObject({ direction: 1, angle: 60 });
    expect(switchOn(game)).toBe(true);
    runUntilDone(game);
    const c = Math.asin(1 / 1.52) / DEG; // 41.14°
    const record = session(game).history.at(-1)!;
    const results = record.results!;
    expect(results.incidence).toBeCloseTo(60, 9);
    expect(results.tir).toBe(1);
    expect(results.reflectance).toBe(1);
    expect(results['last-incidence']).toBeCloseTo(c, 9); // the last refracted ray, at C …
    expect(results.refraction).toBe(90); // … grazing the face
    expect(results['sin-air']).toBe(1);
    expect(results['sin-block']).toBeCloseTo(1 / 1.52, 12);
    expect(record.theory()?.criticalAngleDeg).toBeCloseTo(c, 9);
    expect(view(game).pose.sample.tir).toBe(1); // the board hides the refracted ray
    const tir = record.definition.results.find((x) => x.id === 'tir')!;
    expect(resultClass(tir, 1)).toBe('Yes');
    expect(
      resultClass(
        tir,
        1,
        createTexts({}, () => 'vi'),
      ),
    ).toBe('Có');
  });

  it('fits sin(air angle) against sin(block angle) over runs both ways: the slope is n', async () => {
    const { game } = await assembled(); // acrylic, i 20°
    for (let direction = 0; direction < 2; direction++) {
      for (let k = 0; k < 2; k++) {
        expect(switchOn(game)).toBe(true);
        runUntilDone(game);
        turn(game, 'box', 1, k === 0 ? 'turn-up' : 'turn-down'); // 40°, then back to 20°
      }
      turn(game, 'acrylic'); // then out of the block
    }
    const { definition, history } = session(game);
    expect(history.map((h) => [h.inputs.direction, h.inputs.angle])).toEqual([
      [0, 20],
      [0, 40],
      [1, 20],
      [1, 40],
    ]);
    const rows = analysisRows(definition, definition.analyses[0]!, history);
    expect(new Set(rows.map((row) => row.groupKey)).size).toBe(1); // one line: n 1.49
    const fit = fitLine(rows);
    expect(fit.status).toBe('fitted');
    if (fit.status !== 'fitted') return;
    expect(fit.slope).toBeCloseTo(1.49, 9);
    expect(fit.intercept).toBeCloseTo(0, 9);
  });

  it('switched off while it turns, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 1);
    expect(act(game, at(PIECES.box), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(power(game)).toBe('off');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('the ray off the centre runs as it stands (Phase N8d): the angles read at the rims are off, it is said and flagged', async () => {
    const off = await assembled({ aligned: false }); // acrylic, i 20°, the box 4 mm off as set down
    expect(view(off.game).notices).toEqual([ALIGN_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([ALIGN_NOTICE]);
    // The slide's +z is the line's −y: the ray runs 4 mm to the far side of the centre.
    expect(session(off.game).run!.inputs.rayOffset).toBeCloseTo(-0.004, 12);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['align']);
    expect(runCsv(flagged)).toContain('# Flags: align (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled({ aligned: false });
    expect(align(on.game, -0.0006)).toBe(true); // within 1 mm of the centre
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "slide the ray box onto the centre"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const near = session(on.game).history.at(-1)!;
    expect(near.flags).toEqual([]);
    // The angle of incidence is the box's own, the same in both; what the disc reads is not.
    expect(near.results!.incidence).toBe(flagged.results!.incidence);
    // Through the centre r = asin(sin 20°/1.49) = 13.27°. 4 mm off, y_H = 0.004/cos 20° = 4.26 mm
    // the other side: the refracted ray meets the block's rim (50 mm) at atan(15.47/47.55) = 18.0°;
    // 0.6 mm off reads within 0.8° of the true value.
    const r = Math.asin(Math.sin(20 * DEG) / 1.49) / DEG;
    expect(flagged.results!.refraction).toBeCloseTo(18.02, 1);
    expect(Math.abs(near.results!.refraction! - r)).toBeLessThan(0.8);
    expect(Math.abs(near.results!.refraction! - r)).toBeGreaterThan(0.1);
    expect(flagged.results!.reflection).not.toBeCloseTo(20, 1);
    // The law is the law for a ray through the centre: the comparison shows the mistake.
    expect(flagged.theory()?.refractionDeg).toBeCloseTo(r, 9);
  });

  it('the ray box fitted facing away from the disc: its ray never meets the block, RUN is refused', async () => {
    const { game, blocked, notices } = await lab();
    expect(fit(game, 'disc')).toBe(true);
    expect(fit(game, 'acrylic')).toBe(true);
    expect(fit(game, 'box', 2)).toBe(true); // half a turn: it goes on, wrongly
    expect(game.entityStates.get(at(PIECES.box), 'fit')).toBe('turned');
    expect(view(game).notices).toContain('The Ray box is fitted the wrong way round.');
    expect(session(game).parameters).toMatchObject({ index: 1.49 });
    expect(switchOn(game)).toBe(false); // the model: the ray goes off the board
    expect(blocked.at(-1)).toBe(
      'The apparatus as it is set up cannot run: Refraction: the ray box faces away from the disc: its ray goes off the board and never meets the block; turn the ray box round',
    );
    expect(session(game).state).toBe('configured'); // nothing started
    // Taken off and fitted the right way round, it runs.
    expect(act(game, at(PIECES.box), 'detach')).toBe(true);
    expect(fit(game, 'box')).toBe(true);
    expect(align(game)).toBe(true);
    expect(switchOn(game)).toBe(true);
    expect(notices.some((n) => n.includes('wrong way'))).toBe(false);
  });

  it('a quarter turn is refused, a half turn of the block or the disc is no mistake', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'disc', 1)).toBe(true); // a round disc: any way is right
    expect(game.entityStates.get(at(PIECES.disc), 'fit')).toBe('');
    expect(fit(game, 'acrylic', 1)).toBe(false); // the flat face must lie on the printed line
    expect(blocked.at(-1)).toContain('Turned across');
    expect(game.interaction.heldId).toBe(at(PIECES.acrylic)); // still in the hand
    expect(fit(game, 'acrylic', 2)).toBe(true); // the same either way along
    expect(game.entityStates.get(at(PIECES.acrylic), 'fit')).toBe('');
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, n and i with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ block: 'flint' }, storage);
    turn(game, 'box', 2); // 60°
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ index: 1.62, angle: 60 });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]); // still aligned
    expect(again.entityStates.get(at(PIECES.box), 'power')).toBe('off');
    placePlayer(again, AT_BOARD);
    frames(again, 0.1);
    expect(again.stations.activeStation()?.id).toBe(BOARD);
  });

  it('draws the rays from the model: no sample before a run', async () => {
    const { game } = await assembled();
    expect(Object.keys(view(game).pose.sample)).toEqual([...refractionModel.variables]);
    expect(Object.values(view(game).pose.sample).every(Number.isNaN)).toBe(true);
  });
});
