/**
 * The 3D view of 'fluidFall' (#454): the sphere in the fluid and the one in a vacuum, side by side
 * in the open field, where the lesson's engine puts them (`sim.renderState`).
 */
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import { fluidPlaceCaptionParts } from '../view3d/placeCaptions';
import { L } from '../common/scene-helpers';
import { plain, sym } from '../common/symbols';
import { fmtQty } from '../common/tex';
import { heightMarks } from '../projectile/projectile3d';
import { EYE, usePlace } from '../view3d/place';
import { CUSTOM_FLUID, direction, fallInput, motionAt, terminalSpeed } from './model';
import { buildFluidScene, fluidLayout } from './scene3d';

/** Only the sentences true of what is drawn. */
const TWO = L(
  'Hai quả cầu ở vị trí do app tính tại thời điểm t, độ cao đúng tỉ lệ.',
  'The two spheres are where the app computes them at time t, heights to scale.',
);
const ONE = L(
  'Quả cầu ở vị trí do app tính tại thời điểm t, độ cao đúng tỉ lệ.',
  'The sphere is where the app computes it at time t, heights to scale.',
);
const LARGER = L(
  'Quả cầu vẽ to hơn thật để dễ thấy.',
  'Spheres are drawn larger than they are so that you can see them.',
);
const FORCES = L(
  'Lực quá nhỏ thì không vẽ mũi tên (xem đồ thị các lực).',
  'A force too small has no arrow (see the graph of the forces).',
);
const PHOTO = L('Cảnh là ảnh chụp thật.', 'The place is a real photo.');
const LIQUID_COLUMN = L(
  'Tháp và ống đựng chất lỏng chỉ để minh họa.',
  'The tower and the glass column of liquid are illustrations.',
);
const TOWER = L('Tháp chỉ để minh họa.', 'The tower is an illustration.');
const VACUUM = L(
  'Ống bên phải được hút chân không để so sánh; đây chỉ là minh họa, không phải thí nghiệm đã làm.',
  'The tube on the right is evacuated for comparison; this is an illustration, not an experiment that was performed.',
);
const FLUID = [
  L('Không khí', 'Air'),
  L('Nước', 'Water'),
  L('Chất lưu tự nhập', 'The fluid typed in'),
] as const;

const SHORT_CAPTION_KEYS = {
  tower: 'sim3d.placeCaption.short.tower',
  enlargedBall: 'sim3d.placeCaption.short.enlargedBall',
  enlargedBalls: 'sim3d.placeCaption.short.enlargedBalls',
  glassTube: 'sim3d.placeCaption.short.glassTube',
  glassTubes: 'sim3d.placeCaption.short.glassTubes',
  liquidColumn: 'sim3d.placeCaption.short.liquidColumn',
  pump: 'sim3d.placeCaption.short.pump',
  vacuum: 'sim3d.placeCaption.short.vacuum',
} as const;

export default function FluidFall3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const place = usePlace('field');
  if (place === undefined) return <StageSkeleton />;
  const q = fallInput(params);
  const kind = Math.min(CUSTOM_FLUID, Math.max(0, Math.round(params.fluid ?? 0)));
  const fluid = Lz(FLUID[kind] ?? FLUID[0]);
  const t = scrub ?? simTime;
  const marks = heightMarks(q.H);
  const { compared, radius, tubes } = fluidLayout(q);
  const captionParts = fluidPlaceCaptionParts({ tubes, enlarged: radius > q.r });
  const enlargementFactor = formatNumber(locale, Number((radius / q.r).toPrecision(2)));
  const caption = [
    compared ? TWO : ONE,
    ...(radius > q.r ? [LARGER] : []),
    FORCES,
    ...(place ? [PHOTO] : []),
    ...(captionParts.includes('liquidColumn') ? [LIQUID_COLUMN] : []),
    ...(captionParts.includes('pump')
      ? [
          translate(
            captionParts.includes('glassTubes')
              ? 'sim3d.placeCaption.comparedTubes'
              : 'sim3d.placeCaption.comparedTube',
          ),
          VACUUM,
        ]
      : []),
    ...(!captionParts.includes('liquidColumn') && !captionParts.includes('pump') ? [TOWER] : []),
  ];
  const shortCaption = [
    `${translate('sim3d.placeCaption.short.illustration')} ${captionParts
      .map((part) => translate(SHORT_CAPTION_KEYS[part], { factor: enlargementFactor }))
      .join(', ')}`,
    translate('sim3d.placeCaption.short.background'),
  ].join(' · ');
  const chips = [
    `H = ${fmtQty(locale, q.H, 'm', 3)}`,
    `t = ${fmtQty(locale, t, 's', 4)}`,
    `v = ${fmtQty(locale, motionAt(q, t).v, 'm/s', 3)}`,
    ...(direction(q) === 0 ? [] : [`vₜ = ${fmtQty(locale, terminalSpeed(q), 'm/s', 3)}`]),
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
              // 3D labels are plain text: F_g reads Fg.
              weight: plain(sym(locale).weight).replace('_', ''),
            },
            read: () => sim.renderState,
          }),
        buildKey: JSON.stringify([q, kind, locale, place !== null]),
        label: `${fluid}${compared ? `, ${Lz(L('chân không', 'vacuum'))}` : ''} (3D): ${chips.join(', ')}`,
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
      caption={caption.map(Lz).join(' ')}
      captionSummary={place ? shortCaption : undefined}
    />
  );
}
