import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ionsRaw from '@data/ions.json';
import { CONFIDENCE_LEVELS } from '@/science-card/types';
import { elementBySymbol } from '../data/elements';
import { HYDRIDES } from '../data/hydrides';
import { IONS } from '../data/ions';
import { MOLECULES, paulingDelta, prettyFormula } from '../data/molecules';
import { COVALENT_CARD, FORCES_CARD, IONIC_CARD, OCTET_CARD } from './cards';
import { ionicClock } from './clock';
import { CovalentBottom, CovalentPanel } from './CovalentViews';
import { ForcesBottom, ForcesPanel, ForcesStage } from './ForcesViews';
import { IonicPanel, IonicStage } from './IonicViews';
import { LewisDrawing } from './LewisDrawing';
import { covalentBond, intermolecularForces, ionicBond, octetRule } from './modules';
import { OctetPanel, OctetStage } from './OctetViews';
import { applyBonding, useBondingStore } from './store';

vi.mock('@/ui/charts/XYChart', () => ({ XYChart: () => null }));

const DEFAULTS = {
  octet: 'h2o',
  covalent: 'c2h4',
  metal: 'Na',
  nonmetal: 'Cl',
  unit: 'C' as const,
  temperatureC: useBondingStore.getState().temperatureC,
  octetCourse: null,
  ionicCourse: null,
  covalentCourse: null,
};

afterEach(() => {
  act(() => {
    useBondingStore.setState(DEFAULTS);
  });
});

describe('Science Cards of Bài 10–13', () => {
  const cards = [OCTET_CARD, IONIC_CARD, COVALENT_CARD, FORCES_CARD];

  it('each has a model, equations, assumptions, a confidence and sources incl. the KNTT lesson', () => {
    for (const c of cards) {
      expect(c.model.vi.length).toBeGreaterThan(40);
      expect(c.equations.length).toBeGreaterThan(0);
      expect(c.assumptions.length).toBeGreaterThan(0);
      expect(CONFIDENCE_LEVELS).toContain(c.confidence);
      expect(c.sources.some((s) => s.id.startsWith('kntt-hh10-'))).toBe(true);
      expect(c.reviewStatus).toBe('pending');
      expect(c.userIntervened).toBe(false);
    }
    expect(COVALENT_CARD.confidence).toBe('qualitative');
  });

  it('no Vietnamese word inside \\text{} (labels carry the words)', () => {
    for (const c of cards)
      for (const e of c.equations) {
        const tex = typeof e.tex === 'string' ? e.tex : e.tex.vi;
        expect(tex).not.toMatch(/\\text\{[^}]*[à-ỹđ]/i);
      }
  });

  it('the thresholds are the ones of Bảng 12.1, with the Vietnamese decimal comma', () => {
    const tex = COVALENT_CARD.equations.map((e) => (typeof e.tex === 'string' ? e.tex : e.tex.vi));
    expect(tex).toContain('0 \\le |\\Delta\\chi| < 0{,}4');
    expect(tex).toContain('0{,}4 \\le |\\Delta\\chi| < 1{,}7');
    expect(tex).toContain('|\\Delta\\chi| \\ge 1{,}7');
  });

  it('every topic saves its inputs; a broken file value is ignored', () => {
    for (const m of [octetRule, ionicBond, covalentBond, intermolecularForces]) {
      expect(m.state).toBeDefined();
    }
    expect(octetRule.state?.get()).toEqual({ octet: 'h2o' });
    act(() => {
      ionicBond.state?.set({ metal: 'Fe', nonmetal: 'O' });
    });
    expect(useBondingStore.getState()).toMatchObject({ metal: 'Na', nonmetal: 'O' });
    act(() => {
      applyBonding({ octet: 'benzene', unit: 'K' });
    });
    expect(useBondingStore.getState()).toMatchObject({ octet: 'h2o', unit: 'K' });
  });
});

