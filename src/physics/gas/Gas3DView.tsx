/**
 * The 3D view of the "Quá trình" part of "Các định luật của khí lí tưởng" (three.js side, loaded
 * when shown): states 1 and 2 of the lesson's store as two cylinders.
 */
import type { ReactNode } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import type { LocalizedText } from '@/core/data/dataset';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { prefersReducedMotion } from '@/ui/three/availability';
import { L } from './card';
import { gas3d } from './gas3d';
import { processPath, stateOnPath, type GasState } from './model';
import { buildGasScene } from './scene3d';
import { statesOf, useGasStore } from './store';

const CAPTION = L(
  'Cùng một lượng khí ở trạng thái 1 (trái) và khi đi tới trạng thái 2 (phải): cột khí cao theo V, mũi tên áp lực đè lên pít-tông dài theo p (hai pít-tông như nhau), các phân tử chạy nhanh theo √T (tốc độ căn quân phương). Số hạt bằng nhau vì lượng khí không đổi; chuyển động của hạt chỉ để minh họa.',
  'The same amount of gas in state 1 (left) and on its way to state 2 (right): the gas column is as tall as V, the arrow of the force on the piston is as long as p (the pistons are alike), the molecules move as fast as √T allows (rms speed). Both hold the same number of particles, as the amount of gas does not change; their motion is an illustration.',
);

export function Gas3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const s = useGasStore();
  const { s1, s2 } = statesOf(s);
  const mid = s2 && processPath(s.process, s1, s2, 1).mid;
  const n = (v: number, d = 4) => formatNumber(locale, v, { maximumSignificantDigits: d });
  const lines = (title: LocalizedText, k: string, { p, V, T }: GasState) => [
    Lz(title),
    `p${k} = ${n(p / 1e5)}·10⁵ Pa`,
    `V${k} = ${n(V * 1000)} L`,
    `T${k} = ${n(T, 5)} K`,
  ];
  const at =
    s2 &&
    ((along: number) => {
      const now = stateOnPath(s.process, s1, s2, along);
      return {
        cylinders: gas3d(s1, s2, now, mid),
        texts:
          along < 1
            ? lines(L('Đang đổi', 'Changing'), '', now)
            : lines(L('Trạng thái 2', 'State 2'), '₂', now),
      };
    });
  const end = at?.(1);
  const cylinders = end?.cylinders ?? gas3d(s1, null);
  const texts = [lines(L('Trạng thái 1', 'State 1'), '₁', s1), ...(end ? [end.texts] : [])];
  const label = Lz(
    L(
      `Hai xi lanh: ${texts.map((t) => t.slice(1).join(', ')).join('; ')}`,
      `Two cylinders: ${texts.map((t) => t.slice(1).join(', ')).join('; ')}`,
    ),
  );
  return (
    <Bio3DView
      lesson="idealGas"
      className="phys3d"
      scene={{
        build: (kit: SceneKit) =>
          buildGasScene(kit, { cylinders, texts, at, push: Lz(L('Áp lực', 'Force')) }),
        buildKey: JSON.stringify([s.process, s1, s2, locale]),
        label,
        time: s.along,
        running: !prefersReducedMotion(),
        viewDir: [0.25, 0.35, 1],
      }}
      top={top}
      caption={Lz(CAPTION)}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
