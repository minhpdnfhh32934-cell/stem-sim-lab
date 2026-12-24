/**
 * The 3D view of "Lực từ" (three.js side, loaded when shown): the wire on its turntable between the
 * poles of a magnet, on the workshop's bench. Numbers come from the model (`force`,
 * `forceDirection`, `cross`).
 */
import type { ReactNode } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import { EYE, usePlace } from '../view3d/place';
import { L } from './card';
import { magnetic3d, type Magnetic3D } from './magnetic3d';
import { MAGNETIC_VIEW, buildMagneticScene } from './scene3d';
import { useMagneticStore } from './store';

const CAPTION = L(
  'Mặt phẳng hình 2D nay là mặt bàn nhìn từ trên: F hướng vào trong (⊗) là hướng xuống, hướng ra ngoài (⊙) là hướng lên. F dài theo F/(BIL) = sinα; app tính F = BIL sinα. Nam châm, đoạn dây, mũi tên I và các mũi tên B vẽ cùng một cỡ với mọi B, I, L.',
  'The page of the 2D picture is now the bench seen from above: a force into the page (⊗) points down, out of it (⊙) points up. The F arrow grows with F/(BIL) = sinα; the app computes F = BIL sinα. The magnet, the wire, the I arrow and the B arrows are drawn the same size for every B, I and L.',
);

export function Magnetic3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { B, I, L: len, alpha, reversed } = useMagneticStore();
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;
  const modelAt = (a: number) => magnetic3d({ B, I, L: len, alpha: a, reversed });
  const texts = {
    B: 'B',
    I: 'I',
    current: `${sci(locale, I)} A`,
    F: (m: Magnetic3D) => `F = ${sci(locale, m.F)} N`,
    alpha: (a: number) => `α = ${formatNumber(locale, a, { maximumFractionDigits: 1 })}°`,
  };
  return (
    <Bio3DView
      lesson="magneticForce"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildMagneticScene(kit, {
            alpha,
            on: { field: B > 0, current: I > 0 },
            reversed,
            place,
            modelAt,
            texts,
          }),
        buildKey: [B, I, len, reversed, locale, place !== null].join('|'),
        label,
        time: alpha,
        viewDir: MAGNETIC_VIEW,
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={Lz(CAPTION)}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
