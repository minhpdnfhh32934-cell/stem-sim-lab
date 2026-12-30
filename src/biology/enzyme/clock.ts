/**
 * "Động học enzyme" on the shared time bar (#495): the rate plot's [S] turned from 0 up, or the time
 * course of one reaction. The place on the bar lives in the 3D view's store; the 2D plots read it too.
 */
import { formatNumber } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { afterPicture, heardFrom } from '@/modules/clockParts';
import { L } from '../common';
import { niceStep } from '../fmt';
import { PLAY_SECONDS, defaultCursor } from './enzyme3d/binding';
import { enzyme3dFor, useEnzyme3D } from './enzyme3d/store';
import { useEnzyme } from './store';

const model = () => enzyme3dFor(useEnzyme.getState());

interface Place {
  t: number;
  s: number | null;
}

export const enzymeClock = afterPicture(
  storeClock<Place>(
    { getState: useEnzyme3D.getState, subscribe: heardFrom(useEnzyme3D, useEnzyme) },
    ({ t, s }) => {
      const m = model();
      const time = m.view === 'time';
      const to = time ? m.tEnd : m.sTop;
      const at = Math.min(to, time ? t : (s ?? defaultCursor(m)));
      const step = niceStep(to, 20);
      const say = (locale: 'vi' | 'en') =>
        formatNumber(locale, at, { maximumSignificantDigits: 3 });
      return {
        kind: time ? 'time' : 'sweep',
        at,
        from: 0,
        to,
        step,
        seconds: PLAY_SECONDS,
        text: time
          ? L(`t = ${say('vi')} phút`, `t = ${say('en')} min`)
          : L(`[S] = ${say('vi')} mM`, `[S] = ${say('en')} mM`),
      };
    },
    (at) => {
      const m = model();
      if (m.view === 'time') return { t: at };
      // The lesson's own [S] goes on following Km.
      return { s: at === defaultCursor(m) ? null : at };
    },
    useEnzyme3D.setState,
  ),
);
