import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { BEFORE_STATION_SHELF, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemoryRunHistoryStore } from '../../persistence/runHistory';
import { MemorySaveStorage } from '../../persistence/SaveSystem';

const H = 1 / 60;
const LAB = 'physics-lab'; // the Physics scene: the launcher's pad in Kinematics (Phase N11)
const K = 'phys-kinematics';
const CHEM = 'chemistry-lab';
// A desk station: the galvanic cell's in the Chemistry Lab (the Physics hall's desks are gone since
// Phases N3–N4: their stations are worked by hand).
const DESK = `${CHEM}/galvanic`;
const DIAL = `${CHEM}/galvanic-dial-left`; // c_L: 1 → 0.1 mol/L lowered
const METER = `${CHEM}/galvanic-dial-meter`;
const RUN = `${CHEM}/galvanic-run`;
const RESET = `${CHEM}/galvanic-reset`;
const LAUNCHER = `${K}/launcher`;
const TAPE = `${K}/launcher-tape`;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const session = (game: Game, station: string) => game.stations.view(station)!.session;
const runToEnd = (game: Game, station: string) => {
  for (let i = 0; session(game, station).state === 'running' && i < 100_000; i++) game.update(H);
};
/** The launcher's cord (Phase N3: by hand, no RUN button). */
const fire = (game: Game) => act(game, LAUNCHER, 'trigger');
/** The tape measure taken from shelf PM1 behind the launcher and hooked on its foot (its resolution). */
function fitTape(game: Game): void {
  takeFromShelf(game, TAPE, BEFORE_STATION_SHELF);
  walk(game, [AT_LAUNCHER]);
  expect(act(game, LAUNCHER, 'attach')).toBe(true);
}
/** Before the launcher, at its front (its pad's east side, between it and the lane's wall). */
const AT_LAUNCHER: Vec3 = [4.5, 0, -4];

/** New game (developer jumps: setup only). */
async function booted(storage = new MemorySaveStorage(), history = new MemoryRunHistoryStore()) {
  const result = await bootTestGame({ storage, history });
  await result.game.newGame('researcher-male');
  return result;
}
/** The Chemistry Lab, where the desk is. */
async function atDesk(game: Game): Promise<void> {
  await game.scenes.load(CHEM);
  frames(game, 0.5);
}
/** The Physics Lab, a ball loaded into the launcher. */
async function atLauncher(game: Game): Promise<void> {
  await game.scenes.load(LAB);
  frames(game, 1);
  placePlayer(game, [1.25, 0, -3.4] as Vec3); // before the cart, inside Kinematics' door
  expect(act(game, `${K}/ball-1`, 'grab')).toBe(true);
  // Carried to the launcher (it is loaded with both hands, from within an arm's reach of it).
  walk(game, [[2.4, 0, -3.4] as Vec3, [2.4, 0, -4.9] as Vec3, [4.5, 0, -4.9] as Vec3, AT_LAUNCHER]);
  expect(act(game, LAUNCHER, 'load')).toBe(true);
  frames(game, 4); // the step up, then both hands: the ball seated in the barrel
  expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(`${K}/ball-1`);
}

