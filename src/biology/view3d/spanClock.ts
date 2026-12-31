/**
 * The time bar of a lesson whose model runs over a span (#495): the population lessons. The place on
 * the bar is the time `t` within the span shown; an endless lesson (#205 C5) counts the spans before
 * it in `page`, and each one is computed from the end of the one before.
 */
import { clockWrites, storeClock, type ModuleClock, type Track } from '@/modules/clock';
import { afterPicture, heardFrom } from '@/modules/clockParts';

export interface SpanPlace {
  t: number;
  page: number;
}

interface Store<S> {
  getState: () => S;
  subscribe: (listener: () => void) => () => void;
}

export interface SpanClock extends ModuleClock {
  /** Stands at time `T` of the whole run, exactly. */
  goTo(T: number): void;
}

export function spanClock<S>(lesson: {
  inputs: Store<S>;
  place: Store<SpanPlace> & { setState(patch: Partial<SpanPlace>): void };
  /** The inputs the run depends on: others are another run, from its first span. */
  run: (s: S) => readonly unknown[];
  span: (s: S) => number;
  /** Seconds the span plays in at ×1. */
  seconds: (s: S) => number;
  endless: boolean;
  /** Other inputs keep the time itself, not its share of the span. */
  keepsTime?: boolean;
  /** The words of time `T` of the whole run, its kind, and what the Step button moves by. */
  track: (T: number, s: S) => Pick<Track, 'kind' | 'step' | 'fine' | 'text'>;
}): SpanClock {
  const { inputs, place, endless } = lesson;
  const span = () => Math.max(1e-9, lesson.span(inputs.getState()));
  let run = lesson.run(inputs.getState());
  let length = span();
  const within = (T: number): SpanPlace => {
    const page = endless ? Math.max(0, Math.floor(T / span())) : 0;
    return { t: Math.min(span(), Math.max(0, T - page * span())), page };
  };
  inputs.subscribe(() => {
    const next = lesson.run(inputs.getState());
    if (next.every((v, i) => Object.is(v, run[i]))) return;
    run = next;
    const { t, page } = place.getState();
    if (lesson.keepsTime) {
      const T = page * length + t;
      if (span() === length) return;
      length = span();
      const to = within(T);
      // A lesson that stands on computed samples stands on one of the new run's.
      const { fine } = lesson.track(T, inputs.getState());
      place.setState(fine ? { ...to, t: Math.round(to.t / fine) * fine } : to);
      return;
    }
    // A longer or shorter span keeps the moment's share of it.
    const moved = span() === length ? t : Math.min(span(), (t / length) * span());
    length = span();
    if (page || moved !== t) place.setState({ t: moved, page: 0 });
  });

  const clock = storeClock<SpanPlace>(
    {
      getState: place.getState,
      subscribe: heardFrom(place, inputs),
    },
    ({ t, page }) => {
      const s = inputs.getState();
      const track = lesson.track(page * span() + t, s);
      return {
        ...track,
        at: t,
        from: 0,
        to: span(),
        // Smooth on the screen, and whole steps stay whole.
        fine: track.fine ?? track.step / Math.ceil((2000 * track.step) / span()),
        seconds: lesson.seconds(s),
        loop: endless,
      };
    },
    (t) => ({ t }),
    ({ t = 0 }) => {
      const { t: before, page } = place.getState();
      // Playing past the end: the next span starts where this one ended.
      place.setState(endless && clockWrites() && t < before ? { t, page: page + 1 } : { t });
    },
  );
  return {
    ...afterPicture(clock),
    step: () => {
      const { t, page } = place.getState();
      if (endless && t >= span()) place.setState({ t: 0, page: page + 1 });
      clock.step();
    },
    reset: () => {
      if (place.getState().page) place.setState({ page: 0 });
      clock.reset();
    },
    goTo: (T) => {
      clock.play(false);
      place.setState(within(T));
    },
  };
}
