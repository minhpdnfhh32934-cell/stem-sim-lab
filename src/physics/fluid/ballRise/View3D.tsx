import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { fmtQty } from '@/physics/common/tex';
import { EYE, usePlace } from '@/physics/view3d/place';
import { FL } from '@/physics/fluid/engine';
import { ballRiseInput } from './model';
import { buildBallRiseScene } from './scene3d';

const REAL_SIZE = {
  vi: 'Bóng, bể, nước và thước được vẽ theo kích thước ghi; không có vật cản trong đường đi của bóng.',
  en: 'The ball, tank, water and ruler are drawn to the stated sizes; the ball path is clear.',
};
const READ = {
  vi: 'Đồng hồ chỉ thời điểm đỉnh bóng chạm mặt nước và xóa số khi quay về trước sự kiện.',
  en: 'The timer reads when the ball top reaches the surface and clears when scrubbed before that event.',
};

export default function BallRise3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((state) => state.locale);
  const params = useSimStore((state) => state.params);
  const frame = useSimStore((state) => state.tick);
  const scrub = useSimStore((state) => state.scrubTime);
  const simTime = useWorkspaceStore((state) => state.simTime);
  const playing = useWorkspaceStore((state) => state.playing);
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;

  const q = ballRiseInput(params);
  const time = scrub ?? simTime;
  const chips = [
    `m = ${fmtQty(locale, q.m, 'kg')}`,
    `H = ${fmtQty(locale, q.H, 'm')}`,
    `g = ${fmtQty(locale, q.g, 'm/s^2')}`,
    `v = ${fmtQty(locale, sim.renderState?.[FL.v] ?? 0, 'm/s', 3)}`,
  ];
  const caption = [REAL_SIZE[locale], READ[locale]];
  if (place)
    caption.push(locale === 'vi' ? 'Nền là ảnh chụp thật.' : 'The background is a real photo.');
  return (
    <Bio3DView
      lesson="ballRise"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildBallRiseScene(kit, {
            p: params,
            place,
            locale,
            read: () => sim.renderState,
            readTime: () => sim.renderTime,
          }),
        buildKey: JSON.stringify([params, locale, place !== null]),
        label: `${Lz({ vi: 'Quả bóng nổi trong bể nước', en: 'A ball rising in a tank' })} (3D): ${chips.join(', ')}`,
        time,
        frame,
        running: playing,
        viewDir: [0.08, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={chips.map((chip, index) => (
        <span
          key={chip.slice(0, 1)}
          className={`chem-chip${index < 3 ? ' chem-chip--inputs' : ''} mono`}
        >
          {chip}
        </span>
      ))}
      caption={caption.join(' ')}
      captionSummary={translate(
        place ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general',
      )}
    />
  );
}
