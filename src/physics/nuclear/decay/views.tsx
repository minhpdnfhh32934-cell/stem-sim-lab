import { lazy, Suspense, useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import type { LocalizedText } from '@/core/data/dataset';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { usePublishCard } from '@/modules/usePublishCard';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { useShow3d } from '@/biology/view3d/support';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { sci } from '@/ui/sciNumber';
import { axes, dot, twoFrames, type Css, type Frame } from '../../common/chart2d';
import { ActionRow, ChoiceGroup, LabeledNumber } from '@/ui/ModuleControls';
import { DataTable } from '../../gas/DataTable';
import { COUNTS_23_1, DOSE, EXPOSURE, ISOTOPES, isotope } from '../data';
import {
  activity,
  doseAt,
  halfLifeFrom,
  lambdaOf,
  remaining,
  toCurie,
  toSeconds,
} from '../decayModel';
import {
  HALF_LIVES,
  SAMPLE,
  STEPS,
  decayOrder,
  lawLeft,
  randomRun,
  stepAt,
  stepsTo,
} from '../nuclear3d';
import { L, TITLE, UNIT_NAME, decayCard, leftText } from './card';
import { decayClock } from './clock';
import { SOURCES, TABS, UNITS, setDecay, useDecayStore, type Tab } from './store';
import '../nuclear.css';

const Decay3DView = lazy(() => import('./Decay3DView').then((m) => ({ default: m.Decay3DView })));

const TAB_NAME: Record<Tab, LocalizedText> = {
  law: L('Định luật phóng xạ', 'Decay law'),
  random: L('Tính ngẫu nhiên', 'Randomness'),
  safety: L('An toàn phóng xạ', 'Radiation safety'),
};
const QUESTIONS = ['rn220', 'f18', 'o15'] as const;
type Question = (typeof QUESTIONS)[number];
const QUESTION_NAME: Record<Question, LocalizedText> = {
  rn220: L('Rn-220 (tr. 107)', 'Rn-220 (p. 107)'),
  f18: L('F-18 (tr. 109)', 'F-18 (p. 109)'),
  o15: L('O-15 (tr. 108)', 'O-15 (p. 108)'),
};
const SLICE_TOKENS = [
  '--chart-1',
  '--chart-2',
  '--chart-4',
  '--chart-3',
  '--chart-5',
  '--text-muted',
];

function loadQuestion(q: Question) {
  if (q === 'rn220')
    setDecay({ tab: 'law', source: 'custom', unit: 'second', T: 55, t: 110, N0: 1e6 });
  // 10⁹ Bq in 1 mL at t = 0: N₀ = H₀/λ with T = 110 min (the panel shows H₀).
  else if (q === 'f18')
    setDecay({
      tab: 'law',
      source: 'custom',
      unit: 'second',
      T: 6600,
      t: 86400,
      N0: 1e9 / lambdaOf(6600),
    });
  else setDecay({ tab: 'law', leftPct: 25, after: 244, unit: 'second', source: 'custom', T: 120 });
}

function useFmt() {
  const locale = useSettingsStore((s) => s.locale);
  return {
    locale,
    n: (v: number, d = 3) => formatNumber(locale, v, { maximumFractionDigits: d }),
  };
}

/** The sample of nuclei: the ones left, and the decayed ones small and grey (which: illustration). */
function drawSample(
  ctx: CanvasRenderingContext2D,
  css: Css,
  f: Frame,
  left: number,
  order: readonly number[],
) {
  const cols = Math.max(1, Math.round(Math.sqrt((SAMPLE * f.w) / Math.max(1, f.h))));
  const rows = Math.ceil(SAMPLE / cols);
  const cell = Math.min(f.w / cols, f.h / rows);
  const x0 = f.x + (f.w - cell * cols) / 2;
  const y0 = f.y + (f.h - cell * rows) / 2;
  order.forEach((i, rank) => {
    const gone = rank < SAMPLE - left;
    ctx.fillStyle = css(gone ? '--text-faint' : '--chart-4');
    ctx.beginPath();
    ctx.arc(
      x0 + ((i % cols) + 0.5) * cell,
      y0 + (Math.floor(i / cols) + 0.5) * cell,
      cell * (gone ? 0.16 : 0.36),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
}

function LawView() {
  const Lz = useLocalized();
  const { locale, n } = useFmt();
  const { T, t, unit, seed } = useDecayStore();
  const left = lawLeft(t, T);
  const order = useMemo(() => decayOrder(seed), [seed]);
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const [fa, fb] = twoFrames(width, height);
      drawSample(ctx, css, { ...fb, x: fb.x - 40, w: fb.w + 40 }, left, order);
      ctx.fillStyle = css('--text');
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Lz(leftText(left)), fb.x + fb.w / 2 - 20, fb.y + fb.h + 24);
      const span = HALF_LIVES * T;
      const a = axes(ctx, css, locale, fa, [0, span], [0, 1.05], {
        x: `t (${Lz(UNIT_NAME[unit])})`,
        y: 'N/N₀',
      });
      // Hình 23.5: the halvings at T, 2T, 3T.
      ctx.strokeStyle = css('--text-muted');
      ctx.fillStyle = css('--text-muted');
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (let k = 1; k <= 4; k++) {
        const y = 2 ** -k;
        ctx.beginPath();
        ctx.moveTo(a.X(0), a.Y(y));
        ctx.lineTo(a.X(k * T), a.Y(y));
        ctx.lineTo(a.X(k * T), a.Y(0));
        ctx.stroke();
        ctx.fillText(k === 1 ? 'T' : `${k}T`, a.X(k * T) - 4, a.Y(0) - 5);
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = css('--accent');
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const x = (span * i) / 200;
        if (i === 0) ctx.moveTo(a.X(x), a.Y(remaining(x, T)));
        else ctx.lineTo(a.X(x), a.Y(remaining(x, T)));
      }
      ctx.stroke();
      // A time typed past the graph has no point on it.
      if (t <= span) dot(ctx, a.X(t), a.Y(remaining(t, T)), css('--chart-4'));
    },
    false,
    [T, t, unit, left, order, locale, Lz],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(
        L(
          `Sau t = ${n(t)} ${UNIT_NAME[unit].vi}, còn lại ${n(remaining(t, T) * 100, 3)} % số hạt nhân`,
          `After t = ${n(t)} ${UNIT_NAME[unit].en}, ${n(remaining(t, T) * 100, 3)} % of the nuclei are left`,
        ),
      )}
    />
  );
}

