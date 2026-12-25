/**
 * The 3D view of "Điều hòa biểu hiện gene: operon lac" (three.js side, loaded when the learner
 * picks 3D): the lesson's own store and `operon()` result, drawn by `layout` + `scene`. The story
 * that leads to the result plays once on opening and after each change.
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { StoryPlayer } from '@/biology/view3d/primitives/StoryPlayer';
import { useStory } from '@/biology/view3d/primitives/story';
import { L } from '../../common';
import { operon } from '../model';
import { useOperon } from '../store';
import { storyOf } from './layout';
import { buildOperonScene, type OperonTexts } from './scene';

const CAPTION = L(
  'Màu của cặp base chỉ vùng gene, không phải loại base. Minh họa, không theo tỉ lệ: hình dạng, số lượng, đường đi của phân tử và độ dài các vùng; bước dịch mã không vẽ.',
  'The colour of a base pair shows its region, not the kind of base. Illustration, not to scale: the molecules’ shapes, numbers and paths and the regions’ lengths; translation is not drawn.',
);

export function Operon3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const { lactose, lacI, operator } = useOperon();
  const input = { lactose, lacI, operator };
  const result = operon(input);
  const steps = storyOf(result);
  const key = JSON.stringify(input);
  const story = useStory(steps, key);
  const texts: OperonTexts = {
    lacI: Lz(L('Gene điều hòa lacI', 'Regulator gene lacI')),
    operon: Lz(L('Operon lac', 'lac operon')),
    repressor: Lz(L('Protein ức chế', 'Repressor')),
    polymerase: 'RNA polymerase',
    allolactose: 'Allolactose',
    lactose: 'Lactose',
    mrna: 'mRNA',
    broken: Lz(L('bị hỏng', 'damaged')),
  };
  return (
    <Bio3DView
      lesson="lacOperon"
      scene={{
        build: (kit: SceneKit) => buildOperonScene(kit, { input, result, texts }),
        buildKey: JSON.stringify([key, texts]),
        label,
        time: story.t,
        clock: story.playing ? story.now : undefined,
        viewDir: [-0.5, 0.36, 1],
        aspect: 2,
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
