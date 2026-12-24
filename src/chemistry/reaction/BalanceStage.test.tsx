import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BalanceStage } from './BalanceStage';
import { useReactionStore } from './store';

const DEFAULT = useReactionStore.getState().equation;
afterEach(() => {
  act(() => {
    useReactionStore.setState({ equation: DEFAULT });
  });
});

const show = (equation: string) => {
  useReactionStore.setState({ equation });
  return render(<BalanceStage />).container;
};
const line = (c: HTMLElement) => c.querySelector('.rx-eq')?.textContent;

describe('BalanceStage: ion charges typed the usual way', () => {
  it('says how Cu2+ was read and rewrites it as an ion on request', () => {
    const c = show('Zn + Cu2+ -> Zn2+ + Cu');
    expect(line(c)).toBe('2Zn + Cu₂⁺ → Zn₂⁺ + 2Cu');
    expect(screen.getByText(/Mình đọc Cu2\+, Zn2\+ là Cu₂⁺, Zn₂⁺/)).toHaveTextContent('Cu^2+');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa thành ion' }));
    expect(line(c)).toBe('Zn + Cu²⁺ → Zn²⁺ + Cu');
    expect(screen.queryByText(/Mình đọc/)).toBeNull();
  });

  it('also when the misreading cannot be balanced, and keeps coefficients and ⇌', () => {
    const c = show('Ba2+ + SO42- <=> BaSO4');
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể cân bằng');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa thành ion' }));
    expect(line(c)).toBe('Ba²⁺ + SO₄²⁻ ⇌ BaSO₄');
  });

  it('gives no verdict on the coefficients before the charges are settled', () => {
    show('Cu + 2Ag+ -> Cu2+ + 2Ag');
    expect(screen.queryByText(/Hệ số bạn nhập/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa thành ion' }));
    expect(screen.getByText('Hệ số bạn nhập đúng.')).toBeInTheDocument();
  });

  it.each([
    ['Fe3+ + H2O <=> Fe(OH)2+ + H+', 'Fe³⁺ + H₂O ⇌ Fe(OH)²⁺ + H⁺'],
    ['1Al^3+ + H2O <=> Al(OH)2+ + H+', 'Al³⁺ + H₂O ⇌ Al(OH)²⁺ + H⁺'],
  ])('hydrolysis %s: the hydroxo ion is asked about too', (typed, meant) => {
    const c = show(typed);
    expect(screen.getByText(/Mình đọc .*\(OH\)₂⁺/)).toHaveTextContent('(OH)^2+');
    expect(screen.queryByText(/Hệ số bạn nhập/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa thành ion' }));
    expect(line(c)).toBe(meant);
    expect(screen.queryByText(/chưa đúng/)).toBeNull();
  });
});

describe('BalanceStage: ions read as meant', () => {
  it.each([
    ['2Al + 2OH- + 6H2O -> 2Al(OH)4- + 3H2', '2Al + 2OH⁻ + 6H₂O → 2Al(OH)₄⁻ + 3H₂'],
    ['1Al(OH)3 + 1OH- -> 1Al(OH)4-', 'Al(OH)₃ + OH⁻ → Al(OH)₄⁻'],
    ['Ag+ + 2NH3 -> Ag(NH3)2+', 'Ag⁺ + 2NH₃ → Ag(NH₃)₂⁺'],
    ['1I2 + I- -> I3-', 'I₂ + I⁻ → I₃⁻'],
    ['Cu + 2Ag+ -> Cu 2+ + 2Ag', 'Cu + 2Ag⁺ → Cu²⁺ + 2Ag'],
    ['2Al + 3Cu 2+ -> 2Al 3+ + 3Cu', '2Al + 3Cu²⁺ → 2Al³⁺ + 3Cu'],
    ['1Ba^2+ + SO4 2- -> BaSO4', 'Ba²⁺ + SO₄²⁻ → BaSO₄'],
    ['1NH 4+ + 1OH- -> 1NH3 + 1H2O', 'NH₄⁺ + OH⁻ → NH₃ + H₂O'],
    ['3Cu + 8H+ + 2NO 3 - -> 3Cu^2+ + 2NO + 4H2O', '3Cu + 8H⁺ + 2NO₃⁻ → 3Cu²⁺ + 2NO + 4H₂O'],
  ])('%s: no hint, and the coefficients are confirmed', (equation, shown) => {
    const c = show(equation);
    expect(line(c)).toBe(shown);
    expect(screen.queryByText(/Mình đọc/)).toBeNull();
    expect(screen.getByText('Hệ số bạn nhập đúng.')).toBeInTheDocument();
  });

  it('a charge after a space is found in the library', () => {
    show('Zn + Cu 2+ -> Zn 2+ + Cu');
    expect(screen.getByText(/Có trong thư viện đã kiểm chứng/)).toBeInTheDocument();
  });
});

describe('BalanceStage: coefficients typed by the learner', () => {
  it('an omitted coefficient is 1', () => {
    show('2H2 + O2 -> 3H2O');
    expect(screen.getByText(/Hệ số bạn nhập chưa đúng/)).toBeInTheDocument();
  });
  it('right ones are confirmed', () => {
    show('C3H8 + 5O2 -> 3CO2 + 4H2O');
    expect(screen.getByText('Hệ số bạn nhập đúng.')).toBeInTheDocument();
  });
  it('none typed: no verdict', () => {
    show('Fe + O2 -> Fe2O3');
    expect(screen.queryByText(/Hệ số bạn nhập/)).toBeNull();
  });
});

describe('BalanceStage: an unreadable equation is explained in Vietnamese', () => {
  it.each([
    ['H2 + O2', 'cần đúng một mũi tên'],
    ['H2 + O2 ->', 'mỗi vế cần có ít nhất một chất'],
    ['Fe+O2->Fe2O3', 'hãy đặt dấu cách hai bên dấu “+”'],
    ['Zn(r) + HCl -> ZnCl2 + H2', 'mình không hiểu “r”'],
    ['Xy -> H2', 'không có nguyên tố “X”'],
    ['0.5O2 -> O2', 'hệ số phải là số nguyên'],
    ['0O2 -> O2', 'hệ số không thể bằng 0'],
    ['Ca(OH2 -> CaO', 'ngoặc chưa khớp'],
    ['CuSO4. -> CuSO4', 'đặt sai chỗ'],
    ['2 -> H2', 'không thấy nguyên tố nào'],
  ])('%s', (equation, reason) => {
    show(equation);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(reason);
    expect(alert.textContent).not.toMatch(
      /need|unexpected|unknown|unbalanced|must|cannot|sides|misplaced|elements/,
    );
  });
});
