/**
 * Transient state of the 3D view of "Động học enzyme" (not saved, not tracked by undo): the time
 * of the time course `t` (min), the [S] cursor `s` (mM; null = the apparent Km), both on the
 * time bar and shared with the 2D plots, the picked enzyme or particle, the camera mode, the close-up's enzyme and the name labels. Saved inputs (the model's
 * parameters, the plot shown, 3D on/off) live in the lesson's store (`useEnzyme`).
 */
import { createLesson3DStore } from '../../view3d/lessonStore';
import { enzymeModel3d, type EnzymeInputs, type EnzymeModel3D } from './binding';
import type { EnzymeSelection } from './components';

export type EnzymeCameraMode = 'overview' | 'close';

export const useEnzyme3D = createLesson3DStore<
  EnzymeSelection,
  EnzymeCameraMode,
  {
    s: number | null;
    /** The enzyme the close-up shows; null = the default one. */
    closeOn: number | null;
  }
>('overview', { s: null, closeOn: null });

// The close-up stays on its enzyme whatever else is picked or cleared: another one only when that
// one is picked, or when the close-up is opened again without a pick.
useEnzyme3D.subscribe((s, prev) => {
  const closeOn =
    s.selected?.kind === 'enzyme'
      ? s.selected.index
      : s.camera === 'close' && prev.camera !== 'close'
        ? null
        : s.closeOn;
  if (closeOn !== s.closeOn) useEnzyme3D.setState({ closeOn });
});

let last: { key: string; model: EnzymeModel3D } | null = null;
/** The 3D model of the lesson's inputs (the last one is kept). */
export function enzyme3dFor(st: EnzymeInputs): EnzymeModel3D {
  const key = JSON.stringify([st.vmax, st.km, st.kind, st.inhibitor, st.ki, st.s0, st.view]);
  if (last?.key !== key) last = { key, model: enzymeModel3d(st) };
  return last.model;
}
