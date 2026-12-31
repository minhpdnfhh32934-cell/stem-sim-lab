import { formatNumber } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { temperatureClock } from '../temperature';
import {
  AMINE_MARKS,
  setAmine,
  setAminoAcid,
  useAmineStore,
  useAminoAcidStore,
  type AminoAcidState,
} from './store';

/** The amines of Bảng 8.1 boil one after another; names and isomers stand still. */
export const amineClock = temperatureClock(
  useAmineStore,
  'temperatureC',
  ({ tab }) => (tab === 'properties' ? AMINE_MARKS : []),
  setAmine,
);

/** The pH around glycine rises from 0 to 14; a peptide stands still. */
export const aminoAcidClock = storeClock<AminoAcidState>(
  useAminoAcidStore,
  ({ tab, pH }) =>
    tab === 'aminoAcids'
      ? {
          kind: 'sweep',
          at: pH,
          from: 0,
          to: 14,
          step: 1,
          fine: 0.1,
          seconds: 12,
          text: L(`pH = ${formatNumber('vi', pH)}`, `pH = ${formatNumber('en', pH)}`),
        }
      : null,
  (pH) => ({ pH }),
  setAminoAcid,
);
