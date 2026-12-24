import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { EYE, usePlace } from '@/physics/view3d/place';
import { Subscripted } from '@/ui/Subscripted';
import { ringNow } from './engine';
import { readingDecimals, readings, ringInput } from './model';
import { buildRingMetersScene } from './scene3d';

export default function RingMeters3DView() {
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

  const q = ringInput(params);
  const { R, r } = readings(ringNow(sim.renderState, q));
  const decimals = readingDecimals(q.div);
  // The two results the lesson compares stay in view with either setting of the board.
  const chips = [
    `F_c = ${fmtQty(locale, q.Fc, 'N')}`,
    ...(Number.isFinite(R)
      ? [
          `R′ = ${fmtAnswer(locale, { value: R, unit: 'N', decimals })}`,
          `r = ${fmtAnswer(locale, { value: r, unit: 'N', decimals })}`,
        ]
      : []),
  ];
  const caption = [translate('sim3d.placeCaption.ringMeters')];
  if (place) caption.push(translate('sim3d.placeCaption.photo'));
  return (
    <Bio3DView
      lesson="ringMeters"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildRingMetersScene(kit, { q, place, locale, read: () => sim.renderState }),
        buildKey: JSON.stringify([q, locale, place !== null]),
        label: `${Lz(scene.title)} (3D): ${chips.join(', ')}`,
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: [0, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={chips.map((chip) => (
        <span key={chip.slice(0, 2)} className="chem-chip chem-chip--inputs mono">
          <Subscripted text={chip} />
        </span>
      ))}
      caption={caption.join(' ')}
      captionSummary={translate(
        place ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general',
      )}
    />
  );
}
