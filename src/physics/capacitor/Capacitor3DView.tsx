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
import { dotsFor, largestCharge } from './capacitor3d';
import { CP } from './engine';
import { MODE, bankInput, equivalent, isValid, parts, type Part } from './model';
import { CAPACITOR_VIEW, buildCapacitorScene, type CapacitorTexts } from './scene3d';
import { SLOWLY, charged, sourceU } from './scenes';

const CAPTION = L(
  'Số dấu + trên bản dương và số dấu − trên bản âm tỉ lệ với điện tích Q = CU của tụ (tụ có điện tích lớn nhất có 36 dấu mỗi bản, số dấu được làm tròn); vôn kế đo hiệu điện thế của từng tụ. Minh họa: hai bản trong vòng tròn là hình phóng to của phần bên trong tụ, mũi tên tím là đường sức điện (9 dấu ứng với một đường), cỡ tụ và cỡ bản chỉ để so sánh, quá trình tích điện được vẽ chậm với U của nguồn tăng đều từ 0; vôn kế xem như lí tưởng.',
  'The number of + signs on the + plate and of − signs on the − plate is proportional to the charge Q = CU of the capacitor (the one with the largest charge has 36 signs per plate, rounded); each voltmeter reads the voltage of its own capacitor. Illustration: the two plates in the ring are the inside of the capacitor, enlarged; the purple arrows are electric field lines (one for 9 signs); the sizes of the capacitors and of the plates only compare them; charging is drawn slowly, the source’s U rising evenly from 0; the voltmeters are taken as ideal.',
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
  const which = (ok: (p: Part, i: number) => boolean) =>
    parts(bank)
      .flatMap((p, i) => (ok(p, i) ? [`C${index(i)}`] : []))
      .join(', ');
  // `frame` draws the chips again at every step the engine makes.
  const over = which((_, i) => (sim.renderState?.[CP.U1 + i] ?? 0) > bank.Umax * (1 + 1e-12));
  const bare = which((p) => p.Q > 0 && dotsFor(p.C, p.U, largestCharge(bank)) === 0);
  const mode = Lz(MODE_NAME[bank.mode as keyof typeof MODE_NAME]);
  const C = fmtQty(locale, equivalent(bank), 'uF', 4);
  // Refused: the stage shows the lesson's own message over the bench; no result to write.
  const ok = isValid(bank);
  return (
    <Bio3DView
      lesson="capacitor"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit: SceneKit) =>
          buildCapacitorScene(kit, { bank, texts, locale, place, read: () => sim.renderState }),
        buildKey: JSON.stringify([bank, locale, photo]),
        label: ok
          ? Lz(L(`${mode}: điện dung của bộ tụ ${C}`, `${mode}: the bank's capacitance ${C}`))
          : mode,
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: CAPACITOR_VIEW,
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        ok && (
          <>
            <span className="chem-chip mono">{`${mode}, C = ${C}`}</span>
            {over && (
              <span className="chem-chip chem-chip--approx">
                {Lz(
                  L(
                    `${over} vượt giới hạn ${U(bank.Umax)}: có nguy cơ bị đánh thủng`,
                    `${over}: above the ${U(bank.Umax)} rating, may break down`,
                  ),
                )}
              </span>
            )}
            {bare && (
              <span className="chem-chip">
                {Lz(
                  L(
                    `${bare} có điện tích quá nhỏ để vẽ được một dấu`,
                    `${bare}: charge too small to show one sign`,
                  ),
                )}
              </span>
            )}
            {charged(sim.renderState, bank) < 1 && (
              <span className="chem-chip">{SLOWLY[locale](U(bank.U))}</span>
            )}
          </>
        )
      }
      caption={`${Lz(CAPTION)}${photo ? ` ${t('sim3d.placeCaption.photo')}` : ''}`}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
