import { useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { NumberField } from '@/ui/NumberField';
import { L, usePublishCard } from '../common';
import { elementByZ, formatAtomicWeight, superscript, type ElementData } from '../data/elements';
import { ISOTOPE_ELEMENTS, isotopesOf, type Isotope } from '../data/isotopes';
import { abundanceGap, averageMass, twoIsotopeAbundances } from './average';
import { ISOTOPE_CARD } from './cards';
import { isotopeClock } from './clock';
import { DRAWN, drawnAt, sampleOf, tally } from './sample';
import { selectIsotopeElement, useIsotopeStore } from './store';
import '../chem.css';
import './nuclide.css';

const isotopeName = (e: ElementData, i: Isotope) => `${superscript(i.a)}${e.symbol}`;

function useSelected(): { element: ElementData; isotopes: Isotope[] } | null {
  const z = useIsotopeStore((s) => s.z);
  return useMemo(() => {
    const element = elementByZ(z);
    const isotopes = isotopesOf(z)?.isotopes;
    return element && isotopes ? { element, isotopes } : null;
  }, [z]);
}

function useNumbers() {
  const locale = useSettingsStore((s) => s.locale);
  return {
    locale,
    /** Abundances and masses as the table gives them (no rounding beyond 6 decimals). */
    raw: (v: number) => formatNumber(locale, v, { maximumFractionDigits: 6 }),
    mean: (v: number) =>
      formatNumber(locale, v, { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    avg: (v: number) => formatNumber(locale, v, { maximumSignificantDigits: 7 }),
    /** Two decimals; four beside a trace isotope (He: 99,9999 %, not "100 %"). */
    pct: (v: number) => formatNumber(locale, v, { maximumFractionDigits: v > 1 && v < 99 ? 2 : 4 }),
  };
}

const COLOURS = [1, 2, 3, 4, 5, 6, 7].map((n) => `--chart-${n}`);
const colourOf = (k: number) => COLOURS[k % COLOURS.length] ?? '--chart-1';
const COLUMNS = 20;

/** The first atoms of the sample, each with its mass number. */
function SamplePicture({
  isotopes,
  sample,
  n,
}: {
  isotopes: readonly Isotope[];
  sample: Uint8Array;
  n: number;
}) {
  const shown = Math.min(DRAWN, n);
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      const cell = Math.min(width / COLUMNS, height / (DRAWN / COLUMNS));
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2;
      for (let i = 0; i < DRAWN; i++) {
        const x = ((i % COLUMNS) + 0.5) * cell;
        const y = (Math.floor(i / COLUMNS) + 0.5) * cell;
        const k = sample[i] ?? 0;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, cell / 2 - 1.5), 0, 2 * Math.PI);
        ctx.strokeStyle = css(i < shown ? colourOf(k) : '--border');
        ctx.stroke();
        if (i >= shown) continue;
        ctx.fillStyle = css('--text');
        ctx.fillText(String(isotopes[k]?.a ?? ''), x, y + 1);
      }
    },
    false,
    [isotopes, sample, shown],
  );
  return <canvas ref={ref} className="iso-sample__atoms" aria-hidden="true" />;
}

