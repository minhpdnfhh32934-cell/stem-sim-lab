/**
 * The 3D view of the "Định luật" and "Ngẫu nhiên" parts of "Hiện tượng phóng xạ" (three.js side,
 * loaded when shown): a sample of 200 nuclei; how many are left at the lesson's t is the law's or
 * the 2D picture's random run (same seed).
 */
import type { ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { lawLeft, randomRun, stepAt, stepsTo } from '../nuclear3d';
import { buildDecayScene } from '../scene3d';
import { L, leftText } from './card';
import { useDecayStore } from './store';

const CAPTION = {
  law: L(
    'Mẫu 200 hạt nhân: số hạt nhân chưa phân rã (đỏ cam) là giá trị của định luật phóng xạ tại thời điểm t đang chọn, làm tròn. Hạt nhân nào đã phân rã (xám) chỉ để minh họa.',
    'A sample of 200 nuclei: the ones not yet decayed (orange) are the decay law’s value at the chosen time t, rounded. Which ones have decayed (grey) is an illustration.',
  ),
  random: L(
    'Cùng lần thử ngẫu nhiên với hình 2D (200 hạt nhân), tới thời điểm t đang chọn: không đoán trước được hạt nhân nào sẽ phân rã, chỉ biết trung bình cứ sau một chu kì còn khoảng một nửa.',
    'The same random run as the 2D picture (200 nuclei), up to the chosen time t: no one can tell which nucleus decays next, only that on average about half are left after each half-life.',
  ),
};

export function Decay3DView({ top, tab }: { top: ReactNode; tab: 'law' | 'random' }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { T, t, seed } = useDecayStore();
  const steps = stepsTo(t, T);
  return (
    <Bio3DView
      // Law ↔ random: a different picture, started afresh.
      key={tab}
      lesson="radioactivity"
      className="phys3d"
      scene={{
        build: (kit: SceneKit) => {
          const run = randomRun(T, seed, steps);
          return buildDecayScene(kit, {
            seed,
            leftAt: (at) => (tab === 'law' ? lawLeft(at, T) : (run[stepAt(at, T)] ?? 0)),
            text: (k) => Lz(leftText(k)),
          });
        },
        buildKey: JSON.stringify([tab, T, seed, steps, locale]),
        label: Lz(L('Mẫu 200 hạt nhân phóng xạ', 'A sample of 200 radioactive nuclei')),
        time: t,
        viewDir: [0.6, 0.5, 1],
      }}
      top={top}
      caption={Lz(CAPTION[tab])}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
