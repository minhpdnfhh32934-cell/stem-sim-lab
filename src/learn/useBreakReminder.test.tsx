import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToastStore } from '@/ui/toast';
import { IDLE_RESET_MS } from './breakReminder';
import { forwardFrameActivity, useBreakReminder } from './useBreakReminder';

const MIN = 60_000;
let frame: HTMLIFrameElement;

beforeEach(() => {
  vi.useFakeTimers();
  useToastStore.setState({ toasts: [] });
  // SimLab 3D's frame (GameDialog): its input never reaches the app's window on its own.
  frame = document.createElement('iframe');
  document.body.append(frame);
});

afterEach(() => {
  frame.remove();
  useToastStore.setState({ toasts: [] });
  vi.useRealTimers();
});

/** `minutes` of play inside the frame: one key press a minute. */
function play(minutes: number) {
  for (let i = 0; i < minutes; i++) {
    act(() => {
      vi.advanceTimersByTime(MIN);
      frame.contentWindow?.dispatchEvent(new Event('keydown'));
    });
  }
}

const reminders = () => useToastStore.getState().toasts.length;

describe('break reminder while SimLab 3D is open (A4.1)', () => {
  it("the game's input keeps the count going: one reminder after ~45 minutes of play", () => {
    renderHook(() => {
      useBreakReminder();
    });
    play(50);
    expect(reminders()).toBe(0); // the frame's keys alone never reach the app
    forwardFrameActivity(frame.contentWindow as Window);
    play(44);
    expect(reminders()).toBe(0);
    play(2);
    expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual([
      expect.stringMatching(/45 phút/),
    ]);
  });

  it('5 minutes without input in the game still starts a new session', () => {
    renderHook(() => {
      useBreakReminder();
    });
    forwardFrameActivity(frame.contentWindow as Window);
    play(40);
    act(() => {
      vi.advanceTimersByTime(IDLE_RESET_MS);
    });
    play(44);
    expect(reminders()).toBe(0);
    play(2);
    expect(reminders()).toBe(1);
  });
});
