import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Game } from '../../../game/src/game/Game';
import { bootTestGame, lookAt, placePlayer } from '../../../game/src/game/testing';
import { HandCursor } from '../../../game/src/platform/handCursor';
import { HandInput } from '../../../game/src/platform/handInput';
import { aimAt, assemble } from '../../../game/src/platform/handPlayTesting';
import { HandChoiceView } from '../../../game/src/platform/ui/HandChoice';
import { DrawnHand, drawnHandControl } from './drawnHandTesting';

/*
 * The whole way, with nothing in between left out: the joints of a drawn hand → the app's controller,
 * sign network and rules → the commands → the game (headless), its choice and its pointer. Only the
 * camera and MediaPipe are not there, and no person: what real hands do is not told by these tests.
 */
let control: ReturnType<typeof drawnHandControl>;
vi.mock('@/input/hand/handControl', async (original) => ({
  ...(await original<typeof import('@/input/hand/handControl')>()),
  handControl: () => control,
}));
const { gameHand, useGameHandStore } = await import('./gameHand');
const { useGameStore } = await import('./gameStore');

const PENDULUM = 'phys-waves/pendulum';
const BOB = `${PENDULUM}-bob`;
const GATE = `${PENDULUM}-light-gate`;
const SPEED = 'phys-kinematics/speed';
const MAGNET = `${SPEED}-magnet`;
const BALL = 'phys-kinematics/ball-1';
/** The box of reach with no shoulders in view (mapping.ts), and how far the view goes over it (rad). */
const REACH = { w: 0.6, h: 0.5 };
const LOOK = { x: 2, y: 1.2 };

let hand: DrawnHand;
let game: Game;
let input: HandInput;
let views: { update(): void; dispose(): void }[] = [];
let done: string[] = [];

/** `seconds` of the camera, SimLab and the game together. */
async function pass(seconds: number): Promise<void> {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    await vi.advanceTimersByTimeAsync(1000 / 60);
    game.update(1 / 60);
    for (const view of views) view.update();
  }
}

/** The hand moves by (right, up) of the picture, and what it asked for is seen. */
async function move(right: number, up: number, seconds: number): Promise<void> {
  hand.move(right, up, seconds);
  await pass(seconds + 0.3);
}

async function show(shape: 'open' | 'grab'): Promise<void> {
  hand.show(shape);
  await pass(0.6);
}

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('.hand-choice button')];

beforeEach(async () => {
  const asks = () => input.choice !== null;
  ({ game } = await bootTestGame({
    platformSystems: (g) => {
      const otherPanel = () => false; // as main.ts: its own choice is not one of them
      input = new HandInput(g, otherPanel, (shows) => gameHand.play(shows));
      return [input];
    },
  }));
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  done = [];
  game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));

  const canvas = document.createElement('canvas');
  views = [
    new HandChoiceView(document.body, game, input),
    new HandCursor(document.body, game, canvas, asks, (shows) => gameHand.play(shows)),
  ];
  // jsdom lays nothing out: the choice's buttons share the width of the window.
  document.elementFromPoint = (x) =>
    buttons()[Math.floor((x / window.innerWidth) * buttons().length)] ?? null;
  // Its events refuse Vitest's own window as their `view`.
  for (const name of ['MouseEvent', 'PointerEvent'] as const) {
    const Event: typeof MouseEvent = globalThis[name];
    vi.stubGlobal(
      name,
      class extends Event {
        constructor(type: string, init?: MouseEventInit) {
          super(type, { ...init, view: null });
        }
      },
    );
  }

  vi.useFakeTimers();
  hand = new DrawnHand(() => performance.now() / 1000);
  control = drawnHandControl(hand);
  useGameStore.setState({ open: true });
  useGameHandStore.setState({ practised: true });
  gameHand.start();
}, 60_000);

afterEach(() => {
  gameHand.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const view of views) view.dispose();
});

/** Set down where the part is under the aim and to be dragged. */
const aimAtSlide = (id: string) => {
  aimAt(game, PENDULUM, id, () => game.interaction.clickAction(id)?.clickOnly === true);
};

/** The view turned away from what it aims at, the open hand brings it back, or `beside` it (rad). */
async function lookByHand(beside = 0): Promise<void> {
  const { player } = game.state;
  const yaw = player.yaw + beside;
  const { pitch } = player;
  player.yaw += 0.3;
  player.pitch += 0.15;
  await pass(1);
  for (let i = 0; i < 10; i++) {
    const [left, up] = [yaw - player.yaw, pitch - player.pitch];
    if (Math.hypot(left, up) < 0.004) return;
    await move((-left / LOOK.x) * REACH.w, (up / LOOK.y) * REACH.h, 0.3);
  }
  throw new Error('the view does not come to it');
}

