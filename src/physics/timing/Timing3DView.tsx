/**
 * The 3D view of the two timed falls ('gravityTiming', 'reactionRuler'; #454): the apparatus in a
 * real workshop, the moving part where the lesson's engine puts it (`sim.renderState`).
 */
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { useState } from 'react';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { rulerPlaceCaptionParts } from '../view3d/placeCaptions';
import { fmtReading } from './draw';
import { fallTime, measure, timerReading } from './model';
import { buildGateScene, buildRulerScene } from './scene3d';

const GATE_CAPTION = L(
  'Trụ thép ở vị trí do app tính tại thời điểm t; khoảng cách s và thước trên giá đúng tỉ lệ. Số trên đồng hồ là thời gian app tính, làm tròn theo độ chia. Tia đỏ vẽ cho dễ thấy.',
  'The steel cylinder is where the app computes it at time t; the distance s and the ruler on the stand are to scale. The timer shows the computed time rounded to its division. The red beam is drawn so that you can see it.',
);
const RULER_CAPTION = L(
  'Thước ở vị trí do app tính tại thời điểm t, vạch chia đúng tỉ lệ. Số bên trái thước là thời gian thước rơi tới vạch đó; vạch tô màu là vạch sẽ bắt được.',
  'The ruler is where the app computes it at time t, its marks to scale. The numbers on its left are the times it takes to fall to those marks; the coloured mark is the one that will be caught.',
);
const RULER_HANDS_CAPTION = L('Hai bàn tay chỉ để minh họa.', 'The two hands are illustrations.');
const RULER_PEOPLE_CAPTION = L('Hai người chỉ để minh họa.', 'The two people are illustrations.');
const PHOTO = L('Xưởng là ảnh chụp thật.', 'The workshop is a real photo.');

export default function Timing3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const scrub = useSimStore((s) => s.scrubTime);
  const tick = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const [peopleState, setPeopleState] = useState<{ buildKey: string; drawn: boolean } | null>(null);
  const place = usePlace('workshop');
  if (!scene) return null;
  if (place === undefined) return <StageSkeleton />;
  const { g = 9.81, s = 0, d = 0, tau = 0.001 } = params;
  const t = scrub ?? simTime;
  const read = () => sim.renderState;
  const gate = scene.id === 'gravityTiming';
  const buildKey = JSON.stringify([scene.id, g, s, d, tau, locale, place !== null]);
  const peopleDrawn = peopleState?.buildKey === buildKey && peopleState.drawn;
  const frame = tick + Number(peopleDrawn);
  const rulerCaptionParts = rulerPlaceCaptionParts({ people: peopleDrawn });
  const chips = gate
    ? [
        `s = ${fmtQty(locale, s, 'm', 3)}`,
        // While the body falls only the timer in the scene counts: this text is redrawn less often.
        ...(t >= fallTime(s, g)
          ? [
              `t′ = ${fmtReading(locale, timerReading(t, s, g, tau), tau)}`,
              `g′ = 2s/t′² = ${fmtQty(locale, measure(s, g, tau).gRead, 'm/s^2')}`,
            ]
          : []),
      ]
    : [
        `d = ${fmtQty(locale, d, 'cm', 3)}`,
        `t = ${fmtQty(locale, Math.min(t, fallTime(d, g)), 's', 3)}`,
      ];
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          gate
            ? buildGateScene(kit, {
                place,
                g,
                s,
                read,
                reading: (at) => fmtReading(locale, timerReading(at, s, g, tau), tau),
                texts: {
                  magnet: Lz(L('Nam châm điện', 'Electromagnet')),
                  gate: Lz(L('Cổng quang', 'Light gate')),
                  timer: Lz(L('Đồng hồ hiện số', 'Digital timer')),
                },
              })
            : buildRulerScene(kit, {
                place,
                g,
                d,
                read,
                onPeopleDrawn: (drawn) => {
                  setPeopleState({ buildKey, drawn });
                },
                times: [10, 20, 30, 40, 50].map((cm) => ({
                  cm,
                  text: fmtReading(locale, fallTime(cm / 100, g), 0.01),
                })),
              }),
        buildKey,
        label: `${Lz(scene.title)} (3D): ${chips.join(', ')}`,
        time: t,
        ...(!gate && peopleDrawn ? { view: 'people' } : {}),
        // A completed lazy people load changes the paused drawing once without rebuilding the scene.
        frame,
        running: playing,
        ...(place ? { viewDir: [0.2, 0, 1], eye: EYE } : { viewDir: [0.2, 0.2, 1] }),
      }}
      top={chips.map((c) => (
        <span key={c.slice(0, 2)} className="chem-chip mono">
          {c}
        </span>
      ))}
      caption={[
        gate ? GATE_CAPTION : RULER_CAPTION,
        ...(!gate
          ? [rulerCaptionParts.includes('people') ? RULER_PEOPLE_CAPTION : RULER_HANDS_CAPTION]
          : []),
        ...(place ? [PHOTO] : []),
      ]
        .map(Lz)
        .join(' ')}
      captionSummary={
        place
          ? gate
            ? translate('sim3d.placeCaption.gravityTiming')
            : [
                translate('sim3d.placeCaption.short.illustration'),
                ...rulerCaptionParts.map((part) =>
                  translate(`sim3d.placeCaption.short.${part}` as const),
                ),
                translate('sim3d.placeCaption.short.background'),
              ].join(' · ')
          : undefined
      }
    />
  );
}
