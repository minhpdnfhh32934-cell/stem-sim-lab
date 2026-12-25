/**
 * The 3D view of "Lực từ" (three.js side, loaded when shown): the wire, B⃗ and F⃗ in space on the
 * biology kit's stage. Numbers come from the model (`force`, `forceDirection`, `cross`).
 */
import type { ReactNode } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import { L } from './card';
import { magnetic3d, type Magnetic3D } from './magnetic3d';
import { MAGNETIC_VIEW, buildMagneticScene } from './scene3d';
import { useMagneticStore } from './store';

const MAGNETIC_3D_CAPTION = L(
  'Đường sức từ và độ dài mũi tên chỉ để minh họa: mũi tên F dài theo F/(BIL) = sinα; giá trị F do app tính theo F = BIL sinα. Lực từ vuông góc với cả dây dẫn và B.',
  'The field lines and arrow lengths are illustrations: the F arrow grows with F/(BIL) = sinα; the value of F is computed by the app from F = BIL sinα. The force is perpendicular to both the wire and B.',
);

export function Magnetic3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { B, I, L: len, alpha, reversed } = useMagneticStore();
  const modelAt = (a: number) => magnetic3d({ B, I, L: len, alpha: a, reversed });
  const texts = {
    B: 'B',
    I: 'I',
    F: (m: Magnetic3D) => `F = ${sci(locale, m.F)} N`,
    alpha: (a: number) => `α = ${formatNumber(locale, a, { maximumFractionDigits: 1 })}°`,
  };
  return (
    <Bio3DView
      lesson="magneticForce"
      className="phys3d"
      scene={{
        build: (kit: SceneKit) => buildMagneticScene(kit, { alpha, modelAt, texts }),
        buildKey: [B, I, len, reversed, locale].join('|'),
        label,
        time: alpha,
        viewDir: MAGNETIC_VIEW,
      }}
      top={top}
      caption={Lz(MAGNETIC_3D_CAPTION)}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
