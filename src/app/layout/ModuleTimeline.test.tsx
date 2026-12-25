import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeModule, openModule } from '@/modules/moduleStore';
import { useGlobalShortcuts } from '@/app/shortcuts/useGlobalShortcuts';
import { useNavigationStore } from '@/app/navigationStore';
import { decayClock } from '@/physics/nuclear/decay/clock';
import { setDecay, useDecayStore } from '@/physics/nuclear/decay/store';
import { ModuleTimeline } from './ModuleTimeline';

let queue = new Map<number, FrameRequestCallback>();
let ids = 0;
let now = 0;
/** Seconds of a 20 Hz screen (a step never passes 0.1 s). */
function seconds(s: number) {
  act(() => {
    for (let i = 0; i < s * 20; i++) {
      const due = [...queue.values()];
      queue = new Map();
      now += 50;
      for (const cb of due) cb(now);
    }
  });
}

function Shell() {
  useGlobalShortcuts();
  return <ModuleTimeline clock={decayClock} />;
}

describe('the time bar of a module (#495)', () => {
  beforeEach(() => {
    queue = new Map();
    now = performance.now();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++ids, cb);
      return ids;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      queue.delete(id);
    });
    useNavigationStore.getState().setScreen('lab');
    setDecay({ tab: 'law', source: 'custom', unit: 'second', T: 55, t: 110 });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    closeModule();
    useNavigationStore.getState().setScreen('home');
  });

  it('opening the lesson plays it once up to the moment it stands at, then asks for no frame', async () => {
    await act(async () => {
      await openModule('radioactivity');
    });
    // StrictMode mounts twice: the opening run must survive that.
    render(
      <StrictMode>
        <Shell />
      </StrictMode>,
    );
    expect(screen.getByRole('button', { name: 'Tạm dừng (Space)' })).toBeEnabled();
    seconds(2);
    expect(useDecayStore.getState().t).toBeGreaterThan(40);
    expect(useDecayStore.getState().t).toBeLessThan(70);
    seconds(4);
    expect(useDecayStore.getState().t).toBe(110);
    expect(screen.getByRole('button', { name: 'Chạy (Space)' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('t = 110 giây');
    expect(queue.size).toBe(0);
  });

  it('Space, "." and R act on the lesson; scrubbing pauses; a part that stands still says so', async () => {
    await act(async () => {
      await openModule('radioactivity');
    });
    render(<Shell />);
    seconds(6);
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    seconds(1);
    const playing = useDecayStore.getState().t;
    expect(playing).toBeGreaterThan(120);
    fireEvent.keyDown(window, { key: '.', code: 'Period' });
    seconds(1);
    expect(useDecayStore.getState().t % 5).toBe(0);
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    expect(useDecayStore.getState().t).toBe(0);
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    fireEvent.change(screen.getByRole('slider', { name: 'Tua mô phỏng' }), {
      target: { value: '200.2' },
    });
    seconds(1);
    expect(useDecayStore.getState().t).toBe(200);
    act(() => {
      setDecay({ tab: 'safety' });
    });
    expect(screen.getByRole('button', { name: 'Chạy (Space)' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Phần này đứng yên');
  });
});
