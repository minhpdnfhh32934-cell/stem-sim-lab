/**
 * Animation loops of the 3D views. One requestAnimationFrame loop runs only while something
 * moves (playback, illustrative motion); frame times feed the overload ladder (`FrameMonitor` →
 * `report3dOverload`: the app lowers the picture's quality by itself before it ever lowers accuracy).
 * A frame never advances more than 0.1 s (no jump after a pause), and frames of a hidden tab are
 * not measured. While a loop runs it publishes its frame rate like the 2D stage does (`setFps`:
 * the Advanced status bar and Tệp → "Thông tin máy"); null again once it stops.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { StoreApi, UseBoundStore } from 'zustand';
import { FrameMonitor } from '@/perf/frameMonitor';
import { cancelFrame, frameClock, requestFrame } from '@/perf/frames';
import { report3dOverload, usePerfStore } from '@/perf/perfStore';

export { prefersReducedMotion } from './availability';

/** Longest step one frame may take (s). */
export const MAX_FRAME_STEP = 0.1;

/** How often a running loop publishes its frame rate (ms; the 2D stage's rhythm). */
const FPS_PUSH_MS = 400;

/**
 * Measures the frames of a running 3D view (30 fps budget, not on a hidden page): sustained
 * overload goes to the ladder, the smoothed rate to the perf store every `FPS_PUSH_MS`.
 */
export function frameMeter() {
  const monitor = new FrameMonitor(1 / 30);
  let lastFpsPush = frameClock();
  let { coarse } = usePerfStore.getState();
  return {
    frame(now: number, elapsed: number): void {
      if (document.visibilityState !== 'visible') return;
      monitor.record(elapsed);
      // Fewer pixels since the last frame, perhaps for another loop of the same view: they get
      // their own chance before the next step down.
      const latest = usePerfStore.getState().coarse;
      if (latest !== coarse) {
        coarse = latest;
        monitor.resetOverload();
      }
      if (monitor.overloaded) {
        report3dOverload();
        ({ coarse } = usePerfStore.getState());
        monitor.resetOverload();
      }
      if (now - lastFpsPush > FPS_PUSH_MS) {
        lastFpsPush = now;
        usePerfStore.getState().setFps(monitor.fps);
      }
    },
    /** The view stands still: it has no frame rate. */
    stop(): void {
      usePerfStore.getState().setFps(null);
    },
  };
}

/**
 * Calls `onFrame(dt)` at most 60 times a second while `running` (dt in seconds, at most 0.1).
 * `onFrame` returning false stops the loop until `running` changes. Raw frame times go to a
 * `frameMeter`; the store's fps goes back to null when the loop stops or unmounts.
 */
export function useFrameLoop(running: boolean, onFrame: (dt: number) => unknown): void {
  const ref = useRef(onFrame);
  useLayoutEffect(() => {
    ref.current = onFrame;
  });
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let prev = frameClock();
    const meter = frameMeter();
    const step = (now: number) => {
      const elapsed = Math.max(0, (now - prev) / 1000);
      prev = now;
      meter.frame(now, elapsed);
      if (ref.current(Math.min(MAX_FRAME_STEP, elapsed)) === false) {
        meter.stop();
        return;
      }
      raf = requestFrame(step);
    };
    raf = requestFrame(step);
    return () => {
      cancelFrame(raf);
      meter.stop();
    };
  }, [running]);
}

/** The playback part of a lesson's transient 3D store. */
export interface PlaybackState {
  t: number;
  playing: boolean;
}

/** A store's time as its bars and texts show it: ten steps a second while it plays, exact when it stands. */
export const shownTime = ({ t, playing }: PlaybackState): number =>
  playing ? Math.floor(t * 10) / 10 : t;

/**
 * Plays a store's time `t` from where it is to `total` at `speed` × real time while its
 * `playing` is true; stops (playing = false) at the end.
 */
export function usePlayback<S extends PlaybackState>(
  store: UseBoundStore<StoreApi<S>>,
  total: number,
  speed: number,
): void {
  const playing = store((s) => s.playing);
  useFrameLoop(playing, (dt) => {
    const next = store.getState().t + dt * speed;
    if (next >= total) {
      store.setState({ t: total, playing: false } as Partial<S>);
      return false;
    }
    store.setState({ t: next } as Partial<S>);
    return true;
  });
}
