import { describe, expect, it } from 'vitest';
import type { InputAction } from '../../core/config';
import { EventBus } from '../../core/EventBus';
import { ENGLISH } from '../../core/i18n';
import { Logger } from '../../core/Logger';
import newtonJson from '../../content/experiments/newtons-second-law.json';
import ohmJson from '../../content/experiments/ohms-law.json';
import pendulumJson from '../../content/experiments/pendulum.json';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import { basesAsBefore, takeFromShelf } from '../../game/stockTesting';
import { actToEnd, bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { ExperimentDefinitionSchema } from '../../simulation/experiment';
import type { WorldEntity } from '../../world/World';
import { offered } from '../experiment/assembly';
import type { StationView } from '../experiment/StationSystem';
import { InputState } from '../player/InputState';
import { slotTarget } from '../storage/StockSystem';
import { guideSteps, nextStep } from '../storage/guide';
import {
  graphLead,
  hasReadings,
  isTablet,
  readableNow,
  simulatedParameters,
  simulationChoices,
  TABLET_REACH_M,
  TABLET_TABS,
  tabEnabled,
} from './tabletRules';
import { TabletSystem } from './TabletSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;
const LAB = 'physics-lab';
const TABLET = `${LAB}/tablet-1`;
/** The projectile launcher on the hall's open floor (projectile-motion). */
const LAUNCHER = `${LAB}/launcher`;
/**
 * A station across the hall with readings of its own (the lever by hand: its post's pointer), out of
 * the tablet's reach at the launcher. (Radioactive decay, here before, is by hand since Phase N5-C:
 * with nothing fitted it has nothing to read, whatever the distance.)
 */
const FAR = `${LAB}/lever`;
/** A station with no simulated setting (electrical power; by hand since Phase N4). */
const POWER = `${LAB}/power`;
/** The launcher's video camera (cabinet shelf A2): fitted, the launcher has readings (Q1). */
const CAMERA = `${LAB}/launcher-camera`;
/** Beside the launcher, where the tablet is carried (the launcher within its reach). */
const AT_LAUNCHER: [number, number, number] = [2.4, 0, 6.6];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
/** One press of `action`, read in a frame of its own. */
const press = (game: Game, action: InputAction) => {
  game.input.press(action);
  game.update(H);
  game.input.release(action);
  game.update(H);
};

/**
 * Walks the player along `points`, looking where they go, at a walk (0.1 m a frame): what is held
 * comes along.
 */
function walk(game: Game, points: readonly [number, number, number][]): void {
  let [fx, , fz] = game.state.player.position;
  for (const [tx, , tz] of points) {
    const yaw = Math.atan2(fx - tx, fz - tz); // facing the way (lookAt's yaw)
    const steps = Math.ceil(Math.hypot(tx - fx, tz - fz) / 0.1);
    for (let i = 1; i <= steps; i++) {
      placePlayer(game, [fx + ((tx - fx) * i) / steps, 0, fz + ((tz - fz) * i) / steps], yaw, -0.3);
      game.update(H);
    }
    [fx, fz] = [tx, tz];
  }
}

/**
 * The Physics hall, tablet 1 taken from its dock in cabinet A (shelf A4) and carried beside the
 * projectile launcher — by hand since Phase N3, its video camera (shelf A2) first fitted on it, so
 * it has readings (Q1), unless `camera` is false.
 */
async function holding(camera = true) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game); // the N7a bases where they stood before
  await game.scenes.load(LAB);
  frames(game, 0.5);
  if (camera) {
    takeFromShelf(game, CAMERA);
    walk(game, [
      [-3, 0, -10.2],
      [-3, 0, 6.6],
      [0.75, 0, 9.3],
    ]);
    expect(actToEnd(game, LAUNCHER, 'attach')).toBe(true);
    expect(game.entityStates.get(CAMERA, 'mount')).toBe(`${LAUNCHER}/camera`);
  }
  const slot = game.stock.slotOf(TABLET);
  if (!slot) throw new Error(`${TABLET} is in no cabinet's stock`);
  placePlayer(game, [slot.center[0], 0, -10.2]); // before cabinet A, clear of its doors' swing
  lookAt(game, [slot.center[0], slot.center[1] + 0.35, slot.center[2]]); // lifted out of its shelf
  if (game.entityStates.get(`${LAB}/cabinet-a`, 'open') !== true) {
    expect(game.interaction.perform(`${LAB}/cabinet-a`, 'open')).toBe(true);
  }
  frames(game, 0.6);
  expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
  frames(game, 0.5);
  const tablet = game.world.entity(TABLET);
  if (!tablet) throw new Error(`${TABLET} was not taken`);
  expect(game.interaction.heldId).toBe(TABLET);
  // Along the north wall, down the hall's west side, then east beside the projectile lane.
  walk(game, [[-3, 0, -10.2], [-3, 0, 6.6], AT_LAUNCHER]);
  expect(game.interaction.heldId).toBe(TABLET);
  frames(game, 0.3);
  const commands: GameEvents['ExperimentCommand'][] = [];
  const blocked: string[] = [];
  game.events.subscribe('ExperimentCommand', (c) => commands.push(c));
  game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { game, tablet, commands, blocked };
}

