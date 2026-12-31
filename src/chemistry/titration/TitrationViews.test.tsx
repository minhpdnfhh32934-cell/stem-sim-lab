import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pickTex } from '@/core/data/dataset';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { titrationClock } from './clock';
import { acidBaseTitration } from './modules';
import {
  VOLUME_STEPS,
  addedVolume,
  atEquivalence,
  fixedText,
  maxVolume,
  pHPlaces,
  setTitration,
  useTitrationStore,
  volumePlaces,
} from './store';
import { titrationCard } from './card';
import { INDICATORS, equivalenceVolume, indicatorAt, pH } from './titration';
import { TitrationBottom, TitrationPanel, TitrationStage } from './TitrationViews';

const chart = vi.hoisted(() => ({ labels: [] as string[] }));
vi.mock('@/ui/charts/XYChart', () => ({
  XYChart: ({ series }: { series: { label: string }[] }) => {
    chart.labels = series.map((s) => s.label);
    return null;
  },
}));

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi', uiMode: 'advanced' });
  useTitrationStore.setState({ ca: 0.1, va: 10, cb: 0.1, vb: 0, indicator: 'phenolphthalein' });
});

describe('TitrationStage', () => {
  it('dragging the NaOH volume changes the pH and the indicator colour', () => {
    const { container } = render(<TitrationStage />);
    expect(screen.getByText('1,00')).toBeTruthy();
    expect(screen.getByText(/không màu/)).toBeTruthy();
    const fill = () => container.querySelector<SVGRectElement>('.tit-solution')?.style.fill;
    const colourless = fill();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '12' } });
    expect(useTitrationStore.getState().vb).toBe(12);
    expect(screen.getByText(/hồng tím/)).toBeTruthy();
    expect(screen.getByText(/NaOH dư/)).toBeTruthy();
    expect(fill()).not.toBe(colourless);
  });

  it('keeps the NaOH added while a new HCl volume is typed digit by digit', () => {
    useTitrationStore.setState({ vb: 15 });
    render(<TitrationPanel />);
    const field = screen.getByLabelText('Thể tích HCl (mL)');
    fireEvent.change(field, { target: { value: '2' } });
    expect(useTitrationStore.getState().vb).toBe(15);
    expect(addedVolume(useTitrationStore.getState())).toBe(4);
    fireEvent.change(field, { target: { value: '25' } });
    expect(useTitrationStore.getState()).toMatchObject({ va: 25, vb: 15 });
  });

  it('says "at the equivalence point" only at V_eq, not near it after a concentration change', () => {
    render(<TitrationStage />);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '10' } });
    expect(screen.getByText(/Tại điểm tương đương/)).toBeTruthy();
    act(() => {
      setTitration({ vb: 11.11 });
      setTitration({ cb: 0.09 });
    });
    expect(screen.queryByText(/Tại điểm tương đương/)).toBeNull();
    expect(screen.getByText(/HCl còn dư/)).toBeTruthy();
  });

  it('prints pH 0,00 (not −0,00) for 1 mol/L HCl, and small volumes with their digits', () => {
    useTitrationStore.setState({ ca: 1, va: 10, cb: 1, vb: 0 });
    const { unmount } = render(<TitrationStage />);
    expect(screen.getByText('0,00')).toBeTruthy();
    unmount();
    useTitrationStore.setState({ ca: 0.001, va: 1, cb: 1, vb: 0 });
    render(<TitrationStage />);
    expect(screen.getByText(/= 0,001000 mL/)).toBeTruthy();
  });

  it('labels the figure as an illustration and names the two nudge buttons apart', () => {
    render(<TitrationStage />);
    expect(screen.getByText('Hình và màu minh họa, không theo tỉ lệ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm 0,1 mL NaOH' }));
    expect(useTitrationStore.getState().vb).toBeCloseTo(0.1, 12);
    fireEvent.click(screen.getByRole('button', { name: 'Bớt 0,1 mL NaOH' }));
    expect(useTitrationStore.getState().vb).toBeCloseTo(0, 12);
  });
});

describe('TitrationBottom', () => {
  it('names the start and the end of every colour change apart', () => {
    const { unmount } = render(<TitrationBottom />);
    expect(chart.labels.slice(2)).toEqual([
      'Bắt đầu đổi sang hồng tím',
      'Đổi hẳn sang hồng tím',
      'Bắt đầu đổi sang không màu',
      'Đổi hẳn sang không màu',
    ]);
    unmount();
    // Basic: the first change only.
    useSettingsStore.setState({ uiMode: 'basic' });
    render(<TitrationBottom />);
    expect(chart.labels).toHaveLength(4);
  });
});

