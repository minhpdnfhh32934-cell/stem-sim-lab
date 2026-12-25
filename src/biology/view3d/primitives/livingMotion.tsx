/**
 * The slow motion of a still picture's lesson (vesicles that travel, a flagellum that turns):
 * illustration only. It runs from the start, stops at its button and never runs with reduced
 * motion. The view hands `running` to its scene (`tick`) and puts `button` among its tools.
 */
import { useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { useLocalized } from '@/app/i18n/localized';
import { IconButton } from '@/ui/IconButton';
import { L } from '../../common';
import { prefersReducedMotion } from '../support';

export function useLivingMotion(): { running: boolean; button: ReactNode } {
  const Lz = useLocalized();
  const [playing, setPlaying] = useState(true);
  if (prefersReducedMotion()) return { running: false, button: null };
  return {
    running: playing,
    button: (
      <IconButton
        icon={Pause}
        altIcon={Play}
        showAlt={!playing}
        size="lg"
        label={Lz(
          playing
            ? L('Dừng chuyển động minh họa', 'Pause the illustrative motion')
            : L('Chạy chuyển động minh họa', 'Play the illustrative motion'),
        )}
        onClick={() => {
          setPlaying(!playing);
        }}
      />
    ),
  };
}
