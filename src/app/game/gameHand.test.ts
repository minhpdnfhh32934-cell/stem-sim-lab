import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VirtualPointers } from '@/app/sim/virtualPointer';
import { VIRTUAL_POINTERS } from '@/app/sim/virtualPointer';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { signOf } from '@/input/hand/signs';
import {
  BOX,
  makeFistHand,
  makeOpenHand,
  makePointingHand,
  makeSyntheticHand,
} from '@/input/hand/testing';
import type { HandFrame, TapFrame } from '@/input/hand/types';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';

const taps = new Set<(frame: TapFrame) => void>();
const control = {
  start: vi.fn((_hands: number, _pointers: VirtualPointers) => {
    useHandStore.setState({ status: 'on' });
    return Promise.resolve();
  }),
  stop: vi.fn(() => {
    resetHandRuntime();
  }),
  tap: (fn: (frame: TapFrame) => void) => {
    taps.add(fn);
    return () => taps.delete(fn);
  },
};
vi.mock('@/input/hand/handControl', () => ({ handControl: () => control }));

const { gameHand, useGameHandStore } = await import('./gameHand');
const { useGameStore } = await import('./gameStore');

beforeEach(() => {
  useGameStore.setState({ open: true });
});

let t = 0;
/** From a picture to its reading (ms). */
const LAG = 60;
vi.spyOn(performance, 'now').mockImplementation(() => t);
/** The first hand for `frames` readings, as `handControl` would tell them. */
function show(hand: HandFrame | null, frames = 8): void {
  const pointer = control.start.mock.lastCall?.[1][0].getState();
  for (let i = 0; i < frames; i++) {
    t += 40;
    if (hand) pointer?.set({ source: 'hand', x: 0.5, y: 0.5, pressed: false });
    else pointer?.clear();
    const frame = { sentAt: t - LAG, aspect: 1, boxes: [BOX], tracked: [hand && { hand, sure: true }, null] };
    for (const tap of taps) tap(frame as unknown as TapFrame);
  }
}

afterEach(() => {
  gameHand.stop();
  control.start.mockClear();
  control.stop.mockClear();
});

describe('hand control of SimLab 3D', () => {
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
    show(makeOpenHand());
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

  it('a hand below the edge of the picture rests; beside or above it, it goes on', () => {
    const moved = (dx: number, dy: number): HandFrame => {
      const hand = makePointingHand();
      return { ...hand, image: hand.image.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
    };
    for (const [dx, dy, walk] of [
      [0.45, 0, 1],
      [0, -0.45, 1],
      [0, 0.45, 0],
    ] as const) {
      gameHand.start();
      show(makePointingHand());
      show(moved(dx, dy), 12);
      expect(gameHand.play()?.walk).toBe(walk);
      gameHand.stop();
    }
  });

  it('a hand no sign is certain of does not walk on for long', () => {
    const odd = [true, false].flatMap((index) =>
      [true, false].flatMap((middle) =>
        [true, false].map((ring) =>
          makeSyntheticHand({ fingers: { index, middle, ring, pinky: false } }),
        ),
      ),
    );
    const unsure = odd.find((hand) => signOf(hand.image, 1) === null);
    if (!unsure) throw new Error('every drawn hand is a sign');
    gameHand.start();
    show(makePointingHand());
    show(unsure, 10);
    expect(gameHand.play()?.walk).toBe(1);
    show(unsure, 20);
    expect(gameHand.play()?.walk).toBe(0);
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

  it('a view the game did not show moving down is not given back when the arm has gone', () => {
    const open = (y: number) => makeOpenHand({ center: { x: 0.5, y } });
    for (const shows of ['world', 'panel', 'menu'] as const) {
      gameHand.start();
      show(open(0.35), 20);
      for (let y = 0.35; y < 0.5; y += 0.03) show(open(y), 1);
      const drawn = gameHand.play(shows)?.lookY ?? 0;
      expect(drawn).toBeGreaterThan(0.1);
      show(null, 1);
      expect(gameHand.play()?.lookY).toBeCloseTo(shows === 'world' ? 0 : drawn, 1);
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

  it('over a panel the game gets one hand as its pointer: the nearer one, kept while it is seen', () => {
    gameHand.start();
    const pointers = control.start.mock.lastCall?.[1];
    if (!pointers) throw new Error('no pointers');
    /** One reading of both hands; each pointer where `handControl` would put it. */
    const tell = (hands: readonly (HandFrame | null)[], pressed = false) => {
      t += 40;
      hands.forEach((hand, i) => {
        const pointer = pointers[i]?.getState();
        if (hand) pointer?.set({ source: 'hand', x: 0.2 + 0.6 * i, y: 0.4, pressed });
        else pointer?.clear();
      });
      const tracked = hands.map((hand) => hand && { hand, sure: true });
      const frame = { sentAt: t - LAG, aspect: 1, boxes: [BOX], tracked };
      for (const tap of taps) tap(frame as unknown as TapFrame);
    };
    // Smaller in the picture: farther from the camera, someone behind the player.
    const far = (hand: HandFrame): HandFrame => ({
      ...hand,
      image: hand.image.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6 })),
    });
    tell([far(makeOpenHand()), makeOpenHand()]);
    expect(gameHand.play('world')?.cursor).toBeNull();
    expect(gameHand.play('menu')?.cursor).toBeNull();
    expect(gameHand.play('panel')?.cursor).toEqual({ x: 0.8, y: 0.4, pressed: false });
    // The other hand comes nearer: the pointer keeps to its own while it is seen.
    tell([makeFistHand(), far(makeFistHand())], true);
    expect(gameHand.play('panel')?.cursor).toEqual({ x: 0.8, y: 0.4, pressed: true });
    // Gone: the hand still seen takes over.
    tell([makeOpenHand(), null]);
    expect(gameHand.play('panel')?.cursor).toEqual({ x: 0.2, y: 0.4, pressed: false });
    tell([null, null]);
    expect(gameHand.play('panel')?.cursor).toBeNull();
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
