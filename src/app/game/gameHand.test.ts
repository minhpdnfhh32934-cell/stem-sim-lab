import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VirtualPointers } from '@/app/sim/virtualPointer';
import { VIRTUAL_POINTERS } from '@/app/sim/virtualPointer';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { BOX, makeFistHand, makeOpenHand, makePointingHand } from '@/input/hand/testing';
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

let t = 0;
/** The first hand for `frames` readings, as `handControl` would tell them. */
function show(hand: HandFrame | null, frames = 8): void {
  const pointer = control.start.mock.lastCall?.[1][0].getState();
  for (let i = 0; i < frames; i++) {
    t += 40;
    if (hand) pointer?.set({ source: 'hand', x: 0.5, y: 0.5, pressed: false });
    else pointer?.clear();
    const frame = { sentAt: t, boxes: [BOX], tracked: [hand && { hand, sure: true }, null] };
    for (const tap of taps) tap(frame as unknown as TapFrame);
  }
}

afterEach(() => {
  gameHand.stop();
  control.start.mockClear();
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

  it('no reading for a second stops the player', () => {
    gameHand.start();
    show(makePointingHand());
    const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1001);
    expect(gameHand.play()).toBeNull();
    clock.mockRestore();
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

  it('playing by hand counts as use for the break reminder', () => {
    const seen = vi.fn();
    window.addEventListener(FRAME_ACTIVITY, seen);
    gameHand.start();
    show(makePointingHand());
    window.removeEventListener(FRAME_ACTIVITY, seen);
    expect(seen).toHaveBeenCalled();
  });
});
