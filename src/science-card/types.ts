/**
 * Science Card types (MASTER_PROMPT §2.3). Every simulation publishes one of these;
 * the card is shown in the Inspector and in presentation mode.
 */
import type { LocalizedTex, LocalizedText, Source } from '@/core/data/dataset';

export type { LocalizedTex, LocalizedText, Source } from '@/core/data/dataset';

/**
 * - `exact`: matches the analytic solution within a stated tolerance (green).
 * - `approx`: numerical integration with an estimated error (yellow).
 * - `qualitative`: illustrates a concept only; numbers must not be read from it (blue).
 */
export type ConfidenceLevel = 'exact' | 'approx' | 'qualitative';

export const CONFIDENCE_LEVELS: readonly ConfidenceLevel[] = ['exact', 'approx', 'qualitative'];

/** Every scientific data item carries a review status; `pending` shows a warning badge. */
export type ReviewStatus = 'pending' | 'verified';

export interface EquationSpec {
  /** KaTeX source; `{ vi, en }` when its symbols differ by language (#258). */
  tex: LocalizedTex;
  label?: LocalizedText;
}

export interface ScienceCardData {
  title: LocalizedText;
  /** Model used, e.g. "chất điểm, bỏ qua lực cản không khí". */
  model: LocalizedText;
  equations: EquationSpec[];
  assumptions: LocalizedText[];
  /** Range where the model is valid, e.g. "θ₀ ≲ 10°". */
  validity?: LocalizedText;
  confidence: ConfidenceLevel;
  /** How the confidence was established (tolerance, method). */
  confidenceNote?: LocalizedText;
  /** Estimated relative error when `confidence === 'approx'`. */
  estimatedError?: number;
  /** Set when the user intervened (dragged/threw an object) — §2.5. */
  userIntervened: boolean;
  /**
   * Relative drift of the conserved energy the run measured, set only above `DRIFT_WARN`
   * (#205 C2): a long run's round-off is said on the card, never silent (§2.6).
   */
  energyDrift?: number;
  /** Numerical method, e.g. "Velocity Verlet, Δt = 1/240 s". */
  method?: LocalizedText;
  sources: Source[];
  /** Review status of the card and its data; a card without one counts as `pending`. */
  reviewStatus?: ReviewStatus;
}

/**
 * Applies the intervention rule (§2.5): once the user drags or throws an object the
 * analytic solution no longer applies, so an `exact` card becomes `approx`.
 */
/**
 * Relative energy drift above which a run says so on its card (#205 C2). The cards' checks hold
 * to 10⁻⁹ (pendulum: Dormand–Prince period check); RK4 runs measured 2–5·10⁻¹² over 10⁴ s.
 */
export const DRIFT_WARN = 1e-9;

/**
 * A measured energy drift above `DRIFT_WARN` is shown on the card: `exact` becomes `approx` and
 * the estimated error is at least the drift. Below it the card is unchanged.
 */
export function withDrift(card: ScienceCardData, drift: number): ScienceCardData {
  if (!(drift > DRIFT_WARN)) return card;
  return {
    ...card,
    energyDrift: drift,
    confidence: card.confidence === 'exact' ? 'approx' : card.confidence,
    estimatedError: Math.max(card.estimatedError ?? 0, drift),
  };
}

export function withIntervention(card: ScienceCardData, intervened: boolean): ScienceCardData {
  if (!intervened) return card;
  return {
    ...card,
    userIntervened: true,
    confidence: card.confidence === 'exact' ? 'approx' : card.confidence,
  };
}
