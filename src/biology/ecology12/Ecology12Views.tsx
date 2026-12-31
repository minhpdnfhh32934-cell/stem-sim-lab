import type { CSSProperties } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { LocalizedText } from '@/core/data/dataset';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { cx } from '@/ui/cx';
import { fieldText } from '@/ui/fieldText';
import { LabeledNumber } from '@/ui/ModuleControls';
import { L, usePublishCard } from '../common';
import { gone, shown } from '../view3d/primitives/story';
import { MOTION } from '../view3d/texts';
import { PYRAMID_CARD, PYRAMID_TITLE, TOLERANCE_CARD, TOLERANCE_TITLE } from './card';
import { pyramidClock, toleranceClock } from './clock';
import {
  EFFICIENCY_AVERAGE,
  EFFICIENCY_RANGE,
  PYRAMIDS,
  TOLERANCE,
  efficiencies,
  upright,
  zoneAt,
  type Zone,
} from './model';
import { T_RANGE, restorePyramid, restoreTolerance, usePyramid, useTolerance } from './store';
import '../bio.css';
import '../heredity.css';
import './ecology12.css';

const ZONE_TEXT: Record<Zone, LocalizedText> = {
  below: L(
    'Dưới giới hạn dưới: cây ngừng quang hợp và hô hấp.',
    'Below the lower limit: the plant stops photosynthesising and respiring.',
  ),
  lowStress: L('Khoảng ức chế: quang hợp bị ức chế.', 'Stress range: photosynthesis is inhibited.'),
  optimum: L(
    'Khoảng thuận lợi: cây quang hợp tốt nhất.',
    'Optimum range: the plant photosynthesises best.',
  ),
  highStress: L(
    'Khoảng ức chế: quang hợp bị ức chế.',
    'Stress range: photosynthesis is inhibited.',
  ),
  above: L(
    'Trên giới hạn trên: cây ngừng quang hợp và hô hấp.',
    'Above the upper limit: the plant stops photosynthesising and respiring.',
  ),
};

const useN = () => {
  const locale = useSettingsStore((s) => s.locale);
  return (x: number, d = 1) => formatNumber(locale, x, { maximumFractionDigits: d });
};

/* ───────── Bài 23: the tolerance curve ───────── */

/** The bell of Hình 23.5: 0 at the limits, flat over the optimum. A shape, not data (0…1). */
function photosynthesis(t: number): number {
  const g = TOLERANCE;
  if (t <= g.lower_limit || t >= g.upper_limit) return 0;
  if (t >= g.optimum_from && t <= g.optimum_to) return 1;
  const s =
    t < g.optimum_from
      ? (t - g.lower_limit) / (g.optimum_from - g.lower_limit)
      : (g.upper_limit - t) / (g.upper_limit - g.optimum_to);
  return Math.sin((s * Math.PI) / 2);
}

/** A plant that hangs its leaves as the curve falls (illustration), coloured by the zone. */
function Plant({ t }: { t: number }) {
  const droop = 1 - photosynthesis(t);
  return (
    <svg className={`eco-plant eco-plant--${zoneAt(t)}`} viewBox="-30 -58 60 72" aria-hidden="true">
      <path
        className="eco-plant__stem"
        d={`M0 0C0 -20 ${String(3 * droop)} -30 ${String(8 * droop)} ${String(12 * droop - 50)}`}
      />
      {[-14, -26, -38].map((y, i) => (
        <g key={y} transform={`translate(${String(droop * (1 + i))} ${String(y + droop * i * 2)})`}>
          <path
            className="eco-plant__leaf"
            d="M0 0Q12 -11 24 0Q12 7 0 0"
            transform={`rotate(${String(75 * droop - 20)})`}
          />
          <path
            className="eco-plant__leaf"
            d="M0 0Q-12 -11 -24 0Q-12 7 0 0"
            transform={`rotate(${String(20 - 75 * droop)})`}
          />
        </g>
      ))}
      <path className="eco-plant__pot" d="M-13 0H13L10 13H-10Z" />
    </svg>
  );
}

