import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VirtualPointers } from '@/app/sim/virtualPointer';
import { VIRTUAL_POINTERS } from '@/app/sim/virtualPointer';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { TURN } from '@/input/hand/play';
import { palmOf } from '@/input/hand/pointer';
import { signOf } from '@/input/hand/signs';
import {
  BOX,
  makeFistHand,
  makeOpenHand,
  makePointingHand,
} from '@/input/hand/testing';
import type { HandFrame, Point3, TapFrame } from '@/input/hand/types';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';
import { bootTestGame, lookAt, placePlayer } from '../../../game/src/game/testing';
import { HandInput } from '../../../game/src/platform/handInput';
import { aimAt, assemble } from '../../../game/src/platform/handPlayTesting';
import type { SimlabHand } from '../../../game/src/platform/net/simlabHost';
import { type FakeEl, fakeDocument } from '../../../game/src/platform/ui/fakeDom';
import { HandChoiceView } from '../../../game/src/platform/ui/HandChoice';
// Drawn 3D hands as the real MediaPipe read them (no person). Unlike a synthetic hand, whose joints lie
// on straight rays from the wrist, they have a palm, as the hands the sign network learnt from.
import drawn from '../../../tests/fixtures/gestures/drawn-hands.json';

const signOverride = vi.hoisted(() => ({ pose: undefined as 'two' | 'grab' | 'none' | undefined }));
vi.mock('@/input/hand/signs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/input/hand/signs')>();
  return {
    ...actual,
    signOf: (image: readonly Point3[], aspect: number) =>
      signOverride.pose ?? actual.signOf(image, aspect),
  };
});

const taps = new Set<(frame: TapFrame) => void>();
const control = {
  start: vi.fn((_hands: number, _pointers: VirtualPointers) => {
    useHandStore.setState({ status: 'on' });
    return Promise.resolve();
  }),
  stop: vi.fn(() => {
    for (const pointer of control.start.mock.lastCall?.[1] ?? []) pointer.getState().clear();
    resetHandRuntime();
  }),
  tap: (fn: (frame: TapFrame) => void) => {
    taps.add(fn);
    return () => taps.delete(fn);
  },
};
vi.mock('@/input/hand/handControl', () => ({ handControl: () => control }));

const { gameHand, practiseAgain, skipPractice, useGameHandStore } = await import('./gameHand');
type GameHand = import('./gameHand').GameHand;
const { useGameStore } = await import('./gameStore');

/** A drawn hand in the square picture `show` tells of, moved down by `dy`. */
function drawnHand(pose: 'point' | 'open' | 'grab', dy = 0): HandFrame {
  const { image, aspect } = drawn[pose];
  const points = image.map(([x = 0, y = 0, z = 0]): Point3 => ({ x: x * aspect, y: y + dy, z }));
  return { ...makePointingHand(), image: points };
}

function showAsTwo(hand: HandFrame, frames = 25, every = 40): void {
  signOverride.pose = 'two';
  show(hand, frames, every);
  signOverride.pose = undefined;
}

function noisyAt(hz: number, count: number, target: 'point' | 'two'): void {
  for (let i = 0; i < count; i++) {
    if (i % 5 === 4) show('missed', 1, 1000 / hz);
    else if (i % 7 === 6) show(drawnHand('open'), 1, 1000 / hz);
    else if (target === 'two') showAsTwo(makePointingHand(), 1, 1000 / hz);
    else show(makePointingHand(), 1, 1000 / hz);
  }
}

/** Where the game is, for a test that has none. */
let where: 'world' | 'panel' | 'menu';
let worlds = 0;
const world = () => (where === 'world' ? worlds : null);
/** The game there now, and what it takes from the hands: nothing they did in another world (handInput.ts). */
function shown(at: typeof where = 'world') {
  if (at !== where) worlds++;
  where = at;
  const play = gameHand.play(at);
  if (!play || play.world === world()) return play;
  return { ...play, walk: 0, run: false, turn: 0, hold: null };
}

beforeEach(() => {
  signOverride.pose = undefined;
  where = 'world';
  gameHand.watch(world);
  useGameStore.setState({ open: true });
  // The practice before playing has its own tests below: these play at once.
  useGameHandStore.setState({ practised: true });
});

let t = 0;
/** From a picture to its reading (ms). */
const LAG = 60;
vi.spyOn(performance, 'now').mockImplementation(() => t);
/**
 * The first hand for `frames` readings `every` ms apart, as `handControl` would tell them; 'missed':
 * not in the picture, but its pointer still waits for it.
 */
function show(
  hand: HandFrame | null | 'missed',
  frames = 8,
  every = 40,
  first: readonly [boolean, boolean] = [false, false],
  newPerson = false,
  pointerPressed = false,
): void {
  const pointer = control.start.mock.lastCall?.[1][0].getState();
  for (let i = 0; i < frames; i++) {
    t += every;
    if (hand) pointer?.set({ source: 'hand', x: 0.5, y: 0.5, pressed: pointerPressed });
    else pointer?.clear();
    const seen = hand === 'missed' ? null : hand && { hand, sure: true };
    const frame = {
      sentAt: t - LAG,
      aspect: 1,
      boxes: [BOX],
      tracked: [seen, null],
      first: i === 0 ? first : [false, false],
      ...(i === 0 && newPerson ? { newPerson: true as const } : {}),
    };
    for (const tap of taps) tap(frame as unknown as TapFrame);
  }
}

/** Two pointer slots reading together, with each slot's reach kept alongside it. */
function showSlots(
  hands: readonly (HandFrame | null | 'missed')[],
  slotBoxes: readonly [{ w: number; h: number }, { w: number; h: number }] = [BOX, BOX],
  every = 40,
  first: readonly [boolean, boolean] = [false, false],
): void {
  const pointers = control.start.mock.lastCall?.[1];
  if (!pointers) throw new Error('no hand pointers');
  t += every;
  hands.forEach((hand, i) => {
    if (hand && hand !== 'missed') pointers[i]?.getState().set({ source: 'hand', x: 0.5, y: 0.5, pressed: false });
    else if (hand === null) pointers[i]?.getState().clear();
  });
  const tracked = hands.map((hand) =>
    hand && hand !== 'missed' ? { hand, sure: true } : null,
  );
  const boxes = slotBoxes.filter((_, i) => pointers[i]?.getState().source === 'hand');
  const frame = {
    sentAt: t - LAG,
    aspect: 1,
    boxes: boxes.length > 0 ? boxes : [BOX],
    slotBoxes,
    tracked,
    first,
  };
  for (const tap of taps) tap(frame as unknown as TapFrame);
}

async function gameWithHandInput() {
  let panel = false;
  const inputs: HandInput[] = [];
  const { game } = await bootTestGame({
    platformSystems: (g) => {
      inputs.push(new HandInput(g, () => panel, () => gameHand));
      return inputs;
    },
  });
  const [hands] = inputs;
  if (!hands) throw new Error('no hands');
  gameHand.start(); // as from the pause menu: the main menu turns the camera off
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 30; i++) game.update(1 / 60);

  const presses: string[] = [];
  const update = game.interaction.update.bind(game.interaction);
  game.interaction.update = (dt) => {
    if (game.input.wasPressed('interact')) presses.push('interact');
    update(dt);
  };
  const frame = (hz: number, ...hands: (HandFrame | null | 'missed')[]) => {
    showSlots(hands, [BOX, BOX], 1000 / hz);
    for (let i = 0; i < Math.round(60 / hz); i++) game.update(1 / 60);
  };
  return {
    game,
    hands,
    presses,
    frame,
    panel: (open: boolean) => {
      panel = open;
    },
    update: () => {
      game.update(1 / 60);
    },
  };
}

/** A hand no sign is certain of: on the way from pointing to an open hand, the wrist kept still. */
function unsureHand(): HandFrame {
  const [from, to] = [drawnHand('point'), drawnHand('open')];
  const wrist = (hand: HandFrame) => hand.image[0] ?? { x: 0, y: 0, z: 0 };
  const [a, b] = [wrist(from), wrist(to)];
  const odd = Array.from({ length: 101 }, (_, i): HandFrame => {
    const u = i / 100;
    const image = from.image.map((p, k) => {
      const q = to.image[k] ?? p;
      return {
        x: p.x + (q.x - b.x + a.x - p.x) * u,
        y: p.y + (q.y - b.y + a.y - p.y) * u,
        z: 0,
      };
    });
    return { ...from, image };
  });
  const unsure = odd.find((hand) => signOf(hand.image, 1) === null);
  if (!unsure) throw new Error('every drawn hand is a sign');
  return unsure;
}

afterEach(() => {
  gameHand.stop();
  control.start.mockClear();
  control.stop.mockClear();
});

// The game keeps its own copy of these types: `npm run typecheck` fails here when the two differ.
expectTypeOf<GameHand>().toExtend<SimlabHand>();
expectTypeOf<SimlabHand>().toExtend<GameHand>();

