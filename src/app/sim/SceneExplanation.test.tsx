import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { freeFall, obliqueProjectile } from '@/physics/projectile/scenes';
import type { ParamSource, PhysicsScene } from '@/physics/types';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { SceneExplanation } from './SceneExplanation';
import { useSimStore } from './simStore';

const params = { ...freeFall.defaults, h0: 12, v0: 0 };

function mount(
  scene: PhysicsScene = freeFall,
  sources: Record<string, ParamSource> = {},
  compact = false,
) {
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
  const view = render(
    <div className="shell" {...(compact ? { 'data-compact': '' } : {})}>
      <div className="stage">
        <SceneExplanation scene={scene} />
      </div>
    </div>,
  );
  if (compact) {
    const stage = view.container.querySelector('.stage') as HTMLElement;
    stage.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    vi.spyOn(stage, 'clientHeight', 'get').mockReturnValue(800);
  }
  return view;
}

/** Whether the line or the card is over the picture. */
const explained = () => !document.querySelector('.scene-explanation')?.hasAttribute('hidden');

/** Five seconds after the end, the line; then the card behind its button. */
async function askWhy() {
  await advance(5000);
  fireEvent.click(screen.getByRole('button', { name: 'Vì sao?' }));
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
  it('says the main result in one line at 5000 ms, not 4999 ms', async () => {
    mount();
    await finish();
    await advance(4999);
    const card = document.querySelector('.scene-explanation');
    expect(card).toHaveAttribute('hidden');
    expect(card).not.toHaveAttribute('data-inset');
    await advance(1);

    expect(card).not.toHaveAttribute('hidden');
    // It covers no part of the picture, so neither the 2D nor the 3D view is framed again.
    expect(card).not.toHaveAttribute('data-inset');
    const main = freeFall.solve(params, 'vi').answers[0]!;
    expect(card?.querySelector('.scene-explanation__value')?.textContent).toBe(
      fmtAnswer('vi', main, 3),
    );
    // Nothing else over the picture until the learner asks.
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(card?.querySelectorAll('.scene-explanation__section')).toHaveLength(0);
  });

  it('a result of a thousand or more keeps its whole number (1304 J, never 1300 J)', async () => {
    const solve = vi.spyOn(freeFall, 'solve').mockReturnValue({
      answers: [{ id: 'A', label: { vi: 'Công', en: 'Work' }, value: 1304.26, unit: 'J' }],
      steps: [],
    });
    mount();
    await finish();
    await advance(5000);
    expect(document.querySelector('.scene-explanation__value')?.textContent).toBe('1.304 J');
    solve.mockRestore();
  });

  it('opens the card with the answers and the reasons, and takes the keyboard along', async () => {
    mount();
    await finish();
    await askWhy();
    expect(resultCard()).toBeTruthy();
    const card = document.querySelector('.scene-explanation');
    expect(card).toHaveAttribute('data-inset', 'right');
    expect(document.activeElement).toBe(card?.querySelector('.scene-explanation__close'));
    const sections = document.querySelectorAll('.scene-explanation__section');
    // The parameters stand in the Inspector beside it.
    expect([...sections].map((section) => section.querySelector('h3')?.textContent)).toEqual([
      'Kết quả',
      'Vì sao',
    ]);
    expect([...sections[0]!.querySelectorAll('dd')].map((e) => e.textContent)).toEqual(
      freeFall.solve(params, 'vi').answers.map((answer) => fmtAnswer('vi', answer)),
    );
  });

  it('gives the answer the lesson is about, not the first one of the solution', async () => {
    mount({
      ...freeFall,
      id: 'obliqueProjectile',
      solve: obliqueProjectile.solve,
      defaults: obliqueProjectile.defaults,
      params: obliqueProjectile.params,
    });
    act(() => {
      useSimStore.setState({ params: obliqueProjectile.defaults });
    });
    await finish();
    await advance(5000);
    expect(document.querySelector('.scene-explanation__summary')?.textContent).toMatch(
      /^Tầm xa lớn nhất khi ném ở góc: 45°/,
    );
  });

  it('lists the parameters where the Inspector is a drawer', async () => {
    mount(freeFall, {}, true);
    await finish();
    await askWhy();
    const section = document.querySelector('.scene-explanation__params');
    const paramItems = section!.querySelectorAll('.scene-explanation__param');
    expect(paramItems[0]?.textContent).toContain(fmtQty('vi', 12, 'm'));
    expect(section?.querySelector('.scene-explanation__defaults')?.textContent).toBe(
      'Giá trị mặc định',
    );
    const symbolLabel = freeFall.params.find((def) => Boolean(def.symbol))?.label;
    expect(document.querySelector('[role="math"]')).toHaveAttribute(
      'aria-label',
      typeof symbolLabel === 'string' ? symbolLabel : symbolLabel?.vi,
    );
  });

  it("goes straight to the solution on a phone's low stage", async () => {
    mount(freeFall, {}, true);
    const stage = document.querySelector('.stage') as HTMLElement;
    vi.spyOn(stage, 'clientHeight', 'get').mockReturnValue(260);
    await finish();
    await askWhy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(useLayoutStore.getState().bottomTab).toBe('solution');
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
    await askWhy();

    expect(
      document.querySelectorAll('.scene-explanation__results .scene-explanation__row'),
    ).toHaveLength(3);
    expect(screen.getByText('Đáp số 3')).toBeTruthy();
    expect(screen.queryByText('Đáp số 4')).toBeNull();
  });

  it('marks only default parameters when defaults and supplied values are mixed', async () => {
    const view = mount(freeFall, { h0: 'problem' }, true);
    await finish();
    await askWhy();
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
    await askWhy();

    const card = view.container.querySelector('.scene-explanation') as HTMLElement;
    expect(card.style.top).toBe('182px');
    expect(card.style.bottom).toBe('82px');
    expect(card.style.maxHeight).toBe('336px');
  });

  it('does not count lower-half controls as top controls in a short landscape stage', async () => {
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
        <div className="stage__view-switch" />
        <SceneExplanation scene={freeFall} />
      </div>,
    );
    const stage = view.container.querySelector('.stage') as HTMLElement;
    const switcher = view.container.querySelector('.stage__view-switch') as HTMLElement;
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
    stage.getBoundingClientRect = () => box(0, 748, 360, 0);
    switcher.getBoundingClientRect = () => box(286, 748, 350, 0);

    await finish();
    await askWhy();

    const card = view.container.querySelector('.scene-explanation') as HTMLElement;
    expect(card.style.top).toBe('0px');
    expect(Number.parseFloat(card.style.maxHeight)).toBeGreaterThanOrEqual(120);
  });

  it('uses a bottom inset sheet capped at 45% of a compact stage', async () => {
    const onCover = vi.fn();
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
          <SceneExplanation scene={freeFall} onCover={onCover} />
        </div>
      </div>,
    );
    const stage = view.container.querySelector('.stage') as HTMLElement;
    const card = view.container.querySelector('.scene-explanation') as HTMLElement;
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
    vi.spyOn(stage, 'clientHeight', 'get').mockReturnValue(420);
    card.getBoundingClientRect = () => box(320, 800, 488, 0);

    await finish();
    await askWhy();

    expect(card).toHaveAttribute('data-inset', 'bottom');
    expect(card.style.top).toBe('auto');
    expect(card.style.bottom).toBe('12px');
    expect(card.style.maxHeight).toBe('180px');
    expect(onCover).toHaveBeenLastCalledWith({ right: 0, bottom: 168 });
    stage.getBoundingClientRect = () => box(100, 800, 900, 0);
    fireEvent(window, new Event('resize'));
    expect(card.style.maxHeight).toBe('360px');
    // The long caption goes away with the 3D view: the card comes back down.
    const caption = document.createElement('div');
    caption.className = 'bio3d__bottom';
    caption.getBoundingClientRect = () => box(660, 800, 888, 0);
    stage.append(caption);
    fireEvent(window, new Event('resize'));
    expect(card.style.bottom).toBe('252px');
    caption.remove();
    fireEvent(window, new Event('resize'));
    expect(card.style.bottom).toBe('12px');
  });

  it('hides on Reset and on a parameter change', async () => {
    const view = mount();
    await finish();
    await advance(5000);
    expect(explained()).toBe(true);
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ finished: false });
    });
    expect(explained()).toBe(false);

    await finish();
    await advance(5000);
    expect(explained()).toBe(true);
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ params: { ...params, h0: 14 } });
    });
    expect(explained()).toBe(false);
    view.unmount();
  });

  it('hides when another scene opens', async () => {
    const view = mount();
    await finish();
    await advance(5000);
    expect(explained()).toBe(true);

    const next: PhysicsScene = { ...freeFall, id: 'freeFallNext' };
    await act(async () => {
      await Promise.resolve();
      useSimStore.setState({ scene: next, lesson: next.id, requested: next.id });
    });
    view.rerender(<SceneExplanation scene={next} />);
    expect(explained()).toBe(false);
  });

  it('keeps a dismissed card closed for that run, including after Escape', async () => {
    mount();
    await finish();
    await advance(5000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(explained()).toBe(false);
    await advance(10000);
    expect(explained()).toBe(false);
  });

  it('hides while scrubbing and starts a new delay after playback returns to the live end', async () => {
    mount();
    await finish();
    await advance(2500);
    act(() => {
      useSimStore.setState({ scrubTime: 1 });
    });
    await advance(3000);
    expect(explained()).toBe(false);

    act(() => {
      useSimStore.setState({ scrubTime: null, finished: false });
    });
    await finish();
    await advance(4999);
    expect(explained()).toBe(false);
    await advance(1);
    expect(explained()).toBe(true);
  });

  it.each([
    ['an open dialog', '<dialog open></dialog>'],
    ['a back-close overlay', '<div data-back-close></div>'],
    ['a compact drawer', '<div class="shell__drawer"></div>'],
    ['an open menu', '<div class="file-menu"><div role="menu"></div></div>'],
    ['presentation mode', '<div data-presentation></div>'],
    ['a hover tooltip', '<div role="tooltip" popover="manual"></div>'],
  ])('leaves the card open while %s claims Escape', async (_name, markup) => {
    mount();
    await finish();
    await advance(5000);
    const gate = document.createElement('div');
    gate.innerHTML = markup;
    document.body.append(gate);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(explained()).toBe(true);
    gate.remove();
  });

  it('respects an Escape event already claimed during capture', async () => {
    mount();
    await finish();
    await advance(5000);
    const claim = (event: KeyboardEvent) => {
      event.preventDefault();
    };
    document.addEventListener('keydown', claim, true);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    document.removeEventListener('keydown', claim, true);
    expect(explained()).toBe(true);
  });

  it('omits the entrance animation when reduced motion is selected', async () => {
    document.documentElement.dataset.motion = 'reduce';
    mount();
    await finish();
    await askWhy();
    expect(resultCard().closest('.scene-explanation')?.className).toBe('scene-explanation');
  });

  it('starts with the intervention note when the run was changed by the learner', async () => {
    const solve = vi.fn(freeFall.solve);
    mount({ ...freeFall, solve });
    await finish(true);
    await advance(5000);
    const card = document.querySelector('.scene-explanation');
    expect(card?.textContent).toContain('Sau khi can thiệp, hãy dùng số liệu mô phỏng');
    expect(card?.querySelector('.scene-explanation__value')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lời giải đầy đủ' }));
    expect(useLayoutStore.getState().bottomTab).toBe('solution');
    // Reset clears the mark while the card is still up: no answer may slip out then either.
    act(() => {
      useSimStore.setState({ finished: false, intervened: false });
    });
    expect(explained()).toBe(false);
    expect(solve).not.toHaveBeenCalled();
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

  it("keeps a typed-in problem's answers and steps behind the button (hints first)", async () => {
    const solve = vi.fn(freeFall.solve);
    mount({ ...freeFall, solve });
    act(() => {
      useSimStore.setState({ problem: { text: 'Một vật rơi từ 12 m.', questions: [] } });
    });
    await finish();
    await advance(5000);
    expect(document.querySelector('.scene-explanation__value')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vì sao?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Xem lời giải đầy đủ' })).toBeTruthy();
    expect(solve).not.toHaveBeenCalled();
  });

  it('keeps one mounted polite title region and restores keyboard focus to the timeline', async () => {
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
      <div data-timeline>
        <div className="timeline">
          <button type="button">Play</button>
        </div>
        <div className="stage" tabIndex={-1}>
          <SceneExplanation scene={freeFall} />
        </div>
      </div>,
    );
    const live = document.querySelector('[aria-live="polite"]');
    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    expect(live).toHaveTextContent('');
    expect(document.activeElement).not.toBe(
      view.container.querySelector('.scene-explanation__close'),
    );

    await finish();
    await advance(5000);
    expect(live).toHaveTextContent('Thời gian chuyển động: 1,56 s');
    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    const close = view.container.querySelector('.scene-explanation__close') as HTMLButtonElement;
    close.focus();
    fireEvent.click(close);
    const play = view.container.querySelector<HTMLButtonElement>('.timeline button')!;
    expect(document.activeElement).toBe(play);

    // The R key pressed in the card resets the run: the keyboard is not lost with the card.
    act(() => {
      useSimStore.setState({ finished: false });
    });
    play.blur();
    await finish();
    await advance(5000);
    view.container.querySelector<HTMLButtonElement>('.scene-explanation__close')!.focus();
    act(() => {
      useSimStore.setState({ finished: false });
    });
    expect(document.activeElement).toBe(play);
  });

  it('returns keyboard focus to the stage when the timeline is absent', async () => {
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
      <div className="stage" tabIndex={-1}>
        <SceneExplanation scene={freeFall} />
      </div>,
    );
    await finish();
    await advance(5000);
    const close = view.container.querySelector('.scene-explanation__close') as HTMLButtonElement;
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(explained()).toBe(false);
    expect(document.activeElement).toBe(view.container.querySelector('.stage'));
  });

  it('gives the reasons with their numbers: only steps that have a formula', async () => {
    mount();
    await finish();
    await askWhy();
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

  it('tells the 2D stage its right inset, and clears both insets once gone', async () => {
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
    await askWhy();
    expect(onCover).toHaveBeenLastCalledWith({ right: 332, bottom: 0 });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCover).toHaveBeenLastCalledWith({ right: 0, bottom: 0 });
    for (const spy of spies) spy.mockRestore();
  });

  it('never appears for endless scenes', async () => {
    const endless = { ...freeFall, id: 'periodicLesson', endless: true };
    mount(endless);
    await finish();
    await advance(10000);
    expect(explained()).toBe(false);
  });
});