export function ToleranceStage() {
  const Lz = useLocalized();
  const n = useN();
  const locale = useSettingsStore((s) => s.locale);
  const t = useTolerance((s) => s.t);
  const zone = zoneAt(t);
  usePublishCard(TOLERANCE_CARD);
  const g = TOLERANCE;
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      // A bell shape between the limits, flat on top over the optimum (an illustration of
      // Hình 23.5); the zones and the marker carry the book's numbers.
      const [lo, hi] = T_RANGE;
      const x0 = 40;
      const x1 = width - 20;
      const base = height - 66;
      const top = 44;
      const X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
      const stress = Lz(L('Khoảng ức chế', 'Stress range'));
      const zones: [number, number, string, string][] = [
        [g.lower_limit, g.optimum_from, '--chart-2', stress],
        [g.optimum_from, g.optimum_to, '--chart-1', Lz(L('Khoảng thuận lợi', 'Optimum range'))],
        [g.optimum_to, g.upper_limit, '--chart-2', stress],
      ];
      ctx.globalAlpha = 0.15;
      for (const [a, b, c] of zones) {
        ctx.fillStyle = css(c);
        ctx.fillRect(X(a), top, X(b) - X(a), base - top);
      }
      ctx.globalAlpha = 1;
      const level = (v: number) => base - photosynthesis(v) * (base - top - 10);
      ctx.strokeStyle = css('--chart-4');
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let v = g.lower_limit; v <= g.upper_limit; v += 0.25) {
        if (v === g.lower_limit) ctx.moveTo(X(v), level(v));
        else ctx.lineTo(X(v), level(v));
      }
      ctx.stroke();
      ctx.strokeStyle = css('--text-muted');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, top);
      ctx.lineTo(x0, base);
      ctx.lineTo(x1, base);
      ctx.stroke();
      ctx.fillStyle = css('--text-muted');
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const v of [g.lower_limit, g.optimum_from, g.optimum_to, g.upper_limit]) {
        ctx.fillText(`${n(v)} °C`, X(v), base + 18);
      }
      // The vertical axis has a name but no numbers: the book gives none.
      ctx.save();
      ctx.translate(x0 - 12, (top + base) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(Lz(L('Mức quang hợp', 'Photosynthesis')), 0, 0);
      ctx.restore();
      ctx.fillStyle = css('--text');
      ctx.fillText(Lz(L('Giới hạn dưới', 'Lower limit')), X(g.lower_limit), base + 34);
      ctx.fillText(Lz(L('Giới hạn trên', 'Upper limit')), X(g.upper_limit), base + 34);
      for (const [a, b, , name] of zones) {
        // On a narrow stage "Khoảng" stands above the rest of the name.
        const cut = name.indexOf(' ');
        const lines =
          ctx.measureText(name).width > X(b) - X(a) - 4
            ? [name.slice(0, cut), name.slice(cut + 1)]
            : [name];
        lines.forEach((line, i) => {
          ctx.fillText(line, (X(a) + X(b)) / 2, top - 8 - 15 * (lines.length - 1 - i));
        });
      }
      // The learner's temperature.
      const at = X(t);
      ctx.strokeStyle = css('--accent');
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(at, top);
      ctx.lineTo(at, base);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = css('--accent');
      ctx.beginPath();
      ctx.arc(at, level(t), 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`${fieldText(locale, t, zoneAt)} °C`, at, base + 54);
    },
    false,
    [t, locale],
  );
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        <span className="chem-chip">
          <strong className="stage__hud-title">{Lz(TOLERANCE_TITLE)}</strong>
        </span>
      </div>
      <div className="bio-scroll heredity">
        <p className="heredity__cross">
          {Lz(
            L(
              'Giới hạn sinh thái về nhiệt độ đối với quang hợp của thực vật',
              'Tolerance range of temperature for plant photosynthesis',
            ),
          )}
        </p>
        <canvas
          ref={ref}
          className="eco-curve"
          role="img"
          aria-label={Lz(
            L(
              `${fieldText('vi', t, zoneAt)} °C: ${ZONE_TEXT[zone].vi}`,
              `${fieldText('en', t, zoneAt)} °C: ${ZONE_TEXT[zone].en}`,
            ),
          )}
        />
        <div className="eco-state">
          <Plant t={t} />
          <p className="heredity__verdict eco-zone">{Lz(ZONE_TEXT[zone])}</p>
        </div>
        <p className="heredity__note">
          {Lz(
            L(
              `Ví dụ của sách (tr. 125): thực vật quang hợp tốt ở ${n(g.optimum_from)} – ${n(g.optimum_to)} °C; cây ngừng quang hợp và hô hấp ở nhiệt độ thấp hơn ${n(g.lower_limit)} °C hoặc cao hơn ${n(g.upper_limit)} °C. Đường cong chỉ minh họa hình dạng của Hình 23.5; hình cái cây cũng là minh họa.`,
              `The book’s example (p. 125): plants photosynthesise best at ${n(g.optimum_from)} – ${n(g.optimum_to)} °C and stop photosynthesising and respiring below ${n(g.lower_limit)} °C or above ${n(g.upper_limit)} °C. The curve only shows the shape of Figure 23.5; the plant is an illustration too.`,
            ),
          )}
        </p>
      </div>
    </div>
  );
}

