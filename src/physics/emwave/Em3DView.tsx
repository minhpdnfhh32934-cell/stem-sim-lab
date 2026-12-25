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
  'Hình chiếu rất chậm: ở tốc độ ×1, một dao động mất khoảng 2 s. Mặt màu, biên độ và nguồn phát chỉ để minh họa, không theo tỉ lệ với λ hay với nhau; hình vẽ một sóng phẳng ở xa nguồn, trong chân không.',
  'The picture is very slow: at speed ×1 one oscillation takes about 2 s. The coloured surfaces, the amplitudes and the source are only illustrations, not to the scale of λ or of each other; the picture shows a plane wave far from the source, in vacuum.',
);

/** Lamps of rays no eye sees: their glow is not the wave of the lesson. */
const UNSEEN = L(
  'Màu của đèn chỉ để nhận ra đèn: tia hồng ngoại và tia tử ngoại không nhìn thấy được.',
  'The colour of the lamp is only there to recognise it: infrared and ultraviolet rays cannot be seen.',
);

const NO_SOURCE = L(
  'Chưa có nguồn phát ví dụ hợp với λ này nên không vẽ nguồn.',
  'There is no example source that fits this λ yet, so none is drawn.',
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
      caption={[
        CAPTION,
        ...(source === 'ir' || source === 'uv' ? [UNSEEN] : source ? [] : [NO_SOURCE]),
      ]
        .map((c) => Lz(c))
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
