/** The control bar of a 3D story (`story.ts`). */
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useLocalized } from '@/app/i18n/localized';
import { IconButton } from '@/ui/IconButton';
import { L } from '../../common';
import type { Playback } from '../playback';
import { storySeconds, type StoryStep } from './story';

/** Play / pause, play again, the slider and which step it is. */
export function StoryPlayer({
  story,
  steps,
}: {
  story: Playback & { step: number };
  steps: readonly StoryStep[];
}) {
  const Lz = useLocalized();
  const span = storySeconds(steps);
  return (
    <div className="bio3d__player">
      <IconButton
        icon={Play}
        altIcon={Pause}
        showAlt={story.playing}
        size="lg"
        variant="solid"
        label={story.playing ? Lz(L('Tạm dừng', 'Pause')) : Lz(L('Phát diễn biến', 'Play'))}
        onClick={story.toggle}
      />
      <IconButton
        icon={RotateCcw}
        size="lg"
        label={Lz(L('Xem lại từ đầu', 'Play again'))}
        onClick={story.replay}
      />
      <input
        type="range"
        aria-label={Lz(L('Diễn biến', 'Progress'))}
        aria-valuetext={Lz(steps[story.step]?.text ?? L('', ''))}
        min={0}
        max={span}
        step={span / 400}
        value={story.t}
        onChange={(e) => {
          story.setT(Number(e.target.value));
        }}
      />
      <output aria-live="off">
        {Lz(L('Bước', 'Step'))} {story.step + 1}/{steps.length}
      </output>
    </div>
  );
}
