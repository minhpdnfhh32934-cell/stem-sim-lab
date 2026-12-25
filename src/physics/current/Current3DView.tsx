/**
 * The 3D view of "Cường độ dòng điện" (three.js side, loaded when the learner picks 3D): the
 * same parameters as the canvas; the electrons drift by the engine's distance (`sim.renderState`)
 * in an enlarged piece of a wire that carries the current of a real circuit on the bench.
 */
import { formatNumber, useT } from '@/app/i18n';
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
import { enlargement, slowdown, wireLength } from './current3d';
import { WR } from './engine';
import { driftSpeed, wireInput } from './model';
import { CURRENT_VIEW, THINNEST, buildCurrentScene } from './scene3d';

/** `slower`: how many times slower than real the drift is drawn, as said; empty at the real speed. */
const what = (slower: string) =>
  L(
    `Phía trên là một đoạn của dây kim loại trong mạch, phóng to và cắt mở: ion dương (cam) ở nguyên chỗ, electron tự do (xanh dương) trôi ngược chiều dòng điện ${slower ? `theo v = I/(Snve) nhưng được vẽ chậm hơn thật ${slower} lần` : 'đúng bằng tốc độ v = I/(Snve) đã phóng to cùng dây'}.`,
    `Above is a piece of the metal wire in the circuit, enlarged and cut open: the positive ions (orange) stay in place, the free electrons (blue) drift against the current ${slower ? `by v = I/(Snve), but drawn ${slower} times slower than real` : 'exactly at v = I/(Snve), enlarged like the wire'}.`,
  );
const ILLUSTRATION = L(
  'Vệt sau vài electron là đường chúng vừa trôi qua. Minh họa: mỗi quả cầu thay cho rất nhiều ion hoặc electron (không phải một nguyên tử nhìn ở độ phóng to này); số lượng, cách xếp, cỡ và sự rung của chúng; độ dài mũi tên I và v; độ sáng của đèn.',
  'The line behind some electrons is the way they have just come. Illustration: each ball stands for very many ions or electrons (it is not one atom seen at this enlargement); their number, places, size and trembling, the lengths of the arrows I and v, and how bright the lamp is are illustrations too.',
);
const THIN = L(
  'Dây trong mạch quá mảnh nên được vẽ dày hơn thật.',
  'The wire in the circuit is too thin to see and is drawn thicker than it is.',
);

export default function Current3DView() {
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
  const w = wireInput(params);
  const speed = driftSpeed(w);
  const v = fmtQty(locale, speed, 'mm/s', 3);
  const slow = slowdown(speed, wireLength(w.d));
  const times = (x: number, digits = 3) =>
    formatNumber(locale, x, { maximumSignificantDigits: digits });
  const larger = times(enlargement(w.d));
  const I = `I = ${fmtQty(locale, w.I, 'A', 4)}`;
  const texts = {
    I: 'I',
    v: 'v',
    S: 'S',
    scale: Lz(L(`phóng to ${larger} lần`, `enlarged ${larger} times`)),
    reading: I,
  };
  // `frame` draws the charge again at every step the engine makes.
  const q = fmtQty(locale, sim.renderState?.[WR.q] ?? 0, 'C', 4);
  return (
    <Bio3DView
      lesson="electricCurrent"
      className={photo ? 'phys3d phys3d--place' : 'phys3d'}
      sideInset="top"
      scene={{
        build: (kit: SceneKit) =>
          buildCurrentScene(kit, {
            d: w.d,
            I: w.I,
            v: speed,
            slow,
            texts,
            locale,
            place,
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([w.d, w.I, speed, slow, locale, photo]),
        label: Lz(
          L(
            `Đoạn dây dẫn: electron tự do trôi với tốc độ v = ${v}`,
            `A piece of wire: the free electrons drift at v = ${v}`,
          ),
        ),
        time: scrub ?? simTime,
        frame,
        running: playing,
        viewDir: CURRENT_VIEW,
        ...(photo ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip mono">{`v = ${v}`}</span>
          <span className="chem-chip mono">{`q = ${q}`}</span>
          {slow > 1 && (
            <span className="chem-chip">
              {Lz(
                L(
                  `Electron được vẽ chậm hơn thật ${times(slow, 1)} lần`,
                  `Electrons drawn ${times(slow, 1)} times slower than real`,
                ),
              )}
            </span>
          )}
        </>
      }
      caption={[
        Lz(what(slow > 1 ? times(slow, 1) : '')),
        Lz(ILLUSTRATION),
        ...(w.d < THINNEST ? [Lz(THIN)] : []),
        ...(photo ? [t('sim3d.placeCaption.photo')] : []),
      ].join(' ')}
      captionSummary={<PhysicsCaptionSummary place={photo} />}
    />
  );
}
