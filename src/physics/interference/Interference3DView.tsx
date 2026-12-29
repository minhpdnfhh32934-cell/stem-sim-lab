/**
 * The 3D view of "Giao thoa sóng hai nguồn" (three.js side, loaded when the learner picks 3D): the
 * water surface at the engine's time (`sim.renderState`), the same parameters as the canvas.
 */
import { useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import { COARSE_PIXELS } from '@/ui/three/useThreeHost';
import { Subscripted } from '@/ui/Subscripted';
import { EYE, usePlace } from '../view3d/place';
import { stretchText } from '../wave/waveScale';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { interferenceView } from './draw';
import { MODE, interferenceInput, sourcesOf } from './engine';
import { beatFrequency } from './model';
import { CROWDED_SIZE, FAINT_SIZE, meshCells, riseScale, surfaceGrid } from './interference3d';
import { MAX_CELLS, MESH_CELLS, buildInterferenceScene } from './scene3d';

const CAPTION = L(
  'Khay sóng nước: hai viên bi dao động lên xuống, sóng của chúng gặp nhau; chỗ nước sáng đang nhô lên, chỗ sẫm đang lõm xuống.',
  'A ripple tank: two balls move up and down and their waves meet; light water is raised, dark water is lowered.',
);
/** One frequency: the pattern stands still, and lines mark it. */
const FRINGES = L(
  'Nét liền đỏ là vân cực đại (nước dao động mạnh nhất), nét đứt là vân cực tiểu (nước gần như đứng yên).',
  'The full red lines are the maxima (the water moves most), the dashed ones the minima (it is almost still).',
);
/** Sources closer than λ/2: no point has a path difference of half a wavelength, so no minimum. */
const MAXIMA = L(
  'Nét liền đỏ là vân cực đại (nước dao động mạnh nhất).',
  'The full red line is the maximum (the water moves most).',
);
/** What the lines mean, in sight without opening the caption. */
const KEY = L('đỏ: cực đại · nét đứt: cực tiểu', 'red: maxima · dashed: minima');
const KEY_MAXIMA = L('đỏ: cực đại', 'red: maximum');
const CROWDED = L(
  'Vân quá sít: phóng to hình để thấy các nét.',
  'The lines lie too close together here: zoom in to see them.',
);
const BEATS = L(
  'Hai nguồn khác tần số nên không có vân đứng yên: tại mỗi điểm, biên độ lúc lớn lúc nhỏ (phách).',
  'The two frequencies differ, so no line stands still: at each point the amplitude rises and falls (beats).',
);

/** What of the tank is illustration. */
const DRAWN = L(
  'Vẽ minh họa: vùng nước được thu hoặc phóng cho vừa khay, số trên thước là khoảng cách thật; mút ở mép hút sóng nên không có sóng phản xạ; độ đậm của vân sáng tối trên màn bên dưới chỉ là minh họa.',
  'Illustration: the water is shrunk or enlarged to fit the tray, and the rule reads the true distances; the foam at the edges swallows the waves, so none comes back; how strong the bright and dark bands on the screen below look is only an illustration.',
);
const PHOTO = L('Nền là ảnh chụp thật.', 'The background is a real photo.');

const TOO_FINE = L(
  'Bước sóng quá nhỏ so với khung nhìn: cần ít nhất 4 điểm trên mỗi bước sóng, nên mặt nước 3D để phẳng, không vẽ sóng. Các số không đổi; hãy xem hình 2D.',
  'The wavelength is too small for the view: it needs at least 4 points per wavelength, so the 3D water is left flat, without waves. The numbers do not change; see the 2D picture.',
);

/** The mesh is too coarse for these waves (`meshCells`): they are only shaded; balls and M still move. */
const FLAT = L(
  'Sóng ngắn so với lưới vẽ nên mặt nước được vẽ phẳng, sóng hiện bằng sáng tối. Các số không đổi.',
  'The waves are short for the drawn mesh, so the water is drawn flat and its waves show as light and dark. The numbers do not change.',
);
const HEIGHT = L('Độ cao', 'Height');
/** What still moves up and down over flat water. */
const HEIGHT_BALLS = L('Độ cao của hai viên bi', 'Height of the two balls');
const HEIGHT_BALLS_M = L('Độ cao của hai viên bi và M', 'Height of the two balls and M');

/** Not all of the water is flat: what the pixels can show is drawn (water.ts). */
const FAINT_WAVES = L(
  'Chỗ nào sóng quá sít so với điểm ảnh của màn hình thì chỗ đó không hiện sóng. Phóng to hình để thấy thêm sóng; các số không đổi.',
  'Where the waves lie too close together for the pixels of the screen, none are shown there. Zoom in to see more of them; the numbers do not change.',
);

export default function Interference3DView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const tier = usePerfStore(effectiveTier);
  const coarse = usePerfStore((s) => s.coarse);
  const place = usePlace('workshop');
  // Once for these numbers, not at every frame of a run.
  const { q, view, lambdaMin, tooFine, flat } = useMemo(() => {
    const q = interferenceInput(params);
    const view = interferenceView(params);
    const lambdaMin = Math.min(q.lambda1, q.lambda2);
    // The scene's own rule, for the tier the 3D view draws with.
    const tooFine = surfaceGrid(view, lambdaMin, MAX_CELLS[tier]) === null;
    const flat = !tooFine && meshCells(view, lambdaMin, MESH_CELLS[tier]) === null;
    return { q, view, lambdaMin, tooFine, flat };
  }, [params, tier]);
  if (place === undefined) return <StageSkeleton />;
  const S = riseScale(view, lambdaMin, q.a);
  const height = !flat ? HEIGHT : q.m ? HEIGHT_BALLS_M : HEIGHT_BALLS;
  // As the water decides (water.ts): one frequency, a pattern that stands still.
  const steady = q.f1 === q.f2;
  // It leaves out lines that would run into each other, and waves finer than the pixels.
  const size = ((coarse ? COARSE_PIXELS : 1) * lambdaMin) / (view.xMax - view.xMin);
  const minima = Math.abs(q.d) >= q.lambda1 * (0.5 - 1e-9);
  // Without minima there is one line only.
  const crowded = !tooFine && steady && minima && size < CROWDED_SIZE;
  const faint = !tooFine && size < FAINT_SIZE;
  const Q = (v: number, u: string) => fmtQty(locale, v, u);
  const header =
    q.mode === MODE.beats
      ? `f₁ = ${Q(q.f1, 'Hz')}, f₂ = ${Q(q.f2, 'Hz')}, f_b = ${Q(beatFrequency(q.f1, q.f2), 'Hz')}`
      : `f = ${Q(q.f1, 'Hz')}, v = ${Q(q.v, 'cm/s')}, λ = ${Q(q.lambda1, 'cm')}`;
  return (
    <Bio3DView
      lesson="interference"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildInterferenceScene(kit, {
            sources: sourcesOf(q),
            view,
            lambdaMin,
            m: q.m,
            crest: 2 * q.a * S,
            place,
            locale,
            texts: { S1: 'S₁', S2: 'S₂', M: 'M' },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, locale, place !== null]),
        label: Lz(
          L(
            `Khay sóng nước, hai nguồn giao thoa: ${header}`,
            `Ripple tank, two interfering sources: ${header}`,
          ),
        ),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: place ? [0.12, 0, 1] : [0.3, 0.75, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip mono">
            <Subscripted text={header} />
          </span>
          {!tooFine && (
            <span className="chem-chip chem-chip--approx">
              {S > 1
                ? Lz(
                    L(
                      `${height.vi} phóng đại ×${formatNumber(locale, S)}`,
                      `${height.en} exaggerated ×${formatNumber(locale, S)}`,
                    ),
                  )
                : (stretchText(locale, S, height) ??
                  Lz(L(`${height.vi} đúng tỉ lệ`, `${height.en} drawn to scale`)))}
            </span>
          )}
          {!tooFine && steady && !crowded && (
            <span className="chem-chip">{Lz(minima ? KEY : KEY_MAXIMA)}</span>
          )}
        </>
      }
      caption={[
        ...(tooFine ? [] : [CAPTION, !steady ? BEATS : minima ? FRINGES : MAXIMA]),
        ...(crowded ? [CROWDED] : []),
        DRAWN,
        ...(place ? [PHOTO] : []),
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
      bottom={
        (tooFine || flat || faint) && (
          <p className="chem-note" role="status">
            {(tooFine ? [TOO_FINE] : [...(flat ? [FLAT] : []), ...(faint ? [FAINT_WAVES] : [])])
              .map(Lz)
              .join(' ')}
          </p>
        )
      }
    />
  );
}
