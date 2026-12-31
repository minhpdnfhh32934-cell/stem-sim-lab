import { lazy, Suspense, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLocalized } from '@/app/i18n/localized';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { useShow3d } from '@/biology/view3d/support';
import type { LocalizedText } from '@/core/data/dataset';
import { cx } from '@/ui/cx';
import { L, usePublishCard } from '../common';
import { Segmented } from '../ui';
import { shown, stepAt, storyTime } from '../view3d/primitives/story';
import { MOTION } from '../view3d/texts';
import { OPERON_CARD, OPERON_TITLE } from './card';
import { operonClock } from './clock';
import {
  STRUCTURAL_GENES,
  operon,
  type OperonInput,
  type OperonReason,
  type OperonResult,
  type PartState,
} from './model';
import {
  DNA_END,
  FREE,
  GENES,
  POL_AWAY,
  REGIONS,
  axisY,
  momentAt,
  newMoment,
  placement,
  region,
  storyOf,
  type OperonMoment,
} from './operon3d/layout';
import { restoreOperon, useOperon } from './store';
import '../bio.css';
import './operon.css';

const Operon3DView = lazy(() =>
  import('./operon3d/Operon3DView').then((m) => ({ default: m.Operon3DView })),
);

/** What the model ends with: the picture beside it may still be telling how it comes about. */
const OUTCOME = (transcribed: boolean) =>
  transcribed
    ? L('Kết quả: các gene cấu trúc được phiên mã', 'Outcome: the structural genes are transcribed')
    : L(
        'Kết quả: các gene cấu trúc không được phiên mã',
        'Outcome: the structural genes are not transcribed',
      );

const REASON: Record<OperonReason, LocalizedText> = {
  repressed: L(
    'Không có lactose: protein ức chế liên kết với vùng O, RNA polymerase không phiên mã được các gene cấu trúc.',
    'No lactose: the repressor sits on O and RNA polymerase cannot transcribe the structural genes.',
  ),
  lactose: L(
    'Có lactose: allolactose liên kết với protein ức chế, làm nó không liên kết được với vùng O; RNA polymerase phiên mã các gene cấu trúc.',
    'Lactose present: allolactose binds the repressor, which can no longer bind O; RNA polymerase transcribes the structural genes.',
  ),
  lacIBroken: L(
    'Gene lacI bị hỏng: không có protein ức chế hoạt động, vùng O luôn để trống nên các gene cấu trúc luôn được phiên mã.',
    'lacI damaged: no working repressor, O is always free, so the structural genes are always transcribed.',
  ),
  operatorBroken: L(
    'Vùng O bị hỏng: protein ức chế không liên kết được với O nên các gene cấu trúc luôn được phiên mã.',
    'O damaged: the repressor cannot bind O, so the structural genes are always transcribed.',
  ),
};

const PART_OPTIONS: { id: PartState; label: LocalizedText }[] = [
  { id: 'normal', label: L('Bình thường', 'Normal') },
  { id: 'broken', label: L('Bị hỏng', 'Damaged') },
];

const percent = (x: number) => `${String((100 * x) / DNA_END)}%`;
const share = (x: number) => String(Math.min(1, Math.max(0, x)));

/**
 * The operon as boxes along the DNA of the 3D view (the same places, `momentAt`): the repressor
 * comes down on O or leaves it, RNA polymerase slides along the genes with the mRNA behind it.
 */
function OperonPicture({
  input,
  result,
  now,
}: {
  input: OperonInput;
  result: OperonResult;
  now: OperonMoment;
}) {
  const Lz = useLocalized();
  const { rep, pol, transcribedTo } = now;
  const pl = placement(input, result);
  const genes = region('lacZ').from;
  const lift = (rep.y - axisY(rep.x)) / (FREE[1] - axisY(FREE[0]));
  return (
    <div
      className="operon__picture"
      role="img"
      aria-label={Lz(REASON[result.reason])}
      style={
        {
          '--lift': share(lift),
          '--free': String(1 - now.docked),
          '--away': share((pol.y - axisY(pol.x)) / (POL_AWAY[1] - axisY(POL_AWAY[0]))),
        } as CSSProperties
      }
    >
      {REGIONS.map((r) => (
        <span
          key={r.id}
          style={{ left: percent(r.from), width: percent(r.to - r.from) }}
          className={
            r.id === 'gap'
              ? 'operon__gap'
              : cx(
                  'operon__gene',
                  r.id === 'lacI' && 'operon__gene--reg',
                  pl.broken.includes(r.id) && 'operon__gene--broken',
                  GENES.includes(r.id) &&
                    transcribedTo !== null &&
                    transcribedTo > (r.from + r.to) / 2 &&
                    'operon__gene--on',
                )
          }
        >
          {r.id !== 'gap' && r.id}
        </span>
      ))}
      {pl.repressor && (
        <span className="operon__repressor" style={{ left: percent(rep.x) }}>
          {Lz(L('Protein ức chế', 'Repressor'))}
        </span>
      )}
      {now.allolactose && (
        <span className="operon__allolactose" style={{ left: percent(rep.x) }}>
          Allolactose
        </span>
      )}
      <span className="operon__pol" style={{ '--x': percent(pol.x) } as CSSProperties}>
        RNA polymerase
      </span>
      {transcribedTo !== null && transcribedTo > genes && (
        <span
          className="operon__mrna"
          style={{ left: percent(genes), width: percent(transcribedTo - genes) }}
        >
          mRNA
        </span>
      )}
    </div>
  );
}

