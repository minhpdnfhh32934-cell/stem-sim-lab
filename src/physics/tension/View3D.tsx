import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { fmtQty } from '@/physics/common/tex';
import { EYE, usePlace } from '@/physics/view3d/place';
import { hanging } from './model';
import { buildTensionScene } from './scene3d';

export default function StringTension3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((state) => state.locale);
  const scene = useSimStore((state) => state.scene);
  const params = useSimStore((state) => state.params);
  const frame = useSimStore((state) => state.tick);
  const scrub = useSimStore((state) => state.scrubTime);
  const simTime = useWorkspaceStore((state) => state.simTime);
  const playing = useWorkspaceStore((state) => state.playing);
  const place = usePlace('workshop');
  if (!scene) return null;
  if (place === undefined) return <StageSkeleton />;

  const h = hanging(params);
  const chips = [`m = ${fmtQty(locale, h.m, 'kg')}`, `g = ${fmtQty(locale, h.g, 'm/s^2')}`];
  const caption = [translate('sim3d.placeCaption.stringTension')];
  if (place) caption.push(translate('sim3d.placeCaption.photo'));
  return (
    <Bio3DView
      lesson="stringTension"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildTensionScene(kit, { h, place, locale, read: () => sim.renderState }),
        buildKey: JSON.stringify([h, locale, place !== null]),
        label: `${Lz(scene.title)} (3D): ${chips.join(', ')}`,
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: [0, 0, 1],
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
