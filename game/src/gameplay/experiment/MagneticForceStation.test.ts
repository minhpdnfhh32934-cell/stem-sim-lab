import { describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The force on a current in a magnetic field by hand (Phase N4): the desk, its four dials, three
// buttons, display and monitor are gone; on the current balance's stand go an electronic balance
// chosen from its shelf (its resolution on its label), the protractor turntable on its pan, the
// U-magnet on the turntable, a wire loop chosen from its shelf (its length L in the field) hung from
// the arm into the magnet's gap, the current-controlled supply and the ammeter. The balance is
// tared with the magnet on (an adjustment: never a gate for RUN, D5); the turntable turns α, the
// supply's knob I; readings need their instruments (Q1); RUN is the supply switched on, switching
// it off is STOP. The theory is written out here from F = B·I·L·sin α and Δm = F/g, not taken from
// the model; the model, its inputs and its results are those of the desk station it replaces.

// Each case boots a game and walks to the cabinets and back for every piece (some boot two): slow
// on a loaded machine, so the default 5 s is too short.
vi.setConfig({ testTimeout: 60_000 });

const H = 1 / 60;
const ROOM = 'physics-lab';
const at = (id: string) => `${ROOM}/${id}`;
const STATION = at('balance');
/** Where the desk stood, south of the bench, facing the stand. */
const AT_DESK: Vec3 = [13, 0, 4.75];
/** From the south wall's cabinets (D, H) straight up to the bench; from C, round the hall's west side. */
const FROM_SOUTH: readonly Vec3[] = [[13, 0, 6.6], AT_DESK];
const FROM_NORTH: readonly Vec3[] = [[-3, 0, -10.2], [-3, 0, 6.6], [13, 0, 6.6], AT_DESK];
const PIECES = {
  coarse: 'balance-electronic',
  fine: 'balance-electronic-fine',
  turntable: 'balance-turntable',
  magnet: 'balance-magnet',
  loop2: 'balance-loop-2',
  loop4: 'balance-loop-4',
  loop8: 'balance-loop-8',
  supply: 'balance-supply',
  ammeter: 'balance-ammeter',
} as const;
type PieceName = keyof typeof PIECES;
const TARE_NOTICE =
  'The balance was not tared with the magnet on: it shows its zero error (0.02 g for each degree its tare knob is off zero) on top of the change Δm, so Δm and F come out off.';
/** The definition's field (hidden from the student, `inputs.fieldStrength`) and g. */
const B = 0.06;
const G = 9.81;

const frames = (game: Game, seconds: number, dt = H) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) game.update(dt);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): BenchView => {
  const station = game.stations.view(STATION);
  if (station?.kind !== 'bench') throw new Error(`${STATION} is not a bench station`);
  return station;
};
const session = (game: Game) => view(game).session;
const runUntilDone = (game: Game, dt = H) => {
  for (let i = 0; session(game).state === 'running' && i < 100_000; i++) game.update(dt);
};
const power = (game: Game) => game.entityStates.get(at(PIECES.supply), 'power');

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load(ROOM);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** Takes a piece from its shelf and carries it to the bench, or picks it up off the floor there. */
function take(game: Game, piece: PieceName): void {
  const id = at(PIECES[piece]);
  if (game.stock.isStored(id)) {
    const cabinet = game.stock.slotOf(id)?.shelf.cabinet;
    takeFromShelf(game, id);
    frames(game, 0.5); // up out of the cabinet into the hands, clear of its open doors
    walk(game, cabinet === 'D' || cabinet === 'H' ? FROM_SOUTH : FROM_NORTH);
  } else {
    placePlayer(game, AT_DESK);
    frames(game, 0.1);
    expect(act(game, id, 'grab'), `${piece} grabbed`).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  }
  expect(game.interaction.heldId, `${piece} in the hand`).toBe(id);
  frames(game, 0.1);
}

/** Where each piece is fitted (Phase N8d): the holder's entity and its socket. */
const SOCKET = (piece: PieceName, balance: 'coarse' | 'fine'): [string, string] => {
  switch (piece) {
    case 'coarse':
    case 'fine':
      return [STATION, 'balance'];
    case 'turntable':
      return [at(PIECES[balance]), 'pan'];
    case 'magnet':
      return [at(PIECES.turntable), 'magnet'];
    case 'loop2':
    case 'loop4':
    case 'loop8':
      return [STATION, 'hook'];
    case 'supply':
      return [STATION, 'supply'];
    case 'ammeter':
      return [STATION, 'ammeter'];
  }
};

