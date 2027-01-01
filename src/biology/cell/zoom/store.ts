import { create } from 'zustand';
import { LEVELS } from './levels';

export interface CellZoomState {
  /** Level shown (0 = cell … 5 = double helix; saved in .stemsim files). */
  level: number;
  /** How much of the level's stay has gone by on the time bar (0 … 1; not saved). */
  gone: number;
  /** The camera is gliding into the next level's spot (the "not to scale" moment). */
  moving: boolean;
  /** "Hiện tên": the learner's choice; null = the mode's default (on in Basic). */
  labels: boolean | null;
}

export const useCellZoom = create<CellZoomState>()(() => ({
  level: 0,
  gone: 0,
  moving: false,
  labels: null,
}));

const isLevel = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LEVELS.length;

/** Shows a level at once (a jump from the inspector, a file, or the end of a glide). */
export function setZoomLevel(level: number): void {
  restoreZoom({ level });
}

/** A file's (untrusted) `level`, or the clock's place: anything but the six levels is ignored. */
export function restoreZoom({ level, gone }: { level?: unknown; gone?: unknown }): void {
  if (!isLevel(level)) return;
  const part = typeof gone === 'number' && gone > 0 && gone < 1 && level < LEVELS.length - 1;
  useCellZoom.setState({ level, gone: part ? gone : 0, moving: false });
}