function RandomView() {
  const Lz = useLocalized();
  const { locale } = useFmt();
  const { T, t, unit, seed } = useDecayStore();
  const N0 = SAMPLE;
  const count = stepsTo(t, T);
  const left = useMemo(() => randomRun(T, seed, count), [T, seed, count]);
  const now = stepAt(t, T);
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const [fa, fb] = twoFrames(width, height);
      // Bảng 23.1: counts in each 5 s.
      const a = axes(ctx, css, locale, fb, [0, 30], [0, 4], {
        x: 't (s)',
        y: Lz(L('Số tia', 'Counts')),
      });
      ctx.fillStyle = css('--chart-2');
      COUNTS_23_1.forEach((c, k) => {
        ctx.fillRect(a.X(k * 5) + 3, a.Y(c), a.X(5) - a.X(0) - 6, a.Y(0) - a.Y(c));
      });
      // Random decay of 200 nuclei against the law.
      const span = HALF_LIVES * T;
      const b = axes(ctx, css, locale, fa, [0, span], [0, N0 * 1.05], {
        x: `t (${Lz(UNIT_NAME[unit])})`,
        y: 'N',
      });
      ctx.strokeStyle = css('--accent');
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const x = (span * i) / 200;
        if (i === 0) ctx.moveTo(b.X(x), b.Y(N0 * remaining(x, T)));
        else ctx.lineTo(b.X(x), b.Y(N0 * remaining(x, T)));
      }
      ctx.stroke();
      // The steps up to t; what the run still has to come is faint.
      const x = (k: number) => b.X((span * Math.min(k, STEPS)) / STEPS);
      const steps = (from: number, to: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(x(from), b.Y(left[from] ?? 0));
        for (let k = from; k <= to; k++) {
          ctx.lineTo(x(k), b.Y(left[k] ?? 0));
          ctx.lineTo(x(k + 1), b.Y(left[k] ?? 0));
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      };
      ctx.strokeStyle = css('--chart-4');
      ctx.lineWidth = 2;
      steps(now, STEPS, 0.3);
      if (now > 0) steps(0, Math.min(now, STEPS) - 1, 1);
      if (t > span) {
        // A time typed past the graph: the run went on to it, its count is written instead.
        ctx.fillStyle = css('--text');
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(Lz(leftText(left[now] ?? 0)), b.X(span) - 8, b.Y(N0) + 16);
        return;
      }
      const at = b.X(t);
      ctx.beginPath();
      // From the step before: its drop joins the line to the dot.
      ctx.moveTo(x(now), b.Y(left[Math.max(0, now - 1)] ?? 0));
      ctx.lineTo(x(now), b.Y(left[now] ?? 0));
      ctx.lineTo(at, b.Y(left[now] ?? 0));
      ctx.stroke();
      dot(ctx, at, b.Y(left[now] ?? 0), css('--chart-4'), String(left[now] ?? 0));
    },
    false,
    [T, t, unit, now, left, locale, Lz],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(
        L(
          `Minh họa ngẫu nhiên: 200 hạt nhân, sau 5 chu kì còn ${left[STEPS] ?? 0}; Bảng 23.1: ${COUNTS_23_1.join(', ')} tia trong mỗi 5 s`,
          `Random illustration: 200 nuclei, ${left[STEPS] ?? 0} left after 5 half-lives; Table 23.1: ${COUNTS_23_1.join(', ')} counts in each 5 s`,
        ),
      )}
    />
  );
}

