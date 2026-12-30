/**
 * The 3D view of "Đột biến nhiễm sắc thể", structure tab (three.js side, loaded when the learner
 * picks 3D): the lesson's own mutation (`useChromosome`), the gene orders of Hình 12.1. The change
 * plays once on opening and after each choice.
 */
import { useMemo, type ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { StoryPlayer } from '@/biology/view3d/primitives/StoryPlayer';
import { useStory } from '@/biology/view3d/primitives/story';
import { L } from '../../common';
import { useChromosome } from '../store';
import { planOf, storyOf } from './change';
import { VIEW_DIR } from './layout';
import { buildChromosomeScene, type ChromosomeTexts } from './scene';

const CAPTION = L(
  'Chữ cái và thứ tự gene như Hình 12.1; đường mảnh nối mỗi gene với vị trí của nó sau đột biến. Minh họa: hình dạng NST (chỉ vẽ một chromatid), chỗ thắt (tâm động) và cách các đoạn di chuyển.',
  'Letters and gene order as in Figure 12.1; a thin line joins each gene to its place after the mutation. Illustration: the chromosomes’ shape (one chromatid drawn), the waist (centromere) and how the pieces move.',
);

export function Chromosome3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const structure = useChromosome((s) => s.structure);
  const steps = useMemo(() => storyOf(planOf(structure)), [structure]);
  const story = useStory(steps, structure);
  const texts: ChromosomeTexts = {
    before: Lz(L('Trước', 'Before')),
    after: Lz(L('Sau', 'After')),
    centromere: Lz(L('tâm động', 'centromere')),
    lost: Lz(L('đoạn bị mất', 'lost piece')),
    copy: Lz(L('đoạn lặp thêm', 'repeated piece')),
    turned: Lz(L('đoạn bị đảo', 'inverted piece')),
    moved: Lz(L('đoạn từ NST kia', 'from the other one')),
  };
  return (
    <Bio3DView
      lesson="chromosomeMutation"
      scene={{
        build: (kit: SceneKit) => buildChromosomeScene(kit, { structure, texts }),
        buildKey: JSON.stringify([structure, texts]),
        label,
        time: story.t,
        clock: story.playing ? story.now : undefined,
        viewDir: VIEW_DIR,
      }}
      top={top}
      bottom={<StoryPlayer story={story} steps={steps} />}
      caption={
        <>
          <strong>{Lz(steps[story.step]?.text ?? L('', ''))}</strong> {Lz(CAPTION)}
        </>
      }
    />
  );
}
