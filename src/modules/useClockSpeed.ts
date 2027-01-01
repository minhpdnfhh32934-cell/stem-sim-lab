import { useSyncExternalStore } from 'react';
import type { ModuleClock } from './clock';

/** The speed chosen on the time bar, for a lesson that says how long its picture takes. */
export const useClockSpeed = (clock: ModuleClock): number =>
  useSyncExternalStore(clock.subscribe, clock.speed.get);

/** Whether the time bar is moving the lesson now. */
export const useClockPlaying = (clock: ModuleClock): boolean =>
  useSyncExternalStore(clock.subscribe, () => clock.get()?.playing ?? false);
