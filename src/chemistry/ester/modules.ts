import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { L, TITLE } from './card';
import { setEster, useEsterStore } from './store';
import { esterClock } from './story';
import { EsterBottom, EsterPanel, EsterStage } from './views';

/** HH12 Bài 1 (and the saponification of Bài 2): ester names and isomers, reactions, fats. */
export const esterLipid: ModuleView = {
  title: TITLE,
  Stage: EsterStage,
  Panel: EsterPanel,
  Bottom: EsterBottom,
  bottomTitle: L('Bảng số liệu', 'Data table'),
  clock: esterClock,
  state: bindStore(
    useEsterStore,
    ['tab', 'acyl', 'alkyl', 'n', 'acidG', 'alcoholG', 'esterG', 'fa1', 'fa2', 'fa3', 'fatG'],
    setEster,
  ),
};
