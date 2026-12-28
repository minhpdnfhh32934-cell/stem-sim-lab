/**
 * The 3D view of "Thế năng điện. Điện thế" (three.js side, loaded when the learner picks 3D): the
 * same parameters as the canvas, the charge where the engine has it (`sim.renderState`), on a
 * laboratory bench.
 */
import { useMemo } from 'react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { LocalizedText } from '@/core/data/dataset';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import { formatEnlargementFactor } from '../view3d/captionFormat';
import { EYE, usePlace } from '../view3d/place';
import { PT } from './engine';
import { drawnPlates, potential3d } from './potential3d';
import { POTENTIAL_VIEW, buildPotentialScene } from './scene3d';
import { energyUnit } from './scenes';

const CAPTION = L(
  'Mỗi tấm mờ màu vàng là một mặt đẳng thế: mọi điểm trên đó có cùng điện thế V = E·y. Công A của lực điện chỉ phụ thuộc điện thế ở M và N, không phụ thuộc đường đi. Minh họa: khe giữa hai bản được phóng to, bề rộng bản, số đường sức, số dấu + và −, cỡ điện tích và độ dài mũi tên F.',
  'Each see-through amber sheet is an equipotential: every point on it has the same potential V = E·y. The work A of the electric force depends only on the potentials at M and N, not on the path. Illustration: the gap is drawn enlarged; the plate width, the number of field lines and of + and − signs, the size of the charge and the length of F are illustrations too.',
);

export default function Potential3DView() {
  const t = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('workshop');
  const model = useMemo(() => potential3d(params), [params]);
  const { k, ky } = useMemo(() => drawnPlates(model), [model]);
  if (place === undefined) return <StageSkeleton />;
  const V = (v: number) => fmtQty(locale, v, 'V', 4);
  const { U } = model.q;
  // Without a voltage neither plate is charged: they are called by their places.
  const plate = (sign: number, uncharged: LocalizedText) =>
    Lz(sign > 0 ? L('Bản (+)', '(+) plate') : sign < 0 ? L('Bản (−)', '(−) plate') : uncharged);
  const texts = {
    // The upper plate is at V = U, the lower one is the zero of potential.
    upper: `${plate(U, L('Bản trên', 'Upper plate'))}: V = ${V(U)}`,
    lower: `${plate(-U, L('Bản dưới', 'Lower plate'))}: V = 0`,
    E: `E = ${fmtQty(locale, model.E, 'V/m', 4)}`,
    d: `d = ${fmtQty(locale, model.q.d, 'cm', 4)}`,
    // A supply counts from its + socket to its − one: with U < 0 the leads are swapped.
    U: V(Math.abs(U)),
    planes: {
      M: `V_M = ${V(model.planes[0]?.V ?? 0)}`,
      N: `V_N = ${V(model.planes[1]?.V ?? 0)}`,
    },
    F: 'F',
  };
  const label = Lz(
    model.ok
      ? L(
          `Hai bản phẳng, mặt đẳng thế qua M (${texts.planes.M}) và qua N (${texts.planes.N})`,
          `Two plates, the equipotentials through M (${texts.planes.M}) and N (${texts.planes.N})`,
        )
      : L(`Hai bản phẳng: U = ${V(U)}, ${texts.d}`, `Two plates: U = ${V(U)}, ${texts.d}`),
  );
  // What the engine has computed where the charge is now (`frame` draws it again at every step).
  const state = sim.renderState;
  const energy = (k: number) => fmtQty(locale, state?.[k] ?? 0, energyUnit(model.q), 4);
  const photo = place !== null;
  // Points outside the plates: the stage shows the scene's own message over the empty apparatus.
  return (
    <Bio3DView
      lesson="electricPotential"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit: SceneKit) =>
          buildPotentialScene(kit, { model, texts, place, read: () => sim.renderState }),
        buildKey: JSON.stringify([params, locale, photo]),
        label,
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: POTENTIAL_VIEW,
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        model.ok && (
          <>
            <span className="chem-chip mono">{`V = ${V(state?.[PT.V] ?? 0)}`}</span>
            <span className="chem-chip mono">{`A = ${energy(PT.A)}`}</span>
            <span className="chem-chip mono">{`W = ${energy(PT.W)}`}</span>
          </>
        )
      }
      caption={[
        Lz(CAPTION),
        ...(ky > k * 1.05
          ? [
              Lz(
                L(
                  `Khe này hẹp so với bề ngang nên chiều cao được phóng to gấp ${formatEnlargementFactor(locale, ky / k)} lần bề ngang.`,
                  `This gap is thin beside its width, so heights are enlarged ${formatEnlargementFactor(locale, ky / k)} times more than widths.`,
                ),
              ),
            ]
          : []),
        ...(photo ? [t('sim3d.placeCaption.photo')] : []),
      ].join(' ')}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
