import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandingScreen } from '@/app/learner/LandingScreen';
import { LeftSidebar } from '@/app/layout/LeftSidebar';
import { useNavigationStore } from '@/app/navigationStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useProgressStore } from '@/learn/progressStore';
import { fmtQty } from '@/physics/common/tex';
import { freeFall } from '@/physics/projectile/scenes';
import { useToastStore } from '@/ui/toast';
import { physicsFreeFall } from '../scenarios/physicsFreeFall';
import { createSession, withLearnerText, type StudioSession } from '../session';
import StudioScreen from '../StudioScreen';
import { useStudioStore } from '../studioStore';

// uPlot needs a real canvas; the chart's data is checked in comparison.test.ts.
vi.mock('@/ui/charts/XYChart', () => ({
  XYChart: (p: { x: number[]; series: { label: string }[] }) => (
    <div data-testid="xy-chart" data-points={p.x.length} data-series={p.series.length} />
  ),
}));

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi', uiMode: 'basic' });
  useStudioStore.setState({ tab: 'physics', sessions: {} });
  useProgressStore.getState().reset();
});

describe('Science Studio entry', () => {
  it('the launch page has no Science Studio card; the lab sidebar opens the studio', async () => {
    const user = userEvent.setup();
    const landing = render(<LandingScreen />);
    // User decision 2026-10-20: two entries only, Science Studio lives inside the lab.
    expect(
      screen.getAllByRole('button').map((b) => b.querySelector('strong')?.textContent),
    ).toEqual(['Virtual Lab', 'AI Teacher']);
    expect(screen.queryByRole('button', { name: /Science Studio/ })).toBeNull();
    landing.unmount();
    useNavigationStore.setState({ screen: 'lab' });
    render(<LeftSidebar />);
    await user.click(screen.getByRole('button', { name: /Science Studio/ }));
    expect(useNavigationStore.getState().screen).toBe('studio');
    expect(screen.getByRole('button', { name: /Science Studio/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('authoring lists the local scenarios (none yet, no fake content); biology has its lesson', async () => {
    const user = userEvent.setup();
    render(<StudioScreen />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Hóa học',
      'Sinh học',
      'Vật lý',
      'Soạn bài',
    ]);
    await user.click(screen.getByRole('tab', { name: 'Soạn bài' }));
    expect(screen.getByRole('button', { name: 'Tạo bài mới' })).toBeVisible();
    expect(screen.getByText(/Chưa có bài nào/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Sinh học' }));
    expect(screen.queryByText('Đang chuẩn bị')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Nguyên phân 3D/ })).toBeVisible();
  });
});

describe('"Học lại từ đầu" on a finished lesson', () => {
  const id = physicsFreeFall.id;
  const now = () => useStudioStore.getState().sessions[id];
  const finished: StudioSession = {
    ...withLearnerText(
      createSession(physicsFreeFall, 1),
      'explanation',
      'Vì t tỉ lệ với căn h.',
      2,
    ),
    step: 'report',
    completedAt: 3,
  };
  const startOver = async (s: StudioSession) => {
    useToastStore.setState({ toasts: [] });
    useStudioStore.setState({ sessions: { [id]: s } });
    const view = render(<StudioScreen />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Học lại từ đầu' }));
    expect(now()?.step).toBe('predict');
    return { ...view, undo: useToastStore.getState().toasts.at(-1)?.action };
  };

  it('"Hoàn tác" brings the learner’s own words back', async () => {
    const { undo } = await startOver(finished);
    expect(now()?.evidence).toEqual([]);
    expect(undo?.label).toBe('Hoàn tác');
    act(() => undo?.run());
    expect(now()).toEqual(finished);
    expect(screen.getByLabelText('Bản xem trước báo cáo')).toHaveTextContent(
      'Vì t tỉ lệ với căn h.',
    );
  });

  it('the offer ends once the lesson is begun again, and is not made when nothing was kept', async () => {
    const { undo, unmount } = await startOver(finished);
    act(() => {
      useStudioStore
        .getState()
        .update(physicsFreeFall, (s) => withLearnerText(s, 'explanation', 'Bài mới', 5));
    });
    expect(useToastStore.getState().toasts).toEqual([]);
    const begun = now();
    act(() => undo?.run());
    expect(now()).toBe(begun);
    unmount();
    await startOver({ ...createSession(physicsFreeFall, 1), step: 'report' });
    expect(useToastStore.getState().toasts).toEqual([]);
  });
});

describe('POE flow with the physics slice', () => {
  it('Predict → Interact → Observe → Explain → Conclude → Report, numbers from the engine', async () => {
    const user = userEvent.setup();
    render(<StudioScreen />);
    expect(screen.getByRole('heading', { name: 'Rơi tự do: thả từ độ cao gấp đôi' })).toBeVisible();
    expect(screen.getByText(/chưa được kiểm duyệt/)).toBeInTheDocument();

    // Predict: cannot continue without a prediction.
    const next = () => screen.getByRole('button', { name: /^Tiếp:/ });
    expect(next()).toBeDisabled();
    expect(screen.getByText('Chọn một dự đoán để đi tiếp.')).toBeInTheDocument();
    const sqrt2 = await screen.findByRole('radio', { name: /√2/ });
    await user.click(sqrt2);
    expect(sqrt2).toHaveAttribute('aria-checked', 'true');
    // A new step is read from its beginning, not from where "Tiếp" stood.
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await user.click(next());
    expect(scrolled.mock.contexts).toEqual([
      screen.getByRole('list', { name: 'Các bước của bài học' }),
    ]);
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');

    // Interact: run the engine for A and B.
    expect(screen.getByRole('heading', { name: 'Làm thí nghiệm' })).toBeVisible();
    expect(next()).toBeDisabled();
    expect(await screen.findByRole('slider')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chạy thí nghiệm' }));
    // The learner stays on the experiment (as in chemistry and biology): the result is announced
    // and "Tiếp: Quan sát" moves on.
    expect(await screen.findByText(/Đã có số đo của cả hai điều kiện/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Làm thí nghiệm' })).toBeVisible();
    expect(next()).toBeEnabled();
    await user.click(next());

    // Observe: the table shows the engine values (equal to solve() within 1e-9).
    expect(await screen.findByRole('heading', { name: 'Quan sát số đo và đồ thị' })).toBeVisible();
    const g = useSettingsStore.getState().defaultGravity;
    const tA = freeFall.solve({ ...freeFall.defaults, h0: 45, v0: 0, g }, 'vi').answers[0];
    const tB = freeFall.solve({ ...freeFall.defaults, h0: 90, v0: 0, g }, 'vi').answers[0];
    const table = screen.getByRole('table');
    const row = within(table).getByRole('row', { name: /^Thời gian chuyển động/ });
    expect(row).toHaveTextContent(fmtQty('vi', tA?.value ?? NaN, 's'));
    expect(row).toHaveTextContent(fmtQty('vi', tB?.value ?? NaN, 's'));
    expect(within(table).getByRole('row', { name: /Tỉ số B\/A/ })).toHaveTextContent('1,414');
    expect(await screen.findByTestId('xy-chart')).toHaveAttribute('data-series', '2');
    expect(screen.getByRole('button', { name: 'Chạy A trong Virtual Lab' })).toBeVisible();
    expect(useProgressStore.getState().predictions['freeFall.h0']).toBe(true);

    // Explain: at least 20 characters of the learner's own words.
    await user.click(next());
    expect(next()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Giải thích của em'), {
      target: { value: 'Thời gian tăng chậm hơn độ cao vì t tỉ lệ với căn h.' },
    });
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý 1' }));
    expect(screen.getByText(/Gợi ý 1:/)).toBeInTheDocument();
    await user.click(next());

    // Conclude: prediction vs. computed outcome, then the reference conclusion.
    expect(screen.getByText('Dự đoán của em khớp với kết quả mô phỏng.')).toBeInTheDocument();
    expect(screen.queryByText('Kết luận tham khảo')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Kết luận của em'), {
      target: { value: 'Độ cao gấp đôi thì thời gian rơi tăng √2 lần.' },
    });
    expect(screen.getByText('Kết luận tham khảo')).toBeInTheDocument();
    await user.click(next());

    // Report: built from this session; marked complete.
    expect(screen.getByText('Em đã hoàn thành bài học này.')).toBeInTheDocument();
    const report = screen.getByLabelText('Bản xem trước báo cáo');
    expect(report).toHaveTextContent('Số đo từ mô phỏng');
    expect(report).toHaveTextContent(fmtQty('vi', tA?.value ?? NaN, 's'));
    expect(report).toHaveTextContent('Độ cao gấp đôi thì thời gian rơi tăng √2 lần.');
    // Drawn as a page: headings and a table, not the Markdown of the saved file.
    expect(within(report).getByRole('heading', { name: 'Số đo từ mô phỏng' })).toBeVisible();
    expect(within(report).getAllByRole('table').length).toBeGreaterThan(0);
    expect(report.textContent).not.toMatch(/## |\| ---|phys\./);
    expect(
      useStudioStore.getState().sessions['physics.free-fall-height']?.completedAt,
    ).not.toBeNull();
  });

  it('changing the variable after a run sends the learner back to run again', async () => {
    const user = userEvent.setup();
    render(<StudioScreen />);
    await user.click(await screen.findByRole('radio', { name: /√2/ }));
    await user.click(screen.getByRole('button', { name: /^Tiếp:/ }));
    await user.click(await screen.findByRole('button', { name: 'Chạy thí nghiệm' }));
    await screen.findByText(/Đã có số đo của cả hai điều kiện/);
    await user.click(screen.getByRole('button', { name: /^Tiếp:/ }));
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    act(() => {
      fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
    });
    const s = useStudioStore.getState().sessions['physics.free-fall-height'];
    expect(s?.verdict).toBeNull();
    expect(s?.evidence.filter((e) => e.kind === 'engine')).toEqual([]);
    expect(screen.getByRole('button', { name: /^Tiếp:/ })).toBeDisabled();
    // The prediction stays the learner's first one.
    expect(s?.prediction?.choice).toBe('1');
  });
});