describe('TitrationPanel in Basic mode', () => {
  it('shows only concentrations and volumes, unless the indicator was changed', () => {
    useSettingsStore.setState({ uiMode: 'basic' });
    const { rerender } = render(<TitrationPanel />);
    expect(screen.queryByLabelText('Chất chỉ thị')).toBeNull();
    useTitrationStore.setState({ indicator: 'methylOrange' });
    rerender(<TitrationPanel />);
    expect(screen.getByLabelText('Chất chỉ thị')).toBeTruthy();
  });
});

describe('titration module', () => {
  it('saves and restores its inputs through the validating setter', () => {
    const state = acidBaseTitration.state;
    if (!state) throw new Error('module has no state binding');
    useTitrationStore.setState({ vb: 7.5, indicator: 'methylRed' });
    const saved = state.get();
    useTitrationStore.setState({ ca: 0.5, vb: 0, indicator: 'phenolphthalein' });
    state.set(saved);
    expect(useTitrationStore.getState()).toMatchObject({
      ca: 0.1,
      vb: 7.5,
      indicator: 'methylRed',
    });
    state.set({ ca: 50, va: -3, indicator: 'unknown' });
    expect(useTitrationStore.getState()).toMatchObject({
      ca: 1,
      va: 1,
      indicator: 'phenolphthalein',
    });
  });

  it('Science Card shows IAPWS’s pKw with enough digits to tell it from the textbook 14', () => {
    expect(titrationCard('vi').assumptions[0]?.vi).toContain('IAPWS cho −lg là 13,9969');
    expect(titrationCard('en').assumptions[0]?.en).toContain('IAPWS, gives 13.9969');
  });

  it('names the equivalence volume in the learner’s language (V_tđ / V_eq)', () => {
    const { container, unmount } = render(<TitrationStage />);
    expect(container.textContent).toContain('Vtđ = 10,00 mL');
    // A subscript straight inside the flex chip loses its baseline (it floated up).
    expect(container.querySelector('.chem-chip > sub')).toBeNull();
    expect(titrationCard('vi').equations.some((e) => pickTex(e.tex, 'vi').includes('tđ'))).toBe(
      true,
    );
    unmount();
    act(() => {
      useSettingsStore.setState({ locale: 'en' });
    });
    const en = render(<TitrationStage />);
    expect(en.container.textContent).toContain('Veq = 10.00 mL');
    expect(en.container.textContent).not.toContain('tđ');
    expect(
      titrationCard('en')
        .equations.map((e) => pickTex(e.tex, 'en'))
        .join(' '),
    ).not.toContain('tđ');
  });

  it('Science Card formulas render in KaTeX without a warning', async () => {
    const katex = (await import('katex')).default;
    for (const locale of ['vi', 'en'] as const) {
      for (const e of titrationCard(locale).equations) {
        const warned: string[] = [];
        katex.renderToString(pickTex(e.tex, locale), {
          throwOnError: true,
          strict: (code: string) => {
            warned.push(code);
            return 'ignore';
          },
        });
        expect(warned, pickTex(e.tex, locale)).toEqual([]);
      }
    }
  });
});

it('a concentration typed while the opening run plays ends it: the volume is the one it runs to', () => {
  act(() => {
    setTitration({ ca: 0.1, va: 10, cb: 0.1, vb: 20 });
    titrationClock.open();
    titrationClock.advance(2);
  });
  expect(useTitrationStore.getState().vb).toBeLessThan(20);
  render(<TitrationPanel />);
  const [field] = screen.getAllByRole('textbox');
  if (!field) throw new Error('no number box');
  fireEvent.change(field, { target: { value: '0,05' } });
  fireEvent.blur(field);
  expect(useTitrationStore.getState()).toMatchObject({ ca: 0.05, vb: 20 });
  expect(titrationClock.get()?.playing).toBe(false);
});

it('a pH is written on its own side of the limit it is compared with', () => {
  setTitration({ ca: 0.1, va: 10, cb: 0.001, indicator: 'phenolphthalein' });
  setTitration({ vb: 1002 });
  const { container } = render(<TitrationStage />);
  const shown = Number(
    container.querySelector('.tit-ph strong')?.textContent.replace(',', '.') ?? NaN,
  );
  expect(container).toHaveTextContent('pH < 8,3');
  expect(shown).toBeLessThan(8.3);
  expect(shown).toBeCloseTo(8.3, 2);
});

