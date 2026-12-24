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
import { useClockSpeed } from '@/modules/useClockSpeed';
import { sci } from '@/ui/sciNumber';
import { EYE, usePlace } from '../view3d/place';
import { inductionCaption } from './caption3d';
import { L } from './card';
import { inductionClock } from './clock';
import { induction3d, type Induction3D } from './induction3d';
import { INDUCTION_VIEW, buildInductionScene } from './scene3d';
import { useInductionStore } from './store';

/** cos 90° is 6·10⁻¹⁷ to a computer: what is that small beside its largest value is written 0. */
const clean = (v: number, most: number) => (Math.abs(v) <= 1e-12 * most ? 0 : v);

export function Induction3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const s = useInductionStore();
  const speed = useClockSpeed(inductionClock);
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;
  const model = induction3d(s);
  const flux = s.tab === 'flux';
  const most = flux ? Math.max(Math.abs(s.B1), Math.abs(s.B2)) * s.S : s.gB * s.gS;
  const wb = (v: number) => `${sci(locale, clean(v, most))} Wb`;
  const volts = (m: Induction3D) => `${sci(locale, clean(m.emf, m.peak))} V`;
  const after = induction3d({ ...s, turn: 1 }).now.phi;
  const texts = {
    B: 'B',
    e: (m: Induction3D) => {
      const e = volts(m);
      return flux ? Lz(L(`e trung bình trong Δt = ${e}`, `Mean e over Δt = ${e}`)) : `e = ${e}`;
    },
    phases: ['e₁', 'e₂', 'e₃'],
    // n₂ and Φ₂ are the coil's once the change is over; of three coils they are the first one's.
    now: (m: Induction3D) => {
      const k =
        flux && m.now.angle === s.alpha2 && m.now.phi === after
          ? '₂'
          : !flux && s.threePhase
            ? '₁'
            : '';
      return { n: `n${k}`, phi: `Φ${k} = ${wb(m.now.phi)}` };
    },
    ...(model.before ? { before: { n: 'n₁', phi: `Φ₁ = ${wb(model.before.phi)}` } } : {}),
  };
  const label = Lz(
    flux
      ? L(
          `Khung dây trong từ trường: từ thông qua một vòng dây từ ${wb(model.before?.phi ?? 0)} đến ${wb(after)}; suất điện động cảm ứng trung bình ${volts(model)}`,
          `Coil in a magnetic field: flux through one turn from ${wb(model.before?.phi ?? 0)} to ${wb(after)}; mean induced e.m.f. ${volts(model)}`,
        )
      : L(
          `Khung dây quay trong từ trường: Φ = ${wb(model.now.phi)}, e = ${volts(model)}`,
          `Coil turning in a magnetic field: Φ = ${wb(model.now.phi)}, e = ${volts(model)}`,
        ),
  );
  const key = flux
    ? [s.tab, s.B1, s.B2, s.alpha1, s.alpha2, s.S, s.N, s.dt]
    : [s.tab, s.gB, s.gS, s.gN, s.f, s.alpha0, s.threePhase];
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
            electro: flux && s.B1 !== s.B2,
            place,
          }),
        time: flux ? s.turn : s.t,
        buildKey: [...key, locale, place !== null].join('|'),
        label,
        viewDir: INDUCTION_VIEW,
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={inductionCaption(s, speed)
        .map((c) => Lz(c))
        .join(' ')}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
