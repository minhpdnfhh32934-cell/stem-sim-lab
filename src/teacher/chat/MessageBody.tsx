import { Fragment, type ReactNode } from 'react';
import { Equation } from '@/science-card/Equation';
import { displayDelimiters, FORMULA, parseMessage, tableCells } from './messageParse';

/** Code or a formula: its stars and dollar signs mark nothing else. */
const PIECE = '```[^`\\n]+```|`[^`\\n]+`|' + FORMULA;
/**
 * Bold: pieces, italics and spaces at its edges may stand inside, never another `**`. Before a
 * space the opening mark must start the text: "a ** 2 + b ** 2" is a power. The `(?!…)` leaves one
 * way to read a piece: with two, each formula after a `**` not closed yet (an answer coming in)
 * doubles the time.
 */
const BOLD =
  String.raw`(?:\*\*(?=\S)|(?<=^\s*)\*\*)(?=[^*\n]|\*[^*])` +
  String.raw`(?:${PIECE}|(?!${PIECE}|\*\*)[^\n]|\*(?=\*\*(?!\*)))+?\*\*(?!\*)`;
const INLINE = new RegExp(`(${PIECE}|${BOLD})`, 'g');

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // One split, left to right: split kind by kind, the marks of one paired across another's.
  return text.split(INLINE).flatMap((part, i): ReactNode[] => {
    const key = `${keyPrefix}-${i}`;
    if (i % 2 === 0) return renderSpans(part, key);
    if (part.startsWith('**'))
      return [<strong key={key}>{renderInline(part.slice(2, -2), key)}</strong>];
    if (part.startsWith('`')) return [<code key={key}>{part.replace(/^`+|`+$/g, '')}</code>];
    const mark = /^\$(?!\$)/.test(part) ? 1 : 2;
    return [<Equation key={key} tex={part.slice(mark, -mark)} display={false} />];
  });
}

/** "vi.wikipedia.org" for a link, so the learner sees where it would lead. */
function linkHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function renderSpans(text: string, keyPrefix: string): ReactNode[] {
  // [links](http…) → *italic*. React escapes the text itself.
  return text.split(/(\[[^\]]*?\]\(https?:\/\/[^)\s]+?\))/g).map((piece, i) => {
    const key = `${keyPrefix}-${i}`;
    const link = /^\[([^\]]*?)\]\((https?:\/\/[^)\s]+?)\)$/.exec(piece);
    if (!link) return <Fragment key={key}>{renderEmphasis(piece, key)}</Fragment>;
    // An AI-written link is never clickable (audit SEC-03): text from Wikipedia or an
    // imported file could make the AI point anywhere. The learner sees where it leads and
    // can copy it; pages outside the app open only through KnownPageLink's fixed list.
    const url = link[2] ?? '';
    return (
      <span key={key} className="chat-message__link" title={url}>
        {renderEmphasis(link[1] ?? '', key)}{' '}
        <span className="chat-message__url">({linkHost(url)})</span>
      </span>
    );
  });
}

/**
 * *italic*, never a multiplication: the opening star may not follow a letter, a digit or a closing
 * bracket nor stand before a space; the closing one may not stand before a letter, a digit or "(".
 * Before an index it closes also after an operand ("½*mv*²"), but not when a number stands between
 * the stars ("2*¹H + 2*¹n") or the superscript opens a root or a fraction ("a*b*³√c", "k*T*¹/₂").
 */
const ITALIC =
  /((?<![\p{L}\p{N})\]*])\*(?=[^\s*])[^*\n]*?(?<=[^\s*])\*(?![\p{L}\p{N}(*])|\*(?=[^\s*])[^*\n\d⁰¹²³⁴-⁹]*?(?<=[^\s*])\*(?=[⁰¹²³⁴-⁹ⁱⁿ₀-₉ₐ-ₜᵢ-ᵪⱼ])(?!¹[/⁄]|[⁰¹²³⁴-⁹ⁿ]+(?:\s*[√∛∜]|[/⁄][₀-ₜ])))/gu;

function renderEmphasis(text: string, keyPrefix: string): ReactNode {
  const split = text.split(ITALIC);
  if (split.length === 1) return text;
  return split.map((part, i) =>
    i % 2 === 1 ? (
      <em key={`${keyPrefix}-e${i}`}>{part.slice(1, -1)}</em>
    ) : (
      <Fragment key={`${keyPrefix}-e${i}`}>{part}</Fragment>
    ),
  );
}

/** Under a table's first row: "|---|:--:|". */
const TABLE_RULE = /^\|[\s:|-]*-[\s:|-]*$/;