it('takes hold of the bob, pulls it aside and lets it swing', { timeout: 60_000 }, async () => {
  const state = () => game.stations.view(PENDULUM)?.session.state;
  assemble(game, PENDULUM);
  aimAtSlide(BOB);
  await lookByHand();
  const { yaw, pitch } = game.state.player;
  await show('grab');
  // The closing fingers do not move the view (half of a 4 cm thing at 1.2 m is 0.95°).
  expect(Math.hypot(game.state.player.yaw - yaw, game.state.player.pitch - pitch)).toBeLessThan(
    0.01,
  );
  await move(0.09, 0, 0.6);
  expect(game.handles.sliding?.entityId).toBe(BOB);
  expect(Math.abs(game.stations.slideValue(BOB, 'draw'))).toBeGreaterThan(10);
  expect(state()).not.toBe('running');
  await show('open');
  expect(state()).toBe('running');
});

it('sets a gate to a wanted graduation and leaves it there', { timeout: 60_000 }, async () => {
  const WANTED = 0.12;
  const value = () => game.stations.slideValue(GATE, 'slide');
  assemble(game, PENDULUM);
  aimAtSlide(GATE);
  await lookByHand();
  await show('grab');
  // Slower the nearer it is seen to be, looked at after each short movement.
  for (let i = 0; i < 25 && Math.abs(WANTED - value()) >= 0.0005; i++) {
    const left = WANTED - value();
    const far = Math.abs(left);
    const speed = far > 0.1 ? 0.2 : far > 0.02 ? 0.06 : far > 0.005 ? 0.03 : 0.012;
    await move(Math.sign(left) * speed * 0.3, 0, 0.3);
  }
  await show('open');
  expect(game.handles.dragging).toBe(false);
  expect(value()).toBeCloseTo(WANTED, 6);
});

it('a fist that slips open for a moment drags on', { timeout: 60_000 }, async () => {
  const value = () => game.stations.slideValue(GATE, 'slide');
  assemble(game, PENDULUM);
  aimAtSlide(GATE);
  await lookByHand();
  await show('grab');
  await move(0.08, 0, 0.4);
  expect(game.handles.dragging).toBe(true);
  hand.show('open');
  await pass(0.3);
  hand.show('grab');
  await pass(0.1);
  expect(game.handles.dragging).toBe(false);
  const left = value();
  await pass(0.6);
  expect(gameHand.play()).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
  await move(0.08, 0, 0.4);
  expect(game.handles.sliding?.entityId).toBe(GATE);
  expect(Math.abs(value() - left)).toBeGreaterThan(0.02);
  await show('open');
  expect(game.handles.dragging).toBe(false);
  expect(buttons()).toEqual([]);
});

it('a hand lost from sight lets the part go within half a second', { timeout: 60_000 }, async () => {
  assemble(game, PENDULUM);
  aimAtSlide(GATE);
  await lookByHand();
  await show('grab');
  await move(0.08, 0, 0.4);
  expect(game.handles.dragging).toBe(true);
  hand.lost = true;
  await pass(0.3);
  expect(game.handles.dragging).toBe(true);
  await pass(0.2);
  expect(game.handles.dragging).toBe(false);
});

it('asks which of two actions, and does the one the hand presses', { timeout: 60_000 }, async () => {
  assemble(game, SPEED);
  done.length = 0;
  aimAt(game, SPEED, MAGNET);
  await lookByHand();
  await show('grab');
  await show('open');
  expect(done).toEqual([]);
  expect(buttons().map((b) => b.textContent)).toEqual([
    'Switch off the electromagnet',
    'Take off the Rail electromagnet',
    'Never mind',
  ]);
  // To the middle of the first button.
  const at = () => gameHand.play('panel')?.cursor?.x ?? Number.NaN;
  for (let i = 0; i < 3; i++) await move((1 / 6 - at()) * REACH.w, 0, 0.3);
  await show('grab');
  await show('open');
  expect(done).toEqual(['trigger']);
  expect(buttons()).toEqual([]);
});

it('takes a small ball just beside the aim, and sets it down', { timeout: 60_000 }, async () => {
  placePlayer(game, [1.25, 0, -3.6]);
  lookAt(game, game.world.entity(BALL)!.pose.position);
  // 6 cm wide and 1.25 m away: its edge is 1.9° from there.
  await lookByHand(0.057);
  await show('grab');
  expect(game.interaction.heldId).toBe(BALL);
  await show('open');
  expect(game.interaction.heldId).toBe(BALL);
  await show('grab');
  await show('open');
  expect(game.interaction.heldId).toBeNull();
});
