/**
 * The 3D view of "Sóng điện từ" (three.js side, loaded when shown): E⃗ ⊥ B⃗ ⊥ the direction of
 * travel over a slab, beside an example of a source of the lesson's band; λ is the lesson's, the
 * time is the lesson's own (`clock.ts`).
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { L } from './card';
import { lengthText } from './model';
import { EM_VIEW, buildEmScene } from './scene3d';
import { SOURCE_NAMES, sourceBand } from './sources';
import { useEmStore } from './store';

const CAPTION = L(
  'E và B dao động cùng pha, vuông góc với nhau và với phương truyền sóng. Hình chiếu rất chậm: một dao động khoảng 2 s; mặt màu và biên độ chỉ để dễ nhìn, độ lớn của E và B không vẽ theo cùng tỉ lệ. Nguồn phát chỉ là ví dụ cho dải sóng này, không theo tỉ lệ với λ; hình chỉ vẽ một sóng phẳng ở xa nguồn, trong chân không.',
  'E and B oscillate in phase, perpendicular to each other and to the direction of travel. The picture is very slow: about 2 s for one oscillation; the coloured surfaces and the amplitude are only there to be seen, and E and B are not drawn to the same scale. The source is only an example for this band, not to the scale of λ; the picture shows a single plane wave, far from the source, in vacuum.',
);

/** Lamps of rays no eye sees: their glow is not the wave of the lesson. */
const UNSEEN = L(
  'Màu của đèn chỉ để nhận ra đèn: tia hồng ngoại và tia tử ngoại không nhìn thấy được.',
  'The colour of the lamp is only there to recognise it: infrared and ultraviolet rays cannot be seen.',
);

export function Em3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const lambda = useEmStore((s) => s.lambda);
  const t = useEmStore((s) => s.t);
  const source = sourceBand(lambda);
  const texts = {
    E: 'E',
    B: 'B',
    c: 'c',
    lambda: `λ = ${lengthText(locale, lambda)}`,
    ...(source ? { source: Lz(SOURCE_NAMES[source]) } : {}),
  };
  return (
    <Bio3DView
      lesson="emWave"
      className="phys3d"
      scene={{
        build: (kit: SceneKit) => buildEmScene(kit, { texts, source }),
        buildKey: `${String(lambda)}|${locale}`,
        label,
        time: t,
        viewDir: EM_VIEW,
      }}
      top={top}
      caption={[CAPTION, ...(source === 'ir' || source === 'uv' ? [UNSEEN] : [])]
        .map((c) => Lz(c))
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
