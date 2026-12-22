import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import {
  act,
  assembleBoyle,
  benchView,
  BOYLE,
  BOYLE_PIECES as PIECES,
  fit,
  frames,
  pushPiston,
  runUntilDone,
} from '../../game/handBenchTesting';
import { bootTestGame, flush, placePlayer } from '../../game/testing';
import { basesAsBefore } from '../../game/stockTesting';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Boyle's law by hand (Phase N5-A): the desk, its three dials, three buttons, display and monitor
// are gone. A 60 mL glass syringe from cabinet E (E2: its scale's divisions, the resolution d, on
// its label) is clamped in the stand, its piston put in and drawn out to V0 with the nozzle open,
// a volume stop slid along the barrel to V; the pressure gauge's tube pushed onto the nozzle traps
// the air (RUN waits for it: with the nozzle open no air is trapped) and fixes V0 until it comes
// off. RUN is the piston pushed in to the stop; afterwards it is drawn back (RESET). Readings need
// their instruments (Q1): the syringe's scale reads V, the gauge p. The model, its inputs and its
// results are those of the desk station it replaces.

const STATION = BOYLE.station;
const P0 = 101325;

const view = (game: Game) => benchView(game, STATION);
const session = (game: Game) => view(game).session;

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { ...booted, blocked };
}

async function assembled(v0?: number, v?: number, storage?: MemorySaveStorage, tube = true) {
  const booted = await lab(storage);
  assembleBoyle(booted.game, v0, v, tube);
  return booted;
}

