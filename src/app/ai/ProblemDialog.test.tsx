import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDraft } from '@/ai/draft';
import { setTransportForTests, type LlmTransport } from '@/ai/transport';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { loadScene } from '@/physics/registry';
import golden from '../../../tests/golden/physics.json';
import { analyze, closeAnalyze, openManual, useAnalyzeStore } from './analyze';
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

  it.each([
    ['inclinedPlane', 'Vị trí ban đầu (tính từ chân dốc)', '-1'],
    ['torqueBalance', 'Khoảng cách từ trục tới vật bên trái', '-0,02'],
    ['torqueBalance', 'Khoảng cách từ trục tới vật bên phải', '-0,02'],
  ])('%s: "%s" typed as %s is refused, by its name', async (id, name, text) => {
    render(<ProblemDialog />);
    await act(() => openManual(id));
    await type(name, text);
    expect(screen.getByRole('alert')).toHaveTextContent(`${name} không được âm.`);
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

  it('a number the scene refuses (g = 0) is said in the scene’s own words', async () => {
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
    const said = 'Gia tốc trọng trường phải lớn hơn 0.';
    expect(screen.getByRole('alert')).toHaveTextContent(said);
    await type('Gia tốc trọng trường', '9,8');
    expect(screen.queryByText(said)).not.toBeInTheDocument();
    await confirm();
    expect(useSimStore.getState().params.g).toBeCloseTo(9.8, 12);
  });

  it('a value past the slider that the scene refuses is said once, and no more once corrected', async () => {
    const past = /vượt giới hạn thanh trượt/;
    const scene = await loadScene('inclinedPlane');
    const read = {
      quantities: [{ key: 'theta', value: 120, unit: 'deg', quote: 'góc 120°' }],
      questions: [],
      assumptions: [],
      unsupported_parts: [],
      clarifications: [],
    };
    const draft = buildDraft(scene, read, 'Vật trên mặt phẳng nghiêng góc 120°.', 9.81);
    expect(draft.issues.some((i) => i.kind === 'outOfRange')).toBe(true);
    render(<ProblemDialog />);
    act(() => {
      useAnalyzeStore.setState({ phase: 'review', mode: 'ai', draft, scene });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('phải nằm trong khoảng 0° – 89,9°');
    expect(screen.queryByText(past)).toBeNull();
    await type('Góc nghiêng', '30');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(past)).toBeNull();
  });

  it('a value past the slider that the scene takes is said to be used as given', async () => {
    await openCd01();
    expect(screen.getByText(/Tọa độ ban đầu của B: .*vẫn dùng đúng số này/)).toBeInTheDocument();
  });

  it('a value past the slider that the chosen setup hides is only said to be unused', async () => {
    const scene = await loadScene('uniformCircularMotion');
    const read = {
      quantities: [
        { key: 'v', value: 100, unit: 'm/s', quote: 'tốc độ 100 m/s' },
        { key: 'r', value: 8, unit: 'm', quote: 'bán kính 8 m' },
        { key: 'T', value: 120, unit: 's', quote: 'chu kì 120 s' },
      ],
      questions: [],
      assumptions: [],
      unsupported_parts: [],
      clarifications: [],
    };
    const text = 'Vệ tinh chuyển động tròn đều với tốc độ 100 m/s, bán kính 8 m, chu kì 120 s.';
    const draft = buildDraft(scene, read, text, 9.81);
    expect(draft.issues.some((i) => i.kind === 'outOfRange' && i.key === 'T')).toBe(true);
    render(<ProblemDialog />);
    act(() => {
      useAnalyzeStore.setState({ phase: 'review', mode: 'ai', draft, scene });
    });
    expect(screen.getByText(/Chu kì.*không dùng tới/)).toBeInTheDocument();
    expect(screen.queryByText(/Chu kì.*vẫn dùng đúng số này/)).toBeNull();
  });
});

describe('a problem that may be a cry for help', () => {
  const card = () => screen.queryByRole('region', { name: 'Nếu bạn đang không ổn' });
  afterEach(() => {
    useWorkspaceStore.setState({ problemText: '' });
    setTransportForTests(null);
  });

  it('it belongs to the problem that was submitted, not to what is in the box since', async () => {
    const offline = { chat: () => Promise.reject(new Error('offline')) };
    setTransportForTests(offline as unknown as LlmTransport);
    render(<ProblemDialog />);
    const [cry, plain] = ['em uống hết vỉ thuốc rồi', 'Một vật rơi tự do từ độ cao 20 m.'];
    for (const [submitted, typed] of [
      [cry, plain],
      [plain, cry],
    ] as const) {
      await act(() => analyze(submitted));
      act(() => {
        useWorkspaceStore.setState({ problemText: typed });
      });
      expect(card() !== null, submitted).toBe(submitted === cry);
    }
  });

  it('shows the support card above what was read; a plain problem and the manual mode do not', async () => {
    await openCd01();
    expect(card()).toBeNull();
    act(() => {
      useAnalyzeStore.setState({ submitted: 'em uống hết vỉ thuốc rồi' });
    });
    expect(card()).toHaveTextContent('096 306 1414');
    act(() => {
      useAnalyzeStore.setState({
        phase: 'unsupported',
        unsupported: { reason: '', parts: [] },
      } as never);
    });
    expect(card()).not.toBeNull();
    act(() => {
      useAnalyzeStore.setState({ phase: 'error', error: { code: 'network', detail: '' } });
    });
    expect(card()).not.toBeNull();
    act(() => {
      useAnalyzeStore.setState({ mode: 'manual' });
    });
    expect(card()).toBeNull();
  });
});
