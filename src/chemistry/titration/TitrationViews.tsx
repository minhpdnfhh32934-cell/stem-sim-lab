import { Minus, Plus } from 'lucide-react';
import { useMemo, useSyncExternalStore } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { LocalizedText } from '@/core/data/dataset';
import { XYChart } from '@/ui/charts/XYChart';
import { NumberField } from '@/ui/NumberField';
import { PHENOLPHTHALEIN } from '../aqueous/model';
import { L, usePublishCard } from '../common';
import { titrationCard } from './card';
import { titrationClock } from './clock';
import {
  LIMITS,
  VOLUME_STEPS,
  addedVolume,
  maxVolume,
  setTitration,
  useTitrationStore,
  volumeDecimals,
} from './store';
import {
  INDICATORS,
  curve,
  equivalenceVolume,
  indicatorAt,
  indicatorOf,
  pH,
  type Indicator,
} from './titration';
import '../chem.css';

const DEFAULT_INDICATOR = 'phenolphthalein';

type Colour = Indicator['colours'][number];
const colourAt = (ind: Indicator, i: number) => ind.colours[i] as Colour;
const rangeAt = (ind: Indicator, i: number) => ind.ranges[i] as [number, number];

/** Screen colour of the solution: two of the indicator's named colours blended by `mix`. */
function solutionColour(ind: Indicator, value: number): string {
  const { from, to, mix } = indicatorAt(ind, value);
  const pct = String(Math.round(mix * 100));
  return `color-mix(in oklab, ${colourAt(ind, to).css} ${pct}%, ${colourAt(ind, from).css})`;
}

function useFormat() {
  const locale = useSettingsStore((s) => s.locale);
  return {
    locale,
    // 'negative': a pH of −4·10⁻¹⁵ (1 mol/L HCl) prints "0,00", not "-0,00".
    fixed: (v: number, d = 2) =>
      formatNumber(locale, v, {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
        signDisplay: 'negative',
      }),
    sig: (v: number) => formatNumber(locale, v, { maximumSignificantDigits: 4 }),
  };
}

function phaseText(ind: Indicator, value: number, one: (v: number) => string): LocalizedText {
  const { from, to } = indicatorAt(ind, value);
  if (from !== to) {
    const [lo, hi] = rangeAt(ind, from);
    const a = colourAt(ind, from).name;
    const b = colourAt(ind, to).name;
    return L(
      `đang chuyển từ ${a.vi} sang ${b.vi} (pH ${one(lo)}–${one(hi)})`,
      `changing from ${a.en} to ${b.en} (pH ${one(lo)}–${one(hi)})`,
    );
  }
  const n = ind.ranges.length;
  const span =
    from === 0
      ? `pH < ${one(rangeAt(ind, 0)[0])}`
      : from === n
        ? `pH > ${one(rangeAt(ind, n - 1)[1])}`
        : `pH ${one(rangeAt(ind, from - 1)[1])}–${one(rangeAt(ind, from)[0])}`;
  const c = colourAt(ind, from).name;
  return L(`${c.vi} (${span})`, `${c.en} (${span})`);
}

/** Drops drawn over a whole run of the burette (an illustration). */
const DROPS = 48;

/** `level`: the share of the burette's volume that is in the beaker. */
function Flask({ colour, level, running }: { colour: string; level: number; running: boolean }) {
  const Lz = useLocalized();
  // Beaker liquid from y = 248 up; burette liquid from y = 20 down to its level.
  const liquidTop = 248 - 18 - 22 * level;
  const burette = 1 - level;
  return (
    <svg
      className="tit-figure"
      viewBox="0 0 200 270"
      role="img"
      aria-label={Lz(L('Buret và cốc dung dịch (minh họa)', 'Burette and beaker (illustration)'))}
    >
      <rect className="tit-glass" x="92" y="10" width="16" height="150" rx="3" />
      <rect
        className="tit-burette-liquid"
        x="94"
        y={20 + 138 * (1 - burette)}
        width="12"
        height={138 * burette}
      />
      <rect className="tit-stopcock" x="84" y="160" width="32" height="7" rx="2" />
      <path className="tit-glass" d="M96 167 L104 167 L101 182 L99 182 Z" />
      {running && (
        <circle
          className="tit-burette-liquid"
          cx="100"
          cy={182 + (liquidTop - 182) * ((level * DROPS) % 1)}
          r="3"
        />
      )}
      <text className="tit-label" x="114" y="30">
        NaOH
      </text>
      <rect className="tit-water" x="52" y={liquidTop} width="96" height={248 - liquidTop} />
      <rect
        className="tit-solution"
        x="52"
        y={liquidTop}
        width="96"
        height={248 - liquidTop}
        style={{ fill: colour }}
      />
      <path
        className="tit-glass tit-beaker"
        d="M46 190 L50 190 L52 248 Q52 252 56 252 L144 252 Q148 252 148 248 L150 190 L154 190"
      />
      <text className="tit-label" x="100" y="266" textAnchor="middle">
        HCl
      </text>
    </svg>
  );
}