describe('the lab tablet in the Physics hall', () => {
  it('is six items in cabinet A (its dock on A4, the rest on A3), none in the world at first', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    basesAsBefore(game); // the N7a bases where they stood before
    await game.scenes.load(LAB);
    expect([...game.world.allEntities()].filter((e) => isTablet(e.item))).toEqual([]);
    const shelves = [1, 2, 3, 4, 5, 6].map((n) => {
      const id = `${LAB}/tablet-${n}`;
      const slot = game.stock.slotOf(id);
      expect(slot?.item.id).toBe('lab-tablet');
      expect(slot?.item.physical.body).toBe('dynamic');
      expect(game.stock.isStored(id)).toBe(true);
      return slot?.shelf.id;
    });
    expect(shelves).toEqual(['A4', 'A4', 'A4', 'A3', 'A3', 'A3']);
    expect(game.tablet.holding).toBeNull();
    expect(game.tablet.reachable()).toEqual([]);
    expect(game.tablet.openPanel()).toBe(false);
  });

  it('held, E opens its panel (not a set-down) and F sets it down', async () => {
    const { game } = await holding();
    const opened: string[] = [];
    const released: string[] = [];
    game.events.subscribe('TabletOpened', ({ tabletId }) => opened.push(tabletId));
    game.events.subscribe('ObjectReleased', ({ reason }) => released.push(reason));
    expect(game.tablet.holding?.id).toBe(TABLET);
    press(game, 'interact');
    expect(game.tablet.open).toBe(true);
    expect(opened).toEqual([TABLET]);
    expect(game.interaction.heldId).toBe(TABLET); // still in the hands
    expect(released).toEqual([]);
    game.tablet.close();
    expect(game.tablet.open).toBe(false);
    lookAt(game, [2.4, 0, 5.6]); // the floor ahead
    frames(game, 0.1);
    press(game, 'secondary');
    frames(game, 0.5);
    expect(released).toEqual(['set-down']);
    expect(game.interaction.heldId).toBeNull();
    expect(game.tablet.holding).toBeNull();
  });

  it('closes its panel when it is let go', async () => {
    const { game } = await holding();
    const closed: unknown[] = [];
    game.events.subscribe('TabletClosed', (e) => closed.push(e));
    expect(game.tablet.openPanel()).toBe(true);
    game.interaction.drop();
    game.update(H);
    expect(game.tablet.open).toBe(false);
    expect(closed).toHaveLength(1);
  });

  it('Connect offers the stations within reach that have readings, nearest first', async () => {
    const { game, tablet } = await holding();
    const near = game.tablet.reachable();
    expect(near.map((v) => v.id)).toContain(LAUNCHER);
    expect(near.map((v) => v.id)).not.toContain(FAR);
    let last = 0;
    for (const view of near) {
      expect(hasReadings(view.definition)).toBe(true);
      const entity = game.world.entity(view.id);
      const [x, , z] = entity!.pose.position;
      const d = Math.hypot(x - tablet.pose.position[0], z - tablet.pose.position[2]);
      expect(d).toBeLessThanOrEqual(TABLET_REACH_M);
      expect(d).toBeGreaterThanOrEqual(last);
      last = d;
    }
  });

  it('offers the launcher by hand only once an instrument on it reads it: the camera or the tape', async () => {
    const { game } = await holding(false);
    expect(game.tablet.reachable().map((v) => v.id)).not.toContain(LAUNCHER);
    expect(game.tablet.connect(LAUNCHER)).toMatch(/nothing for the tablet to read/);
  }, 60_000);

  it('offers the stations by hand only once an instrument reads them: not the air track or Ohm’s law unassembled', async () => {
    const { game } = await holding();
    const near = () => game.tablet.reachable().map((v) => v.id);
    // Before Ohm's law's bench (where its desk stood): neither it nor its neighbour, electrical
    // power (by hand since Phase N4), unassembled, is offered.
    walk(game, [
      [5.1, 0, 6.6],
      [5.1, 0, 5.05],
    ]);
    expect(game.interaction.heldId).toBe(TABLET);
    expect(near()).not.toContain(`${LAB}/power`);
    expect(near()).not.toContain(`${LAB}/circuit`);
    expect(game.tablet.connect(`${LAB}/circuit`)).not.toBeNull();
    // Before the air track: F = m·g from its settings is offered, but no instrument reads it yet.
    walk(game, [
      [5.1, 0, 6.6],
      [-3, 0, 6.6],
      [-3, 0, -10.2],
      [19, 0, -10.2],
      [19, 0, -5.1],
    ]);
    expect(game.interaction.heldId).toBe(TABLET);
    expect([...(game.stations.view(`${LAB}/newton`)?.offered?.results ?? [])]).toEqual([
      'force',
      'forcePerMass',
    ]);
    expect(near()).toContain(`${LAB}/lever`);
    expect(near()).not.toContain(`${LAB}/newton`);
  }, 60_000);

  it('connects only within reach, to something with readings; disconnects', async () => {
    const { game } = await holding();
    const links: (string | null)[] = [];
    game.events.subscribe('TabletConnected', ({ stationId }) => links.push(stationId));
    expect(game.tablet.connect(FAR)).toMatch(/Too far/);
    expect(game.tablet.connect(`${LAB}/launcher-cart`)).toMatch(/nothing for the tablet to read/);
    expect(game.tablet.connectedId).toBeNull();
    expect(game.tablet.connect(LAUNCHER)).toBeNull();
    expect(game.tablet.connectedId).toBe(LAUNCHER);
    expect(game.tablet.connected()?.definition.id).toBe('projectile-motion');
    game.tablet.disconnect();
    expect(game.tablet.connectedId).toBeNull();
    expect(links).toEqual([LAUNCHER, null]);
  });

  it('opens only Connect until a station is connected, then the tabs it has', async () => {
    const { game } = await holding();
    expect(TABLET_TABS.filter((t) => game.tablet.tabEnabled(t))).toEqual(['connect']);
    game.tablet.connect(LAUNCHER);
    // The launcher plots its runs, has steps and a gravity setting no real lab can make.
    expect(TABLET_TABS.filter((t) => game.tablet.tabEnabled(t))).toEqual([...TABLET_TABS]);
    // A station without a simulated setting: no Simulation tab (read from its view).
    const power = game.stations.view(POWER);
    expect(power && tabEnabled('simulation', power)).toBe(false);
    expect(power && tabEnabled('runs', power)).toBe(true);
  });

  it('sets a simulated setting only to a preset, through the station (simulate), no command', async () => {
    const { game, commands } = await holding();
    expect(game.tablet.setSimulated('gravity', 1.62)).toMatch(/Connect the tablet/);
    game.tablet.connect(LAUNCHER);
    const session = () => game.stations.view(LAUNCHER)!.session;
    expect(session().parameters.gravity).toBe(9.81); // Earth by default
    expect(game.tablet.setSimulated('gravity', 1.62)).toBeNull();
    expect(session().parameters.gravity).toBe(1.62);
    // A value on the dial's grid but not a preset, and a setting a real lab makes: refused here.
    expect(game.tablet.setSimulated('gravity', 5)).toMatch(/values offered/);
    expect(game.tablet.setSimulated('velocity', 10)).toMatch(/does not set/);
    expect(session().parameters.gravity).toBe(1.62);
    expect(game.tablet.setSimulated('gravity', 9.81)).toBeNull();
    expect(session().parameters.gravity).toBe(9.81);
    expect(commands).toEqual([]);
  });

  it('only reads: opening, connecting and every tab send no command', async () => {
    const { game, commands } = await holding();
    press(game, 'interact');
    game.tablet.connect(LAUNCHER);
    for (const tab of TABLET_TABS) game.tablet.tabEnabled(tab);
    game.tablet.reachable();
    game.tablet.connected();
    game.tablet.close();
    frames(game, 1);
    expect(commands).toEqual([]);
    expect(game.stations.view(LAUNCHER)?.session.history).toHaveLength(0);
  });
});

