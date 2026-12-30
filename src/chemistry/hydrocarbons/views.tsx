import { lazy, Suspense, useMemo } from 'react';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { useShow3d } from '@/biology/view3d/support';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { usePublishCard } from '@/modules/usePublishCard';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { SliderField } from '@/ui/SliderField';
import { haloText, L } from '../common';
import { formatFormula } from '../formula';
import { drawTemperature, STATE_NAME, stateAt, temperatureText } from '../temperature';
import { hcCard, TITLE } from './card';
import { hydrocarbonsClock } from './clock';
import {
  CLASSES,
  HC_REACTIONS,
  MEMBERS,
  SHAPES,
  classOf,
  combustion,
  formulaOf,
  hydrogens,
  molarMass,
  type ClassId,
  type HcReaction,
} from './model';
import { N_MAX, seriesOf, setHc, useHcStore } from './store';
import './hydrocarbons.css';

const Hc3DView = lazy(() => import('./Hc3DView').then((m) => ({ default: m.Hc3DView })));

const side = (terms: HcReaction['reactants']) =>
  terms.map((t) => `${t.coef > 1 ? String(t.coef) : ''}${formatFormula(t.formula)}`).join(' + ');

/** The chosen n on the curves: its straight-chain member, else the first one of the table. */
const chosenOf = (cls: ClassId, n: number) => {
  const rows = seriesOf(cls).filter((r) => r.carbons === n);
  return rows.find((r) => r.straight) ?? rows[0];
};

/**
 * Boiling and melting points of the class's members against their carbon count (the book's table),
 * with the line at t° and the state of each straight-chain member there.
 */