/**
 * Takes a piece and fits it, aimed at its socket and squared to its holder (`quarter` quarter turns
 * from square: 2 is the magnet stood the other way): true if done.
 */
function fit(game: Game, piece: PieceName, quarter = 0, balance: 'coarse' | 'fine' = 'coarse') {
  take(game, piece);
  placePlayer(game, AT_DESK);
  frames(game, 0.1);
  let [holder, socket] = SOCKET(piece, balance);
  // A holder not out yet (a piece tried before its turn): aim at the stand, it will be refused.
  if (!game.world.entity(holder)) [holder, socket] = [STATION, 'balance'];
  aimAtMount(game, holder, socket);
  turnHeldTo(game, holder, quarter);
  aimAtMount(game, holder, socket);
  const done = act(game, STATION, 'attach');
  frames(game, 0.1);
  return done;
}

/** The balance's tare knob turned down `times` (a left click each: it starts 3 clicks off 0). */
const tare = (game: Game, piece: 'coarse' | 'fine', times = 3) => {
  for (let i = 0; i < times; i++) expect(act(game, at(PIECES[piece]), 'turn-down')).toBe(true);
};
const switchOn = (game: Game) => act(game, at(PIECES.supply), 'switch-on');

/** The stand assembled with `balance` and `loop`, the balance tared unless asked not to be. */
async function assembled(
  options: {
    balance?: 'coarse' | 'fine';
    loop?: 'loop2' | 'loop4' | 'loop8';
    tared?: boolean;
    /** The magnet's heading on the turntable, in quarter turns (2: poles the other way). */
    magnet?: 0 | 2;
    /** The supply's leads on the loop: plugged right (default), crossed or not plugged. */
    leads?: 'right' | 'crossed' | 'none';
  } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  const balance = options.balance ?? 'coarse';
  const loop = options.loop ?? 'loop4';
  const pieces: PieceName[] = [balance, 'turntable', 'magnet', loop, 'supply', 'ammeter'];
  for (const piece of pieces) {
    const quarter = piece === 'magnet' ? (options.magnet ?? 0) : 0;
    expect(fit(booted.game, piece, quarter, balance), piece).toBe(true);
  }
  if (options.leads !== 'none') {
    const action = options.leads === 'crossed' ? 'finish-wrong' : 'finish';
    expect(act(booted.game, at(PIECES[loop]), action), 'the supply’s leads').toBe(true);
  }
  if (options.tared !== false) tare(booted.game, balance);
  placePlayer(booted.game, AT_DESK);
  return booted;
}

