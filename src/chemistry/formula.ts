import type { LocalizedText } from '@/core/data/dataset';
import { elementBySymbol } from './data/elements';

/**
 * Chemical formula parser for the equation balancer and data checks.
 *
 * Accepts: element symbols with counts, nested (), [], hydrates "CuSO4·5H2O" (also "*" or
 * "."), structural marks (=, ≡, –) which are ignored, and charges written "Fe^3+",
 * "Fe{3+}", superscripts "Fe³⁺", after a space "Fe 3+", RDKit style "CO3-2", or trailing
 * signs only ("NH4+", "OH-", "O--"). A digit right before a plain sign is a COUNT ("NH4+" is
 * NH₄⁺), so a charge larger than 1 needs one of the other spellings. The electron is "e-".
 */
export interface ParsedFormula {
  counts: Map<string, number>;
  charge: number;
}

/** Why a formula could not be read; `text` is what the learner sees. */
export class FormulaError extends Error {
  override name = 'FormulaError';
  readonly text: LocalizedText;
  constructor(text: LocalizedText) {
    super(text.en);
    this.text = text;
  }
}

const SUP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-',
};
const SUB: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
};

function splitCharge(s: string): { body: string; charge: number } {
  let m = /^(.*)\^\{?(\d*)([+-])\}?$/.exec(s) ?? /^(.*)\{(\d*)([+-])\}$/.exec(s);
  if (m) return { body: m[1] ?? '', charge: (m[3] === '-' ? -1 : 1) * Number(m[2] || '1') };
  m = /^(.*[A-Za-z0-9)\]])([+-])(\d+)$/.exec(s); // RDKit "CO3-2"
  if (m) return { body: m[1] ?? '', charge: (m[2] === '-' ? -1 : 1) * Number(m[3]) };
  m = /^(.*?)([+]+|[-]+)$/.exec(s);
  if (m && (m[1] ?? '') !== '') {
    const signs = m[2] ?? '';
    return { body: m[1] ?? '', charge: (signs.startsWith('-') ? -1 : 1) * signs.length };
  }
  return { body: s, charge: 0 };
}

/** Unambiguous charges as "^n±": superscripts ("Fe³⁺") and a digit after a space ("SO4 2-"). */
function markCharge(input: string): string {
  return (
    input
      .trim()
      .replace(
        /([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])$/,
        (c) => `^${c.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (x) => SUP[x] ?? x)}`,
      )
      // Nobody puts a space before a count. Also "SO4^ 2-", which must not get a second "^".
      .replace(/(?:\s+\^?|\^)\s*([1-9]?)\s*([+-])$/, '^$1$2')
  );
}

/** ASCII digits, no spaces, marked charges as "^n±". */
function preprocess(input: string): string {
  return markCharge(input)
    .replace(/[₀-₉]/g, (c) => SUB[c] ?? c)
    .replace(/\s+/g, '');
}

/**
 * The formula as WRITTEN, in one canonical spelling (no spaces, ASCII digits, charge as
 * "^n±"), to compare two formulas as text: "CH3COO-" and "CH3COO^-" are the same text, while
 * "C2H5OH" and "CH3OCH3" (same molecular formula, different isomers) are not.
 */
export function canonicalFormulaText(input: string): string {
  const { body, charge } = splitCharge(preprocess(input));
  return charge === 0 ? body : `${body}^${String(Math.abs(charge))}${charge < 0 ? '-' : '+'}`;
}

