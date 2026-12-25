import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { fmtQty } from '@/physics/common/tex';
import { EYE, usePlace } from '@/physics/view3d/place';
import { rampInput } from './model';
import { buildRampWinchScene } from './scene3d';

export default function RampWinch3DView() {
  const t = useT();
  const localize = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const frame = useSimStore((s) => s.tick);
  const scrub = useSimStore((s) => s.scrubTime);
  const time = useWorkspaceStore((s) => s.simTime);
  const running = useWorkspaceStore((s) => s.playing);
  const place = usePlace('workshop');
  if (!scene) return null;
  if (place === undefined) return <StageSkeleton />;
  const q = rampInput(params);
  const given = `L = ${fmtQty(locale, q.L, 'm')}, m = ${fmtQty(locale, q.m, 'kg')}`;
  const photo = place !== null;
  return (
    <Bio3DView
      lesson="rampWinch"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit) =>
          buildRampWinchScene(kit, { place, params, locale, read: () => sim.renderState }),
        buildKey: JSON.stringify([params, locale, photo]),
        label: `${localize(scene.title)} (3D): ${given}`,
        time: scrub ?? time,
        frame,
        running,
        viewDir: [0, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      caption={`${t('sim3d.placeCaption.rampWinch')}${photo ? ` ${t('sim3d.placeCaption.photo')}` : ''}`}
      captionSummary={t(photo ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general')}
    />
  );
}