function TableChart() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { cls, n, temperatureC: t } = useHcStore();
  const rows = seriesOf(cls);
  const chosen = chosenOf(cls, n);
  const bpText = chosen ? `${formatNumber(locale, chosen.bp_C)} °C` : '';
  const mpText = chosen ? `${formatNumber(locale, chosen.mp_C)} °C` : '';
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const pad = { l: 56, r: 24, t: 72, b: 48 };
      const w = width - pad.l - pad.r;
      const h = height - pad.t - pad.b;
      const ns = rows.map((r) => r.carbons);
      const nLo = Math.min(...ns) - 0.5;
      const nHi = Math.max(...ns) + 0.5;
      const ts = rows.flatMap((r) => [r.mp_C, r.bp_C]);
      const tLo = Math.floor(Math.min(...ts) / 50) * 50;
      const tHi = Math.ceil(Math.max(...ts) / 50) * 50;
      const X = (n: number) => pad.l + ((n - nLo) / (nHi - nLo)) * w;
      const Y = (t: number) => pad.t + h - ((t - tLo) / (tHi - tLo)) * h;
      ctx.font = '12px system-ui, sans-serif';
      ctx.strokeStyle = css('--border');
      ctx.fillStyle = css('--text-muted');
      ctx.textAlign = 'right';
      for (let t = tLo; t <= tHi; t += 50) {
        ctx.beginPath();
        ctx.moveTo(pad.l, Y(t));
        ctx.lineTo(pad.l + w, Y(t));
        ctx.stroke();
        ctx.fillText(formatNumber(locale, t), pad.l - 6, Y(t) + 4);
      }
      ctx.textAlign = 'center';
      for (let k = Math.ceil(nLo); k <= nHi; k++) ctx.fillText(String(k), X(k), pad.t + h + 16);
      ctx.fillText(Lz(L('Số nguyên tử C', 'Number of C atoms')), pad.l + w / 2, pad.t + h + 34);
      ctx.save();
      ctx.translate(14, pad.t + h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('t (°C)', 0, 0);
      ctx.restore();
      const series = [
        { key: 'bp_C' as const, colour: css('--chart-4') },
        { key: 'mp_C' as const, colour: css('--chart-1') },
      ];
      for (const s of series) {
        const pts = rows.filter((r) => r.straight).map((r) => [X(r.carbons), Y(r[s.key])] as const);
        ctx.strokeStyle = s.colour;
        ctx.lineWidth = 2;
        ctx.beginPath();
        pts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = s.colour;
        for (const r of rows) {
          ctx.beginPath();
          // Straight-chain members are filled; branched or isomers are hollow.
          ctx.arc(X(r.carbons), Y(r[s.key]), 4, 0, 2 * Math.PI);
          if (r.straight) ctx.fill();
          else {
            ctx.strokeStyle = s.colour;
            ctx.stroke();
          }
        }
      }
      if (chosen) {
        ctx.strokeStyle = css('--text');
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(X(n), pad.t);
        ctx.lineTo(X(n), pad.t + h);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        for (const s of series) {
          ctx.beginPath();
          ctx.arc(X(n), Y(chosen[s.key]), 8, 0, 2 * Math.PI);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
      drawTemperature(ctx, css, temperatureText(locale, t), [pad.l, Y(t)], [pad.l + w, Y(t)]);
      ctx.fillStyle = css('--text');
      ctx.textAlign = 'center';
      for (const r of rows.filter((m) => m.straight)) {
        const word = Lz(STATE_NAME[stateAt(t, r)]);
        haloText(ctx, css('--bg-stage'), word, X(r.carbons), Y(t) + (Y(t) - pad.t < 20 ? 16 : -7));
      }
      // The legend carries the chosen member's name and values.
      ctx.textAlign = 'left';
      let lx = pad.l + 8;
      for (const [name, colour] of [
        [chosen?.name ?? '', css('--text')],
        [`${Lz(L('— nhiệt độ sôi', '— boiling point'))} ${bpText}`, css('--chart-4')],
        [`${Lz(L('— nhiệt độ nóng chảy', '— melting point'))} ${mpText}`, css('--chart-1')],
      ] as const) {
        if (!name) continue;
        ctx.fillStyle = colour;
        ctx.fillText(name, lx, pad.t - 8);
        lx += ctx.measureText(name).width + 20;
      }
      if (rows.some((r) => !r.straight)) {
        ctx.fillStyle = css('--text-muted');
        ctx.textAlign = 'right';
        ctx.fillText(Lz(L('○ đồng phân khác', '○ other isomer')), pad.l + w, pad.t + h + 34);
      }
    },
    false,
    [cls, n, t, locale],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(
        L(
          `Nhiệt độ sôi và nóng chảy theo số nguyên tử C: ${Lz(classOf(cls).name)}${chosen ? `; ${chosen.name}: sôi ${bpText}, nóng chảy ${mpText}` : ''}`,
          `Boiling and melting points against the number of C atoms: ${Lz(classOf(cls).name)}${chosen ? `; ${chosen.name}: boils at ${bpText}, melts at ${mpText}` : ''}`,
        ),
      )}
    />
  );
}

export function HcStage() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { cls, n, temperatureC: t } = useHcStore();
  const chosen = chosenOf(cls, n);
  const card = useMemo(() => hcCard(), []);
  usePublishCard(card);
  const c = classOf(cls);
  const { show3d } = useShow3d('hydrocarbons');
  const chips = (
    <>
      <span className="chem-chip">
        <strong className="stage__hud-title">{Lz(TITLE)}</strong>
      </span>
      <span className="chem-chip">
        {/* One child: the chip is a flex row, whose gap would part the formula. */}
        <span>
          {Lz(c.name)}: C<sub>n</sub>H
          <sub>{`2n${c.b > 0 ? `+${String(c.b)}` : c.b < 0 ? `−${String(-c.b)}` : ''}`}</sub> (n ≥{' '}
          {c.n_min})
        </span>
      </span>
      {chosen && (
        <span className="chem-chip">
          {`${chosen.name}, ${temperatureText(locale, t)}: ${Lz(STATE_NAME[stateAt(t, chosen)])}`}
        </span>
      )}
      <Bio3DToolbar lesson="hydrocarbons" />
    </>
  );
  if (show3d)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Hc3DView top={chips} />
      </Suspense>
    );
  return (
    <div className="chem-view hydrocarbons">
      <TableChart />
      {/* After the chart: the canvas would otherwise take the clicks meant for the switch. */}
      <div className="chem-overlay">{chips}</div>
    </div>
  );
}