describe("Boyle's law by hand: assembly", () => {
  it('starts unassembled at its bench: no desk, the pieces on E2, RUN waits for the syringe', async () => {
    const { game } = await lab();
    for (const gone of [
      'boyle-desk',
      'boyle-dial-end',
      'boyle-dial-start',
      'boyle-dial-gauge',
      'boyle-run',
      'boyle-stop',
      'boyle-reset',
      'boyle-display',
      'boyle-monitor',
    ]) {
      expect(game.world.entity(`physics-lab/${gone}`), gone).toBeUndefined();
    }
    const v = view(game);
    expect(v.definition.presentation).toBe('physical-lab');
    expect(v.session.state).toBe('idle');
    expect(v.runBlock).toBe('Clamp a syringe in the stand first.');
    expect(v.assembled).toEqual(['stand']);
    expect([...(v.offered?.results ?? [])]).toEqual([]);
    for (const id of Object.values(PIECES)) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.stock.slotOf(id)?.shelf.id, id).toBe('E2');
    }
  });

  it('fits each piece where its step puts it; the gauge waits for V0; RUN waits for the gauge (no air trapped)', async () => {
    const { game, blocked } = await lab();
    expect(fit(game, BOYLE, PIECES.piston)).toBe(false);
    expect(blocked.at(-1)).toBe('Clamp a syringe in the stand first.');
    game.interaction.drop();
    frames(game, 0.5);
    // The 2 mL syringe sets d from its label.
    expect(fit(game, BOYLE, PIECES.coarse)).toBe(true);
    expect(session(game).parameters.syringeResolution).toBe(2e-6);
    expect(fit(game, BOYLE, PIECES.piston)).toBe(true);
    expect(view(game).runBlock).toBe('Draw the piston out to V0 first, the nozzle open.');
    // The gauge cannot go on before V0 is drawn: its step waits for that one.
    expect(fit(game, BOYLE, PIECES.gauge)).toBe(false);
    expect(blocked.at(-1)).toBe('Draw the piston out to V0 first, the nozzle open.');
    game.interaction.drop();
    frames(game, 0.5);
    // V0 drawn: the hand's position snapped to the model's settings (40 or 60 mL).
    expect(game.stations.slideByHand(PIECES.piston, 'slide', 41e-6)).toBe(true);
    expect(session(game).parameters.startVolume).toBe(40e-6);
    expect(view(game).runBlock).toBe('Clip the volume stop on the barrel first.');
    expect(fit(game, BOYLE, PIECES.stop)).toBe(true);
    expect(view(game).runBlock).toBe('Slide the stop to V first.');
    expect(game.stations.slideByHand(PIECES.stop, 'slide', 26e-6)).toBe(true);
    expect(session(game).parameters.endVolume).toBe(25e-6);
    expect(view(game).runBlock).toBe(
      "Push the gauge's tube onto the syringe's nozzle first: with the nozzle open no air is trapped.",
    );
    expect(pushPiston(game)).toBe(false);
    expect(blocked.at(-1)).toBe(
      "Push the gauge's tube onto the syringe's nozzle first: with the nozzle open no air is trapped.",
    );
    expect(fit(game, BOYLE, PIECES.gauge)).toBe(true);
    expect(view(game).runBlock).toBeNull();
    expect(game.entityStates.get(PIECES.piston, 'trigger')).toBe('run');
  });

  it('the trapped air fixes V0 until the gauge comes off; V is still slid freely', async () => {
    const { game } = await assembled();
    expect(session(game).parameters.startVolume).toBe(60e-6);
    expect(game.stations.slideByHand(PIECES.piston, 'slide', 40e-6)).toBe(false);
    expect(session(game).parameters.startVolume).toBe(60e-6);
    expect(game.stations.slideByHand(PIECES.stop, 'slide', 20e-6)).toBe(true);
    expect(session(game).parameters.endVolume).toBe(20e-6);
    // The gauge taken off: the nozzle open again, V0 drawn anew, the gauge back on.
    placePlayer(game, BOYLE.stand);
    frames(game, 0.1);
    expect(act(game, PIECES.gauge, 'detach')).toBe(true);
    game.interaction.drop();
    frames(game, 0.5);
    expect(game.stations.slideByHand(PIECES.piston, 'slide', 40e-6)).toBe(true);
    expect(session(game).parameters.startVolume).toBe(40e-6);
    expect(fit(game, BOYLE, PIECES.gauge)).toBe(true);
    expect(view(game).runBlock).toBeNull();
  });

  it('a reading needs its instrument: the syringe reads V and 1/V, the gauge p and p·V', async () => {
    const { game } = await lab();
    expect(fit(game, BOYLE, PIECES.syringe)).toBe(true);
    let offered = view(game).offered!;
    expect([...offered.results]).toEqual(['volume', 'inverseVolume']);
    expect([...offered.graphs]).toEqual([]);
    game.dispose();
    const { game: full } = await assembled();
    offered = view(full).offered!;
    expect([...offered.results]).toEqual(['volume', 'pressure', 'pressureVolume', 'inverseVolume']);
    expect([...offered.graphs]).toEqual(['pressure-volume', 'product-time']);
  });

  it("turns the gauge's range switch through d's presets", async () => {
    const { game } = await assembled();
    expect(session(game).parameters.gaugeResolution).toBe(1000);
    expect(act(game, PIECES.gauge, 'turn-up')).toBe(true);
    expect(session(game).parameters.gaugeResolution).toBe(5000);
  });
});

