/**
 * The 3D view of "Điều hòa biểu hiện gene: operon lac" (three.js side, loaded when the learner
 * picks 3D): the lesson's own store and `operon()` result, drawn by `layout` + `scene`. The story
 * that leads to the result stands where the time bar has it (`course`).
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { useStory } from '@/biology/view3d/useStory';
import { L } from '../../common';
import { operonClock } from '../clock';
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
  const lactose = useOperon((s) => s.lactose);
  const lacI = useOperon((s) => s.lacI);
  const operator = useOperon((s) => s.operator);
  const input = { lactose, lacI, operator };
  const result = operon(input);
  const steps = storyOf(result);
  const story = useStory(useOperon, operonClock, steps);
  const key = JSON.stringify(input);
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
        time: story.time,
        clock: story.clock,
        viewDir: [-0.5, 0.36, 1],
        aspect: 2,
      }}
      top={top}
      caption={
        <>
          <strong>{Lz(steps[story.step]?.text ?? L('', ''))}</strong> {Lz(CAPTION)}
        </>
      }
    />
  );
}
