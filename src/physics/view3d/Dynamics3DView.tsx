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
      ? `v₀ = ${fmtQty(locale, params.v0 ?? 5, 'm/s', 3)}, L = ${fmtQty(locale, params.length ?? 20, 'm', 3)}`
      : mode === 'cargoTow'
        ? `m = ${fmtQty(locale, params.m ?? 5, 'kg', 3)}, F = ${fmtQty(locale, params.F ?? 20, 'N', 3)}`
        : `m₁ = ${fmtQty(locale, params.m1 ?? 1, 'kg', 3)}, m₂ = ${fmtQty(locale, params.m2 ?? 2, 'kg', 3)}`;
  const label = `${localize(scene.title)}: ${summary}`;
  const buildKey = JSON.stringify([mode, params, place !== null]);
  const caption =
    mode === 'springLauncher'
      ? localize({
          vi: 'Hình vẽ dùng kích thước và bề ngoài vật liệu giả định cho bệ, xe, bánh và lò xo; mũi tên lực có tỉ lệ minh họa. Lò xo nhẹ, đàn hồi tuyến tính; ray nhẵn. Ảnh nền chỉ làm phông, không cung cấp dữ liệu cho phép tính. Các kích thước và bề mặt chờ giáo viên duyệt trong DATA_REVIEW.',
          en: 'The launcher, cart, wheels and spring use assumed illustrative dimensions and material appearance; force arrows use an illustrative scale. The spring is light and linear, and the track is smooth. The background photo is scenery and supplies no simulation data. Dimensions and surfaces await teacher review in DATA_REVIEW.',
        })
      : localize({
          vi: 'Xe, kiện hàng, ray và bề mặt có kích thước theo mét; các kích thước và bề ngoài vật liệu là giả định minh họa, chờ giáo viên duyệt trong DATA_REVIEW. Ảnh nền chỉ làm phông, không cung cấp dữ liệu cho phép tính. Chuyển động lấy từ engine của bài.',
          en: 'The cart, cargo, track and surfaces use metre-scaled dimensions; their dimensions and material appearance are illustrative assumptions awaiting teacher review in DATA_REVIEW. The background photo is scenery and supplies no simulation data. Motion comes from the lesson engine.',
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
