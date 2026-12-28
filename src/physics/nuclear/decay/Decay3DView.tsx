/**
 * The 3D view of the "Định luật" and "Ngẫu nhiên" parts of "Hiện tượng phóng xạ" (three.js side,
 * loaded when shown): a sample of 200 nuclei; how many are left at the lesson's t is the law's or
 * the 2D picture's random run (same seed).
 */
import type { ReactNode } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { EYE, usePlace } from '../../view3d/place';
import { lawLeft, lawTimes, randomRun, runTimes, stepAt, stepsTo } from '../nuclear3d';
import { L, leftText } from './card';
import { buildDecayScene } from './scene3d';
import { useDecayStore } from './store';
import { remaining } from '../decayModel';

const ILLUSTRATION = L(
  'Kim máy đếm chỉ độ phóng xạ H/H₀, bằng phần hạt nhân còn lại. Mẫu vẽ phóng to; hạt nhân nào phân rã, tia sáng nó phóng ra, cỡ hạt nhân con (xám), hộp chì và máy đếm chỉ để minh họa.',
  'The counter’s needle shows the activity H/H₀, equal to the share of nuclei left. The sample is drawn enlarged; which nucleus decays, the streak it sends out, the size of the daughter (grey), the lead container and the counter are illustrations.',
);
const CAPTION = {
  law: L(
    'Trong 200 hạt nhân, số chưa phân rã (đỏ cam) là giá trị của định luật phóng xạ tại thời điểm t đang chọn, làm tròn.',
    'Of 200 nuclei, the ones not yet decayed (orange) are the decay law’s value at the chosen time t, rounded.',
  ),
  random: L(
    'Cùng lần thử ngẫu nhiên với hình 2D (200 hạt nhân), tới thời điểm t đang chọn: không đoán trước được hạt nhân nào sẽ phân rã, chỉ biết trung bình cứ sau một chu kì còn khoảng một nửa.',
    'The same random run as the 2D picture (200 nuclei), up to the chosen time t: no one can tell which nucleus decays next, only that on average about half are left after each half-life.',
  ),
};
/** A flash is shown for this share of a half-life: about half a second when it plays at ×1. */
const FLASH = 0.25;

export function Decay3DView({ top, tab }: { top: ReactNode; tab: 'law' | 'random' }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { T, t, seed } = useDecayStore();
  const steps = stepsTo(t, T);
  const translate = useT();
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;
  const caption = `${Lz(CAPTION[tab])} ${Lz(ILLUSTRATION)}`;
  return (
    <Bio3DView
      // Law ↔ random: a different picture, started afresh.
      key={tab}
      lesson="radioactivity"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) => {
          const run = randomRun(T, seed, steps);
          return buildDecayScene(kit, {
            seed,
            place,
            times: tab === 'law' ? lawTimes(T) : runTimes(run, T),
            flash: FLASH * T,
            leftAt: (at) => (tab === 'law' ? lawLeft(at, T) : (run[stepAt(at, T)] ?? 0)),
            ...(tab === 'law' ? { activityAt: (at: number) => remaining(at, T) } : {}),
            text: (k) => Lz(leftText(k)),
            write: (v) => formatNumber(locale, v, { maximumFractionDigits: 1 }),
          });
        },
        buildKey: JSON.stringify([tab, T, seed, steps, locale, place !== null]),
        label: Lz(L('Mẫu 200 hạt nhân phóng xạ', 'A sample of 200 radioactive nuclei')),
        time: t,
        viewDir: [0.36, 0.3, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={place ? `${caption} ${translate('sim3d.placeCaption.photo')}` : caption}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
