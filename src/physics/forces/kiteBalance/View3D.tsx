import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { fmtQty } from '@/physics/common/tex';
import { EYE, usePlace } from '@/physics/view3d/place';
import { kiteBalanceInput } from './model';
import { buildKiteBalanceScene } from './scene3d';

export default function KiteBalance3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((state) => state.locale);
  const params = useSimStore((state) => state.params);
  const frame = useSimStore((state) => state.tick);
  const scrub = useSimStore((state) => state.scrubTime);
  const simTime = useWorkspaceStore((state) => state.simTime);
  const playing = useWorkspaceStore((state) => state.playing);
  const place = usePlace('field');
  if (place === undefined) return <StageSkeleton />;

  const q = kiteBalanceInput(params);
  const chips = [
    `m = ${fmtQty(locale, q.m, 'kg')}`,
    `T = ${fmtQty(locale, q.T, 'N')}`,
    `θ = ${fmtQty(locale, q.theta, 'deg')}`,
    `g = ${fmtQty(locale, q.g, 'm/s^2')}`,
  ];
  const caption = [translate('sim3d.placeCaption.kiteBalance')];
  if (place) caption.push(translate('sim3d.placeCaption.photo'));
  const time = scrub ?? simTime;
  return (
    <Bio3DView
      lesson="kiteBalance"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) => buildKiteBalanceScene(kit, { p: params, place, locale }),
        buildKey: JSON.stringify([params, locale, place !== null]),
        label: `${Lz({ vi: 'Diều đứng yên trong gió', en: 'A kite held still by the wind' })} (3D): ${chips.join(', ')}`,
        time,
        frame,
        running: playing,
        viewDir: [-0.4, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={chips.map((chip) => (
        <span key={chip.slice(0, 1)} className="chem-chip chem-chip--inputs mono">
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
