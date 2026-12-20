/** Shared production view for the three L10-b Newton scenes. */
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useLocalized } from '@/app/i18n/localized';
import { fmtQty } from '@/physics/common/tex';
import type { DynamicsBuildOptions, DynamicsMode } from './dynamicsScene';
import { buildDynamicsScene } from './dynamicsScene';
import { EYE, usePlace } from './place';
import { useSimStore } from '@/app/sim/simStore';
import { sim } from '@/app/sim/runtime';
import { useSettingsStore } from '@/app/settings/settingsStore';

interface Props {
  mode: DynamicsMode;
  buildScene: (
    kit: SceneKit,
    options: Omit<DynamicsBuildOptions, 'mode'>,
  ) => ReturnType<typeof buildDynamicsScene>;
}

const PLACE: Record<DynamicsMode, 'court' | 'workshop'> = {
  coastingCart: 'court',
  cargoTow: 'workshop',
  springLauncher: 'workshop',
};

const SHORT_CAPTION = {
  vi: {
    photo: 'Hình minh họa · Nền: ảnh chụp thật',
    plain: 'Hình minh họa · Nền: sân khấu mô phỏng',
  },
  en: {
    photo: 'Illustration · Background: real photo',
    plain: 'Illustration · Background: simulated stage',
  },
} as const;

export default function Dynamics3DView({ mode, buildScene }: Props) {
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

  const summary =
    mode === 'coastingCart'
      ? `v₀ = ${fmtQty(locale, params.v0 ?? 2, 'm/s', 3)}, L = ${fmtQty(locale, params.length ?? 6, 'm', 3)}`
      : mode === 'cargoTow'
        ? `m = ${fmtQty(locale, params.m ?? 40, 'kg', 3)}, F = ${fmtQty(locale, params.F ?? 60, 'N', 3)}`
        : `m₁ = ${fmtQty(locale, params.m1 ?? 1, 'kg', 3)}, m₂ = ${fmtQty(locale, params.m2 ?? 2, 'kg', 3)}`;
  const label = `${localize(scene.title)}: ${summary}`;
  const buildKey = JSON.stringify([mode, params, place !== null]);
  const caption =
    mode === 'springLauncher'
      ? localize({
          vi: 'Các kích thước, vật liệu và cách bố trí của bàn, ray, xe, lò xo và quả nặng là giả định minh họa.',
          en: 'The bench, track, carts, spring and masses use illustrative assumed dimensions, materials and layout.',
        })
      : localize({
          vi: 'Các kích thước, vật liệu và cách bố trí của xe đẩy, giỏ hoặc thùng hàng, tời và đồng hồ là giả định minh họa.',
          en: 'The trolley, basket or boxes, winch and timer use illustrative assumed dimensions, materials and layout.',
        });
  const formatTime = (value: number) => fmtQty(locale, value, 's', 2);
  const options: Omit<DynamicsBuildOptions, 'mode'> = {
    params,
    place,
    read: () => sim.renderState,
    formatDistance: (value) => fmtQty(locale, value, 'm', 2),
    formatTime,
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
      caption={caption}
      captionSummary={SHORT_CAPTION[locale][place ? 'photo' : 'plain']}
    />
  );
}
