import { Suspense, lazy, useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { XYChart } from '@/ui/charts/XYChart';
import { prefersReducedMotion } from '@/ui/three/availability';
import { useFrameLoop } from '@/ui/three/loop';
import { L, usePublishCard } from '../common';
import { useFmt } from '../fmt';
import { MoreInBasic, Range } from '../ui';
import { ROLES } from '../view3d/palette';
import { useNo3dNotice, useNo3dReason } from '../view3d/support';
import { fickTimeEnd, twoCompartment } from './transport';
import { useTransport, type TransportState } from './store';
import { drawDiffusion, slots2d } from './picture2d';
import { TransportChips } from './chips';
import { useOsmosis } from './osmosisData';
import { DIFFUSION_CARD, OSMOSIS_CARD } from './transportCards';
import { BLOCKED_NOTE, DIFFUSION_ILLUSTRATION } from './transport3d/components';
import type { DiffusionFrame, DiffusionModel3D } from './transport3d/diffusion';
import { diffusionPlan } from './transport3d/diffusionLayout';
import { diffusionPicture, osmosisPicture, type Fmt } from './transport3d/facts';
import type { OsmosisFrame, OsmosisModel3D } from './transport3d/osmosis';
import { advanceTransport, pageOf, shownMoment, useTransportRun } from './transport3d/run';
import { useTransport3D } from './transport3d/store';
import { Transport3DSwitch } from './transport3d/Transport3DSwitch';
import { TransportPlayer } from './transport3d/TransportPlayer';
import '../bio.css';
import { No3dNotice } from '../view3d/No3dNotice';

// three.js and the 3D apparatus load only when the 3D view is shown.
const Transport3DView = lazy(() =>
  import('./transport3d/Transport3DView').then((m) => ({ default: m.Transport3DView })),
);

/* ───────────────────────────── The 2D pictures ───────────────────────────── */

function DiffusionCanvas({ model, frame }: { model: DiffusionModel3D; frame: DiffusionFrame }) {
  const Lz = useLocalized();
  const fmt = useViewFmt();
  const plan = useMemo(() => diffusionPlan(model, slots2d(model.inputs.pores)), [model]);
  const labels = {
    left: Lz(L(`Ngăn 1: ${fmt.int(frame.n1)} hạt`, `Side 1: ${fmt.int(frame.n1)} particles`)),
    right: Lz(L(`Ngăn 2: ${fmt.int(frame.n2)} hạt`, `Side 2: ${fmt.int(frame.n2)} particles`)),
  };
  const ref = useCanvas(
    (d) => {
      drawDiffusion(d, plan, frame, !prefersReducedMotion(), labels);
    },
    false,
    [plan, frame, labels.left, labels.right],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(diffusionPicture(model, frame, fmt))}
    />
  );
}

