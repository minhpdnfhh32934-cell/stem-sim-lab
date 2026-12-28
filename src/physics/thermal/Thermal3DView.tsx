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
import { heatingPlan } from './model';
import { buildThermalScene, vesselOf } from './scene3d';
import { useThermalStore } from './store';
import type { Doing } from './thermal3d';

const DOING: Record<Doing, ReturnType<typeof L>> = {
  solid: L('thể rắn', 'a solid'),
  heatSolid: L('thể rắn đang nóng lên', 'a solid warming up'),
  melt: L('đang nóng chảy', 'melting'),
  melted: L('đã nóng chảy hết', 'fully melted'),
  liquid: L('thể lỏng', 'a liquid'),
  heatLiquid: L('thể lỏng đang nóng lên', 'a liquid warming up'),
  boil: L('đang sôi', 'boiling'),
  boiled: L('đã hóa hơi hết', 'fully boiled away'),
};

/** What is drawn, by the vessel the substance is heated in. */
const CAPTION = {
  water: L(
    'Lượng đá, nước, cột nhiệt kế và số hạt ở mỗi thể theo đúng kết quả app tính; càng nóng, hạt rung càng mạnh. Mọi khối lượng đều vẽ cùng một cỡ cốc; thứ tự đá tan, bọt, làn sương, độ sáng của bếp và đường đi của hạt chỉ để minh họa.',
    'The ice, the water, the thermometer’s column and the number of particles in each state follow what the app computes; the hotter, the harder the particles jiggle. Every mass is drawn in the same beaker; the order the ice melts in, the bubbles, the mist, the glow of the plate and the particles’ paths are illustrations.',
  ),
  metal: L(
    'Phần kim loại đã nóng chảy, số chỉ nhiệt độ và số hạt ở mỗi thể theo đúng kết quả app tính; càng nóng, hạt rung càng mạnh. Mọi khối lượng đều vẽ cùng một cỡ chén nung, lò vẽ cắt mở; màu nóng sáng, thứ tự các viên tan và đường đi của hạt chỉ để minh họa.',
    'The share of metal melted, the temperature shown and the number of particles in each state follow what the app computes; the hotter, the harder the particles jiggle. Every mass is drawn in the same crucible, the furnace cut open; the glow, the order the pieces melt in and the particles’ paths are illustrations.',
  ),
  mercury: L(
    'Lượng thủy ngân còn lại, nhiệt độ và số hạt ở mỗi thể theo đúng kết quả app tính. Hơi thủy ngân rất độc nên bình phải kín: phần đã hóa hơi ngưng tụ lại trong lọ bên cạnh. Mọi khối lượng đều vẽ cùng một cỡ bình; bọt, giọt, độ sáng của bếp và đường đi của hạt chỉ để minh họa.',
    'The mercury left, the temperature and the number of particles in each state follow what the app computes. Mercury vapour is very toxic, so the vessel must be closed: what has boiled away condenses in the bottle beside it. Every mass is drawn in the same vessel; the bubbles, the drops, the glow of the plate and the particles’ paths are illustrations.',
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
              t: (p) => `t = ${n(p.t)} °C · ${Lz(DOING[p.doing])}`,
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