/** The element's natural isotopes as bars, and its average atomic mass computed two ways. */
export function IsotopeStage() {
  usePublishCard(ISOTOPE_CARD);
  const Lz = useLocalized();
  const f = useNumbers();
  const sel = useSelected();
  const course = useIsotopeStore((s) => s.course);
  const sample = useMemo(
    () => (sel && sel.isotopes.length > 1 ? sampleOf(sel.isotopes, sel.element.z) : null),
    [sel],
  );
  if (!sel) return null;
  const { element: e, isotopes } = sel;
  const n = drawnAt(course);
  const drawn = sample && tally(isotopes, sample, n);
  const byA = averageMass(isotopes, 'massNumber');
  const byMass = averageMass(isotopes, 'mass');
  const alias = f.locale === 'vi' ? e.aliases_vi[0] : undefined;
  const terms = isotopes.map((i) => `${i.a} × ${f.raw(i.abundance_pct)}`).join(' + ');
  const divisor = abundanceGap(byA.abundanceSum) ? f.raw(byA.abundanceSum) : '100';
  return (
    <div className="chem-view iso-view">
      <h3 className="iso-view__title">
        {e.symbol} — {e.name}
        {alias ? ` (${alias})` : ''} · Z = {e.z}
      </h3>
      <p className="small muted">
        {Lz(
          L(
            `Các đồng vị tự nhiên: cùng ${e.z} proton, khác số neutron.`,
            `Natural isotopes: the same ${e.z} protons, different neutron numbers.`,
          ),
        )}
      </p>
      <div className="iso-row">
        <ul className="iso-bars" aria-label={Lz(L('Phần trăm số nguyên tử', 'Atom percentages'))}>
          {isotopes.map((i, k) => (
            <li key={i.a}>
              <span className="iso-bars__name">{isotopeName(e, i)}</span>
              <span className="iso-bars__track" aria-hidden="true">
                <span
                  className="iso-bars__fill"
                  style={{ width: `${i.abundance_pct}%`, background: `var(${colourOf(k)})` }}
                />
                {drawn && n > 0 && (
                  <span
                    className="iso-bars__sample"
                    style={{ left: `${(100 * (drawn.counts[k] ?? 0)) / n}%` }}
                  />
                )}
              </span>
              <span className="iso-bars__value mono">{f.raw(i.abundance_pct)} %</span>
            </li>
          ))}
        </ul>
        {sample && drawn && (
          <figure className="iso-sample">
            <SamplePicture isotopes={isotopes} sample={sample} n={n} />
            <figcaption>
              {Lz(
                L(
                  `Máy rút ngẫu nhiên ${f.raw(n)} nguyên tử theo phần trăm trong bảng: số khối trung bình `,
                  `${f.raw(n)} atoms drawn at random by the computer from the table’s percentages: mean mass number `,
                ),
              )}
              <strong className="mono">{drawn.mean === null ? '—' : f.mean(drawn.mean)}</strong>.{' '}
              {Lz(
                L(
                  `Hình vẽ ${DRAWN} nguyên tử đầu; vạch trên mỗi thanh là phần trăm trong mẫu.`,
                  `The picture shows the first ${DRAWN}; the mark on each bar is the sample’s percentage.`,
                ),
              )}
            </figcaption>
          </figure>
        )}
      </div>
      <dl className="iso-avg">
        <dt>
          {Lz(L('Ā theo số khối (như sách giáo khoa)', 'Ā from mass numbers (as the textbook)'))}
        </dt>
        <dd className="mono">
          ({terms}) / {divisor} = <strong>{f.avg(byA.value)}</strong>
        </dd>
        <dt>{Lz(L('Ā theo khối lượng thực của đồng vị', 'Ā from the real isotope masses'))}</dt>
        <dd className="mono">
          <strong>{f.avg(byMass.value)}</strong>
        </dd>
        <dt>
          {Lz(
            L(
              'Nguyên tử khối chuẩn IUPAC (để so sánh)',
              'IUPAC standard atomic weight (to compare)',
            ),
          )}
        </dt>
        <dd className="mono">{formatAtomicWeight(e, f.locale)}</dd>
      </dl>
      {abundanceGap(byA.abundanceSum) && (
        <p className="chem-note chem-note--warn" role="note">
          {Lz(
            L(
              `Các phần trăm trong bảng cộng lại được ${f.raw(byA.abundanceSum)} %, không đúng 100 % (số đã làm tròn, hoặc có đồng vị không nằm trong bảng): Ā chia cho tổng này.`,
              `The table’s percentages add up to ${f.raw(byA.abundanceSum)} %, not exactly 100 % (rounded values, or an isotope missing from the table): Ā is divided by this sum.`,
            ),
          )}
        </p>
      )}
    </div>
  );
}