describe("Boyle's law by hand: the run", () => {
  it('RUN is the piston pushed in; the results those of the model; drawn back it resets', async () => {
    const { game } = await assembled(60e-6, 30e-6);
    const theory = session(game).predict({})!;
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    expect(pushPiston(game)).toBe(true);
    expect(session(game).state).toBe('running');
    const run = session(game).run!;
    expect(run.inputs).toMatchObject({
      startVolume: 60e-6,
      endVolume: 30e-6,
      gaugeResolution: 1000,
      syringeResolution: 1e-6,
      atmosphericPressure: P0,
    });
    expect(run.flags).toEqual([]);
    const pose = view(game).pose;
    for (let i = 0; i < 100_000 && session(game).state === 'running'; i++) {
      game.update(1 / 60);
      expect(pose.sample.volume).toBe(run.value('volume')); // one source for the drawn piston
    }
    expect(session(game).state).toBe('completed');
    const r = completed[0]!.results;
    // p·V = p0·V0: halved, the pressure doubles.
    expect(r.pressure).toBeCloseTo(theory.pressure!, 6);
    expect(r.pressure).toBeCloseTo(2 * P0, 6);
    expect(r.pressureVolume).toBeCloseTo(P0 * 60e-6, 9);
    expect(r.volume).toBeCloseTo(30e-6, 12);
    expect(game.state.progression.completedExperiments).toEqual(['boyle']);
    // After the run the piston is drawn back: RESET, the next push the next run.
    expect(game.entityStates.get(PIECES.piston, 'trigger')).toBe('reset');
    expect(pushPiston(game)).toBe(true);
    expect(session(game).state).toBe('configured');
    expect(session(game).history).toHaveLength(1);
    expect(pushPiston(game)).toBe(true);
    expect(session(game).state).toBe('running');
  });

  // 60 mL pushed to 30 mL in 10 s, the tube loose: the joint leaks, p = p0·(0.5 − 0.5^−0.5)/(−0.5)
  // = p0·1.828427 = 185 265 Pa (the law: 202 650 Pa), p·V = 5.558 J (p0·V0 = 6.0795 J).
  it('the gauge’s tube not pushed on firmly: it leaks, the run says so and p falls short of the law', async () => {
    const { game } = await assembled(60e-6, 30e-6, undefined, false);
    expect(view(game).notices).toEqual([
      "Still to do on the Pressure gauge, 0–300 kPa: Push the gauge's tube firmly onto the syringe's nozzle.",
    ]);
    const notes: string[] = [];
    game.events.subscribe('ExperimentNotice', ({ text }) => notes.push(text));
    expect(pushPiston(game)).toBe(true);
    expect(notes).toEqual(view(game).notices);
    runUntilDone(game, STATION);
    const record = session(game).history.at(-1)!;
    expect(record.flags).toEqual(['gauge:tube:undone']);
    expect(record.inputs.tubeSealed).toBe(0);
    expect(record.results!.volume).toBeCloseTo(30e-6, 12);
    expect(record.results!.pressure).toBeCloseTo(P0 * 1.828427, -1);
    expect(record.results!.pressureVolume).toBeCloseTo(P0 * 1.828427 * 30e-6, 2);
    expect(record.results!.pressureVolume).toBeLessThan(P0 * 60e-6 * 0.92);
    // The theory stays the law's: the measured pressure is below it.
    expect(record.theory()!.pressure).toBeCloseTo(2 * P0, 6);
    expect(record.results!.pressure).toBeLessThan(record.theory()!.pressure!);
    // Pushed on firmly (E at the gauge) the next run is the law's.
    expect(act(game, PIECES.gauge, 'finish')).toBe(true);
    expect(pushPiston(game)).toBe(true); // drawn back
    expect(pushPiston(game)).toBe(true);
    runUntilDone(game, STATION);
    const sealed = session(game).history.at(-1)!;
    expect(sealed.flags).toEqual([]);
    expect(sealed.results!.pressure).toBeCloseTo(2 * P0, 6);
  });

  it('runs the same at 30 and 144 frames per second', async () => {
    const results = [];
    for (const fps of [30, 144]) {
      const { game } = await assembled();
      expect(pushPiston(game)).toBe(true);
      runUntilDone(game, STATION, 1 / fps);
      const record = session(game).history.at(-1)!;
      results.push({ results: record.results, samples: [...record.sampleValues[1]!] });
      game.dispose();
    }
    expect(results[0]?.results).toBeDefined();
    expect(results[0]).toEqual(results[1]);
  });

  it('keeps its assembly in the save: Continue brings the pieces back fitted, V0 and V with them', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await assembled(40e-6, 20e-6, storage);
    expect(game.save()?.ok).toBe(true);
    await flush();
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(session(again).parameters).toMatchObject({ startVolume: 40e-6, endVolume: 20e-6 });
    expect(view(again).runBlock).toBeNull();
    placePlayer(again, BOYLE.stand);
    frames(again, 0.1);
    expect(pushPiston(again)).toBe(true);
    expect(session(again).state).toBe('running');
  });
});
