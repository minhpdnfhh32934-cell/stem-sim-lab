import { act, render, screen, waitFor, within } from '@testing-library/react';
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

const LEFT_ANGLE = 'Góc giữa dây trái và phương thẳng đứng';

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

/** Golden problem cd-01, "hai ô tô … cách nhau 120 km", read and waiting to be confirmed. */
const openCd01 = async () => {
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
};

describe('the confirmation table takes every number a simulation can run with', () => {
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
    await openCd01();
    // Correcting another number does not touch it either.
    await type('Vận tốc của A', '10');
    await confirm();
    expect(useSimStore.getState().params.xB).toBeCloseTo(120_000, 6);
    expect(useSimStore.getState().sources.xB).toBe('problem');
  });

  it.each([
    ['uniformMotion', 'Tọa độ ban đầu của B', '120000', 'xB', 120_000],
    ['collisions', 'Khối lượng vật 1', '0,01', 'm1', 0.01],
    ['stringTension', LEFT_ANGLE, '88', 'a1', (88 * Math.PI) / 180],
  ])('%s: "%s" typed as %s, past the slider, runs as typed', async (id, name, text, key, si) => {
    render(<ProblemDialog />);
    await act(() => openManual(id));
    await type(name, text);
    expect(screen.queryByText(/Mô phỏng chạy với/)).toBeNull();
    await confirm();
    expect(useSimStore.getState().params[key]).toBeCloseTo(si, 9);
    expect(useSimStore.getState().sources[key]).toBe('user');
    expect(useSimStore.getState().validation).toEqual([]);
  });

  it.each([
    // The angle many problems give is the one between the strings: 130° here gave T₁ = −97,75 N.
    ['stringTension', null, LEFT_ANGLE, '130', '0° – 89,9°'],
    ['pulley', 'm₁ trên dốc', 'Góc nghiêng', '120', '0° – 89,9°'],
    ['inclinedPlane', null, 'Góc nghiêng', '95', '0° – 89,9°'],
    ['workPower', null, 'Góc nghiêng của mặt phẳng', '300', '0° – 89,9°'],
    // The collision itself ran with 1 and 0,99.
    ['collisions', null, 'Hệ số phục hồi (1: đàn hồi, 0: mềm)', '1,5', '0 – 1'],
    ['collisions', 'Xiên (2D)', 'Độ lệch tâm (phần của r₁ + r₂)', '1,2', '−0,99 – 0,99'],
  ])('%s, %s: "%s" typed as %s is refused, by its name', async (id, choice, name, text, range) => {
    render(<ProblemDialog />);
    await act(() => openManual(id));
    if (choice) await userEvent.click(screen.getByRole('radio', { name: choice }));
    expect(screen.queryByRole('alert')).toBeNull();
    await type(name, text);
    const message = `${name} phải nằm trong khoảng ${range}.`;
    const said = within(screen.getByRole('alert')).getAllByRole('listitem');
    expect(said.map((li) => li.textContent)).toEqual([message]);
    // Run all the same: the stage says so too, and no answer is worked out.
    await confirm();
    expect(useSimStore.getState().validation.map((m) => m.vi)).toEqual([message]);
    expect(sim.currentCard()).toBeNull();
  });

  it("the problem's own number typed again is the same number", async () => {
    await openCd01();
    await type('Tọa độ ban đầu của B', '120000');
    await confirm();
    expect(useSimStore.getState().params.xB).toBeCloseTo(120_000, 6);
    expect(useSimStore.getState().sources.xB).toBe('user');
  });

  it("the arrow keys leave the problem's number alone", async () => {
    await openCd01();
    await userEvent.click(screen.getByRole('textbox', { name: 'Tọa độ ban đầu của B' }));
    await userEvent.keyboard('{ArrowUp}{ArrowDown}');
    await confirm();
    expect(useSimStore.getState().params.xB).toBeCloseTo(120_000, 6);
    expect(useSimStore.getState().sources.xB).toBe('problem');
  });

  it('a number of the problem that no simulation can take (g = 0) is named and stops the run', async () => {
    const scene = await loadScene('freeFall');
    const text = 'Thả vật từ độ cao h0 = 20 m, gia tốc trọng trường g = 0 m/s².';
    const quantities = [
      { key: 'h0', value: 20, unit: 'm', quote: 'h0 = 20 m' },
      { key: 'g', value: 0, unit: 'm/s^2', quote: 'g = 0 m/s²' },
    ];
    const read = {
      quantities,
      questions: [],
      assumptions: [],
      unsupported_parts: [],
      clarifications: [],
    };
    const draft = buildDraft(scene, read, text, 9.81);
    expect([draft.params.g, draft.sources.g]).toEqual([0, 'problem']);
    render(<ProblemDialog />);
    act(() => {
      useAnalyzeStore.setState({ phase: 'review', mode: 'ai', draft, scene });
    });
    expect(screen.getByText(/^Gia tốc trọng trường: mô phỏng không chạy được/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mô phỏng' })).toBeDisabled();
    await type('Gia tốc trọng trường', '9,8');
    await confirm();
    expect(useSimStore.getState().params.g).toBeCloseTo(9.8, 12);
  });
});
