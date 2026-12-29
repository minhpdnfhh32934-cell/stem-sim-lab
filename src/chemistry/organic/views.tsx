import { useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { LocalizedText } from '@/core/data/dataset';
import { usePublishCard } from '@/modules/usePublishCard';
import { useCanvas } from '@/ui/canvas/useCanvas';
import { NumberField } from '@/ui/NumberField';
import { L } from '../common';
import { formatFormula } from '../formula';
import { SmilesPicture } from '../molecule/SmilesPicture';
import { organicCard, TITLE } from './card';
import {
  BOILING,
  ELEMENTS,
  GROUPS,
  ISOMERS,
  PROBLEMS,
  formulaText,
  molecularFormula,
  type El,
  type FormulaResult,
} from './model';
import { TABS, setOrganic, useOrganicStore, type Tab } from './store';
import './organic.css';

const TAB_NAME: Record<Tab, LocalizedText> = {
  groups: L('Nhóm chức (Bài 10)', 'Functional groups (lesson 10)'),
  formula: L('Lập công thức (Bài 12)', 'Molecular formula (lesson 12)'),
  isomers: L('Đồng phân (Bài 13)', 'Isomers (lesson 13)'),
};

const REFUSAL: Record<Exclude<FormulaResult, { ok: true }>['reason'], LocalizedText> = {
  sum: L(
    'Tổng phần trăm khối lượng phải bằng 100 %.',
    'The mass percentages must add up to 100 %.',
  ),
  empty: L(
    'Chỉ được để trống một nguyên tố ("còn lại").',
    'Only one element may be left as "the rest".',
  ),
  noWhole: L(
    'Không tìm được tỉ lệ số nguyên tối giản: hãy kiểm tra lại phần trăm khối lượng.',
    'No simple whole-number ratio fits: check the mass percentages.',
  ),
  notMultiple: L(
    'Phân tử khối không phải là bội của khối lượng công thức đơn giản nhất: hãy kiểm tra lại M.',
    'The molar mass is not a multiple of the simplest formula’s mass: check M.',
  ),
  mismatch: L(
    'Công thức tính được không cho lại các phần trăm đã nhập: hãy kiểm tra lại phần trăm khối lượng và M.',
    'The formula worked out does not give the percentages entered: check them and M.',
  ),
};

const NO_BAND = L('Bảng 10.2 không ghi', 'Not in Table 10.2');

/** The page in the book of "tr. 73, câu hỏi 3" (its Vietnamese words are for the Vietnamese page). */
const pageOf = (book: string) => /tr\. (\d+)/.exec(book)?.[1] ?? book;

/** IR wavenumbers drawn from 4000 down to 500 cm⁻¹, as spectra are printed (Hình 10.2). */
function IrBands({ groupId }: { groupId: string }) {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const ref = useCanvas(
    ({ ctx, width, height, css }) => {
      // Below the overlay chips; the rows share the height that is left.
      const pad = { l: 40, r: 24, t: 72, b: 56 };
      const w = width - pad.l - pad.r;
      const X = (nu: number) => pad.l + ((4000 - nu) / 3500) * w;
      const rows = GROUPS;
      const rowH = Math.min(56, Math.max(24, (height - pad.t - pad.b) / rows.length));
      ctx.font = '12px system-ui, sans-serif';
      ctx.strokeStyle = css('--border');
      ctx.fillStyle = css('--text-muted');
      ctx.textAlign = 'center';
      for (let nu = 4000; nu >= 500; nu -= 500) {
        ctx.beginPath();
        ctx.moveTo(X(nu), pad.t - 6);
        ctx.lineTo(X(nu), pad.t + rows.length * rowH);
        ctx.stroke();
        ctx.fillText(formatNumber(locale, nu), X(nu), pad.t + rows.length * rowH + 16);
      }
      ctx.fillText(
        Lz(L('Số sóng (cm⁻¹)', 'Wavenumber (cm⁻¹)')),
        pad.l + w / 2,
        pad.t + rows.length * rowH + 34,
      );
      rows.forEach((g, i) => {
        const y = pad.t + i * rowH;
        const on = g.id === groupId;
        ctx.textAlign = 'left';
        ctx.fillStyle = on ? css('--text') : css('--text-muted');
        ctx.fillText(Lz(g.name), X(4000) + 4, y + rowH * 0.62);
        if (g.ir.length === 0) {
          ctx.textAlign = 'center';
          ctx.fillText(Lz(NO_BAND), pad.l + w / 2, y + rowH * 0.62);
        }
        for (const b of g.ir) {
          ctx.globalAlpha = on ? 1 : 0.35;
          ctx.fillStyle = on ? css('--chart-1') : css('--text-muted');
          ctx.fillRect(X(b.high), y + 4, X(b.low) - X(b.high), rowH - 8);
          ctx.globalAlpha = 1;
          // In the band when it is wide enough, else beside it.
          const inside = X(b.low) - X(b.high) > 34;
          ctx.fillStyle = on && inside ? css('--text-on-data') : css('--text');
          ctx.textAlign = inside ? 'center' : 'left';
          ctx.fillText(b.bond, inside ? (X(b.low) + X(b.high)) / 2 : X(b.low) + 4, y + rowH * 0.62);
        }
      });
    },
    false,
    [groupId, locale],
  );
  return (
    <canvas
      ref={ref}
      className="chem-canvas"
      role="img"
      aria-label={Lz(
        L(
          'Vùng số sóng hấp thụ đặc trưng của các nhóm chức (Bảng 10.2)',
          'Characteristic absorption bands of functional groups (Table 10.2)',
        ),
      )}
    />
  );
}

function FormulaSteps() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { C, H, O, M } = useOrganicStore();
  const r = molecularFormula({ percent: { C, H, O }, M });
  const n = (v: number, d = 4) => formatNumber(locale, Number(v.toPrecision(d)));
  if (!r.ok) return <p className="organic-steps__error">{Lz(REFUSAL[r.reason])}</p>;
  const present = ELEMENTS.filter((e) => r.percent[e] > 0);
  const row = (f: (e: El) => string) => present.map(f).join(' : ');
  return (
    <>
      <ol className="organic-steps" aria-live="polite">
        <li>
          x : y : z ={' '}
          {row((e) => `${n(r.percent[e])}/${e === 'C' ? '12' : e === 'H' ? '1' : '16'}`)} ={' '}
          <span className="mono">{row((e) => n(r.moles[e]))}</span>
        </li>
        <li>
          {Lz(L('Chia cho số nhỏ nhất: ', 'Divide by the smallest: '))}
          <span className="mono">{row((e) => n(r.ratio[e], 3))}</span>
          {r.k > 1 && (
            <>
              {Lz(L(`, nhân với ${String(r.k)}: `, `, times ${String(r.k)}: `))}
              <span className="mono">{row((e) => n(r.ratio[e] * r.k, 3))}</span>
            </>
          )}
        </li>
        {r.viaM && (
          <li>
            {Lz(
              L(
                `Phần trăm trong đề đã làm tròn, nên mình chọn các số nguyên khớp với M = ${n(M)}.`,
                `The percentages are rounded, so the whole numbers are the ones that fit M = ${n(M)}.`,
              ),
            )}
          </li>
        )}
        <li>
          {Lz(L('Công thức đơn giản nhất: ', 'Simplest formula: '))}
          <strong>{formatFormula(formulaText(r.simplest))}</strong> (M = {n(r.simplestMass)})
        </li>
        <li>
          n = {n(M)} / {n(r.simplestMass)} = {r.n}
          {' → '}
          <strong className="organic-steps__answer">
            {formatFormula(formulaText(r.molecular))}
          </strong>
        </li>
      </ol>
      <figure className="organic-mass">
        <figcaption>{Lz(L('Phần trăm khối lượng', 'Mass percentages'))}</figcaption>
        <div className="organic-mass__bar" aria-hidden="true">
          {present.map((e) => (
            <span
              key={e}
              className={`organic-mass__part is-${e}`}
              style={{ flexGrow: r.percent[e] }}
            />
          ))}
        </div>
        <ul className="organic-mass__key">
          {present.map((e) => (
            <li key={e}>
              <span className={`organic-mass__swatch is-${e}`} aria-hidden="true" />
              {e}: {n(r.percent[e])} %
            </li>
          ))}
        </ul>
      </figure>
    </>
  );
}

