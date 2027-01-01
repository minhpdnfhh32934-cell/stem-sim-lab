import { useLocalized } from '@/app/i18n/localized';
import { diffusionReadout, osmosisReadout, type Fmt } from './facts';
import type { TransportRun } from './run';

/** The model's numbers at the moment of the time bar, under the 3D view and the 2D pictures. */
export function TransportReadout({ run: { view }, fmt }: { run: TransportRun; fmt: Fmt }) {
  const Lz = useLocalized();
  return (
    <div className="bio3d__player">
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
