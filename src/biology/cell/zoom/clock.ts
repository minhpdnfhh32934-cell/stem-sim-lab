import { storeClock } from '@/modules/clock';
import { L } from '../../common';
import { waitsForPicture } from '../../storyClock';
import { LEVELS } from './levels';
import { restoreZoom, useCellZoom, type CellZoomState } from './store';

/** Seconds each level stays on the screen, the glide into the next one included. */
const STAY = 4;
const LAST = LEVELS.length - 1;

/** From here on the camera glides: long enough for its move at the fastest playing (test-checked). */
export const GLIDE_FROM = 0.65;
export const isGliding = ({ moving, gone }: Pick<CellZoomState, 'moving' | 'gone'>): boolean =>
  moving || gone > GLIDE_FROM;

/** From the cell down to the DNA, one level after another. */
export const zoomClock = waitsForPicture(
  storeClock(
    useCellZoom,
    ({ level, gone }) => {
      const count = `${String(level + 1)}/${String(LEVELS.length)}`;
      return {
        kind: 'steps',
        at: level + gone,
        from: 0,
        to: LAST,
        step: 1,
        fine: 0.01,
        seconds: STAY * LAST,
        text: L(`Cấp ${count}`, `Level ${count}`),
      };
    },
    (at) => ({ level: Math.floor(at), gone: at - Math.floor(at) }),
    restoreZoom,
  ),
);
