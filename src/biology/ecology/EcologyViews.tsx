import { Suspense, lazy, useMemo } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { XYChart } from '@/ui/charts/XYChart';
import { L, usePublishCard } from '../common';
import { niceStep, useFmt } from '../fmt';
import { MoreInBasic, Range } from '../ui';
import { useShow3d } from '../view3d/support';
import { Bio3DToolbar } from '../view3d/switch';
import { LogisticChips, LvChips } from './chips';
import { useLogisticPlayback, useLvPlayback } from './clock';
import { logisticExponentialAt, logisticTop, useLogisticData, useLvData, useLvRun } from './data';
import { logistic } from './ecology';
import { useLogistic3D } from './logistic3d/store';
import { LOGISTIC_CARD, LOGISTIC_CARD_3D } from './logisticCard';
import { sampleAt } from './lv3d/binding';
import { useLv3D } from './lv3d/store';
import { LV_CARD, LV_CARD_3D } from './lvCard';
import { phaseClickStart, useLogistic, useLv, type LogisticState, type LvState } from './store';
import '../bio.css';

// three.js and the 3D habitat load only when a 3D view is shown.
const Logistic3DView = lazy(() =>
  import('./logistic3d/Logistic3DView').then((m) => ({ default: m.Logistic3DView })),
);
const Lv3DView = lazy(() => import('./lv3d/Lv3DView').then((m) => ({ default: m.Lv3DView })));

/* ───────────────────────────── Logistic growth ───────────────────────────── */

export function LogisticStage() {
  const { show3d } = useShow3d('logistic');
  // The 3D habitat adds its notes to the card while it is on screen.
  usePublishCard(show3d ? LOGISTIC_CARD_3D : LOGISTIC_CARD);
  if (show3d)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Logistic3DView />
      </Suspense>
    );
  return <Logistic2D />;
}

function Logistic2D() {
  const Lz = useLocalized();
  const st = useLogistic();
  // The moment of the time bar, in the span it lies in (#205 C5).
  const page = useLogistic3D((s) => s.page);
  const T = useLogistic3D((s) => s.t) + page * st.tEnd;
  const d = useLogisticData(page);
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        <LogisticChips />
        <Bio3DToolbar lesson="logistic" />
      </div>
      <div className="bio-stage-chart">
        <XYChart
          x={d.t}
          series={[
            {
              label: Lz(L('Logistic N(t)', 'Logistic N(t)')),
              y: d.logi,
              at: (t) => logistic(st.N0, st.r, st.K, t),
            },
            {
              label: Lz(L('Hàm mũ N₀eʳᵗ (không giới hạn)', 'Exponential N₀eʳᵗ (unlimited)')),
              y: d.expo,
              at: (t) => logisticExponentialAt(st.N0, st.r, t, logisticTop(st.N0, st.K)),
              dash: true,
              color: 1,
            },
            {
              label: Lz(L('Sức chứa K', 'Carrying capacity K')),
              y: d.t.map(() => st.K),
              dash: true,
              color: 2,
            },
          ]}
          marker={T}
          markerY={logistic(st.N0, st.r, st.K, T)}
          xLabel={Lz(L('Thời gian t', 'Time t'))}
          yLabel={Lz(L('Số cá thể N', 'Population size N'))}
          yMin={0}
          yMax={logisticTop(st.N0, st.K)}
        />
      </div>
    </div>
  );
}