export function TitrationStage() {
  const Lz = useLocalized();
  const { locale, fixed, sig } = useFormat();
  usePublishCard(useMemo(() => titrationCard(locale), [locale]));
  const st = useTitrationStore();
  const ind = indicatorOf(st.indicator);
  const veq = equivalenceVolume(st);
  const vMax = maxVolume(st);
  const vb = addedVolume(st);
  const value = pH(st, vb);
  const nudge = vMax / 200;
  const atEquivalence = Math.abs(vb - veq) <= 1e-9 * veq;
  // As many decimals as tell the two volumes apart, unless they are the same.
  let decimals = volumeDecimals(vMax);
  while (!atEquivalence && decimals < 15 && fixed(vb, decimals) === fixed(veq, decimals))
    decimals++;
  const vol = (v: number) => fixed(v, decimals);
  // Nor may the pH be written on the other side of a limit of the indicator's colour.
  const phase = (v: number) => {
    const { from, to } = indicatorAt(ind, v);
    return `${String(from)} ${String(to)}`;
  };
  let places = 2;
  while (places < 15 && phase(Number(value.toFixed(places))) !== phase(value)) places++;
  const running = useSyncExternalStore(
    titrationClock.subscribe,
    () => titrationClock.get()?.playing ?? false,
  );
  // Equivalence from the chemistry (floating-point tolerance only): V_eq is always on the grid.
  const where = atEquivalence
    ? L(
        'Tại điểm tương đương: acid và base vừa đủ phản ứng.',
        'At the equivalence point: acid and base have just reacted completely.',
      )
    : vb < veq
      ? L('Trước điểm tương đương: HCl còn dư.', 'Before the equivalence point: HCl is in excess.')
      : L('Sau điểm tương đương: NaOH dư.', 'After the equivalence point: NaOH is in excess.');

  return (
    <div className="chem-view">
      <div className="chem-toolbar">
        <span className="chem-chip">
          HCl {sig(st.ca)} M · {sig(st.va)} mL · NaOH {sig(st.cb)} M
        </span>
        <span className="chem-chip">
          {/* One text run: as separate flex items the subscript floated up, gaps around it. */}
          <span>
            V<sub>{Lz(L('tđ', 'eq'))}</sub> = {vol(veq)} mL
          </span>
        </span>
        <span className="chem-chip chem-chip--qual">
          {Lz(
            L(
              'Hình và màu minh họa, không theo tỉ lệ',
              'Illustration, not to scale; colours illustrative',
            ),
          )}
        </span>
      </div>
      <div className="tit-stage">
        <Flask colour={solutionColour(ind, value)} level={vb / vMax} running={running} />
        <div className="tit-readout">
          <p className="tit-ph" aria-live={running ? 'off' : 'polite'}>
            pH = <strong className="mono">{fixed(value, places)}</strong>
          </p>
          <p>
            <strong>{Lz(ind.name)}</strong>: {Lz(phaseText(ind, value, (v) => fixed(v, 1)))}
          </p>
          {ind.id === DEFAULT_INDICATOR && (
            // The lesson before this one uses the book's rounded limit.
            <p className="small muted">
              {Lz(
                L(
                  `SGK Hóa học 11 (Bảng 2.1) làm tròn mốc đổi màu: pH ${sig(PHENOLPHTHALEIN.colourless_below)}.`,
                  `The textbook (Hóa học 11, Table 2.1) rounds the turning point to pH ${sig(PHENOLPHTHALEIN.colourless_below)}.`,
                ),
              )}
            </p>
          )}
          <p className="small muted">{Lz(where)}</p>

          <>
            <label className="tit-volume">
              <span>
                {Lz(L('Thể tích NaOH đã thêm', 'NaOH added'))} V<sub>b</sub>:{' '}
                <strong className="mono">{vol(vb)} mL</strong>
              </span>
              <input
                type="range"
                min={0}
                max={vMax}
                step={vMax / VOLUME_STEPS}
                value={vb}
                onChange={(e) => {
                  setTitration({ vb: Number(e.target.value) });
                }}
              />
            </label>
            <div className="tit-nudge">
              <button
                type="button"
                className="btn"
                disabled={vb <= 0}
                aria-label={Lz(L(`Bớt ${sig(nudge)} mL NaOH`, `Remove ${sig(nudge)} mL of NaOH`))}
                onClick={() => {
                  setTitration({ vb: vb - nudge });
                }}
              >
                <Minus size={14} aria-hidden="true" /> {sig(nudge)} mL
              </button>
              <button
                type="button"
                className="btn"
                disabled={vb >= vMax}
                aria-label={Lz(L(`Thêm ${sig(nudge)} mL NaOH`, `Add ${sig(nudge)} mL of NaOH`))}
                onClick={() => {
                  setTitration({ vb: vb + nudge });
                }}
              >
                <Plus size={14} aria-hidden="true" /> {sig(nudge)} mL
              </button>
            </div>
          </>
        </div>
      </div>
    </div>
  );
}

