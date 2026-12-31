import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { DogmaPanel, DogmaStage } from './central/DogmaViews';
import { EFFECT, useDogmaStore } from './central/state';
import { LogisticPanel } from './ecology/EcologyViews';
import { useLogistic } from './ecology/store';
import { DriftPanel, HardyWeinbergPanel } from './genetics/GeneticsViews';
import { driftRuns } from './genetics/population';
import { rng } from './genetics/stats';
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
    await type('Số cá thể AA', '9'.repeat(25));
    expect(useHw.getState().AA).toBe(HW_COUNT_MAX);
  });

  it.each([
    ['vi', 'Số cá thể', '1.200'],
    ['en', 'Individuals', '1,200'],
    // As the lesson's sources write a count ("1 566").
    ['vi', 'Số cá thể', '1 200'],
    ['en', 'Individuals', '1 200'],
  ] as const)(
    'Hardy–Weinberg (%s): each genotype box reads thousands (%s %s)',
    async (locale, name, text) => {
      useSettingsStore.setState({ locale });
      const sample = { AA: 1, Aa: 2, aa: 1 };
      render(<HardyWeinbergPanel />);
      for (const k of ['AA', 'Aa', 'aa'] as const) {
        useHw.setState({ sample });
        await type(`${name} ${k}`, text);
        // A generation drawn from other counts no longer belongs to these.
        expect(useHw.getState()).toMatchObject({ [k]: 1200, sample: null });
        await type(`${name} ${k}`, '0');
        expect(useHw.getState()[k]).toBe(0);
      }
      await type(`${name} aa`, '-3');
      expect(useHw.getState().aa).toBe(0);
    },
  );

  it('Hardy–Weinberg: a pasted "1 200" replaces the count that was there', async () => {
    render(<HardyWeinbergPanel />);
    for (const k of ['AA', 'Aa', 'aa'] as const) {
      const box = screen.getByRole('textbox', { name: `Số cá thể ${k}` });
      await userEvent.tripleClick(box);
      await userEvent.paste('1\u00a0200');
      expect(useHw.getState()[k]).toBe(1200);
    }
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

  it('linkage: 0,04 % of cells stays 0,04 %, as the four classes it gives', async () => {
    useLinkage.setState({ tab: 'testcross', parent: 'female' });
    render(<LinkagePanel />);
    await type('Tỉ lệ tế bào có trao đổi chéo (%)', '0,04');
    const box = screen.getByLabelText('Tỉ lệ tế bào có trao đổi chéo (%)');
    fireEvent.blur(box);
    expect(box).toHaveValue('0,04');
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

  /** The sentence of the counts tab for these numbers of flies. */
  const says = (counts: number[]) => {
    act(() => {
      useLinkage.setState({ counts });
    });
    return document.querySelector('.heredity__verdict')?.textContent ?? '';
  };

  it('linkage: ordinary counts are not called linked, unequal pairs are not a testcross', () => {
    useLinkage.setState({ tab: 'counts' });
    render(<LinkageStage />);
    expect(says([721, 751, 49, 45])).toMatch(/f = 94 : 1\.566 ≈ 6 %\. .*có hoán vị gene\.$/);
    expect(says([300, 300, 0, 0])).toMatch(
      /f = 0 : 600 .*Không thấy con tái tổ hợp nào: phù hợp với liên kết hoàn toàn\.$/,
    );
    expect(says([59, 59, 41, 41])).toMatch(/f = 82 : 200 ≈ 41 %\./);
    expect(says([248, 252, 255, 245])).toMatch(/chưa khác nhau rõ rệt .*chưa có bằng chứng/);
    expect(says([1, 0, 0, 0])).toBe('Mới có 1 con, chưa đủ để kết luận.');
    expect(says([10, 100, 12, 100])).toMatch(/^Số liệu này không khớp phép lai phân tích/);
    expect(says([0, 0, 0, 0])).toBe('Hãy nhập số con của mỗi kiểu hình.');
    // The smallest classes are the second and the last, but the recombinants are the last two.
    expect(says([66, 50, 52, 30])).toMatch(/^Hai kiểu hình sau .*f = 82 : 198 /);
    expect(says([52, 30, 66, 50])).toMatch(/^Hai kiểu hình đầu .*f = 82 : 198 /);
  });

  it('linkage: every sentence is true for the counts beside it', () => {
    useSettingsStore.setState({ locale: 'en' });
    useLinkage.setState({ tab: 'counts' });
    render(<LinkageStage />);
    const rand = rng(5);
    const seen = new Set<string>();
    for (let k = 0; k < 400; k++) {
      const n = 1 + Math.floor(rand() * (k % 4 === 0 ? 20 : 600));
      const first = rand.binomial(n, rand());
      // Two samples in three come from a real testcross (equal reciprocal classes).
      const split = k % 3 === 0 ? rand() : 0.5;
      const a = rand.binomial(first, split);
      const c = rand.binomial(n - first, split);
      const [b, d] = [first - a, n - first - c];
      const text = says([a, b, c, d]);
      const tag = `${[a, b, c, d].join()}: ${text}`;
      // Critical values of χ² at 0,05 and 0,01, not the lesson's own p-values.
      const pairs = (a + b - c - d) ** 2 / n;
      const within = (x: number, y: number) => (x + y > 0 ? (x - y) ** 2 / (x + y) : 0);
      const unequal = within(a, b) + within(c, d) > (first > 0 && first < n ? 9.21 : 6.635);
      if (n < 10) {
        seen.add('few');
        expect(text, tag).toBe(`Flies counted: ${String(n)}. Too few to conclude.`);
      } else if (unequal) {
        seen.add('noFit');
        expect(text, tag).toMatch(/^These counts do not fit a testcross/);
      } else if (pairs < 3.841) {
        seen.add('independent');
        expect(text, tag).toMatch(/there is no evidence of linkage\.$/);
      } else {
        const few = Math.min(first, n - first);
        seen.add(few === 0 ? 'complete' : 'crossing over');
        expect(text, tag).toContain(`The ${first < n - first ? 'first' : 'last'} two classes`);
        expect(text, tag).toContain(`f = ${String(few)} : ${String(n)} ≈ `);
        expect(text, tag).toMatch(
          few === 0 ? /consistent with complete linkage\.$/ : /with crossing over\.$/,
        );
      }
    }
    expect([...seen].sort()).toEqual(['complete', 'crossing over', 'few', 'independent', 'noFit']);
  });
});
