/**
 * The 3D view of "Sóng dừng trên dây" (three.js side, loaded when the learner picks 3D): the
 * string at the engine's instant (`sim.renderState`), the same parameters as the canvas.
 */
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { EYE, usePlace } from '../view3d/place';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { fmtRatio } from './draw';
import { standingInput, waveOf } from './engine';
import { harmonicRatio } from './model';
import { buildStandingScene } from './scene3d';
import { drawnWave, riseScale, sceneScale, weightScale } from './standing3d';
import { stretchText } from './waveScale';

const CAPTION = L(
  'Dây do máy rung làm dao động, vắt qua ròng rọc và được các quả nặng kéo căng; nút N đứng yên, bụng dao động mạnh nhất.',
  'The vibration generator shakes the string, which runs over a pulley and is pulled tight by weights; the nodes N stay still, the antinodes swing most.',
);

/** The scene draws no motion: no whole number of loops, or more of them than SimLab draws. */
const AT_REST = L(
  'Máy rung, dây vắt qua ròng rọc và các quả nặng kéo căng dây. Số liệu này không cho sóng dừng mà SimLab vẽ được, nên dây được vẽ đứng yên.',
  'A vibration generator, a string over a pulley and weights that pull it tight. These values give no standing wave that SimLab can draw, so the string is drawn at rest.',
);

/** What of the bench is illustration. */
const DRAWN = L(
  'Vẽ minh họa: dải mờ là hình mắt thấy khi dây rung nhanh; đầu gắn với máy rung thật ra rung rất nhẹ, mô hình coi là nút.',
  'Illustration: the faint band is what the eye sees of a fast string; the end on the generator really moves a very little, and the model takes it as a node.',
);
const FREE_WEIGHTS = L(
  'Đề không cho lực căng nên các quả nặng chỉ là hình minh họa.',
  'The problem gives no tension, so the weights are only an illustration.',
);
const LARGER = L(
  'Các quả nặng ứng với lực căng F, được vẽ to hơn thật.',
  'The weights stand for the tension F and are drawn larger than real ones.',
);
const SMALLER = L(
  'Các quả nặng ứng với lực căng F, được vẽ nhỏ hơn thật cho vừa chỗ dưới ròng rọc.',
  'The weights stand for the tension F and are drawn smaller than real ones, to fit under the pulley.',
);
const SCALED = L(
  'Chiều dài dây vẽ theo tỉ lệ cho vừa bàn, số trên thước là khoảng cách thật.',
  'The string is drawn to a scale that fits the bench; the rule reads the true distances.',
);
const PHOTO = L('Nền là ảnh chụp thật.', 'The background is a real photo.');

export default function Standing3DView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('workshop');
  const q = standingInput(params);
  if (place === undefined) return <StageSkeleton />;
  const w = waveOf(q);
  const n = q.n ?? 0;
  const m = harmonicRatio(q.L, q.f, q.v);
  const ms = Number.isFinite(m) ? fmtRatio(locale, m) : '—';
  const header = w
    ? `f = ${fmtQty(locale, q.f, 'Hz')}, v = ${fmtQty(locale, q.v, 'm/s')}, λ = ${fmtQty(locale, (2 * q.L) / n, 'm')}, n = ${String(n)}`
    : Lz(L(`Không có sóng dừng (2Lf/v = ${ms})`, `No standing wave (2Lf/v = ${ms})`));
  const drawn = drawnWave(q);
  const iron = weightScale(q.tension);
  const stretch = drawn ? stretchText(locale, riseScale(q), L('Độ cao', 'Height')) : null;
  return (
    <Bio3DView
      lesson="standingWave"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildStandingScene(kit, {
            q,
            // English "A" would read as the amplitude A (as in 2D).
            texts: {
              N: 'N',
              B: locale === 'vi' ? 'B' : 'AN',
              P: 'P',
              f: q.f > 0 && Number.isFinite(q.f) ? fmtQty(locale, q.f, 'Hz') : '—',
              F: q.fromTension ? `F = ${fmtQty(locale, q.tension, 'N')}` : null,
            },
            place,
            locale,
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, locale, place !== null]),
        label: Lz(L(`Sóng dừng trên dây: ${header}`, `Standing wave on a string: ${header}`)),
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
      caption={[
        ...(drawn ? [CAPTION, DRAWN] : [AT_REST]),
        ...(q.fromTension ? [] : [FREE_WEIGHTS]),
        ...(q.fromTension && iron > 1 ? [LARGER] : []),
        ...(q.fromTension && iron < 1 ? [SMALLER] : []),
        ...(sceneScale(q) === 1 ? [] : [SCALED]),
        ...(place ? [PHOTO] : []),
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
