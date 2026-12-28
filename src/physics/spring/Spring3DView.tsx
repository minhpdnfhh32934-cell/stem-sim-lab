/**
 * The 3D view of "Con lắc lò xo" (three.js side, loaded when the learner picks 3D), in the
 * workshop: the lesson's own parameters and orientation (`useSimStore`), the body where the engine is.
 */
import { useMemo } from 'react';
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
import { SP, springInput } from './engine';
import { buildSpringScene } from './scene3d';
import { shortestOf, spring3d, swingOf } from './spring3d';

const CAPTION = {
  horizontal: L(
    'Vật trượt trên đệm khí quanh vị trí cân bằng O; kim đỏ chỉ li độ x do app tính. Mũi tên xanh dương: vận tốc v; xanh lục: lực đàn hồi, luôn hướng về O. Cỡ vật, số vòng lò xo và độ dài mũi tên là minh họa.',
    'The glider moves on an air track about the equilibrium O; the red needle shows the displacement x the app computes. Blue arrow: the velocity v; green: the spring force, always towards O. The size of the glider, the number of coils and the arrow lengths are illustrations.',
  ),
  vertical: L(
    'Vật treo chuyển động quanh vị trí cân bằng (VTCB); kim đỏ chỉ li độ x do app tính. Mũi tên xanh dương: vận tốc v; xanh lục: trọng lực P và lực đàn hồi, vẽ cùng tỉ lệ. Cỡ vật, số vòng lò xo và độ dài mũi tên là minh họa.',
    'The hanging weight moves about the equilibrium; the red needle shows the displacement x the app computes. Blue arrow: the velocity v; green: the weight and the spring force, on one scale. The size of the weight, the number of coils and the arrow lengths are illustrations.',
  ),
  drag: L('Lực cản −bv có trong phép tính nhưng không vẽ.', 'The drag −bv is computed, not drawn.'),
  tight: L(
    'Nén một đoạn bằng li độ lớn nhất thì các vòng lò xo trong hình chạm nhau; lò xo thật có nén được tới đó hay không còn tùy cỡ dây và số vòng của nó.',
    'Squeezed by the largest displacement, the coils as drawn would touch; whether a real spring goes that far depends on its wire and its number of turns.',
  ),
  pressed: L(
    'Có lúc lò xo bị nén hết cả chiều dài: lò xo thật không nén được như vậy, mô hình chỉ theo định luật Hooke.',
    'At times the spring is squeezed to no length at all: no real spring goes that far, the model only follows Hooke’s law.',
  ),
};
/** A picture drawn smaller than life says so; the printed scale keeps the real lengths. */
const drawnSmaller = (ratio: number) =>
  L(
    `Hình vẽ thu nhỏ 1 : ${String(ratio)}; số trên thước là độ dài thật.`,
    `The picture is drawn 1 : ${String(ratio)}; the numbers on the scale are the real lengths.`,
  );

export default function Spring3DView() {
  const t = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const intervened = useSimStore((s) => s.intervened);
  const place = usePlace('workshop');
  // Read once a run: only the 2D picture can drag the body, and this view is then opened anew. A
  // new run starts untouched, with the swing of its own values.
  const dragged = useMemo(() => {
    if (!intervened) return null;
    const input = springInput(params);
    const states = [
      ...sim.history.states,
      // Not `renderState`: after a restart it is still the old run's until the first frame.
      ...(sim.latest ? [sim.latest.curr] : []),
    ];
    return { swing: swingOf(input, states), shortest: shortestOf(input, states) };
  }, [params, intervened]);
  // Looks for the shortest length of the spring through 400 moments: not at every frame.
  const { far, ratio, tight, pressed } = useMemo(
    () => spring3d(springInput(params), dragged?.swing, dragged?.shortest),
    [params, dragged],
  );
  if (place === undefined) return <StageSkeleton />;
  const q = springInput(params);
  const photo = place !== null;
  const swing = dragged?.swing;
  const S = sym(locale);
  const header = `k = ${fmtQty(locale, q.k, 'N/m')}, m = ${fmtQty(locale, q.m, 'kg')}`;
  const x = sim.renderState?.[SP.x] ?? q.x0;
  return (
    <Bio3DView
      lesson="springPendulum"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildSpringScene(kit, {
            q,
            ...(swing === undefined ? {} : { swing }),
            place,
            locale,
            texts: {
              m: fmtQty(locale, q.m, 'kg'),
              v: 'v',
              F: plain(S.springForce),
              P: plain(S.weight),
              O: 'O',
              eq: Lz(L('VTCB', 'equilibrium')),
              l0: Lz(L('lò xo không biến dạng', 'spring unstretched')),
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, far, locale, photo]),
        label: Lz(
          L(`Con lắc lò xo trong 3D: ${header}`, `Spring–mass oscillator in 3D: ${header}`),
        ),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: q.vertical ? [0.2, 0, 1] : [0.1, 0, 1],
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip chem-chip--inputs mono">{header}</span>
          <span className="chem-chip mono">x = {fmtQty(locale, x, 'cm', 3)}</span>
        </>
      }
      caption={[
        Lz(q.vertical ? CAPTION.vertical : CAPTION.horizontal),
        ...(ratio > 1 ? [Lz(drawnSmaller(ratio))] : []),
        ...(pressed ? [Lz(CAPTION.pressed)] : tight ? [Lz(CAPTION.tight)] : []),
        ...(q.b > 0 ? [Lz(CAPTION.drag)] : []),
        ...(photo ? [t('sim3d.placeCaption.photo')] : []),
      ].join(' ')}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
