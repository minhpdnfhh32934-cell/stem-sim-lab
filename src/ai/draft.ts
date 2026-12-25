import type { LocalizedText } from '@/core/data/dataset';
import {
  DIM,
  getUnit,
  isKnownUnit,
  sameDimension,
  toSI,
  unitLabel,
  type Dimension,
} from '@/core/units';
import { applyAutoDefaults } from '@/physics/autoDefaults';
import type { ParamSource, Params, PhysicsScene } from '@/physics/types';
import { WORD_END, WORD_START } from '@/safety/moderation';
import { mentions, normalizeText, quoteInText, writtenSign } from './numbers';
import { allowedUnits, type Extraction } from './spec';

export type IssueKind =
  | 'notInText'
  | 'quoteMismatch'
  | 'signMismatch'
  | 'badUnit'
  | 'unknownKey'
  | 'outOfRange'
  | 'duplicate'
  | 'badChoice'
  | 'invalidScene'
  | 'notUsed';

export interface Issue {
  kind: IssueKind;
  key?: string;
  message: LocalizedText;
  /** Blocking issues drop the value; warnings keep it but flag it. */
  blocking: boolean;
}

/** What the user reviews in "Tôi hiểu đề như sau" before anything is simulated. */
export interface Draft {
  topic: string;
  problemText: string;
  params: Params;
  sources: Record<string, ParamSource>;
  /** Value as written in the problem, with its unit, for display. */
  written: Record<string, { value: number; unit: string; quote: string }>;
  questions: string[];
  assumptions: string[];
  unsupported: string[];
  clarifications: string[];
  /** Required parameters the problem did not state — the user must fill them in. */
  missing: string[];
  /** Keys whose value the problem states in words ("bỏ qua ma sát" → μ = 0), not in digits. */
  fromWords: string[];
  issues: Issue[];
}

const L = (vi: string, en: string): LocalizedText => ({ vi, en });

/**
 * Values that Vietnamese problems state in words rather than digits. The AI may return
 * them only together with a quote containing one of these phrases (checked against the
 * problem text), so no number is ever invented. A phrase counts only as a whole phrase and
 * only when the problem text does not negate it ("không đàn hồi", "không nhẵn", "không đứng
 * yên"), even when the quote leaves the negation out.
 */
const IMPLIED: {
  keys: RegExp;
  value: number;
  phrases: string[];
  /** Only for a parameter of one of these dimensions (a name alone can mean two things). */
  dims?: Dimension[];
}[] = [
  {
    // initial velocities
    keys: /^(v0|vA|vB|v1|v2|v0x|omega0)$/,
    value: 0,
    phrases: [
      'nghỉ',
      'đứng yên',
      'không vận tốc đầu',
      'không vận tốc ban đầu',
      'không có vận tốc đầu',
      'thả rơi',
      'thả nhẹ',
      'buông nhẹ',
      'thả tay',
      'bắt đầu chuyển động',
      'từ trạng thái nghỉ',
      'rồi thả',
    ],
  },
  {
    keys: /^(mu|muS|muK)$/,
    value: 0,
    phrases: ['không ma sát', 'bỏ qua ma sát', 'nhẵn', 'bỏ qua lực cản', 'không lực cản'],
  },
  // "b" / "c" are a damping coefficient (kg/s, or a rate in 1/s) in the oscillators, but the
  // collision's impact offset is also "b": no friction says nothing about a head-on impact.
  {
    keys: /^(c|b)$/,
    value: 0,
    phrases: ['không ma sát', 'bỏ qua ma sát', 'nhẵn', 'bỏ qua lực cản', 'không lực cản'],
    dims: [DIM.damping, DIM.frequency],
  },
  {
    keys: /^(h0|xA|x0|s0)$/,
    value: 0,
    phrases: ['mặt đất', 'gốc tọa độ', 'chân dốc', 'từ a', 'tại a'],
  },
  // "đàn hồi" alone is not enough: "lò xo đàn hồi", "va chạm không đàn hồi".
  {
    keys: /^e$/,
    value: 1,
    phrases: ['va chạm đàn hồi', 'hoàn toàn đàn hồi', 'đàn hồi hoàn toàn', 'đàn hồi tuyệt đối'],
  },
  { keys: /^e$/, value: 0, phrases: ['va chạm mềm', 'dính vào nhau', 'dính nhau', 'dính liền'] },
  { keys: /^angle$/, value: 0, phrases: ['ném ngang', 'phương ngang', 'nằm ngang'] },
  { keys: /^beta$/, value: 0, phrases: ['phương ngang', 'nằm ngang', 'song song', 'dọc theo'] },
  // A floor or table that is level (work on the floor, the pulley's table). Not "phương nằm
  // ngang" or "mặt phẳng nằm ngang": an incline's angle is measured from those.
  {
    keys: /^theta$/,
    value: 0,
    phrases: ['sàn nằm ngang', 'mặt bàn nằm ngang', 'đường nằm ngang'],
  },
  {
    keys: /^rInt$/,
    value: 0,
    phrases: [
      'điện trở trong không đáng kể',
      'bỏ qua điện trở trong',
      'nguồn lí tưởng',
      'nguồn lý tưởng',
      'nguồn điện lí tưởng',
      'nguồn điện lý tưởng',
    ],
  },
];

