import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { formatNumber } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { EYE, usePlace } from '@/physics/view3d/place';
import { L } from '@/physics/common/scene-helpers';
import { fmtQty } from '@/physics/common/tex';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { buildTwinDropScene } from './scene3d';
import { TWIN_DROP_DEFAULTS, twinDropDrawRadius } from './variants';

export default function TwinDrop3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((state) => state.locale);
  const scene = useSimStore((state) => state.scene);
  const params = useSimStore((state) => state.params);
  const tick = useSimStore((state) => state.tick);
  const scrub = useSimStore((state) => state.scrubTime);
  const simTime = useWorkspaceStore((state) => state.simTime);
  const playing = useWorkspaceStore((state) => state.playing);
  const place = usePlace('field');
  if (!scene) return null;
  if (place === undefined) return <StageSkeleton />;

  const hA = params.hA ?? TWIN_DROP_DEFAULTS.hA;
  const hB = params.hB ?? TWIN_DROP_DEFAULTS.hB;
  const mA = params.mA ?? TWIN_DROP_DEFAULTS.mA;
  const mB = params.mB ?? TWIN_DROP_DEFAULTS.mB;
  const maxHeight = Math.max(hA, hB);
  const radius = twinDropDrawRadius(maxHeight);
  const factorA = (2 * radius) / steelSphereDiameter(mA);
  const factorB = (2 * radius) / steelSphereDiameter(mB);
  const t = scrub ?? simTime;
  const chips = [`h_A = ${fmtQty(locale, hA, 'm', 1)}`, `h_B = ${fmtQty(locale, hB, 'm', 1)}`];
  const buildKey = JSON.stringify([scene.id, params, locale, place !== null]);
  const read = () => sim.renderState;
  const photo = place !== null;
  const factor = (value: number) => formatNumber(locale, value, { maximumFractionDigits: 1 });
  const caption = L(
    `Hai quả cầu thép có móc mắt được giữ trên thanh nhả bằng hai kẹp; kẹp mở khi t > 0. Đường kính hình của quả A được phóng lớn ×${factor(factorA)}, quả B ×${factor(factorB)} so với quả cầu thép đặc có cùng khối lượng. Dây, tấm đích, tháp và hộp đỡ đồng hồ là minh họa; quả đã chạm tấm nằm yên trên mặt đất.`,
    `Two eye-bolted steel spheres hang from a release bar on two clamps; the clamps open when t > 0. Sphere A is enlarged ×${factor(factorA)} and sphere B ×${factor(factorB)} relative to solid steel spheres of the same masses. The cords, target pads, tower, and timer stand are illustrations; a sphere stays at rest on the ground after landing.`,
  );
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) => buildTwinDropScene(kit, { place, hA, hB, mA, mB, locale, read }),
        buildKey,
        label: `${Lz(scene.title)} (3D): ${chips.join(', ')}`,
        time: t,
        frame: tick,
        running: playing,
        viewDir: [0, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={chips.map((chip) => (
        <span key={chip.slice(0, 3)} className="chem-chip mono">
          {chip}
        </span>
      ))}
      caption={[
        caption,
        ...(photo ? [L('Nền: ảnh chụp thật.', 'The background is a real photo.')] : []),
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={
        photo
          ? `${translate('sim3d.placeCaption.short.illustration').replace(/[:：]\s*$/, '')} · ${translate('sim3d.placeCaption.short.background')}`
          : undefined
      }
    />
  );
}
