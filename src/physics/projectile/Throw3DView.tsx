/**
 * The 3D view of the throw lessons (Rơi tự do, Ném ngang, Ném xiên; three.js side, loaded when the
 * learner picks 3D): the scene's own launch (`engineParams`, as the engine runs it), the
 * predicted path from the closed form, and the ball where the engine is (`sim.renderState`).
 */
import { useState } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Crosshair, Focus } from 'lucide-react';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { IconButton } from '@/ui/IconButton';
import { prefersReducedMotion } from '@/ui/three/availability';
import type { Vec3 } from '@/ui/three/camera';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { projectile, type ProjectileInput } from './analytic';
import { setThrowFollowTarget, throwCameraMode, THROW_FOLLOW_OFFSET } from './camera';
import { buildThrowScene } from './scene3d';

const readThrowBall = (out: Vec3) => setThrowFollowTarget(sim.renderState, out);

const CAPTION = L(
  'Đường chấm chấm là quỹ đạo tính trước bằng công thức; quả bóng ở vị trí do app tính tại thời điểm t, bóng mờ dưới đất giúp nhìn độ cao. Mũi tên xanh: vận tốc v và hai thành phần của nó; mũi tên cam: gia tốc (như hình 2D). Bục ném và mặt đất chỉ để minh họa.',
  'The dotted line is the path computed beforehand from the formulas; the ball is where the app computes it at time t, and its shadow on the ground helps to see the height. Blue arrows: the velocity v and its two components; orange arrow: the acceleration (as in the 2D picture). The platform and the ground are illustrations.',
);
/** In a real place: only the sentences true of what is drawn. */
const IN_PLACE = {
  dots: L(
    'Các chấm là vị trí tính trước bằng công thức, cách nhau những khoảng thời gian bằng nhau.',
    'The dots are positions computed beforehand from the formulas, equal times apart.',
  ),
  dotsDown: L(
    'Các chấm là vị trí lúc rơi xuống, tính trước bằng công thức, cách nhau những khoảng thời gian bằng nhau.',
    'The dots are positions on the way down, computed beforehand from the formulas, equal times apart.',
  ),
  ball: L(
    'Quả bóng ở vị trí do app tính tại thời điểm t, vẽ to hơn thật để dễ thấy. Mũi tên xanh: vận tốc v và hai thành phần của nó; mũi tên cam: gia tốc a.',
    'The ball is where the app computes it at time t, drawn larger than it is so that you can see it. Blue arrows: the velocity v and its two components; orange arrow: the acceleration a.',
  ),
  // `rest` in scene3d.ts: a ball that size would be half under the grass.
  low: L('Sát đất, bóng được vẽ cao hơn một chút.', 'Near the ground it is drawn a little higher.'),
  photo: L('Cảnh là ảnh chụp thật.', 'The place is a real photo.'),
  photoTower: L(
    'Cảnh là ảnh chụp thật; tháp chỉ để minh họa.',
    'The place is a real photo; the tower is an illustration.',
  ),
} as const;

export default function Throw3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const motion = useSettingsStore((s) => s.motion);
  const tier = usePerfStore(effectiveTier);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const intervened = useSimStore((s) => s.intervened);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const [overviewRequested, setOverviewRequested] = useState(false);
  const place = usePlace('field');
  if (!scene) return null;
  if (place === undefined) return <StageSkeleton />;
  // The launch the engine runs (Ném ngang: α = 0; Rơi tự do: ±90° from the signed v₀).
  const p = scene.engineParams?.(params) ?? params;
  const inp: ProjectileInput = {
    v0: p.v0 ?? 0,
    angle: p.angle ?? 0,
    h0: p.h0 ?? 0,
    g: p.g ?? 9.81,
  };
  const r = projectile(inp);
  const deg = formatNumber(locale, Number(((inp.angle * 180) / Math.PI).toPrecision(4)));
  const header = [
    // As typed: a ball thrown down has v₀ < 0.
    `v₀ = ${fmtQty(locale, params.v0 ?? 0, 'm/s', 4)}`,
    ...(scene.id === 'obliqueProjectile' ? [`α = ${deg}°`] : []),
    `h₀ = ${fmtQty(locale, inp.h0, 'm', 4)}`,
    `g = ${fmtQty(locale, inp.g, 'm/s^2', 4)}`,
  ].join(', ');
  const t = scrub ?? simTime;
  const reducedMotion = motion === 'reduce' || (motion === 'system' && prefersReducedMotion());
  const cameraMode = throwCameraMode(playing, t, reducedMotion, tier === 'low', overviewRequested);
  const canToggleCamera = !reducedMotion && tier !== 'low' && (playing || t !== 0);
  const cameraAction = canToggleCamera && cameraMode === 'overview' ? 'follow' : 'overview';
  const up = scene.id === 'freeFall' && r.apexTime > 0;
  const caption = place
    ? [
        ...(intervened ? [] : [up ? IN_PLACE.dotsDown : IN_PLACE.dots]),
        IN_PLACE.ball,
        ...(r.maxHeight > 0 ? [IN_PLACE.low] : []),
        inp.h0 > 0 ? IN_PLACE.photoTower : IN_PLACE.photo,
      ]
    : [CAPTION];
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildThrowScene(kit, {
            inp,
            showPath: !intervened,
            texts: {
              H: r.apexTime > 0 ? `H = ${fmtQty(locale, r.maxHeight, 'm', 4)}` : null,
              L:
                Math.abs(r.vx0) > 1e-9 * Math.max(1, inp.v0)
                  ? `L = ${fmtQty(locale, r.range, 'm', 4)}`
                  : null,
              v: 'v',
              a: 'a',
            },
            fmtX: (x) => fmtQty(locale, x, 'm', 3),
            read: () => sim.renderState,
            place,
          }),
        buildKey: JSON.stringify([scene.id, inp, intervened, locale, place !== null]),
        label: Lz(
          L(`${Lz(scene.title)} trong 3D: ${header}`, `${Lz(scene.title)} in 3D: ${header}`),
        ),
        time: t,
        frame,
        running: playing,
        cameraMode,
        followCamera: { readTarget: readThrowBall, offset: THROW_FOLLOW_OFFSET },
        ...(place ? { viewDir: [0.3, 0, 1], eye: EYE } : { viewDir: [0.25, 0.25, 1] }),
      }}
      top={
        <>
          <span className="chem-chip mono">{header}</span>
          <span className="chem-chip mono">t = {fmtQty(locale, t, 's', 4)}</span>
        </>
      }
      tools={
        <IconButton
          icon={cameraAction === 'follow' ? Crosshair : Focus}
          size="lg"
          label={translate(
            cameraAction === 'follow' ? 'sim3d.camera.follow' : 'sim3d.camera.overview',
          )}
          active={cameraMode === 'overview'}
          disabled={!canToggleCamera}
          onClick={() => {
            setOverviewRequested((requested) => !requested);
          }}
        />
      }
      caption={caption.map(Lz).join(' ')}
      captionSummary={
        place && scene.id === 'freeFall' ? translate('sim3d.placeCaption.freeFall') : undefined
      }
    />
  );
}
