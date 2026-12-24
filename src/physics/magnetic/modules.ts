import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { L, TITLE } from './card';
import { magneticClock } from './clock';
import { setMagnetic, useMagneticStore } from './store';
import { MagneticBottom, MagneticPanel, MagneticStage } from './views';

/** VL12 Bài 15: the force on a current-carrying wire, F = BIL sinα, and measuring B. */
export const magneticForce: ModuleView = {
  title: TITLE,
  Stage: MagneticStage,
  Panel: MagneticPanel,
  Bottom: MagneticBottom,
  bottomTitle: L('Bảng số liệu', 'Data table'),
  clock: magneticClock,
  state: bindStore(useMagneticStore, ['tab', 'B', 'I', 'L', 'alpha', 'reversed'], setMagnetic),
};
