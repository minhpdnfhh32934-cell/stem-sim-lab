/**
 * The 3D view of "Cảm ứng điện từ" (three.js side, loaded when shown): on the workshop's bench, a
 * coil between the poles of a magnet with its voltmeter, or a school generator. Fluxes and e.m.f.s
 * come from the model.
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { EYE, usePlace } from '../view3d/place';
import { L } from './card';
import { induction3d, type Induction3D } from './induction3d';
import { INDUCTION_VIEW, buildInductionScene } from './scene3d';
import { useInductionStore } from './store';

const POLES = L(
  'Cực N tô đỏ, cực S tô xanh như nam châm thí nghiệm, không phải màu của điện tích dương, âm.',
  'The north pole is painted red and the south pole blue, as on lab magnets; these colours do not mean positive or negative charge.',
);
const FLUX = L(
  'Màng vàng trong khung đậm theo |Φ|, mũi tên B dài theo độ lớn của B; kim vôn kế chỉ suất điện động trung bình trong lúc từ thông đang đổi. Khung dây và nam châm vẽ cùng một cỡ với mọi S, N.',
  'The yellow film in the coil is as strong as |Φ| and the B arrows as long as B; the voltmeter shows the mean e.m.f. while the flux is changing. The coil and the magnet are drawn the same size for every S and N.',
);
const ELECTRO = L(
  'B thay đổi nên vẽ nam châm điện (không vẽ nguồn nuôi).',
  'B changes, so the magnet is an electromagnet (its supply is not drawn).',
);
const TURNING = L(
  'Hình quay chậm lại; tay quay, khung dây và kim vôn kế đi theo góc ωt + α₀ và e(t) app tính, đèn sáng theo e². Khung dây và nam châm vẽ cùng một cỡ với mọi S, N, B.',
  'The machine is shown slowed down; the hand wheel, the coil and the pointer follow the angle ωt + α₀ and the e(t) the app computes, the lamp glows with e². The coil and the magnet are drawn the same size for every S, N and B.',
);
/** Above this frequency (Hz) the caption says that no hand turns such a machine. */
const BY_HAND = 5;
const DRIVEN = L(
  'Ở tần số này máy thật do động cơ hay tuabin kéo, không quay tay được.',
  'At this frequency a real machine is driven by an engine or a turbine, not by hand.',
);

export function Induction3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const s = useInductionStore();
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;
  const model = induction3d(s);
  const wb = (v: number) => `${sci(locale, v)} Wb`;
  const flux = s.tab === 'flux';
  const after = induction3d({ ...s, turn: 1 }).now.phi;
  const texts = {
    B: 'B',
    e: (m: Induction3D) => {
      const e = `e = ${sci(locale, m.emf)} V`;
      return flux ? Lz(L(`Trong Δt: ${e}`, `During Δt: ${e}`)) : e;
    },
    phases: ['e₁', 'e₂', 'e₃'],
    // n₂ and Φ₂ are the coil's once the change is over.
    now: (m: Induction3D) => {
      const k = flux && m.now.angle === s.alpha2 && m.now.phi === after ? '₂' : '';
      return { n: `n${k}`, phi: `Φ${k} = ${wb(m.now.phi)}` };
    },
    ...(model.before ? { before: { n: 'n₁', phi: `Φ₁ = ${wb(model.before.phi)}` } } : {}),
  };
  const label = Lz(
    flux
      ? L(
          `Khung dây trong từ trường: từ thông qua một vòng dây từ ${wb(model.before?.phi ?? 0)} đến ${wb(after)}; suất điện động cảm ứng trung bình ${sci(locale, model.emf)} V`,
          `Coil in a magnetic field: flux through one turn from ${wb(model.before?.phi ?? 0)} to ${wb(after)}; mean induced e.m.f. ${sci(locale, model.emf)} V`,
        )
      : L(
          `Khung dây quay trong từ trường: Φ = ${wb(model.now.phi)}, e = ${sci(locale, model.emf)} V`,
          `Coil turning in a magnetic field: Φ = ${wb(model.now.phi)}, e = ${sci(locale, model.emf)} V`,
        ),
  );
  const key = flux
    ? [s.tab, s.B1, s.B2, s.alpha1, s.alpha2, s.S, s.N, s.dt]
    : [s.tab, s.gB, s.gS, s.gN, s.f, s.alpha0, s.threePhase];
  const electro = flux && s.B1 !== s.B2;
  const caption = [
    ...(flux
      ? [FLUX, ...(electro ? [ELECTRO] : [])]
      : [TURNING, ...(s.f > BY_HAND ? [DRIVEN] : [])]),
    POLES,
  ];
  return (
    <Bio3DView
      lesson="induction"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildInductionScene(kit, {
            model,
            modelAt: (at) => induction3d({ ...s, ...(flux ? { turn: at } : { t: at }) }),
            texts,
            locale,
            electro,
            place,
          }),
        time: flux ? s.turn : s.t,
        buildKey: [...key, locale, place !== null].join('|'),
        label,
        viewDir: INDUCTION_VIEW,
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={caption.map((c) => Lz(c)).join(' ')}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
