/**
 * The 3D view of "Thành phần của nguyên tử" (three.js side, loaded when the learner picks 3D):
 * the same illustration as the 2D picture, not to scale. The particles of a new atom stir for a
 * moment, then the view sleeps.
 */
import { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLocalized } from '@/app/i18n/localized';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { prefersReducedMotion } from '@/ui/three/availability';
import { L } from '../common';
import { atom3d } from './atom3d';
import { buildAtomScene } from './scene3d';
import { shownAtom, useCompositionStore } from './store';

const CAPTION = L(
  'Hình minh họa, không theo tỉ lệ: chỉ số hạt là đúng (Z proton, N neutron trong hạt nhân, các electron ở vỏ). Đám mây mờ, chỗ của các hạt và sự lay động lúc đầu chỉ để minh họa; electron chưa xếp theo lớp (Bài 3).',
  'An illustration, not to scale: only the counts are right (Z protons and N neutrons in the nucleus, the electrons around it). The soft cloud, where the particles sit and their stirring at first are illustrations; the electrons are not yet in shells (Lesson 3).',
);

export function Composition3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const { z, n, electrons } = useCompositionStore(useShallow(shownAtom));
  const atom = atom3d(z, n, electrons);
  const key = `${String(z)}|${String(n)}|${String(electrons)}`;
  /** The atom whose first stirring is over: it is drawn no more until something changes. */
  const [rested, setRested] = useState<string | null>(null);
  return (
    <Bio3DView
      lesson="atomComposition"
      scene={{
        build: (kit: SceneKit) =>
          buildAtomScene(kit, {
            atom,
            onRest: () => {
              setRested(key);
            },
          }),
        buildKey: key,
        label,
        running: rested !== key && !prefersReducedMotion(),
      }}
      top={top}
      // The picture stays centred: the corner is counted from the top, not from the right.
      sideInset="top"
      caption={Lz(CAPTION)}
    />
  );
}
