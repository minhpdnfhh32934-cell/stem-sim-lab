/**
 * How an aluminium electrolytic capacitor on the circuit bench is driven to fail (owner's request
 * 2026-12-11; pure, deterministic: no three.js, DOM or Rapier).
 *
 * Its dielectric is a film of aluminium oxide grown on the etched anode foil, about 1.4 nm thick
 * per volt it was formed at; the cathode foil carries only a natural film good for about a volt.
 * So it stands its voltage one way only, and only up to its rating:
 *
 * - reverse polarity: past about 1 V the wrong way round the cathode's thin film breaks down and a
 *   current flows; electrolysis gives off hydrogen and the anode's oxide is eaten away;
 * - over-voltage: past its surge voltage (about 1.15 × the rated voltage for low-voltage parts)
 *   the anode's oxide breaks down and conducts.
 *
 * Either way it then conducts (modelled as its item's `ohms`: a broken-down dielectric) and the
 * power it takes, V·I, heats its winding: the electrolyte boils, the pressure bulges the scored
 * vent in its top until it hisses open, then the can bursts. The heating is the bench's lumped
 * model (`circuitHeat.heatStep`); the thresholds are illustrative values (an electrolyte boiling a
 * little above 100 °C, the vent opening some tens of kelvin later), stated as such — not a
 * component-qualification model. Forward and within its rating it carries no current in the
 * board's steady state (its tiny leakage is neglected), as a charged capacitor does.
 */

/** The reverse voltage (V) an electrolytic capacitor withstands: the cathode foil's natural film. */
export const REVERSE_WITHSTAND = 1;
/** The surge voltage as a share of the rated voltage (IEC 60384-4, rated ≤ 315 V). */
export const SURGE_SHARE = 1.15;

/** Why a capacitor's dielectric gives way. */
export type CapacitorFault = 'reverse' | 'overvoltage';

/**
 * Whether `volts` (its + terminal to its −; negative: the wrong way round) breaks a capacitor rated
 * `rated` V down, and why; null while it stands it.
 */
export function capacitorFault(volts: number, rated: number): CapacitorFault | null {
  if (volts < -REVERSE_WITHSTAND) return 'reverse';
  if (rated > 0 && volts > rated * SURGE_SHARE) return 'overvoltage';
  return null;
}

/** The thresholds of a capacitor's heating (K over the room): the vent bulging, and bursting. */
export interface VentSpec {
  /** Rise at which the vent's scored top starts to bulge (the electrolyte boiling). */
  readonly smoke?: number | undefined;
  /** Rise at which the can bursts. */
  readonly fail?: number | undefined;
}

/** Where a capacitor's top bulges from (a share of its venting rise): the gas starts to build. */
export const BULGE_FROM = 0.6;

/**
 * How far the vent has bulged at rise `rise` (0 flat … 1 about to burst): from BULGE_FROM of its
 * venting rise, growing to 1 at its bursting rise; 0 without thresholds.
 */
export function ventBulge(spec: VentSpec, rise: number): number {
  const vent = spec.smoke;
  const burst = spec.fail;
  if (vent === undefined || burst === undefined || burst <= 0) return 0;
  const from = vent * BULGE_FROM;
  if (rise <= from) return 0;
  if (rise >= burst) return 1;
  return (rise - from) / (burst - from);
}

/** Whether the vent hisses at rise `rise`: open past its venting rise, before it bursts. */
export const venting = (spec: VentSpec, rise: number): boolean =>
  spec.smoke !== undefined && rise >= spec.smoke;
