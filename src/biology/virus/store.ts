import { create } from 'zustand';
import { courseOf, type Told } from '../storyClock';
import { ENVELOPE_PARTS, STAGES, type VirusPart } from './parts';

/** `course`: 0 … 5, i + 1 where stage i is done (null: `stage` done, the first one not begun). */
export interface VirusState extends Told {
  /** With an envelope (and its glycoprotein spikes), as some animal viruses. */
  enveloped: boolean;
  selected: VirusPart | null;
  /** Index of the multiplication stage shown (0 … 4). */
  stage: number;
  /** "Hiện tên": the learner's choice; null = the mode's default (on in Basic). */
  labels: boolean | null;
}

export const useVirus = create<VirusState>()(() => ({
  enveloped: true,
  selected: null,
  stage: 0,
  course: null,
  labels: null,
}));

/** Adds or removes the envelope; a picked envelope part cannot stay picked without it. */
export function setEnveloped(enveloped: boolean): void {
  useVirus.setState((s) => ({
    enveloped,
    selected: !enveloped && s.selected && ENVELOPE_PARTS.has(s.selected) ? null : s.selected,
  }));
}

/** Moves to stage i, kept within the five stages, and shows what it does; or to the clock's place. */
export function setStage(i: number, course?: number | null): void {
  const stage = Math.min(STAGES.length - 1, Math.max(0, Math.round(i)));
  useVirus.setState({ stage, course: course === undefined ? stage + 1 : course });
}

/** Restores a file's (untrusted) inputs, or the clock's place in the five stages. */
export function restoreVirus(patch: {
  enveloped?: unknown;
  stage?: unknown;
  course?: unknown;
}): void {
  if (typeof patch.enveloped === 'boolean') setEnveloped(patch.enveloped);
  if (typeof patch.stage === 'number' && Number.isInteger(patch.stage))
    setStage(patch.stage, courseOf(patch.course));
}