function SafetyView() {
  const Lz = useLocalized();
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      // Hình 23.10 as a pie under its name; the legend is in the panel.
      const r = Math.min(width, height - 90) * 0.36;
      const cx = width / 2;
      const cy = 96 + r;
      ctx.fillStyle = css('--text');
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        Lz(
          L(
            'Các nguồn phơi nhiễm phóng xạ thụ động (Hình 23.10)',
            'Sources of passive exposure to radiation (Figure 23.10)',
          ),
        ),
        cx,
        76,
      );
      let start = -Math.PI / 2;
      EXPOSURE.forEach((e, k) => {
        const end = start + (e.percent / 100) * Math.PI * 2;
        ctx.fillStyle = css(SLICE_TOKENS[k] ?? '--text-muted');
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, start, end);
        ctx.closePath();
        ctx.fill();
        const mid = (start + end) / 2;
        if (e.percent >= 5) {
          ctx.fillStyle = css('--bg-panel');
          ctx.font = 'bold 14px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            `${e.percent} %`,
            cx + Math.cos(mid) * r * 0.65,
            cy + Math.sin(mid) * r * 0.65 + 5,
          );
        }
        start = end;
      });
    },
    false,
    [Lz],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(
        L(
          `Hình 23.10: ${EXPOSURE.map((e) => `${e.name.vi} ${e.percent} %`).join(', ')}`,
          `Figure 23.10: ${EXPOSURE.map((e) => `${e.name.en} ${e.percent} %`).join(', ')}`,
        ),
      )}
    />
  );
}

export function DecayStage() {
  const Lz = useLocalized();
  const tab = useDecayStore((s) => s.tab);
  const card = useMemo(() => decayCard(), []);
  usePublishCard(card);
  const { show3d } = useShow3d('radioactivity');
  const chips = (
    <>
      <span className="chem-chip">
        <strong className="stage__hud-title">{Lz(TITLE)}</strong>
      </span>
      <span className="chem-chip">{Lz(TAB_NAME[tab])}</span>
    </>
  );
  // A sample of nuclei in space (3D on request); safety stays 2D.
  if (tab !== 'safety' && show3d)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Decay3DView top={chips} tab={tab} />
      </Suspense>
    );
  return (
    <div className="chem-view nuclear">
      {tab === 'law' && <LawView />}
      {tab === 'random' && <RandomView />}
      {tab === 'safety' && <SafetyView />}
      {/* After the canvas, so the 3D / 2D switch is above it and can be clicked. */}
      <div className="chem-overlay">
        {chips}
        {tab !== 'safety' && <Bio3DToolbar lesson="radioactivity" />}
      </div>
    </div>
  );
}

