/**
 * Splits an AI Teacher message into fenced code, display math and markdown runs. Kept apart from
 * MessageBody.tsx so that file only exports components (React fast refresh).
 */
export type MessageBlock =
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'math'; tex: string }
  | { kind: 'md'; lines: string[] };

const FENCE = '```';
const TOKEN = '\uE000';
const BAR = '\uE001';

const PAREN = String.raw`(?<!\\)\\\((?:(?!\\\()[^\n])+?\\\)`;
/**
 * A formula inside a line, as a pattern: `$…$` or `\(…\)`. None runs over a `\(`:
 * "$0.12 per kWh, \(E\) costs $0.72" holds one formula.
 */
export const FORMULA = String.raw`\$(?:(?!\\\()[^$\n])+\$|${PAREN}`;
/**
 * The same in a table row, where the `$` of two cells are no pair: "5 $ | 6 $", "$5 | $P$",
 * "$0.10 | US$0.12", "Giá ($) | Tiền ($/kWh)", "$5 | `$x$`".
 */
const CELL_FORMULA = new RegExp(
  String.raw`\$(?!\s+\|\s|[)/])(?:(?!\\\()[^$\x60\n])+\$(?<!\s\|\s+\$)(?!\d)|${PAREN}`,
  'g',
);

/** `\(…\)` written as `$…$`, the way the board writes formulas. */
export function inlineDelimiters(s: string): string {
  return s.replace(/(?<!\\)\\\(([\s\S]+?)\\\)/g, (_m, tex: string) => `$${tex}$`);
}

/**
 * `\[…\]` written as `$$…$$` outside code: the same length, so offsets in the answer stay where
 * they were. The row break of a formula ("\\[4pt]") is not a delimiter.
 */
export function displayDelimiters(md: string): string {
  return md
    .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/(?<!\\)\\\[([\s\S]+?)\\\]/g, (_m, tex: string) => `$$${tex}$$`),
    )
    .join('');
}

/** The cells of "| a | b |"; a bar inside a formula ("$|x|$") or written "\|" is text. */
export function tableCells(row: string): string[] {
  return row
    .trim()
    .replace(CELL_FORMULA, (tex) => tex.replaceAll('|', BAR))
    .replaceAll('\\|', BAR)
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.replaceAll(BAR, '|').trim());
}

function extractFences(input: string): { text: string; codes: { lang: string; code: string }[] } {
  const codes: { lang: string; code: string }[] = [];
  let text = input;
  let from = 0;
  for (;;) {
    const start = text.indexOf(FENCE, from);
    if (start < 0) break;
    const end = text.indexOf(FENCE, start + FENCE.length);
    if (end < 0) break;
    const langEnd = text.indexOf('\n', start + FENCE.length);
    // "```F = ma```" on one line is code among the words, not a block in the language "F = ma…".
    if (langEnd < 0 || langEnd > end) {
      from = end + FENCE.length;
      continue;
    }
    const before = text.slice(0, start);
    // A block under a list item is indented with it: that indentation is not part of the code.
    const indent = /(?:^|\n)([ \t]*)$/.exec(before)?.[1]?.length ?? 0;
    const info = text.slice(start + FENCE.length, langEnd).trim();
    // One short word is the language; anything longer is the first line of the code.
    const named = /^\S{0,20}$/.test(info);
    codes.push({
      lang: named ? info : '',
      code: `${named ? '' : `${info}\n`}${text.slice(langEnd + 1, end)}`
        .replace(new RegExp(`^[ \\t]{0,${indent}}`, 'gm'), '')
        .replace(/\n$/, ''),
    });
    // On a line of its own: matchFence reads whole lines.
    text = `${before}\n${TOKEN}${codes.length - 1}${TOKEN}\n${text.slice(end + FENCE.length)}`;
  }
  return { text, codes };
}

/** Returns the fenced code block when the whole line is a placeholder. */
function matchFence(
  line: string,
  codes: { lang: string; code: string }[],
): { lang: string; code: string } | null {
  const prefix = TOKEN;
  if (!line.startsWith(prefix) || !line.endsWith(prefix)) return null;
  const index = Number(line.slice(prefix.length, line.length - prefix.length));
  if (!Number.isInteger(index)) return null;
  return codes[index] ?? null;
}

/**
 * Splits a message into code frames, display-math blocks and markdown runs. `wholeRows`: a display
 * formula in a table row stays in its cell (the chat; a cell of the board draws no formula).
 */
