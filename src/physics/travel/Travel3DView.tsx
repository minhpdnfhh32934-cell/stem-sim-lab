/**
 * The 3D view of "Sóng cơ: sóng ngang, sóng dọc" (three.js side, loaded when the learner picks
 * 3D): the medium at the engine's instant (`sim.renderState`), the same parameters as the canvas.
 */
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { Bio3DSwitch } from '@/biology/view3d/switch';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { EYE, usePlace } from '../view3d/place';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { KIND, isValid, period, travelInput, wavelength } from './model';
import { buildTravelScene } from './scene3d';
import { riseScale } from './travel3d';

const CAPTION = {
  [KIND.transverse]: L(
    'Sóng ngang: mỗi vòng băng trắng chỉ dao động lên xuống tại chỗ, còn sóng chạy dọc dây.',
    'Transverse wave: each white band only moves up and down in place, while the wave runs along the tube.',
  ),
  [KIND.longitudinal]: L(
    'Sóng dọc: mỗi vòng lò xo chỉ dao động tới lui quanh chỗ của nó, tạo nên chỗ nén, chỗ dãn chạy đi.',
    'Longitudinal wave: each coil only moves to and fro about its place, making compressions and rarefactions that travel on.',
  ),
} as const;

/** What of the bench is illustration. */
const DRAWN = L(
  'Vẽ minh họa: cả dây được thu hoặc phóng cho vừa bàn, số trên thước là khoảng cách thật; bánh xe quay làm nguồn O dao động; khối mút ở cuối hút hết sóng nên không có sóng phản xạ.',
  'Illustration: the whole length is shrunk or enlarged to fit the bench, and the rule reads the true distances; the turning wheel drives the source O; the foam at the end swallows the wave, so none comes back.',
);
const PHOTO = L('Nền là ảnh chụp thật.', 'The background is a real photo.');

/** The enlargement of the displacements, in words; none when they are drawn to scale. */
function stretchText(locale: Locale, S: number): string | null {
  if (S === 1) return null;
  const vi = locale === 'vi';
  if (S > 1)
    return `${vi ? 'Độ dời phóng to ×' : 'Displacement enlarged ×'}${formatNumber(locale, S)}`;
  return `${vi ? 'Độ dời thu nhỏ còn 1/' : 'Displacement shrunk to 1/'}${formatNumber(locale, Math.round(1 / S))}`;
}

export default function Travel3DView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('workshop');
  const q = travelInput(params);
  // Values the model cannot draw: the stage shows the scene's own message; keep the way back to 2D.
  if (!isValid(q))
    return (
      <div className="stage__view-switch">
        <Bio3DSwitch lesson="travellingWave" />
      </div>
    );
  if (place === undefined) return <StageSkeleton />;
  const transverse = q.kind === KIND.transverse;
  const stretch = stretchText(locale, riseScale(q));
  const header = `λ = ${fmtQty(locale, wavelength(q), 'm')}, T = ${fmtQty(locale, period(q), 's')}, v = ${fmtQty(locale, q.v, 'm/s')}`;
  return (
    <Bio3DView
      // Transverse ↔ longitudinal: a new block, framed again from its own direction.
      key={q.kind}
      lesson="travellingWave"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildTravelScene(kit, {
            q,
            place,
            locale,
            texts: {
              O: 'O',
              M: 'M',
              v: Lz(L('tốc độ truyền sóng v', 'wave speed v')),
              lambda: 'λ',
              press: Lz(L('Nén', 'Compression')),
              thin: Lz(L('Dãn', 'Rarefaction')),
              beyond: `M → OM = ${fmtQty(locale, q.xM, 'm', 3)}`,
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, locale, place !== null]),
        label: Lz(
          transverse
            ? L(
                `Sóng ngang trên sợi dây cao su: ${header}`,
                `A transverse wave on a rubber tube: ${header}`,
              )
            : L(
                `Sóng dọc trên lò xo dài: ${header}`,
                `A longitudinal wave on a long spring: ${header}`,
              ),
        ),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: place ? [0.12, 0, 1] : [0.12, 0.3, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip mono">{header}</span>
          {stretch && <span className="chem-chip chem-chip--approx">{stretch}</span>}
        </>
      }
      caption={[CAPTION[q.kind as keyof typeof CAPTION], DRAWN, ...(place ? [PHOTO] : [])]
        .map(Lz)
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