it('two volumes that differ are never written as the same number', () => {
  setTitration({ ca: 0.1, va: 10.001, cb: 0.1, vb: 10 });
  const { container } = render(<TitrationStage />);
  expect(container).toHaveTextContent('10,001 mL');
  expect(container).toHaveTextContent('10,000 mL');
});

it('even when they differ by a billionth', () => {
  setTitration({ ca: 0.1, va: 10, cb: 0.1, vb: 10 - 2e-8 });
  const { container } = render(<TitrationStage />);
  expect(container).toHaveTextContent('10,00000000 mL');
  expect(container).toHaveTextContent('9,99999998 mL');
});

it('just short of equivalence neither the bar nor the pH reads as if it were there', () => {
  setTitration({ ca: 0.001, va: 9.99, cb: 0.001 });
  setTitration({ vb: 9.99 * 1.001 });
  setTitration({ va: 10 });
  const { container } = render(<TitrationStage />);
  expect(container).toHaveTextContent('HCl còn dư');
  expect(container.querySelector('.tit-ph')).toHaveTextContent('pH = 6,999');
  expect(titrationClock.get()?.text.vi).toBe('V(NaOH) = 9,99999 mL');
});

it('whatever is typed, the numbers written agree with what is said of them', () => {
  // A fixed sequence: typed values of up to four digits, volumes around equivalence.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const typed = (lo: number, hi: number) =>
    Number((lo * (hi / lo) ** random()).toPrecision(1 + Math.floor(random() * 4)));
  for (let n = 0; n < 4000; n++) {
    setTitration({ ca: typed(0.001, 1), va: typed(1, 100), cb: typed(0.001, 1) });
    const t = useTitrationStore.getState();
    const veq = equivalenceVolume(t);
    const near = [
      (maxVolume(t) / VOLUME_STEPS) * (VOLUME_STEPS / 2 + Math.floor(random() * 5) - 2),
      // Left there from another concentration.
      Number(veq.toPrecision(2 + Math.floor(random() * 5))),
      typed(veq / 100, 2 * veq),
    ];
    for (const vb of near) {
      setTitration({ vb });
      const s = useTitrationStore.getState();
      const why = JSON.stringify(s);
      const places = volumePlaces(s);
      const [added, needed] = [addedVolume(s), veq].map((v) => fixedText('en', v, places));
      // The side of equivalence, from the volume as it was set.
      const over = Math.min(s.vb, maxVolume(s)) - veq;
      const side = Math.abs(over) <= 1e-11 * veq ? 0 : Math.sign(over);
      expect(atEquivalence(s), why).toBe(side === 0);
      expect(added === needed, why).toBe(side === 0);
      const value = pH(s, addedVolume(s));
      for (const ind of INDICATORS) {
        const shown = Number(fixedText('en', value, pHPlaces(ind, value)).replace('−', '-'));
        expect(Math.sign(shown - 7), why).toBe(side);
        const [is, reads] = [indicatorAt(ind, value), indicatorAt(ind, shown)];
        expect([reads.from, reads.to], why).toEqual([is.from, is.to]);
      }
    }
  }
});

it('the slider, the time bar and the + button all reach equivalence', () => {
  const values = [0.001, 0.007, 0.03, 0.09, 0.123, 0.3, 0.77, 1];
  for (const ca of values)
    for (const cb of values)
      for (const va of [1, 3.3, 10, 48.9, 76.67, 100]) {
        setTitration({ ca, va, cb });
        const there = (how: string) => {
          expect(atEquivalence(useTitrationStore.getState()), `${how} ${ca} ${va} ${cb}`).toBe(
            true,
          );
        };
        const vMax = maxVolume({ ca, va, cb });
        setTitration({ vb: (vMax / VOLUME_STEPS) * (VOLUME_STEPS / 2) });
        there('slider');
        titrationClock.reset();
        for (let i = 0; i < 20; i++) titrationClock.step();
        there('steps');
        titrationClock.seek(vMax / 2);
        there('scrub');
        setTitration({ vb: 0 });
        for (let i = 0; i < 100; i++)
          setTitration({ vb: addedVolume(useTitrationStore.getState()) + vMax / 200 });
        there('+');
      }
});

it('a very small excess of NaOH is an excess, not equivalence', () => {
  setTitration({ ca: 0.99997, va: 20.0006, cb: 1 });
  setTitration({ vb: 20 });
  const { container } = render(<TitrationStage />);
  expect(container).toHaveTextContent('NaOH dư');
  expect(container.querySelector('.tit-ph')).toHaveTextContent('pH = 7,001');
});
