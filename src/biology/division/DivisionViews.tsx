import { Shuffle } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { useCanvas, type DrawContext } from '@/ui/canvas/useCanvas';
import { cx } from '@/ui/cx';
import { L, usePublishCard } from '../common';
import { rng } from '../genetics/stats';
import {
  PAIR_CHOICES,
  STAGE_NAME_2D,
  STAGE_NOTE,
  cardFor,
  useDivisionStore,
  useStages,
} from './state';
import { setDivisionState } from './stageIndex';
import { DivisionControls } from './controls';
import { useDivisionPlay } from './useDivisionPlay';
import {
  STAGES,
  countsOf,
  type Chromatid,
  type Chromosome,
  type Division,
  type StageState,
} from './division';
import { looseThreads, scatterLayout } from './layout2d';
import '../bio.css';
import { No3dNotice } from '../view3d/No3dNotice';

const CHROMO_LEN = [0.36, 0.28, 0.22, 0.18];

function drawChromatid(
  d: DrawContext,
  c: Chromatid,
  x: number,
  y: number,
  len: number,
  w: number,
  colors: Record<string, string>,
) {
  const { ctx } = d;
  for (const s of c) {
    ctx.fillStyle = colors[s.origin] ?? '#888';
    const y0 = y - len / 2 + s.from * len;
    const h = (s.to - s.from) * len;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y0, w, h, w / 2);
    ctx.fill();
  }
}

/** Draws one chromosome (single or double) centred at (x, y). */
function drawChromosome(
  d: DrawContext,
  c: Chromosome,
  x: number,
  y: number,
  scale: number,
  colors: Record<string, string>,
  spread = 1,
) {
  const len = (CHROMO_LEN[c.pair % CHROMO_LEN.length] ?? 0.2) * scale;
  const w = Math.max(4, scale * 0.045);
  if (c.chromatids.length === 2) {
    drawChromatid(d, c.chromatids[0] ?? [], x - w * 0.55 * spread, y, len, w, colors);
    drawChromatid(d, c.chromatids[1] ?? [], x + w * 0.55 * spread, y, len, w, colors);
    d.ctx.fillStyle = colors.centromere ?? '#333';
    d.ctx.beginPath();
    d.ctx.arc(x, y, w * 0.45, 0, 2 * Math.PI);
    d.ctx.fill();
  } else {
    drawChromatid(d, c.chromatids[0] ?? [], x, y, len, w, colors);
  }
}