export function TitrationPanel() {
  const Lz = useLocalized();
  const st = useTitrationStore();
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  const field = (label: LocalizedText, unit: string, value: number, key: 'ca' | 'va' | 'cb') => {
    const lim = key === 'va' ? LIMITS.va : LIMITS.c;
    const text = `${Lz(label)} (${unit})`;
    return (
      <label>
        <span>{text}</span>
        <NumberField
          label={text}
          value={value}
          min={lim.min}
          max={lim.max}
          step={key === 'va' ? 1 : 0.01}
          onChange={(v) => {
            // An opening run ends first: its volume belongs to the old burette.
            titrationClock.rest();
            setTitration({ [key]: v });
          }}
        />
      </label>
    );
  };
  return (
    <div className="chem-form tit-form">
      {field(L('Nồng độ HCl', 'HCl concentration'), 'mol/L', st.ca, 'ca')}
      {field(L('Thể tích HCl', 'HCl volume'), 'mL', st.va, 'va')}
      {field(L('Nồng độ NaOH', 'NaOH concentration'), 'mol/L', st.cb, 'cb')}
      {/* Basic mode shows only concentrations and volumes (plan #54 item 4); a changed choice stays visible. */}
      {(advanced || st.indicator !== DEFAULT_INDICATOR) && (
        <label>
          <span>{Lz(L('Chất chỉ thị', 'Indicator'))}</span>
          <select
            value={st.indicator}
            onChange={(e) => {
              setTitration({ indicator: e.target.value });
            }}
          >
            {INDICATORS.map((i) => (
              <option key={i.id} value={i.id}>
                {Lz(i.name)}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="small muted">
        {Lz(
          L(
            'Nồng độ từ 0,001 đến 1 mol/L, thể tích HCl từ 1 đến 100 mL. Buret chạy tới hai lần thể tích tương đương.',
            'Concentrations from 0.001 to 1 mol/L, HCl volume from 1 to 100 mL. The burette runs to twice the equivalence volume.',
          ),
        )}
      </p>
    </div>
  );
}

export function TitrationBottom() {
  const Lz = useLocalized();
  const st = useTitrationStore();
  const { ca, va, cb, indicator } = st;
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  const data = useMemo(() => {
    const t = { ca, va, cb };
    const ind = indicatorOf(indicator);
    const veq = equivalenceVolume(t);
    const c = curve(t, maxVolume(t));
    // Each range is [start, end] of one colour change: its two lines name the colour it leads to
    // (phenolphthalein has two changes); the indicator itself is named on the stage.
    const bands = (range: readonly number[], k: number) => {
      const to = Lz(ind.colours[k + 1]?.name ?? L('', ''));
      return range.map((v, end) => ({
        label: Lz(
          end
            ? L(`Đổi hẳn sang ${to}`, `Fully ${to}`)
            : L(`Bắt đầu đổi sang ${to}`, `Starts turning ${to}`),
        ),
        y: c.v.map(() => v),
        dash: true,
      }));
    };
    return {
      x: c.v,
      series: [
        { label: 'pH', y: c.pH, at: (v: number) => pH(t, v) },
        {
          label: Lz(L('Điểm tương đương', 'Equivalence point')),
          y: c.v.map((v, i) => (v === veq ? (c.pH[i] ?? null) : null)),
          points: true,
        },
        // Basic: the first colour change only (phenolphthalein 8,3–10); its second one, in strong
        // base, lies on the curve's upper plateau.
        ...(advanced ? ind.ranges : ind.ranges.slice(0, 1)).flatMap(bands),
      ],
    };
  }, [ca, va, cb, indicator, advanced, Lz]);
  return (
    <div className="gas-bottom gas-bottom--single tit-chart">
      <XYChart
        x={data.x}
        series={data.series}
        xLabel={Lz(L('Thể tích NaOH đã thêm (mL)', 'NaOH added (mL)'))}
        yLabel="pH"
        yMin={0}
        yMax={14}
        marker={addedVolume(st)}
        csvName={Lz(L('chuan-do', 'titration'))}
      />
    </div>
  );
}
