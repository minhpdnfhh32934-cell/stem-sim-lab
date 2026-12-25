/** Shared production view for the three L10-b Newton scenes. */
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useLocalized } from '@/app/i18n/localized';
import { useT } from '@/app/i18n';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import type { DynamicsBuildOptions, DynamicsMode } from './dynamicsScene';
import { buildDynamicsScene } from './dynamicsScene';
import { EYE, usePlace } from './place';
import { launcherTexts, springLauncherInput } from '../thirdlaw/springLauncher/variants';
import { useSimStore } from '@/app/sim/simStore';
import { sim } from '@/app/sim/runtime';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { PlaceId } from './place';

interface Props {
  mode: DynamicsMode;
  buildScene: (
    kit: SceneKit,
    options: Omit<DynamicsBuildOptions, 'mode'>,
  ) => ReturnType<typeof buildDynamicsScene>;
}

const PLACE: Record<DynamicsMode, PlaceId> = {
  coastingCart: 'court',
  cargoTow: 'workshop',
  springLauncher: 'workshop',
  dumpBed: 'field',
  bagSlide: 'court',
};

export default function Dynamics3DView({ mode, buildScene }: Props) {
  const t = useT();
  const localize = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const frame = useSimStore((s) => s.tick);
  const time = useWorkspaceStore((s) => s.simTime);
  const running = useWorkspaceStore((s) => s.playing);
  const placeId = PLACE[mode];
  const place = usePlace(placeId);
  if (!scene) return null;
  if (place === undefined || (place !== null && place.id !== placeId)) return <StageSkeleton />;

  const summary = (() => {
    if (mode === 'coastingCart')
      return `v₀ = ${fmtQty(locale, params.v0 ?? 2, 'm/s', 3)}, L = ${fmtQty(locale, params.length ?? 6, 'm', 3)}`;
    if (mode === 'cargoTow')
      return `m = ${fmtQty(locale, params.m ?? 40, 'kg', 3)}, F = ${fmtQty(locale, params.F ?? 60, 'N', 3)}`;
    if (mode === 'dumpBed')
      return `θ = ${fmtQty(locale, params.theta ?? (25 * Math.PI) / 180, 'deg', 3)}, ${plain(sym(locale).muStatic)} = ${fmtQty(locale, params.muS ?? 0.4, '1', 3)}, d = ${fmtQty(locale, params.d ?? 2.4, 'm', 3)}`;
    if (mode === 'bagSlide')
      return `v₀ = ${fmtQty(locale, params.v0 ?? 4, 'm/s', 3)}, ${plain(sym(locale).muKinetic)} = ${fmtQty(locale, params.mu ?? 0.4, '1', 3)}, L = ${fmtQty(locale, params.L ?? 3, 'm', 3)}`;
    return `m₁ = ${fmtQty(locale, params.m1 ?? 1, 'kg', 3)}, m₂ = ${fmtQty(locale, params.m2 ?? 2, 'kg', 3)}`;
  })();
  const label = `${localize(scene.title)}: ${summary}`;
  const buildKey = JSON.stringify([mode, params, locale, place !== null]);
  const caption =
    mode === 'dumpBed'
      ? localize({
          vi: 'Xe ben, sàn nâng, thùng và kích thước được vẽ theo tỉ lệ; vật liệu và cách bố trí là giả định minh họa.',
          en: 'The tipper, raised bed and crate are drawn to scale; materials and layout are illustrative assumptions.',
        })
      : mode === 'bagSlide'
        ? t('sim3d.placeCaption.bagSlide')
        : mode === 'springLauncher'
          ? localize({
              vi: 'Các kích thước, vật liệu và cách bố trí của bàn, ray, xe, lò xo và quả nặng là giả định minh họa.',
              en: 'The bench, track, carts, spring and masses use illustrative assumed dimensions, materials and layout.',
            })
          : localize({
              vi: 'Các kích thước, vật liệu và cách bố trí của xe đẩy, giỏ hoặc thùng hàng, tời và đồng hồ là giả định minh họa.',
              en: 'The trolley, basket or boxes, winch and timer use illustrative assumed dimensions, materials and layout.',
            });
  const formatTime = (value: number) => fmtQty(locale, value, 's', 3);
  const options: Omit<DynamicsBuildOptions, 'mode'> = {
    params,
    place,
    read: () => sim.renderState,
    readTime: () => sim.renderTime,
    locale,
    formatDistance: (value) => fmtQty(locale, value, 'm'),
    formatTime,
    formatAngle: (value) => fmtQty(locale, value, 'deg', 3),
  };

  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit) => buildScene(kit, options),
        buildKey,
        label,
        time: useSimStore.getState().scrubTime ?? time,
        frame,
        running,
        viewDir: [0, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      {...(mode === 'springLauncher'
        ? {
            top: launcherTexts(locale, springLauncherInput(params), sim.renderState).momenta.map(
              (value, i) => (
                <span key={i} className="chem-chip mono">
                  {value}
                </span>
              ),
            ),
          }
        : {})}
      caption={caption}
      captionSummary={t(place ? 'sim3d.captionSummary.place' : 'sim3d.captionSummary.general')}
    />
  );
}
