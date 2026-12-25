/**
 * What the 3D view of "Nội năng, nhiệt độ, nhiệt lượng" draws (pure, no three.js; tested against
 * the model): a sample of the substance as GRID³ particles at the time cursor τ. How many are
 * solid, liquid or gas comes from the model's `stateAt`: all solid while it heats as a solid, the
 * share `done` liquid while it melts, all liquid while it heats as a liquid, the share `done` gas
 * while it boils. How hard they jiggle grows with the temperature in kelvin (illustration).
 */
import { K_OFFSET, stateAt, type Stage, type StageKind } from './model';

export const GRID = 6;
export const COUNT = GRID * GRID * GRID;

/**
 * What the sample is doing, for its label: a stage of the model while the heater is on, the state
 * it stands in before that (τ = 0), or a change of state that is over.
 */
export type Doing = StageKind | 'solid' | 'liquid' | 'melted' | 'boiled';

export interface Phases {
  solid: number;
  liquid: number;
  gas: number;
  /** The model's stage at τ, °C at τ and the jiggle share T/T_max (kelvin). */
  kind: StageKind;
  doing: Doing;
  t: number;
  jiggle: number;
}

/**
 * The share `done` of the model, exactly 1 once the change of state is over: at the end of a stage
 * the model's division leaves some plans at 1 − 10⁻¹⁶, and nothing melts or boils there any more.
 */
export const shareDone = (done: number) => (done > 1 - 1e-12 ? 1 : done);

export function phasesAt(stages: readonly Stage[], tau: number): Phases {
  const now = stateAt(stages, tau);
  const n = (share: number) => Math.round(COUNT * share);
  const tMax = stages.reduce((most, s) => Math.max(most, s.from, s.to), -K_OFFSET) + K_OFFSET;
  const jiggle = (now.t + K_OFFSET) / tMax;
  const { kind } = now.stage;
  const over = shareDone(now.done) === 1;
  const at = { kind, t: now.t, jiggle };
  switch (kind) {
    case 'heatSolid':
      return { solid: COUNT, liquid: 0, gas: 0, doing: tau > 0 ? kind : 'solid', ...at };
    case 'melt':
      return {
        solid: COUNT - n(now.done),
        liquid: n(now.done),
        gas: 0,
        doing: over ? 'melted' : kind,
        ...at,
      };
    case 'heatLiquid':
      return { solid: 0, liquid: COUNT, gas: 0, doing: tau > 0 ? kind : 'liquid', ...at };
    case 'boil':
      return {
        solid: 0,
        liquid: COUNT - n(now.done),
        gas: n(now.done),
        doing: over ? 'boiled' : kind,
        ...at,
      };
  }
}