/** Words that turn the phrase after them around ("không khí"/"không gian" are nouns, not "not"). */
const NEGATION = new RegExp(
  `${WORD_START}(?:không(?! (?:khí|gian))|chưa|chẳng|chả|not|never)${WORD_END}`,
  'u',
);
/** How many words before a phrase may negate it, within the same clause. */
const NEGATION_REACH = 3;

/** NFC, lower case, single spaces; punctuation is kept because it ends a clause. */
const flat = (s: string): string => normalizeText(s).toLowerCase();

/**
 * Where the words of `quote` stand in `text` (both flattened), as [start, end) ranges.
 * Any punctuation may separate the words: `quoteInText` already decided that the quote is
 * genuine, this only finds every place it could come from.
 */
function quoteSpans(text: string, quote: string): [number, number][] {
  const words = quote.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return [];
  // Words hold letters and digits only, so they need no escaping.
  const re = new RegExp(`${WORD_START}${words.join(String.raw`[^\p{L}\p{N}]+`)}${WORD_END}`, 'gu');
  return [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
}

/**
 * True when `phrase` stands as a whole phrase inside text[from, to) with no negation
 * shortly before it in the problem text itself — the negation may sit just outside the
 * quote ("mặt bàn không nhẵn" quoted as "nhẵn").
 */
function statedPlainly(text: string, from: number, to: number, phrase: string): boolean {
  const re = new RegExp(`${WORD_START}${phrase}${WORD_END}`, 'gu');
  for (const m of text.matchAll(re)) {
    if (m.index < from || m.index + m[0].length > to) continue;
    const clause =
      text
        .slice(0, m.index)
        .split(/[,;:.!?()]/)
        .pop() ?? '';
    const before = clause.trim().split(' ').slice(-NEGATION_REACH).join(' ');
    if (!NEGATION.test(before)) return true;
  }
  return false;
}

/**
 * True when `value` for `key` is stated in words by a phrase inside a genuine quote.
 * Every place the quote stands in the problem must state the value plainly: a quote that
 * also stands in a negated sentence ("Vật A đứng yên, vật B không đứng yên." quoted as
 * "đứng yên") does not say which one is meant, so the value is not taken from it.
 */
export function impliedByWords(
  key: string,
  value: number,
  quote: string,
  text: string,
  /** The parameter's dimension: a rule with `dims` needs one of them. */
  dim?: Dimension,
): boolean {
  if (!quote || !quoteInText(text, quote)) return false;
  const fits = (dims?: Dimension[]) =>
    dims === undefined || (dim !== undefined && dims.some((d) => sameDimension(d, dim)));
  const rules = IMPLIED.filter(
    (rule) => rule.keys.test(key) && rule.value === value && fits(rule.dims),
  );
  if (rules.length === 0) return false;
  const t = flat(text);
  const spans = quoteSpans(t, flat(quote));
  return (
    spans.length > 0 &&
    spans.every(([from, to]) =>
      rules.some((rule) => rule.phrases.some((ph) => statedPlainly(t, from, to, ph))),
    )
  );
}

/**
 * Validates an AI extraction against the problem text and the scene, and fills
 * defaults in code (never in the AI): §2.1 of MASTER_PROMPT.
 */
export function buildDraft(
  scene: PhysicsScene,
  extraction: Extraction,
  problemText: string,
  defaultGravity: number,
): Draft {
  const params: Params = { ...scene.defaults };
  const sources: Record<string, ParamSource> = {};
  for (const k of Object.keys(params)) sources[k] = 'default';
  if (scene.usesGravity) {
    params.g = defaultGravity;
    sources.g = 'default';
  }
  const written: Draft['written'] = {};
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const fromWords: string[] = [];

  for (const q of extraction.quantities) {
    const def = scene.params.find((d) => d.key === q.key);
    const name = def ? def.label : L(q.key, q.key);
    if (!def) {
      issues.push({
        kind: 'unknownKey',
        key: q.key,
        blocking: true,
        message: L(
          `Đại lượng "${q.key}" không thuộc chủ đề này.`,
          `"${q.key}" is not a parameter of this topic.`,
        ),
      });
      continue;
    }
    if (seen.has(q.key)) {
      issues.push({
        kind: 'duplicate',
        key: q.key,
        blocking: true,
        message: L(
          `${name.vi}: AI trả về hai giá trị, giữ giá trị đầu.`,
          `${name.en}: two values returned, kept the first.`,
        ),
      });
      continue;
    }
    if (!Number.isFinite(q.value)) continue;
    if (def.kind !== 'number') {
      const ok =
        def.kind === 'toggle'
          ? q.value === 0 || q.value === 1
          : (def.choices ?? []).some((c) => c.value === q.value);
      if (!ok) {
        issues.push({
          kind: 'badChoice',
          key: q.key,
          blocking: true,
          message: L(`${name.vi}: lựa chọn không hợp lệ.`, `${name.en}: invalid choice.`),
        });
        continue;
      }
      seen.add(q.key);
      params[q.key] = q.value;
      sources[q.key] = 'problem';
      written[q.key] = { value: q.value, unit: '1', quote: q.quote };
      continue;
    }
    // A registered alias ("vòng/phút" for rev/min) counts as its canonical symbol: models
    // without a schema-constrained answer may write it as the problem does.
    const canonical = isKnownUnit(q.unit) ? getUnit(q.unit).symbol : q.unit;
    if (!allowedUnits(scene, q.key).includes(canonical)) {
      issues.push({
        kind: 'badUnit',
        key: q.key,
        blocking: true,
        message: L(
          `${name.vi}: đơn vị "${q.unit}" không phù hợp.`,
          `${name.en}: unit "${q.unit}" does not fit.`,
        ),
      });
      continue;
    }
    // §2.1: the number must literally appear in the problem, or be stated in words
    // ("thả nhẹ" → v₀ = 0) with a verifiable quote.
    const inWords = impliedByWords(q.key, q.value, q.quote, problemText, def.dim);
    if (!inWords && !mentions(problemText, q.value)) {
      issues.push({
        kind: 'notInText',
        key: q.key,
        blocking: true,
        message: L(
          `${name.vi}: giá trị ${q.value} ${unitLabel(q.unit, 'vi')} không có trong đề — đã bỏ qua (AI không được tự đưa số).`,
          `${name.en}: ${q.value} ${unitLabel(q.unit, 'en')} is not in the problem — ignored (the AI may not invent numbers).`,
        ),
      });
      continue;
    }
    if (q.quote && !quoteInText(problemText, q.quote)) {
      issues.push({
        kind: 'quoteMismatch',
        key: q.key,
        blocking: false,
        message: L(
          `${name.vi}: trích dẫn của AI không khớp nguyên văn đề, hãy kiểm tra lại.`,
          `${name.en}: the AI's quote does not match the text; please check.`,
        ),
      });
    }
    // `mentions` compares absolute values: a charge whose sign is not the one the problem writes
    // ("−2 µC", "điện tích âm") or that the problem leaves open is kept but must be confirmed.
    if (
      q.value !== 0 &&
      def.dim &&
      sameDimension(def.dim, DIM.charge) &&
      writtenSign(problemText, q.value, q.quote) !== Math.sign(q.value)
    ) {
      issues.push({
        kind: 'signMismatch',
        key: q.key,
        blocking: false,
        message: L(
          `${name.vi}: dấu của điện tích chưa chắc khớp với đề — hãy kiểm tra dấu + hoặc −.`,
          `${name.en}: the charge's sign may not match the problem — please check + or −.`,
        ),
      });
    }
    const si = toSI(q.value, q.unit);
    const lo = def.min !== undefined && def.unit ? toSI(def.min, def.unit) : -Infinity;
    const hi = def.max !== undefined && def.unit ? toSI(def.max, def.unit) : Infinity;
    if (si < Math.min(lo, hi) - 1e-12 || si > Math.max(lo, hi) + 1e-12) {
      issues.push({
        kind: 'outOfRange',
        key: q.key,
        blocking: false,
        message: L(
          `${name.vi}: giá trị vượt giới hạn thanh trượt; mô phỏng vẫn dùng đúng số này.`,
          `${name.en}: the value is past the slider; the simulation still uses it as given.`,
        ),
      });
    }
    seen.add(q.key);
    params[q.key] = si;
    sources[q.key] = 'problem';
    written[q.key] = { value: q.value, unit: q.unit, quote: q.quote };
    if (inWords) fromWords.push(q.key);
  }

  // Code-side defaults derived from the stated values (never from the AI).
  Object.assign(params, applyAutoDefaults(scene, params, sources));

  const missing = scene.required.filter((k) => {
    const def = scene.params.find((d) => d.key === k);
    if (def?.when && !def.when(params)) return false;
    return sources[k] !== 'problem';
  });

  for (const m of scene.validate?.(params) ?? []) {
    issues.push({ kind: 'invalidScene', blocking: false, message: m });
  }
  issues.push(...notUsedIssues(scene, params, sources, fromWords));

  return {
    topic: scene.id,
    problemText,
    params,
    sources,
    written,
    questions: extraction.questions,
    assumptions: extraction.assumptions,
    unsupported: extraction.unsupported_parts,
    clarifications: extraction.clarifications,
    missing,
    fromWords,
    issues,
  };
}

/**
 * A value the problem states that the chosen setup hides (`when`) is flagged, never ignored
 * silently. A value read from words only restates a simplification ("bỏ qua ma sát" in an
 * Atwood machine), so it is not flagged. Recomputed when the learner changes a choice.
 */
export function notUsedIssues(
  scene: PhysicsScene,
  params: Params,
  sources: Record<string, ParamSource>,
  fromWords: readonly string[],
): Issue[] {
  return scene.params
    .filter((def) => sources[def.key] === 'problem' && def.when && !def.when(params))
    .filter((def) => !fromWords.includes(def.key))
    .map((def) => ({
      kind: 'notUsed',
      key: def.key,
      blocking: false,
      message: L(
        `${def.label.vi}: đề có cho giá trị này nhưng cách bố trí đang chọn không dùng tới — hãy kiểm tra lại.`,
        `${def.label.en}: the problem states this value but the chosen setup does not use it — please check.`,
      ),
    }));
}

/**
 * Manual mode ("Tự dựng cảnh"): a draft from the scene's defaults, nothing from AI.
 * There is no problem text, so nothing is "missing": every value is visibly a default
 * until the user changes it.
 */
export function manualDraft(scene: PhysicsScene, defaultGravity: number): Draft {
  const draft = buildDraft(
    scene,
    { quantities: [], questions: [], assumptions: [], unsupported_parts: [], clarifications: [] },
    '',
    defaultGravity,
  );
  return { ...draft, missing: [] };
}