function OsmosisCanvas({ model, frame }: { model: OsmosisModel3D; frame: OsmosisFrame }) {
  const Lz = useLocalized();
  const fmt = useFmt();
  const words = useViewFmt();
  const { p, eq } = model;
  const { hL, hR } = frame;
  const labels = {
    sol: Lz(L('Dung dịch', 'Solution')),
    water: Lz(L('Nước cất', 'Pure water')),
    membrane: Lz(L('Màng bán thấm', 'Semipermeable membrane')),
  };
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const hMax = Math.max(eq.hL, p.h0) * 1.25;
      const armW = Math.min(90, width / 8);
      const bottomH = armW * 0.8;
      const base = height - bottomH - 12;
      const top = 28;
      const scale = (base - top) / hMax;
      const cx = width / 2;
      const lx = cx - 2.2 * armW;
      const rx = cx + 1.2 * armW;
      // Liquid.
      const solution = css(ROLES.solute.token);
      const water = css('--chart-1');
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = solution;
      ctx.fillRect(lx, base - hL * scale, armW, hL * scale + bottomH);
      ctx.fillRect(lx, base, cx - lx, bottomH);
      ctx.fillStyle = water;
      ctx.fillRect(rx, base - hR * scale, armW, hR * scale + bottomH);
      ctx.fillRect(cx, base, rx + armW - cx, bottomH);
      ctx.globalAlpha = 1;
      // Glass.
      ctx.strokeStyle = css('--border-strong');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx, top);
      ctx.lineTo(lx, base + bottomH);
      ctx.lineTo(rx + armW, base + bottomH);
      ctx.lineTo(rx + armW, top);
      ctx.moveTo(lx + armW, top);
      ctx.lineTo(lx + armW, base);
      ctx.lineTo(rx, base);
      ctx.lineTo(rx, top);
      ctx.stroke();
      // Membrane.
      ctx.strokeStyle = css(ROLES.membrane.token);
      ctx.lineWidth = 4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, base);
      ctx.lineTo(cx, base + bottomH);
      ctx.stroke();
      ctx.setLineDash([]);
      // Initial level and Δh bracket.
      ctx.strokeStyle = css('--text-faint');
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lx - 20, base - p.h0 * scale);
      ctx.lineTo(rx + armW + 20, base - p.h0 * scale);
      ctx.stroke();
      ctx.setLineDash([]);
      const yl = base - hL * scale;
      const yr = base - hR * scale;
      ctx.strokeStyle = css('--text');
      ctx.beginPath();
      ctx.moveTo(rx + armW + 30, yl);
      ctx.lineTo(rx + armW + 30, yr);
      ctx.moveTo(rx + armW + 24, yl);
      ctx.lineTo(rx + armW + 36, yl);
      ctx.moveTo(rx + armW + 24, yr);
      ctx.lineTo(rx + armW + 36, yr);
      ctx.moveTo(lx + armW, yl);
      ctx.lineTo(rx + armW + 30, yl);
      ctx.stroke();
      ctx.fillStyle = css('--text');
      ctx.font = '13px sans-serif';
      ctx.fillText(`Δh = ${fmt((hL - hR) * 100)} cm`, rx + armW + 42, (yl + yr) / 2 + 4);
      ctx.fillText(labels.sol, lx, top - 10);
      ctx.fillText(labels.water, rx, top - 10);
      ctx.fillStyle = css('--text-muted');
      ctx.font = '12px sans-serif';
      ctx.fillText(labels.membrane, rx + armW + 12, base + bottomH / 2 + 4);
    },
    false,
    [p, eq, hL, hR, labels.sol, labels.water, labels.membrane],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(osmosisPicture(frame, words))}
    />
  );
}

/* ───────────────────────────── Module views ───────────────────────────── */

/**
 * "Khuếch tán & thẩm thấu": the 3D view (default) or the 2D pictures, by the lesson store's saved
 * `view3d`. The 2D pictures take over when WebGL is missing or lost, or on the Low quality tier.
 */
export function DiffusionOsmosisStage() {
  const view3d = useTransport((s) => s.view3d);
  const reason = useNo3dReason(useTransport3D((s) => s.webglFailed));
  const notice = useNo3dNotice(view3d, reason);
  if (view3d && !reason)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Transport3DView />
      </Suspense>
    );
  return <DiffusionOsmosis2D notice={notice} />;
}

/** Numbers in the shared words of the two views (`transport3d/facts.ts`). */
function useViewFmt(): Fmt {
  const locale = useSettingsStore((s) => s.locale);
  return {
    int: (v) => formatNumber(locale, v),
    sig: (v, d) => formatNumber(locale, v, { maximumSignificantDigits: d }),
  };
}

