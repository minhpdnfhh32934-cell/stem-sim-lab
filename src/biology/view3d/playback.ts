/**
 * Playback of a lesson's time in its 3D view: the model's whole time span plays in a few
 * seconds (the times shown are the model's own), can be paused and scrubbed. While it plays,
 * frame times feed the overload ladder. The picture reads the time every frame (`now`); React gets
 * it ten times a second (a lesson that `counts` its time: with every new count), and at once
 * whenever it stands or a new span begins (#481).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { ModuleClock } from '@/modules/clock';
import { noPictureYet } from '@/modules/clockParts';
import { useClockPlaying } from '@/modules/useClockSpeed';
import { prefersReducedMotion } from '@/ui/three/availability';
import { useFrameLoop } from '@/ui/three/loop';
import type { SpanPlace } from './spanClock';

export interface Playback {
  /**
   * Model time (same unit as the lesson), within the current span: exact when it stands, at most
   * `SHOW_EVERY` old while it plays, or as old as the count it stands for (`counts`).
   */
  t: number;
  /**
   * The exact time in this span, for a frame loop. Once the next span has begun and React has not
   * shown it yet: this one's end.
   */
  now: () => number;
  /**
   * Endless playback (#205 C5): how many whole spans have played before the current one (always 0
   * otherwise). The lesson computes span `page` from the end of the one before.
   */
  page: number;
  playing: boolean;
  setT: (t: number) => void;
  toggle: () => void;
  replay: () => void;
  /** Back to t = 0 of the run (page 0), paused ("Đặt lại"). */
  reset: () => void;
  /** Shows the run's time T, paused: endless, in its span ⌊T / span⌋ (#205 C5). */
  seek: (T: number) => void;
}

/** Real seconds between the times React shows while the lesson plays. */
const SHOW_EVERY = 0.1;

/**
 * `duration` of model time played in `seconds` of real time. Starts at `start` (default the end:
 * the 3D view first shows the outcome, like the 2D chart) unless `autoplay`. `endless`: at the end
 * of the span the next one plays (`page` + 1) instead of stopping; a new `runKey` (another run of
 * the model) goes back to page 0. The time stands still until the scene's first picture is drawn.
 * `counts`: the whole number the lesson makes of the time (its generation), when it shows nothing
 * else of it: React gets the time the moment that number changes, and not in between.
 */
export function usePlayback(
  duration: number,
  opts: {
    seconds?: number;
    start?: number;
    autoplay?: boolean;
    endless?: boolean;
    runKey?: string;
    counts?: (t: number) => number;
  } = {},
): Playback {
  const span = Math.max(1e-9, duration);
  const seconds = opts.seconds ?? 8;
  const [t, setTState] = useState(() => Math.min(span, Math.max(0, opts.start ?? span)));
  const [playing, setPlaying] = useState(() => !!opts.autoplay && !prefersReducedMotion());
  const [page, setPage] = useState(0);
  const endless = !!opts.endless;
  const runKey = opts.runKey ?? '';
  const [shownRun, setShownRun] = useState(runKey);
  if (shownRun !== runKey) {
    // Another run: its first span (adjusting state while rendering, as React documents).
    setShownRun(runKey);
    setPage(0);
  }
  const tRef = useRef(t);
  // The span `tRef` lies in: `page` as soon as React has shown it.
  const pageRef = useRef(page);
  useLayoutEffect(() => {
    pageRef.current = page;
  }, [page, runKey]);
  /** Real time played since `t` was last due. */
  const unshown = useRef(0);
  // A new time span (another model) keeps the moment's share of it.
  const spanRef = useRef(span);
  useEffect(() => {
    if (spanRef.current !== span) {
      const share = tRef.current / spanRef.current;
      spanRef.current = span;
      tRef.current = Math.min(span, share * span);
      setTState(tRef.current);
    }
  }, [span]);

  useFrameLoop(playing, (dt) => {
    if (noPictureYet()) return true;
    const next = tRef.current + (dt * spanRef.current) / seconds;
    unshown.current += dt;
    // (A frame a hair early is on time.)
    const due = opts.counts
      ? opts.counts(next) !== opts.counts(tRef.current)
      : unshown.current > SHOW_EVERY - 1e-6;
    if (due) unshown.current -= SHOW_EVERY;
    if (next >= spanRef.current && endless) {
      // The next span starts where this one ended (its first sample is this one's last).
      tRef.current = Math.min(spanRef.current, next - spanRef.current);
      pageRef.current += 1;
      setTState(tRef.current);
      setPage((k) => k + 1);
      return true;
    }
    if (next >= spanRef.current) {
      tRef.current = spanRef.current;
      setTState(spanRef.current);
      setPlaying(false);
      return false;
    }
    tRef.current = next;
    if (due) setTState(next);
    return true;
  });

  return {
    t,
    now: () => (pageRef.current === page ? tRef.current : spanRef.current),
    page,
    playing,
    setT: (v) => {
      tRef.current = Math.min(spanRef.current, Math.max(0, v));
      setTState(tRef.current);
      setPlaying(false);
    },
    toggle: () => {
      if (!playing && tRef.current >= spanRef.current) {
        // At the end: endless goes on to the next span, otherwise the span plays again.
        if (endless) {
          pageRef.current += 1;
          setPage((k) => k + 1);
        }
        tRef.current = 0;
      }
      // Paused: the page shows the very moment the picture stands at.
      setTState(tRef.current);
      setPlaying(!playing);
    },
    replay: () => {
      tRef.current = 0;
      pageRef.current = 0;
      setTState(0);
      setPage(0);
      setPlaying(!prefersReducedMotion());
    },
    reset: () => {
      tRef.current = 0;
      pageRef.current = 0;
      setTState(0);
      setPage(0);
      setPlaying(false);
    },
    seek: (T) => {
      const span = spanRef.current;
      const k = endless && Number.isFinite(T) ? Math.max(0, Math.floor(T / span)) : 0;
      tRef.current = Math.min(span, Math.max(0, T - k * span));
      pageRef.current = k;
      setTState(tRef.current);
      setPage(k);
      setPlaying(false);
    },
  };
}

/**
 * The same reading of a lesson that the shared time bar moves (#495, `spanClock`): `span` of model
 * time in `seconds`, the place in the lesson's own store.
 */
export function useClockPlayback(
  clock: ModuleClock,
  place: UseBoundStore<StoreApi<SpanPlace>>,
  opts: { span: number; seconds: number; counts?: (t: number) => number },
): Pick<Playback, 't' | 'now' | 'page' | 'playing'> {
  const { span, seconds, counts } = opts;
  const playing = useClockPlaying(clock);
  const every = (span * SHOW_EVERY) / seconds;
  const page = place((s) => s.page);
  const t = place((s) =>
    !playing ? s.t : counts ? counts(s.t) : Math.floor(s.t / every + 1e-6) * every,
  );
  return {
    t,
    now: () => {
      const s = place.getState();
      return s.page === page ? s.t : span;
    },
    page,
    playing,
  };
}