export function parseMessage(content: string, wholeRows = false): MessageBlock[] {
  const { text: unfenced, codes } = extractFences(content);
  // Only one that closes on the row: the `$$` a line "|F| = …" leaves open is a block's.
  const text = wholeRows
    ? unfenced.replace(/^[ \t]*\|.*$/gm, (row) =>
        row.replace(/(?<!`)\$\$(?!`)([^$\n]+)\$\$/g, '\\($1\\)'),
      )
    : unfenced;
  const blocks: MessageBlock[] = [];
  const flushMd = (lines: string[]) => {
    while (lines.length > 0 && lines[0]?.trim() === '') lines.shift();
    while (lines.length > 0 && lines[lines.length - 1]?.trim() === '') lines.pop();
    if (lines.length > 0) blocks.push({ kind: 'md', lines });
  };
  let md: string[] = [];
  // Display math $$...$$ may span lines: scan the whole text, not line by line. Written as code
  // ("`$$ x $$`") it is none.
  const parts = text.split(/(?<!`)(\$\$(?!`)[\s\S]*?\$\$)/g);
  for (const part of parts) {
    if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 5) {
      flushMd(md);
      md = [];
      blocks.push({ kind: 'math', tex: part.slice(2, -2).trim() });
      continue;
    }
    for (const line of part.split('\n')) {
      const code = matchFence(line, codes);
      if (!code) {
        md.push(line);
        continue;
      }
      flushMd(md);
      md = [];
      blocks.push({ kind: 'code', lang: code.lang, code: code.code });
    }
  }
  flushMd(md);
  return blocks;
}

/**
 * *italic*, never a multiplication: the opening star may not follow a letter, a digit, a closing
 * bracket, a degree or a percentage nor stand before a space; the closing one may not stand before a
 * letter or a digit, and before "(" it closes a symbol or words only ("*v*(t)", not "*|q₂|*(1/r²)").
 * Before an index it closes also after an operand ("½*mv*²"), but not when a number stands between
 * the stars ("2*¹H + 2*¹n") or the superscript opens a root or a fraction ("a*b*³√c", "k*T*¹/₂").
 */
export const ITALIC =
  /((?<![\p{L}\p{N})\]*°%′])\*(?=[^\s*])[^*\n]*?(?<=[^\s*])\*(?:(?![\p{L}\p{N}*(])|(?<=(?<![|!])\*\p{L}(?:[^*\s]{0,8}|[\p{L} ]{0,40})\*)(?=\())|\*(?=[^\s*])[^*\n\d⁰¹²³⁴-⁹]*?(?<=[^\s*])\*(?=[⁰¹²³⁴-⁹ⁱⁿ₀-₉ₐ-ₜᵢ-ᵪⱼ])(?!¹[/⁄]|[⁰¹²³⁴-⁹ⁿ]+(?:\s*[√∛∜]|[/⁄][₀-ₜ])))/gu;

/**
 * "2**3", "x ** 2", "sin**2 x": a power written the programmers' way ("^" on the board and in the
 * voice), never a bold mark ("**Bước** 2", "là**5**", "**5**-10 m"; "**Đáp án: 10**3 m**" and
 * "**W = 2**3 + 4**2**" hold powers, and "**Đáp án: x**2**", where bold is open already). Read before the bold marks are taken out. A mark glued to a
 * Vietnamese word opens bold ("Ta có**2 + 3**-4"): no symbol has an accent, but "đ" ("Wđ**2").
 */
export const STAR_POWER =
  /(?<=[\p{N})]|(?<![\p{L}\p{N}]|\*\*)(?:\p{L}|sin|cos|tan|cot|ln|log))(?:\*\*|[ \t]+\*\*[ \t]+)(?=[-−]?\d)(?:(?![-−]?[\d.,]+\*\*)|(?<=\p{N}\*\*)|(?<=(?<![\p{L}\p{N})\]*])\*\*(?=[^\s*])(?:[^*\n]|(?<=[\p{L}\p{N})])\*\*(?=[-−]?\d))*[\p{L})]\*\*))(?:(?<!(?<![\p{L}\p{N})\]*])\*\*(?=[^\s*])[^*\n]*\*\*[ \t]*|\p{L}\p{L}\*\*[-−]?[\d.,]+(?:[ \t]*[\p{L}°%][^\s*=+]*)?\*\*[ \t]*|(?=\p{Script=Latin})[^\p{ASCII}đĐ]\p{L}*\*\*(?=[\p{L}\p{N}])[^*\n]*\*\*[ \t]*)|(?=(?:[^*\n]|(?<=[\p{L}\p{N})])\*\*(?=[-−]?\d))*[^\s*]\*\*(?![^\s.,;:!?)\]…”])))/gu;
