import { TriangleAlert } from 'lucide-react';
import { useLocalized } from '@/app/i18n/localized';
import type { ParsedEquation, Species } from '../balance';
import { L } from '../common';
import { ionHint, ionSuggestion } from '../formula';

/** "Cu2+" typed for Cu²⁺: how SimLab read it, and a button that rewrites the equation. */
export function IonNote({ eq, onFix }: { eq: ParsedEquation; onFix: (equation: string) => void }) {
  const Lz = useLocalized();
  const hint = ionHint([...eq.reactants, ...eq.products].map((s) => s.text));
  if (!hint) return null;
  const side = (list: Species[]) =>
    list.map((s) => `${String(s.given ?? '')}${ionSuggestion(s.text) ?? s.text}`).join(' + ');
  return (
    <p className="chem-note chem-note--warn" role="note">
      <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
      <span>
        {Lz(hint)}{' '}
        <button
          type="button"
          className="link-button"
          onClick={() => {
            onFix(`${side(eq.reactants)} ${eq.reversible ? '<=>' : '->'} ${side(eq.products)}`);
          }}
        >
          {Lz(L('Sửa thành ion', 'Rewrite as ions'))}
        </button>
      </span>
    </p>
  );
}
