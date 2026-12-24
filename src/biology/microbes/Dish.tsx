import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { L } from '../common';
import { formatCells } from './format';
import { dishAt } from './growth';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The colony at the moment shown: how many figures is the formula's number, where they lie is not. */
export function Dish({ n0, g, t, now }: { n0: number; g: number; t: number; now: number }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { drawn, each, most } = dishAt(n0, g, t, now);
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const R = Math.min(width, height) / 2 - 3;
      const cx = width / 2;
      const cy = height / 2;
      ctx.strokeStyle = css('--border-strong');
      ctx.fillStyle = css('--bg-panel');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Room for the last picture's figures, so the colony grows and nothing changes its size.
      const cell = (R * 0.92) / Math.sqrt(most);
      ctx.strokeStyle = css('--chart-1');
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.min(9, cell * 0.8);
      const half = Math.min(8, cell * 0.45);
      ctx.beginPath();
      for (let i = 0; i < drawn; i++) {
        const r = cell * Math.sqrt(i + 0.5);
        const x = cx + r * Math.cos(i * GOLDEN);
        const y = cy + r * Math.sin(i * GOLDEN);
        const a = i * 2.1;
        ctx.moveTo(x - half * Math.cos(a), y - half * Math.sin(a));
        ctx.lineTo(x + half * Math.cos(a), y + half * Math.sin(a));
      }
      ctx.stroke();
    },
    false,
    [drawn, most],
  );
  return (
    <figure className="mg-dish">
      <canvas
        ref={ref}
        role="img"
        aria-label={Lz(
          L(
            `Quần thể vi khuẩn: ${formatNumber(locale, drawn)} hình, mỗi hình là ${formatCells(locale, each)} tế bào`,
            `The bacterial population: ${formatNumber(locale, drawn)} figures of ${formatCells(locale, each)} cells each`,
          ),
        )}
      />
      <figcaption>
        {Lz(
          L(
            `1 hình = ${formatCells(locale, each)} tế bào (vị trí minh họa)${drawn ? '' : '. Lúc này quần thể chưa đủ 1 hình.'}`,
            `1 figure = ${formatCells(locale, each)} cells (places are an illustration)${drawn ? '' : '. The population is still smaller than 1 figure.'}`,
          ),
        )}
      </figcaption>
    </figure>
  );
}
