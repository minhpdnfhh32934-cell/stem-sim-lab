import { afterEach, describe, expect, it } from 'vitest';
import periodicTable from '../periodic/module';
import { usePeriodicStore } from '../periodic/store';
import { useBohrStore } from './bohrStore';
import { bohrModel, electronConfiguration, orbitals } from './modules';
import { useOrbitalStore } from './orbitalStore';

afterEach(() => {
  useOrbitalStore.setState({ n: 2, orbital: 'pz', mode: 'psi' });
  useBohrStore.setState({ nLower: 2, nUpper: 3 });
  usePeriodicStore.setState({ selected: 6, colorBy: 'category' });
});

describe('what a hand-edited file may put into the atom lessons', () => {
  it('orbitals: n within 1…6, a known orbital with l < n, a known mode', () => {
    orbitals.state?.set({ n: 1e9, orbital: 'nope', mode: 'x' });
    expect(useOrbitalStore.getState()).toEqual({ n: 6, orbital: 's', mode: 'psi', course: null });
    orbitals.state?.set({ n: Infinity });
    expect(useOrbitalStore.getState().n).toBe(6);
    orbitals.state?.set({ n: 2, orbital: 'dz2', mode: 'density' });
    expect(useOrbitalStore.getState()).toMatchObject({ n: 2, orbital: 's', mode: 'density' });
    orbitals.state?.set({ n: 3, orbital: 'dz2', mode: 'psi' });
    expect(useOrbitalStore.getState()).toMatchObject({ n: 3, orbital: 'dz2', mode: 'psi' });
  });

  it('Bohr model: two levels of the list, the lower one below', () => {
    for (const levels of [
      { nLower: 0, nUpper: 3 },
      { nLower: 3, nUpper: 3 },
      { nLower: 1, nUpper: 1e9 },
      { nLower: 1.5, nUpper: 4 },
    ]) {
      bohrModel.state?.set({ levels });
      expect(useBohrStore.getState()).toMatchObject({ nLower: 2, nUpper: 3 });
    }
    bohrModel.state?.set({ element: { selected: 1 }, levels: { nLower: 1, nUpper: 7 } });
    expect(useBohrStore.getState()).toMatchObject({ nLower: 1, nUpper: 7 });
    expect(usePeriodicStore.getState().selected).toBe(1);
  });

  it('periodic table: known elements and colourings only', () => {
    periodicTable.state?.set({ colorBy: 'constructor', selected: 999 });
    expect(usePeriodicStore.getState()).toMatchObject({ colorBy: 'category', selected: 6 });
    electronConfiguration.state?.set({ selected: 26.5 });
    expect(usePeriodicStore.getState().selected).toBe(6);
    periodicTable.state?.set({ colorBy: 'radius', selected: 118 });
    expect(usePeriodicStore.getState()).toMatchObject({ colorBy: 'radius', selected: 118 });
    periodicTable.state?.set({ colorBy: 'block' });
    expect(usePeriodicStore.getState()).toMatchObject({ colorBy: 'block', selected: 118 });
  });
});