export function parseFormula(input: string): ParsedFormula {
  const raw = preprocess(input);
  if (!raw) throw new FormulaError({ vi: 'chưa có công thức', en: 'empty formula' });
  if (/^e-?$/.test(raw) || raw === 'e^-') return { counts: new Map(), charge: -1 };
  const { body, charge } = splitCharge(raw);
  const clean = body.replace(/[=≡–—#]/g, '');
  const parts = clean.split(/[·*.•]/);
  // A hydrate separator needs a formula on both sides: ".5O2" is a typo or a decimal number.
  if (parts.length > 1 && parts.some((part) => !/[A-Za-z]/.test(part)))
    throw new FormulaError({
      vi: `dấu “·” hoặc “.” đặt sai chỗ trong “${input}”`,
      en: `misplaced "·" or "." in "${input}"`,
    });
  const total = new Map<string, number>();
  for (const part of parts) {
    const pm = /^(\d*)(.*)$/.exec(part);
    const mult = pm?.[1] ? Number(pm[1]) : 1;
    const counts = parseGroup(pm?.[2] ?? '', input);
    for (const [el, n] of counts) total.set(el, (total.get(el) ?? 0) + n * mult);
  }
  if (total.size === 0)
    throw new FormulaError({
      vi: `không thấy nguyên tố nào trong “${input}”`,
      en: `no elements in "${input}"`,
    });
  return { counts: total, charge };
}

function parseGroup(s: string, original: string): Map<string, number> {
  let i = 0;
  const unbalanced = () =>
    new FormulaError({
      vi: `ngoặc chưa khớp trong “${original}”`,
      en: `unbalanced brackets in "${original}"`,
    });
  const readCount = () => {
    const m = /^\d+/.exec(s.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return Number(m[0]);
  };
  const parse = (close: string | null): Map<string, number> => {
    const counts = new Map<string, number>();
    while (i < s.length) {
      const ch = s[i] ?? '';
      if (ch === '(' || ch === '[') {
        i++;
        const inner = parse(ch === '(' ? ')' : ']');
        const k = readCount();
        for (const [el, n] of inner) counts.set(el, (counts.get(el) ?? 0) + n * k);
        continue;
      }
      if (ch === ')' || ch === ']') {
        if (ch !== close) throw unbalanced();
        i++;
        return counts;
      }
      const m = /^[A-Z][a-z]?/.exec(s.slice(i));
      if (!m)
        throw new FormulaError(
          ch === '+'
            ? {
                vi: `hãy đặt dấu cách hai bên dấu “+” giữa các chất (“${original}”)`,
                en: `put a space on both sides of "+" between species ("${original}")`,
              }
            : {
                vi: `mình không hiểu “${ch}” trong “${original}”`,
                en: `unexpected "${ch}" in "${original}"`,
              },
        );
      let sym = m[0];
      // Prefer a valid two-letter symbol, else fall back to one letter ("Co" vs "CO").
      if (sym.length === 2 && !elementBySymbol(sym)) sym = sym.slice(0, 1);
      if (!elementBySymbol(sym))
        throw new FormulaError({
          vi: `không có nguyên tố “${sym}” (trong “${original}”)`,
          en: `unknown element "${sym}" in "${original}"`,
        });
      i += sym.length;
      const k = readCount();
      counts.set(sym, (counts.get(sym) ?? 0) + k);
    }
    if (close) throw unbalanced();
    return counts;
  };
  return parse(null);
}

/** "H2SO4" → "H₂SO₄", charges as superscripts. */
export function formatFormula(input: string): string {
  const { body, charge } = splitCharge(markCharge(input));
  const sub = body.replace(/(?<=[A-Za-z)\]])\d+/g, (d) =>
    d.replace(/\d/g, (x) => '₀₁₂₃₄₅₆₇₈₉'[Number(x)] ?? x),
  );
  if (!charge) return sub;
  const mag =
    Math.abs(charge) === 1
      ? ''
      : String(Math.abs(charge)).replace(/\d/g, (x) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(x)] ?? x);
  return `${sub}${mag}${charge > 0 ? '⁺' : '⁻'}`;
}

/** Elements whose simple ion only has a charge of 1: "I3-" is I₃⁻, there is no I³⁻. */
const CHARGE_ONE = /^(?:H|Li|Na|K|Rb|Cs|F|Cl|Br|I)$/;

/**
 * "Fe2+", "SO42-", "[Fe(CN)6]4-": a charge typed without "^", which `parseFormula` reads as a
 * count. The same species with its charge marked ("Fe^2+"), or null when the digit is a count:
 * "NH4+", "NO3-", after ")" ("Al(OH)4-", while "Zn(OH)42-" has both) and in "C6H12+".
 */
export function ionSuggestion(text: string): string | null {
  if (/[\^{]/.test(text)) return null;
  const m = /^(.*?)([2-9])([+-])$/.exec(text.trim());
  const body = m?.[1] ?? '';
  if (CHARGE_ONE.test(body) || /H\d$/.test(body)) return null;
  return /^[A-Z][a-z]?$|[\d₀-₉\]]$/.test(body) ? `${body}^${m?.[2] ?? ''}${m?.[3] ?? ''}` : null;
}

/** How such species were read and how to write the ions; null when there is none. */
export function ionHint(texts: string[]): LocalizedText | null {
  const typed = [...new Set(texts)].filter((s) => ionSuggestion(s) !== null);
  if (typed.length === 0) return null;
  const ions = typed.map((s) => ionSuggestion(s) ?? s);
  const read = typed.map(formatFormula).join(', ');
  const meant = ions.map(formatFormula).join(', ');
  return {
    vi: `Mình đọc ${typed.join(', ')} là ${read}. Nếu là ion ${meant}, hãy viết ${ions.join(', ')}.`,
    en: `I read ${typed.join(', ')} as ${read}. If you mean ${meant}, write ${ions.join(', ')}.`,
  };
}

/**
 * An equation as typed ("MnO4^- + Fe^2+ -> Mn^2+") with typographic formulas ("MnO₄⁻ + Fe²⁺ →
 * Mn²⁺"); a term the formula reader does not know is shown as typed. The arrow keeps its kind:
 * "⇌", "<=>" or "<->" → ⇌ (reversible), "->", "→", "⟶", "=>" or "=" → → (the arrows
 * `balance.ts` reads).
 */
export function formatEquationText(input: string): string {
  const side = (s: string) =>
    s
      .split(/\s+\+\s+/)
      .map((term) => {
        const m = /^(\d*)\s*(.+)$/.exec(term.trim());
        try {
          return `${m?.[1] ?? ''}${formatFormula(m?.[2] ?? term)}`;
        } catch {
          return term.trim();
        }
      })
      .join(' + ');
  // The captured arrows sit at the odd indices between the sides.
  return input
    .split(/\s*(<=>|<->|⇌|=>|->|⟶|→|=)\s*/)
    .map((part, i) => (i % 2 === 0 ? side(part) : /^(?:<=>|<->|⇌)$/.test(part) ? ' ⇌ ' : ' → '))
    .join('');
}

/** Molar mass (g/mol) from standard atomic weights. */
export function molarMass(input: string): number {
  const { counts } = parseFormula(input);
  let m = 0;
  for (const [el, n] of counts) m += (elementBySymbol(el)?.atomic_weight ?? NaN) * n;
  return m;
}