// ---- the system alone, with stand-ins for the station and the world ----------------------------

const definition = ExperimentDefinitionSchema.parse(pendulumJson);

function standIns(refusal: string | null = null) {
  const events = new EventBus<GameEvents>(Logger.create('warn'));
  const tablet = entity('room/tablet', [0, 0.9, 0], ['tablet']);
  const rig = entity('room/rig', [1, 0.9, 0], []);
  const far = entity('room/far', [9, 0.9, 0], []);
  const entities = new Map([tablet, rig, far].map((e) => [e.id, e]));
  const parameters: Record<string, number> = { length: 1, angle: 10, gravity: 9.81 };
  const session = {
    parameters,
    state: 'configured',
    history: [],
    run: null as { runId: string } | null,
  };
  const read: string[] = [];
  const view = (id: string) =>
    id === rig.id || id === far.id
      ? ({
          id,
          definition,
          session,
          setup: [],
          checklist: [{ instruction: 'Read the board.', done: true }],
        } as unknown as StationView)
      : null;
  const asked: unknown[] = [];
  const hands = { heldEntity: tablet as WorldEntity | null, setDown: () => true };
  const system = new TabletSystem({
    state: { session: { phase: 'playing', paused: false } } as unknown as GameState,
    input: new InputState(),
    events,
    world: {
      allEntities: () => entities.values(),
      entity: (id: string) => entities.get(id),
      activeRooms: [{ id: 'room' }] as never,
    },
    stations: {
      view,
      simulate: (...args: [string, string, number]) => {
        asked.push(args);
        return refusal;
      },
      readResults: (id: string) => {
        read.push(id);
        return true;
      },
    },
    hands,
    aimTakesHeld: () => false,
    texts: ENGLISH,
  });
  const commands: GameEvents['ExperimentCommand'][] = [];
  const links: (string | null)[] = [];
  events.subscribe('ExperimentCommand', (c) => commands.push(c));
  events.subscribe('TabletConnected', ({ stationId }) => links.push(stationId));
  return { system, entities, hands, asked, commands, links, rig, far, session, read };
}