export function OrganicStage() {
  const Lz = useLocalized();
  const { tab, group, isomerSet } = useOrganicStore();
  const card = useMemo(() => organicCard(), []);
  usePublishCard(card);
  const set = ISOMERS.find((i) => i.formula === isomerSet);
  return (
    <div className="chem-view organic">
      <div className="chem-overlay">
        <span className="chem-chip">
          <strong className="stage__hud-title">{Lz(TITLE)}</strong>
        </span>
        <span className="chem-chip">{Lz(TAB_NAME[tab])}</span>
      </div>
      {tab === 'groups' && <IrBands groupId={group} />}
      {tab === 'formula' && (
        <div className="organic-stage__body">
          <FormulaSteps />
        </div>
      )}
      {tab === 'isomers' && set && (
        <div className="organic-stage__body">
          <p>
            {Lz(
              L(
                `Các đồng phân có cùng công thức phân tử ${formatFormula(set.formula)} (${set.book}):`,
                `Isomers sharing the molecular formula ${formatFormula(set.formula)} (p. ${pageOf(set.book)}):`,
              ),
            )}
          </p>
          <div className="organic-isomers" role="list">
            {set.structures.map((s) => (
              <div role="listitem" key={s.smiles}>
                <SmilesPicture caption={s.name} smiles={s.smiles} className="organic-isomer" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function OrganicPanel() {
  const Lz = useLocalized();
  const { tab, group, C, H, O, M, isomerSet } = useOrganicStore();
  const g = GROUPS.find((x) => x.id === group);
  const pctField = (e: El, v: number | null) => (
    <label key={e}>
      <span>%{e}</span>
      <NumberField
        label={`%${e}`}
        // "The rest" shows what is left of 100 %, rounded as the inputs are.
        value={v ?? Number((100 - [C, H, O].reduce<number>((a, b) => a + (b ?? 0), 0)).toFixed(2))}
        min={0}
        max={100}
        onChange={(x) => {
          setOrganic({ [e]: x });
        }}
      />
      <button
        type="button"
        className="btn btn--ghost"
        aria-pressed={v === null}
        onClick={() => {
          setOrganic({ [e]: v === null ? 0 : null });
        }}
      >
        {Lz(L('còn lại', 'the rest'))}
      </button>
    </label>
  );
  return (
    <div className="chem-form organic-panel">
      <div className="segmented" role="radiogroup" aria-label={Lz(L('Phần bài học', 'Part'))}>
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tab === t}
            className="segmented__item"
            onClick={() => {
              setOrganic({ tab: t });
            }}
          >
            {Lz(TAB_NAME[t])}
          </button>
        ))}
      </div>
      {tab === 'groups' && (
        <>
          <div
            className="organic-panel__list"
            role="radiogroup"
            aria-label={Lz(L('Nhóm chức', 'Functional group'))}
          >
            {GROUPS.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={group === x.id}
                className="btn btn--ghost"
                onClick={() => {
                  setOrganic({ group: x.id });
                }}
              >
                {Lz(x.name)}
              </button>
            ))}
          </div>
          {g && (
            <dl className="organic-panel__facts">
              <dt>{Lz(L('Nhóm chức', 'Group'))}</dt>
              <dd className="mono">{g.group}</dd>
              <dt>{Lz(L('Ví dụ', 'Example'))}</dt>
              <dd className="mono">{formatFormula(g.example)}</dd>
              <dt>{Lz(L('Số sóng IR', 'IR band'))}</dt>
              <dd>
                {g.ir.length
                  ? g.ir.map((b) => `${b.bond}: ${String(b.low)}–${String(b.high)} cm⁻¹`).join('; ')
                  : Lz(NO_BAND)}
              </dd>
            </dl>
          )}
        </>
      )}
      {tab === 'formula' && (
        <>
          <div className="organic-panel__presets">
            {PROBLEMS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setOrganic({ problem: p.id });
                }}
              >
                {Lz(p.name)} ({Lz(L(p.book, `p. ${pageOf(p.book)}`))})
              </button>
            ))}
          </div>
          {pctField('C', C)}
          {pctField('H', H)}
          {pctField('O', O)}
          <label>
            <span>{Lz(L('Phân tử khối M (peak [M⁺])', 'Molar mass M (peak [M⁺])'))}</span>
            <NumberField
              label="M"
              value={M}
              min={1}
              max={2000}
              onChange={(x) => {
                setOrganic({ M: x });
              }}
            />
          </label>
        </>
      )}
      {tab === 'isomers' && (
        <div
          className="organic-panel__list"
          role="radiogroup"
          aria-label={Lz(L('Công thức phân tử', 'Molecular formula'))}
        >
          {ISOMERS.map((i) => (
            <button
              key={i.formula}
              type="button"
              role="radio"
              aria-checked={isomerSet === i.formula}
              className="btn btn--ghost"
              onClick={() => {
                setOrganic({ isomerSet: i.formula });
              }}
            >
              {formatFormula(i.formula)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrganicBottom() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { tab } = useOrganicStore();
  if (tab === 'isomers')
    return (
      <table className="organic-table">
        <caption>
          {Lz(L('Nhiệt độ sôi theo cấu tạo (tr. 75)', 'Boiling points and structure (p. 75)'))}
        </caption>
        <thead>
          <tr>
            <th scope="col">{Lz(L('Chất', 'Substance'))}</th>
            <th scope="col">{Lz(L('Nhiệt độ sôi', 'Boiling point'))}</th>
            <th scope="col">{Lz(L('Điểm khác nhau trong cặp', 'Difference within the pair'))}</th>
          </tr>
        </thead>
        <tbody>
          {BOILING.map((b, i) => (
            <tr key={b.formula}>
              <th scope="row" className="mono">
                {formatFormula(b.formula)}
              </th>
              <td className="mono">{formatNumber(locale, b.bp_C)} °C</td>
              {/* The book lists the substances in pairs: one note for both rows. */}
              {BOILING[i - 1]?.note.vi !== b.note.vi && (
                <td rowSpan={BOILING.filter((x) => x.note.vi === b.note.vi).length}>
                  {Lz(b.note)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  if (tab === 'formula') {
    const n = (v: number | null | undefined) =>
      v === null || v === undefined ? Lz(L('còn lại', 'the rest')) : formatNumber(locale, v);
    return (
      <table className="organic-table">
        <caption>
          {Lz(
            L(
              'Đề bài: phần trăm khối lượng và phân tử khối',
              'The problems: mass percentages and molar mass',
            ),
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">{Lz(L('Chất', 'Compound'))}</th>
            {ELEMENTS.map((e) => (
              <th scope="col" key={e}>
                %{e}
              </th>
            ))}
            <th scope="col">M</th>
            <th scope="col">{Lz(L('Trang', 'Page'))}</th>
          </tr>
        </thead>
        <tbody>
          {PROBLEMS.map((p) => (
            <tr key={p.id}>
              <th scope="row">{Lz(p.name)}</th>
              {ELEMENTS.map((e) => (
                <td key={e}>{n(p.percent[e])}</td>
              ))}
              <td>{n(p.M)}</td>
              <td>{pageOf(p.book)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <table className="organic-table">
      <caption>
        {Lz(
          L(
            'Bảng 10.1: một số nhóm chức cơ bản (tr. 60)',
            'Table 10.1: basic functional groups (p. 60)',
          ),
        )}
      </caption>
      <tbody>
        {GROUPS.map((g) => (
          <tr key={g.id}>
            <th scope="row">{Lz(g.name)}</th>
            <td className="mono">{g.group}</td>
            <td className="mono">{formatFormula(g.example)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
