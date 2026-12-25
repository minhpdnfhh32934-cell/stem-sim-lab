/**
 * The 3D view of "Di truyền giới tính và liên kết với giới tính" (three.js side, loaded when the
 * learner picks 3D): the lesson's own cross (`useSexLinked`), worked out by `cross()`, played in
 * four steps from the parents to their children.
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { StepPlayer } from '@/biology/view3d/primitives/StepPlayer';
import { useStepPlayback } from '@/biology/view3d/primitives/stepPlayback';
import { L } from '../../common';
import { useSexLinked } from '../store';
import { STEPS, TOTAL, VIEW_DIR } from './layout';
import { buildSexLinkedScene } from './scene';

const CAPTION = L(
  'NST màu cam nhận từ mẹ, màu xanh nhận từ bố: con đực luôn nhận X từ mẹ. Dải trên X là allele (A đậm, a sáng); Y không mang allele của gene này. Hình dạng, kích thước và chuyển động chỉ để minh họa.',
  'Orange chromosomes come from the mother, blue ones from the father: a son always gets his X from his mother. The band on X is the allele (A dark, a light); Y carries no allele of this gene. Shapes, sizes and motion are illustrations.',
);

const STEP_NAME = {
  parents: L('Bố mẹ', 'Parents'),
  gametes: L('Giao tử', 'Gametes'),
  fertilisation: L('Thụ tinh', 'Fertilisation'),
  children: L('Đời con', 'Offspring'),
} as const;
const PLAYER_STEPS = STEPS.map((s) => ({ name: STEP_NAME[s.id], end: s.end }));

export function SexLinked3DView({ top, label }: { top: ReactNode; label: string }) {
  const Lz = useLocalized();
  const { mother, father } = useSexLinked();
  const cross = `${mother}|${father}`;
  const playback = useStepPlayback(TOTAL, cross);
  const texts = {
    red: Lz(L('mắt đỏ', 'red eyes')),
    white: Lz(L('mắt trắng', 'white eyes')),
    mother: '♀',
    father: '♂',
    quarter: '1/4',
    eggs: Lz(L('trứng', 'eggs')),
    sperm: Lz(L('tinh trùng', 'sperm')),
  };
  return (
    <Bio3DView
      lesson="sexLinkage"
      scene={{
        build: (kit: SceneKit) => buildSexLinkedScene(kit, { mother, father, texts }),
        buildKey: `${cross}|${texts.eggs}`,
        label,
        time: playback.t,
        clock: playback.playing ? playback.now : undefined,
        viewDir: VIEW_DIR,
        aspect: 1.7,
      }}
      top={top}
      bottom={
        <StepPlayer
          playback={playback}
          steps={PLAYER_STEPS}
          play={L('Phát phép lai', 'Play the cross')}
        />
      }
      caption={Lz(CAPTION)}
    />
  );
}
