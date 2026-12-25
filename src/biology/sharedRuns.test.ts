import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLvData } from './ecology/data';
import { lotkaVolterra } from './ecology/ecology';
import { useLv } from './ecology/store';
import { useDriftRuns } from './genetics/driftData';
import { driftRuns } from './genetics/population';
import { useDrift } from './genetics/store';
import { osmosisData, useOsmosis } from './transport/osmosisData';
import { useTransport } from './transport/store';
import { osmosisTrajectory } from './transport/transport';

// The real models, counted.
vi.mock('./genetics/population', async (importOriginal) => {
  const real = await importOriginal<typeof import('./genetics/population')>();
  return { ...real, driftRuns: vi.fn(real.driftRuns) };
});
vi.mock('./ecology/ecology', async (importOriginal) => {
  const real = await importOriginal<typeof import('./ecology/ecology')>();
  return { ...real, lotkaVolterra: vi.fn(real.lotkaVolterra) };
});
vi.mock('./transport/transport', async (importOriginal) => {
  const real = await importOriginal<typeof import('./transport/transport')>();
  return { ...real, osmosisTrajectory: vi.fn(real.osmosisTrajectory) };
});

beforeEach(() => {
  vi.clearAllMocks();
  useDrift.setState(useDrift.getInitialState());
  useLv.setState(useLv.getInitialState());
  useTransport.setState(useTransport.getInitialState());
});

/** The lesson's picture, chips and chart: three readers of the same run. */
const three = <T>(use: () => T) => renderHook(() => [use(), use(), use()]).result;

/** Every reader has the very same result. */
function shared<T>(readers: T[]): T {
  const [first] = readers;
  expect(new Set(readers).size).toBe(1);
  return first as T;
}

describe('one run per slider step, shared by the picture, the chips and the chart (#481)', () => {
  it('genetic drift', () => {
    const shown = three(useDriftRuns);
    vi.mocked(driftRuns).mockClear();
    for (const N of [51, 52, 53])
      act(() => {
        useDrift.setState({ N });
      });
    expect(driftRuns).toHaveBeenCalledTimes(3);
    const { p0, generations, runs, seed } = useDrift.getState();
    expect(shared(shown.current)).toEqual(driftRuns({ N: 53, p0, generations, runs, seed }));
  });

  it('predator and prey', () => {
    const shown = three(useLvData);
    vi.mocked(lotkaVolterra).mockClear();
    for (const alpha of [0.9, 1.05, 1.2])
      act(() => {
        useLv.setState({ alpha });
      });
    expect(lotkaVolterra).toHaveBeenCalledTimes(3);
    const { beta, delta, gamma, x0, y0, tEnd } = useLv.getState();
    const now = shared(shown.current);
    expect(now.p).toEqual({ alpha: 1.2, beta, delta, gamma });
    expect(now.traj).toEqual(lotkaVolterra(now.p, x0, y0, tEnd, 800));
  });

  it('osmosis', () => {
    const shown = three(useOsmosis);
    vi.mocked(osmosisTrajectory).mockClear();
    for (const c0 of [21, 22, 23])
      act(() => {
        useTransport.setState({ c0 });
      });
    expect(osmosisTrajectory).toHaveBeenCalledTimes(3);
    const { i, tC, h0 } = useTransport.getState();
    expect(shared(shown.current)).toEqual(osmosisData({ c0: 23, i, tC, h0 }));
  });
});