export function TolerancePanel() {
  const Lz = useLocalized();
  const t = useTolerance((s) => s.t);
  return (
    <div className="chem-form">
      <LabeledNumber
        label={Lz(L('Nhiệt độ môi trường (°C)', 'Temperature (°C)'))}
        value={t}
        step={1}
        min={T_RANGE[0]}
        max={T_RANGE[1]}
        says={zoneAt}
        onChange={(v) => {
          toleranceClock.rest();
          restoreTolerance({ t: v });
        }}
      />
      <p className="small">
        {Lz(
          L(
            'Các quy luật sinh thái (tr. 125–126): quy luật giới hạn sinh thái, quy luật tác động tổng hợp và quy luật tác động không đồng đều của các nhân tố sinh thái.',
            'The ecological laws (pp. 125–126): the law of tolerance, the law of combined action and the law of uneven action of ecological factors.',
          ),
        )}
      </p>
    </div>
  );
}

/* ───────── Bài 29: ecological pyramids ───────── */

const KIND_NAME: Record<string, LocalizedText> = {
  number: L('Tháp số lượng', 'Pyramid of numbers'),
  biomass: L('Tháp sinh khối', 'Pyramid of biomass'),
  energy: L('Tháp năng lượng', 'Pyramid of energy'),
};
/** Units with Vietnamese words in the data. */
const UNIT_NAME: Record<string, LocalizedText> = {
  'kcal/m²/năm': L('kcal/m²/năm', 'kcal/m²/year'),
  'cá thể/0,1 ha': L('cá thể/0,1 ha', 'individuals/0.1 ha'),
};
const LEVEL_TOKEN = ['--chart-3', '--chart-6', '--chart-2', '--chart-4'];