function LawPanel() {
  const Lz = useLocalized();
  const { locale, n } = useFmt();
  const s = useDecayStore();
  const Ts = toSeconds(s.T, s.unit);
  const ts = toSeconds(s.t, s.unit);
  const left = remaining(ts, Ts);
  const H0 = activity(s.N0, Ts);
  const foundT = halfLifeFrom(s.leftPct / 100, s.after);
  return (
    <>
      <ChoiceGroup
        label={Lz(L('Đồng vị (Bảng 23.2)', 'Isotope (Table 23.2)'))}
        items={SOURCES}
        value={s.source}
        name={(id) =>
          id === 'custom' ? Lz(L('Tự nhập T', 'Type T')) : `${isotope(id).symbol}-${isotope(id).A}`
        }
        onPick={(id) => {
          setDecay({ source: id });
        }}
      />
      {s.source === 'custom' && (
        <>
          <LabeledNumber
            label={Lz(L('Chu kì bán rã T', 'Half-life T'))}
            value={s.T}
            onChange={(v) => {
              setDecay({ T: v });
            }}
          />
          <ChoiceGroup
            label={Lz(L('Đơn vị thời gian', 'Time unit'))}
            items={UNITS}
            value={s.unit}
            name={(u) => Lz(UNIT_NAME[u])}
            onPick={(u) => {
              setDecay({ unit: u });
            }}
            segmented
          />
        </>
      )}
      <LabeledNumber
        label={Lz(L(`Thời gian t (${UNIT_NAME[s.unit].vi})`, `Time t (${UNIT_NAME[s.unit].en})`))}
        value={s.t}
        min={0}
        onChange={(v) => {
          setDecay({ t: v });
        }}
      />
      <LabeledNumber
        label={Lz(L('Số hạt nhân ban đầu N₀', 'Nuclei at the start N₀'))}
        value={s.N0}
        onChange={(v) => {
          setDecay({ N0: v });
        }}
      />
      <dl className="nuclear-panel__facts">
        <dt>T</dt>
        <dd className="mono">{`${n(s.T)} ${Lz(UNIT_NAME[s.unit])}`}</dd>
        <dt>λ = ln2/T</dt>
        <dd className="mono">{`${sci(locale, lambdaOf(Ts))} s⁻¹`}</dd>
        <dt>{Lz(L('Còn lại N/N₀', 'Left N/N₀'))}</dt>
        <dd className="mono nuclear-panel__left">{`${n(left * 100, 3)} %`}</dd>
        <dt>N</dt>
        <dd className="mono">{sci(locale, s.N0 * left)}</dd>
        <dt>{Lz(L('Độ phóng xạ ban đầu H₀', 'Initial activity H₀'))}</dt>
        <dd className="mono">{`${sci(locale, H0)} Bq = ${sci(locale, toCurie(H0))} Ci`}</dd>
        <dt>{Lz(L('Độ phóng xạ lúc t', 'Activity at t'))}</dt>
        <dd className="mono">{`${sci(locale, H0 * left)} Bq`}</dd>
      </dl>
      <h4 className="nuclear-panel__head">{Lz(L('Tìm chu kì bán rã', 'Find the half-life'))}</h4>
      <LabeledNumber
        label={Lz(L('Phần còn lại (%)', 'Share left (%)'))}
        value={s.leftPct}
        onChange={(v) => {
          setDecay({ leftPct: v });
        }}
      />
      <LabeledNumber
        label={Lz(L('Sau thời gian (s)', 'After a time (s)'))}
        value={s.after}
        onChange={(v) => {
          setDecay({ after: v });
        }}
      />
      <dl className="nuclear-panel__facts">
        <dt>T</dt>
        <dd className="mono nuclear-panel__found">{`${n(foundT, 2)} s`}</dd>
      </dl>
      <ActionRow
        label={Lz(L('Câu hỏi trong sách', 'Questions in the book'))}
        items={QUESTIONS}
        name={(q) => Lz(QUESTION_NAME[q])}
        onPick={loadQuestion}
      />
    </>
  );
}

