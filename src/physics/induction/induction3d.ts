/**
 * What the 3D view of "Cảm ứng điện từ" draws (pure, no three.js; tested against the model): a
 * coil turning about the vertical axis in a uniform field B⃗ along ±x. Its normal n⃗ makes the
 * angle θ with +x (n⃗ = (cosθ, 0, −sinθ): +x turned by θ about y), so n⃗ · B⃗ · S is the model's
 * flux. Flux tab: the coil before (α₁, ghost) and on its way to α₂ (`turn`); generator tab: at time t,
 * θ = ωt + α₀ — the angle the 2D picture draws. What the instruments show is the model's too: the
 * mean e.m.f. while the change goes on and nothing at rest, or e(t) of each coil of the generator.
 */
import { averageEmf, flux, fluxAt, emfAt, omega, peakEmf, threePhaseAt } from './model';
import { between, generatorOf, type InductionState } from './store';

export type Vec3 = [number, number, number];

export interface Coil3D {
  /** Angle of n⃗ to +x (degrees). */
  angle: number;
  normal: Vec3;
  /** Flux through one turn (Wb), from the model. */
  phi: number;
}

export interface Induction3D {
  /** +1: B⃗ along +x; −1: along −x (a negative B). */
  fieldSign: 1 | -1;
  now: Coil3D;
  /** Flux tab: the coil before the change. */
  before: Coil3D | null;
  /** The e.m.f. (V): mean −NΔΦ/Δt (flux tab) or e(t) (generator tab), from the model. */
  emf: number;
  /** B in shares of the lesson's largest |B|, −1 … 1 (0 without a field). */
  fieldShare: number;
  /** |Φ| in shares of the largest |B|·S, 0 … 1. */
  fluxShare: number;
  /** What the voltmeters show now (V), one for each coil, and the largest they will show. */
  readings: readonly number[];
  peak: number;
  /** Generator tab: the angle of each coil from the first (degrees): e₂ leads by 120°, e₃ lags. */
  coils: readonly number[];
}

const ONE = [0] as const;
const THREE = [0, 120, -120] as const;

const rad = (deg: number) => (deg * Math.PI) / 180;

export function coilNormal(angleDeg: number): Vec3 {
  const a = rad(angleDeg);
  // Exact at multiples of 90° (the coil face-on or edge-on to B⃗).
  const c = (angleDeg - 90) % 180 === 0 ? 0 : Math.cos(a);
  const s = angleDeg % 180 === 0 ? 0 : Math.sin(a);
  return [c, 0, -s];
}

export function induction3d(s: InductionState): Induction3D {
  if (s.tab === 'flux') {
    const phi1 = flux(s.B1, s.S, s.alpha1);
    const phi2 = flux(s.B2, s.S, s.alpha2);
    const { B, alpha } = between(s);
    const most = Math.max(Math.abs(s.B1), Math.abs(s.B2));
    const phi = flux(B, s.S, alpha);
    const emf = averageEmf(s.N, phi1, phi2, s.dt);
    return {
      fieldSign: B < 0 ? -1 : 1,
      before: { angle: s.alpha1, normal: coilNormal(s.alpha1), phi: phi1 },
      now: { angle: alpha, normal: coilNormal(alpha), phi },
      emf,
      fieldShare: most > 0 ? B / most : 0,
      fluxShare: most > 0 ? Math.abs(phi) / (most * s.S) : 0,
      readings: [s.turn > 0 && s.turn < 1 ? emf : 0],
      peak: Math.abs(emf),
      coils: ONE,
    };
  }
  const g = generatorOf(s);
  const angle = ((omega(g) * s.t) / Math.PI) * 180 + g.alpha0;
  const phi = fluxAt(g, s.t);
  const emf = emfAt(g, s.t);
  return {
    fieldSign: 1,
    before: null,
    now: { angle, normal: coilNormal(angle), phi },
    emf,
    fieldShare: g.B > 0 ? 1 : 0,
    fluxShare: g.B > 0 ? Math.abs(phi) / (g.B * g.S) : 0,
    readings: s.threePhase ? threePhaseAt(g, s.t) : [emf],
    peak: peakEmf(g),
    coils: s.threePhase ? THREE : ONE,
  };
}
