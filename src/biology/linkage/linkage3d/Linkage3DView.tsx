/**
 * The 3D view of "Liên kết gene và hoán vị gene", testcross tab (three.js side, loaded when the
 * learner picks 3D): the lesson's own F1 parent and crossover share (`useLinkage`), played in four
 * steps from prophase I to the offspring Fa.
 */
import type { ReactNode } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { StepPlayer } from '@/biology/view3d/primitives/StepPlayer';
import { useStepPlayback } from '@/biology/view3d/primitives/stepPlayback';
import { L } from '../../common';
import { PHENOTYPE, frequencyFromCells } from '../model';
import { useLinkage } from '../store';
import { STEPS, TOTAL, VIEW_DIR } from './layout';
import { buildLinkageScene } from './scene';

const COLOURS = L(
  'Màu cam: phần NST mang B, V; màu xanh: phần mang b, v (dải đậm là allele trội, dải sáng là allele lặn).',
  'Orange: the parts of the chromosomes carrying B, V; blue: those carrying b, v (dark band: dominant allele, light band: recessive).',
);
const COLUMNS = L(
  'Độ cao cột là tỉ lệ mỗi loại giao tử do app tính, cũng là tỉ lệ kiểu hình ở Fa;',
  'A column is as tall as the share of its gamete, computed by the app, which is also the share of that class in Fa;',
);
const DRAWN = L(
  'một tế bào có trao đổi chéo, hình dạng, kích thước và chuyển động chỉ để minh họa.',
  'the one cell with a crossover, the shapes, sizes and motion are illustrations.',
);
const DRAWN_NONE = L(
  'tế bào, hình dạng, kích thước và chuyển động chỉ để minh họa.',
  'the cell, the shapes, sizes and motion are illustrations.',
);

const STEP_NAME = {
  prophase: L('Kì đầu I', 'Prophase I'),
  crossing: L('Trao đổi chéo', 'Crossing over'),
  gametes: L('Bốn giao tử', 'Four gametes'),
  offspring: L('Đời con Fa', 'Offspring Fa'),
} as const;
const NO_CROSSING = L('Không trao đổi chéo', 'No crossing over');
const playerSteps = (crossing: boolean) =>
  STEPS.map((s) => ({
    name: s.id === 'crossing' && !crossing ? NO_CROSSING : STEP_NAME[s.id],
    end: s.end,
  }));
const WITH = playerSteps(true);
const WITHOUT = playerSteps(false);

export function Linkage3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { parent, cells } = useLinkage();
  const f = parent === 'male' ? 0 : frequencyFromCells(cells);
  // Another parent, or crossing over at all, is another story; another share only moves the columns.
  const playback = useStepPlayback(TOTAL, `${parent}|${String(f > 0)}`, f);
  return (
    <Bio3DView
      lesson="geneLinkage"
      scene={{
        build: (kit: SceneKit) =>
          buildLinkageScene(kit, {
            f,
            parent,
            texts: {
              percent: (x) => `${formatNumber(locale, 100 * x, { maximumFractionDigits: 1 })} %`,
              crossover: Lz(L('trao đổi chéo', 'crossing over')),
              phenotype: (g) => Lz(PHENOTYPE[g]),
            },
          }),
        buildKey: `${String(f)}|${parent}|${locale}`,
        label,
        time: playback.t,
        viewDir: VIEW_DIR,
        aspect: 1.7,
      }}
      top={top}
      bottom={
        <StepPlayer
          playback={playback}
          steps={f > 0 ? WITH : WITHOUT}
          play={L('Phát giảm phân và phép lai phân tích', 'Play meiosis and the testcross')}
        />
      }
      caption={`${Lz(COLOURS)} ${Lz(COLUMNS)} ${Lz(f > 0 ? DRAWN : DRAWN_NONE)}`}
    />
  );
}
