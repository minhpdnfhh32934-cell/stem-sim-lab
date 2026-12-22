import { describe, expect, it } from 'vitest';
import { rotate, type Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { movedWithStation } from '../../persistence/phaseN11';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { BenchView } from './StationSystem';

// The electric field by hand (Phase N5-C) — a simulation display: its desk, three dials, three
// buttons, display and monitor are gone; the field probe is taken from its shelf and clipped on the
// display's rail, slid to r from Q1, its zero screw turned until its meter reads 0 (an adjustment:
// never a gate for RUN, D5); the charges Q1 and Q2 are the tablet's Simulation tab's (D6: no lab
// places nanocoulombs by hand); readings need the probe (Q1); RUN is the display's SCAN key, RESET
// the probe's point brought back. The model, its inputs and its results are those of the desk.

const H = 1 / 60;
const LAB = 'physics-lab';
/** Phase N11: the field darkroom off Electricity, its probe on shelf EF beside the bench. */
const BOOTH = 'phys-field-booth';
const at = (id: string) => `${BOOTH}/${id}`;
const RIG = at('field');
const PROBE = at('field-probe');
/** Before the bench (its old offset: the bench moved, unturned, into the booth). */
const AT_BENCH: Vec3 = movedWithStation('field', [29.5, 0, 10.6]);
const FACING = Math.PI; // towards +z
/** k = 1/(4π·ε0), ε0 from CODATA 2018 (written out here, not taken from the model). */
const K = 1 / (4 * Math.PI * 8.8541878128e-12);
const ZERO_NOTICE =
  "The field probe was not zeroed: its meter was off 0 with the charges off, so the run's E and F read too much or too little by that same amount (100 V/m for each screw step off).";
const WRONG_WAY_NOTICE = 'The Field probe is fitted the wrong way round.';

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

async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/** The probe taken from its shelf, carried into the booth and clipped on the display's rail. */
function fitProbe(game: Game, quarter = 0): boolean {
  takeFromShelf(game, PROBE, BEFORE_STATION_SHELF);
  frames(game, 0.5);
  walk(game, [AT_BENCH]); // from its shelf beside the bench
  expect(game.interaction.heldId).toBe(PROBE);
  // Phase N8d: turned `quarter` quarter turns from square (0: sensing end towards the screen; 2:
  // the wrong way round; 1 and 3 do not go in). The hand turns it a step back from the display,
  // where it has room (close to the display the wheel is refused: it would touch it); the
  // heading it was given stays against the view when the player steps up and aims at the rail.
  placePlayer(game, [AT_BENCH[0], 0, AT_BENCH[2] - 1.2], FACING);
  frames(game, 0.5);
  turnHeldTo(game, RIG, quarter);
  placePlayer(game, AT_BENCH, FACING);
  frames(game, 0.1);
  aimAtMount(game, RIG, 'probe');
  const done = act(game, RIG, 'attach');
  frames(game, 0.1);
  return done;
}
const slide = (game: Game, r: number) => game.stations.slideByHand(PROBE, 'slide', r);
const zero = (game: Game, times = 2) => {
  for (let i = 0; i < times; i++) expect(act(game, PROBE, 'turn-down')).toBe(true);
};
const scan = (game: Game) => act(game, RIG, 'trigger');

async function assembled(
  options: { r?: number; zeroed?: boolean; quarter?: number } = {},
  storage?: MemorySaveStorage,
) {
  const booted = await lab(storage);
  expect(fitProbe(booted.game, options.quarter ?? 0)).toBe(true);
  expect(slide(booted.game, options.r ?? 0.1)).toBe(true);
  if (options.zeroed !== false) zero(booted.game);
  placePlayer(booted.game, AT_BENCH, FACING);
  return booted;
}

describe('the electric field by hand: assembly', () => {
  it('starts with no desk, the probe on F4, the charges on the tablet; RUN waits for the probe', async () => {
    const { game } = await lab();
    for (const gone of [
      'field-desk',
      'field-dial-charge',
      'field-dial-second',
      'field-dial-distance',
      'field-run',
      'field-stop',
      'field-reset',
      'field-display',
      'field-monitor',
    ]) {
      expect(game.world.entity(at(gone)), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.runBlock).toBe('First clip the field probe on the display’s rail.');
    expect(game.stock.slotOf(PROBE)?.shelf.id).toBe('EF1');
    const simulated = v.definition.parameters.filter((p) => p.simulated).map((p) => p.id);
    expect(simulated).toEqual(['charge', 'secondCharge']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
  });

  it('the probe clipped, slid to r (the model’s settings only) and zeroed by its screw', async () => {
    const { game } = await lab();
    expect(fitProbe(game)).toBe(true);
    expect(view(game).runBlock).toBe('Slide the probe to r first.');
    expect(scan(game)).toBe(false);
    expect(slide(game, 0.17)).toBe(true); // snapped to the nearest setting
    expect(session(game).parameters.probeDistance).toBe(0.2);
    expect(view(game).runBlock).toBeNull();
    expect(view(game).pose.piece?.('probe').turn).toBe(2); // its zero screw 2 turns off
    expect([...view(game).offered!.results]).toEqual(['fieldOne', 'fieldTwo', 'fieldSum', 'force']);
    // The charges: only the tablet's Simulation tab sets them.
    expect(game.stations.simulate(RIG, 'secondCharge', -5e-9)).toBeNull();
    expect(session(game).parameters.secondCharge).toBe(-5e-9);
    expect(game.stations.simulate(RIG, 'probeDistance', 0.05)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
  });
});

describe('the electric field by hand: the mouse on the probe', () => {
  // GPU e2e 2026-12-04: the probe slides along the rail (its slide is offered first, a click-only
  // action, 0.3 m round its point) and has a zero screw a left click turns down. Every click went
  // to the slide, so the screw could not be turned down: a probe left 2 steps up stayed unzeroed.
  it('a left click on the zero screw (the probe not moved) turns its screw down; held and moved, it slides', async () => {
    const { game } = await assembled({ r: 0.1, zeroed: false });
    const probe = () => game.world.entity(PROBE)!;
    const turn = () => view(game).pose.piece?.('probe').turn;
    expect(turn()).toBe(2);
    // Aiming at the probe body offers Drag, not the zero screw action.
    lookAt(game, probe().pose.position);
    frames(game, 0.1);
    expect(game.interaction.focused?.id).toBe(PROBE);
    expect(game.interaction.clickAction(PROBE)?.label).toBe('Drag the Field probe');
    // Aiming at the zero screw on top of the housing offers the click-to-turn-down action.
    const screwOffset = rotate(probe().pose.rotation, [0.016, 0.022, 0.032], [0, 0, 0]);
    const screwAt: Vec3 = [
      probe().pose.position[0] + screwOffset[0],
      probe().pose.position[1] + screwOffset[1],
      probe().pose.position[2] + screwOffset[2],
    ];
    lookAt(game, screwAt);
    frames(game, 0.1);
    expect(game.interaction.focused?.id).toBe(PROBE);
    expect(game.interaction.clickAction(PROBE)?.label).toBe(
      'Drag the Field probe (click: Turn the Field probe down)',
    );
    for (const left of [1, 0]) {
      game.input.press('throw');
      frames(game, 0.05);
      game.input.release('throw');
      frames(game, 0.1);
      expect(turn()).toBe(left);
    }
    expect(session(game).parameters.probeDistance).toBe(0.1);
    // Held and moved 10 cm along the rail (the display is turned π: the world's −x): it slides,
    // the screw stays.
    const at = [...probe().pose.position] as Vec3;
    lookAt(game, at);
    frames(game, 0.05);
    game.input.press('throw');
    frames(game, 0.05);
    lookAt(game, [at[0] - 0.1, at[1], at[2]]);
    frames(game, 0.1);
    game.input.release('throw');
    frames(game, 0.1);
    expect(session(game).parameters.probeDistance).not.toBe(0.1);
    expect(turn()).toBe(0);
  });
});

describe('the electric field by hand: the run', () => {
  it('RUN is the SCAN key; E1, E2, E and F those of Coulomb’s law at r', async () => {
    const { game } = await assembled({ r: 0.1 });
    expect(game.stations.simulate(RIG, 'secondCharge', -5e-9)).toBeNull();
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(scan(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({ charge: 5e-9, secondCharge: -5e-9, probeDistance: 0.1 });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(H);
      expect(pose.sample.probe).toBe(run.value('probe')); // one source
    }
    const r = completed[0]!.results;
    const e1 = (K * 5e-9) / 0.1 ** 2;
    const e2 = (K * -5e-9) / 0.3 ** 2; // Q2 0.2 m beyond Q1
    expect(r.fieldOne! / e1).toBeCloseTo(1, 12);
    expect(r.fieldTwo! / e2).toBeCloseTo(1, 12);
    expect(r.fieldSum! / (e1 + e2)).toBeCloseTo(1, 12);
    expect(r.force! / (1e-9 * (e1 + e2))).toBeCloseTo(1, 12);
    expect(game.state.progression.completedExperiments).toEqual(['electric-field']);
    expect(game.entityStates.get(RIG, 'trigger')).toBe('reset');
    expect(scan(game)).toBe(true); // the point brought back: RESET
    expect(session(game).run).toBeNull();
  });

  it('the probe not zeroed: the run goes, says so and is flagged (D5); measured values unchanged', async () => {
    const off = await assembled({ zeroed: false });
    expect(view(off.game).notices).toEqual([ZERO_NOTICE]);
    expect(scan(off.game)).toBe(true);
    expect(off.notices).toEqual([ZERO_NOTICE]);
    runUntilDone(off.game);
    const flagged = session(off.game).history.at(-1)!;
    expect(flagged.flags).toEqual(['zero']);
    expect(runCsv(flagged)).toContain('# Flags: zero (adjustments off when it ran;');
    off.game.dispose();
    const on = await assembled();
    expect(view(on.game).notices).toEqual([]);
    expect(view(on.game).checklist[2]?.done).toBe(true); // "zero the probe"
    expect(scan(on.game)).toBe(true);
    runUntilDone(on.game);
    const clean = session(on.game).history.at(-1)!;
    expect(clean.flags).toEqual([]);
    // Phase N8d: the screw 2 steps off reads 2 × 100 V/m too much on E and F; E1 is unchanged.
    // Q1 = 5 nC at 0.1 m: E = 4493.776 V/m (hand: 8.98755e9 · 5e-9 / 0.01); F = 1 nC · E.
    expect(clean.results?.fieldSum).toBeCloseTo(4493.776, 2);
    expect(flagged.results?.fieldSum).toBeCloseTo(4493.776 + 200, 2);
    expect(flagged.results?.force).toBeCloseTo(1e-9 * (4493.776 + 200), 10);
    expect(flagged.results?.fieldOne).toBeCloseTo(clean.results?.fieldOne ?? NaN, 9);
    expect(flagged.inputs.zeroError).toBe(200);
    expect(clean.inputs.zeroError).toBe(0);
  });

  it('the probe clipped the wrong way round: it goes, says so, is flagged and reads −E', async () => {
    const turnedAround = await assembled({ quarter: 2 });
    expect(view(turnedAround.game).notices).toEqual([WRONG_WAY_NOTICE]);
    expect(scan(turnedAround.game)).toBe(true);
    runUntilDone(turnedAround.game);
    const wrong = session(turnedAround.game).history.at(-1)!;
    expect(wrong.flags).toEqual(['probe:turned']);
    expect(runCsv(wrong)).toContain('probe:turned');
    expect(wrong.inputs.probeSense).toBe(-1);
    // Q1 = 5 nC at 0.1 m, no Q2: E1 = 4493.776 V/m real; the meter reads minus that, F = q·(−E).
    expect(wrong.results?.fieldOne).toBeCloseTo(-4493.776, 2);
    expect(wrong.results?.fieldSum).toBeCloseTo(-4493.776, 2);
    expect(wrong.results?.force).toBeCloseTo(-4.493776e-6, 9);
    // the theory is the real field
    expect(wrong.theory()?.fieldSum).toBeCloseTo(4493.776, 2);
    turnedAround.game.dispose();
    const right = await assembled();
    expect(view(right.game).notices).toEqual([]);
    expect(scan(right.game)).toBe(true);
    runUntilDone(right.game);
    expect(session(right.game).history.at(-1)!.inputs.probeSense).toBe(1);
  });

  it('refuses the probe turned across the rail, with the reason, still in hand', async () => {
    const { game, blocked } = await lab();
    expect(fitProbe(game, 1)).toBe(false);
    expect(blocked.at(-1)).toMatch(/Turned across/);
    expect(game.interaction.heldId).toBe(PROBE);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(scan(game)).toBe(true);
      runUntilDone(game, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps the probe in the save: Continue brings it back on the rail at r', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled({ r: 0.05 }, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters.probeDistance).toBe(0.05);
    expect(view(again).pose.piece?.('probe').slide).toBe(0.05);
  });
});
