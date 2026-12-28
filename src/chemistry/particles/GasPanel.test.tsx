import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { GasPanel } from './GasPanel';
import { gasRuntime, resetGas, useGasStore } from './gasStore';

const gas = useGasStore.getState();
const perf = usePerfStore.getState();
afterEach(() => {
  act(() => {
    useGasStore.setState(gas, true);
    usePerfStore.setState(perf, true);
    resetGas();
  });
});

describe('GasPanel particle count', () => {
  it('shows the simulated count after the quality drops, without restarting the run', () => {
    useGasStore.setState({ n: 800 });
    resetGas();
    usePerfStore.setState({ preference: 'low' });
    const running = gasRuntime.gas;
    render(<GasPanel />);
    const slider = screen.getByRole('slider', { name: 'Số hạt' });
    expect(gasRuntime.gas).toBe(running);
    expect(gasRuntime.gas?.n).toBe(800);
    expect(slider).toHaveValue('800');
    // Lowered by the learner, the count goes back under the tier's limit.
    fireEvent.change(slider, { target: { value: '200' } });
    expect(gasRuntime.gas?.n).toBe(200);
    expect(slider).toHaveAttribute('max', '300');
  });
});
