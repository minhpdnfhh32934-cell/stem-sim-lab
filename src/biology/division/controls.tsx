/** What a division lesson's 2D picture says: stage name, counts per cell, colour legend. */
import { useLocalized } from '@/app/i18n/localized';
import { L } from '../common';
import { countsOf, type StageState } from './division';
import { STAGE_NAME_2D } from './state';

export function DivisionChips({ s }: { s: StageState }) {
  const Lz = useLocalized();
  const c = countsOf(s);
  return (
    <>
      <span className="chem-chip">
        <strong>{Lz(STAGE_NAME_2D[s.stage])}</strong>
      </span>
      <span className="chem-chip">
        {c.cells} {Lz(L('tế bào', c.cells > 1 ? 'cells' : 'cell'))} · {c.chromosomes}{' '}
        {Lz(
          L(
            c.state === 'double' ? 'NST kép' : 'NST đơn',
            c.state === 'double' ? 'double chromosomes' : 'single chromosomes',
          ),
        )}
        {Lz(L(' / tế bào', ' / cell'))}
      </span>
      <span className="chem-chip bio-legend">
        {Lz(L('NST nguồn gốc', 'Chromosomes from'))}
        <span className="rx-swatch bio-swatch--m" /> {Lz(L('từ mẹ', 'the mother'))}
        <span className="rx-swatch bio-swatch--p" /> {Lz(L('từ bố', 'the father'))}
      </span>
    </>
  );
}