function renderTable(rows: string[], key: string): ReactNode {
  const row = (line: string, r: number, Cell: 'th' | 'td') => (
    <tr key={r}>
      {tableCells(line).map((cell, c) => (
        <Cell key={c}>{renderInline(cell, `${key}-${r}-${c}`)}</Cell>
      ))}
    </tr>
  );
  return (
    <div key={key} className="msg-table">
      <table>
        <thead>{row(rows[0] ?? '', 0, 'th')}</thead>
        <tbody>{rows.slice(2).map((line, r) => row(line, r + 1, 'td'))}</tbody>
      </table>
    </div>
  );
}

function renderMdLines(lines: string[], keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  // A numbered list keeps its numbers ("Bước 3" after a formula between the steps is still 3).
  let list: { start: number | null; items: string[] } | null = null;
  const flushList = () => {
    if (list) {
      const { start, items } = list;
      list = null;
      const Tag = start === null ? 'ul' : 'ol';
      out.push(
        <Tag
          key={`${keyPrefix}-ul${out.length}`}
          className="msg-list"
          {...(start !== null && start !== 1 ? { start } : {})}
        >
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${keyPrefix}-li${out.length}-${i}`)}</li>
          ))}
        </Tag>,
      );
    }
  };
  /** The line after the last table drawn. */
  let tableEnd = 0;
  lines.forEach((line, i) => {
    if (i < tableEnd) return;
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && TABLE_RULE.test(lines[i + 1]?.trim() ?? '')) {
      flushList();
      tableEnd = i + 2;
      while (lines[tableEnd]?.trim().startsWith('|')) tableEnd++;
      out.push(renderTable(lines.slice(i, tableEnd), `${keyPrefix}-tb${i}`));
      return;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushList();
      const level = heading[1]?.length ?? 3;
      const Tag = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4';
      out.push(
        <Tag key={`${keyPrefix}-h${i}`} className="msg-heading">
          {/* "# # Rơi Tự Do" (E2B, #342): the second mark is not a word. */}
          {renderInline((heading[2] ?? '').replace(/^#+\s*/u, ''), `${keyPrefix}-h${i}`)}
        </Tag>,
      );
      return;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushList();
      out.push(<hr key={`${keyPrefix}-hr${i}`} className="msg-hr" />);
      return;
    }
    const dashItem = /^[-*]\s+(.*)$/.exec(trimmed)?.[1];
    const numbered = dashItem === undefined ? /^(\d+)[.)]\s+([\s\S]*)$/.exec(trimmed) : null;
    const itemText = dashItem ?? numbered?.[2] ?? null;
    if (itemText !== null) {
      const start = numbered ? Number(numbered[1]) : null;
      // A bullet after numbered steps (or the reverse) starts a list of its own.
      if (list && (list.start === null) !== (start === null)) flushList();
      (list ??= { start, items: [] }).items.push(itemText);
      return;
    }
    if (trimmed.startsWith('> ')) {
      flushList();
      out.push(
        <blockquote key={`${keyPrefix}-q${i}`} className="msg-quote">
          {renderInline(trimmed.slice(2), `${keyPrefix}-q${i}`)}
        </blockquote>,
      );
      return;
    }
    // A lone "-": the item's display formula is a block of its own below.
    if (/^[-*]?$/.test(trimmed)) {
      flushList();
      return;
    }
    flushList();
    out.push(
      <p key={`${keyPrefix}-p${i}`} className="msg-paragraph">
        {renderInline(trimmed, `${keyPrefix}-p${i}`)}
      </p>,
    );
  });
  flushList();
  return out;
}

/**
 * Renders an assistant answer the way learners expect from a chat app: headings,
 * lists, code frames and KaTeX formulas instead of raw markdown/TeX. Everything
 * comes from parsed parts (React escapes text; only KaTeX emits HTML for the
 * formula itself), so a hostile answer cannot inject markup.
 */
export function MessageBody({ content }: { content: string }) {
  const blocks = parseMessage(displayDelimiters(content), true);
  return (
    <>
      {blocks.map((block, i) => {
        if (block.kind === 'code') {
          return (
            <figure key={i} className="msg-code">
              {block.lang && <figcaption className="msg-code__lang">{block.lang}</figcaption>}
              <pre className="msg-code__body">
                <code>{block.code}</code>
              </pre>
            </figure>
          );
        }
        if (block.kind === 'math') {
          return (
            <div key={i} className="msg-math">
              <Equation tex={block.tex} display />
            </div>
          );
        }
        return <Fragment key={i}>{renderMdLines(block.lines, `b${i}`)}</Fragment>;
      })}
    </>
  );
}