function DiffusionOsmosis2D({ notice }: { notice: string | undefined }) {
  const mode = useTransport((s) => s.mode);
  usePublishCard(mode === 'diffusion' ? DIFFUSION_CARD : OSMOSIS_CARD);
  const Lz = useLocalized();
  const fmt = useViewFmt();
  // The 3D view's clock and model: the same moment in both pictures.
  const run = useTransportRun();
  const playing = useTransport3D((s) => s.playing);
  useFrameLoop(playing, (dt) => {
    advanceTransport(dt, run.span);
    return true;
  });
  const { view } = run;
  return (
    <div className="bio-view tr2d">
      <div className="chem-overlay">
        <TransportChips />
        {notice && <No3dNotice text={notice} />}
        <Transport3DSwitch />
      </div>
      <div className="tr2d__pic">
        {view.mode === 'diffusion' ? (
          <DiffusionCanvas model={view.model} frame={view.frame} />
        ) : (
          <OsmosisCanvas model={view.model} frame={view.frame} />
        )}
      </div>
      <TransportPlayer run={run} fmt={fmt} />
      {view.mode === 'diffusion' && (
        <p className="m3d__caption">
          {Lz(DIFFUSION_ILLUSTRATION)} {view.model.blocked && Lz(BLOCKED_NOTE)}
        </p>
      )}
    </div>
  );
}

export function DiffusionOsmosisPanel() {
  const Lz = useLocalized();
  const st = useTransport();
  const initial = useTransport.getInitialState();
  const set = (patch: Partial<TransportState>) => {
    useTransport.setState(patch);
  };
  if (st.mode === 'diffusion')
    return (
      <div className="chem-form">
        <p className="econf__label">{Lz(L('Hình minh họa', 'Illustration'))}</p>
        <Range
          label={L('Số lỗ trên màng', 'Pores in the membrane')}
          value={st.pores}
          min={0}
          max={8}
          step={1}
          onChange={(pores) => {
            set({ pores });
          }}
        />
        <Range
          label={L('Số hạt chất tan', 'Solute particles')}
          value={st.particles}
          min={20}
          max={400}
          step={20}
          onChange={(particles) => {
            set({ particles });
          }}
        />
        <p className="econf__label">{Lz(L('Mô hình Fick (đồ thị)', 'Fick model (chart)'))}</p>
        <Range
          label={L('C₁ ban đầu', 'Initial C₁')}
          unit="mM"
          value={st.c1}
          min={0}
          max={20}
          step={0.5}
          onChange={(c1) => {
            set({ c1 });
          }}
        />
        <Range
          label={L('C₂ ban đầu', 'Initial C₂')}
          unit="mM"
          value={st.c2}
          min={0}
          max={20}
          step={0.5}
          onChange={(c2) => {
            set({ c2 });
          }}
        />
        {/* Basic: the volumes and the membrane's permeability keep their defaults. */}
        <MoreInBasic
          count={3}
          changed={st.v1 !== initial.v1 || st.v2 !== initial.v2 || st.pa !== initial.pa}
        >
          <Range
            label={L('Thể tích ngăn 1, V₁', 'Volume V₁')}
            unit="mL"
            value={st.v1}
            min={0.5}
            max={5}
            step={0.5}
            onChange={(v1) => {
              set({ v1 });
            }}
          />
          <Range
            label={L('Thể tích ngăn 2, V₂', 'Volume V₂')}
            unit="mL"
            value={st.v2}
            min={0.5}
            max={5}
            step={0.5}
            onChange={(v2) => {
              set({ v2 });
            }}
          />
          <Range
            label={L('Độ thấm × diện tích, PA', 'Permeability × area, PA')}
            unit={Lz(L('mL/phút', 'mL/min'))}
            value={st.pa}
            min={0.02}
            max={1}
            step={0.02}
            onChange={(pa) => {
              set({ pa });
            }}
          />
        </MoreInBasic>
      </div>
    );
  return (
    <div className="chem-form">
      <Range
        label={L('Nồng độ ban đầu C₀', 'Initial concentration C₀')}
        unit="mmol/L"
        value={st.c0}
        min={0.1}
        max={5}
        step={0.1}
        onChange={(c0) => {
          set({ c0 });
        }}
      />
      <label>
        <span>{Lz(L('Chất tan (hệ số i)', "Solute (van 't Hoff i)"))}</span>
        <select
          value={st.i}
          onChange={(e) => {
            set({ i: Number(e.target.value) });
          }}
        >
          <option value={1}>
            {Lz(L('Glucose / sucrose (i = 1)', 'Glucose / sucrose (i = 1)'))}
          </option>
          <option value={2}>NaCl (i = 2)</option>
          <option value={3}>CaCl₂ (i = 3)</option>
        </select>
      </label>
      <Range
        label={L('Nhiệt độ', 'Temperature')}
        unit="°C"
        value={st.tC}
        min={0}
        max={40}
        step={1}
        onChange={(tC) => {
          set({ tC });
        }}
      />
      <Range
        label={L('Mực chất lỏng ban đầu h₀', 'Initial level h₀')}
        unit="m"
        value={st.h0}
        min={0.05}
        max={0.5}
        step={0.05}
        onChange={(h0) => {
          set({ h0 });
        }}
      />
      <p className="small muted">
        {Lz(
          L(
            '1 mmol/L = 1 mol/m³. Áp suất thẩm thấu lớn: chỉ 1 mmol/L đã nâng cột nước lên hàng chục cm.',
            '1 mmol/L = 1 mol/m³. Osmotic pressure is large: just 1 mmol/L lifts the water by tens of cm.',
          ),
        )}
      </p>
    </div>
  );
}