describe('hand control of SimLab 3D', () => {
  /** A reading while the game shows no world: what is over before the next one, or a frame, is not seen. */
  const meanwhile = () => {
    show(drawnHand('point'), 1, 100);
  };

  it.each([10, 20, 30])(
    'misses before a panel do not resume the old point sign (%i readings a second)',
    async (hz) => {
      const { game, frame, panel, update } = await gameWithHandInput();
      const point = drawnHand('point');
      const confirmed = Math.ceil(0.12 * hz) + 1;
      for (let i = 0; i < confirmed; i++) frame(hz, point, null);
      expect(game.input.stickY).toBe(-1);

      for (let i = 0; i < 4; i++) frame(hz, 'missed', null);
      panel(true);
      update();
      panel(false);
      update();

      for (let i = 0; i < hz * 0.6; i++) frame(hz, point, null);
      expect(game.input.stickY).toBe(0);

      for (let i = 0; i < hz * 0.6; i++) frame(hz, drawnHand('open'), null);
      for (let i = 0; i < confirmed; i++) frame(hz, point, null);
      expect(game.input.stickY).toBe(-1);
    },
  );

  it.each<[string, (on: Awaited<ReturnType<typeof gameWithHandInput>>) => unknown]>([
    [
      'a panel opens and closes',
      ({ panel }) => {
        panel(true);
        meanwhile();
        panel(false);
      },
    ],
    [
      'the game is paused and goes on',
      ({ game }) => {
        game.pause();
        meanwhile();
        game.resume();
      },
    ],
    [
      'another scene is entered',
      ({ game }) => {
        const loading = game.scenes.load('physics-lab');
        meanwhile();
        return loading;
      },
    ],
  ])('a walk stops as %s, also between two frames, until a new sign', async (_, change) => {
    const on = await gameWithHandInput();
    const point = (readings: number) => {
      for (let i = 0; i < readings; i++) on.frame(10, drawnHand('point'), null);
    };
    point(6);
    expect(on.game.input.stickY).toBe(-1);
    await change(on);
    on.update();
    expect(on.game.input.stickY).toBe(0);
    point(6);
    expect(on.game.input.stickY).toBe(0);
    for (let i = 0; i < 6; i++) on.frame(10, drawnHand('open'), null);
    point(6);
    expect(on.game.input.stickY).toBe(-1);
  });

  it.each([10, 20, 30])(
    'an open-palm sign over a panel re-arms a fresh point (%i readings a second)',
    async (hz) => {
      const { game, frame, panel, update } = await gameWithHandInput();
      const point = drawnHand('point');
      const confirmed = Math.ceil(0.12 * hz) + 1;
      for (let i = 0; i < hz * 0.6; i++) frame(hz, point, null);
      expect(game.input.stickY).toBe(-1);

      panel(true);
      update();
      for (let i = 0; i < hz * 2; i++) frame(hz, drawnHand('open'), null);
      panel(false);
      update();
      for (let i = 0; i < confirmed; i++) frame(hz, point, null);

      expect(game.input.stickY).toBe(-1);
    },
  );

  it.each([10, 20, 30])(
    'the first fist after a panel closed over an open hand presses (%i readings a second)',
    async (hz) => {
      const { frame, panel, presses, update } = await gameWithHandInput();
      panel(true);
      update();
      for (let i = 0; i < hz * 0.6; i++) frame(hz, drawnHand('open'), null);
      panel(false);
      update();
      for (let i = 0; i < hz * 0.3; i++) frame(hz, drawnHand('open'), null);
      expect(presses).toEqual([]);
      for (let i = 0; i < hz * 0.6; i++) frame(hz, makeFistHand(), null);
      expect(presses).toEqual(['interact']);
    },
  );

  it('a fist confirmed on the first world reading after a panel still needs a fresh fist', async () => {
    const hz = 10;
    const { frame, panel, presses, update } = await gameWithHandInput();
    panel(true);
    update();
    update();

    // The tracker reads twice while the panel is open, but the game has no update between reads.
    signOverride.pose = 'grab';
    show(makeFistHand(), 2, 1000 / hz);
    expect(gameHand.play('panel')).toMatchObject({ uses: 0, closed: [true, false] });
    panel(false);
    update();
    expect(gameHand.play()?.uses).toBe(0);
    for (let i = 0; i < 3; i++) {
      show(makeFistHand(), 1, 1000 / hz);
      update();
    }
    signOverride.pose = undefined;
    expect(presses).toEqual([]);

    for (let i = 0; i < hz * 0.6; i++) frame(hz, drawnHand('open'), null);
    for (let i = 0; i < hz * 0.6; i++) frame(hz, makeFistHand(), null);
    expect(presses).toEqual(['interact']);
  });

  it.each([10, 20, 30])(
    'a closed hand over the panel does not block the other hand from using (%i readings a second)',
    async (hz) => {
      const { frame, panel, presses, update } = await gameWithHandInput();
      panel(true);
      update();
      for (let i = 0; i < hz * 0.6; i++) frame(hz, makeFistHand(), makeOpenHand());
      expect(presses).toEqual([]);

      panel(false);
      update();
      for (let i = 0; i < hz * 0.6; i++) frame(hz, makeFistHand(), makeFistHand());
      expect(presses).toEqual(['interact']);
    },
  );

  it.each([10, 20, 30])(
    'a transient grab misread during an open palm does not swallow the next fist (%i readings a second)',
    async (hz) => {
      const { frame, panel, presses, update } = await gameWithHandInput();
      for (let i = 0; i < hz * 0.7; i++) frame(hz, drawnHand('open'), null);
      signOverride.pose = 'grab';
      frame(hz, drawnHand('open'), null);
      signOverride.pose = undefined;
      for (let i = 0; i < hz * 1.3; i++) frame(hz, drawnHand('open'), null);
      expect(gameHand.play()?.closed[0]).toBe(false);

      panel(true);
      update();
      for (let i = 0; i < hz * 0.5; i++) frame(hz, drawnHand('open'), null);
      panel(false);
      update();
      for (let i = 0; i < hz * 0.6; i++) frame(hz, drawnHand('point'), null);
      for (let i = 0; i < hz * 0.6; i++) frame(hz, makeFistHand(), null);
      expect(presses).toEqual(['interact']);
    },
  );

  it.each([7, 10, 25])(
    'a press the game has not read yet dies with a change of person (%i readings a second)',
    async (hz) => {
      const { frame, presses, update } = await gameWithHandInput();
      for (let i = 0; i < hz; i++) frame(hz, drawnHand('open'), null);
      // Closed, and before the game's next frame somebody else is nearest, a palm open.
      while (gameHand.play()?.uses === 0) show(makeFistHand(), 1, 1000 / hz);
      show(drawnHand('open'), 1, 1000 / hz, [true, false], true);
      update();
      for (let i = 0; i < hz; i++) frame(hz, drawnHand('open'), null);
      expect(presses).toEqual([]);
      for (let i = 0; i < hz; i++) frame(hz, makeFistHand(), null);
      expect(presses).toEqual(['interact']);
    },
  );

  it('with no game to ask, what the hands do is for no world', () => {
    gameHand.start();
    show(makePointingHand());
    expect(gameHand.play()?.world).toBe(world());
    gameHand.watch(null);
    show(makePointingHand(), 1);
    expect(gameHand.play()?.world).toBeNull();
  });

  it('the camera stopped and started again counts as another person', () => {
    gameHand.start();
    show(drawnHand('open'));
    const before = gameHand.play()?.person;
    expect(gameHand.play()?.person).toBe(before);
    gameHand.stop();
    gameHand.start();
    show(drawnHand('open'));
    expect(gameHand.play()?.person).not.toBe(before);
  });

  it.each([10, 20, 30])(
    'practice does not borrow a kept sign to confirm the other hand (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      const count = Math.ceil(hz * 0.7) + 1;
      for (let i = 0; i < count; i++) showSlots([makePointingHand(), null], [BOX, BOX], 1000 / hz);
      expect(useGameHandStore.getState().practice?.step).toBe('back');

      practiseAgain();
      const unsure = unsureHand();
      for (let i = 0; i < Math.ceil(hz * 0.75); i++) {
        // Another sign in between: this hand's own finger never counts as shown (an unsure picture
        // alone would not start its count again).
        const second = i % 3 === 2 ? drawnHand('open') : makePointingHand();
        showSlots([unsure, second], [BOX, BOX], 1000 / hz);
      }
      expect(useGameHandStore.getState().practice?.step).toBe('walk');
    },
  );

  it.each([10, 20, 30])(
    'a camera started in the menu walks on the first raised finger (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      shown('menu');
      expect(useGameHandStore.getState().practice?.step).toBe('walk');
      shown('world');

      show(makePointingHand(), Math.ceil(hz * 0.8), 1000 / hz);
      expect(useGameHandStore.getState().practice?.step).toBe('back');
      for (let i = 0; i < hz * 2; i++) {
        if (i % 5 === 4) show('missed', 1, 1000 / hz);
        else if (i % 7 === 6) show(drawnHand('open'), 1, 1000 / hz);
        else showAsTwo(makePointingHand(), 1, 1000 / hz);
      }

      expect(useGameHandStore.getState().practice?.step).toBe('look');
      skipPractice();
      expect(shown()).toMatchObject({ walk: -1 });
    },
  );

  it.each([10, 20, 30])(
    'a walk held over a panel can resume after a hand is out of view for a second (%i readings a second)',
    (hz) => {
      gameHand.start();
      const point = makePointingHand();
      show(point, Math.ceil(hz * 0.6), 1000 / hz);
      expect(shown()?.walk).toBe(1);
      shown('panel');
      shown('world');

      show(null, hz + 2, 1000 / hz);
      show(point, Math.ceil(hz * 0.6), 1000 / hz);
      expect(shown()).toMatchObject({ walk: 1 });
    },
  );

  it.each([10, 20, 30])(
    'a lowered hand is already released when the world returns (%i readings a second)',
    (hz) => {
      gameHand.start();
      const point = makePointingHand();
      show(point, Math.ceil(hz * 0.6), 1000 / hz);
      shown('panel');
      show(palmAt(point, 1.02), Math.ceil(hz * 1.1) + 1, 1000 / hz);
      shown('world');

      show(point, Math.ceil(hz * 0.6), 1000 / hz);
      expect(shown()).toMatchObject({ walk: 1 });
    },
  );

  it.each([10, 20, 30])(
    'a fist begun over a panel cannot use until it opens in the world (%i readings a second)',
    async (hz) => {
      let panel = false;
      const { game } = await bootTestGame({
        platformSystems: (g) => [new HandInput(g, () => panel, () => gameHand)],
      });
      gameHand.start();
      skipPractice();
      await game.newGame('researcher-male');
      await game.scenes.load('physics-lab');
      for (let i = 0; i < 30; i++) game.update(1 / 60);

      const presses: string[] = [];
      const update = game.interaction.update.bind(game.interaction);
      game.interaction.update = (dt) => {
        if (game.input.wasPressed('interact')) presses.push('interact');
        update(dt);
      };
      panel = true;
      game.update(1 / 60);

      for (let i = 0; i < 2; i++) {
        show(makeFistHand(), 1, 1000 / hz, [false, false], false, true);
        game.update(1 / 60);
      }
      expect(gameHand.play('panel')).toMatchObject({ uses: 0, closed: [true, false] });

      panel = false;
      game.update(1 / 60);
      for (let i = 0; i < hz * 2; i++) {
        if (i % 5 === 4) show('missed', 1, 1000 / hz, [false, false], false, true);
        else if (i % 7 === 6)
          show(drawnHand('open'), 1, 1000 / hz, [false, false], false, true);
        else show(makeFistHand(), 1, 1000 / hz, [false, false], false, true);
        game.update(1 / 60);
      }
      expect(presses).toEqual([]);

      for (let i = 0; i < hz; i++) {
        show(drawnHand('open'), 1, 1000 / hz, [false, false], false, true);
        game.update(1 / 60);
      }
      expect(gameHand.play()?.closed).toEqual([false, false]);
      for (let i = 0; i < hz; i++) {
        show(makeFistHand(), 1, 1000 / hz, [false, false], false, true);
        game.update(1 / 60);
      }
      expect(presses).toEqual(['interact']);
    },
  );

  it('a fist that opened to a walk before a panel can press E again after it closes', async () => {
    let panel = false;
    const { game } = await bootTestGame({
      platformSystems: (g) => [new HandInput(g, () => panel, () => gameHand)],
    });
    gameHand.start();
    skipPractice();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 30; i++) game.update(1 / 60);

    const presses: string[] = [];
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      if (game.input.wasPressed('interact')) presses.push('interact');
      update(dt);
    };
    const read = (hand: HandFrame) => {
      show(hand, 1);
      game.update(1 / 60);
    };

    for (let i = 0; i < 25; i++) read(makeFistHand());
    expect(presses).toEqual(['interact']);
    for (let i = 0; i < 25; i++) read(makePointingHand());
    expect(gameHand.play()?.closed).toEqual([false, false]);

    panel = true;
    game.update(1 / 60);
    for (let i = 0; i < 10; i++) read(makePointingHand());
    panel = false;
    game.update(1 / 60);

    const beforeFreshFist = presses.length;
    for (let i = 0; i < 25; i++) read(drawnHand('open'));
    for (let i = 0; i < 25; i++) read(makeFistHand());
    expect(presses.slice(beforeFreshFist)).toEqual(['interact']);
  });

  it('a lesson behind the game is not moved: the hands have pointers of their own', () => {
    gameHand.start();
    expect(control.start.mock.lastCall?.[0]).toBe(2);
    expect(control.start.mock.lastCall?.[1]).not.toBe(VIRTUAL_POINTERS);
    show(makePointingHand());
    expect(VIRTUAL_POINTERS.map((p) => p.getState().source)).toEqual([null, null]);
  });

  it('the game gets what the hands ask for, and nothing once the camera is off', () => {
    expect(gameHand.play()).toBeNull();
    gameHand.start();
    show(makePointingHand());
    expect(gameHand.on()).toBe(true);
    expect(gameHand.play()).toMatchObject({ walk: 1, run: false, uses: 0 });
    expect(useGameHandStore.getState().signs).toEqual(['walk']);
    show(drawnHand('open'));
    expect(gameHand.play()?.walk).toBe(0);
    show(makeFistHand());
    expect(gameHand.play()?.uses).toBe(1);
    // The camera ends by itself: unplugged, or the window hidden.
    resetHandRuntime();
    expect(gameHand.play()).toBeNull();
    gameHand.stop();
    expect(taps.size).toBe(0);
    expect(useGameHandStore.getState().signs).toEqual([]);
  });

  const moved = (hand: HandFrame, dx: number, dy: number): HandFrame => ({
    ...hand,
    image: hand.image.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
  });

  it('a palm below the edge of the picture rests; beside or above it, or a hand cut off lower, goes on', () => {
    // The pointing hand's palm is at y 0.57, its lowest joint at 0.65.
    for (const [dx, dy, asks] of [
      [0.45, 0, { walk: 0, turn: -TURN }],
      [0, -0.45, { walk: 1, run: true }],
      [0, 0.45, { walk: 0, turn: 0 }],
      [0, 0.4, { walk: 1, run: false, turn: 0 }],
    ] as const) {
      gameHand.start();
      show(makePointingHand());
      show(moved(makePointingHand(), dx, dy), 12);
      expect(gameHand.play()).toMatchObject(asks);
      gameHand.stop();
    }
  });

  /** The hand moved up or down so that its palm is at height `y`. */
  const palmAt = (hand: HandFrame, y: number) => moved(hand, 0, y - (palmOf(hand)?.y ?? 0));

  it.each([10, 20, 30])(
    'uses each hand’s own reach when the other hand is closed (%i readings a second)',
    (hz) => {
      gameHand.start();
      const firstBox = { w: 0.7, h: 0.4 };
      const secondBox = { w: 0.56, h: 0.35 };
      const point = makePointingHand();
      for (let i = 0; i < hz; i++) {
        const walking = i % 5 === 4 ? 'missed' : i % 7 === 6 ? drawnHand('open') : point;
        showSlots([makeFistHand(), walking], [firstBox, secondBox], 1000 / hz);
      }

      for (let i = 0; i < hz; i++)
        showSlots([makeFistHand(), point], [firstBox, secondBox], 1000 / hz);
      const sideways = moved(point, 0.09, 0);
      for (let i = 0; i < hz; i++)
        showSlots([makeFistHand(), sideways], [firstBox, secondBox], 1000 / hz);

      expect(gameHand.play()).toMatchObject({ walk: 0 });
      expect(Math.abs(gameHand.play()?.turn ?? 0)).toBe(TURN);
    },
  );

  it.each([10, 20, 30])(
    'a person change starts both hand slots without the previous walk (%i readings a second)',
    (hz) => {
      gameHand.start();
      show(makePointingHand(), hz, 1000 / hz);
      show(unsureHand(), 1, 1000 / hz, [true, false], true);
      expect(gameHand.play()).toMatchObject({ walk: 0, turn: 0 });
      for (let i = 0; i < hz; i++) {
        if (i % 5 === 4) show('missed', 1, 1000 / hz);
        else if (i % 7 === 6) show(drawnHand('open'), 1, 1000 / hz);
        else show(unsureHand(), 1, 1000 / hz);
      }
      expect(gameHand.play()).toMatchObject({ walk: 0, turn: 0 });
    },
  );

  it('keeps a panel pointer owner change visible after several camera readings', () => {
    gameHand.start();
    gameHand.play('panel');

    // A is open, then closes on a button. The game sees A's press.
    show(drawnHand('open'), 2);
    const aOpen = gameHand.play('panel')?.cursor as { pressed: boolean; revision?: number } | null;
    expect(aOpen?.pressed).toBe(false);
    show(drawnHand('open'), 1, 40, [false, false], false, true);
    const aPress = gameHand.play('panel')?.cursor as { pressed: boolean; revision?: number } | null;
    expect(aPress?.pressed).toBe(true);

    // B takes over open. Several camera reads arrive before the next game frame.
    show(drawnHand('open'), 1, 40, [true, false], true);
    show(drawnHand('open'), 3);
    const bOpen = gameHand.play('panel')?.cursor as { pressed: boolean; revision?: number } | null;
    expect(bOpen?.pressed).toBe(false);
    expect(bOpen?.revision).not.toBe(aPress?.revision);
  });

  it.each([10, 20, 30])(
    'a held walk sign over a panel needs a new sign after it closes (%i readings a second)',
    (hz) => {
      gameHand.start();
      const point = makePointingHand();
      shown('panel');
      show(point, Math.ceil(hz * 0.6), 1000 / hz);
      for (let i = 1; i <= Math.ceil(hz * 0.5); i++)
        show(moved(point, (0.2 * i) / Math.ceil(hz * 0.5), 0), 1, 1000 / hz);
      shown('world');

      for (let i = 0; i < hz * 2; i++) {
        if (i % 5 === 4) show('missed', 1, 1000 / hz);
        else if (i % 7 === 6) show(drawnHand('open'), 1, 1000 / hz);
        else show(moved(point, 0.2, 0), 1, 1000 / hz);
        expect(shown()).toMatchObject({ walk: 0, turn: 0 });
      }

      show(drawnHand('open'), Math.ceil(hz * 0.6), 1000 / hz);
      show(moved(point, 0.2, 0), Math.ceil(hz * 0.6), 1000 / hz);
      expect(shown()).toMatchObject({ walk: 1, turn: 0 });
    },
  );

  it('an open hand let down with its wrist out of the picture gives back the view it drew', () => {
    // The drawn open hand's wrist is 0.164 below its palm: out of the picture from a palm at 0.84.
    // (The synthetic open hand is no sign for the net trained on webcam video too.)
    for (const rest of [0.86, 0.93, 0.99]) {
      gameHand.start();
      show(palmAt(drawnHand('open'), 0.4), 20);
      let drew = 0;
      for (let y = 0.4; y < rest; y += 0.04) {
        show(palmAt(drawnHand('open'), y), 1);
        drew = Math.max(drew, Math.abs(gameHand.play()?.lookY ?? 0));
      }
      // The open hand was read: the view moved on its way down.
      expect(drew).toBeGreaterThan(0.1);
      show(palmAt(drawnHand('open'), rest), 50);
      expect(gameHand.play()?.lookY).toBeCloseTo(0, 1);
      gameHand.stop();
    }
  });

  it.each([10, 20, 30])(
    'a palm shaken at the bottom edge stops the player once, without a stutter (%i a second)',
    (hz) => {
      let seed = 7;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      gameHand.start();
      show(palmAt(makePointingHand(), 0.6), 10, 1000 / hz);
      const walks = [gameHand.play()?.walk];
      for (let k = 0; k < 5 * hz; k++) {
        show(palmAt(makePointingHand(), 0.997 + 0.004 * (2 * rand() - 1)), 1, 1000 / hz);
        walks.push(gameHand.play()?.walk);
      }
      expect(walks[0]).toBe(1);
      expect(walks.filter((walk, k) => k > 0 && walk !== walks[k - 1])).toEqual([0]);
      expect(useGameHandStore.getState().idle).toBe('low');
      // Raised back into the picture, the finger walks again.
      show(palmAt(makePointingHand(), 0.9), 10, 1000 / hz);
      expect(gameHand.play()?.walk).toBe(1);
    },
  );

  it('a hand cut off only at the bottom is read as a whole one: a fist there is one E press', () => {
    gameHand.start();
    show(drawnHand('open'));
    show(moved(makeFistHand(), 0, 0.45), 12);
    expect(gameHand.play()?.uses).toBe(1);
    // Cut off at a side, its sign is not read: it makes none.
    gameHand.start();
    show(drawnHand('open'));
    show(moved(makeFistHand(), 0.45, 0), 12);
    expect(gameHand.play()?.uses).toBe(0);
  });

  it('the panel says how the player moves, and why it stopped', () => {
    const state = () => useGameHandStore.getState();
    gameHand.start();
    show(makePointingHand());
    expect(state()).toMatchObject({ signs: ['walk'], walk: 1, turn: false, idle: null });
    // The picture is not mirrored: a hand to the person's right is to its left.
    show(moved(makePointingHand(), -0.15, 0), 12);
    expect(state()).toMatchObject({ signs: ['walk'], walk: 0, turn: true, idle: null });
    show(moved(makePointingHand(), 0, 0.45), 4);
    expect(state()).toMatchObject({ signs: [], walk: 0, turn: false, idle: 'low' });
    // Lost from the picture, it is still said for a while.
    show(null, 25);
    expect(state().idle).toBe('low');
    show(null, 60);
    expect(state().idle).toBeNull();
    show(makePointingHand());
    expect(state().idle).toBeNull();
  });

  it('a hand no sign is certain of does not walk on for long', () => {
    const unsure = unsureHand();
    gameHand.start();
    show(drawnHand('point'));
    show(unsure, 10);
    expect(gameHand.play()?.walk).toBe(1);
    show(unsure, 20);
    expect(gameHand.play()?.walk).toBe(0);
    // A second later the panel says what to do about it.
    expect(useGameHandStore.getState().idle).toBeNull();
    show(unsure, 30);
    expect(useGameHandStore.getState().idle).toBe('unclear');
    show(makePointingHand());
    expect(useGameHandStore.getState().idle).toBeNull();
  });

  it('a hand missed for a moment walks on; one the pointer has given up stands', () => {
    gameHand.start();
    show(makePointingHand());
    const missed = { sentAt: 0, aspect: 1, boxes: [BOX], tracked: [null, null] };
    const tell = () => {
      t += 40;
      for (const tap of taps) tap({ ...missed, sentAt: t - LAG } as unknown as TapFrame);
    };
    tell();
    expect(gameHand.play()?.walk).toBe(1);
    control.start.mock.lastCall?.[1][0].getState().clear();
    tell();
    expect(gameHand.play()?.walk).toBe(0);
  });

  it.each([10, 20, 30])(
    'a different movement sign after a panel is fresh (%i readings a second)',
    (hz) => {
      const read = (target: 'point' | 'two') => {
        noisyAt(hz, hz, target);
      };
      gameHand.start();
      read('point');
      expect(shown()?.walk).toBe(1);

      shown('panel');
      read('point');
      shown('panel');
      expect(shown('world')?.walk).toBe(0);
      read('two');
      expect(shown()?.walk).toBe(-1);

      gameHand.stop();
      gameHand.start();
      read('two');
      expect(shown()?.walk).toBe(-1);
      shown('panel');
      read('two');
      shown('panel');
      expect(shown('world')?.walk).toBe(0);
      read('point');
      expect(shown()?.walk).toBe(1);
    },
  );

  it('a cached walk for a hand missed for four readings before a panel needs a fresh sign', () => {
    const hz = 10;
    gameHand.start();
    noisyAt(hz, hz, 'point');
    expect(shown()?.walk).toBe(1);

    show('missed', 4, 1000 / hz);
    shown('panel');
    expect(shown('world')?.walk).toBe(0);
    noisyAt(hz, hz * 2, 'point');
    expect(shown()?.walk).toBe(0);
  });

  it('a fist started over a panel stays closed until it is seen open', () => {
    gameHand.start();
    show(drawnHand('open'), 1, 100);
    shown('panel');
    show(makeFistHand(), 2, 100);
    expect(shown('panel')).toMatchObject({ uses: 0, closed: [true, false] });

    shown('world');
    show(makeFistHand(), 1, 100);
    expect(shown()).toMatchObject({ closed: [true, false] });

    show(drawnHand('open'), 6, 100);
    expect(shown()?.closed).toEqual([false, false]);
    show(makeFistHand(), 6, 100);
    expect(shown()?.uses).toBe(1);
  });

  it('a fist held as a panel opens holds nothing there, nor after it closes, until closed anew', () => {
    gameHand.start();
    show(makeFistHand());
    expect(shown()).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
    // The game asks before the next picture comes.
    expect(shown('panel')?.hold).toBeNull();
    show(makeFistHand());
    expect(shown()?.hold).toBeNull();
    show(makeFistHand());
    expect(shown()?.hold).toBeNull();
    show(makePointingHand(), 20);
    show(makeFistHand());
    expect(shown()?.hold).toMatchObject({ hand: 0, id: 2 });
    show(null);
    show(null, 10);
    expect(shown()?.hold).toBeNull();
  });

  it('a pointer first after 0.5 seconds keeps the walk origin within SAME_WALK', () => {
    const pointAt = (dy: number): HandFrame => {
      const point = drawnHand('point');
      return { ...point, image: point.image.map((p) => ({ ...p, y: p.y + dy })) };
    };
    gameHand.start();
    show(pointAt(0.27), 10);
    expect(gameHand.play()).toMatchObject({ walk: 1, run: false });

    show(null, 1, 500);
    show(pointAt(0), 10, 40, [true, false]);
    expect(gameHand.play()).toMatchObject({ walk: 1, run: true, turn: 0 });
  });

  it('a fist lost for 0.5 seconds is not opened by a pointer first reading', () => {
    gameHand.start();
    show(makeFistHand(), 10);
    expect(gameHand.play()).toMatchObject({ uses: 1, opened: [0, 0] });

    show(null, 1, 500);
    show(makeFistHand(), 1, 40, [true, false]);
    expect(gameHand.play()).toMatchObject({ opened: [0, 0] });
  });

  it.each([10, 25])(
    'another fist on the same pointer does not inherit the hold (%i readings a second)',
    (hz) => {
      const every = 1000 / hz;
      const far = makeFistHand();
      const fist = { ...far, image: far.image.map((p) => ({ ...p, x: p.x + 0.3 })) };
      gameHand.start();
      show(far, hz, every);
      expect(gameHand.play()).toMatchObject({ uses: 1, hold: { hand: 0, id: 1 } });
      show('missed', 2, 120);
      show(fist, 1, every, [true, false]);
      expect(gameHand.play()?.hold).toBeNull();
      show(fist, hz, every);
      expect(gameHand.play()).toMatchObject({ uses: 1, opened: [0, 0], hold: null });
      show(drawnHand('open'), hz, every);
      show(fist, hz, every);
      expect(gameHand.play()?.hold).toMatchObject({ hand: 0, id: 2 });
    },
  );

  it('a view the game did not show moving down is not given back when the arm has gone', () => {
    const open = (y: number) => drawnHand('open', y - 0.35);
    for (const shows of ['world', 'panel', 'menu'] as const) {
      gameHand.start();
      show(open(0.35), 20);
      for (let y = 0.35; y < 0.5; y += 0.03) show(open(y), 1);
      const drawn = shown(shows)?.lookY ?? 0;
      expect(drawn).toBeGreaterThan(0.1);
      show(null, 1);
      expect(shown()?.lookY).toBeCloseTo(shows === 'world' ? 0 : drawn, 1);
      gameHand.stop();
    }
  });

  it('a panel of the game is open: the camera panel keeps clear of its buttons', () => {
    const panel = () => useGameHandStore.getState().panel;
    gameHand.start();
    gameHand.play('menu');
    expect(panel()).toBe(false);
    gameHand.play('panel');
    show(makePointingHand());
    expect(panel()).toBe(true);
    gameHand.play('world');
    expect(panel()).toBe(false);
    gameHand.play('panel');
    gameHand.stop();
    expect(panel()).toBe(false);
  });

  describe('over a panel the game gets one hand as its pointer', () => {
    /** One reading of both hands, each pointer where and as `handControl` would put it. */
    const tell = (
      hands: readonly (HandFrame | null)[],
      as: readonly { pressed?: boolean; closure?: number }[] = [],
      first: readonly [boolean, boolean] = [false, false],
    ) => {
      const pointers = control.start.mock.lastCall?.[1];
      if (!pointers) throw new Error('no pointers');
      t += 40;
      hands.forEach((hand, i) => {
        const pointer = pointers[i]?.getState();
        const at = { x: 0.2 + 0.6 * i, y: 0.4 };
        if (hand) pointer?.set({ source: 'hand', ...at, pressed: false, closure: 0, ...as[i] });
        else pointer?.clear();
      });
      const tracked = hands.map((hand) => hand && { hand, sure: true });
      const frame = { sentAt: t - LAG, aspect: 1, boxes: [BOX], tracked, first };
      for (const tap of taps) tap(frame as unknown as TapFrame);
    };
    const cursor = () => gameHand.play('panel')?.cursor;
    /** Smaller in the picture by `part`: farther from the camera. */
    const far = (hand: HandFrame, part = 0.6): HandFrame => ({
      ...hand,
      image: hand.image.map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * part,
        y: 0.5 + (p.y - 0.5) * part,
      })),
    });
    const FIST = { pressed: true, closure: 1.5 };

    it('the nearer hand, chosen again when a panel opens, kept while it is closed', () => {
      gameHand.start();
      // In the world the pointer keeps to the hand seen first: a slightly nearer one does not take it.
      tell([makeOpenHand(), null]);
      tell([far(makeOpenHand(), 0.85), makeOpenHand()]);
      expect(gameHand.play('world')?.cursor).toBeNull();
      expect(gameHand.play('menu')?.cursor).toBeNull();
      // A panel opens: the nearer hand is chosen in the next reading and given from the one after.
      expect(cursor()).toBeNull();
      tell([far(makeOpenHand(), 0.85), makeOpenHand()]);
      expect(cursor()).toBeNull();
      tell([far(makeOpenHand(), 0.85), makeOpenHand()]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: false });
      // Closed, it keeps the pointer, even with the other hand clearly nearer.
      tell([makeOpenHand(), far(makeFistHand())], [{}, FIST]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: true });
      // Open, it gives it up to the nearer one: no pointer for a reading, so nothing pressed goes on.
      tell([makeOpenHand(), far(makeOpenHand())]);
      expect(cursor()).toBeNull();
      tell([makeOpenHand(), far(makeOpenHand())]);
      expect(cursor()).toMatchObject({ x: 0.2, y: 0.4, pressed: false });
      // Lowered below the picture: the hand raised in view takes it.
      const lowered = (hand: HandFrame): HandFrame => ({
        ...hand,
        image: hand.image.map((p) => ({ ...p, y: p.y + 0.45 })),
      });
      tell([lowered(makeOpenHand()), far(makeOpenHand())]);
      expect(cursor()).toBeNull();
      tell([lowered(makeOpenHand()), far(makeOpenHand())]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: false });
      tell([null, null]);
      expect(cursor()).toBeNull();
    });

    it('keeps the panel pointer until the palm itself is below the picture', () => {
      gameHand.start();
      gameHand.play('panel');
      const open = makeOpenHand();
      tell([open, null]);
      tell([open, null]);
      expect(cursor()).toMatchObject({ x: 0.2, y: 0.4, pressed: false });

      const bottomCut = Array.from({ length: 20 }, (_, i) => palmAt(open, 0.65 + i * 0.02)).find(
        (hand) => (palmOf(hand)?.y ?? 1) < 1 && hand.image.some(({ y }) => y >= 1),
      );
      if (!bottomCut) throw new Error('the test hand never reached the bottom edge');
      tell([bottomCut, null]);
      expect(cursor()).toMatchObject({ x: 0.2, y: 0.4, pressed: false });

      const low = palmAt(open, 1.01);
      tell([low, open]);
      expect(cursor()).toBeNull();
      tell([low, open]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: false });
    });

    it('a hand that takes the pointer closed presses only once it has been seen open', () => {
      gameHand.start();
      gameHand.play('panel');
      tell([makeOpenHand(), makeOpenHand()]);
      tell([makeOpenHand(), makeOpenHand()]);
      expect(cursor()).toMatchObject({ x: 0.2, y: 0.4, pressed: false });
      // The followed hand is lost; the other one is a fist.
      tell([null, makeFistHand()], [{}, FIST]);
      expect(cursor()).toBeNull();
      tell([null, makeFistHand()], [{}, FIST]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: true });
      tell([null, makeOpenHand()]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: false });
      // Another hand on the same pointer (`first`), closed, though not yet allowed to take hold.
      const unsure = { pressed: false, closure: 1.5 };
      tell([null, makeFistHand()], [{}, unsure], [false, true]);
      expect(cursor()).toBeNull();
      tell([null, makeFistHand()], [{}, unsure]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: true });
      tell([null, makeOpenHand()]);
      expect(cursor()).toMatchObject({ x: 0.8, y: 0.4, pressed: false });
    });
  });

  it('a fist swung to a side, or pushed forward, is told once; a raised finger swung is not', () => {
    const shift = (hand: HandFrame, dx: number, grow: number): HandFrame => ({
      ...hand,
      image: hand.image.map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * grow + dx,
        y: 0.5 + (p.y - 0.5) * grow,
      })),
    });
    const swing = (hand: HandFrame, dx: number, grow: number) => {
      show(hand, 20);
      for (let i = 1; i <= 8; i++) show(shift(hand, (dx * i) / 8, 1 + ((grow - 1) * i) / 8), 1);
      show(shift(hand, dx, grow), 10);
      return gameHand.play();
    };
    // The picture is not mirrored: the person's right is its left.
    gameHand.start();
    expect(swing(makeFistHand(), -0.3, 1)).toMatchObject({
      items: 1,
      throws: 0,
      uses: 1,
      opened: [0, 0],
    });
    gameHand.start();
    expect(swing(makeFistHand(), 0, 1.8)).toMatchObject({ items: 0, throws: 1, jumps: 0 });
    gameHand.start();
    expect(swing(makePointingHand(), -0.3, 1)).toMatchObject({ items: 0, throws: 0, uses: 0 });
  });

  it('no reading for a second stops the player', () => {
    gameHand.start();
    show(makePointingHand());
    t += 999 - LAG;
    expect(gameHand.play()?.walk).toBe(1);
    t += 1;
    expect(gameHand.play()).toBeNull();
    // The sign from before is not there for the next reading to go on with: one is not yet a sign.
    t += 100;
    show(makePointingHand(), 1);
    expect(gameHand.play()?.walk).toBe(0);
    show(makePointingHand());
    expect(gameHand.play()?.walk).toBe(1);
  });

  it('starting again after a fault leaves one reader, with nothing left over', () => {
    gameHand.start();
    show(makeFistHand());
    useHandStore.setState({ status: 'error', error: 'lost' });
    gameHand.start();
    expect(taps.size).toBe(1);
    expect(gameHand.play()).toBeNull();
  });

  it('playing by hand counts as use for the break reminder, however long one sign lasts', () => {
    gameHand.start();
    show(makePointingHand());
    const seen = vi.fn();
    window.addEventListener(FRAME_ACTIVITY, seen);
    show(makePointingHand());
    window.removeEventListener(FRAME_ACTIVITY, seen);
    expect(seen).toHaveBeenCalled();
  });

  it('without the game there is no camera: nothing would say that it is on', () => {
    useGameStore.setState({ open: false });
    gameHand.start();
    expect(control.start).not.toHaveBeenCalled();
    // Nor does it end a lesson's camera.
    expect(control.stop).not.toHaveBeenCalled();
    expect(taps.size).toBe(0);
  });
});