export function LogisticPanel() {
  const Lz = useLocalized();
  const st = useLogistic();
  const set = (patch: Partial<LogisticState>) => {
    useLogistic.setState(patch);
  };
  return (
    <div className="chem-form">
      <Range
        label={L('Số cá thể ban đầu N₀', 'Initial size N₀')}
        value={st.N0}
        min={1}
        max={1500}
        step={1}
        integer
        onChange={(N0) => {
          set({ N0 });
        }}
      />
      <Range
        label={L('Tốc độ tăng nội tại r', 'Intrinsic rate r')}
        value={st.r}
        min={0.05}
        max={2}
        step={0.05}
        onChange={(r) => {
          set({ r });
        }}
      />
      <Range
        label={L('Sức chứa K', 'Carrying capacity K')}
        value={st.K}
        min={50}
        max={2000}
        step={50}
        integer
        onChange={(K) => {
          set({ K });
        }}
      />
      <Range
        label={L('Khung thời gian t', 'Time window t')}
        value={st.tEnd}
        min={5}
        max={100}
        step={5}
        onChange={(tEnd) => {
          set({ tEnd });
        }}
      />
      <p className="small muted">
        {Lz(
          L(
            'Nếu N₀ > K, quần thể giảm dần về K. Đơn vị thời gian tùy chọn (ngày, năm…) — r tính theo cùng đơn vị.',
            'If N₀ > K the population decreases towards K. The time unit is arbitrary (days, years…) — r uses the same unit.',
          ),
        )}
      </p>
    </div>
  );
}

export function LogisticBottom() {
  const Lz = useLocalized();
  const st = useLogistic();
  const { t, page } = useLogisticPlayback();
  const data = useMemo(() => {
    const n = 200;
    const top = Math.max(st.K, st.N0) * 1.1;
    const x = Array.from({ length: n + 1 }, (_, i) => (i * top) / n);
    const at = (N: number) => st.r * N * (1 - N / st.K);
    return { x, y: x.map(at), at };
  }, [st.K, st.N0, st.r]);
  const label = Lz(L('dN/dt = rN(1 − N/K)', 'dN/dt = rN(1 − N/K)'));
  const series = useMemo(() => [{ label, y: data.y, at: data.at }], [label, data]);
  // N at the moment of the time bar.
  const now = logistic(st.N0, st.r, st.K, page * st.tEnd + t);
  return (
    <div className="gas-bottom gas-bottom--single">
      <XYChart
        x={data.x}
        series={series}
        marker={now}
        markerY={data.at(now)}
        xLabel={Lz(L('Số cá thể N', 'Population size N'))}
        yLabel="dN/dt"
      />
    </div>
  );
}

/* ───────────────────────────── Lotka–Volterra ───────────────────────────── */

/** The top keeps two rows of chips clear of the plot and of its first number. */
const PAD = { l: 60, r: 20, t: 96, b: 48 };

export function LotkaVolterraStage() {
  const { show3d } = useShow3d('lotkaVolterra');
  // The 3D habitat adds its notes to the card while it is on screen.
  usePublishCard(show3d ? LV_CARD_3D : LV_CARD);
  if (show3d)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Lv3DView />
      </Suspense>
    );
  return <LotkaVolterra2D />;
}

