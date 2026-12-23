/**
 * The clock of a module (#495): how the shell's one time bar reads and moves a lesson that has no
 * physics engine. The picture stays a function of the lesson's own store, so moving the clock is
 * writing one number there through the lesson's own setter: scrubbing computes the exact moment,
 * and no number of the lesson comes from here.
 */
import { createStore } from 'zustand/vanilla';
import type { LocalizedText } from '@/core/data/dataset';
import { prefersReducedMotion } from '@/ui/three/availability';

export interface ClockFrame {
  /**
   * 'time': a law in time. 'sweep': a parameter turned by itself, every picture computed.
   * 'steps': an order without a time law (an illustration). Only 'time' ever shows a time.
   */
  kind: 'time' | 'sweep' | 'steps';
  playing: boolean;
  /** The position, in the lesson's own unit, and its range. */
  at: number;
  from: number;
  to: number;
  /** The position in words: "t = 110 s", "α = 45°", "Pha cân bằng". */
  text: LocalizedText;
}

export interface ModuleClock {
  /** Null: nothing moves in the part of the lesson on screen (the bar stays, switched off). */
  get(): ClockFrame | null;
  subscribe: (listener: () => void) => () => void;
  play(on: boolean): void;
  /** Moves there and pauses. */
  seek(at: number): void;
  /** To the next stop, paused. */
  step(): void;
  /** Back to the start, paused. */
  reset(): void;
  /** The lesson (or a part of it) has just been opened: it plays once, unless motion is reduced. */
  open(): void;
  /** `dt` seconds of playing; false once it stopped. */
  advance(dt: number): boolean;
  speed: { get: () => number; set: (speed: number) => void };
}

export const CLOCK_SPEEDS = [0.5, 1, 2] as const;

interface StoreLike<S> {
  getState(): S;
  subscribe(listener: () => void): () => void;
}

export interface Track {
  kind: ClockFrame['kind'];
  at: number;
  from: number;
  to: number;
  /** What the Step button moves by; playing goes in tenths of it (`fine`), so readouts stay short. */
  step: number;
  fine?: number;
  /** Seconds the whole range takes at ×1. */
  seconds: number;
  /** The end is the start again: it plays until paused. */
  loop?: boolean;
  text: LocalizedText;
}

let writing = false;
/**
 * Is a lesson being moved by its playing right now? Undo and the history keep the learner's own
 * changes only (a scrub or a step is one).
 */
export const clockWrites = (): boolean => writing;

/**
 * The clock of a lesson whose position is a number in its store. `track` describes the part on
 * screen (null: nothing moves there); `write` is the lesson's own checked setter.
 */
export function storeClock<S>(
  store: StoreLike<S>,
  track: (s: S) => Track | null,
  write: (at: number, s: S) => void,
): ModuleClock {
  const own = createStore(() => ({ playing: false, speed: 1 }));
  /** Where it is between two written positions, and the last one written. */
  let exact = 0;
  let last = 0;
  /**
   * Where the lesson stood when its opening run began: the run ends there, not at the end of the
   * range. Kept while the run is cut short by another opening, so that moment is never lost.
   */
  let until: number | null = null;

  const now = () => track(store.getState());
  const put = (at: number, byLearner = false) => {
    writing = !byLearner;
    try {
      write(at, store.getState());
    } finally {
      writing = false;
    }
    last = now()?.at ?? at;
  };
  const play = (on: boolean) => {
    if (own.getState().playing !== on) own.setState({ playing: on });
  };
  const start = (t: Track, from: number) => {
    if (from !== t.at) put(from);
    exact = from;
    last = now()?.at ?? from;
    play(true);
  };
  const round = (t: Track, at: number) => {
    if (at >= t.to) return t.to;
    const fine = t.fine ?? t.step / 10;
    const whole = t.from + Math.round((at - t.from) / fine) * fine;
    // 12 digits: 7.8, not 7.800000000000001, in the panel's number box and in a saved file.
    return Math.min(t.to, Math.max(t.from, Number(whole.toPrecision(12))));
  };
  const seek = (at: number) => {
    play(false);
    until = null;
    const t = now();
    if (t) put(round(t, at), true);
  };

  return {
    get: () => {
      const t = now();
      if (!t) return null;
      const { kind, at, from, to, text } = t;
      return { kind, playing: own.getState().playing, at, from, to, text };
    },
    subscribe: (listener) => {
      const offs = [store.subscribe(listener), own.subscribe(listener)];
      return () => {
        for (const off of offs) off();
      };
    },
    play: (on) => {
      until = null;
      const t = now();
      if (on && t) start(t, t.at >= t.to ? t.from : t.at);
      else play(false);
    },
    seek,
    step: () => {
      const t = now();
      // Past the end (a time the learner typed) there is no next stop, and no way back to the end.
      if (!t || (!t.loop && t.at > t.to)) {
        play(false);
        return;
      }
      const from = t.loop && t.at >= t.to ? t.from : t.at;
      seek(t.from + (Math.floor((from - t.from) / t.step + 1e-6) + 1) * t.step);
    },
    reset: () => {
      const t = now();
      play(false);
      until = null;
      if (t) put(t.from, true);
    },
    open: () => {
      const t = now();
      play(false);
      if (!t) return;
      const stood = until !== null && t.at === last ? until : t.at;
      until = null;
      // Past the range (a time the learner typed): that moment stays on screen.
      if (stood > t.to || prefersReducedMotion()) {
        if (stood !== t.at) put(stood);
        return;
      }
      if (t.kind !== 'steps' && !t.loop && stood > t.from) until = stood;
      start(t, t.loop ? t.at : t.from);
    },
    advance: (dt) => {
      if (!own.getState().playing) return false;
      const t = now();
      // Moved by somebody else (a typed value, undo), or its range has just become shorter than where
      // it is (a half-life being typed): what is on screen stays there.
      if (!t || (!t.loop && (t.at !== last || t.at > t.to))) {
        play(false);
        until = null;
        return false;
      }
      if (t.at !== last) exact = t.at;
      const span = t.to - t.from;
      exact += (dt * own.getState().speed * span) / t.seconds;
      if (t.loop) {
        if (exact >= t.to) exact = t.from + ((exact - t.from) % span);
      } else {
        const end = until ?? t.to;
        if (exact >= Math.min(end, t.to)) {
          put(end);
          play(false);
          until = null;
          return false;
        }
      }
      const at = round(t, exact);
      if (at !== last) put(at);
      return true;
    },
    speed: {
      get: () => own.getState().speed,
      set: (speed) => {
        own.setState({ speed });
      },
    },
  };
}