export function DiffusionOsmosisBottom() {
  const Lz = useLocalized();
  const st = useTransport();
  const osm = useOsmosis();
  // The run on the stage: the span it is in and the moment it shows.
  const run = useTransport3D();
  const { t, osmosis } = run;
  const page = pageOf(run, st.mode === 'diffusion' ? fickTimeEnd(st.v1, st.v2, st.pa) : osm.tEnd);
  const traj = page > 0 && osmosis ? osmosis.traj : osm.traj;
  const fick = useMemo(() => {
    const tEnd = fickTimeEnd(st.v1, st.v2, st.pa);
    const x = Array.from({ length: 201 }, (_, i) => (page + i / 200) * tEnd);
    const at = (t: number) => twoCompartment(st.c1, st.c2, st.v1, st.v2, st.pa, t);
    const c = x.map(at);
    const ceq = (st.c1 * st.v1 + st.c2 * st.v2) / (st.v1 + st.v2);
    return { tEnd, x, c1: c.map((v) => v.c1), c2: c.map((v) => v.c2), eq: x.map(() => ceq), at };
  }, [st.c1, st.c2, st.v1, st.v2, st.pa, page]);
  if (st.mode === 'diffusion')
    return (
      <div className="gas-bottom gas-bottom--single">
        <XYChart
          x={fick.x}
          marker={shownMoment(t, page, fick.tEnd)}
          series={[
            { label: 'C₁', y: fick.c1, at: (m) => fick.at(m).c1 },
            { label: 'C₂', y: fick.c2, at: (m) => fick.at(m).c2, color: 3 },
            { label: Lz(L('Cân bằng', 'Equilibrium')), y: fick.eq, dash: true, color: 2 },
          ]}
          xLabel={Lz(L('Thời gian', 'Time'))}
          xUnit={Lz(L('phút', 'min'))}
          yLabel={Lz(L('Nồng độ', 'Concentration'))}
          yUnit="mM"
          yMin={0}
        />
      </div>
    );
  const dh = traj.hL.map((h) => (2 * h - 2 * osm.p.h0) * 100);
  const finalLabel = osm.eq.dry
    ? L('Δh khi nhánh nước cạn (chưa cân bằng)', 'Δh when the water arm is empty (not balanced)')
    : L('Δh cân bằng', 'Equilibrium Δh');
  return (
    <div className="gas-bottom gas-bottom--single">
      <XYChart
        x={traj.t}
        marker={shownMoment(t, page, osm.tEnd)}
        series={[
          { label: 'Δh(t)', y: dh },
          {
            label: Lz(finalLabel),
            y: traj.t.map(() => osm.eq.dh * 100),
            dash: true,
            color: 2,
          },
        ]}
        xLabel={Lz(L('Thời gian (minh họa)', 'Time (illustrative)'))}
        xUnit="s"
        yLabel="Δh"
        yUnit="cm"
        yMin={0}
      />
    </div>
  );
}
