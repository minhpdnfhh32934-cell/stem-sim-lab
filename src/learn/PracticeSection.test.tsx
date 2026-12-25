import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { BottomPanel } from '@/app/layout/BottomPanel';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { ChallengePanel } from './ChallengePanel';
import { lessonStatus, topicProgress } from './progress';
import { useProgressStore } from './progressStore';

beforeEach(() => {
  sim.shutdown();
  useSettingsStore.setState({ locale: 'vi', defaultGravity: 9.8 });
  useProgressStore.getState().reset();
  useLayoutStore.getState().setBottomTab('challenge');
});

const openLesson = (id: string) => act(() => sim.open(id));
const card = () => screen.findByRole('region', { name: 'Bài tập' });
const box = (name: string | RegExp) => screen.findByRole('textbox', { name });
const FALL_TIME = 'Thời gian chuyển động (s)';
const IMPACT = 'Tốc độ chạm đất (m/s)';

it('Enter checks: a wrong number, then the right ones; the open simulation stays as it is', async () => {
  await openLesson('freeFall');
  const params = useSimStore.getState().params;
  render(<ChallengePanel />);
  expect(await card()).toHaveTextContent('Bài 1/2');
  expect(await card()).toHaveTextContent('Thả rơi tự do một vật từ độ cao 80 m');
  expect(screen.queryByRole('button', { name: 'Xem mô phỏng' })).toBeNull();

  await userEvent.type(await box(FALL_TIME), '5{Enter}');
  expect(await box(FALL_TIME)).toHaveAccessibleDescription(
    'sai số tới 1 %, hoặc làm tròn đúng Chưa đúng',
  );
  expect(await box(IMPACT)).toHaveAccessibleDescription(
    'sai số tới 1 %, hoặc làm tròn đúng Chưa có số',
  );
  expect(screen.getByRole('button', { name: 'Xem mô phỏng' })).toBeVisible();
  expect(within(await card()).getByRole('button', { name: 'Xem gợi ý' })).toBeVisible();
  // Nothing on the card says the right number.
  expect(await card()).not.toHaveTextContent(/40|4 s/);

  await userEvent.clear(await box(FALL_TIME));
  await userEvent.type(await box(FALL_TIME), '4,0');
  // The old verdict was about the old number.
  expect(await box(FALL_TIME)).toHaveAccessibleDescription(
    /^sai số tới 1 %, hoặc làm tròn đúng ?$/,
  );
  await userEvent.type(await box(IMPACT), '-40{Enter}');
  expect(await box(IMPACT)).toHaveAccessibleDescription(/chỉ sai dấu/);
  expect(useProgressStore.getState().practice).toEqual({});
  await userEvent.clear(await box(IMPACT));
  await userEvent.type(await box(IMPACT), '144{Enter}');
  expect(await box(IMPACT)).toHaveAccessibleDescription(/Đúng nếu là km\/h; ở đây cần m\/s/);
  await userEvent.clear(await box(IMPACT));
  await userEvent.type(await box(IMPACT), '40{Enter}');
  expect(await card()).toHaveTextContent('Đúng rồi');
  expect(within(await card()).queryByRole('button', { name: 'Xem gợi ý' })).toBeNull();
  expect(await card()).toHaveTextContent('Đã làm đúng');

  expect(useSimStore.getState().params).toBe(params);
  expect(useSimStore.getState().problem).toBeNull();
});

it('a solved problem is kept, and no progress, badge or library mark counts it', async () => {
  await openLesson('freeFall');
  const before = useProgressStore.getState();
  render(<ChallengePanel />);
  await userEvent.type(await box(FALL_TIME), '4');
  await userEvent.type(await box(IMPACT), '40{Enter}');
  const after = useProgressStore.getState();
  expect(after.practice).toEqual({ 'freeFall.rt-01': true });
  expect(topicProgress('freeFall', after)).toEqual(topicProgress('freeFall', before));
  expect(lessonStatus('freeFall', after)).toEqual(lessonStatus('freeFall', before));
  expect(localStorage.getItem('stemsim.progress')).toContain('"practice":{"freeFall.rt-01":true}');
});

it('"Xem gợi ý" opens exactly that problem and the hints, with the answers hidden', async () => {
  await openLesson('freeFall');
  render(<BottomPanel />);
  await userEvent.click(await screen.findByRole('button', { name: 'Bài sau' }));
  expect(await card()).toHaveTextContent('Bài 2/2');
  await userEvent.type(await box('Độ cao cực đại (m)'), '20{Enter}');
  await userEvent.click(within(await card()).getByRole('button', { name: 'Xem gợi ý' }));
  // The button is gone: the keyboard goes on at the solution's tab.
  await waitFor(() => {
    expect(screen.getByRole('tab', { name: 'Lời giải' })).toHaveFocus();
  });
  const { params, sources, problem } = useSimStore.getState();
  expect(params).toMatchObject({ h0: 25, v0: 20, g: 10 });
  expect(sources).toMatchObject({ h0: 'problem', v0: 'problem', g: 'problem' });
  expect(problem?.text).toContain('Từ độ cao 25 m');
  expect(problem?.questions).toEqual(['max_height', 'time_of_flight']);
  const solution = screen.getByRole('tabpanel');
  expect(within(solution).getByRole('button', { name: /Gợi ý 1/ })).toBeVisible();
  expect(solution).not.toHaveTextContent('45 m');

  // The card and the number are still there when the tab comes back.
  await userEvent.click(screen.getByRole('tab', { name: 'Thử thách' }));
  expect(await card()).toHaveTextContent('Bài 2/2');
  expect(await box('Độ cao cực đại (m)')).toHaveValue('20');
});

it('the card is forgotten when another lesson opens, or the lesson was closed', async () => {
  await openLesson('freeFall');
  const view = render(<ChallengePanel />);
  await userEvent.type(await box(FALL_TIME), '7');
  await openLesson('twinDrop'); // a simulation of the same lesson: its problems stay
  expect(await box(FALL_TIME)).toHaveValue('7');
  await openLesson('uniformMotion');
  expect(await box('Thời điểm gặp nhau (s)')).toHaveValue('');
  await openLesson('freeFall');
  expect(await box(FALL_TIME)).toHaveValue('');
  await userEvent.type(await box(FALL_TIME), '7');
  view.unmount();
  sim.shutdown();
  await openLesson('freeFall');
  render(<ChallengePanel />);
  expect(await box(FALL_TIME)).toHaveValue('');
});

it('names minutes and seconds, and says in English that the text is Vietnamese', async () => {
  await openLesson('uniformMotion');
  render(<ChallengePanel />);
  await userEvent.type(await box('Thời điểm gặp nhau (s)'), '60{Enter}');
  expect(await card()).toHaveTextContent('Đúng nếu là phút; ở đây cần giây');
  act(() => {
    useSettingsStore.setState({ locale: 'en' });
  });
  const region = await screen.findByRole('region', { name: 'Practice problems' });
  expect(region).toHaveTextContent('(in Vietnamese)');
  expect(within(region).getByText(/Hai ô tô/)).toHaveAttribute('lang', 'vi');
  expect(region).toHaveTextContent('Right if it is in minutes; here it must be in seconds');
});

it('a lesson without problems shows no section', async () => {
  await openLesson('torqueBalance');
  render(<ChallengePanel />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(screen.getAllByRole('region').length).toBeGreaterThan(0);
  expect(screen.queryByRole('region', { name: 'Bài tập' })).toBeNull();
});
