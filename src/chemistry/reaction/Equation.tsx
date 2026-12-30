import { formatFormula } from '../formula';
import type { Reaction } from '../data/reactions';

/**
 * "2H₂ + O₂ → 2H₂O" with typographic formulas. With `counted`, only the first substances are at full
 * strength: those whose atoms are in the count so far.
 */
export function EquationText({
  r,
  className,
  counted = Infinity,
}: {
  r: Pick<Reaction, 'reactants' | 'products' | 'reversible'>;
  className?: string;
  counted?: number;
}) {
  const side = (terms: Reaction['reactants'], before = 0) =>
    terms.map((t, i) => (
      <span key={i} className={before + i < counted ? undefined : 'rx-eq__later'}>
        {i > 0 && <span className="rx-eq__plus"> + </span>}
        {t.coef > 1 && <span className="rx-eq__coef">{t.coef}</span>}
        <span className="rx-eq__formula">{formatFormula(t.formula)}</span>
      </span>
    ));
  return (
    <p className={`rx-eq ${className ?? ''}`}>
      {side(r.reactants)}
      <span className="rx-eq__arrow">{r.reversible ? ' ⇌ ' : ' → '}</span>
      {side(r.products, r.reactants.length)}
    </p>
  );
}
