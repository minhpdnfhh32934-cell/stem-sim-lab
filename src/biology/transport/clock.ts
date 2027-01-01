/** "Khuếch tán & thẩm thấu" on the shared time bar (#495): an endless run, span after span (#205 C5). */
import { formatNumber } from '@/app/i18n';
import { L } from '../common';
import { niceStep } from '../fmt';
import { spanClock } from '../view3d/spanClock';
import { OSMOSIS_SAMPLES, osmosisOf } from './osmosisData';
import { useTransport, type TransportState } from './store';
import { fickTimeEnd } from './transport';
import { useTransport3D } from './transport3d/store';

/** Seconds a whole time range takes to play. */
const PLAY_SECONDS = 12;

const spanOf = (s: TransportState) =>
  s.mode === 'diffusion' ? fickTimeEnd(s.v1, s.v2, s.pa) : osmosisOf(s).tEnd;

export const transportClock = spanClock({
  inputs: useTransport,
  place: useTransport3D,
  run: (s) => [s.mode, s.v1, s.v2, s.pa, s.c0, s.i, s.tC, s.h0],
  span: spanOf,
  seconds: () => PLAY_SECONDS,
  endless: true,
  keepsTime: true,
  track: (T, s) => {
    const say = (locale: 'vi' | 'en') => formatNumber(locale, T, { maximumSignificantDigits: 3 });
    const span = spanOf(s);
    return {
      kind: 'time',
      // Osmosis stands on its computed samples: the bar's moment is the picture's and the chart's.
      ...(s.mode === 'diffusion'
        ? { step: niceStep(span, 20) }
        : { step: span / 20, fine: span / OSMOSIS_SAMPLES }),
      text:
        s.mode === 'diffusion'
          ? L(`t = ${say('vi')} phút`, `t = ${say('en')} min`)
          : // The membrane's permeance, which sets this pace, is the lesson's own (`LP`).
            L(`t = ${say('vi')} s (minh họa)`, `t = ${say('en')} s (illustrative)`),
    };
  },
});

useTransport.subscribe((s, prev) => {
  if (s.mode === prev.mode && s.run === prev.run) return;
  // Another process, or "Chạy lại": from t = 0.
  transportClock.reset();
  if (s.mode !== prev.mode) useTransport3D.setState({ selected: null });
});
