import { bindStore, combineBindings } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { L } from '../common';
import { elementClock } from '../periodic/clock';
import { ElementDetails } from '../periodic/ElementDetails';
import { restorePeriodic, usePeriodicStore } from '../periodic/store';
import { bohrClock } from './bohrClock';
import { MAX_N, useBohrStore } from './bohrStore';
import { orbitalById } from './hydrogen';
import { orbitalClock } from './orbitalClock';
import { showOrbital, stepN, useOrbitalStore } from './orbitalStore';
import { BohrPanel } from './BohrPanel';
import { BohrStage } from './BohrStage';
import { ConfigStage } from './ConfigStage';
import { OrbitalPanel } from './OrbitalPanel';
import { OrbitalStage } from './OrbitalStage';
import { RadialBottom } from './RadialBottom';
import { SpectrumBottom } from './SpectrumBottom';

export const electronConfiguration: ModuleView = {
  title: L('Cấu hình electron', 'Electron configuration'),
  Stage: ConfigStage,
  Panel: ElementDetails,
  state: bindStore(usePeriodicStore, ['selected'], restorePeriodic),
  clock: elementClock,
};

export const bohrModel: ModuleView = {
  title: L('Mô hình Bohr', 'Bohr model'),
  Stage: BohrStage,
  Panel: BohrPanel,
  Bottom: SpectrumBottom,
  bottomTitle: L('Phổ vạch của hydrogen', 'Hydrogen line spectrum'),
  clock: bohrClock,
  state: combineBindings({
    element: bindStore(usePeriodicStore, ['selected'], restorePeriodic),
    levels: bindStore(useBohrStore, ['nLower', 'nUpper'], (p) => {
      const { nLower, nUpper } = { ...useBohrStore.getState(), ...p };
      // A hand-edited file: only two levels of the panel's lists.
      if (![nLower, nUpper].every(Number.isInteger)) return;
      if (nLower >= 1 && nLower < nUpper && nUpper <= MAX_N) {
        useBohrStore.setState({ nLower, nUpper });
      }
    }),
  }),
};

export const orbitals: ModuleView = {
  title: L('Orbital nguyên tử hydrogen', 'Hydrogen orbitals'),
  Stage: OrbitalStage,
  Panel: OrbitalPanel,
  Bottom: RadialBottom,
  bottomTitle: L('Mật độ xác suất theo bán kính P(r)', 'Radial probability density P(r)'),
  state: bindStore(useOrbitalStore, ['n', 'orbital', 'mode'], (p) => {
    // A hand-edited file: `factorial(n)` never ends for a huge n, and an unknown orbital is s.
    const s = useOrbitalStore.getState();
    const n = p.n !== undefined && Number.isInteger(p.n) ? p.n : s.n;
    showOrbital({
      ...stepN(n, orbitalById(p.orbital ?? s.orbital).id, 0),
      mode: p.mode === 'psi' || p.mode === 'density' ? p.mode : s.mode,
    });
  }),
  clock: orbitalClock,
};
