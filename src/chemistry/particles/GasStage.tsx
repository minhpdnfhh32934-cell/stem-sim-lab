import { Crosshair, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { ScienceCardData } from '@/science-card/types';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { cancelFrame, frameClock, requestFrame } from '@/perf/frames';
import { prefersReducedMotion } from '@/ui/three/availability';
import { IconButton } from '@/ui/IconButton';
import { CSRC, L, usePublishCard } from '../common';
import { TYPE_A, TYPE_B, TYPE_C, TYPE_D } from './gas';
import {
  FOLLOWED,
  gasRuntime,
  recordTrail,
  resetGas,
  sample,
  useGasStore,
  type GasMode,
} from './gasStore';
import '../chem.css';

const TYPE_COLOR = ['--chart-1', '--chart-4', '--chart-3', '--chart-2'];

function cardFor(mode: GasMode): ScienceCardData {
  const common = [
    L(
      'Khí hai chiều gồm các đĩa cứng va chạm đàn hồi (động năng và động lượng bảo toàn); thành bình phản xạ gương.',
      'Two-dimensional gas of hard disks with elastic collisions (kinetic energy and momentum conserved); specular walls.',
    ),
    L(
      'Đơn vị rút gọn: đường kính đĩa = 1, khối lượng = 1, k_{B}T = 1. Tốc độ được đổi sang m/s bằng σ = √(RT/M).',
      'Reduced units: disk diameter = 1, mass = 1, k_{B}T = 1. Speeds are converted to m/s with σ = √(RT/M).',
    ),
  ];
  if (mode === 'maxwell') {
    return {
      title: L('Phân bố Maxwell–Boltzmann (khí 2D)', 'Maxwell–Boltzmann distribution (2D gas)'),
      model: L(
        'Mô phỏng động lực học phân tử; phân bố tốc độ tự thiết lập qua va chạm và được so với lý thuyết cho khí hai chiều.',
        'Molecular dynamics; the speed distribution builds up through collisions and is compared with the theory for a two-dimensional gas.',
      ),
      equations: [
        {
          tex: 'f_{2D}(v) = \\dfrac{m v}{k_B T}\\, e^{-m v^2 / 2 k_B T}',
          label: L('Mô phỏng (2D)', 'Simulated (2D)'),
        },
        {
          tex: 'f_{3D}(v) = 4\\pi \\left(\\dfrac{m}{2\\pi k_B T}\\right)^{3/2} v^2 e^{-m v^2/2k_BT}',
          label: L(
            'Khí thật (3D, SGK) — chỉ để so sánh',
            'Real gas (3D, textbook) — for comparison',
          ),
        },
      ],
      assumptions: [
        ...common,
        L(
          'Phân bố 2D khác dạng 3D: đỉnh ở v = σ thay vì σ√2. Đừng dùng số đo trong mô phỏng làm số liệu của khí thật 3D.',
          'The 2D distribution differs from 3D: its peak is at v = σ, not σ√2. Do not read 3D gas values from this simulation.',
        ),
      ],
      confidence: 'approx',
      confidenceNote: L(
        'Test tự động: tốc độ trung bình khớp √(πkT/2m) trong 2 %, histogram lệch lý thuyết < 5 %.',
        'Automated test: mean speed within 2 % of √(πkT/2m); histogram within 5 % of theory.',
      ),
      userIntervened: false,
      method: L(
        'Bước thời gian cố định, ô lưới tìm va chạm',
        'Fixed time step, cell list for collisions',
      ),
      sources: [CSRC.atkins, CSRC.codata, CSRC.sgk10],
    };
  }
  return {
    title: L('Thuyết va chạm', 'Collision theory'),
    model: L(
      'Phản ứng A + B → C + D chỉ xảy ra khi va chạm có năng lượng theo phương nối tâm ≥ Eₐ (mô hình đường nối tâm). Phản ứng giả định đẳng nhiệt (ΔH = 0) để khí giữ nguyên nhiệt độ.',
      'A + B → C + D happens only when the collision energy along the line of centres is ≥ Eₐ (line-of-centres model). The reaction is taken as thermoneutral (ΔH = 0) so the gas keeps its temperature.',
    ),
    equations: [
      {
        tex: 'f = e^{-E_a/RT}',
        label: L(
          'Tỉ lệ va chạm hiệu quả (va chạm đủ năng lượng / tổng số va chạm)',
          'Fraction of effective collisions (energetic enough / all collisions)',
        ),
      },
      { tex: 'k = A\\,e^{-E_a/RT}', label: L('Phương trình Arrhenius', 'Arrhenius equation') },
    ],
    assumptions: [
      ...common,
      L(
        'Phản ứng minh họa (A, B, C, D không phải chất cụ thể); không có yếu tố định hướng không gian.',
        'Illustrative reaction (A, B, C, D are not real substances); no steric factor.',
      ),
    ],
    confidence: 'approx',
    confidenceNote: L(
      'Test tự động: tỉ lệ va chạm hiệu quả khớp e^(−Eₐ/RT) trong ±0,03.',
      'Automated test: the energetic fraction matches e^(−Eₐ/RT) within ±0.03.',
    ),
    userIntervened: false,
    sources: [CSRC.atkins, CSRC.sgk10],
  };
}

/**
 * The gas always advances by the same step (reduced time), however often the screen draws: the
 * disks' collisions are found step by step, so a step tied to the frame rate gave another count of
 * collisions on every screen.
 */
const GAS_STEP = 1 / 30;
const STEPS_PER_SAMPLE = 6;

/** Particle view shared by the Maxwell–Boltzmann and collision-theory modules. */
export function GasStage({ mode }: { mode: GasMode }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const st = useGasStore(
    useShallow((s) => ({
      running: s.running,
      follow: s.follow,
      version: s.version,
      T: s.T,
      eaKJ: s.eaKJ,
      n: s.n,
    })),
  );
  const card = useMemo(() => cardFor(mode), [mode]);
  usePublishCard(card);
  const still = prefersReducedMotion();

  useEffect(() => {
    // Opens running, or paused with reduced motion (#205 C3).
    useGasStore.setState({ mode, running: !prefersReducedMotion() });
    resetGas();
  }, [mode]);

  // Simulation loop: ~6 reduced time units per real second, sampled 5×/unit.
  useEffect(() => {
    if (!st.running) return;
    let raf = 0;
    let prev = frameClock();
    let acc = 0;
    let lastUi = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const g = gasRuntime.gas;
      if (g && document.visibilityState === 'visible') {
        acc += dt * 6;
        for (; acc >= GAS_STEP; acc -= GAS_STEP) {
          g.advance(GAS_STEP);
          // Counted from the gas's own time: a pause or a restart does not move the samples.
          if (Math.round(g.time / GAS_STEP) % STEPS_PER_SAMPLE === 0) sample();
        }
        if (useGasStore.getState().follow) recordTrail();
        if (now - lastUi > 250) {
          lastUi = now;
          useGasStore.setState((s) => ({ version: s.version + 1 }));
        }
      }
      raf = requestFrame(tick);
    };
    raf = requestFrame(tick);
    return () => {
      cancelFrame(raf);
    };
  }, [st.running]);

  const overlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useCanvas(
    ({ ctx, width, height, css }) => {
      const g = gasRuntime.gas;
      if (!g) return;
      // Below the controls and chips, however many rows they take (12 px offset + 8 px gap).
      const top = Math.max(73, (overlayRef.current?.offsetHeight ?? 0) + 20);
      const size = Math.min(width - 32, height - top - 17);
      const x0 = (width - size) / 2;
      const y0 = Math.max(top, (height - size) / 2 + 28);
      const k = size / g.box;
      ctx.strokeStyle = css('--border-strong');
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, size, size);
      const colors = TYPE_COLOR.map((c) => css(c));
      const fast = css('--chart-1');
      const r = Math.max(1.5, 0.5 * k);
      for (let i = 0; i < g.n; i++) {
        const px = x0 + (g.x[i] ?? 0) * k;
        const py = y0 + size - (g.y[i] ?? 0) * k;
        if (mode === 'maxwell') {
          ctx.globalAlpha = 0.25 + 0.75 * Math.min(1, g.speed(i) / 3);
          ctx.fillStyle = fast;
        } else {
          ctx.globalAlpha = 1;
          ctx.fillStyle = colors[g.type[i] ?? 0] ?? '#888';
        }
        ctx.beginPath();
        ctx.arc(px, py, r, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // "Theo dõi một hạt" (#195): the model's own positions of one particle, newest brightest.
      // Drawn in the text ink: every particle colour is a data colour (speed, or A/B/C/D).
      if (useGasStore.getState().follow && FOLLOWED < g.n) {
        const accent = css('--text');
        const trail = gasRuntime.trail;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let j = 1; j < trail.length; j++) {
          const a = trail[j - 1];
          const b = trail[j];
          if (!a || !b) continue;
          ctx.globalAlpha = 0.15 + (0.75 * j) / trail.length;
          ctx.beginPath();
          ctx.moveTo(x0 + a.x * k, y0 + size - a.y * k);
          ctx.lineTo(x0 + b.x * k, y0 + size - b.y * k);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        const fx = x0 + (g.x[FOLLOWED] ?? 0) * k;
        const fy = y0 + size - (g.y[FOLLOWED] ?? 0) * k;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(fx, fy, r * 1.6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = css('--bg-stage');
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    },
    // Paused, the model does not move: no frame loop (#402: battery).
    st.running,
    // `follow`: a paused or still (reduced motion) picture redraws when it is turned on or off.
    // A canvas that does not animate (paused, or reduced motion) redraws on each UI tick and reset
    // (`version`, ~4×/s while running) instead of freezing on its first picture.
    [mode, st.follow, st.running && !still ? 0 : st.version],
  );

  const g = gasRuntime.gas;
  const f = (v: number, d = 3) => formatNumber(locale, v, { maximumSignificantDigits: d });
  return (
    <div className="chem-view chem-view--flush">
      <canvas ref={canvasRef} className="chem-canvas" aria-label={Lz(card.title)} />
      <div className="chem-overlay" ref={overlayRef}>
        <>
          <IconButton
            icon={st.running ? Pause : Play}
            label={st.running ? Lz(L('Tạm dừng', 'Pause')) : Lz(L('Chạy', 'Run'))}
            variant="solid"
            onClick={() => {
              useGasStore.setState((s) => ({ running: !s.running }));
            }}
          />
          <IconButton
            icon={RotateCcw}
            label={Lz(L('Làm lại từ đầu', 'Restart'))}
            onClick={() => {
              resetGas();
            }}
          />
          <IconButton
            icon={Crosshair}
            label={Lz(L('Theo dõi một hạt', 'Follow one particle'))}
            active={st.follow}
            onClick={() => {
              gasRuntime.trail = [];
              useGasStore.setState((s) => ({ follow: !s.follow }));
            }}
          />
        </>

        {g && (
          <span className="chem-chip">
            {Lz(L('Nhiệt độ động học', 'Kinetic temperature'))}: {f(g.temperature() * st.T, 4)} K ·{' '}
            {Lz(L('thời gian', 'time'))} {f(g.time, 3)} τ
          </span>
        )}
        {mode === 'collision' && g && (
          <span className="chem-chip">
            <span className="rx-swatch" style={{ background: 'var(--chart-1)' }} /> A{' '}
            {g.count(TYPE_A)}
            <span className="rx-swatch" style={{ background: 'var(--chart-4)' }} /> B{' '}
            {g.count(TYPE_B)}
            <span className="rx-swatch" style={{ background: 'var(--chart-3)' }} /> C{' '}
            {g.count(TYPE_C)}
            <span className="rx-swatch" style={{ background: 'var(--chart-2)' }} /> D{' '}
            {g.count(TYPE_D)}
          </span>
        )}
        {st.follow && (
          <span className="chem-chip chem-chip--approx">
            <span className="rx-swatch" style={{ background: 'var(--text)' }} />{' '}
            {Lz(
              L(
                'Một hạt của mô hình và đường nó vừa đi (đơn vị rút gọn, minh họa)',
                'One particle of the model and the path it just took (reduced units, illustration)',
              ),
            )}
          </span>
        )}
        <span className="chem-chip chem-chip--approx">
          {mode === 'maxwell'
            ? Lz(L('Khí 2 chiều — độ đậm màu theo tốc độ', '2D gas — colour intensity shows speed'))
            : Lz(L('Mô hình minh họa, đơn vị rút gọn', 'Illustrative model, reduced units'))}
        </span>
      </div>
    </div>
  );
}
