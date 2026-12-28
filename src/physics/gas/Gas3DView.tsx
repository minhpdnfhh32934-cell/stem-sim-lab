/**
 * The 3D view of the "Quá trình" part of "Các định luật của khí lí tưởng" (three.js side, loaded
 * when shown): states 1 and 2 of the lesson's store as two cylinders.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import type { LocalizedText } from '@/core/data/dataset';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { prefersReducedMotion } from '@/ui/three/availability';
import { EYE, usePlace } from '../view3d/place';
import { L } from './card';
import { gasClock } from './clock';
import { dialScale, gas3d } from './gas3d';
import { processPath, stateOnPath, type GasState } from './model';
import { buildGasScene, type Dial } from './scene3d';
import { statesOf, useGasStore } from './store';

const CAPTION = L(
  'Cùng một lượng khí ở trạng thái 1 (trái) và khi đi tới trạng thái 2 (phải): cột khí cao theo V, kim áp kế và mũi tên áp lực theo p, nhiệt kế theo T. Hai xi lanh vẽ cùng một tỉ lệ thể tích, không theo cỡ thật; số hạt bằng nhau và chạy nhanh theo √T, còn đường bay của hạt, số vòng quay của tay vặn và vòng ở đáy sáng đỏ khi khí nóng lên, sáng xanh khi khí nguội đi chỉ để minh họa.',
  'The same amount of gas in state 1 (left) and on its way to state 2 (right): the gas column is as tall as V, the gauge and the force arrow show p, the thermometer T. Both cylinders are drawn to one scale of volume, not at their real size; they hold the same number of particles, as fast as √T allows, while the particles’ paths, the turns of the wheel and the coil at the foot, red while the gas warms and blue while it cools, are illustrations.',
);
const PA = 1e5;
/** 10 to a whole power as it is printed on an instrument. */
const power = (exp: number) =>
  `10${String(exp).replace(/[-\d]/g, (c) => (c === '-' ? '⁻' : ('⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)] ?? c)))}`;

export function Gas3DView({ top }: { top: ReactNode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const s = useGasStore();
  const t = useT();
  const place = usePlace('workshop');
  const playing = useSyncExternalStore(gasClock.subscribe, () => gasClock.get()?.playing ?? false);
  if (place === undefined) return <StageSkeleton />;
  const { s1, s2 } = statesOf(s);
  const mid = s2 && processPath(s.process, s1, s2, 1).mid;
  const n = (v: number, d = 4) => formatNumber(locale, v, { maximumSignificantDigits: d });
  const lines = (title: LocalizedText, k: string, { p, V, T }: GasState) => [
    Lz(title),
    `p${k} = ${p >= 100 && p < 1e9 ? `${n(p / PA)}·10⁵` : sci(locale, p)} Pa`,
    `V${k} = ${V >= 1e-6 && V < 100 ? n(V * 1000) : sci(locale, V * 1000)} L`,
    `T${k} = ${n(T, 5)} K`,
  ];
  const textsAt = (along: number, now: GasState) =>
    along <= 0
      ? lines(L('Trạng thái 1', 'State 1'), '₁', now)
      : along < 1
        ? lines(L('Đang đổi', 'Changing'), '', now)
        : lines(L('Trạng thái 2', 'State 2'), '₂', now);
  const at =
    s2 &&
    ((along: number) => {
      const now = stateOnPath(s.process, s1, s2, along);
      return { cylinders: gas3d(s1, s2, now, mid), texts: textsAt(along, now) };
    });
  // The instruments read up to the largest values met on the way.
  const met = [s1, s2, mid].filter((x) => x !== null);
  const most = (k: keyof GasState) => Math.max(...met.map((x) => x[k]));
  const dial = (max: number, unit: number, name: string): Dial => {
    const scale = dialScale(max, unit);
    return { ...scale, unit: scale.exp === 0 ? name : `${power(scale.exp)} ${name}` };
  };
  const p = dialScale(most('p'), PA);
  const dials = {
    p: { ...p, unit: `${power(p.exp + 5)} Pa` },
    V: dial(most('V'), 1e-3, 'L'),
    T: dial(most('T'), 1, 'K'),
  };
  const end = at?.(1);
  const cylinders = end?.cylinders ?? gas3d(s1, null);
  const first = lines(L('Trạng thái 1', 'State 1'), '₁', s1);
  const texts = [first, ...(end ? [end.texts] : [])];
  // The picture as it stands now, on its way from state 1 to state 2.
  const now = [first, ...(s2 ? [textsAt(s.along, stateOnPath(s.process, s1, s2, s.along))] : [])]
    .map(([title, ...values]) => `${title ?? ''}: ${values.join(', ')}`)
    .join('; ');
  const label = Lz(L(`Hai xi lanh: ${now}`, `Two cylinders: ${now}`));
  return (
    <Bio3DView
      lesson="idealGas"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildGasScene(kit, {
            cylinders,
            place,
            texts,
            at,
            push: Lz(L('Áp lực', 'Force')),
            dials,
            write: (v) => n(v),
            vMax: most('V'),
          }),
        buildKey: JSON.stringify([s.process, s1, s2, locale, place !== null]),
        label,
        time: s.along,
        running: playing && !prefersReducedMotion(),
        viewDir: [0, 0.3, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={top}
      caption={place ? `${Lz(CAPTION)} ${t('sim3d.placeCaption.photo')}` : Lz(CAPTION)}
      captionSummary={<PhysicsCaptionSummary place={place !== null} />}
    />
  );
}
