import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { L, TITLE } from './card';
import { fourierClock } from './clock';
import { setFourier, useFourierStore } from './store';
import { FourierBottom, FourierPanel, FourierStage } from './views';

/** A physics lesson drawn by its own view: no evolution in time, a sum that builds up. */
export const fourierSeries: ModuleView = {
  title: TITLE,
  Stage: FourierStage,
  Panel: FourierPanel,
  Bottom: FourierBottom,
  bottomTitle: L('Các họa âm', 'Harmonics'),
  clock: fourierClock,
  state: bindStore(useFourierStore, ['wave', 'N', 'f1', 'showHarmonics'], setFourier),
};
