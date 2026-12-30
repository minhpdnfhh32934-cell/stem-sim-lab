/**
 * A short story told by a lesson that has states but no law in time (a repressor letting go of its
 * operator, a piece of a chromosome turning round), in 2D and in 3D. The order of the steps is the
 * lesson's; their lengths are illustration, so no time is ever shown. The lesson's store keeps the
 * place in it (`course`: 0 … the number of steps, a whole number where a step ends; null: the
 * outcome) and the shared time bar moves it (`storyClock`).
 */
import type { LocalizedText } from '@/core/data/dataset';

export interface StoryStep {
  /** Real seconds the step plays in (illustration). */
  seconds: number;
  text: LocalizedText;
  /** Its name on the time bar (else "Bước 1/4"). */
  name?: LocalizedText;
}

export const storySeconds = (steps: readonly StoryStep[]): number =>
  steps.reduce((sum, s) => sum + s.seconds, 0);

/** How far step `i` has gone at a place in the story (0…1). */
export const gone = (course: number | null, i: number): number =>
  course === null ? 1 : Math.min(1, Math.max(0, course - i));

/** The step on screen at a place: a whole number still is the step that ends there. */
export const stepAt = (steps: readonly StoryStep[], course: number | null): number =>
  Math.min(steps.length, Math.max(1, Math.ceil((course ?? steps.length) - 1e-9))) - 1;

/** The story's own seconds at a place, for a picture that is laid out along them. */
export const storyTime = (steps: readonly StoryStep[], course: number | null): number =>
  steps.reduce((sum, s, i) => sum + s.seconds * gone(course, i), 0);

/** The style of a part of the page that comes in with the story: its room is kept from the start. */
export const shown = (u: number) => ({
  opacity: u,
  visibility: u > 0 ? ('visible' as const) : ('hidden' as const),
});
