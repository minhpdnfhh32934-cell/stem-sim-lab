import { bindStore } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { centralDogmaClock, pointMutationClock } from './central/clock';
import { useDogmaStore } from './central/state';
import { STAGES, type Division } from './division/division';
import { DIVISION, meiosisClock, mitosisClock } from './division/clock';
import { PAIR_CHOICES, type DivisionState } from './division/state';
import { logisticClock, lvClock } from './ecology/clock';
import { useLogistic, useLv } from './ecology/store';
import { enzymeClock } from './enzyme/clock';
import { useEnzyme } from './enzyme/store';
import { driftClock, hwClock, mendelClock } from './genetics/clock';
import { useDrift, useHw, useMendel } from './genetics/store';
import { transportClock } from './transport/clock';
import { useTransport } from './transport/store';
import {
  restoreDogma,
  restoreDrift,
  restoreEnzyme,
  restoreHardyWeinberg,
  restoreLogistic,
  restoreLotkaVolterra,
  restoreMendel,
  restoreTransport,
} from './restoreBounds';
import { CellPanel, CellStage } from './cell/CellViews';
import { restoreCell, useCell } from './cell/store';
import { zoomClock } from './cell/zoom/clock';
import { CellZoomPanel, CellZoomStage } from './cell/zoom/ZoomViews';
import { restoreZoom, useCellZoom } from './cell/zoom/store';
import {
  CentralDogmaPanel,
  CentralDogmaStage,
  MutationPanel,
  MutationStage,
} from './central/views';
import { CodeTableBottom } from './central/DogmaViews';
import { L } from './common';
import {
  MeiosisBottom,
  MeiosisPanel,
  MeiosisStage,
  MitosisBottom,
  MitosisPanel,
  MitosisStage,
} from './division/views';
import {
  LogisticBottom,
  LogisticPanel,
  LogisticStage,
  LotkaVolterraBottom,
  LotkaVolterraPanel,
  LotkaVolterraStage,
} from './ecology/EcologyViews';
import {
  MichaelisMentenBottom,
  MichaelisMentenPanel,
  MichaelisMentenStage,
} from './enzyme/EnzymeViews';
import {
  DriftBottom,
  DriftPanel,
  DriftStage,
  HardyWeinbergPanel,
  HardyWeinbergStage,
  MendelPanel,
  MendelStage,
} from './genetics/GeneticsViews';
import {
  DiffusionOsmosisBottom,
  DiffusionOsmosisPanel,
  DiffusionOsmosisStage,
} from './transport/TransportViews';

const intIn = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * Files (and history entries) are untrusted input: drop values the views cannot show — 2n
 * outside the selector, a stage index outside this division's stages, unknown cell types.
 */
function restoreDivision(kind: Division, patch: Partial<DivisionState & { index: number }>): void {
  const clean = { ...patch };
  if (clean.pairs !== undefined && !(PAIR_CHOICES as readonly number[]).includes(clean.pairs))
    delete clean.pairs;
  if (clean.index !== undefined && !intIn(clean.index, 0, STAGES[kind].length - 1))
    delete clean.index;
  const cellType: unknown = clean.cellType;
  if (cellType !== undefined && cellType !== 'animal' && cellType !== 'plant')
    delete clean.cellType;
  const notBoolean = (v: unknown) => v !== undefined && typeof v !== 'boolean';
  if (notBoolean(clean.view3d)) delete clean.view3d;
  if (notBoolean(clean.meiosisView3d)) delete clean.meiosisView3d;
  if (notBoolean(clean.crossover)) delete clean.crossover;
  DIVISION[kind].store.setState(clean);
}

const division = bindStore(
  DIVISION.meiosis.store,
  ['pairs', 'crossover', 'seed', 'index', 'meiosisView3d'],
  (patch) => {
    restoreDivision('meiosis', patch);
  },
);
const mitosisState = bindStore(
  DIVISION.mitosis.store,
  ['pairs', 'crossover', 'seed', 'index', 'cellType', 'view3d'],
  (patch) => {
    restoreDivision('mitosis', patch);
  },
);
const dogma = bindStore(
  useDogmaStore,
  ['input', 'strand', 'kind', 'pos', 'bases', 'count', 'view3d'],
  restoreDogma,
);

