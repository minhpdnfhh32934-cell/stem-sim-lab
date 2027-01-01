import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { L } from '../common';
import { EquilibriumBottom, EquilibriumPanel, EquilibriumStage } from './EquilibriumViews';
import { eqClock } from './eqClock';
import { EA_MAX_KJ, K_MAX, resetEq, systemOf, T_MAX, T_MIN, useEqStore } from './eqStore';
import { speciesOf, type Kinetics } from './equilibrium';
import { GasBottom } from './GasBottom';
import { gasClock } from './gasClock';
import { GASES, resetGas, useGasStore } from './gasStore';
import { GasPanel } from './GasPanel';
import { CollisionStage, MaxwellStage } from './views';

/** A number of a hand-edited file, inside the panel's range; `keep` when it is none. */
const num = (v: unknown, keep: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : keep;

const gasState = bindStore(useGasStore, ['gas', 'T', 'n', 'start', 'eaKJ', 'reversible'], (p) => {
  const cur = useGasStore.getState();
  useGasStore.setState({
    gas: GASES.find((g) => g === p.gas) ?? cur.gas,
    start: p.start === 'maxwell' || p.start === 'equal' ? p.start : cur.start,
    T: num(p.T, cur.T, 100, 1500),
    n: Math.round(num(p.n, cur.n, 50, 800)),
    eaKJ: num(p.eaKJ, cur.eaKJ, 0, 30),
    reversible: p.reversible ?? cur.reversible,
  });
  resetGas();
});

export const maxwellBoltzmann: ModuleView = {
  title: L('Phân bố Maxwell–Boltzmann', 'Maxwell–Boltzmann distribution'),
  Stage: MaxwellStage,
  Panel: GasPanel,
  Bottom: GasBottom,
  bottomTitle: L('Phân bố tốc độ', 'Speed distribution'),
  clock: gasClock,
  state: gasState,
};
export const collisionTheory: ModuleView = {
  title: L('Thuyết va chạm', 'Collision theory'),
  Stage: CollisionStage,
  Panel: GasPanel,
  Bottom: GasBottom,
  bottomTitle: L('Số hạt theo thời gian', 'Particles over time'),
  clock: gasClock,
  state: gasState,
};
export const chemicalEquilibrium: ModuleView = {
  title: L('Cân bằng hóa học', 'Chemical equilibrium'),
  Stage: EquilibriumStage,
  Panel: EquilibriumPanel,
  Bottom: EquilibriumBottom,
  bottomTitle: L('Nồng độ theo thời gian', 'Concentrations over time'),
  clock: eqClock,
  state: bindStore(useEqStore, ['systemId', 'kinetics', 'T', 'initial'], (p) => {
    // A hand-edited file (null or partial objects) is merged onto the current values field by
    // field, inside the panel's ranges (the energy diagram needs Eₐ ≥ 0).
    const st = useEqStore.getState();
    const cur = st.kinetics;
    const k: Partial<Record<keyof Kinetics, unknown>> = p.kinetics ?? {};
    const kinetics: Kinetics = {
      kf0: num(k.kf0, cur.kf0, 0, K_MAX),
      kr0: num(k.kr0, cur.kr0, 1e-6, K_MAX),
      eaf: num(k.eaf, cur.eaf, 0, EA_MAX_KJ * 1000),
      ear: num(k.ear, cur.ear, 0, EA_MAX_KJ * 1000),
      T0: cur.T0,
    };
    const { initial, ...rest } = p;
    const species = speciesOf(systemOf(p.systemId ?? st.systemId));
    resetEq({
      ...rest,
      kinetics,
      T: num(p.T, st.T, T_MIN, T_MAX),
      ...(initial
        ? {
            initial: Object.fromEntries(
              species.map((sp) => [sp, num(initial[sp], st.initial[sp] ?? 0, 0, K_MAX)]),
            ),
          }
        : {}),
    });
  }),
};
