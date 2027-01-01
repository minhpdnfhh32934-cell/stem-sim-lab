import { create } from 'zustand';
import { courseOf, type Told } from '../storyClock';
import { PYRAMIDS } from './model';

/** The temperatures (°C) the lesson goes through. */
export const T_RANGE = [-10, 50] as const;

export interface ToleranceState {
  /** Temperature (°C) on the tolerance curve. */
  t: number;
}

/** Opens at 25 °C, inside the book's best range of 20–30 °C. */
export const useTolerance = create<ToleranceState>()(() => ({ t: 25 }));

export function restoreTolerance(patch: Partial<Record<keyof ToleranceState, unknown>>): void {
  const s = useTolerance.getState();
  useTolerance.setState({
    t:
      typeof patch.t === 'number' && Number.isFinite(patch.t)
        ? Math.min(T_RANGE[1], Math.max(T_RANGE[0], patch.t))
        : s.t,
  });
}

export interface PyramidState extends Told {
  pyramid: string;
}

/** Opens on the energy pyramid of Silver Springs, the one that gives the efficiencies. */
export const usePyramid = create<PyramidState>()(() => ({ pyramid: 'springs', course: null }));

/** The learner's choice, a file's (untrusted) input or the clock's place in the flow of energy. */
export function restorePyramid(patch: Partial<Record<keyof PyramidState, unknown>>): void {
  const s = usePyramid.getState();
  usePyramid.setState({
    pyramid: PYRAMIDS.some((p) => p.id === patch.pyramid) ? (patch.pyramid as string) : s.pyramid,
    course: courseOf(patch.course),
  });
}
