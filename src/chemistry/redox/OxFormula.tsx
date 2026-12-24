import { useLocalized } from '@/app/i18n/localized';
import { L } from '../common';
import { formatFormula } from '../formula';
import { signed } from './oxidation';

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const sub = (digits: string) => digits.replace(/\d/g, (d) => SUB[Number(d)] ?? d);

/**
 * A formula with each element's oxidation number written above its symbol, as the book does
 * (SGK tr. 71–74). `values` undefined: the rules did not decide, a "?" is written instead.
 */
export function OxFormula({
  formula,
  values,
  coef,
}: {
  formula: string;
  values: ReadonlyMap<string, number> | undefined;
  coef?: number;
}) {
  const Lz = useLocalized();
  const body = formula.replace(/\^.*$/, '');
  const charge = formatFormula(formula).slice(formatFormula(body).length);
  const tokens = [...body.matchAll(/([A-Z][a-z]?)|(\d+)|([^A-Za-z\d])/g)];
  // Where a symbol stands among the formula's symbols decides which way its number may reach out.
  const symbols = tokens.filter((m) => m[1]);
  const placeOf = (m: RegExpExecArray): string => {
    const k = symbols.indexOf(m);
    if (symbols.length < 2) return '';
    if (k === 0) return ' ox-atom--first';
    if (k === symbols.length - 1) return ' ox-atom--last';
    return symbols.length === 3 ? ' ox-atom--mid' : '';
  };
  // Over a one-letter middle symbol the number is wider than the letter ("+5" of HNO₃).
  const narrow = symbols.length === 3 && symbols[1]?.[1]?.length === 1;
  // Elements in the order the formula writes them ("Fe₂O₃: Fe +3, O −2").
  const order = [...new Set(tokens.flatMap((m) => (m[1] ? [m[1]] : [])))];
  // Read as one item: "2KMnO₄: K +1, Mn +7, O −2", or "… chưa xác định" when the rules stop.
  const name = `${coef !== undefined && coef > 1 ? String(coef) : ''}${formatFormula(formula)}`;
  const label = values
    ? `${name}: ${order.map((el) => `${el} ${signed(values.get(el) ?? 0)}`).join(', ')}`
    : `${name}: ${Lz(L('chưa xác định số oxi hóa', 'oxidation numbers undecided'))}`;
  return (
    <span
      className={`ox-formula${narrow ? ' ox-formula--narrow' : ''}`}
      role="group"
      aria-label={label}
    >
      {coef !== undefined && coef > 1 && (
        <span className="rx-eq__coef" aria-hidden="true">
          {coef}
        </span>
      )}
      {tokens.map((m, i) => {
        const [text, el, digits] = m;
        // An element's index is drawn inside its column, right against the symbol.
        if (digits && tokens[i - 1]?.[1]) return null;
        if (el) {
          const v = values?.get(el);
          return (
            <span key={i} className={`ox-atom${placeOf(m)}`}>
              <span className="ox-atom__n" aria-hidden="true">
                {v === undefined ? '?' : signed(v)}
              </span>
              <span aria-hidden="true">
                {el}
                {sub(tokens[i + 1]?.[2] ?? '')}
              </span>
            </span>
          );
        }
        return (
          <span key={i} className="ox-formula__rest" aria-hidden="true">
            {digits ? sub(digits) : text}
          </span>
        );
      })}
      {charge && (
        <span className="ox-formula__rest" aria-hidden="true">
          {charge}
        </span>
      )}
    </span>
  );
}
