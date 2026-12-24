import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDraft } from '@/ai/draft';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { loadScene } from '@/physics/registry';
import golden from '../../../tests/golden/physics.json';
import { closeAnalyze, openManual, useAnalyzeStore } from './analyze';
import { ProblemDialog } from './ProblemDialog';

const confirm = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Mô phỏng' }));
  await waitFor(() => {
    expect(useSimStore.getState().loading).toBe(false);
    expect(useWorkspaceStore.getState().hasSimulation).toBe(true);
  });
};

const type = async (name: string, text: string) => {
  const box = screen.getByRole('textbox', { name });
  await userEvent.clear(box);
  await userEvent.type(box, text);
};

afterEach(() => {
  closeAnalyze();
  sim.shutdown();
});

describe('the confirmation table keeps typed numbers inside the range of the slider', () => {
  it.each([
    ['springPendulum', 'Độ cứng lò xo', 'k', 1],
    ['simplePendulum', 'Chiều dài dây', 'L', 0.1],
    ['freeFall', 'Gia tốc trọng trường', 'g', 1],
  ])(
    '%s: 0 typed for "%s" runs with the smallest value, and says so',
    async (id, name, key, min) => {
      render(<ProblemDialog />);
      await act(() => openManual(id));
      await type(name, '0');
      expect(screen.getByText(/Mô phỏng chạy với/)).toBeInTheDocument();
      await confirm();
      expect(useSimStore.getState().params[key]).toBeCloseTo(min, 12);
      act(() => {
        sim.togglePlay();
        for (let i = 0; i < 30; i++) sim.tick(1 / 60);
      });
      expect(useSimStore.getState().error).toBeNull();
      expect(sim.latest?.t ?? 0).toBeGreaterThan(0.2);
    },
  );

  it('a number inside the range is taken as typed', async () => {
    render(<ProblemDialog />);
    await act(() => openManual('springPendulum'));
    await type('Độ cứng lò xo', '40');
    await confirm();
    expect(useSimStore.getState().params.k).toBe(40);
  });

  it('a number the problem gives stays, also beyond the slider (120 km apart)', async () => {
    const item = golden.items.find((i) => i.id === 'cd-01' && i.topic === 'uniformMotion');
    if (!item) throw new Error('no problem');
    const scene = await loadScene('uniformMotion');
    const draft = buildDraft(
      scene,
      {
        quantities: item.quantities,
        questions: [],
        assumptions: [],
        unsupported_parts: [],
        clarifications: [],
      },
      item.text,
      9.81,
    );
    render(<ProblemDialog />);
    act(() => {
      useAnalyzeStore.setState({ phase: 'review', mode: 'ai', draft, scene });
    });
    // Correcting another number does not touch it either.
    await type('Vận tốc của A', '10');
    await confirm();
    expect(useSimStore.getState().params.xB).toBeCloseTo(120_000, 6);
    expect(useSimStore.getState().sources.xB).toBe('problem');
  });
});