/** The 2D page: the picture, the enzymes and the sentence of the step follow the time bar. */
function Operon2D() {
  const Lz = useLocalized();
  const input = useOperon();
  const r = operon(input);
  const steps = storyOf(r);
  const now = newMoment();
  momentAt(steps, r, storyTime(steps, input.course), now);
  return (
    <div className="bio-scroll operon">
      <p className="operon__env">
        {Lz(
          input.lactose
            ? L('Môi trường có lactose', 'Lactose present')
            : L('Môi trường không có lactose', 'No lactose'),
        )}
      </p>
      <OperonPicture input={input} result={r} now={now} />
      <p className="operon__step">{Lz(steps[stepAt(steps, input.course)]?.text ?? L('', ''))}</p>
      <p
        className={cx(
          'operon__verdict',
          r.transcribed ? 'operon__verdict--on' : 'operon__verdict--off',
        )}
      >
        {Lz(OUTCOME(r.transcribed))}
      </p>
      <p className="operon__reason">
        {Lz(REASON[r.reason])} {Lz(MOTION)}
      </p>
      {r.transcribed && (
        <ul className="operon__enzymes" aria-label={Lz(L('Enzyme được tổng hợp', 'Enzymes made'))}>
          {STRUCTURAL_GENES.map((g, k) => (
            <li key={g.gene} style={shown(now.enzymes[k] ?? 0)}>
              <span className="mono">{g.gene}</span> → {g.enzyme}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Điều hòa biểu hiện gene": the operon, on or off, and how it gets there. */
export function OperonStage() {
  const Lz = useLocalized();
  const lactose = useOperon((s) => s.lactose);
  const lacI = useOperon((s) => s.lacI);
  const operator = useOperon((s) => s.operator);
  const r = operon({ lactose, lacI, operator });
  usePublishCard(OPERON_CARD);
  const { show3d } = useShow3d('lacOperon');
  const title = (
    <span className="chem-chip">
      <strong className="stage__hud-title">{Lz(OPERON_TITLE)}</strong>
    </span>
  );
  if (show3d)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Operon3DView
          label={Lz(REASON[r.reason])}
          top={
            <>
              {title}
              <span className="chem-chip">
                {Lz(
                  lactose
                    ? L('Môi trường có lactose', 'Lactose present')
                    : L('Môi trường không có lactose', 'No lactose'),
                )}
              </span>
              <span className={cx('chem-chip', !r.transcribed && 'chem-chip--approx')}>
                {Lz(OUTCOME(r.transcribed))}
              </span>
            </>
          }
        />
      </Suspense>
    );
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        {title}
        <Bio3DToolbar lesson="lacOperon" />
      </div>
      <Operon2D />
    </div>
  );
}

export function OperonPanel() {
  const Lz = useLocalized();
  // Not the moment of the story: the panel stands still while it plays (#481).
  const { lactose, lacI, operator } = useOperon(
    useShallow(({ lactose, lacI, operator }) => ({ lactose, lacI, operator })),
  );
  return (
    <div className="chem-form operon-panel">
      <div className="operon-panel__field">
        <span className="operon-panel__label">
          {Lz(L('Lactose trong môi trường', 'Lactose in the medium'))}
        </span>
        <Segmented<'yes' | 'no'>
          label={L('Lactose trong môi trường', 'Lactose in the medium')}
          value={lactose ? 'yes' : 'no'}
          options={[
            { id: 'no', label: L('Không có', 'Absent') },
            { id: 'yes', label: L('Có', 'Present') },
          ]}
          onChange={(v) => {
            restoreOperon({ lactose: v === 'yes' });
            operonClock.open();
          }}
        />
      </div>
      <div className="operon-panel__field">
        <span className="operon-panel__label">
          {Lz(L('Gene điều hòa lacI', 'Regulator gene lacI'))}
        </span>
        <Segmented<PartState>
          label={L('Gene điều hòa lacI', 'Regulator gene lacI')}
          value={lacI}
          options={PART_OPTIONS}
          onChange={(v) => {
            restoreOperon({ lacI: v });
            operonClock.open();
          }}
        />
      </div>
      <div className="operon-panel__field">
        <span className="operon-panel__label">{Lz(L('Vùng vận hành O', 'Operator O'))}</span>
        <Segmented<PartState>
          label={L('Vùng vận hành O', 'Operator O')}
          value={operator}
          options={PART_OPTIONS}
          onChange={(v) => {
            restoreOperon({ operator: v });
            operonClock.open();
          }}
        />
      </div>
      <p className="small">
        {Lz(
          L(
            'Thí nghiệm của Monod và Jacob (tr. 18): ở lô không có lactose, các enzyme phân giải lactose xuất hiện với lượng không đáng kể; ở lô có lactose, lượng các enzyme này tăng mạnh. Câu 2 (tr. 21): nếu operon vẫn hoạt động khi không có lactose, bộ phận nào có thể bị hỏng?',
            'Monod and Jacob’s experiment (p. 18): without lactose the lactose enzymes are barely found; with lactose they rise sharply. Question 2 (p. 21): if the operon works without lactose, which part may be damaged?',
          ),
        )}
      </p>
    </div>
  );
}
