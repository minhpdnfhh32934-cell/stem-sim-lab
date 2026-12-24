/** Shared place-aware view for the staged warehouse-carrier lessons. */
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useLocalized } from '@/app/i18n/localized';
import { useT } from '@/app/i18n';
import { fmtQty } from '@/physics/common/tex';
import type { CarrierSceneBuilder } from './carrierScene';
import { EYE, usePlace } from './place';
import { useSimStore } from '@/app/sim/simStore';
import { sim } from '@/app/sim/runtime';
import { useSettingsStore } from '@/app/settings/settingsStore';

export type CarrierSceneId = 'goAndReturn' | 'catchUp';

export default function Carrier3DView({
  sceneId,
  buildScene,
}: {
  sceneId: CarrierSceneId;
  buildScene: CarrierSceneBuilder;
}) {
  const t = useT();
  const localize = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const frame = useSimStore((s) => s.tick);
  const time = useWorkspaceStore((s) => s.simTime);
  const running = useWorkspaceStore((s) => s.playing);
  // Ten metres of lane need the open ground; in the workshop they would run through its machines.
  const placeId = sceneId === 'catchUp' ? 'court' : 'workshop';
  const place = usePlace(placeId);
  if (!scene) return null;
  if (place === undefined || (place !== null && place.id !== placeId)) return <StageSkeleton />;

  const summary =
    sceneId === 'goAndReturn'
      ? `L₁ = ${fmtQty(locale, params.L1 ?? 6, 'm', 3)}, L₂ = ${fmtQty(locale, params.L2 ?? 4, 'm', 3)}, v₁ = ${fmtQty(locale, params.v1 ?? 1, 'm/s', 3)}, v₂ = ${fmtQty(locale, params.v2 ?? 0.5, 'm/s', 3)}`
      : `v_B = ${fmtQty(locale, params.vB ?? 1, 'm/s', 3)}, t₀ = ${fmtQty(locale, params.t0 ?? 1, 's', 3)}, a = ${fmtQty(locale, params.a ?? 0.5, 'm/s²', 3)}, v_max = ${fmtQty(locale, params.vmax ?? 1.5, 'm/s', 3)}`;
  const label = `${localize(scene.title)}: ${summary}`;
  const buildKey = JSON.stringify([sceneId, params, locale, place !== null]);
  const caption = t(`sim3d.placeCaption.${sceneId}` as 'sim3d.placeCaption.goAndReturn');

  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit) => {
          const built = buildScene(kit, {
            params,
            place,
            read: () => sim.renderState,
            formatDistance: (value) => fmtQty(locale, value, 'm'),
          });
          // On every drawn frame, not only when the page's clock is told (about 10 times a second).
          const move = () => built.setTime?.(sim.renderTime);
          return { ...built, setTime: move, tick: move };
        },
        buildKey,
        label,
        time: useSimStore.getState().scrubTime ?? time,
        frame,
        running,
        viewDir: [0, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      caption={caption}
      captionSummary={t(place ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general')}
    />
  );
}