function RandomPanel() {
  const Lz = useLocalized();
  const { n } = useFmt();
  const { seed, T, unit } = useDecayStore();
  return (
    <>
      <dl className="nuclear-panel__facts">
        <dt>{Lz(L('Chu kì bán rã T', 'Half-life T'))}</dt>
        <dd className="mono">{`${n(T)} ${Lz(UNIT_NAME[unit])}`}</dd>
      </dl>
      <p className="small">
        {Lz(
          L(
            'Bên phải: số tia phóng xạ đếm được trong mỗi 5 s (Bảng 23.1) thay đổi thất thường, không đoán trước được. Bên trái: minh họa 200 hạt nhân phân rã ngẫu nhiên (đường bậc thang) so với định luật phóng xạ (đường trơn), cùng chu kì bán rã đang chọn.',
            'Right: the counts in each 5 s (Table 23.1) jump about unpredictably. Left: an illustration of 200 nuclei decaying at random (the steps) against the decay law (the smooth line) for the chosen half-life.',
          ),
        )}
      </p>
      <ActionRow
        label={Lz(L('Minh họa', 'Illustration'))}
        items={['again'] as const}
        name={() => Lz(L('Thử lần khác', 'Another run'))}
        onPick={() => {
          setDecay({ seed: seed + 1 });
          decayClock.open();
        }}
      />
    </>
  );
}

function SafetyPanel() {
  const Lz = useLocalized();
  const { n } = useFmt();
  const { dose1, d1, d2 } = useDecayStore();
  return (
    <>
      <ul className="nuclear-legend">
        {EXPOSURE.map((e, k) => (
          <li key={e.id}>
            <span
              className="nuclear-legend__swatch"
              style={{ background: `var(${SLICE_TOKENS[k] ?? '--text-muted'})` }}
            />
            {`${Lz(e.name)}: ${e.percent} %`}
          </li>
        ))}
      </ul>
      <dl className="nuclear-panel__facts">
        <dt>{Lz(L('Liều từ nguồn thụ động', 'Dose from passive sources'))}</dt>
        <dd className="mono">{`${n(DOSE.background_mSv)} mSv/${Lz(L('năm', 'year'))}`}</dd>
        <dt>
          {Lz(
            L(
              'Giới hạn cho công chúng (không tính phông tự nhiên và y tế)',
              'Limit for the public (natural background and medical care not counted)',
            ),
          )}
        </dt>
        <dd className="mono">{`${n(DOSE.public_mSv)} mSv/${Lz(L('năm', 'year'))}`}</dd>
        <dt>{Lz(L('Học sinh 16–18 tuổi thực hành', 'Learners aged 16–18 in practice'))}</dt>
        <dd className="mono">{`${n(DOSE.learner_16_18_mSv)} mSv/${Lz(L('năm', 'year'))}`}</dd>
        <dt>{Lz(L('Người làm việc bức xạ', 'Radiation workers'))}</dt>
        <dd className="mono">{`${n(DOSE.worker_mSv)} mSv/${Lz(L('năm', 'year'))}`}</dd>
      </dl>
      <h4 className="nuclear-panel__head">{Lz(L('Giữ khoảng cách', 'Keep your distance'))}</h4>
      <LabeledNumber
        label={Lz(L('Liều ở khoảng cách d₁ (đơn vị bất kì)', 'Dose at d₁ (any unit)'))}
        value={dose1}
        onChange={(v) => {
          setDecay({ dose1: v });
        }}
      />
      <LabeledNumber
        label={Lz(L('Khoảng cách d₁ (m)', 'Distance d₁ (m)'))}
        value={d1}
        onChange={(v) => {
          setDecay({ d1: v });
        }}
      />
      <LabeledNumber
        label={Lz(L('Khoảng cách d₂ (m)', 'Distance d₂ (m)'))}
        value={d2}
        onChange={(v) => {
          setDecay({ d2: v });
        }}
      />
      <dl className="nuclear-panel__facts">
        <dt>{Lz(L('Liều ở d₂', 'Dose at d₂'))}</dt>
        <dd className="mono nuclear-panel__dose">{n(doseAt(dose1, d1, d2), 4)}</dd>
      </dl>
      <p className="small">
        {Lz(
          L(
            'Theo Thông tư 19/2012/TT-BKHCN (sách tr. 113). Ba nguyên tắc an toàn: giữ khoảng cách đủ xa, dùng tấm chắn đủ tốt, giảm thời gian phơi nhiễm.',
            'From Circular 19/2012/TT-BKHCN (book p. 113). Three safety rules: keep far enough away, use good shielding, cut the exposure time.',
          ),
        )}
      </p>
    </>
  );
}