function entity(id: string, position: [number, number, number], tags: string[]): WorldEntity {
  return {
    id,
    roomId: 'room',
    item: { tags, physical: { body: 'dynamic' } },
    pose: { position, rotation: [0, 0, 0, 1] },
    params: {},
  } as unknown as WorldEntity;
}

describe('TabletSystem', () => {
  it('asks the station to simulate (its rules decide); a refusal is shown, nothing else sent', () => {
    const { system, asked, commands, rig } = standIns(
      'Stop the run before changing its parameters.',
    );
    expect(system.connect(rig.id)).toBeNull();
    expect(system.setSimulated('gravity', 1.62)).toBe(
      'Stop the run before changing its parameters.',
    );
    expect(asked).toEqual([[rig.id, 'gravity', 1.62]]);
    expect(commands).toEqual([]);
  });

  it('sets only through the station, never a command of its own', () => {
    const { system, asked, commands, rig } = standIns(null);
    system.connect(rig.id);
    expect(system.setSimulated('gravity', 24.79)).toBeNull();
    expect(asked).toEqual([[rig.id, 'gravity', 24.79]]);
    expect(commands).toEqual([]);
  });

  it('loses the link when its station goes or is left behind', () => {
    const { system, entities, links, rig, far } = standIns();
    expect(system.connect(far.id)).toMatch(/Too far/);
    expect(system.connect(rig.id)).toBeNull();
    system.update(0.6);
    expect(system.connectedId).toBe(rig.id);
    entities.delete(rig.id); // its scene left
    system.update(0.6);
    expect(system.connectedId).toBeNull();
    expect(links).toEqual([rig.id, null]);
  });

  it('a completed run’s results on its screen count as read, once per run (the guide’s step)', () => {
    const { system, rig, session, read, commands } = standIns();
    expect(system.resultsShown()).toBe(false); // not connected
    expect(system.connect(rig.id)).toBeNull();
    expect(system.resultsShown()).toBe(false); // no completed run
    session.state = 'completed';
    session.run = { runId: 'run-1' };
    expect(system.resultsShown()).toBe(true);
    expect(system.resultsShown()).toBe(false); // the same run: once
    expect(read).toEqual([rig.id]);
    session.run = { runId: 'run-2' };
    expect(system.resultsShown()).toBe(true);
    expect(read).toEqual([rig.id, rig.id]);
    expect(commands).toEqual([]); // read through the station's rule, no command
  });

  it('keeps each tablet’s own link, and none without a tablet in the hands', () => {
    const { system, hands, rig } = standIns();
    system.connect(rig.id);
    const held = hands.heldEntity;
    hands.heldEntity = null;
    expect(system.connectedId).toBeNull();
    expect(system.reachable()).toEqual([]);
    expect(system.connect(rig.id)).toMatch(/Take a tablet/);
    hands.heldEntity = held;
    expect(system.connectedId).toBe(rig.id);
  });
});

