/**
 * The 3D view of the "Nhiệt lượng" part of "Nội năng, nhiệt độ, nhiệt lượng" (three.js side,
 * loaded when shown): the sample on the laboratory
 * bench and its particles, at the curve's time cursor τ.
 */
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { prefersReducedMotion } from '@/ui/three/availability';
import { EYE, usePlace } from '../view3d/place';
import { L } from './card';
import { heatClock } from './clock';
import { heatingPlan, type StageKind } from './model';
import { buildThermalScene, vesselOf } from './scene3d';
import { useThermalStore } from './store';

const STAGE_NAME: Record<StageKind, ReturnType<typeof L>> = {
  heatSolid: L('thể rắn đang nóng lên', 'a solid warming up'),
  melt: L('đang nóng chảy', 'melting'),
  heatLiquid: L('thể lỏng đang nóng lên', 'a liquid warming up'),
  boil: L('đang sôi', 'boiling'),
};

/** What is drawn, by the vessel the substance is heated in. */
const CAPTION = {
  water: L(
    'Lượng đá, nước, phần đã hóa hơi và cột nhiệt kế theo đúng kết quả app tính; mọi khối lượng đều vẽ cùng một cỡ cốc. Đá lần lượt tan, bọt, làn sương, độ sáng của bếp và chuyển động của hạt chỉ để minh họa.',
    'The ice, the water, the share boiled away and the thermometer’s column follow what the app computes; every mass is drawn in the same beaker. The order the ice melts in, the bubbles, the mist, the glow of the plate and the particles’ motion are illustrations.',
  ),
  metal: L(
    'Phần kim loại đã nóng chảy và số chỉ nhiệt độ theo đúng kết quả app tính; mọi khối lượng đều vẽ cùng một cỡ chén nung. Lò vẽ cắt mở; màu nóng sáng, thứ tự các viên tan và chuyển động của hạt chỉ để minh họa.',
    'The share of metal melted and the temperature shown follow what the app computes; every mass is drawn in the same crucible. The furnace is drawn cut open; the glow, the order the pieces melt in and the particles’ motion are illustrations.',
  ),
  mercury: L(
    'Lượng thủy ngân còn lại và số chỉ nhiệt độ theo đúng kết quả app tính. Hơi thủy ngân rất độc nên bình phải kín; bọt, độ sáng của bếp và chuyển động của hạt chỉ để minh họa.',
    'The mercury left and the temperature shown follow what the app computes. Mercury vapour is very toxic, so the vessel must be closed; the bubbles, the glow of the plate and the particles’ motion are illustrations.',
  ),
};
const MODEL = L('Mô hình hạt (phóng đại)', 'Particle picture (enlarged)');

export function Thermal3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { preset, m, t0, P, eff, tau } = useThermalStore();
  const stages = useMemo(() => heatingPlan({ preset, m, t0, P, eff }), [preset, m, t0, P, eff]);
  const playing = useSyncExternalStore(
    heatClock.subscribe,
    () => heatClock.get()?.playing ?? false,
  );
  const place = usePlace('workshop');
  const t = useT();
  if (place === undefined) return <StageSkeleton />;
  const caption = Lz(
    preset === 'mercury' ? CAPTION.mercury : vesselOf(preset).metal ? CAPTION.metal : CAPTION.water,
  );
  const n = (v: number, d = 4) => formatNumber(locale, v, { maximumSignificantDigits: d });
  return (
    <Bio3DView
      lesson="heatAndPhase"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildThermalScene(kit, {
            stages,
            preset,
            place,
            texts: {
              t: (p) => `t = ${n(p.t)} °C · ${Lz(STAGE_NAME[p.kind])}`,
              reading: (v) => `${formatNumber(locale, v, { maximumFractionDigits: 0 })} °C`,
              model: Lz(MODEL),
            },
          }),
        buildKey: JSON.stringify([preset, m, t0, P, eff, locale, place !== null]),
        label: Lz(
          L(
            'Mẫu chất được đun nóng và các hạt của nó',
            'The sample being heated and its particles',
          ),
        ),
        time: tau,
        running: playing && !prefersReducedMotion(),
        viewDir: [0.08, 0.3, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={place ? `${caption} ${t('sim3d.placeCaption.photo')}` : caption}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
