/**
 * The 3D view of the "Cấu trúc" part of "Hạt nhân và năng lượng liên kết" (three.js side, loaded
 * when shown): the chosen nucleus of Bảng 21.1 and, for scale, the largest one.
 */
import { useState, type ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useResolvedMotion } from '@/app/theme/useApplyTheme';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { TABLE_21_1 } from '../data';
import { nucleus3d } from '../nuclear3d';
import { radius } from '../nucleusModel';
import { buildNucleusScene } from '../scene3d';
import { L } from './card';
import { useNucleusStore } from './store';

/** `trembles`: not with reduced motion, where the nucleons never move. */
const caption = (trembles: boolean) =>
  L(
    `Hạt nhân gồm A nucleon, đúng Z proton (đỏ cam) và A − Z neutron (xanh), trong quả cầu bán kính R mà app tính theo công thức (21.1). Các nucleon vẽ cùng cỡ nên hạt nhân lớn hơn có cùng mật độ; chỗ nằm${trembles ? ', sự rung nhẹ lúc đầu hay khi bấm vào hình' : ''} và dấu + in trên proton chỉ để minh họa. Quả cầu mờ là hạt nhân lớn nhất trong Bảng 21.1.`,
    `The nucleus holds A nucleons, exactly Z protons (orange) and A − Z neutrons (blue), in a ball of the radius R the app computes from formula (21.1). All nucleons are drawn the same size, so a bigger nucleus has the same density; where each nucleon sits${trembles ? ', its slight trembling at first or when you press the picture' : ''} and the + printed on the protons are illustrations. The faint ball is the largest nucleus of Table 21.1.`,
  );

export function Nucleus3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const symbol = useNucleusStore((s) => s.symbol);
  /** The nucleus whose trembling is over: it is drawn no more until something changes or a tap. */
  const [rested, setRested] = useState<string | null>(null);
  const trembles = useResolvedMotion() === 'full';
  const row = TABLE_21_1.find((r) => r.symbol === symbol) ?? TABLE_21_1[0];
  // The largest nucleus of the table, drawn faintly for scale.
  const big = TABLE_21_1.reduce<typeof row>((a, r) => (a && a.A >= r.A ? a : r), row);
  if (!row || !big) return null;
  const nucleus = nucleus3d(row.Z, row.A);
  const texts = [
    // One line, not two: the lines stand above the nucleus, whose room they take.
    Lz(
      L(
        `${row.name.vi} (${row.symbol}): A = ${String(row.A)} · ${String(row.Z)} proton, ${String(row.A - row.Z)} neutron`,
        `${row.name.en} (${row.symbol}): A = ${String(row.A)} · ${String(row.Z)} protons, ${String(row.A - row.Z)} neutrons`,
      ),
    ),
    Lz(
      L(
        `R = ${sci(locale, nucleus.R)} m (công thức 21.1)`,
        `R = ${sci(locale, nucleus.R)} m (formula 21.1)`,
      ),
    ),
  ];
  return (
    <Bio3DView
      lesson="nucleus"
      className="phys3d"
      scene={{
        build: (kit: SceneKit) =>
          buildNucleusScene(kit, {
            nucleus,
            reference: { R: radius(big.A), text: `${big.symbol} (A = ${String(big.A)})` },
            texts,
            onRest: () => {
              setRested(symbol);
            },
          }),
        buildKey: `${symbol}|${locale}`,
        label: texts.join(', '),
        // This part of the lesson has no time bar: they tremble for a moment, then it sleeps.
        running: rested !== symbol && trembles,
        onPick: () => {
          setRested(null);
        },
      }}
      top={top}
      caption={Lz(caption(trembles))}
      captionSummary={<PhysicsCaptionSummary />}
    />
  );
}
