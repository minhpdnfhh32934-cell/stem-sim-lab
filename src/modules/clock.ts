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
  /** The smallest distance between two positions. */
  fine: number;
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
  /**
   * The lesson's saved inputs as undo, the history and files must keep them: while an opening run
   * plays, with the moment the run ends at in place of the passing one.
   */
  settled(inputs: Record<string, unknown>): Record<string, unknown>;
  /** Ends an opening run at once, at the lesson's own moment. */
  rest(): void;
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

let startingUp = false;
/** Is a lesson setting what it opens with? No undo step, but the history keeps it. */
export const opensWith = (): boolean => startingUp;
export function openWith(write: () => void): void {
  startingUp = true;
  try {
    write();
  } finally {
    startingUp = false;
  }
}

/**
 * The clock of a lesson whose position is a number in its store. `track` describes the part on
 * screen (null: nothing moves there); `place` gives the fields that put it at a position, `write`
 * is the lesson's own checked setter for them.
 */
export function storeClock<S extends object>(
  store: StoreLike<S>,
  track: (s: S) => Track | null,
  place: (at: number, s: S) => Partial<S>,
  write: (patch: Partial<S>) => void,
): ModuleClock {
  const own = createStore(() => ({ playing: false, speed: 1 }));
  /** Where it is between two written positions, and the last one written. */
  let exact = 0;
  let last = 0;
  /** The fields it wrote last, as the store kept them. */
  let placed: Partial<S> = {};
  /**
   * An opening run (null: none). It ends `until` where the lesson stood when it began (null: it
   * stood at its start, so at the end of the range); `home` puts the lesson there.
   */
  let opening: { until: number | null; home: Partial<S> } | null = null;

  const now = () => track(store.getState());
  const set = (patch: Partial<S>, byLearner = false) => {
    writing = !byLearner;
    try {
      write(patch);
    } finally {
      writing = false;
    }
    const s = store.getState();
    placed = Object.fromEntries(Object.keys(patch).map((k) => [k, s[k as keyof S]])) as Partial<S>;
  };
  const put = (at: number, byLearner = false) => {
    set(place(at, store.getState()), byLearner);
    last = now()?.at ?? at;
  };
  const untouched = () => {
    const s = store.getState();
    return Object.entries(placed).every(([k, v]) => s[k as keyof S] === v);
  };
  const play = (on: boolean) => {
    if (own.getState().playing !== on) own.setState({ playing: on });
  };
  /** The part it moved goes to its own moment, also when another part is on screen by now. */
  const rest = () => {
    play(false);
    if (opening && untouched()) set(opening.home);
    opening = null;
  };
  const start = (from: number) => {
    put(from);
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
    opening = null;
    const t = now();
    if (t) put(round(t, at), true);
  };

  return {
    get: () => {
      const t = now();
      if (!t) return null;
      const { kind, at, from, to, fine = t.step / 10, text } = t;
      return { kind, playing: own.getState().playing, at, from, to, fine, text };
    },
    subscribe: (listener) => {
      const offs = [store.subscribe(listener), own.subscribe(listener)];
      return () => {
        for (const off of offs) off();
      };
    },
    play: (on) => {
      opening = null;
      const t = now();
      if (on && t) start(t.at >= t.to ? t.from : t.at);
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
      opening = null;
      if (t) put(t.from, true);
    },
    open: () => {
      rest();
      const t = now();
      // Past the range (a time the learner typed): that moment stays on screen.
      if (!t || t.at > t.to || prefersReducedMotion()) return;
      // A sweep moves a parameter: its first value, chosen by the learner, stays too.
      if (t.kind === 'sweep' && t.at <= t.from) return;
      // Known before the first move: undo reads the inputs while the store tells of it.
      if (!t.loop) {
        const until = t.at > t.from ? t.at : null;
        opening = { until, home: place(until ?? t.to, store.getState()) };
      }
      start(t.loop ? t.at : t.from);
    },
    rest,
    settled: (inputs) => {
      // During its own write `placed` is still the moment before: that is no change of the learner's.
      if (!opening || !(writing || untouched())) return inputs;
      const home: Record<string, unknown> = { ...opening.home };
      return Object.fromEntries(
        Object.entries(inputs).map(([k, v]) => [k, k in home ? home[k] : v]),
      );
    },
    advance: (dt) => {
      if (!own.getState().playing) return false;
      const t = now();
      // Moved by somebody else (a typed value, undo): that stays. Its range has just become shorter
      // than where it is (a half-life being typed): an opening run ends at the lesson's own moment.
      if (!t || (!t.loop && (t.at !== last || t.at > t.to))) {
        // On its way to an end that is gone: it stays where it is.
        if (t && opening?.until === null) opening = null;
        rest();
        return false;
      }
      if (t.at !== last) exact = t.at;
      const span = t.to - t.from;
      exact += (dt * own.getState().speed * span) / t.seconds;
      if (t.loop) {
        if (exact >= t.to) exact = t.from + ((exact - t.from) % span);
      } else {
        const end = opening?.until ?? t.to;
        if (opening) opening.home = place(end, store.getState());
        if (exact >= Math.min(end, t.to)) {
          put(end);
          play(false);
          opening = null;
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
