import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unitCell } from './crystal/lattice';
import { CrystalViewer } from './crystal/CrystalViewer';
import { MOLECULES } from './data/molecules';
import { REACTIONS } from './data/reactions';
import { MoleculeViewer } from './molecule/MoleculeViewer';
import { MechanismViewer } from './reaction/MechanismViewer';

/** What each viewer did with its renderer, in order (jsdom has no WebGL). */
const calls = vi.hoisted(() => [] as string[]);
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    domElement = document.createElement('canvas');
    outputColorSpace = '';
    toneMapping = 0;
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {
      calls.push('dispose');
    }
    forceContextLoss() {
      calls.push('forceContextLoss');
    }
  }
  return { ...three, WebGLRenderer: FakeRenderer };
});

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

afterEach(() => {
  calls.length = 0;
});

const molecule = MOLECULES[0];
const mechanism = REACTIONS.find((r) => r.mechanism)?.mechanism;

const viewers: [string, () => ReactElement][] = [
  [
    'MoleculeViewer',
    () =>
      molecule ? (
        <MoleculeViewer
          molecule={molecule}
          lonePairs={false}
          labels={false}
          dipole={false}
          selectedAtoms={[]}
          selectedBond={null}
          ariaLabel="m"
        />
      ) : (
        <div />
      ),
  ],
  [
    'CrystalViewer',
    () => <CrystalViewer cell={unitCell('nacl')} shown={27} cut={1} label="c" onFail={() => {}} />,
  ],
  [
    'MechanismViewer',
    () =>
      mechanism ? (
        <MechanismViewer
          mechanism={mechanism}
          t={0}
          showArrows={false}
          labels={false}
          ariaLabel="r"
        />
      ) : (
        <div />
      ),
  ],
];

describe('chemistry 3D viewers hand their WebGL context back (#402)', () => {
  it.each(viewers)(
    '%s: dispose, then force the context loss, when it is rebuilt or closed',
    (_, el) => {
      expect(molecule).toBeDefined();
      expect(mechanism).toBeDefined();
      const { unmount } = render(el());
      expect(calls).toEqual([]);
      unmount();
      expect(calls).toEqual(['dispose', 'forceContextLoss']);
    },
  );

  it('a molecule keeps its canvas when atoms are picked or another molecule opens (#481)', () => {
    const [first, second] = MOLECULES;
    const el = (m: typeof first, picked: number[]) =>
      m ? (
        <MoleculeViewer
          molecule={m}
          lonePairs
          labels
          dipole
          selectedAtoms={picked}
          selectedBond={null}
          ariaLabel="m"
        />
      ) : (
        <div />
      );
    const { container, rerender, unmount } = render(el(first, []));
    const canvas = container.querySelector('canvas');
    const names = () =>
      [...container.querySelectorAll('.mol-viewer__label')].map((e) => e.textContent).length;
    expect(names()).toBe(first?.atoms.length);
    rerender(el(first, [0, 1]));
    rerender(el(second, []));
    expect(names()).toBe(second?.atoms.length);
    expect(container.querySelector('canvas')).toBe(canvas);
    expect(calls).toEqual([]);
    unmount();
    expect(calls).toEqual(['dispose', 'forceContextLoss']);
  });

  it('a rebuild (another crystal) releases the old context first', () => {
    const { rerender } = render(
      <CrystalViewer cell={unitCell('nacl')} shown={27} cut={1} label="c" onFail={() => {}} />,
    );
    rerender(
      <CrystalViewer cell={unitCell('fcc')} shown={14} cut={1} label="c" onFail={() => {}} />,
    );
    expect(calls).toEqual(['dispose', 'forceContextLoss']);
  });
});
