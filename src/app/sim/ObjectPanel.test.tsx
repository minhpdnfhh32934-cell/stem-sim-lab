import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PulleyEngine } from '@/physics/pulley/engine';
import { pulley } from '@/physics/pulley/scenes';
import { ObjectPanel } from './ObjectPanel';
import { sim } from './runtime';
import { useSimStore } from './simStore';

afterEach(() => {
  sim.renderState = null;
  useSimStore.setState({ scene: null, selected: null, params: {} });
});

describe('ObjectPanel', () => {
  it('shows a dash for undefined held-block tension', () => {
    const engine = new PulleyEngine();
    engine.reset(pulley.defaults);
    engine.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
    sim.renderState = new Float64Array(engine.stateSize);
    engine.readState(sim.renderState);
    useSimStore.setState({ scene: pulley, selected: 'm1', params: pulley.defaults });

    render(<ObjectPanel />);

    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
