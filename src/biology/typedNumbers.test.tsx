import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { DogmaPanel, DogmaStage } from './central/DogmaViews';
import { EFFECT, useDogmaStore } from './central/state';
import { LogisticPanel } from './ecology/EcologyViews';
import { useLogistic } from './ecology/store';
import { DriftPanel, HardyWeinbergPanel } from './genetics/GeneticsViews';
import { driftRuns } from './genetics/population';
import { HW_COUNT_MAX, useDrift, useHw } from './genetics/store';
import { LinkagePanel, LinkageStage } from './linkage/LinkageViews';
import { useLinkage } from './linkage/store';

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi' });
});
afterEach(() => {
  useDogmaStore.setState(useDogmaStore.getInitialState());
  useLogistic.setState(useLogistic.getInitialState());
  useDrift.setState(useDrift.getInitialState());
  useHw.setState(useHw.getInitialState());
  useLinkage.setState(useLinkage.getInitialState());
  useSettingsStore.setState(useSettingsStore.getInitialState());
});

/** Clears the box, types the text key by key and gives the box back. */
async function type(name: string | RegExp, text: string) {
  const box = screen.getByRole('textbox', { name });
  await userEvent.clear(box);
  await userEvent.type(box, text);
  return box;
}

describe('numbers typed into the biology panels', () => {
  it('Hardy–Weinberg: 500 and 1.200 individuals are stored as typed', async () => {
    render(<HardyWeinbergPanel />);
    await type('N khi mô phỏng ngẫu phối', '500');
    expect(useHw.getState().N).toBe(500);
    await type('N khi mô phỏng ngẫu phối', '1.200');
    expect(useHw.getState().N).toBe(1200);
    const box = await type('N khi mô phỏng ngẫu phối', '3');
    expect(useHw.getState().N).toBe(10);
    expect(box).toHaveAttribute('aria-invalid', 'true');
  });

  it('Hardy–Weinberg: a held key stops at the largest count', async () => {
    render(<HardyWeinbergPanel />);
    const box = screen.getByRole('spinbutton', { name: 'Số cá thể AA' });
    await userEvent.clear(box);
    await userEvent.type(box, '9'.repeat(25));
    expect(useHw.getState().AA).toBe(HW_COUNT_MAX);
  });

  it('genetic drift: 7,2 individuals run as 7, and p never leaves 0–1', async () => {
    useDrift.setState({ p0: 0.7 });
    render(<DriftPanel />);
    await type('Kích thước quần thể N', '7,2');
    const st = useDrift.getState();
    expect(st.N).toBe(7);
    expect(screen.getByText('Mô phỏng chạy với 7 (giới hạn 5–500)')).toBeInTheDocument();
    expect(Math.max(...driftRuns(st).flat())).toBeLessThanOrEqual(1);
    // p₀ is not a count.
    await type('Tần số ban đầu p₀', '0,35');
    expect(useDrift.getState().p0).toBe(0.35);
  });

  it('logistic growth: the thousands mark of each language', async () => {
    const { unmount } = render(<LogisticPanel />);
    await type('Số cá thể ban đầu N₀', '1.200');
    await type('Sức chứa K', '2.000');
    expect(useLogistic.getState()).toMatchObject({ N0: 1200, K: 2000 });
    // The rate is a decimal number in either writing.
    await type('Tốc độ tăng nội tại r', '1.200');
    expect(useLogistic.getState().r).toBe(1.2);
    unmount();
    useSettingsStore.setState({ locale: 'en' });
    render(<LogisticPanel />);
    await type('Initial size N₀', '1,300');
    expect(useLogistic.getState().N0).toBe(1300);
  });

  it('point mutation: position 12 can be typed; bases deleted are whole', async () => {
    useDogmaStore.setState({ kind: 'deletion' });
    render(<DogmaPanel mode="mutation" />);
    await type(/^Vị trí trên mạch bổ sung/, '12');
    expect(useDogmaStore.getState().pos).toBe(12);
    await type(/^Vị trí trên mạch bổ sung/, '99');
    expect(useDogmaStore.getState().pos).toBe(26);
    await type('Số nucleotide mất', '3.5');
    expect(useDogmaStore.getState().count).toBe(4);
  });

  it('linkage: 1.200 flies are 1200', async () => {
    useLinkage.setState({ tab: 'counts' });
    render(<LinkagePanel />);
    await type('thân xám, mắt đỏ', '1.200');
    expect(useLinkage.getState().counts[0]).toBe(1200);
  });
});

describe('what the lessons say', () => {
  const codons = (container: HTMLElement) =>
    [...container.querySelectorAll('.seq-codon--changed')].map(
      (el) => el.firstElementChild?.textContent,
    );

  it('point mutation: only the codon that changed is marked, all after a frameshift', () => {
    useDogmaStore.setState({ kind: 'substitution', pos: 13, bases: 'G' });
    const { container } = render(<DogmaStage mode="mutation" />);
    expect(codons(container)).toEqual(['GAA']);
    act(() => {
      useDogmaStore.setState({ kind: 'insertion' });
    });
    expect(codons(container)).toEqual(['GAA', 'AGG', 'CUG', 'GUA', 'AGC']);
  });

  it('point mutation: an inserted stop codon is named beside the protein it cuts', () => {
    useDogmaStore.setState({ kind: 'insertion', pos: 13, bases: 'TAA' });
    render(<DogmaStage mode="mutation" />);
    expect(screen.getByText('Met–Ala–Phe')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(EFFECT.inFrameIndel.desc.vi);
    expect(screen.getByRole('note')).toHaveTextContent('tạo ra bộ ba kết thúc sớm');
  });

  it('a sequence that cannot be read is explained in the learner’s language', () => {
    useDogmaStore.setState({ input: '' });
    render(<DogmaStage mode="dogma" />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Trình tự không hợp lệ: chưa có nucleotide nào, hãy nhập các chữ A, T, G, C.',
    );
    act(() => {
      useDogmaStore.setState({ input: 'ATGN' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('mình không đọc được chữ “N”');
  });

  it('linkage: ordinary counts are not called linked, a wrong pair is not a recombinant', () => {
    useLinkage.setState({ tab: 'counts' });
    render(<LinkageStage />);
    const says = (counts: number[]) => {
      act(() => {
        useLinkage.setState({ counts });
      });
      return document.querySelector('.heredity__verdict')?.textContent ?? '';
    };
    expect(says([721, 751, 49, 45])).toMatch(/f = 94 : 1\.566 ≈ 6 %\. .*có hoán vị gene\.$/);
    expect(says([300, 300, 0, 0])).toMatch(/f = 0 : 600 .*liên kết hoàn toàn\.$/);
    for (const counts of [
      [248, 252, 255, 245],
      [1, 0, 0, 0],
    ])
      expect(says(counts)).toMatch(/^Số liệu chưa khác rõ rệt .*chưa có bằng chứng/);
    expect(says([10, 100, 12, 100])).toMatch(/^Số liệu này không khớp phép lai phân tích/);
    expect(says([0, 0, 0, 0])).toBe('Hãy nhập số con của mỗi kiểu hình.');
  });
});