describe('station run history in the game', () => {
  it('records each station’s runs through its own controls; leaving keeps the history', async () => {
    const { game } = await booted();
    await atDesk(game);
    act(game, RUN, 'run');
    runToEnd(game, DESK);
    act(game, DIAL, 'lower'); // c_L 1 → 0.1 mol/L
    act(game, RESET, 'reset');
    act(game, RUN, 'run');
    runToEnd(game, DESK);
    const desk = session(game, DESK).history;
    expect(desk.map((r) => [r.sequence, r.status, r.inputs.leftConcentration])).toEqual([
      [1, 'completed', 1],
      [2, 'completed', 0.1],
    ]);
    await atLauncher(game);
    fire(game);
    runToEnd(game, LAUNCHER);
    expect(session(game, LAUNCHER).history.map((r) => r.status)).toEqual(['completed']);

    // Out to the hub and back: the sessions, and so their histories, are the same.
    await game.scenes.load('simlab-hub');
    await atDesk(game);
    expect(session(game, DESK).history).toEqual(desk);
    expect(session(game, DESK).history[0]).toBe(desk[0]); // the very records

    // A run cut short by leaving is kept too, as stopped.
    act(game, RESET, 'reset');
    act(game, RUN, 'run');
    frames(game, 0.3); // its run takes seconds
    expect(session(game, DESK).state).toBe('running');
    await game.scenes.load('simlab-hub');
    await atDesk(game);
    expect(session(game, DESK).history.map((r) => r.status)).toEqual([
      'completed',
      'completed',
      'stopped',
    ]);
  });

  it('never puts the history in the save: the run history store brings it back on Continue', async () => {
    const storage = new MemorySaveStorage();
    const history = new MemoryRunHistoryStore();
    const { game } = await booted(storage, history);
    await atDesk(game);
    act(game, DIAL, 'lower'); // c_L 1 → 0.1 mol/L
    act(game, RUN, 'run');
    runToEnd(game, DESK);
    expect(session(game, DESK).history).toHaveLength(1);
    await atLauncher(game);
    fire(game);
    runToEnd(game, LAUNCHER);
    const saved = game.save();
    if (!saved?.ok) throw new Error('save failed');
    const text = JSON.stringify(saved.value);
    // Plain settings only: no run, no record, no sample (a run alone has hundreds of numbers).
    expect(text).not.toContain('#1');
    // (As keys: the Chemistry Lab's own ids and settings name samples — a dial "sample", the
    // collision-theory table.)
    expect(text).not.toMatch(/"(history|samples?|sampleValues|theory|results?)":/i);
    // The guide's milestones are this playthrough's: written once reached, never a false for each
    // milestone of every station (the physics guides' notes added ~1.7 kB of them).
    expect(text).not.toMatch(/"milestone\.[^"]+":false/);
    // A station's settings take under 300 characters (32 stations, 4.6 kB at Phase T-4; a station
    // assembled by hand, Phase N3, also keeps a done flag per setup step: up to 25 of them, 8.4 kB
    // with 37 entities' states); one run alone would take thousands. Each object's pose saved
    // (`world.objects`: here the 33 bases set where they stood before Phase N7, one pose each)
    // takes under 150.
    const states = Object.keys(saved.value.world.entityStates).length;
    const poses = Object.keys(saved.value.world.objects).length;
    expect(text.length).toBeLessThan(800 + 300 * states + 150 * poses);
    expect(saved.value.world.entityStates[DESK]).toMatchObject({ 'param.leftConcentration': 0.1 });
    game.dispose();

    await flush();

    // The same browser: the dials from the save, the runs from the run history store (Continue
    // comes back to the Physics Lab, where it was saved; then the Chemistry Lab's desk).
    const { game: again } = await bootTestGame({ storage, history });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.2);
    expect(session(again, LAUNCHER).history.map((r) => r.runId)).toEqual([`${LAUNCHER}#1`]);
    await atDesk(again);
    await flush();
    expect(session(again, DESK).parameters.leftConcentration).toBe(0.1);
    expect(session(again, DESK).history.map((r) => r.runId)).toEqual([`${DESK}#1`]);
    again.dispose();

    // A run history that is empty (another browser, or one that could not keep it): none.
    const { game: other } = await bootTestGame({ storage });
    expect((await other.continueGame()).ok).toBe(true);
    await flush();
    frames(other, 0.2);
    // (The first Continue saved again in the Chemistry Lab, as a scene change does.)
    await atDesk(other);
    expect(session(other, DESK).parameters.leftConcentration).toBe(0.1);
    expect(session(other, DESK).history).toEqual([]);
    await other.scenes.load(LAB);
    expect(session(other, LAUNCHER).history).toEqual([]);
  });

  it('saves each instrument resolution like a dial; an older save without one gets the default', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await booted(storage);
    await atDesk(game);
    expect(act(game, METER, 'raise')).toBe(true); // the voltmeter's d: 0.01 → 0.1 V
    await atLauncher(game);
    fitTape(game);
    expect(act(game, TAPE, 'turn-down')).toBe(true); // the tape's graduation: 0.01 → 0.001 m
    const saved = game.save();
    if (!saved?.ok) throw new Error('save failed');
    expect(saved.value.world.entityStates[DESK]).toMatchObject({
      'param.voltmeterResolution': 0.1,
    });
    expect(saved.value.world.entityStates[LAUNCHER]).toMatchObject({ 'param.resolution': 0.001 });
    game.dispose();

    /** The resolutions Continue restores from the save, edited first. */
    const KEYS = [
      [DESK, 'param.voltmeterResolution'],
      [LAUNCHER, 'param.resolution'],
    ] as const;
    const restored = async (edit: (states: Record<string, unknown>, key: string) => void) => {
      type Save = { world: { entityStates: Record<string, Record<string, unknown>> } };
      const data = JSON.parse(storage.read('simlab.save.slot-1') ?? '') as Save;
      for (const [id, key] of KEYS) edit(data.world.entityStates[id]!, key);
      const copy = new MemorySaveStorage();
      copy.write('simlab.save.slot-1', JSON.stringify(data));
      const { game: again } = await bootTestGame({ storage: copy });
      expect((await again.continueGame()).ok).toBe(true);
      await flush();
      frames(again, 0.2);
      const launcher = session(again, LAUNCHER).parameters.resolution;
      await atDesk(again);
      const values = [session(again, DESK).parameters.voltmeterResolution, launcher];
      again.dispose();
      return values;
    };
    expect(await restored(() => {})).toEqual([0.1, 0.001]);
    // A save from before Phase 6C.4 has no resolution: the default, as for any new setting.
    expect(await restored((states, key) => Reflect.deleteProperty(states, key))).toEqual([
      0.01, 0.01,
    ]);
    // A value no dial can reach (an edited file) is refused like any out-of-range setting.
    for (const bad of [0, -0.01, 1, '0.1']) {
      const values = await restored((states, key) => {
        states[key] = bad;
      });
      expect(values).toEqual([0.01, 0.01]);
    }
  });

  it('reads the results with no current run while the history keeps runs; refuses with none', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await booted(storage);
    const viewed: string[] = [];
    const blocked: string[] = [];
    game.events.subscribe('ExperimentResultsViewed', ({ stationId }) => viewed.push(stationId));
    game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
    const read = (g: Game, monitor: string) => act(g, monitor, 'view-results');
    // The desk's results monitor; the launcher's landing read on its tape (by hand, no monitor).
    const [BAY_MONITOR, LAUNCHER_MONITOR] = [`${CHEM}/galvanic-monitor`, TAPE];
    const NONE = 'No results yet: run the experiment first.';

    await atDesk(game);
    // Nothing run yet: refused with the reason, as before.
    expect(read(game, BAY_MONITOR)).toBe(false);
    expect(blocked).toEqual([NONE]);
    // A current run: read as before.
    act(game, RUN, 'run');
    runToEnd(game, DESK);
    expect(read(game, BAY_MONITOR)).toBe(true);
    // RESET: no current run, but the history keeps it, so the monitor still opens.
    act(game, RESET, 'reset');
    expect(session(game, DESK).run).toBeNull();
    expect(session(game, DESK).history).toHaveLength(1);
    expect(read(game, BAY_MONITOR)).toBe(true);
    // The launcher the same way: a shot, RESET, still readable.
    await atLauncher(game);
    fitTape(game);
    fire(game);
    runToEnd(game, LAUNCHER);
    // The station's RESET (by hand the next ball loaded is it): the history keeps the run.
    game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: 'reset' });
    expect(session(game, LAUNCHER).run).toBeNull();
    expect(read(game, LAUNCHER_MONITOR)).toBe(true);
    // Out to the hub and back: the sessions and their histories stay, and so does reading them.
    await game.scenes.load('simlab-hub');
    await atDesk(game);
    expect(read(game, BAY_MONITOR)).toBe(true);
    expect(session(game, DESK).history).toHaveLength(1); // reading changed nothing
    await game.scenes.load(LAB);
    frames(game, 0.5);
    expect(read(game, LAUNCHER_MONITOR)).toBe(true);
    expect(viewed).toEqual([DESK, DESK, LAUNCHER, DESK, LAUNCHER]);
    expect(blocked).toEqual([NONE]);
    const saved = game.save();
    if (!saved?.ok) throw new Error('save failed');
    game.dispose();

    // Continue: the history is not saved (Phase 6C.3), so there is nothing to read: refused.
    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.2);
    again.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
    expect(read(again, LAUNCHER_MONITOR)).toBe(false);
    await atDesk(again);
    expect(read(again, BAY_MONITOR)).toBe(false);
    expect(blocked).toEqual([NONE, NONE, NONE]);
    again.dispose();
  });
});