describe('magnetic force by hand: assembly', () => {
  it('starts unassembled at its bench: no desk, the pieces in the cabinets, RUN waits for the first step', async () => {
    const { game } = await lab();
    for (const gone of [
      'balance-desk',
      'balance-dial-current',
      'balance-dial-wire',
      'balance-dial-angle',
      'balance-dial-balance',
      'balance-run',
      'balance-stop',
      'balance-reset',
      'balance-display',
      'balance-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('First stand an electronic balance on the base, under the arm.');
    expect(v.assembled).toEqual(['stand']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    expect([...(v.offered?.graphs ?? [])]).toEqual([]);
    for (const [name, placement] of Object.entries(PIECES) as [PieceName, string][]) {
      expect(game.world.entity(at(placement)), name).toBeUndefined();
      expect(game.stock.isStored(at(placement)), name).toBe(true);
      expect(game.stock.slotOf(at(placement))?.shelf.id, name).toBe(
        name === 'ammeter' ? 'D4' : 'H4',
      );
    }
    for (const id of ['balance', 'turntable', 'magnet', 'loop', 'supply', 'ammeter']) {
      expect(v.pose.piece?.(id).fitted, id).toBe(false);
    }
  });

  it('fits each piece where its step puts it; the balance and the loop set d and L from their labels', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, 'magnet')).toBe(false);
    expect(blocked.at(-1)).toBe('First stand an electronic balance on the base, under the arm.');
    game.interaction.drop();
    frames(game, 0.5);
    expect(fit(game, 'fine')).toBe(true);
    expect(session(game).parameters.balanceResolution).toBe(0.000001);
    expect(game.entityStates.get(STATION, 'param.balanceResolution')).toBe(0.000001);
    expect(fit(game, 'turntable', 0, 'fine')).toBe(true);
    expect(fit(game, 'magnet')).toBe(true);
    expect(view(game).runBlock).toBe("Hang a wire loop from the arm into the magnet's gap first.");
    expect(fit(game, 'loop8')).toBe(true);
    expect(session(game).parameters.wireLength).toBe(0.08);
    expect(view(game).runBlock).toBe('Stand the supply beside the balance first.');
    expect(fit(game, 'supply')).toBe(true);
    expect(power(game)).toBe('off');
    expect(view(game).runBlock).toBe(
      'Put the ammeter in series between the supply and the wire loop first.',
    );
    expect(switchOn(game)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Put the ammeter in series between the supply and the wire loop first.',
    );
    expect(fit(game, 'ammeter')).toBe(true);
    expect(view(game).runBlock).toBeNull();
    // Taken off: refused while the magnet stands on it; the turntable's step undone.
    expect(act(game, at(PIECES.turntable), 'detach')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the U-shaped magnet off it first.');
    expect(act(game, at(PIECES.magnet), 'detach')).toBe(true);
    expect(view(game).runBlock).toBe('Stand the U-magnet on the turntable first.');
  });

  it('a reading needs its instrument: the balance reads Δm and F, the ammeter I', async () => {
    const { game } = await lab();
    for (const piece of ['coarse', 'turntable', 'magnet', 'loop4', 'supply'] as const) {
      expect(fit(game, piece), piece).toBe(true);
    }
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['balanceReading', 'force']);
    expect([...offered.graphs]).toEqual(['reading-time']);
    expect(fit(game, 'ammeter')).toBe(true);
    offered = view(game).offered!;
    expect([...offered.results]).toEqual(['balanceReading', 'force', 'current']);
  });

  it("turns the turntable through α's presets and the supply's knob through I's", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.angle).toBe(90);
    expect(act(game, at(PIECES.turntable), 'turn-down')).toBe(true);
    expect(session(game).parameters.angle).toBe(60);
    expect(session(game).parameters.current).toBe(2);
    expect(act(game, at(PIECES.supply), 'turn-up')).toBe(true);
    expect(session(game).parameters.current).toBe(3);
    expect(view(game).checklist[3]?.done).toBe(true); // "turn the supply's knob to I"
  });
});