/** Element choice and the textbook's reverse problem (two isotopes: Ā → percentages). */
export function IsotopePanel() {
  const Lz = useLocalized();
  const f = useNumbers();
  const z = useIsotopeStore((s) => s.z);
  const average = useIsotopeStore((s) => s.average);
  const sel = useSelected();
  if (!sel) return null;
  const { element: e, isotopes } = sel;
  const [i1, i2] = isotopes;
  const two = isotopes.length === 2 && i1 && i2 ? ([i1, i2] as const) : null;
  // The textbook solves with mass numbers; the real masses give the table's own percentages
  // (La-138: 9,45 % with mass numbers, 0,089 % with masses), so both are shown.
  const answer = two ? twoIsotopeAbundances(two[0].a, two[1].a, average) : null;
  const real = two ? twoIsotopeAbundances(two[0].mass_u, two[1].mass_u, average) : null;
  const label = Lz(L('Nguyên tử khối trung bình Ā', 'Average atomic mass Ā'));
  return (
    <div className="chem-form iso-panel">
      <label>
        <span>{Lz(L('Nguyên tố', 'Element'))}</span>
        <select
          value={z}
          onChange={(ev) => {
            selectIsotopeElement(Number(ev.target.value));
            isotopeClock.open();
          }}
        >
          {ISOTOPE_ELEMENTS.map((x) => {
            const el = elementByZ(x.z);
            const alias = f.locale === 'vi' ? el?.aliases_vi[0] : undefined;
            return (
              <option key={x.z} value={x.z}>
                {x.z} · {x.symbol} — {el?.name}
                {alias ? ` (${alias})` : ''}
              </option>
            );
          })}
        </select>
      </label>
      <h4 className="iso-panel__head">
        {Lz(L('Bài toán ngược: biết Ā, tìm phần trăm', 'Reverse problem: from Ā to percentages'))}
      </h4>
      {!two ? (
        <p className="small muted">
          {Lz(
            L(
              `Bài toán ngược cần nguyên tố có đúng hai đồng vị tự nhiên; ${e.symbol} có ${isotopes.length}. Thử Cl, Cu, Br hoặc B.`,
              `The reverse problem needs an element with exactly two natural isotopes; ${e.symbol} has ${isotopes.length}. Try Cl, Cu, Br or B.`,
            ),
          )}
        </p>
      ) : (
        <>
          <label>
            <span>{label}</span>
            <NumberField
              label={label}
              value={average}
              step={0.01}
              onChange={(v) => {
                useIsotopeStore.setState({ average: v, course: null });
              }}
            />
          </label>
          <table className="chem-table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col" className="num">
                  {Lz(L('Theo số khối (như SGK)', 'With mass numbers (textbook)'))}
                </th>
                <th scope="col" className="num">
                  {Lz(L('Theo khối lượng thực', 'With real masses'))}
                </th>
              </tr>
            </thead>
            <tbody>
              {([0, 1] as const).map((i) => (
                <tr key={i}>
                  <th scope="row">{isotopeName(e, two[i])}</th>
                  <td className="num">
                    {answer?.ok ? `${f.pct(i === 0 ? answer.x1 : answer.x2)} %` : '—'}
                  </td>
                  <td className="num">
                    {real?.ok ? `${f.pct(i === 0 ? real.x1 : real.x2)} %` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!answer?.ok && (
            <p className="chem-note chem-note--warn" role="note">
              {Lz(
                L(
                  `Theo số khối thì không giải được: Ā phải nằm giữa ${two[0].a} và ${two[1].a} (số khối của hai đồng vị).`,
                  `No answer with mass numbers: Ā must lie between ${two[0].a} and ${two[1].a} (the two mass numbers).`,
                ),
              )}
            </p>
          )}
          {!real?.ok && (
            <p className="chem-note chem-note--warn" role="note">
              {Lz(
                L(
                  'Theo khối lượng thực thì không giải được: Ā phải nằm giữa khối lượng của hai đồng vị.',
                  'No answer with real masses: Ā must lie between the two isotope masses.',
                ),
              )}
            </p>
          )}
          <p className="small muted">
            {Lz(
              L(
                'Hai cột khác nhau vì sách giáo khoa dùng số khối thay cho khối lượng thực của đồng vị; cột "khối lượng thực" khớp bảng đồng vị bên dưới khi Ā là nguyên tử khối chuẩn.',
                'The two columns differ because the textbook uses mass numbers instead of the isotopes’ real masses; the "real masses" column matches the isotope table below when Ā is the standard atomic weight.',
              ),
            )}
          </p>
          <p className="small muted">
            {Lz(
              L(
                `x(${isotopeName(e, two[0])}) = 100 · (${two[1].a} − Ā) / (${two[1].a} − ${two[0].a}); dùng số khối như sách giáo khoa.`,
                `x(${isotopeName(e, two[0])}) = 100 · (${two[1].a} − Ā) / (${two[1].a} − ${two[0].a}); mass numbers, as in the textbook.`,
              ),
            )}
          </p>
        </>
      )}
    </div>
  );
}

/** The data table: mass number, neutrons, isotope mass, natural abundance. */
export function IsotopeBottom() {
  const Lz = useLocalized();
  const f = useNumbers();
  const sel = useSelected();
  if (!sel) return null;
  const { element: e, isotopes } = sel;
  return (
    <table className="chem-table iso-table">
      <thead>
        <tr>
          <th scope="col">{Lz(L('Đồng vị', 'Isotope'))}</th>
          {[
            L('Số khối A', 'Mass number A'),
            L('Số neutron N = A − Z', 'Neutrons N = A − Z'),
            L('Khối lượng đồng vị (u)', 'Isotope mass (u)'),
            L('Phần trăm số nguyên tử', 'Atom percentage'),
          ].map((h) => (
            <th key={h.en} scope="col" className="num">
              {Lz(h)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {isotopes.map((i) => (
          <tr key={i.a}>
            <th scope="row">{isotopeName(e, i)}</th>
            <td className="num">{i.a}</td>
            <td className="num">{i.a - e.z}</td>
            <td className="num">
              {formatNumber(f.locale, i.mass_u, { maximumFractionDigits: 12 })}
            </td>
            <td className="num">{f.raw(i.abundance_pct)} %</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
