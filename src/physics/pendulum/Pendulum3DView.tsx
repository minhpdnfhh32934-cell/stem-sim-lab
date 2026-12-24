/**
 * The 3D view of "Con lắc đơn" (three.js side, loaded when the learner picks 3D), in the workshop
 * or, for a long one, outdoors: the lesson's own parameters (`useSimStore`) and the bob where the
 * engine is (`sim.renderState`).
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
import { plain, sym } from '../common/symbols';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { PE, pendulumInput } from './engine';
import { pendulum3d, supportFor } from './pendulum3d';
import { buildPendulumScene } from './scene3d';

const CAPTION = {
  main: L(
    'Quả nặng ở góc lệch α do app tính (mô hình chính xác). Mũi tên xanh dương: vận tốc v; xanh lục: trọng lực P và lực căng dây T.',
    'The bob is at the angle α the app computes (the exact model). Blue arrow: the velocity v; green: the weight and the tension T.',
  ),
  small: L(
    'Quả cầu mờ là lời giải gần đúng góc nhỏ để so sánh.',
    'The see-through ball is the small-angle solution, for comparison.',
  ),
  rod: L(
    'Góc lệch vượt quá 90°: dây thật có thể chùng, nên hình vẽ một thanh cứng rất nhẹ thay cho dây.',
    'The angle passes 90°: a real thread could go slack, so a very light rigid rod is drawn instead.',
  ),
  drawn: L(
    'Cỡ quả nặng, giá treo, thước đo góc và độ dài mũi tên là minh họa.',
    'The size of the bob, the support, the protractor and the arrow lengths are illustrations.',
  ),
};

export default function Pendulum3DView() {
  const t = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const q = pendulumInput(params);
  const place = usePlace(supportFor(q.L) === 'tower' ? 'field' : 'workshop');
  if (place === undefined) return <StageSkeleton />;
  const photo = place !== null;
  const showSmall = (params.showSmall ?? 1) > 0.5;
  const header = `ℓ = ${fmtQty(locale, q.L, 'm')}, α₀ = ${fmtQty(locale, q.theta0, 'deg', 3)}, g = ${fmtQty(locale, q.g, 'm/s^2')}`;
  const th = sim.renderState?.[PE.th] ?? q.theta0;
  return (
    <Bio3DView
      lesson="simplePendulum"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildPendulumScene(kit, {
            q,
            place,
            showSmall,
            texts: {
              v: 'v',
              P: plain(sym(locale).weight),
              T: 'T',
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, showSmall, locale, place?.id]),
        label: Lz(L(`Con lắc đơn trong 3D: ${header}`, `Simple pendulum in 3D: ${header}`)),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: [0.18, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip chem-chip--inputs mono">{header}</span>
          <span className="chem-chip mono">α = {fmtQty(locale, th, 'deg', 3)}</span>
          {showSmall && (
            <span className="chem-chip">
              {Lz(
                L(
                  'Quả cầu mờ: tính theo công thức góc nhỏ',
                  'See-through ball: the small-angle formula',
                ),
              )}
            </span>
          )}
        </>
      }
      caption={[
        Lz(CAPTION.main),
        ...(showSmall ? [Lz(CAPTION.small)] : []),
        ...(pendulum3d(q).rod ? [Lz(CAPTION.rod)] : []),
        Lz(CAPTION.drawn),
        ...(photo ? [t('sim3d.placeCaption.photo')] : []),
      ].join(' ')}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