describe('magnetic force by hand: the run', () => {
  it('RUN is the supply switched on; Δm = B·I·L·sin α/g read on the balance', async () => {
    const { game } = await assembled({ loop: 'loop8', balance: 'fine' });
    expect(act(game, at(PIECES.supply), 'turn-up')).toBe(true); // 3 A
    expect(act(game, at(PIECES.turntable), 'turn-down')).toBe(true); // 60°
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(power(game)).toBe('on');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      current: 3,
      wireLength: 0.08,
      angle: 60,
      balanceResolution: 0.000001,
      fieldStrength: B,
      gravity: G,
      switchTime: 0.5,
      duration: 2,
    });
    expect(run.flags).toEqual([]);
    runUntilDone(game);
    expect(session(game).state).toBe('completed');
    expect(power(game)).toBe('off'); // the 2 s are up
    const force = B * 3 * 0.08 * Math.sin((60 * Math.PI) / 180);
    const r = completed[0]!.results;
    expect(r.force).toBeCloseTo(force, 12);
    expect(r.balanceReading).toBeCloseTo(force / G, 12);
    expect(r.current).toBe(3);
    expect(game.state.progression.completedExperiments).toEqual(['magnetic-force']);
    // Switched on again: that run is reset first and the next one starts.
    expect(switchOn(game)).toBe(true);
    expect(session(game).state).toBe('running');
    expect(session(game).history).toHaveLength(1);
  });

  it('switched off while it runs, the run stops (STOP)', async () => {
    const { game } = await assembled();
    expect(switchOn(game)).toBe(true);
    frames(game, 0.3);
    expect(act(game, at(PIECES.supply), 'switch-off')).toBe(true);
    expect(session(game).state).toBe('stopped');
    expect(power(game)).toBe('off');
    expect(session(game).history.at(-1)?.status).toBe('stopped');
  });

  it('the balance not tared: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ tared: false });
    expect(view(off.game).notices).toEqual([TARE_NOTICE]);
    expect(switchOn(off.game)).toBe(true);
    expect(off.notices).toEqual([TARE_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['tare']);
    expect(runCsv(flagged)).toContain('# Flags: tare (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled({ tared: false });
    tare(on.game, 'coarse', 2);
    expect(view(on.game).notices).toEqual([TARE_NOTICE]); // still a click off
    tare(on.game, 'coarse', 1);
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "tare the balance"
    expect(switchOn(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // Phase N8d: the untared balance ran as it stood. Its knob 3° off zero × 0.02 g/° = 0.06 g
    // on every reading; the tared one reads Δm = F/g = 4.8e-3/9.81 (2 A, 4 cm, 90°, 0.06 T).
    const dm = (0.06 * 2 * 0.04) / G;
    expect(clean.results!.balanceReading).toBeCloseTo(dm, 12);
    expect(flagged.results!.balanceReading).toBeCloseTo(dm + 6e-5, 12);
    expect(flagged.results!.force).toBeCloseTo(0.06 * 2 * 0.04, 12); // the force itself is not off
  });

  it('the magnet stood the other way (Phase N8d): the force reverses, the reading falls, it is flagged', async () => {
    const { game } = await assembled({ magnet: 2 });
    expect(view(game).notices).toHaveLength(1); // says it stands the wrong way round
    expect(game.entityStates.get(at(PIECES.magnet), 'fit')).toBe('turned');
    expect(switchOn(game)).toBe(true);
    expect(session(game).run!.inputs.fieldDirection).toBe(-1);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['magnet:turned']);
    // −F = −B·I·L = −0.06 · 2 · 0.04 = −4.8 mN; Δm = −4.8e-3/9.81 = −0.4893 g.
    expect(record.results!.force).toBeCloseTo(-0.0048, 12);
    expect(record.results!.balanceReading).toBeCloseTo(-0.0048 / G, 12);
    expect(runCsv(record)).toContain('the magnet was fitted');
  });

  it('the supply’s leads crossed reverse the force; with the magnet reversed too it is right again', async () => {
    const crossed = await assembled({ leads: 'crossed' });
    expect(switchOn(crossed.game)).toBe(true);
    runUntilDone(crossed.game);
    const record = session(crossed.game).history.at(-1)!;
    expect(record.flags).toEqual(['loop:supply-leads:wrong']);
    expect(record.results!.force).toBeCloseTo(-0.0048, 12);
    crossed.game.dispose();
    const both = await assembled({ leads: 'crossed', magnet: 2 });
    expect(switchOn(both.game)).toBe(true);
    runUntilDone(both.game);
    expect(session(both.game).history.at(-1)!.results!.force).toBeCloseTo(0.0048, 12);
    both.game.dispose();
  });

  it('a lead not plugged in: no current flows, the balance stays on 0, it is flagged', async () => {
    const { game } = await assembled({ leads: 'none' });
    expect(switchOn(game)).toBe(true);
    expect(session(game).run!.inputs.supplyLead).toBe(0);
    runUntilDone(game);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['loop:supply-leads:undone']);
    expect(record.results!.current).toBe(0);
    expect(record.results!.force).toBe(0);
    expect(record.results!.balanceReading).toBe(0);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(switchOn(game)).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[0]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, d, L, α and I with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ balance: 'fine', loop: 'loop2' }, storage);
    expect(act(game, at(PIECES.turntable), 'turn-down')).toBe(true);
    expect(act(game, at(PIECES.supply), 'turn-down')).toBe(true);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({
      balanceResolution: 0.000001,
      wireLength: 0.02,
      angle: 60,
      current: 1,
    });
    expect(view(again).runBlock).toBeNull();
    expect(view(again).notices).toEqual([]); // the tare kept
    expect(power(again)).toBe('off');
  });
});
