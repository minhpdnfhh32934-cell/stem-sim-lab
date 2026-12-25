/**
 * Play / pause, replay and one button per step of an illustrated process (each fills as its step
 * plays; pressing it shows that step finished). The state is `useStepPlayback`'s.
 */
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import type { LocalizedText } from '@/core/data/dataset';
import { IconButton } from '@/ui/IconButton';
import { cx } from '@/ui/cx';
import { L } from '../../common';
import type { Playback } from '../playback';

export interface PlayerStep {
  name: LocalizedText;
  /** When the step is finished (s); it starts where the one before ends. */
  end: number;
}

export function StepPlayer({
  playback,
  steps,
  play,
}: {
  playback: Playback;
  steps: readonly PlayerStep[];
  /** Name of the play button. */
  play: LocalizedText;
}) {
  const Lz = useLocalized();
  const { t } = playback;
  const now = steps.findIndex((s) => t <= s.end + 1e-9);
  return (
    <div className="bio3d__player">
      <IconButton
        icon={Play}
        altIcon={Pause}
        showAlt={playback.playing}
        size="lg"
        variant="solid"
        label={playback.playing ? Lz(L('Tạm dừng', 'Pause')) : Lz(play)}
        onClick={playback.toggle}
      />
      <IconButton
        icon={RotateCcw}
        size="lg"
        label={Lz(L('Phát lại từ đầu', 'Play again from the start'))}
        onClick={playback.replay}
      />
      <div
        className="m3d__stages"
        style={{ flex: 1 }}
        role="group"
        aria-label={Lz(L('Các bước', 'Steps'))}
      >
        {steps.map((s, k) => {
          const start = steps[k - 1]?.end ?? 0;
          const fill = Math.min(1, Math.max(0, (t - start) / (s.end - start)));
          return (
            <button
              key={s.name.vi}
              type="button"
              className={cx('m3d__stage', k === now && 'is-current')}
              aria-current={k === now ? 'step' : undefined}
              style={{ '--fill': fill } as CSSProperties}
              onClick={() => {
                playback.setT(s.end);
              }}
            >
              {Lz(s.name)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
