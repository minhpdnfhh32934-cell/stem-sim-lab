import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useHapStore } from './store';
import { HapStage } from './views';

const DEFAULT_TEMPERATURE_C = useHapStore.getState().temperatureC;

afterEach(() => {
  act(() => {
    useHapStore.setState({
      tab: 'compare',
      elimination: '2-bromobutane',
      temperatureC: DEFAULT_TEMPERATURE_C,
    });
    useSettingsStore.setState({ locale: 'vi' });
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'clientHeight');
});

describe('alcohol series temperature labels', () => {
  it('draws the state words before the series points', () => {
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_, key) => {
          if (key === 'fillText') return (text: unknown) => calls.push(`text:${String(text)}`);
          if (key === 'arc') return () => calls.push('arc');
          if (key === 'measureText') return (text: string) => ({ width: text.length * 7 });
          return () => {};
        },
        set: () => true,
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    Object.defineProperty(HTMLCanvasElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => 500,
    });
    act(() => {
      useHapStore.setState({ tab: 'alcohols', temperatureC: 50 });
      useSettingsStore.setState({ locale: 'en' });
    });

    render(<HapStage />);

    const stateLabel = calls.indexOf('text:↑ not boiled');
    const firstPoint = calls.indexOf('arc');
    expect(stateLabel).toBeGreaterThanOrEqual(0);
    expect(firstPoint).toBeGreaterThan(stateLabel);
  });
});
