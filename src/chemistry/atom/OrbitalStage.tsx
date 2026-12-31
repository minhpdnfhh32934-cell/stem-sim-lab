import { lazy, Suspense, useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { effectiveTier, usePerfStore, useTierConfig } from '@/perf/perfStore';
import type { ScienceCardData } from '@/science-card/types';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { CSRC, L, usePublishCard } from '../common';
import { orbitalById, psi, radiusContaining } from './hydrogen';
import { CLOUD_POINTS, inPlane, sampleSlice } from './orbital3d';
import { measured } from './orbitalClock';
import { useOrbitalStore } from './orbitalStore';
import { Equation } from '@/science-card/Equation';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { useShow3d } from '@/biology/view3d/support';
import { gone } from '@/biology/view3d/primitives/story';
import '../chem.css';

const CARD: ScienceCardData = {
  title: L('Orbital của nguyên tử hydrogen', 'Hydrogen atom orbitals'),
  model: L(
    'Nghiệm giải tích của phương trình Schrödinger cho nguyên tử hydrogen: ψ = Rₙₗ(r)·Yₗₘ(θ, φ) (dạng orbital thực). Hình là lát cắt qua hạt nhân.',
    'Analytic solution of the Schrödinger equation for hydrogen: ψ = Rₙₗ(r)·Yₗₘ(θ, φ) (real orbitals). The picture is a slice through the nucleus.',
  ),
  equations: [
    // Split in two (UI-37, #70): written on one line the formula was shrunk to ~7 px to fit.
    { tex: 'R_{nl}(r) = N_{nl}\\, e^{-\\rho/2} \\rho^l L_{n-l-1}^{2l+1}(\\rho)' },
    {
      tex: 'N_{nl} = \\sqrt{\\left(\\tfrac{2}{n a_0}\\right)^3 \\tfrac{(n-l-1)!}{2n (n+l)!}},\\quad \\rho = \\tfrac{2r}{n a_0}',
    },
    { tex: 'P(r) = r^2 R_{nl}(r)^2' },
  ],
  assumptions: [
    L(
      'Chỉ chính xác cho hydrogen (1 electron), bỏ qua hiệu chỉnh tương đối tính và khối lượng hạt nhân hữu hạn trong hình dạng.',
      'Exact only for hydrogen (one electron); relativistic and finite-nuclear-mass corrections are neglected in the shape.',
    ),
    L(
      'Với nguyên tử nhiều electron, hình dạng orbital chỉ mang tính định tính (giống hydrogen), kích thước không đúng.',
      'For many-electron atoms, orbital shapes are only qualitative (hydrogen-like); sizes are not correct.',
    ),
    L(
      'Màu sắc thể hiện dấu (pha) của ψ, không phải điện tích.',
      'Colours show the sign (phase) of ψ, not charge.',
    ),
    L(
      'Khi chạy, mỗi chấm là kết quả của một lần đo vị trí electron, mỗi lần ở một nguyên tử hydrogen khác cùng trạng thái: vị trí được rút ngẫu nhiên theo |ψ|². Thứ tự các chấm không phải đường đi của electron. Ở lát cắt 2D, vị trí được rút ngẫu nhiên theo |ψ|² ngay trong mặt phẳng của nó.',
      'When it runs, each dot is one measurement of the electron’s position, each time in another hydrogen atom in the same state: the position is drawn at random from |ψ|². The order of the dots is not a path of the electron. On the 2D slice the positions are drawn at random from |ψ|² within its own plane.',
    ),
  ],
  confidence: 'exact',
  confidenceNote: L(
    'Kiểm chứng: chuẩn hóa ∫R²r²dr = 1, ⟨r⟩ = (3n² − l(l+1))a₀/2, số nút xuyên tâm n − l − 1, trực chuẩn của Y (test tự động).',
    'Checked: normalisation, ⟨r⟩ = (3n² − l(l+1))a₀/2, n − l − 1 radial nodes, orthonormal Y (automated tests).',
  ),
  userIntervened: false,
  sources: [CSRC.griffiths, CSRC.atkins],
};

const CARD_3D: ScienceCardData = {
  ...CARD,
  model: L(
    'Nghiệm giải tích của phương trình Schrödinger cho nguyên tử hydrogen: ψ = Rₙₗ(r)·Yₗₘ(θ, φ) (dạng orbital thực). Hình là đám mây điểm lấy mẫu theo |ψ|².',
    'Analytic solution of the Schrödinger equation for hydrogen: ψ = Rₙₗ(r)·Yₗₘ(θ, φ) (real orbitals). The picture is a cloud of points sampled from |ψ|².',
  ),
};

/** "250 phép đo": how many of the dots are there; nothing once the picture is whole. */
function MeasuredChip({ total }: { total: number }) {
  const Lz = useLocalized();
  const course = useOrbitalStore((s) => s.course);
  if (course === null) return null;
  const n = measured(course, total);
  return (
    <span className="chem-chip mono">
      {Lz(
        L(
          `${formatNumber('vi', n)} phép đo vị trí electron`,
          `${formatNumber('en', n)} measured positions`,
        ),
      )}
    </span>
  );
}

type RGB = [number, number, number];
function parseColor(c: string): RGB {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex?.[1]) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (m?.[1]) {
    const [r, g, b] = m[1].split(/[ ,]+/).map(Number);
    return [r ?? 0, g ?? 0, b ?? 0];
  }
  return [128, 128, 128];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const Orbital3DView = lazy(() =>
  import('./Orbital3DView').then((m) => ({ default: m.Orbital3DView })),
);

/** Measured positions of the 2D story. */
const SLICE_POINTS = 3000;

/** The orbital as a 3D probability cloud (on request) or the 2D slice. */
export function OrbitalStage() {
  const Lz = useLocalized();
  const { show3d } = useShow3d('orbitals');
  usePublishCard(show3d ? CARD_3D : CARD);
  const { n, orbital: orbitalId } = useOrbitalStore();
  const tier = usePerfStore(effectiveTier);
  if (!show3d) return <OrbitalSlice />;
  return (
    <Suspense fallback={<StageSkeleton />}>
      <Orbital3DView
        top={
          <>
            <span className="chem-chip">
              <Equation
                tex={`\\psi(${String(n)}${orbitalById(orbitalId).label})`}
                display={false}
              />
              {Lz(L(' · đám mây xác suất |ψ|²', ' · probability cloud |ψ|²'))}
            </span>
            <MeasuredChip total={CLOUD_POINTS[tier]} />
          </>
        }
      />
    </Suspense>
  );
}

/** 2D cross-section of a hydrogen orbital: sign of ψ (diverging) or |ψ|² (sequential). */
function OrbitalSlice() {
  const Lz = useLocalized();
  const theme = useResolvedTheme();
  const tier = useTierConfig();
  const { n, orbital: orbitalId, mode, course } = useOrbitalStore();
  const orbital = orbitalById(orbitalId);
  const extent = useMemo(() => radiusContaining(n, orbital.l, 0.99) * 1.05, [n, orbital.l]);

  // Rasterise the slice once per orbital / mode / theme / quality tier.
  const image = useMemo(() => {
    const res = tier.sphereSegments >= 24 ? 320 : tier.sphereSegments >= 16 ? 240 : 170;
    const cs = getComputedStyle(document.documentElement);
    const col = (v: string) => parseColor(cs.getPropertyValue(v));
    const bg = col('--bg-stage');
    const pos = col('--chart-1');
    const neg = col('--chart-4');
    const seq = col('--chart-1');
    const vals = new Float64Array(res * res);
    let vmax = 0;
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const u = ((i + 0.5) / res) * 2 * extent - extent;
        const v = extent - ((j + 0.5) / res) * 2 * extent;
        const p = psi(n, orbital, ...inPlane(orbital, u, v));
        const val = mode === 'density' ? p * p : p;
        vals[j * res + i] = val;
        vmax = Math.max(vmax, Math.abs(val));
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = res;
    canvas.height = res;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(res, res);
    for (let k = 0; k < vals.length; k++) {
      const t = (vals[k] ?? 0) / (vmax || 1);
      // Square-root scaling keeps the outer lobes visible; the legend says so.
      const a = Math.sqrt(Math.abs(t));
      const c = mode === 'density' ? mix(bg, seq, a) : mix(bg, t >= 0 ? pos : neg, a);
      img.data[4 * k] = c[0];
      img.data[4 * k + 1] = c[1];
      img.data[4 * k + 2] = c[2];
      img.data[4 * k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
    // theme is a dependency because the colours come from the theme tokens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, orbital, mode, extent, theme, tier.sphereSegments]);

  // The measurements of the story, sampled only once it is told.
  const told = course !== null;
  const dots = useMemo(
    () => (told ? sampleSlice(n, orbital, SLICE_POINTS, extent) : null),
    [told, n, orbital, extent],
  );
  const shown = measured(course, SLICE_POINTS);
  // Among very many dots the smooth picture comes out: the same |ψ|², computed.
  const smooth = Math.max(0, 2 * gone(course, 1) - 1);

  const axes: [string, string] =
    orbital.plane === 'x=y' ? ['x = y', 'z'] : [orbital.plane.charAt(0), orbital.plane.charAt(1)];
  const plane = orbital.plane === 'x=y' ? 'x = y' : orbital.plane;

  const canvasRef = useCanvas(
    ({ ctx, width, height, css }) => {
      if (!image) return;
      const size = Math.min(width - 40, height - 70);
      const x0 = (width - size) / 2;
      const y0 = (height - size) / 2 + 22;
      const [plus, minus] = [css('--chart-1'), css('--chart-4')];
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = smooth;
      ctx.drawImage(image, x0, y0, size, size);
      ctx.globalAlpha = 1 - 0.7 * smooth;
      for (let k = 0; dots && k < shown; k++) {
        ctx.fillStyle = mode === 'density' || (dots.signs[k] ?? 1) > 0 ? plus : minus;
        const px = x0 + (((dots.u[k] ?? 0) / extent + 1) / 2) * size;
        const py = y0 + ((1 - (dots.v[k] ?? 0) / extent) / 2) * size;
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = css('--border-strong');
      ctx.strokeRect(x0, y0, size, size);
      // Axes through the nucleus
      ctx.strokeStyle = css('--text-faint');
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x0, y0 + size / 2);
      ctx.lineTo(x0 + size, y0 + size / 2);
      ctx.moveTo(x0 + size / 2, y0);
      ctx.lineTo(x0 + size / 2, y0 + size);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = css('--text-muted');
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(axes[0], x0 + size - 5, y0 + size / 2 - 6);
      ctx.textAlign = 'left';
      ctx.fillText(axes[1], x0 + size / 2 + 6, y0 + 14);
      // Scale bar: a round number of a₀
      const perA0 = size / (2 * extent);
      const nice = [1, 2, 5, 10, 20, 50].find((v) => v * perA0 > size / 6) ?? 50;
      const bx = x0 + 10;
      const by = y0 + size - 12;
      ctx.strokeStyle = css('--text');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + nice * perA0, by);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = css('--text');
      ctx.fillText(`${nice} a₀`, bx, by - 6);
    },
    false,
    [image, extent, axes.join(), dots, shown, smooth, mode],
  );

  const nodesRadial = n - orbital.l - 1;
  return (
    <div className="chem-view chem-view--flush">
      <canvas
        ref={canvasRef}
        className="chem-canvas"
        aria-label={Lz(L('Lát cắt orbital', 'Orbital slice'))}
      />
      <div className="chem-overlay">
        <span className="chem-chip">
          {/* ψ(2p_z), not ψ_{2p_z}: a subscript inside a subscript was too small to read (UI-37). */}
          <Equation tex={`\\psi(${n}${orbital.label})`} display={false} />
          {Lz(
            L(
              ` · mặt phẳng ${plane} · ${nodesRadial} nút xuyên tâm, ${orbital.l} mặt nút góc`,
              ` · ${plane} plane · ${nodesRadial} radial, ${orbital.l} angular nodes`,
            ),
          )}
        </span>
        <span className="chem-chip">
          {mode === 'psi'
            ? Lz(
                L(
                  'Xanh: ψ > 0 · Cam: ψ < 0 (thang căn bậc hai)',
                  'Blue: ψ > 0 · Orange: ψ < 0 (square-root scale)',
                ),
              )
            : Lz(L('Đậm: |ψ|² lớn (thang căn bậc hai)', 'Dark: high |ψ|² (square-root scale)'))}
        </span>
        <MeasuredChip total={SLICE_POINTS} />
        <Bio3DToolbar lesson="orbitals" />
      </div>
    </div>
  );
}