export function HcPanel() {
  const Lz = useLocalized();
  const { cls, n } = useHcStore();
  const c = classOf(cls);
  const burn = combustion(c, n);
  const shape = SHAPES.find((s) => s.class === cls);
  return (
    <div className="chem-form hc-panel">
      <div className="segmented" role="radiogroup" aria-label={Lz(L('Dãy đồng đẳng', 'Series'))}>
        {CLASSES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={cls === x.id}
            className="segmented__item"
            onClick={() => {
              setHc({ cls: x.id });
              hydrocarbonsClock.open();
            }}
          >
            {Lz(x.name)}
          </button>
        ))}
      </div>
      <SliderField
        label={Lz(L('Số nguyên tử carbon n', 'Number of carbon atoms n'))}
        min={c.n_min}
        max={N_MAX}
        step={1}
        value={n}
        onChange={(v) => {
          setHc({ n: v });
        }}
      />
      <dl className="hc-panel__facts">
        <dt>{Lz(L('Công thức phân tử', 'Molecular formula'))}</dt>
        <dd className="mono">{formatFormula(formulaOf(c, n))}</dd>
        <dt>{Lz(L('Phân tử khối', 'Molar mass'))}</dt>
        <dd className="mono">{molarMass(c, n)}</dd>
        <dt>{Lz(L('Số nguyên tử H', 'H atoms'))}</dt>
        <dd className="mono">{hydrogens(c, n)}</dd>
        <dt>{Lz(L('Đốt cháy hoàn toàn', 'Complete combustion'))}</dt>
        <dd className="mono hc-panel__eq">
          {burn.fuel > 1 ? burn.fuel : ''}
          {formatFormula(burn.formula)} + {burn.o2}O₂ → {burn.co2}CO₂ + {burn.h2o}H₂O
        </dd>
      </dl>
      {shape && (
        <p className="small">
          {/* No line break inside a bond name such as C–C. */}
          {Lz(shape.text).replace(/C–(?=C)/g, 'C–\u2060')}{' '}
          <span className="muted">(tr. {shape.page})</span>
        </p>
      )}
    </div>
  );
}

export function HcBottom() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const cls = useHcStore((s) => s.cls);
  const n = (v: number | null) => (v === null ? '—' : formatNumber(locale, v));
  return (
    <div className="hc-tables">
      <table className="hc-table">
        <caption>
          {Lz(L('Tính chất vật lí theo SGK', 'Physical properties from the textbook'))}
        </caption>
        <thead>
          <tr>
            <th scope="col">{Lz(L('Chất', 'Compound'))}</th>
            <th scope="col">{Lz(L('Công thức', 'Formula'))}</th>
            <th scope="col">{Lz(L('Nóng chảy (°C)', 'Melting point (°C)'))}</th>
            <th scope="col">{Lz(L('Sôi (°C)', 'Boiling point (°C)'))}</th>
            <th scope="col">D (g/cm³)</th>
          </tr>
        </thead>
        <tbody>
          {MEMBERS.filter((m) => m.class === cls).map((m) => (
            <tr key={m.name}>
              <th scope="row">
                {m.name}
                {!m.in_series && (
                  <span className="muted small">
                    {' '}
                    ({Lz(L('không thuộc dãy', 'not in the series'))})
                  </span>
                )}
              </th>
              <td className="mono">{formatFormula(m.formula)}</td>
              <td className="mono">{n(m.mp_C)}</td>
              <td className="mono">{n(m.bp_C)}</td>
              <td className="mono">{n(m.density)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="hc-table">
        <caption>{Lz(L('Phản ứng trong SGK', 'Reactions in the textbook'))}</caption>
        <tbody>
          {HC_REACTIONS.filter((r) => r.class === cls).map((r) => (
            <tr key={`${r.page}-${side(r.reactants)}`}>
              <th scope="row">{Lz(r.kind)}</th>
              <td className="mono">
                {side(r.reactants)} → {side(r.products)}
              </td>
              <td>{Lz(r.conditions)}</td>
              <td className="mono">{r.dH_kJ === null ? '' : `ΔᵣH° = ${n(r.dH_kJ)} kJ`}</td>
              <td className="muted small">tr. {r.page}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
