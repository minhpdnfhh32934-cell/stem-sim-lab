/** Habits several lessons' clocks share (#495). */
import type { ModuleClock } from './clock';

interface Heard {
  subscribe(listener: () => void): () => void;
}

/** A lesson whose place is kept apart from the inputs it runs through: its clock hears of both. */
export const heardFrom =
  (...stores: Heard[]) =>
  (listener: () => void) => {
    const offs = stores.map((s) => s.subscribe(listener));
    return () => {
      for (const off of offs) off();
    };
  };

/** The Step button of a lesson whose steps are not equally long: on to the next of `stops`. */
export const withStops = (clock: ModuleClock, stops: () => readonly number[]): ModuleClock => ({
  ...clock,
  step: () => {
    const at = clock.get()?.at ?? 0;
    const next = stops().find((x) => x > at + 1e-6);
    if (next === undefined) clock.play(false);
    else clock.seek(next);
  },
});

/** The 3D view is still loading: `ThreeHost` marks its element until a picture is drawn. */
export const noPictureYet = () =>
  document.querySelector('.stage__skeleton, [data-waiting]') !== null;

/** The lesson stands still until its first picture is there: nothing of the run goes by unseen. */
export const afterPicture = (clock: ModuleClock): ModuleClock => ({
  ...clock,
  advance: (dt) => (noPictureYet() ? (clock.get()?.playing ?? false) : clock.advance(dt)),
});