export function DecayPanel() {
  const Lz = useLocalized();
  const tab = useDecayStore((s) => s.tab);
  return (
    <div className="chem-form nuclear-panel">
      <ChoiceGroup
        label={Lz(L('Phần bài học', 'Part'))}
        items={TABS}
        value={tab}
        name={(t) => Lz(TAB_NAME[t])}
        onPick={(t) => {
          setDecay({ tab: t });
          decayClock.open();
        }}
        segmented
      />
      {tab === 'law' && <LawPanel />}
      {tab === 'random' && <RandomPanel />}
      {tab === 'safety' && <SafetyPanel />}
    </div>
  );
}

/** The table of the open part. */
export function DecayBottom() {
  const Lz = useLocalized();
  const { n } = useFmt();
  const { tab, T, unit, seed, dose1, d1 } = useDecayStore();
  const run = useMemo(() => randomRun(T, seed), [T, seed]);
  if (tab === 'random')
    return (
      <div className="nuclear-tables">
        <DataTable
          className="nuclear-table"
          caption={Lz(
            L(
              `${SAMPLE} hạt nhân: định luật và lần thử này`,
              `${SAMPLE} nuclei: the law and this run`,
            ),
          )}
          head={[
            `t (${Lz(UNIT_NAME[unit])})`,
            Lz(L('Theo định luật', 'By the law')),
            Lz(L('Lần thử này', 'This run')),
          ]}
          rows={Array.from({ length: HALF_LIVES + 1 }, (_, k) => [
            k === 0 ? '0' : `${k === 1 ? '' : k}T = ${n(k * T)}`,
            n(SAMPLE * remaining(k, 1), 1),
            run[(k * STEPS) / HALF_LIVES],
          ])}
        />
        <DataTable
          className="nuclear-table"
          caption={Lz(L('Bảng 23.1 (SGK): số tia đếm được', 'Table 23.1 (textbook): the counts'))}
          head={[Lz(L('Khoảng thời gian (s)', 'Time (s)')), Lz(L('Số tia', 'Counts'))]}
          rows={COUNTS_23_1.map((c, k) => [`${k * 5}–${k * 5 + 5}`, c])}
        />
      </div>
    );
  if (tab === 'safety')
    return (
      <DataTable
        className="nuclear-table"
        caption={Lz(
          L(
            'Càng xa nguồn, liều càng nhỏ (nguồn điểm)',
            'Farther away, a smaller dose (point source)',
          ),
        )}
        head={[
          Lz(L('Khoảng cách (m)', 'Distance (m)')),
          Lz(L('Liều (đơn vị đã nhập)', 'Dose (the unit typed in)')),
        ]}
        rows={[1, 2, 3, 4, 5].map((k) => [n(k * d1), n(doseAt(dose1, d1, k * d1), 4)])}
      />
    );
  return (
    <DataTable
      className="nuclear-table"
      caption={Lz(L('Bảng 23.2 (SGK): chu kì bán rã', 'Table 23.2 (textbook): half-lives'))}
      head={[Lz(L('Đồng vị phóng xạ', 'Isotope')), 'T']}
      rows={ISOTOPES.map((i) => [
        `${Lz(i.name)} (${i.symbol}-${i.A})`,
        `${n(i.half_life)} ${Lz(UNIT_NAME[i.unit])}`,
      ])}
    />
  );
}