export function PyramidStage() {
  const Lz = useLocalized();
  const n = useN();
  const { pyramid: id, course } = usePyramid();
  const p = PYRAMIDS.find((x) => x.id === id);
  usePublishCard(PYRAMID_CARD);
  if (!p) return null;
  const max = Math.max(...p.levels.map((l) => l.value));
  const eff = p.kind === 'energy' ? efficiencies(p) : [];
  const pct = (x: number) => `${n(100 * x)} %`;
  /** How far the energy of level k + 1 has come up from the level below (other pyramids: there). */
  const up = (k: number) => (p.kind === 'energy' ? gone(course, k) : 1);
  const width = (value: number) => `max(6px, ${String((100 * value) / max)}%)`;
  const unit = Lz(UNIT_NAME[p.unit] ?? L(p.unit, p.unit));
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        <span className="chem-chip">
          <strong className="stage__hud-title">{Lz(PYRAMID_TITLE)}</strong>
        </span>
        <span className="chem-chip">{Lz(KIND_NAME[p.kind] ?? L(p.kind, p.kind))}</span>
      </div>
      <div className="bio-scroll heredity">
        <p className="heredity__cross">{`${Lz(p.place)} (${unit})`}</p>
        <ol className="eco-pyramid" aria-label={Lz(KIND_NAME[p.kind] ?? L(p.kind, p.kind))}>
          {[...p.levels].reverse().map((l) => {
            const left = l.level < p.levels.length ? up(l.level) : 1;
            // The bar has come up before its label is written where it passed.
            const risen = up(l.level - 1);
            const above = p.levels.find((x) => x.level === l.level + 1)?.value ?? 0;
            return (
              <li
                key={l.level}
                className="eco-pyramid__row"
                style={
                  {
                    '--level': `var(${LEVEL_TOKEN[l.level - 1] ?? '--chart-1'})`,
                    '--bar': width(l.value),
                    '--up': Math.min(1, risen / 0.7),
                    // What the level above does not get leaves while the rest goes up.
                    '--left': left,
                  } as CSSProperties
                }
              >
                {left > 0 && left < 1 && (
                  <span className="eco-pyramid__lost" style={{ width: width(l.value - above) }} />
                )}
                <span
                  className={cx('eco-pyramid__bar', l.level > 1 && 'eco-pyramid__bar--rising')}
                />
                <span
                  className="eco-pyramid__label"
                  style={shown((risen - 0.7) / 0.3)}
                >{`${Lz(l.name)}: ${n(l.value, 0)}`}</span>
              </li>
            );
          })}
        </ol>
        <p className="heredity__verdict eco-shape" style={shown(up(p.levels.length - 1))}>
          {Lz(
            upright(p)
              ? L(
                  'Tháp có dạng điển hình (đáy rộng, đỉnh hẹp).',
                  'An upright pyramid (wide base, narrow top).',
                )
              : L(
                  'Tháp có dạng ngược (ở ít nhất một bậc).',
                  'An inverted pyramid (at one level or more).',
                ),
          )}
        </p>
        {eff.length > 0 && (
          <ul className="heredity__result eco-efficiency">
            {eff.map((e, i) => (
              <li key={i} style={shown(up(i + 1))}>
                {`${Lz(L('Bậc', 'Level'))} ${i + 1} → ${i + 2}: H = ${n(p.levels[i + 1]?.value ?? 0, 0)} / ${n(p.levels[i]?.value ?? 0, 0)} ≈ ${pct(e)}; ${Lz(L('không lên bậc trên', 'not passed on'))}: ${n((p.levels[i]?.value ?? 0) - (p.levels[i + 1]?.value ?? 0), 0)} ${unit}`}
              </li>
            ))}
          </ul>
        )}
        <p className="heredity__note">
          {Lz(
            L(
              `Hiệu suất sinh thái trung bình khoảng ${pct(EFFICIENCY_AVERAGE)}, thực tế dao động khoảng ${pct(EFFICIENCY_RANGE[0])} – ${pct(EFFICIENCY_RANGE[1])} (tr. 158–159).`,
              `Ecological efficiency averages about ${pct(EFFICIENCY_AVERAGE)}, in practice ${pct(EFFICIENCY_RANGE[0])} – ${pct(EFFICIENCY_RANGE[1])} (pp. 158–159).`,
            ),
          )}
          {p.kind === 'energy' && ` ${Lz(MOTION)}`}
        </p>
      </div>
    </div>
  );
}

export function PyramidPanel() {
  const Lz = useLocalized();
  const id = usePyramid((s) => s.pyramid);
  return (
    <div className="chem-form">
      <label>
        <span>{Lz(L('Tháp sinh thái (Hình 29.6)', 'Ecological pyramid (Figure 29.6)'))}</span>
        <select
          value={id}
          onChange={(e) => {
            restorePyramid({ pyramid: e.target.value });
            pyramidClock.open();
          }}
        >
          {PYRAMIDS.map((p) => (
            <option key={p.id} value={p.id}>
              {`${Lz(KIND_NAME[p.kind] ?? L(p.kind, p.kind))}: ${Lz(p.place)}`}
            </option>
          ))}
        </select>
      </label>
      <p className="small">
        {Lz(
          L(
            'Bậc dinh dưỡng cấp 1 là sinh vật sản xuất (đáy tháp), cấp 2 là sinh vật tiêu thụ bậc 1, … Chỉ tháp năng lượng mới tính được hiệu suất sinh thái.',
            'Level 1 is the producers (the base), level 2 the primary consumers, … Only an energy pyramid gives the ecological efficiency.',
          ),
        )}
      </p>
    </div>
  );
}
