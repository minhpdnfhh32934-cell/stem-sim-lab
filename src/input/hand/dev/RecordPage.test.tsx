import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDictionary, LOCALES } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { IDLE_LABELS, MOTION_TASK_LABELS, POSE_LABELS } from '../gestureProtocol';
import { resetHandRuntime, useHandStore } from '../handStore';
import { RecordPage } from './RecordPage';

const control = vi.hoisted(() => ({
  start: vi.fn(() => Promise.resolve()),
  stop: vi.fn(),
  tap: vi.fn(() => () => undefined),
}));
vi.mock('../handControl', () => ({ handControl: () => control }));

beforeEach(() => {
  vi.clearAllMocks();
  resetHandRuntime();
  useSettingsStore.setState({ locale: 'vi' });
});

describe('RecordPage', () => {
  it('starts nothing until the consent box is ticked', () => {
    render(<RecordPage />);
    const start = screen.getByRole('button', { name: 'Bắt đầu (bật camera)' });
    expect(start).toBeDisabled();
    fireEvent.submit(start.closest('form') as HTMLFormElement);
    expect(control.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(start);
    expect(control.start).toHaveBeenCalledOnce();
  });

  it('asks for consent again when the participant changes', () => {
    render(<RecordPage />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Mã người ghi'), { target: { value: 'P2' } });
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Bắt đầu (bật camera)' })).toBeDisabled();
  });

  it('offers codes only, no box to type a name in', () => {
    render(<RecordPage />);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows the camera mark and an off button while the camera is on, at every step', () => {
    useHandStore.setState({ status: 'on' });
    render(<RecordPage />);
    expect(screen.getByText('Camera đang bật')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tắt camera' }));
    expect(control.stop).toHaveBeenCalledOnce();
  });

  it('turns the camera off when the page closes', () => {
    const { unmount } = render(<RecordPage />);
    unmount();
    expect(control.stop).toHaveBeenCalled();
  });
});

describe('prompts', () => {
  const keys = [
    ...POSE_LABELS.map((l) => ['pose', l]),
    ...MOTION_TASK_LABELS.map((l) => ['motion', l]),
    ...IDLE_LABELS.map((l) => ['idle', l.replace('idle.', '')]),
  ] as [string, string][];
  it.each(LOCALES)('every label has its own prompt (%s)', (locale) => {
    const prompts = getDictionary(locale).gestureRec.prompt as Record<
      string,
      Record<string, string>
    >;
    const texts = keys.map(([task, label]) => prompts[task]?.[label]);
    expect(texts.every((x) => typeof x === 'string' && x.length > 0)).toBe(true);
    expect(new Set(texts).size).toBe(keys.length);
  });
});