function drawStage(d: DrawContext, s: StageState) {
  const { ctx, width, height, css } = d;
  const colors = { M: css('--chart-4'), P: css('--chart-1'), centromere: css('--text') };
  const nCells = s.cells.length;
  const cols = nCells;
  const cw = (width - 40) / cols;
  const ch = height - 110;
  const scale = Math.min(cw, ch) * 0.9;
  const condensed = s.stage !== 'g1' && s.stage !== 'g2';
  s.cells.forEach((cell, k) => {
    const cx = 20 + cw * (k + 0.5);
    const cy = 70 + ch / 2;
    const rx = Math.min(cw * 0.46, ch * 0.62);
    const ry = Math.min(ch * 0.46, rx * 0.8);
    ctx.strokeStyle = css('--border-strong');
    ctx.fillStyle = css('--bg-panel-2');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    const poles = s.poles?.[k];
    const isMeta = s.stage.startsWith('metaphase');
    if (isMeta || poles) {
      // Spindle
      ctx.strokeStyle = css('--text-faint');
      ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - rx * 0.92, cy);
        ctx.quadraticCurveTo(cx, cy + i * ry * 0.22, cx + rx * 0.92, cy);
        ctx.stroke();
      }
    }
    if (!condensed) {
      // Interphase: the nucleus with its envelope, the chromosomes loose in it (illustrative).
      const nx = rx * 0.66;
      const ny = ry * 0.72;
      ctx.fillStyle = css('--bg-panel');
      ctx.strokeStyle = css('--text-muted');
      ctx.beginPath();
      ctx.ellipse(cx, cy, nx, ny, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      const longest = CHROMO_LEN[0] ?? 1;
      const threads = looseThreads(
        cell.chromosomes.map((c) => (CHROMO_LEN[c.pair % CHROMO_LEN.length] ?? 0.2) / longest),
        rng(7 + k),
      );
      threads.forEach((points, i) => {
        const c = cell.chromosomes[i];
        if (!c) return;
        // After S phase: two sister threads side by side, held at the centromere.
        c.chromatids.forEach((_, t) => {
          const at = points.map((p, j) => {
            const apart =
              c.chromatids.length === 2 ? (t - 0.5) * Math.min(7, 3 * Math.abs(j - 6)) : 0;
            return { x: cx + p.x * nx + apart, y: cy + p.y * ny + apart };
          });
          ctx.strokeStyle = colors[c.origin];
          ctx.beginPath();
          at.forEach((p, j) => {
            const next = at[j + 1];
            if (j === 0) ctx.moveTo(p.x, p.y);
            else if (next) ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
        });
        const middle = points[6];
        if (c.chromatids.length === 2 && middle) {
          ctx.fillStyle = colors.centromere;
          ctx.beginPath();
          ctx.arc(cx + middle.x * nx, cy + middle.y * ny, 3.5, 0, 2 * Math.PI);
          ctx.fill();
        }
      });
      ctx.lineCap = 'butt';
      return;
    }
    if (poles) {
      const [a, b] = poles;
      const place = (list: Chromosome[], side: -1 | 1) => {
        list.forEach((c, i) => {
          const y = cy + ((i - (list.length - 1) / 2) * (ry * 1.5)) / Math.max(1, list.length);
          drawChromosome(d, c, cx + side * rx * 0.5, y, scale * 0.8, colors, 1);
        });
      };
      place(a, -1);
      place(b, 1);
      return;
    }
    if (s.stage === 'metaphase1' || s.stage === 'prophase1') {
      // Homologous pairs side by side (tetrads); on the equator in metaphase I.
      const pairs = [...new Set(cell.chromosomes.map((c) => c.pair))];
      pairs.forEach((p, i) => {
        const m = cell.chromosomes.find((c) => c.pair === p && c.origin === 'M');
        const pa = cell.chromosomes.find((c) => c.pair === p && c.origin === 'P');
        const y =
          s.stage === 'metaphase1'
            ? cy + ((i - (pairs.length - 1) / 2) * (ry * 1.5)) / Math.max(1, pairs.length)
            : cy + ((i - (pairs.length - 1) / 2) * (ry * 1.3)) / Math.max(1, pairs.length);
        const x = s.stage === 'metaphase1' ? cx : cx + ((i % 2) - 0.5) * rx * 0.5;
        const gap = scale * 0.07;
        // Orientation is random in metaphase I: the first-pole homologue is drawn on the left.
        const leftFirst = s.stage === 'metaphase1' ? (s.orientation?.[p] ?? true) : true;
        if (m) drawChromosome(d, m, x + (leftFirst ? -gap : gap), y, scale * 0.8, colors);
        if (pa) drawChromosome(d, pa, x + (leftFirst ? gap : -gap), y, scale * 0.8, colors);
      });
      return;
    }
    const n = cell.chromosomes.length;
    if (s.stage === 'metaphase' || s.stage === 'metaphase2') {
      cell.chromosomes.forEach((c, i) => {
        const y = cy + ((i - (n - 1) / 2) * (ry * 1.5)) / Math.max(1, n);
        drawChromosome(d, c, cx, y, scale * 0.7, colors);
      });
      return;
    }
    // Prophase, telophase: one slot each inside the cell, so no two chromosomes overlap.
    const sc = scale * 0.8;
    const itemH = Math.max(
      ...cell.chromosomes.map((c) => (CHROMO_LEN[c.pair % CHROMO_LEN.length] ?? 0.2) * sc),
    );
    const width = Math.max(4, sc * 0.045);
    const double = cell.chromosomes.some((c) => c.chromatids.length === 2);
    // A double chromosome is two chromatids side by side (drawChromosome), plus a gap.
    const itemW = (double ? 2.1 : 1) * width * 1.6;
    const lay = scatterLayout(
      n,
      cx,
      cy,
      rx * 0.62,
      ry * 0.62,
      itemW,
      itemH * 1.1,
      rng(31 + k * 17),
    );
    cell.chromosomes.forEach((c, i) => {
      const p = lay.slots[i];
      if (p) drawChromosome(d, c, p.x, p.y, sc * lay.fit, colors);
    });
  });
}

export function DivisionStage({
  kind,
  toolbar,
  notice,
}: {
  kind: Division;
  /** Extra controls at the end of the toolbar (the mitosis 3D / 2D switch). */
  toolbar?: ReactNode;
  /** Why this 2D picture is shown instead of the 3D one, when it is not the learner's choice. */
  notice?: string | undefined;
}) {
  const Lz = useLocalized();
  const card = useMemo(() => cardFor(kind), [kind]);
  usePublishCard(card);
  const stages = useStages(kind);
  const index = useDivisionStore((st) => st.index);
  useDivisionPlay(kind, stages.length);
  const i = Math.min(index, stages.length - 1);
  const s = stages[i];

  const canvasRef = useCanvas(
    (d) => {
      if (s) drawStage(d, s);
    },
    false,
    [s, kind],
  );
  if (!s) return null;
  return (
    <div className="bio-view">
      <canvas ref={canvasRef} className="chem-canvas" aria-label={Lz(STAGE_NAME_2D[s.stage])} />
      <div className="chem-overlay">
        <DivisionControls kind={kind} stages={stages} index={i} />
        {toolbar}
        {notice && <No3dNotice text={notice} />}
      </div>
      <p className="bio-caption">{Lz(STAGE_NOTE[s.stage])}</p>
    </div>
  );
}

export function DivisionPanel({ kind }: { kind: Division }) {
  const Lz = useLocalized();
  const { pairs, crossover } = useDivisionStore();
  return (
    <div className="chem-form">
      <label>
        <span>{Lz(L('Bộ NST lưỡng bội 2n', 'Diploid number 2n'))}</span>
        <select
          className="chem-form__fit"
          value={pairs}
          onChange={(e) => {
            setDivisionState(kind, { pairs: Number(e.target.value), index: 0 });
          }}
        >
          {PAIR_CHOICES.map((n) => (
            <option key={n} value={n}>
              2n = {2 * n}
            </option>
          ))}
        </select>
      </label>
      {kind === 'meiosis' && (
        <>
          <label>
            <input
              type="checkbox"
              checked={crossover}
              onChange={(e) => {
                useDivisionStore.setState({ crossover: e.target.checked });
              }}
            />
            <span>{Lz(L('Có trao đổi chéo (cặp số 1)', 'Crossing over (pair 1)'))}</span>
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => {
              useDivisionStore.setState((s) => ({ seed: s.seed + 1 }));
            }}
          >
            <Shuffle size={14} aria-hidden="true" />{' '}
            {Lz(L('Sắp xếp ngẫu nhiên lại ở kì giữa I', 'Re-randomise metaphase I'))}
          </button>
          <p className="small muted">
            {Lz(
              L(
                `Với n = ${pairs} cặp và không trao đổi chéo, có 2ⁿ = ${2 ** pairs} loại giao tử.`,
                `With n = ${pairs} pairs and no crossing over there are 2ⁿ = ${2 ** pairs} gamete types.`,
              ),
            )}
          </p>
        </>
      )}
      <p className="small muted">
        {Lz(
          L(
            'Bảng dưới liệt kê số lượng ở mọi kì — dùng để kiểm tra bài tập (với 2n bất kì, thay n tương ứng).',
            'The table below lists the counts at every stage — use it to check exercises.',
          ),
        )}
      </p>
    </div>
  );
}

