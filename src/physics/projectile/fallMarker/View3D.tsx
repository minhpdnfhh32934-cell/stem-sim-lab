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
import { buildFallMarkerScene } from './scene3d';
import { FALL_MARKER_DEFAULTS, FALL_MARKER_DRAW_RADIUS, FALL_MARKER_HEIGHT } from './variants';

export default function FallMarker3DView() {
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

  const s = params.s ?? FALL_MARKER_DEFAULTS.s;
  const g = params.g ?? FALL_MARKER_DEFAULTS.g;
  const mass = params.m ?? FALL_MARKER_DEFAULTS.m;
  const t = scrub ?? simTime;
  const enlargement = formatNumber(
    locale,
    (2 * FALL_MARKER_DRAW_RADIUS) / steelSphereDiameter(mass),
    {
      maximumFractionDigits: 1,
    },
  );
  const fullCaption = L(
    `Quả cầu thép có móc mắt đi theo chuyển động của mô hình; đường kính trên hình được phóng lớn ×${enlargement} so với quả cầu thép đặc có cùng khối lượng. Vạch sơn và lá cờ quấn quanh tháp; các khoảng cách được tính từ vị trí thả.`,
    `The eye-bolted steel sphere follows the model motion; its drawn diameter is enlarged ×${enlargement} relative to a solid steel sphere of the same mass. A painted strip and flag wrap around the tower; distances are measured from the release point.`,
  );
  const distanceLabels = {
    height: `H = ${fmtQty(locale, FALL_MARKER_HEIGHT, 'm', 1)}`,
    upper: s > 0.7 && FALL_MARKER_HEIGHT - s > 1.3 ? `s = ${fmtQty(locale, s, 'm', 1)}` : null,
    lower:
      FALL_MARKER_HEIGHT - s > 0.7 && s > 1.3
        ? `H − s = ${fmtQty(locale, FALL_MARKER_HEIGHT - s, 'm', 1)}`
        : null,
  };
  const chips = [
    `H = ${fmtQty(locale, FALL_MARKER_HEIGHT, 'm', 1)}`,
    `s = ${fmtQty(locale, s, 'm', 1)}`,
    `g = ${fmtQty(locale, g, 'm/s^2', 2)}`,
  ];
  const buildKey = JSON.stringify([scene.id, params, locale, place !== null]);
  const read = () => sim.renderState;
  const photo = place !== null;
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildFallMarkerScene(kit, { place, s, mass, read, distanceLabels }),
        buildKey,
        label: `${Lz(scene.title)} (3D): ${chips.join(', ')}`,
        time: t,
        frame: tick,
        running: playing,
        viewDir: [0, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={chips.map((chip) => (
        <span key={chip.slice(0, 1)} className="chem-chip mono">
          {chip}
        </span>
      ))}
      caption={[
        fullCaption,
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