describe('the practice before playing SimLab 3D by hand', () => {
  const step = () => useGameHandStore.getState().practice?.step;
  const fistAt = (dx: number): HandFrame => {
    const fist = makeFistHand();
    return { ...fist, image: fist.image.map((p) => ({ ...p, x: p.x + dx })) };
  };
  /** The fist still closed is carried aside in `seconds`, then opens. */
  const pullAndOpen = (hz: number, seconds = 0.6) => {
    const frames = Math.ceil(hz * seconds);
    for (let i = 1; i <= frames; i++) show(fistAt((0.2 * i) / frames), 1, 1000 / hz);
    show(drawnHand('open'), Math.ceil(hz * 0.6), 1000 / hz);
  };

  it.each([
    [10, 0.6],
    [10, 0.2],
    [20, 0.6],
    [20, 0.2],
    [30, 0.6],
    [30, 0.2],
  ])('a pull passes once the hand opens, slow or as quick as a swing (%i a second, %f s)', (hz, s) => {
    useGameHandStore.setState({ practised: false });
    gameHand.start();
    const long = Math.ceil(hz * 0.8);
    show(makePointingHand(), long, 1000 / hz);
    showAsTwo(makePointingHand(), long, 1000 / hz);
    show(drawnHand('open'), long, 1000 / hz);
    show(makeFistHand(), long, 1000 / hz);
    expect(step()).toBe('drag');
    // Opened where it closed: no pull.
    show(drawnHand('open'), long, 1000 / hz);
    show(makeFistHand(), long, 1000 / hz);
    expect(step()).toBe('drag');
    pullAndOpen(hz, s);
    expect(step()).toBe('rest');
    expect(gameHand.play()).toBeNull();
  });

  it.each([10, 20, 30])(
    'a missed reading does not count as letting the arm down (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      show(makePointingHand(), Math.ceil(hz * 0.8), 1000 / hz);
      showAsTwo(makePointingHand(), Math.ceil(hz * 0.8), 1000 / hz);
      show(drawnHand('open'), Math.ceil(hz * 0.8), 1000 / hz);
      show(makeFistHand(), Math.ceil(hz * 0.8), 1000 / hz);
      pullAndOpen(hz);
      expect(step()).toBe('rest');

      for (let i = 0; i < hz * 2; i++) {
        if (i % 5 === 4) show('missed', 1, 1000 / hz);
        else if (i % 7 === 6) show(drawnHand('open'), 1, 1000 / hz);
        else show(makeFistHand(), 1, 1000 / hz);
      }
      expect(step()).toBe('rest');
    },
  );

  it('the first start asks for each sign once; meanwhile the game gets nothing', () => {
    useGameHandStore.setState({ practised: false });
    gameHand.start();
    expect(step()).toBe('walk');
    show(makePointingHand(), 25);
    expect(gameHand.play()).toBeNull();
    expect(step()).toBe('back');
    showAsTwo(makePointingHand());
    expect(gameHand.play()).toBeNull();
    expect(step()).toBe('look');
    show(drawnHand('open'), 25);
    expect(step()).toBe('use');
    show(makeFistHand(), 25);
    expect(step()).toBe('drag');
    pullAndOpen(25);
    expect(step()).toBe('rest');
    expect(gameHand.play()).toBeNull();
    show(null, 25);
    expect(step()).toBeNull();
    expect(gameHand.play()).toMatchObject({ walk: 0 });
    showAsTwo(makePointingHand());
    expect(gameHand.play()).toMatchObject({ walk: -1 });
    // Not again at the next start.
    gameHand.stop();
    gameHand.start();
    expect(useGameHandStore.getState().practice).toBeNull();
    show(makePointingHand());
    expect(gameHand.play()?.walk).toBe(1);
  });

  it('at 10 readings a second, with pictures missed and misread, every step still passes', () => {
    useGameHandStore.setState({ practised: false });
    gameHand.start();
    // Each sign for 1.2 s; one picture in four missed or read as something else.
    const tenHz = (hand: HandFrame | null, odd: HandFrame | 'missed') => {
      for (let i = 0; i < 12; i++) show(i % 4 === 3 ? odd : hand, 1, 100);
    };
    tenHz(makePointingHand(), drawnHand('open'));
    expect(step()).toBe('back');
    for (let i = 0; i < 12; i++)
      if (i % 4 === 3) show(drawnHand('open'), 1, 100);
      else showAsTwo(makePointingHand(), 1, 100);
    expect(step()).toBe('look');
    tenHz(drawnHand('open'), 'missed');
    expect(step()).toBe('use');
    tenHz(makeFistHand(), drawnHand('open'));
    expect(step()).toBe('drag');
    pullAndOpen(10);
    expect(step()).toBe('rest');
    // A hand seen for one picture while the arm is down.
    tenHz(null, drawnHand('open'));
    expect(step()).toBeNull();
  });

  it.each([10, 20, 30])(
    'does not add an unsure hand to another hand alternating point and neutral (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      const point = makePointingHand();
      const unsure = unsureHand();
      for (let i = 0; i < hz * 1.6; i++) {
        const first =
          i < Math.ceil(hz * 0.35)
            ? point
            : i % 5 === 4
              ? 'missed'
              : i % 7 === 6
                ? drawnHand('open')
                : unsure;
        const second = i % 2 === 0 ? point : unsure;
        showSlots([first, second], [BOX, BOX], 1000 / hz);
      }
      expect(step()).toBe('walk');
    },
  );

  it.each([10, 20, 30])(
    'does not pass from short uncertain signs made by different hands (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      const point = makePointingHand();
      const unsure = unsureHand();
      const points = Math.round(hz * 0.3);
      const uncertain = Math.round(hz * 0.2);
      const every = 1000 / hz;

      // Each hand shows point for 0.3 s, then the net is unsure for 0.2 s. B is a new hand in A's slot.
      show(point, points, every, [true, false]);
      show(unsure, uncertain, every);
      show(point, points, every, [true, false]);
      show(unsure, uncertain, every);

      expect(step()).toBe('walk');
    },
  );

  it.each([10, 20, 30])(
    'restarts a slot’s evidence when frame.first marks another hand (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      const point = makePointingHand();
      const every = 1000 / hz;
      const firstHand = Math.round(hz * 0.5) + 1;
      const nextHand = Math.round(hz * 0.3);

      show(point, firstHand, every, [true, false]);
      show(point, nextHand, every, [true, false]);

      expect(step()).toBe('walk');
    },
  );

  it.each([10, 20, 30])(
    'restarts every slot’s evidence when frame.newPerson changes the player (%i readings a second)',
    (hz) => {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      const point = makePointingHand();
      const every = 1000 / hz;
      const firstHand = Math.round(hz * 0.5) + 1;
      const nextHand = Math.round(hz * 0.3);

      show(point, firstHand, every, [true, false]);
      show(point, nextHand, every, [false, false], true);

      expect(step()).toBe('walk');
    },
  );

  it('a sign the game only keeps, through a hand cut off at the top or one it is unsure of, is not read', () => {
    const raised = makePointingHand();
    const cut = { ...raised, image: raised.image.map((p) => ({ ...p, y: p.y - 0.55 })) };
    for (const odd of [cut, unsureHand()]) {
      useGameHandStore.setState({ practised: false });
      gameHand.start();
      // Three readings make the sign the game's; the hand is then no longer seen making it.
      show(raised, 3, 100);
      show(odd, 6, 100);
      expect(step()).toBe('walk');
      gameHand.stop();
    }
  });

  it('over a game panel the hand is its pointer, and the practice waits for the panel to close', () => {
    useGameHandStore.setState({ practised: false });
    gameHand.start();
    shown('panel');
    show(makePointingHand(), 25);
    // The camera panel says the hand is the pointer: so it is, and the pointing made no step pass.
    expect(shown('panel')).toMatchObject({ cursor: { x: 0.5, y: 0.5, pressed: false } });
    expect(step()).toBe('walk');
    // Back in the world the held sign from the panel is still not a fresh walk sign.
    expect(shown('world')).toBeNull();
    show(makePointingHand(), 25);
    expect(step()).toBe('walk');
    expect(shown('world')).toBeNull();
    // Show another sign, then make a new walk sign in the world.
    show(drawnHand('open'), 25);
    expect(step()).toBe('walk');
    show(makePointingHand(), 25);
    expect(step()).toBe('back');
    showAsTwo(makePointingHand());
    expect(step()).toBe('look');
    expect(shown('world')).toBeNull();
  });

  it('the app guide says the panel keeps the hand pointer during practice', () => {
    const guide = readFileSync(join(process.cwd(), 'data/app_guide.json'), 'utf8');
    expect(guide).toContain(
      'while a game panel is open, the hand remains its pointer and practice waits until it closes',
    );
  });

  it('"Bỏ qua" plays at once; "Làm quen lại" asks again, and only while the camera is on', () => {
    useGameHandStore.setState({ practised: false });
    gameHand.start();
    // Turned off half way: the next start asks again.
    gameHand.stop();
    gameHand.start();
    expect(step()).toBe('walk');
    show(makePointingHand());
    expect(gameHand.play()).toBeNull();
    skipPractice();
    expect(useGameHandStore.getState().practice).toBeNull();
    expect(gameHand.play()?.walk).toBe(1);
    practiseAgain();
    expect(step()).toBe('walk');
    expect(gameHand.play()).toBeNull();
    gameHand.stop();
    gameHand.start();
    expect(useGameHandStore.getState().practice).toBeNull();
    gameHand.stop();
    practiseAgain();
    expect(useGameHandStore.getState().practice).toBeNull();
  });
});

