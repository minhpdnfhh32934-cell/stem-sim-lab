/** The time bar under the 3D view and the 2D pictures (no three.js: the 2D page imports it). */
import { Pause, Play } from 'lucide-react';
import { useLocalized } from '@/app/i18n/localized';
import { IconButton } from '@/ui/IconButton';
import { L } from '../../common';
import { diffusionReadout, osmosisReadout, type Fmt } from './facts';
import type { TransportRun } from './run';
import { useTransport3D } from './store';

/** "Phát / Tạm dừng", the time slider of the span shown and the moment's readout. */
export function TransportPlayer({
  run: { view, from, span },
  fmt,
}: {
  run: TransportRun;
  fmt: Fmt;
}) {
  const Lz = useLocalized();
  const playing = useTransport3D((s) => s.playing);
  // Osmosis samples the trajectory: the slider steps from one sample to the next.
  const step =
    view.mode === 'diffusion' ? span / 400 : span / Math.max(1, view.model.traj.t.length - 1);
  return (
    <div className="bio3d__player">
      <IconButton
        icon={Play}
        altIcon={Pause}
        showAlt={playing}
        size="lg"
        variant="solid"
        label={playing ? Lz(L('Tạm dừng', 'Pause')) : Lz(L('Phát', 'Play'))}
        onClick={() => {
          // Endless: "Phát" goes on from where the run is (at a span's end, into the next one).
          useTransport3D.setState((s) => ({ playing: !s.playing }));
        }}
      />
      <input
        type="range"
        aria-label={Lz(L('Thời gian', 'Time'))}
        min={from}
        max={from + span}
        step={step}
        value={view.frame.t}
        onChange={(e) => {
          useTransport3D.setState({ t: Number(e.target.value), playing: false });
        }}
      />
      <output>
        {Lz(
          view.mode === 'diffusion'
            ? diffusionReadout(view.frame, fmt)
            : osmosisReadout(view.frame, fmt),
        )}
      </output>
    </div>
  );
}