describe('tablet rules', () => {
  it('calls the graph live only while the run goes on', () => {
    expect(graphLead('configured', ENGLISH)).toBe('');
    expect(graphLead('running', ENGLISH)).toMatch(/^Live/);
    expect(graphLead('completed', ENGLISH)).toBe('The last run, as it was measured.');
    expect(graphLead('stopped', ENGLISH)).toBe('The last run, as it was measured.');
  });

  it('offers the gravity presets, Earth (the real lab’s) first, each marked', () => {
    const [gravity] = simulatedParameters(definition);
    expect(gravity?.id).toBe('gravity');
    expect(simulatedParameters(definition)).toHaveLength(1);
    const choices = simulationChoices(gravity!, ENGLISH);
    expect(choices.map((c) => [c.label, c.value, c.real])).toEqual([
      ['Earth', 9.81, true],
      ['Moon', 1.62, false],
      ['Mars', 3.71, false],
      ['Jupiter', 24.79, false],
    ]);
  });

  it('reads a station assembled by hand only once an instrument that reads it is fitted (Q1)', () => {
    const none = { results: new Set<string>(), graphs: new Set<string>() };
    expect(readableNow({ definition, offered: none })).toBe(false);
    expect(readableNow({ definition, offered: { ...none, results: new Set(['period']) } })).toBe(
      true,
    );
    const graph = definition.graphs[0]!.id;
    expect(readableNow({ definition, offered: { ...none, graphs: new Set([graph]) } })).toBe(true);
    // A desk station brings its own instruments (Decision N2-2): no `offered`, all it has.
    expect(readableNow({ definition })).toBe(true);
  });

  it('reads the air track by its timer (with its gates) or motion sensor, never by F = m·g alone', () => {
    const newton = ExperimentDefinitionSchema.parse(newtonJson);
    const fitted = (...pieces: string[]) => ({
      definition: newton,
      offered: offered(newton, (p) => pieces.includes(p)),
    });
    expect([...fitted().offered.results]).toEqual(['force', 'forcePerMass']);
    expect(readableNow(fitted())).toBe(false);
    expect(readableNow(fitted('gate-a', 'gate-b'))).toBe(false);
    expect(readableNow(fitted('timer'))).toBe(true); // assembled: fitted with both gates
    expect(readableNow(fitted('motion-sensor'))).toBe(true);
  });

  it('reads Ohm’s law by its meters in the circuit', () => {
    const ohm = ExperimentDefinitionSchema.parse(ohmJson);
    const wired = (...pieces: string[]) => ({
      definition: ohm,
      offered: offered(ohm, (p) => pieces.includes(p)),
    });
    expect(readableNow(wired('board', 'supply', 'leads', 'resistor', 'switch'))).toBe(false);
    expect(readableNow(wired('ammeter'))).toBe(true);
    expect(readableNow(wired('voltmeter'))).toBe(true);
  });

  it('enables the tabs from what the station has', () => {
    expect(TABLET_TABS.filter((t) => tabEnabled(t, null))).toEqual(['connect']);
    const noSteps = { definition: { ...definition, procedure: [] }, setup: [] };
    expect(tabEnabled('guide', noSteps)).toBe(false);
    const noGraphs = { definition: { ...definition, graphs: [] }, setup: [] };
    expect(tabEnabled('graph', noGraphs)).toBe(false);
    expect(tabEnabled('runs', noGraphs)).toBe(true);
    const real = {
      definition: {
        ...definition,
        parameters: definition.parameters.map((p) => ({ ...p, simulated: false })),
      },
      setup: [],
    };
    expect(tabEnabled('simulation', real)).toBe(false);
  });

  it('builds the guide from the station’s setup and checklist, ticked as they are', () => {
    const steps = guideSteps(
      {
        setup: [
          { step: { instruction: 'Clamp the stand.' }, done: true },
        ] as unknown as StationView['setup'],
        checklist: [
          { instruction: 'Set L.', done: false },
          { instruction: 'Run.', done: false },
        ],
      },
      ENGLISH,
    );
    expect(steps).toEqual([
      { kind: 'setup', text: 'Clamp the stand.', done: true },
      { kind: 'procedure', text: 'Set L.', done: false },
      { kind: 'procedure', text: 'Run.', done: false },
    ]);
    expect(nextStep(steps)).toBe(1);
    expect(nextStep(steps.map((s) => ({ ...s, done: true })))).toBe(3);
  });
});
