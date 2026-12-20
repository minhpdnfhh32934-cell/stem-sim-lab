import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { freeFall } from '@/physics/projectile/scenes';
import type { ParamSource, PhysicsScene } from '@/physics/types';
import { SceneExplanation } from './SceneExplanation';
import { useSimStore } from './simStore';

const params = { ...freeFall.defaults, h0: 12, v0: 0 };

function mount(scene: PhysicsScene = freeFall, sources: Record<string, ParamSource> = {}) {
  useSimStore.setState({
    scene,
    requested: scene.id,
    lesson: scene.id,
    params,
    sources,
    validation: [],
    finished: false,
    intervened: false,
    problem: null,
  });
  return render(<SceneExplanation scene={scene} />);
}

async function finish(intervened = false) {
  await act(async () => {
    await Promise.resolve();
    useSimStore.setState({ finished: true, intervened });
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function resultCard() {
  return screen.getByRole('heading', { level: 2, name: 'Vì sao có kết quả này?' });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.motion;
  useSimStore.setState({
    scene: null,
    requested: null,
    lesson: null,
    params: {},
    sources: {},
    validation: [],
    finished: false,
    intervened: false,
    problem: null,
  });
  vi.useRealTimers();
});

describe('SceneExplanation', () => {
  it('appears at 5000 ms, not 4999 ms, with params and answers from solve()', async () => {
    mount();
    await finish();
    await advance(4999);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(document.querySelector('.scene-explanation')).toHaveAttribute('hidden');
    expect(document.querySelector('.scene-explanation')).not.toHaveAttribute('data-inset');
    await advance(1);

    expect(resultCard()).toBeTruthy();
    expect(document.querySelector('.scene-explanation')).not.toHaveAttribute('hidden');
    expect(document.querySelector('.scene-explanation')).toHaveAttribute('data-inset', 'right');
    const solution = freeFall.solve(params, 'vi');
    const sections = document.querySelectorAll('.scene-explanation__section');
    expect([...sections].map((section) => section.querySelector('h3')?.textContent)).toEqual([
      'Kết quả',
      'Vì sao',
      'Thông số đã dùng',
    ]);
    const answerValues = [...sections[0]!.querySelectorAll('dd')].map(
      (element) => element.textContent,
    );
    expect(answerValues).toEqual(solution.answers.map((answer) => fmtAnswer('vi', answer)));
    const paramItems = sections[2]!.querySelectorAll('.scene-explanation__param');
    expect(paramItems[0]?.textContent).toContain(fmtQty('vi', 12, 'm'));
    expect(sections[2]?.querySelector('.scene-explanation__defaults')?.textContent).toBe(
      'Giá trị mặc định',
    );
    const symbolDef = freeFall.params.find((def) => Boolean(def.symbol));
    const symbolLabel = symbolDef?.label;
    expect(document.querySelector('[role="math"]')).toHaveAttribute(
      'aria-label',
      typeof symbolLabel === 'string' ? symbolLabel : symbolLabel?.vi,
    );
    expect(sections[0]?.querySelector('dd .scene-explanation__value')?.textContent).toBe(
      fmtAnswer('vi', solution.answers[0]!),
    );
  });

  it('shows at most three answers from solve()', async () => {
    const solved = freeFall.solve(params, 'vi');
    const answers = Array.from({ length: 5 }, (_, index) => ({
      id: `answer-${index}`,
      label: { vi: `Đáp số ${index + 1}`, en: `Answer ${index + 1}` },
      value: index + 1,
      unit: 'm',
    }));
    const scene: PhysicsScene = {
      ...freeFall,
      solve: () => ({ ...solved, answers }),
    };
    mount(scene);
    await finish();
    await advance(5000);

    expect(
      document.querySelectorAll('.scene-explanation__results .scene-explanation__row'),
    ).toHaveLength(3);
    expect(screen.getByText('Đáp số 3')).toBeTruthy();
    expect(screen.queryByText('Đáp số 4')).toBeNull();
  });

  it('marks only default parameters when defaults and supplied values are mixed', async () => {
    const view = mount(freeFall, { h0: 'problem' });
    await finish();
    await advance(5000);
    expect(document.querySelector('.scene-explanation__defaults')).toBeNull();
    expect(document.querySelectorAll('.scene-explanation__default').length).toBeGreaterThan(0);

    const userSources = Object.fromEntries(
      freeFall.params.map((def) => [def.key, 'user']),
    ) as Record<string, ParamSource>;
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ sources: userSources });
    });
    expect(document.querySelectorAll('.scene-explanation__default')).toHaveLength(0);
    expect(document.querySelector('.scene-explanation__defaults')).toBeNull();
    view.unmount();
  });

  it('starts below measured stage controls and keeps its height above the caption', async () => {
    useSimStore.setState({
      scene: freeFall,
      requested: freeFall.id,
      lesson: freeFall.id,
      params,
      sources: {},
      validation: [],
      finished: false,
      intervened: false,
    });
    const view = render(
      <div className="stage">
        <div className="stage__hud" />
        <div className="bio3d__hud">
          <div data-inset="top" />
          <div data-inset="corner" />
        </div>
        <div className="bio3d__bottom" />
        <SceneExplanation scene={freeFall} />
      </div>,
    );
    const box = (top: number, right: number, bottom: number, left: number): DOMRect =>
      ({
        x: left,
        y: top,
        top,
        right,
        bottom,
        left,
        width: right - left,
        height: bottom - top,
      }) as DOMRect;
    const stage = view.container.querySelector('.stage') as HTMLElement;
    const stageHud = view.container.querySelector('.stage__hud') as HTMLElement;
    const topInset = view.container.querySelector('[data-inset="top"]') as HTMLElement;
    const cornerInset = view.container.querySelector('[data-inset="corner"]') as HTMLElement;
    const caption = view.container.querySelector('.bio3d__bottom') as HTMLElement;
    stage.style.setProperty('--space-3', '12px');
    stage.getBoundingClientRect = () => box(100, 800, 700, 0);
    stageHud.getBoundingClientRect = () => box(110, 800, 170, 0);
    topInset.getBoundingClientRect = () => box(108, 800, 180, 0);
    cornerInset.getBoundingClientRect = () => box(120, 790, 270, 740);
    caption.getBoundingClientRect = () => box(630, 800, 700, 0);

    await finish();
    await advance(5000);

    const card = view.container.querySelector('.scene-explanation') as HTMLElement;
    expect(card.style.top).toBe('182px');
    expect(card.style.bottom).toBe('82px');
    expect(card.style.maxHeight).toBe('336px');
  });

  it('uses a bottom inset sheet capped at 45% of a compact stage', async () => {
    useSimStore.setState({
      scene: freeFall,
      requested: freeFall.id,
      lesson: freeFall.id,
      params,
      sources: {},
      validation: [],
      finished: false,
      intervened: false,
    });
    const view = render(
      <div className="shell" data-compact>
        <div className="stage">
          <SceneExplanation scene={freeFall} />
        </div>
      </div>,
    );
    const stage = view.container.querySelector('.stage') as HTMLElement;
    const box = (top: number, right: number, bottom: number, left: number): DOMRect =>
      ({
        x: left,
        y: top,
        top,
        right,
        bottom,
        left,
        width: right - left,
        height: bottom - top,
      }) as DOMRect;
    stage.style.setProperty('--space-3', '12px');
    stage.getBoundingClientRect = () => box(100, 800, 500, 0);

    await finish();
    await advance(5000);

    const card = view.container.querySelector('.scene-explanation') as HTMLElement;
    expect(card).toHaveAttribute('data-inset', 'bottom');
    expect(card.style.maxHeight).toBe('180px');
  });

  it('hides on Reset and on a parameter change', async () => {
    const view = mount();
    await finish();
    await advance(5000);
    expect(resultCard()).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ finished: false });
    });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();

    await finish();
    await advance(5000);
    expect(resultCard()).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ params: { ...params, h0: 14 } });
    });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    view.unmount();
  });

  it('hides when another scene opens', async () => {
    const view = mount();
    await finish();
    await advance(5000);
    expect(resultCard()).toBeTruthy();

    const next: PhysicsScene = { ...freeFall, id: 'freeFallNext' };
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ scene: next, lesson: next.id, requested: next.id });
    });
    view.rerender(<SceneExplanation scene={next} />);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('keeps a dismissed card closed for that run, including after Escape', async () => {
    mount();
    await finish();
    await advance(5000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    await advance(10000);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('omits the entrance animation when reduced motion is selected', async () => {
    document.documentElement.dataset.motion = 'reduce';
    mount();
    await finish();
    await advance(5000);
    expect(resultCard().closest('.scene-explanation')?.className).toBe('scene-explanation');
  });

  it('starts with the intervention note when the run was changed by the learner', async () => {
    mount();
    await finish(true);
    await advance(5000);
    const card = resultCard().closest('.scene-explanation');
    expect(card?.querySelector('.scene-explanation__intervened')?.textContent).toContain(
      'Đã có can thiệp',
    );
  });

  it('solves only once it shows, not on every parameter change', async () => {
    const solve = vi.fn(freeFall.solve);
    mount({ ...freeFall, solve });
    act(() => {
      useSimStore.setState({ params: { ...params, h0: 13 } });
    });
    await finish();
    await advance(4999);
    expect(solve).not.toHaveBeenCalled();
    await advance(1);
    expect(solve).toHaveBeenCalled();
  });

  it("keeps a typed-in problem's steps behind the button (hints first)", async () => {
    mount();
    act(() => {
      useSimStore.setState({ problem: { text: 'Một vật rơi từ 12 m.', questions: [] } });
    });
    await finish();
    await advance(5000);
    expect(resultCard()).toBeTruthy();
    expect(document.querySelector('.scene-explanation .solution__steps')).toBeNull();
    expect(screen.getByRole('button', { name: 'Xem lời giải đầy đủ' })).toBeTruthy();
  });

  it('gives the reasons with their numbers: only steps that have a formula', async () => {
    mount();
    await finish();
    await advance(5000);
    const { steps } = freeFall.solve(params, 'vi');
    expect(steps.some((step) => !step.tex)).toBe(true);
    const shown = [...document.querySelectorAll('.scene-explanation .solution__steps li > p')];
    expect(shown.map((p) => p.textContent)).toEqual(
      steps
        .filter((step) => step.tex)
        .slice(0, 4)
        .map((step) => step.text.vi),
    );
  });

  it('tells the 2D stage how much of its right edge it covers, and 0 once it is gone', async () => {
    const onCover = vi.fn();
    mount().unmount();
    render(
      <div className="stage">
        <SceneExplanation scene={freeFall} onCover={onCover} />
      </div>,
    );
    const spies = [
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(808),
      vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(476),
      vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 0, 808, 385)),
    ];
    await finish();
    expect(onCover).not.toHaveBeenCalled();
    await advance(5000);
    expect(onCover).toHaveBeenLastCalledWith(332);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCover).toHaveBeenLastCalledWith(0);
    for (const spy of spies) spy.mockRestore();
  });

  it('never appears for endless scenes', async () => {
    const endless = { ...freeFall, id: 'periodicLesson', endless: true };
    mount(endless);
    await finish();
    await advance(10000);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});
