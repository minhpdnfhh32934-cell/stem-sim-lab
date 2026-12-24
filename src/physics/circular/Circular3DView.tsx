/**
 * The 3D view of "Chuyển động tròn đều" (three.js side, loaded when the learner picks 3D), on
 * the workshop's bench or, for a large circle, outdoors: the lesson's own parameters (`useSimStore`) and the body where the engine is (`sim.renderState`).
 */
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { SIDE, machineFor } from './circular3d';
import { circular } from './model';
import { buildCircularScene } from './scene3d';

const CAPTION = {
  cord: L(
    'Vật ở vị trí do app tính trên đường tròn nằm ngang; sợi dây kéo vật về tâm.',
    'The body is where the app computes it on a horizontal circle; the cord pulls it towards the centre.',
  ),
  arm: L(
    'Xe ở vị trí do app tính trên đường tròn nằm ngang; tay đòn thép kéo xe về tâm.',
    'The kart is where the app computes it on a horizontal circle; the steel arm pulls it towards the centre.',
  ),
  arrows: L(
    'Mũi tên xanh: vận tốc v (tiếp tuyến); cam: gia tốc hướng tâm aₕₜ, cùng hướng lực hướng tâm Fₕₜ. Máy quay, sợi dây hay tay đòn, cỡ vật là minh họa; mũi tên chỉ cho biết hướng, độ lớn xem ở bảng Thuộc tính.',
    'Blue arrow: the velocity v (tangent); orange: the centripetal acceleration a_c, along the centripetal force F_c. The machine, the cord or arm and the size of the body are illustrations; the arrows show directions only, the magnitudes are in the Inspector.',
  ),
};

export default function Circular3DView() {
  const t = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const c = circular(params);
  const machine = machineFor(c.r);
  const place = usePlace(machine === 'turntable' ? 'workshop' : 'field');
  if (place === undefined) return <StageSkeleton />;
  const photo = place !== null;
  const header = `r = ${fmtQty(locale, c.r, 'm')}, v = ${fmtQty(locale, c.v, 'm/s')}, T = ${fmtQty(locale, c.T, 's')}`;
  return (
    <Bio3DView
      lesson="uniformCircularMotion"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildCircularScene(kit, {
            c,
            place,
            texts: {
              v: 'v',
              a: locale === 'vi' ? 'a_ht, F_ht' : 'a_c, F_c',
              omega: `ω = ${fmtQty(locale, c.omega, 'rad/s', 3)}`,
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([c, locale, place?.id]),
        label: Lz(
          L(`Chuyển động tròn đều trong 3D: ${header}`, `Uniform circular motion in 3D: ${header}`),
        ),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: [SIDE[0], photo ? 0 : 0.6, SIDE[1]],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={<span className="chem-chip mono">{header}</span>}
      caption={[
        Lz(machine === 'ride' ? CAPTION.arm : CAPTION.cord),
        Lz(CAPTION.arrows),
        ...(photo ? [t('sim3d.placeCaption.photo')] : []),
      ].join(' ')}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
