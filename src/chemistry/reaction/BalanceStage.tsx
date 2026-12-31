import { BookCheck, CircleAlert, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { useLocalized } from '@/app/i18n/localized';
import { openTopic } from '@/app/topics';
import type { ScienceCardData } from '@/science-card/types';
import { L, usePublishCard } from '../common';
import type { LocalizedText } from '@/core/data/dataset';
import {
  balance,
  conservationMatrix,
  equationErrorText,
  parseEquation,
  type BalanceResult,
  type ParsedEquation,
} from '../balance';
import { matchLibrary } from '../data/reactions';
import { formatFormula, ionSuggestion } from '../formula';
import { IonNote } from './IonNote';
import { balanceRun, coefficientsAt } from './balanceStory';
import { selectReaction, useReactionStore, writeEquation } from './store';
import '../chem.css';

const CARD: ScienceCardData = {
  title: L('Cân bằng phương trình hóa học', 'Balancing chemical equations'),
  model: L(
    'Bảo toàn số nguyên tử của từng nguyên tố và bảo toàn điện tích tạo thành hệ phương trình tuyến tính thuần nhất; hệ số cân bằng là vectơ nguyên dương nhỏ nhất trong không gian nghiệm của hệ. Tính bằng số hữu tỉ chính xác, không làm tròn.',
    'Conservation of each element and of charge gives a homogeneous linear system; the coefficients are the smallest positive integer vector of its null space. Exact rational arithmetic, no rounding.',
  ),
  equations: [{ tex: 'A\\,\\vec{x} = \\vec{0},\\quad x_i \\in \\mathbb{Z}_{>0}' }],
  assumptions: [
    L(
      'Cân bằng được chỉ có nghĩa là bảo toàn nguyên tử và điện tích — KHÔNG chứng minh phản ứng xảy ra thật.',
      'A balanced equation only means atoms and charge are conserved — it does NOT prove the reaction happens.',
    ),
    L(
      'Phản ứng không có trong thư viện: chỉ kiểm tra cân bằng, không hiển thị cơ chế.',
      'Reactions not in the library: balance check only, no mechanism.',
    ),
  ],
  confidence: 'exact',
  confidenceNote: L(
    'Đại số tuyến tính chính xác với số nguyên lớn, không làm tròn.',
    'Exact linear algebra with big integers, no rounding.',
  ),
  userIntervened: false,
  sources: [
    {
      id: 'sgk-hh10',
      citation: 'Sách giáo khoa Hóa học 10 (GDPT 2018) — cân bằng phản ứng oxi hóa – khử',
    },
  ],
};

type Outcome =
  | { kind: 'empty' }
  | { kind: 'error'; reason: LocalizedText }
  | { kind: 'result'; eq: ParsedEquation; result: BalanceResult };

export function BalanceStage() {
  usePublishCard(CARD);
  const Lz = useLocalized();
  const text = useReactionStore((s) => s.equation);
  const outcome = useMemo<Outcome>(() => {
    if (!text.trim()) return { kind: 'empty' };
    try {
      const eq = parseEquation(text);
      return { kind: 'result', eq, result: balance(eq) };
    } catch (e) {
      return { kind: 'error', reason: equationErrorText(e) };
    }
  }, [text]);

  return (
    <div className="chem-view">
      <label className="rx-input">
        <span className="econf__label">{Lz(L('Nhập phương trình', 'Enter an equation'))}</span>
        <input
          type="text"
          value={text}
          spellCheck={false}
          onChange={(e) => {
            writeEquation(e.target.value);
          }}
        />
      </label>
      {outcome.kind === 'error' && (
        <p className="chem-note chem-note--warn" role="alert">
          <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>
            {Lz(L('Không đọc được phương trình: ', 'Cannot read the equation: '))}
            {Lz(outcome.reason)}
          </span>
        </p>
      )}
      {outcome.kind === 'result' && (
        <>
          <IonNote eq={outcome.eq} onFix={writeEquation} />
          <ResultView eq={outcome.eq} result={outcome.result} />
        </>
      )}
    </div>
  );
}

function ResultView({ eq, result }: { eq: ParsedEquation; result: BalanceResult }) {
  const Lz = useLocalized();
  const course = useReactionStore((s) => s.course);
  const text = useReactionStore((s) => s.equation);
  const species = [...eq.reactants, ...eq.products];
  const match = matchLibrary(
    eq.reactants.map((s) => s.text),
    eq.products.map((s) => s.text),
  );
  if (result.kind !== 'balanced') {
    return (
      <p className="chem-note chem-note--warn" role="alert">
        <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {result.kind === 'ambiguous'
            ? Lz(
                L(
                  `Có vô số cách cân bằng (không gian nghiệm ${result.dimension} chiều): phương trình gộp nhiều phản ứng độc lập. Hãy tách thành từng phản ứng.`,
                  `Infinitely many balancings (${result.dimension}-dimensional solution space): the equation mixes independent reactions. Split it into separate reactions.`,
                ),
              )
            : Lz(
                L(
                  'Không thể cân bằng: không có bộ hệ số dương nào bảo toàn được mọi nguyên tố và điện tích. Kiểm tra lại công thức các chất.',
                  'Cannot be balanced: no positive coefficients conserve every element and the charge. Check the formulas.',
                ),
              )}
        </span>
      </p>
    );
  }
  const c = result.coefficients;
  // The coefficients on screen: the answer, or how far the story has come to it.
  const run = balanceRun(text);
  const { whole, growing } = coefficientsAt(c, run, course);
  const side = (list: typeof eq.reactants, offset: number) =>
    list
      .map(
        (s, i) =>
          `${(whole[offset + i] ?? 1) > 1 ? String(whole[offset + i]) : ''}${formatFormula(s.text)}`,
      )
      .join(' + ');
  const { rows, labels } = conservationMatrix(eq);
  const atoms = rows.map((row, k) => {
    const sums = (n: readonly number[]) => {
      const left = row.slice(0, eq.reactants.length).reduce((s, a, i) => s + a * (n[i] ?? 0), 0);
      return { left, right: left - row.reduce((s, a, i) => s + a * (n[i] ?? 0), 0) };
    };
    return { label: labels[k] ?? '', ...sums(whole), bar: sums(growing), full: sums(c).left };
  });
  // An omitted coefficient is 1. No verdict while a charge may have been read as a count.
  const given =
    species.some((s) => s.given !== null) && species.every((s) => ionSuggestion(s.text) === null)
      ? species.map((s) => s.given ?? 1)
      : null;
  const givenOk = given
    ? given.every((g, i) => g === c[i]) ||
      given.every((g, i) => g * (c[0] ?? 1) === (c[i] ?? 0) * (given[0] ?? 1))
    : null;
  return (
    <>
      <p className="rx-eq rx-eq--big" aria-live={course === null ? 'polite' : 'off'}>
        {side(eq.reactants, 0)} {eq.reversible ? '⇌' : '→'} {side(eq.products, eq.reactants.length)}
      </p>
      {run && (
        <p className="small muted" style={course === null ? { visibility: 'hidden' } : undefined}>
          {Lz(
            L(
              'Minh họa: app tự chọn thứ tự thêm hệ số; chỉ bộ hệ số cuối cùng là lời giải.',
              'Illustration: the app chooses the order of adding; only the final coefficients are the answer.',
            ),
          )}
        </p>
      )}
      {givenOk !== null && (
        // "Above" are the right ones only once the story is over.
        <p
          className={givenOk ? 'small' : 'chem-note chem-note--warn'}
          style={course === null ? undefined : { visibility: 'hidden' }}
        >
          {givenOk
            ? Lz(L('Hệ số bạn nhập đúng.', 'Your coefficients are correct.'))
            : Lz(
                L(
                  'Hệ số bạn nhập chưa đúng; hệ số đúng ở trên.',
                  'Your coefficients are wrong; the correct ones are above.',
                ),
              )}
        </p>
      )}
      <table className="chem-table rx-table">
        <caption className="econf__label">
          {Lz(L('Kiểm tra bảo toàn', 'Conservation check'))}
        </caption>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col" className="num">
              {Lz(L('Vế trái', 'Left'))}
            </th>
            <th scope="col">
              <span className="sr-only">{Lz(L('So sánh', 'Compared'))}</span>
            </th>
            <th scope="col" className="num">
              {Lz(L('Vế phải', 'Right'))}
            </th>
            <th scope="col" className="rx-bars" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {atoms.map(({ label, left, right, bar, full }) => (
            <tr key={label}>
              <th scope="row">{label === 'charge' ? Lz(L('Điện tích', 'Charge')) : label}</th>
              <td className="num">{left}</td>
              <td className={left === right ? 'rx-bars__same' : 'rx-bars__not'}>
                {left === right ? '=' : '≠'}
              </td>
              <td className="num">{right}</td>
              <td className="rx-bars" aria-hidden="true">
                {[bar.left, bar.right].map((v, side) => (
                  <span
                    key={side}
                    style={{
                      width: `${String(Math.min(100, (Math.abs(v) / Math.max(1, Math.abs(full))) * 100))}%`,
                    }}
                  />
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {match?.exact ? (
        <p className="chem-note" role="note">
          <BookCheck size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>
            {match.reverse
              ? Lz(
                  L(
                    'Có trong thư viện đã kiểm chứng (chiều nghịch của phản ứng thuận nghịch): ',
                    'In the verified library (reverse direction of a reversible reaction): ',
                  ),
                )
              : Lz(L('Có trong thư viện đã kiểm chứng: ', 'In the verified library: '))}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                selectReaction(match.reaction.id);
                void openTopic('reactionLibrary');
              }}
            >
              {Lz(match.reaction.name)}
            </button>
          </span>
        </p>
      ) : match ? (
        <p className="chem-note chem-note--warn" role="note">
          <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>
            {Lz(
              L(
                `Cùng công thức phân tử với phản ứng “${match.reaction.name.vi}” trong thư viện, nhưng có chất được viết khác (có thể là đồng phân khác) — chưa được kiểm chứng, không hiển thị cơ chế.`,
                `Same molecular formulas as “${match.reaction.name.en}” in the library, but a species is written differently (it may be another isomer) — not verified, no mechanism is shown.`,
              ),
            )}
          </span>
        </p>
      ) : (
        <p className="chem-note chem-note--warn" role="note">
          <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>
            {Lz(
              L(
                'Phản ứng này chưa có trong cơ sở dữ liệu đã kiểm chứng — không hiển thị cơ chế. Cân bằng được không có nghĩa là phản ứng xảy ra thật.',
                'This reaction is not in the verified database — no mechanism is shown. Being balanceable does not mean the reaction really happens.',
              ),
            )}
          </span>
        </p>
      )}
    </>
  );
}