/*
 * The camera and the game do not go in step: two readings may come between two frames of the game, and
 * a frame before the reading it waits for. What the game has not read yet, or has queued, belongs to a
 * place and to a hand: here through SimLab's side and the game's, nothing in between left out.
 */
describe.each([7, 10, 15, 25, 30])('out of step with the game (%i readings a second)', (hz) => {
  const every = 1000 / hz;
  const PENDULUM = 'phys-waves/pendulum';
  const GATE = `${PENDULUM}-light-gate`;
  const SPEED = 'phys-kinematics/speed';
  /** The readings that make a sign. */
  const SURE = Math.max(3, Math.ceil(0.12 * hz) + 1);
  const NEW = [true, false] as const;

  let game: Awaited<ReturnType<typeof gameWithHandInput>>['game'];
  let hands: HandInput;
  let panel: (open: boolean) => void;
  let presses: string[];
  let done: string[];

  /** So many readings, each with the frames of the game until the next one. */
  const live = (hand: HandFrame | null, readings: number) => {
    for (let k = 0; k < readings; k++) {
      show(hand, 1, every);
      frames(Math.round(60 / hz));
    }
  };
  const frames = (n: number) => {
    for (let k = 0; k < n; k++) game.update(1 / 60);
  };
  /** The hand moved to a side by so much of its reach. */
  const moved = (hand: HandFrame, dx: number): HandFrame => ({
    ...hand,
    image: hand.image.map((p) => ({ ...p, x: p.x + dx * BOX.w })),
  });
  const fist = (dx = 0) => moved(makeFistHand(), dx);

  beforeEach(async () => {
    ({ game, hands, panel, presses } = await gameWithHandInput());
    done = [];
  });

  const aimAtGate = () => {
    assemble(game, PENDULUM);
    aimAt(game, PENDULUM, GATE, () => game.interaction.clickAction(GATE)?.clickOnly === true);
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    live(drawnHand('open'), hz);
  };
  const gate = () => game.stations.slideValue(GATE, 'slide');

  /** A fist at the magnet's two actions, the hand open again over them. */
  const askAtMagnet = () => {
    assemble(game, SPEED);
    aimAt(game, SPEED, `${SPEED}-magnet`);
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    live(drawnHand('open'), hz);
    live(fist(), SURE);
    live(drawnHand('open'), hz);
    const [option] = hands.choice?.options ?? [];
    if (option?.id !== 'trigger') throw new Error('the magnet does not ask');
    return option;
  };

  it('a quick pull told together with the closing is a pull from where the fist closed', () => {
    aimAtGate();
    const from = gate();
    live(fist(), SURE - 1);
    expect(gameHand.play()?.uses).toBe(0);
    show(fist(), 1, every);
    expect(gameHand.play()?.uses).toBe(1);
    show(fist(0.2), 1, every); // before the next frame of the game
    frames(Math.round(60 / hz));
    expect(game.handles.dragging).toBe(true);
    live(moved(drawnHand('open'), 0.2), SURE + 1);
    expect(game.handles.dragging).toBe(false);
    expect(hands.choice).toBeNull();
    expect(Math.abs(gate() - from)).toBeGreaterThan(0.1);
  });

  it('a pull read with the closing moves the part, though the next frame reads the opening', () => {
    aimAtGate();
    const from = gate();
    live(fist(), SURE - 1);
    show(fist(), 1, every);
    show(fist(0.2), 1, every);
    frames(1);
    show(moved(drawnHand('open'), 0.2), SURE, every); // the game stands still meanwhile
    expect(gameHand.play()).toMatchObject({ hold: null, opened: [1, 0] });
    frames(3);
    expect(game.handles.dragging).toBe(false);
    expect(hands.choice).toBeNull();
    expect(Math.abs(gate() - from)).toBeGreaterThan(0.1);
  });

  const BALL = 'phys-kinematics/steel-ball';
  /** The steel ball in the player's hand, taken by the first hand's fist, open again. */
  const carryBall = () => {
    frames(90); // the ball settles
    placePlayer(game, [-3, 0, -3.8]);
    lookAt(game, [-3, 0.94, -4.6]);
    live(drawnHand('open'), hz);
    live(fist(), SURE);
    live(drawnHand('open'), hz);
    expect(game.interaction.heldId).toBe(BALL);
  };
  const liveBoth = (first: HandFrame | null, second: HandFrame | null, readings: number) => {
    for (let k = 0; k < readings; k++) {
      showSlots([first, second], [BOX, BOX], every);
      frames(Math.round(60 / hz));
    }
  };

  it('what waits to be put down is, by the other hand, though its own went between two frames', () => {
    carryBall();
    live(fist(), SURE - 1);
    show(fist(), 1, every);
    show('missed', 1, every);
    show(drawnHand('open'), 1, every, NEW);
    const { closed, usesByHand, opened } = gameHand.play() ?? {};
    expect([closed, usesByHand, opened]).toEqual([[false, false], [2, 0], [1, 0]]);
    frames(1);
    liveBoth(null, drawnHand('open'), hz);
    liveBoth(null, fist(), SURE);
    expect(game.interaction.heldId).toBe(BALL);
    liveBoth(null, drawnHand('open'), SURE + 1);
    expect(game.interaction.heldId).toBeNull();
  });

  it('what waits to be put down is, by the other hand, though its own stays and is read as no sign', () => {
    carryBall();
    live(drawnHand('grab'), SURE);
    liveBoth(unsureHand(), drawnHand('open'), 2 * hz);
    expect(gameHand.play()).toMatchObject({ usesByHand: [2, 0], opened: [1, 0] });
    liveBoth(unsureHand(), fist(), SURE);
    expect(game.interaction.heldId).toBe(BALL);
    liveBoth(unsureHand(), drawnHand('open'), SURE + 1);
    expect(game.interaction.heldId).toBeNull();
  });

  // The same at every frame rate, whatever the hands do: handFrames.test.ts, without the game's world.
  it('both fists closed between two frames: only the opening of the first one puts the thing down', () => {
    carryBall();
    liveBoth(drawnHand('open'), drawnHand('open'), hz);
    liveBoth(drawnHand('open'), fist(), 1);
    liveBoth(fist(), fist(), SURE - 2);
    expect(gameHand.play()?.usesByHand).toEqual([1, 0]);
    for (const uses of [
      [1, 1],
      [2, 1],
    ]) {
      showSlots([fist(), fist()], [BOX, BOX], every);
      expect(gameHand.play()?.usesByHand).toEqual(uses);
    }
    frames(Math.round(60 / hz));
    liveBoth(drawnHand('open'), fist(), hz);
    expect(gameHand.play()?.opened).toEqual([2, 0]);
    expect(game.interaction.heldId).toBe(BALL);
    liveBoth(drawnHand('open'), drawnHand('open'), SURE + 1);
    expect(game.interaction.heldId).toBeNull();
  });

  /** A reading while the game shows no world. */
  const meanwhile = () => {
    showSlots([fist(), fist()], [BOX, BOX], every);
  };

  /** Both fists are told between two frames: the first one's press is done, the other's waits a frame. */
  const pressTwice = (before = () => {}) => {
    liveBoth(drawnHand('open'), drawnHand('open'), hz);
    liveBoth(fist(), drawnHand('open'), 1);
    liveBoth(fist(), fist(), SURE - 2);
    for (let k = 0; k < 2; k++) showSlots([fist(), fist()], [BOX, BOX], every);
    expect(gameHand.play()?.usesByHand).toEqual([1, 1]);
    before();
    frames(1);
  };

  /** In the next frame the player is through the door to the hub: no loading, another scene. */
  const throughTheDoor = async () => {
    expect(await game.scenes.attach('simlab-hub')).toBeNull();
    const [x, , z] = game.scenes.offsetOf('simlab-hub') ?? [0, 0, 0];
    const hub = game.content.scenes.get('simlab-hub');
    if (hub.kind !== 'world') throw new Error('no hub');
    const { position } = hub.spawn;
    return () => {
      placePlayer(game, [position[0] + x, 0, position[2] + z], 0, 1.2);
    };
  };
  const inTheHub = () => game.state.session.sceneId === 'simlab-hub';
  /** The LAN chat opened with Enter, a reading, closed with Esc: all before the next frame. */
  const chat = (reading: () => void) => {
    panel(true);
    reading();
    panel(false);
  };

  it.each<[string, (meanwhile: () => void) => unknown]>([
    [
      'the game goes on after a pause',
      (meanwhile) => {
        game.pause();
        meanwhile();
        game.resume();
      },
    ],
    [
      'a scene has loaded',
      async (meanwhile) => {
        const loading = game.scenes.load('physics-lab');
        meanwhile();
        await loading;
      },
    ],
    ['the chat is closed', chat],
  ])('a fist begun once %s presses in the very next frame, once', async (_, cover) => {
    for (const [drawnMeanwhile, pose] of [
      [0, undefined],
      [1, undefined],
      [0, 'none'],
      [1, 'none'],
    ] as const) {
      signOverride.pose = pose; // the hand is open, or makes no sign
      live(drawnHand('open'), hz);
      presses.length = 0;
      await cover(() => {
        show(drawnHand('open'), SURE, every);
        frames(drawnMeanwhile);
      });
      signOverride.pose = undefined;
      show(fist(), SURE, every);
      expect(presses).toEqual([]);
      frames(1);
      expect(presses).toEqual(['interact']);
      live(fist(), hz);
      expect(presses).toEqual(['interact']);
    }
  });

  it('two fists told before the door: neither is done behind it, not even in the frame of the door', async () => {
    const step = await throughTheDoor();
    pressTwice(step);
    frames(3);
    expect([inTheHub(), presses]).toEqual([true, []]);
    liveBoth(drawnHand('open'), drawnHand('open'), hz);
    liveBoth(drawnHand('open'), fist(), hz);
    expect(presses).toEqual(['interact']);
  });

  it('a fist of the practice, told just before it is skipped, presses nothing in the world', () => {
    practiseAgain();
    live(drawnHand('open'), hz);
    show(drawnHand('open'), 1, every);
    show(fist(), SURE, every); // told before the game's next frame
    expect(gameHand.play()).toBeNull();
    show(drawnHand('open'), SURE, every);
    show(fist(), SURE, every);
    skipPractice();
    presses.length = 0;
    frames(3);
    expect(presses).toEqual([]);
    live(drawnHand('open'), hz);
    live(fist(), SURE + 1);
    expect(presses).toEqual(['interact']);
  });

  it.each([0, 1])('a fist that is sure only after the practice presses once (%i frames after it)', (n) => {
    practiseAgain();
    live(drawnHand('open'), hz);
    live(fist(), SURE - 1);
    skipPractice();
    presses.length = 0;
    frames(n);
    show(fist(), 1, every);
    frames(3);
    expect(presses).toEqual(['interact']);
  });

  it('the camera stood still for over a second: the next fist presses, once, and none is made up for', () => {
    live(drawnHand('open'), hz);
    t += 1500; // no reading
    frames(90);
    expect(gameHand.play()).toBeNull();
    presses.length = 0;
    show(drawnHand('open'), 1, every);
    show(fist(), SURE + 1, every); // told before the game's next frame
    frames(3);
    expect(presses).toEqual(['interact']);
    live(fist(), hz);
    expect(presses).toEqual(['interact']);
  });

  it('two fists told, then the chat opened and closed: what waits for the next frame is not done', () => {
    pressTwice();
    chat(() => {
      showSlots([fist(), fist()], [BOX, BOX], every);
    });
    frames(3);
    expect(presses).toEqual(['interact']);
    liveBoth(drawnHand('open'), drawnHand('open'), hz);
    liveBoth(drawnHand('open'), fist(), hz);
    expect(presses).toEqual(['interact', 'interact']);
  });

  it('a walk ends as the chat is opened and closed, until a new sign', () => {
    live(drawnHand('point'), hz);
    expect(game.input.stickY).toBe(-1);
    chat(() => {
      show(drawnHand('point'), 1, every);
    });
    frames(1);
    expect(game.input.stickY).toBe(0);
    live(drawnHand('point'), hz);
    expect(game.input.stickY).toBe(0);
    live(drawnHand('open'), hz);
    live(drawnHand('point'), hz);
    expect(game.input.stickY).toBe(-1);
  });

  // User decision 18/12/2026: only a palm below the picture, or another sign, stops a walk.
  it('a walk goes on through a door, and a fist made of that hand presses there', async () => {
    const step = await throughTheDoor();
    live(drawnHand('point'), hz);
    expect(game.input.stickY).toBe(-1);
    step();
    frames(1);
    expect(inTheHub()).toBe(true);
    frames(2); // no reading there yet: no stop in the doorway
    expect(game.input.stickY).toBe(-1);
    live(drawnHand('point'), 1);
    expect(game.input.stickY).toBe(-1);
    live(drawnHand('point'), hz);
    expect(game.input.stickY).toBe(-1);
    presses.length = 0;
    live(fist(), SURE + 1);
    expect([game.input.stickY, presses]).toEqual([0, ['interact']]);
  });

  // The next fist asks at the magnet again; looking at the ceiling it is E.
  it.each([
    ['“Never mind”', 0, true, 0],
    ['“Never mind” and a look away', 1.2, false, 1],
  ])('what waits as a fist asks is not done after %s, before the next frame', (_, up, asks, e) => {
    assemble(game, SPEED);
    game.events.subscribe('InteractionPerformed', ({ actionId }) => done.push(actionId));
    const open = drawnHand('open');
    for (const pointer of [true, false]) {
      aimAt(game, SPEED, `${SPEED}-magnet`);
      gameHand.start();
      liveBoth(open, open, hz);
      liveBoth(fist(), open, SURE);
      liveBoth(open, open, 1);
      liveBoth(open, fist(), SURE - 2);
      // The first hand's opening asks; the other one's fist, told in the same frame, waits.
      for (let k = 0; k < 2; k++) showSlots([open, fist()], [BOX, BOX], every);
      expect(gameHand.play()).toMatchObject({ usesByHand: [1, 1], opened: [1, 0] });
      frames(1);
      expect(hands.choice?.options[0]?.id).toBe('trigger');
      if (pointer) gameHand.play('panel'); // the pointer's own look, as the frame ends (handCursor.ts)
      hands.cancel();
      game.state.player.pitch += up; // the mouse, in the frame that asked
      game.interaction.update(0);
      presses.length = 0;
      frames(3);
      liveBoth(open, fist(), SURE);
      liveBoth(open, open, hz);
      expect([hands.choice, presses, done]).toEqual([null, [], []]);
      // A fist closed anew is one again.
      liveBoth(open, fist(), SURE);
      liveBoth(open, open, SURE);
      expect([hands.choice !== null, presses.length]).toEqual([asks, e]);
      hands.cancel();
      frames(3);
      presses.length = 0;
    }
  });

  it.each<[string, () => unknown]>([
    [
      'a panel opens and closes',
      () => {
        panel(true);
        meanwhile();
        panel(false);
      },
    ],
    [
      'the game is paused and goes on',
      () => {
        game.pause();
        meanwhile();
        game.resume();
      },
    ],
    [
      'another scene is entered',
      () => {
        const loading = game.scenes.load('physics-lab');
        meanwhile();
        return loading;
      },
    ],
    [
      'the camera goes off and on',
      () => {
        gameHand.stop();
        gameHand.start();
        showSlots([fist(), fist()], [BOX, BOX], every);
      },
    ],
    [
      'another person comes',
      () => {
        show(fist(), 1, every, NEW, true);
      },
    ],
  ])('what waits for the next frame is not done if %s before it', async (_, change) => {
    pressTwice();
    expect(presses).toEqual(['interact']);
    await change();
    frames(3);
    expect(presses).toEqual(['interact']);
    liveBoth(drawnHand('open'), drawnHand('open'), hz);
    liveBoth(drawnHand('open'), fist(), hz);
    expect(presses).toEqual(['interact', 'interact']);
  });

  it('what waits for the next frame is done in it, if nothing came between', () => {
    pressTwice();
    frames(1);
    expect(presses).toEqual(['interact', 'interact']);
    frames(5);
    expect(presses).toEqual(['interact', 'interact']);
  });

  it('a throw told together with a waiting fist’s opening after it throws, it does not drop', () => {
    const released: string[] = [];
    carryBall();
    game.events.subscribe('ObjectReleased', ({ reason }) => released.push(reason));
    const near = (part: number): HandFrame => ({
      ...fist(),
      image: fist().image.map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * 1.8 ** part,
        y: 0.5 + (p.y - 0.5) * 1.8 ** part,
      })),
    });
    liveBoth(fist(), fist(), hz);
    expect(game.interaction.heldId).toBe(BALL);
    for (let k = 1; gameHand.play()?.throws === 0; k++) {
      if (k > hz) throw new Error('no throw is told');
      frames(Math.round(60 / hz));
      showSlots([fist(), near(Math.min(1, k / hz / 0.3))], [BOX, BOX], every);
    }
    for (let k = 0; k < SURE; k++) showSlots([drawnHand('open'), near(1)], [BOX, BOX], every);
    expect(gameHand.play()?.opened).toEqual([2, 0]);
    frames(3);
    expect(released).toEqual(['throw']);
  });

  it.each([0, 1, 2])(
    'what was pressed in a choice is not done for another hand, %i readings later',
    (more) => {
      const option = askAtMagnet();
      hands.pick(option); // the pointer's click, after the game's last frame
      show(drawnHand('open'), 1, every, NEW);
      show(drawnHand('open'), more, every);
      frames(3);
      live(drawnHand('open'), 3);
      expect(done).toEqual([]);
      // The buttons stay for the hand that has the pointer now.
      hands.pick(option);
      frames(3);
      expect(done).toEqual(['trigger']);
    },
  );

  it('what waits for an action to end is dropped by a look away, also one that comes back', () => {
    const option = askAtMagnet();
    const busy = vi.spyOn(game.actions, 'busy', 'get').mockReturnValue(true);
    hands.pick(option);
    live(drawnHand('open'), 2);
    const { yaw } = game.state.player;
    game.state.player.yaw = yaw + 1; // the mouse
    live(drawnHand('open'), 2);
    game.state.player.yaw = yaw;
    live(drawnHand('open'), 2);
    busy.mockReturnValue(false);
    live(drawnHand('open'), 3);
    expect(done).toEqual([]);
    expect(hands.choice).toBeNull();
    busy.mockRestore();
  });

  it('what waits for an action to end is done then, looked at all the time', () => {
    const option = askAtMagnet();
    const busy = vi.spyOn(game.actions, 'busy', 'get').mockReturnValue(true);
    hands.pick(option);
    live(drawnHand('open'), 3);
    expect(done).toEqual([]);
    busy.mockReturnValue(false);
    live(drawnHand('open'), 1);
    expect(done).toEqual(['trigger']);
    busy.mockRestore();
  });

  it('what the real mouse pressed is done, whichever hand has the pointer by then', () => {
    askAtMagnet();
    vi.stubGlobal('document', fakeDocument());
    const app = document.createElement('div');
    new HandChoiceView(app, game, hands).update();
    vi.unstubAllGlobals();
    const button = (app as unknown as FakeEl).children[0]?.children[0];
    const busy = vi.spyOn(game.actions, 'busy', 'get').mockReturnValue(true);
    expect(gameHand.play('panel')?.cursor).not.toBeNull();
    // The pointer's own click is no trusted one (handCursor.ts): that hand's, and dropped with it.
    for (const isTrusted of [false, true]) {
      button?.fire('click', { isTrusted });
      show(drawnHand('open'), 1, every, NEW);
      live(drawnHand('open'), 3);
      busy.mockReturnValue(false);
      live(drawnHand('open'), 1);
      expect(done).toEqual(isTrusted ? ['trigger'] : []);
      busy.mockReturnValue(true);
    }
    busy.mockRestore();
  });

  it.each([
    ['its hand is lowered meanwhile', drawnHand('open'), null],
    ['the mouse pressed it and a hand comes', null, drawnHand('open')],
  ])('what waits is done too when %s', (_, before, after) => {
    const option = askAtMagnet();
    const busy = vi.spyOn(game.actions, 'busy', 'get').mockReturnValue(true);
    live(before, hz);
    expect(gameHand.play('panel')?.cursor === null).toBe(before === null);
    hands.pick(option);
    live(after, hz);
    expect(gameHand.play('panel')?.cursor === null).toBe(after === null);
    expect(done).toEqual([]);
    busy.mockReturnValue(false);
    live(after, 1);
    expect(done).toEqual(['trigger']);
    busy.mockRestore();
  });

  it.each(['is replaced', 'opens'])('the mouse button pressed as a dragging hand %s holds on', (how) => {
    aimAtGate();
    live(fist(), SURE);
    live(fist(0.1), SURE);
    expect(game.handles.dragging).toBe(true);
    if (how === 'is replaced') show(fist(0.1), 1, every, NEW);
    game.input.press('throw'); // as BrowserInput does, before the next frame of the game
    if (how === 'opens') live(moved(drawnHand('open'), 0.1), SURE + 1);
    frames(10);
    expect(gameHand.play()?.hold).toBeNull();
    expect(game.input.isHeld('throw')).toBe(true);
    expect(game.handles.dragging).toBe(true);
    const at = gate();
    game.state.player.yaw += 0.05;
    frames(3);
    expect(Math.abs(gate() - at)).toBeGreaterThan(0.01);
    game.input.release('throw');
    frames(2);
    expect(game.handles.dragging).toBe(false);
  });

  it.each(['is replaced', 'opens'])(
    'the part does not jump as the mouse takes it over from a hand that %s',
    (how) => {
      aimAtGate();
      live(fist(), SURE);
      live(fist(0.05), 1);
      game.input.press('throw');
      live(fist(0.2), 2); // pulled on, the view still on its way after the part
      const open = moved(drawnHand('open'), 0.2);
      if (how === 'is replaced') show(fist(0.2), 1, every, NEW);
      else {
        live(open, SURE - 1);
        show(open, 1, every);
      }
      expect(gameHand.play()?.hold).toBeNull();
      frames(1); // the rest of the hand's way
      const at = gate();
      frames(20);
      expect(game.handles.dragging).toBe(true);
      expect(Math.abs(gate() - at)).toBeLessThan(1e-3);
    },
  );

  it('a part the hand moved settles on its graduation, though the mouse held it last', () => {
    aimAtGate();
    const slide = game.stations.handSlides(GATE)?.find(({ id }) => id === 'slide');
    const notch = slide?.notch ?? Number.NaN;
    const off = () => Math.abs(gate() - Math.round(gate() / notch) * notch);
    /** At 15 frames a second a part has come to where the hand is within one. */
    let due = 0;
    const slow = (hand: HandFrame, readings: number) => {
      for (let k = 0; k < readings; k++) {
        show(hand, 1, every);
        for (due += 15 / hz; due >= 1; due--) game.update(1 / 15);
      }
    };
    slow(fist(), SURE);
    let dx = 0.1;
    slow(fist(dx), 5 * hz);
    while (off() < notch / 20 || off() > notch / 4) slow(fist((dx += 0.0005)), 5 * hz);
    expect(game.handles.dragging).toBe(true);
    game.input.press('throw');
    slow(fist(dx), hz);
    const at = gate();
    slow(moved(drawnHand('open'), dx), SURE); // no longer: an open hand draws the view, and the part with it
    game.update(1 / 15);
    expect(gameHand.play()?.hold).toBeNull();
    expect(game.handles.dragging).toBe(true);
    expect(gate()).toBeCloseTo(at, 9);
    game.input.release('throw');
    game.update(1 / 15);
    expect(game.handles.dragging).toBe(false);
    expect(off()).toBeLessThan(1e-9);
  });

  it('the mouse button let go of does not take the part from a hand that drags it', () => {
    aimAtGate();
    live(fist(), SURE);
    live(fist(0.1), SURE);
    game.input.press('throw');
    frames(2);
    game.input.release('throw');
    live(fist(0.1), 1);
    const at = gate();
    live(fist(0.2), SURE);
    expect(game.handles.dragging).toBe(true);
    expect(Math.abs(gate() - at)).toBeGreaterThan(0.05);
  });
});
