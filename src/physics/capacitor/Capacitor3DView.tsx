/**
 * The 3D view of "Tụ điện" (three.js side, loaded when the learner picks 3D): the same bank as
 * the canvas; the signs on the plates and the voltmeters follow the state the
 * engine has reached (`sim.renderState`), on a laboratory bench.
 */
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import { PhysicsCaptionSummary } from '../view3d/CaptionSummary';
import type { SceneKit } from '@/biology/view3d/kit';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { MODE, bankInput, equivalent } from './model';
import { CAPACITOR_VIEW, buildCapacitorScene, type CapacitorTexts } from './scene3d';
import { SLOWLY, charged, sourceU } from './scenes';

const CAPTION = L(
  'Số dấu + trên bản dương và số dấu − trên bản âm tỉ lệ với điện tích Q = CU của tụ (tụ có điện tích lớn nhất có 36 dấu mỗi bản); vôn kế đo hiệu điện thế của từng tụ. Minh họa: hai bản trong vòng tròn là hình phóng to của phần bên trong tụ, cỡ tụ và cỡ bản chỉ để so sánh, quá trình tích điện được vẽ chậm với U của nguồn tăng đều từ 0; vôn kế xem như lí tưởng.',
  'The number of + signs on the + plate and of − signs on the − plate is proportional to the charge Q = CU of the capacitor (the one with the largest charge has 36 signs per plate); each voltmeter reads the voltage of its own capacitor. Illustration: the two plates in the ring are the inside of the capacitor, enlarged; the sizes of the capacitors and of the plates only compare them; charging is drawn slowly, the source’s U rising evenly from 0; the voltmeters are taken as ideal.',
);

const MODE_NAME = {
  [MODE.single]: L('Một tụ', 'One capacitor'),
  [MODE.series]: L('Ghép nối tiếp', 'In series'),
  [MODE.parallel]: L('Ghép song song', 'In parallel'),
} as const;

export default function Capacitor3DView() {
  const t = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('workshop');
  if (place === undefined) return <StageSkeleton />;
  const photo = place !== null;
  const bank = bankInput(params);
  const farad = (C: number) => fmtQty(locale, C, 'uF', 4);
  const U = (v: number) => fmtQty(locale, v, 'V', 4);
  const index = (i: number) => '₁₂₃'[i] ?? '';
  const texts: CapacitorTexts = {
    names: bank.caps.map((C, i) => `C${index(i)} = ${farad(C)}`),
    printed: bank.caps.map((C) => [farad(C), U(bank.Umax)]),
    // Three digits while it rises, then U as the learner set it.
    source: (s) => fmtQty(locale, sourceU(s, bank), 'V', charged(s, bank) < 1 ? 3 : 4),
    // Every voltage as the engine has it; at the end, the same digits as the solution.
    meter: (i, v) => `U${index(i)} = ${U(v)}`,
  };
  const mode = Lz(MODE_NAME[bank.mode as keyof typeof MODE_NAME]);
  const C = fmtQty(locale, equivalent(bank), 'uF', 4);
  return (
    <Bio3DView
      lesson="capacitor"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit: SceneKit) =>
          buildCapacitorScene(kit, { bank, texts, locale, place, read: () => sim.renderState }),
        buildKey: JSON.stringify([bank, locale, photo]),
        label: Lz(L(`${mode}: điện dung của bộ tụ ${C}`, `${mode}: the bank's capacitance ${C}`)),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: CAPACITOR_VIEW,
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip mono">{`${mode}, C = ${C}`}</span>
          {/* `frame` draws this again at every step the engine makes. */}
          {charged(sim.renderState, bank) < 1 && (
            <span className="chem-chip">{SLOWLY[locale](U(bank.U))}</span>
          )}
        </>
      }
      caption={`${Lz(CAPTION)}${photo ? ` ${t('sim3d.placeCaption.photo')}` : ''}`}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