describe('hand-typed facts on the cards are tied to the data (#255 review)', () => {
  const text = (c: { assumptions: { vi: string }[]; model: { vi: string } }) =>
    [c.model.vi, ...c.assumptions.map((a) => a.vi)].join(' ');

  it('covalent: HF |Δχ| = 1,78 is the data’s value', () => {
    const d = paulingDelta('H', 'F');
    expect(d).toBe(1.78);
    expect(text(COVALENT_CARD)).toContain(`|Δχ| = ${String(d).replace('.', ',')}`);
  });

  it('ionic: the groups kept and the elements left out are those of ions.json', () => {
    const groups = [...new Set(IONS.map((i) => elementBySymbol(i.element)?.group))].sort(
      (a, b) => (a ?? 0) - (b ?? 0),
    );
    expect(groups).toEqual([1, 2, 13, 15, 16, 17]);
    expect(text(IONIC_CARD)).toContain('nhóm 1, 2, 13, 15–17');
    const left = ionsRaw.excluded;
    const metalloids = left.filter((e) => e.reason.includes('á kim')).map((e) => e.element);
    const unstable = left.filter((e) => !e.reason.includes('á kim')).map((e) => e.element);
    expect(text(IONIC_CARD)).toContain(`á kim (${metalloids.join(', ')})`);
    expect(text(IONIC_CARD)).toContain(`đồng vị bền (${unstable.join(', ')})`);
    const of = (src: string) =>
      IONS.filter((i) => i.source === src)
        .map((i) => i.element)
        .join(', ');
    expect(text(IONIC_CARD)).toContain(`SGK in sẵn ion của ${of('sgk')};`);
    expect(text(IONIC_CARD)).toContain(`ion của ${of('openstax')} lấy theo OpenStax`);
  });

  it('forces: the book tables, the gaps, the second sources and the two H₂S values', () => {
    const names = (pred: (h: (typeof HYDRIDES)[number]) => boolean) =>
      HYDRIDES.filter(pred).map((h) => prettyFormula(h.formula));
    const t = text(FORCES_CARD);
    // The card lists Bảng 13.1 in the book's column order.
    expect(t).toContain('Bảng 13.1: H₂O, H₂S, CH₄');
    expect(names((h) => !!h.boiling_point?.reference.includes('Bảng 13.1')).sort()).toEqual(
      ['H₂O', 'H₂S', 'CH₄'].sort(),
    );
    expect(t).toContain(
      `Bảng 22.2: ${names((h) => !!h.boiling_point?.reference.includes('Bảng 22.2')).join(', ')}`,
    );
    expect(t).toContain(
      `${names((h) => !h.boiling_point).join(' và ')}: SGK, NIST WebBook và PubChem đều không ghi`,
    );
    expect(t).toContain(`NIST WebBook (${names((h) => h.second?.source === 'nist').join(', ')})`);
    expect(t).toContain(`PubChem (${names((h) => h.second?.source === 'pubchem').join(', ')})`);
    const h2s = HYDRIDES.find((h) => h.id === 'h2s');
    expect(t).toContain(`H₂S ${h2s?.boiling_point?.as_given ?? '?'}`);
    expect(h2s?.boiling_point?.note).toContain('−60,28 °C');
    expect(t).toContain('−60,28 °C ở câu hỏi mở đầu Bài 13');
  });
});

describe('LewisDrawing', () => {
  it('numbered atoms: every bond ends clear of the letters and digits', () => {
    // Half of "H6" in 22 px type: 14.3 wide (Segoe UI Semibold), 7.7 high.
    const [W, H] = [14.3, 7.7];
    for (const molecule of MOLECULES) {
      const { container, unmount } = render(<LewisDrawing molecule={molecule} label="" numbered />);
      const n = (e: Element, a: string) => Number(e.getAttribute(a));
      const atoms = [...container.querySelectorAll('.lewis__atom')].map((e) => [
        n(e, 'x'),
        n(e, 'y'),
      ]);
      for (const line of container.querySelectorAll('.lewis__bond'))
        for (const [x, y] of [
          [n(line, 'x1'), n(line, 'y1')],
          [n(line, 'x2'), n(line, 'y2')],
        ] as const)
          for (const [ax = 0, ay = 0] of atoms)
            expect(
              Math.abs(x - ax) > W + 2 || Math.abs(y - ay) > H + 2,
              `${molecule.id}: ${String(x)}, ${String(y)}`,
            ).toBe(true);
      unmount();
    }
  });
});

