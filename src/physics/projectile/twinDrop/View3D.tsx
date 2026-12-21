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
import { twinDrop3DLabel, twinDropHeightChips } from './presentation';
import { solveTwinDrop } from './model';
import { buildTwinDropScene } from './scene3d';
import { TWIN_DROP_DEFAULTS, TWIN_DROP_ENLARGEMENT } from './variants';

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

  const h1 = params.h1 ?? TWIN_DROP_DEFAULTS.h1;
  const h2 = params.h2 ?? TWIN_DROP_DEFAULTS.h2;
  const m1 = params.m1 ?? TWIN_DROP_DEFAULTS.m1;
  const m2 = params.m2 ?? TWIN_DROP_DEFAULTS.m2;
  const g = params.g ?? TWIN_DROP_DEFAULTS.g;
  const events = solveTwinDrop({ h1, h2, m1, m2, g });
  const t = scrub ?? simTime;
  const chips = twinDropHeightChips(locale, h1, h2);
  const buildKey = JSON.stringify([scene.id, params, locale, place !== null]);
  const read = () => sim.renderState;
  const readTime = () => useSimStore.getState().scrubTime ?? sim.latest?.renderTime ?? 0;
  const photo = place !== null;
  const enlargement = formatNumber(locale, TWIN_DROP_ENLARGEMENT, { maximumFractionDigits: 1 });
  const caption = L(
    `Hai quả tạ thép được giữ bằng hai kẹp trên thanh nhả riêng ở độ cao h₁ và h₂; kẹp mở khi t > 0. Hai đường kính trên hình cùng được phóng lớn ×${enlargement} so với quả tạ thép đặc có cùng khối lượng. Tháp, tấm đích và hộp đồng hồ là hình minh họa. Mỗi quả tạ nằm yên trên tấm đích sau khi chạm đất.`,
    `Two steel shots are held by clamps on separate release bars at heights h₁ and h₂; the clamps open when t > 0. Both drawn diameters use the same ×${enlargement} enlargement relative to solid steel shots of their respective masses. The tower, target pads, and timer boxes are illustrations. Each shot stays on its pad after landing.`,
  );
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildTwinDropScene(kit, {
            place,
            h1,
            h2,
            m1,
            m2,
            locale,
            eventTime1: events.t1,
            eventTime2: events.t2,
            read,
            readTime,
          }),
        buildKey,
        label: twinDrop3DLabel(Lz(scene.title), chips),
        time: t,
        frame: tick,
        running: playing,
        viewDir: [0, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={chips.map((chip) => (
        <span key={chip.slice(0, 2)} className="chem-chip chem-chip--inputs mono">
          {chip}
        </span>
      ))}
      caption={[
        caption,
        ...(photo ? [L('Nền: ảnh chụp thật.', 'The background is a real photo.')] : []),
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={translate(
        photo ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general',
      )}
    />
  );
}
