import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { TITLE as DECAY_TITLE } from './decay/card';
import { decayClock } from './decay/clock';
import { setDecay, useDecayStore } from './decay/store';
import { DecayBottom, DecayPanel, DecayStage } from './decay/views';
import { L, TITLE } from './nucleus/card';
import { nucleusClock } from './nucleus/clock';
import { setNucleus, useNucleusStore } from './nucleus/store';
import { NucleusBottom, NucleusPanel, NucleusStage } from './nucleus/views';

/** VL12 Bài 21–22: the nucleus, nuclear reactions, mass defect and binding energy. */
export const nucleus: ModuleView = {
  title: TITLE,
  Stage: NucleusStage,
  Panel: NucleusPanel,
  Bottom: NucleusBottom,
  bottomTitle: L('Bảng số liệu', 'Data table'),
  state: bindStore(useNucleusStore, ['tab', 'symbol', 'reaction', 'massOf', 'fuelKg'], setNucleus),
  clock: nucleusClock,
};

/** VL12 Bài 23: the decay law, activity, randomness and radiation safety. */
export const radioactivity: ModuleView = {
  title: DECAY_TITLE,
  Stage: DecayStage,
  Panel: DecayPanel,
  Bottom: DecayBottom,
  bottomTitle: L('Bảng số liệu', 'Data table'),
  state: bindStore(
    useDecayStore,
    ['tab', 'source', 'T', 'unit', 't', 'N0', 'leftPct', 'after', 'seed', 'dose1', 'd1', 'd2'],
    setDecay,
  ),
  clock: decayClock,
};
