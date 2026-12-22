import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Disposables } from '../../core/EventBus';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { baseAsBefore } from '../../game/stockTesting';
import { bootTestGame, lookAt, placePlayer, untilIdle } from '../../game/testing';
import type { LauncherView } from '../../gameplay/experiment/StationSystem';
import { ExperimentView } from './ExperimentView';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Phase N, D2: what the launcher's run draws in the world — its trail while the ball followed the
// model, and its landing: a marker, the straight line from the launcher's foot to where the ball
// first touched the ground, and a label over it. Read from the station's view, no WebGL: the label's
// canvas is a stand-in without a 2-D context (its painting is left out here).

const H = 1 / 60;
const LAUNCHER = 'physics-lab/launcher';
const BALL = 'physics-lab/ball-1';

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
const station = (game: Game): LauncherView => {
  const view = game.stations.view(LAUNCHER);
  if (view?.kind !== 'launcher') throw new Error('no launcher station');
  return view;
};

let game: Game | null = null;
const subscriptions = new Disposables();

afterEach(() => {
  subscriptions.dispose();
  game?.dispose();
  game = null;
  vi.unstubAllGlobals();
});

/** The hall, a renderer's experiment view attached to it, and a ball loaded where it stands. */
async function setUp(at: Vec3 | null) {
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
  ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
  await game.newGame('researcher-male');
  baseAsBefore(game, LAUNCHER); // on the floor where it stood before Phase N7b (now on a shelf)
  await game.scenes.load('physics-lab');
  frames(game, 1);
  if (at) {
    const launcher = game.world.entity(LAUNCHER)!;
    game.physics.drive(LAUNCHER);
    launcher.pose.position[0] = at[0];
    launcher.pose.position[1] = at[1] + 0.175;
    launcher.pose.position[2] = at[2];
    game.physics.stopDriving(LAUNCHER);
    frames(game, 0.5);
  }
  const view = new ExperimentView(game);
  view.attach(subscriptions);
  placePlayer(game, [-2.1, 0, 6.75]);
  lookAt(game, [-2.1, 0.83, 5.75]);
  game.update(H);
  untilIdle(game);
  game.input.press('interact');
  game.update(H);
  game.input.release('interact');
  untilIdle(game);
  expect(game.interaction.heldId).toBe(BALL);
  game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: 'load' });
  return { game, view };
}

/** The view's lines: the trail (many points) and the landing line (two). */
function lines(view: ExperimentView) {
  const all = view.group.children.filter((c): c is THREE.Line => c instanceof THREE.Line);
  const landing = all.find((l) => l.geometry.getAttribute('position').count === 2);
  const trail = all.find((l) => l.geometry.getAttribute('position').count > 2);
  if (!landing || !trail) throw new Error('no trail or landing line');
  return { landing, trail };
}

/** Fires and waits for the model's run to end and the ball to be down. */
function fire(g: Game) {
  expect(g.interaction.perform('physics-lab/launcher', 'trigger')).toBe(true); // its cord (Phase N3)
  for (let i = 0; i < 600 && station(g).session.state === 'running'; i++) g.update(H);
  for (let i = 0; i < 180 && station(g).landing === null; i++) g.update(H);
  frames(g, 0.2);
}

describe('the launcher’s landing, drawn (D2)', () => {
  it('draws nothing of a landing before it lands; then the line from its foot, the marker, the label', async () => {
    const { game: g, view } = await setUp(null);
    const label = view.group.children.find((c) => c.name === 'landing-label');
    expect(label?.visible).toBe(false);
    expect(lines(view).landing.visible).toBe(false);
    fire(g);
    const landing = station(g).landing!;
    expect(landing.flags).toEqual([]);
    const line = lines(view).landing;
    expect(line.visible).toBe(true);
    const ends = line.geometry.getAttribute('position');
    // Its two ends are the landing's own, lifted 4 mm off what it lies on.
    for (const [i, point] of [landing.from, landing.to].entries()) {
      expect(ends.getX(i)).toBeCloseTo(point[0], 5);
      expect(ends.getY(i)).toBeCloseTo(point[1] + 0.004, 5);
      expect(ends.getZ(i)).toBeCloseTo(point[2], 5);
    }
    expect(label?.visible).toBe(true);
    expect(label?.position.x).toBeCloseTo((landing.from[0] + landing.to[0]) / 2, 9);
    expect(label?.position.z).toBeCloseTo((landing.from[2] + landing.to[2]) / 2, 9);
    const marker = view.group.children.find((c) => c instanceof THREE.Group && c.visible);
    expect(marker?.position.x).toBeCloseTo(landing.to[0], 9);
    // RESET (the station's command; by hand the next ball loaded): nothing of the landing stays.
    g.events.publish('ExperimentCommand', { stationId: 'physics-lab/launcher', command: 'reset' });
    expect(line.visible).toBe(false);
    expect(label?.visible).toBe(false);
  });

  it('stops the trail where the ball left the model’s path (a wall met)', async () => {
    const { game: g, view } = await setUp([19.75, 0, 8]);
    fire(g);
    const s = station(g);
    expect(s.landing?.flags).toEqual(['collided']);
    const run = s.session.run!;
    const drawn = lines(view).trail.geometry.drawRange.count;
    expect(drawn).toBeGreaterThan(10);
    expect(drawn).toBeLessThan(run.sampleCount); // the model flew on, the trail did not
    expect(run.sampleTimes[drawn - 1]).toBeLessThanOrEqual(s.followedUntil);
    expect(run.sampleTimes[drawn]).toBeGreaterThan(s.followedUntil);
  });
});
