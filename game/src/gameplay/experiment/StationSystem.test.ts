import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { aimAtMount, turnHeldTo } from '../../game/fitTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, lookAt, placePlayer, untilIdle } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import type { LauncherView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;
const ROOM = 'physics-lab'; // Phase N1: the launcher is in the hall's west end
const LAUNCHER = `${ROOM}/launcher`;
const BALL = `${ROOM}/ball-1`;
const TAPE = `${ROOM}/launcher-tape`;
// launcher base (0.75, 0, 8) + muzzle (0.1, 0.62, 0). D2: the launcher is a body physics rests on
// the floor (it is carried and set down), a few µm into it: heights are read to 0.1 mm, or from
// the station's own base where the model places the ball.
const LAUNCH: Vec3 = [0.85, 0.62, 8];
const R = 0.03; // ball radius
const DEG = Math.PI / 180;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};

/** Stands at `from` looking at `target` and checks what is focused. */
function face(game: Game, from: Vec3, target: Vec3, id: string) {
  placePlayer(game, from);
  lookAt(game, target);
  game.update(H);
  expect(game.interaction.focused?.id).toBe(id);
}

const press = (game: Game, key: 'interact' | 'secondary') => {
  untilIdle(game); // a press waits for an action acted out (the ball picked up off the floor)
  game.input.press(key);
  game.update(H);
  game.input.release(key);
};

/** E on `id`: its action performed, a two-handed one (a fit, a hang, a plug-in) to its end. */
const act = (game: Game, id: string, action: string) => actToEnd(game, id, action);
const view = (game: Game): LauncherView => {
  const station = game.stations.view(LAUNCHER);
  if (station?.kind !== 'launcher') throw new Error(`${LAUNCHER} is not a launcher station`);
  return station;
};
const ballPose = (game: Game) => game.world.entity(BALL)!.pose.position;

// By hand (Phase N3): no desk. v₀ is the speed knob slid along its 0.28 m slot (1–15 m/s), θ the
// barrel dragged about its pivot (its slide reads θ − 90°), g the tablet's simulation (D6), RUN
// the launcher's cord; STOP and RESET remain station commands (leaving the scene, another player).
const KNOB = 0.28;
const fire = (game: Game) => act(game, LAUNCHER, 'trigger');
const setSpeed = (game: Game, v: number) =>
  game.stations.slideByHand(LAUNCHER, 'knob', ((v - 1) / 14) * KNOB);
const setAngle = (game: Game, degrees: number) =>
  game.stations.slideByHand(LAUNCHER, 'barrel', degrees - 90);
const command = (game: Game, name: 'stop' | 'reset' | 'run') =>
  game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: name });

/** New game, then the developer jump to the Physics Lab (setup only: doors are tested elsewhere). */
async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage, content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1); // the balls settle on the cart
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { ...booted, blocked };
}

/** Takes ball-1 from the cart and loads it, through the real input path. */
function loadBall(game: Game) {
  face(game, [-2.1, 0, 6.75], [-2.1, 0.83, 5.75], BALL);
  press(game, 'interact');
  expect(game.interaction.heldId).toBe(BALL);
  untilIdle(game); // lifted off the cart into the hand
  // Carried over to the launcher (a jump there would leave the ball behind, dragged over the cart).
  walk(game, [[-0.55, 0, 8]]);
  loadHeld(game);
}

/**
 * E on the launcher with a projectile ball in the hand: not at once — a step up to the launcher,
 * then one hand steadies it and the other seats the ball in the barrel; played to its end.
 */
function loadHeld(game: Game) {
  face(game, [-0.55, 0, 8], [0.75, 0.2, 8], LAUNCHER); // holding: the launcher takes the ball
  expect(game.interaction.primaryAction(LAUNCHER)?.label).toBe('Load into the launcher');
  press(game, 'interact');
  expect(game.actions.current?.sequence.id).toBe('load');
  expect(view(game).loaded).toBe(false);
  untilIdle(game);
  expect(game.actions.current).toBeNull();
  expect(game.interaction.heldId).toBeNull();
  expect(view(game).loaded).toBe(true);
}