describe('panels', () => {
  it('keeps the changing temperature chip on its own flex row', () => {
    const { container } = render(<ForcesStage />);
    const chip = container.querySelector('.bond-view__temperature');
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveClass('chem-chip');
    expect(chip?.parentElement).toHaveClass('bond-view__chips');
  });

  it('octet: counts per atom and the exception found for BF₃', () => {
    const { container } = render(
      <>
        <OctetStage />
        <OctetPanel />
      </>,
    );
    expect(container).toHaveTextContent('Mọi nguyên tử đạt octet (H: 2 electron)');
    expect(container).toHaveTextContent('Tổng số electron hóa trị: 8');
    expect(screen.getByRole('row', { name: /^H ×2/ })).toHaveTextContent('2 (đạt)');
    fireEvent.click(screen.getByRole('button', { name: 'BF₃' }));
    expect(container).toHaveTextContent('Ngoại lệ — B: 6 electron (ít hơn 8)');
    expect(screen.getByRole('img', { name: /Công thức Lewis BF₃/ })).toBeInTheDocument();
  });

  it('ionic: Al and O give Al₂O₃ with noble-gas ions', () => {
    const { container } = render(
      <>
        <IonicStage />
        <IonicPanel />
      </>,
    );
    fireEvent.change(screen.getByLabelText('Kim loại'), { target: { value: 'Al' } });
    fireEvent.change(screen.getByLabelText('Phi kim'), { target: { value: 'O' } });
    expect(container).toHaveTextContent('2 × (+3) + 3 × (−2) = 0 → Al₂O₃');
    expect(container).toHaveTextContent('Al³⁺: 1s² 2s² 2p⁶');
    expect(container).toHaveTextContent('Al³⁺ (giống khí hiếm Ne)');
    expect(container).toHaveTextContent('O²⁻ (giống khí hiếm Ne)');
    fireEvent.change(screen.getByLabelText('Phi kim'), { target: { value: 'I' } });
    expect(screen.getByRole('note')).toHaveTextContent('nghiêng về cộng hóa trị phân cực');
    // Where each charge comes from: the page of the textbook, or the second source.
    expect(container).toHaveTextContent('Al³⁺: SGK Bài 11 tr. 51: Al → Al³⁺ + 3e');
    expect(container).toHaveTextContent('I⁻: SGK không in ion này');
  });

  it('ionic: atom and ion are drawn on one scale, so Na⁺ is smaller than Na (053)', () => {
    const { container } = render(<IonicStage />);
    const outer = (kind: string) =>
      Math.max(
        ...[
          ...container.querySelectorAll(
            `[data-atom="${kind}"] .shells__ring:not(.shells__ring--empty)`,
          ),
        ].map((c) => Number(c.getAttribute('r'))),
      );
    act(() => {
      ionicClock.seek(0);
    });
    const box = container.querySelector('svg.shells')?.getAttribute('viewBox');
    const atoms = [outer('metal'), outer('nonmetal')];
    expect(
      screen.getByRole('img', { name: '1 Na (2, 8, 1) · 1 Cl (2, 8, 7)' }),
    ).toBeInTheDocument();
    act(() => {
      ionicClock.seek(1);
    });
    expect(screen.getByRole('img', { name: '1 Na⁺ (2, 8) · 1 Cl⁻ (2, 8, 8)' })).toBeInTheDocument();
    expect(container.querySelector('svg.shells')?.getAttribute('viewBox')).toBe(box);
    expect(outer('metal')).toBeLessThan(atoms[0] ?? 0);
    expect(outer('nonmetal')).toBe(atoms[1]);
  });

  it('covalent: σ/π totals and the HF exception in the bond table', () => {
    const { container } = render(
      <>
        <CovalentPanel />
        <CovalentBottom />
      </>,
    );
    expect(screen.getByRole('row', { name: /Liên kết σ/ })).toHaveTextContent('5');
    expect(screen.getByRole('row', { name: /Liên kết π/ })).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'HF' }));
    expect(container).toHaveTextContent('ion (ngoại lệ)');
    expect(container).toHaveTextContent('1,78');
  });

  it('forces: values as the sources give them, °C or K, the gaps said', () => {
    const { container } = render(
      <>
        <ForcesPanel />
        <ForcesBottom />
      </>,
    );
    expect(screen.getByRole('row', { name: /^NH₃/ })).toHaveTextContent('−33,35');
    expect(screen.getByRole('row', { name: /^NH₃/ })).toHaveTextContent('Merck Index');
    expect(screen.getByRole('row', { name: /^H₂Te/ })).toHaveTextContent(
      'Chưa có số liệu có nguồn',
    );
    expect(container).toHaveTextContent('Average of 13 values');
    // The source types a hyphen ("-112 °C"); the table writes a minus sign.
    expect(screen.getByRole('row', { name: /^SiH₄/ })).toHaveTextContent('−112 °C');
    // The textbook's value is shown; NIST's is named as the second source.
    const h2s = screen.getByRole('row', { name: /^H₂S\s/ });
    expect(h2s).toHaveTextContent('−60,75 °C');
    expect(h2s).toHaveTextContent('SGK: SGK Hóa học 10');
    expect(h2s).toHaveTextContent('Bảng 13.1, tr. 65');
    expect(h2s).toHaveTextContent('Nguồn thứ hai: 212.87 K (−60,28 °C) — NIST WebBook');
    expect(screen.getByRole('row', { name: /^HF/ })).toHaveTextContent('Bảng 22.2, tr. 113');
    fireEvent.click(screen.getByRole('radio', { name: 'K' }));
    expect(screen.getByRole('row', { name: /^NH₃/ })).toHaveTextContent('239,8');
    // Each value keeps exactly the decimals its source printed (#255 review).
    const cell = (name: RegExp) => screen.getByRole('row', { name }).querySelectorAll('td')[2];
    expect(cell(/^GeH₄/)).toHaveTextContent(/^185,0$/);
    expect(cell(/^SbH₃/)).toHaveTextContent(/^256$/);
    expect(cell(/^H₂O/)).toHaveTextContent(/^373$/);
    fireEvent.click(screen.getByRole('radio', { name: '°C' }));
    expect(cell(/^CH₄/)).toHaveTextContent(/^−161,58$/);
    expect(cell(/^HF/)).toHaveTextContent(/^19,5$/);
  });
});
