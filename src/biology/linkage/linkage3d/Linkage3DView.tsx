/**
 * The 3D view of "Liên kết gene và hoán vị gene", testcross tab (three.js side, loaded when the
 * learner picks 3D): the lesson's own F1 parent and crossover share (`useLinkage`), along the
 * four steps of the time bar from prophase I to the offspring Fa.
 */
import type { ReactNode } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { useStory } from '@/biology/view3d/useStory';
import { L } from '../../common';
import { linkageClock, linkageStory } from '../clock';
import { ONE_EGG, PHENOTYPE, frequencyFromCells } from '../model';
import { useLinkage } from '../store';
import { VIEW_DIR } from './layout';
import { buildLinkageScene } from './scene';

const COLOURS = L(
  'Màu cam: phần NST mang B, V; màu xanh: phần mang b, v (dải đậm: allele trội, dải sáng: allele lặn).',
  'Orange: the parts of the chromosomes carrying B, V; blue: those carrying b, v (dark band: dominant allele, light band: recessive).',
);
/** The one line under the picture: what its colours and heights mean, and that it is a drawing. */
const SUMMARY = L(
  'Hình minh họa · Cam: phần mang B, V · Xanh: phần mang b, v · Độ cao cột: tỉ lệ giao tử',
  'Illustration · Orange: parts with B, V · Blue: parts with b, v · Column height: gamete share',
);
const COLUMNS = L(
  'Độ cao cột là tỉ lệ giao tử do app tính, cũng là tỉ lệ kiểu hình ở Fa.',
  'Column height: the share of that gamete, computed by the app, also the share of its class in Fa.',
);
const DRAWN = L(
  'Minh họa: một tế bào có trao đổi chéo (tế bào không trao đổi chéo chỉ cho BV hoặc bv), ruồi Fa đều vẽ con cái, hình dạng, kích thước, chuyển động.',
  'Illustration: one cell with a crossover (a cell without one gives only BV or bv), Fa flies all drawn as females, shapes, sizes and motion.',
);
const DRAWN_NONE = L(
  'Minh họa: tế bào, ruồi Fa đều vẽ con cái, hình dạng, kích thước, chuyển động.',
  'Illustration: the cell, Fa flies all drawn as females, shapes, sizes and motion.',
);

export function Linkage3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const parent = useLinkage((s) => s.parent);
  const cells = useLinkage((s) => s.cells);
  const story = useStory(useLinkage, linkageClock, linkageStory({ parent, cells }));
  const crossing = parent === 'male' ? 0 : cells;
  const f = frequencyFromCells(crossing);
  // Two decimals, as in the 2D view: the shares shown add up to 100 %.
  const percent = (x: number) =>
    `${formatNumber(locale, 100 * x, { maximumSignificantDigits: 4 })} %`;
  const frequency = L(
    `${percent(crossing)} tế bào có trao đổi chéo → f = ${percent(f)}`,
    `cells with a crossover: ${percent(crossing)} → f = ${percent(f)}`,
  );
  return (
    <Bio3DView
      lesson="geneLinkage"
      scene={{
        build: (kit: SceneKit) =>
          buildLinkageScene(kit, {
            f,
            parent,
            texts: {
              percent,
              crossover: Lz(L('trao đổi chéo', 'crossing over')),
              phenotype: (g) => Lz(PHENOTYPE[g]),
            },
          }),
        buildKey: `${String(f)}|${parent}|${locale}`,
        label,
        time: story.time,
        clock: story.clock,
        viewDir: VIEW_DIR,
        aspect: 1.7,
      }}
      top={
        <>
          {top}
          <span className="chem-chip">{Lz(frequency)}</span>
        </>
      }
      caption={[
        COLOURS,
        COLUMNS,
        ...(parent === 'female' ? [ONE_EGG] : []),
        f > 0 ? DRAWN : DRAWN_NONE,
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={Lz(SUMMARY)}
    />
  );
}