/** Closed-form flight for the station's launch height (ball's lowest point above the floor). */
function theory(v: number, angle: number, g: number) {
  const h = LAUNCH[1] - R;
  const vy = v * Math.sin(angle * DEG);
  const T = (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;
  return { T, R: v * Math.cos(angle * DEG) * T, H: h + (vy * vy) / (2 * g) };
}

describe('projectile station', () => {
  it('binds the launcher to its experiment session and mirrors the configuration', async () => {
    const { game } = await lab();
    const v = view(game);
    expect(v.definition.id).toBe('projectile-motion');
    expect(v.session.state).toBe('idle');
    expect(v.loaded).toBe(false);
    expect(v.launch).toEqual([expect.closeTo(0.85, 9), expect.closeTo(0.62, 4), 8]);
    expect(v.direction).toEqual([1, 0, 0]);
    expect(v.base).toBeCloseTo(0, 4); // D2: it stands on the floor: the model's y = 0 is there
    expect(v.landing).toBeNull();
    expect(v.runBlock).toBe('Load a projectile ball into the launcher first.');
    expect(v.checklist.map((s) => s.done)).toEqual([false, false, false, false, false]);
    for (const [key, value] of [
      ['velocity', 8],
      ['angle', 45],
      ['gravity', 9.81],
    ] as const) {
      expect(game.entityStates.get(LAUNCHER, `param.${key}`)).toBe(value);
    }
    expect(game.entityStates.get(LAUNCHER, 'state')).toBe('idle');
  });

  it('loads a held projectile ball; anything else is simply dropped', async () => {
    const { game, blocked } = await lab();
    // Not holding: the launcher offers no Load — it is picked up (D2: carried anywhere).
    face(game, [-0.55, 0, 8], [0.75, 0.2, 8], LAUNCHER);
    expect(game.interaction.primaryAction(LAUNCHER)?.id).toBe('grab');
    // Holding the desk lamp (not a projectile): the launcher is not even targeted; E drops it.
    face(game, [-2.567, 0, 9.8], [-2.567, 1.1, 8.8], 'physics-lab/lamp'); // on the teacher's bench
    press(game, 'secondary'); // the lamp's E is "Turn on"; F grabs it
    expect(game.interaction.heldId).toBe('physics-lab/lamp');
    placePlayer(game, [-0.55, 0, 8]);
    lookAt(game, [0.75, 0.2, 8]);
    game.update(H);
    expect(game.interaction.focused).toBeNull();
    press(game, 'interact');
    expect(game.interaction.heldId).toBeNull();

    loadBall(game);
    expect(game.physics.stats().driven).toBe(1);
    expect(ballPose(game)).toEqual([expect.closeTo(0.85, 9), expect.closeTo(0.62, 4), 8]);
    frames(game, 0.5); // out of the simulation: it stays at the launch point
    expect(ballPose(game)[1]).toBeCloseTo(0.62, 4);
    expect(view(game).session.state).toBe('configured');
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(BALL);
    expect(act(game, BALL, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('It is loaded: take it out of the launcher first.');
  });

  it('runs: the ball follows the model, lands where theory says, then belongs to physics', async () => {
    const { game } = await lab();
    const completed: GameEvents['ExperimentCompleted'][] = [];
    game.events.subscribe('ExperimentCompleted', (e) => completed.push(e));
    loadBall(game);
    expect(fire(game)).toBe(true);
    const run = view(game).session.run!;
    expect(run.inputs).toEqual({
      velocity: 8,
      angle: 45,
      gravity: 9.81,
      resolution: 0.01,
      height: 0.59,
      tapeZero: 0, // the setup inputs, as it should be (N8d)
      tapeSkew: 0,
    });
    // Every frame of the flight the drawn ball is exactly the model state.
    for (let i = 0; i < 600 && view(game).session.state === 'running'; i++) {
      game.update(H);
      const [x, y, z] = ballPose(game);
      expect(x).toBeCloseTo(LAUNCH[0] + run.value('x'), 9);
      expect(y).toBeCloseTo(view(game).base + R + run.value('y'), 9);
      expect(z).toBe(8);
    }
    const t = theory(8, 45, 9.81);
    expect(view(game).session.state).toBe('completed');
    expect(completed).toHaveLength(1);
    expect(completed[0]?.results['flight-time']).toBeCloseTo(t.T, 9);
    expect(completed[0]?.results.range).toBeCloseTo(t.R, 9);
    expect(ballPose(game)[0]).toBeCloseTo(LAUNCH[0] + t.R, 9); // landed there
    expect(game.physics.stats().driven).toBe(0); // physics owns it again
    // D2: a clean landing on the floor it was fired over: the line is the model's range.
    const landing = view(game).landing;
    expect(landing?.distance).toBeCloseTo(t.R, 9);
    expect(landing?.flags).toEqual([]);
    expect(view(game).followedUntil).toBe(Infinity);
    expect(view(game).session.history.at(-1)?.flags).toEqual([]);
    frames(game, 1);
    expect(ballPose(game)[1]).toBeCloseTo(R, 2); // resting on the floor
    expect(Math.abs(ballPose(game)[0] - (LAUNCH[0] + t.R))).toBeLessThan(0.05);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe('');
    expect(game.state.progression.completedExperiments).toContain('projectile-motion');
  });

  it('flies the same at any frame rate: samples, landing, final state, theory, real-time pace', async () => {
    // The Moon example (5 m/s, 45°, 1.62 m/s²) through the whole game loop. main.ts caps a frame
    // at 0.1 s, so 10 fps is the slowest real-time rate; 300 Hz is this project's laptop display.
    const rates: [string, number[]][] = [
      ...[300, 60, 30, 20, 15, 10].map((fps): [string, number[]] => [`${fps} fps`, [1 / fps]]),
      ['jittery', [1 / 144, 0.1, 1 / 60, 0.0371, 1 / 300, 0.08]],
    ];
    const t = theory(5, 45, 1.62);
    const flights = [];
    for (const [name, pattern] of rates) {
      const { game } = await lab();
      loadBall(game);
      expect(setSpeed(game, 5)).toBe(true); // the knob from 8 to 5 m/s
      expect(game.stations.simulate(LAUNCHER, 'gravity', 1.62)).toBeNull(); // the Moon (D6)
      fire(game);
      const run = view(game).session.run!;
      expect(run.inputs).toEqual({
        velocity: 5,
        angle: 45,
        gravity: 1.62,
        resolution: 0.01,
        height: 0.59,
        tapeZero: 0,
        tapeSkew: 0,
      });
      let elapsed = 0;
      for (let i = 0; view(game).session.state === 'running' && i < 5000; i++) {
        const dt = pattern[i % pattern.length] ?? H;
        game.update(dt);
        elapsed += dt;
        expect(game.physics.stats().driven).toBe(view(game).session.state === 'running' ? 1 : 0);
      }
      expect(view(game).session.state, name).toBe('completed');
      const landed = [...ballPose(game)];
      frames(game, 0.5); // physics owns the ball again: it must rest where the model landed it
      const count = run.sampleCount;
      flights.push({
        name,
        elapsed,
        longest: Math.max(...pattern),
        results: run.results,
        samples: [run.sampleTimes, ...run.sampleValues].map((s) =>
          Array.from(s.subarray(0, count)),
        ),
        final: ['x', 'y', 'vx', 'vy', 'speed'].map((v) => run.value(v)),
        landed,
        rested: [...ballPose(game)],
      });
    }
    const [reference] = flights;
    for (const f of flights) {
      // Bit-identical physics, whatever the frame rate: same samples, results, end state, landing.
      expect(f.samples, f.name).toEqual(reference?.samples);
      expect(f.results, f.name).toEqual(reference?.results);
      expect(f.final, f.name).toEqual(reference?.final);
      expect(f.landed, f.name).toEqual(reference?.landed);
      for (let k = 0; k < 3; k++) {
        expect(Math.abs((f.rested[k] ?? NaN) - (f.landed[k] ?? NaN)), f.name).toBeLessThan(1e-3);
      }
      // The run took its flight time in game time, ending within the frame that contains it.
      expect(f.elapsed, f.name).toBeGreaterThanOrEqual(t.T);
      expect(f.elapsed - f.longest, f.name).toBeLessThan(t.T);
    }
    expect(reference?.results?.['flight-time']).toBeCloseTo(t.T, 9);
    expect(reference?.results?.range).toBeCloseTo(t.R, 9);
    expect(reference?.landed[0]).toBeCloseTo(LAUNCH[0] + t.R, 9);
    expect(reference?.samples[0]?.length).toBe(Math.floor(t.T / 0.01) + 2); // every 10 ms + landing
  });

  it('STOP keeps the data and the ball where the measurement stopped; RESET reloads it', async () => {
    const { game, blocked } = await lab();
    loadBall(game);
    fire(game);
    frames(game, 0.3);
    command(game, 'stop'); // no STOP by hand: the station's rule (leaving the scene, LAN)
    const session = view(game).session;
    expect(session.state).toBe('stopped');
    const samples = session.run?.sampleCount ?? 0;
    expect(samples).toBeGreaterThan(15);
    const frozen = [...ballPose(game)];
    frames(game, 0.5);
    expect(ballPose(game)).toEqual(frozen); // neither model nor physics moves it
    expect(session.run?.sampleCount).toBe(samples);
    expect(act(game, BALL, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('Press RESET to put it back into the launcher.');
    expect(fire(game)).toBe(false); // nothing loaded: the cord offers nothing
    command(game, 'run');
    expect(blocked.at(-1)).toBe('This run starts at the launcher, by hand.');

    command(game, 'reset');
    expect(view(game).session.state).toBe('configured');
    expect(view(game).session.run).toBeNull();
    expect(ballPose(game)).toEqual([expect.closeTo(0.85, 9), expect.closeTo(0.62, 4), 8]);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(BALL);
  });

  it('RESET after a landing leaves a ball the player has picked up in their hands', async () => {
    const { game } = await lab();
    loadBall(game);
    fire(game);
    frames(game, 3);
    expect(view(game).session.state).toBe('completed');
    expect(act(game, BALL, 'grab')).toBe(true); // landed: an ordinary object again
    untilIdle(game); // on the floor: crouched to, taken once the hand is there
    command(game, 'reset');
    expect(view(game).session.state).toBe('idle');
    expect(game.interaction.heldId).toBe(BALL);
    expect(view(game).loaded).toBe(false);
  });

  it('by hand the next ball loaded is the next run: the last one is kept, no ball put back', async () => {
    const { game, blocked } = await lab();
    loadBall(game);
    expect(game.interaction.primaryAction(LAUNCHER)?.label).toBe('Pull the cord');
    expect(fire(game)).toBe(true);
    frames(game, 3);
    expect(view(game).session.state).toBe('completed');
    // Empty after the run: the cord offers nothing (no RESET by hand); RUN asked says where.
    expect(game.entityStates.get(LAUNCHER, 'trigger')).toBe('');
    expect(fire(game)).toBe(false);
    command(game, 'run');
    expect(blocked.at(-1)).toBe('This run starts at the launcher, by hand.');
    // Another ball from the cart, loaded: the finished run is done with, the landed ball stays.
    const landed = [...ballPose(game)];
    face(game, [-1.85, 0, 6.75], [-1.85, 0.83, 5.75], `${ROOM}/ball-2`);
    press(game, 'interact');
    expect(game.interaction.heldId).toBe(`${ROOM}/ball-2`);
    untilIdle(game);
    walk(game, [[-0.55, 0, 8]]);
    loadHeld(game);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(`${ROOM}/ball-2`);
    expect(view(game).session.state).toBe('configured');
    expect(view(game).session.run).toBeNull();
    expect(view(game).session.history).toHaveLength(1);
    expect(view(game).landing).toBeNull();
    for (let k = 0; k < 3; k++) expect(ballPose(game)[k]).toBeCloseTo(landed[k] ?? NaN, 3);
    expect(fire(game)).toBe(true);
  });

  it('RESET puts back the ball the world has now: one put away and taken out is a new entity', async () => {
    const { game } = await lab();
    /** A run that lands, then the ball grabbed, put away and taken out again (in the hands). */
    const landAndCarry = () => {
      fire(game);
      frames(game, 3);
      expect(view(game).session.state).toBe('completed');
      const landed = game.world.entity(BALL);
      expect(act(game, BALL, 'grab')).toBe(true);
      untilIdle(game);
      expect(game.inventory.stow()).toBe(true);
      expect(game.world.entity(BALL)).toBeUndefined();
      expect(game.inventory.takeOut(game.inventory.selected)).toBe(true);
      const ball = game.world.entity(BALL);
      expect(ball).not.toBe(landed);
      expect(game.interaction.heldEntity).toBe(ball);
    };

    loadBall(game);
    landAndCarry();
    command(game, 'reset'); // in the hands: it stays there
    expect(view(game).loaded).toBe(false);
    expect(game.interaction.heldId).toBe(BALL);
    expect(game.physics.stats().driven).toBe(0);

    loadHeld(game); // the ball in hand
    landAndCarry();
    frames(game, 0.3); // out of the player first: let go inside the capsule, it would go back in the bag
    game.interaction.drop();
    frames(game, 0.5);
    command(game, 'reset'); // lying in the hall: back into the launcher
    expect(view(game).loaded).toBe(true);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(BALL);
    // At the launch point where the launcher rests now (a ball knocked against its fork moved it µm).
    expect(ballPose(game)).toEqual(view(game).launch.map((c): unknown => expect.closeTo(c, 9)));
    expect(ballPose(game)).toEqual([
      expect.closeTo(0.85, 3),
      expect.closeTo(0.62, 3),
      expect.closeTo(8, 5),
    ]);
    expect(game.physics.body(BALL)?.driven).toBe(true); // the live body, out of the simulation
    expect(fire(game)).toBe(true);
    frames(game, 3);
    expect(view(game).session.state).toBe('completed');
    expect(ballPose(game)[0]).toBeCloseTo(LAUNCH[0] + theory(8, 45, 9.81).R, 1); // the drawn ball flew
  });

  it('unloading hands the ball back to the player', async () => {
    const { game } = await lab();
    loadBall(game);
    expect(act(game, LAUNCHER, 'unload')).toBe(true);
    expect(game.interaction.heldId).toBe(BALL);
    expect(view(game).session.state).toBe('idle');
    expect(game.physics.stats().driven).toBe(0);
  });

  it('sets v₀ and θ on the launcher by hand (snapped to the settings), g on the tablet; refused while it runs', async () => {
    const { game } = await lab();
    const changed: string[] = [];
    game.events.subscribe('ExperimentParameterChanged', (e) =>
      changed.push(`${e.parameterId}=${e.value}`),
    );
    expect(setSpeed(game, 8.6)).toBe(true); // between settings: the nearest, 8.5 m/s
    expect(setAngle(game, 41)).toBe(true); // 40°
    expect(game.stations.simulate(LAUNCHER, 'gravity', 3.71)).toBeNull();
    expect(changed).toEqual(['velocity=8.5', 'angle=40', 'gravity=3.71']);
    expect(game.entityStates.get(LAUNCHER, 'param.angle')).toBe(40); // the barrel drawn there
    expect(game.entityStates.get(LAUNCHER, 'knob')).toBeCloseTo((7.5 / 14) * KNOB, 12);
    expect(view(game).session.parameters).toEqual({
      velocity: 8.5,
      angle: 40,
      gravity: 3.71,
      resolution: 0.01,
    });
    expect(game.stations.slideValue(LAUNCHER, 'barrel')).toBe(-50);
    // Past either end of its slot or swing: its end (the model's range).
    expect(setSpeed(game, 30)).toBe(true);
    expect(view(game).session.parameters.velocity).toBe(15);
    expect(setAngle(game, -20)).toBe(true);
    expect(view(game).session.parameters.angle).toBe(0);
    // A command sets nothing: it is done with the apparatus; nor is v₀ a simulation.
    expect(game.stations.refusal(LAUNCHER, 'set', 'velocity', 5)).toBe(
      'Do this with the apparatus itself.',
    );
    expect(game.stations.simulate(LAUNCHER, 'velocity', 5)).toBe(
      'Only what no real lab can set is set as a simulation.',
    );
    // The hand slides: the barrel's rear half about the pivot, the knob along its slot.
    const slides = game.stations.handSlides(LAUNCHER)!;
    expect(slides.map((h) => h.id)).toEqual(['barrel', 'knob']);
    expect(slides[0]!.origin.map((c) => Math.round(c * 1e3) / 1e3)).toEqual([0.85, 0.62, 8]);
    expect(slides[0]!.range).toEqual([-90, 0]);
    setSpeed(game, 13);
    setAngle(game, 45);
    game.stations.simulate(LAUNCHER, 'gravity', 9.81); // back to Earth: lands ≈ 17.7 m away
    loadBall(game);
    expect(fire(game)).toBe(true);
    expect(game.stations.handSlides(LAUNCHER)).toBeNull();
    expect(setAngle(game, 30)).toBe(false);
    expect(view(game).session.parameters.angle).toBe(45);
  });

  it('drags the barrel up with the left button, about its pivot (HandleSystem)', async () => {
    const { game } = await lab();
    placePlayer(game, [0.75, 0, 9.3]);
    frames(game, 0.2); // standing where physics leaves the player, before looking
    // At 45° the barrel's rear half is behind and below the pivot: aim at its middle.
    const r = 0.18;
    const c = Math.cos(45 * DEG) * r;
    lookAt(game, [LAUNCH[0] - c, LAUNCH[1] - c, 8]);
    frames(game, 2 * H);
    expect(game.interaction.focused?.id).toBe(LAUNCHER);
    expect(game.interaction.clickAction(LAUNCHER)?.label).toBe('Drag the barrel');
    game.input.press('throw');
    frames(game, H);
    expect(game.handles.sliding).toEqual({ entityId: LAUNCHER, handleId: 'barrel' });
    // Raised to 60°: its rear half goes further down behind the pivot.
    const c60 = Math.cos(60 * DEG) * r;
    const s60 = Math.sin(60 * DEG) * r;
    lookAt(game, [LAUNCH[0] - c60, LAUNCH[1] - s60, 8]);
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(view(game).session.parameters.angle).toBe(60);
    expect(view(game).session.state).toBe('idle'); // a slide is no shot
  });

  it('takes the barrel where it is held: no jump to the view’s angle, then turned by the hand', async () => {
    const { game } = await lab();
    placePlayer(game, [0.75, 0, 9.3]);
    frames(game, 0.2);
    // At 45°, held 5 cm off its rear half's middle (within the aim's 0.1 m): seen from the pivot,
    // that point is 15° off the barrel.
    const r = 0.18;
    const at = (deg: number, off = 0): Vec3 => [
      LAUNCH[0] - Math.cos(deg * DEG) * r + Math.sin(deg * DEG) * off,
      LAUNCH[1] - Math.sin(deg * DEG) * r - Math.cos(deg * DEG) * off,
      8,
    ];
    lookAt(game, at(45, 0.05));
    frames(game, 2 * H);
    expect(game.interaction.clickAction(LAUNCHER)?.label).toBe('Drag the barrel');
    game.input.press('throw');
    frames(game, 2 * H);
    expect(game.handles.sliding).toEqual({ entityId: LAUNCHER, handleId: 'barrel' });
    expect(view(game).session.parameters.angle).toBe(45); // where it was
    // The hand turned 15° about the pivot (the same 5 cm off): the barrel turns 15°, to 60°.
    lookAt(game, at(60, 0.05));
    frames(game, 2 * H);
    game.input.release('throw');
    frames(game, H);
    expect(view(game).session.parameters.angle).toBe(60);
  });

  // The barrel is drawn above the base (its pivot 0.62 m up, the base's box 0.35 m): aimed at its
  // rear half from 2 m back, the view passed over the base and nothing was focused, so the barrel
  // offered no drag (e2e, 2026-12-04). Its aim boxes take in the barrel's swing too.
  it('aims at the barrel where it is drawn, from further back, at every angle', async () => {
    const { game } = await lab();
    placePlayer(game, [0.75, 0, 9.7]);
    frames(game, 0.2);
    const r = 0.18;
    for (const deg of [0, 30, 45, 60, 90]) {
      expect(setAngle(game, deg)).toBe(true);
      lookAt(game, [LAUNCH[0] - Math.cos(deg * DEG) * r, LAUNCH[1] - Math.sin(deg * DEG) * r, 8]);
      frames(game, 2 * H);
      expect(game.interaction.focused?.id, `${deg}°`).toBe(LAUNCHER);
      expect(game.interaction.clickAction(LAUNCHER)?.label, `${deg}°`).toBe('Drag the barrel');
    }
  });

  it('refuses RUN with nothing loaded; never for its range or height (D2)', async () => {
    const { game } = await lab();
    expect(fire(game)).toBe(false); // nothing loaded: the cord offers nothing
    expect(view(game).runBlock).toBe('Load a projectile ball into the launcher first.');
    loadBall(game);
    setSpeed(game, 15);
    setAngle(game, 90); // it would rise 11.5 m, through the hall's ceiling
    expect(view(game).runBlock).toBeNull(); // what it meets on the way bounces it instead
    setAngle(game, 45);
    game.stations.simulate(LAUNCHER, 'gravity', 1.62); // the Moon: 140 m away, beyond the hall
    expect(view(game).runBlock).toBeNull();
    expect(fire(game)).toBe(true);
  });

  it('protects the ball in flight', async () => {
    const { game, blocked } = await lab();
    loadBall(game);
    fire(game);
    frames(game, 0.2);
    expect(act(game, BALL, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('It is in flight.');
  });

  it('walks the checklist: read, load, set, run, read the results', async () => {
    const { game, blocked } = await lab();
    const done = () => view(game).checklist.map((s) => s.done);
    // The tape measure (cabinet shelf A2) reads the landing: taken and hooked on the launcher.
    takeFromShelf(game, TAPE);
    walk(game, [
      [1.5, 0, -9],
      [1.5, 0, 9.3],
      [0.9, 0, 9.3],
    ]);
    expect(game.interaction.heldId).toBe(TAPE);
    expect(act(game, LAUNCHER, 'attach')).toBe(true);
    expect(game.entityStates.get(TAPE, 'mount')).toBe(`${LAUNCHER}/tape`);
    expect(act(game, TAPE, 'view-results')).toBe(false);
    expect(blocked.at(-1)).toBe('No results yet: run the experiment first.');
    act(game, `${ROOM}/launcher-instructions`, 'inspect');
    expect(done()).toEqual([true, false, false, false, false]);
    loadBall(game);
    setAngle(game, 40);
    expect(view(game).next).toBe(3);
    fire(game);
    frames(game, 3);
    expect(done()).toEqual([true, true, true, true, false]);
    const viewed: string[] = [];
    game.events.subscribe('ExperimentResultsViewed', ({ stationId }) => viewed.push(stationId));
    expect(act(game, TAPE, 'view-results')).toBe(true);
    expect(viewed).toEqual([LAUNCHER]);
    expect(view(game).next).toBe(5);
  });

  it('leaving the scene stops a run but keeps its data and the configuration', async () => {
    const { game } = await lab();
    loadBall(game);
    setSpeed(game, 8.5);
    fire(game);
    frames(game, 0.2);
    await game.scenes.load('simlab-hub');
    expect(game.experiments.find(LAUNCHER)?.state).toBe('stopped');
    await game.scenes.load('physics-lab');
    game.update(H);
    expect(view(game).session.state).toBe('stopped');
    expect(view(game).session.run?.sampleCount).toBeGreaterThan(10);
    expect(view(game).session.parameters.velocity).toBe(8.5);
    expect(view(game).loaded).toBe(false); // the ball was in flight; it is back on the cart
    expect(game.physics.stats().driven).toBe(0);
  });

  it('Continue restores the configuration: parameters and the loaded ball, not runs', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    loadBall(game);
    setAngle(game, 40);
    fire(game);
    frames(game, 3);
    command(game, 'reset'); // the station's RESET (LAN, a scene left): the ball back in it
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    const v = view(again);
    expect(v.session.parameters).toEqual({
      velocity: 8,
      angle: 40,
      gravity: 9.81,
      resolution: 0.01,
    });
    expect(v.loaded).toBe(true);
    expect(v.session.state).toBe('configured');
    expect(v.session.run).toBeNull(); // runs are not saved: re-running reproduces them
    expect(again.world.entity(BALL)?.pose.position[1]).toBeCloseTo(0.62, 4);
    expect(again.physics.stats().driven).toBe(1);
    // The lab keeps working after Continue: physics runs on, and the restored ball flies.
    frames(again, 0.5);
    expect(again.systems.statuses().filter((s) => s.status === 'failed')).toEqual([]);
    expect(act(again, LAUNCHER, 'trigger')).toBe(true);
    frames(again, 3);
    expect(again.stations.view(LAUNCHER)?.session.state).toBe('completed');
    expect(again.physics.stats().driven).toBe(0);
  });

  it('a new game forgets runs and checklists', async () => {
    const { game } = await lab();
    loadBall(game);
    fire(game);
    frames(game, 3);
    await game.newGame('researcher-female');
    basesAsBefore(game); // the launcher where it stood before Phase N7
    expect(game.experiments.find(LAUNCHER)).toBeUndefined();
    await game.scenes.load('physics-lab');
    expect(view(game).session.state).toBe('idle');
    expect(view(game).checklist.some((s) => s.done)).toBe(false);
    expect(view(game).session.parameters.angle).toBe(45);
  });
});

// Phase N8d: the tape and camera fitted in detail; wrong setups run physically wrong.
//   Shot: 8 m/s at 45° from the launcher's 0.59 m (the ball's lowest point above the floor), g 9.81:
//   vx = vy = 8·cos 45° = 5.65685 m/s; T = (vy + √(vy² + 2·g·h))/g = (5.65685 + 6.60120)/9.81
//   = 1.24955 s; R = vx·T = 7.0685 m.
describe('projectile station: the tape and the camera as they are set up (Phase N8d)', () => {
  const CAMERA = `${ROOM}/launcher-camera`;
  const RANGE = 7.0685;
  const WAY: Vec3[] = [
    [1.5, 0, -9],
    [1.5, 0, 9.3],
    [0.9, 0, 9.3],
  ];

  /** Takes a piece from its shelf and fits it at the launcher's mount, squared `quarter` turns. */
  function fitPiece(game: Game, id: string, mount: string, quarter = 0): boolean {
    // Still in the hand after a refusal: it is turned and offered again, not taken twice.
    if (game.interaction.heldId !== id) {
      takeFromShelf(game, id);
      walk(game, WAY);
    }
    expect(game.interaction.heldId).toBe(id);
    aimAtMount(game, LAUNCHER, mount);
    turnHeldTo(game, LAUNCHER, quarter);
    aimAtMount(game, LAUNCHER, mount);
    const done = act(game, LAUNCHER, 'attach');
    frames(game, 0.1);
    return done;
  }

  /** Loads a ball, fires 8 m/s at 45° and lets the flight end: the finished run. */
  function shoot(game: Game) {
    loadBall(game);
    expect(fire(game)).toBe(true);
    frames(game, 3);
    const run = view(game).session.history.at(-1);
    if (!run) throw new Error('no run recorded');
    return run;
  }

  it('as it should be: the tape square on the foot, its 0 on it, reads the range, nothing flagged', async () => {
    const { game } = await lab();
    expect(fitPiece(game, TAPE, 'tape')).toBe(true);
    expect(game.stations.fitState(TAPE)).toMatchObject({ mistake: null });
    expect(view(game).notices).toEqual([]);
    const run = shoot(game);
    expect(run.flags).toEqual([]);
    expect(run.results?.range).toBeCloseTo(RANGE, 2);
    expect(run.results?.range).toBeCloseTo(run.theory()?.range ?? NaN, 9);
  });

  it('the tape slid 0.05 m along its hook: it reads 0.05 m short, noticed and flagged', async () => {
    const { game } = await lab();
    expect(fitPiece(game, TAPE, 'tape')).toBe(true);
    expect(game.stations.slideByHand(TAPE, 'slide', 0.05)).toBe(true);
    // reading = (R − s₀)·cos 0° = 7.0685 − 0.05 = 7.0185 m
    expect(view(game).notices).toEqual([
      "The tape's 0 mark is not on the launcher's foot: the tape read the landing distance from where its 0 stands, so the range it gave is off by that much.",
    ]);
    const run = shoot(game);
    expect(run.flags).toEqual(['tape-zero']);
    expect(run.results?.range).toBeCloseTo(7.0185, 2);
    expect(run.theory()?.range).toBeCloseTo(RANGE, 2); // the flight is the true one
    // Slid back onto the foot (within its 3 mm): as it should be.
    game.stations.slideByHand(TAPE, 'slide', 0);
    expect(view(game).notices).toEqual([]);
  });

  it('the tape fitted turned: it runs 30° off the flight and reads R·cos 30°', async () => {
    const { game } = await lab();
    expect(fitPiece(game, TAPE, 'tape', 1)).toBe(true); // a tape stands any way: wrong, not refused
    expect(game.stations.fitState(TAPE)?.mistake).toBe('turned');
    expect(view(game).notices).toEqual(['The Tape measure is fitted the wrong way round.']);
    const run = shoot(game);
    // R·cos 30° = 7.0685·0.866025 = 6.1215 m (0.95 m short); the flight is the true one.
    expect(run.flags).toEqual(['tape:turned']);
    expect(run.results?.range).toBeCloseTo(6.1215, 2);
    expect(run.results?.range).toBeCloseTo((run.theory()?.range ?? NaN) * Math.cos(Math.PI / 6), 9);
    expect(run.results?.['flight-time']).toBeCloseTo(1.24955, 4);
  });

  it('the camera stands either way along, never across; it changes nothing in the flight', async () => {
    const { game, blocked } = await lab();
    expect(fitPiece(game, CAMERA, 'camera', 1)).toBe(false);
    expect(blocked.at(-1)).toBe(
      'Turned across, the Video camera does not go in: turn it a quarter turn (mouse wheel).',
    );
    expect(fitPiece(game, CAMERA, 'camera', 2)).toBe(true);
    expect(game.stations.fitState(CAMERA)).toMatchObject({ mistake: null });
    expect(view(game).notices).toEqual([]);
    const run = shoot(game);
    expect(run.flags).toEqual([]);
    expect(run.results?.range).toBeCloseTo(RANGE, 2);
  });
});