function LotkaVolterra2D() {
  const Lz = useLocalized();
  const fmt = useFmt();
  const { eq } = useLvData();
  const { traj } = useLvRun();
  // The computed sample nearest the moment of the time bar, as in the 3D habitat.
  const k = sampleAt(traj, (traj.t[0] ?? 0) + useLv3D((s) => s.t));
  const xMax = Math.max(...traj.x, eq.x) * 1.1;
  const yMax = Math.max(...traj.y, eq.y) * 1.1;
  const labels = {
    x: Lz(L('Con mồi x', 'Prey x')),
    y: Lz(L('Vật ăn thịt y', 'Predators y')),
    eq: Lz(L('cân bằng', 'equilibrium')),
    start: Lz(L('bắt đầu', 'start')),
  };
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const w = width - PAD.l - PAD.r;
      const h = height - PAD.t - PAD.b;
      const X = (x: number) => PAD.l + (x / xMax) * w;
      const Y = (y: number) => PAD.t + h * (1 - y / yMax);
      ctx.font = '12px sans-serif';
      ctx.strokeStyle = css('--stage-grid-major');
      ctx.fillStyle = css('--text-muted');
      ctx.lineWidth = 1;
      const sx = niceStep(xMax);
      const sy = niceStep(yMax);
      for (let gx = 0; gx <= xMax; gx += sx) {
        ctx.beginPath();
        ctx.moveTo(X(gx), PAD.t);
        ctx.lineTo(X(gx), PAD.t + h);
        ctx.stroke();
        ctx.fillText(fmt(gx, 3), X(gx) - 8, PAD.t + h + 16);
      }
      for (let gy = 0; gy <= yMax; gy += sy) {
        ctx.beginPath();
        ctx.moveTo(PAD.l, Y(gy));
        ctx.lineTo(PAD.l + w, Y(gy));
        ctx.stroke();
        ctx.fillText(fmt(gy, 3), PAD.l - 36, Y(gy) + 4);
      }
      ctx.fillText(labels.x, PAD.l + w - 70, PAD.t + h + 34);
      ctx.save();
      ctx.translate(18, PAD.t + h / 2 + 40);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(labels.y, 0, 0);
      ctx.restore();
      // Nullclines: dx/dt = 0 on y = α/β, dy/dt = 0 on x = γ/δ.
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = css('--text-faint');
      ctx.beginPath();
      ctx.moveTo(X(eq.x), PAD.t);
      ctx.lineTo(X(eq.x), PAD.t + h);
      ctx.moveTo(PAD.l, Y(eq.y));
      ctx.lineTo(PAD.l + w, Y(eq.y));
      ctx.stroke();
      ctx.setLineDash([]);
      // Trajectory.
      ctx.strokeStyle = css('--chart-1');
      ctx.lineWidth = 2;
      ctx.beginPath();
      traj.x.forEach((x, i) => {
        const y = traj.y[i] ?? 0;
        if (i === 0) ctx.moveTo(X(x), Y(y));
        else ctx.lineTo(X(x), Y(y));
      });
      ctx.stroke();
      // Direction arrow a quarter of the way along.
      const i = Math.floor(traj.x.length / 12);
      const ax = X(traj.x[i] ?? 0);
      const ay = Y(traj.y[i] ?? 0);
      const bx = X(traj.x[i + 1] ?? 0);
      const by = Y(traj.y[i + 1] ?? 0);
      const ang = Math.atan2(by - ay, bx - ax);
      ctx.fillStyle = css('--chart-1');
      ctx.beginPath();
      ctx.moveTo(ax + 9 * Math.cos(ang), ay + 9 * Math.sin(ang));
      ctx.lineTo(ax + 7 * Math.cos(ang + 2.5), ay + 7 * Math.sin(ang + 2.5));
      ctx.lineTo(ax + 7 * Math.cos(ang - 2.5), ay + 7 * Math.sin(ang - 2.5));
      ctx.fill();
      // Equilibrium and start.
      ctx.fillStyle = css('--chart-4');
      ctx.beginPath();
      ctx.arc(X(eq.x), Y(eq.y), 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = css('--text');
      ctx.fillText(labels.eq, X(eq.x) + 8, Y(eq.y) - 8);
      ctx.fillStyle = css('--chart-3');
      ctx.beginPath();
      ctx.arc(X(traj.x[0] ?? 0), Y(traj.y[0] ?? 0), 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = css('--text');
      // Away from the equilibrium the loop turns around: the word stays outside the curve.
      const outside = (traj.x[0] ?? 0) < eq.x ? 'right' : 'left';
      ctx.textAlign = outside;
      ctx.fillText(
        labels.start,
        Math.max(PAD.l + 52, X(traj.x[0] ?? 0) + (outside === 'right' ? -10 : 10)),
        Y(traj.y[0] ?? 0) + ((traj.y[0] ?? 0) < eq.y ? 16 : -8),
      );
      ctx.textAlign = 'start';
      // Where the run is now.
      ctx.fillStyle = css('--stage-accent');
      ctx.strokeStyle = css('--bg-stage');
      ctx.beginPath();
      ctx.arc(X(traj.x[k] ?? 0), Y(traj.y[k] ?? 0), 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    },
    false,
    [traj, k, xMax, yMax, eq, labels.x, labels.y, labels.eq, labels.start, fmt],
  );
  return (
    <div className="bio-view">
      <canvas
        ref={ref}
        className="chem-canvas"
        aria-label={Lz(L('Mặt phẳng pha x–y', 'Phase plane x–y'))}
        onClick={(e) => {
          // Click sets a new starting point (an initial condition, not an intervention).
          const rect = e.currentTarget.getBoundingClientRect();
          const w = rect.width - PAD.l - PAD.r;
          const h = rect.height - PAD.t - PAD.b;
          const x = ((e.clientX - rect.left - PAD.l) / w) * xMax;
          const y = (1 - (e.clientY - rect.top - PAD.t) / h) * yMax;
          if (x > 0 && y > 0 && x <= xMax && y <= yMax) useLv.setState(phaseClickStart(x, y));
        }}
      />
      <div className="chem-overlay">
        <LvChips />
        <Bio3DToolbar lesson="lotkaVolterra" />
        <span className="chem-chip">
          {Lz(L('Bấm vào đồ thị để chọn điểm bắt đầu', 'Click the plot to pick a start point'))}
        </span>
      </div>
    </div>
  );
}

export function LotkaVolterraPanel() {
  const st = useLv();
  const initial = useLv.getInitialState();
  const set = (patch: Partial<LvState>) => {
    useLv.setState(patch);
  };
  return (
    <div className="chem-form">
      <Range
        label={L('Tốc độ sinh của con mồi (α)', 'Prey birth rate (α)')}
        value={st.alpha}
        min={0.1}
        max={3}
        step={0.05}
        onChange={(alpha) => {
          set({ alpha });
        }}
      />
      <Range
        label={L('Tốc độ bị ăn (β)', 'Predation rate (β)')}
        value={st.beta}
        min={0.01}
        max={0.5}
        step={0.005}
        onChange={(beta) => {
          set({ beta });
        }}
      />
      <Range
        label={L('Hiệu suất chuyển hóa mồi (δ)', 'Predator efficiency (δ)')}
        value={st.delta}
        min={0.005}
        max={0.3}
        step={0.005}
        onChange={(delta) => {
          set({ delta });
        }}
      />
      <Range
        label={L('Tốc độ chết của vật ăn thịt (γ)', 'Predator death rate (γ)')}
        value={st.gamma}
        min={0.1}
        max={3}
        step={0.05}
        onChange={(gamma) => {
          set({ gamma });
        }}
      />
      <Range
        label={L('Khung thời gian t', 'Time window t')}
        value={st.tEnd}
        min={5}
        max={100}
        step={5}
        onChange={(tEnd) => {
          set({ tEnd });
        }}
      />
      {/* Basic: the start point can still be picked by clicking the 2D phase plot. */}
      <MoreInBasic count={2} changed={st.x0 !== initial.x0 || st.y0 !== initial.y0}>
        <Range
          label={L('Con mồi ban đầu x₀', 'Initial prey x₀')}
          value={st.x0}
          min={1}
          max={100}
          step={1}
          onChange={(x0) => {
            set({ x0 });
          }}
        />
        <Range
          label={L('Vật ăn thịt ban đầu y₀', 'Initial predators y₀')}
          value={st.y0}
          min={1}
          max={50}
          step={1}
          onChange={(y0) => {
            set({ y0 });
          }}
        />
      </MoreInBasic>
    </div>
  );
}

export function LotkaVolterraBottom() {
  const Lz = useLocalized();
  // The span on the time bar (#205 C5), and the computed sample nearest its moment.
  const { traj } = useLvRun();
  const { t } = useLvPlayback();
  const k = sampleAt(traj, (traj.t[0] ?? 0) + t);
  return (
    <div className="gas-bottom gas-bottom--single">
      <XYChart
        x={traj.t}
        series={[
          { label: Lz(L('Con mồi x', 'Prey x')), y: traj.x },
          { label: Lz(L('Vật ăn thịt y', 'Predators y')), y: traj.y, color: 3 },
        ]}
        marker={traj.t[k] ?? null}
        xLabel={Lz(L('Thời gian t', 'Time t'))}
        yLabel={Lz(L('Số cá thể', 'Population'))}
        yMin={0}
      />
    </div>
  );
}