export function DivisionBottom({ kind }: { kind: Division }) {
  const Lz = useLocalized();
  const stages = useStages(kind);
  const { index } = useDivisionStore();
  return (
    <div className="chem-block">
      <table className="chem-table">
        <thead>
          <tr>
            <th scope="col">{Lz(L('Kì', 'Stage'))}</th>
            <th scope="col" className="num">
              {Lz(L('Số tế bào', 'Cells'))}
            </th>
            <th scope="col" className="num">
              {Lz(L('Số NST / tế bào', 'Chromosomes / cell'))}
            </th>
            <th scope="col">{Lz(L('Trạng thái', 'State'))}</th>
            <th scope="col" className="num">
              {Lz(L('Chromatid', 'Chromatids'))}
            </th>
            <th scope="col" className="num">
              {Lz(L('Tâm động', 'Centromeres'))}
            </th>
            <th scope="col" className="num">
              {Lz(L('Phân tử DNA', 'DNA molecules'))}
            </th>
          </tr>
        </thead>
        <tbody>
          {stages.map((s, k) => {
            const c = countsOf(s);
            return (
              <tr
                key={s.stage}
                className={cx(k === index && 'is-active')}
                onClick={() => {
                  setDivisionState(kind, { index: k, playing: false });
                }}
              >
                <th scope="row">
                  {/* Keyboard access to the row: its click bubbles up to the row's handler. */}
                  <button
                    type="button"
                    className="bio-row-btn"
                    aria-current={k === index ? 'step' : undefined}
                  >
                    {Lz(STAGE_NAME_2D[s.stage])}
                  </button>
                </th>
                <td className="num">{c.cells}</td>
                <td className="num">{c.chromosomes}</td>
                <td>{Lz(c.state === 'double' ? L('kép', 'double') : L('đơn', 'single'))}</td>
                <td className="num">{c.chromatids}</td>
                <td className="num">{c.centromeres}</td>
                <td className="num">{c.dnaMolecules}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small muted">
        {STAGES[kind].length} {Lz(L('giai đoạn', 'stages'))}
      </p>
    </div>
  );
}
