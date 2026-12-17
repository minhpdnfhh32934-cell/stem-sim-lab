/**
 * The 3D view of 'fluidFall' (#454): the sphere in the fluid and the one in a vacuum, side by side
 * in the open field, where the lesson's engine puts them (`sim.renderState`).
 */
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { L } from '../common/scene-helpers';
import { plain, sym } from '../common/symbols';
import { fmtQty } from '../common/tex';
import { heightMarks } from '../projectile/projectile3d';
import { EYE, usePlace } from '../view3d/place';
import { CUSTOM_FLUID, direction, fallInput, motionAt, terminalSpeed } from './model';
import { buildFluidScene } from './scene3d';

const CAPTION = L(
  'Hai quả cầu ở vị trí do app tính tại thời điểm t, độ cao đúng tỉ lệ; quả cầu vẽ to hơn thật để dễ thấy. Lực quá nhỏ thì không vẽ mũi tên (xem đồ thị các lực). Cảnh là ảnh chụp thật; tháp, ống thủy tinh và máy bơm chỉ để minh họa.',
  'The two spheres are where the app computes them at time t, heights to scale; the spheres are drawn larger than they are so that you can see them. A force too small has no arrow (see the graph of the forces). The place is a real photo; the tower, the glass tubes and the pump are illustrations.',
);
const CAPTION_ALONE = L(
  'Quả cầu ở vị trí do app tính tại thời điểm t, độ cao đúng tỉ lệ; quả cầu vẽ to hơn thật để dễ thấy. Lực quá nhỏ thì không vẽ mũi tên (xem đồ thị các lực). Cảnh là ảnh chụp thật; tháp và ống đựng chất lưu chỉ để minh họa.',
  'The sphere is where the app computes it at time t, heights to scale; it is drawn larger than it is so that you can see it. A force too small has no arrow (see the graph of the forces). The place is a real photo; the tower and the column that holds the fluid are illustrations.',
);
const FLUID = [
  L('Không khí', 'Air'),
  L('Nước', 'Water'),
  L('Chất lưu tự nhập', 'The fluid typed in'),
] as const;

export default function FluidFall3DView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('field');
  if (place === undefined) return null;
  const q = fallInput(params);
  const kind = Math.min(CUSTOM_FLUID, Math.max(0, Math.round(params.fluid ?? 0)));
  const fluid = Lz(FLUID[kind] ?? FLUID[0]);
  const t = scrub ?? simTime;
  const marks = heightMarks(q.H);
  const chips = [
    `H = ${fmtQty(locale, q.H, 'm', 3)}`,
    `t = ${fmtQty(locale, t, 's', 4)}`,
    `v = ${fmtQty(locale, motionAt(q, t).v, 'm/s', 3)}`,
    ...(direction(q) === 0 ? [] : [`v_t = ${fmtQty(locale, terminalSpeed(q), 'm/s', 3)}`]),
  ];
  return (
    <Bio3DView
      lesson="fluidFall"
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildFluidScene(kit, {
            q,
            place,
            band: marks.band,
            marks: marks.heights.map((y) => ({ y, text: fmtQty(locale, y, 'm', 3) })),
            texts: {
              fluid,
              vacuum: Lz(L('Chân không', 'Vacuum')),
              H: `H = ${fmtQty(locale, q.H, 'm', 3)}`,
              weight: plain(sym(locale).weight),
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, kind, locale, place !== null]),
        label: `${fluid}, ${Lz(L('chân không', 'vacuum'))} (3D): ${chips.join(', ')}`,
        time: t,
        frame,
        running: playing,
        ...(place ? { viewDir: [0.3, 0, 1], eye: EYE } : { viewDir: [0.25, 0.25, 1] }),
      }}
      top={chips.map((c) => (
        <span key={c.slice(0, 3)} className="chem-chip mono">
          {c}
        </span>
      ))}
      caption={Lz(direction(q) > 0 ? CAPTION : CAPTION_ALONE)}
    />
  );
}