export const mitosis: ModuleView = {
  title: L('Nguyên phân', 'Mitosis'),
  Stage: MitosisStage,
  Panel: MitosisPanel,
  Bottom: MitosisBottom,
  bottomTitle: L('Bảng số lượng', 'Counts table'),
  clock: mitosisClock,
  state: mitosisState,
};
export const meiosis: ModuleView = {
  title: L('Giảm phân', 'Meiosis'),
  Stage: MeiosisStage,
  Panel: MeiosisPanel,
  Bottom: MeiosisBottom,
  bottomTitle: L('Bảng số lượng', 'Counts table'),
  clock: meiosisClock,
  state: division,
};
export const centralDogma: ModuleView = {
  title: L('DNA → mRNA → Protein', 'DNA → mRNA → protein'),
  Stage: CentralDogmaStage,
  Panel: CentralDogmaPanel,
  Bottom: CodeTableBottom,
  bottomTitle: L('Bảng mã di truyền', 'Genetic code'),
  clock: centralDogmaClock,
  state: dogma,
};
export const pointMutation: ModuleView = {
  title: L('Đột biến điểm', 'Point mutations'),
  Stage: MutationStage,
  Panel: MutationPanel,
  Bottom: CodeTableBottom,
  bottomTitle: L('Bảng mã di truyền', 'Genetic code'),
  clock: pointMutationClock,
  state: dogma,
};
export const mendel: ModuleView = {
  title: L('Di truyền Mendel', 'Mendelian genetics'),
  Stage: MendelStage,
  Panel: MendelPanel,
  clock: mendelClock,
  state: bindStore(useMendel, ['loci', 'dominance', 'p1', 'p2', 'n', 'view3d'], restoreMendel),
};
export const hardyWeinberg: ModuleView = {
  title: L('Định luật Hardy–Weinberg', 'Hardy–Weinberg principle'),
  Stage: HardyWeinbergStage,
  Panel: HardyWeinbergPanel,
  clock: hwClock,
  state: bindStore(useHw, ['AA', 'Aa', 'aa', 'N'], restoreHardyWeinberg),
};
export const geneticDrift: ModuleView = {
  title: L('Phiêu bạt di truyền', 'Genetic drift'),
  Stage: DriftStage,
  Panel: DriftPanel,
  Bottom: DriftBottom,
  bottomTitle: L('Tỉ lệ dị hợp trung bình', 'Mean heterozygosity'),
  clock: driftClock,
  state: bindStore(useDrift, ['N', 'p0', 'generations', 'runs', 'seed'], restoreDrift),
};
export const logisticGrowth: ModuleView = {
  title: L('Tăng trưởng logistic', 'Logistic growth'),
  Stage: LogisticStage,
  Panel: LogisticPanel,
  Bottom: LogisticBottom,
  bottomTitle: L('Tốc độ tăng theo số cá thể', 'Growth rate vs population size'),
  clock: logisticClock,
  state: bindStore(useLogistic, ['N0', 'r', 'K', 'tEnd'], restoreLogistic),
};
export const lotkaVolterra: ModuleView = {
  title: L('Con mồi – vật ăn thịt (Lotka–Volterra)', 'Predator–prey (Lotka–Volterra)'),
  Stage: LotkaVolterraStage,
  Panel: LotkaVolterraPanel,
  Bottom: LotkaVolterraBottom,
  bottomTitle: L('Số cá thể theo thời gian', 'Populations over time'),
  clock: lvClock,
  state: bindStore(
    useLv,
    ['alpha', 'beta', 'delta', 'gamma', 'x0', 'y0', 'tEnd'],
    restoreLotkaVolterra,
  ),
};
export const michaelisMenten: ModuleView = {
  title: L('Động học enzyme (Michaelis–Menten)', 'Enzyme kinetics (Michaelis–Menten)'),
  Stage: MichaelisMentenStage,
  Panel: MichaelisMentenPanel,
  Bottom: MichaelisMentenBottom,
  bottomTitle: L('Đồ thị Lineweaver–Burk', 'Lineweaver–Burk plot'),
  clock: enzymeClock,
  state: bindStore(
    useEnzyme,
    ['vmax', 'km', 'kind', 'inhibitor', 'ki', 's0', 'view', 'view3d'],
    restoreEnzyme,
  ),
};
export const diffusionOsmosis: ModuleView = {
  title: L('Khuếch tán & thẩm thấu', 'Diffusion & osmosis'),
  Stage: DiffusionOsmosisStage,
  Panel: DiffusionOsmosisPanel,
  Bottom: DiffusionOsmosisBottom,
  bottomTitle: L('Diễn biến theo thời gian', 'Time course'),
  clock: transportClock,
  state: bindStore(
    useTransport,
    ['mode', 'pores', 'particles', 'c1', 'c2', 'v1', 'v2', 'pa', 'c0', 'i', 'tC', 'h0', 'view3d'],
    restoreTransport,
  ),
};
export const cellStructure: ModuleView = {
  title: L('Tế bào nhân sơ và nhân thực', 'Prokaryotic and eukaryotic cells'),
  Stage: CellStage,
  Panel: CellPanel,
  // Files are untrusted: restoreCell ignores a `kind` that is not one of the three cells.
  state: bindStore(useCell, ['kind'], restoreCell),
};
export const cellToDna: ModuleView = {
  title: L('Từ tế bào đến DNA', 'From cell to DNA'),
  Stage: CellZoomStage,
  Panel: CellZoomPanel,
  // Files are untrusted: restoreZoom ignores a `level` that is not one of the six.
  state: bindStore(useCellZoom, ['level'], restoreZoom),
  clock: zoomClock,
};
